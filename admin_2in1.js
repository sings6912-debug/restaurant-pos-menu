/* ==========================================================================
 * SKM POS 2-in-1 (WuKong) — Admin, Dashboard, Menu & Settings Module (admin_2in1.js v42)
 * --------------------------------------------------------------------------
 *  1. Owner Dashboard (2-in-1 Split), Top 5 Best Sellers, Sales CSV Export, Void Invoice
 *  2. Staff Shift Close & Telegram Bot Integration
 *  3. Expenses Tracker (Noodles / Hot Pot / Shared 50-50)
 *  4. Menu & Inventory Admin, WebP Image Optimizer, Batched Bulk Price Adjust (+/- KHR)
 *  5. Settings, Feature Toggles, Salted SHA-256 PIN Update & JSON Backup/Restore
 * ========================================================================== */

// ==================== OWNER DASHBOARD & SHIFT CLOSE ====================
function setDashFilter(f) { ui.dashFilter = f; renderDashboard(); }
function filterByDate(isoDate) {
  if (ui.dashFilter === 'all') return true;
  const targetStr = getLocalIsoDate(isoDate);
  const todayStr = getLocalIsoDate();
  if (!targetStr) return false;
  if (ui.dashFilter === 'today') return targetStr === todayStr;
  if (ui.dashFilter === 'month') return targetStr.slice(0, 7) === todayStr.slice(0, 7);
  return true;
}

function computeDashboardStats() {
  const invs = state.invoices.filter(i => filterByDate(i.date));
  const exps = state.expenses.filter(e => filterByDate(e.date));
  let nRev = 0, hRev = 0, cashRev = 0, abaRev = 0, nOrders = 0, hOrders = 0;
  invs.forEach(i => {
    nRev += i.noodlesTotal || 0;
    hRev += i.hotpotTotal || 0;
    if (i.noodlesTotal > 0) nOrders++;
    if (i.hotpotTotal > 0) hOrders++;
    if (i.paymentMethod === 'ABA') abaRev += i.total;
    else cashRev += i.total;
  });
  let nExp = 0, hExp = 0;
  exps.forEach(e => {
    if (e.unit === 'NOODLES') nExp += e.amount;
    else if (e.unit === 'HOTPOT') hExp += e.amount;
    else { nExp += e.amount / 2; hExp += e.amount / 2; }
  });
  return {
    invs, nRev, hRev, totalRev: nRev + hRev, cashRev, abaRev, nOrders, hOrders, totalOrders: invs.length,
    nExp, hExp, totalExp: nExp + hExp, nProfit: nRev - nExp, hProfit: hRev - hExp, totalProfit: (nRev + hRev) - (nExp + hExp)
  };
}

function renderDashboard() {
  document.querySelectorAll('.df-btn').forEach(b => {
    b.className = b.dataset.df === ui.dashFilter
      ? 'df-btn px-3 py-1.5 rounded-lg font-bold bg-goldBright text-bgMain'
      : 'df-btn px-3 py-1.5 rounded-lg font-medium text-cream/70 hover:text-white';
  });
  const s = computeDashboardStats();
  document.getElementById('dash-noodle-rev').textContent = fmtUSD(s.nRev);
  document.getElementById('dash-noodle-exp').textContent = fmtUSD(s.nExp);
  document.getElementById('dash-noodle-profit').textContent = fmtUSD(s.nProfit);
  document.getElementById('dash-noodle-orders').textContent = `${s.nOrders} បុង`;

  document.getElementById('dash-hotpot-rev').textContent = fmtUSD(s.hRev);
  document.getElementById('dash-hotpot-exp').textContent = fmtUSD(s.hExp);
  document.getElementById('dash-hotpot-profit').textContent = fmtUSD(s.hProfit);
  document.getElementById('dash-hotpot-orders').textContent = `${s.hOrders} បុង`;

  document.getElementById('dash-total-rev').textContent = fmtUSD(s.totalRev);
  document.getElementById('dash-cash-rev').textContent = fmtUSD(s.cashRev);
  document.getElementById('dash-aba-rev').textContent = fmtUSD(s.abaRev);
  document.getElementById('dash-total-exp').textContent = fmtUSD(s.totalExp);
  document.getElementById('dash-total-profit').textContent = fmtUSD(s.totalProfit);
  document.getElementById('dash-total-orders').textContent = `${s.totalOrders} បុង`;

  const nPct = s.totalRev > 0 ? Math.round((s.nRev / s.totalRev) * 100) : 50;
  const hPct = 100 - nPct;
  document.getElementById('dash-noodle-pct').textContent = nPct + '%';
  document.getElementById('dash-hotpot-pct').textContent = hPct + '%';
  document.getElementById('dash-bar-noodle').style.width = nPct + '%';
  document.getElementById('dash-bar-hotpot').style.width = hPct + '%';

  // Render Top 5 Best Sellers
  const topBox = document.getElementById('dash-top-items');
  if (topBox) {
    const itemMap = new Map();
    s.invs.forEach(inv => {
      (inv.items || []).forEach(it => {
        const key = String(it.name || '').trim();
        if (!key) return;
        const prev = itemMap.get(key) || { name: key, qty: 0, rev: 0, unit: it.businessUnit || 'NOODLES' };
        prev.qty += Number(it.qty) || 1;
        prev.rev += getItemLineTotal(it);
        itemMap.set(key, prev);
      });
    });
    const top5 = Array.from(itemMap.values()).sort((a, b) => b.qty - a.qty || b.rev - a.rev).slice(0, 5);
    if (!top5.length) {
      topBox.innerHTML = `<div class="col-span-full text-center text-cream/40 py-2">មិនទាន់មានទិន្នន័យលក់ក្នុងកំឡុងពេលនេះទេ</div>`;
    } else {
      topBox.innerHTML = top5.map((it, idx) => `
        <div class="bg-bgPanel rounded-xl p-2.5 border border-white/10 flex flex-col justify-between gap-1">
          <div class="flex items-center justify-between gap-1">
            <span class="text-[10px] px-1.5 py-0.5 rounded font-bold ${idx === 0 ? 'bg-goldBright text-bgMain' : 'bg-bgCard text-gold'}">#${idx + 1}</span>
            <span class="text-[11px] font-bold ${it.unit === 'HOTPOT' ? 'text-hotpot' : 'text-noodle'}">×${it.qty}</span>
          </div>
          <div class="font-bold text-cream truncate" title="${escHtml(it.name)}">${escHtml(it.name)}</div>
          <div class="text-[11px] text-goldBright font-bold">${fmtUSD(it.rev)}</div>
        </div>`).join('');
    }
  }

  const tbody = document.getElementById('dash-invoices-tbody');
  if (!s.invs.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-cream/40">មិនមានវិក្កយបត្រក្នុងកំឡុងពេលនេះទេ</td></tr>`;
    return;
  }
  tbody.innerHTML = s.invs.map(inv => `
    <tr class="hover:bg-white/5">
      <td class="p-3 font-mono font-semibold text-gold">${inv.dailyNo ? `<span class="text-goldBright font-extrabold mr-1">${escHtml(inv.dailyNo)}</span>` : ''}${escHtml(inv.id)}</td>
      <td class="p-3 text-cream/80">${new Date(inv.date).toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' })} • ${escHtml(inv.tableName)}</td>
      <td class="p-3 text-noodle font-medium">${fmtUSD(inv.noodlesTotal)}</td>
      <td class="p-3 text-hotpot font-medium">${fmtUSD(inv.hotpotTotal)}</td>
      <td class="p-3 font-bold text-cream">${fmtUSD(inv.total)}</td>
      <td class="p-3"><span class="px-2 py-0.5 rounded text-[11px] ${inv.paymentMethod === 'ABA' ? 'bg-sky-500/20 text-sky-300' : 'bg-hotpot/20 text-hotpot'}">${inv.paymentMethod}</span></td>
      <td class="p-3 text-right space-x-1">
        <button onclick="reprintInvoice('${escJs(inv.id)}')" class="px-2.5 py-1 rounded-lg bg-bgPanel border border-white/10 text-xs hover:border-gold">មើល/ព្រីន</button>
        <button onclick="voidInvoice('${escJs(inv.id)}')" class="px-2.5 py-1 rounded-lg bg-red-500/10 text-red-400 text-xs hover:bg-red-500/20">លុប</button>
      </td>
    </tr>`).join('');
}

function reprintInvoice(id) {
  const inv = state.invoices.find(x => x.id === id);
  if (inv) openReceiptModal(inv);
}

