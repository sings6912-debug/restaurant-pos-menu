/**
 * WuKong POS Desktop App - Drop-in All-in-One main.js (v3.2)
 * Place this single file at: desktop-app/main.js (Zero extra npm packages needed!)
 *
 * Features built right inside the .exe (NO .bat, NO black/green console windows):
 * 1. Serves local pos_2in1_wukong.html (offline-ready) OR saved GitHub Pages URL
 * 2. Direct USB RAW (WinSpool) + Direct LAN TCP 9100 (192.168.1.x) using ESC* 24-dot
 *    -> Fixes blank short paper on ANTECH A80USE / 80mm Series Printer
 * 3. Hardware Buzzer Beep (ESC B 3 2) on EVERY station (USB & LAN) + PC Audio Chime
 * 4. Built-in Printer Manager (Add / Delete / Auto Scan LAN / Test + Beep)
 *    accessible both inside POS Settings and from the App top menu bar
 * 5. One-click "Auto-Start with Windows" toggle in App menu
 */

const { app, BrowserWindow, Menu } = require('electron');
const { execFile } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const net = require('net');

// Allow HTTPS GitHub Pages to connect to http://127.0.0.1 without Private Network blocks
app.commandLine.appendSwitch('disable-features', 'BlockInsecurePrivateNetworkRequests');

const PREFERRED_PORT = 9100;
const IP_REGEX = /^(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})(?::(\d{1,5}))?$/;
const GOOGLE_FONT_RE = /<link[^>]+fonts\.googleapis\.com[^>]*>/gi;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

let mainWindow = null;
let printerMgrWindow = null;
let activePort = PREFERRED_PORT;
let detectedWebRoot = null;
let detectedEntryFile = null;
let printQueue = Promise.resolve();

// ============================================================================
// 1. PERSISTENT CONFIG & LOCAL WEB ROOT DISCOVERY
// ============================================================================
function getConfigPath() {
  return path.join(app.getPath('userData'), 'wukong_desktop_v3_config.json');
}

function loadConfig() {
  try {
    if (fs.existsSync(getConfigPath())) {
      const data = JSON.parse(fs.readFileSync(getConfigPath(), 'utf8'));
      if (!Array.isArray(data.savedPrinters)) {
        data.savedPrinters = ['192.168.1.87', '192.168.1.89', '192.168.1.92'];
      }
      if (typeof data.beepEnabled !== 'boolean') data.beepEnabled = true;
      return data;
    }
  } catch (_) {}
  const defaults = {
    posUrl: '',
    beepEnabled: true,
    savedPrinters: ['192.168.1.87', '192.168.1.89', '192.168.1.92']
  };
  saveConfig(defaults);
  return defaults;
}

function saveConfig(cfg) {
  try {
    fs.writeFileSync(getConfigPath(), JSON.stringify(cfg, null, 2), 'utf8');
  } catch (_) {}
}

function findLocalWebApp() {
  const candidates = [
    path.join(process.resourcesPath || '', 'web'),
    path.join(process.resourcesPath || '', 'public'),
    path.join(process.resourcesPath || '', 'www'),
    process.resourcesPath || '',
    path.join(__dirname, 'web'),
    path.join(__dirname, 'public'),
    path.join(__dirname, 'www'),
    __dirname,
    path.join(__dirname, '..')
  ].filter(Boolean);

  for (const dir of candidates) {
    try {
      const posFile = path.join(dir, 'pos_2in1_wukong.html');
      if (fs.existsSync(posFile) && fs.statSync(posFile).isFile()) {
        return { root: dir, entry: 'pos_2in1_wukong.html' };
      }
    } catch (_) {}
  }

  for (const dir of candidates) {
    try {
      const idxFile = path.join(dir, 'index.html');
      if (fs.existsSync(idxFile) && fs.statSync(idxFile).isFile()) {
        return { root: dir, entry: 'index.html' };
      }
    } catch (_) {}
  }

  return { root: null, entry: null };
}

function findAppIcon() {
  const iconCandidates = [
    path.join(__dirname, 'build', 'icon.ico'),
    path.join(__dirname, 'build', 'icon.png'),
    path.join(__dirname, '..', 'icon-512.png'),
    path.join(process.resourcesPath || '', 'icon-512.png'),
    path.join(process.resourcesPath || '', 'icon.ico')
  ];
  for (const p of iconCandidates) {
    try {
      if (p && fs.existsSync(p)) return p;
    } catch (_) {}
  }
  return undefined;
}

// ============================================================================
// 2. PRINTER ENGINE (USB RAW WINSPOOL + LAN TCP 9100 + ESC* 24-DOT + BEEP)
// ============================================================================
function getInstalledWindowsPrinters() {
  return new Promise((resolve) => {
    const ps = 'Add-Type -AssemblyName System.Drawing; [System.Drawing.Printing.PrinterSettings]::InstalledPrinters | ConvertTo-Json -Compress';
    execFile(
      'powershell.exe',
      ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps],
      { windowsHide: true, timeout: 6000 },
      (err, stdout) => {
        if (err || !stdout) return resolve([]);
        try {
          const parsed = JSON.parse(stdout.trim());
          if (Array.isArray(parsed)) return resolve(parsed.filter(Boolean));
          if (typeof parsed === 'string' && parsed.trim()) return resolve([parsed.trim()]);
        } catch (_) {}
        resolve([]);
      }
    );
  });
}

async function resolveWindowsPrinterName(requested) {
  const req = String(requested || '').trim();
  const installed = await getInstalledWindowsPrinters();
  if (!installed.length) return req;
  if (req) {
    const exact = installed.find((p) => p.toLowerCase() === req.toLowerCase());
    if (exact) return exact;
    const partial = installed.find((p) => p.toLowerCase().includes(req.toLowerCase()));
    if (partial) return partial;
  }
  const thermal = installed.find((p) => /80mm|pos-80|pos80|antech|xprinter/i.test(p));
  return thermal || req || installed[0];
}

