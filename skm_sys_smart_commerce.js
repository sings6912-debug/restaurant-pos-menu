/**
 * ============================================================================
 * SKM INTEGRATE POS — MASTER PACK 1: SMART COMMERCE & ONLINE SUITE (v12.47)
 * File: skm_sys_smart_commerce.js (Lazy Loaded ONLY when verified ON in Tab 11)
 *
 * Modules:
 *   1. khqrVoice     : 🔊 KHQR Khmer Voice Alert & Anti-Fake Slip Duplicate Ref Guard
 *   2. aiOcrStockIn  : 🤖 AI Camera/Photo Invoice OCR -> 1-Click Stock-In & Cost Sync
 *   3. codOnline     : 🚚 Online Seller COD Tracker & 100x150mm Shipping Label Printer
 *   4. tgMiniApp     : ✈️ Telegram Mini App Hub & 1-Click Customer Receipt Broadcast
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_MV_PACK1_READY__) return;
    window.__SKM_MV_PACK1_READY__ = true;

    function getMV() { return window.SKM_MASTER; }

    // =========================================================================
    // 1. 🔊 KHQR KHMER VOICE ALERT (ABA-STYLE SPEAKER BOX) & ANTI-FAKE SLIP GUARD
    //    3-Layer Khmer Engine (Works on Windows, iPad, iPhone & Android!):
    //      Layer 1: Local/GitHub Pages MP3 Stitcher (audio/km/*.mp3) — 100% Offline & Instant
    //      Layer 2: Online Khmer Neural/Google TTS Audio — Works Immediately (Zero Setup)
    //      Layer 3: Browser SpeechSynthesis Fallback
    // =========================================================================
    const KM_VOICE_WORDS = {
        received: 'បានទទួលប្រាក់ចំនួន',
        dollar: 'ដុល្លារ',
        cent: 'សេន',
        riel: 'រៀល',
        thankyou: 'សូមអរគុណ',
        '0': 'សូន្យ', '1': 'មួយ', '2': 'ពីរ', '3': 'បី', '4': 'បួន',
        '5': 'ប្រាំ', '6': 'ប្រាំមួយ', '7': 'ប្រាំពីរ', '8': 'ប្រាំបី', '9': 'ប្រាំបួន',
        '10': 'ដប់', '20': 'ម្ភៃ', '30': 'សាមសិប', '40': 'សែសិប',
        '50': 'ហាសិប', '60': 'ហុកសិប', '70': 'ចិតសិប', '80': 'ប៉ែតសិប', '90': 'កៅសិប',
        '100': 'រយ', '1000': 'ពាន់', '10000': 'ម៉ឺន', '100000': 'សែន', '1000000': 'លាន'
    };

    const KM_AUDIO_BASE = './audio/km/';
    let sharedAudioCtx = null;
    const kmBufferCache = {};       // token -> AudioBuffer
    let kmLocalPackAvailable = null; // null = unchecked, true = audio/km/ exists, false = missing
    let activeAudioPlaybackId = 0;
    let currentOnlineAudioEl = null;

    function getAudioCtx() {
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            if (!sharedAudioCtx) sharedAudioCtx = new AC();
            if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume().catch(() => {});
            return sharedAudioCtx;
        } catch (_) { return null; }
    }

    function intToKhmerTokens(num) {
        let n = Math.floor(Math.abs(Number(num) || 0));
        if (n === 0) return ['0'];
        const out = [];
        if (n >= 1000000) {
            out.push(...intToKhmerTokens(Math.floor(n / 1000000)), '1000000');
            n %= 1000000;
        }
        if (n >= 100000) {
            out.push(String(Math.floor(n / 100000)), '100000');
            n %= 100000;
        }
        if (n >= 10000) {
            out.push(String(Math.floor(n / 10000)), '10000');
            n %= 10000;
        }
        if (n >= 1000) {
            out.push(String(Math.floor(n / 1000)), '1000');
            n %= 1000;
        }
        if (n >= 100) {
            out.push(String(Math.floor(n / 100)), '100');
            n %= 100;
        }
        if (n >= 10) {
            out.push(String(Math.floor(n / 10) * 10));
            n %= 10;
        }
        if (n > 0) out.push(String(n));
        return out;
    }

    function buildKhmerPaymentTokens(amount, currency = 'USD') {
        const tokens = ['received'];
        if (currency === 'KHR') {
            const val = Math.max(0, Math.round(Number(amount) || 0));
            tokens.push(...intToKhmerTokens(val), 'riel');
        } else {
            const totalCents = Math.max(0, Math.round((Number(amount) || 0) * 100));
            const dollars = Math.floor(totalCents / 100);
            const cents = totalCents % 100;
            if (dollars > 0) tokens.push(...intToKhmerTokens(dollars), 'dollar');
            if (cents > 0) tokens.push(...intToKhmerTokens(cents), 'cent');
            if (dollars === 0 && cents === 0) tokens.push('0', 'dollar');
        }
        tokens.push('thankyou');
        return tokens;
    }

    function buildKhmerPaymentPhrase(amount, currency = 'USD') {
        return buildKhmerPaymentTokens(amount, currency).map(t => KM_VOICE_WORDS[t] || t).join(' ');
    }
    window.skmBuildKhmerPaymentPhrase = buildKhmerPaymentPhrase;

    function getVoiceLangPref() {
        const MV = getMV();
        return (MV && MV.lsGet('voice_lang_pref', 'km')) || 'km';
    }

    function playBankChime() {
        try {
            const ctx = getAudioCtx();
            if (!ctx) return;
            const notes = [880, 1174.66, 1567.98];
            notes.forEach((freq, idx) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.11);
                gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.11);
                gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + idx * 0.11 + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.11 + 0.28);
                osc.connect(gain); gain.connect(ctx.destination);
                osc.start(ctx.currentTime + idx * 0.11);
                osc.stop(ctx.currentTime + idx * 0.11 + 0.3);
            });
        } catch (_) {}
    }

    // Trim leading/trailing silence from AudioBuffer so Khmer words flow naturally without choppy gaps
    function trimAudioBufferSilence(ctx, buf, threshold = 0.012) {
        try {
            const ch = buf.getChannelData(0);
            let start = 0, end = ch.length - 1;
            while (start < end && Math.abs(ch[start]) < threshold) start++;
            while (end > start && Math.abs(ch[end]) < threshold) end--;
            const padSamples = Math.floor(buf.sampleRate * 0.02);
            start = Math.max(0, start - padSamples);
            end = Math.min(ch.length - 1, end + padSamples);
            const len = Math.max(1, end - start + 1);
            const trimmed = ctx.createBuffer(buf.numberOfChannels, len, buf.sampleRate);
            for (let c = 0; c < buf.numberOfChannels; c++) {
                trimmed.copyToChannel(buf.getChannelData(c).subarray(start, end + 1), c);
            }
            return trimmed;
        } catch (_) {
            return buf;
        }
    }

    async function loadKhmerClipBuffer(token) {
        if (kmBufferCache[token]) return kmBufferCache[token];
        const ctx = getAudioCtx();
        if (!ctx) return null;
        const resp = await fetch(`${KM_AUDIO_BASE}${token}.mp3`, { cache: 'force-cache' });
        if (!resp.ok) return null;
        const arrBuf = await resp.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrBuf);
        const clean = trimAudioBufferSilence(ctx, decoded);
        kmBufferCache[token] = clean;
        return clean;
    }

    async function tryPlayLocalKhmerAudioPack(tokens, playId) {
        if (kmLocalPackAvailable === false) return false;
        try {
            const ctx = getAudioCtx();
            if (!ctx) return false;
            const probe = await loadKhmerClipBuffer(tokens[0]);
            if (!probe) {
                kmLocalPackAvailable = false;
                return false;
            }
            kmLocalPackAvailable = true;
            const buffers = await Promise.all(tokens.map(t => loadKhmerClipBuffer(t)));
            if (playId !== activeAudioPlaybackId) return true;
            if (buffers.some(b => !b)) return false;

            let offset = ctx.currentTime + 0.34; // start right after bank chime
            buffers.forEach((buf, idx) => {
                const src = ctx.createBufferSource();
                src.buffer = buf;
                src.connect(ctx.destination);
                src.start(offset);
                // Natural rhythm: slight pause after 'received', 'dollar', 'cent', 'riel'; tight flow between digits
                const tok = tokens[idx];
                const gap = (tok === 'received' || tok === 'dollar' || tok === 'cent' || tok === 'riel') ? 0.04 : -0.025;
                offset += Math.max(0.08, buf.duration + gap);
            });
            return true;
        } catch (_) {
            kmLocalPackAvailable = false;
            return false;
        }
    }

    function playSingleOnlineTtsUrl(url, playId) {
        return new Promise((resolve) => {
            if (playId !== activeAudioPlaybackId) return resolve(true);
            try {
                if (currentOnlineAudioEl) {
                    try { currentOnlineAudioEl.pause(); } catch (_) {}
                    currentOnlineAudioEl = null;
                }
                const audio = new Audio();
                audio.referrerPolicy = 'no-referrer';
                audio.preload = 'auto';
                audio.playbackRate = 1.03;
                audio.src = url;
                currentOnlineAudioEl = audio;
                let done = false;
                const finish = (ok) => {
                    if (done) return;
                    done = true;
                    resolve(ok);
                };
                const guard = setTimeout(() => finish(false), 3800);
                audio.onended = () => { clearTimeout(guard); finish(true); };
                audio.onerror = () => { clearTimeout(guard); finish(false); };
                const p = audio.play();
                if (p && typeof p.then === 'function') {
                    p.catch(() => { clearTimeout(guard); finish(false); });
                }
            } catch (_) {
                resolve(false);
            }
        });
    }

    async function tryPlayOnlineKhmerTts(phraseKm, playId) {
        if (!navigator.onLine) return false;
        const q = encodeURIComponent(phraseKm);
        const urls = [
            `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=km&q=${q}`,
            `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=km&q=${q}`
        ];
        await new Promise(r => setTimeout(r, 320)); // wait for chime
        for (const u of urls) {
            if (playId !== activeAudioPlaybackId) return true;
            const ok = await playSingleOnlineTtsUrl(u, playId);
            if (ok) return true;
        }
        return false;
    }

    function speakViaSpeechSynthesis(textKm, textEn, forceEnglish = false) {
        try {
            if (!('speechSynthesis' in window)) return;
            window.speechSynthesis.cancel();
            const voices = window.speechSynthesis.getVoices() || [];
            const kmVoice = !forceEnglish ? voices.find(v => /km|khmer/i.test((v.lang || '') + ' ' + (v.name || ''))) : null;
            const u = new SpeechSynthesisUtterance(kmVoice ? textKm : textEn);
            if (kmVoice) { u.voice = kmVoice; u.lang = kmVoice.lang || 'km-KH'; }
            else { u.lang = 'en-US'; }
            u.rate = 0.96; u.pitch = 1.04; u.volume = 1;
            setTimeout(() => { try { window.speechSynthesis.speak(u); } catch (_) {} }, 280);
        } catch (_) {}
    }

    async function speakPaymentKhmer(amountVal, currency = 'USD', langOverride) {
        playBankChime();
        const amt = Number(amountVal) || 0;
        if (amt <= 0) return;

        const playId = ++activeAudioPlaybackId;
        const lang = langOverride || getVoiceLangPref();
        const tokens = buildKhmerPaymentTokens(amt, currency);
        const phraseKm = tokens.map(t => KM_VOICE_WORDS[t] || t).join(' ');
        const textEn = currency === 'KHR'
            ? `Payment received ${Math.round(amt)} riel. Thank you.`
            : `Payment received ${amt % 1 === 0 ? amt.toFixed(0) : amt.toFixed(2)} dollars. Thank you.`;

        if (lang === 'en') {
            speakViaSpeechSynthesis(phraseKm, textEn, true);
            return;
        }

        // Layer 1: Local/GitHub Pages Khmer MP3 Pack (audio/km/*.mp3 — 100% Offline ABA-style)
        const playedLocal = await tryPlayLocalKhmerAudioPack(tokens, playId);
        if (playedLocal) return;

        // Layer 2: Instant Online Khmer TTS Audio (Works on Windows / iPad / iPhone / Android with 0 setup!)
        const playedOnline = await tryPlayOnlineKhmerTts(phraseKm, playId);
        if (playedOnline) return;

        // Layer 3: Browser SpeechSynthesis fallback
        speakViaSpeechSynthesis(phraseKm, textEn, false);
    }
    window.skmSpeakPaymentAlert = speakPaymentKhmer;

    // Probe local audio/km/ availability once silently so UI shows exact active engine badge
    (async function probeKhmerAudioPack() {
        try {
            const r = await fetch(`${KM_AUDIO_BASE}received.mp3`, { method: 'HEAD' });
            kmLocalPackAvailable = Boolean(r && r.ok);
        } catch (_) {
            kmLocalPackAvailable = false;
        }
    })();

    // Hook checkout to auto-speak on Paid when khqrVoice is ON
    function hookCheckoutVoice() {
        if (typeof window.checkout !== 'function' || window.checkout.__skmVoiceHooked) return;
        const orig = window.checkout;
        window.checkout = function (status) {
            const mv = getMV();
            const amtBefore = Number(window.cartFinalUsd) || 0;
            const res = orig.apply(this, arguments);
            if (mv && mv.isOn('khqrVoice') && status === 'paid' && amtBefore > 0) {
                const cfg = mv.getCfg();
                if (cfg.voiceAutoAnnounce !== false) speakPaymentKhmer(amtBefore, 'USD');
            }
            return res;
        };
        window.checkout.__skmVoiceHooked = true;
    }

    window._mvSetVoiceLangPref = function (lang) {
        const MV = getMV();
        MV.lsSet('voice_lang_pref', lang === 'en' ? 'en' : 'km');
        MV.toast(lang === 'en' ? '🇬🇧 បានប្តូរសំឡេងប្រកាសទៅភាសាអង់គ្លេស' : '🇰🇭 បានប្តូរសំឡេងប្រកាសទៅភាសាខ្មែរ!');
        MV.renderHub();
    };

    window._mvUpdateVoicePhrasePreview = function () {
        const amt = document.getElementById('mvVoiceTestAmt')?.value || 0;
        const cur = document.getElementById('mvVoiceTestCur')?.value || 'USD';
        const el = document.getElementById('mvVoicePhrasePreview');
        if (el) el.textContent = Number(amt) > 0 ? `🗣️ «${buildKhmerPaymentPhrase(amt, cur)}»` : '';
    };

    function renderKhqrVoiceTab(box) {
        const MV = getMV();
        const slips = MV.lsGet('verified_slips', []);
        const totalVerified = slips.reduce((s, x) => s + (Number(x.amount) || 0), 0);
        const dupBlocked = Number(MV.lsGet('dup_slip_blocked_cnt', 0)) || 0;
        const cfg = MV.getCfg();
        const voiceLang = getVoiceLangPref();
        const engineBadge = voiceLang === 'en'
            ? '<span class="skm-mv-pill blue">🇬🇧 English Voice</span>'
            : (kmLocalPackAvailable
                ? '<span class="skm-mv-pill green">🎧 ខ្មែរ Offline HD (audio/km/)</span>'
                : '<span class="skm-mv-pill blue">🇰🇭 ខ្មែរ Online (អូតូ)</span>');

        box.innerHTML = `
            <div class="skm-mv-kpis">
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">🔊 ស្ថានភាពប្រកាសសំឡេង</div><div class="skm-mv-kpi-val" style="color:#10b981;">${cfg.voiceAutoAnnounce !== false ? 'បើកស្វ័យប្រវត្តិ' : 'ចុចផ្ទាល់ដៃ'}</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">✅ Slip បានផ្ទៀងផ្ទាត់</div><div class="skm-mv-kpi-val" style="color:#38bdf8;">${slips.length} សន្លឹក</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">💵 ទឹកប្រាក់ផ្ទៀងរួច</div><div class="skm-mv-kpi-val" style="color:#10b981;">${MV.fUsd(totalVerified)}</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">🚨 ចាប់ Slip ស្ទួន/ក្លែងក្លាយ</div><div class="skm-mv-kpi-val" style="color:#ef4444;">${dupBlocked} ដង</div></div>
            </div>

            <div class="skm-mv-grid2">
                <div class="skm-mv-card">
                    <div class="skm-mv-row" style="margin-bottom:8px;">
                        <strong style="font-size:14px; color:#38bdf8;">🔊 សាកល្បងប្រកាសសំឡេងលុយចូល (Speaker Box ឥតគិតថ្លៃ)</strong>
                        ${engineBadge}
                    </div>
                    <div style="display:flex; gap:6px; margin-bottom:8px; flex-wrap:wrap;">
                        <input id="mvVoiceTestAmt" type="number" step="0.01" class="skm-mv-inp" value="15.49" placeholder="ទឹកប្រាក់..." style="flex:1; min-width:95px;" oninput="window._mvUpdateVoicePhrasePreview()">
                        <select id="mvVoiceTestCur" class="skm-mv-inp" style="width:92px;" onchange="window._mvUpdateVoicePhrasePreview()"><option value="USD">$ USD</option><option value="KHR">៛ KHR</option></select>
                        <select id="mvVoiceLangSel" class="skm-mv-inp" style="width:105px;" onchange="window._mvSetVoiceLangPref(this.value)">
                            <option value="km" ${voiceLang === 'km' ? 'selected' : ''}>🇰🇭 ខ្មែរ</option>
                            <option value="en" ${voiceLang === 'en' ? 'selected' : ''}>🇬🇧 English</option>
                        </select>
                        <button type="button" class="btn btn-success" style="white-space:nowrap;" onclick="window.skmSpeakPaymentAlert(document.getElementById('mvVoiceTestAmt').value, document.getElementById('mvVoiceTestCur').value)">🔊 បន្លឺសំឡេង</button>
                    </div>
                    <div id="mvVoicePhrasePreview" style="font-size:12px; color:#10b981; font-weight:800; margin-bottom:6px;">🗣️ «${MV.esc(buildKhmerPaymentPhrase(15.49, 'USD'))}»</div>
                    <div style="display:flex; gap:5px; flex-wrap:wrap; margin-bottom:6px;">
                        <button type="button" class="btn btn-outline" style="padding:3px 8px; font-size:11px;" onclick="document.getElementById('mvVoiceTestAmt').value='5'; document.getElementById('mvVoiceTestCur').value='USD'; window._mvUpdateVoicePhrasePreview(); window.skmSpeakPaymentAlert(5,'USD');">$5</button>
                        <button type="button" class="btn btn-outline" style="padding:3px 8px; font-size:11px;" onclick="document.getElementById('mvVoiceTestAmt').value='15.49'; document.getElementById('mvVoiceTestCur').value='USD'; window._mvUpdateVoicePhrasePreview(); window.skmSpeakPaymentAlert(15.49,'USD');">$15.49</button>
                        <button type="button" class="btn btn-outline" style="padding:3px 8px; font-size:11px;" onclick="document.getElementById('mvVoiceTestAmt').value='45500'; document.getElementById('mvVoiceTestCur').value='KHR'; window._mvUpdateVoicePhrasePreview(); window.skmSpeakPaymentAlert(45500,'KHR');">45,500 ៛</button>
                    </div>
                    <div style="font-size:11.5px; color:var(--text-muted); line-height:1.5;">
                        💡 និយាយ <b>ភាសាខ្មែរច្បាស់</b> លើគ្រប់ឧបករណ៍ (Windows, iPad, iPhone, Android) — បើដាក់ថត <code>audio/km/</code> លើ GitHub វានឹងដើរ <b>100% Offline</b> លឿនដូចប្រអប់ Speaker ធនាគារ!
                    </div>
                </div>

                <div class="skm-mv-card" style="border-color:rgba(239,68,68,0.35);">
                    <strong style="font-size:14px; color:#ef4444; display:block; margin-bottom:8px;">🛡️ ឆែកលេខប្រតិបត្តិការធនាគារ (ការពាររូប Slip ក្លែងក្លាយ / ប្រើដដែលៗ)</strong>
                    <div style="display:grid; grid-template-columns:1.3fr 1fr 0.8fr; gap:6px; margin-bottom:8px;">
                        <input id="mvSlipRef" class="skm-mv-inp" placeholder="Trx ID / Ref (ឧ. 92847102)">
                        <input id="mvSlipBank" class="skm-mv-inp" placeholder="ធនាគារ (ABA/ACLEDA)" value="ABA">
                        <input id="mvSlipAmt" type="number" step="0.01" class="skm-mv-inp" placeholder="$ ទឹកប្រាក់">
                    </div>
                    <div style="display:flex; gap:6px;">
                        <input id="mvSlipInv" class="skm-mv-inp" placeholder="លេខវិក្កយបត្រ (ជាជម្រើស)" style="flex:1;">
                        <button type="button" class="btn btn-primary" style="white-space:nowrap;" onclick="window._mvVerifyAndLogSlip()">🛡️ ផ្ទៀង &amp; កត់ត្រា</button>
                    </div>
                </div>
            </div>

            <div class="skm-mv-card">
                <div class="skm-mv-row" style="margin-bottom:8px;">
                    <strong style="font-size:13.5px;">📋 ប្រវត្តិលេខប្រតិបត្តិការធនាគារបានផ្ទៀងផ្ទាត់ (${slips.length})</strong>
                    <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:11.5px;" onclick="window._mvExportSlipsCsv()">📥 Export CSV</button>
                </div>
                <div class="skm-mv-tbl-wrap">
                    <table class="skm-mv-tbl">
                        <thead><tr><th>កាលបរិច្ឆេទ</th><th>លេខ Ref / Trx ID</th><th>ធនាគារ</th><th>ទឹកប្រាក់</th><th>វិក្កយបត្រ</th><th>អ្នកពិនិត្យ</th></tr></thead>
                        <tbody>
                            ${slips.length ? slips.slice(0, 60).map(s => `
                                <tr>
                                    <td>${MV.esc(s.date)}</td>
                                    <td><b style="font-family:monospace; color:#38bdf8;">${MV.esc(s.ref)}</b></td>
                                    <td><span class="skm-mv-pill blue">${MV.esc(s.bank)}</span></td>
                                    <td style="font-weight:800; color:#10b981;">${MV.fUsd(s.amount)}</td>
                                    <td>${MV.esc(s.invoiceId || '-')}</td>
                                    <td>${MV.esc(s.staff || '-')}</td>
                                </tr>
                            `).join('') : `<tr><td colspan="6" style="text-align:center; padding:18px; color:var(--text-muted);">មិនទាន់មានកំណត់ត្រា Slip ទេ</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    window._mvVerifyAndLogSlip = function () {
        const MV = getMV();
        const ref = (document.getElementById('mvSlipRef')?.value || '').trim().toUpperCase();
        const bank = (document.getElementById('mvSlipBank')?.value || 'ABA').trim();
        const amount = parseFloat(document.getElementById('mvSlipAmt')?.value) || 0;
        const invId = (document.getElementById('mvSlipInv')?.value || '').trim();
        if (!ref) return MV.toast('⚠️ សូមបញ្ចូលលេខ Reference / Transaction ID ពីរូប Slip!', true);

        const slips = MV.lsGet('verified_slips', []);
        const dup = slips.find(s => String(s.ref).toUpperCase() === ref);
        if (dup) {
            const cnt = (Number(MV.lsGet('dup_slip_blocked_cnt', 0)) || 0) + 1;
            MV.lsSet('dup_slip_blocked_cnt', cnt);
            MV.sendTelegram(`🚨 <b>ប្រយ័ត្ន! រកឃើញ Slip ស្ទួន / ក្លែងក្លាយ</b>\n🏪 ហាង: <b>${MV.esc(window.shopName || MV.getBranch())}</b>\n🔢 Ref ID: <code>${MV.esc(ref)}</code> (${MV.esc(bank)})\n⚠️ ធ្លាប់ប្រើរួចហើយនៅ៖ ${MV.esc(dup.date)} (${MV.fUsd(dup.amount)})`);
            if (typeof window.ksMsg === 'function') {
                window.ksMsg(`🚨 <b>ប្រយ័ត្ន! លេខ Slip នេះត្រូវបានប្រើរួចហើយ!</b><br><br>🔢 Ref: <b>${MV.esc(ref)}</b><br>📅 ធ្លាប់ប្រើនៅ៖ ${MV.esc(dup.date)}<br>💵 ចំនួន៖ <b>${MV.fUsd(dup.amount)}</b> (បុង: ${MV.esc(dup.invoiceId || '-')})`, '🚨 ការពារ Slip ក្លែងក្លាយ');
            }
            MV.renderHub();
            return;
        }

        const actor = window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'Admin';
        slips.unshift({ id: 'SL_' + Date.now(), ref, bank, amount, invoiceId: invId, staff: actor, date: new Date().toLocaleString('km-KH'), ts: Date.now() });
        MV.lsSet('verified_slips', slips.slice(0, 500));
        if (amount > 0) speakPaymentKhmer(amount, 'USD');
        MV.toast(`✅ ផ្ទៀងផ្ទាត់ Slip #${ref} (${MV.fUsd(amount)}) ជោគជ័យ!`);
        MV.renderHub();
    };

    window._mvExportSlipsCsv = function () {
        const MV = getMV();
        const slips = MV.lsGet('verified_slips', []);
        MV.downloadCsv(`KHQR_Slips_${MV.getBranch()}.csv`, ['Date', 'RefID', 'Bank', 'AmountUSD', 'InvoiceID', 'Staff'], slips.map(s => [s.date, s.ref, s.bank, s.amount, s.invoiceId, s.staff]));
    };

    // =========================================================================
    // 2. 🤖 AI INVOICE OCR -> AUTO STOCK-IN (aiOcrStockIn)
    // =========================================================================
    let ocrDraftRows = [];

    function renderAiOcrTab(box) {
        const MV = getMV();
        const cfg = MV.getCfg();
        const hasKey = Boolean((cfg.geminiApiKey || '').trim());
        const estCost = ocrDraftRows.reduce((s, r) => s + ((Number(r.qty) || 0) * (Number(r.cost) || 0)), 0);

        box.innerHTML = `
            <div class="skm-mv-card" style="background:linear-gradient(135deg,rgba(139,92,246,0.12),rgba(16,185,129,0.08));">
                <div class="skm-mv-row">
                    <div>
                        <strong style="font-size:15px; color:#a78bfa;">🤖 AI ថតរូបវិក្កយបត្រក្រដាស ➔ បញ្ចូលស្តុកអូតូ (AI Invoice OCR)</strong>
                        <div style="font-size:12px; color:var(--text-muted); margin-top:2px;">ថតរូប ឬ Upload វិក្កយបត្រទិញចូល ➔ AI អានឈ្មោះទំនិញ ចំនួន តម្លៃដើម &amp; ថ្ងៃផុតកំណត់ ➔ ចុច ១ ដងបូកចូលស្តុក!</div>
                    </div>
                    <span class="skm-mv-pill ${hasKey ? 'green' : 'amber'}">${hasKey ? '✅ Gemini Vision រួចរាល់' : '⚙️ អាចប្រើ Mode វាយ/Paste ឬដាក់ Gemini Key ក្នុង Tab 11'}</span>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:12px;">
                    <input type="file" id="mvOcrFileInp" accept="image/*" capture="environment" style="display:none;" onchange="window._mvHandleOcrPhoto(event)">
                    <button type="button" class="btn btn-primary" onclick="document.getElementById('mvOcrFileInp').click()">📸 ថតរូប / ជ្រើសរើសរូបវិក្កយបត្រ</button>
                    <button type="button" class="btn btn-outline" onclick="window._mvOpenPasteParser()">📋 Paste អត្ថបទវិក្កយបត្រ (Offline)</button>
                    <button type="button" class="btn btn-outline" onclick="window._mvAddBlankOcrRow()">➕ បន្ថែមជួរដៃ</button>
                    ${ocrDraftRows.length ? `<button type="button" class="btn btn-success" style="margin-left:auto; font-weight:900;" onclick="window._mvCommitOcrToInventory()">✅ បូកចូលស្តុកទាំង ${ocrDraftRows.length} មុខ (${MV.fUsd(estCost)})</button>` : ''}
                </div>
                <div id="mvOcrStatusMsg" style="font-size:12px; color:#38bdf8; margin-top:8px; font-weight:700;"></div>
                <div id="mvOcrPasteBox" style="display:none; margin-top:10px;">
                    <textarea id="mvOcrPasteTxt" class="skm-mv-inp" style="height:88px; padding:8px;" placeholder="Paste បញ្ជីទំនិញ ១ បន្ទាត់ ១ មុខ (ទម្រង់៖ ឈ្មោះ | ចំនួន | តម្លៃដើម | តម្លៃលក់ | ថ្ងៃផុតកំណត់)&#10;ឧ. Paracetamol 500mg | 20 | 1.20 | 2.00 | 2027-06-30"></textarea>
                    <button type="button" class="btn btn-primary" style="margin-top:6px; padding:6px 14px; font-size:12px;" onclick="window._mvParsePastedOcrLines()">⚡ បំបែកជាតារាង</button>
                </div>
            </div>

            <div class="skm-mv-card">
                <div class="skm-mv-row" style="margin-bottom:8px;">
                    <strong style="font-size:13.5px;">📋 បញ្ជីទំនិញអានបាន (អាចកែសម្រួលមុនបូកចូលស្តុក)</strong>
                    ${ocrDraftRows.length ? `<button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:11px; color:#ef4444;" onclick="window._mvClearOcrRows()">🗑️ សម្អាត</button>` : ''}
                </div>
                <div class="skm-mv-tbl-wrap">
                    <table class="skm-mv-tbl">
                        <thead><tr><th>ឈ្មោះទំនិញ</th><th style="width:72px;">ចំនួន</th><th style="width:88px;">ដើម ($)</th><th style="width:88px;">លក់ ($)</th><th style="width:82px;">ខ្នាត</th><th style="width:128px;">ផុតកំណត់</th><th style="width:70px;">ស្ថានភាព</th><th style="width:42px;"></th></tr></thead>
                        <tbody>
                            ${ocrDraftRows.length ? ocrDraftRows.map((r, i) => {
                                const exists = (window.inventory || []).some(p => p && String(p.name || '').trim().toLowerCase() === String(r.name || '').trim().toLowerCase());
                                return `<tr>
                                    <td><input class="skm-mv-inp" style="height:30px;" value="${MV.esc(r.name)}" onchange="window._mvUpdOcrRow(${i},'name',this.value)"></td>
                                    <td><input type="number" class="skm-mv-inp" style="height:30px;" value="${r.qty}" onchange="window._mvUpdOcrRow(${i},'qty',this.value)"></td>
                                    <td><input type="number" step="0.01" class="skm-mv-inp" style="height:30px;" value="${r.cost}" onchange="window._mvUpdOcrRow(${i},'cost',this.value)"></td>
                                    <td><input type="number" step="0.01" class="skm-mv-inp" style="height:30px;" value="${r.price}" onchange="window._mvUpdOcrRow(${i},'price',this.value)"></td>
                                    <td><input class="skm-mv-inp" style="height:30px;" value="${MV.esc(r.unit || 'ប្រអប់')}" onchange="window._mvUpdOcrRow(${i},'unit',this.value)"></td>
                                    <td><input type="date" class="skm-mv-inp" style="height:30px;" value="${MV.esc(r.expiry || '')}" onchange="window._mvUpdOcrRow(${i},'expiry',this.value)"></td>
                                    <td><span class="skm-mv-pill ${exists ? 'green' : 'blue'}">${exists ? '➕ បូកស្តុក' : '🆕 បង្កើតថ្មី'}</span></td>
                                    <td><button type="button" class="btn btn-outline" style="padding:3px 7px; color:#ef4444; border:none;" onclick="window._mvDelOcrRow(${i})">✕</button></td>
                                </tr>`;
                            }).join('') : `<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--text-muted);">ចុច <b>📸 ថតរូបវិក្កយបត្រ</b> ឬ <b>📋 Paste អត្ថបទ</b> ដើម្បីចាប់ផ្តើម!</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    window._mvOpenPasteParser = () => {
        const el = document.getElementById('mvOcrPasteBox');
        if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
    };
    window._mvAddBlankOcrRow = () => { ocrDraftRows.push({ name: '', qty: 1, cost: 0, price: 0, unit: 'ប្រអប់', expiry: '' }); getMV().renderHub(); };
    window._mvUpdOcrRow = (idx, key, val) => {
        if (!ocrDraftRows[idx]) return;
        ocrDraftRows[idx][key] = (key === 'qty' || key === 'cost' || key === 'price') ? (parseFloat(val) || 0) : String(val || '').trim();
    };
    window._mvDelOcrRow = (idx) => { ocrDraftRows.splice(idx, 1); getMV().renderHub(); };
    window._mvClearOcrRows = () => { ocrDraftRows = []; getMV().renderHub(); };

    window._mvParsePastedOcrLines = function () {
        const raw = (document.getElementById('mvOcrPasteTxt')?.value || '').trim();
        if (!raw) return getMV().toast('⚠️ សូមបញ្ចូលទិន្នន័យសិន!', true);
        let added = 0;
        raw.split(/\r?\n/).forEach(line => {
            const parts = line.split(/[|,\t]/).map(s => s.trim());
            if (!parts[0]) return;
            const qty = Math.max(1, parseInt(parts[1]) || 1);
            const cost = parseFloat(parts[2]) || 0;
            const price = parseFloat(parts[3]) || Number((cost * 1.25).toFixed(2));
            const expiry = (parts[4] && /^\d{4}-\d{2}-\d{2}$/.test(parts[4])) ? parts[4] : '';
            ocrDraftRows.push({ name: parts[0], qty, cost, price, unit: parts[5] || 'ប្រអប់', expiry });
            added++;
        });
        getMV().toast(`✅ បានបំបែកទំនិញ ${added} មុខ!`);
        getMV().renderHub();
    };

    window._mvHandleOcrPhoto = function (e) {
        const MV = getMV();
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const apiKey = String(MV.getCfg().geminiApiKey || '').trim();
        const stEl = document.getElementById('mvOcrStatusMsg');
        if (!apiKey) {
            if (stEl) stEl.textContent = '⚠️ មិនទាន់បានដាក់ Gemini Vision API Key ក្នុង Tab 11 ទេ — សូមដាក់ Key ដើម្បីអានរូបអូតូ ឬប្រើ Paste អត្ថបទ!';
            MV.toast('⚠️ សូមដាក់ Gemini API Key ក្នុង Tab 11 ជាមុនសិន!', true);
            e.target.value = '';
            return;
        }
        if (stEl) stEl.textContent = '⏳ AI កំពុងអានរូបភាពវិក្កយបត្រ... សូមរង់ចាំ ៣–៥ វិនាទី!';
        const reader = new FileReader();
        reader.onload = async (ev) => {
            try {
                const b64 = String(ev.target.result || '').split(',')[1] || '';
                const mime = file.type || 'image/jpeg';
                const prompt = 'Extract all purchased product line items from this supplier invoice image. Return ONLY a pure JSON array (no markdown fences) of objects with keys: name (string), qty (number), cost (unit cost in USD number), unit (string), expiry (YYYY-MM-DD or empty string).';
                const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: b64 } }] }]
                    })
                });
                const j = await resp.json();
                const txt = j?.candidates?.[0]?.content?.parts?.[0]?.text || '';
                const cleaned = txt.replace(/```json|```/gi, '').trim();
                const match = cleaned.match(/\[[\s\S]*\]/);
                const parsed = JSON.parse(match ? match[0] : cleaned);
                if (!Array.isArray(parsed) || !parsed.length) throw new Error('រកមិនឃើញមុខទំនិញក្នុងរូបភាពទេ');
                parsed.forEach(item => {
                    const cost = parseFloat(item.cost) || 0;
                    const matchInv = (window.inventory || []).find(p => p && String(p.name || '').toLowerCase() === String(item.name || '').toLowerCase());
                    ocrDraftRows.push({
                        name: String(item.name || '').trim(),
                        qty: Math.max(1, parseInt(item.qty) || 1),
                        cost,
                        price: matchInv ? (parseFloat(matchInv.price) || 0) : Number((cost * 1.25).toFixed(2)),
                        unit: String(item.unit || (matchInv && matchInv.unit) || 'ប្រអប់').trim(),
                        expiry: /^\d{4}-\d{2}-\d{2}$/.test(String(item.expiry || '')) ? String(item.expiry) : ''
                    });
                });
                MV.toast(`🤖 AI អានបានទំនិញ ${parsed.length} មុខជោគជ័យ!`);
                MV.renderHub();
            } catch (err) {
                if (stEl) stEl.textContent = '❌ AI OCR បរាជ័យ៖ ' + (err.message || 'Error');
                MV.toast('❌ AI អានរូបបរាជ័យ៖ ' + (err.message || 'Error'), true);
            }
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    };

    window._mvCommitOcrToInventory = async function () {
        const MV = getMV();
        const valid = ocrDraftRows.filter(r => r && String(r.name || '').trim());
        if (!valid.length) return MV.toast('⚠️ គ្មានមុខទំនិញត្រឹមត្រូវទេ!', true);
        if (!Array.isArray(window.inventory)) window.inventory = [];
        const bId = MV.getBranch();
        const nowIso = new Date().toISOString();
        const cloudUpserts = [];
        let updated = 0, created = 0;

        valid.forEach((r, idx) => {
            const nm = String(r.name).trim();
            const addQty = Math.max(1, parseInt(r.qty) || 1);
            const newCost = parseFloat(r.cost) || 0;
            const newPrice = parseFloat(r.price) || 0;
            const ex = window.inventory.find(p => p && String(p.name || '').trim().toLowerCase() === nm.toLowerCase());
            if (ex) {
                const oldQty = Math.max(0, parseFloat(ex.qty) || 0);
                const oldCost = parseFloat(ex.cost) || newCost;
                const avgCost = (oldQty + addQty) > 0 ? ((oldQty * oldCost) + (addQty * newCost)) / (oldQty + addQty) : newCost;
                ex.qty = oldQty + addQty;
                if (newCost > 0) ex.cost = Number(avgCost.toFixed(2));
                if (newPrice > 0 && !(parseFloat(ex.price) > 0)) ex.price = newPrice;
                if (r.expiry) ex.expiry = r.expiry;
                updated++;
                cloudUpserts.push(ex);
            } else {
                const nid = 'OCR_' + Date.now() + '_' + idx;
                const prod = {
                    id: nid, customId: nid, name: nm, category: 'នាំចូល (AI OCR)',
                    cost: newCost, price: newPrice, riel: Math.round(newPrice * (window.cartRate || 4000)),
                    qty: addQty, unit: r.unit || 'ប្រអប់', expiry: r.expiry || '', image: '', desc: 'AI OCR Stock-In'
                };
                window.inventory.unshift(prod);
                created++;
                cloudUpserts.push(prod);
            }
            if (typeof window.logAction === 'function') {
                window.logAction('add', nm, addQty, `🤖 AI OCR Stock-In (ដើម $${newCost.toFixed(2)})`, window.activeUser);
            }
        });

        localStorage.setItem(window.getBranchKey('inv_pro'), JSON.stringify(window.inventory));
        if (window.supabaseClient && navigator.onLine && cloudUpserts.length) {
            try {
                const rows = cloudUpserts.map(p => ({
                    id: String(p.id), branch_id: bId, custom_id: p.customId || p.id, name: p.name, category: p.category || '',
                    cost: parseFloat(p.cost) || 0, price: parseFloat(p.price) || 0, riel: parseFloat(p.riel) || 0,
                    qty: parseInt(p.qty) || 0, unit: p.unit || '', condition: p.condition || '', expiry: p.expiry || '',
                    image: p.image || '', description: p.desc || '', updated_at: nowIso
                }));
                await window.supabaseClient.from('pos_products').upsert(rows, { onConflict: 'id' });
                if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
            } catch (e) { console.warn('AI OCR Cloud Sync warning:', e); }
        }
        ocrDraftRows = [];
        if (typeof window.updateCategories === 'function') window.updateCategories();
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
        MV.toast(`✅ បូកចូលស្តុកជោគជ័យ! (អាប់ដេត ${updated} • ថ្មី ${created})`);
        MV.renderHub();
    };

    // =========================================================================
    // 3. 🚚 ONLINE SELLER COD TRACKER & 100x150mm LABEL PRINTER (codOnline)
    // =========================================================================
    const COD_STATUSES = [
        { k: 'packing', lbl: '📦 រៀបចំឥវ៉ាន់', cls: 'amber' },
        { k: 'shipping', lbl: '🚚 កំពុងដឹក', cls: 'blue' },
        { k: 'delivered', lbl: '✅ ដល់ដៃភ្ញៀវ (រង់ចាំលុយ COD)', cls: 'purple' },
        { k: 'settled', lbl: '💵 វេរលុយ COD រួច', cls: 'green' },
        { k: 'returned', lbl: '↩️ បង្វិលមកវិញ', cls: 'red' }
    ];

    function renderCodOnlineTab(box) {
        const MV = getMV();
        const shipments = MV.lsGet('cod_shipments', []);
        const pendingCod = shipments.filter(s => s.status === 'shipping' || s.status === 'delivered').reduce((a, b) => a + (Number(b.codUsd) || 0), 0);
        const settledCod = shipments.filter(s => s.status === 'settled').reduce((a, b) => a + (Number(b.codUsd) || 0), 0);
        const retCnt = shipments.filter(s => s.status === 'returned').length;
        const recentInvs = (window.invoices || []).slice(0, 25);
        const defCarrier = MV.getCfg().codDefaultCarrier || 'J&T Express';

        box.innerHTML = `
            <div class="skm-mv-kpis">
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">📦 កញ្ចប់ឥវ៉ាន់សរុប</div><div class="skm-mv-kpi-val">${shipments.length}</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">⏳ លុយ COD នៅជាប់ក្រុមហ៊ុនដឹក</div><div class="skm-mv-kpi-val" style="color:#f59e0b;">${MV.fUsd(pendingCod)}</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">💵 លុយ COD ទទួលបានរួច</div><div class="skm-mv-kpi-val" style="color:#10b981;">${MV.fUsd(settledCod)}</div></div>
                <div class="skm-mv-kpi"><div class="skm-mv-kpi-lbl">↩️ ឥវ៉ាន់បង្វិល (Return)</div><div class="skm-mv-kpi-val" style="color:#ef4444;">${retCnt}</div></div>
            </div>

            <div class="skm-mv-card">
                <div class="skm-mv-row" style="margin-bottom:10px;">
                    <strong style="font-size:14px; color:#38bdf8;">➕ បង្កើតស្លាកដឹកជញ្ជូន &amp; កត់ត្រា COD ថ្មី</strong>
                    <select id="mvCodImportInv" class="skm-mv-inp" style="max-width:280px;" onchange="window._mvFillCodFromInvoice(this.value)">
                        <option value="">⚡ ទាញព័ត៌មានពីវិក្កយបត្រ POS...</option>
                        ${recentInvs.map(i => `<option value="${MV.esc(i.id)}">${MV.esc(i.id)} — ${MV.esc(i.customerName || 'ទូទៅ')} (${MV.fUsd(i.totalAmount || i.total)})</option>`).join('')}
                    </select>
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:8px;">
                    <input id="mvCodName" class="skm-mv-inp" placeholder="ឈ្មោះអ្នកទទួល *">
                    <input id="mvCodPhone" class="skm-mv-inp" placeholder="លេខទូរស័ព្ទភ្ញៀវ *">
                    <input id="mvCodAddr" class="skm-mv-inp" placeholder="ខេត្ត/ក្រុង & អាសយដ្ឋាន *">
                    <select id="mvCodCarrier" class="skm-mv-inp">
                        ${['J&T Express', 'វីរៈប៊ុនថាំ (VET)', 'CE Express', 'Grab / Foodpanda', 'អ្នកដឹកផ្ទាល់ខ្លួន'].map(c => `<option value="${c}" ${c === defCarrier ? 'selected' : ''}>🚚 ${c}</option>`).join('')}
                    </select>
                    <input id="mvCodAmt" type="number" step="0.01" class="skm-mv-inp" placeholder="ទឹកប្រាក់ត្រូវទារ COD ($)">
                    <input id="mvCodFee" type="number" step="0.01" class="skm-mv-inp" placeholder="សេវាដឹក ($)" value="1.50">
                    <input id="mvCodNote" class="skm-mv-inp" placeholder="មុខទំនិញ / ចំណាំ">
                    <button type="button" class="btn btn-primary" onclick="window._mvAddCodShipment()">➕ រក្សាទុក &amp; បង្កើតស្លាក</button>
                </div>
            </div>

            <div class="skm-mv-card">
                <div class="skm-mv-row" style="margin-bottom:8px;">
                    <strong style="font-size:13.5px;">📋 បញ្ជីបញ្ញើ &amp; តាមដានលុយ COD</strong>
                    <div style="display:flex; gap:6px;">
                        <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:11.5px;" onclick="window._mvSendCodTelegram()">📲 ផ្ញើសង្ខេប COD ទៅ Telegram</button>
                        <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:11.5px;" onclick="window._mvExportCodCsv()">📥 Export CSV</button>
                    </div>
                </div>
                <div class="skm-mv-tbl-wrap">
                    <table class="skm-mv-tbl">
                        <thead><tr><th>លេខកូដ</th><th>អ្នកទទួល / ទីតាំង</th><th>ក្រុមហ៊ុនដឹក</th><th>COD ($)</th><th>ស្ថានភាព</th><th>សកម្មភាព</th></tr></thead>
                        <tbody>
                            ${shipments.length ? shipments.slice(0, 80).map((s, idx) => {
                                const st = COD_STATUSES.find(x => x.k === s.status) || COD_STATUSES[0];
                                return `<tr>
                                    <td><b>${MV.esc(s.code)}</b><div style="font-size:10.5px; color:var(--text-muted);">${MV.esc(s.date)}</div></td>
                                    <td><b>${MV.esc(s.name)}</b> (${MV.esc(s.phone)})<div style="font-size:11px; color:var(--text-muted);">${MV.esc(s.address)} ${s.note ? '• ' + MV.esc(s.note) : ''}</div></td>
                                    <td><span class="skm-mv-pill blue">${MV.esc(s.carrier)}</span></td>
                                    <td style="font-weight:900; color:#f59e0b;">${MV.fUsd(s.codUsd)}<div style="font-size:10px; color:var(--text-muted);">ដឹក: ${MV.fUsd(s.shipFee)}</div></td>
                                    <td>
                                        <select class="skm-mv-inp" style="height:30px; font-size:11px; min-width:140px;" onchange="window._mvChangeCodStatus(${idx}, this.value)">
                                            ${COD_STATUSES.map(o => `<option value="${o.k}" ${o.k === s.status ? 'selected' : ''}>${o.lbl}</option>`).join('')}
                                        </select>
                                    </td>
                                    <td style="white-space:nowrap;">
                                        <button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:11px;" onclick="window._mvPrintCodLabel(${idx})">🖨️ ស្លាក 100×150</button>
                                        <button type="button" class="btn btn-outline" style="padding:4px 7px; font-size:11px; color:#ef4444; border:none;" onclick="window._mvDelCod(${idx})">🗑️</button>
                                    </td>
                                </tr>`;
                            }).join('') : `<tr><td colspan="6" style="text-align:center; padding:20px; color:var(--text-muted);">មិនទាន់មានបញ្ញើ Online/COD ទេ</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    window._mvFillCodFromInvoice = function (invId) {
        const inv = (window.invoices || []).find(i => i && String(i.id) === String(invId));
        if (!inv) return;
        document.getElementById('mvCodName').value = inv.customerName || inv.customer || '';
        document.getElementById('mvCodPhone').value = inv.customerPhone || inv.phone || '';
        const rem = Math.max(0, (parseFloat(inv.totalAmount || inv.total || 0)) - (parseFloat(inv.paidUsd || inv.paidAmount || 0)));
        document.getElementById('mvCodAmt').value = (rem > 0 ? rem : (parseFloat(inv.totalAmount || inv.total || 0))).toFixed(2);
        const itemsStr = (inv.items || []).map(it => `${it.name} x${it.cartQty || it.qty || 1}`).join(', ');
        document.getElementById('mvCodNote').value = itemsStr.slice(0, 120);
    };

    window._mvAddCodShipment = function () {
        const MV = getMV();
        const name = (document.getElementById('mvCodName')?.value || '').trim();
        const phone = (document.getElementById('mvCodPhone')?.value || '').trim();
        const address = (document.getElementById('mvCodAddr')?.value || '').trim();
        const carrier = document.getElementById('mvCodCarrier')?.value || 'J&T Express';
        const codUsd = parseFloat(document.getElementById('mvCodAmt')?.value) || 0;
        const shipFee = parseFloat(document.getElementById('mvCodFee')?.value) || 0;
        const note = (document.getElementById('mvCodNote')?.value || '').trim();
        if (!name || !phone) return MV.toast('⚠️ សូមបញ្ចូលឈ្មោះ និងលេខទូរស័ព្ទអ្នកទទួល!', true);
        const list = MV.lsGet('cod_shipments', []);
        list.unshift({
            code: 'COD-' + String(Date.now()).slice(-6),
            name, phone, address: address || 'ភ្នំពេញ', carrier, codUsd, shipFee, note,
            status: 'packing', date: MV.fDate(Date.now()), ts: Date.now()
        });
        MV.lsSet('cod_shipments', list.slice(0, 500));
        MV.toast('✅ បានបង្កើតបញ្ញើ COD រួចរាល់!');
        MV.renderHub();
    };

    window._mvChangeCodStatus = (idx, nextSt) => {
        const MV = getMV();
        const list = MV.lsGet('cod_shipments', []);
        if (!list[idx]) return;
        list[idx].status = nextSt;
        MV.lsSet('cod_shipments', list);
        MV.toast('✅ បានអាប់ដេតស្ថានភាពដឹកជញ្ជូន!');
        MV.renderHub();
    };
    window._mvDelCod = (idx) => {
        const MV = getMV();
        const list = MV.lsGet('cod_shipments', []);
        list.splice(idx, 1);
        MV.lsSet('cod_shipments', list);
        MV.renderHub();
    };
    window._mvPrintCodLabel = function (idx) {
        const MV = getMV();
        const s = MV.lsGet('cod_shipments', [])[idx];
        if (!s) return;
        const rate = parseFloat(window.cartRate || 4000) || 4000;
        const codRiel = Math.round((Number(s.codUsd) || 0) * rate);
        const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(s.code + '|' + s.phone + '|COD:' + s.codUsd)}`;
        const html = `
            <div style="border:2.5px solid #000; border-radius:8px; padding:10px; font-size:13px; line-height:1.45;">
                <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #000; padding-bottom:6px; margin-bottom:8px;">
                    <div>
                        <div style="font-size:17px; font-weight:900;">${MV.esc(window.shopName || 'SKM SHOP')}</div>
                        <div style="font-size:11px;">អ្នកផ្ញើ: ${MV.esc(window.shopPhone || '-')}</div>
                    </div>
                    <div style="text-align:right;">
                        <div style="background:#000; color:#fff; padding:3px 9px; font-weight:900; font-size:13px; border-radius:4px;">${MV.esc(s.carrier)}</div>
                        <div style="font-size:11px; font-weight:800; margin-top:2px;">${MV.esc(s.code)}</div>
                    </div>
                </div>
                <div style="border:1.5px solid #000; border-radius:6px; padding:8px; margin-bottom:8px;">
                    <div style="font-size:11px; font-weight:800;">អ្នកទទួល (TO):</div>
                    <div style="font-size:18px; font-weight:900;">${MV.esc(s.name)}</div>
                    <div style="font-size:17px; font-weight:900;">📞 ${MV.esc(s.phone)}</div>
                    <div style="font-size:13px; font-weight:700; margin-top:3px;">📍 ${MV.esc(s.address)}</div>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; border:2px solid #000; border-radius:6px; padding:8px; background:#f8fafc;">
                    <div>
                        <div style="font-size:11px; font-weight:800;">ទឹកប្រាក់ត្រូវប្រមូល (COD):</div>
                        <div style="font-size:26px; font-weight:900;">${s.codUsd > 0 ? MV.fUsd(s.codUsd) : 'PAID ($0)'}</div>
                        ${s.codUsd > 0 ? `<div style="font-size:13px; font-weight:800;">${codRiel.toLocaleString()} ៛</div>` : ''}
                    </div>
                    <img src="${qrUrl}" style="width:76px; height:76px; object-fit:contain;">
                </div>
                ${s.note ? `<div style="margin-top:8px; font-size:12px; border-top:1px dashed #000; padding-top:5px;"><b>ទំនិញ៖</b> ${MV.esc(s.note)}</div>` : ''}
            </div>`;
        MV.printCleanHtml(html, '100mm 150mm', 4);
    };
    window._mvSendCodTelegram = () => {
        const MV = getMV();
        const list = MV.lsGet('cod_shipments', []);
        const pend = list.filter(s => s.status === 'shipping' || s.status === 'delivered');
        const tot = pend.reduce((a, b) => a + (Number(b.codUsd) || 0), 0);
        const msg = `🚚 <b>សង្ខេបបញ្ញើ Online &amp; លុយ COD (${MV.esc(window.shopName || MV.getBranch())})</b>\n📦 កំពុងរង់ចាំទូទាត់ COD៖ <b>${pend.length} កញ្ចប់</b>\n💵 ទឹកប្រាក់ COD សរុប៖ <b>${MV.fUsd(tot)}</b>\n` + pend.slice(0, 12).map((s, i) => `${i + 1}. ${MV.esc(s.name)} (${MV.esc(s.carrier)}) — <b>${MV.fUsd(s.codUsd)}</b>`).join('\n');
        MV.sendTelegram(msg).then(ok => { if (ok) MV.toast('📲 ផ្ញើសង្ខេប COD ចូល Telegram ជោគជ័យ!'); });
    };
    window._mvExportCodCsv = () => {
        const MV = getMV();
        const list = MV.lsGet('cod_shipments', []);
        MV.downloadCsv(`COD_Shipments_${MV.getBranch()}.csv`, ['Code', 'Date', 'Receiver', 'Phone', 'Address', 'Carrier', 'COD_USD', 'ShipFee', 'Status', 'Note'], list.map(s => [s.code, s.date, s.name, s.phone, s.address, s.carrier, s.codUsd, s.shipFee, s.status, s.note]));
    };

    // =========================================================================
    // 4. ✈️ TELEGRAM MINI APP & AUTO CUSTOMER RECEIPT (tgMiniApp)
    // =========================================================================
    function renderTgMiniAppTab(box) {
        const MV = getMV();
        const baseDir = window.location.origin + window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/') + 1);
        const miniAppUrl = `${baseDir}menu_app.html?branch=${encodeURIComponent(MV.getBranch())}&tg=1`;
        const recentInvs = (window.invoices || []).slice(0, 20);

        box.innerHTML = `
            <div class="skm-mv-card" style="background:linear-gradient(135deg,rgba(14,165,233,0.14),rgba(139,92,246,0.1));">
                <strong style="font-size:15px; color:#38bdf8;">✈️ តំណភ្ជាប់ហាងក្នុង Telegram Mini App (បើកទិញផ្ទាល់ក្នុង Telegram)</strong>
                <div style="display:flex; gap:8px; margin-top:10px; flex-wrap:wrap;">
                    <input class="skm-mv-inp" readonly value="${MV.esc(miniAppUrl)}" style="flex:1; min-width:240px;">
                    <button type="button" class="btn btn-primary" onclick="window.SKM_MASTER.copyText('${MV.escJs(miniAppUrl)}')">📋 Copy Mini App URL</button>
                    <button type="button" class="btn btn-outline" onclick="window.open('${MV.escJs(miniAppUrl)}','_blank')">👁️ សាកបើកមើល</button>
                </div>
                <div style="font-size:12px; color:var(--text-muted); margin-top:8px; line-height:1.6;">
                    <b>របៀបភ្ជាប់ចូល Telegram Bot (@BotFather) ក្នុង ៣០ វិនាទី៖</b>
                    1) ចូល <code>@BotFather</code> វាយ <code>/setmenubutton</code> ➔ រើស Bot ហាងរបស់អ្នក ➔ Paste តំណភ្ជាប់ខាងលើ ➔ ដាក់ឈ្មោះប៊ូតុង <b>«🛒 ទិញទំនិញ»</b>។
                </div>
            </div>

            <div class="skm-mv-grid2">
                <div class="skm-mv-card">
                    <strong style="font-size:14px; color:#10b981; display:block; margin-bottom:8px;">🧾 ផ្ញើវិក្កយបត្រឌីជីថល ➔ Telegram ភ្ញៀវ/ក្រុម</strong>
                    <select id="mvTgInvSel" class="skm-mv-inp" style="margin-bottom:8px;">
                        ${recentInvs.map(i => `<option value="${MV.esc(i.id)}">${MV.esc(i.id)} — ${MV.esc(i.customerName || 'ទូទៅ')} (${MV.fUsd(i.totalAmount || i.total)})</option>`).join('') || '<option value="">គ្មានវិក្កយបត្រ</option>'}
                    </select>
                    <input id="mvTgCustomCid" class="skm-mv-inp" style="margin-bottom:8px;" placeholder="Chat ID ភ្ញៀវ (ទទេ = ផ្ញើចូល Group ហាង)">
                    <button type="button" class="btn btn-success" style="width:100%;" onclick="window._mvSendInvToTelegram()">✈️ ផ្ញើវិក្កយបត្រភ្លាម</button>
                </div>

                <div class="skm-mv-card">
                    <strong style="font-size:14px; color:#f59e0b; display:block; margin-bottom:8px;">📢 ផ្ញើសារប្រូម៉ូសិនភ្ជាប់ Link Mini App ទៅ Telegram</strong>
                    <textarea id="mvTgPromoMsg" class="skm-mv-inp" style="height:76px; padding:8px; margin-bottom:8px;" placeholder="សរសេរសារប្រូម៉ូសិន... (ឧ. ប្រូម៉ូសិនចុងសប្តាហ៍ បញ្ចុះតម្លៃ ១០% គ្រប់មុខ!)"></textarea>
                    <button type="button" class="btn btn-primary" style="width:100%;" onclick="window._mvBroadcastTgPromo('${MV.escJs(miniAppUrl)}')">📢 ផ្ញើសារប្រូម៉ូសិនឥឡូវ</button>
                </div>
            </div>
        `;
    }

    window._mvSendInvToTelegram = async () => {
        const MV = getMV();
        const invId = document.getElementById('mvTgInvSel')?.value;
        const cid = (document.getElementById('mvTgCustomCid')?.value || '').trim();
        const inv = (window.invoices || []).find(i => i && String(i.id) === String(invId));
        if (!inv) return MV.toast('⚠️ សូមជ្រើសវិក្កយបត្រ!', true);
        const lines = (inv.items || []).map((it, idx) => `${idx + 1}. ${MV.esc(it.name)} ×${it.cartQty || it.qty || 1} = <b>${MV.fUsd((parseFloat(it.price) || 0) * (parseFloat(it.cartQty || it.qty) || 1))}</b>`).join('\n');
        const msg = `🧾 <b>វិក្កយបត្រឌីជីថល — ${MV.esc(window.shopName || MV.getBranch())}</b>\nលេខបុង៖ <code>${MV.esc(inv.id)}</code>\nអតិថិជន៖ <b>${MV.esc(inv.customerName || 'ទូទៅ')}</b>\n──────────────\n${lines}\n──────────────\n💰 សរុប៖ <b>${MV.fUsd(inv.totalAmount || inv.total)}</b> (${inv.status === 'paid' ? '✅ ទូទាត់រួច' : '⏳ រង់ចាំទូទាត់'})`;
        const ok = await MV.sendTelegram(msg, cid);
        if (ok) MV.toast('✈️ ផ្ញើវិក្កយបត្រចូល Telegram ជោគជ័យ!');
    };

    window._mvBroadcastTgPromo = async (url) => {
        const MV = getMV();
        const txt = (document.getElementById('mvTgPromoMsg')?.value || '').trim();
        if (!txt) return MV.toast('⚠️ សូមសរសេរខ្លឹមសារប្រូម៉ូសិនសិន!', true);
        const msg = `🎉 <b>${MV.esc(window.shopName || MV.getBranch())}</b>\n\n${MV.esc(txt)}\n\n🛒 ចុចកុម្ម៉ង់ផ្ទាល់នៅទីនេះ៖\n${url}`;
        const ok = await MV.sendTelegram(msg);
        if (ok) MV.toast('📢 ផ្ញើសារប្រូម៉ូសិនទៅ Telegram ជោគជ័យ!');
    };

    function registerAll() {
        const MV = getMV();
        if (!MV || !MV.registerTab) return setTimeout(registerAll, 250);
        hookCheckoutVoice();
        MV.registerTab({ id: 'khqr_voice', flag: 'khqrVoice', order: 10, icon: '🔊', label: 'សំឡេងលុយចូល & ការពារ Slip', render: renderKhqrVoiceTab });
        MV.registerTab({ id: 'ai_ocr_stock', flag: 'aiOcrStockIn', order: 20, icon: '🤖', label: 'AI ស្កេនបុងចូលស្តុក', render: renderAiOcrTab });
        MV.registerTab({ id: 'cod_online', flag: 'codOnline', order: 30, icon: '🚚', label: 'លក់ Online & លុយ COD', render: renderCodOnlineTab, getBadge: () => MV.lsGet('cod_shipments', []).filter(s => s.status === 'delivered').length });
        MV.registerTab({ id: 'tg_mini_app', flag: 'tgMiniApp', order: 40, icon: '✈️', label: 'Telegram Mini App', render: renderTgMiniAppTab });
    }
    registerAll();
})();