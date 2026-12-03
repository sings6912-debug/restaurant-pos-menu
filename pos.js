// ⚡ BAKONG / ABA / ACLEDA DYNAMIC KHQR GENERATOR (Supports BOTH Bakong ID & Full Static KHQR String + CRC16-CCITT)
window.generateBakongKHQR = function(bakongId, merchantName, amount, currency = 'USD') {
    const cleanId = String(bakongId || '').trim();
    if (!cleanId) return '';

    const tlv = (tag, val) => {
        const s = String(val);
        return tag + String(s.length).padStart(2, '0') + s;
    };

    const calcCrc16 = (str) => {
        let crc = 0xFFFF;
        for (let i = 0; i < str.length; i++) {
            crc ^= (str.charCodeAt(i) << 8);
            for (let j = 0; j < 8; j++) {
                crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
                crc &= 0xFFFF;
            }
        }
        return crc.toString(16).toUpperCase().padStart(4, '0');
    };

    const numAmt = parseFloat(amount) || 0;
    const reqIsKhr = String(currency).toUpperCase() === 'KHR';

    // ✅ CASE 1: User pasted a FULL Static KHQR string (e.g. ABA / ACLEDA / Wing / Bakong starting with "000201")
    if (cleanId.startsWith('000201') && cleanId.length >= 40) {
        const tags = [];
        let pos = 0;
        let parseOk = true;
        while (pos + 4 <= cleanId.length) {
            const tag = cleanId.slice(pos, pos + 2);
            const lenStr = cleanId.slice(pos + 2, pos + 4);
            if (!/^\d{2}$/.test(lenStr)) { parseOk = false; break; }
            const len = parseInt(lenStr, 10);
            if (pos + 4 + len > cleanId.length) { parseOk = false; break; }
            const val = cleanId.slice(pos + 4, pos + 4 + len);
            if (tag !== '63') tags.push({ tag, val });
            pos += 4 + len;
        }
        if (parseOk && tags.some(t => t.tag === '29' || t.tag === '30')) {
            // Respect the currency baked into the bank's static KHQR (840=USD, 116=KHR)
            const origCurrTag = tags.find(t => t.tag === '53');
            const targetCurr = origCurrTag ? origCurrTag.val : (reqIsKhr ? '116' : '840');
            const targetIsKhr = targetCurr === '116';
            const rate = parseFloat(window.cartRate) || 4000;
            const convertedAmt = (targetIsKhr && !reqIsKhr)
                ? Math.round(numAmt * rate)
                : ((!targetIsKhr && reqIsKhr) ? (numAmt / rate) : numAmt);
            const amtStr = convertedAmt > 0 ? (targetIsKhr ? String(Math.round(convertedAmt)) : Number(convertedAmt).toFixed(2)) : '';

            // Remove old Tag 54 (amount) so we inject fresh amount right after Tag 53
            const filtered = tags.filter(t => t.tag !== '54');
            let has01 = false;
            let has53 = false;
            let payload = '';

            filtered.forEach(t => {
                if (t.tag === '01') {
                    has01 = true;
                    payload += tlv('01', amtStr ? '12' : '11');
                } else if (t.tag === '53') {
                    has53 = true;
                    payload += tlv('53', targetCurr);
                    if (amtStr) payload += tlv('54', amtStr);
                } else {
                    payload += tlv(t.tag, t.val);
                }
            });

            if (!has01) payload = tlv('00', '01') + tlv('01', amtStr ? '12' : '11') + payload.replace(/^000201/, '');
            if (!has53) {
                payload += tlv('53', targetCurr);
                if (amtStr) payload += tlv('54', amtStr);
            }
            payload += '6304';
            return payload + calcCrc16(payload);
        }
    }

    // ✅ CASE 2: Standard Short Bakong Account ID (e.g. username@aba, username@aclb)
    const currCode = reqIsKhr ? '116' : '840';
    const amtStr = numAmt > 0 ? (reqIsKhr ? String(Math.round(numAmt)) : numAmt.toFixed(2)) : '';
    const safeName = String(merchantName || 'SKM SHOP').replace(/[^\x20-\x7E]/g, '').trim().slice(0, 25) || 'SKM SHOP';

    let payload = '';
    payload += tlv('00', '01');
    payload += tlv('01', amtStr ? '12' : '11');
    payload += tlv('29', tlv('00', cleanId));
    payload += tlv('52', '5999');
    payload += tlv('53', currCode);
    if (amtStr) payload += tlv('54', amtStr);
    payload += tlv('58', 'KH');
    payload += tlv('59', safeName);
    payload += tlv('60', 'Phnom Penh');
    payload += '6304';
    return payload + calcCrc16(payload);
};
window.getBakongQrImageUrl = function(bakongId, merchantName, amount, currency = 'USD') {
    const khqr = window.generateBakongKHQR(bakongId, merchantName, amount, currency);
    if (!khqr) return '';
    return `https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=10&data=${encodeURIComponent(khqr)}`;
};

/**
 * pos.js - គ្រប់គ្រងប្រព័ន្ធលក់ កន្ត្រកទំនិញ ការស្កេនបាកូដ ការព្រីនបំបែក (Routing) និងសុវត្ថិភាពទិន្នន័យ (Enterprise Point of Sale)
 */

window.currentPOSView = 'grid';
window.currentPosCategory = 'all';
window.cartFinalUsd = 0;
window.cartFinalRiel = 0;
window.cartRate = 4000;

function getPosI18n() {
    const lang = localStorage.getItem('app_lang') || 'km';
    return (window.sysI18n && (window.sysI18n[lang] || window.sysI18n.km)) || {};
}

window.saveExchangeRate = function(val) {
    const num = parseFloat(val);
    if (isNaN(num) || num <= 0) return;
    window.cartRate = num;
    if (!window.sysSettings) window.sysSettings = {};
    window.sysSettings.exchangeRate = num;
    if (typeof window.getBranchKey === 'function') {
        localStorage.setItem(window.getBranchKey('exchange_rate'), String(num));
        localStorage.setItem(window.getBranchKey('sys_settings'), JSON.stringify(window.sysSettings));
    }
    if (typeof window.renderCart === 'function') window.renderCart();
    if (typeof window.saveData === 'function') window.saveData(window.userAccounts);
};

// 🛡️ សុវត្ថិភាព XSS: ការពារការបន្លំកូដអាក្រក់តាមរយៈឈ្មោះទំនិញ ឬឈ្មោះអតិថិជន
window.escapeHTML = function(str) {
    if (typeof str !== 'string') return str;
    return str.replace(/[&<>'"]/g, tag => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
    }[tag]));
};
window.escapeJsAttr = function(str) {
    return window.escapeHTML(String(str == null ? '' : str).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' '));
};

// អនុគមន៍ជំនួយសម្រាប់បង្ហាញសារជូនដំណឹងដោយសុវត្ថិភាព
function notifyPosUser(msg, title = 'ជូនដំណឹង', isError = false) {
    if (typeof window.ksMsg === 'function') {
        window.ksMsg(msg, title);
    } else if (typeof window.showToast === 'function') {
        window.showToast(msg, isError);
    } else {
        console.log(`[${title}] ${msg}`);
    }
}

window.setPosCategory = function(cat) { 
    window.currentPosCategory = cat; 
    window.updateCategories(); 
    window.renderPOSProducts(); 
};

window.SKM_BUSINESS_UNIT_PRESETS = {
    pharmacy: {
        units: ['ប្រអប់', 'បន្ទះ', 'គ្រាប់', 'ដប', 'កំប៉ុង', 'បំពង់', 'កញ្ចប់', 'ស៊ីរ៉ាំង', 'ដើម', 'ឈុត', 'កេះ'],
        placeholder: 'ឧ. ប្រអប់, បន្ទះ, គ្រាប់, ដប'
    },
    cafe: {
        units: ['កែវ', 'ដប', 'កំប៉ុង', 'កញ្ចប់', 'ប្រអប់', 'ឈុត'],
        placeholder: 'ឧ. កែវ, ដប, កំប៉ុង, ឈុត'
    },
    restaurant: {
        units: ['ចាន', 'ឈុត', 'ឆ្នាំង', 'ចង្កាក់', 'កែវ', 'ដប', 'កំប៉ុង', 'គីឡូ', 'ខាំ', 'កេះ'],
        placeholder: 'ឧ. ចាន, ឈុត, កែវ, គីឡូ'
    },
    spicy_noodle: {
        units: ['ចាន', 'ឈុត', 'ចង្កាក់', 'កែវ', 'ដប', 'កំប៉ុង', 'ថាស'],
        placeholder: 'ឧ. ចាន, ឈុត, កែវ, ដប'
    },
    mart: {
        units: ['កេះ', 'ឡូ', 'យួរ', 'ប្រអប់', 'កញ្ចប់', 'ដប', 'កំប៉ុង', 'បេ', 'គីឡូ', 'ឯកតា'],
        placeholder: 'ឧ. កេះ, ឡូ, ប្រអប់, ដប'
    },
    electronics: {
        units: ['គ្រឿង', 'ប្រអប់', 'ឈុត', 'ខ្សែ', 'ដុំ', 'គូ', 'កេះ'],
        placeholder: 'ឧ. គ្រឿង, ប្រអប់, ឈុត, ដុំ'
    },
    retail_figure: {
        units: ['ប្រអប់', 'តួ', 'ឈុត', 'គូ', 'ដុំ', 'កញ្ចប់', 'ឯកតា'],
        placeholder: 'ឧ. ប្រអប់, តួ, ឈុត, គូ'
    },
    service: {
        units: ['ដង', 'ម៉ោង', 'ថ្ងៃ', 'ខែ', 'វគ្គ', 'កញ្ចប់', 'បន្ទប់'],
        placeholder: 'ឧ. ដង, ម៉ោង, ខែ, កញ្ចប់'
    }
};

window.detectBranchBusinessProfile = function() {
    const sys = window.sysSettings || {};
    const explicit = String(sys.businessProfile || sys.appMenuStyle || '').trim().toLowerCase();
    if (explicit && explicit !== 'auto' && window.SKM_BUSINESS_UNIT_PRESETS[explicit]) return explicit;
    const pf = (sys.proFeatures && typeof sys.proFeatures === 'object') ? sys.proFeatures : {};
    const p2 = (sys.pos2Enabled && typeof sys.pos2Enabled === 'object') ? sys.pos2Enabled : {};
    const p3 = (sys.pos3Enabled && typeof sys.pos3Enabled === 'object') ? sys.pos3Enabled : {};
    if (pf.pharmacyPro === true) return 'pharmacy';
    if (pf.spicyNoodlePro === true) return 'spicy_noodle';
    if (pf.restaurantPro === true) return 'restaurant';
    if (sys.toggleCafeAddons === true || pf.posModifiers === true) return 'cafe';
    if (pf.serialImei === true || p3.serialWarranty === true) return 'electronics';
    if (p3.memberPassBooking === true || p3.rentalBilling === true) return 'service';
    if (p2.multiUnitWholesale === true || p3.landedAvgCost === true) return 'mart';
    return 'retail_figure';
};

window.getSmartUnitsForBranch = function(activeItems) {
    const sys = window.sysSettings || {};
    const profKey = window.detectBranchBusinessProfile();
    const preset = window.SKM_BUSINESS_UNIT_PRESETS[profKey] || window.SKM_BUSINESS_UNIT_PRESETS.retail_figure;

    const customRaw = String(sys.customUnitsList || '').trim();
    const baseUnits = customRaw
        ? customRaw.split(/[,،\n]+/).map(s => s.trim()).filter(Boolean)
        : preset.units.slice();

    const seen = new Set(baseUnits.map(u => u.toLowerCase()));
    const merged = [...baseUnits];
    (activeItems || []).forEach(p => {
        const u = String(p && p.unit ? p.unit : '').trim();
        // Skip junk 1-char Latin typos (like "B") unless admin explicitly added them
        if (!u || (/^[a-zA-Z0-9]$/.test(u))) return;
        const low = u.toLowerCase();
        if (!seen.has(low)) {
            seen.add(low);
            merged.push(u);
        }
    });
    const ph = customRaw
        ? ('ឧ. ' + baseUnits.slice(0, 4).join(', '))
        : preset.placeholder;
    return { units: merged, placeholder: ph, profile: profKey };
};

window.updateCategories = function() {
    let activeItems = (window.inventory || []).filter(p => p !== null && typeof p === 'object');
    const cats = [...new Set(activeItems.filter(p => p.category).map(p => p.category))];
    
    const filter = document.getElementById('filterCategory'); 
    if(filter) filter.innerHTML = '<option value="all">គ្រប់ប្រភេទ</option>' + cats.map(c => `<option value="${window.escapeHTML(c)}">${window.escapeHTML(c)}</option>`).join('');
    
    const catList = document.getElementById('catList');
    if(catList) catList.innerHTML = cats.map(c => `<option value="${window.escapeHTML(c)}">${window.escapeHTML(c)}</option>`).join('');
    
    const smartU = window.getSmartUnitsForBranch(activeItems);
    const unitList = document.getElementById('unitList');
    if(unitList) unitList.innerHTML = smartU.units.map(u => `<option value="${window.escapeHTML(u)}">${window.escapeHTML(u)}</option>`).join('');
    const pUnitInp = document.getElementById('pUnit');
    if(pUnitInp) pUnitInp.placeholder = smartU.placeholder;
    
    const posTabs = document.getElementById('posCategoryTabs');
    if(posTabs) { 
        let activeCat = window.currentPosCategory ? window.currentPosCategory : 'all'; 
        const lang = localStorage.getItem('app_lang') || 'km';
        const d = window.sysI18n ? window.sysI18n[lang] || window.sysI18n.km : {};
        const allLabel = d.allCategoryTab || 'ទាំងអស់ (All)';
        
        let allCount = activeItems.length;
        let tabsHtml = `<button class="pos-tab ${activeCat === 'all' ? 'active' : ''}" onclick="window.setPosCategory('all')">${allLabel} (${allCount})</button>`; 
        
        cats.forEach(c => { 
            let catCount = activeItems.filter(p => p.category === c).length;
            tabsHtml += `<button class="pos-tab ${activeCat === c ? 'active' : ''}" onclick="window.setPosCategory('${window.escapeJsAttr(c)}')">${window.escapeHTML(c)} (${catCount})</button>`; 
        }); 
        posTabs.innerHTML = tabsHtml; 
        
        if(typeof window.initPosTabScroll === 'function') window.initPosTabScroll();
    }
};

window.setPOSView = function(mode, skipRender = false) {
    window.currentPOSView = mode; 
    localStorage.setItem(window.getBranchKey('pos_view_mode'), mode); 
    const btnGrid = document.getElementById('btnPOSGridView'); 
    const btnList = document.getElementById('btnPOSListView');
    if(!btnGrid || !btnList) return;
    if (mode === 'grid') { 
        btnGrid.style.background = 'var(--primary)'; btnGrid.style.color = '#fff'; 
        btnList.style.background = 'transparent'; btnList.style.color = 'var(--text-main)'; 
    } else { 
        btnList.style.background = 'var(--primary)'; btnList.style.color = '#fff'; 
        btnGrid.style.background = 'transparent'; btnGrid.style.color = 'var(--text-main)'; 
    } 
    if (!skipRender) window.renderPOSProducts();
};

window._posRenderedItems = [];
window._posRenderedCount = 0;
window._POS_PAGE_SIZE = 60;

window.getPosCartQtyMap = function() {
    const map = Object.create(null);
    (window.cart || []).forEach(c => {
        if (!c) return;
        const q = parseInt(c.cartQty) || 0;
        const k1 = String(c.id);
        map[k1] = (map[k1] || 0) + q;
        if (c.isSpicyBowl && c.baseProdId) {
            const k2 = String(c.baseProdId);
            map[k2] = (map[k2] || 0) + q;
        }
    });
    return map;
};

// ⚡ O(1) Fast Cart Badge Sync (Updates ONLY badge numbers without destroying/rebuilding 645+ product cards!)
window.syncPosCartBadgesOnly = function() {
    if (window.currentPOSView !== 'grid') return;
    const container = document.getElementById('posProductGridContainer');
    if (!container) return;
    const qtyMap = window.getPosCartQtyMap();
    const btns = container.querySelectorAll('.pos-add-btn[data-prod-id]');
    btns.forEach(btn => {
        const pid = btn.getAttribute('data-prod-id');
        const q = qtyMap[pid] || 0;
        if (q > 0) {
            if (btn.textContent !== String(q)) btn.textContent = String(q);
            if (!btn.classList.contains('added')) { btn.classList.add('added'); btn.classList.remove('empty'); }
        } else {
            if (btn.textContent !== '+') btn.textContent = '+';
            if (!btn.classList.contains('empty')) { btn.classList.add('empty'); btn.classList.remove('added'); }
        }
    });
};

