/* ==========================================================================
 * SKM POS 2-in-1 (WuKong) — Cloud Sync, Realtime & Low-Egress Module (sync_2in1.js v42)
 * --------------------------------------------------------------------------
 *  1. Serialized Branch Store Write Queue + Atomic RPC (merge_branch_sys_settings_2in1)
 *     + Per-Table Last-Write-Wins (LWW) Fallback (ការពារ Race Condition ជាន់ទិន្នន័យ)
 *  2. Atomic Stock Adjustment RPC (adjust_product_stock_atomic) + Safe Fallback
 *  3. Adaptive Low-Egress Polling (15s -> 90s ពេល Realtime ភ្ជាប់, ផ្អាកពេលបិទ Tab)
 *  4. Offline Sync Queue, Full Cloud Sync, Dynamic KHQR & Online QR Orders
 * ========================================================================== */

let tableCloudSyncTimer = null;
const dirtyTableIds = new Set();
let tableLayoutDirty = false;
let tableLayoutVersion = 0;
let localEditLockUntil = 0;
let realtimeChannel = null;
let realtimeConnected = false;
let adaptivePollTimer = null;
let branchStoreWriteChain = Promise.resolve();
let atomicMergeRpcState = 'unknown'; // 'unknown' | 'available' | 'missing'
let atomicStockRpcState = 'unknown'; // 'unknown' | 'available' | 'missing'

function isRpcMissingError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || err.details || '');
  return code === 'PGRST202' || code === '42883' || /Could not find the function|does not exist/i.test(msg);
}

// Serialized queue guarantees local writes (Tables, Cloud Print, Settings) NEVER race each other
function enqueueBranchStoreSysUpdate({ rpcParams = null, fallbackMutate = null }) {
  if (!sb || !navigator.onLine) return Promise.resolve({ ok: false, offline: true });

  const task = async () => {
    // 1. Try server-side atomic Postgres RPC first (if deployed via supabase_2in1_upgrade.sql)
    if (rpcParams && atomicMergeRpcState !== 'missing') {
      const { error } = await sbSafe(sb.rpc('merge_branch_sys_settings_2in1', {
        p_branch_id: BRANCH_ID,
        p_open_tables_patch: rpcParams.openTablesPatch || null,
        p_deleted_table_ids: (Array.isArray(rpcParams.deletedTableIds) && rpcParams.deletedTableIds.length)
          ? rpcParams.deletedTableIds
          : null,
        p_table_layout: rpcParams.tableLayout || null,
        p_print_job: rpcParams.printJob || null,
        p_settings_patch: rpcParams.settingsPatch || null,
        p_shop_info_patch: rpcParams.shopInfoPatch || null,
        p_admin_pin_hash: rpcParams.adminPinHash || null
      }));
      if (!error) {
        atomicMergeRpcState = 'available';
        return { ok: true, mode: 'rpc' };
      }
      if (isRpcMissingError(error)) {
        atomicMergeRpcState = 'missing';
      } else {
        // Real server error (e.g., Admin PIN verification failed or network error) — NEVER bypass via fallback!
        const errMsg = String(error.message || error.details || '');
        if (/Admin PIN verification failed/i.test(errMsg) && typeof showToast === 'function') {
          showToast('🔒 PIN ម្ចាស់ហាងមិនត្រូវនឹង Server ទេ — សូម Sync ទិន្នន័យ ឬចូល PIN ម្តងទៀត!', 'error');
        }
        return { ok: false, error, mode: 'rpc' };
      }
    }

    // 2. Fallback: serialized read-modify-write with per-key / per-table LWW merge
    if (typeof fallbackMutate !== 'function') return { ok: false };
    const { data, error: selErr } = await sbSafe(
      sb.from('branch_store').select('shop_info, sys_settings').eq('branch_id', BRANCH_ID).maybeSingle()
    );
    if (selErr) return { ok: false, error: selErr };
    const curInfo = (data && data.shop_info && typeof data.shop_info === 'object') ? { ...data.shop_info } : {};
    const curSys = (data && data.sys_settings && typeof data.sys_settings === 'object') ? { ...data.sys_settings } : {};

    const changed = fallbackMutate(curSys, curInfo);
    if (changed === false) return { ok: true, skipped: true };

    const { error: upErr } = await sbSafe(sb.from('branch_store').upsert({
      branch_id: BRANCH_ID,
      shop_info: curInfo,
      sys_settings: curSys,
      updated_at: new Date().toISOString()
    }, { onConflict: 'branch_id' }));

    return { ok: !upErr, error: upErr, mode: 'fallback' };
  };

  branchStoreWriteChain = branchStoreWriteChain.then(task, task);
  return branchStoreWriteChain;
}

// Atomic Drink Stock Adjustment (uses Postgres RPC if available, safe fallback otherwise)
async function adjustDrinkStockCloud(prodId, deltaQty, fallbackNewQty) {
  if (!sb || !navigator.onLine || !deltaQty) return;
  const pid = String(prodId);
  if (atomicStockRpcState !== 'missing') {
    const { error } = await sbSafe(sb.rpc('adjust_product_stock_atomic', {
      p_branch_id: BRANCH_ID,
      p_product_id: pid,
      p_delta: Math.trunc(deltaQty)
    }));
    if (!error) {
      atomicStockRpcState = 'available';
      return;
    }
    if (isRpcMissingError(error)) {
      atomicStockRpcState = 'missing';
    }
  }
  await sbSafe(sb.from('pos_products').update({
    qty: Math.max(0, parseInt(fallbackNewQty, 10) || 0),
    updated_at: new Date().toISOString()
  }).eq('id', pid).eq('branch_id', BRANCH_ID));
}