function sendRawToWindowsPrinter(printerName, buffer) {
  return new Promise((resolve, reject) => {
    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const tmpBin = path.join(os.tmpdir(), `wukong_raw_${stamp}.bin`);
    const tmpPs1 = path.join(os.tmpdir(), `wukong_raw_${stamp}.ps1`);
    fs.writeFileSync(tmpBin, buffer);

    const safeName = String(printerName).replace(/'/g, "''");
    const safeBin = tmpBin.replace(/'/g, "''");
    const psScript = `
$code = @'
using System;
using System.Runtime.InteropServices;
public class RawWinSpoolV3 {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Ansi)]
  public class DOCINFOA {
    [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
  }
  [DllImport("winspool.Drv", EntryPoint="OpenPrinterA", SetLastError=true, CharSet=CharSet.Ansi, ExactSpelling=true, CallingConvention=CallingConvention.StdCall)]
  public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);
  [DllImport("winspool.Drv", SetLastError=true, ExactSpelling=true, CallingConvention=CallingConvention.StdCall)]
  public static extern bool ClosePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint="StartDocPrinterA", SetLastError=true, CharSet=CharSet.Ansi, ExactSpelling=true, CallingConvention=CallingConvention.StdCall)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);
  [DllImport("winspool.Drv", SetLastError=true, ExactSpelling=true, CallingConvention=CallingConvention.StdCall)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", SetLastError=true, ExactSpelling=true, CallingConvention=CallingConvention.StdCall)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", SetLastError=true, ExactSpelling=true, CallingConvention=CallingConvention.StdCall)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", SetLastError=true, ExactSpelling=true, CallingConvention=CallingConvention.StdCall)]
  public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);
  public static void Send(string name, byte[] data) {
    IntPtr h = IntPtr.Zero;
    IntPtr ptr = IntPtr.Zero;
    try {
      if (!OpenPrinter(name, out h, IntPtr.Zero)) throw new Exception("Cannot open printer: " + name + " (Err " + Marshal.GetLastWin32Error() + ")");
      DOCINFOA di = new DOCINFOA(); di.pDocName = "WuKong POS"; di.pDataType = "RAW";
      if (!StartDocPrinter(h, 1, di)) throw new Exception("StartDocPrinter failed");
      try {
        if (!StartPagePrinter(h)) throw new Exception("StartPagePrinter failed");
        ptr = Marshal.AllocCoTaskMem(data.Length);
        Marshal.Copy(data, 0, ptr, data.Length);
        int written = 0;
        bool ok = WritePrinter(h, ptr, data.Length, out written);
        EndPagePrinter(h);
        if (!ok || written <= 0) throw new Exception("WritePrinter failed");
      } finally { EndDocPrinter(h); }
    } finally {
      if (ptr != IntPtr.Zero) Marshal.FreeCoTaskMem(ptr);
      if (h != IntPtr.Zero) ClosePrinter(h);
    }
  }
}
'@
Add-Type -TypeDefinition $code
$bytes = [System.IO.File]::ReadAllBytes('${safeBin}')
[RawWinSpoolV3]::Send('${safeName}', $bytes)
`;
    fs.writeFileSync(tmpPs1, psScript, 'utf8');

    execFile(
      'powershell.exe',
      ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', tmpPs1],
      { windowsHide: true, timeout: 15000 },
      (err, _stdout, stderr) => {
        try { fs.unlinkSync(tmpBin); } catch (_) {}
        try { fs.unlinkSync(tmpPs1); } catch (_) {}
        if (err) return reject(new Error((stderr || err.message || 'USB print failed').trim()));
        resolve();
      }
    );
  });
}

function sendRawToLanPrinter(ip, port, buffer) {
  const attemptConnect = () => new Promise((resolve, reject) => {
    const sock = new net.Socket();
    let settled = false;
    const done = (err) => {
      if (settled) return;
      settled = true;
      try { sock.destroy(); } catch (_) {}
      if (err) reject(err);
      else resolve();
    };
    sock.setTimeout(3500);
    sock.setNoDelay(true);
    sock.on('timeout', () => done(new Error(`LAN printer offline/timeout at ${ip}:${port}`)));
    sock.on('error', (err) => done(new Error(`LAN error ${ip}:${port} (${err.message})`)));
    sock.connect(port, ip, () => {
      sock.write(buffer, () => {
        sock.end();
        setTimeout(() => done(null), 150);
      });
    });
  });

  return attemptConnect().catch(() => new Promise((r) => setTimeout(r, 250)).then(attemptConnect));
}

function scanLanPrinters() {
  const subnets = new Set();
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const iface of nets[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        const parts = iface.address.split('.');
        if (parts.length === 4) subnets.add(`${parts[0]}.${parts[1]}.${parts[2]}`);
      }
    }
  }
  if (!subnets.size) subnets.add('192.168.1');

  const tasks = [];
  const found = [];
  for (const prefix of subnets) {
    for (let i = 1; i <= 254; i++) {
      const ip = `${prefix}.${i}`;
      tasks.push(new Promise((resolve) => {
        const sock = new net.Socket();
        let finished = false;
        const end = (ok) => {
          if (finished) return;
          finished = true;
          try { sock.destroy(); } catch (_) {}
          if (ok && !found.includes(ip)) found.push(ip);
          resolve();
        };
        sock.setTimeout(450);
        sock.on('timeout', () => end(false));
        sock.on('error', () => end(false));
        sock.connect(9100, ip, () => end(true));
      }));
    }
  }
  return Promise.all(tasks).then(() => found.sort());
}

function buildReceiptHtml(snippet) {
  const clean = String(snippet || '').replace(GOOGLE_FONT_RE, '');
  if (/<html/i.test(clean)) return clean;
  return `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><style>
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body {
      margin: 0; padding: 0; width: 288px; overflow: hidden;
      background: #ffffff !important; color: #000000 !important;
      font-family: 'Kantumruy Pro', 'Khmer OS Battambang', 'Khmer OS Siemreap', 'Leelawadee UI', 'Segoe UI', sans-serif !important;
      font-size: 13px; font-weight: 700; line-height: 1.45;
    }
    .sheet { width: 288px; padding: 6px 6px 10px 6px; background: #ffffff; color: #000000; }
    .sheet > div { max-width: 100% !important; }
    .print-dark-banner, .print-dark-banner * { background: #000000 !important; color: #ffffff !important; }
    img { max-width: 100%; height: auto; }
    table { width: 100%; border-collapse: collapse; }
  </style></head><body><div class="sheet">${clean}</div></body></html>`;
}

