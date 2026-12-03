/**
 * ============================================================================
 * SKM INTEGRATE POS — MASTER PACK 3: SKM SAAS MASTER PORTAL (v12.42)
 * File: skm_sys_saas_portal.js (Lazy Loaded ONLY when saasMasterPortal is verified ON in Tab 11)
 *
 * Module:
 *   8. saasMasterPortal : 👑 Auto-Onboarding, License Key Generator, Expiring Radar & Renewal Billing
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_MV_PACK3_READY__) return;
    window.__SKM_MV_PACK3_READY__ = true;

    function getMV() { return window.SKM_MASTER; }
    let cloudLicenses = [];
    let cloudLoadedOnce = false;

    async function fetchCloudLicenses() {
        const MV = getMV();
        if (window.supabaseClient && navigator.onLine) {
            try {
                const { data, error } = await window.supabaseClient
                    .from('branch_licenses')
                    .select('*')
                    .order('expires_at', { ascending: true });
                if (!error && Array.isArray(data)) {
                    cloudLicenses = data;
                    cloudLoadedOnce = true;
                    MV.lsSet('saas_licenses_cache', data);
                    return data;
                }
            } catch (e) { console.warn('SaaS fetch warning:', e); }
        }
        cloudLicenses = MV.lsGet('saas_licenses_cache', []);
        return cloudLicenses;
    }

    function genKey(branchCode) {
        const clean = String(branchCode || 'SHOP').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        const rnd = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        return `SKM-${clean}-${rnd}`;
    }

    function renderSaasPortalTab(box) {
        const MV = getMV();
        if (!cloudLoadedOnce) {
            cloudLoadedOnce = true;
            fetchCloudLicenses().then(() => MV.renderHub());
        }
        const list = cloudLicenses.length ? cloudLicenses : MV.lsGet('saas_licenses_cache', []);
        const metaMap = MV.lsGet('saas_branch_meta', {});
        const now = Date.now();
        let activeCnt = 0, soonCnt = 0, expCnt = 0, estMrr = 0;

        list.forEach(r => {
            const expMs = r.expires_at ? new Date(r.expires_at).getTime() : 0;
            const days = Math.ceil((expMs - now) / 86400000);
            const meta = metaMap[r.branch_id] || {};
            const price = Number(meta.monthlyUsd) || 16;
            if (r.is_active === false || days <= 0) expCnt++;
            else {
                activeCnt++;
                estMrr += price;
                if (days <= 7) soonCnt++;
            }
        });

        box.innerHTML = `
            <div class="skm-mv-kpis">
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">🏪 អតិថិជនជួលប្រព័ន្ធសរុប</div><div class="skm-mv-kpi-val" style="color:#38bdf8;">${list.length} ហាង</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">✅ កំពុងដំណើរការ (Active)</div><div class="skm-mv-kpi-val" style="color:#10b981;">${activeCnt} ហាង</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">⚠️ ជិតផុតកំណត់ (≤ ៧ ថ្ងៃ)</div><div class="skm-mv-kpi-val" style="color:#f59e0b;">${soonCnt} ហាង</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">❌ ផុតកំណត់ / ចាក់សោ</div><div class="skm-mv-kpi-val" style="color:#ef4444;">${expCnt} ហាង</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">💵 ចំណូលប្រចាំខែប៉ាន់ស្មាន (MRR)</div><div class="skm-mv-kpi-val" style="color:#a78bfa;">${MV.fUsd(estMrr)}/ខែ</div></div>
            </div>

            <div class="skm-mv-card" style="border-color:rgba(139,92,246,0.45); background:linear-gradient(135deg,rgba(139,92,246,0.12),rgba(16,185,129,0.06));">
                <strong style="font-size:14px; color:#a78bfa; display:block; margin-bottom:8px;">🚀 បើកសាខាអតិថិជនថ្មី &amp; បង្កើត License Key ក្នុង ១ ចុច (Auto-Onboarding)</strong>
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:8px;">
                    <input id="mvSaasBranch" class="skm-mv-inp" placeholder="កូដសាខា (ឧ. CAFE_BKK) *" style="text-transform:uppercase;">
                    <input id="mvSaasShop" class="skm-mv-inp" placeholder="ឈ្មោះហាងអតិថិជន">
                    <input id="mvSaasPhone" class="skm-mv-inp" placeholder="លេខទូរស័ព្ទម្ចាស់ហាង">
                    <input id="mvSaasPrice" type="number" step="1" class="skm-mv-inp" value="16" placeholder="តម្លៃជួល/ខែ ($)">
                    <select id="mvSaasDays" class="skm-mv-inp">
                        <option value="30">📅 ៣០ ថ្ងៃ (១ ខែ)</option>
                        <option value="90">📅 ៩០ ថ្ងៃ (៣ ខែ)</option>
                        <option value="180">📅 ១៨០ ថ្ងៃ (៦ ខែ)</option>
                        <option value="365">📅 ៣៦៥ ថ្ងៃ (១ ឆ្នាំ)</option>
                        <option value="3650">👑 Lifetime (១០ ឆ្នាំ)</option>
                    </select>
                    <button type="button" class="btn btn-primary" onclick="window._mvSaasCreateBranch()">⚡ បង្កើត &amp; Copy Link</button>
                </div>
            </div>

            <div class="skm-mv-card">
                <div class="skm-mv-row" style="margin-bottom:8px;">
                    <strong style="font-size:13.5px;">📋 បញ្ជីអតិថិជនជួល SKM POS ទាំងអស់ (${list.length})</strong>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:11.5px;" onclick="window._mvSaasReload()">🔄 ទាញពី Cloud</button>
                        <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:11.5px;" onclick="window._mvSaasExportCsv()">📥 Export CSV</button>
                    </div>
                </div>
                <div class="skm-mv-tbl-wrap">
                    <table class="skm-mv-tbl">
                        <thead><tr><th>សាខា (Branch ID)</th><th>License Key</th><th>ថ្ងៃផុតកំណត់</th><th>ស្ថានភាព</th><th>សកម្មភាពរហ័ស</th></tr></thead>
                        <tbody>
                            ${list.length ? list.map(r => {
                                const expMs = r.expires_at ? new Date(r.expires_at).getTime() : 0;
                                const days = Math.ceil((expMs - now) / 86400000);
                                const meta = metaMap[r.branch_id] || {};
                                const badge = r.is_active === false
                                    ? '<span class="skm-mv-pill red">🔒 បិទសិទ្ធិ</span>'
                                    : (days <= 0 ? '<span class="skm-mv-pill red">❌ ផុតកំណត់</span>'
                                        : (days <= 7 ? `<span class="skm-mv-pill amber">⚠️ សល់ ${days} ថ្ងៃ</span>`
                                            : `<span class="skm-mv-pill green">✅ សល់ ${days} ថ្ងៃ</span>`));
                                const bEsc = MV.escJs(r.branch_id);
                                return `<tr>
                                    <td><b>${MV.esc(r.branch_id)}</b>${meta.shopName ? `<div style="font-size:11px; color:var(--text-muted);">${MV.esc(meta.shopName)} • ${MV.esc(meta.phone || '')} (${MV.fUsd(meta.monthlyUsd || 16)}/ខែ)</div>` : ''}</td>
                                    <td style="font-family:monospace; font-weight:800; color:#38bdf8;">${MV.esc(r.license_key || '-')}</td>
                                    <td>${MV.fDate(r.expires_at)}</td>
                                    <td>${badge}</td>
                                    <td style="white-space:nowrap;">
                                        <button type="button" class="btn btn-success" style="padding:3px 7px; font-size:11px;" onclick="window._mvSaasRenew('${bEsc}',30)">+30ថ្ងៃ</button>
                                        <button type="button" class="btn btn-primary" style="padding:3px 7px; font-size:11px;" onclick="window._mvSaasRenew('${bEsc}',365)">+1ឆ្នាំ</button>
                                        <button type="button" class="btn btn-outline" style="padding:3px 7px; font-size:11px;" onclick="window._mvSaasCopyRenewal('${bEsc}')" title="Copy សាររំលឹកបង់លុយ">💬 ទារលុយ</button>
                                        <button type="button" class="btn btn-outline" style="padding:3px 7px; font-size:11px; color:${r.is_active === false ? '#10b981' : '#ef4444'};" onclick="window._mvSaasToggleActive('${bEsc}',${r.is_active === false})">${r.is_active === false ? '🔓 បើក' : '🔒 បិទ'}</button>
                                    </td>
                                </tr>`;
                            }).join('') : `<tr><td colspan="5" style="text-align:center; padding:20px; color:var(--text-muted);">មិនទាន់មានទិន្នន័យសាខាទេ — ចុច <b>🔄 ទាញពី Cloud</b></td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    window._mvSaasReload = async () => {
        await fetchCloudLicenses();
        getMV().toast('🔄 ផ្ទុកបញ្ជីសាខាពី Cloud រួចរាល់!');
        getMV().renderHub();
    };

    window._mvSaasCreateBranch = async () => {
        const MV = getMV();
        const branchId = (document.getElementById('mvSaasBranch')?.value || '').trim().toUpperCase().replace(/\s+/g, '_');
        if (!branchId) return MV.toast('⚠️ សូមបញ្ចូលលេខកូដសាខា (Branch ID)!', true);
        const shopName = (document.getElementById('mvSaasShop')?.value || '').trim() || branchId;
        const phone = (document.getElementById('mvSaasPhone')?.value || '').trim();
        const monthlyUsd = parseFloat(document.getElementById('mvSaasPrice')?.value) || 16;
        const days = parseInt(document.getElementById('mvSaasDays')?.value) || 30;
        const key = genKey(branchId);
        const expIso = new Date(Date.now() + days * 86400000).toISOString();

        const metaMap = MV.lsGet('saas_branch_meta', {});
        metaMap[branchId] = { shopName, phone, monthlyUsd, updatedAt: Date.now() };
        MV.lsSet('saas_branch_meta', metaMap);

        if (window.supabaseClient && navigator.onLine) {
            const { error } = await window.supabaseClient.from('branch_licenses').upsert({
                branch_id: branchId, license_key: key, expires_at: expIso, is_active: true
            }, { onConflict: 'branch_id' });
            if (error) return MV.toast('❌ Supabase Error: ' + error.message, true);
            await fetchCloudLicenses();
        } else {
            cloudLicenses.unshift({ branch_id: branchId, license_key: key, expires_at: expIso, is_active: true });
            MV.lsSet('saas_licenses_cache', cloudLicenses);
        }

        const baseDir = window.location.origin + window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/') + 1);
        const onboardMsg = `🎉 សូមស្វាគមន៍មកកាន់ SKM POS!\n🏪 ហាង៖ ${shopName} (${branchId})\n🔑 License Key: ${key}\n📅 សុពលភាពដល់៖ ${MV.fDate(expIso)}\n🖥️ តំណភ្ជាប់ប្រព័ន្ធលក់ POS:\n${baseDir}index.html?branch=${encodeURIComponent(branchId)}\n🍔 តំណភ្ជាប់ម៉ឺនុយអតិថិជន:\n${baseDir}menu.html?branch=${encodeURIComponent(branchId)}\n👤 គណនីដើម: admin / 123`;
        MV.copyText(onboardMsg);
        MV.toast(`✅ បង្កើតសាខា ${branchId} & Copy សារណែនាំរួចរាល់!`);
        MV.renderHub();
    };

    window._mvSaasRenew = async (branchId, addDays) => {
        const MV = getMV();
        const row = cloudLicenses.find(r => r.branch_id === branchId);
        if (!row) return;
        const curMs = row.expires_at ? Math.max(Date.now(), new Date(row.expires_at).getTime()) : Date.now();
        const nextIso = new Date(curMs + addDays * 86400000).toISOString();
        if (window.supabaseClient && navigator.onLine) {
            const { error } = await window.supabaseClient.from('branch_licenses')
                .update({ expires_at: nextIso, is_active: true })
                .eq('branch_id', branchId);
            if (error) return MV.toast('❌ Update Error: ' + error.message, true);
            await fetchCloudLicenses();
        } else {
            row.expires_at = nextIso; row.is_active = true;
            MV.lsSet('saas_licenses_cache', cloudLicenses);
        }
        MV.toast(`✅ បន្តសុពលភាព ${branchId} +${addDays} ថ្ងៃ (ដល់ ${MV.fDate(nextIso)})!`);
        MV.renderHub();
    };

    window._mvSaasToggleActive = async (branchId, nextActive) => {
        const MV = getMV();
        if (window.supabaseClient && navigator.onLine) {
            const { error } = await window.supabaseClient.from('branch_licenses')
                .update({ is_active: nextActive })
                .eq('branch_id', branchId);
            if (error) return MV.toast('❌ Error: ' + error.message, true);
            await fetchCloudLicenses();
        }
        MV.toast(nextActive ? `🔓 បើកដំណើរការ ${branchId} វិញហើយ!` : `🔒 បានផ្អាកសាខា ${branchId}!`);
        MV.renderHub();
    };

    window._mvSaasCopyRenewal = (branchId) => {
        const MV = getMV();
        const row = cloudLicenses.find(r => r.branch_id === branchId);
        const meta = MV.lsGet('saas_branch_meta', {})[branchId] || {};
        const price = Number(meta.monthlyUsd) || 16;
        const txt = `🔔 សួស្តីម្ចាស់ហាង ${meta.shopName || branchId}!\nសិទ្ធិប្រើប្រាស់ប្រព័ន្ធ SKM POS របស់លោកអ្នកនឹងផុតកំណត់នៅថ្ងៃ ${row ? MV.fDate(row.expires_at) : '-'}។\n💵 តម្លៃបន្តសេវាប្រចាំខែ៖ $${price.toFixed(2)}\nសូមផ្ញើរូបវិក្កយបត្របង់ប្រាក់មកដើម្បីបន្តសុពលភាពដោយស្វ័យប្រវត្តិ។ សូមអរគុណ!`;
        MV.copyText(txt);
    };

    window._mvSaasExportCsv = () => {
        const MV = getMV();
        const metaMap = MV.lsGet('saas_branch_meta', {});
        MV.downloadCsv(`SKM_SaaS_Clients.csv`, ['BranchID', 'ShopName', 'Phone', 'MonthlyUSD', 'LicenseKey', 'ExpiresAt', 'Active'], cloudLicenses.map(r => {
            const m = metaMap[r.branch_id] || {};
            return [r.branch_id, m.shopName || '', m.phone || '', m.monthlyUsd || 16, r.license_key, r.expires_at, r.is_active];
        }));
    };

    function registerAll() {
        const MV = getMV();
        if (!MV || !MV.registerTab) return setTimeout(registerAll, 250);
        MV.registerTab({
            id: 'saas_portal',
            flag: 'saasMasterPortal',
            order: 80,
            icon: '👑',
            label: 'SKM SaaS Billing Portal',
            render: renderSaasPortalTab
        });
    }
    registerAll();
})();
