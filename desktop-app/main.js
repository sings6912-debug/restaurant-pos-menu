const { app, BrowserWindow, Menu, shell, powerSaveBlocker } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const PREFERRED_PORTS = [9100, 9101, 0];
let activePort = 9100;
const WWW_DIR = path.join(__dirname, 'www');
let mainWindow = null;
let localServer = null;
let powerBlockerId = null;

// Sequential print queue so 5-station simultaneous tickets never drop or freeze low-RAM PCs
let printQueueChain = Promise.resolve();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.css': 'text/css; charset=utf-8'
};

function buildThermalPrintHtml(bodyHtml) {
  return `<!DOCTYPE html>
<html lang="km">
<head>
  <meta charset="UTF-8" />
  <link href="https://fonts.googleapis.com/css2?family=Kantumruy+Pro:wght@400;600;700;800&display=swap" rel="stylesheet">
  <style>
    @page { margin: 0; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 2mm 2.5mm 4mm 2.5mm;
      width: 72mm;
      max-width: 72mm;
      background: #ffffff;
      color: #000000;
      font-family: 'Kantumruy Pro', 'Khmer OS Siemreap', 'Khmer UI', 'Leelawadee UI', sans-serif;
      font-size: 12px;
      line-height: 1.45;
      overflow: hidden;
    }
    img { max-width: 100%; }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

function enqueuePrintJob(printerName, bodyHtml) {
  const jobPromise = printQueueChain.then(() => silentPrintHtml(printerName, bodyHtml));
  printQueueChain = jobPromise.catch(() => {});
  return jobPromise;
}

function silentPrintHtml(printerName, bodyHtml) {
  return new Promise((resolve) => {
    const requestedName = String(printerName || '').trim();
    const printWin = new BrowserWindow({
      show: false,
      width: 302,
      height: 400,
      webPreferences: {
        sandbox: false,
        contextIsolation: true
      }
    });

    const fullHtml = buildThermalPrintHtml(bodyHtml);
    printWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(fullHtml));

    let finished = false;
    const done = (ok, errMsg = '') => {
      if (finished) return;
      finished = true;
      try { if (!printWin.isDestroyed()) printWin.close(); } catch (_) {}
      resolve({ ok, error: errMsg });
    };

    printWin.webContents.once('did-finish-load', async () => {
      // Fast offline-safe font & QR wait (500ms cap for fonts, 1500ms cap for QR images)
      let contentHeightPx = 320;
      try {
        contentHeightPx = await printWin.webContents.executeJavaScript(`
          Promise.all([
            Promise.race([
              document.fonts ? document.fonts.ready : Promise.resolve(),
              new Promise(r => setTimeout(r, 500))
            ]),
            ...Array.from(document.images).map(img =>
              img.complete
                ? Promise.resolve()
                : new Promise(r => { img.onload = r; img.onerror = r; setTimeout(r, 1500); })
            )
          ]).then(() => Math.ceil(Math.max(document.body.scrollHeight, document.documentElement.scrollHeight, 180)))
        `);
      } catch (_) {}

      let targetDevice = '';
      try {
        const installed = await printWin.webContents.getPrintersAsync();
        if (requestedName) {
          const exact = installed.find(p => p.name.toLowerCase() === requestedName.toLowerCase());
          const partial = exact || installed.find(p => p.name.toLowerCase().includes(requestedName.toLowerCase()));
          if (!partial) {
            return done(false, `រកមិនឃើញម៉ាស៊ីនព្រីន "${requestedName}" — សូមពិនិត្យខ្សែ ឬឈ្មោះម៉ាស៊ីនក្នុង Windows`);
          }
          targetDevice = partial.name;
        }
      } catch (_) {}

      // Convert px (96 DPI -> 264.583 microns/px) to exact thermal paper height so printer cuts cleanly without blank A4 feed
      const heightMicrons = Math.max(55000, Math.ceil((contentHeightPx + 28) * 264.583));

      const printOpts = {
        silent: true,
        printBackground: true,
        margins: { marginType: 'none' },
        pageSize: {
          width: 80000,
          height: heightMicrons
        }
      };
      if (targetDevice) printOpts.deviceName = targetDevice;

      printWin.webContents.print(printOpts, (success, failureReason) => {
        done(success, failureReason ? `ព្រីនបរាជ័យ (${targetDevice || 'Default'}): ${failureReason}` : '');
      });
    });

    setTimeout(() => done(false, `ម៉ាស៊ីនព្រីន "${requestedName || 'Default'}" ឆ្លើយតបយូរពេក (Timeout)`), 12000);
  });
}

function startBuiltInServer() {
  return new Promise((resolve) => {
    localServer = http.createServer(async (req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        return res.end();
      }

      const urlObj = new URL(req.url, `http://127.0.0.1:${activePort}`);
      const pathname = urlObj.pathname;

      if (req.method === 'GET' && pathname === '/printers') {
        try {
          const list = mainWindow ? await mainWindow.webContents.getPrintersAsync() : [];
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: true, printers: list.map(p => ({ name: p.name, isDefault: p.isDefault })) }));
        } catch (e) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ ok: false, printers: [] }));
        }
      }

      if (req.method === 'POST' && pathname === '/print') {
        let raw = '';
        req.on('data', chunk => { raw += chunk; });
        req.on('end', async () => {
          try {
            const payload = JSON.parse(raw || '{}');
            const htmlBody = payload.html || `<pre style="white-space:pre-wrap;font-size:12px;">${String(payload.text || '')}</pre>`;
            const result = await enqueuePrintJob(payload.printer || '', htmlBody);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(result));
          } catch (e) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: e.message }));
          }
        });
        return;
      }

      // Serve bundled WuKong POS App files locally (instant startup + 100% offline capable!)
      let relPath = pathname === '/' ? 'pos_2in1_wukong.html' : pathname.replace(/^\/+/, '');
      const fullPath = path.join(WWW_DIR, relPath);
      if (fullPath.startsWith(WWW_DIR) && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        const ext = path.extname(fullPath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        return fs.createReadStream(fullPath).pipe(res);
      }

      res.writeHead(404);
      res.end('Not found');
    });

    let idx = 0;
    const tryListen = () => {
      const port = PREFERRED_PORTS[idx] !== undefined ? PREFERRED_PORTS[idx] : 0;
      localServer.once('error', (err) => {
        if (err && err.code === 'EADDRINUSE' && idx < PREFERRED_PORTS.length - 1) {
          idx++;
          tryListen();
        } else {
          resolve();
        }
      });
      localServer.listen(port, '127.0.0.1', () => {
        const addr = localServer.address();
        activePort = (addr && addr.port) ? addr.port : port;
        resolve();
      });
    };
    tryListen();
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#120f0d',
    title: 'WuKong POS 2-in-1 — មីហឹរ + Hot Pot',
    icon: path.join(__dirname, 'www', 'icon-512.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  Menu.setApplicationMenu(null);
  mainWindow.maximize();
  const startUrl = `http://127.0.0.1:${activePort}/pos_2in1_wukong.html?branch=WuKong`;
  mainWindow.loadURL(startUrl);

  let loadRetries = 0;
  mainWindow.webContents.on('did-fail-load', () => {
    if (loadRetries < 3 && mainWindow && !mainWindow.isDestroyed()) {
      loadRetries++;
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.loadURL(startUrl);
      }, 800);
    }
  });

  // Auto-recover renderer if Cashier PC runs all day and Chromium crashes
  mainWindow.webContents.on('render-process-gone', () => {
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.loadURL(startUrl);
      }
    }, 1000);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
      mainWindow.webContents.reloadIgnoringCache();
      event.preventDefault();
    } else if (input.key === 'F12') {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      powerBlockerId = powerSaveBlocker.start('prevent-app-suspension');
    } catch (_) {}
    await startBuiltInServer();
    createMainWindow();
  });

  app.on('before-quit', () => {
    if (powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId)) {
      try { powerSaveBlocker.stop(powerBlockerId); } catch (_) {}
    }
    if (localServer) { try { localServer.close(); } catch (_) {} }
  });

  app.on('window-all-closed', () => {
    if (localServer) { try { localServer.close(); } catch (_) {} }
    if (process.platform !== 'darwin') app.quit();
  });
}