// Convert BGRA bitmap -> Universal ESC* 24-dot double-density bit-image + Hardware Buzzer Beep (ESC B 3 2)
function bgraToEscStar24(bgra, srcW, srcH, targetW, enableBeep) {
  const safeH = Math.min(srcH, Math.floor(bgra.length / (srcW * 4)));
  if (safeH <= 0) return null;

  const dstH = Math.max(1, Math.round((safeH * targetW) / srcW));
  const mono = new Uint8Array(targetW * dstH);
  let firstDarkY = -1;
  let lastDarkY = -1;
  let darkCount = 0;

  for (let y = 0; y < dstH; y++) {
    const sy = Math.min(safeH - 1, Math.floor((y * safeH) / dstH));
    for (let x = 0; x < targetW; x++) {
      const sx = Math.min(srcW - 1, Math.floor((x * srcW) / targetW));
      const idx = (sy * srcW + sx) * 4;
      const b = bgra[idx];
      const g = bgra[idx + 1];
      const r = bgra[idx + 2];
      const lum = (r * 299 + g * 587 + b * 114) / 1000;
      if (lum < 195) {
        mono[y * targetW + x] = 1;
        darkCount++;
        if (firstDarkY < 0) firstDarkY = y;
        lastDarkY = y;
      }
    }
  }

  if (lastDarkY < 0 || darkCount < 15) return null;

  const startY = Math.max(0, firstDarkY - 8);
  const endY = Math.min(dstH - 1, lastDarkY + 20);
  const chunks = [];

  // ESC @ (Initialize printer)
  chunks.push(Buffer.from([0x1B, 0x40]));
  // ESC B 3 2 (Hardware buzzer beep 3 times x 200ms at every station!)
  if (enableBeep) {
    chunks.push(Buffer.from([0x1B, 0x42, 0x03, 0x02]));
  }
  // ESC a 1 (Center align) + ESC 3 24 (Exact 24-dot line spacing)
  chunks.push(Buffer.from([0x1B, 0x61, 0x01, 0x1B, 0x33, 24]));

  const nL = targetW & 0xFF;
  const nH = (targetW >> 8) & 0xFF;

  for (let bandY = startY; bandY <= endY; bandY += 24) {
    const bandBuf = Buffer.alloc(5 + targetW * 3 + 1);
    bandBuf[0] = 0x1B;
    bandBuf[1] = 0x2A;
    bandBuf[2] = 0x21;
    bandBuf[3] = nL;
    bandBuf[4] = nH;
    let pos = 5;

    for (let x = 0; x < targetW; x++) {
      for (let bByte = 0; bByte < 3; bByte++) {
        let slice = 0;
        for (let bit = 0; bit < 8; bit++) {
          const y = bandY + bByte * 8 + bit;
          if (y <= endY && y < dstH && mono[y * targetW + x]) {
            slice |= (1 << (7 - bit));
          }
        }
        bandBuf[pos++] = slice;
      }
    }
    bandBuf[pos] = 0x0A; // LF
    chunks.push(bandBuf);
  }

  // ESC 2 (Default spacing) + ESC d 5 (Feed 5 lines past cutter) + GS V 66 3 (Partial Auto-Cut)
  chunks.push(Buffer.from([0x1B, 0x32, 0x1B, 0x64, 0x05, 0x1D, 0x56, 0x42, 0x03]));
  return Buffer.concat(chunks);
}

async function captureWindowToEscPos(tmpHtml, enableBeep, useOffscreen) {
  const win = new BrowserWindow({
    show: false,
    width: 576,
    height: 1200,
    useContentSize: true,
    backgroundColor: '#ffffff',
    paintWhenInitiallyHidden: true,
    webPreferences: {
      offscreen: Boolean(useOffscreen),
      backgroundThrottling: false,
      contextIsolation: true
    }
  });

  try {
    await win.loadFile(tmpHtml);
    win.webContents.setZoomFactor(2.0);
    await win.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(() => true) : true').catch(() => {});
    await new Promise((r) => setTimeout(r, 120));

    const cssHeight = await win.webContents.executeJavaScript(
      'Math.max(100, Math.ceil((document.body && document.body.scrollHeight) || 240))'
    );
    const targetH = Math.min(4800, Math.max(200, Math.ceil(cssHeight * 2) + 24));
    win.setContentSize(576, targetH);
    if (useOffscreen && typeof win.webContents.invalidate === 'function') {
      win.webContents.invalidate();
    }
    await new Promise((r) => setTimeout(r, 240));

    const rawImg = await win.webContents.capturePage();
    const normImg = rawImg.resize({ width: 576 });
    const size = normImg.getSize();
    const bgra = normImg.toBitmap({ scaleFactor: 1.0 });
    return bgraToEscStar24(bgra, size.width, size.height, 576, enableBeep);
  } finally {
    try { win.destroy(); } catch (_) {}
  }
}

async function renderHtmlToEscPos(htmlContent, plainText, enableBeep) {
  const htmlDoc = buildReceiptHtml(
    htmlContent && String(htmlContent).trim()
      ? htmlContent
      : `<pre style="white-space:pre-wrap;font-size:13px;font-weight:700;margin:0;">${String(plainText || 'WuKong POS Receipt').replace(/</g, '&lt;')}</pre>`
  );
  const tmpHtml = path.join(os.tmpdir(), `wukong_receipt_${Date.now()}_${Math.random().toString(36).slice(2)}.html`);
  fs.writeFileSync(tmpHtml, htmlDoc, 'utf8');

  try {
    // Try offscreen capture first; if blank on any GPU driver, automatically retry standard hidden window
    let escBuf = await captureWindowToEscPos(tmpHtml, enableBeep, true);
    if (!escBuf) {
      escBuf = await captureWindowToEscPos(tmpHtml, enableBeep, false);
    }
    if (!escBuf) {
      throw new Error('Rendered receipt image is blank');
    }
    return escBuf;
  } finally {
    try { fs.unlinkSync(tmpHtml); } catch (_) {}
  }
}

