/**
 * ============================================================================
 * SKM INTEGRATE POS — ENTERPRISE ERP SUITE CORE (v12.32)
 * File: erp_suite_core.js (Root Folder — Lazy Loaded ONLY when Tab 10 has >=1 ON)
 *
 * Unified Command Center (👑 មជ្ឈមណ្ឌល ERP) for SAP / Oracle / Xilnex Modules:
 *   - Pack A (erp_control_guard.js): Credit Limit & AR Aging, Maker-Checker, 3-Way Match
 *   - Pack B (erp_stock_brain.js)  : Smart MRP Reorder, ABC 80/20 Analytics, Lot/Batch Recall
 *   - Pack C (erp_finance_hq.js)   : Auto P&L & Cash Flow + What-If, Xilnex Multi-Branch HQ
 *   - Global Price Audit           : pos_pharmacy_price_audit.js (Works on any branch via Tab 10)
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.SKM_ERP && window.SKM_ERP.__coreReady) return;

    const ERP = window.SKM_ERP || {};
    ERP.__coreReady = true;
    ERP.version = '12.32';
    ERP.tabs = ERP.tabs || {};
    ERP.badgeProviders = ERP.badgeProviders || [];
    ERP.activeTabId = null;

    ERP.getBranch = () => (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
    ERP.getFlags = () => (window.sysSettings && window.sysSettings.erpFeatures && typeof window.sysSettings.erpFeatures === 'object')
        ? window.sysSettings.erpFeatures : {};
    ERP.getCfg = () => (window.sysSettings && window.sysSettings.erpConfig && typeof window.sysSettings.erpConfig === 'object')
        ? window.sysSettings.erpConfig : {};
    ERP.isOn = (key) => ERP.getFlags()[key] === true;
    ERP.isAnyOn = () => Object.values(ERP.getFlags()).some(v => v === true);
    ERP.isMgrOrAdmin = () => {
        const r = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
        return r === 'admin' || r === 'manager';
    };
    ERP.isAdmin = () => String(window.currentRole || window.activeUser?.role || '').toLowerCase() === 'admin';

    ERP.esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    ERP.escJs = (s) => ERP.esc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' '));
    ERP.fUsd = (n) => {
        const v = Number(n) || 0;
        return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };
    ERP.fDate = (ts) => {
        if (!ts) return '-';
        if (typeof window.formatDateDMY === 'function') return window.formatDateDMY(ts);
        const d = new Date(ts);
        return isNaN(d.getTime()) ? String(ts) : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    };
    ERP.toast = (msg, err = false) => {
        if (typeof window.showToast === 'function') window.showToast(msg, Boolean(err));
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    };
    ERP.lsGet = (suffix, fallback) => {
        try {
            const raw = localStorage.getItem(`ks2_${ERP.getBranch()}_erp_${suffix}`);
            return raw ? JSON.parse(raw) : fallback;
        } catch (_) { return fallback; }
    };
    ERP.lsSet = (suffix, val) => {
        const k = `ks2_${ERP.getBranch()}_erp_${suffix}`;
        const s = JSON.stringify(val);
        if (window.SKM && typeof window.SKM.safeSetItem === 'function') window.SKM.safeSetItem(k, s);
        else { try { localStorage.setItem(k, s); } catch (_) {} }
    };
    ERP.downloadCsv = (filename, headers, rows) => {
        const lines = [headers, ...rows].map(r => r.map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['\uFEFF' + lines], { type: 'text/csv;charset=utf-8;' }));
        a.download = filename;
        a.click();
    };
    ERP.sendTelegram = async (htmlText) => {
        const sys = window.sysSettings || {};
        const tok = String(sys.orderTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
        const cid = String(sys.antiFraudTelegramChatId || sys.orderTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
        if (!tok || !cid) { ERP.toast('⚠️ សូមដាក់ Bot Token & Chat ID ក្នុងការកំណត់ហាងសិន!', true); return false; }
        if (!navigator.onLine) { ERP.toast('⚠️ គ្មានអ៊ីនធឺណិតទេ!', true); return false; }
        try {
            const r = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: cid, text: htmlText, parse_mode: 'HTML' })
            });
            const j = await r.json().catch(() => ({}));
            if (r.ok && j.ok) return true;
            ERP.toast('❌ Telegram: ' + (j.description || 'Error'), true);
            return false;
        } catch (e) {
            ERP.toast('❌ ផ្ញើ Telegram បរាជ័យ!', true);
            return false;
        }
    };
    ERP.getInvTs = (inv) => {
        if (!inv) return 0;
        if (inv.timestamp && !isNaN(Number(inv.timestamp))) return Number(inv.timestamp);
        if (inv.date) { const t = Date.parse(inv.date); if (!isNaN(t)) return t; }
        return 0;
    };

    ERP.registerTab = function (spec) {
        if (!spec || !spec.id) return;
        ERP.tabs[spec.id] = spec;
        ERP.syncEntryButtons();
        if (document.getElementById('skmErpHubModal')?.classList.contains('open')) {
            ERP.renderHub();
        }
    };

    ERP.registerBadgeProvider = function (fn) {
        if (typeof fn === 'function' && !ERP.badgeProviders.includes(fn)) {
            ERP.badgeProviders.push(fn);
        }
    };

    function ensureStyles() {
        if (document.getElementById('skmErpCoreStyles')) return;
        const st = document.createElement('style');
        st.id = 'skmErpCoreStyles';
        st.textContent = `
            .skm-erp-bg { display:none; position:fixed; inset:0; z-index:100045; background:rgba(2,6,23,0.84); justify-content:center; align-items:center; padding:12px; font-family:'Kantumruy Pro','Battambang','Nunito',sans-serif; }
            .skm-erp-bg.open { display:flex; }
            .skm-erp-box { background:var(--bg-card,#0f172a); color:var(--text-main,#f8fafc); width:100%; max-width:1080px; height:90vh; max-height:900px; border-radius:20px; border:1px solid var(--border,rgba(148,163,184,0.28)); box-shadow:0 24px 64px rgba(0,0,0,0.6); display:flex; flex-direction:column; overflow:hidden; }
            .skm-erp-head { padding:12px 16px; display:flex; justify-content:space-between; align-items:center; gap:10px; border-bottom:1px solid var(--border); background:linear-gradient(135deg,rgba(245,158,11,0.14),rgba(16,185,129,0.10)); flex-wrap:wrap; }
            .skm-erp-nav { display:flex; gap:6px; padding:10px 14px; border-bottom:1px solid var(--border); overflow-x:auto; flex-shrink:0; background:rgba(0,0,0,0.12); scrollbar-width:thin; }
            .skm-erp-nav-btn { padding:7px 13px; border-radius:999px; border:1px solid var(--border); background:transparent; color:var(--text-main); font-size:12px; font-weight:800; cursor:pointer; white-space:nowrap; display:inline-flex; align-items:center; gap:6px; transition:0.15s; }
            .skm-erp-nav-btn:hover { border-color:#f59e0b; }
            .skm-erp-nav-btn.active { background:linear-gradient(135deg,#f59e0b,#d97706); color:#0f172a; border-color:transparent; }
            .skm-erp-body { flex:1; overflow-y:auto; padding:14px 16px; display:flex; flex-direction:column; gap:12px; }
            .skm-erp-kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:9px; }
            .skm-erp-kpi { padding:11px 13px; border-radius:12px; border:1px solid var(--border); background:rgba(15,23,42,0.25); }
            .skm-erp-kpi-lbl { font-size:11px; color:var(--text-muted); font-weight:700; }
            .skm-erp-kpi-val { font-size:19px; font-weight:900; margin-top:2px; }
            .skm-erp-card { padding:12px 14px; border-radius:13px; border:1px solid var(--border); background:rgba(15,23,42,0.18); }
            .skm-erp-tbl-wrap { overflow-x:auto; border-radius:12px; border:1px solid var(--border); }
            .skm-erp-tbl { width:100%; border-collapse:collapse; font-size:12.5px; }
            .skm-erp-tbl th { background:rgba(0,0,0,0.25); padding:9px 10px; font-weight:800; text-align:left; border-bottom:1px solid var(--border); white-space:nowrap; }
            .skm-erp-tbl td { padding:8px 10px; border-bottom:1px solid var(--border); vertical-align:middle; }
            .skm-erp-pill { display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:900; white-space:nowrap; }
            .skm-erp-pill.red { background:rgba(239,68,68,0.16); color:#ef4444; border:1px solid rgba(239,68,68,0.35); }
            .skm-erp-pill.amber { background:rgba(245,158,11,0.16); color:#f59e0b; border:1px solid rgba(245,158,11,0.35); }
            .skm-erp-pill.green { background:rgba(16,185,129,0.16); color:#10b981; border:1px solid rgba(16,185,129,0.35); }
            .skm-erp-pill.blue { background:rgba(56,189,248,0.16); color:#38bdf8; border:1px solid rgba(56,189,248,0.35); }
            .skm-erp-pill.purple { background:rgba(139,92,246,0.16); color:#a78bfa; border:1px solid rgba(139,92,246,0.35); }
            .skm-erp-row-bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; justify-content:space-between; }
            .skm-erp-inp { height:36px; padding:4px 10px; border-radius:9px; border:1px solid var(--border); background:var(--bg-dark,#0f172a); color:var(--text-main,#f8fafc); font-size:12.5px; font-weight:700; outline:none; }
            :root.light-theme .skm-erp-box { background:#ffffff; color:#0f172a; }
            :root.light-theme .skm-erp-nav { background:#f8fafc; }
            :root.light-theme .skm-erp-kpi, :root.light-theme .skm-erp-card { background:#f8fafc; }
            :root.light-theme .skm-erp-tbl th { background:#f1f5f9; color:#0f172a; }
            :root.light-theme .skm-erp-inp { background:#ffffff; color:#0f172a; border-color:#cbd5e1; }
        `;
        document.head.appendChild(st);
    }

    function getEnabledTabs() {
        return Object.values(ERP.tabs)
            .filter(t => !t.flag || ERP.isOn(t.flag))
            .sort((a, b) => (a.order || 99) - (b.order || 99));
    }

    ERP.openHub = function (preferredTabId) {
        if (!ERP.isAnyOn()) return ERP.toast('⚠️ មិនទាន់មានមុខងារ Enterprise ERP ណាបើកទេ (សូមបើកក្នុង Admin Settings ➔ Tab 10)!', true);
        if (!ERP.isMgrOrAdmin()) return ERP.toast('⛔ មានតែ Admin ឬ Manager ប៉ុណ្ណោះអាចចូលមជ្ឈមណ្ឌល ERP បាន!', true);
        ensureStyles();

        let modal = document.getElementById('skmErpHubModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmErpHubModal';
            modal.className = 'skm-erp-bg';
            modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('open'); };
            modal.innerHTML = `
                <div class="skm-erp-box">
                    <div class="skm-erp-head">
                        <div>
                            <strong style="font-size:16px; color:#f59e0b;">👑 មជ្ឈមណ្ឌល Enterprise ERP (Mini-SAP / Oracle / Xilnex)</strong>
                            <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">សាខា៖ <b>${ERP.esc(ERP.getBranch())}</b> • បង្ហាញតែមុខងារដែលអ្នកបានបើកក្នុង Tab 10 ប៉ុណ្ណោះ</div>
                        </div>
                        <div style="display:flex; gap:6px; align-items:center;">
                            <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="window.SKM_ERP.renderHub()">🔄 ផ្ទុកឡើងវិញ</button>
                            <button type="button" class="btn btn-outline" style="padding:4px 10px; border:none; font-size:18px;" onclick="document.getElementById('skmErpHubModal').classList.remove('open')">✕</button>
                        </div>
                    </div>
                    <div class="skm-erp-nav" id="skmErpHubNav"></div>
                    <div class="skm-erp-body" id="skmErpHubBody"></div>
                </div>`;
            document.body.appendChild(modal);
        }

        const tabs = getEnabledTabs();
        if (preferredTabId && tabs.some(t => t.id === preferredTabId)) {
            ERP.activeTabId = preferredTabId;
        } else if (!ERP.activeTabId || !tabs.some(t => t.id === ERP.activeTabId)) {
            ERP.activeTabId = tabs[0] ? tabs[0].id : null;
        }

        modal.classList.add('open');
        ERP.renderHub();
    };

    ERP.switchTab = function (tabId) {
        ERP.activeTabId = tabId;
        ERP.renderHub();
    };

    ERP.renderHub = function () {
        const nav = document.getElementById('skmErpHubNav');
        const body = document.getElementById('skmErpHubBody');
        if (!nav || !body) return;

        const tabs = getEnabledTabs();
        if (!tabs.length) {
            nav.innerHTML = '';
            body.innerHTML = `<div style="text-align:center; padding:40px 16px; color:var(--text-muted); font-weight:800;">
                ⏳ កំពុងផ្ទុកម៉ូឌុល ERP... ឬសូមពិនិត្យបើកកុងតាក់ក្នុង Admin Settings ➔ Tab 10
            </div>`;
            return;
        }
        if (!ERP.activeTabId || !tabs.some(t => t.id === ERP.activeTabId)) {
            ERP.activeTabId = tabs[0].id;
        }

        nav.innerHTML = tabs.map(t => {
            const b = typeof t.getBadge === 'function' ? (Number(t.getBadge()) || 0) : 0;
            const bHtml = b > 0 ? `<span style="background:#ef4444; color:#fff; border-radius:999px; padding:0 6px; font-size:10px; font-weight:900;">${b}</span>` : '';
            return `<button type="button" class="skm-erp-nav-btn ${ERP.activeTabId === t.id ? 'active' : ''}" onclick="window.SKM_ERP.switchTab('${t.id}')">${t.icon || '⚡'} ${t.label}${bHtml}</button>`;
        }).join('');

        const cur = tabs.find(t => t.id === ERP.activeTabId);
        if (cur && typeof cur.render === 'function') {
            try {
                cur.render(body);
            } catch (err) {
                body.innerHTML = `<div style="color:#ef4444; padding:20px;">Error rendering ${ERP.esc(cur.id)}: ${ERP.esc(err.message)}</div>`;
            }
        }
    };

    ERP.getTotalAlertCount = function () {
        let total = 0;
        ERP.badgeProviders.forEach(fn => {
            try { total += Math.max(0, Number(fn()) || 0); } catch (_) {}
        });
        return total;
    };

    ERP.syncEntryButtons = function () {
        const show = ERP.isAnyOn() && ERP.isMgrOrAdmin();
        const badgeCnt = show ? ERP.getTotalAlertCount() : 0;
        const badgeHtml = badgeCnt > 0 ? `<span style="background:#ef4444; color:#fff; border-radius:999px; padding:1px 7px; font-size:11px; font-weight:900; margin-left:3px;">${badgeCnt}</span>` : '';

        // 1. Dashboard Toolbar Button
        const dashTb = document.querySelector('#tab-dashboard .toolbar');
        let dashBtn = document.getElementById('skmErpDashBtn');
        if (dashTb) {
            if (!show) {
                if (dashBtn) dashBtn.style.display = 'none';
            } else {
                if (!dashBtn) {
                    dashBtn = document.createElement('button');
                    dashBtn.id = 'skmErpDashBtn';
                    dashBtn.type = 'button';
                    dashBtn.className = 'btn';
                    dashBtn.style.cssText = 'background:linear-gradient(135deg,#f59e0b,#d97706); color:#0f172a; font-weight:900; padding:8px 14px; font-size:12.5px; box-shadow:0 4px 12px rgba(245,158,11,0.3);';
                    dashBtn.onclick = () => ERP.openHub();
                    dashTb.appendChild(dashBtn);
                }
                dashBtn.style.display = 'inline-flex';
                dashBtn.innerHTML = `👑 មជ្ឈមណ្ឌល ERP${badgeHtml}`;
            }
        }

        // 2. Unpaid Tab Quick AR Aging Shortcut (only when Credit Limit / AR Aging is ON)
        const unpaidTb = document.querySelector('#tab-unpaid .toolbar');
        let agingBtn = document.getElementById('skmErpAgingBtn');
        if (unpaidTb) {
            if (!show || !ERP.isOn('creditLimit')) {
                if (agingBtn) agingBtn.style.display = 'none';
            } else {
                if (!agingBtn) {
                    agingBtn = document.createElement('button');
                    agingBtn.id = 'skmErpAgingBtn';
                    agingBtn.type = 'button';
                    agingBtn.className = 'btn btn-outline';
                    agingBtn.style.cssText = 'border-color:#f59e0b; color:#f59e0b; font-weight:800;';
                    agingBtn.onclick = () => ERP.openHub('credit_aging');
                    unpaidTb.appendChild(agingBtn);
                }
                agingBtn.style.display = 'inline-flex';
                agingBtn.innerHTML = `💳 អាយុបំណុល &amp; ដែនកំណត់ជំពាក់`;
            }
        }
    };

    // Register Shortcut Tab for Smart Price Audit when turned ON in Tab 10
    ERP.registerTab({
        id: 'price_audit_link',
        flag: 'priceAudit',
        order: 90,
        icon: '🩺',
        label: 'ត្រួតពិនិត្យតម្លៃ & ស្តុក',
        render: (container) => {
            container.innerHTML = `
                <div class="skm-erp-card" style="text-align:center; padding:28px 18px;">
                    <div style="font-size:34px; margin-bottom:8px;">🩺</div>
                    <h3 style="margin-bottom:6px; color:#10b981;">ត្រួតពិនិត្យតម្លៃ &amp; ស្តុកឆ្លាតវៃ (Smart Price &amp; Stock Audit)</h3>
                    <p style="font-size:13px; color:var(--text-muted); max-width:560px; margin:0 auto 16px;">
                        ចាប់រកទំនិញលក់ទាបជាងដើម, លក់ $0, ដើម $0, ច្រឡំក្បៀស/ចំណេញ 0%, ឈ្មោះស្ទួន &amp; ខ្វះថ្ងៃផុតកំណត់ — ព្រមទាំងអាចចុច «🙈 ទុកបែបនេះ» បើម្ចាស់ចង់រក្សាទុក។
                    </p>
                    <button type="button" class="btn btn-primary" style="padding:10px 22px; font-size:14px;" onclick="document.getElementById('skmErpHubModal').classList.remove('open'); if(window.openPharmacyPriceAuditModal) window.openPharmacyPriceAuditModal('core'); else window.SKM_ERP.toast('⏳ កំពុងផ្ទុកម៉ូឌុល Audit សូមចុចម្តងទៀត!', false);">
                        🩺 បើកផ្ទាំងត្រួតពិនិត្យតម្លៃ &amp; ស្តុកភ្លាម
                    </button>
                </div>`;
        }
    });

    window.SKM_ERP = ERP;
    window.openEnterpriseErpHub = ERP.openHub;

    function boot() {
        ERP.syncEntryButtons();
        setTimeout(() => ERP.syncEntryButtons(), 1200);
        setTimeout(() => ERP.syncEntryButtons(), 3000);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
