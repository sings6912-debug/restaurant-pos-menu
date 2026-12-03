/**
 * ============================================================================
 * SKM INTEGRATE POS — ENTERPRISE PACK D: AP AGING, XILNEX LOYALTY/HQ & AI RADAR (v12.33)
 * File: erp_hq_loyalty_ap.js (Lazy Loaded ONLY when Pack D flags in Tab 10 are ON)
 *   1) AP Aging & Supplier Bills (0-30 / 31-60 / >60 ថ្ងៃ + Partial/Full Pay + Auto Expense)
 *   2) Xilnex Cross-Branch Member Loyalty (Phone Lookup, Tier Badge, Auto-Earn & Redeem)
 *   3) Xilnex HQ Safe Promo Push & Inter-Branch Stock Transfer (Admin-Only Explicit Target)
 *   4) SKM AI Profit Leak & Shop Health Radar (0-100 Score, Staff Anomaly, Peak Hours, Telegram)
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_ERP_PACK_D_READY__) return;
    window.__SKM_ERP_PACK_D_READY__ = true;

    const getERP = () => window.SKM_ERP;

    function getHqBranchesList() {
        const ERP = getERP();
        const raw = (ERP.getCfg().hqBranchesList || window.sysSettings?.masterBranchesList || ERP.getBranch());
        return [...new Set(String(raw).split(',').map(s => s.trim()).filter(Boolean))];
    }

    // =========================================================================
    // 1. SUPPLIER BILLS & AP AGING (SAP / ORACLE ACCOUNTS PAYABLE)
    // =========================================================================
    function getApBills() {
        const ERP = getERP();
        const arr = ERP ? ERP.lsGet('ap_bills', []) : [];
        return Array.isArray(arr) ? arr : [];
    }
    function saveApBills(arr) {
        const ERP = getERP();
        if (ERP) ERP.lsSet('ap_bills', (arr || []).slice(0, 300));
    }

    function computeApAging() {
        const now = Date.now();
        const bills = getApBills();
        const buckets = { notDue: 0, d0_30: 0, d31_60: 0, d60p: 0, total: 0 };
        let overdueCnt = 0;

        const enriched = bills.map(b => {
            const total = Math.max(0, parseFloat(b.amount) || 0);
            const paid = Math.max(0, parseFloat(b.paid) || 0);
            const rem = Math.max(0, total - paid);
            const dueMs = b.dueDate ? Date.parse(b.dueDate + 'T23:59:59') : (b.ts || now);
            const overdueDays = rem > 0.009 ? Math.floor((now - dueMs) / 86400000) : 0;

            if (rem > 0.009) {
                buckets.total += rem;
                if (overdueDays <= 0) buckets.notDue += rem;
                else if (overdueDays <= 30) { buckets.d0_30 += rem; overdueCnt++; }
                else if (overdueDays <= 60) { buckets.d31_60 += rem; overdueCnt++; }
                else { buckets.d60p += rem; overdueCnt++; }
            }
            return { ...b, total, paid, rem, overdueDays };
        }).sort((a, b) => (b.rem > 0.009) - (a.rem > 0.009) || b.overdueDays - a.overdueDays || (b.ts || 0) - (a.ts || 0));

        return { buckets, enriched, overdueCnt };
    }

    window._erpAddApBill = function () {
        const ERP = getERP();
        const supplier = (document.getElementById('erpApSupplier')?.value || '').trim();
        const refNo = (document.getElementById('erpApRef')?.value || ('BILL-' + Date.now().toString().slice(-6))).trim();
        const amount = parseFloat(document.getElementById('erpApAmount')?.value) || 0;
        const dueDate = (document.getElementById('erpApDue')?.value || '').trim();
        const note = (document.getElementById('erpApNote')?.value || '').trim();
        if (!supplier || amount <= 0) return ERP.toast('⚠️ សូមបញ្ចូលឈ្មោះអ្នកផ្គត់ផ្ទាត់ និងទឹកប្រាក់ជំពាក់!', true);

        const bills = getApBills();
        bills.unshift({
            id: 'AP-' + Date.now(),
            ts: Date.now(),
            supplier, refNo, amount, paid: 0,
            dueDate: dueDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
            note
        });
        saveApBills(bills);
        ERP.toast(`✅ បានកត់ត្រាវិក្កយបត្រជំពាក់ "${supplier}" (${ERP.fUsd(amount)})!`);
        ERP.renderHub();
        ERP.syncEntryButtons();
    };

    window._erpPayApBill = async function (billId) {
        const ERP = getERP();
        const bills = getApBills();
        const b = bills.find(x => x && x.id === billId);
        if (!b) return;
        const rem = Math.max(0, (parseFloat(b.amount) || 0) - (parseFloat(b.paid) || 0));
        if (rem <= 0.009) return ERP.toast('✅ វិក្កយបត្រនេះបានសងដាច់រួចហើយ!');

        const inp = window.prompt(`💸 សងប្រាក់ជូន "${b.supplier}" (នៅខ្វះ ${ERP.fUsd(rem)})\nបញ្ចូលចំនួនទឹកប្រាក់សង ($)៖`, rem.toFixed(2));
        if (inp === null) return;
        const payAmt = Math.min(rem, Math.max(0, parseFloat(inp) || 0));
        if (payAmt <= 0) return ERP.toast('⚠️ ចំនួនទឹកប្រាក់មិនត្រឹមត្រូវទេ!', true);

        b.paid = Number(((parseFloat(b.paid) || 0) + payAmt).toFixed(2));
        b.lastPaidAt = Date.now();
        saveApBills(bills);

        // Optionally record into POS Expenses so Cash Flow & P&L stay accurate
        const autoExp = document.getElementById('erpApAutoExpense')?.checked !== false;
        if (autoExp) {
            const expObj = {
                id: 'EXP-' + Date.now(),
                timestamp: Date.now(),
                date: new Date().toLocaleString('km-KH'),
                category: 'សងបំណុលអ្នកផ្គត់ផ្ទាត់ (AP)',
                amount: payAmt,
                note: `សង ${b.supplier} (${b.refNo})`
            };
            if (!Array.isArray(window.expenses)) window.expenses = [];
            window.expenses.unshift(expObj);
            const br = ERP.getBranch();
            const expKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('expenses_pro') : `ks2_${br}_expenses_pro`;
            if (window.SKM && window.SKM.safeSetItem) window.SKM.safeSetItem(expKey, JSON.stringify(window.expenses));
            else localStorage.setItem(expKey, JSON.stringify(window.expenses));
            if (window.supabaseClient && navigator.onLine) {
                try {
                    await window.supabaseClient.from('pos_expenses').upsert([{
                        id: String(expObj.id), branch_id: br, category: expObj.category,
                        amount: expObj.amount, note: expObj.note, timestamp: expObj.timestamp, date: expObj.date
                    }], { onConflict: 'id' });
                } catch (_) {}
            }
            if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
            if (typeof window.renderExpenses === 'function') window.renderExpenses();
            if (typeof window.renderDashboard === 'function') window.renderDashboard();
        }

        ERP.toast(`✅ បានសង ${ERP.fUsd(payAmt)} ជូន "${b.supplier}" ជោគជ័យ!`);
        ERP.renderHub();
        ERP.syncEntryButtons();
    };

    window._erpDeleteApBill = function (billId) {
        const ERP = getERP();
        if (!ERP.isAdmin()) return ERP.toast('⛔ មានតែ Admin ប៉ុណ្ណោះអាចលុបបាន!', true);
        const bills = getApBills().filter(x => x && x.id !== billId);
        saveApBills(bills);
        ERP.toast('🗑️ បានលុបកំណត់ត្រា AP!');
        ERP.renderHub();
        ERP.syncEntryButtons();
    };

    window._erpExportApCsv = function () {
        const ERP = getERP();
        const { enriched } = computeApAging();
        if (!enriched.length) return ERP.toast('✅ គ្មានវិក្កយបត្រ AP ទេ!');
        ERP.downloadCsv(
            `AP_Supplier_Aging_${ERP.getBranch()}_${new Date().toISOString().slice(0, 10)}.csv`,
            ['អ្នកផ្គត់ផ្ទាត់', 'លេខវិក្កយបត្រ', 'ថ្ងៃផុតកំណត់', 'ទឹកប្រាក់សរុប($)', 'បានសង($)', 'នៅខ្វះ($)', 'ហួសថ្ងៃ(ថ្ងៃ)', 'ចំណាំ'],
            enriched.map(b => [b.supplier, b.refNo, b.dueDate, b.total.toFixed(2), b.paid.toFixed(2), b.rem.toFixed(2), Math.max(0, b.overdueDays), b.note || ''])
        );
    };

    window._erpSendApTelegram = async function () {
        const ERP = getERP();
        const { buckets, enriched } = computeApAging();
        const unpaid = enriched.filter(b => b.rem > 0.009).slice(0, 15);
        if (!unpaid.length) return ERP.toast('✅ គ្មានបំណុលអ្នកផ្គត់ផ្ទាត់ត្រូវសងទេ!');
        const lines = [
            `🧾 <b>តារាងជំពាក់អ្នកផ្គត់ផ្ទាត់ AP Aging (${ERP.esc(window.shopName || ERP.getBranch())})</b>`,
            `💰 សរុបត្រូវសង៖ <b>${ERP.fUsd(buckets.total)}</b> (ហួសកំណត់៖ ${ERP.fUsd(buckets.d0_30 + buckets.d31_60 + buckets.d60p)})`,
            `──────────────`,
            ...unpaid.map((b, i) => `${i + 1}. <b>${ERP.esc(b.supplier)}</b> (${ERP.esc(b.refNo)}) — នៅខ្វះ <b>${ERP.fUsd(b.rem)}</b> • ថ្ងៃសង ${ERP.fDate(b.dueDate)}${b.overdueDays > 0 ? ` (🔴 ហួស ${b.overdueDays} ថ្ងៃ)` : ''}`)
        ];
        const ok = await ERP.sendTelegram(lines.join('\n'));
        if (ok) ERP.toast('📲 ផ្ញើរបាយការណ៍ AP Aging ចូល Telegram ជោគជ័យ!');
    };

    function renderApAgingTab(body) {
        const ERP = getERP();
        const { buckets, enriched, overdueCnt } = computeApAging();
        const defDue = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

        body.innerHTML = `
            <div class="skm-erp-kpis">
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🧾 សរុបជំពាក់អ្នកផ្គត់ផ្ទាត់ (AP)</div><div class="skm-erp-kpi-val" style="color:#f59e0b;">${ERP.fUsd(buckets.total)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🟢 មិនទាន់ដល់ថ្ងៃសង</div><div class="skm-erp-kpi-val" style="color:#10b981;">${ERP.fUsd(buckets.notDue)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🟡 ហួស 1 – 30 ថ្ងៃ</div><div class="skm-erp-kpi-val" style="color:#eab308;">${ERP.fUsd(buckets.d0_30)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🔴 ហួស &gt; 30 ថ្ងៃ (${overdueCnt} បុង)</div><div class="skm-erp-kpi-val" style="color:#ef4444;">${ERP.fUsd(buckets.d31_60 + buckets.d60p)}</div></div>
            </div>
            <div class="skm-erp-card">
                <div style="font-weight:900; color:#f59e0b; margin-bottom:8px;">➕ កត់ត្រាវិក្កយបត្រជំពាក់អ្នកផ្គត់ផ្ទាត់ថ្មី (Supplier Bill / AP)</div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:8px; margin-bottom:8px;">
                    <input type="text" id="erpApSupplier" class="skm-erp-inp" placeholder="ឈ្មោះក្រុមហ៊ុន/អ្នកផ្គត់ផ្ទាត់ *">
                    <input type="text" id="erpApRef" class="skm-erp-inp" placeholder="លេខវិក្កយបត្រ (ឧ. INV-88)">
                    <input type="number" step="0.01" min="0" id="erpApAmount" class="skm-erp-inp" placeholder="ទឹកប្រាក់ត្រូវបង់ ($) *">
                    <input type="date" id="erpApDue" class="skm-erp-inp" value="${defDue}" title="ថ្ងៃកំណត់ត្រូវសង">
                    <input type="text" id="erpApNote" class="skm-erp-inp" placeholder="ចំណាំ...">
                </div>
                <div class="skm-erp-row-bar">
                    <label style="font-size:12px; font-weight:700; display:flex; align-items:center; gap:6px; cursor:pointer;">
                        <input type="checkbox" id="erpApAutoExpense" checked> ពេលចុចសងប្រាក់ ➔ កត់ចូលតារាងចំណាយ POS អូតូ
                    </label>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="btn btn-primary" style="padding:6px 14px; font-size:12px;" onclick="window._erpAddApBill()">💾 បន្ថែមវិក្កយបត្រ AP</button>
                        <button type="button" class="btn btn-outline" style="padding:6px 11px; font-size:12px; border-color:#0284c7; color:#38bdf8;" onclick="window._erpSendApTelegram()">📲 Telegram</button>
                        <button type="button" class="btn btn-outline" style="padding:6px 11px; font-size:12px;" onclick="window._erpExportApCsv()">📥 CSV</button>
                    </div>
                </div>
            </div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>អ្នកផ្គត់ផ្ទាត់ / លេខបុង</th><th>ថ្ងៃកំណត់សង</th><th>សរុប</th><th>បានសង</th><th>នៅខ្វះ</th><th>ស្ថានភាព</th><th>សកម្មភាព</th></tr></thead>
                    <tbody>
                        ${enriched.length === 0 ? `<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--text-muted);">មិនទាន់មានវិក្កយបត្រជំពាក់អ្នកផ្គត់ផ្ទាត់ទេ</td></tr>` : enriched.map(b => `
                            <tr>
                                <td><strong>${ERP.esc(b.supplier)}</strong><div style="font-size:11px; color:var(--text-muted);">${ERP.esc(b.refNo)}${b.note ? ' • ' + ERP.esc(b.note) : ''}</div></td>
                                <td>${ERP.fDate(b.dueDate)}</td>
                                <td>${ERP.fUsd(b.total)}</td>
                                <td style="color:#10b981;">${ERP.fUsd(b.paid)}</td>
                                <td><strong style="color:${b.rem > 0.009 ? '#f59e0b' : '#10b981'};">${ERP.fUsd(b.rem)}</strong></td>
                                <td>${b.rem <= 0.009 ? '<span class="skm-erp-pill green">✅ សងដាច់</span>'
                                    : (b.overdueDays > 0 ? `<span class="skm-erp-pill red">🔴 ហួស ${b.overdueDays} ថ្ងៃ</span>` : '<span class="skm-erp-pill blue">⏳ ក្នុងកំណត់</span>')}</td>
                                <td>
                                    ${b.rem > 0.009 ? `<button type="button" class="btn btn-success" style="padding:4px 8px; font-size:11px;" onclick="window._erpPayApBill('${ERP.escJs(b.id)}')">💸 សងប្រាក់</button>` : ''}
                                    <button type="button" class="btn btn-outline" style="padding:4px 7px; font-size:11px; margin-left:3px; color:#ef4444;" onclick="window._erpDeleteApBill('${ERP.escJs(b.id)}')">🗑️</button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>`;
    }

    // =========================================================================
    // 2. XILNEX CROSS-BRANCH MEMBER LOYALTY & WALLET
    // =========================================================================
    let loyaltyQuery = '';
    let loyaltyResult = null;
    let loyaltyLoading = false;

    function getLoyaltyRates() {
        const cfg = getERP()?.getCfg() || {};
        return {
            ptsPerUsd: Math.max(1, parseInt(cfg.loyaltyPtsPerUsd) || 10),
            usdPer100: Math.max(0.1, parseFloat(cfg.loyaltyUsdPer100) || 1)
        };
    }

    function getTierBadge(pts) {
        if (pts >= 5000) return { label: '💎 VIP Diamond', cls: 'purple' };
        if (pts >= 2000) return { label: '🥇 Gold Member', cls: 'amber' };
        if (pts >= 500) return { label: '🥈 Silver Member', cls: 'blue' };
        return { label: '🥉 Member', cls: 'green' };
    }

    function cleanPhone(p) {
        return String(p || '').replace(/[^0-9]/g, '');
    }

    window._erpSearchCrossLoyalty = async function () {
        const ERP = getERP();
        const q = (document.getElementById('erpLoyPhoneInp')?.value || loyaltyQuery || '').trim();
        loyaltyQuery = q;
        const digits = cleanPhone(q);
        if (!digits && !q) return ERP.toast('⚠️ សូមបញ្ចូលលេខទូរស័ព្ទ ឬឈ្មោះសមាជិក!', true);

        loyaltyLoading = true;
        ERP.renderHub();

        const branches = getHqBranchesList();
        const found = [];

        if (window.supabaseClient && navigator.onLine) {
            try {
                const { data } = await window.supabaseClient
                    .from('pos_customers')
                    .select('id, branch_id, name, phone, points')
                    .in('branch_id', branches);
                (data || []).forEach(c => {
                    const pDigits = cleanPhone(c.phone);
                    const matchPhone = digits.length >= 4 && pDigits && (pDigits.includes(digits) || digits.includes(pDigits));
                    const matchName = q.length >= 2 && String(c.name || '').toLowerCase().includes(q.toLowerCase());
                    if (matchPhone || matchName) {
                        found.push({ id: c.id, branch: c.branch_id, name: c.name, phone: c.phone || '', points: parseInt(c.points) || 0 });
                    }
                });
            } catch (e) { console.warn('Cross-branch loyalty query:', e); }
        } else {
            (window.customers || []).forEach(c => {
                if (!c) return;
                const pDigits = cleanPhone(c.phone);
                if ((digits.length >= 4 && pDigits.includes(digits)) || String(c.name || '').toLowerCase().includes(q.toLowerCase())) {
                    found.push({ id: c.id, branch: ERP.getBranch(), name: c.name, phone: c.phone || '', points: parseInt(c.points) || 0 });
                }
            });
        }

        const totalPoints = found.reduce((s, x) => s + (parseInt(x.points) || 0), 0);
        loyaltyResult = { query: q, records: found, totalPoints };
        loyaltyLoading = false;
        ERP.renderHub();
    };

    window._erpRedeemLoyaltyToCart = async function () {
        const ERP = getERP();
        if (!loyaltyResult || !loyaltyResult.records.length) return;
        const { usdPer100 } = getLoyaltyRates();
        const availPts = loyaltyResult.totalPoints;
        if (availPts < 100) return ERP.toast('⚠️ ត្រូវមានយ៉ាងតិច 100 ពិន្ទុ ដើម្បីប្តូរជាប្រាក់បញ្ចុះតម្លៃ!', true);

        const maxUsd = (Math.floor(availPts / 100) * usdPer100);
        const inp = window.prompt(`🎁 សមាជិកមានសរុប ${availPts.toLocaleString()} ពិន្ទុ (= ${ERP.fUsd(maxUsd)})\nបញ្ចូលចំនួនពិន្ទុចង់ប្តូរ (ឧ. 100, 200...)៖`, String(Math.floor(availPts / 100) * 100));
        if (inp === null) return;
        const ptsToUse = Math.min(availPts, Math.max(0, parseInt(inp) || 0));
        if (ptsToUse < 100) return ERP.toast('⚠️ សូមបញ្ចូលយ៉ាងតិច 100 ពិន្ទុ!', true);

        const discUsd = Number(((ptsToUse / 100) * usdPer100).toFixed(2));

        // Deduct points across matched records starting from current branch first
        let remToDeduct = ptsToUse;
        const curBr = ERP.getBranch();
        const ordered = [...loyaltyResult.records].sort((a, b) => (b.branch === curBr) - (a.branch === curBr));

        for (const rec of ordered) {
            if (remToDeduct <= 0) break;
            const take = Math.min(rec.points, remToDeduct);
            if (take <= 0) continue;
            rec.points -= take;
            remToDeduct -= take;
            if (rec.branch === curBr) {
                const localC = (window.customers || []).find(c => c && String(c.id) === String(rec.id));
                if (localC) localC.points = rec.points;
            }
            if (window.supabaseClient && navigator.onLine) {
                try {
                    await window.supabaseClient.from('pos_customers')
                        .update({ points: rec.points })
                        .eq('id', String(rec.id)).eq('branch_id', rec.branch);
                } catch (_) {}
            }
        }
        loyaltyResult.totalPoints = Math.max(0, loyaltyResult.totalPoints - ptsToUse);
        if (typeof window.getBranchKey === 'function') {
            localStorage.setItem(window.getBranchKey('customers_pro'), JSON.stringify(window.customers || []));
        }

        // Apply directly to POS Cart Discount & Customer Name/Phone
        const discInp = document.getElementById('posDiscount');
        const discType = document.getElementById('posDiscountType');
        const cNameInp = document.getElementById('posCustomerName');
        const cPhoneInp = document.getElementById('posCustomerPhone');
        if (discType) discType.value = '$';
        if (discInp) discInp.value = discUsd.toFixed(2);
        if (cNameInp && ordered[0]?.name && !cNameInp.value) cNameInp.value = ordered[0].name;
        if (cPhoneInp && ordered[0]?.phone && !cPhoneInp.value) cPhoneInp.value = ordered[0].phone;
        if (typeof window.renderCart === 'function') window.renderCart();

        ERP.toast(`🎁 បានប្តូរ ${ptsToUse.toLocaleString()} ពិន្ទុ ➔ បញ្ចុះតម្លៃ -${ERP.fUsd(discUsd)} លើកន្ត្រក POS!`);
        ERP.renderHub();
    };

    function hookLoyaltyAutoEarn() {
        const ERP = getERP();
        if (!ERP || typeof window.checkout !== 'function' || window.checkout.__skmErpLoyHooked) return;
        const origCheckout = window.checkout;
        window.checkout = function (status) {
            const cName = (document.getElementById('posCustomerName')?.value || '').trim();
            const cPhone = (document.getElementById('posCustomerPhone')?.value || '').trim();
            const totalUsd = Number(window.cartFinalUsd) || 0;
            const res = origCheckout.apply(this, arguments);

            if (ERP.isOn('crossLoyalty') && status === 'paid' && totalUsd > 0 && (cleanPhone(cPhone).length >= 6 || cName)) {
                const { ptsPerUsd } = getLoyaltyRates();
                const earned = Math.floor(totalUsd * ptsPerUsd);
                if (earned > 0) {
                    setTimeout(async () => {
                        const br = ERP.getBranch();
                        const digits = cleanPhone(cPhone);
                        const localC = (window.customers || []).find(c =>
                            c && ((digits && cleanPhone(c.phone) === digits) || (cName && String(c.name || '').toLowerCase() === cName.toLowerCase()))
                        );
                        if (localC) {
                            localC.points = (parseInt(localC.points) || 0) + earned;
                            if (typeof window.getBranchKey === 'function') {
                                localStorage.setItem(window.getBranchKey('customers_pro'), JSON.stringify(window.customers));
                            }
                            if (window.supabaseClient && navigator.onLine) {
                                try {
                                    await window.supabaseClient.from('pos_customers')
                                        .update({ points: localC.points })
                                        .eq('id', String(localC.id)).eq('branch_id', br);
                                } catch (_) {}
                            }
                            ERP.toast(`⭐ បូក +${earned} ពិន្ទុសមាជិកជូន "${localC.name}" (សរុប ${localC.points.toLocaleString()} P)`);
                        }
                    }, 350);
                }
            }
            return res;
        };
        window.checkout.__skmErpLoyHooked = true;
    }

    function renderCrossLoyaltyTab(body) {
        const ERP = getERP();
        const { ptsPerUsd, usdPer100 } = getLoyaltyRates();
        const branches = getHqBranchesList();
        const res = loyaltyResult;
        const tier = res ? getTierBadge(res.totalPoints) : null;

        body.innerHTML = `
            <div class="skm-erp-kpis">
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">⭐ អត្រាសន្សំពិន្ទុអូតូ</div><div class="skm-erp-kpi-val" style="color:#f59e0b;">$1 = ${ptsPerUsd} ពិន្ទុ</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🎁 អត្រាប្តូរជាលុយ</div><div class="skm-erp-kpi-val" style="color:#10b981;">100 ពិន្ទុ = ${ERP.fUsd(usdPer100)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🏢 សាខាភ្ជាប់សមាជិក</div><div class="skm-erp-kpi-val" style="color:#38bdf8;">${branches.length} សាខា</div></div>
            </div>
            <div class="skm-erp-card">
                <div style="font-weight:900; color:#38bdf8; margin-bottom:8px;">💳 ស្វែងរក &amp; ប្តូរពិន្ទុសមាជិកឆ្លងសាខា (Xilnex Cross-Branch Wallet)</div>
                <div class="skm-erp-row-bar">
                    <input type="text" id="erpLoyPhoneInp" class="skm-erp-inp" style="flex:1; min-width:210px;" value="${ERP.esc(loyaltyQuery)}" placeholder="វាយលេខទូរស័ព្ទ (ឧ. 012...) ឬឈ្មោះសមាជិក..." onkeydown="if(event.key==='Enter') window._erpSearchCrossLoyalty()">
                    <button type="button" class="btn btn-primary" style="padding:6px 15px; font-size:12px;" onclick="window._erpSearchCrossLoyalty()">${loyaltyLoading ? '⏳ កំពុងស្វែងរក...' : '🔍 ឆែកពិន្ទុគ្រប់សាខា'}</button>
                </div>
            </div>
            ${!res ? `<div class="skm-erp-card" style="text-align:center; padding:24px; color:var(--text-muted);">
                វាយលេខទូរស័ព្ទអតិថិជនខាងលើ ដើម្បីមើលពិន្ទុសន្សំរួមពីគ្រប់សាខា និងចុច <b>«🎁 ប្តូរពិន្ទុបញ្ចុះតម្លៃលើកន្ត្រក POS»</b>។<br>
                <small>💡 ពេលលក់ទូទាត់រួចលើ POS ដែលមានឈ្មោះ/លេខទូរស័ព្ទភ្ញៀវ ប្រព័ន្ធនឹងបូក +${ptsPerUsd} ពិន្ទុ/$1 ដោយស្វ័យប្រវត្តិ!</small>
            </div>` : `
            <div class="skm-erp-card" style="border-left:4px solid #f59e0b;">
                <div class="skm-erp-row-bar">
                    <div>
                        <span class="skm-erp-pill ${tier.cls}">${tier.label}</span>
                        <strong style="font-size:15px; margin-left:6px;">ពិន្ទុសរុបគ្រប់សាខា៖ <span style="color:#f59e0b;">${res.totalPoints.toLocaleString()} P</span></strong>
                        <span style="font-size:12px; color:#10b981; margin-left:8px;">(តម្លៃប្តូរ ≈ ${ERP.fUsd((res.totalPoints / 100) * usdPer100)})</span>
                    </div>
                    <button type="button" class="btn btn-success" style="padding:6px 14px; font-size:12px;" onclick="window._erpRedeemLoyaltyToCart()">🎁 ប្តូរពិន្ទុដាក់បញ្ចុះតម្លៃ POS</button>
                </div>
            </div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>សាខា</th><th>ឈ្មោះសមាជិក</th><th>លេខទូរស័ព្ទ</th><th>ពិន្ទុក្នុងសាខា</th></tr></thead>
                    <tbody>
                        ${res.records.length === 0 ? `<tr><td colspan="4" style="text-align:center; padding:18px; color:var(--text-muted);">រកមិនឃើញសមាជិកឈ្មោះ/លេខ "${ERP.esc(res.query)}" ទេ</td></tr>` : res.records.map(r => `
                            <tr>
                                <td><strong>🏢 ${ERP.esc(r.branch)}</strong></td>
                                <td>${ERP.esc(r.name)}</td>
                                <td>${ERP.esc(r.phone || '-')}</td>
                                <td><strong style="color:#f59e0b;">${r.points.toLocaleString()} P</strong></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>`}`;
    }

    // =========================================================================
    // 3. XILNEX HQ SAFE PROMO PUSH & INTER-BRANCH STOCK TRANSFER (ADMIN ONLY)
    // =========================================================================
    function getTransferLogs() {
        const ERP = getERP();
        const arr = ERP ? ERP.lsGet('hq_transfers', []) : [];
        return Array.isArray(arr) ? arr : [];
    }
    function saveTransferLogs(arr) {
        const ERP = getERP();
        if (ERP) ERP.lsSet('hq_transfers', (arr || []).slice(0, 80));
    }

    window._erpHqPushPromoSafe = async function () {
        const ERP = getERP();
        if (!ERP.isAdmin()) return ERP.toast('⛔ មានតែ Admin ប៉ុណ្ណោះអាចបាញ់ប្រូម៉ូសិនឆ្លងសាខាបាន!', true);
        if (!window.supabaseClient || !navigator.onLine) return ERP.toast('⚠️ ត្រូវការអ៊ីនធឺណិត!', true);

        const targets = Array.from(document.querySelectorAll('.erp-hq-target-chk:checked')).map(el => el.value).filter(Boolean);
        if (!targets.length) return ERP.toast('⚠️ សូមគូសធីកជ្រើសសាខាគោលដៅយ៉ាងតិច ១!', true);

        const code = (document.getElementById('erpHqPromoCode')?.value || '').trim().toUpperCase();
        const type = document.getElementById('erpHqPromoType')?.value || 'percent';
        const val = parseFloat(document.getElementById('erpHqPromoVal')?.value) || 0;
        const ticker = (document.getElementById('erpHqPromoTicker')?.value || '').trim();

        if (!code && !ticker) return ERP.toast('⚠️ សូមបញ្ចូលកូដប្រូម៉ូសិន ឬអក្សររត់យ៉ាងតិច ១!', true);

        let okCnt = 0;
        const nowIso = new Date().toISOString();
        for (const br of targets) {
            try {
                const { data } = await window.supabaseClient
                    .from('branch_store')
                    .select('sys_settings')
                    .eq('branch_id', br)
                    .maybeSingle();
                const sys = (data && data.sys_settings && typeof data.sys_settings === 'object') ? { ...data.sys_settings } : {};
                if (code) {
                    const list = Array.isArray(sys.promoCodes) ? [...sys.promoCodes] : [];
                    const idx = list.findIndex(x => x && String(x.code).toUpperCase() === code);
                    const promoObj = { code, type, value: type === 'freeship' ? 0 : val, limit: 0, usedCount: 0, oneTimePerUser: false };
                    if (idx >= 0) list[idx] = { ...list[idx], ...promoObj };
                    else list.push(promoObj);
                    sys.promoCodes = list;
                }
                if (ticker) {
                    sys.tickerText = ticker;
                    sys.tickerNews = ticker;
                    sys.toggleTicker = true;
                }
                await window.supabaseClient.from('branch_store')
                    .update({ sys_settings: sys, updated_at: nowIso })
                    .eq('branch_id', br);
                okCnt++;
            } catch (e) { console.warn('Promo push error:', br, e); }
        }
        ERP.toast(`📢 បានបាញ់ប្រូម៉ូសិនទៅ ${okCnt}/${targets.length} សាខាដោយសុវត្ថិភាព (មិនប៉ះការកំណត់ផ្សេងទេ)!`);
    };

    window._erpHqTransferStock = async function () {
        const ERP = getERP();
        if (!ERP.isAdmin()) return ERP.toast('⛔ មានតែ Admin ប៉ុណ្ណោះអាចផ្ទេរស្តុកឆ្លងសាខាបាន!', true);
        if (!window.supabaseClient || !navigator.onLine) return ERP.toast('⚠️ ត្រូវការអ៊ីនធឺណិត!', true);

        const prodId = document.getElementById('erpTrProdSel')?.value;
        const destBr = document.getElementById('erpTrDestBr')?.value;
        const qty = Math.max(0, parseInt(document.getElementById('erpTrQty')?.value) || 0);
        const curBr = ERP.getBranch();

        const p = (window.inventory || []).find(x => x && String(x.id) === String(prodId));
        if (!p) return ERP.toast('⚠️ សូមជ្រើសរើសមុខទំនិញ!', true);
        if (!destBr || destBr === curBr) return ERP.toast('⚠️ សូមជ្រើសសាខាគោលដៅផ្សេងពីសាខាបច្ចុប្បន្ន!', true);
        if (qty <= 0) return ERP.toast('⚠️ ចំនួនផ្ទេរត្រូវធំជាង 0!', true);
        if ((parseFloat(p.qty) || 0) < qty) return ERP.toast(`⚠️ ស្តុកក្នុងសាខានេះមានតែ ${p.qty || 0} មិនគ្រប់ផ្ទេរ ${qty} ទេ!`, true);

        const nowIso = new Date().toISOString();
        try {
            // 1. Deduct from source branch
            p.qty = Math.max(0, (parseFloat(p.qty) || 0) - qty);
            await window.supabaseClient.from('pos_products')
                .update({ qty: p.qty, updated_at: nowIso })
                .eq('id', String(p.id)).eq('branch_id', curBr);

            // 2. Add to destination branch (match by custom_id or name, or create new row)
            const { data: matches } = await window.supabaseClient
                .from('pos_products')
                .select('id, qty')
                .eq('branch_id', destBr)
                .or(`custom_id.eq.${p.customId || p.id},name.eq.${p.name}`)
                .limit(1);

            if (matches && matches.length > 0) {
                const targetRow = matches[0];
                await window.supabaseClient.from('pos_products')
                    .update({ qty: (parseFloat(targetRow.qty) || 0) + qty, updated_at: nowIso })
                    .eq('id', String(targetRow.id)).eq('branch_id', destBr);
            } else {
                await window.supabaseClient.from('pos_products').insert([{
                    id: 'TR_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                    branch_id: destBr,
                    custom_id: p.customId || p.id,
                    name: p.name, category: p.category || '',
                    cost: parseFloat(p.cost) || 0, price: parseFloat(p.price) || 0, riel: parseFloat(p.riel) || 0,
                    qty: qty, unit: p.unit || '', expiry: p.expiry || '', image: p.image || '',
                    description: p.description || p.desc || '', updated_at: nowIso
                }]);
            }

            await window.supabaseClient.from('branch_store').update({ updated_at: nowIso }).in('branch_id', [curBr, destBr]);
            const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${curBr}_inv_pro`;
            if (window.SKM && window.SKM.safeSetItem) window.SKM.safeSetItem(invKey, JSON.stringify(window.inventory));
            else localStorage.setItem(invKey, JSON.stringify(window.inventory));
            if (typeof window.logAction === 'function') window.logAction('update', p.name, -qty, `ផ្ទេរស្តុកទៅសាខា ${destBr}`, window.activeUser);
            if (typeof window.renderInventory === 'function') window.renderInventory();
            if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();

            const logs = getTransferLogs();
            logs.unshift({ id: 'TR-' + Date.now(), ts: Date.now(), from: curBr, to: destBr, name: p.name, qty });
            saveTransferLogs(logs);

            ERP.sendTelegram(`🚚 <b>ផ្ទេរស្តុកឆ្លងសាខា (Xilnex HQ Transfer)</b>\n🏢 <b>${ERP.esc(curBr)}</b> ➔ <b>${ERP.esc(destBr)}</b>\n📦 ${ERP.esc(p.name)} × <b>${qty}</b>`).catch(() => {});
            ERP.toast(`🚚 បានផ្ទេរ "${p.name}" × ${qty} ទៅសាខា ${destBr} ជោគជ័យ!`);
            ERP.renderHub();
        } catch (err) {
            ERP.toast('❌ ផ្ទេរស្តុកបរាជ័យ៖ ' + (err?.message || 'Error'), true);
        }
    };

    function renderHqPromoTransferTab(body) {
        const ERP = getERP();
        const curBr = ERP.getBranch();
        const otherBranches = getHqBranchesList().filter(b => b !== curBr);
        const prods = (window.inventory || []).filter(p => p && p.name && (parseFloat(p.qty) || 0) > 0);
        const logs = getTransferLogs();

        body.innerHTML = `
            <div class="skm-erp-card">
                <div style="font-weight:900; color:#f59e0b; margin-bottom:8px;">📢 ១. បាញ់កូដប្រូម៉ូសិន &amp; អក្សររត់ទៅសាខាដែលអ្នកគូសធីក (Safe HQ Push — មិនប៉ះការកំណត់ផ្សេង)</div>
                <div style="margin-bottom:8px; font-size:12px;">
                    <b>ជ្រើសសាខាគោលដៅ (Default មិនធីកអូតូ ដើម្បីការពារការច្រឡំ)៖</b>
                    <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:5px;">
                        ${otherBranches.length === 0 ? `<span style="color:var(--text-muted);">សូមបញ្ចូលកូដសាខាផ្សេងក្នុង Admin Settings ➔ Tab 10 ➔ បញ្ជីកូដសាខា HQ</span>` : otherBranches.map(b => `
                            <label style="display:inline-flex; align-items:center; gap:5px; padding:4px 10px; border-radius:999px; border:1px solid var(--border); cursor:pointer; font-weight:800;">
                                <input type="checkbox" class="erp-hq-target-chk" value="${ERP.esc(b)}"> 🏢 ${ERP.esc(b)}
                            </label>
                        `).join('')}
                    </div>
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:8px; margin-bottom:8px;">
                    <input type="text" id="erpHqPromoCode" class="skm-erp-inp" placeholder="កូដប្រូម៉ូសិន (ឧ. VIP10)">
                    <select id="erpHqPromoType" class="skm-erp-inp"><option value="percent">បញ្ចុះ %</option><option value="fixed">បញ្ចុះ $</option><option value="freeship">Free Ship</option></select>
                    <input type="number" step="0.1" id="erpHqPromoVal" class="skm-erp-inp" placeholder="តម្លៃ (ឧ. 10)">
                    <input type="text" id="erpHqPromoTicker" class="skm-erp-inp" style="grid-column:span 2;" placeholder="អក្សររត់ប្រកាសប្រូម៉ូសិនលើ Menu (ទទេ = មិនប្តូរ)...">
                </div>
                <button type="button" class="btn btn-warning" style="padding:6px 15px; font-size:12px;" onclick="window._erpHqPushPromoSafe()">📢 បាញ់ប្រូម៉ូសិនទៅសាខាដែលបានធីក</button>
            </div>

            <div class="skm-erp-card">
                <div style="font-weight:900; color:#10b981; margin-bottom:8px;">🚚 ២. ផ្ទេរស្តុកឆ្លងសាខាភ្លាមៗ (Inter-Branch Stock Transfer — ពី ${ERP.esc(curBr)})</div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:8px; margin-bottom:8px;">
                    <select id="erpTrProdSel" class="skm-erp-inp" style="grid-column:span 2;">
                        <option value="">-- ជ្រើសទំនិញត្រូវផ្ទេរ --</option>
                        ${prods.slice(0, 600).map(p => `<option value="${ERP.esc(p.id)}">${ERP.esc(p.name)} (ស្តុក: ${p.qty})</option>`).join('')}
                    </select>
                    <select id="erpTrDestBr" class="skm-erp-inp">
                        <option value="">-- ទៅសាខាគោលដៅ --</option>
                        ${otherBranches.map(b => `<option value="${ERP.esc(b)}">🏢 ${ERP.esc(b)}</option>`).join('')}
                    </select>
                    <input type="number" min="1" id="erpTrQty" class="skm-erp-inp" placeholder="ចំនួនត្រូវផ្ទេរ">
                </div>
                <button type="button" class="btn btn-success" style="padding:6px 15px; font-size:12px;" onclick="window._erpHqTransferStock()">🚚 បញ្ជាក់ផ្ទេរស្តុក &amp; Sync Cloud</button>
            </div>

            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>ថ្ងៃទី</th><th>ពីសាខា ➔ ទៅសាខា</th><th>ទំនិញ</th><th>ចំនួនផ្ទេរ</th></tr></thead>
                    <tbody>
                        ${logs.length === 0 ? `<tr><td colspan="4" style="text-align:center; padding:18px; color:var(--text-muted);">មិនទាន់មានប្រវត្តិផ្ទេរស្តុកឆ្លងសាខាទេ</td></tr>` : logs.map(l => `
                            <tr><td style="font-size:11px;">${ERP.fDate(l.ts)}</td><td><b>${ERP.esc(l.from)}</b> ➔ <b style="color:#10b981;">${ERP.esc(l.to)}</b></td><td>${ERP.esc(l.name)}</td><td><strong>${l.qty}</strong></td></tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>`;
    }

    // =========================================================================
    // 4. SKM AI PROFIT LEAK & SHOP HEALTH RADAR (0-100 EXECUTIVE SCORE)
    // =========================================================================
    function computeProfitRadar() {
        const ERP = getERP();
        const inv = (window.inventory || []).filter(p => p && p.name);
        const orders = (window.invoices || []).filter(Boolean);
        const now = Date.now();
        const d30 = now - 30 * 86400000;

        // 1. Pricing Integrity (25 pts)
        let belowCostCnt = 0, zeroPriceCnt = 0, expiredCnt = 0, totalStockCap = 0;
        const sold30Ids = new Set();
        orders.forEach(o => {
            const ts = ERP.getInvTs(o);
            if (ts && ts < d30) return;
            (o.items || []).forEach(it => { if (it && it.id) sold30Ids.add(String(it.id)); });
        });

        let deadStockCap = 0, deadStockCnt = 0;
        inv.forEach(p => {
            const c = parseFloat(p.cost) || 0, pr = parseFloat(p.price) || 0, q = Math.max(0, parseFloat(p.qty) || 0);
            if (pr > 0 && c > pr) belowCostCnt++;
            if (pr <= 0 && (parseFloat(p.riel) || 0) <= 0) zeroPriceCnt++;
            if (p.expiry && Date.parse(p.expiry + 'T23:59:59') < now && q > 0) expiredCnt++;
            const cap = c * q;
            totalStockCap += cap;
            if (q > 0 && !sold30Ids.has(String(p.id))) { deadStockCap += cap; deadStockCnt++; }
        });
        const priceScore = Math.max(0, 25 - (belowCostCnt * 4) - (zeroPriceCnt * 2));

        // 2. Sales, Discounts, Staff Anomaly & Peak Hours
        let rev30 = 0, disc30 = 0, unpaidTotal = 0, overdueTotal = 0, cogs30 = 0;
        const staffMap = new Map();
        const hourMap = new Array(24).fill(0);
        const invById = new Map(inv.map(p => [String(p.id), p]));

        orders.forEach(o => {
            const ts = ERP.getInvTs(o) || now;
            const tot = Math.max(0, parseFloat(o.totalAmount ?? o.total ?? 0) || 0);
            const st = String(o.status || 'unpaid').toLowerCase();
            const paid = st === 'paid' ? tot : Math.min(tot, Math.max(0, parseFloat(o.paidUsd ?? o.paidAmount ?? 0) || 0));
            const rem = Math.max(0, tot - paid);
            if (rem > 0.009) {
                unpaidTotal += rem;
                if ((now - ts) / 86400000 > 30) overdueTotal += rem;
            }
            if (ts < d30) return;

            rev30 += tot;
            const hr = new Date(ts).getHours();
            if (hr >= 0 && hr < 24) hourMap[hr] += tot;

            let lineGross = 0;
            (o.items || []).forEach(it => {
                if (!it) return;
                const q = Math.max(0, parseFloat(it.cartQty ?? it.qty ?? 1) || 1);
                lineGross += (parseFloat(it.price) || 0) * q;
                const ref = invById.get(String(it.id));
                cogs30 += (parseFloat(it.cost) || (ref ? parseFloat(ref.cost) || 0 : 0)) * q;
            });
            const dAmt = Math.max(0, lineGross - tot);
            disc30 += dAmt;

            const seller = String(o.seller || 'Admin').trim();
            if (!staffMap.has(seller)) staffMap.set(seller, { seller, count: 0, rev: 0, disc: 0, unpaidCnt: 0 });
            const sm = staffMap.get(seller);
            sm.count++; sm.rev += tot; sm.disc += dAmt;
            if (rem > 0.009) sm.unpaidCnt++;
        });

        const discRatio = rev30 > 0 ? (disc30 / (rev30 + disc30)) * 100 : 0;
        const discScore = Math.max(0, Math.round(20 - Math.max(0, discRatio - 3) * 1.5));
        const overdueRatio = rev30 > 0 ? (overdueTotal / rev30) * 100 : (overdueTotal > 0 ? 50 : 0);
        const arScore = Math.max(0, Math.round(20 - overdueRatio * 0.6));
        const deadRatio = totalStockCap > 0 ? (deadStockCap / totalStockCap) * 100 : 0;
        const stockScore = Math.max(0, Math.round(20 - (deadRatio * 0.18) - (expiredCnt * 2)));
        const grossMarginPct = rev30 > 0 ? ((rev30 - cogs30) / rev30) * 100 : 20;
        const marginScore = Math.max(0, Math.min(15, Math.round((grossMarginPct / 30) * 15)));

        const healthScore = Math.max(0, Math.min(100, priceScore + discScore + arScore + stockScore + marginScore));

        // Actionable Leaks List
        const leaks = [];
        if (belowCostCnt > 0) leaks.push({ sev: 'red', txt: `មានទំនិញ ${belowCostCnt} មុខលក់ទាបជាងថ្លៃដើម — គួរចូល «🩺 ត្រួតពិនិត្យតម្លៃ» កែភ្លាម!` });
        if (expiredCnt > 0) leaks.push({ sev: 'red', txt: `មានទំនិញផុតកំណត់នៅសល់ស្តុក ${expiredCnt} មុខ — ត្រូវដកចេញពីធ្នើរជាបន្ទាន់!` });
        if (overdueTotal > 0) leaks.push({ sev: 'amber', txt: `មានបំណុលភ្ញៀវហួស 30 ថ្ងៃសរុប ${ERP.fUsd(overdueTotal)} — គួរទារប្រាក់ក្នុងផ្ទាំង «💳 អាយុបំណុល»` });
        if (discRatio > 8) leaks.push({ sev: 'amber', txt: `ការបញ្ចុះតម្លៃ 30 ថ្ងៃចុងក្រោយខ្ពស់ដល់ ${discRatio.toFixed(1)}% (${ERP.fUsd(disc30)}) — ណែនាំបើក Maker-Checker` });
        if (deadStockCap > 100 && deadRatio > 45) leaks.push({ sev: 'blue', txt: `ដើមទុន ${ERP.fUsd(deadStockCap)} (${deadRatio.toFixed(0)}%) កំពុងកប់ក្នុងទំនិញលក់មិនដាច់ ${deadStockCnt} មុខ — គួររៀបចំប្រូម៉ូសិន` });
        if (!leaks.length) leaks.push({ sev: 'green', txt: '🎉 អស្ចារ្យ! ហាងដំណើរការល្អខ្លាំង មិនទាន់រកឃើញការហូរលុយខុសប្រក្រតីធំៗទេ។' });

        const staffRows = Array.from(staffMap.values()).map(s => {
            const sDiscPct = (s.rev + s.disc) > 0 ? (s.disc / (s.rev + s.disc)) * 100 : 0;
            const flagHighDisc = discRatio > 0 && sDiscPct > Math.max(10, discRatio * 1.8);
            return { ...s, avgBill: s.count > 0 ? s.rev / s.count : 0, sDiscPct, flagHighDisc };
        }).sort((a, b) => b.rev - a.rev);

        const maxHourRev = Math.max(1, ...hourMap);
        const peakHour = hourMap.indexOf(Math.max(...hourMap));

        return {
            healthScore, priceScore, discScore, arScore, stockScore, marginScore,
            rev30, disc30, discRatio, unpaidTotal, overdueTotal, deadStockCap, deadStockCnt,
            leaks, staffRows, hourMap, maxHourRev, peakHour
        };
    }

    window._erpSendRadarTelegram = async function () {
        const ERP = getERP();
        const r = computeProfitRadar();
        const lines = [
            `📡 <b>រ៉ាដាសុខភាពហាង AI Executive Radar (${ERP.esc(window.shopName || ERP.getBranch())})</b>`,
            `🏆 ពិន្ទុសុខភាពហាង៖ <b>${r.healthScore} / 100</b>`,
            `💵 ចំណូល 30 ថ្ងៃ៖ <b>${ERP.fUsd(r.rev30)}</b> • 🏷️ បញ្ចុះតម្លៃ៖ ${ERP.fUsd(r.disc30)} (${r.discRatio.toFixed(1)}%)`,
            `⏰ ម៉ោងលក់ដាច់បំផុត៖ <b>${String(r.peakHour).padStart(2, '0')}:00 – ${String((r.peakHour + 1) % 24).padStart(2, '0')}:00</b>`,
            `──────────────`,
            `<b>🔎 ចំណុចសង្កេតសំខាន់ៗ៖</b>`,
            ...r.leaks.map((l, i) => `${i + 1}. ${l.txt}`)
        ];
        const ok = await ERP.sendTelegram(lines.join('\n'));
        if (ok) ERP.toast('📲 ផ្ញើរបាយការណ៍សុខភាពហាងចូល Telegram ម្ចាស់ហាងជោគជ័យ!');
    };

    function renderProfitRadarTab(body) {
        const ERP = getERP();
        const r = computeProfitRadar();
        const scoreColor = r.healthScore >= 80 ? '#10b981' : (r.healthScore >= 60 ? '#f59e0b' : '#ef4444');
        const activeHours = [];
        for (let h = 6; h <= 22; h++) activeHours.push({ h, val: r.hourMap[h] });

        body.innerHTML = `
            <div class="skm-erp-row-bar">
                <div style="font-size:13px; font-weight:900; color:${scoreColor};">
                    📡 ពិន្ទុសុខភាពអាជីវកម្ម (30 ថ្ងៃចុងក្រោយ)៖ <span style="font-size:20px;">${r.healthScore} / 100</span>
                </div>
                <button type="button" class="btn btn-outline" style="padding:5px 12px; font-size:12px; border-color:#0284c7; color:#38bdf8;" onclick="window._erpSendRadarTelegram()">📲 ផ្ញើរបាយការណ៍សុខភាពហាងចូល Telegram</button>
            </div>
            <div class="skm-erp-kpis">
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🩺 តម្លៃលក់ (${r.priceScore}/25)</div><div class="skm-erp-kpi-val" style="color:${r.priceScore >= 20 ? '#10b981' : '#ef4444'};">${r.priceScore} pts</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🏷️ បញ្ចុះតម្លៃ (${r.discScore}/20)</div><div class="skm-erp-kpi-val" style="color:#f59e0b;">${r.discRatio.toFixed(1)}%</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">💳 បំណុលហួសថ្ងៃ (${r.arScore}/20)</div><div class="skm-erp-kpi-val" style="color:${r.overdueTotal > 0 ? '#ef4444' : '#10b981'};">${ERP.fUsd(r.overdueTotal)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">⏰ ម៉ោងលក់ដាច់បំផុត</div><div class="skm-erp-kpi-val" style="color:#38bdf8;">${String(r.peakHour).padStart(2, '0')}:00</div></div>
            </div>
            <div class="skm-erp-card">
                <div style="font-weight:900; color:#f59e0b; margin-bottom:7px;">🔎 ចំណុចសង្កេត &amp; ការពារលុយហូរចេញ (Actionable Insights)</div>
                <div style="display:flex; flex-direction:column; gap:6px;">
                    ${r.leaks.map(l => `<div><span class="skm-erp-pill ${l.sev}">${l.sev === 'red' ? '🚨 បន្ទាន់' : (l.sev === 'amber' ? '⚠️ ប្រុងប្រយ័ត្ន' : (l.sev === 'blue' ? '💡 យោបល់' : '✅ ល្អ'))}</span> <span style="font-size:12.5px; margin-left:4px;">${l.txt}</span></div>`).join('')}
                </div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); gap:10px;">
                <div class="skm-erp-card">
                    <div style="font-weight:900; color:#38bdf8; margin-bottom:8px;">👥 ប្រសិទ្ធភាព &amp; ការបញ្ចុះតម្លៃតាមអ្នកលក់ (30 ថ្ងៃ)</div>
                    <table class="skm-erp-tbl">
                        <thead><tr><th>អ្នកលក់</th><th>បុង</th><th>ចំណូល</th><th>បញ្ចុះ %</th><th>ជំពាក់</th></tr></thead>
                        <tbody>
                            ${r.staffRows.length === 0 ? `<tr><td colspan="5" style="text-align:center; padding:14px; color:var(--text-muted);">គ្មានទិន្នន័យលក់ 30 ថ្ងៃ</td></tr>` : r.staffRows.map(s => `
                                <tr>
                                    <td><strong>${ERP.esc(s.seller)}</strong> ${s.flagHighDisc ? '<span class="skm-erp-pill red">⚠️ បញ្ចុះខ្ពស់</span>' : ''}</td>
                                    <td>${s.count}</td>
                                    <td style="color:#10b981; font-weight:800;">${ERP.fUsd(s.rev)}</td>
                                    <td>${s.sDiscPct.toFixed(1)}%</td>
                                    <td>${s.unpaidCnt}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
                <div class="skm-erp-card">
                    <div style="font-weight:900; color:#10b981; margin-bottom:8px;">⏰ ក្រាហ្វម៉ោងលក់ដាច់ (Peak Hours 06:00 – 22:00)</div>
                    <div style="display:flex; flex-direction:column; gap:4px;">
                        ${activeHours.map(x => {
                            const pct = Math.round((x.val / r.maxHourRev) * 100);
                            return `<div style="display:flex; align-items:center; gap:7px; font-size:11px;">
                                <span style="width:42px; font-family:monospace; color:var(--text-muted);">${String(x.h).padStart(2, '0')}:00</span>
                                <div style="flex:1; height:10px; background:rgba(148,163,184,0.16); border-radius:999px; overflow:hidden;">
                                    <div style="width:${pct}%; height:100%; background:${x.h === r.peakHour ? '#f59e0b' : '#10b981'}; border-radius:999px;"></div>
                                </div>
                                <span style="width:66px; text-align:right; font-weight:800;">${x.val > 0 ? ERP.fUsd(x.val) : '-'}</span>
                            </div>`;
                        }).join('')}
                    </div>
                </div>
            </div>`;
    }

    function register() {
        const ERP = getERP();
        if (!ERP) return setTimeout(register, 150);

        ERP.registerTab({
            id: 'ap_aging', flag: 'apAging', order: 15,
            icon: '🧾', label: 'ជំពាក់អ្នកផ្គត់ផ្ទាត់ AP',
            getBadge: () => ERP.isOn('apAging') ? computeApAging().overdueCnt : 0,
            render: renderApAgingTab
        });
        ERP.registerTab({
            id: 'cross_loyalty', flag: 'crossLoyalty', order: 75,
            icon: '💳', label: 'សមាជិកឆ្លងសាខា',
            render: renderCrossLoyaltyTab
        });
        ERP.registerTab({
            id: 'hq_promo_transfer', flag: 'hqPromoPush', order: 85,
            icon: '📢', label: 'HQ ប្រូម៉ូសិន & ផ្ទេរស្តុក',
            render: renderHqPromoTransferTab
        });
        ERP.registerTab({
            id: 'profit_radar', flag: 'profitRadar', order: 5,
            icon: '📡', label: 'រ៉ាដាសុខភាពហាង AI',
            render: renderProfitRadarTab
        });

        ERP.registerBadgeProvider(() => ERP.isOn('apAging') ? computeApAging().overdueCnt : 0);
        hookLoyaltyAutoEarn();
        setTimeout(hookLoyaltyAutoEarn, 1200);
        ERP.syncEntryButtons();
    }

    register();
})();