function enqueuePrint(payload, globalBeepDefault) {
  const job = async () => {
    const target = String((payload && payload.printer) || '').trim();
    const html = (payload && (payload.html || payload.fullHtml)) || '';
    const text = (payload && payload.text) || '';
    const enableBeep = (payload && payload.beep !== undefined) ? Boolean(payload.beep) : Boolean(globalBeepDefault);

    const escBuf = await renderHtmlToEscPos(html, text, enableBeep);
    const m = target.match(IP_REGEX);
    if (m) {
      const ip = m[1];
      const port = m[2] ? parseInt(m[2], 10) : 9100;
      await sendRawToLanPrinter(ip, port, escBuf);
      return `LAN ${ip}:${port} [Beep=${enableBeep ? 'ON' : 'OFF'}, ${escBuf.length}B]`;
    } else {
      const resolved = await resolveWindowsPrinterName(target);
      await sendRawToWindowsPrinter(resolved, escBuf);
      return `USB '${resolved}' [Beep=${enableBeep ? 'ON' : 'OFF'}, ${escBuf.length}B]`;
    }
  };
  const next = printQueue.then(job, job);
  printQueue = next.catch(() => {});
  return next;
}

// ============================================================================
// 3. BUILT-IN UI PAGES & INJECTED POS SETTINGS ADD/DELETE/BEEP PLUGIN
// ============================================================================
function buildLauncherHtml() {
  return `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title>WuKong POS Desktop</title><style>
    body{margin:0;font-family:'Kantumruy Pro','Leelawadee UI',sans-serif;background:#181412;color:#f5efe6;display:flex;align-items:center;justify-content:center;min-height:100vh;}
    .card{width:100%;max-width:560px;background:#241e1b;border:1px solid #443832;border-radius:18px;padding:28px;box-shadow:0 20px 50px rgba(0,0,0,.5);}
    h1{margin:0 0 8px;color:#fbbf24;font-size:22px;} p{margin:0 0 16px;color:#cbbba8;font-size:14px;line-height:1.5;}
    label{display:block;font-size:13px;font-weight:700;margin-bottom:6px;color:#fde68a;}
    input{width:100%;box-sizing:border-box;padding:12px 14px;border-radius:10px;border:1px solid #52433b;background:#14100e;color:#fff;font-size:14px;margin-bottom:14px;}
    button{width:100%;padding:13px;border:0;border-radius:10px;background:#f59e0b;color:#1c1917;font-size:15px;font-weight:800;cursor:pointer;margin-bottom:8px;}
    .btn2{background:#332b26;color:#f5efe6;}
    .status{margin-top:10px;padding:10px 12px;border-radius:10px;background:#120f0d;color:#6ee7b7;font-size:13px;}
  </style></head><body><div class="card">
    <h1>🍜 WuKong POS Desktop App v3.2</h1>
    <p>ដាក់ Link គេហទំព័រ WuKong POS របស់អ្នកតែម្តងគត់ — លើកក្រោយបើក App ចូលលក់ភ្លាម មានប្រព័ន្ធព្រីន USB + LAN + ប៊ីបគ្រប់ផ្នែកស្រាប់នៅខាងក្នុង។</p>
    <label for="url">Link គេហទំព័រ WuKong POS (GitHub Pages)</label>
    <input id="url" placeholder="https://sings6912-debug.github.io/.../pos_2in1_wukong.html" />
    <button onclick="saveUrl()">🚀 រក្សាទុក និងបើកកម្មវិធី POS</button>
    <button class="btn2" onclick="location.href='/printer-manager'">🖨️ គ្រប់គ្រងម៉ាស៊ីនព្រីន (Add / លុប / តេស្ត)</button>
    <div class="status" id="st">✅ Built-in Silent Print Server កំពុងដំណើរការ (Port ${activePort} • USB + LAN + Beep)</div>
  </div><script>
    fetch('/config').then(r=>r.json()).then(d=>{if(d&&d.posUrl)document.getElementById('url').value=d.posUrl;}).catch(()=>{});
    async function saveUrl(){
      const val=document.getElementById('url').value.trim();
      if(!/^https?:\\/\\//i.test(val)){document.getElementById('st').textContent='⚠️ សូមវាយ Link ចាប់ផ្តើមដោយ https://';return;}
      await fetch('/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({posUrl:val})});
      window.location.href=val;
    }
  </script></body></html>`;
}