// ==================== CONFLICT-FREE MULTI-DEVICE TABLE SYNC + REALTIME ====================
async function flushDirtyOpenTablesNow() {
  if (!sb || !navigator.onLine) return false;
  clearTimeout(tableCloudSyncTimer);
  const toPushIds = new Set(dirtyTableIds);
  const pushLayout = tableLayoutDirty;
  const pushedLayoutVer = tableLayoutVersion;
  if (!toPushIds.size && !pushLayout) return true;

  const openTablesPatch = {};
  const deletedTableIds = [];
  const pushedTsById = new Map();

  toPushIds.forEach(tid => {
    const localTbl = state.tables.find(x => String(x.id) === String(tid));
    const snapTs = (localTbl && Number(localTbl.updatedAt)) || Date.now();
    pushedTsById.set(String(tid), snapTs);
    if (localTbl && Array.isArray(localTbl.items) && localTbl.items.length > 0) {
      openTablesPatch[tid] = {
        items: localTbl.items,
        discountVal: parseFloat(localTbl.discountVal) || 0,
        discountType: localTbl.discountType || 'USD',
        updatedAt: snapTs
      };
    } else {
      deletedTableIds.push(String(tid));
    }
  });

  const tableLayout = pushLayout
    ? state.tables.map(t => ({ id: String(t.id), name: String(t.name), zone: String(t.zone || 'FLOOR1') }))
    : null;

  const res = await enqueueBranchStoreSysUpdate({
    rpcParams: {
      openTablesPatch: Object.keys(openTablesPatch).length ? openTablesPatch : null,
      deletedTableIds,
      tableLayout,
      adminPinHash: pushLayout ? (state.settings && state.settings.adminPinHash ? state.settings.adminPinHash : null) : null
    },
    fallbackMutate: (curSys) => {
      const mergedOpenMap = (curSys.openTables2in1 && typeof curSys.openTables2in1 === 'object')
        ? { ...curSys.openTables2in1 }
        : {};

      // Per-table Last-Write-Wins (LWW) merge so slower devices never overwrite newer orders
      Object.entries(openTablesPatch).forEach(([tid, entry]) => {
        const remoteTs = (mergedOpenMap[tid] && Number(mergedOpenMap[tid].updatedAt)) || 0;
        if ((Number(entry.updatedAt) || 0) >= remoteTs) {
          mergedOpenMap[tid] = entry;
        }
      });
      deletedTableIds.forEach(tid => {
        delete mergedOpenMap[tid];
      });

      if (tableLayout) curSys.tableLayout2in1 = tableLayout;
      curSys.openTables2in1 = mergedOpenMap;
      curSys.openTables2in1Ts = Date.now();
      return true;
    }
  });

  if (res && res.ok) {
    let hasNewerInFlightEdit = false;
    toPushIds.forEach(id => {
      const curTbl = state.tables.find(x => String(x.id) === String(id));
      const curTs = (curTbl && Number(curTbl.updatedAt)) || 0;
      const snapTs = pushedTsById.get(String(id)) || 0;
      // Only clear dirty flag if no newer edit happened while this network request was in flight!
      if (curTs <= snapTs) {
        dirtyTableIds.delete(id);
      } else {
        hasNewerInFlightEdit = true;
      }
    });
    if (pushLayout) {
      if (tableLayoutVersion <= pushedLayoutVer) tableLayoutDirty = false;
      else hasNewerInFlightEdit = true;
    }
    if (hasNewerInFlightEdit) {
      schedulePushOpenTables();
    }
    return true;
  }
  return false;
}

function schedulePushOpenTables() {
  if (!sb || !navigator.onLine) return;
  clearTimeout(tableCloudSyncTimer);
  tableCloudSyncTimer = setTimeout(() => {
    flushDirtyOpenTablesNow();
  }, 550);
}

function applyRemoteTableLayout(remoteLayout) {
  if (!Array.isArray(remoteLayout) || !remoteLayout.length) return false;
  const itemsById = new Map(state.tables.map(t => [String(t.id), { items: Array.isArray(t.items) ? t.items : [], updatedAt: t.updatedAt || 0 }]));
  const nextTables = remoteLayout.map(rt => {
    const prev = itemsById.get(String(rt.id));
    return {
      id: String(rt.id),
      name: String(rt.name || rt.id),
      zone: String(rt.zone || 'FLOOR1'),
      items: prev ? prev.items : [],
      updatedAt: prev ? prev.updatedAt : 0
    };
  });
  const prevSig = JSON.stringify(state.tables.map(t => ({ id: t.id, name: t.name, zone: t.zone || 'FLOOR1' })));
  const nextSig = JSON.stringify(nextTables.map(t => ({ id: t.id, name: t.name, zone: t.zone })));
  if (prevSig !== nextSig) {
    state.tables = nextTables;
    if (!state.tables.some(t => t.id === ui.activeTableId) && state.tables[0]) {
      ui.activeTableId = state.tables[0].id;
    }
    return true;
  }
  return false;
}