window._buildPosGridCardHtml = function(p, qtyMap, d, _isUnlFood) {
    let pQty = parseFloat(p.qty) || 0;
    let isUnlP = _isUnlFood(p);
    let stockBadge = '';
    if (isUnlP) stockBadge = '';
    else if (pQty <= 0) stockBadge = `<div class="badge-cat" style="background: var(--danger); color: #fff; top: 8px; right: auto; left: 8px; padding: 3px 6px; font-size: 11px; border-radius: 4px;">${d.lblOutStock || '❌ អស់ស្តុក'}</div>`;
    else stockBadge = `<div class="badge-cat" style="background: ${pQty<=5?'var(--warning)':'var(--primary)'}; color: ${pQty<=5?'#000':'#fff'}; top: 8px; right: auto; left: 8px; padding: 3px 6px; font-size: 11px; border-radius: 4px;">${d.lblStockLeft || '📦 សល់:'} ${pQty}</div>`;

    let safeCondition = window.escapeHTML(p.condition);
    let conditionBadge = (window.sysSettings && window.sysSettings.condition && p.condition) ? `<div class="badge-cat" style="background: #38bdf8; color: #fff; top: 8px; right: 8px; padding: 3px 6px; font-size: 10px; border-radius: 4px;">${safeCondition}</div>` : '';
    let expiryBadge = (window.sysSettings && window.sysSettings.expiry && p.expiry) ? `<div style="font-size:10px; color:var(--warning); margin-top:2px;">📅 ផុតកំណត់: ${window.formatDateDMY ? window.formatDateDMY(p.expiry) : p.expiry}</div>` : '';

    let pidStr = String(p.id);
    let qtyInCart = qtyMap[pidStr] || 0;
    let btnHtml = qtyInCart > 0
        ? `<div class="pos-add-btn added" data-prod-id="${window.escapeHTML(pidStr)}">${qtyInCart}</div>`
        : `<div class="pos-add-btn empty" data-prod-id="${window.escapeHTML(pidStr)}">+</div>`;
    let rielHtml = (parseFloat(p.riel)||0) > 0 ? `<span style="font-size:var(--fs-11); color:var(--text-muted); font-weight:normal;">| ${parseFloat(p.riel).toLocaleString()} ៛</span>` : '';
    let itemOpacity = (!isUnlP && pQty <= 0) ? 'opacity: 0.6; filter: grayscale(50%);' : '';
    let safeName = window.escapeHTML(p.name);

    return `<div class="pos-item" data-prod-id="${window.escapeHTML(pidStr)}" style="${itemOpacity}" onclick="window.addToCart('${window.escapeJsAttr(p.id)}')"><div class="pos-item-img-container">${stockBadge}${conditionBadge}<img src="${p.image||window.SKM_IMG_FALLBACK||'https://placehold.co/200?text=No+Img'}" alt="Product" loading="lazy" onerror="this.onerror=null;this.src=window.SKM_IMG_FALLBACK||'https://placehold.co/200?text=No+Img';">${btnHtml}</div><div class="pos-item-details"><div class="pos-item-price">${window.fMoney(p.price)} ${rielHtml}</div><div class="pos-item-name" title="${safeName}">${safeName}</div>${expiryBadge}</div></div>`;
};

window.loadMorePOSProducts = function() {
    const items = window._posRenderedItems || [];
    if (window._posRenderedCount >= items.length) return;
    const container = document.getElementById('posProductGridContainer');
    if (!container) return;
    const d = getPosI18n();
    const _isUnlFood = (item) => typeof window.isRestaurantUnlimitedItem === 'function' && window.isRestaurantUnlimitedItem(item);
    const qtyMap = window.getPosCartQtyMap();

    const start = window._posRenderedCount;
    const nextBatch = items.slice(start, start + window._POS_PAGE_SIZE);
    window._posRenderedCount += nextBatch.length;

    if (window.currentPOSView === 'grid') {
        const gridEl = container.querySelector('.pos-products');
        if (gridEl) {
            const fragHtml = nextBatch.map(p => window._buildPosGridCardHtml(p, qtyMap, d, _isUnlFood)).join('');
            gridEl.insertAdjacentHTML('beforeend', fragHtml);
        }
    } else {
        const tbody = container.querySelector('#mainPOSTable tbody');
        if (tbody) {
            const rowsHtml = nextBatch.map(p => {
                let pQty = parseFloat(p.qty) || 0;
                let isUnlP = _isUnlFood(p);
                let stockText = isUnlP ? `<span style="color:var(--success); font-weight:bold;">🍳 ∞ ម្ហូប</span>` : (pQty <= 0 ? `<span style="color:var(--danger); font-weight:bold;">អស់ស្តុក</span>` : `<span style="color:${pQty<=5?'var(--warning)':'var(--success)'}">${pQty}</span> ${window.escapeHTML(p.unit)||''}`);
                let rielHtml = (parseFloat(p.riel)||0) > 0 ? `<br><span style="font-size:var(--fs-11); color:var(--text-muted);">${parseFloat(p.riel).toLocaleString()} ៛</span>` : '';
                let itemOpacity = (!isUnlP && pQty <= 0) ? 'opacity: 0.6;' : '';
                let safeCondition = window.escapeHTML(p.condition);
                let conditionBadge = (window.sysSettings && window.sysSettings.condition && p.condition) ? `<span style="font-size:10px; background:#38bdf8; color:#fff; padding:2px 4px; border-radius:4px; margin-left:4px;">${safeCondition}</span>` : '';
                let expiryDisplay = (window.sysSettings && window.sysSettings.expiry && p.expiry) ? `<br><span style="color:var(--warning); font-size:10px;">📅 ផុតកំណត់: ${window.formatDateDMY ? window.formatDateDMY(p.expiry) : p.expiry}</span>` : '';
                let safeName = window.escapeHTML(p.name);
                return `<tr data-id="${p.id}" style="${itemOpacity}"><td style="text-align:center; padding: 5px;"><img src="${p.image||window.SKM_IMG_FALLBACK||'https://placehold.co/100?text=Img'}" loading="lazy" onerror="this.onerror=null;this.src=window.SKM_IMG_FALLBACK||'https://placehold.co/100?text=Img';" style="width:45px; height:45px; object-fit:cover; border-radius:6px; border:1px solid var(--border);"></td><td data-sort="${String(p.name).replace(/"/g, '&quot;')}" style="padding: 5px 10px;"><div style="font-weight:bold; color:var(--text-main); margin-bottom:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${safeName} ${conditionBadge}</div><div style="font-size:var(--fs-11); color:var(--text-muted);">ស្តុក: ${stockText} ${expiryDisplay}</div></td><td data-sort="${p.price}" style="text-align:right; font-weight:bold; color:var(--success); padding: 5px 10px;">${window.fMoney(p.price)}${rielHtml}</td><td style="text-align:center; padding: 5px;"><button class="btn btn-primary" style="padding: 6px 12px; font-size:var(--fs-12);" onclick="window.addToCart('${window.escapeJsAttr(p.id)}')">${d.btnAddShort || '➕ បន្ថែម'}</button></td></tr>`;
            }).join('');
            tbody.insertAdjacentHTML('beforeend', rowsHtml);
        }
    }

    const moreWrap = document.getElementById('posLoadMoreWrap');
    if (moreWrap) {
        const left = items.length - window._posRenderedCount;
        if (left <= 0) moreWrap.remove();
        else {
            const btn = moreWrap.querySelector('button');
            if (btn) btn.textContent = `⬇️ បង្ហាញបន្ថែម (${window._posRenderedCount} / ${items.length} មុខ)`;
        }
    }
};

window.renderPOSProducts = function() {
    const container = document.getElementById('posProductGridContainer'); 
    if(!container) return;
    const d = getPosI18n();
    try {
        const searchInputEl = document.getElementById('posSearch'); 
        const search = searchInputEl ? searchInputEl.value.toLowerCase().trim() : ''; 
        const posCat = window.currentPosCategory ? window.currentPosCategory : 'all';
        let availableItems = (window.inventory || []).filter(p => p !== null && typeof p === 'object');
        
        if (search) availableItems = availableItems.filter(p => {
            if(!p) return false;
            return (p.name?String(p.name).toLowerCase():'').includes(search) || (p.customId?String(p.customId).toLowerCase():'').includes(search) || (p.desc?String(p.desc).toLowerCase():'').includes(search) || (p.id?String(p.id).toLowerCase():'').includes(search) || (typeof window.phMatchesGenericSearch === 'function' && window.phMatchesGenericSearch(p, search));
        });
        if (posCat !== 'all') availableItems = availableItems.filter(p => p && p.category === posCat);

        const _isUnlFood = (item) => typeof window.isRestaurantUnlimitedItem === 'function' && window.isRestaurantUnlimitedItem(item);
        availableItems.sort((a, b) => {
            let outA = (!_isUnlFood(a) && (parseFloat(a.qty)||0) <= 0) ? 1 : 0; 
            let outB = (!_isUnlFood(b) && (parseFloat(b.qty)||0) <= 0) ? 1 : 0;
            if (outA !== outB) return outA - outB; 
            return String(b.id || '').localeCompare(String(a.id || '')); 
        });

        window._posRenderedItems = availableItems;
        window._posRenderedCount = 0;

        if (availableItems.length === 0) { 
            container.innerHTML = `<div style="text-align: center; color: var(--text-muted); padding: 40px; background: rgba(0,0,0,0.05); border-radius: 8px;">${d.noPosItems || 'មិនមានទំនិញទេ'}</div>`; 
            return; 
        }

        const firstBatch = availableItems.slice(0, window._POS_PAGE_SIZE);
        window._posRenderedCount = firstBatch.length;
        const qtyMap = window.getPosCartQtyMap();
        const remainingCount = availableItems.length - window._posRenderedCount;
        const loadMoreHtml = remainingCount > 0
            ? `<div id="posLoadMoreWrap" style="text-align:center; padding:14px 0 8px;"><button type="button" class="btn btn-outline" style="padding:8px 20px; font-size:13px; border-color:var(--primary); color:var(--primary);" onclick="window.loadMorePOSProducts()">⬇️ បង្ហាញបន្ថែម (${window._posRenderedCount} / ${availableItems.length} មុខ)</button></div>`
            : '';

        if (window.currentPOSView === 'grid') {
            const cardsHtml = firstBatch.map(p => window._buildPosGridCardHtml(p, qtyMap, d, _isUnlFood)).join('');
            container.innerHTML = `<div class="pos-products">${cardsHtml}</div>${loadMoreHtml}`;
        } else {
            let tableHTML = `<div class="table-responsive" style="height: 100%;"><table id="mainPOSTable" style="font-size: var(--fs-13); width: 100%;"><thead><tr class="header-row"><th style="width: 60px; text-align:center;">${d.thImg || 'រូបភាព'}</th><th onclick="if(window.sortTable) window.sortTable('mainPOSTable', 1)">${d.thProdName || 'ឈ្មោះទំនិញ'} <span>⬍</span></th><th style="width: 120px; text-align:right;" onclick="if(window.sortTable) window.sortTable('mainPOSTable', 2, 'number')">${d.thPrice || 'តម្លៃលក់'} <span>⬍</span></th><th style="width: 90px; text-align:center;">${d.thAction || 'សកម្មភាព'}</th></tr><tr class="filter-row"><th></th><th><input type="text" class="col-filter" onkeyup="if(window.filterTable) window.filterTable('mainPOSTable')" placeholder="ស្វែងរកឈ្មោះ..."></th><th><input type="text" class="col-filter" onkeyup="if(window.filterTable) window.filterTable('mainPOSTable')" placeholder="ស្វែងរកតម្លៃ..."></th><th></th></tr></thead><tbody>`;
            
            firstBatch.forEach(p => {
                if(!p) return;
                let pQty = parseFloat(p.qty) || 0;
                let isUnlP = _isUnlFood(p);
                let stockText = isUnlP ? `<span style="color:var(--success); font-weight:bold;">🍳 ∞ ម្ហូប</span>` : (pQty <= 0 ? `<span style="color:var(--danger); font-weight:bold;">អស់ស្តុក</span>` : `<span style="color:${pQty<=5?'var(--warning)':'var(--success)'}">${pQty}</span> ${window.escapeHTML(p.unit)||''}`);
                let rielHtml = (parseFloat(p.riel)||0) > 0 ? `<br><span style="font-size:var(--fs-11); color:var(--text-muted);">${parseFloat(p.riel).toLocaleString()} ៛</span>` : '';
                let itemOpacity = (!isUnlP && pQty <= 0) ? 'opacity: 0.6;' : '';
                let safeCondition = window.escapeHTML(p.condition);
                let conditionBadge = (window.sysSettings && window.sysSettings.condition && p.condition) ? `<span style="font-size:10px; background:#38bdf8; color:#fff; padding:2px 4px; border-radius:4px; margin-left:4px;">${safeCondition}</span>` : '';
                let expiryDisplay = (window.sysSettings && window.sysSettings.expiry && p.expiry) ? `<br><span style="color:var(--warning); font-size:10px;">📅 ផុតកំណត់: ${window.formatDateDMY ? window.formatDateDMY(p.expiry) : p.expiry}</span>` : '';
                let safeName = window.escapeHTML(p.name);

                tableHTML += `<tr data-id="${p.id}" style="${itemOpacity}"><td style="text-align:center; padding: 5px;"><img src="${p.image||window.SKM_IMG_FALLBACK||'https://placehold.co/100?text=Img'}" loading="lazy" onerror="this.onerror=null;this.src=window.SKM_IMG_FALLBACK||'https://placehold.co/100?text=Img';" style="width:45px; height:45px; object-fit:cover; border-radius:6px; border:1px solid var(--border);"></td><td data-sort="${String(p.name).replace(/"/g, '&quot;')}" style="padding: 5px 10px;"><div style="font-weight:bold; color:var(--text-main); margin-bottom:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${safeName} ${conditionBadge}</div><div style="font-size:var(--fs-11); color:var(--text-muted);">ស្តុក: ${stockText} ${expiryDisplay}</div></td><td data-sort="${p.price}" style="text-align:right; font-weight:bold; color:var(--success); padding: 5px 10px;">${window.fMoney(p.price)}${rielHtml}</td><td style="text-align:center; padding: 5px;"><button class="btn btn-primary" style="padding: 6px 12px; font-size:var(--fs-12);" onclick="window.addToCart('${window.escapeJsAttr(p.id)}')">${d.btnAddShort || '➕ បន្ថែម'}</button></td></tr>`;
            });
            container.innerHTML = tableHTML + `</tbody></table>${loadMoreHtml}</div>`;
        }

        // Bind infinite auto-scroll once on #posProductGridContainer
        if (!container.__skmScrollBound) {
            container.__skmScrollBound = true;
            container.addEventListener('scroll', () => {
                if (window._posRenderedCount < (window._posRenderedItems || []).length) {
                    if (container.scrollTop + container.clientHeight >= container.scrollHeight - 260) {
                        window.loadMorePOSProducts();
                    }
                }
            }, { passive: true });
        }
    } catch(err) { 
        container.innerHTML = `<div style="text-align:center; padding:40px; color:var(--danger);">Error POS: ${err.message}</div>`; 
    }
};

window.addToCart = function(id) { 
    if (typeof window.playBeep === 'function') window.playBeep(); 
    const p = (window.inventory || []).find(i => i && String(i.id) === String(id)); 
    if (!p) return; 
    if (!window.cart) window.cart = [];
    const cItem = window.cart.find(c => c && String(c.id) === String(id)); 
    const isUnlimited = typeof window.isRestaurantUnlimitedItem === 'function' && window.isRestaurantUnlimitedItem(p);
    let stockQty = isUnlimited ? 999999 : (parseInt(p.qty) || 0);

    const executeAddToCart = () => {
        let globalRateEl = document.getElementById('globalExchangeRate'); 
        let currentRate = parseFloat(globalRateEl ? globalRateEl.value : window.cartRate) || 4000;
        let effectiveUsdPrice = parseFloat(p.price) > 0 ? parseFloat(p.price) : ((parseFloat(p.riel) || 0) / currentRate);

        if (cItem) { 
            if (isUnlimited || cItem.cartQty < stockQty || (window.sysSettings && window.sysSettings.preorder)) { 
                cItem.cartQty++; 
                cItem.qty = cItem.cartQty;
                if (effectiveUsdPrice > 0 && !(parseFloat(cItem.price) > 0)) cItem.price = effectiveUsdPrice;
            } else { 
                notifyPosUser(`ស្តុកមានត្រឹមតែ ${stockQty} ${window.escapeHTML(p.unit)||'ឯកតា'} ប៉ុណ្ណោះ!`); 
            } 
        } else { 
            window.cart.push({
                ...p,
                price: effectiveUsdPrice,
                cartQty: 1,
                qty: 1
            }); 
        } 
        window.renderCart(); 
        window.syncPosCartBadgesOnly();
    };
    
    if (stockQty <= 0 && window.sysSettings && window.sysSettings.preorder) {
        if (cItem) {
            executeAddToCart();
        } else if (typeof window.ksMsg === 'function') {
            window.ksMsg(`ទំនិញ "${window.escapeHTML(p.name)}" អស់ពីស្តុកហើយ! តើអ្នកចង់កត់ត្រាវាជាការកុម្ម៉ង់ទុកមុន (Pre-order) មែនទេ?`, 'បញ្ជាក់ Pre-order', true, executeAddToCart);
        } else {
            executeAddToCart();
        }
        return;
    } else if (stockQty <= 0) {
        return notifyPosUser('ទំនិញនេះអស់ពីស្តុកហើយ!');
    }

    executeAddToCart();
};