function buildPrinterManagerHtml() {
  return `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title>គ្រប់គ្រងម៉ាស៊ីនព្រីន WuKong POS</title><style>
    body{font-family:'Kantumruy Pro','Leelawadee UI',sans-serif;background:#181412;color:#f5efe6;margin:0;padding:18px;}
    .wrap{max-width:680px;margin:0 auto;background:#241e1b;border:1px solid #3c322d;border-radius:16px;padding:20px;}
    h1{margin:0 0 6px;font-size:20px;color:#fbbf24;} p{margin:0 0 14px;color:#cbbba8;font-size:13px;}
    .row{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap;}
    input{flex:1;min-width:200px;padding:10px 12px;border-radius:10px;border:1px solid #4a3d36;background:#14100e;color:#fff;font-size:13px;}
    button{padding:9px 14px;border-radius:10px;border:0;font-weight:700;cursor:pointer;font-size:12px;}
    .btn-add{background:#10b981;color:#052e16;} .btn-scan{background:#0284c7;color:#fff;}
    .btn-test{background:#f59e0b;color:#1c1917;} .btn-del{background:#ef4444;color:#fff;}
    .card{display:flex;align-items:center;justify-content:space-between;background:#1c1715;border:1px solid #362d28;padding:10px 12px;border-radius:10px;margin-bottom:8px;gap:8px;flex-wrap:wrap;}
    .badge{font-size:11px;padding:2px 8px;border-radius:999px;background:#2e2622;color:#fbbf24;}
    .beep-bar{display:flex;align-items:center;justify-content:space-between;background:#1c1715;border:1px solid #443832;padding:10px 12px;border-radius:10px;margin-bottom:14px;font-size:13px;}
    #log{margin-top:12px;padding:10px;border-radius:10px;background:#120f0d;color:#a7f3d0;font-size:12px;}
  </style></head><body><div class="wrap">
    <h1>🖨️ គ្រប់គ្រងម៉ាស៊ីនព្រីន (Add / លុប / តេស្ត + ប៊ីប)</h1>
    <p>ភ្ជាប់ស្រាប់នៅក្នុង App តែមួយ • គាំទ្រទាំង USB (80mm Series Printer) និង LAN (192.168.1.x)</p>
    <div class="beep-bar">
      <span>🔊 <b>បើកសំឡេងប៊ីប ៣ ដងគ្រប់ផ្នែកពេលព្រីនបុង</b> (Hardware Buzzer)</span>
      <label style="cursor:pointer;"><input type="checkbox" id="beepToggle" checked onchange="toggleBeep()" style="width:auto;min-width:auto;margin:0 6px 0 0;"> បើក (ON)</label>
    </div>
    <div class="row">
      <input id="inp" placeholder="វាយ IP LAN (ឧ. 192.168.1.92) ឬ ឈ្មោះ USB..." />
      <button class="btn-add" onclick="addP()">➕ Add ម៉ាស៊ីនព្រីន</button>
      <button class="btn-scan" onclick="scanLan()">🔍 ស្កេន LAN</button>
    </div>
    <div id="list"></div>
    <div id="log">រួចរាល់ (Ready)</div>
  </div><script>
    let winP=[], savedP=[];
    function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
    async function loadData(){
      const [pr,cfg]=await Promise.all([fetch('/printers').then(r=>r.json()),fetch('/config').then(r=>r.json())]);
      savedP=pr.saved||[]; winP=(pr.printers||[]).filter(p=>!savedP.includes(p));
      document.getElementById('beepToggle').checked=cfg.beepEnabled!==false;
      render();
    }
    function render(){
      let h='';
      winP.forEach(p=>{if(/80mm|pos|antech|xprinter/i.test(p)){h+='<div class="card"><div><b>'+esc(p)+'</b> <span class="badge">USB Windows</span></div><div><button class="btn-test" onclick="testP(\\''+esc(p)+'\\')">🔊 តេស្ត + ប៊ីប</button></div></div>';}});
      savedP.forEach(p=>{h+='<div class="card"><div><b>'+esc(p)+'</b> <span class="badge">LAN / Custom</span></div><div style="display:flex;gap:6px;"><button class="btn-test" onclick="testP(\\''+esc(p)+'\\')">🔊 តេស្ត + ប៊ីប</button><button class="btn-del" onclick="delP(\\''+esc(p)+'\\')">🗑️ លុប</button></div></div>';});
      document.getElementById('list').innerHTML=h||'<div style="font-size:13px;color:#aaa;">គ្មានម៉ាស៊ីនព្រីនទេ — ចុច ➕ Add ឬ 🔍 ស្កេន LAN</div>';
    }
    async function toggleBeep(){
      const on=document.getElementById('beepToggle').checked;
      await fetch('/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({beepEnabled:on})});
      document.getElementById('log').textContent=on?'🔊 បានបើកសំឡេងប៊ីបគ្រប់ផ្នែក (ON)':'🔇 បានបិទសំឡេងប៊ីប (OFF)';
    }
    async function addP(){
      const v=document.getElementById('inp').value.trim(); if(!v)return;
      const d=await fetch('/printers/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({printer:v})}).then(r=>r.json());
      savedP=d.saved||savedP; document.getElementById('inp').value=''; render();
      document.getElementById('log').textContent='✅ បានបន្ថែមម៉ាស៊ីនព្រីន: '+v;
    }
    async function delP(v){
      if(!confirm('លុបម៉ាស៊ីនព្រីន '+v+' ?'))return;
      const d=await fetch('/printers/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({printer:v})}).then(r=>r.json());
      savedP=d.saved||savedP; render();
      document.getElementById('log').textContent='🗑️ បានលុប: '+v;
    }
    async function testP(v){
      document.getElementById('log').textContent='⏳ កំពុងបាញ់តេស្តទៅ '+v+'...';
      const d=await fetch('/print',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({printer:v,beep:document.getElementById('beepToggle').checked,html:'<div style="text-align:center;border:2px solid #000;padding:8px;"><div style="font-size:16px;font-weight:800;">WUKONG POS TEST</div><div style="font-size:13px;">'+esc(v)+'</div><div style="font-size:14px;margin-top:6px;">ព្រីនច្បាស់ + ឮសំឡេងប៊ីប ✓</div></div>',text:'WUKONG TEST '+v})}).then(r=>r.json());
      document.getElementById('log').textContent=d.ok?('✅ ជោគជ័យ: '+d.info):('❌ បរាជ័យ: '+d.error);
    }
    async function scanLan(){
      document.getElementById('log').textContent='🔍 កំពុងស្កេនរក IP LAN ក្នុងហាង (សូមរង់ចាំ ២ វិនាទី)...';
      const d=await fetch('/scan-lan').then(r=>r.json());
      const found=d.found||[]; savedP=d.saved||savedP; render();
      document.getElementById('log').textContent=found.length?('✅ រកឃើញ IP LAN: '+found.join(', ')):'⚠️ រកមិនឃើញ IP LAN ថ្មីទេ (ពិនិត្យភ្លើង & ខ្សែ LAN)';
    }
    loadData();
  </script></body></html>`;
}

