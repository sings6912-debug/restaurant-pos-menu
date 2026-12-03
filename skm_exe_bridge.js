/**
 * skm_exe_bridge.js (v1.1) — Drop-in Plugin សម្រាប់ SKM POS ចាស់របស់អ្នក
 * របៀបដាក់៖ កូពីឯកសារនេះចូល Folder SKM POS រួចបន្ថែម ១ បន្ទាត់ក្នុង index.html មុន </body>៖
 *   <script src="skm_exe_bridge.js"></script>
 *
 * មុខងារ៖
 * 1. ភ្ជាប់ស្វ័យប្រវត្តិជាមួយកម្មវិធី SKM POS Desktop (.exe) តាម window.SKM_DESKTOP
 * 2. បើបើកតាម Chrome/Edge លើកុំព្យូទ័រដដែល ភ្ជាប់តាម Local Bridge (http://127.0.0.1:18181)
 * 3. បាញ់បុងស្ងាត់ទៅ 5 ម៉ាស៊ីនព្រីន៖ cashier, drinks, noodles, snacks, hotpot
 * 4. បង្ហាញប៊ូតុងតូច "🖨️ 5-Printer" ដោយស្វ័យប្រវត្តិពេលបើកក្នុង .EXE ដើម្បីចុចកំណត់ម៉ាស៊ីនព្រីនងាយៗ
 */
