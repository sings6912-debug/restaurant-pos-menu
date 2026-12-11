/* ==========================================================================
 * SKM POS 2-in-1 (WuKong) — Dedicated Print Module (print_2in1.js v42)
 * --------------------------------------------------------------------------
 * ឯកសារដាច់ដោយឡែកសម្រាប់គ្រប់គ្រងប្រព័ន្ធព្រីនទាំងអស់៖
 *  1. ការកំណត់ក្រដាស 80mm, Logo, និងការរួមបុងជា ១ សន្លឹកពេលប្រើម៉ាស៊ីនព្រីនតែ ១ (PRINT_CONFIG)
 *  2. ការបែងចែកស្ថានីយ៍ម៉ាស៊ីនព្រីនទាំង ៥ (CASHIER, DRINKS, NOODLES, SNACKS, HOTPOT)
 *  3. Local Silent Print Bridge (localhost:9100 / Desktop .exe)
 *  4. Cloud Print Relay (បាញ់បុងពីទូរស័ព្ទបុគ្គលិកទៅម៉ាស៊ីន Cashier PC អូតូ)
 *  5. ទម្រង់វិក្កយបត្រភ្ញៀវ (Logo វូកុង), បុង Check Bill + KHQR, បុងផ្ទះបាយរួម/ដាច់, និងបុងបិទវេន
 * ========================================================================== */

// ==================== 1. PRINT CONFIG (កែតម្រូវរហ័សនៅត្រង់នេះ) ====================
const PRINT_CONFIG = {
  paperWidthMm: 72,              // ទទឹងផ្ទៃព្រីនសម្រាប់ក្រដាស 80mm (72mm ស្អាតមិនកាត់គែម)
  logoWidthPx: 146,              // ទំហំ Logo វូកុងលើក្បាលវិក្កយបត្រ (px)
  mergeSamePrinter: true,        // បើស្ថានីយ៍ផ្ទះបាយច្រើនដាក់ឈ្មោះម៉ាស៊ីនព្រីនដូចគ្នា ➔ រួមចូល ១ សន្លឹកតែមួយ
  mergeCashierWithKitchen: true, // បើ Cashier & ផ្ទះបាយប្រើម៉ាស៊ីនព្រីនដូចគ្នា ➔ រួមចូល ១ សន្លឹក (មានបន្ទាត់កាត់ ✂)
  defaultBridgeUrl: 'http://localhost:9100/print',
  footerThankYou: 'សូមអរគុណ! សូមអញ្ជើញមកម្តងទៀត 🙏'
};

const CLOUD_LOGO_TOKEN = '__WUKONG_LOGO__';

function compressHtmlForCloudRelay(htmlStr) {
  const s = String(htmlStr || '');
  if (!s || typeof DEFAULT_RECEIPT_LOGO !== 'string' || !DEFAULT_RECEIPT_LOGO) return s;
  return s.split(DEFAULT_RECEIPT_LOGO).join(CLOUD_LOGO_TOKEN);
}

function expandHtmlFromCloudRelay(htmlStr) {
  const s = String(htmlStr || '');
  if (!s || !s.includes(CLOUD_LOGO_TOKEN)) return s;
  return s.split(CLOUD_LOGO_TOKEN).join(DEFAULT_RECEIPT_LOGO);
}

function isMergeSamePrinterEnabled() {
  if (typeof state !== 'undefined' && state.settings && typeof state.settings.mergeSamePrinter === 'boolean') {
    return state.settings.mergeSamePrinter;
  }
  return PRINT_CONFIG.mergeSamePrinter !== false;
}

function isMergeCashierWithKitchenEnabled() {
  if (typeof state !== 'undefined' && state.settings && typeof state.settings.mergeCashierWithKitchen === 'boolean') {
    return state.settings.mergeCashierWithKitchen;
  }
  return Boolean(PRINT_CONFIG.mergeCashierWithKitchen);
}

function getNormalizedPrinterName(station, fallbackName = '') {
  const configured = (typeof state !== 'undefined' && state.settings && state.settings.printers && state.settings.printers[station]) || '';
  return String(configured || fallbackName || station || 'DEFAULT').trim();
}

function getPrinterMatchKey(printerName) {
  return String(printerName || '').trim().toLowerCase() || 'default';
}

