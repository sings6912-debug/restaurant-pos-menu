/**
 * ============================================================================
 * SKM INTEGRATE POS — ENTERPRISE PACK C: EXECUTIVE FINANCE & XILNEX HQ (v12.32)
 * File: erp_finance_hq.js (Lazy Loaded ONLY when Finance/HQ flags in Tab 10 are ON)
 *   1) Automated P&L & Cash Flow Statement + Interactive What-If Price/Cost Simulator
 *   2) Xilnex-Style Multi-Branch HQ Center (Live Branch Compare + Price Push + Promo Broadcast)
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_ERP_FINANCE_HQ_READY__) return;
    window.__SKM_ERP_FINANCE_HQ_READY__ = true;

    const getERP = () => window.SKM_ERP;

    // =========================================================================
    // 1. AUTOMATED P&L & CASH FLOW + WHAT-IF MARGIN SIMULATOR
    // =========================================================================
    let pnlRange = 'month'; // today | month | last_month | all
    let whatIfPricePct = 0;
    let whatIfCostPct = 0;

    function getPnlBounds() {
        const now = new Date();
        if (pnlRange === 'today') {
            const s = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
            return { from: s, to: Infinity, label: 'ថ្ងៃនេះ' };
        }
        if (pnlRange === 'month') {
            const s = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
            return { from: s, to: Infinity, label: `ខែ ${now.getMonth() + 1}/${now.getFullYear()}` };
        }
        if (pnlRange === 'last_month') {
            const s = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0).getTime();
            const e = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999).getTime();
            return { from: s, to: e, label: 'ខែមុន' };
        }
        return { from: 0, to: Infinity, label: 'ទិន្នន័យទាំងអស់' };
    }

    function computePnL() {
        const ERP = getERP();
        const bounds = getPnlBounds();
        let grossSales = 0, totalDiscount = 0, netRevenue = 0;
        let cashCollected = 0, pendingAr = 0, cogs = 0, invCount = 0;

        const invMap = new Map();
        (window.inventory || []).forEach(p => { if (p) invMap.set(String(p.id), p); });

        (window.invoices || []).forEach(inv => {
            if (!inv) return;
            const ts = ERP.getInvTs(inv);
            if (ts && (ts < bounds.from || ts > bounds.to)) return;
            invCount++;

            const tot = Math.max(0, parseFloat(inv.totalAmount ?? inv.total ?? 0) || 0);
            const st = String(inv.status || 'unpaid').toLowerCase();
            const paid = st === 'paid' ? tot : Math.min(tot, Math.max(0, parseFloat(inv.paidUsd ?? inv.paidAmount ?? 0) || 0));
            const rem = Math.max(0, tot - paid);

            netRevenue += tot;
            cashCollected += paid;
            pendingAr += rem;

            let lineGross = 0;
            (inv.items || []).forEach(it => {
                if (!it) return;
                const q = Math.max(0, parseFloat(it.cartQty ?? it.qty ?? 1) || 1);
                const pr = Math.max(0, parseFloat(it.price) || 0);
                lineGross += pr * q;
                const prod = invMap.get(String(it.id));
                const unitCost = Math.max(0, parseFloat(it.cost) || (prod ? (parseFloat(prod.cost) || 0) : 0));
                cogs += unitCost * q;
            });
            grossSales += Math.max(tot, lineGross);
            totalDiscount += Math.max(0, lineGross - tot);
        });

        let totalExpenses = 0;
        const expByCat = {};
        (window.expenses || []).forEach(ex => {
            if (!ex) return;
            const ts = ex.timestamp || Date.parse(ex.date || '') || 0;
            if (ts && (ts < bounds.from || ts > bounds.to)) return;
            const amt = Math.max(0, parseFloat(ex.amount) || 0);
            const cat = String(ex.category || 'ចំណាយផ្សេងៗ').trim();
            totalExpenses += amt;
            expByCat[cat] = (expByCat[cat] || 0) + amt;
        });

        const grossProfit = netRevenue - cogs;
        const grossMarginPct = netRevenue > 0 ? (grossProfit / netRevenue) * 100 : 0;
        const netProfit = grossProfit - totalExpenses;
        const netMarginPct = netRevenue > 0 ? (netProfit / netRevenue) * 100 : 0;
        const netCashFlow = cashCollected - totalExpenses;

        return {
            bounds, invCount, grossSales, totalDiscount, netRevenue,
            cogs, grossProfit, grossMarginPct, totalExpenses, expByCat,
            netProfit, netMarginPct, cashCollected, pendingAr, netCashFlow
        };
    }

    window._erpSetPnlRange = function (r) { pnlRange = r; getERP().renderHub(); };
    window._erpUpdateWhatIf = function (pPct, cPct) {
        if (pPct !== null) whatIfPricePct = parseFloat(pPct) || 0;
        if (cPct !== null) whatIfCostPct = parseFloat(cPct) || 0;
        const box = document.getElementById('erpWhatIfOutput');
        if (!box) return;
        const ERP = getERP();
        const d = computePnL();
        const simRev = d.netRevenue * (1 + whatIfPricePct / 100);
        const simCogs = d.cogs * (1 + whatIfCostPct / 100);
        const simNet = simRev - simCogs - d.totalExpenses;
        const diff = simNet - d.netProfit;
        box.innerHTML = `
            <div style="font-size:12.5px; font-weight:800;">
                ព្យាករណ៍ប្រាក់ចំណេញសុទ្ធថ្មី៖ <span style="color:${simNet >= 0 ? '#10b981' : '#ef4444'}; font-size:15px;">${ERP.fUsd(simNet)}</span>
                <span style="margin-left:8px; color:${diff >= 0 ? '#10b981' : '#ef4444'};">(${diff >= 0 ? '+' : ''}${ERP.fUsd(diff)})</span>
            </div>`;
    };

    window._erpSendPnlTelegram = async function () {
        const ERP = getERP();
        const d = computePnL();
        const lines = [
            `📊 <b>របាយការណ៍ចំណេញ-ខាត P&amp;L (${ERP.esc(window.shopName || ERP.getBranch())})</b>`,
            `📅 រយៈពេល៖ <b>${d.bounds.label}</b> (${d.invCount} វិក្កយបត្រ)`,
            `──────────────`,
            `💵 ចំណូលលក់សុទ្ធ៖ <b>${ERP.fUsd(d.netRevenue)}</b>`,
            `📦 ថ្លៃដើមទំនិញ (COGS)៖ -${ERP.fUsd(d.cogs)}`,
            `📈 ចំណេញដុល (Gross Profit)៖ <b>${ERP.fUsd(d.grossProfit)}</b> (${d.grossMarginPct.toFixed(1)}%)`,
            `📉 ចំណាយប្រតិបត្តិការ៖ -${ERP.fUsd(d.totalExpenses)}`,
            `🏆 <b>ប្រាក់ចំណេញសុទ្ធ (Net Profit)៖ ${ERP.fUsd(d.netProfit)} (${d.netMarginPct.toFixed(1)}%)</b>`,
            `──────────────`,
            `💰 សាច់ប្រាក់ប្រមូលបានពិត៖ ${ERP.fUsd(d.cashCollected)} | ⏳ នៅជំពាក់៖ ${ERP.fUsd(d.pendingAr)}`,
            `🏦 លំហូរសាច់ប្រាក់សុទ្ធ (Cash Flow)៖ <b>${ERP.fUsd(d.netCashFlow)}</b>`
        ];
        const ok = await ERP.sendTelegram(lines.join('\n'));
        if (ok) ERP.toast('📲 ផ្ញើរបាយការណ៍ P&L ចូល Telegram ម្ចាស់ហាងជោគជ័យ!');
    };

    window._erpPrintPnl = function () {
        const ERP = getERP();
        const d = computePnL();
        const html = `
            <div style="font-family:'Kantumruy Pro',sans-serif; padding:16px; color:#000;">
                <h2 style="text-align:center; margin:0 0 4px;">${ERP.esc(window.shopName || ERP.getBranch())}</h2>
                <div style="text-align:center; font-size:13px; margin-bottom:12px;">របាយការណ៍ចំណេញ-ខាត &amp; លំហូរសាច់ប្រាក់ (P&amp;L) — ${d.bounds.label}</div>
                <table style="width:100%; border-collapse:collapse; font-size:13px;">
                    <tr><td style="padding:6px; border-bottom:1px solid #ccc;">ចំណូលលក់ដុល (Gross Sales)</td><td style="text-align:right; padding:6px; border-bottom:1px solid #ccc;">${ERP.fUsd(d.grossSales)}</td></tr>
                    <tr><td style="padding:6px; border-bottom:1px solid #ccc;">(-) បញ្ចុះតម្លៃ (Discounts)</td><td style="text-align:right; padding:6px; border-bottom:1px solid #ccc;">-${ERP.fUsd(d.totalDiscount)}</td></tr>
                    <tr><td style="padding:6px; border-bottom:1px solid #000; font-weight:bold;">ចំណូលលក់សុទ្ធ (Net Revenue)</td><td style="text-align:right; padding:6px; border-bottom:1px solid #000; font-weight:bold;">${ERP.fUsd(d.netRevenue)}</td></tr>
                    <tr><td style="padding:6px; border-bottom:1px solid #ccc;">(-) ថ្លៃដើមទំនិញលក់ចេញ (COGS)</td><td style="text-align:right; padding:6px; border-bottom:1px solid #ccc;">-${ERP.fUsd(d.cogs)}</td></tr>
                    <tr><td style="padding:6px; border-bottom:1px solid #000; font-weight:bold;">ប្រាក់ចំណេញដុល (Gross Profit • ${d.grossMarginPct.toFixed(1)}%)</td><td style="text-align:right; padding:6px; border-bottom:1px solid #000; font-weight:bold;">${ERP.fUsd(d.grossProfit)}</td></tr>
                    <tr><td style="padding:6px; border-bottom:1px solid #ccc;">(-) ចំណាយប្រតិបត្តិការសរុប (OPEX)</td><td style="text-align:right; padding:6px; border-bottom:1px solid #ccc;">-${ERP.fUsd(d.totalExpenses)}</td></tr>
                    <tr><td style="padding:8px 6px; font-weight:900; font-size:15px;">🏆 ប្រាក់ចំណេញសុទ្ធ (Net Profit • ${d.netMarginPct.toFixed(1)}%)</td><td style="text-align:right; padding:8px 6px; font-weight:900; font-size:15px;">${ERP.fUsd(d.netProfit)}</td></tr>
                </table>
            </div>`;
        if (typeof window.executePrint === 'function') window.executePrint(html, 'Executive P&L Report');
        else { const w = window.open('', '', 'width=720,height=800'); if (w) { w.document.write(html); w.document.close(); setTimeout(() => { w.print(); w.close(); }, 350); } }
    };

    function renderPnlTab(body) {
        const ERP = getERP();
        const d = computePnL();
        const expRows = Object.entries(d.expByCat).sort((a, b) => b[1] - a[1]);

        body.innerHTML = `
            <div class="skm-erp-row-bar">
                <div style="display:flex; gap:5px; flex-wrap:wrap;">
                    ${[['today','ថ្ងៃនេះ'],['month','ខែនេះ'],['last_month','ខែមុន'],['all','ទាំងអស់']].map(([k,l]) => `<button type="button" class="btn ${pnlRange === k ? 'btn-primary' : 'btn-outline'}" style="padding:5px 11px; font-size:12px;" onclick="window._erpSetPnlRange('${k}')">${l}</button>`).join('')}
                </div>
                <div style="display:flex; gap:6px;">
                    <button type="button" class="btn btn-outline" style="padding:5px 11px; font-size:12px; border-color:#0284c7; color:#38bdf8;" onclick="window._erpSendPnlTelegram()">📲 ផ្ញើ Telegram</button>
                    <button type="button" class="btn btn-outline" style="padding:5px 11px; font-size:12px;" onclick="window._erpPrintPnl()">🖨️ បោះពុម្ព P&amp;L</button>
                </div>
            </div>
            <div class="skm-erp-kpis">
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">💵 ចំណូលសុទ្ធ (${d.invCount} វិក្កយបត្រ)</div><div class="skm-erp-kpi-val" style="color:#38bdf8;">${ERP.fUsd(d.netRevenue)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">📈 ចំណេញដុល (Gross ${d.grossMarginPct.toFixed(1)}%)</div><div class="skm-erp-kpi-val" style="color:#10b981;">${ERP.fUsd(d.grossProfit)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🏆 ប្រាក់ចំណេញសុទ្ធ (Net ${d.netMarginPct.toFixed(1)}%)</div><div class="skm-erp-kpi-val" style="color:${d.netProfit >= 0 ? '#10b981' : '#ef4444'};">${ERP.fUsd(d.netProfit)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🏦 លំហូរសាច់ប្រាក់ពិត (Cash Flow)</div><div class="skm-erp-kpi-val" style="color:${d.netCashFlow >= 0 ? '#f59e0b' : '#ef4444'};">${ERP.fUsd(d.netCashFlow)}</div></div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); gap:10px;">
                <div class="skm-erp-card">
                    <div style="font-weight:900; color:#f59e0b; margin-bottom:8px;">📑 តារាងចំណេញ-ខាត (Income Statement — ${d.bounds.label})</div>
                    <table class="skm-erp-tbl">
                        <tr><td>ចំណូលលក់ដុល (Gross Sales)</td><td style="text-align:right;">${ERP.fUsd(d.grossSales)}</td></tr>
                        <tr><td>(-) បញ្ចុះតម្លៃ (Discounts)</td><td style="text-align:right; color:#ef4444;">-${ERP.fUsd(d.totalDiscount)}</td></tr>
                        <tr><td><strong>ចំណូលសុទ្ធ (Net Revenue)</strong></td><td style="text-align:right;"><strong>${ERP.fUsd(d.netRevenue)}</strong></td></tr>
                        <tr><td>(-) ថ្លៃដើមទំនិញ (COGS)</td><td style="text-align:right; color:#f59e0b;">-${ERP.fUsd(d.cogs)}</td></tr>
                        <tr><td><strong>ប្រាក់ចំណេញដុល (Gross Profit)</strong></td><td style="text-align:right; color:#10b981;"><strong>${ERP.fUsd(d.grossProfit)} (${d.grossMarginPct.toFixed(1)}%)</strong></td></tr>
                        <tr><td>(-) ចំណាយប្រតិបត្តិការ (OPEX)</td><td style="text-align:right; color:#ef4444;">-${ERP.fUsd(d.totalExpenses)}</td></tr>
                        <tr><td><strong style="font-size:14px;">🏆 ប្រាក់ចំណេញសុទ្ធ (Net Profit)</strong></td><td style="text-align:right; font-size:14px; color:${d.netProfit >= 0 ? '#10b981' : '#ef4444'};"><strong>${ERP.fUsd(d.netProfit)}</strong></td></tr>
                    </table>
                </div>
                <div class="skm-erp-card" style="display:flex; flex-direction:column; gap:10px;">
                    <div>
                        <div style="font-weight:900; color:#38bdf8; margin-bottom:6px;">📉 ចំណាយតាមប្រភេទ &amp; សាច់ប្រាក់</div>
                        <div style="font-size:12px; margin-bottom:6px;">ប្រមូលលុយពិត៖ <b style="color:#10b981;">${ERP.fUsd(d.cashCollected)}</b> • នៅជំពាក់៖ <b style="color:#f59e0b;">${ERP.fUsd(d.pendingAr)}</b></div>
                        ${expRows.length === 0 ? `<div style="font-size:12px; color:var(--text-muted);">គ្មានចំណាយក្នុងរយៈពេលនេះទេ</div>` : expRows.map(([c, a]) => `<div style="display:flex; justify-content:space-between; font-size:12px; padding:3px 0; border-bottom:1px dashed var(--border);"><span>${ERP.esc(c)}</span><b style="color:#ef4444;">-${ERP.fUsd(a)}</b></div>`).join('')}
                    </div>
                    <div style="padding:10px; border-radius:10px; border:1px dashed #10b981; background:rgba(16,185,129,0.06);">
                        <div style="font-size:12px; font-weight:900; color:#10b981; margin-bottom:6px;">🧪 សាកល្បងកែតម្លៃ (Oracle What-If Margin Simulator)</div>
                        <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center; font-size:11.5px; margin-bottom:6px;">
                            <label>តម្លៃលក់ <b id="erpWiPLbl">${whatIfPricePct >= 0 ? '+' : ''}${whatIfPricePct}%</b>
                                <input type="range" min="-20" max="30" step="1" value="${whatIfPricePct}" oninput="document.getElementById('erpWiPLbl').textContent=(this.value>=0?'+':'')+this.value+'%'; window._erpUpdateWhatIf(this.value,null);">
                            </label>
                            <label>ថ្លៃដើម <b id="erpWiCLbl">${whatIfCostPct >= 0 ? '+' : ''}${whatIfCostPct}%</b>
                                <input type="range" min="-20" max="20" step="1" value="${whatIfCostPct}" oninput="document.getElementById('erpWiCLbl').textContent=(this.value>=0?'+':'')+this.value+'%'; window._erpUpdateWhatIf(null,this.value);">
                            </label>
                        </div>
                        <div id="erpWhatIfOutput"></div>
                    </div>
                </div>
            </div>`;
        window._erpUpdateWhatIf(whatIfPricePct, whatIfCostPct);
    }

    // =========================================================================
    // 2. XILNEX-STYLE MULTI-BRANCH HQ CENTER (Compare + Push Prices + Promo Sync)
    // =========================================================================
    let hqSummaryRows = [];
    let hqLoading = false;

    function getHqBranches() {
        const ERP = getERP();
        const raw = (ERP.getCfg().hqBranchesList || window.sysSettings?.masterBranchesList || ERP.getBranch());
        return [...new Set(String(raw).split(',').map(s => s.trim()).filter(Boolean))];
    }

    window._erpLoadHqCompare = async function () {
        const ERP = getERP();
        if (!window.supabaseClient || !navigator.onLine) return ERP.toast('⚠️ ត្រូវការអ៊ីនធឺណិតដើម្បីទាញទិន្នន័យឆ្លងសាខា!', true);
        const inpVal = document.getElementById('erpHqBranchesInp')?.value;
        const branches = (inpVal ? inpVal.split(',').map(s => s.trim()).filter(Boolean) : getHqBranches());
        if (!branches.length) return ERP.toast('⚠️ សូមបញ្ចូលកូដសាខា (ឧ. SAMPOVPICH, BRANCH_2)!', true);

        hqLoading = true;
        ERP.renderHub();

        const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
        const todayMs = startOfToday.getTime();
        const out = [];

        for (const br of branches) {
            try {
                const [{ data: prods }, { data: ords }] = await Promise.all([
                    window.supabaseClient.from('pos_products').select('id, qty, cost').eq('branch_id', br),
                    window.supabaseClient.from('pos_orders').select('total_amount, paid_amount, status, timestamp').eq('branch_id', br).order('timestamp', { ascending: false }).limit(400)
                ]);
                let todaySales = 0, totalRev = 0, unpaid = 0;
                (ords || []).forEach(o => {
                    const tot = parseFloat(o.total_amount) || 0;
                    const paid = String(o.status).toLowerCase() === 'paid' ? tot : (parseFloat(o.paid_amount) || 0);
                    totalRev += paid;
                    if (String(o.status).toLowerCase() !== 'paid') unpaid += Math.max(0, tot - paid);
                    if ((parseInt(o.timestamp) || 0) >= todayMs) todaySales += paid;
                });
                const lowStock = (prods || []).filter(p => (parseFloat(p.qty) || 0) <= 5).length;
                out.push({ branch: br, items: (prods || []).length, lowStock, todaySales, totalRev, unpaid, ok: true });
            } catch (err) {
                out.push({ branch: br, items: 0, lowStock: 0, todaySales: 0, totalRev: 0, unpaid: 0, ok: false });
            }
        }
        hqSummaryRows = out;
        hqLoading = false;
        ERP.renderHub();
        ERP.toast(`✅ ទាញទិន្នន័យប្រៀបធៀប ${out.length} សាខាជោគជ័យ!`);
    };

    window._erpHqPushItemPrice = async function () {
        const ERP = getERP();
        if (!ERP.isAdmin()) return ERP.toast('⛔ មានតែ Admin ប៉ុណ្ណោះអាចបាញ់តម្លៃឆ្លងសាខាបាន!', true);
        if (!window.supabaseClient || !navigator.onLine) return ERP.toast('⚠️ ត្រូវការអ៊ីនធឺណិត!', true);

        const prodId = document.getElementById('erpHqProdSel')?.value;
        const p = (window.inventory || []).find(x => x && String(x.id) === String(prodId));
        if (!p) return ERP.toast('⚠️ សូមជ្រើសរើសមុខទំនិញត្រូវបាញ់តម្លៃ!', true);

        const curBr = ERP.getBranch();
        const targets = (document.getElementById('erpHqBranchesInp')?.value || getHqBranches().join(','))
            .split(',').map(s => s.trim()).filter(b => b && b !== curBr);
        if (!targets.length) return ERP.toast('⚠️ សូមបញ្ចូលកូដសាខាគោលដៅផ្សេងពីសាខាបច្ចុប្បន្ន!', true);

        let updatedBranches = 0;
        const nowIso = new Date().toISOString();
        for (const br of targets) {
            try {
                const { data: match } = await window.supabaseClient
                    .from('pos_products')
                    .select('id')
                    .eq('branch_id', br)
                    .or(`custom_id.eq.${p.customId || p.id},name.eq.${p.name}`)
                    .limit(5);
                if (match && match.length > 0) {
                    const ids = match.map(m => m.id);
                    await window.supabaseClient.from('pos_products').update({
                        price: parseFloat(p.price) || 0,
                        riel: parseFloat(p.riel) || 0,
                        cost: parseFloat(p.cost) || 0,
                        updated_at: nowIso
                    }).in('id', ids).eq('branch_id', br);
                    await window.supabaseClient.from('branch_store').update({ updated_at: nowIso }).eq('branch_id', br);
                    updatedBranches++;
                }
            } catch (e) { console.warn('HQ push error:', br, e); }
        }
        ERP.toast(`🌐 បានបាញ់តម្លៃ "${p.name}" (${ERP.fUsd(p.price)}) ទៅ ${updatedBranches}/${targets.length} សាខាជោគជ័យ!`);
    };

    function renderHqTab(body) {
        const ERP = getERP();
        const brStr = getHqBranches().join(', ');
        const prods = (window.inventory || []).filter(p => p && p.name);

        body.innerHTML = `
            <div class="skm-erp-card">
                <div style="font-weight:900; color:#a78bfa; margin-bottom:8px;">🌐 មជ្ឈមណ្ឌល Xilnex HQ — ប្រៀបធៀបសាខា &amp; បាញ់តម្លៃឆ្លងសាខា</div>
                <div class="skm-erp-row-bar" style="margin-bottom:10px;">
                    <input type="text" id="erpHqBranchesInp" class="skm-erp-inp" style="flex:1; min-width:220px;" value="${ERP.esc(brStr)}" placeholder="កូដសាខាខណ្ឌដោយក្បៀស (ឧ. SAMPOVPICH, BRANCH_2, BRANCH_3)">
                    <button type="button" class="btn btn-primary" style="padding:6px 14px; font-size:12px;" onclick="window._erpLoadHqCompare()">${hqLoading ? '⏳ កំពុងទាញ...' : '🔄 ប្រៀបធៀបគ្រប់សាខា'}</button>
                </div>
                <div class="skm-erp-row-bar" style="padding-top:8px; border-top:1px dashed var(--border);">
                    <select id="erpHqProdSel" class="skm-erp-inp" style="flex:1; min-width:220px;">
                        <option value="">-- ជ្រើសទំនិញពីសាខានេះ ដើម្បីបាញ់តម្លៃទៅគ្រប់សាខា --</option>
                        ${prods.slice(0, 600).map(p => `<option value="${ERP.esc(p.id)}">${ERP.esc(p.name)} — លក់ ${ERP.fUsd(p.price)} / ដើម ${ERP.fUsd(p.cost)}</option>`).join('')}
                    </select>
                    <button type="button" class="btn btn-warning" style="padding:6px 14px; font-size:12px;" onclick="window._erpHqPushItemPrice()">🚀 បាញ់តម្លៃទៅសាខាផ្សេង</button>
                </div>
            </div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>សាខា (Branch)</th><th>ចំណូលថ្ងៃនេះ</th><th>ចំណូលសរុប (400 ចុងក្រោយ)</th><th>ប្រាក់ជំពាក់</th><th>មុខទំនិញ</th><th>ជិតអស់ស្តុក (≤5)</th></tr></thead>
                    <tbody>
                        ${hqSummaryRows.length === 0 ? `<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--text-muted);">ចុច <b>«🔄 ប្រៀបធៀបគ្រប់សាខា»</b> ខាងលើ ដើម្បីមើលទិន្នន័យផ្ទាល់ពី Cloud</td></tr>` : hqSummaryRows.map(r => `
                            <tr>
                                <td><strong>🏢 ${ERP.esc(r.branch)}</strong> ${r.branch === ERP.getBranch() ? '<span class="skm-erp-pill green">បច្ចុប្បន្ន</span>' : ''}</td>
                                <td><strong style="color:#10b981;">${ERP.fUsd(r.todaySales)}</strong></td>
                                <td><strong style="color:#38bdf8;">${ERP.fUsd(r.totalRev)}</strong></td>
                                <td><b style="color:${r.unpaid > 0 ? '#f59e0b' : '#10b981'};">${ERP.fUsd(r.unpaid)}</b></td>
                                <td>${r.items} មុខ</td>
                                <td><span class="skm-erp-pill ${r.lowStock > 0 ? 'red' : 'green'}">${r.lowStock} មុខ</span></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>`;
    }

    function register() {
        const ERP = getERP();
        if (!ERP) return setTimeout(register, 150);

        ERP.registerTab({
            id: 'auto_pnl', flag: 'autoPnL', order: 70,
            icon: '📊', label: 'ចំណេញ-ខាត P&L',
            render: renderPnlTab
        });
        ERP.registerTab({
            id: 'hq_central', flag: 'hqCentral', order: 80,
            icon: '🌐', label: 'HQ ឆ្លងសាខា',
            render: renderHqTab
        });
        ERP.syncEntryButtons();
    }

    register();
})();
