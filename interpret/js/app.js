/* INTERPRET · 2인 실시간 통역 (sajangtip.com/interpret/)
   위(상대방) ↔ 아래(나) 분할 화면 · 마주 앉아서 쓰는 2인 통역
   1) 말하기(SpeechRecognition) → 번역 → 상대 언어로 크게 표시 + 자동으로 읽어 주기
   2) 번역: Gemini(ByOK) 1순위 → MyMemory 무료 번역 폴백
   3) 음성: Gemini TTS 1순위 → 기기 내장 TTS(speechSynthesis) 폴백
   Gemini 키·모델·음성 설정은 /talk/ 와 같은 localStorage 키 이름을 공유한다. */
(function () {
  'use strict';

  // ───────────────────────── 언어 (8개국) ─────────────────────────
  var LANGS = [
    { code: 'ko', flag: '🇰🇷', name: '한국어',   bcp: 'ko-KR', mm: 'ko',    gem: 'Korean',             ttsBcp: 'ko-KR', ttsEn: 'Korean',           ttsTest: '안녕하세요. 만나서 반갑습니다.' },
    { code: 'en', flag: '🇺🇸', name: '영어',     bcp: 'en-US', mm: 'en-US', gem: 'English',            ttsBcp: 'en-US', ttsEn: 'English',          ttsTest: 'Hello. Nice to meet you.' },
    { code: 'ja', flag: '🇯🇵', name: '일본어',   bcp: 'ja-JP', mm: 'ja-JP', gem: 'Japanese',           ttsBcp: 'ja-JP', ttsEn: 'Japanese',         ttsTest: 'こんにちは。はじめまして。' },
    { code: 'zh', flag: '🇨🇳', name: '중국어',   bcp: 'zh-CN', mm: 'zh-CN', gem: 'Simplified Chinese', ttsBcp: 'cmn-CN', ttsEn: 'Mandarin Chinese', ttsTest: '你好，很高兴认识你。' },
    { code: 'vi', flag: '🇻🇳', name: '베트남어', bcp: 'vi-VN', mm: 'vi-VN', gem: 'Vietnamese',         ttsBcp: 'vi-VN', ttsEn: 'Vietnamese',       ttsTest: 'Xin chào, rất vui được gặp bạn.' },
    { code: 'th', flag: '🇹🇭', name: '태국어',   bcp: 'th-TH', mm: 'th-TH', gem: 'Thai',               ttsBcp: 'th-TH', ttsEn: 'Thai',             ttsTest: 'สวัสดีค่ะ ยินดีที่ได้รู้จัก' },
    { code: 'es', flag: '🇪🇸', name: '스페인어', bcp: 'es-ES', mm: 'es-ES', gem: 'Spanish',            ttsBcp: 'es-ES', ttsEn: 'Spanish',          ttsTest: 'Hola. Encantado de conocerte.' },
    { code: 'fr', flag: '🇫🇷', name: '프랑스어', bcp: 'fr-FR', mm: 'fr-FR', gem: 'French',             ttsBcp: 'fr-FR', ttsEn: 'French',           ttsTest: 'Bonjour. Enchanté de vous rencontrer.' }
  ];
  var LB = {};
  LANGS.forEach(function (l) { LB[l.code] = l; });

  // ───────────────────────── 매장 프리셋 (?store=<slug>) ─────────────────────────
  // interpret/stores.js 가 window.INTERPRET_STORES 를 채운다.
  // ?store= 가 없으면 PRESET 은 null → 배지·문구 칩 모두 뜨지 않고 기본 통역 화면 그대로.
  var PRESET = (function () {
    var reg = window.INTERPRET_STORES;
    if (!reg || typeof reg.getStore !== 'function') return null;
    var slug = '';
    try { slug = (new URLSearchParams(location.search).get('store') || '').trim(); } catch (e) { slug = ''; }
    if (!slug) return null;
    var st = null;
    try { st = reg.getStore(slug); } catch (e2) { st = null; }
    if (!st || !Array.isArray(st.phrases) || !st.phrases.length) return null;
    return st;
  })();
  function presetText(phrase, langCode) {
    var reg = window.INTERPRET_STORES;
    if (reg && typeof reg.textOf === 'function') return String(reg.textOf(phrase, langCode) || '');
    var t = (phrase && phrase.text) || {};
    return String(t[langCode] || t.ko || '');
  }

  // 국기 (기기·브라우저마다 이모지 국기 표시가 달라서 작은 SVG 로 직접 그린다)
  var FLAGS = {
    ko: '<svg viewBox="0 0 24 16" preserveAspectRatio="none"><rect width="24" height="16" fill="#fff"/><g transform="translate(12 8)"><circle r="4" fill="#0047a0"/><path d="M-4 0A4 4 0 0 1 4 0A2 2 0 0 1 0 0A2 2 0 0 0-4 0Z" fill="#cd2e3a"/></g><g stroke="#0f172a" stroke-width="1" stroke-linecap="round"><path d="M3 5.6L5.6 4.2M3 7.4L5.6 6M21 5.6L18.4 4.2M21 7.4L18.4 6M3 10.4L5.6 11.8M3 8.6L5.6 10M21 10.4L18.4 11.8M21 8.6L18.4 10"/></g></svg>',
    en: '<svg viewBox="0 0 24 16" preserveAspectRatio="none"><rect width="24" height="16" fill="#fff"/><g fill="#b22234"><rect y="0" width="24" height="1.23"/><rect y="2.46" width="24" height="1.23"/><rect y="4.92" width="24" height="1.23"/><rect y="7.38" width="24" height="1.23"/><rect y="9.85" width="24" height="1.23"/><rect y="12.31" width="24" height="1.23"/><rect y="14.77" width="24" height="1.23"/></g><rect width="10" height="8.62" fill="#3c3b6e"/><g fill="#fff"><circle cx="1.6" cy="1.8" r=".5"/><circle cx="3.8" cy="1.8" r=".5"/><circle cx="6" cy="1.8" r=".5"/><circle cx="8.2" cy="1.8" r=".5"/><circle cx="1.6" cy="4.3" r=".5"/><circle cx="3.8" cy="4.3" r=".5"/><circle cx="6" cy="4.3" r=".5"/><circle cx="8.2" cy="4.3" r=".5"/><circle cx="1.6" cy="6.8" r=".5"/><circle cx="3.8" cy="6.8" r=".5"/><circle cx="6" cy="6.8" r=".5"/><circle cx="8.2" cy="6.8" r=".5"/></g></svg>',
    ja: '<svg viewBox="0 0 24 16" preserveAspectRatio="none"><rect width="24" height="16" fill="#fff"/><circle cx="12" cy="8" r="4.2" fill="#bc002d"/></svg>',
    zh: '<svg viewBox="0 0 24 16" preserveAspectRatio="none"><rect width="24" height="16" fill="#de2910"/><g fill="#ffde00"><path d="M4.6 2.1L5.22 3.75L6.98 3.83L5.6 4.92L6.07 6.62L4.6 5.65L3.13 6.62L3.6 4.92L2.22 3.83L3.98 3.75Z"/><path d="M9.1 1.15L9.31 1.71L9.91 1.74L9.44 2.11L9.6 2.69L9.1 2.36L8.6 2.69L8.76 2.11L8.29 1.74L8.89 1.71Z"/><path d="M11.2 2.55L11.41 3.11L12.01 3.14L11.54 3.51L11.7 4.09L11.2 3.76L10.7 4.09L10.86 3.51L10.39 3.14L10.99 3.11Z"/><path d="M11.2 5.15L11.41 5.71L12.01 5.74L11.54 6.11L11.7 6.69L11.2 6.36L10.7 6.69L10.86 6.11L10.39 5.74L10.99 5.71Z"/><path d="M9.1 6.55L9.31 7.11L9.91 7.14L9.44 7.51L9.6 8.09L9.1 7.76L8.6 8.09L8.76 7.51L8.29 7.14L8.89 7.11Z"/></g></svg>',
    vi: '<svg viewBox="0 0 24 16" preserveAspectRatio="none"><rect width="24" height="16" fill="#da251d"/><path d="M12 4.2L12.94 6.71L15.61 6.83L13.52 8.49L14.23 11.07L12 9.6L9.77 11.07L10.48 8.49L8.39 6.83L11.06 6.71Z" fill="#ffff00"/></svg>',
    th: '<svg viewBox="0 0 24 16" preserveAspectRatio="none"><rect width="24" height="16" fill="#f4f5f8"/><rect width="24" height="2.67" fill="#a51931"/><rect y="13.33" width="24" height="2.67" fill="#a51931"/><rect y="5.33" width="24" height="5.34" fill="#2d2a4a"/></svg>',
    es: '<svg viewBox="0 0 24 16" preserveAspectRatio="none"><rect width="24" height="16" fill="#aa151b"/><rect y="4" width="24" height="8" fill="#f1bf00"/><rect x="5.4" y="6.2" width="2.2" height="3.6" rx=".4" fill="#aa151b"/><rect x="6" y="5.5" width="1" height="1" fill="#f1bf00"/></svg>',
    fr: '<svg viewBox="0 0 24 16" preserveAspectRatio="none"><rect width="24" height="16" fill="#fff"/><rect width="8" height="16" fill="#0055a4"/><rect x="16" width="8" height="16" fill="#ef4135"/></svg>'
  };
  function updateFlags() {
    var ft = $('#flagTop'), fb = $('#flagBottom');
    if (ft) ft.innerHTML = FLAGS[S.langB] || '';
    if (fb) fb.innerHTML = FLAGS[S.langA] || '';
  }

  // ───────────────────────── 저장소 ─────────────────────────
  var K = {
    langA: 'interpret.langA',       // 아래(나)
    langB: 'interpret.langB',       // 위(상대방)
    flip: 'interpret.flip',
    hist: 'interpret.history.v1',
    cache: 'interpret.cache.v1',
    // ▼ /talk/ 와 공유하는 키 (키를 다시 입력하지 않아도 됨)
    key: 'talk.gemini.key',
    model: 'talk.gemini.model',
    keydiag: 'talk.keydiag.v1',
    ttsEngine: 'talk.tts.engine',
    ttsVoice: 'talk.tts.voice',
    ttsModel: 'talk.tts.model',
    ttsModels: 'talk.tts.models'
  };
  var store = {
    get: function (k, d) {
      try {
        var raw = localStorage.getItem(k);
        if (raw == null) return d;
        try { return JSON.parse(raw); } catch (e) { return raw; }
      } catch (e) { return d; }
    },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var S = {
    langA: LB[store.get(K.langA, 'ko')] ? store.get(K.langA, 'ko') : 'ko',
    langB: LB[store.get(K.langB, 'ja')] ? store.get(K.langB, 'ja') : 'ja',
    flip: store.get(K.flip, false) === true,
    hist: [],
    typing: { me: false, partner: false },
    listening: null,
    phrase: null,
    txSeq: 0
  };
  var savedHist = store.get(K.hist, []);
  S.hist = Array.isArray(savedHist) ? savedHist.filter(function (m) {
    return m && typeof m.src === 'string' && typeof m.dst === 'string' && LB[m.srcLang] && LB[m.dstLang];
  }) : [];

  var txCache = store.get(K.cache, {});
  if (!txCache || typeof txCache !== 'object') txCache = {};

  // DOM 판별: 위 = 상대방(partner), 아래 = 나(me)
  var SIDE = {
    me: {
      isTop: false, panel: 'panelBottom', box: 'textBottom', big: 'bigBottom', sub: 'subBottom',
      mic: 'micBottom', kb: 'kbBottom', play: 'playBottom', form: 'typeFormBottom', input: 'typeInputBottom', select: 'langBottom'
    },
    partner: {
      isTop: true, panel: 'panelTop', box: 'textTop', big: 'bigTop', sub: 'subTop',
      mic: 'micTop', kb: 'kbTop', play: 'playTop', form: 'typeFormTop', input: 'typeInputTop', select: 'langTop'
    }
  };
  function other(side) { return side === 'me' ? 'partner' : 'me'; }
  function langOf(side) { return side === 'me' ? S.langA : S.langB; }
  function setLangOf(side, code) {
    if (side === 'me') S.langA = code; else S.langB = code;
    store.set(side === 'me' ? K.langA : K.langB, code);
  }

  // 현재 각 패널에 보이는 글 (복원·다시듣기용)
  var view = {
    me: { big: '', sub: '', lang: S.langA },
    partner: { big: '', sub: '', lang: S.langB }
  };

  // ───────────────────────── 공통 UI ─────────────────────────
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }

  function setView(side, big, sub, langCode) {
    var d = SIDE[side];
    var bigEl = $('#' + d.big), subEl = $('#' + d.sub), boxEl = $('#' + d.box);
    big = String(big == null ? '' : big);
    sub = String(sub == null ? '' : sub);
    bigEl.textContent = big;
    bigEl.classList.remove('interim', 'is-loading');
    subEl.textContent = (sub && sub !== big) ? sub : '';
    if (langCode && LB[langCode]) bigEl.lang = LB[langCode].bcp;
    boxEl.classList.toggle('is-empty', !big && !sub);
    boxEl.classList.toggle('is-solo', !!big && !sub);
    view[side] = { big: big, sub: sub, lang: (langCode && LB[langCode]) ? langCode : (view[side].lang || langOf(side)) };
    var playBtn = $('#' + d.play);
    if (playBtn) {
      var has = !!big && big !== '…';
      playBtn.classList.toggle('is-off', !has);
      playBtn.setAttribute('aria-disabled', has ? 'false' : 'true');
    }
  }

  function showMessage(msg) {
    if (msg.preset && msg.side === 'me') {
      // 매장 프리셋 문구: 아래(나) 패널에는 내가 한 말만, 위(상대) 패널에는 번역을 크게
      setView('me', msg.src, '', msg.srcLang);
      setView('partner', msg.dst, msg.src, msg.dstLang);
      return;
    }
    if (msg.side === 'me') {
      setView('me', msg.src, msg.dst, msg.srcLang);
      setView('partner', msg.dst, msg.src, msg.dstLang);
    } else {
      setView('partner', msg.src, msg.dst, msg.srcLang);
      setView('me', msg.dst, msg.src, msg.dstLang);
    }
  }

  function clearViews() {
    setView('me', '', '', S.langA);
    setView('partner', '', '', S.langB);
  }

  function copyViews() {
    return {
      me: { big: view.me.big, sub: view.me.sub, lang: view.me.lang },
      partner: { big: view.partner.big, sub: view.partner.sub, lang: view.partner.lang }
    };
  }
  function restoreViews(snap) {
    if (!snap) return;
    setView('me', snap.me.big, snap.me.sub, snap.me.lang);
    setView('partner', snap.partner.big, snap.partner.sub, snap.partner.lang);
  }

  function fillSelects() {
    var html = LANGS.map(function (l) { return '<option value="' + l.code + '">' + esc(l.name) + '</option>'; }).join('');
    var top = $('#langTop'), bot = $('#langBottom');
    top.innerHTML = html; bot.innerHTML = html;
    top.value = S.langB; bot.value = S.langA;
    updateFlags();
  }

  function applyFlip() {
    $('#panelTop').classList.toggle('flipped', !!S.flip);
    $('#btnFlip').setAttribute('aria-pressed', S.flip ? 'true' : 'false');
  }

  function onSelectChange(side, code) {
    if (!LB[code]) return;
    cancelListening();
    setLangOf(side, code);
    S.txSeq++;
    setActiveChip(null);
    clearViews();
    updateFlags();
  }

  function swapLangs() {
    var a = S.langA, b = S.langB;
    cancelListening();
    S.langA = b; S.langB = a;
    store.set(K.langA, S.langA); store.set(K.langB, S.langB);
    $('#langBottom').value = S.langA; $('#langTop').value = S.langB;
    S.txSeq++;
    stopSpeech();
    setActiveChip(null);
    clearViews();
    updateFlags();
  }

  function clearAll() {
    cancelListening();
    stopSpeech();
    S.txSeq++;
    S.hist = [];
    store.set(K.hist, []);
    setActiveChip(null);
    clearViews();
    if (sheetKind === 'history') renderSheet('history');
    toast('지웠어요');
  }

  // ───────────────────────── Gemini 키·오류 진단 (talk 공유) ─────────────────────────
  function getKey() {
    var v = store.get(K.key, '');
    if (typeof v !== 'string') return '';
    return v.trim();
  }
  function getModel() {
    var m = store.get(K.model, '');
    return (typeof m === 'string' && m.trim()) ? m.trim() : 'gemini-2.5-flash';
  }
  function updateKeyDot() {
    var dot = $('#keyDot');
    if (dot) dot.hidden = !getKey();
  }

  var REASON_RE = /^[A-Z][A-Z0-9_]{2,48}$/;
  var lastDiag = store.get(K.keydiag, null);
  if (!lastDiag || typeof lastDiag !== 'object') lastDiag = null;

  function extractGoogleReason(bodyText) {
    var t = String(bodyText || '');
    var obj = null;
    try { obj = JSON.parse(t); } catch (e) {}
    var err = obj && obj.error;
    if (err) {
      var dets = err.details || [];
      for (var i = 0; i < dets.length; i++) {
        var r = dets[i] && dets[i].reason;
        if (typeof r === 'string' && REASON_RE.test(r)) return r;
      }
    }
    var m = t.match(/"reason"\s*:\s*"([A-Z][A-Z0-9_]{2,48})"/);
    if (m) return m[1];
    m = t.match(/\b(API_KEY_[A-Z_]{2,40})\b/);
    if (m) return m[1];
    return '';
  }
  function diagHint(code) {
    switch (code) {
      case 'API_KEY_INVALID': return 'AI Studio에서 새 키를 만들어 넣어 주세요';
      case 'API_KEY_EXPIRED': return '키가 만료됐어요 · AI Studio에서 새 키를 만들어 넣어 주세요';
      case 'API_KEY_HTTP_REFERRER_BLOCKED': return '키의 도메인 제한을 해제해 주세요';
      case 'API_KEY_SITE_NOT_ALLOWED': return '키의 사이트 제한을 해제해 주세요';
      case 'API_KEY_SERVICE_BLOCKED':
      case 'API_KEY_APIKEY_SERVICE_BLOCKED': return '키에서 Generative Language API 사용을 설정해 주세요';
      case 'API_KEY_ANDROID_APP_BLOCKED':
      case 'API_KEY_IOS_APP_BLOCKED':
      case 'API_KEY_IP_ADDRESS_BLOCKED': return '키 제한을 해제하거나 새 키를 만들어 넣어 주세요';
      case 'PERMISSION_DENIED': return 'AI Studio에서 새 키를 만들어 넣어 주세요';
      case 'RESOURCE_EXHAUSTED': return '무료 한도를 초과했어요 · 잠시 후 다시 시도해 주세요';
      default: return 'AI Studio에서 새 키를 만들거나 키 제한을 확인해 주세요';
    }
  }
  function diagCode(d) {
    if (!d) return '';
    return d.code || ('HTTP ' + (d.http || '?'));
  }
  function keyDiagLine(d) {
    if (!d) return '';
    var code = diagCode(d);
    var httpTxt = (d.code && d.http) ? (' · HTTP ' + d.http) : '';
    return '⚠️ 키 오류 · ' + code + httpTxt + ' — ' + diagHint(code);
  }
  function updateKeyDiagUI() {
    var el = $('#keyDiag');
    if (!el) return;
    var line = keyDiagLine(lastDiag);
    el.textContent = line;
    el.hidden = !line;
  }
  function recordKeyDiag(err, where) {
    if (!err) return;
    var code = (err.reason && REASON_RE.test(String(err.reason))) ? String(err.reason) : '';
    var http = err.status || 0;
    if (!code && !http) return;
    lastDiag = { code: code, http: http, where: where || '', at: Date.now() };
    store.set(K.keydiag, lastDiag);
    updateKeyDiagUI();
  }
  function clearKeyDiag() {
    if (!lastDiag) return;
    lastDiag = null;
    store.del(K.keydiag);
    updateKeyDiagUI();
  }

  // ───────────────────────── 번역 ─────────────────────────
  var GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta';

  function cacheKey(src, dst, text) { return src + '|' + dst + '|' + text; }
  function getTxCache(ck) {
    var e = txCache[ck];
    return (e && typeof e.text === 'string' && e.text) ? e : null;
  }
  function putTxCache(ck, res) {
    txCache[ck] = { text: res.text, engine: res.engine, at: Date.now() };
    var ks = Object.keys(txCache);
    if (ks.length > 200) {
      ks.sort(function (a, b) { return (txCache[a].at || 0) - (txCache[b].at || 0); });
      ks.slice(0, ks.length - 200).forEach(function (k) { delete txCache[k]; });
    }
    store.set(K.cache, txCache);
  }

  async function geminiTranslate(text, srcCode, dstCode) {
    var key = getKey();
    if (!key) throw { type: 'nokey' };
    var model = getModel();
    var S0 = LB[srcCode], D0 = LB[dstCode];
    var prompt = [
      'You are a live interpreter helping two people talk face to face.',
      'Translate the utterance from ' + S0.gem + ' to ' + D0.gem + '.',
      'Rules:',
      '- Return only the natural, conversational translation a native speaker would actually say aloud.',
      "- Keep the speaker's meaning, tone and politeness level.",
      '- No quotes, no romanization, no explanations.',
      '',
      'Utterance (' + S0.gem + '): ' + text
    ].join('\n');
    var url = GEMINI_API + '/models/' + encodeURIComponent(model) + ':generateContent';
    var res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
            responseSchema: { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] }
          }
        })
      });
    } catch (e) { throw { type: 'network' }; }
    if (!res.ok) {
      var etxt = '';
      try { etxt = await res.text(); } catch (e2) {}
      var reason = extractGoogleReason(etxt);
      if (res.status === 400 || res.status === 401 || res.status === 403) throw { type: 'key', status: res.status, reason: reason };
      if (res.status === 404) throw { type: 'model', status: res.status, reason: reason };
      if (res.status === 429) throw { type: 'quota', status: res.status, reason: reason };
      throw { type: 'http', status: res.status, reason: reason };
    }
    var data;
    try { data = await res.json(); } catch (e3) { throw { type: 'bad' }; }
    var txt = '';
    try { txt = (data.candidates[0].content.parts || []).map(function (p) { return p.text || ''; }).join(''); } catch (e4) { throw { type: 'bad' }; }
    var out = '';
    try { var obj = JSON.parse(txt); if (obj && obj.text) out = String(obj.text); } catch (e5) {
      var m = txt.match(/\{[\s\S]*\}/);
      if (m) { try { var o2 = JSON.parse(m[0]); if (o2 && o2.text) out = String(o2.text); } catch (e6) {} }
    }
    if (!out) out = String(txt || '').replace(/^```[a-z]*\s*|```$/g, '').trim();
    out = out.replace(/^["“]|["”]$/g, '').trim();
    if (!out) throw { type: 'bad' };
    return out;
  }

  function decodeEntities(s) {
    try { var ta = document.createElement('textarea'); ta.innerHTML = s; return ta.value; } catch (e) { return s; }
  }
  function splitChunks(text) {
    text = String(text || '');
    if (text.length <= 450) return [text];
    var sents = text.match(/[^.!?。！？\n]+[.!?。！？\n]*\s*/g) || [text];
    var chunks = [], cur = '';
    for (var i = 0; i < sents.length; i++) {
      var s = sents[i];
      if (cur && (cur + s).length > 450) { chunks.push(cur); cur = ''; }
      if (s.length > 450) {
        if (cur) { chunks.push(cur); cur = ''; }
        for (var j = 0; j < s.length; j += 450) chunks.push(s.slice(j, j + 450));
      } else cur += s;
    }
    if (cur.trim()) chunks.push(cur);
    return chunks.length ? chunks : [text];
  }
  async function mmOnce(q, srcCode, dstCode) {
    var lp = LB[srcCode].mm + '|' + LB[dstCode].mm;
    var url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(q) + '&langpair=' + encodeURIComponent(lp);
    var res;
    try { res = await fetch(url, { method: 'GET' }); } catch (e) { throw { type: 'network' }; }
    if (res.status === 429 || res.status === 403) throw { type: 'quota' };
    if (!res.ok) throw { type: 'http', status: res.status };
    var data;
    try { data = await res.json(); } catch (e) { throw { type: 'bad' }; }
    var t = data && data.responseData && data.responseData.translatedText;
    if (!t || typeof t !== 'string') throw { type: 'bad' };
    if (/MYMEMORY WARNING/i.test(t) || data.quotaFinished || Number(data.responseStatus) === 429) throw { type: 'quota' };
    t = decodeEntities(t).trim();
    if (!t) throw { type: 'bad' };
    return t;
  }
  async function myMemoryTranslate(text, srcCode, dstCode) {
    var chunks = splitChunks(text);
    var out = [];
    for (var i = 0; i < chunks.length; i++) out.push(await mmOnce(chunks[i], srcCode, dstCode));
    return out.join(' ').replace(/\s+/g, ' ').trim();
  }
  async function translate(text, srcCode, dstCode) {
    var gErr = null;
    if (getKey()) {
      try {
        var g = await geminiTranslate(text, srcCode, dstCode);
        clearKeyDiag();
        return { text: g, engine: 'gemini' };
      } catch (e) {
        gErr = e || { type: 'http' };
        if (gErr.type === 'key') recordKeyDiag(gErr, 'translate');
      }
    }
    try {
      var m = await myMemoryTranslate(text, srcCode, dstCode);
      return { text: m, engine: 'mymemory' };
    } catch (e2) {
      throw gErr || e2;
    }
  }

  // ───────────────────────── 발화 → 번역 → 표시 + 읽기 ─────────────────────────
  function submitUtterance(side, rawText) {
    var text = String(rawText || '').trim();
    if (!text) return;
    setActiveChip(null);
    var target = other(side);
    var src = langOf(side), dst = langOf(target);
    if (src === dst) { toast('두 언어가 같아요'); return; }
    var seq = ++S.txSeq;
    setView(side, text, '', src);
    setView(target, '…', '', dst);
    $('#' + SIDE[target].big).classList.add('is-loading');
    var ck = cacheKey(src, dst, text);
    var cached = getTxCache(ck);
    if (cached) {
      Promise.resolve().then(function () {
        if (seq === S.txSeq) finishMessage(side, text, src, dst, cached.text);
      });
      return;
    }
    translate(text, src, dst).then(function (res) {
      if (seq !== S.txSeq) return;
      putTxCache(ck, res);
      finishMessage(side, text, src, dst, res.text);
    }).catch(function () {
      if (seq !== S.txSeq) return;
      setView(target, '', '', dst);
      setView(side, text, '', src);
      toast('번역하지 못했어요 · 다시 말해 주세요');
    });
  }

  function finishMessage(side, srcText, srcLang, dstLang, dstText, presetId) {
    dstText = String(dstText || '').trim();
    if (!dstText) { toast('번역하지 못했어요 · 다시 말해 주세요'); return; }
    var msg = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      side: side, srcLang: srcLang, dstLang: dstLang,
      src: srcText, dst: dstText, at: Date.now()
    };
    if (presetId) msg.preset = presetId;
    S.hist.unshift(msg);
    if (S.hist.length > 40) S.hist.length = 40;
    store.set(K.hist, S.hist);
    showMessage(msg);
    if (sheetKind === 'history') renderSheet('history');
    speak(dstText, dstLang, { auto: true });
  }

  // ───────────────────────── 매장 프리셋 문구 (원터치) ─────────────────────────
  // 번역 API 호출 없이 미리 번역된 문구를 즉시 표시하고 읽어 준다.
  function setupPresetUI() {
    if (!PRESET) return;
    document.documentElement.classList.add('has-preset');
    var badge = $('#storeBadge');
    if (badge) {
      badge.textContent = PRESET.name || PRESET.label || '';
      badge.title = PRESET.label || PRESET.name || '';
      badge.hidden = false;
    }
    var row = $('#storeChips');
    if (!row) return;
    row.innerHTML = PRESET.phrases.map(function (p, i) {
      return '<button type="button" class="store-chip" data-phrase="' + i + '" aria-pressed="false">' + esc(p.label) + '</button>';
    }).join('');
    row.hidden = false;
    row.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('.store-chip') : null;
      if (!btn || !row.contains(btn)) return;
      sayPreset(Number(btn.getAttribute('data-phrase')));
    });
  }

  function setActiveChip(index, noScroll) {
    S.phrase = (index == null) ? null : index;
    var row = $('#storeChips');
    if (!row) return;
    var btns = row.querySelectorAll('.store-chip');
    for (var i = 0; i < btns.length; i++) {
      var on = (S.phrase === i);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on && !noScroll && btns[i].scrollIntoView) {
        try { btns[i].scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } catch (e) {}
      }
    }
  }

  function sayPreset(index) {
    if (!PRESET) return;
    var phrase = PRESET.phrases[index];
    if (!phrase || !phrase.id) return;
    var langA = S.langA, langB = S.langB;
    if (langA === langB) { toast('두 언어가 같아요'); return; }
    var src = presetText(phrase, langA);
    var dst = presetText(phrase, langB);
    if (!src || !dst || src === dst) { toast('이 언어로는 준비된 문구가 없어요'); return; }
    cancelListening();
    unlockAudio();
    S.txSeq++;   // 진행 중이던 번역 응답이 화면을 덮어쓰지 않게
    setActiveChip(index);
    finishMessage('me', src, langA, langB, dst, phrase.id);
  }

  function restoreActivePhrase() {
    if (!PRESET) return;
    var m = S.hist[0];
    if (!m || !m.preset) return;
    if (!((m.srcLang === S.langA && m.dstLang === S.langB) || (m.srcLang === S.langB && m.dstLang === S.langA))) return;
    for (var i = 0; i < PRESET.phrases.length; i++) {
      if (PRESET.phrases[i].id === m.preset) { setActiveChip(i, true); return; }
    }
  }

  // ───────────────────────── 음성 인식 (양쪽 공용) ─────────────────────────
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var rec = null, finalBuf = '', recSide = null, recSnapshot = null;

  function updateMicUI() {
    ['me', 'partner'].forEach(function (side) {
      var d = SIDE[side];
      var btn = $('#' + d.mic);
      var on = S.listening === side;
      btn.classList.toggle('listening', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      var lbl = btn.querySelector('.mic-label');
      if (lbl) lbl.textContent = on ? '듣는 중' : '말하기';
      $('#' + d.panel).classList.toggle('listening', on);
    });
  }

  function cancelListening() {
    var r = rec;
    rec = null; recSide = null; S.listening = null; finalBuf = '';
    if (r) {
      try { r.onstart = null; r.onresult = null; r.onerror = null; r.onend = null; } catch (e) {}
      try { r.abort(); } catch (e) {}
    }
    updateMicUI();
  }

  function startListen(side) {
    if (S.listening) {
      if (S.listening === side && rec) { try { rec.stop(); } catch (e) {} }
      return;
    }
    unlockAudio();
    if (!SR) {
      setTyping(side, true);
      toast('음성 인식 대신 직접 입력해 주세요');
      return;
    }
    var src = langOf(side), L = LB[src];
    if (S.typing[side]) setTyping(side, false);
    finalBuf = '';
    recSide = side;
    recSnapshot = copyViews();
    var myRec;
    try {
      myRec = new SR();
      myRec.lang = L.bcp;
      myRec.interimResults = true;
      myRec.continuous = false;
      myRec.maxAlternatives = 1;
    } catch (e) {
      rec = null; recSide = null;
      toast('음성 인식을 시작하지 못했어요');
      return;
    }
    rec = myRec;
    myRec.onstart = function () {
      if (rec !== myRec) return;
      S.listening = side;
      updateMicUI();
    };
    myRec.onresult = function (ev) {
      if (rec !== myRec) return;
      var interim = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var r = ev.results[i];
        var t = r[0] ? r[0].transcript : '';
        if (r.isFinal) finalBuf += t; else interim += t;
      }
      var shown = (finalBuf + interim).trim();
      if (shown) {
        setView(side, shown, '', src);
        $('#' + SIDE[side].big).classList.add('interim');
      }
    };
    myRec.onerror = function (ev) {
      if (rec !== myRec) return;
      var err = ev && ev.error;
      if (err === 'not-allowed' || err === 'service-not-allowed') toast('마이크 권한이 필요해요 · 주소창 자물쇠에서 마이크를 허용해 주세요');
      else if (err === 'no-speech') toast('잘 들리지 않았어요 · 다시 눌러 말해 주세요');
      else if (err === 'network') toast('음성 인식 서버 연결 실패 · 직접 입력을 눌러 주세요');
      else if (err === 'language-not-supported') toast(L.name + ' 음성 인식을 쓸 수 없어요 · 직접 입력해 주세요');
    };
    myRec.onend = function () {
      if (rec !== myRec) return;
      var wasSide = recSide;
      var t = finalBuf.trim();
      finalBuf = '';
      rec = null; recSide = null; S.listening = null;
      updateMicUI();
      if (t && wasSide) submitUtterance(wasSide, t);
      else restoreViews(recSnapshot);
    };
    try {
      myRec.start();
      S.listening = side;
      updateMicUI();
    } catch (e) {
      rec = null; recSide = null; S.listening = null;
      updateMicUI();
      toast('음성 인식을 시작하지 못했어요 · 직접 입력을 눌러 주세요');
    }
  }

  // ───────────────────────── 직접 입력 ─────────────────────────
  function setTyping(side, on) {
    S.typing[side] = !!on;
    var d = SIDE[side];
    var panel = $('#' + d.panel);
    var form = $('#' + d.form);
    panel.classList.toggle('typing', S.typing[side]);
    form.hidden = !S.typing[side];
    $('#' + d.kb).setAttribute('aria-pressed', S.typing[side] ? 'true' : 'false');
    if (S.typing[side]) {
      cancelListening();
      $('#' + d.input).value = '';
      unlockAudio();
      setTimeout(function () { try { $('#' + d.input).focus(); } catch (e) {} }, 30);
    } else {
      try { $('#' + d.input).blur(); } catch (e) {}
    }
  }
  function onTypeSubmit(side, ev) {
    if (ev) ev.preventDefault();
    var d = SIDE[side];
    var inp = $('#' + d.input);
    var val = (inp.value || '').trim();
    if (!val) return;
    unlockAudio();
    inp.value = '';
    setTyping(side, false);
    submitUtterance(side, val);
  }

  function replay(side) {
    var v = view[side];
    if (!v || !v.big || v.big === '…') return;
    unlockAudio();
    speak(v.big, v.lang || langOf(side), { auto: false });
  }

  // ───────────────────────── TTS (talk 과 같은 설정 키·모델 순서) ─────────────────────────
  var TTS_MODELS = [
    'gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts',
    'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts',
    'gemini-2.5-flash-tts', 'gemini-2.5-pro-preview-tts', 'gemini-2.5-pro-tts'
  ];
  var TTS_VOICES = [
    { id: 'Kore', label: 'Kore · 단단하고 차분 (기본)' },
    { id: 'Zephyr', label: 'Zephyr · 밝고 생기 있게' },
    { id: 'Puck', label: 'Puck · 쾌활하게' },
    { id: 'Charon', label: 'Charon · 차분한 안내 톤' },
    { id: 'Aoede', label: 'Aoede · 산뜻하게' },
    { id: 'Fenrir', label: 'Fenrir · 활기차게' },
    { id: 'Leda', label: 'Leda · 젊고 가볍게' },
    { id: 'Sulafat', label: 'Sulafat · 따뜻하게' },
    { id: 'Achird', label: 'Achird · 친근하게' },
    { id: 'Sadaltager', label: 'Sadaltager · 또박또박' }
  ];
  var TTS_STYLE = 'natural, clear, friendly face-to-face conversation voice';
  var MAX_TTS_CACHE = 80;
  var MAX_TTS_TRIES = 5;

  var ttsCache = new Map();     // lang|text|voice → { url, ... }
  var ttsAbort = null;
  var ttsReq = 0;
  var ttsDiscovery = null;
  var ttsModelList = null;
  var ttsTestSeq = 0;

  function getTtsEngine() { var v = store.get(K.ttsEngine, 'gemini'); return v === 'device' ? 'device' : 'gemini'; }
  function getTtsVoice() {
    var v = store.get(K.ttsVoice, 'Kore');
    for (var i = 0; i < TTS_VOICES.length; i++) if (TTS_VOICES[i].id === v) return v;
    return 'Kore';
  }
  function getLastTtsModel() { var v = store.get(K.ttsModel, ''); return typeof v === 'string' ? v : ''; }
  function setLastTtsModel(m) { if (m && getLastTtsModel() !== m) store.set(K.ttsModel, m); }
  function ttsCacheKey(lang, text, voice) { return lang + '|' + text + '|' + voice; }
  function putTtsCache(key, entry) {
    if (ttsCache.has(key)) {
      var old = ttsCache.get(key);
      ttsCache.delete(key);
      if (old && old.url && (!entry || old.url !== entry.url) && (!player || player.src !== old.url)) {
        try { URL.revokeObjectURL(old.url); } catch (e) {}
      }
    }
    ttsCache.set(key, entry);
    while (ttsCache.size > MAX_TTS_CACHE) {
      var firstKey = ttsCache.keys().next().value;
      var oe = ttsCache.get(firstKey);
      ttsCache.delete(firstKey);
      if (oe && oe.url && (!player || player.src !== oe.url)) { try { URL.revokeObjectURL(oe.url); } catch (e) {} }
    }
  }

  function ttsErrShort(e) {
    var t = e && e.type;
    if (t === 'key') return '키 권한 오류';
    if (t === 'quota') return '무료 한도 초과';
    if (t === 'model') return 'TTS 모델 없음';
    if (t === 'network') return '인터넷 연결 실패';
    if (t === 'bad') return '음성 응답 오류';
    if (t === 'badreq') return '요청 거부';
    if (t === 'server') return 'Gemini 서버 오류';
    return 'Gemini TTS 실패';
  }
  function ttsErrDetail(e) {
    var t = e && e.type;
    var base;
    if (t === 'key') base = 'Gemini 키가 거부됐어요 (키 확인·API 사용 설정)';
    else if (t === 'quota') base = 'Gemini 무료 한도를 초과했어요 (잠시 후 다시)';
    else if (t === 'model') base = '쓸 수 있는 TTS 모델을 찾지 못했어요';
    else if (t === 'network') base = '인터넷 연결을 확인해 주세요';
    else if (t === 'bad') base = '음성 응답을 읽지 못했어요';
    else if (t === 'badreq') base = '요청이 거부됐어요 (모델 형식 오류)';
    else if (t === 'server') base = 'Gemini 서버 오류예요 (잠시 후 다시)';
    else if (t === 'nokey') base = 'Gemini 키가 저장돼 있지 않아요';
    else base = 'Gemini TTS 연결에 실패했어요';
    if (e && e.status) base += ' [' + e.status + ']';
    return base;
  }
  function ttsErrLine(e) {
    if (e && e.type === 'key') {
      var code = (e.reason && REASON_RE.test(String(e.reason))) ? String(e.reason) : ('HTTP ' + (e.status || '?'));
      return code + ((e.reason && e.status) ? (' · HTTP ' + e.status) : '');
    }
    return ttsErrDetail(e);
  }

  // ── 오디오 포맷: base64 → bytes → raw PCM 이면 WAV 헤더 부착 ──
  function b64ToBytes(b64) {
    var bin = atob(String(b64 || '').replace(/\s+/g, ''));
    var n = bin.length;
    var out = new Uint8Array(n);
    for (var i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function pcmToWav(pcm, sampleRate, channels, bitsPerSample) {
    var sr = sampleRate || 24000;
    var ch = channels || 1;
    var bps = bitsPerSample || 16;
    var blockAlign = ch * (bps / 8);
    var byteRate = sr * blockAlign;
    var dataLen = pcm.length;
    var buf = new ArrayBuffer(44 + dataLen);
    var dv = new DataView(buf);
    var u8 = new Uint8Array(buf);
    function tag(off, s) { for (var i = 0; i < s.length; i++) u8[off + i] = s.charCodeAt(i); }
    tag(0, 'RIFF');
    dv.setUint32(4, 36 + dataLen, true);
    tag(8, 'WAVE');
    tag(12, 'fmt ');
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, ch, true);
    dv.setUint32(24, sr, true);
    dv.setUint32(28, byteRate, true);
    dv.setUint16(32, blockAlign, true);
    dv.setUint16(34, bps, true);
    tag(36, 'data');
    dv.setUint32(40, dataLen, true);
    u8.set(pcm, 44);
    return buf;
  }
  function parseAudioMime(mime) {
    var m = String(mime || '').toLowerCase();
    var info = { kind: 'other', rate: 24000, channels: 1, bits: 16 };
    var rm = m.match(/rate=(\d+)/);
    if (rm) { var r = parseInt(rm[1], 10); if (r >= 8000 && r <= 96000) info.rate = r; }
    var cm = m.match(/channels=(\d+)/);
    if (cm) { var c = parseInt(cm[1], 10); if (c >= 1 && c <= 8) info.channels = c; }
    if (/l16|pcm/.test(m)) info.kind = 'pcm';
    else if (/wav|wave/.test(m)) info.kind = 'wav';
    else if (/mpeg|mp3/.test(m)) info.kind = 'mp3';
    return info;
  }
  function sniffAudioKind(bytes) {
    if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return 'wav';
    if (bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return 'mp3';
    if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return 'mp3';
    return 'pcm';
  }
  function wavDuration(bytes) {
    try {
      if (bytes.length < 44) return 0;
      var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      var byteRate = dv.getUint32(28, true);
      var dataLen = dv.getUint32(40, true);
      if (!byteRate) return 0;
      return Math.min(dataLen, bytes.length - 44) / byteRate;
    } catch (e) { return 0; }
  }
  function collectInlineAudio(data) {
    var cand = data && data.candidates && data.candidates[0];
    var parts = (cand && cand.content && cand.content.parts) || [];
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i] || {};
      var inl = p.inlineData || p.inline_data;
      if (inl && inl.data) out.push({ mime: String(inl.mimeType || inl.mime_type || ''), data: inl.data });
    }
    if (!out.length) {
      var why = (data && data.promptFeedback && data.promptFeedback.blockReason) || (cand && cand.finishReason) || '';
      throw { type: 'bad', reason: why };
    }
    return out;
  }
  function decodeAudioResponse(inlines) {
    var mime = inlines[0].mime;
    var info = parseAudioMime(mime);
    var unknown = (info.kind === 'other' && !mime);
    if (info.kind === 'pcm' || unknown) {
      var chunks = [], total = 0, i;
      for (i = 0; i < inlines.length; i++) { var b = b64ToBytes(inlines[i].data); chunks.push(b); total += b.length; }
      var merged = new Uint8Array(total), off = 0;
      for (i = 0; i < chunks.length; i++) { merged.set(chunks[i], off); off += chunks[i].length; }
      if (unknown) {
        var sniff = sniffAudioKind(merged);
        if (sniff === 'wav') return { blob: new Blob([merged], { type: 'audio/wav' }), mime: 'audio/wav', kind: 'wav', bytes: total, dur: wavDuration(merged) };
        if (sniff === 'mp3') return { blob: new Blob([merged], { type: 'audio/mpeg' }), mime: 'audio/mpeg', kind: 'mp3', bytes: total, dur: 0 };
      }
      var wav = pcmToWav(merged, info.rate, info.channels, info.bits);
      var dur = total / (info.rate * info.channels * (info.bits / 8));
      return { blob: new Blob([wav], { type: 'audio/wav' }), mime: mime || 'audio/L16', kind: 'pcm→wav', rate: info.rate, bytes: total, dur: dur };
    }
    var bytes = b64ToBytes(inlines[0].data);
    var outMime = info.kind === 'wav' ? 'audio/wav' : (info.kind === 'mp3' ? 'audio/mpeg' : (mime || 'audio/mpeg'));
    return { blob: new Blob([bytes], { type: outMime }), mime: mime || outMime, kind: info.kind, bytes: bytes.length, dur: info.kind === 'wav' ? wavDuration(bytes) : 0 };
  }

  // ── Gemini TTS 모델 탐색 · 요청 ──
  function isNewTtsSchema(model) {
    var m = /^gemini-(\d+(?:\.\d+)?)/i.exec(String(model || ''));
    return m ? parseFloat(m[1]) >= 3.8 : false;
  }
  function buildTtsModelOrder(found) {
    var out = [];
    var lg = getLastTtsModel();
    if (lg && (!found || found.indexOf(lg) !== -1)) out.push(lg);
    TTS_MODELS.forEach(function (m) { if (out.indexOf(m) === -1 && (!found || found.indexOf(m) !== -1)) out.push(m); });
    if (found) found.forEach(function (m) { if (out.indexOf(m) === -1) out.push(m); });
    if (!out.length) TTS_MODELS.forEach(function (m) { if (out.indexOf(m) === -1) out.push(m); });
    return out;
  }
  function readStoredTtsModels() {
    var c = store.get(K.ttsModels, null);
    if (c && Array.isArray(c.list) && c.list.length && (Date.now() - (c.at || 0)) < 7 * 864e5) return c.list;
    return null;
  }
  function getTtsCandidates() { return buildTtsModelOrder(ttsModelList || readStoredTtsModels()); }
  function discoverTtsModels(key) {
    if (!key) return Promise.resolve(null);
    if (ttsDiscovery) return ttsDiscovery;
    ttsDiscovery = (async function () {
      try {
        var found = [];
        var token = '';
        for (var page = 0; page < 4; page++) {
          var url = GEMINI_API + '/models?pageSize=1000' + (token ? '&pageToken=' + encodeURIComponent(token) : '');
          var res = await fetch(url, { method: 'GET', headers: { 'x-goog-api-key': key } });
          if (!res.ok) {
            var etxt = '';
            try { etxt = await res.text(); } catch (e0) {}
            if (res.status === 400 || res.status === 401 || res.status === 403) recordKeyDiag({ status: res.status, reason: extractGoogleReason(etxt) }, 'tts');
            return null;
          }
          var data = await res.json();
          var ms = (data && data.models) || [];
          for (var i = 0; i < ms.length; i++) {
            var m = ms[i] || {};
            var nm = String(m.name || '').replace(/^models\//, '');
            if (!/^gemini/i.test(nm) || nm.toLowerCase().indexOf('tts') === -1) continue;
            if (Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.indexOf('generateContent') === -1) continue;
            if (found.indexOf(nm) === -1) found.push(nm);
          }
          token = (data && data.nextPageToken) || '';
          if (!token) break;
        }
        if (found.length) {
          ttsModelList = found;
          store.set(K.ttsModels, { at: Date.now(), list: found });
          clearKeyDiag();
          return found;
        }
        return null;
      } catch (e) { return null; }
      finally { ttsDiscovery = null; }
    })();
    return ttsDiscovery;
  }
  function classifyGeminiError(status, bodyText) {
    var t = String(bodyText || '');
    if (/API_KEY_INVALID|API key not valid|API key expired|API_KEY_SERVICE_BLOCKED|API_KEY_HTTP_REFERRER_BLOCKED/i.test(t)) return 'key';
    if (status === 400) return 'badreq';
    if (status === 401 || status === 403) return /quota|RESOURCE_EXHAUSTED/i.test(t) ? 'quota' : 'key';
    if (status === 404) return 'model';
    if (status === 429) return 'quota';
    if (status >= 500) return 'server';
    return 'http';
  }
  async function geminiTtsModelRequest(model, key, text, L, voice, signal, minimal) {
    var newSchema = isNewTtsSchema(model);
    var part;
    if (newSchema) {
      part = { text: String(text) };
      if (!minimal) part.speechMetadata = { style: TTS_STYLE };
    } else {
      part = { text: 'Say this sentence aloud in a natural native ' + (L.ttsEn || L.name) + " speaker's pronunciation, clear and at a natural conversational pace. Say only the sentence: \"" + String(text) + '"' };
    }
    var speechCfg = { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice || 'Kore' } } };
    if (!minimal) speechCfg.languageCode = L.ttsBcp || L.bcp;
    var body = {
      contents: [{ role: 'user', parts: [part] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: speechCfg }
    };
    var url = GEMINI_API + '/models/' + encodeURIComponent(model) + ':generateContent';
    var res;
    try {
      var opts = { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) };
      if (signal) opts.signal = signal;
      res = await fetch(url, opts);
    } catch (e) {
      if (e && e.name === 'AbortError') throw { type: 'abort', name: 'AbortError' };
      throw { type: 'network' };
    }
    if (!res.ok) {
      var txt = '';
      try { txt = await res.text(); } catch (e2) {}
      var cls = classifyGeminiError(res.status, txt);
      if (cls === 'badreq' && !minimal) return geminiTtsModelRequest(model, key, text, L, voice, signal, true);
      throw { type: cls, status: res.status, model: model, reason: extractGoogleReason(txt) };
    }
    var data;
    try { data = await res.json(); } catch (e3) { throw { type: 'bad', model: model }; }
    var decoded;
    try { decoded = decodeAudioResponse(collectInlineAudio(data)); } catch (e4) { e4.model = model; throw e4; }
    decoded.model = model;
    return decoded;
  }
  async function geminiTtsSynthesize(text, L, voice, signal) {
    var key = getKey();
    if (!key) throw { type: 'nokey' };
    var models = getTtsCandidates();
    var lastErr = null;
    var tries = 0;
    for (var i = 0; i < models.length && tries < MAX_TTS_TRIES; i++) {
      tries++;
      try {
        var r = await geminiTtsModelRequest(models[i], key, text, L, voice, signal, false);
        setLastTtsModel(models[i]);
        clearKeyDiag();
        return r;
      } catch (e) {
        if (e && e.type === 'abort') throw e;
        lastErr = e || { type: 'http' };
        if (e && (e.type === 'key' || e.type === 'network' || e.type === 'nokey')) throw e;
      }
    }
    throw lastErr || { type: 'model' };
  }

  // ── 오디오 재생 (한 개의 Audio 를 재사용해 모바일 자동재생 잠금을 한 번만 풀면 되게) ──
  var player = null;
  var audioUnlocked = false;
  var SILENT_WAV = 'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';
  function getPlayer() {
    if (!player) { try { player = new Audio(); player.preload = 'auto'; } catch (e) { player = null; } }
    return player;
  }
  function unlockAudio() {
    if (audioUnlocked) return;
    audioUnlocked = true;
    try {
      var a = getPlayer();
      if (a) {
        a.muted = true;
        a.src = SILENT_WAV;
        var p = a.play();
        if (p && typeof p.then === 'function') {
          p.then(function () {
            if (a.src === SILENT_WAV) { try { a.pause(); a.currentTime = 0; } catch (e) {} }
            a.muted = false;
          }).catch(function () { a.muted = false; });
        } else { a.muted = false; }
      }
    } catch (e) {}
    try {
      if ('speechSynthesis' in window) {
        var u = new SpeechSynthesisUtterance(' ');
        u.volume = 0;
        window.speechSynthesis.speak(u);
      }
    } catch (e) {}
  }
  function playEntry(entry) {
    var a = getPlayer();
    if (!a) { toast('음성을 재생하지 못했어요'); return; }
    try { a.pause(); } catch (e) {}
    a.muted = false;
    a.src = entry.url;
    try { a.currentTime = 0; } catch (e) {}
    var p = null;
    try { p = a.play(); } catch (e) {}
    if (p && typeof p.catch === 'function') {
      p.catch(function (err) {
        if (err && err.name === 'AbortError') return;
        toast('소리를 들으려면 🔊를 한 번 더 눌러 주세요');
      });
    }
  }
  function stopSpeech() {
    ttsReq++;
    if (ttsAbort) { try { ttsAbort.abort(); } catch (e) {} ttsAbort = null; }
    try { var a = getPlayer(); if (a) a.pause(); } catch (e) {}
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
  }

  // ── 기기 내장 TTS (speechSynthesis) — 해당 언어 음성팩이 있을 때만 ──
  var voices = [];
  function loadVoices() {
    try { voices = ('speechSynthesis' in window) ? (window.speechSynthesis.getVoices() || []) : []; } catch (e) { voices = []; }
  }
  function setupVoices() {
    if (!('speechSynthesis' in window)) return;
    loadVoices();
    try { window.speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (e) {}
    try { window.speechSynthesis.onvoiceschanged = loadVoices; } catch (e) {}
    setTimeout(loadVoices, 300); setTimeout(loadVoices, 1200); setTimeout(loadVoices, 3000);
  }
  function voiceScore(v, exact) {
    var name = String(v.name || '').toLowerCase();
    var s = exact ? 4 : 0;
    if (name.indexOf('google') !== -1) s += 6;
    if (name.indexOf('natural') !== -1) s += 6;
    if (name.indexOf('neural') !== -1) s += 5;
    if (name.indexOf('online') !== -1) s += 4;
    if (name.indexOf('premium') !== -1) s += 3;
    if (name.indexOf('enhanced') !== -1) s += 3;
    if (v.localService === false) s += 4;
    if (name.indexOf('espeak') !== -1) s -= 6;
    if (name.indexOf('compact') !== -1) s -= 2;
    return s;
  }
  function pickVoice(L) {
    if (!voices.length) loadVoices();
    if (!voices.length) return null;
    var want = String(L.bcp || '').toLowerCase().replace(/_/g, '-');
    var vp = want.split('-')[0];
    var cands = [];
    for (var i = 0; i < voices.length; i++) {
      var v = voices[i];
      var vl = String(v.lang || '').toLowerCase().replace(/_/g, '-');
      if (!vl) continue;
      var exact = vl === want;
      var prefix = (vl === vp || vl.indexOf(vp + '-') === 0);
      if (!exact && !prefix) continue;
      cands.push({ v: v, score: voiceScore(v, exact) });
    }
    if (!cands.length) return null;
    cands.sort(function (a, b) { return b.score - a.score; });
    return cands[0].v;
  }
  function speakDevice(text, L, opts) {
    opts = opts || {};
    if (!('speechSynthesis' in window)) {
      if (!opts.quiet) toast('이 브라우저는 음성 읽기를 지원하지 않아요');
      return false;
    }
    var v = pickVoice(L);
    if (!v) {
      if (!opts.quiet) toast('이 기기에 ' + L.name + ' 음성팩이 없어요');
      return false;
    }
    try { window.speechSynthesis.cancel(); } catch (e) {}
    var u;
    try { u = new SpeechSynthesisUtterance(text); } catch (e) { return false; }
    u.lang = L.bcp;
    u.rate = 1;
    u.voice = v;
    u.onerror = function (e) {
      if (!e || e.error === 'canceled' || e.error === 'interrupted') return;
      if (!opts.quiet) toast('기기 음성을 재생하지 못했어요 · 기기 TTS 설정을 확인해 주세요');
    };
    try { window.speechSynthesis.speak(u); return true; } catch (e) { return false; }
  }

  // ── 읽기 진입점 ──
  function speak(text, langCode, opts) {
    opts = opts || {};
    text = String(text || '').trim();
    var L = LB[langCode];
    if (!text || !L) return;
    stopSpeech();
    var myReq = ttsReq;
    if (getTtsEngine() === 'gemini' && getKey() && typeof fetch === 'function') {
      speakGemini(text, L, myReq, opts);
    } else {
      speakDevice(text, L, { quiet: !!opts.auto });
    }
  }
  async function speakGemini(text, L, myReq, opts) {
    var voice = getTtsVoice();
    var ck = ttsCacheKey(L.code, text, voice);
    var hit = ttsCache.get(ck);
    if (hit) { if (myReq === ttsReq) playEntry(hit); return; }
    var ctrl = null;
    try { ctrl = new AbortController(); } catch (e) {}
    ttsAbort = ctrl;
    try {
      var res = await geminiTtsSynthesize(text, L, voice, ctrl ? ctrl.signal : null);
      if (myReq !== ttsReq) return;
      var entry = { blob: res.blob, url: URL.createObjectURL(res.blob), model: res.model, mime: res.mime, kind: res.kind, bytes: res.bytes, dur: res.dur || 0, at: Date.now() };
      putTtsCache(ck, entry);
      playEntry(entry);
    } catch (err) {
      if (myReq !== ttsReq) return;
      if (err && err.type === 'abort') return;
      if (err && err.type === 'key') recordKeyDiag(err, 'tts');
      var v = pickVoice(L);
      if (v) {
        if (!opts.auto) toast('AI 음성 실패 · 기기 음성으로 읽어요');
        speakDevice(text, L, { quiet: true });
      } else if (!opts.auto) {
        toast('음성 재생 실패 · ' + ttsErrShort(err));
      }
    } finally {
      if (ttsAbort === ctrl) ttsAbort = null;
    }
  }

  // ───────────────────────── 시트 (기록 · 설정) ─────────────────────────
  var sheetKind = null;
  function openSheet(kind) {
    sheetKind = kind;
    renderSheet(kind);
    $('#sheetBackdrop').hidden = false;
  }
  function closeSheet() {
    sheetKind = null;
    $('#sheetBackdrop').hidden = true;
  }
  function renderSheet(kind) {
    if (!kind) return;
    $('#sheetTitle').textContent = kind === 'settings' ? '설정' : '기록';
    var body = $('#sheetBody');
    if (kind === 'settings') {
      body.innerHTML = settingsHTML();
      bindSettings();
      updateKeyDiagUI();
    } else {
      body.innerHTML = historyHTML();
    }
  }

  function fmtTime(ts) {
    var d = new Date(ts || Date.now());
    var h = d.getHours(), m = d.getMinutes();
    var ap = h < 12 ? '오전' : '오후';
    h = h % 12; if (h === 0) h = 12;
    return ap + ' ' + h + ':' + (m < 10 ? '0' + m : m);
  }
  function historyHTML() {
    if (!S.hist.length) return '<div class="sheet-empty">아직 통역 기록이 없어요.</div>';
    return '<ul class="hist-list">' + S.hist.map(function (m, i) {
      var A = LB[m.srcLang], B = LB[m.dstLang];
      return '<li><button type="button" class="hist-item" data-hi="' + i + '">' +
        '<span class="hist-meta">' + A.flag + ' ' + esc(A.name) + ' → ' + B.flag + ' ' + esc(B.name) + ' · ' + fmtTime(m.at) + '</span>' +
        '<span class="hist-src" lang="' + A.bcp + '">' + esc(m.src) + '</span>' +
        '<span class="hist-dst" lang="' + B.bcp + '">' + esc(m.dst) + '</span>' +
      '</button></li>';
    }).join('') + '</ul>';
  }

  function settingsHTML() {
    var hasKey = !!getKey();
    var eng = getTtsEngine();
    var diagLine = keyDiagLine(lastDiag);
    var presetLine = PRESET
      ? '<div class="store-note"><span>매장 프리셋 · <b>' + esc(PRESET.label || PRESET.name || '') + '</b></span></div>'
      : '';
    return presetLine +
      '<div class="field">' +
        '<label>🔊 음성 듣기</label>' +
        '<div class="seg" role="group" aria-label="음성 엔진 선택">' +
          '<button type="button" class="seg-btn" data-tts-engine="gemini" aria-pressed="' + (eng === 'gemini' ? 'true' : 'false') + '"><b>AI 음성</b><small>원어민 발음</small></button>' +
          '<button type="button" class="seg-btn" data-tts-engine="device" aria-pressed="' + (eng === 'device' ? 'true' : 'false') + '"><b>기기 음성</b><small>기본 TTS</small></button>' +
        '</div>' +
      '</div>' +
      '<div class="field">' +
        '<label for="setVoice">목소리</label>' +
        '<select id="setVoice">' + TTS_VOICES.map(function (v) {
          return '<option value="' + v.id + '"' + (v.id === getTtsVoice() ? ' selected' : '') + '>' + esc(v.label) + '</option>';
        }).join('') + '</select>' +
      '</div>' +
      '<div class="field">' +
        '<button type="button" class="btn primary" id="setTtsTest">🔊 테스트 듣기</button>' +
        '<div id="ttsTestMsg" class="tts-test-msg" role="status" aria-live="polite"></div>' +
      '</div>' +
      '<div class="sep"></div>' +
      '<div class="field">' +
        '<label for="setKey">✨ Gemini API 키 <span class="state-pill ' + (hasKey ? 'on' : 'off') + '">' + (hasKey ? '등록됨' : '미등록') + '</span></label>' +
        '<input id="setKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + (hasKey ? '저장됨 · 바꾸려면 새 키를 입력' : 'AIza… (선택 입력)') + '">' +
        '<div class="sub">이 브라우저에만 저장돼요 · TALK와 같은 키를 함께 써요.</div>' +
        '<div class="row">' +
          '<button type="button" class="btn primary" id="setSave">저장</button>' +
          '<button type="button" class="btn danger" id="setDel">키 삭제</button>' +
          '<a class="btn" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">키 발급 ↗</a>' +
        '</div>' +
        '<div id="keyDiag" class="diag" role="status"' + (diagLine ? '' : ' hidden') + '>' + esc(diagLine) + '</div>' +
      '</div>';
  }

  function setTtsTestMsg(cls, text) {
    var el = $('#ttsTestMsg');
    if (!el) return;
    el.className = 'tts-test-msg ' + cls;
    el.textContent = text;
  }
  async function runTtsTest() {
    var btn = $('#setTtsTest');
    if (!btn) return;
    var seq = ++ttsTestSeq;
    var key = getKey();
    if (!key) { setTtsTestMsg('warn', '먼저 아래 Gemini 키를 저장해 주세요'); return; }
    unlockAudio();
    var L = LB[S.langA] || LB.ko;
    var text = L.ttsTest;
    var voice = getTtsVoice();
    var oldLabel = btn.textContent;
    btn.textContent = '⏳ 만드는 중…';
    btn.disabled = true;
    setTtsTestMsg('load', '⏳ ' + L.name + ' 음성 만드는 중…');
    stopSpeech();
    try {
      var res = await geminiTtsSynthesize(text, L, voice, null);
      if (seq !== ttsTestSeq) return;
      var entry = { blob: res.blob, url: URL.createObjectURL(res.blob), model: res.model, mime: res.mime, kind: res.kind, bytes: res.bytes, dur: res.dur || 0, at: Date.now() };
      putTtsCache(ttsCacheKey(L.code, text, voice), entry);
      playEntry(entry);
      var durTxt = res.dur ? ' · ' + res.dur.toFixed(1) + '초' : '';
      setTtsTestMsg('ok', '✅ 성공 · ' + res.model + durTxt);
    } catch (e) {
      if (seq !== ttsTestSeq) return;
      if (e && e.type === 'key') recordKeyDiag(e, 'test');
      setTtsTestMsg('err', '❌ ' + ttsErrLine(e));
    } finally {
      if (seq === ttsTestSeq && document.body.contains(btn)) {
        btn.disabled = false;
        btn.textContent = oldLabel;
      }
    }
  }

  function bindSettings() {
    var segs = document.querySelectorAll('#sheetBody [data-tts-engine]');
    for (var i = 0; i < segs.length; i++) {
      segs[i].addEventListener('click', function () {
        store.set(K.ttsEngine, this.getAttribute('data-tts-engine') === 'device' ? 'device' : 'gemini');
        renderSheet('settings');
      });
    }
    var vs = $('#setVoice');
    if (vs) vs.addEventListener('change', function () { store.set(K.ttsVoice, this.value); });
    var bt = $('#setTtsTest');
    if (bt) bt.addEventListener('click', runTtsTest);
    var sv = $('#setSave');
    if (sv) sv.addEventListener('click', function () {
      var k = ($('#setKey').value || '').trim();
      var mEl = $('#setModel');
      var m = mEl ? (mEl.value || '').trim() : '';
      if (m) store.set(K.model, m);
      if (k) {
        store.set(K.key, k);
        clearKeyDiag();
        updateKeyDot();
        toast('Gemini 키를 저장했어요');
        if (!readStoredTtsModels()) { try { discoverTtsModels(k); } catch (e) {} }
      } else if (!getKey()) {
        toast('키를 입력해 주세요');
      }
      renderSheet('settings');
    });
    var dl = $('#setDel');
    if (dl) dl.addEventListener('click', function () {
      store.del(K.key);
      clearKeyDiag();
      updateKeyDot();
      toast('Gemini 키를 삭제했어요');
      renderSheet('settings');
    });
  }

  // ───────────────────────── 시작 ─────────────────────────
  function restoreLast() {
    var m = S.hist[0];
    if (m && ((m.srcLang === S.langA && m.dstLang === S.langB) || (m.srcLang === S.langB && m.dstLang === S.langA))) {
      showMessage(m);
      return;
    }
    clearViews();
  }

  function init() {
    fillSelects();
    applyFlip();
    updateMicUI();
    updateKeyDot();
    setupPresetUI();
    restoreLast();
    restoreActivePhrase();

    $('#langTop').addEventListener('change', function () { onSelectChange('partner', this.value); });
    $('#langBottom').addEventListener('change', function () { onSelectChange('me', this.value); });
    $('#btnSwap').addEventListener('click', swapLangs);
    $('#btnFlip').addEventListener('click', function () {
      S.flip = !S.flip;
      store.set(K.flip, S.flip);
      applyFlip();
    });
    $('#btnHist').addEventListener('click', function () { openSheet('history'); });
    $('#btnClear').addEventListener('click', clearAll);
    $('#btnSettings').addEventListener('click', function () { openSheet('settings'); });
    $('#sheetClose').addEventListener('click', closeSheet);
    $('#sheetBackdrop').addEventListener('click', function (ev) { if (ev.target === this) closeSheet(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && sheetKind) closeSheet(); });
    $('#sheetBody').addEventListener('click', function (ev) {
      var it = ev.target.closest ? ev.target.closest('[data-hi]') : null;
      if (it) {
        var m = S.hist[Number(it.getAttribute('data-hi'))];
        if (m) { unlockAudio(); speak(m.dst, m.dstLang, { auto: false }); }
      }
    });

    ['me', 'partner'].forEach(function (side) {
      var d = SIDE[side];
      var mic = $('#' + d.mic);
      mic.addEventListener('pointerdown', function () { unlockAudio(); });
      mic.addEventListener('click', function () { startListen(side); });
      $('#' + d.kb).addEventListener('click', function () { setTyping(side, !S.typing[side]); });
      $('#' + d.play).addEventListener('click', function () { replay(side); });
      $('#' + d.form).addEventListener('submit', function (ev) { onTypeSubmit(side, ev); });
    });

    setupVoices();
    try { if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(function () {}); } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
