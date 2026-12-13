/**
 * WuKong POS Pro Suite v50.0 (Decoupled All-in-One Plugin)
 * Compatible with pos_2in1_wukong.html (v49+) & WuKong Desktop App (v3.4+)
 *
 * Modules included:
 * 1. Hot Pot 2-Step Mandatory Picker (Meat -> 3 Noodle Types + Exact Prices + Hot Pot Add-ons)
 * 2. Smart 2-Unit Menu Installer (Noodles vs Hot Pot, Dumplings -> Snacks Printer / Hot Pot Acc, Drinks -> Drinks Printer / Split Acc)
 * 3. Enhanced Khmer Quick Modifiers (សុទ្ធ / អត់ / ខ្ចប់ឆៅ-ឆ្អិន)
 * 4. Boxed Kitchen Ticket Formatter (ចែកដាច់ក្រឡោនៗ) + Automatic Strikethrough VOID Ticket (❌ លុបចោល) with Admin PIN Keypad
 * 5. Table Pro Tools (តំបន់តុ ជាន់ក្រោម/ជាន់លើ/ខ្ចប់ MV + ផ្គួបតុ Join + ប្តូរតុ Change + បំបែកបុង Split Bill)
 * 6. Excel-Style Daily Closing Report (លុយខ្មែរ, ដុល្លារ, ABA $, ABA KHMER, Total, ចំណាយ, សល់ + 2-Unit Split + Telegram + Excel)
 * 7. Staff Payroll Manager (បញ្ជីប្រាក់ខែបុគ្គលិកតាមសាខា ដូច Excel + Auto-Calculate + Print A4 + Excel Export)
 * 8. Staff-Safe Sales & Item Count Report (Unlimited Date Range + Category Drill-down + Hides Cost/Profit when locked)
 * 9. Bonus: Live LAN Printer Health Check, Customer 2nd Display, Keyboard Shortcuts (F8/F9/F12)
 */
