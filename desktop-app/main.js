/**
 * WuKong POS Desktop App - All-in-One main.js (v3.3)
 * Drop directly into: desktop-app/main.js (Zero extra npm packages required!)
 *
 * Included Features:
 * 1. Direct USB RAW (WinSpool) + Direct LAN TCP 9100 using ESC* 24-dot (fixes blank short paper)
 * 2. Hardware Buzzer Beep (ESC B 3 2) on EVERY station (USB & LAN) + Cashier PC chime
 * 3. Dynamic Add / Remove / Toggle Printers (ថែម/ថយ ម៉ាស៊ីនព្រីន) + Multi-Printer Fan-Out per station + LAN Auto-Scan
 * 4. Built-in 2-Layer Auto-Update (GitHub Releases .exe Auto-Updater + POS HTML Live Cache Auto-Update)
 * 5. One-click "Auto-Start with Windows" in App menu (NO .bat, NO black/green console windows)
 */

const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const { execFile, spawn } = require('child_process');
const http = require('http');
const https = require('https');
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const os = require('os');
const net = require('net');

// Allow HTTPS pages to reach local embedded Print Server seamlessly
app.commandLine.appendSwitch('disable-features', 'BlockInsecurePrivateNetworkRequests');

const APP_ENGINE_VERSION = '3.6.0';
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
let updaterWindow = null;
let activePort = PREFERRED_PORT;
let detectedWebRoot = null;
let detectedEntryFile = null;
let renderQueue = Promise.resolve();
const printerTargetQueues = new Map();
let lastUpdateState = {
  checking: false,
  downloading: false,
  progress: 0,
  currentVersion: APP_ENGINE_VERSION,
  latestVersion: '',
  downloadUrl: '',
  releaseUrl: '',
  releaseNotes: '',
  updateAvailable: false,
  statusText: 'រួចរាល់ (Ready)'
};

// ============================================================================
// 1. PERSISTENT CONFIG & LOCAL WEB ROOT DISCOVERY
// ============================================================================
function getCurrentVersion() {
  try {
    const pkgPath = path.join(__dirname, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (pkg && pkg.version) return String(pkg.version).trim();
    }
  } catch (_) {}
  try {
    const v = app.getVersion();
    if (v && v !== '0.0.0') return v;
  } catch (_) {}
  return APP_ENGINE_VERSION;
}

function detectGithubRepoFromPackage() {
  try {
    const pkgPath = path.join(__dirname, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (pkg && typeof pkg.githubRepo === 'string' && pkg.githubRepo.includes('/')) {
        return pkg.githubRepo.trim();
      }
      const raw = typeof pkg.repository === 'string'
        ? pkg.repository
        : (pkg.repository && pkg.repository.url) || '';
      const m = String(raw).match(/github\.com[:/]([^/]+\/[^/.]+)/i);
      if (m) return m[1];
    }
  } catch (_) {}
  return '';
}

function getConfigPath() {
  return path.join(app.getPath('userData'), 'wukong_desktop_v3_config.json');
}

function getPosCacheDir() {
  const dir = path.join(app.getPath('userData'), 'pos_live_cache');
  try { if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); } catch (_) {}
  return dir;
}