function exportSalesReportCSV() {
  const s = computeDashboardStats();
  if (!s.invs.length) {
    showToast('មិនមានទិន្នន័យវិក្កយបត្រសម្រាប់ Export ទេ!', 'info');
    return;
  }
  const header = ['លេខរៀង', 'លេខបុង', 'ថ្ងៃខែម៉ោង', 'តុ', 'ចំណែកមីហឹរ($)', 'ចំណែកHotPot($)', 'បញ្ចុះតម្លៃ($)', 'សរុប($)', 'សរុប(៛)', 'វិធីទូទាត់', 'មុខម្ហូប'];
  const rate = state.settings.exchangeRate || 4000;
  const rows = s.invs.map(inv => {
    const itemsStr = (inv.items || []).map(i => `${i.name} x${i.qty}`).join('; ');
    return [
      inv.dailyNo || '',
      inv.id,
      new Date(inv.date).toLocaleString('en-GB'),
      inv.tableName,
      (Number(inv.noodlesTotal) || 0).toFixed(2),
      (Number(inv.hotpotTotal) || 0).toFixed(2),
      (Number(inv.discount) || 0).toFixed(2),
      (Number(inv.total) || 0).toFixed(2),
      Math.round((Number(inv.total) || 0) * rate),
      inv.paymentMethod || 'CASH',
      itemsStr
    ];
  });
  const csv = '\uFEFF' + [header, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `WuKong_Sales_${ui.dashFilter}_${getLocalIsoDate()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`📥 បាន Export របាយការណ៍លក់ (${s.invs.length} បុង) ជោគជ័យ!`, 'success');
}
function voidInvoice(id) {
  if (!AdminAuth.isUnlocked()) return showToast('🔒 ត្រូវការ PIN ម្ចាស់ហាងដើម្បីលុបវិក្កយបត្រ!', 'error');
  const targetInv = state.invoices.find(x => String(x.id) === String(id));
  showConfirm('លុបវិក្កយបត្រ?', `តើអ្នកពិតជាចង់លុបវិក្កយបត្រ ${id} ទាំងក្នុងម៉ាស៊ីន និងលើ Cloud មែនទេ?`, async () => {
    deletedOrderIds.add(String(id));
    if (targetInv && Array.isArray(targetInv.items)) {
      const restoreStock = (prodId, qtyToAdd) => {
        const m = state.menu.find(x => String(x.id) === String(prodId));
        if (m && isDrinkStockTracked(m) && qtyToAdd > 0) {
          m.stock = (parseInt(m.stock, 10) || 0) + qtyToAdd;
          if (typeof adjustDrinkStockCloud === 'function') {
            adjustDrinkStockCloud(m.id, qtyToAdd, m.stock);
          }
        }
      };
      targetInv.items.forEach(it => {
        const q = Number(it.qty) || 1;
        restoreStock(it.id, q);
        if (Array.isArray(it.addons)) {
          it.addons.forEach(ad => restoreStock(ad.id, (Number(ad.qty) || 1) * q));
        }
      });
    }
    state.invoices = state.invoices.filter(x => String(x.id) !== String(id));
    saveState(false);
    renderDashboard();
    if (sb && navigator.onLine) {
      const { error } = await sbSafe(sb.from('pos_orders').delete().eq('id', String(id)).eq('branch_id', BRANCH_ID));
      if (error) {
        ensurePendingSyncShape();
        if (!state.pendingSync.deletedOrderIds.includes(String(id))) state.pendingSync.deletedOrderIds.push(String(id));
        saveState(false);
      }
    } else {
      ensurePendingSyncShape();
      if (!state.pendingSync.deletedOrderIds.includes(String(id))) state.pendingSync.deletedOrderIds.push(String(id));
      saveState(false);
    }
    if (targetInv) {
      notifyOwnerTelegramSilent(`🗑️ លុបវិក្កយបត្រ #${targetInv.id} (${targetInv.tableName}) — ទឹកប្រាក់ ${fmtUSD(targetInv.total)}`);
    }
    showToast('🗑️ បានលុបវិក្កយបត្រទាំងក្នុងម៉ាស៊ីន និង Cloud រួចរាល់', 'info');
  });
}

function saveShiftDraftFields() {
  state.settings.shiftStaffName = (document.getElementById('shift-staff-name')?.value || '').trim();
  state.settings.shiftFloatUsd = parseFloat(document.getElementById('shift-float-usd')?.value) || 0;
  state.settings.shiftFloatKhr = parseFloat(document.getElementById('shift-float-khr')?.value) || 0;
  saveState(false);
}

function computeTodayShiftStats() {
  const todayIso = getLocalIsoDate();
  const invs = state.invoices.filter(i => getLocalIsoDate(i.date) === todayIso);
  const exps = state.expenses.filter(e => getLocalIsoDate(e.date) === todayIso);
  let nRev = 0, hRev = 0, cashRev = 0, abaRev = 0, nOrders = 0, hOrders = 0;
  invs.forEach(i => {
    nRev += Number(i.noodlesTotal) || 0;
    hRev += Number(i.hotpotTotal) || 0;
    if ((Number(i.noodlesTotal) || 0) > 0) nOrders++;
    if ((Number(i.hotpotTotal) || 0) > 0) hOrders++;
    if (i.paymentMethod === 'ABA') abaRev += Number(i.total) || 0;
    else cashRev += Number(i.total) || 0;
  });
  let nExp = 0, hExp = 0, cashExp = 0, abaExp = 0;
  exps.forEach(e => {
    const amt = Number(e.amount) || 0;
    if (e.unit === 'NOODLES') nExp += amt;
    else if (e.unit === 'HOTPOT') hExp += amt;
    else { nExp += amt / 2; hExp += amt / 2; }
    if (String(e.payMethod || 'CASH').toUpperCase() === 'ABA') abaExp += amt;
    else cashExp += amt;
  });
  const totalExp = nExp + hExp;
  const rate = state.settings.exchangeRate || 4000;
  const floatUsd = parseFloat(document.getElementById('shift-float-usd')?.value) || 0;
  const floatKhr = parseFloat(document.getElementById('shift-float-khr')?.value) || 0;
  const openingFloatUsd = Number((floatUsd + floatKhr / rate).toFixed(2));
  // Only deduct CASH expenses from the physical cash drawer (ABA expenses don't leave the cash drawer!)
  const expectedDrawerCash = Math.max(0, Number((openingFloatUsd + cashRev - cashExp).toFixed(2)));
  return {
    nRev, hRev, totalRev: nRev + hRev, cashRev, abaRev, nOrders, hOrders, totalOrders: invs.length,
    nExp, hExp, totalExp, cashExp, abaExp, nProfit: nRev - nExp, hProfit: hRev - hExp,
    totalProfit: (nRev + hRev) - totalExp, openingFloatUsd, expectedDrawerCash
  };
}

function rebuildShiftReportText() {
  const s = computeTodayShiftStats();
  const today = new Date().toLocaleDateString('en-GB');
  const nowTime = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const staffName = (document.getElementById('shift-staff-name')?.value || '').trim();
  const cUsd = parseFloat(document.getElementById('shift-counted-usd')?.value) || 0;
  const cKhr = parseFloat(document.getElementById('shift-counted-khr')?.value) || 0;
  const rate = state.settings.exchangeRate || 4000;
  const hasCounted = (document.getElementById('shift-counted-usd')?.value !== '') || (document.getElementById('shift-counted-khr')?.value !== '');
  const countedTotalUsd = Number((cUsd + cKhr / rate).toFixed(2));
  const diffUsd = Number((countedTotalUsd - s.expectedDrawerCash).toFixed(2));

  const sysCashLbl = document.getElementById('shift-sys-cash-lbl');
  const diffLbl = document.getElementById('shift-diff-lbl');
  if (sysCashLbl) sysCashLbl.textContent = fmtUSD(s.expectedDrawerCash);
  if (diffLbl) {
    if (!hasCounted) {
      diffLbl.textContent = 'មិនទាន់បញ្ចូលលុយរាប់';
      diffLbl.className = 'font-bold text-cream/60';
    } else if (Math.abs(diffUsd) < 0.01) {
      diffLbl.textContent = '✅ គ្រប់ចំនួនល្មម ($0.00)';
      diffLbl.className = 'font-bold text-hotpot';
    } else if (diffUsd > 0) {
      diffLbl.textContent = `លើស +${fmtUSD(diffUsd)}`;
      diffLbl.className = 'font-bold text-sky-300';
    } else {
      diffLbl.textContent = `⚠️ ខ្វះ -${fmtUSD(Math.abs(diffUsd))}`;
      diffLbl.className = 'font-bold text-red-400';
    }
  }

  const lines = [
    `📊 របាយការណ៍បិទវេន — ${state.settings.shopName}`,
    `📅 ថ្ងៃទី: ${today} ម៉ោង ${nowTime} (${BRANCH_ID})`,
    staffName ? `👤 បុគ្គលិកបិទវេន: ${staffName}` : '',
    `────────────────────`,
    `🌶️ ហាងមីហឹរ (Spicy Noodles):`,
    `  • ចំណូល: ${fmtUSD(s.nRev)} (${s.nOrders} បុង)`,
    `  • ចំណាយ: ${fmtUSD(s.nExp)}`,
    `  • ចំណេញសុទ្ធ: ${fmtUSD(s.nProfit)}`,
    ``,
    `🍲 ហាង Hot Pot (ហតផត):`,
    `  • ចំណូល: ${fmtUSD(s.hRev)} (${s.hOrders} បុង)`,
    `  • ចំណាយ: ${fmtUSD(s.hExp)}`,
    `  • ចំណេញសុទ្ធ: ${fmtUSD(s.hProfit)}`,
    `────────────────────`,
    `🏆 សរុបទាំង ២ ហាង (${s.totalOrders} បុង):`,
    `  • ចំណូលសរុប: ${fmtUSD(s.totalRev)} (${fmtKHR(s.totalRev)})`,
    `  • សាច់ប្រាក់: ${fmtUSD(s.cashRev)} | ABA: ${fmtUSD(s.abaRev)}`,
    `  • ចំណាយសរុប: ${fmtUSD(s.totalExp)} (សាច់ប្រាក់ ${fmtUSD(s.cashExp)} | ABA ${fmtUSD(s.abaExp)})`,
    s.openingFloatUsd > 0 ? `  • លុយអាប់ដើមថត: ${fmtUSD(s.openingFloatUsd)}` : '',
    `  • សាច់ប្រាក់ត្រូវសល់ក្នុងថត: ${fmtUSD(s.expectedDrawerCash)}`,
    hasCounted ? `  • លុយរាប់ជាក់ស្តែង: ${fmtUSD(countedTotalUsd)} (${Math.abs(diffUsd) < 0.01 ? 'គ្រប់ល្មម ✓' : (diffUsd > 0 ? 'លើស +' + fmtUSD(diffUsd) : 'ខ្វះ -' + fmtUSD(Math.abs(diffUsd)))})` : ''
  ].filter(Boolean);

  document.getElementById('shift-report-text').value = lines.join('\n');
}

