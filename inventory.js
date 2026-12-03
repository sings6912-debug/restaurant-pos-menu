window.SKM_IMG_FALLBACK = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'%3E%3Crect fill='%231e293b' width='120' height='120' rx='12'/%3E%3Ctext x='50%25' y='52%25' dominant-baseline='middle' text-anchor='middle' fill='%2394a3b8' font-family='sans-serif' font-size='13' font-weight='bold'%3ENo Image%3C/text%3E%3C/svg%3E";

window.skmDeleteOldCloudImage = function(imgUrl) {
    try {
        if (!imgUrl || typeof imgUrl !== 'string' || !window.supabaseClient || !navigator.onLine) return;
        const marker = '/storage/v1/object/public/shop_assets/';
        const idx = imgUrl.indexOf(marker);
        if (idx === -1) return;
        const filePath = decodeURIComponent(imgUrl.slice(idx + marker.length).split('?')[0]);
        if (filePath && (filePath.startsWith('products/') || filePath.startsWith('branding/'))) {
            window.supabaseClient.storage.from('shop_assets').remove([filePath]).catch(() => {});
        }
    } catch (e) {}
};

function skmCanvasToBestBlob(canvas, quality = 0.72) {
    return new Promise((resolve) => {
        canvas.toBlob((blob) => {
            if (blob && blob.type === 'image/webp') return resolve({ blob, mime: 'image/webp', ext: 'webp' });
            canvas.toBlob((jpgBlob) => resolve({ blob: jpgBlob, mime: 'image/jpeg', ext: 'jpg' }), 'image/jpeg', quality);
        }, 'image/webp', quality);
    });
}

function skmCanvasToBestDataUrl(canvas, quality = 0.65) {
    try {
        const webp = canvas.toDataURL('image/webp', quality);
        if (webp && webp.startsWith('data:image/webp')) return webp;
    } catch(e) {}
    return canvas.toDataURL('image/jpeg', quality);
}

// inventory.js
window.currentInventoryView = 'grid';

function getInvI18n() {
    const lang = localStorage.getItem('app_lang') || 'km';
    return (window.sysI18n && (window.sysI18n[lang] || window.sysI18n.km)) || {};
}

function parseCSVLineSafe(line) {
    const res = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inQuotes) {
            if (ch === '"' && line[i + 1] === '"') {
                cur += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                cur += ch;
            }
        } else {
            if (ch === '"') {
                inQuotes = true;
            } else if (ch === ',') {
                res.push(cur.trim());
                cur = '';
            } else {
                cur += ch;
            }
        }
    }
    res.push(cur.trim());
    return res;
}


// អថេរសម្រាប់កំណត់ការបែងចែកទំព័រ (Pagination)
window.invCurrentPage = 1;
window.invItemsPerPage = 20; // លំនាំដើមបង្ហាញ ២០ ក្នុងមួយទំព័រ

window.changeItemsPerPage = function(val) {
    window.invItemsPerPage = val === 'all' ? 'all' : parseInt(val);
    window.invCurrentPage = 1; // ត្រឡប់ទៅទំព័រទី១វិញពេលប្តូរចំនួន
    window.renderInventory();
};

window.changeInvPage = function(page) {
    window.invCurrentPage = page;
    window.renderInventory();
    // អូសត្រឡប់ទៅលើវិញស្វ័យប្រវត្តិពេលប្តូរទំព័រ
    const container = document.getElementById('mainScroller');
    if(container) container.scrollTo({top: 0, behavior: 'smooth'});
};

window.setInventoryView = function(mode, skipRender = false) { 
    const safeMode = (mode === 'compact' || mode === 'list') ? mode : 'grid';
    window.currentInventoryView = safeMode; 
    localStorage.setItem(window.getBranchKey('inv_view_mode'), safeMode); 
    const btnGrid = document.getElementById('btnGridView'); 
    const btnCompact = document.getElementById('btnCompactView'); 
    const btnList = document.getElementById('btnListView'); 
    [
        [btnGrid, safeMode === 'grid'],
        [btnCompact, safeMode === 'compact'],
        [btnList, safeMode === 'list']
    ].forEach(([btn, active]) => {
        if (!btn) return;
        btn.style.background = active ? 'var(--primary)' : 'transparent';
        btn.style.color = active ? '#fff' : 'var(--text-main)';
    });
    if (!skipRender) window.renderInventory(); 
};