function applyRemoteTablesSnapshot(sysObj) {
  if (!sysObj || typeof sysObj !== 'object') return false;
  if (Date.now() < localEditLockUntil || dirtyTableIds.size > 0 || tableLayoutDirty) return false;
  let changed = false;
  if (Array.isArray(sysObj.tableLayout2in1)) {
    if (applyRemoteTableLayout(sysObj.tableLayout2in1)) changed = true;
  }
  if (Array.isArray(sysObj.soldOutIds2in1)) {
    const nextSold = sysObj.soldOutIds2in1.map(String);
    const curSold = Array.isArray(state.settings.soldOutIds) ? state.settings.soldOutIds.map(String) : [];
    if (JSON.stringify(nextSold) !== JSON.stringify(curSold)) {
      state.settings.soldOutIds = nextSold;
      changed = true;
    }
  }
  const remoteMap = sysObj.openTables2in1;
  if (remoteMap && typeof remoteMap === 'object') {
    state.tables.forEach(t => {
      if (dirtyTableIds.has(String(t.id))) return;
      const remoteEntry = remoteMap[t.id];
      const remoteItems = remoteEntry && Array.isArray(remoteEntry.items) ? remoteEntry.items : [];
      const remoteDiscVal = remoteEntry ? (parseFloat(remoteEntry.discountVal) || 0) : 0;
      const remoteDiscType = (remoteEntry && remoteEntry.discountType) || 'USD';
      if (
        JSON.stringify(t.items) !== JSON.stringify(remoteItems) ||
        (parseFloat(t.discountVal) || 0) !== remoteDiscVal ||
        (t.discountType || 'USD') !== remoteDiscType
      ) {
        t.items = remoteItems;
        t.discountVal = remoteDiscVal;
        t.discountType = remoteDiscType;
        t.updatedAt = (remoteEntry && remoteEntry.updatedAt) || Date.now();
        changed = true;
      }
    });
  }
  if (changed) {
    saveState(false);
    renderAll();
  }
  return changed;
}

async function pullOpenTablesFromCloud() {
  if (!sb || !navigator.onLine) return;
  if (Date.now() < localEditLockUntil || dirtyTableIds.size > 0 || tableLayoutDirty) return;
  try {
    const { data } = await sbSafe(sb.from('branch_store').select('sys_settings').eq('branch_id', BRANCH_ID).maybeSingle());
    if (data && data.sys_settings) {
      applyRemoteTablesSnapshot(data.sys_settings);
      if (typeof handleIncomingCloudPrintJobs === 'function') {
        handleIncomingCloudPrintJobs(data.sys_settings);
      }
    }
  } catch (_) {}
}

function initSupabaseRealtime() {
  if (!sb || typeof sb.channel !== 'function' || realtimeChannel) return;
  try {
    realtimeChannel = sb
      .channel(`wukong-2in1-rt-${BRANCH_ID}`)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'branch_store',
        filter: `branch_id=eq.${BRANCH_ID}`
      }, (payload) => {
        if (payload && payload.new && payload.new.sys_settings) {
          applyRemoteTablesSnapshot(payload.new.sys_settings);
          if (typeof handleIncomingCloudPrintJobs === 'function') {
            handleIncomingCloudPrintJobs(payload.new.sys_settings);
          }
        }
      })
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'pos_orders',
        filter: `branch_id=eq.${BRANCH_ID}`
      }, () => {
        fetchOnlineOrders(false);
      })
      .subscribe((status) => {
        const wasConnected = realtimeConnected;
        realtimeConnected = (status === 'SUBSCRIBED');
        if (wasConnected !== realtimeConnected) {
          startAdaptiveCloudPolling();
        }
      });
  } catch (e) {
    console.warn('Realtime fallback to polling:', e);
  }
}

// Low-egress adaptive polling: 90s when Realtime is live, 20s fallback when Realtime drops, paused when tab hidden
function startAdaptiveCloudPolling() {
  if (adaptivePollTimer) clearInterval(adaptivePollTimer);
  const intervalMs = realtimeConnected ? 90000 : 20000;
  adaptivePollTimer = setInterval(() => {
    if (document.hidden) return;
    if (navigator.onLine) {
      fetchOnlineOrders(false);
      pullOpenTablesFromCloud();
      flushOfflineSyncQueue(false);
    }
    if (ui.activeTab === 'kitchen') renderKitchen();
  }, intervalMs);
}

// (Unified visibilitychange handler lives in pos_2in1_wukong.html)

