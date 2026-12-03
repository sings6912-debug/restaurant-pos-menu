/**
 * ============================================================================
 * SKM INTEGRATE POS — SPICY NOODLE PRO SUITE v11.8
 * File: pos_spicy_noodle_pro.js (Root Folder)
 * STRICT DEFAULT OFF FOR ALL BRANCHES!
 * Single Source of Truth: Admin Settings -> Tab 9 -> 9.3 `proFeatures.spicyNoodlePro === true`
 * Zero Crab / Zero VIP Clutter — Built 100% for Spicy Noodle Shops (ហាងមីហឹរ)!
 *
 * Core Features:
 *   1. Per-Bowl Spice Level Picker (0, 0.5, 1, 2, 3, 4, 5, 6, 7) with High-Contrast Badges
 *   2. 1-Click Spicy Noodle Quick Notes (អត់ផ្សិត, អត់បន្លែ, អត់ស្ពៃ, អត់គីមឈី, ទឹកស៊ុបដាច់...)
 *   3. Optional Spicy Noodle Add-On Toppings (+ពងទា, +ប្រហិត, +សាច់គោ, +ឈីស, +មីថែម)
 *   4. Smart Auto-Split Bowl (បំបែកចានអូតូ ពេលតុតែ ១ ហៅមីដូចគ្នា តែកម្រិតហឹរ ឬ Note ខុសគ្នា)
 *   5. Dedicated Spicy Noodle Settings Modal + JSON Backup/Restore (Zero extra Supabase tables)
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_SPICY_NOODLE_PRO_READY__) return;
    window.__SKM_SPICY_NOODLE_PRO_READY__ = true;

    const getBranch = () => (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
    const getPF = () => (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
    const isMgrOrAdmin = () => {
        const r = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
        return r === 'admin' || r === 'manager';
    };

    window.isSpicyNoodleProEnabled = function () {
        return getPF().spicyNoodlePro === true;
    };

    const snEsc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const snEscJs = (s) => snEsc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' '));
    const snToast = (msg, err = false) => {
        if (typeof window.showToast === 'function') window.showToast(msg, Boolean(err));
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    };

    const SN_CFG_KEY = () => `ks2_${getBranch()}_spicy_noodle_cfg_v1`;

    const DEFAULT_SN_CFG = {
        _updatedAt: 0,
        autoPopupOnNoodleClick: false,
        noodleKeywords: 'មីហឹរ, មី, ស៊ុប, តុកប៉ុក, spicy, noodle, ramen, soup',
        spiceLevels: '0, 0.5, 1, 2, 3, 4, 5, 6, 7',
        quickNotes: 'អត់ផ្សិត, អត់បន្លែ, អត់ស្ពៃ, អត់គីមឈី, អត់សាច់គោ, អត់គ្រឿងសមុទ្រ, ទឹកស៊ុបដាច់, មីស្រស់, អត់ប៊ីចេង',
        addonsList: '🥚 ពងទា:0.50, 🍢 ប្រហិត:0.75, 🥩 សាច់គោថែម:1.50, 🧀 ឈីស:0.75, 🍜 មីថែម:0.75'
    };

    function loadSnCfg() {
        let localObj = {};
        try { localObj = JSON.parse(localStorage.getItem(SN_CFG_KEY()) || '{}') || {}; } catch (e) {}
        const cloudObj = (window.sysSettings && window.sysSettings.spicyNoodleCfg && typeof window.sysSettings.spicyNoodleCfg === 'object')
            ? window.sysSettings.spicyNoodleCfg : {};
        return Number(cloudObj._updatedAt || 0) >= Number(localObj._updatedAt || 0)
            ? Object.assign({}, DEFAULT_SN_CFG, localObj, cloudObj)
            : Object.assign({}, DEFAULT_SN_CFG, cloudObj, localObj);
    }

    async function saveSnCfg(nextCfg, syncCloud = true) {
        const stamped = Object.assign({}, nextCfg, { _updatedAt: Date.now() });
        try { localStorage.setItem(SN_CFG_KEY(), JSON.stringify(stamped)); } catch (e) {}
        if (!window.sysSettings) window.sysSettings = {};
        window.sysSettings.spicyNoodleCfg = stamped;
        try {
            const sk = typeof window.getBranchKey === 'function' ? window.getBranchKey('sys_settings') : `ks2_${getBranch()}_sys_settings`;
            localStorage.setItem(sk, JSON.stringify(window.sysSettings));
        } catch (e) {}
        if (syncCloud && typeof window.saveData === 'function') {
            try { await window.saveData(window.userAccounts); } catch (e) {}
        }
    }

    function parseCsv(str) {
        return String(str || '').split(',').map(s => s.trim()).filter(Boolean);
    }

    function parseAddons(str) {
        return String(str || '').split(',').map(part => {
            const t = part.trim();
            if (!t) return null;
            const idx = t.lastIndexOf(':');
            if (idx === -1) return { name: t, price: 0 };
            const name = t.slice(0, idx).trim();
            const price = Math.max(0, parseFloat(t.slice(idx + 1).replace(/[^0-9.]/g, '')) || 0);
            return name ? { name, price } : null;
        }).filter(Boolean);
    }

    function serializeAddons(arr) {
        return (arr || []).filter(x => x && x.name).map(x => `${String(x.name).replace(/[,:]/g, ' ').trim()}:${Math.max(0, Number(x.price || 0)).toFixed(2)}`).join(', ');
    }

    function spiceLevelColor(lvl) {
        const num = parseFloat(lvl);
        if (isNaN(num) || num <= 0) return { bg: 'rgba(16,185,129,0.18)', border: '#10b981', text: '#10b981' };
        if (num <= 1) return { bg: 'rgba(234,179,8,0.2)', border: '#eab308', text: '#ca8a04' };
        if (num <= 3) return { bg: 'rgba(249,115,22,0.22)', border: '#f97316', text: '#ea580c' };
        return { bg: 'rgba(239,68,68,0.24)', border: '#ef4444', text: '#ef4444' };
    }

    function ensureSnStyles() {
        if (document.getElementById('skmSnStyles')) return;
        const st = document.createElement('style');
        st.id = 'skmSnStyles';
        st.textContent = `
            .skm-sn-chip {
                padding: 7px 11px; border-radius: 10px; font-size: 13px; font-weight: 900;
                cursor: pointer; border: 1.5px solid var(--border); background: var(--bg-dark);
                color: var(--text-main); transition: 0.14s; user-select: none;
            }
            .skm-sn-chip:active { transform: scale(0.95); }
            .skm-sn-chip.on-lvl { background: #ef4444 !important; color: #fff !important; border-color: #ef4444 !important; box-shadow: 0 3px 10px rgba(239,68,68,0.38); }
            .skm-sn-chip.on-lvl-mild { background: #10b981 !important; color: #fff !important; border-color: #10b981 !important; }
            .skm-sn-chip.on-lvl-med { background: #f97316 !important; color: #fff !important; border-color: #f97316 !important; }
            .skm-sn-chip.on-note { background: rgba(56,189,248,0.22) !important; color: #0284c7 !important; border-color: #0284c7 !important; }
            .skm-sn-chip.on-addon { background: rgba(16,185,129,0.2) !important; color: #059669 !important; border-color: #10b981 !important; }
            :root:not(.light-theme) .skm-sn-chip.on-note { color: #7dd3fc !important; border-color: #38bdf8 !important; }
            :root:not(.light-theme) .skm-sn-chip.on-addon { color: #6ee7b7 !important; border-color: #10b981 !important; }
            .skm-sn-lvl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(56px, 1fr)); gap: 6px; }
        `;
        document.head.appendChild(st);
    }

    // =========================================================================
    // 1. PER-BOWL SPICE LEVEL & NOTE MODAL
    // =========================================================================
    let editCartId = '';
    let draftSpice = '';
    let draftNotes = [];
    let draftAddons = []; // array of { name, price }
    let draftTakeaway = false;

    function renderBowlModalControls() {
        const cfg = loadSnCfg();
        const levels = parseCsv(cfg.spiceLevels);
        const notes = parseCsv(cfg.quickNotes);
        const addons = parseAddons(cfg.addonsList);

        const lvlBox = document.getElementById('skmSnLvlGrid');
        if (lvlBox) {
            lvlBox.innerHTML = `<button type="button" class="skm-sn-chip ${draftSpice === '' ? 'on-lvl-mild' : ''}" onclick="window.snPickLevel('')">គ្មាន</button>` +
                levels.map(lv => {
                    const isOn = draftSpice === lv;
                    const num = parseFloat(lv);
                    const cls = isOn ? (num <= 0 ? 'on-lvl-mild' : (num <= 2 ? 'on-lvl-med' : 'on-lvl')) : '';
                    return `<button type="button" class="skm-sn-chip ${cls}" onclick="window.snPickLevel('${snEscJs(lv)}')">🌶️ ${snEsc(lv)}</button>`;
                }).join('');
        }

        const noteBox = document.getElementById('skmSnNoteChips');
        if (noteBox) {
            noteBox.innerHTML = notes.map(nt => {
                const isOn = draftNotes.includes(nt);
                return `<button type="button" class="skm-sn-chip ${isOn ? 'on-note' : ''}" style="padding:5px 9px; font-size:12px;" onclick="window.snToggleNote('${snEscJs(nt)}')">${isOn ? '✓ ' : ''}${snEsc(nt)}</button>`;
            }).join('');
        }

        const addBox = document.getElementById('skmSnAddonChips');
        const addWrap = document.getElementById('skmSnAddonWrap');
        if (addWrap) addWrap.style.display = addons.length ? 'block' : 'none';
        if (addBox) {
            addBox.innerHTML = addons.map((ad, idx) => {
                const isOn = draftAddons.some(x => x.name === ad.name);
                return `<button type="button" class="skm-sn-chip ${isOn ? 'on-addon' : ''}" style="padding:5px 9px; font-size:12px;" onclick="window.snToggleAddon(${idx})">${isOn ? '✓ ' : ''}${snEsc(ad.name)} (+$${ad.price.toFixed(2)})</button>`;
            }).join('');
        }

        const tkChk = document.getElementById('skmSnTakeawayChk');
        if (tkChk) tkChk.checked = Boolean(draftTakeaway);
    }

    window.snPickLevel = function (lv) {
        draftSpice = String(lv);
        renderBowlModalControls();
    };

    window.snToggleNote = function (nt) {
        const idx = draftNotes.indexOf(nt);
        if (idx >= 0) draftNotes.splice(idx, 1);
        else draftNotes.push(nt);
        renderBowlModalControls();
    };

    window.snToggleAddon = function (idx) {
        const addons = parseAddons(loadSnCfg().addonsList);
        const ad = addons[idx];
        if (!ad) return;
        const exIdx = draftAddons.findIndex(x => x.name === ad.name);
        if (exIdx >= 0) draftAddons.splice(exIdx, 1);
        else draftAddons.push({ name: ad.name, price: ad.price });
        renderBowlModalControls();
    };

    window.openSpicyNoodleBowlModal = function (cartItemId) {
        if (!window.isSpicyNoodleProEnabled()) return;
        ensureSnStyles();
        const cItem = (window.cart || []).find(c => c && String(c.id) === String(cartItemId));
        if (!cItem) return;

        editCartId = String(cItem.id);
        draftSpice = cItem.spicyLevel != null ? String(cItem.spicyLevel) : '';
        draftNotes = Array.isArray(cItem.spicyQuickNotes) ? [...cItem.spicyQuickNotes] : [];
        draftAddons = Array.isArray(cItem.spicyAddons) ? cItem.spicyAddons.map(x => Object.assign({}, x)) : [];
        draftTakeaway = Boolean(cItem.isTakeaway);

        let modal = document.getElementById('skmSpicyBowlModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmSpicyBowlModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10047';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:480px; width:96%;">
                    <div class="modal-header" style="background:linear-gradient(135deg,rgba(239,68,68,0.14),rgba(249,115,22,0.1));">
                        <h2 id="skmSnModalTitle" style="font-size:16.5px; color:#ef4444;">🍜 កម្រិតហឹរ &amp; Note តាមចាន</h2>
                        <button type="button" class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmSpicyBowlModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:11px; max-height:78vh; overflow-y:auto;">
                        <div>
                            <div style="font-size:12.5px; font-weight:900; color:#ef4444; margin-bottom:6px;">🌶️ ជ្រើសកម្រិតហឹរ (Spice Level)៖</div>
                            <div id="skmSnLvlGrid" class="skm-sn-lvl-grid"></div>
                        </div>
                        <div>
                            <div style="font-size:12.5px; font-weight:900; color:#0284c7; margin-bottom:6px;">📝 Note រហ័សសម្រាប់មីហឹរ (ចុចរើសបានច្រើន)៖</div>
                            <div id="skmSnNoteChips" style="display:flex; flex-wrap:wrap; gap:6px;"></div>
                        </div>
                        <div id="skmSnAddonWrap">
                            <div style="font-size:12.5px; font-weight:900; color:#10b981; margin-bottom:6px;">➕ ថែមគ្រឿងក្នុងចាន (Add-Ons)៖</div>
                            <div id="skmSnAddonChips" style="display:flex; flex-wrap:wrap; gap:6px;"></div>
                        </div>
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">✍️ Note សេរីបន្ថែម (បើមាន)៖</label>
                            <input id="skmSnCustomNoteInp" class="form-control" placeholder="ឧ. ដាក់ទឹកស៊ុបតិច, ឆ្អិនល្អ..." style="width:100%;">
                        </div>
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; padding:8px 10px; border-radius:10px; background:rgba(249,115,22,0.1); border:1px dashed rgba(249,115,22,0.45); font-size:12.5px; font-weight:800;">
                            <input type="checkbox" id="skmSnTakeawayChk" style="width:18px; height:18px; accent-color:#f97316;">
                            <span>🛍️ ចាននេះទិញខ្ចប់ (ដាក់ប្រអប់ / ទឹកស៊ុបដាច់)</span>
                        </label>
                        <div id="skmSnSplitInfoRow" style="display:none; padding:8px 10px; border-radius:10px; background:rgba(56,189,248,0.1); border:1px solid rgba(56,189,248,0.35); font-size:12px; font-weight:700;">
                            🍲 ជួរនេះមាន <b id="skmSnCurQtySpan">2</b> ចាន — ចុច «បំបែកតែ ១ ចាន» បើចង់ដាក់ហឹរផ្សេងគ្នា!
                        </div>
                        <div style="display:flex; gap:7px; flex-wrap:wrap; margin-top:2px;">
                            <button type="button" id="skmSnSplitOneBtn" class="btn btn-primary" style="display:none; flex:1; padding:10px 8px; font-size:12.5px; background:#0284c7;" onclick="window.applySpicyNoodleBowl('split_one')">🍲 បំបែកតែ ១ ចាន</button>
                            <button type="button" class="btn btn-outline" style="flex:1; padding:10px 8px; font-size:12px; border-color:#f97316; color:#f97316;" onclick="window.applySpicyNoodleBowl('add_another')">➕ ថែម ១ ចាន (ហឹរផ្សេង)</button>
                            <button type="button" class="btn btn-success" style="flex:1.4; padding:10px; font-size:13.5px; font-weight:900;" onclick="window.applySpicyNoodleBowl('update')">✅ រក្សាទុក</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        const cleanBase = String(cItem.baseName || cItem.name || '').replace(/\s*\[🌶️[^\]]*\]/g, '').trim();
        document.getElementById('skmSnModalTitle').textContent = `🍜 ${cleanBase}`;
        document.getElementById('skmSnCustomNoteInp').value = cItem.spicyCustomNote || '';

        const qty = Math.max(1, parseInt(cItem.cartQty) || 1);
        const splitInfo = document.getElementById('skmSnSplitInfoRow');
        const splitBtn = document.getElementById('skmSnSplitOneBtn');
        if (splitInfo) splitInfo.style.display = qty > 1 ? 'block' : 'none';
        if (splitBtn) splitBtn.style.display = qty > 1 ? 'inline-flex' : 'none';
        const qSpan = document.getElementById('skmSnCurQtySpan');
        if (qSpan) qSpan.textContent = String(qty);

        renderBowlModalControls();
        modal.style.display = 'flex';
    };

    function applyMetaToBowlItem(targetItem, baseProd, spiceVal, qNotes, customNote, addons, isTk) {
        const cleanBase = String(targetItem.baseName || baseProd?.name || targetItem.name || '').replace(/\s*\[🌶️[^\]]*\]/g, '').trim();
        const validAddons = (addons || []).filter(a => a && String(a.name || '').trim() !== '');
        const extraSum = Number(validAddons.reduce((s, a) => s + (Number(a.price) || 0), 0).toFixed(2));
        const addonText = validAddons.map(a => `+${String(a.name).trim()}`).join(', ');
        const cleanQNotes = (qNotes || []).map(x => String(x || '').trim()).filter(Boolean);
        const fullNoteParts = [...cleanQNotes, addonText, String(customNote || '').trim()].filter(Boolean);
        const combinedNote = fullNoteParts.join(' • ');

        targetItem.baseName = cleanBase;
        targetItem.baseProdId = String(targetItem.baseProdId || baseProd?.id || targetItem.id);
        targetItem.isSpicyBowl = true;
        targetItem.spicyLevel = spiceVal;
        targetItem.spicyQuickNotes = [...(qNotes || [])];
        targetItem.spicyCustomNote = String(customNote || '').trim();
        targetItem.spicyAddons = validAddons.map(x => Object.assign({}, x));
        targetItem.modifierExtra = extraSum;
        targetItem.modifierLabel = addonText;
        targetItem.kitchenNote = combinedNote;
        targetItem.isTakeaway = Boolean(isTk);
        targetItem.name = spiceVal !== '' ? `${cleanBase} [🌶️ កម្រិត ${spiceVal}]` : cleanBase;
    }

    window.applySpicyNoodleBowl = function (actionMode) {
        const cItem = (window.cart || []).find(c => c && String(c.id) === String(editCartId));
        if (!cItem) return;

        const customNote = (document.getElementById('skmSnCustomNoteInp')?.value || '').trim();
        const isTk = Boolean(document.getElementById('skmSnTakeawayChk')?.checked);
        const baseId = String(cItem.baseProdId || cItem.id);
        const baseProd = (window.inventory || []).find(p => p && String(p.id) === baseId) || cItem;

        const hasCustom = Boolean(draftSpice !== '' || draftNotes.length || customNote || draftAddons.length || isTk);

        if (actionMode === 'split_one' && (parseInt(cItem.cartQty) || 1) > 1) {
            // Decrement original row by 1 and push a brand-new separate bowl row!
            cItem.cartQty -= 1;
            cItem.qty = cItem.cartQty;
            const cloned = Object.assign({}, baseProd, {
                id: `SN__${baseId}__${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                baseProdId: baseId,
                baseName: String(cItem.baseName || baseProd.name || cItem.name).replace(/\s*\[🌶️[^\]]*\]/g, '').trim(),
                cartQty: 1,
                qty: 1
            });
            applyMetaToBowlItem(cloned, baseProd, draftSpice, draftNotes, customNote, draftAddons, isTk);
            window.cart.push(cloned);
            snToast(`🍲 បានបំបែក ១ ចាន${draftSpice !== '' ? ` (🌶️ កម្រិត ${draftSpice})` : ''} ជារៀងដោយឡែក!`);
        } else if (actionMode === 'add_another') {
            // Keep current row saved first, then add 1 new separate bowl & re-open picker for it!
            applyMetaToBowlItem(cItem, baseProd, draftSpice, draftNotes, customNote, draftAddons, isTk);
            if (hasCustom && !String(cItem.id).startsWith('SN__')) {
                cItem.id = `SN__${baseId}__${Date.now()}_${Math.random().toString(36).slice(2, 4)}`;
            }
            const newBowl = Object.assign({}, baseProd, {
                id: `SN__${baseId}__${Date.now() + 1}_${Math.random().toString(36).slice(2, 5)}`,
                baseProdId: baseId,
                baseName: String(cItem.baseName || baseProd.name || cItem.name).replace(/\s*\[🌶️[^\]]*\]/g, '').trim(),
                cartQty: 1,
                qty: 1,
                isSpicyBowl: true,
                spicyLevel: '',
                spicyQuickNotes: [],
                spicyCustomNote: '',
                spicyAddons: [],
                modifierExtra: 0,
                kitchenNote: '',
                isTakeaway: false
            });
            window.cart.push(newBowl);
            if (typeof window.renderCart === 'function') window.renderCart();
            if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
            window.openSpicyNoodleBowlModal(newBowl.id);
            snToast('➕ បានថែម ១ ចានថ្មី — រើសកម្រិតហឹរសម្រាប់ចានថ្មីនេះ!');
            return;
        } else {
            // Update current row (give it a unique SN__ ID if customized so future clicks on the grid won't merge into it!)
            applyMetaToBowlItem(cItem, baseProd, draftSpice, draftNotes, customNote, draftAddons, isTk);
            if (hasCustom && !String(cItem.id).startsWith('SN__')) {
                cItem.id = `SN__${baseId}__${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
            }
            snToast(`✅ រក្សាទុក${draftSpice !== '' ? ` 🌶️ កម្រិត ${draftSpice}` : ' Note ចាន'} រួចរាល់!`);
        }

        document.getElementById('skmSpicyBowlModal').style.display = 'none';
        if (typeof window.renderCart === 'function') window.renderCart();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
    };

    // =========================================================================
    // 2. SPICY NOODLE SETTINGS MODAL (ADMIN/MANAGER ONLY)
    // =========================================================================
    window.openSpicyNoodleSettingsModal = function () {
        if (!isMgrOrAdmin()) return snToast('⛔ មានតែ Admin ឬ Manager ប៉ុណ្ណោះអាចកែការកំណត់មីហឹរបាន!', true);
        let modal = document.getElementById('skmSnSettingsModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmSnSettingsModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10048';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:560px; width:96%;">
                    <div class="modal-header" style="background:linear-gradient(135deg,rgba(239,68,68,0.12),rgba(249,115,22,0.1));">
                        <h2 style="font-size:17px; color:#ef4444;">🍜 ការកំណត់ហាងមីហឹរ (Spicy Noodle Pro)</h2>
                        <button type="button" class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmSnSettingsModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:11px; max-height:76vh; overflow-y:auto; font-size:12.5px;">
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; padding:10px; border-radius:10px; background:rgba(239,68,68,0.08); border:1px dashed rgba(239,68,68,0.4);">
                            <input type="checkbox" id="snCfgAutoPopup" style="width:18px; height:18px; accent-color:#ef4444;">
                            <span>⚡ <b>លោតផ្ទាំងរើសកម្រិតហឹរអូតូភ្លាមពេលចុចលើមុខមី</b> (បើបិទ = ចុចប៊ូតុង 🌶️ ហឹរ/Note លើកន្ត្រកពេលចង់រើស)</span>
                        </label>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:3px;">🌶️ កម្រិតហឹរទាំងអស់ (ខណ្ឌដោយ ","):</label>
                            <input id="snCfgLevels" class="form-control" style="width:100%;">
                        </div>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:3px;">📝 ប៊ូតុង Note រហ័សសម្រាប់មីហឹរ (ខណ្ឌដោយ ","):</label>
                            <input id="snCfgNotes" class="form-control" style="width:100%;">
                        </div>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:3px;">🍜 ពាក្យគន្លឹះមុខមីសម្រាប់ Auto-Popup (ខណ្ឌដោយ ","):</label>
                            <input id="snCfgKeywords" class="form-control" style="width:100%;">
                        </div>
                        <div style="border:1px solid var(--border); border-radius:10px; padding:10px; background:rgba(16,185,129,0.05);">
                            <div style="font-weight:900; color:#10b981; margin-bottom:6px;">➕ គ្រឿងបន្ថែមក្នុងចាន (Add-Ons — ទុកទទេបើមិនប្រើ)៖</div>
                            <div id="snCfgAddonsTable" style="display:flex; flex-direction:column; gap:5px; margin-bottom:8px;"></div>
                            <div style="display:grid; grid-template-columns:1.6fr 0.8fr auto; gap:5px;">
                                <input id="snNewAddonName" class="form-control" placeholder="ឧ. 🥚 ពងទា ឬ 🧀 ឈីស" style="height:32px; font-size:12px;">
                                <input id="snNewAddonPrice" type="number" step="0.05" min="0" value="0.50" class="form-control" style="height:32px; font-size:12px; text-align:center;">
                                <button type="button" class="btn btn-primary" style="height:32px; padding:0 10px; font-size:12px;" onclick="window.snAddDraftAddonRow()">➕ ថែម</button>
                            </div>
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
                            <button type="button" class="btn btn-success" style="flex:2; padding:10px; font-weight:900;" onclick="window.saveSpicyNoodleSettings()">💾 រក្សាទុកការកំណត់មីហឹរ</button>
                            <button type="button" class="btn btn-outline" style="flex:1;" onclick="window.exportSnCfgJson()">📥 Backup</button>
                            <button type="button" class="btn btn-outline" style="flex:1;" onclick="window.importSnCfgJson()">📤 Restore</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        const cfg = loadSnCfg();
        document.getElementById('snCfgAutoPopup').checked = cfg.autoPopupOnNoodleClick === true;
        document.getElementById('snCfgLevels').value = cfg.spiceLevels || '';
        document.getElementById('snCfgNotes').value = cfg.quickNotes || '';
        document.getElementById('snCfgKeywords').value = cfg.noodleKeywords || '';
        window._snDraftAddons = parseAddons(cfg.addonsList);
        window.renderSnAddonsTable();
        modal.style.display = 'flex';
    };

    window.renderSnAddonsTable = function () {
        const box = document.getElementById('snCfgAddonsTable');
        if (!box) return;
        const arr = Array.isArray(window._snDraftAddons) ? window._snDraftAddons : [];
        if (!arr.length) {
            box.innerHTML = '<div style="font-size:11.5px; color:var(--text-muted);">គ្មានគ្រឿងបន្ថែមទេ</div>';
            return;
        }
        box.innerHTML = arr.map((a, i) => `
            <div style="display:grid; grid-template-columns:1.6fr 0.8fr auto; gap:5px; align-items:center;">
                <input class="form-control" value="${snEsc(a.name)}" style="height:30px; font-size:12px;" onchange="window._snDraftAddons[${i}].name=this.value.trim();">
                <input type="number" step="0.05" min="0" class="form-control" value="${Number(a.price || 0).toFixed(2)}" style="height:30px; font-size:12px; text-align:center;" onchange="window._snDraftAddons[${i}].price=Math.max(0,parseFloat(this.value)||0);">
                <button type="button" class="btn btn-danger" style="height:30px; padding:0 8px; font-size:11px;" onclick="window._snDraftAddons.splice(${i},1); window.renderSnAddonsTable();">🗑️</button>
            </div>`).join('');
    };

    window.snAddDraftAddonRow = function () {
        const nm = (document.getElementById('snNewAddonName')?.value || '').trim();
        const pr = Math.max(0, parseFloat(document.getElementById('snNewAddonPrice')?.value) || 0);
        if (!nm) return snToast('⚠️ សូមវាយឈ្មោះគ្រឿងបន្ថែម!', true);
        if (!Array.isArray(window._snDraftAddons)) window._snDraftAddons = [];
        window._snDraftAddons.push({ name: nm, price: pr });
        document.getElementById('snNewAddonName').value = '';
        window.renderSnAddonsTable();
    };

    window.saveSpicyNoodleSettings = async function () {
        const next = Object.assign({}, loadSnCfg(), {
            autoPopupOnNoodleClick: Boolean(document.getElementById('snCfgAutoPopup')?.checked),
            spiceLevels: (document.getElementById('snCfgLevels')?.value || '').trim(),
            quickNotes: (document.getElementById('snCfgNotes')?.value || '').trim(),
            noodleKeywords: (document.getElementById('snCfgKeywords')?.value || '').trim(),
            addonsList: serializeAddons(window._snDraftAddons || [])
        });
        await saveSnCfg(next, true);
        document.getElementById('skmSnSettingsModal').style.display = 'none';
        snToast('✅ រក្សាទុកការកំណត់ហាងមីហឹរជោគជ័យ!');
    };

    window.exportSnCfgJson = function () {
        const blob = new Blob([JSON.stringify(loadSnCfg(), null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `SKM_SpicyNoodle_Config_${getBranch()}.json`;
        a.click();
    };

    window.importSnCfgJson = function () {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.json';
        inp.onchange = (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const rd = new FileReader();
            rd.onload = async () => {
                try {
                    const p = JSON.parse(rd.result);
                    await saveSnCfg(Object.assign({}, DEFAULT_SN_CFG, p), true);
                    window.openSpicyNoodleSettingsModal();
                    snToast('✅ Restore ការកំណត់មីហឹរជោគជ័យ!');
                } catch (err) { snToast('❌ ឯកសារ JSON មិនត្រឹមត្រូវ!', true); }
            };
            rd.readAsText(f);
        };
        inp.click();
    };

    // =========================================================================
    // 3. TOOLBAR MOUNT & OPTIONAL AUTO-POPUP ON NOODLE CLICK (STRICT DEFAULT OFF!)
    // =========================================================================
    function syncSpicyNoodleToolbar() {
        const on = window.isSpicyNoodleProEnabled();
        const advBar = document.getElementById('skmPosAdvancedBar');
        let btn = document.getElementById('skmSnSettingsPosBtn');
        if (!on) {
            if (btn) btn.style.display = 'none';
            return;
        }
        ensureSnStyles();
        if (advBar && isMgrOrAdmin()) {
            if (!btn) {
                btn = document.createElement('button');
                btn.id = 'skmSnSettingsPosBtn';
                btn.type = 'button';
                btn.className = 'btn btn-outline';
                btn.style.cssText = 'padding:6px 10px; font-size:12px; border-color:#ef4444; color:#ef4444; font-weight:800;';
                btn.innerHTML = '🍜 កំណត់មីហឹរ';
                btn.onclick = () => window.openSpicyNoodleSettingsModal();
                advBar.appendChild(btn);
            }
            btn.style.display = 'inline-flex';
            advBar.style.display = 'flex';
        }
    }

    function attachSpicyNoodleHooks() {
        if (typeof window.syncAdvancedPosButtons === 'function' && !window.syncAdvancedPosButtons.__skmSnHooked) {
            const _origSync = window.syncAdvancedPosButtons;
            window.syncAdvancedPosButtons = function () {
                const r = _origSync.apply(this, arguments);
                syncSpicyNoodleToolbar();
                return r;
            };
            window.syncAdvancedPosButtons.__skmSnHooked = true;
        }

        if (typeof window.addToCart === 'function' && !window.addToCart.__skmSnHooked) {
            const _origAdd = window.addToCart;
            window.addToCart = function (prodId) {
                const res = _origAdd.apply(this, arguments);
                if (window.isSpicyNoodleProEnabled()) {
                    const cfg = loadSnCfg();
                    if (cfg.autoPopupOnNoodleClick === true) {
                        const prod = (window.inventory || []).find(p => p && String(p.id) === String(prodId));
                        if (prod) {
                            const kws = parseCsv(cfg.noodleKeywords).map(s => s.toLowerCase());
                            const hay = `${prod.name || ''} ${prod.category || ''}`.toLowerCase();
                            if (kws.some(k => hay.includes(k))) {
                                const cItem = (window.cart || []).find(c => c && String(c.id) === String(prodId));
                                if (cItem) {
                                    setTimeout(() => window.openSpicyNoodleBowlModal(cItem.id), 40);
                                }
                            }
                        }
                    }
                }
                return res;
            };
            window.addToCart.__skmSnHooked = true;
        }
    }

    function bootSpicyNoodle() {
        attachSpicyNoodleHooks();
        syncSpicyNoodleToolbar();
        setTimeout(() => { attachSpicyNoodleHooks(); syncSpicyNoodleToolbar(); }, 1000);
        setTimeout(() => { attachSpicyNoodleHooks(); syncSpicyNoodleToolbar(); }, 2500);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootSpicyNoodle);
    else bootSpicyNoodle();
})();
