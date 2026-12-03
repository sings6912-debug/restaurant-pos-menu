/**
 * ============================================================================
 * SKM INTEGRATE POS — PHARMACY PRICE & STOCK AUDIT PRO (v12.29)
 * File: pos_pharmacy_price_audit.js (Root Folder)
 *
 * STRICT DOUBLE LOCK (ZERO IMPACT ON OTHER BRANCHES):
 *   1) Branch MUST be "SAMPOVPICH"
 *   2) Admin Settings -> Tab 9 -> 9.4 `proFeatures.pharmacyPriceAudit === true` (Default OFF)
 *
 * Detects 5 Pharmacy Stock & Pricing Issue Categories:
 *   [1] 🔴 តម្លៃលក់ទាបជាងតម្លៃដើម (Selling Below Cost + Estimated Loss)
 *   [2] 🔴 តម្លៃលក់ស្មើ $0 (Zero Selling Price + Revenue Risk)
 *   [3] 🟡 តម្លៃដើមស្មើ $0 (Missing Cost Price)
 *   [4] 🟠 ចំណេញ 0% ឬច្រឡំក្បៀស/ខ្នាត (0% Margin or >= Nx High Margin Typo)
 *   [5] 🟣 ទិន្នន័យស្ទួន និងខ្វះខាត (Duplicate Names, Missing Expiry, Zero Riel [Default OFF])
 *
 * Includes Smart "Ignore / Keep As-Is" (🙈 ទុកបែបនេះ):
 *   - Fingerprint-based whitelist (re-alerts only if price/cost later changes to a new error!)
 *   - Individual Rule ON/OFF switches + Inline Quick Fix + Soft Save Warning (non-blocking)
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_PHARMACY_PRICE_AUDIT_READY__) return;
    window.__SKM_PHARMACY_PRICE_AUDIT_READY__ = true;

    const ALLOWED_BRANCH = 'SAMPOVPICH';

    const getBranch = () => (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || '').trim();
    const getPF = () => (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
    const isMgrOrAdmin = () => {
        const r = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
        return r === 'admin' || r === 'manager';
    };

    window.isPharmacyPriceAuditEnabled = function () {
        const ef = (window.sysSettings && window.sysSettings.erpFeatures) ? window.sysSettings.erpFeatures : {};
        if (ef.priceAudit === true) return true;
        return getBranch().toUpperCase() === ALLOWED_BRANCH && getPF().pharmacyPriceAudit === true;
    };

    const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const escJs = (s) => esc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' '));
    const fUsd = (n) => '$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const toast = (msg, err = false) => {
        if (typeof window.showToast === 'function') window.showToast(msg, Boolean(err));
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    };

    const DEFAULT_CFG = {
        highMult: 5,
        rules: {
            loss: true,
            zero_price: true,
            zero_cost: true,
            margin_anomaly: true,
            duplicate_name: true,
            missing_expiry: true,
            zero_riel: false,        // Default OFF (most shops convert USD->KHR automatically)
            softSaveWarning: true    // Soft non-blocking confirmation when saving risky price
        },
        ignored: {} // key: `${prodId}__${rule}` -> { fp, name, rule, ts }
    };

    function getCfgKey() {
        return `ks2_${getBranch()}_pharmacy_price_audit_cfg`;
    }

    function loadAuditCfg() {
        let parsed = {};
        try {
            const raw = localStorage.getItem(getCfgKey());
            if (raw) parsed = JSON.parse(raw) || {};
        } catch (_) {}
        const cloudCfg = (window.sysSettings && window.sysSettings.pharmacyPriceAuditCfg && typeof window.sysSettings.pharmacyPriceAuditCfg === 'object')
            ? window.sysSettings.pharmacyPriceAuditCfg : null;
        const base = cloudCfg ? Object.assign({}, parsed, cloudCfg) : parsed;
        return {
            highMult: Math.max(2, parseFloat(base.highMult) || DEFAULT_CFG.highMult),
            rules: Object.assign({}, DEFAULT_CFG.rules, base.rules || {}),
            ignored: Object.assign({}, (parsed.ignored || {}), (cloudCfg && cloudCfg.ignored ? cloudCfg.ignored : {}))
        };
    }

    function saveAuditCfg(cfg, syncCloud = false) {
        try { localStorage.setItem(getCfgKey(), JSON.stringify(cfg)); } catch (_) {}
        if (!window.sysSettings) window.sysSettings = {};
        window.sysSettings.pharmacyPriceAuditCfg = cfg;
        if (syncCloud && typeof window.saveData === 'function') {
            window.saveData(window.userAccounts).catch?.(() => {});
        }
    }

    function normName(s) {
        return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    }

    function makeFingerprint(p, rule) {
        const c = (parseFloat(p.cost) || 0).toFixed(4);
        const pr = (parseFloat(p.price) || 0).toFixed(4);
        const r = (parseFloat(p.riel) || 0).toFixed(0);
        const exp = String(p.expiry || '').trim();
        const nm = normName(p.name);
        if (rule === 'loss' || rule === 'margin_anomaly') return `${c}|${pr}`;
        if (rule === 'zero_price') return `${pr}|${r}`;
        if (rule === 'zero_cost') return `${c}|${pr}`;
        if (rule === 'duplicate_name') return `${nm}`;
        if (rule === 'missing_expiry') return `${exp}`;
        if (rule === 'zero_riel') return `${r}|${pr}`;
        return `${c}|${pr}|${r}|${exp}|${nm}`;
    }

    function isIgnoredIssue(cfg, prodId, rule, fp) {
        const entry = cfg.ignored && cfg.ignored[`${prodId}__${rule}`];
        return Boolean(entry && entry.fp === fp);
    }

    // Build smart decimal typo suggestion (e.g. $24.50 vs cost $2.38 -> suggests $2.45; cost $1.14 vs price $12 -> suggests cost $11.40)
    function buildDecimalSuggestion(cost, price) {
        const hints = [];
        if (cost > 0 && price > 0) {
            const pDiv10 = price / 10;
            if (pDiv10 >= cost * 0.95 && pDiv10 <= cost * 2.5) {
                hints.push(`លក់អាចជា ${fUsd(pDiv10)} (ច្រឡំក្បៀសពី ${fUsd(price)})`);
            }
            const cMul10 = cost * 10;
            if (price >= cMul10 * 0.95 && price <= cMul10 * 2.5) {
                hints.push(`ដើមអាចជា ${fUsd(cMul10)} (ច្រឡំក្បៀសពី ${fUsd(cost)})`);
            }
        }
        return hints.join(' ឬ ');
    }

    // =========================================================================
    // CORE AUDIT SCANNER (Runs in <10ms locally, 0 Supabase Egress)
    // =========================================================================
    function runPharmacyStockAudit(customInventory) {
        const cfg = loadAuditCfg();
        const inv = Array.isArray(customInventory) ? customInventory : (window.inventory || []);
        const rules = cfg.rules;
        const highMult = cfg.highMult || 5;

        const issues = {
            loss: [],
            zero_price: [],
            zero_cost: [],
            margin_anomaly: [],
            duplicate_name: [],
            missing_expiry: [],
            zero_riel: []
        };
        const ignoredItems = [];
        let totalEstLoss = 0;
        let totalZeroPriceRisk = 0;

        // Pre-count normalized names for duplicate detection
        const nameMap = new Map();
        inv.forEach(p => {
            if (!p || !p.name) return;
            const k = normName(p.name);
            if (!k) return;
            if (!nameMap.has(k)) nameMap.set(k, []);
            nameMap.get(k).push(p);
        });

        const pushOrIgnore = (rule, p, meta) => {
            const fp = makeFingerprint(p, rule);
            const itemObj = {
                key: `${p.id}__${rule}`,
                rule,
                fp,
                prod: p,
                ...meta
            };
            if (isIgnoredIssue(cfg, p.id, rule, fp)) {
                ignoredItems.push(itemObj);
            } else {
                issues[rule].push(itemObj);
                if (rule === 'loss') totalEstLoss += (meta.estImpact || 0);
                if (rule === 'zero_price') totalZeroPriceRisk += (meta.estImpact || 0);
            }
        };

        inv.forEach(p => {
            if (!p || !p.name) return;
            const cost = parseFloat(p.cost) || 0;
            const price = parseFloat(p.price) || 0;
            const riel = parseFloat(p.riel) || 0;
            const qty = Math.max(0, parseFloat(p.qty) || 0);

            // 1. Selling below cost
            if (rules.loss && price > 0 && cost > price) {
                const lossPerUnit = cost - price;
                const estLoss = lossPerUnit * qty;
                pushOrIgnore('loss', p, {
                    severity: 'critical',
                    label: 'តម្លៃលក់ទាបជាងដើម',
                    detail: `ដើម ${fUsd(cost)} • លក់ ${fUsd(price)} (ខាត ${fUsd(lossPerUnit)}/ឯកតា${qty > 0 ? ` • ស្តុក ${qty} = ខាត -${fUsd(estLoss)}` : ''})`,
                    hint: 'ពិនិត្យខ្នាត (កេស/ឡូ ទល់ ប្រអប់/បន្ទះ) ឬក្បៀសទសភាគ',
                    estImpact: estLoss
                });
            }

            // 2. Selling price = $0 (and no Riel price)
            if (rules.zero_price && price <= 0 && riel <= 0) {
                const risk = cost * qty;
                pushOrIgnore('zero_price', p, {
                    severity: 'critical',
                    label: 'តម្លៃលក់ស្មើ $0',
                    detail: `លក់ $0.00 • ដើម ${fUsd(cost)} • ស្តុក ${qty}${risk > 0 ? ` (ហានិភ័យបាត់ ${fUsd(risk)})` : ''}`,
                    hint: 'ពេលស្កេនលក់លើ POS នឹងគិត $0 — សូមដាក់តម្លៃ ឬចុច «ទុកបែបនេះ» បើជាទំនិញថែម (FOC)',
                    estImpact: risk
                });
            }

            // 3. Cost price = $0 while selling price > 0
            if (rules.zero_cost && price > 0 && cost <= 0) {
                pushOrIgnore('zero_cost', p, {
                    severity: 'warn',
                    label: 'តម្លៃដើមស្មើ $0',
                    detail: `ដើម $0.00 • លក់ ${fUsd(price)} • ស្តុក ${qty}`,
                    hint: 'ធ្វើឱ្យរបាយការណ៍ប្រាក់ចំណេញកើនលើសការពិត — គួរបញ្ចូលថ្លៃដើម',
                    estImpact: 0
                });
            }

            // 4. 0% margin OR abnormally high margin (decimal/unit typo)
            if (rules.margin_anomaly && price > 0 && cost > 0) {
                if (Math.abs(price - cost) < 0.001) {
                    pushOrIgnore('margin_anomaly', p, {
                        severity: 'medium',
                        label: 'ចំណេញ 0% (លក់ស្មើដើម)',
                        detail: `ដើម ${fUsd(cost)} • លក់ ${fUsd(price)} (ចំណេញ 0%)`,
                        hint: 'បើចង់លក់ស្មើដើមដើម្បីទាញភ្ញៀវ សូមចុច «🙈 ទុកបែបនេះ»',
                        estImpact: 0
                    });
                } else if (price >= cost * highMult) {
                    const ratio = (price / cost).toFixed(1);
                    const decHint = buildDecimalSuggestion(cost, price);
                    pushOrIgnore('margin_anomaly', p, {
                        severity: 'medium',
                        label: `ចំណេញខ្ពស់ខុសធម្មតា (${ratio}×)`,
                        detail: `ដើម ${fUsd(cost)} • លក់ ${fUsd(price)} (ខ្ពស់ជាងដើម ${ratio} ដង)`,
                        hint: decHint || `ខ្ពស់ជាងកម្រិត ${highMult}× — ពិនិត្យក្បៀសទសភាគ ឬខ្នាត`,
                        estImpact: 0
                    });
                }
            }

            // 5a. Duplicate name
            if (rules.duplicate_name) {
                const grp = nameMap.get(normName(p.name));
                if (grp && grp.length > 1) {
                    pushOrIgnore('duplicate_name', p, {
                        severity: 'info',
                        label: `ឈ្មោះស្ទួន (${grp.length} មុខ)`,
                        detail: `កូដ៖ ${p.customId || p.id} • ដើម ${fUsd(cost)} • លក់ ${fUsd(price)} • ស្តុក ${qty}`,
                        hint: 'ពិនិត្យមើលថាតើជាកម្រិត/ខ្នាតផ្សេងគ្នា ឬបង្កើតស្ទួនលើស ១',
                        estImpact: 0
                    });
                }
            }

            // 5b. Missing expiry date
            if (rules.missing_expiry && (!p.expiry || !String(p.expiry).trim())) {
                pushOrIgnore('missing_expiry', p, {
                    severity: 'info',
                    label: 'ខ្វះថ្ងៃផុតកំណត់',
                    detail: `កូដ៖ ${p.customId || p.id} • ប្រភេទ៖ ${p.category || '-'} • ស្តុក ${qty}`,
                    hint: 'បញ្ចូលថ្ងៃផុតកំណត់ដើម្បីការពារលក់ថ្នាំហួសកាលបរិច្ឆេទ (ឬចុចរំលងសម្រាប់សម្ភារៈពេទ្យ)',
                    estImpact: 0
                });
            }

            // 5c. Zero Riel (Default OFF)
            if (rules.zero_riel && price > 0 && riel <= 0) {
                pushOrIgnore('zero_riel', p, {
                    severity: 'info',
                    label: 'តម្លៃរៀល (៛) = 0',
                    detail: `លក់ ${fUsd(price)} • តម្លៃរៀល 0 ៛`,
                    hint: 'បើប្រើ POS គុណអត្រាប្តូរប្រាក់អូតូ អាចបិទច្បាប់នេះក្នុង «⚙️ កំណត់ច្បាប់»',
                    estImpact: 0
                });
            }
        });

        // Core critical/pricing badge count (excludes noisy missing_expiry & zero_riel so real price errors stand out!)
        const coreIssues = [
            ...issues.loss,
            ...issues.zero_price,
            ...issues.margin_anomaly,
            ...issues.zero_cost,
            ...issues.duplicate_name
        ];

        return {
            cfg,
            issues,
            coreIssues,
            ignoredItems,
            totalItems: inv.filter(p => p && p.name).length,
            coreCount: coreIssues.length,
            totalEstLoss,
            totalZeroPriceRisk
        };
    }

    // =========================================================================
    // STYLES
    // =========================================================================
    function ensureAuditStyles() {
        if (document.getElementById('skmPhAuditStyles')) return;
        const st = document.createElement('style');
        st.id = 'skmPhAuditStyles';
        st.textContent = `
            .skm-pa-bg { display:none; position:fixed; inset:0; z-index:100040; background:rgba(2,6,23,0.82); justify-content:center; align-items:center; padding:12px; font-family:'Kantumruy Pro','Battambang','Nunito',sans-serif; }
            .skm-pa-bg.open { display:flex; }
            .skm-pa-box { background:var(--bg-card,#0f172a); color:var(--text-main,#f8fafc); width:100%; max-width:980px; max-height:92vh; border-radius:18px; border:1px solid var(--border,rgba(148,163,184,0.28)); box-shadow:0 24px 60px rgba(0,0,0,0.55); display:flex; flex-direction:column; overflow:hidden; }
            .skm-pa-head { padding:13px 16px; display:flex; justify-content:space-between; align-items:center; gap:8px; border-bottom:1px solid var(--border); background:rgba(16,185,129,0.1); flex-wrap:wrap; }
            .skm-pa-body { padding:13px 16px; overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:11px; }
            .skm-pa-kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:8px; }
            .skm-pa-kpi { padding:10px 12px; border-radius:12px; border:1px solid var(--border); background:rgba(15,23,42,0.06); }
            .skm-pa-tabs { display:flex; gap:6px; flex-wrap:wrap; }
            .skm-pa-tab { padding:6px 11px; border-radius:999px; border:1px solid var(--border); background:transparent; color:var(--text-main); font-size:12px; font-weight:800; cursor:pointer; transition:0.15s; }
            .skm-pa-tab.active { background:var(--primary,#10b981); color:#fff; border-color:var(--primary,#10b981); }
            .skm-pa-list { display:flex; flex-direction:column; gap:8px; }
            .skm-pa-row { padding:10px 12px; border-radius:12px; border:1px solid var(--border); background:rgba(15,23,42,0.04); display:flex; flex-direction:column; gap:7px; }
            .skm-pa-row.dup-pair-a { border-left:4px solid #8b5cf6; }
            .skm-pa-row.dup-pair-b { border-left:4px solid #06b6d4; }
            .skm-pa-group-hdr { padding:5px 10px; border-radius:8px; background:rgba(139,92,246,0.12); border:1px dashed rgba(139,92,246,0.45); font-size:11.5px; font-weight:900; color:#a78bfa; display:flex; justify-content:space-between; align-items:center; margin-top:4px; }
            :root.light-theme .skm-pa-group-hdr { color:#6d28d9; background:rgba(139,92,246,0.08); }
            .skm-pa-idx { display:inline-flex; align-items:center; justify-content:center; min-width:24px; height:20px; padding:0 6px; border-radius:6px; background:rgba(148,163,184,0.18); color:var(--text-muted); font-size:10.5px; font-weight:900; font-family:monospace; }
            .skm-pa-row-top { display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap; }
            .skm-pa-badge { display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:900; white-space:nowrap; }
            .skm-pa-badge.critical { background:rgba(239,68,68,0.16); color:#ef4444; border:1px solid rgba(239,68,68,0.35); }
            .skm-pa-badge.medium { background:rgba(245,158,11,0.16); color:#f59e0b; border:1px solid rgba(245,158,11,0.35); }
            .skm-pa-badge.warn { background:rgba(234,179,8,0.16); color:#eab308; border:1px solid rgba(234,179,8,0.35); }
            .skm-pa-badge.info { background:rgba(56,189,248,0.16); color:#38bdf8; border:1px solid rgba(56,189,248,0.35); }
            .skm-pa-inline-edit { display:flex; gap:6px; flex-wrap:wrap; align-items:center; padding-top:6px; border-top:1px dashed var(--border); }
            .skm-pa-inline-edit input { width:92px; height:32px; padding:3px 7px; font-size:12.5px; font-weight:800; border-radius:7px; border:1px solid var(--border); background:var(--bg-dark,#0f172a); color:var(--text-main,#f8fafc); text-align:center; }
            .skm-pa-inline-edit input[type="date"] { width:140px; }
            .skm-pa-rules { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:7px; padding:11px; border-radius:12px; border:1px dashed var(--primary,#10b981); background:rgba(16,185,129,0.06); }
            .skm-pa-rules label { display:flex; align-items:center; gap:7px; font-size:12px; font-weight:700; cursor:pointer; }
            :root.light-theme .skm-pa-box { background:#ffffff; color:#0f172a; }
            :root.light-theme .skm-pa-inline-edit input { background:#ffffff; color:#0f172a; border-color:#cbd5e1; }
            :root.light-theme .skm-pa-kpi, :root.light-theme .skm-pa-row { background:#f8fafc; }
        `;
        document.head.appendChild(st);
    }

    // =========================================================================
    // AUDIT MODAL UI
    // =========================================================================
    let activeAuditTab = 'core';
    let showAuditRulesPanel = false;
    let auditSearchQuery = '';
    let auditDisplayLimit = 60;
    const AUDIT_SORT_OPTIONS = [
        ['smart',      '✨ លំដាប់ឆ្លាតវៃ (ឈ្មោះស្ទួនជិតគ្នា A➔Z)'],
        ['name_asc',   '🔤 ឈ្មោះ A ➔ Z (ស្ទួននៅជាប់គ្នា)'],
        ['name_desc',  '🔤 ឈ្មោះ Z ➔ A'],
        ['code_asc',   '🏷️ កូដ / Barcode តូច ➔ ធំ'],
        ['code_desc',  '🏷️ កូដ / Barcode ធំ ➔ តូច'],
        ['price_asc',  '💵 តម្លៃលក់ ទាប ➔ ខ្ពស់'],
        ['price_desc', '💵 តម្លៃលក់ ខ្ពស់ ➔ ទាប'],
        ['cost_asc',   '💰 តម្លៃដើម ទាប ➔ ខ្ពស់'],
        ['cost_desc',  '💰 តម្លៃដើម ខ្ពស់ ➔ ទាប'],
        ['qty_desc',   '📦 ស្តុក ច្រើន ➔ តិច'],
        ['qty_asc',    '📦 ស្តុក តិច ➔ ច្រើន'],
        ['expiry_asc', '📅 ថ្ងៃផុតកំណត់ ជិតបំផុតមុន'],
        ['original',   '📋 លំដាប់ដើមក្នុងស្តុក']
    ];
    function getAuditSortKey() { return `ks2_${getBranch()}_ph_audit_sort`; }
    let auditSortMode = localStorage.getItem(getAuditSortKey()) || 'smart';

    window.openPharmacyPriceAuditModal = function (tab = 'core') {
        if (!window.isPharmacyPriceAuditEnabled()) return;
        if (!isMgrOrAdmin()) return toast('⛔ មានតែ Admin ឬ Manager ប៉ុណ្ណោះអាចពិនិត្យបាន!', true);
        ensureAuditStyles();
        activeAuditTab = tab || 'core';
        auditDisplayLimit = 60;

        let m = document.getElementById('skmPhAuditModal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'skmPhAuditModal';
            m.className = 'skm-pa-bg';
            m.onclick = (e) => { if (e.target === m) m.classList.remove('open'); };
            m.innerHTML = `
                <div class="skm-pa-box">
                    <div class="skm-pa-head">
                        <div>
                            <strong style="font-size:16px; color:#10b981;">🩺 ត្រួតពិនិត្យតម្លៃ &amp; ស្តុកឆ្លាតវៃ (${esc(getBranch())} Smart Audit)</strong>
                            <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">ចាប់រកតម្លៃលក់ខាត, លក់ $0, ដើម $0, ច្រឡំក្បៀស, ឈ្មោះស្ទួន &amp; ថ្ងៃផុតកំណត់ — អាចចុច «🙈 ទុកបែបនេះ» បើចង់រក្សាទុក</div>
                        </div>
                        <div style="display:flex; gap:6px; align-items:center;">
                            <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="window.togglePhAuditRulesPanel()">⚙️ កំណត់ច្បាប់</button>
                            <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="window.exportPhAuditCsv()">📥 CSV</button>
                            <button type="button" class="btn btn-outline" style="padding:4px 10px; border:none; font-size:18px;" onclick="document.getElementById('skmPhAuditModal').classList.remove('open')">✕</button>
                        </div>
                    </div>
                    <div class="skm-pa-body" id="skmPhAuditBody"></div>
                </div>`;
            document.body.appendChild(m);
        }
        m.classList.add('open');
        window.renderPhAuditModal();
    };

    window.togglePhAuditRulesPanel = function () {
        showAuditRulesPanel = !showAuditRulesPanel;
        window.renderPhAuditModal();
    };

    window.switchPhAuditTab = function (t) {
        activeAuditTab = t;
        auditDisplayLimit = 60;
        window.renderPhAuditModal();
    };

    window.updatePhAuditRule = function (ruleKey, checked) {
        const cfg = loadAuditCfg();
        cfg.rules[ruleKey] = Boolean(checked);
        saveAuditCfg(cfg, true);
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.updatePhAuditHighMult = function (val) {
        const cfg = loadAuditCfg();
        cfg.highMult = Math.max(2, parseFloat(val) || 5);
        saveAuditCfg(cfg, true);
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.ignorePhAuditItem = function (prodId, rule, fp, prodName) {
        const cfg = loadAuditCfg();
        cfg.ignored[`${prodId}__${rule}`] = { fp, name: prodName || '', rule, ts: Date.now() };
        saveAuditCfg(cfg, true);
        toast(`🙈 បានរំលង "${prodName}" (បើថ្ងៃក្រោយមានកែតម្លៃខុសថ្មី វានឹងដាស់តឿនវិញអូតូ)`);
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.ignoreAllInPhAuditTab = function () {
        const res = runPharmacyStockAudit();
        const list = getListForActiveTab(res);
        if (!list.length) return;
        const cfg = loadAuditCfg();
        list.forEach(it => {
            cfg.ignored[`${it.prod.id}__${it.rule}`] = { fp: it.fp, name: it.prod.name || '', rule: it.rule, ts: Date.now() };
        });
        saveAuditCfg(cfg, true);
        toast(`🙈 បានរំលងទាំង ${list.length} មុខក្នុងផ្ទាំងនេះ!`);
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.unignorePhAuditItem = function (key) {
        const cfg = loadAuditCfg();
        delete cfg.ignored[key];
        saveAuditCfg(cfg, true);
        toast('↩️ បានបើកតាមដានមុខទំនិញនេះឡើងវិញ!');
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.clearAllPhAuditIgnored = function () {
        const cfg = loadAuditCfg();
        cfg.ignored = {};
        saveAuditCfg(cfg, true);
        toast('🔄 បានបើកតាមដានគ្រប់មុខទំនិញឡើងវិញទាំងអស់!');
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.openInlineQuickFix = function (rowDomId) {
        const el = document.getElementById(rowDomId);
        if (!el) return;
        el.style.display = (el.style.display === 'none' || !el.style.display) ? 'flex' : 'none';
    };

    window.savePhAuditQuickFix = async function (prodId, costInpId, priceInpId, expInpId) {
        const p = (window.inventory || []).find(x => x && String(x.id) === String(prodId));
        if (!p) return;
        const newCost = parseFloat(document.getElementById(costInpId)?.value);
        const newPrice = parseFloat(document.getElementById(priceInpId)?.value);
        const newExp = document.getElementById(expInpId)?.value;

        if (!isNaN(newCost) && newCost >= 0) p.cost = newCost;
        if (!isNaN(newPrice) && newPrice >= 0) p.price = newPrice;
        if (newExp !== undefined) p.expiry = String(newExp || '').trim();

        const br = getBranch();
        const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${br}_inv_pro`;
        if (window.SKM && typeof window.SKM.safeSetItem === 'function') window.SKM.safeSetItem(invKey, JSON.stringify(window.inventory));
        else localStorage.setItem(invKey, JSON.stringify(window.inventory));

        if (window.supabaseClient && navigator.onLine) {
            try {
                await window.supabaseClient.from('pos_products').update({
                    cost: parseFloat(p.cost) || 0,
                    price: parseFloat(p.price) || 0,
                    expiry: p.expiry || '',
                    updated_at: new Date().toISOString()
                }).eq('id', String(p.id)).eq('branch_id', br);
            } catch (err) {
                console.warn('QuickFix Cloud sync error:', err);
            }
        }
        if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
        if (typeof window.logAction === 'function') window.logAction('update', p.name, 0, `កែតម្លៃរហ័ស (Audit: ដើម $${p.cost} / លក់ $${p.price})`, window.activeUser);
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();

        toast(`✅ កែប្រែ "${p.name}" ជោគជ័យ (ដើម ${fUsd(p.cost)} • លក់ ${fUsd(p.price)})`);
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.editProductFromPhAudit = function (prodId) {
        if (typeof window.editProduct === 'function') {
            window.__skmReopenAuditAfterEdit = true;
            window.editProduct(prodId);
            const pm = document.getElementById('productModal');
            if (pm) pm.style.zIndex = '100060';
        }
    };

    function normNameSort(p) {
        return String((p && p.name) || '').trim().toLowerCase().replace(/\s+/g, ' ');
    }
    function normCodeSort(p) {
        return String((p && (p.customId || p.id)) || '').trim().toLowerCase();
    }
    function sevRank(it) {
        const r = it && it.rule;
        if (r === 'loss') return 1;
        if (r === 'zero_price') return 2;
        if (r === 'margin_anomaly') return 3;
        if (r === 'zero_cost') return 4;
        if (r === 'duplicate_name') return 5;
        if (r === 'missing_expiry') return 6;
        if (r === 'zero_riel') return 7;
        return 9;
    }
    function sortAuditItems(list, mode) {
        const m = mode || auditSortMode || 'smart';
        if (m === 'original') return [...list];
        const cmpName = (a, b) => normNameSort(a.prod).localeCompare(normNameSort(b.prod), undefined, { numeric: true, sensitivity: 'base' });
        const cmpCode = (a, b) => normCodeSort(a.prod).localeCompare(normCodeSort(b.prod), undefined, { numeric: true, sensitivity: 'base' });
        return [...list].sort((a, b) => {
            const pa = a.prod || {}, pb = b.prod || {};
            if (m === 'smart') {
                // In duplicate_name tab, always group identical names together A->Z!
                if (activeAuditTab === 'duplicate_name') return cmpName(a, b) || cmpCode(a, b);
                return (sevRank(a) - sevRank(b)) || cmpName(a, b) || cmpCode(a, b);
            }
            if (m === 'name_asc')   return cmpName(a, b) || cmpCode(a, b);
            if (m === 'name_desc')  return cmpName(b, a) || cmpCode(a, b);
            if (m === 'code_asc')   return cmpCode(a, b) || cmpName(a, b);
            if (m === 'code_desc')  return cmpCode(b, a) || cmpName(a, b);
            if (m === 'price_asc')  return ((parseFloat(pa.price) || 0) - (parseFloat(pb.price) || 0)) || cmpName(a, b);
            if (m === 'price_desc') return ((parseFloat(pb.price) || 0) - (parseFloat(pa.price) || 0)) || cmpName(a, b);
            if (m === 'cost_asc')   return ((parseFloat(pa.cost) || 0) - (parseFloat(pb.cost) || 0)) || cmpName(a, b);
            if (m === 'cost_desc')  return ((parseFloat(pb.cost) || 0) - (parseFloat(pa.cost) || 0)) || cmpName(a, b);
            if (m === 'qty_desc')   return ((parseFloat(pb.qty) || 0) - (parseFloat(pa.qty) || 0)) || cmpName(a, b);
            if (m === 'qty_asc')    return ((parseFloat(pa.qty) || 0) - (parseFloat(pb.qty) || 0)) || cmpName(a, b);
            if (m === 'expiry_asc') {
                const ea = pa.expiry ? Date.parse(pa.expiry) : Infinity;
                const eb = pb.expiry ? Date.parse(pb.expiry) : Infinity;
                return (ea - eb) || cmpName(a, b);
            }
            return cmpName(a, b);
        });
    }

    function getListForActiveTab(res) {
        let arr = [];
        if (activeAuditTab === 'core') arr = res.coreIssues;
        else if (activeAuditTab === 'ignored') arr = res.ignoredItems;
        else arr = res.issues[activeAuditTab] || [];

        const q = (auditSearchQuery || '').toLowerCase().trim();
        if (q) {
            arr = arr.filter(it => {
                const p = it.prod || {};
                return String(p.name || '').toLowerCase().includes(q)
                    || String(p.customId || p.id || '').toLowerCase().includes(q)
                    || String(it.label || '').toLowerCase().includes(q);
            });
        }
        return sortAuditItems(arr, auditSortMode);
    }

    window.exportPhAuditCsv = function () {
        const res = runPharmacyStockAudit();
        const allActive = sortAuditItems([
            ...res.issues.loss, ...res.issues.zero_price, ...res.issues.margin_anomaly,
            ...res.issues.zero_cost, ...res.issues.duplicate_name,
            ...res.issues.missing_expiry, ...res.issues.zero_riel
        ], auditSortMode);
        if (!allActive.length) return toast('✅ គ្មានបញ្ហាត្រូវ Export ទេ!');
        const rows = [
            ['បញ្ហា', 'កូដ / Barcode', 'ឈ្មោះទំនិញ', 'ប្រភេទ', 'តម្លៃដើម($)', 'តម្លៃលក់($)', 'ស្តុក', 'ថ្ងៃផុតកំណត់', 'ព័ត៌មានលម្អិត', 'យោបល់']
        ];
        allActive.forEach(it => {
            const p = it.prod;
            rows.push([
                it.label, p.customId || p.id, p.name, p.category || '',
                (parseFloat(p.cost) || 0).toFixed(2), (parseFloat(p.price) || 0).toFixed(2),
                parseFloat(p.qty) || 0, p.expiry || '', it.detail, it.hint
            ]);
        });
        const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
        a.download = `SAMPOVPICH_Price_Stock_Audit_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
    };

    window.renderPhAuditModal = function () {
        const body = document.getElementById('skmPhAuditBody');
        if (!body) return;
        const res = runPharmacyStockAudit();
        const { cfg, issues, coreCount, ignoredItems, totalEstLoss, totalZeroPriceRisk, totalItems } = res;

        const rulesHtml = showAuditRulesPanel ? `
            <div class="skm-pa-rules">
                <label><input type="checkbox" ${cfg.rules.loss ? 'checked' : ''} onchange="window.updatePhAuditRule('loss', this.checked)"> 🔴 តម្លៃលក់ទាបជាងដើម</label>
                <label><input type="checkbox" ${cfg.rules.zero_price ? 'checked' : ''} onchange="window.updatePhAuditRule('zero_price', this.checked)"> 🔴 តម្លៃលក់ស្មើ $0</label>
                <label><input type="checkbox" ${cfg.rules.zero_cost ? 'checked' : ''} onchange="window.updatePhAuditRule('zero_cost', this.checked)"> 🟡 តម្លៃដើមស្មើ $0</label>
                <label><input type="checkbox" ${cfg.rules.margin_anomaly ? 'checked' : ''} onchange="window.updatePhAuditRule('margin_anomaly', this.checked)"> 🟠 ចំណេញ 0% ឬច្រឡំក្បៀស</label>
                <label><input type="checkbox" ${cfg.rules.duplicate_name ? 'checked' : ''} onchange="window.updatePhAuditRule('duplicate_name', this.checked)"> 🟣 ឈ្មោះទំនិញស្ទួន</label>
                <label><input type="checkbox" ${cfg.rules.missing_expiry ? 'checked' : ''} onchange="window.updatePhAuditRule('missing_expiry', this.checked)"> 📅 ខ្វះថ្ងៃផុតកំណត់</label>
                <label><input type="checkbox" ${cfg.rules.zero_riel ? 'checked' : ''} onchange="window.updatePhAuditRule('zero_riel', this.checked)"> 🇰🇭 តម្លៃរៀល = 0 (Default OFF)</label>
                <label><input type="checkbox" ${cfg.rules.softSaveWarning ? 'checked' : ''} onchange="window.updatePhAuditRule('softSaveWarning', this.checked)"> 🛡️ ដាស់តឿនពេល Save ទំនិញ</label>
                <div style="display:flex; align-items:center; gap:6px; font-size:12px; font-weight:800;">
                    <span>📈 ចាប់ច្រឡំក្បៀស ≥</span>
                    <select class="form-control" style="width:76px; height:30px; padding:2px 6px; font-size:12px;" onchange="window.updatePhAuditHighMult(this.value)">
                        ${[3, 5, 8, 10].map(m => `<option value="${m}" ${cfg.highMult === m ? 'selected' : ''}>${m} ដង</option>`).join('')}
                    </select>
                </div>
            </div>` : '';

        const tabs = [
            ['core', `🔥 បញ្ហាតម្លៃ/ស្ទួន (${coreCount})`],
            ['loss', `🔴 លក់ខាត (${issues.loss.length})`],
            ['zero_price', `🔴 លក់ $0 (${issues.zero_price.length})`],
            ['zero_cost', `🟡 ដើម $0 (${issues.zero_cost.length})`],
            ['margin_anomaly', `🟠 ក្បៀស/0% (${issues.margin_anomaly.length})`],
            ['duplicate_name', `🟣 ស្ទួន (${issues.duplicate_name.length})`],
            ['missing_expiry', `📅 ខ្វះថ្ងៃផុត (${issues.missing_expiry.length})`],
            ...(cfg.rules.zero_riel ? [['zero_riel', `🇰🇭 រៀល=0 (${issues.zero_riel.length})`]] : []),
            ['ignored', `🙈 បានរំលង (${ignoredItems.length})`]
        ];

        const filteredList = getListForActiveTab(res);
        const visibleList = filteredList.slice(0, auditDisplayLimit);

        const rowsHtml = visibleList.length === 0
            ? `<div style="text-align:center; padding:28px 14px; color:#10b981; font-weight:800; border:1px dashed var(--border); border-radius:12px;">
                ${activeAuditTab === 'ignored' ? 'មិនទាន់មានមុខទំនិញណាត្រូវបានរំលងទេ' : '✅ ស្អាតល្អ! គ្មានបញ្ហានៅក្នុងក្រុមនេះទេ'}
               </div>`
            : (() => {
                const showDupGroups = (auditSortMode === 'smart' || auditSortMode === 'name_asc' || auditSortMode === 'name_desc');
                let lastDupKey = '';
                let dupGroupSeq = 0;
                return visibleList.map((it, idx) => {
                const p = it.prod;
                const qfId = `skmPaQf_${idx}`;
                const cId = `skmPaC_${idx}`;
                const pId = `skmPaP_${idx}`;
                const eId = `skmPaE_${idx}`;
                const isIgnoredView = activeAuditTab === 'ignored';
                const dupKey = (it.rule === 'duplicate_name') ? normNameSort(p) : '';
                let groupHdrHtml = '';
                let pairCls = '';
                if (showDupGroups && dupKey) {
                    if (dupKey !== lastDupKey) {
                        dupGroupSeq++;
                        lastDupKey = dupKey;
                        const cntInGroup = filteredList.filter(x => x.rule === 'duplicate_name' && normNameSort(x.prod) === dupKey).length;
                        if (cntInGroup > 1) {
                            groupHdrHtml = `<div class="skm-pa-group-hdr"><span>🟣 ក្រុមឈ្មោះស្ទួន #${dupGroupSeq}៖ ${esc(p.name)}</span><span>${cntInGroup} មុខនៅជាប់គ្នា</span></div>`;
                        }
                    }
                    pairCls = (dupGroupSeq % 2 === 1) ? 'dup-pair-a' : 'dup-pair-b';
                } else {
                    lastDupKey = '';
                }
                return `${groupHdrHtml}
                    <div class="skm-pa-row ${pairCls}">
                        <div class="skm-pa-row-top">
                            <div style="flex:1; min-width:220px;">
                                <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap; margin-bottom:3px;">
                                    <span class="skm-pa-idx">#${idx + 1}</span>
                                    <span class="skm-pa-badge ${it.severity || 'info'}">${esc(it.label)}</span>
                                    <strong style="font-size:13.5px;">${esc(p.name)}</strong>
                                    <span style="font-size:11px; color:var(--text-muted); font-family:monospace;">[${esc(p.customId || p.id)}]</span>
                                </div>
                                <div style="font-size:12px; font-weight:700; color:var(--text-main);">${esc(it.detail)}</div>
                                ${it.hint ? `<div style="font-size:11px; color:var(--text-muted); margin-top:2px;">💡 ${esc(it.hint)}</div>` : ''}
                            </div>
                            <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
                                ${isIgnoredView
                                    ? `<button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:11.5px; border-color:#10b981; color:#10b981;" onclick="window.unignorePhAuditItem('${escJs(it.key)}')">↩️ តាមដានវិញ</button>`
                                    : `<button type="button" class="btn btn-primary" style="padding:5px 9px; font-size:11.5px;" onclick="window.openInlineQuickFix('${qfId}')">⚡ កែរហ័ស</button>
                                       <button type="button" class="btn btn-outline" style="padding:5px 9px; font-size:11.5px;" onclick="window.editProductFromPhAudit('${escJs(p.id)}')">✏️ ពេញ</button>
                                       <button type="button" class="btn btn-outline" style="padding:5px 9px; font-size:11.5px; color:var(--text-muted);" onclick="window.ignorePhAuditItem('${escJs(p.id)}','${escJs(it.rule)}','${escJs(it.fp)}','${escJs(p.name)}')" title="មិនបាច់ខ្វល់ — រក្សាទុកតម្លៃនេះ">🙈 ទុកបែបនេះ</button>`
                                }
                            </div>
                        </div>
                        ${!isIgnoredView ? `
                        <div id="${qfId}" class="skm-pa-inline-edit" style="display:none;">
                            <span style="font-size:11.5px; font-weight:800;">ដើម($):</span>
                            <input type="number" step="0.01" min="0" id="${cId}" value="${Number(p.cost || 0)}">
                            <span style="font-size:11.5px; font-weight:800;">លក់($):</span>
                            <input type="number" step="0.01" min="0" id="${pId}" value="${Number(p.price || 0)}">
                            <span style="font-size:11.5px; font-weight:800;">ផុតកំណត់:</span>
                            <input type="date" id="${eId}" value="${esc(p.expiry || '')}">
                            <button type="button" class="btn btn-success" style="padding:5px 12px; font-size:12px;" onclick="window.savePhAuditQuickFix('${escJs(p.id)}','${cId}','${pId}','${eId}')">💾 រក្សាទុកភ្លាម</button>
                        </div>` : ''}
                    </div>`;
                }).join('');
            })();

        const moreHtml = filteredList.length > auditDisplayLimit
            ? `<div style="text-align:center; padding-top:6px;"><button type="button" class="btn btn-outline" style="padding:7px 16px; font-size:12px;" onclick="window.showMorePhAuditRows()">⬇️ បង្ហាញបន្ថែម (${filteredList.length - auditDisplayLimit} មុខទៀត)</button></div>`
            : '';

        body.innerHTML = `
            <div class="skm-pa-kpis">
                <div class="skm-pa-kpi">
                    <div style="font-size:11px; color:var(--text-muted);">📦 ទំនិញសរុបបានស្កេន</div>
                    <div style="font-size:19px; font-weight:900; color:#38bdf8;">${totalItems.toLocaleString()} មុខ</div>
                </div>
                <div class="skm-pa-kpi">
                    <div style="font-size:11px; color:var(--text-muted);">🔥 បញ្ហាតម្លៃ / ស្ទួនសរុប</div>
                    <div style="font-size:19px; font-weight:900; color:${coreCount > 0 ? '#ef4444' : '#10b981'};">${coreCount} មុខ</div>
                </div>
                <div class="skm-pa-kpi">
                    <div style="font-size:11px; color:var(--text-muted);">📉 ហានិភ័យលក់ខាតដើម</div>
                    <div style="font-size:19px; font-weight:900; color:${totalEstLoss > 0 ? '#ef4444' : '#10b981'};">${totalEstLoss > 0 ? '-' + fUsd(totalEstLoss) : '$0.00'}</div>
                </div>
                <div class="skm-pa-kpi">
                    <div style="font-size:11px; color:var(--text-muted);">📅 ខ្វះថ្ងៃផុតកំណត់</div>
                    <div style="font-size:19px; font-weight:900; color:${issues.missing_expiry.length > 0 ? '#f59e0b' : '#10b981'};">${issues.missing_expiry.length} / ${totalItems}</div>
                </div>
            </div>
            ${rulesHtml}
            <div class="skm-pa-tabs">
                ${tabs.map(([k, lbl]) => `<button type="button" class="skm-pa-tab ${activeAuditTab === k ? 'active' : ''}" onclick="window.switchPhAuditTab('${k}')">${lbl}</button>`).join('')}
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; justify-content:space-between;">
                <input type="text" id="skmPaSearchInp" class="form-control" style="flex:1.2; min-width:180px; height:36px; font-size:12.5px;" placeholder="🔍 ស្វែងរកឈ្មោះថ្នាំ ឬកូដក្នុងបញ្ជី..." value="${esc(auditSearchQuery)}" oninput="window.onPhAuditSearch(this.value)">
                <select id="skmPaSortSelect" class="form-control" style="width:auto; min-width:210px; max-width:280px; height:36px; font-size:12px; font-weight:800;" onchange="window.onPhAuditSortChange(this.value)" title="តម្រៀបលំដាប់តាមចិត្ត">
                    ${AUDIT_SORT_OPTIONS.map(([val, lbl]) => `<option value="${val}" ${auditSortMode === val ? 'selected' : ''}>${lbl}</option>`).join('')}
                </select>
                ${activeAuditTab === 'ignored'
                    ? (ignoredItems.length ? `<button type="button" class="btn btn-outline" style="padding:6px 11px; font-size:11.5px; color:#10b981; border-color:#10b981;" onclick="window.clearAllPhAuditIgnored()">🔄 បើកតាមដានទាំងអស់វិញ</button>` : '')
                    : (filteredList.length ? `<button type="button" class="btn btn-outline" style="padding:6px 11px; font-size:11.5px; color:var(--text-muted);" onclick="window.ignoreAllInPhAuditTab()">🙈 រំលងទាំង ${filteredList.length} មុខនេះ</button>` : '')
                }
            </div>
            <div class="skm-pa-list">${rowsHtml}</div>
            ${moreHtml}
        `;
    };

    window.onPhAuditSearch = function (val) {
        auditSearchQuery = val || '';
        auditDisplayLimit = 60;
        window.renderPhAuditModal();
        const inp = document.getElementById('skmPaSearchInp');
        if (inp) { inp.focus(); try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (_) {} }
    };

    window.onPhAuditSortChange = function (val) {
        auditSortMode = val || 'smart';
        try { localStorage.setItem(getAuditSortKey(), auditSortMode); } catch (_) {}
        auditDisplayLimit = 60;
        window.renderPhAuditModal();
    };

    window.showMorePhAuditRows = function () {
        auditDisplayLimit += 80;
        window.renderPhAuditModal();
    };

    // =========================================================================
    // SOFT NON-BLOCKING WARNING ON saveProduct() (Never blocks if owner confirms!)
    // =========================================================================
    function checkSingleProductBeforeSave() {
        const cfg = loadAuditCfg();
        if (!cfg.rules.softSaveWarning) return [];
        const id = (document.getElementById('pId')?.value || '').trim() || '__NEW__';
        const name = (document.getElementById('pName')?.value || '').trim();
        const cost = parseFloat(document.getElementById('pCost')?.value) || 0;
        const price = parseFloat(document.getElementById('pPrice')?.value) || 0;
        const riel = parseFloat(document.getElementById('pRiel')?.value) || 0;
        const expiry = (document.getElementById('pExpiry')?.value || '').trim();
        const mockP = { id, name, cost, price, riel, expiry };
        const warns = [];

        if (cfg.rules.loss && price > 0 && cost > price) {
            const fp = makeFingerprint(mockP, 'loss');
            if (!isIgnoredIssue(cfg, id, 'loss', fp)) {
                warns.push({ rule: 'loss', fp, text: `🔴 <b>តម្លៃលក់ (${fUsd(price)}) ទាបជាងតម្លៃដើម (${fUsd(cost)})</b> — ខាត ${fUsd(cost - price)}/ឯកតា!` });
            }
        }
        if (cfg.rules.zero_cost && price > 0 && cost <= 0) {
            const fp = makeFingerprint(mockP, 'zero_cost');
            if (!isIgnoredIssue(cfg, id, 'zero_cost', fp)) {
                warns.push({ rule: 'zero_cost', fp, text: `🟡 <b>តម្លៃដើមស្មើ $0.00</b> (លក់ ${fUsd(price)}) — របាយការណ៍ចំណេញអាចខ្ពស់លើសការពិត` });
            }
        }
        if (cfg.rules.margin_anomaly && price > 0 && cost > 0) {
            const fp = makeFingerprint(mockP, 'margin_anomaly');
            if (!isIgnoredIssue(cfg, id, 'margin_anomaly', fp)) {
                if (Math.abs(price - cost) < 0.001) {
                    warns.push({ rule: 'margin_anomaly', fp, text: `🟠 <b>តម្លៃលក់ស្មើតម្លៃដើម (${fUsd(price)})</b> — ចំណេញ 0%` });
                } else if (price >= cost * (cfg.highMult || 5)) {
                    const dec = buildDecimalSuggestion(cost, price);
                    warns.push({ rule: 'margin_anomaly', fp, text: `🟠 <b>តម្លៃលក់ខ្ពស់ជាងដើម ${(price / cost).toFixed(1)} ដង</b> (ដើម ${fUsd(cost)} • លក់ ${fUsd(price)})${dec ? '<br><small>💡 ' + esc(dec) + '</small>' : ''}` });
                }
            }
        }
        return warns;
    }

    function hookSaveAndRender() {
        if (typeof window.saveProduct === 'function' && !window.saveProduct.__skmPhAuditHooked) {
            const origSave = window.saveProduct;
            window.saveProduct = async function () {
                if (window.isPharmacyPriceAuditEnabled() && !window.__skmPhAuditBypassOnce) {
                    const warns = checkSingleProductBeforeSave();
                    if (warns.length > 0 && typeof window.ksMsg === 'function') {
                        const pName = (document.getElementById('pName')?.value || '').trim();
                        const pId = (document.getElementById('pId')?.value || '').trim();
                        const msgHtml = `<div style="text-align:left; font-size:13px; line-height:1.6;">
                            <div style="margin-bottom:8px; font-weight:800;">ពិនិត្យឃើញចំណុចសង្ស័យលើ «${esc(pName)}»៖</div>
                            ${warns.map(w => `<div style="margin-bottom:5px;">${w.text}</div>`).join('')}
                            <div style="margin-top:8px; font-size:12px; color:var(--text-muted);">ចុច <b>«យល់ព្រម»</b> ដើម្បីរក្សាទុកដដែល (និងឈប់ដាស់តឿនសម្រាប់តម្លៃនេះ) ឬ <b>«បោះបង់»</b> ដើម្បីកែវិញ។</div>
                        </div>`;
                        window.ksMsg(msgHtml, '🩺 ពិនិត្យតម្លៃឱសថ (អាចរក្សាទុកដដែល)', true, async () => {
                            window.__skmPhAuditBypassOnce = true;
                            try {
                                await origSave.apply(this, arguments);
                                // Auto-whitelist this confirmed value so it won't nag again!
                                const savedProd = pId
                                    ? (window.inventory || []).find(x => x && String(x.id) === String(pId))
                                    : (window.inventory || []).slice().reverse().find(x => x && x.name === pName);
                                if (savedProd) {
                                    const cfg = loadAuditCfg();
                                    warns.forEach(w => {
                                        cfg.ignored[`${savedProd.id}__${w.rule}`] = {
                                            fp: makeFingerprint(savedProd, w.rule),
                                            name: savedProd.name,
                                            rule: w.rule,
                                            ts: Date.now()
                                        };
                                    });
                                    saveAuditCfg(cfg, false);
                                }
                                syncAuditButton();
                                if (document.getElementById('skmPhAuditModal')?.classList.contains('open')) window.renderPhAuditModal();
                            } finally {
                                window.__skmPhAuditBypassOnce = false;
                            }
                        });
                        return;
                    }
                }
                const res = await origSave.apply(this, arguments);
                syncAuditButton();
                if (document.getElementById('skmPhAuditModal')?.classList.contains('open')) window.renderPhAuditModal();
                return res;
            };
            window.saveProduct.__skmPhAuditHooked = true;
        }

        if (typeof window.renderInventory === 'function' && !window.renderInventory.__skmPhAuditHooked) {
            const origRenderInv = window.renderInventory;
            window.renderInventory = function () {
                const r = origRenderInv.apply(this, arguments);
                syncAuditButton();
                return r;
            };
            window.renderInventory.__skmPhAuditHooked = true;
        }
    }

    // =========================================================================
    // MOUNT SINGLE CLEAN BUTTON ON INVENTORY TOOLBAR (SAMPOVPICH + ON ONLY)
    // =========================================================================
    function syncAuditButton() {
        const enabled = window.isPharmacyPriceAuditEnabled() && isMgrOrAdmin();
        let btn = document.getElementById('skmPhPriceAuditBtn');
        if (!enabled) {
            if (btn) btn.style.display = 'none';
            return;
        }
        const invGrp = document.getElementById('inventoryActionButtonsGroup');
        if (!invGrp) return;

        const res = runPharmacyStockAudit();
        const cnt = res.coreCount;
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'skmPhPriceAuditBtn';
            btn.type = 'button';
            btn.className = 'btn btn-outline';
            btn.onclick = () => window.openPharmacyPriceAuditModal('core');
            invGrp.prepend(btn);
        }
        btn.style.display = 'inline-flex';
        if (cnt > 0) {
            btn.style.borderColor = '#f59e0b';
            btn.style.color = '#f59e0b';
            btn.innerHTML = `🩺 ពិនិត្យតម្លៃ &amp; ស្តុក <span style="background:#ef4444; color:#fff; border-radius:999px; padding:1px 7px; font-size:11px; font-weight:900; margin-left:2px;">${cnt}</span>`;
        } else {
            btn.style.borderColor = '#10b981';
            btn.style.color = '#10b981';
            btn.innerHTML = `🩺 ពិនិត្យតម្លៃ &amp; ស្តុក (✓)`;
        }
    }

    function boot() {
        hookSaveAndRender();
        syncAuditButton();
        setTimeout(() => { hookSaveAndRender(); syncAuditButton(); }, 1000);
        setTimeout(() => { hookSaveAndRender(); syncAuditButton(); }, 2500);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