// ==================== DYNAMIC ABA / BAKONG KHQR (EMVCo + CRC16) ====================
function generateDynamicKHQR(bakongId, merchantName, amountUsd) {
  const cleanId = String(bakongId || '').trim();
  if (!cleanId) return '';
  const tlv = (t, v) => { const s = String(v); return t + String(s.length).padStart(2, '0') + s; };
  const crc16 = (str) => {
    let crc = 0xFFFF;
    for (let i = 0; i < str.length; i++) {
      crc ^= (str.charCodeAt(i) << 8);
      for (let j = 0; j < 8; j++) crc = ((crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1)) & 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  };
  const numAmt = parseFloat(amountUsd) || 0;
  const rate = state.settings.exchangeRate || 4000;

  if (cleanId.startsWith('000201') && cleanId.length >= 40) {
    const tags = []; let pos = 0; let ok = true;
    while (pos + 4 <= cleanId.length) {
      const tag = cleanId.slice(pos, pos + 2), ls = cleanId.slice(pos + 2, pos + 4);
      if (!/^\d{2}$/.test(ls)) { ok = false; break; }
      const ln = parseInt(ls, 10);
      if (pos + 4 + ln > cleanId.length) { ok = false; break; }
      const val = cleanId.slice(pos + 4, pos + 4 + ln);
      if (tag !== '63') tags.push({ tag, val });
      pos += 4 + ln;
    }
    if (ok && tags.some(t => t.tag === '29' || t.tag === '30')) {
      const currTag = tags.find(t => t.tag === '53');
      const targetCurr = currTag ? currTag.val : '840';
      const isKhr = targetCurr === '116';
      const amtVal = isKhr ? Math.round(numAmt * rate) : numAmt;
      const amtStr = amtVal > 0 ? (isKhr ? String(amtVal) : amtVal.toFixed(2)) : '';
      let payload = ''; let has01 = false, has53 = false;
      tags.filter(t => t.tag !== '54').forEach(t => {
        if (t.tag === '01') { has01 = true; payload += tlv('01', amtStr ? '12' : '11'); }
        else if (t.tag === '53') { has53 = true; payload += tlv('53', targetCurr); if (amtStr) payload += tlv('54', amtStr); }
        else payload += tlv(t.tag, t.val);
      });
      if (!has01) payload = tlv('00', '01') + tlv('01', amtStr ? '12' : '11') + payload.replace(/^000201/, '');
      if (!has53) { payload += tlv('53', targetCurr); if (amtStr) payload += tlv('54', amtStr); }
      payload += '6304';
      return payload + crc16(payload);
    }
  }
  const amtStr = numAmt > 0 ? numAmt.toFixed(2) : '';
  const safeName = String(merchantName || 'WuKong').replace(/[^\x20-\x7E]/g, '').trim().slice(0, 25) || 'WuKong';
  let payload = tlv('00', '01') + tlv('01', amtStr ? '12' : '11') + tlv('29', tlv('00', cleanId)) + tlv('52', '5999') + tlv('53', '840');
  if (amtStr) payload += tlv('54', amtStr);
  payload += tlv('58', 'KH') + tlv('59', safeName) + tlv('60', 'Phnom Penh') + '6304';
  return payload + crc16(payload);
}

// ==================== FULL CLOUD SYNC (PRODUCTS + ORDERS + EXPENSES + OPEN TABLES) ====================
function ensurePendingSyncShape() {
  if (!state.pendingSync || typeof state.pendingSync !== 'object') {
    state.pendingSync = { orders: [], expenses: [], deletedOrderIds: [], deletedExpenseIds: [] };
  }
  if (!Array.isArray(state.pendingSync.orders)) state.pendingSync.orders = [];
  if (!Array.isArray(state.pendingSync.expenses)) state.pendingSync.expenses = [];
  if (!Array.isArray(state.pendingSync.deletedOrderIds)) state.pendingSync.deletedOrderIds = [];
  if (!Array.isArray(state.pendingSync.deletedExpenseIds)) state.pendingSync.deletedExpenseIds = [];
}

function updateNetworkStatusBanner() {
  const banner = document.getElementById('offline-banner');
  if (banner) banner.classList.toggle('hidden', navigator.onLine);
}

async function flushOfflineSyncQueue(notify = false) {
  ensurePendingSyncShape();
  if (!sb || !navigator.onLine) return 0;
  let syncedCount = 0;

  const remainOrders = [];
  for (const ordPayload of state.pendingSync.orders) {
    const { error } = await sbSafe(sb.from('pos_orders').upsert(ordPayload, { onConflict: 'id' }));
    if (error) remainOrders.push(ordPayload);
    else syncedCount++;
  }
  state.pendingSync.orders = remainOrders;

  const remainExps = [];
  for (const expPayload of state.pendingSync.expenses) {
    const { error } = await sbSafe(sb.from('pos_expenses').upsert(expPayload, { onConflict: 'id' }));
    if (error) remainExps.push(expPayload);
    else syncedCount++;
  }
  state.pendingSync.expenses = remainExps;

  const remainDelOrd = [];
  for (const oid of state.pendingSync.deletedOrderIds) {
    const { error } = await sbSafe(sb.from('pos_orders').delete().eq('id', String(oid)).eq('branch_id', BRANCH_ID));
    if (error) remainDelOrd.push(oid);
    else syncedCount++;
  }
  state.pendingSync.deletedOrderIds = remainDelOrd;

  const remainDelExp = [];
  for (const eid of state.pendingSync.deletedExpenseIds) {
    const { error } = await sbSafe(sb.from('pos_expenses').delete().eq('id', String(eid)).eq('branch_id', BRANCH_ID));
    if (error) remainDelExp.push(eid);
    else syncedCount++;
  }
  state.pendingSync.deletedExpenseIds = remainDelExp;

  // Flush any offline-edited open tables so dirtyTableIds never deadlocks after reconnect!
  if (dirtyTableIds.size > 0 || tableLayoutDirty) {
    const pushedTables = await flushDirtyOpenTablesNow();
    if (pushedTables) syncedCount++;
  }

  if (syncedCount > 0) {
    saveState(false);
    if (notify) showToast(`☁️ បានបញ្ជូនទិន្នន័យ Offline (${syncedCount}) ឡើង Cloud ជោគជ័យ!`, 'success');
  }
  return syncedCount;
}

async function syncWuKongCloudData(notify = false) {
  updateNetworkStatusBanner();
  if (sb && navigator.onLine) {
    await flushOfflineSyncQueue(notify);
  }
  const dot = document.getElementById('cloud-status-dot');
  const txt = document.getElementById('cloud-status-text');
  if (!sb || !navigator.onLine) {
    if (dot) dot.className = 'w-2 h-2 rounded-full bg-amber-400';
    if (txt) txt.textContent = `Offline (${BRANCH_ID})`;
    return;
  }
  try {
    const nowDt = new Date();
    const monthStartMs = new Date(nowDt.getFullYear(), nowDt.getMonth(), 1).getTime();
    const syncWindowStartMs = Math.min(monthStartMs, Date.now() - 35 * 24 * 60 * 60 * 1000);
    const [storeRes, prodRes, ordRes, expRes] = await Promise.all([
      sb.from('branch_store').select('shop_info, sys_settings').eq('branch_id', BRANCH_ID).maybeSingle(),
      sb.from('pos_products').select('*').eq('branch_id', BRANCH_ID),
      sb.from('pos_orders')
        .select('id, customer_name, total_amount, status, order_data, note, timestamp')
        .eq('branch_id', BRANCH_ID)
        .eq('status', 'paid')
        .gte('timestamp', syncWindowStartMs)
        .order('timestamp', { ascending: false })
        .limit(2000),
      sb.from('pos_expenses')
        .select('id, category, amount, note, timestamp, date')
        .eq('branch_id', BRANCH_ID)
        .gte('timestamp', syncWindowStartMs)
        .order('timestamp', { ascending: false })
        .limit(1000)
    ]);

    if (storeRes && storeRes.data) {
      const sInfo = storeRes.data.shop_info || {};
      const sSet = storeRes.data.sys_settings || {};
      if (sInfo.shopName) state.settings.shopName = sInfo.shopName;
      if (sInfo.shopAddress) state.settings.address = sInfo.shopAddress;
      if (sInfo.shopPhone) state.settings.phone = sInfo.shopPhone;
      if (sInfo.shopQR) state.settings.shopQR = sInfo.shopQR;
      if (parseFloat(sSet.exchangeRate) > 0) state.settings.exchangeRate = parseFloat(sSet.exchangeRate);
      // Prefer salted SHA-256 hash; migrate legacy plain-text storePin cleanly
      if (typeof sSet.storePinHash2in1 === 'string' && sSet.storePinHash2in1.startsWith('sha256:')) {
        state.settings.adminPinHash = sSet.storePinHash2in1;
        delete state.settings.adminPin;
      } else if (sSet.storePin && typeof AdminAuth !== 'undefined') {
        state.settings.adminPinHash = await AdminAuth.hashPin(String(sSet.storePin));
        delete state.settings.adminPin;
      }
      if (sSet.bakongId || sInfo.bakongId) state.settings.bakongId = String(sSet.bakongId || sInfo.bakongId);
      if (sSet.bakongName || sInfo.bakongName) state.settings.bakongName = String(sSet.bakongName || sInfo.bakongName);
      if (sSet.telegramBotToken) state.settings.telegramToken = sSet.telegramBotToken;
      if (sSet.telegramChatId) state.settings.telegramChatId = sSet.telegramChatId;
      if (sSet.quickNotePresets && typeof sSet.quickNotePresets === 'object') {
        state.settings.quickNotePresets = Object.assign({}, DEFAULT_SETTINGS.quickNotePresets, sSet.quickNotePresets);
      }
      if (Array.isArray(sSet.soldOutIds2in1)) state.settings.soldOutIds = sSet.soldOutIds2in1.map(String);
      if (typeof sSet.enableKhrQuickNotes === 'boolean') state.settings.enableKhrQuickNotes = sSet.enableKhrQuickNotes;
      if (typeof sSet.enableKitchenTimer === 'boolean') state.settings.enableKitchenTimer = sSet.enableKitchenTimer;
      if (typeof sSet.enableItemSplitBill === 'boolean') state.settings.enableItemSplitBill = sSet.enableItemSplitBill;
      if (typeof sSet.browserPrintKotFallback === 'boolean') state.settings.browserPrintKotFallback = sSet.browserPrintKotFallback;
      if (typeof sSet.showReceiptLogo === 'boolean') state.settings.showReceiptLogo = sSet.showReceiptLogo;
      if (typeof sSet.mergeSamePrinter === 'boolean') state.settings.mergeSamePrinter = sSet.mergeSamePrinter;
      if (typeof sSet.mergeCashierWithKitchen === 'boolean') state.settings.mergeCashierWithKitchen = sSet.mergeCashierWithKitchen;
      if (typeof sSet.receiptLogo2in1 === 'string') state.settings.receiptLogo = sSet.receiptLogo2in1;
      if (sSet.bridgeUrl2in1) state.settings.bridgeUrl = String(sSet.bridgeUrl2in1);
      if (sSet.printers2in1 && typeof sSet.printers2in1 === 'object') {
        state.settings.printers = Object.assign({}, state.settings.printers, sSet.printers2in1);
      }
      applyRemoteTablesSnapshot(sSet);
    }

    if (prodRes && Array.isArray(prodRes.data) && prodRes.data.length > 0) {
      const rate = state.settings.exchangeRate || 4000;
      const legacyAddonFixes = [];
      state.menu = prodRes.data.map((p, i) => {
        const cat = String(p.category || 'មីហឹរ').trim() || 'មីហឹរ';
        const isHp = /hotpot|ហតផត/i.test(cat) || p.business_unit === 'HOTPOT';
        const bUnit = p.business_unit || (isHp ? 'HOTPOT' : 'NOODLES');
        const pStation = typeof resolvePrinterStation === 'function'
          ? resolvePrinterStation(cat, p.name, bUnit, p.printer_station, p.id)
          : (p.printer_station || (isHp ? 'HOTPOT' : 'NOODLES'));
        if (String(p.printer_station || '').toUpperCase() === 'SNACKS' && pStation === 'NOODLES') {
          legacyAddonFixes.push(String(p.id));
        }
        let priceUsd = parseFloat(p.price) || 0;
        const priceRiel = parseFloat(p.riel) || 0;
        if (priceUsd >= 500 && priceRiel <= 0) priceUsd = priceUsd / rate;
        else if (priceUsd <= 0 && priceRiel > 0) priceUsd = priceRiel / rate;
        return {
          id: String(p.id || ('wk_' + i)),
          customId: String(p.custom_id || p.id || ''),
          name: String(p.name || ''),
          price: Number(priceUsd.toFixed(2)),
          cost: parseFloat(p.cost) || 0,
          unit: String(p.unit || ''),
          description: String(p.description || ''),
          category: cat,
          businessUnit: bUnit,
          printerStation: pStation,
          stock: parseInt(p.qty, 10) || 0,
          image: String(p.image || '').trim(),
          emoji: resolveEmoji(cat, bUnit)
        };
      });
      if (legacyAddonFixes.length && sb && navigator.onLine) {
        sbSafe(sb.from('pos_products')
          .update({ printer_station: 'NOODLES', updated_at: new Date().toISOString() })
          .eq('branch_id', BRANCH_ID)
          .in('id', legacyAddonFixes));
      }
      if (typeof normalizeStatePrinterStations === 'function') normalizeStatePrinterStations();
    }

    if (ordRes && !ordRes.error && Array.isArray(ordRes.data)) {
      const cloudOrderIds = new Set(ordRes.data.map(r => String(r.id)));
      const pendingOrderIds = new Set((state.pendingSync && Array.isArray(state.pendingSync.orders) ? state.pendingSync.orders : []).map(o => String(o.id)));
      const hitOrderCap = ordRes.data.length >= 2000;
      const byId = new Map();

      // Keep local invoices ONLY if they are outside the fetched window, pending offline upload, or still present on Cloud (removes Voided invoices!)
      state.invoices.forEach(inv => {
        const oid = String(inv.id);
        if (deletedOrderIds.has(oid)) return;
        const invTs = new Date(inv.date).getTime() || 0;
        const inWindow = invTs >= syncWindowStartMs;
        if (!inWindow || hitOrderCap || pendingOrderIds.has(oid) || cloudOrderIds.has(oid)) {
          byId.set(oid, inv);
        }
      });

      ordRes.data.forEach(row => {
        const oid = String(row.id);
        if (deletedOrderIds.has(oid)) return;
        if (!byId.has(oid)) {
          const items = (Array.isArray(row.order_data) ? row.order_data : []).map(it => ({
            ...it,
            qty: Number(it.qty || it.cartQty) || 1,
            price: Number(it.price) || 0,
            addons: Array.isArray(it.addons) ? it.addons : []
          }));
          const noteStr = String(row.note || '');
          const splitMatch = noteStr.match(/Noodles:([\d.]+)\s*\|\s*HotPot:([\d.]+)/i);
          let nSub = 0, hSub = 0;
          if (splitMatch) {
            nSub = parseFloat(splitMatch[1]) || 0;
            hSub = parseFloat(splitMatch[2]) || 0;
          } else {
            items.forEach(it => {
              const qty = Number(it.qty || it.cartQty) || 1;
              const base = Number(it.price) || 0;
              const addonSum = Array.isArray(it.addons)
                ? it.addons.reduce((s, a) => s + ((Number(a.price) || 0) * (Number(a.qty) || 1)), 0)
                : 0;
              const sub = (base + addonSum) * qty;
              const isHp = it.businessUnit === 'HOTPOT' || /hotpot|ហតផត/i.test(String(it.category || it.name || ''));
              if (isHp) hSub += sub; else nSub += sub;
            });
          }
          const tot = Number(row.total_amount) || (nSub + hSub);
          if (nSub + hSub === 0 && tot > 0) nSub = tot;
          const seqMatch = noteStr.match(/Seq:(#\d+)/i);
          byId.set(oid, {
            id: oid,
            dailyNo: seqMatch ? seqMatch[1] : '',
            date: row.timestamp ? new Date(Number(row.timestamp)).toISOString() : new Date().toISOString(),
            tableName: row.customer_name || 'តុអាហារ',
            items,
            noodlesTotal: Number(nSub.toFixed(2)),
            hotpotTotal: Number(hSub.toFixed(2)),
            discount: Math.max(0, Number(((nSub + hSub) - tot).toFixed(2))),
            total: tot,
            paymentMethod: /aba|khqr/i.test(noteStr) ? 'ABA' : 'CASH',
            receivedUsd: tot,
            changeUsd: 0
          });
        }
      });
      state.invoices = Array.from(byId.values()).sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 1500);
    }

    if (expRes && !expRes.error && Array.isArray(expRes.data)) {
      const cloudExpIds = new Set(expRes.data.map(r => String(r.id)));
      const pendingExpIds = new Set((state.pendingSync && Array.isArray(state.pendingSync.expenses) ? state.pendingSync.expenses : []).map(e => String(e.id)));
      const hitExpCap = expRes.data.length >= 1000;
      const expById = new Map();

      state.expenses.forEach(exp => {
        const eid = String(exp.id);
        if (deletedExpenseIds.has(eid)) return;
        const normExpDate = getLocalIsoDate(exp.date);
        const expTs = normExpDate ? (new Date(normExpDate + 'T00:00:00').getTime() || 0) : 0;
        const inWindow = expTs >= syncWindowStartMs;
        if (!inWindow || hitExpCap || pendingExpIds.has(eid) || cloudExpIds.has(eid)) {
          expById.set(eid, exp);
        }
      });

      expRes.data.forEach(row => {
        const eid = String(row.id);
        if (deletedExpenseIds.has(eid)) return;
        if (!expById.has(eid)) {
          const noteStr = String(row.note || '');
          let unit = String(row.category || 'SHARED').toUpperCase();
          if (/\[HOTPOT(?:\|(?:CASH|ABA))?\]|hotpot|ហតផត/i.test(noteStr)) unit = 'HOTPOT';
          else if (/\[NOODLES(?:\|(?:CASH|ABA))?\]|មីហឹរ/i.test(noteStr)) unit = 'NOODLES';
          else if (unit !== 'NOODLES' && unit !== 'HOTPOT') unit = 'SHARED';
          const payMethod = /\|ABA\]|\[ABA\]/i.test(noteStr) ? 'ABA' : 'CASH';
          expById.set(eid, {
            id: eid,
            date: row.date || (row.timestamp ? getLocalIsoDate(new Date(Number(row.timestamp))) : getLocalIsoDate()),
            desc: noteStr.replace(/\s*\[(NOODLES|HOTPOT|SHARED)(?:\|(?:CASH|ABA))?\]\s*$/i, '').trim() || row.category || 'ចំណាយ',
            amount: Number(row.amount) || 0,
            unit,
            payMethod
          });
        }
      });
      state.expenses = Array.from(expById.values()).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 1000);
    }

    saveState(false);
    updateShopBranding();
    renderAll();
    if (dot) dot.className = 'w-2 h-2 rounded-full bg-emerald-400';
    if (txt) txt.textContent = `Cloud: ${BRANCH_ID} (${state.menu.length})`;
    if (notify) showToast(`☁️ Sync ទិន្នន័យសាខា ${BRANCH_ID} ជោគជ័យ!`, 'success');
  } catch (err) {
    console.warn('Cloud sync warning:', err);
    if (dot) dot.className = 'w-2 h-2 rounded-full bg-amber-400';
  }
}