function openShiftCloseModal() {
  toggleSidebar(false);
  const sn = document.getElementById('shift-staff-name');
  const fu = document.getElementById('shift-float-usd');
  const fk = document.getElementById('shift-float-khr');
  if (sn && !sn.value && state.settings.shiftStaffName) sn.value = state.settings.shiftStaffName;
  if (fu && fu.value === '' && state.settings.shiftFloatUsd) fu.value = state.settings.shiftFloatUsd;
  if (fk && fk.value === '' && state.settings.shiftFloatKhr) fk.value = state.settings.shiftFloatKhr;

  if (sb && navigator.onLine) {
    syncWuKongCloudData(false).then(() => {
      rebuildShiftReportText();
    });
  }
  rebuildShiftReportText();
  openModal('modal-shift');
}

function copyShiftReport() {
  const ta = document.getElementById('shift-report-text');
  const txt = ta ? ta.value : '';
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => {
      showToast('📋 បានចម្លងរបាយការណ៍រួចរាល់!', 'success');
    }).catch(() => {
      ta.select(); document.execCommand('copy');
      showToast('📋 បានចម្លងរបាយការណ៍រួចរាល់!', 'success');
    });
  } else if (ta) {
    ta.select(); document.execCommand('copy');
    showToast('📋 បានចម្លងរបាយការណ៍រួចរាល់!', 'success');
  }
}

async function sendShiftTelegram() {
  const token = state.settings.telegramToken;
  const chatId = state.settings.telegramChatId;
  const text = document.getElementById('shift-report-text').value;
  if (!token || !chatId) return showToast('⚠️ សូមបញ្ចូល Telegram Bot Token & Chat ID ក្នុងការកំណត់ជាមុន!', 'error');
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text })
    });
    if (res.ok) { showToast('✈️ បានផ្ញើរបាយការណ៍ទៅ Telegram ជោគជ័យ!', 'success'); closeModal('modal-shift'); }
    else showToast('❌ ផ្ញើមិនបានសម្រេច សូមពិនិត្យ Token/Chat ID', 'error');
  } catch (e) { showToast('❌ មានបញ្ហាអ៊ីនធឺណិតពេលផ្ញើទៅ Telegram', 'error'); }
}

// ==================== EXPENSES ====================
function addExpense(e) {
  e.preventDefault();
  const desc = document.getElementById('exp-desc').value.trim();
  const amount = parseFloat(document.getElementById('exp-amount').value);
  const date = document.getElementById('exp-date').value || getLocalIsoDate();
  const unit = document.getElementById('exp-unit').value;
  const payMethod = (document.getElementById('exp-pay-method')?.value || 'CASH').toUpperCase();
  if (!desc || !amount) return;
  const exp = { id: 'EXP-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5).toUpperCase(), date, desc, amount, unit, payMethod };
  state.expenses.unshift(exp);
  saveState(false);
  const cloudExpPayload = {
    id: exp.id, branch_id: BRANCH_ID, category: exp.unit, amount: exp.amount,
    note: `${exp.desc} [${exp.unit}|${payMethod}]`, timestamp: Date.now(), date: exp.date
  };
  if (sb && navigator.onLine) {
    sbSafe(sb.from('pos_expenses').upsert(cloudExpPayload, { onConflict: 'id' })).then(({ error }) => {
      if (error) {
        ensurePendingSyncShape();
        state.pendingSync.expenses.push(cloudExpPayload);
        saveState(false);
      }
    });
  } else {
    ensurePendingSyncShape();
    state.pendingSync.expenses.push(cloudExpPayload);
    saveState(false);
  }
  document.getElementById('expense-form').reset();
  document.getElementById('exp-date').value = getLocalIsoDate();
  renderExpenses();
  showToast('✅ បានកត់ត្រាចំណាយជោគជ័យ!', 'success');
}

function renderExpenses() {
  const filter = document.getElementById('exp-filter-unit').value;
  const list = state.expenses.filter(e => filter === 'ALL' || e.unit === filter);
  const tbody = document.getElementById('expenses-tbody');
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="p-6 text-center text-cream/40">មិនមានទិន្នន័យចំណាយទេ</td></tr>`;
    return;
  }
  const labels = {
    NOODLES: '<span class="text-noodle">🌶️ មីហឹរ</span>',
    HOTPOT: '<span class="text-hotpot">🍲 Hot Pot</span>',
    SHARED: '<span class="text-gold">⚖️ រួម 50/50</span>'
  };
  tbody.innerHTML = list.map(e => {
    const pm = String(e.payMethod || 'CASH').toUpperCase();
    const pmBadge = pm === 'ABA'
      ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-bold">ABA</span>'
      : '<span class="ml-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">សាច់ប្រាក់</span>';
    return `
    <tr class="hover:bg-white/5">
      <td class="p-3 text-cream/60">${escHtml(e.date)}</td>
      <td class="p-3 text-cream font-medium">${escHtml(e.desc)}</td>
      <td class="p-3 text-xs">${labels[e.unit] || escHtml(e.unit)} ${pmBadge}</td>
      <td class="p-3 font-bold text-red-400">${fmtUSD(e.amount)}</td>
      <td class="p-3 text-right">
        ${(AdminAuth.isUnlocked() || getLocalIsoDate(e.date) >= getLocalIsoDate())
          ? `<button onclick="deleteExpense('${escJs(e.id)}')" class="px-2.5 py-1 rounded-lg bg-red-500/10 text-red-400 text-xs">លុប</button>`
          : `<span class="text-[11px] text-cream/35" title="ត្រូវការ PIN ម្ចាស់ហាង">🔒</span>`}
      </td>
    </tr>`;
  }).join('');
}

function deleteExpense(id) {
  const exp = state.expenses.find(e => String(e.id) === String(id));
  if (!exp) return;
  const isPastDay = getLocalIsoDate(exp.date) < getLocalIsoDate();
  if (isPastDay && !AdminAuth.isUnlocked()) {
    showToast('🔒 ចំណាយថ្ងៃចាស់ត្រូវការ PIN ម្ចាស់ហាងដើម្បីលុប!', 'error');
    return;
  }
  showConfirm('លុបចំណាយ?', `តើអ្នកចង់លុប "${exp.desc}" (${fmtUSD(exp.amount)}) ចេញទាំងក្នុងម៉ាស៊ីន និង Cloud មែនទេ?`, async () => {
    deletedExpenseIds.add(String(id));
    state.expenses = state.expenses.filter(e => String(e.id) !== String(id));
    saveState(false);
    renderExpenses();
    if (ui.activeTab === 'dashboard') renderDashboard();
    if (sb && navigator.onLine) {
      const { error } = await sbSafe(sb.from('pos_expenses').delete().eq('id', String(id)).eq('branch_id', BRANCH_ID));
      if (error) {
        ensurePendingSyncShape();
        if (!state.pendingSync.deletedExpenseIds.includes(String(id))) state.pendingSync.deletedExpenseIds.push(String(id));
        saveState(false);
      }
    } else {
      ensurePendingSyncShape();
      if (!state.pendingSync.deletedExpenseIds.includes(String(id))) state.pendingSync.deletedExpenseIds.push(String(id));
      saveState(false);
    }
    showToast('🗑️ បានលុបចំណាយទាំងក្នុងម៉ាស៊ីន និង Cloud រួចរាល់', 'info');
  });
}

// ==================== MENU ADMIN & CSV IMPORT/EXPORT ====================
function renderMenuAdmin() {
  const catSel = document.getElementById('menu-admin-cat-filter');
  const curCat = catSel ? catSel.value : 'ALL';
  if (catSel) {
    const cats = [...new Set(state.menu.map(m => String(m.category || '').trim()).filter(Boolean))];
    catSel.innerHTML = `<option value="ALL">ប្រភេទទាំងអស់ (${state.menu.length})</option>` +
      cats.map(c => `<option value="${escHtml(c)}" ${c === curCat ? 'selected' : ''}>${escHtml(c)}</option>`).join('');
  }
  const q = (document.getElementById('menu-admin-search')?.value || '').toLowerCase().trim();
  const filtered = state.menu.filter(m => {
    const matchCat = curCat === 'ALL' || String(m.category || '').trim() === curCat;
    const matchQ = !q || String(m.name || '').toLowerCase().includes(q) || String(m.category || '').toLowerCase().includes(q);
    return matchCat && matchQ;
  });
  const cntEl = document.getElementById('menu-admin-count');
  if (cntEl) cntEl.textContent = `${filtered.length} មុខ`;

  const b64Count = state.menu.filter(m => String(m.image || '').startsWith('data:image/')).length;
  const optBtn = document.getElementById('btn-optimize-base64');
  if (optBtn) {
    optBtn.classList.toggle('hidden', b64Count === 0);
    optBtn.textContent = `☁️ បម្លែងរូបជា WebP (${b64Count})`;
  }

  const tbody = document.getElementById('menu-admin-tbody');
  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-cream/40">មិនមានមុខម្ហូបដែលស្វែងរកទេ</td></tr>`;
    return;
  }
  tbody.innerHTML = filtered.map(m => {
    const isDrink = isDrinkStockTracked(m);
    const soldOut = isItemSoldOut(m.id);
    const stockVal = parseInt(m.stock, 10) || 0;
    const lowStock = isDrink && stockVal <= 5;
    const statusCell = isDrink
      ? `<span class="px-2.5 py-0.5 rounded-full text-xs font-bold ${lowStock ? 'bg-red-500/20 text-red-300 border border-red-400/40' : 'bg-sky-500/15 text-sky-300 border border-sky-400/30'}">🥤 ${stockVal}${lowStock ? ' ⚠️' : ''}</span>`
      : `<button onclick="toggleItemSoldOut('${escJs(m.id)}')" title="ចុចដើម្បីប្តូរ មានលក់ / អស់" class="px-2.5 py-1 rounded-full text-xs font-bold transition ${soldOut ? 'bg-red-500/20 text-red-300 border border-red-400/40' : 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'}">${soldOut ? '🔴 អស់ (Sold Out)' : '🟢 មានលក់'}</button>`;
    return `
      <tr class="hover:bg-white/5">
        <td class="p-3 font-medium text-cream flex items-center gap-2">
          <button type="button" onclick="triggerQuickRowImage('${escJs(m.id)}')" title="ចុចដាក់/ប្តូររូបភាពរហ័ស (បម្លែង WebP អូតូ)"
            class="relative w-9 h-9 rounded-lg bg-bgPanel border border-white/15 hover:border-goldBright flex items-center justify-center overflow-hidden shrink-0 group transition">
            ${m.image
              ? `<img src="${escHtml(m.image)}" class="w-full h-full object-cover" onerror="this.style.display='none'">`
              : `<span class="text-base">${escHtml(m.emoji || '🍽️')}</span>`}
            <span class="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[11px] transition">📸</span>
          </button>
          <div class="min-w-0">
            <div class="${soldOut ? 'line-through text-cream/45' : ''} truncate">${escHtml(m.name)}</div>
            ${String(m.image || '').startsWith('data:image/') ? '<div class="text-[9px] text-amber-300">រូបក្នុងម៉ាស៊ីន (Base64)</div>' : ''}
          </div>
        </td>
        <td class="p-3 text-cream/70">${escHtml(m.category)}</td>
        <td class="p-3 text-xs font-semibold ${m.businessUnit === 'HOTPOT' ? 'text-hotpot' : 'text-noodle'}">
          ${m.businessUnit === 'HOTPOT' ? '🍲 Hot Pot' : '🌶️ មីហឹរ'}
        </td>
        <td class="p-3 text-xs text-cream/70">${escHtml(m.printerStation)}</td>
        <td class="p-3 whitespace-nowrap cursor-pointer" onclick="openMenuModal('${escJs(m.id)}')" title="ចុចដើម្បីកែតម្លៃ">
          <div class="font-bold text-goldBright leading-tight">${fmtUSD(m.price)}</div>
          <div class="text-[11px] text-cream/65 font-medium">${fmtKHR(m.price)}</div>
        </td>
        <td class="p-3 whitespace-nowrap">${statusCell}</td>
        <td class="p-3 text-right space-x-1 whitespace-nowrap">
          ${isDrink ? `<button onclick="restockItem('${escJs(m.id)}', 10)" class="px-2 py-1 rounded-lg bg-hotpot/20 text-hotpot text-xs font-bold">+10</button>` : ''}
          <button onclick="triggerQuickRowImage('${escJs(m.id)}')" title="ដាក់រូបរហ័ស (WebP)" class="px-2 py-1 rounded-lg bg-gold/15 border border-gold/30 text-gold text-xs hover:bg-gold/25">📸</button>
          <button onclick="openMenuModal('${escJs(m.id)}')" class="px-2.5 py-1 rounded-lg bg-bgPanel border border-white/10 text-xs">កែ</button>
          <button onclick="deleteMenuItem('${escJs(m.id)}')" class="px-2.5 py-1 rounded-lg bg-red-500/10 text-red-400 text-xs">លុប</button>
        </td>
      </tr>`;
  }).join('');
}