function groupKitchenTicketsByPrinter(tickets) {
  const mergeOn = isMergeSamePrinterEnabled();
  const map = new Map();
  (Array.isArray(tickets) ? tickets : []).forEach(tk => {
    if (!tk || !Array.isArray(tk.items) || !tk.items.length) return;
    const printerName = getNormalizedPrinterName(tk.station, tk.printerName);
    const key = mergeOn ? getPrinterMatchKey(printerName) : `${tk.station}::${getPrinterMatchKey(printerName)}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        matchKey: getPrinterMatchKey(printerName),
        printerName,
        stations: [],
        tickets: []
      });
    }
    const grp = map.get(key);
    if (!grp.stations.includes(tk.station)) grp.stations.push(tk.station);
    grp.tickets.push({ ...tk, printerName });
  });
  return Array.from(map.values());
}

function buildGroupedKitchenTicketHtml(group) {
  if (!group || !Array.isArray(group.tickets) || !group.tickets.length) return '';
  if (group.tickets.length === 1) {
    return buildSingleKitchenTicketHtml(group.tickets[0]);
  }
  const first = group.tickets[0];
  const isTakeaway = group.tickets.some(t => t.isTakeaway || /takeaway|ខ្ចប់/i.test(String(t.tableName || '')));
  const isAddonRound = group.tickets.some(t => Boolean(t.isAddonRound));
  const stationBanner = group.stations.join(' + ');
  const sectionsHtml = group.tickets.map(tk => {
    const meta = STATION_META[tk.station] || { icon: '🍽️', label: tk.station };
    return `
      <div style="margin-top:6px;">
        <div class="print-dark-banner" style="background:#000; color:#fff; font-size:13px; font-weight:800; padding:2px 6px; margin-bottom:4px;">
          ${meta.icon} ${escHtml(meta.label)}
        </div>
        ${(tk.items || []).map((it, idx) => `
          <div style="padding:4px 0; border-bottom:1px dotted #888;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; font-size:15px; font-weight:800;">
              <span>${idx + 1}. ${escHtml(it.name)}</span>
              <span style="font-size:17px; white-space:nowrap;">× ${it.qty}</span>
            </div>
            ${Array.isArray(it.addons) && it.addons.length ? it.addons.map(a => `<div style="font-size:13.5px; font-weight:800; padding-left:10px; margin-top:2px;">↳ + ${escHtml(a.name)} ×${(Number(a.qty) || 1) * (Number(it.qty) || 1)} ${it.qty > 1 ? `(${a.qty}/ចាន)` : ''}</div>`).join('') : ''}
            ${it.note ? `<div style="font-size:14.5px; font-weight:800; padding-left:10px; margin-top:2px;">★ ${escHtml(it.note)}</div>` : ''}
          </div>
        `).join('')}
      </div>`;
  }).join('');

  return `
    <div style="font-family:'Kantumruy Pro',sans-serif; color:#000;">
      <div style="text-align:center; border:2px solid #000; padding:4px 6px; margin-bottom:6px;">
        <div style="font-size:15px; font-weight:800;">បញ្ជាផ្ទះបាយរួម — ${escHtml(stationBanner)}</div>
        <div style="font-size:11px;">Printer: ${escHtml(group.printerName)}</div>
      </div>
      ${isTakeaway ? '<div class="print-dark-banner" style="text-align:center; background:#000; color:#fff; font-size:15px; font-weight:800; padding:3px; margin-bottom:5px;">🛍️ ខ្ចប់ (TAKEAWAY)</div>' : ''}
      ${isAddonRound ? '<div style="text-align:center; border:2px dashed #000; font-size:14px; font-weight:800; padding:3px; margin-bottom:5px;">⚠️ ហៅថែម (ADD-ON ROUND)</div>' : ''}
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; border-bottom:1.5px solid #000; padding-bottom:4px;">
        <span style="font-size:18px; font-weight:800;">${escHtml(first.tableName)}</span>
        <span style="font-size:12px; font-weight:700;">${escHtml(first.time)}</span>
      </div>
      <div style="padding-bottom:6px; border-bottom:1.5px dashed #000;">
        ${sectionsHtml}
      </div>
    </div>`;
}

function buildCombinedCashierAndKitchenHtml(cashierHtml, kitchenHtml) {
  if (!kitchenHtml) return cashierHtml;
  if (!cashierHtml) return kitchenHtml;
  return `
    <div>
      ${cashierHtml}
      <div style="text-align:center; font-size:11px; font-weight:800; letter-spacing:1px; margin:10px 0 8px 0; padding:4px 0; border-top:1.5px dashed #000; border-bottom:1.5px dashed #000;">
        ✂ ────── ផ្នែកផ្ទះបាយ / KITCHEN ────── ✂
      </div>
      ${kitchenHtml}
    </div>`;
}

function buildInvoiceKitchenTickets(inv) {
  const tickets = [];
  if (!inv || !Array.isArray(inv.items)) return tickets;
  const timeStr = new Date(inv.date).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const isTakeaway = Boolean(inv.isTakeaway) || /takeaway|ខ្ចប់/i.test(String(inv.tableName || ''));
  ['NOODLES', 'HOTPOT', 'SNACKS', 'DRINKS'].forEach(st => {
    const stItems = inv.items.filter(i => getItemPrinterStation(i) === st);
    if (stItems.length) {
      tickets.push({
        id: 'KT-INV-' + String(inv.id || '').slice(-4) + '-' + st.slice(0, 2),
        time: timeStr,
        tableName: inv.tableName,
        isTakeaway,
        isAddonRound: false,
        station: st,
        printerName: getNormalizedPrinterName(st),
        items: stItems
      });
    }
  });
  return tickets;
}

async function dispatchKitchenTicketsToPrinters(createdTickets, { tableName = '', nowTs = Date.now(), silentIfNone = false } = {}) {
  if (!Array.isArray(createdTickets) || !createdTickets.length) return;
  const groups = groupKitchenTicketsByPrinter(createdTickets);

  if (ui.bridgeConnected) {
    for (const grp of groups) {
      await sendToLocalPrintBridge({
        type: 'KITCHEN_TICKET',
        printer: grp.printerName,
        station: grp.stations.join('+'),
        ticket: grp.tickets[0],
        tickets: grp.tickets,
        html: buildGroupedKitchenTicketHtml(grp)
      });
    }
  } else {
    // Relay via Cloud Print Queue so PC Print Host prints grouped by printer automatically!
    const jobId = 'JOB-' + nowTs + '-' + Math.random().toString(36).slice(2, 6);
    processedCloudPrintIds.add(jobId);
    dispatchCloudPrintJob({ jobId, createdAt: nowTs, tableName, tickets: createdTickets });

    if (state.settings.browserPrintKotFallback && !silentIfNone) {
      const combinedHtml = groups.length === 1
        ? buildGroupedKitchenTicketHtml(groups[0])
        : groups.map(grp => `<div class="ticket-page-break">${buildGroupedKitchenTicketHtml(grp)}</div>`).join('');
      printHtmlViaRoot(combinedHtml);
    }
  }
}

async function dispatchCheckoutPrint(invoice, unsentKitchenTickets = []) {
  if (!invoice) return;
  const cashierHtml = buildCashierTicketHtml(invoice, false);
  const cashierPrinter = getNormalizedPrinterName('CASHIER');
  const cashierKey = getPrinterMatchKey(cashierPrinter);
  const mergeWithCashier = isMergeCashierWithKitchenEnabled();
  const kitchenGroups = groupKitchenTicketsByPrinter(unsentKitchenTickets);

  let mergedCashierHtml = cashierHtml;
  const separateGroups = [];
  kitchenGroups.forEach(grp => {
    if (mergeWithCashier && grp.matchKey === cashierKey) {
      mergedCashierHtml = buildCombinedCashierAndKitchenHtml(mergedCashierHtml, buildGroupedKitchenTicketHtml(grp));
    } else {
      separateGroups.push(grp);
    }
  });

  if (!ui.bridgeConnected && isRunningInNativeApp().isElectron) {
    await checkPrintBridge(false);
  }

  if (ui.bridgeConnected) {
    await sendToLocalPrintBridge({
      type: 'CASHIER_RECEIPT',
      printer: cashierPrinter,
      invoice,
      html: mergedCashierHtml
    });
    for (const grp of separateGroups) {
      await sendToLocalPrintBridge({
        type: 'KITCHEN_TICKET',
        printer: grp.printerName,
        station: grp.stations.join('+'),
        ticket: grp.tickets[0],
        tickets: grp.tickets,
        html: buildGroupedKitchenTicketHtml(grp)
      });
    }
    return { defaultStation: 'CASHIER' };
  } else if (isMobileOrApkDevice() && sb && navigator.onLine) {
    const nowTs = Date.now();
    const jobId = 'JOB-CO-' + nowTs + '-' + Math.random().toString(36).slice(2, 6);
    processedCloudPrintIds.add(jobId);
    dispatchCloudPrintJob({
      jobId,
      createdAt: nowTs,
      type: 'CASHIER_RECEIPT',
      station: 'CASHIER',
      tableName: invoice.tableName,
      html: compressHtmlForCloudRelay(cashierHtml),
      tickets: unsentKitchenTickets
    });
    return { defaultStation: 'CASHIER' };
  }
  // PC without Print Bridge: do NOT push ghost jobs to cloud queue; open Receipt Modal on 'ALL' when kitchen tickets exist
  return { defaultStation: unsentKitchenTickets.length ? 'ALL' : 'CASHIER' };
}

const DEFAULT_RECEIPT_LOGO = 'data:image/png;base64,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';

const STATION_META = {
  ALL:     { label: 'បោះពុម្ពទាំងអស់ (All)', icon: '📚' },
  CASHIER: { label: '1. Cashier (80mm)', icon: '🧾' },
  DRINKS:  { label: '2. ម៉ាស៊ីនទឹក (Drinks)', icon: '🥤' },
  NOODLES: { label: '3. ម៉ាស៊ីនមី/គ្រឿងថែម (Noodles)', icon: '🍜' },
  SNACKS:  { label: '4. ម៉ាស៊ីននំ (Snacks)', icon: '🥟' },
  HOTPOT:  { label: '5. ម៉ាស៊ីន Hot Pot', icon: '🍲' }
};

const processedCloudPrintIds = new Set();

// ==================== 2. 5-PRINTER STATION ROUTING ====================
function isSnackItem(cat, name) {
  const c = String(cat || '').trim();
  const n = String(name || '').trim();
  if (/^នំ|គីមប៉ាប់|តាកូយ៉ាគី|takoyaki|kimbap/i.test(n)) return true;
  if (/គ្រឿងថែម|addon|topping/i.test(c)) return false;
  return /^នំ|នំ|snack|cake/i.test(c);
}

function isAddonItem(cat, name, id) {
  const c = String(cat || '').trim();
  const n = String(name || '').trim();
  const idStr = String(id || '').toUpperCase();
  if (isSnackItem(c, n)) return false;
  return idStr.startsWith('WK_ADD_') || /គ្រឿងថែម|addon|topping/i.test(c) || /ថែម/i.test(n);
}

function resolvePrinterStation(cat, name, unit, savedStation, id) {
  const c = String(cat || '').trim();
  const st = String(savedStation || '').trim().toUpperCase();
  const isHp = /hotpot|ហតផត/i.test(c) || unit === 'HOTPOT';
  const isDr = /ភេសជ្ជៈ|drink|beverage/i.test(c);
  const isSnack = isSnackItem(c, name);
  const isAddon = isAddonItem(c, name, id);

  if (isSnack) return 'SNACKS';
  if (isDr) return (st === 'CASHIER') ? 'CASHIER' : 'DRINKS';
  if (isAddon) return (st === 'HOTPOT') ? 'HOTPOT' : 'NOODLES';
  if (st) return st;
  if (isHp) return 'HOTPOT';
  return 'NOODLES';
}

function getItemPrinterStation(it) {
  if (!it) return 'NOODLES';
  const menuRef = state.menu.find(m => String(m.id) === String(it.id) || (it.name && m.name === it.name));
  const cat = it.category || (menuRef && menuRef.category) || '';
  const unit = it.businessUnit || (menuRef && menuRef.businessUnit) || 'NOODLES';
  const savedSt = it.printerStation || (menuRef && menuRef.printerStation) || '';
  return resolvePrinterStation(cat, it.name || (menuRef && menuRef.name) || '', unit, savedSt, it.id);
}

function normalizeStatePrinterStations() {
  let changed = false;
  if (Array.isArray(state.menu)) {
    state.menu.forEach(m => {
      const fixed = resolvePrinterStation(m.category, m.name, m.businessUnit, m.printerStation, m.id);
      if (m.printerStation !== fixed) {
        m.printerStation = fixed;
        changed = true;
      }
    });
  }
  if (Array.isArray(state.tables)) {
    state.tables.forEach(t => {
      if (Array.isArray(t.items)) {
        t.items.forEach(it => {
          const fixed = getItemPrinterStation(it);
          if (it.printerStation !== fixed) {
            it.printerStation = fixed;
            changed = true;
          }
        });
      }
    });
  }
  if (Array.isArray(state.invoices)) {
    state.invoices.forEach(inv => {
      if (Array.isArray(inv.items)) {
        inv.items.forEach(it => {
          const fixed = getItemPrinterStation(it);
          if (it.printerStation !== fixed) {
            it.printerStation = fixed;
            changed = true;
          }
        });
      }
    });
  }
  if (changed) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
  }
}

// ==================== 3. CLOUD PRINT RELAY & KITCHEN KOT TEMPLATE ====================
function isMobileOrApkDevice() {
  const env = isRunningInNativeApp();
  if (env.isElectron) return false;
  return env.isCapacitor || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
}

function relayHtmlToCashierHost({ type, station = 'CASHIER', tableName = '', html: ticketHtml = '', silentToast = false }) {
  if (!ticketHtml || !sb || !navigator.onLine) return false;
  const nowTs = Date.now();
  const jobId = 'JOB-' + nowTs + '-' + Math.random().toString(36).slice(2, 6);
  processedCloudPrintIds.add(jobId);
  dispatchCloudPrintJob({
    jobId,
    createdAt: nowTs,
    type: type || 'CASHIER_RECEIPT',
    station,
    tableName,
    html: compressHtmlForCloudRelay(ticketHtml)
  });
  if (!silentToast) {
    showToast(`☁️ បានបញ្ជូនបុងទៅម៉ាស៊ីន Cashier (${tableName || station}) ដើម្បីព្រីន!`, 'success');
  }
  return true;
}

function dispatchCloudPrintJob(job) {
  if (!sb || !navigator.onLine || !job) return;
  const compactJob = job.html ? { ...job, html: compressHtmlForCloudRelay(job.html) } : job;
  job = compactJob;
  if (typeof enqueueBranchStoreSysUpdate === 'function') {
    enqueueBranchStoreSysUpdate({
      rpcParams: { printJob: job },
      fallbackMutate: (curSys) => {
        const now = Date.now();
        const prevQueue = Array.isArray(curSys.cloudPrintQueue2in1) ? curSys.cloudPrintQueue2in1 : [];
        // Keep max 8 fresh jobs within 90s so sys_settings stays small (low egress) and multi-phone jobs never collide
        const freshQueue = prevQueue
          .filter(j => j && j.jobId && j.jobId !== job.jobId && (!j.createdAt || (now - Number(j.createdAt)) < 90000))
          .slice(-7);
        freshQueue.push(job);
        curSys.cloudPrintQueue2in1 = freshQueue;
        curSys.cloudPrintJob2in1 = job;
        return true;
      }
    });
    return;
  }
  sbSafe(
    sb.from('branch_store').select('sys_settings').eq('branch_id', BRANCH_ID).maybeSingle().then(({ data }) => {
      const curSys = (data && data.sys_settings && typeof data.sys_settings === 'object') ? { ...data.sys_settings } : {};
      const now = Date.now();
      const prevQueue = Array.isArray(curSys.cloudPrintQueue2in1) ? curSys.cloudPrintQueue2in1 : [];
      const freshQueue = prevQueue.filter(j => j && j.jobId && (!j.createdAt || (now - Number(j.createdAt)) < 90000)).slice(-7);
      freshQueue.push(job);
      curSys.cloudPrintQueue2in1 = freshQueue;
      curSys.cloudPrintJob2in1 = job;
      return sbSafe(sb.from('branch_store').upsert({
        branch_id: BRANCH_ID,
        sys_settings: curSys,
        updated_at: new Date().toISOString()
      }, { onConflict: 'branch_id' }));
    })
  );
}

async function handleIncomingCloudPrintJobs(sysObj) {
  if (!sysObj || typeof sysObj !== 'object') return;
  const prefs = getLocalDevicePrefs();
  if (!prefs.isPrintHost) return;
  const jobs = Array.isArray(sysObj.cloudPrintQueue2in1)
    ? sysObj.cloudPrintQueue2in1
    : (sysObj.cloudPrintJob2in1 ? [sysObj.cloudPrintJob2in1] : []);
  const now = Date.now();
  const pendingJobs = jobs.filter(job =>
    job && job.jobId && !processedCloudPrintIds.has(job.jobId) &&
    (!job.createdAt || (now - Number(job.createdAt)) <= 150000)
  );
  if (!pendingJobs.length) return;

  if (!ui.bridgeConnected) {
    await checkPrintBridge(false);
  }
  if (!ui.bridgeConnected) return; // Keep unprocessed so next poll prints once bridge is ready

  let queueUpdated = false;
  const mergeWithCashier = isMergeCashierWithKitchenEnabled();
  for (const job of pendingJobs) {
    processedCloudPrintIds.add(job.jobId);
    const hasHtml = Boolean(job.html);
    const hasTickets = Array.isArray(job.tickets) && job.tickets.length > 0;
    if (hasTickets) {
      job.tickets.forEach(tk => {
        if (!state.kitchenQueue.some(existing => existing.id === tk.id)) {
          state.kitchenQueue.unshift({ ...tk, done: false });
          queueUpdated = true;
        }
      });
    }
    const groups = hasTickets ? groupKitchenTicketsByPrinter(job.tickets) : [];
    const mainPrinter = getNormalizedPrinterName(job.station || 'CASHIER');
    const mainKey = getPrinterMatchKey(mainPrinter);
    let combinedMainHtml = expandHtmlFromCloudRelay(job.html || '');
    const remainingGroups = [];

    if (hasHtml) {
      groups.forEach(grp => {
        if (mergeWithCashier && grp.matchKey === mainKey) {
          combinedMainHtml = buildCombinedCashierAndKitchenHtml(combinedMainHtml, buildGroupedKitchenTicketHtml(grp));
        } else {
          remainingGroups.push(grp);
        }
      });
      await sendToLocalPrintBridge({
        type: job.type || 'CASHIER_RECEIPT',
        printer: mainPrinter,
        html: combinedMainHtml
      });
    } else {
      remainingGroups.push(...groups);
    }

    for (const grp of remainingGroups) {
      await sendToLocalPrintBridge({
        type: 'KITCHEN_TICKET',
        printer: grp.printerName,
        station: grp.stations.join('+'),
        ticket: grp.tickets[0],
        tickets: grp.tickets,
        html: buildGroupedKitchenTicketHtml(grp)
      });
    }

    if (hasHtml || hasTickets) {
      const label = hasHtml && hasTickets ? 'បុងភ្ញៀវ + ផ្ទះបាយ' : (hasTickets ? 'បុងផ្ទះបាយ' : 'បុងភ្ញៀវ');
      showToast(`🖨️ ទទួល${label}ពីទូរស័ព្ទ (${job.tableName || 'Cashier'}) — កំពុងបាញ់ព្រីន!`, 'info');
    }
  }
  if (queueUpdated) {
    saveState(false);
    renderBadges();
    if (ui.activeTab === 'kitchen') renderKitchen();
  }
}

function buildSingleKitchenTicketHtml(tk) {
  const isTakeaway = tk.isTakeaway || /takeaway|ខ្ចប់/i.test(String(tk.tableName || ''));
  const isAddonRound = Boolean(tk.isAddonRound);
  return `
    <div style="font-family:'Kantumruy Pro',sans-serif; color:#000;">
      <div style="text-align:center; border:2px solid #000; padding:4px 6px; margin-bottom:6px;">
        <div style="font-size:15px; font-weight:800;">បញ្ជាផ្ទះបាយ — ${escHtml(tk.station)}</div>
        <div style="font-size:11px;">Printer: ${escHtml(tk.printerName || tk.station)}</div>
      </div>
      ${isTakeaway ? '<div class="print-dark-banner" style="text-align:center; background:#000; color:#fff; font-size:15px; font-weight:800; padding:3px; margin-bottom:5px;">🛍️ ខ្ចប់ (TAKEAWAY)</div>' : ''}
      ${isAddonRound ? '<div style="text-align:center; border:2px dashed #000; font-size:14px; font-weight:800; padding:3px; margin-bottom:5px;">⚠️ ហៅថែម (ADD-ON ROUND)</div>' : ''}
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; border-bottom:1.5px solid #000; padding-bottom:4px;">
        <span style="font-size:18px; font-weight:800;">${escHtml(tk.tableName)}</span>
        <span style="font-size:12px; font-weight:700;">${escHtml(tk.time)}</span>
      </div>
      <div style="padding-bottom:6px; border-bottom:1.5px dashed #000;">
        ${(tk.items || []).map((it, idx) => `
          <div style="padding:5px 0; border-bottom:1px dotted #888;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px; font-size:15px; font-weight:800;">
              <span>${idx + 1}. ${escHtml(it.name)}</span>
              <span style="font-size:17px; white-space:nowrap;">× ${it.qty}</span>
            </div>
            ${Array.isArray(it.addons) && it.addons.length ? it.addons.map(a => `<div style="font-size:13.5px; font-weight:800; padding-left:10px; margin-top:2px;">↳ + ${escHtml(a.name)} ×${(Number(a.qty) || 1) * (Number(it.qty) || 1)} ${it.qty > 1 ? `(${a.qty}/ចាន)` : ''}</div>`).join('') : ''}
            ${it.note ? `<div style="font-size:14.5px; font-weight:800; padding-left:10px; margin-top:2px;">★ ${escHtml(it.note)}</div>` : ''}
          </div>
        `).join('')}
      </div>
    </div>`;
}

async function reprintKitchenTicket(id) {
  const tk = state.kitchenQueue.find(x => x.id === id);
  if (!tk) return;
  const ticketHtml = buildSingleKitchenTicketHtml(tk);
  if (!ui.bridgeConnected && isRunningInNativeApp().isElectron) {
    await checkPrintBridge(false);
  }
  if (ui.bridgeConnected) {
    const r = await sendToLocalPrintBridge({
      type: 'KITCHEN_TICKET',
      station: tk.station,
      printer: state.settings.printers[tk.station] || tk.printerName || tk.station,
      ticket: tk,
      html: ticketHtml
    });
    if (r && r.ok) showToast(`🖨️ បានព្រីនបុងផ្ទះបាយ ${tk.tableName} (${tk.station}) ម្តងទៀតរួចរាល់!`, 'success');
  } else if (isMobileOrApkDevice() && sb && navigator.onLine) {
    relayHtmlToCashierHost({ type: 'KITCHEN_TICKET', station: tk.station, tableName: tk.tableName, html: ticketHtml });
  } else {
    printHtmlViaRoot(ticketHtml);
  }
}

// ==================== 4. RECEIPT, CHECK BILL & 5-PRINTER BRIDGE ====================
// ==================== RECEIPT & 1-CLICK ALL-STATIONS PRINT ====================
function openReceiptModal(invoice, defaultStation = 'CASHIER') {
  ui.activeReceiptInvoice = invoice;
  ui.activeReceiptStation = defaultStation || 'CASHIER';
  renderReceiptModal();
  openModal('modal-receipt');
}

function buildReceiptKhqrBlock(amountUsd) {
  const bId = String(state.settings.bakongId || '').trim();
  const bName = String(state.settings.bakongName || state.settings.shopName || 'WuKong').trim();
  const staticQr = String(state.settings.shopQR || '').trim();
  let qrSrc = '';
  if (bId && amountUsd > 0 && navigator.onLine) {
    const payload = generateDynamicKHQR(bId, bName, amountUsd);
    qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=6&data=${encodeURIComponent(payload)}`;
  } else if (staticQr) {
    qrSrc = staticQr;
  }
  if (!qrSrc) return '';
  const fallbackAttr = staticQr && qrSrc !== staticQr
    ? `onerror="this.onerror=null;this.src='${escHtml(staticQr)}'"`
    : `onerror="this.style.display='none'"`;
  return `
    <div style="text-align:center; margin-top:8px; padding-top:6px; border-top:1px dashed #000;">
      <div style="font-size:11px; font-weight:700; margin-bottom:4px;">ស្កេន ABA / Bakong KHQR ដើម្បីទូទាត់</div>
      <img src="${qrSrc}" alt="KHQR" ${fallbackAttr} style="width:135px; height:135px; margin:0 auto; display:block;" />
      <div style="font-size:10px; margin-top:2px;">${escHtml(bName)} • ${fmtUSD(amountUsd)}</div>
    </div>`;
}

function buildCashierTicketHtml(inv, isDuplicateCopy = false, isCheckBill = false) {
  const dt = new Date(inv.date).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const titleText = isCheckBill
    ? 'បុងពិនិត្យតម្លៃ / CHECK BILL'
    : (isDuplicateCopy ? 'វិក្កយបត្រ (ច្បាប់ចម្លង / COPY)' : 'វិក្កយបត្រ / RECEIPT');
  const seqBadge = inv.dailyNo ? `<span style="font-size:14px; font-weight:800;">${escHtml(inv.dailyNo)}</span> ` : '';
  const showLogo = state.settings.showReceiptLogo !== false;
  const customLogo = String(state.settings.receiptLogo || '').trim();
  const logoSrc = customLogo || DEFAULT_RECEIPT_LOGO;
  const isDefaultWuKongLogo = !customLogo;
  const shopNameStr = String(state.settings.shopName || '').trim();
  const hideDupWuKongName = showLogo && isDefaultWuKongLogo && /wukong|វូកុង|អ៊ូខុង/i.test(shopNameStr);
  const logoBlockHtml = (showLogo && logoSrc)
    ? `<img src="${escHtml(logoSrc)}" alt="WuKong Logo" style="display:block; width:${PRINT_CONFIG.logoWidthPx}px; max-width:68%; height:auto; margin:0 auto 4px auto; object-fit:contain;" />`
    : '';
  const shopTitleHtml = hideDupWuKongName
    ? ''
    : `<div style="font-weight:800; font-size:15px;">${escHtml(shopNameStr)}</div>`;
  return `
    <div style="font-family:'Kantumruy Pro',sans-serif; color:#000;">
      <div style="text-align:center; border-bottom:1.5px dashed #000; padding-bottom:6px; margin-bottom:6px;">
        ${logoBlockHtml}
        ${shopTitleHtml}
        <div style="font-size:11px;">${escHtml(state.settings.address)} • Tel: ${escHtml(state.settings.phone)}</div>
        <div style="font-weight:800; font-size:12.5px; margin-top:3px;">${titleText}</div>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; font-size:11.5px; margin-bottom:6px;">
        <span>${seqBadge}<b>${escHtml(inv.tableName)}</b></span>
        <span>${dt}</span>
      </div>
      <div style="font-size:10.5px; margin-bottom:4px; color:#333;">លេខបុង: #${escHtml(inv.id)}</div>
      <div style="border-top:1.5px dashed #000; border-bottom:1.5px dashed #000; padding:5px 0; margin-bottom:6px;">
        ${inv.items.map(it => {
          const baseSub = (Number(it.price) || 0) * (Number(it.qty) || 1);
          return `
            <div style="display:flex; justify-content:space-between; gap:4px; font-size:12px; font-weight:700; padding:2px 0;">
              <span>${escHtml(it.name)} ×${it.qty}</span>
              <span style="white-space:nowrap;">${fmtUSD(baseSub)}</span>
            </div>
            ${Array.isArray(it.addons) && it.addons.length ? it.addons.map(a => `
              <div style="display:flex; justify-content:space-between; gap:4px; font-size:11px; padding-left:10px;">
                <span>+ ${escHtml(a.name)} ×${(Number(a.qty) || 1) * (Number(it.qty) || 1)}</span>
                <span style="white-space:nowrap;">${fmtUSD((Number(a.price) || 0) * (Number(a.qty) || 1) * (Number(it.qty) || 1))}</span>
              </div>`).join('') : ''}
            ${it.note ? `<div style="font-size:10.5px; padding-left:10px;">- ${escHtml(it.note)}</div>` : ''}
          `;
        }).join('')}
      </div>
      ${inv.discount > 0 ? `<div style="display:flex; justify-content:space-between; font-size:11.5px;"><span>បញ្ចុះតម្លៃ (Discount):</span><span>-${fmtUSD(inv.discount)}</span></div>` : ''}
      <div style="display:flex; justify-content:space-between; font-weight:800; font-size:15px; margin-top:2px;">
        <span>សរុប (TOTAL):</span>
        <span>${fmtUSD(inv.total)}</span>
      </div>
      <div style="display:flex; justify-content:space-between; font-weight:700; font-size:12px; margin-bottom:4px;">
        <span>សរុបជារៀល (KHR):</span>
        <span>${fmtKHR(inv.total)}</span>
      </div>
      ${isCheckBill
        ? buildReceiptKhqrBlock(inv.total)
        : `
          <div style="display:flex; justify-content:space-between; font-size:11.5px;">
            <span>ទូទាត់ (${escHtml(inv.paymentMethod)}):</span>
            <span>${fmtUSD(inv.receivedUsd)}</span>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:11.5px; font-weight:700; border-bottom:1.5px dashed #000; padding-bottom:6px; margin-bottom:6px;">
            <span>ប្រាក់អាប់ (Change):</span>
            <span>${fmtUSD(inv.changeUsd)} (${fmtKHR(inv.changeUsd)})</span>
          </div>
          <div style="text-align:center; font-size:11px; font-weight:600;">${escHtml(PRINT_CONFIG.footerThankYou)}</div>
        `
      }
    </div>`;
}

function openCheckBillPreview() {
  const table = getActiveTable();
  if (!table.items.length) {
    showToast('តុនេះមិនទាន់មានមុខម្ហូបសម្រាប់ពិនិត្យតម្លៃទេ!', 'info');
    return;
  }
  const totals = calcCartTotals(table.items, true);
  const previewInv = {
    id: 'PRE-' + Date.now().toString().slice(-4),
    dailyNo: '',
    date: new Date().toISOString(),
    tableName: table.name,
    items: table.items,
    discount: totals.discount,
    total: totals.total,
    paymentMethod: 'UNPAID',
    receivedUsd: 0,
    changeUsd: 0
  };
  const htmlStr = buildCashierTicketHtml(previewInv, false, true);
  const box = document.getElementById('checkbill-preview-area');
  if (box) box.innerHTML = htmlStr;
  openModal('modal-checkbill');
}

async function printCheckBillNow() {
  const box = document.getElementById('checkbill-preview-area');
  const htmlStr = box ? box.innerHTML : '';
  if (!htmlStr) return;
  const tbl = getActiveTable();
  if (!ui.bridgeConnected && isRunningInNativeApp().isElectron) {
    await checkPrintBridge(false);
  }
  if (ui.bridgeConnected) {
    const r = await sendToLocalPrintBridge({
      type: 'CHECK_BILL',
      printer: state.settings.printers.CASHIER,
      html: htmlStr
    });
    if (r && r.ok) showToast('🧾 បានបាញ់ព្រីនបុងពិនិត្យតម្លៃទៅម៉ាស៊ីន Cashier រួចរាល់!', 'success');
  } else if (isMobileOrApkDevice() && sb && navigator.onLine) {
    relayHtmlToCashierHost({ type: 'CHECK_BILL', station: 'CASHIER', tableName: tbl ? tbl.name : '', html: htmlStr });
  } else {
    printHtmlViaRoot(htmlStr);
  }
}

function buildKitchenStationTicketHtml(inv, st) {
  const stItems = inv.items.filter(i => getItemPrinterStation(i) === st);
  if (!stItems.length) return '';
  return buildSingleKitchenTicketHtml({
    station: st,
    printerName: state.settings.printers[st] || st,
    tableName: inv.tableName,
    isTakeaway: inv.isTakeaway || /takeaway|ខ្ចប់/i.test(String(inv.tableName || '')),
    isAddonRound: false,
    time: new Date(inv.date).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
    items: stItems
  });
}

function renderReceiptModal() {
  const inv = ui.activeReceiptInvoice;
  if (!inv) return;
  const stations = ['ALL', 'CASHIER', 'DRINKS', 'NOODLES', 'SNACKS', 'HOTPOT'];
  document.getElementById('receipt-printer-tabs').innerHTML = stations.map(st => {
    const active = ui.activeReceiptStation === st;
    const count = (st === 'ALL' || st === 'CASHIER') ? inv.items.length : inv.items.filter(i => getItemPrinterStation(i) === st).length;
    return `<button onclick="ui.activeReceiptStation='${st}'; renderReceiptModal();"
      class="px-2.5 py-1.5 rounded-lg whitespace-nowrap font-semibold transition ${active ? 'bg-goldBright text-bgMain' : 'bg-bgPanel text-cream/70 border border-white/10'}">
      ${STATION_META[st].icon} ${st} (${count})
    </button>`;
  }).join('');

  const area = document.getElementById('print-area');
  const st = ui.activeReceiptStation;

  if (st === 'ALL') {
    const cashierHtml = buildCashierTicketHtml(inv, false);
    const cashierKey = getPrinterMatchKey(getNormalizedPrinterName('CASHIER'));
    const mergeWithCashier = isMergeCashierWithKitchenEnabled();
    const groups = groupKitchenTicketsByPrinter(buildInvoiceKitchenTickets(inv));

    let mainSheetHtml = cashierHtml;
    const otherSheets = [];
    groups.forEach(grp => {
      const kHtml = buildGroupedKitchenTicketHtml(grp);
      if (!kHtml) return;
      if (mergeWithCashier && grp.matchKey === cashierKey) {
        mainSheetHtml = buildCombinedCashierAndKitchenHtml(mainSheetHtml, kHtml);
      } else {
        otherSheets.push(kHtml);
      }
    });

    if (!otherSheets.length) {
      area.innerHTML = mainSheetHtml;
    } else {
      const blocks = [mainSheetHtml, ...otherSheets].map(h => `<div class="ticket-page-break">${h}</div>`);
      area.innerHTML = blocks.join('');
    }
  } else if (st === 'CASHIER') {
    area.innerHTML = buildCashierTicketHtml(inv);
  } else {
    const h = buildKitchenStationTicketHtml(inv, st);
    area.innerHTML = h || '<div class="text-center italic py-4">គ្មានមុខម្ហូបសម្រាប់ម៉ាស៊ីននេះទេ</div>';
  }
}

function buildStandalonePrintDoc(innerHtml) {
  const wMm = Number(PRINT_CONFIG.paperWidthMm) || 72;
  const pageW = wMm <= 58 ? 58 : 80;
  return `<!DOCTYPE html>
<html lang="km">
<head>
  <meta charset="UTF-8" />
  <title>WuKong Receipt</title>
  <link href="https://fonts.googleapis.com/css2?family=Kantumruy+Pro:wght@400;600;700;800&display=swap" rel="stylesheet">
  <style>
    @page { size: ${pageW}mm auto; margin: 0mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .print-dark-banner, .print-dark-banner * {
      background: #000000 !important;
      color: #ffffff !important;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      width: ${wMm}mm !important;
      max-width: ${wMm}mm !important;
      height: auto !important;
      min-height: 0 !important;
      background: #ffffff !important;
      color: #000000 !important;
      font-family: 'Kantumruy Pro', 'Khmer OS Battambang', 'Khmer OS Siemreap', 'Leelawadee UI', sans-serif !important;
      font-size: 12px !important;
      line-height: 1.45 !important;
    }
    .print-sheet {
      width: ${wMm}mm;
      padding: 1.5mm 2mm 4mm 2mm;
      background: #ffffff;
    }
    img { max-width: 100%; height: auto; }
    .ticket-page-break {
      page-break-after: always;
      break-after: page;
      padding-bottom: 6mm;
    }
    .ticket-page-break:last-child {
      page-break-after: auto;
      break-after: auto;
      padding-bottom: 0;
    }
  </style>
</head>
<body>
  <div class="print-sheet">${innerHtml || ''}</div>
</body>
</html>`;
}

function buildPlainTextFallback(payload) {
  if (!payload || typeof payload !== 'object') return '';
  if (payload.text) return String(payload.text);
  const lines = [];
  if (payload.invoice) {
    const inv = payload.invoice;
    lines.push(String((state && state.settings && state.settings.shopName) || 'WuKong'));
    lines.push('--------------------------------');
    lines.push(`Table: ${inv.tableName || ''}  ${inv.dailyNo || ''}`);
    lines.push(`Bill:  #${inv.id || ''}`);
    lines.push('--------------------------------');
    (inv.items || []).forEach(it => {
      const sub = (Number(it.price) || 0) * (Number(it.qty) || 1);
      lines.push(`${it.name} x${it.qty}   $${sub.toFixed(2)}`);
      if (Array.isArray(it.addons)) {
        it.addons.forEach(a => lines.push(`  + ${a.name} x${(Number(a.qty) || 1) * (Number(it.qty) || 1)}`));
      }
      if (it.note) lines.push(`  * ${it.note}`);
    });
    lines.push('--------------------------------');
    lines.push(`TOTAL: $${(Number(inv.total) || 0).toFixed(2)}`);
    lines.push('Thank you!');
    return lines.join('\n');
  }
  if (payload.ticket || (Array.isArray(payload.tickets) && payload.tickets.length)) {
    const list = Array.isArray(payload.tickets) && payload.tickets.length ? payload.tickets : [payload.ticket];
    lines.push(`KITCHEN: ${payload.station || list[0].station || ''}`);
    lines.push(`Table: ${list[0].tableName || ''} (${list[0].time || ''})`);
    lines.push('--------------------------------');
    list.forEach(tk => {
      lines.push(`[${tk.station}]`);
      (tk.items || []).forEach((it, idx) => {
        lines.push(`${idx + 1}. ${it.name} x${it.qty}`);
        if (Array.isArray(it.addons)) it.addons.forEach(a => lines.push(`   + ${a.name} x${a.qty}`));
        if (it.note) lines.push(`   * ${it.note}`);
      });
    });
    return lines.join('\n');
  }
  return '';
}

function printHtmlViaRoot(innerHtml) {
  const htmlContent = String(innerHtml || '').trim();
  if (!htmlContent) {
    if (typeof showToast === 'function') showToast('⚠️ គ្មានទិន្នន័យសម្រាប់ព្រីនទេ!', 'error');
    return;
  }

  // Remove any stale print iframe
  const oldFrame = document.getElementById('skm-isolated-print-frame');
  if (oldFrame) oldFrame.remove();

  // Isolated iframe completely avoids Tailwind dark-mode / min-h-screen / flex blank-page bugs on 80mm thermal printers!
  const iframe = document.createElement('iframe');
  iframe.id = 'skm-isolated-print-frame';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '80mm';
  iframe.style.height = '1px';
  iframe.style.opacity = '0.01';
  iframe.style.border = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || (iframe.contentWindow && iframe.contentWindow.document);
  if (!doc || !iframe.contentWindow) {
    // Ultimate fallback to dedicated root
    const root = document.getElementById('dedicated-print-root');
    if (root) {
      root.classList.remove('hidden');
      root.innerHTML = htmlContent;
    }
    setTimeout(() => window.print(), 120);
    return;
  }

  doc.open();
  doc.write(buildStandalonePrintDoc(htmlContent));
  doc.close();

  const cleanupFrame = () => {
    try {
      if (iframe && iframe.parentNode) iframe.parentNode.removeChild(iframe);
    } catch (_) {}
  };

  let cleanedUp = false;
  const safeCleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    cleanupFrame();
  };

  const triggerIframePrint = () => {
    // Clean up ONLY on iframe afterprint (never attach leaking listeners to parent window!)
    try {
      iframe.contentWindow.addEventListener('afterprint', safeCleanup, { once: true });
    } catch (_) {}
    // Long safety GC fallback (5 minutes) in case browser never fires afterprint
    setTimeout(safeCleanup, 300000);
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (_) {
      window.print();
    }
  };

  // Wait for BOTH Khmer webfont (max 600ms) AND embedded Logo/KHQR images (max 900ms) before printing
  const fontReadyPromise = (doc.fonts && doc.fonts.ready)
    ? Promise.race([doc.fonts.ready.catch(() => {}), new Promise(r => setTimeout(r, 600))])
    : Promise.resolve();

  const imgs = Array.from(doc.querySelectorAll('img'));
  const imgsReadyPromise = !imgs.length
    ? Promise.resolve()
    : Promise.race([
        Promise.all(imgs.map(img => img.complete ? Promise.resolve() : new Promise(res => {
          img.onload = res;
          img.onerror = res;
        }))),
        new Promise(r => setTimeout(r, 900))
      ]);

  Promise.all([fontReadyPromise, imgsReadyPromise]).then(() => {
    setTimeout(triggerIframePrint, 100);
  });
}