(function () {
  'use strict';
  if (window.__WUKONG_PRO_SUITE_V50__) return;
  window.__WUKONG_PRO_SUITE_V50__ = true;

  const BRIDGE_BASE = (location.hostname === '127.0.0.1' || location.hostname === 'localhost') && location.port
    ? location.origin
    : 'http://127.0.0.1:9100';

  const KEYS = {
    PAYROLL: 'wukong_payroll_v50',
    CLOSING: 'wukong_closing_history_v50',
    TABLE_ZONES: 'wukong_table_zones_v50',
    EXTRA_MODS: 'wukong_extra_mods_v50'
  };

  // ==========================================================================
  // HELPERS
  // ==========================================================================
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getState() {
    try { return (typeof state !== 'undefined' && state) ? state : window.state; } catch (_) { return window.state; }
  }
  function getUi() {
    try { return (typeof ui !== 'undefined' && ui) ? ui : window.ui; } catch (_) { return window.ui; }
  }
  function getAdminAuth() {
    try { return (typeof AdminAuth !== 'undefined' && AdminAuth) ? AdminAuth : window.AdminAuth; } catch (_) { return window.AdminAuth; }
  }
  function getSb() {
    try { return (typeof sb !== 'undefined' && sb) ? sb : window.sb; } catch (_) { return window.sb; }
  }
  function getBranchId() {
    try { return (typeof BRANCH_ID !== 'undefined' && BRANCH_ID) ? BRANCH_ID : 'WuKong'; } catch (_) { return 'WuKong'; }
  }

  function toast(msg, type) {
    if (typeof showToast === 'function') {
      showToast(msg, type || 'info');
    } else if (typeof window.showToast === 'function') {
      window.showToast(msg, type || 'info');
    } else {
      console.log('[WuKong v50]', msg);
    }
  }

  function getRate() {
    const st = getState();
    return (st && st.settings && Number(st.settings.exchangeRate)) || 4000;
  }

  function fmtUsd(v) {
    return '$' + (Number(v) || 0).toFixed(2);
  }

  function fmtKhr(v) {
    return Math.round(Number(v) || 0).toLocaleString('en-US') + ' ៛';
  }

  function isAdminUnlocked() {
    const auth = getAdminAuth();
    return Boolean(auth && typeof auth.isUnlocked === 'function' && auth.isUnlocked());
  }

  function playChime(urgent) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const now = ctx.currentTime;
      const notes = urgent ? [660, 520, 660, 520] : [880, 1174.66];
      notes.forEach(function (freq, i) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = urgent ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.11);
        gain.gain.setValueAtTime(0.16, now + i * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.11);
        osc.stop(now + i * 0.11 + 0.16);
      });
    } catch (_) {}
  }

  function getStationPrinter(station) {
    const st = String(station || 'NOODLES').toUpperCase();
    const curS = getState();
    if (curS && curS.settings && curS.settings.printers && curS.settings.printers[st]) {
      return curS.settings.printers[st];
    }
    const defaults = {
      CASHIER: '80mm Series Printer',
      DRINKS: '192.168.1.92',
      SNACKS: '192.168.1.89',
      NOODLES: '192.168.1.87',
      HOTPOT: '192.168.1.90'
    };
    return defaults[st] || '192.168.1.87';
  }

  function saveStateSafely() {
    try {
      if (typeof saveState === 'function') saveState(true);
      else if (typeof window.saveState === 'function') window.saveState(true);
      if (typeof renderAll === 'function') renderAll();
      else if (typeof window.renderAll === 'function') window.renderAll();
    } catch (_) {}
  }

  // ==========================================================================
  // 1. HOT POT MANDATORY 2-STEP PICKER (សាច់ ➔ មី ៣ ប្រភេទ + គ្រឿងថែម)
  // ==========================================================================
  const HOTPOT_CATALOG = [
    {
      id: 'hp_beef',
      name: 'ស៊ុបល័រ សាច់គោ',
      emoji: '🥩',
      pricesKhr: { instant: 10000, glass: 10000, handmade: 12000 }
    },
    {
      id: 'hp_black_chicken',
      name: 'ស៊ុបល័រ មាន់ខ្មៅ',
      emoji: '🍗',
      pricesKhr: { instant: 10000, glass: 10000, handmade: 12000 }
    },
    {
      id: 'hp_seafood',
      name: 'ស៊ុបល័រ គ្រឿងសមុទ្រ',
      emoji: '🦐',
      pricesKhr: { instant: 12000, glass: 12000, handmade: 13000 }
    },
    {
      id: 'hp_special',
      name: 'ស៊ុបល័រ ពិសេស',
      emoji: '👑',
      pricesKhr: { instant: 15000, glass: 15000, handmade: 16000 }
    }
  ];

  const NOODLE_TYPES = [
    { key: 'instant', label: 'មីកញ្ចប់', icon: '🍜' },
    { key: 'glass', label: 'មីសួរ', icon: '🥢' },
    { key: 'handmade', label: 'មីធ្វើដោយដៃ', icon: '👐' }
  ];

  const HOTPOT_ADDONS = [
    { name: 'ហតដក (HP)', khr: 3000 },
    { name: 'ប្រហិតក្តាមម៉ា (HP)', khr: 3000 },
    { name: 'ប្រហិតសាច់គោមានស្នូល (HP)', khr: 3000 },
    { name: 'មាន់ខ្មៅ (HP)', khr: 3000 },
    { name: 'បង្គា (HP)', khr: 3000 },
    { name: 'សាច់គោ (HP)', khr: 3000 },
    { name: 'ប្រហិតគ្រប់មុខ (HP)', khr: 4000 },
    { name: 'ឈាមទា (HP)', khr: 3000 },
    { name: 'ផ្សិតម្ជុល (HP)', khr: 3000 },
    { name: 'បន្លែ (HP)', khr: 3000 },
    { name: 'មីកញ្ចប់ (HP)', khr: 2000 },
    { name: 'មីសួរ (HP)', khr: 2000 },
    { name: 'មីធ្វើដោយដៃ (HP)', khr: 4000 },
    { name: 'មឹក (HP)', khr: 3000 }
  ];

  const QUICK_NOTES_KM = [
    'ខ្ចប់ឆៅ', 'ខ្ចប់ឆ្អិន', 'ខ្ចប់ទាំងអស់',
    'សាច់គោសុទ្ធ', 'ហតដកសុទ្ធ', 'ប្រហិតត្រីសុទ្ធ', 'បង្គាសុទ្ធ', 'មឹកសុទ្ធ',
    'អត់សាច់ជ្រូក', 'អត់គីមឈី', 'អត់មឹក', 'អត់បង្គា', 'អត់ហតដក',
    'អត់បន្លែ', 'អត់ស្ពៃ', 'អត់ពោត', 'អត់ផ្សិតម្ជុល', 'អត់ខ្ទឹម', 'ទឹកស៊ុបដាច់'
  ];

  function getActiveCartRef() {
    const st = getState();
    const u = getUi();
    if (!st) return null;
    if (u && u.activeTableId && Array.isArray(st.tables)) {
      const tb = st.tables.find(function (t) { return String(t.id) === String(u.activeTableId); });
      if (tb) {
        if (!Array.isArray(tb.items)) tb.items = [];
        return { container: tb, items: tb.items, tableName: tb.name || ('តុ ' + tb.id) };
      }
    }
    if (Array.isArray(st.tables) && st.tables.length) {
      const first = st.tables[0];
      if (!Array.isArray(first.items)) first.items = [];
      return { container: first, items: first.items, tableName: first.name || ('តុ ' + first.id) };
    }
    return null;
  }

  function addItemToActiveCart(itemObj) {
    const ref = getActiveCartRef();
    if (!ref) {
      toast('⚠️ សូមជ្រើសរើសតុ ឬផ្ទាំង POS ជាមុនសិន!', 'error');
      return false;
    }
    ref.items.push(Object.assign({
      uid: 'wk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      qty: 1,
      sentQty: 0,
      note: '',
      addons: []
    }, itemObj));
    saveStateSafely();
    return true;
  }

  function openHotPotModal() {
    closeOverlayModal();
    const rate = getRate();
    let selMeat = HOTPOT_CATALOG[0];
    let selNoodle = null; // MANDATORY! Cannot confirm until picked
    let selAddons = [];
    let selNotes = [];
    let qty = 1;

    const modal = createOverlayModal('🍲 កុម្ម៉ង់ Hot Pot (ស៊ុបល័រ) — ជ្រើសសាច់ ➔ ជ្រើសប្រភេទមី (បង្ខំឱ្យរើស)');

    function render() {
      const baseKhr = selNoodle ? selMeat.pricesKhr[selNoodle.key] : 0;
      const addonsKhr = selAddons.reduce(function (s, a) { return s + a.khr; }, 0);
      const totalKhr = (baseKhr + addonsKhr) * qty;

      modal.body.innerHTML = `
        <div class="space-y-4 text-sm">
          <div>
            <div class="font-bold text-amber-300 mb-2">១. ជ្រើសរើសប្រភេទសាច់ (ចុច ១ មុខ)</div>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
              ${HOTPOT_CATALOG.map(function (m) {
                const active = selMeat.id === m.id;
                return `<button type="button" data-hp-meat="${m.id}" class="p-3 rounded-xl border text-left transition ${active ? 'bg-amber-500 text-black border-amber-300 font-extrabold' : 'bg-black/40 text-white border-white/15 hover:border-amber-400/50'}">
                  <div class="text-lg">${m.emoji}</div>
                  <div class="font-bold mt-1">${esc(m.name)}</div>
                  <div class="text-xs opacity-80">${fmtKhr(m.pricesKhr.instant)} - ${fmtKhr(m.pricesKhr.handmade)}</div>
                </button>`;
              }).join('')}
            </div>
          </div>

          <div class="p-3 rounded-xl border-2 ${selNoodle ? 'border-emerald-400/60 bg-emerald-950/25' : 'border-red-400/80 bg-red-950/30'}">
            <div class="font-bold ${selNoodle ? 'text-emerald-300' : 'text-red-300'} mb-2">
              ២. ជ្រើសប្រភេទមី (ចាំបាច់ ១០០% — ការពារច្រឡំមី!) ${selNoodle ? '✅ ' + selNoodle.label : '⚠️ សូមចុចរើសមី ១ ប្រភេទ'}
            </div>
            <div class="grid grid-cols-3 gap-2">
              ${NOODLE_TYPES.map(function (n) {
                const pKhr = selMeat.pricesKhr[n.key];
                const active = selNoodle && selNoodle.key === n.key;
                return `<button type="button" data-hp-noodle="${n.key}" class="p-3 rounded-xl border text-center transition ${active ? 'bg-emerald-500 text-black border-emerald-200 font-extrabold scale-[1.02]' : 'bg-black/50 text-white border-white/15 hover:border-emerald-400'}">
                  <div class="text-xl">${n.icon}</div>
                  <div class="font-bold mt-1">${esc(n.label)}</div>
                  <div class="text-xs font-mono mt-0.5">${fmtKhr(pKhr)} (${fmtUsd(pKhr / rate)})</div>
                </button>`;
              }).join('')}
            </div>
          </div>

          <div>
            <div class="font-bold text-amber-300 mb-1.5">៣. គ្រឿងថែមផ្នែក Hot Pot (ចូលបុង + បញ្ជី Hot Pot ដាច់ដោយឡែក)</div>
            <div class="flex flex-wrap gap-1.5">
              ${HOTPOT_ADDONS.map(function (a, i) {
                const on = selAddons.some(function (x) { return x.name === a.name; });
                return `<button type="button" data-hp-addon="${i}" class="px-2.5 py-1.5 rounded-lg border text-xs font-bold ${on ? 'bg-amber-400 text-black border-amber-200' : 'bg-black/40 text-white/90 border-white/15'}">+ ${esc(a.name)} (${fmtKhr(a.khr)})</button>`;
              }).join('')}
            </div>
          </div>

          <div>
            <div class="font-bold text-amber-300 mb-1.5">៤. កំណត់សម្គាល់រហ័ស (Notes)</div>
            <div class="flex flex-wrap gap-1.5 mb-2">
              ${QUICK_NOTES_KM.map(function (nt) {
                const on = selNotes.includes(nt);
                return `<button type="button" data-hp-note="${esc(nt)}" class="px-2 py-1 rounded-lg border text-xs ${on ? 'bg-sky-500 text-black font-bold border-sky-300' : 'bg-black/35 text-white/85 border-white/15'}">${esc(nt)}</button>`;
              }).join('')}
            </div>
            <input id="wk-hp-custom-note" placeholder="សរសេរកំណត់សម្គាល់បន្ថែម..." class="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-white text-xs" value="${esc(selNotes.join(', '))}" />
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/15">
            <div class="flex items-center gap-2">
              <span class="text-xs text-white/70">ចំនួនចាន៖</span>
              <button type="button" id="wk-hp-minus" class="w-9 h-9 rounded-lg bg-white/10 font-bold text-lg">-</button>
              <span class="w-8 text-center font-extrabold text-lg">${qty}</span>
              <button type="button" id="wk-hp-plus" class="w-9 h-9 rounded-lg bg-white/10 font-bold text-lg">+</button>
            </div>
            <div class="text-right">
              <div class="text-xs text-white/70">សរុបបណ្តោះអាសន្ន</div>
              <div class="text-lg font-extrabold text-amber-300">${selNoodle ? fmtKhr(totalKhr) + ' (' + fmtUsd(totalKhr / rate) + ')' : 'សូមរើសប្រភេទមី'}</div>
            </div>
            <button type="button" id="wk-hp-confirm" class="px-5 py-3 rounded-xl font-extrabold text-sm ${selNoodle ? 'bg-emerald-500 hover:bg-emerald-400 text-black' : 'bg-white/15 text-white/40 cursor-not-allowed'}">
              ✅ បញ្ចូលកន្ត្រក (Hot Pot)
            </button>
          </div>
        </div>
      `;

      modal.body.querySelectorAll('[data-hp-meat]').forEach(function (btn) {
        btn.onclick = function () {
          selMeat = HOTPOT_CATALOG.find(function (m) { return m.id === btn.getAttribute('data-hp-meat'); }) || HOTPOT_CATALOG[0];
          render();
        };
      });
      modal.body.querySelectorAll('[data-hp-noodle]').forEach(function (btn) {
        btn.onclick = function () {
          selNoodle = NOODLE_TYPES.find(function (n) { return n.key === btn.getAttribute('data-hp-noodle'); });
          render();
        };
      });
      modal.body.querySelectorAll('[data-hp-addon]').forEach(function (btn) {
        btn.onclick = function () {
          const a = HOTPOT_ADDONS[Number(btn.getAttribute('data-hp-addon'))];
          const idx = selAddons.findIndex(function (x) { return x.name === a.name; });
          if (idx >= 0) selAddons.splice(idx, 1);
          else selAddons.push(a);
          render();
        };
      });
      modal.body.querySelectorAll('[data-hp-note]').forEach(function (btn) {
        btn.onclick = function () {
          const nt = btn.getAttribute('data-hp-note');
          const idx = selNotes.indexOf(nt);
          if (idx >= 0) selNotes.splice(idx, 1);
          else selNotes.push(nt);
          render();
        };
      });
      modal.body.querySelector('#wk-hp-minus').onclick = function () { if (qty > 1) { qty--; render(); } };
      modal.body.querySelector('#wk-hp-plus').onclick = function () { qty++; render(); };
      modal.body.querySelector('#wk-hp-confirm').onclick = function () {
        if (!selNoodle) {
          toast('⚠️ ចាំបាច់ត្រូវជ្រើសប្រភេទមី (មីកញ្ចប់ / មីសួរ / មីធ្វើដោយដៃ) ជាមុនសិន!', 'error');
          return;
        }
        const customNote = (modal.body.querySelector('#wk-hp-custom-note').value || '').trim();
        const unitKhr = selMeat.pricesKhr[selNoodle.key] + addonsKhr;
        const unitUsd = Number((unitKhr / rate).toFixed(4));
        const addonText = selAddons.length ? ('+ ' + selAddons.map(function (a) { return a.name; }).join(', ')) : '';
        const fullNote = [addonText, customNote].filter(Boolean).join(' | ');

        const ok = addItemToActiveCart({
          id: selMeat.id + '_' + selNoodle.key,
          name: selMeat.name + ' (' + selNoodle.label + ')',
          price: unitUsd,
          riel: unitKhr,
          qty: qty,
          note: fullNote,
          category: 'Hot Pot (ស៊ុបល័រ)',
          businessUnit: 'HOTPOT',
          printerStation: 'HOTPOT'
        });
        if (ok) {
          toast('✅ បានបន្ថែម ' + selMeat.name + ' (' + selNoodle.label + ')', 'success');
          closeOverlayModal();
        }
      };
    }

    render();
  }

  // ==========================================================================
  // 2. PRESET 2-UNIT MENU SYNC (Hot Pot + Dumplings + 2-Unit Drinks & Add-ons)
  // ==========================================================================
  const OFFICIAL_MENU_57 = [
  {
    "id": "WK_ND_01",
    "name": "មីហឹរសាច់គោ",
    "khr": 11000,
    "category": "មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "NOODLES",
    "emoji": "🍜"
  },
  {
    "id": "WK_ND_02",
    "name": "មីហឹរឆ្អឹងជំនីជ្រូក",
    "khr": 11000,
    "category": "មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "NOODLES",
    "emoji": "🍜"
  },
  {
    "id": "WK_ND_03",
    "name": "មីហឹរគ្រឿងសមុទ្រ",
    "khr": 13000,
    "category": "មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "NOODLES",
    "emoji": "🦐"
  },
  {
    "id": "WK_ND_04",
    "name": "មីហឹរបង្កង",
    "khr": 20000,
    "category": "មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "NOODLES",
    "emoji": "🦞"
  },
  {
    "id": "WK_ADD_ND_01",
    "name": "ហតដក (ថែមមីហឹរ)",
    "khr": 3000,
    "category": "គ្រឿងថែម មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "NOODLES",
    "emoji": "🌭"
  },
  {
    "id": "WK_ADD_ND_02",
    "name": "ប្រហិតត្រី (ថែមមីហឹរ)",
    "khr": 3000,
    "category": "គ្រឿងថែម មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "NOODLES",
    "emoji": "🍢"
  },
  {
    "id": "WK_ADD_ND_03",
    "name": "ផ្សិតម្ជុល (ថែមមីហឹរ)",
    "khr": 3000,
    "category": "គ្រឿងថែម មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "NOODLES",
    "emoji": "🍄"
  },
  {
    "id": "WK_ADD_ND_04",
    "name": "បន្លែ (ថែមមីហឹរ)",
    "khr": 3000,
    "category": "គ្រឿងថែម មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "NOODLES",
    "emoji": "🥬"
  },
  {
    "id": "WK_ADD_ND_05",
    "name": "សាច់គោ (ថែមមីហឹរ)",
    "khr": 3000,
    "category": "គ្រឿងថែម មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "NOODLES",
    "emoji": "🥩"
  },
  {
    "id": "WK_ADD_ND_06",
    "name": "បង្គា (ថែមមីហឹរ)",
    "khr": 3000,
    "category": "គ្រឿងថែម មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "NOODLES",
    "emoji": "🦐"
  },
  {
    "id": "WK_ADD_ND_07",
    "name": "មឹក (ថែមមីហឹរ)",
    "khr": 3000,
    "category": "គ្រឿងថែម មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "NOODLES",
    "emoji": "🦑"
  },
  {
    "id": "WK_ADD_ND_08",
    "name": "បង្កង (ថែមមីហឹរ)",
    "khr": 10000,
    "category": "គ្រឿងថែម មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "NOODLES",
    "emoji": "🦞"
  },
  {
    "id": "WK_SN_01",
    "name": "នំតាកូយ៉ាគី",
    "khr": 9000,
    "category": "នំ / គាវ",
    "businessUnit": "NOODLES",
    "printerStation": "SNACKS",
    "emoji": "🥟"
  },
  {
    "id": "WK_SN_02",
    "name": "នំគីមប៉ាប់",
    "khr": 9000,
    "category": "នំ / គាវ",
    "businessUnit": "NOODLES",
    "printerStation": "SNACKS",
    "emoji": "🍣"
  },
  {
    "id": "WK_SN_HP_01",
    "name": "មីគាវ (HP)",
    "khr": 8000,
    "category": "នំ / គាវ",
    "businessUnit": "HOTPOT",
    "printerStation": "SNACKS",
    "emoji": "🥟"
  },
  {
    "id": "WK_SN_HP_02",
    "name": "គាវចំហុយគ្រប់មុខ (HP)",
    "khr": 5000,
    "category": "នំ / គាវ",
    "businessUnit": "HOTPOT",
    "printerStation": "SNACKS",
    "emoji": "🥟"
  },
  {
    "id": "WK_DR_ND_01",
    "name": "តែដោះគោ (មីហឹរ)",
    "khr": 5000,
    "category": "ភេសជ្ជៈ មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "DRINKS",
    "emoji": "🧋"
  },
  {
    "id": "WK_DR_ND_02",
    "name": "តែអ៊ូខុង (មីហឹរ)",
    "khr": 5000,
    "category": "ភេសជ្ជៈ មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "DRINKS",
    "emoji": "🍋"
  },
  {
    "id": "WK_DR_ND_03",
    "name": "កូកា (មីហឹរ)",
    "khr": 4000,
    "category": "ភេសជ្ជៈ មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "DRINKS",
    "emoji": "🥤"
  },
  {
    "id": "WK_DR_ND_04",
    "name": "ស្ទីង (មីហឹរ)",
    "khr": 4000,
    "category": "ភេសជ្ជៈ មីហឹរ",
    "businessUnit": "NOODLES",
    "printerStation": "DRINKS",
    "emoji": "🥤"
  },
  {
    "id": "WK_HP_01",
    "name": "ស៊ុបល័រសាច់គោមីកញ្ចប់",
    "khr": 10000,
    "category": "Hot Pot (ស៊ុបល័រ)",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🍲"
  },
  {
    "id": "WK_HP_02",
    "name": "ស៊ុបល័រសាច់គោមីសួរ",
    "khr": 10000,
    "category": "Hot Pot (ស៊ុបល័រ)",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🍲"
  },
  {
    "id": "WK_HP_03",
    "name": "ស៊ុបល័រសាច់គោមីធ្វើដោយដៃ",
    "khr": 12000,
    "category": "Hot Pot (ស៊ុបល័រ)",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🍲"
  },
  {
    "id": "WK_HP_04",
    "name": "ស៊ុបល័រមាន់ខ្មៅមីកញ្ចប់",
    "khr": 10000,
    "category": "Hot Pot (ស៊ុបល័រ)",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🍗"
  },
  {
    "id": "WK_HP_05",
    "name": "ស៊ុបល័រមាន់ខ្មៅមីសួរ",
    "khr": 10000,
    "category": "Hot Pot (ស៊ុបល័រ)",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🍗"
  },
  {
    "id": "WK_HP_06",
    "name": "ស៊ុបល័រមាន់ខ្មៅមីធ្វើដោយដៃ",
    "khr": 12000,
    "category": "Hot Pot (ស៊ុបល័រ)",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🍗"
  },
  {
    "id": "WK_HP_07",
    "name": "ស៊ុបល័រគ្រឿងសមុទ្រមីកញ្ចប់",
    "khr": 12000,
    "category": "Hot Pot (ស៊ុបល័រ)",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🦐"
  },
  {
    "id": "WK_HP_08",
    "name": "ស៊ុបល័រគ្រឿងសមុទ្រមីសួរ",
    "khr": 12000,
    "category": "Hot Pot (ស៊ុបល័រ)",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🦐"
  },
  {
    "id": "WK_HP_09",
    "name": "ស៊ុបល័រគ្រឿងសមុទ្រមីធ្វើដោយដៃ",
    "khr": 13000,
    "category": "Hot Pot (ស៊ុបល័រ)",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🦐"
  },
  {
    "id": "WK_HP_10",
    "name": "ស៊ុបល័រពិសេសមីកញ្ចប់",
    "khr": 15000,
    "category": "Hot Pot (ស៊ុបល័រ)",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "👑"
  },
  {
    "id": "WK_HP_11",
    "name": "ស៊ុបល័រពិសេសមីសួរ",
    "khr": 15000,
    "category": "Hot Pot (ស៊ុបល័រ)",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "👑"
  },
  {
    "id": "WK_HP_12",
    "name": "ស៊ុបល័រពិសេសមីធ្វើដោយដៃ",
    "khr": 16000,
    "category": "Hot Pot (ស៊ុបល័រ)",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "👑"
  },
  {
    "id": "WK_ADD_HP_01",
    "name": "ហតដក (HP)",
    "khr": 3000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🌭"
  },
  {
    "id": "WK_ADD_HP_02",
    "name": "ប្រហិតក្តាមម៉ា (HP)",
    "khr": 3000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🦀"
  },
  {
    "id": "WK_ADD_HP_03",
    "name": "ប្រហិតសាច់គោមានស្នូល (HP)",
    "khr": 3000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🍡"
  },
  {
    "id": "WK_ADD_HP_04",
    "name": "មាន់ខ្មៅ (HP)",
    "khr": 3000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🍗"
  },
  {
    "id": "WK_ADD_HP_05",
    "name": "បង្គា (HP)",
    "khr": 3000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🦐"
  },
  {
    "id": "WK_ADD_HP_06",
    "name": "សាច់គោ (HP)",
    "khr": 3000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🥩"
  },
  {
    "id": "WK_ADD_HP_07",
    "name": "ប្រហិតគ្រប់មុខ (HP)",
    "khr": 4000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🍢"
  },
  {
    "id": "WK_ADD_HP_08",
    "name": "ឈាមទា (HP)",
    "khr": 3000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🥢"
  },
  {
    "id": "WK_ADD_HP_09",
    "name": "ផ្សិតម្ជុល (HP)",
    "khr": 3000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🍄"
  },
  {
    "id": "WK_ADD_HP_10",
    "name": "បន្លែ (HP)",
    "khr": 3000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🥬"
  },
  {
    "id": "WK_ADD_HP_11",
    "name": "មីកញ្ចប់ (HP)",
    "khr": 2000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🍜"
  },
  {
    "id": "WK_ADD_HP_12",
    "name": "មីសួរ (HP)",
    "khr": 2000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🥢"
  },
  {
    "id": "WK_ADD_HP_13",
    "name": "មីធ្វើដោយដៃ (HP)",
    "khr": 4000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "👐"
  },
  {
    "id": "WK_ADD_HP_14",
    "name": "មឹក (HP)",
    "khr": 3000,
    "category": "គ្រឿងថែម Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "HOTPOT",
    "emoji": "🦑"
  },
  {
    "id": "WK_DR_HP_01",
    "name": "តែត្រជាក់ចិន (HP)",
    "khr": 4000,
    "category": "ភេសជ្ជៈ Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "DRINKS",
    "emoji": "🍵"
  },
  {
    "id": "WK_DR_HP_02",
    "name": "តែម្លិះ (HP)",
    "khr": 4000,
    "category": "ភេសជ្ជៈ Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "DRINKS",
    "emoji": "🍵"
  },
  {
    "id": "WK_DR_HP_03",
    "name": "តែទឹកដោះគោក្រហម (HP)",
    "khr": 4000,
    "category": "ភេសជ្ជៈ Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "DRINKS",
    "emoji": "🧋"
  },
  {
    "id": "WK_DR_HP_04",
    "name": "តែទឹកដោះគោត្នោត (HP)",
    "khr": 4000,
    "category": "ភេសជ្ជៈ Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "DRINKS",
    "emoji": "🧋"
  },
  {
    "id": "WK_DR_HP_05",
    "name": "សូកូឡាដោះគោ (HP)",
    "khr": 4000,
    "category": "ភេសជ្ជៈ Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "DRINKS",
    "emoji": "🍫"
  },
  {
    "id": "WK_DR_HP_06",
    "name": "ទឹកស្មៅព្រឹក (HP)",
    "khr": 3000,
    "category": "ភេសជ្ជៈ Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "DRINKS",
    "emoji": "🌿"
  },
  {
    "id": "WK_DR_HP_07",
    "name": "តែក្រូចឆ្មារជីអង្កាម (HP)",
    "khr": 4000,
    "category": "ភេសជ្ជៈ Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "DRINKS",
    "emoji": "🍋"
  },
  {
    "id": "WK_DR_HP_08",
    "name": "Jinro passion cocktail (HP)",
    "khr": 12000,
    "category": "ភេសជ្ជៈ Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "DRINKS",
    "emoji": "🍹"
  },
  {
    "id": "WK_DR_HP_09",
    "name": "Jinro pineapple cocktail (HP)",
    "khr": 12000,
    "category": "ភេសជ្ជៈ Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "DRINKS",
    "emoji": "🍍"
  },
  {
    "id": "WK_DR_HP_10",
    "name": "Tsing Tao beer (HP)",
    "khr": 8000,
    "category": "ភេសជ្ជៈ Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "DRINKS",
    "emoji": "🍺"
  },
  {
    "id": "WK_DR_HP_11",
    "name": "Cambodia beer (HP)",
    "khr": 4000,
    "category": "ភេសជ្ជៈ Hot Pot",
    "businessUnit": "HOTPOT",
    "printerStation": "DRINKS",
    "emoji": "🍺"
  }
];

  async function installRecommended2UnitMenu() {
    const st = getState();
    if (!st || !Array.isArray(st.menu)) {
      toast('⚠️ រកមិនឃើញបញ្ជីម៉ឺនុយក្នុង POS ទេ!', 'error');
      return;
    }
    if (!confirm('រៀបចំម៉ឺនុយផ្លូវការ ៥៧ មុខឡើងវិញតាមស្តង់ដារ ២ ផ្នែក (មីហឹរ + Hot Pot)?\n\n• លុបមុខម្ហូបចាស់ៗដែលអត់មានចេញទាំងក្នុងម៉ាស៊ីន និងលើ Cloud\n• រក្សារូបភាពមុខម្ហូបណាដែលអ្នកធ្លាប់ដាក់ទុកដោយស្វ័យប្រវត្តិ\n• បែងចែកម៉ាស៊ីនព្រីន ៥ ស្ថានីយ៍ និងតម្លៃត្រឹមត្រូវ ១០០%')) {
      return;
    }

    const rate = getRate();
    const branchId = getBranchId();
    const nowIso = new Date().toISOString();

    // Preserve any uploaded product photos by matching normalized name
    const oldImageByName = new Map();
    (st.menu || []).forEach(function (m) {
      const nm = String(m.name || '').trim().toLowerCase();
      if (nm && m.image) oldImageByName.set(nm, m.image);
    });

    const newMenu = [];
    const cloudRows = [];
    OFFICIAL_MENU_57.forEach(function (p) {
      const priceUsd = Number((p.khr / rate).toFixed(2));
      const keptImg = oldImageByName.get(p.name.trim().toLowerCase()) || '';
      newMenu.push({
        id: p.id,
        customId: p.id,
        name: p.name,
        category: p.category,
        price: priceUsd,
        cost: 0,
        stock: 100,
        emoji: p.emoji || '🍜',
        image: keptImg,
        businessUnit: p.businessUnit,
        printerStation: p.printerStation
      });
      cloudRows.push({
        id: p.id,
        branch_id: branchId,
        custom_id: p.id,
        name: p.name,
        category: p.category,
        cost: 0,
        price: priceUsd,
        riel: p.khr,
        qty: 100,
        unit: '',
        image: keptImg,
        description: '',
        business_unit: p.businessUnit,
        printer_station: p.printerStation,
        updated_at: nowIso
      });
    });

    // Replace local menu cleanly
    st.menu = newMenu;
    if (st.settings && Array.isArray(st.settings.soldOutIds)) st.settings.soldOutIds = [];
    saveStateSafely();

    // Clean old non-existent items on Supabase & upsert the 57 official items
    const sbClient = getSb();
    if (sbClient && navigator.onLine) {
      toast('⏳ កំពុងលុបម៉ឺនុយចាស់ និង Sync ម៉ឺនុយផ្លូវការ ៥៧ មុខឡើង Cloud...', 'info');
      try {
        await sbClient.from('pos_products').delete().eq('branch_id', branchId);
        for (let i = 0; i < cloudRows.length; i += 25) {
          await sbClient.from('pos_products').upsert(cloudRows.slice(i, i + 25), { onConflict: 'id' });
        }
        toast('✅ បានរៀបចំម៉ឺនុយផ្លូវការ ៥៧ មុខ និង Sync ឡើង Cloud ជោគជ័យ!', 'success');
      } catch (err) {
        toast('⚠️ បានរៀបចំក្នុងម៉ាស៊ីនហើយ តែ Cloud Sync មានបញ្ហា: ' + (err && err.message || ''), 'error');
      }
    } else {
      toast('✅ បានរៀបចំម៉ឺនុយផ្លូវការ ៥៧ មុខរួចរាល់ (Offline)!', 'success');
    }
  }

  // ==========================================================================
  // 3. BOXED KITCHEN TICKET + AUTOMATIC STRIKETHROUGH VOID TICKET + ADMIN PIN
  // ==========================================================================
  function buildVoidTicketHtml(tableName, itemName, qty, reason, stationLabel) {
    const nowStr = new Date().toLocaleString('km-KH');
    return `
      <div style="border:3px solid #000; padding:6px; text-align:center; background:#000; color:#fff; margin-bottom:6px;">
        <div style="font-size:19px; font-weight:900; letter-spacing:1px;">❌ លុបចោល / VOID ❌</div>
        <div style="font-size:14px; font-weight:800;">ឈប់ធ្វើមុខម្ហូបនេះភ្លាម!</div>
      </div>
      <div style="font-size:15px; font-weight:800; border-bottom:2px dashed #000; padding-bottom:5px; margin-bottom:6px;">
        <div>តុ / លេខ៖ ${esc(tableName)}</div>
        <div>ផ្នែក៖ ${esc(stationLabel)}</div>
        <div style="font-size:12px;">ម៉ោង៖ ${esc(nowStr)}</div>
      </div>
      <div style="border:2px solid #000; padding:8px; margin-bottom:6px; background:#fff;">
        <div style="font-size:18px; font-weight:900; text-decoration:line-through; text-decoration-thickness:3px;">
          ${esc(qty)} x ${esc(itemName)}
        </div>
        ${reason ? '<div style="font-size:13px; font-weight:700; margin-top:4px;">មូលហេតុ៖ ' + esc(reason) + '</div>' : ''}
      </div>
      <div style="text-align:center; font-size:13px; font-weight:800;">*** បញ្ជាក់ដោយ PIN ម្ចាស់ហាង ***</div>
    `;
  }

  async function sendVoidTicketToStation(tableName, item, reason) {
    const st = String((item && item.printerStation) || 'NOODLES').toUpperCase();
    const target = getStationPrinter(st);
    const html = buildVoidTicketHtml(tableName, item.name || 'មុខម្ហូប', item.qty || 1, reason, st);
    playChime(true);
    try {
      const r = await fetch(BRIDGE_BASE + '/print', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          printer: target,
          station: st,
          isVoid: true,
          beep: true,
          html: html,
          text: 'VOID CANCEL: ' + (item.qty || 1) + 'x ' + (item.name || '') + ' (' + tableName + ')'
        })
      });
      if (!r.ok) throw new Error('bridge error');
      toast('🖨️ បានព្រីនបុងលុប (ឈូតចោល) ទៅផ្នែក ' + st + ' រួចរាល់!', 'success');
    } catch (_) {
      if (typeof relayHtmlToCashierHost === 'function') {
        relayHtmlToCashierHost({ type: 'KITCHEN_TICKET', station: st, tableName: tableName + ' [VOID]', html: html });
        toast('☁️ បានផ្ញើបុងលុប (VOID) ទៅម៉ាស៊ីន Cashier PC ដើម្បីព្រីនហើយ!', 'success');
      } else {
        toast('⚠️ មិនអាចផ្ញើបុងលុបទៅម៉ាស៊ីនព្រីន ' + target + ' បានទេ', 'error');
      }
    }
  }

  function openVoidItemWithPinModal() {
    const ref = getActiveCartRef();
    if (!ref || !ref.items.length) {
      toast('⚠️ គ្មានមុខម្ហូបក្នុងតុដើម្បីលុបទេ!', 'info');
      return;
    }
    closeOverlayModal();
    const modal = createOverlayModal('❌ លុបមុខម្ហូប + ព្រីនបុងឈូតចោលទៅផ្ទះបាយ (ត្រូវការ PIN ម្ចាស់ហាង)');
    let selectedIdx = 0;
    let enteredPin = '';

    function render() {
      modal.body.innerHTML = `
        <div class="space-y-3 text-sm">
          <div>
            <div class="font-bold text-amber-300 mb-1.5">១. ជ្រើសមុខម្ហូបដែលត្រូវលុប (${esc(ref.tableName)})</div>
            <div class="space-y-1.5 max-h-40 overflow-y-auto">
              ${ref.items.map(function (it, i) {
                const active = i === selectedIdx;
                return `<button type="button" data-v-idx="${i}" class="w-full flex justify-between items-center px-3 py-2 rounded-lg border text-left ${active ? 'bg-red-500/25 border-red-400 text-white font-bold' : 'bg-black/40 border-white/10 text-white/80'}">
                  <span>${esc(it.qty || 1)} x ${esc(it.name)} ${it.note ? '(' + esc(it.note) + ')' : ''}</span>
                  <span class="text-xs px-2 py-0.5 rounded bg-white/10">${esc(it.printerStation || 'NOODLES')}</span>
                </button>`;
              }).join('')}
            </div>
          </div>

          <input id="wk-void-reason" placeholder="មូលហេតុលុប (ឧ. ភ្ញៀវដូរមុខម្ហូប / ច្រឡំមី)" class="w-full px-3 py-2 rounded-lg bg-black/50 border border-white/15 text-white text-xs" />

          ${isAdminUnlocked()
            ? '<div class="text-xs text-emerald-300 font-bold">🔓 ម្ចាស់ហាងបានបើកសោ PIN រួចហើយ — អាចចុចលុបបានភ្លាម</div>'
            : `<div>
                <div class="font-bold text-amber-300 mb-1.5">២. វាយលេខកូដ PIN ម្ចាស់ហាង (ដើម: 1234)</div>
                <div class="text-center font-mono text-2xl tracking-widest py-2 mb-2 rounded-lg bg-black/60 border border-white/15">${enteredPin ? '•'.repeat(enteredPin.length) : '----'}</div>
                <div class="grid grid-cols-3 gap-1.5 max-w-[240px] mx-auto">
                  ${['1','2','3','4','5','6','7','8','9','C','0','⌫'].map(function (k) {
                    return `<button type="button" data-pin-k="${k}" class="py-2.5 rounded-lg bg-white/10 hover:bg-white/20 font-bold text-base">${k}</button>`;
                  }).join('')}
                </div>
              </div>`
          }

          <button type="button" id="wk-confirm-void" class="w-full py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold">
            ❌ បញ្ជាក់លុប & ព្រីនបុងឈូតចោល (VOID) ទៅផ្ទះបាយ
          </button>
        </div>
      `;

      modal.body.querySelectorAll('[data-v-idx]').forEach(function (b) {
        b.onclick = function () { selectedIdx = Number(b.getAttribute('data-v-idx')); render(); };
      });
      modal.body.querySelectorAll('[data-pin-k]').forEach(function (b) {
        b.onclick = function () {
          const k = b.getAttribute('data-pin-k');
          if (k === 'C') enteredPin = '';
          else if (k === '⌫') enteredPin = enteredPin.slice(0, -1);
          else if (enteredPin.length < 8) enteredPin += k;
          render();
        };
      });
      modal.body.querySelector('#wk-confirm-void').onclick = async function () {
        if (!isAdminUnlocked()) {
          let pinOk = false;
          const auth = getAdminAuth();
          if (auth && typeof auth.verifyAndUnlock === 'function') {
            const res = await auth.verifyAndUnlock(enteredPin);
            pinOk = Boolean(res && res.ok);
            if (pinOk && typeof updateRoleUI === 'function') updateRoleUI();
          } else {
            pinOk = (enteredPin === '1234');
          }
          if (!pinOk) {
            toast('❌ លេខកូដ PIN ម្ចាស់ហាងមិនត្រឹមត្រូវទេ!', 'error');
            enteredPin = '';
            render();
            return;
          }
        }
        const reason = (modal.body.querySelector('#wk-void-reason').value || '').trim();
        const removed = ref.items.splice(selectedIdx, 1)[0];
        saveStateSafely();
        if (removed) {
          await sendVoidTicketToStation(ref.tableName, removed, reason);
        }
        closeOverlayModal();
      };
    }

    render();
  }

  // ==========================================================================
  // 4. TABLE PRO TOOLS (ផ្គួបតុ Join + ប្តូរតុ Change + បំបែកបុង Split Bill)
  // ==========================================================================
  function openTableToolsModal() {
    const st = getState(); const u = getUi();
    if (!st || !Array.isArray(st.tables)) {
      toast('⚠️ មិនទាន់មានទិន្នន័យតុទេ!', 'error');
      return;
    }
    closeOverlayModal();
    const modal = createOverlayModal('🪑 ឧបករណ៍តុរហ័ស (ផ្គួបតុ Join • ប្តូរតុ Change • បំបែកបុង Split Bill)');
    const rate = getRate();

    const busyTables = st.tables.filter(function (t) { return Array.isArray(t.items) && t.items.length > 0; });
    const activeRef = getActiveCartRef();
    const activeItems = (activeRef && activeRef.items) || [];
    const activeTotalUsd = activeItems.reduce(function (s, i) { return s + (Number(i.price) || 0) * (Number(i.qty) || 1); }, 0);

    modal.body.innerHTML = `
      <div class="space-y-4 text-sm">
        <div class="p-3 rounded-xl bg-black/40 border border-white/15">
          <div class="font-bold text-amber-300 mb-2">🔀 ប្តូរតុ (Change) ឬ ផ្គួបតុ (Join)</div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select id="wk-tb-from" class="px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-white">
              ${busyTables.map(function (t) { return `<option value="${esc(t.id)}">ពី៖ ${esc(t.name || ('តុ ' + t.id))} (${t.items.length} មុខ)</option>`; }).join('') || '<option value="">គ្មានតុមានភ្ញៀវ</option>'}
            </select>
            <select id="wk-tb-to" class="px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-white">
              ${st.tables.map(function (t) { return `<option value="${esc(t.id)}">ទៅ៖ ${esc(t.name || ('តុ ' + t.id))} (${(t.items || []).length} មុខ)</option>`; }).join('')}
            </select>
            <button type="button" id="wk-tb-exec" class="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-extrabold">✅ ប្តូរ / ផ្គួបតុ</button>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-black/40 border border-white/15">
          <div class="font-bold text-emerald-300 mb-2">✂️ បំបែកបុង (Split Bill) — ${esc(activeRef ? activeRef.tableName : '')} (សរុប ${fmtUsd(activeTotalUsd)} / ${fmtKhr(activeTotalUsd * rate)})</div>
          <div class="flex flex-wrap items-center gap-2 mb-3">
            <span class="text-xs text-white/80">ចែកស្មើតាមចំនួនភ្ញៀវ៖</span>
            <input id="wk-split-ppl" type="number" min="2" max="20" value="2" class="w-20 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white text-center font-bold" />
            <span id="wk-split-res" class="text-amber-300 font-extrabold">ម្នាក់៖ ${fmtUsd(activeTotalUsd / 2)} (${fmtKhr((activeTotalUsd / 2) * rate)})</span>
          </div>
          ${activeItems.length ? `
            <div class="text-xs text-white/75 mb-1.5">ឬ គ្រីសរើសមុខម្ហូបដើម្បីផ្ទេរចេញទៅតុផ្សេង (បំបែកតាមមុខម្ហូប)៖</div>
            <div class="space-y-1 max-h-36 overflow-y-auto mb-2">
              ${activeItems.map(function (it, idx) {
                return `<label class="flex items-center justify-between px-2.5 py-1.5 rounded bg-black/35 border border-white/10 cursor-pointer text-xs">
                  <span><input type="checkbox" class="wk-sp-chk mr-2" value="${idx}"> ${esc(it.qty || 1)} x ${esc(it.name)}</span>
                  <span class="text-amber-300">${fmtUsd((Number(it.price) || 0) * (Number(it.qty) || 1))}</span>
                </label>`;
              }).join('')}
            </div>
            <div class="flex gap-2">
              <select id="wk-sp-dest" class="flex-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-white text-xs">
                ${st.tables.map(function (t) { return `<option value="${esc(t.id)}">ផ្ទេរទៅ៖ ${esc(t.name || ('តុ ' + t.id))}</option>`; }).join('')}
              </select>
              <button type="button" id="wk-sp-move" class="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs">✂️ បំបែកមុខម្ហូប</button>
            </div>
          ` : '<div class="text-xs text-white/50">ជ្រើសតុដែលមានមុខម្ហូបជាមុនសិនដើម្បីបំបែកបុង។</div>'}
        </div>
      </div>
    `;

    modal.body.querySelector('#wk-split-ppl').oninput = function (e) {
      const n = Math.max(1, parseInt(e.target.value, 10) || 1);
      modal.body.querySelector('#wk-split-res').textContent = 'ម្នាក់៖ ' + fmtUsd(activeTotalUsd / n) + ' (' + fmtKhr((activeTotalUsd / n) * rate) + ')';
    };

    modal.body.querySelector('#wk-tb-exec').onclick = function () {
      const fromId = modal.body.querySelector('#wk-tb-from').value;
      const toId = modal.body.querySelector('#wk-tb-to').value;
      if (!fromId || !toId || fromId === toId) {
        toast('⚠️ សូមជ្រើសតុដើម និងតុគោលដៅឱ្យខុសគ្នា!', 'error');
        return;
      }
      const fromTb = st.tables.find(function (t) { return String(t.id) === String(fromId); });
      const toTb = st.tables.find(function (t) { return String(t.id) === String(toId); });
      if (!fromTb || !toTb) return;
      if (!Array.isArray(toTb.items)) toTb.items = [];
      toTb.items = toTb.items.concat(fromTb.items || []);
      fromTb.items = [];
      if (u) u.activeTableId = toTb.id;
      saveStateSafely();
      toast('✅ បានផ្ទេរ / ផ្គួបតុជោគជ័យ!', 'success');
      closeOverlayModal();
    };

    const moveBtn = modal.body.querySelector('#wk-sp-move');
    if (moveBtn && activeRef) {
      moveBtn.onclick = function () {
        const destId = modal.body.querySelector('#wk-sp-dest').value;
        const destTb = st.tables.find(function (t) { return String(t.id) === String(destId); });
        const checked = Array.from(modal.body.querySelectorAll('.wk-sp-chk:checked')).map(function (c) { return Number(c.value); }).sort(function (a, b) { return b - a; });
        if (!destTb || !checked.length) {
          toast('⚠️ សូមគ្រីសមុខម្ហូបយ៉ាងតិច ១ មុខ!', 'error');
          return;
        }
        if (!Array.isArray(destTb.items)) destTb.items = [];
        checked.forEach(function (idx) {
          const it = activeRef.items.splice(idx, 1)[0];
          if (it) destTb.items.push(it);
        });
        saveStateSafely();
        toast('✅ បានបំបែកមុខម្ហូប ' + checked.length + ' មុខទៅ ' + (destTb.name || ('តុ ' + destTb.id)), 'success');
        closeOverlayModal();
      };
    }
  }

  // ==========================================================================
  // 5. EXCEL-STYLE DAILY SHIFT CLOSING (ដូចរូប 27937.jpg + 2-Unit Split + Telegram)
  // ==========================================================================
  function computeTodayStats() {
    const stObj = getState();
    const todayStr = (typeof getLocalIsoDate === 'function') ? getLocalIsoDate() : new Date().toISOString().slice(0, 10);
    const orders = (stObj && Array.isArray(stObj.invoices)) ? stObj.invoices : ((stObj && Array.isArray(stObj.orders)) ? stObj.orders : []);
    const expenses = (stObj && Array.isArray(stObj.expenses)) ? stObj.expenses : [];
    const rate = getRate();

    let noodleRev = 0, hotpotRev = 0, cashUsd = 0, abaUsd = 0;
    let noodleExp = 0, hotpotExp = 0, totalExpUsd = 0;

    orders.forEach(function (o) {
      const d = String(o.date || o.createdAt || o.time || '').slice(0, 10);
      if (d && d !== todayStr) return;
      const tot = Number(o.total || o.grandTotal || 0);
      if (/aba|qr|khqr|bank/i.test(String(o.paymentMethod || o.payment || ''))) abaUsd += tot;
      else cashUsd += tot;

      (o.items || []).forEach(function (it) {
        const sub = (Number(it.price) || 0) * (Number(it.qty) || 1);
        const isHp = String(it.businessUnit || '').toUpperCase() === 'HOTPOT' || /hot\s*pot|ស៊ុបល័រ|គាវ/i.test(String(it.name || '') + ' ' + String(it.category || ''));
        if (isHp) hotpotRev += sub;
        else noodleRev += sub;
      });
    });

    expenses.forEach(function (ex) {
      const d = String(ex.date || ex.createdAt || '').slice(0, 10);
      if (d && d !== todayStr) return;
      const amt = Number(ex.amount || 0);
      totalExpUsd += amt;
      const u = String(ex.businessUnit || ex.unit || '').toUpperCase();
      if (u === 'HOTPOT') hotpotExp += amt;
      else if (u === 'NOODLES') noodleExp += amt;
      else { noodleExp += amt / 2; hotpotExp += amt / 2; }
    });

    return {
      todayStr,
      rate,
      noodleRev,
      hotpotRev,
      totalRev: noodleRev + hotpotRev,
      cashUsd,
      abaUsd,
      noodleExp,
      hotpotExp,
      totalExpUsd,
      totalExpKhr: Math.round(totalExpUsd * rate)
    };
  }

  function openExcelClosingModal() {
    closeOverlayModal();
    const st = computeTodayStats();
    const stObj = getState(); const shopName = (stObj && stObj.settings && stObj.settings.shopName) || 'មីហឹរ សាខាបឹងឡាង';
    const modal = createOverlayModal('📋 បិទបញ្ជីប្រចាំថ្ងៃ (ទម្រង់ Excel + បំបែក មីហឹរ / Hot Pot + ផ្ញើ Telegram)');

    modal.body.innerHTML = `
      <div class="space-y-3 text-sm">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div class="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/30">
            <div class="text-white/70">🌶️ ចំណូលមីហឹរ</div>
            <div class="text-base font-extrabold text-amber-300">${fmtUsd(st.noodleRev)}</div>
            <div class="text-[11px] text-red-300">ចំណាយ៖ ${fmtUsd(st.noodleExp)}</div>
          </div>
          <div class="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30">
            <div class="text-white/70">🍲 ចំណូល Hot Pot</div>
            <div class="text-base font-extrabold text-emerald-300">${fmtUsd(st.hotpotRev)}</div>
            <div class="text-[11px] text-red-300">ចំណាយ៖ ${fmtUsd(st.hotpotExp)}</div>
          </div>
          <div class="p-2.5 rounded-xl bg-sky-500/15 border border-sky-400/30">
            <div class="text-white/70">💵 POS សាច់ប្រាក់</div>
            <div class="text-base font-extrabold text-sky-300">${fmtUsd(st.cashUsd)}</div>
          </div>
          <div class="p-2.5 rounded-xl bg-purple-500/15 border border-purple-400/30">
            <div class="text-white/70">📱 POS ABA/KHQR</div>
            <div class="text-base font-extrabold text-purple-300">${fmtUsd(st.abaUsd)}</div>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-black/45 border border-white/15 space-y-2">
          <div class="flex justify-between items-center font-bold text-amber-300">
            <span>📅 ថ្ងៃទី៖ ${esc(st.todayStr)} • ${esc(shopName)}</span>
            <span class="text-xs text-white/60">អត្រា៖ 1$ = ${st.rate} ៛</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label class="block text-xs">• លុយខ្មែរ (៛)
              <input id="cl-khr" type="number" value="0" class="w-full mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-white font-bold" />
            </label>
            <label class="block text-xs">• លុយដុល្លារ ($)
              <input id="cl-usd" type="number" step="0.01" value="${st.cashUsd.toFixed(2)}" class="w-full mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-white font-bold" />
            </label>
            <label class="block text-xs">• ABA ($)
              <input id="cl-aba-usd" type="number" step="0.01" value="${st.abaUsd.toFixed(2)}" class="w-full mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-white font-bold" />
            </label>
            <label class="block text-xs">• ABA KHMER (៛)
              <input id="cl-aba-khr" type="number" value="0" class="w-full mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-white font-bold" />
            </label>
            <label class="block text-xs">• លុយចំណាយ (៛)
              <input id="cl-exp-khr" type="number" value="${st.totalExpKhr}" class="w-full mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-red-300 font-bold" />
            </label>
            <label class="block text-xs">• កំណត់ចំណាំពេលបិទបញ្ជី (Note)
              <input id="cl-note" placeholder="ឧ. វេនព្រឹក/ល្ងាច ឬសម្គាល់ផ្សេងៗ..." class="w-full mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-white" />
            </label>
          </div>

          <div class="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 text-center">
            <div class="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-400/30">
              <div class="text-xs text-white/70">Total សរុប ($)</div>
              <div id="cl-total-usd" class="text-xl font-extrabold text-emerald-300">$0.00</div>
            </div>
            <div class="p-2.5 rounded-lg bg-amber-950/40 border border-amber-400/30">
              <div class="text-xs text-white/70">• លុយខ្មែរសល់ (៛)</div>
              <div id="cl-khr-left" class="text-xl font-extrabold text-amber-300">0 ៛</div>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          <button type="button" id="cl-send-tg" class="flex-1 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold">✈️ ផ្ញើរបាយការណ៍ចូល Telegram</button>
          <button type="button" id="cl-export-xls" class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold">📊 Export Excel</button>
          <button type="button" id="cl-print-80" class="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold">🖨️ ព្រីន 80mm</button>
        </div>
      </div>
    `;

    function getValues() {
      const khr = Number(modal.body.querySelector('#cl-khr').value) || 0;
      const usd = Number(modal.body.querySelector('#cl-usd').value) || 0;
      const abaUsd = Number(modal.body.querySelector('#cl-aba-usd').value) || 0;
      const abaKhr = Number(modal.body.querySelector('#cl-aba-khr').value) || 0;
      const expKhr = Number(modal.body.querySelector('#cl-exp-khr').value) || 0;
      const note = (modal.body.querySelector('#cl-note').value || '').trim();
      const totalUsd = usd + abaUsd + ((khr + abaKhr) / st.rate);
      const khrLeft = khr - expKhr;
      return { khr, usd, abaUsd, abaKhr, expKhr, note, totalUsd, khrLeft };
    }

    function recalc() {
      const v = getValues();
      modal.body.querySelector('#cl-total-usd').textContent = fmtUsd(v.totalUsd);
      modal.body.querySelector('#cl-khr-left').textContent = fmtKhr(v.khrLeft);
    }

    ['#cl-khr', '#cl-usd', '#cl-aba-usd', '#cl-aba-khr', '#cl-exp-khr'].forEach(function (sel) {
      modal.body.querySelector(sel).oninput = recalc;
    });
    recalc();

    modal.body.querySelector('#cl-export-xls').onclick = function () {
      const v = getValues();
      const rows = [
        [st.todayStr, shopName],
        ['• លុយខ្មែរ', v.khr],
        ['• លុយដុល្លារ', v.usd.toFixed(2)],
        ['ABA ($)', v.abaUsd.toFixed(2)],
        ['• ABA KHMER', v.abaKhr],
        ['Total ($)', v.totalUsd.toFixed(2)],
        ['• លុយចំណាយ', v.expKhr],
        ['• លុយខ្មែរសល់', v.khrLeft],
        ['ចំណូលមីហឹរ ($)', st.noodleRev.toFixed(2)],
        ['ចំណូល Hot Pot ($)', st.hotpotRev.toFixed(2)],
        ['កំណត់ចំណាំ', v.note]
      ];
      downloadCsv('Daily_Closing_' + st.todayStr + '.csv', rows);
      toast('✅ បានទាញយកឯកសារ Excel (.csv) រួចរាល់!', 'success');
    };

    modal.body.querySelector('#cl-send-tg').onclick = async function () {
      const v = getValues();
      const sCfg = (getState() && getState().settings) || {};
      const token = sCfg.telegramToken || sCfg.tgToken || '';
      const chatId = sCfg.telegramChatId || sCfg.tgChatId || '';
      const msg = [
        '📊 *បិទបញ្ជីប្រចាំថ្ងៃ ' + st.todayStr + '*',
        '🏪 ' + shopName,
        '──────────────',
        '• លុយខ្មែរ៖ ' + fmtKhr(v.khr),
        '• លុយដុល្លារ៖ ' + fmtUsd(v.usd),
        '• ABA ($)៖ ' + fmtUsd(v.abaUsd),
        '• ABA KHMER៖ ' + fmtKhr(v.abaKhr),
        '✅ *Total៖ ' + fmtUsd(v.totalUsd) + '*',
        '• លុយចំណាយ៖ ' + fmtKhr(v.expKhr),
        '• *លុយខ្មែរសល់៖ ' + fmtKhr(v.khrLeft) + '*',
        '──────────────',
        '🌶️ មីហឹរ៖ ' + fmtUsd(st.noodleRev) + ' | ចំណាយ៖ ' + fmtUsd(st.noodleExp),
        '🍲 Hot Pot៖ ' + fmtUsd(st.hotpotRev) + ' | ចំណាយ៖ ' + fmtUsd(st.hotpotExp),
        v.note ? ('📝 ចំណាំ៖ ' + v.note) : ''
      ].filter(Boolean).join('\n');

      if (!token || !chatId) {
        try { await navigator.clipboard.writeText(msg); } catch (_) {}
        toast('ℹ️ មិនទាន់ដាក់ Telegram Token ទេ — បាន Copy អត្ថបទរបាយការណ៍ទុកឱ្យ Paste ផ្ញើហើយ!', 'info');
        return;
      }
      try {
        const r = await fetch('https://api.telegram.org/bot' + encodeURIComponent(token) + '/sendMessage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text: msg, parse_mode: 'Markdown' })
        });
        toast(r.ok ? '✅ បានផ្ញើរបាយការណ៍បិទបញ្ជីចូល Telegram ជោគជ័យ!' : '⚠️ ផ្ញើ Telegram បរាជ័យ!', r.ok ? 'success' : 'error');
      } catch (_) {
        toast('⚠️ គ្មានអ៊ីនធឺណិត មិនអាចផ្ញើ Telegram បានទេ!', 'error');
      }
    };

    modal.body.querySelector('#cl-print-80').onclick = async function () {
      const v = getValues();
      const html = `
        <div style="text-align:center;border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:6px;">
          <div style="font-size:17px;font-weight:900;">${esc(shopName)}</div>
          <div style="font-size:14px;font-weight:800;">បិទបញ្ជីប្រចាំថ្ងៃ (${esc(st.todayStr)})</div>
        </div>
        <table style="width:100%;font-size:14px;font-weight:700;">
          <tr><td>• លុយខ្មែរ</td><td style="text-align:right;">${fmtKhr(v.khr)}</td></tr>
          <tr><td>• លុយដុល្លារ</td><td style="text-align:right;">${fmtUsd(v.usd)}</td></tr>
          <tr><td>• ABA ($)</td><td style="text-align:right;">${fmtUsd(v.abaUsd)}</td></tr>
          <tr><td>• ABA KHMER</td><td style="text-align:right;">${fmtKhr(v.abaKhr)}</td></tr>
          <tr style="border-top:1.5px dashed #000;"><td><b>Total ($)</b></td><td style="text-align:right;"><b>${fmtUsd(v.totalUsd)}</b></td></tr>
          <tr><td>• លុយចំណាយ</td><td style="text-align:right;">${fmtKhr(v.expKhr)}</td></tr>
          <tr style="border-top:2px solid #000;"><td><b>• លុយខ្មែរសល់</b></td><td style="text-align:right;"><b>${fmtKhr(v.khrLeft)}</b></td></tr>
        </table>
        <div style="margin-top:6px;padding-top:6px;border-top:1px dashed #000;font-size:13px;">
          <div>🌶️ មីហឹរ៖ ${fmtUsd(st.noodleRev)}</div>
          <div>🍲 Hot Pot៖ ${fmtUsd(st.hotpotRev)}</div>
          ${v.note ? '<div>📝 ' + esc(v.note) + '</div>' : ''}
        </div>
      `;
      await fetch(BRIDGE_BASE + '/print', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ printer: getStationPrinter('CASHIER'), singleTest: true, beep: true, html, text: 'Daily Closing ' + st.todayStr })
      });
      toast('🖨️ បានព្រីនបុងបិទបញ្ជីរួចរាល់!', 'success');
    };
  }

  // ==========================================================================
  // 6. STAFF PAYROLL MANAGER (បញ្ជីប្រាក់ខែបុគ្គលិក ដូចរូប Excel 27939.jpg)
  // ==========================================================================
  function loadPayroll() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEYS.PAYROLL) || 'null');
      if (raw && Array.isArray(raw.rows)) return raw;
    } catch (_) {}
    return {
      branch: 'សាខា បឹងឡាង',
      month: new Date().toISOString().slice(0, 7),
      rows: [
        { name: 'បុគ្គលិក ០១', gender: 'ប្រុស', role: 'គិតលុយ', hours: 'FT (8:00-10:00)', baseSalary: 310, offDays: 1, workDays: 30, loan: 0, deduct: 0, note: '' },
        { name: 'បុគ្គលិក ០២', gender: 'ប្រុស', role: 'ចុងភៅ', hours: 'FT (8:00-10:00)', baseSalary: 200, offDays: 1, workDays: 30, loan: 30, deduct: 0, note: '' },
        { name: 'បុគ្គលិក ០៣', gender: 'ស្រី', role: 'រត់តុ', hours: 'FT (8:00-10:00)', baseSalary: 155, offDays: 0, workDays: 30, loan: 0, deduct: 0, note: '' }
      ]
    };
  }

  function savePayroll(data) {
    try { localStorage.setItem(KEYS.PAYROLL, JSON.stringify(data)); } catch (_) {}
  }

  function calcPayrollRow(r) {
    const base = Number(r.baseSalary) || 0;
    const daily = base / 30;
    const workDays = Number(r.workDays) || 0;
    const loan = Number(r.loan) || 0;
    const deduct = Number(r.deduct) || 0;
    const net = Math.max(0, (daily * workDays) - loan - deduct);
    return { daily, net };
  }

  function openPayrollModal() {
    closeOverlayModal();
    const data = loadPayroll();
    const modal = createOverlayModal('💼 បញ្ជីប្រាក់ខែបុគ្គលិក (ដូចទម្រង់ Excel សាខាបឹងឡាង)', true);

    function render() {
      let sumBase = 0, sumNet = 0;
      const rowsHtml = data.rows.map(function (r, i) {
        const c = calcPayrollRow(r);
        sumBase += Number(r.baseSalary) || 0;
        sumNet += c.net;
        return `<tr class="border-b border-white/10">
          <td class="p-1.5 text-center">${String(i + 1).padStart(2, '0')}</td>
          <td class="p-1"><input data-pr="${i}" data-f="name" value="${esc(r.name)}" class="w-28 px-1.5 py-1 rounded bg-black/50 border border-white/10 text-xs" /></td>
          <td class="p-1"><select data-pr="${i}" data-f="gender" class="px-1 py-1 rounded bg-black/50 border border-white/10 text-xs"><option ${r.gender === 'ប្រុស' ? 'selected' : ''}>ប្រុស</option><option ${r.gender === 'ស្រី' ? 'selected' : ''}>ស្រី</option></select></td>
          <td class="p-1"><input data-pr="${i}" data-f="role" value="${esc(r.role)}" class="w-24 px-1.5 py-1 rounded bg-black/50 border border-white/10 text-xs" /></td>
          <td class="p-1"><input data-pr="${i}" data-f="hours" value="${esc(r.hours)}" class="w-28 px-1.5 py-1 rounded bg-black/50 border border-white/10 text-xs" /></td>
          <td class="p-1"><input data-pr="${i}" data-f="baseSalary" type="number" step="0.01" value="${r.baseSalary}" class="w-20 px-1.5 py-1 rounded bg-black/50 border border-white/10 text-xs text-right" /></td>
          <td class="p-1.5 text-right font-mono text-amber-300">${fmtUsd(c.daily)}</td>
          <td class="p-1"><input data-pr="${i}" data-f="offDays" type="number" value="${r.offDays}" class="w-14 px-1.5 py-1 rounded bg-black/50 border border-white/10 text-xs text-center" /></td>
          <td class="p-1"><input data-pr="${i}" data-f="workDays" type="number" value="${r.workDays}" class="w-14 px-1.5 py-1 rounded bg-black/50 border border-white/10 text-xs text-center" /></td>
          <td class="p-1"><input data-pr="${i}" data-f="loan" type="number" step="0.01" value="${r.loan}" class="w-18 px-1.5 py-1 rounded bg-black/50 border border-white/10 text-xs text-right" /></td>
          <td class="p-1"><input data-pr="${i}" data-f="deduct" type="number" step="0.01" value="${r.deduct}" class="w-18 px-1.5 py-1 rounded bg-black/50 border border-white/10 text-xs text-right" /></td>
          <td class="p-1.5 text-right font-extrabold text-emerald-300">${fmtUsd(c.net)}</td>
          <td class="p-1"><input data-pr="${i}" data-f="note" value="${esc(r.note)}" class="w-24 px-1.5 py-1 rounded bg-black/50 border border-white/10 text-xs" /></td>
          <td class="p-1"><button type="button" data-pr-del="${i}" class="px-2 py-1 rounded bg-red-500/25 text-red-300 text-xs">🗑️</button></td>
        </tr>`;
      }).join('');

      modal.body.innerHTML = `
        <div class="space-y-3 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap gap-2 items-center">
              <input id="pr-branch" value="${esc(data.branch)}" class="px-3 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white font-bold" />
              <input id="pr-month" type="month" value="${esc(data.month)}" class="px-3 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white" />
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button type="button" id="pr-add" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold">➕ បន្ថែមបុគ្គលិក</button>
              <button type="button" id="pr-xls" class="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-bold">📊 Export Excel</button>
              <button type="button" id="pr-print" class="px-3 py-1.5 rounded-lg bg-amber-500 text-black font-bold">🖨️ ព្រីនតារាង A4</button>
            </div>
          </div>
          <div class="overflow-x-auto rounded-xl border border-white/15 bg-black/35">
            <table class="w-full text-left border-collapse">
              <thead class="bg-white/10 text-amber-300">
                <tr>
                  <th class="p-2">ល.រ</th><th class="p-2">ឈ្មោះ</th><th class="p-2">ភេទ</th><th class="p-2">មុខងារ</th>
                  <th class="p-2">ម៉ោងធ្វើការ</th><th class="p-2 text-right">ប្រាក់ខែគោល</th><th class="p-2 text-right">ប្រចាំថ្ងៃ</th>
                  <th class="p-2 text-center">ថ្ងៃឈប់</th><th class="p-2 text-center">ថ្ងៃធ្វើការ</th><th class="p-2 text-right">លុយខ្ចី</th>
                  <th class="p-2 text-right">លុយកាត់</th><th class="p-2 text-right">ត្រូវបើក</th><th class="p-2">ផ្សេងៗ</th><th class="p-2"></th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
              <tfoot class="bg-white/5 font-extrabold text-sm">
                <tr>
                  <td colspan="5" class="p-2 text-right">សរុបរួម៖</td>
                  <td class="p-2 text-right text-amber-300">${fmtUsd(sumBase)}</td>
                  <td colspan="5"></td>
                  <td class="p-2 text-right text-emerald-300">${fmtUsd(sumNet)}</td>
                  <td colspan="2"></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      `;

      modal.body.querySelector('#pr-branch').onchange = function (e) { data.branch = e.target.value; savePayroll(data); };
      modal.body.querySelector('#pr-month').onchange = function (e) { data.month = e.target.value; savePayroll(data); };
      modal.body.querySelectorAll('[data-pr]').forEach(function (el) {
        el.onchange = function () {
          const i = Number(el.getAttribute('data-pr'));
          const f = el.getAttribute('data-f');
          data.rows[i][f] = el.type === 'number' ? (Number(el.value) || 0) : el.value;
          savePayroll(data);
          render();
        };
      });
      modal.body.querySelectorAll('[data-pr-del]').forEach(function (btn) {
        btn.onclick = function () {
          data.rows.splice(Number(btn.getAttribute('data-pr-del')), 1);
          savePayroll(data);
          render();
        };
      });
      modal.body.querySelector('#pr-add').onclick = function () {
        data.rows.push({ name: 'បុគ្គលិកថ្មី', gender: 'ស្រី', role: 'រត់តុ', hours: 'FT (8:00-10:00)', baseSalary: 160, offDays: 0, workDays: 30, loan: 0, deduct: 0, note: '' });
        savePayroll(data);
        render();
      };
      modal.body.querySelector('#pr-xls').onclick = function () {
        const header = ['ល.រ', 'ឈ្មោះ', 'ភេទ', 'មុខងារ', 'ម៉ោងធ្វើការ', 'ប្រាក់ខែគោល ($)', 'ប្រចាំថ្ងៃ ($)', 'ថ្ងៃឈប់', 'ថ្ងៃធ្វើការ', 'លុយខ្ចី ($)', 'លុយកាត់ ($)', 'លុយសរុបត្រូវបើក ($)', 'ផ្សេងៗ'];
        const rows = [header].concat(data.rows.map(function (r, i) {
          const c = calcPayrollRow(r);
          return [i + 1, r.name, r.gender, r.role, r.hours, r.baseSalary, c.daily.toFixed(2), r.offDays, r.workDays, r.loan, r.deduct, c.net.toFixed(2), r.note];
        }));
        downloadCsv('Payroll_' + data.month + '.csv', rows);
        toast('✅ បាន Export បញ្ជីប្រាក់ខែជា Excel (.csv) រួចរាល់!', 'success');
      };
      modal.body.querySelector('#pr-print').onclick = function () {
        const w = window.open('', '_blank', 'width=980,height=700');
        if (!w) return;
        w.document.write('<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title>Payroll</title><style>body{font-family:Kantumruy Pro,Leelawadee UI,sans-serif;padding:20px;}table{width:100%;border-collapse:collapse;font-size:12px;}th,td{border:1px solid #000;padding:6px;text-align:center;}h2{text-align:center;margin:4px 0;}</style></head><body>');
        w.document.write('<h2>បញ្ជីប្រាក់ខែបុគ្គលិក សម្រាប់ខែ ' + esc(data.month) + '</h2><h2>' + esc(data.branch) + '</h2>');
        w.document.write('<table><tr><th>ល.រ</th><th>ឈ្មោះ</th><th>ភេទ</th><th>មុខងារ</th><th>ម៉ោងធ្វើការ</th><th>ប្រាក់ខែគោល</th><th>ប្រចាំថ្ងៃ</th><th>ថ្ងៃឈប់</th><th>ថ្ងៃធ្វើការ</th><th>លុយខ្ចី</th><th>លុយកាត់</th><th>លុយត្រូវបើក</th><th>ផ្សេងៗ</th></tr>');
        data.rows.forEach(function (r, i) {
          const c = calcPayrollRow(r);
          w.document.write('<tr><td>' + (i + 1) + '</td><td>' + esc(r.name) + '</td><td>' + esc(r.gender) + '</td><td>' + esc(r.role) + '</td><td>' + esc(r.hours) + '</td><td>' + fmtUsd(r.baseSalary) + '</td><td>' + fmtUsd(c.daily) + '</td><td>' + r.offDays + '</td><td>' + r.workDays + '</td><td>' + fmtUsd(r.loan) + '</td><td>' + fmtUsd(r.deduct) + '</td><td><b>' + fmtUsd(c.net) + '</b></td><td>' + esc(r.note) + '</td></tr>');
        });
        w.document.write('<tr><td colspan="5"><b>សរុបរួម</b></td><td><b>' + fmtUsd(sumBase) + '</b></td><td colspan="5"></td><td><b>' + fmtUsd(sumNet) + '</b></td><td></td></tr></table></body></html>');
        w.document.close();
        setTimeout(function () { w.print(); }, 300);
      };
    }

    render();
  }

  // ==========================================================================
  // 7. STAFF-SAFE SALES & ITEM COUNT REPORT (UNLIMITED DATE RANGE + DRILLDOWN)
  // ==========================================================================
  function openStaffSalesReportModal() {
    closeOverlayModal();
    const modal = createOverlayModal('📊 របាយការណ៍លក់ & ចំនួនចាន/កែវ (មិនកំណត់ថ្ងៃ • លាក់ដើមទុន/ចំណេញ)', true);
    const today = new Date().toISOString().slice(0, 10);
    let fromDate = today;
    let toDate = today;

    function render() {
      const stObj = getState(); const orders = (stObj && Array.isArray(stObj.invoices)) ? stObj.invoices : ((stObj && Array.isArray(stObj.orders)) ? stObj.orders : []);
      const filtered = orders.filter(function (o) {
        const d = String(o.date || o.createdAt || '').slice(0, 10);
        if (!d) return true;
        return (!fromDate || d >= fromDate) && (!toDate || d <= toDate);
      });

      const byCat = {};
      let grandUsd = 0, noodleUsd = 0, hotpotUsd = 0;

      filtered.forEach(function (o) {
        (o.items || []).forEach(function (it) {
          const qty = Number(it.qty) || 1;
          const sub = (Number(it.price) || 0) * qty;
          grandUsd += sub;
          const isHp = String(it.businessUnit || '').toUpperCase() === 'HOTPOT' || /hot\s*pot|ស៊ុបល័រ|គាវ/i.test(String(it.name || '') + ' ' + String(it.category || ''));
          if (isHp) hotpotUsd += sub;
          else noodleUsd += sub;

          const cat = it.category || (isHp ? 'Hot Pot' : 'មីហឹរ');
          if (!byCat[cat]) byCat[cat] = { qty: 0, rev: 0, items: {} };
          byCat[cat].qty += qty;
          byCat[cat].rev += sub;
          const nm = it.name || 'មុខម្ហូប';
          if (!byCat[cat].items[nm]) byCat[cat].items[nm] = { qty: 0, rev: 0 };
          byCat[cat].items[nm].qty += qty;
          byCat[cat].items[nm].rev += sub;
        });
      });

      const catKeys = Object.keys(byCat);
      modal.body.innerHTML = `
        <div class="space-y-3 text-sm">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span>ពីថ្ងៃ៖</span><input id="rp-from" type="date" value="${fromDate}" class="px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white" />
              <span>ដល់ថ្ងៃ៖</span><input id="rp-to" type="date" value="${toDate}" class="px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white" />
              <button type="button" id="rp-apply" class="px-3 py-1.5 rounded-lg bg-amber-500 text-black font-bold">🔍 មើល</button>
            </div>
            <button type="button" id="rp-xls" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-xs">📊 Export Excel</button>
          </div>

          <div class="grid grid-cols-3 gap-2 text-center">
            <div class="p-3 rounded-xl bg-white/5 border border-white/10">
              <div class="text-xs text-white/70">សរុប (${filtered.length} បុង)</div>
              <div class="text-lg font-extrabold text-white">${fmtUsd(grandUsd)}</div>
            </div>
            <div class="p-3 rounded-xl bg-amber-500/15 border border-amber-400/30">
              <div class="text-xs text-white/70">🌶️ ផ្នែកមីហឹរ</div>
              <div class="text-lg font-extrabold text-amber-300">${fmtUsd(noodleUsd)}</div>
            </div>
            <div class="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30">
              <div class="text-xs text-white/70">🍲 ផ្នែក Hot Pot</div>
              <div class="text-lg font-extrabold text-emerald-300">${fmtUsd(hotpotUsd)}</div>
            </div>
          </div>

          <div class="space-y-2 max-h-80 overflow-y-auto">
            ${catKeys.length === 0 ? '<div class="text-center text-white/50 py-6">មិនទាន់មានទិន្នន័យលក់ក្នុងចន្លោះថ្ងៃនេះទេ។</div>' : catKeys.map(function (cat, idx) {
              const c = byCat[cat];
              const subRows = Object.keys(c.items).map(function (nm) {
                return `<div class="flex justify-between py-1 px-3 text-xs border-t border-white/5 text-white/85">
                  <span>• ${esc(nm)}</span>
                  <span><b>${c.items[nm].qty}</b> | ${fmtUsd(c.items[nm].rev)}</span>
                </div>`;
              }).join('');
              return `<details open class="rounded-xl border border-white/15 bg-black/35 overflow-hidden">
                <summary class="flex justify-between items-center px-3 py-2 cursor-pointer font-bold bg-white/5">
                  <span>➕ ${esc(cat)}</span>
                  <span class="text-amber-300">${c.qty} ចាន/កែវ • ${fmtUsd(c.rev)}</span>
                </summary>
                <div>${subRows}</div>
              </details>`;
            }).join('')}
          </div>
          <div class="text-[11px] text-white/50">🔒 របាយការណ៍នេះអាចឱ្យ Cashier មើលចំនួនលក់ដោយមិនបាច់ដាក់ PIN និងលាក់តម្លៃដើម/ប្រាក់ចំណេញសុទ្ធដោយស្វ័យប្រវត្តិ។</div>
        </div>
      `;

      modal.body.querySelector('#rp-apply').onclick = function () {
        fromDate = modal.body.querySelector('#rp-from').value;
        toDate = modal.body.querySelector('#rp-to').value;
        render();
      };
      modal.body.querySelector('#rp-xls').onclick = function () {
        const rows = [['ប្រភេទ', 'មុខម្ហូប', 'ចំនួនលក់', 'ចំណូល ($)']];
        catKeys.forEach(function (cat) {
          Object.keys(byCat[cat].items).forEach(function (nm) {
            rows.push([cat, nm, byCat[cat].items[nm].qty, byCat[cat].items[nm].rev.toFixed(2)]);
          });
        });
        downloadCsv('Sales_Report_' + fromDate + '_to_' + toDate + '.csv', rows);
        toast('✅ បាន Export របាយការណ៍លក់ជា Excel (.csv) រួចរាល់!', 'success');
      };
    }

    render();
  }

  // ==========================================================================
  // 8. BONUS: 2ND SCREEN CUSTOMER DISPLAY + LIVE PRINTER HEALTH CHECK
  // ==========================================================================
  function openCustomerDisplayWindow() {
    const ref = getActiveCartRef();
    const items = (ref && ref.items) || [];
    const rate = getRate();
    const totUsd = items.reduce(function (s, i) { return s + (Number(i.price) || 0) * (Number(i.qty) || 1); }, 0);
    const w = window.open('', 'WuKongCustomerDisplay', 'width=860,height=640');
    if (!w) return;
    w.document.write('<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title>WuKong Customer Display</title><style>body{margin:0;font-family:Kantumruy Pro,Leelawadee UI,sans-serif;background:#181412;color:#f5efe6;padding:28px;}h1{color:#fbbf24;margin:0 0 12px;}.row{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #382e29;font-size:20px;}.tot{margin-top:20px;padding:18px;border-radius:16px;background:#261f1c;border:2px solid #f59e0b;display:flex;justify-content:space-between;font-size:28px;font-weight:900;color:#fbbf24;}</style></head><body>');
    w.document.write('<h1>🍜 សូមស្វាគមន៍ — ' + esc(ref ? ref.tableName : 'WuKong POS') + '</h1>');
    items.forEach(function (it) {
      w.document.write('<div class="row"><span>' + (it.qty || 1) + ' x ' + esc(it.name) + '</span><span>' + fmtUsd((Number(it.price) || 0) * (Number(it.qty) || 1)) + '</span></div>');
    });
    w.document.write('<div class="tot"><span>សរុបត្រូវបង់</span><span>' + fmtUsd(totUsd) + ' / ' + fmtKhr(totUsd * rate) + '</span></div></body></html>');
    w.document.close();
  }

  async function checkLanPrintersHealth() {
    toast('📡 កំពុងពិនិត្យស្ថានភាពម៉ាស៊ីនព្រីន LAN ទាំងអស់...', 'info');
    try {
      const r = await fetch(BRIDGE_BASE + '/health-check');
      const d = await r.json();
      if (d && Array.isArray(d.results)) {
        const lines = d.results.map(function (x) { return (x.online ? '🟢 ' : '🔴 ') + x.target + (x.online ? ' (Online)' : ' (ដាច់ខ្សែ/បិទភ្លើង)'); });
        alert('📡 ស្ថានភាពម៉ាស៊ីនព្រីនក្នុងហាង៖\n\n' + lines.join('\n'));
      }
    } catch (_) {
      toast('⚠️ សូមបើក WuKong Desktop App ដើម្បីឆែកស្ថានភាព LAN!', 'error');
    }
  }

  // ==========================================================================
  // 9. OVERLAY MODAL + CSV DOWNLOADER + COMPACT TOOLBAR INJECTION
  // ==========================================================================
  function downloadCsv(filename, rows) {
    const bom = '\uFEFF';
    const csv = bom + rows.map(function (r) {
      return r.map(function (cell) {
        return '"' + String(cell == null ? '' : cell).replace(/"/g, '""') + '"';
      }).join(',');
    }).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function closeOverlayModal() {
    const el = document.getElementById('wk-v50-overlay');
    if (el) el.remove();
  }

  function createOverlayModal(title, wide) {
    const wrap = document.createElement('div');
    wrap.id = 'wk-v50-overlay';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.75);display:flex;align-items:center;justify-content:center;padding:14px;backdrop-filter:blur(4px);';
    wrap.innerHTML = `
      <div style="width:100%;max-width:${wide ? '1100px' : '720px'};max-height:92vh;display:flex;flex-direction:column;background:#1e1916;color:#f5efe6;border:1px solid rgba(251,191,36,0.35);border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,0.65);overflow:hidden;">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:14px 18px;background:#29211d;border-bottom:1px solid rgba(255,255,255,0.1);">
          <div style="font-weight:800;font-size:15px;color:#fbbf24;">${esc(title)}</div>
          <button type="button" id="wk-v50-close" style="background:rgba(255,255,255,0.1);color:#fff;border:0;border-radius:8px;padding:5px 11px;font-weight:800;cursor:pointer;">✕</button>
        </div>
        <div id="wk-v50-body" style="padding:16px 18px;overflow-y:auto;"></div>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.querySelector('#wk-v50-close').onclick = closeOverlayModal;
    wrap.onclick = function (e) { if (e.target === wrap) closeOverlayModal(); };
    return { wrap: wrap, body: wrap.querySelector('#wk-v50-body') };
  }

  // Collapsible zero-clutter top-right Pro Drawer button (respects clean cashier UI)
  function mountCompactProLauncher() {
    if (document.getElementById('wk-v50-pro-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'wk-v50-pro-bar';
    const isMobileView = window.innerWidth < 1280;
    bar.style.cssText = 'position:fixed;bottom:' + (isMobileView ? '82px' : '14px') + ';right:12px;z-index:9990;display:flex;flex-direction:column;align-items:flex-end;gap:8px;font-family:"Kantumruy Pro","Leelawadee UI",sans-serif;';
    bar.innerHTML = `
      <div id="wk-v50-drawer" style="display:none;background:#221c19;border:1px solid rgba(251,191,36,0.45);border-radius:16px;padding:10px;width:270px;box-shadow:0 16px 40px rgba(0,0,0,0.65);">
        <div style="font-size:12px;font-weight:800;color:#fbbf24;margin-bottom:8px;display:flex;justify-content:space-between;">
          <span>⚡ WuKong POS Pro v51</span>
          <span style="font-size:10px;color:#6ee7b7;">USB + LAN + Beep</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr;gap:6px;">
          <button type="button" data-wk-act="hotpot" style="text-align:left;padding:8px 10px;border-radius:10px;border:1px solid rgba(251,191,36,0.3);background:#33271e;color:#fde68a;font-weight:700;font-size:12px;cursor:pointer;">🍲 កុម្ម៉ង់ Hot Pot (សាច់ ➔ មី ៣ ប្រភេទ)</button>
          <button type="button" data-wk-act="void" style="text-align:left;padding:8px 10px;border-radius:10px;border:1px solid rgba(239,68,68,0.35);background:#331c1c;color:#fca5a5;font-weight:700;font-size:12px;cursor:pointer;">❌ លុបមុខម្ហូប & ព្រីនបុងឈូត (PIN)</button>
          <button type="button" data-wk-act="tables" style="text-align:left;padding:8px 10px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:#2b2420;color:#f5efe6;font-weight:700;font-size:12px;cursor:pointer;">🪑 ផ្គួបតុ / ប្តូរតុ / បំបែកបុង</button>
          <button type="button" data-wk-act="closing" style="text-align:left;padding:8px 10px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:#2b2420;color:#f5efe6;font-weight:700;font-size:12px;cursor:pointer;">📋 បិទបញ្ជីប្រចាំថ្ងៃ (ទម្រង់ Excel)</button>
          <button type="button" data-wk-act="sales" style="text-align:left;padding:8px 10px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:#2b2420;color:#f5efe6;font-weight:700;font-size:12px;cursor:pointer;">📊 របាយការណ៍លក់ & ចំនួនចាន (Staff)</button>
          <button type="button" data-wk-act="payroll" style="text-align:left;padding:8px 10px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:#2b2420;color:#f5efe6;font-weight:700;font-size:12px;cursor:pointer;">💼 បញ្ជីប្រាក់ខែបុគ្គលិក (Excel)</button>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
            <button type="button" data-wk-act="health" style="padding:7px;border-radius:9px;border:1px solid rgba(56,189,248,0.3);background:#172733;color:#7dd3fc;font-weight:700;font-size:11px;cursor:pointer;">📡 ឆែក LAN</button>
            <button type="button" data-wk-act="screen2" style="padding:7px;border-radius:9px;border:1px solid rgba(16,185,129,0.3);background:#152c24;color:#6ee7b7;font-weight:700;font-size:11px;cursor:pointer;">🖥️ អេក្រង់ទី ២</button>
          </div>
          <button type="button" data-wk-act="menu2unit" style="text-align:left;padding:7px 10px;border-radius:9px;border:1px dashed rgba(251,191,36,0.35);background:transparent;color:#fbbf24;font-weight:700;font-size:11px;cursor:pointer;">🧹 រៀបចំម៉ឺនុយ ៥៧ មុខ (លុបមុខអត់មាន)</button>
        </div>
      </div>
      <button type="button" id="wk-v50-toggle" style="padding:10px 15px;border-radius:999px;border:2px solid #f59e0b;background:#241c17;color:#fbbf24;font-weight:800;font-size:13px;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,0.45);">
        ⚡ មុខងារ Pro v51 ▴
      </button>
    `;
    document.body.appendChild(bar);

    const drawer = bar.querySelector('#wk-v50-drawer');
    bar.querySelector('#wk-v50-toggle').onclick = function () {
      drawer.style.display = drawer.style.display === 'none' ? 'block' : 'none';
    };

    const actions = {
      hotpot: openHotPotModal,
      void: openVoidItemWithPinModal,
      tables: openTableToolsModal,
      closing: openExcelClosingModal,
      sales: openStaffSalesReportModal,
      payroll: openPayrollModal,
      health: checkLanPrintersHealth,
      screen2: openCustomerDisplayWindow,
      menu2unit: installRecommended2UnitMenu
    };

    bar.querySelectorAll('[data-wk-act]').forEach(function (btn) {
      btn.onclick = function () {
        drawer.style.display = 'none';
        const fn = actions[btn.getAttribute('data-wk-act')];
        if (fn) fn();
      };
    });
  }

  // Patch kitchen ticket HTML to use distinct separated boxes + large readable Khmer font
  function enhanceKitchenTicketHtml(htmlStr) {
    if (!htmlStr || typeof htmlStr !== 'string') return htmlStr;
    if (htmlStr.indexOf('wk-boxed-v50') >= 0) return htmlStr;
    return '<div class="wk-boxed-v50" style="font-size:15px;line-height:1.5;font-weight:700;">' +
      htmlStr.replace(/<hr[^>]*>/gi, '<div style="border-top:2px solid #000;margin:6px 0;"></div>') +
      '</div>';
  }

  function patchExistingPosBridge() {
    if (typeof sendToLocalPrintBridge === 'function' && !sendToLocalPrintBridge.__wkV50) {
      const orig = window.sendToLocalPrintBridge;
      const wrapped = async function (payload) {
        const p = Object.assign({ beep: true }, payload || {});
        if (p.html) p.html = enhanceKitchenTicketHtml(p.html);
        playChime(Boolean(p.isVoid));
        return await orig.call(this, p);
      };
      wrapped.__wkV50 = true;
      window.sendToLocalPrintBridge = wrapped;
    }
  }

  // Keyboard shortcuts for fast cashier operation
  window.addEventListener('keydown', function (e) {
    if (e.key === 'F4') { e.preventDefault(); openHotPotModal(); }
    if (e.key === 'F6') { e.preventDefault(); openTableToolsModal(); }
    if (e.key === 'F7') { e.preventDefault(); openVoidItemWithPinModal(); }
  });

  // Expose API globally
  window.WuKongProV50 = {
    openHotPotModal: openHotPotModal,
    openVoidItemWithPinModal: openVoidItemWithPinModal,
    openTableToolsModal: openTableToolsModal,
    openExcelClosingModal: openExcelClosingModal,
    openPayrollModal: openPayrollModal,
    openStaffSalesReportModal: openStaffSalesReportModal,
    installRecommended2UnitMenu: installRecommended2UnitMenu,
    checkLanPrintersHealth: checkLanPrintersHealth,
    openCustomerDisplayWindow: openCustomerDisplayWindow
  };

  setInterval(function () {
    patchExistingPosBridge();
    mountCompactProLauncher();
  }, 1000);
})();