function restockItem(id, add) {
  const m = state.menu.find(x => x.id === id);
  if (m) {
    m.stock += add;
    saveState(false);
    if (typeof adjustDrinkStockCloud === 'function') {
      adjustDrinkStockCloud(m.id, add, m.stock);
    }
    renderMenuAdmin();
    showToast(`+10 ស្តុកសម្រាប់ ${m.name}`, 'success');
  }
}

function refreshMenuImagePreview() {
  const url = (document.getElementById('mi-image')?.value || '').trim();
  const emoji = (document.getElementById('mi-emoji')?.value || '🍜').trim();
  const imgEl = document.getElementById('mi-img-preview');
  const fbEl = document.getElementById('mi-img-fallback');
  if (!imgEl || !fbEl) return;
  fbEl.textContent = emoji || '🍜';
  if (url) {
    imgEl.src = url;
    imgEl.classList.remove('hidden');
    fbEl.classList.add('hidden');
    imgEl.onerror = () => {
      imgEl.classList.add('hidden');
      fbEl.classList.remove('hidden');
    };
  } else {
    imgEl.src = '';
    imgEl.classList.add('hidden');
    fbEl.classList.remove('hidden');
  }
}

function clearMenuImageInput() {
  const inp = document.getElementById('mi-image');
  if (inp) inp.value = '';
  refreshMenuImagePreview();
}

let quickRowImageTargetId = null;
let isUploadingMenuImage = false;

function setMenuModalUploadBusy(busy, msg = '', isError = false) {
  isUploadingMenuImage = Boolean(busy);
  const btn = document.getElementById('mi-save-btn');
  const st = document.getElementById('mi-upload-status');
  if (btn) {
    btn.disabled = isUploadingMenuImage;
    btn.textContent = isUploadingMenuImage ? '⏳ កំពុងបម្លែង WebP & បញ្ចូល Cloud...' : 'រក្សាទុកមុខម្ហូប';
  }
  if (st) {
    if (msg) {
      st.textContent = msg;
      st.className = `text-[10px] font-semibold ${isError ? 'text-amber-300' : 'text-emerald-300'}`;
      st.classList.remove('hidden');
    } else {
      st.classList.add('hidden');
    }
  }
}

function readBlobAsDataURL(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(new Error('File read failed'));
    fr.readAsDataURL(blob);
  });
}

async function compressImageSourceToWebp(source, size = 280, quality = 0.75) {
  const srcUrl = (typeof source === 'string') ? source : await readBlobAsDataURL(source);
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image'));
    el.src = srcUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const minSide = Math.min(img.width, img.height);
  const sx = (img.width - minSide) / 2;
  const sy = (img.height - minSide) / 2;
  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

  const webpProbe = canvas.toDataURL('image/webp', quality);
  const supportsWebp = webpProbe.startsWith('data:image/webp');
  const mime = supportsWebp ? 'image/webp' : 'image/jpeg';
  const ext = supportsWebp ? 'webp' : 'jpg';
  const dataUrl = supportsWebp ? webpProbe : canvas.toDataURL('image/jpeg', Math.min(0.8, quality + 0.03));
  const blob = await new Promise(res => canvas.toBlob(res, mime, quality));
  const sizeKB = blob ? Math.max(1, Math.round(blob.size / 1024)) : Math.max(1, Math.round((dataUrl.length * 0.75) / 1024));
  return { blob, dataUrl, mime, ext, sizeKB };
}

async function uploadCompressedImageToCloud(compressed) {
  if (!compressed) return { url: '', uploaded: false };
  if (!sb || !navigator.onLine || !compressed.blob) {
    return { url: compressed.dataUrl, uploaded: false };
  }
  try {
    const rand = Math.random().toString(36).slice(2, 6);
    const path = `products/${BRANCH_ID}_p_${Date.now()}_${rand}.${compressed.ext}`;
    const { error: upErr } = await sb.storage
      .from('shop_assets')
      .upload(path, compressed.blob, { upsert: true, contentType: compressed.mime, cacheControl: '31536000' });
    if (!upErr) {
      const { data: pub } = sb.storage.from('shop_assets').getPublicUrl(path);
      if (pub && pub.publicUrl) {
        return { url: pub.publicUrl, uploaded: true };
      }
    }
  } catch (_) {}
  return { url: compressed.dataUrl, uploaded: false };
}

function deleteOrphanStorageImage(imageUrl, excludeMenuId = null) {
  const url = String(imageUrl || '').trim();
  if (!url || !sb || !navigator.onLine) return;
  const marker = '/storage/v1/object/public/shop_assets/';
  const idx = url.indexOf(marker);
  if (idx === -1) return;
  const relPath = decodeURIComponent(url.slice(idx + marker.length).split('?')[0]);
  // Safety: ONLY remove product images belonging to this branch
  if (!relPath.startsWith(`products/${BRANCH_ID}_p_`)) return;
  const stillReferenced = state.menu.some(m => String(m.id) !== String(excludeMenuId) && String(m.image || '').trim() === url);
  if (stillReferenced) return;
  sbSafe(sb.storage.from('shop_assets').remove([relPath]));
}

async function optimizeImageStringForCloud(imgStr, dedupCache = null) {
  const clean = String(imgStr || '').trim();
  if (!clean || !clean.startsWith('data:image/')) {
    return { url: clean, converted: false, uploaded: false };
  }
  if (dedupCache && dedupCache.has(clean)) {
    return dedupCache.get(clean);
  }
  try {
    const compressed = await compressImageSourceToWebp(clean, 280, 0.75);
    const up = await uploadCompressedImageToCloud(compressed);
    const result = { url: up.url, converted: true, uploaded: up.uploaded, sizeKB: compressed.sizeKB };
    if (dedupCache) dedupCache.set(clean, result);
    return result;
  } catch (_) {
    return { url: clean, converted: false, uploaded: false };
  }
}

async function handleMenuImageUpload(ev) {
  const file = ev.target && ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  setMenuModalUploadBusy(true, '⏳ កំពុងបម្លែងរូបជា WebP (280×280)...');
  try {
    const compressed = await compressImageSourceToWebp(file, 280, 0.75);
    document.getElementById('mi-image').value = compressed.dataUrl;
    refreshMenuImagePreview();
    setMenuModalUploadBusy(true, `⏳ បង្រួមសល់ ${compressed.sizeKB} KB — កំពុងបញ្ចូលឡើង Cloud...`);
    const up = await uploadCompressedImageToCloud(compressed);
    document.getElementById('mi-image').value = up.url;
    refreshMenuImagePreview();
    if (up.uploaded) {
      setMenuModalUploadBusy(false, `☁️ WebP (${compressed.sizeKB} KB) — បញ្ចូលឡើង Cloud រួចរាល់!`);
      showToast(`☁️ បានបម្លែង WebP (${compressed.sizeKB} KB) និងបញ្ចូលឡើង Cloud ជោគជ័យ!`, 'success');
    } else {
      setMenuModalUploadBusy(false, `📦 បម្លែង WebP (${compressed.sizeKB} KB) រួចរាល់ (រក្សាទុកក្នុងម៉ាស៊ីន)`, true);
      showToast(`📦 បានបង្រួម WebP (${compressed.sizeKB} KB) — Offline/មិនអាច Upload Cloud`, 'info');
    }
  } catch (err) {
    setMenuModalUploadBusy(false, '⚠️ មិនអាចអានរូបភាពនេះបានទេ', true);
    showToast('⚠️ មិនអាចបម្លែងរូបភាពនេះបានទេ!', 'error');
  }
}