window.renderInventory = function() {
    const container = document.getElementById('productGridContainer');
    const d = getInvI18n(); 
    const pageContainer = document.getElementById('inventoryPagination');
    if(!container) return;
    try {
        const searchInputEl = document.getElementById('searchInput'); const search = searchInputEl ? searchInputEl.value.toLowerCase() : ''; 
        const filterCatEl = document.getElementById('filterCategory'); const cat = filterCatEl ? filterCatEl.value : 'all'; 
        let filterStatusEl = document.getElementById('filterStatus'); const status = filterStatusEl ? filterStatusEl.value : 'all'; 
        let sortInventoryEl = document.getElementById('sortInventory'); const sort = sortInventoryEl ? sortInventoryEl.value : 'newest';
        
        let oldFilters = []; let activeFilterIndex = -1;
        if (window.currentInventoryView === 'list' && document.getElementById('mainInventoryTable')) { 
            document.querySelectorAll('#mainInventoryTable thead .col-filter').forEach((inp, idx) => { 
                oldFilters.push(inp.value); 
                if (document.activeElement === inp) activeFilterIndex = idx; 
            }); 
        }
        
        let filtered = window.inventory.filter(p => {
            if(!p) return false;
            const descText = p.description || p.desc || '';
            return (p.name?String(p.name).toLowerCase():'').includes(search) || 
                   (p.customId?String(p.customId).toLowerCase():'').includes(search) || 
                   String(descText).toLowerCase().includes(search) || 
                   (p.id?String(p.id).toLowerCase():'').includes(search);
        });
        
        if(cat !== 'all') filtered = filtered.filter(p => p && p.category === cat); 
        if(status === 'in_stock') filtered = filtered.filter(p => p && parseFloat(p.qty) > 0); 
        else if(status === 'out_stock') filtered = filtered.filter(p => p && parseFloat(p.qty) <= 0);
        
        if(sort === 'qty_asc') filtered.sort((a,b) => { if(!a) return 1; if(!b) return -1; return (parseFloat(a.qty)||0) - (parseFloat(b.qty)||0); }); 
        else if(sort === 'qty_desc') filtered.sort((a,b) => { if(!a) return 1; if(!b) return -1; return (parseFloat(b.qty)||0) - (parseFloat(a.qty)||0); }); 
        else filtered.sort((a,b) => { if(!a) return 1; if(!b) return -1; return String(b.id || '').localeCompare(String(a.id || '')); });
        
        if (filtered.length === 0) { 
            container.innerHTML = `<div style="text-align:center; padding:40px; color:var(--text-muted); background:var(--bg-card); border-radius:12px; border:1px solid var(--border);">${d.noInvData || 'មិនមានទិន្នន័យ'}</div>`; 
            if(pageContainer) pageContainer.innerHTML = '';
            return; 
        }

        let totalItems = filtered.length;
        let totalPages = 1;
        let displayItems = filtered;

        if (window.invItemsPerPage !== 'all') {
            totalPages = Math.ceil(totalItems / window.invItemsPerPage) || 1;
            if (window.invCurrentPage > totalPages) window.invCurrentPage = totalPages;
            if (window.invCurrentPage < 1) window.invCurrentPage = 1;
            let startIndex = (window.invCurrentPage - 1) * window.invItemsPerPage;
            let endIndex = startIndex + window.invItemsPerPage;
            displayItems = filtered.slice(startIndex, endIndex); 
        }

        const showCost = window.sysSettings.cost && (window.currentRole === 'admin' || window.currentRole === 'manager'); 
        let enableEdit = (window.currentRole === 'admin' || window.currentRole === 'manager');
        
        if (window.currentInventoryView === 'grid' || window.currentInventoryView === 'compact') {
            const isCompact = (window.currentInventoryView === 'compact');
            let finalHtml = `<div class="product-grid${isCompact ? ' inv-compact-grid' : ''}">`;
            displayItems.forEach(p => {
                if(!p) return;
                let pQty = parseFloat(p.qty) || 0; 
                let sCol = pQty <= 0 ? 'var(--danger)' : (pQty <= 5 ? 'var(--warning)' : 'var(--success)'); 
                let img = p.image ? p.image : 'https://placehold.co/400x300/1e293b/475569?text=No+Image'; 
                let pRiel = parseFloat(p.riel) || 0; 
                let rielStr = pRiel > 0 ? `<span style="font-size:var(--fs-11); color:var(--text-muted);">| ${pRiel.toLocaleString()} ៛</span>` : '';
                let conditionBadge = (window.sysSettings.condition && p.condition) ? `<span style="font-size:10px; background:rgba(255,255,255,0.12); padding:1px 5px; border-radius:4px; margin-left:4px;">${p.condition}</span>` : '';
                let expFmt = (window.sysSettings.expiry && p.expiry) ? (window.formatDateDMY ? window.formatDateDMY(p.expiry) : p.expiry) : '';

                if (isCompact) {
                    let compactExpiry = expFmt ? `<div class="inv-c-exp">📅 ${expFmt}</div>` : '';
                    let compactCost = showCost ? `<span class="inv-c-cost">${window.fMoney(p.cost)}</span>` : '';
                    let compactActions = enableEdit
                        ? `<div class="inv-c-acts"><button class="btn btn-outline inv-c-btn" onclick="window.editProduct('${p.id}')" title="${d.btnEdit || 'កែប្រែ'}">✏️</button><button class="btn btn-danger inv-c-btn" onclick="window.deleteProduct('${p.id}')" title="${d.btnDelete || 'លុប'}">🗑️</button></div>`
                        : '';
                    finalHtml += `<div class="product-card inv-compact-card">
                        <div class="media-container" onclick="if(window.openImageZoom) window.openImageZoom(this.querySelector('img').src)" style="cursor:zoom-in;">
                            ${p.category ? `<div class="badge-cat">${p.category}</div>` : ''}
                            <img src="${img}" alt="Product" loading="lazy" onerror="this.onerror=null;this.src=window.SKM_IMG_FALLBACK;">
                        </div>
                        <div class="product-info">
                            <div class="p-title" title="${String(p.name || '').replace(/"/g, '&quot;')}">${p.name} ${conditionBadge}</div>
                            <div class="inv-c-code">${p.customId || p.id}</div>
                            <div class="inv-c-prices">
                                <span class="p-price">${window.fMoney(p.price)}</span>
                                ${compactCost}
                            </div>
                            ${compactExpiry}
                            <div class="inv-c-foot">
                                <div class="qty-control" style="border-color:${sCol}">
                                    <button class="qty-btn" onclick="window.updateQty('${p.id}', -1)">-</button>
                                    <span class="qty-val" style="color:${sCol}">${pQty}</span>
                                    <button class="qty-btn" onclick="window.updateQty('${p.id}', 1)">+</button>
                                </div>
                                ${compactActions}
                            </div>
                        </div>
                    </div>`;
                } else {
                    let actionBtns = enableEdit ? `<div class="card-actions"><button class="btn btn-outline" onclick="window.editProduct('${p.id}')">${d.btnEdit || '✏️ កែប្រែ'}</button><button class="btn btn-danger" onclick="window.deleteProduct('${p.id}')">🗑️</button></div>` : ''; 
                    let expiryBadge = expFmt ? `<div style="font-size:11px; color:var(--warning); margin-top:2px;">📅 ផុតកំណត់: ${expFmt}</div>` : '';
                    finalHtml += `<div class="product-card"><div class="media-container" onclick="if(window.openImageZoom) window.openImageZoom(this.querySelector('img').src)" style="cursor:zoom-in;">${p.category?`<div class="badge-cat">${p.category}</div>`:''}<img src="${img}" alt="Product" loading="lazy" onerror="this.onerror=null;this.src=window.SKM_IMG_FALLBACK;"></div><div class="product-info"><div class="p-title">${p.name} ${conditionBadge}</div><div style="font-size: var(--fs-11); color: var(--primary); margin-bottom: 4px; font-family: monospace;">Barcode: ${p.customId||p.id}</div><div style="font-size: var(--fs-12); color: var(--text-muted); margin-bottom: 8px; line-height: 1.3; flex-grow: 1;">${p.description || p.desc || d.noDesc || 'មិនមានការពណ៌នា'}</div><div class="p-finances"><div style="display:${showCost ? 'block':'none'}">ដើម: <span class="p-cost">${window.fMoney(p.cost)}</span></div><div>${d.lblSellShort || 'លក់:'} <span class="p-price">${window.fMoney(p.price)} ${rielStr} <small style="color:var(--text-muted); font-size:var(--fs-11);">/ ${p.unit||'ឯកតា'}</small></span></div></div>${expiryBadge}<div class="qty-control" style="border-color:${sCol}"><button class="qty-btn" onclick="window.updateQty('${p.id}', -1)">-</button><span class="qty-val" style="color:${sCol}">${pQty} <small style="font-size:var(--fs-11);">${p.unit||'ឯកតា'}</small></span><button class="qty-btn" onclick="window.updateQty('${p.id}', 1)">+</button></div>${actionBtns}</div></div>`;
                }
            });
            finalHtml += `</div>`; 
            container.innerHTML = finalHtml;
        } else {
            let tableHTML = `<div class="table-responsive"><table id="mainInventoryTable"><thead><tr class="header-row"><th style="width: 60px;">${d.thImg || 'រូបភាព'}</th><th onclick="if(window.sortTable) window.sortTable('mainInventoryTable', 1)">${d.thNameCode || 'ឈ្មោះទំនិញ / Barcode'} <span>⬍</span></th><th onclick="if(window.sortTable) window.sortTable('mainInventoryTable', 2)">${d.thCategory || 'ប្រភេទ'} <span>⬍</span></th><th onclick="if(window.sortTable) window.sortTable('mainInventoryTable', 3, 'number')">${d.thPrice || 'តម្លៃលក់'} <span>⬍</span></th><th style="text-align:center;" onclick="if(window.sortTable) window.sortTable('mainInventoryTable', 4, 'number')">${d.thStock || 'ស្តុកនៅសល់'} <span>⬍</span></th>${window.sysSettings.expiry?`<th>${d.thExpiry || 'កាលបរិច្ឆេទផុតកំណត់'}</th>`:''}${enableEdit ? `<th style="text-align:center;">${d.thAction || 'សកម្មភាព'}</th>` : ''}</tr><tr class="filter-row"><th></th><th><input type="text" class="col-filter" onkeyup="if(window.filterTable) window.filterTable('mainInventoryTable')" placeholder="${d.tblSearchPlh || 'ស្វែងរក...'}"></th><th><input type="text" class="col-filter" onkeyup="if(window.filterTable) window.filterTable('mainInventoryTable')" placeholder="${d.tblSearchPlh || 'ស្វែងរក...'}"></th><th><input type="text" class="col-filter" onkeyup="if(window.filterTable) window.filterTable('mainInventoryTable')" placeholder="${d.tblSearchPlh || 'ស្វែងរក...'}"></th><th><input type="text" class="col-filter" onkeyup="if(window.filterTable) window.filterTable('mainInventoryTable')" placeholder="${d.tblSearchPlh || 'ស្វែងរក...'}"></th>${window.sysSettings.expiry?'<th></th>':''}${enableEdit ? '<th></th>' : ''}</tr></thead><tbody>`;
            displayItems.forEach(p => { 
                if(!p) return;
                let pQty = parseFloat(p.qty) || 0; 
                let sCol = pQty <= 0 ? 'var(--danger)' : (pQty <= 5 ? 'var(--warning)' : 'var(--success)'); 
                let img = p.image ? p.image : 'https://placehold.co/100x100/1e293b/475569?text=IMG'; 
                let actCol = enableEdit ? `<td style="text-align:center;"><div style="display: flex; gap: 5px; justify-content:center;"><button class="btn btn-outline" style="padding:6px 10px;" onclick="window.editProduct('${p.id}')">✏️</button><button class="btn-danger" style="border:none; padding:6px 10px; border-radius:6px; cursor:pointer;" onclick="window.deleteProduct('${p.id}')">🗑️</button></div></td>` : ''; 
                let pRiel = parseFloat(p.riel) || 0; 
                let rielHtml = pRiel > 0 ? `<br><span style="font-size:var(--fs-11); color:var(--text-muted);">${pRiel.toLocaleString()} ៛</span>` : '';
                let safeName = p.name ? String(p.name).replace(/"/g, '&quot;') : '';
                let conditionBadge = (window.sysSettings.condition && p.condition) ? `<span style="font-size:11px; background:rgba(128,128,128,0.1); padding:2px 4px; border-radius:4px; margin-left:4px;">${p.condition}</span>` : '';
                let expiryTD = '';
                if(window.sysSettings.expiry) {
                    expiryTD = `<td>${p.expiry ? (window.formatDateDMY ? window.formatDateDMY(p.expiry) : p.expiry) : '<span style="color:var(--text-muted); font-size:11px;">មិនមាន</span>'}</td>`;
                }
                
                tableHTML += `<tr data-id="${p.id}"><td><img src="${img}" loading="lazy" onerror="this.onerror=null;this.src=window.SKM_IMG_FALLBACK;" style="width: 45px; height: 45px; object-fit: cover; border-radius: 6px; border:1px solid var(--border);"></td><td data-sort="${safeName}"><div style="font-weight: bold; font-size:var(--fs-15); color:var(--text-main); margin-bottom: 2px;">${p.name} ${conditionBadge}</div><div style="font-size:var(--fs-11); color:var(--primary); font-family:monospace;">Barcode: ${p.customId||p.id}</div></td><td data-sort="${p.category||'-'}"><span class="badge-cat" style="position:static; display:inline-block; font-size:var(--fs-11); padding:4px 8px;">${p.category||'-'}</span></td><td data-sort="${p.price}"><div class="p-price" style="font-size:var(--fs-15);">${window.fMoney(p.price)} ${rielHtml}</div><div class="p-cost" style="font-size:var(--fs-11); margin-top:2px; display:${showCost ? 'block':'none'}">${d.lblCostShort || 'ដើម:'} ${window.fMoney(p.cost)}</div></td><td data-sort="${pQty}" style="text-align:center;"><div class="qty-control" style="border-color:${sCol}; margin: 0 auto; padding: 2px 5px;"><button class="qty-btn" onclick="window.updateQty('${p.id}', -1)" style="width:20px; height:20px; font-size:var(--fs-16);">-</button><span class="qty-val" style="color:${sCol}; min-width:25px;">${pQty}</span><button class="qty-btn" onclick="window.updateQty('${p.id}', 1)" style="width:20px; height:20px; font-size:var(--fs-16);">+</button></div><div style="font-size:var(--fs-11); color:var(--text-muted); margin-top:3px;">${p.unit||'ឯកតា'}</div></td>${expiryTD}${actCol}</tr>`; 
            });
            tableHTML += `</tbody></table></div>`; 
            container.innerHTML = tableHTML;
            let newFilters = document.querySelectorAll('#mainInventoryTable thead .col-filter'); 
            newFilters.forEach((inp, idx) => { 
                if(oldFilters[idx]) inp.value = oldFilters[idx]; 
                if(idx === activeFilterIndex) setTimeout(() => inp.focus(), 10); 
            }); 
            if(typeof window.filterTable === 'function') setTimeout(() => window.filterTable('mainInventoryTable'), 50);
        }

        if (pageContainer) {
            if (window.invItemsPerPage === 'all' || totalItems <= window.invItemsPerPage) {
                pageContainer.innerHTML = ''; 
            } else {
                let pageHtml = `<button class="btn btn-outline" ${window.invCurrentPage === 1 ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : `onclick="window.changeInvPage(${window.invCurrentPage - 1})"`}>${d.btnPrevPage || '◀ មុន'}</button>`;
                pageHtml += `<span style="font-weight:bold; font-size:var(--fs-14);">${d.lblPage || 'ទំព័រ'} ${window.invCurrentPage} ${d.lblOf || 'នៃ'} ${totalPages} <small style="color:var(--text-muted); font-weight:normal;">(${d.lblTotalCount || 'សរុប'} ${totalItems})</small></span>`;
                pageHtml += `<button class="btn btn-outline" ${window.invCurrentPage === totalPages ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : `onclick="window.changeInvPage(${window.invCurrentPage + 1})"`}>${d.btnNextPage || 'បន្ទាប់ ▶'}</button>`;
                pageContainer.innerHTML = pageHtml;
            }
        }
    } catch(err) { 
        container.innerHTML = `<div style="text-align:center; padding:40px; color:var(--danger);">Error Inventory: ${err.message}</div>`; 
    }
};

window.updateQty = async function(id, change) { 
    const item = window.inventory.find(p => p && String(p.id) === String(id)); 
    if(item) { 
        let old = parseInt(item.qty)||0; 
        item.qty = Math.max(0, old + change); 
        let diff = item.qty - old; 
        if(diff !== 0) { 
            const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
            const branchKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${branchId}_inv_pro`;
            localStorage.setItem(branchKey, JSON.stringify(window.inventory));

            window.logAction(diff > 0 ? 'add' : 'update', item.name, Math.abs(diff), diff > 0 ? 'បន្ថែមស្តុក' : 'ដកស្តុកចេញ', window.activeUser); 
            window.renderInventory();
            if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();

            if (window.supabaseClient && navigator.onLine) {
                try {
                    const { error } = await window.supabaseClient.from('pos_products').upsert({
                        id: String(item.id),
                        branch_id: branchId,
                        name: item.name,
                        category: item.category || '',
                        cost: parseFloat(item.cost) || 0,
                        price: parseFloat(item.price) || 0,
                        riel: parseFloat(item.riel) || 0,
                        qty: item.qty,
                        unit: item.unit || '',
                        condition: item.condition || '',
                        expiry: item.expiry || '',
                        image: item.image || '',
                        description: item.description || item.desc || '',
                        custom_id: item.customId || item.id,
                        updated_at: new Date().toISOString()
                    }, { onConflict: 'id' });
                    if (error) console.error("Supabase Qty Sync Error:", error);
                } catch (err) {
                    console.error("Failed to sync qty to cloud:", err);
                }
            }

            if (typeof window.touchCloudSync === 'function') await window.touchCloudSync(); else if (typeof window.saveData === 'function') await window.saveData(window.userAccounts); 
        } 
    } 
};

window.generateProductBarcode = function() { 
    document.getElementById('pCustomId').value = 'SKM' + Math.floor(100000 + Math.random() * 900000); 
};

window.openProductModal = function() { 
    if(window.currentRole !== 'admin' && window.currentRole !== 'manager') {
        if(typeof window.ksMsg === 'function') window.ksMsg('គ្មានសិទ្ធិ!', 'បរាជ័យ', true);
        return;
    } 
    document.getElementById('pId').value = ''; 
    document.getElementById('pName').value = ''; 
    document.getElementById('pCategory').value = ''; 
    document.getElementById('pCost').value = ''; 
    document.getElementById('pPrice').value = ''; 
    document.getElementById('pUnit').value = ''; 
    document.getElementById('pQty').value = '0'; 
    document.getElementById('pDesc').value = ''; 
    document.getElementById('pImage').value = ''; 
    document.getElementById('pCustomId').value = 'SKM' + Math.floor(100000 + Math.random() * 900000);
    if(document.getElementById('pRiel')) document.getElementById('pRiel').value = ''; 
    window.updateImagePreview(''); 
    document.getElementById('modalTitle').innerText = 'បន្ថែមទំនិញថ្មី'; 
    
    const condContainer = document.getElementById('pConditionContainer');
    const condSelect = document.getElementById('pCondition');
    if (window.sysSettings && window.sysSettings.condition) {
        if(condContainer) condContainer.style.display = 'block';
        let opts = `<option value="">-- ជ្រើសរើស --</option>`;
        let cList = (window.sysSettings.conditionList || '').split(',');
        cList.forEach(c => {
            if (c.trim()) opts += `<option value="${c.trim()}">${c.trim()}</option>`;
        });
        if(condSelect) { condSelect.innerHTML = opts; condSelect.value = ''; }
    } else {
        if(condContainer) condContainer.style.display = 'none';
        if(condSelect) condSelect.value = '';
    }

    const expiryContainer = document.getElementById('pExpiryContainer');
    if (window.sysSettings && window.sysSettings.expiry) {
        if(expiryContainer) expiryContainer.style.display = 'block';
        if(document.getElementById('pExpiry')) document.getElementById('pExpiry').value = '';
    } else {
        if(expiryContainer) expiryContainer.style.display = 'none';
        if(document.getElementById('pExpiry')) document.getElementById('pExpiry').value = '';
    }

    if (typeof window.updateCategories === 'function') window.updateCategories();
    document.getElementById('productModal').style.display = 'flex'; 
};

window.closeModal = function() { 
    document.getElementById('productModal').style.display = 'none'; 
};

window.updateImagePreview = function(src) { 
    const previewBox = document.getElementById('imagePreviewBox'); 
    if(!previewBox) return;
    if (src && src.trim() !== '') { 
        previewBox.src = src; 
        previewBox.style.display = 'block'; 
    } else { 
        previewBox.src = ''; 
        previewBox.style.display = 'none'; 
    } 
};

window.handleImage = function(e) { 
    const file = e.target.files[0]; if(!file) return; 
    if (typeof window.showToast === 'function') window.showToast('⏳ កំពុងបង្ហាប់ និងផ្ទុករូបភាពទំនិញ...');
    const reader = new FileReader(); 
    reader.onload = (ev) => { 
        const img = new Image(); 
        img.onload = async () => { 
            const canvas = document.createElement('canvas');
            const max = (window.sysSettings?.proFeatures?.mobileSpeedSuite === true) ? 360 : 480;
            let w = img.width, h = img.height; 
            if(w>h) { if(w>max) { h = Math.round(h * (max/w)); w = max; } } else { if(h>max) { w = Math.round(w * (max/h)); h = max; } } 
            canvas.width = w; canvas.height = h; 
            const ctx = canvas.getContext('2d'); 
            ctx.clearRect(0, 0, w, h); 
            ctx.drawImage(img, 0, 0, w, h); 

            let finalImgUrl = '';
            let cloudErrMsg = '';
            let uploadedKb = 0;
            if (window.supabaseClient && navigator.onLine) {
                try {
                    const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
                    const { blob, mime, ext } = await skmCanvasToBestBlob(canvas, 0.68);
                    if (blob) {
                        uploadedKb = Math.max(1, Math.round(blob.size / 1024));
                        const filePath = `products/${branchId}_${Date.now()}_${Math.random().toString(36).slice(2,7)}.${ext}`;
                        const { error } = await window.supabaseClient.storage.from('shop_assets').upload(filePath, blob, { contentType: mime, cacheControl: '31536000', upsert: true });
                        if (!error) {
                            const { data } = window.supabaseClient.storage.from('shop_assets').getPublicUrl(filePath);
                            if (data && data.publicUrl) finalImgUrl = data.publicUrl;
                        } else {
                            cloudErrMsg = error.message || String(error);
                            console.warn('[SKM Product Storage Error]', cloudErrMsg);
                        }
                    }
                } catch(err) {
                    cloudErrMsg = err?.message || String(err);
                    console.warn('Product storage upload fallback to Base64:', cloudErrMsg);
                }
            }

            if (!finalImgUrl) {
                // Offline / Storage fallback: compact WebP/JPEG (max 360px) to keep localStorage tiny
                const fbCanvas = document.createElement('canvas');
                const fbMax = 360; let fw = img.width, fh = img.height;
                if(fw>fh) { if(fw>fbMax) { fh = Math.round(fh * (fbMax/fw)); fw = fbMax; } } else { if(fh>fbMax) { fw = Math.round(fw * (fbMax/fh)); fh = fbMax; } }
                fbCanvas.width = fw; fbCanvas.height = fh;
                const fctx = fbCanvas.getContext('2d');
                fctx.clearRect(0, 0, fw, fh);
                fctx.drawImage(img, 0, 0, fw, fh);
                finalImgUrl = skmCanvasToBestDataUrl(fbCanvas, 0.58);
                uploadedKb = Math.max(1, Math.round((finalImgUrl.length * 0.75) / 1024));
            }

            document.getElementById('pImage').value = finalImgUrl; 
            window.updateImagePreview(finalImgUrl); 
            if (typeof window.skmUpdateProductImgBadge === 'function') {
                window.skmUpdateProductImgBadge(finalImgUrl, uploadedKb, finalImgUrl.startsWith('http'), cloudErrMsg);
            }
            if (typeof window.showToast === 'function') {
                window.showToast(
                    finalImgUrl.startsWith('http')
                        ? `☁️ Upload រូបទំនិញចូល Cloud ជោគជ័យ! (${uploadedKb} KB • URL ខ្លី)`
                        : `⚠️ រក្សាទុកជា Base64 (${uploadedKb} KB)${cloudErrMsg ? ' — ' + cloudErrMsg : ''}`,
                    !finalImgUrl.startsWith('http')
                );
            }
        }; 
        img.src = ev.target.result; 
    }; 
    reader.readAsDataURL(file); 
    e.target.value = '';
};

window.saveProduct = async function() { 
    const id = document.getElementById('pId').value; 
    const customIdInput = document.getElementById('pCustomId').value.trim();
    let expiryVal = document.getElementById('pExpiry') ? document.getElementById('pExpiry').value : '';
    const descVal = document.getElementById('pDesc') ? document.getElementById('pDesc').value.trim() : '';

    const data = { 
        id: id ? id : 'P_' + Date.now(), 
        customId: customIdInput ? customIdInput : ('SKM' + Math.floor(100000 + Math.random() * 900000)),
        name: document.getElementById('pName').value.trim(), 
        category: document.getElementById('pCategory').value.trim(), 
        cost: parseFloat(document.getElementById('pCost').value) || 0, 
        price: parseFloat(document.getElementById('pPrice').value) || 0, 
        riel: parseFloat(document.getElementById('pRiel').value) || 0, 
        unit: document.getElementById('pUnit').value.trim(), 
        qty: parseInt(document.getElementById('pQty').value) || 0, 
        desc: descVal,
        description: descVal,
        image: document.getElementById('pImage').value,
        condition: document.getElementById('pCondition') ? document.getElementById('pCondition').value || '' : '',
        expiry: (window.sysSettings && window.sysSettings.expiry) ? expiryVal : ''
    }; 
    
    if(!data.name || (data.price <= 0 && data.riel <= 0)) {
        if(typeof window.ksMsg === 'function') return window.ksMsg("សូមបញ្ចូលឈ្មោះ និងតម្លៃលក់ (យ៉ាងហោចណាស់ ដុល្លារ ឬ រៀល)!"); 
        return;
    }
    // Auto-convert Base64 product image to short Cloud Storage URL before saving!
    if (typeof data.image === 'string' && data.image.startsWith('data:image/') && !data.image.startsWith('data:image/svg+xml') && typeof window.skmUploadDataUrlToCloud === 'function' && window.supabaseClient && navigator.onLine) {
        const upRes = await window.skmUploadDataUrlToCloud(data.image, 'products', 'p', 360);
        if (upRes && upRes.cloud && upRes.url) data.image = upRes.url;
    }
    
    if(id) { 
        const idx = window.inventory.findIndex(p => p && String(p.id) === String(id)); 
        if(idx !== -1) {
            const oldImg = window.inventory[idx]?.image || '';
            if (oldImg && oldImg !== data.image && typeof window.skmDeleteOldCloudImage === 'function') {
                window.skmDeleteOldCloudImage(oldImg);
            }
            window.inventory[idx] = data;
        }
        window.logAction('update', data.name, 0, 'កែប្រែព័ត៌មាន', window.activeUser); 
    } else { 
        window.inventory.push(data); 
        window.logAction('add', data.name, data.qty, 'នាំចូលថ្មី', window.activeUser); 
    } 
    
    window.closeModal(); 
    window.renderInventory();

    // បញ្ជូនទៅ Supabase Cloud
    if (window.supabaseClient && navigator.onLine) {
        try {
            const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
            const { error } = await window.supabaseClient.from('pos_products').upsert({
                id: data.id,
                branch_id: branchId,
                name: data.name,
                category: data.category,
                cost: data.cost,
                price: data.price,
                riel: data.riel,
                qty: data.qty,
                unit: data.unit,
                condition: data.condition,
                expiry: data.expiry,
                image: data.image,
                description: data.description,
                custom_id: data.customId,
                updated_at: new Date().toISOString()
            });

            if (error) {
                console.error("🔥 Supabase Error:", error);
                if (typeof window.ksMsg === 'function') {
                    window.ksMsg("បរាជ័យក្នុងការបញ្ជូនទៅ Cloud: " + error.message, "បរាជ័យ");
                }
            } else {
                console.log("✅ Product and description saved to Supabase completely");
            }
        } catch(err) {
            console.error("Error saving product to Supabase:", err);
        }
    }
    
    if (typeof window.touchCloudSync === 'function') await window.touchCloudSync(); else if (typeof window.saveData === 'function') await window.saveData(window.userAccounts); 
};

window.editProduct = function(id) { 
    if(window.currentRole !== 'admin' && window.currentRole !== 'manager') {
        if(typeof window.ksMsg === 'function') window.ksMsg('គ្មានសិទ្ធិ!', 'បរាជ័យ', true);
        return;
    }
    const p = window.inventory.find(i => i && i.id === id); if(!p) return; 
    document.getElementById('pId').value = p.id; 
    document.getElementById('pCustomId').value = p.customId||p.id; 
    document.getElementById('pName').value = p.name; 
    document.getElementById('pCategory').value = p.category||''; 
    document.getElementById('pCost').value = p.cost; 
    document.getElementById('pPrice').value = p.price||''; 
    if(document.getElementById('pRiel')) document.getElementById('pRiel').value = p.riel||''; 
    document.getElementById('pUnit').value = p.unit||''; 
    document.getElementById('pQty').value = p.qty; 
    document.getElementById('pDesc').value = p.description || p.desc || ''; 
    document.getElementById('pImage').value = p.image||''; 
    window.updateImagePreview(p.image||''); 
    
    const condContainer = document.getElementById('pConditionContainer');
    const condSelect = document.getElementById('pCondition');
    if (window.sysSettings && window.sysSettings.condition) {
        if(condContainer) condContainer.style.display = 'block';
        let opts = `<option value="">-- ជ្រើសរើស --</option>`;
        let cList = (window.sysSettings.conditionList || '').split(',');
        cList.forEach(c => {
            if (c.trim()) opts += `<option value="${c.trim()}">${c.trim()}</option>`;
        });
        if(condSelect) { condSelect.innerHTML = opts; condSelect.value = p.condition || ''; }
    } else {
        if(condContainer) condContainer.style.display = 'none';
        if(condSelect) condSelect.value = '';
    }

    const expiryContainer = document.getElementById('pExpiryContainer');
    if (window.sysSettings && window.sysSettings.expiry) {
        if(expiryContainer) expiryContainer.style.display = 'block';
        if(document.getElementById('pExpiry')) document.getElementById('pExpiry').value = p.expiry || '';
    } else {
        if(expiryContainer) expiryContainer.style.display = 'none';
        if(document.getElementById('pExpiry')) document.getElementById('pExpiry').value = '';
    }

    document.getElementById('modalTitle').innerText = 'កែប្រែទំនិញ'; 
    if (typeof window.updateCategories === 'function') window.updateCategories();
    document.getElementById('productModal').style.display = 'flex'; 
};

window.deleteProduct = function(id) { 
    if(window.currentRole !== 'admin' && window.currentRole !== 'manager') {
        if(typeof window.ksMsg === 'function') window.ksMsg('គ្មានសិទ្ធិ!', 'បរាជ័យ', true);
        return;
    }
    const p = window.inventory.find(i => i && i.id === id); if(!p) return;
    
    if(typeof window.ksMsg === 'function') {
        window.ksMsg(`តើអ្នកពិតជាចង់លុប ${p.name} ចេញពីប្រព័ន្ធមែនទេ?`, "បញ្ជាក់ការលុប", true, async () => {
            let deletedProds = JSON.parse(localStorage.getItem('deleted_products_tracker')) || [];
            if (!deletedProds.includes(String(id))) {
                deletedProds.push(String(id));
                localStorage.setItem('deleted_products_tracker', JSON.stringify(deletedProds));
            }

            const idx = window.inventory.findIndex(i => i && String(i.id) === String(id));
            if (idx !== -1) {
                if (window.inventory[idx]?.image && typeof window.skmDeleteOldCloudImage === 'function') {
                    window.skmDeleteOldCloudImage(window.inventory[idx].image);
                }
                window.inventory.splice(idx, 1);
            }
            
            window.logAction('update', p.name, 0, 'លុបចេញពីប្រព័ន្ធ', window.activeUser); 
            
            if (window.supabaseClient && navigator.onLine) {
                try {
                    const bId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
                    const { error } = await window.supabaseClient.from('pos_products').delete().eq('id', String(id)).eq('branch_id', bId);
                    if (error) console.error("Supabase Product Delete Error:", error);
                } catch (err) {
                    console.error("Failed to delete product from cloud:", err);
                }
            }

            if (typeof window.touchCloudSync === 'function') await window.touchCloudSync(); else if (typeof window.saveData === 'function') await window.saveData(window.userAccounts); 
            window.renderInventory();
            window.ksMsg('លុបជោគជ័យ!', 'ជោគជ័យ');
        });
    }
};

// 🌟 មុខងារ Export ទិន្នន័យ (បានបន្ថែមរូបភាព URL)
window.exportCSV = function() {
    if(!window.inventory || window.inventory.length === 0) {
        if(typeof window.ksMsg === 'function') return window.ksMsg('គ្មានទិន្នន័យទំនិញដើម្បី Export ទេ!');
        return;
    }
    const showCost = window.sysSettings && window.sysSettings.cost && (window.currentRole === 'admin' || window.currentRole === 'manager');
    let csv = '\uFEFF"លេខកូដ","ឈ្មោះទំនិញ","ប្រភេទ","តម្លៃដើម($)","តម្លៃលក់($)","តម្លៃរៀល(៛)","ខ្នាត","ស្តុក","ស្ថានភាព","ផុតកំណត់","រូបភាព(URL)","ការពណ៌នា"\n';
    
    window.inventory.forEach(p => {
        if(!p) return;
        let rawIdStr = String(p.customId || p.id || '').replace(/"/g, '""');
        let id = /^\d{11,}$/.test(rawIdStr) ? ('"=""' + rawIdStr + '"""') : ('"' + rawIdStr + '"');
        let name = `"${(p.name || '').replace(/"/g, '""')}"`;
        let cat = `"${(p.category || '').replace(/"/g, '""')}"`;
        let cost = showCost ? (parseFloat(p.cost) || 0) : 0;
        let price = parseFloat(p.price) || 0;
        let riel = parseFloat(p.riel) || 0;
        let unit = `"${(p.unit || '').replace(/"/g, '""')}"`;
        let qty = parseInt(p.qty) || 0;
        let condition = `"${(p.condition || '').replace(/"/g, '""')}"`;
        let expiry = `"${p.expiry || ''}"`;
        let img = `"${(p.image || '').replace(/"/g, '""')}"`;
        let desc = `"${(p.description || p.desc || '').replace(/"/g, '""')}"`;
        
        csv += `${id},${name},${cat},${cost},${price},${riel},${unit},${qty},${condition},${expiry},${img},${desc}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `Inventory_Report_${Date.now()}.csv`;
    link.click();
};

// 🌟 មុខងារ Import ទិន្នន័យ (មានរូបភាព)
window.importCSV = function(directEvent) {
    if(window.currentRole !== 'admin' && window.currentRole !== 'manager') {
        if(typeof window.ksMsg === 'function') window.ksMsg('មានតែ Admin ឬ Manager ប៉ុណ្ណោះដែលអាច Import ទិន្នន័យបាន!', 'គ្មានសិទ្ធិ', true);
        return;
    }
    const processCsvFile = function(file, inputEl) {
        if(!file) return;
        
        const reader = new FileReader();
        reader.onload = async function(event) {
            const text = event.target.result;
            const lines = text.split('\n').filter(l => l.trim() !== '');
            if(lines.length <= 1) return window.ksMsg('ឯកសារ CSV គ្មានទិន្នន័យទេ!', 'បរាជ័យ', true);

            let addedCount = 0;
            let updatedCount = 0;
            let sciNotationCount = 0;
            const syncedItems = [];
            const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
            const safeBr = String(branchId || 'br1').replace(/[^a-zA-Z0-9_-]/g, '_');

            for(let i = 1; i < lines.length; i++) {
                const cols = parseCSVLineSafe(lines[i].replace(/\r$/, ''));
                if(!cols || cols.length < 5) continue;

                const clean = (str) => str ? String(str).trim() : '';
                // Strip Excel formula wrapper ="8848012901142" if exported by SKM POS
                let customId = clean(cols[0]).replace(/^="?|"?$/g, '').trim();
                if (/^[0-9]+\.?[0-9]*E\+[0-9]+$/i.test(customId)) sciNotationCount++;
                const name = clean(cols[1]);
                if(!name) continue;

                const descClean = clean(cols[11]);
                const newObj = {
                    customId: customId || ('SKM' + Math.floor(100000 + Math.random() * 900000)),
                    name: name,
                    category: clean(cols[2]),
                    cost: parseFloat(clean(cols[3])) || 0,
                    price: parseFloat(clean(cols[4])) || 0,
                    riel: parseFloat(clean(cols[5])) || 0,
                    unit: clean(cols[6]) || 'ឯកតា',
                    qty: parseInt(clean(cols[7])) || 0,
                    condition: clean(cols[8]),
                    expiry: clean(cols[9]),
                    image: clean(cols[10]),
                    desc: descClean,
                    description: descClean
                };

                // Match by BOTH customId AND name so shared pharmacy barcodes NEVER overwrite different items!
                const existingIdx = window.inventory.findIndex(p => p &&
                    String(p.name || '').trim().toLowerCase() === name.toLowerCase() &&
                    (!customId || String(p.customId || '').trim().toLowerCase() === customId.toLowerCase())
                );
                if (existingIdx !== -1) {
                    newObj.id = window.inventory[existingIdx].id;
                    window.inventory[existingIdx] = { ...window.inventory[existingIdx], ...newObj };
                    syncedItems.push(window.inventory[existingIdx]);
                    updatedCount++;
                } else {
                    newObj.id = `P_${safeBr}_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
                    window.inventory.push(newObj);
                    syncedItems.push(newObj);
                    addedCount++;
                }
            }

            const branchKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${branchId}_inv_pro`;
            const _safeSet = (window.SKM && window.SKM.safeSetItem) ? window.SKM.safeSetItem : (k, v) => localStorage.setItem(k, v);
            _safeSet(branchKey, JSON.stringify(window.inventory));

            let cloudErrors = 0;
            if (syncedItems.length > 0 && window.supabaseClient && navigator.onLine) {
                try {
                    const nowIso = new Date().toISOString();
                    const payload = syncedItems.map(p => ({
                        id: String(p.id),
                        branch_id: branchId,
                        name: p.name,
                        category: p.category || '',
                        cost: parseFloat(p.cost) || 0,
                        price: parseFloat(p.price) || 0,
                        riel: parseFloat(p.riel) || 0,
                        qty: parseInt(p.qty) || 0,
                        unit: p.unit || 'ឯកតា',
                        condition: p.condition || '',
                        expiry: p.expiry || '',
                        image: p.image || '',
                        description: p.description || p.desc || '',
                        custom_id: p.customId || p.id,
                        updated_at: nowIso
                    }));
                    for (let k = 0; k < payload.length; k += 100) {
                        const chunk = payload.slice(k, k + 100);
                        const { error } = await window.supabaseClient.from('pos_products').upsert(chunk, { onConflict: 'id' });
                        if (error) { cloudErrors++; console.error("Supabase CSV Import Sync Error:", error); }
                    }
                } catch (err) {
                    cloudErrors++;
                    console.error("Failed to sync imported CSV products to cloud:", err);
                }
            }
            if (sciNotationCount > 0 && typeof window.showToast === 'function') {
                window.showToast(`⚠️ ប្រយ័ត្ន៖ មាន ${sciNotationCount} មុខជាប់លេខ E+12 ពី Excel (បាកូដអាចខូច)!`, true);
            }
            if (cloudErrors > 0 && typeof window.showToast === 'function') {
                window.showToast(`⚠️ Sync Cloud មានបញ្ហា (${cloudErrors} ជុំ) — សូមពិនិត្យអ៊ីនធឺណិត!`, true);
            }
            if (typeof window.touchCloudSync === 'function') await window.touchCloudSync(); else if (typeof window.saveData === 'function') await window.saveData(window.userAccounts); 
            window.renderInventory();
            window.ksMsg(`Import រួចរាល់!<br>ទំនិញថ្មី: ${addedCount}<br>កែប្រែ: ${updatedCount}`, 'ជោគជ័យ');
        };
        reader.readAsText(file);
        if (inputEl) inputEl.value = '';
    };

    if (directEvent && directEvent.target && directEvent.target.files && directEvent.target.files[0]) {
        processCsvFile(directEvent.target.files[0], directEvent.target);
        return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv';
    input.onchange = function(e) {
        processCsvFile(e.target.files[0], e.target);
    };
    input.click();
};