window.getCartItemUnitPricing = function(c) {
    if (c && (c.isFoc === true || c._isCompFree === true)) {
        return { origUsd: 0, pRiel: 0, baseUsd: 0, modExtra: 0, beforeDiscUsd: 0, discUsd: 0, finalUnitUsd: 0 };
    }
    const rate = window.cartRate || 4000;
    const isCustomPriced = Boolean(c.isCombo || c.isDosePack || c.skmMultiUnit || c._isMarketPrice || c._isQuickExtra || (c.phOverridePrice != null && !isNaN(parseFloat(c.phOverridePrice))));
    const baseLookupId = c.isSpicyBowl && c.baseProdId ? c.baseProdId : c.id;
    const origProd = isCustomPriced ? null : (window.inventory || []).find(i => i && String(i.id) === String(baseLookupId));

    // Cache immutable base price for non-inventory items (Combo / Market / Quick Extra) so repeated renderCart() NEVER compounds discounts or modifiers!
    if (!origProd && c.phOverridePrice == null && (c._baseUnitUsd == null || isNaN(parseFloat(c._baseUnitUsd)))) {
        c._baseUnitUsd = parseFloat(c.price) || 0;
    }

    const origUsd = (c.phOverridePrice != null && !isNaN(parseFloat(c.phOverridePrice)))
        ? parseFloat(c.phOverridePrice)
        : (origProd ? (parseFloat(origProd.price) || 0) : (c._baseUnitUsd != null ? parseFloat(c._baseUnitUsd) : (parseFloat(c.price) || 0)));
    const pRiel = parseFloat(c.riel) || 0;
    const baseUsd = origUsd > 0 ? origUsd : (pRiel > 0 ? (pRiel / rate) : (c._baseUnitUsd != null ? parseFloat(c._baseUnitUsd) : (parseFloat(c.price) || 0)));
    const modExtra = parseFloat(c.modifierExtra) || 0;
    const beforeDiscUsd = baseUsd + modExtra;
    const discVal = parseFloat(c.itemDiscVal) || 0;
    let discUsd = 0;
    if (discVal > 0) {
        discUsd = (c.itemDiscType === '$')
            ? Math.min(beforeDiscUsd, discVal)
            : beforeDiscUsd * (Math.min(100, Math.max(0, discVal)) / 100);
    }
    const finalUnitUsd = Math.max(0, beforeDiscUsd - discUsd);
    return { origUsd, pRiel, baseUsd, modExtra, beforeDiscUsd, discUsd, finalUnitUsd };
};

function getComboMaxAvailableSets(cItem) {
    if (!cItem || !Array.isArray(cItem.comboItems) || cItem.comboItems.length === 0) return 9999;
    let minSets = 9999;
    cItem.comboItems.forEach(comp => {
        const p = (window.inventory || []).find(i => i && String(i.id) === String(comp.id));
        if (typeof window.isRestaurantUnlimitedItem === 'function' && window.isRestaurantUnlimitedItem(p || comp)) return;
        const avail = p ? (parseInt(p.qty) || 0) : 0;
        const perSet = Math.max(1, parseInt(comp.qty) || 1);
        minSets = Math.min(minSets, Math.floor(avail / perSet));
    });
    return Math.max(0, minSets);
}

window.updateCartQty = function(id, change) { 
    if(change > 0 && typeof window.playBeep === 'function') window.playBeep(); 
    const cItem = (window.cart || []).find(c => c && String(c.id) === String(id)); 
    if (!cItem) return;
    const isAdHocItem = Boolean(cItem._isMarketPrice || cItem._isQuickExtra || cItem._isVipRoomFee || String(cItem.id || '').startsWith('INV_ITEM_'));
    const isSpecialPack = Boolean(cItem.isCombo || cItem.isDosePack || cItem.skmMultiUnit || isAdHocItem);
    const lookupId = (cItem.isFoc && cItem.focBaseId) ? cItem.focBaseId : ((cItem.isSpicyBowl && cItem.baseProdId) ? cItem.baseProdId : id);
    const p = isSpecialPack ? null : (window.inventory || []).find(i => i && String(i.id) === String(lookupId)); 
    if (!isSpecialPack && !p && change > 0) return;
    const isUnlimited = isAdHocItem || (!isSpecialPack && p && typeof window.isRestaurantUnlimitedItem === 'function' && window.isRestaurantUnlimitedItem(p));
    let stockQty = cItem.isCombo
        ? getComboMaxAvailableSets(cItem)
        : ((cItem.isDosePack || isAdHocItem) ? 9999 : (cItem.skmMultiUnit ? Math.max(1, parseInt(cItem.qty) || 999) : (isUnlimited ? 999999 : (p ? (parseInt(p.qty) || 0) : 9999)))); 
    cItem.cartQty += change; 
    
    if(!isUnlimited && change > 0 && cItem.cartQty > stockQty && !(window.sysSettings && window.sysSettings.preorder)) { 
        cItem.cartQty = stockQty; 
        notifyPosUser(`ស្តុកមានត្រឹមតែ ${stockQty} ${window.escapeHTML(cItem.isCombo ? 'ឈុត' : ((p && p.unit) || cItem.unit || 'ឯកតា'))} ប៉ុណ្ណោះ!`); 
    } 
    
    cItem.qty = cItem.cartQty;

    if(cItem.cartQty <= 0) {
        window.cart = window.cart.filter(c => c && String(c.id) !== String(id));
    }
    
    window.renderCart(); 
    window.syncPosCartBadgesOnly();
};

window.setCartQtyManually = function(id, val) {
    let newQty = parseInt(val);
    if (isNaN(newQty) || newQty <= 0) { 
        window.cart = (window.cart || []).filter(c => c && String(c.id) !== String(id));
    } else {
        const cItem = (window.cart || []).find(c => c && String(c.id) === String(id)); 
        if (!cItem) return;
        const isAdHocItem = Boolean(cItem._isMarketPrice || cItem._isQuickExtra || cItem._isVipRoomFee || String(cItem.id || '').startsWith('INV_ITEM_'));
        const isSpecialPack = Boolean(cItem.isCombo || cItem.isDosePack || cItem.skmMultiUnit || isAdHocItem);
        const lookupId = (cItem.isFoc && cItem.focBaseId) ? cItem.focBaseId : ((cItem.isSpicyBowl && cItem.baseProdId) ? cItem.baseProdId : id);
        const p = isSpecialPack ? null : (window.inventory || []).find(i => i && String(i.id) === String(lookupId)); 
        if(!isSpecialPack && !p) return;
        const isUnlimited = isAdHocItem || (!isSpecialPack && p && typeof window.isRestaurantUnlimitedItem === 'function' && window.isRestaurantUnlimitedItem(p));
        let stockQty = cItem.isCombo
            ? getComboMaxAvailableSets(cItem)
            : ((cItem.isDosePack || isAdHocItem) ? 9999 : (cItem.skmMultiUnit ? Math.max(1, parseInt(cItem.qty) || 999) : (isUnlimited ? 999999 : (p ? (parseInt(p.qty) || 0) : 9999))));
        
        if(!isUnlimited && newQty > stockQty && !(window.sysSettings && window.sysSettings.preorder)) { 
            cItem.cartQty = stockQty; 
            notifyPosUser(`ស្តុកមានត្រឹមតែ ${stockQty} ${window.escapeHTML(cItem.isCombo ? 'ឈុត' : ((p && p.unit) || cItem.unit || 'ឯកតា'))} ប៉ុណ្ណោះ!`); 
        } else {
            cItem.cartQty = newQty;
        }
        cItem.qty = cItem.cartQty;
    }
    window.renderCart(); 
    window.syncPosCartBadgesOnly();
};

window.openQuickEditCartPriceModal = function(cartId) {
    const item = (window.cart || []).find(c => c && String(c.id) === String(cartId));
    if (!item) return;
    const pr = window.getCartItemUnitPricing(item);
    const curUsd = Number(pr.baseUsd || item.price || 0);

    let modal = document.getElementById('skmQuickPriceModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'skmQuickPriceModal';
        modal.className = 'modal-overlay';
        modal.style.zIndex = '10049';
        modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
        modal.innerHTML = `
            <div class="modal" style="max-width:390px; width:94%;">
                <div class="modal-header">
                    <h2 id="skmQpTitle" style="font-size:16px; color:var(--success);">✏️ កែ ឬ ថែម/ថយតម្លៃ</h2>
                    <button type="button" class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmQuickPriceModal').style.display='none'">✕</button>
                </div>
                <div class="modal-body" style="display:flex; flex-direction:column; gap:12px;">
                    <input type="hidden" id="skmQpCartId">
                    <div>
                        <label style="font-size:12px; font-weight:800; display:block; margin-bottom:5px;">តម្លៃថ្មីក្នុង ១ ឯកតា ($ USD)៖</label>
                        <input id="skmQpInp" type="number" step="0.05" min="0" class="form-control" style="width:100%; font-size:22px; font-weight:900; text-align:center;" onkeydown="if(event.key==='Enter') window.saveQuickEditCartPrice()">
                    </div>
                    <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:6px;">
                        <button type="button" class="btn btn-outline" style="padding:7px 4px; font-size:12px; color:#ef4444; border-color:rgba(239,68,68,0.45);" onclick="window.nudgeQuickCartPrice(-1.00)">- $1.00</button>
                        <button type="button" class="btn btn-outline" style="padding:7px 4px; font-size:12px; color:#ef4444; border-color:rgba(239,68,68,0.45);" onclick="window.nudgeQuickCartPrice(-0.50)">- $0.50</button>
                        <button type="button" class="btn btn-outline" style="padding:7px 4px; font-size:12px; color:#ef4444; border-color:rgba(239,68,68,0.45);" onclick="window.nudgeQuickCartPrice(-0.25)">- $0.25</button>
                        <button type="button" class="btn btn-outline" style="padding:7px 4px; font-size:12px; color:#10b981; border-color:rgba(16,185,129,0.45);" onclick="window.nudgeQuickCartPrice(0.25)">+ $0.25</button>
                        <button type="button" class="btn btn-outline" style="padding:7px 4px; font-size:12px; color:#10b981; border-color:rgba(16,185,129,0.45);" onclick="window.nudgeQuickCartPrice(0.50)">+ $0.50</button>
                        <button type="button" class="btn btn-outline" style="padding:7px 4px; font-size:12px; color:#10b981; border-color:rgba(16,185,129,0.45);" onclick="window.nudgeQuickCartPrice(1.00)">+ $1.00</button>
                    </div>
                    <div style="display:flex; gap:8px;">
                        <button type="button" class="btn btn-outline" style="flex:1; font-size:12px;" onclick="window.resetQuickEditCartPrice()">↩️ តម្លៃដើម</button>
                        <button type="button" class="btn btn-success" style="flex:1.6; padding:10px; font-size:14px; font-weight:900;" onclick="window.saveQuickEditCartPrice()">✅ រក្សាទុកតម្លៃ</button>
                    </div>
                </div>
            </div>`;
        document.body.appendChild(modal);
    }
    document.getElementById('skmQpCartId').value = String(item.id);
    document.getElementById('skmQpTitle').textContent = `✏️ តម្លៃ៖ ${String(item.baseName || item.name || '').slice(0, 26)}`;
    document.getElementById('skmQpInp').value = curUsd.toFixed(2);
    modal.style.display = 'flex';
    setTimeout(() => { const inp = document.getElementById('skmQpInp'); if (inp) { inp.focus(); inp.select(); } }, 50);
};

window.nudgeQuickCartPrice = function(delta) {
    const inp = document.getElementById('skmQpInp');
    if (!inp) return;
    const cur = parseFloat(inp.value) || 0;
    inp.value = Math.max(0, Number((cur + delta).toFixed(2))).toFixed(2);
};

window.resetQuickEditCartPrice = function() {
    const cid = document.getElementById('skmQpCartId')?.value;
    const item = (window.cart || []).find(c => c && String(c.id) === String(cid));
    if (!item) return;
    delete item.phOverridePrice;
    const baseId = (item.isSpicyBowl && item.baseProdId) ? item.baseProdId : item.id;
    const orig = (window.inventory || []).find(p => p && String(p.id) === String(baseId));
    if (orig) { item.price = parseFloat(orig.price) || 0; item.riel = parseFloat(orig.riel) || 0; }
    else if (item._baseUnitUsd != null) { item.price = Number(item._baseUnitUsd) || 0; item.riel = Math.round(item.price * (window.cartRate || 4000)); }
    document.getElementById('skmQuickPriceModal').style.display = 'none';
    if (typeof window.renderCart === 'function') window.renderCart();
    notifyPosUser('↩️ បានត្រឡប់ទៅតម្លៃដើមវិញ!');
};

window.saveQuickEditCartPrice = function() {
    const cid = document.getElementById('skmQpCartId')?.value;
    const item = (window.cart || []).find(c => c && String(c.id) === String(cid));
    if (!item) return;
    const nextVal = Math.max(0, Number((parseFloat(document.getElementById('skmQpInp')?.value) || 0).toFixed(2)));
    const baseId = (item.isSpicyBowl && item.baseProdId) ? item.baseProdId : item.id;
    const origProd = (window.inventory || []).find(p => p && String(p.id) === String(baseId));
    const origUsd = origProd ? (parseFloat(origProd.price) || 0) : (parseFloat(item._origPrice ?? item.price) || 0);
    const prevUsd = Number(window.getCartItemUnitPricing(item).baseUsd || item.price || 0);

    const applyPriceEdit = () => {
        item._origPrice = item._origPrice != null ? item._origPrice : origUsd;
        item.phOverridePrice = nextVal;
        item.price = nextVal;
        item.riel = Math.round(nextVal * (window.cartRate || 4000));
        const qm = document.getElementById('skmQuickPriceModal');
        if (qm) qm.style.display = 'none';
        if (typeof window.renderCart === 'function') window.renderCart();

        const actor = window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'POS';
        const nm = item.baseName || item.name || 'Item';
        const diffNote = `កែតម្លៃ $${prevUsd.toFixed(2)} ➔ $${nextVal.toFixed(2)} (ដើម $${origUsd.toFixed(2)})`;
        if (typeof window.skmLogRestaurantAction === 'function') {
            window.skmLogRestaurantAction('✏️ កែតម្លៃក្នុងកន្ត្រក', nm, item.cartQty || 1, diffNote);
        } else if (typeof window.logAction === 'function') {
            window.logAction('price_override', nm, item.cartQty || 1, diffNote, window.activeUser);
        }

        // Anti-Fraud Audit + Telegram Alert when price is reduced below original price!
        const sys = window.sysSettings || {};
        const pf = sys.proFeatures || {};
        if (nextVal < origUsd - 0.005) {
            if (pf.antiFraudAudit === true) {
                try {
                    const br = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
                    const aKey = `ks2_${br}_anti_fraud_logs`;
                    const logs = JSON.parse(localStorage.getItem(aKey) || '[]');
                    logs.unshift({
                        id: 'AF_' + Date.now(),
                        timestamp: Date.now(),
                        date: new Date().toLocaleString('km-KH'),
                        action: 'PRICE_OVERRIDE_DOWN',
                        staff: actor,
                        detail: `${nm}: $${origUsd.toFixed(2)} ➔ $${nextVal.toFixed(2)} (×${item.cartQty || 1})`
                    });
                    localStorage.setItem(aKey, JSON.stringify(logs.slice(0, 300)));
                } catch (e) {}
            }
            if (pf.antiFraudTelegram === true && navigator.onLine) {
                const tok = (sys.orderTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
                const cidTg = (sys.antiFraudTelegramChatId || sys.orderTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
                if (tok && cidTg) {
                    const msg = `🚨 <b>⚠️ បុគ្គលិកបន្ថយតម្លៃទំនិញក្នុងកន្ត្រក (Price Override)</b>\n🏪 ហាង: <b>${window.escapeHTML(window.shopName || 'SKM POS')}</b>\n👤 អ្នកកែ: ${window.escapeHTML(actor)}\n🍜 មុខទំនិញ: <b>${window.escapeHTML(nm)}</b> (×${item.cartQty || 1})\n💵 តម្លៃដើម: $${origUsd.toFixed(2)} ➔ កែជា: <b>$${nextVal.toFixed(2)}</b>`;
                    fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ chat_id: cidTg, text: msg, parse_mode: 'HTML' })
                    }).catch(() => {});
                }
            }
        }
        if (typeof window.showToast === 'function') window.showToast(`✅ កែតម្លៃ "${nm}" ជា $${nextVal.toFixed(2)}!`);
    };

    const role = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
    const isMgr = role === 'admin' || role === 'manager';
    const pf = (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
    const needPin = !isMgr && (pf.deletePinGuard === true || pf.strictAdminAuth === true) && (nextVal < origUsd - 0.005);

    if (needPin && typeof window.promptPasswordThenRun === 'function') {
        const qm = document.getElementById('skmQuickPriceModal');
        if (qm) qm.style.display = 'none';
        window.promptPasswordThenRun(
            '🔐 បញ្ជាក់លេខកូដដើម្បីបន្ថយតម្លៃ',
            `បន្ថយតម្លៃ "${item.baseName || item.name}" ពី $${origUsd.toFixed(2)} មក $${nextVal.toFixed(2)}៖`,
            applyPriceEdit
        );
    } else {
        applyPriceEdit();
    }
};

