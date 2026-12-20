/**
 * WuKong POS Desktop Bootstrapper (v3.12.0)
 * Loads the newest desktop_engine.js between:
 *   1) userData/engine_live_cache/desktop_engine.js (Hot-Updated from GitHub — NO Setup.exe needed!)
 *   2) Bundled ./desktop_engine.js inside the .exe
 * If a hot-updated file ever fails to load, it automatically deletes the bad cache and falls back safely.
 */
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

let bundledUpdater = null;
try {
  const eu = require('electron-updater');
  if (eu && eu.autoUpdater) bundledUpdater = eu.autoUpdater;
} catch (_) {
  bundledUpdater = null;
}

function parseVer(v) {
  const cleaned = String(v || '').replace(/^[^0-9]*/, '').split('-')[0];
  const parts = cleaned.split('.').map((n) => parseInt(n, 10) || 0);
  while (parts.length < 3) parts.push(0);
  return parts;
}

function isNewer(a, b) {
  const pa = parseVer(a);
  const pb = parseVer(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return true;
    if ((pa[i] || 0) < (pb[i] || 0)) return false;
  }
  return false;
}

function readEngineVersion(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return '';
    const head = fs.readFileSync(filePath, 'utf8').slice(0, 8192);
    const m = head.match(/const\s+APP_ENGINE_VERSION\s*=\s*['"]([^'"]+)['"]/);
    return m ? m[1].trim() : '';
  } catch (_) {
    return '';
  }
}

const bundledEnginePath = path.join(__dirname, 'desktop_engine.js');
const bundledVer = readEngineVersion(bundledEnginePath) || '3.12.0';
const engineCacheDir = path.join(app.getPath('userData'), 'engine_live_cache');
const cachedEnginePath = path.join(engineCacheDir, 'desktop_engine.js');

let useCached = false;
try {
  if (fs.existsSync(cachedEnginePath)) {
    const cachedVer = readEngineVersion(cachedEnginePath);
    if (cachedVer && isNewer(cachedVer, bundledVer)) {
      useCached = true;
    } else {
      // Remove stale cache if bundled .exe is already equal or newer
      try { fs.unlinkSync(cachedEnginePath); } catch (_) {}
    }
  }
} catch (_) {
  useCached = false;
}

global.__WUKONG_BOOTSTRAP__ = {
  appRootDir: __dirname,
  bundledVersion: bundledVer,
  engineCacheDir,
  cachedEnginePath,
  engineSource: useCached ? 'live-cache' : 'bundled',
  electronUpdater: bundledUpdater
};

if (useCached) {
  try {
    require(cachedEnginePath);
  } catch (err) {
    // Auto-heal: remove broken hot-update cache and boot bundled engine safely!
    try { fs.unlinkSync(cachedEnginePath); } catch (_) {}
    global.__WUKONG_BOOTSTRAP__.engineSource = 'bundled-fallback';
    require(bundledEnginePath);
  }
} else {
  require(bundledEnginePath);
}