async function printAllStationsOneClick() {
  ui.activeReceiptStation = 'ALL';
  renderReceiptModal();
  const inv = ui.activeReceiptInvoice;
  if (!ui.bridgeConnected && isRunningInNativeApp().isElectron) {
    await checkPrintBridge(false);
  }
  const relayTickets = buildInvoiceKitchenTickets(inv);
  if (ui.bridgeConnected && inv) {
    const cashierPrinter = getNormalizedPrinterName('CASHIER');
    const cashierKey = getPrinterMatchKey(cashierPrinter);
    const mergeWithCashier = isMergeCashierWithKitchenEnabled();
    const groups = groupKitchenTicketsByPrinter(relayTickets);

    let mainHtml = buildCashierTicketHtml(inv, false);
    const separateGroups = [];
    groups.forEach(grp => {
      if (mergeWithCashier && grp.matchKey === cashierKey) {
        mainHtml = buildCombinedCashierAndKitchenHtml(mainHtml, buildGroupedKitchenTicketHtml(grp));
      } else {
        separateGroups.push(grp);
      }
    });

    let okCount = 0;
    const r1 = await sendToLocalPrintBridge({
      type: 'CASHIER_RECEIPT',
      printer: cashierPrinter,
      invoice: inv,
      html: mainHtml
    });
    if (r1 && r1.ok) okCount++;
    for (const grp of separateGroups) {
      const rk = await sendToLocalPrintBridge({
        type: 'KITCHEN_TICKET',
        station: grp.stations.join('+'),
        printer: grp.printerName,
        invoice: inv,
        tickets: grp.tickets,
        html: buildGroupedKitchenTicketHtml(grp)
      });
      if (rk && rk.ok) okCount++;
    }
    if (okCount > 0) showToast(`🖨️ បានបាញ់ព្រីនបុងជោគជ័យ (${okCount} សន្លឹក)!`, 'success');
  } else if (inv && isMobileOrApkDevice() && sb && navigator.onLine) {
    const nowTs = Date.now();
    const jobId = 'JOB-ALL-' + nowTs + '-' + Math.random().toString(36).slice(2, 5);
    processedCloudPrintIds.add(jobId);
    dispatchCloudPrintJob({
      jobId,
      createdAt: nowTs,
      type: 'CASHIER_RECEIPT',
      station: 'CASHIER',
      tableName: inv.tableName,
      html: compressHtmlForCloudRelay(buildCashierTicketHtml(inv, false)),
      tickets: relayTickets
    });
    showToast('☁️ បានបញ្ជូនបុងទាំងអស់ទៅម៉ាស៊ីន Cashier ដើម្បីព្រីន!', 'success');
  } else {
    const area = document.getElementById('print-area');
    printHtmlViaRoot(area ? area.innerHTML : '');
  }
}