window.toggleCartItemTakeaway = function(id) {
    const item = (window.cart || []).find(c => c && String(c.id) === String(id));
    if (!item) return;
    item.isTakeaway = !item.isTakeaway;
    if (typeof window.renderCart === 'function') window.renderCart();
    if (typeof window.showToast === 'function') {
        window.showToast(item.isTakeaway ? `🛍️ បានដាក់ "${item.name}" ជាទិញខ្ចប់!` : `🍽️ បានដូរ "${item.name}" មកញ៉ាំនៅហាងវិញ!`);
    }
};

window.renderCart = function() {
    const cHTML = document.getElementById('cartItems'); 
    if(!cHTML) return;
    const d = getPosI18n();
    let tQty = 0, tUsdOnly = 0, tRielOnly = 0; 
    let globalRateEl = document.getElementById('globalExchangeRate'); 
    window.cartRate = parseFloat(globalRateEl ? globalRateEl.value : 4000) || 4000;
    
    if(!window.cart || window.cart.length === 0) {
        cHTML.innerHTML = `<div style="text-align: center; color: var(--text-muted); margin-top: 50px; font-size: var(--fs-14);">${d.cartEmpty || 'កន្ត្រកទទេ'}</div>`; 
    } else {
        let finalCartHtml = '';
        const pfAdv = (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
        window.cart.forEach(c => {
            if(!c) return; 
            tQty += c.cartQty; 
            const pr = window.getCartItemUnitPricing(c);
            c.price = pr.finalUnitUsd;
            c.qty = c.cartQty;

            if (pr.discUsd > 0 || pr.modExtra > 0 || c.isCombo) {
                tUsdOnly += pr.finalUnitUsd * c.cartQty;
            } else if (pr.origUsd > 0) {
                tUsdOnly += pr.origUsd * c.cartQty;
            } else if (pr.pRiel > 0) {
                tRielOnly += pr.pRiel * c.cartQty;
            } else {
                tUsdOnly += pr.finalUnitUsd * c.cartQty;
            }

            let priceDisplay = (pr.discUsd > 0)
                ? `<s style="color:var(--text-muted); font-size:10px; margin-right:3px;">${window.fMoney(pr.beforeDiscUsd)}</s>${window.fMoney(pr.finalUnitUsd)}`
                : ((pr.origUsd > 0 || pr.modExtra > 0 || c.isCombo) ? window.fMoney(pr.finalUnitUsd) : (pr.pRiel > 0 ? pr.pRiel.toLocaleString()+' ៛' : window.fMoney(pr.finalUnitUsd)));
            let totalDisplay = (pr.origUsd > 0 || pr.discUsd > 0 || pr.modExtra > 0 || c.isCombo)
                ? window.fMoney(pr.finalUnitUsd * c.cartQty)
                : (pr.pRiel > 0 ? (pr.pRiel * c.cartQty).toLocaleString()+' ៛' : window.fMoney(pr.finalUnitUsd * c.cartQty));
            
            let safeName = window.escapeHTML(c.name);
            let safeUnit = window.escapeHTML(c.unit) || 'ឯកតា';
            let advItemBtns = '';
            if (pfAdv.itemDiscounts) {
                const discActive = pr.discUsd > 0;
                advItemBtns += `<button type="button" onclick="window.openItemDiscountModal && window.openItemDiscountModal('${window.escapeJsAttr(c.id)}')" title="បញ្ចុះតម្លៃមុខទំនិញនេះ" style="border:1px solid ${discActive ? 'var(--warning)' : 'var(--border)'}; background:${discActive ? 'rgba(245,158,11,0.18)' : 'transparent'}; color:${discActive ? 'var(--warning)' : 'var(--text-muted)'}; border-radius:5px; padding:1px 5px; font-size:10px; cursor:pointer; margin-left:4px;">🏷️${discActive ? (c.itemDiscType==='$' ? '-$'+c.itemDiscVal : '-'+c.itemDiscVal+'%') : ''}</button>`;
            }
            if (pfAdv.posModifiers && !c.isCombo) {
                advItemBtns += `<button type="button" onclick="window.openPosModifierModal && window.openPosModifierModal('${window.escapeJsAttr(c.id)}')" title="ជម្រើស Size/ស្ករ/ទឹកកក & ក្តារចុចលេខ" style="border:1px solid var(--border); background:transparent; color:var(--primary); border-radius:5px; padding:1px 5px; font-size:10px; cursor:pointer; margin-left:3px;">⚙️</button>`;
            }
            if (pfAdv.spicyNoodlePro === true && !c.isFoc && !c.isCombo) {
                const hasSp = (c.spicyLevel !== undefined && c.spicyLevel !== '') || Boolean(c.kitchenNote);
                const spTxt = (c.spicyLevel !== undefined && c.spicyLevel !== '') ? `🌶️${window.escapeHTML(String(c.spicyLevel))}` : (c.kitchenNote ? '📝Note✓' : '🌶️ហឹរ/Note');
                advItemBtns += `<button type="button" onclick="window.openSpicyNoodleBowlModal && window.openSpicyNoodleBowlModal('${window.escapeJsAttr(c.id)}')" title="រើសកម្រិតហឹរ (0-7) & Note តាមចាន" style="border:1px solid ${hasSp ? '#ef4444' : 'var(--border)'}; background:${hasSp ? 'rgba(239,68,68,0.18)' : 'transparent'}; color:${hasSp ? '#ef4444' : 'var(--text-muted)'}; border-radius:5px; padding:1px 5px; font-size:10px; font-weight:800; cursor:pointer; margin-left:3px;">${spTxt}</button>`;
            }
            if ((pfAdv.orderModes || pfAdv.restaurantPro || pfAdv.spicyNoodlePro) && !c.isFoc) {
                const isTk = Boolean(c.isTakeaway);
                advItemBtns += `<button type="button" onclick="window.toggleCartItemTakeaway && window.toggleCartItemTakeaway('${window.escapeJsAttr(c.id)}')" title="ដាក់មុខនេះជាទិញខ្ចប់ (Takeaway)" style="border:1px solid ${isTk ? '#f97316' : 'var(--border)'}; background:${isTk ? 'rgba(249,115,22,0.22)' : 'transparent'}; color:${isTk ? '#f97316' : 'var(--text-muted)'}; border-radius:5px; padding:1px 5px; font-size:10px; font-weight:800; cursor:pointer; margin-left:3px;">🛍️${isTk ? 'ខ្ចប់' : ''}</button>`;
            }
            if (pfAdv.serialImei && !c.isCombo) {
                const hasSn = Boolean(c.serialNo);
                advItemBtns += `<button type="button" onclick="window.openCartImeiModal && window.openCartImeiModal('${window.escapeJsAttr(c.id)}')" title="បញ្ចូល / ស្កេន Serial ឬ IMEI" style="border:1px solid ${hasSn ? 'var(--success)' : 'var(--border)'}; background:${hasSn ? 'rgba(16,185,129,0.16)' : 'transparent'}; color:${hasSn ? 'var(--success)' : 'var(--text-muted)'}; border-radius:5px; padding:1px 5px; font-size:10px; cursor:pointer; margin-left:3px;">🔢${hasSn ? '✓' : 'IMEI'}</button>`;
            }
            if (pfAdv.pharmacyPro === true) {
                if (!c.isFoc && !c.isDosePack && !c.isCombo && !c.skmMultiUnit) {
                    advItemBtns += `<button type="button" onclick="window.addPhFocBonusForItem && window.addPhFocBonusForItem('${window.escapeJsAttr(c.id)}')" title="ថែមហ្វ្រីបោះដុំ (FOC $0)" style="border:1px solid rgba(16,185,129,0.45); background:rgba(16,185,129,0.12); color:#10b981; border-radius:5px; padding:1px 5px; font-size:10px; cursor:pointer; margin-left:3px;">🎁FOC</button>`;
                }
                advItemBtns += `<button type="button" onclick="window.openPhDosageLabelModal && window.openPhDosageLabelModal('${window.escapeJsAttr(c.id)}')" title="ព្រីនស្លាករបៀបលេបថ្នាំ" style="border:1px solid rgba(56,189,248,0.45); background:rgba(56,189,248,0.12); color:#38bdf8; border-radius:5px; padding:1px 5px; font-size:10px; cursor:pointer; margin-left:3px;">🏷️លេប</button>`;
            }

            const editPriceBtn = (!c.isFoc && !c._isCompFree)
                ? `<button type="button" onclick="window.openQuickEditCartPriceModal && window.openQuickEditCartPriceModal('${window.escapeJsAttr(c.id)}')" title="ចុចដើម្បីថែម/ថយតម្លៃមុខនេះ" style="border:none; background:rgba(16,185,129,0.12); color:var(--success); border-radius:5px; padding:1px 5px; font-size:11px; font-weight:800; cursor:pointer; white-space:nowrap;">${priceDisplay} ✏️</button>`
                : `<span>${priceDisplay}</span>`;

            finalCartHtml += `<div class="cart-item" style="align-items:flex-start; gap:8px;">
                <img src="${c.image||window.SKM_IMG_FALLBACK||'https://placehold.co/100?text=Img'}" loading="lazy" onerror="this.onerror=null;this.src=window.SKM_IMG_FALLBACK||'https://placehold.co/100?text=Img';" style="width: 38px; height: 38px; border-radius: 8px; object-fit: cover; flex-shrink:0; border: 1px solid var(--border);">
                <div style="flex:1; min-width:0;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
                        <div style="font-weight:bold; font-size:var(--fs-13); line-height:1.25; color:var(--text-main); word-break:break-word;">${safeName}${c.kitchenNote ? `<div style="font-size:11px; color:#0284c7; font-weight:700; margin-top:2px;">📝 ${window.escapeHTML(c.kitchenNote)}</div>` : ''}</div>
                        <div style="font-weight:900; font-size:var(--fs-13); color:var(--text-main); white-space:nowrap; flex-shrink:0;">${totalDisplay}</div>
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-top:5px; flex-wrap:wrap;">
                        <div style="display:flex; align-items:center; gap:4px; flex-wrap:wrap;">
                            ${editPriceBtn}
                            <small style="color:var(--text-muted); font-size:10.5px;">/ ${safeUnit}</small>
                        </div>
                        <div style="display:flex; align-items:center; gap:3px; background:var(--bg-dark); padding:1px 2px; border-radius:6px; border:1px solid var(--border); flex-shrink:0;">
                            <button class="qty-btn" onclick="window.updateCartQty('${window.escapeJsAttr(c.id)}', -1)" style="width:22px; height:22px; font-size:var(--fs-14);"> - </button>
                            <input type="number" class="cart-qty-input" value="${c.cartQty}" onchange="window.setCartQtyManually('${window.escapeJsAttr(c.id)}', this.value)" style="width:32px; height:22px; text-align:center; background:transparent; border:none; font-weight:bold; color:var(--text-main); outline:none; font-size:var(--fs-13);">
                            <button class="qty-btn" onclick="window.updateCartQty('${window.escapeJsAttr(c.id)}', 1)" style="width:22px; height:22px; font-size:var(--fs-14);"> + </button>
                        </div>
                    </div>
                    ${advItemBtns ? `<div style="display:flex; align-items:center; flex-wrap:wrap; gap:4px; margin-top:5px;">${advItemBtns.replace(/margin-left:\s*\d+px;?/g, 'white-space:nowrap;')}</div>` : ''}
                </div>
            </div>`;
        });
        cHTML.innerHTML = finalCartHtml;
    }
    
    let posDiscEl = document.getElementById('posDiscount'); 
    let discountValue = parseFloat(posDiscEl ? posDiscEl.value : 0) || 0; 
    let posDiscTypeEl = document.getElementById('posDiscountType'); 
    let discountType = posDiscTypeEl ? posDiscTypeEl.value : '%';
    
    let totalBaseUsd = tUsdOnly + (tRielOnly / window.cartRate); 
    let discountAmountUsd = 0;
    if (discountType === '%') { 
        if(discountValue > 100) discountValue = 100; 
        if(discountValue < 0) discountValue = 0; 
        discountAmountUsd = totalBaseUsd * (discountValue / 100); 
    } else { 
        if(discountValue < 0) discountValue = 0; 
        discountAmountUsd = discountValue; 
        if(discountAmountUsd > totalBaseUsd) discountAmountUsd = totalBaseUsd; 
    }
    let subTotalAfterDiscount = totalBaseUsd - discountAmountUsd; 
    let taxAmountUsd = 0; 
    if (window.sysSettings && window.sysSettings.tax) { 
        let taxRate = parseFloat(window.sysSettings.taxRate) || 0; 
        taxAmountUsd = subTotalAfterDiscount * (taxRate / 100); 
    }
    const deliveryFeeNow = (window.sysSettings?.proFeatures?.orderModes && window.currentPosOrderMode === 'delivery' && window.cart && window.cart.length > 0)
        ? (parseFloat(window.currentDeliveryFeeUsd) || 0) : 0;
    window.cartFinalUsd = subTotalAfterDiscount + taxAmountUsd + deliveryFeeNow; 
    window.cartFinalRiel = window.cartFinalUsd * window.cartRate;
    
    const cartTotalQtyEl = document.getElementById('cartTotalQty');
    if (cartTotalQtyEl) cartTotalQtyEl.innerText = tQty; 
    
    const cartDiscEl = document.getElementById('cartDiscountAmount');
    if (cartDiscEl) {
        if (discountType === '%' && discountValue > 0) {
            cartDiscEl.innerText = `-${window.fMoney(discountAmountUsd)} (${discountValue}%)`;
        } else {
            cartDiscEl.innerText = '-' + window.fMoney(discountAmountUsd);
        }
    } 
    
    const cartTaxEl = document.getElementById('cartTaxAmount');
    if(cartTaxEl) cartTaxEl.innerText = '+' + window.fMoney(taxAmountUsd);
    
    const cartTotEl = document.getElementById('cartTotalAmount');
    if (cartTotEl) cartTotEl.innerText = window.fMoney(window.cartFinalUsd); 
    
    const cartRielEl = document.getElementById('cartTotalAmountRiel');
    if(cartRielEl) {
        if(window.cartFinalRiel > 0) cartRielEl.innerText = Math.round(window.cartFinalRiel).toLocaleString() + ' ៛'; 
        else cartRielEl.innerText = '';
    }
    
    const body = document.getElementById('cartSummaryBody'); 
    if(!body) return;
    const isCollapsed = body.classList.contains('collapsed'); 
    const arrow = isCollapsed ? '▲' : '▼'; 
    const actionText = isCollapsed ? (d.cartToggleTxt || 'បើកផ្ទាំងគិតលុយ (Checkout)') : (d.cartTogglePrefix || 'បង្រួម/ពង្រីក ផ្ទាំងគិតលុយ');
    const mobileInfo = document.getElementById('mobileCartTotalInfo');
    if(mobileInfo) mobileInfo.innerText = `${arrow} ${actionText} - ${tQty} ${d.itemsCountSuffix || 'មុខ'} (${window.fMoney(window.cartFinalUsd)}) ${arrow}`;
    if (typeof window.broadcastToCustomerDisplay === 'function') {
        window.broadcastToCustomerDisplay('cart_update', {
            items: window.cart || [],
            totalUsd: window.cartFinalUsd || 0,
            totalRiel: window.cartFinalRiel || 0,
            rate: window.cartRate || 4000,
            discountUsd: discountAmountUsd || 0,
            taxUsd: taxAmountUsd || 0
        });
    }
};

window.clearCart = function() { 
    if(!window.cart || window.cart.length === 0) return; 
    if (typeof window.ksMsg === 'function') {
        window.ksMsg('តើអ្នកពិតជាចង់លុបទំនិញទាំងអស់ចេញពីកន្ត្រកមែនទេ?', 'បញ្ជាក់ការលុប', true, () => { 
            window.cart = []; 
            window.renderCart(); 
            window.syncPosCartBadgesOnly(); 
        }); 
    } else {
        window.cart = []; 
        window.renderCart(); 
        window.syncPosCartBadgesOnly(); 
    }
};

window.toggleCartSummary = function() { 
    const body = document.getElementById('cartSummaryBody'); 
    const btn = document.getElementById('toggleCartBtn'); 
    if(!body || !btn) return;
    const d = getPosI18n();
    const tQty = (window.cart || []).reduce((acc, item) => acc + item.cartQty, 0);
    if (window.innerWidth <= 768) { 
        body.classList.remove('collapsed');
        body.style.display = '';
        document.getElementById('mobileCartContainer').classList.toggle('open'); 
    } else {
        if (body.classList.contains('collapsed')) { 
            body.classList.remove('collapsed'); 
            body.style.display = '';
            btn.innerHTML = `<span id="mobileCartTotalInfo">▼ ${d.cartTogglePrefix || 'បង្រួម/ពង្រីក ផ្ទាំងគិតលុយ'} - ${tQty} ${d.itemsCountSuffix || 'មុខ'} (${window.fMoney(window.cartFinalUsd)}) ▼</span>`; 
        } else { 
            body.classList.add('collapsed'); 
            body.style.display = 'none';
            btn.innerHTML = `<span id="mobileCartTotalInfo">▲ ${d.cartToggleTxt || 'បើកផ្ទាំងគិតលុយ (Checkout)'} - ${tQty} ${d.itemsCountSuffix || 'មុខ'} (${window.fMoney(window.cartFinalUsd)}) ▲</span>`; 
        }
    }
};

window.openCheckoutModal = function() { 
    if(!window.cart || window.cart.length === 0) return notifyPosUser('គ្មានទំនិញក្នុងកន្ត្រកទេ!'); 
    let displayHtml = `${window.fMoney(window.cartFinalUsd)}`; 
    if(window.cartFinalRiel > 0) displayHtml += ` <br><span style="font-size: 18px; color: var(--text-muted);">${Math.round(window.cartFinalRiel).toLocaleString()} ៛</span>`; 
    
    document.getElementById('checkoutTotalDisplay').innerHTML = displayHtml; 

    const qrContainer = document.getElementById('checkoutQrContainer');
    const qrImage = document.getElementById('checkoutQrImage');
    const sysBakongId = (window.sysSettings && window.sysSettings.bakongId) ? String(window.sysSettings.bakongId).trim() : '';
    const sysBakongName = (window.sysSettings && window.sysSettings.bakongName) ? window.sysSettings.bakongName : (window.shopName || 'SKM SHOP');
    if (sysBakongId && navigator.onLine && window.cartFinalUsd > 0 && qrContainer && qrImage) {
        qrImage.src = window.getBakongQrImageUrl(sysBakongId, sysBakongName, window.cartFinalUsd, 'USD');
        qrImage.title = `Dynamic Bakong KHQR: $${window.cartFinalUsd.toFixed(2)}`;
        qrContainer.style.display = 'block';
    } else if (window.shopQR && qrContainer && qrImage) {
        qrImage.src = window.shopQR;
        qrContainer.style.display = 'block';
    } else if (qrContainer) {
        qrContainer.style.display = 'none';
    }
    
    document.getElementById('checkoutReceivedUsd').value = ''; 
    document.getElementById('checkoutReceivedRiel').value = ''; 
    document.getElementById('checkoutChangeDisplay').innerText = '$0.00 | 0 ៛'; 
    document.getElementById('checkoutModal').style.display = 'flex'; 
    
    if (window.innerWidth <= 768) { document.getElementById('mobileCartContainer').classList.remove('open'); }
    if (window.cartFinalUsd > 0) setTimeout(() => document.getElementById('checkoutReceivedUsd').focus(), 100); 
    else setTimeout(() => document.getElementById('checkoutReceivedRiel').focus(), 100); 
};

window.calculateChange = function() { 
    let recvUsd = parseFloat(document.getElementById('checkoutReceivedUsd').value) || 0; 
    let recvRiel = parseFloat(document.getElementById('checkoutReceivedRiel').value) || 0; 
    let totalKhr = Math.round(window.cartFinalRiel); 
    let recvKhr = (recvUsd * window.cartRate) + recvRiel; 
    let changeKhr = recvKhr - totalKhr; 
    if (changeKhr < 0) changeKhr = 0; 
    let changeUsd = changeKhr / window.cartRate; 
    document.getElementById('checkoutChangeDisplay').innerText = `${window.fMoney(changeUsd)} | ${Math.round(changeKhr).toLocaleString()} ៛`; 
};

window.processCheckoutPaid = function() { 
    const recvUsdText = (document.getElementById('checkoutReceivedUsd')?.value || '').trim(); 
    const recvRielText = (document.getElementById('checkoutReceivedRiel')?.value || '').trim(); 
    let recvUsd = parseFloat(recvUsdText) || 0;
    let recvRiel = parseFloat(recvRielText) || 0;

    if (!recvUsdText && !recvRielText) {
        recvUsd = window.cartFinalUsd;
        recvRiel = 0;
    }

    const totalKhr = Math.round(window.cartFinalRiel || 0); 
    const recvKhr = Math.round((recvUsd * (window.cartRate || 4000)) + recvRiel); 

    // 🛡️ ទប់ស្កាត់ការកាត់ Paid នៅពេលប្រាក់ទទួលតិចជាងតម្លៃសរុប (អនុគ្រោះគម្លាត 100៛ សម្រាប់ការបង្គត់)
    if (totalKhr > 0 && (recvKhr + 100) < totalKhr) {
        const shortKhr = totalKhr - recvKhr;
        const shortUsd = (shortKhr / (window.cartRate || 4000)).toFixed(2);
        return notifyPosUser(
            `⚠️ ប្រាក់ទទួលមិនគ្រប់គ្រាន់ទេ! នៅខ្វះ $${shortUsd} (${shortKhr.toLocaleString()} ៛)`,
            'ប្រាក់ទទួលមិនគ្រប់',
            true
        );
    }

    let changeKhr = recvKhr - totalKhr; 
    if (changeKhr < 0) changeKhr = 0; 
    let changeUsd = changeKhr / (window.cartRate || 4000); 
    
    document.getElementById('checkoutModal').style.display = 'none'; 
    window.checkout('paid', recvUsd, recvRiel, changeUsd, changeKhr); 
};

window.openPreorderModal = function() { 
    if(!window.cart || window.cart.length === 0) return notifyPosUser('គ្មានទំនិញក្នុងកន្ត្រកទេ!'); 
    
    const custNameInput = document.getElementById('posCustomerName').value.trim();
    if(!custNameInput) return notifyPosUser('សូមបញ្ចូលឈ្មោះអតិថិជនសិន មុននឹងចុចកក់ប្រាក់!');

    let displayHtml = `${window.fMoney(window.cartFinalUsd)}`; 
    if(window.cartFinalRiel > 0) displayHtml += ` <br><span style="font-size: 18px; color: var(--text-muted);">${Math.round(window.cartFinalRiel).toLocaleString()} ៛</span>`; 
    
    document.getElementById('preorderTotalDisplay').innerHTML = displayHtml; 
    document.getElementById('preorderDepositUsd').value = ''; 
    document.getElementById('preorderDepositRiel').value = ''; 
    document.getElementById('preorderRemainingDisplay').innerText = `${window.fMoney(window.cartFinalUsd)} | ${Math.round(window.cartFinalRiel).toLocaleString()} ៛`; 
    document.getElementById('preorderModal').style.display = 'flex'; 
    
    if (window.innerWidth <= 768) { document.getElementById('mobileCartContainer').classList.remove('open'); }
    setTimeout(() => document.getElementById('preorderDepositUsd').focus(), 100);
};

window.calculatePreorderRemaining = function() { 
    let depositUsd = parseFloat(document.getElementById('preorderDepositUsd').value) || 0; 
    let depositRiel = parseFloat(document.getElementById('preorderDepositRiel').value) || 0; 
    let totalKhr = Math.round(window.cartFinalRiel); 
    let depositKhr = (depositUsd * window.cartRate) + depositRiel; 
    let remainingKhr = totalKhr - depositKhr; 
    if (remainingKhr < 0) remainingKhr = 0; 
    let remainingUsd = remainingKhr / window.cartRate; 
    document.getElementById('preorderRemainingDisplay').innerText = `${window.fMoney(remainingUsd)} | ${Math.round(remainingKhr).toLocaleString()} ៛`; 
};

window.processPreorder = function() {
    let depositUsd = parseFloat(document.getElementById('preorderDepositUsd').value) || 0; 
    let depositRiel = parseFloat(document.getElementById('preorderDepositRiel').value) || 0;
    document.getElementById('preorderModal').style.display = 'none'; 
    window.checkout('preorder', depositUsd, depositRiel, 0, 0); 
};

window.getActiveReceiptConfig = function() {
    const defaults = {
        '80mm': { mode: '80mm', paperMm: 80, bodyMm: 76, padMm: 4, downloadWidthPx: 380, downloadScale: 2, fontPx: 12, titlePx: 16, logoPx: 100, qrPx: 170 },
        '58mm': { mode: '58mm', paperMm: 57, bodyMm: 54, padMm: 2, downloadWidthPx: 260, downloadScale: 2, fontPx: 10, titlePx: 13, logoPx: 65, qrPx: 125 },
        'A4':   { mode: 'A4', paperMm: 210, bodyMm: 190, padMm: 10, downloadWidthPx: 780, downloadScale: 2, fontPx: 16, titlePx: 26, logoPx: 88, qrPx: 108 }
    };
    const sys = window.sysSettings || {};
    const sizeKey = sys.receiptSize || '80mm';
    if (sys.customReceiptConfig && typeof sys.customReceiptConfig === 'object') {
        if (sizeKey === 'custom' || sys.customReceiptConfig.mode === sizeKey) {
            const merged = Object.assign({}, defaults[sizeKey] || defaults['80mm'], sys.customReceiptConfig);
            // Auto-upgrade legacy small A4 default (14px/20px) to crisp readable Formal A4 (16px/26px)
            if (sizeKey === 'A4' && Number(merged.fontPx) === 14 && Number(merged.titlePx) === 20 && Number(merged.downloadWidthPx) === 720) {
                return Object.assign({}, merged, defaults['A4']);
            }
            return merged;
        }
    }
    if (sizeKey.startsWith('preset_') && Array.isArray(sys.customPrinterPresets)) {
        const found = sys.customPrinterPresets.find(p => p && p.id === sizeKey);
        if (found) return Object.assign({}, defaults['80mm'], found);
    }
    return defaults[sizeKey] || defaults['80mm'];
};

window.executePrint = async function(htmlContent, customTitle = 'Print Receipt', opts = {}) {
    // 🔵 Direct Web Bluetooth ESC/POS Reprint (when connected & enabled)
    if (window.SKMWebBtPrinter && window.SKMWebBtPrinter.isEnabled() && window.SKMWebBtPrinter.isConnected() && !window.__skmBypassWebBtOnce) {
        window.SKMWebBtPrinter.printHtml(htmlContent, { title: customTitle, isPaid: false });
        return;
    }
    window.__skmBypassWebBtOnce = false;

    const cfg = window.getActiveReceiptConfig();
    const isLarge = cfg.paperMm >= 150 || cfg.mode === 'A4';

    // 🖼️ Print-Exact-Like-PNG Mode (Thermal 58mm/80mm ONLY — A4 uses crisp Vector HTML so multi-page rows NEVER slice in half!)
    if (!isLarge && !opts.skipPngRaster && typeof window._skmCaptureNodeOrHtmlToPng === 'function' && typeof window._skmPrintPngDataUrls === 'function') {
        try {
            const segments = String(htmlContent || '').split('<div class="skm-page-break"></div>').map(s => s.trim()).filter(Boolean);
            if (segments.length > 0) {
                const pngUrls = [];
                for (const seg of segments) {
                    const png = await window._skmCaptureNodeOrHtmlToPng(seg);
                    if (png && png.dataUrl) pngUrls.push(png.dataUrl);
                }
                if (pngUrls.length > 0) {
                    window._skmPrintPngDataUrls(pngUrls, customTitle);
                    return;
                }
            }
        } catch (pngErr) {
            console.warn('[SKM Print-As-PNG fallback -> HTML]', pngErr);
        }
    }

    const pageMarginMm = isLarge ? Math.max(8, Math.min(15, parseFloat(cfg.padMm) || 10)) : 0;
    // @page margin: 0 !important hides Chrome/Edge/Safari printed URL & page header/footer automatically!
    const pageCss = isLarge
        ? `@page { size: A4 portrait; margin: 0 !important; }`
        : `@page { size: ${cfg.paperMm}mm auto; margin: 0 !important; }`;

    // 🖨️ Popup-Free Hidden Iframe Print Engine (មិនជាប់ Popup Block របស់ Browser)
    let oldFrame = document.getElementById('skmHiddenPrintFrame');
    if (oldFrame) oldFrame.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'skmHiddenPrintFrame';
    iframe.style.cssText = 'position:fixed; right:0; bottom:0; width:0; height:0; border:0; visibility:hidden;';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(`<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title></title>`);
    if (!isLarge) doc.write('<link rel="stylesheet" href="print.css" type="text/css">');
    const containerCss = isLarge
        ? `width: 100%; max-width: 210mm; margin: 0 auto; padding: ${Math.max(8, pageMarginMm - 1)}mm ${pageMarginMm}mm;`
        : `width: 100%; max-width: ${cfg.paperMm}mm; margin: 0 auto; padding: ${cfg.padMm}mm;`;
    doc.write('<link href="https://fonts.googleapis.com/css2?family=Battambang:wght@400;700&family=Kantumruy+Pro:wght@400;500;600;700&display=swap" rel="stylesheet">');
    doc.write(`<style>
        ${pageCss}
        * { box-sizing: border-box; }
        html, body { width: 100%; margin: 0; padding: 0; background: #fff; color: #000; font-family: 'Kantumruy Pro', 'Battambang', sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        #receipt-container { ${containerCss} font-size: ${cfg.fontPx}px; line-height: 1.45; }
        table { width: 100%; border-collapse: collapse; }
        thead { display: table-header-group; }
        tfoot { display: table-footer-group; }
        tr, .skm-a4-no-break { break-inside: avoid !important; page-break-inside: avoid !important; }
        .skm-ink-price { color: #111827 !important; font-variant-numeric: tabular-nums; }
        .skm-page-break { page-break-after: always; break-after: page; height: 1px; margin: 10px 0; border-top: 1px dashed #ccc; }
        ${!isLarge ? `#receipt-container h2 { font-size: ${cfg.titlePx}px !important; } #receipt-container img.receipt-logo { width: ${cfg.logoPx}px !important; height: ${cfg.logoPx}px !important; } #receipt-container img.receipt-qr { width: ${cfg.qrPx}px !important; height: ${cfg.qrPx}px !important; }` : ''}
    </style>`);
    doc.write('</head><body><div id="receipt-container">' + htmlContent + '</div></body></html>');
    doc.close();

    let printedOnce = false;
    const triggerPrint = () => {
        if (printedOnce) return;
        printedOnce = true;
        try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
        } catch(e) {
            window.print();
        }
    };
    const imgs = Array.from(doc.querySelectorAll('img'));
    const imgWait = imgs.map(im => new Promise(res => {
        if (im.complete) return res();
        im.onload = res;
        im.onerror = res;
    }));
    const fontWait = (doc.fonts && doc.fonts.ready) ? doc.fonts.ready.catch(() => {}) : Promise.resolve();
    Promise.all([...imgWait, fontWait]).then(() => setTimeout(triggerPrint, 120));
    setTimeout(triggerPrint, 1150);
};

// 🖨️ Multi-Printer Feature: បាញ់បញ្ជាទៅម៉ាស៊ីនព្រីនផ្ទះបាយ / បារ / ផ្នែករៀបចំ
window.buildKitchenTicketsHTML = function(order, printerJobs) {
    const sys = window.sysSettings || {};
    const deptPrinters = sys.deptPrinters || [];
    let allTickets = '';
    for (const [printerId, items] of Object.entries(printerJobs)) {
        if (printerId === 'cashier' || printerId === 'none') continue;
        const printerInfo = deptPrinters.find(p => p.id === printerId);
        if (!printerInfo) continue;
        allTickets += `<div class="skm-page-break"></div><div style="text-align:center; font-family:'Kantumruy Pro', sans-serif;">`;
        allTickets += `<h2 style="border: 2px solid #000; padding: 4px; display:inline-block; margin-bottom:5px;">${printerInfo.name}</h2>`;
        allTickets += `<h3>តុ/ភ្ញៀវ: ${window.escapeHTML(order.customerName)}</h3>`;
        allTickets += `<p style="font-size:12px;">លេខបញ្ជា: ${order.id} | ${order.date}</p>`;
        if(order.note) allTickets += `<p style="font-size:12px; font-style:italic;">ចំណាំ: ${window.escapeHTML(order.note)}</p>`;
        allTickets += `<hr style="border-top:1px dashed #000;"><table style="width:100%; text-align:left; font-size:14px; font-weight:bold; margin-top: 10px;">`;
        items.forEach(item => {
            const tkTag = item.isTakeaway ? ' <span style="border:1.5px solid #000;padding:0 4px;font-size:11px;">🛍️ ខ្ចប់</span>' : '';
            const kNote = item.kitchenNote ? `<div style="font-size:12px;font-weight:800;margin-top:2px;">📝 ${window.escapeHTML(item.kitchenNote)}</div>` : '';
            allTickets += `<tr><td style="padding:6px 0; border-bottom: 1px solid #ccc;"><span style="font-size: 16px;">[ ${item.cartQty} ]</span> x ${window.escapeHTML(item.name)}${tkTag}${kNote}</td></tr>`;
        });
        allTickets += `</table><hr style="border-top:1px dashed #000; margin-top:10px;"><p style="font-size: 10px;">បោះពុម្ពម៉ោង: ${new Date().toLocaleTimeString('km-KH')}</p></div>`;
    }
    return allTickets;
};

window.routeOrderToPrinters = function(order, printerJobs) {
    const sys = window.sysSettings || {};
    const deptPrinters = sys.deptPrinters || [];

    for (const [printerId, items] of Object.entries(printerJobs)) {
        if (printerId === 'cashier' || printerId === 'none') continue; 

        const printerInfo = deptPrinters.find(p => p.id === printerId);
        if (!printerInfo) continue;

        let ticketHTML = `<div style="text-align:center; font-family:'Kantumruy Pro', sans-serif;">`;
        ticketHTML += `<h2 style="border: 2px solid #000; padding: 4px; display:inline-block; margin-bottom:5px;">${printerInfo.name}</h2>`;
        ticketHTML += `<h3>តុ: ${window.escapeHTML(order.customerName)}</h3>`;
        ticketHTML += `<p style="font-size:12px;">លេខបញ្ជា: ${order.id} | ${order.date}</p>`;
        if(order.note) ticketHTML += `<p style="font-size:12px; font-style:italic;">ចំណាំ: ${window.escapeHTML(order.note)}</p>`;
        ticketHTML += `<hr style="border-top:1px dashed #000;"><table style="width:100%; text-align:left; font-size:14px; font-weight:bold; margin-top: 10px;">`;
        
        items.forEach(item => {
            ticketHTML += `<tr><td style="padding:6px 0; border-bottom: 1px solid #ccc;"><span style="font-size: 16px;">[ ${item.cartQty} ]</span> x ${window.escapeHTML(item.name)}</td></tr>`;
        });
        
        ticketHTML += `</table><hr style="border-top:1px dashed #000; margin-top:10px;"><p style="font-size: 10px;">បោះពុម្ពម៉ោង: ${new Date().toLocaleTimeString('km-KH')}</p></div>`;

        window.executePrint(ticketHTML, `Ticket - ${printerInfo.name}`);
    }
};

window.checkout = function(status, rUsd = 0, rRiel = 0, cUsd = 0, cRiel = 0) {
    if(!window.cart || window.cart.length === 0) return notifyPosUser('គ្មានទំនិញក្នុងកន្ត្រកទេ!');
    
    const custNameInput = (document.getElementById('posCustomerName')?.value || '').trim(); 
    const custPhoneInput = (document.getElementById('posCustomerPhone')?.value || '').trim();
    const tableSelectEl = document.getElementById('posTableSelect');
    const selectedTable = (tableSelectEl && tableSelectEl.value) ? tableSelectEl.value.trim() : '';

    if((status === 'unpaid' || status === 'preorder') && !custNameInput) return notifyPosUser('សូមបញ្ចូលឈ្មោះអតិថិជនសិន!');
    
    let discountValue = parseFloat(document.getElementById('posDiscount') ? document.getElementById('posDiscount').value : 0) || 0; 
    let discountType = document.getElementById('posDiscountType') ? document.getElementById('posDiscountType').value : '%'; 
    let appliedTaxRate = (window.sysSettings && window.sysSettings.tax) ? (parseFloat(window.sysSettings.taxRate) || 0) : 0;
    
    let docType = status === 'paid' ? 'បង្កាន់ដៃទទួលប្រាក់ / Receipt' : (status === 'preorder' ? 'បង្កាន់ដៃកក់ប្រាក់ / Pre-order Receipt' : 'វិក្កយបត្រ / Invoice'); 
    let currentSellerName = window.activeUser ? String(window.activeUser.fullName || window.activeUser.username || 'System').trim() : 'System'; 
    let newInvId = window.generateInvoiceId(); 
    let timestampNow = Date.now(); 

    let receiptHTML = `<div style="text-align:center; margin-bottom: 8px;">`; 
    const rCfg = window.getActiveReceiptConfig();
    if(window.shopLogo) {
        let shape = window.sysSettings?.logoShape || 'circle';
        let scale = window.sysSettings?.logoScale || 1;
        let radius = shape === 'circle' ? '50%' : '8px';
        let fit = shape === 'circle' ? 'cover' : 'contain';
        receiptHTML += `<img class="receipt-logo" src="${window.shopLogo}" style="width: ${rCfg.logoPx}px; height: ${rCfg.logoPx}px; object-fit: ${fit}; border-radius: ${radius}; margin-bottom: 5px; transform: scale(${scale});">`; 
    }
    receiptHTML += `<h2 style="margin:0; font-size:16px;">${window.escapeHTML(window.shopName)}</h2>`; 
    if(window.shopPhone) receiptHTML += `<p style="margin:2px 0; font-size:12px;">Tel: ${window.escapeHTML(window.shopPhone)}</p>`; 
    if(window.shopAddress) receiptHTML += `<p style="margin:2px 0; font-size:12px;">${window.escapeHTML(window.shopAddress)}</p>`; 
    receiptHTML += `<div class="print-dashed-line"></div><p style="margin:4px 0; font-size:14px; font-weight:bold;">${docType}</p><p style="margin:2px 0; font-size:11px; text-align:left;">កាលបរិច្ឆេទ: ${window.fDate()}</p><p style="margin:2px 0; font-size:11px; text-align:left;">លេខវិក្កយបត្រ: ${window.escapeHTML(newInvId)}</p><p style="margin:2px 0; font-size:11px; text-align:left;">អ្នកលក់: ${window.escapeHTML(currentSellerName)}</p>`;
    if(custNameInput) receiptHTML += `<p style="margin:2px 0; font-size:11px; text-align:left;">អតិថិជន: <b>${window.escapeHTML(custNameInput)}</b> ${custPhoneInput?`(${window.escapeHTML(custPhoneInput)})`:''}</p>`;
    if(selectedTable && selectedTable !== custNameInput) receiptHTML += `<p style="margin:2px 0; font-size:11px; text-align:left; font-weight:bold;">តុ: ${window.escapeHTML(selectedTable)}</p>`;
    receiptHTML += `<div class="print-dashed-line"></div></div><table style="width:100%; text-align:left; font-size: 12px; table-layout: fixed;"><thead><tr><th style="width: 50%; border-bottom: 1px solid #000; padding-bottom: 4px;">ទំនិញ</th><th style="width: 20%; text-align:center; border-bottom: 1px solid #000; padding-bottom: 4px;">ចំនួន</th><th style="width: 30%; text-align:right; border-bottom: 1px solid #000; padding-bottom: 4px;">សរុប</th></tr></thead><tbody>`;

    const normalizedCartItems = [];
    const printerRouting = (window.sysSettings && window.sysSettings.categoryRouting) ? window.sysSettings.categoryRouting : {};
    let printerJobs = {}; 

    const stockDeductionsList = [];
    window.cart.forEach((c, index) => {
        if(!c) return; 
        const chkProdId = (c.isSpicyBowl && c.baseProdId) ? c.baseProdId : c.id;
        const idx = c.isCombo ? -1 : (window.inventory || []).findIndex(p => p && String(p.id) === String(chkProdId));
        const pr = window.getCartItemUnitPricing(c);
        let effectiveUsd = pr.finalUnitUsd;

        // ⚡ Low-Storage: កាត់ image ចេញពី order_data ដើម្បីកុំឱ្យពេញ localStorage & ស៊ី Supabase Egress
        const { image: _stripImg, ...cleanCartItem } = c;
        normalizedCartItems.push({
            ...cleanCartItem,
            price: effectiveUsd,
            cartQty: c.cartQty,
            qty: c.cartQty
        });

        let cat = c.category || 'Unknown';
        let routeId = printerRouting[cat] || 'none';
        if (routeId !== 'none' && window.sysSettings.toggleMultiPrinter) {
            if (!printerJobs[routeId]) printerJobs[routeId] = [];
            printerJobs[routeId].push(c);
        }

        if (c.isDosePack && Array.isArray(c.doseItems)) {
            if (status !== 'preorder') {
                c.doseItems.forEach(comp => {
                    const cIdx = (window.inventory || []).findIndex(p => p && String(p.id) === String(comp.id));
                    const dQty = (parseInt(comp.qty) || 1) * (parseInt(c.cartQty) || 1);
                    if (cIdx !== -1) {
                        window.inventory[cIdx].qty = Math.max(0, (parseFloat(window.inventory[cIdx].qty) || 0) - dQty);
                        stockDeductionsList.push({ id: window.inventory[cIdx].id, qty: dQty });
                    }
                });
            }
            if (typeof window.logAction === 'function') window.logAction('sale', c.name, c.cartQty, 'លក់កញ្ចប់ថ្នាំផ្សំ (កាត់គ្រឿងផ្សំអូតូ)', window.activeUser);
        } else if (c.isFoc && c.focBaseId) {
            const fIdx = (window.inventory || []).findIndex(p => p && String(p.id) === String(c.focBaseId));
            if (status !== 'preorder' && fIdx !== -1) {
                window.inventory[fIdx].qty = Math.max(0, (parseFloat(window.inventory[fIdx].qty) || 0) - c.cartQty);
                stockDeductionsList.push({ id: window.inventory[fIdx].id, qty: parseInt(c.cartQty) || 1 });
            }
            if (typeof window.logAction === 'function') window.logAction('sale', c.name, c.cartQty, 'ថែមហ្វ្រីបោះដុំ FOC ($0)', window.activeUser);
        } else if (c.isCombo && Array.isArray(c.comboItems)) {
            if (status !== 'preorder') {
                c.comboItems.forEach(comp => {
                    const cIdx = (window.inventory || []).findIndex(p => p && String(p.id) === String(comp.id));
                    const dQty = (parseInt(comp.qty) || 1) * (parseInt(c.cartQty) || 1);
                    if (cIdx !== -1) {
                        const isUnlComp = typeof window.isRestaurantUnlimitedItem === 'function' && window.isRestaurantUnlimitedItem(window.inventory[cIdx]);
                        if (!isUnlComp) {
                            window.inventory[cIdx].qty = Math.max(0, (parseFloat(window.inventory[cIdx].qty) || 0) - dQty);
                            stockDeductionsList.push({ id: window.inventory[cIdx].id, qty: dQty });
                        }
                    }
                });
            }
            if (typeof window.logAction === 'function') window.logAction('sale', c.name, c.cartQty, 'លក់ឈុត Combo (កាត់ស្តុកគ្រឿងផ្សំអូតូ)', window.activeUser);
        } else if(idx !== -1) {
            const isUnlItem = typeof window.isRestaurantUnlimitedItem === 'function' && window.isRestaurantUnlimitedItem(window.inventory[idx]);
            if (status !== 'preorder' && !isUnlItem) {
                window.inventory[idx].qty = Math.max(0, (parseFloat(window.inventory[idx].qty) || 0) - c.cartQty);
                stockDeductionsList.push({ id: window.inventory[idx].id, qty: parseInt(c.cartQty) || 1 });
            }
            if (typeof window.logAction === 'function') window.logAction('sale', c.name, c.cartQty, status === 'paid' ? 'លក់ចេញ (ទូទាត់រួច)' : (status === 'preorder' ? `កក់ប្រាក់ (Pre-order ដោយ ${custNameInput})` : `លក់ចេញ (រង់ចាំទូទាត់ ដោយ ${custNameInput})`), window.activeUser);
        }

        let lineStr = '', uPriceStr = '';
        if(pr.origUsd > 0 || pr.discUsd > 0 || pr.modExtra > 0 || c.isCombo) { lineStr = window.fMoney(effectiveUsd * c.cartQty); uPriceStr = window.fMoney(effectiveUsd); } 
        else if(pr.pRiel > 0) { lineStr = (pr.pRiel * c.cartQty).toLocaleString() + '៛'; uPriceStr = pr.pRiel.toLocaleString() + '៛'; } 
        else { lineStr = window.fMoney(effectiveUsd * c.cartQty); uPriceStr = window.fMoney(effectiveUsd); } 
        
        let safeItemName = window.escapeHTML(c.name) + (c.isTakeaway && window.currentPosOrderMode !== 'takeaway' ? ' <b>[🛍️ ខ្ចប់]</b>' : '');
        let safeItemUnit = window.escapeHTML(c.unit) || '';
        const snHtml = (c.serialNo ? `<div style="font-size:10px; font-family:monospace; color:#333; margin-top:1px;">S/N: ${window.escapeHTML(c.serialNo)}</div>` : '') + (c.kitchenNote ? `<div style="font-size:10.5px; font-weight:700; color:#222; margin-top:1px;">📝 ${window.escapeHTML(c.kitchenNote)}</div>` : '');
        receiptHTML += `<tr><td colspan="3" style="padding-top: 4px; font-weight:bold; font-size: 12px;">${index + 1}. ${safeItemName}${snHtml}</td></tr><tr><td style="padding-bottom: 4px; font-size: 11px;">${uPriceStr}</td><td style="text-align:center; padding-bottom: 4px; font-size: 11px;">${c.cartQty} ${safeItemUnit}</td><td style="text-align:right; font-weight:bold; padding-bottom: 4px;">${lineStr}</td></tr>`;
    });
    receiptHTML += `</tbody></table><div class="print-dashed-line"></div>`;

    let paidUsdAmount = 0;
    if (status === 'paid') paidUsdAmount = window.cartFinalUsd;
    else if (status === 'preorder') paidUsdAmount = rUsd + (rRiel / window.cartRate);

    const finalCustomerName = custNameInput || selectedTable || 'អតិថិជនទូទៅ';
    const orderModeEnabled = !!(window.sysSettings?.proFeatures?.orderModes);
    const hasItemTakeaway = (window.cart || []).some(c => c && c.isTakeaway === true);
    const orderModeLabel = orderModeEnabled
        ? (window.currentPosOrderMode === 'takeaway'
            ? '[🛍️ ទិញខ្ចប់]'
            : (window.currentPosOrderMode === 'delivery'
                ? '[🛵 ដឹកជញ្ជូន]'
                : (hasItemTakeaway ? '[🍽️ ញ៉ាំនៅហាង + 🛍️ មានខ្ចប់]' : '[🍽️ ញ៉ាំនៅហាង]')))
        : (hasItemTakeaway ? '[🛍️ មានខ្ចប់]' : '');
    const deliveryFeeApplied = (orderModeEnabled && window.currentPosOrderMode === 'delivery') ? (parseFloat(window.currentDeliveryFeeUsd) || 0) : 0;
    const payMeta = (status === 'paid' && window.__skmPendingPaymentMeta) ? window.__skmPendingPaymentMeta : null;
    window.__skmPendingPaymentMeta = null;
    const noteParts = [];
    if (orderModeLabel) noteParts.push(orderModeLabel);
    if (selectedTable && selectedTable !== finalCustomerName) noteParts.push(`[${selectedTable}]`);
    if (deliveryFeeApplied > 0) noteParts.push(`[Delivery Fee: $${deliveryFeeApplied.toFixed(2)}]`);
    if (payMeta && payMeta.method && payMeta.method !== 'cash') noteParts.push(`[${payMeta.label}]`);
    const invoiceNote = noteParts.join(' ');

    const newInvoice = { 
        id: newInvId, 
        invoiceNo: newInvId,
        timestamp: timestampNow, 
        paidAt: status === 'paid' ? timestampNow : null,
        date: window.fDate(), 
        customer: finalCustomerName, 
        customerName: finalCustomerName,
        phone: custPhoneInput, 
        customerPhone: custPhoneInput,
        note: invoiceNote,
        paymentMethod: payMeta ? payMeta.method : (status === 'paid' ? 'cash' : status),
        paymentBreakdown: payMeta ? payMeta.breakdown : null,
        items: normalizedCartItems, 
        rate: window.cartRate, 
        totalAmount: window.cartFinalUsd, 
        total: window.cartFinalUsd,
        totalRiel: Math.round(window.cartFinalRiel), 
        discount: discountValue, 
        discountType: discountType, 
        taxRate: appliedTaxRate, 
        receivedUsd: rUsd, 
        receivedRiel: rRiel, 
        changeUsd: cUsd, 
        changeRiel: cRiel, 
        status: status, 
        seller: currentSellerName, 
        paidUsd: paidUsdAmount,
        paidAmount: paidUsdAmount
    }; 
    
    if(!window.invoices) window.invoices = [];
    window.invoices.unshift(newInvoice); 
    const _safeSet = (window.SKM && window.SKM.safeSetItem) ? window.SKM.safeSetItem : (k, v) => localStorage.setItem(k, v);
    _safeSet(window.getBranchKey('invoices_pro'), JSON.stringify(window.invoices));
    if (window.inventory) _safeSet(window.getBranchKey('inv_pro'), JSON.stringify(window.inventory));
    
    if(custNameInput && custNameInput !== selectedTable && typeof window.setAutoRegisterCustomer === 'function') {
        window.setAutoRegisterCustomer(custNameInput, custPhoneInput);
    }

    receiptHTML += `<table style="width:100%; font-size: 12px; margin-top: 5px;">`;
    if (discountValue > 0) receiptHTML += `<tr><td>បញ្ចុះតម្លៃ:</td><td style="text-align:right;">${discountType === '%' ? `${discountValue}%` : window.fMoney(discountValue)}</td></tr>`;
    if (appliedTaxRate > 0) receiptHTML += `<tr><td>VAT (${appliedTaxRate}%):</td><td style="text-align:right;">បូកបញ្ចូល</td></tr>`;
    if (deliveryFeeApplied > 0) receiptHTML += `<tr><td>ថ្លៃដឹកជញ្ជូន (Delivery):</td><td style="text-align:right;">+${window.fMoney(deliveryFeeApplied)}</td></tr>`;
    receiptHTML += `<tr><td style="font-weight:bold; font-size:14px; padding-top:4px;">សរុបប្រាក់:</td><td style="text-align:right; font-weight:bold; font-size:14px; padding-top:4px;">${window.fMoney(window.cartFinalUsd)}</td></tr>`;
    if(window.cartFinalRiel > 0) receiptHTML += `<tr><td></td><td style="text-align:right; font-weight:bold; font-size:14px;">${Math.round(window.cartFinalRiel).toLocaleString()} ៛</td></tr>`;
    
    if (payMeta && payMeta.label && payMeta.method !== 'cash') {
        receiptHTML += `<tr><td style="padding-top:4px; font-size:11.5px;">វិធីទូទាត់:</td><td style="text-align:right; padding-top:4px; font-size:11.5px; font-weight:bold;">${window.escapeHTML(payMeta.label)}</td></tr>`;
    }
    if(status === 'paid' && (rUsd > 0 || rRiel > 0)) { 
        let rStr = []; if(rUsd > 0) rStr.push(window.fMoney(rUsd)); if(rRiel > 0) rStr.push(rRiel.toLocaleString() + '៛'); 
        receiptHTML += `<tr><td style="padding-top:6px; font-size:12px;">ប្រាក់ទទួល:</td><td style="text-align:right; padding-top:6px; font-size:12px;">${rStr.join(' | ')}</td></tr>`; 
        let cStr = []; if(cUsd > 0 || cRiel > 0) { cStr.push(window.fMoney(cUsd)); cStr.push(Math.round(cRiel).toLocaleString() + ' ៛'); } else cStr.push('$0.00'); 
        receiptHTML += `<tr><td style="font-size:12px;">ប្រាក់អាប់:</td><td style="text-align:right; font-size:12px;">${cStr.join(' | ')}</td></tr>`; 
    } else if (status === 'preorder') {
        let rStr = []; if(rUsd > 0) rStr.push(window.fMoney(rUsd)); if(rRiel > 0) rStr.push(rRiel.toLocaleString() + '៛');
        if (rStr.length > 0) {
            receiptHTML += `<tr><td style="padding-top:4px; font-size:11px;">ប្រាក់កក់មុន:</td><td style="text-align:right; font-size:11px;">${rStr.join(' | ')}</td></tr>`;
            let remainingUsd = window.cartFinalUsd - (rUsd + (rRiel/window.cartRate));
            if (remainingUsd < 0) remainingUsd = 0;
            receiptHTML += `<tr><td style="font-size:11px; font-weight:bold;">ប្រាក់នៅខ្វះ:</td><td style="text-align:right; font-size:11px; font-weight:bold;">${window.fMoney(remainingUsd)}</td></tr>`;
        }
    }
    receiptHTML += `</table>`;

    let footerText = (window.sysSettings && window.sysSettings.receiptFooter) ? window.escapeHTML(window.sysSettings.receiptFooter).replace(/\n/g, '<br>') : 'សូមអរគុណ! សូមអញ្ជើញមកម្តងទៀត។';
    
    const rcptBakongId = (window.sysSettings && window.sysSettings.bakongId) ? String(window.sysSettings.bakongId).trim() : '';
    const rcptBakongName = (window.sysSettings && window.sysSettings.bakongName) ? window.sysSettings.bakongName : (window.shopName || 'SKM SHOP');
    const rcptQrUrl = (rcptBakongId && navigator.onLine && window.cartFinalUsd > 0 && typeof window.getBakongQrImageUrl === 'function')
        ? window.getBakongQrImageUrl(rcptBakongId, rcptBakongName, window.cartFinalUsd, 'USD')
        : window.shopQR;
    if (rcptQrUrl) receiptHTML += `<div style="text-align:center; margin-top: 10px; border-top: 1px dashed #000; padding-top: 10px;"><p style="font-size:12px; margin-bottom:5px; font-weight:bold;">${rcptBakongId && navigator.onLine && window.cartFinalUsd > 0 ? 'ស្កេន Bakong KHQR (លោតលុយអូតូ)' : 'ស្កេនទូទាត់ប្រាក់ (Scan to Pay)'}</p><img class="receipt-qr" src="${rcptQrUrl}" style="width: ${rCfg.qrPx}px; height: ${rCfg.qrPx}px; object-fit: contain;"></div>`;
    receiptHTML += `<p style="text-align:center; font-size:10px; margin-top: 10px;">(Rate: 1$ = ${window.cartRate}៛)</p><p style="text-align:center; font-size:12px; margin-top: 5px; font-weight:bold;">${footerText}</p>`; 
    
    if (typeof window.broadcastToCustomerDisplay === 'function') {
        window.broadcastToCustomerDisplay('checkout_done', {
            items: [],
            totalUsd: window.cartFinalUsd || 0,
            totalRiel: window.cartFinalRiel || 0,
            rate: window.cartRate || 4000,
            changeUsd: cUsd || 0,
            changeRiel: cRiel || 0
        });
    }
    // Clear Input
    window.cart = []; 
    const cNameInputEl = document.getElementById('posCustomerName'); 
    if(cNameInputEl) { cNameInputEl.value = ''; cNameInputEl.style.borderLeft = '1px solid var(--border)'; }
    const cPhoneInputEl = document.getElementById('posCustomerPhone'); if(cPhoneInputEl) cPhoneInputEl.value = ''; 
    if(tableSelectEl) tableSelectEl.value = '';
    const posDiscEl = document.getElementById('posDiscount'); if (posDiscEl) posDiscEl.value = ''; 
    const mobileContainer = document.getElementById('mobileCartContainer'); if(mobileContainer) mobileContainer.classList.remove('open'); 
    
    const dateFromInput = document.getElementById('invoiceDateFrom');
    const dateToInput = document.getElementById('invoiceDateTo');
    if (dateFromInput) dateFromInput.value = '';
    if (dateToInput) dateToInput.value = '';

    window.renderCart(); 
    window.syncPosCartBadgesOnly(); 
    if(typeof window.renderUnpaid === 'function') window.renderUnpaid();
    if(typeof window.renderCustomers === 'function') window.renderCustomers();
    if(typeof window.renderDashboard === 'function') window.renderDashboard();
    if(typeof window.refreshFloorPlanStatus === 'function') window.refreshFloorPlanStatus();
    
    let combinedPrintHTML = (typeof window._skmBuildPngStyledReceiptHTML === 'function')
        ? window._skmBuildPngStyledReceiptHTML(newInvoice)
        : receiptHTML;
    if (window.sysSettings && window.sysSettings.toggleMultiPrinter && Object.keys(printerJobs).length > 0) {
        window.__skmLastPosMultiPrintTs = Date.now();
        const extraTickets = window.buildKitchenTicketsHTML ? window.buildKitchenTicketsHTML(newInvoice, printerJobs) : '';
        if (extraTickets) combinedPrintHTML += extraTickets;
    }
    if (typeof window.dispatchSilentOrBrowserPrint === 'function') {
        window.dispatchSilentOrBrowserPrint(newInvoice, printerJobs, combinedPrintHTML, `Receipt - ${newInvId}`);
    } else {
        window.executePrint(combinedPrintHTML, `Receipt - ${newInvId}`);
    }

    const bIdForOrder = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
    const orderCloudPayload = {
        id: newInvId,
        branch_id: bIdForOrder,
        customer_name: newInvoice.customerName,
        customer_phone: newInvoice.customerPhone,
        total_amount: newInvoice.totalAmount,
        paid_amount: newInvoice.paidUsd || 0,
        status: newInvoice.status,
        seller: newInvoice.seller,
        order_data: newInvoice.items,
        note: newInvoice.note,
        timestamp: newInvoice.timestamp
    };

    // Enqueue immediately BEFORE async network call -> 0 lost invoices even if Wi-Fi drops or tab closes!
    if (window.SKM && typeof window.SKM.enqueuePendingOrder === 'function') {
        window.SKM.enqueuePendingOrder({
            order: orderCloudPayload,
            stockDeductions: stockDeductionsList,
            skipStock: status === 'preorder',
            queuedAt: Date.now()
        });
    }

    setTimeout(async () => {
        if (window.SKM && typeof window.SKM.flushPendingOrderQueue === 'function' && navigator.onLine) {
            const res = await window.SKM.flushPendingOrderQueue();
            if (res.remaining > 0 && typeof window.showToast === 'function') {
                window.showToast(`⏳ រក្សាទុកក្នុង Offline Queue (${res.remaining} វិក្កយបត្រ) — នឹង Sync អូតូពេលមានសេវា!`, true);
            }
        } else if (typeof window.touchCloudSync === 'function') {
            window.touchCloudSync();
        }
    }, 80);
};

// 🔫 HARDWARE BARCODE SCANNER GUN ENGINE (USB / Wireless 2.4G / Bluetooth HID)
// Works anywhere on POS tab (no need to click search box!) + Auto-fixes Khmer Keyboard layout!
window.normalizeScannedBarcode = function(raw) {
    const khDigits = { '០':'0', '១':'1', '២':'2', '៣':'3', '៤':'4', '៥':'5', '៦':'6', '៧':'7', '៨':'8', '៩':'9' };
    // Common Khmer NiDA unshifted letters/symbols if scanner typed directly into an input while OS was on KH
    const khNiDA = {
        'ឥ':'-', 'ឆ':'q', 'ឹ':'w', 'េ':'e', 'រ':'r', 'ត':'t', 'យ':'y', 'ុ':'u', 'ិ':'i', 'ោ':'o', 'ផ':'p',
        'ា':'a', 'ស':'s', 'ដ':'d', 'ថ':'f', 'ង':'g', 'ហ':'h', '្':'j', 'ក':'k', 'ល':'l', 'ើ':';',
        'ឋ':'z', 'ខ':'x', 'ច':'c', 'វ':'v', 'ប':'b', 'ន':'n', 'ម':'m', '។':'.', '៊':'/',
        'ឈ':'Q', 'ឺ':'W', 'ែ':'E', 'ឬ':'R', 'ទ':'T', 'ួ':'Y', 'ូ':'U', 'ី':'I', 'ៅ':'O', 'ភ':'P',
        'ាំ':'A', 'ៃ':'S', 'ឌ':'D', 'ធ':'F', 'អ':'G', 'ះ':'H', 'ញ':'J', 'គ':'K', 'ឡ':'L', '៖':':',
        'ឍ':'Z', 'ឃ':'X', 'ជ':'C', 'ព':'V', 'ភ':'B', 'ណ':'N', 'ំ':'M'
    };
    let s = String(raw || '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
    if (!s) return '';
    // Only remap Khmer digits (and Khmer NiDA chars if string has Khmer digits/letters mixed as a barcode)
    s = s.replace(/[០-៩]/g, ch => khDigits[ch] || ch);
    // If the entire string looks like a Khmer-mangled ASCII barcode (contains Khmer digits or ASCII + Khmer NiDA)
    if (/^[0-9a-zA-Z\-\_\.\:\/\(\)\+\=\sឥឆឹេរតយុិោផាសដថងហ្កលើឋខចវបនម។៊ឈឺែឬទួូីៅភៃឌធអះញគឡ៖ឍឃជពណំ]+$/.test(s) && /[០-៩ឥឆឹេរតយុិោផាសដថងហ្កលើឋខចវបនម។៊ឈឺែឬទួូីៅភៃឌធអះញគឡ៖ឍឃជពណំ]/.test(String(raw || ''))) {
        // Keep genuine Khmer product names untouched unless they have no spaces and look like a scanned code
        const hasKhmerWords = /[\u1780-\u17FF]{3,}/.test(s) && !/^[0-9]/.test(s);
        if (!hasKhmerWords) {
            s = s.split('').map(ch => khNiDA[ch] || ch).join('');
        }
    }
    return s.trim();
};

window.processScannedBarcode = function(rawCode, fromSearchInput = false) {
    const cleaned = window.normalizeScannedBarcode(rawCode);
    if (!cleaned) return false;
    const code = cleaned.toLowerCase();

    // Extract GTIN fallback for 2D GS1 / QR pharmacy boxes (e.g. (01)08964001970163... or GTIN NO: 8906007260022)
    let gtinFallback = '';
    const gtinM = cleaned.match(/(?:gtin|ean|upc|barcode)[^0-9]*([0-9]{8,18})/i) || cleaned.match(/^\(?01\)?(\d{14})/);
    if (gtinM && gtinM[1]) gtinFallback = gtinM[1].toLowerCase();
    const gtinNoZero = gtinFallback.startsWith('0') && gtinFallback.length === 14 ? gtinFallback.slice(1) : '';

    const matchItem = (p) => {
        if (!p) return false;
        const cid = String(p.customId || '').trim().toLowerCase();
        const pid = String(p.id || '').trim().toLowerCase();
        const pnm = String(p.name || '').trim().toLowerCase();
        const pbr = String(p.barcode || '').trim().toLowerCase();
        if (cid === code || pid === code || pnm === code || (pbr && pbr === code)) return true;
        if (gtinFallback && (cid === gtinFallback || pbr === gtinFallback)) return true;
        if (gtinNoZero && (cid === gtinNoZero || pbr === gtinNoZero)) return true;
        return false;
    };

    const matches = (window.inventory || []).filter(matchItem);
    const searchInput = document.getElementById('posSearch');

    if (matches.length === 1) {
        const hadFilterText = Boolean(searchInput && searchInput.value.trim());
        window.addToCart(matches[0].id);
        if (searchInput) searchInput.value = '';
        if (hadFilterText) window.renderPOSProducts();
        else window.syncPosCartBadgesOnly();
        if (typeof window.showToast === 'function') {
            window.showToast(`🔫 ស្កេនចូលកន្ត្រក៖ ${window.escapeHTML(matches[0].name)}`);
        }
        return true;
    } else if (matches.length > 1) {
        if (searchInput) searchInput.value = gtinNoZero || gtinFallback || cleaned;
        window.renderPOSProducts();
        notifyPosUser(`⚠️ បាកូដនេះមាន ${matches.length} មុខដូចគ្នា — សូមចុចរើសមុខថ្នាំត្រឹមត្រូវខាងក្រោម!`, 'មានទំនិញច្រើនមុខ', true);
        return true;
    } else {
        if (fromSearchInput && searchInput) searchInput.select();
        notifyPosUser(`❌ រកមិនឃើញទំនិញដែលមានបាកូដ "${window.escapeHTML(cleaned)}" ទេ!`, 'មិនមានទំនិញ', true);
        return false;
    }
};

window.handleBarcodeScan = function(e) {
    if (e.key === 'Enter') {
        e.preventDefault();
        const input = document.getElementById('posSearch');
        if (!input) return;
        const raw = input.value.trim();
        if (!raw) return;
        window.processScannedBarcode(raw, true);
    }
};

// 🔫 Global Background USB/Bluetooth Scanner Gun Listener (Works WITHOUT clicking #posSearch!)
(function initGlobalHardwareScannerGun() {
    if (window.__SKM_HW_SCANNER_INIT__) return;
    window.__SKM_HW_SCANNER_INIT__ = true;

    let buf = '';
    let lastKeyTs = 0;
    let resetTimer = null;

    // Map physical key `e.code` -> exact US-ASCII char (immune to Khmer / Thai / Chinese OS keyboard!)
    function eventToAsciiChar(e) {
        const c = e.code || '';
        const sh = e.shiftKey;
        if (/^Digit[0-9]$/.test(c)) {
            if (!sh) return c.slice(5);
            const sym = { '0':')','1':'!','2':'@','3':'#','4':'$','5':'%','6':'^','7':'&','8':'*','9':'(' };
            return sym[c.slice(5)] || '';
        }
        if (/^Numpad[0-9]$/.test(c)) return c.slice(6);
        if (/^Key[A-Z]$/.test(c)) return sh ? c.slice(3) : c.slice(3).toLowerCase();
        const map = {
            Minus: sh ? '_' : '-',
            Equal: sh ? '+' : '=',
            Period: sh ? '>' : '.',
            Slash: sh ? '?' : '/',
            Semicolon: sh ? ':' : ';',
            Space: ' ',
            NumpadSubtract: '-',
            NumpadAdd: '+',
            NumpadDecimal: '.',
            NumpadDivide: '/'
        };
        if (map[c]) return map[c];
        if (e.key && e.key.length === 1 && /^[\x20-\x7E]$/.test(e.key)) return e.key;
        return '';
    }

    function isAnyBlockingModalOpen() {
        const ids = ['checkoutModal', 'debtPaymentModal', 'preorderModal', 'ksMsgBox', 'userManageModal', 'shopNameModal', 'customerModal', 'invoiceEditModal', 'expenseModal', 'authScreen', 'licenseLockScreen'];
        return ids.some(id => {
            const el = document.getElementById(id);
            return el && window.getComputedStyle(el).display !== 'none';
        });
    }

    document.addEventListener('keydown', function(e) {
        if (e.ctrlKey || e.altKey || e.metaKey) return;

        const active = document.activeElement;
        const tag = active ? active.tagName.toUpperCase() : '';
        const activeId = active ? (active.id || '') : '';

        // If user is inside #pCustomId (Product Modal barcode box), fix Khmer digits & stop accidental form submit on Enter
        if (activeId === 'pCustomId') {
            if (e.key === 'Enter') {
                e.preventDefault();
                active.value = window.normalizeScannedBarcode(active.value);
                if (typeof window.playBeep === 'function') window.playBeep();
                if (typeof window.showToast === 'function') window.showToast(`🔫 ស្កេនកូដ៖ ${active.value}`);
            }
            return;
        }

        // Ignore if user is typing in ANY text input, textarea, or select (note: #posSearch handles its own Enter!)
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (active && active.isContentEditable)) {
            return;
        }

        // Allow scanning into Product Modal's #pCustomId even if not focused inside any input
        const prodModal = document.getElementById('productModal');
        const isProdModalOpen = prodModal && window.getComputedStyle(prodModal).display !== 'none';

        // Check if POS tab is active
        const posTab = document.getElementById('tab-pos');
        const isPosActive = posTab && posTab.classList.contains('active') && !isAnyBlockingModalOpen();

        if (!isPosActive && !isProdModalOpen) return;

        const now = Date.now();
        // Scanner guns send characters very fast (< 80ms apart); reset buffer if pause > 120ms
        if (buf && (now - lastKeyTs) > 120) {
            buf = '';
        }
        lastKeyTs = now;

        if (e.key === 'Enter' || e.key === 'Tab') {
            if (buf.length >= 3) {
                e.preventDefault();
                e.stopPropagation();
                const scanned = buf;
                buf = '';
                clearTimeout(resetTimer);
                if (isProdModalOpen) {
                    const cInp = document.getElementById('pCustomId');
                    if (cInp) {
                        cInp.value = window.normalizeScannedBarcode(scanned);
                        if (typeof window.playBeep === 'function') window.playBeep();
                        if (typeof window.showToast === 'function') window.showToast(`🔫 បញ្ចូលបាកូដ៖ ${cInp.value}`);
                    }
                } else {
                    window.processScannedBarcode(scanned, false);
                }
            } else {
                buf = '';
            }
            return;
        }

        const ch = eventToAsciiChar(e);
        if (ch) {
            buf += ch;
            clearTimeout(resetTimer);
            resetTimer = setTimeout(() => { buf = ''; }, 250);
        }
    }, true);
})();

let isPosTabScrollInitialized = false;

window.initPosTabScroll = function() {
    const slider = document.getElementById('posCategoryTabs');
    if (!slider || isPosTabScrollInitialized) return;

    let isDown = false;
    let startX;
    let scrollLeft;
    let isDragging = false;

    slider.addEventListener('mousedown', (e) => {
        isDown = true;
        isDragging = false;
        slider.style.cursor = 'grabbing';
        startX = e.pageX - slider.offsetLeft;
        scrollLeft = slider.scrollLeft;
    });

    slider.addEventListener('mouseleave', () => {
        isDown = false;
        slider.style.cursor = 'grab';
    });

    slider.addEventListener('mouseup', () => {
        isDown = false;
        slider.style.cursor = 'grab';
    });

    slider.addEventListener('mousemove', (e) => {
        if (!isDown) return;
        e.preventDefault();
        const x = e.pageX - slider.offsetLeft;
        const walk = (x - startX) * 2;
        if (Math.abs(walk) > 5) isDragging = true;
        slider.scrollLeft = scrollLeft - walk;
    });

    slider.addEventListener('click', (e) => {
        if (isDragging) {
            e.preventDefault();
            e.stopPropagation();
        }
    }, true); 

    slider.style.cursor = 'grab';
    isPosTabScrollInitialized = true;
};

// ==========================================
// ធ្វើបច្ចុប្បន្នភាពការកំណត់ស្វ័យប្រវត្តិ ពេលឆ្លាស់ Tab គ្នា (Auto-Refresh Settings)
// ==========================================
window.addEventListener('visibilitychange', function() {
    if (!document.hidden && typeof window.getBranchKey === 'function') {
        try {
            const freshSettings = localStorage.getItem(window.getBranchKey('sys_settings'));
            if (freshSettings) {
                window.sysSettings = JSON.parse(freshSettings);
                let shape = window.sysSettings.logoShape || 'circle';
                let radius = (shape === 'circle') ? '50%' : '12px';
                ['sidebarLogo', 'shopLogoPreview', 'viewInvoiceLogo'].forEach(id => {
                    let el = document.getElementById(id);
                    if (el) { el.style.borderRadius = radius; el.style.objectFit = (shape === 'circle') ? 'cover' : 'contain'; }
                });
                if (typeof window.syncAdvancedPosButtons === 'function') window.syncAdvancedPosButtons();
                if (typeof window.renderCart === 'function') window.renderCart();
            }
        } catch (e) {
            console.warn('visibilitychange sys_settings parse error:', e);
        }
    }
});

// =========================================================================
// 🖨️ SILENT PRINT BRIDGE (PC LAN IP:9100) + ANDROID RAWBT / APK BRIDGE
// =========================================================================
window.buildPlainReceiptText = function(order, titleHeader = '') {
    const line = '--------------------------------';
    const out = [];
    if (titleHeader) {
        out.push(`*** ${titleHeader} ***`);
    } else {
        out.push(String(window.shopName || 'SKM INTEGRATE'));
        if (window.shopPhone) out.push(`Tel: ${window.shopPhone}`);
        if (window.shopAddress) out.push(String(window.shopAddress));
    }
    out.push(line);
    out.push(`INV: ${order.id || ''}`);
    out.push(`Date: ${order.date || ''}`);
    out.push(`Customer: ${order.customerName || 'Walk-in'}`);
    if (order.seller) out.push(`Staff: ${order.seller}`);
    if (order.note) out.push(`Note: ${order.note}`);
    out.push(line);
    (order.items || []).forEach((it, idx) => {
        const qty = it.cartQty || it.qty || 1;
        const price = Number(it.price || 0);
        out.push(`${idx + 1}. ${it.name}${it.isTakeaway ? ' [TAKEAWAY]' : ''}`);
        if (it.kitchenNote) out.push(`   Note: ${it.kitchenNote}`);
        if (it.serialNo) out.push(`   S/N: ${it.serialNo}`);
        out.push(`   ${qty} x $${price.toFixed(2)} = $${(qty * price).toFixed(2)}`);
    });
    out.push(line);
    if (!titleHeader) {
        out.push(`TOTAL: $${Number(order.totalAmount || 0).toFixed(2)}`);
        if (order.totalRiel) out.push(`TOTAL KHR: ${Number(order.totalRiel).toLocaleString()} KHR`);
        if (order.status === 'paid' && (order.receivedUsd > 0 || order.receivedRiel > 0)) {
            out.push(`PAID: $${Number(order.receivedUsd || 0).toFixed(2)} | ${Number(order.receivedRiel || 0).toLocaleString()} KHR`);
            out.push(`CHANGE: $${Number(order.changeUsd || 0).toFixed(2)} | ${Math.round(order.changeRiel || 0).toLocaleString()} KHR`);
        }
        out.push(line);
        out.push((window.sysSettings && window.sysSettings.receiptFooter) || 'Thank you! Please come again.');
    }
    out.push('\n\n');
    return out.join('\n');
};

window.dispatchSilentOrBrowserPrint = async function(order, printerJobs, fallbackHTML, docTitle) {
    const sys = window.sysSettings || {};
    const mode = sys.silentPrintMode || 'browser';
    const rCfg = window.getActiveReceiptConfig ? window.getActiveReceiptConfig() : { paperMm: 80 };

    // 0. Native PC Desktop App (Electron SKMDesktopBridge — Parallel Fast Silent USB/Windows + LAN IP Printing)
    if (window.SKMDesktopBridge && window.SKMDesktopBridge.isDesktopApp && (mode === 'desktop_silent' || mode === 'bridge')) {
        try {
            const deptPrinters = sys.deptPrinters || [];
            const ipJobs = [];
            const usbTasks = [];
            let hasCashierUsb = false;

            // A. Cashier Print
            const cashierIp = (sys.cashierPrinterIp || '').trim();
            if (mode === 'bridge' && cashierIp) {
                ipJobs.push({
                    targetName: 'Cashier',
                    ip: cashierIp,
                    port: parseInt(sys.cashierPrinterPort) || 9100,
                    openDrawer: Boolean(sys.toggleOpenCashDrawer && order.status === 'paid'),
                    cutPaper: true,
                    text: window.buildPlainReceiptText(order, '')
                });
            } else {
                hasCashierUsb = true;
                let cashierOnlyHtml = fallbackHTML.split('<div class="skm-page-break"></div>')[0] || fallbackHTML;
                const isA4Paper = rCfg.mode === 'A4' || (parseFloat(rCfg.paperMm) || 80) >= 150;
                if (!isA4Paper && typeof window._skmCaptureNodeOrHtmlToPng === 'function') {
                    try {
                        const pngObj = await window._skmCaptureNodeOrHtmlToPng(cashierOnlyHtml);
                        if (pngObj && pngObj.dataUrl) {
                            cashierOnlyHtml = `<div style="width:100%;margin:0 auto;text-align:center;"><img src="${pngObj.dataUrl}" style="width:100%;height:auto;display:block;margin:0 auto;"></div>`;
                        }
                    } catch (_) {}
                }
                usbTasks.push(window.SKMDesktopBridge.printSilentHtml({
                    html: cashierOnlyHtml,
                    deviceName: (sys.cashierWinPrinter || '').trim(),
                    paperMm: rCfg.paperMm || 80,
                    title: docTitle || 'SKM Receipt'
                }));
            }

            // B. Multi-Printer Kitchen / Bar Routing (Fire ALL printers in parallel!)
            if (sys.toggleMultiPrinter && printerJobs && typeof printerJobs === 'object') {
                for (const [pid, items] of Object.entries(printerJobs)) {
                    if (pid === 'cashier' || pid === 'none') continue;
                    const pInfo = deptPrinters.find(p => p.id === pid);
                    if (!pInfo) continue;

                    if (pInfo.type === 'network' && pInfo.ip) {
                        ipJobs.push({
                            targetName: pInfo.name,
                            ip: String(pInfo.ip).trim(),
                            port: parseInt(pInfo.port) || 9100,
                            openDrawer: false,
                            cutPaper: true,
                            text: window.buildPlainReceiptText({ ...order, items }, pInfo.name)
                        });
                    } else {
                        const ticketHtml = window.buildKitchenTicketsHTML
                            ? window.buildKitchenTicketsHTML(order, { [pid]: items }).replace('<div class="skm-page-break"></div>', '')
                            : '';
                        if (ticketHtml) {
                            usbTasks.push(window.SKMDesktopBridge.printSilentHtml({
                                html: ticketHtml,
                                deviceName: (pInfo.winPrinter || '').trim(),
                                paperMm: rCfg.paperMm || 80,
                                title: `Ticket - ${pInfo.name}`
                            }));
                        }
                    }
                }
            }

            const allTasks = [...usbTasks];
            if (ipJobs.length > 0 && typeof window.SKMDesktopBridge.printRawIp === 'function') {
                allTasks.push(window.SKMDesktopBridge.printRawIp({ jobs: ipJobs }));
            }

            const results = await Promise.all(allTasks);
            if (hasCashierUsb && (!results[0] || !results[0].ok)) {
                console.warn('Desktop silent print failed, fallback to iframe:', results[0]?.error);
                window.executePrint(fallbackHTML, docTitle);
                return;
            }
            if (typeof window.showToast === 'function') {
                window.showToast('⚡ PC App បានបាញ់ព្រីនព្រមគ្នាជោគជ័យ!');
            }
            return;
        } catch (err) {
            console.warn('SKMDesktopBridge print error -> fallback:', err);
        }
    }

    // 1. Native Android APK WebView Bridge (if running inside custom Android APK)
    if (typeof window.SKMAndroidBridge !== 'undefined' && typeof window.SKMAndroidBridge.printHtml === 'function') {
        try {
            window.SKMAndroidBridge.printHtml(fallbackHTML, docTitle || 'Receipt');
            return;
        } catch (e) { console.warn('SKMAndroidBridge error:', e); }
    }

    // 1.5 Direct Web Bluetooth ESC/POS Printer Mode (Chrome Android 58mm / 80mm)
    if (window.SKMWebBtPrinter && window.SKMWebBtPrinter.isEnabled() && (mode === 'web_bluetooth' || window.SKMWebBtPrinter.isConnected())) {
        try {
            let btPlain = '';
            try { btPlain = window.buildPlainReceiptText ? window.buildPlainReceiptText(order, '') : ''; } catch (_) {}
            const btOk = await window.SKMWebBtPrinter.printHtml(fallbackHTML, {
                isPaid: order && order.status === 'paid',
                plainText: btPlain,
                title: docTitle || 'SKM Receipt'
            });
            if (btOk) return;
            if (mode === 'web_bluetooth') {
                // Not connected yet: open Bluetooth connect modal instead of unwanted browser dialog
                window.SKMWebBtPrinter.openModal();
                return;
            }
        } catch (btErr) {
            console.warn('Web Bluetooth print fallback:', btErr);
        }
    }

    // 2. Android App / RawBT Silent Thermal Printer Mode
    if (mode === 'rawbt') {
        try {
            let fullTxt = window.buildPlainReceiptText(order, '');
            if (sys.toggleMultiPrinter && printerJobs) {
                const deptPrinters = sys.deptPrinters || [];
                Object.entries(printerJobs).forEach(([pid, items]) => {
                    if (pid === 'cashier' || pid === 'none') return;
                    const pInfo = deptPrinters.find(p => p.id === pid);
                    if (pInfo) {
                        fullTxt += '\n================================\n';
                        fullTxt += window.buildPlainReceiptText({ ...order, items }, pInfo.name);
                    }
                });
            }
            const utf8B64 = btoa(unescape(encodeURIComponent(fullTxt)));
            window.location.href = `intent:base64,${utf8B64}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
            if (typeof window.showToast === 'function') window.showToast('🖨️ បញ្ជូនទៅម៉ាស៊ីនព្រីន Android (RawBT)!');
            return;
        } catch (err) {
            console.warn('RawBT fallback to browser print:', err);
            window.executePrint(fallbackHTML, docTitle);
            return;
        }
    }

    // 3. PC Local Print Bridge (Silent Direct LAN IP Port 9100 + Multi-Printer Kitchen/Bar Routing)
    if (mode === 'bridge') {
        const bridgeUrl = (sys.printBridgeUrl || 'http://127.0.0.1:9191').replace(/\/+$/, '');
        const jobs = [];
        const cashierIp = (sys.cashierPrinterIp || '').trim();
        const cashierPort = parseInt(sys.cashierPrinterPort) || 9100;

        if (cashierIp) {
            jobs.push({
                targetName: 'Cashier',
                ip: cashierIp,
                port: cashierPort,
                paperWidth: sys.receiptSize === '58mm' ? 58 : 80,
                openDrawer: Boolean(sys.toggleOpenCashDrawer && order.status === 'paid'),
                cutPaper: true,
                text: window.buildPlainReceiptText(order, ''),
                order
            });
        }

        if (sys.toggleMultiPrinter && printerJobs && typeof printerJobs === 'object') {
            const deptPrinters = sys.deptPrinters || [];
            Object.entries(printerJobs).forEach(([pid, items]) => {
                if (pid === 'cashier' || pid === 'none') return;
                const pInfo = deptPrinters.find(p => p.id === pid);
                if (pInfo && pInfo.type === 'network' && pInfo.ip) {
                    jobs.push({
                        targetName: pInfo.name,
                        ip: String(pInfo.ip).trim(),
                        port: parseInt(pInfo.port) || 9100,
                        paperWidth: parseInt(pInfo.paperWidth) || 80,
                        openDrawer: false,
                        cutPaper: true,
                        text: window.buildPlainReceiptText({ ...order, items }, pInfo.name),
                        order: { ...order, items }
                    });
                }
            });
        }

        if (jobs.length > 0) {
            try {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 3200);
                const resp = await fetch(`${bridgeUrl}/print-batch`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ jobs }),
                    signal: controller.signal
                });
                clearTimeout(timer);
                if (resp.ok) {
                    const json = await resp.json();
                    if (json && json.ok) {
                        if (typeof window.showToast === 'function') {
                            window.showToast(`🖨️ ព្រីនស្វ័យប្រវត្តិជោគជ័យ (${jobs.length} ម៉ាស៊ីន)!`);
                        }
                        if (!cashierIp) {
                            // Kitchen/Bar tickets were already printed via LAN Bridge — print ONLY the Cashier receipt via browser!
                            const cashierOnlyHtml = String(fallbackHTML || '').split('<div class="skm-page-break"></div>')[0] || fallbackHTML;
                            window.executePrint(cashierOnlyHtml, docTitle);
                        }
                        return;
                    }
                }
            } catch (err) {
                console.warn('SKM Print Bridge unreachable -> falling back to browser iframe print:', err);
                if (typeof window.showToast === 'function') {
                    window.showToast('⚠️ មិនអាចភ្ជាប់ Print Bridge បាន — ប្តូរទៅព្រីនតាម Browser ជំនួស!', true);
                }
            }
        }
    }

    window.executePrint(fallbackHTML, docTitle);
};