function buildInjectedPosPlugin(port) {
  return `(function () {
  'use strict';
  if (window.__WUKONG_DESKTOP_PRINTER_UI_V32__) return;
  window.__WUKONG_DESKTOP_PRINTER_UI_V32__ = true;

  const BRIDGE_BASE = (location.hostname === '127.0.0.1' || location.hostname === 'localhost') && location.port
    ? location.origin
    : 'http://127.0.0.1:${port}';
  const STORAGE_KEY = 'wukong_custom_printers_v3';
  let didInitialSync = false;

  function loadCustomPrinters() {
    try {
      const arr = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }
  function saveCustomPrinters(list) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list || [])); } catch (_) {}
  }

  function playCashierChime() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const now = ctx.currentTime;
      [880, 1174.66].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.1);
        gain.gain.setValueAtTime(0.18, now + i * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.1);
        osc.stop(now + i * 0.1 + 0.16);
      });
    } catch (_) {}
  }

  function patchBridgeFunctions() {
    if (window.state && window.state.settings) {
      window.state.settings.bridgeUrl = BRIDGE_BASE + '/print';
      const urlInp = document.getElementById('set-bridge-url');
      if (urlInp && urlInp.value !== BRIDGE_BASE + '/print') {
        urlInp.value = BRIDGE_BASE + '/print';
      }
    }

    if (typeof window.sendToLocalPrintBridge === 'function' && !window.sendToLocalPrintBridge.__wkPatched) {
      const origSend = window.sendToLocalPrintBridge;
      const wrapped = async function (payload) {
        playCashierChime();
        const enriched = Object.assign({ beep: true }, payload || {});
        return await origSend.call(this, enriched);
      };
      wrapped.__wkPatched = true;
      window.sendToLocalPrintBridge = wrapped;
    }

    if (!didInitialSync && typeof window.checkPrintBridge === 'function') {
      didInitialSync = true;
      window.checkPrintBridge(false);
      if (typeof window.loadInstalledPrinters === 'function') {
        window.loadInstalledPrinters(false);
      }
    }
  }

  function renderBoxContent(box) {
    const list = loadCustomPrinters();
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    box.innerHTML = \`
      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div class="font-bold text-amber-300 text-sm">🖨️ បន្ថែម / លុប ម៉ាស៊ីនព្រីន (Add / Delete + ឮប៊ីបគ្រប់ផ្នែក)</div>
        <div class="flex gap-1.5">
          <button type="button" id="wk-btn-scan" class="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold">🔍 ស្កេន LAN</button>
          <button type="button" id="wk-btn-toggle-add" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">➕ Add ម៉ាស៊ីនព្រីន</button>
        </div>
      </div>
      <div id="wk-form-add" class="hidden grid grid-cols-1 sm:grid-cols-4 gap-2 mb-2 p-2.5 rounded-lg bg-black/45 border border-white/10">
        <input id="wk-inp-label" placeholder="ឈ្មោះផ្នែក (ឧ. ទឹក / មីហឹរ)" class="px-2.5 py-1.5 rounded bg-bgCard border border-white/15 text-xs text-cream" />
        <input id="wk-inp-target" placeholder="IP LAN ឬ ឈ្មោះ USB (ឧ. 192.168.1.92)" class="px-2.5 py-1.5 rounded bg-bgCard border border-white/15 text-xs text-cream" />
        <select id="wk-inp-station" class="px-2.5 py-1.5 rounded bg-bgCard border border-white/15 text-xs text-cream">
          <option value="">-- ជ្រើសស្ថានីយ៍ (ស្រេចចិត្ត) --</option>
          <option value="CASHIER">1. Cashier (បុងភ្ញៀវ)</option>
          <option value="DRINKS">2. Drinks (ម៉ាស៊ីនទឹក)</option>
          <option value="NOODLES">3. Noodles (ម៉ាស៊ីនមីហឹរ)</option>
          <option value="SNACKS">4. Snacks (ម៉ាស៊ីននំ)</option>
          <option value="HOTPOT">5. Hot Pot (ម៉ាស៊ីន Hot Pot)</option>
        </select>
        <button type="button" id="wk-btn-save-add" class="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs">💾 រក្សាទុក</button>
      </div>
      <div class="space-y-1.5">
        \${list.length === 0
          ? '<div class="text-xs text-cream/65">ចុច «➕ Add ម៉ាស៊ីនព្រីន» ដើម្បីបន្ថែម USB ឬ IP LAN ថ្មី ឬចុច «🔍 ស្កេន LAN» ដើម្បីរកម៉ាស៊ីនព្រីនស្វ័យប្រវត្តិ។</div>'
          : list.map((item, idx) => \`
            <div class="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-bgCard border border-white/10 text-xs">
              <div>
                <span class="font-bold text-cream">\${esc(item.label || item.target)}</span>
                <span class="ml-1.5 px-2 py-0.5 rounded bg-white/10 text-amber-300 font-mono">\${esc(item.target)}</span>
                \${item.station ? \`<span class="ml-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">\${esc(item.station)}</span>\` : ''}
              </div>
              <div class="flex gap-1.5">
                <button type="button" data-wk-test="\${idx}" class="px-2 py-1 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/35 font-bold">🔊 តេស្ត + ប៊ីប</button>
                <button type="button" data-wk-del="\${idx}" class="px-2 py-1 rounded bg-red-500/20 text-red-300 hover:bg-red-500/35 font-bold">🗑️ លុប</button>
              </div>
            </div>
          \`).join('')}
      </div>
    \`;

    document.getElementById('wk-btn-toggle-add').onclick = () => {
      document.getElementById('wk-form-add').classList.toggle('hidden');
    };

    document.getElementById('wk-btn-save-add').onclick = async () => {
      const label = document.getElementById('wk-inp-label').value.trim();
      const target = document.getElementById('wk-inp-target').value.trim();
      const station = document.getElementById('wk-inp-station').value;
      if (!target) {
        if (typeof showToast === 'function') showToast('⚠️ សូមវាយ IP LAN ឬ ឈ្មោះម៉ាស៊ីនព្រីន!', 'error');
        return;
      }
      const next = loadCustomPrinters();
      if (!next.some(x => x.target === target)) {
        next.push({ label: label || target, target, station });
        saveCustomPrinters(next);
      }
      try {
        await fetch(BRIDGE_BASE + '/printers/add', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ printer: target })
        });
      } catch (_) {}
      const mapIds = {
        CASHIER: 'set-printer-cashier',
        DRINKS: 'set-printer-drinks',
        NOODLES: 'set-printer-noodles',
        SNACKS: 'set-printer-snacks',
        HOTPOT: 'set-printer-hotpot'
      };
      if (station && mapIds[station]) {
        const el = document.getElementById(mapIds[station]);
        if (el) el.value = target;
      }
      if (typeof loadInstalledPrinters === 'function') loadInstalledPrinters(false);
      if (typeof showToast === 'function') showToast('✅ បានបន្ថែមម៉ាស៊ីនព្រីន ' + target, 'success');
      renderBoxContent(box);
    };

    document.getElementById('wk-btn-scan').onclick = async () => {
      if (typeof showToast === 'function') showToast('🔍 កំពុងស្កេនរកម៉ាស៊ីន LAN ក្នុងហាង...', 'info');
      try {
        const r = await fetch(BRIDGE_BASE + '/scan-lan');
        const d = await r.json();
        const found = Array.isArray(d.found) ? d.found : [];
        if (found.length) {
          const cur = loadCustomPrinters();
          found.forEach(ip => {
            if (!cur.some(x => x.target === ip)) cur.push({ label: 'LAN ' + ip, target: ip, station: '' });
          });
          saveCustomPrinters(cur);
          if (typeof loadInstalledPrinters === 'function') loadInstalledPrinters(false);
          if (typeof showToast === 'function') showToast('✅ រកឃើញ IP LAN: ' + found.join(', '), 'success');
          renderBoxContent(box);
        } else {
          if (typeof showToast === 'function') showToast('⚠️ រកមិនឃើញ IP LAN ថ្មីទេ (ពិនិត្យភ្លើង & ខ្សែ LAN)', 'error');
        }
      } catch (_) {}
    };

    box.querySelectorAll('[data-wk-del]').forEach(btn => {
      btn.onclick = async () => {
        const idx = Number(btn.getAttribute('data-wk-del'));
        const cur = loadCustomPrinters();
        const removed = cur[idx];
        if (!removed) return;
        cur.splice(idx, 1);
        saveCustomPrinters(cur);
        try {
          await fetch(BRIDGE_BASE + '/printers/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ printer: removed.target })
          });
        } catch (_) {}
        if (typeof loadInstalledPrinters === 'function') loadInstalledPrinters(false);
        if (typeof showToast === 'function') showToast('🗑️ បានលុបម៉ាស៊ីនព្រីន ' + removed.target, 'info');
        renderBoxContent(box);
      };
    });

    box.querySelectorAll('[data-wk-test]').forEach(btn => {
      btn.onclick = async () => {
        const idx = Number(btn.getAttribute('data-wk-test'));
        const item = loadCustomPrinters()[idx];
        if (!item) return;
        playCashierChime();
        try {
          const r = await fetch(BRIDGE_BASE + '/print', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              printer: item.target,
              beep: true,
              html: '<div style="text-align:center;border:2px solid #000;padding:8px;"><div style="font-size:16px;font-weight:800;">WUKONG POS TEST</div><div style="font-size:13px;">' + esc(item.label) + ' (' + esc(item.target) + ')</div><div style="font-size:14px;margin-top:6px;">ព្រីនច្បាស់ + ឮសំឡេងប៊ីប ✓</div></div>',
              text: 'WUKONG TEST ' + item.target
            })
          });
          const d = await r.json();
          if (typeof showToast === 'function') {
            showToast(d.ok ? '✅ ព្រីន + ប៊ីប ជោគជ័យ: ' + item.target : '⚠️ បរាជ័យ: ' + d.error, d.ok ? 'success' : 'error');
          }
        } catch (e) {
          if (typeof showToast === 'function') showToast('⚠️ ' + (e.message || 'Print failed'), 'error');
        }
      };
    });
  }

  function ensureMounted() {
    patchBridgeFunctions();
    const bar = document.getElementById('detected-printers-bar');
    if (!bar || !bar.parentElement) return;
    if (document.getElementById('wk-desktop-printer-mgr')) return;
    const box = document.createElement('div');
    box.id = 'wk-desktop-printer-mgr';
    box.className = 'mt-3 p-3 rounded-xl border border-amber-400/35 bg-black/35';
    bar.parentElement.appendChild(box);
    renderBoxContent(box);
  }

  setInterval(ensureMounted, 900);
})();`;
}

