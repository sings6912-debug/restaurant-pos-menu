/**
 * WuKong POS Desktop Engine - desktop_engine.js (v3.12.0 Zero-Setup Hot-Update Engine)
 * Drop directly into: desktop-app/main.js (Zero extra npm packages required!)
 *
 * Included Features & v3.10.0 Hardening:
 * 1. Direct USB RAW (WinSpool Persistent Worker) + Direct LAN TCP 9100 (GS v 0 Raster Strips + ESC* 24-dot)
 * 2. Hardware Buzzer Beep (ESC B 3 2) on Kitchen stations + Cashier receipt hard-lock
 * 3. Dynamic Add / Edit / Remove / Toggle Printers + Multi-Printer Fan-Out + Safe ICMP Ping Health Check
 * 4. Safe In-App 2-Layer Auto-Update (Live POS HTML Sync + GitHub Releases .exe Installer with Auto-Relaunch)
 *    - Never force-quits or force-reloads mid-checkout during rush hour!
 * 5. Port 9100 Security: Origin-restricted CORS, masked GitHub Token, safe path checks, & no ghost LAN drivers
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
const vm = require('vm');
const BOOT = global.__WUKONG_BOOTSTRAP__ || {};
const APP_ROOT_DIR = BOOT.appRootDir || __dirname;
let nativeAutoUpdater = BOOT.electronUpdater || null;
if (!nativeAutoUpdater) {
  try {
    const eu = require('electron-updater');
    if (eu && eu.autoUpdater) nativeAutoUpdater = eu.autoUpdater;
  } catch (_) {
    nativeAutoUpdater = null;
  }
}
if (nativeAutoUpdater) {
  try {
    nativeAutoUpdater.autoDownload = false;
    nativeAutoUpdater.autoInstallOnAppQuit = true;
    nativeAutoUpdater.allowPrerelease = false;
  } catch (_) {}
}

// Global crash shields: prevent any stray async error from popping up a blocking Windows modal during rush hour!
process.on('uncaughtException', (err) => {
  try {
    if (typeof pushPrintLog === 'function') {
      pushPrintLog({ station: 'SYSTEM', targets: 'main.js', ok: false, ms: 0, error: 'Uncaught: ' + (err && err.message ? err.message : String(err)) });
    }
  } catch (_) {}
});
process.on('unhandledRejection', (reason) => {
  try {
    if (typeof pushPrintLog === 'function') {
      pushPrintLog({ station: 'SYSTEM', targets: 'main.js', ok: false, ms: 0, error: 'Rejection: ' + (reason && reason.message ? reason.message : String(reason)) });
    }
  } catch (_) {}
});

// Allow HTTPS pages (GitHub Pages) to reach local embedded Print Server seamlessly
app.commandLine.appendSwitch('disable-features', 'BlockInsecurePrivateNetworkRequests');

const APP_ENGINE_VERSION = '3.12.0';
const DEFAULT_GITHUB_REPO = 'sings6912-debug/restaurant-pos-menu';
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
let embeddedServers = [];
let detectedWebRoot = null;
let detectedEntryFile = null;
let renderQueue = Promise.resolve();
const printerTargetQueues = new Map();
let inFlightPrintCount = 0;
const recentPrintLogs = [];

function pushPrintLog(entry) {
  recentPrintLogs.unshift({
    time: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    ...entry
  });
  if (recentPrintLogs.length > 30) recentPrintLogs.length = 30;
}

function withHardTimeout(promise, ms, label) {
  let tid = null;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      tid = setTimeout(() => reject(new Error(label || `Operation timeout (${ms}ms)`)), ms);
    })
  ]).finally(() => { if (tid) clearTimeout(tid); });
}

let lastUpdateState = {
  checking: false,
  downloading: false,
  progress: 0,
  currentVersion: APP_ENGINE_VERSION,
  latestVersion: '',
  downloadUrl: '',
  downloadApiUrl: '',
  downloadAssetName: '',
  isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_FILE),
  updaterEngine: (nativeAutoUpdater && !process.env.PORTABLE_EXECUTABLE_FILE) ? 'electron-updater' : 'github-direct',
  htmlUpdated: false,
  latestHtmlVersion: '',
  hotEngineUpdated: false,
  hotEngineVersion: '',
  engineSource: BOOT.engineSource || 'bundled',
  releaseUrl: '',
  releaseNotes: '',
  updateAvailable: false,
  statusText: 'រួចរាល់ (Ready)'
};

// ============================================================================
// 1. PERSISTENT CONFIG, SECURITY HELPERS & LOCAL WEB ROOT DISCOVERY
// ============================================================================
function isPathInsideDir(parentDir, candidatePath) {
  if (!parentDir || !candidatePath) return false;
  const rel = path.relative(path.resolve(parentDir), path.resolve(candidatePath));
  return Boolean(rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

function getCurrentVersion() {
  return APP_ENGINE_VERSION;
}

function detectGithubRepoFromPackage() {
  try {
    const pkgPath = path.join(APP_ROOT_DIR, 'package.json');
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
  return DEFAULT_GITHUB_REPO;
}

function readPosFileVersionNum(fp) {
  try {
    if (!fp || !fs.existsSync(fp)) return 0;
    const txt = fs.readFileSync(fp, 'utf8');
    const m = txt.match(/const\s+APP_VERSION_NUM\s*=\s*(\d+)/) || txt.match(/wukong-pos-2in1-v(\d+)/i);
    return m ? parseInt(m[1], 10) : 0;
  } catch (_) {
    return 0;
  }
}

function pruneStalePosCache() {
  if (!detectedWebRoot) return;
  const cacheDir = getPosCacheDir();
  ['pos_2in1_wukong.html', 'sw_2in1.js'].forEach((fn) => {
    try {
      const cPath = path.join(cacheDir, fn);
      const bPath = path.join(detectedWebRoot, fn);
      if (fs.existsSync(cPath) && fs.existsSync(bPath)) {
        const cVer = readPosFileVersionNum(cPath);
        const bVer = readPosFileVersionNum(bPath);
        if (bVer >= cVer && bVer > 0) {
          fs.unlinkSync(cPath);
        }
      }
    } catch (_) {}
  });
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
      if (data.printMode !== 'raster' && data.printMode !== 'escstar') data.printMode = 'raster';
      if (typeof data.autoUpdateEnabled !== 'boolean') data.autoUpdateEnabled = true;
      // Always FALSE so the app NEVER force-quits or crash-loops mid-checkout; user clicks Update when ready!
      data.autoInstallExe = false;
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
    printMode: 'raster',
    autoUpdateEnabled: true,
    autoInstallExe: false,
    githubRepo: detectGithubRepoFromPackage(),
    githubToken: '',
    printersList: [
      { id: 'lan_87', label: 'មីហឹរ / ផ្ទះបាយ (LAN)', target: '192.168.1.87', station: '', enabled: true },
      { id: 'lan_89', label: 'នំ / Bakery (LAN)', target: '192.168.1.89', station: '', enabled: true },
      { id: 'lan_92', label: 'ទឹក / Drinks (LAN)', target: '192.168.1.92', station: '', enabled: true },
      { id: 'lan_90', label: 'Hot Pot / ស៊ុបល័រ (LAN)', target: '192.168.1.90', station: '', enabled: true }
    ],
    savedPrinters: ['192.168.1.87', '192.168.1.89', '192.168.1.92', '192.168.1.90']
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
    const cfgFile = getConfigPath();
    const tmpFile = `${cfgFile}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(cfg, null, 2), 'utf8');
    fs.renameSync(tmpFile, cfgFile);
  } catch (_) {}
}

function isOriginAllowed(originHeader, cfg) {
  // No Origin header = same-origin / Electron native / local script
  if (!originHeader || originHeader === 'null') return true;
  try {
    const u = new URL(originHeader);
    if (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1') return true;
    if (u.protocol === 'file:') return true;
    if (u.origin === 'https://sings6912-debug.github.io') return true;
    if (cfg && cfg.posUrl) {
      const posOrigin = new URL(cfg.posUrl).origin;
      if (u.origin === posOrigin) return true;
    }
    if (cfg && cfg.githubRepo && cfg.githubRepo.includes('/')) {
      const owner = cfg.githubRepo.split('/')[0].toLowerCase();
      if (u.protocol === 'https:' && u.hostname.toLowerCase() === `${owner}.github.io`) return true;
    }
  } catch (_) {}
  return false;
}

function findLocalWebApp() {
  const candidates = [
    path.join(process.resourcesPath || '', 'web'),
    path.join(process.resourcesPath || '', 'public'),
    path.join(process.resourcesPath || '', 'www'),
    process.resourcesPath || '',
    path.join(APP_ROOT_DIR, 'web'),
    path.join(APP_ROOT_DIR, 'public'),
    path.join(APP_ROOT_DIR, 'www'),
    APP_ROOT_DIR,
    path.join(APP_ROOT_DIR, '..')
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
    path.join(APP_ROOT_DIR, 'build', 'icon.ico'),
    path.join(APP_ROOT_DIR, 'build', 'icon.png'),
    path.join(APP_ROOT_DIR, '..', 'icon-512.png'),
    path.join(process.resourcesPath || '', 'icon-512.png'),
    path.join(process.resourcesPath || '', 'icon.ico')
  ];
  for (const p of iconCandidates) {
    try { if (p && fs.existsSync(p)) return p; } catch (_) {}
  }
  return undefined;
}

// ============================================================================
// 2. GITHUB AUTO-UPDATER (POS HTML LIVE SYNC + .EXE INSTALLER IN-APP UPDATE)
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
      'User-Agent': `WuKong-POS-Desktop-Updater/${APP_ENGINE_VERSION}`,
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

function httpsDownloadFile(urlStr, destPath, token, onProgress, acceptHeader = '', redirectDepth = 0) {
  return new Promise((resolve, reject) => {
    if (redirectDepth > 6) return reject(new Error('Too many redirects'));
    let settled = false;
    let out = null;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      try { if (out) out.destroy(); } catch (_) {}
      try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch (_) {}
      reject(err);
    };
    const headers = { 'User-Agent': `WuKong-POS-Desktop-Updater/${APP_ENGINE_VERSION}` };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (acceptHeader) headers['Accept'] = acceptHeader;
    const req = https.get(urlStr, { headers, timeout: 60000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (settled) return;
        settled = true;
        return httpsDownloadFile(res.headers.location, destPath, '', onProgress, '', redirectDepth + 1).then(resolve, reject);
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        return fail(new Error(`Download failed (HTTP ${res.statusCode})`));
      }
      const total = parseInt(res.headers['content-length'] || '0', 10) || 0;
      let received = 0;
      out = fs.createWriteStream(destPath);
      res.on('data', (chunk) => {
        received += chunk.length;
        if (onProgress && total > 0) {
          onProgress(Math.min(100, Math.round((received * 100) / total)));
        }
      });
      res.on('error', fail);
      out.on('error', fail);
      out.on('finish', () => {
        out.close(() => {
          if (settled) return;
          settled = true;
          resolve(destPath);
        });
      });
      res.pipe(out);
    });
    req.on('error', fail);
    req.on('timeout', () => { req.destroy(); fail(new Error('Download timeout (60s idle)')); });
  });
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function notifyPosWindowUpdateBanner(verLabel) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const curUrl = mainWindow.webContents.getURL() || '';
  if (curUrl.includes('/launcher') || curUrl.includes('/printer-manager') || curUrl.includes('/updater')) return;
  const safeLabel = JSON.stringify(String(verLabel || ''));
  mainWindow.webContents.executeJavaScript(
    `if (typeof showAppUpdateBanner === 'function') { showAppUpdateBanner(${safeLabel}, false); }`
  ).catch(() => {});
}

let posHtmlSyncInFlight = false;
async function syncPosHtmlFromGitHub(cfg, forceImmediateReload = false) {
  if (posHtmlSyncInFlight) return { updated: false, latestHtmlVersion: lastUpdateState.latestHtmlVersion || '' };
  const repo = String((cfg && cfg.githubRepo) || detectGithubRepoFromPackage()).trim();
  if (!repo || !repo.includes('/')) return { updated: false, latestHtmlVersion: '' };
  posHtmlSyncInFlight = true;
  try {
    const [ownerName, repoName] = repo.split('/');
    const branches = ['main', 'master'];
    const filesToSync = ['pos_2in1_wukong.html', 'wukong_order_sheet_a4.html', 'sw_2in1.js', 'manifest_2in1.json'];
    const cacheDir = getPosCacheDir();
    let updatedAny = false;
    let detectedVerNum = 0;
    let detectedVerLabel = '';
    let activeBranch = '';
    const bundledVerNum = detectedWebRoot ? readPosFileVersionNum(path.join(detectedWebRoot, 'pos_2in1_wukong.html')) : 0;
    const prevCacheVerNum = readPosFileVersionNum(path.join(cacheDir, 'pos_2in1_wukong.html'));
    const curEffectiveVerNum = Math.max(bundledVerNum, prevCacheVerNum);

    for (const fn of filesToSync) {
      const candidateUrls = [];
      const branchCandidates = activeBranch ? [activeBranch] : branches;
      branchCandidates.forEach((br) => {
        candidateUrls.push({ url: `https://raw.githubusercontent.com/${repo}/${br}/${fn}?t=${Date.now()}`, br, useTok: true });
      });
      if (ownerName && repoName) {
        candidateUrls.push({ url: `https://${ownerName.toLowerCase()}.github.io/${repoName}/${fn}?t=${Date.now()}`, br: '', useTok: false });
      }
      for (const cand of candidateUrls) {
        const tmpDest = path.join(cacheDir, `${fn}.${Date.now()}_${Math.random().toString(36).slice(2, 6)}.tmp`);
        try {
          await httpsDownloadFile(cand.url, tmpDest, cand.useTok ? (cfg.githubToken || '') : '');
          const newBuf = fs.readFileSync(tmpDest);
          const isHtml = fn.endsWith('.html');
          const looksValid = newBuf.length > 200 && (!isHtml || /<html/i.test(newBuf.subarray(0, 512).toString('utf8')));
          if (looksValid) {
            if (cand.br) activeBranch = cand.br;
            if (fn === 'pos_2in1_wukong.html') {
              const m = newBuf.toString('utf8').match(/const\s+APP_VERSION_NUM\s*=\s*(\d+)/);
              if (m) {
                detectedVerNum = parseInt(m[1], 10) || 0;
                detectedVerLabel = 'v' + detectedVerNum;
              }
              // Never overwrite newer bundled HTML with stale CDN HTML!
              if (detectedVerNum > 0 && detectedVerNum < bundledVerNum) {
                try { fs.unlinkSync(tmpDest); } catch (_) {}
                break;
              }
            }
            const finalPath = path.join(cacheDir, fn);
            let changed = true;
            if (fs.existsSync(finalPath)) {
              const oldBuf = fs.readFileSync(finalPath);
              if (sha256Buffer(oldBuf) === sha256Buffer(newBuf)) changed = false;
            }
            if (changed) {
              fs.renameSync(tmpDest, finalPath);
              if (fn !== 'pos_2in1_wukong.html' || detectedVerNum === 0 || detectedVerNum >= curEffectiveVerNum) {
                updatedAny = true;
              }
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

    if (detectedVerLabel) lastUpdateState.latestHtmlVersion = detectedVerLabel;
    const isActuallyNewerHtml = Boolean(updatedAny || (detectedVerNum > curEffectiveVerNum));
    lastUpdateState.htmlUpdated = isActuallyNewerHtml;

    if (isActuallyNewerHtml && mainWindow && !mainWindow.isDestroyed()) {
      if (forceImmediateReload) {
        const safeReload = () => {
          if (!mainWindow || mainWindow.isDestroyed()) return;
          if (inFlightPrintCount > 0) {
            setTimeout(safeReload, 3000);
            return;
          }
          const curUrl = mainWindow.webContents.getURL() || '';
          if (!curUrl.includes('/launcher') && !curUrl.includes('/printer-manager') && !curUrl.includes('/updater')) {
            mainWindow.webContents.reloadIgnoringCache();
          }
        };
        safeReload();
      } else {
        notifyPosWindowUpdateBanner(detectedVerLabel || 'Live POS');
      }
    }
    return { updated: isActuallyNewerHtml, latestHtmlVersion: detectedVerLabel };
  } finally {
    posHtmlSyncInFlight = false;
  }
}

function getEngineCacheDir() {
  const dir = (BOOT && BOOT.engineCacheDir) || path.join(app.getPath('userData'), 'engine_live_cache');
  try { if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true }); } catch (_) {}
  return dir;
}

let engineSyncInFlight = false;
async function syncDesktopEngineFromGitHub(cfg) {
  if (engineSyncInFlight) return { updated: false, newVersion: '' };
  const repo = String((cfg && cfg.githubRepo) || detectGithubRepoFromPackage()).trim();
  if (!repo || !repo.includes('/')) return { updated: false, newVersion: '' };
  engineSyncInFlight = true;
  try {
    const [ownerName, repoName] = repo.split('/');
    const candidateUrls = [
      { url: `https://raw.githubusercontent.com/${repo}/main/desktop-app/desktop_engine.js?t=${Date.now()}`, useTok: true },
      { url: `https://raw.githubusercontent.com/${repo}/master/desktop-app/desktop_engine.js?t=${Date.now()}`, useTok: true }
    ];
    if (ownerName && repoName) {
      candidateUrls.push({ url: `https://${ownerName.toLowerCase()}.github.io/${repoName}/desktop-app/desktop_engine.js?t=${Date.now()}`, useTok: false });
    }
    const cacheDir = getEngineCacheDir();
    const curVer = getCurrentVersion();

    for (const cand of candidateUrls) {
      const tmpDest = path.join(cacheDir, `desktop_engine.${Date.now()}_${Math.random().toString(36).slice(2, 6)}.tmp`);
      try {
        await httpsDownloadFile(cand.url, tmpDest, cand.useTok ? (cfg.githubToken || '') : '');
        const rawCode = fs.readFileSync(tmpDest, 'utf8');
        if (rawCode.length < 25000) {
          try { fs.unlinkSync(tmpDest); } catch (_) {}
          continue;
        }
        const m = rawCode.match(/const\s+APP_ENGINE_VERSION\s*=\s*['"]([^'"]+)['"]/);
        if (!m || !m[1]) {
          try { fs.unlinkSync(tmpDest); } catch (_) {}
          continue;
        }
        const remoteVer = m[1].trim();
        if (!isVersionNewer(remoteVer, curVer)) {
          try { fs.unlinkSync(tmpDest); } catch (_) {}
          return { updated: false, newVersion: remoteVer };
        }
        // Syntax-verify downloaded JS before saving so broken code can NEVER crash the app!
        new vm.Script(rawCode, { filename: 'desktop_engine.js' });
        const finalPath = path.join(cacheDir, 'desktop_engine.js');
        fs.renameSync(tmpDest, finalPath);
        lastUpdateState.hotEngineUpdated = true;
        lastUpdateState.hotEngineVersion = 'v' + remoteVer;
        return { updated: true, newVersion: remoteVer };
      } catch (_) {
        try { fs.unlinkSync(tmpDest); } catch (_) {}
      }
    }
    return { updated: false, newVersion: '' };
  } finally {
    engineSyncInFlight = false;
  }
}

async function applyHotEngineRestart() {
  const waitStart = Date.now();
  while (inFlightPrintCount > 0 && (Date.now() - waitStart) < 10000) {
    await new Promise((r) => setTimeout(r, 300));
  }
  lastUpdateState.statusText = `⚡ កំពុង Restart App ឡើងកំណែ ${lastUpdateState.hotEngineVersion || 'ថ្មី'} (អត់បាច់ File Setup)...`;
  setTimeout(() => {
    try { destroyReusableOffscreenWin(); } catch (_) {}
    try { killUsbPrintWorker(); } catch (_) {}
    try { embeddedServers.forEach((s) => { try { s.close(); } catch (_) {} }); } catch (_) {}
    app.relaunch();
    app.exit(0);
  }, 550);
  return { ok: true, relaunching: true };
}

let nativeUpdaterWired = false;
function wireNativeAutoUpdater() {
  if (!nativeAutoUpdater || nativeUpdaterWired) return;
  nativeUpdaterWired = true;
  try {
    nativeAutoUpdater.on('checking-for-update', () => {
      lastUpdateState.checking = true;
      lastUpdateState.statusText = 'កំពុងពិនិត្យកំណែថ្មីពី GitHub (electron-updater)...';
    });
    nativeAutoUpdater.on('update-available', (info) => {
      lastUpdateState.checking = false;
      const ver = info && info.version ? String(info.version).trim() : '';
      lastUpdateState.latestVersion = ver ? ('v' + ver.replace(/^v/i, '')) : lastUpdateState.latestVersion;
      lastUpdateState.updateAvailable = true;
      lastUpdateState.statusText = `មានកំណែ App ថ្មី ${lastUpdateState.latestVersion} (បច្ចុប្បន្ន v${getCurrentVersion()})!`;
    });
    nativeAutoUpdater.on('update-not-available', () => {
      lastUpdateState.checking = false;
      lastUpdateState.updateAvailable = false;
      lastUpdateState.statusText = `App របស់អ្នកជាកំណែថ្មីបំផុតហើយ (v${getCurrentVersion()})`;
    });
    nativeAutoUpdater.on('download-progress', (prog) => {
      lastUpdateState.downloading = true;
      const pct = Math.min(100, Math.max(1, Math.round(Number(prog && prog.percent) || 0)));
      lastUpdateState.progress = pct;
      lastUpdateState.statusText = `កំពុងទាញយក Update ផ្លូវការ... ${pct}%`;
    });
    nativeAutoUpdater.on('error', (err) => {
      lastUpdateState.checking = false;
      lastUpdateState.downloading = false;
      lastUpdateState.statusText = `⚠️ Update warning: ${(err && err.message) ? String(err.message).slice(0, 140) : 'Error'}`;
    });
  } catch (_) {}
}

function canUseNativeUpdater() {
  return Boolean(nativeAutoUpdater && app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE);
}

async function checkForAppUpdate(silent = true, autoApplyHot = false) {
  const cfg = loadConfig();
  const currentVer = getCurrentVersion();
  lastUpdateState.currentVersion = currentVer;
  lastUpdateState.isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_FILE);
  lastUpdateState.updaterEngine = canUseNativeUpdater() ? 'electron-updater' : 'github-direct';

  const repo = String(cfg.githubRepo || detectGithubRepoFromPackage()).trim();
  if (!repo || !repo.includes('/')) {
    lastUpdateState.statusText = 'សូមវាយឈ្មោះ GitHub Repo (ឧ. sings6912-debug/restaurant-pos-menu) ដើម្បីបើក Auto-Update';
    lastUpdateState.updateAvailable = false;
    return lastUpdateState;
  }

  lastUpdateState.checking = true;
  lastUpdateState.statusText = 'កំពុងពិនិត្យកំណែថ្មីពី GitHub...';

  try {
    // 1. Zero-Setup Live Sync: pull BOTH POS HTML + Desktop Engine (desktop_engine.js) in parallel!
    const [htmlRes, engRes] = await Promise.all([
      Promise.race([
        syncPosHtmlFromGitHub(cfg, Boolean(autoApplyHot)).catch(() => ({ updated: false, latestHtmlVersion: '' })),
        new Promise((r) => setTimeout(() => r({ updated: false, latestHtmlVersion: '' }), 10000))
      ]),
      Promise.race([
        syncDesktopEngineFromGitHub(cfg).catch(() => ({ updated: false, newVersion: '' })),
        new Promise((r) => setTimeout(() => r({ updated: false, newVersion: '' }), 10000))
      ])
    ]);

    // If a newer desktop_engine.js was hot-downloaded from GitHub -> NO Setup.exe needed!
    if (engRes && engRes.updated && engRes.newVersion) {
      lastUpdateState.checking = false;
      lastUpdateState.latestVersion = 'v' + engRes.newVersion;
      lastUpdateState.hotEngineUpdated = true;
      lastUpdateState.hotEngineVersion = 'v' + engRes.newVersion;
      lastUpdateState.updateAvailable = false; // No Setup.exe required!
      lastUpdateState.statusText = `✨ បានទាញកំណែថ្មី v${engRes.newVersion} រួចរាល់ (គ្មាន File Setup!) — ${autoApplyHot ? 'កំពុង Restart App ឡើង Version អូតូ...' : 'សូមចុចប៊ូតុង Restart ឡើង Version!'}`;
      if (autoApplyHot) {
        await applyHotEngineRestart();
      }
      return lastUpdateState;
    }

    // 2. Try Official electron-updater FIRST on installed Windows Setup app!
    let nativeHandled = false;
    if (canUseNativeUpdater()) {
      wireNativeAutoUpdater();
      try {
        const [owner, repoName] = repo.split('/');
        const feedOpts = { provider: 'github', owner, repo: repoName };
        if (cfg.githubToken) feedOpts.token = cfg.githubToken;
        nativeAutoUpdater.setFeedURL(feedOpts);
        const res = await nativeAutoUpdater.checkForUpdates();
        const info = res && res.updateInfo;
        if (info && info.version) {
          nativeHandled = true;
          const remoteVer = String(info.version).trim();
          lastUpdateState.latestVersion = 'v' + remoteVer.replace(/^v/i, '');
          lastUpdateState.releaseUrl = `https://github.com/${repo}/releases/latest`;
          lastUpdateState.updateAvailable = isVersionNewer(remoteVer, currentVer);
          lastUpdateState.checking = false;
          if (lastUpdateState.updateAvailable) {
            lastUpdateState.statusText = `✨ មានកំណែ App ថ្មី ${lastUpdateState.latestVersion} (បច្ចុប្បន្ន v${currentVer}) — រួចរាល់សម្រាប់ Update ស្ងាត់!`;
          } else if (htmlRes && htmlRes.updated) {
            lastUpdateState.statusText = `✨ បានទាញកូដ POS ថ្មី (${htmlRes.latestHtmlVersion || 'Live'}) រួចរាល់ — ចុច «🔄 Update ឥឡូវ» ឬ F5!`;
          } else {
            lastUpdateState.statusText = `App របស់អ្នកជាកំណែថ្មីបំផុតហើយ (v${currentVer}${htmlRes && htmlRes.latestHtmlVersion ? ' • POS ' + htmlRes.latestHtmlVersion : ''})`;
          }
        }
      } catch (_) {
        nativeHandled = false;
      }
    }

    // 3. Fallback to GitHub Releases API (for Portable .exe OR older releases without latest.yml)
    if (!nativeHandled) {
      const rel = await httpsGetJson(`https://api.github.com/repos/${repo}/releases/latest`, cfg.githubToken || '');
      const latestTag = String(rel.tag_name || rel.name || '').trim();
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const setupAsset = assets.find((a) => /setup.*\.exe$/i.test(a.name || ''));
      const portableAsset = assets.find((a) => /portable.*\.exe$/i.test(a.name || ''));
      const anyExeAsset = assets.find((a) => /\.exe$/i.test(a.name || ''));
      const chosenAsset = lastUpdateState.isPortable
        ? (portableAsset || setupAsset || anyExeAsset)
        : (setupAsset || anyExeAsset);

      lastUpdateState.latestVersion = latestTag;
      lastUpdateState.releaseUrl = rel.html_url || `https://github.com/${repo}/releases`;
      lastUpdateState.releaseNotes = String(rel.body || '').slice(0, 600);
      lastUpdateState.downloadUrl = chosenAsset ? chosenAsset.browser_download_url : '';
      lastUpdateState.downloadApiUrl = chosenAsset ? (chosenAsset.url || '') : '';
      lastUpdateState.downloadAssetName = chosenAsset ? (chosenAsset.name || '') : '';
      lastUpdateState.updateAvailable = Boolean(chosenAsset && isVersionNewer(latestTag, currentVer));
      lastUpdateState.checking = false;
      lastUpdateState.updaterEngine = 'github-direct';

      if (lastUpdateState.updateAvailable) {
        lastUpdateState.statusText = `មានកំណែ App ថ្មី ${latestTag} (បច្ចុប្បន្ន v${currentVer})!`;
      } else if (htmlRes && htmlRes.updated) {
        lastUpdateState.statusText = `✨ បានទាញកូដ POS ថ្មី (${htmlRes.latestHtmlVersion || 'Live'}) រួចរាល់ — សូមចុច «🔄 Update ឥឡូវ» ឬ F5!`;
      } else {
        lastUpdateState.statusText = `App របស់អ្នកជាកំណែថ្មីបំផុតហើយ (v${currentVer}${htmlRes && htmlRes.latestHtmlVersion ? ' • POS ' + htmlRes.latestHtmlVersion : ''})`;
      }
    }

    if (lastUpdateState.updateAvailable) {
      if (!silent && mainWindow && !mainWindow.isDestroyed()) {
        const ans = await dialog.showMessageBox(mainWindow, {
          type: 'info',
          title: 'មានកំណែ WuKong POS ថ្មី!',
          message: `រកឃើញកំណែថ្មី ${lastUpdateState.latestVersion} (បច្ចុប្បន្ន v${currentVer})`,
          detail: 'តើអ្នកចង់ទាញយក និងដំឡើង Update ក្នុង App ឥឡូវនេះទេ? (បើកំពុងមានភ្ញៀវ សូមចុច «ពេលក្រោយ»)',
          buttons: ['⬇️ Update ឥឡូវនេះ', 'ពេលក្រោយ'],
          defaultId: 1
        });
        if (ans.response === 0) {
          await downloadAndInstallUpdate();
        }
      }
    }
  } catch (err) {
    lastUpdateState.checking = false;
    lastUpdateState.statusText = `មិនទាន់រកឃើញ Release ថ្មី (${err.message || 'Offline'})`;
  }
  return lastUpdateState;
}

async function downloadAndInstallUpdate() {
  if (lastUpdateState.downloading) return { ok: true, status: 'កំពុងទាញយក...' };
  const cfg = loadConfig();

  // PATH A: Official electron-updater (100% native silent NSIS update + SHA-512 verify + auto-relaunch!)
  if (canUseNativeUpdater() && lastUpdateState.updaterEngine === 'electron-updater') {
    wireNativeAutoUpdater();
    lastUpdateState.downloading = true;
    lastUpdateState.progress = 1;
    lastUpdateState.statusText = 'កំពុងទាញយក Update ផ្លូវការ (electron-updater)...';
    try {
      await nativeAutoUpdater.downloadUpdate();
      const waitStart = Date.now();
      while (inFlightPrintCount > 0 && (Date.now() - waitStart) < 10000) {
        await new Promise((r) => setTimeout(r, 300));
      }
      lastUpdateState.downloading = false;
      lastUpdateState.progress = 100;
      lastUpdateState.statusText = 'ទាញយករួចរាល់ — កំពុងដំឡើងកំណែថ្មីស្ងាត់ៗ និងបើក App ឡើងវិញអូតូ...';
      setTimeout(() => {
        try { destroyReusableOffscreenWin(); } catch (_) {}
        try { killUsbPrintWorker(); } catch (_) {}
        try { embeddedServers.forEach((s) => { try { s.close(); } catch (_) {} }); } catch (_) {}
        // isSilent=false with NSIS oneClick:true shows a clean 3-sec progress bar (no Next clicks) & auto-relaunches!
        nativeAutoUpdater.quitAndInstall(false, true);
      }, 600);
      return { ok: true, engine: 'electron-updater' };
    } catch (nativeErr) {
      lastUpdateState.downloading = false;
      if (!lastUpdateState.downloadUrl && !lastUpdateState.downloadApiUrl) {
        lastUpdateState.statusText = `ទាញយកបរាជ័យ: ${nativeErr.message || 'Unknown error'}`;
        return { ok: false, error: nativeErr.message || 'Native update failed' };
      }
      // Fall through to direct GitHub fallback if downloadUrl is available
    }
  }

  // PATH B: Direct GitHub Releases Fallback (Portable .exe self-overwrite OR legacy release without latest.yml)
  if (!lastUpdateState.downloadUrl && !lastUpdateState.downloadApiUrl) {
    if (lastUpdateState.releaseUrl) shell.openExternal(lastUpdateState.releaseUrl);
    return { ok: false, error: 'គ្មាន Link .exe ក្នុង GitHub Release ទេ' };
  }

  lastUpdateState.downloading = true;
  lastUpdateState.progress = 1;
  lastUpdateState.statusText = 'កំពុងទាញយកឯកសារ .exe ថ្មី...';

  const stamp = Date.now();
  const assetName = String(lastUpdateState.downloadAssetName || '');
  const isPortableAsset = /portable/i.test(assetName);
  const portableHostExe = String(process.env.PORTABLE_EXECUTABLE_FILE || '').trim();
  const destExe = path.join(os.tmpdir(), `WuKong_POS_Update_${stamp}.exe`);
  const tmpPs1 = path.join(os.tmpdir(), `WuKong_POS_ApplyUpdate_${stamp}.ps1`);

  try {
    const usePrivateApi = Boolean(cfg.githubToken && lastUpdateState.downloadApiUrl);
    const targetUrl = usePrivateApi ? lastUpdateState.downloadApiUrl : lastUpdateState.downloadUrl;
    await httpsDownloadFile(
      targetUrl,
      destExe,
      usePrivateApi ? cfg.githubToken : '',
      (pct) => {
        lastUpdateState.progress = pct;
        lastUpdateState.statusText = `កំពុងទាញយក Update... ${pct}%`;
      },
      usePrivateApi ? 'application/octet-stream' : ''
    );

    const st = fs.statSync(destExe);
    if (!st || st.size < 5 * 1024 * 1024) {
      try { fs.unlinkSync(destExe); } catch (_) {}
      throw new Error('ឯកសារទាញយកមិនពេញលេញ (ទំហំតូចខុសប្រក្រតី) — សូមសាកល្បងម្ដងទៀត!');
    }

    const waitStart = Date.now();
    while (inFlightPrintCount > 0 && (Date.now() - waitStart) < 10000) {
      await new Promise((r) => setTimeout(r, 300));
    }

    lastUpdateState.downloading = false;
    lastUpdateState.progress = 100;
    lastUpdateState.statusText = 'ទាញយករួចរាល់ — កំពុងបិទ App ចាស់, ដំឡើងកំណែថ្មី និងបើកឡើងវិញអូតូ...';

    const curExe = String(process.execPath || '');
    const installDir = path.dirname(curExe);
    const parentPid = process.pid;
    const escPs = (s) => String(s || '').replace(/'/g, "''");

    let psScript = '';
    if (portableHostExe && isPortableAsset) {
      psScript = `$ErrorActionPreference = 'SilentlyContinue'
$parentPid = ${parentPid}
$newExe = '${escPs(destExe)}'
$targetExe = '${escPs(portableHostExe)}'
for ($i = 0; $i -lt 30; $i++) {
  if (-not (Get-Process -Id $parentPid -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds 350
}
Get-Process -Name 'WuKong POS 2-in-1' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 700
$copied = $false
for ($r = 0; $r -lt 8; $r++) {
  try {
    Copy-Item -LiteralPath $newExe -Destination $targetExe -Force -ErrorAction Stop
    $copied = $true
    break
  } catch {
    Start-Sleep -Milliseconds 900
  }
}
if ($copied) { Start-Process -FilePath $targetExe } else { Start-Process -FilePath $newExe }
Start-Sleep -Seconds 2
Remove-Item -LiteralPath $newExe -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue
`;
    } else {
      // Visible 1-Click NSIS Setup: waits for old app to exit completely, then runs Setup.exe visibly
      // (zero hidden /S silent failures; oneClick:true installs in ~3s and auto-opens the new version!)
      psScript = `$ErrorActionPreference = 'SilentlyContinue'
$parentPid = ${parentPid}
$installer = '${escPs(destExe)}'

for ($i = 0; $i -lt 30; $i++) {
  if (-not (Get-Process -Id $parentPid -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds 350
}
Get-Process -Name 'WuKong POS 2-in-1' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 900

try {
  Start-Process -FilePath $installer -PassThru -Wait | Out-Null
} catch {}

Start-Sleep -Seconds 2
# Safety net: if installer did not auto-launch the app, launch the newly installed Setup exe!
if (-not (Get-Process -Name 'WuKong POS 2-in-1' -ErrorAction SilentlyContinue)) {
  $cands = @(
    "$env:LOCALAPPDATA\\Programs\\WuKong POS 2-in-1\\WuKong POS 2-in-1.exe",
    "$env:ProgramFiles\\WuKong POS 2-in-1\\WuKong POS 2-in-1.exe",
    "${escPs(curExe)}"
  )
  foreach ($c in $cands) {
    if ($c -and (Test-Path -LiteralPath $c)) { Start-Process -FilePath $c; break }
  }
}

Start-Sleep -Seconds 2
Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue
`;
    }

    fs.writeFileSync(tmpPs1, psScript, 'utf8');
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', tmpPs1],
      { detached: true, stdio: 'ignore', windowsHide: true }
    );
    child.unref();

    setTimeout(() => {
      try { destroyReusableOffscreenWin(); } catch (_) {}
      try { killUsbPrintWorker(); } catch (_) {}
      try { embeddedServers.forEach((s) => { try { s.close(); } catch (_) {} }); } catch (_) {}
      app.quit();
      setTimeout(() => process.exit(0), 1200);
    }, 500);
    return { ok: true, engine: 'github-direct' };
  } catch (err) {
    lastUpdateState.downloading = false;
    lastUpdateState.statusText = `ទាញយកបរាជ័យ: ${err.message}`;
    return { ok: false, error: err.message };
  }
}

// ============================================================================
// 3. PRINTER ENGINE (USB RAW WINSPOOL + LAN TCP 9100 + GS v 0 RASTER + BEEP)
// ============================================================================
let cachedWinPrinters = [];
let cachedWinPrintersTs = 0;
let winPrintersFetchPromise = null;

function getInstalledWindowsPrinters(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedWinPrinters.length > 0 && (now - cachedWinPrintersTs) < 60000) {
    return Promise.resolve(cachedWinPrinters.slice());
  }
  if (winPrintersFetchPromise) return winPrintersFetchPromise;
  winPrintersFetchPromise = new Promise((resolve) => {
    const ps = 'Add-Type -AssemblyName System.Drawing; [System.Drawing.Printing.PrinterSettings]::InstalledPrinters | ConvertTo-Json -Compress';
    execFile(
      'powershell.exe',
      ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps],
      { windowsHide: true, timeout: 6000 },
      (err, stdout) => {
        winPrintersFetchPromise = null;
        if (err || !stdout) return resolve(cachedWinPrinters.slice());
        try {
          const parsed = JSON.parse(stdout.trim());
          let arr = [];
          if (Array.isArray(parsed)) arr = parsed.filter(Boolean);
          else if (typeof parsed === 'string' && parsed.trim()) arr = [parsed.trim()];
          if (arr.length) {
            cachedWinPrinters = arr;
            cachedWinPrintersTs = Date.now();
          }
          return resolve(arr.length ? arr : cachedWinPrinters.slice());
        } catch (_) {}
        resolve(cachedWinPrinters.slice());
      }
    );
  });
  return winPrintersFetchPromise;
}

async function resolveWindowsPrinterName(requested, isCashierDoc = false) {
  const req = String(requested || '').trim();
  let installed = await getInstalledWindowsPrinters(false);
  const matchName = (list) => {
    if (!req) return '';
    const exact = list.find((p) => p.toLowerCase() === req.toLowerCase());
    if (exact) return exact;
    const partial = list.find((p) => p.toLowerCase().includes(req.toLowerCase()));
    if (partial) return partial;
    return '';
  };
  let found = matchName(installed);
  if (!found && req) {
    installed = await getInstalledWindowsPrinters(true);
    found = matchName(installed);
  }
  if (found) return found;
  if (!installed.length) return req;
  // When printing a Cashier receipt, NEVER silently fall back to a Kitchen TCP/IP Windows Printer!
  let safePool = installed;
  if (isCashierDoc) {
    const details = await getWindowsPrinterDetails(false).catch(() => []);
    const netNames = new Set(details.filter((d) => d && d.ip).map((d) => d.name.toLowerCase()));
    const usbOnly = installed.filter((p) => !netNames.has(p.toLowerCase()) && !/wukong_(?:noodle|hotpot|drink|snack|kitchen|lan_)|noodle|hotpot|kitchen/i.test(p));
    if (usbOnly.length) safePool = usbOnly;
  }
  const thermal = safePool.find((p) => /80mm|pos-80|pos80|antech|xprinter/i.test(p));
  return thermal || req || safePool[0];
}

let cachedWinPrinterDetails = [];
let cachedWinPrinterDetailsTs = 0;
function getWindowsPrinterDetails(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedWinPrinterDetails.length > 0 && (now - cachedWinPrinterDetailsTs) < 60000) {
    return Promise.resolve(cachedWinPrinterDetails.slice());
  }
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve([]);
    const ps = `$ports = @{}; try { Get-PrinterPort | ForEach-Object { $ip = ''; if ($_.PrinterHostAddress) { $ip = [string]$_.PrinterHostAddress } elseif ($_.Name -match '(\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3})') { $ip = $Matches[1] }; $ports[$_.Name] = $ip } } catch {}; $out = @(); try { Get-Printer | ForEach-Object { $pn = [string]$_.PortName; $ip = ''; if ($ports.ContainsKey($pn)) { $ip = $ports[$pn] }; if (-not $ip -and $pn -match '(\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3})') { $ip = $Matches[1] }; $out += [PSCustomObject]@{ name = [string]$_.Name; port = $pn; ip = $ip } } } catch {}; $out | ConvertTo-Json -Compress`;
    execFile(
      'powershell.exe',
      ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps],
      { windowsHide: true, timeout: 6500 },
      (err, stdout) => {
        if (err || !stdout) return resolve(cachedWinPrinterDetails.slice());
        try {
          const parsed = JSON.parse(stdout.trim());
          const arr = Array.isArray(parsed) ? parsed : (parsed && parsed.name ? [parsed] : []);
          const clean = arr
            .filter((x) => x && x.name)
            .map((x) => ({
              name: String(x.name).trim(),
              port: String(x.port || '').trim(),
              ip: String(x.ip || '').trim()
            }));
          if (clean.length) {
            cachedWinPrinterDetails = clean;
            cachedWinPrinterDetailsTs = Date.now();
          }
          return resolve(clean.length ? clean : cachedWinPrinterDetails.slice());
        } catch (_) {}
        resolve(cachedWinPrinterDetails.slice());
      }
    );
  });
}

async function findWindowsPrinterByIp(ip) {
  const cleanIp = String(ip || '').trim();
  if (!cleanIp) return '';
  const details = await getWindowsPrinterDetails(false);
  const hit = details.find((d) => d.ip === cleanIp);
  return hit ? hit.name : '';
}

const RAW_WINSPOOL_CS = `
using System;
using System.Runtime.InteropServices;
public class RawWinSpoolV33 {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public class DOCINFOW {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }
  [DllImport("winspool.Drv", EntryPoint="OpenPrinterW", SetLastError=true, CharSet=CharSet.Unicode, ExactSpelling=true, CallingConvention=CallingConvention.StdCall)]
  public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);
  [DllImport("winspool.Drv", SetLastError=true, ExactSpelling=true, CallingConvention=CallingConvention.StdCall)]
  public static extern bool ClosePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint="StartDocPrinterW", SetLastError=true, CharSet=CharSet.Unicode, ExactSpelling=true, CallingConvention=CallingConvention.StdCall)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOW di);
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
      DOCINFOW di = new DOCINFOW(); di.pDocName = "WuKong POS"; di.pDataType = "RAW";
      if (!StartDocPrinter(h, 1, di)) throw new Exception("StartDocPrinter failed");
      try {
        if (!StartPagePrinter(h)) throw new Exception("StartPagePrinter failed");
        int chunkSize = 4096;
        ptr = Marshal.AllocCoTaskMem(chunkSize);
        int offset = 0;
        while (offset < data.Length) {
          int len = data.Length - offset;
          if (len > chunkSize) len = chunkSize;
          Marshal.Copy(data, offset, ptr, len);
          int written = 0;
          bool ok = WritePrinter(h, ptr, len, out written);
          if (!ok || written <= 0) throw new Exception("WritePrinter failed at offset " + offset);
          offset += len;
          if (offset < data.Length) System.Threading.Thread.Sleep(5);
        }
        EndPagePrinter(h);
      } finally { EndDocPrinter(h); }
    } finally {
      if (ptr != IntPtr.Zero) Marshal.FreeCoTaskMem(ptr);
      if (h != IntPtr.Zero) ClosePrinter(h);
    }
  }
}
`;

// Persistent USB Print Worker: compiles RawWinSpool ONCE per session -> ~35ms USB print
let usbWorkerProc = null;
let usbWorkerReady = false;
let usbWorkerReadyPromise = null;
let usbWorkerPending = new Map();
let usbWorkerBuf = '';
let usbWorkerScriptPath = '';
let usbWorkerSeq = 0;
let usbWorkerQueue = Promise.resolve();

function killUsbPrintWorker() {
  if (usbWorkerProc) {
    try { usbWorkerProc.kill(); } catch (_) {}
  }
  usbWorkerProc = null;
  usbWorkerReady = false;
  usbWorkerReadyPromise = null;
  usbWorkerBuf = '';
  for (const [, p] of usbWorkerPending.entries()) {
    try { p.reject(new Error('USB print worker restarted')); } catch (_) {}
  }
  usbWorkerPending.clear();
}

function ensureUsbPrintWorker() {
  if (process.platform !== 'win32') return Promise.resolve(false);
  if (usbWorkerProc && usbWorkerReady && !usbWorkerProc.killed) return Promise.resolve(true);
  if (usbWorkerReadyPromise) return usbWorkerReadyPromise;

  usbWorkerReadyPromise = new Promise((resolve) => {
    try {
      usbWorkerScriptPath = path.join(os.tmpdir(), 'wukong_usb_worker_v310.ps1');
      const workerPs = `$ErrorActionPreference = 'Stop'
$code = @'
${RAW_WINSPOOL_CS}
'@
Add-Type -TypeDefinition $code
[Console]::Out.WriteLine('WUKONG_WORKER_READY')
[Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $line = $line.Trim()
  if ($line -eq 'QUIT') { break }
  if (-not $line) { continue }
  $parts = $line.Split('|')
  if ($parts.Length -lt 3) { continue }
  $jid = $parts[0]
  try {
    $pName = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($parts[1]))
    $bPath = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($parts[2]))
    $bytes = [System.IO.File]::ReadAllBytes($bPath)
    [RawWinSpoolV33]::Send($pName, $bytes)
    [Console]::Out.WriteLine("OK|$jid")
    [Console]::Out.Flush()
  } catch {
    $msg = ($_.Exception.Message -replace '[\\r\\n]+', ' ')
    [Console]::Out.WriteLine("ERR|$jid|$msg")
    [Console]::Out.Flush()
  }
}
`;
      fs.writeFileSync(usbWorkerScriptPath, workerPs, 'utf8');
      const proc = spawn(
        'powershell.exe',
        ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', usbWorkerScriptPath],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
      );
      usbWorkerProc = proc;
      usbWorkerBuf = '';
      let settled = false;
      const finishReady = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(readyTimer);
        usbWorkerReady = ok;
        usbWorkerReadyPromise = null;
        if (!ok) killUsbPrintWorker();
        resolve(ok);
      };
      const readyTimer = setTimeout(() => finishReady(false), 12000);

      proc.stdout.on('data', (chunk) => {
        usbWorkerBuf += chunk.toString('utf8');
        let nlIdx;
        while ((nlIdx = usbWorkerBuf.indexOf('\n')) >= 0) {
          const line = usbWorkerBuf.slice(0, nlIdx).trim();
          usbWorkerBuf = usbWorkerBuf.slice(nlIdx + 1);
          if (!line) continue;
          if (line === 'WUKONG_WORKER_READY') {
            finishReady(true);
            continue;
          }
          if (line.startsWith('OK|')) {
            const jid = line.slice(3).trim();
            const entry = usbWorkerPending.get(jid);
            if (entry) {
              usbWorkerPending.delete(jid);
              clearTimeout(entry.timer);
              entry.resolve();
            }
          } else if (line.startsWith('ERR|')) {
            const rest = line.slice(4);
            const sep = rest.indexOf('|');
            const jid = sep >= 0 ? rest.slice(0, sep).trim() : rest.trim();
            const msg = sep >= 0 ? rest.slice(sep + 1).trim() : 'USB print failed';
            const entry = usbWorkerPending.get(jid);
            if (entry) {
              usbWorkerPending.delete(jid);
              clearTimeout(entry.timer);
              entry.reject(new Error(msg));
            }
          }
        }
      });

      if (proc.stderr) {
        proc.stderr.on('data', () => {});
      }
      proc.on('error', () => finishReady(false));
      proc.on('exit', () => {
        const wasCurrent = (usbWorkerProc === proc);
        finishReady(false);
        if (wasCurrent) killUsbPrintWorker();
      });
    } catch (_) {
      usbWorkerReadyPromise = null;
      resolve(false);
    }
  });
  return usbWorkerReadyPromise;
}

function sendRawToWindowsPrinterOneShot(printerName, tmpBin) {
  return new Promise((resolve, reject) => {
    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const tmpPs1 = path.join(os.tmpdir(), `wukong_raw_${stamp}.ps1`);
    const safeName = String(printerName).replace(/'/g, "''");
    const safeBin = tmpBin.replace(/'/g, "''");
    const psScript = `$code = @'
${RAW_WINSPOOL_CS}
'@
Add-Type -TypeDefinition $code
$bytes = [System.IO.File]::ReadAllBytes('${safeBin}')
[RawWinSpoolV33]::Send('${safeName}', $bytes)
`;
    fs.writeFileSync(tmpPs1, psScript, 'utf8');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', tmpPs1],
      { windowsHide: true, timeout: 12000 },
      (err, _stdout, stderr) => {
        try { fs.unlinkSync(tmpPs1); } catch (_) {}
        if (err) return reject(new Error((stderr || err.message || 'USB print failed').trim()));
        resolve();
      }
    );
  });
}

async function sendRawToWindowsPrinter(printerName, buffer) {
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const tmpBin = path.join(os.tmpdir(), `wukong_raw_${stamp}.bin`);
  fs.writeFileSync(tmpBin, buffer);
  try {
    const runOnWorker = async () => {
      const workerOk = await ensureUsbPrintWorker();
      if (!workerOk || !usbWorkerProc || !usbWorkerProc.stdin || usbWorkerProc.killed) {
        return false;
      }
      await new Promise((resolve, reject) => {
        const jid = String(++usbWorkerSeq);
        const timer = setTimeout(() => {
          usbWorkerPending.delete(jid);
          killUsbPrintWorker();
          reject(new Error('USB worker timeout (10s)'));
        }, 10000);
        usbWorkerPending.set(jid, { resolve, reject, timer });
        const pB64 = Buffer.from(String(printerName), 'utf8').toString('base64');
        const bB64 = Buffer.from(tmpBin, 'utf8').toString('base64');
        usbWorkerProc.stdin.write(`${jid}|${pB64}|${bB64}\n`);
      });
      return true;
    };

    const serialized = usbWorkerQueue.then(runOnWorker, runOnWorker);
    usbWorkerQueue = serialized.catch(() => {});
    try {
      const handled = await serialized;
      if (handled) return;
    } catch (workerErr) {
      if (/Cannot open printer|StartDocPrinter|WritePrinter/i.test(String(workerErr && workerErr.message || ''))) {
        throw workerErr;
      }
      killUsbPrintWorker();
    }
    await sendRawToWindowsPrinterOneShot(printerName, tmpBin);
  } finally {
    try { fs.unlinkSync(tmpBin); } catch (_) {}
  }
}

function sendRawToLanPrinter(ip, port, buffer, timeoutMs = 4500) {
  const connectMs = Math.max(1800, Math.min(5000, Number(timeoutMs) || 4500));
  const CHUNK_SIZE = 1024;
  const CHUNK_DELAY_MS = 12;
  const estStreamMs = Math.ceil((buffer.length / CHUNK_SIZE) * (CHUNK_DELAY_MS + 8));

  const attemptSend = () => new Promise((resolve, reject) => {
    const sock = new net.Socket();
    let settled = false;
    let allDataSent = false;
    let bytesWritten = 0;
    let hardTimer = null;
    const done = (err) => {
      if (settled) return;
      settled = true;
      if (hardTimer) clearTimeout(hardTimer);
      try { sock.removeAllListeners(); } catch (_) {}
      try { sock.destroy(); } catch (_) {}
      if (err) {
        if (bytesWritten > 0 && !allDataSent) err.partialWrite = true;
        reject(err);
      } else {
        resolve();
      }
    };
    hardTimer = setTimeout(() => {
      if (allDataSent) return done(null);
      const e = new Error(`LAN printer offline/timeout at ${ip}:${port}`);
      e.isTimeout = true;
      done(e);
    }, connectMs + estStreamMs + 6000);

    sock.setTimeout(connectMs);
    sock.setNoDelay(true);
    sock.on('timeout', () => {
      if (allDataSent) return done(null);
      const e = new Error(`LAN printer offline/timeout at ${ip}:${port}`);
      e.isTimeout = true;
      done(e);
    });
    sock.on('error', (err) => {
      // Many 80mm LAN printers close/reset TCP right after cutting paper once all bytes arrive -> treat as SUCCESS!
      if (allDataSent) return done(null);
      const e = new Error(`LAN error ${ip}:${port} (${err.message})`);
      e.code = err && err.code;
      done(e);
    });
    sock.on('close', () => {
      if (allDataSent) done(null);
    });

    sock.connect(port, ip, () => {
      sock.setTimeout(Math.max(8000, estStreamMs + 5000));
      let offset = 0;
      const writeNext = () => {
        if (settled) return;
        if (offset >= buffer.length) {
          allDataSent = true;
          setTimeout(() => {
            if (settled) return;
            try { sock.end(); } catch (_) {}
            setTimeout(() => done(null), 120);
          }, 380);
          return;
        }
        const endIdx = Math.min(buffer.length, offset + CHUNK_SIZE);
        const slice = buffer.subarray(offset, endIdx);
        offset = endIdx;
        bytesWritten = offset;
        const canContinue = sock.write(slice, (wErr) => {
          if (wErr && !allDataSent) { done(wErr); return; }
        });
        if (!canContinue) {
          sock.once('drain', () => setTimeout(writeNext, CHUNK_DELAY_MS));
        } else {
          setTimeout(writeNext, CHUNK_DELAY_MS);
        }
      };
      writeNext();
    });
  });

  // Only retry when zero bytes were transmitted (connection error), NEVER retry mid-receipt to avoid half+full duplicates!
  return attemptSend().catch((err) => {
    if (err && err.partialWrite) throw err;
    return new Promise((r) => setTimeout(r, 320)).then(attemptSend);
  });
}

function getLocalNetworkInfo() {
  const ips = [];
  const subnets = new Set();
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const iface of nets[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal && !iface.address.startsWith('169.254.')) {
        ips.push({ adapter: name, address: iface.address, netmask: iface.netmask || '255.255.255.0' });
        const parts = iface.address.split('.');
        if (parts.length === 4) subnets.add(`${parts[0]}.${parts[1]}.${parts[2]}`);
      }
    }
  }
  return { ips, subnets: Array.from(subnets) };
}

function pingHostOnce(ip, timeoutMs = 800) {
  return new Promise((resolve) => {
    const cleanIp = String(ip || '').trim();
    if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(cleanIp)) return resolve(false);
    const args = process.platform === 'win32'
      ? ['-n', '1', '-w', String(Math.max(300, Math.min(2000, timeoutMs))), cleanIp]
      : ['-c', '1', '-W', '1', cleanIp];
    execFile('ping', args, { windowsHide: true, timeout: Math.max(1500, timeoutMs + 700) }, (err, stdout) => {
      if (err) return resolve(false);
      const out = String(stdout || '');
      resolve(/TTL=\d+|ttl=\d+/i.test(out));
    });
  });
}

function getArpTableIps() {
  return new Promise((resolve) => {
    execFile('arp', ['-a'], { windowsHide: true, timeout: 2500 }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      const matches = String(stdout).match(/\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/g) || [];
      resolve(Array.from(new Set(matches)));
    });
  });
}

function getWindowsWifiAndProfileInfo() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve({ wifiSsid: '', netProfile: '', gateway: '' });
    const ps = `$ssid = ''; try { $w = (netsh wlan show interfaces) -join "\`n"; if ($w -match '(?m)^\\s*SSID\\s*:\\s*([^\\r\\n]+)') { $ssid = $Matches[1].Trim() } } catch {}; $prof = ''; try { $cp = Get-NetConnectionProfile -ErrorAction SilentlyContinue | Select-Object -First 1; if ($cp) { $prof = [string]$cp.NetworkCategory } } catch {}; $gw = ''; try { $rt = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1; if ($rt) { $gw = [string]$rt.NextHop } } catch {}; [PSCustomObject]@{ wifiSsid = $ssid; netProfile = $prof; gateway = $gw } | ConvertTo-Json -Compress`;
    execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', ps], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
      if (err || !stdout) return resolve({ wifiSsid: '', netProfile: '', gateway: '' });
      try {
        const j = JSON.parse(stdout.trim());
        return resolve({
          wifiSsid: String(j.wifiSsid || '').trim(),
          netProfile: String(j.netProfile || '').trim(),
          gateway: String(j.gateway || '').trim()
        });
      } catch (_) {}
      resolve({ wifiSsid: '', netProfile: '', gateway: '' });
    });
  });
}

// 1-Click Auto-Fix: Firewall Rules + Private Network + Spooler + Register ONLY Reachable LAN Drivers (NO ghost WuKong_LAN_52!)
async function autoFixWindowsLanAndFirewall(lanIps = []) {
  if (process.platform !== 'win32') {
    throw new Error('មុខងារនេះដំណើរការតែលើ Windows PC ប៉ុណ្ណោះ');
  }
  const uniqueIps = Array.from(new Set(
    (Array.isArray(lanIps) ? lanIps : [])
      .map((x) => { const m = String(x || '').trim().match(IP_REGEX); return m ? m[1] : ''; })
      .filter(Boolean)
  ));

  // Pre-verify reachability so offline/non-existent IPs NEVER become ghost Windows printer drivers!
  const reachableIps = [];
  for (const ip of uniqueIps) {
    const alive = (await probeTcpPort(ip, 9100, 750)) || (await pingHostOnce(ip, 650));
    if (alive) reachableIps.push(ip);
  }

  return await new Promise((resolve, reject) => {
    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const tmpPs1 = path.join(os.tmpdir(), `wukong_autofix_lan_${stamp}.ps1`);
    const tmpLog = path.join(os.tmpdir(), `wukong_autofix_lan_${stamp}.log`);
    const exePath = String(process.execPath || '').replace(/'/g, "''");
    const safeLog = tmpLog.replace(/'/g, "''");
    const ipsPsArr = reachableIps.map((ip) => `'${ip}'`).join(', ');
    const script = `$ErrorActionPreference = 'SilentlyContinue'
$msgs = @()
try {
  Get-NetConnectionProfile | Where-Object { $_.NetworkCategory -eq 'Public' } | ForEach-Object {
    Set-NetConnectionProfile -InterfaceIndex $_.InterfaceIndex -NetworkCategory Private
    $msgs += "PROFILE_PRIVATE:" + $_.Name
  }
} catch { $msgs += "PROFILE_SKIP" }
try {
  $exe = '${exePath}'
  Remove-NetFirewallRule -DisplayName "WuKong POS Print In" -ErrorAction SilentlyContinue | Out-Null
  Remove-NetFirewallRule -DisplayName "WuKong POS Print Out" -ErrorAction SilentlyContinue | Out-Null
  Remove-NetFirewallRule -DisplayName "WuKong POS Port 9100 Out" -ErrorAction SilentlyContinue | Out-Null
  if ($exe -and (Test-Path $exe)) {
    New-NetFirewallRule -DisplayName "WuKong POS Print In" -Direction Inbound -Program $exe -Action Allow -Profile Any -Enabled True | Out-Null
    New-NetFirewallRule -DisplayName "WuKong POS Print Out" -Direction Outbound -Program $exe -Action Allow -Profile Any -Enabled True | Out-Null
    $msgs += "FW_APP_OK"
  }
  New-NetFirewallRule -DisplayName "WuKong POS Port 9100 Out" -Direction Outbound -Protocol TCP -RemotePort 9100 -Action Allow -Profile Any -Enabled True | Out-Null
  $msgs += "FW_9100_OK"
} catch { $msgs += "FW_ERR" }
try {
  $sp = Get-Service -Name Spooler -ErrorAction SilentlyContinue
  if ($sp -and $sp.Status -ne 'Running') { Start-Service -Name Spooler; $msgs += "SPOOLER_STARTED" }
} catch {}
try {
  $regIps = @(${ipsPsArr})
  if ($regIps.Count -gt 0) {
    $drv = ''
    $drvList = Get-PrinterDriver | Select-Object -ExpandProperty Name
    if ($drvList -contains 'Generic / Text Only') { $drv = 'Generic / Text Only' }
    else {
      try { Add-PrinterDriver -Name 'Generic / Text Only' -ErrorAction Stop; $drv = 'Generic / Text Only' }
      catch { $drv = ($drvList | Where-Object { $_ -match '80mm|POS|Xprinter|Generic' } | Select-Object -First 1) }
    }
    if ($drv) {
      foreach ($ip in $regIps) {
        $pName = "IP_$ip"
        $prName = "WuKong_LAN_" + ($ip.Split('.')[-1])
        if (-not (Get-PrinterPort -Name $pName -ErrorAction SilentlyContinue)) {
          Add-PrinterPort -Name $pName -PrinterHostAddress $ip -PortNumber 9100 -ErrorAction SilentlyContinue | Out-Null
        }
        if (-not (Get-Printer -Name $prName -ErrorAction SilentlyContinue)) {
          Add-Printer -Name $prName -DriverName $drv -PortName $pName -ErrorAction SilentlyContinue | Out-Null
          $msgs += "DRV_OK:$prName"
        }
      }
    }
  } else {
    $msgs += "NO_ONLINE_LAN_PRINTER"
  }
} catch {}
try {
  arp -d * | Out-Null
  $msgs += "ARP_FLUSH_OK"
} catch {}
($msgs -join '; ') | Out-File -FilePath '${safeLog}' -Encoding utf8
`;
    fs.writeFileSync(tmpPs1, script, 'utf8');
    const launcher = `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File "${tmpPs1.replace(/"/g, '""')}"'`;
    execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', launcher], { windowsHide: true, timeout: 45000 }, async (err) => {
      let raw = '';
      try { if (fs.existsSync(tmpLog)) raw = fs.readFileSync(tmpLog, 'utf8').trim(); } catch (_) {}
      try { fs.unlinkSync(tmpPs1); } catch (_) {}
      try { fs.unlinkSync(tmpLog); } catch (_) {}
      if (err && !raw) {
        return reject(new Error('អ្នកបានចុចបោះបង់សិទ្ធិ Administrator (UAC) — សូមចុច Yes ដើម្បីអនុញ្ញាតឱ្យដោះ Firewall!'));
      }
      cachedWinPrintersTs = 0;
      cachedWinPrinterDetailsTs = 0;
      const netInfo = getLocalNetworkInfo();
      const extra = await getWindowsWifiAndProfileInfo();
      resolve({ raw: raw || 'OK', registeredIps: reachableIps, network: netInfo, extra });
    });
  });
}

function probeTcpPort(ip, port, timeoutMs = 420) {
  return new Promise((resolve) => {
    const sock = new net.Socket();
    let finished = false;
    const end = (ok) => {
      if (finished) return;
      finished = true;
      try { sock.removeAllListeners(); } catch (_) {}
      if (ok) {
        try { sock.end(); } catch (_) {}
        setTimeout(() => { try { sock.destroy(); } catch (_) {} }, 160);
      } else {
        try { sock.destroy(); } catch (_) {}
      }
      resolve(ok);
    };
    sock.setTimeout(timeoutMs);
    sock.on('timeout', () => end(false));
    sock.on('error', () => end(false));
    sock.connect(port, ip, () => end(true));
  });
}

async function probeTcpPortWithRetry(ip, port, timeoutMs = 1100) {
  const ok1 = await probeTcpPort(ip, port, timeoutMs);
  if (ok1) return true;
  return await probeTcpPort(ip, port, Math.min(900, timeoutMs));
}

async function scanLanPrinters(extraIps = []) {
  const info = getLocalNetworkInfo();
  const ownIps = new Set((info.ips || []).map((x) => x.address));
  const subnets = new Set(info.subnets);
  if (!subnets.size) subnets.add('192.168.1');

  const priorityCandidates = [];
  const subnetCandidates = [];
  const seen = new Set();
  const addTo = (arr, raw) => {
    const m = String(raw || '').trim().match(IP_REGEX);
    if (!m) return;
    const ip = m[1];
    if (ownIps.has(ip) || seen.has(ip)) return;
    seen.add(ip);
    arr.push(ip);
  };

  const [arpIps, winDetails] = await Promise.all([
    getArpTableIps().catch(() => []),
    getWindowsPrinterDetails(false).catch(() => [])
  ]);
  (Array.isArray(extraIps) ? extraIps : []).forEach((ip) => addTo(priorityCandidates, ip));
  winDetails.forEach((d) => { if (d && d.ip) addTo(priorityCandidates, d.ip); });
  arpIps.forEach((ip) => addTo(priorityCandidates, ip));
  ['192.168.1.87', '192.168.1.89', '192.168.1.90', '192.168.1.100', '192.168.1.88', '192.168.1.251', '192.168.0.114', '192.168.0.87', '192.168.123.100'].forEach((ip) => addTo(priorityCandidates, ip));

  for (const prefix of subnets) {
    for (let i = 1; i <= 254; i++) {
      addTo(subnetCandidates, `${prefix}.${i}`);
    }
  }

  const found = [];
  if (priorityCandidates.length) {
    const prioRes = await Promise.all(priorityCandidates.map(async (ip) => (await probeTcpPortWithRetry(ip, 9100, 1200)) ? ip : null));
    prioRes.forEach((ip) => { if (ip && !found.includes(ip)) found.push(ip); });
  }

  const BATCH = 35;
  for (let idx = 0; idx < subnetCandidates.length; idx += BATCH) {
    const slice = subnetCandidates.slice(idx, idx + BATCH);
    const res = await Promise.all(slice.map(async (ip) => (await probeTcpPort(ip, 9100, 850)) ? ip : null));
    res.forEach((ip) => { if (ip && !found.includes(ip)) found.push(ip); });
  }
  return found.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function unlockWindowsMultiSubnets(requestedPrefixes = []) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      return reject(new Error('មុខងារដោះសោវង់ IP ដំណើរការតែលើ Windows PC ប៉ុណ្ណោះ'));
    }
    const cleanPrefixes = [];
    ['192.168.0', '192.168.1', '192.168.123', ...(Array.isArray(requestedPrefixes) ? requestedPrefixes : [])].forEach((raw) => {
      const m = String(raw || '').trim().match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})(?:\.\d{1,3})?$/);
      if (m && !cleanPrefixes.includes(m[1])) cleanPrefixes.push(m[1]);
    });
    if (!cleanPrefixes.length) return reject(new Error('គ្មានវង់ IP ត្រឹមត្រូវទេ'));

    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const tmpPs1 = path.join(os.tmpdir(), `wukong_multisubnet_${stamp}.ps1`);
    const tmpOut = path.join(os.tmpdir(), `wukong_multisubnet_${stamp}.txt`);
    const prefixArrPs = cleanPrefixes.map((p) => `'${p}'`).join(', ');
    const safeOut = tmpOut.replace(/'/g, "''");

    const scriptBody = `
$ErrorActionPreference = 'Stop'
$logFile = '${safeOut}'
try {
  $cfg = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq 'Up' } | Sort-Object { if ($_.InterfaceAlias -match 'Ethernet|LAN') { 0 } else { 1 } } | Select-Object -First 1
  if (-not $cfg) {
    $cfg = Get-NetIPConfiguration | Where-Object { $_.IPv4Address -ne $null -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1
  }
  if (-not $cfg) { throw 'No active network adapter found' }

  $ifIdx = $cfg.InterfaceIndex
  $alias = $cfg.InterfaceAlias
  $primaryIp = ($cfg.IPv4Address | Select-Object -First 1).IPAddress
  $prefixLen = ($cfg.IPv4Address | Select-Object -First 1).PrefixLength
  if (-not $prefixLen) { $prefixLen = 24 }
  $gw = if ($cfg.IPv4DefaultGateway) { $cfg.IPv4DefaultGateway.NextHop } else { $null }
  $dns = @($cfg.DNSServer | Where-Object { $_.AddressFamily -eq 2 } | Select-Object -ExpandProperty ServerAddresses)
  if (-not $dns -or $dns.Count -eq 0) { $dns = @('8.8.8.8', '1.1.1.1') }

  $iface = Get-NetIPInterface -InterfaceIndex $ifIdx -AddressFamily IPv4
  if ($iface.Dhcp -eq 'Enabled') {
    Set-NetIPInterface -InterfaceIndex $ifIdx -AddressFamily IPv4 -Dhcp Disabled | Out-Null
    $existingNow = Get-NetIPAddress -InterfaceIndex $ifIdx -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -eq $primaryIp }
    if (-not $existingNow) {
      if ($gw) {
        New-NetIPAddress -InterfaceIndex $ifIdx -IPAddress $primaryIp -PrefixLength $prefixLen -DefaultGateway $gw -ErrorAction SilentlyContinue | Out-Null
      } else {
        New-NetIPAddress -InterfaceIndex $ifIdx -IPAddress $primaryIp -PrefixLength $prefixLen -ErrorAction SilentlyContinue | Out-Null
      }
    }
    Set-DnsClientServerAddress -InterfaceIndex $ifIdx -ServerAddresses $dns -ErrorAction SilentlyContinue | Out-Null
  }

  $existingIps = @(Get-NetIPAddress -InterfaceIndex $ifIdx -AddressFamily IPv4 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty IPAddress)
  $existingSubnets = @($existingIps | ForEach-Object { ($_.Split('.')[0..2]) -join '.' })
  $added = @()
  $prefixes = @(${prefixArrPs})
  foreach ($pf in $prefixes) {
    if ($existingSubnets -contains $pf) { continue }
    $cand = "$pf.200"
    if ($existingIps -contains $cand) { $cand = "$pf.205" }
    New-NetIPAddress -InterfaceIndex $ifIdx -IPAddress $cand -PrefixLength 24 -SkipAsSource $true -ErrorAction SilentlyContinue | Out-Null
    $added += $cand
  }
  "OK|$alias|$primaryIp|" + ($added -join ',') | Set-Content -Path $logFile -Encoding UTF8
} catch {
  "ERR|" + $_.Exception.Message | Set-Content -Path $logFile -Encoding UTF8
}
`;
    fs.writeFileSync(tmpPs1, scriptBody, 'utf8');
    const safePs1 = tmpPs1.replace(/'/g, "''");
    execFile(
      'powershell.exe',
      ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', `Start-Process powershell.exe -ArgumentList '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "${safePs1}"' -Verb RunAs -Wait`],
      { windowsHide: true, timeout: 45000 },
      (err) => {
        let outTxt = '';
        try { if (fs.existsSync(tmpOut)) outTxt = fs.readFileSync(tmpOut, 'utf8').trim(); } catch (_) {}
        try { fs.unlinkSync(tmpPs1); } catch (_) {}
        try { fs.unlinkSync(tmpOut); } catch (_) {}
        if (err && !outTxt) {
          return reject(new Error('អ្នកបានបោះបង់ផ្ទាំងអនុញ្ញាត Administrator (UAC) ឬមិនអាចកែបណ្តាញបានទេ'));
        }
        if (outTxt.startsWith('ERR|')) {
          return reject(new Error(outTxt.slice(4)));
        }
        resolve({ raw: outTxt, network: getLocalNetworkInfo() });
      }
    );
  });
}

function buildReceiptHtml(snippet, fontPx) {
  const fPx = Math.max(12, Math.min(20, Number(fontPx) || 15));
  const clean = String(snippet || '').replace(GOOGLE_FONT_RE, '');
  if (/<html/i.test(clean)) return clean;
  return `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><style>
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body {
      margin: 0; padding: 0; width: 288px; overflow-x: hidden; overflow-y: auto; scrollbar-width: none;
      background: #ffffff !important; color: #000000 !important;
      font-family: 'Kantumruy Pro', 'Khmer OS Battambang', 'Khmer OS Siemreap', 'Leelawadee UI', 'Segoe UI', sans-serif !important;
      font-size: ${fPx}px; font-weight: 800; line-height: 1.45;
    }
    html::-webkit-scrollbar, body::-webkit-scrollbar { display: none; width: 0; height: 0; }
    .sheet { width: 288px; padding: 6px 6px 10px 6px; background: #ffffff; color: #000000; }
    .sheet > div { max-width: 100% !important; }
    .print-dark-banner, .print-dark-banner * { background: #000000 !important; color: #ffffff !important; }
    img { max-width: 100%; height: auto; }
    table { width: 100%; border-collapse: collapse; }
  </style></head><body><div class="sheet">${clean}</div></body></html>`;
}

function bgraToEscRasterStrips(bgra, srcW, srcH, targetW, enableBeep, isVoid) {
  const safeH = Math.min(srcH, Math.floor(bgra.length / (srcW * 4)));
  if (safeH <= 0) return null;

  const alignedW = Math.floor(targetW / 8) * 8;
  const widthBytes = alignedW / 8;
  const dstH = Math.max(1, Math.round((safeH * alignedW) / srcW));
  const rowBytes = new Uint8Array(dstH * widthBytes);
  const rowHasInk = new Uint8Array(dstH);
  let firstDarkY = -1;
  let lastDarkY = -1;
  let darkCount = 0;

  for (let y = 0; y < dstH; y++) {
    const sy = Math.min(safeH - 1, Math.floor((y * safeH) / dstH));
    let anyInk = 0;
    for (let bx = 0; bx < widthBytes; bx++) {
      let byteVal = 0;
      const baseX = bx * 8;
      for (let bit = 0; bit < 8; bit++) {
        const x = baseX + bit;
        const sx = Math.min(srcW - 1, Math.floor((x * srcW) / alignedW));
        const idx = (sy * srcW + sx) * 4;
        const lum = (bgra[idx + 2] * 299 + bgra[idx + 1] * 587 + bgra[idx] * 114) / 1000;
        if (lum < 195) {
          byteVal |= (1 << (7 - bit));
          anyInk = 1;
          darkCount++;
        }
      }
      rowBytes[y * widthBytes + bx] = byteVal;
    }
    if (anyInk) {
      rowHasInk[y] = 1;
      if (firstDarkY < 0) firstDarkY = y;
      lastDarkY = y;
    }
  }
  if (lastDarkY < 0 || darkCount < 15) return null;

  const startY = Math.max(0, firstDarkY - 6);
  const endY = Math.min(dstH - 1, lastDarkY + 24);
  const chunks = [];

  chunks.push(Buffer.from([0x1B, 0x40]));
  if (enableBeep) {
    chunks.push(Buffer.from([0x1B, 0x42, isVoid ? 0x05 : 0x03, 0x02]));
  }
  chunks.push(Buffer.from([0x1B, 0x61, 0x01]));

  const MAX_STRIP_ROWS = 48;
  const xL = widthBytes & 0xFF;
  const xH = (widthBytes >> 8) & 0xFF;

  let y = startY;
  while (y <= endY) {
    if (!rowHasInk[y]) {
      let blankRun = 0;
      while (y + blankRun <= endY && !rowHasInk[y + blankRun]) blankRun++;
      if (blankRun >= 6) {
        let rem = blankRun;
        while (rem > 0) {
          const step = Math.min(240, rem);
          chunks.push(Buffer.from([0x1B, 0x4A, step]));
          rem -= step;
        }
        y += blankRun;
        continue;
      }
    }

    let stripH = 0;
    while (y + stripH <= endY && stripH < MAX_STRIP_ROWS) {
      if (stripH > 0 && !rowHasInk[y + stripH]) {
        let gap = 0;
        while (y + stripH + gap <= endY && !rowHasInk[y + stripH + gap] && gap < 8) gap++;
        if (gap >= 8) break;
      }
      stripH++;
    }
    if (stripH <= 0) { y++; continue; }

    const stripBuf = Buffer.alloc(8 + stripH * widthBytes);
    stripBuf[0] = 0x1D;
    stripBuf[1] = 0x76;
    stripBuf[2] = 0x30;
    stripBuf[3] = 0x00;
    stripBuf[4] = xL;
    stripBuf[5] = xH;
    stripBuf[6] = stripH & 0xFF;
    stripBuf[7] = (stripH >> 8) & 0xFF;
    const srcOffset = y * widthBytes;
    stripBuf.set(rowBytes.subarray(srcOffset, srcOffset + stripH * widthBytes), 8);
    chunks.push(stripBuf);
    y += stripH;
  }

  chunks.push(Buffer.from([0x1B, 0x64, 0x06, 0x1D, 0x56, 0x42, 0x03]));
  return Buffer.concat(chunks);
}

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
      const lum = (bgra[idx + 2] * 299 + bgra[idx + 1] * 587 + bgra[idx] * 114) / 1000;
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

  chunks.push(Buffer.from([0x1B, 0x40]));
  if (enableBeep) {
    chunks.push(Buffer.from([0x1B, 0x42, isVoid ? 0x05 : 0x03, 0x02]));
  }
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
    bandBuf[pos] = 0x0A;
    chunks.push(bandBuf);
  }

  chunks.push(Buffer.from([0x1B, 0x32, 0x1B, 0x64, 0x05, 0x1D, 0x56, 0x42, 0x03]));
  return Buffer.concat(chunks);
}

let reusableOffscreenWin = null;
let offscreenUseCount = 0;
function destroyReusableOffscreenWin() {
  try { if (reusableOffscreenWin && !reusableOffscreenWin.isDestroyed()) reusableOffscreenWin.destroy(); } catch (_) {}
  reusableOffscreenWin = null;
  offscreenUseCount = 0;
}
function getReusableOffscreenWin() {
  if (reusableOffscreenWin && !reusableOffscreenWin.isDestroyed() && offscreenUseCount < 12) {
    offscreenUseCount++;
    return reusableOffscreenWin;
  }
  destroyReusableOffscreenWin();
  reusableOffscreenWin = new BrowserWindow({
    show: false,
    width: 576,
    height: 1200,
    useContentSize: true,
    enableLargerThanScreen: true,
    backgroundColor: '#ffffff',
    paintWhenInitiallyHidden: true,
    webPreferences: {
      offscreen: true,
      backgroundThrottling: false,
      contextIsolation: true
    }
  });
  try { reusableOffscreenWin.webContents.on('paint', () => {}); } catch (_) {}
  reusableOffscreenWin.on('closed', () => { reusableOffscreenWin = null; offscreenUseCount = 0; });
  offscreenUseCount = 1;
  return reusableOffscreenWin;
}

async function captureWindowToEscPos(tmpHtml, enableBeep, isVoid, useOffscreen, printMode = 'raster') {
  const isReuse = Boolean(useOffscreen);
  const win = isReuse ? getReusableOffscreenWin() : new BrowserWindow({
    show: false,
    width: 576,
    height: 1200,
    useContentSize: true,
    enableLargerThanScreen: true,
    backgroundColor: '#ffffff',
    paintWhenInitiallyHidden: true,
    webPreferences: {
      offscreen: false,
      backgroundThrottling: false,
      contextIsolation: true
    }
  });

  let timedOut = false;
  const isAlive = () => Boolean(!timedOut && win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed());

  const runCapture = async () => {
    if (!isAlive()) return null;
    await Promise.race([
      win.loadFile(tmpHtml).catch(() => {}),
      new Promise((resolve) => {
        const onDom = () => { clearTimeout(t); setTimeout(resolve, 140); };
        const t = setTimeout(() => {
          try { if (win && !win.isDestroyed()) win.webContents.removeListener('dom-ready', onDom); } catch (_) {}
          try { if (win && !win.isDestroyed()) win.webContents.stop(); } catch (_) {}
          resolve();
        }, 1800);
        try { win.webContents.once('dom-ready', onDom); } catch (_) { clearTimeout(t); resolve(); }
      })
    ]);
    if (!isAlive()) return null;
    win.webContents.setZoomFactor(2.0);
    await Promise.race([
      win.webContents.executeJavaScript(`(async () => {
        try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (_) {}
        const imgs = Array.from(document.querySelectorAll('img')).filter(im => Boolean(im.src));
        await Promise.all(imgs.map(im => im.complete ? (im.decode ? im.decode().catch(() => {}) : Promise.resolve()) : new Promise(r => { im.onload = r; im.onerror = r; })));
        return true;
      })()`).catch(() => {}),
      new Promise((r) => setTimeout(r, 1500))
    ]);
    await new Promise((r) => setTimeout(r, 50));
    if (!isAlive()) return null;

    const cssHeight = await win.webContents.executeJavaScript(
      '(() => { const sh = document.querySelector(".sheet"); const h = sh ? Math.max(sh.scrollHeight, Math.ceil(sh.getBoundingClientRect().height)) : ((document.body && document.body.scrollHeight) || 240); return Math.max(100, Math.ceil(h)); })()'
    );
    if (!isAlive()) return null;
    const targetH = Math.min(4800, Math.max(200, Math.ceil(cssHeight * 2) + 32));
    win.setContentSize(576, targetH);
    if (useOffscreen && typeof win.webContents.invalidate === 'function') {
      win.webContents.invalidate();
    }
    await new Promise((r) => setTimeout(r, 100));
    if (!isAlive()) return null;

    const actualSize = win.getContentSize();
    const actualH = (Array.isArray(actualSize) && actualSize[1]) ? actualSize[1] : targetH;
    let size;
    let bgra;

    if (actualH >= targetH - 4) {
      const rawImg = await win.webContents.capturePage();
      if (!isAlive()) return null;
      const normImg = rawImg.resize({ width: 576 });
      size = normImg.getSize();
      bgra = normImg.toBitmap({ scaleFactor: 1.0 });
    } else {
      const totalCssH = Math.ceil(targetH / 2);
      const viewCssH = Math.max(120, Math.floor(actualH / 2));
      const sliceBufs = [];
      let totalOutH = 0;
      let yCss = 0;
      while (yCss < totalCssH) {
        if (!isAlive()) return null;
        await win.webContents.executeJavaScript(`window.scrollTo(0, ${yCss}); true;`).catch(() => {});
        if (!isAlive()) return null;
        if (useOffscreen && typeof win.webContents.invalidate === 'function') win.webContents.invalidate();
        await new Promise((r) => setTimeout(r, 70));
        if (!isAlive()) return null;
        const realScrollY = await win.webContents.executeJavaScript('Math.round(window.scrollY || 0)').catch(() => yCss);
        if (!isAlive()) return null;
        const sImg = (await win.webContents.capturePage()).resize({ width: 576 });
        const sSz = sImg.getSize();
        const sBgra = sImg.toBitmap({ scaleFactor: 1.0 });
        const skipPx = Math.max(0, Math.round((yCss - realScrollY) * 2));
        const needPx = Math.min(sSz.height - skipPx, Math.round((totalCssH - yCss) * 2));
        if (needPx > 0) {
          const startByte = skipPx * 576 * 4;
          const endByte = Math.min(sBgra.length, (skipPx + needPx) * 576 * 4);
          if (endByte > startByte) {
            sliceBufs.push(sBgra.subarray(startByte, endByte));
            totalOutH += Math.floor((endByte - startByte) / (576 * 4));
          }
        }
        yCss += viewCssH;
      }
      bgra = Buffer.concat(sliceBufs);
      size = { width: 576, height: totalOutH };
    }
    return (printMode === 'escstar')
      ? bgraToEscStar24(bgra, size.width, size.height, 576, enableBeep, isVoid)
      : bgraToEscRasterStrips(bgra, size.width, size.height, 576, enableBeep, isVoid);
  };

  let capTimer = null;
  let failed = false;
  const capturePromise = runCapture();
  capturePromise.catch(() => {});
  try {
    return await Promise.race([
      capturePromise,
      new Promise((_, reject) => {
        capTimer = setTimeout(() => {
          timedOut = true;
          reject(new Error('Receipt render timeout (7s)'));
        }, 7000);
      })
    ]);
  } catch (err) {
    failed = true;
    throw err;
  } finally {
    if (capTimer) clearTimeout(capTimer);
    if (!isReuse || failed) {
      try { if (!win.isDestroyed()) win.destroy(); } catch (_) {}
      if (isReuse && win === reusableOffscreenWin) reusableOffscreenWin = null;
    }
  }
}

async function renderHtmlToEscPos(htmlContent, plainText, enableBeep, fontPx, isVoid, printMode = 'raster') {
  const htmlDoc = buildReceiptHtml(
    htmlContent && String(htmlContent).trim()
      ? htmlContent
      : `<pre style="white-space:pre-wrap;font-size:${Number(fontPx) || 15}px;font-weight:800;margin:0;">${String(plainText || 'WuKong POS Receipt').replace(/</g, '&lt;')}</pre>`,
    fontPx
  );
  const tmpHtml = path.join(os.tmpdir(), `wukong_receipt_${Date.now()}_${Math.random().toString(36).slice(2)}.html`);
  fs.writeFileSync(tmpHtml, htmlDoc, 'utf8');

  try {
    let escBuf = null;
    try {
      escBuf = await captureWindowToEscPos(tmpHtml, enableBeep, isVoid, true, printMode);
    } catch (_) {
      escBuf = null;
    }
    if (!escBuf) escBuf = await captureWindowToEscPos(tmpHtml, enableBeep, isVoid, false, printMode);
    if (!escBuf) throw new Error('Rendered receipt image is blank');
    return escBuf;
  } finally {
    try { fs.unlinkSync(tmpHtml); } catch (_) {}
  }
}

async function sendToSingleTarget(target, escBuf, timeoutMs = 2400, isCashierDoc = false) {
  const m = target.match(IP_REGEX);
  if (m) {
    const ip = m[1];
    const port = m[2] ? parseInt(m[2], 10) : 9100;
    try {
      await sendRawToLanPrinter(ip, port, escBuf, timeoutMs);
      await new Promise((r) => setTimeout(r, 380));
      return `LAN ${ip}:${port}`;
    } catch (lanErr) {
      if (lanErr && lanErr.partialWrite) {
        throw new Error(`ដាច់ខ្សែ LAN កណ្ដាលទីពេលកំពុងព្រីន (${ip}:${port} • ${lanErr.message}) — សូមពិនិត្យក្រដាសមុនព្រីនឡើងវិញ!`);
      }
      const winMapped = await findWindowsPrinterByIp(ip).catch(() => '');
      if (winMapped) {
        try {
          await sendRawToWindowsPrinter(winMapped, escBuf);
          return `WinSpool '${winMapped}' (${ip})`;
        } catch (_) {}
      }
      const pingOk = await pingHostOnce(ip, 700).catch(() => false);
      if (pingOk) {
        throw new Error(`Ping ${ip} ឆ្លើយ តែ Port ${port} ជាប់សោ — សូមបិទ-បើកម៉ាស៊ីនព្រីន ៥ វិនាទី ឬបិទ System ចាស់!`);
      }
      throw new Error(`ភ្ជាប់ ${ip}:${port} មិនបាន (${lanErr && lanErr.message ? lanErr.message : 'Offline'}) — ពិនិត្យភ្លើង/ខ្សែ LAN!`);
    }
  } else {
    const resolved = await resolveWindowsPrinterName(target, isCashierDoc);
    await sendRawToWindowsPrinter(resolved, escBuf);
    return `USB '${resolved}'`;
  }
}

function enqueueForTarget(target, fn) {
  const key = String(target || 'default').trim().toLowerCase();
  const prev = printerTargetQueues.get(key) || Promise.resolve();
  const wrapped = () => withHardTimeout(Promise.resolve().then(fn), 22000, `Printer queue timeout (${target})`);
  const next = prev.then(wrapped, wrapped);
  printerTargetQueues.set(key, next.catch(() => {}));
  return next;
}

function collectPrintTargets(payload, cfg) {
  const rawPrinter = String((payload && payload.printer) || '').trim();
  const station = String((payload && (payload.station || payload.printerStation)) || '').trim().toUpperCase();
  const jobType = String((payload && payload.type) || '').trim().toUpperCase();
  const isSingleTest = Boolean(payload && payload.singleTest);
  const isCashierDoc = Boolean(
    (payload && payload.lockCashierOnly) ||
    /^(CASHIER_RECEIPT|CHECK_BILL|SHIFT_REPORT)$/.test(jobType) ||
    station === 'CASHIER'
  );

  const targets = [];
  rawPrinter.split(/[,;]+/).forEach((part) => {
    const t = part.trim();
    if (t && !targets.some((x) => x.toLowerCase() === t.toLowerCase())) {
      targets.push(t);
    }
  });

  if (isCashierDoc) {
    return targets.length ? [targets[0]] : targets;
  }

  const primaryIsLan = targets.some((t) => IP_REGEX.test(t));
  if (!isSingleTest && cfg && Array.isArray(cfg.printersList)) {
    cfg.printersList.forEach((p) => {
      if (!p || p.enabled === false || !p.target) return;
      const st = String(p.station || '').toUpperCase();
      if (st === 'ALL' || (station && st === station)) {
        // Hard guard: NEVER duplicate a LAN kitchen ticket (e.g. HOTPOT) onto a USB Cashier printer via printersList!
        const isUsbCashierCandidate = !IP_REGEX.test(p.target) && /80mm|pos-80|pos80|cashier|xprinter|xp-80/i.test(p.target);
        if (primaryIsLan && isUsbCashierCandidate) return;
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
  const isVoid = Boolean(payload && payload.isVoid);
  const fontPx = (payload && payload.fontPx) || (cfg && cfg.receiptFontPx) || 15;
  const printMode = (payload && payload.printMode) || (cfg && cfg.printMode) || 'raster';
  const timeoutMs = Number(payload && payload.timeoutMs) || 4500;
  const isCashierDoc = Boolean(
    (payload && payload.lockCashierOnly) ||
    /^(CASHIER_RECEIPT|CHECK_BILL|SHIFT_REPORT)$/i.test(String((payload && payload.type) || '')) ||
    String((payload && (payload.station || payload.printerStation)) || '').trim().toUpperCase() === 'CASHIER'
  );
  const enableBeep = (payload && payload.beep !== undefined)
    ? Boolean(payload.beep)
    : (isCashierDoc ? false : Boolean(cfg.beepEnabled));
  const targets = collectPrintTargets(payload, cfg);
  if (!targets.length) throw new Error('គ្មានឈ្មោះម៉ាស៊ីនព្រីន ឬ IP ទេ');

  inFlightPrintCount++;
  try {
    const startMs = Date.now();
    const stationLog = String((payload && (payload.station || payload.type)) || 'PRINT');
    const renderTask = () => withHardTimeout(
      renderHtmlToEscPos(html, text, enableBeep, fontPx, isVoid, printMode),
      12000,
      'Receipt render queue timeout (12s)'
    );
    const escBufPromise = renderQueue.then(renderTask, renderTask);
    renderQueue = escBufPromise.catch(() => {});
    let escBuf;
    try {
      escBuf = await escBufPromise;
    } catch (renderErr) {
      destroyReusableOffscreenWin();
      pushPrintLog({ station: stationLog, targets: targets.join(', '), ok: false, ms: Date.now() - startMs, error: renderErr.message });
      throw renderErr;
    }

    const okList = [];
    const errList = [];
    await Promise.all(targets.map((target) =>
      enqueueForTarget(target, () => sendToSingleTarget(target, escBuf, timeoutMs, isCashierDoc))
        .then((resLabel) => okList.push(resLabel))
        .catch((e) => errList.push(`${target}: ${e.message}`))
    ));

    const elapsedMs = Date.now() - startMs;
    if (!okList.length && errList.length) {
      const errText = errList.join(' | ');
      pushPrintLog({ station: stationLog, targets: targets.join(', '), ok: false, ms: elapsedMs, error: errText });
      throw new Error(errText);
    }
    const warnStr = errList.length ? errList.join('; ') : '';
    const suffix = warnStr ? ` (Warning: ${warnStr})` : '';
    const infoStr = `${okList.join(' + ')} [Beep=${enableBeep ? 'ON' : 'OFF'}]${suffix}`;
    pushPrintLog({ station: stationLog, targets: targets.join(', '), ok: !warnStr, ms: elapsedMs, info: infoStr, error: warnStr });
    return {
      info: infoStr,
      warning: warnStr
    };
  } finally {
    inFlightPrintCount = Math.max(0, inFlightPrintCount - 1);
  }
}

// ============================================================================
// 4. BUILT-IN UI PAGES & INJECTED POS SETTINGS SHORTCUT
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
    <input id="url" placeholder="https://sings6912-debug.github.io/restaurant-pos-menu/pos_2in1_wukong.html" />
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
    .wrap{max-width:780px;margin:0 auto;background:#241e1b;border:1px solid #3c322d;border-radius:16px;padding:20px;}
    h1{margin:0 0 6px;font-size:20px;color:#fbbf24;} p{margin:0 0 12px;color:#cbbba8;font-size:13px;}
    .grid{display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:8px;margin-bottom:12px;}
    @media(max-width:640px){.grid{grid-template-columns:1fr;}}
    input,select{padding:9px 11px;border-radius:10px;border:1px solid #4a3d36;background:#14100e;color:#fff;font-size:13px;}
    button,.btn-lbl{padding:8px 12px;border-radius:10px;border:0;font-weight:700;cursor:pointer;font-size:12px;display:inline-flex;align-items:center;gap:4px;}
    .btn-add{background:#10b981;color:#052e16;} .btn-scan{background:#0284c7;color:#fff;}
    .btn-edit{background:#38bdf8;color:#082f49;} .btn-cancel{background:#4b5563;color:#fff;}
    .btn-test{background:#f59e0b;color:#1c1917;} .btn-del{background:#ef4444;color:#fff;} .btn-tog{background:#3b312c;color:#fde68a;}
    .btn-bk{background:#2d2520;color:#fbbf24;border:1px solid #6b532e;}
    .btn-rs{background:#152c24;color:#6ee7b7;border:1px solid #1f5f47;}
    .card{display:flex;align-items:center;justify-content:space-between;background:#1c1715;border:1px solid #362d28;padding:10px 12px;border-radius:10px;margin-bottom:8px;gap:8px;flex-wrap:wrap;}
    .card.off{opacity:0.55;} .card.editing{border-color:#38bdf8;background:#16222a;}
    .badge{font-size:11px;padding:2px 8px;border-radius:999px;background:#2e2622;color:#fbbf24;font-family:monospace;}
    .badge-st{background:#064e3b;color:#6ee7b7;font-family:inherit;}
    .bar{display:flex;align-items:center;justify-content:space-between;background:#1c1715;border:1px solid #443832;padding:10px 12px;border-radius:10px;margin-bottom:10px;font-size:13px;gap:8px;flex-wrap:wrap;}
    .edit-banner{display:none;background:#0c4a6e;color:#e0f2fe;padding:8px 12px;border-radius:10px;margin-bottom:10px;font-size:12px;font-weight:700;justify-content:space-between;align-items:center;}
    #log{margin-top:12px;padding:10px;border-radius:10px;background:#120f0d;color:#a7f3d0;font-size:12px;}
  </style></head><body><div class="wrap">
    <h1>🖨️ គ្រប់គ្រងម៉ាស៊ីនព្រីន (➕ ថែម / ✏️ កែ / 🗑️ លុប / 💾 Backup)</h1>
    <p>កែឈ្មោះ ឬ IP ម៉ាស៊ីនព្រីន, បើក/បិទសំឡេងប៊ីប, ស្កេន LAN, និង Backup / Restore ការកំណត់ម៉ាស៊ីនព្រីនទុកប្រើពេលដូរកុំព្យូទ័រ</p>
    <div class="bar">
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
        <select id="fontSizeSel" onchange="changeFont()" style="padding:6px 8px;font-size:12px;"><option value="13">អក្សរបុង៖ ធម្មតា</option><option value="15" selected>អក្សរបុង៖ ធំ (ណែនាំ)</option><option value="17">អក្សរបុង៖ ធំពិសេស</option></select>
        <select id="printModeSel" onchange="changePrintMode()" style="padding:6px 8px;font-size:12px;"><option value="raster" selected>⚡ ព្រីន Raster (លឿន • អត់បែកអក្សរ)</option><option value="escstar">🖨️ ព្រីន ESC* 24-dot (ចាស់)</option></select>
        <label style="cursor:pointer;"><input type="checkbox" id="beepToggle" checked onchange="toggleBeep()"> 🔊 ប៊ីប (ON)</label>
      </div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
        <button class="btn-add" onclick="autoFixLan()" title="ដោះ Firewall + ប្តូរ Private + លាង ARP">🔧 ជួសជុល LAN</button>
        <button class="btn-del" onclick="resetQueue()" title="សម្អាតជួរព្រីនបើគាំង">🧹 Reset ព្រីន</button>
        <button class="btn-scan" onclick="scanLan()">🔍 ស្កេន LAN</button>
        <button class="btn-bk" onclick="backupCfg()">⬇️ Backup (.json)</button>
        <label class="btn-lbl btn-rs">⬆️ Restore (.json)<input type="file" accept=".json" style="display:none;" onchange="restoreCfg(event)" /></label>
      </div>
    </div>
    <div class="bar" style="border-color:#0369a1;background:#0e1b24;">
      <div style="font-size:12px;">
        <div style="color:#7dd3fc;font-weight:800;">🌐 វង់ IP ដែលកុំព្យូទ័រស្គាល់៖ <span id="netSubnetsLbl" style="color:#fde68a;">កំពុងពិនិត្យ...</span></div>
        <div style="font-size:11px;color:#94a3b8;margin-top:2px;">បើម៉ាស៊ីនព្រីន LAN មាន IP ខុសវង់ (ឧ. 192.168.0.114 ឬ 192.168.123.100) ចុចដោះសោវង់ IP ១ ចុច!</div>
      </div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
        <input id="inpUnlockIp" placeholder="វាយ IP ពី Self-Test (បើខុសវង់)" style="width:185px;padding:6px 9px;font-size:12px;" />
        <button class="btn-edit" onclick="unlockSubnets()">🔓 ដោះសោវង់ IP</button>
      </div>
    </div>
    <div id="editBanner" class="edit-banner">
      <span id="editBannerText">✏️ កំពុងកែម៉ាស៊ីនព្រីន...</span>
      <button class="btn-cancel" onclick="cancelEdit()">✕ បោះបង់ការកែ</button>
    </div>
    <div class="grid">
      <input id="inpLabel" placeholder="ឈ្មោះផ្នែក (ឧ. មីហឹរ / Hot Pot)" />
      <input id="inpTarget" placeholder="IP LAN (ឧ. 192.168.1.90) ឬ ឈ្មោះ USB" />
      <select id="inpStation">
        <option value="">-- ទុកក្នុងបញ្ជី --</option>
        <option value="CASHIER">ព្រីនរួម: 1. Cashier</option>
        <option value="DRINKS">ព្រីនរួម: 2. Drinks</option>
        <option value="NOODLES">ព្រីនរួម: 3. Noodles</option>
        <option value="SNACKS">ព្រីនរួម: 4. Snacks</option>
        <option value="HOTPOT">ព្រីនរួម: 5. Hot Pot</option>
        <option value="ALL">ព្រីនចម្លងផ្ទះបាយគ្រប់ផ្នែក (ALL • ចាក់សោមិនចូលបុងគិតលុយ)</option>
      </select>
      <button id="btnSavePrinter" class="btn-add" onclick="savePrinter()">➕ ថែមម៉ាស៊ីន</button>
    </div>
    <div id="list"></div>
    <div id="log">រួចរាល់ (Ready)</div>
    <div style="margin-top:12px;background:#14100e;border:1px solid #362d28;border-radius:10px;padding:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <b style="font-size:12px;color:#fbbf24;">📜 ប្រវត្តិព្រីនចុងក្រោយ (Live Diagnostic Log)</b>
        <button class="btn-bk" style="padding:4px 8px;font-size:11px;" onclick="loadPrintLogs()">🔄 ផ្ទុកឡើងវិញ</button>
      </div>
      <div id="printLogBox" style="font-size:11px;font-family:monospace;color:#cbd5e1;max-height:170px;overflow-y:auto;">កំពុងផ្ទុក...</div>
    </div>
  </div><script>
    let winP=[], listP=[], editingId=null;
    function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
    function openWebIp(ip){ window.open('http://' + String(ip||'').split(':')[0], '_blank'); }
    async function loadData(){
      try{
      const [pr,cfg,net]=await Promise.all([
        fetch('/printers').then(r=>r.json()),
        fetch('/config').then(r=>r.json()),
        fetch('/network-info').then(r=>r.json()).catch(()=>({subnets:[],ips:[]}))
      ]);
      const snEl=document.getElementById('netSubnetsLbl');
      if(snEl) snEl.textContent=(net&&net.subnets&&net.subnets.length)?net.subnets.map(s=>s+'.x').join(' , '):'192.168.1.x';
      listP=pr.items||[];
      const savedTargets=listP.map(x=>x.target.toLowerCase());
      winP=(pr.printers||[]).filter(p=>!savedTargets.includes(p.toLowerCase()));
      document.getElementById('beepToggle').checked=cfg.beepEnabled!==false;
      document.getElementById('fontSizeSel').value=String(cfg.receiptFontPx||15);
      const pmEl=document.getElementById('printModeSel'); if(pmEl) pmEl.value=cfg.printMode||'raster';
      render();
      loadPrintLogs();
      }catch(err){document.getElementById('log').textContent='⚠️ Error loading data: '+(err&&err.message||err);}
    }
    async function loadPrintLogs(){
      try{
        const d=await fetch('/print-log').then(r=>r.json());
        const box=document.getElementById('printLogBox');
        if(!box) return;
        const rows=d.logs||[];
        if(!rows.length){box.innerHTML='<div style="color:#64748b;">មិនទាន់មានប្រវត្តិព្រីនទេ (USB Worker: '+(d.workerReady?'🟢 Ready':'🟡 Standby')+')</div>';return;}
        box.innerHTML=rows.map(x=>'<div style="padding:3px 0;border-bottom:1px solid #26201c;color:'+(x.ok?'#86efac':'#fca5a5')+';">['+esc(x.time)+'] '+(x.ok?'✅':'❌')+' '+esc(x.station)+' -> '+esc(x.targets)+' ('+esc(x.ms)+'ms) '+esc(x.error||x.info||'')+'</div>').join('');
      }catch(_){}
    }
    async function resetQueue(){
      await fetch('/print-queue/reset',{method:'POST'});
      document.getElementById('log').textContent='🧹 បានសម្អាតជួរព្រីន & ចាប់ផ្ដើម USB Worker ឡើងវិញរួចរាល់!';
      loadPrintLogs();
    }
    async function autoFixLan(){
      document.getElementById('log').textContent='🔧 កំពុងដោះ Firewall + ប្តូរ Private + លាង ARP... សូមចុច Yes!';
      try{
        const ips=listP.map(x=>x.target).filter(t=>isIpStr(t));
        const d=await fetch('/network/autofix-lan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ips})}).then(r=>r.json());
        if(d&&d.ok){
          document.getElementById('log').textContent='✅ បានជួសជុល Firewall & LAN រួចរាល់! កំពុងស្កេនម៉ាស៊ីនឡើងវិញ...';
          await scanLan();
        }else{
          document.getElementById('log').textContent='⚠️ មិនអាចជួសជុលបានទេ: '+(d&&d.error||'Failed');
        }
      }catch(e){document.getElementById('log').textContent='⚠️ Error: '+(e&&e.message||'Failed');}
    }
    function isIpStr(s){
      const host=String(s||'').trim().split(':')[0];
      const parts=host.split('.');
      return parts.length===4 && parts.every(x=>x.length>0 && x.length<=3 && Number(x)>=0 && Number(x)<=255 && String(Number(x))===x);
    }
    function render(){
      let h='';
      winP.forEach(p=>{if(/80mm|pos|antech|xprinter/i.test(p)){h+='<div class="card"><div><b>'+esc(p)+'</b> <span class="badge">USB Windows</span></div><div><button class="btn-test" data-act="test" data-val="'+esc(p)+'">🔊 តេស្ត + ប៊ីប</button></div></div>';}});
      listP.forEach(p=>{
        const isEd = editingId && editingId === p.id;
        h+='<div class="card '+(p.enabled===false?'off ':'')+(isEd?'editing':'')+'"><div><b>'+esc(p.label||p.target)+'</b> <span class="badge">'+esc(p.target)+'</span> '+(p.station?'<span class="badge badge-st">ភ្ជាប់: '+esc(p.station)+'</span>':'')+'</div><div style="display:flex;gap:6px;flex-wrap:wrap;">'+(isIpStr(p.target)?'<button class="btn-bk" title="បើកទំព័រដូរ IP របស់ម៉ាស៊ីនព្រីន" data-act="ip" data-val="'+esc(p.target)+'">🌐 IP</button>':'')+'<button class="btn-edit" data-act="edit" data-val="'+esc(p.id)+'">✏️ កែ</button><button class="btn-tog" data-act="tog" data-val="'+esc(p.id)+'">'+(p.enabled===false?'▶️ បើកវិញ':'⏸️ បិទសិន')+'</button><button class="btn-test" data-act="test" data-val="'+esc(p.target)+'">🔊 តេស្ត</button><button class="btn-del" data-act="del" data-val="'+esc(p.target)+'">🗑️ លុប</button></div></div>';
      });
      const listEl=document.getElementById('list');
      listEl.innerHTML=h||'<div style="font-size:13px;color:#aaa;">គ្មានម៉ាស៊ីនព្រីនទេ — ចុច ➕ ថែមម៉ាស៊ីន ឬ 🔍 ស្កេន LAN</div>';
      listEl.querySelectorAll('button[data-act]').forEach(btn=>{
        btn.onclick=()=>{
          const act=btn.getAttribute('data-act');
          const val=btn.getAttribute('data-val')||'';
          if(act==='ip') openWebIp(val);
          else if(act==='edit') startEdit(val);
          else if(act==='tog') toggleP(val);
          else if(act==='test') testP(val);
          else if(act==='del') delP(val);
        };
      });
    }
    function startEdit(id){
      const p=listP.find(x=>x.id===id);
      if(!p)return;
      editingId=p.id;
      document.getElementById('inpLabel').value=p.label||'';
      document.getElementById('inpTarget').value=p.target||'';
      document.getElementById('inpStation').value=p.station||'';
      document.getElementById('btnSavePrinter').textContent='💾 រក្សាទុកការកែ';
      document.getElementById('btnSavePrinter').className='btn-edit';
      document.getElementById('editBanner').style.display='flex';
      document.getElementById('editBannerText').textContent='✏️ កំពុងកែ៖ '+(p.label||p.target)+' ('+p.target+')';
      document.getElementById('inpTarget').focus();
      render();
    }
    function cancelEdit(){
      editingId=null;
      document.getElementById('inpLabel').value='';
      document.getElementById('inpTarget').value='';
      document.getElementById('inpStation').value='';
      document.getElementById('btnSavePrinter').textContent='➕ ថែមម៉ាស៊ីន';
      document.getElementById('btnSavePrinter').className='btn-add';
      document.getElementById('editBanner').style.display='none';
      render();
    }
    async function savePrinter(){
      const label=document.getElementById('inpLabel').value.trim();
      const target=document.getElementById('inpTarget').value.trim();
      const station=document.getElementById('inpStation').value;
      if(!target){document.getElementById('log').textContent='⚠️ សូមវាយ IP LAN ឬ ឈ្មោះម៉ាស៊ីនព្រីន!';return;}
      if(editingId){
        const d=await fetch('/printers/edit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:editingId,label:label||target,target,station})}).then(r=>r.json());
        listP=d.items||listP;
        cancelEdit();
        document.getElementById('log').textContent='✅ បានកែម៉ាស៊ីនព្រីនទៅជា: '+(label||target)+' ('+target+')';
      }else{
        const d=await fetch('/printers/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:label||target,printer:target,station})}).then(r=>r.json());
        listP=d.items||listP;
        document.getElementById('inpLabel').value=''; document.getElementById('inpTarget').value='';
        render();
        document.getElementById('log').textContent='✅ បានបន្ថែមម៉ាស៊ីនព្រីន: '+target;
      }
    }
    async function changeFont(){const px=Number(document.getElementById('fontSizeSel').value)||15; await fetch('/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({receiptFontPx:px})}); document.getElementById('log').textContent='🔤 បានប្តូរទំហំអក្សរបុងព្រីនទៅ '+px+'px';}
    async function changePrintMode(){const pm=document.getElementById('printModeSel').value||'raster'; await fetch('/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({printMode:pm})}); document.getElementById('log').textContent='🖨️ បានប្តូររបៀបព្រីនទៅ '+(pm==='raster'?'Raster (GS v 0 លឿន+អត់បែកអក្សរ)':'ESC* 24-dot');}
    async function toggleBeep(){
      const on=document.getElementById('beepToggle').checked;
      await fetch('/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({beepEnabled:on})});
      document.getElementById('log').textContent=on?'🔊 បានបើកសំឡេងប៊ីបគ្រប់ផ្នែក (ON)':'🔇 បានបិទសំឡេងប៊ីប (OFF)';
    }
    async function toggleP(id){
      const d=await fetch('/printers/toggle',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})}).then(r=>r.json());
      listP=d.items||listP; render();
    }
    async function delP(v){
      if(!confirm('លុបម៉ាស៊ីនព្រីន '+v+' ចេញ?'))return;
      const d=await fetch('/printers/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({printer:v})}).then(r=>r.json());
      listP=d.items||listP; if(editingId)cancelEdit(); else render();
      document.getElementById('log').textContent='🗑️ បានលុប: '+v;
    }
    async function testP(v){
      document.getElementById('log').textContent='⏳ កំពុងបាញ់តេស្តទៅ '+v+'...';
      const d=await fetch('/print',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({printer:v,singleTest:true,beep:document.getElementById('beepToggle').checked,html:'<div style="text-align:center;border:2px solid #000;padding:8px;"><div style="font-size:16px;font-weight:800;">WUKONG POS TEST</div><div style="font-size:13px;">'+esc(v)+'</div><div style="font-size:14px;margin-top:6px;">ព្រីនច្បាស់ + ឮសំឡេងប៊ីប ✓</div></div>',text:'WUKONG TEST '+v})}).then(r=>r.json());
      document.getElementById('log').textContent=d.ok?('✅ ជោគជ័យ: '+d.info):('❌ បរាជ័យ: '+d.error); loadPrintLogs();
    }
    async function scanLan(){
      document.getElementById('log').textContent='🔍 កំពុងស្កេនរក IP LAN គ្រប់វង់ក្នុងហាង (២–៣ វិនាទី)...';
      const d=await fetch('/scan-lan').then(r=>r.json());
      const found=d.found||[]; listP=d.items||listP;
      if(d.subnets&&d.subnets.length){const snEl=document.getElementById('netSubnetsLbl'); if(snEl)snEl.textContent=d.subnets.map(s=>s+'.x').join(' , ');}
      render();
      document.getElementById('log').textContent=found.length?('✅ រកឃើញ IP LAN: '+found.join(', ')):'⚠️ រកមិនឃើញ IP LAN ថ្មីទេ — សូមពិនិត្យ Switch/ខ្សែ LAN ឬចុច «🔓 ដោះសោវង់ IP»!';
    }
    async function unlockSubnets(){
      const rawIp=(document.getElementById('inpUnlockIp').value||'').trim();
      document.getElementById('log').textContent='🔓 កំពុងសុំសិទ្ធិ Windows ដោះសោវង់ IP (.0.x, .1.x, .123.x'+(rawIp?', '+rawIp:'')+') — សូមចុច Yes...';
      try{
        const d=await fetch('/network/unlock-subnets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ip:rawIp})}).then(r=>r.json());
        if(d&&d.ok){
          const snEl=document.getElementById('netSubnetsLbl');
          if(snEl&&d.subnets) snEl.textContent=d.subnets.map(s=>s+'.x').join(' , ');
          document.getElementById('log').textContent='✅ ដោះសោវង់ IP ជោគជ័យ! កំពុងស្កេនរកម៉ាស៊ីនព្រីន LAN...';
          await scanLan();
        }else{
          document.getElementById('log').textContent='⚠️ មិនអាចដោះសោបានទេ: '+(d&&d.error||'Failed');
        }
      }catch(e){document.getElementById('log').textContent='⚠️ Error: '+(e&&e.message||'Failed');}
    }
    async function backupCfg(){
      const data=await fetch('/config/backup').then(r=>r.json());
      const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');
      a.href=url;
      a.download='WuKong_Printers_Backup_'+new Date().toISOString().slice(0,10)+'.json';
      a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      document.getElementById('log').textContent='⬇️ បានទាញយកឯកសារ Backup ម៉ាស៊ីនព្រីន (.json) រួចរាល់!';
    }
    function restoreCfg(ev){
      const file=ev.target&&ev.target.files&&ev.target.files[0];
      ev.target.value='';
      if(!file)return;
      const fr=new FileReader();
      fr.onload=async()=>{
        try{
          const parsed=JSON.parse(fr.result);
          const d=await fetch('/config/restore',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(parsed)}).then(r=>r.json());
          if(d&&d.ok){await loadData(); document.getElementById('log').textContent='✅ បានស្ដារការកំណត់ម៉ាស៊ីនព្រីនពី Backup ជោគជ័យ!';}
          else document.getElementById('log').textContent='❌ ឯកសារ Backup មិនត្រឹមត្រូវទេ!';
        }catch(_){document.getElementById('log').textContent='❌ មិនអាចអានឯកសារ JSON នេះបានទេ!';}
      };
      fr.readAsText(file);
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
    .btn-save{background:#10b981;color:#052e16;} .btn-chk{background:#0284c7;color:#fff;} .btn-dl{background:#f59e0b;color:#1c1917;} .btn-html{background:#7c3aed;color:#fff;}
    .box{margin-top:14px;padding:12px;border-radius:10px;background:#120f0d;border:1px solid #362d28;font-size:13px;line-height:1.5;}
    .prog-wrap{display:none;margin-top:10px;height:10px;border-radius:99px;background:#2e2622;overflow:hidden;}
    .prog-bar{height:100%;width:0%;background:linear-gradient(90deg,#10b981,#f59e0b);transition:width .3s;}
    .chk{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:13px;cursor:pointer;}
  </style></head><body><div class="wrap">
    <h1>🔄 អាប់ដេត App ក្នុងកម្មវិធី (In-App Auto-Update)</h1>
    <p>ដាក់ឈ្មោះ GitHub Repository របស់អ្នកតែម្តងគត់ — ពេលអ្នក Update កូដលើ GitHub, កម្មវិធីនេះនឹងឆែក ទាញយក និងដំឡើងកំណែថ្មីក្នុង App តែម្តង ហើយបើក App ឡើងវិញអូតូ។</p>
    <label>ឈ្មោះ GitHub Repository (ទម្រង់: username/repo-name)</label>
    <input type="text" id="repo" placeholder="ឧ. sings6912-debug/restaurant-pos-menu" />
    <label>GitHub Token (ទុកទទេបើ Repo ជា Public • ដាក់តែបើជា Private Repo)</label>
    <input type="password" id="token" placeholder="ghp_... (ស្រេចចិត្ត)" />
    <label class="chk"><input type="checkbox" id="autoChk" checked> ឆែក Update អូតូរាល់ពេលបើក App (ជូនដំណឹងប៉ុណ្ណោះ មិនបិទ App ដោយខ្លួនឯងទេ)</label>
    <div style="margin-top:8px;padding:8px 10px;border-radius:10px;background:#0f241c;border:1px solid #1e5640;color:#86efac;font-size:12px;">
      ⚡ <b>Update ១ ចុច (មិនបាច់មាន File Setup!):</b> ចុចប៊ូតុងពណ៌ខៀវ <b>«🔄 Update ឥឡូវ»</b> កម្មវិធីនឹងទាញទាំងកូដ POS (HTML) និងកូដម៉ាស៊ីនព្រីន (Engine) ឡើង Version អូតូក្នុង ២ វិនាទី — មិនបាច់ទាញ Setup.exe និងមិនរលត់ដោយខ្លួនឯងទេ!
    </div>
    <div class="row">
      <button class="btn-save" onclick="saveCfg()">💾 រក្សាទុក</button>
      <button class="btn-chk" onclick="checkNow()">🔄 Update ឥឡូវ (មិនបាច់ File Setup)</button>
      <button class="btn-html" onclick="syncHtmlNow()">⚡ ទាញតែ POS (HTML)</button>
      <button class="btn-save" id="btnHotRestart" style="display:none;" onclick="applyHotNow()">⚡ Restart ឡើង Version (២ វិនាទី)</button>
      <button class="btn-dl" id="btnInstall" style="display:none;" onclick="installNow()">⬇️ ដំឡើង .exe ថ្មី</button>
    </div>
    <div class="prog-wrap" id="progWrap"><div class="prog-bar" id="progBar"></div></div>
    <div class="box" id="statusBox">កំពុងផ្ទុក...</div>
  </div><script>
    let pollId = null;
    async function load(){
      const [cfg, st] = await Promise.all([
        fetch('/config').then(r=>r.json()),
        fetch('/update/status').then(r=>r.json())
      ]);
      document.getElementById('repo').value = cfg.githubRepo || '';
      const tokEl = document.getElementById('token');
      tokEl.value = '';
      tokEl.placeholder = cfg.hasGithubToken ? '🔒 បានរក្សាទុក Token រួចហើយ (ទុកទទេដើម្បីរក្សាចាស់)' : 'ghp_... (ស្រេចចិត្ត)';
      document.getElementById('autoChk').checked = cfg.autoUpdateEnabled !== false;
      renderStatus(st);
    }
    function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
    function renderStatus(st){
      const modeLbl = st.engineSource === 'live-cache'
        ? 'Hot-Update Live ✓ (អត់បាច់ Setup)'
        : (st.isPortable ? 'Portable • Hot-Update ✓' : 'Setup • Hot-Update ✓');
      document.getElementById('statusBox').innerHTML =
        '<b>កំណែបច្ចុប្បន្ន៖</b> v' + esc(st.currentVersion || '3.12.0') + ' (' + esc(modeLbl) + ')' +
        (st.latestHtmlVersion ? ' • <b>POS UI៖</b> ' + esc(st.latestHtmlVersion) : '') + '<br>' +
        (st.latestVersion ? '<b>កំណែថ្មីលើ GitHub៖</b> ' + esc(st.latestVersion) + '<br>' : '') +
        '<b>ស្ថានភាព៖</b> ' + esc(st.statusText || 'រួចរាល់');
      const btnHot = document.getElementById('btnHotRestart');
      if (btnHot) btnHot.style.display = st.hotEngineUpdated ? 'inline-block' : 'none';
      const btnInst = document.getElementById('btnInstall');
      btnInst.style.display = (!st.hotEngineUpdated && st.updateAvailable) ? 'inline-block' : 'none';
      btnInst.disabled = Boolean(st.downloading);
      const pw = document.getElementById('progWrap');
      const pb = document.getElementById('progBar');
      if (st.downloading && Number(st.progress) > 0) {
        pw.style.display = 'block';
        pb.style.width = Math.min(100, Number(st.progress) || 0) + '%';
      } else {
        pw.style.display = 'none';
      }
    }
    async function syncHtmlNow(){
      document.getElementById('statusBox').textContent = '⚡ កំពុងទាញកូដ POS ថ្មីពី GitHub...';
      const r = await fetch('/update/sync-html', { method:'POST' }).then(x=>x.json()).catch(()=>({ok:false}));
      document.getElementById('statusBox').innerHTML = r && r.updated
        ? '✅ បានទាញកូដ POS ថ្មី (' + esc(r.latestHtmlVersion || 'Live') + ') និងផ្ទុកទំព័រ POS ឡើងវិញរួចរាល់!'
        : '✅ កូដ POS របស់អ្នកជាកំណែថ្មីបំផុតហើយ (' + esc((r && r.latestHtmlVersion) || 'ចុងក្រោយ') + ')!';
    }
    async function saveCfg(){
      const payload = {
        githubRepo: document.getElementById('repo').value.trim(),
        autoUpdateEnabled: document.getElementById('autoChk').checked,
        autoInstallExe: false
      };
      const tokVal = document.getElementById('token').value.trim();
      if (tokVal) payload.githubToken = tokVal;
      await fetch('/config', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify(payload)
      });
      await checkNow();
    }
    async function checkNow(){
      document.getElementById('statusBox').textContent = '⏳ កំពុងទាញ Update ថ្មីពី GitHub (មិនបាច់មាន File Setup)...';
      const st = await fetch('/update/check', {
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ autoApplyHot: true })
      }).then(r=>r.json());
      renderStatus(st);
    }
    async function applyHotNow(){
      document.getElementById('statusBox').textContent = '⚡ កំពុង Restart App ឡើងកំណែថ្មី (២ វិនាទី)...';
      await fetch('/update/apply-hot', { method:'POST' }).catch(()=>{});
    }
    async function installNow(){
      document.getElementById('statusBox').textContent = '⬇️ កំពុងទាញយក និងដំឡើង Update ថ្មី សូមរង់ចាំ...';
      fetch('/update/install', { method:'POST' });
      if (pollId) clearInterval(pollId);
      pollId = setInterval(async ()=>{
        try {
          const st = await fetch('/update/status').then(r=>r.json());
          renderStatus(st);
          if (!st.downloading && !st.checking) { clearInterval(pollId); pollId = null; }
        } catch (_) {
          clearInterval(pollId); pollId = null;
        }
      }, 800);
    }
    load();
  </script></body></html>`;
}

function buildInjectedPosPlugin(port) {
  return `(function () {
  'use strict';
  if (window.__WUKONG_DESKTOP_PRINTER_UI_V310__) return;
  window.__WUKONG_DESKTOP_PRINTER_UI_V310__ = true;

  const BRIDGE_BASE = (location.hostname === '127.0.0.1' || location.hostname === 'localhost') && location.port
    ? location.origin
    : 'http://127.0.0.1:${port}';
  let didInitialSync = false;
  let mountTimer = null;

  function playCashierChime() {
    if (typeof window.playSoftClick === 'function') {
      window.playSoftClick();
    }
  }

  function patchBridgeFunctions() {
    try {
      const urlInp = document.getElementById('set-bridge-url');
      if (urlInp && urlInp.value !== BRIDGE_BASE + '/print') {
        urlInp.value = BRIDGE_BASE + '/print';
      }
      if (typeof state !== 'undefined' && state && state.settings) {
        state.settings.bridgeUrl = BRIDGE_BASE + '/print';
      }
    } catch (_) {}

    if (typeof window.sendToLocalPrintBridge === 'function' && !window.sendToLocalPrintBridge.__wkPatched) {
      const origSend = window.sendToLocalPrintBridge;
      const wrapped = async function (payload) {
        playCashierChime();
        return await origSend.call(this, payload || {});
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

  function ensureMounted() {
    patchBridgeFunctions();
    const bar = document.getElementById('detected-printers-bar');
    if (!bar || !bar.parentElement) return;
    if (document.getElementById('wk-desktop-printer-mgr')) {
      if (didInitialSync && mountTimer) { clearInterval(mountTimer); mountTimer = null; }
      return;
    }
    const box = document.createElement('div');
    box.id = 'wk-desktop-printer-mgr';
    box.className = 'mt-2 p-2.5 rounded-xl border border-amber-400/30 bg-black/30 flex flex-wrap items-center justify-between gap-2 text-xs';
    box.innerHTML = \`
      <span class="text-amber-300 font-bold">🖥️ Desktop Print Engine (LAN / ប៊ីប / ទំហំអក្សរ / Backup)</span>
      <div class="flex flex-wrap gap-1.5">
        <button type="button" id="wk-btn-open-pm" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">🖨️ បើកផ្ទាំងគ្រប់គ្រងម៉ាស៊ីនព្រីន (កែ/Backup)</button>
        <button type="button" id="wk-btn-updater" class="px-2.5 py-1.5 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 text-amber-300 border border-amber-400/40 font-bold">🔄 Update App</button>
      </div>
    \`;
    bar.parentElement.appendChild(box);
    document.getElementById('wk-btn-open-pm').onclick = () => {
      window.open(BRIDGE_BASE + '/printer-manager', '_blank', 'width=820,height=680');
    };
    document.getElementById('wk-btn-updater').onclick = () => {
      window.open(BRIDGE_BASE + '/updater', '_blank', 'width=640,height=540');
    };
    if (didInitialSync && mountTimer) { clearInterval(mountTimer); mountTimer = null; }
  }

  ensureMounted();
  mountTimer = setInterval(ensureMounted, 1200);
})();`;
}

// ============================================================================
// 5. EMBEDDED HTTP SERVER (LOCAL POS + PRINT ENGINE + PRINTER MGR + UPDATER)
// ============================================================================
function getCorsHeaders(req, cfg) {
  const origin = req.headers && req.headers.origin;
  const allowOrigin = (origin && isOriginAllowed(origin, cfg))
    ? origin
    : `http://127.0.0.1:${activePort}`;
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    'Access-Control-Allow-Private-Network': 'true'
  };
}

function writeResponse(req, res, status, contentType, body, cfg) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body || ''), 'utf8');
  res.writeHead(status, {
    'Content-Type': contentType,
    ...getCorsHeaders(req, cfg),
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Content-Length': buf.length
  });
  res.end(buf);
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve) => {
    const chunks = [];
    let total = 0;
    let settled = false;
    const finish = (val) => { if (!settled) { settled = true; resolve(val); } };
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) {
        try { req.destroy(); } catch (_) {}
        return finish({});
      }
      chunks.push(c);
    });
    req.on('error', () => finish({}));
    req.on('end', () => {
      try { finish(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (_) { finish({}); }
    });
  });
}

function createRequestHandler() {
  return async (req, res) => {
    const rawUrl = (req.url || '/').split('?')[0];
    const lowerPath = rawUrl.toLowerCase();
    const cfg = loadConfig();

    if (req.method === 'OPTIONS') {
      if (!isOriginAllowed(req.headers && req.headers.origin, cfg)) {
        res.writeHead(403);
        return res.end();
      }
      res.writeHead(204, getCorsHeaders(req, cfg));
      return res.end();
    }

    // Block untrusted external websites from reading config, triggering updates, or changing printers/network!
    const isSensitiveRoute = /^\/(?:config|update|network|printers\/|print-queue|print$)/i.test(lowerPath);
    if (isSensitiveRoute && !isOriginAllowed(req.headers && req.headers.origin, cfg)) {
      return writeResponse(req, res, 403, 'application/json; charset=utf-8', JSON.stringify({
        ok: false,
        error: 'Forbidden origin'
      }), cfg);
    }

    if (req.method === 'GET' && lowerPath === '/launcher') {
      return writeResponse(req, res, 200, 'text/html; charset=utf-8', buildLauncherHtml(), cfg);
    }
    if (req.method === 'GET' && lowerPath === '/printer-manager') {
      return writeResponse(req, res, 200, 'text/html; charset=utf-8', buildPrinterManagerHtml(), cfg);
    }
    if (req.method === 'GET' && lowerPath === '/updater') {
      return writeResponse(req, res, 200, 'text/html; charset=utf-8', buildUpdaterHtml(), cfg);
    }

    if (req.method === 'GET' && lowerPath === '/config') {
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        posUrl: cfg.posUrl,
        beepEnabled: cfg.beepEnabled,
        receiptFontPx: cfg.receiptFontPx || 15,
        printMode: cfg.printMode || 'raster',
        githubRepo: cfg.githubRepo,
        hasGithubToken: Boolean(cfg.githubToken),
        autoUpdateEnabled: cfg.autoUpdateEnabled,
        autoInstallExe: Boolean(cfg.autoInstallExe),
        hasLocalPos: Boolean(detectedWebRoot && detectedEntryFile)
      }), cfg);
    }

    if (req.method === 'POST' && lowerPath === '/config') {
      const body = await readJsonBody(req);
      if (body.posUrl !== undefined) cfg.posUrl = String(body.posUrl).trim();
      if (typeof body.beepEnabled === 'boolean') cfg.beepEnabled = body.beepEnabled;
      if (body.receiptFontPx !== undefined) cfg.receiptFontPx = Math.max(12, Math.min(20, Number(body.receiptFontPx) || 15));
      if (body.printMode === 'raster' || body.printMode === 'escstar') cfg.printMode = body.printMode;
      if (body.githubRepo !== undefined) cfg.githubRepo = String(body.githubRepo).trim();
      if (typeof body.githubToken === 'string' && body.githubToken.trim()) cfg.githubToken = body.githubToken.trim();
      if (body.clearGithubToken === true) cfg.githubToken = '';
      if (typeof body.autoUpdateEnabled === 'boolean') cfg.autoUpdateEnabled = body.autoUpdateEnabled;
      cfg.autoInstallExe = false;
      saveConfig(cfg);
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true }), cfg);
    }

    if (req.method === 'GET' && lowerPath === '/update/status') {
      lastUpdateState.currentVersion = getCurrentVersion();
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify(lastUpdateState), cfg);
    }
    if (req.method === 'POST' && lowerPath === '/update/check') {
      const body = await readJsonBody(req);
      const st = await checkForAppUpdate(true, Boolean(body && body.autoApplyHot));
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify(st), cfg);
    }
    if (req.method === 'POST' && lowerPath === '/update/apply-hot') {
      const r = await applyHotEngineRestart();
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify(r), cfg);
    }
    if (req.method === 'POST' && lowerPath === '/update/sync-html') {
      const r = await syncPosHtmlFromGitHub(cfg, true);
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, ...r }), cfg);
    }
    if (req.method === 'POST' && lowerPath === '/update/install') {
      const r = await downloadAndInstallUpdate();
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify(r), cfg);
    }

    if (req.method === 'GET' && lowerPath === '/printers') {
      const [winList, winDetails] = await Promise.all([
        getInstalledWindowsPrinters(true),
        getWindowsPrinterDetails(true)
      ]);
      const merged = [...winList];
      cfg.printersList.forEach((p) => {
        if (p.target && !merged.includes(p.target)) merged.push(p.target);
      });
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        printers: merged,
        winDetails,
        items: cfg.printersList,
        saved: cfg.savedPrinters
      }), cfg);
    }

    if (req.method === 'GET' && lowerPath === '/config/backup') {
      const safeBackup = {
        backupType: 'WUKONG_DESKTOP_PRINTERS',
        version: getCurrentVersion(),
        exportedAt: new Date().toISOString(),
        beepEnabled: cfg.beepEnabled,
        receiptFontPx: cfg.receiptFontPx || 15,
        printMode: cfg.printMode || 'raster',
        posUrl: cfg.posUrl || '',
        githubRepo: cfg.githubRepo || '',
        autoUpdateEnabled: cfg.autoUpdateEnabled !== false,
        autoInstallExe: Boolean(cfg.autoInstallExe),
        printersList: cfg.printersList || []
      };
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify(safeBackup, null, 2), cfg);
    }

    if (req.method === 'POST' && lowerPath === '/config/restore') {
      const body = await readJsonBody(req);
      if (!body || !Array.isArray(body.printersList)) {
        return writeResponse(req, res, 400, 'application/json; charset=utf-8', JSON.stringify({ ok: false, error: 'Invalid backup JSON' }), cfg);
      }
      cfg.printersList = body.printersList.map(normalizePrinterItem).filter(Boolean);
      if (typeof body.beepEnabled === 'boolean') cfg.beepEnabled = body.beepEnabled;
      if (body.receiptFontPx !== undefined) cfg.receiptFontPx = Math.max(12, Math.min(20, Number(body.receiptFontPx) || 15));
      if (body.printMode === 'raster' || body.printMode === 'escstar') cfg.printMode = body.printMode;
      if (typeof body.autoUpdateEnabled === 'boolean') cfg.autoUpdateEnabled = body.autoUpdateEnabled;
      cfg.autoInstallExe = false;
      if (typeof body.posUrl === 'string' && body.posUrl.trim()) cfg.posUrl = body.posUrl.trim();
      if (typeof body.githubRepo === 'string' && body.githubRepo.trim()) cfg.githubRepo = body.githubRepo.trim();
      saveConfig(cfg);
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, items: cfg.printersList }), cfg);
    }

    if (req.method === 'POST' && lowerPath === '/printers/edit') {
      const body = await readJsonBody(req);
      const id = String(body.id || '').trim();
      const target = String(body.target || body.printer || '').trim();
      const label = String(body.label || target).trim();
      const station = String(body.station || '').trim().toUpperCase();
      const found = cfg.printersList.find((x) => x.id === id);
      if (found && target) {
        found.label = label || target;
        found.target = target;
        found.station = station;
        saveConfig(cfg);
      }
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: Boolean(found && target),
        items: cfg.printersList,
        saved: cfg.savedPrinters
      }), cfg);
    }

    if (req.method === 'POST' && lowerPath === '/printers/add') {
      const body = await readJsonBody(req);
      const target = String(body.printer || body.target || '').trim();
      const label = String(body.label || target).trim();
      const station = String(body.station || '').trim().toUpperCase();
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
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        items: cfg.printersList,
        saved: cfg.savedPrinters
      }), cfg);
    }

    if (req.method === 'POST' && lowerPath === '/printers/toggle') {
      const body = await readJsonBody(req);
      const id = String(body.id || '').trim();
      const found = cfg.printersList.find((x) => x.id === id);
      if (found) {
        found.enabled = found.enabled === false;
        saveConfig(cfg);
      }
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        items: cfg.printersList
      }), cfg);
    }

    if (req.method === 'POST' && lowerPath === '/printers/delete') {
      const body = await readJsonBody(req);
      const target = String(body.printer || body.target || '').trim().toLowerCase();
      cfg.printersList = cfg.printersList.filter((x) => x.target.toLowerCase() !== target);
      saveConfig(cfg);
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        items: cfg.printersList,
        saved: cfg.savedPrinters
      }), cfg);
    }

    if (req.method === 'GET' && lowerPath === '/health-check') {
      let qIpsRaw = '';
      try { qIpsRaw = new URL(req.url || '/', 'http://127.0.0.1').searchParams.get('ips') || ''; } catch (_) {}
      const qIps = String(qIpsRaw).split(',').map((s) => s.trim()).filter((t) => IP_REGEX.test(t));
      const ips = Array.from(new Set([
        ...qIps,
        ...(cfg.printersList || []).map((p) => p.target).filter((t) => IP_REGEX.test(t))
      ]));
      const results = await Promise.all(ips.map(async (target) => {
        const match = target.match(IP_REGEX);
        const ip = match[1];
        const port = match[2] ? parseInt(match[2], 10) : 9100;
        const portOk = await probeTcpPort(ip, port, 900);
        const online = portOk || (await pingHostOnce(ip, 650));
        return { target, online, portOk };
      }));
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, results }), cfg);
    }

    if (req.method === 'GET' && lowerPath === '/network-info') {
      const info = getLocalNetworkInfo();
      const extra = await getWindowsWifiAndProfileInfo().catch(() => ({ wifiSsid: '', netProfile: '', gateway: '' }));
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        ips: info.ips,
        subnets: info.subnets,
        wifiSsid: extra.wifiSsid,
        netProfile: extra.netProfile,
        gateway: extra.gateway
      }), cfg);
    }

    if (req.method === 'POST' && lowerPath === '/network/autofix-lan') {
      const body = await readJsonBody(req);
      const checkIps = Array.isArray(body.ips)
        ? body.ips.map((s) => String(s || '').trim()).filter((t) => IP_REGEX.test(t))
        : [];
      try {
        const fixRes = await autoFixWindowsLanAndFirewall(checkIps);
        const diag = await Promise.all(checkIps.map(async (target) => {
          const m = target.match(IP_REGEX);
          const ip = m[1];
          const port = m[2] ? parseInt(m[2], 10) : 9100;
          const portOk = await probeTcpPortWithRetry(ip, port, 1200);
          const pingOk = await pingHostOnce(ip, 700);
          const winDriver = await findWindowsPrinterByIp(ip).catch(() => '');
          return { target, ip, pingOk, portOk, winDriver };
        }));
        return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({
          ok: true,
          detail: fixRes.raw,
          registeredIps: fixRes.registeredIps || [],
          ips: fixRes.network.ips,
          subnets: fixRes.network.subnets,
          wifiSsid: fixRes.extra.wifiSsid,
          netProfile: fixRes.extra.netProfile,
          gateway: fixRes.extra.gateway,
          diag
        }), cfg);
      } catch (err) {
        return writeResponse(req, res, 500, 'application/json; charset=utf-8', JSON.stringify({
          ok: false,
          error: err.message || 'Auto-fix failed'
        }), cfg);
      }
    }

    if (req.method === 'POST' && lowerPath === '/network/unlock-subnets') {
      const body = await readJsonBody(req);
      const extras = Array.isArray(body.subnets) ? body.subnets : (body.ip ? [body.ip] : []);
      try {
        const resUnlock = await unlockWindowsMultiSubnets(extras);
        return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({
          ok: true,
          detail: resUnlock.raw,
          ips: resUnlock.network.ips,
          subnets: resUnlock.network.subnets
        }), cfg);
      } catch (err) {
        return writeResponse(req, res, 500, 'application/json; charset=utf-8', JSON.stringify({
          ok: false,
          error: err.message || 'Unlock failed'
        }), cfg);
      }
    }

    if (req.method === 'GET' && lowerPath === '/scan-lan') {
      let qIpsRaw = '';
      try { qIpsRaw = new URL(req.url || '/', 'http://127.0.0.1').searchParams.get('ips') || ''; } catch (_) {}
      const qIps = String(qIpsRaw)
        .split(',')
        .map((s) => s.trim())
        .filter((t) => IP_REGEX.test(t));
      const extraIps = [
        ...qIps,
        ...(cfg.printersList || []).map((p) => p.target).filter((t) => IP_REGEX.test(t))
      ];
      const found = await scanLanPrinters(extraIps);
      const netInfo = getLocalNetworkInfo();
      for (const ip of found) {
        if (!cfg.printersList.some((x) => x.target === ip)) {
          cfg.printersList.push(normalizePrinterItem({ label: 'LAN ' + ip, target: ip, station: '', enabled: true }));
        }
      }
      saveConfig(cfg);
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        found,
        subnets: netInfo.subnets,
        pcIps: netInfo.ips.map((x) => x.address),
        items: cfg.printersList,
        saved: cfg.savedPrinters
      }), cfg);
    }

    if (req.method === 'GET' && lowerPath === '/print-log') {
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        workerReady: Boolean(usbWorkerReady),
        logs: recentPrintLogs
      }), cfg);
    }

    if (req.method === 'POST' && lowerPath === '/print-queue/reset') {
      renderQueue = Promise.resolve();
      printerTargetQueues.clear();
      destroyReusableOffscreenWin();
      killUsbPrintWorker();
      ensureUsbPrintWorker().catch(() => {});
      return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true }), cfg);
    }

    if (req.method === 'POST' && lowerPath === '/print') {
      const body = await readJsonBody(req);
      try {
        const resPrint = await enqueuePrint(body, cfg);
        const info = (resPrint && typeof resPrint === 'object') ? resPrint.info : resPrint;
        const warning = (resPrint && typeof resPrint === 'object' && resPrint.warning) ? resPrint.warning : '';
        return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, info, warning }), cfg);
      } catch (err) {
        return writeResponse(req, res, 500, 'application/json; charset=utf-8', JSON.stringify({
          ok: false,
          error: err.message || 'Print error'
        }), cfg);
      }
    }

    // Serve whichever POS file is NEWER between synced GitHub pos-cache and bundled .exe www/
    if (req.method === 'GET' && (detectedWebRoot || fs.existsSync(getPosCacheDir()))) {
      let relPath = rawUrl === '/' ? `/${detectedEntryFile || 'pos_2in1_wukong.html'}` : rawUrl;
      try { relPath = decodeURIComponent(relPath).replace(/^\/+/, ''); } catch (_) { relPath = relPath.replace(/^\/+/, ''); }
      const cacheDirResolved = path.resolve(getPosCacheDir());
      const cacheCandidate = path.resolve(cacheDirResolved, relPath);
      const hasCache = isPathInsideDir(cacheDirResolved, cacheCandidate) && fs.existsSync(cacheCandidate) && fs.statSync(cacheCandidate).isFile();
      const webRootResolved = detectedWebRoot ? path.resolve(detectedWebRoot) : '';
      const bundledCandidate = webRootResolved ? path.resolve(webRootResolved, relPath) : '';
      const hasBundled = Boolean(bundledCandidate && isPathInsideDir(webRootResolved, bundledCandidate) && fs.existsSync(bundledCandidate) && fs.statSync(bundledCandidate).isFile());

      let chosenPath = '';
      if (hasCache && hasBundled && /(?:\.html|sw_2in1\.js)$/i.test(relPath)) {
        try {
          const readVer = (fp) => {
            const txt = fs.readFileSync(fp, 'utf8');
            const m = txt.match(/const\s+APP_VERSION_NUM\s*=\s*(\d+)/) || txt.match(/wukong-pos-2in1-v(\d+)/i);
            return m ? parseInt(m[1], 10) : 0;
          };
          const cVer = readVer(cacheCandidate);
          const bVer = readVer(bundledCandidate);
          chosenPath = (cVer > bVer || (cVer === bVer && fs.statSync(cacheCandidate).mtimeMs > fs.statSync(bundledCandidate).mtimeMs)) ? cacheCandidate : bundledCandidate;
        } catch (_) {
          chosenPath = bundledCandidate;
        }
      } else if (hasCache) {
        chosenPath = cacheCandidate;
      } else if (hasBundled) {
        chosenPath = bundledCandidate;
      }
      if (chosenPath) {
        try {
          const ext = path.extname(chosenPath).toLowerCase();
          return writeResponse(req, res, 200, MIME_TYPES[ext] || 'application/octet-stream', fs.readFileSync(chosenPath), cfg);
        } catch (readErr) {
          return writeResponse(req, res, 500, 'text/plain; charset=utf-8', 'File read error', cfg);
        }
      }
    }

    return writeResponse(req, res, 200, 'application/json; charset=utf-8', JSON.stringify({
      ok: true,
      service: `WuKong POS Desktop Engine v${APP_ENGINE_VERSION}`,
      version: getCurrentVersion(),
      port: activePort
    }), cfg);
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
          embeddedServers.push(fallback);
          resolve(activePort);
        });
      } else {
        resolve(PREFERRED_PORT);
      }
    });

    serverV4.listen(PREFERRED_PORT, '127.0.0.1', () => {
      activePort = PREFERRED_PORT;
      embeddedServers.push(serverV4);
      try {
        const serverV6 = http.createServer(handler);
        serverV6.on('error', () => {});
        serverV6.listen(PREFERRED_PORT, '::1', () => embeddedServers.push(serverV6));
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
    parent: (mainWindow && !mainWindow.isDestroyed()) ? mainWindow : undefined,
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
    parent: (mainWindow && !mainWindow.isDestroyed()) ? mainWindow : undefined,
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
    { label: '⚡ ទាញកូដ POS ថ្មីពី GitHub ភ្លាម (មិនបាច់ដំឡើង .exe)', click: () => syncPosHtmlFromGitHub(loadConfig(), true).catch(() => {}) },
    { label: '🧹 សម្អាតជួរព្រីន (Reset Print Queue)', click: () => { renderQueue = Promise.resolve(); printerTargetQueues.clear(); destroyReusableOffscreenWin(); killUsbPrintWorker(); ensureUsbPrintWorker().catch(() => {}); dialog.showMessageBox((mainWindow && !mainWindow.isDestroyed()) ? mainWindow : undefined, { type: 'info', title: 'WuKong POS', message: 'បានសម្អាតជួរព្រីន & ចាប់ផ្ដើម USB Worker ឡើងវិញរួចរាល់!' }); } },
    { label: '🔄 ផ្ទុកទំព័រឡើងវិញ (Reload)', accelerator: 'F5', click: () => mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.reloadIgnoringCache() }
  ];
  if (detectedWebRoot && detectedEntryFile) {
    submenu.push({
      label: '🏠 បើក POS ក្នុងម៉ាស៊ីន (Local Offline)',
      click: () => mainWindow && !mainWindow.isDestroyed() && mainWindow.loadURL(`http://127.0.0.1:${activePort}/${detectedEntryFile}`)
    });
  }
  submenu.push(
    { label: '🔗 ប្តូរ Link POS Online', click: () => mainWindow && !mainWindow.isDestroyed() && mainWindow.loadURL(`http://127.0.0.1:${activePort}/launcher`) },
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
    { label: '🖨️ ម៉ាស៊ីនព្រីន (ថែម/កែ/Backup)', click: () => openPrinterManagerWindow() },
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

  const winRef = mainWindow;
  winRef.maximize();

  winRef.webContents.setWindowOpenHandler(({ url }) => {
    const cleanUrl = String(url || '').trim();
    if (/^https?:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/i.test(cleanUrl)) {
      shell.openExternal(cleanUrl).catch(() => {});
      return { action: 'deny' };
    }
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        autoHideMenuBar: true,
        icon: findAppIcon(),
        backgroundColor: '#181412',
        webPreferences: { contextIsolation: true, nodeIntegration: false }
      }
    };
  });

  winRef.on('closed', () => {
    if (mainWindow === winRef) mainWindow = null;
    try { if (reusableOffscreenWin && !reusableOffscreenWin.isDestroyed()) reusableOffscreenWin.destroy(); } catch (_) {}
    reusableOffscreenWin = null;
    try { if (printerMgrWindow && !printerMgrWindow.isDestroyed()) printerMgrWindow.destroy(); } catch (_) {}
    printerMgrWindow = null;
    try { if (updaterWindow && !updaterWindow.isDestroyed()) updaterWindow.destroy(); } catch (_) {}
    updaterWindow = null;
    killUsbPrintWorker();
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  winRef.webContents.on('did-finish-load', () => {
    if (!winRef || winRef.isDestroyed()) return;
    const curUrl = winRef.webContents.getURL() || '';
    const ghPagesMatch = curUrl.match(/^https?:\/\/([^.]+)\.github\.io\/([^/?#]+)/i);
    if (ghPagesMatch) {
      const c = loadConfig();
      if (!c.githubRepo) {
        c.githubRepo = `${ghPagesMatch[1]}/${ghPagesMatch[2]}`;
        saveConfig(c);
      }
    }
    if (!curUrl.includes('/launcher') && !curUrl.includes('/printer-manager') && !curUrl.includes('/updater')) {
      winRef.webContents.executeJavaScript(buildInjectedPosPlugin(activePort)).catch(() => {});
    }
  });

  const cfg = loadConfig();
  if (detectedWebRoot && detectedEntryFile) {
    winRef.loadURL(`http://127.0.0.1:${activePort}/${detectedEntryFile}`);
  } else if (cfg.posUrl && /^https?:\/\//i.test(cfg.posUrl)) {
    winRef.loadURL(cfg.posUrl);
  } else {
    winRef.loadURL(`http://127.0.0.1:${activePort}/launcher`);
  }

  buildAppMenu();

  if (!createMainWindow._timersStarted && cfg.autoUpdateEnabled !== false) {
    createMainWindow._timersStarted = true;
    setTimeout(() => syncPosHtmlFromGitHub(loadConfig(), false).catch(() => {}), 3000);
    setInterval(() => syncPosHtmlFromGitHub(loadConfig(), false).catch(() => {}), 15 * 60 * 1000);
    setTimeout(() => checkForAppUpdate(false).catch(() => {}), 8000);
    setInterval(() => checkForAppUpdate(true).catch(() => {}), 6 * 60 * 60 * 1000);
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        if (!mainWindow.isVisible()) mainWindow.show();
        mainWindow.focus();
      } else {
        createMainWindow();
      }
    } catch (_) {
      mainWindow = null;
      createMainWindow();
    }
  });

  app.on('before-quit', () => {
    destroyReusableOffscreenWin();
    killUsbPrintWorker();
  });

  app.whenReady().then(async () => {
    const found = findLocalWebApp();
    detectedWebRoot = found.root;
    detectedEntryFile = found.entry;
    pruneStalePosCache();
    await startEmbeddedServer();
    createMainWindow();
    setTimeout(() => { ensureUsbPrintWorker().catch(() => {}); }, 2000);
  });

  app.on('window-all-closed', () => {
    try { if (reusableOffscreenWin && !reusableOffscreenWin.isDestroyed()) reusableOffscreenWin.destroy(); } catch (_) {}
    reusableOffscreenWin = null;
    if (process.platform !== 'darwin') app.quit();
  });
}
