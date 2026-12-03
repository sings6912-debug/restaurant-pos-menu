/**
 * ============================================================================
 * SKM INTEGRATE POS — PHARMACY PRO & WHOLESALE SUITE v11.0
 * File: pos_pharmacy_pro.js (Root Folder — alongside pos_advanced_suite.js)
 * STRICT DEFAULT OFF FOR ALL BRANCHES!
 * Single Source of Truth: Admin Settings -> Tab 9 -> 9.4 `proFeatures.pharmacyPro === true`
 * Zero DOM changes & Zero Supabase Egress on non-pharmacy branches.
 *
 * 6 Core Pharmacy (Retail + Wholesale) Modules:
 *   1. Hard Expiry Block & Multi-Batch FEFO (ហាមលក់ថ្នាំផុតកំណត់ + កាត់ស្តុកឡូតិ៍ផុតកំណត់មុន)
 *   2. Generic Name Search & Substitute Finder (ស្វែងរកសារធាតុផ្សំ & រកថ្នាំជំនួស)
 *   3. Prescription / Dosage Sticker Label Printer (ព្រីនស្លាករបៀបលេបថ្នាំ 40x30 / 50x30 / 58mm / 80mm)
 *   4. Quick Dose Pack / Compounding (ផ្សំថ្នាំលក់ជាកញ្ចប់/មុខរហ័ស & កាត់គ្រាប់ថ្នាំដើមអូតូ)
 *   5. Auto Wholesale Price Tier & FOC Bonus (តម្លៃ រាយ/ដុំ/គ្លីនិក អូតូតាមម៉ូយ + ថែមហ្វ្រី $0 FOC)
 *   6. Wholesale Credit Limit & Aging Statement (ព្រំដែនជំពាក់ + តារាងបំណុល 15/30/60 ថ្ងៃ + KHQR + Telegram)
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_PHARMACY_PRO_READY__) return;
    window.__SKM_PHARMACY_PRO_READY__ = true;

    const getBranch = () => (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
    const getPF = () => (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
    const isMgrOrAdmin = () => {
        const r = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
        return r === 'admin' || r === 'manager';
    };

    // STRICT SINGLE SOURCE OF TRUTH — NEVER AUTO-ENABLE!
    window.isPharmacyProEnabled = function () {
        return getPF().pharmacyPro === true;
    };

    const phEsc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const phEscJs = (s) => phEsc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' '));
    const phToast = (msg, err = false) => {
        if (typeof window.showToast === 'function') window.showToast(msg, Boolean(err));
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    };

    const todayIso = () => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    function daysUntilDate(dateStr) {
        if (!dateStr) return null;
        const clean = String(dateStr).trim().slice(0, 10);
        const target = new Date(clean + 'T23:59:59').getTime();
        if (isNaN(target)) return null;
        return Math.ceil((target - Date.now()) / 86400000);
    }

    // -------------------------------------------------------------------------
    // DATA STORE (Zero extra Supabase tables — stored inside sysSettings.pharmacyProData + localStorage)
    // -------------------------------------------------------------------------
    const PH_STORE_KEY = () => `ks2_${getBranch()}_pharmacy_pro_data_v1`;

    function getDefaultPhData() {
        return {
            _updatedAt: 0,
            hardBlockExpired: true,
            defaultWholesaleDiscPct: 10,
            defaultClinicDiscPct: 15,
            labelSize: '50x30',
            products: {},   // { [prodId]: { genericName, strength, wholesalePrice, clinicPrice, defaultDosage, batches: [{ id, batchNo, expiry, qty, cost }] } }
            customers: {},  // { [normCustName]: { tier: 'retail'|'wholesale'|'clinic', creditLimit: 0, termDays: 30 } }
            dosePacks: []   // [{ id, name, priceUsd, dosage, items: [{ id, name, qty }] }]
        };
    }

    function loadPhData() {
        const def = getDefaultPhData();
        let localObj = {};
        try { localObj = JSON.parse(localStorage.getItem(PH_STORE_KEY()) || '{}') || {}; } catch (e) {}
        const cloudObj = (window.sysSettings && window.sysSettings.pharmacyProData && typeof window.sysSettings.pharmacyProData === 'object')
            ? window.sysSettings.pharmacyProData : {};
        const merged = Number(cloudObj._updatedAt || 0) >= Number(localObj._updatedAt || 0)
            ? Object.assign({}, def, localObj, cloudObj)
            : Object.assign({}, def, cloudObj, localObj);
        merged.products = Object.assign({}, def.products, merged.products || {});
        merged.customers = Object.assign({}, def.customers, merged.customers || {});
        merged.dosePacks = Array.isArray(merged.dosePacks) ? merged.dosePacks : [];
        return merged;
    }

    async function savePhData(nextData, syncCloud = true) {
        nextData._updatedAt = Date.now();
        try { localStorage.setItem(PH_STORE_KEY(), JSON.stringify(nextData)); } catch (e) {}
        if (!window.sysSettings) window.sysSettings = {};
        window.sysSettings.pharmacyProData = nextData;
        try {
            const sk = typeof window.getBranchKey === 'function' ? window.getBranchKey('sys_settings') : `ks2_${getBranch()}_sys_settings`;
            localStorage.setItem(sk, JSON.stringify(window.sysSettings));
        } catch (e) {}
        if (syncCloud && typeof window.saveData === 'function') {
            try { await window.saveData(window.userAccounts); } catch (e) {}
        }
    }

    function getProdMeta(prodId) {
        const d = loadPhData();
        return d.products[String(prodId)] || { genericName: '', strength: '', wholesalePrice: 0, clinicPrice: 0, defaultDosage: '', batches: [] };
    }

    function getCustMeta(custName) {
        const k = String(custName || '').trim().toLowerCase();
        if (!k) return { tier: 'retail', creditLimit: 0, termDays: 30 };
        const d = loadPhData();
        return d.customers[k] || { tier: 'retail', creditLimit: 0, termDays: 30 };
    }

    // Active Wholesale Price Tier on POS ('retail' | 'wholesale' | 'clinic')
    window.phActivePriceTier = 'retail';

    function getEffectiveTierPrice(prod, tier) {
        const rate = window.cartRate || 4000;
        const baseUsd = parseFloat(prod.price) > 0 ? parseFloat(prod.price) : ((parseFloat(prod.riel) || 0) / rate);
        if (!tier || tier === 'retail') return baseUsd;
        const d = loadPhData();
        const meta = d.products[String(prod.id)] || {};
        if (tier === 'wholesale') {
            if (parseFloat(meta.wholesalePrice) > 0) return parseFloat(meta.wholesalePrice);
            const pct = Math.max(0, Math.min(90, parseFloat(d.defaultWholesaleDiscPct) || 0));
            return Number((baseUsd * (1 - pct / 100)).toFixed(4));
        }
        if (tier === 'clinic') {
            if (parseFloat(meta.clinicPrice) > 0) return parseFloat(meta.clinicPrice);
            const pct = Math.max(0, Math.min(90, parseFloat(d.defaultClinicDiscPct) || 0));
            return Number((baseUsd * (1 - pct / 100)).toFixed(4));
        }
        return baseUsd;
    }

    // -------------------------------------------------------------------------
    // MODULE 1: HARD EXPIRY BLOCK & MULTI-BATCH FEFO ENGINE
    // -------------------------------------------------------------------------
    function getSortedBatches(prodId) {
        const meta = getProdMeta(prodId);
        const list = Array.isArray(meta.batches) ? meta.batches.filter(b => b && Number(b.qty || 0) > 0) : [];
        return list.sort((a, b) => String(a.expiry || '9999-12-31').localeCompare(String(b.expiry || '9999-12-31')));
    }

    function getActiveFefoStatus(prod) {
        if (!prod) return { blocked: false, warn: false, batch: null, daysLeft: null, expiry: '' };
        const warnDays = parseInt(window.sysSettings?.expiryWarnDays) || 30;
        const batches = getSortedBatches(prod.id);
        if (batches.length > 0) {
            const nonExpired = batches.filter(b => {
                const dl = daysUntilDate(b.expiry);
                return dl === null || dl >= 0;
            });
            if (nonExpired.length === 0) {
                const first = batches[0];
                return { blocked: true, warn: false, batch: first, daysLeft: daysUntilDate(first.expiry), expiry: first.expiry };
            }
            const pick = nonExpired[0];
            const dl = daysUntilDate(pick.expiry);
            return { blocked: false, warn: (dl !== null && dl <= warnDays), batch: pick, daysLeft: dl, expiry: pick.expiry };
        }
        if (prod.expiry) {
            const dl = daysUntilDate(prod.expiry);
            if (dl !== null && dl < 0) {
                return { blocked: true, warn: false, batch: null, daysLeft: dl, expiry: prod.expiry };
            }
            return { blocked: false, warn: (dl !== null && dl <= warnDays), batch: null, daysLeft: dl, expiry: prod.expiry };
        }
        return { blocked: false, warn: false, batch: null, daysLeft: null, expiry: '' };
    }

    function deductFefoBatchesForSale(prodId, qtySold) {
        const d = loadPhData();
        const pid = String(prodId);
        const meta = d.products[pid];
        if (!meta || !Array.isArray(meta.batches) || meta.batches.length === 0) return '';
        let remain = Math.max(1, parseInt(qtySold) || 1);
        const usedLabels = [];
        meta.batches.sort((a, b) => String(a.expiry || '9999-12-31').localeCompare(String(b.expiry || '9999-12-31')));
        for (const b of meta.batches) {
            if (remain <= 0) break;
            const bQty = Math.max(0, parseInt(b.qty) || 0);
            if (bQty <= 0) continue;
            const dl = daysUntilDate(b.expiry);
            if (dl !== null && dl < 0) continue; // Never auto-deduct expired batch
            const take = Math.min(bQty, remain);
            b.qty = bQty - take;
            remain -= take;
            usedLabels.push(`${b.batchNo || 'Lot'}${b.expiry ? ' (' + b.expiry + ')' : ''} x${take}`);
        }
        // Sync product's nearest active expiry field
        const nextActive = meta.batches.find(b => (parseInt(b.qty) || 0) > 0 && ((daysUntilDate(b.expiry) ?? 1) >= 0));
        const prod = (window.inventory || []).find(p => p && String(p.id) === pid);
        if (prod && nextActive && nextActive.expiry) {
            prod.expiry = nextActive.expiry;
        }
        savePhData(d, false);
        return usedLabels.join(', ');
    }

    // -------------------------------------------------------------------------
    // MODULE 2: GENERIC NAME & SUBSTITUTE FINDER + POS SEARCH ENHANCEMENT
    // -------------------------------------------------------------------------
    window.phMatchesGenericSearch = function (prod, queryLower) {
        if (!window.isPharmacyProEnabled() || !prod || !queryLower) return false;
        const meta = getProdMeta(prod.id);
        const hay = `${meta.genericName || ''} ${meta.strength || ''}`.toLowerCase();
        return Boolean(hay.trim() && hay.includes(queryLower));
    };

    // -------------------------------------------------------------------------
    // MODULE 3: PRESCRIPTION / DOSAGE STICKER LABEL PRINTER
    // -------------------------------------------------------------------------
    window.openPhDosageLabelModal = function (cartItemId, fallbackDrugName, fallbackExpiry) {
        if (!window.isPharmacyProEnabled()) return;
        let modal = document.getElementById('skmPhDosageModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmPhDosageModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10048';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:480px; width:96%;">
                    <div class="modal-header">
                        <h2 style="font-size:16.5px; color:#10b981;">🏷️ ព្រីនស្លាករបៀបលេបថ្នាំ (Dosage Label)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmPhDosageModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:10px; font-size:12.5px;">
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:3px;">ឈ្មោះអ្នកជំងឺ / អតិថិជន</label>
                                <input id="phLblPatient" class="form-control" placeholder="ឧ. សុខ ដារ៉ា" style="width:100%;">
                            </div>
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:3px;">ខ្នាតស្ទីកគ័រ / ក្រដាស</label>
                                <select id="phLblSize" class="form-control" style="width:100%;">
                                    <option value="50x30">🏷️ 50 × 30 mm (ស្ទីកគ័រថ្នាំ)</option>
                                    <option value="40x30">🏷️ 40 × 30 mm (ស្ទីកគ័រតូច)</option>
                                    <option value="58mm">🧾 58 mm Thermal</option>
                                    <option value="80mm">🧾 80 mm Thermal</option>
                                </select>
                            </div>
                        </div>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:3px;">ឈ្មោះថ្នាំ / កញ្ចប់ថ្នាំ *</label>
                            <input id="phLblDrug" class="form-control" style="width:100%; font-weight:800;">
                        </div>
                        <div style="display:grid; grid-template-columns:1.3fr 0.7fr; gap:8px;">
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:3px;">សារធាតុផ្សំ (Generic Name)</label>
                                <input id="phLblGeneric" class="form-control" placeholder="ឧ. Paracetamol 500mg" style="width:100%;">
                            </div>
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:3px;">ថ្ងៃផុតកំណត់ (EXP)</label>
                                <input id="phLblExp" class="form-control" placeholder="YYYY-MM-DD" style="width:100%;">
                            </div>
                        </div>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:4px;">របៀបលេប (ចុចរហ័ស ឬវាយផ្ទាល់)៖</label>
                            <div style="display:flex; flex-wrap:wrap; gap:5px; margin-bottom:6px;">
                                <button type="button" class="btn btn-outline" style="padding:3px 7px; font-size:11px;" onclick="window.setPhDosagePreset('ព្រឹក ១ គ្រាប់ • ល្ងាច ១ គ្រាប់')">🌅 ព្រឹក១ ល្ងាច១</button>
                                <button type="button" class="btn btn-outline" style="padding:3px 7px; font-size:11px;" onclick="window.setPhDosagePreset('ព្រឹក ១ • ថ្ងៃ ១ • ល្ងាច ១')">☀️ ព្រឹក១ ថ្ងៃ១ ល្ងាច១</button>
                                <button type="button" class="btn btn-outline" style="padding:3px 7px; font-size:11px;" onclick="window.setPhDosagePreset('មុនចូលគេង ១ គ្រាប់')">🌙 មុនគេង ១ គ្រាប់</button>
                                <button type="button" class="btn btn-outline" style="padding:3px 7px; font-size:11px;" onclick="window.setPhDosagePreset('លេប ១ គ្រាប់ពេលក្តៅខ្លួន/ឈឺ (រៀងរាល់ ៦ ម៉ោង)')">🌡️ ពេលឈឺ/ក្តៅ</button>
                            </div>
                            <input id="phLblDosage" class="form-control" placeholder="ឧ. ព្រឹក ១ គ្រាប់ • ថ្ងៃ ១ គ្រាប់ • ល្ងាច ១ គ្រាប់" style="width:100%; font-weight:800;">
                        </div>
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:3px;">ពេលវេលាប្រើ</label>
                                <select id="phLblTiming" class="form-control" style="width:100%;">
                                    <option value="ក្រោយបាយ (After Meal)">🍽️ ក្រោយបាយ</option>
                                    <option value="មុនបាយ ៣០ នាទី (Before Meal)">⏰ មុនបាយ ៣០ នាទី</option>
                                    <option value="លេបជាមួយអាហារ (With Meal)">🍚 ជាមួយអាហារ</option>
                                    <option value="លាបខាងក្រៅ (ហាមលេប)">🧴 លាបខាងក្រៅ (ហាមលេប)</option>
                                </select>
                            </div>
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:3px;">ការព្រមានបន្ថែម</label>
                                <select id="phLblWarn" class="form-control" style="width:100%;">
                                    <option value="ទុកឱ្យឆ្ងាយពីដៃក្មេង">👶 ទុកឆ្ងាយពីដៃក្មេង</option>
                                    <option value="អាចធ្វើឱ្យងងុយគេង • កុំបើកបរ">😴 អាចងងុយគេង</option>
                                    <option value="ត្រូវលេបឱ្យអស់តាមវេជ្ជបញ្ជា">💊 លេបឱ្យអស់តាមកំណត់</option>
                                    <option value="">គ្មាន</option>
                                </select>
                            </div>
                        </div>
                        <div style="display:flex; gap:8px; margin-top:4px;">
                            <button type="button" class="btn btn-outline" style="flex:1;" onclick="document.getElementById('skmPhDosageModal').style.display='none'">បិទ</button>
                            <button type="button" class="btn btn-success" style="flex:1.8; font-weight:900;" onclick="window.printPhDosageLabelNow()">🖨️ ព្រីនស្លាករបៀបលេបថ្នាំ</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        const cItem = cartItemId ? (window.cart || []).find(c => c && String(c.id) === String(cartItemId)) : null;
        const prod = cItem ? (window.inventory || []).find(p => p && String(p.id) === String(cItem.focBaseId || cItem.id)) : null;
        const meta = prod ? getProdMeta(prod.id) : {};
        const fefo = prod ? getActiveFefoStatus(prod) : { expiry: '' };
        const d = loadPhData();

        document.getElementById('phLblPatient').value = (document.getElementById('posCustomerName')?.value || '').trim();
        document.getElementById('phLblSize').value = d.labelSize || '50x30';
        document.getElementById('phLblDrug').value = (cItem ? cItem.name : (fallbackDrugName || '')).replace(/\s*\[🎁 FOC.*?\]/, '');
        document.getElementById('phLblGeneric').value = meta.genericName ? `${meta.genericName}${meta.strength ? ' ' + meta.strength : ''}` : '';
        document.getElementById('phLblExp').value = fallbackExpiry || fefo.expiry || (prod?.expiry || '');
        document.getElementById('phLblDosage').value = (cItem && cItem.doseDosage) || meta.defaultDosage || 'ព្រឹក ១ គ្រាប់ • ល្ងាច ១ គ្រាប់';
        modal.style.display = 'flex';
    };

    window.setPhDosagePreset = function (txt) {
        const el = document.getElementById('phLblDosage');
        if (el) el.value = txt;
    };

    window.printPhDosageLabelNow = async function () {
        const sizeVal = document.getElementById('phLblSize')?.value || '50x30';
        const patient = (document.getElementById('phLblPatient')?.value || '').trim();
        const drug = (document.getElementById('phLblDrug')?.value || '').trim();
        const generic = (document.getElementById('phLblGeneric')?.value || '').trim();
        const exp = (document.getElementById('phLblExp')?.value || '').trim();
        const dosage = (document.getElementById('phLblDosage')?.value || '').trim();
        const timing = (document.getElementById('phLblTiming')?.value || '').trim();
        const warn = (document.getElementById('phLblWarn')?.value || '').trim();
        if (!drug) return phToast('⚠️ សូមបញ្ចូលឈ្មោះថ្នាំ!', true);

        const d = loadPhData();
        d.labelSize = sizeVal;
        savePhData(d, false);

        const shop = window.shopName || localStorage.getItem(`ks2_${getBranch()}_shop_name`) || 'ឱសថស្ថាន';
        const phone = window.shopPhone || localStorage.getItem(`ks2_${getBranch()}_shop_phone`) || '';
        const isSticker = sizeVal.includes('x');
        const wMm = isSticker ? parseInt(sizeVal.split('x')[0]) : (sizeVal === '58mm' ? 58 : 80);
        const hMm = isSticker ? parseInt(sizeVal.split('x')[1]) : 0;
        const pageCss = isSticker ? `@page{size:${wMm}mm ${hMm}mm;margin:0;}` : `@page{size:${wMm}mm auto;margin:0;}`;
        const fBase = wMm <= 40 ? 8.5 : (wMm <= 50 ? 9.8 : 12);

        const html = `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title>Dosage Label</title>
            <link href="https://fonts.googleapis.com/css2?family=Battambang:wght@400;700&display=swap" rel="stylesheet">
            <style>${pageCss}*{box-sizing:border-box;margin:0;padding:0;}body{width:${wMm}mm;${hMm ? `height:${hMm}mm;` : ''}padding:1.8mm 2.2mm;font-family:'Battambang',sans-serif;color:#000;background:#fff;font-size:${fBase}px;line-height:1.25;}
            .hd{text-align:center;border-bottom:1px dashed #000;padding-bottom:1mm;margin-bottom:1mm;font-weight:700;font-size:${(fBase * 0.92).toFixed(1)}px;}
            .drug{font-weight:700;font-size:${(fBase * 1.15).toFixed(1)}px;margin:0.8mm 0;}
            .box{border:1px solid #000;border-radius:1.2mm;padding:1mm 1.5mm;margin:1mm 0;font-weight:700;text-align:center;}
            .ft{display:flex;justify-content:space-between;font-size:${(fBase * 0.82).toFixed(1)}px;border-top:1px dotted #000;padding-top:0.8mm;margin-top:1mm;}
            </style></head><body>
            <div class="hd">${phEsc(shop)}${phone ? ' • ' + phEsc(phone) : ''}</div>
            ${patient ? `<div>👤 អ្នកជំងឺ៖ <b>${phEsc(patient)}</b></div>` : ''}
            <div class="drug">💊 ${phEsc(drug)}</div>
            ${generic ? `<div style="font-size:${(fBase * 0.85).toFixed(1)}px;">(${phEsc(generic)})</div>` : ''}
            <div class="box">${phEsc(dosage)}<br><span style="font-size:${(fBase * 0.9).toFixed(1)}px;">${phEsc(timing)}</span></div>
            ${warn ? `<div style="font-size:${(fBase * 0.82).toFixed(1)}px;text-align:center;font-weight:700;">⚠️ ${phEsc(warn)}</div>` : ''}
            <div class="ft"><span>📅 ${todayIso()}</span><span>${exp ? 'EXP: ' + phEsc(exp) : ''}</span></div>
            </body></html>`;

        if (window.SKMDesktopBridge && typeof window.SKMDesktopBridge.printSilentHtml === 'function') {
            try {
                const r = await window.SKMDesktopBridge.printSilentHtml({
                    html, deviceName: '', paperMm: wMm, paperHeightMm: hMm || undefined, fullDocument: true, title: 'Pharmacy Dosage Label'
                });
                if (r && r.ok) {
                    document.getElementById('skmPhDosageModal').style.display = 'none';
                    return phToast('🏷️ បានព្រីនស្លាករបៀបលេបថ្នាំជោគជ័យ!');
                }
            } catch (e) {}
        }
        const old = document.getElementById('skmPhPrintFrame');
        if (old) old.remove();
        const fr = document.createElement('iframe');
        fr.id = 'skmPhPrintFrame';
        fr.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden;';
        document.body.appendChild(fr);
        fr.contentWindow.document.open();
        fr.contentWindow.document.write(html);
        fr.contentWindow.document.close();
        setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) {} }, 320);
        document.getElementById('skmPhDosageModal').style.display = 'none';
    };

    // -------------------------------------------------------------------------
    // MODULE 5: WHOLESALE TIER SWITCHER + FOC BONUS ON POS CART
    // -------------------------------------------------------------------------
    window.setPhPriceTier = function (tier, silent = false) {
        if (!window.isPharmacyProEnabled()) return;
        const next = ['retail', 'wholesale', 'clinic'].includes(tier) ? tier : 'retail';
        window.phActivePriceTier = next;

        // Re-price regular items already in cart
        if (Array.isArray(window.cart) && window.cart.length > 0) {
            const rate = window.cartRate || 4000;
            window.cart.forEach(c => {
                if (!c || c.isCombo || c.isDosePack || c.skmMultiUnit || c.isFoc) return;
                const prod = (window.inventory || []).find(p => p && String(p.id) === String(c.id));
                if (!prod) return;
                if (next === 'retail') {
                    delete c.phOverridePrice;
                    delete c.phPriceTier;
                    const baseUsd = parseFloat(prod.price) > 0 ? parseFloat(prod.price) : ((parseFloat(prod.riel) || 0) / rate);
                    c.price = baseUsd;
                } else {
                    const tierUsd = getEffectiveTierPrice(prod, next);
                    c.phOverridePrice = tierUsd;
                    c.phPriceTier = next;
                    c.price = tierUsd;
                }
            });
            if (typeof window.renderCart === 'function') window.renderCart();
        }
        updatePhCartTierBarUI();
        if (!silent) {
            const labels = { retail: '💊 ម៉ូដតម្លៃលក់រាយ', wholesale: '📦 ម៉ូដតម្លៃបោះដុំ', clinic: '🏥 ម៉ូដតម្លៃគ្លីនិក / ដុំធំ' };
            phToast(`✅ បានប្តូរទៅ ${labels[next]}!`);
        }
    };

    window.addPhFocBonusForItem = function (cartItemId) {
        if (!window.isPharmacyProEnabled()) return;
        const cItem = (window.cart || []).find(c => c && String(c.id) === String(cartItemId));
        if (!cItem || cItem.isFoc || cItem.isDosePack || cItem.isCombo) return;
        const prod = (window.inventory || []).find(p => p && String(p.id) === String(cItem.id));
        if (!prod) return;

        const asked = prompt(`🎁 ថែមហ្វ្រីបោះដុំ (FOC — $0.00) សម្រាប់ "${prod.name}"\nស្តុកសល់៖ ${prod.qty} ${prod.unit || ''} — ថែមហ្វ្រីប៉ុន្មាន?`, '1');
        if (asked === null) return;
        const bonusQty = parseInt(String(asked).trim(), 10);
        if (!Number.isFinite(bonusQty) || bonusQty <= 0) return phToast('⚠️ សូមវាយចំនួនត្រឹមត្រូវ (ចាប់ពី 1 ឡើងទៅ)!', true);

        const usedInCart = (window.cart || [])
            .filter(x => x && (String(x.id) === String(prod.id) || String(x.focBaseId || '') === String(prod.id)))
            .reduce((s, x) => s + (parseInt(x.cartQty) || 0), 0);
        const avail = parseInt(prod.qty) || 0;
        if ((usedInCart + bonusQty) > avail && !(window.sysSettings && window.sysSettings.preorder)) {
            return phToast(`⚠️ ស្តុក "${prod.name}" សល់តែ ${avail} មិនគ្រប់សម្រាប់ថែមហ្វ្រី ${bonusQty} ទៀតទេ!`, true);
        }

        const focId = 'FOC_' + String(prod.id);
        const exFoc = window.cart.find(c => c && c.id === focId);
        if (exFoc) {
            exFoc.cartQty += bonusQty;
            exFoc.qty = exFoc.cartQty;
        } else {
            window.cart.push({
                id: focId,
                focBaseId: String(prod.id),
                isFoc: true,
                name: `${prod.name} [🎁 FOC ថែមហ្វ្រី]`,
                category: prod.category || '',
                unit: prod.unit || 'ឯកតា',
                cost: parseFloat(prod.cost) || 0,
                price: 0,
                riel: 0,
                image: prod.image || '',
                cartQty: bonusQty,
                qty: bonusQty
            });
        }
        if (typeof window.renderCart === 'function') window.renderCart();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
        phToast(`🎁 បានថែមហ្វ្រី (FOC) "${prod.name}" x${bonusQty} ($0.00 — កាត់ស្តុកអូតូ)!`);
    };

    function updatePhCartTierBarUI() {
        const cartItemsEl = document.getElementById('cartItems');
        let bar = document.getElementById('skmPhTierBar');
        if (!window.isPharmacyProEnabled()) {
            if (bar) bar.style.display = 'none';
            return;
        }
        if (!cartItemsEl) return;
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'skmPhTierBar';
            bar.style.cssText = 'padding:7px 10px 6px; border-bottom:1px dashed rgba(16,185,129,0.35); background:rgba(16,185,129,0.06);';
            bar.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px; font-size:11px; font-weight:800; color:#10b981;">
                    <span>💊 តម្លៃឱសថស្ថាន (Price Tier)</span>
                    <span id="skmPhCustCreditPill" style="font-size:10.5px; color:#fbbf24;"></span>
                </div>
                <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:5px;">
                    <button type="button" class="btn btn-outline skm-ph-tier-btn" data-tier="retail" style="padding:4px; font-size:11px; justify-content:center;" onclick="window.setPhPriceTier('retail')">💊 លក់រាយ</button>
                    <button type="button" class="btn btn-outline skm-ph-tier-btn" data-tier="wholesale" style="padding:4px; font-size:11px; justify-content:center;" onclick="window.setPhPriceTier('wholesale')">📦 បោះដុំ</button>
                    <button type="button" class="btn btn-outline skm-ph-tier-btn" data-tier="clinic" style="padding:4px; font-size:11px; justify-content:center;" onclick="window.setPhPriceTier('clinic')">🏥 គ្លីនិក</button>
                </div>`;
            cartItemsEl.before(bar);
        }
        bar.style.display = 'block';
        bar.querySelectorAll('.skm-ph-tier-btn').forEach(b => {
            const on = b.getAttribute('data-tier') === window.phActivePriceTier;
            b.style.background = on ? '#10b981' : '';
            b.style.color = on ? '#fff' : '';
            b.style.borderColor = on ? '#10b981' : '';
            b.style.fontWeight = on ? '900' : '700';
        });

        // Show selected customer's wholesale credit usage if any
        const pill = document.getElementById('skmPhCustCreditPill');
        if (pill) {
            const cName = (document.getElementById('posCustomerName')?.value || '').trim();
            const cm = getCustMeta(cName);
            if (cName && Number(cm.creditLimit || 0) > 0) {
                const debt = getCustomerUnpaidTotal(cName);
                pill.textContent = `ជំពាក់ $${debt.toFixed(0)} / ព្រំដែន $${Number(cm.creditLimit).toFixed(0)}`;
                pill.style.color = debt >= Number(cm.creditLimit) ? '#ef4444' : '#f59e0b';
            } else {
                pill.textContent = '';
            }
        }
    }

    function getCustomerUnpaidTotal(custName) {
        const target = String(custName || '').trim().toLowerCase();
        if (!target) return 0;
        let sum = 0;
        (window.invoices || []).forEach(inv => {
            if (!inv) return;
            const st = String(inv.status || 'unpaid').toLowerCase();
            if (st === 'paid' || st === 'cancelled' || st === 'void' || st === 'refunded') return;
            const cn = String(inv.customerName || inv.customer || '').trim().toLowerCase();
            if (cn !== target) return;
            const tot = parseFloat(inv.totalAmount || inv.total || 0) || 0;
            const paid = parseFloat(inv.paidUsd || inv.paidAmount || 0) || 0;
            sum += Math.max(0, tot - paid);
        });
        return sum;
    }

    // -------------------------------------------------------------------------
    // MAIN PHARMACY PRO HUB MODAL (5 TABS: FEFO/Expiry, Substitutes, Dose Packs, Wholesale Credit, Config)
    // -------------------------------------------------------------------------
    let doseDraftItems = [];

    window.openPharmacyProHub = function (defaultTab = 'fefo') {
        if (!window.isPharmacyProEnabled()) {
            return phToast('⛔ មុខងារ Pharmacy Pro ត្រូវបានបិទ! សូមបើកក្នុង Admin Settings (Tab 9 -> 9.4)។', true);
        }
        let modal = document.getElementById('skmPharmacyProHubModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmPharmacyProHubModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10045';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:960px; width:97%;">
                    <div class="modal-header" style="background:linear-gradient(135deg,rgba(16,185,129,0.12),rgba(6,182,212,0.08));">
                        <h2 style="font-size:17px; color:#10b981;">💊 មជ្ឈមណ្ឌលឱសថស្ថាន (Pharmacy Pro & Wholesale)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmPharmacyProHubModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="max-height:78vh; overflow-y:auto; display:flex; flex-direction:column; gap:12px;">
                        <div style="display:flex; gap:6px; flex-wrap:wrap; border-bottom:1px solid var(--border); padding-bottom:10px;">
                            <button type="button" class="btn btn-outline skm-ph-tab" data-t="fefo" style="padding:7px 11px; font-size:12px;" onclick="window.switchPhHubTab('fefo')">📅 ឡូតិ៍ & ថ្ងៃផុតកំណត់ (FEFO)</button>
                            <button type="button" class="btn btn-outline skm-ph-tab" data-t="sub" style="padding:7px 11px; font-size:12px;" onclick="window.switchPhHubTab('sub')">🔄 រកថ្នាំជំនួស (Generic)</button>
                            <button type="button" class="btn btn-outline skm-ph-tab" data-t="dose" style="padding:7px 11px; font-size:12px;" onclick="window.switchPhHubTab('dose')">💊 ផ្សំថ្នាំជាកញ្ចប់ (Dose Pack)</button>
                            <button type="button" class="btn btn-outline skm-ph-tab" data-t="credit" style="padding:7px 11px; font-size:12px;" onclick="window.switchPhHubTab('credit')">📒 បំណុលម៉ូយបោះដុំ (Aging)</button>
                            <button type="button" class="btn btn-outline skm-ph-tab" data-t="cfg" style="padding:7px 11px; font-size:12px;" onclick="window.switchPhHubTab('cfg')">⚙️ កំណត់ឱសថស្ថាន</button>
                        </div>

                        <!-- TAB 1: FEFO & EXPIRY -->
                        <div id="skmPhTab_fefo" style="display:none; flex-direction:column; gap:10px;">
                            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; justify-content:space-between;">
                                <div style="display:flex; gap:6px; flex-wrap:wrap; flex:1;">
                                    <select id="phFefoFilter" class="form-control" style="width:auto; font-size:12px;" onchange="window.renderPhFefoTab()">
                                        <option value="alerts">🚨 ផុតកំណត់ & ជិតផុត (≤ 90 ថ្ងៃ)</option>
                                        <option value="expired">🔴 ផុតកំណត់ហើយ (Expired)</option>
                                        <option value="all">📦 ថ្នាំទាំងអស់ & គ្រប់គ្រងឡូតិ៍</option>
                                    </select>
                                    <input id="phFefoSearch" class="form-control" placeholder="🔍 ស្វែងរកឈ្មោះថ្នាំ / Generic / ឡូតិ៍..." style="flex:1; min-width:170px; font-size:12.5px;" oninput="window.renderPhFefoTab()">
                                </div>
                                <button type="button" class="btn btn-primary" style="padding:7px 12px; font-size:12px;" onclick="window.sendPhExpiryTelegramReport()">✈️ ផ្ញើរបាយការណ៍ផុតកំណត់ Telegram</button>
                            </div>
                            <div id="phFefoBody" style="display:flex; flex-direction:column; gap:8px;"></div>
                        </div>

                        <!-- TAB 2: GENERIC SUBSTITUTE FINDER -->
                        <div id="skmPhTab_sub" style="display:none; flex-direction:column; gap:10px;">
                            <div style="display:flex; gap:8px; flex-wrap:wrap;">
                                <input id="phSubSearch" class="form-control" placeholder="🔍 វាយឈ្មោះថ្នាំដែលអស់ ឬសារធាតុផ្សំ (ឧ. Paracetamol, Amoxicillin, Omeprazole)..." style="flex:1; font-size:13px;" oninput="window.renderPhSubstituteTab()">
                            </div>
                            <div id="phSubBody" style="display:flex; flex-direction:column; gap:8px;"></div>
                        </div>

                        <!-- TAB 3: QUICK DOSE PACK / COMPOUNDING -->
                        <div id="skmPhTab_dose" style="display:none; flex-direction:column; gap:12px;">
                            <div style="background:rgba(16,185,129,0.07); border:1px dashed #10b981; border-radius:12px; padding:12px;">
                                <div style="font-weight:900; color:#10b981; margin-bottom:8px; font-size:13.5px;">➕ ផ្សំកញ្ចប់ថ្នាំថ្មី (កាត់គ្រាប់ថ្នាំដើមអូតូពេលគិតលុយ)</div>
                                <div style="display:grid; grid-template-columns:1.5fr 0.7fr 1.2fr; gap:8px; margin-bottom:8px;">
                                    <input id="phDoseName" class="form-control" placeholder="ឈ្មោះកញ្ចប់ (ឧ. ឈុតផ្តាសាយ ៣ ពេល)" style="font-size:12.5px;">
                                    <input id="phDosePrice" type="number" step="0.05" min="0" class="form-control" placeholder="តម្លៃ ($)" value="1.00" style="font-size:12.5px;">
                                    <input id="phDoseInstruction" class="form-control" placeholder="របៀបលេប (ឧ. ព្រឹក១ ល្ងាច១ ក្រោយបាយ)" value="ព្រឹក ១ កញ្ចប់ • ល្ងាច ១ កញ្ចប់ (ក្រោយបាយ)" style="font-size:12px;">
                                </div>
                                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
                                    <select id="phDoseCompSel" class="form-control" style="flex:2; min-width:180px; font-size:12.5px;"></select>
                                    <input id="phDoseCompQty" type="number" min="1" value="2" class="form-control" style="width:76px; text-align:center;" title="ចំនួនគ្រាប់/ឯកតា">
                                    <button type="button" class="btn btn-outline" style="padding:7px 11px; font-size:12px;" onclick="window.addPhDoseDraftComp()">➕ ថែមគ្រឿងផ្សំ</button>
                                </div>
                                <div id="phDoseDraftList" style="font-size:12px; margin-bottom:8px;"></div>
                                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                                    <button type="button" class="btn btn-success" style="flex:1; font-size:12.5px;" onclick="window.addDraftDosePackToCart(false)">🛒 ដាក់លក់ក្នុងកន្ត្រកភ្លាម</button>
                                    <button type="button" class="btn btn-primary" style="flex:1; font-size:12.5px;" onclick="window.addDraftDosePackToCart(true)">💾 រក្សាទុកជាគំរូ & ដាក់កន្ត្រក</button>
                                </div>
                            </div>
                            <div style="font-weight:900; font-size:13px; color:var(--primary);">📋 កញ្ចប់ថ្នាំផ្សំស្រាប់ (១ ចុចដាក់កន្ត្រក)៖</div>
                            <div id="phSavedDosePacksList" style="display:grid; grid-template-columns:repeat(auto-fill,minmax(260px,1fr)); gap:8px;"></div>
                        </div>

                        <!-- TAB 4: WHOLESALE CREDIT & AGING STATEMENT -->
                        <div id="skmPhTab_credit" style="display:none; flex-direction:column; gap:10px;">
                            <div id="phCreditKpis" style="display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:8px;"></div>
                            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                                <input id="phCreditSearch" class="form-control" placeholder="🔍 ស្វែងរកឈ្មោះម៉ូយបោះដុំ / គ្លីនិក..." style="flex:1; min-width:180px; font-size:12.5px;" oninput="window.renderPhCreditTab()">
                                <button type="button" class="btn btn-primary" style="padding:7px 12px; font-size:12px;" onclick="window.sendPhAgingTelegramSummary()">✈️ ផ្ញើសង្ខេបបំណុល Telegram</button>
                            </div>
                            <div id="phCreditBody" style="display:flex; flex-direction:column; gap:8px;"></div>
                        </div>

                        <!-- TAB 5: PHARMACY SETTINGS -->
                        <div id="skmPhTab_cfg" style="display:none; flex-direction:column; gap:10px; font-size:13px;">
                            <label style="display:flex; align-items:center; gap:8px; cursor:pointer; background:rgba(239,68,68,0.08); border:1px solid rgba(239,68,68,0.35); padding:10px; border-radius:10px;">
                                <input type="checkbox" id="phCfgHardBlock" style="width:18px; height:18px; accent-color:#ef4444;">
                                <span><b>⛔ ចាក់សោហាមដាច់ខាតមិនឱ្យលក់ថ្នាំផុតកំណត់ (Hard Expiry Block)</b></span>
                            </label>
                            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                                <div>
                                    <label style="font-weight:800; display:block; margin-bottom:4px;">📦 បញ្ចុះតម្លៃលំនាំដើមម៉ូដ «បោះដុំ» (%) ពេលមិនបានកំណត់តម្លៃដុំផ្ទាល់៖</label>
                                    <input type="number" id="phCfgWsPct" min="0" max="80" class="form-control" style="width:100%;">
                                </div>
                                <div>
                                    <label style="font-weight:800; display:block; margin-bottom:4px;">🏥 បញ្ចុះតម្លៃលំនាំដើមម៉ូដ «គ្លីនិក / ដុំធំ» (%)៖</label>
                                    <input type="number" id="phCfgClPct" min="0" max="80" class="form-control" style="width:100%;">
                                </div>
                            </div>
                            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px;">
                                <button type="button" class="btn btn-success" style="flex:1; padding:10px; font-weight:900;" onclick="window.savePhConfigForm()">💾 រក្សាទុកការកំណត់ឱសថស្ថាន</button>
                                ${typeof window.SKMP2Mu === 'object' ? `<button type="button" class="btn btn-outline" style="padding:10px;" onclick="document.getElementById('skmPharmacyProHubModal').style.display='none'; window.SKMP2Mu.open('sell');">📦 បើកបំបែកឯកតា (Pack 2)</button>` : ''}
                            </div>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }
        modal.style.display = 'flex';
        window.switchPhHubTab(defaultTab);
    };

    window.switchPhHubTab = function (t) {
        ['fefo', 'sub', 'dose', 'credit', 'cfg'].forEach(k => {
            const el = document.getElementById(`skmPhTab_${k}`);
            if (el) el.style.display = (k === t) ? 'flex' : 'none';
        });
        document.querySelectorAll('#skmPharmacyProHubModal .skm-ph-tab').forEach(b => {
            const on = b.getAttribute('data-t') === t;
            b.style.background = on ? '#10b981' : '';
            b.style.color = on ? '#fff' : '';
            b.style.borderColor = on ? '#10b981' : '';
        });
        if (t === 'fefo') window.renderPhFefoTab();
        if (t === 'sub') window.renderPhSubstituteTab();
        if (t === 'dose') window.renderPhDoseTab();
        if (t === 'credit') window.renderPhCreditTab();
        if (t === 'cfg') {
            const d = loadPhData();
            document.getElementById('phCfgHardBlock').checked = d.hardBlockExpired !== false;
            document.getElementById('phCfgWsPct').value = d.defaultWholesaleDiscPct ?? 10;
            document.getElementById('phCfgClPct').value = d.defaultClinicDiscPct ?? 15;
        }
    };

    window.savePhConfigForm = async function () {
        const d = loadPhData();
        d.hardBlockExpired = Boolean(document.getElementById('phCfgHardBlock')?.checked);
        d.defaultWholesaleDiscPct = Math.max(0, Math.min(80, parseFloat(document.getElementById('phCfgWsPct')?.value) || 0));
        d.defaultClinicDiscPct = Math.max(0, Math.min(80, parseFloat(document.getElementById('phCfgClPct')?.value) || 0));
        await savePhData(d, true);
        phToast('✅ រក្សាទុកការកំណត់ឱសថស្ថានជោគជ័យ!');
    };

    // --- TAB 1: FEFO & BATCH MANAGEMENT ---
    window.renderPhFefoTab = function () {
        const box = document.getElementById('phFefoBody');
        if (!box) return;
        const mode = document.getElementById('phFefoFilter')?.value || 'alerts';
        const q = (document.getElementById('phFefoSearch')?.value || '').toLowerCase().trim();
        const inv = (window.inventory || []).filter(p => p && p.name);
        const d = loadPhData();

        const rows = [];
        inv.forEach(p => {
            const meta = d.products[String(p.id)] || {};
            const batches = getSortedBatches(p.id);
            const fefo = getActiveFefoStatus(p);
            const hay = `${p.name} ${p.customId || ''} ${meta.genericName || ''} ${batches.map(b => b.batchNo).join(' ')}`.toLowerCase();
            if (q && !hay.includes(q)) return;

            if (mode === 'expired') {
                const hasExp = fefo.blocked || batches.some(b => (daysUntilDate(b.expiry) ?? 1) < 0);
                if (!hasExp) return;
            } else if (mode === 'alerts') {
                const near = (fefo.daysLeft !== null && fefo.daysLeft <= 90) || batches.some(b => (daysUntilDate(b.expiry) ?? 999) <= 90);
                if (!near) return;
            }
            rows.push({ p, meta, batches, fefo });
        });

        rows.sort((a, b) => (a.fefo.daysLeft ?? 9999) - (b.fefo.daysLeft ?? 9999));
        if (!rows.length) {
            box.innerHTML = `<div style="text-align:center; padding:26px; color:var(--text-muted); font-size:13px;">${mode === 'all' ? 'រកមិនឃើញទំនិញទេ។' : '🎉 គ្មានថ្នាំផុតកំណត់ ឬជិតផុតកំណត់ក្នុងរយៈពេល ៩០ ថ្ងៃទេ!'}</div>`;
            return;
        }

        box.innerHTML = rows.slice(0, 80).map(({ p, meta, batches, fefo }) => {
            const pidJs = phEscJs(p.id);
            const badge = fefo.blocked
                ? `<span style="background:rgba(239,68,68,0.2);color:#ef4444;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:900;">⛔ ផុតកំណត់ (${Math.abs(fefo.daysLeft || 0)}ថ្ងៃ)</span>`
                : (fefo.daysLeft !== null && fefo.daysLeft <= 30
                    ? `<span style="background:rgba(245,158,11,0.2);color:#d97706;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:900;">⚠️ សល់ ${fefo.daysLeft} ថ្ងៃ</span>`
                    : (fefo.daysLeft !== null && fefo.daysLeft <= 90
                        ? `<span style="background:rgba(56,189,248,0.2);color:#0284c7;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:800;">📅 សល់ ${fefo.daysLeft} ថ្ងៃ</span>`
                        : `<span style="color:#10b981;font-size:11px;font-weight:800;">✅ ធម្មតា</span>`));
            const batchHtml = batches.length
                ? batches.map((b, bi) => {
                    const dl = daysUntilDate(b.expiry);
                    const col = (dl !== null && dl < 0) ? '#ef4444' : ((dl !== null && dl <= 30) ? '#f59e0b' : '#10b981');
                    return `<span style="display:inline-flex;align-items:center;gap:4px;font-size:11px;background:rgba(15,23,42,0.08);border:1px solid ${col};color:${col};padding:2px 7px;border-radius:8px;font-weight:800;">📦 ${phEsc(b.batchNo || 'Lot')} • EXP ${phEsc(b.expiry || '-')} • <b>${b.qty}</b> <button type="button" style="border:none;background:none;color:#ef4444;cursor:pointer;font-weight:900;padding:0 2px;" onclick="window.deletePhBatch('${pidJs}',${bi})" title="លុបឡូតិ៍">✕</button></span>`;
                }).join(' ')
                : `<span style="font-size:11px;color:var(--text-muted);">EXP មូលដ្ឋាន៖ ${phEsc(p.expiry || 'មិនទាន់ដាក់')}</span>`;

            return `
                <div style="border:1px solid var(--border); border-radius:12px; padding:10px 12px; background:var(--bg-dark); display:flex; flex-direction:column; gap:6px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                        <div>
                            <b style="font-size:13.5px;">${phEsc(p.name)}</b>
                            ${meta.genericName ? `<span style="font-size:11.5px; color:#38bdf8; margin-left:5px;">(${phEsc(meta.genericName)})</span>` : ''}
                            <span style="font-size:11.5px; color:var(--text-muted); margin-left:6px;">ស្តុក៖ <b>${p.qty}</b> ${phEsc(p.unit || '')}</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:6px;">
                            ${badge}
                            ${isMgrOrAdmin() ? `<button type="button" class="btn btn-outline" style="padding:3px 8px; font-size:11px; border-color:#10b981; color:#10b981;" onclick="window.addPhBatchPrompt('${pidJs}')">➕ ថែមឡូតិ៍ (FEFO)</button>` : ''}
                        </div>
                    </div>
                    <div style="display:flex; flex-wrap:wrap; gap:5px;">${batchHtml}</div>
                </div>`;
        }).join('');
    };

    window.addPhBatchPrompt = async function (prodId) {
        const prod = (window.inventory || []).find(p => p && String(p.id) === String(prodId));
        if (!prod) return;
        const batchNo = prompt(`📦 បញ្ចូលលេខឡូតិ៍ថ្មី (Batch/Lot No) សម្រាប់ "${prod.name}"៖`, 'LOT-' + todayIso().replace(/-/g, '').slice(2));
        if (!batchNo) return;
        const exp = prompt('📅 ថ្ងៃផុតកំណត់ (YYYY-MM-DD ឧ. 2027-06-30)៖', '');
        if (!exp || !/^\d{4}-\d{2}-\d{2}$/.test(exp.trim())) return phToast('⚠️ ទម្រង់ថ្ងៃត្រូវជា YYYY-MM-DD (ឧ. 2027-06-30)!', true);
        const qtyStr = prompt('🔢 ចំនួនបញ្ចូលក្នុងឡូតិ៍នេះ (បូកចូលស្តុក POS អូតូ — ដាក់ 0 បើគ្រាន់តែចុះបញ្ជីស្តុកចាស់)៖', '10');
        if (qtyStr === null) return;
        const q = parseInt(qtyStr, 10);
        if (!Number.isFinite(q) || q < 0) return phToast('⚠️ ចំនួនមិនត្រឹមត្រូវ!', true);

        const d = loadPhData();
        const pid = String(prod.id);
        if (!d.products[pid]) d.products[pid] = { genericName: '', strength: '', wholesalePrice: 0, clinicPrice: 0, defaultDosage: '', batches: [] };
        if (!Array.isArray(d.products[pid].batches)) d.products[pid].batches = [];
        const batchQty = q > 0 ? q : Math.max(1, parseInt(prod.qty) || 1);
        d.products[pid].batches.push({ id: 'B_' + Date.now(), batchNo: batchNo.trim(), expiry: exp.trim(), qty: batchQty, addedAt: Date.now() });

        // Sync nearest non-expired expiry to product & optionally add stock
        const sorted = d.products[pid].batches.filter(b => b.qty > 0).sort((a, b) => a.expiry.localeCompare(b.expiry));
        const activeFirst = sorted.find(b => (daysUntilDate(b.expiry) ?? 1) >= 0) || sorted[0];
        if (activeFirst) prod.expiry = activeFirst.expiry;
        if (q > 0) {
            prod.qty = (parseInt(prod.qty) || 0) + q;
            localStorage.setItem(typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${getBranch()}_inv_pro`, JSON.stringify(window.inventory));
            if (window.supabaseClient && navigator.onLine) {
                window.supabaseClient.from('pos_products').update({ qty: prod.qty, expiry: prod.expiry, updated_at: new Date().toISOString() })
                    .eq('id', String(prod.id)).eq('branch_id', getBranch()).then().catch(() => {});
            }
        }
        await savePhData(d, true);
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
        window.renderPhFefoTab();
        phToast(`✅ បានបន្ថែមឡូតិ៍ ${batchNo} (EXP ${exp}) សម្រាប់ "${prod.name}"!`);
    };

    window.deletePhBatch = async function (prodId, batchIdx) {
        if (!confirm('លុបឡូតិ៍ (Batch) នេះចេញ?')) return;
        const d = loadPhData();
        const pid = String(prodId);
        if (d.products[pid] && Array.isArray(d.products[pid].batches)) {
            d.products[pid].batches.splice(batchIdx, 1);
            await savePhData(d, true);
            window.renderPhFefoTab();
        }
    };

    window.sendPhExpiryTelegramReport = async function () {
        const sys = window.sysSettings || {};
        const tok = (sys.orderTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
        const cid = (sys.antiFraudTelegramChatId || sys.orderTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
        if (!tok || !cid) return phToast('⚠️ សូមកំណត់ Telegram Bot Token & Chat ID ក្នុង Admin Settings សិន!', true);

        const expired = [], d30 = [], d90 = [];
        (window.inventory || []).forEach(p => {
            if (!p || !p.name || (parseInt(p.qty) || 0) <= 0) return;
            const st = getActiveFefoStatus(p);
            if (st.daysLeft === null) return;
            if (st.daysLeft < 0) expired.push(`• <b>${phEsc(p.name)}</b> (សល់ ${p.qty}) — EXP ${st.expiry}`);
            else if (st.daysLeft <= 30) d30.push(`• <b>${phEsc(p.name)}</b> (សល់ ${p.qty}) — សល់ ${st.daysLeft} ថ្ងៃ (${st.expiry})`);
            else if (st.daysLeft <= 90) d90.push(`• <b>${phEsc(p.name)}</b> (សល់ ${p.qty}) — សល់ ${st.daysLeft} ថ្ងៃ (${st.expiry})`);
        });
        if (!expired.length && !d30.length && !d90.length) {
            return phToast('🎉 គ្មានថ្នាំផុតកំណត់ ឬជិតផុតកំណត់ក្នុង ៩០ ថ្ងៃទេ!');
        }
        const shop = window.shopName || getBranch();
        const lines = [`💊 <b>របាយការណ៍ថ្នាំផុតកំណត់ (FEFO Alert)</b>`, `🏪 ហាង៖ <b>${phEsc(shop)}</b> • 📅 ${todayIso()}`];
        if (expired.length) lines.push(`\n🔴 <b>ផុតកំណត់ហើយ (${expired.length} មុខ)៖</b>\n` + expired.slice(0, 12).join('\n'));
        if (d30.length) lines.push(`\n🟠 <b>ជិតផុតក្នុង ៣០ ថ្ងៃ (${d30.length} មុខ)៖</b>\n` + d30.slice(0, 12).join('\n'));
        if (d90.length) lines.push(`\n🟡 <b>ជិតផុតក្នុង ៣១–៩០ ថ្ងៃ (${d90.length} មុខ)៖</b>\n` + d90.slice(0, 10).join('\n'));
        try {
            const resp = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: cid, text: lines.join('\n'), parse_mode: 'HTML' })
            });
            if (resp.ok) phToast('✈️ បានផ្ញើរបាយការណ៍ថ្ងៃផុតកំណត់ចូល Telegram រួចរាល់!');
            else phToast('❌ ផ្ញើ Telegram មិនជោគជ័យទេ!', true);
        } catch (e) { phToast('❌ កំហុសបណ្តាញ!', true); }
    };

    // --- TAB 2: GENERIC SUBSTITUTE FINDER ---
    window.renderPhSubstituteTab = function () {
        const box = document.getElementById('phSubBody');
        if (!box) return;
        const q = (document.getElementById('phSubSearch')?.value || '').toLowerCase().trim();
        const d = loadPhData();
        const inv = (window.inventory || []).filter(p => p && p.name);

        let matchedGenerics = new Set();
        if (q) {
            inv.forEach(p => {
                const m = d.products[String(p.id)] || {};
                const g = String(m.genericName || '').trim().toLowerCase();
                if (String(p.name).toLowerCase().includes(q) && g) matchedGenerics.add(g);
                if (g && g.includes(q)) matchedGenerics.add(g);
            });
        }

        const results = inv.filter(p => {
            const m = d.products[String(p.id)] || {};
            const g = String(m.genericName || '').trim().toLowerCase();
            if (!q) return Boolean(g);
            if (g && matchedGenerics.has(g)) return true;
            return String(p.name).toLowerCase().includes(q) || g.includes(q);
        });

        if (!results.length) {
            box.innerHTML = '<div style="text-align:center; padding:26px; color:var(--text-muted); font-size:13px;">រកមិនឃើញថ្នាំដែលមានសារធាតុផ្សំត្រូវគ្នាទេ។ (សូមបញ្ចូល Generic Name ក្នុងផ្ទាំងកែទំនិញជាមុនសិន)</div>';
            return;
        }

        box.innerHTML = results.slice(0, 60).map(p => {
            const m = d.products[String(p.id)] || {};
            const fefo = getActiveFefoStatus(p);
            const qty = parseInt(p.qty) || 0;
            const canAdd = qty > 0 && !fefo.blocked;
            const tierP = getEffectiveTierPrice(p, window.phActivePriceTier);
            return `
                <div style="border:1px solid var(--border); border-radius:12px; padding:10px 12px; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; background:var(--bg-dark);">
                    <div>
                        <b style="font-size:13.5px;">${phEsc(p.name)}</b>
                        <div style="font-size:11.5px; color:#38bdf8; font-weight:700;">🧬 Generic: ${phEsc(m.genericName || '-')} ${phEsc(m.strength || '')}</div>
                        <div style="font-size:11px; color:var(--text-muted);">
                            💵 $${tierP.toFixed(2)} • 📦 ស្តុក៖ <b style="color:${qty > 0 ? '#10b981' : '#ef4444'};">${qty}</b> ${phEsc(p.unit || '')}
                            ${fefo.expiry ? ` • EXP: <b style="color:${fefo.blocked ? '#ef4444' : '#f59e0b'};">${phEsc(fefo.expiry)}</b>` : ''}
                        </div>
                    </div>
                    <button type="button" class="btn ${canAdd ? 'btn-success' : 'btn-outline'}" ${canAdd ? '' : 'disabled'} style="padding:6px 12px; font-size:12px;" onclick="window.addToCart('${phEscJs(p.id)}'); document.getElementById('skmPharmacyProHubModal').style.display='none';">
                        ${fefo.blocked ? '⛔ ផុតកំណត់' : (qty <= 0 ? '❌ អស់ស្តុក' : '➕ ដាក់កន្ត្រក')}
                    </button>
                </div>`;
        }).join('');
    };

    // --- TAB 3: QUICK DOSE PACK / COMPOUNDING ---
    window.renderPhDoseTab = function () {
        const sel = document.getElementById('phDoseCompSel');
        if (sel) {
            const inv = (window.inventory || []).filter(p => p && p.name && (parseInt(p.qty) || 0) > 0);
            sel.innerHTML = '<option value="">-- ជ្រើសថ្នាំបញ្ចូលក្នុងកញ្ចប់ --</option>' +
                inv.slice(0, 300).map(p => `<option value="${phEsc(p.id)}">${phEsc(p.name)} (សល់ ${p.qty} ${phEsc(p.unit || '')})</option>`).join('');
        }
        renderDoseDraftList();
        const savedBox = document.getElementById('phSavedDosePacksList');
        const packs = loadPhData().dosePacks || [];
        if (savedBox) {
            savedBox.innerHTML = packs.length ? packs.map((pk, idx) => `
                <div style="border:1px solid var(--border); border-radius:12px; padding:10px; background:var(--bg-dark); display:flex; flex-direction:column; gap:5px;">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <b style="color:#10b981; font-size:13.5px;">💊 ${phEsc(pk.name)}</b>
                        <b style="color:#f59e0b;">$${Number(pk.priceUsd || 0).toFixed(2)}</b>
                    </div>
                    <div style="font-size:11px; color:var(--text-muted);">${(pk.items || []).map(x => `${phEsc(x.name)} x${x.qty}`).join(' + ')}</div>
                    <div style="font-size:10.5px; color:#38bdf8;">📋 ${phEsc(pk.dosage || '')}</div>
                    <div style="display:flex; gap:6px; margin-top:4px;">
                        <button type="button" class="btn btn-success" style="flex:1; padding:5px 8px; font-size:11.5px;" onclick="window.addSavedDosePackToCart(${idx})">🛒 ដាក់កន្ត្រក</button>
                        <button type="button" class="btn btn-danger" style="padding:5px 8px; font-size:11.5px;" onclick="window.deleteSavedDosePack(${idx})">🗑️</button>
                    </div>
                </div>`).join('') : '<div style="grid-column:1/-1; text-align:center; color:var(--text-muted); padding:16px; font-size:12px;">មិនទាន់មានកញ្ចប់ថ្នាំផ្សំស្រាប់ទេ — បង្កើតខាងលើរួចចុច «រក្សាទុកជាគំរូ»!</div>';
        }
    };

    function renderDoseDraftList() {
        const box = document.getElementById('phDoseDraftList');
        if (!box) return;
        if (!doseDraftItems.length) {
            box.innerHTML = '<span style="color:var(--text-muted);">មិនទាន់បានជ្រើសថ្នាំផ្សំទេ...</span>';
            return;
        }
        let estCost = 0;
        box.innerHTML = doseDraftItems.map((it, i) => {
            const p = (window.inventory || []).find(x => x && String(x.id) === String(it.id));
            estCost += (parseFloat(p?.cost) || 0) * it.qty;
            return `<span style="display:inline-flex;align-items:center;gap:4px;background:rgba(16,185,129,0.14);border:1px solid rgba(16,185,129,0.4);padding:3px 8px;border-radius:999px;margin:2px;">${phEsc(it.name)} <b>x${it.qty}</b> <button type="button" style="border:none;background:none;color:#ef4444;cursor:pointer;font-weight:900;" onclick="window.removePhDoseDraftComp(${i})">✕</button></span>`;
        }).join('') + `<div style="margin-top:5px; font-size:11.5px; color:var(--text-muted);">ដើមទុនថ្នាំប៉ាន់ស្មាន៖ <b>$${estCost.toFixed(2)}</b></div>`;
    }

    window.addPhDoseDraftComp = function () {
        const pid = document.getElementById('phDoseCompSel')?.value;
        const qty = Math.max(1, parseInt(document.getElementById('phDoseCompQty')?.value) || 1);
        if (!pid) return phToast('⚠️ សូមជ្រើសរើសមុខថ្នាំ!', true);
        const prod = (window.inventory || []).find(p => p && String(p.id) === String(pid));
        if (!prod) return;
        const fefo = getActiveFefoStatus(prod);
        if (fefo.blocked && loadPhData().hardBlockExpired !== false) {
            return phToast(`⛔ ថ្នាំ "${prod.name}" ផុតកំណត់ហើយ (${fefo.expiry}) មិនអាចយកមកផ្សំបានទេ!`, true);
        }
        const ex = doseDraftItems.find(x => String(x.id) === String(prod.id));
        if (ex) ex.qty += qty;
        else doseDraftItems.push({ id: String(prod.id), name: prod.name, qty });
        renderDoseDraftList();
    };

    window.removePhDoseDraftComp = function (idx) {
        doseDraftItems.splice(idx, 1);
        renderDoseDraftList();
    };

    function pushDosePackToCart(packObj) {
        if (!Array.isArray(packObj.items) || !packObj.items.length) return;
        const d = loadPhData();
        let totalCost = 0;
        for (const comp of packObj.items) {
            const prod = (window.inventory || []).find(p => p && String(p.id) === String(comp.id));
            if (!prod) return phToast(`⚠️ រកមិនឃើញថ្នាំ "${comp.name}" ក្នុងស្តុក!`, true);
            const fefo = getActiveFefoStatus(prod);
            if (fefo.blocked && d.hardBlockExpired !== false) {
                return phToast(`⛔ ហាមលក់! ថ្នាំ "${prod.name}" ក្នុងកញ្ចប់នេះផុតកំណត់ហើយ (${fefo.expiry})!`, true);
            }
            if ((parseInt(prod.qty) || 0) < comp.qty && !(window.sysSettings && window.sysSettings.preorder)) {
                return phToast(`⚠️ ស្តុក "${prod.name}" សល់តែ ${prod.qty} មិនគ្រប់សម្រាប់កញ្ចប់នេះទេ!`, true);
            }
            totalCost += (parseFloat(prod.cost) || 0) * comp.qty;
        }
        if (!Array.isArray(window.cart)) window.cart = [];
        const rate = window.cartRate || 4000;
        const packId = 'PH_DOSE_' + (packObj.id || Date.now());
        const ex = window.cart.find(c => c && c.id === packId);
        if (ex) {
            ex.cartQty += 1;
            ex.qty = ex.cartQty;
        } else {
            window.cart.push({
                id: packId,
                isDosePack: true,
                name: `💊 ${packObj.name}`,
                category: 'ថ្នាំផ្សំ (Dose Pack)',
                unit: 'កញ្ចប់',
                cost: Number(totalCost.toFixed(4)),
                price: Number(packObj.priceUsd || 0),
                riel: Math.round(Number(packObj.priceUsd || 0) * rate),
                doseItems: packObj.items.map(x => Object.assign({}, x)),
                doseDosage: packObj.dosage || '',
                cartQty: 1,
                qty: 1
            });
        }
        if (typeof window.renderCart === 'function') window.renderCart();
        document.getElementById('skmPharmacyProHubModal').style.display = 'none';
        phToast(`💊 បានដាក់កញ្ចប់ថ្នាំផ្សំ "${packObj.name}" ចូលកន្ត្រក!`);
    }

    window.addDraftDosePackToCart = async function (saveTemplate) {
        const name = (document.getElementById('phDoseName')?.value || '').trim();
        const priceUsd = parseFloat(document.getElementById('phDosePrice')?.value);
        const dosage = (document.getElementById('phDoseInstruction')?.value || '').trim();
        if (!name) return phToast('⚠️ សូមដាក់ឈ្មោះកញ្ចប់ថ្នាំផ្សំ!', true);
        if (isNaN(priceUsd) || priceUsd <= 0) return phToast('⚠️ សូមបញ្ចូលតម្លៃលក់ ($) ឱ្យត្រឹមត្រូវ!', true);
        if (!doseDraftItems.length) return phToast('⚠️ សូមបន្ថែមមុខថ្នាំយ៉ាងតិច ១ មុខ!', true);

        const packObj = { id: 'DP_' + Date.now(), name, priceUsd, dosage, items: doseDraftItems.map(x => Object.assign({}, x)) };
        if (saveTemplate) {
            const d = loadPhData();
            d.dosePacks.unshift(packObj);
            await savePhData(d, true);
        }
        doseDraftItems = [];
        document.getElementById('phDoseName').value = '';
        pushDosePackToCart(packObj);
    };

    window.addSavedDosePackToCart = function (idx) {
        const pk = (loadPhData().dosePacks || [])[idx];
        if (pk) pushDosePackToCart(pk);
    };

    window.deleteSavedDosePack = async function (idx) {
        if (!confirm('លុបគំរូកញ្ចប់ថ្នាំផ្សំនេះ?')) return;
        const d = loadPhData();
        d.dosePacks.splice(idx, 1);
        await savePhData(d, true);
        window.renderPhDoseTab();
    };

    // --- TAB 4: WHOLESALE CREDIT LIMIT & AGING STATEMENT ---
    function computeAgingByCustomer() {
        const d = loadPhData();
        const now = Date.now();
        const map = {};
        (window.invoices || []).forEach(inv => {
            if (!inv) return;
            const st = String(inv.status || 'unpaid').toLowerCase();
            if (st === 'paid' || st === 'cancelled' || st === 'void' || st === 'refunded') return;
            const name = String(inv.customerName || inv.customer || 'អតិថិជនទូទៅ').trim();
            const key = name.toLowerCase();
            const tot = parseFloat(inv.totalAmount || inv.total || 0) || 0;
            const paid = parseFloat(inv.paidUsd || inv.paidAmount || 0) || 0;
            const rem = Math.max(0, tot - paid);
            if (rem <= 0.005) return;
            const ts = Number(inv.timestamp) || Date.parse(inv.date || '') || now;
            const ageDays = Math.max(0, Math.floor((now - ts) / 86400000));

            if (!map[key]) {
                const cm = d.customers[key] || { tier: 'retail', creditLimit: 0, termDays: 30 };
                map[key] = {
                    name, phone: inv.customerPhone || inv.phone || '',
                    tier: cm.tier || 'retail', creditLimit: Number(cm.creditLimit || 0), termDays: Number(cm.termDays || 30),
                    totalDue: 0, d0_15: 0, d16_30: 0, d31_60: 0, d60p: 0, maxAge: 0, invoices: []
                };
            }
            const row = map[key];
            row.totalDue += rem;
            if (ageDays <= 15) row.d0_15 += rem;
            else if (ageDays <= 30) row.d16_30 += rem;
            else if (ageDays <= 60) row.d31_60 += rem;
            else row.d60p += rem;
            if (ageDays > row.maxAge) row.maxAge = ageDays;
            if (!row.phone && (inv.customerPhone || inv.phone)) row.phone = inv.customerPhone || inv.phone;
            row.invoices.push({ id: inv.id || inv.invoiceNo, date: inv.date || '', total: tot, paid, rem, ageDays });
        });
        return Object.values(map).sort((a, b) => b.totalDue - a.totalDue);
    }

    window.renderPhCreditTab = function () {
        const kpiBox = document.getElementById('phCreditKpis');
        const body = document.getElementById('phCreditBody');
        if (!kpiBox || !body) return;
        const q = (document.getElementById('phCreditSearch')?.value || '').toLowerCase().trim();
        const list = computeAgingByCustomer();

        const totAll = list.reduce((s, r) => s + r.totalDue, 0);
        const tot30p = list.reduce((s, r) => s + r.d31_60 + r.d60p, 0);
        const overLimCnt = list.filter(r => r.creditLimit > 0 && r.totalDue >= r.creditLimit).length;

        kpiBox.innerHTML = `
            <div style="padding:10px;border-radius:10px;border:1px solid rgba(245,158,11,0.4);background:rgba(245,158,11,0.08);"><div style="font-size:11px;color:var(--text-muted);">📒 សរុបបំណុលត្រូវទារ</div><div style="font-size:18px;font-weight:900;color:#f59e0b;">$${totAll.toFixed(2)}</div></div>
            <div style="padding:10px;border-radius:10px;border:1px solid rgba(239,68,68,0.4);background:rgba(239,68,68,0.08);"><div style="font-size:11px;color:var(--text-muted);">⏰ ហួស ៣០ ថ្ងៃ (Overdue)</div><div style="font-size:18px;font-weight:900;color:#ef4444;">$${tot30p.toFixed(2)}</div></div>
            <div style="padding:10px;border-radius:10px;border:1px solid rgba(56,189,248,0.4);background:rgba(56,189,248,0.08);"><div style="font-size:11px;color:var(--text-muted);">🏥 ម៉ូយលើសព្រំដែនជំពាក់</div><div style="font-size:18px;font-weight:900;color:#38bdf8;">${overLimCnt} នាក់</div></div>`;

        const filtered = q ? list.filter(r => r.name.toLowerCase().includes(q) || String(r.phone || '').includes(q)) : list;
        if (!filtered.length) {
            body.innerHTML = '<div style="text-align:center; padding:26px; color:var(--text-muted);">🎉 គ្មានម៉ូយជំពាក់ប្រាក់ទេ!</div>';
            return;
        }
        body.innerHTML = filtered.map(r => {
            const nameJs = phEscJs(r.name);
            const over = r.creditLimit > 0 && r.totalDue >= r.creditLimit;
            const overdue = r.maxAge > r.termDays;
            return `
                <div style="border:1px solid ${over || overdue ? '#ef4444' : 'var(--border)'}; border-radius:12px; padding:11px 13px; background:var(--bg-dark); display:flex; flex-direction:column; gap:6px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                        <div>
                            <b style="font-size:14px;">👤 ${phEsc(r.name)}</b>
                            <span style="font-size:11px; color:var(--text-muted); margin-left:6px;">📞 ${phEsc(r.phone || '-')} • ${r.invoices.length} វិក្កយបត្រ</span>
                            ${over ? '<span style="margin-left:6px;background:rgba(239,68,68,0.2);color:#ef4444;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:900;">🚨 លើសព្រំដែន</span>' : ''}
                            ${overdue ? `<span style="margin-left:5px;background:rgba(245,158,11,0.2);color:#d97706;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:900;">⏰ យូរ ${r.maxAge} ថ្ងៃ</span>` : ''}
                        </div>
                        <b style="font-size:16px; color:#ef4444;">$${r.totalDue.toFixed(2)}</b>
                    </div>
                    <div style="display:flex; gap:10px; flex-wrap:wrap; font-size:11px; color:var(--text-muted);">
                        <span>0-15ថ្ងៃ: <b>$${r.d0_15.toFixed(2)}</b></span>
                        <span>16-30ថ្ងៃ: <b>$${r.d16_30.toFixed(2)}</b></span>
                        <span style="color:#f59e0b;">31-60ថ្ងៃ: <b>$${r.d31_60.toFixed(2)}</b></span>
                        <span style="color:#ef4444;">>60ថ្ងៃ: <b>$${r.d60p.toFixed(2)}</b></span>
                        <span>ព្រំដែន: <b>${r.creditLimit > 0 ? '$' + r.creditLimit.toFixed(0) : 'មិនកំណត់'}</b> (${r.termDays}ថ្ងៃ)</span>
                    </div>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="btn btn-primary" style="padding:5px 10px; font-size:11.5px;" onclick="window.printPhCustomerStatement('${nameJs}')">🖨️ ព្រីនតារាងទារបំណុល + KHQR</button>
                        <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:11.5px;" onclick="window.editPhCustomerCreditPrompt('${nameJs}')">⚙️ កំណត់ព្រំដែន & តម្លៃម៉ូយ</button>
                    </div>
                </div>`;
        }).join('');
    };

    window.editPhCustomerCreditPrompt = async function (custName) {
        const cur = getCustMeta(custName);
        const tier = prompt(`🏷️ កំណត់កម្រិតតម្លៃសម្រាប់ "${custName}" (វាយ: retail, wholesale ឬ clinic)៖`, cur.tier || 'wholesale');
        if (!tier) return;
        const limStr = prompt(`💳 ព្រំដែនជំពាក់អតិបរមា ($) សម្រាប់ "${custName}" (វាយ 0 = មិនកំណត់)៖`, String(cur.creditLimit || 500));
        if (limStr === null) return;
        const termStr = prompt('📅 រយៈពេលសងបំណុល (ថ្ងៃ ឧ. 15 ឬ 30)៖', String(cur.termDays || 30));
        if (termStr === null) return;

        const d = loadPhData();
        d.customers[String(custName).trim().toLowerCase()] = {
            tier: ['retail', 'wholesale', 'clinic'].includes(tier.trim().toLowerCase()) ? tier.trim().toLowerCase() : 'retail',
            creditLimit: Math.max(0, parseFloat(limStr) || 0),
            termDays: Math.max(1, parseInt(termStr) || 30)
        };
        await savePhData(d, true);
        window.renderPhCreditTab();
        phToast(`✅ រក្សាទុកលក្ខខណ្ឌម៉ូយ "${custName}" រួចរាល់!`);
    };

    window.printPhCustomerStatement = function (custName) {
        const row = computeAgingByCustomer().find(r => r.name.toLowerCase() === String(custName || '').toLowerCase());
        if (!row) return;
        const shop = window.shopName || localStorage.getItem(`ks2_${getBranch()}_shop_name`) || 'ឱសថស្ថាន';
        const phone = window.shopPhone || localStorage.getItem(`ks2_${getBranch()}_shop_phone`) || '';
        const sys = window.sysSettings || {};
        const rate = window.cartRate || 4000;
        let qrSrc = '';
        if (sys.bakongId && typeof window.getBakongQrImageUrl === 'function') {
            qrSrc = window.getBakongQrImageUrl(sys.bakongId, sys.bakongName || shop, row.totalDue, 'USD');
        } else {
            qrSrc = window.shopQR || sys.menuQR || '';
        }
        const html = `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title>Statement - ${phEsc(row.name)}</title>
            <link href="https://fonts.googleapis.com/css2?family=Battambang:wght@400;700&display=swap" rel="stylesheet">
            <style>body{font-family:'Battambang',sans-serif;padding:24px;color:#0f172a;max-width:740px;margin:0 auto;} table{width:100%;border-collapse:collapse;margin:14px 0;font-size:13px;} th,td{border:1px solid #cbd5e1;padding:7px 9px;} th{background:#f1f5f9;} @media print{.np{display:none;}}</style></head><body>
            <h2 style="margin:0;color:#0f766e;">📒 តារាងសង្ខេបបំណុលអតិថិជនបោះដុំ (Customer Statement)</h2>
            <div style="font-size:13px;color:#475569;margin:4px 0 12px;">🏪 <b>${phEsc(shop)}</b> ${phone ? '• ' + phEsc(phone) : ''} | 📅 ថ្ងៃទី៖ ${todayIso()}</div>
            <div style="padding:10px 14px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;font-size:13px;">
                👤 ម៉ូយ៖ <b>${phEsc(row.name)}</b> ${row.phone ? `(${phEsc(row.phone)})` : ''} • រយៈពេលសង៖ ${row.termDays} ថ្ងៃ
            </div>
            <table><thead><tr><th>#</th><th>លេខវិក្កយបត្រ</th><th>កាលបរិច្ឆេទ</th><th>ចំនួនថ្ងៃ</th><th style="text-align:right;">សរុប</th><th style="text-align:right;">បង់រួច</th><th style="text-align:right;">នៅខ្វះ</th></tr></thead>
            <tbody>${row.invoices.map((iv, i) => `<tr><td>${i + 1}</td><td>${phEsc(iv.id)}</td><td>${phEsc(iv.date)}</td><td>${iv.ageDays} ថ្ងៃ</td><td style="text-align:right;">$${iv.total.toFixed(2)}</td><td style="text-align:right;">$${iv.paid.toFixed(2)}</td><td style="text-align:right;font-weight:700;color:#dc2626;">$${iv.rem.toFixed(2)}</td></tr>`).join('')}</tbody></table>
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px;border-top:2px solid #0f172a;padding-top:12px;">
                <div>
                    <div style="font-size:16px;font-weight:700;color:#dc2626;">សរុបប្រាក់ត្រូវទូទាត់៖ $${row.totalDue.toFixed(2)}</div>
                    <div style="font-size:14px;font-weight:700;color:#475569;">(${Math.round(row.totalDue * rate).toLocaleString()} ៛)</div>
                </div>
                ${qrSrc ? `<div style="text-align:center;"><div style="font-size:11.5px;font-weight:700;">ស្កេន KHQR ដើម្បីទូទាត់</div><img src="${qrSrc}" style="width:140px;height:140px;object-fit:contain;border:1px solid #cbd5e1;border-radius:8px;padding:4px;"></div>` : ''}
            </div>
            <div class="np" style="text-align:center;margin-top:18px;"><button onclick="window.print()" style="padding:10px 22px;background:#0f766e;color:#fff;border:none;border-radius:10px;cursor:pointer;font-weight:700;">🖨️ បោះពុម្ពតារាងទារបំណុល</button></div>
            </body></html>`;
        const w = window.open('', '_blank', 'width=800,height=900');
        if (w) { w.document.write(html); w.document.close(); }
        else {
            const old = document.getElementById('skmPhStmtFr'); if (old) old.remove();
            const fr = document.createElement('iframe'); fr.id = 'skmPhStmtFr'; fr.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden;';
            document.body.appendChild(fr); fr.contentWindow.document.write(html); fr.contentWindow.document.close();
            setTimeout(() => { fr.contentWindow.focus(); fr.contentWindow.print(); }, 350);
        }
    };

    window.sendPhAgingTelegramSummary = async function () {
        const sys = window.sysSettings || {};
        const tok = (sys.orderTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
        const cid = (sys.antiFraudTelegramChatId || sys.orderTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
        if (!tok || !cid) return phToast('⚠️ សូមកំណត់ Telegram Bot Token & Chat ID សិន!', true);
        const list = computeAgingByCustomer();
        if (!list.length) return phToast('🎉 គ្មានបំណុលម៉ូយបោះដុំទេ!');
        const tot = list.reduce((s, r) => s + r.totalDue, 0);
        const lines = list.slice(0, 15).map((r, i) => `${i + 1}. <b>${phEsc(r.name)}</b> — <b>$${r.totalDue.toFixed(2)}</b> (${r.invoices.length} ប័ណ្ណ • យូរ ${r.maxAge} ថ្ងៃ)`).join('\n');
        const msg = `📒 <b>សង្ខេបបំណុលម៉ូយបោះដុំ (${todayIso()})</b>\n🏪 ហាង៖ <b>${phEsc(window.shopName || getBranch())}</b>\n💰 សរុបត្រូវទារ៖ <b>$${tot.toFixed(2)}</b>\n\n${lines}`;
        try {
            const r = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: cid, text: msg, parse_mode: 'HTML' })
            });
            if (r.ok) phToast('✈️ បានផ្ញើសង្ខេបបំណុលចូល Telegram រួចរាល់!');
            else phToast('❌ ផ្ញើ Telegram បរាជ័យ!', true);
        } catch (e) { phToast('❌ កំហុសបណ្តាញ!', true); }
    };

    // -------------------------------------------------------------------------
    // HOOKS INTO POS, INVENTORY, CUSTOMER & ADVANCED TOOLBAR (100% GATED!)
    // -------------------------------------------------------------------------
    function syncPharmacyToolbarButtons() {
        const on = window.isPharmacyProEnabled();
        const advBar = document.getElementById('skmPosAdvancedBar');
        let phBar = document.getElementById('skmPhPosBtns');
        if (!on) {
            if (phBar) phBar.style.display = 'none';
            const tBar = document.getElementById('skmPhTierBar');
            if (tBar) tBar.style.display = 'none';
            return;
        }
        if (advBar) {
            if (!phBar) {
                phBar = document.createElement('span');
                phBar.id = 'skmPhPosBtns';
                phBar.style.cssText = 'display:inline-flex; gap:6px; flex-wrap:wrap;';
                phBar.innerHTML = `
                    <button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#10b981; color:#10b981;" onclick="window.openPharmacyProHub('fefo')">💊 ឱសថស្ថាន Pro</button>
                    <button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#38bdf8; color:#38bdf8;" onclick="window.openPharmacyProHub('sub')">🔄 ថ្នាំជំនួស</button>
                    <button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#a855f7; color:#a855f7;" onclick="window.openPharmacyProHub('dose')">🧪 ផ្សំថ្នាំ</button>
                    <button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#f59e0b; color:#f59e0b;" onclick="window.openPharmacyProHub('credit')">📒 បំណុលដុំ</button>`;
                advBar.appendChild(phBar);
            }
            phBar.style.display = 'inline-flex';
            advBar.style.display = 'flex';
        }
        updatePhCartTierBarUI();
    }

    function attachPharmacyHooks() {
        // 1. Hook syncAdvancedPosButtons
        if (typeof window.syncAdvancedPosButtons === 'function' && !window.syncAdvancedPosButtons.__skmPhHooked) {
            const _origSync = window.syncAdvancedPosButtons;
            window.syncAdvancedPosButtons = function () {
                const r = _origSync.apply(this, arguments);
                syncPharmacyToolbarButtons();
                return r;
            };
            window.syncAdvancedPosButtons.__skmPhHooked = true;
        }

        // 2. Hook addToCart: Hard Expiry Block + Near-Expiry Warn + Auto Wholesale Tier Pricing
        if (typeof window.addToCart === 'function' && !window.addToCart.__skmPhHooked) {
            const _origAdd = window.addToCart;
            window.addToCart = function (id) {
                if (!window.isPharmacyProEnabled()) return _origAdd.apply(this, arguments);
                const prod = (window.inventory || []).find(i => i && String(i.id) === String(id));
                if (prod) {
                    const d = loadPhData();
                    const fefo = getActiveFefoStatus(prod);
                    if (fefo.blocked && d.hardBlockExpired !== false) {
                        phToast(`⛔ ហាមលក់! ថ្នាំ "${prod.name}" ផុតកំណត់តាំងពី ${fefo.expiry} ហើយ!`, true);
                        return;
                    }
                    if (fefo.warn && fefo.daysLeft !== null) {
                        phToast(`⚠️ ប្រយ័ត្ន៖ "${prod.name}" ជិតផុតកំណត់ (សល់ ${fefo.daysLeft} ថ្ងៃ • EXP ${fefo.expiry})`, false);
                    }
                }
                const res = _origAdd.apply(this, arguments);
                // Apply active wholesale/clinic price tier to newly added/updated item
                if (prod && window.phActivePriceTier !== 'retail') {
                    const ci = (window.cart || []).find(c => c && String(c.id) === String(prod.id));
                    if (ci && !ci.isFoc && !ci.isDosePack && !ci.isCombo) {
                        const tp = getEffectiveTierPrice(prod, window.phActivePriceTier);
                        ci.phOverridePrice = tp;
                        ci.phPriceTier = window.phActivePriceTier;
                        ci.price = tp;
                        if (typeof window.renderCart === 'function') window.renderCart();
                    }
                }
                return res;
            };
            window.addToCart.__skmPhHooked = true;
        }

        // 3. Hook checkout: Credit Limit Guard + FEFO Batch Deduction
        if (typeof window.checkout === 'function' && !window.checkout.__skmPhHooked) {
            const _origCheckout = window.checkout;
            window.checkout = function (status) {
                if (!window.isPharmacyProEnabled()) return _origCheckout.apply(this, arguments);
                const d = loadPhData();

                // A. Final Hard Expiry check before checkout
                if (d.hardBlockExpired !== false) {
                    for (const c of (window.cart || [])) {
                        if (!c || c.isCombo || c.isDosePack || c.skmMultiUnit) continue;
                        const prod = (window.inventory || []).find(p => p && String(p.id) === String(c.focBaseId || c.id));
                        if (prod) {
                            const st = getActiveFefoStatus(prod);
                            if (st.blocked) {
                                phToast(`⛔ ហាមទូទាត់! "${prod.name}" ផុតកំណត់ហើយ (${st.expiry})!`, true);
                                return;
                            }
                        }
                    }
                }

                // B. Wholesale Credit Limit Guard on unpaid checkout
                if (status === 'unpaid') {
                    const cName = (document.getElementById('posCustomerName')?.value || '').trim();
                    const cm = getCustMeta(cName);
                    if (cName && Number(cm.creditLimit || 0) > 0) {
                        const curDebt = getCustomerUnpaidTotal(cName);
                        const nextDebt = curDebt + (parseFloat(window.cartFinalUsd) || 0);
                        if (nextDebt > Number(cm.creditLimit)) {
                            const msg = `⚠️ លើសព្រំដែនជំពាក់ម៉ូយ "${cName}"!\nជំពាក់ចាស់៖ $${curDebt.toFixed(2)} + ថ្មី $${(window.cartFinalUsd || 0).toFixed(2)} = $${nextDebt.toFixed(2)}\nព្រំដែនកំណត់៖ $${Number(cm.creditLimit).toFixed(2)}`;
                            if (!isMgrOrAdmin()) {
                                phToast(msg + ' (មានតែ Admin/Manager ទើបអនុញ្ញាតលើសព្រំដែនបាន)', true);
                                return;
                            }
                            if (!confirm(msg + '\n\nតើ Admin/Manager យល់ព្រមអនុញ្ញាតឱ្យជំពាក់លើសព្រំដែនដែរឬទេ?')) return;
                        }
                    }
                }

                // C. Stamp FEFO batch labels onto cart items before pos.js renders receipt
                if (status !== 'preorder') {
                    (window.cart || []).forEach(c => {
                        if (!c || c.isCombo || c.skmMultiUnit) return;
                        if (c.isDosePack && Array.isArray(c.doseItems)) {
                            c.doseItems.forEach(comp => deductFefoBatchesForSale(comp.id, (parseInt(comp.qty) || 1) * (parseInt(c.cartQty) || 1)));
                        } else {
                            const pid = c.focBaseId || c.id;
                            const lbl = deductFefoBatchesForSale(pid, c.cartQty || 1);
                            if (lbl) c.phBatchLabel = lbl;
                        }
                    });
                }

                return _origCheckout.apply(this, arguments);
            };
            window.checkout.__skmPhHooked = true;
        }

        // 4. Hook autoFillCustomerPhone: Auto-switch Wholesale/Clinic Price Tier when selecting a client!
        if (typeof window.autoFillCustomerPhone === 'function' && !window.autoFillCustomerPhone.__skmPhHooked) {
            const _origAutoFill = window.autoFillCustomerPhone;
            window.autoFillCustomerPhone = function (mode) {
                const r = _origAutoFill.apply(this, arguments);
                if (window.isPharmacyProEnabled() && mode === 'pos') {
                    const cName = (document.getElementById('posCustomerName')?.value || '').trim();
                    const cm = getCustMeta(cName);
                    if (cm.tier && cm.tier !== window.phActivePriceTier) {
                        window.setPhPriceTier(cm.tier, false);
                    } else {
                        updatePhCartTierBarUI();
                    }
                }
                return r;
            };
            window.autoFillCustomerPhone.__skmPhHooked = true;
        }

        // 5. Hook openProductModal / editProduct / saveProduct: Inject Pharmacy fields into #productModal ONLY when ON!
        function ensureProductModalPhBox(prodId) {
            const body = document.querySelector('#productModal .modal-body');
            if (!body) return;
            let box = document.getElementById('skmPhProductFieldsBox');
            if (!window.isPharmacyProEnabled()) {
                if (box) box.style.display = 'none';
                return;
            }
            if (!box) {
                box = document.createElement('div');
                box.id = 'skmPhProductFieldsBox';
                box.style.cssText = 'margin-top:14px; padding:12px; border-radius:10px; border:1px dashed #10b981; background:rgba(16,185,129,0.06);';
                box.innerHTML = `
                    <div style="font-weight:900; color:#10b981; margin-bottom:8px; font-size:13px;">💊 ព័ត៌មានឱសថស្ថាន & តម្លៃបោះដុំ (Pharmacy Pro)</div>
                    <div class="form-row">
                        <div style="flex:1.5;"><label>សារធាតុផ្សំ (Generic Name)</label><input type="text" id="phProdGeneric" class="form-control" placeholder="ឧ. Paracetamol" style="width:100%;"></div>
                        <div><label>កម្រិត (Strength)</label><input type="text" id="phProdStrength" class="form-control" placeholder="ឧ. 500mg" style="width:100%;"></div>
                    </div>
                    <div class="form-row" style="margin-top:8px;">
                        <div><label>📦 តម្លៃបោះដុំ ($)</label><input type="number" step="0.01" id="phProdWsPrice" class="form-control" placeholder="0.00" style="width:100%;"></div>
                        <div><label>🏥 តម្លៃគ្លីនិក / ដុំធំ ($)</label><input type="number" step="0.01" id="phProdClPrice" class="form-control" placeholder="0.00" style="width:100%;"></div>
                    </div>
                    <div style="margin-top:8px;">
                        <label>🏷️ របៀបលេបថ្នាំលំនាំដើម (Default Dosage)</label>
                        <input type="text" id="phProdDosage" class="form-control" placeholder="ឧ. ព្រឹក ១ គ្រាប់ • ល្ងាច ១ គ្រាប់ (ក្រោយបាយ)" style="width:100%;">
                    </div>`;
                body.appendChild(box);
            }
            box.style.display = 'block';
            const meta = prodId ? getProdMeta(prodId) : {};
            document.getElementById('phProdGeneric').value = meta.genericName || '';
            document.getElementById('phProdStrength').value = meta.strength || '';
            document.getElementById('phProdWsPrice').value = meta.wholesalePrice > 0 ? meta.wholesalePrice : '';
            document.getElementById('phProdClPrice').value = meta.clinicPrice > 0 ? meta.clinicPrice : '';
            document.getElementById('phProdDosage').value = meta.defaultDosage || '';
        }

        if (typeof window.openProductModal === 'function' && !window.openProductModal.__skmPhHooked) {
            const _origOpm = window.openProductModal;
            window.openProductModal = function () {
                const r = _origOpm.apply(this, arguments);
                setTimeout(() => ensureProductModalPhBox(''), 20);
                return r;
            };
            window.openProductModal.__skmPhHooked = true;
        }
        if (typeof window.editProduct === 'function' && !window.editProduct.__skmPhHooked) {
            const _origEp = window.editProduct;
            window.editProduct = function (id) {
                const r = _origEp.apply(this, arguments);
                setTimeout(() => ensureProductModalPhBox(id), 20);
                return r;
            };
            window.editProduct.__skmPhHooked = true;
        }
        if (typeof window.saveProduct === 'function' && !window.saveProduct.__skmPhHooked) {
            const _origSp = window.saveProduct;
            window.saveProduct = async function () {
                const phOn = window.isPharmacyProEnabled();
                const editId = document.getElementById('pId')?.value || '';
                const genericName = phOn ? (document.getElementById('phProdGeneric')?.value || '').trim() : '';
                const strength = phOn ? (document.getElementById('phProdStrength')?.value || '').trim() : '';
                const wholesalePrice = phOn ? (parseFloat(document.getElementById('phProdWsPrice')?.value) || 0) : 0;
                const clinicPrice = phOn ? (parseFloat(document.getElementById('phProdClPrice')?.value) || 0) : 0;
                const defaultDosage = phOn ? (document.getElementById('phProdDosage')?.value || '').trim() : '';
                const prevLen = (window.inventory || []).length;

                const r = await _origSp.apply(this, arguments);
                if (phOn) {
                    const targetProd = editId
                        ? (window.inventory || []).find(p => p && String(p.id) === String(editId))
                        : ((window.inventory || []).length > prevLen ? window.inventory[window.inventory.length - 1] : null);
                    if (targetProd) {
                        const d = loadPhData();
                        const pid = String(targetProd.id);
                        const cur = d.products[pid] || { batches: [] };
                        d.products[pid] = Object.assign({}, cur, { genericName, strength, wholesalePrice, clinicPrice, defaultDosage });
                        await savePhData(d, true);
                    }
                }
                return r;
            };
            window.saveProduct.__skmPhHooked = true;
        }

        // 6. Hook openCustomerModal / editCustomer / saveCustomer: Wholesale Tier & Credit Limit fields ONLY when ON!
        function ensureCustomerModalPhBox(custName) {
            const body = document.querySelector('#customerModal .modal-body');
            if (!body) return;
            let box = document.getElementById('skmPhCustFieldsBox');
            if (!window.isPharmacyProEnabled()) {
                if (box) box.style.display = 'none';
                return;
            }
            if (!box) {
                box = document.createElement('div');
                box.id = 'skmPhCustFieldsBox';
                box.style.cssText = 'margin-top:14px; padding:10px; border-radius:10px; border:1px dashed #10b981; background:rgba(16,185,129,0.06); display:flex; flex-direction:column; gap:8px;';
                box.innerHTML = `
                    <div style="font-weight:900; color:#10b981; font-size:12.5px;">🏥 កម្រិតម៉ូយបោះដុំ & ព្រំដែនជំពាក់</div>
                    <div>
                        <label style="font-size:12px; display:block; margin-bottom:3px;">កម្រិតតម្លៃម៉ូយ</label>
                        <select id="phCustTier" class="form-control" style="width:100%;">
                            <option value="retail">💊 ភ្ញៀវលក់រាយ (Retail)</option>
                            <option value="wholesale">📦 ម៉ូយបោះដុំ (Wholesale)</option>
                            <option value="clinic">🏥 គ្លីនិក / ដុំធំ (Clinic)</option>
                        </select>
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                        <div><label style="font-size:12px; display:block; margin-bottom:3px;">ព្រំដែនជំពាក់ ($)</label><input type="number" id="phCustLimit" min="0" class="form-control" placeholder="0 = មិនកំណត់" style="width:100%;"></div>
                        <div><label style="font-size:12px; display:block; margin-bottom:3px;">រយៈពេលសង (ថ្ងៃ)</label><input type="number" id="phCustTerm" min="1" value="30" class="form-control" style="width:100%;"></div>
                    </div>`;
                body.appendChild(box);
            }
            box.style.display = 'flex';
            const cm = getCustMeta(custName);
            document.getElementById('phCustTier').value = cm.tier || 'retail';
            document.getElementById('phCustLimit').value = cm.creditLimit > 0 ? cm.creditLimit : '';
            document.getElementById('phCustTerm').value = cm.termDays || 30;
        }

        if (typeof window.openCustomerModal === 'function' && !window.openCustomerModal.__skmPhHooked) {
            const _origOcm = window.openCustomerModal;
            window.openCustomerModal = function () {
                const r = _origOcm.apply(this, arguments);
                setTimeout(() => ensureCustomerModalPhBox(''), 20);
                return r;
            };
            window.openCustomerModal.__skmPhHooked = true;
        }
        if (typeof window.editCustomer === 'function' && !window.editCustomer.__skmPhHooked) {
            const _origEc = window.editCustomer;
            window.editCustomer = function (id) {
                const r = _origEc.apply(this, arguments);
                const c = (window.customers || []).find(i => i && String(i.id) === String(id));
                setTimeout(() => ensureCustomerModalPhBox(c ? c.name : ''), 20);
                return r;
            };
            window.editCustomer.__skmPhHooked = true;
        }
        if (typeof window.saveCustomer === 'function' && !window.saveCustomer.__skmPhHooked) {
            const _origSc = window.saveCustomer;
            window.saveCustomer = async function () {
                const phOn = window.isPharmacyProEnabled();
                const cName = (document.getElementById('cName')?.value || '').trim();
                const tier = phOn ? (document.getElementById('phCustTier')?.value || 'retail') : 'retail';
                const creditLimit = phOn ? (parseFloat(document.getElementById('phCustLimit')?.value) || 0) : 0;
                const termDays = phOn ? (parseInt(document.getElementById('phCustTerm')?.value) || 30) : 30;
                const r = await _origSc.apply(this, arguments);
                if (phOn && cName) {
                    const d = loadPhData();
                    d.customers[cName.toLowerCase()] = { tier, creditLimit, termDays };
                    await savePhData(d, true);
                }
                return r;
            };
            window.saveCustomer.__skmPhHooked = true;
        }
    }

    function bootPharmacyPro() {
        attachPharmacyHooks();
        syncPharmacyToolbarButtons();
        setTimeout(() => { attachPharmacyHooks(); syncPharmacyToolbarButtons(); }, 1000);
        setTimeout(() => { attachPharmacyHooks(); syncPharmacyToolbarButtons(); }, 2600);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootPharmacyPro);
    else bootPharmacyPro();
})();
