/**
 * ============================================================================
 * SKM INTEGRATE POS — MOBILE SPEED SUITE v12.29
 * File: pos_mobile_speed_suite.js (Root Folder — alongside pos_pharmacy_pro.js)
 * STRICT DEFAULT OFF FOR ALL BRANCHES!
 * Single Source of Truth: Admin Settings -> Tab 9 -> 9.1 `proFeatures.mobileSpeedSuite === true`
 * Zero DOM changes & Zero Supabase Egress when OFF.
 *
 * 4 High-Speed Mobile & Back-Office Modules (+ Loyverse 1-Click Migrator):
 *   [1] 📷 Live Camera Barcode Scanner (Continuous Mode, Flash/Torch, Front/Rear, Auto-Create New Product)
 *   [2] 📸 Instant 1:1 Live Camera Photo (~12KB WebP 360px, 1-Yr Cache) + Rapid Batch Photo + 0KB Color Tile
 *   [3] 💵 Smart Checkout Tender + Payment Methods + Split Payment (Cash / ABA / ACLEDA / Card / Split)
 *   [4] 📊 Back-Office Reports (Inventory Valuation, Sales by Payment / Category / Employee) + 📥 Import Loyverse CSV
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_MOBILE_SPEED_READY__) return;
    window.__SKM_MOBILE_SPEED_READY__ = true;

    const getBranch = () => (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
    const getPF = () => (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
    const isMgrOrAdmin = () => {
        const r = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
        return r === 'admin' || r === 'manager';
    };

    window.isMobileSpeedEnabled = function () {
        return getPF().mobileSpeedSuite === true;
    };

    const msEsc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const msEscJs = (s) => msEsc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' '));
    const msToast = (msg, err = false) => {
        if (typeof window.showToast === 'function') window.showToast(msg, Boolean(err));
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    };

    const MS_MODAL_IDS = ['skmMsScannerModal', 'skmMsPhotoModal', 'skmMsInvQuickModal', 'skmMsReportsModal'];
    function openMsModalWithBack(id) {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.add('open');
        try {
            if (!history.state || history.state.skmMsModal !== id) {
                history.pushState({ skmMsModal: id }, '');
            }
        } catch (_) {}
    }

    window.addEventListener('popstate', () => {
        for (let i = MS_MODAL_IDS.length - 1; i >= 0; i--) {
            const id = MS_MODAL_IDS[i];
            const el = document.getElementById(id);
            if (el && el.classList.contains('open')) {
                if (id === 'skmMsScannerModal' && typeof window.closeMsBarcodeScanner === 'function') window.closeMsBarcodeScanner();
                else if (id === 'skmMsPhotoModal' && typeof window.closeMsPhotoCamera === 'function') window.closeMsPhotoCamera();
                else el.classList.remove('open');
                return;
            }
        }
    });

    // Auto-stop cameras on tab hide / screen lock to prevent battery drain & hardware lock
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            try { if (typeof stopBarcodeCamera === 'function') stopBarcodeCamera(); } catch (_) {}
            try { if (typeof stopSnapCamera === 'function') stopSnapCamera(); } catch (_) {}
            const sm = document.getElementById('skmMsScannerModal');
            if (sm && sm.classList.contains('open')) sm.classList.remove('open');
            const pm = document.getElementById('skmMsPhotoModal');
            if (pm && pm.classList.contains('open')) pm.classList.remove('open');
        }
    });
    window.addEventListener('pagehide', () => {
        try { if (typeof stopBarcodeCamera === 'function') stopBarcodeCamera(); } catch (_) {}
        try { if (typeof stopSnapCamera === 'function') stopSnapCamera(); } catch (_) {}
    });

    // Inject lightweight self-contained CSS (safe even before style.css is updated)
    function ensureMsStyles() {
        if (document.getElementById('skmMsStyles')) return;
        const st = document.createElement('style');
        st.id = 'skmMsStyles';
        st.textContent = `
            .skm-ms-modal-bg { display:none; position:fixed; inset:0; z-index:100120; background:rgba(2,6,23,0.84); justify-content:center; align-items:center; padding:12px; font-family:'Kantumruy Pro','Battambang','Nunito',sans-serif; }
            .skm-ms-modal-bg.open { display:flex; }
            .skm-ms-box { background:var(--bg-card,#0f172a); color:var(--text-main,#f8fafc); width:100%; max-width:520px; max-height:92vh; border-radius:20px; border:1px solid var(--border,rgba(148,163,184,0.28)); box-shadow:0 20px 50px rgba(0,0,0,0.5); display:flex; flex-direction:column; overflow:hidden; }
            .skm-ms-box.wide { max-width:960px; }
            .skm-ms-head { padding:12px 16px; display:flex; justify-content:space-between; align-items:center; gap:8px; border-bottom:1px solid var(--border,rgba(148,163,184,0.2)); background:rgba(16,185,129,0.08); }
            .skm-ms-body { padding:12px 16px; overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:9px; }
            .skm-ms-stage { position:relative; width:100%; aspect-ratio:4/3; background:#000; border-radius:14px; overflow:hidden; display:flex; align-items:center; justify-content:center; contain:strict; }
            .skm-ms-stage.square { aspect-ratio:1/1; max-width:340px; margin:0 auto; }
            .skm-ms-stage video { width:100%; height:100%; object-fit:cover; transform-origin:center center; will-change:transform; }
            @keyframes skmMsLaserGpu { 0%, 100% { transform: translateY(-28px); } 50% { transform: translateY(28px); } }
            .skm-ms-reticle { position:absolute; z-index:6; width:82%; height:48%; border:2.5px solid #10b981; border-radius:12px; background:rgba(16,185,129,0.04); pointer-events:none; display:flex; align-items:center; justify-content:center; }
            .skm-ms-reticle::after { content:''; width:92%; height:2.5px; border-radius:2px; background:#ef4444; box-shadow:0 0 8px rgba(239,68,68,0.9); will-change:transform; animation:skmMsLaserGpu 1.9s ease-in-out infinite; }
            #skmMsScanHtml5Box { position:relative; width:100%; height:100%; overflow:hidden; }
            #skmMsScanHtml5Box video { width:100% !important; height:100% !important; object-fit:cover !important; display:block; }
            #skmMsScanHtml5Box #qr-shaded-region { display:none !important; }
            .skm-ms-square-guide { position:absolute; inset:10%; border:2px dashed rgba(255,255,255,0.85); border-radius:14px; pointer-events:none; }
            .skm-ms-zoom-btn.active { background:#10b981 !important; color:#fff !important; border-color:#10b981 !important; }
            .skm-ms-pill-row { display:flex; flex-wrap:wrap; gap:6px; justify-content:center; }
            .skm-ms-pay-btn { flex:1; min-width:74px; padding:8px 6px; border-radius:10px; border:1.5px solid var(--border,rgba(148,163,184,0.35)); background:var(--bg-input,rgba(15,23,42,0.06)); color:var(--text-main,inherit); font-size:12px; font-weight:800; cursor:pointer; transition:0.15s; text-align:center; }
            .skm-ms-pay-btn.active { background:#10b981 !important; color:#fff !important; border-color:#10b981 !important; box-shadow:0 4px 12px rgba(16,185,129,0.3); }
            .skm-ms-tender-btn { padding:7px 10px; border-radius:9px; border:1px solid rgba(56,189,248,0.45); background:rgba(56,189,248,0.1); color:#0284c7; font-size:12.5px; font-weight:900; cursor:pointer; transition:0.15s; }
            .skm-ms-tender-btn:hover { background:#0284c7; color:#fff; }
            .skm-ms-kpi-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(165px,1fr)); gap:9px; }
            .skm-ms-kpi { padding:11px 13px; border-radius:12px; border:1px solid var(--border,rgba(148,163,184,0.25)); background:rgba(15,23,42,0.04); }
            .skm-ms-tbl { width:100%; border-collapse:collapse; font-size:12.5px; }
            .skm-ms-tbl th, .skm-ms-tbl td { padding:8px 9px; border-bottom:1px solid var(--border,rgba(148,163,184,0.18)); text-align:left; }
            .skm-ms-tbl th { font-weight:900; color:var(--primary,#0ea5e9); background:rgba(15,23,42,0.04); position:sticky; top:0; }
            body.skm-compact-pos-grid .pos-products { grid-template-columns:repeat(auto-fill,minmax(118px,1fr)) !important; gap:8px !important; }
            body.skm-compact-pos-grid .pos-item-img-container { height:92px !important; }
            body.skm-compact-pos-grid .pos-item-name { font-size:11.5px !important; line-height:1.2 !important; }
            body.skm-compact-pos-grid .pos-item-price { font-size:12.5px !important; }
            @keyframes skmMsInvHitFlash { 0% { box-shadow:0 0 0 0 rgba(16,185,129,0.85); background:rgba(16,185,129,0.22); } 70% { box-shadow:0 0 0 8px rgba(16,185,129,0); background:rgba(16,185,129,0.12); } 100% { box-shadow:0 0 0 0 rgba(16,185,129,0); } }
            .skm-ms-inv-hit { outline:2.5px solid #10b981 !important; outline-offset:-2px; animation:skmMsInvHitFlash 1.4s ease-out 2; }
            .skm-ms-quick-card { display:flex; flex-direction:column; gap:10px; }
            .skm-ms-qrow { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; }
            .skm-ms-qgrid { display:grid; grid-template-columns:repeat(4,1fr); gap:6px; }
            .skm-ms-qbtn { padding:8px 4px; border-radius:9px; border:1px solid var(--border,rgba(148,163,184,0.35)); background:var(--bg-input,rgba(15,23,42,0.12)); color:var(--text-main,inherit); font-size:13px; font-weight:900; cursor:pointer; transition:0.15s; text-align:center; }
            .skm-ms-qbtn:hover { border-color:#10b981; background:rgba(16,185,129,0.16); }
            .skm-ms-clear-btn { height:42px; width:38px; padding:0; border-radius:8px; border:1px solid var(--border,rgba(148,163,184,0.35)); background:rgba(239,68,68,0.10); color:#ef4444; font-size:15px; font-weight:900; cursor:pointer; flex-shrink:0; display:none; align-items:center; justify-content:center; }
            .skm-ms-clear-btn:hover { background:#ef4444; color:#fff; }
        `;
        document.head.appendChild(st);
    }

    // Helper: compress canvas -> WebP (~10-16KB @ 360x360) and upload to Supabase with 1-year Cache-Control!
    async function compressAndUploadSquareImage(canvas, targetPx = 360, quality = 0.66) {
        const sq = document.createElement('canvas');
        sq.width = targetPx;
        sq.height = targetPx;
        const ctx = sq.getContext('2d');
        const sw = canvas.width, sh = canvas.height;
        const side = Math.min(sw, sh);
        const sx = Math.floor((sw - side) / 2);
        const sy = Math.floor((sh - side) / 2);
        ctx.drawImage(canvas, sx, sy, side, side, 0, 0, targetPx, targetPx);

        const blobObj = await new Promise((resolve) => {
            sq.toBlob((b) => {
                if (b && b.type === 'image/webp') return resolve({ blob: b, mime: 'image/webp', ext: 'webp' });
                sq.toBlob((jb) => resolve({ blob: jb, mime: 'image/jpeg', ext: 'jpg' }), 'image/jpeg', quality);
            }, 'image/webp', quality);
        });
        const kb = blobObj.blob ? Math.max(1, Math.round(blobObj.blob.size / 1024)) : 12;

        let cloudErrMsg = '';
        if (window.supabaseClient && navigator.onLine && blobObj.blob) {
            try {
                const br = getBranch();
                const path = `products/${br}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${blobObj.ext}`;
                const { error } = await window.supabaseClient.storage
                    .from('shop_assets')
                    .upload(path, blobObj.blob, { contentType: blobObj.mime, cacheControl: '31536000', upsert: true });
                if (!error) {
                    const { data } = window.supabaseClient.storage.from('shop_assets').getPublicUrl(path);
                    if (data && data.publicUrl) return { url: data.publicUrl, kb, cloud: true, cloudErr: '' };
                } else {
                    cloudErrMsg = error.message || String(error);
                    console.warn('Supabase Storage shop_assets upload error:', cloudErrMsg);
                }
            } catch (e) {
                cloudErrMsg = e?.message || String(e);
                console.warn('Cloud image upload fallback to local WebP:', cloudErrMsg);
            }
        }
        // Compact fallback if Storage bucket/policy isn't enabled yet (~6-10 KB WebP)
        const fbCanvas = document.createElement('canvas');
        fbCanvas.width = 300; fbCanvas.height = 300;
        fbCanvas.getContext('2d').drawImage(sq, 0, 0, 300, 300);
        let dataUrl = '';
        try {
            const w = fbCanvas.toDataURL('image/webp', 0.56);
            dataUrl = (w && w.startsWith('data:image/webp')) ? w : fbCanvas.toDataURL('image/jpeg', 0.56);
        } catch (e) {
            dataUrl = fbCanvas.toDataURL('image/jpeg', 0.56);
        }
        const localKb = Math.max(1, Math.round((dataUrl.length * 0.75) / 1024));
        return { url: dataUrl, kb: localKb, cloud: false, cloudErr: cloudErrMsg };
    }

    // 0KB Color Tile SVG generator (tiny ~220-byte inline SVG, 0 KB Supabase Storage!)
    const COLOR_TILE_SWATCHES = [
        ['#0ea5e9', 'ខៀវ'], ['#10b981', 'បៃតង'], ['#f59e0b', 'លឿងទុំ'],
        ['#ef4444', 'ក្រហម'], ['#8b5cf6', 'ស្វាយ'], ['#ec4899', 'ផ្កាឈូក'],
        ['#0f766e', 'បៃតងចាស់'], ['#475569', 'ប្រផេះ']
    ];
    function makeColorTileDataUri(bgHex, labelText) {
        const clean = String(labelText || 'SKM').trim().slice(0, 6);
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><rect width="180" height="180" rx="18" fill="${bgHex}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="34" font-weight="800">${clean.replace(/[<>&"]/g, '')}</text></svg>`;
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    // =========================================================================
    // [1] 📷 LIVE CAMERA BARCODE SCANNER (v12.27: PC + iPhone + iPad + Android Bulletproof Engine)
    // =========================================================================
    let scanStream = null;
    let scanLoopTimer = null;
    let scanHtml5Instance = null;
    let scanDetector = null;
    let scanSnapDetector = null;
    let scanEngineName = '';
    let scanTargetMode = 'pos'; // 'pos' | 'inventory' | 'product_modal'
    let scanFacing = 'environment';
    let scanDeviceIds = [];
    let scanDeviceIdx = 0;
    let scanZoomLevel = 1.0;
    let scanTorchOn = false;
    let scanLastCode = '';
    let scanLastTs = 0;
    let scanBusy = false;
    let scanSessionSeq = 0;
    let scanTickCount = 0;
    const scanCropCanvas = document.createElement('canvas');
    const scanCropCtx = scanCropCanvas.getContext('2d', { willReadFrequently: true });

    const isIOSDevice = () => /iPhone|iPad|iPod/i.test(navigator.userAgent || '')
        || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isMobileDevice = () => isIOSDevice() || /Android|Mobile/i.test(navigator.userAgent || '');

    const LIVE_SCAN_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'];
    const FULL_SCAN_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code', 'data_matrix'];

    // Releases camera & timers WITHOUT invalidating scanSessionSeq (safe during fallback transitions!)
    function releaseScanMediaOnly() {
        scanBusy = false;
        if (scanLoopTimer) { clearTimeout(scanLoopTimer); scanLoopTimer = null; }
        if (scanHtml5Instance) {
            try { scanHtml5Instance.stop().catch(() => {}); } catch (e) {}
            try { scanHtml5Instance.clear(); } catch (e) {}
            scanHtml5Instance = null;
        }
        if (scanStream) {
            scanStream.getTracks().forEach(t => { try { t.stop(); } catch (e) {} });
            scanStream = null;
        }
        scanTorchOn = false;
        const vid = document.getElementById('skmMsScanVideo');
        if (vid) { vid.srcObject = null; vid.style.transform = ''; }
    }

    function stopBarcodeCamera() {
        scanSessionSeq++;
        releaseScanMediaOnly();
    }

    window.closeMsBarcodeScanner = function () {
        stopBarcodeCamera();
        const m = document.getElementById('skmMsScannerModal');
        if (m) m.classList.remove('open');
    };

    // Smart Barcode Normalizer: handles raw, GS1 (01)GTIN14 + (17)YYMMDD, EAN-13 <-> UPC-A leading zero, dashes & spaces
    function extractBarcodeSearchProfile(rawCode) {
        const cleaned = String(rawCode || '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
        const expiry = typeof extractExpiryFromBarcodeText === 'function' ? extractExpiryFromBarcodeText(cleaned) : '';
        const cands = new Set();
        const addC = (v) => {
            const s = String(v || '').trim();
            if (!s) return;
            const low = s.toLowerCase();
            cands.add(low);
            const compact = low.replace(/[\s\-]+/g, '');
            if (compact) cands.add(compact);
            // UPC-A (12 digits) <-> EAN-13 (13 digits with leading 0) <-> GTIN-14 (leading 00)
            if (/^\d{13}$/.test(compact) && compact.startsWith('0')) cands.add(compact.slice(1));
            if (/^\d{12}$/.test(compact)) cands.add('0' + compact);
            if (/^\d{14}$/.test(compact) && compact.startsWith('0')) {
                cands.add(compact.slice(1));
                if (compact.startsWith('00')) cands.add(compact.slice(2));
            }
        };

        addC(cleaned);
        let primaryCode = cleaned;

        // Extract GS1 GTIN from (01)0885... or 01<14digits>17<6digits>...
        const gs1Gtin = cleaned.match(/(?:\(01\)|^01)(\d{14})/);
        if (gs1Gtin) {
            const gtin14 = gs1Gtin[1];
            addC(gtin14);
            primaryCode = gtin14.startsWith('0') ? gtin14.slice(1) : gtin14;
            addC(primaryCode);
        } else if (/[\r\n]/.test(cleaned)) {
            const lines = cleaned.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
            const gtinLine = cleaned.match(/(?:gtin|ean|upc|barcode)[^0-9]*([0-9]{8,18})/i);
            primaryCode = gtinLine ? gtinLine[1] : (lines[0] || cleaned);
            addC(primaryCode);
        }

        return { raw: cleaned, primaryCode, expiry, candidates: Array.from(cands) };
    }

    function findInventoryMatchesByBarcode(rawCode) {
        const prof = extractBarcodeSearchProfile(rawCode);
        const candSet = new Set(prof.candidates);
        const inv = Array.isArray(window.inventory) ? window.inventory : [];
        const matches = inv.filter(p => {
            if (!p) return false;
            const fields = [p.customId, p.id, p.barcode].filter(Boolean);
            for (const f of fields) {
                const rawF = String(f).trim().toLowerCase();
                if (!rawF) continue;
                if (candSet.has(rawF)) return true;
                const compactF = rawF.replace(/[\s\-]+/g, '');
                if (compactF && candSet.has(compactF)) return true;
                if (/^\d{13}$/.test(compactF) && compactF.startsWith('0') && candSet.has(compactF.slice(1))) return true;
                if (/^\d{12}$/.test(compactF) && candSet.has('0' + compactF)) return true;
            }
            return false;
        });
        return { prof, matches };
    }

    function openProductEditById(prodId) {
        const sid = String(prodId || '');
        if (!sid) return;
        if (typeof window.editProduct === 'function') {
            window.editProduct(sid);
            return;
        }
        const container = document.getElementById('productGridContainer');
        const editBtn = container && Array.from(container.querySelectorAll('button[onclick]')).find(b => {
            const oc = String(b.getAttribute('onclick') || '');
            return oc.includes(sid) && /edit|openProductModal/i.test(oc);
        });
        if (editBtn) editBtn.click();
    }

    function highlightLocatedInventoryItem(prodId) {
        const container = document.getElementById('productGridContainer');
        if (!container) return;
        const safeId = String(prodId || '');
        let targetEl = null;
        if (safeId) {
            const btn = Array.from(container.querySelectorAll('[onclick]')).find(el => String(el.getAttribute('onclick') || '').includes(safeId));
            if (btn) targetEl = btn.closest('tr, .product-card, .inv-card, .card') || btn.parentElement;
        }
        if (!targetEl) {
            targetEl = container.querySelector('tbody tr') || container.querySelector('.product-card, .inv-card, .card');
        }
        if (targetEl) {
            targetEl.classList.remove('skm-ms-inv-hit');
            void targetEl.offsetWidth;
            targetEl.classList.add('skm-ms-inv-hit');
            try { targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) {}
            setTimeout(() => targetEl && targetEl.classList.remove('skm-ms-inv-hit'), 3200);
        }
    }

    function formatExpiryChip(expStr) {
        if (!expStr) return '<span style="font-size:11px; color:var(--text-muted);">មិនទាន់ដាក់ថ្ងៃផុតកំណត់</span>';
        const dObj = new Date(expStr);
        if (isNaN(dObj.getTime())) return `<span style="font-size:11px;">📅 ${msEsc(expStr)}</span>`;
        const diff = Math.ceil((new Date(expStr + 'T23:59:59').getTime() - Date.now()) / 86400000);
        const dmy = typeof window.formatDateDMY === 'function' ? window.formatDateDMY(expStr) : expStr;
        if (diff < 0) return `<span style="font-size:11px; font-weight:900; color:#ef4444; background:rgba(239,68,68,0.14); padding:2px 7px; border-radius:6px;">❌ ផុតកំណត់ (${dmy})</span>`;
        if (diff <= 30) return `<span style="font-size:11px; font-weight:900; color:#f59e0b; background:rgba(245,158,11,0.15); padding:2px 7px; border-radius:6px;">⚠️ ជិតផុត (${dmy} • សល់ ${diff} ថ្ងៃ)</span>`;
        return `<span style="font-size:11px; font-weight:800; color:#10b981; background:rgba(16,185,129,0.12); padding:2px 7px; border-radius:6px;">📅 ${dmy}</span>`;
    }

    // Quick Scanned Item Card (Instant Stock +/-, Quick Price, Photo, Full Edit, Scan Next)
    window.openMsInvQuickCard = function (prodOrList, scannedCode = '') {
        ensureMsStyles();
        let m = document.getElementById('skmMsInvQuickModal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'skmMsInvQuickModal';
            m.className = 'skm-ms-modal-bg';
            m.onclick = (e) => { if (e.target === m) m.classList.remove('open'); };
            document.body.appendChild(m);
        }

        const isMulti = Array.isArray(prodOrList);
        if (isMulti) {
            m.innerHTML = `
                <div class="skm-ms-box" style="max-width:480px;">
                    <div class="skm-ms-head">
                        <strong style="font-size:15px; color:#f59e0b;">⚠️ បាកូដស្ទួន (${prodOrList.length} មុខ) — ជ្រើសមុខទំនិញ៖</strong>
                        <button type="button" class="btn btn-outline" style="padding:3px 9px; border:none; font-size:17px;" onclick="document.getElementById('skmMsInvQuickModal').classList.remove('open')">✕</button>
                    </div>
                    <div class="skm-ms-body">
                        <div style="font-size:12px; color:var(--text-muted);">កូដស្កេន៖ <b>${msEsc(scannedCode)}</b></div>
                        <div style="display:flex; flex-direction:column; gap:7px;">
                            ${prodOrList.map(p => `
                                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:9px 11px; border-radius:11px; border:1px solid var(--border); background:rgba(15,23,42,0.08); cursor:pointer;" onclick="window._skmPickDupInvItem('${msEscJs(p.id)}')">
                                    <div style="min-width:0; flex:1;">
                                        <div style="font-weight:900; font-size:13.5px;">${msEsc(p.name)}</div>
                                        <div style="font-size:11.5px; color:var(--text-muted);">${msEsc(p.category || 'ទូទៅ')} • $${Number(p.price || 0).toFixed(2)} • ស្តុក៖ <b>${p.qty ?? 0}</b></div>
                                    </div>
                                    <span class="btn btn-success" style="padding:5px 10px; font-size:11.5px;">បើក</span>
                                </div>
                            `).join('')}
                        </div>
                        <button type="button" class="btn btn-outline" style="width:100%; justify-content:center;" onclick="document.getElementById('skmMsInvQuickModal').classList.remove('open'); window.openMsBarcodeScanner('inventory');">📷 ស្កេនមុខបន្ទាប់</button>
                    </div>
                </div>`;
            openMsModalWithBack('skmMsInvQuickModal');
            return;
        }

        const p = prodOrList;
        if (!p) return;
        const canEditPrice = isMgrOrAdmin();
        const curQty = parseInt(p.qty) || 0;
        const curPrice = parseFloat(p.price) || 0;
        const curCost = parseFloat(p.cost) || 0;
        const imgSrc = p.image || window.SKM_IMG_FALLBACK || 'https://placehold.co/120?text=No+Img';

        m.innerHTML = `
            <div class="skm-ms-box" style="max-width:450px;">
                <div class="skm-ms-head">
                    <strong style="font-size:15px; color:#10b981;">📦 រកឃើញទំនិញក្នុងស្តុក (Quick Action)</strong>
                    <button type="button" class="btn btn-outline" style="padding:3px 9px; border:none; font-size:17px;" onclick="document.getElementById('skmMsInvQuickModal').classList.remove('open')">✕</button>
                </div>
                <div class="skm-ms-body skm-ms-quick-card">
                    <div style="display:flex; gap:12px; align-items:center;">
                        <img src="${msEsc(imgSrc)}" onerror="this.onerror=null;this.src='https://placehold.co/120?text=Img';" style="width:68px; height:68px; border-radius:12px; object-fit:cover; border:1.5px solid var(--border); flex-shrink:0; background:#fff;">
                        <div style="min-width:0; flex:1;">
                            <div style="font-size:15px; font-weight:900; line-height:1.3; word-break:break-word;">${msEsc(p.name)}</div>
                            <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">កូដ៖ <b>${msEsc(p.customId || p.id)}</b> • ${msEsc(p.category || 'ទូទៅ')}</div>
                            <div style="margin-top:4px;">${formatExpiryChip(p.expiry)}</div>
                        </div>
                    </div>

                    <input type="hidden" id="skmMsQProdId" value="${msEsc(p.id)}">
                    <div style="display:grid; grid-template-columns:${canEditPrice ? '1fr 1fr' : '1fr'}; gap:8px; padding:10px; border-radius:12px; background:rgba(16,185,129,0.07); border:1px solid rgba(16,185,129,0.28);">
                        <div>
                            <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:4px;">📦 ចំនួនស្តុក (${msEsc(p.unit || 'ឯកតា')})៖</label>
                            <input id="skmMsQQtyInp" type="number" class="form-control" value="${curQty}" style="width:100%; text-align:center; font-size:20px; font-weight:900; height:42px;" onkeydown="if(event.key==='Enter') window.saveMsInvQuickCard()">
                        </div>
                        ${canEditPrice ? `
                        <div>
                            <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:4px;">💵 តម្លៃលក់ ($) <small style="opacity:0.7;">(ដើម $${curCost.toFixed(2)})</small>៖</label>
                            <input id="skmMsQPriceInp" type="number" step="0.05" min="0" class="form-control" value="${curPrice.toFixed(2)}" style="width:100%; text-align:center; font-size:20px; font-weight:900; height:42px; color:#10b981;" onkeydown="if(event.key==='Enter') window.saveMsInvQuickCard()">
                        </div>` : ''}
                    </div>

                    <div class="skm-ms-qgrid">
                        <button type="button" class="skm-ms-qbtn" style="color:#ef4444;" onclick="window.nudgeMsQuickQty(-1)">-1</button>
                        <button type="button" class="skm-ms-qbtn" style="color:#10b981;" onclick="window.nudgeMsQuickQty(1)">+1</button>
                        <button type="button" class="skm-ms-qbtn" style="color:#10b981;" onclick="window.nudgeMsQuickQty(5)">+5</button>
                        <button type="button" class="skm-ms-qbtn" style="color:#10b981;" onclick="window.nudgeMsQuickQty(10)">+10</button>
                    </div>

                    <button type="button" id="skmMsQSaveBtn" class="btn btn-success" style="width:100%; padding:11px; font-size:14px; font-weight:900; justify-content:center;" onclick="window.saveMsInvQuickCard()">💾 រក្សាទុកស្តុក & តម្លៃភ្លាម (Sync Cloud)</button>

                    <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px;">
                        <button type="button" class="btn btn-outline" style="padding:8px 4px; font-size:12px; justify-content:center;" onclick="window._skmQFullEdit('${msEscJs(p.id)}')">✏️ កែលម្អិត</button>
                        <button type="button" class="btn btn-outline" style="padding:8px 4px; font-size:12px; justify-content:center; border-color:#10b981; color:#10b981;" onclick="window._skmQSnapPhoto('${msEscJs(p.id)}')">📸 ថតរូប</button>
                        <button type="button" class="btn btn-primary" style="padding:8px 4px; font-size:12px; justify-content:center;" onclick="document.getElementById('skmMsInvQuickModal').classList.remove('open'); window.openMsBarcodeScanner('inventory');">📷 ស្កេនបន្ត</button>
                    </div>
                </div>
            </div>`;
        openMsModalWithBack('skmMsInvQuickModal');
    };

    window._skmPickDupInvItem = function (id) {
        const prod = (window.inventory || []).find(p => p && String(p.id) === String(id));
        if (prod) {
            highlightLocatedInventoryItem(prod.id);
            window.openMsInvQuickCard(prod);
        }
    };

    window._skmQFullEdit = function (id) {
        document.getElementById('skmMsInvQuickModal')?.classList.remove('open');
        openProductEditById(id);
    };

    window._skmQSnapPhoto = function (id) {
        const prod = (window.inventory || []).find(p => p && String(p.id) === String(id));
        if (!prod) return;
        document.getElementById('skmMsInvQuickModal')?.classList.remove('open');
        window.openMsPhotoCamera('item', prod);
    };

    window.nudgeMsQuickQty = function (delta) {
        const inp = document.getElementById('skmMsQQtyInp');
        if (!inp) return;
        const next = Math.max(0, (parseInt(inp.value, 10) || 0) + delta);
        inp.value = next;
    };

    window.saveMsInvQuickCard = async function () {
        const pid = document.getElementById('skmMsQProdId')?.value;
        const prod = (window.inventory || []).find(p => p && String(p.id) === String(pid));
        if (!prod) return;

        const nextQty = Math.max(0, parseInt(document.getElementById('skmMsQQtyInp')?.value, 10) || 0);
        const priceInp = document.getElementById('skmMsQPriceInp');
        const nextPrice = (priceInp && isMgrOrAdmin()) ? Math.max(0, parseFloat(priceInp.value) || 0) : (parseFloat(prod.price) || 0);
        const oldQty = parseInt(prod.qty) || 0;
        const oldPrice = parseFloat(prod.price) || 0;

        const btn = document.getElementById('skmMsQSaveBtn');
        if (btn) { btn.disabled = true; btn.textContent = '⏳ កំពុងរក្សាទុក...'; }

        try {
            prod.qty = nextQty;
            prod.price = nextPrice;
            const br = getBranch();
            const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${br}_inv_pro`;
            if (window.SKM && typeof window.SKM.safeSetItem === 'function') window.SKM.safeSetItem(invKey, JSON.stringify(window.inventory));
            else localStorage.setItem(invKey, JSON.stringify(window.inventory));

            if (window.supabaseClient && navigator.onLine) {
                try {
                    await window.supabaseClient.from('pos_products')
                        .update({ qty: nextQty, price: nextPrice, updated_at: new Date().toISOString() })
                        .eq('id', String(prod.id)).eq('branch_id', br);
                } catch (_) {}
            }
            if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
            if (typeof window.logAction === 'function' && (nextQty !== oldQty || nextPrice !== oldPrice)) {
                window.logAction('update', prod.name, nextQty - oldQty, `កែរហ័សពីស្កេន៖ ស្តុក ${oldQty}➔${nextQty}, តម្លៃ $${oldPrice.toFixed(2)}➔$${nextPrice.toFixed(2)}`, window.activeUser);
            }
            if (typeof window.renderInventory === 'function') window.renderInventory();
            if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
            if (typeof window.renderDashboard === 'function') window.renderDashboard();

            document.getElementById('skmMsInvQuickModal')?.classList.remove('open');
            highlightLocatedInventoryItem(prod.id);
            msToast(`✅ បានអាប់ដេត "${prod.name}" ➔ ស្តុក ${nextQty} • $${nextPrice.toFixed(2)}!`);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = '💾 រក្សាទុកស្តុក & តម្លៃភ្លាម (Sync Cloud)'; }
        }
    };

    window.clearMsInventorySearch = function () {
        const searchEl = document.getElementById('searchInput');
        if (searchEl) searchEl.value = '';
        if (window.debounceTimer) clearTimeout(window.debounceTimer);
        if (typeof window.invCurrentPage !== 'undefined') window.invCurrentPage = 1;
        if (typeof window.currentPage !== 'undefined') window.currentPage = 1;
        if (typeof window.renderInventory === 'function') window.renderInventory();
        updateInvClearBtnVisibility();
        if (searchEl) searchEl.focus();
    };

    function updateInvClearBtnVisibility() {
        const searchEl = document.getElementById('searchInput');
        const cBtn = document.getElementById('skmMsInvClearBtn');
        if (!searchEl || !cBtn) return;
        cBtn.style.display = (window.isMobileSpeedEnabled() && String(searchEl.value || '').trim().length > 0) ? 'inline-flex' : 'none';
    }

    window.skmLocateInventoryItemByBarcode = function (rawCode, fromCamera = false) {
        const code = String(rawCode || '').trim();
        if (!code) return;
        if (window.debounceTimer) { clearTimeout(window.debounceTimer); window.debounceTimer = null; }

        const { prof, matches: exactMatches } = findInventoryMatchesByBarcode(code);
        const inv = Array.isArray(window.inventory) ? window.inventory : [];
        const searchEl = document.getElementById('searchInput');
        const filterCat = document.getElementById('filterCategory');
        const filterStat = document.getElementById('filterStatus');
        const statusEl = document.getElementById('skmMsScanStatus');
        const nfBox = document.getElementById('skmMsScanNotFound');

        if (exactMatches.length >= 1) {
            if (filterCat) filterCat.value = 'all';
            if (filterStat) filterStat.value = 'all';
            if (typeof window.invCurrentPage !== 'undefined') window.invCurrentPage = 1;
            if (typeof window.currentPage !== 'undefined') window.currentPage = 1;

            const found = exactMatches[0];
            if (searchEl) {
                searchEl.value = exactMatches.length === 1 ? (found.customId || found.barcode || found.name || prof.primaryCode) : prof.primaryCode;
                updateInvClearBtnVisibility();
            }
            if (typeof window.renderInventory === 'function') window.renderInventory();

            if (fromCamera) {
                window.closeMsBarcodeScanner();
            } else if (searchEl) {
                setTimeout(() => { try { searchEl.focus(); searchEl.select(); } catch (_) {} }, 30);
            }

            if (exactMatches.length === 1) {
                const priceNum = parseFloat(found.price) || 0;
                const priceTxt = priceNum > 0 ? `$${priceNum.toFixed(2)}` : (parseFloat(found.riel) > 0 ? `${Math.round(found.riel).toLocaleString()} ៛` : '$0.00');
                msToast(`✅ រកឃើញ៖ ${found.name} • ${priceTxt} • ស្តុក៖ ${found.qty ?? 0}`);
                setTimeout(() => {
                    highlightLocatedInventoryItem(found.id);
                    const autoEdit = Boolean(document.getElementById('skmMsInvAutoEditChk')?.checked) || localStorage.getItem(`ks2_${getBranch()}_inv_scan_auto_edit`) === 'true';
                    const quickCardOn = localStorage.getItem(`ks2_${getBranch()}_inv_scan_quick_card`) !== 'false';
                    if (autoEdit) {
                        openProductEditById(found.id);
                    } else if (quickCardOn) {
                        window.openMsInvQuickCard(found, prof.primaryCode);
                    }
                }, 60);
            } else {
                msToast(`⚠️ បាកូដ "${prof.primaryCode}" មាន ${exactMatches.length} មុខដូចគ្នា — សូមជ្រើសមុខទំនិញ!`);
                setTimeout(() => window.openMsInvQuickCard(exactMatches, prof.primaryCode), 60);
            }
            return;
        }

        // Not found by exact barcode
        if (fromCamera) {
            if (statusEl) {
                statusEl.style.color = '#f59e0b';
                statusEl.innerHTML = `⚠️ មិនទាន់មានកូដ <b>${msEsc(prof.primaryCode)}</b> ក្នុងស្តុកទេ!`;
            }
            if (nfBox) {
                nfBox.style.display = 'flex';
                nfBox.dataset.code = prof.primaryCode;
                nfBox.dataset.expiry = prof.expiry || '';
                const lbl = document.getElementById('skmMsScanNfCode');
                if (lbl) lbl.textContent = prof.primaryCode + (prof.expiry ? ` (Exp: ${prof.expiry})` : '');
            }
        } else {
            const codeLow = prof.primaryCode.toLowerCase();
            if (typeof window.renderInventory === 'function') window.renderInventory();
            updateInvClearBtnVisibility();
            const partials = inv.filter(p => p && (
                String(p.name || '').toLowerCase().includes(codeLow) ||
                String(p.customId || '').toLowerCase().includes(codeLow) ||
                String(p.barcode || '').toLowerCase().includes(codeLow)
            ));
            if (partials.length === 1) {
                setTimeout(() => highlightLocatedInventoryItem(partials[0].id), 60);
            } else if (partials.length === 0) {
                msToast(`⚠️ រកមិនឃើញ "${prof.primaryCode}" ក្នុងស្តុកទេ!`, true);
            }
            if (searchEl) setTimeout(() => { try { searchEl.select(); } catch (_) {} }, 30);
        }
    };

    function handleDetectedBarcode(rawCode) {
        const code = String(rawCode || '').trim();
        if (!code) return;
        const now = Date.now();
        if (code === scanLastCode && (now - scanLastTs) < 1500) return;
        scanLastCode = code;
        scanLastTs = now;

        if (typeof window.playBeep === 'function') window.playBeep();
        const statusEl = document.getElementById('skmMsScanStatus');
        const nfBox = document.getElementById('skmMsScanNotFound');
        if (nfBox) nfBox.style.display = 'none';

        const { prof, matches } = findInventoryMatchesByBarcode(code);

        if (scanTargetMode === 'product_modal') {
            const inp = document.getElementById('pCustomId');
            if (inp) inp.value = prof.primaryCode;
            const expInp = document.getElementById('pExpiry');
            if (expInp && prof.expiry && !expInp.value) expInp.value = prof.expiry;
            msToast(`✅ ស្កេនបាកូដបាន៖ ${prof.primaryCode}${prof.expiry ? ` • 📅 ${prof.expiry}` : ''}`);
            window.closeMsBarcodeScanner();
            return;
        }

        if (scanTargetMode === 'inventory') {
            window.skmLocateInventoryItemByBarcode(code, true);
            return;
        }

        const continuous = Boolean(document.getElementById('skmMsScanContChk')?.checked);
        if (matches.length === 1) {
            const found = matches[0];
            if (typeof window.addToCart === 'function') window.addToCart(found.id);
            const inCart = (window.cart || []).find(c => c && (String(c.id) === String(found.id) || String(c.baseProdId) === String(found.id)));
            const qtyTag = inCart ? ` • ក្នុងកន្ត្រក៖ ×${inCart.cartQty || inCart.qty || 1}` : '';
            if (statusEl) {
                statusEl.style.color = '#10b981';
                statusEl.innerHTML = `✅ បន្ថែមចូលកន្ត្រក៖ <b>${msEsc(found.name)}</b>${qtyTag}`;
            }
            if (!continuous) window.closeMsBarcodeScanner();
        } else if (matches.length > 1) {
            const searchEl = document.getElementById('posSearch');
            if (searchEl) searchEl.value = prof.primaryCode;
            if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
            window.closeMsBarcodeScanner();
            msToast(`⚠️ បាកូដ "${prof.primaryCode}" មាន ${matches.length} មុខដូចគ្នា — សូមចុចជ្រើសមុខទំនិញត្រឹមត្រូវ!`, true);
        } else {
            if (statusEl) {
                statusEl.style.color = '#f59e0b';
                statusEl.innerHTML = `⚠️ មិនទាន់មានកូដ <b>${msEsc(prof.primaryCode)}</b> ក្នុងស្តុកទេ!`;
            }
            if (nfBox) {
                nfBox.style.display = 'flex';
                nfBox.dataset.code = prof.primaryCode;
                nfBox.dataset.expiry = prof.expiry || '';
                const lbl = document.getElementById('skmMsScanNfCode');
                if (lbl) lbl.textContent = prof.primaryCode + (prof.expiry ? ` (Exp: ${prof.expiry})` : '');
            }
        }
    }

    window.createProductFromScannedCode = function () {
        const nfBox = document.getElementById('skmMsScanNotFound');
        const code = nfBox ? (nfBox.dataset.code || '') : '';
        const exp = nfBox ? (nfBox.dataset.expiry || '') : '';
        window.closeMsBarcodeScanner();
        if (typeof window.openProductModal === 'function') {
            window.openProductModal();
            setTimeout(() => {
                const cInp = document.getElementById('pCustomId');
                if (cInp && code) cInp.value = code;
                const eInp = document.getElementById('pExpiry');
                if (eInp && exp) eInp.value = exp;
                const nInp = document.getElementById('pName');
                if (nInp) nInp.focus();
            }, 60);
        }
    };

    function loadScriptWithTimeout(src, ms = 5000) {
        return new Promise((resolve) => {
            let done = false;
            const finish = (ok) => { if (!done) { done = true; clearTimeout(t); resolve(ok); } };
            const t = setTimeout(() => finish(false), ms);
            const sc = document.createElement('script');
            sc.src = src;
            sc.async = true;
            sc.onload = () => finish(true);
            sc.onerror = () => finish(false);
            document.head.appendChild(sc);
        });
    }

    let detectorInitPromise = null;
    async function getBestBarcodeDetector() {
        // Layer 1: Native Hardware BarcodeDetector (Android Chrome / macOS Chrome / ChromeOS)
        if ('BarcodeDetector' in window) {
            try {
                const supported = typeof window.BarcodeDetector.getSupportedFormats === 'function'
                    ? await window.BarcodeDetector.getSupportedFormats()
                    : LIVE_SCAN_FORMATS;
                const chosen = LIVE_SCAN_FORMATS.filter(f => !supported.length || supported.includes(f));
                const fullChosen = FULL_SCAN_FORMATS.filter(f => !supported.length || supported.includes(f));
                if (chosen.length) {
                    const natDet = new window.BarcodeDetector({ formats: chosen });
                    const natSnap = new window.BarcodeDetector({ formats: fullChosen.length ? fullChosen : chosen });
                    return { detector: natDet, snapDetector: natSnap, engine: 'Native Fast' };
                }
            } catch (_) {}
        }

        if (!detectorInitPromise) {
            detectorInitPromise = (async () => {
                // Layer 2: ZBar C++ WebAssembly (Blazing fast 1D EAN-13/Code-128/UPC & QR on Windows PC + iPhone/iPad!)
                try {
                    if (!(window.zbarWasm && typeof window.zbarWasm.scanImageData === 'function')) {
                        const zbarUrls = [
                            'https://cdn.jsdelivr.net/npm/@undecaf/zbar-wasm@0.9.15/dist/index.js',
                            'https://unpkg.com/@undecaf/zbar-wasm@0.9.15/dist/index.js'
                        ];
                        for (const u of zbarUrls) {
                            await loadScriptWithTimeout(u, 4500);
                            if (window.zbarWasm && typeof window.zbarWasm.scanImageData === 'function') break;
                        }
                    }
                    if (window.zbarWasm && typeof window.zbarWasm.scanImageData === 'function') {
                        const warmC = document.createElement('canvas');
                        warmC.width = 32; warmC.height = 32;
                        const warmData = warmC.getContext('2d').getImageData(0, 0, 32, 32);
                        const warmed = await Promise.race([
                            window.zbarWasm.scanImageData(warmData).then(() => true).catch(() => false),
                            new Promise(r => setTimeout(() => r(false), 3500))
                        ]);
                        if (warmed) {
                            const zbarWrapper = {
                                async detect(canvasEl) {
                                    const ctx = canvasEl.getContext('2d', { willReadFrequently: true });
                                    const imgData = ctx.getImageData(0, 0, canvasEl.width, canvasEl.height);
                                    const syms = await window.zbarWasm.scanImageData(imgData);
                                    if (!syms || !syms.length) return [];
                                    return syms.map(s => ({
                                        rawValue: typeof s.decode === 'function' ? s.decode() : String(s.data || '')
                                    })).filter(x => x.rawValue);
                                }
                            };
                            return { detector: zbarWrapper, snapDetector: zbarWrapper, engine: 'ZBar WASM Fast' };
                        }
                    }
                } catch (e) {
                    console.warn('ZBar WASM init skipped:', e?.message || e);
                }

                // Layer 3: ZXing UMD MultiFormatReader (Zero-WASM universal JS decoder — 100% reliable on PC & iOS!)
                try {
                    if (!(window.ZXing && window.ZXing.MultiFormatReader)) {
                        const zxUrls = [
                            'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js',
                            'https://unpkg.com/@zxing/library@0.21.3/umd/index.min.js'
                        ];
                        for (const u of zxUrls) {
                            await loadScriptWithTimeout(u, 4500);
                            if (window.ZXing && window.ZXing.MultiFormatReader) break;
                        }
                    }
                    if (window.ZXing && window.ZXing.MultiFormatReader && window.ZXing.HTMLCanvasElementLuminanceSource) {
                        const makeZxReader = (tryHarder) => {
                            const hints = new Map();
                            const BF = window.ZXing.BarcodeFormat;
                            const fmts = [
                                BF.EAN_13, BF.EAN_8, BF.UPC_A, BF.UPC_E,
                                BF.CODE_128, BF.CODE_39, BF.QR_CODE, BF.ITF
                            ].filter(x => x !== undefined);
                            hints.set(window.ZXing.DecodeHintType.POSSIBLE_FORMATS, fmts);
                            if (tryHarder) hints.set(window.ZXing.DecodeHintType.TRY_HARDER, true);
                            const r = new window.ZXing.MultiFormatReader();
                            r.setHints(hints);
                            return {
                                async detect(canvasEl) {
                                    try {
                                        const lum = new window.ZXing.HTMLCanvasElementLuminanceSource(canvasEl);
                                        const bmp = new window.ZXing.BinaryBitmap(new window.ZXing.HybridBinarizer(lum));
                                        const res = r.decode(bmp);
                                        const txt = res && typeof res.getText === 'function' ? res.getText() : '';
                                        return txt ? [{ rawValue: txt }] : [];
                                    } catch (_) {
                                        return [];
                                    }
                                }
                            };
                        };
                        return {
                            detector: makeZxReader(false),
                            snapDetector: makeZxReader(true),
                            engine: 'ZXing Pro'
                        };
                    }
                } catch (e) {
                    console.warn('ZXing UMD init skipped:', e?.message || e);
                }

                return null;
            })();
        }
        const res = await detectorInitPromise;
        if (!res) detectorInitPromise = null; // Allow retry later if offline temporarily
        return res;
    }

    function loadHtml5QrLib() {
        return new Promise((resolve) => {
            if (window.Html5Qrcode) return resolve(true);
            loadScriptWithTimeout('https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js', 6000)
                .then(() => resolve(Boolean(window.Html5Qrcode)));
        });
    }

    // Safe cascading camera opener: works on ALL Windows PC webcams, USB cameras, iPhones, iPads & Androids!
    async function openSafeCameraStream() {
        const mobile = isMobileDevice();
        const attempts = [];
        if (!mobile && scanDeviceIds.length > 0 && scanDeviceIds[scanDeviceIdx]) {
            attempts.push({ video: { deviceId: { exact: scanDeviceIds[scanDeviceIdx] }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
            attempts.push({ video: { deviceId: { exact: scanDeviceIds[scanDeviceIdx] } }, audio: false });
        }
        if (mobile) {
            attempts.push({ video: { facingMode: { ideal: scanFacing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
            attempts.push({ video: { facingMode: scanFacing }, audio: false });
        } else {
            attempts.push({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        }
        attempts.push({ video: true, audio: false });

        let lastErr = null;
        for (const constraints of attempts) {
            try {
                const stream = await navigator.mediaDevices.getUserMedia(constraints);
                if (stream) return { stream, error: null };
            } catch (e) {
                lastErr = e;
                // Stop immediately if user denied camera permission or no camera hardware exists
                if (e && (e.name === 'NotAllowedError' || e.name === 'PermissionDeniedError' || e.name === 'NotFoundError' || e.name === 'DevicesNotFoundError')) {
                    break;
                }
            }
        }
        return { stream: null, error: lastErr };
    }

    function applyScanZoomVisualAndHardware() {
        const vid = document.getElementById('skmMsScanVideo');
        let hwZoomApplied = false;
        if (scanStream) {
            try {
                const track = scanStream.getVideoTracks()[0];
                const caps = track && typeof track.getCapabilities === 'function' ? track.getCapabilities() : null;
                if (caps && caps.zoom) {
                    const clamped = Math.min(caps.zoom.max, Math.max(caps.zoom.min, scanZoomLevel));
                    track.applyConstraints({ advanced: [{ zoom: clamped }] }).catch(() => {});
                    hwZoomApplied = true;
                }
            } catch (_) {}
        }
        if (vid) {
            vid.style.transform = hwZoomApplied ? '' : `scale(${scanZoomLevel})`;
        }
        document.querySelectorAll('.skm-ms-zoom-btn').forEach(b => {
            const z = parseFloat(b.getAttribute('data-zoom')) || 1;
            b.classList.toggle('active', Math.abs(z - scanZoomLevel) < 0.05);
        });
    }

    window.setMsScanZoom = function (zVal) {
        scanZoomLevel = parseFloat(zVal) || 1.0;
        applyScanZoomVisualAndHardware();
    };

    // Fast horizontal strip crop + optional contrast stretch & un-mirror (great for PC webcams & curved bottles!)
    function captureCroppedScanFrame(vid, enhanceContrast = false, fullRes = false, flipHorizontal = false) {
        const vw = vid.videoWidth || 640;
        const vh = vid.videoHeight || 480;
        if (!vw || !vh) return null;
        const z = Math.max(1.0, scanZoomLevel);
        const cropW = Math.round((vw * (fullRes ? 0.92 : 0.86)) / z);
        const cropH = Math.round((vh * (fullRes ? 0.72 : 0.48)) / z);
        const sx = Math.max(0, Math.round((vw - cropW) / 2));
        const sy = Math.max(0, Math.round((vh - cropH) / 2));

        const maxW = fullRes ? 960 : 720;
        const scale = Math.min(1, maxW / Math.max(1, cropW));
        const dw = Math.max(200, Math.round(cropW * scale));
        const dh = Math.max(110, Math.round(cropH * scale));
        if (scanCropCanvas.width !== dw) scanCropCanvas.width = dw;
        if (scanCropCanvas.height !== dh) scanCropCanvas.height = dh;

        scanCropCtx.save();
        if (flipHorizontal) {
            scanCropCtx.translate(dw, 0);
            scanCropCtx.scale(-1, 1);
        }
        scanCropCtx.drawImage(vid, sx, sy, cropW, cropH, 0, 0, dw, dh);
        scanCropCtx.restore();

        if (enhanceContrast) {
            const imgData = scanCropCtx.getImageData(0, 0, dw, dh);
            const d = imgData.data;
            for (let i = 0; i < d.length; i += 4) {
                let g = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
                g = ((g - 128) * 1.6 + 128) | 0;
                if (g < 0) g = 0;
                else if (g > 255) g = 255;
                d[i] = d[i + 1] = d[i + 2] = g;
            }
            scanCropCtx.putImageData(imgData, 0, 0);
        }
        return scanCropCanvas;
    }

    window.snapDecodeMsBarcodeNow = async function () {
        const vid = document.getElementById('skmMsScanVideo');
        const statusEl = document.getElementById('skmMsScanStatus');
        const det = scanSnapDetector || scanDetector;
        if (!vid || !scanStream || !det) {
            return msToast('ℹ️ កាមេរ៉ាស្កេនកំពុងដំណើរការស្វ័យប្រវត្តិ!', false);
        }
        if (statusEl) { statusEl.style.color = '#38bdf8'; statusEl.textContent = '📸 កំពុងវិភាគរូបភាពច្បាស់ (3-Pass)...'; }
        try {
            // Pass 1: Full-res cropped frame
            let c = captureCroppedScanFrame(vid, false, true, false);
            let codes = c ? await det.detect(c) : [];
            // Pass 2: High-contrast grayscale (glary boxes / dim webcam)
            if (!codes || !codes.length) {
                c = captureCroppedScanFrame(vid, true, true, false);
                codes = c ? await det.detect(c) : [];
            }
            // Pass 3: Horizontally un-mirrored high-contrast (fixes mirrored PC laptop webcams!)
            if (!codes || !codes.length) {
                c = captureCroppedScanFrame(vid, true, true, true);
                codes = c ? await det.detect(c) : [];
            }
            if (codes && codes.length > 0 && codes[0].rawValue) {
                handleDetectedBarcode(codes[0].rawValue);
            } else {
                if (statusEl) { statusEl.style.color = '#f59e0b'; statusEl.textContent = '⚠️ មិនទាន់ចាប់កូដបាន — ដាក់ឆ្ងាយ ~20-30cm ឱ្យច្បាស់ រួចចុចម្តងទៀត!'; }
            }
        } catch (e) {
            if (statusEl) { statusEl.style.color = '#ef4444'; statusEl.textContent = '⚠️ ថតស្កេនមិនជោគជ័យ — សាកម្តងទៀត!'; }
        }
    };

    function updateFrontCamWarning() {
        const warnEl = document.getElementById('skmMsFrontCamWarn');
        if (!warnEl) return;
        warnEl.style.display = (isMobileDevice() && scanFacing === 'user') ? 'block' : 'none';
    }

    function formatCameraErrorKh(err) {
        const nm = err && err.name ? err.name : '';
        if (nm === 'NotAllowedError' || nm === 'PermissionDeniedError') {
            return '🔒 Browser បិទសិទ្ធិកាមេរ៉ា — ចុចរូបសោខាងលើជ្រុងឆ្វេង ➔ អនុញ្ញាត Camera!';
        }
        if (nm === 'NotReadableError' || nm === 'TrackStartError') {
            return '⚠️ កាមេរ៉ាកំពុងប្រើដោយកម្មវិធីផ្សេង (Telegram/Zoom/Tab ផ្សេង) — សូមបិទវាសិន!';
        }
        if (nm === 'NotFoundError' || nm === 'DevicesNotFoundError') {
            return '⚠️ រកមិនឃើញកាមេរ៉ាលើម៉ាស៊ីននេះទេ (អាចប្រើកាំភ្លើងស្កេន USB ឬវាយកូដខាងក្រោម)!';
        }
        return '⚠️ មិនអាចបើកកាមេរ៉ាបានទេ (ត្រូវការ HTTPS & សិទ្ធិកាមេរ៉ា) — អាចវាយកូដខាងក្រោមជំនួស!';
    }

    async function startBarcodeCamera() {
        stopBarcodeCamera();
        const mySeq = scanSessionSeq;
        scanTickCount = 0;
        const statusEl = document.getElementById('skmMsScanStatus');
        const vid = document.getElementById('skmMsScanVideo');
        const fbDiv = document.getElementById('skmMsScanHtml5Box');
        const reticle = document.getElementById('skmMsScanReticle');
        const zoomRow = document.getElementById('skmMsZoomRow');
        const snapBtn = document.getElementById('skmMsSnapScanBtn');
        updateFrontCamWarning();

        if (statusEl) { statusEl.style.color = '#38bdf8'; statusEl.textContent = '⏳ កំពុងបើកកាមេរ៉ាស្កេនល្បឿនលឿន...'; }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            if (statusEl) { statusEl.style.color = '#ef4444'; statusEl.textContent = formatCameraErrorKh(null); }
            return;
        }

        // Open camera AND load decoder IN PARALLEL — video ALWAYS displays immediately!
        const camPromise = openSafeCameraStream();
        const detPromise = getBestBarcodeDetector();

        const { stream, error: camErr } = await camPromise;
        if (mySeq !== scanSessionSeq) {
            if (stream) stream.getTracks().forEach(t => { try { t.stop(); } catch (_) {} });
            return;
        }

        if (!stream) {
            if (statusEl) { statusEl.style.color = '#ef4444'; statusEl.textContent = formatCameraErrorKh(camErr); }
            return;
        }

        scanStream = stream;
        // Cache available cameras for PC multi-webcam switching
        try {
            const devs = await navigator.mediaDevices.enumerateDevices();
            scanDeviceIds = devs.filter(d => d.kind === 'videoinput' && d.deviceId).map(d => d.deviceId);
            const activeId = stream.getVideoTracks()[0]?.getSettings?.().deviceId;
            if (activeId && scanDeviceIds.includes(activeId)) scanDeviceIdx = scanDeviceIds.indexOf(activeId);
        } catch (_) {}

        if (fbDiv) fbDiv.style.display = 'none';
        if (vid) {
            vid.setAttribute('playsinline', 'true');
            vid.setAttribute('muted', 'true');
            vid.style.display = 'block';
            vid.srcObject = scanStream;
            try { await vid.play(); } catch (_) {}
        }
        if (reticle) reticle.style.display = 'flex';
        if (zoomRow) zoomRow.style.display = 'flex';
        applyScanZoomVisualAndHardware();

        // Request continuous autofocus if hardware supports it
        try {
            const track = scanStream.getVideoTracks()[0];
            const caps = track && typeof track.getCapabilities === 'function' ? track.getCapabilities() : null;
            if (caps && Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
                track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
            }
        } catch (_) {}

        if (statusEl) { statusEl.style.color = '#38bdf8'; statusEl.textContent = '⏳ កាមេរ៉ាបើកហើយ — កំពុងរៀបចំប្រព័ន្ធបកប្រែកូដ...'; }

        const detInfo = await detPromise;
        if (mySeq !== scanSessionSeq) return;

        if (detInfo && detInfo.detector) {
            scanDetector = detInfo.detector;
            scanSnapDetector = detInfo.snapDetector || detInfo.detector;
            scanEngineName = detInfo.engine;
            if (snapBtn) snapBtn.style.display = 'inline-flex';
            if (statusEl) {
                statusEl.style.color = '#10b981';
                statusEl.textContent = `🟢 រួចរាល់ (${scanEngineName}) — ដាក់បាកូដផ្ដេកចំស៊ុមបៃតង`;
            }

            const tick = async () => {
                if (mySeq !== scanSessionSeq || !scanStream) return;
                let elapsed = 20;
                if (!scanBusy && vid && vid.readyState >= 2 && vid.videoWidth > 0) {
                    scanBusy = true;
                    scanTickCount++;
                    const t0 = performance.now();
                    try {
                        // Alternate normal & high-contrast pass (helps PC webcams & glary medicine boxes!)
                        const useContrast = (scanTickCount % 3 === 0);
                        const frame = captureCroppedScanFrame(vid, useContrast, false, false);
                        if (frame) {
                            const codes = await scanDetector.detect(frame);
                            if (mySeq === scanSessionSeq && codes && codes.length > 0 && codes[0].rawValue) {
                                handleDetectedBarcode(codes[0].rawValue);
                            }
                        }
                    } catch (_) {}
                    elapsed = performance.now() - t0;
                    scanBusy = false;
                }
                if (mySeq === scanSessionSeq && scanStream) {
                    const nextDelay = Math.max(120, Math.min(260, Math.round(elapsed * 2.0)));
                    scanLoopTimer = setTimeout(tick, nextDelay);
                }
            };
            scanLoopTimer = setTimeout(tick, 140);
            return;
        }

        // Path C: Fallback to html5-qrcode ONLY if Layers 1-3 all failed (WITHOUT breaking scanSessionSeq!)
        releaseScanMediaOnly();
        const okLib = await loadHtml5QrLib();
        if (mySeq !== scanSessionSeq) return;
        if (okLib && fbDiv) {
            try {
                if (vid) vid.style.display = 'none';
                if (zoomRow) zoomRow.style.display = 'none';
                if (snapBtn) snapBtn.style.display = 'none';
                fbDiv.style.display = 'block';
                fbDiv.innerHTML = '';

                const F = window.Html5QrcodeSupportedFormats;
                const formats = F ? [
                    F.EAN_13, F.EAN_8, F.CODE_128, F.UPC_A, F.UPC_E, F.QR_CODE
                ].filter(x => x !== undefined) : undefined;

                scanHtml5Instance = new window.Html5Qrcode('skmMsScanHtml5Box', formats ? { formatsToSupport: formats, verbose: false } : { verbose: false });
                const camConfig = (!isMobileDevice() && scanDeviceIds[scanDeviceIdx])
                    ? scanDeviceIds[scanDeviceIdx]
                    : (isMobileDevice() ? { facingMode: scanFacing } : { facingMode: 'user' });
                await scanHtml5Instance.start(
                    camConfig,
                    {
                        fps: 8,
                        qrbox: (vw, vh) => ({
                            width: Math.max(200, Math.round(vw * 0.84)),
                            height: Math.max(100, Math.round(vh * 0.44))
                        })
                    },
                    (decodedText) => handleDetectedBarcode(decodedText),
                    () => {}
                );
                if (reticle) reticle.style.display = 'flex';
                if (statusEl) { statusEl.style.color = '#10b981'; statusEl.textContent = '🟢 កាមេរ៉ាស្កេនរួចរាល់ (Lite Mode — ដាក់បាកូដផ្ដេកចំស៊ុម)...'; }
                return;
            } catch (e) {
                console.warn('html5-qrcode fallback error:', e);
            }
        }

        if (statusEl) {
            statusEl.style.color = '#ef4444';
            statusEl.textContent = '⚠️ មិនអាចផ្ទុកប្រព័ន្ធស្កេនបានទេ (ពិនិត្យអ៊ីនធឺណិត) — អាចវាយកូដខាងក្រោមជំនួស!';
        }
    }

    window.toggleMsScanTorch = async function () {
        let activeStream = scanStream;
        if (!activeStream) {
            const fbVid = document.querySelector('#skmMsScanHtml5Box video');
            if (fbVid && fbVid.srcObject) activeStream = fbVid.srcObject;
        }
        if (!activeStream) return msToast('ℹ️ សូមបើកកាមេរ៉ាជាមុនសិន!', true);
        const track = activeStream.getVideoTracks()[0];
        if (!track || typeof track.getCapabilities !== 'function') return msToast('ℹ️ Safari លើ iPhone/iPad មិនអនុញ្ញាតឱ្យវេបសាយបើកភ្លើង Flash ទេ!', true);
        const caps = track.getCapabilities();
        if (!caps || !caps.torch) return msToast('ℹ️ កាមេរ៉ានេះមិនមាន ឬមិនគាំទ្រភ្លើង Flash ទេ!', true);
        try {
            scanTorchOn = !scanTorchOn;
            await track.applyConstraints({ advanced: [{ torch: scanTorchOn }] });
            const btn = document.getElementById('skmMsTorchBtn');
            if (btn) btn.style.background = scanTorchOn ? '#f59e0b' : '';
        } catch (e) { msToast('⚠️ មិនអាចបើកភ្លើង Flash បានទេ!', true); }
    };

    window.switchMsScanCamera = function () {
        if (!isMobileDevice() && scanDeviceIds.length > 1) {
            scanDeviceIdx = (scanDeviceIdx + 1) % scanDeviceIds.length;
        } else {
            scanFacing = (scanFacing === 'environment') ? 'user' : 'environment';
        }
        startBarcodeCamera();
    };

    window.openMsBarcodeScanner = function (mode = 'pos') {
        if (!window.isMobileSpeedEnabled()) return;
        ensureMsStyles();
        scanTargetMode = mode;
        scanLastCode = '';
        scanFacing = 'environment';
        scanZoomLevel = isIOSDevice() ? 1.5 : 1.0;
        let m = document.getElementById('skmMsScannerModal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'skmMsScannerModal';
            m.className = 'skm-ms-modal-bg';
            m.onclick = (e) => { if (e.target === m) window.closeMsBarcodeScanner(); };
            m.innerHTML = `
                <div class="skm-ms-box">
                    <div class="skm-ms-head">
                        <strong id="skmMsScanModalTitle" style="font-size:15px; color:#10b981;">📷 ស្កេនបាកូដផ្ទាល់តាមកាមេរ៉ា (Live Scanner)</strong>
                        <button type="button" class="btn btn-outline" style="padding:4px 10px; border:none; font-size:18px;" onclick="window.closeMsBarcodeScanner()">✕</button>
                    </div>
                    <div class="skm-ms-body">
                        <div id="skmMsFrontCamWarn" style="display:none; padding:6px 10px; border-radius:8px; background:rgba(245,158,11,0.16); border:1px solid #f59e0b; color:#fbbf24; font-size:11.5px; font-weight:800; text-align:center;">
                            ⚠️ កំពុងប្រើកាមេរ៉ាមុខ (ពិបាក Focus) — សូមចុច <b>«🔄 ប្តូរកាមេរ៉ា»</b> ទៅកាមេរ៉ាក្រោយ!
                        </div>
                        <div class="skm-ms-stage" onclick="window.snapDecodeMsBarcodeNow()" title="ចុចលើវីដេអូដើម្បីថតស្កេនភ្លាម">
                            <video id="skmMsScanVideo" playsinline autoplay muted></video>
                            <div id="skmMsScanReticle" class="skm-ms-reticle"></div>
                            <div id="skmMsScanHtml5Box" style="display:none; width:100%; height:100%;"></div>
                        </div>
                        <div id="skmMsScanStatus" style="text-align:center; font-size:12px; font-weight:800;"></div>
                        <div id="skmMsZoomRow" style="display:flex; gap:6px; align-items:center; justify-content:center; flex-wrap:wrap;">
                            <span style="font-size:11.5px; color:var(--text-muted); font-weight:800;">🔍 ពង្រីក៖</span>
                            <button type="button" class="btn btn-outline skm-ms-zoom-btn" data-zoom="1" style="padding:3px 10px; font-size:11.5px;" onclick="window.setMsScanZoom(1)">1.0x</button>
                            <button type="button" class="btn btn-outline skm-ms-zoom-btn" data-zoom="1.5" style="padding:3px 10px; font-size:11.5px;" onclick="window.setMsScanZoom(1.5)">1.5x</button>
                            <button type="button" class="btn btn-outline skm-ms-zoom-btn" data-zoom="2" style="padding:3px 10px; font-size:11.5px;" onclick="window.setMsScanZoom(2)">2.0x</button>
                            <button type="button" id="skmMsSnapScanBtn" class="btn btn-success" style="padding:4px 11px; font-size:11.5px; font-weight:900;" onclick="window.snapDecodeMsBarcodeNow()">📸 ថតស្កេនភ្លាម</button>
                        </div>
                        <div id="skmMsScanNotFound" style="display:none; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; padding:8px 10px; border-radius:10px; background:rgba(245,158,11,0.12); border:1px dashed #f59e0b; font-size:12px;">
                            <span>មិនទាន់មានកូដ <b id="skmMsScanNfCode"></b> ក្នុងស្តុក</span>
                            <button type="button" class="btn btn-success" style="padding:5px 10px; font-size:11.5px;" onclick="window.createProductFromScannedCode()">➕ បង្កើតទំនិញថ្មីភ្លាម</button>
                        </div>
                        <div style="display:flex; gap:7px; flex-wrap:wrap; align-items:center; justify-content:space-between;">
                            <label id="skmMsScanContWrap" style="display:flex; align-items:center; gap:6px; font-size:12px; font-weight:800; cursor:pointer;">
                                <input type="checkbox" id="skmMsScanContChk" checked style="width:17px; height:17px; accent-color:#10b981;">
                                <span>🔁 ស្កេនជាប់ៗគ្នា (មិនបិទកាមេរ៉ា)</span>
                            </label>
                            <div id="skmMsInvAutoEditWrap" style="display:none; gap:10px; flex-wrap:wrap; align-items:center;">
                                <label style="display:flex; align-items:center; gap:5px; font-size:11.5px; font-weight:800; cursor:pointer;">
                                    <input type="checkbox" id="skmMsInvQuickCardChk" checked style="width:16px; height:16px; accent-color:#10b981;" onchange="try{localStorage.setItem('ks2_'+(window.SHOP_BRANCH_ID||'branch_1')+'_inv_scan_quick_card',String(this.checked));}catch(_){}">
                                    <span>⚡ កាតកែស្តុករហ័ស</span>
                                </label>
                                <label style="display:flex; align-items:center; gap:5px; font-size:11.5px; font-weight:800; cursor:pointer;">
                                    <input type="checkbox" id="skmMsInvAutoEditChk" style="width:16px; height:16px; accent-color:#0ea5e9;" onchange="try{localStorage.setItem('ks2_'+(window.SHOP_BRANCH_ID||'branch_1')+'_inv_scan_auto_edit',String(this.checked));}catch(_){}">
                                    <span>✏️ បើកផ្ទាំងកែពេញភ្លាម</span>
                                </label>
                            </div>
                            <div style="display:flex; gap:6px;">
                                <button type="button" id="skmMsTorchBtn" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="window.toggleMsScanTorch()">🔦 Flash</button>
                                <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="window.switchMsScanCamera()">🔄 ប្តូរកាមេរ៉ា</button>
                            </div>
                        </div>
                        <div style="display:flex; gap:6px;">
                            <input id="skmMsScanManualInp" class="form-control" placeholder="ឬវាយលេខបាកូដផ្ទាល់ រួចចុច Enter..." style="flex:1; font-size:12.5px;" onkeydown="if(event.key==='Enter'){ const v=this.value.trim(); if(v){ this.value=''; window._msManualScan(v); }}">
                            <button type="button" class="btn btn-primary" style="padding:6px 12px; font-size:12px;" onclick="const el=document.getElementById('skmMsScanManualInp'); if(el.value.trim()){ const v=el.value.trim(); el.value=''; window._msManualScan(v); }">OK</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(m);
        }
        window._msManualScan = (v) => handleDetectedBarcode(v);
        const titleEl = document.getElementById('skmMsScanModalTitle');
        if (titleEl) {
            titleEl.textContent = mode === 'inventory'
                ? '📷 ស្កេនរកទំនិញក្នុងស្តុក (លោតចំ Item ភ្លាម)'
                : (mode === 'product_modal' ? '📷 ស្កេនបាកូដបញ្ចូលទំនិញ' : '📷 ស្កេនបាកូដផ្ទាល់តាមកាមេរ៉ា (Live Scanner)');
        }
        const contWrap = document.getElementById('skmMsScanContWrap');
        if (contWrap) contWrap.style.display = mode === 'pos' ? 'flex' : 'none';
        const autoEditWrap = document.getElementById('skmMsInvAutoEditWrap');
        if (autoEditWrap) {
            autoEditWrap.style.display = mode === 'inventory' ? 'flex' : 'none';
            const chk = document.getElementById('skmMsInvAutoEditChk');
            if (chk) chk.checked = localStorage.getItem(`ks2_${getBranch()}_inv_scan_auto_edit`) === 'true';
            const qChk = document.getElementById('skmMsInvQuickCardChk');
            if (qChk) qChk.checked = localStorage.getItem(`ks2_${getBranch()}_inv_scan_quick_card`) !== 'false';
        }
        const nf = document.getElementById('skmMsScanNotFound');
        if (nf) nf.style.display = 'none';
        openMsModalWithBack('skmMsScannerModal');
        startBarcodeCamera();
    };

    // Quietly pre-warm ZBar WASM / ZXing on Windows PC & iOS after POS finishes loading (0s delay!)
    setTimeout(() => {
        if (window.isMobileSpeedEnabled() && !('BarcodeDetector' in window) && navigator.onLine) {
            getBestBarcodeDetector().catch(() => {});
        }
    }, 2500);

    // =========================================================================
    // [2] 📸 INSTANT 1:1 CAMERA PHOTO (~12KB WebP) + RAPID BATCH PHOTO + 0KB COLOR TILE
    // =========================================================================
    let snapStream = null;
    let snapMode = 'single'; // 'single' (inside productModal) | 'batch' (rapid sequential) | 'item' (direct single item)
    let snapTargetItem = null;
    let snapFacing = 'environment';
    let snapDeviceIds = [];
    let snapDeviceIdx = 0;
    let batchQueue = [];
    let batchIdx = 0;

    function stopSnapCamera() {
        if (snapStream) {
            snapStream.getTracks().forEach(t => { try { t.stop(); } catch (e) {} });
            snapStream = null;
        }
        const vid = document.getElementById('skmMsSnapVideo');
        if (vid) vid.srcObject = null;
    }

    window.closeMsPhotoCamera = function () {
        stopSnapCamera();
        const m = document.getElementById('skmMsPhotoModal');
        if (m) m.classList.remove('open');
    };

    window.switchMsSnapCamera = function () {
        if (!isMobileDevice() && snapDeviceIds.length > 1) {
            snapDeviceIdx = (snapDeviceIdx + 1) % snapDeviceIds.length;
        } else {
            snapFacing = (snapFacing === 'environment') ? 'user' : 'environment';
        }
        startSnapCamera();
    };

    async function startSnapCamera() {
        stopSnapCamera();
        const vid = document.getElementById('skmMsSnapVideo');
        const stEl = document.getElementById('skmMsSnapStatus');
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            if (stEl) stEl.textContent = '⚠️ កម្មវិធីរុករកនេះមិនគាំទ្រកាមេរ៉ាផ្ទាល់ទេ (ត្រូវការ HTTPS)!';
            return;
        }
        const mobile = isMobileDevice();
        const tries = [];
        if (!mobile && snapDeviceIds[snapDeviceIdx]) {
            tries.push({ video: { deviceId: { exact: snapDeviceIds[snapDeviceIdx] }, width: { ideal: 960 }, height: { ideal: 960 } }, audio: false });
            tries.push({ video: { deviceId: { exact: snapDeviceIds[snapDeviceIdx] } }, audio: false });
        }
        if (mobile) {
            tries.push({ video: { facingMode: { ideal: snapFacing }, width: { ideal: 960 }, height: { ideal: 960 } }, audio: false });
            tries.push({ video: { facingMode: snapFacing }, audio: false });
        } else {
            tries.push({ video: { width: { ideal: 960 }, height: { ideal: 720 } }, audio: false });
        }
        tries.push({ video: true, audio: false });

        let opened = null, lastErr = null;
        for (const c of tries) {
            try {
                opened = await navigator.mediaDevices.getUserMedia(c);
                if (opened) break;
            } catch (e) {
                lastErr = e;
                if (e && (e.name === 'NotAllowedError' || e.name === 'NotFoundError')) break;
            }
        }
        if (!opened) {
            if (stEl) stEl.textContent = formatCameraErrorKh(lastErr);
            return;
        }
        snapStream = opened;
        try {
            const devs = await navigator.mediaDevices.enumerateDevices();
            snapDeviceIds = devs.filter(d => d.kind === 'videoinput' && d.deviceId).map(d => d.deviceId);
            const activeId = opened.getVideoTracks()[0]?.getSettings?.().deviceId;
            if (activeId && snapDeviceIds.includes(activeId)) snapDeviceIdx = snapDeviceIds.indexOf(activeId);
        } catch (_) {}
        if (vid) {
            vid.setAttribute('playsinline', 'true');
            vid.setAttribute('muted', 'true');
            vid.srcObject = snapStream;
            try { await vid.play(); } catch (_) {}
        }
        if (stEl) stEl.textContent = '🟢 រៀបចំប្រអប់ទំនិញចំស៊ុមការ៉េ រួចចុច «📸 ថតភ្លាម» (បង្ហាប់សល់ ~12KB WebP)';
    }

    function renderBatchHeader() {
        const hdr = document.getElementById('skmMsBatchInfo');
        const btnSnap = document.getElementById('skmMsSnapBtn');
        const btnSkip = document.getElementById('skmMsSkipBtn');
        if (!hdr) return;
        if (snapMode === 'item' && snapTargetItem) {
            hdr.style.display = 'block';
            if (btnSkip) btnSkip.style.display = 'none';
            hdr.innerHTML = `<div style="font-size:11px; color:#10b981; font-weight:800;">📸 ថតរូបជំនួសទំនិញ៖</div><div style="font-size:14.5px; font-weight:900;">${msEsc(snapTargetItem.name)}</div><div style="font-size:11px; color:var(--text-muted);">កូដ៖ ${msEsc(snapTargetItem.customId || snapTargetItem.id)}</div>`;
            if (btnSnap) btnSnap.textContent = '📸 ថត & រក្សាទុក (~12KB WebP)';
            return;
        }
        if (snapMode !== 'batch') {
            hdr.style.display = 'none';
            if (btnSkip) btnSkip.style.display = 'none';
            if (btnSnap) btnSnap.textContent = '📸 ថតរូបភ្លាម (~12KB WebP)';
            return;
        }
        hdr.style.display = 'block';
        if (btnSkip) btnSkip.style.display = 'inline-flex';
        if (!batchQueue.length || batchIdx >= batchQueue.length) {
            hdr.innerHTML = `<div style="color:#10b981; font-weight:900; text-align:center;">🎉 ថតរូបទំនិញទាំងអស់ចប់រួចរាល់ហើយ!</div>`;
            if (btnSnap) btnSnap.textContent = '✅ រួចរាល់ (បិទ)';
            return;
        }
        const item = batchQueue[batchIdx];
        hdr.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <div>
                    <div style="font-size:11px; color:#38bdf8; font-weight:800;">⚡ ថតជាប់ៗគ្នា (${batchIdx + 1} / ${batchQueue.length})</div>
                    <div style="font-size:14.5px; font-weight:900;">${msEsc(item.name)}</div>
                    <div style="font-size:11px; color:var(--text-muted);">កូដ៖ ${msEsc(item.customId || item.id)} • $${Number(item.price || 0).toFixed(2)}</div>
                </div>
                <span style="font-size:11px; background:rgba(16,185,129,0.16); color:#10b981; padding:3px 9px; border-radius:999px; font-weight:900;">1:1 Auto</span>
            </div>`;
        if (btnSnap) btnSnap.textContent = '📸 ថត & លោតទៅមុខបន្ទាប់';
    }

    window.openMsPhotoCamera = function (mode = 'single', targetProd = null) {
        if (!window.isMobileSpeedEnabled()) return;
        ensureMsStyles();
        snapMode = mode;
        snapTargetItem = targetProd || null;
        if (mode === 'batch') {
            batchQueue = (window.inventory || []).filter(p => p && p.name && (!p.image || !String(p.image).trim()));
            if (!batchQueue.length) {
                if (!confirm('ទំនិញទាំងអស់មានរូបភាពរួចហើយ! តើចង់បើកថតប្តូររូបលើទំនិញទាំងអស់ដែរឬទេ?')) return;
                batchQueue = (window.inventory || []).filter(p => p && p.name);
            }
            batchIdx = 0;
        }
        let m = document.getElementById('skmMsPhotoModal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'skmMsPhotoModal';
            m.className = 'skm-ms-modal-bg';
            m.onclick = (e) => { if (e.target === m) window.closeMsPhotoCamera(); };
            m.innerHTML = `
                <div class="skm-ms-box">
                    <div class="skm-ms-head">
                        <strong style="font-size:15.5px; color:#10b981;">📸 កាមេរ៉ាថតរូបទំនិញភ្លាមៗ (1:1 • ~12KB មិនស៊ីមេ)</strong>
                        <button type="button" class="btn btn-outline" style="padding:4px 10px; border:none; font-size:18px;" onclick="window.closeMsPhotoCamera()">✕</button>
                    </div>
                    <div class="skm-ms-body">
                        <div id="skmMsBatchInfo" style="display:none; padding:9px 12px; border-radius:12px; background:rgba(56,189,248,0.09); border:1px dashed #38bdf8;"></div>
                        <div class="skm-ms-stage square">
                            <video id="skmMsSnapVideo" playsinline autoplay muted></video>
                            <div class="skm-ms-square-guide"></div>
                        </div>
                        <div id="skmMsSnapStatus" style="text-align:center; font-size:12px; font-weight:800; color:#38bdf8;"></div>
                        <div style="display:flex; gap:7px; flex-wrap:wrap;">
                            <button type="button" id="skmMsSkipBtn" class="btn btn-outline" style="display:none; padding:10px 12px;" onclick="window.skipMsBatchPhoto()">⏭️ រំលង</button>
                            <button type="button" id="skmMsSnapBtn" class="btn btn-success" style="flex:1; padding:11px; font-size:14px; font-weight:900;" onclick="window.captureMsPhotoNow()">📸 ថតរូបភ្លាម (~12KB WebP)</button>
                            <button type="button" class="btn btn-outline" style="padding:10px 11px; font-size:12px;" onclick="window.switchMsSnapCamera()" title="ប្តូរកាមេរ៉ា មុខ/ក្រោយ">🔄</button>
                        </div>
                        <div style="border-top:1px dashed var(--border); padding-top:8px;">
                            <div style="font-size:11px; font-weight:800; color:var(--text-muted); margin-bottom:5px;">🎨 ឬជ្រើសកាតពណ៌ (0 KB Storage — មិនបាច់ថតរូប)៖</div>
                            <div style="display:flex; gap:6px; flex-wrap:wrap;">
                                ${COLOR_TILE_SWATCHES.map(([hex, nm]) => `<button type="button" style="width:28px;height:28px;border-radius:8px;border:2px solid #fff;background:${hex};cursor:pointer;box-shadow:0 2px 5px rgba(0,0,0,0.25);" title="កាតពណ៌ ${nm} (0KB)" onclick="window.applyMsColorTile('${hex}')"></button>`).join('')}
                            </div>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(m);
        }
        renderBatchHeader();
        openMsModalWithBack('skmMsPhotoModal');
        startSnapCamera();
    };

    window.skipMsBatchPhoto = function () {
        batchIdx++;
        renderBatchHeader();
    };

    async function saveBatchProductImage(prod, newUrl, infoText) {
        const oldUrl = prod.image || '';
        prod.image = newUrl;
        const br = getBranch();
        const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${br}_inv_pro`;
        if (window.SKM && typeof window.SKM.safeSetItem === 'function') window.SKM.safeSetItem(invKey, JSON.stringify(window.inventory));
        else localStorage.setItem(invKey, JSON.stringify(window.inventory));
        if (oldUrl && oldUrl !== newUrl && typeof window.skmDeleteOldCloudImage === 'function') {
            window.skmDeleteOldCloudImage(oldUrl);
        }
        if (window.supabaseClient && navigator.onLine) {
            try {
                await window.supabaseClient.from('pos_products')
                    .update({ image: newUrl, updated_at: new Date().toISOString() })
                    .eq('id', String(prod.id)).eq('branch_id', br);
                if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
            } catch (e) {}
        }
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
        msToast(infoText);
    }

    window.skmUpdateProductImgBadge = updateProductImgInfoBadge;
    function updateProductImgInfoBadge(val, explicitKb = null, isCloud = null, cloudErr = '') {
        const pImgInp = document.getElementById('pImage');
        if (!pImgInp || !pImgInp.parentElement) return;
        let badge = document.getElementById('skmMsImgStatusBadge');
        if (!badge) {
            badge = document.createElement('div');
            badge.id = 'skmMsImgStatusBadge';
            badge.style.cssText = 'display:none; margin-top:6px; padding:5px 9px; border-radius:8px; font-size:11.5px; font-weight:800; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;';
            pImgInp.parentElement.after(badge);
        }
        const v = String(val || '').trim();
        if (!v) {
            badge.style.display = 'none';
            return;
        }
        const clearBtn = `<button type="button" onclick="const i=document.getElementById('pImage'); if(i){i.value=''; if(window.updateImagePreview) window.updateImagePreview('');} const b=document.getElementById('skmMsImgStatusBadge'); if(b) b.style.display='none';" style="border:1px solid rgba(239,68,68,0.45); background:rgba(239,68,68,0.12); color:#ef4444; border-radius:6px; padding:2px 7px; font-size:11px; font-weight:800; cursor:pointer;">🗑️ លុបរូប</button>`;
        if (v.startsWith('data:image/svg+xml')) {
            badge.style.cssText = 'display:flex; margin-top:6px; padding:5px 9px; border-radius:8px; font-size:11.5px; font-weight:800; align-items:center; justify-content:space-between; gap:8px; background:rgba(16,185,129,0.12); color:#059669; border:1px solid rgba(16,185,129,0.35);';
            badge.innerHTML = `<span>🎨 កាតពណ៌ 0 KB (មិនស៊ីមេ ១០០%)</span>${clearBtn}`;
        } else if (v.startsWith('http://') || v.startsWith('https://')) {
            badge.style.cssText = 'display:flex; margin-top:6px; padding:5px 9px; border-radius:8px; font-size:11.5px; font-weight:800; align-items:center; justify-content:space-between; gap:8px; background:rgba(16,185,129,0.12); color:#059669; border:1px solid rgba(16,185,129,0.35);';
            badge.innerHTML = `<span>☁️ Cloud URL ខ្លី${explicitKb ? ` (រូបដើមតែ ~${explicitKb} KB)` : ''} — មិនស៊ីទំហំ Database ទេ</span>${clearBtn}`;
        } else if (v.startsWith('data:image/')) {
            const kbNow = explicitKb != null ? explicitKb : Math.max(1, Math.round((v.length * 0.75) / 1024));
            badge.style.cssText = 'display:flex; margin-top:6px; padding:5px 9px; border-radius:8px; font-size:11.5px; font-weight:800; align-items:center; justify-content:space-between; gap:8px; background:rgba(245,158,11,0.12); color:#b45309; border:1px solid rgba(245,158,11,0.4);';
            badge.innerHTML = `<span>💾 WebP ទំហំពិតតែ ~${kbNow} KB (អក្សរវែងព្រោះជាកូដ Base64${cloudErr ? ' • Cloud: ' + msEsc(cloudErr.slice(0, 48)) : ''})</span>${clearBtn}`;
        } else {
            badge.style.display = 'none';
        }
    }

    window.applyMsColorTile = async function (hex) {
        if (snapMode === 'item' && snapTargetItem) {
            const uri = makeColorTileDataUri(hex, snapTargetItem.name);
            await saveBatchProductImage(snapTargetItem, uri, `🎨 ដាក់កាតពណ៌ 0KB សម្រាប់ "${snapTargetItem.name}"!`);
            window.closeMsPhotoCamera();
        } else if (snapMode === 'batch') {
            if (!batchQueue[batchIdx]) return;
            const prod = batchQueue[batchIdx];
            const uri = makeColorTileDataUri(hex, prod.name);
            await saveBatchProductImage(prod, uri, `🎨 ដាក់កាតពណ៌ 0KB សម្រាប់ "${prod.name}"!`);
            batchIdx++;
            renderBatchHeader();
        } else {
            const nm = (document.getElementById('pName')?.value || 'POS').trim();
            const uri = makeColorTileDataUri(hex, nm);
            const inp = document.getElementById('pImage');
            if (inp) inp.value = uri;
            if (typeof window.updateImagePreview === 'function') window.updateImagePreview(uri);
            updateProductImgInfoBadge(uri, 0, true, '');
            msToast('🎨 បានបំពាក់កាតពណ៌ 0KB ជោគជ័យ!');
            window.closeMsPhotoCamera();
        }
    };

    window.captureMsPhotoNow = async function () {
        if (snapMode === 'batch' && (!batchQueue.length || batchIdx >= batchQueue.length)) {
            return window.closeMsPhotoCamera();
        }
        const vid = document.getElementById('skmMsSnapVideo');
        const btn = document.getElementById('skmMsSnapBtn');
        if (!vid || vid.readyState < 2) return msToast('⚠️ កាមេរ៉ាមិនទាន់រួចរាល់ទេ!', true);

        const cap = document.createElement('canvas');
        cap.width = vid.videoWidth || 640;
        cap.height = vid.videoHeight || 640;
        cap.getContext('2d').drawImage(vid, 0, 0, cap.width, cap.height);

        if (btn) { btn.disabled = true; btn.textContent = '⏳ កំពុងបង្ហាប់ WebP & ផ្ទុក...'; }
        try {
            const res = await compressAndUploadSquareImage(cap, 360, 0.65);
            if (typeof window.playBeep === 'function') window.playBeep();
            if (snapMode === 'item' && snapTargetItem) {
                await saveBatchProductImage(snapTargetItem, res.url, `✅ ថតរូប "${snapTargetItem.name}" (${res.kb}KB ${res.cloud ? 'Cloud' : 'Local'})!`);
                window.closeMsPhotoCamera();
            } else if (snapMode === 'batch') {
                const prod = batchQueue[batchIdx];
                await saveBatchProductImage(prod, res.url, `✅ ថត "${prod.name}" (${res.kb}KB ${res.cloud ? 'Cloud' : 'Local'})!`);
                batchIdx++;
                renderBatchHeader();
            } else {
                const inp = document.getElementById('pImage');
                if (inp) inp.value = res.url;
                if (typeof window.updateImagePreview === 'function') window.updateImagePreview(res.url);
                updateProductImgInfoBadge(res.url, res.kb, res.cloud, res.cloudErr);
                if (res.cloud) {
                    msToast(`☁️ Upload រូបចូល Cloud ជោគជ័យ! ទំហំតែ ${res.kb} KB (URL ខ្លី)`);
                } else {
                    msToast(`✅ រក្សាទុក WebP ទំហំតែ ${res.kb} KB! (បើចង់បាន Link ខ្លី សូមបើក Storage shop_assets លើ Supabase)`);
                }
                window.closeMsPhotoCamera();
            }
        } finally {
            if (btn) btn.disabled = false;
            if (snapMode === 'single' && btn) btn.textContent = '📸 ថតរូបភ្លាម (~12KB WebP)';
        }
    };

    // =========================================================================
    // [3] 💵 SMART CHECKOUT TENDER + PAYMENT METHODS + SPLIT PAYMENT
    // =========================================================================
    let activePayMethod = 'cash'; // 'cash' | 'aba' | 'acleda' | 'card' | 'split'

    function buildSmartTenderSuggestions(totalUsd) {
        const tot = Math.max(0, parseFloat(totalUsd) || 0);
        if (tot <= 0) return [];
        const cands = new Set();
        const add = (v) => { if (v >= tot) cands.add(Number(v.toFixed(2))); };
        add(tot); // Exact
        const ceil1 = Math.ceil(tot);
        add(ceil1);
        const ceil5 = Math.ceil(tot / 5) * 5;
        add(ceil5);
        const ceil10 = Math.ceil(tot / 10) * 10;
        add(ceil10);
        const ceil20 = Math.ceil(tot / 20) * 20;
        add(ceil20);
        if (tot > 20) add(ceil10 + 10);
        if (tot > 50) add(Math.ceil(tot / 50) * 50);
        if (tot <= 100) add(100);
        return Array.from(cands).sort((a, b) => a - b).slice(0, 5);
    }

    function renderSmartCheckoutUI() {
        const modal = document.getElementById('checkoutModal');
        const totalEl = document.getElementById('checkoutTotalDisplay');
        let panel = document.getElementById('skmMsSmartCheckoutPanel');
        if (!window.isMobileSpeedEnabled()) {
            if (panel) panel.style.display = 'none';
            return;
        }
        if (!modal || !totalEl) return;
        ensureMsStyles();
        if (!panel) {
            panel = document.createElement('div');
            panel.id = 'skmMsSmartCheckoutPanel';
            panel.style.cssText = 'margin:0 0 14px; text-align:left; display:flex; flex-direction:column; gap:9px;';
            panel.innerHTML = `
                <div>
                    <div style="font-size:11.5px; font-weight:800; color:var(--text-muted); margin-bottom:5px;">💳 វិធីទូទាត់ប្រាក់ (Payment Method)៖</div>
                    <div class="skm-ms-pill-row" id="skmMsPayMethodRow">
                        <button type="button" class="skm-ms-pay-btn active" data-pm="cash" onclick="window.selectMsPayMethod('cash')">💵 សាច់ប្រាក់</button>
                        <button type="button" class="skm-ms-pay-btn" data-pm="aba" onclick="window.selectMsPayMethod('aba')">🏦 ABA/KHQR</button>
                        <button type="button" class="skm-ms-pay-btn" data-pm="acleda" onclick="window.selectMsPayMethod('acleda')">🏦 ACLEDA</button>
                        <button type="button" class="skm-ms-pay-btn" data-pm="card" onclick="window.selectMsPayMethod('card')">💳 កាត</button>
                        <button type="button" class="skm-ms-pay-btn" data-pm="split" onclick="window.selectMsPayMethod('split')">🔀 បង់លាយ</button>
                    </div>
                </div>
                <div id="skmMsSplitBox" style="display:none; padding:10px; border-radius:12px; background:rgba(16,185,129,0.08); border:1px dashed #10b981;">
                    <div style="font-size:11.5px; font-weight:900; color:#10b981; margin-bottom:6px;">🔀 បែងចែកការបង់ប្រាក់ (សាច់ប្រាក់ + ធនាគារ/ABA)៖</div>
                    <div style="display:grid; grid-template-columns:1fr 1fr 0.9fr; gap:7px;">
                        <div><label style="font-size:10.5px; font-weight:800;">💵 សាច់ប្រាក់ ($)</label><input type="number" step="0.01" min="0" id="skmMsSplitCash" class="form-control" style="width:100%; text-align:center; font-weight:900;" oninput="window.syncMsSplitInputs('cash')"></div>
                        <div><label style="font-size:10.5px; font-weight:800;">🏦 ធនាគារ ($)</label><input type="number" step="0.01" min="0" id="skmMsSplitBank" class="form-control" style="width:100%; text-align:center; font-weight:900;" oninput="window.syncMsSplitInputs('bank')"></div>
                        <div><label style="font-size:10.5px; font-weight:800;">ធនាគារ</label><select id="skmMsSplitBankName" class="form-control" style="width:100%; font-size:11.5px;"><option value="ABA">ABA</option><option value="ACLEDA">ACLEDA</option><option value="Wing">Wing</option><option value="Card">Card</option></select></div>
                    </div>
                </div>
                <div id="skmMsTenderWrap">
                    <div style="font-size:11px; font-weight:800; color:var(--text-muted); margin-bottom:4px;">⚡ ចុចរហ័សប្រាក់ទទួល (Smart Tender)៖</div>
                    <div id="skmMsTenderBtns" class="skm-ms-pill-row" style="justify-content:flex-start;"></div>
                </div>`;
            totalEl.after(panel);
        }
        panel.style.display = 'flex';
        activePayMethod = 'cash';
        window.selectMsPayMethod('cash', true);

        const tot = parseFloat(window.cartFinalUsd) || 0;
        const tenders = buildSmartTenderSuggestions(tot);
        const tBox = document.getElementById('skmMsTenderBtns');
        if (tBox) {
            tBox.innerHTML = tenders.map((amt, i) => `
                <button type="button" class="skm-ms-tender-btn" onclick="window.applyMsQuickTender(${amt})">
                    ${i === 0 ? '✓ ល្មម ' : ''}$${amt % 1 === 0 ? amt.toFixed(0) : amt.toFixed(2)}
                </button>`).join('');
        }
    }

    window.applyMsQuickTender = function (amt) {
        const u = document.getElementById('checkoutReceivedUsd');
        const r = document.getElementById('checkoutReceivedRiel');
        if (u) u.value = Number(amt).toFixed(2);
        if (r) r.value = '';
        if (typeof window.calculateChange === 'function') window.calculateChange();
    };

    window.syncMsSplitInputs = function (changedSide) {
        const tot = Math.max(0, parseFloat(window.cartFinalUsd) || 0);
        const cEl = document.getElementById('skmMsSplitCash');
        const bEl = document.getElementById('skmMsSplitBank');
        if (!cEl || !bEl) return;
        if (changedSide === 'cash') {
            const cVal = Math.max(0, parseFloat(cEl.value) || 0);
            bEl.value = Math.max(0, tot - cVal).toFixed(2);
        } else {
            const bVal = Math.max(0, parseFloat(bEl.value) || 0);
            cEl.value = Math.max(0, tot - bVal).toFixed(2);
        }
        const totalRecv = (parseFloat(cEl.value) || 0) + (parseFloat(bEl.value) || 0);
        const u = document.getElementById('checkoutReceivedUsd');
        const r = document.getElementById('checkoutReceivedRiel');
        if (u) u.value = totalRecv.toFixed(2);
        if (r) r.value = '';
        if (typeof window.calculateChange === 'function') window.calculateChange();
    };

    window.selectMsPayMethod = function (pm, isInit = false) {
        activePayMethod = pm;
        document.querySelectorAll('#skmMsPayMethodRow .skm-ms-pay-btn').forEach(b => {
            b.classList.toggle('active', b.getAttribute('data-pm') === pm);
        });
        const splitBox = document.getElementById('skmMsSplitBox');
        const tenderWrap = document.getElementById('skmMsTenderWrap');
        const tot = Math.max(0, parseFloat(window.cartFinalUsd) || 0);

        if (splitBox) splitBox.style.display = (pm === 'split') ? 'block' : 'none';
        if (tenderWrap) tenderWrap.style.display = (pm === 'cash') ? 'block' : 'none';

        if (pm === 'split') {
            const half = Number((tot / 2).toFixed(2));
            const cEl = document.getElementById('skmMsSplitCash');
            const bEl = document.getElementById('skmMsSplitBank');
            if (cEl) cEl.value = half.toFixed(2);
            if (bEl) bEl.value = Math.max(0, tot - half).toFixed(2);
            window.syncMsSplitInputs('cash');
        } else if (pm !== 'cash' && !isInit) {
            window.applyMsQuickTender(tot);
        }
    };

    // =========================================================================
    // [4] 📊 BACK-OFFICE REPORTS (VALUATION + SALES BREAKDOWN) + 📥 LOYVERSE CSV IMPORT
    // =========================================================================
    function classifyInvoicePayments(inv) {
        const st = String(inv.status || 'unpaid').toLowerCase();
        const tot = parseFloat(inv.totalAmount || inv.total || 0) || 0;
        const paid = st === 'paid' ? tot : (parseFloat(inv.paidUsd || inv.paidAmount || 0) || 0);
        const unpaid = Math.max(0, tot - paid);
        const out = { cash: 0, aba: 0, acleda: 0, card: 0, unpaid };
        if (paid <= 0) return out;

        if (inv.paymentBreakdown && typeof inv.paymentBreakdown === 'object') {
            out.cash += Number(inv.paymentBreakdown.cashUsd || 0);
            const bAmt = Number(inv.paymentBreakdown.bankUsd || 0);
            const bNm = String(inv.paymentBreakdown.bankName || 'ABA').toLowerCase();
            if (bNm.includes('acleda')) out.acleda += bAmt;
            else if (bNm.includes('card')) out.card += bAmt;
            else out.aba += bAmt;
            out.card += Number(inv.paymentBreakdown.cardUsd || 0);
            return out;
        }
        const pm = String(inv.paymentMethod || '').toLowerCase();
        const nt = String(inv.note || '').toLowerCase();
        const splitMatch = String(inv.note || '').match(/split\s*\(\s*cash\s*\$([0-9.]+)\s*\+\s*([a-z0-9_\- ]+?)\s*\$([0-9.]+)\s*\)/i);
        if (splitMatch) {
            const sc = Math.max(0, parseFloat(splitMatch[1]) || 0);
            const bankNm = String(splitMatch[2] || 'aba').trim().toLowerCase();
            const sb = Math.max(0, parseFloat(splitMatch[3]) || 0);
            out.cash += sc;
            if (bankNm.includes('acleda')) out.acleda += sb;
            else if (bankNm.includes('card')) out.card += sb;
            else out.aba += sb;
            return out;
        }
        if (pm === 'aba' || nt.includes('[aba') || nt.includes('khqr')) out.aba += paid;
        else if (pm === 'acleda' || nt.includes('[acleda')) out.acleda += paid;
        else if (pm === 'card' || nt.includes('[card')) out.card += paid;
        else out.cash += paid;
        return out;
    }

    function getReportDateBounds() {
        const rng = document.getElementById('skmMsRepRange')?.value || 'today';
        const now = new Date();
        const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        if (rng === 'today') return { from: startToday, to: Infinity, label: 'ថ្ងៃនេះ' };
        if (rng === '7d') return { from: startToday - 6 * 86400000, to: Infinity, label: '៧ ថ្ងៃចុងក្រោយ' };
        if (rng === 'month') return { from: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), to: Infinity, label: 'ខែនេះ' };
        return { from: 0, to: Infinity, label: 'ទាំងអស់' };
    }

    window.openMsBackOfficeReports = function (defaultTab = 'valuation') {
        if (!window.isMobileSpeedEnabled()) return;
        if (!isMgrOrAdmin()) return msToast('⛔ មានតែ Admin ឬ Manager ប៉ុណ្ណោះអាចមើលរបាយការណ៍លម្អិតបាន!', true);
        ensureMsStyles();
        let m = document.getElementById('skmMsReportsModal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'skmMsReportsModal';
            m.className = 'skm-ms-modal-bg';
            m.onclick = (e) => { if (e.target === m) m.classList.remove('open'); };
            m.innerHTML = `
                <div class="skm-ms-box wide">
                    <div class="skm-ms-head">
                        <strong style="font-size:16px; color:#10b981;">📊 របាយការណ៍ Back Office & Loyverse Migrator</strong>
                        <button type="button" class="btn btn-outline" style="padding:4px 10px; border:none; font-size:18px;" onclick="document.getElementById('skmMsReportsModal').classList.remove('open')">✕</button>
                    </div>
                    <div class="skm-ms-body">
                        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; justify-content:space-between; border-bottom:1px solid var(--border); padding-bottom:10px;">
                            <div style="display:flex; gap:5px; flex-wrap:wrap;">
                                <button type="button" class="btn btn-outline skm-ms-rtab" data-t="valuation" style="padding:6px 10px; font-size:12px;" onclick="window.switchMsReportTab('valuation')">📦 តម្លៃស្តុកសរុប</button>
                                <button type="button" class="btn btn-outline skm-ms-rtab" data-t="payment" style="padding:6px 10px; font-size:12px;" onclick="window.switchMsReportTab('payment')">💳 តាមប្រភេទបង់ប្រាក់</button>
                                <button type="button" class="btn btn-outline skm-ms-rtab" data-t="category" style="padding:6px 10px; font-size:12px;" onclick="window.switchMsReportTab('category')">📂 តាមប្រភេទទំនិញ</button>
                                <button type="button" class="btn btn-outline skm-ms-rtab" data-t="employee" style="padding:6px 10px; font-size:12px;" onclick="window.switchMsReportTab('employee')">👤 តាមបុគ្គលិក</button>
                                <button type="button" class="btn btn-outline skm-ms-rtab" data-t="loyverse" style="padding:6px 10px; font-size:12px; border-color:#8b5cf6; color:#8b5cf6;" onclick="window.switchMsReportTab('loyverse')">📥 Import ពី Loyverse</button>
                            </div>
                            <div id="skmMsRepRangeWrap" style="display:flex; gap:6px; align-items:center;">
                                <select id="skmMsRepRange" class="form-control" style="width:auto; font-size:12px; height:34px; padding:2px 8px;" onchange="window.renderCurrentMsReport()">
                                    <option value="today">📅 ថ្ងៃនេះ</option>
                                    <option value="7d">📅 ៧ ថ្ងៃចុងក្រោយ</option>
                                    <option value="month" selected>📅 ខែនេះ</option>
                                    <option value="all">📅 ទាំងអស់</option>
                                </select>
                                <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="window.exportCurrentMsReportCsv()">📥 CSV</button>
                            </div>
                        </div>
                        <div id="skmMsRepContent"></div>
                    </div>
                </div>`;
            document.body.appendChild(m);
        }
        openMsModalWithBack('skmMsReportsModal');
        window.switchMsReportTab(defaultTab);
    };

    let activeMsReportTab = 'valuation';
    let lastReportCsv = { filename: 'report.csv', rows: [] };

    window.switchMsReportTab = function (t) {
        activeMsReportTab = t;
        document.querySelectorAll('#skmMsReportsModal .skm-ms-rtab').forEach(b => {
            const on = b.getAttribute('data-t') === t;
            b.style.background = on ? '#10b981' : '';
            b.style.color = on ? '#fff' : '';
            b.style.borderColor = on ? '#10b981' : '';
        });
        const rw = document.getElementById('skmMsRepRangeWrap');
        if (rw) rw.style.display = (t === 'valuation' || t === 'loyverse') ? 'none' : 'flex';
        window.renderCurrentMsReport();
    };

    window.renderCurrentMsReport = function () {
        const box = document.getElementById('skmMsRepContent');
        if (!box) return;

        if (activeMsReportTab === 'loyverse') {
            renderLoyverseMigratorUI(box);
            return;
        }

        if (activeMsReportTab === 'valuation') {
            const inv = (window.inventory || []).filter(p => p && p.name);
            let totUnits = 0, totCost = 0, totRetail = 0;
            const byCat = {};
            inv.forEach(p => {
                const q = Math.max(0, parseFloat(p.qty) || 0);
                const c = Math.max(0, parseFloat(p.cost) || 0);
                const r = Math.max(0, parseFloat(p.price) || 0);
                const cat = String(p.category || 'ទូទៅ').trim() || 'ទូទៅ';
                totUnits += q; totCost += q * c; totRetail += q * r;
                if (!byCat[cat]) byCat[cat] = { cat, skus: 0, qty: 0, cost: 0, retail: 0 };
                byCat[cat].skus++; byCat[cat].qty += q; byCat[cat].cost += q * c; byCat[cat].retail += q * r;
            });
            const potProfit = totRetail - totCost;
            const marginPct = totRetail > 0 ? (potProfit / totRetail * 100) : 0;
            const catRows = Object.values(byCat).sort((a, b) => b.retail - a.retail);
            lastReportCsv = {
                filename: `SKM_Inventory_Valuation_${getBranch()}.csv`,
                rows: [['Category', 'SKUs', 'StockQty', 'TotalCostUSD', 'TotalRetailUSD', 'PotentialProfitUSD', 'MarginPct'],
                    ...catRows.map(x => [x.cat, x.skus, x.qty, x.cost.toFixed(2), x.retail.toFixed(2), (x.retail - x.cost).toFixed(2), (x.retail > 0 ? ((x.retail - x.cost) / x.retail * 100).toFixed(1) : '0.0')])]
            };
            box.innerHTML = `
                <div class="skm-ms-kpi-grid" style="margin-bottom:12px;">
                    <div class="skm-ms-kpi"><div style="font-size:11px;color:var(--text-muted);">💰 ដើមទុនស្តុកសរុប (Cost Value)</div><div style="font-size:19px;font-weight:900;color:#38bdf8;">$${totCost.toFixed(2)}</div><div style="font-size:11px;color:var(--text-muted);">${inv.length} មុខ • ${totUnits.toLocaleString()} ឯកតា</div></div>
                    <div class="skm-ms-kpi"><div style="font-size:11px;color:var(--text-muted);">🏷️ តម្លៃលក់សរុប (Retail Value)</div><div style="font-size:19px;font-weight:900;color:#10b981;">$${totRetail.toFixed(2)}</div></div>
                    <div class="skm-ms-kpi"><div style="font-size:11px;color:var(--text-muted);">📈 ចំណេញរំពឹងទុក (Potential Profit)</div><div style="font-size:19px;font-weight:900;color:#f59e0b;">$${potProfit.toFixed(2)}</div><div style="font-size:11px;color:#10b981;font-weight:800;">Margin ${marginPct.toFixed(1)}%</div></div>
                </div>
                <div style="overflow-x:auto; max-height:360px;">
                    <table class="skm-ms-tbl">
                        <thead><tr><th>ប្រភេទទំនិញ</th><th>មុខ</th><th>ស្តុកសរុប</th><th>ដើមទុនសរុប</th><th>តម្លៃលក់សរុប</th><th>ចំណេញរំពឹងទុក</th><th>Margin</th></tr></thead>
                        <tbody>${catRows.map(x => {
                            const pf = x.retail - x.cost;
                            const mp = x.retail > 0 ? (pf / x.retail * 100).toFixed(1) : '0.0';
                            return `<tr><td><b>${msEsc(x.cat)}</b></td><td>${x.skus}</td><td>${x.qty}</td><td>$${x.cost.toFixed(2)}</td><td><b style="color:#10b981;">$${x.retail.toFixed(2)}</b></td><td><b>$${pf.toFixed(2)}</b></td><td>${mp}%</td></tr>`;
                        }).join('')}</tbody>
                    </table>
                </div>`;
            return;
        }

        const { from, to } = getReportDateBounds();
        const invs = (window.invoices || []).filter(inv => {
            if (!inv) return false;
            const st = String(inv.status || '').toLowerCase();
            if (st === 'cancelled' || st === 'void' || st === 'refunded') return false;
            const ts = Number(inv.timestamp) || Date.parse(inv.date || '') || 0;
            return ts >= from && ts <= to;
        });

        if (activeMsReportTab === 'payment') {
            const sums = { cash: 0, aba: 0, acleda: 0, card: 0, unpaid: 0 };
            invs.forEach(inv => {
                const c = classifyInvoicePayments(inv);
                sums.cash += c.cash; sums.aba += c.aba; sums.acleda += c.acleda; sums.card += c.card; sums.unpaid += c.unpaid;
            });
            const totPaid = sums.cash + sums.aba + sums.acleda + sums.card;
            const grand = totPaid + sums.unpaid;
            const rows = [
                ['💵 សាច់ប្រាក់ (Cash)', sums.cash, '#10b981'],
                ['🏦 ABA / KHQR', sums.aba, '#0284c7'],
                ['🏦 ACLEDA', sums.acleda, '#2563eb'],
                ['💳 កាតធនាគារ (Card)', sums.card, '#8b5cf6'],
                ['📝 រង់ចាំទូទាត់ / ជំពាក់ (Unpaid)', sums.unpaid, '#f59e0b']
            ];
            lastReportCsv = {
                filename: `SKM_Sales_By_Payment_${getBranch()}.csv`,
                rows: [['PaymentType', 'AmountUSD', 'SharePct'], ...rows.map(([n, v]) => [n, v.toFixed(2), grand > 0 ? (v / grand * 100).toFixed(1) : '0.0'])]
            };
            box.innerHTML = `
                <div class="skm-ms-kpi-grid" style="margin-bottom:12px;">
                    <div class="skm-ms-kpi"><div style="font-size:11px;color:var(--text-muted);">💵 សរុបលុយទទួលបាន</div><div style="font-size:19px;font-weight:900;color:#10b981;">$${totPaid.toFixed(2)}</div><div style="font-size:11px;color:var(--text-muted);">${invs.length} វិក្កយបត្រ</div></div>
                    <div class="skm-ms-kpi"><div style="font-size:11px;color:var(--text-muted);">💵 សាច់ប្រាក់ក្នុងទូរ</div><div style="font-size:19px;font-weight:900;color:#34d399;">$${sums.cash.toFixed(2)}</div></div>
                    <div class="skm-ms-kpi"><div style="font-size:11px;color:var(--text-muted);">🏦 ចូលកុងធនាគារសរុប</div><div style="font-size:19px;font-weight:900;color:#38bdf8;">$${(sums.aba + sums.acleda + sums.card).toFixed(2)}</div></div>
                </div>
                <div style="display:flex; flex-direction:column; gap:8px;">
                    ${rows.map(([nm, val, col]) => {
                        const pct = grand > 0 ? (val / grand * 100) : 0;
                        return `<div style="padding:10px 12px; border:1px solid var(--border); border-radius:10px;">
                            <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:800; margin-bottom:5px;">
                                <span>${nm}</span><span style="color:${col};">$${val.toFixed(2)} (${pct.toFixed(1)}%)</span>
                            </div>
                            <div style="height:7px; background:rgba(148,163,184,0.2); border-radius:999px; overflow:hidden;"><div style="width:${pct.toFixed(1)}%; height:100%; background:${col};"></div></div>
                        </div>`;
                    }).join('')}
                </div>`;
            return;
        }

        if (activeMsReportTab === 'category') {
            const map = {};
            const invById = new Map((window.inventory || []).filter(Boolean).map(p => [String(p.id), p]));
            invs.forEach(inv => {
                (inv.items || []).forEach(it => {
                    if (!it) return;
                    const pRef = invById.get(String(it.id)) || {};
                    const cat = String(it.category || pRef.category || 'ទូទៅ').trim() || 'ទូទៅ';
                    const q = Math.max(1, parseInt(it.cartQty ?? it.qty ?? 1) || 1);
                    const rev = (parseFloat(it.price) || 0) * q;
                    const cost = (parseFloat(it.cost) || parseFloat(pRef.cost) || 0) * q;
                    if (!map[cat]) map[cat] = { cat, qty: 0, rev: 0, cost: 0 };
                    map[cat].qty += q; map[cat].rev += rev; map[cat].cost += cost;
                });
            });
            const rows = Object.values(map).sort((a, b) => b.rev - a.rev);
            lastReportCsv = {
                filename: `SKM_Sales_By_Category_${getBranch()}.csv`,
                rows: [['Category', 'QtySold', 'RevenueUSD', 'CostUSD', 'GrossProfitUSD'], ...rows.map(x => [x.cat, x.qty, x.rev.toFixed(2), x.cost.toFixed(2), (x.rev - x.cost).toFixed(2)])]
            };
            box.innerHTML = `<div style="overflow-x:auto; max-height:390px;"><table class="skm-ms-tbl">
                <thead><tr><th>ប្រភេទទំនិញ</th><th>ចំនួនលក់</th><th>ចំណូលលក់</th><th>ដើមទុន</th><th>ចំណេញដុល</th></tr></thead>
                <tbody>${rows.length ? rows.map(x => `<tr><td><b>${msEsc(x.cat)}</b></td><td>${x.qty}</td><td><b style="color:#10b981;">$${x.rev.toFixed(2)}</b></td><td>$${x.cost.toFixed(2)}</td><td><b style="color:#38bdf8;">$${(x.rev - x.cost).toFixed(2)}</b></td></tr>`).join('') : '<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--text-muted);">គ្មានទិន្នន័យលក់ក្នុងអំឡុងពេលនេះទេ</td></tr>'}</tbody>
            </table></div>`;
            return;
        }

        if (activeMsReportTab === 'employee') {
            const map = {};
            invs.forEach(inv => {
                const s = String(inv.seller || inv.cashier || 'System').trim();
                const tot = parseFloat(inv.totalAmount || inv.total || 0) || 0;
                const st = String(inv.status || 'unpaid').toLowerCase();
                if (!map[s]) map[s] = { seller: s, count: 0, sales: 0, unpaid: 0 };
                map[s].count++;
                map[s].sales += tot;
                if (st !== 'paid') map[s].unpaid += Math.max(0, tot - (parseFloat(inv.paidUsd || inv.paidAmount || 0) || 0));
            });
            const rows = Object.values(map).sort((a, b) => b.sales - a.sales);
            lastReportCsv = {
                filename: `SKM_Sales_By_Employee_${getBranch()}.csv`,
                rows: [['Employee', 'Invoices', 'TotalSalesUSD', 'AvgTicketUSD', 'UnpaidUSD'], ...rows.map(x => [x.seller, x.count, x.sales.toFixed(2), (x.count ? x.sales / x.count : 0).toFixed(2), x.unpaid.toFixed(2)])]
            };
            box.innerHTML = `<div style="overflow-x:auto; max-height:390px;"><table class="skm-ms-tbl">
                <thead><tr><th>បុគ្គលិក (Employee)</th><th>ចំនួនវិក្កយបត្រ</th><th>លក់សរុប</th><th>មធ្យម/វិក្កយបត្រ</th><th>វិក្កយបត្រជំពាក់</th></tr></thead>
                <tbody>${rows.length ? rows.map(x => `<tr><td><b>👤 ${msEsc(x.seller)}</b></td><td>${x.count}</td><td><b style="color:#10b981;">$${x.sales.toFixed(2)}</b></td><td>$${(x.count ? x.sales / x.count : 0).toFixed(2)}</td><td style="color:${x.unpaid > 0 ? '#f59e0b' : 'inherit'};">$${x.unpaid.toFixed(2)}</td></tr>`).join('') : '<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--text-muted);">គ្មានទិន្នន័យបុគ្គលិកទេ</td></tr>'}</tbody>
            </table></div>`;
        }
    };

    window.exportCurrentMsReportCsv = function () {
        if (!lastReportCsv.rows || !lastReportCsv.rows.length) return msToast('⚠️ គ្មានទិន្នន័យសម្រាប់ Export ទេ!', true);
        const csv = '\uFEFF' + lastReportCsv.rows.map(r => r.map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = lastReportCsv.filename;
        a.click();
    };

    // --- 📥 1-CLICK LOYVERSE CSV MIGRATOR (RFC-4180 Multi-Line Safe + Pharmacy Ready) ---
    let parsedLoyverseItems = [];
    let rawLoyverseRows = null;

    // Proper RFC-4180 CSV parser: supports quoted multi-line fields (e.g. GS1/QR Barcodes with newlines!)
    function parseCsvSafe(text) {
        const src = String(text || '').replace(/^\uFEFF/, '');
        const rows = [];
        let row = [], cur = '', inQ = false;
        for (let i = 0; i < src.length; i++) {
            const ch = src[i];
            if (inQ) {
                if (ch === '"' && src[i + 1] === '"') { cur += '"'; i++; }
                else if (ch === '"') inQ = false;
                else cur += ch;
            } else {
                if (ch === '"') inQ = true;
                else if (ch === ',') { row.push(cur.trim()); cur = ''; }
                else if (ch === '\r' || ch === '\n') {
                    if (ch === '\r' && src[i + 1] === '\n') i++;
                    row.push(cur.trim());
                    if (row.some(cell => cell !== '')) rows.push(row);
                    row = []; cur = '';
                } else {
                    cur += ch;
                }
            }
        }
        if (cur !== '' || row.length > 0) {
            row.push(cur.trim());
            if (row.some(cell => cell !== '')) rows.push(row);
        }
        return rows;
    }

    function extractExpiryFromBarcodeText(txt) {
        const s = String(txt || '');
        if (!s) return '';
        const months = { jan:'01', feb:'02', mar:'03', apr:'04', may:'05', jun:'06', jul:'07', aug:'08', sep:'09', oct:'10', nov:'11', dec:'12' };
        const lastDay = (y, m) => String(new Date(Number(y), Number(m), 0).getDate()).padStart(2, '0');
        // 1. GS1 (17)YYMMDD or 01<14digits>17<YYMMDD>
        const gs1 = s.match(/(?:\(17\)|^01\d{14}17)(\d{2})(\d{2})(\d{2})/);
        if (gs1) {
            const yr = '20' + gs1[1], mo = gs1[2], dy = gs1[3] === '00' ? lastDay(yr, mo) : gs1[3];
            if (+mo >= 1 && +mo <= 12) return `${yr}-${mo}-${dy}`;
        }
        // 2. "Exp 18-Feb-2027" or "EXP DATE : MAR-2028"
        const m1 = s.match(/exp(?:iry)?(?:\s*date)?\s*[:\-]?\s*(?:(\d{1,2})[\s\-\/])?([a-z]{3})[\s\-\/](20\d{2})/i);
        if (m1) {
            const mo = months[m1[2].toLowerCase()];
            if (mo) {
                const yr = m1[3], dy = m1[1] ? String(m1[1]).padStart(2, '0') : lastDay(yr, mo);
                return `${yr}-${mo}-${dy}`;
            }
        }
        return '';
    }

    function cleanLoyverseBarcode(rawBar) {
        // Strip hidden ASCII control characters (e.g. GS1 \x1d group separator)
        const s = String(rawBar || '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
        if (!s) return { code: '', extraNote: '', expiry: '' };
        const expiry = extractExpiryFromBarcodeText(s);
        if (!/[\r\n]/.test(s)) return { code: s, extraNote: '', expiry };
        const lines = s.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        const gtinMatch = s.match(/(?:gtin|ean|upc|barcode)[^0-9]*([0-9]{8,18})/i);
        const code = gtinMatch ? gtinMatch[1] : lines[0];
        return { code, extraNote: lines.join(' | '), expiry };
    }

    function renderLoyverseMigratorUI(box) {
        rawLoyverseRows = null;
        parsedLoyverseItems = [];
        box.innerHTML = `
            <div style="padding:14px; border-radius:14px; border:1px dashed #8b5cf6; background:rgba(139,92,246,0.08); display:flex; flex-direction:column; gap:10px;">
                <div style="font-size:14px; font-weight:900; color:#8b5cf6;">🔄 ប្តូរទំនិញពី Loyverse POS ចូល SKM POS ក្នុង ១ នាទី</div>
                <div style="font-size:12px; color:var(--text-muted); line-height:1.5;">
                    ១. ចូល Loyverse Back Office ➔ Items ➔ <b>Export</b> ជាឯកសារ <code>.csv</code><br>
                    ២. ជ្រើសឯកសារ <code>.csv</code> នៅខាងក្រោម — គាំទ្រ Barcode ច្រើនបន្ទាត់, ទាញ SKU ត្រឹមត្រូវ និងដាក់ស្តុក/ប្រភេទលំនាំដើមអូតូ
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(175px, 1fr)); gap:8px; background:rgba(15,23,42,0.06); padding:9px 11px; border-radius:10px; border:1px solid var(--border);">
                    <div>
                        <label style="font-size:11px; font-weight:800; display:block; margin-bottom:3px;">📦 ស្តុកលំនាំដើម (ពេល Track stock = N ឬទទេ)៖</label>
                        <input type="number" id="skmLoyDefaultQty" class="form-control" min="0" value="100" style="width:100%; height:34px; font-weight:900; text-align:center;" oninput="window.rebuildLoyversePreview()">
                    </div>
                    <div>
                        <label style="font-size:11px; font-weight:800; display:block; margin-bottom:3px;">📂 ប្រភេទលំនាំដើម (ពេល Category ទទេ)៖</label>
                        <input type="text" id="skmLoyDefaultCat" class="form-control" value="ឱសថ" placeholder="ឧ. ឱសថ, ទូទៅ..." style="width:100%; height:34px; font-weight:800;" oninput="window.rebuildLoyversePreview()">
                    </div>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                    <input type="file" id="skmLoyverseCsvInp" accept=".csv" style="display:none;" onchange="window.previewLoyverseCsvFile(event)">
                    <button type="button" class="btn btn-primary" style="background:#8b5cf6; border:none;" onclick="document.getElementById('skmLoyverseCsvInp').click()">📂 ជ្រើសឯកសារ Loyverse (.csv)</button>
                    <button type="button" id="skmLoyverseCommitBtn" class="btn btn-success" style="display:none;" onclick="window.commitLoyverseImportNow()">✅ យល់ព្រមនាំចូលទាំងអស់</button>
                </div>
                <div id="skmLoyversePreviewBox" style="font-size:12px;"></div>
            </div>`;
    }

    window.rebuildLoyversePreview = function () {
        if (!Array.isArray(rawLoyverseRows) || rawLoyverseRows.length < 2) return;
        const rows = rawLoyverseRows;
        const headers = rows[0].map(h => h.toLowerCase().trim());
        // Priority-ordered finder: checks predicate[0] across all columns first, then predicate[1], etc.
        const findCol = (preds) => {
            for (const fn of preds) {
                const idx = headers.findIndex(fn);
                if (idx !== -1) return idx;
            }
            return -1;
        };

        const iName  = findCol([h => h === 'name', h => h.includes('item name'), h => h.includes('ឈ្មោះ')]);
        const iCat   = findCol([h => h === 'category', h => h.includes('ប្រភេទ')]);
        const iCost  = findCol([h => h === 'cost', h => h.includes('ដើម')]);
        const iPrice = findCol([h => h.startsWith('price ['), h => h === 'default price', h => h === 'price', h => h.includes('តម្លៃលក់')]);
        const iQty   = findCol([h => h.startsWith('in stock ['), h => h === 'in stock', h => h === 'stock', h => h.includes('ស្តុក')]);
        const iTrack = findCol([h => h === 'track stock']);
        const iBar   = findCol([h => h === 'barcode', h => h.includes('បាកូដ')]);
        const iSku   = findCol([h => h === 'sku', h => h === 'ref', h => h === 'handle']);
        const iDesc  = findCol([h => h === 'description', h => h.includes('ពណ៌នា')]);

        if (iName === -1) return msToast('❌ មិនឃើញជួរឈរ "Name" ក្នុងឯកសារ CSV ទេ!', true);

        const defQty = Math.max(0, parseInt(document.getElementById('skmLoyDefaultQty')?.value, 10) || 0);
        const defCat = (document.getElementById('skmLoyDefaultCat')?.value || '').trim();

        parsedLoyverseItems = [];
        const variablePriceNames = [];

        for (let i = 1; i < rows.length; i++) {
            const r = rows[i];
            const name = (r[iName] || '').trim();
            if (!name) continue;

            const rawPriceStr = iPrice >= 0 ? String(r[iPrice] || '').trim() : '';
            const isVarPrice = rawPriceStr !== '' && isNaN(parseFloat(rawPriceStr.replace(/[^0-9.-]/g, '')));
            if (isVarPrice) variablePriceNames.push(name);
            const price = isVarPrice ? 0 : (parseFloat(rawPriceStr.replace(/[^0-9.-]/g, '')) || 0);
            const cost  = iCost >= 0 ? (parseFloat(String(r[iCost] || '').replace(/[^0-9.-]/g, '')) || 0) : 0;

            const rawQtyStr = iQty >= 0 ? String(r[iQty] || '').trim() : '';
            const trackFlag = iTrack >= 0 ? String(r[iTrack] || '').trim().toUpperCase() : '';
            let qty = 0;
            if (rawQtyStr !== '' && !isNaN(parseFloat(rawQtyStr))) {
                qty = Math.max(0, Math.round(parseFloat(rawQtyStr)));
            } else if (trackFlag === 'N' || rawQtyStr === '') {
                qty = defQty;
            }

            const barObj = iBar >= 0 ? cleanLoyverseBarcode(r[iBar]) : { code: '', extraNote: '' };
            const skuVal = (iSku >= 0 && r[iSku]) ? String(r[iSku]).trim() : '';
            const code = barObj.code || skuVal || ('SKM' + Math.floor(100000 + Math.random() * 900000));
            const rawCat = iCat >= 0 ? String(r[iCat] || '').trim() : '';
            const rawDesc = iDesc >= 0 ? String(r[iDesc] || '').trim() : '';

            parsedLoyverseItems.push({
                customId: code,
                sku: skuVal,
                barcode: barObj.code,
                expiry: barObj.expiry || '',
                name,
                category: rawCat || defCat,
                cost,
                price,
                qty,
                desc: rawDesc || barObj.extraNote
            });
        }

        const pBox = document.getElementById('skmLoyversePreviewBox');
        const cBtn = document.getElementById('skmLoyverseCommitBtn');
        if (!parsedLoyverseItems.length) {
            if (pBox) pBox.innerHTML = '<span style="color:#ef4444;">រកមិនឃើញទំនិញត្រឹមត្រូវទេ!</span>';
            if (cBtn) cBtn.style.display = 'none';
            return;
        }
        if (cBtn) { cBtn.style.display = 'inline-flex'; cBtn.textContent = `✅ នាំចូលទំនិញទាំង ${parsedLoyverseItems.length} មុខឥឡូវនេះ`; }
        if (pBox) {
            const barCounts = {};
            parsedLoyverseItems.forEach(x => { if (x.barcode) barCounts[x.barcode] = (barCounts[x.barcode] || 0) + 1; });
            const sharedBarCount = Object.values(barCounts).filter(c => c > 1).length;
            const expFoundCount = parsedLoyverseItems.filter(x => x.expiry).length;
            const varWarn = [
                variablePriceNames.length ? `<div style="margin-bottom:5px; padding:6px 10px; border-radius:8px; background:rgba(245,158,11,0.14); border:1px solid rgba(245,158,11,0.45); color:#b45309; font-weight:800;">⚠️ មាន ${variablePriceNames.length} មុខតម្លៃជា "variable" (ដាក់ $0.00 សិន — អាចកែតម្លៃពេលក្រោយ)៖ ${msEsc(variablePriceNames.slice(0, 5).join(', '))}</div>` : '',
                sharedBarCount > 0 ? `<div style="margin-bottom:5px; padding:6px 10px; border-radius:8px; background:rgba(56,189,248,0.12); border:1px solid rgba(56,189,248,0.4); color:#0284c7; font-weight:800;">🛡️ រកឃើញបាកូដស្ទួន ${sharedBarCount} កូដ (រក្សាទុកគ្រប់មុខមិនឱ្យសរសេរជាន់គ្នាទេ ហើយពេលស្កេនលើ POS នឹងបង្ហាញឱ្យរើសមុខថ្នាំត្រឹមត្រូវ)</div>` : '',
                expFoundCount > 0 ? `<div style="margin-bottom:5px; padding:5px 10px; border-radius:8px; background:rgba(16,185,129,0.12); border:1px solid rgba(16,185,129,0.35); color:#059669; font-weight:800;">📅 ទាញយកថ្ងៃផុតកំណត់ (Expiry) ស្វ័យប្រវត្តិពីកូដ QR បាន ${expFoundCount} មុខ!</div>` : ''
            ].filter(Boolean).join('');
            pBox.innerHTML = `
                <div style="color:#10b981; font-weight:900; margin-bottom:6px;">✅ រកឃើញទំនិញ ${parsedLoyverseItems.length} មុខពី Loyverse (គំរូ ៨ មុខដំបូង)៖</div>
                ${varWarn}
                <div style="overflow-x:auto;"><table class="skm-ms-tbl">
                    <thead><tr><th>កូដ / Barcode</th><th>ឈ្មោះទំនិញ</th><th>ប្រភេទ</th><th>ដើម ($)</th><th>លក់ ($)</th><th>ស្តុក</th></tr></thead>
                    <tbody>${parsedLoyverseItems.slice(0, 8).map(x => `<tr><td>${msEsc(x.customId)}</td><td><b>${msEsc(x.name)}</b></td><td>${msEsc(x.category || '-')}</td><td>$${x.cost.toFixed(2)}</td><td>$${x.price.toFixed(2)}</td><td>${x.qty}</td></tr>`).join('')}</tbody>
                </table></div>`;
        }
    };

    window.previewLoyverseCsvFile = function (e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            const rows = parseCsvSafe(ev.target.result);
            if (rows.length < 2) return msToast('⚠️ ឯកសារ CSV គ្មានទិន្នន័យទេ!', true);
            rawLoyverseRows = rows;
            window.rebuildLoyversePreview();
        };
        reader.readAsText(file);
        e.target.value = '';
    };

    window.commitLoyverseImportNow = async function () {
        if (!parsedLoyverseItems.length) return;
        const btn = document.getElementById('skmLoyverseCommitBtn');
        if (btn) { btn.disabled = true; btn.textContent = '⏳ កំពុងនាំចូល & Sync Cloud...'; }
        if (!Array.isArray(window.inventory)) window.inventory = [];

        const br = getBranch();
        const safeBr = String(br || 'br1').replace(/[^a-zA-Z0-9_-]/g, '_');
        let added = 0, updated = 0;
        const synced = [];

        // Match ONLY by branch-scoped unique SKU ID when SKU exists (prevents losing items with shared barcodes!)
        parsedLoyverseItems.forEach((it, idx) => {
            const safeSku = it.sku ? String(it.sku).replace(/[^a-zA-Z0-9_-]/g, '_') : '';
            const expectedId = safeSku ? `P_${safeBr}_${safeSku}` : '';
            const legacyId = safeSku ? `P_${safeSku}` : '';

            let exIdx = -1;
            if (expectedId) {
                exIdx = window.inventory.findIndex(p => p && (
                    String(p.id || '') === expectedId ||
                    String(p.id || '') === legacyId
                ));
            } else {
                exIdx = window.inventory.findIndex(p => p &&
                    String(p.name || '').trim().toLowerCase() === it.name.toLowerCase() &&
                    (!it.barcode || String(p.customId || '').trim().toLowerCase() === it.barcode.toLowerCase())
                );
            }

            if (exIdx >= 0) {
                window.inventory[exIdx] = Object.assign({}, window.inventory[exIdx], {
                    customId: it.customId,
                    name: it.name,
                    category: it.category || window.inventory[exIdx].category,
                    cost: it.cost,
                    price: it.price,
                    qty: it.qty,
                    expiry: it.expiry || window.inventory[exIdx].expiry || '',
                    desc: it.desc || window.inventory[exIdx].desc,
                    description: it.desc || window.inventory[exIdx].description
                });
                synced.push(window.inventory[exIdx]);
                updated++;
            } else {
                const newP = {
                    id: expectedId || ('P_' + safeBr + '_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).slice(2, 5)),
                    customId: it.customId,
                    name: it.name,
                    category: it.category,
                    cost: it.cost,
                    price: it.price,
                    riel: 0,
                    unit: 'ឯកតា',
                    qty: it.qty,
                    condition: '',
                    expiry: it.expiry || '',
                    image: '',
                    desc: it.desc,
                    description: it.desc
                };
                window.inventory.push(newP);
                synced.push(newP);
                added++;
            }
        });

        localStorage.setItem(typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${br}_inv_pro`, JSON.stringify(window.inventory));
        let cloudErrCount = 0;
        let lastCloudErr = '';
        if (window.supabaseClient && navigator.onLine && synced.length) {
            try {
                const nowIso = new Date().toISOString();
                const payload = synced.map(p => ({
                    id: String(p.id), branch_id: br, name: p.name, category: p.category || '',
                    cost: parseFloat(p.cost) || 0, price: parseFloat(p.price) || 0, riel: parseFloat(p.riel) || 0,
                    qty: parseInt(p.qty) || 0, unit: p.unit || 'ឯកតា', condition: p.condition || '',
                    expiry: p.expiry || '', image: p.image || '', description: p.description || p.desc || '',
                    custom_id: p.customId || p.id, updated_at: nowIso
                }));
                for (let k = 0; k < payload.length; k += 100) {
                    const { error } = await window.supabaseClient.from('pos_products').upsert(payload.slice(k, k + 100), { onConflict: 'id' });
                    if (error) {
                        cloudErrCount++;
                        lastCloudErr = error.message || String(error);
                        console.error('Loyverse cloud upsert batch error:', lastCloudErr);
                    }
                }
            } catch (e) {
                cloudErrCount++;
                lastCloudErr = e?.message || String(e);
                console.warn('Loyverse cloud upsert warning:', lastCloudErr);
            }
        }
        if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
        if (typeof window.updateCategories === 'function') window.updateCategories();
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();

        parsedLoyverseItems = [];
        rawLoyverseRows = null;
        document.getElementById('skmMsReportsModal')?.classList.remove('open');
        if (cloudErrCount > 0) {
            msToast(`⚠️ នាំចូលក្នុងម៉ាស៊ីនបាន ${added + updated} មុខ តែ Sync Cloud មានបញ្ហា (${cloudErrCount} ជុំ): ${lastCloudErr}`, true);
        } else {
            msToast(`🎉 Import ពី Loyverse ជោគជ័យ! ទំនិញថ្មី ${added} • អាប់ដេត ${updated}`);
        }
    };

    // Compact Tablet Grid Toggle (4-5 cols like Loyverse on iPad/Tablet)
    window.toggleMsCompactPosGrid = function () {
        const next = !document.body.classList.contains('skm-compact-pos-grid');
        document.body.classList.toggle('skm-compact-pos-grid', next);
        try { localStorage.setItem(`ks2_${getBranch()}_compact_pos_grid`, String(next)); } catch (e) {}
        msToast(next ? '⊞ បើកម៉ូដកាតតូចលឿន (Compact Tablet Grid)' : '🔲 ត្រឡប់ទៅម៉ូដកាតស្តង់ដារ');
    };

    // =========================================================================
    // MOUNT BUTTONS & HOOKS (100% GATED BY pf.mobileSpeedSuite === true!)
    // =========================================================================
    function syncMobileSpeedButtons() {
        const on = window.isMobileSpeedEnabled();
        if (!on) {
            ['skmMsPosScanBtn', 'skmMsInvScanBtn', 'skmMsInvClearBtn', 'skmMsPosBarBtns', 'skmMsInvBtns', 'skmMsDashReportBtn', 'skmMsProdScanBtn', 'skmMsProdSnapBtn', 'skmMsSmartCheckoutPanel'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.style.display = 'none';
            });
            document.body.classList.remove('skm-compact-pos-grid');
            return;
        }
        ensureMsStyles();
        if (localStorage.getItem(`ks2_${getBranch()}_compact_pos_grid`) === 'true') {
            document.body.classList.add('skm-compact-pos-grid');
        }

        // A. Live Barcode Scan button right next to #posSearch
        const posSearch = document.getElementById('posSearch');
        if (posSearch) {
            let sBtn = document.getElementById('skmMsPosScanBtn');
            if (!sBtn) {
                sBtn = document.createElement('button');
                sBtn.id = 'skmMsPosScanBtn';
                sBtn.type = 'button';
                sBtn.className = 'btn btn-primary';
                sBtn.style.cssText = 'height:42px; padding:0 12px; font-size:13px; flex-shrink:0; background:#10b981; border:none;';
                sBtn.title = 'ស្កេនបាកូដផ្ទាល់តាមកាមេរ៉ា';
                sBtn.innerHTML = '📷 ស្កេន';
                sBtn.onclick = () => window.openMsBarcodeScanner('pos');
                posSearch.after(sBtn);
            }
            sBtn.style.display = 'inline-flex';
        }

        // A2. Live Barcode Scan button right next to Inventory #searchInput + Instant USB Scanner Enter
        const invSearch = document.getElementById('searchInput');
        if (invSearch) {
            let iScanBtn = document.getElementById('skmMsInvScanBtn');
            if (!iScanBtn) {
                iScanBtn = document.createElement('button');
                iScanBtn.id = 'skmMsInvScanBtn';
                iScanBtn.type = 'button';
                iScanBtn.className = 'btn btn-primary';
                iScanBtn.style.cssText = 'height:42px; padding:0 12px; font-size:13px; flex-shrink:0; background:#10b981; border:none; white-space:nowrap;';
                iScanBtn.title = 'ស្កេនបាកូដតាមកាមេរ៉ា ដើម្បីរក និងលោតចំទំនិញក្នុងស្តុកភ្លាម';
                iScanBtn.innerHTML = '📷 ស្កេនរក';
                iScanBtn.onclick = () => window.openMsBarcodeScanner('inventory');
                invSearch.after(iScanBtn);
            }
            iScanBtn.style.display = 'inline-flex';

            let clearBtn = document.getElementById('skmMsInvClearBtn');
            if (!clearBtn) {
                clearBtn = document.createElement('button');
                clearBtn.id = 'skmMsInvClearBtn';
                clearBtn.type = 'button';
                clearBtn.className = 'skm-ms-clear-btn';
                clearBtn.title = 'សម្អាតការស្វែងរក (បង្ហាញស្តុកទាំងអស់វិញ)';
                clearBtn.textContent = '✕';
                clearBtn.onclick = () => window.clearMsInventorySearch();
                invSearch.after(clearBtn);
            }
            updateInvClearBtnVisibility();

            if (!invSearch.__skmInvScanEnterBound) {
                invSearch.addEventListener('input', updateInvClearBtnVisibility);
                invSearch.addEventListener('keydown', (ev) => {
                    if (ev.key === 'Enter' && window.isMobileSpeedEnabled()) {
                        const val = String(invSearch.value || '').trim();
                        if (!val) return;
                        ev.preventDefault();
                        window.skmLocateInventoryItemByBarcode(val, false);
                    } else if (ev.key === 'Escape' && invSearch.value) {
                        ev.preventDefault();
                        window.clearMsInventorySearch();
                    }
                });
                invSearch.__skmInvScanEnterBound = true;
            }
        }

        // B. POS Advanced Bar shortcuts (Compact Grid, Rapid Photo, Reports)
        const advBar = document.getElementById('skmPosAdvancedBar');
        if (advBar) {
            let wrap = document.getElementById('skmMsPosBarBtns');
            if (!wrap) {
                wrap = document.createElement('span');
                wrap.id = 'skmMsPosBarBtns';
                wrap.style.cssText = 'display:inline-flex; gap:6px; flex-wrap:wrap;';
                wrap.innerHTML = `
                    <button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#0ea5e9; color:#0ea5e9;" onclick="window.toggleMsCompactPosGrid()" title="ប្តូរម៉ូដកាតតូច ៤-៥ ជួរលើ iPad/ទូរស័ព្ទ">⊞ កាតតូច</button>
                    ${isMgrOrAdmin() ? `<button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#10b981; color:#10b981;" onclick="window.openMsPhotoCamera('batch')">📸 ថតរូបជាប់ៗគ្នា</button>` : ''}
                    ${isMgrOrAdmin() ? `<button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#8b5cf6; color:#8b5cf6;" onclick="window.openMsBackOfficeReports('valuation')">📊 របាយការណ៍លម្អិត</button>` : ''}`;
                advBar.appendChild(wrap);
            }
            wrap.style.display = 'inline-flex';
            advBar.style.display = 'flex';
        }

        // C. Inventory Action Bar (Rapid Batch Photo + Loyverse CSV Import)
        const invGrp = document.getElementById('inventoryActionButtonsGroup');
        if (invGrp && isMgrOrAdmin()) {
            let iWrap = document.getElementById('skmMsInvBtns');
            if (!iWrap) {
                iWrap = document.createElement('span');
                iWrap.id = 'skmMsInvBtns';
                iWrap.style.cssText = 'display:inline-flex; gap:6px; flex-wrap:wrap;';
                iWrap.innerHTML = `
                    <button type="button" class="btn btn-outline" style="border-color:#10b981; color:#10b981;" onclick="window.openMsPhotoCamera('batch')">📸 ថតរូបជាប់ៗគ្នា (12KB)</button>
                    <button type="button" class="btn btn-outline" style="border-color:#8b5cf6; color:#8b5cf6;" onclick="window.openMsBackOfficeReports('loyverse')">📥 Import ពី Loyverse</button>`;
                invGrp.prepend(iWrap);
            }
            iWrap.style.display = 'inline-flex';
        }

        // D. Dashboard Toolbar (Back Office Reports button)
        const dashBar = document.querySelector('#tab-dashboard .toolbar');
        if (dashBar && isMgrOrAdmin()) {
            let dBtn = document.getElementById('skmMsDashReportBtn');
            if (!dBtn) {
                dBtn = document.createElement('button');
                dBtn.id = 'skmMsDashReportBtn';
                dBtn.type = 'button';
                dBtn.className = 'btn btn-outline';
                dBtn.style.cssText = 'padding:8px 13px; font-size:12px; border-color:#10b981; color:#10b981;';
                dBtn.innerHTML = '📊 តម្លៃស្តុក & របាយការណ៍លម្អិត';
                dBtn.onclick = () => window.openMsBackOfficeReports('valuation');
                dashBar.appendChild(dBtn);
            }
            dBtn.style.display = 'inline-flex';
        }

        // E. Product Modal buttons (Scan Barcode + Instant 1:1 Live Camera Photo)
        const pCustom = document.getElementById('pCustomId');
        if (pCustom && pCustom.parentElement) {
            let pScan = document.getElementById('skmMsProdScanBtn');
            if (!pScan) {
                pScan = document.createElement('button');
                pScan.id = 'skmMsProdScanBtn';
                pScan.type = 'button';
                pScan.className = 'btn btn-outline';
                pScan.style.cssText = 'padding:3px 9px; font-size:11px; margin-top:5px; border-color:#10b981; color:#10b981;';
                pScan.innerHTML = '📷 ស្កេនបាកូដតាមកាមេរ៉ា';
                pScan.onclick = () => window.openMsBarcodeScanner('product_modal');
                pCustom.after(pScan);
            }
            pScan.style.display = 'inline-flex';
        }
        const pImgInp = document.getElementById('pImage');
        if (pImgInp && pImgInp.parentElement) {
            let pSnap = document.getElementById('skmMsProdSnapBtn');
            if (!pSnap) {
                pSnap = document.createElement('button');
                pSnap.id = 'skmMsProdSnapBtn';
                pSnap.type = 'button';
                pSnap.className = 'btn btn-success';
                pSnap.style.cssText = 'padding:8px 11px; font-size:12px; white-space:nowrap;';
                pSnap.innerHTML = '📷 ថតភ្លាម';
                pSnap.title = 'បើកកាមេរ៉ាថតរូប 1:1 (~10KB WebP)';
                pSnap.onclick = () => window.openMsPhotoCamera('single');
                pImgInp.parentElement.appendChild(pSnap);
            }
            pSnap.style.display = 'inline-flex';

            if (!pImgInp.__skmBadgeBound) {
                pImgInp.addEventListener('input', () => updateProductImgInfoBadge(pImgInp.value));
                pImgInp.__skmBadgeBound = true;
            }
        }
    }

    function attachMobileSpeedHooks() {
        if (typeof window.syncAdvancedPosButtons === 'function' && !window.syncAdvancedPosButtons.__skmMsHooked) {
            const _orig = window.syncAdvancedPosButtons;
            window.syncAdvancedPosButtons = function () {
                const r = _orig.apply(this, arguments);
                syncMobileSpeedButtons();
                return r;
            };
            window.syncAdvancedPosButtons.__skmMsHooked = true;
        }

        if (typeof window.openCheckoutModal === 'function' && !window.openCheckoutModal.__skmMsHooked) {
            const _origOpenChk = window.openCheckoutModal;
            window.openCheckoutModal = function () {
                const r = _origOpenChk.apply(this, arguments);
                renderSmartCheckoutUI();
                return r;
            };
            window.openCheckoutModal.__skmMsHooked = true;
        }

        if (typeof window.processCheckoutPaid === 'function' && !window.processCheckoutPaid.__skmMsHooked) {
            const _origProc = window.processCheckoutPaid;
            window.processCheckoutPaid = function () {
                if (window.isMobileSpeedEnabled()) {
                    const tot = Math.max(0, parseFloat(window.cartFinalUsd) || 0);
                    if (activePayMethod === 'split') {
                        const cUsd = Math.max(0, parseFloat(document.getElementById('skmMsSplitCash')?.value) || 0);
                        const bUsd = Math.max(0, parseFloat(document.getElementById('skmMsSplitBank')?.value) || 0);
                        const bName = document.getElementById('skmMsSplitBankName')?.value || 'ABA';
                        window.__skmPendingPaymentMeta = {
                            method: 'split',
                            label: `Split (Cash $${cUsd.toFixed(2)} + ${bName} $${bUsd.toFixed(2)})`,
                            breakdown: { cashUsd: cUsd, bankUsd: bUsd, bankName: bName, cardUsd: 0 }
                        };
                    } else if (activePayMethod !== 'cash') {
                        const mapLbl = { aba: 'ABA/KHQR', acleda: 'ACLEDA', card: 'Card' };
                        window.__skmPendingPaymentMeta = {
                            method: activePayMethod,
                            label: mapLbl[activePayMethod] || activePayMethod,
                            breakdown: {
                                cashUsd: 0,
                                bankUsd: (activePayMethod === 'aba' || activePayMethod === 'acleda') ? tot : 0,
                                bankName: activePayMethod === 'acleda' ? 'ACLEDA' : 'ABA',
                                cardUsd: activePayMethod === 'card' ? tot : 0
                            }
                        };
                    } else {
                        window.__skmPendingPaymentMeta = {
                            method: 'cash',
                            label: 'Cash',
                            breakdown: { cashUsd: tot, bankUsd: 0, bankName: '', cardUsd: 0 }
                        };
                    }
                }
                return _origProc.apply(this, arguments);
            };
            window.processCheckoutPaid.__skmMsHooked = true;
        }
    }

    let wedgeBuf = '';
    let wedgeLastTs = 0;
    function setupGlobalUsbScannerWedge() {
        if (window.__SKM_MS_USB_WEDGE_BOUND__) return;
        window.__SKM_MS_USB_WEDGE_BOUND__ = true;
        document.addEventListener('keydown', (e) => {
            if (!window.isMobileSpeedEnabled()) return;
            const invTab = document.getElementById('tab-inventory');
            if (!invTab || !invTab.classList.contains('active')) return;
            // Ignore when typing inside any input/select/textarea or when any modal is open
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return;
            const anyOpenModal = document.querySelector('.modal-overlay[style*="flex"], .skm-ms-modal-bg.open');
            if (anyOpenModal) return;

            const now = Date.now();
            if (e.key === 'Enter') {
                if (wedgeBuf.length >= 4 && (now - wedgeLastTs) < 120) {
                    const scanned = wedgeBuf;
                    wedgeBuf = '';
                    e.preventDefault();
                    window.skmLocateInventoryItemByBarcode(scanned, false);
                } else {
                    wedgeBuf = '';
                }
                return;
            }
            if (e.key && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
                if (now - wedgeLastTs > 90) wedgeBuf = '';
                wedgeBuf += e.key;
                wedgeLastTs = now;
            }
        }, true);
    }

    function bootMobileSpeed() {
        setupGlobalUsbScannerWedge();
        attachMobileSpeedHooks();
        syncMobileSpeedButtons();
        setTimeout(() => { attachMobileSpeedHooks(); syncMobileSpeedButtons(); }, 1000);
        setTimeout(() => { attachMobileSpeedHooks(); syncMobileSpeedButtons(); }, 2600);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootMobileSpeed);
    else bootMobileSpeed();
})();