function normalizePrinterItem(item) {
  if (typeof item === 'string') {
    const t = item.trim();
    if (!t) return null;
    return { id: 'p_' + t.replace(/[^a-zA-Z0-9]/g, '_'), label: t, target: t, station: '', enabled: true };
  }
  if (!item || !item.target) return null;
  const target = String(item.target).trim();
  if (!target) return null;
  return {
    id: String(item.id || ('p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6))),
    label: String(item.label || target).trim(),
    target,
    station: String(item.station || '').trim().toUpperCase(),
    enabled: item.enabled !== false
  };
}

function loadConfig() {
  try {
    if (fs.existsSync(getConfigPath())) {
      const data = JSON.parse(fs.readFileSync(getConfigPath(), 'utf8'));
      if (typeof data.beepEnabled !== 'boolean') data.beepEnabled = true;
      if (typeof data.receiptFontPx !== 'number') data.receiptFontPx = 15;
      if (typeof data.autoUpdateEnabled !== 'boolean') data.autoUpdateEnabled = true;
      if (typeof data.autoInstallExe !== 'boolean') data.autoInstallExe = true;
      if (typeof data.githubRepo !== 'string' || !data.githubRepo.trim()) data.githubRepo = detectGithubRepoFromPackage();
      if (typeof data.githubToken !== 'string') data.githubToken = '';

      if (!Array.isArray(data.printersList)) {
        const legacy = Array.isArray(data.savedPrinters)
          ? data.savedPrinters
          : ['192.168.1.87', '192.168.1.89', '192.168.1.92'];
        data.printersList = legacy.map(normalizePrinterItem).filter(Boolean);
      } else {
        data.printersList = data.printersList.map(normalizePrinterItem).filter(Boolean);
      }
      data.savedPrinters = data.printersList.map((p) => p.target);
      return data;
    }
  } catch (_) {}

  const defaults = {
    posUrl: '',
    beepEnabled: true,
    receiptFontPx: 15,
    autoUpdateEnabled: true,
    autoInstallExe: true,
    githubRepo: detectGithubRepoFromPackage(),
    githubToken: '',
    printersList: [
      { id: 'lan_87', label: 'មីហឹរ / ផ្ទះបាយ (LAN)', target: '192.168.1.87', station: '', enabled: true },
      { id: 'lan_89', label: 'នំ / Bakery (LAN)', target: '192.168.1.89', station: '', enabled: true },
      { id: 'lan_92', label: 'ទឹក / Drinks (LAN)', target: '192.168.1.92', station: '', enabled: true },
      { id: 'lan_90', label: 'Hot Pot / ស៊ុបល័រ (LAN)', target: '192.168.1.90', station: '', enabled: true }
    ],
    savedPrinters: ['192.168.1.87', '192.168.1.89', '192.168.1.92']
  };
  saveConfig(defaults);
  return defaults;
}

function saveConfig(cfg) {
  try {
    if (Array.isArray(cfg.printersList)) {
      cfg.printersList = cfg.printersList.map(normalizePrinterItem).filter(Boolean);
      cfg.savedPrinters = cfg.printersList.map((p) => p.target);
    }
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
    try { if (p && fs.existsSync(p)) return p; } catch (_) {}
  }
  return undefined;
}

// ============================================================================
// 2. GITHUB AUTO-UPDATER (POS HTML LIVE SYNC + .EXE INSTALLER AUTO-UPDATE)
// ============================================================================
function parseSemver(v) {
  const cleaned = String(v || '').replace(/^[^0-9]*/, '').split('-')[0];
  const parts = cleaned.split('.').map((n) => parseInt(n, 10) || 0);
  while (parts.length < 3) parts.push(0);
  return parts;
}

function isVersionNewer(remoteVer, localVer) {
  const r = parseSemver(remoteVer);
  const l = parseSemver(localVer);
  for (let i = 0; i < Math.max(r.length, l.length); i++) {
    const rv = r[i] || 0;
    const lv = l[i] || 0;
    if (rv > lv) return true;
    if (rv < lv) return false;
  }
  return false;
}

function httpsGetJson(urlStr, token) {
  return new Promise((resolve, reject) => {
    const headers = {
      'User-Agent': 'WuKong-POS-Desktop-Updater/3.3',
      'Accept': 'application/vnd.github+json'
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const req = https.get(urlStr, { headers, timeout: 10000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return httpsGetJson(res.headers.location, token).then(resolve, reject);
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode < 200 || res.statusCode >= 300) {
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        try { resolve(JSON.parse(body)); }
        catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
  });
}

function httpsDownloadFile(urlStr, destPath, token, onProgress) {
  return new Promise((resolve, reject) => {
    const headers = { 'User-Agent': 'WuKong-POS-Desktop-Updater/3.3' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const req = https.get(urlStr, { headers, timeout: 30000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        // Do not forward GitHub API token to S3 redirect host
        return httpsDownloadFile(res.headers.location, destPath, '', onProgress).then(resolve, reject);
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        return reject(new Error(`Download failed (HTTP ${res.statusCode})`));
      }
      const total = parseInt(res.headers['content-length'] || '0', 10) || 0;
      let received = 0;
      const out = fs.createWriteStream(destPath);
      res.on('data', (chunk) => {
        received += chunk.length;
        if (onProgress && total > 0) {
          onProgress(Math.min(100, Math.round((received * 100) / total)));
        }
      });
      res.pipe(out);
      out.on('finish', () => out.close(() => resolve(destPath)));
      out.on('error', (err) => {
        try { fs.unlinkSync(destPath); } catch (_) {}
        reject(err);
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Download timeout')); });
  });
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function syncPosHtmlFromGitHub(cfg) {
  const repo = String((cfg && cfg.githubRepo) || '').trim();
  if (!repo || !repo.includes('/')) return false;
  const branches = ['main', 'master'];
  const filesToSync = ['pos_2in1_wukong.html', 'wukong_order_sheet_a4.html', 'sw_2in1.js', 'manifest_2in1.json'];
  const cacheDir = getPosCacheDir();
  let updatedAny = false;
  let activeBranch = '';

  for (const fn of filesToSync) {
    const branchCandidates = activeBranch ? [activeBranch] : branches;
    for (const br of branchCandidates) {
      const url = `https://raw.githubusercontent.com/${repo}/${br}/${fn}?t=${Date.now()}`;
      const tmpDest = path.join(cacheDir, `${fn}.tmp`);
      try {
        await httpsDownloadFile(url, tmpDest, cfg.githubToken || '');
        const newBuf = fs.readFileSync(tmpDest);
        if (newBuf.length > 200) {
          activeBranch = br;
          const finalPath = path.join(cacheDir, fn);
          let changed = true;
          if (fs.existsSync(finalPath)) {
            const oldBuf = fs.readFileSync(finalPath);
            if (sha256Buffer(oldBuf) === sha256Buffer(newBuf)) changed = false;
          }
          if (changed) {
            fs.renameSync(tmpDest, finalPath);
            updatedAny = true;
          } else {
            try { fs.unlinkSync(tmpDest); } catch (_) {}
          }
          break;
        } else {
          try { fs.unlinkSync(tmpDest); } catch (_) {}
        }
      } catch (_) {
        try { fs.unlinkSync(tmpDest); } catch (_) {}
      }
    }
  }

  if (updatedAny && mainWindow && !mainWindow.isDestroyed()) {
    const curUrl = mainWindow.webContents.getURL() || '';
    if (!curUrl.includes('/launcher') && !curUrl.includes('/printer-manager') && !curUrl.includes('/updater')) {
      mainWindow.webContents.reloadIgnoringCache();
    }
  }
  return updatedAny;
}

async function checkForAppUpdate(silent = true) {
  const cfg = loadConfig();
  const currentVer = getCurrentVersion();
  lastUpdateState.currentVersion = currentVer;

  const repo = String(cfg.githubRepo || '').trim();
  if (!repo || !repo.includes('/')) {
    lastUpdateState.statusText = 'សូមវាយឈ្មោះ GitHub Repo (ឧ. sings6912-debug/your-repo) ដើម្បីបើក Auto-Update';
    lastUpdateState.updateAvailable = false;
    return lastUpdateState;
  }

  lastUpdateState.checking = true;
  lastUpdateState.statusText = 'កំពុងពិនិត្យកំណែថ្មីពី GitHub...';

  try {
    // 1. Sync latest POS HTML/JS in background so UI updates immediately without reinstalling .exe
    syncPosHtmlFromGitHub(cfg).catch(() => {});

    // 2. Check GitHub Releases for newer Windows .exe
    const rel = await httpsGetJson(`https://api.github.com/repos/${repo}/releases/latest`, cfg.githubToken || '');
    const latestTag = String(rel.tag_name || rel.name || '').trim();
    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const exeAsset =
      assets.find((a) => /setup.*\.exe$/i.test(a.name || '')) ||
      assets.find((a) => /\.exe$/i.test(a.name || ''));

    lastUpdateState.latestVersion = latestTag;
    lastUpdateState.releaseUrl = rel.html_url || `https://github.com/${repo}/releases`;
    lastUpdateState.releaseNotes = String(rel.body || '').slice(0, 600);
    lastUpdateState.downloadUrl = exeAsset ? exeAsset.browser_download_url : '';
    lastUpdateState.updateAvailable = Boolean(exeAsset && isVersionNewer(latestTag, currentVer));
    lastUpdateState.checking = false;

    if (lastUpdateState.updateAvailable) {
      lastUpdateState.statusText = `មានកំណែ App ថ្មី ${latestTag} (បច្ចុប្បន្ន v${currentVer})!`;
      if (cfg.autoInstallExe) {
        await downloadAndInstallUpdate();
      } else if (!silent && mainWindow) {
        const ans = await dialog.showMessageBox(mainWindow, {
          type: 'info',
          title: 'មានកំណែ WuKong POS ថ្មី!',
          message: `រកឃើញកំណែថ្មី ${latestTag} (បច្ចុប្បន្ន v${currentVer})`,
          detail: 'តើអ្នកចង់ទាញយក និងដំឡើង Update ដោយស្វ័យប្រវត្តិឥឡូវនេះទេ?',
          buttons: ['⬇️ Update ឥឡូវនេះ', 'ពេលក្រោយ'],
          defaultId: 0
        });
        if (ans.response === 0) {
          await downloadAndInstallUpdate();
        }
      }
    } else {
      lastUpdateState.statusText = `App របស់អ្នកជាកំណែថ្មីបំផុតហើយ (v${currentVer})`;
    }
  } catch (err) {
    lastUpdateState.checking = false;
    lastUpdateState.statusText = `មិនទាន់រកឃើញ Release ថ្មី (${err.message || 'Offline'})`;
  }
  return lastUpdateState;
}

async function downloadAndInstallUpdate() {
  if (!lastUpdateState.downloadUrl) {
    if (lastUpdateState.releaseUrl) shell.openExternal(lastUpdateState.releaseUrl);
    return { ok: false, error: 'គ្មាន Link .exe ក្នុង GitHub Release ទេ' };
  }
  if (lastUpdateState.downloading) return { ok: true, status: 'កំពុងទាញយក...' };

  const cfg = loadConfig();
  lastUpdateState.downloading = true;
  lastUpdateState.progress = 1;
  lastUpdateState.statusText = 'កំពុងទាញយកឯកសារ .exe ថ្មី...';

  const destExe = path.join(os.tmpdir(), `WuKong_POS_Update_${Date.now()}.exe`);
  try {
    await httpsDownloadFile(lastUpdateState.downloadUrl, destExe, cfg.githubToken || '', (pct) => {
      lastUpdateState.progress = pct;
      lastUpdateState.statusText = `កំពុងទាញយក Update... ${pct}%`;
    });
    lastUpdateState.downloading = false;
    lastUpdateState.progress = 100;
    lastUpdateState.statusText = 'ទាញយករួចរាល់ — កំពុងដំឡើង និងបើក App ថ្មីអូតូ...';

    const child = spawn(destExe, ['/S'], { detached: true, stdio: 'ignore' });
    child.unref();
    setTimeout(() => app.quit(), 900);
    return { ok: true };
  } catch (err) {
    lastUpdateState.downloading = false;
    lastUpdateState.statusText = `ទាញយកបរាជ័យ: ${err.message}`;
    return { ok: false, error: err.message };
  }
}

// ============================================================================
// 3. PRINTER ENGINE (USB RAW WINSPOOL + LAN TCP 9100 + ESC* 24-DOT + BEEP)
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
public class RawWinSpoolV33 {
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
[RawWinSpoolV33]::Send('${safeName}', $bytes)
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

function sendRawToLanPrinter(ip, port, buffer, timeoutMs = 3000) {
  const tMs = Math.max(1500, Math.min(6000, Number(timeoutMs) || 3000));
  const attemptConnect = () => new Promise((resolve, reject) => {
    const sock = new net.Socket();
    let settled = false;
    let hardTimer = null;
    const done = (err) => {
      if (settled) return;
      settled = true;
      if (hardTimer) clearTimeout(hardTimer);
      try { sock.removeAllListeners(); } catch (_) {}
      try { sock.destroy(); } catch (_) {}
      if (err) reject(err);
      else resolve();
    };
    hardTimer = setTimeout(() => {
      const e = new Error(`LAN printer offline/timeout at ${ip}:${port}`);
      e.isTimeout = true;
      done(e);
    }, tMs + 2500);
    sock.setTimeout(tMs);
    sock.setNoDelay(true);
    sock.on('timeout', () => {
      const e = new Error(`LAN printer offline/timeout at ${ip}:${port}`);
      e.isTimeout = true;
      done(e);
    });
    sock.on('error', (err) => {
      const e = new Error(`LAN error ${ip}:${port} (${err.message})`);
      e.code = err && err.code;
      done(e);
    });
    sock.connect(port, ip, () => {
      sock.setTimeout(tMs + 1500);
      sock.write(buffer, () => {
        try { sock.end(); } catch (_) {}
        setTimeout(() => done(null), 120);
      });
    });
  });

  return attemptConnect().catch((err) => {
    if (err && err.isTimeout) throw err;
    return new Promise((r) => setTimeout(r, 200)).then(attemptConnect);
  });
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

function buildReceiptHtml(snippet, fontPx) {
  const fPx = Math.max(12, Math.min(20, Number(fontPx) || 15));
  const clean = String(snippet || '').replace(GOOGLE_FONT_RE, '');
  if (/<html/i.test(clean)) return clean;
  return `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><style>
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body {
      margin: 0; padding: 0; width: 288px; overflow: hidden;
      background: #ffffff !important; color: #000000 !important;
      font-family: 'Kantumruy Pro', 'Khmer OS Battambang', 'Khmer OS Siemreap', 'Leelawadee UI', 'Segoe UI', sans-serif !important;
      font-size: ${fPx}px; font-weight: 800; line-height: 1.45;
    }
    .sheet { width: 288px; padding: 6px 6px 10px 6px; background: #ffffff; color: #000000; }
    .sheet > div { max-width: 100% !important; }
    .print-dark-banner, .print-dark-banner * { background: #000000 !important; color: #ffffff !important; }
    img { max-width: 100%; height: auto; }
    table { width: 100%; border-collapse: collapse; }
  </style></head><body><div class="sheet">${clean}</div></body></html>`;
}

// Convert BGRA bitmap -> Universal ESC* 24-dot double-density bit-image + Hardware Buzzer Beep (ESC B 3 2)
function bgraToEscStar24(bgra, srcW, srcH, targetW, enableBeep, isVoid) {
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

  chunks.push(Buffer.from([0x1B, 0x40])); // ESC @ Init
  if (enableBeep) {
    chunks.push(Buffer.from([0x1B, 0x42, isVoid ? 0x05 : 0x03, 0x02])); // ESC B: 5 urgent beeps on VOID, 3 on normal
  }
  chunks.push(Buffer.from([0x1B, 0x61, 0x01, 0x1B, 0x33, 24])); // Center + 24-dot spacing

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

  chunks.push(Buffer.from([0x1B, 0x32, 0x1B, 0x64, 0x05, 0x1D, 0x56, 0x42, 0x03])); // Feed + Auto-Cut
  return Buffer.concat(chunks);
}

async function captureWindowToEscPos(tmpHtml, enableBeep, isVoid, useOffscreen) {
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

  const runCapture = async () => {
    await win.loadFile(tmpHtml);
    win.webContents.setZoomFactor(2.0);
    await Promise.race([
      win.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(() => true) : true').catch(() => {}),
      new Promise((r) => setTimeout(r, 700))
    ]);
    await new Promise((r) => setTimeout(r, 90));

    const cssHeight = await win.webContents.executeJavaScript(
      'Math.max(100, Math.ceil((document.body && document.body.scrollHeight) || 240))'
    );
    const targetH = Math.min(4800, Math.max(200, Math.ceil(cssHeight * 2) + 24));
    win.setContentSize(576, targetH);
    if (useOffscreen && typeof win.webContents.invalidate === 'function') {
      win.webContents.invalidate();
    }
    await new Promise((r) => setTimeout(r, 180));

    const rawImg = await win.webContents.capturePage();
    const normImg = rawImg.resize({ width: 576 });
    const size = normImg.getSize();
    const bgra = normImg.toBitmap({ scaleFactor: 1.0 });
    return bgraToEscStar24(bgra, size.width, size.height, 576, enableBeep, isVoid);
  };

  let capTimer = null;
  try {
    return await Promise.race([
      runCapture(),
      new Promise((_, reject) => {
        capTimer = setTimeout(() => reject(new Error('Receipt render timeout (8s)')), 8000);
      })
    ]);
  } finally {
    if (capTimer) clearTimeout(capTimer);
    try { if (!win.isDestroyed()) win.destroy(); } catch (_) {}
  }
}

async function renderHtmlToEscPos(htmlContent, plainText, enableBeep, fontPx, isVoid) {
  const htmlDoc = buildReceiptHtml(
    htmlContent && String(htmlContent).trim()
      ? htmlContent
      : `<pre style="white-space:pre-wrap;font-size:${Number(fontPx) || 15}px;font-weight:800;margin:0;">${String(plainText || 'WuKong POS Receipt').replace(/</g, '&lt;')}</pre>`,
    fontPx
  );
  const tmpHtml = path.join(os.tmpdir(), `wukong_receipt_${Date.now()}_${Math.random().toString(36).slice(2)}.html`);
  fs.writeFileSync(tmpHtml, htmlDoc, 'utf8');

  try {
    let escBuf = await captureWindowToEscPos(tmpHtml, enableBeep, isVoid, true);
    if (!escBuf) escBuf = await captureWindowToEscPos(tmpHtml, enableBeep, isVoid, false);
    if (!escBuf) throw new Error('Rendered receipt image is blank');
    return escBuf;
  } finally {
    try { fs.unlinkSync(tmpHtml); } catch (_) {}
  }
}

async function sendToSingleTarget(target, escBuf, timeoutMs = 3000) {
  const m = target.match(IP_REGEX);
  if (m) {
    const ip = m[1];
    const port = m[2] ? parseInt(m[2], 10) : 9100;
    await sendRawToLanPrinter(ip, port, escBuf, timeoutMs);
    return `LAN ${ip}:${port}`;
  } else {
    const resolved = await resolveWindowsPrinterName(target);
    await sendRawToWindowsPrinter(resolved, escBuf);
    return `USB '${resolved}'`;
  }
}

function enqueueForTarget(target, fn) {
  const key = String(target || 'default').trim().toLowerCase();
  const prev = printerTargetQueues.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  printerTargetQueues.set(key, next.catch(() => {}));
  return next;
}

function collectPrintTargets(payload, cfg) {
  const rawPrinter = String((payload && payload.printer) || '').trim();
  const station = String((payload && (payload.station || payload.printerStation)) || '').trim().toUpperCase();
  const isSingleTest = Boolean(payload && payload.singleTest);

  const targets = [];
  rawPrinter.split(/[,;]+/).forEach((part) => {
    const t = part.trim();
    if (t && !targets.some((x) => x.toLowerCase() === t.toLowerCase())) {
      targets.push(t);
    }
  });

  if (!isSingleTest && cfg && Array.isArray(cfg.printersList)) {
    cfg.printersList.forEach((p) => {
      if (!p || p.enabled === false || !p.target) return;
      const st = String(p.station || '').toUpperCase();
      if (st === 'ALL' || (station && st === station)) {
        if (!targets.some((x) => x.toLowerCase() === p.target.toLowerCase())) {
          targets.push(p.target);
        }
      }
    });
  }

  return targets;
}

async function enqueuePrint(payload, cfg) {
  const html = (payload && (payload.html || payload.fullHtml)) || '';
  const text = (payload && payload.text) || '';
  const enableBeep = (payload && payload.beep !== undefined) ? Boolean(payload.beep) : Boolean(cfg.beepEnabled);
  const isVoid = Boolean(payload && payload.isVoid);
  const fontPx = (payload && payload.fontPx) || (cfg && cfg.receiptFontPx) || 15;
  const timeoutMs = Number(payload && payload.timeoutMs) || 3000;
  const targets = collectPrintTargets(payload, cfg);
  if (!targets.length) throw new Error('គ្មានឈ្មោះម៉ាស៊ីនព្រីន ឬ IP ទេ');

  const renderTask = () => renderHtmlToEscPos(html, text, enableBeep, fontPx, isVoid);
  const escBufPromise = renderQueue.then(renderTask, renderTask);
  renderQueue = escBufPromise.catch(() => {});
  const escBuf = await escBufPromise;

  const okList = [];
  const errList = [];
  await Promise.all(targets.map((target) =>
    enqueueForTarget(target, () => sendToSingleTarget(target, escBuf, timeoutMs))
      .then((resLabel) => okList.push(resLabel))
      .catch((e) => errList.push(`${target}: ${e.message}`))
  ));

  if (!okList.length && errList.length) {
    throw new Error(errList.join(' | '));
  }
  const suffix = errList.length ? ` (Warning: ${errList.join('; ')})` : '';
  return `${okList.join(' + ')} [Beep=${enableBeep ? 'ON' : 'OFF'}]${suffix}`;
}

// ============================================================================
// 4. BUILT-IN UI PAGES & INJECTED POS SETTINGS ADD/REMOVE + AUTO-UPDATE UI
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
    <h1>🍜 WuKong POS Desktop App v${getCurrentVersion()}</h1>
    <p>ដាក់ Link គេហទំព័រ WuKong POS របស់អ្នកតែម្តងគត់ — លើកក្រោយបើក App ចូលលក់ភ្លាម មានប្រព័ន្ធព្រីន USB + LAN + ប៊ីបគ្រប់ផ្នែក + ថែម/ថយម៉ាស៊ីនព្រីន + Auto-Update ស្រាប់នៅខាងក្នុង។</p>
    <label for="url">Link គេហទំព័រ WuKong POS (GitHub Pages)</label>
    <input id="url" placeholder="https://sings6912-debug.github.io/.../pos_2in1_wukong.html" />
    <button onclick="saveUrl()">🚀 រក្សាទុក និងបើកកម្មវិធី POS</button>
    <button class="btn2" onclick="location.href='/printer-manager'">🖨️ គ្រប់គ្រងម៉ាស៊ីនព្រីន (ថែម / ថយ / តេស្ត)</button>
    <div class="status" id="st">✅ Built-in Print Engine & Auto-Updater Ready (Port ${activePort})</div>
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
    .wrap{max-width:740px;margin:0 auto;background:#241e1b;border:1px solid #3c322d;border-radius:16px;padding:20px;}
    h1{margin:0 0 6px;font-size:20px;color:#fbbf24;} p{margin:0 0 14px;color:#cbbba8;font-size:13px;}
    .grid{display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:8px;margin-bottom:12px;}
    @media(max-width:640px){.grid{grid-template-columns:1fr;}}
    input,select{padding:9px 11px;border-radius:10px;border:1px solid #4a3d36;background:#14100e;color:#fff;font-size:13px;}
    button{padding:9px 13px;border-radius:10px;border:0;font-weight:700;cursor:pointer;font-size:12px;}
    .btn-add{background:#10b981;color:#052e16;} .btn-scan{background:#0284c7;color:#fff;}
    .btn-test{background:#f59e0b;color:#1c1917;} .btn-del{background:#ef4444;color:#fff;} .btn-tog{background:#3b312c;color:#fde68a;}
    .card{display:flex;align-items:center;justify-content:space-between;background:#1c1715;border:1px solid #362d28;padding:10px 12px;border-radius:10px;margin-bottom:8px;gap:8px;flex-wrap:wrap;}
    .card.off{opacity:0.55;}
    .badge{font-size:11px;padding:2px 8px;border-radius:999px;background:#2e2622;color:#fbbf24;}
    .badge-st{background:#064e3b;color:#6ee7b7;}
    .bar{display:flex;align-items:center;justify-content:space-between;background:#1c1715;border:1px solid #443832;padding:10px 12px;border-radius:10px;margin-bottom:12px;font-size:13px;gap:8px;flex-wrap:wrap;}
    #log{margin-top:12px;padding:10px;border-radius:10px;background:#120f0d;color:#a7f3d0;font-size:12px;}
  </style></head><body><div class="wrap">
    <h1>🖨️ គ្រប់គ្រងម៉ាស៊ីនព្រីន (➕ ថែម / 🗑️ ថយ / 🔊 ប៊ីប)</h1>
    <p>អាចបន្ថែមម៉ាស៊ីនព្រីនថ្មី ឬលុប/បិទម៉ាស៊ីនណាមួយបានគ្រប់ពេល • បើភ្ជាប់ផ្នែកដូចគ្នា វានឹងព្រីនចេញទាំង ២ ម៉ាស៊ីនព្រមគ្នា</p>
    <div class="bar">
      <span>🔊 <b>បើកសំឡេងប៊ីប ៣ ដងគ្រប់ផ្នែកពេលព្រីនបុង</b></span>
      <div style="display:flex;gap:10px;align-items:center;">
        <select id="fontSizeSel" onchange="changeFont()" style="padding:6px 8px;font-size:12px;"><option value="13">អក្សរបុង៖ ធម្មតា</option><option value="15" selected>អក្សរបុង៖ ធំ (ណែនាំ)</option><option value="17">អក្សរបុង៖ ធំពិសេស</option></select><label style="cursor:pointer;"><input type="checkbox" id="beepToggle" checked onchange="toggleBeep()"> ប៊ីប (ON)</label>
        <button class="btn-scan" onclick="scanLan()">🔍 ស្កេនរក IP LAN</button>
      </div>
    </div>
    <div class="grid">
      <input id="inpLabel" placeholder="ឈ្មោះផ្នែក (ឧ. មីហឹរ ២ / បារទឹក)" />
      <input id="inpTarget" placeholder="IP LAN (ឧ. 192.168.1.95) ឬ ឈ្មោះ USB" />
      <select id="inpStation">
        <option value="">-- ទុកក្នុងបញ្ជី --</option>
        <option value="CASHIER">ព្រីនរួម: 1. Cashier</option>
        <option value="DRINKS">ព្រីនរួម: 2. Drinks</option>
        <option value="NOODLES">ព្រីនរួម: 3. Noodles</option>
        <option value="SNACKS">ព្រីនរួម: 4. Snacks</option>
        <option value="HOTPOT">ព្រីនរួម: 5. Hot Pot</option>
        <option value="ALL">ព្រីនចម្លងគ្រប់ផ្នែក (ALL)</option>
      </select>
      <button class="btn-add" onclick="addP()">➕ ថែមម៉ាស៊ីន</button>
    </div>
    <div id="list"></div>
    <div id="log">រួចរាល់ (Ready)</div>
  </div><script>
    let winP=[], listP=[];
    function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
    async function loadData(){
      const [pr,cfg]=await Promise.all([fetch('/printers').then(r=>r.json()),fetch('/config').then(r=>r.json())]);
      listP=pr.items||[];
      const savedTargets=listP.map(x=>x.target.toLowerCase());
      winP=(pr.printers||[]).filter(p=>!savedTargets.includes(p.toLowerCase()));
      document.getElementById('beepToggle').checked=cfg.beepEnabled!==false; document.getElementById('fontSizeSel').value=String(cfg.receiptFontPx||15);
      render();
    }
    function render(){
      let h='';
      winP.forEach(p=>{if(/80mm|pos|antech|xprinter/i.test(p)){h+='<div class="card"><div><b>'+esc(p)+'</b> <span class="badge">USB Windows</span></div><div><button class="btn-test" onclick="testP(\\''+esc(p)+'\\')">🔊 តេស្ត + ប៊ីប</button></div></div>';}});
      listP.forEach(p=>{
        h+='<div class="card '+(p.enabled===false?'off':'')+'"><div><b>'+esc(p.label||p.target)+'</b> <span class="badge">'+esc(p.target)+'</span> '+(p.station?'<span class="badge badge-st">ភ្ជាប់: '+esc(p.station)+'</span>':'')+'</div><div style="display:flex;gap:6px;"><button class="btn-tog" onclick="toggleP(\\''+esc(p.id)+'\\')">'+(p.enabled===false?'▶️ បើកវិញ':'⏸️ បិទសិន')+'</button><button class="btn-test" onclick="testP(\\''+esc(p.target)+'\\')">🔊 តេស្ត</button><button class="btn-del" onclick="delP(\\''+esc(p.target)+'\\')">🗑️ លុប</button></div></div>';
      });
      document.getElementById('list').innerHTML=h||'<div style="font-size:13px;color:#aaa;">គ្មានម៉ាស៊ីនព្រីនទេ — ចុច ➕ ថែមម៉ាស៊ីន ឬ 🔍 ស្កេន LAN</div>';
    }
    async function changeFont(){const px=Number(document.getElementById('fontSizeSel').value)||15; await fetch('/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({receiptFontPx:px})}); document.getElementById('log').textContent='🔤 បានប្តូរទំហំអក្សរបុងព្រីនទៅ '+px+'px';}
    async function toggleBeep(){
      const on=document.getElementById('beepToggle').checked;
      await fetch('/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({beepEnabled:on})});
      document.getElementById('log').textContent=on?'🔊 បានបើកសំឡេងប៊ីបគ្រប់ផ្នែក (ON)':'🔇 បានបិទសំឡេងប៊ីប (OFF)';
    }
    async function addP(){
      const label=document.getElementById('inpLabel').value.trim();
      const target=document.getElementById('inpTarget').value.trim();
      const station=document.getElementById('inpStation').value;
      if(!target)return;
      const d=await fetch('/printers/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:label||target,printer:target,station})}).then(r=>r.json());
      listP=d.items||listP; document.getElementById('inpLabel').value=''; document.getElementById('inpTarget').value=''; render();
      document.getElementById('log').textContent='✅ បានបន្ថែមម៉ាស៊ីនព្រីន: '+target;
    }
    async function toggleP(id){
      const d=await fetch('/printers/toggle',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})}).then(r=>r.json());
      listP=d.items||listP; render();
    }
    async function delP(v){
      if(!confirm('លុបម៉ាស៊ីនព្រីន '+v+' ចេញ?'))return;
      const d=await fetch('/printers/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({printer:v})}).then(r=>r.json());
      listP=d.items||listP; render();
      document.getElementById('log').textContent='🗑️ បានលុប: '+v;
    }
    async function testP(v){
      document.getElementById('log').textContent='⏳ កំពុងបាញ់តេស្តទៅ '+v+'...';
      const d=await fetch('/print',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({printer:v,singleTest:true,beep:document.getElementById('beepToggle').checked,html:'<div style="text-align:center;border:2px solid #000;padding:8px;"><div style="font-size:16px;font-weight:800;">WUKONG POS TEST</div><div style="font-size:13px;">'+esc(v)+'</div><div style="font-size:14px;margin-top:6px;">ព្រីនច្បាស់ + ឮសំឡេងប៊ីប ✓</div></div>',text:'WUKONG TEST '+v})}).then(r=>r.json());
      document.getElementById('log').textContent=d.ok?('✅ ជោគជ័យ: '+d.info):('❌ បរាជ័យ: '+d.error);
    }
    async function scanLan(){
      document.getElementById('log').textContent='🔍 កំពុងស្កេនរក IP LAN ក្នុងហាង (២ វិនាទី)...';
      const d=await fetch('/scan-lan').then(r=>r.json());
      const found=d.found||[]; listP=d.items||listP; render();
      document.getElementById('log').textContent=found.length?('✅ រកឃើញ IP LAN: '+found.join(', ')):'⚠️ រកមិនឃើញ IP LAN ថ្មីទេ (ពិនិត្យភ្លើង & ខ្សែ LAN)';
    }
    loadData();
  </script></body></html>`;
}

function buildUpdaterHtml() {
  return `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title>Auto-Update WuKong POS</title><style>
    body{font-family:'Kantumruy Pro','Leelawadee UI',sans-serif;background:#181412;color:#f5efe6;margin:0;padding:20px;}
    .wrap{max-width:600px;margin:0 auto;background:#241e1b;border:1px solid #3c322d;border-radius:16px;padding:22px;}
    h1{margin:0 0 6px;font-size:20px;color:#fbbf24;} p{margin:0 0 14px;color:#cbbba8;font-size:13px;line-height:1.5;}
    label{display:block;font-size:12px;font-weight:700;margin:10px 0 5px;color:#fde68a;}
    input[type=text],input[type=password]{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid #4a3d36;background:#14100e;color:#fff;font-size:13px;}
    .row{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap;}
    button{padding:10px 14px;border-radius:10px;border:0;font-weight:700;cursor:pointer;font-size:13px;}
    .btn-save{background:#10b981;color:#052e16;} .btn-chk{background:#0284c7;color:#fff;} .btn-dl{background:#f59e0b;color:#1c1917;}
    .box{margin-top:14px;padding:12px;border-radius:10px;background:#120f0d;border:1px solid #362d28;font-size:13px;line-height:1.5;}
    .chk{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:13px;cursor:pointer;}
  </style></head><body><div class="wrap">
    <h1>🔄 អាប់ដេត App ស្វ័យប្រវត្តិ (Auto-Update)</h1>
    <p>ដាក់ឈ្មោះ GitHub Repository របស់អ្នកតែម្តងគត់ — ពេលអ្នក Update កូដលើ GitHub, កម្មវិធីនេះនឹងឆែក ទាញយក និងដំឡើងកំណែថ្មីដោយស្វ័យប្រវត្តិ។</p>
    <label>ឈ្មោះ GitHub Repository (ទម្រង់: username/repo-name)</label>
    <input type="text" id="repo" placeholder="ឧ. sings6912-debug/wukong-pos" />
    <label>GitHub Token (ទុកទទេបើ Repo ជា Public • ដាក់តែបើជា Private Repo)</label>
    <input type="password" id="token" placeholder="ghp_... (ស្រេចចិត្ត)" />
    <label class="chk"><input type="checkbox" id="autoChk" checked> ឆែក Update អូតូរាល់ពេលបើក App</label>
    <label class="chk"><input type="checkbox" id="autoInst"> ទាញយក និងដំឡើង .exe ថ្មីអូតូដោយមិនបាច់សួរ</label>
    <div class="row">
      <button class="btn-save" onclick="saveCfg()">💾 រក្សាទុក</button>
      <button class="btn-chk" onclick="checkNow()">🔍 ពិនិត្យ Update ឥឡូវ</button>
      <button class="btn-dl" id="btnInstall" style="display:none;" onclick="installNow()">⬇️ ដំឡើង Update ឥឡូវនេះ</button>
    </div>
    <div class="box" id="statusBox">កំពុងផ្ទុក...</div>
  </div><script>
    async function load(){
      const [cfg, st] = await Promise.all([
        fetch('/config').then(r=>r.json()),
        fetch('/update/status').then(r=>r.json())
      ]);
      document.getElementById('repo').value = cfg.githubRepo || '';
      document.getElementById('token').value = cfg.githubToken || '';
      document.getElementById('autoChk').checked = cfg.autoUpdateEnabled !== false;
      document.getElementById('autoInst').checked = Boolean(cfg.autoInstallExe);
      renderStatus(st);
    }
    function renderStatus(st){
      document.getElementById('statusBox').innerHTML =
        '<b>កំណែបច្ចុប្បន្ន៖</b> v' + (st.currentVersion || '3.3.0') + '<br>' +
        (st.latestVersion ? '<b>កំណែថ្មីលើ GitHub៖</b> ' + st.latestVersion + '<br>' : '') +
        '<b>ស្ថានភាព៖</b> ' + (st.statusText || 'រួចរាល់');
      document.getElementById('btnInstall').style.display = st.updateAvailable ? 'inline-block' : 'none';
    }
    async function saveCfg(){
      await fetch('/config', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({
          githubRepo: document.getElementById('repo').value.trim(),
          githubToken: document.getElementById('token').value.trim(),
          autoUpdateEnabled: document.getElementById('autoChk').checked,
          autoInstallExe: document.getElementById('autoInst').checked
        })
      });
      await checkNow();
    }
    async function checkNow(){
      document.getElementById('statusBox').textContent = '⏳ កំពុងពិនិត្យ Update ពី GitHub...';
      const st = await fetch('/update/check', { method:'POST' }).then(r=>r.json());
      renderStatus(st);
    }
    async function installNow(){
      document.getElementById('statusBox').textContent = '⬇️ កំពុងទាញយក និងដំឡើង Update ថ្មី សូមរង់ចាំ...';
      fetch('/update/install', { method:'POST' });
      setInterval(async ()=>{
        const st = await fetch('/update/status').then(r=>r.json());
        renderStatus(st);
      }, 800);
    }
    load();
  </script></body></html>`;
}

function buildInjectedPosPlugin(port) {
  return `(function () {
  'use strict';
  if (window.__WUKONG_DESKTOP_PRINTER_UI_V33__) return;
  window.__WUKONG_DESKTOP_PRINTER_UI_V33__ = true;

  const BRIDGE_BASE = (location.hostname === '127.0.0.1' || location.hostname === 'localhost') && location.port
    ? location.origin
    : 'http://127.0.0.1:${port}';
  let didInitialSync = false;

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

  async function renderBoxContent(box) {
    let items = [];
    try {
      const r = await fetch(BRIDGE_BASE + '/printers');
      const d = await r.json();
      items = Array.isArray(d.items) ? d.items : [];
    } catch (_) {}

    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    box.innerHTML = \`
      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div class="font-bold text-amber-300 text-sm">🖨️ ថែម / ថយ ម៉ាស៊ីនព្រីនបន្ថែម (Add / Delete + ឮប៊ីបគ្រប់ផ្នែក)</div>
        <div class="flex flex-wrap gap-1.5">
          <button type="button" id="wk-btn-scan" class="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold">🔍 ស្កេន LAN</button>
          <button type="button" id="wk-btn-toggle-add" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">➕ ថែមម៉ាស៊ីនព្រីន</button>
          <button type="button" id="wk-btn-updater" class="px-2.5 py-1 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 text-amber-300 border border-amber-400/40 text-xs font-bold">🔄 Auto-Update App</button>
        </div>
      </div>
      <div id="wk-form-add" class="hidden grid grid-cols-1 sm:grid-cols-4 gap-2 mb-2 p-2.5 rounded-lg bg-black/45 border border-white/10">
        <input id="wk-inp-label" placeholder="ឈ្មោះផ្នែក (ឧ. មីហឹរ ២ / ទឹក ២)" class="px-2.5 py-1.5 rounded bg-bgCard border border-white/15 text-xs text-cream" />
        <input id="wk-inp-target" placeholder="IP LAN ឬ ឈ្មោះ USB (ឧ. 192.168.1.95)" class="px-2.5 py-1.5 rounded bg-bgCard border border-white/15 text-xs text-cream" />
        <select id="wk-inp-station" class="px-2.5 py-1.5 rounded bg-bgCard border border-white/15 text-xs text-cream">
          <option value="">-- ទុកក្នុងបញ្ជី --</option>
          <option value="CASHIER">ព្រីនរួម: 1. Cashier</option>
          <option value="DRINKS">ព្រីនរួម: 2. Drinks</option>
          <option value="NOODLES">ព្រីនរួម: 3. Noodles</option>
          <option value="SNACKS">ព្រីនរួម: 4. Snacks</option>
          <option value="HOTPOT">ព្រីនរួម: 5. Hot Pot</option>
          <option value="ALL">ព្រីនចម្លងគ្រប់ផ្នែក (ALL)</option>
        </select>
        <button type="button" id="wk-btn-save-add" class="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs">💾 រក្សាទុក</button>
      </div>
      <div class="text-[11px] text-cream/65 mb-2">គន្លឹះ៖ បើផ្នែកណាមាន ២ ម៉ាស៊ីន អាចជ្រើស «ព្រីនរួម» ឬវាយ IP ២ ដាក់ក្បៀសខណ្ឌ (ឧ. <code class="text-amber-300">192.168.1.87, 192.168.1.95</code>) ក៏ព្រីនចេញទាំង ២ ព្រមគ្នាដែរ។</div>
      <div class="space-y-1.5">
        \${items.length === 0
          ? '<div class="text-xs text-cream/65">ចុច «➕ ថែមម៉ាស៊ីនព្រីន» ដើម្បីបន្ថែមម៉ាស៊ីនថ្មី ឬចុច «🔍 ស្កេន LAN»។</div>'
          : items.map((item) => \`
            <div class="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-bgCard border border-white/10 text-xs \${item.enabled === false ? 'opacity-50' : ''}">
              <div>
                <span class="font-bold text-cream">\${esc(item.label || item.target)}</span>
                <span class="ml-1.5 px-2 py-0.5 rounded bg-white/10 text-amber-300 font-mono">\${esc(item.target)}</span>
                \${item.station ? \`<span class="ml-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">រួម: \${esc(item.station)}</span>\` : ''}
              </div>
              <div class="flex gap-1.5">
                <button type="button" data-wk-tog="\${esc(item.id)}" class="px-2 py-1 rounded bg-white/10 text-cream hover:bg-white/20 font-bold">\${item.enabled === false ? '▶️ បើក' : '⏸️ បិទ'}</button>
                <button type="button" data-wk-test="\${esc(item.target)}" class="px-2 py-1 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500/35 font-bold">🔊 តេស្ត</button>
                <button type="button" data-wk-del="\${esc(item.target)}" class="px-2 py-1 rounded bg-red-500/20 text-red-300 hover:bg-red-500/35 font-bold">🗑️ លុប</button>
              </div>
            </div>
          \`).join('')}
      </div>
    \`;

    document.getElementById('wk-btn-toggle-add').onclick = () => {
      document.getElementById('wk-form-add').classList.toggle('hidden');
    };

    document.getElementById('wk-btn-updater').onclick = () => {
      window.open(BRIDGE_BASE + '/updater', '_blank', 'width=640,height=540');
    };

    document.getElementById('wk-btn-save-add').onclick = async () => {
      const label = document.getElementById('wk-inp-label').value.trim();
      const target = document.getElementById('wk-inp-target').value.trim();
      const station = document.getElementById('wk-inp-station').value;
      if (!target) {
        if (typeof showToast === 'function') showToast('⚠️ សូមវាយ IP LAN ឬ ឈ្មោះម៉ាស៊ីនព្រីន!', 'error');
        return;
      }
      await fetch(BRIDGE_BASE + '/printers/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: label || target, printer: target, station })
      });
      if (typeof loadInstalledPrinters === 'function') loadInstalledPrinters(false);
      if (typeof showToast === 'function') showToast('✅ បានថែមម៉ាស៊ីនព្រីន ' + target, 'success');
      renderBoxContent(box);
    };

    document.getElementById('wk-btn-scan').onclick = async () => {
      if (typeof showToast === 'function') showToast('🔍 កំពុងស្កេនរកម៉ាស៊ីន LAN ក្នុងហាង...', 'info');
      try {
        const r = await fetch(BRIDGE_BASE + '/scan-lan');
        const d = await r.json();
        const found = Array.isArray(d.found) ? d.found : [];
        if (typeof loadInstalledPrinters === 'function') loadInstalledPrinters(false);
        if (typeof showToast === 'function') {
          showToast(found.length ? '✅ រកឃើញ IP LAN: ' + found.join(', ') : '⚠️ រកមិនឃើញ IP LAN ថ្មីទេ', found.length ? 'success' : 'error');
        }
        renderBoxContent(box);
      } catch (_) {}
    };

    box.querySelectorAll('[data-wk-tog]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.getAttribute('data-wk-tog');
        await fetch(BRIDGE_BASE + '/printers/toggle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id })
        });
        renderBoxContent(box);
      };
    });

    box.querySelectorAll('[data-wk-del]').forEach(btn => {
      btn.onclick = async () => {
        const target = btn.getAttribute('data-wk-del');
        await fetch(BRIDGE_BASE + '/printers/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ printer: target })
        });
        if (typeof loadInstalledPrinters === 'function') loadInstalledPrinters(false);
        if (typeof showToast === 'function') showToast('🗑️ បានលុបម៉ាស៊ីនព្រីន ' + target, 'info');
        renderBoxContent(box);
      };
    });

    box.querySelectorAll('[data-wk-test]').forEach(btn => {
      btn.onclick = async () => {
        const target = btn.getAttribute('data-wk-test');
        playCashierChime();
        try {
          const r = await fetch(BRIDGE_BASE + '/print', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              printer: target,
              singleTest: true,
              beep: true,
              html: '<div style="text-align:center;border:2px solid #000;padding:8px;"><div style="font-size:16px;font-weight:800;">WUKONG POS TEST</div><div style="font-size:13px;">' + esc(target) + '</div><div style="font-size:14px;margin-top:6px;">ព្រីនច្បាស់ + ឮសំឡេងប៊ីប ✓</div></div>',
              text: 'WUKONG TEST ' + target
            })
          });
          const d = await r.json();
          if (typeof showToast === 'function') {
            showToast(d.ok ? '✅ ព្រីន + ប៊ីប ជោគជ័យ: ' + target : '⚠️ បរាជ័យ: ' + d.error, d.ok ? 'success' : 'error');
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
// 5. EMBEDDED HTTP SERVER (LOCAL POS + PRINT ENGINE + PRINTER MGR + UPDATER)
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
    if (req.method === 'GET' && lowerPath === '/updater') {
      return writeResponse(res, 200, 'text/html; charset=utf-8', buildUpdaterHtml());
    }

    if (req.method === 'GET' && lowerPath === '/config') {
      const cfg = loadConfig();
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        posUrl: cfg.posUrl,
        beepEnabled: cfg.beepEnabled,
        receiptFontPx: cfg.receiptFontPx || 15,
        githubRepo: cfg.githubRepo,
        githubToken: cfg.githubToken,
        autoUpdateEnabled: cfg.autoUpdateEnabled,
        autoInstallExe: cfg.autoInstallExe,
        hasLocalPos: Boolean(detectedWebRoot && detectedEntryFile)
      }));
    }

    if (req.method === 'POST' && lowerPath === '/config') {
      const body = await readJsonBody(req);
      const cfg = loadConfig();
      if (body.posUrl !== undefined) cfg.posUrl = String(body.posUrl).trim();
      if (typeof body.beepEnabled === 'boolean') cfg.beepEnabled = body.beepEnabled;
      if (body.receiptFontPx !== undefined) cfg.receiptFontPx = Math.max(12, Math.min(20, Number(body.receiptFontPx) || 15));
      if (body.githubRepo !== undefined) cfg.githubRepo = String(body.githubRepo).trim();
      if (body.githubToken !== undefined) cfg.githubToken = String(body.githubToken).trim();
      if (typeof body.autoUpdateEnabled === 'boolean') cfg.autoUpdateEnabled = body.autoUpdateEnabled;
      if (typeof body.autoInstallExe === 'boolean') cfg.autoInstallExe = body.autoInstallExe;
      saveConfig(cfg);
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true }));
    }

    if (req.method === 'GET' && lowerPath === '/update/status') {
      lastUpdateState.currentVersion = getCurrentVersion();
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify(lastUpdateState));
    }
    if (req.method === 'POST' && lowerPath === '/update/check') {
      const st = await checkForAppUpdate(true);
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify(st));
    }
    if (req.method === 'POST' && lowerPath === '/update/install') {
      const r = await downloadAndInstallUpdate();
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify(r));
    }

    if (req.method === 'GET' && lowerPath === '/printers') {
      const cfg = loadConfig();
      const winList = await getInstalledWindowsPrinters();
      const merged = [...winList];
      cfg.printersList.forEach((p) => {
        if (p.target && !merged.includes(p.target)) merged.push(p.target);
      });
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        printers: merged,
        items: cfg.printersList,
        saved: cfg.savedPrinters
      }));
    }

    if (req.method === 'POST' && lowerPath === '/printers/add') {
      const body = await readJsonBody(req);
      const target = String(body.printer || body.target || '').trim();
      const label = String(body.label || target).trim();
      const station = String(body.station || '').trim().toUpperCase();
      const cfg = loadConfig();
      if (target) {
        const existing = cfg.printersList.find((x) => x.target.toLowerCase() === target.toLowerCase());
        if (existing) {
          existing.label = label || existing.label;
          existing.station = station;
          existing.enabled = true;
        } else {
          cfg.printersList.push(normalizePrinterItem({ label, target, station, enabled: true }));
        }
        saveConfig(cfg);
      }
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        items: cfg.printersList,
        saved: cfg.savedPrinters
      }));
    }

    if (req.method === 'POST' && lowerPath === '/printers/toggle') {
      const body = await readJsonBody(req);
      const id = String(body.id || '').trim();
      const cfg = loadConfig();
      const found = cfg.printersList.find((x) => x.id === id);
      if (found) {
        found.enabled = found.enabled === false;
        saveConfig(cfg);
      }
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        items: cfg.printersList
      }));
    }

    if (req.method === 'POST' && lowerPath === '/printers/delete') {
      const body = await readJsonBody(req);
      const target = String(body.printer || body.target || '').trim().toLowerCase();
      const cfg = loadConfig();
      cfg.printersList = cfg.printersList.filter((x) => x.target.toLowerCase() !== target);
      saveConfig(cfg);
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        items: cfg.printersList,
        saved: cfg.savedPrinters
      }));
    }

    if (req.method === 'GET' && lowerPath === '/health-check') {
      const cfg = loadConfig();
      const ips = (cfg.printersList || []).map((p) => p.target).filter((t) => IP_REGEX.test(t));
      const results = await Promise.all(ips.map((target) => new Promise((resolve) => {
        const match = target.match(IP_REGEX);
        const ip = match[1];
        const port = match[2] ? parseInt(match[2], 10) : 9100;
        const sock = new net.Socket();
        let done = false;
        const finish = (online) => {
          if (done) return;
          done = true;
          try { sock.destroy(); } catch (_) {}
          resolve({ target, online });
        };
        sock.setTimeout(900);
        sock.on('timeout', () => finish(false));
        sock.on('error', () => finish(false));
        sock.connect(port, ip, () => finish(true));
      })));
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, results }));
    }

    if (req.method === 'GET' && lowerPath === '/scan-lan') {
      const found = await scanLanPrinters();
      const cfg = loadConfig();
      for (const ip of found) {
        if (!cfg.printersList.some((x) => x.target === ip)) {
          cfg.printersList.push(normalizePrinterItem({ label: 'LAN ' + ip, target: ip, station: '', enabled: true }));
        }
      }
      saveConfig(cfg);
      return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        found,
        items: cfg.printersList,
        saved: cfg.savedPrinters
      }));
    }

    if (req.method === 'POST' && lowerPath === '/print') {
      const body = await readJsonBody(req);
      const cfg = loadConfig();
      try {
        const info = await enqueuePrint(body, cfg);
        return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, info }));
      } catch (err) {
        return writeResponse(res, 500, 'application/json; charset=utf-8', JSON.stringify({
          ok: false,
          error: err.message || 'Print error'
        }));
      }
    }

    // Serve synced live-cached POS file first (auto-updated from GitHub), then bundled local web files
    if (req.method === 'GET' && (detectedWebRoot || fs.existsSync(getPosCacheDir()))) {
      let relPath = rawUrl === '/' ? `/${detectedEntryFile || 'pos_2in1_wukong.html'}` : rawUrl;
      relPath = decodeURIComponent(relPath).replace(/^\/+/, '');
      const cacheCandidate = path.resolve(getPosCacheDir(), relPath);
      if (cacheCandidate.startsWith(path.resolve(getPosCacheDir())) && fs.existsSync(cacheCandidate) && fs.statSync(cacheCandidate).isFile()) {
        const ext = path.extname(cacheCandidate).toLowerCase();
        return writeResponse(res, 200, MIME_TYPES[ext] || 'application/octet-stream', fs.readFileSync(cacheCandidate));
      }
      if (detectedWebRoot) {
        const fullPath = path.resolve(detectedWebRoot, relPath);
        if (fullPath.startsWith(path.resolve(detectedWebRoot)) && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
          const ext = path.extname(fullPath).toLowerCase();
          return writeResponse(res, 200, MIME_TYPES[ext] || 'application/octet-stream', fs.readFileSync(fullPath));
        }
      }
    }

    return writeResponse(res, 200, 'application/json; charset=utf-8', JSON.stringify({
      ok: true,
      service: 'WuKong POS Desktop Engine v3.5 (Install-Once Live Auto-Sync)',
      version: getCurrentVersion(),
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
// 6. ELECTRON WINDOWS & MENU
// ============================================================================
function openPrinterManagerWindow() {
  if (printerMgrWindow && !printerMgrWindow.isDestroyed()) {
    printerMgrWindow.focus();
    return;
  }
  printerMgrWindow = new BrowserWindow({
    width: 780,
    height: 640,
    parent: mainWindow || undefined,
    title: 'គ្រប់គ្រងម៉ាស៊ីនព្រីន WuKong POS (ថែម/ថយ)',
    icon: findAppIcon(),
    backgroundColor: '#181412',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  printerMgrWindow.loadURL(`http://127.0.0.1:${activePort}/printer-manager`);
  printerMgrWindow.on('closed', () => { printerMgrWindow = null; });
}

function openUpdaterWindow() {
  if (updaterWindow && !updaterWindow.isDestroyed()) {
    updaterWindow.focus();
    return;
  }
  updaterWindow = new BrowserWindow({
    width: 640,
    height: 540,
    parent: mainWindow || undefined,
    title: 'Auto-Update WuKong POS',
    icon: findAppIcon(),
    backgroundColor: '#181412',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  updaterWindow.loadURL(`http://127.0.0.1:${activePort}/updater`);
  updaterWindow.on('closed', () => { updaterWindow = null; });
}

function buildAppMenu() {
  const loginSettings = app.getLoginItemSettings();
  const submenu = [
    { label: '🖨️ គ្រប់គ្រងម៉ាស៊ីនព្រីន (ថែម / ថយ / ប៊ីប)', click: () => openPrinterManagerWindow() },
    { label: '🔄 ពិនិត្យ Update App (Auto-Update)', click: () => openUpdaterWindow() },
    { label: '⚡ ទាញកូដ POS ថ្មីពី GitHub ភ្លាម (មិនបាច់ដំឡើង .exe)', click: () => syncPosHtmlFromGitHub(loadConfig()).catch(() => {}) },
    { label: '🧹 សម្អាតជួរព្រីន (Reset Print Queue)', click: () => { renderQueue = Promise.resolve(); printerTargetQueues.clear(); dialog.showMessageBox(mainWindow, { type: 'info', title: 'WuKong POS', message: 'បានសម្អាតជួរព្រីនឡើងវិញរួចរាល់!' }); } },
    { label: '🔄 ផ្ទុកទំព័រឡើងវិញ (Reload)', accelerator: 'F5', click: () => mainWindow && mainWindow.webContents.reloadIgnoringCache() }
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
    { label: '🖨️ ម៉ាស៊ីនព្រីន (ថែម/ថយ)', click: () => openPrinterManagerWindow() },
    { label: '🔄 Update App', click: () => openUpdaterWindow() }
  ]);
  Menu.setApplicationMenu(menu);
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 820,
    title: `WuKong POS 2-in-1 Pro (v${getCurrentVersion()})`,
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
    const ghPagesMatch = curUrl.match(/^https?:\/\/([^.]+)\.github\.io\/([^/?#]+)/i);
    if (ghPagesMatch) {
      const c = loadConfig();
      if (!c.githubRepo) {
        c.githubRepo = `${ghPagesMatch[1]}/${ghPagesMatch[2]}`;
        saveConfig(c);
      }
    }
    if (!curUrl.includes('/launcher') && !curUrl.includes('/printer-manager') && !curUrl.includes('/updater')) {
      mainWindow.webContents.executeJavaScript(buildInjectedPosPlugin(activePort)).catch(() => {});
      mainWindow.webContents.executeJavaScript('Boolean(window.__WUKONG_PRO_SUITE_V50__)').then((alreadyInlined) => {
        if (alreadyInlined) return;
        const proCandidates = [
          path.join(getPosCacheDir(), 'wukong_pro_suite_v50.js'),
          path.join(__dirname, 'wukong_pro_suite_v50.js'),
          path.join(__dirname, 'www', 'wukong_pro_suite_v50.js'),
          path.join(process.resourcesPath || '', 'www', 'wukong_pro_suite_v50.js'),
          path.join(__dirname, '..', 'wukong_pro_suite_v50.js')
        ];
        for (const pFile of proCandidates) {
          try {
            if (fs.existsSync(pFile)) {
              mainWindow.webContents.executeJavaScript(fs.readFileSync(pFile, 'utf8')).catch(() => {});
              break;
            }
          } catch (_) {}
        }
      }).catch(() => {});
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

  // Schedule live POS HTML auto-sync (2s after boot + every 30 min) and silent .exe update check
  if (cfg.autoUpdateEnabled !== false) {
    setTimeout(() => syncPosHtmlFromGitHub(loadConfig()).catch(() => {}), 2000);
    setInterval(() => syncPosHtmlFromGitHub(loadConfig()).catch(() => {}), 30 * 60 * 1000);
    setTimeout(() => checkForAppUpdate(false).catch(() => {}), 8000);
    setInterval(() => checkForAppUpdate(true).catch(() => {}), 6 * 60 * 60 * 1000);
  }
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
