/**
 * ============================================================================
 * SKM INTEGRATE POS — ENTERPRISE PACK A: INTERNAL CONTROLS (v12.32)
 * File: erp_control_guard.js (Lazy Loaded ONLY when Control flags in Tab 10 are ON)
 *   1) Credit Limit Hold + AR Aging (0-30 / 31-60 / 61-90 / >90 ថ្ងៃ)
 *   2) Maker-Checker Approval Workflow (High Discount / Special Requests + Telegram)
 *   3) 3-Way Stock Receiving Match (PO vs GRN vs Supplier Invoice + Moving Avg Cost)
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_ERP_CONTROL_GUARD_READY__) return;
    window.__SKM_ERP_CONTROL_GUARD_READY__ = true;

    const getERP = () => window.SKM_ERP;

    // =========================================================================
    // 1. CREDIT LIMIT + AR AGING (0-30 / 31-60 / 61-90 / >90 DAYS)
    // =========================================================================
    function getCreditLimitsMap() {
        const ERP = getERP();
        return ERP ? ERP.lsGet('credit_limits', {}) : {};
    }
    function saveCreditLimitsMap(map) {
        const ERP = getERP();
        if (ERP) ERP.lsSet('credit_limits', map || {});
    }
    function getDefaultCreditCfg() {
        const cfg = getERP()?.getCfg() || {};
        return {
            defaultLimitUsd: Math.max(0, parseFloat(cfg.defaultCreditLimit) || 0), // 0 = no global cap unless set per customer
            maxDays: Math.max(1, parseInt(cfg.maxCreditDays) || 30)
        };
    }

    function computeArAging() {
        const ERP = getERP();
        const now = Date.now();
        const limits = getCreditLimitsMap();
        const defCfg = getDefaultCreditCfg();
        const byCust = new Map();
        const buckets = { d0_30: 0, d31_60: 0, d61_90: 0, d90p: 0, total: 0 };
        let overdueCustCount = 0;

        (window.invoices || []).forEach(inv => {
            if (!inv) return;
            const st = String(inv.status || '').toLowerCase();
            if (st === 'paid') return;
            const tot = parseFloat(inv.totalAmount ?? inv.total ?? 0) || 0;
            const paid = parseFloat(inv.paidUsd ?? inv.paidAmount ?? 0) || 0;
            const rem = Math.max(0, tot - paid);
            if (rem <= 0.009) return;

            const name = String(inv.customerName || inv.customer || 'អតិថិជនទូទៅ').trim();
            const phone = String(inv.customerPhone || inv.phone || '').trim();
            const key = name.toLowerCase();
            const ts = ERP.getInvTs(inv) || now;
            const ageDays = Math.max(0, Math.floor((now - ts) / 86400000));

            if (ageDays <= 30) buckets.d0_30 += rem;
            else if (ageDays <= 60) buckets.d31_60 += rem;
            else if (ageDays <= 90) buckets.d61_90 += rem;
            else buckets.d90p += rem;
            buckets.total += rem;

            if (!byCust.has(key)) {
                const customLim = limits[key];
                byCust.set(key, {
                    key, name, phone,
                    d0_30: 0, d31_60: 0, d61_90: 0, d90p: 0,
                    total: 0, maxAge: 0, invCount: 0,
                    limitUsd: (customLim && customLim.limitUsd !== undefined && customLim.limitUsd !== '') ? Number(customLim.limitUsd) : defCfg.defaultLimitUsd,
                    maxDays: (customLim && customLim.maxDays) ? Number(customLim.maxDays) : defCfg.maxDays
                });
            }
            const c = byCust.get(key);
            if (!c.phone && phone) c.phone = phone;
            if (ageDays <= 30) c.d0_30 += rem;
            else if (ageDays <= 60) c.d31_60 += rem;
            else if (ageDays <= 90) c.d61_90 += rem;
            else c.d90p += rem;
            c.total += rem;
            c.invCount++;
            if (ageDays > c.maxAge) c.maxAge = ageDays;
        });

        const rows = Array.from(byCust.values()).map(c => {
            const overLimit = c.limitUsd > 0 && c.total > c.limitUsd;
            const overDays = c.maxAge > c.maxDays;
            if (overLimit || overDays) overdueCustCount++;
            return { ...c, overLimit, overDays };
        }).sort((a, b) => b.maxAge - a.maxAge || b.total - a.total);

        return { buckets, rows, overdueCustCount };
    }

    window._erpSaveCustLimit = function (custKey, limitInpId, daysInpId) {
        const ERP = getERP();
        const limVal = document.getElementById(limitInpId)?.value;
        const daysVal = document.getElementById(daysInpId)?.value;
        const map = getCreditLimitsMap();
        map[custKey] = {
            limitUsd: limVal === '' ? '' : Math.max(0, parseFloat(limVal) || 0),
            maxDays: Math.max(1, parseInt(daysVal) || getDefaultCreditCfg().maxDays)
        };
        saveCreditLimitsMap(map);
        ERP.toast('✅ បានរក្សាទុកដែនកំណត់ជំពាក់អតិថិជន!');
        ERP.renderHub();
        ERP.syncEntryButtons();
    };

    window._erpCopyDebtReminder = function (name, phone, totalUsd, maxAge) {
        const ERP = getERP();
        const shop = window.shopName || ERP.getBranch();
        const txt = `សួស្តី ${name} — ពី ${shop}៖ សូមរំលឹកអំពីទឹកប្រាក់ជំពាក់សរុប ${ERP.fUsd(totalUsd)} (យូរបំផុត ${maxAge} ថ្ងៃ)។ សូមអរគុណ!`;
        try { navigator.clipboard.writeText(txt); } catch (_) {}
        ERP.toast('📋 បានចម្លងសាររំលឹកទារប្រាក់រួចរាល់!');
    };

    window._erpExportAgingCsv = function () {
        const ERP = getERP();
        const { rows } = computeArAging();
        if (!rows.length) return ERP.toast('✅ គ្មានបំណុលជំពាក់ទេ!');
        ERP.downloadCsv(
            `AR_Aging_${ERP.getBranch()}_${new Date().toISOString().slice(0, 10)}.csv`,
            ['អតិថិជន', 'ទូរស័ព្ទ', 'វិក្កយបត្រ', '0-30 ថ្ងៃ($)', '31-60 ថ្ងៃ($)', '61-90 ថ្ងៃ($)', '>90 ថ្ងៃ($)', 'សរុបជំពាក់($)', 'ដែនកំណត់($)', 'អាយុបំណុល(ថ្ងៃ)'],
            rows.map(r => [r.name, r.phone, r.invCount, r.d0_30.toFixed(2), r.d31_60.toFixed(2), r.d61_90.toFixed(2), r.d90p.toFixed(2), r.total.toFixed(2), r.limitUsd || 'មិនកំណត់', r.maxAge])
        );
    };

    function renderCreditAgingTab(body) {
        const ERP = getERP();
        const { buckets, rows, overdueCustCount } = computeArAging();
        const defCfg = getDefaultCreditCfg();

        body.innerHTML = `
            <div class="skm-erp-kpis">
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">💰 បំណុលជំពាក់សរុប (AR)</div><div class="skm-erp-kpi-val" style="color:#f59e0b;">${ERP.fUsd(buckets.total)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🟢 0 – 30 ថ្ងៃ</div><div class="skm-erp-kpi-val" style="color:#10b981;">${ERP.fUsd(buckets.d0_30)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🟡 31 – 60 ថ្ងៃ</div><div class="skm-erp-kpi-val" style="color:#eab308;">${ERP.fUsd(buckets.d31_60)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🔴 > 60 ថ្ងៃ (ហួសកំណត់)</div><div class="skm-erp-kpi-val" style="color:#ef4444;">${ERP.fUsd(buckets.d61_90 + buckets.d90p)}</div></div>
            </div>
            <div class="skm-erp-row-bar">
                <div style="font-size:12px; color:var(--text-muted); font-weight:700;">
                    🛡️ លំនាំដើម៖ ដែនកំណត់ <b>${defCfg.defaultLimitUsd > 0 ? ERP.fUsd(defCfg.defaultLimitUsd) : 'តាមអតិថិជន'}</b> • អតិបរមា <b>${defCfg.maxDays} ថ្ងៃ</b> • ហួសកំណត់៖ <b style="color:${overdueCustCount > 0 ? '#ef4444' : '#10b981'};">${overdueCustCount} នាក់</b>
                </div>
                <button type="button" class="btn btn-outline" style="padding:5px 11px; font-size:12px;" onclick="window._erpExportAgingCsv()">📥 Export AR Aging CSV</button>
            </div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead>
                        <tr>
                            <th>អតិថិជន</th><th>0-30ថ្ងៃ</th><th>31-60ថ្ងៃ</th><th>61-90ថ្ងៃ</th><th>&gt;90ថ្ងៃ</th>
                            <th>សរុបជំពាក់</th><th>ដែនកំណត់ ($) / ថ្ងៃ</th><th>សកម្មភាព</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rows.length === 0 ? `<tr><td colspan="8" style="text-align:center; padding:26px; color:#10b981; font-weight:800;">✅ គ្មានអតិថិជនជំពាក់ទេ!</td></tr>` : rows.map((r, i) => `
                            <tr>
                                <td>
                                    <strong>${ERP.esc(r.name)}</strong>
                                    ${r.phone ? `<div style="font-size:11px; color:var(--text-muted);">${ERP.esc(r.phone)}</div>` : ''}
                                    <div style="margin-top:3px;">
                                        ${r.overLimit ? `<span class="skm-erp-pill red">⛔ លើសដែនប្រាក់</span> ` : ''}
                                        ${r.overDays ? `<span class="skm-erp-pill amber">⏰ ហួស ${r.maxAge} ថ្ងៃ</span>` : `<span class="skm-erp-pill green">${r.maxAge} ថ្ងៃ</span>`}
                                    </div>
                                </td>
                                <td>${ERP.fUsd(r.d0_30)}</td>
                                <td>${r.d31_60 > 0 ? `<b style="color:#eab308;">${ERP.fUsd(r.d31_60)}</b>` : '$0.00'}</td>
                                <td>${r.d61_90 > 0 ? `<b style="color:#f97316;">${ERP.fUsd(r.d61_90)}</b>` : '$0.00'}</td>
                                <td>${r.d90p > 0 ? `<b style="color:#ef4444;">${ERP.fUsd(r.d90p)}</b>` : '$0.00'}</td>
                                <td><strong style="color:#f59e0b;">${ERP.fUsd(r.total)}</strong><div style="font-size:10.5px; color:var(--text-muted);">${r.invCount} វិក្កយបត្រ</div></td>
                                <td>
                                    <div style="display:flex; gap:4px; align-items:center;">
                                        <input type="number" id="erpLim_${i}" class="skm-erp-inp" style="width:74px; height:30px; font-size:11.5px;" value="${r.limitUsd || ''}" placeholder="∞">
                                        <input type="number" id="erpDay_${i}" class="skm-erp-inp" style="width:52px; height:30px; font-size:11.5px;" value="${r.maxDays}">
                                        <button type="button" class="btn btn-primary" style="padding:4px 7px; font-size:11px;" onclick="window._erpSaveCustLimit('${ERP.escJs(r.key)}','erpLim_${i}','erpDay_${i}')">💾</button>
                                    </div>
                                </td>
                                <td>
                                    <button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:11px;" onclick="window._erpCopyDebtReminder('${ERP.escJs(r.name)}','${ERP.escJs(r.phone)}',${r.total},${r.maxAge})">📋 ទារប្រាក់</button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>`;
    }

    // =========================================================================
    // 2. MAKER-CHECKER APPROVAL WORKFLOW (High Discount / Special Requests)
    // =========================================================================
    function getApprovals() {
        const ERP = getERP();
        const arr = ERP ? ERP.lsGet('approvals', []) : [];
        return Array.isArray(arr) ? arr : [];
    }
    function saveApprovals(arr) {
        const ERP = getERP();
        if (ERP) ERP.lsSet('approvals', (arr || []).slice(0, 120));
    }

    window._erpCreateApprovalRequest = async function (reqType, summary, amountInfo) {
        const ERP = getERP();
        const code = String(Math.floor(1000 + Math.random() * 9000));
        const user = window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'Staff';
        const req = {
            id: 'APR-' + Date.now(),
            code,
            type: reqType,
            summary,
            amountInfo,
            maker: user,
            status: 'pending',
            ts: Date.now()
        };
        const arr = getApprovals();
        arr.unshift(req);
        saveApprovals(arr);

        const tgText = `✅ <b>សំណើសុំអនុម័ត (Maker-Checker — ${ERP.esc(window.shopName || ERP.getBranch())})</b>\n`
            + `👤 អ្នកស្នើ៖ <b>${ERP.esc(user)}</b>\n`
            + `📌 ប្រភេទ៖ <b>${ERP.esc(reqType)}</b>\n`
            + `📝 ព័ត៌មាន៖ ${ERP.esc(summary)}\n`
            + `🔑 កូដអនុម័ត (Approval Code)៖ <code>${code}</code>\n`
            + `<i>ផ្ញើកូដ ៤ ខ្ទង់នេះឱ្យបុគ្គលិក ឬចូល «👑 មជ្ឈមណ្ឌល ERP ➔ សំណើអនុម័ត» ដើម្បីអនុម័ត។</i>`;
        ERP.sendTelegram(tgText).catch(() => {});
        ERP.syncEntryButtons();
        return req;
    };

    window._erpDecideApproval = function (id, decision) {
        const ERP = getERP();
        if (!ERP.isMgrOrAdmin()) return ERP.toast('⛔ មានតែ Admin/Manager ប៉ុណ្ណោះអាចអនុម័តបាន!', true);
        const arr = getApprovals();
        const item = arr.find(x => x && x.id === id);
        if (!item) return;
        item.status = decision;
        item.checker = window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'Admin';
        item.decidedAt = Date.now();
        saveApprovals(arr);
        ERP.toast(decision === 'approved' ? `✅ បានអនុម័ត (កូដ៖ ${item.code})` : '❌ បានបដិសេធសំណើ!');
        ERP.renderHub();
        ERP.syncEntryButtons();
    };

    function renderMakerCheckerTab(body) {
        const ERP = getERP();
        const cfg = ERP.getCfg();
        const maxDiscPct = parseFloat(cfg.makerMaxDiscPct) || 10;
        const arr = getApprovals();
        const pendingCnt = arr.filter(x => x && x.status === 'pending').length;

        body.innerHTML = `
            <div class="skm-erp-kpis">
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">⏳ កំពុងរង់ចាំអនុម័ត</div><div class="skm-erp-kpi-val" style="color:${pendingCnt > 0 ? '#f59e0b' : '#10b981'};">${pendingCnt} សំណើ</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🏷️ ដែនបញ្ចុះតម្លៃបុគ្គលិក</div><div class="skm-erp-kpi-val" style="color:#38bdf8;">≤ ${maxDiscPct}%</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">📋 ប្រវត្តិសំណើសរុប</div><div class="skm-erp-kpi-val">${arr.length}</div></div>
            </div>
            <div class="skm-erp-card" style="font-size:12px; color:var(--text-muted); line-height:1.5;">
                💡 <b>របៀបដំណើរការ (SAP Maker-Checker)៖</b> ពេលបុគ្គលិកលក់ (Sales) ដាក់បញ្ចុះតម្លៃលើស <b>${maxDiscPct}%</b> ប្រព័ន្ធនឹងបង្កើត <b>កូដអនុម័ត ៤ ខ្ទង់</b> ហើយបាញ់ចូល <b>Telegram ម្ចាស់ហាង</b> ភ្លាម — បុគ្គលិកត្រូវបញ្ចូលកូដនោះ ឬម្ចាស់ហាងចុចអនុម័តក្នុងតារាងខាងក្រោមទើបគិតលុយចេញបាន។
            </div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>កាលបរិច្ឆេទ</th><th>អ្នកស្នើ (Maker)</th><th>ប្រភេទ &amp; ព័ត៌មាន</th><th>កូដ 4 ខ្ទង់</th><th>ស្ថានភាព</th><th>សកម្មភាព</th></tr></thead>
                    <tbody>
                        ${arr.length === 0 ? `<tr><td colspan="6" style="text-align:center; padding:26px; color:var(--text-muted);">មិនទាន់មានសំណើសុំអនុម័តទេ</td></tr>` : arr.map(r => `
                            <tr>
                                <td style="font-size:11.5px;">${ERP.fDate(r.ts)}</td>
                                <td><strong>${ERP.esc(r.maker)}</strong></td>
                                <td><span class="skm-erp-pill blue">${ERP.esc(r.type)}</span><div style="margin-top:3px;">${ERP.esc(r.summary)}</div></td>
                                <td><code style="font-size:14px; font-weight:900; color:#f59e0b;">${ERP.esc(r.code)}</code></td>
                                <td>
                                    ${r.status === 'pending' ? '<span class="skm-erp-pill amber">⏳ រង់ចាំ</span>'
                                      : r.status === 'approved' ? `<span class="skm-erp-pill green">✅ អនុម័ត (${ERP.esc(r.checker || '')})</span>`
                                      : `<span class="skm-erp-pill red">❌ បដិសេធ (${ERP.esc(r.checker || '')})</span>`}
                                </td>
                                <td>
                                    ${r.status === 'pending'
                                        ? `<button type="button" class="btn btn-success" style="padding:4px 8px; font-size:11px;" onclick="window._erpDecideApproval('${ERP.escJs(r.id)}','approved')">✅ អនុម័ត</button>
                                           <button type="button" class="btn btn-danger" style="padding:4px 8px; font-size:11px; margin-left:4px;" onclick="window._erpDecideApproval('${ERP.escJs(r.id)}','rejected')">❌ បដិសេធ</button>`
                                        : '<span style="color:var(--text-muted); font-size:11px;">រួចរាល់</span>'}
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>`;
    }

    // =========================================================================
    // 3. 3-WAY STOCK RECEIVING MATCH (PO ↔ GRN ↔ SUPPLIER INVOICE + AVG COST)
    // =========================================================================
    function get3WayLogs() {
        const ERP = getERP();
        const arr = ERP ? ERP.lsGet('threeway_logs', []) : [];
        return Array.isArray(arr) ? arr : [];
    }
    function save3WayLogs(arr) {
        const ERP = getERP();
        if (ERP) ERP.lsSet('threeway_logs', (arr || []).slice(0, 100));
    }

    window._erpPreview3Way = function () {
        const ERP = getERP();
        const prodId = document.getElementById('erp3wProd')?.value;
        const p = (window.inventory || []).find(x => x && String(x.id) === String(prodId));
        const box = document.getElementById('erp3wPreview');
        if (!box) return;
        if (!p) { box.innerHTML = ''; return; }

        const poQty = Math.max(0, parseFloat(document.getElementById('erp3wPoQty')?.value) || 0);
        const recQty = Math.max(0, parseFloat(document.getElementById('erp3wRecQty')?.value) || 0);
        const poCost = Math.max(0, parseFloat(document.getElementById('erp3wPoCost')?.value) || 0);
        const invCost = Math.max(0, parseFloat(document.getElementById('erp3wInvCost')?.value) || 0);

        const qtyDiff = recQty - poQty;
        const costDiff = invCost - poCost;
        const oldQty = Math.max(0, parseFloat(p.qty) || 0);
        const oldCost = Math.max(0, parseFloat(p.cost) || 0);
        const newAvgCost = (oldQty + recQty) > 0 ? ((oldQty * oldCost + recQty * invCost) / (oldQty + recQty)) : invCost;
        const sellPrice = parseFloat(p.price) || 0;

        const alerts = [];
        if (qtyDiff !== 0) alerts.push(`<span class="skm-erp-pill red">⚠️ ខុសចំនួន PO ↔ GRN៖ ${qtyDiff > 0 ? '+' : ''}${qtyDiff} (PO ${poQty} vs ទទួល ${recQty})</span>`);
        if (Math.abs(costDiff) > 0.004) alerts.push(`<span class="skm-erp-pill amber">⚠️ តម្លៃវិក្កយបត្រខុស PO៖ ${costDiff > 0 ? '+' : ''}${ERP.fUsd(costDiff)}/ឯកតា</span>`);
        if (sellPrice > 0 && invCost >= sellPrice) alerts.push(`<span class="skm-erp-pill red">🚨 ប្រយ័ត្ន! ថ្លៃដើមថ្មី (${ERP.fUsd(invCost)}) ≥ តម្លៃលក់បច្ចុប្បន្ន (${ERP.fUsd(sellPrice)})!</span>`);
        if (!alerts.length) alerts.push(`<span class="skm-erp-pill green">✅ ផ្ទៀងផ្ទាត់ 3-Way Match ត្រូវគ្នា ១០០%!</span>`);

        box.innerHTML = `
            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:6px;">${alerts.join('')}</div>
            <div style="font-size:12px; color:var(--text-muted);">
                ស្តុកថ្មី៖ <b>${oldQty} + ${recQty} = ${oldQty + recQty}</b> • ថ្លៃដើមមធ្យមថ្មី (Moving Avg)៖ <b style="color:#38bdf8;">${ERP.fUsd(newAvgCost)}</b> (ចាស់ ${ERP.fUsd(oldCost)}) • សរុបវិក្កយបត្រត្រូវបង់អ្នកផ្គត់ផ្ទាត់៖ <b style="color:#10b981;">${ERP.fUsd(recQty * invCost)}</b>
            </div>`;
    };

    window._erpOn3WayProdSelect = function (prodId) {
        const p = (window.inventory || []).find(x => x && String(x.id) === String(prodId));
        if (!p) return;
        const c = parseFloat(p.cost) || 0;
        const poC = document.getElementById('erp3wPoCost');
        const invC = document.getElementById('erp3wInvCost');
        if (poC) poC.value = c;
        if (invC) invC.value = c;
        window._erpPreview3Way();
    };

    window._erpCommit3WayReceive = async function () {
        const ERP = getERP();
        const prodId = document.getElementById('erp3wProd')?.value;
        const p = (window.inventory || []).find(x => x && String(x.id) === String(prodId));
        if (!p) return ERP.toast('⚠️ សូមជ្រើសរើសមុខទំនិញសិន!', true);

        const supplier = (document.getElementById('erp3wSupplier')?.value || 'Supplier').trim();
        const poNo = (document.getElementById('erp3wPoNo')?.value || ('PO-' + Date.now().toString().slice(-6))).trim();
        const poQty = Math.max(0, parseFloat(document.getElementById('erp3wPoQty')?.value) || 0);
        const recQty = Math.max(0, parseFloat(document.getElementById('erp3wRecQty')?.value) || 0);
        const poCost = Math.max(0, parseFloat(document.getElementById('erp3wPoCost')?.value) || 0);
        const invCost = Math.max(0, parseFloat(document.getElementById('erp3wInvCost')?.value) || 0);
        const useAvg = document.getElementById('erp3wUseAvg')?.checked !== false;

        if (recQty <= 0) return ERP.toast('⚠️ ចំនួនទទួលចូលឃ្លាំងត្រូវធំជាង 0!', true);

        const oldQty = Math.max(0, parseFloat(p.qty) || 0);
        const oldCost = Math.max(0, parseFloat(p.cost) || 0);
        const newQty = oldQty + recQty;
        const newCost = useAvg ? Number(((oldQty * oldCost + recQty * invCost) / newQty).toFixed(4)) : invCost;

        p.qty = newQty;
        p.cost = Number(newCost.toFixed(2));

        const br = ERP.getBranch();
        const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${br}_inv_pro`;
        if (window.SKM && window.SKM.safeSetItem) window.SKM.safeSetItem(invKey, JSON.stringify(window.inventory));
        else localStorage.setItem(invKey, JSON.stringify(window.inventory));

        if (window.supabaseClient && navigator.onLine) {
            try {
                await window.supabaseClient.from('pos_products').update({
                    qty: p.qty, cost: p.cost, updated_at: new Date().toISOString()
                }).eq('id', String(p.id)).eq('branch_id', br);
            } catch (_) {}
        }
        if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
        if (typeof window.logAction === 'function') window.logAction('add', p.name, recQty, `3-Way Receive (${poNo} / ${supplier} • ដើម $${p.cost})`, window.activeUser);
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();

        const logs = get3WayLogs();
        const hasVariance = (recQty !== poQty) || (Math.abs(invCost - poCost) > 0.004);
        logs.unshift({
            id: '3W-' + Date.now(), ts: Date.now(), poNo, supplier,
            prodName: p.name, poQty, recQty, poCost, invCost, newCost: p.cost,
            totalBill: recQty * invCost, hasVariance
        });
        save3WayLogs(logs);

        if (hasVariance) {
            ERP.sendTelegram(`🧾 <b>3-Way Match Variance (${ERP.esc(window.shopName || br)})</b>\n📦 ${ERP.esc(p.name)} (${ERP.esc(poNo)} / ${ERP.esc(supplier)})\n📊 PO: ${poQty} × ${ERP.fUsd(poCost)} ↔ ទទួលពិត: ${recQty} × ${ERP.fUsd(invCost)}\n💰 សរុបបង់៖ <b>${ERP.fUsd(recQty * invCost)}</b>`).catch(() => {});
        }
        ERP.toast(`✅ ទទួលស្តុក "${p.name}" +${recQty} & អាប់ដេតថ្លៃដើម ${ERP.fUsd(p.cost)} ជោគជ័យ!`);
        ERP.renderHub();
    };

    function render3WayMatchTab(body) {
        const ERP = getERP();
        const prods = (window.inventory || []).filter(p => p && p.name);
        const logs = get3WayLogs();
        const varCnt = logs.filter(l => l.hasVariance).length;

        body.innerHTML = `
            <div class="skm-erp-card">
                <div style="font-weight:900; color:#10b981; margin-bottom:10px;">🧾 ផ្ទៀងផ្ទាត់ ៣ ជាន់ពេលទទួលស្តុកចូល (PO ↔ រាប់ពិត GRN ↔ វិក្កយបត្រអ្នកផ្គត់ផ្ទាត់)</div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:8px; margin-bottom:10px;">
                    <select id="erp3wProd" class="skm-erp-inp" style="grid-column:span 2;" onchange="window._erpOn3WayProdSelect(this.value)">
                        <option value="">-- ជ្រើសរើសមុខទំនិញនាំចូល --</option>
                        ${prods.slice(0, 800).map(p => `<option value="${ERP.esc(p.id)}">${ERP.esc(p.name)} (ស្តុក: ${p.qty || 0} | ដើម: ${ERP.fUsd(p.cost)})</option>`).join('')}
                    </select>
                    <input type="text" id="erp3wSupplier" class="skm-erp-inp" placeholder="ឈ្មោះក្រុមហ៊ុនផ្គត់ផ្ទាត់...">
                    <input type="text" id="erp3wPoNo" class="skm-erp-inp" placeholder="លេខ PO (ឧ. PO-001)">
                    <input type="number" id="erp3wPoQty" class="skm-erp-inp" placeholder="ចំនួនកុម្ម៉ង់ (PO Qty)" oninput="window._erpPreview3Way()">
                    <input type="number" id="erp3wRecQty" class="skm-erp-inp" placeholder="ចំនួនរាប់ពិត (GRN Qty)" oninput="window._erpPreview3Way()">
                    <input type="number" step="0.01" id="erp3wPoCost" class="skm-erp-inp" placeholder="តម្លៃដើម PO ($)" oninput="window._erpPreview3Way()">
                    <input type="number" step="0.01" id="erp3wInvCost" class="skm-erp-inp" placeholder="តម្លៃលើវិក្កយបត្រ ($)" oninput="window._erpPreview3Way()">
                </div>
                <div id="erp3wPreview" style="margin-bottom:10px;"></div>
                <div class="skm-erp-row-bar">
                    <label style="font-size:12px; font-weight:700; display:flex; align-items:center; gap:6px; cursor:pointer;">
                        <input type="checkbox" id="erp3wUseAvg" checked onchange="window._erpPreview3Way()"> គណនាថ្លៃដើមមធ្យមអូតូ (Moving Average Cost)
                    </label>
                    <button type="button" class="btn btn-success" style="padding:7px 16px; font-size:12.5px;" onclick="window._erpCommit3WayReceive()">✅ បញ្ជាក់ទទួលស្តុក &amp; Sync Cloud</button>
                </div>
            </div>
            <div style="font-size:12.5px; font-weight:800; color:var(--text-muted);">📋 ប្រវត្តិទទួលស្តុក 3-Way Match (${logs.length} ដង • មានខុសគ្នា ${varCnt})</div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>ថ្ងៃទី</th><th>PO / អ្នកផ្គត់ផ្ទាត់</th><th>ទំនិញ</th><th>PO ↔ GRN</th><th>តម្លៃ PO ↔ Inv</th><th>សរុបបង់</th><th>លទ្ធផល</th></tr></thead>
                    <tbody>
                        ${logs.length === 0 ? `<tr><td colspan="7" style="text-align:center; padding:22px; color:var(--text-muted);">មិនទាន់មានកំណត់ត្រាទទួលស្តុក 3-Way ទេ</td></tr>` : logs.map(l => `
                            <tr>
                                <td style="font-size:11px;">${ERP.fDate(l.ts)}</td>
                                <td><strong>${ERP.esc(l.poNo)}</strong><div style="font-size:11px; color:var(--text-muted);">${ERP.esc(l.supplier)}</div></td>
                                <td><strong>${ERP.esc(l.prodName)}</strong></td>
                                <td>${l.poQty} ↔ <b>${l.recQty}</b></td>
                                <td>${ERP.fUsd(l.poCost)} ↔ <b>${ERP.fUsd(l.invCost)}</b></td>
                                <td><strong style="color:#10b981;">${ERP.fUsd(l.totalBill)}</strong></td>
                                <td>${l.hasVariance ? '<span class="skm-erp-pill amber">⚠️ ខុសគ្នា</span>' : '<span class="skm-erp-pill green">✅ ត្រូវ 100%</span>'}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>`;
    }

    // =========================================================================
    // POS CHECKOUT GUARDS (Credit Hold on Unpaid + Maker-Checker on High Discount)
    // =========================================================================
    function hookPosCheckoutGuards() {
        const ERP = getERP();
        if (!ERP) return;

        // Guard A: Credit Limit Hold on Unpaid Checkout
        if (typeof window.checkout === 'function' && !window.checkout.__skmErpCreditHooked) {
            const origCheckout = window.checkout;
            window.checkout = function (status, rUsd, rRiel, cUsd, cRiel) {
                if (ERP.isOn('creditLimit') && status === 'unpaid' && !window.__skmErpCreditBypassOnce) {
                    const custName = (document.getElementById('posCustomerName')?.value || '').trim();
                    if (custName) {
                        const { rows } = computeArAging();
                        const existing = rows.find(r => r.key === custName.toLowerCase());
                        const limits = getCreditLimitsMap();
                        const customLim = limits[custName.toLowerCase()];
                        const defCfg = getDefaultCreditCfg();
                        const limitUsd = (customLim && customLim.limitUsd !== undefined && customLim.limitUsd !== '') ? Number(customLim.limitUsd) : defCfg.defaultLimitUsd;
                        const maxDays = (customLim && customLim.maxDays) ? Number(customLim.maxDays) : defCfg.maxDays;
                        const currentDebt = existing ? existing.total : 0;
                        const cartAmt = Number(window.cartFinalUsd) || 0;
                        const projected = currentDebt + cartAmt;

                        const overLimit = limitUsd > 0 && projected > limitUsd;
                        const overDays = existing && existing.maxAge > maxDays;

                        if (overLimit || overDays) {
                            const reason = [
                                overLimit ? `• បំណុលចាស់ (${ERP.fUsd(currentDebt)}) + កន្ត្រកនេះ (${ERP.fUsd(cartAmt)}) = <b>${ERP.fUsd(projected)}</b> លើសដែនកំណត់ <b>${ERP.fUsd(limitUsd)}</b>` : '',
                                overDays ? `• មានវិក្កយបត្រហួសកំណត់ <b>${existing.maxAge} ថ្ងៃ</b> (អតិបរមា ${maxDays} ថ្ងៃ)` : ''
                            ].filter(Boolean).join('<br>');

                            if (ERP.isMgrOrAdmin() && typeof window.ksMsg === 'function') {
                                window.ksMsg(`<div style="text-align:left; font-size:13px; line-height:1.6;">⛔ <b>Credit Hold — អតិថិជន «${ERP.esc(custName)}»</b><br>${reason}<br><br>ក្នុងនាមជា Admin/Manager តើអ្នកចង់អនុញ្ញាតឱ្យជំពាក់បន្តទេ?</div>`, '💳 ចាក់សោដែនកំណត់ជំពាក់', true, () => {
                                    window.__skmErpCreditBypassOnce = true;
                                    try { origCheckout.apply(this, arguments); } finally { window.__skmErpCreditBypassOnce = false; }
                                });
                                return;
                            } else {
                                if (typeof window.ksMsg === 'function') {
                                    window.ksMsg(`<div style="text-align:left; font-size:13px; line-height:1.6;">⛔ <b>ប្រព័ន្ធចាក់សោហាមលក់ជំពាក់បន្ថែមសម្រាប់ «${ERP.esc(custName)}»</b><br>${reason}<br><br>សូមឱ្យភ្ញៀវទូទាត់ប្រាក់ចាស់សិន ឬសុំ Admin អនុញ្ញាត!</div>`, '💳 Credit Hold');
                                } else ERP.toast('⛔ អតិថិជនជំពាក់លើសដែនកំណត់!', true);
                                return;
                            }
                        }
                    }
                }
                return origCheckout.apply(this, arguments);
            };
            window.checkout.__skmErpCreditHooked = true;
        }

        // Guard B: Maker-Checker on High Discount for Sales Staff
        if (typeof window.openCheckoutModal === 'function' && !window.openCheckoutModal.__skmErpMcHooked) {
            const origOpenChk = window.openCheckoutModal;
            window.openCheckoutModal = function () {
                if (ERP.isOn('makerChecker') && !ERP.isMgrOrAdmin() && !window.__skmErpMcBypassOnce) {
                    const discVal = parseFloat(document.getElementById('posDiscount')?.value) || 0;
                    const discType = document.getElementById('posDiscountType')?.value || '%';
                    const maxPct = parseFloat(ERP.getCfg().makerMaxDiscPct) || 10;
                    const subTot = (window.cart || []).reduce((s, it) => s + ((parseFloat(it.price) || 0) * (parseFloat(it.cartQty || it.qty) || 1)), 0);
                    const effPct = discType === '%' ? discVal : (subTot > 0 ? (discVal / subTot) * 100 : 0);

                    if (effPct > maxPct) {
                        window._erpCreateApprovalRequest('បញ្ចុះតម្លៃខ្ពស់', `សុំបញ្ចុះតម្លៃ ${discType === '%' ? discVal + '%' : ERP.fUsd(discVal)} លើកន្ត្រក ${ERP.fUsd(subTot)}`, effPct).then(req => {
                            const entered = window.prompt(`🔒 ការបញ្ចុះតម្លៃ ${effPct.toFixed(1)}% លើសដែនកំណត់ (${maxPct}%)!\n\nប្រព័ន្ធបានផ្ញើសំណើទៅ Telegram ម្ចាស់ហាងរួចហើយ។\nសូមបញ្ចូលកូដអនុម័ត ៤ ខ្ទង់ពីម្ចាស់ហាង៖`);
                            const latest = getApprovals().find(x => x && x.id === req.id);
                            if ((entered && String(entered).trim() === req.code) || (latest && latest.status === 'approved')) {
                                window.__skmErpMcBypassOnce = true;
                                try { origOpenChk.apply(this, arguments); } finally { window.__skmErpMcBypassOnce = false; }
                            } else {
                                ERP.toast('❌ កូដអនុម័តមិនត្រឹមត្រូវ — សូមបន្ថយការបញ្ចុះតម្លៃ ឬរង់ចាំម្ចាស់ហាង!', true);
                            }
                        });
                        return;
                    }
                }
                return origOpenChk.apply(this, arguments);
            };
            window.openCheckoutModal.__skmErpMcHooked = true;
        }
    }

    function register() {
        const ERP = getERP();
        if (!ERP) return setTimeout(register, 150);

        ERP.registerTab({
            id: 'credit_aging', flag: 'creditLimit', order: 10,
            icon: '💳', label: 'អាយុបំណុល & ដែនជំពាក់',
            getBadge: () => ERP.isOn('creditLimit') ? computeArAging().overdueCustCount : 0,
            render: renderCreditAgingTab
        });
        ERP.registerTab({
            id: 'maker_checker', flag: 'makerChecker', order: 20,
            icon: '✅', label: 'សំណើអនុម័ត',
            getBadge: () => ERP.isOn('makerChecker') ? getApprovals().filter(x => x && x.status === 'pending').length : 0,
            render: renderMakerCheckerTab
        });
        ERP.registerTab({
            id: 'three_way_match', flag: 'threeWayMatch', order: 30,
            icon: '🧾', label: 'ទទួលស្តុក 3-Way Match',
            render: render3WayMatchTab
        });

        ERP.registerBadgeProvider(() => ERP.isOn('creditLimit') ? computeArAging().overdueCustCount : 0);
        ERP.registerBadgeProvider(() => ERP.isOn('makerChecker') ? getApprovals().filter(x => x && x.status === 'pending').length : 0);

        hookPosCheckoutGuards();
        setTimeout(hookPosCheckoutGuards, 1200);
        ERP.syncEntryButtons();
    }

    register();
})();