function triggerQuickRowImage(menuId) {
  quickRowImageTargetId = menuId;
  const inp = document.getElementById('quick-row-img-input');
  if (inp) {
    inp.value = '';
    inp.click();
  }
}

async function handleQuickRowImageSelect(ev) {
  const file = ev.target && ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file || !quickRowImageTargetId) return;
  const targetId = quickRowImageTargetId;
  const item = state.menu.find(x => String(x.id) === String(targetId));
  if (!item) return;

  showToast(`⏳ កំពុងបម្លែង WebP សម្រាប់ "${item.name}"...`, 'info');
  try {
    const prevImg = item.image;
    const compressed = await compressImageSourceToWebp(file, 280, 0.75);
    const up = await uploadCompressedImageToCloud(compressed);
    item.image = up.url;
    if (prevImg && prevImg !== up.url) deleteOrphanStorageImage(prevImg, item.id);
    saveState(false);
    renderMenuAdmin();
    if (ui.activeTab === 'pos') renderPosMenu();

    if (sb && navigator.onLine) {
      await sbSafe(sb.from('pos_products').update({
        image: item.image,
        updated_at: new Date().toISOString()
      }).eq('id', String(item.id)).eq('branch_id', BRANCH_ID));
    }
    showToast(
      up.uploaded
        ? `✅ បានដាក់រូប WebP (${compressed.sizeKB} KB) ឡើង Cloud សម្រាប់ "${item.name}"!`
        : `📦 បានបង្រួម WebP (${compressed.sizeKB} KB) សម្រាប់ "${item.name}"!`,
      'success'
    );
  } catch (_) {
    showToast('⚠️ មិនអាចបម្លែងរូបភាពនេះបានទេ!', 'error');
  } finally {
    quickRowImageTargetId = null;
  }
}

async function optimizeAllBase64MenuImages() {
  const targets = state.menu.filter(m => String(m.image || '').startsWith('data:image/'));
  if (!targets.length) {
    showToast('✅ រូបភាពទាំងអស់ជា Link Cloud រួចហើយ!', 'info');
    return;
  }
  if (!sb || !navigator.onLine) {
    showToast('⚠️ សូមភ្ជាប់អ៊ីនធឺណិតដើម្បីបញ្ចូលរូប WebP ឡើង Cloud!', 'error');
    return;
  }
  const btn = document.getElementById('btn-optimize-base64');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ កំពុងបម្លែង...'; }

  const dedupCache = new Map();
  const updatedRows = [];
  let uploadedUnique = 0;
  const seenUrls = new Set();

  for (const m of targets) {
    const res = await optimizeImageStringForCloud(m.image, dedupCache);
    if (res.url && res.url !== m.image) {
      m.image = res.url;
      if (res.uploaded && !seenUrls.has(res.url)) {
        seenUrls.add(res.url);
        uploadedUnique++;
      }
      updatedRows.push(m);
    }
  }

  if (updatedRows.length) {
    saveState(false);
    for (const m of updatedRows) {
      await sbSafe(sb.from('pos_products').update({
        image: m.image,
        updated_at: new Date().toISOString()
      }).eq('id', String(m.id)).eq('branch_id', BRANCH_ID));
    }
  }
  if (btn) btn.disabled = false;
  renderMenuAdmin();
  showToast(`☁️ បានបម្លែងរូបជា WebP និងប្តូរជា Link Cloud (${updatedRows.length} មុខ • Upload ${uploadedUnique} រូប)!`, 'success');
}

function openMenuModal(id = null) {
  const m = id ? state.menu.find(x => x.id === id) : null;
  setMenuModalUploadBusy(false, '');
  document.getElementById('menu-modal-title').textContent = m ? 'កែសម្រួលមុខម្ហូប' : 'បន្ថែមមុខម្ហូបថ្មី';
  document.getElementById('mi-id').value = m ? m.id : '';
  document.getElementById('mi-emoji').value = m ? m.emoji : '🍜';
  document.getElementById('mi-name').value = m ? m.name : '';
  const rate = state.settings.exchangeRate || 4000;
  document.getElementById('mi-price').value = m ? Number(m.price || 0).toFixed(2) : '';
  const khrInp = document.getElementById('mi-price-khr');
  if (khrInp) khrInp.value = m ? Math.round(((Number(m.price) || 0) * rate) / 100) * 100 : '';
  document.getElementById('mi-stock').value = m ? m.stock : 30;
  const catDl = document.getElementById('mi-category-list');
  if (catDl) {
    const baseCats = ['មីហឹរ', 'Hotpot', 'ហតផត', 'គ្រឿងថែម', 'ភេសជ្ជៈ', 'នំ'];
    const allCats = [...new Set([...baseCats, ...state.menu.map(x => String(x.category || '').trim()).filter(Boolean)])];
    catDl.innerHTML = allCats.map(c => `<option value="${escHtml(c)}"></option>`).join('');
  }
  document.getElementById('mi-category').value = m ? (m.category || 'មីហឹរ') : 'មីហឹរ';
  document.getElementById('mi-unit').value = m ? m.businessUnit : 'NOODLES';
  document.getElementById('mi-printer').value = m ? m.printerStation : 'NOODLES';
  document.getElementById('mi-image').value = m ? (m.image || '') : '';
  refreshMenuImagePreview();
  updateMenuStockInputVisibility();
  openModal('modal-menu');
}

function getItemPriceKhr(m) {
  const rate = state.settings.exchangeRate || 4000;
  return Math.round(((Number(m && m.price) || 0) * rate) / 100) * 100;
}

function onMenuUsdPriceInput() {
  const rate = state.settings.exchangeRate || 4000;
  const usd = parseFloat(document.getElementById('mi-price')?.value);
  const khrEl = document.getElementById('mi-price-khr');
  if (!khrEl) return;
  khrEl.value = isNaN(usd) ? '' : Math.round((usd * rate) / 100) * 100;
}

function onMenuKhrPriceInput() {
  const rate = state.settings.exchangeRate || 4000;
  const khr = parseFloat(document.getElementById('mi-price-khr')?.value);
  const usdEl = document.getElementById('mi-price');
  if (!usdEl) return;
  usdEl.value = isNaN(khr) ? '' : Number((khr / rate).toFixed(2)).toFixed(2);
}

function nudgeMenuModalKhr(deltaKhr) {
  const rate = state.settings.exchangeRate || 4000;
  const khrEl = document.getElementById('mi-price-khr');
  const usdEl = document.getElementById('mi-price');
  if (!khrEl || !usdEl) return;
  const curKhr = parseFloat(khrEl.value);
  const baseKhr = isNaN(curKhr) ? Math.round(((parseFloat(usdEl.value) || 0) * rate) / 100) * 100 : curKhr;
  const nextKhr = Math.max(0, Math.round((baseKhr + deltaKhr) / 100) * 100);
  khrEl.value = nextKhr;
  usdEl.value = Number((nextKhr / rate).toFixed(2)).toFixed(2);
}

let bpSelectedIds = new Set();

function isNoodleBowlItem(m) {
  if (!m) return false;
  const cat = String(m.category || '').trim();
  const name = String(m.name || '').trim();
  if (/គ្រឿងថែម|addon|topping|hotpot|ហតផត|ភេសជ្ជ|drink|នំ|snack/i.test(cat)) return false;
  if (/មីហឹរ|សាច់គោ|មាន់ខ្មៅ|គ្រឿងសមុទ្រ|ពិសេស/i.test(cat)) return true;
  return /មី|ស៊ីឈ័ន/i.test(name);
}

function getBulkPriceFilteredItems() {
  const mode = document.getElementById('bp-filter')?.value || 'NOODLE_10000';
  if (mode === 'NOODLE_10000') return state.menu.filter(m => isNoodleBowlItem(m) && getItemPriceKhr(m) === 10000);
  if (mode === 'NOODLE_11000') return state.menu.filter(m => isNoodleBowlItem(m) && getItemPriceKhr(m) === 11000);
  if (mode === 'NOODLE_ALL') return state.menu.filter(m => isNoodleBowlItem(m));
  if (mode === 'ALL') return state.menu.slice();
  if (mode.startsWith('CAT:')) {
    const targetCat = mode.slice(4);
    return state.menu.filter(m => String(m.category || '').trim() === targetCat);
  }
  return state.menu.slice();
}

function openBulkPriceModal() {
  const sel = document.getElementById('bp-filter');
  if (!sel) return;
  const n10 = state.menu.filter(m => isNoodleBowlItem(m) && getItemPriceKhr(m) === 10000).length;
  const n11 = state.menu.filter(m => isNoodleBowlItem(m) && getItemPriceKhr(m) === 11000).length;
  const nAll = state.menu.filter(m => isNoodleBowlItem(m)).length;
  const cats = [...new Set(state.menu.map(m => String(m.category || '').trim()).filter(Boolean))];
  sel.innerHTML = [
    `<option value="NOODLE_10000">🍜 មុខមីតម្លៃ 10,000 ៛ (${n10} មុខ)</option>`,
    `<option value="NOODLE_11000">🍜 មុខមីតម្លៃ 11,000 ៛ (${n11} មុខ — សម្រាប់បន្ថយវិញ)</option>`,
    `<option value="NOODLE_ALL">🍜 មុខមីទាំងអស់ (${nAll} មុខ)</option>`,
    `<option value="ALL">📋 មុខម្ហូបទាំងអស់ (${state.menu.length} មុខ)</option>`,
    ...cats.map(c => `<option value="CAT:${escHtml(c)}">📂 ប្រភេទ៖ ${escHtml(c)}</option>`)
  ].join('');

  if (n10 > 0) {
    sel.value = 'NOODLE_10000';
    document.getElementById('bp-delta-khr').value = '1000';
  } else if (n11 > 0) {
    sel.value = 'NOODLE_11000';
    document.getElementById('bp-delta-khr').value = '-1000';
  } else {
    sel.value = 'NOODLE_ALL';
    document.getElementById('bp-delta-khr').value = '1000';
  }
  onBulkPriceFilterChange();
  openModal('modal-bulk-price');
}