// ============================================================================
// 4. EMBEDDED HTTP SERVER (SERVES POS FILES + PRINT API + PRINTER MANAGER)
// ============================================================================
function writeResponse(res, status, contentType, body) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body || ''), 'utf8');
  res.writeHead(status, {
    'Content-Type': contentType,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    'Access-Control-Allow-Private-Network': 'true',
    'Content-Length': buf.length
  });
  res.end(buf);
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (_) { resolve({}); }
    });
  });
}

function createRequestHandler() {
  return async (req, res) => {
    const rawUrl = (req.url || '/').split('?')[0];
    const lowerPath = rawUrl.toLowerCase();

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
        'Access-Control-Allow-Private-Network': 'true'
      });
      return res.end();
    }

    if (req.method === 'GET' && lowerPath === '/launcher') {
      return writeResponse(res, 200, 'text/html; charset=utf-8', buildLauncherHtml());
    }

    if (req.method === 'GET' && lowerPath === '/printer-manager') {
      return writeResponse(res, 200, 'text/html; charset=utf-8', buildPrinterManagerHtml());
    }

    if (req.method === 'GET' && lowerPath === '/config') {
      const cfg = loadConfig();
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        posUrl: cfg.posUrl,
        beepEnabled: cfg.beepEnabled,
        hasLocalPos: Boolean(detectedWebRoot && detectedEntryFile)
      }));
    }

    if (req.method === 'POST' && lowerPath === '/config') {
      const body = await readJsonBody(req);
      const cfg = loadConfig();
      if (body.posUrl !== undefined) cfg.posUrl = String(body.posUrl).trim();
      if (typeof body.beepEnabled === 'boolean') cfg.beepEnabled = body.beepEnabled;
      saveConfig(cfg);
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        posUrl: cfg.posUrl,
        beepEnabled: cfg.beepEnabled
      }));
    }

    if (req.method === 'GET' && lowerPath === '/printers') {
      const cfg = loadConfig();
      const winList = await getInstalledWindowsPrinters();
      const merged = [...winList];
      for (const p of cfg.savedPrinters) {
        if (!merged.includes(p)) merged.push(p);
      }
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        printers: merged,
        saved: cfg.savedPrinters
      }));
    }

    if (req.method === 'POST' && lowerPath === '/printers/add') {
      const body = await readJsonBody(req);
      const target = String(body.printer || '').trim();
      const cfg = loadConfig();
      if (target && !cfg.savedPrinters.includes(target)) {
        cfg.savedPrinters.push(target);
        saveConfig(cfg);
      }
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        saved: cfg.savedPrinters
      }));
    }

    if (req.method === 'POST' && lowerPath === '/printers/delete') {
      const body = await readJsonBody(req);
      const target = String(body.printer || '').trim().toLowerCase();
      const cfg = loadConfig();
      cfg.savedPrinters = cfg.savedPrinters.filter((x) => x.toLowerCase() !== target);
      saveConfig(cfg);
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        saved: cfg.savedPrinters
      }));
    }

    if (req.method === 'GET' && lowerPath === '/scan-lan') {
      const found = await scanLanPrinters();
      const cfg = loadConfig();
      for (const ip of found) {
        if (!cfg.savedPrinters.includes(ip)) cfg.savedPrinters.push(ip);
      }
      saveConfig(cfg);
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        found,
        saved: cfg.savedPrinters
      }));
    }

    if (req.method === 'POST' && lowerPath === '/print') {
      const body = await readJsonBody(req);
      const cfg = loadConfig();
      try {
        const info = await enqueuePrint(body, cfg.beepEnabled);
        return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, info }));
      } catch (err) {
        return writeResponse(res, 500, 'application/json; charset=utf-8', JSON.stringify({
          ok: false,
          error: err.message || 'Print error'
        }));
      }
    }

    // Serve local POS files if packaged inside repo / extraResources
    if (req.method === 'GET' && detectedWebRoot) {
      let relPath = rawUrl === '/' ? `/${detectedEntryFile}` : rawUrl;
      relPath = decodeURIComponent(relPath).replace(/^\/+/, '');
      const fullPath = path.resolve(detectedWebRoot, relPath);
      if (fullPath.startsWith(path.resolve(detectedWebRoot)) && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        const ext = path.extname(fullPath).toLowerCase();
        const mime = MIME_TYPES[ext] || 'application/octet-stream';
        return writeResponse(res, 200, mime, fs.readFileSync(fullPath));
      }
    }

    return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
      ok: true,
      service: 'WuKong POS Desktop Print Engine v3.2',
      port: activePort
    }));
  };
}

