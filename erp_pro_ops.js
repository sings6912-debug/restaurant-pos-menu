/**
 * ============================================================================
 * SKM INTEGRATE POS — ENTERPRISE PACK E: PRO OPERATIONS SUITE (v12.34)
 * File: erp_pro_ops.js (Lazy Loaded ONLY when Pack E flags in Tab 10.5 are ON)
 *   1) 🙈 Blind Cash Close (Xilnex / Oracle Retail)
 *   2) 🏦 Bank & KHQR Slip Reconciliation (SAP Treasury)
 *   3) 🎁 Smart Promo & Customer Price Book Engine (Buy X Get Y, Bundle, Happy Hour)
 *   4) 📄 Quotation & Cambodia GDT VAT 10% Tax Invoice (1-Click Convert + Deduct Stock)
 *   5) 🔔 Win-Back Inactive Customers & Pharmacy Refill CRM (Oracle CX)
 *   6) 🔄 Smart ABC Weekly Cycle Count (SAP WM)
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_ERP_PACK_E_READY__) return;
    window.__SKM_ERP_PACK_E_READY__ = true;

    const getERP = () => window.SKM_ERP;
    const getRate = () => Math.max(100, parseFloat(document.getElementById('globalExchangeRate')?.value || window.cartRate || window.sysSettings?.exchangeRate || 4000) || 4000);

    function detectPayChannel(inv) {
        if (!inv) return 'Cash';
        const pm = String(inv.paymentMethod || inv.payChannel || '').trim();
        if (pm) {
            const u = pm.toUpperCase();
            if (u.includes('ABA')) return 'ABA';
            if (u.includes('ACLEDA')) return 'ACLEDA';
            if (u.includes('KHQR') || u.includes('BAKONG')) return 'KHQR';
            if (u.includes('WING')) return 'Wing';
            if (u.includes('BANK') || u.includes('QR') || u.includes('CARD')) return 'Bank/QR';
            if (u.includes('CASH') || pm.includes('សាច់ប្រាក់')) return 'Cash';
            return pm;
        }
        const txt = `${inv.note || ''} ${inv.customerName || ''}`.toUpperCase();
        if (txt.includes('ABA')) return 'ABA';
        if (txt.includes('ACLEDA')) return 'ACLEDA';
        if (txt.includes('KHQR') || txt.includes('BAKONG')) return 'KHQR';
        if (txt.includes('WING')) return 'Wing';
        return 'Cash';
    }

    // =========================================================================
    // 1. 🙈 BLIND CASH CLOSE (XILNEX / ORACLE RETAIL)
    // =========================================================================
    function getBlindLogs() {
        const ERP = getERP();
        const arr = ERP ? ERP.lsGet('blind_closes', []) : [];
        return Array.isArray(arr) ? arr : [];
    }
    function saveBlindLogs(arr) {
        const ERP = getERP();
        if (ERP) ERP.lsSet('blind_closes', (arr || []).slice(0, 120));
    }

    let lastBlindReveal = null;

    function computeTodayExpectedCash(openingFloatUsd) {
        const ERP = getERP();
        const now = new Date();
        const startDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        let cashSales = 0, bankSales = 0, cashExpenses = 0, paidCount = 0;

        (window.invoices || []).forEach(o => {
            if (!o) return;
            const ts = ERP.getInvTs(o);
            if (!ts || ts < startDay) return;
            const tot = Math.max(0, parseFloat(o.totalAmount ?? o.total ?? 0) || 0);
            const st = String(o.status || 'unpaid').toLowerCase();
            const paid = st === 'paid' ? tot : Math.min(tot, Math.max(0, parseFloat(o.paidUsd ?? o.paidAmount ?? 0) || 0));
            if (paid <= 0.001) return;
            paidCount++;
            const ch = detectPayChannel(o);
            if (ch === 'Cash') cashSales += paid;
            else bankSales += paid;
        });

        (window.expenses || []).forEach(e => {
            if (!e) return;
            const ts = parseInt(e.timestamp) || Date.parse(e.date) || 0;
            if (!ts || ts < startDay) return;
            cashExpenses += Math.max(0, parseFloat(e.amount) || 0);
        });

        const expectedDrawer = Number((Math.max(0, openingFloatUsd) + cashSales - cashExpenses).toFixed(2));
        return { cashSales, bankSales, cashExpenses, expectedDrawer, paidCount };
    }

    window._erpRecalcBlindCount = function () {
        const rate = getRate();
        const usdDenoms = [100, 50, 20, 10, 5, 1];
        const khrDenoms = [50000, 20000, 10000, 5000, 1000];
        let uSum = parseFloat(document.getElementById('erpBcDirectUsd')?.value) || 0;
        let kSum = parseFloat(document.getElementById('erpBcDirectKhr')?.value) || 0;
        usdDenoms.forEach(d => { uSum += (parseInt(document.getElementById(`erpBcU_${d}`)?.value) || 0) * d; });
        khrDenoms.forEach(d => { kSum += (parseInt(document.getElementById(`erpBcK_${d}`)?.value) || 0) * d; });
        const totalEquivUsd = uSum + (kSum / rate);
        const outEl = document.getElementById('erpBcCountedPreview');
        if (outEl) {
            outEl.innerHTML = `💵 ដុល្លារ៖ <b>$${uSum.toFixed(2)}</b> • 🇰🇭 រៀល៖ <b>${Math.round(kSum).toLocaleString()} ៛</b> • សរុបជាដុល្លារ៖ <b style="color:#10b981;">$${totalEquivUsd.toFixed(2)}</b>`;
        }
        return { uSum, kSum, totalEquivUsd };
    };

    window._erpSubmitBlindClose = async function () {
        const ERP = getERP();
        const { uSum, kSum, totalEquivUsd } = window._erpRecalcBlindCount();
        const openFloat = Math.max(0, parseFloat(document.getElementById('erpBcOpenFloat')?.value) || 0);
        const note = (document.getElementById('erpBcNote')?.value || '').trim();
        if (totalEquivUsd <= 0 && openFloat <= 0) {
            if (!window.confirm('⚠️ ចំនួនលុយរាប់បានស្មើ $0.00 — តើអ្នកពិតជាចង់បញ្ជាក់បិទវេនមែនទេ?')) return;
        }

        const exp = computeTodayExpectedCash(openFloat);
        const variance = Number((totalEquivUsd - exp.expectedDrawer).toFixed(2));
        const staff = window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'Staff';
        const statusTag = Math.abs(variance) < 0.25 ? 'balanced' : (variance > 0 ? 'over' : 'short');

        const rec = {
            id: 'BC-' + Date.now(),
            ts: Date.now(),
            staff, openFloat,
            countedUsd: Number(uSum.toFixed(2)),
            countedKhr: Math.round(kSum),
            countedTotalUsd: Number(totalEquivUsd.toFixed(2)),
            expectedDrawer: exp.expectedDrawer,
            cashSales: Number(exp.cashSales.toFixed(2)),
            bankSales: Number(exp.bankSales.toFixed(2)),
            cashExpenses: Number(exp.cashExpenses.toFixed(2)),
            variance, statusTag, note
        };

        const logs = getBlindLogs();
        logs.unshift(rec);
        saveBlindLogs(logs);
        lastBlindReveal = rec;

        const varTxt = variance >= 0 ? `+${ERP.fUsd(variance)}` : `-${ERP.fUsd(Math.abs(variance))}`;
        const emoji = statusTag === 'balanced' ? '✅ ត្រឹមត្រូវស្មើគ្នា' : (statusTag === 'over' ? '🟡 លើសលុយ (OVER)' : '🚨 ខ្វះលុយ (SHORT)');
        const msg = [
            `🙈 <b>របាយការណ៍បិទវេនបិទភ្នែក — Blind Cash Close</b>`,
            `🏪 <b>${ERP.esc(window.shopName || ERP.getBranch())}</b> • 👤 <b>${ERP.esc(staff)}</b>`,
            `──────────────`,
            `💰 ប្រាក់ដើមគ្រា៖ ${ERP.fUsd(openFloat)}`,
            `💵 លក់សាច់ប្រាក់ថ្ងៃនេះ៖ ${ERP.fUsd(rec.cashSales)} (Bank/QR: ${ERP.fUsd(rec.bankSales)})`,
            `📉 ចំណាយថ្ងៃនេះ៖ -${ERP.fUsd(rec.cashExpenses)}`,
            `🎯 <b>លុយត្រូវមានក្នុងកេស (System)៖ ${ERP.fUsd(rec.expectedDrawer)}</b>`,
            `🖐️ <b>លុយរាប់ពិត (Counted)៖ ${ERP.fUsd(rec.countedTotalUsd)}</b> ($${rec.countedUsd.toFixed(2)} + ${rec.countedKhr.toLocaleString()}៛)`,
            `⚖️ លទ្ធផល៖ <b>${emoji} (${varTxt})</b>`,
            note ? `📝 ចំណាំ៖ ${ERP.esc(note)}` : ''
        ].filter(Boolean).join('\n');

        ERP.sendTelegram(msg).catch(() => {});
        ERP.toast(`🔒 បញ្ជាក់បិទវេនជោគជ័យ & ផ្ញើ Telegram ម្ចាស់ហាងរួចរាល់!`);
        ERP.renderHub();
    };

    window._erpExportBlindCsv = function () {
        const ERP = getERP();
        const logs = getBlindLogs();
        if (!logs.length) return ERP.toast('✅ មិនទាន់មានប្រវត្តិបិទវេនទេ!');
        ERP.downloadCsv(
            `Blind_Cash_Close_${ERP.getBranch()}_${new Date().toISOString().slice(0, 10)}.csv`,
            ['ថ្ងៃម៉ោង', 'បុគ្គលិក', 'ដើមគ្រា($)', 'លក់សាច់ប្រាក់($)', 'Bank/QR($)', 'ចំណាយ($)', 'ត្រូវមាន($)', 'រាប់ពិត($)', 'លើស/ខ្វះ($)', 'ចំណាំ'],
            logs.map(l => [new Date(l.ts).toLocaleString('km-KH'), l.staff, l.openFloat.toFixed(2), l.cashSales.toFixed(2), l.bankSales.toFixed(2), l.cashExpenses.toFixed(2), l.expectedDrawer.toFixed(2), l.countedTotalUsd.toFixed(2), l.variance.toFixed(2), l.note || ''])
        );
    };

    function renderBlindCloseTab(body) {
        const ERP = getERP();
        const logs = getBlindLogs();
        const isAdm = ERP.isAdmin();
        const usdDenoms = [100, 50, 20, 10, 5, 1];
        const khrDenoms = [50000, 20000, 10000, 5000, 1000];
        const r = lastBlindReveal;

        body.innerHTML = `
            <div class="skm-erp-card" style="border-left:4px solid #f59e0b;">
                <div style="font-weight:900; color:#f59e0b; margin-bottom:5px;">🙈 បិទវេនបិទភ្នែក (Blind Cash Close — លាក់តួលេខប្រព័ន្ធមុនបុគ្គលិករាប់លុយ)</div>
                <div style="font-size:12px; color:var(--text-muted); margin-bottom:10px;">បុគ្គលិករាប់លុយពិតក្នុងកេសវាយបញ្ចូលខាងក្រោម ដោយមិនឃើញលេខសរុបរបស់ POS មុនឡើយ ➔ ចុច <b>«បញ្ជាក់បិទវេន»</b> ទើបលោតលុយលើស/ខ្វះ &amp; បាញ់ Telegram ម្ចាស់ហាងភ្លាម!</div>

                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:8px; margin-bottom:10px;">
                    <div><label style="font-size:11px; font-weight:800;">💰 ប្រាក់ដើមគ្រា Opening Float ($)</label><input type="number" step="0.01" id="erpBcOpenFloat" class="skm-erp-inp" style="width:100%;" placeholder="0.00" value="0"></div>
                    <div><label style="font-size:11px; font-weight:800;">💵 សាច់ប្រាក់ដុល្លារសរុប ($)</label><input type="number" step="0.01" id="erpBcDirectUsd" class="skm-erp-inp" style="width:100%;" placeholder="វាយសរុប ឬរាប់ក្រដាសខាងក្រោម" oninput="window._erpRecalcBlindCount()"></div>
                    <div><label style="font-size:11px; font-weight:800;">🇰🇭 សាច់ប្រាក់រៀលសរុប (៛)</label><input type="number" step="100" id="erpBcDirectKhr" class="skm-erp-inp" style="width:100%;" placeholder="វាយសរុប ឬរាប់ក្រដាសខាងក្រោម" oninput="window._erpRecalcBlindCount()"></div>
                    <div><label style="font-size:11px; font-weight:800;">📝 ចំណាំបិទវេន</label><input type="text" id="erpBcNote" class="skm-erp-inp" style="width:100%;" placeholder="ឧ. វេនព្រឹក / វេនល្ងាច..."></div>
                </div>

                <details style="margin-bottom:10px; border:1px dashed var(--border); border-radius:10px; padding:8px 10px;">
                    <summary style="cursor:pointer; font-size:12px; font-weight:800; color:#38bdf8;">🧮 រាប់តាមសន្លឹកក្រដាសប្រាក់ ($100/$50/$20... &amp; 50,000៛/20,000៛...)</summary>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(105px,1fr)); gap:6px; margin-top:8px;">
                        ${usdDenoms.map(d => `<div><label style="font-size:11px; font-weight:800;">$${d} ×</label><input type="number" min="0" id="erpBcU_${d}" class="skm-erp-inp" style="width:100%;" placeholder="0" oninput="window._erpRecalcBlindCount()"></div>`).join('')}
                        ${khrDenoms.map(d => `<div><label style="font-size:11px; font-weight:800;">${d.toLocaleString()}៛ ×</label><input type="number" min="0" id="erpBcK_${d}" class="skm-erp-inp" style="width:100%;" placeholder="0" oninput="window._erpRecalcBlindCount()"></div>`).join('')}
                    </div>
                </details>

                <div class="skm-erp-row-bar">
                    <div id="erpBcCountedPreview" style="font-size:12.5px;">💵 ដុល្លារ៖ <b>$0.00</b> • 🇰🇭 រៀល៖ <b>0 ៛</b> • សរុបជាដុល្លារ៖ <b style="color:#10b981;">$0.00</b></div>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="btn btn-success" style="padding:7px 16px; font-size:12.5px;" onclick="window._erpSubmitBlindClose()">🔒 បញ្ជាក់បិទវេន &amp; ផ្ញើ Telegram</button>
                        ${isAdm ? `<button type="button" class="btn btn-outline" style="padding:7px 11px; font-size:12px;" onclick="window._erpExportBlindCsv()">📥 CSV</button>` : ''}
                    </div>
                </div>
            </div>

            ${r ? `
            <div class="skm-erp-card" style="border-left:4px solid ${r.statusTag === 'balanced' ? '#10b981' : (r.statusTag === 'over' ? '#f59e0b' : '#ef4444')};">
                <div style="font-weight:900; font-size:14px; margin-bottom:6px;">
                    ${r.statusTag === 'balanced' ? '✅ លទ្ធផលបិទវេន៖ សាច់ប្រាក់ត្រឹមត្រូវស្មើគ្នា!' : (r.statusTag === 'over' ? `🟡 លទ្ធផលបិទវេន៖ លើសលុយ +${ERP.fUsd(r.variance)}` : `🚨 លទ្ធផលបិទវេន៖ ខ្វះលុយ -${ERP.fUsd(Math.abs(r.variance))}`)}
                </div>
                <div class="skm-erp-kpis">
                    <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🎯 ត្រូវមានក្នុងកេស (System)</div><div class="skm-erp-kpi-val">${ERP.fUsd(r.expectedDrawer)}</div></div>
                    <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🖐️ រាប់ពិត (Counted)</div><div class="skm-erp-kpi-val" style="color:#38bdf8;">${ERP.fUsd(r.countedTotalUsd)}</div></div>
                    <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">⚖️ លំអៀង (Variance)</div><div class="skm-erp-kpi-val" style="color:${r.variance < -0.25 ? '#ef4444' : (r.variance > 0.25 ? '#f59e0b' : '#10b981')};">${r.variance >= 0 ? '+' : '-'}${ERP.fUsd(Math.abs(r.variance))}</div></div>
                    <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🏦 លក់តាម Bank/QR ថ្ងៃនេះ</div><div class="skm-erp-kpi-val" style="color:#10b981;">${ERP.fUsd(r.bankSales)}</div></div>
                </div>
            </div>` : ''}

            ${isAdm ? `
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>ថ្ងៃម៉ោង</th><th>បុគ្គលិក</th><th>ត្រូវមាន (System)</th><th>រាប់ពិត (Counted)</th><th>លើស / ខ្វះ</th><th>ចំណាំ</th></tr></thead>
                    <tbody>
                        ${logs.length === 0 ? `<tr><td colspan="6" style="text-align:center; padding:18px; color:var(--text-muted);">មិនទាន់មានប្រវត្តិបិទវេនទេ</td></tr>` : logs.slice(0, 30).map(l => `
                            <tr>
                                <td style="font-size:11px;">${new Date(l.ts).toLocaleString('km-KH')}</td>
                                <td><strong>${ERP.esc(l.staff)}</strong></td>
                                <td>${ERP.fUsd(l.expectedDrawer)}</td>
                                <td>${ERP.fUsd(l.countedTotalUsd)}</td>
                                <td><span class="skm-erp-pill ${l.statusTag === 'balanced' ? 'green' : (l.statusTag === 'over' ? 'amber' : 'red')}">${l.variance >= 0 ? '+' : '-'}${ERP.fUsd(Math.abs(l.variance))}</span></td>
                                <td style="font-size:11.5px;">${ERP.esc(l.note || '-')}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>` : `<div style="font-size:12px; color:var(--text-muted); text-align:center;">🔒 ប្រវត្តិលម្អិតលំអៀងលុយត្រូវបានលាក់សម្រាប់តែ Admin/ម្ចាស់ហាងមើលប៉ុណ្ណោះ។</div>`}`;
    }

    // =========================================================================
    // 2. 🏦 BANK & KHQR SLIP RECONCILIATION (SAP TREASURY)
    // =========================================================================
    let reconDays = 1;
    let selectedCheckoutChannel = 'Cash';

    function getReconVerifiedMap() {
        const ERP = getERP();
        const obj = ERP ? ERP.lsGet('bank_recon_verified', {}) : {};
        return (obj && typeof obj === 'object') ? obj : {};
    }
    function saveReconVerifiedMap(obj) {
        const ERP = getERP();
        if (ERP) ERP.lsSet('bank_recon_verified', obj || {});
    }

    function injectCheckoutChannelPicker() {
        const ERP = getERP();
        if (!ERP || !ERP.isOn('bankRecon')) return;
        const modal = document.getElementById('checkoutModal');
        const totalDisp = document.getElementById('checkoutTotalDisplay');
        if (!modal || !totalDisp || document.getElementById('skmErpPayChBar')) return;

        const bar = document.createElement('div');
        bar.id = 'skmErpPayChBar';
        bar.style.cssText = 'display:flex; gap:6px; flex-wrap:wrap; justify-content:center; margin:0 0 12px;';
        const channels = [['Cash', '💵 សាច់ប្រាក់'], ['ABA', '🏦 ABA'], ['KHQR', '📱 KHQR'], ['ACLEDA', '🏛️ ACLEDA'], ['Wing', '💚 Wing']];
        bar.innerHTML = channels.map(([k, lbl]) => `
            <button type="button" class="skm-erp-ch-btn" data-ch="${k}" style="padding:5px 10px; border-radius:999px; border:1.5px solid ${k === 'Cash' ? '#10b981' : 'var(--border)'}; background:${k === 'Cash' ? 'rgba(16,185,129,0.18)' : 'transparent'}; color:inherit; font-size:11.5px; font-weight:800; cursor:pointer;" onclick="window._erpPickCheckoutChannel('${k}')">${lbl}</button>
        `).join('');
        totalDisp.insertAdjacentElement('afterend', bar);
    }

    window._erpPickCheckoutChannel = function (ch) {
        selectedCheckoutChannel = ch || 'Cash';
        document.querySelectorAll('.skm-erp-ch-btn').forEach(b => {
            const on = b.getAttribute('data-ch') === selectedCheckoutChannel;
            b.style.borderColor = on ? '#10b981' : 'var(--border)';
            b.style.background = on ? 'rgba(16,185,129,0.18)' : 'transparent';
        });
    };

    function hookCheckoutPaymentChannel() {
        const ERP = getERP();
        if (!ERP || typeof window.checkout !== 'function' || window.checkout.__skmErpChHooked) return;
        const origCheckout = window.checkout;
        window.checkout = function (status) {
            const chosenCh = selectedCheckoutChannel || 'Cash';
            const beforeLen = Array.isArray(window.invoices) ? window.invoices.length : 0;
            const res = origCheckout.apply(this, arguments);
            if (ERP.isOn('bankRecon') && status === 'paid') {
                setTimeout(() => {
                    if (Array.isArray(window.invoices) && window.invoices.length > beforeLen) {
                        const newest = window.invoices[0];
                        if (newest && !newest.paymentMethod) {
                            newest.paymentMethod = chosenCh;
                            if (chosenCh !== 'Cash' && !String(newest.note || '').includes(chosenCh)) {
                                newest.note = (newest.note ? newest.note + ' | ' : '') + `[${chosenCh}]`;
                            }
                            const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('invoices_pro') : `ks2_${ERP.getBranch()}_invoices_pro`;
                            localStorage.setItem(invKey, JSON.stringify(window.invoices));
                        }
                    }
                    window._erpPickCheckoutChannel('Cash');
                }, 120);
            }
            return res;
        };
        window.checkout.__skmErpChHooked = true;
    }

    function computeBankRecon() {
        const ERP = getERP();
        const now = new Date();
        const startMs = reconDays === 1
            ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
            : (Date.now() - reconDays * 86400000);
        const verified = getReconVerifiedMap();
        const byChannel = { Cash: 0, ABA: 0, KHQR: 0, ACLEDA: 0, Wing: 0, Other: 0 };
        const rows = [];

        (window.invoices || []).forEach(o => {
            if (!o) return;
            const ts = ERP.getInvTs(o);
            if (!ts || ts < startMs) return;
            const tot = Math.max(0, parseFloat(o.totalAmount ?? o.total ?? 0) || 0);
            const st = String(o.status || 'unpaid').toLowerCase();
            const paid = st === 'paid' ? tot : Math.min(tot, Math.max(0, parseFloat(o.paidUsd ?? o.paidAmount ?? 0) || 0));
            if (paid <= 0.001) return;
            const ch = detectPayChannel(o);
            if (byChannel[ch] !== undefined) byChannel[ch] += paid;
            else byChannel.Other += paid;
            const id = String(o.id || o.invoiceNo || '');
            rows.push({
                id, ts, customer: o.customerName || o.customer || 'អតិថិជនទូទៅ',
                seller: o.seller || 'Admin', channel: ch, paid, verified: Boolean(verified[id])
            });
        });

        const bankTotal = byChannel.ABA + byChannel.KHQR + byChannel.ACLEDA + byChannel.Wing + byChannel.Other;
        const unverifiedBankCnt = rows.filter(r => r.channel !== 'Cash' && !r.verified).length;
        return { byChannel, bankTotal, rows, unverifiedBankCnt };
    }

    window._erpSetReconDays = function (d) { reconDays = parseInt(d) || 1; getERP()?.renderHub(); };
    window._erpToggleReconVerify = function (invId, checked) {
        const map = getReconVerifiedMap();
        if (checked) map[invId] = Date.now();
        else delete map[invId];
        saveReconVerifiedMap(map);
        getERP()?.renderHub();
    };
    window._erpChangeInvChannel = function (invId, newCh) {
        const ERP = getERP();
        const inv = (window.invoices || []).find(o => o && String(o.id || o.invoiceNo) === String(invId));
        if (!inv) return;
        inv.paymentMethod = newCh;
        const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('invoices_pro') : `ks2_${ERP.getBranch()}_invoices_pro`;
        localStorage.setItem(invKey, JSON.stringify(window.invoices));
        ERP.renderHub();
    };
    window._erpCheckBankStatementDiff = function () {
        const ERP = getERP();
        const { bankTotal } = computeBankRecon();
        const actual = parseFloat(document.getElementById('erpBankActualInp')?.value) || 0;
        const diff = Number((actual - bankTotal).toFixed(2));
        const el = document.getElementById('erpBankDiffBox');
        if (!el) return;
        if (Math.abs(diff) < 0.05) el.innerHTML = `<span class="skm-erp-pill green">✅ លុយក្នុងកុងធនាគារត្រឹមត្រូវ 100% ជាមួយ POS (${ERP.fUsd(actual)})!</span>`;
        else if (diff > 0) el.innerHTML = `<span class="skm-erp-pill amber">🟡 លុយចូលធនាគារលើស POS +${ERP.fUsd(diff)} (អាចមានបុងភ្លេចប្តូរជា Bank/KHQR)</span>`;
        else el.innerHTML = `<span class="skm-erp-pill red">🚨 លុយចូលធនាគារខ្វះពី POS -${ERP.fUsd(Math.abs(diff))} (សូមពិនិត្យ Slip នីមួយៗខាងក្រោម!)</span>`;
    };
    window._erpSendReconTelegram = async function () {
        const ERP = getERP();
        const { byChannel, bankTotal, unverifiedBankCnt } = computeBankRecon();
        const actual = parseFloat(document.getElementById('erpBankActualInp')?.value);
        const lines = [
            `🏦 <b>ផ្ទៀងផ្ទាត់លុយធនាគារ &amp; KHQR (${ERP.esc(window.shopName || ERP.getBranch())})</b>`,
            `📅 រយៈពេល៖ ${reconDays === 1 ? 'ថ្ងៃនេះ' : reconDays + ' ថ្ងៃចុងក្រោយ'}`,
            `💵 សាច់ប្រាក់ Cash៖ ${ERP.fUsd(byChannel.Cash)}`,
            `🏦 ABA៖ ${ERP.fUsd(byChannel.ABA)} • 📱 KHQR៖ ${ERP.fUsd(byChannel.KHQR)}`,
            `🏛️ ACLEDA៖ ${ERP.fUsd(byChannel.ACLEDA)} • 💚 Wing៖ ${ERP.fUsd(byChannel.Wing)}`,
            `💳 <b>សរុបធនាគារលើ POS៖ ${ERP.fUsd(bankTotal)}</b>`,
            !isNaN(actual) ? `📲 លុយពិតក្នុង App ធនាគារ៖ <b>${ERP.fUsd(actual)}</b> (លំអៀង៖ ${actual - bankTotal >= 0 ? '+' : '-'}${ERP.fUsd(Math.abs(actual - bankTotal))})` : '',
            unverifiedBankCnt > 0 ? `⚠️ នៅសល់ ${unverifiedBankCnt} បុងមិនទាន់ធីកបញ្ជាក់ Slip` : '✅ បុងធនាគារទាំងអស់ត្រូវបានផ្ទៀងរួចរាល់'
        ].filter(Boolean);
        const ok = await ERP.sendTelegram(lines.join('\n'));
        if (ok) ERP.toast('📲 ផ្ញើរបាយការណ៍ផ្ទៀងធនាគារចូល Telegram ជោគជ័យ!');
    };

    function renderBankReconTab(body) {
        const ERP = getERP();
        const { byChannel, bankTotal, rows, unverifiedBankCnt } = computeBankRecon();
        const channels = ['Cash', 'ABA', 'KHQR', 'ACLEDA', 'Wing'];

        body.innerHTML = `
            <div class="skm-erp-row-bar">
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    ${[[1, 'ថ្ងៃនេះ'], [7, '7 ថ្ងៃ'], [30, '30 ថ្ងៃ']].map(([d, l]) => `<button type="button" class="btn ${reconDays === d ? 'btn-primary' : 'btn-outline'}" style="padding:5px 11px; font-size:12px;" onclick="window._erpSetReconDays(${d})">${l}</button>`).join('')}
                </div>
                <button type="button" class="btn btn-outline" style="padding:5px 11px; font-size:12px; border-color:#0284c7; color:#38bdf8;" onclick="window._erpSendReconTelegram()">📲 ផ្ញើ Telegram</button>
            </div>
            <div class="skm-erp-kpis">
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">💵 សាច់ប្រាក់ (Cash)</div><div class="skm-erp-kpi-val">${ERP.fUsd(byChannel.Cash)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🏦 ABA / 📱 KHQR</div><div class="skm-erp-kpi-val" style="color:#38bdf8;">${ERP.fUsd(byChannel.ABA + byChannel.KHQR)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">🏛️ ACLEDA / 💚 Wing</div><div class="skm-erp-kpi-val" style="color:#10b981;">${ERP.fUsd(byChannel.ACLEDA + byChannel.Wing + byChannel.Other)}</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">⏳ បុង Bank មិនទាន់ឆែក Slip</div><div class="skm-erp-kpi-val" style="color:${unverifiedBankCnt > 0 ? '#f59e0b' : '#10b981'};">${unverifiedBankCnt} បុង</div></div>
            </div>
            <div class="skm-erp-card">
                <div style="font-weight:900; color:#38bdf8; margin-bottom:7px;">🏦 ផ្ទៀងសរុបលុយចូល App ធនាគារពិត (Bank Statement vs POS Bank Total: ${ERP.fUsd(bankTotal)})</div>
                <div class="skm-erp-row-bar">
                    <input type="number" step="0.01" id="erpBankActualInp" class="skm-erp-inp" style="width:230px;" placeholder="វាយសរុបលុយពិតក្នុង ABA/Bank ($)" oninput="window._erpCheckBankStatementDiff()">
                    <div id="erpBankDiffBox" style="font-size:12px; color:var(--text-muted);">វាយតួលេខលុយចូលធនាគារពិត ដើម្បីចាប់ការខុសគ្នាភ្លាមៗ!</div>
                </div>
            </div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>វិក្កយបត្រ / ម៉ោង</th><th>អតិថិជន</th><th>ប្រភេទបង់ប្រាក់</th><th>ទឹកប្រាក់</th><th>ផ្ទៀងលុយចូលកុង</th></tr></thead>
                    <tbody>
                        ${rows.length === 0 ? `<tr><td colspan="5" style="text-align:center; padding:20px; color:var(--text-muted);">គ្មានប្រតិបត្តិការទូទាត់ក្នុងចន្លោះពេលនេះទេ</td></tr>` : rows.slice(0, 80).map(r => `
                            <tr>
                                <td><strong>${ERP.esc(r.id)}</strong><div style="font-size:10.5px; color:var(--text-muted);">${new Date(r.ts).toLocaleString('km-KH')}</div></td>
                                <td>${ERP.esc(r.customer)}</td>
                                <td>
                                    <select class="skm-erp-inp" style="height:28px; padding:2px 6px; font-size:11.5px;" onchange="window._erpChangeInvChannel('${ERP.escJs(r.id)}', this.value)">
                                        ${channels.map(c => `<option value="${c}" ${r.channel === c ? 'selected' : ''}>${c}</option>`).join('')}
                                    </select>
                                </td>
                                <td style="font-weight:800; color:#10b981;">${ERP.fUsd(r.paid)}</td>
                                <td>
                                    <label style="display:inline-flex; align-items:center; gap:5px; cursor:pointer; font-size:12px; font-weight:800;">
                                        <input type="checkbox" ${r.verified ? 'checked' : ''} onchange="window._erpToggleReconVerify('${ERP.escJs(r.id)}', this.checked)">
                                        ${r.verified ? '<span style="color:#10b981;">✅ ចូលកុងពិត</span>' : '<span style="color:var(--text-muted);">⏳ ឆែក Slip</span>'}
                                    </label>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>`;
    }

    // =========================================================================
    // 3. 🎁 SMART PROMO & CUSTOMER PRICE BOOK ENGINE (XILNEX / SAP PRICING)
    // =========================================================================
    function getPromoRules() {
        const ERP = getERP();
        const arr = ERP ? ERP.lsGet('promo_rules', []) : [];
        return Array.isArray(arr) ? arr : [];
    }
    function savePromoRules(arr) {
        const ERP = getERP();
        if (ERP) ERP.lsSet('promo_rules', (arr || []).slice(0, 80));
    }

    function evaluateCartPromos() {
        const cart = Array.isArray(window.cart) ? window.cart : [];
        if (!cart.length) return { totalSavings: 0, matched: [] };
        const rules = getPromoRules().filter(r => r && r.active !== false);
        const now = new Date();
        const curHour = now.getHours();
        const curDay = now.getDay(); // 0=Sun, 6=Sat
        const custName = (document.getElementById('posCustomerName')?.value || '').trim().toLowerCase();

        let totalSavings = 0;
        const matched = [];

        rules.forEach(r => {
            const target = String(r.target || '').trim().toLowerCase();
            if (r.type === 'bxgy') {
                const buyX = Math.max(1, parseInt(r.buyX) || 2);
                const freeY = Math.max(1, parseInt(r.freeY) || 1);
                const groupSize = buyX + freeY;
                cart.forEach(it => {
                    if (!it) return;
                    const matchItem = !target || String(it.name || '').toLowerCase().includes(target) || String(it.category || '').toLowerCase().includes(target);
                    const qty = parseInt(it.cartQty ?? it.qty ?? 1) || 1;
                    if (matchItem && qty >= groupSize) {
                        const freeUnits = Math.floor(qty / groupSize) * freeY;
                        const save = freeUnits * (parseFloat(it.price) || 0);
                        if (save > 0) {
                            totalSavings += save;
                            matched.push(`${r.title}: ${it.name} (ថែម ${freeUnits} = -${getERP().fUsd(save)})`);
                        }
                    }
                });
            } else if (r.type === 'bundle') {
                const bQty = Math.max(2, parseInt(r.buyX) || 3);
                const bPrice = Math.max(0, parseFloat(r.bundlePrice) || 5);
                cart.forEach(it => {
                    if (!it) return;
                    const matchItem = !target || String(it.name || '').toLowerCase().includes(target) || String(it.category || '').toLowerCase().includes(target);
                    const qty = parseInt(it.cartQty ?? it.qty ?? 1) || 1;
                    if (matchItem && qty >= bQty) {
                        const sets = Math.floor(qty / bQty);
                        const normalCost = sets * bQty * (parseFloat(it.price) || 0);
                        const save = Math.max(0, normalCost - (sets * bPrice));
                        if (save > 0) {
                            totalSavings += save;
                            matched.push(`${r.title}: ${it.name} ×${sets} ឈុត (-${getERP().fUsd(save)})`);
                        }
                    }
                });
            } else if (r.type === 'happy_hour') {
                const hStart = parseInt(r.startHour) || 14;
                const hEnd = parseInt(r.endHour) || 17;
                const weekendOnly = Boolean(r.weekendOnly);
                const dayOk = !weekendOnly || curDay === 0 || curDay === 6;
                const hrOk = curHour >= hStart && curHour < hEnd;
                if (dayOk && hrOk) {
                    const pct = Math.max(0, Math.min(90, parseFloat(r.discPct) || 10));
                    let eligibleSub = 0;
                    cart.forEach(it => {
                        if (!it) return;
                        const matchItem = !target || String(it.category || '').toLowerCase().includes(target) || String(it.name || '').toLowerCase().includes(target);
                        if (matchItem) eligibleSub += (parseFloat(it.price) || 0) * (parseInt(it.cartQty ?? it.qty ?? 1) || 1);
                    });
                    const save = eligibleSub * (pct / 100);
                    if (save > 0) {
                        totalSavings += save;
                        matched.push(`⏰ ${r.title} (-${pct}% = -${getERP().fUsd(save)})`);
                    }
                }
            } else if (r.type === 'price_book') {
                if (custName && target && custName.includes(target)) {
                    const pct = Math.max(0, Math.min(90, parseFloat(r.discPct) || 10));
                    const cartSub = cart.reduce((s, it) => s + (parseFloat(it.price) || 0) * (parseInt(it.cartQty ?? it.qty ?? 1) || 1), 0);
                    const save = cartSub * (pct / 100);
                    if (save > 0) {
                        totalSavings += save;
                        matched.push(`👑 ${r.title} (-${pct}% = -${getERP().fUsd(save)})`);
                    }
                }
            }
        });

        return { totalSavings: Number(totalSavings.toFixed(2)), matched };
    }

    window._erpApplyBestCartPromo = function () {
        const ERP = getERP();
        const { totalSavings, matched } = evaluateCartPromos();
        if (totalSavings <= 0) return ERP.toast('⚠️ កន្ត្រកបច្ចុប្បន្នមិនទាន់ត្រូវលក្ខខណ្ឌប្រូម៉ូសិនណាមួយទេ!', true);
        const dt = document.getElementById('posDiscountType');
        const di = document.getElementById('posDiscount');
        if (dt) dt.value = '$';
        if (di) di.value = totalSavings.toFixed(2);
        if (typeof window.renderCart === 'function') window.renderCart();
        ERP.toast(`🎁 បានអនុវត្តប្រូម៉ូសិន -${ERP.fUsd(totalSavings)} (${matched[0] || ''})!`);
    };

    function syncCartPromoBanner() {
        const ERP = getERP();
        const summaryBody = document.getElementById('cartSummaryBody');
        if (!ERP || !ERP.isOn('promoEngine') || !summaryBody) {
            const old = document.getElementById('skmErpPromoCartBanner');
            if (old) old.remove();
            return;
        }
        const { totalSavings, matched } = evaluateCartPromos();
        let ban = document.getElementById('skmErpPromoCartBanner');
        if (totalSavings <= 0) {
            if (ban) ban.remove();
            return;
        }
        if (!ban) {
            ban = document.createElement('div');
            ban.id = 'skmErpPromoCartBanner';
            ban.style.cssText = 'margin-bottom:8px; padding:7px 9px; border-radius:9px; background:rgba(245,158,11,0.14); border:1px dashed #f59e0b; font-size:11.5px; display:flex; align-items:center; justify-content:space-between; gap:6px;';
            summaryBody.insertBefore(ban, summaryBody.firstChild);
        }
        ban.innerHTML = `<div style="line-height:1.35;"><b style="color:#f59e0b;">🎁 ត្រូវប្រូម៉ូសិន៖ -${ERP.fUsd(totalSavings)}</b><div style="font-size:10.5px; opacity:0.9;">${ERP.esc(matched.join(' • '))}</div></div>
            <button type="button" class="btn btn-warning" style="padding:4px 8px; font-size:11px; white-space:nowrap;" onclick="window._erpApplyBestCartPromo()">✨ ដាក់បញ្ចុះ</button>`;
    }

    function hookPromoOnCart() {
        if (typeof window.renderCart === 'function' && !window.renderCart.__skmErpPromoHooked) {
            const origRC = window.renderCart;
            window.renderCart = function () {
                const res = origRC.apply(this, arguments);
                try { syncCartPromoBanner(); } catch (_) {}
                return res;
            };
            window.renderCart.__skmErpPromoHooked = true;
        }
    }

    window._erpAddPromoRule = function () {
        const ERP = getERP();
        const type = document.getElementById('erpPrType')?.value || 'bxgy';
        const title = (document.getElementById('erpPrTitle')?.value || '').trim();
        const target = (document.getElementById('erpPrTarget')?.value || '').trim();
        const buyX = parseInt(document.getElementById('erpPrBuyX')?.value) || 2;
        const freeY = parseInt(document.getElementById('erpPrFreeY')?.value) || 1;
        const bundlePrice = parseFloat(document.getElementById('erpPrBundlePrice')?.value) || 5;
        const discPct = parseFloat(document.getElementById('erpPrDiscPct')?.value) || 10;
        const startHour = parseInt(document.getElementById('erpPrStartHr')?.value) || 14;
        const endHour = parseInt(document.getElementById('erpPrEndHr')?.value) || 17;
        const weekendOnly = Boolean(document.getElementById('erpPrWeekend')?.checked);
        if (!title) return ERP.toast('⚠️ សូមដាក់ឈ្មោះប្រូម៉ូសិន!', true);

        const rules = getPromoRules();
        rules.unshift({ id: 'PR-' + Date.now(), type, title, target, buyX, freeY, bundlePrice, discPct, startHour, endHour, weekendOnly, active: true });
        savePromoRules(rules);
        ERP.toast(`🎁 បានបង្កើតប្រូម៉ូសិន "${title}" រួចរាល់!`);
        ERP.renderHub();
        syncCartPromoBanner();
    };
    window._erpTogglePromoRule = function (id) {
        const rules = getPromoRules();
        const r = rules.find(x => x && x.id === id);
        if (r) { r.active = r.active === false ? true : false; savePromoRules(rules); }
        getERP()?.renderHub(); syncCartPromoBanner();
    };
    window._erpDeletePromoRule = function (id) {
        savePromoRules(getPromoRules().filter(x => x && x.id !== id));
        getERP()?.renderHub(); syncCartPromoBanner();
    };

    function renderPromoEngineTab(body) {
        const ERP = getERP();
        const rules = getPromoRules();
        const cartEval = evaluateCartPromos();

        body.innerHTML = `
            <div class="skm-erp-card">
                <div style="font-weight:900; color:#f59e0b; margin-bottom:8px;">🎁 បង្កើតច្បាប់ប្រូម៉ូសិន &amp; Price Book ថ្មី (Buy X Get Y / Bundle / Happy Hour / VIP)</div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:8px; margin-bottom:8px;">
                    <select id="erpPrType" class="skm-erp-inp">
                        <option value="bxgy">🎁 ទិញ X ថែម Y (Buy X Get Y)</option>
                        <option value="bundle">📦 ទិញ X តម្លៃពិសេស $ (Bundle)</option>
                        <option value="happy_hour">⏰ Happy Hour / សៅរ៍-អាទិត្យ (%)</option>
                        <option value="price_book">👑 តម្លៃតាមក្រុមភ្ញៀវ (VIP/ម៉ូយដុំ %)</option>
                    </select>
                    <input type="text" id="erpPrTitle" class="skm-erp-inp" placeholder="ឈ្មោះ (ឧ. ទិញ ២ ថែម ១)">
                    <input type="text" id="erpPrTarget" class="skm-erp-inp" placeholder="ឈ្មោះទំនិញ/ប្រភេទ ឬ ពាក្យក្នុងឈ្មោះភ្ញៀវ (ទទេ=ទាំងអស់)">
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(120px,1fr)); gap:8px; margin-bottom:8px;">
                    <div><label style="font-size:10.5px; font-weight:800;">ទិញ (X)</label><input type="number" id="erpPrBuyX" class="skm-erp-inp" style="width:100%;" value="2" min="1"></div>
                    <div><label style="font-size:10.5px; font-weight:800;">ថែម (Y)</label><input type="number" id="erpPrFreeY" class="skm-erp-inp" style="width:100%;" value="1" min="1"></div>
                    <div><label style="font-size:10.5px; font-weight:800;">តម្លៃ Bundle ($)</label><input type="number" step="0.1" id="erpPrBundlePrice" class="skm-erp-inp" style="width:100%;" value="5"></div>
                    <div><label style="font-size:10.5px; font-weight:800;">បញ្ចុះ (%)</label><input type="number" id="erpPrDiscPct" class="skm-erp-inp" style="width:100%;" value="10"></div>
                    <div><label style="font-size:10.5px; font-weight:800;">ម៉ោងចាប់ផ្តើម</label><input type="number" id="erpPrStartHr" class="skm-erp-inp" style="width:100%;" value="14" min="0" max="23"></div>
                    <div><label style="font-size:10.5px; font-weight:800;">ដល់ម៉ោង</label><input type="number" id="erpPrEndHr" class="skm-erp-inp" style="width:100%;" value="17" min="1" max="24"></div>
                </div>
                <div class="skm-erp-row-bar">
                    <label style="font-size:12px; font-weight:700; display:flex; align-items:center; gap:6px; cursor:pointer;"><input type="checkbox" id="erpPrWeekend"> ប្រើតែថ្ងៃសៅរ៍-អាទិត្យ (Happy Hour)</label>
                    <button type="button" class="btn btn-primary" style="padding:6px 14px; font-size:12px;" onclick="window._erpAddPromoRule()">➕ បន្ថែមច្បាប់ប្រូម៉ូសិន</button>
                </div>
            </div>
            ${cartEval.totalSavings > 0 ? `<div class="skm-erp-card" style="border-left:4px solid #10b981;"><div class="skm-erp-row-bar"><div><b>🛒 កន្ត្រក POS បច្ចុប្បន្នត្រូវប្រូម៉ូសិន៖ -${ERP.fUsd(cartEval.totalSavings)}</b><div style="font-size:11.5px; color:var(--text-muted);">${ERP.esc(cartEval.matched.join(' • '))}</div></div><button type="button" class="btn btn-success" style="padding:5px 12px; font-size:12px;" onclick="window._erpApplyBestCartPromo()">✨ អនុវត្តភ្លាម</button></div></div>` : ''}
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>ឈ្មោះប្រូម៉ូសិន</th><th>ប្រភេទ &amp; លក្ខខណ្ឌ</th><th>គោលដៅ</th><th>ស្ថានភាព</th><th>សកម្មភាព</th></tr></thead>
                    <tbody>
                        ${rules.length === 0 ? `<tr><td colspan="5" style="text-align:center; padding:18px; color:var(--text-muted);">មិនទាន់មានច្បាប់ប្រូម៉ូសិនទេ</td></tr>` : rules.map(r => {
                            const desc = r.type === 'bxgy' ? `ទិញ ${r.buyX} ថែម ${r.freeY}`
                                : (r.type === 'bundle' ? `ទិញ ${r.buyX} = ${ERP.fUsd(r.bundlePrice)}`
                                : (r.type === 'happy_hour' ? `-${r.discPct}% (${r.startHour}:00–${r.endHour}:00${r.weekendOnly ? ' សៅរ៍-អាទិត្យ' : ''})`
                                : `ក្រុមភ្ញៀវ -${r.discPct}%`));
                            return `<tr>
                                <td><strong>${ERP.esc(r.title)}</strong></td>
                                <td><span class="skm-erp-pill amber">${desc}</span></td>
                                <td>${ERP.esc(r.target || 'គ្រប់ទំនិញ')}</td>
                                <td>${r.active !== false ? '<span class="skm-erp-pill green">ON</span>' : '<span class="skm-erp-pill red">OFF</span>'}</td>
                                <td>
                                    <button type="button" class="btn btn-outline" style="padding:3px 8px; font-size:11px;" onclick="window._erpTogglePromoRule('${ERP.escJs(r.id)}')">${r.active !== false ? 'បិទ' : 'បើក'}</button>
                                    <button type="button" class="btn btn-outline" style="padding:3px 7px; font-size:11px; color:#ef4444; margin-left:3px;" onclick="window._erpDeletePromoRule('${ERP.escJs(r.id)}')">🗑️</button>
                                </td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                </table>
            </div>`;
    }

    // =========================================================================
    // 4. 📄 QUOTATION -> CAMBODIA VAT 10% TAX INVOICE (SAP SD / ORACLE)
    // =========================================================================
    function getQuotes() {
        const ERP = getERP();
        const arr = ERP ? ERP.lsGet('quotations', []) : [];
        return Array.isArray(arr) ? arr : [];
    }
    function saveQuotes(arr) {
        const ERP = getERP();
        if (ERP) ERP.lsSet('quotations', (arr || []).slice(0, 150));
    }

    window._erpCreateQuoteFromCart = function () {
        const ERP = getERP();
        const cart = Array.isArray(window.cart) ? window.cart : [];
        if (!cart.length) return ERP.toast('⚠️ សូមជ្រើសទំនិញចូលកន្ត្រក POS ជាមុនសិន ដើម្បីបង្កើត Quotation!', true);
        const custName = (document.getElementById('erpQtCust')?.value || document.getElementById('posCustomerName')?.value || '').trim();
        const custPhone = (document.getElementById('erpQtPhone')?.value || document.getElementById('posCustomerPhone')?.value || '').trim();
        const custTin = (document.getElementById('erpQtTin')?.value || '').trim();
        const vatPct = document.getElementById('erpQtIncludeVat')?.checked ? (parseFloat(ERP.getCfg().vatRate) || 10) : 0;
        const validDays = Math.max(1, parseInt(document.getElementById('erpQtValidDays')?.value) || 7);
        const note = (document.getElementById('erpQtNote')?.value || '').trim();
        if (!custName) return ERP.toast('⚠️ សូមបញ្ចូលឈ្មោះក្រុមហ៊ុន ឬអតិថិជន!', true);

        const items = cart.map(it => ({
            id: it.id, name: it.name, unit: it.unit || '',
            qty: parseInt(it.cartQty ?? it.qty ?? 1) || 1,
            price: parseFloat(it.price) || 0, cost: parseFloat(it.cost) || 0
        }));
        const subtotal = items.reduce((s, x) => s + x.price * x.qty, 0);
        const vatAmt = Number((subtotal * (vatPct / 100)).toFixed(2));
        const grandTotal = Number((subtotal + vatAmt).toFixed(2));

        const list = getQuotes();
        list.unshift({
            id: 'QT-' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + String(Date.now()).slice(-3),
            ts: Date.now(), custName, custPhone, custTin, validDays,
            vatPct, subtotal: Number(subtotal.toFixed(2)), vatAmt, grandTotal,
            rate: getRate(), items, note, status: 'draft'
        });
        saveQuotes(list);
        ERP.toast(`📄 បានបង្កើតសម្រង់តម្លៃ Quotation ជូន "${custName}" (${ERP.fUsd(grandTotal)})!`);
        ERP.renderHub();
    };

    window._erpPrintFormalDoc = function (quoteObj, docType = 'quotation') {
        const ERP = getERP();
        const cfg = ERP.getCfg();
        const q = quoteObj;
        if (!q) return;
        const isTax = docType === 'tax_invoice';
        const shopTin = cfg.shopVattin || 'K001-000000000';
        const rate = parseFloat(q.rate) || getRate();
        const titleKm = isTax ? 'វិក្កយបត្រអាករ / TAX INVOICE' : 'សម្រង់តម្លៃ / QUOTATION';
        const totalRiel = Math.round((q.grandTotal || 0) * rate);
        const rCfg = (typeof window.getActiveReceiptConfig === 'function') ? window.getActiveReceiptConfig() : {};
        const docFont = Math.max(16, parseInt(rCfg.fontPx) || 18);
        const docTitle = Math.max(24, parseInt(rCfg.titlePx) || 26);

        const win = window.open('', '', 'width=860,height=920');
        if (!win) return ERP.toast('⚠️ សូមអនុញ្ញាតផ្ទាំង Popup ដើម្បីព្រីន A4!', true);
        win.document.write(`<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title>${titleKm} - ${q.id}</title>
            <link href="https://fonts.googleapis.com/css2?family=Battambang:wght@400;700&display=swap" rel="stylesheet">
            <style>
                @page { size: A4 portrait; margin: 12mm; }
                body { font-family:'Battambang',sans-serif; color:#0f172a; font-size:${docFont}px; line-height:1.55; max-width:780px; margin:0 auto; }
                .hdr { display:flex; justify-content:space-between; border-bottom:2px solid #0f172a; padding-bottom:10px; margin-bottom:12px; }
                .title { text-align:center; font-size:${docTitle}px; font-weight:900; margin:10px 0 14px; letter-spacing:0.5px; }
                table { width:100%; border-collapse:collapse; margin-top:10px; font-size:${docFont}px; }
                thead { display:table-header-group; }
                tr, .sigs { break-inside:avoid; page-break-inside:avoid; }
                th, td { border:1px solid #334155; padding:9px 10px; }
                th { background:#f1f5f9; font-weight:700; }
                .r { text-align:right; } .c { text-align:center; }
                .sigs { display:flex; justify-content:space-between; margin-top:46px; text-align:center; }
                .sigs div { width:38%; border-top:1px solid #334155; padding-top:6px; font-weight:700; }
            </style></head><body>
            <div class="hdr">
                <div>
                    <div style="font-size:18px; font-weight:900;">${ERP.esc(window.shopName || ERP.getBranch())}</div>
                    <div>លេខអត្តសញ្ញាណកម្មអាករ (VATTIN): <b>${ERP.esc(shopTin)}</b></div>
                    <div>ទូរស័ព្ទ: ${ERP.esc(window.shopPhone || '-')} • អាសយដ្ឋាន: ${ERP.esc(window.shopAddress || '-')}</div>
                </div>
                <div style="text-align:right;">
                    <div>លេខឯកសារ No: <b>${ERP.esc(q.id)}</b></div>
                    <div>កាលបរិច្ឆេទ Date: <b>${ERP.fDate(q.ts)}</b></div>
                    ${!isTax ? `<div>សុពលភាព Valid: <b>${q.validDays || 7} ថ្ងៃ</b></div>` : `<div>អត្រាប្តូរប្រាក់: <b>1$ = ${rate.toLocaleString()} ៛</b></div>`}
                </div>
            </div>
            <div class="title">${titleKm}</div>
            <div style="border:1px solid #cbd5e1; border-radius:6px; padding:8px 12px; margin-bottom:10px;">
                <div>អតិថិជន / Customer: <b>${ERP.esc(q.custName)}</b> ${q.custPhone ? `• ទូរស័ព្ទ: ${ERP.esc(q.custPhone)}` : ''}</div>
                ${q.custTin ? `<div>លេខអត្តសញ្ញាណកម្មអាករអតិថិជន (Customer VATTIN): <b>${ERP.esc(q.custTin)}</b></div>` : ''}
                ${q.note ? `<div>ចំណាំ / Note: ${ERP.esc(q.note)}</div>` : ''}
            </div>
            <table>
                <thead><tr><th class="c" style="width:7%;">ល.រ</th><th>បរិយាយមុខទំនិញ / Description</th><th class="c" style="width:12%;">ចំនួន Qty</th><th class="r" style="width:17%;">តម្លៃរាយ Unit</th><th class="r" style="width:19%;">សរុប Amount</th></tr></thead>
                <tbody>
                    ${(q.items || []).map((it, i) => `<tr><td class="c">${i + 1}</td><td>${ERP.esc(it.name)}</td><td class="c">${it.qty} ${ERP.esc(it.unit || '')}</td><td class="r">${ERP.fUsd(it.price)}</td><td class="r"><b>${ERP.fUsd(it.price * it.qty)}</b></td></tr>`).join('')}
                </tbody>
                <tfoot>
                    <tr><td colspan="4" class="r"><b>សរុបរង (Subtotal):</b></td><td class="r"><b>${ERP.fUsd(q.subtotal)}</b></td></tr>
                    ${(q.vatPct || 0) > 0 ? `<tr><td colspan="4" class="r"><b>អាករលើតម្លៃបន្ថែម VAT (${q.vatPct}%):</b></td><td class="r"><b>${ERP.fUsd(q.vatAmt)}</b></td></tr>` : ''}
                    <tr style="background:#f8fafc;"><td colspan="4" class="r" style="font-size:15px;"><b>សរុបរួមជាដុល្លារ (Grand Total USD):</b></td><td class="r" style="font-size:15px;"><b>${ERP.fUsd(q.grandTotal)}</b></td></tr>
                    <tr><td colspan="4" class="r"><b>សរុបរួមជារៀល (Total KHR @ ${rate.toLocaleString()}៛):</b></td><td class="r"><b>${totalRiel.toLocaleString()} ៛</b></td></tr>
                </tfoot>
            </table>
            <div class="sigs">
                <div>ហត្ថលេខាអ្នកទិញ / Customer Signature</div>
                <div>ហត្ថលេខាអ្នកលក់ / Authorized Signature</div>
            </div>
            <script>setTimeout(()=>window.print(), 400);<\/script>
        </body></html>`);
        win.document.close();
    };

    window._erpPrintQuoteById = function (qid, docType) {
        const q = getQuotes().find(x => x && x.id === qid);
        if (q) window._erpPrintFormalDoc(q, docType);
    };

    window._erpPrintLatestInvAsVat = function () {
        const ERP = getERP();
        const inv = (window.invoices || [])[0];
        if (!inv) return ERP.toast('⚠️ មិនទាន់មានវិក្កយបត្រលក់ទេ!', true);
        const vatPct = parseFloat(ERP.getCfg().vatRate) || 10;
        const tot = parseFloat(inv.totalAmount ?? inv.total ?? 0) || 0;
        const subtotal = Number((tot / (1 + vatPct / 100)).toFixed(2));
        const vatAmt = Number((tot - subtotal).toFixed(2));
        window._erpPrintFormalDoc({
            id: inv.id || inv.invoiceNo || 'INV',
            ts: ERP.getInvTs(inv) || Date.now(),
            custName: inv.customerName || inv.customer || 'អតិថិជនទូទៅ',
            custPhone: inv.customerPhone || inv.phone || '',
            custTin: '',
            vatPct, subtotal, vatAmt, grandTotal: tot, rate: getRate(),
            items: (inv.items || []).map(it => ({ name: it.name, unit: it.unit || '', qty: parseInt(it.cartQty ?? it.qty ?? 1) || 1, price: parseFloat(it.price) || 0 })),
            note: inv.note || ''
        }, 'tax_invoice');
    };

    window._erpConvertQuoteToInvoice = async function (qid) {
        const ERP = getERP();
        const list = getQuotes();
        const q = list.find(x => x && x.id === qid);
        if (!q) return;
        if (q.status === 'converted') return ERP.toast('✅ Quotation នេះបានបម្លែងជាវិក្កយបត្ររួចហើយ!');
        if (!window.confirm(`🔄 បម្លែង Quotation ${q.id} (${ERP.fUsd(q.grandTotal)}) ជាវិក្កយបត្រពិត & កាត់ស្តុកអូតូមែនទេ?`)) return;

        const br = ERP.getBranch();
        const newInvId = typeof window.generateInvoiceId === 'function' ? window.generateInvoiceId() : ('INV-' + Date.now());
        const invObj = {
            id: newInvId, invoiceNo: newInvId,
            customerName: q.custName, customerPhone: q.custPhone || '',
            totalAmount: q.grandTotal, total: q.grandTotal,
            paidUsd: 0, paidAmount: 0, status: 'unpaid',
            seller: window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'Admin',
            items: (q.items || []).map(it => ({ ...it, cartQty: it.qty })),
            note: `បម្លែងពី ${q.id}${q.vatPct ? ` (VAT ${q.vatPct}%)` : ''}`,
            timestamp: Date.now(), date: new Date().toLocaleString('km-KH')
        };

        if (!Array.isArray(window.invoices)) window.invoices = [];
        window.invoices.unshift(invObj);
        const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('invoices_pro') : `ks2_${br}_invoices_pro`;
        localStorage.setItem(invKey, JSON.stringify(window.invoices));

        // Deduct stock locally + Cloud
        const nowIso = new Date().toISOString();
        for (const it of (q.items || [])) {
            const p = (window.inventory || []).find(x => x && String(x.id) === String(it.id));
            if (p) {
                p.qty = Math.max(0, (parseFloat(p.qty) || 0) - (parseInt(it.qty) || 1));
                if (window.supabaseClient && navigator.onLine) {
                    try { await window.supabaseClient.from('pos_products').update({ qty: p.qty, updated_at: nowIso }).eq('id', String(p.id)).eq('branch_id', br); } catch (_) {}
                }
            }
        }
        const stockKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${br}_inv_pro`;
        localStorage.setItem(stockKey, JSON.stringify(window.inventory || []));

        if (window.supabaseClient && navigator.onLine) {
            try {
                await window.supabaseClient.from('pos_orders').upsert([{
                    id: newInvId, branch_id: br, customer_name: invObj.customerName, customer_phone: invObj.customerPhone,
                    total_amount: invObj.totalAmount, paid_amount: 0, status: 'unpaid',
                    seller: invObj.seller, order_data: invObj.items, note: invObj.note, timestamp: invObj.timestamp
                }], { onConflict: 'id' });
            } catch (_) {}
        }
        if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
        if (typeof window.renderUnpaid === 'function') window.renderUnpaid();
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();

        q.status = 'converted';
        q.convertedInvId = newInvId;
        saveQuotes(list);
        ERP.toast(`✅ បានបម្លែង ${q.id} ➔ វិក្កយបត្រ ${newInvId} & កាត់ស្តុកជោគជ័យ!`);
        ERP.renderHub();
    };

    window._erpDeleteQuote = function (qid) {
        saveQuotes(getQuotes().filter(x => x && x.id !== qid));
        getERP()?.renderHub();
    };

    function renderQuoteVatTab(body) {
        const ERP = getERP();
        const quotes = getQuotes();
        const cartCnt = Array.isArray(window.cart) ? window.cart.length : 0;
        const vatRate = parseFloat(ERP.getCfg().vatRate) || 10;

        body.innerHTML = `
            <div class="skm-erp-card">
                <div style="font-weight:900; color:#38bdf8; margin-bottom:8px;">📄 បង្កើតសម្រង់តម្លៃ (Quotation) ពីកន្ត្រក POS បច្ចុប្បន្ន (${cartCnt} មុខក្នុងកន្ត្រក)</div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:8px; margin-bottom:8px;">
                    <input type="text" id="erpQtCust" class="skm-erp-inp" placeholder="ឈ្មោះក្រុមហ៊ុន/អតិថិជន *" value="${ERP.esc(document.getElementById('posCustomerName')?.value || '')}">
                    <input type="text" id="erpQtPhone" class="skm-erp-inp" placeholder="លេខទូរស័ព្ទ" value="${ERP.esc(document.getElementById('posCustomerPhone')?.value || '')}">
                    <input type="text" id="erpQtTin" class="skm-erp-inp" placeholder="លេខ VATTIN អតិថិជន (បើមាន)">
                    <input type="number" id="erpQtValidDays" class="skm-erp-inp" value="7" min="1" title="សុពលភាព (ថ្ងៃ)">
                    <input type="text" id="erpQtNote" class="skm-erp-inp" placeholder="លក្ខខណ្ឌទូទាត់ / ចំណាំ...">
                </div>
                <div class="skm-erp-row-bar">
                    <label style="font-size:12px; font-weight:700; display:flex; align-items:center; gap:6px; cursor:pointer;">
                        <input type="checkbox" id="erpQtIncludeVat" checked> បូកពន្ធអាករ VAT ${vatRate}% (ទម្រង់ពន្ធដារកម្ពុជា)
                    </label>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="btn btn-primary" style="padding:6px 14px; font-size:12px;" onclick="window._erpCreateQuoteFromCart()">📄 បង្កើត Quotation ពីកន្ត្រក</button>
                        <button type="button" class="btn btn-outline" style="padding:6px 12px; font-size:12px; border-color:#8b5cf6; color:#a78bfa;" onclick="window._erpPrintLatestInvAsVat()">🖨️ ព្រីនបុងចុងក្រោយជា Tax Invoice A4</button>
                    </div>
                </div>
            </div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>លេខ Quotation</th><th>អតិថិជន</th><th>សរុប (រួម VAT)</th><th>ស្ថានភាព</th><th>សកម្មភាព</th></tr></thead>
                    <tbody>
                        ${quotes.length === 0 ? `<tr><td colspan="5" style="text-align:center; padding:18px; color:var(--text-muted);">មិនទាន់មានសម្រង់តម្លៃទេ — សូមដាក់ទំនិញចូលកន្ត្រក POS រួចចុចបង្កើតខាងលើ</td></tr>` : quotes.map(q => `
                            <tr>
                                <td><strong>${ERP.esc(q.id)}</strong><div style="font-size:10.5px; color:var(--text-muted);">${ERP.fDate(q.ts)} • ${(q.items || []).length} មុខ</div></td>
                                <td><strong>${ERP.esc(q.custName)}</strong><div style="font-size:10.5px; color:var(--text-muted);">${ERP.esc(q.custPhone || '-')}</div></td>
                                <td><strong style="color:#10b981;">${ERP.fUsd(q.grandTotal)}</strong>${q.vatPct ? `<div style="font-size:10.5px; color:var(--text-muted);">រួម VAT ${q.vatPct}%</div>` : ''}</td>
                                <td>${q.status === 'converted' ? `<span class="skm-erp-pill green">✅ ${ERP.esc(q.convertedInvId || 'បម្លែងរួច')}</span>` : '<span class="skm-erp-pill blue">📄 សម្រង់តម្លៃ</span>'}</td>
                                <td style="display:flex; gap:4px; flex-wrap:wrap;">
                                    <button type="button" class="btn btn-outline" style="padding:3px 7px; font-size:11px;" onclick="window._erpPrintQuoteById('${ERP.escJs(q.id)}','quotation')">🖨️ Quote</button>
                                    <button type="button" class="btn btn-outline" style="padding:3px 7px; font-size:11px; border-color:#8b5cf6; color:#a78bfa;" onclick="window._erpPrintQuoteById('${ERP.escJs(q.id)}','tax_invoice')">🏛️ VAT A4</button>
                                    ${q.status !== 'converted' ? `<button type="button" class="btn btn-success" style="padding:3px 8px; font-size:11px;" onclick="window._erpConvertQuoteToInvoice('${ERP.escJs(q.id)}')">🔄 បម្លែងជាបុង</button>` : ''}
                                    <button type="button" class="btn btn-outline" style="padding:3px 6px; font-size:11px; color:#ef4444;" onclick="window._erpDeleteQuote('${ERP.escJs(q.id)}')">🗑️</button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>`;
    }

    // =========================================================================
    // 5. 🔔 WIN-BACK INACTIVE CUSTOMERS & PHARMACY REFILL CRM (ORACLE CX)
    // =========================================================================
    function getRefills() {
        const ERP = getERP();
        const arr = ERP ? ERP.lsGet('crm_refills', []) : [];
        return Array.isArray(arr) ? arr : [];
    }
    function saveRefills(arr) {
        const ERP = getERP();
        if (ERP) ERP.lsSet('crm_refills', (arr || []).slice(0, 250));
    }

    function computeWinBackData() {
        const ERP = getERP();
        const inactiveDays = Math.max(7, parseInt(ERP.getCfg().winBackDays) || 30);
        const now = Date.now();
        const map = new Map();

        (window.invoices || []).forEach(o => {
            if (!o) return;
            const name = String(o.customerName || o.customer || '').trim();
            if (!name || name === 'អតិថិជនទូទៅ' || name.toLowerCase() === 'walk-in') return;
            const key = name.toLowerCase();
            const ts = ERP.getInvTs(o) || 0;
            const tot = Math.max(0, parseFloat(o.totalAmount ?? o.total ?? 0) || 0);
            if (!map.has(key)) map.set(key, { name, phone: o.customerPhone || o.phone || '', lastTs: 0, orders: 0, totalSpend: 0, lastItem: '' });
            const c = map.get(key);
            c.orders++; c.totalSpend += tot;
            if (!c.phone && (o.customerPhone || o.phone)) c.phone = o.customerPhone || o.phone;
            if (ts > c.lastTs) {
                c.lastTs = ts;
                c.lastItem = (o.items && o.items[0] && o.items[0].name) ? o.items[0].name : '';
            }
        });

        const inactive = Array.from(map.values())
            .map(c => ({ ...c, daysAgo: c.lastTs ? Math.floor((now - c.lastTs) / 86400000) : 999 }))
            .filter(c => c.daysAgo >= inactiveDays)
            .sort((a, b) => b.totalSpend - a.totalSpend);

        const refills = getRefills().map(r => {
            const nextMs = (r.startTs || now) + ((parseInt(r.cycleDays) || 30) * 86400000);
            const daysLeft = Math.ceil((nextMs - now) / 86400000);
            return { ...r, nextMs, daysLeft };
        }).sort((a, b) => a.daysLeft - b.daysLeft);

        const dueRefills = refills.filter(r => r.daysLeft <= 3).length;
        return { inactiveDays, inactive, refills, dueRefills };
    }

    window._erpAddRefill = function () {
        const ERP = getERP();
        const name = (document.getElementById('erpRfName')?.value || '').trim();
        const phone = (document.getElementById('erpRfPhone')?.value || '').trim();
        const item = (document.getElementById('erpRfItem')?.value || '').trim();
        const cycleDays = Math.max(1, parseInt(document.getElementById('erpRfDays')?.value) || 30);
        if (!name || !item) return ERP.toast('⚠️ សូមបញ្ចូលឈ្មោះអតិថិជន និងឈ្មោះថ្នាំ/ទំនិញ!', true);
        const list = getRefills();
        list.unshift({ id: 'RF-' + Date.now(), name, phone, item, cycleDays, startTs: Date.now() });
        saveRefills(list);
        ERP.toast(`🔔 បានកត់ត្រាវដ្តរំលឹក "${item}" ជូន ${name} (រៀងរាល់ ${cycleDays} ថ្ងៃ)!`);
        ERP.renderHub(); ERP.syncEntryButtons();
    };
    window._erpResetRefillCycle = function (id) {
        const list = getRefills();
        const r = list.find(x => x && x.id === id);
        if (r) { r.startTs = Date.now(); saveRefills(list); }
        getERP()?.toast('✅ បានចាប់ផ្តើមវដ្តថ្មី (Reset) ជោគជ័យ!');
        getERP()?.renderHub(); getERP()?.syncEntryButtons();
    };
    window._erpDeleteRefill = function (id) {
        saveRefills(getRefills().filter(x => x && x.id !== id));
        getERP()?.renderHub(); getERP()?.syncEntryButtons();
    };
    window._erpCopyCrmMsg = function (name, item, mode) {
        const ERP = getERP();
        const shop = window.shopName || ERP.getBranch();
        const txt = mode === 'refill'
            ? `សួស្តីបង ${name}! ពី ${shop} 🙏 ជិតដល់ថ្ងៃទិញថ្នាំ/ទំនិញ "${item}" បន្ថែមហើយ។ បើបងត្រូវការរៀបចំទុក ឬដឹកជញ្ជូនជូន អាចឆ្លើយតបសារនេះបានភ្លាមណាបង!`
            : `សួស្តីបង ${name}! ពី ${shop} 🙏 ខានជួបបងយូរហើយ! ពេលនេះហាងមានទំនិញថ្មីៗ និងការបញ្ចុះតម្លៃពិសេសជូនអតិថិជនចាស់ សូមអញ្ជើញមកគាំទ្រវិញណាបង!`;
        if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
        ERP.toast(`📋 បាន Copy សារសួរសុខទុក្ខជូន "${name}" រួចរាល់!`);
    };
    window._erpSendRefillTelegram = async function () {
        const ERP = getERP();
        const { refills, inactive } = computeWinBackData();
        const due = refills.filter(r => r.daysLeft <= 3);
        const lines = [
            `🔔 <b>បញ្ជីតាមដានភ្ញៀវ &amp; ថ្ងៃអស់ថ្នាំ CRM (${ERP.esc(window.shopName || ERP.getBranch())})</b>`,
            `💊 ជិត/ដល់ថ្ងៃទិញថ្នាំថែម៖ <b>${due.length} នាក់</b> • 👋 ភ្ញៀវចាស់បាត់មុខ៖ <b>${inactive.length} នាក់</b>`,
            `──────────────`,
            ...due.slice(0, 10).map((r, i) => `${i + 1}. <b>${ERP.esc(r.name)}</b> (${ERP.esc(r.phone || '-')}) — ${ERP.esc(r.item)} (${r.daysLeft <= 0 ? '🔴 ដល់ថ្ងៃហើយ' : `🟡 សល់ ${r.daysLeft} ថ្ងៃ`})`)
        ];
        const ok = await ERP.sendTelegram(lines.join('\n'));
        if (ok) ERP.toast('📲 ផ្ញើបញ្ជីរំលឹក CRM ចូល Telegram ជោគជ័យ!');
    };

    function renderWinBackCrmTab(body) {
        const ERP = getERP();
        const { inactiveDays, inactive, refills, dueRefills } = computeWinBackData();

        body.innerHTML = `
            <div class="skm-erp-kpis">
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">💊 ជិត/ដល់ថ្ងៃទិញថ្នាំថែម</div><div class="skm-erp-kpi-val" style="color:${dueRefills > 0 ? '#ef4444' : '#10b981'};">${dueRefills} នាក់</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">👋 ភ្ញៀវចាស់បាត់មុខ (≥${inactiveDays} ថ្ងៃ)</div><div class="skm-erp-kpi-val" style="color:#f59e0b;">${inactive.length} នាក់</div></div>
                <div class="skm-erp-kpi"><div class="skm-erp-kpi-lbl">📋 វដ្តតាមដានសរុប</div><div class="skm-erp-kpi-val" style="color:#38bdf8;">${refills.length} នាក់</div></div>
            </div>
            <div class="skm-erp-card">
                <div style="font-weight:900; color:#10b981; margin-bottom:8px;">💊 កត់ត្រាវដ្តរំលឹកទិញថ្នាំ / ទំនិញប្រចាំខែ (Refill Reminder)</div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:8px; margin-bottom:8px;">
                    <input type="text" id="erpRfName" class="skm-erp-inp" placeholder="ឈ្មោះអតិថិជន *">
                    <input type="text" id="erpRfPhone" class="skm-erp-inp" placeholder="លេខទូរស័ព្ទ">
                    <input type="text" id="erpRfItem" class="skm-erp-inp" placeholder="ឈ្មោះថ្នាំ / ទំនិញប្រចាំ *">
                    <input type="number" id="erpRfDays" class="skm-erp-inp" value="30" min="1" title="ចំនួនថ្ងៃត្រូវទិញម្តង">
                </div>
                <div class="skm-erp-row-bar">
                    <span style="font-size:11.5px; color:var(--text-muted);">ប្រព័ន្ធនឹងដាស់តឿនមុន ៣ ថ្ងៃ ដើម្បីហាងផ្ញើសារសួរសុខទុក្ខ/រៀបចំថ្នាំជូនភ្ញៀវ</span>
                    <div style="display:flex; gap:6px;">
                        <button type="button" class="btn btn-primary" style="padding:6px 13px; font-size:12px;" onclick="window._erpAddRefill()">➕ បន្ថែមរំលឹក</button>
                        <button type="button" class="btn btn-outline" style="padding:6px 11px; font-size:12px; border-color:#0284c7; color:#38bdf8;" onclick="window._erpSendRefillTelegram()">📲 Telegram</button>
                    </div>
                </div>
            </div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>អតិថិជន / ទូរស័ព្ទ</th><th>ថ្នាំ / ទំនិញប្រចាំ</th><th>ថ្ងៃត្រូវទិញថែម</th><th>ស្ថានភាព</th><th>សកម្មភាព</th></tr></thead>
                    <tbody>
                        ${refills.length === 0 ? `<tr><td colspan="5" style="text-align:center; padding:14px; color:var(--text-muted);">មិនទាន់មានកាលវិភាគរំលឹកទិញថ្នាំទេ</td></tr>` : refills.map(r => `
                            <tr>
                                <td><strong>${ERP.esc(r.name)}</strong><div style="font-size:11px; color:var(--text-muted);">${ERP.esc(r.phone || '-')}</div></td>
                                <td>${ERP.esc(r.item)} <small>(${r.cycleDays} ថ្ងៃ)</small></td>
                                <td>${ERP.fDate(r.nextMs)}</td>
                                <td>${r.daysLeft <= 0 ? `<span class="skm-erp-pill red">🔴 ដល់ថ្ងៃ (${Math.abs(r.daysLeft)} ថ្ងៃ)</span>` : (r.daysLeft <= 3 ? `<span class="skm-erp-pill amber">🟡 សល់ ${r.daysLeft} ថ្ងៃ</span>` : `<span class="skm-erp-pill green">🟢 សល់ ${r.daysLeft} ថ្ងៃ</span>`)}</td>
                                <td style="display:flex; gap:4px; flex-wrap:wrap;">
                                    <button type="button" class="btn btn-outline" style="padding:3px 7px; font-size:11px;" onclick="window._erpCopyCrmMsg('${ERP.escJs(r.name)}','${ERP.escJs(r.item)}','refill')">📋 Copy សារ</button>
                                    <button type="button" class="btn btn-success" style="padding:3px 7px; font-size:11px;" onclick="window._erpResetRefillCycle('${ERP.escJs(r.id)}')">✅ ទិញរួច</button>
                                    <button type="button" class="btn btn-outline" style="padding:3px 6px; font-size:11px; color:#ef4444;" onclick="window._erpDeleteRefill('${ERP.escJs(r.id)}')">🗑️</button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
            <div style="font-weight:900; color:#f59e0b; font-size:13px; margin-top:4px;">👋 អតិថិជនចាស់ដែលបាត់មុខ ≥ ${inactiveDays} ថ្ងៃ (Win-Back VIP)</div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>អតិថិជន</th><th>ធ្លាប់ទិញសរុប</th><th>ទិញចុងក្រោយ</th><th>សកម្មភាព</th></tr></thead>
                    <tbody>
                        ${inactive.length === 0 ? `<tr><td colspan="4" style="text-align:center; padding:14px; color:#10b981;">✅ គ្មានអតិថិជនប្រចាំណាបាត់មុខលើស ${inactiveDays} ថ្ងៃទេ!</td></tr>` : inactive.slice(0, 40).map(c => `
                            <tr>
                                <td><strong>${ERP.esc(c.name)}</strong><div style="font-size:11px; color:var(--text-muted);">${ERP.esc(c.phone || '-')}${c.lastItem ? ' • ចូលចិត្ត: ' + ERP.esc(c.lastItem) : ''}</div></td>
                                <td><strong style="color:#10b981;">${ERP.fUsd(c.totalSpend)}</strong> (${c.orders} ដង)</td>
                                <td><span class="skm-erp-pill amber">បាត់មុខ ${c.daysAgo} ថ្ងៃ</span></td>
                                <td><button type="button" class="btn btn-outline" style="padding:3px 8px; font-size:11px;" onclick="window._erpCopyCrmMsg('${ERP.escJs(c.name)}','${ERP.escJs(c.lastItem)}','winback')">📋 Copy សារហៅមកវិញ</button></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>`;
    }

    // =========================================================================
    // 6. 🔄 SMART ABC WEEKLY CYCLE COUNT (SAP WM)
    // =========================================================================
    function getCycleMeta() {
        const ERP = getERP();
        const obj = ERP ? ERP.lsGet('cycle_count_meta', { lastCounted: {}, logs: [] }) : { lastCounted: {}, logs: [] };
        return { lastCounted: obj.lastCounted || {}, logs: Array.isArray(obj.logs) ? obj.logs : [] };
    }
    function saveCycleMeta(obj) {
        const ERP = getERP();
        if (ERP) ERP.lsSet('cycle_count_meta', obj);
    }

    let currentCycleBatch = [];

    function generateSmartCycleBatch() {
        const ERP = getERP();
        const batchSize = Math.max(5, Math.min(50, parseInt(ERP.getCfg().cycleBatchSize) || 10));
        const meta = getCycleMeta();
        const revMap = new Map();
        const cutoff = Date.now() - 60 * 86400000;

        (window.invoices || []).forEach(o => {
            if (!o) return;
            const ts = ERP.getInvTs(o);
            if (ts && ts < cutoff) return;
            (o.items || []).forEach(it => {
                if (!it || !it.id) return;
                const id = String(it.id);
                revMap.set(id, (revMap.get(id) || 0) + (parseFloat(it.price) || 0) * (parseFloat(it.cartQty ?? it.qty ?? 1) || 1));
            });
        });

        const scored = (window.inventory || []).filter(p => p && p.name).map(p => {
            const id = String(p.id);
            const rev = revMap.get(id) || 0;
            const lastTs = meta.lastCounted[id] || 0;
            const daysSinceCount = lastTs ? Math.floor((Date.now() - lastTs) / 86400000) : 999;
            return { p, rev, lastTs, daysSinceCount, score: (daysSinceCount >= 7 ? 1000000 : 0) + rev };
        }).sort((a, b) => b.score - a.score);

        currentCycleBatch = scored.slice(0, batchSize).map(x => ({
            id: String(x.p.id), name: x.p.name, code: x.p.customId || x.p.id,
            sysQty: parseFloat(x.p.qty) || 0, cost: parseFloat(x.p.cost) || 0,
            rev: x.rev, daysSinceCount: x.daysSinceCount, countedQty: ''
        }));
    }

    window._erpRegenCycleBatch = function () { generateSmartCycleBatch(); getERP()?.renderHub(); };
    window._erpUpdateCycleInput = function (idx, val) {
        if (currentCycleBatch[idx]) currentCycleBatch[idx].countedQty = val;
        const row = currentCycleBatch[idx];
        const diffEl = document.getElementById(`erpCcDiff_${idx}`);
        if (diffEl && row) {
            if (val === '' || val === null) { diffEl.innerHTML = '<span style="color:var(--text-muted);">-</span>'; return; }
            const d = (parseFloat(val) || 0) - row.sysQty;
            diffEl.innerHTML = Math.abs(d) < 0.001
                ? '<span class="skm-erp-pill green">✅ ស្មើ</span>'
                : `<span class="skm-erp-pill ${d < 0 ? 'red' : 'amber'}">${d > 0 ? '+' : ''}${d} (${getERP().fUsd(d * row.cost)})</span>`;
        }
    };

    window._erpPostCycleCount = async function () {
        const ERP = getERP();
        const counted = currentCycleBatch.filter(x => x.countedQty !== '' && x.countedQty !== null && !isNaN(parseFloat(x.countedQty)));
        if (!counted.length) return ERP.toast('⚠️ សូមបញ្ចូលចំនួនរាប់ពិតយ៉ាងតិច ១ មុខ!', true);

        const br = ERP.getBranch();
        const now = Date.now();
        const nowIso = new Date().toISOString();
        const meta = getCycleMeta();
        let adjCount = 0, netValueDiff = 0;
        const diffLines = [];

        for (const item of counted) {
            const actual = Math.max(0, parseFloat(item.countedQty) || 0);
            const diff = actual - item.sysQty;
            meta.lastCounted[item.id] = now;
            if (Math.abs(diff) >= 0.001) {
                adjCount++;
                const valDiff = diff * item.cost;
                netValueDiff += valDiff;
                diffLines.push(`• ${ERP.esc(item.name)}: ប្រព័ន្ធ ${item.sysQty} ➔ រាប់ពិត ${actual} (${diff > 0 ? '+' : ''}${diff} | ${ERP.fUsd(valDiff)})`);
                const prod = (window.inventory || []).find(p => p && String(p.id) === item.id);
                if (prod) {
                    prod.qty = actual;
                    if (window.supabaseClient && navigator.onLine) {
                        try { await window.supabaseClient.from('pos_products').update({ qty: actual, updated_at: nowIso }).eq('id', item.id).eq('branch_id', br); } catch (_) {}
                    }
                    if (typeof window.logAction === 'function') window.logAction('update', prod.name, diff, `រាប់ស្តុកវិលជុំ Cycle Count (${item.sysQty}➔${actual})`, window.activeUser);
                }
            }
        }

        meta.logs.unshift({ id: 'CC-' + now, ts: now, checked: counted.length, adjusted: adjCount, netValueDiff: Number(netValueDiff.toFixed(2)), staff: window.activeUser?.fullName || 'Admin' });
        meta.logs = meta.logs.slice(0, 60);
        saveCycleMeta(meta);

        const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${br}_inv_pro`;
        localStorage.setItem(invKey, JSON.stringify(window.inventory || []));
        if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();

        if (adjCount > 0) {
            ERP.sendTelegram(`🔄 <b>រាប់ស្តុកវិលជុំប្រចាំសប្តាហ៍ (ABC Cycle Count)</b>\n🏪 ${ERP.esc(window.shopName || br)} • រាប់ ${counted.length} មុខ (កែតម្រូវ ${adjCount} មុខ)\n💰 តម្លៃលើស/បាត់សរុប៖ <b>${netValueDiff >= 0 ? '+' : '-'}${ERP.fUsd(Math.abs(netValueDiff))}</b>\n${diffLines.slice(0, 12).join('\n')}`).catch(() => {});
        }
        ERP.toast(`✅ បានបញ្ចប់រាប់ស្តុក ${counted.length} មុខ (កែតម្រូវ ${adjCount} មុខ & Sync Cloud)!`);
        generateSmartCycleBatch();
        ERP.renderHub();
    };

    function renderCycleCountTab(body) {
        const ERP = getERP();
        if (!currentCycleBatch.length) generateSmartCycleBatch();
        const meta = getCycleMeta();

        body.innerHTML = `
            <div class="skm-erp-row-bar">
                <div style="font-size:12.5px; font-weight:800; color:#10b981;">🔄 ប្រព័ន្ធរើសទំនិញថ្នាក់ A (លក់ដាច់បំផុត) ចំនួន ${currentCycleBatch.length} មុខសម្រាប់រាប់វិលជុំសប្តាហ៍នេះ — មិនបាច់បិទហាងរាប់ទាំងអស់ទេ!</div>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-outline" style="padding:5px 11px; font-size:12px;" onclick="window._erpRegenCycleBatch()">🔀 រើសឈុតថ្មី</button>
                    <button type="button" class="btn btn-success" style="padding:5px 14px; font-size:12px;" onclick="window._erpPostCycleCount()">✅ បញ្ជាក់ &amp; កែតម្រូវស្តុក</button>
                </div>
            </div>
            <div class="skm-erp-tbl-wrap">
                <table class="skm-erp-tbl">
                    <thead><tr><th>#</th><th>ឈ្មោះទំនិញ (Top Class A)</th><th>ស្តុកក្នុងប្រព័ន្ធ</th><th>ចំនួនរាប់ពិត</th><th>លើស / បាត់</th></tr></thead>
                    <tbody>
                        ${currentCycleBatch.length === 0 ? `<tr><td colspan="5" style="text-align:center; padding:18px; color:var(--text-muted);">គ្មានទំនិញក្នុងស្តុកទេ</td></tr>` : currentCycleBatch.map((it, i) => `
                            <tr>
                                <td><b>${i + 1}</b></td>
                                <td><strong>${ERP.esc(it.name)}</strong><div style="font-size:10.5px; color:var(--text-muted);">[${ERP.esc(it.code)}] • ដើម ${ERP.fUsd(it.cost)} • ${it.daysSinceCount >= 999 ? 'មិនទាន់ធ្លាប់រាប់' : `រាប់ ${it.daysSinceCount} ថ្ងៃមុន`}</div></td>
                                <td><strong>${it.sysQty}</strong></td>
                                <td><input type="number" min="0" step="1" class="skm-erp-inp" style="width:92px; text-align:center;" value="${it.countedQty}" placeholder="រាប់ពិត..." oninput="window._erpUpdateCycleInput(${i}, this.value)"></td>
                                <td id="erpCcDiff_${i}"><span style="color:var(--text-muted);">-</span></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
            ${meta.logs.length > 0 ? `<div style="font-size:11.5px; color:var(--text-muted);">📜 រាប់ចុងក្រោយ៖ ${ERP.fDate(meta.logs[0].ts)} ដោយ <b>${ERP.esc(meta.logs[0].staff)}</b> (${meta.logs[0].checked} មុខ • កែ ${meta.logs[0].adjusted} មុខ • លំអៀង ${ERP.fUsd(meta.logs[0].netValueDiff)})</div>` : ''}`;
    }

    // =========================================================================
    // REGISTER ALL 6 PACK-E TABS INTO ERP HUB
    // =========================================================================
    function register() {
        const ERP = getERP();
        if (!ERP) return setTimeout(register, 150);

        ERP.registerTab({ id: 'blind_close',  flag: 'blindClose',  order: 25, icon: '🙈', label: 'បិទវេនបិទភ្នែក',     render: renderBlindCloseTab });
        ERP.registerTab({ id: 'bank_recon',   flag: 'bankRecon',   order: 35, icon: '🏦', label: 'ផ្ទៀងធនាគារ/KHQR',   getBadge: () => ERP.isOn('bankRecon') ? computeBankRecon().unverifiedBankCnt : 0, render: renderBankReconTab });
        ERP.registerTab({ id: 'promo_engine', flag: 'promoEngine', order: 45, icon: '🎁', label: 'ប្រូម៉ូសិន & VIP',    render: renderPromoEngineTab });
        ERP.registerTab({ id: 'quote_vat',    flag: 'quoteVat',    order: 55, icon: '📄', label: 'Quotation & VAT 10%', render: renderQuoteVatTab });
        ERP.registerTab({ id: 'winback_crm',  flag: 'winBackCrm',  order: 65, icon: '🔔', label: 'រំលឹកភ្ញៀវ & ថ្នាំ',   getBadge: () => ERP.isOn('winBackCrm') ? computeWinBackData().dueRefills : 0, render: renderWinBackCrmTab });
        ERP.registerTab({ id: 'cycle_count',  flag: 'cycleCount',  order: 95, icon: '🔄', label: 'រាប់ស្តុកវិលជុំ ABC', render: renderCycleCountTab });

        ERP.registerBadgeProvider(() => {
            let b = 0;
            if (ERP.isOn('winBackCrm')) b += computeWinBackData().dueRefills;
            return b;
        });

        injectCheckoutChannelPicker();
        hookCheckoutPaymentChannel();
        hookPromoOnCart();
        setTimeout(() => { injectCheckoutChannelPicker(); hookCheckoutPaymentChannel(); hookPromoOnCart(); syncCartPromoBanner(); }, 1200);
        ERP.syncEntryButtons();
    }

    register();
})();