async function printCustomerCopyTicket() {
  const inv = ui.activeReceiptInvoice;
  if (!inv) return;
  ui.activeReceiptStation = 'CASHIER';
  renderReceiptModal();
  const copyHtml = buildCashierTicketHtml(inv, true);
  const area = document.getElementById('print-area');
  if (area) area.innerHTML = copyHtml;
  if (!ui.bridgeConnected && isRunningInNativeApp().isElectron) {
    await checkPrintBridge(false);
  }
  if (ui.bridgeConnected) {
    const r = await sendToLocalPrintBridge({
      type: 'CASHIER_RECEIPT',
      copy: true,
      printer: state.settings.printers.CASHIER,
      invoice: inv,
      html: copyHtml
    });
    if (r && r.ok) showToast('📄 បានព្រីនបុងភ្ញៀវ ១ សន្លឹកទៀត (Copy) រួចរាល់!', 'success');
  } else if (isMobileOrApkDevice() && sb && navigator.onLine) {
    relayHtmlToCashierHost({ type: 'CASHIER_RECEIPT', station: 'CASHIER', tableName: inv.tableName, html: copyHtml });
  } else {
    printHtmlViaRoot(copyHtml);
  }
}

function openRecentReceiptsModal() {
  const inp = document.getElementById('recent-rec-search');
  if (inp) inp.value = '';
  renderRecentReceiptsList();
  openModal('modal-recent-receipts');
}