function startEmbeddedServer() {
  return new Promise((resolve) => {
    const handler = createRequestHandler();
    const serverV4 = http.createServer(handler);

    serverV4.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        const fallback = http.createServer(handler);
        fallback.listen(0, '127.0.0.1', () => {
          activePort = fallback.address().port;
          resolve(activePort);
        });
      } else {
        resolve(PREFERRED_PORT);
      }
    });

    serverV4.listen(PREFERRED_PORT, '127.0.0.1', () => {
      activePort = PREFERRED_PORT;
      try {
        const serverV6 = http.createServer(handler);
        serverV6.on('error', () => {});
        serverV6.listen(PREFERRED_PORT, '::1');
      } catch (_) {}
      resolve(activePort);
    });
  });
}

// ============================================================================
// 5. ELECTRON WINDOWS & MENU
// ============================================================================
function openPrinterManagerWindow() {
  if (printerMgrWindow && !printerMgrWindow.isDestroyed()) {
    printerMgrWindow.focus();
    return;
  }
  printerMgrWindow = new BrowserWindow({
    width: 740,
    height: 620,
    parent: mainWindow || undefined,
    title: 'គ្រប់គ្រងម៉ាស៊ីនព្រីន WuKong POS',
    icon: findAppIcon(),
    backgroundColor: '#181412',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  printerMgrWindow.loadURL(`http://127.0.0.1:${activePort}/printer-manager`);
  printerMgrWindow.on('closed', () => { printerMgrWindow = null; });
}

function buildAppMenu() {
  const loginSettings = app.getLoginItemSettings();
  const submenu = [
    { label: '🖨️ គ្រប់គ្រងម៉ាស៊ីនព្រីន (Add / លុប / ប៊ីប)', click: () => openPrinterManagerWindow() },
    { label: '🔄 ផ្ទុកទំព័រឡើងវិញ (Reload)', accelerator: 'F5', click: () => mainWindow && mainWindow.reload() }
  ];
  if (detectedWebRoot && detectedEntryFile) {
    submenu.push({
      label: '🏠 បើក POS ក្នុងម៉ាស៊ីន (Local Offline)',
      click: () => mainWindow && mainWindow.loadURL(`http://127.0.0.1:${activePort}/${detectedEntryFile}`)
    });
  }
  submenu.push(
    { label: '🔗 ប្តូរ Link POS Online', click: () => mainWindow && mainWindow.loadURL(`http://127.0.0.1:${activePort}/launcher`) },
    { type: 'separator' },
    {
      label: '🚀 បើក App អូតូពេលបើកកុំព្យូទ័រ',
      type: 'checkbox',
      checked: Boolean(loginSettings.openAtLogin),
      click: (menuItem) => {
        app.setLoginItemSettings({ openAtLogin: menuItem.checked });
      }
    },
    { type: 'separator' },
    { label: '❌ បិទកម្មវិធី', role: 'quit' }
  );

  const menu = Menu.buildFromTemplate([
    { label: 'WuKong POS', submenu },
    { label: '🖨️ ម៉ាស៊ីនព្រីន (Add / លុប)', click: () => openPrinterManagerWindow() }
  ]);
  Menu.setApplicationMenu(menu);
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 820,
    title: 'WuKong POS 2-in-1 Pro',
    icon: findAppIcon(),
    backgroundColor: '#181412',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.maximize();

  mainWindow.webContents.on('did-finish-load', () => {
    const curUrl = mainWindow.webContents.getURL() || '';
    if (!curUrl.includes('/launcher') && !curUrl.includes('/printer-manager')) {
      mainWindow.webContents.executeJavaScript(buildInjectedPosPlugin(activePort)).catch(() => {});
    }
  });

  const cfg = loadConfig();
  if (detectedWebRoot && detectedEntryFile) {
    mainWindow.loadURL(`http://127.0.0.1:${activePort}/${detectedEntryFile}`);
  } else if (cfg.posUrl && /^https?:\/\//i.test(cfg.posUrl)) {
    mainWindow.loadURL(cfg.posUrl);
  } else {
    mainWindow.loadURL(`http://127.0.0.1:${activePort}/launcher`);
  }

  buildAppMenu();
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
    const found = findLocalWebApp();
    detectedWebRoot = found.root;
    detectedEntryFile = found.entry;
    await startEmbeddedServer();
    createMainWindow();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