// ==================== ONLINE QR MENU ORDERS (WITH SOUND ALERT) ====================
async function fetchOnlineOrders(notify = false) {
  if (!sb || !navigator.onLine) return;
  try {
    const { data, error } = await sb
      .from('pos_orders')
      .select('*')
      .eq('branch_id', BRANCH_ID)
      .eq('status', 'unpaid')
      .order('timestamp', { ascending: false })
      .limit(30);
    if (!error && Array.isArray(data)) {
      let hasBrandNew = false;
      data.forEach(o => {
        if (!ui.lastOnlineIds.has(String(o.id))) {
          if (ui.lastOnlineIds.size > 0) hasBrandNew = true;
          ui.lastOnlineIds.add(String(o.id));
        }
      });
      ui.onlineOrders = data;
      const cnt = data.length;
      const b1 = document.getElementById('mob-online-badge');
      const b2 = document.getElementById('desk-online-badge');
      if (b1) b1.textContent = cnt;
      if (b2) b2.textContent = cnt;
      if (hasBrandNew) {
        playChimeSound();
        showToast(`🔔 មានភ្ញៀវកុម្ម៉ង់ថ្មីពី QR Menu (${cnt} បុង)!`, 'info');
      } else if (notify) {
        showToast(`🔔 មានការកុម្ម៉ង់ Online រង់ចាំចំនួន ${cnt} បុង`, 'info');
      }
    }
  } catch (_) {}
}