function renderRecentReceiptsList() {
  const q = (document.getElementById('recent-rec-search')?.value || '').toLowerCase().trim();
  const list = state.invoices.filter(inv => {
    if (!q) return true;
    return String(inv.id || '').toLowerCase().includes(q) || String(inv.dailyNo || '').toLowerCase().includes(q) || String(inv.tableName || '').toLowerCase().includes(q);
  }).slice(0, 40);

  const box = document.getElementById('recent-receipts-list');
  if (!box) return;
  if (!list.length) {
    box.innerHTML = `<div class="text-center py-10 text-cream/45 text-sm">មិនទាន់មានវិក្កយបត្រទេ</div>`;
    return;
  }
  box.innerHTML = list.map(inv => {
    const dt = new Date(inv.date).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const itemSummary = (inv.items || []).map(i => `${i.name} x${i.qty}`).join(', ');
    return `
      <div class="bg-bgPanel rounded-xl p-3 border border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            ${inv.dailyNo ? `<span class="px-1.5 py-0.5 rounded bg-goldBright/20 text-goldBright font-extrabold text-[11px]">${escHtml(inv.dailyNo)}</span>` : ''}<span class="font-mono font-bold text-xs text-gold">${escHtml(inv.id)}</span>
            <span class="text-xs font-bold text-cream">${escHtml(inv.tableName)}</span>
            <span class="text-[11px] text-cream/50">${dt}</span>
          </div>
          <div class="text-[11px] text-cream/65 truncate mt-0.5">${escHtml(itemSummary)}</div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <span class="font-extrabold text-sm text-goldBright mr-1">${fmtUSD(inv.total)}</span>
          <button onclick="closeModal('modal-recent-receipts'); reprintInvoice('${escJs(inv.id)}');"
            class="px-2.5 py-1.5 rounded-lg bg-bgCard border border-white/15 text-xs text-cream hover:border-gold">
            👁️ មើល
          </button>
          <button onclick="reprintCopyById('${escJs(inv.id)}')"
            class="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-bold text-xs hover:bg-emerald-500/30">
            🖨️ ព្រីន ១ សន្លឹកទៀត
          </button>
        </div>
      </div>`;
  }).join('');
}

