/**
 * ============================================================================
 * SKM INTEGRATE POS — MASTER OWNER VAULT CORE (v12.42)
 * File: skm_master_vault_core.js (Lazy Loaded ONLY for Verified Entitled Branches)
 *
 * Strictly enforces per-branch SHA-256 Entitlement Signature signed by Master Owner.
 * Provides unified Command Center (💎 ប្រព័ន្ធពិសេស Master Suite) for 8 Premium Systems:
 *   Pack 1 (skm_sys_smart_commerce.js): KHQR Voice Alert, AI OCR Stock-In, Online COD, Telegram Mini App
 *   Pack 2 (skm_sys_vertical_services.js): Mini Clinic EMR, Repair/Garage/Laundry QR, School/Tuition
 *   Pack 3 (skm_sys_saas_portal.js): SKM SaaS Auto-Onboarding & License Billing Portal
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.SKM_MASTER && window.SKM_MASTER.__coreReady) return;

    const MV = window.SKM_MASTER || {};
    MV.__coreReady = true;
    MV.version = '12.42';
    MV.tabs = MV.tabs || {};
    MV.activeTabId = null;
    MV.badgeProviders = MV.badgeProviders || [];

    MV.getBranch = () => (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
    MV.getVerifiedFlags = () => (window.SKM && typeof window.SKM.getVerifiedMasterModules === 'function')
        ? window.SKM.getVerifiedMasterModules()
        : {};
    MV.getCfg = () => (window.sysSettings && window.sysSettings.masterVault && typeof window.sysSettings.masterVault.config === 'object')
        ? window.sysSettings.masterVault.config
        : {};
    MV.isOn = (key) => MV.getVerifiedFlags()[key] === true;
    MV.isAnyOn = () => Object.values(MV.getVerifiedFlags()).some(v => v === true);
    MV.isMgrOrAdmin = () => {
        const r = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
        return r === 'admin' || r === 'manager';
    };

    MV.esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    MV.escJs = (s) => MV.esc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' '));
    MV.fUsd = (n) => {
        const v = Number(n) || 0;
        return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };
    MV.fDate = (ts) => {
        if (!ts) return '-';
        if (typeof window.formatDateDMY === 'function') return window.formatDateDMY(ts);
        const d = new Date(ts);
        return isNaN(d.getTime()) ? String(ts) : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    };
    MV.toast = (msg, err = false) => {
        if (typeof window.showToast === 'function') window.showToast(msg, Boolean(err));
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    };
    MV.lsGet = (suffix, fallback) => {
        try {
            const raw = localStorage.getItem(`ks2_${MV.getBranch()}_mv_${suffix}`);
            return raw ? JSON.parse(raw) : fallback;
        } catch (_) { return fallback; }
    };
    MV.lsSet = (suffix, val) => {
        const k = `ks2_${MV.getBranch()}_mv_${suffix}`;
        const s = JSON.stringify(val);
        if (window.SKM && typeof window.SKM.safeSetItem === 'function') window.SKM.safeSetItem(k, s);
        else { try { localStorage.setItem(k, s); } catch (_) {} }
    };
    MV.downloadCsv = (filename, headers, rows) => {
        const lines = [headers, ...rows].map(r => r.map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob(['\uFEFF' + lines], { type: 'text/csv;charset=utf-8;' }));
        a.download = filename;
        a.click();
    };
    MV.downloadJson = (filename, dataObj) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(dataObj, null, 2)], { type: 'application/json' }));
        a.download = filename;
        a.click();
    };
    MV.copyText = (txt) => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(txt).catch(() => {});
        } else {
            const ta = document.createElement('textarea');
            ta.value = txt; ta.style.position = 'fixed'; document.body.appendChild(ta);
            ta.select(); document.execCommand('copy'); ta.remove();
        }
        MV.toast('📋 បានចម្លង (Copied) រួចរាល់!');
    };
    MV.sendTelegram = async (htmlText, customChatId) => {
        const sys = window.sysSettings || {};
        const tok = String(sys.orderTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
        const cid = String(customChatId || sys.orderTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
        if (!tok || !cid) { MV.toast('⚠️ សូមដាក់ Bot Token & Chat ID ក្នុងការកំណត់ហាងសិន!', true); return false; }
        if (!navigator.onLine) { MV.toast('⚠️ គ្មានអ៊ីនធឺណិតទេ!', true); return false; }
        try {
            const r = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: cid, text: htmlText, parse_mode: 'HTML' })
            });
            const j = await r.json().catch(() => ({}));
            if (r.ok && j.ok) return true;
            MV.toast('❌ Telegram: ' + (j.description || 'Error'), true);
            return false;
        } catch (e) {
            MV.toast('❌ ផ្ញើ Telegram បរាជ័យ!', true);
            return false;
        }
    };
    MV.getKhqrImg = (amountUsd) => {
        const sys = window.sysSettings || {};
        const bId = String(sys.bakongId || '').trim();
        const bNm = sys.bakongName || window.shopName || 'SKM SHOP';
        if (bId && navigator.onLine && Number(amountUsd) > 0 && typeof window.getBakongQrImageUrl === 'function') {
            return window.getBakongQrImageUrl(bId, bNm, Number(amountUsd), 'USD');
        }
        return window.shopQR || sys.menuQR || '';
    };
    MV.printCleanHtml = (innerHtml, paperSizeCss = 'A4 portrait', padMm = 10) => {
        let old = document.getElementById('skmMasterPrintFrame');
        if (old) old.remove();
        const fr = document.createElement('iframe');
        fr.id = 'skmMasterPrintFrame';
        fr.style.cssText = 'position:fixed; right:0; bottom:0; width:0; height:0; border:0; visibility:hidden;';
        document.body.appendChild(fr);
        const doc = fr.contentWindow.document;
        doc.open();
        doc.write(`<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title></title>
            <link href="https://fonts.googleapis.com/css2?family=Battambang:wght@400;700&family=Kantumruy+Pro:wght@400;600;700&display=swap" rel="stylesheet">
            <style>
                @page { size: ${paperSizeCss}; margin: 0 !important; }
                * { box-sizing: border-box; }
                html, body { margin: 0; padding: 0; background: #fff; color: #0f172a; font-family: 'Kantumruy Pro','Battambang',sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                .mv-print-wrap { padding: ${padMm}mm; width: 100%; }
                table { width: 100%; border-collapse: collapse; }
                tr { break-inside: avoid; page-break-inside: avoid; }
            </style></head><body><div class="mv-print-wrap">${innerHtml}</div></body></html>`);
        doc.close();
        let done = false;
        const go = () => {
            if (done) return; done = true;
            try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (_) { window.print(); }
        };
        const imgs = Array.from(doc.querySelectorAll('img'));
        Promise.all(imgs.map(im => new Promise(res => { if (im.complete) return res(); im.onload = res; im.onerror = res; }))).then(() => setTimeout(go, 120));
        setTimeout(go, 1000);
    };

    MV.registerTab = function (spec) {
        if (!spec || !spec.id) return;
        MV.tabs[spec.id] = spec;
        MV.syncEntryButtons();
        if (document.getElementById('skmMasterHubModal')?.classList.contains('open')) MV.renderHub();
    };
    MV.registerBadgeProvider = function (fn) {
        if (typeof fn === 'function' && !MV.badgeProviders.includes(fn)) MV.badgeProviders.push(fn);
    };

    function ensureStyles() {
        if (document.getElementById('skmMasterCoreStyles')) return;
        const st = document.createElement('style');
        st.id = 'skmMasterCoreStyles';
        st.textContent = `
            .skm-mv-bg { display:none; position:fixed; inset:0; z-index:100050; background:rgba(2,6,23,0.86); justify-content:center; align-items:center; padding:12px; font-family:'Kantumruy Pro','Battambang','Nunito',sans-serif; }
            .skm-mv-bg.open { display:flex; }
            .skm-mv-box { background:var(--bg-card,#0f172a); color:var(--text-main,#f8fafc); width:100%; max-width:1120px; height:91vh; max-height:920px; border-radius:20px; border:1px solid rgba(139,92,246,0.4); box-shadow:0 26px 68px rgba(0,0,0,0.65); display:flex; flex-direction:column; overflow:hidden; }
            .skm-mv-head { padding:12px 16px; display:flex; justify-content:space-between; align-items:center; gap:10px; border-bottom:1px solid var(--border); background:linear-gradient(135deg,rgba(139,92,246,0.18),rgba(6,182,212,0.12)); flex-wrap:wrap; }
            .skm-mv-nav { display:flex; gap:6px; padding:10px 14px; border-bottom:1px solid var(--border); overflow-x:auto; flex-shrink:0; background:rgba(0,0,0,0.14); scrollbar-width:thin; }
            .skm-mv-nav-btn { padding:7px 13px; border-radius:999px; border:1px solid var(--border); background:transparent; color:var(--text-main); font-size:12px; font-weight:800; cursor:pointer; white-space:nowrap; display:inline-flex; align-items:center; gap:6px; transition:0.15s; }
            .skm-mv-nav-btn:hover { border-color:#8b5cf6; }
            .skm-mv-nav-btn.active { background:linear-gradient(135deg,#8b5cf6,#06b6d4); color:#ffffff; border-color:transparent; }
            .skm-mv-body { flex:1; overflow-y:auto; padding:14px 16px; display:flex; flex-direction:column; gap:12px; }
            .skm-mv-kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:9px; }
            .skm-mv-kpi { padding:11px 13px; border-radius:12px; border:1px solid var(--border); background:rgba(15,23,42,0.28); }
            .skm-mv-kpi-lbl { font-size:11px; color:var(--text-muted); font-weight:700; }
            .skm-mv-kpi-val { font-size:19px; font-weight:900; margin-top:2px; }
            .skm-mv-card { padding:13px 15px; border-radius:13px; border:1px solid var(--border); background:rgba(15,23,42,0.2); }
            .skm-mv-grid2 { display:grid; grid-template-columns:repeat(auto-fit,minmax(270px,1fr)); gap:12px; }
            .skm-mv-tbl-wrap { overflow-x:auto; border-radius:12px; border:1px solid var(--border); }
            .skm-mv-tbl { width:100%; border-collapse:collapse; font-size:12.5px; }
            .skm-mv-tbl th { background:rgba(0,0,0,0.28); padding:9px 10px; font-weight:800; text-align:left; border-bottom:1px solid var(--border); white-space:nowrap; }
            .skm-mv-tbl td { padding:8px 10px; border-bottom:1px solid var(--border); vertical-align:middle; }
            .skm-mv-pill { display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800; white-space:nowrap; }
            .skm-mv-pill.red { background:rgba(239,68,68,0.16); color:#ef4444; border:1px solid rgba(239,68,68,0.35); }
            .skm-mv-pill.amber { background:rgba(245,158,11,0.16); color:#f59e0b; border:1px solid rgba(245,158,11,0.35); }
            .skm-mv-pill.green { background:rgba(16,185,129,0.16); color:#10b981; border:1px solid rgba(16,185,129,0.35); }
            .skm-mv-pill.blue { background:rgba(56,189,248,0.16); color:#38bdf8; border:1px solid rgba(56,189,248,0.35); }
            .skm-mv-pill.purple { background:rgba(139,92,246,0.16); color:#a78bfa; border:1px solid rgba(139,92,246,0.35); }
            .skm-mv-inp { height:36px; padding:4px 10px; border-radius:9px; border:1px solid var(--border); background:var(--bg-dark,#0f172a); color:var(--text-main,#f8fafc); font-size:12.5px; font-weight:700; outline:none; width:100%; }
            .skm-mv-row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; justify-content:space-between; }
            :root.light-theme .skm-mv-box { background:#ffffff; color:#0f172a; }
            :root.light-theme .skm-mv-nav { background:#f8fafc; }
            :root.light-theme .skm-mv-kpi, :root.light-theme .skm-mv-card { background:#f8fafc; }
            :root.light-theme .skm-mv-tbl th { background:#f1f5f9; color:#0f172a; }
            :root.light-theme .skm-mv-inp { background:#ffffff; color:#0f172a; border-color:#cbd5e1; }
        `;
        document.head.appendChild(st);
    }

    function getEnabledTabs() {
        return Object.values(MV.tabs)
            .filter(t => t.flag && MV.isOn(t.flag))
            .sort((a, b) => (a.order || 99) - (b.order || 99));
    }

    MV.openHub = function (preferredTabId) {
        if (!MV.isAnyOn()) return MV.toast('🔒 សាខានេះមិនទាន់ត្រូវបានម្ចាស់ប្រព័ន្ធបើកសិទ្ធិប្រព័ន្ធពិសេសទេ!', true);
        ensureStyles();
        let modal = document.getElementById('skmMasterHubModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmMasterHubModal';
            modal.className = 'skm-mv-bg';
            modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('open'); };
            modal.innerHTML = `
                <div class="skm-mv-box">
                    <div class="skm-mv-head">
                        <div>
                            <strong style="font-size:16px; color:#a78bfa;">💎 មជ្ឈមណ្ឌលប្រព័ន្ធពិសេស (SKM Master Systems)</strong>
                            <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">សាខា៖ <b>${MV.esc(MV.getBranch())}</b> • ដោះសោដោយម្ចាស់ប្រព័ន្ធ (Verified Entitlement)</div>
                        </div>
                        <div style="display:flex; gap:6px; align-items:center;">
                            <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="window.SKM_MASTER.renderHub()">🔄 ផ្ទុកឡើងវិញ</button>
                            <button type="button" class="btn btn-outline" style="padding:4px 10px; border:none; font-size:18px;" onclick="document.getElementById('skmMasterHubModal').classList.remove('open')">✕</button>
                        </div>
                    </div>
                    <div class="skm-mv-nav" id="skmMasterHubNav"></div>
                    <div class="skm-mv-body" id="skmMasterHubBody"></div>
                </div>`;
            document.body.appendChild(modal);
        }
        const tabs = getEnabledTabs();
        if (preferredTabId && tabs.some(t => t.id === preferredTabId)) MV.activeTabId = preferredTabId;
        else if (!MV.activeTabId || !tabs.some(t => t.id === MV.activeTabId)) MV.activeTabId = tabs[0] ? tabs[0].id : null;
        modal.classList.add('open');
        MV.renderHub();
    };

    MV.switchTab = function (tabId) {
        MV.activeTabId = tabId;
        MV.renderHub();
    };

    MV.renderHub = function () {
        const nav = document.getElementById('skmMasterHubNav');
        const body = document.getElementById('skmMasterHubBody');
        if (!nav || !body) return;
        const tabs = getEnabledTabs();
        if (!tabs.length) {
            nav.innerHTML = '';
            body.innerHTML = `<div style="text-align:center; padding:40px 16px; color:var(--text-muted); font-weight:800;">⏳ កំពុងផ្ទុកម៉ូឌុលប្រព័ន្ធពិសេស...</div>`;
            return;
        }
        if (!MV.activeTabId || !tabs.some(t => t.id === MV.activeTabId)) MV.activeTabId = tabs[0].id;
        nav.innerHTML = tabs.map(t => {
            const b = typeof t.getBadge === 'function' ? (Number(t.getBadge()) || 0) : 0;
            const bHtml = b > 0 ? `<span style="background:#ef4444; color:#fff; border-radius:999px; padding:0 6px; font-size:10px; font-weight:900;">${b}</span>` : '';
            return `<button type="button" class="skm-mv-nav-btn ${MV.activeTabId === t.id ? 'active' : ''}" onclick="window.SKM_MASTER.switchTab('${t.id}')">${t.icon || '💎'} ${t.label}${bHtml}</button>`;
        }).join('');
        const cur = tabs.find(t => t.id === MV.activeTabId);
        if (cur && typeof cur.render === 'function') {
            try { cur.render(body); }
            catch (err) { body.innerHTML = `<div style="color:#ef4444; padding:20px;">Error: ${MV.esc(err.message)}</div>`; }
        }
    };

    MV.syncEntryButtons = function () {
        const show = MV.isAnyOn();
        let totalBadge = 0;
        if (show) MV.badgeProviders.forEach(fn => { try { totalBadge += Math.max(0, Number(fn()) || 0); } catch (_) {} });
        const bHtml = totalBadge > 0 ? `<span style="background:#ef4444; color:#fff; border-radius:999px; padding:1px 7px; font-size:11px; font-weight:900; margin-left:4px;">${totalBadge}</span>` : '';

        // 1. Dashboard Toolbar Entry Button
        const dashTb = document.querySelector('#tab-dashboard .toolbar');
        let dashBtn = document.getElementById('skmMasterDashBtn');
        if (dashTb) {
            if (!show) { if (dashBtn) dashBtn.style.display = 'none'; }
            else {
                if (!dashBtn) {
                    dashBtn = document.createElement('button');
                    dashBtn.id = 'skmMasterDashBtn';
                    dashBtn.type = 'button';
                    dashBtn.className = 'btn';
                    dashBtn.style.cssText = 'background:linear-gradient(135deg,#8b5cf6,#06b6d4); color:#ffffff; font-weight:900; padding:8px 14px; font-size:12.5px; box-shadow:0 4px 14px rgba(139,92,246,0.35);';
                    dashBtn.onclick = () => MV.openHub();
                    dashTb.appendChild(dashBtn);
                }
                dashBtn.style.display = 'inline-flex';
                dashBtn.innerHTML = `💎 ប្រព័ន្ធពិសេស${bHtml}`;
            }
        }

        // 2. Inventory Shortcut for AI OCR Stock-In (only if aiOcrStockIn verified ON)
        const invGrp = document.getElementById('inventoryActionButtonsGroup');
        let ocrBtn = document.getElementById('skmMasterOcrInvBtn');
        if (invGrp) {
            if (!MV.isOn('aiOcrStockIn')) { if (ocrBtn) ocrBtn.style.display = 'none'; }
            else {
                if (!ocrBtn) {
                    ocrBtn = document.createElement('button');
                    ocrBtn.id = 'skmMasterOcrInvBtn';
                    ocrBtn.type = 'button';
                    ocrBtn.className = 'btn btn-outline';
                    ocrBtn.style.cssText = 'border-color:#8b5cf6; color:#8b5cf6; font-weight:800;';
                    ocrBtn.onclick = () => MV.openHub('ai_ocr_stock');
                    invGrp.prepend(ocrBtn);
                }
                ocrBtn.style.display = 'inline-flex';
                ocrBtn.innerHTML = '🤖 AI ស្កេនបុងចូលស្តុក';
            }
        }
    };

    window.SKM_MASTER = MV;
    window.openMasterSystemsHub = MV.openHub;

    function boot() {
        MV.syncEntryButtons();
        setTimeout(() => MV.syncEntryButtons(), 1200);
        setTimeout(() => MV.syncEntryButtons(), 3000);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