function openOnlineOrdersModal() {
  fetchOnlineOrders(false).then(() => {
    const box = document.getElementById('online-orders-list');
    if (!ui.onlineOrders.length) {
      box.innerHTML = `<div class="text-center py-10 text-cream/45 text-sm">មិនមានការកុម្ម៉ង់ពី QR Menu រង់ចាំទេ</div>`;
    } else {
      box.innerHTML = ui.onlineOrders.map((ord, idx) => {
        const items = Array.isArray(ord.order_data) ? ord.order_data : [];
        return `
          <div class="bg-bgPanel rounded-xl p-3.5 border border-sky-400/25 flex flex-col gap-2">
            <div class="flex items-center justify-between">
              <div>
                <span class="font-bold text-sm text-goldBright">${escHtml(ord.customer_name || 'ភ្ញៀវ Online')}</span>
                <span class="text-xs text-cream/60 ml-2">${escHtml(ord.customer_phone || '')}</span>
              </div>
              <span class="font-bold text-base text-hotpot">${fmtUSD(ord.total_amount)}</span>
            </div>
            <div class="text-xs text-cream/80 space-y-0.5">
              ${items.map(it => `<div>• ${escHtml(it.name)} x${it.qty || it.cartQty || 1} ${it.note ? `<span class="text-gold">(${escHtml(it.note)})</span>` : ''}</div>`).join('')}
            </div>
            <div class="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
              <select id="onl-tbl-${idx}" class="bg-bgCard border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-cream">
                ${state.tables.map(t => `<option value="${escHtml(t.id)}">${escHtml(t.name)}</option>`).join('')}
              </select>
              <button onclick="acceptOnlineOrder(${idx})" class="px-3.5 py-1.5 rounded-lg bg-sky-500 text-bgMain font-bold text-xs hover:bg-sky-400">
                ✅ ទទួលចូលតុ
              </button>
            </div>
          </div>`;
      }).join('');
    }
    openModal('modal-online-orders');
  });
}