function reprintCopyById(id) {
  const inv = state.invoices.find(x => x.id === id);
  if (!inv) return;
  closeModal('modal-recent-receipts');
  openReceiptModal(inv);
  setTimeout(() => printCustomerCopyTicket(), 120);
}

async function printActiveTicket() {
  const inv = ui.activeReceiptInvoice;
  if (ui.activeReceiptStation === 'ALL') {
    printAllStationsOneClick();
    return;
  }
  const st = ui.activeReceiptStation;
  const ticketHtml = inv
    ? (st === 'CASHIER' ? buildCashierTicketHtml(inv, false) : buildKitchenStationTicketHtml(inv, st))
    : '';
  if (!ticketHtml) {
    showToast('គ្មានមុខម្ហូបសម្រាប់ម៉ាស៊ីននេះទេ!', 'info');
    return;
  }
  if (!ui.bridgeConnected && isRunningInNativeApp().isElectron) {
    await checkPrintBridge(false);
  }
  if (ui.bridgeConnected && inv) {
    const r = await sendToLocalPrintBridge({
      type: st === 'CASHIER' ? 'CASHIER_RECEIPT' : 'KITCHEN_TICKET',
      station: st,
      printer: state.settings.printers[st],
      invoice: inv,
      html: ticketHtml
    });
    if (r && r.ok) showToast(`🖨️ បានព្រីនទៅម៉ាស៊ីន ${state.settings.printers[st]} រួចរាល់!`, 'success');
  } else if (inv && isMobileOrApkDevice() && sb && navigator.onLine) {
    relayHtmlToCashierHost({
      type: st === 'CASHIER' ? 'CASHIER_RECEIPT' : 'KITCHEN_TICKET',
      station: st,
      tableName: inv.tableName,
      html: ticketHtml
    });
  } else {
    const area = document.getElementById('print-area');
    printHtmlViaRoot(area ? area.innerHTML : '');
  }
}