function onBulkPriceFilterChange() {
  const mode = document.getElementById('bp-filter')?.value || '';
  if (mode === 'NOODLE_10000') document.getElementById('bp-delta-khr').value = '1000';
  else if (mode === 'NOODLE_11000') document.getElementById('bp-delta-khr').value = '-1000';
  const items = getBulkPriceFilteredItems();
  bpSelectedIds = new Set(items.map(m => String(m.id)));
  renderBulkPricePreview();
}

function setBulkPriceDelta(val) {
  const inp = document.getElementById('bp-delta-khr');
  if (inp) inp.value = String(val);
  renderBulkPricePreview();
}

function toggleBulkPriceItem(id, checked) {
  const sid = String(id);
  if (checked) bpSelectedIds.add(sid);
  else bpSelectedIds.delete(sid);
  renderBulkPricePreview();
}

function toggleAllBulkPriceItems(selectAll) {
  const items = getBulkPriceFilteredItems();
  bpSelectedIds = selectAll ? new Set(items.map(m => String(m.id))) : new Set();
  renderBulkPricePreview();
}

function renderBulkPricePreview() {
  const listEl = document.getElementById('bp-items-list');
  const sumEl = document.getElementById('bp-selected-summary');
  const applyBtn = document.getElementById('bp-apply-btn');
  if (!listEl) return;

  const rate = state.settings.exchangeRate || 4000;
  const deltaKhr = parseInt(document.getElementById('bp-delta-khr')?.value, 10) || 0;
  const items = getBulkPriceFilteredItems();

  if (!items.length) {
    listEl.innerHTML = `<div class="text-center py-8 text-xs text-cream/45">គ្មានមុខម្ហូបក្នុងក្រុមនេះទេ — សូមជ្រើសក្រុមផ្សេងខាងលើ</div>`;
    if (sumEl) sumEl.textContent = 'បានជ្រើស 0 មុខ';
    if (applyBtn) applyBtn.disabled = true;
    return;
  }

  let selectedCount = 0;
  listEl.innerHTML = items.map(m => {
    const sid = String(m.id);
    const checked = bpSelectedIds.has(sid);
    if (checked) selectedCount++;
    const oldKhr = getItemPriceKhr(m);
    const newKhr = Math.max(0, Math.round((oldKhr + deltaKhr) / 100) * 100);
    const newUsd = Number((newKhr / rate).toFixed(2));
    const deltaCls = deltaKhr > 0 ? 'text-emerald-300' : (deltaKhr < 0 ? 'text-sky-300' : 'text-cream/60');
    return `
      <label class="flex items-center justify-between gap-2 p-2 rounded-xl border cursor-pointer transition ${checked ? 'bg-bgPanel border-gold/30' : 'bg-bgCard/50 border-white/5 opacity-60'}">
        <span class="flex items-center gap-2 min-w-0">
          <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleBulkPriceItem('${escJs(m.id)}', this.checked)" class="w-4 h-4 accent-amber-400 shrink-0" />
          <span class="min-w-0">
            <div class="text-xs font-bold text-cream truncate">${escHtml(m.name)}</div>
            <div class="text-[10px] text-cream/50">${escHtml(m.category)}</div>
          </span>
        </span>
        <span class="text-right shrink-0 text-[11px] font-bold">
          <span class="text-cream/60">${oldKhr.toLocaleString('en-US')}៛</span>
          <span class="mx-1 text-gold">➔</span>
          <span class="${deltaCls}">${newKhr.toLocaleString('en-US')}៛</span>
          <div class="text-[10px] text-cream/55">${fmtUSD(m.price)} ➔ ${fmtUSD(newUsd)}</div>
        </span>
      </label>`;
  }).join('');

  const signStr = deltaKhr > 0 ? `+${deltaKhr.toLocaleString('en-US')} ៛` : `${deltaKhr.toLocaleString('en-US')} ៛`;
  if (sumEl) sumEl.textContent = `បានជ្រើស ${selectedCount} មុខ (${signStr})`;
  if (applyBtn) applyBtn.disabled = selectedCount === 0 || deltaKhr === 0;
}

async function applyBulkPriceChange() {
  const rate = state.settings.exchangeRate || 4000;
  const deltaKhr = parseInt(document.getElementById('bp-delta-khr')?.value, 10) || 0;
  if (deltaKhr === 0) return showToast('⚠️ សូមបញ្ចូលចំនួនប្រាក់រៀលដែលត្រូវដំឡើង ឬបន្ថយ!', 'error');
  const items = getBulkPriceFilteredItems().filter(m => bpSelectedIds.has(String(m.id)));
  if (!items.length) return showToast('⚠️ សូមជ្រើសមុខម្ហូបយ៉ាងតិច ១ មុខ!', 'error');

  const btn = document.getElementById('bp-apply-btn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ កំពុងកែតម្លៃ & Sync...'; }

  const nowIso = new Date().toISOString();
  const batchUpserts = [];
  items.forEach(m => {
    const oldKhr = getItemPriceKhr(m);
    const newKhr = Math.max(0, Math.round((oldKhr + deltaKhr) / 100) * 100);
    const newUsd = Number((newKhr / rate).toFixed(2));
    m.price = newUsd;
    batchUpserts.push({
      id: String(m.id),
      branch_id: BRANCH_ID,
      custom_id: m.customId || String(m.id),
      name: m.name,
      category: m.category,
      cost: parseFloat(m.cost) || 0,
      price: newUsd,
      riel: newKhr,
      qty: parseInt(m.stock, 10) || 0,
      unit: m.unit || '',
      image: m.image || '',
      description: m.description || '',
      business_unit: m.businessUnit || 'NOODLES',
      printer_station: m.printerStation || 'NOODLES',
      updated_at: nowIso
    });
  });

  saveState(false);
  renderAll();

  if (sb && navigator.onLine && batchUpserts.length) {
    // Batch upsert (50 rows per single HTTP request instead of N sequential calls)
    for (let k = 0; k < batchUpserts.length; k += 50) {
      await sbSafe(sb.from('pos_products').upsert(batchUpserts.slice(k, k + 50), { onConflict: 'id' }));
    }
  }
  const updatedRows = batchUpserts;

  if (btn) { btn.disabled = false; btn.textContent = '💾 អនុវត្តតម្លៃថ្មី & Sync'; }
  closeModal('modal-bulk-price');
  const signStr = deltaKhr > 0 ? `+${deltaKhr.toLocaleString('en-US')} ៛` : `${deltaKhr.toLocaleString('en-US')} ៛`;
  showToast(`✅ បានកែតម្លៃ ${updatedRows.length} មុខ (${signStr}) និង Sync ឡើង Cloud ជោគជ័យ!`, 'success');
}

function updateMenuStockInputVisibility() {
  const cat = (document.getElementById('mi-category')?.value || '').trim();
  const station = (document.getElementById('mi-printer')?.value || '').trim();
  const isDrink = isDrinkStockTracked({ category: cat, printerStation: station });
  const wrap = document.getElementById('mi-stock-wrap');
  const note = document.getElementById('mi-food-nostock-note');
  if (wrap) wrap.classList.toggle('hidden', !isDrink);
  if (note) note.classList.toggle('hidden', isDrink);
}

async function saveMenuItem(e) {
  e.preventDefault();
  if (isUploadingMenuImage) {
    showToast('⏳ សូមរង់ចាំបន្តិច កំពុងបញ្ចូលរូបឡើង Cloud...', 'info');
    return;
  }
  const id = document.getElementById('mi-id').value;
  const existing = id ? state.menu.find(x => x.id === id) : null;
  let imgVal = (document.getElementById('mi-image')?.value || '').trim();
  if (imgVal.startsWith('data:image/')) {
    setMenuModalUploadBusy(true, '⏳ កំពុងបម្លែង WebP & បញ្ចូល Cloud...');
    const opt = await optimizeImageStringForCloud(imgVal);
    imgVal = opt.url;
    document.getElementById('mi-image').value = imgVal;
    setMenuModalUploadBusy(false, '');
  }
  const data = {
    id: id || 'WK_' + Date.now(),
    customId: existing ? (existing.customId || existing.id) : (id || 'WK_' + Date.now()),
    cost: existing ? (parseFloat(existing.cost) || 0) : 0,
    unit: existing ? (existing.unit || '') : '',
    description: existing ? (existing.description || '') : '',
    emoji: document.getElementById('mi-emoji').value || '🍽️',
    name: document.getElementById('mi-name').value.trim(),
    price: parseFloat(document.getElementById('mi-price').value) || 0,
    stock: parseInt(document.getElementById('mi-stock').value, 10) || 0,
    category: document.getElementById('mi-category').value,
    businessUnit: document.getElementById('mi-unit').value,
    printerStation: document.getElementById('mi-printer').value,
    image: imgVal
  };
  const prevImg = existing ? existing.image : '';
  if (id) {
    const idx = state.menu.findIndex(x => x.id === id);
    if (idx !== -1) state.menu[idx] = data;
  } else {
    state.menu.push(data);
  }
  if (prevImg && prevImg !== data.image) deleteOrphanStorageImage(prevImg, data.id);
  saveState(false);
  closeModal('modal-menu');
  renderMenuAdmin();
  if (ui.activeTab === 'pos') { renderPosCategories(); renderPosMenu(); }

  if (sb && navigator.onLine) {
    const rate = state.settings.exchangeRate || 4000;
    const { error } = await sbSafe(sb.from('pos_products').upsert({
      id: String(data.id),
      branch_id: BRANCH_ID,
      custom_id: data.customId || String(data.id),
      name: data.name,
      category: data.category,
      cost: parseFloat(data.cost) || 0,
      price: data.price,
      riel: (parseInt(document.getElementById('mi-price-khr')?.value, 10) || Math.round(data.price * rate)),
      qty: data.stock,
      unit: data.unit || '',
      image: data.image,
      description: data.description || '',
      business_unit: data.businessUnit,
      printer_station: data.printerStation,
      updated_at: new Date().toISOString()
    }, { onConflict: 'id' }));
    if (error) {
      showToast('⚠️ រក្សាទុកក្នុងម៉ាស៊ីនរួច តែ Cloud Sync មានបញ្ហា: ' + (error.message || 'Error'), 'error');
      return;
    }
  }
  showToast('✅ បានរក្សាទុកមុខម្ហូបរួចរាល់!', 'success');
}

