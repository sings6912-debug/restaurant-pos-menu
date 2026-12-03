/**
 * ============================================================================
 * SKM INTEGRATE POS — ENTERPRISE PACK B: INVENTORY INTELLIGENCE (v12.32)
 * File: erp_stock_brain.js (Lazy Loaded ONLY when Stock Brain flags in Tab 10 are ON)
 *   1) Smart MRP Reorder (30-Day Sales Velocity × Lead Time + Safety Stock)
 *   2) ABC 80/20 Pareto Classification (Class A / B / C + Dead Stock Capital)
 *   3) End-to-End Lot/Batch & Expiry Recall Tracker (Shelf + Affected Customers)
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_ERP_STOCK_BRAIN_READY__) return;
    window.__SKM_ERP_STOCK_BRAIN_READY__ = true;

    const getERP = () => window.SKM_ERP;

    // =========================================================================
    // 1. SMART MRP REORDER (Sales Velocity Forecasting)
    // =========================================================================
    let mrpFilter = 'urgent'; // urgent | all

    function computeSmartMrp() {
        const ERP = getERP();
        const cfg = ERP.getCfg();
        const leadDays = Math.max(1, parseInt(cfg.mrpLeadDays) || 5);
        const bufferDays = Math.max(1, parseInt(cfg.mrpBufferDays) || 7);
        const lookbackDays = 30;
        const cutoff = Date.now() - (lookbackDays * 86400000);

        const soldById = new Map();
        const soldByName = new Map();
        (window.invoices || []).forEach(inv => {
            if (!inv) return;
            const ts = ERP.getInvTs(inv);
            if (ts && ts < cutoff) return;
            (inv.items || []).forEach(it => {
                if (!it) return;
                const q = Math.max(0, parseFloat(it.cartQty ?? it.qty ?? 0) || 0);
                if (q <= 0) return;
                if (it.id) soldById.set(String(it.id), (soldById.get(String(it.id)) || 0) + q);
                if (it.name) {
                    const nk = String(it.name).trim().toLowerCase();
                    soldByName.set(nk, (soldByName.get(nk) || 0) + q);
                }
            });
        });

        const rows = [];
        let urgentCount = 0;
        let estRestockBudget = 0;

        (window.inventory || []).forEach(p => {
            if (!p || !p.name) return;
            const qty = Math.max(0, parseFloat(p.qty) || 0);
            const cost = Math.max(0, parseFloat(p.cost) || 0);
            const sold30 = soldById.get(String(p.id)) ?? soldByName.get(String(p.name).trim().toLowerCase()) ?? 0;
            const dailyVel = sold30 / lookbackDays;
            const daysLeft = dailyVel > 0 ? (qty / dailyVel) : (qty <= 0 ? 0 : 999);
            const reorderPoint = Math.ceil(dailyVel * (leadDays + bufferDays));
            const targetStock = Math.ceil(dailyVel * (leadDays + bufferDays + 14)); // cover next 2 weeks after delivery
            let suggestQty = dailyVel > 0 ? Math.max(0, targetStock - qty) : (qty <= 0 ? 5 : 0);

            const isUrgent = (dailyVel > 0 && daysLeft <= (leadDays + bufferDays)) || (qty <= 0 && sold30 > 0);
            if (isUrgent && suggestQty > 0) {
                urgentCount++;
                estRestockBudget += suggestQty * cost;
            }
            if (sold30 > 0 || qty <= 5) {
                rows.push({
                    p, qty, cost, sold30, dailyVel, daysLeft, reorderPoint, suggestQty, isUrgent,
                    estCost: suggestQty * cost
                });
            }
        });

        rows.sort((a, b) => (b.isUrgent - a.isUrgent) || (a.daysLeft - b.daysLeft) || (b.sold30 - a.sold30));
        return { leadDays, bufferDays, rows, urgentCount, estRestockBudget };
    }

    window._erpSetMrpFilter = function (f) { mrpFilter = f; getERP().renderHub(); };

    window._erpExportMrpCsv = function () {
        const ERP = getERP();
        const { rows } = computeSmartMrp();
        const target = rows.filter(r => r.suggestQty > 0);
        if (!target.length) return ERP.toast('✅ គ្មានទំនិញត្រូវបញ្ជាទិញបន្ថែមទេ!');
        ERP.downloadCsv(
            `Smart_MRP_Reorder_${ERP.getBranch()}_${new Date().toISOString().slice(0, 10)}.csv`,
            ['កូដ', 'ឈ្មោះទំនិញ', 'ស្តុកបច្ចុប្បន្ន', 'លក់បាន 30ថ្ងៃ', 'ល្បឿន/ថ្ងៃ', 'សល់លក់បាន(ថ្ងៃ)', 'គួរទិញបន្ថែម', 'ថ្លៃដើម($)', 'ថវិកាប៉ាន់ស្មាន($)'],
            target.map(r => [r.p.customId || r.p.id, r.p.name, r.qty, r.sold30, r.dailyVel.toFixed(2), r.daysLeft >= 999 ? '∞' : Math.floor(r.daysLeft), r.suggestQty, r.cost.toFixed(2), r.estCost.toFixed(2)])
        );
    };

    window._erpSendMrpTelegram = async function () {
        const ERP = getERP();
        const { rows, estRestockBudget, leadDays } = computeSmartMrp();
        const urg = rows.filter(r => r.isUrgent && r.suggestQty > 0).slice(0, 20);
        if (!urg.length) return ERP.toast('✅ គ្មានទំនិញបន្ទាន់ត្រូវទិញថែមទេ!');
        const lines = [
            `📈 <b>បញ្ជីបញ្ជាទិញឆ្លាតវៃ MRP (${ERP.esc(window.shopName || ERP.getBranch())})</b>`,
            `🚚 រយៈពេលដឹកជញ្ជូន៖ ${leadDays} ថ្ងៃ • 💰 ថវិកាប៉ាន់ស្មាន៖ <b>${ERP.fUsd(estRestockBudget)}</b>`,
            `──────────────`,
            ...urg.map((r, i) => `${i + 1}. <b>${ERP.esc(r.p.name)}</b> — សល់ ${r.qty} (${r.daysLeft >= 999 ? '-' : Math.floor(r.daysLeft) + ' ថ្ងៃ'}) ➔ ទិញថែម <b>+${r.suggestQty}</b> (${ERP.fUsd(r.estCost)})`)
        ];
        const ok = await ERP.sendTelegram(lines.join('\n'));
        if (ok) ERP.toast('📲 ផ្ញើបញ្ជីបញ្ជាទិញ MRP ទៅ Telegram ជោគជ័យ!');
    };

    function renderMrpTab(body) {
        const ERP = getERP();
        const { leadDays, bufferDays, rows, urgentCount, estRestockBudget } = computeSmartMrp();
        const list = mrpFilter === 'urgent' ? rows.filter(r => r.isUrgent && r.suggestQty > 0) : rows;

        body.innerHTML = `
            <div class="skm-erp-kpis">
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🔥 ទំនិញជិតដាច់ស្តុក (MRP)</div><div class="skm-erp-kpi-val" style="color:${urgentCount > 0 ? '#ef4444' : '#10b981'};">${urgentCount} មុខ</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">💰 ថវិកាទិញចូលប៉ាន់ស្មាន</div><div class="skm-erp-kpi-val" style="color:#f59e0b;">${ERP.fUsd(estRestockBudget)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🚚 Lead Time + ស្តុកបម្រុង</div><div class="skm-erp-kpi-val" style="color:#38bdf8;">${leadDays} + ${bufferDays} ថ្ងៃ</div></div>
            </div>
            <div class="skm-erp-row-bar">
                <div style="display:flex; gap:6px;">
                    <button type="button" class="btn ${mrpFilter === 'urgent' ? 'btn-primary' : 'btn-outline'}" style="padding:5px 11px; font-size:12px;" onclick="window._erpSetMrpFilter('urgent')">🔥 បន្ទាន់ត្រូវទិញ (${urgentCount})</button>
                    <button type="button" class="btn ${mrpFilter === 'all' ? 'btn-primary' : 'btn-outline'}" style="padding:5px 11px; font-size:12px;" onclick="window._erpSetMrpFilter('all')">📦 ទំនិញលក់ដាច់ទាំងអស់ (${rows.length})</button>
                </div>
                <div style="display:flex; gap:6px;">
                    <button type="button" class="btn btn-outline" style="padding:5px 11px; font-size:12px; border-color:#0284c7; color:#38bdf8;" onclick="window._erpSendMrpTelegram()">📲 ផ្ញើ Telegram</button>
                    <button type="button" class="btn btn-outline" style="padding:5px 11px; font-size:12px;" onclick="window._erpExportMrpCsv()">📥 Export PO CSV</button>
                </div>
            </div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>ឈ្មោះទំនិញ</th><th>ស្តុកសល់</th><th>លក់ 30ថ្ងៃ</th><th>ល្បឿន/ថ្ងៃ</th><th>សល់លក់បាន</th><th>គួរទិញបន្ថែម</th><th>ថវិកាប៉ាន់ស្មាន</th></tr></thead>
                    <tbody>
                        ${list.length === 0 ? `<tr><td colspan="7" style="text-align:center; padding:26px; color:#10b981; font-weight:800;">✅ ស្តុកគ្រប់គ្រាន់ល្អ! មិនមានទំនិញជិតដាច់ទេ</td></tr>` : list.slice(0, 120).map(r => {
                            const dStr = r.daysLeft >= 999 ? '∞' : `${Math.floor(r.daysLeft)} ថ្ងៃ`;
                            const badgeCls = r.daysLeft <= leadDays ? 'red' : (r.daysLeft <= leadDays + bufferDays ? 'amber' : 'green');
                            return `<tr>
                                <td><strong>${ERP.esc(r.p.name)}</strong><div style="font-size:10.5px; color:var(--text-muted); font-family:monospace;">${ERP.esc(r.p.customId || r.p.id)}</div></td>
                                <td><b>${r.qty}</b> ${ERP.esc(r.p.unit || '')}</td>
                                <td>${r.sold30}</td>
                                <td>${r.dailyVel.toFixed(2)}/ថ្ងៃ</td>
                                <td><span class="skm-erp-pill ${badgeCls}">${dStr}</span></td>
                                <td><strong style="color:#f59e0b;">${r.suggestQty > 0 ? '+' + r.suggestQty : '-'}</strong></td>
                                <td>${ERP.fUsd(r.estCost)}</td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                </table>
            </div>`;
    }

    // =========================================================================
    // 2. ABC 80/20 PARETO ANALYTICS (SAP / Oracle Classification)
    // =========================================================================
    let abcPeriod = 90; // 30 | 90 | 0 (all)
    let abcClassFilter = 'ALL'; // ALL | A | B | C

    function computeAbc() {
        const ERP = getERP();
        const cutoff = abcPeriod > 0 ? (Date.now() - abcPeriod * 86400000) : 0;
        const revById = new Map();
        const qtyById = new Map();
        const revByName = new Map();
        const qtyByName = new Map();

        (window.invoices || []).forEach(inv => {
            if (!inv) return;
            const ts = ERP.getInvTs(inv);
            if (cutoff > 0 && ts && ts < cutoff) return;
            (inv.items || []).forEach(it => {
                if (!it) return;
                const q = Math.max(0, parseFloat(it.cartQty ?? it.qty ?? 0) || 0);
                const pr = Math.max(0, parseFloat(it.price) || 0);
                const rev = q * pr;
                if (it.id) {
                    const idK = String(it.id);
                    revById.set(idK, (revById.get(idK) || 0) + rev);
                    qtyById.set(idK, (qtyById.get(idK) || 0) + q);
                }
                if (it.name) {
                    const nK = String(it.name).trim().toLowerCase();
                    revByName.set(nK, (revByName.get(nK) || 0) + rev);
                    qtyByName.set(nK, (qtyByName.get(nK) || 0) + q);
                }
            });
        });

        let totalRev = 0;
        const items = (window.inventory || []).filter(p => p && p.name).map(p => {
            const idK = String(p.id);
            const nK = String(p.name).trim().toLowerCase();
            const rev = revById.get(idK) ?? revByName.get(nK) ?? 0;
            const sold = qtyById.get(idK) ?? qtyByName.get(nK) ?? 0;
            const stockVal = (Math.max(0, parseFloat(p.qty) || 0)) * (Math.max(0, parseFloat(p.cost) || 0));
            totalRev += rev;
            return { p, rev, sold, stockVal, cls: 'C', share: 0, cumShare: 0 };
        });

        items.sort((a, b) => b.rev - a.rev || b.stockVal - a.stockVal);
        let cum = 0;
        const summary = { A: { cnt: 0, rev: 0, cap: 0 }, B: { cnt: 0, rev: 0, cap: 0 }, C: { cnt: 0, rev: 0, cap: 0 } };

        items.forEach(it => {
            it.share = totalRev > 0 ? (it.rev / totalRev) * 100 : 0;
            if (it.rev <= 0) {
                it.cls = 'C';
            } else if (cum < 80) {
                it.cls = 'A';
            } else if (cum < 95) {
                it.cls = 'B';
            } else {
                it.cls = 'C';
            }
            cum += it.share;
            it.cumShare = Math.min(100, cum);
            summary[it.cls].cnt++;
            summary[it.cls].rev += it.rev;
            summary[it.cls].cap += it.stockVal;
        });

        return { items, totalRev, summary };
    }

    window._erpSetAbcPeriod = function (d) { abcPeriod = d; getERP().renderHub(); };
    window._erpSetAbcClass = function (c) { abcClassFilter = c; getERP().renderHub(); };
    window._erpExportAbcCsv = function () {
        const ERP = getERP();
        const { items } = computeAbc();
        ERP.downloadCsv(
            `ABC_Analytics_${ERP.getBranch()}_${new Date().toISOString().slice(0, 10)}.csv`,
            ['ថ្នាក់ ABC', 'កូដ', 'ឈ្មោះទំនិញ', 'លក់បាន', 'ចំណូល($)', 'ភាគរយ(%)', 'ស្តុកសល់', 'ដើមទុនជាប់ក្នុងស្តុក($)'],
            items.map(it => [it.cls, it.p.customId || it.p.id, it.p.name, it.sold, it.rev.toFixed(2), it.share.toFixed(2) + '%', it.p.qty || 0, it.stockVal.toFixed(2)])
        );
    };

    function renderAbcTab(body) {
        const ERP = getERP();
        const { items, totalRev, summary } = computeAbc();
        const filtered = abcClassFilter === 'ALL' ? items : items.filter(x => x.cls === abcClassFilter);

        body.innerHTML = `
            <div class="skm-erp-kpis">
                <div class="skm-erp-kpi" style="border-left:4px solid #10b981;">
                    <div class="skm-erp-kpi-lbl">🏆 ថ្នាក់ A (Top 80% ចំណូល — ហាមដាច់ស្តុក)</div>
                    <div class="skm-erp-kpi-val" style="color:#10b981;">${summary.A.cnt} មុខ • ${ERP.fUsd(summary.A.rev)}</div>
                    <div style="font-size:11px; color:var(--text-muted);">ដើមទុនក្នុងស្តុក៖ ${ERP.fUsd(summary.A.cap)}</div>
                </div>
                <div class="skm-erp-kpi" style="border-left:4px solid #38bdf8;">
                    <div class="skm-erp-kpi-lbl">⚖️ ថ្នាក់ B (15% ចំណូលបន្ទាប់)</div>
                    <div class="skm-erp-kpi-val" style="color:#38bdf8;">${summary.B.cnt} មុខ • ${ERP.fUsd(summary.B.rev)}</div>
                    <div style="font-size:11px; color:var(--text-muted);">ដើមទុនក្នុងស្តុក៖ ${ERP.fUsd(summary.B.cap)}</div>
                </div>
                <div class="skm-erp-kpi" style="border-left:4px solid #ef4444;">
                    <div class="skm-erp-kpi-lbl">🐢 ថ្នាក់ C (5% / លក់យឺត — កប់ដើមទុន)</div>
                    <div class="skm-erp-kpi-val" style="color:#ef4444;">${summary.C.cnt} មុខ • ${ERP.fUsd(summary.C.rev)}</div>
                    <div style="font-size:11px; color:var(--text-muted);">ដើមទុនកប់ស្តុក៖ <b style="color:#f59e0b;">${ERP.fUsd(summary.C.cap)}</b></div>
                </div>
            </div>
            <div class="skm-erp-row-bar">
                <div style="display:flex; gap:5px; flex-wrap:wrap;">
                    ${[[30,'30 ថ្ងៃ'],[90,'90 ថ្ងៃ'],[0,'ទាំងអស់']].map(([d,l]) => `<button type="button" class="btn ${abcPeriod === d ? 'btn-primary' : 'btn-outline'}" style="padding:5px 10px; font-size:11.5px;" onclick="window._erpSetAbcPeriod(${d})">${l}</button>`).join('')}
                    <span style="opacity:0.4;">|</span>
                    ${[['ALL','ទាំងអស់'],['A','🏆 Class A'],['B','⚖️ Class B'],['C','🐢 Class C']].map(([c,l]) => `<button type="button" class="btn ${abcClassFilter === c ? 'btn-warning' : 'btn-outline'}" style="padding:5px 10px; font-size:11.5px;" onclick="window._erpSetAbcClass('${c}')">${l}</button>`).join('')}
                </div>
                <button type="button" class="btn btn-outline" style="padding:5px 11px; font-size:12px;" onclick="window._erpExportAbcCsv()">📥 Export ABC CSV</button>
            </div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>ថ្នាក់</th><th>ឈ្មោះទំនិញ</th><th>លក់បាន</th><th>ចំណូល</th><th>% នៃចំណូល</th><th>ស្តុកសល់</th><th>ដើមទុនជាប់ស្តុក</th></tr></thead>
                    <tbody>
                        ${filtered.slice(0, 120).map(it => {
                            const pill = it.cls === 'A' ? '<span class="skm-erp-pill green">🏆 A</span>'
                                : (it.cls === 'B' ? '<span class="skm-erp-pill blue">⚖️ B</span>' : '<span class="skm-erp-pill red">🐢 C</span>');
                            return `<tr>
                                <td>${pill}</td>
                                <td><strong>${ERP.esc(it.p.name)}</strong><div style="font-size:10.5px; color:var(--text-muted);">${ERP.esc(it.p.category || '-')}</div></td>
                                <td>${it.sold}</td>
                                <td><strong style="color:#10b981;">${ERP.fUsd(it.rev)}</strong></td>
                                <td>${it.share.toFixed(1)}%</td>
                                <td>${it.p.qty || 0}</td>
                                <td>${ERP.fUsd(it.stockVal)}</td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                </table>
            </div>`;
    }

    // =========================================================================
    // 3. END-TO-END LOT / BATCH / PRODUCT RECALL TRACKER
    // =========================================================================
    let recallQuery = '';

    function runRecallSearch(q) {
        const ERP = getERP();
        const term = String(q || '').trim().toLowerCase();
        if (!term) return { shelf: [], sold: [], totalAffectedQty: 0 };

        const shelf = (window.inventory || []).filter(p => {
            if (!p) return false;
            const hay = `${p.name || ''} ${p.customId || ''} ${p.id || ''} ${p.expiry || ''} ${p.desc || p.description || ''} ${p.lotNo || ''}`.toLowerCase();
            return hay.includes(term);
        });

        const sold = [];
        let totalAffectedQty = 0;
        (window.invoices || []).forEach(inv => {
            if (!inv || !Array.isArray(inv.items)) return;
            inv.items.forEach(it => {
                if (!it) return;
                const hay = `${it.name || ''} ${it.customId || ''} ${it.id || ''} ${it.phBatchLabel || ''} ${it.serialNo || ''} ${it.expiry || ''}`.toLowerCase();
                if (hay.includes(term)) {
                    const qSold = Math.max(0, parseFloat(it.cartQty ?? it.qty ?? 1) || 1);
                    totalAffectedQty += qSold;
                    sold.push({
                        invId: inv.id || inv.invoiceNo || '-',
                        date: ERP.fDate(ERP.getInvTs(inv) || inv.date),
                        custName: inv.customerName || inv.customer || 'អតិថិជនទូទៅ',
                        custPhone: inv.customerPhone || inv.phone || '',
                        itemName: it.name || '-',
                        batchInfo: it.phBatchLabel || it.serialNo || it.expiry || '-',
                        qty: qSold
                    });
                }
            });
        });

        return { shelf, sold, totalAffectedQty };
    }

    window._erpOnRecallSearch = function (v) {
        recallQuery = v || '';
        const box = document.getElementById('erpRecallResultsBox');
        if (box) box.innerHTML = buildRecallResultsHtml();
    };

    window._erpCopyRecallMsg = function (custName, itemName, batchInfo, invId) {
        const ERP = getERP();
        const shop = window.shopName || ERP.getBranch();
        const txt = `សួស្តី ${custName} — ជូនដំណឹងបន្ទាន់ពី ${shop}៖ សូមផ្អាកការប្រើប្រាស់ "${itemName}" (${batchInfo}) តាមវិក្កយបត្រ ${invId} និងយកមកដូរ/សងប្រាក់វិញនៅហាង។ សូមអរគុណ!`;
        try { navigator.clipboard.writeText(txt); } catch (_) {}
        ERP.toast('📋 បានចម្លងសារជូនដំណឹង Recall ជូនភ្ញៀវ!');
    };

    window._erpExportRecallCsv = function () {
        const ERP = getERP();
        const { sold } = runRecallSearch(recallQuery);
        if (!sold.length) return ERP.toast('⚠️ គ្មានបញ្ជីអតិថិជនពាក់ព័ន្ធដើម្បី Export ទេ!', true);
        ERP.downloadCsv(
            `Lot_Recall_${recallQuery.replace(/[^a-zA-Z0-9_-]/g, '_')}_${new Date().toISOString().slice(0, 10)}.csv`,
            ['លេខវិក្កយបត្រ', 'ថ្ងៃទិញ', 'ឈ្មោះអតិថិជន', 'ទូរស័ព្ទ', 'ឈ្មោះទំនិញ', 'Lot / EXP / Serial', 'ចំនួនទិញ'],
            sold.map(s => [s.invId, s.date, s.custName, s.custPhone, s.itemName, s.batchInfo, s.qty])
        );
    };

    function buildRecallResultsHtml() {
        const ERP = getERP();
        if (!recallQuery.trim()) {
            return `<div class="skm-erp-card" style="text-align:center; padding:26px; color:var(--text-muted);">
                🔍 វាយ <b>លេខ Lot/Batch</b>, <b>ឈ្មោះថ្នាំ</b>, <b>Barcode</b> ឬ <b>ថ្ងៃផុតកំណត់ (YYYY-MM)</b> ខាងលើ ដើម្បីតាមដានទាំងស្តុកនៅសល់លើធ្នើរ និងបញ្ជីអតិថិជនទាំងអស់ដែលបានទិញ!
            </div>`;
        }
        const { shelf, sold, totalAffectedQty } = runRecallSearch(recallQuery);
        const shelfQty = shelf.reduce((s, p) => s + (parseFloat(p.qty) || 0), 0);

        return `
            <div class="skm-erp-kpis" style="margin-bottom:10px;">
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">📦 នៅសល់លើធ្នើរត្រូវដកចេញ</div><div class="skm-erp-kpi-val" style="color:#f59e0b;">${shelf.length} មុខ (${shelfQty} ឯកតា)</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">👥 អតិថិជនបានទិញរួច</div><div class="skm-erp-kpi-val" style="color:#ef4444;">${sold.length} វិក្កយបត្រ (${totalAffectedQty} ឯកតា)</div></div>
            </div>
            <div style="font-size:12.5px; font-weight:800; margin-bottom:6px; color:#f59e0b;">📦 ១. ស្តុកនៅសល់ក្នុងហាង (ត្រូវដកទុកដាច់ដោយឡែក)</div>
            <div class="skm-erp-tbl-wrap" style="margin-bottom:12px;">
                <table class="skm-erp-tbl">
                    <thead><tr><th>ឈ្មោះទំនិញ</th><th>កូដ</th><th>ថ្ងៃផុតកំណត់</th><th>ស្តុកសល់</th></tr></thead>
                    <tbody>
                        ${shelf.length === 0 ? `<tr><td colspan="4" style="text-align:center; padding:14px; color:var(--text-muted);">មិនមានស្តុកសល់លើធ្នើរទេ</td></tr>` : shelf.slice(0, 40).map(p => `
                            <tr><td><strong>${ERP.esc(p.name)}</strong></td><td style="font-family:monospace;">${ERP.esc(p.customId || p.id)}</td><td>${ERP.esc(p.expiry ? ERP.fDate(p.expiry) : '-')}</td><td><b style="color:#f59e0b;">${p.qty || 0}</b></td></tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
            <div style="font-size:12.5px; font-weight:800; margin-bottom:6px; color:#ef4444;">👥 ២. បញ្ជីអតិថិជនដែលបានទិញ (Recall Contact List)</div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>វិក្កយបត្រ</th><th>ថ្ងៃទី</th><th>អតិថិជន</th><th>ទំនិញ &amp; Lot/EXP</th><th>ចំនួន</th><th>សកម្មភាព</th></tr></thead>
                    <tbody>
                        ${sold.length === 0 ? `<tr><td colspan="6" style="text-align:center; padding:14px; color:#10b981;">✅ មិនទាន់មានអតិថិជនទិញឡូតិ៍នេះទេ</td></tr>` : sold.slice(0, 80).map(s => `
                            <tr>
                                <td style="font-family:monospace; font-size:11px;">${ERP.esc(s.invId)}</td>
                                <td style="font-size:11.5px;">${ERP.esc(s.date)}</td>
                                <td><strong>${ERP.esc(s.custName)}</strong>${s.custPhone ? `<div style="font-size:11px; color:#38bdf8;">📞 ${ERP.esc(s.custPhone)}</div>` : ''}</td>
                                <td>${ERP.esc(s.itemName)}<div style="font-size:10.5px; color:var(--text-muted);">${ERP.esc(s.batchInfo)}</div></td>
                                <td><b>${s.qty}</b></td>
                                <td><button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:11px;" onclick="window._erpCopyRecallMsg('${ERP.escJs(s.custName)}','${ERP.escJs(s.itemName)}','${ERP.escJs(s.batchInfo)}','${ERP.escJs(s.invId)}')">📋 សារ Recall</button></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>`;
    }

    function renderLotRecallTab(body) {
        const ERP = getERP();
        body.innerHTML = `
            <div class="skm-erp-row-bar">
                <input type="text" class="skm-erp-inp" style="flex:1; min-width:220px;" placeholder="🔍 វាយលេខ Lot/Batch, ឈ្មោះថ្នាំ, Barcode ឬ ឆ្នាំ-ខែ ផុតកំណត់..." value="${ERP.esc(recallQuery)}" oninput="window._erpOnRecallSearch(this.value)">
                <button type="button" class="btn btn-outline" style="padding:6px 12px; font-size:12px;" onclick="window._erpExportRecallCsv()">📥 Export Recall CSV</button>
            </div>
            <div id="erpRecallResultsBox">${buildRecallResultsHtml()}</div>`;
    }

    function register() {
        const ERP = getERP();
        if (!ERP) return setTimeout(register, 150);

        ERP.registerTab({
            id: 'smart_mrp', flag: 'smartReorder', order: 40,
            icon: '📈', label: 'ព្យាករណ៍ស្តុក MRP',
            getBadge: () => ERP.isOn('smartReorder') ? computeSmartMrp().urgentCount : 0,
            render: renderMrpTab
        });
        ERP.registerTab({
            id: 'abc_analytics', flag: 'abcAnalytics', order: 50,
            icon: '🏆', label: 'ចាត់ថ្នាក់ A-B-C',
            render: renderAbcTab
        });
        ERP.registerTab({
            id: 'lot_recall', flag: 'lotRecall', order: 60,
            icon: '🔍', label: 'តាមដាន Lot Recall',
            render: renderLotRecallTab
        });

        ERP.registerBadgeProvider(() => ERP.isOn('smartReorder') ? computeSmartMrp().urgentCount : 0);
        ERP.syncEntryButtons();
    }

    register();
})();