(function (global) {
  const BRIDGE_URL = 'http://127.0.0.1:18181';

  async function isDesktopOrBridgeAvailable() {
    if (global.SKM_DESKTOP && global.SKM_DESKTOP.isDesktop) return 'electron';
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 1200);
      const r = await fetch(BRIDGE_URL + '/status', { method: 'GET', signal: ctrl.signal });
      clearTimeout(t);
      if (r.ok) return 'http';
    } catch (_) {}
    return false;
  }

  async function printStation(station, html, options = {}) {
    if (global.SKM_DESKTOP && global.SKM_DESKTOP.printStation) {
      return await global.SKM_DESKTOP.printStation(station, html, options);
    }
    try {
      const res = await fetch(BRIDGE_URL + '/print', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          station,
          html,
          printerName: options.printerName || '',
          copies: options.copies || 1
        })
      });
      return await res.json();
    } catch (err) {
      console.warn('[SKMPrintBridge] Desktop bridge not reachable:', err.message);
      return { ok: false, fallback: true, error: err.message };
    }
  }

  async function printBatch(jobs) {
    if (global.SKM_DESKTOP && global.SKM_DESKTOP.printBatch) {
      return await global.SKM_DESKTOP.printBatch(jobs);
    }
    try {
      const res = await fetch(BRIDGE_URL + '/print-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobs })
      });
      return await res.json();
    } catch (err) {
      return { ok: false, fallback: true, error: err.message };
    }
  }

  function detectStation(item) {
    if (item && item.station) return String(item.station).toLowerCase();
    const text = String(
      (item && (item.printer || item.department || item.category || item.type || item.name)) || ''
    ).toLowerCase();
    if (/drink|tea|coffee|water|soda|juice|milk|beer|ទឹក|ភេសជ្ជៈ|កាហ្វេ|តែ|ស្រាបៀរ/.test(text)) return 'drinks';
    if (/hotpot|hot pot|hot_pot|soup|ស៊ុប|ហត់ផត|ឆ្នាំងភ្លើង/.test(text)) return 'hotpot';
    if (/snack|fry|fried|fries|wing|nugget|នំ|បំពង|សាច់អាំង|សម្រន់|បន្ទាប់បន្សំ/.test(text)) return 'snacks';
    return 'noodles';
  }

  function buildKitchenTicketHtml(stationLabel, order, items) {
    const rows = items.map((it) => `
      <tr>
        <td style="font-size:15px;font-weight:700;padding:3px 0;">${it.qty || it.quantity || 1}x ${it.name || it.title || ''}</td>
      </tr>
      ${it.note || it.remark ? `<tr><td style="font-size:12px;padding-left:14px;padding-bottom:3px;">* ${it.note || it.remark}</td></tr>` : ''}
    `).join('');
    return `
      <div class="center bold" style="font-size:16px;">${stationLabel}</div>
      <div class="center" style="margin-top:2px;">តុ៖ <b>${order.table || order.tableName || 'Takeaway'}</b> ${order.invoiceNo ? '| #' + order.invoiceNo : ''}</div>
      <div class="center" style="font-size:12px;">${new Date().toLocaleString('km-KH')}</div>
      <hr />
      <table>${rows}</table>
      <hr />
    `;
  }

  async function printOrder5Stations(order, receiptHtml = '') {
    const stationNames = {
      drinks: 'ស្ថានីយ៍ភេសជ្ជៈ (DRINKS)',
      noodles: 'ស្ថានីយ៍មីហឹរ (NOODLES)',
      snacks: 'ស្ថានីយ៍នំ (SNACKS)',
      hotpot: 'ស្ថានីយ៍ស៊ុប (HOT POT)'
    };
    const grouped = { drinks: [], noodles: [], snacks: [], hotpot: [] };
    (order && Array.isArray(order.items) ? order.items : []).forEach((it) => {
      const st = detectStation(it);
      if (!grouped[st]) grouped[st] = [];
      grouped[st].push(it);
    });

    const jobs = [];
    if (receiptHtml) {
      jobs.push({ station: 'cashier', html: receiptHtml, copies: 1 });
    }
    Object.keys(grouped).forEach((st) => {
      if (grouped[st].length > 0) {
        jobs.push({
          station: st,
          html: buildKitchenTicketHtml(stationNames[st] || st.toUpperCase(), order || {}, grouped[st]),
          copies: 1
        });
      }
    });

    if (jobs.length === 0) return { ok: true, results: [] };
    const result = await printBatch(jobs);
    if (result && result.fallback && receiptHtml) {
      global.print();
    }
    return result;
  }

  async function printElementSilent(selectorOrEl, station = 'cashier', copies = 1) {
    const el = typeof selectorOrEl === 'string' ? document.querySelector(selectorOrEl) : selectorOrEl;
    if (!el) return { ok: false, error: 'Element not found' };
    const res = await printStation(station, el.innerHTML, { copies });
    if (res && res.fallback) {
      global.print();
    }
    return res;
  }

  function openPrinterSetup() {
    if (global.SKM_DESKTOP && global.SKM_DESKTOP.openSettings) {
      global.SKM_DESKTOP.openSettings();
    } else {
      alert('សូមបើកកម្មវិធី SKM POS (.exe) ហើយចុច Ctrl + Shift + P ដើម្បីកំណត់ម៉ាស៊ីនព្រីន ៥ គ្រឿង។');
    }
  }

  function injectDesktopQuickButton() {
    if (!(global.SKM_DESKTOP && global.SKM_DESKTOP.isDesktop)) return;
    if (document.getElementById('skm-exe-printer-btn')) return;

    const btn = document.createElement('button');
    btn.id = 'skm-exe-printer-btn';
    btn.type = 'button';
    btn.title = 'កំណត់ម៉ាស៊ីនព្រីន ៥ គ្រឿង (Ctrl+Shift+P)';
    btn.textContent = '🖨️ 5-Printer';
    Object.assign(btn.style, {
      position: 'fixed',
      right: '14px',
      bottom: '14px',
      zIndex: '99999',
      background: '#261f1b',
      color: '#e0b07a',
      border: '1px solid #d4a373',
      borderRadius: '999px',
      padding: '7px 13px',
      fontSize: '12px',
      fontWeight: '700',
      cursor: 'pointer',
      boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
      opacity: '0.88'
    });
    btn.addEventListener('mouseenter', () => { btn.style.opacity = '1'; });
    btn.addEventListener('mouseleave', () => { btn.style.opacity = '0.88'; });
    btn.addEventListener('click', openPrinterSetup);
    document.body.appendChild(btn);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectDesktopQuickButton);
  } else {
    injectDesktopQuickButton();
  }

  global.SKMPrintBridge = {
    version: '1.1.0',
    isAvailable: isDesktopOrBridgeAvailable,
    printStation,
    printBatch,
    printOrder5Stations,
    printElementSilent,
    detectStation,
    openPrinterSetup
  };
})(window);
