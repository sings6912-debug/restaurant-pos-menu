/**
 * ============================================================================
 * SKM INTEGRATE POS — WEB BLUETOOTH ESC/POS THERMAL PRINTER SUITE v11.2
 * File: pos_web_bluetooth_printer.js (Root Folder)
 * Target: Chrome on Android (58mm / 80mm BLE Thermal Printers) & Desktop Chrome/Edge
 * STRICT DEFAULT OFF! Active ONLY when:
 *   - Admin Settings -> Tab 9 -> 9.1 `proFeatures.webBtPrinter === true`, OR
 *   - Admin Settings -> Receipt -> `silentPrintMode === 'web_bluetooth'`
 *
 * Key Capabilities:
 *   1. Universal BLE GATT Service Auto-Detection (Xprinter, Gprinter, Goojprt, MTP-2/3,
 *      HOIN, RPP02N, Star, Rongta, Munbyn, Epson, Nordic UART, ISSC, HM-10)
 *   2. Crisp Khmer Unicode + Logo + Bakong KHQR via ESC/POS Raster Bit Image (GS v 0)
 *      — 58mm (384 dots) & 80mm (576 dots), Darkness & Dither controls, Auto-Page-Split
 *   3. Fast ASCII ESC/POS Text Mode (optional for English-only receipts)
 *   4. Safe BLE Chunk Streaming (configurable chunk bytes & delay), Auto-Reconnect,
 *      Paper Feed, Auto-Cut (GS V 66 0), Cash Drawer Kick (ESC p 0 25 250) & Test Print
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_WEB_BT_PRINTER_READY__) return;
    window.__SKM_WEB_BT_PRINTER_READY__ = true;

    const getBranch = () => (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
    const getSys = () => (window.sysSettings && typeof window.sysSettings === 'object') ? window.sysSettings : {};
    const getPF = () => (getSys().proFeatures && typeof getSys().proFeatures === 'object') ? getSys().proFeatures : {};

    window.isWebBtPrinterEnabled = function () {
        return getPF().webBtPrinter === true || getSys().silentPrintMode === 'web_bluetooth';
    };

    const btToast = (msg, err = false) => {
        if (typeof window.showToast === 'function') window.showToast(msg, Boolean(err));
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    };
    const btEsc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    // Common BLE Thermal Printer Service UUIDs
    const KNOWN_BLE_SERVICES = [
        '000018f0-0000-1000-8000-00805f9b34fb', // Most common: Xprinter, Goojprt, MTP-2/3, HOIN, Zjiang
        '49535343-fe7d-4ae5-8fa9-9fafd205e455', // ISSC / Microchip BLE (Rongta, Munbyn, Star)
        'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // Newer Xprinter / Star / Citizen BLE
        '0000ff00-0000-1000-8000-00805f9b34fb', // Generic Chinese BLE thermal
        '0000ffe0-0000-1000-8000-00805f9b34fb', // HM-10 / JDY UART BLE
        '0000fee7-0000-1000-8000-00805f9b34fb', // Mini thermal BLE
        '0000ae30-0000-1000-8000-00805f9b34fb', // Pocket / Cat BLE printers
        '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // Nordic UART Service
        '0000af30-0000-1000-8000-00805f9b34fb',
        '00001101-0000-1000-8000-00805f9b34fb'
    ];

    const CFG_KEY = () => `skm_${getBranch()}_web_bt_cfg_v1`;

    function getDefaultCfg() {
        const sysSize = String(getSys().receiptSize || '80mm');
        return {
            paperMm: sysSize === '58mm' ? 58 : 80,
            renderMode: 'raster',     // 'raster' (Khmer + Logo + QR via GS v 0) | 'ascii'
            darkness: 170,            // 110..220 (higher = darker text)
            dither: false,            // Floyd-Steinberg dither (OFF = sharper Khmer text & KHQR)
            chunkBytes: 100,          // 20 / 64 / 100 / 180 bytes per GATT write
            chunkDelayMs: 14,         // ms delay between BLE packets
            feedLines: 4,             // trailing paper feed lines
            autoCut: true,            // GS V 66 0 (ignored safely by 58mm printers without cutter)
            openDrawer: false,        // ESC p 0 25 250 on paid receipts
            copies: 1,                // 1 or 2 copies
            lastDeviceName: ''
        };
    }

    function loadCfg() {
        const def = getDefaultCfg();
        try {
            const raw = JSON.parse(localStorage.getItem(CFG_KEY()) || '{}') || {};
            return Object.assign({}, def, raw);
        } catch (e) { return def; }
    }

    function saveCfg(patch) {
        const next = Object.assign({}, loadCfg(), patch || {});
        try { localStorage.setItem(CFG_KEY(), JSON.stringify(next)); } catch (e) {}
        return next;
    }

    // Active BLE session state
    const state = {
        device: null,
        server: null,
        characteristic: null,
        writeWithoutResp: true,
        isPrinting: false
    };

    function isConnected() {
        return Boolean(state.device && state.device.gatt && state.device.gatt.connected && state.characteristic);
    }

    function updateUiStatus() {
        const connected = isConnected();
        const name = (state.device && state.device.name) ? state.device.name : (loadCfg().lastDeviceName || '');
        const btn = document.getElementById('skmWebBtPosBtn');
        if (btn) {
            if (connected) {
                btn.style.borderColor = '#10b981';
                btn.style.color = '#10b981';
                btn.style.background = 'rgba(16,185,129,0.12)';
                btn.innerHTML = `🟢 BT: ${btEsc(name.slice(0, 12) || 'Connected')}`;
            } else {
                btn.style.borderColor = '#3b82f6';
                btn.style.color = '#3b82f6';
                btn.style.background = '';
                btn.innerHTML = '🔵 Bluetooth ព្រីន';
            }
        }
        const badge = document.getElementById('skmBtModalStatusBadge');
        if (badge) {
            if (connected) {
                badge.style.background = 'rgba(16,185,129,0.16)';
                badge.style.color = '#10b981';
                badge.style.borderColor = 'rgba(16,185,129,0.45)';
                badge.textContent = `🟢 បានភ្ជាប់៖ ${name || 'Bluetooth Printer'}`;
            } else {
                badge.style.background = 'rgba(148,163,184,0.14)';
                badge.style.color = '#94a3b8';
                badge.style.borderColor = 'rgba(148,163,184,0.35)';
                badge.textContent = name ? `⚪ មិនទាន់ភ្ជាប់ (ចុងក្រោយ៖ ${name})` : '⚪ មិនទាន់ភ្ជាប់ម៉ាស៊ីនព្រីនទេ';
            }
        }
        const discBtn = document.getElementById('skmBtDisconnectBtn');
        if (discBtn) discBtn.style.display = connected ? 'inline-flex' : 'none';
    }

    async function discoverWritableCharacteristic(server) {
        let services = [];
        try {
            services = await server.getPrimaryServices();
        } catch (e) {
            // Fallback: probe known service UUIDs individually
            for (const uuid of KNOWN_BLE_SERVICES) {
                try {
                    const s = await server.getPrimaryService(uuid);
                    if (s) services.push(s);
                } catch (_) {}
            }
        }
        let fallbackChar = null;
        for (const svc of services) {
            let chars = [];
            try { chars = await svc.getCharacteristics(); } catch (_) { continue; }
            for (const ch of chars) {
                if (ch.properties && ch.properties.writeWithoutResponse) {
                    return { char: ch, withoutResp: true };
                }
                if (!fallbackChar && ch.properties && ch.properties.write) {
                    fallbackChar = { char: ch, withoutResp: false };
                }
            }
        }
        return fallbackChar;
    }

    async function connectExistingDevice(device) {
        if (!device || !device.gatt) throw new Error('ឧបករណ៍ Bluetooth មិនត្រឹមត្រូវ');
        const server = await device.gatt.connect();
        const found = await discoverWritableCharacteristic(server);
        if (!found || !found.char) {
            try { server.disconnect(); } catch (_) {}
            throw new Error('រកមិនឃើញ Write Channel លើម៉ាស៊ីនព្រីននេះទេ (អាចជាម៉ាស៊ីន Bluetooth 2.0 ចាស់ — សូមប្រើម៉ូដ RawBT ជំនួស)');
        }
        state.device = device;
        state.server = server;
        state.characteristic = found.char;
        state.writeWithoutResp = found.withoutResp;

        if (!device.__skmDiscBound) {
            device.addEventListener('gattserverdisconnected', () => {
                state.characteristic = null;
                state.server = null;
                updateUiStatus();
                btToast('🔌 ម៉ាស៊ីនព្រីន Bluetooth បានផ្តាច់ការភ្ជាប់!', true);
            });
            device.__skmDiscBound = true;
        }
        saveCfg({ lastDeviceName: device.name || 'BLE Printer' });
        updateUiStatus();
        return true;
    }

    async function connectPrinter() {
        if (!navigator.bluetooth) {
            btToast('⚠️ កម្មវិធីរុករកនេះមិនគាំទ្រ Web Bluetooth ទេ! សូមបើកតាម Google Chrome លើ Android (HTTPS)។', true);
            return false;
        }
        try {
            const device = await navigator.bluetooth.requestDevice({
                acceptAllDevices: true,
                optionalServices: KNOWN_BLE_SERVICES
            });
            btToast(`⏳ កំពុងភ្ជាប់ទៅ "${device.name || 'Printer'}"...`);
            await connectExistingDevice(device);
            btToast(`✅ ភ្ជាប់ម៉ាស៊ីនព្រីន "${device.name || 'BLE Printer'}" ជោគជ័យ!`);
            return true;
        } catch (err) {
            if (err && err.name === 'NotFoundError') return false; // User cancelled picker
            console.error('Web Bluetooth connect error:', err);
            btToast('❌ ភ្ជាប់ Bluetooth មិនជោគជ័យ៖ ' + (err?.message || err), true);
            return false;
        }
    }

    function disconnectPrinter() {
        try {
            if (state.device && state.device.gatt && state.device.gatt.connected) {
                state.device.gatt.disconnect();
            }
        } catch (_) {}
        state.characteristic = null;
        state.server = null;
        updateUiStatus();
        btToast('🔌 បានផ្តាច់ម៉ាស៊ីនព្រីន Bluetooth រួចរាល់!');
    }

    async function ensureConnectedForPrint() {
        if (isConnected()) return true;
        if (state.device && state.device.gatt) {
            try {
                await connectExistingDevice(state.device);
                return true;
            } catch (_) {}
        }
        return false;
    }

    // =========================================================================
    // LOW-LEVEL BLE PACKET STREAMER
    // =========================================================================
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));

    async function writeBytes(uint8Arr, cfg) {
        if (!state.characteristic) throw new Error('មិនទាន់ភ្ជាប់ម៉ាស៊ីនព្រីន Bluetooth ទេ');
        const chunk = Math.max(20, Math.min(240, parseInt(cfg.chunkBytes) || 100));
        const delayMs = Math.max(0, Math.min(80, parseInt(cfg.chunkDelayMs) || 14));

        for (let offset = 0; offset < uint8Arr.length; offset += chunk) {
            const slice = uint8Arr.subarray(offset, Math.min(offset + chunk, uint8Arr.length));
            try {
                if (state.writeWithoutResp && typeof state.characteristic.writeValueWithoutResponse === 'function') {
                    await state.characteristic.writeValueWithoutResponse(slice);
                } else {
                    await state.characteristic.writeValue(slice);
                }
            } catch (err) {
                // Retry once with classic writeValue if writeWithoutResponse fails
                await sleep(25);
                if (typeof state.characteristic.writeValue === 'function') {
                    await state.characteristic.writeValue(slice);
                } else {
                    throw err;
                }
            }
            if (delayMs > 0) await sleep(delayMs);
        }
    }

    function concatUint8(arrays) {
        const total = arrays.reduce((s, a) => s + a.length, 0);
        const out = new Uint8Array(total);
        let pos = 0;
        for (const a of arrays) { out.set(a, pos); pos += a.length; }
        return out;
    }

    // =========================================================================
    // ESC/POS RASTER BIT IMAGE ENCODER (GS v 0) — CRISP KHMER + LOGO + KHQR
    // =========================================================================
    function canvasToEscPosRasterBands(canvas, cfg) {
        const width = canvas.width;
        const height = canvas.height;
        const widthBytes = Math.ceil(width / 8);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const imgData = ctx.getImageData(0, 0, width, height);
        const px = imgData.data;

        // Build grayscale luminance buffer (0 = black, 255 = white)
        const lum = new Float32Array(width * height);
        for (let i = 0, p = 0; i < lum.length; i++, p += 4) {
            const a = px[p + 3] / 255;
            const r = px[p] * a + 255 * (1 - a);
            const g = px[p + 1] * a + 255 * (1 - a);
            const b = px[p + 2] * a + 255 * (1 - a);
            lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
        }

        const threshold = Math.max(90, Math.min(230, parseInt(cfg.darkness) || 170));
        const useDither = Boolean(cfg.dither);
        const bits = new Uint8Array(width * height);

        if (useDither) {
            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    const idx = y * width + x;
                    const oldVal = lum[idx];
                    const newVal = oldVal < threshold ? 0 : 255;
                    bits[idx] = newVal === 0 ? 1 : 0;
                    const err = oldVal - newVal;
                    if (x + 1 < width) lum[idx + 1] += err * 7 / 16;
                    if (y + 1 < height) {
                        if (x > 0) lum[idx + width - 1] += err * 3 / 16;
                        lum[idx + width] += err * 5 / 16;
                        if (x + 1 < width) lum[idx + width + 1] += err * 1 / 16;
                    }
                }
            }
        } else {
            for (let i = 0; i < lum.length; i++) {
                bits[i] = lum[i] < threshold ? 1 : 0;
            }
        }

        // Trim blank white margins at top & bottom to save paper and time
        let topY = 0, botY = height - 1;
        while (topY < height) {
            let hasInk = false;
            for (let x = 0; x < width; x++) { if (bits[topY * width + x]) { hasInk = true; break; } }
            if (hasInk) break;
            topY++;
        }
        while (botY > topY) {
            let hasInk = false;
            for (let x = 0; x < width; x++) { if (bits[botY * width + x]) { hasInk = true; break; } }
            if (hasInk) break;
            botY--;
        }
        const sliceStart = Math.max(0, topY - 4);
        const sliceEnd = Math.min(height, botY + 8);

        // Slice into vertical bands (max 140px per GS v 0 command so low-RAM printers never choke)
        const BAND_H = 140;
        const cmds = [];
        cmds.push(new Uint8Array([0x1B, 0x40])); // ESC @ Initialize
        cmds.push(new Uint8Array([0x1B, 0x61, 0x01])); // Center align

        for (let y0 = sliceStart; y0 < sliceEnd; y0 += BAND_H) {
            const h = Math.min(BAND_H, sliceEnd - y0);
            const band = new Uint8Array(8 + widthBytes * h);
            // GS v 0 m xL xH yL yH
            band[0] = 0x1D; band[1] = 0x76; band[2] = 0x30; band[3] = 0x00;
            band[4] = widthBytes & 0xFF; band[5] = (widthBytes >> 8) & 0xFF;
            band[6] = h & 0xFF; band[7] = (h >> 8) & 0xFF;

            let outPos = 8;
            for (let row = 0; row < h; row++) {
                const y = y0 + row;
                const rowBase = y * width;
                for (let xb = 0; xb < widthBytes; xb++) {
                    let byteVal = 0;
                    for (let bit = 0; bit < 8; bit++) {
                        const x = (xb << 3) + bit;
                        if (x < width && bits[rowBase + x]) {
                            byteVal |= (0x80 >> bit);
                        }
                    }
                    band[outPos++] = byteVal;
                }
            }
            cmds.push(band);
        }
        return concatUint8(cmds);
    }

    async function renderHtmlPageToCanvas(htmlFragment, targetDots, stripExternalImgs = false) {
        const host = document.createElement('div');
        host.id = 'skmBtOffscreenRender';
        const baseFont = targetDots <= 384 ? 19 : 23;
        const titleFont = targetDots <= 384 ? 23 : 28;
        host.style.cssText = `
            position:fixed; left:-99999px; top:0; width:${targetDots}px;
            background:#ffffff !important; color:#000000 !important;
            padding:10px 8px 14px; box-sizing:border-box; z-index:-1;
            font-family:'Battambang','Kantumruy Pro','Nunito',sans-serif !important;
            font-size:${baseFont}px !important; line-height:1.38 !important;
            -webkit-font-smoothing:none;
        `;
        host.innerHTML = `
            <style>
                #skmBtOffscreenRender, #skmBtOffscreenRender * {
                    color:#000000 !important; background-color:transparent !important;
                    border-color:#000000 !important; box-shadow:none !important; text-shadow:none !important;
                    max-width:100% !important;
                }
                #skmBtOffscreenRender h1, #skmBtOffscreenRender h2 { font-size:${titleFont}px !important; font-weight:900 !important; margin:4px 0 !important; }
                #skmBtOffscreenRender h3 { font-size:${baseFont + 2}px !important; font-weight:800 !important; margin:4px 0 !important; }
                #skmBtOffscreenRender table { width:100% !important; border-collapse:collapse !important; }
                #skmBtOffscreenRender td, #skmBtOffscreenRender th { font-size:${baseFont - 2}px !important; padding:3px 2px !important; }
                #skmBtOffscreenRender .print-dashed-line, #skmBtOffscreenRender hr { border:0 !important; border-top:2px dashed #000 !important; margin:7px 0 !important; height:0 !important; }
                #skmBtOffscreenRender img.receipt-logo { max-width:${targetDots <= 384 ? 110 : 140}px !important; max-height:${targetDots <= 384 ? 110 : 140}px !important; object-fit:contain !important; }
                #skmBtOffscreenRender img.receipt-qr, #skmBtOffscreenRender img[src*="bakong"], #skmBtOffscreenRender img[src*="qrserver"] { width:${targetDots <= 384 ? 210 : 250}px !important; height:${targetDots <= 384 ? 210 : 250}px !important; object-fit:contain !important; margin:6px auto !important; display:block !important; }
            </style>
            <div>${htmlFragment}</div>
        `;
        document.body.appendChild(host);

        try {
            // Wait briefly for images (Logo / Bakong KHQR) to settle
            const imgs = Array.from(host.querySelectorAll('img'));
            if (stripExternalImgs) {
                imgs.forEach(im => {
                    const src = String(im.getAttribute('src') || '');
                    if (src.startsWith('http://') || src.startsWith('https://')) im.remove();
                });
            } else {
                imgs.forEach(im => { try { im.crossOrigin = 'anonymous'; } catch (_) {} });
                await Promise.all(imgs.map(im => new Promise(res => {
                    if (im.complete) return res();
                    const tm = setTimeout(res, 2200);
                    im.onload = () => { clearTimeout(tm); res(); };
                    im.onerror = () => { clearTimeout(tm); im.style.display = 'none'; res(); };
                })));
            }

            if (typeof window.html2canvas === 'function') {
                const canvas = await window.html2canvas(host, {
                    scale: 1,
                    width: targetDots,
                    windowWidth: targetDots,
                    backgroundColor: '#ffffff',
                    useCORS: true,
                    allowTaint: false,
                    logging: false
                });
                // Test pixel read (throws if tainted)
                canvas.getContext('2d').getImageData(0, 0, 1, 1);
                return canvas;
            }
            throw new Error('html2canvas unavailable');
        } finally {
            host.remove();
        }
    }

    function buildTrailingCmds(cfg, allowDrawer) {
        const chunks = [];
        const feed = Math.max(1, Math.min(10, parseInt(cfg.feedLines) || 4));
        chunks.push(new Uint8Array([0x1B, 0x64, feed])); // ESC d n (Feed n lines)
        if (cfg.autoCut) {
            chunks.push(new Uint8Array([0x1D, 0x56, 0x42, 0x00])); // GS V 66 0 (Partial cut)
        }
        if (allowDrawer && cfg.openDrawer) {
            chunks.push(new Uint8Array([0x1B, 0x70, 0x00, 0x19, 0xFA])); // ESC p 0 25 250 (Kick cash drawer)
        }
        return concatUint8(chunks);
    }

    function encodeAsciiReceipt(plainText, cfg, allowDrawer) {
        const enc = new TextEncoder();
        const init = new Uint8Array([0x1B, 0x40, 0x1B, 0x61, 0x00]); // ESC @ + Left align
        const body = enc.encode(String(plainText || '') + '\n');
        return concatUint8([init, body, buildTrailingCmds(cfg, allowDrawer)]);
    }

    // =========================================================================
    // PUBLIC PRINT API (HTML RASTER OR PLAIN TEXT)
    // =========================================================================
    async function printHtml(htmlContent, opts = {}) {
        const cfg = loadCfg();
        if (state.isPrinting) {
            btToast('⏳ ម៉ាស៊ីនព្រីន Bluetooth កំពុងព្រីនវិក្កយបត្រមុន សូមរង់ចាំបន្តិច...', true);
            return false;
        }
        const okConn = await ensureConnectedForPrint();
        if (!okConn) {
            btToast('🔵 មិនទាន់ភ្ជាប់ម៉ាស៊ីនព្រីន Bluetooth! ចុចប៊ូតុង «🔵 Bluetooth ព្រីន» ដើម្បីភ្ជាប់ជាមុនសិន។', true);
            return false;
        }

        state.isPrinting = true;
        try {
            const pages = String(htmlContent || '').split('<div class="skm-page-break"></div>').map(s => s.trim()).filter(Boolean);
            const targetDots = Number(cfg.paperMm) === 58 ? 384 : 576;
            const copies = Math.max(1, Math.min(3, parseInt(opts.copies || cfg.copies) || 1));

            btToast(`🖨️ កំពុងបញ្ជូនទៅម៉ាស៊ីនព្រីន Bluetooth (${cfg.paperMm}mm)...`);

            for (let cp = 0; cp < copies; cp++) {
                if (cfg.renderMode === 'ascii' && opts.plainText) {
                    const bytes = encodeAsciiReceipt(opts.plainText, cfg, cp === 0 && Boolean(opts.isPaid));
                    await writeBytes(bytes, cfg);
                    continue;
                }

                for (let pi = 0; pi < pages.length; pi++) {
                    let canvas = null;
                    try {
                        canvas = await renderHtmlPageToCanvas(pages[pi], targetDots, false);
                    } catch (corsErr) {
                        console.warn('BT raster CORS fallback (re-render without cross-origin img):', corsErr);
                        canvas = await renderHtmlPageToCanvas(pages[pi], targetDots, true);
                    }
                    const rasterBytes = canvasToEscPosRasterBands(canvas, cfg);
                    const tail = buildTrailingCmds(cfg, cp === 0 && pi === 0 && Boolean(opts.isPaid));
                    await writeBytes(concatUint8([rasterBytes, tail]), cfg);
                    if (pi + 1 < pages.length) await sleep(220);
                }
            }
            btToast('✅ ព្រីនតាម Bluetooth ESC/POS ជោគជ័យ!');
            return true;
        } catch (err) {
            console.error('Web Bluetooth print error:', err);
            btToast('❌ ព្រីន Bluetooth មិនជោគជ័យ៖ ' + (err?.message || err), true);
            return false;
        } finally {
            state.isPrinting = false;
        }
    }

    async function printTestPage() {
        const cfg = loadCfg();
        const shop = window.shopName || localStorage.getItem(`ks2_${getBranch()}_shop_name`) || 'SKM INTEGRATE POS';
        const nowStr = new Date().toLocaleString('km-KH');
        const html = `
            <div style="text-align:center;">
                <h2>${btEsc(shop)}</h2>
                <div style="font-weight:bold;">🔵 WEB BLUETOOTH ESC/POS TEST</div>
                <div class="print-dashed-line"></div>
                <div style="text-align:left; font-weight:bold;">
                    • ម៉ាស៊ីនព្រីន៖ ${btEsc(state.device?.name || 'BLE Printer')}<br>
                    • ខ្នាតក្រដាស៖ ${cfg.paperMm}mm (${cfg.paperMm === 58 ? '384' : '576'} dots)<br>
                    • ភាសាខ្មែរ៖ ក ខ គ ឃ ង ១២៣៤៥ ៛<br>
                    • តម្លៃសាកល្បង៖ $12.50 (50,000 ៛)<br>
                    • កាលបរិច្ឆេទ៖ ${btEsc(nowStr)}
                </div>
                <div class="print-dashed-line"></div>
                <div style="font-weight:bold;">✅ តេស្តព្រីនជោគជ័យ ១០០%!</div>
            </div>`;
        await printHtml(html, {
            copies: 1,
            isPaid: true,
            plainText: `=== SKM POS BLUETOOTH TEST ===\nPrinter: ${state.device?.name || 'BLE'}\nPaper: ${cfg.paperMm}mm\nStatus: OK 100%\n`
        });
    }

    // =========================================================================
    // BLUETOOTH PRINTER CONTROL MODAL
    // =========================================================================
    function openBtModal() {
        if (!window.isWebBtPrinterEnabled()) {
            return btToast('⛔ មុខងារ Web Bluetooth ត្រូវបានបិទ! សូមបើកក្នុង Admin Settings (Tab 9 ➔ 9.1)។', true);
        }
        let modal = document.getElementById('skmWebBtModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmWebBtModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '100130';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:490px; width:96%;">
                    <div class="modal-header" style="background:linear-gradient(135deg,rgba(59,130,246,0.14),rgba(16,185,129,0.1));">
                        <h2 style="font-size:16.5px; color:#3b82f6;">🔵 ម៉ាស៊ីនព្រីន Bluetooth ESC/POS (58mm / 80mm)</h2>
                        <button type="button" class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmWebBtModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:11px; font-size:12.5px;">
                        <div id="skmBtModalStatusBadge" style="padding:10px 12px; border-radius:11px; border:1px solid; font-weight:900; text-align:center;"></div>

                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                            <button type="button" class="btn btn-primary" style="flex:1.5; padding:10px; font-weight:900; background:#2563eb; border:none;" onclick="window.SKMWebBtPrinter.connect()">🔍 ស្វែងរក &amp; ភ្ជាប់ Bluetooth</button>
                            <button type="button" id="skmBtDisconnectBtn" class="btn btn-danger" style="display:none; padding:10px;" onclick="window.SKMWebBtPrinter.disconnect()">🔌 ផ្តាច់</button>
                        </div>

                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:9px;">
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:4px;">📄 ខ្នាតក្រដាស (Paper Width)</label>
                                <select id="skmBtPaperMm" class="form-control" style="width:100%;">
                                    <option value="58">📄 58mm (384 dots — ម៉ាស៊ីនតូច)</option>
                                    <option value="80">🧾 80mm (576 dots — ម៉ាស៊ីនធំ)</option>
                                </select>
                            </div>
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:4px;">🔤 របៀបព្រីន (Mode)</label>
                                <select id="skmBtRenderMode" class="form-control" style="width:100%;">
                                    <option value="raster">🇰🇭 ខ្មែរច្បាស់ + Logo + KHQR (Raster)</option>
                                    <option value="ascii">⚡ អង់គ្លេសសុទ្ធលឿន (ASCII Text)</option>
                                </select>
                            </div>
                        </div>

                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:9px;">
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:4px;">🖤 កម្រិតខ្មៅ (<span id="skmBtDarkVal">170</span>)</label>
                                <input type="range" id="skmBtDarkness" min="110" max="220" step="5" style="width:100%;" oninput="document.getElementById('skmBtDarkVal').textContent=this.value">
                            </div>
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:4px;">📶 ល្បឿនបាញ់ Bluetooth</label>
                                <select id="skmBtSpeedPreset" class="form-control" style="width:100%;">
                                    <option value="fast">⚡ លឿន (180B / 8ms — ម៉ាស៊ីនថ្មី)</option>
                                    <option value="balanced">✅ ស្តង់ដារ (100B / 14ms — ណែនាំ)</option>
                                    <option value="safe">🛡️ ស្ថិរភាពខ្ពស់ (20B / 18ms — ម៉ាស៊ីនតូច)</option>
                                </select>
                            </div>
                        </div>

                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:9px;">
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:4px;">↕️ រុញក្រដាសចុងបញ្ចប់ (Feed Lines)</label>
                                <input type="number" id="skmBtFeedLines" min="1" max="10" class="form-control" style="width:100%;">
                            </div>
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:4px;">📋 ចំនួនច្បាប់ (Copies)</label>
                                <select id="skmBtCopies" class="form-control" style="width:100%;">
                                    <option value="1">1 ច្បាប់</option>
                                    <option value="2">2 ច្បាប់</option>
                                </select>
                            </div>
                        </div>

                        <div style="display:flex; flex-direction:column; gap:6px; padding:9px 11px; border-radius:10px; background:rgba(15,23,42,0.06); border:1px solid var(--border);">
                            <label style="display:flex; align-items:center; gap:7px; cursor:pointer; font-weight:700;">
                                <input type="checkbox" id="skmBtAutoCut" style="width:16px; height:16px; accent-color:#10b981;">
                                <span>✂️ កាត់ក្រដាសស្វ័យប្រវត្តិ (Auto-Cut សម្រាប់ម៉ាស៊ីន 80mm)</span>
                            </label>
                            <label style="display:flex; align-items:center; gap:7px; cursor:pointer; font-weight:700;">
                                <input type="checkbox" id="skmBtOpenDrawer" style="width:16px; height:16px; accent-color:#10b981;">
                                <span>💵 បើកកេសលុយអូតូពេលគិតលុយរួច (Cash Drawer Kick)</span>
                            </label>
                            <label style="display:flex; align-items:center; gap:7px; cursor:pointer; font-weight:700;">
                                <input type="checkbox" id="skmBtDither" style="width:16px; height:16px; accent-color:#10b981;">
                                <span>🖼️ បើក Dithering (សម្រាប់ Logo រូបថត — បិទ = អក្សរខ្មែរ និង QR ច្បាស់ជាង)</span>
                            </label>
                        </div>

                        <div style="font-size:11px; color:var(--text-muted); line-height:1.45; background:rgba(245,158,11,0.08); border:1px dashed rgba(245,158,11,0.4); padding:8px 10px; border-radius:9px;">
                            💡 <b>ចំណាំ៖</b> Web Bluetooth ដំណើរការលើ <b>Google Chrome Android (HTTPS)</b> ជាមួយម៉ាស៊ីនព្រីន BLE (Bluetooth 4.0+) ដូចជា Xprinter, Gprinter, Goojprt, MTP-2/3 ។ បើម៉ាស៊ីន Bluetooth 2.0 ចាស់ខ្លាំង (រកមិនឃើញក្នុង Chrome) សូមជ្រើសម៉ូដ <b>RawBT</b> ក្នុង Admin Settings ជំនួស។
                        </div>

                        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:2px;">
                            <button type="button" class="btn btn-outline" style="flex:1; font-weight:800;" onclick="window.SKMWebBtPrinter.saveFormAndTest()">🧪 ព្រីនសាកល្បង</button>
                            <button type="button" class="btn btn-success" style="flex:1.4; font-weight:900;" onclick="window.SKMWebBtPrinter.saveForm(true)">💾 រក្សាទុកការកំណត់</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        const cfg = loadCfg();
        document.getElementById('skmBtPaperMm').value = String(cfg.paperMm || 80);
        document.getElementById('skmBtRenderMode').value = cfg.renderMode || 'raster';
        document.getElementById('skmBtDarkness').value = String(cfg.darkness || 170);
        document.getElementById('skmBtDarkVal').textContent = String(cfg.darkness || 170);
        const sp = cfg.chunkBytes >= 160 ? 'fast' : (cfg.chunkBytes <= 32 ? 'safe' : 'balanced');
        document.getElementById('skmBtSpeedPreset').value = sp;
        document.getElementById('skmBtFeedLines').value = String(cfg.feedLines || 4);
        document.getElementById('skmBtCopies').value = String(cfg.copies || 1);
        document.getElementById('skmBtAutoCut').checked = cfg.autoCut !== false;
        document.getElementById('skmBtOpenDrawer').checked = cfg.openDrawer === true;
        document.getElementById('skmBtDither').checked = cfg.dither === true;

        updateUiStatus();
        modal.style.display = 'flex';
    }

    function saveForm(closeAfter = false) {
        const sp = document.getElementById('skmBtSpeedPreset')?.value || 'balanced';
        const chunkBytes = sp === 'fast' ? 180 : (sp === 'safe' ? 20 : 100);
        const chunkDelayMs = sp === 'fast' ? 8 : (sp === 'safe' ? 18 : 14);
        saveCfg({
            paperMm: parseInt(document.getElementById('skmBtPaperMm')?.value) || 80,
            renderMode: document.getElementById('skmBtRenderMode')?.value || 'raster',
            darkness: parseInt(document.getElementById('skmBtDarkness')?.value) || 170,
            chunkBytes,
            chunkDelayMs,
            feedLines: Math.max(1, Math.min(10, parseInt(document.getElementById('skmBtFeedLines')?.value) || 4)),
            copies: Math.max(1, Math.min(2, parseInt(document.getElementById('skmBtCopies')?.value) || 1)),
            autoCut: Boolean(document.getElementById('skmBtAutoCut')?.checked),
            openDrawer: Boolean(document.getElementById('skmBtOpenDrawer')?.checked),
            dither: Boolean(document.getElementById('skmBtDither')?.checked)
        });
        btToast('✅ រក្សាទុកការកំណត់ Bluetooth Printer រួចរាល់!');
        if (closeAfter) {
            const m = document.getElementById('skmWebBtModal');
            if (m) m.style.display = 'none';
        }
    }

    async function saveFormAndTest() {
        saveForm(false);
        if (!isConnected()) {
            const ok = await connectPrinter();
            if (!ok) return;
        }
        await printTestPage();
    }

    // =========================================================================
    // MOUNT TOOLBAR BUTTON (100% GATED BY isWebBtPrinterEnabled())
    // =========================================================================
    function syncWebBtToolbar() {
        const on = window.isWebBtPrinterEnabled();
        const advBar = document.getElementById('skmPosAdvancedBar');
        let btn = document.getElementById('skmWebBtPosBtn');
        if (!on) {
            if (btn) btn.style.display = 'none';
            return;
        }
        if (advBar) {
            if (!btn) {
                btn = document.createElement('button');
                btn.id = 'skmWebBtPosBtn';
                btn.type = 'button';
                btn.className = 'btn btn-outline';
                btn.style.cssText = 'padding:6px 10px; font-size:12px; font-weight:800;';
                btn.onclick = () => openBtModal();
                advBar.appendChild(btn);
            }
            btn.style.display = 'inline-flex';
            advBar.style.display = 'flex';
            updateUiStatus();
        }
    }

    function hookToolbarSync() {
        if (typeof window.syncAdvancedPosButtons === 'function' && !window.syncAdvancedPosButtons.__skmWebBtHooked) {
            const _orig = window.syncAdvancedPosButtons;
            window.syncAdvancedPosButtons = function () {
                const r = _orig.apply(this, arguments);
                syncWebBtToolbar();
                return r;
            };
            window.syncAdvancedPosButtons.__skmWebBtHooked = true;
        }
    }

    window.SKMWebBtPrinter = {
        isEnabled: () => window.isWebBtPrinterEnabled(),
        isConnected,
        connect: connectPrinter,
        disconnect: disconnectPrinter,
        openModal: openBtModal,
        printHtml,
        printTestPage,
        saveForm,
        saveFormAndTest,
        getConfig: loadCfg
    };

    function bootWebBt() {
        hookToolbarSync();
        syncWebBtToolbar();
        setTimeout(() => { hookToolbarSync(); syncWebBtToolbar(); }, 1000);
        setTimeout(() => { hookToolbarSync(); syncWebBtToolbar(); }, 2600);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootWebBt);
    else bootWebBt();
})();
