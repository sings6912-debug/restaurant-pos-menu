/**
 * ============================================================================
 * pos_dinein_table_tabs.js v2.2 — Complete Standalone Restaurant Pro Engine
 * Independent from admin_settings.html Tab 9 (0 changes to Tab 9 needed!)
 * ============================================================================
 */
(function() {
    'use strict';

// =========================================================================
    // SKM POS — RESTAURANT PRO ENGINE v2.2 (Full Multi-Device Sync + Native History Log + Pax/Rush/Comp) (Dine-In Open Table Bill + Hybrid Stock
    //           + Sold Out 86 + Return Unopened Drinks + Weight/Market Price
    //           + Quick Kitchen Tags + Split Bill / Move Item + VIP Timer / Extras / Service Charge)
    // Independent from Admin Settings Tab 9 (0 changes to admin_settings.html)
    // Zero extra Supabase Egress (Config stored in localStorage per branch + JSON Backup/Restore)
    // =========================================================================
    if (window.__SKM_DINEIN_TABLE_TABS_LOADED__) return;
    window.__SKM_DINEIN_TABLE_TABS_LOADED__ = true;

    const diGetBranch = () => window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
    const diEsc = (s) => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    const diEscJsAttr = (s) => diEsc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' '));
    const diToast = (msg, err = false) => {
        if (typeof window.showToast === 'function') window.showToast(msg, err);
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    };
    const diPrompt = (opts) => (typeof window.skmUiPrompt === 'function')
        ? window.skmUiPrompt(opts)
        : Promise.resolve(window.prompt(typeof opts === 'string' ? opts : (opts.message || ''), typeof opts === 'object' ? (opts.defaultValue || '') : ''));
    const diConfirm = (opts) => (typeof window.skmUiConfirm === 'function')
        ? window.skmUiConfirm(opts)
        : Promise.resolve(window.confirm(typeof opts === 'string' ? opts : (opts.message || '')));
    const diIsMgrOrAdmin = () => {
        const r = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
        return r === 'admin' || r === 'manager';
    };

    const DI_ENABLED_KEY = () => `ks2_${diGetBranch()}_dinein_open_bill_mode`;
    const DI_TICKET_LOG_KEY = () => `ks2_${diGetBranch()}_dinein_kitchen_tickets`;
    const DI_CFG_KEY = () => `ks2_${diGetBranch()}_dinein_restaurant_cfg_v2`;

    const DEFAULT_RESTAURANT_CFG = {
        enabled: false,
        stockMode: 'all_except_drinks', // 'all_except_drinks' | 'by_category' | 'tracked_all'
        unlimitedCategories: 'ម្ហូប, អាហារ, មីហឹរ, បាយ, ស៊ុប, សម្ល, ក្លែម, អាំង, ឆា, កាហ្វេ, តែ, Food, Meal, Noodle, Soup, Coffee, Tea, Seafood',
        trackedDrinkCategories: 'ភេសជ្ជៈ, ស្រាបៀរ, ទឹកសុទ្ធ, ទឹកក្រូច, ស្រា, Beer, Drink, Drinks, Beverage, Water, Can, Bottle, Retail',
        unlimitedItemIds: [],
        soldOutIds: [],
        quickKitchenTags: 'អត់ប៊ីចេង, ហឹរតិច, មិនហឹរ, ហឹរខ្លាំង, ធ្វើមុន, ខ្ចប់ទៅផ្ទះ, អត់ខ្ទឹម, អត់បន្លែ',
        quickExtrasList: '🧊 ទឹកកក ១ ធុង:1.00, 🧻 កន្សែងត្រជាក់:0.25, 🍚 បាយស ១ ចាន:0.50, 🥤 ទឹកសុទ្ធ:0.50',
        vipKeywords: 'VIP, KTV, បន្ទប់',
        vipHourlyRate: 5.00,
        vipRounding: '15min', // '15min' | 'hour_up' | 'exact'
        defaultServiceChargePct: 0,
        requirePwForDrinkReturn: false,
        showBtnPax: true,
        showBtnRush: true,
        showBtnExtras: true,
        showBtnMarket: true,
        showBtnSplit: true,
        showBtnLog: true,
        showBtnComp: true,
        showQuickTags: true
    };

    function diEnsureThemeStyles() {
        if (document.getElementById('skmDiThemeStyles')) return;
        const st = document.createElement('style');
        st.id = 'skmDiThemeStyles';
        st.textContent = `
            #skmDineInTablePanel {
                margin: 5px 8px 4px; border-radius: 12px; overflow: hidden;
                border: 1.5px solid rgba(16,185,129,0.45);
                background: #111c30; color: #f8fafc; font-size: 12px;
                flex: 0 0 auto !important; flex-shrink: 0 !important;
                min-height: 36px; max-height: 46vh; display: flex; flex-direction: column;
            }
            #skmDineInTablePanel .di-head {
                display:flex; justify-content:space-between; align-items:center; gap:5px;
                padding:6px 9px; min-height: 36px; flex-shrink: 0; cursor:pointer; user-select:none;
                background: rgba(16,185,129,0.2); border-bottom:1px solid rgba(148,163,184,0.2);
            }
            #skmDineInTablePanel .di-body-scroll {
                overflow-y: auto; flex: 1 1 auto; min-height: 0; max-height: calc(46vh - 38px);
                -webkit-overflow-scrolling: touch;
            }
            #skmDineInTablePanel .di-head.has-open { background: rgba(245,158,11,0.2); }
            #skmDineInTablePanel .di-head.collapsed { border-bottom: none; }
            #skmDineInTablePanel .di-title { font-size:13px; font-weight:900; color:#ffffff; }
            #skmDineInTablePanel .di-tools-row {
                display:flex; justify-content:space-between; align-items:center; gap:4px;
                padding:5px 9px; background:rgba(15,23,42,0.55);
                border-bottom:1px solid rgba(148,163,184,0.16); flex-wrap:wrap;
            }
            #skmDineInTablePanel .di-extras-row {
                padding:6px 9px; background:rgba(2,132,199,0.14);
                border-bottom:1px solid rgba(148,163,184,0.18);
                display:flex; flex-wrap:wrap; gap:5px; align-items:center;
            }
            #skmDineInTablePanel .di-sent-box { padding:6px 9px; max-height:120px; overflow-y:auto; }
            #skmDineInTablePanel .di-sent-item {
                display:flex; justify-content:space-between; align-items:center; gap:5px;
                padding:4px 0; border-bottom:1px dashed rgba(148,163,184,0.22);
            }
            #skmDineInTablePanel .di-sent-name { font-weight:800; color:#e2e8f0; }
            #skmDineInTablePanel .di-sent-price { font-weight:900; color:#fbbf24; }
            #skmDineInTablePanel .di-note-box {
                padding:6px 9px; background:rgba(56,189,248,0.08);
                border-top:1px solid rgba(148,163,184,0.15);
            }
            #skmDineInTablePanel .di-tag-btn {
                padding:2px 7px; border-radius:999px; font-size:10.5px; font-weight:800; cursor:pointer;
                border:1px solid rgba(148,163,184,0.35); background:rgba(15,23,42,0.55); color:#cbd5e1;
            }
            #skmDineInTablePanel .di-tag-btn.active {
                border-color:#f59e0b; background:rgba(245,158,11,0.28); color:#fde047;
            }
            #skmDineInTablePanel .di-extra-btn {
                padding:3px 7px; border-radius:8px; font-size:10.5px; font-weight:800; cursor:pointer;
                border:1px solid rgba(56,189,248,0.4); background:rgba(56,189,248,0.16); color:#e0f2fe;
            }
            #skmDineInTablePanel .di-toggle-btn {
                background:rgba(15,23,42,0.6); color:#f8fafc; border:1px solid rgba(148,163,184,0.45);
                border-radius:7px; padding:2px 7px; font-size:10.5px; font-weight:800; cursor:pointer;
            }
            #skmDineInSendBar {
                display:none; gap:5px; padding:6px 8px 4px; flex-wrap:nowrap; flex-shrink:0;
                border-top:1px solid var(--border); background:var(--bg-card); align-items:stretch;
                position: relative !important; z-index: 30 !important; pointer-events: auto !important;
            }
            #skmDineInSendBar button {
                position: relative !important; z-index: 31 !important; pointer-events: auto !important; cursor: pointer !important;
            }
            #skmDineInSendBar .di-act-send {
                background: linear-gradient(135deg, #0284c7, #0369a1) !important;
                color: #ffffff !important; border: none !important; box-shadow: 0 3px 10px rgba(2,132,199,0.28) !important;
            }
            #skmDineInSendBar .di-act-settle {
                background: linear-gradient(135deg, #10b981, #059669) !important;
                color: #ffffff !important; border: none !important; box-shadow: 0 3px 10px rgba(16,185,129,0.28) !important;
            }
            #skmDineInSendBar .di-act-prebill {
                background: rgba(148,163,184,0.14) !important;
                color: var(--text-main) !important; border: 1px solid var(--border) !important;
                box-shadow: none !important;
            }
            .pos-cart.skm-di-open-table-active .cart-summary-toggle {
                background: rgba(148,163,184,0.14) !important;
                color: var(--text-main) !important;
                border: 1px solid var(--border) !important;
                box-shadow: none !important;
                padding: 6px 10px !important;
                margin: 4px 8px 6px !important;
                width: calc(100% - 16px) !important;
                border-radius: 10px !important;
                font-size: 11.5px !important;
                font-weight: 800 !important;
                position: static !important;
            }
            @media (max-width: 768px) {
                .pos-cart.skm-di-open-table-active:not(.open) .cart-summary-toggle {
                    background: var(--primary) !important;
                    color: #fff !important;
                    border: none !important;
                    margin: 0 !important;
                    width: 100% !important;
                    border-radius: 0 !important;
                    padding: 11px 12px !important;
                    font-size: 13px !important;
                }
                .pos-cart.skm-di-open-table-active.open #cartSummaryBody {
                    display: none !important;
                }
                .pos-cart.skm-di-open-table-active.open #cartSummaryBody.di-mob-expanded {
                    display: block !important;
                    max-height: 36dvh !important;
                }
            }

            /* ☀️ CRISP LIGHT THEME OVERRIDES (100% legible on white POS!) */
            :root.light-theme #skmDineInTablePanel {
                background: #ffffff; color: #0f172a;
                border-color: rgba(16,185,129,0.55);
                box-shadow: 0 3px 12px rgba(15,23,42,0.08);
            }
            :root.light-theme #skmDineInTablePanel .di-head {
                background: #ecfdf5; border-bottom-color: #d1fae5;
            }
            :root.light-theme #skmDineInTablePanel .di-head.has-open {
                background: #fffbeb; border-bottom-color: #fde68a;
            }
            :root.light-theme #skmDineInTablePanel .di-title { color: #0f172a; }
            :root.light-theme #skmDineInTablePanel .di-tools-row {
                background: #f8fafc; border-bottom-color: #e2e8f0;
            }
            :root.light-theme #skmDineInTablePanel .di-extras-row {
                background: #f0f9ff; border-bottom-color: #bae6fd;
            }
            :root.light-theme #skmDineInTablePanel .di-sent-name { color: #0f172a; }
            :root.light-theme #skmDineInTablePanel .di-sent-price { color: #d97706; }
            :root.light-theme #skmDineInTablePanel .di-sent-item { border-bottom-color: #e2e8f0; }
            :root.light-theme #skmDineInTablePanel .di-note-box {
                background: #f8fafc; border-top-color: #e2e8f0;
            }
            :root.light-theme #skmDineInTablePanel .di-tag-btn {
                background: #ffffff; color: #334155; border-color: #cbd5e1;
            }
            :root.light-theme #skmDineInTablePanel .di-tag-btn.active {
                background: #fef3c7; color: #b45309; border-color: #f59e0b;
            }
            :root.light-theme #skmDineInTablePanel .di-extra-btn {
                background: #e0f2fe; color: #0369a1; border-color: #7dd3fc;
            }
            :root.light-theme #skmDineInTablePanel .di-toggle-btn {
                background: #ffffff; color: #0f172a; border-color: #cbd5e1;
            }
        `;
        document.head.appendChild(st);
    }

    function diLoadCfg() {
        try {
            const raw = localStorage.getItem(DI_CFG_KEY());
            const localObj = raw ? JSON.parse(raw) : {};
            const cloudObj = (window.sysSettings && window.sysSettings.restaurantProCfg && typeof window.sysSettings.restaurantProCfg === 'object')
                ? window.sysSettings.restaurantProCfg
                : null;
            const pf = (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
            const isPureSpicy = pf.spicyNoodlePro === true && pf.restaurantPro !== true;
            const baseDef = isPureSpicy
                ? Object.assign({}, DEFAULT_RESTAURANT_CFG, {
                    showBtnMarket: false,
                    vipHourlyRate: 0,
                    quickKitchenTags: 'អត់ផ្សិត, អត់បន្លែ, អត់ស្ពៃ, អត់គីមឈី, ទឹកស៊ុបដាច់, ខ្ចប់ទៅផ្ទះ, ធ្វើមុន, អត់ប៊ីចេង',
                    quickExtrasList: '🥚 ពងទា:0.50:ម្ហូប, 🍜 មីថែម:0.75:ម្ហូប, 🧊 ទឹកកក ១ ធុង:1.00:ភេសជ្ជៈ, 🥤 ទឹកសុទ្ធ:0.50:ភេសជ្ជៈ'
                })
                : DEFAULT_RESTAURANT_CFG;
            const merged = (cloudObj && Number(cloudObj._updatedAt || 0) >= Number(localObj._updatedAt || 0))
                ? Object.assign({}, baseDef, localObj, cloudObj)
                : Object.assign({}, baseDef, localObj);
            if (isPureSpicy) {
                merged.showBtnMarket = false;
                merged.vipHourlyRate = 0;
            }
            return merged;
        } catch (e) {
            return Object.assign({}, DEFAULT_RESTAURANT_CFG);
        }
    }

    function diSaveCfg(nextCfg, syncCloud = true) {
        const stamped = Object.assign({}, nextCfg, { _updatedAt: Date.now() });
        try { localStorage.setItem(DI_CFG_KEY(), JSON.stringify(stamped)); } catch (e) {}
        if (syncCloud) {
            try {
                if (!window.sysSettings) window.sysSettings = {};
                window.sysSettings.restaurantProCfg = stamped;
                if (typeof window.getBranchKey === 'function') {
                    localStorage.setItem(window.getBranchKey('sys_settings'), JSON.stringify(window.sysSettings));
                }
                if (typeof window.saveData === 'function') {
                    window.saveData(window.userAccounts);
                }
            } catch (e) {}
        }
    }

    // Native POS Activity Log helper (matches main.js window.logAction + ks2_${br}_hist_pro!)
    window.skmLogRestaurantAction = function(type, itemName, qty, note) {
        try {
            const q = Number(qty || 1);
            if (typeof window.logAction === 'function') {
                window.logAction(String(type), String(itemName || '-'), q, String(note || ''), window.activeUser);
                if (typeof window.renderHistory === 'function') window.renderHistory();
                return;
            }
            const br = diGetBranch();
            const hKey = `ks2_${br}_hist_pro`;
            if (!Array.isArray(window.historyLog)) {
                try { window.historyLog = JSON.parse(localStorage.getItem(hKey) || '[]'); } catch (e) { window.historyLog = []; }
            }
            const actor = window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'POS';
            window.historyLog.unshift({
                id: Date.now(),
                date: new Date().toLocaleString('km-KH'),
                type: String(type),
                itemName: String(itemName || '-'),
                qty: q,
                note: `${note ? note + ' ' : ''}(${actor})`
            });
            if (window.historyLog.length > 500) window.historyLog.pop();
            localStorage.setItem(hKey, JSON.stringify(window.historyLog));
            if (typeof window.renderHistory === 'function') window.renderHistory();
        } catch (e) {}
    };

    // Cash Drawer Kick Helper (for Cash Settlement)
    async function diKickCashDrawer() {
        try {
            const sys = window.sysSettings || {};
            if (sys.toggleOpenCashDrawer === false) return;
            const depts = Array.isArray(sys.deptPrinters) ? sys.deptPrinters : [];
            const cashierP = depts.find(p => p && p.ip && p.ip !== 'default' && /cashier|គិតលុយ|main|receipt/i.test(String(p.name || '')));
            const ip = (cashierP && cashierP.ip) || String(sys.cashierPrinterIp || '').trim();
            const port = (cashierP && parseInt(cashierP.port)) || parseInt(sys.cashierPrinterPort) || 9100;
            if (!ip) return;
            const job = [{ targetName: 'Cashier Drawer', ip, port, text: '', cutPaper: false, openDrawer: true }];
            if (window.SKMDesktopBridge && typeof window.SKMDesktopBridge.printRawIp === 'function') {
                await window.SKMDesktopBridge.printRawIp(job);
            } else {
                const bridgeUrl = String(sys.printBridgeUrl || 'http://127.0.0.1:9191').trim().replace(/\/+$/, '');
                fetch(`${bridgeUrl}/print-batch`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ jobs: job })
                }).catch(() => {});
            }
        } catch (e) {}
    }

    function diParseCsvLower(str) {
        return String(str || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    }

    function diParseExtrasList(str) {
        return String(str || '').split(',').map(part => {
            const t = part.trim();
            if (!t) return null;
            const segs = t.split(':').map(s => s.trim());
            if (segs.length >= 3) {
                const cat = segs.pop() || 'គ្រឿងបន្ថែម';
                const price = Math.max(0, parseFloat(segs.pop().replace(/[^0-9.]/g, '')) || 0);
                const name = segs.join(':').trim();
                return name ? { name, price, category: cat } : null;
            }
            if (segs.length === 2) {
                const price = Math.max(0, parseFloat(segs[1].replace(/[^0-9.]/g, '')) || 0);
                const name = segs[0].trim();
                return name ? { name, price, category: 'គ្រឿងបន្ថែម' } : null;
            }
            return { name: t, price: 0, category: 'គ្រឿងបន្ថែម' };
        }).filter(Boolean);
    }

    function diSerializeExtrasList(arr) {
        return (arr || []).filter(x => x && x.name).map(x => {
            const cleanName = String(x.name).replace(/[,:]/g, ' ').trim();
            const p = Math.max(0, Number(x.price || 0)).toFixed(2);
            const cat = String(x.category || 'គ្រឿងបន្ថែម').replace(/[,:]/g, ' ').trim() || 'គ្រឿងបន្ថែម';
            return `${cleanName}:${p}:${cat}`;
        }).join(', ');
    }

    // -------------------------------------------------------------------------
    // 1. HYBRID STOCK CHECKER (Food Unlimited vs Tracked Drinks) & SOLD OUT (86)
    // -------------------------------------------------------------------------
    window.isRestaurantUnlimitedItem = function(item) {
        if (!window.isDineInOpenBillEnabled()) return false;
        if (!item) return false;
        if (item._isMarketPrice || item._isQuickExtra || item._isVipRoomFee) return true;
        const cfg = diLoadCfg();
        if (cfg.stockMode === 'tracked_all') return false;

        const idStr = String(item.id || '');
        if (Array.isArray(cfg.unlimitedItemIds) && cfg.unlimitedItemIds.includes(idStr)) return true;

        const cat = String(item.category || '').trim().toLowerCase();
        const nm = String(item.baseName || item.name || '').trim().toLowerCase();

        if (cfg.stockMode === 'all_except_drinks') {
            const trackedList = diParseCsvLower(cfg.trackedDrinkCategories);
            const isTrackedDrink = trackedList.some(k => (cat && cat.includes(k)) || (nm && nm.includes(k)));
            return !isTrackedDrink;
        }
        // 'by_category'
        const unlList = diParseCsvLower(cfg.unlimitedCategories);
        return unlList.some(k => (cat && cat.includes(k)) || (nm && nm.includes(k)));
    };

    window.isItemSoldOutToday = function(prodId) {
        if (!prodId) return false;
        const cfg = diLoadCfg();
        return Array.isArray(cfg.soldOutIds) && cfg.soldOutIds.includes(String(prodId));
    };

    // STRICT DEFAULT OFF PER BRANCH!
    // Must have Admin Settings -> Tab 9 `floorPlan: true` AND explicitly enabled (`enabled: true`) for THIS branch!
    window.isDineInOpenBillEnabled = function() {
        try {
            const pf = (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
            // Single Source of Truth: MUST be explicitly turned ON in Admin Settings -> Tab 9 (pf.restaurantPro OR pf.spicyNoodlePro)
            if (pf.restaurantPro !== true && pf.spicyNoodlePro !== true) return false;
            const cfg = diLoadCfg();
            // Active when restaurantPro is ON unless Admin/Manager explicitly paused it via Floor Plan header toggle
            if (cfg.enabled === false) return false;
            return true;
        } catch (e) { return false; }
    };

    window.toggleDineInOpenBillMode = function() {
        if (!diIsMgrOrAdmin()) return diToast('⛔ មានតែ Admin ឬ Manager ប៉ុណ្ណោះអាចបិទ/បើកម៉ូដអាហារដ្ឋានបាន!', true);
        const pf = (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
        if (pf.restaurantPro !== true && pf.spicyNoodlePro !== true) return diToast('⛔ សូមបើកមុខងារ «អាហារដ្ឋាន Pro» ឬ «ហាងមីហឹរ Pro» ក្នុង Admin Settings (Tab 9 -> 9.3) ជាមុនសិន!', true);
        const next = !window.isDineInOpenBillEnabled();
        try { localStorage.setItem(DI_ENABLED_KEY(), String(next)); } catch (e) {}
        const curCfg = diLoadCfg();
        curCfg.enabled = next;
        diSaveCfg(curCfg, true);
        if (!next) window.diActiveTableName = '';
        window.renderDineInCartPanel();
        diDecoratePosProductCards();
        if (typeof window.renderFloorPlanUI === 'function') window.renderFloorPlanUI();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
        diToast(next ? '🍽️ បានបើកម៉ូដអាហារដ្ឋាន (Open Table Bill + Hybrid Stock) សម្រាប់សាខានេះ!' : '⭕ បានបិទម៉ូដអាហារដ្ឋាន (ត្រឡប់ទៅម៉ូដលក់រាយធម្មតា)');
    };

    // Active state
    window.diActiveTableName = '';
    window.diActiveRoundTags = [];
    window.diDraftRoundNote = '';
    window.diShowExtrasStrip = false;
    window.diShowMoreTools = false;
    window.diTablePanelCollapsed = false;
    window._diUserPinnedPanel = false;
    window._diPendingPaxByTable = {};

    window.toggleDiTablePanelCollapse = function() {
        window.diTablePanelCollapsed = !window.diTablePanelCollapsed;
        window._diUserPinnedPanel = !window.diTablePanelCollapsed;
        // Auto-accordion: when expanding full table panel on desktop, collapse bottom summary bar so both stay crisp!
        if (!window.diTablePanelCollapsed && window.innerWidth > 768) {
            const sumBody = document.getElementById('cartSummaryBody');
            if (sumBody) {
                sumBody.classList.add('collapsed');
                sumBody.style.display = 'none';
            }
        }
        window.renderDineInCartPanel();
    };

    function diGetOrderModeMeta(modeOverride) {
        const m = String(modeOverride || window.currentPosOrderMode || 'dinein').toLowerCase();
        if (m === 'takeaway') return { code: 'takeaway', shortTag: '🛍️ ខ្ចប់', fullBadge: '🛍️ ទិញខ្ចប់ (TAKEAWAY)' };
        if (m === 'delivery') return { code: 'delivery', shortTag: '🛵 ដឹកជញ្ជូន', fullBadge: '🛵 ដឹកជញ្ជូន (DELIVERY)' };
        return { code: 'dinein', shortTag: '🍽️ ញ៉ាំនៅហាង', fullBadge: '🍽️ ញ៉ាំនៅហាង (DINE-IN)' };
    }

    function diBuildTableInvoiceNote(inv, tbName) {
        const items = (inv && Array.isArray(inv.items)) ? inv.items : [];
        let hasDineIn = false, hasTakeaway = false, hasDelivery = false;
        items.forEach(it => {
            if (!it || it._isVipRoomFee) return;
            const m = String(it.orderMode || (it.isTakeaway ? 'takeaway' : 'dinein')).toLowerCase();
            if (m === 'takeaway') hasTakeaway = true;
            else if (m === 'delivery') hasDelivery = true;
            else hasDineIn = true;
        });
        let modePart = '[🍽️ ញ៉ាំនៅហាង]';
        if (hasTakeaway && !hasDineIn && !hasDelivery) modePart = '[🛍️ ទិញខ្ចប់]';
        else if (hasDelivery && !hasDineIn && !hasTakeaway) modePart = '[🛵 ដឹកជញ្ជូន]';
        else if (hasDineIn && hasTakeaway) modePart = '[🍽️ ញ៉ាំនៅហាង + 🛍️ មានខ្ចប់]';
        else if (hasDineIn && hasDelivery) modePart = '[🍽️ ញ៉ាំនៅហាង + 🛵 ដឹកជញ្ជូន]';
        else if (hasTakeaway && hasDelivery) modePart = '[🛍️ ទិញខ្ចប់ + 🛵 ដឹកជញ្ជូន]';

        const pax = (inv && inv.guestCount) || window._diPendingPaxByTable[tbName] || '';
        return `${modePart} [${tbName}]${pax ? ` (${pax}នាក់)` : ''}`;
    }

    function diPrintViaHiddenIframe(htmlBody, paperMm, titleTxt, opts = {}) {
        // 1. If Web Bluetooth ESC/POS is enabled & connected, send directly to BT printer
        if (window.SKMWebBtPrinter && window.SKMWebBtPrinter.isEnabled() && window.SKMWebBtPrinter.isConnected()) {
            window.SKMWebBtPrinter.printHtml(htmlBody, {
                title: titleTxt || 'SKM Print',
                isPaid: Boolean(opts.isPaid),
                plainText: opts.plainText || ''
            });
            return;
        }
        const mm = Math.max(50, parseFloat(paperMm) || 80);
        const oldFr = document.getElementById('skmDiHiddenPrintFrame');
        if (oldFr) oldFr.remove();

        const iframe = document.createElement('iframe');
        iframe.id = 'skmDiHiddenPrintFrame';
        iframe.style.cssText = 'position:fixed; left:-9999px; top:0; width:1px; height:1px; border:0; opacity:0; pointer-events:none;';
        document.body.appendChild(iframe);

        const doc = iframe.contentWindow.document;
        doc.open();
        doc.write(`<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title>${diEsc(titleTxt || 'SKM Print')}</title>
            <link href="https://fonts.googleapis.com/css2?family=Battambang:wght@400;700&family=Kantumruy+Pro:wght@400;700;800&display=swap" rel="stylesheet">
            <style>
                @page { size: ${mm}mm auto; margin: 0; }
                html, body { width: 100%; margin: 0; padding: 0; background: #fff; color: #000; font-family: 'Battambang', 'Kantumruy Pro', sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                .skm-di-print-wrap { width: 100%; max-width: ${mm}mm; margin: 0 auto; padding: 2.5mm 2.5mm 4mm; box-sizing: border-box; }
                .skm-page-break { page-break-after: always; break-after: page; height: 1px; margin: 8px 0; border-top: 1px dashed #000; }
                img { max-width: 100%; }
            </style></head><body><div class="skm-di-print-wrap">${htmlBody}</div></body></html>`);
        doc.close();

        let fired = false;
        const doPrint = () => {
            if (fired) return;
            fired = true;
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } catch (e) {
                try { window.print(); } catch (_) {}
            }
        };

        const imgs = Array.from(doc.querySelectorAll('img'));
        const imgPromises = imgs.map(im => new Promise(res => {
            if (im.complete) return res();
            im.onload = res;
            im.onerror = res;
        }));
        const fontsReady = (doc.fonts && doc.fonts.ready) ? doc.fonts.ready.catch(() => {}) : Promise.resolve();
        Promise.all([...imgPromises, fontsReady]).then(() => setTimeout(doPrint, 80));
        setTimeout(doPrint, 650);
    }
    window._diDraftCartsByTable = {};
    window._diDraftMetaByTable = {};

    function diSaveDraftForTable(tbName) {
        const k = String(tbName || '').trim();
        if (!k) return;
        const noteEl = document.getElementById('diRoundCustomNoteInp');
        const noteVal = noteEl ? noteEl.value : (window.diDraftRoundNote || '');
        window._diDraftCartsByTable[k] = Array.isArray(window.cart) ? window.cart.map(c => Object.assign({}, c)) : [];
        window._diDraftMetaByTable[k] = {
            tags: Array.isArray(window.diActiveRoundTags) ? [...window.diActiveRoundTags] : [],
            note: noteVal
        };
    }

    function diRestoreDraftForTable(tbName) {
        const k = String(tbName || '').trim();
        const savedCart = k && Array.isArray(window._diDraftCartsByTable[k]) ? window._diDraftCartsByTable[k] : [];
        const savedMeta = (k && window._diDraftMetaByTable[k]) ? window._diDraftMetaByTable[k] : { tags: [], note: '' };
        window.cart = savedCart.map(c => Object.assign({}, c));
        window.diActiveRoundTags = Array.isArray(savedMeta.tags) ? [...savedMeta.tags] : [];
        window.diDraftRoundNote = String(savedMeta.note || '');
    }

    function diClearSavedDraftForTable(tbName) {
        const k = String(tbName || '').trim();
        if (!k) return;
        delete window._diDraftCartsByTable[k];
        delete window._diDraftMetaByTable[k];
    }
    const diRecentPrintSigs = {};

    // Lightweight Multi-Device Sync: pulls ONLY status != 'paid' orders (Waiter phone <-> Cashier PC)
    window.syncOpenTablesFromCloud = async function(silent = false) {
        if (!window.supabaseClient || !navigator.onLine) {
            if (!silent) diToast('⚠️ គ្មានអ៊ីនធឺណិត មិនអាចទាញស្ថានភាពតុពី Cloud បានទេ!', true);
            return;
        }
        const br = diGetBranch();
        try {
            if (!silent) diToast('🔄 កំពុងទាញស្ថានភាពតុថ្មីពី Cloud...');
            const { data, error } = await window.supabaseClient
                .from('pos_orders')
                .select('id,customer_name,customer_phone,total_amount,paid_amount,status,seller,order_data,note,timestamp')
                .eq('branch_id', br)
                .neq('status', 'paid')
                .limit(120);
            if (error) throw error;

            if (!Array.isArray(window.invoices)) window.invoices = [];
            const cloudOpenIds = new Set();

            (data || []).forEach(row => {
                if (!row || !row.id) return;
                const st = String(row.status || 'unpaid').toLowerCase();
                if (st === 'cancelled' || st === 'void' || st === 'refunded') return;
                cloudOpenIds.add(String(row.id));
                const paxMatch = String(row.note || '').match(/\((\d+)នាក់\)/);
                const mapped = {
                    id: String(row.id),
                    date: new Date(row.timestamp || Date.now()).toLocaleString('km-KH'),
                    timestamp: Number(row.timestamp || Date.now()),
                    customerName: row.customer_name || 'តុអាហារ',
                    customer: row.customer_name || 'តុអាហារ',
                    customerPhone: row.customer_phone || '',
                    totalAmount: Number(row.total_amount || 0),
                    total: Number(row.total_amount || 0),
                    paidUsd: Number(row.paid_amount || 0),
                    status: row.status || 'unpaid',
                    seller: row.seller || 'POS',
                    items: Array.isArray(row.order_data) ? row.order_data : [],
                    note: row.note || '',
                    guestCount: paxMatch ? parseInt(paxMatch[1]) : undefined,
                    isOpenTableBill: true
                };
                const idx = window.invoices.findIndex(i => i && String(i.id) === String(row.id));
                if (idx >= 0) {
                    const prev = window.invoices[idx];
                    if (!mapped.guestCount && prev.guestCount) mapped.guestCount = prev.guestCount;
                    window.invoices[idx] = Object.assign({}, prev, mapped);
                } else {
                    window.invoices.unshift(mapped);
                }
            });

            // Reconcile any local TBL- open bills settled/merged on another device
            const localMissingIds = window.invoices
                .filter(i => i && String(i.status || 'unpaid').toLowerCase() !== 'paid' && String(i.id || '').startsWith('TBL-') && !cloudOpenIds.has(String(i.id)) && (Date.now() - (i.timestamp || 0) > 6000))
                .map(i => String(i.id));

            if (localMissingIds.length > 0) {
                const { data: paidCheck } = await window.supabaseClient
                    .from('pos_orders')
                    .select('id,status,total_amount,paid_amount')
                    .eq('branch_id', br)
                    .in('id', localMissingIds);
                const statusById = {};
                (paidCheck || []).forEach(r => { statusById[String(r.id)] = r; });
                window.invoices = window.invoices.filter(i => {
                    const idStr = String(i?.id || '');
                    if (!localMissingIds.includes(idStr)) return true;
                    const cloudRow = statusById[idStr];
                    if (!cloudRow) return false;
                    if (String(cloudRow.status || '').toLowerCase() === 'paid') {
                        i.status = 'paid';
                        i.totalAmount = Number(cloudRow.total_amount || i.totalAmount || 0);
                        i.paidUsd = Number(cloudRow.paid_amount || i.totalAmount || 0);
                    }
                    return true;
                });
            }

            const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('invoices_pro') : `ks2_${br}_invoices_pro`;
            localStorage.setItem(invKey, JSON.stringify(window.invoices));
            if (typeof window.renderFloorPlanUI === 'function') window.renderFloorPlanUI();
            if (typeof window.renderDineInCartPanel === 'function') window.renderDineInCartPanel();
            if (typeof window.renderUnpaid === 'function') window.renderUnpaid();
            if (!silent) diToast(`✅ អាប់ដេតតុរួចរាល់! មានតុកំពុងបើក ${(data || []).length} វិក្កយបត្រ។`);
        } catch (err) {
            if (!silent) diToast('⚠️ មិនអាចទាញស្ថានភាពតុបានទេ!', true);
        }
    };

    // 👥 Guest Count (Pax) per table
    window.setActiveTableGuestCount = async function() {
        const tbName = window.diActiveTableName || '';
        if (!tbName) return;
        const openInv = diGetPrimaryOpenInvoice(tbName);
        const curPax = (openInv && openInv.guestCount) || window._diPendingPaxByTable[tbName] || 2;
        const val = await diPrompt({ title: "👥 កំណត់ចំនួនភ្ញៀវ (Pax)", message: `ចំនួនភ្ញៀវនៅ "${tbName}" (នាក់)៖`, defaultValue: String(curPax), inputType: "number" });
        if (val === null) return;
        const num = Math.max(1, Math.min(99, parseInt(val) || 1));
        window._diPendingPaxByTable[tbName] = num;
        if (openInv) {
            openInv.guestCount = num;
            openInv.note = String(openInv.note || '').replace(/\(\d+នាក់\)/g, '').trim() + ` (${num}នាក់)`;
            await diPersistInvoices(openInv);
        }
        window.renderDineInCartPanel();
        if (typeof window.renderFloorPlanUI === 'function') window.renderFloorPlanUI();
        diToast(`👥 បានកំណត់ភ្ញៀវ ${num} នាក់ សម្រាប់ "${tbName}"!`);
    };

    // 🔔 Rush / Follow-Up Kitchen Alert (No price charge, No stock deduction)
    window.sendRushKitchenAlert = async function() {
        const tbName = window.diActiveTableName || '';
        if (!tbName) return;
        const openInv = diGetPrimaryOpenInvoice(tbName);
        if (!openInv || !Array.isArray(openInv.items) || openInv.items.length === 0) {
            return diToast('⚠️ តុនេះមិនទាន់មានមុខម្ហូបដែលបានបញ្ជូនទេ!', true);
        }
        const reason = await diPrompt({ title: "🔔 រំលឹកផ្ទះបាយ (Rush Order)", message: `ផ្ញើសាររំលឹកផ្ទះបាយសម្រាប់ "${tbName}"៖`, defaultValue: "ភ្ញៀវរង់ចាំយូរ — សូមជួយធ្វើមុន!" });
        if (reason === null) return;
        const rushItems = openInv.items.filter(x => !x._isVipRoomFee).slice(-5);
        await diDispatchDepartmentTickets('rush', `🔔 RUSH • ${tbName}`, rushItems.length ? rushItems : [{ name: `រំលឹកតុ ${tbName}`, cartQty: 1 }], {
            noteText: reason.trim() || 'សូមជួយធ្វើមុន!'
        });
        window.skmLogRestaurantAction('🔔 រំលឹកផ្ទះបាយ', tbName, 1, reason.trim() || 'Rush Order');
        diToast(`🔔 បានផ្ញើសំបុត្ររំលឹកផ្ទះបាយសម្រាប់ "${tbName}" រួចរាល់!`);
    };

    // 🆓 Free / Comp Item ($0) with Password Gate & Activity Log
    window.compLastDraftCartItem = async function() {
        const cart = Array.isArray(window.cart) ? window.cart : [];
        if (cart.length === 0) return diToast('⚠️ សូមចុចរើសមុខម្ហូប ឬភេសជ្ជៈចូលកន្ត្រកសិន ទើបអាចដាក់ «ថែមហ្វ្រី $0» បាន!', true);
        const item = cart[cart.length - 1];
        const cleanBase = String(item.baseName || item.name || '')
            .replace(/^(?:🆓\s*)+/, '')
            .replace(/\s*\[FREE:[^\]]*\]/g, '')
            .trim() || 'Item';

        // If already marked FREE, let user cancel free status or change reason cleanly (no duplicate tags!)
        if (item._isCompFree === true) {
            if (await diConfirm({ title: '↩️ ដកស្លាកថែមហ្វ្រី $0', message: `មុខទំនិញ "${cleanBase}" ត្រូវបានដាក់ជា 🆓 ហ្វ្រី $0 រួចហើយ!\nតើចង់ដូរមកគិតតម្លៃដើមវិញទេ?`, okText: '↩️ គិតតម្លៃដើមវិញ' })) {
                item._isCompFree = false;
                delete item.phOverridePrice;
                if (item._origPrice != null) item.price = item._origPrice;
                if (item._origRiel != null) item.riel = item._origRiel;
                item.name = cleanBase;
                item.baseName = cleanBase;
                if (typeof window.renderCart === 'function') window.renderCart();
                diToast(`↩️ បានដូរ "${cleanBase}" មកគិតតម្លៃដើមវិញ!`);
            }
            return;
        }

        const applyComp = async () => {
            const reason = await diPrompt({ title: '🆓 ថែមហ្វ្រី $0 (Comp)', message: `មូលហេតុថែមហ្វ្រី "${cleanBase}" ($0.00)៖`, defaultValue: 'ថែមជូនភ្ញៀវ VIP' });
            if (reason === null) return;
            item.baseName = cleanBase;
            item._origPrice = item.price;
            item._origRiel = item.riel;
            item.price = 0;
            item.riel = 0;
            item.phOverridePrice = 0;
            item.modifierExtra = 0;
            item._isCompFree = true;
            item.name = `🆓 ${cleanBase} [FREE: ${reason.trim() || 'Comp'}]`;
            if (typeof window.renderCart === 'function') window.renderCart();
            window.skmLogRestaurantAction('🆓 ថែមហ្វ្រី ($0)', cleanBase, item.cartQty || 1, `${window.diActiveTableName || 'POS'} • ${reason.trim()}`);
            diToast(`🆓 បានដាក់ "${cleanBase}" ជាថែមហ្វ្រី ($0.00)!`);
        };
        if (typeof window.promptPasswordThenRun === 'function') {
            window.promptPasswordThenRun('🔐 បញ្ជាក់លេខកូដដើម្បីថែមហ្វ្រី ($0)', `ដាក់ "${item.baseName || item.name}" ជាថែមហ្វ្រី $0.00៖`, applyComp);
        } else {
            applyComp();
        }
    };


    function diGenOrderId(prefix, nowTs) {
        const brTag = String(diGetBranch() || 'BR').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'BR';
        const rnd = Math.random().toString(36).slice(2, 5).toUpperCase();
        return `${prefix}-${brTag}-${nowTs || Date.now()}-${rnd}`;
    }

    function diLoadTicketLog() {
        try { return JSON.parse(localStorage.getItem(DI_TICKET_LOG_KEY()) || '[]'); } catch (e) { return []; }
    }
    function diSaveTicketLog(entry) {
        try {
            const arr = diLoadTicketLog();
            arr.unshift(entry);
            localStorage.setItem(DI_TICKET_LOG_KEY(), JSON.stringify(arr.slice(0, 60)));
        } catch (e) {}
    }

    function diFindOpenInvoicesForTable(tbName) {
        const target = String(tbName || '').trim().toLowerCase();
        if (!target) return [];
        return (window.invoices || []).filter(inv => {
            if (!inv) return false;
            const st = String(inv.status || 'unpaid').toLowerCase();
            if (st === 'paid' || st === 'cancelled' || st === 'void' || st === 'refunded') return false;
            const cust = String(inv.customerName || inv.customer || '').trim().toLowerCase();
            const note = String(inv.note || '').toLowerCase();
            return cust === target || note.includes(`[${target}]`);
        });
    }

    function diGetPrimaryOpenInvoice(tbName) {
        const list = diFindOpenInvoicesForTable(tbName);
        return list.length > 0 ? list[0] : null;
    }

    function diCalcItemLineTotal(it) {
        if (!it) return 0;
        if (it._isCompFree === true || it.isFoc === true) return 0;
        const nmStr = String(it.name || '');
        if (nmStr.startsWith('🆓') && nmStr.includes('[FREE:')) return 0;
        const q = Math.max(0, Number(it.cartQty ?? it.qty ?? 1) || 0);
        const unitP = (Number(it.price || 0) || 0) + (Number(it.modifierExtra || 0) || 0);
        let line = q * unitP;
        const dv = Number(it.itemDiscVal || 0) || 0;
        if (dv > 0) {
            if (it.itemDiscType === '$') line = Math.max(0, line - dv);
            else line = Math.max(0, line * (1 - Math.min(100, dv) / 100));
        }
        return Number(line.toFixed(2));
    }

    function diRecalcInvoiceTotal(inv) {
        const items = Array.isArray(inv.items) ? inv.items : [];
        const subtotal = items.reduce((s, it) => s + diCalcItemLineTotal(it), 0);
        inv.subtotal = Number(subtotal.toFixed(2));
        inv.totalAmount = Number(subtotal.toFixed(2));
        inv.total = inv.totalAmount;
        return inv.totalAmount;
    }

    // -------------------------------------------------------------------------
    // VIP / KTV ROOM HOURLY TIMER CALCULATION
    // -------------------------------------------------------------------------
    function diIsVipTable(tbName) {
        const cfg = diLoadCfg();
        const kws = diParseCsvLower(cfg.vipKeywords);
        const nm = String(tbName || '').toLowerCase();
        if (kws.some(k => nm.includes(k))) return true;
        // Also check floorPlanData zone
        const tables = window.sysSettings?.floorPlanData?.tables || [];
        const found = tables.find(t => t && String(t.name || '').toLowerCase() === nm);
        if (found && kws.some(k => String(found.zone || '').toLowerCase().includes(k))) return true;
        return false;
    }

    function diCalcVipTimerInfo(openInv, tbName) {
        if (!openInv || !diIsVipTable(tbName)) return null;
        const cfg = diLoadCfg();
        const rate = Math.max(0, Number(cfg.vipHourlyRate || 0));
        if (rate <= 0) return null;
        const startMs = Number(openInv.timestamp || Date.now());
        const elapsedMin = Math.max(1, Math.floor((Date.now() - startMs) / 60000));
        const hrs = Math.floor(elapsedMin / 60);
        const mins = elapsedMin % 60;
        let billableHours = elapsedMin / 60;
        if (cfg.vipRounding === 'hour_up') billableHours = Math.max(1, Math.ceil(elapsedMin / 60));
        else if (cfg.vipRounding === '15min') billableHours = Math.max(0.25, Math.ceil(elapsedMin / 15) * 0.25);
        const feeUsd = Number((billableHours * rate).toFixed(2));
        return { elapsedMin, label: `${hrs > 0 ? hrs + 'ម៉ ' : ''}${mins}នាទី`, billableHours, rate, feeUsd };
    }

    // -------------------------------------------------------------------------
    // STOCK SYNC (HYBRID: Skips Unlimited Food Items! Updates ONLY Tracked Stock)
    // -------------------------------------------------------------------------
    async function diAdjustInventoryStock(itemsList, deltaSign) {
        const invArr = Array.isArray(window.inventory) ? window.inventory : [];
        const changedIds = new Set();

        const applyOne = (prodId, prodName, qtyDelta, itemRef) => {
            if (!qtyDelta) return;
            let p = invArr.find(x => x && String(x.id) === String(prodId));
            if (!p && prodName) {
                const nm = String(prodName).trim().toLowerCase();
                p = invArr.find(x => x && String(x.name || '').trim().toLowerCase() === nm);
            }
            // Hybrid Stock Rule: Skip stock deduction/restoration for Unlimited Food items!
            if (window.isRestaurantUnlimitedItem(p || itemRef)) return;
            if (!p) return;
            const cur = parseInt(p.qty) || 0;
            p.qty = Math.max(0, cur + qtyDelta);
            changedIds.add(String(p.id));
        };

        (itemsList || []).forEach(it => {
            if (!it) return;
            const q = Math.max(1, parseInt(it.cartQty ?? it.qty ?? 1) || 1);
            if (it.isCombo && Array.isArray(it.comboItems) && it.comboItems.length > 0) {
                it.comboItems.forEach(comp => {
                    const cq = (parseInt(comp.qty) || 1) * q;
                    applyOne(comp.id, comp.name, deltaSign * cq, comp);
                });
            } else {
                applyOne(it.id, it.baseName || it.name, deltaSign * q, it);
            }
        });

        if (changedIds.size === 0) return;
        const br = diGetBranch();
        const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${br}_inv_pro`;
        try { localStorage.setItem(invKey, JSON.stringify(invArr)); } catch (e) {}
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();

        if (window.supabaseClient && navigator.onLine) {
            const nowIso = new Date().toISOString();
            const tasks = Array.from(changedIds).map(pid => {
                const p = invArr.find(x => x && String(x.id) === pid);
                if (!p) return Promise.resolve();
                return Promise.resolve(
                    window.supabaseClient.from('pos_products')
                        .update({ qty: p.qty, updated_at: nowIso })
                        .eq('id', pid).eq('branch_id', br)
                ).catch(() => {});
            });
            Promise.all(tasks).catch(() => {});
        }
    }

    async function diPersistInvoices(targetInv, deletedInvId = null) {
        const br = diGetBranch();
        const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('invoices_pro') : `ks2_${br}_invoices_pro`;
        try { localStorage.setItem(invKey, JSON.stringify(window.invoices || [])); } catch (e) {}

        if (typeof window.renderUnpaid === 'function') window.renderUnpaid();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
        if (typeof window.refreshFloorPlanStatus === 'function') window.refreshFloorPlanStatus();

        if (window.supabaseClient && navigator.onLine) {
            try {
                if (deletedInvId) {
                    await window.supabaseClient.from('pos_orders')
                        .delete().eq('id', String(deletedInvId)).eq('branch_id', br);
                } else if (targetInv) {
                    const cleanItems = (Array.isArray(targetInv.items) ? targetInv.items : []).map(it => {
                        if (!it || typeof it !== 'object') return it;
                        const { image: _strip, ...rest } = it;
                        return rest;
                    });
                    const tot = Number(targetInv.totalAmount ?? targetInv.total ?? 0);
                    const paid = targetInv.paidUsd != null ? Number(targetInv.paidUsd) : (targetInv.status === 'paid' ? tot : 0);
                    await window.supabaseClient.from('pos_orders').upsert({
                        id: String(targetInv.id),
                        branch_id: br,
                        customer_name: String(targetInv.customerName || targetInv.customer || 'តុអាហារ'),
                        customer_phone: String(targetInv.customerPhone || ''),
                        total_amount: tot,
                        paid_amount: paid,
                        status: String(targetInv.status || 'unpaid'),
                        seller: String(targetInv.seller || (window.activeUser?.fullName || window.activeUser?.username || 'POS')),
                        order_data: cleanItems,
                        note: String(targetInv.note || ''),
                        timestamp: typeof targetInv.timestamp === 'number' ? targetInv.timestamp : Date.now()
                    }, { onConflict: 'id' });
                }
            } catch (e) {
                console.warn('[SKM DineIn Cloud Sync]', e);
            }
        }
        if (typeof window.touchCloudSync === 'function') {
            try { window.touchCloudSync(); } catch (_) {}
        }
    }

    // -------------------------------------------------------------------------
    // MULTI-DEPARTMENT ROUTING & KITCHEN PRINTING (With 5-Sec Dedup Guard)
    // -------------------------------------------------------------------------
    function diGroupItemsByDepartment(itemsList) {
        const sys = window.sysSettings || {};
        const depts = Array.isArray(sys.deptPrinters) ? sys.deptPrinters.filter(p => p && p.name) : [];
        const routing = sys.categoryRouting || {};

        const groups = {};
        const fallbackPrinters = depts.filter(p => {
            const nm = String(p.name || '').toLowerCase();
            return nm.includes('kitchen') || nm.includes('ផ្ទះបាយ') || nm.includes('bar') || nm.includes('បារ') || p.type === 'network';
        });
        const defaultTarget = fallbackPrinters[0] || depts[0] || { id: 'kitchen_default', name: 'ផ្ទះបាយ (Kitchen)', type: 'local', ip: '', port: 9100, winPrinter: '' };

        (itemsList || []).forEach(it => {
            const cat = String(it.category || '').trim();
            const routedPid = routing[cat] || '';
            let target = null;
            if (routedPid && routedPid !== 'none' && routedPid !== 'cashier') {
                target = depts.find(d => d.id === routedPid || d.name === routedPid) || null;
            }
            if (!target) target = defaultTarget;
            const gKey = String(target.id || target.name);
            if (!groups[gKey]) groups[gKey] = { printer: target, items: [] };
            groups[gKey].items.push(it);
        });
        return Object.values(groups);
    }

    function diBuildSlipText(title, deptName, tableLabel, roundNo, itemsList, noteText, orderModeLabel = '') {
        const lines = [
            `*** ${title} ***`,
            orderModeLabel ? `Mode: ${orderModeLabel}` : '',
            `Dept: ${deptName}`,
            `Table: ${tableLabel || '-'}`,
            roundNo ? `Round: #${roundNo}` : '',
            `Staff: ${window.activeUser?.fullName || window.activeUser?.username || 'POS'}`,
            `Time: ${new Date().toLocaleTimeString('en-GB')}`,
            '--------------------------------'
        ].filter(Boolean);
        (itemsList || []).forEach(it => {
            const q = it.cartQty || it.qty || 1;
            lines.push(`${q}x  ${it.name || it.itemName || 'Item'}`);
            if (it.modifierLabel) lines.push(`    -> ${it.modifierLabel}`);
            if (it.kitchenNote) lines.push(`    * ${it.kitchenNote}`);
            if (it.note) lines.push(`    * ${it.note}`);
        });
        if (noteText) {
            lines.push('--------------------------------');
            lines.push(`Note: ${noteText}`);
        }
        return lines.join('\n');
    }

    function diBuildSlipHtml(title, deptName, tableLabel, roundNo, itemsList, noteText, isVoid = false, orderModeLabel = '') {
        const color = isVoid ? '#dc2626' : '#000';
        const rows = (itemsList || []).map(it => {
            const q = it.cartQty || it.qty || 1;
            const itemModeBadge = (it.isTakeaway || it.orderMode === 'takeaway')
                ? '<span style="display:inline-block;border:1.5px solid #000;padding:0 4px;font-size:11px;font-weight:900;margin-left:4px;">🛍️ ខ្ចប់</span>'
                : (it.orderMode === 'delivery' ? '<span style="display:inline-block;border:1.5px solid #000;padding:0 4px;font-size:11px;font-weight:900;margin-left:4px;">🛵 ដឹក</span>' : '');
            const spBadge = (it.spicyLevel !== undefined && it.spicyLevel !== '')
                ? `<span style="display:inline-block;border:2px solid #000;background:#000;color:#fff;padding:1px 6px;font-size:12.5px;font-weight:900;margin-left:4px;">🌶️ កម្រិត ${diEsc(it.spicyLevel)}</span>`
                : '';
            const cleanDispName = String(it.baseName || it.name || it.itemName || 'Item').replace(/\s*\[🌶️[^\]]*\]/g, '');
            const modLbl = (it.modifierLabel && !String(it.kitchenNote || '').includes(it.modifierLabel) && !cleanDispName.includes(it.modifierLabel)) ? diEsc(it.modifierLabel) : '';
            const sub = [modLbl, it.kitchenNote ? `${diEsc(it.kitchenNote)}` : '', it.note ? `${diEsc(it.note)}` : ''].filter(Boolean).join(' • ');
            return `<tr>
                <td style="padding:5px 0;font-weight:900;font-size:15px;width:44px;color:${color};vertical-align:top;">${isVoid ? '-' : ''}${q}x</td>
                <td style="padding:5px 0;font-weight:800;font-size:13.5px;color:${color};">${diEsc(cleanDispName)}${spBadge}${itemModeBadge}${sub ? `<div style="font-size:12px;font-weight:900;color:#000;margin-top:2px;">📝 ${sub}</div>` : ''}</td>
            </tr>`;
        }).join('');
        return `<div style="font-family:'Battambang','Kantumruy Pro',sans-serif;color:#000;padding:4px;">
            <div style="text-align:center;font-weight:900;font-size:16px;color:${color};border-bottom:2px dashed #000;padding-bottom:4px;margin-bottom:6px;">${diEsc(title)}</div>
            ${orderModeLabel ? `<div style="text-align:center;font-weight:900;font-size:13.5px;border:2px solid #000;padding:3px 6px;margin-bottom:6px;">${diEsc(orderModeLabel)}</div>` : ''}
            <div style="font-size:12px;margin-bottom:6px;line-height:1.5;">
                <div><b>ផ្នែក៖</b> ${diEsc(deptName)}</div>
                <div><b>តុ/យោង៖</b> <span style="font-size:15px;font-weight:900;">${diEsc(tableLabel || '-')}</span>${roundNo ? ` (លើកទី ${roundNo})` : ''}</div>
                <div><b>បុគ្គលិក៖</b> ${diEsc(window.activeUser?.fullName || window.activeUser?.username || 'POS')} • ${new Date().toLocaleTimeString('km-KH')}</div>
            </div>
            <table style="width:100%;border-collapse:collapse;border-top:1px dashed #000;border-bottom:1px dashed #000;margin:6px 0;">${rows}</table>
            ${noteText ? `<div style="font-size:12.5px;font-weight:900;margin-top:6px;padding:4px;border:1px solid #000;">📝 ${diEsc(noteText)}</div>` : ''}
        </div>`;
    }

    async function diDispatchDepartmentTickets(ticketType, tableLabel, itemsList, opts = {}) {
        if (!Array.isArray(itemsList) || itemsList.length === 0) return { sentCount: 0, departments: [] };
        const roundNo = opts.roundNo || '';
        const noteText = opts.noteText || '';
        const orderModeLabel = opts.orderModeLabel || '';
        const isVoid = ticketType === 'void';
        const isMove = ticketType === 'move';

        const sig = `${ticketType}|${tableLabel}|${roundNo}|${itemsList.map(i => `${i.id || i.name}:${i.cartQty || i.qty || 1}`).join(',')}`;
        const now = Date.now();
        Object.keys(diRecentPrintSigs).forEach(k => { if (now - diRecentPrintSigs[k] > 8000) delete diRecentPrintSigs[k]; });
        if (diRecentPrintSigs[sig] && (now - diRecentPrintSigs[sig]) < 5000) {
            return { sentCount: 0, departments: [], deduped: true };
        }
        diRecentPrintSigs[sig] = now;

        const isRush = ticketType === 'rush';
        const title = isVoid
            ? '❌ លុបមុខម្ហូប (VOID / CANCEL)'
            : (isRush ? '🔔 រំលឹកផ្ទះបាយ (RUSH / សូមធ្វើមុន!)' : (isMove ? '🔄 ប្តូរតុ/ផ្ទេរមុខ (TABLE TRANSFER)' : (roundNo > 1 ? `➕ បញ្ជាថែមលើកទី ${roundNo} (ADD-ON)` : '👨‍🍳 បញ្ជាចម្អិនថ្មី (NEW ORDER)')));

        const groups = diGroupItemsByDepartment(itemsList);
        const sys = window.sysSettings || {};
        const bridgeUrl = String(sys.printBridgeUrl || 'http://127.0.0.1:9191').trim().replace(/\/+$/, '');
        const paperMm = (typeof window.getActiveReceiptConfig === 'function' ? Number(window.getActiveReceiptConfig().paperMm) : 0) || parseFloat(sys.customReceiptConfig?.paperMm) || (sys.receiptSize === '58mm' ? 57 : 80);

        const rawJobs = [];
        const silentHtmlJobs = [];
        const deptNames = [];

        groups.forEach(g => {
            deptNames.push(g.printer.name);
            const txt = diBuildSlipText(title, g.printer.name, tableLabel, roundNo, g.items, noteText, orderModeLabel);
            const html = diBuildSlipHtml(title, g.printer.name, tableLabel, roundNo, g.items, noteText, isVoid, orderModeLabel);

            diSaveTicketLog({
                id: 'KT_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                type: ticketType,
                title,
                dept: g.printer.name,
                table: tableLabel,
                roundNo,
                time: new Date().toLocaleTimeString('km-KH'),
                items: g.items.map(x => ({ name: x.name, qty: x.cartQty || x.qty || 1 })),
                note: noteText,
                html
            });

            if (g.printer.ip && g.printer.ip !== 'default') {
                rawJobs.push({
                    targetName: g.printer.name,
                    ip: g.printer.ip,
                    port: parseInt(g.printer.port) || 9100,
                    text: txt,
                    cutPaper: true,
                    openDrawer: false
                });
            } else if (g.printer.winPrinter || sys.silentPrintMode === 'desktop_silent') {
                silentHtmlJobs.push({
                    html,
                    deviceName: g.printer.winPrinter || String(sys.cashierWinPrinter || '').trim(),
                    paperMm,
                    title: `${title} - ${g.printer.name}`
                });
            }
        });

        let printedHardware = false;
        if (window.SKMDesktopBridge) {
            if (rawJobs.length > 0 && typeof window.SKMDesktopBridge.printRawIp === 'function') {
                try { const r = await window.SKMDesktopBridge.printRawIp(rawJobs); if (r && r.ok) printedHardware = true; } catch (e) {}
            }
            if (silentHtmlJobs.length > 0 && typeof window.SKMDesktopBridge.printSilentHtml === 'function') {
                for (const job of silentHtmlJobs) {
                    try { const r2 = await window.SKMDesktopBridge.printSilentHtml(job); if (r2 && r2.ok) printedHardware = true; } catch (e) {}
                }
            }
        }

        if (!printedHardware && rawJobs.length > 0 && navigator.onLine) {
            try {
                const ac = typeof AbortController === 'function' ? new AbortController() : null;
                const tid = ac ? setTimeout(() => { try { ac.abort(); } catch (_) {} }, 2500) : null;
                const resp = await fetch(`${bridgeUrl}/print-batch`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ jobs: rawJobs }),
                    signal: ac ? ac.signal : undefined
                });
                if (tid) clearTimeout(tid);
                if (resp.ok) printedHardware = true;
            } catch (e) {}
        }

        const allowBrowserKitchenPrint = (sys.autoKitchenBrowserPrint === true) || (sys.proFeatures && sys.proFeatures.kitchenAutoPrint === true);
        if (!printedHardware && allowBrowserKitchenPrint && groups.length > 0) {
            const combinedHtml = groups.map(g => diBuildSlipHtml(title, g.printer.name, tableLabel, roundNo, g.items, noteText, isVoid, orderModeLabel)).join('<div class="skm-page-break"></div>');
            const combinedTxt = groups.map(g => diBuildSlipText(title, g.printer.name, tableLabel, roundNo, g.items, noteText, orderModeLabel)).join('\n================================\n');
            diPrintViaHiddenIframe(combinedHtml, paperMm, title, { isPaid: false, plainText: combinedTxt });
        }

        if (isVoid) {
            const tok = (sys.orderTelegramBotToken || sys.serviceTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
            const cid = (sys.orderTelegramChatId || sys.serviceTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
            if (tok && cid && navigator.onLine) {
                const listTxt = itemsList.map(it => `• -${it.cartQty || it.qty || 1}x ${diEsc(it.name || 'Item')}`).join('\n');
                const msg = `🚨 <b>❌ VOID / លុបមុខម្ហូបពីតុ ${diEsc(tableLabel)}</b>\n🏪 ហាង: <b>${diEsc(window.shopName || diGetBranch())}</b>\n👤 អ្នកលុប: ${diEsc(window.activeUser?.fullName || window.activeUser?.username || 'Staff')}\n\n${listTxt}` + (noteText ? `\n📝 ${diEsc(noteText)}` : '');
                fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ chat_id: cid, text: msg, parse_mode: 'HTML' })
                }).catch(() => {});
            }
        }

        return { sentCount: groups.length, departments: deptNames, printedHardware };
    }

    // -------------------------------------------------------------------------
    // 2. SEND NEW ORDER / ADD-ON ROUND TO KITCHEN (ATTACH TO OPEN TABLE BILL)
    // -------------------------------------------------------------------------
    window.toggleDiKitchenTag = function(tag) {
        const idx = window.diActiveRoundTags.indexOf(tag);
        if (idx >= 0) window.diActiveRoundTags.splice(idx, 1);
        else window.diActiveRoundTags.push(tag);
        window.renderDineInCartPanel();
    };

    window.sendNewItemsToKitchenForActiveTable = async function() {
        const tbName = (window.diActiveTableName || document.getElementById('posTableSelect')?.value || document.getElementById('posCustomerName')?.value || '').trim();
        if (!tbName) {
            diToast('⚠️ សូមជ្រើសរើសលេខតុជាមុនសិន!', true);
            if (typeof window.openFloorPlanModal === 'function') window.openFloorPlanModal();
            return;
        }
        const draftCart = Array.isArray(window.cart) ? window.cart.filter(Boolean) : [];
        if (draftCart.length === 0) {
            return diToast('⚠️ មិនទាន់មានមុខទំនិញថ្មីក្នុងកន្ត្រកដើម្បីបញ្ជូនទៅផ្ទះបាយទេ!', true);
        }

        const seller = window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'POS';
        const nowTs = Date.now();
        const nowTime = new Date(nowTs).toLocaleTimeString('km-KH', { hour: '2-digit', minute: '2-digit' });
        const customRoundNote = (document.getElementById('diRoundCustomNoteInp')?.value || window.diDraftRoundNote || '').trim();
        const combinedRoundNote = [...window.diActiveRoundTags, customRoundNote].filter(Boolean).join(' • ');

        let openInv = diGetPrimaryOpenInvoice(tbName);
        let roundNo = 1;

        const orderModesOn = Boolean(window.sysSettings?.proFeatures?.orderModes);
        const activeGlobalMode = orderModesOn ? String(window.currentPosOrderMode || 'dinein').toLowerCase() : 'dinein';

        const newItemsToAppend = draftCart.map((c, idx) => {
            const q = Math.max(1, parseInt(c.cartQty ?? c.qty ?? 1) || 1);
            const isFreeItem = Boolean(c._isCompFree === true || c.isFoc === true || (String(c.name || '').startsWith('🆓') && String(c.name || '').includes('[FREE:')));
            const _pr = (!isFreeItem && typeof window.getCartItemUnitPricing === 'function') ? window.getCartItemUnitPricing(c) : null;
            const unitP = isFreeItem ? 0 : (_pr ? Number(_pr.baseUsd || 0) : (Number(c.price || 0) || 0));
            const modEx = isFreeItem ? 0 : (_pr ? Number(_pr.modExtra || 0) : (Number(c.modifierExtra || 0) || 0));
            const isUnl = window.isRestaurantUnlimitedItem(c);
            const itemMode = (c.isTakeaway === true || activeGlobalMode === 'takeaway')
                ? 'takeaway'
                : (activeGlobalMode === 'delivery' ? 'delivery' : 'dinein');
            const baseNote = c.kitchenNote || combinedRoundNote || '';
            return {
                uid: 'SI_' + nowTs + '_' + idx + '_' + Math.random().toString(36).slice(2, 5),
                id: (c.isSpicyBowl && c.baseProdId) ? c.baseProdId : c.id,
                baseProdId: c.baseProdId || c.id,
                name: c.name,
                baseName: c.baseName || c.name,
                spicyLevel: c.spicyLevel !== undefined ? c.spicyLevel : '',
                isSpicyBowl: Boolean(c.isSpicyBowl),
                price: unitP,
                riel: isFreeItem ? 0 : (Number(c.riel) || Math.round((unitP + modEx) * (window.cartRate || 4000))),
                unit: c.unit || '',
                category: c.category || '',
                cartQty: q,
                qty: q,
                orderMode: itemMode,
                isTakeaway: itemMode === 'takeaway',
                isCombo: Boolean(c.isCombo),
                comboItems: Array.isArray(c.comboItems) ? c.comboItems : undefined,
                modifierLabel: c.modifierLabel || '',
                modifierExtra: modEx,
                itemDiscVal: Number(c.itemDiscVal || 0) || 0,
                itemDiscType: c.itemDiscType || '%',
                kitchenNote: baseNote,
                _isCompFree: isFreeItem,
                _isUnlimitedFood: isUnl,
                _isMarketPrice: Boolean(c._isMarketPrice),
                _isQuickExtra: Boolean(c._isQuickExtra),
                _isVipRoomFee: Boolean(c._isVipRoomFee),
                _sentToKitchen: true,
                _sentAt: nowTime,
                _sentBy: seller
            };
        });

        const roundHasTakeaway = newItemsToAppend.some(x => x.orderMode === 'takeaway');
        const roundHasDelivery = newItemsToAppend.some(x => x.orderMode === 'delivery');
        const roundHasDineIn   = newItemsToAppend.some(x => x.orderMode === 'dinein');
        const roundModeLabel = (roundHasTakeaway && !roundHasDineIn && !roundHasDelivery)
            ? '🛍️ ទិញខ្ចប់ (TAKEAWAY)'
            : ((roundHasDelivery && !roundHasDineIn && !roundHasTakeaway)
                ? '🛵 ដឹកជញ្ជូន (DELIVERY)'
                : ((roundHasDineIn && roundHasTakeaway)
                    ? '🍽️ ញ៉ាំនៅហាង + 🛍️ មានមុខខ្ចប់'
                    : '🍽️ ញ៉ាំនៅហាង (DINE-IN)'));

        if (openInv) {
            const prevMaxRound = (openInv.items || []).reduce((mx, x) => Math.max(mx, Number(x._sentRound || 1)), 1);
            roundNo = prevMaxRound + 1;
            newItemsToAppend.forEach(x => { x._sentRound = roundNo; });
            if (!Array.isArray(openInv.items)) openInv.items = [];
            openInv.items.push(...newItemsToAppend);
            openInv.note = diBuildTableInvoiceNote(openInv, tbName);
            diRecalcInvoiceTotal(openInv);
            openInv.updatedAt = nowTs;
        } else {
            roundNo = 1;
            newItemsToAppend.forEach(x => { x._sentRound = 1; });
            openInv = {
                id: diGenOrderId('TBL', nowTs),
                date: new Date(nowTs).toLocaleString('km-KH'),
                timestamp: nowTs,
                customerName: tbName,
                customer: tbName,
                customerPhone: document.getElementById('posCustomerPhone')?.value?.trim() || '',
                seller,
                status: 'unpaid',
                isOpenTableBill: true,
                items: newItemsToAppend,
                paidUsd: 0,
                guestCount: window._diPendingPaxByTable[tbName] || undefined,
                note: ''
            };
            openInv.note = diBuildTableInvoiceNote(openInv, tbName);
            diRecalcInvoiceTotal(openInv);
            if (!Array.isArray(window.invoices)) window.invoices = [];
            window.invoices.unshift(openInv);
        }

        // 1. Deduct tracked stock locally right away (cloud sync runs non-blocking)
        try { await diAdjustInventoryStock(newItemsToAppend, -1); } catch (e) { console.warn('[DI Stock]', e); }

        // 2. Save invoice to localStorage & clear draft cart INSTANTLY so UI responds in <15ms!
        const brNow = diGetBranch();
        const invKeyNow = typeof window.getBranchKey === 'function' ? window.getBranchKey('invoices_pro') : `ks2_${brNow}_invoices_pro`;
        try { localStorage.setItem(invKeyNow, JSON.stringify(window.invoices || [])); } catch (e) {}

        diClearSavedDraftForTable(tbName);
        window.cart = [];
        window.diActiveRoundTags = [];
        window.diDraftRoundNote = '';
        const noteInp = document.getElementById('diRoundCustomNoteInp');
        if (noteInp) noteInp.value = '';
        window.diTablePanelCollapsed = false;
        window._diUserPinnedPanel = false;
        if (orderModesOn && activeGlobalMode !== 'dinein' && typeof window.setPosOrderMode === 'function') {
            window.setPosOrderMode('dinein');
        }
        if (typeof window.renderCart === 'function') window.renderCart();
        window.renderDineInCartPanel();

        diToast(`👨‍🍳 បានបញ្ជូន ${newItemsToAppend.length} មុខថ្មី (លើកទី ${roundNo}) ទៅផ្ទះបាយជោគជ័យ!`);

        // 3. Persist to Cloud + Dispatch Kitchen/Bar Tickets (non-blocking with safe catch)
        const kitchenPrintable = newItemsToAppend.filter(x => !x._isVipRoomFee);
        diPersistInvoices(openInv).catch(e => console.warn('[DI Cloud Save]', e));
        diDispatchDepartmentTickets('order', tbName, kitchenPrintable, {
            roundNo,
            noteText: combinedRoundNote,
            orderModeLabel: roundModeLabel
        }).catch(e => console.warn('[DI Kitchen Print]', e));
    };

    // -------------------------------------------------------------------------
    // 3. RETURN UNOPENED DRINKS (🍺 សងភេសជ្ជៈមិនទាន់គាស់ — បូកស្តុកវិញ តែមិនព្រីន VOID រំខានចុងភៅ!)
    // -------------------------------------------------------------------------
    window.returnUnopenedTableItem = function(invId, itemUid, itemIndex) {
        const inv = (window.invoices || []).find(i => i && String(i.id) === String(invId));
        if (!inv || !Array.isArray(inv.items)) return;
        const idx = itemUid ? inv.items.findIndex(x => x && x.uid === itemUid) : Number(itemIndex);
        if (idx < 0 || !inv.items[idx]) return;

        const targetItem = inv.items[idx];
        const curQty = Math.max(1, parseInt(targetItem.cartQty ?? targetItem.qty ?? 1) || 1);
        const tbName = inv.customerName || inv.customer || window.diActiveTableName || '';
        const cfg = diLoadCfg();

        const runReturn = async () => {
            let retQty = 1;
            if (curQty > 1) {
                const asked = await diPrompt({ title: '🍺 សងភេសជ្ជៈមិនទាន់គាស់', message: `"${targetItem.name}" (មាន ${curQty})\nចង់សងវិញប៉ុន្មាន? (វាយ 1 ដល់ ${curQty})`, defaultValue: '1', inputType: 'number' });
                if (asked === null) return;
                const parsedRet = parseInt(String(asked).trim(), 10);
                if (!Number.isFinite(parsedRet) || parsedRet <= 0 || parsedRet > curQty) {
                    return diToast(`⚠️ សូមវាយចំនួនត្រឹមត្រូវចាប់ពី 1 ដល់ ${curQty}!`, true);
                }
                retQty = parsedRet;
            } else {
                if (!(await diConfirm({ title: '🍺 សងភេសជ្ជៈមិនទាន់គាស់', message: `បញ្ជាក់សង "${targetItem.name}" (×1) មិនទាន់គាស់វិញ?\n(បូកស្តុកត្រឡប់មកវិញ — មិនរំខានចុងភៅ)`, okText: '🍺 បញ្ជាក់សងវិញ' }))) return;
            }

            if (retQty >= curQty) inv.items.splice(idx, 1);
            else { targetItem.cartQty = curQty - retQty; targetItem.qty = targetItem.cartQty; }

            // Restore tracked stock cleanly WITHOUT sending a VOID ticket to the kitchen!
            await diAdjustInventoryStock([Object.assign({}, targetItem, { cartQty: retQty, qty: retQty })], +1);

            diSaveTicketLog({
                id: 'RET_' + Date.now(),
                type: 'return',
                title: '🍺 សងភេសជ្ជៈមិនទាន់គាស់ (Unopened Return)',
                dept: 'Cashier / Stock (No Kitchen Print)',
                table: tbName,
                roundNo: '',
                time: new Date().toLocaleTimeString('km-KH'),
                items: [{ name: targetItem.name, qty: retQty }],
                note: `បូកស្តុក +${retQty} វិញដោយ ${window.activeUser?.fullName || window.activeUser?.username || 'Staff'}`
            });

            if (inv.items.length === 0) {
                window.invoices = (window.invoices || []).filter(i => i !== inv);
                await diPersistInvoices(null, inv.id);
            } else {
                diRecalcInvoiceTotal(inv);
                await diPersistInvoices(inv);
            }
            window.skmLogRestaurantAction('🍺 សងភេសជ្ជៈ', targetItem.name, retQty, `តុ ${tbName} (មិនទាន់គាស់)`);
            window.renderDineInCartPanel();
            diToast(`🍺 បានសង ${retQty}× "${targetItem.name}" + បូកស្តុកវិញរួចរាល់ (មិនរំខានផ្ទះបាយ)!`);
        };

        if (cfg.requirePwForDrinkReturn && typeof window.promptPasswordThenRun === 'function') {
            window.promptPasswordThenRun('🔐 បញ្ជាក់លេខកូដដើម្បីសងភេសជ្ជៈ', `សង "${targetItem.name}" ចេញពីតុ ${tbName}`, runReturn);
        } else {
            runReturn();
        }
    };

    // -------------------------------------------------------------------------
    // 4. VOID SENT ITEM (PASSWORD GATE + RESTORE TRACKED STOCK + KITCHEN VOID SLIP + TELEGRAM)
    // -------------------------------------------------------------------------
    window.voidSentTableItem = function(invId, itemUid, itemIndex) {
        if (typeof window.canPerformProtectedAction === 'function' && !window.canPerformProtectedAction('cancel_order')) {
            return diToast('⛔ គណនីនេះមិនមានសិទ្ធិលុបមុខម្ហូបដែលបានបញ្ជូនទៅផ្ទះបាយទេ! សូមសួរ Admin។', true);
        }
        const inv = (window.invoices || []).find(i => i && String(i.id) === String(invId));
        if (!inv || !Array.isArray(inv.items)) return;
        const idx = itemUid ? inv.items.findIndex(x => x && x.uid === itemUid) : Number(itemIndex);
        if (idx < 0 || !inv.items[idx]) return;

        const targetItem = inv.items[idx];
        const curQty = Math.max(1, parseInt(targetItem.cartQty ?? targetItem.qty ?? 1) || 1);
        const tbName = inv.customerName || inv.customer || window.diActiveTableName || '';

        const doVoidAfterAuth = async () => {
            let voidQty = curQty;
            if (curQty > 1) {
                const asked = await diPrompt({ title: '❌ លុបមុខម្ហូបចាស់ (VOID)', message: `តុ "${tbName}" — "${targetItem.name}" មាន ${curQty}។\nចង់ដក/លុបប៉ុន្មាន? (1 ដល់ ${curQty})`, defaultValue: '1', inputType: 'number' });
                if (asked === null) return;
                const parsedVoid = parseInt(String(asked).trim(), 10);
                if (!Number.isFinite(parsedVoid) || parsedVoid <= 0 || parsedVoid > curQty) {
                    return diToast(`⚠️ សូមវាយចំនួនត្រឹមត្រូវចាប់ពី 1 ដល់ ${curQty}!`, true);
                }
                voidQty = parsedVoid;
            }

            if (voidQty >= curQty) inv.items.splice(idx, 1);
            else { targetItem.cartQty = curQty - voidQty; targetItem.qty = targetItem.cartQty; }

            await diAdjustInventoryStock([Object.assign({}, targetItem, { cartQty: voidQty, qty: voidQty })], +1);

            if (!targetItem._isVipRoomFee) {
                await diDispatchDepartmentTickets('void', tbName, [Object.assign({}, targetItem, { cartQty: voidQty, qty: voidQty })], {
                    noteText: `ដក/លុប ${voidQty}x ចេញពីតុ ${tbName}`
                });
            }

            if (inv.items.length === 0) {
                window.invoices = (window.invoices || []).filter(i => i !== inv);
                await diPersistInvoices(null, inv.id);
            } else {
                diRecalcInvoiceTotal(inv);
                await diPersistInvoices(inv);
            }

            window.skmLogRestaurantAction('❌ VOID ម្ហូបចាស់', targetItem.name, voidQty, `តុ ${tbName}`);
            window.renderDineInCartPanel();
            diToast(`❌ បានលុប ${voidQty}x "${targetItem.name}" និងជូនដំណឹងផ្ទះបាយរួចរាល់!`);
        };

        if (typeof window.promptPasswordThenRun === 'function') {
            window.promptPasswordThenRun(
                '🔐 បញ្ជាក់លេខកូដដើម្បីលុបមុខម្ហូបចាស់',
                `មុខម្ហូប "${targetItem.name}" (×${curQty}) បានបញ្ជូនទៅផ្ទះបាយរួចហើយ។ សូមបញ្ចូលលេខកូដដើម្បីលុប៖`,
                doVoidAfterAuth
            );
        } else {
            diPrompt({ title: '🔐 ទាមទារលេខកូដសម្ងាត់', message: `បញ្ចូលលេខកូដ Admin/Manager ដើម្បីលុប "${targetItem.name}"៖`, inputType: 'password' }).then(pw => {
            const sys = window.sysSettings || {};
            const privAccs = (Array.isArray(window.userAccounts) ? window.userAccounts : []).filter(a => a && a.password && /^(admin|manager)$/i.test(String(a.role || '')));
            const ok = Boolean(pw && (
                (sys.deleteActionPassword && pw === String(sys.deleteActionPassword)) ||
                (sys.storePin && pw === String(sys.storePin)) ||
                privAccs.some(a => (typeof window.verifyPassword === 'function' && window.verifyPassword(pw, a.password)) || String(a.password) === pw)
            ));
            if (!ok) return diToast('❌ លេខកូដសម្ងាត់មិនត្រឹមត្រូវទេ!', true);
            doVoidAfterAuth();
            });
        }
    };

    // -------------------------------------------------------------------------
    // 5. WEIGHT / OPEN MARKET PRICE MODAL (🦀 ម្ហូបគិតតាមគីឡូ / តម្លៃទីផ្សារ)
    // -------------------------------------------------------------------------
    window.openMarketWeightPriceModal = function() {
        let modal = document.getElementById('skmDiMarketModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmDiMarketModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '100162';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:460px; width:95%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px; color:#f59e0b;">🦀 ម្ហូបគិតតាមទម្ងន់ / តម្លៃទីផ្សារ (Market Price)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmDiMarketModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:10px;">
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
                            <button type="button" id="diMkModeWeight" class="btn btn-primary" style="justify-content:center; font-size:12.5px;" onclick="window.setMarketPriceMode('weight')">⚖️ គិតតាមទម្ងន់ (kg / g)</button>
                            <button type="button" id="diMkModeOpen" class="btn btn-outline" style="justify-content:center; font-size:12.5px;" onclick="window.setMarketPriceMode('open')">💲 តម្លៃទីផ្សារសេរី ($)</button>
                        </div>
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">ឈ្មោះម្ហូប / គ្រឿងសមុទ្រ *</label>
                            <input id="diMkName" class="form-control" list="diMkInvSuggestions" placeholder="ឧ. ក្តាមសេះអាំង, បង្គាដុត, ត្រីក្រហមចំហុយ..." style="width:100%;">
                            <datalist id="diMkInvSuggestions"></datalist>
                        </div>
                        <div id="diMkWeightRow" style="display:grid; grid-template-columns:1fr 90px 1fr; gap:8px;">
                            <div>
                                <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">ទម្ងន់</label>
                                <input id="diMkWeightVal" type="number" step="0.05" min="0.01" value="1" class="form-control" style="width:100%; font-weight:900; text-align:center;" oninput="window.previewMarketPriceTotal()">
                            </div>
                            <div>
                                <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">ឯកតា</label>
                                <select id="diMkWeightUnit" class="form-control" style="width:100%;" onchange="window.previewMarketPriceTotal()">
                                    <option value="kg">kg</option>
                                    <option value="g">g (ក្រាម)</option>
                                </select>
                            </div>
                            <div>
                                <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">តម្លៃ ($ / 1 kg)</label>
                                <input id="diMkPricePerKg" type="number" step="0.5" min="0" value="15" class="form-control" style="width:100%; font-weight:900; text-align:center;" oninput="window.previewMarketPriceTotal()">
                            </div>
                        </div>
                        <div id="diMkOpenRow" style="display:none; grid-template-columns:1.5fr 1fr; gap:8px;">
                            <div>
                                <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">តម្លៃម្ហូប ($)</label>
                                <input id="diMkOpenPrice" type="number" step="0.5" min="0" value="10" class="form-control" style="width:100%; font-weight:900; text-align:center;" oninput="window.previewMarketPriceTotal()">
                            </div>
                            <div>
                                <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">ចំនួន</label>
                                <input id="diMkOpenQty" type="number" min="1" value="1" class="form-control" style="width:100%; font-weight:900; text-align:center;" oninput="window.previewMarketPriceTotal()">
                            </div>
                        </div>
                        <div>
                            <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">📝 ចំណាំចម្អិន (Kitchen Note)</label>
                            <input id="diMkNote" class="form-control" placeholder="ឧ. អាំងអំបិលម្ទេស, ចំហុយក្រូចឆ្មា..." style="width:100%;">
                        </div>
                        <div id="diMkTotalPreview" style="background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.35); border-radius:10px; padding:10px; text-align:center; font-size:18px; font-weight:900; color:var(--success);">$15.00</div>
                        <button type="button" class="btn btn-success" style="width:100%; padding:11px; font-size:14.5px;" onclick="window.addMarketItemToCart()">➕ បន្ថែមចូលកន្ត្រកកម្មង</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }
        const dl = document.getElementById('diMkInvSuggestions');
        if (dl) {
            dl.innerHTML = (window.inventory || []).filter(Boolean).slice(0, 80).map(p => `<option value="${diEsc(p.name)}">`).join('');
        }
        window._diMarketMode = 'weight';
        window.setMarketPriceMode('weight');
        document.getElementById('diMkName').value = '';
        document.getElementById('diMkNote').value = '';
        modal.style.display = 'flex';
        setTimeout(() => document.getElementById('diMkName')?.focus(), 60);
    };

    window.setMarketPriceMode = function(mode) {
        window._diMarketMode = mode;
        const bw = document.getElementById('diMkModeWeight');
        const bo = document.getElementById('diMkModeOpen');
        if (bw) bw.className = mode === 'weight' ? 'btn btn-primary' : 'btn btn-outline';
        if (bo) bo.className = mode === 'open' ? 'btn btn-primary' : 'btn btn-outline';
        document.getElementById('diMkWeightRow').style.display = mode === 'weight' ? 'grid' : 'none';
        document.getElementById('diMkOpenRow').style.display = mode === 'open' ? 'grid' : 'none';
        window.previewMarketPriceTotal();
    };

    window.previewMarketPriceTotal = function() {
        const el = document.getElementById('diMkTotalPreview');
        if (!el) return;
        const rate = window.cartRate || 4000;
        let tot = 0;
        if (window._diMarketMode === 'weight') {
            const w = Math.max(0, parseFloat(document.getElementById('diMkWeightVal')?.value) || 0);
            const u = document.getElementById('diMkWeightUnit')?.value || 'kg';
            const kg = u === 'g' ? (w / 1000) : w;
            const ppk = Math.max(0, parseFloat(document.getElementById('diMkPricePerKg')?.value) || 0);
            tot = Number((kg * ppk).toFixed(2));
        } else {
            const p = Math.max(0, parseFloat(document.getElementById('diMkOpenPrice')?.value) || 0);
            const q = Math.max(1, parseInt(document.getElementById('diMkOpenQty')?.value) || 1);
            tot = Number((p * q).toFixed(2));
        }
        el.innerText = `$${tot.toFixed(2)} (${Math.round(tot * rate).toLocaleString()} ៛)`;
    };

    window.addMarketItemToCart = function() {
        const rawName = (document.getElementById('diMkName')?.value || '').trim();
        if (!rawName) return diToast('⚠️ សូមបញ្ចូលឈ្មោះម្ហូប!', true);
        const note = (document.getElementById('diMkNote')?.value || '').trim();
        const rate = window.cartRate || 4000;

        let displayName = rawName;
        let unitPrice = 0;
        let qty = 1;

        if (window._diMarketMode === 'weight') {
            const w = Math.max(0, parseFloat(document.getElementById('diMkWeightVal')?.value) || 0);
            const u = document.getElementById('diMkWeightUnit')?.value || 'kg';
            const kg = u === 'g' ? (w / 1000) : w;
            const ppk = Math.max(0, parseFloat(document.getElementById('diMkPricePerKg')?.value) || 0);
            unitPrice = Number((kg * ppk).toFixed(2));
            if (unitPrice <= 0) return diToast('⚠️ សូមបញ្ចូលទម្ងន់ និងតម្លៃក្នុង 1 kg!', true);
            displayName = `🦀 ${rawName} (${w}${u} × $${ppk}/kg)`;
        } else {
            unitPrice = Math.max(0, parseFloat(document.getElementById('diMkOpenPrice')?.value) || 0);
            qty = Math.max(1, parseInt(document.getElementById('diMkOpenQty')?.value) || 1);
            if (unitPrice <= 0) return diToast('⚠️ សូមបញ្ចូលតម្លៃម្ហូប ($)!', true);
            displayName = `🦀 ${rawName}`;
        }

        if (!Array.isArray(window.cart)) window.cart = [];
        window.cart.push({
            id: 'MKT_' + Date.now(),
            name: note ? `${displayName} [${note}]` : displayName,
            baseName: displayName,
            price: unitPrice,
            riel: Math.round(unitPrice * rate),
            unit: window._diMarketMode === 'weight' ? 'kg' : 'ចាន',
            category: 'ម្ហូប',
            cartQty: qty,
            qty,
            kitchenNote: note,
            _isMarketPrice: true
        });
        if (typeof window.playBeep === 'function') window.playBeep();
        if (typeof window.renderCart === 'function') window.renderCart();
        document.getElementById('skmDiMarketModal').style.display = 'none';
        diToast(`🦀 បានដាក់ "${displayName}" ($${(unitPrice * qty).toFixed(2)}) ចូលកន្ត្រក!`);
    };

    // -------------------------------------------------------------------------
    // 6. QUICK EXTRAS (🧊 ទឹកកក / កន្សែង / បាយស) & VIP ROOM HOURLY FEE 1-CLICK ADD
    // -------------------------------------------------------------------------
    window.addQuickExtraToActiveTable = async function(extraName, extraPrice, extraCategory) {
        const tbName = window.diActiveTableName || '';
        const rate = window.cartRate || 4000;
        const price = Math.max(0, Number(extraPrice || 0));
        const cat = String(extraCategory || 'គ្រឿងបន្ថែម').trim() || 'គ្រឿងបន្ថែម';
        if (!Array.isArray(window.cart)) window.cart = [];
        const exId = 'EXT_' + extraName.replace(/\s+/g, '_');
        const ex = window.cart.find(c => c && c.id === exId);
        if (ex) {
            ex.cartQty = (parseInt(ex.cartQty) || 1) + 1;
            ex.qty = ex.cartQty;
        } else {
            const firstTok = Array.from(String(extraName || '➕').trim())[0] || '➕';
            const extraSvg = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="16" fill="#0ea5e9"/><text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-size="38">${firstTok.replace(/[<>&"]/g, '')}</text></svg>`);
            window.cart.push({
                id: exId,
                name: extraName,
                baseName: extraName,
                price,
                riel: Math.round(price * rate),
                unit: 'ឯកតា',
                category: cat,
                image: extraSvg,
                cartQty: 1,
                qty: 1,
                _isQuickExtra: true
            });
        }
        if (typeof window.playBeep === 'function') window.playBeep();
        if (typeof window.renderCart === 'function') window.renderCart();
        diToast(`➕ បានបន្ថែម "${extraName}" ($${price.toFixed(2)}) ចូលកន្ត្រក${tbName ? ' ' + tbName : ''}!`);
    };

    window.addVipHourlyFeeToOpenBill = async function() {
        const tbName = window.diActiveTableName || '';
        const openInv = diGetPrimaryOpenInvoice(tbName);
        if (!openInv) return;
        const info = diCalcVipTimerInfo(openInv, tbName);
        if (!info || info.feeUsd <= 0) return diToast('⚠️ មិនទាន់បានកំណត់តម្លៃម៉ោង VIP ទេ!', true);

        if (!Array.isArray(openInv.items)) openInv.items = [];
        // Replace existing VIP room fee item so it doesn't double-charge if clicked twice!
        const existingIdx = openInv.items.findIndex(x => x && x._isVipRoomFee);
        const feeItem = {
            uid: 'VIPFEE_' + Date.now(),
            id: 'VIP_ROOM_FEE',
            name: `⏱️ ថ្លៃបន្ទប់ ${tbName} (${info.label} • $${info.rate}/ម៉)`,
            baseName: `⏱️ ថ្លៃបន្ទប់ ${tbName}`,
            price: info.feeUsd,
            riel: Math.round(info.feeUsd * (window.cartRate || 4000)),
            unit: 'ម៉ោង',
            category: 'VIP Room',
            cartQty: 1,
            qty: 1,
            _isVipRoomFee: true,
            _isUnlimitedFood: true,
            _sentToKitchen: true
        };
        if (existingIdx >= 0) openInv.items[existingIdx] = feeItem;
        else openInv.items.push(feeItem);

        diRecalcInvoiceTotal(openInv);
        await diPersistInvoices(openInv);
        window.renderDineInCartPanel();
        diToast(`⏱️ បានគណនាថ្លៃបន្ទប់ ${tbName} ($${info.feeUsd.toFixed(2)}) បញ្ចូលក្នុងវិក្កយបត្រ!`);
    };

    // -------------------------------------------------------------------------
    // 7. SPLIT OPEN BILL & MOVE INDIVIDUAL ITEMS (✂️ បំបែកវិក្កយបត្រ & ផ្ទេរតែ ១–២ មុខ)
    // -------------------------------------------------------------------------
    window.openSplitOrMoveItemModal = function(defaultTab = 'split') {
        const tbName = window.diActiveTableName || '';
        const inv = diGetPrimaryOpenInvoice(tbName);
        if (!inv || !Array.isArray(inv.items) || inv.items.length === 0) {
            return diToast('⚠️ តុនេះមិនទាន់មានមុខទំនិញក្នុងវិក្កយបត្រទេ!', true);
        }

        let modal = document.getElementById('skmDiSplitMoveModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmDiSplitMoveModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '100162';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:560px; width:95%;">
                    <div class="modal-header">
                        <h2 id="diSmTitle" style="font-size:17px; color:#38bdf8;">✂️ បំបែកវិក្កយបត្រ / ផ្ទេរតែ ១–២ មុខ</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmDiSplitMoveModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="max-height:76vh; overflow-y:auto; display:flex; flex-direction:column; gap:10px;">
                        <input type="hidden" id="diSmInvId">
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
                            <button type="button" id="diSmTabSplit" class="btn btn-primary" style="justify-content:center; font-size:12.5px;" onclick="window.setDiSmTab('split')">✂️ បំបែកគិតលុយ (Split Pay)</button>
                            <button type="button" id="diSmTabMove" class="btn btn-outline" style="justify-content:center; font-size:12.5px;" onclick="window.setDiSmTab('move')">🔀 ផ្ទេរមុខទៅតុផ្សេង (Move Item)</button>
                        </div>
                        <div style="font-size:12px; color:var(--text-muted);">ធីកជ្រើសរើសមុខទំនិញ និងចំនួនដែលចង់បំបែក ឬផ្ទេរ៖</div>
                        <div id="diSmItemsList" style="display:flex; flex-direction:column; gap:6px; max-height:240px; overflow-y:auto;"></div>
                        <div id="diSmSubtotalBox" style="background:rgba(56,189,248,0.1); border:1px solid rgba(56,189,248,0.35); border-radius:10px; padding:9px; text-align:center; font-weight:900; font-size:15px; color:#38bdf8;">សរុបដែលបានជ្រើសរើស: $0.00</div>
                        <div id="diSmMoveTargetWrap" style="display:none;">
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">ផ្ទេរទៅតុគោលដៅ (Target Table):</label>
                            <select id="diSmTargetTable" class="form-control" style="width:100%;"></select>
                        </div>
                        <button type="button" id="diSmActionBtn" class="btn btn-success" style="width:100%; padding:11px; font-size:14.5px;" onclick="window.executeDiSplitOrMove()">💰 បំបែកគិតលុយមុខដែលរើស</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        document.getElementById('diSmInvId').value = inv.id;
        document.getElementById('diSmTitle').innerText = `✂️ បំបែកវិក្កយបត្រ / ផ្ទេរមុខ — ${tbName}`;

        const listBox = document.getElementById('diSmItemsList');
        listBox.innerHTML = inv.items.map((it, idx) => {
            const q = Math.max(1, parseInt(it.cartQty ?? it.qty ?? 1) || 1);
            const unitP = Number((diCalcItemLineTotal(it) / q).toFixed(4));
            return `<div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 10px; background:var(--bg-dark); border:1px solid var(--border); border-radius:10px; font-size:12.5px;">
                <label style="display:flex; align-items:center; gap:8px; flex:1; cursor:pointer;">
                    <input type="checkbox" class="di-sm-chk" data-idx="${idx}" data-unit="${unitP.toFixed(2)}" onchange="window.recalcDiSmSubtotal()">
                    <span><b>${diEsc(it.name)}</b> <small style="color:var(--text-muted);">($${unitP.toFixed(2)} • មាន ${q})</small></span>
                </label>
                <input type="number" class="form-control di-sm-qty" data-idx="${idx}" min="1" max="${q}" value="${q}" style="width:62px; height:30px; text-align:center; padding:2px; font-weight:800;" oninput="window.recalcDiSmSubtotal()">
            </div>`;
        }).join('');

        const fpTables = window.sysSettings?.floorPlanData?.tables || [];
        const names = [...new Set([...fpTables.map(t => t.name), 'តុលេខ 1', 'តុលេខ 2', 'តុលេខ 3', 'តុលេខ 4', 'តុលេខ 5', 'VIP 1', 'VIP 2'].filter(n => n && n !== tbName))];
        document.getElementById('diSmTargetTable').innerHTML = names.map(n => `<option value="${diEsc(n)}">${diEsc(n)}</option>`).join('');

        window.setDiSmTab(defaultTab);
        window.recalcDiSmSubtotal();
        modal.style.display = 'flex';
    };

    window.setDiSmTab = function(tab) {
        window._diSmMode = tab;
        document.getElementById('diSmTabSplit').className = tab === 'split' ? 'btn btn-primary' : 'btn btn-outline';
        document.getElementById('diSmTabMove').className = tab === 'move' ? 'btn btn-primary' : 'btn btn-outline';
        document.getElementById('diSmMoveTargetWrap').style.display = tab === 'move' ? 'block' : 'none';
        const btn = document.getElementById('diSmActionBtn');
        if (btn) {
            btn.className = tab === 'split' ? 'btn btn-success' : 'btn btn-warning';
            btn.innerText = tab === 'split' ? '💰 បំបែកគិតលុយមុខដែលរើស (Split Pay)' : '🔀 ផ្ទេរមុខដែលរើសទៅតុគោលដៅ';
        }
    };

    window.recalcDiSmSubtotal = function() {
        let tot = 0;
        document.querySelectorAll('.di-sm-chk:checked').forEach(chk => {
            const idx = chk.getAttribute('data-idx');
            const unitP = parseFloat(chk.getAttribute('data-unit')) || 0;
            const qInp = document.querySelector(`.di-sm-qty[data-idx="${idx}"]`);
            const maxQ = parseInt(qInp?.max) || 1;
            const q = Math.min(maxQ, Math.max(1, parseInt(qInp?.value) || 1));
            tot += unitP * q;
        });
        const rate = window.cartRate || 4000;
        const el = document.getElementById('diSmSubtotalBox');
        if (el) el.innerText = `សរុបដែលបានជ្រើសរើស: $${tot.toFixed(2)} (${Math.round(tot * rate).toLocaleString()} ៛)`;
    };

    window.executeDiSplitOrMove = async function() {
        const invId = document.getElementById('diSmInvId')?.value;
        const srcInv = (window.invoices || []).find(i => i && String(i.id) === String(invId));
        if (!srcInv || !Array.isArray(srcInv.items)) return;

        const picks = [];
        document.querySelectorAll('.di-sm-chk:checked').forEach(chk => {
            const idx = parseInt(chk.getAttribute('data-idx'));
            const qInp = document.querySelector(`.di-sm-qty[data-idx="${idx}"]`);
            const item = srcInv.items[idx];
            if (!item) return;
            const curQ = Math.max(1, parseInt(item.cartQty ?? item.qty ?? 1) || 1);
            const moveQ = Math.min(curQ, Math.max(1, parseInt(qInp?.value) || 1));
            picks.push({ idx, item, curQ, moveQ });
        });
        if (picks.length === 0) return diToast('⚠️ សូមធីកជ្រើសរើសមុខទំនិញយ៉ាងតិច ១ មុខ!', true);

        const extracted = [];
        // Remove/reduce in reverse index order to keep indices valid
        picks.sort((a, b) => b.idx - a.idx).forEach(p => {
            const cloned = Object.assign({}, p.item, {
                uid: 'SP_' + Date.now() + '_' + p.idx,
                cartQty: p.moveQ,
                qty: p.moveQ
            });
            extracted.push(cloned);
            if (p.moveQ >= p.curQ) {
                srcInv.items.splice(p.idx, 1);
            } else {
                p.item.cartQty = p.curQ - p.moveQ;
                p.item.qty = p.item.cartQty;
            }
        });

        const srcTbName = srcInv.customerName || srcInv.customer || window.diActiveTableName || '';
        const extractedTotal = Number(extracted.reduce((s, it) => s + diCalcItemLineTotal(it), 0).toFixed(2));

        if (window._diSmMode === 'split') {
            // Create a separate PAID split invoice immediately (NO double stock deduction, NO duplicate kitchen print!)
            const nowTs = Date.now();
            const splitInv = {
                id: diGenOrderId('SPL', nowTs),
                date: new Date(nowTs).toLocaleString('km-KH'),
                timestamp: nowTs,
                paidAt: nowTs,
                customerName: `${srcTbName} (បំបែក)`,
                customer: `${srcTbName} (បំបែក)`,
                seller: window.activeUser?.fullName || window.activeUser?.username || 'POS',
                status: 'paid',
                items: extracted,
                subtotal: extractedTotal,
                totalAmount: extractedTotal,
                total: extractedTotal,
                paidUsd: extractedTotal,
                paidAmount: extractedTotal,
                note: `[${srcTbName}] Split Bill from #${srcInv.id}`
            };
            window.invoices.unshift(splitInv);
            await diPersistInvoices(splitInv);

            if (srcInv.items.length === 0) {
                window.invoices = window.invoices.filter(i => i !== srcInv);
                await diPersistInvoices(null, srcInv.id);
            } else {
                diRecalcInvoiceTotal(srcInv);
                await diPersistInvoices(srcInv);
            }

            document.getElementById('skmDiSplitMoveModal').style.display = 'none';
            window.skmLogRestaurantAction('✂️ បំបែកវិក្កយបត្រ', `${srcTbName} (#${splitInv.id})`, extracted.length || 1, `គិតលុយ $${extractedTotal.toFixed(2)}`);
            diPrintCustomerTableReceipt(splitInv, false, { finalUsd: extractedTotal, receivedUsd: extractedTotal, changeUsd: 0 });
            window.renderDineInCartPanel();
            diToast(`✂️ បានបំបែកគិតលុយ $${extractedTotal.toFixed(2)} រួចរាល់!`);
        } else {
            // Move selected items to another table's open bill
            const dstTbl = document.getElementById('diSmTargetTable')?.value;
            if (!dstTbl) return diToast('⚠️ សូមជ្រើសរើសតុគោលដៅ!', true);
            let dstInv = diGetPrimaryOpenInvoice(dstTbl);
            if (dstInv) {
                if (!Array.isArray(dstInv.items)) dstInv.items = [];
                dstInv.items.push(...extracted);
                diRecalcInvoiceTotal(dstInv);
            } else {
                const nowTs = Date.now();
                dstInv = {
                    id: diGenOrderId('TBL', nowTs),
                    date: new Date(nowTs).toLocaleString('km-KH'),
                    timestamp: nowTs,
                    customerName: dstTbl,
                    customer: dstTbl,
                    seller: window.activeUser?.fullName || window.activeUser?.username || 'POS',
                    status: 'unpaid',
                    isOpenTableBill: true,
                    items: extracted,
                    paidUsd: 0,
                    note: `[${dstTbl}] ផ្ទេរមុខពី ${srcTbName}`
                };
                diRecalcInvoiceTotal(dstInv);
                window.invoices.unshift(dstInv);
            }
            await diPersistInvoices(dstInv);

            if (srcInv.items.length === 0) {
                window.invoices = window.invoices.filter(i => i !== srcInv);
                await diPersistInvoices(null, srcInv.id);
            } else {
                diRecalcInvoiceTotal(srcInv);
                await diPersistInvoices(srcInv);
            }

            await diDispatchDepartmentTickets('move', `${srcTbName} ➔ ${dstTbl}`, extracted, { noteText: `ផ្ទេរ ${extracted.length} មុខពី ${srcTbName} ទៅ ${dstTbl}` });
            window.skmLogRestaurantAction('🔀 ផ្ទេរមុខម្ហូប', `${srcTbName} ➔ ${dstTbl}`, extracted.length || 1, extracted.map(x => `${x.cartQty || 1}x ${x.baseName || x.name}`).join(', '));
            document.getElementById('skmDiSplitMoveModal').style.display = 'none';
            window.renderDineInCartPanel();
            diToast(`🔀 បានផ្ទេរ ${extracted.length} មុខពី "${srcTbName}" ទៅ "${dstTbl}" រួចរាល់!`);
        }
    };

    // -------------------------------------------------------------------------
    // 8. SOLD OUT (86) QUICK MANAGER & RESTAURANT CONFIG MODAL (INDEPENDENT OF TAB 9!)
    // -------------------------------------------------------------------------
    window.openSoldOut86Modal = function() {
        let modal = document.getElementById('skmDiSoldOutModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmDiSoldOutModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '100162';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:560px; width:95%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px; color:#ef4444;">🚫 គ្រប់គ្រងម្ហូបអស់ថ្ងៃនេះ (Sold Out / 86)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmDiSoldOutModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="max-height:74vh; overflow-y:auto;">
                        <div style="display:flex; gap:8px; margin-bottom:10px; flex-wrap:wrap;">
                            <input id="diSoSearch" class="form-control" style="flex:1; min-width:180px;" placeholder="🔍 ស្វែងរកឈ្មោះម្ហូប..." oninput="window.renderSoldOut86List()">
                            <button type="button" class="btn btn-success" style="font-size:12px;" onclick="window.resetAllSoldOut86()">🔄 បើកលក់វិញទាំងអស់</button>
                        </div>
                        <div id="diSoListBody" style="display:flex; flex-direction:column; gap:6px;"></div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }
        window.renderSoldOut86List();
        modal.style.display = 'flex';
    };

    window.renderSoldOut86List = function() {
        const box = document.getElementById('diSoListBody');
        if (!box) return;
        const q = (document.getElementById('diSoSearch')?.value || '').trim().toLowerCase();
        const cfg = diLoadCfg();
        const soldSet = new Set((cfg.soldOutIds || []).map(String));
        const items = (window.inventory || []).filter(p => p && (!q || String(p.name || '').toLowerCase().includes(q) || String(p.category || '').toLowerCase().includes(q)));

        // Show Sold Out items on top for quick visibility
        items.sort((a, b) => (soldSet.has(String(b.id)) ? 1 : 0) - (soldSet.has(String(a.id)) ? 1 : 0));

        box.innerHTML = items.slice(0, 120).map(p => {
            const isOut = soldSet.has(String(p.id));
            const isUnl = window.isRestaurantUnlimitedItem(p);
            return `<div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border-radius:10px; background:${isOut ? 'rgba(239,68,68,0.12)' : 'var(--bg-dark)'}; border:1px solid ${isOut ? 'rgba(239,68,68,0.45)' : 'var(--border)'}; font-size:12.5px;">
                <div>
                    <b>${diEsc(p.name)}</b>
                    <div style="font-size:11px; color:var(--text-muted);">${diEsc(p.category || '-')} • ${isUnl ? '🍳 ម្ហូប (មិនកាត់ស្តុក)' : `📦 ស្តុក: ${p.qty}`}</div>
                </div>
                <button type="button" class="btn ${isOut ? 'btn-success' : 'btn-danger'}" style="padding:5px 10px; font-size:11.5px; white-space:nowrap;" onclick="window.toggleSoldOut86Item('${diEscJsAttr(p.id)}')">
                    ${isOut ? '✅ បើកលក់វិញ' : '🚫 អស់ថ្ងៃនេះ'}
                </button>
            </div>`;
        }).join('') || '<div style="text-align:center; padding:20px; color:var(--text-muted);">មិនមានទំនិញទេ។</div>';
    };

    window.toggleSoldOut86Item = function(prodId) {
        const cfg = diLoadCfg();
        if (!Array.isArray(cfg.soldOutIds)) cfg.soldOutIds = [];
        const idStr = String(prodId);
        const idx = cfg.soldOutIds.indexOf(idStr);
        if (idx >= 0) cfg.soldOutIds.splice(idx, 1);
        else cfg.soldOutIds.push(idStr);
        diSaveCfg(cfg);
        window.renderSoldOut86List();
        diDecoratePosProductCards();
        diToast(idx >= 0 ? '✅ បានបើកលក់មុខម្ហូបនេះវិញ!' : '🚫 បានដាក់ «អស់ថ្ងៃនេះ»!');
    };

    window.resetAllSoldOut86 = function() {
        const cfg = diLoadCfg();
        cfg.soldOutIds = [];
        diSaveCfg(cfg);
        window.renderSoldOut86List();
        diDecoratePosProductCards();
        diToast('🔄 បានបើកលក់មុខម្ហូបទាំងអស់វិញសម្រាប់ថ្ងៃថ្មី!');
    };

    window.openRestaurantConfigModal = function() {
        if (!diIsMgrOrAdmin()) return diToast('⛔ មានតែ Admin ឬ Manager ប៉ុណ្ណោះអាចកំណត់ម៉ូដអាហារដ្ឋានបាន!', true);
        let modal = document.getElementById('skmDiRestCfgModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmDiRestCfgModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '100164';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:620px; width:96%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px; color:#10b981;">⚙️ ការកំណត់ម៉ូដអាហារដ្ឋាន (ដាច់ដោយឡែកពី Tab 9)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmDiRestCfgModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="max-height:76vh; overflow-y:auto; display:flex; flex-direction:column; gap:11px; font-size:12.5px;">
                        <div style="background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.35); border-radius:10px; padding:10px;">
                            <label style="font-weight:900; display:block; margin-bottom:4px;">🍳 របៀបគ្រប់គ្រងស្តុកអាហារដ្ឋាន (Hybrid Stock Mode):</label>
                            <select id="diCfgStockMode" class="form-control" style="width:100%;">
                                <option value="all_except_drinks">🍽️ ម្ហូបទាំងអស់មិនកាត់ស្តុក — កាត់ស្តុកតែភេសជ្ជៈ/ទំនិញកំប៉ុង (ណែនាំសម្រាប់អាហារដ្ឋាន)</option>
                                <option value="by_category">📂 មិនកាត់ស្តុកតែប្រភេទ (Category) ដែលកំណត់ខាងក្រោម</option>
                                <option value="tracked_all">📦 កាត់ស្តុកគ្រប់មុខទំនិញទាំងអស់ (ម៉ូដធម្មតា)</option>
                            </select>
                        </div>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:3px;">🍺 ពាក្យគន្លឹះប្រភេទភេសជ្ជៈ/ទំនិញដែលត្រូវកាត់ស្តុក (ខណ្ឌដោយ ","):</label>
                            <input id="diCfgTrackedDrinks" class="form-control" style="width:100%;">
                        </div>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:3px;">🍳 ពាក្យគន្លឹះប្រភេទម្ហូបមិនកាត់ស្តុក (សម្រាប់ម៉ូដទី ២):</label>
                            <input id="diCfgUnlCats" class="form-control" style="width:100%;">
                        </div>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:3px;">📝 ប៊ូតុងចំណាំរហ័សសម្រាប់ចុងភៅ (Quick Kitchen Tags — ខណ្ឌដោយ ","):</label>
                            <input id="diCfgTags" class="form-control" style="width:100%;">
                        </div>
                        <div style="border:1px solid var(--border); border-radius:10px; padding:10px; background:rgba(56,189,248,0.06);">
                            <div style="font-weight:900; color:#38bdf8; margin-bottom:6px;">🎛️ បិទ/បើកប៊ូតុង Emoji តូចៗលើប្រអប់តុ (ដកធីកបើហាងមិនប្រើ)៖</div>
                            <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:6px; font-size:12px;">
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowPax"> 👥 +ភ្ញៀវ (Pax)</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowRush"> 🔔 រំលឹកផ្ទះបាយ</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowExtras"> 🧊 +ថែម (ទឹកកក/បាយ)</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowMarket"> 🦀 គីឡូ/តម្លៃទីផ្សារ</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowSplit"> ✂️ បំបែក/ផ្ទេរមុខ</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowLog"> 📜 ប្រវត្តិសំបុត្រ</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowComp"> 🆓 ហ្វ្រី $0 (Comp)</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowTags"> 📝 ចំណាំចុងភៅ ១ ចុច</label>
                            </div>
                        </div>

                        <div style="border:1px solid var(--border); border-radius:10px; padding:10px; background:rgba(16,185,129,0.05);">
                            <div style="font-weight:900; color:#10b981; margin-bottom:6px;">🧊 កែ ឬថែមបញ្ជី «+ថែម ១ ចុច» (ឈ្មោះ + តម្លៃ + ផ្នែក/ប្រភេទ)៖</div>
                            <div id="diCfgExtrasTable" style="display:flex; flex-direction:column; gap:5px; margin-bottom:8px;"></div>
                            <div style="display:grid; grid-template-columns:1.5fr 0.7fr 1.1fr auto; gap:5px; align-items:center;">
                                <input id="diNewExtraName" class="form-control" placeholder="ឧ. 🥡 ប្រអប់ខ្ចប់ ឬ 🥚 ពងទា" style="height:34px; font-size:12px;">
                                <input id="diNewExtraPrice" type="number" step="0.05" min="0" value="0.50" class="form-control" placeholder="$" style="height:34px; font-size:12px; text-align:center;">
                                <input id="diNewExtraCat" class="form-control" list="diExtraCatSuggest" value="ម្ហូប" placeholder="ប្រភេទ/ផ្នែក" style="height:34px; font-size:12px;">
                                <datalist id="diExtraCatSuggest"><option value="ម្ហូប"><option value="ភេសជ្ជៈ"><option value="នំ"><option value="គ្រឿងបន្ថែម"></datalist>
                                <button type="button" class="btn btn-primary" style="height:34px; padding:0 10px; font-size:12px;" onclick="window.addDiExtraDraftRow()">➕ ថែម</button>
                            </div>
                            <input type="hidden" id="diCfgExtras">
                        </div>

                        <div style="border:1px dashed rgba(139,92,246,0.5); border-radius:10px; padding:10px; background:rgba(139,92,246,0.08);">
                            <div style="font-weight:900; color:#a855f7; margin-bottom:5px;">📺 ស្ថានីយ៍ Browser តាមផ្នែក (station.html — មិនបាច់តំឡើង App!)</div>
                            <div style="font-size:11.5px; color:var(--text-muted); margin-bottom:7px;">បើកលើទូរស័ព្ទ/Tablet/PC នៅតាមផ្នែកនីមួយៗ (មានសំឡេងកណ្តឹង + ព្រីនអូតូតាម USB ឬ Bluetooth 58/80mm)៖</div>
                            <div id="diCfgStationLinks" style="display:flex; flex-wrap:wrap; gap:6px;"></div>
                        </div>
                        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px;">
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:3px;">⏱️ ថ្លៃបន្ទប់ VIP ($/ម៉ោង):</label>
                                <input id="diCfgVipRate" type="number" step="0.5" min="0" class="form-control" style="width:100%;">
                            </div>
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:3px;">ការគិតម៉ោង VIP:</label>
                                <select id="diCfgVipRound" class="form-control" style="width:100%;">
                                    <option value="15min">បង្គត់រៀងរាល់ 15 នាទី</option>
                                    <option value="hour_up">បង្គត់ឡើងពេញ ១ ម៉ោង</option>
                                    <option value="exact">គិតតាមនាទីជាក់ស្តែង</option>
                                </select>
                            </div>
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:3px;">💼 ថ្លៃសេវាកម្ម (Service %):</label>
                                <input id="diCfgServicePct" type="number" step="1" min="0" max="50" class="form-control" style="width:100%;">
                            </div>
                        </div>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:3px;">🚪 ពាក្យគន្លឹះឈ្មោះតុ/ជាន់ VIP ដែលគិតម៉ោង:</label>
                            <input id="diCfgVipKw" class="form-control" style="width:100%;">
                        </div>
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
                            <input type="checkbox" id="diCfgDrinkRetPw">
                            <span>🔐 ទាមទារលេខកូដសម្ងាត់ពេលចុច «🍺 សងភេសជ្ជៈមិនទាន់គាស់»</span>
                        </label>
                        <div id="diCfgAdminPinRow" style="display:none; justify-content:space-between; align-items:center; gap:8px; padding:9px 10px; border-radius:10px; background:rgba(245,158,11,0.1); border:1px dashed rgba(245,158,11,0.45);">
                            <div><b>🔑 លេខកូដសម្ងាត់លុប / បោះបង់ (Admin Only)</b><div style="font-size:11px; color:var(--text-muted);">បុគ្គលិកមិនអាចកែបានទេ — ត្រូវវាយកូដនេះទើបលុប ឬបោះបង់ចេញ</div></div>
                            <button type="button" class="btn btn-warning" style="padding:6px 11px; font-size:12px; white-space:nowrap;" onclick="if(typeof window.openDeleteCodeSettingsModal==='function') window.openDeleteCodeSettingsModal()">🔑 កែលេខកូដ</button>
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
                            <button type="button" class="btn btn-success" style="flex:2; padding:10px;" onclick="window.saveRestaurantConfigForm()">💾 រក្សាទុកការកំណត់</button>
                            <button type="button" class="btn btn-outline" style="flex:1;" onclick="window.exportRestaurantConfigJson()">📥 Backup JSON</button>
                            <button type="button" class="btn btn-outline" style="flex:1;" onclick="window.importRestaurantConfigJson()">📤 Restore</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        const cfg = diLoadCfg();
        document.getElementById('diCfgStockMode').value = cfg.stockMode || 'all_except_drinks';
        document.getElementById('diCfgTrackedDrinks').value = cfg.trackedDrinkCategories || '';
        document.getElementById('diCfgUnlCats').value = cfg.unlimitedCategories || '';
        document.getElementById('diCfgTags').value = cfg.quickKitchenTags || '';
        document.getElementById('diCfgExtras').value = cfg.quickExtrasList || '';
        document.getElementById('diCfgShowPax').checked = cfg.showBtnPax !== false;
        document.getElementById('diCfgShowRush').checked = cfg.showBtnRush !== false;
        document.getElementById('diCfgShowExtras').checked = cfg.showBtnExtras !== false;
        document.getElementById('diCfgShowMarket').checked = cfg.showBtnMarket !== false;
        document.getElementById('diCfgShowSplit').checked = cfg.showBtnSplit !== false;
        document.getElementById('diCfgShowLog').checked = cfg.showBtnLog !== false;
        document.getElementById('diCfgShowComp').checked = cfg.showBtnComp !== false;
        document.getElementById('diCfgShowTags').checked = cfg.showQuickTags !== false;
        window._diDraftExtrasArr = diParseExtrasList(cfg.quickExtrasList);
        window.renderDiExtrasConfigTable();
        window.renderDiStationLaunchLinks();
        document.getElementById('diCfgVipRate').value = cfg.vipHourlyRate ?? 5;
        document.getElementById('diCfgVipRound').value = cfg.vipRounding || '15min';
        document.getElementById('diCfgServicePct').value = cfg.defaultServiceChargePct ?? 0;
        document.getElementById('diCfgVipKw').value = cfg.vipKeywords || 'VIP, KTV, បន្ទប់';
        document.getElementById('diCfgDrinkRetPw').checked = Boolean(cfg.requirePwForDrinkReturn);
        const pinRow = document.getElementById('diCfgAdminPinRow');
        if (pinRow) pinRow.style.display = (String(window.currentRole || window.activeUser?.role || '').toLowerCase() === 'admin' && typeof window.openDeleteCodeSettingsModal === 'function') ? 'flex' : 'none';
        modal.style.display = 'flex';
    };

    window.renderDiExtrasConfigTable = function() {
        const box = document.getElementById('diCfgExtrasTable');
        if (!box) return;
        const arr = Array.isArray(window._diDraftExtrasArr) ? window._diDraftExtrasArr : [];
        const hiddenInp = document.getElementById('diCfgExtras');
        if (hiddenInp) hiddenInp.value = diSerializeExtrasList(arr);
        if (!arr.length) {
            box.innerHTML = '<div style="font-size:11.5px; color:var(--text-muted); padding:4px;">មិនទាន់មានមុខបន្ថែមទេ — វាយខាងក្រោមរួចចុច ➕ ថែម</div>';
            return;
        }
        box.innerHTML = arr.map((ex, i) => `
            <div style="display:grid; grid-template-columns:1.5fr 0.7fr 1.1fr auto; gap:5px; align-items:center;">
                <input class="form-control" value="${diEsc(ex.name)}" style="height:30px; font-size:12px;" onchange="window._diDraftExtrasArr[${i}].name=this.value.trim(); document.getElementById('diCfgExtras').value=window._diSerializeExtras();">
                <input type="number" step="0.05" min="0" class="form-control" value="${Number(ex.price || 0).toFixed(2)}" style="height:30px; font-size:12px; text-align:center;" onchange="window._diDraftExtrasArr[${i}].price=Math.max(0,parseFloat(this.value)||0); document.getElementById('diCfgExtras').value=window._diSerializeExtras();">
                <input class="form-control" list="diExtraCatSuggest" value="${diEsc(ex.category || 'គ្រឿងបន្ថែម')}" style="height:30px; font-size:12px;" onchange="window._diDraftExtrasArr[${i}].category=this.value.trim()||'គ្រឿងបន្ថែម'; document.getElementById('diCfgExtras').value=window._diSerializeExtras();">
                <button type="button" class="btn btn-danger" style="height:30px; padding:0 8px; font-size:11px;" onclick="window.removeDiExtraDraftRow(${i})">🗑️</button>
            </div>`).join('');
    };
    window._diSerializeExtras = () => diSerializeExtrasList(window._diDraftExtrasArr || []);

    window.addDiExtraDraftRow = function() {
        const nm = (document.getElementById('diNewExtraName')?.value || '').trim();
        const pr = Math.max(0, parseFloat(document.getElementById('diNewExtraPrice')?.value) || 0);
        const ct = (document.getElementById('diNewExtraCat')?.value || 'គ្រឿងបន្ថែម').trim() || 'គ្រឿងបន្ថែម';
        if (!nm) return diToast('⚠️ សូមវាយឈ្មោះរបស់បន្ថែម!', true);
        if (!Array.isArray(window._diDraftExtrasArr)) window._diDraftExtrasArr = [];
        window._diDraftExtrasArr.push({ name: nm, price: pr, category: ct });
        document.getElementById('diNewExtraName').value = '';
        window.renderDiExtrasConfigTable();
    };

    window.removeDiExtraDraftRow = function(idx) {
        if (!Array.isArray(window._diDraftExtrasArr)) return;
        window._diDraftExtrasArr.splice(idx, 1);
        window.renderDiExtrasConfigTable();
    };

    window.renderDiStationLaunchLinks = function() {
        const box = document.getElementById('diCfgStationLinks');
        if (!box) return;
        const br = diGetBranch();
        const depts = Array.isArray(window.sysSettings?.deptPrinters) ? window.sysSettings.deptPrinters.filter(p => p && p.name) : [];
        const links = [
            { id: 'all', label: '📺 គ្រប់ផ្នែក (All)' },
            ...depts.map(d => ({ id: d.id, label: '🖨️ ' + d.name }))
        ];
        if (depts.length === 0) {
            links.push(
                { id: 'kitchen', label: '👨‍🍳 ចុងភៅ (Kitchen)' },
                { id: 'drinks', label: '🧋 ផ្នែកទឹក (Bar/Drinks)' },
                { id: 'bakery', label: '🥐 ផ្នែកនំ (Bakery)' }
            );
        }
        box.innerHTML = links.map(l => {
            const url = `station.html?branch=${encodeURIComponent(br)}&dept=${encodeURIComponent(l.id)}`;
            return `<button type="button" class="btn btn-outline" style="padding:5px 9px; font-size:11.5px; border-color:#8b5cf6; color:#a855f7;" onclick="window.open('${diEscJsAttr(url)}','_blank')">${diEsc(l.label)}</button>`;
        }).join('');
    };

    window.saveRestaurantConfigForm = function() {
        const cur = diLoadCfg();
        const extrasStr = Array.isArray(window._diDraftExtrasArr) ? diSerializeExtrasList(window._diDraftExtrasArr) : (document.getElementById('diCfgExtras')?.value || '').trim();
        const next = Object.assign({}, cur, {
            stockMode: document.getElementById('diCfgStockMode').value,
            trackedDrinkCategories: document.getElementById('diCfgTrackedDrinks').value.trim(),
            unlimitedCategories: document.getElementById('diCfgUnlCats').value.trim(),
            quickKitchenTags: document.getElementById('diCfgTags').value.trim(),
            quickExtrasList: extrasStr,
            vipHourlyRate: Math.max(0, parseFloat(document.getElementById('diCfgVipRate').value) || 0),
            vipRounding: document.getElementById('diCfgVipRound').value,
            defaultServiceChargePct: Math.max(0, Math.min(50, parseFloat(document.getElementById('diCfgServicePct').value) || 0)),
            vipKeywords: document.getElementById('diCfgVipKw').value.trim(),
            requirePwForDrinkReturn: Boolean(document.getElementById('diCfgDrinkRetPw').checked),
            showBtnPax: Boolean(document.getElementById('diCfgShowPax')?.checked),
            showBtnRush: Boolean(document.getElementById('diCfgShowRush')?.checked),
            showBtnExtras: Boolean(document.getElementById('diCfgShowExtras')?.checked),
            showBtnMarket: Boolean(document.getElementById('diCfgShowMarket')?.checked),
            showBtnSplit: Boolean(document.getElementById('diCfgShowSplit')?.checked),
            showBtnLog: Boolean(document.getElementById('diCfgShowLog')?.checked),
            showBtnComp: Boolean(document.getElementById('diCfgShowComp')?.checked),
            showQuickTags: Boolean(document.getElementById('diCfgShowTags')?.checked)
        });
        diSaveCfg(next);
        document.getElementById('skmDiRestCfgModal').style.display = 'none';
        window.renderDineInCartPanel();
        diDecoratePosProductCards();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
        diToast('✅ រក្សាទុកការកំណត់អាហារដ្ឋានជោគជ័យ (0 Bytes Supabase Egress)!');
    };

    window.exportRestaurantConfigJson = function() {
        const blob = new Blob([JSON.stringify(diLoadCfg(), null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `SKM_Restaurant_Config_${diGetBranch()}.json`;
        a.click();
    };

    window.importRestaurantConfigJson = function() {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.json';
        inp.onchange = (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const rd = new FileReader();
            rd.onload = () => {
                try {
                    const parsed = JSON.parse(rd.result);
                    diSaveCfg(Object.assign({}, DEFAULT_RESTAURANT_CFG, parsed));
                    window.openRestaurantConfigModal();
                    diToast('✅ បាន Restore ការកំណត់អាហារដ្ឋានជោគជ័យ!');
                } catch (err) { diToast('❌ ឯកសារ JSON មិនត្រឹមត្រូវ!', true); }
            };
            rd.readAsText(f);
        };
        inp.click();
    };

    // -------------------------------------------------------------------------
    // 9. PRE-BILL & FINAL TABLE SETTLEMENT (WITH SERVICE CHARGE % + VIP FEE + KHQR)
    // -------------------------------------------------------------------------
    window.printOpenTablePreBill = function(tbNameOverride) {
        try {
            const tbName = tbNameOverride || window.diActiveTableName || document.getElementById('posTableSelect')?.value || document.getElementById('posCustomerName')?.value || '';
            const inv = diGetPrimaryOpenInvoice(tbName);
            if (!inv || !Array.isArray(inv.items) || inv.items.length === 0) {
                return diToast('⚠️ តុនេះមិនទាន់មានមុខទំនិញក្នុងវិក្កយបត្រទេ!', true);
            }
            const cfg = diLoadCfg();
            const svcPct = Math.max(0, Number(cfg.defaultServiceChargePct || 0));
            const sub = (inv.items || []).reduce((s, it) => s + diCalcItemLineTotal(it), 0);
            const svcUsd = Number((sub * svcPct / 100).toFixed(2));
            diToast(`🧾 កំពុងបើកព្រីន Pre-Bill សម្រាប់ ${tbName}...`);
            diPrintCustomerTableReceipt(inv, true, { svcPct, svcUsd, finalUsd: Number((sub + svcUsd).toFixed(2)) });
        } catch (err) {
            console.error('[SKM Pre-Bill Error]', err);
            diToast('❌ មានបញ្ហាព្រីន Pre-Bill: ' + (err?.message || err), true);
        }
    };

    function diPrintCustomerTableReceipt(inv, isPreBill = false, payMeta = {}) {
        const br = diGetBranch();
        const sys = window.sysSettings || {};
        const shop = localStorage.getItem(`ks2_${br}_shop_name`) || window.shopName || 'SKM STORE';
        const phone = localStorage.getItem(`ks2_${br}_shop_phone`) || window.shopPhone || '';
        const addr = localStorage.getItem(`ks2_${br}_shop_address`) || window.shopAddress || '';
        const logo = localStorage.getItem(`ks2_${br}_shop_logo`) || sys.shopLogo || '';
        const rate = window.cartRate || parseFloat(document.getElementById('globalExchangeRate')?.value) || 4000;
        const paperMm = (typeof window.getActiveReceiptConfig === 'function' ? Number(window.getActiveReceiptConfig().paperMm) : 0) || parseFloat(sys.customReceiptConfig?.paperMm) || (sys.receiptSize === '58mm' ? 57 : 80);

        const subtotal = (inv.items || []).reduce((s, it) => s + diCalcItemLineTotal(it), 0);
        const discUsd = Number(payMeta.discUsd ?? inv.discountUsd ?? 0) || 0;
        const svcPct = Number(payMeta.svcPct ?? inv.serviceChargePct ?? 0) || 0;
        const svcUsd = Number(payMeta.svcUsd ?? inv.serviceChargeUsd ?? 0) || 0;
        const finalUsd = Math.max(0, Number(payMeta.finalUsd ?? inv.totalAmount ?? (subtotal - discUsd + svcUsd)) || 0);
        const finalKhr = Math.round(finalUsd * rate);

        let qrSrc = '';
        if (sys.bakongId && navigator.onLine && typeof window.getBakongQrImageUrl === 'function') {
            qrSrc = window.getBakongQrImageUrl(sys.bakongId, sys.bakongName || shop, finalUsd, 'USD');
        } else {
            qrSrc = sys.menuQR || localStorage.getItem(`ks2_${br}_shop_qr`) || window.shopQR || '';
        }

        const rowsHtml = (inv.items || []).map(it => {
            const q = it.cartQty || it.qty || 1;
            const lt = diCalcItemLineTotal(it);
            const mTag = (it.isTakeaway || it.orderMode === 'takeaway') ? ' <b>[🛍️ ខ្ចប់]</b>' : (it.orderMode === 'delivery' ? ' <b>[🛵 ដឹក]</b>' : '');
            const noteLine = it.kitchenNote ? `<div style="font-size:10.5px; color:#333; margin-top:1px;">📝 ${diEsc(it.kitchenNote)}</div>` : '';
            return `<tr>
                <td style="padding:4px 0;">${diEsc(it.name)}${mTag}${noteLine}</td>
                <td style="text-align:center;padding:4px 4px;vertical-align:top;">${q}</td>
                <td style="text-align:right;padding:4px 0;font-weight:700;vertical-align:top;">$${lt.toFixed(2)}</td>
            </tr>`;
        }).join('');

        const titleTxt = isPreBill ? '🧾 វិក្កយបត្របណ្តោះអាសន្ន (PRE-BILL)' : '🧾 វិក្កយបត្រទូទាត់រួច (RECEIPT)';
        const footerTxt = sys.receiptFooter || 'សូមអរគុណ! សូមអញ្ជើញមកម្តងទៀត។';

        const htmlBody = `<div style="font-family:'Battambang','Kantumruy Pro',sans-serif;color:#000;font-size:12px;">
            <div style="text-align:center;margin-bottom:8px;">
                ${logo ? `<img src="${logo}" style="width:72px;height:72px;object-fit:${(sys.logoShape === 'circle') ? 'cover' : 'contain'};border-radius:${(sys.logoShape === 'circle') ? '50%' : '8px'};margin-bottom:4px;">` : ''}
                <div style="font-size:16px;font-weight:900;">${diEsc(shop)}</div>
                ${phone ? `<div style="font-size:11px;">📞 ${diEsc(phone)}</div>` : ''}
                ${addr ? `<div style="font-size:10.5px;">${diEsc(addr)}</div>` : ''}
                <div style="font-weight:900;margin-top:6px;padding:3px 0;border-top:1px dashed #000;border-bottom:1px dashed #000;">${titleTxt}</div>
            </div>
            <div style="font-size:11.5px;margin-bottom:6px;">
                <div><b>តុ៖</b> ${diEsc(inv.customerName || '-')} | <b>លេខ៖</b> #${diEsc(inv.id)}</div>
                ${inv.note ? `<div><b>ប្រភេទ៖</b> ${diEsc(inv.note)}</div>` : ''}
                <div><b>ថ្ងៃម៉ោង៖</b> ${new Date().toLocaleString('km-KH')}</div>
            </div>
            <table style="width:100%;border-collapse:collapse;border-top:1px dashed #000;border-bottom:1px dashed #000;font-size:12px;">
                <thead><tr><th style="text-align:left;padding:4px 0;">ទំនិញ</th><th style="text-align:center;padding:4px;">ចំនួន</th><th style="text-align:right;padding:4px 0;">សរុប</th></tr></thead>
                <tbody>${rowsHtml}</tbody>
            </table>
            <div style="margin-top:8px;font-size:12.5px;">
                ${(discUsd > 0 || svcUsd > 0) ? `<div style="display:flex;justify-content:space-between;"><span>សរុបដើម:</span><span>$${subtotal.toFixed(2)}</span></div>` : ''}
                ${discUsd > 0 ? `<div style="display:flex;justify-content:space-between;"><span>បញ្ចុះតម្លៃ:</span><span>-$${discUsd.toFixed(2)}</span></div>` : ''}
                ${svcUsd > 0 ? `<div style="display:flex;justify-content:space-between;"><span>ថ្លៃសេវាកម្ម (${svcPct}%):</span><span>+$${svcUsd.toFixed(2)}</span></div>` : ''}
                <div style="display:flex;justify-content:space-between;font-size:15px;font-weight:900;margin-top:4px;">
                    <span>សរុបត្រូវបង់:</span><span>$${finalUsd.toFixed(2)}</span>
                </div>
                <div style="display:flex;justify-content:space-between;font-size:12px;color:#333;">
                    <span>គិតជារៀល (${rate} ៛/$):</span><b>${finalKhr.toLocaleString()} ៛</b>
                </div>
                ${!isPreBill && (payMeta.payLabel || inv.paymentMethod) ? `
                <div style="display:flex;justify-content:space-between;margin-top:4px;border-top:1px dashed #000;padding-top:4px;"><span>វិធីទូទាត់:</span><b>${diEsc(payMeta.payLabel || inv.paymentMethod)}</b></div>` : ''}
                ${!isPreBill && payMeta.receivedUsd != null ? `
                <div style="display:flex;justify-content:space-between;margin-top:2px;"><span>ប្រាក់ទទួល:</span><span>$${Number(payMeta.receivedUsd).toFixed(2)}</span></div>
                <div style="display:flex;justify-content:space-between;"><span>ប្រាក់អាប់:</span><b>$${Number(payMeta.changeUsd || 0).toFixed(2)} (${Math.round(Number(payMeta.changeUsd || 0) * rate).toLocaleString()} ៛)</b></div>` : ''}
            </div>
            ${qrSrc && isPreBill ? `<div style="text-align:center;margin-top:10px;"><div style="font-size:11px;font-weight:700;margin-bottom:3px;">📱 ស្កេន KHQR ដើម្បីទូទាត់</div><img src="${qrSrc}" style="width:140px;height:140px;object-fit:contain;"></div>` : ''}
            <div style="text-align:center;margin-top:10px;font-size:11px;border-top:1px dashed #000;padding-top:6px;">${diEsc(footerTxt)}</div>
        </div>`;

        if (window.SKMDesktopBridge && typeof window.SKMDesktopBridge.printSilentHtml === 'function' && sys.silentPrintMode === 'desktop_silent') {
            window.SKMDesktopBridge.printSilentHtml({
                html: htmlBody,
                deviceName: String(sys.cashierWinPrinter || '').trim(),
                paperMm,
                title: titleTxt
            }).catch(() => {});
            return;
        }

        // Popup-Free Hidden Iframe Print Engine (waits for QR/Fonts & works silently with Chrome --kiosk-printing)
        diPrintViaHiddenIframe(htmlBody, paperMm, titleTxt, { isPaid: !isPreBill });
    }

    window.openDineInTableSettlementModal = async function(tbNameOverride) {
        try {
        const tbName = (tbNameOverride || window.diActiveTableName || document.getElementById('posTableSelect')?.value || document.getElementById('posCustomerName')?.value || '').trim();
        if (!tbName) return diToast('⚠️ សូមជ្រើសរើសតុជាមុនសិន!', true);

        if (Array.isArray(window.cart) && window.cart.length > 0) {
            if (await diConfirm({ title: '👨‍🍳 មានមុខថ្មីមិនទាន់បញ្ជូន', message: `កន្ត្រកនៅមានមុខទំនិញថ្មី ${window.cart.length} មុខដែលមិនទាន់បញ្ជូន។\nតើចង់បូកបញ្ចូល & បញ្ជូនទៅផ្ទះបាយសិន រួចបន្តគិតលុយទេ?`, okText: '👨‍🍳 បញ្ជូន & បន្តគិតលុយ' })) {
                await window.sendNewItemsToKitchenForActiveTable();
            }
        }

        const inv = diGetPrimaryOpenInvoice(tbName);
        if (!inv || !Array.isArray(inv.items) || inv.items.length === 0) {
            return diToast('⚠️ តុនេះមិនទាន់មានមុខទំនិញសម្រាប់គិតលុយទេ!', true);
        }

        // Offer to auto-include VIP room fee if VIP table hasn't added it yet
        const vipInfo = diCalcVipTimerInfo(inv, tbName);
        if (vipInfo && !inv.items.some(x => x && x._isVipRoomFee)) {
            if (await diConfirm({ title: '⏱️ គិតថ្លៃបន្ទប់ VIP', message: `បន្ទប់ ${tbName} បានប្រើអស់ ${vipInfo.label} (ថ្លៃបន្ទប់ $${vipInfo.feeUsd.toFixed(2)})។\nតើចង់បូកថ្លៃបន្ទប់ចូលវិក្កយបត្រឥឡូវនេះទេ?`, okText: '⏱️ បូកថ្លៃបន្ទប់' })) {
                await window.addVipHourlyFeeToOpenBill();
            }
        }

        let modal = document.getElementById('skmDineInSettleModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmDineInSettleModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '100160';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:480px; width:95%;">
                    <div class="modal-header">
                        <h2 id="diSettleTitle" style="font-size:18px; color:var(--success);">💰 គិតលុយបិទតុ (Table Checkout)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmDineInSettleModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:10px;">
                        <input type="hidden" id="diSettleInvId">
                        <div id="diSettleSummary" style="background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.35); border-radius:12px; padding:12px; text-align:center;"></div>
                        <div style="display:grid; grid-template-columns:1.2fr 0.8fr; gap:8px;">
                            <div style="display:flex; gap:5px; align-items:center;">
                                <label style="font-size:11.5px; font-weight:800; white-space:nowrap;">🏷️ បញ្ចុះ:</label>
                                <input type="number" id="diSettleDiscVal" class="form-control" min="0" step="0.01" value="0" style="flex:1; text-align:center; font-weight:800;" oninput="window.recalcDineInSettle()">
                                <select id="diSettleDiscType" class="form-control" style="width:58px; font-weight:800;" onchange="window.recalcDineInSettle()">
                                    <option value="%">%</option>
                                    <option value="$">$</option>
                                </select>
                            </div>
                            <div style="display:flex; gap:5px; align-items:center;">
                                <label style="font-size:11.5px; font-weight:800; white-space:nowrap;">💼 សេវា%:</label>
                                <input type="number" id="diSettleSvcPct" class="form-control" min="0" max="50" step="1" value="0" style="flex:1; text-align:center; font-weight:800;" oninput="window.recalcDineInSettle()">
                            </div>
                        </div>
                        <div>
                            <div style="font-size:11.5px; font-weight:800; color:var(--text-muted); margin-bottom:5px;">💳 វិធីទូទាត់ប្រាក់ (Payment Method):</div>
                            <div id="diSettlePayBar" style="display:grid; grid-template-columns:repeat(5,1fr); gap:5px;">
                                <button type="button" class="btn btn-primary di-pm-btn" data-pm="cash" style="padding:6px 2px; font-size:11px; justify-content:center;" onclick="window.selectDiSettlePayMethod('cash')">💵 សាច់ប្រាក់</button>
                                <button type="button" class="btn btn-outline di-pm-btn" data-pm="aba" style="padding:6px 2px; font-size:11px; justify-content:center;" onclick="window.selectDiSettlePayMethod('aba')">📱 ABA</button>
                                <button type="button" class="btn btn-outline di-pm-btn" data-pm="acleda" style="padding:6px 2px; font-size:11px; justify-content:center;" onclick="window.selectDiSettlePayMethod('acleda')">🏦 ACLEDA</button>
                                <button type="button" class="btn btn-outline di-pm-btn" data-pm="card" style="padding:6px 2px; font-size:11px; justify-content:center;" onclick="window.selectDiSettlePayMethod('card')">💳 Card</button>
                                <button type="button" class="btn btn-outline di-pm-btn" data-pm="split" style="padding:6px 2px; font-size:11px; justify-content:center;" onclick="window.selectDiSettlePayMethod('split')">⚖️ បំបែក</button>
                            </div>
                        </div>
                        <div id="diSettleSplitBox" style="display:none; grid-template-columns:1fr 1fr 0.9fr; gap:6px; background:rgba(56,189,248,0.08); border:1px dashed rgba(56,189,248,0.45); border-radius:10px; padding:8px;">
                            <div><label style="font-size:11px; font-weight:800; display:block;">💵 សាច់ប្រាក់ ($):</label><input type="number" id="diSplitCashUsd" class="form-control" step="0.01" min="0" style="width:100%; text-align:center; font-weight:800;" oninput="window.syncDiSplitInputs('cash')"></div>
                            <div><label style="font-size:11px; font-weight:800; display:block;">📱 ធនាគារ ($):</label><input type="number" id="diSplitBankUsd" class="form-control" step="0.01" min="0" style="width:100%; text-align:center; font-weight:800;" oninput="window.syncDiSplitInputs('bank')"></div>
                            <div><label style="font-size:11px; font-weight:800; display:block;">ធនាគារ:</label><select id="diSplitBankName" class="form-control" style="width:100%; font-size:12px;" onchange="window.recalcDineInSettle()"><option value="ABA">ABA</option><option value="ACLEDA">ACLEDA</option><option value="Wing">Wing</option><option value="Card">Card</option></select></div>
                        </div>
                        <div id="diSettleQrWrap" style="text-align:center; display:none;">
                            <img id="diSettleQrImg" src="" style="width:136px; height:136px; object-fit:contain; background:#fff; padding:4px; border-radius:10px; border:2px solid var(--success);">
                        </div>
                        <div id="diSettleCashInputsRow" style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                            <div>
                                <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">ប្រាក់ទទួល ($):</label>
                                <input type="number" id="diSettleRecUsd" class="form-control" step="0.01" placeholder="0.00" style="width:100%; font-size:18px; font-weight:900; text-align:center;" oninput="window.recalcDineInSettle()" onkeydown="if(event.key==='Enter') window.confirmDineInTablePayment()">
                            </div>
                            <div>
                                <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">ប្រាក់ទទួល (៛):</label>
                                <input type="number" id="diSettleRecKhr" class="form-control" step="100" placeholder="0" style="width:100%; font-size:18px; font-weight:900; text-align:center;" oninput="window.recalcDineInSettle()" onkeydown="if(event.key==='Enter') window.confirmDineInTablePayment()">
                            </div>
                        </div>
                        <div id="diSettleChangeBox" style="background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.35); border-radius:10px; padding:9px; text-align:center; font-weight:900; font-size:15px; color:#f59e0b;">ប្រាក់អាប់: $0.00 | 0 ៛</div>
                        <div style="display:flex; gap:8px;">
                            <button type="button" class="btn btn-outline" style="flex:1;" onclick="window.printOpenTablePreBill()">🧾 Pre-Bill</button>
                            <button type="button" class="btn btn-success" style="flex:2; padding:11px; font-size:15px;" onclick="window.confirmDineInTablePayment()">✅ បញ្ជាក់គិតលុយ & បិទតុ</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        const cfg = diLoadCfg();
        document.getElementById('diSettleInvId').value = inv.id;
        document.getElementById('diSettleTitle').innerText = `💰 គិតលុយបិទតុ — ${tbName}`;
        document.getElementById('diSettleDiscVal').value = '0';
        document.getElementById('diSettleSvcPct').value = String(cfg.defaultServiceChargePct || 0);
        document.getElementById('diSettleRecUsd').value = '';
        document.getElementById('diSettleRecKhr').value = '';
        window._diSettlePayMethod = 'cash';
        window.selectDiSettlePayMethod('cash', true);
        window.recalcDineInSettle();
        modal.style.setProperty('display', 'flex', 'important');
        setTimeout(() => document.getElementById('diSettleRecUsd')?.focus(), 70);
        } catch (err) {
            console.error('[SKM Settle Modal Error]', err);
            diToast('❌ មានបញ្ហាបើកផ្ទាំងបិទតុ: ' + (err?.message || err), true);
        }
    };

    window._diSettlePayMethod = 'cash';
    window._diSettleLastFinalUsd = 0;

    window.selectDiSettlePayMethod = function(pm, silent = false) {
        window._diSettlePayMethod = pm || 'cash';
        document.querySelectorAll('#diSettlePayBar .di-pm-btn').forEach(b => {
            const active = b.getAttribute('data-pm') === window._diSettlePayMethod;
            b.className = active ? 'btn btn-primary di-pm-btn' : 'btn btn-outline di-pm-btn';
        });
        const splitBox = document.getElementById('diSettleSplitBox');
        const cashRow = document.getElementById('diSettleCashInputsRow');
        if (splitBox) splitBox.style.display = pm === 'split' ? 'grid' : 'none';
        if (cashRow) cashRow.style.display = pm === 'cash' ? 'grid' : 'none';
        if (pm === 'split') {
            const tot = Number(window._diSettleLastFinalUsd || 0);
            const half = Number((tot / 2).toFixed(2));
            const cEl = document.getElementById('diSplitCashUsd');
            const bEl = document.getElementById('diSplitBankUsd');
            if (cEl) cEl.value = half.toFixed(2);
            if (bEl) bEl.value = Math.max(0, tot - half).toFixed(2);
        }
        if (!silent) window.recalcDineInSettle();
    };

    window.syncDiSplitInputs = function(changedSide) {
        const tot = Number(window._diSettleLastFinalUsd || 0);
        const cEl = document.getElementById('diSplitCashUsd');
        const bEl = document.getElementById('diSplitBankUsd');
        if (!cEl || !bEl) return;
        if (changedSide === 'cash') {
            const cVal = Math.max(0, parseFloat(cEl.value) || 0);
            bEl.value = Math.max(0, Number((tot - cVal).toFixed(2))).toFixed(2);
        } else {
            const bVal = Math.max(0, parseFloat(bEl.value) || 0);
            cEl.value = Math.max(0, Number((tot - bVal).toFixed(2))).toFixed(2);
        }
        window.recalcDineInSettle();
    };

    window.recalcDineInSettle = function() {
        const invId = document.getElementById('diSettleInvId')?.value;
        const inv = (window.invoices || []).find(i => i && String(i.id) === String(invId));
        if (!inv) return;
        const rate = window.cartRate || parseFloat(document.getElementById('globalExchangeRate')?.value) || 4000;
        const subtotal = (inv.items || []).reduce((s, it) => s + diCalcItemLineTotal(it), 0);
        const dv = Math.max(0, parseFloat(document.getElementById('diSettleDiscVal')?.value) || 0);
        const dt = document.getElementById('diSettleDiscType')?.value || '%';
        const discUsd = dt === '$' ? Math.min(subtotal, dv) : Number((subtotal * Math.min(100, dv) / 100).toFixed(2));
        const afterDisc = Math.max(0, subtotal - discUsd);
        const svcPct = Math.max(0, Math.min(50, parseFloat(document.getElementById('diSettleSvcPct')?.value) || 0));
        const svcUsd = Number((afterDisc * svcPct / 100).toFixed(2));
        const finalUsd = Math.max(0, Number((afterDisc + svcUsd).toFixed(2)));
        const finalKhr = Math.round(finalUsd * rate);
        window._diSettleLastFinalUsd = finalUsd;

        const sumEl = document.getElementById('diSettleSummary');
        if (sumEl) {
            sumEl.innerHTML = `<div style="font-size:12px; color:var(--text-muted);">សរុបមុខទំនិញ ${(inv.items || []).length} មុខ (#${diEsc(inv.id)})${svcUsd > 0 ? ` • សេវា +$${svcUsd.toFixed(2)}` : ''}</div>
                <div style="font-size:28px; font-weight:900; color:var(--success); margin:2px 0;">$${finalUsd.toFixed(2)}</div>
                <div style="font-size:13px; color:var(--text-muted); font-weight:700;">${finalKhr.toLocaleString()} ៛</div>`;
        }

        const br = diGetBranch();
        const sys = window.sysSettings || {};
        const qrWrap = document.getElementById('diSettleQrWrap');
        const qrImg = document.getElementById('diSettleQrImg');
        let qrSrc = '';
        if (sys.bakongId && navigator.onLine && typeof window.getBakongQrImageUrl === 'function') {
            qrSrc = window.getBakongQrImageUrl(sys.bakongId, sys.bakongName || window.shopName || 'SKM', finalUsd, 'USD');
        } else {
            qrSrc = sys.menuQR || localStorage.getItem(`ks2_${br}_shop_qr`) || window.shopQR || '';
        }
        if (qrWrap && qrImg) {
            if (qrSrc) { qrImg.src = qrSrc; qrWrap.style.display = 'block'; }
            else qrWrap.style.display = 'none';
        }

        const pm = window._diSettlePayMethod || 'cash';
        const changeEl = document.getElementById('diSettleChangeBox');
        if (changeEl) {
            if (pm === 'split') {
                const sc = Math.max(0, parseFloat(document.getElementById('diSplitCashUsd')?.value) || 0);
                const sb = Math.max(0, parseFloat(document.getElementById('diSplitBankUsd')?.value) || 0);
                const sBank = document.getElementById('diSplitBankName')?.value || 'ABA';
                const sumSplit = sc + sb;
                if (sumSplit + 0.005 < finalUsd) {
                    changeEl.style.color = '#ef4444';
                    changeEl.innerText = `⚠️ បំបែកលុយនៅខ្វះ: $${(finalUsd - sumSplit).toFixed(2)}`;
                } else {
                    changeEl.style.color = '#10b981';
                    changeEl.innerText = `⚖️ សាច់ប្រាក់ $${sc.toFixed(2)} + ${sBank} $${sb.toFixed(2)} (គ្រប់ $${finalUsd.toFixed(2)})`;
                }
            } else if (pm !== 'cash') {
                const lbls = { aba: 'ABA / KHQR', acleda: 'ACLEDA', card: 'Card / POS' };
                changeEl.style.color = '#10b981';
                changeEl.innerText = `✅ ទូទាត់តាម ${lbls[pm] || pm} ពេញចំនួន $${finalUsd.toFixed(2)}`;
            } else {
                const recU = parseFloat(document.getElementById('diSettleRecUsd')?.value) || 0;
                const recK = parseFloat(document.getElementById('diSettleRecKhr')?.value) || 0;
                const totalRecUsd = recU + (recK / rate);
                if (recU === 0 && recK === 0) {
                    changeEl.style.color = '#f59e0b';
                    changeEl.innerText = 'ប្រាក់អាប់: $0.00 | 0 ៛ (ទុកទទេ = បង់គ្រប់)';
                } else if (totalRecUsd + 0.005 < finalUsd) {
                    const shortUsd = finalUsd - totalRecUsd;
                    changeEl.style.color = '#ef4444';
                    changeEl.innerText = `⚠️ នៅខ្វះប្រាក់: $${shortUsd.toFixed(2)} (${Math.round(shortUsd * rate).toLocaleString()} ៛)`;
                } else {
                    const chgUsd = Math.max(0, totalRecUsd - finalUsd);
                    changeEl.style.color = '#10b981';
                    changeEl.innerText = `✅ ប្រាក់អាប់: $${chgUsd.toFixed(2)} | ${Math.round(chgUsd * rate).toLocaleString()} ៛`;
                }
            }
        }
    };

    window.confirmDineInTablePayment = async function() {
        const invId = document.getElementById('diSettleInvId')?.value;
        const inv = (window.invoices || []).find(i => i && String(i.id) === String(invId));
        if (!inv) return;

        const rate = window.cartRate || parseFloat(document.getElementById('globalExchangeRate')?.value) || 4000;
        const subtotal = (inv.items || []).reduce((s, it) => s + diCalcItemLineTotal(it), 0);
        const dv = Math.max(0, parseFloat(document.getElementById('diSettleDiscVal')?.value) || 0);
        const dt = document.getElementById('diSettleDiscType')?.value || '%';
        const discUsd = dt === '$' ? Math.min(subtotal, dv) : Number((subtotal * Math.min(100, dv) / 100).toFixed(2));
        const afterDisc = Math.max(0, subtotal - discUsd);
        const svcPct = Math.max(0, Math.min(50, parseFloat(document.getElementById('diSettleSvcPct')?.value) || 0));
        const svcUsd = Number((afterDisc * svcPct / 100).toFixed(2));
        const finalUsd = Math.max(0, Number((afterDisc + svcUsd).toFixed(2)));

        const pm = window._diSettlePayMethod || 'cash';
        let totalRecUsd = finalUsd;
        let changeUsd = 0;
        let payLabel = 'សាច់ប្រាក់ (Cash)';
        let payBreakdown = { cashUsd: finalUsd, bankUsd: 0, bankName: '', cardUsd: 0 };
        let shouldOpenDrawer = false;

        if (pm === 'split') {
            const sc = Math.max(0, parseFloat(document.getElementById('diSplitCashUsd')?.value) || 0);
            const sb = Math.max(0, parseFloat(document.getElementById('diSplitBankUsd')?.value) || 0);
            const sBank = document.getElementById('diSplitBankName')?.value || 'ABA';
            if (sc + sb + 0.005 < finalUsd) {
                return diToast(`⚠️ បំបែកលុយមិនទាន់គ្រប់ទេ! ត្រូវបង់ $${finalUsd.toFixed(2)}`, true);
            }
            totalRecUsd = Number((sc + sb).toFixed(2));
            changeUsd = Math.max(0, Number((totalRecUsd - finalUsd).toFixed(2)));
            payLabel = `Split (Cash $${sc.toFixed(2)} + ${sBank} $${sb.toFixed(2)})`;
            payBreakdown = { cashUsd: sc, bankUsd: sBank === 'Card' ? 0 : sb, bankName: sBank, cardUsd: sBank === 'Card' ? sb : 0 };
            shouldOpenDrawer = sc > 0;
        } else if (pm !== 'cash') {
            const mapLbl = { aba: 'ABA/KHQR', acleda: 'ACLEDA', card: 'Card' };
            payLabel = mapLbl[pm] || pm;
            payBreakdown = {
                cashUsd: 0,
                bankUsd: (pm === 'aba' || pm === 'acleda') ? finalUsd : 0,
                bankName: pm === 'acleda' ? 'ACLEDA' : (pm === 'aba' ? 'ABA' : ''),
                cardUsd: pm === 'card' ? finalUsd : 0
            };
        } else {
            const recUVal = document.getElementById('diSettleRecUsd')?.value;
            const recKVal = document.getElementById('diSettleRecKhr')?.value;
            const hasCashInput = (recUVal !== '' && recUVal != null) || (recKVal !== '' && recKVal != null);
            totalRecUsd = hasCashInput ? ((parseFloat(recUVal) || 0) + ((parseFloat(recKVal) || 0) / rate)) : finalUsd;
            if (hasCashInput && totalRecUsd + 0.005 < finalUsd) {
                return diToast(`⚠️ ប្រាក់ទទួលមិនទាន់គ្រប់ទេ! ត្រូវបង់ $${finalUsd.toFixed(2)}`, true);
            }
            changeUsd = Math.max(0, Number((totalRecUsd - finalUsd).toFixed(2)));
            shouldOpenDrawer = true;
        }

        const tbName = inv.customerName || inv.customer || window.diActiveTableName || '';

        const recUInput = pm === 'cash' ? (parseFloat(document.getElementById('diSettleRecUsd')?.value) || 0) : 0;
        const recKInput = pm === 'cash' ? (parseFloat(document.getElementById('diSettleRecKhr')?.value) || 0) : 0;
        inv.invoiceNo = inv.invoiceNo || inv.id;
        inv.status = 'paid';
        inv.paymentMethod = pm;
        inv.paymentBreakdown = payBreakdown;
        inv.note = diBuildTableInvoiceNote(inv, tbName) + (pm !== 'cash' ? ` [${payLabel}]` : '');
        inv.rate = rate;
        inv.discount = dv;
        inv.discountType = dt;
        inv.discountUsd = discUsd;
        inv.serviceChargePct = svcPct;
        inv.serviceChargeUsd = svcUsd;
        inv.totalAmount = finalUsd;
        inv.total = finalUsd;
        inv.totalRiel = Math.round(finalUsd * rate);
        inv.receivedUsd = (pm === 'cash' && (recUInput > 0 || recKInput > 0)) ? recUInput : totalRecUsd;
        inv.receivedRiel = (pm === 'cash' && recKInput > 0) ? recKInput : 0;
        inv.changeUsd = changeUsd;
        inv.changeRiel = Math.round(changeUsd * rate);
        inv.paidUsd = finalUsd;
        inv.paidAmount = finalUsd;
        inv.paidAt = Date.now();
        inv.date = new Date().toLocaleString('km-KH');

        await diPersistInvoices(inv);
        document.getElementById('skmDineInSettleModal').style.display = 'none';

        if (typeof window.broadcastToCustomerDisplay === 'function') {
            try {
                window.broadcastToCustomerDisplay('checkout_done', {
                    items: [],
                    totalUsd: finalUsd,
                    totalRiel: Math.round(finalUsd * rate),
                    rate,
                    changeUsd,
                    changeRiel: Math.round(changeUsd * rate)
                });
            } catch (_) {}
        }

        window.skmLogRestaurantAction('💰 គិតលុយបិទតុ', tbName || inv.id, (inv.items || []).length || 1, `សរុប $${finalUsd.toFixed(2)} (${payLabel})`);
        if (shouldOpenDrawer) diKickCashDrawer();
        diPrintCustomerTableReceipt(inv, false, { discUsd, svcPct, svcUsd, finalUsd, receivedUsd: totalRecUsd, changeUsd, payLabel });

        diClearSavedDraftForTable(tbName);
        delete window._diPendingPaxByTable[tbName];
        window.diActiveTableName = '';
        const cName = document.getElementById('posCustomerName');
        if (cName) { cName.value = ''; cName.style.borderLeft = ''; }
        const tSel = document.getElementById('posTableSelect');
        if (tSel) tSel.value = '';
        window.renderDineInCartPanel();
        diToast(`✅ គិតលុយបិទតុ "${tbName}" ($${finalUsd.toFixed(2)}) រួចរាល់! តុទំនេរវិញហើយ។`);
    };

    // -------------------------------------------------------------------------
    // KITCHEN TICKET LOG MODAL
    // -------------------------------------------------------------------------
    window.openKitchenTicketLogModal = function() {
        let modal = document.getElementById('skmKitchenLogModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmKitchenLogModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '100161';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:560px; width:95%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px;">📜 ប្រវត្តិសំបុត្រផ្ទះបាយ/ផ្នែក & សងភេសជ្ជៈ</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmKitchenLogModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" id="skmKitchenLogBody" style="max-height:72vh; overflow-y:auto; display:flex; flex-direction:column; gap:8px;"></div>
                </div>`;
            document.body.appendChild(modal);
        }
        const logs = diLoadTicketLog();
        const body = document.getElementById('skmKitchenLogBody');
        body.innerHTML = logs.length ? logs.map(l => {
            const borderCol = l.type === 'void' ? '#ef4444' : (l.type === 'move' ? '#f59e0b' : (l.type === 'return' ? '#38bdf8' : '#10b981'));
            return `<div style="background:var(--bg-dark); border:1px solid var(--border); border-left:4px solid ${borderCol}; border-radius:10px; padding:10px; font-size:12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                    <b>${diEsc(l.title)} — ${diEsc(l.table)}</b>
                    <span style="font-size:11px; color:var(--text-muted);">${diEsc(l.dept)} • ${diEsc(l.time)}</span>
                </div>
                <div style="color:var(--text-muted); line-height:1.5;">
                    ${(l.items || []).map(x => `• <b>${(l.type === 'void' || l.type === 'return') ? '-' : ''}${x.qty}x</b> ${diEsc(x.name)}`).join('<br>')}
                </div>
                ${l.note ? `<div style="font-size:11px; color:#fbbf24; margin-top:3px;">📝 ${diEsc(l.note)}</div>` : ''}
            </div>`;
        }).join('') : '<div style="text-align:center; padding:24px; color:var(--text-muted);">មិនទាន់មានសំបុត្រផ្ញើទៅផ្ទះបាយនៅឡើយទេ។</div>';
        modal.style.display = 'flex';
    };

    // -------------------------------------------------------------------------
    // UI RENDERER: ACTIVE TABLE PANEL INSIDE POS CART + POS RESTAURANT QUICK STRIP
    // -------------------------------------------------------------------------
    window.clearActiveDineInTable = function() {
        if (window.diActiveTableName) {
            diSaveDraftForTable(window.diActiveTableName);
        }
        window.diActiveTableName = '';
        window.diActiveRoundTags = [];
        window.diTablePanelCollapsed = false;
        window._diUserPinnedPanel = false;
        window.diDraftRoundNote = '';
        window.cart = [];
        const cName = document.getElementById('posCustomerName');
        if (cName) { cName.value = ''; cName.style.borderLeft = ''; }
        const tSel = document.getElementById('posTableSelect');
        if (tSel) tSel.value = '';
        if (typeof window.renderCart === 'function') window.renderCart();
        window.renderDineInCartPanel();
    };

    window.toggleDiExtrasStrip = function() {
        window.diShowExtrasStrip = !window.diShowExtrasStrip;
        if (window.diShowExtrasStrip) window.diShowMoreTools = false;
        window.renderDineInCartPanel();
    };
    window.toggleDiMoreTools = function() {
        window.diShowMoreTools = !window.diShowMoreTools;
        if (window.diShowMoreTools) window.diShowExtrasStrip = false;
        window.renderDineInCartPanel();
    };

    window.renderDineInCartPanel = function() {
        diEnsureThemeStyles();
        const existingNoteInp = document.getElementById('diRoundCustomNoteInp');
        if (existingNoteInp) window.diDraftRoundNote = existingNoteInp.value;
        const cartItemsEl = document.getElementById('cartItems');
        const checkoutBtns = document.querySelector('.pos-checkout-btns');
        const toggleCartBtn = document.getElementById('toggleCartBtn');
        if (!cartItemsEl) return;

        const cfg = diLoadCfg();

        // Also mount compact Restaurant Quick Tools on POS toolbar when Open Bill mode is ON
        const advBar = document.getElementById('skmPosAdvancedBar');
        if (advBar && window.isDineInOpenBillEnabled()) {
            let restBtns = document.getElementById('skmDiPosToolbarExtras');
            if (!restBtns) {
                restBtns = document.createElement('span');
                restBtns.id = 'skmDiPosToolbarExtras';
                restBtns.style.cssText = 'display:inline-flex; gap:6px; flex-wrap:wrap;';
                advBar.appendChild(restBtns);
            }
            const soCnt = (cfg.soldOutIds || []).length;
            restBtns.innerHTML = `
                ${cfg.showBtnMarket !== false ? `<button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#f59e0b; color:#f59e0b;" onclick="window.openMarketWeightPriceModal()">🦀 គីឡូ/តម្លៃទីផ្សារ</button>` : ''}
                <button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#ef4444; color:#ef4444;" onclick="window.openSoldOut86Modal()">🚫 អស់ថ្ងៃនេះ${soCnt > 0 ? ` (${soCnt})` : ''}</button>
                <button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#8b5cf6; color:#8b5cf6;" onclick="window.open('station.html?branch='+encodeURIComponent('${diEscJsAttr(diGetBranch())}')+'&dept=all','_blank')" title="បើកអេក្រង់តាមផ្នែក (ចុងភៅ/ទឹក/នំ)">📺 ស្ថានីយ៍ផ្នែក</button>
                ${diIsMgrOrAdmin() ? `<button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#64748b; color:var(--text-main);" onclick="window.openRestaurantConfigModal()">⚙️ អាហារដ្ឋាន</button>` : ''}`;
        } else {
            const restBtns = document.getElementById('skmDiPosToolbarExtras');
            if (restBtns) restBtns.remove();
        }

        let panel = document.getElementById('skmDineInTablePanel');
        if (!panel) {
            panel = document.createElement('div');
            panel.id = 'skmDineInTablePanel';
            panel.style.display = 'none';
            cartItemsEl.before(panel);
        }

        // Mount actionBar RIGHT ABOVE #toggleCartBtn so បញ្ជូន / Pre-Bill / បិទតុ are ALWAYS visible!
        let actionBar = document.getElementById('skmDineInSendBar');
        const anchorForBar = toggleCartBtn || checkoutBtns;
        if (!actionBar && anchorForBar) {
            actionBar = document.createElement('div');
            actionBar.id = 'skmDineInSendBar';
            anchorForBar.before(actionBar);
        } else if (actionBar && toggleCartBtn && actionBar.nextElementSibling !== toggleCartBtn) {
            toggleCartBtn.before(actionBar);
        }

        const cartContainer = document.getElementById('mobileCartContainer');
        const cartSummaryBody = document.getElementById('cartSummaryBody');
        if (!window.isDineInOpenBillEnabled() || !window.diActiveTableName) {
            if (cartContainer) cartContainer.classList.remove('skm-di-open-table-active');
            panel.style.display = 'none';
            if (actionBar) actionBar.style.display = 'none';
            if (checkoutBtns) checkoutBtns.style.display = '';
            if (toggleCartBtn) toggleCartBtn.style.display = '';
            if (cartSummaryBody) {
                cartSummaryBody.classList.remove('di-mob-expanded');
                cartSummaryBody.style.display = cartSummaryBody.classList.contains('collapsed') ? 'none' : '';
            }
            return;
        }
        if (cartContainer) cartContainer.classList.add('skm-di-open-table-active');
        // Keep toggle bar & #cartSummaryBody cleanly collapsible (hide redundant retail checkout buttons while on open table)
        if (checkoutBtns) checkoutBtns.style.display = 'none';
        if (toggleCartBtn) toggleCartBtn.style.display = '';
        if (cartSummaryBody) cartSummaryBody.style.display = cartSummaryBody.classList.contains('collapsed') ? 'none' : '';

        const tbName = window.diActiveTableName;
        const openInv = diGetPrimaryOpenInvoice(tbName);
        const sentItems = (openInv && Array.isArray(openInv.items)) ? openInv.items : [];
        const sentTotal = openInv ? diRecalcInvoiceTotal(openInv) : 0;
        const draftCount = Array.isArray(window.cart) ? window.cart.length : 0;
        const draftUsd = Number(window.cartFinalUsd || 0);
        const vipInfo = diCalcVipTimerInfo(openInv, tbName);

        // Update red bottom summary pill with accurate arrow & table total
        const mobileInfo = document.getElementById('mobileCartTotalInfo');
        if (mobileInfo) {
            const combined = sentTotal + draftUsd;
            const isMob = window.innerWidth <= 768;
            const isOpen = isMob
                ? Boolean(cartContainer && cartContainer.classList.contains('open'))
                : Boolean(cartSummaryBody && !cartSummaryBody.classList.contains('collapsed'));
            const arrow = isOpen ? '▼' : '▲';
            const suffix = isMob
                ? (isOpen ? 'បង្រួមកន្ត្រក' : `បើកកន្ត្រក • ថ្មី ${draftCount}`)
                : (isOpen ? 'លាក់អត្រា/ព័ត៌មាន' : `សរុប $${combined.toFixed(2)} • បន្ថែម`);
            mobileInfo.innerText = `${arrow} ${tbName} • ${suffix} ${arrow}`;
        }

        const sentRowsHtml = sentItems.length > 0 ? sentItems.map((it, idx) => {
            const q = it.cartQty || it.qty || 1;
            const lt = diCalcItemLineTotal(it);
            const rTag = it._sentRound ? `<span style="font-size:10px; opacity:0.65;">(លើក ${it._sentRound})</span>` : '';
            const isDrinkTracked = !window.isRestaurantUnlimitedItem(it) && !it._isVipRoomFee;
            return `<div class="di-sent-item">
                <div style="flex:1; min-width:0;">
                    <span class="di-sent-name">${q}× ${diEsc(it.name)}</span> ${(it.isTakeaway || it.orderMode === 'takeaway') ? '<span style="font-size:9.5px; background:rgba(249,115,22,0.22); color:#ea580c; padding:1px 5px; border-radius:999px; font-weight:900;">🛍️ ខ្ចប់</span>' : (it.orderMode === 'delivery' ? '<span style="font-size:9.5px; background:rgba(168,85,247,0.22); color:#9333ea; padding:1px 5px; border-radius:999px; font-weight:900;">🛵 ដឹក</span>' : '')} ${rTag}
                    ${it.kitchenNote ? `<div style="font-size:10px; color:#0284c7; font-weight:700;">📝 ${diEsc(it.kitchenNote)}</div>` : ''}
                </div>
                <div style="display:flex; align-items:center; gap:4px; flex-shrink:0;">
                    <b class="di-sent-price">$${lt.toFixed(2)}</b>
                    ${isDrinkTracked ? `<button type="button" title="សងភេសជ្ជៈមិនទាន់គាស់ (បូកស្តុកវិញ មិនព្រីន VOID)" onclick="window.returnUnopenedTableItem('${diEscJsAttr(openInv.id)}','${diEscJsAttr(it.uid || '')}',${idx})" style="background:rgba(56,189,248,0.18); color:#0284c7; border:1px solid rgba(56,189,248,0.45); border-radius:6px; padding:1px 5px; font-size:10px; font-weight:800; cursor:pointer;">🍺 សង</button>` : ''}
                    <button type="button" title="លុបមុខចាស់ (ត្រូវមានលេខកូដ + ផ្ញើ VOID ទៅផ្ទះបាយ)" onclick="window.voidSentTableItem('${diEscJsAttr(openInv.id)}','${diEscJsAttr(it.uid || '')}',${idx})" style="background:rgba(239,68,68,0.16); color:#dc2626; border:1px solid rgba(239,68,68,0.45); border-radius:6px; padding:1px 5px; font-size:10px; font-weight:800; cursor:pointer;">✕</button>
                </div>
            </div>`;
        }).join('') : `<div style="font-size:11.5px; color:var(--text-muted); padding:4px 0;">🟢 តុទំនេរ — រើសមុខម្ហូបខាងឆ្វេង រួចចុច «👨‍🍳 បញ្ជូនផ្ទះបាយ»</div>`;

        const quickTags = String(cfg.quickKitchenTags || '').split(',').map(s => s.trim()).filter(Boolean);
        const tagsHtml = quickTags.map(tg => {
            const active = window.diActiveRoundTags.includes(tg);
            return `<button type="button" class="di-tag-btn${active ? ' active' : ''}" onclick="window.toggleDiKitchenTag('${diEscJsAttr(tg)}')">${diEsc(tg)}</button>`;
        }).join('');

        const extrasList = diParseExtrasList(cfg.quickExtrasList);
        const extrasHtml = extrasList.map(ex =>
            `<button type="button" class="di-extra-btn" onclick="window.addQuickExtraToActiveTable('${diEscJsAttr(ex.name)}', ${ex.price}, '${diEscJsAttr(ex.category || 'គ្រឿងបន្ថែម')}')">${diEsc(ex.name)} $${ex.price.toFixed(2)}</button>`
        ).join('') + (diIsMgrOrAdmin() ? `<button type="button" title="កែ ឬថែមបញ្ជីនេះ" onclick="window.openRestaurantConfigModal()" style="padding:3px 7px; border-radius:8px; font-size:10.5px; font-weight:800; cursor:pointer; border:1px dashed var(--primary); background:transparent; color:var(--primary);">✏️ កែ</button>` : '');

        const leftTools = [
            cfg.showBtnPax !== false ? `<button type="button" onclick="window.setActiveTableGuestCount()" title="កំណត់ចំនួនភ្ញៀវតាមតុ" style="font-size:10.5px; padding:2px 7px; border-radius:999px; font-weight:800; background:rgba(56,189,248,0.18); color:#0284c7; border:1px solid rgba(56,189,248,0.45); cursor:pointer;">${((openInv && openInv.guestCount) || window._diPendingPaxByTable[tbName]) ? `👥 ${(openInv && openInv.guestCount) || window._diPendingPaxByTable[tbName]}នាក់` : '👥 +ភ្ញៀវ'}</button>` : '',
            vipInfo ? `<button type="button" onclick="window.addVipHourlyFeeToOpenBill()" title="ចុចដើម្បីគិតថ្លៃបន្ទប់ VIP ចូលវិក្កយបត្រ" style="font-size:10px; padding:2px 7px; border-radius:999px; font-weight:800; background:rgba(168,85,247,0.2); color:#7e22ce; border:1px solid rgba(168,85,247,0.45); cursor:pointer;">⏱️ ${vipInfo.label} (+$${vipInfo.feeUsd.toFixed(2)})</button>` : ''
        ].filter(Boolean).join('');

        const secondaryTools = [
            (openInv && cfg.showBtnRush !== false) ? `<button type="button" onclick="window.sendRushKitchenAlert()" style="font-size:11px; padding:3px 8px; border-radius:8px; font-weight:800; background:rgba(239,68,68,0.14); color:#dc2626; border:1px solid rgba(239,68,68,0.4); cursor:pointer;">🔔 រំលឹកផ្ទះបាយ</button>` : '',
            (openInv && cfg.showBtnSplit !== false) ? `<button type="button" onclick="window.openSplitOrMoveItemModal('split')" style="font-size:11px; padding:3px 8px; border-radius:8px; font-weight:800; background:rgba(168,85,247,0.14); color:#7e22ce; border:1px solid rgba(168,85,247,0.4); cursor:pointer;">✂️ បំបែក/ផ្ទេរមុខ</button>` : '',
            cfg.showBtnLog !== false ? `<button type="button" onclick="window.openKitchenTicketLogModal()" style="font-size:11px; padding:3px 8px; border-radius:8px; font-weight:800; background:rgba(56,189,248,0.14); color:#0284c7; border:1px solid rgba(56,189,248,0.4); cursor:pointer;">📜 ប្រវត្តិសំបុត្រ</button>` : '',
            cfg.showBtnMarket !== false ? `<button type="button" onclick="window.openMarketWeightPriceModal()" style="font-size:11px; padding:3px 8px; border-radius:8px; font-weight:800; background:rgba(245,158,11,0.14); color:#d97706; border:1px solid rgba(245,158,11,0.4); cursor:pointer;">🦀 គីឡូ/ទីផ្សារ</button>` : ''
        ].filter(Boolean).join('');

        const rightTools = [
            cfg.showBtnExtras !== false ? `<button type="button" title="គ្រឿងបន្ថែម ១ ចុច" onclick="window.toggleDiExtrasStrip()" style="background:${window.diShowExtrasStrip ? '#0284c7' : 'rgba(56,189,248,0.18)'}; color:${window.diShowExtrasStrip ? '#fff' : '#0284c7'}; border:1px solid rgba(56,189,248,0.45); border-radius:7px; padding:2px 8px; font-size:10.5px; font-weight:800; cursor:pointer;">🧊 +ថែម</button>` : '',
            secondaryTools ? `<button type="button" title="ឧបករណ៍បន្ថែម (រំលឹក / បំបែក / ប្រវត្តិ)" onclick="window.toggleDiMoreTools()" style="background:${window.diShowMoreTools ? '#64748b' : 'rgba(148,163,184,0.18)'}; color:${window.diShowMoreTools ? '#fff' : 'var(--text-main)'}; border:1px solid rgba(148,163,184,0.45); border-radius:7px; padding:2px 8px; font-size:10.5px; font-weight:800; cursor:pointer;">⋮ ផ្សេងៗ</button>` : ''
        ].filter(Boolean).join('');

        const hasToolsRow = Boolean(leftTools || rightTools);
        const isCollapsed = Boolean(window.diTablePanelCollapsed);
        const toggleLabel = isCollapsed ? '▼ មើលពេញ' : '▲ លាក់';

        panel.innerHTML = `
            <div class="di-head${openInv ? ' has-open' : ''}${isCollapsed ? ' collapsed' : ''}" onclick="window.toggleDiTablePanelCollapse()">
                <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; min-width:0;">
                    <b class="di-title">🪑 ${diEsc(tbName)}</b>
                    <span style="font-size:10.5px; padding:1px 7px; border-radius:999px; font-weight:800; background:${openInv ? 'rgba(245,158,11,0.28);color:#d97706;' : 'rgba(16,185,129,0.24);color:#059669;'}">${openInv ? `🔒 $${sentTotal.toFixed(2)} (${sentItems.length}មុខ)` : '🟢 ទំនេរ'}</span>
                    ${draftCount > 0 ? `<span style="font-size:10px; padding:1px 6px; border-radius:999px; font-weight:900; background:rgba(2,132,199,0.2); color:#0284c7;">🆕 +${draftCount}</span>` : ''}
                </div>
                <div style="display:flex; align-items:center; gap:4px; flex-shrink:0;" onclick="event.stopPropagation()">
                    <button type="button" class="di-toggle-btn" onclick="window.toggleDiTablePanelCollapse()">${toggleLabel}</button>
                    <button type="button" title="ប្តូរតុ" onclick="if(typeof window.openFloorPlanModal==='function') window.openFloorPlanModal()" style="background:rgba(16,185,129,0.2); color:#059669; border:none; border-radius:6px; padding:2px 6px; font-size:10.5px; cursor:pointer;">🗺️</button>
                    <button type="button" title="ចាកចេញពីតុនេះ" onclick="window.clearActiveDineInTable()" style="background:rgba(148,163,184,0.22); color:var(--text-main); border:none; border-radius:6px; padding:2px 6px; font-size:10.5px; cursor:pointer;">✕</button>
                </div>
            </div>
            ${isCollapsed ? '' : `
            <div class="di-body-scroll">
                ${hasToolsRow ? `<div class="di-tools-row"><div style="display:flex; gap:4px; flex-wrap:wrap;">${leftTools}</div><div style="display:flex; gap:3px;">${rightTools}</div></div>` : ''}
                ${(cfg.showBtnExtras !== false && window.diShowExtrasStrip && extrasHtml) ? `<div class="di-extras-row">${extrasHtml}</div>` : ''}
                ${(window.diShowMoreTools && secondaryTools) ? `<div class="di-extras-row">${secondaryTools}</div>` : ''}
                <div class="di-sent-box">
                    ${openInv ? `<div style="font-size:10.5px; font-weight:800; color:#d97706; margin-bottom:3px;">🔒 មុខចាស់បានបញ្ជូនទៅផ្ទះបាយរួច (${sentItems.length} មុខ)៖</div>` : ''}
                    ${sentRowsHtml}
                </div>
                <div class="di-note-box">
                    ${cfg.showQuickTags !== false ? `<div style="font-size:11px; font-weight:800; color:#0284c7; margin-bottom:4px;">🆕 ចំណាំចុងភៅ ១ ចុច (មុខថ្មី៖ ${draftCount} មុខ)៖</div><div style="display:flex; flex-wrap:wrap; gap:4px; margin-bottom:5px;">${tagsHtml}</div>` : ''}
                    <div style="display:flex; gap:5px; align-items:center;">
                        <input id="diRoundCustomNoteInp" class="form-control" value="${diEsc(window.diDraftRoundNote || '')}" oninput="window.diDraftRoundNote=this.value" placeholder="📝 ចំណាំបន្ថែមជូនចុងភៅ (បើមាន)..." style="flex:1; height:28px; font-size:11.5px; padding:2px 8px;">
                        ${cfg.showBtnComp !== false ? `<button type="button" onclick="window.compLastDraftCartItem()" title="ដាក់មុខចុងក្រោយក្នុងកន្ត្រកជាថែមហ្វ្រី ($0)" style="height:28px; padding:0 8px; border-radius:7px; font-size:10.5px; font-weight:800; background:rgba(16,185,129,0.16); color:#059669; border:1px solid rgba(16,185,129,0.45); cursor:pointer; white-space:nowrap;">🆓 ហ្វ្រី $0</button>` : ''}
                    </div>
                </div>
            </div>
            `}`;
        panel.style.display = 'flex';

        if (actionBar) {
            actionBar.innerHTML = `
                <button type="button" class="btn di-act-send" style="flex:1.15; min-width:0; padding:8px 6px; font-size:12px; font-weight:900; justify-content:center; border-radius:10px;" onclick="window.sendNewItemsToKitchenForActiveTable()">
                    👨‍🍳 ${openInv ? 'បញ្ជូន' : 'បញ្ជូនផ្ទះបាយ'}${draftCount > 0 ? ` (${draftCount})` : ''}
                </button>
                ${openInv ? `<button type="button" class="btn di-act-settle" style="flex:1.25; min-width:0; padding:8px 6px; font-size:12px; font-weight:900; justify-content:center; border-radius:10px;" onclick="window.openDineInTableSettlementModal()">💰 បិទតុ $${sentTotal.toFixed(2)}</button>
                <button type="button" class="btn di-act-prebill" style="flex:0 0 auto; padding:8px 9px; font-size:12px; font-weight:800; justify-content:center; border-radius:10px;" onclick="window.printOpenTablePreBill()" title="ព្រីន Pre-Bill ឱ្យភ្ញៀវពិនិត្យ">🧾</button>` : ''}`;
            actionBar.style.display = 'flex';
        }
    };

    // -------------------------------------------------------------------------
    // DECORATE POS CARDS (Sold Out 86 Overlay + Unlimited Food Indicator)
    // AND HIDE UNLIMITED FOOD FROM LOW STOCK TABLE
    // -------------------------------------------------------------------------
    function diDecoratePosProductCards() {
        const grid = document.getElementById('posProductGridContainer');
        if (!grid) return;
        const enabled = window.isDineInOpenBillEnabled();
        const cfg = diLoadCfg();
        const soldSet = new Set((cfg.soldOutIds || []).map(String));
        const invArr = Array.isArray(window.inventory) ? window.inventory : [];

        grid.querySelectorAll('.skm-di-so-badge').forEach(b => b.remove());
        if (!enabled) {
            grid.querySelectorAll('[onclick*="addToCart"], .product-card, .pos-card, tr').forEach(c => { if (c.style.opacity === '0.52') c.style.opacity = ''; });
            return;
        }

        // Match cards by data-id or product name text
        const cards = grid.querySelectorAll('[onclick*="addToCart"], .product-card, .pos-card, tr');
        cards.forEach(card => {
            const oc = card.getAttribute('onclick') || card.querySelector('[onclick*="addToCart"]')?.getAttribute('onclick') || '';
            const m = oc.match(/addToCart\(\s*['"]?([^'",)\s]+)['"]?\s*\)/);
            const pid = card.getAttribute('data-id') || (m ? m[1] : '');
            let prod = pid ? invArr.find(p => p && String(p.id) === String(pid)) : null;
            if (!prod) {
                const titleEl = card.querySelector('.product-name, .item-name, .card-title, .title, h3, h4, b, strong');
                const titleTxt = titleEl ? titleEl.textContent.trim().toLowerCase() : '';
                if (titleTxt) {
                    prod = invArr.find(p => p && p.name && String(p.name).trim().toLowerCase() === titleTxt);
                } else {
                    const lines = String(card.innerText || card.textContent || '').split(/\r?\n/).map(s => s.trim().toLowerCase()).filter(Boolean);
                    prod = invArr.find(p => p && p.name && lines.includes(String(p.name).trim().toLowerCase()));
                }
            }
            if (!prod) return;

            if (soldSet.has(String(prod.id))) {
                card.style.opacity = '0.52';
                card.style.position = card.style.position || 'relative';
                const b = document.createElement('span');
                b.className = 'skm-di-so-badge';
                b.style.cssText = 'position:absolute;top:6px;right:6px;z-index:5;background:#dc2626;color:#fff;font-size:10.5px;font-weight:900;padding:2px 7px;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,0.4);pointer-events:none;';
                b.textContent = '🚫 អស់ថ្ងៃនេះ';
                card.appendChild(b);
            } else {
                card.style.opacity = '';
                if (window.isRestaurantUnlimitedItem(prod)) {
                    card.style.position = card.style.position || 'relative';
                    const b = document.createElement('span');
                    b.className = 'skm-di-so-badge';
                    b.style.cssText = 'position:absolute;top:6px;right:6px;z-index:4;background:rgba(16,185,129,0.88);color:#fff;font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;pointer-events:none;';
                    b.textContent = '🍳 ∞';
                    card.appendChild(b);
                }
            }
        });
    }

    function diFilterUnlimitedFromLowStockTable() {
        const tb = document.getElementById('lowStockTable');
        if (!tb) return;
        if (!window.isDineInOpenBillEnabled()) {
            tb.querySelectorAll('tr').forEach(tr => { if (tr.style.display === 'none') tr.style.display = ''; });
            return;
        }
        const invArr = Array.isArray(window.inventory) ? window.inventory : [];
        tb.querySelectorAll('tr').forEach(tr => {
            const firstCell = tr.querySelector('td');
            if (!firstCell) return;
            const nm = (firstCell.textContent || '').trim().toLowerCase();
            const prod = invArr.find(p => p && String(p.name || '').trim().toLowerCase() === nm);
            if (prod && window.isRestaurantUnlimitedItem(prod)) {
                tr.style.display = 'none';
            }
        });
    }

    // -------------------------------------------------------------------------
    // HOOK INTO FLOOR PLAN, ADD TO CART (SOLD OUT + UNLIMITED 0-QTY BYPASS), MOVE TABLE, RENDERERS
    // -------------------------------------------------------------------------
    function attachDineInHooks() {
        // 1. Hook addToCart: Block Sold-Out items + Allow Unlimited Food even when qty == 0!
        if (typeof window.addToCart === 'function' && !window.addToCart.__skmDiHooked) {
            const _origAdd = window.addToCart;
            window.addToCart = function(prodId) {
                if (window.isDineInOpenBillEnabled()) {
                    if (window.isItemSoldOutToday(prodId)) {
                        const p = (window.inventory || []).find(x => x && String(x.id) === String(prodId));
                        return diToast(`🚫 មុខម្ហូប "${p?.name || prodId}" អស់ហើយសម្រាប់ថ្ងៃនេះ!`, true);
                    }
                    const p = (window.inventory || []).find(x => x && String(x.id) === String(prodId));
                    if (p && window.isRestaurantUnlimitedItem(p) && (parseInt(p.qty) || 0) <= 0) {
                        // Bypass retail out-of-stock block cleanly for unlimited restaurant food
                        if (!Array.isArray(window.cart)) window.cart = [];
                        const ex = window.cart.find(c => c && String(c.id) === String(p.id));
                        if (ex) { ex.cartQty = (parseInt(ex.cartQty) || 1) + 1; ex.qty = ex.cartQty; }
                        else {
                            window.cart.push(Object.assign({}, p, { cartQty: 1, qty: 1, baseName: p.name, _isUnlimitedFood: true }));
                        }
                        if (window.diActiveTableName && !window._diUserPinnedPanel) window.diTablePanelCollapsed = true;
                        if (typeof window.playBeep === 'function') window.playBeep();
                        if (typeof window.renderCart === 'function') window.renderCart();
                        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
                        return;
                    }
                }
                if (window.isDineInOpenBillEnabled() && window.diActiveTableName && !window._diUserPinnedPanel) {
                    window.diTablePanelCollapsed = true;
                }
                return _origAdd.apply(this, arguments);
            };
            window.addToCart.__skmDiHooked = true;
        }

        // 2. Override selectFloorPlanTable
        if (typeof window.selectFloorPlanTable === 'function' && !window.selectFloorPlanTable.__skmDiHooked) {
            const _origSelect = window.selectFloorPlanTable;
            window.selectFloorPlanTable = function(tbName) {
                // Never select/close modal while Floor Plan is in Edit Mode!
                if (window.__skmFpEditMode === true || document.getElementById('skmFpAddForm')?.style.display === 'flex') return;
                if (!window.isDineInOpenBillEnabled()) return _origSelect.apply(this, arguments);
                const prevTbl = String(window.diActiveTableName || '').trim();
                const nextTbl = String(tbName || '').trim();
                if (prevTbl && prevTbl !== nextTbl) {
                    diSaveDraftForTable(prevTbl);
                }
                window.diActiveTableName = nextTbl;
                if (prevTbl !== nextTbl) {
                    diRestoreDraftForTable(nextTbl);
                }
                window._diUserPinnedPanel = false;
                window.diTablePanelCollapsed = Array.isArray(window.cart) && window.cart.length > 0;
                if (window.innerWidth > 768) {
                    const sbEl = document.getElementById('cartSummaryBody');
                    if (sbEl) { sbEl.classList.add('collapsed'); sbEl.style.display = 'none'; }
                }
                if (window.sysSettings?.proFeatures?.orderModes && typeof window.setPosOrderMode === 'function') {
                    window.setPosOrderMode('dinein');
                }
                const cName = document.getElementById('posCustomerName');
                const tSel = document.getElementById('posTableSelect');
                if (tSel) {
                    let opt = Array.from(tSel.options).find(o => o.value === tbName);
                    if (!opt) { opt = document.createElement('option'); opt.value = tbName; opt.textContent = tbName; tSel.appendChild(opt); }
                    tSel.value = tbName;
                }
                if (cName) { cName.value = tbName; cName.style.borderLeft = '4px solid var(--success)'; }
                const fpModal = document.getElementById('skmFloorPlanModal');
                if (fpModal) fpModal.style.display = 'none';
                if (typeof window.switchTab === 'function') window.switchTab('pos', '🛒 ប្រព័ន្ធលក់ (Point of Sale)', document.getElementById('nav-pos'));
                const oldBanner = document.getElementById('skmTableUnpaidBanner');
                if (oldBanner) oldBanner.style.display = 'none';

                if (typeof window.renderCart === 'function') window.renderCart();
                window.renderDineInCartPanel();
                const openInv = diGetPrimaryOpenInvoice(tbName);
                if (openInv) diToast(`🪑 បើកតុ "${tbName}" (កំពុងហូប $${Number(openInv.totalAmount || 0).toFixed(2)}) — រើសមុខថែម ឬចុចបិទតុ!`);
                else diToast(`🪑 បើកតុទំនេរ "${tbName}" — រើសមុខម្ហូបរួចចុច «👨‍🍳 បញ្ជូនផ្ទះបាយ»!`);
            };
            window.selectFloorPlanTable.__skmDiHooked = true;
        }

        // 3. Add Open Bill ON/OFF + Restaurant Config + Sold Out 86 buttons inside Floor Plan Header
        if (typeof window.renderFloorPlanUI === 'function' && !window.renderFloorPlanUI.__skmDiHooked) {
            const _origFpRender = window.renderFloorPlanUI;
            window.renderFloorPlanUI = function() {
                const r = _origFpRender.apply(this, arguments);
                const pf = (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
                const aCtrl = document.getElementById('skmFpAdminControls');
                if ((pf.restaurantPro === true || pf.spicyNoodlePro === true) && aCtrl && !document.getElementById('skmDiModeToggleBtn')) {
                    const isOn = window.isDineInOpenBillEnabled();
                    const wrap = document.createElement('span');
                    wrap.style.cssText = 'display:inline-flex; gap:5px; flex-wrap:wrap;';
                    wrap.innerHTML = `
                        <button id="skmDiSyncTablesBtn" type="button" class="btn btn-outline" style="padding:6px 9px; font-size:12px; border-color:#38bdf8; color:#38bdf8;" onclick="window.syncOpenTablesFromCloud(false)" title="ទាញស្ថានភាពតុថ្មីពីឧបករណ៍ផ្សេង">🔄 អាប់ដេតតុ</button>
                        <button id="skmDiModeToggleBtn" type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:${isOn ? '#10b981' : '#64748b'}; color:${isOn ? '#10b981' : '#94a3b8'};" onclick="window.toggleDineInOpenBillMode()">${isOn ? '🍽️ Open Bill: ON' : '🍽️ Open Bill: OFF'}</button>
                        ${isOn && diIsMgrOrAdmin() ? `<button type="button" class="btn btn-outline" style="padding:6px 9px; font-size:12px; border-color:#38bdf8; color:#38bdf8;" onclick="window.openRestaurantConfigModal()">⚙️ កំណត់អាហារដ្ឋាន</button>` : ''}`;
                    aCtrl.prepend(wrap);
                }
                return r;
            };
            window.renderFloorPlanUI.__skmDiHooked = true;
        }

        // 4. Print 🔄 TABLE MOVED notice when executeMoveTable runs
        if (typeof window.executeMoveTable === 'function' && !window.executeMoveTable.__skmDiHooked) {
            const _origMove = window.executeMoveTable;
            window.executeMoveTable = async function() {
                const invId = document.getElementById('skmMmSourceInv')?.value;
                const dstTbl = document.getElementById('skmMmTargetTable')?.value;
                const inv = (window.invoices || []).find(i => i && String(i.id || i.invoiceNo) === String(invId));
                const oldTbl = inv ? (inv.customerName || inv.customer || '') : '';
                const r = await _origMove.apply(this, arguments);
                if (window.isDineInOpenBillEnabled() && oldTbl && dstTbl && oldTbl !== dstTbl) {
                    if (window.diActiveTableName === oldTbl) window.diActiveTableName = dstTbl;
                    await diDispatchDepartmentTickets('move', `${oldTbl} ➔ ${dstTbl}`, [{ name: `ភ្ញៀវប្តូរតុពី ${oldTbl} ទៅ ${dstTbl}`, cartQty: 1 }], { noteText: 'សូមលើកមុខម្ហូបទៅតុថ្មី' });
                    window.renderDineInCartPanel();
                }
                return r;
            };
            window.executeMoveTable.__skmDiHooked = true;
        }

        // 4.5 Hook executeMergeTable so active table & unsent drafts follow merged target cleanly
        if (typeof window.executeMergeTable === 'function' && !window.executeMergeTable.__skmDiHooked) {
            const _origMerge = window.executeMergeTable;
            window.executeMergeTable = async function() {
                const invId = document.getElementById('skmMmSourceInv')?.value;
                const dstTbl = document.getElementById('skmMmTargetTable')?.value;
                const inv = (window.invoices || []).find(i => i && String(i.id || i.invoiceNo) === String(invId));
                const oldTbl = inv ? (inv.customerName || inv.customer || '') : '';
                const r = await _origMerge.apply(this, arguments);
                if (window.isDineInOpenBillEnabled() && oldTbl && dstTbl && oldTbl !== dstTbl) {
                    if (window.diActiveTableName === oldTbl) {
                        window.diActiveTableName = dstTbl;
                        const cName = document.getElementById('posCustomerName');
                        if (cName) cName.value = dstTbl;
                        const tSel = document.getElementById('posTableSelect');
                        if (tSel) tSel.value = dstTbl;
                    }
                    diClearSavedDraftForTable(oldTbl);
                    window.renderDineInCartPanel();
                }
                return r;
            };
            window.executeMergeTable.__skmDiHooked = true;
        }

        // 4.6 Auto-sync open tables silently from Cloud when opening 2D Floor Plan (10s throttle)
        if (typeof window.openFloorPlanModal === 'function' && !window.openFloorPlanModal.__skmDiSyncHooked) {
            const _origOpenFp = window.openFloorPlanModal;
            window.openFloorPlanModal = function() {
                const r = _origOpenFp.apply(this, arguments);
                if (window.isDineInOpenBillEnabled() && navigator.onLine) {
                    const now = Date.now();
                    if (!window._diLastAutoFpSyncTs || (now - window._diLastAutoFpSyncTs) > 10000) {
                        window._diLastAutoFpSyncTs = now;
                        setTimeout(() => window.syncOpenTablesFromCloud(true), 120);
                    }
                }
                return r;
            };
            window.openFloorPlanModal.__skmDiSyncHooked = true;
        }

        // 5. Hook renderCart, renderPOSProducts, renderDashboard
        if (typeof window.renderCart === 'function' && !window.renderCart.__skmDiHooked) {
            const _origRC = window.renderCart;
            window.renderCart = function() {
                const r = _origRC.apply(this, arguments);
                setTimeout(window.renderDineInCartPanel, 15);
                return r;
            };
            window.renderCart.__skmDiHooked = true;
        }

        if (typeof window.renderPOSProducts === 'function' && !window.renderPOSProducts.__skmDiHooked) {
            const _origRPP = window.renderPOSProducts;
            window.renderPOSProducts = function() {
                const r = _origRPP.apply(this, arguments);
                setTimeout(diDecoratePosProductCards, 30);
                return r;
            };
            window.renderPOSProducts.__skmDiHooked = true;
        }

        if (typeof window.renderDashboard === 'function' && !window.renderDashboard.__skmDiHooked) {
            const _origRD = window.renderDashboard;
            window.renderDashboard = function() {
                const r = _origRD.apply(this, arguments);
                setTimeout(diFilterUnlimitedFromLowStockTable, 30);
                return r;
            };
            window.renderDashboard.__skmDiHooked = true;
        }

        // 6. Clear draft cart cleanly (skip double-wrap if pos_advanced_suite.js already hooked clearCart!)
        if (typeof window.clearCart === 'function' && !window.clearCart.__skmDiDraftHooked && !window.clearCart.__skmGuardHooked) {
            const _origClr = window.clearCart;
            window.clearCart = function() {
                if (window.isDineInOpenBillEnabled() && window.diActiveTableName) {
                    diClearSavedDraftForTable(window.diActiveTableName);
                    window.cart = [];
                    if (typeof window.renderCart === 'function') window.renderCart();
                    window.renderDineInCartPanel();
                    diToast('🗑️ បានសម្អាតមុខថ្មីដែលមិនទាន់បញ្ជូន!');
                    return;
                }
                return _origClr.apply(this, arguments);
            };
            window.clearCart.__skmDiDraftHooked = true;
        }

        // 7. Auto-accordion with red bottom bar (#toggleCartBtn / #cartSummaryBody)
        if (typeof window.toggleCartSummary === 'function' && !window.toggleCartSummary.__skmDiAccordionHooked) {
            const _origToggleSum = window.toggleCartSummary;
            window.toggleCartSummary = function() {
                const r = _origToggleSum.apply(this, arguments);
                if (window.isDineInOpenBillEnabled() && window.diActiveTableName) {
                    const sumBody = document.getElementById('cartSummaryBody');
                    if (window.innerWidth > 768 && sumBody && !sumBody.classList.contains('collapsed')) {
                        // User opened red bottom summary -> auto-collapse grey table panel to 1 crisp line!
                        window.diTablePanelCollapsed = true;
                        window._diUserPinnedPanel = false;
                    }
                    setTimeout(window.renderDineInCartPanel, 15);
                }
                return r;
            };
            window.toggleCartSummary.__skmDiAccordionHooked = true;
        }

        // 8. Re-mount Restaurant/Spicy toolbar buttons after syncAdvancedPosButtons()
        if (typeof window.syncAdvancedPosButtons === 'function' && !window.syncAdvancedPosButtons.__skmDiToolbarHooked) {
            const _origSyncAdv = window.syncAdvancedPosButtons;
            window.syncAdvancedPosButtons = function() {
                const r = _origSyncAdv.apply(this, arguments);
                setTimeout(window.renderDineInCartPanel, 20);
                return r;
            };
            window.syncAdvancedPosButtons.__skmDiToolbarHooked = true;
        }
    }

    function runDiSyncPass() {
        attachDineInHooks();
        window.renderDineInCartPanel();
        diDecoratePosProductCards();
        diFilterUnlimitedFromLowStockTable();
    }
    function bootDineInTabs() {
        runDiSyncPass();
        window.addEventListener('skm:pos-advanced-ready', runDiSyncPass);
        if (window.__SKM_ADV_BOOTED__) runDiSyncPass();
        setTimeout(runDiSyncPass, 1200);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootDineInTabs);
    else bootDineInTabs();
})();