async function acceptOnlineOrder(idx) {
  const ord = ui.onlineOrders[idx];
  if (!ord) return;
  const oid = String(ord.id);
  if (ui.acceptingOnlineIds.has(oid)) return;
  ui.acceptingOnlineIds.add(oid);

  // Atomic server-side claim: only ONE cashier can claim an 'unpaid' online order!
  if (sb && navigator.onLine) {
    const { data: claimedRows, error: claimErr } = await sbSafe(
      sb.from('pos_orders')
        .update({ status: 'accepted' })
        .eq('id', oid)
        .eq('branch_id', BRANCH_ID)
        .eq('status', 'unpaid')
        .select('id')
    );
    if (claimErr) {
      ui.acceptingOnlineIds.delete(oid);
      showToast('⚠️ មិនអាចទទួលបុង Online បានទេ — សូមពិនិត្យអ៊ីនធឺណិត!', 'error');
      return;
    }
    if (!Array.isArray(claimedRows) || claimedRows.length === 0) {
      ui.onlineOrders = ui.onlineOrders.filter(o => String(o.id) !== oid);
      const cntNow = ui.onlineOrders.length;
      const b1 = document.getElementById('mob-online-badge');
      const b2 = document.getElementById('desk-online-badge');
      if (b1) b1.textContent = cntNow;
      if (b2) b2.textContent = cntNow;
      closeModal('modal-online-orders');
      ui.acceptingOnlineIds.delete(oid);
      showToast('⚠️ បុង Online នេះត្រូវបានបុគ្គលិកផ្សេងទទួលចូលតុរួចហើយ!', 'info');
      return;
    }
  }

  const targetTblId = document.getElementById(`onl-tbl-${idx}`)?.value || ui.activeTableId;
  const tbl = state.tables.find(t => t.id === targetTblId) || getActiveTable();
  const items = Array.isArray(ord.order_data) ? ord.order_data : [];

  items.forEach(it => {
    const matched = state.menu.find(m => String(m.id) === String(it.id) || m.name === it.name);
    const isHp = matched ? matched.businessUnit === 'HOTPOT' : /hotpot|ហតផត/i.test(String(it.category || it.name || ''));
    tbl.items.push({
      id: matched ? matched.id : String(it.id || 'onl_' + Date.now()),
      name: it.name,
      price: parseFloat(it.price) || (matched ? matched.price : 0),
      category: matched ? matched.category : (it.category || 'មីហឹរ'),
      businessUnit: matched ? matched.businessUnit : (isHp ? 'HOTPOT' : 'NOODLES'),
      printerStation: matched ? (typeof getItemPrinterStation === 'function' ? getItemPrinterStation(matched) : matched.printerStation) : (typeof resolvePrinterStation === 'function' ? resolvePrinterStation(it.category, it.name, isHp ? 'HOTPOT' : 'NOODLES', '', it.id) : (isHp ? 'HOTPOT' : 'NOODLES')),
      qty: parseInt(it.qty || it.cartQty || 1, 10) || 1,
      sentQty: 0,
      note: String(it.note || ''),
      addons: []
    });
  });

  mergeDuplicateCartRows(tbl);
  ui.onlineOrders = ui.onlineOrders.filter(o => String(o.id) !== oid);
  const cnt = ui.onlineOrders.length;
  const b1 = document.getElementById('mob-online-badge');
  const b2 = document.getElementById('desk-online-badge');
  if (b1) b1.textContent = cnt;
  if (b2) b2.textContent = cnt;

  ui.activeTableId = tbl.id;
  saveState(true, tbl.id, false);
  closeModal('modal-online-orders');
  renderAll();
  showToast(`✅ បានទទួលបុង Online ចូល ${tbl.name} រួចរាល់!`, 'success');
  setTimeout(() => ui.acceptingOnlineIds.delete(oid), 2000);
}