// ==================== LOCAL SILENT PRINT BRIDGE ====================
function isRunningInNativeApp() {
  const ua = navigator.userAgent || '';
  const isLocalLoopback = (location.hostname === '127.0.0.1' || location.hostname === 'localhost') && Boolean(location.port);
  const isElectron = ua.includes('Electron') || isLocalLoopback;
  const isCapacitor = Boolean(window.Capacitor);
  const isStandalone = Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  return { isElectron, isCapacitor, isStandalone, any: isElectron || isCapacitor || isStandalone };
}

function isMixedContentBridgeUrl(urlStr) {
  if (location.protocol !== 'https:') return false;
  try {
    const u = new URL(urlStr);
    const isLocal = (u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '::1');
    return u.protocol === 'http:' && !isLocal;
  } catch (_) {
    return false;
  }
}

function getBridgeBaseUrl() {
  if ((location.hostname === '127.0.0.1' || location.hostname === 'localhost') && location.port) {
    return location.origin;
  }
  const raw = String(state.settings.bridgeUrl || PRINT_CONFIG.defaultBridgeUrl).trim();
  return raw.replace(/\/print\/?$/i, '');
}

async function loadInstalledPrinters(notify = false) {
  const base = getBridgeBaseUrl();
  try {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 1800);
    const res = await fetch(`${base}/printers`, { signal: ctrl.signal });
    if (!res.ok) throw new Error('Unavailable');
    const data = await res.json();
    const printers = Array.isArray(data.printers) ? data.printers : [];
    const dl = document.getElementById('detected-printers-list');
    if (dl) {
      dl.innerHTML = printers.map(p => `<option value="${escHtml(p.name || p)}"></option>`).join('');
    }
    const bar = document.getElementById('detected-printers-bar');
    if (bar) {
      if (printers.length) {
        bar.classList.remove('hidden');
        bar.innerHTML = `<div class="font-bold text-sky-300 mb-1">✅ រកឃើញម៉ាស៊ីនព្រីនក្នុង Windows (${printers.length}):</div>
          <div class="flex flex-wrap gap-1">${printers.map(p => {
            const nm = p.name || p;
            return `<span class="px-2 py-0.5 rounded bg-bgCard border border-white/10 text-cream">${escHtml(nm)}</span>`;
          }).join('')}</div>`;
      } else {
        bar.classList.add('hidden');
      }
    }
    if (notify) showToast(`🖨️ រកឃើញម៉ាស៊ីនព្រីន ${printers.length} គ្រឿង — អាចចុចរើសក្នុងប្រអប់ខាងក្រោមបាន!`, 'success');
  } catch (_) {
    if (notify) showToast('ℹ️ មុខងារស្កេនម៉ាស៊ីនព្រីនអូតូ ដំណើរការក្នុង Desktop App (.exe) ឬពេលបើក Print Bridge', 'info');
  }
}

async function checkPrintBridge(notify = false) {
  const url = ((location.hostname === '127.0.0.1' || location.hostname === 'localhost') && location.port)
    ? `${location.origin}/print`
    : (state.settings.bridgeUrl || PRINT_CONFIG.defaultBridgeUrl);
  if (isMixedContentBridgeUrl(url)) {
    ui.bridgeConnected = false;
    const dot = document.getElementById('bridge-status-dot');
    const mobDot = document.getElementById('mobile-bridge-dot');
    const txt = document.getElementById('bridge-status-text');
    if (dot) dot.className = 'w-2 h-2 rounded-full bg-red-400';
    if (mobDot) mobDot.className = 'w-2.5 h-2.5 rounded-full bg-red-400';
    if (txt) txt.textContent = 'Print: HTTPS Blocked';
    if (notify) {
      showToast('⚠️ ទំព័រ HTTPS មិនអនុញ្ញាតឱ្យភ្ជាប់ http://IP ក្នុង LAN ទេ! សូមប្រើ http://localhost:9100/print លើ PC Cashier ហើយបើក PC Print Host Mode សម្រាប់ទូរស័ព្ទ។', 'error');
    }
    return;
  }
  try {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 1200);
    const res = await fetch(url, { method: 'OPTIONS', signal: ctrl.signal });
    ui.bridgeConnected = res.ok || res.status === 204 || res.status === 405;
  } catch (e) {
    ui.bridgeConnected = false;
  }
  const dot = document.getElementById('bridge-status-dot');
  const mobDot = document.getElementById('mobile-bridge-dot');
  const txt = document.getElementById('bridge-status-text');
  if (ui.bridgeConnected) {
    dot.className = 'w-2 h-2 rounded-full bg-hotpot';
    mobDot.className = 'w-2.5 h-2.5 rounded-full bg-hotpot';
    txt.textContent = 'Print: Connected';
  } else {
    dot.className = 'w-2 h-2 rounded-full bg-amber-400';
    mobDot.className = 'w-2.5 h-2.5 rounded-full bg-amber-400';
    txt.textContent = 'Print: Simulation';
  }
  if (notify) showToast(ui.bridgeConnected ? '✅ Print Bridge Connected!' : 'ℹ️ Print Bridge មិនទាន់បើក (ប្រើ Browser Print)', ui.bridgeConnected ? 'success' : 'info');
}

