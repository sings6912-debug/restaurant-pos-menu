/**
 * ============================================================================
 * SKM INTEGRATE POS — MASTER PACK 2: VERTICAL SERVICES SUITE (v12.42)
 * File: skm_sys_vertical_services.js (Lazy Loaded ONLY when verified ON in Tab 11)
 *
 * Modules:
 *   5. clinicEmr     : 🏥 Mini Clinic & Dental EMR -> Auto Push Prescription to POS Cart
 *   6. repairGarage  : 🔧 Phone/PC Repair, Car/Moto Garage & Laundry QR Ticket Tracker
 *   7. schoolTuition : 🎓 Mini School & Tuition Center (Attendance Telegram + KHQR Tuition)
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_MV_PACK2_READY__) return;
    window.__SKM_MV_PACK2_READY__ = true;

    function getMV() { return window.SKM_MASTER; }

    // =========================================================================
    // 5. 🏥 MINI CLINIC & DENTAL EMR -> POS AUTO PRESCRIPTION (clinicEmr)
    // =========================================================================
    let rxDraftItems = [];

    function renderClinicEmrTab(box) {
        const MV = getMV();
        const patients = MV.lsGet('clinic_patients', []);
        const visits = MV.lsGet('clinic_visits', []);
        const invItems = (window.inventory || []).filter(Boolean).slice(0, 400);
        const todayStr = new Date().toISOString().slice(0, 10);
        const dueAppts = visits.filter(v => v.nextVisit && v.nextVisit >= todayStr).length;

        box.innerHTML = `
            <div class="skm-mv-kpis">
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">🧑‍⚕️ អ្នកជំងឺចុះឈ្មោះសរុប</div><div class="skm-mv-kpi-val" style="color:#38bdf8;">${patients.length} នាក់</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">🩺 ប្រវត្តិពិនិត្យ &amp; វេជ្ជបញ្ជា</div><div class="skm-mv-kpi-val" style="color:#10b981;">${visits.length} ដង</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">📅 ណាត់ជួបបន្ទាប់</div><div class="skm-mv-kpi-val" style="color:#f59e0b;">${dueAppts} នាក់</div></div>
            </div>

            <div class="skm-mv-grid2">
                <!-- Patient Registration -->
                <div class="skm-mv-card">
                    <strong style="font-size:14px; color:#38bdf8; display:block; margin-bottom:8px;">➕ ចុះឈ្មោះអ្នកជំងឺថ្មី (Patient EMR)</strong>
                    <div style="display:grid; grid-template-columns:1.3fr 0.7fr 0.8fr; gap:6px; margin-bottom:6px;">
                        <input id="mvPtName" class="skm-mv-inp" placeholder="ឈ្មោះអ្នកជំងឺ *">
                        <input id="mvPtAge" type="number" class="skm-mv-inp" placeholder="អាយុ">
                        <select id="mvPtSex" class="skm-mv-inp"><option value="ប្រុស">ប្រុស</option><option value="ស្រី">ស្រី</option></select>
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:8px;">
                        <input id="mvPtPhone" class="skm-mv-inp" placeholder="លេខទូរស័ព្ទ">
                        <input id="mvPtAllergy" class="skm-mv-inp" placeholder="ប្រវត្តិអាលែហ្ស៊ីថ្នាំ (ឧ. Penicillin)">
                    </div>
                    <button type="button" class="btn btn-primary" style="width:100%;" onclick="window._mvAddClinicPatient()">➕ រក្សាទុកអ្នកជំងឺ</button>
                </div>

                <!-- Consultation & Prescription Builder -->
                <div class="skm-mv-card" style="border-color:rgba(16,185,129,0.4);">
                    <strong style="font-size:14px; color:#10b981; display:block; margin-bottom:8px;">🩺 ចេញវេជ្ជបញ្ជា (Prescription ➔ POS)</strong>
                    <div style="display:grid; grid-template-columns:1.2fr 0.8fr; gap:6px; margin-bottom:6px;">
                        <select id="mvRxPatient" class="skm-mv-inp">
                            <option value="">-- ជ្រើសអ្នកជំងឺ --</option>
                            ${patients.map(p => `<option value="${MV.esc(p.id)}">${MV.esc(p.name)} (${MV.esc(p.age || '?')}ឆ្នាំ ${MV.esc(p.allergy ? '⚠️' + p.allergy : '')})</option>`).join('')}
                        </select>
                        <input id="mvRxVitals" class="skm-mv-inp" placeholder="BP/កម្តៅ (120/80, 37°C)">
                    </div>
                    <div style="display:grid; grid-template-columns:1.3fr 0.7fr; gap:6px; margin-bottom:6px;">
                        <input id="mvRxDiag" class="skm-mv-inp" placeholder="រោគវិនិច្ឆ័យ (Diagnosis) *">
                        <input id="mvRxNext" type="date" class="skm-mv-inp" title="ថ្ងៃណាត់ជួបបន្ទាប់">
                    </div>
                    <div style="display:flex; gap:6px; margin-bottom:6px;">
                        <select id="mvRxMedSel" class="skm-mv-inp" style="flex:1.4;">
                            <option value="">💊 រើសថ្នាំពីស្តុក POS...</option>
                            ${invItems.map(p => `<option value="${MV.esc(p.id)}">${MV.esc(p.name)} (${MV.fUsd(p.price)} | សល់ ${p.qty})</option>`).join('')}
                        </select>
                        <input id="mvRxQty" type="number" min="1" value="1" class="skm-mv-inp" style="width:58px;">
                        <input id="mvRxDose" class="skm-mv-inp" style="flex:1;" placeholder="របៀបលេប (1-1-1 ក្រោយបាយ)" value="ព្រឹក ១ • ល្ងាច ១ (ក្រោយបាយ)">
                        <button type="button" class="btn btn-outline" style="padding:0 10px;" onclick="window._mvAddRxMed()">➕</button>
                    </div>
                    ${rxDraftItems.length ? `<div style="background:rgba(16,185,129,0.08); border-radius:8px; padding:7px 9px; margin-bottom:8px; font-size:12px;">
                        ${rxDraftItems.map((m, i) => `<div style="display:flex; justify-content:space-between; gap:6px; padding:2px 0;"><span>${i + 1}. <b>${MV.esc(m.name)}</b> ×${m.qty} — <small>${MV.esc(m.dose)}</small></span><button type="button" style="border:none; background:none; color:#ef4444; cursor:pointer;" onclick="window._mvDelRxMed(${i})">✕</button></div>`).join('')}
                    </div>` : ''}
                    <div style="display:flex; gap:6px;">
                        <button type="button" class="btn btn-success" style="flex:1; font-weight:800;" onclick="window._mvSaveRx(true)">🚀 រក្សាទុក &amp; បាញ់ចូលកន្ត្រក POS</button>
                        <button type="button" class="btn btn-outline" onclick="window._mvSaveRx(false)">💾 រក្សាទុកតែ EMR</button>
                    </div>
                </div>
            </div>

            <div class="skm-mv-card">
                <div class="skm-mv-row" style="margin-bottom:8px;">
                    <strong style="font-size:13.5px;">📋 ប្រវត្តិពិនិត្យ &amp; វេជ្ជបញ្ជា (${visits.length})</strong>
                    <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:11.5px;" onclick="window._mvExportClinicCsv()">📥 Export CSV</button>
                </div>
                <div class="skm-mv-tbl-wrap">
                    <table class="skm-mv-tbl">
                        <thead><tr><th>កាលបរិច្ឆេទ</th><th>អ្នកជំងឺ</th><th>រោគវិនិច្ឆ័យ &amp; Vitals</th><th>ថ្នាំក្នុងវេជ្ជបញ្ជា</th><th>ណាត់បន្ទាប់</th><th>សកម្មភាព</th></tr></thead>
                        <tbody>
                            ${visits.length ? visits.slice(0, 60).map((v, idx) => `
                                <tr>
                                    <td><b>${MV.esc(v.code)}</b><div style="font-size:10.5px; color:var(--text-muted);">${MV.esc(v.date)}</div></td>
                                    <td><b>${MV.esc(v.patientName)}</b><div style="font-size:10.5px; color:var(--text-muted);">${MV.esc(v.patientPhone || '-')}</div></td>
                                    <td><b>${MV.esc(v.diagnosis)}</b><div style="font-size:10.5px; color:var(--text-muted);">${MV.esc(v.vitals || '')}</div></td>
                                    <td style="font-size:11.5px;">${(v.meds || []).map(m => `${MV.esc(m.name)} ×${m.qty}`).join(', ') || '-'}</td>
                                    <td>${v.nextVisit ? `<span class="skm-mv-pill amber">📅 ${MV.fDate(v.nextVisit)}</span>` : '-'}</td>
                                    <td style="white-space:nowrap;">
                                        <button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:11px;" onclick="window._mvPrintRx(${idx})">🖨️ វេជ្ជបញ្ជា</button>
                                        <button type="button" class="btn btn-primary" style="padding:4px 8px; font-size:11px;" onclick="window._mvPushVisitToPos(${idx})">🛒 ចូល POS</button>
                                    </td>
                                </tr>
                            `).join('') : `<tr><td colspan="6" style="text-align:center; padding:18px; color:var(--text-muted);">មិនទាន់មានប្រវត្តិពិនិត្យជំងឺទេ</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    window._mvAddClinicPatient = () => {
        const MV = getMV();
        const name = (document.getElementById('mvPtName')?.value || '').trim();
        if (!name) return MV.toast('⚠️ សូមបញ្ចូលឈ្មោះអ្នកជំងឺ!', true);
        const list = MV.lsGet('clinic_patients', []);
        list.unshift({
            id: 'PT-' + String(Date.now()).slice(-6),
            name,
            age: (document.getElementById('mvPtAge')?.value || '').trim(),
            sex: document.getElementById('mvPtSex')?.value || 'ប្រុស',
            phone: (document.getElementById('mvPtPhone')?.value || '').trim(),
            allergy: (document.getElementById('mvPtAllergy')?.value || '').trim(),
            createdAt: Date.now()
        });
        MV.lsSet('clinic_patients', list);
        MV.toast(`✅ បានចុះឈ្មោះអ្នកជំងឺ "${name}"!`);
        MV.renderHub();
    };
    window._mvAddRxMed = () => {
        const pid = document.getElementById('mvRxMedSel')?.value;
        const p = (window.inventory || []).find(i => i && String(i.id) === String(pid));
        if (!p) return getMV().toast('⚠️ សូមជ្រើសថ្នាំពីស្តុក!', true);
        const qty = Math.max(1, parseInt(document.getElementById('mvRxQty')?.value) || 1);
        const dose = (document.getElementById('mvRxDose')?.value || '').trim();
        rxDraftItems.push({ id: p.id, name: p.name, price: parseFloat(p.price) || 0, unit: p.unit || 'ប្រអប់', qty, dose });
        getMV().renderHub();
    };
    window._mvDelRxMed = (idx) => { rxDraftItems.splice(idx, 1); getMV().renderHub(); };

    function pushMedsToCart(meds, custName, custPhone) {
        const MV = getMV();
        if (!Array.isArray(meds) || !meds.length) return MV.toast('⚠️ វេជ្ជបញ្ជានេះមិនមានថ្នាំទេ!', true);
        if (!Array.isArray(window.cart)) window.cart = [];
        meds.forEach(m => {
            const p = (window.inventory || []).find(i => i && String(i.id) === String(m.id));
            if (p && typeof window.addToCart === 'function') {
                for (let k = 0; k < (parseInt(m.qty) || 1); k++) window.addToCart(p.id);
            }
        });
        if (document.getElementById('posCustomerName') && custName) document.getElementById('posCustomerName').value = custName;
        if (document.getElementById('posCustomerPhone') && custPhone) document.getElementById('posCustomerPhone').value = custPhone;
        document.getElementById('skmMasterHubModal')?.classList.remove('open');
        if (typeof window.switchTab === 'function') window.switchTab('pos', '🛒 ប្រព័ន្ធលក់ (Point of Sale)', document.getElementById('nav-pos'));
        MV.toast(`🛒 បានបញ្ជូនថ្នាំ ${meds.length} មុខចូលកន្ត្រក POS រួចរាល់!`);
    }

    window._mvSaveRx = (sendToPos) => {
        const MV = getMV();
        const ptId = document.getElementById('mvRxPatient')?.value;
        const pt = MV.lsGet('clinic_patients', []).find(p => p.id === ptId);
        const diagnosis = (document.getElementById('mvRxDiag')?.value || '').trim();
        if (!pt || !diagnosis) return MV.toast('⚠️ សូមជ្រើសអ្នកជំងឺ និងបញ្ចូលរោគវិនិច្ឆ័យ!', true);
        const visit = {
            code: 'RX-' + String(Date.now()).slice(-6),
            date: MV.fDate(Date.now()),
            ts: Date.now(),
            patientId: pt.id,
            patientName: pt.name,
            patientAge: pt.age,
            patientSex: pt.sex,
            patientPhone: pt.phone,
            allergy: pt.allergy,
            vitals: (document.getElementById('mvRxVitals')?.value || '').trim(),
            diagnosis,
            nextVisit: document.getElementById('mvRxNext')?.value || '',
            doctor: MV.getCfg().clinicDoctorName || (window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'Dr.'),
            meds: rxDraftItems.slice()
        };
        const visits = MV.lsGet('clinic_visits', []);
        visits.unshift(visit);
        MV.lsSet('clinic_visits', visits.slice(0, 500));
        rxDraftItems = [];
        MV.toast('✅ បានរក្សាទុកវេជ្ជបញ្ជាជោគជ័យ!');
        if (sendToPos && visit.meds.length) pushMedsToCart(visit.meds, pt.name, pt.phone);
        else MV.renderHub();
    };
    window._mvPushVisitToPos = (idx) => {
        const v = getMV().lsGet('clinic_visits', [])[idx];
        if (v) pushMedsToCart(v.meds, v.patientName, v.patientPhone);
    };
    window._mvPrintRx = (idx) => {
        const MV = getMV();
        const v = MV.lsGet('clinic_visits', [])[idx];
        if (!v) return;
        const rows = (v.meds || []).map((m, i) => `<tr><td style="border:1px solid #cbd5e1; padding:8px; text-align:center;">${i + 1}</td><td style="border:1px solid #cbd5e1; padding:8px; font-weight:700;">${MV.esc(m.name)}</td><td style="border:1px solid #cbd5e1; padding:8px; text-align:center;">${m.qty} ${MV.esc(m.unit)}</td><td style="border:1px solid #cbd5e1; padding:8px;">${MV.esc(m.dose)}</td></tr>`).join('');
        const html = `
            <div style="border-bottom:2px solid #0f766e; padding-bottom:10px; margin-bottom:12px; display:flex; justify-content:space-between;">
                <div><div style="font-size:22px; font-weight:900; color:#0f766e;">${MV.esc(window.shopName || 'CLINIC EMR')}</div><div style="font-size:13px;">${MV.esc(window.shopAddress || '')} • 📞 ${MV.esc(window.shopPhone || '')}</div></div>
                <div style="text-align:right;"><div style="font-size:20px; font-weight:900;">វេជ្ជបញ្ជា (PRESCRIPTION)</div><div style="font-size:12px;">លេខ: <b>${MV.esc(v.code)}</b> • ${MV.esc(v.date)}</div></div>
            </div>
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 14px; margin-bottom:12px; font-size:14px; display:grid; grid-template-columns:1fr 1fr; gap:6px;">
                <div>អ្នកជំងឺ៖ <b>${MV.esc(v.patientName)}</b> (${MV.esc(v.patientAge || '-')} ឆ្នាំ / ${MV.esc(v.patientSex || '-')})</div>
                <div>ទូរស័ព្ទ៖ <b>${MV.esc(v.patientPhone || '-')}</b></div>
                <div>រោគវិនិច្ឆ័យ៖ <b>${MV.esc(v.diagnosis)}</b></div>
                <div>Vitals៖ <b>${MV.esc(v.vitals || '-')}</b> ${v.allergy ? `• <span style="color:#dc2626;">⚠️ អាលែហ្ស៊ី: ${MV.esc(v.allergy)}</span>` : ''}</div>
            </div>
            <table style="width:100%; border-collapse:collapse; font-size:14px;">
                <thead><tr style="background:#f1f5f9;"><th style="border:1px solid #cbd5e1; padding:8px; width:8%;">ល.រ</th><th style="border:1px solid #cbd5e1; padding:8px; text-align:left;">ឈ្មោះឱសថ</th><th style="border:1px solid #cbd5e1; padding:8px; width:16%;">ចំនួន</th><th style="border:1px solid #cbd5e1; padding:8px; text-align:left;">របៀបប្រើប្រាស់</th></tr></thead>
                <tbody>${rows || '<tr><td colspan="4" style="padding:14px; text-align:center;">គ្មានឱសថ</td></tr>'}</tbody>
            </table>
            <div style="margin-top:26px; display:flex; justify-content:space-between; font-size:13px;">
                <div>${v.nextVisit ? `📅 ណាត់ពិនិត្យម្តងទៀត៖ <b>${MV.fDate(v.nextVisit)}</b>` : ''}</div>
                <div style="text-align:center; min-width:180px;"><div style="height:40px;"></div><div style="border-top:1px dashed #64748b; padding-top:5px; font-weight:800;">គ្រូពេទ្យព្យាបាល៖ ${MV.esc(v.doctor)}</div></div>
            </div>`;
        MV.printCleanHtml(html, 'A4 portrait', 12);
    };
    window._mvExportClinicCsv = () => {
        const MV = getMV();
        const visits = MV.lsGet('clinic_visits', []);
        MV.downloadCsv(`Clinic_EMR_${MV.getBranch()}.csv`, ['Code', 'Date', 'Patient', 'Phone', 'Diagnosis', 'Vitals', 'Medicines', 'NextVisit'], visits.map(v => [v.code, v.date, v.patientName, v.patientPhone, v.diagnosis, v.vitals, (v.meds || []).map(m => `${m.name} x${m.qty}`).join('; '), v.nextVisit]));
    };

    // =========================================================================
    // 6. 🔧 REPAIR SHOP, GARAGE & LAUNDRY QR TRACKER (repairGarage)
    // =========================================================================
    const REP_STATUS = [
        { k: 'received', lbl: '📥 ទទួលចូល', cls: 'amber' },
        { k: 'checking', lbl: '🔍 កំពុងឆែក', cls: 'blue' },
        { k: 'fixing', lbl: '🔧 កំពុងជួសជុល/បោក', cls: 'purple' },
        { k: 'ready', lbl: '✅ រួចរាល់ (ហៅភ្ញៀវ)', cls: 'green' },
        { k: 'delivered', lbl: '🤝 ប្រគល់ជូនភ្ញៀវរួច', cls: 'green' }
    ];
    let repairBeforePhoto = '';

    function renderRepairGarageTab(box) {
        const MV = getMV();
        const tickets = MV.lsGet('repair_tickets', []);
        const activeCnt = tickets.filter(t => t.status !== 'delivered').length;
        const readyCnt = tickets.filter(t => t.status === 'ready').length;
        const estSum = tickets.filter(t => t.status !== 'delivered').reduce((a, b) => a + (Number(b.estCost) || 0), 0);

        box.innerHTML = `
            <div class="skm-mv-kpis">
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">🔧 កំពុងដំណើរការ</div><div class="skm-mv-kpi-val" style="color:#f59e0b;">${activeCnt} ប័ណ្ណ</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">✅ រួចរាល់រង់ចាំភ្ញៀវ</div><div class="skm-mv-kpi-val" style="color:#10b981;">${readyCnt} ប័ណ្ណ</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">💵 តម្លៃប៉ាន់ស្មានសរុប</div><div class="skm-mv-kpi-val" style="color:#38bdf8;">${MV.fUsd(estSum)}</div></div>
            </div>

            <div class="skm-mv-card">
                <strong style="font-size:14px; color:#38bdf8; display:block; margin-bottom:8px;">➕ បង្កើតប័ណ្ណទទួលជួសជុល / យានដ្ឋាន / បោកអ៊ុត</strong>
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:8px;">
                    <select id="mvRepType" class="skm-mv-inp">
                        <option value="📱 ទូរស័ព្ទ/កុំព្យូទ័រ">📱 ជួសជុលទូរស័ព្ទ/កុំព្យូទ័រ</option>
                        <option value="🚗 យានដ្ឋានឡាន/ម៉ូតូ">🚗 យានដ្ឋានឡាន/ម៉ូតូ</option>
                        <option value="🧺 ហាងបោកអ៊ុត">🧺 ហាងបោកអ៊ុត</option>
                    </select>
                    <input id="mvRepCust" class="skm-mv-inp" placeholder="ឈ្មោះអតិថិជន *">
                    <input id="mvRepPhone" class="skm-mv-inp" placeholder="លេខទូរស័ព្ទ *">
                    <input id="mvRepItem" class="skm-mv-inp" placeholder="ម៉ូដែល / ស្លាកលេខ / គីឡូខោអាវ *">
                    <input id="mvRepKm" class="skm-mv-inp" placeholder="គីឡូម៉ែត្រ / ថ្ងៃប្តូរប្រេងបន្ទាប់ (បើជាយានដ្ឋាន)">
                    <input id="mvRepIssue" class="skm-mv-inp" placeholder="បញ្ហា / សេវាកម្មត្រូវធ្វើ *">
                    <input id="mvRepCost" type="number" step="0.01" class="skm-mv-inp" placeholder="តម្លៃប៉ាន់ស្មាន ($)">
                    <input id="mvRepDep" type="number" step="0.01" class="skm-mv-inp" placeholder="ប្រាក់កក់មុន ($)" value="0">
                </div>
                <div style="display:flex; gap:8px; align-items:center; margin-top:8px; flex-wrap:wrap;">
                    <input type="file" id="mvRepPhotoInp" accept="image/*" capture="environment" style="display:none;" onchange="window._mvHandleRepPhoto(event)">
                    <button type="button" class="btn btn-outline" style="font-size:12px;" onclick="document.getElementById('mvRepPhotoInp').click()">📸 ថតរូបសភាពមុនជួសជុល ${repairBeforePhoto ? '(✓ មានរូប)' : ''}</button>
                    <button type="button" class="btn btn-primary" style="margin-left:auto;" onclick="window._mvCreateRepTicket()">➕ បង្កើតប័ណ្ណ QR</button>
                </div>
            </div>

            <div class="skm-mv-card">
                <div class="skm-mv-row" style="margin-bottom:8px;">
                    <strong style="font-size:13.5px;">📋 បញ្ជីប័ណ្ណសេវាកម្ម (${tickets.length})</strong>
                    <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:11.5px;" onclick="window._mvExportRepCsv()">📥 Export CSV</button>
                </div>
                <div class="skm-mv-tbl-wrap">
                    <table class="skm-mv-tbl">
                        <thead><tr><th>លេខប័ណ្ណ</th><th>អតិថិជន</th><th>ម៉ូដែល / បញ្ហា</th><th>តម្លៃ / កក់</th><th>ស្ថានភាព</th><th>សកម្មភាព</th></tr></thead>
                        <tbody>
                            ${tickets.length ? tickets.slice(0, 80).map((t, idx) => `
                                <tr>
                                    <td><b>${MV.esc(t.code)}</b><div style="font-size:10.5px; color:var(--text-muted);">${MV.esc(t.type)}</div></td>
                                    <td><b>${MV.esc(t.cust)}</b><div style="font-size:11px; color:var(--text-muted);">📞 ${MV.esc(t.phone)}</div></td>
                                    <td>
                                        <div style="display:flex; gap:7px; align-items:center;">
                                            ${t.photo ? `<img src="${t.photo}" style="width:36px; height:36px; border-radius:6px; object-fit:cover; border:1px solid var(--border);">` : ''}
                                            <div><b>${MV.esc(t.item)}</b> ${t.km ? `<small style="color:#38bdf8;">(${MV.esc(t.km)})</small>` : ''}<div style="font-size:11px; color:var(--text-muted);">${MV.esc(t.issue)}</div></div>
                                        </div>
                                    </td>
                                    <td><b style="color:#10b981;">${MV.fUsd(t.estCost)}</b><div style="font-size:10.5px; color:var(--text-muted);">កក់: ${MV.fUsd(t.deposit)}</div></td>
                                    <td>
                                        <select class="skm-mv-inp" style="height:30px; font-size:11px; min-width:130px;" onchange="window._mvSetRepStatus(${idx}, this.value)">
                                            ${REP_STATUS.map(s => `<option value="${s.k}" ${s.k === t.status ? 'selected' : ''}>${s.lbl}</option>`).join('')}
                                        </select>
                                    </td>
                                    <td style="white-space:nowrap;">
                                        <button type="button" class="btn btn-outline" style="padding:4px 7px; font-size:11px;" onclick="window._mvPrintRepTicket(${idx})">🖨️ QR</button>
                                        <button type="button" class="btn btn-success" style="padding:4px 7px; font-size:11px;" onclick="window._mvBillRepToPos(${idx})">💰 គិតលុយ</button>
                                        <button type="button" class="btn btn-outline" style="padding:4px 7px; font-size:11px;" onclick="window._mvNotifyRepTg(${idx})" title="ផ្ញើសារជូនដំណឹង Telegram">📲</button>
                                    </td>
                                </tr>
                            `).join('') : `<tr><td colspan="6" style="text-align:center; padding:20px; color:var(--text-muted);">មិនទាន់មានប័ណ្ណជួសជុល / យានដ្ឋាន / បោកអ៊ុតទេ</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    window._mvHandleRepPhoto = (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = (ev) => {
            const im = new Image();
            im.onload = () => {
                const c = document.createElement('canvas');
                const max = 320;
                let w = im.width, h = im.height;
                if (w > h && w > max) { h = Math.round(h * max / w); w = max; }
                else if (h >= w && h > max) { w = Math.round(w * max / h); h = max; }
                c.width = w; c.height = h;
                c.getContext('2d').drawImage(im, 0, 0, w, h);
                repairBeforePhoto = c.toDataURL('image/jpeg', 0.68);
                getMV().toast('📸 ថតរូបសភាពដើមរួចរាល់!');
                getMV().renderHub();
            };
            im.src = ev.target.result;
        };
        r.readAsDataURL(f);
        e.target.value = '';
    };

    window._mvCreateRepTicket = () => {
        const MV = getMV();
        const cust = (document.getElementById('mvRepCust')?.value || '').trim();
        const phone = (document.getElementById('mvRepPhone')?.value || '').trim();
        const item = (document.getElementById('mvRepItem')?.value || '').trim();
        const issue = (document.getElementById('mvRepIssue')?.value || '').trim();
        if (!cust || !item) return MV.toast('⚠️ សូមបញ្ចូលឈ្មោះភ្ញៀវ និងម៉ូដែល/ស្លាកលេខ!', true);
        const list = MV.lsGet('repair_tickets', []);
        list.unshift({
            code: 'SRV-' + String(Date.now()).slice(-6),
            type: document.getElementById('mvRepType')?.value || '📱 ជួសជុល',
            cust, phone, item,
            km: (document.getElementById('mvRepKm')?.value || '').trim(),
            issue: issue || 'សេវាកម្មទូទៅ',
            estCost: parseFloat(document.getElementById('mvRepCost')?.value) || 0,
            deposit: parseFloat(document.getElementById('mvRepDep')?.value) || 0,
            photo: repairBeforePhoto,
            status: 'received',
            date: MV.fDate(Date.now()),
            ts: Date.now()
        });
        repairBeforePhoto = '';
        MV.lsSet('repair_tickets', list.slice(0, 400));
        MV.toast('✅ បានបង្កើតប័ណ្ណសេវាកម្មជោគជ័យ!');
        MV.renderHub();
    };
    window._mvSetRepStatus = (idx, st) => {
        const MV = getMV();
        const list = MV.lsGet('repair_tickets', []);
        if (!list[idx]) return;
        list[idx].status = st;
        MV.lsSet('repair_tickets', list);
        MV.toast('✅ បានប្តូរស្ថានភាព!');
        MV.renderHub();
    };
    window._mvPrintRepTicket = (idx) => {
        const MV = getMV();
        const t = MV.lsGet('repair_tickets', [])[idx];
        if (!t) return;
        const stObj = REP_STATUS.find(s => s.k === t.status) || REP_STATUS[0];
        const qr = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(`SKM-TICKET:${t.code}|${t.cust}|${t.item}|${stObj.lbl}`)}`;
        const rem = Math.max(0, (Number(t.estCost) || 0) - (Number(t.deposit) || 0));
        const html = `
            <div style="text-align:center; font-size:12.5px; line-height:1.45;">
                <div style="font-size:16px; font-weight:900;">${MV.esc(window.shopName || 'SKM SERVICE')}</div>
                <div>${MV.esc(window.shopPhone || '')}</div>
                <div style="border-top:1px dashed #000; border-bottom:1px dashed #000; padding:4px 0; margin:6px 0; font-weight:900; font-size:14px;">បង្កាន់ដៃទទួលសេវាកម្ម • ${MV.esc(t.code)}</div>
                <div style="text-align:left;">
                    <div>ប្រភេទ៖ <b>${MV.esc(t.type)}</b></div>
                    <div>អតិថិជន៖ <b>${MV.esc(t.cust)}</b> (${MV.esc(t.phone)})</div>
                    <div>សម្ភារៈ/យាន៖ <b>${MV.esc(t.item)}</b> ${t.km ? `(${MV.esc(t.km)})` : ''}</div>
                    <div>បញ្ហា៖ ${MV.esc(t.issue)}</div>
                    <div>កាលបរិច្ឆេទ៖ ${MV.esc(t.date)}</div>
                    <div style="border-top:1px dashed #000; margin-top:6px; padding-top:5px;">
                        <div>តម្លៃប៉ាន់ស្មាន៖ <b>${MV.fUsd(t.estCost)}</b></div>
                        <div>ប្រាក់កក់មុន៖ <b>${MV.fUsd(t.deposit)}</b></div>
                        <div style="font-size:14px;">នៅខ្វះត្រូវបង់៖ <b>${MV.fUsd(rem)}</b></div>
                    </div>
                </div>
                <img src="${qr}" style="width:110px; height:110px; margin:8px auto 4px; display:block;">
                <div style="font-size:10.5px;">សូមភ្ជាប់បង្កាន់ដៃនេះមកជាមួយពេលមកទទួលវិញ</div>
            </div>`;
        MV.printCleanHtml(html, '80mm auto', 3);
    };
    window._mvBillRepToPos = (idx) => {
        const MV = getMV();
        const t = MV.lsGet('repair_tickets', [])[idx];
        if (!t) return;
        const rem = Math.max(0, (Number(t.estCost) || 0) - (Number(t.deposit) || 0));
        if (!Array.isArray(window.cart)) window.cart = [];
        window.cart.push({
            id: 'INV_ITEM_' + t.code,
            name: `${t.type}: ${t.item} (${t.code})`,
            price: rem > 0 ? rem : (Number(t.estCost) || 0),
            _baseUnitUsd: rem > 0 ? rem : (Number(t.estCost) || 0),
            cartQty: 1, qty: 1, unit: 'សេវា', _isQuickExtra: true
        });
        if (document.getElementById('posCustomerName')) document.getElementById('posCustomerName').value = t.cust;
        if (document.getElementById('posCustomerPhone')) document.getElementById('posCustomerPhone').value = t.phone;
        if (typeof window.renderCart === 'function') window.renderCart();
        document.getElementById('skmMasterHubModal')?.classList.remove('open');
        if (typeof window.switchTab === 'function') window.switchTab('pos', '🛒 ប្រព័ន្ធលក់ (Point of Sale)', document.getElementById('nav-pos'));
        MV.toast(`💰 បានបញ្ជូនប័ណ្ណ ${t.code} ចូលកន្ត្រក POS រួចរាល់!`);
    };
    window._mvNotifyRepTg = (idx) => {
        const MV = getMV();
        const t = MV.lsGet('repair_tickets', [])[idx];
        if (!t) return;
        const stObj = REP_STATUS.find(s => s.k === t.status) || REP_STATUS[0];
        const msg = `🔧 <b>ដំណឹងស្ថានភាពសេវាកម្ម (${MV.esc(window.shopName || MV.getBranch())})</b>\n🎫 លេខប័ណ្ណ៖ <code>${MV.esc(t.code)}</code>\n👤 អតិថិជន៖ <b>${MV.esc(t.cust)}</b> (${MV.esc(t.phone)})\n📦 សម្ភារៈ/យាន៖ <b>${MV.esc(t.item)}</b> ${t.km ? `(${MV.esc(t.km)})` : ''}\n📌 ស្ថានភាព៖ <b>${stObj.lbl}</b>\n💵 នៅខ្វះ៖ <b>${MV.fUsd(Math.max(0, (Number(t.estCost) || 0) - (Number(t.deposit) || 0)))}</b>`;
        MV.sendTelegram(msg).then(ok => { if (ok) MV.toast('📲 ផ្ញើដំណឹងចូល Telegram ជោគជ័យ!'); });
    };
    window._mvExportRepCsv = () => {
        const MV = getMV();
        const list = MV.lsGet('repair_tickets', []);
        MV.downloadCsv(`Service_Tickets_${MV.getBranch()}.csv`, ['Code', 'Date', 'Type', 'Customer', 'Phone', 'Item', 'KM_Oil', 'Issue', 'EstCost', 'Deposit', 'Status'], list.map(t => [t.code, t.date, t.type, t.cust, t.phone, t.item, t.km, t.issue, t.estCost, t.deposit, t.status]));
    };

    // =========================================================================
    // 7. 🎓 MINI SCHOOL & TUITION CENTER (schoolTuition)
    // =========================================================================
    function renderSchoolTuitionTab(box) {
        const MV = getMV();
        const students = MV.lsGet('school_students', []);
        const monthKey = new Date().toISOString().slice(0, 7); // YYYY-MM
        const paidThisMonth = students.filter(s => Array.isArray(s.paidMonths) && s.paidMonths.includes(monthKey));
        const unpaidThisMonth = students.filter(s => !Array.isArray(s.paidMonths) || !s.paidMonths.includes(monthKey));
        const dueUsd = unpaidThisMonth.reduce((a, b) => a + (Number(b.feeUsd) || 0), 0);
        const defFee = MV.getCfg().schoolMonthlyDefault || 25;

        box.innerHTML = `
            <div class="skm-mv-kpis">
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">🎓 សិស្សសរុប</div><div class="skm-mv-kpi-val" style="color:#38bdf8;">${students.length} នាក់</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">✅ បង់ថ្លៃសាលាខែ ${monthKey} រួច</div><div class="skm-mv-kpi-val" style="color:#10b981;">${paidThisMonth.length} នាក់</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">⏳ មិនទាន់បង់ខែនេះ</div><div class="skm-mv-kpi-val" style="color:#ef4444;">${unpaidThisMonth.length} នាក់ (${MV.fUsd(dueUsd)})</div></div>
            </div>

            <div class="skm-mv-card">
                <strong style="font-size:14px; color:#38bdf8; display:block; margin-bottom:8px;">➕ ចុះឈ្មោះសិស្សថ្មី (Student &amp; Parent Telegram)</strong>
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(155px,1fr)); gap:8px;">
                    <input id="mvStuName" class="skm-mv-inp" placeholder="ឈ្មោះសិស្ស *">
                    <input id="mvStuClass" class="skm-mv-inp" placeholder="ថ្នាក់/កម្រិត (ឧ. English L3) *">
                    <input id="mvStuParent" class="skm-mv-inp" placeholder="ឈ្មោះឪពុកម្តាយ">
                    <input id="mvStuPhone" class="skm-mv-inp" placeholder="លេខទូរស័ព្ទអាណាព្យាបាល">
                    <input id="mvStuTgCid" class="skm-mv-inp" placeholder="Telegram Chat ID (បើមាន)">
                    <input id="mvStuFee" type="number" step="0.5" class="skm-mv-inp" value="${defFee}" placeholder="ថ្លៃសាលា/ខែ ($)">
                    <button type="button" class="btn btn-primary" onclick="window._mvAddStudent()">➕ បន្ថែមសិស្ស</button>
                </div>
            </div>

            <div class="skm-mv-card">
                <div class="skm-mv-row" style="margin-bottom:8px;">
                    <strong style="font-size:13.5px;">📋 បញ្ជីសិស្ស • ស្រង់វត្តមានផ្ញើឪពុកម្តាយ &amp; ថ្លៃសាលាខែ (${monthKey})</strong>
                    <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:11.5px;" onclick="window._mvExportSchoolCsv()">📥 Export CSV</button>
                </div>
                <div class="skm-mv-tbl-wrap">
                    <table class="skm-mv-tbl">
                        <thead><tr><th>លេខកូដ / សិស្ស</th><th>ថ្នាក់រៀន</th><th>អាណាព្យាបាល</th><th>ថ្លៃសាលា/ខែ</th><th>វត្តមានថ្ងៃនេះ (Telegram)</th><th>បង់ប្រាក់ (${monthKey})</th></tr></thead>
                        <tbody>
                            ${students.length ? students.map((s, idx) => {
                                const isPaid = Array.isArray(s.paidMonths) && s.paidMonths.includes(monthKey);
                                return `<tr>
                                    <td><b>${MV.esc(s.name)}</b><div style="font-size:10.5px; color:var(--text-muted);">${MV.esc(s.code)}</div></td>
                                    <td><span class="skm-mv-pill blue">${MV.esc(s.cls)}</span></td>
                                    <td>${MV.esc(s.parent || '-')}<div style="font-size:10.5px; color:var(--text-muted);">📞 ${MV.esc(s.phone || '-')}</div></td>
                                    <td style="font-weight:800;">${MV.fUsd(s.feeUsd)}</td>
                                    <td style="white-space:nowrap;">
                                        <button type="button" class="btn btn-success" style="padding:3px 7px; font-size:11px;" onclick="window._mvMarkStuAtt(${idx},'✅ មករៀន')">✅ មក</button>
                                        <button type="button" class="btn btn-outline" style="padding:3px 7px; font-size:11px; color:#f59e0b;" onclick="window._mvMarkStuAtt(${idx},'⏰ យឺត')">⏰ យឺត</button>
                                        <button type="button" class="btn btn-outline" style="padding:3px 7px; font-size:11px; color:#ef4444;" onclick="window._mvMarkStuAtt(${idx},'❌ អវត្តមាន')">❌ អវត្តមាន</button>
                                    </td>
                                    <td style="white-space:nowrap;">
                                        ${isPaid
                                            ? `<span class="skm-mv-pill green">✅ បង់រួច</span>`
                                            : `<button type="button" class="btn btn-primary" style="padding:4px 8px; font-size:11px;" onclick="window._mvPayStuTuition(${idx},'${monthKey}')">💵 បង់ថ្លៃសាលា</button>`}
                                        <button type="button" class="btn btn-outline" style="padding:4px 7px; font-size:11px;" onclick="window._mvPrintTuitionBill(${idx},'${monthKey}')">🖨️ បុង KHQR</button>
                                    </td>
                                </tr>`;
                            }).join('') : `<tr><td colspan="6" style="text-align:center; padding:20px; color:var(--text-muted);">មិនទាន់មានសិស្សចុះឈ្មោះទេ</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    window._mvAddStudent = () => {
        const MV = getMV();
        const name = (document.getElementById('mvStuName')?.value || '').trim();
        const cls = (document.getElementById('mvStuClass')?.value || '').trim();
        if (!name || !cls) return MV.toast('⚠️ សូមបញ្ចូលឈ្មោះសិស្ស និងថ្នាក់រៀន!', true);
        const list = MV.lsGet('school_students', []);
        list.unshift({
            code: 'STU-' + String(Date.now()).slice(-5),
            name, cls,
            parent: (document.getElementById('mvStuParent')?.value || '').trim(),
            phone: (document.getElementById('mvStuPhone')?.value || '').trim(),
            tgChatId: (document.getElementById('mvStuTgCid')?.value || '').trim(),
            feeUsd: parseFloat(document.getElementById('mvStuFee')?.value) || 25,
            paidMonths: [],
            createdAt: Date.now()
        });
        MV.lsSet('school_students', list);
        MV.toast(`🎓 បានចុះឈ្មោះសិស្ស "${name}" ជោគជ័យ!`);
        MV.renderHub();
    };
    window._mvMarkStuAtt = (idx, statusTxt) => {
        const MV = getMV();
        const s = MV.lsGet('school_students', [])[idx];
        if (!s) return;
        const timeStr = new Date().toLocaleTimeString('km-KH');
        const msg = `🎓 <b>ដំណឹងវត្តមានសិស្ស — ${MV.esc(window.shopName || MV.getBranch())}</b>\n👤 សិស្ស៖ <b>${MV.esc(s.name)}</b> (${MV.esc(s.cls)})\n📌 ស្ថានភាព៖ <b>${statusTxt}</b>\n🕒 ម៉ោង៖ ${timeStr} (${MV.fDate(Date.now())})`;
        MV.sendTelegram(msg, s.tgChatId || '').then(ok => {
            MV.toast(ok ? `📲 បានផ្ញើវត្តមាន "${s.name}" (${statusTxt}) ទៅអាណាព្យាបាល!` : `✅ កត់ត្រាវត្តមាន "${s.name}": ${statusTxt}`);
        });
    };
    window._mvPayStuTuition = (idx, monthKey) => {
        const MV = getMV();
        const list = MV.lsGet('school_students', []);
        const s = list[idx];
        if (!s) return;
        if (!Array.isArray(s.paidMonths)) s.paidMonths = [];
        if (!s.paidMonths.includes(monthKey)) s.paidMonths.push(monthKey);
        MV.lsSet('school_students', list);
        if (!Array.isArray(window.cart)) window.cart = [];
        window.cart.push({
            id: 'INV_ITEM_' + s.code + '_' + monthKey,
            name: `ថ្លៃសិក្សាខែ ${monthKey} — ${s.name} (${s.cls})`,
            price: Number(s.feeUsd) || 0,
            _baseUnitUsd: Number(s.feeUsd) || 0,
            cartQty: 1, qty: 1, unit: 'ខែ', _isQuickExtra: true
        });
        if (document.getElementById('posCustomerName')) document.getElementById('posCustomerName').value = s.name;
        if (document.getElementById('posCustomerPhone')) document.getElementById('posCustomerPhone').value = s.phone || '';
        if (typeof window.renderCart === 'function') window.renderCart();
        MV.toast(`✅ បានកត់ត្រាបង់ថ្លៃសាលា "${s.name}" & បញ្ជូនចូល POS!`);
        MV.renderHub();
    };
    window._mvPrintTuitionBill = (idx, monthKey) => {
        const MV = getMV();
        const s = MV.lsGet('school_students', [])[idx];
        if (!s) return;
        const qr = MV.getKhqrImg(s.feeUsd);
        const rate = parseFloat(window.cartRate || 4000) || 4000;
        const isPaid = Array.isArray(s.paidMonths) && s.paidMonths.includes(monthKey);
        const html = `
            <div style="border:1.5px solid #0f172a; border-radius:10px; padding:16px; font-size:14px; line-height:1.5;">
                <div style="display:flex; justify-content:space-between; border-bottom:2px solid #0f172a; padding-bottom:10px; margin-bottom:12px;">
                    <div><div style="font-size:20px; font-weight:900;">${MV.esc(window.shopName || 'SCHOOL CENTER')}</div><div style="font-size:12px;">${MV.esc(window.shopAddress || '')} • 📞 ${MV.esc(window.shopPhone || '')}</div></div>
                    <div style="text-align:right;"><div style="font-size:18px; font-weight:900;">វិក្កយបត្រថ្លៃសិក្សា</div><div style="font-size:12px;">ខែ៖ <b>${MV.esc(monthKey)}</b> • ${isPaid ? '✅ បង់រួច' : '⏳ មិនទាន់បង់'}</div></div>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; gap:14px;">
                    <div style="flex:1;">
                        <div>សិស្ស៖ <b>${MV.esc(s.name)}</b> (${MV.esc(s.code)})</div>
                        <div>ថ្នាក់រៀន៖ <b>${MV.esc(s.cls)}</b></div>
                        <div>អាណាព្យាបាល៖ <b>${MV.esc(s.parent || '-')}</b> (${MV.esc(s.phone || '-')})</div>
                        <div style="margin-top:10px; font-size:18px; font-weight:900;">ទឹកប្រាក់ត្រូវបង់៖ ${MV.fUsd(s.feeUsd)} (${Math.round((Number(s.feeUsd) || 0) * rate).toLocaleString()} ៛)</div>
                    </div>
                    ${qr ? `<div style="text-align:center;"><img src="${qr}" style="width:110px; height:110px; object-fit:contain;"><div style="font-size:11px; font-weight:800;">ស្កេនបង់ KHQR</div></div>` : ''}
                </div>
            </div>`;
        MV.printCleanHtml(html, 'A4 portrait', 12);
    };
    window._mvExportSchoolCsv = () => {
        const MV = getMV();
        const list = MV.lsGet('school_students', []);
        MV.downloadCsv(`School_Students_${MV.getBranch()}.csv`, ['Code', 'Name', 'Class', 'Parent', 'Phone', 'MonthlyFeeUSD', 'PaidMonths'], list.map(s => [s.code, s.name, s.cls, s.parent, s.phone, s.feeUsd, (s.paidMonths || []).join(';')]));
    };

    function registerAll() {
        const MV = getMV();
        if (!MV || !MV.registerTab) return setTimeout(registerAll, 250);
        MV.registerTab({ id: 'clinic_emr', flag: 'clinicEmr', order: 50, icon: '🏥', label: 'គ្លីនិក & វេជ្ជបញ្ជា EMR', render: renderClinicEmrTab });
        MV.registerTab({ id: 'repair_garage', flag: 'repairGarage', order: 60, icon: '🔧', label: 'ជួសជុល / យានដ្ឋាន / បោកអ៊ុត', render: renderRepairGarageTab, getBadge: () => MV.lsGet('repair_tickets', []).filter(t => t.status === 'ready').length });
        MV.registerTab({ id: 'school_tuition', flag: 'schoolTuition', order: 70, icon: '🎓', label: 'សាលា & ថ្លៃសិក្សា', render: renderSchoolTuitionTab });
    }
    registerAll();
})();