function deleteMenuItem(id) {
  if (!AdminAuth.isUnlocked()) return showToast('🔒 ត្រូវការ PIN ម្ចាស់ហាងដើម្បីលុបមុខម្ហូប!', 'error');
  showConfirm('លុបមុខម្ហូប?', 'តើអ្នកចង់លុបមុខម្ហូបនេះចេញពីបញ្ជីមែនទេ?', () => {
    const target = state.menu.find(x => x.id === id);
    state.menu = state.menu.filter(x => x.id !== id);
    if (target && target.image) deleteOrphanStorageImage(target.image, id);
    saveState(false);
    if (sb && navigator.onLine) {
      sbSafe(sb.from('pos_products').delete().eq('id', String(id)).eq('branch_id', BRANCH_ID));
    }
    renderMenuAdmin();
    showToast('បានលុបមុខម្ហូបរួចរាល់', 'info');
  });
}

function parseCSVLineSafe(line) {
  const res = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { res.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
  }
  res.push(cur.trim());
  return res;
}

function importMenuCSV(ev) {
  const file = ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async e => {
    const lines = String(e.target.result || '').split('\n').filter(l => l.trim());
    if (lines.length <= 1) return showToast('ឯកសារ CSV គ្មានទិន្នន័យទេ!', 'error');
    const rate = state.settings.exchangeRate || 4000;
    const parsedRows = [];
    const uniqueBase64Set = new Set();

    for (let i = 1; i < lines.length; i++) {
      const cols = parseCSVLineSafe(lines[i].replace(/\r$/, ''));
      if (!cols || cols.length < 5) continue;
      const code = cols[0].replace(/^="?|"?$/g, '').trim() || `WK_${Date.now()}_${i}`;
      const name = cols[1].trim();
      if (!name) continue;
      const rawImg = (cols[10] || '').trim();
      if (rawImg.startsWith('data:image/')) uniqueBase64Set.add(rawImg);
      parsedRows.push({ cols, code, name, rawImg });
    }

    if (!parsedRows.length) return showToast('ឯកសារ CSV គ្មានទិន្នន័យត្រឹមត្រូវទេ!', 'error');

    const dedupCache = new Map();
    let cloudUploadedUnique = 0;
    if (uniqueBase64Set.size > 0) {
      showToast(`⏳ កំពុងបម្លែងរូបភាព ${uniqueBase64Set.size} សន្លឹកជា WebP & បញ្ចូលឡើង Cloud...`, 'info');
      for (const b64 of uniqueBase64Set) {
        const res = await optimizeImageStringForCloud(b64, dedupCache);
        if (res && res.uploaded) cloudUploadedUnique++;
      }
    }

    const upserts = [];
    let count = 0;

    for (const row of parsedRows) {
      const { cols, code, name, rawImg } = row;
      const cat = cols[2].trim() || 'មីហឹរ';
      let priceUsd = parseFloat(cols[4]) || 0;
      const priceRiel = parseFloat(cols[5]) || 0;
      if (priceUsd >= 500 && priceRiel <= 0) priceUsd = priceUsd / rate;
      else if (priceUsd <= 0 && priceRiel > 0) priceUsd = priceRiel / rate;
      const qty = parseInt(cols[7], 10) || 0;

      const idx = state.menu.findIndex(m => m.id === code || m.name.toLowerCase() === name.toLowerCase());
      let finalImg = rawImg;
      if (rawImg.startsWith('data:image/') && dedupCache.has(rawImg)) {
        finalImg = dedupCache.get(rawImg).url;
      } else if (!finalImg && idx !== -1 && state.menu[idx].image) {
        finalImg = state.menu[idx].image;
      }

      const isHp = /hotpot|ហតផត/i.test(cat);
      const bUnit = isHp ? 'HOTPOT' : 'NOODLES';
      const pStation = resolvePrinterStation(cat, name, bUnit, '', code);

      const itemObj = {
        id: idx !== -1 ? state.menu[idx].id : code,
        customId: code, name,
        cost: parseFloat(cols[3]) || (idx !== -1 ? (parseFloat(state.menu[idx].cost) || 0) : 0),
        price: Number(priceUsd.toFixed(2)), category: cat,
        unit: cols[6] || (idx !== -1 ? (state.menu[idx].unit || '') : ''),
        description: cols[11] || (idx !== -1 ? (state.menu[idx].description || '') : ''),
        businessUnit: bUnit, printerStation: pStation, stock: qty, image: finalImg, emoji: resolveEmoji(cat, bUnit)
      };
      if (idx !== -1) state.menu[idx] = itemObj;
      else state.menu.push(itemObj);

      upserts.push({
        id: String(itemObj.id), branch_id: BRANCH_ID, custom_id: code, name, category: cat,
        cost: parseFloat(cols[3]) || 0, price: itemObj.price, riel: priceRiel || Math.round(itemObj.price * rate),
        qty, unit: cols[6] || '', image: finalImg, description: cols[11] || '',
        business_unit: bUnit, printer_station: pStation, updated_at: new Date().toISOString()
      });
      count++;
    }

    saveState(false);
    renderAll();
    if (sb && navigator.onLine && upserts.length) {
      for (let k = 0; k < upserts.length; k += 50) {
        await sbSafe(sb.from('pos_products').upsert(upserts.slice(k, k + 50), { onConflict: 'id' }));
      }
    }
    const imgNote = uniqueBase64Set.size > 0
      ? (cloudUploadedUnique > 0
          ? ` • ☁️ បម្លែង WebP & Upload ${cloudUploadedUnique} រូបឡើង Cloud`
          : ` • 📦 បម្លែង WebP ${uniqueBase64Set.size} រូប`)
      : '';
    showToast(`✅ Import CSV បានជោគជ័យ (${count} មុខ${imgNote})!`, 'success');
  };
  reader.readAsText(file);
  ev.target.value = '';
}