async function sendToLocalPrintBridge(payload) {
  if (!ui.bridgeConnected && isRunningInNativeApp().isElectron) {
    await checkPrintBridge(false);
  }
  if (!ui.bridgeConnected) return { ok: false, error: 'Print Bridge មិនទាន់ភ្ជាប់' };
  try {
    const url = ((location.hostname === '127.0.0.1' || location.hostname === 'localhost') && location.port)
      ? `${location.origin}/print`
      : (state.settings.bridgeUrl || PRINT_CONFIG.defaultBridgeUrl);
    const wMm = Number(PRINT_CONFIG.paperWidthMm) || 72;
    const rawHtml = payload && payload.html ? String(payload.html) : '';
    const enrichedPayload = {
      ...payload,
      paperWidthMm: wMm,
      html: rawHtml
        ? `<div style="background:#ffffff;color:#000000;width:${wMm}mm;max-width:${wMm}mm;margin:0;padding:1.5mm 2mm;font-family:'Kantumruy Pro','Khmer OS Battambang',sans-serif;">${rawHtml}</div>`
        : '',
      fullHtml: rawHtml ? buildStandalonePrintDoc(rawHtml) : '',
      text: buildPlainTextFallback(payload)
    };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(enrichedPayload)
    });
    let data = { ok: res.ok };
    try { data = await res.json(); } catch (_) {}
    if (!res.ok || data.ok === false) {
      const errMsg = data.error || `បរាជ័យព្រីនទៅ ${payload.printer || 'Printer'}`;
      showToast(`⚠️ ${errMsg}`, 'error');
      return { ok: false, error: errMsg };
    }
    return { ok: true, data };
  } catch (e) {
    ui.bridgeConnected = false;
    showToast('⚠️ ដាច់ការភ្ជាប់ Print Bridge — សូមពិនិត្យម៉ាស៊ីន Cashier!', 'error');
    return { ok: false, error: e.message || 'Network error' };
  }
}

async function testAll5Printers() {
  if (!ui.bridgeConnected) {
    await checkPrintBridge(false);
  }
  if (!ui.bridgeConnected) {
    const sampleHtml = `
      <div style="font-family:'Kantumruy Pro',sans-serif; text-align:center; padding:6px 0; color:#000;">
        <div class="print-dark-banner" style="background:#000; color:#fff; padding:4px; font-size:14px; font-weight:800;">TEST PRINT — 80mm THERMAL</div>
        <div style="font-size:15px; font-weight:800; margin-top:6px;">${escHtml(state.settings.shopName)}</div>
        <div style="font-size:12px; margin-top:4px;">តេស្តអក្សរខ្មែរ Unicode ✓ • មីហឹរ + Hot Pot</div>
        <div style="border-top:2px solid #000; border-bottom:2px solid #000; margin:6px 0; padding:4px; font-size:13px; font-weight:800;">
          បើឃើញអក្សរខ្មៅច្បាស់នេះ = ម៉ាស៊ីនព្រីនដើរ 100%!
        </div>
        <div style="font-size:11px;">${new Date().toLocaleString('en-GB')}</div>
      </div>`;
    showToast('🖨️ កំពុងបើក Browser Test Print (Print Bridge មិនទាន់ភ្ជាប់)', 'info');
    printHtmlViaRoot(sampleHtml);
    return;
  }
  const entries = Object.entries(state.settings.printers);
  let okCount = 0;
  const failed = [];
  for (const [st, name] of entries) {
    const testHtml = `
      <div style="font-family:'Kantumruy Pro',sans-serif; text-align:center; padding:6px 0;">
        <div style="font-size:15px; font-weight:800;">${escHtml(state.settings.shopName)}</div>
        <div style="font-size:13px; font-weight:700; border:1.5px solid #000; padding:4px; margin:6px 0;">TEST PRINT — ${escHtml(st)}</div>
        <div style="font-size:12px;">ម៉ាស៊ីនព្រីន៖ <b>${escHtml(name || 'Default')}</b></div>
        <div style="font-size:11px; margin-top:4px;">អក្សរខ្មែរ Unicode 80mm ✓ • ${new Date().toLocaleTimeString('en-GB')}</div>
      </div>`;
    const r = await sendToLocalPrintBridge({ type: 'TEST_PRINT', station: st, printer: name, html: testHtml });
    if (r && r.ok) okCount++;
    else failed.push(`${st} (${name || 'Default'})`);
  }
  if (!failed.length) {
    showToast(`✅ តេស្តព្រីនជោគជ័យទាំង ${okCount} ស្ថានីយ៍!`, 'success');
  } else {
    showToast(`⚠️ ព្រីនបាន ${okCount}/${entries.length} • មិនឃើញ៖ ${failed.join(', ')}`, 'error');
  }
}

// ==================== 5. SHIFT CLOSE 80MM PRINT ====================
async function printShiftCloseReceipt() {
  const text = document.getElementById('shift-report-text')?.value || '';
  const shiftHtml = `<pre style="white-space:pre-wrap; word-break:break-word; font-family:'Kantumruy Pro', 'Khmer OS Siemreap', sans-serif; font-size:11.5px; line-height:1.5; margin:0; color:#000;">${escHtml(text)}</pre>`;
  if (!ui.bridgeConnected && isRunningInNativeApp().isElectron) {
    await checkPrintBridge(false);
  }
  if (ui.bridgeConnected) {
    const r = await sendToLocalPrintBridge({
      type: 'SHIFT_REPORT',
      printer: state.settings.printers.CASHIER,
      text,
      html: shiftHtml
    });
    if (r && r.ok) showToast('🖨️ បានបាញ់ព្រីនបុងបិទវេនទៅម៉ាស៊ីន Cashier រួចរាល់!', 'success');
  } else if (isMobileOrApkDevice() && sb && navigator.onLine) {
    relayHtmlToCashierHost({ type: 'SHIFT_REPORT', station: 'CASHIER', tableName: 'បិទវេនប្រចាំថ្ងៃ', html: shiftHtml });
  } else {
    printHtmlViaRoot(shiftHtml);
  }
}

// ==================== 6. RECEIPT LOGO UPLOAD & RESET ====================
async function handleReceiptLogoUpload(ev) {
  const file = ev.target && ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  showToast('⏳ កំពុងបម្លែង Logo វិក្កយបត្រ (ខ្មៅ-ស)...', 'info');
  try {
    const srcUrl = await readBlobAsDataURL(file);
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image'));
      el.src = srcUrl;
    });
    const maxW = 360;
    const scale = Math.min(1, maxW / img.width);
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    // Convert to crisp high-contrast grayscale for 80mm thermal printer
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = gray >= 225 ? 255 : (gray <= 95 ? 0 : Math.round((gray - 95) * (255 / 130)));
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    ctx.putImageData(imgData, 0, 0);
    const dataUrl = canvas.toDataURL('image/png');
    let finalUrl = dataUrl;
    if (sb && navigator.onLine) {
      const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
      if (blob) {
        const path = `products/${BRANCH_ID}_receipt_logo_${Date.now()}.png`;
        const { error: upErr } = await sb.storage.from('shop_assets').upload(path, blob, { upsert: true, contentType: 'image/png', cacheControl: '31536000' });
        if (!upErr) {
          const { data: pub } = sb.storage.from('shop_assets').getPublicUrl(path);
          if (pub && pub.publicUrl) finalUrl = pub.publicUrl;
        }
      }
    }
    state.settings.receiptLogo = finalUrl;
    state.settings.showReceiptLogo = true;
    saveState(false);
    pushAllSettingsToCloud();
    renderSettings();
    showToast('✅ បានប្តូរ Logo ក្បាលវិក្កយបត្ររួចរាល់!', 'success');
  } catch (_) {
    showToast('⚠️ មិនអាចអានរូប Logo នេះបានទេ!', 'error');
  }
}

function resetDefaultReceiptLogo() {
  state.settings.receiptLogo = '';
  state.settings.showReceiptLogo = true;
  saveState(false);
  pushAllSettingsToCloud();
  renderSettings();
  showToast('🔄 បានកំណត់ Logo វូកុងដើមឡើងវិញ!', 'success');
}
