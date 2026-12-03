/**
 * ============================================================================
 * SKM INTEGRATE POS — DUAL-CONCEPT PRO: SPICY NOODLE + CHINESE HOT POT (v12.46)
 * File: pos_noodle_hotpot_dual.js (Lazy Loaded ONLY when pfNoodleHotpotDual is ON)
 *
 * Upgraded v12.45 Features:
 *   1. Strictly 2 Divisions ONLY: 🍜 ផ្នែកមីហឹរ vs 🍲 ផ្នែកស៊ុបចិន Hot Pot
 *      (Drinks belonging to Noodle count in Noodle; Drinks for Hot Pot count in Hot Pot)
 *   2. Cloud-Synced Mapping (sysSettings.nhDualConfig) + Per-Category & Per-Item Stock Setup
 *   3. Expense Splitting per Division (🍜 មីហឹរ / 🍲 ស៊ុបចិន / ⚖️ ចែក 50/50) + Quick Expense Entry
 *   4. Single Unified Customer Receipt + Separated Kitchen Order Ticket (KOT) Print
 *   5. Live Dashboard Dual Summary Strip + Mobile-First Closing Report ($ / ៛ Switcher)
 *   6. Customizable Hot Pot Broths & Kitchen Notes + Android Back-Button Modal Close
 *   7. Anti-Spam Telegram Closing Report + Exact Zero-Drift Discount Allocation
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_NOODLE_HOTPOT_DUAL_READY__) return;
    window.__SKM_NOODLE_HOTPOT_DUAL_READY__ = true;

    const DEFAULT_BROTHS = [
        '🔥 ស៊ុបម៉ាឡាហឹរ (Mala)',
        '🦴 ស៊ុបឆ្អឹង / ស៊ុបថ្លា',
        '🍄 ស៊ុបផ្សិត',
        '🍅 ស៊ុបប៉េងប៉ោះ',
        '☯️ ឆ្នាំងភ្លោះ ២ រសជាតិ'
    ];
    const DEFAULT_NOODLE_NOTES = ['អត់សណ្តែកបណ្តុះ', 'អត់ជី', 'អត់ខ្ទឹម', 'ថែមហឹរ', 'ខ្ចប់បំបែកទឹកស៊ុប'];
    const DEFAULT_HOTPOT_NOTES = ['ហឹរតិច', 'ហឹរកណ្តាល', 'ហឹរខ្លាំង', 'ថែមទឹកស៊ុប', 'អត់គ្រឿងក្នុង', 'ខ្ចប់'];

    let activeSideFilter = 'all';        // 'all' | 'noodle' | 'hotpot'
    let activeReportPreset = 'today';    // 'today' | 'yesterday' | 'month' | 'last_month' | 'custom'
    let activeCurrencyView = 'both';     // 'both' | 'usd' | 'khr'
    let activeSetupTab = 'categories';   // 'categories' | 'items' | 'presets'
    let setupItemSearch = '';
    let setupItemFilter = 'all';         // 'all' | 'unmapped' | 'noodle' | 'hotpot'
    let tgSendingLock = false;
    let tgLastSentAt = 0;
    let gridObserver = null;
    let saveCloudTimer = null;

    function getBranch() {
        return (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
    }
    function isEnabled() {
        const pf = window.sysSettings && window.sysSettings.proFeatures;
        return Boolean(pf && pf.noodleHotpotDual === true);
    }
    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function escJs(s) {
        return esc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' '));
    }
    function fUsd(n) {
        const v = Number(n) || 0;
        return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    function fKhr(usdVal, rate) {
        const v = Math.round((Number(usdVal) || 0) * (rate || getRate()));
        return (v < 0 ? '-' : '') + Math.abs(v).toLocaleString('en-US') + ' ៛';
    }
    function fCur(usdVal, rate) {
        if (activeCurrencyView === 'usd') return fUsd(usdVal);
        if (activeCurrencyView === 'khr') return fKhr(usdVal, rate);
        return `${fUsd(usdVal)} <small style="opacity:0.78; font-weight:700;">(${fKhr(usdVal, rate)})</small>`;
    }
    function getRate() {
        return parseFloat(document.getElementById('globalExchangeRate')?.value || window.cartRate || window.sysSettings?.exchangeRate || 4000) || 4000;
    }
    function toast(msg, err = false) {
        if (typeof window.showToast === 'function') window.showToast(msg, Boolean(err));
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    }

    // =========================================================================
    // 1. CLOUD-SYNCED CONFIG & STRICT 2-DIVISION MAPPING (noodle | hotpot)
    // =========================================================================
    function getDualConfig() {
        const localKey = `ks2_${getBranch()}_nh_division_map`;
        let localObj = null;
        try {
            const raw = localStorage.getItem(localKey);
            if (raw) localObj = JSON.parse(raw);
        } catch (_) {}

        const cloudObj = (window.sysSettings && window.sysSettings.nhDualConfig && typeof window.sysSettings.nhDualConfig === 'object')
            ? window.sysSettings.nhDualConfig
            : null;

        // Prefer cloud config if newer or present, fall back to localStorage
        const base = (cloudObj && (!localObj || (Number(cloudObj.updatedAt) || 0) >= (Number(localObj.updatedAt) || 0)))
            ? cloudObj
            : (localObj || {});

        return {
            categories: (base.categories && typeof base.categories === 'object') ? { ...base.categories } : {},
            items: (base.items && typeof base.items === 'object') ? { ...base.items } : {},
            broths: (Array.isArray(base.broths) && base.broths.length) ? base.broths.slice() : DEFAULT_BROTHS.slice(),
            noodleNotes: (Array.isArray(base.noodleNotes) && base.noodleNotes.length) ? base.noodleNotes.slice() : DEFAULT_NOODLE_NOTES.slice(),
            hotpotNotes: (Array.isArray(base.hotpotNotes) && base.hotpotNotes.length) ? base.hotpotNotes.slice() : DEFAULT_HOTPOT_NOTES.slice(),
            updatedAt: Number(base.updatedAt) || 0
        };
    }

    function saveDualConfig(cfgObj, syncCloud = true) {
        const normalized = {
            categories: cfgObj.categories || {},
            items: cfgObj.items || {},
            broths: (Array.isArray(cfgObj.broths) && cfgObj.broths.length) ? cfgObj.broths : DEFAULT_BROTHS.slice(),
            noodleNotes: (Array.isArray(cfgObj.noodleNotes) && cfgObj.noodleNotes.length) ? cfgObj.noodleNotes : DEFAULT_NOODLE_NOTES.slice(),
            hotpotNotes: (Array.isArray(cfgObj.hotpotNotes) && cfgObj.hotpotNotes.length) ? cfgObj.hotpotNotes : DEFAULT_HOTPOT_NOTES.slice(),
            updatedAt: Date.now()
        };
        try {
            localStorage.setItem(`ks2_${getBranch()}_nh_division_map`, JSON.stringify(normalized));
        } catch (_) {}
        if (!window.sysSettings) window.sysSettings = {};
        window.sysSettings.nhDualConfig = normalized;
        try {
            localStorage.setItem(`ks2_${getBranch()}_sys_settings`, JSON.stringify(window.sysSettings));
        } catch (_) {}

        if (syncCloud) {
            clearTimeout(saveCloudTimer);
            saveCloudTimer = setTimeout(() => {
                if (typeof window.saveData === 'function') {
                    window.saveData(window.userAccounts);
                }
            }, 650);
        }
    }

    function normalizeSide(val) {
        if (val === 'hotpot') return 'hotpot';
        if (val === 'noodle') return 'noodle';
        return null;
    }

    // Returns { side: 'noodle'|'hotpot', source: 'item'|'category'|'auto' }
    function resolveItemDivision(prodOrCartItem) {
        if (!prodOrCartItem) return { side: 'noodle', source: 'auto' };
        const cfg = getDualConfig();
        const lookupId = String((prodOrCartItem.isSpicyBowl && prodOrCartItem.baseProdId) ? prodOrCartItem.baseProdId : (prodOrCartItem.id || '')).trim();

        // 1. Explicit per-item override has highest priority (perfect for separating drinks!)
        if (lookupId && cfg.items && normalizeSide(cfg.items[lookupId])) {
            return { side: normalizeSide(cfg.items[lookupId]), source: 'item' };
        }
        // 2. Explicit stamped nhSide on cart/invoice item
        const stamped = normalizeSide(prodOrCartItem.nhSide);
        if (stamped) return { side: stamped, source: 'item' };

        // 3. Explicit category mapping
        const invMatch = lookupId ? (window.inventory || []).find(p => p && String(p.id) === lookupId) : null;
        const cat = String(prodOrCartItem.category || (invMatch && invMatch.category) || '').trim();
        if (cat && cfg.categories && normalizeSide(cfg.categories[cat])) {
            return { side: normalizeSide(cfg.categories[cat]), source: 'category' };
        }

        // 4. Smart keyword auto-detection (strictly 2 sides: hotpot vs noodle)
        const text = (cat + ' ' + String(prodOrCartItem.baseName || prodOrCartItem.name || '')).toLowerCase();
        if (/hot\s*pot|hotpot|ហតផត|ស៊ុបចិន|ស៊ុប|ម៉ាឡា|mala|shabu|sukiyaki|ឆ្នាំង|soup|hp\b/.test(text)) {
            return { side: 'hotpot', source: 'auto' };
        }
        return { side: 'noodle', source: 'auto' };
    }

    function detectItemDivision(prodOrCartItem) {
        return resolveItemDivision(prodOrCartItem).side;
    }
    window.skmGetNoodleHotpotSide = detectItemDivision;

    // Expense division tag detection: [🍜 មីហឹរ] | [🍲 ស៊ុបចិន] | [⚖️ រួម 50/50]
    function detectExpenseDivision(exp) {
        if (!exp) return 'shared';
        if (exp.nhSide === 'noodle' || exp.nhSide === 'hotpot' || exp.nhSide === 'shared') return exp.nhSide;
        const txt = `${String(exp.note || '')} ${String(exp.category || '')}`.toLowerCase();
        if (/\[🍲|ស៊ុបចិន|ហតផត|hot\s*pot|hotpot|ម៉ាឡា/.test(txt)) return 'hotpot';
        if (/\[🍜|មីហឹរ|noodle|spicy/.test(txt)) return 'noodle';
        if (/\[⚖️|50\/50|រួម/.test(txt)) return 'shared';
        return 'shared';
    }

    function stripExpenseSideTag(noteStr) {
        return String(noteStr || '')
            .replace(/^\s*\[(🍜\s*មីហឹរ|🍲\s*ស៊ុបចិន|⚖️\s*រួម\s*50\/50)\]\s*/i, '')
            .trim();
    }

    function formatExpenseNoteWithSide(cleanNote, side) {
        const tag = side === 'noodle' ? '[🍜 មីហឹរ]' : (side === 'hotpot' ? '[🍲 ស៊ុបចិន]' : '[⚖️ រួម 50/50]');
        const body = stripExpenseSideTag(cleanNote);
        return body ? `${tag} ${body}` : tag;
    }

    // =========================================================================
    // 2. MODAL BACK-BUTTON SUPPORT (ANDROID / MOBILE FRIENDLY)
    // =========================================================================
    const MODAL_IDS = ['skmNhReportModal', 'skmNhSetupModal', 'skmNhItemModal', 'skmNhQuickExpModal'];

    function openDualModal(id) {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.add('open');
        try {
            if (!history.state || history.state.skmNhModal !== id) {
                history.pushState({ skmNhModal: id }, '');
            }
        } catch (_) {}
    }

    function closeDualModal(id) {
        const el = document.getElementById(id);
        if (el) el.classList.remove('open');
    }
    window._skmCloseNhModal = closeDualModal;

    window.addEventListener('popstate', () => {
        for (let i = MODAL_IDS.length - 1; i >= 0; i--) {
            const el = document.getElementById(MODAL_IDS[i]);
            if (el && el.classList.contains('open')) {
                el.classList.remove('open');
                return;
            }
        }
    });

    // =========================================================================
    // 3. STYLES (DARK + LIGHT + MOBILE RESPONSIVE)
    // =========================================================================
    function ensureStyles() {
        if (document.getElementById('skmNhDualStyles')) return;
        const st = document.createElement('style');
        st.id = 'skmNhDualStyles';
        st.textContent = `
            .skm-nh-bar { display:flex; gap:6px; flex-wrap:wrap; align-items:center; justify-content:space-between; padding:7px 10px; margin-bottom:8px; border-radius:12px; background:linear-gradient(135deg,rgba(239,68,68,0.10),rgba(245,158,11,0.10)); border:1px solid rgba(239,68,68,0.28); flex-shrink:0; }
            .skm-nh-pills { display:flex; gap:5px; flex-wrap:wrap; align-items:center; }
            .skm-nh-pill { padding:6px 11px; border-radius:999px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-main); font-size:12px; font-weight:800; cursor:pointer; transition:0.15s; display:inline-flex; align-items:center; gap:5px; white-space:nowrap; }
            .skm-nh-pill:hover { border-color:#ef4444; }
            .skm-nh-pill.active-all { background:#0f172a; color:#fff; border-color:#38bdf8; }
            .skm-nh-pill.active-noodle { background:linear-gradient(135deg,#dc2626,#ef4444); color:#fff; border-color:transparent; }
            .skm-nh-pill.active-hotpot { background:linear-gradient(135deg,#d97706,#f59e0b); color:#0f172a; border-color:transparent; }
            .skm-nh-pill.active-shared { background:#6366f1; color:#fff; border-color:transparent; }
            .skm-nh-card-tag { position:absolute; top:5px; left:5px; z-index:4; padding:2px 6px; border-radius:6px; font-size:10px; font-weight:900; pointer-events:none; box-shadow:0 2px 6px rgba(0,0,0,0.28); }
            .skm-nh-card-tag.noodle { background:rgba(220,38,38,0.92); color:#fff; }
            .skm-nh-card-tag.hotpot { background:rgba(245,158,11,0.95); color:#0f172a; }
            .skm-nh-modal-bg { display:none; position:fixed; inset:0; z-index:100060; background:rgba(2,6,23,0.84); justify-content:center; align-items:center; padding:10px; }
            .skm-nh-modal-bg.open { display:flex; }
            .skm-nh-box { background:var(--bg-card,#0f172a); color:var(--text-main,#f8fafc); width:100%; max-width:980px; max-height:92vh; border-radius:20px; border:1px solid var(--border); box-shadow:0 24px 60px rgba(0,0,0,0.6); display:flex; flex-direction:column; overflow:hidden; }
            .skm-nh-head { padding:12px 15px; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; gap:8px; background:linear-gradient(135deg,rgba(220,38,38,0.16),rgba(245,158,11,0.14)); flex-wrap:wrap; }
            .skm-nh-body { flex:1; overflow-y:auto; padding:13px 15px; display:flex; flex-direction:column; gap:12px; -webkit-overflow-scrolling:touch; }
            .skm-nh-kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:10px; }
            .skm-nh-kpi { padding:13px 14px; border-radius:14px; border:1px solid var(--border); background:rgba(15,23,42,0.28); }
            .skm-nh-tbl-wrap { overflow-x:auto; border-radius:12px; border:1px solid var(--border); }
            .skm-nh-tbl { width:100%; border-collapse:collapse; font-size:12.5px; }
            .skm-nh-tbl th { background:rgba(0,0,0,0.25); padding:8px 10px; text-align:left; border-bottom:1px solid var(--border); font-weight:800; }
            .skm-nh-tbl td { padding:7px 10px; border-bottom:1px solid var(--border); }
            .skm-nh-inp { height:36px; padding:4px 10px; border-radius:9px; border:1px solid var(--border); background:var(--bg-dark,#0f172a); color:var(--text-main,#f8fafc); font-size:12.5px; font-weight:700; outline:none; }
            .skm-nh-dash-strip { margin-bottom:18px; padding:13px 14px; border-radius:14px; border:1px solid rgba(245,158,11,0.38); background:linear-gradient(135deg,rgba(220,38,38,0.08),rgba(245,158,11,0.09)); }
            .skm-nh-mobile-cards { display:none; flex-direction:column; gap:10px; }
            .skm-nh-item-row { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:9px 10px; border-radius:11px; border:1px solid var(--border); background:rgba(15,23,42,0.18); flex-wrap:wrap; }
            .skm-nh-exp-seg { display:grid; grid-template-columns:repeat(3,1fr); gap:6px; margin-bottom:12px; }
            :root.light-theme .skm-nh-box { background:#ffffff; color:#0f172a; }
            :root.light-theme .skm-nh-kpi { background:#f8fafc; }
            :root.light-theme .skm-nh-item-row { background:#f8fafc; }
            :root.light-theme .skm-nh-tbl th { background:#f1f5f9; color:#0f172a; }
            :root.light-theme .skm-nh-inp { background:#ffffff; color:#0f172a; border-color:#cbd5e1; }
            @media (max-width: 768px) {
                .skm-nh-bar { flex-direction:column; align-items:stretch; gap:7px; padding:8px; }
                .skm-nh-pills { display:grid; grid-template-columns:repeat(3,1fr); gap:5px; width:100%; }
                .skm-nh-pills .skm-nh-pill { justify-content:center; padding:8px 4px; font-size:11.5px; }
                .skm-nh-bar-actions { display:grid !important; grid-template-columns:1fr 1fr; gap:6px; width:100%; }
                .skm-nh-bar-actions .skm-nh-pill { justify-content:center; padding:8px 6px; font-size:11.5px; }
                .skm-nh-box { max-height:95vh; border-radius:16px; }
                .skm-nh-tbl-wrap.desktop-report-tbl { display:none; }
                .skm-nh-mobile-cards { display:flex; }
                .skm-nh-kpis { grid-template-columns:1fr; }
            }
        `;
        document.head.appendChild(st);
    }

    // =========================================================================
    // 4. TOP POS BAR + CART KITCHEN PRINT BUTTON + DASHBOARD LIVE STRIP
    // =========================================================================
    function syncBarsAndButtons() {
        const on = isEnabled();

        // 1. Dashboard Shortcut Button
        const dashTb = document.querySelector('#tab-dashboard .toolbar');
        let dashBtn = document.getElementById('skmNhDashReportBtn');
        if (dashTb) {
            if (!on) { if (dashBtn) dashBtn.style.display = 'none'; }
            else {
                if (!dashBtn) {
                    dashBtn = document.createElement('button');
                    dashBtn.id = 'skmNhDashReportBtn';
                    dashBtn.type = 'button';
                    dashBtn.className = 'btn';
                    dashBtn.style.cssText = 'background:linear-gradient(135deg,#dc2626,#f59e0b); color:#ffffff; font-weight:900; padding:8px 13px; font-size:12.5px;';
                    dashBtn.onclick = () => window.openNoodleHotpotReportModal();
                    dashTb.appendChild(dashBtn);
                }
                dashBtn.style.display = 'inline-flex';
                dashBtn.innerHTML = '🍜🍲 បិទបញ្ជី មីហឹរ / ស៊ុបចិន';
            }
        }

        // 2. POS Top Dual Switcher Bar (Strictly 2 Sides + All)
        const posCatsEl = document.getElementById('posCategoryTabs');
        let bar = document.getElementById('skmNhPosBar');
        if (posCatsEl && posCatsEl.parentNode) {
            if (!on) {
                if (bar) bar.style.display = 'none';
                const kBtn = document.getElementById('skmNhCartKotBtn');
                if (kBtn) kBtn.style.display = 'none';
                const strip = document.getElementById('skmNhDashStrip');
                if (strip) strip.style.display = 'none';
                return;
            }
            ensureStyles();
            if (!bar) {
                bar = document.createElement('div');
                bar.id = 'skmNhPosBar';
                bar.className = 'skm-nh-bar';
                posCatsEl.parentNode.insertBefore(bar, posCatsEl);
            }
            bar.style.display = 'flex';
            bar.innerHTML = `
                <div class="skm-nh-pills">
                    <button type="button" class="skm-nh-pill ${activeSideFilter === 'all' ? 'active-all' : ''}" onclick="window._skmSetNhFilter('all')">✨ ទាំងអស់</button>
                    <button type="button" class="skm-nh-pill ${activeSideFilter === 'noodle' ? 'active-noodle' : ''}" onclick="window._skmSetNhFilter('noodle')">🍜 ផ្នែកមីហឹរ</button>
                    <button type="button" class="skm-nh-pill ${activeSideFilter === 'hotpot' ? 'active-hotpot' : ''}" onclick="window._skmSetNhFilter('hotpot')">🍲 ស៊ុបចិន</button>
                </div>
                <div class="skm-nh-bar-actions" style="display:flex; gap:5px; flex-wrap:wrap;">
                    <button type="button" class="skm-nh-pill" style="border-color:#f59e0b; color:#f59e0b;" onclick="window.openNoodleHotpotReportModal()">📊 បិទបញ្ជី ២ ផ្នែក</button>
                    <button type="button" class="skm-nh-pill" onclick="window.openNoodleHotpotSetupModal()" title="រៀបចំឥវ៉ាន់/ស្តុកថាណាជា មីហឹរ ឬ ស៊ុបចិន">⚙️ បែងចែកស្តុក</button>
                </div>
            `;
        }

        // 3. Dedicated Kitchen Ticket Print Button inside Cart Summary
        const checkoutBtns = document.querySelector('.pos-checkout-btns');
        if (checkoutBtns && on) {
            let kotBtn = document.getElementById('skmNhCartKotBtn');
            if (!kotBtn) {
                kotBtn = document.createElement('button');
                kotBtn.id = 'skmNhCartKotBtn';
                kotBtn.type = 'button';
                kotBtn.className = 'btn btn-outline';
                kotBtn.style.cssText = 'width:100%; margin-bottom:8px; padding:8px 10px; font-size:12.5px; font-weight:800; border-color:#f59e0b; color:#f59e0b; justify-content:center;';
                kotBtn.innerHTML = '👨‍🍳 ព្រីនបញ្ជាផ្ទះបាយ (បំបែក មីហឹរ / ស៊ុបចិន)';
                kotBtn.onclick = () => window.skmPrintDualKitchenTicket();
                checkoutBtns.parentNode.insertBefore(kotBtn, checkoutBtns);
            }
            kotBtn.style.display = 'flex';
        }

        // 4. Inject Division Selector inside standard Expense Modal (#expenseModal)
        injectExpenseModalDivisionField();

        // 5. Render Live Dashboard Dual Summary Strip
        renderDashboardDualStrip();
    }

    window._skmSetNhFilter = function (side) {
        activeSideFilter = side;
        syncBarsAndButtons();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
        applyPosGridFilterAndBadges();
    };

    // =========================================================================
    // 5. POS GRID FILTERING + CORNER BADGES + SAFE CART HOOKS
    // =========================================================================
    function applyPosGridFilterAndBadges() {
        if (!isEnabled()) return;
        const grid = document.getElementById('posProductGridContainer');
        if (!grid) return;
        const invById = new Map((window.inventory || []).filter(Boolean).map(p => [String(p.id), p]));

        grid.querySelectorAll('[onclick*="addToCart"]').forEach(card => {
            const m = String(card.getAttribute('onclick') || '').match(/addToCart\(\s*['"]([^'"]+)['"]\s*\)/);
            if (!m) return;
            const prod = invById.get(String(m[1]));
            if (!prod) return;
            const side = detectItemDivision(prod);
            const wrap = card.closest('.pos-card, .product-card, tr') || card;

            wrap.style.display = (activeSideFilter === 'all' || side === activeSideFilter) ? '' : 'none';

            // Add clean corner badge on card view (skip table rows)
            if (wrap.tagName !== 'TR') {
                if (window.getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
                let badge = wrap.querySelector('.skm-nh-card-tag');
                if (!badge) {
                    badge = document.createElement('span');
                    badge.className = 'skm-nh-card-tag';
                    wrap.appendChild(badge);
                }
                badge.className = `skm-nh-card-tag ${side}`;
                badge.textContent = side === 'noodle' ? '🍜 មីហឹរ' : '🍲 ស៊ុបចិន';
            }
        });
    }

    function observePosGrid() {
        const grid = document.getElementById('posProductGridContainer');
        if (!grid || gridObserver) return;
        gridObserver = new MutationObserver(() => {
            if (isEnabled()) applyPosGridFilterAndBadges();
        });
        gridObserver.observe(grid, { childList: true, subtree: false });
    }

    function hookPosAndDashboard() {
        // A. renderPOSProducts & loadMorePOSProducts
        if (typeof window.renderPOSProducts === 'function' && !window.renderPOSProducts.__skmNhHooked) {
            const origRenderPos = window.renderPOSProducts;
            window.renderPOSProducts = function () {
                const res = origRenderPos.apply(this, arguments);
                applyPosGridFilterAndBadges();
                return res;
            };
            window.renderPOSProducts.__skmNhHooked = true;
        }
        if (typeof window.loadMorePOSProducts === 'function' && !window.loadMorePOSProducts.__skmNhHooked) {
            const origLoadMore = window.loadMorePOSProducts;
            window.loadMorePOSProducts = function () {
                const res = origLoadMore.apply(this, arguments);
                applyPosGridFilterAndBadges();
                return res;
            };
            window.loadMorePOSProducts.__skmNhHooked = true;
        }

        // B. addToCart -> stamp nhSide accurately
        if (typeof window.addToCart === 'function' && !window.addToCart.__skmNhHooked) {
            const origAdd = window.addToCart;
            window.addToCart = function (id) {
                const res = origAdd.apply(this, arguments);
                if (isEnabled() && Array.isArray(window.cart)) {
                    const item = window.cart.find(c => c && String(c.id) === String(id));
                    if (item) item.nhSide = detectItemDivision(item);
                }
                return res;
            };
            window.addToCart.__skmNhHooked = true;
        }

        // C. renderCart -> inject 🌶️ ហឹរ 0-7 or 🍲 ទឹកស៊ុប buttons & preserve custom fields
        if (typeof window.renderCart === 'function' && !window.renderCart.__skmNhHooked) {
            const origRenderCart = window.renderCart;
            window.renderCart = function () {
                const res = origRenderCart.apply(this, arguments);
                if (!isEnabled() || !Array.isArray(window.cart) || !window.cart.length) return res;
                try {
                    const rows = document.querySelectorAll('#cartItems .cart-item');
                    rows.forEach((rowEl, idx) => {
                        const c = window.cart[idx];
                        if (!c || c.isFoc) return;
                        const side = detectItemDivision(c);
                        c.nhSide = side;

                        if (rowEl.querySelector('[onclick*="openSpicyNoodleBowlModal"]') || rowEl.querySelector('.skm-nh-item-btn')) return;
                        const titleWrap = rowEl.querySelector('div[style*="word-break:break-word"]');
                        if (!titleWrap) return;

                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = 'skm-nh-item-btn';
                        if (side === 'noodle') {
                            const hasSp = (c.spicyLevel !== undefined && c.spicyLevel !== '') || Boolean(c.kitchenNote);
                            const lbl = (c.spicyLevel !== undefined && c.spicyLevel !== '') ? `🌶️កម្រិត ${c.spicyLevel}` : (c.kitchenNote ? '🌶️Note✓' : '🌶️ហឹរ 0-7');
                            btn.style.cssText = `border:1px solid ${hasSp ? '#ef4444' : 'var(--border)'}; background:${hasSp ? 'rgba(239,68,68,0.18)' : 'transparent'}; color:${hasSp ? '#ef4444' : 'var(--text-muted)'}; border-radius:5px; padding:1px 6px; font-size:10px; font-weight:800; cursor:pointer; margin-left:4px;`;
                            btn.textContent = lbl;
                            btn.onclick = () => window.openNhItemCustomModal(String(c.id), 'noodle');
                        } else {
                            const hasHp = Boolean(c.hotpotBroth || c.kitchenNote);
                            const lbl = c.hotpotBroth ? `🍲${c.hotpotBroth}` : (c.kitchenNote ? '🍲Note✓' : '🍲ទឹកស៊ុប');
                            btn.style.cssText = `border:1px solid ${hasHp ? '#f59e0b' : 'var(--border)'}; background:${hasHp ? 'rgba(245,158,11,0.20)' : 'transparent'}; color:${hasHp ? '#f59e0b' : 'var(--text-muted)'}; border-radius:5px; padding:1px 6px; font-size:10px; font-weight:800; cursor:pointer; margin-left:4px;`;
                            btn.textContent = lbl;
                            btn.onclick = () => window.openNhItemCustomModal(String(c.id), 'hotpot');
                        }
                        titleWrap.appendChild(btn);
                    });
                } catch (_) {}
                return res;
            };
            window.renderCart.__skmNhHooked = true;
        }

        // D. Hook renderDashboard to keep live Dual Summary Strip in sync
        if (typeof window.renderDashboard === 'function' && !window.renderDashboard.__skmNhHooked) {
            const origDash = window.renderDashboard;
            window.renderDashboard = function () {
                const res = origDash.apply(this, arguments);
                renderDashboardDualStrip();
                return res;
            };
            window.renderDashboard.__skmNhHooked = true;
        }

        // E. Hook saveExpense & openExpenseModal so standard Expense form tags [🍜 មីហឹរ] / [🍲 ស៊ុបចិន] cleanly
        if (typeof window.saveExpense === 'function' && !window.saveExpense.__skmNhHooked) {
            const origSaveExp = window.saveExpense;
            window.saveExpense = function () {
                if (isEnabled()) {
                    const noteEl = document.getElementById('expNote');
                    const sideSel = document.getElementById('nhExpModalSideVal');
                    if (noteEl && sideSel && sideSel.value) {
                        noteEl.value = formatExpenseNoteWithSide(noteEl.value, sideSel.value);
                    }
                }
                const res = origSaveExp.apply(this, arguments);
                setTimeout(renderDashboardDualStrip, 120);
                return res;
            };
            window.saveExpense.__skmNhHooked = true;
        }

        if (typeof window.openExpenseModal === 'function' && !window.openExpenseModal.__skmNhHooked) {
            const origOpenExp = window.openExpenseModal;
            window.openExpenseModal = function () {
                const res = origOpenExp.apply(this, arguments);
                if (isEnabled()) {
                    injectExpenseModalDivisionField();
                    const noteEl = document.getElementById('expNote');
                    const detected = detectExpenseDivision({ note: noteEl ? noteEl.value : '' });
                    window._skmPickExpModalSide(detected);
                    if (noteEl && noteEl.value) noteEl.value = stripExpenseSideTag(noteEl.value);
                }
                return res;
            };
            window.openExpenseModal.__skmNhHooked = true;
        }
    }

    // =========================================================================
    // 6. EXPENSE MODAL DIVISION SELECTOR + QUICK EXPENSE ENTRY
    // =========================================================================
    function injectExpenseModalDivisionField() {
        const modal = document.getElementById('expenseModal');
        const noteEl = document.getElementById('expNote');
        if (!modal || !noteEl || !isEnabled()) return;
        if (document.getElementById('nhExpModalSideWrap')) return;

        ensureStyles();
        const wrap = document.createElement('div');
        wrap.id = 'nhExpModalSideWrap';
        wrap.style.cssText = 'margin-bottom:14px;';
        wrap.innerHTML = `
            <label style="display:block; margin-bottom:6px; font-size:13px; font-weight:800;">🍜🍲 ចំណាយនេះសម្រាប់ផ្នែកណា?</label>
            <input type="hidden" id="nhExpModalSideVal" value="noodle">
            <div class="skm-nh-exp-seg">
                <button type="button" id="nhExpSideBtn_noodle" class="skm-nh-pill active-noodle" style="justify-content:center;" onclick="window._skmPickExpModalSide('noodle')">🍜 មីហឹរ</button>
                <button type="button" id="nhExpSideBtn_hotpot" class="skm-nh-pill" style="justify-content:center;" onclick="window._skmPickExpModalSide('hotpot')">🍲 ស៊ុបចិន</button>
                <button type="button" id="nhExpSideBtn_shared" class="skm-nh-pill" style="justify-content:center;" onclick="window._skmPickExpModalSide('shared')">⚖️ រួម 50/50</button>
            </div>
        `;
        noteEl.parentNode.parentNode.insertBefore(wrap, noteEl.parentNode);
    }

    window._skmPickExpModalSide = function (side) {
        const inp = document.getElementById('nhExpModalSideVal');
        if (inp) inp.value = side;
        ['noodle', 'hotpot', 'shared'].forEach(k => {
            const b = document.getElementById('nhExpSideBtn_' + k);
            if (!b) return;
            b.classList.remove('active-noodle', 'active-hotpot', 'active-shared');
            if (k === side) b.classList.add('active-' + k);
        });
    };

    window.openNhQuickExpenseModal = function (defaultSide = 'noodle') {
        ensureStyles();
        let modal = document.getElementById('skmNhQuickExpModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmNhQuickExpModal';
            modal.className = 'skm-nh-modal-bg';
            modal.onclick = (e) => { if (e.target === modal) closeDualModal('skmNhQuickExpModal'); };
            document.body.appendChild(modal);
        }
        modal.innerHTML = `
            <div class="skm-nh-box" style="max-width:440px;">
                <div class="skm-nh-head">
                    <strong style="font-size:15px;">📉 កត់ចំណាយរហ័សតាមផ្នែក (មីហឹរ / ស៊ុបចិន)</strong>
                    <button type="button" class="btn btn-outline" style="padding:3px 9px; border:none; font-size:17px;" onclick="window._skmCloseNhModal('skmNhQuickExpModal')">✕</button>
                </div>
                <div class="skm-nh-body">
                    <input type="hidden" id="nhQuickExpSide" value="${esc(defaultSide)}">
                    <div>
                        <label style="font-size:12px; font-weight:800; display:block; margin-bottom:6px;">ជ្រើសរើសផ្នែកចំណាយ៖</label>
                        <div class="skm-nh-exp-seg">
                            <button type="button" id="nhQExpBtn_noodle" class="skm-nh-pill ${defaultSide === 'noodle' ? 'active-noodle' : ''}" style="justify-content:center;" onclick="window._skmPickQuickExpSide('noodle')">🍜 មីហឹរ</button>
                            <button type="button" id="nhQExpBtn_hotpot" class="skm-nh-pill ${defaultSide === 'hotpot' ? 'active-hotpot' : ''}" style="justify-content:center;" onclick="window._skmPickQuickExpSide('hotpot')">🍲 ស៊ុបចិន</button>
                            <button type="button" id="nhQExpBtn_shared" class="skm-nh-pill ${defaultSide === 'shared' ? 'active-shared' : ''}" style="justify-content:center;" onclick="window._skmPickQuickExpSide('shared')">⚖️ 50/50</button>
                        </div>
                    </div>
                    <div>
                        <label style="font-size:12px; font-weight:800; display:block; margin-bottom:5px;">មុខចំណាយ (ឧ. ទិញបន្លែ, សាច់, គ្រឿងស៊ុប, ភេសជ្ជៈ)៖</label>
                        <input id="nhQuickExpCat" class="skm-nh-inp" style="width:100%;" placeholder="ឧ. ទិញបន្លែ / សាច់ / គ្រឿងស៊ុប...">
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:5px;">ទឹកប្រាក់ ($ USD)៖</label>
                            <input id="nhQuickExpUsd" type="number" step="0.01" min="0" class="skm-nh-inp" style="width:100%; font-size:16px;" placeholder="0.00">
                        </div>
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:5px;">ឬ ជាប្រាក់រៀល (៛)៖</label>
                            <input id="nhQuickExpKhr" type="number" step="500" min="0" class="skm-nh-inp" style="width:100%; font-size:16px;" placeholder="0">
                        </div>
                    </div>
                    <div>
                        <label style="font-size:12px; font-weight:800; display:block; margin-bottom:5px;">ចំណាំបន្ថែម (ជម្រើស)៖</label>
                        <input id="nhQuickExpNote" class="skm-nh-inp" style="width:100%;" placeholder="សរសេរចំណាំ...">
                    </div>
                    <button type="button" class="btn btn-danger" style="width:100%; padding:11px; font-size:14px; font-weight:900; justify-content:center;" onclick="window._skmSaveQuickExpense()">💾 រក្សាទុកចំណាយ</button>
                </div>
            </div>
        `;
        openDualModal('skmNhQuickExpModal');
    };

    window._skmPickQuickExpSide = function (side) {
        const inp = document.getElementById('nhQuickExpSide');
        if (inp) inp.value = side;
        ['noodle', 'hotpot', 'shared'].forEach(k => {
            const b = document.getElementById('nhQExpBtn_' + k);
            if (!b) return;
            b.classList.remove('active-noodle', 'active-hotpot', 'active-shared');
            if (k === side) b.classList.add('active-' + k);
        });
    };

    window._skmSaveQuickExpense = async function () {
        const side = document.getElementById('nhQuickExpSide')?.value || 'noodle';
        const cat = (document.getElementById('nhQuickExpCat')?.value || '').trim() || 'ទិញវត្ថុធាតុដើម';
        const usd = parseFloat(document.getElementById('nhQuickExpUsd')?.value) || 0;
        const khr = parseFloat(document.getElementById('nhQuickExpKhr')?.value) || 0;
        const note = (document.getElementById('nhQuickExpNote')?.value || '').trim();
        const rate = getRate();
        const totalUsd = usd + (khr / rate);
        if (totalUsd <= 0) return toast('⚠️ សូមបញ្ចូលទឹកប្រាក់ចំណាយជាដុល្លារ ឬរៀល!', true);

        const nowTs = Date.now();
        const dateStr = (typeof window.fDate === 'function') ? window.fDate() : new Date(nowTs).toLocaleString('km-KH');
        const newExp = {
            id: 'EXP-' + nowTs,
            category: cat,
            amount: Number(totalUsd.toFixed(2)),
            note: formatExpenseNoteWithSide(note, side),
            nhSide: side,
            timestamp: nowTs,
            date: dateStr
        };

        if (!Array.isArray(window.expenses)) window.expenses = [];
        window.expenses.unshift(newExp);
        try {
            localStorage.setItem(`ks2_${getBranch()}_expenses_pro`, JSON.stringify(window.expenses));
        } catch (_) {}

        if (window.supabaseClient && navigator.onLine) {
            try {
                await window.supabaseClient.from('pos_expenses').upsert([{
                    id: String(newExp.id),
                    branch_id: getBranch(),
                    category: newExp.category,
                    amount: newExp.amount,
                    note: newExp.note,
                    timestamp: newExp.timestamp,
                    date: newExp.date
                }], { onConflict: 'id' });
                if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
            } catch (_) {}
        }

        closeDualModal('skmNhQuickExpModal');
        if (typeof window.renderExpenses === 'function') window.renderExpenses();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
        if (document.getElementById('skmNhReportModal')?.classList.contains('open')) {
            window.openNoodleHotpotReportModal();
        }
        toast(`✅ បានកត់ចំណាយ ${fUsd(totalUsd)} ចូលផ្នែក ${side === 'noodle' ? '🍜 មីហឹរ' : (side === 'hotpot' ? '🍲 ស៊ុបចិន' : '⚖️ រួម 50/50')}!`);
    };

    // =========================================================================
    // 7. SEPARATED KITCHEN ORDER TICKET (KOT) PRINT
    // =========================================================================
    window.skmPrintDualKitchenTicket = function () {
        const items = Array.isArray(window.cart) ? window.cart.filter(Boolean) : [];
        if (!items.length) return toast('⚠️ កន្ត្រកទទេ — គ្មានមុខម្ហូបសម្រាប់ព្រីនទៅផ្ទះបាយទេ!', true);

        const noodleItems = [];
        const hotpotItems = [];
        items.forEach(it => {
            if (detectItemDivision(it) === 'hotpot') hotpotItems.push(it);
            else noodleItems.push(it);
        });

        const cust = (document.getElementById('posCustomerName')?.value || document.getElementById('posTableSelect')?.value || 'ភ្ញៀវទូទៅ').trim();
        const nowStr = (typeof window.fDate === 'function') ? window.fDate() : new Date().toLocaleString('km-KH');

        const buildSection = (title, list, isNoodle) => {
            if (!list.length) return '';
            const rows = list.map((it, idx) => {
                const qty = it.cartQty || it.qty || 1;
                const cleanNm = String(it.baseName || it.name || '').replace(/\s*\[[^\]]+\]\s*$/g, '').trim();
                const bigTag = isNoodle
                    ? ((it.spicyLevel !== undefined && it.spicyLevel !== '') ? `<div style="font-size:15px; font-weight:900; margin-top:2px;">🌶️ កម្រិតហឹរ៖ ${esc(String(it.spicyLevel))}</div>` : '')
                    : (it.hotpotBroth ? `<div style="font-size:15px; font-weight:900; margin-top:2px;">🍲 ទឹកស៊ុប៖ ${esc(it.hotpotBroth)}</div>` : '');
                const noteLine = it.kitchenNote ? `<div style="font-size:13px; font-weight:700; margin-top:2px;">📝 ${esc(it.kitchenNote)}</div>` : '';
                const tkLine = it.isTakeaway ? `<span style="border:1.5px solid #000; padding:1px 4px; font-size:11px; font-weight:900; margin-left:4px;">ខ្ចប់</span>` : '';
                return `<div style="padding:7px 0; border-bottom:1px dashed #000;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; font-size:14px; font-weight:900;">
                        <span>${idx + 1}. ${esc(cleanNm)}${tkLine}</span>
                        <span style="font-size:16px; white-space:nowrap;">× ${qty}</span>
                    </div>
                    ${bigTag}${noteLine}
                </div>`;
            }).join('');

            return `<div style="font-family:'Kantumruy Pro','Battambang',sans-serif; color:#000; text-align:left;">
                <div style="text-align:center; border:2px solid #000; padding:5px 8px; font-size:16px; font-weight:900; margin-bottom:6px;">${title}</div>
                <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:800; margin-bottom:4px;">
                    <span>តុ/ភ្ញៀវ៖ ${esc(cust)}</span>
                    <span>${esc(nowStr)}</span>
                </div>
                <div style="border-top:2px solid #000; margin-bottom:4px;"></div>
                ${rows}
            </div>`;
        };

        const parts = [];
        if (noodleItems.length) parts.push(buildSection('🍜 បញ្ជាផ្ទះបាយ៖ ផ្នែកមីហឹរ', noodleItems, true));
        if (hotpotItems.length) parts.push(buildSection('🍲 បញ្ជាផ្ទះបាយ៖ ផ្នែកស៊ុបចិន HOT POT', hotpotItems, false));

        const finalHtml = parts.join('<div class="skm-page-break"></div>');
        if (typeof window.executePrint === 'function') {
            window.executePrint(finalHtml, 'Kitchen Ticket (Noodle / HotPot)');
        }
    };

    // =========================================================================
    // 8. TOUCH MODAL FOR SPICY NOODLE (0-7) & CUSTOMIZABLE HOT POT BROTH
    // =========================================================================
    window.openNhItemCustomModal = function (cartId, side) {
        ensureStyles();
        const cfg = getDualConfig();
        const c = (window.cart || []).find(x => x && String(x.id) === String(cartId));
        if (!c) return;
        const actualSide = side || detectItemDivision(c);
        const baseName = String(c.baseName || c.name || '').replace(/\s*\[[^\]]+\]\s*$/g, '').trim();

        let modal = document.getElementById('skmNhItemModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmNhItemModal';
            modal.className = 'skm-nh-modal-bg';
            modal.onclick = (e) => { if (e.target === modal) closeDualModal('skmNhItemModal'); };
            document.body.appendChild(modal);
        }

        const isNoodle = actualSide === 'noodle';
        const curSpice = (c.spicyLevel !== undefined && c.spicyLevel !== '') ? String(c.spicyLevel) : '';
        const curBroth = c.hotpotBroth || '';
        const curNote = c.kitchenNote || '';

        modal.innerHTML = `
            <div class="skm-nh-box" style="max-width:460px;">
                <div class="skm-nh-head">
                    <strong style="font-size:15px;">${isNoodle ? '🍜 កម្រិតហឹរ & Note មីហឹរ' : '🍲 រើសទឹកស៊ុបចិន Hot Pot'}</strong>
                    <button type="button" class="btn btn-outline" style="padding:3px 9px; border:none; font-size:17px;" onclick="window._skmCloseNhModal('skmNhItemModal')">✕</button>
                </div>
                <div class="skm-nh-body">
                    <div style="font-weight:900; font-size:14px; color:#38bdf8;">${esc(baseName)} (ចំនួនក្នុងកន្ត្រក៖ ${c.cartQty})</div>
                    <input type="hidden" id="nhModalCartId" value="${esc(c.id)}">
                    <input type="hidden" id="nhModalSide" value="${esc(actualSide)}">
                    <input type="hidden" id="nhModalChoiceVal" value="${esc(isNoodle ? curSpice : curBroth)}">

                    ${isNoodle ? `
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:6px;">🌶️ ជ្រើសរើសកម្រិតហឹរ (0 ដល់ 7)៖</label>
                            <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:6px;" id="nhChoiceBtns">
                                ${[0,1,2,3,4,5,6,7].map(lvl => `
                                    <button type="button" class="skm-nh-pill ${curSpice === String(lvl) ? 'active-noodle' : ''}" style="justify-content:center; padding:9px 4px;" onclick="window._skmSelectNhChoice(this, '${lvl}')">
                                        ${lvl === 0 ? '0 អត់ហឹរ' : '🌶️ ' + lvl}
                                    </button>
                                `).join('')}
                            </div>
                        </div>
                    ` : `
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:6px;">🍲 ជ្រើសរើសទឹកស៊ុប / ប្រភេទឆ្នាំង៖</label>
                            <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:6px;" id="nhChoiceBtns">
                                ${cfg.broths.map(br => `
                                    <button type="button" class="skm-nh-pill ${curBroth === br ? 'active-hotpot' : ''}" style="justify-content:center; padding:9px 6px;" onclick="window._skmSelectNhChoice(this, '${escJs(br)}')">
                                        ${esc(br)}
                                    </button>
                                `).join('')}
                            </div>
                        </div>
                    `}

                    <div>
                        <label style="font-size:12px; font-weight:800; display:block; margin-bottom:6px;">📝 ចំណាំរហ័សជូនផ្ទះបាយ (Quick Note)៖</label>
                        <div style="display:flex; flex-wrap:wrap; gap:5px; margin-bottom:7px;">
                            ${(isNoodle ? cfg.noodleNotes : cfg.hotpotNotes).map(nt => `
                                <button type="button" class="skm-nh-pill" style="font-size:11px; padding:5px 9px;" onclick="window._skmAppendNhNote('${escJs(nt)}')">+ ${esc(nt)}</button>
                            `).join('')}
                        </div>
                        <input id="nhModalNoteInp" class="skm-nh-inp" style="width:100%;" value="${esc(curNote)}" placeholder="វាយចំណាំបន្ថែម...">
                    </div>

                    <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
                        ${c.cartQty > 1 ? `<button type="button" class="btn btn-outline" style="flex:1; font-size:12px; border-color:#f59e0b; color:#f59e0b;" onclick="window._skmSaveNhItemCustom(true)">✂️ បំបែក ១ ចាន/ឆ្នាំង</button>` : ''}
                        <button type="button" class="btn btn-success" style="flex:1.4; padding:10px; font-weight:900;" onclick="window._skmSaveNhItemCustom(false)">✅ រក្សាទុក</button>
                    </div>
                </div>
            </div>
        `;
        openDualModal('skmNhItemModal');
    };

    window._skmSelectNhChoice = function (btnEl, val) {
        const side = document.getElementById('nhModalSide')?.value || 'noodle';
        document.getElementById('nhModalChoiceVal').value = val;
        document.querySelectorAll('#nhChoiceBtns .skm-nh-pill').forEach(b => {
            b.classList.remove('active-noodle', 'active-hotpot');
        });
        btnEl.classList.add(side === 'noodle' ? 'active-noodle' : 'active-hotpot');
    };

    window._skmAppendNhNote = function (txt) {
        const inp = document.getElementById('nhModalNoteInp');
        if (!inp) return;
        const cur = inp.value.trim();
        if (!cur) inp.value = txt;
        else if (!cur.includes(txt)) inp.value = cur + ', ' + txt;
    };

    window._skmSaveNhItemCustom = function (splitOne) {
        const cartId = document.getElementById('nhModalCartId')?.value;
        const side = document.getElementById('nhModalSide')?.value || 'noodle';
        const choice = (document.getElementById('nhModalChoiceVal')?.value || '').trim();
        const note = (document.getElementById('nhModalNoteInp')?.value || '').trim();
        const item = (window.cart || []).find(c => c && String(c.id) === String(cartId));
        if (!item) return;

        const baseName = String(item.baseName || item.name || '').replace(/\s*\[[^\]]+\]\s*$/g, '').trim();
        const tag = side === 'noodle'
            ? (choice !== '' ? ` [🌶️ កម្រិត ${choice}]` : '')
            : (choice !== '' ? ` [${choice}]` : '');

        if (splitOne && item.cartQty > 1) {
            item.cartQty -= 1;
            item.qty = item.cartQty;
            const origId = (item.isSpicyBowl && item.baseProdId) ? item.baseProdId : item.id;
            window.cart.push({
                ...item,
                id: `NH_${origId}_${Date.now()}`,
                baseProdId: origId,
                baseName,
                name: baseName + tag,
                isSpicyBowl: true,
                nhSide: side,
                spicyLevel: side === 'noodle' ? choice : '',
                hotpotBroth: side === 'hotpot' ? choice : '',
                kitchenNote: note,
                cartQty: 1,
                qty: 1
            });
        } else {
            item.baseName = baseName;
            item.name = baseName + tag;
            item.nhSide = side;
            if (side === 'noodle') item.spicyLevel = choice;
            else item.hotpotBroth = choice;
            item.kitchenNote = note;
        }

        closeDualModal('skmNhItemModal');
        if (typeof window.renderCart === 'function') window.renderCart();
        toast('✅ បានរក្សាទុកជម្រើសក្នុងកន្ត្រក!');
    };

    // =========================================================================
    // 9. 3-TAB CLOUD SETUP MODAL (CATEGORIES + PER-ITEM & STOCK + BROTH PRESETS)
    // =========================================================================
    window.openNoodleHotpotSetupModal = function (tabOverride) {
        ensureStyles();
        if (tabOverride) activeSetupTab = tabOverride;
        const cfg = getDualConfig();
        const inv = (window.inventory || []).filter(Boolean);
        const cats = [...new Set(inv.map(p => String(p.category || '').trim()).filter(Boolean))];
        const unmappedCount = inv.filter(p => resolveItemDivision(p).source === 'auto').length;

        let modal = document.getElementById('skmNhSetupModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmNhSetupModal';
            modal.className = 'skm-nh-modal-bg';
            modal.onclick = (e) => { if (e.target === modal) closeDualModal('skmNhSetupModal'); };
            document.body.appendChild(modal);
        }

        let tabBodyHtml = '';
        if (activeSetupTab === 'categories') {
            tabBodyHtml = `
                <div style="font-size:12.5px; color:var(--text-muted); line-height:1.5;">
                    ☁️ កំណត់ក្រុមមុខម្ហូប និងភេសជ្ជៈថាស្ថិតនៅ <b>🍜 ផ្នែកមីហឹរ</b> ឬ <b>🍲 ផ្នែកស៊ុបចិន Hot Pot</b> (រក្សាទុកអូតូឡើង Cloud — បើកលើទូរស័ព្ទ/iPad/PC ឃើញដូចគ្នាទាំងអស់)៖
                </div>
                <div style="display:flex; flex-direction:column; gap:8px;">
                    ${cats.length ? cats.map(c => {
                        const prods = inv.filter(p => String(p.category || '').trim() === c);
                        const totalStock = prods.reduce((s, p) => s + (parseInt(p.qty) || 0), 0);
                        const explicit = normalizeSide(cfg.categories[c]);
                        const cur = explicit || detectItemDivision({ category: c, name: c });
                        return `<div class="skm-nh-item-row">
                            <div style="min-width:0; flex:1;">
                                <div style="font-weight:900; font-size:13.5px;">${esc(c)} ${!explicit ? '<small style="color:#f59e0b; font-weight:700;">(Auto)</small>' : '<small style="color:#10b981; font-weight:700;">✓</small>'}</div>
                                <div style="font-size:11.5px; color:var(--text-muted);">${prods.length} មុខ • ស្តុកសរុប ${totalStock}</div>
                            </div>
                            <div style="display:flex; gap:5px;">
                                <button type="button" class="skm-nh-pill ${cur === 'noodle' ? 'active-noodle' : ''}" onclick="window._skmSetCatDivision('${escJs(c)}','noodle')">🍜 មីហឹរ</button>
                                <button type="button" class="skm-nh-pill ${cur === 'hotpot' ? 'active-hotpot' : ''}" onclick="window._skmSetCatDivision('${escJs(c)}','hotpot')">🍲 ស៊ុបចិន</button>
                            </div>
                        </div>`;
                    }).join('') : `<div style="text-align:center; padding:22px; color:var(--text-muted);">មិនទាន់មានក្រុមមុខម្ហូបក្នុងស្តុកទេ</div>`}
                </div>
            `;
        } else if (activeSetupTab === 'items') {
            const q = setupItemSearch.trim().toLowerCase();
            const filtered = inv.filter(p => {
                const res = resolveItemDivision(p);
                if (setupItemFilter === 'unmapped' && res.source !== 'auto') return false;
                if (setupItemFilter === 'noodle' && res.side !== 'noodle') return false;
                if (setupItemFilter === 'hotpot' && res.side !== 'hotpot') return false;
                if (q && !(`${p.name || ''} ${p.category || ''}`.toLowerCase().includes(q))) return false;
                return true;
            });

            tabBodyHtml = `
                <div style="font-size:12px; color:var(--text-muted);">
                    💡 បើភេសជ្ជៈ ឬមុខម្ហូបនៅក្នុង Category តែមួយ អ្នកអាចចុចកំណត់រាយមុខទីនេះថា <b>ភេសជ្ជៈណាដាក់ចូល 🍜 មីហឹរ</b> និង <b>ភេសជ្ជៈណាដាក់ចូល 🍲 ស៊ុបចិន</b> បានភ្លាមៗ!
                </div>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <input id="nhSetupItemSearchInp" class="skm-nh-inp" style="flex:1; min-width:180px;" value="${esc(setupItemSearch)}" placeholder="🔍 ស្វែងរកឈ្មោះម្ហូប ឬភេសជ្ជៈ..." oninput="window._skmFilterSetupItems(this.value)">
                    <div style="display:flex; gap:4px; flex-wrap:wrap;">
                        <button type="button" class="skm-nh-pill ${setupItemFilter === 'all' ? 'active-all' : ''}" onclick="window._skmSetSetupItemFilter('all')">ទាំងអស់ (${inv.length})</button>
                        <button type="button" class="skm-nh-pill ${setupItemFilter === 'unmapped' ? 'active-all' : ''}" onclick="window._skmSetSetupItemFilter('unmapped')">⚠️ មិនទាន់កំណត់ (${unmappedCount})</button>
                        <button type="button" class="skm-nh-pill ${setupItemFilter === 'noodle' ? 'active-noodle' : ''}" onclick="window._skmSetSetupItemFilter('noodle')">🍜 មីហឹរ</button>
                        <button type="button" class="skm-nh-pill ${setupItemFilter === 'hotpot' ? 'active-hotpot' : ''}" onclick="window._skmSetSetupItemFilter('hotpot')">🍲 ស៊ុបចិន</button>
                    </div>
                </div>
                <div style="display:flex; flex-direction:column; gap:7px; max-height:48vh; overflow-y:auto;">
                    ${filtered.length ? filtered.slice(0, 120).map(p => {
                        const res = resolveItemDivision(p);
                        const qty = parseInt(p.qty) || 0;
                        const priceUsd = parseFloat(p.price) || 0;
                        const pRiel = parseFloat(p.riel) || 0;
                        const pTxt = priceUsd > 0 ? fUsd(priceUsd) : (pRiel > 0 ? pRiel.toLocaleString() + ' ៛' : '$0.00');
                        const srcTag = res.source === 'item' ? '<small style="color:#10b981;">(កំណត់រាយ ✓)</small>' : (res.source === 'category' ? '<small style="color:#38bdf8;">(តាមក្រុម)</small>' : '<small style="color:#f59e0b;">(Auto)</small>');
                        return `<div class="skm-nh-item-row">
                            <div style="min-width:0; flex:1;">
                                <div style="font-weight:800; font-size:13px; word-break:break-word;">${esc(p.name)} ${srcTag}</div>
                                <div style="font-size:11px; color:var(--text-muted);">${esc(p.category || 'គ្មានក្រុម')} • តម្លៃ <b>${pTxt}</b> • ស្តុកសល់ <b style="color:${qty <= 5 ? '#ef4444' : '#10b981'};">${qty}</b></div>
                            </div>
                            <div style="display:flex; gap:5px;">
                                <button type="button" class="skm-nh-pill ${res.side === 'noodle' ? 'active-noodle' : ''}" style="padding:5px 9px; font-size:11.5px;" onclick="window._skmSetItemDivision('${escJs(p.id)}','noodle')">🍜 មីហឹរ</button>
                                <button type="button" class="skm-nh-pill ${res.side === 'hotpot' ? 'active-hotpot' : ''}" style="padding:5px 9px; font-size:11.5px;" onclick="window._skmSetItemDivision('${escJs(p.id)}','hotpot')">🍲 ស៊ុបចិន</button>
                            </div>
                        </div>`;
                    }).join('') : `<div style="text-align:center; padding:22px; color:var(--text-muted);">រកមិនឃើញទំនិញទេ</div>`}
                </div>
            `;
        } else {
            tabBodyHtml = `
                <div style="font-size:12.5px; color:var(--text-muted);">
                    🍲 កែសម្រួលបញ្ជីឈ្មោះ <b>ទឹកស៊ុបចិន Hot Pot</b> និង <b>ចំណាំរហ័សជូនផ្ទះបាយ</b> ឱ្យត្រូវតាមម៉ឺនុយពិតរបស់ហាង (ខណ្ឌដោយសញ្ញាក្បៀស ",")៖
                </div>
                <div>
                    <label style="font-size:12px; font-weight:800; display:block; margin-bottom:5px;">🍲 រសជាតិទឹកស៊ុបចិន Hot Pot៖</label>
                    <textarea id="nhPresetBroths" class="skm-nh-inp" style="width:100%; height:70px; padding:8px; resize:vertical;">${esc(cfg.broths.join(', '))}</textarea>
                </div>
                <div>
                    <label style="font-size:12px; font-weight:800; display:block; margin-bottom:5px;">🍜 ចំណាំរហ័សខាងមីហឹរ៖</label>
                    <textarea id="nhPresetNoodleNotes" class="skm-nh-inp" style="width:100%; height:62px; padding:8px; resize:vertical;">${esc(cfg.noodleNotes.join(', '))}</textarea>
                </div>
                <div>
                    <label style="font-size:12px; font-weight:800; display:block; margin-bottom:5px;">🍲 ចំណាំរហ័សខាងស៊ុបចិន Hot Pot៖</label>
                    <textarea id="nhPresetHotpotNotes" class="skm-nh-inp" style="width:100%; height:62px; padding:8px; resize:vertical;">${esc(cfg.hotpotNotes.join(', '))}</textarea>
                </div>
                <button type="button" class="btn btn-success" style="padding:10px; font-weight:900; justify-content:center;" onclick="window._skmSaveNhPresets()">☁️ រក្សាទុកឈ្មោះទឹកស៊ុប & Note ឡើង Cloud</button>
            `;
        }

        modal.innerHTML = `
            <div class="skm-nh-box" style="max-width:760px;">
                <div class="skm-nh-head">
                    <strong style="font-size:15px;">⚙️ រៀបចំស្តុក & បែងចែកផ្នែក៖ 🍜 មីហឹរ ↔ 🍲 ស៊ុបចិន</strong>
                    <button type="button" class="btn btn-outline" style="padding:3px 9px; border:none; font-size:17px;" onclick="window._skmCloseNhModal('skmNhSetupModal')">✕</button>
                </div>
                <div class="skm-nh-body">
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="skm-nh-pill ${activeSetupTab === 'categories' ? 'active-all' : ''}" onclick="window.openNoodleHotpotSetupModal('categories')">📂 តាមក្រុម (${cats.length})</button>
                        <button type="button" class="skm-nh-pill ${activeSetupTab === 'items' ? 'active-all' : ''}" onclick="window.openNoodleHotpotSetupModal('items')">🥢 មុខទំនិញរាយ & ស្តុក (${inv.length})</button>
                        <button type="button" class="skm-nh-pill ${activeSetupTab === 'presets' ? 'active-all' : ''}" onclick="window.openNoodleHotpotSetupModal('presets')">🍲 ឈ្មោះទឹកស៊ុប & Note</button>
                    </div>
                    ${tabBodyHtml}
                </div>
            </div>
        `;
        openDualModal('skmNhSetupModal');
        if (activeSetupTab === 'items') {
            const inp = document.getElementById('nhSetupItemSearchInp');
            if (inp && setupItemSearch) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
        }
    };

    window._skmSetCatDivision = function (catName, divVal) {
        const cfg = getDualConfig();
        cfg.categories[catName] = divVal;
        saveDualConfig(cfg, true);
        applyPosGridFilterAndBadges();
        renderDashboardDualStrip();
        window.openNoodleHotpotSetupModal('categories');
        toast(`☁️ បានដាក់ក្រុម "${catName}" ចូល ${divVal === 'noodle' ? '🍜 ផ្នែកមីហឹរ' : '🍲 ផ្នែកស៊ុបចិន'}!`);
    };

    window._skmSetItemDivision = function (prodId, divVal) {
        const cfg = getDualConfig();
        cfg.items[String(prodId)] = divVal;
        saveDualConfig(cfg, true);
        applyPosGridFilterAndBadges();
        renderDashboardDualStrip();
        window.openNoodleHotpotSetupModal('items');
        toast(`☁️ បានដាក់មុខទំនិញនេះចូល ${divVal === 'noodle' ? '🍜 ផ្នែកមីហឹរ' : '🍲 ផ្នែកស៊ុបចិន'}!`);
    };

    window._skmFilterSetupItems = function (val) {
        setupItemSearch = val || '';
        window.openNoodleHotpotSetupModal('items');
    };

    window._skmSetSetupItemFilter = function (f) {
        setupItemFilter = f;
        window.openNoodleHotpotSetupModal('items');
    };

    window._skmSaveNhPresets = function () {
        const cfg = getDualConfig();
        const parseCsv = (id, fb) => {
            const raw = (document.getElementById(id)?.value || '').split(/[,،\n]+/).map(s => s.trim()).filter(Boolean);
            return raw.length ? raw : fb.slice();
        };
        cfg.broths = parseCsv('nhPresetBroths', DEFAULT_BROTHS);
        cfg.noodleNotes = parseCsv('nhPresetNoodleNotes', DEFAULT_NOODLE_NOTES);
        cfg.hotpotNotes = parseCsv('nhPresetHotpotNotes', DEFAULT_HOTPOT_NOTES);
        saveDualConfig(cfg, true);
        toast('☁️ បានរក្សាទុកឈ្មោះទឹកស៊ុប និង Note រហ័សឡើង Cloud ជោគជ័យ!');
    };

    // =========================================================================
    // 10. EXACT ZERO-DRIFT REVENUE + EXPENSE ENGINE (STRICTLY 2 DIVISIONS)
    // =========================================================================
    function getIsoDate(dt) {
        const pad = n => String(n).padStart(2, '0');
        return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
    }

    function getPresetRange(preset) {
        const now = new Date();
        const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
        const pad = n => String(n).padStart(2, '0');

        if (preset === 'today') {
            const s = getIsoDate(now);
            return { from: s, to: s, label: `ថ្ងៃនេះ (${s})` };
        }
        if (preset === 'yesterday') {
            const yest = new Date(y, m, d - 1);
            const s = getIsoDate(yest);
            return { from: s, to: s, label: `ម្សិលមិញ (${s})` };
        }
        if (preset === 'month') {
            return { from: getIsoDate(new Date(y, m, 1)), to: getIsoDate(now), label: `ខែនេះ (${y}-${pad(m + 1)})` };
        }
        if (preset === 'last_month') {
            const first = new Date(y, m - 1, 1);
            const last = new Date(y, m, 0);
            return { from: getIsoDate(first), to: getIsoDate(last), label: `ខែមុន (${first.getFullYear()}-${pad(first.getMonth() + 1)})` };
        }
        if (preset === '3m') {
            const f = getIsoDate(new Date(y, m - 3, d));
            const t = getIsoDate(now);
            return { from: f, to: t, label: `៣ ខែចុងក្រោយ (${f} ដល់ ${t})` };
        }
        if (preset === '6m') {
            const f = getIsoDate(new Date(y, m - 6, d));
            const t = getIsoDate(now);
            return { from: f, to: t, label: `៦ ខែចុងក្រោយ (${f} ដល់ ${t})` };
        }
        if (preset === '1y') {
            const f = getIsoDate(new Date(y - 1, m, d));
            const t = getIsoDate(now);
            return { from: f, to: t, label: `១ ឆ្នាំចុងក្រោយ (${f} ដល់ ${t})` };
        }
        if (preset === '3y') {
            const f = getIsoDate(new Date(y - 3, m, d));
            const t = getIsoDate(now);
            return { from: f, to: t, label: `៣ ឆ្នាំចុងក្រោយ (${f} ដល់ ${t})` };
        }
        const f = document.getElementById('nhRepFrom')?.value || getIsoDate(now);
        const t = document.getElementById('nhRepTo')?.value || getIsoDate(now);
        return { from: f, to: t, label: `${f} ដល់ ${t}` };
    }

    function computeDualDivisionStats(fromStr, toStr) {
        const fromMs = new Date(fromStr + 'T00:00:00.000').getTime();
        const toMs = new Date(toStr + 'T23:59:59.999').getTime();
        const rate = getRate();
        const invById = new Map((window.inventory || []).filter(Boolean).map(p => [String(p.id), p]));

        const sides = {
            noodle: { key: 'noodle', title: '🍜 ផ្នែកមីហឹរ (រួមភេសជ្ជៈ)', shortTitle: '🍜 ផ្នែកមីហឹរ', revUsd: 0, costUsd: 0, expUsd: 0, qty: 0, invSet: new Set(), topMap: {}, expList: [] },
            hotpot: { key: 'hotpot', title: '🍲 ផ្នែកស៊ុបចិន Hot Pot (រួមភេសជ្ជៈ)', shortTitle: '🍲 ស៊ុបចិន Hot Pot', revUsd: 0, costUsd: 0, expUsd: 0, qty: 0, invSet: new Set(), topMap: {}, expList: [] }
        };

        let totalInvoices = 0;
        let grandRevUsd = 0;
        let grandExpUsd = 0;
        let archivedDaysIncluded = 0;
        sides.noodle.invCountExtra = 0;
        sides.hotpot.invCountExtra = 0;

        // 1. Group live invoices by local YYYY-MM-DD so we can seamlessly blend archived Daily Summaries with ZERO double-counting!
        const liveByDate = {};
        (window.invoices || []).forEach(inv => {
            if (!inv) return;
            const st = String(inv.status || 'paid').toLowerCase();
            if (st === 'void' || st === 'cancelled' || st === 'refunded') return;
            const ts = Number(inv.timestamp) || Date.parse(inv.date || '') || 0;
            if (ts < fromMs || ts > toMs) return;
            const dIso = getIsoDate(new Date(ts));
            if (!liveByDate[dIso]) liveByDate[dIso] = [];
            liveByDate[dIso].push(inv);
        });

        const sumMap = (window.dailySummaries && typeof window.dailySummaries === 'object') ? window.dailySummaries : {};
        const oldestLive = (window.SKM && window.SKM.dailySummary) ? window.SKM.dailySummary.getOldestLiveDateIso() : '';
        const isTruncated = Boolean(window.SKM && (window.SKM._liveOrdersTruncated || (window.invoices || []).length >= (window.SKM.MAX_LOCAL_INVOICES || 1000)));
        const allDates = new Set([
            ...Object.keys(liveByDate),
            ...Object.keys(sumMap).filter(d => d >= fromStr && d <= toStr)
        ]);

        allDates.forEach(dIso => {
            const dayLive = liveByDate[dIso] || [];
            const sumRow = sumMap[dIso] || null;
            const dualSum = sumRow && sumRow.extra_json && sumRow.extra_json.dual ? sumRow.extra_json.dual : null;

            const useSum = Boolean(
                sumRow && (
                    sumRow.is_archived ||
                    (dayLive.length === 0 && (Number(sumRow.inv_count) > 0 || Number(sumRow.revenue) > 0)) ||
                    (isTruncated && oldestLive && dIso <= oldestLive && Number(sumRow.inv_count) >= dayLive.length)
                )
            );

            if (useSum) {
                archivedDaysIncluded++;
                totalInvoices += Number(sumRow.inv_count) || 0;
                if (dualSum) {
                    const nRev = Number(dualSum.noodleRev) || 0;
                    const hRev = Number(dualSum.hotpotRev) || 0;
                    grandRevUsd += (nRev + hRev);
                    sides.noodle.revUsd += nRev;
                    sides.noodle.costUsd += Number(dualSum.noodleCost) || 0;
                    sides.noodle.qty += Number(dualSum.noodleQty) || 0;
                    sides.noodle.invCountExtra += Number(dualSum.noodleInvCount) || 0;
                    sides.hotpot.revUsd += hRev;
                    sides.hotpot.costUsd += Number(dualSum.hotpotCost) || 0;
                    sides.hotpot.qty += Number(dualSum.hotpotQty) || 0;
                    sides.hotpot.invCountExtra += Number(dualSum.hotpotInvCount) || 0;
                } else {
                    const fallbackRev = Number(sumRow.revenue) || 0;
                    grandRevUsd += fallbackRev;
                    sides.noodle.revUsd += fallbackRev;
                    sides.noodle.costUsd += Number(sumRow.cogs) || 0;
                    sides.noodle.invCountExtra += Number(sumRow.inv_count) || 0;
                }
                return;
            }

            // Live invoices -> Exact proportional discount/tax allocation (zero rounding drift!)
            dayLive.forEach(inv => {
                const items = Array.isArray(inv.items) ? inv.items.filter(Boolean) : [];
                if (!items.length) return;
                totalInvoices++;

                let rawSum = 0;
                const parsedLines = items.map(it => {
                    const qty = parseFloat(it.cartQty !== undefined ? it.cartQty : it.qty) || 1;
                    const priceUsd = parseFloat(it.price) > 0 ? parseFloat(it.price) : ((parseFloat(it.riel) || 0) / rate);
                    const lineRev = priceUsd * qty;
                    const baseId = String((it.isSpicyBowl && it.baseProdId) ? it.baseProdId : (it.id || ''));
                    const origP = invById.get(baseId);
                    const unitCost = parseFloat(it.cost) || (origP ? (parseFloat(origP.cost) || 0) : 0);
                    const side = detectItemDivision(it); // strictly 'noodle' or 'hotpot'
                    rawSum += lineRev;
                    return { it, qty, lineRev, lineCost: unitCost * qty, side };
                });

                const invFinal = parseFloat(inv.totalAmount !== undefined ? inv.totalAmount : (inv.total || rawSum)) || 0;
                grandRevUsd += invFinal;

                let allocatedSoFar = 0;
                parsedLines.forEach((ln, idx) => {
                    const isLast = idx === parsedLines.length - 1;
                    const netLineRev = isLast
                        ? Math.max(0, invFinal - allocatedSoFar)
                        : (rawSum > 0 ? Number(((ln.lineRev / rawSum) * invFinal).toFixed(4)) : 0);
                    allocatedSoFar += netLineRev;

                    const bucket = sides[ln.side] || sides.noodle;
                    bucket.revUsd += netLineRev;
                    bucket.costUsd += ln.lineCost;
                    bucket.qty += ln.qty;
                    bucket.invSet.add(String(inv.id || inv.timestamp || idx));

                    const cleanName = String(ln.it.baseName || ln.it.name || 'មុខម្ហូប').replace(/\s*\[[^\]]+\]\s*$/g, '').trim();
                    if (!bucket.topMap[cleanName]) bucket.topMap[cleanName] = { name: cleanName, qty: 0, rev: 0 };
                    bucket.topMap[cleanName].qty += ln.qty;
                    bucket.topMap[cleanName].rev += netLineRev;
                });
            });
        });

        // 2. Expenses -> Separated into Noodle vs HotPot (with 50/50 split for shared expenses)
        (window.expenses || []).forEach(exp => {
            if (!exp) return;
            const ts = Number(exp.timestamp) || Date.parse(exp.date || '') || 0;
            if (ts < fromMs || ts > toMs) return;
            const amt = parseFloat(exp.amount) || 0;
            if (amt <= 0) return;

            grandExpUsd += amt;
            const side = detectExpenseDivision(exp);
            const cleanNote = stripExpenseSideTag(exp.note);
            const label = exp.category + (cleanNote ? ` — ${cleanNote}` : '');

            if (side === 'noodle') {
                sides.noodle.expUsd += amt;
                sides.noodle.expList.push({ label, amt, shared: false });
            } else if (side === 'hotpot') {
                sides.hotpot.expUsd += amt;
                sides.hotpot.expList.push({ label, amt, shared: false });
            } else {
                const half = amt / 2;
                sides.noodle.expUsd += half;
                sides.hotpot.expUsd += half;
                sides.noodle.expList.push({ label: `${label} (½)`, amt: half, shared: true });
                sides.hotpot.expList.push({ label: `${label} (½)`, amt: half, shared: true });
            }
        });

        sides.noodle.totalInvCount = sides.noodle.invSet.size + (sides.noodle.invCountExtra || 0);
        sides.hotpot.totalInvCount = sides.hotpot.invSet.size + (sides.hotpot.invCountExtra || 0);
        sides.noodle.netCash = sides.noodle.revUsd - sides.noodle.expUsd;
        sides.hotpot.netCash = sides.hotpot.revUsd - sides.hotpot.expUsd;

        return { sides, totalInvoices, grandRevUsd, grandExpUsd, grandNetCash: grandRevUsd - grandExpUsd, rate, archivedDaysIncluded };
    }

    // =========================================================================
    // 11. LIVE DASHBOARD INLINE DUAL SUMMARY STRIP
    // =========================================================================
    function renderDashboardDualStrip() {
        const statsGrid = document.querySelector('#tab-dashboard .stats-grid');
        if (!statsGrid || !statsGrid.parentNode) return;
        let strip = document.getElementById('skmNhDashStrip');
        if (!isEnabled()) {
            if (strip) strip.style.display = 'none';
            return;
        }
        ensureStyles();
        if (!strip) {
            strip = document.createElement('div');
            strip.id = 'skmNhDashStrip';
            strip.className = 'skm-nh-dash-strip';
            statsGrid.parentNode.insertBefore(strip, statsGrid.nextSibling);
        }

        const today = getIsoDate(new Date());
        const dFrom = (document.getElementById('dashDateFrom')?.value || '').trim() || today;
        const dTo = (document.getElementById('dashDateTo')?.value || '').trim() || today;
        const isToday = (dFrom === today && dTo === today);
        const { sides, grandRevUsd, rate } = computeDualDivisionStats(dFrom, dTo);
        const pct = v => grandRevUsd > 0 ? ((v / grandRevUsd) * 100).toFixed(1) : '0.0';

        strip.style.display = 'block';
        strip.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                <strong style="font-size:14px;">🍜🍲 សង្ខេបបំបែកបញ្ជី ${isToday ? 'ថ្ងៃនេះ' : `${dFrom} ដល់ ${dTo}`} (រួមភេសជ្ជៈតាមផ្នែក)</strong>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button type="button" class="skm-nh-pill" style="border-color:#ef4444; color:#ef4444;" onclick="window.openNhQuickExpenseModal('noodle')">➕ កត់ចំណាយ</button>
                    <button type="button" class="skm-nh-pill active-all" onclick="window.openNoodleHotpotReportModal()">📊 មើលបិទបញ្ជីលម្អិត</button>
                </div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:10px;">
                <div class="skm-nh-kpi" style="border-left:4px solid #ef4444;">
                    <div style="font-size:12px; font-weight:900; color:#ef4444;">🍜 ផ្នែកមីហឹរ (${pct(sides.noodle.revUsd)}%)</div>
                    <div style="font-size:20px; font-weight:900; margin:3px 0;">${fUsd(sides.noodle.revUsd)} <small style="font-size:12px; color:var(--text-muted);">(${fKhr(sides.noodle.revUsd, rate)})</small></div>
                    <div style="font-size:11.5px; color:var(--text-muted);">លក់ <b>${sides.noodle.qty}</b> មុខ • ចំណាយ <b style="color:#ef4444;">${fUsd(sides.noodle.expUsd)}</b> • សល់សុទ្ធ <b style="color:#10b981;">${fUsd(sides.noodle.netCash)}</b></div>
                </div>
                <div class="skm-nh-kpi" style="border-left:4px solid #f59e0b;">
                    <div style="font-size:12px; font-weight:900; color:#f59e0b;">🍲 ផ្នែកស៊ុបចិន Hot Pot (${pct(sides.hotpot.revUsd)}%)</div>
                    <div style="font-size:20px; font-weight:900; margin:3px 0;">${fUsd(sides.hotpot.revUsd)} <small style="font-size:12px; color:var(--text-muted);">(${fKhr(sides.hotpot.revUsd, rate)})</small></div>
                    <div style="font-size:11.5px; color:var(--text-muted);">លក់ <b>${sides.hotpot.qty}</b> មុខ • ចំណាយ <b style="color:#ef4444;">${fUsd(sides.hotpot.expUsd)}</b> • សល់សុទ្ធ <b style="color:#10b981;">${fUsd(sides.hotpot.netCash)}</b></div>
                </div>
            </div>
        `;
    }

    // =========================================================================
    // 12. MOBILE-FIRST CLOSING REPORT MODAL (STRICTLY 2 DIVISIONS + EXPENSES)
    // =========================================================================
    window._skmSetNhCurrencyView = function (mode) {
        activeCurrencyView = mode;
        window.openNoodleHotpotReportModal();
    };

    window.openNoodleHotpotReportModal = function (presetOverride) {
        ensureStyles();
        if (presetOverride) activeReportPreset = presetOverride;
        const range = getPresetRange(activeReportPreset);
        const { sides, totalInvoices, grandRevUsd, grandExpUsd, grandNetCash, rate } = computeDualDivisionStats(range.from, range.to);

        const pctOf = (v) => grandRevUsd > 0 ? ((v / grandRevUsd) * 100).toFixed(1) : '0.0';
        const topNoodle = Object.values(sides.noodle.topMap).sort((a, b) => b.rev - a.rev).slice(0, 8);
        const topHotpot = Object.values(sides.hotpot.topMap).sort((a, b) => b.rev - a.rev).slice(0, 8);

        let modal = document.getElementById('skmNhReportModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmNhReportModal';
            modal.className = 'skm-nh-modal-bg';
            modal.onclick = (e) => { if (e.target === modal) closeDualModal('skmNhReportModal'); };
            document.body.appendChild(modal);
        }

        const buildMobileSideCard = (s, color) => `
            <div class="skm-nh-kpi" style="border-left:4px solid ${color};">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                    <strong style="font-size:14px; color:${color};">${s.shortTitle}</strong>
                    <span style="font-size:11.5px; font-weight:800; padding:2px 8px; border-radius:999px; background:rgba(148,163,184,0.16);">${pctOf(s.revUsd)}% • ${s.qty} មុខ</span>
                </div>
                <div style="display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px dashed var(--border); font-size:13px;">
                    <span>ចំណូលលក់ (${s.totalInvCount} បុង)</span>
                    <b style="color:#10b981;">${fCur(s.revUsd, rate)}</b>
                </div>
                <div style="display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px dashed var(--border); font-size:13px;">
                    <span>ចំណាយផ្ទាល់ផ្នែកនេះ</span>
                    <b style="color:#ef4444;">-${fCur(s.expUsd, rate)}</b>
                </div>
                <div style="display:flex; justify-content:space-between; padding:6px 0 0; font-size:14px;">
                    <strong>សាច់ប្រាក់សុទ្ធ (ចំណូល−ចំណាយ)</strong>
                    <strong style="color:${s.netCash >= 0 ? '#38bdf8' : '#ef4444'};">${fCur(s.netCash, rate)}</strong>
                </div>
            </div>
        `;

        modal.innerHTML = `
            <div class="skm-nh-box">
                <div class="skm-nh-head">
                    <div>
                        <strong style="font-size:16px;">📊 បិទបញ្ជី ២ ផ្នែក៖ 🍜 មីហឹរ ↔ 🍲 ស៊ុបចិន Hot Pot</strong>
                        <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">បុងរួមតែ ១ ជូនភ្ញៀវ • ភេសជ្ជៈបូកចូលតាមផ្នែករៀងៗខ្លួន • បំបែកទាំងចំណូល និងចំណាយ</div>
                    </div>
                    <button type="button" class="btn btn-outline" style="padding:4px 10px; border:none; font-size:18px;" onclick="window._skmCloseNhModal('skmNhReportModal')">✕</button>
                </div>
                <div class="skm-nh-body">
                    <!-- Period & Currency Switcher -->
                    <div style="display:flex; gap:7px; flex-wrap:wrap; align-items:center; justify-content:space-between;">
                        <div style="display:flex; gap:5px; flex-wrap:wrap;">
                            <button type="button" class="skm-nh-pill ${activeReportPreset === 'today' ? 'active-all' : ''}" onclick="window.openNoodleHotpotReportModal('today')">📅 ថ្ងៃនេះ</button>
                            <button type="button" class="skm-nh-pill ${activeReportPreset === 'yesterday' ? 'active-all' : ''}" onclick="window.openNoodleHotpotReportModal('yesterday')">⏮️ ម្សិលមិញ</button>
                            <button type="button" class="skm-nh-pill ${activeReportPreset === 'month' ? 'active-all' : ''}" onclick="window.openNoodleHotpotReportModal('month')">🗓️ ខែនេះ</button>
                            <button type="button" class="skm-nh-pill ${activeReportPreset === 'last_month' ? 'active-all' : ''}" onclick="window.openNoodleHotpotReportModal('last_month')">📆 ខែមុន</button>
                            <button type="button" class="skm-nh-pill ${activeReportPreset === '3m' ? 'active-all' : ''}" onclick="window.openNoodleHotpotReportModal('3m')">📊 ៣ ខែ</button>
                            <button type="button" class="skm-nh-pill ${activeReportPreset === '6m' ? 'active-all' : ''}" onclick="window.openNoodleHotpotReportModal('6m')">📊 ៦ ខែ</button>
                            <button type="button" class="skm-nh-pill ${activeReportPreset === '1y' ? 'active-all' : ''}" onclick="window.openNoodleHotpotReportModal('1y')">📈 ១ ឆ្នាំ</button>
                            <button type="button" class="skm-nh-pill ${activeReportPreset === '3y' ? 'active-all' : ''}" onclick="window.openNoodleHotpotReportModal('3y')">🏆 ៣ ឆ្នាំ</button>
                        </div>
                        <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
                            <button type="button" class="skm-nh-pill ${activeCurrencyView === 'both' ? 'active-all' : ''}" style="font-size:11px; padding:4px 8px;" onclick="window._skmSetNhCurrencyView('both')">$ + ៛</button>
                            <button type="button" class="skm-nh-pill ${activeCurrencyView === 'usd' ? 'active-all' : ''}" style="font-size:11px; padding:4px 8px;" onclick="window._skmSetNhCurrencyView('usd')">$ USD</button>
                            <button type="button" class="skm-nh-pill ${activeCurrencyView === 'khr' ? 'active-all' : ''}" style="font-size:11px; padding:4px 8px;" onclick="window._skmSetNhCurrencyView('khr')">៛ រៀល</button>
                        </div>
                    </div>

                    <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; justify-content:space-between;">
                        <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
                            <input type="date" id="nhRepFrom" class="skm-nh-inp" value="${range.from}" onchange="window.openNoodleHotpotReportModal('custom')">
                            <span style="font-size:12px; color:var(--text-muted);">ដល់</span>
                            <input type="date" id="nhRepTo" class="skm-nh-inp" value="${range.to}" onchange="window.openNoodleHotpotReportModal('custom')">
                        </div>
                        <button type="button" class="btn btn-outline" style="border-color:#ef4444; color:#ef4444; padding:6px 11px; font-size:12px; font-weight:800;" onclick="window.openNhQuickExpenseModal('noodle')">➕ កត់ចំណាយផ្នែក មីហឹរ / ស៊ុបចិន</button>
                    </div>

                    <!-- KPI Cards -->
                    <div class="skm-nh-kpis">
                        <div class="skm-nh-kpi" style="border-left:4px solid #ef4444;">
                            <div style="font-size:12px; font-weight:900; color:#ef4444;">🍜 ផ្នែកមីហឹរ (រួមភេសជ្ជៈ)</div>
                            <div style="font-size:21px; font-weight:900; margin:4px 0;">${fCur(sides.noodle.revUsd, rate)}</div>
                            <div style="font-size:11.5px; color:var(--text-muted);">
                                ចំណែក <b>${pctOf(sides.noodle.revUsd)}%</b> • <b>${sides.noodle.qty}</b> មុខ • ចំណាយ <b style="color:#ef4444;">${fUsd(sides.noodle.expUsd)}</b> • សល់ <b style="color:#38bdf8;">${fUsd(sides.noodle.netCash)}</b>
                            </div>
                        </div>

                        <div class="skm-nh-kpi" style="border-left:4px solid #f59e0b;">
                            <div style="font-size:12px; font-weight:900; color:#f59e0b;">🍲 ផ្នែកស៊ុបចិន Hot Pot (រួមភេសជ្ជៈ)</div>
                            <div style="font-size:21px; font-weight:900; margin:4px 0;">${fCur(sides.hotpot.revUsd, rate)}</div>
                            <div style="font-size:11.5px; color:var(--text-muted);">
                                ចំណែក <b>${pctOf(sides.hotpot.revUsd)}%</b> • <b>${sides.hotpot.qty}</b> មុខ • ចំណាយ <b style="color:#ef4444;">${fUsd(sides.hotpot.expUsd)}</b> • សល់ <b style="color:#38bdf8;">${fUsd(sides.hotpot.netCash)}</b>
                            </div>
                        </div>

                        <div class="skm-nh-kpi" style="border-left:4px solid #10b981;">
                            <div style="font-size:12px; font-weight:900; color:#10b981;">💰 សរុបរួមហាងទាំងមូល (${totalInvoices} បុង)</div>
                            <div style="font-size:21px; font-weight:900; margin:4px 0; color:#10b981;">${fCur(grandRevUsd, rate)}</div>
                            <div style="font-size:11.5px; color:var(--text-muted);">
                                ចំណាយសរុប <b style="color:#ef4444;">${fUsd(grandExpUsd)}</b> • សាច់ប្រាក់សុទ្ធ <b style="color:#10b981;">${fUsd(grandNetCash)}</b>
                            </div>
                        </div>
                    </div>

                    <!-- Mobile Stacked Cards (Visible on Phone) -->
                    <div class="skm-nh-mobile-cards">
                        ${buildMobileSideCard(sides.noodle, '#ef4444')}
                        ${buildMobileSideCard(sides.hotpot, '#f59e0b')}
                    </div>

                    <!-- Desktop Accounting Table (Hidden on Small Mobile) -->
                    <div class="skm-nh-tbl-wrap desktop-report-tbl">
                        <table class="skm-nh-tbl">
                            <thead>
                                <tr>
                                    <th>ផ្នែកអាជីវកម្ម</th>
                                    <th>បុង</th>
                                    <th>ចំនួនលក់</th>
                                    <th>ចំណូល ($)</th>
                                    <th>ចំណូល (៛)</th>
                                    <th>ចំណាយ ($)</th>
                                    <th>សាច់ប្រាក់សុទ្ធ</th>
                                    <th>%</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${[sides.noodle, sides.hotpot].map(s => `
                                    <tr>
                                        <td><b>${s.title}</b></td>
                                        <td>${s.totalInvCount}</td>
                                        <td><b>${s.qty}</b></td>
                                        <td style="font-weight:900; color:#10b981;">${fUsd(s.revUsd)}</td>
                                        <td>${fKhr(s.revUsd, rate)}</td>
                                        <td style="font-weight:800; color:#ef4444;">-${fUsd(s.expUsd)}</td>
                                        <td style="font-weight:900; color:#38bdf8;">${fUsd(s.netCash)}</td>
                                        <td><b>${pctOf(s.revUsd)}%</b></td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>

                    <!-- Top Items + Expenses Side-by-Side -->
                    <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(260px,1fr)); gap:10px;">
                        <div class="skm-nh-kpi">
                            <strong style="font-size:13px; color:#ef4444; display:block; margin-bottom:6px;">🍜 លក់ដាច់ខាង «មីហឹរ»</strong>
                            ${topNoodle.length ? topNoodle.map((x, i) => `<div style="display:flex; justify-content:space-between; font-size:12px; padding:3px 0; border-bottom:1px dashed var(--border);"><span>${i + 1}. ${esc(x.name)} (×${x.qty})</span><b>${fUsd(x.rev)}</b></div>`).join('') : '<div style="font-size:12px; color:var(--text-muted);">មិនទាន់មានការលក់</div>'}
                            ${sides.noodle.expList.length ? `<div style="margin-top:8px; padding-top:6px; border-top:1px solid var(--border);"><small style="color:#ef4444; font-weight:800;">📉 ចំណាយខាងមីហឹរ៖</small>${sides.noodle.expList.slice(0, 5).map(e => `<div style="display:flex; justify-content:space-between; font-size:11.5px; color:var(--text-muted);"><span>• ${esc(e.label)}</span><b style="color:#ef4444;">-${fUsd(e.amt)}</b></div>`).join('')}</div>` : ''}
                        </div>
                        <div class="skm-nh-kpi">
                            <strong style="font-size:13px; color:#f59e0b; display:block; margin-bottom:6px;">🍲 លក់ដាច់ខាង «ស៊ុបចិន Hot Pot»</strong>
                            ${topHotpot.length ? topHotpot.map((x, i) => `<div style="display:flex; justify-content:space-between; font-size:12px; padding:3px 0; border-bottom:1px dashed var(--border);"><span>${i + 1}. ${esc(x.name)} (×${x.qty})</span><b>${fUsd(x.rev)}</b></div>`).join('') : '<div style="font-size:12px; color:var(--text-muted);">មិនទាន់មានការលក់</div>'}
                            ${sides.hotpot.expList.length ? `<div style="margin-top:8px; padding-top:6px; border-top:1px solid var(--border);"><small style="color:#ef4444; font-weight:800;">📉 ចំណាយខាងស៊ុបចិន៖</small>${sides.hotpot.expList.slice(0, 5).map(e => `<div style="display:flex; justify-content:space-between; font-size:11.5px; color:var(--text-muted);"><span>• ${esc(e.label)}</span><b style="color:#ef4444;">-${fUsd(e.amt)}</b></div>`).join('')}</div>` : ''}
                        </div>
                    </div>

                    <!-- Action Buttons -->
                    <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:flex-end;">
                        <button type="button" class="btn btn-outline" onclick="window._skmExportNhCsv()">📥 Excel (CSV)</button>
                        <button type="button" class="btn btn-outline" onclick="window._skmPrintNhReport()">🖨️ ព្រីនបិទបញ្ជី</button>
                        <button type="button" id="nhSendTgBtn" class="btn btn-primary" onclick="window._skmSendNhTelegram()">📲 ផ្ញើ Telegram ម្ចាស់ហាង</button>
                    </div>
                </div>
            </div>
        `;
        openDualModal('skmNhReportModal');
    };

    window._skmSendNhTelegram = async function () {
        if (tgSendingLock) return;
        const now = Date.now();
        if (now - tgLastSentAt < 6000) {
            return toast('⏳ ទើបតែផ្ញើរួច — សូមរង់ចាំ ៦ វិនាទីដើម្បីការពារសារស្ទួន!', true);
        }
        if (!navigator.onLine) return toast('⚠️ គ្មានអ៊ីនធឺណិតទេ — មិនអាចផ្ញើ Telegram បានឡើយ!', true);

        const sys = window.sysSettings || {};
        const tok = String(sys.orderTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
        const cid = String(sys.antiFraudTelegramChatId || sys.orderTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
        if (!tok || !cid) return toast('⚠️ សូមដាក់ Bot Token & Chat ID ក្នុងការកំណត់ហាងសិន!', true);

        const range = getPresetRange(activeReportPreset);
        const { sides, totalInvoices, grandRevUsd, grandExpUsd, grandNetCash, rate } = computeDualDivisionStats(range.from, range.to);
        const btn = document.getElementById('nhSendTgBtn');
        tgSendingLock = true;
        if (btn) { btn.disabled = true; btn.textContent = '⏳ កំពុងផ្ញើ...'; }

        const lines = [
            `📊 <b>បិទបញ្ជី ២ ផ្នែក៖ មីហឹរ ↔ ស៊ុបចិន Hot Pot</b>`,
            `🏪 ហាង៖ <b>${esc(window.shopName || getBranch())}</b>`,
            `📅 រយៈពេល៖ <b>${esc(range.label)}</b>`,
            `━━━━━━━━━━━━━━`,
            `🍜 <b>ផ្នែកមីហឹរ (រួមភេសជ្ជៈ)</b>`,
            `• ចំណូល៖ <b>${fUsd(sides.noodle.revUsd)}</b> (${fKhr(sides.noodle.revUsd, rate)})`,
            `• ចំនួនលក់៖ ${sides.noodle.qty} មុខ (${sides.noodle.totalInvCount} បុង)`,
            sides.noodle.expUsd > 0 ? `• ចំណាយ៖ -${fUsd(sides.noodle.expUsd)} ➔ សល់សុទ្ធ៖ <b>${fUsd(sides.noodle.netCash)}</b>` : '',
            ``,
            `🍲 <b>ផ្នែកស៊ុបចិន Hot Pot (រួមភេសជ្ជៈ)</b>`,
            `• ចំណូល៖ <b>${fUsd(sides.hotpot.revUsd)}</b> (${fKhr(sides.hotpot.revUsd, rate)})`,
            `• ចំនួនលក់៖ ${sides.hotpot.qty} មុខ (${sides.hotpot.totalInvCount} បុង)`,
            sides.hotpot.expUsd > 0 ? `• ចំណាយ៖ -${fUsd(sides.hotpot.expUsd)} ➔ សល់សុទ្ធ៖ <b>${fUsd(sides.hotpot.netCash)}</b>` : '',
            `━━━━━━━━━━━━━━`,
            `💰 <b>សរុបចំណូល (${totalInvoices} បុង)៖ ${fUsd(grandRevUsd)}</b>`,
            `💵 <b>គិតជារៀល៖ ${fKhr(grandRevUsd, rate)}</b>`,
            grandExpUsd > 0 ? `📉 ចំណាយសរុប៖ -${fUsd(grandExpUsd)} | សុទ្ធ៖ <b>${fUsd(grandNetCash)}</b>` : ''
        ].filter(Boolean);

        try {
            const r = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: cid, text: lines.join('\n'), parse_mode: 'HTML' })
            });
            const j = await r.json().catch(() => ({}));
            if (r.ok && j.ok) {
                tgLastSentAt = Date.now();
                toast('📲 បានផ្ញើបិទបញ្ជី មីហឹរ ↔ ស៊ុបចិន ចូល Telegram ជោគជ័យ!');
            } else {
                toast('❌ Telegram Error: ' + (j.description || 'Error'), true);
            }
        } catch (_) {
            toast('❌ ផ្ញើ Telegram បរាជ័យ!', true);
        } finally {
            tgSendingLock = false;
            if (btn) { btn.disabled = false; btn.textContent = '📲 ផ្ញើ Telegram ម្ចាស់ហាង'; }
        }
    };

    window._skmPrintNhReport = function () {
        const range = getPresetRange(activeReportPreset);
        const { sides, totalInvoices, grandRevUsd, grandExpUsd, grandNetCash, rate } = computeDualDivisionStats(range.from, range.to);
        const html = `
            <div style="text-align:center; font-family:'Kantumruy Pro','Battambang',sans-serif; color:#000;">
                <h2 style="margin:0 0 4px;">${esc(window.shopName || 'SKM POS')}</h2>
                <div style="font-weight:900; font-size:14px;">បិទបញ្ជី ២ ផ្នែក៖ មីហឹរ ↔ ស៊ុបចិន Hot Pot</div>
                <div style="font-size:12px; margin-bottom:8px;">${esc(range.label)}</div>
                <div style="border-bottom:1px dashed #000; margin:6px 0;"></div>
                <table style="width:100%; font-size:13px; border-collapse:collapse;">
                    <tr><td style="text-align:left; padding:4px 0; font-weight:800;">🍜 ផ្នែកមីហឹរ (${sides.noodle.qty} មុខ)</td><td style="text-align:right; font-weight:900;">${fUsd(sides.noodle.revUsd)}</td></tr>
                    ${sides.noodle.expUsd > 0 ? `<tr><td style="text-align:left; font-size:11.5px; padding-left:8px;">- ចំណាយ / សល់សុទ្ធ</td><td style="text-align:right; font-size:11.5px;">-${fUsd(sides.noodle.expUsd)} | ${fUsd(sides.noodle.netCash)}</td></tr>` : ''}
                    <tr><td style="text-align:left; padding:5px 0 4px; font-weight:800;">🍲 ស៊ុបចិន Hot Pot (${sides.hotpot.qty} មុខ)</td><td style="text-align:right; font-weight:900;">${fUsd(sides.hotpot.revUsd)}</td></tr>
                    ${sides.hotpot.expUsd > 0 ? `<tr><td style="text-align:left; font-size:11.5px; padding-left:8px;">- ចំណាយ / សល់សុទ្ធ</td><td style="text-align:right; font-size:11.5px;">-${fUsd(sides.hotpot.expUsd)} | ${fUsd(sides.hotpot.netCash)}</td></tr>` : ''}
                    <tr><td colspan="2"><div style="border-bottom:1px dashed #000; margin:5px 0;"></div></td></tr>
                    <tr><td style="text-align:left; padding:4px 0; font-weight:900; font-size:15px;">សរុបចំណូល (${totalInvoices} បុង)</td><td style="text-align:right; font-weight:900; font-size:15px;">${fUsd(grandRevUsd)}</td></tr>
                    <tr><td></td><td style="text-align:right; font-size:12px;">${fKhr(grandRevUsd, rate)}</td></tr>
                    ${grandExpUsd > 0 ? `<tr><td style="text-align:left; padding:3px 0;">ចំណាយសរុប</td><td style="text-align:right;">-${fUsd(grandExpUsd)}</td></tr><tr><td style="text-align:left; padding:3px 0; font-weight:900;">សាច់ប្រាក់សុទ្ធ</td><td style="text-align:right; font-weight:900;">${fUsd(grandNetCash)}</td></tr>` : ''}
                </table>
            </div>`;
        if (typeof window.executePrint === 'function') window.executePrint(html, 'Noodle vs HotPot Closing Report', { skipPngRaster: true });
    };

    window._skmExportNhCsv = function () {
        const range = getPresetRange(activeReportPreset);
        const { sides, rate } = computeDualDivisionStats(range.from, range.to);
        const rows = [
            ['Division', 'Invoices', 'ItemsQty', 'RevenueUSD', 'RevenueKHR', 'ExpensesUSD', 'NetCashUSD', 'EstCostUSD'],
            ...[sides.noodle, sides.hotpot].map(s => [
                s.title, s.totalInvCount, s.qty, s.revUsd.toFixed(2), Math.round(s.revUsd * rate), s.expUsd.toFixed(2), s.netCash.toFixed(2), s.costUsd.toFixed(2)
            ])
        ];
        const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
        a.download = `Noodle_HotPot_Closing_${getBranch()}_${range.from}_to_${range.to}.csv`;
        a.click();
    };

    function boot() {
        syncBarsAndButtons();
        hookPosAndDashboard();
        observePosGrid();
        applyPosGridFilterAndBadges();
        setTimeout(() => { syncBarsAndButtons(); hookPosAndDashboard(); observePosGrid(); applyPosGridFilterAndBadges(); }, 900);
        setTimeout(() => { syncBarsAndButtons(); hookPosAndDashboard(); observePosGrid(); applyPosGridFilterAndBadges(); }, 2500);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
