const { app, BrowserWindow, Menu, shell, powerSaveBlocker } = require('electron');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PREFERRED_PORTS = [9100, 9101, 0];
let activePort = 9100;
const WWW_DIR = path.join(__dirname, 'www');
const LIVE_HTML_URL = 'https://sings6912-debug.github.io/restaurant-pos-menu/pos_2in1_wukong.html';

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

function getLiveHtmlPath() {
  return path.join(app.getPath('userData'), 'live_www', 'pos_2in1_wukong.html');
}

function fetchRemoteText(urlStr, timeoutMs = 3500, redirectsLeft = 3) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    try {
      const client = urlStr.startsWith('https:') ? https : http;
      const req = client.get(urlStr, {
        headers: {
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache',
          'User-Agent': 'WuKong-POS-Desktop/1.27'
        }
      }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, urlStr).toString();
          return finish(fetchRemoteText(nextUrl, timeoutMs, redirectsLeft - 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return finish(null);
        }
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => finish(Buffer.concat(chunks).toString('utf-8')));
        res.on('error', () => finish(null));
      });

      req.setTimeout(timeoutMs, () => {
        try { req.destroy(); } catch (_) {}
        finish(null);
      });
      req.on('error', () => finish(null));
    } catch (_) {
      finish(null);
    }
  });
}

async function syncLiveHtmlFromGitHub(timeoutMs = 3500) {
  try {
    const bustUrl = `${LIVE_HTML_URL}?t=${Date.now()}`;
    const text = await fetchRemoteText(bustUrl, timeoutMs);
    if (
      !text ||
      text.length < 50000 ||
      !text.includes('<!DOCTYPE html>') ||
      !text.includes('SKM_POS_2IN1_PRO_V2_') ||
      !text.includes('</html>')
    ) {
      return { updated: false };
    }

    const livePath = getLiveHtmlPath();
    const liveDir = path.dirname(livePath);
    if (!fs.existsSync(liveDir)) fs.mkdirSync(liveDir, { recursive: true });

    let current = '';
    try {
      if (fs.existsSync(livePath)) current = fs.readFileSync(livePath, 'utf-8');
    } catch (_) {}

    if (current === text) return { updated: false };

    const tmpPath = livePath + '.tmp';
    fs.writeFileSync(tmpPath, text, 'utf-8');
    fs.renameSync(tmpPath, livePath);
    return { updated: true };
  } catch (_) {
    return { updated: false };
  }
}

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

      // Serve auto-synced live HTML first (updates automatically from GitHub Pages without re-installing .exe!), fallback to bundled offline HTML
      let relPath = pathname === '/' ? 'pos_2in1_wukong.html' : pathname.replace(/^\/+/, '');
      if (relPath === 'pos_2in1_wukong.html') {
        const livePath = getLiveHtmlPath();
        if (fs.existsSync(livePath) && fs.statSync(livePath).size > 50000) {
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          return fs.createReadStream(livePath).pipe(res);
        }
      }

      const fullPath = path.join(WWW_DIR, relPath);
      if (fullPath.startsWith(WWW_DIR) && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        const ext = path.extname(fullPath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-store'
        });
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
    if (input.type !== 'keyDown') return;
    if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
      event.preventDefault();
      // Pull latest update from GitHub Pages before reloading!
      syncLiveHtmlFromGitHub(3500).finally(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.reloadIgnoringCache();
        }
      });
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
    // Auto-pull latest POS HTML from GitHub Pages on launch (fast 3.5s cap so offline launch stays instant!)
    await syncLiveHtmlFromGitHub(3500);
    createMainWindow();
    // Silent background check every 30 minutes so next launch / F5 is always up to date
    setInterval(() => { syncLiveHtmlFromGitHub(5000); }, 30 * 60 * 1000);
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