function exportMenuCSV() {
  const rate = state.settings.exchangeRate || 4000;
  const header = ['លេខកូដ', 'ឈ្មោះទំនិញ', 'ប្រភេទ', 'តម្លៃដើម($)', 'តម្លៃលក់($)', 'តម្លៃរៀល(៛)', 'ខ្នាត', 'ស្តុក', 'ស្ថានភាព', 'ផុតកំណត់', 'រូបភាព(URL)', 'ការពណ៌នា'];
  const rows = state.menu.map(m => [
    m.customId || m.id,
    m.name,
    m.category,
    (parseFloat(m.cost) || 0).toFixed(2),
    (parseFloat(m.price) || 0).toFixed(2),
    Math.round((parseFloat(m.price) || 0) * rate),
    m.unit || '',
    parseInt(m.stock, 10) || 0,
    isItemSoldOut(m.id) ? 'SOLD_OUT' : 'ACTIVE',
    '',
    m.image || '',
    m.description || ''
  ]);
  const csv = '\uFEFF' + [header, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `WuKong_2in1_Menu_${getLocalIsoDate()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ==================== SETTINGS & FEATURE TOGGLES ====================
function pushAllSettingsToCloud(verifyPinHashOverride = null) {
  if (!sb || !navigator.onLine) return;
  const authHash = verifyPinHashOverride || state.settings.adminPinHash || '';
  const shopInfoPatch = {
    shopName: state.settings.shopName,
    shopAddress: state.settings.address,
    shopPhone: state.settings.phone,
    bakongId: state.settings.bakongId,
    bakongName: state.settings.bakongName
  };
  const settingsPatch = {
    quickNotePresets: state.settings.quickNotePresets,
    exchangeRate: state.settings.exchangeRate,
    storePinHash2in1: state.settings.adminPinHash || '',
    bakongId: state.settings.bakongId,
    bakongName: state.settings.bakongName,
    soldOutIds2in1: Array.isArray(state.settings.soldOutIds) ? state.settings.soldOutIds : [],
    telegramBotToken: state.settings.telegramToken,
    telegramChatId: state.settings.telegramChatId,
    enableKhrQuickNotes: state.settings.enableKhrQuickNotes !== false,
    enableKitchenTimer: state.settings.enableKitchenTimer !== false,
    enableItemSplitBill: state.settings.enableItemSplitBill !== false,
    browserPrintKotFallback: Boolean(state.settings.browserPrintKotFallback),
    showReceiptLogo: state.settings.showReceiptLogo !== false,
    mergeSamePrinter: state.settings.mergeSamePrinter !== false,
    mergeCashierWithKitchen: state.settings.mergeCashierWithKitchen !== false,
    receiptLogo2in1: String(state.settings.receiptLogo || ''),
    bridgeUrl2in1: state.settings.bridgeUrl,
    printers2in1: state.settings.printers
  };
  if (typeof enqueueBranchStoreSysUpdate === 'function') {
    enqueueBranchStoreSysUpdate({
      rpcParams: { settingsPatch, shopInfoPatch, adminPinHash: authHash },
      fallbackMutate: (curSys, curInfo) => {
        Object.assign(curInfo, shopInfoPatch);
        Object.assign(curSys, settingsPatch);
        delete curSys.storePin;
        return true;
      }
    });
  }
}

function toggleFeatureSwitch(key, val) {
  state.settings[key] = Boolean(val);
  saveState(false);
  pushAllSettingsToCloud();
  showToast(`✅ បាន${val ? 'បើក' : 'បិទ'}មុខងារនេះរួចរាល់!`, 'success');
}

function renderSettings() {
  const s = state.settings;
  document.getElementById('set-shop-name').value = s.shopName || '';
  document.getElementById('set-shop-addr').value = s.address || '';
  document.getElementById('set-shop-phone').value = s.phone || '';
  document.getElementById('set-bakong-id').value = s.bakongId || '';
  document.getElementById('set-bakong-name').value = s.bakongName || '';
  document.getElementById('set-rate').value = s.exchangeRate || 4000;
  const pinEl = document.getElementById('set-pin'); if (pinEl) pinEl.value = '';
  document.getElementById('set-bridge-url').value = s.bridgeUrl || 'http://localhost:9100/print';
  ['CASHIER', 'DRINKS', 'NOODLES', 'SNACKS', 'HOTPOT'].forEach(st => {
    document.getElementById('set-pr-' + st).value = s.printers[st] || '';
  });
  document.getElementById('set-tg-token').value = s.telegramToken || '';
  document.getElementById('set-tg-chat').value = s.telegramChatId || '';

  document.getElementById('tog-khr-notes').checked = s.enableKhrQuickNotes !== false;
  document.getElementById('tog-kitchen-timer').checked = s.enableKitchenTimer !== false;
  document.getElementById('tog-item-split').checked = s.enableItemSplitBill !== false;
  document.getElementById('tog-browser-kot').checked = Boolean(s.browserPrintKotFallback);
  const logoTog = document.getElementById('tog-receipt-logo');
  if (logoTog) logoTog.checked = s.showReceiptLogo !== false;
  const mspTog = document.getElementById('tog-merge-same-printer');
  if (mspTog) mspTog.checked = s.mergeSamePrinter !== false;
  const mckTog = document.getElementById('tog-merge-cashier-kitchen');
  if (mckTog) mckTog.checked = s.mergeCashierWithKitchen !== false;
  const logoPrev = document.getElementById('set-receipt-logo-preview');
  if (logoPrev) logoPrev.src = (s.receiptLogo || '').trim() || (typeof DEFAULT_RECEIPT_LOGO !== 'undefined' ? DEFAULT_RECEIPT_LOGO : '');
  const devPrefs = getLocalDevicePrefs();
  document.getElementById('tog-print-host').checked = Boolean(devPrefs.isPrintHost);
  document.getElementById('tog-auto-bridge').checked = Boolean(devPrefs.autoConnectBridge);
  const np = getQuickNotePresets();
  document.getElementById('set-np-noodle').value = np.noodle.join(', ');
  document.getElementById('set-np-hotpot').value = np.hotpot.join(', ');
  document.getElementById('set-np-addon').value = np.addon.join(', ');
  document.getElementById('set-np-snack').value = np.snack.join(', ');
  document.getElementById('set-np-drink').value = np.drink.join(', ');
}

function resetQuickNotePresets() {
  state.settings.quickNotePresets = JSON.parse(JSON.stringify(DEFAULT_SETTINGS.quickNotePresets));
  saveState(false);
  renderSettings();
  if (ui.activeTab === 'pos') renderCart();
  showToast('🔄 បានកំណត់បញ្ជីកំណត់សម្គាល់រហ័សឡើងវិញ!', 'info');
}

async function saveSettings() {
  state.settings.shopName = document.getElementById('set-shop-name').value.trim();
  state.settings.address = document.getElementById('set-shop-addr').value.trim();
  state.settings.phone = document.getElementById('set-shop-phone').value.trim();
  state.settings.bakongId = document.getElementById('set-bakong-id').value.trim();
  state.settings.bakongName = document.getElementById('set-bakong-name').value.trim();
  state.settings.exchangeRate = parseInt(document.getElementById('set-rate').value, 10) || 4000;
  const prevPinHash = state.settings.adminPinHash || '';
  const newPinRaw = (document.getElementById('set-pin')?.value || '').trim();
  if (newPinRaw) {
    if (newPinRaw.length < 4) {
      showToast('⚠️ លេខកូដ PIN ត្រូវមានយ៉ាងតិច ៤ ខ្ទង់!', 'error');
      return;
    }
    state.settings.adminPinHash = await AdminAuth.hashPin(newPinRaw);
    delete state.settings.adminPin;
    document.getElementById('set-pin').value = '';
  }
  state.settings.bridgeUrl = document.getElementById('set-bridge-url').value.trim();
  ['CASHIER', 'DRINKS', 'NOODLES', 'SNACKS', 'HOTPOT'].forEach(st => {
    state.settings.printers[st] = document.getElementById('set-pr-' + st).value.trim();
  });
  state.settings.telegramToken = document.getElementById('set-tg-token').value.trim();
  state.settings.telegramChatId = document.getElementById('set-tg-chat').value.trim();
  const parsePresetList = (elId, fallbackArr) => {
    const raw = document.getElementById(elId)?.value || '';
    const arr = raw.split(/[,،]+/).map(x => x.trim()).filter(Boolean);
    return arr.length ? arr : fallbackArr.slice();
  };
  const defNp = DEFAULT_SETTINGS.quickNotePresets;
  state.settings.quickNotePresets = {
    noodle: parsePresetList('set-np-noodle', defNp.noodle),
    hotpot: parsePresetList('set-np-hotpot', defNp.hotpot),
    addon: parsePresetList('set-np-addon', defNp.addon),
    snack: parsePresetList('set-np-snack', defNp.snack),
    drink: parsePresetList('set-np-drink', defNp.drink)
  };
  saveState(false);
  updateShopBranding();
  pushAllSettingsToCloud(prevPinHash);
  showToast('💾 បានរក្សាទុកការកំណត់ និងបញ្ជីកំណត់សម្គាល់រហ័សជោគជ័យ!', 'success');
}

async function testTelegram() {
  await saveSettings();
  const token = state.settings.telegramToken;
  const chatId = state.settings.telegramChatId;
  if (!token || !chatId) return showToast('⚠️ សូមបញ្ចូល Bot Token និង Chat ID ជាមុន', 'error');
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: `✅ SKM POS 2-in-1 (${state.settings.shopName}) ភ្ជាប់ Telegram ជោគជ័យ!` })
    });
    showToast(res.ok ? '✈️ ផ្ញើសារសាកល្បងជោគជ័យ!' : '❌ ផ្ញើមិនបានសម្រេច', res.ok ? 'success' : 'error');
  } catch (e) { showToast('❌ មានបញ្ហាការភ្ជាប់ Telegram', 'error'); }
}

function exportBackupJSON() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `SKM_POS_2in1_${BRANCH_ID}_${getLocalIsoDate()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('⬇️ បានទាញយកឯកសារ Backup (.json) រួចរាល់!', 'success');
}

function importBackupJSON(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (!Array.isArray(parsed.menu) || !Array.isArray(parsed.tables)) throw new Error('Invalid');
      const mergedSettings = Object.assign({}, DEFAULT_SETTINGS, parsed.settings || {});
      mergedSettings.printers = Object.assign({}, DEFAULT_SETTINGS.printers, (parsed.settings && parsed.settings.printers) || {});
      mergedSettings.quickNotePresets = Object.assign({}, DEFAULT_SETTINGS.quickNotePresets, (parsed.settings && parsed.settings.quickNotePresets) || {});
      const ps = parsed.pendingSync || {};
      state = {
        menu: parsed.menu,
        tables: parsed.tables.map(t => ({
          id: String(t.id),
          name: String(t.name || t.id),
          zone: String(t.zone || 'FLOOR1'),
          items: Array.isArray(t.items) ? t.items : [],
          discountVal: parseFloat(t.discountVal) || 0,
          discountType: t.discountType || 'USD'
        })),
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
        kitchenQueue: Array.isArray(parsed.kitchenQueue) ? parsed.kitchenQueue : [],
        settings: mergedSettings,
        pendingSync: {
          orders: Array.isArray(ps.orders) ? ps.orders : [],
          expenses: Array.isArray(ps.expenses) ? ps.expenses : [],
          deletedOrderIds: Array.isArray(ps.deletedOrderIds) ? ps.deletedOrderIds : [],
          deletedExpenseIds: Array.isArray(ps.deletedExpenseIds) ? ps.deletedExpenseIds : []
        }
      };
      if (state.tables.length && !state.tables.some(t => t.id === ui.activeTableId)) {
        ui.activeTableId = state.tables[0].id;
      }
      if (state.settings.adminPin && !state.settings.adminPinHash) {
        AdminAuth.hashPin(String(state.settings.adminPin)).then(h => {
          state.settings.adminPinHash = h;
          delete state.settings.adminPin;
          saveState(false);
          pushAllSettingsToCloud();
        });
      } else {
        delete state.settings.adminPin;
      }
      saveState(true, ui.activeTableId, true);
      pushAllSettingsToCloud();
      updateShopBranding();
      renderAll();
      showToast('✅ បានស្ដារទិន្នន័យពី Backup ជោគជ័យ!', 'success');
    } catch (err) { showToast('❌ ឯកសារ JSON មិនត្រឹមត្រូវទេ!', 'error'); }
  };
  reader.readAsText(file);
  e.target.value = '';
}
