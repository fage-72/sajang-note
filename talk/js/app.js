/* TALK · 6개국어 여행회화 (sajangtip.com/talk/)
   음성 퍼스트 · 상황 연습 · 하이브리드 번역 (운영자 서버·비용 0원)
   1) 내장 회화 DB (오프라인·무료·검증 문장 + 한글 발음 + 핵심 단어)
   2) MyMemory 무료 번역 API (키 없이 자유 문장)
   3) 본인 Gemini API 키 (BYOK · localStorage 전용 · 선택)
*/
(function () {
  'use strict';

  // ───────────────────────── 기본 정의 ─────────────────────────
  var LANGS = [
    { code: 'ja', flag: '🇯🇵', name: '일본어',    native: '日本語',     bcp: 'ja-JP', mm: 'ja-JP', vp: 'ja', idx: 1 },
    { code: 'zh', flag: '🇨🇳', name: '중국어',    native: '中文(简体)', bcp: 'zh-CN', mm: 'zh-CN', vp: 'zh', idx: 2 },
    { code: 'en', flag: '🇺🇸', name: '영어',      native: 'English',    bcp: 'en-US', mm: 'en-US', vp: 'en', idx: 3 },
    { code: 'fr', flag: '🇫🇷', name: '프랑스어',  native: 'Français',   bcp: 'fr-FR', mm: 'fr-FR', vp: 'fr', idx: 4 },
    { code: 'it', flag: '🇮🇹', name: '이탈리아어', native: 'Italiano',  bcp: 'it-IT', mm: 'it-IT', vp: 'it', idx: 5 },
    { code: 'es', flag: '🇪🇸', name: '스페인어',  native: 'Español',    bcp: 'es-ES', mm: 'es-ES', vp: 'es', idx: 6 }
  ];
  var LB = {};
  LANGS.forEach(function (l) { LB[l.code] = l; });

  var CATS = Array.isArray(window.TALK_CATS) ? window.TALK_CATS : [];
  var ITEMS = [];
  var ITEM_BY = {};
  CATS.forEach(function (c) {
    c.items.forEach(function (it) { it._cat = c.id; ITEMS.push(it); ITEM_BY[it.id] = it; });
  });
  var CAT_BY = {};
  CATS.forEach(function (c) { CAT_BY[c.id] = c; });
  var ROLES = window.TALK_ROLES || {};
  var TOTAL = ITEMS.length;

  var THRESHOLD = 0.6;          // 내장 회화 매칭 합격선
  var MAX_RECENT = 20;
  var MAX_CACHE = 200;

  var K = {
    lang: 'talk.lang',
    favs: 'talk.favs.v1',
    recent: 'talk.recent.v1',
    key: 'talk.gemini.key',
    model: 'talk.gemini.model',
    cache: 'talk.freecache.v1',
    routine: 'talk.routine.v1',
    stats: 'talk.stats.v1',
    ttsEngine: 'talk.tts.engine',
    ttsVoice: 'talk.tts.voice',
    ttsModel: 'talk.tts.model',
    ttsModels: 'talk.tts.models'
  };

  var store = {
    get: function (k, d) { try { var raw = localStorage.getItem(k); return raw == null ? d : JSON.parse(raw); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function chip(code) {
    var L = LB[code] || LB.ja;
    return '<span class="code-chip cc-' + L.code + '">' + L.code.toUpperCase() + '</span>';
  }

  // ───────────────────────── 상태 ─────────────────────────
  var S = {
    tab: 'talk',
    lang: LB[store.get(K.lang, 'ja')] ? store.get(K.lang, 'ja') : 'ja',
    input: '',
    status: 'idle',     // idle | loading | ready | error
    result: null,
    cands: [],
    sel: null,
    listening: false,
    loadingMsg: '',
    notice: '',
    cat: null,
    rp: null,           // {cat, idx}
    sheet: null,
    seq: 0
  };

  var favs = store.get(K.favs, []);
  if (!Array.isArray(favs)) favs = [];
  var recent = store.get(K.recent, []);
  if (!Array.isArray(recent)) recent = [];
  var freeCache = store.get(K.cache, {});
  if (!freeCache || typeof freeCache !== 'object') freeCache = {};

  var voices = [];
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  // ── TTS 설정 ──
  var GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta';
  // Gemini TTS 모델 우선순위 (앞의 것부터 시도, 실패·할당량 초과 시 다음 모델로 자동 폴백).
  // GET /v1beta/models 로 실제 지원 모델을 한 번 탐색해 캐시하고, 그 목록과 함께 순서를 만든다.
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
  // Gemini speechConfig.languageCode 는 BCP-47 (중국어 만다린은 cmn-CN) 값을 받는다.
  var TTS_BCP = { ja: 'ja-JP', zh: 'cmn-CN', en: 'en-US', fr: 'fr-FR', it: 'it-IT', es: 'es-ES' };
  var TTS_EN = { ja: 'Japanese', zh: 'Mandarin Chinese', en: 'English', fr: 'French', it: 'Italian', es: 'Spanish' };
  // Gemini 3.8 TTS 의 speechMetadata.style (짧은 영어 전달 지시 — 원문은 parts[].text 에 그대로)
  var TTS_STYLE = 'natural, clear, friendly travel-conversation voice';
  var TTS_TEST = {
    ja: 'こんにちは。トイレはどこですか？',
    zh: '你好。洗手间在哪里？',
    en: 'Hello. Where is the restroom?',
    fr: 'Bonjour. Où sont les toilettes ?',
    it: "Ciao. Dov'è il bagno?",
    es: 'Hola. ¿Dónde está el baño?'
  };
  var MAX_TTS_CACHE = 80;

  // ───────────────────────── 내장 DB 매칭 ─────────────────────────
  function norm(s) { return String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); }

  function bigrams(s) {
    var a = [];
    for (var i = 0; i < s.length - 1; i++) a.push(s.slice(i, i + 2));
    return a;
  }
  function dice(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.length < 2 || b.length < 2) return 0;
    var A = bigrams(a), B = bigrams(b);
    var m = Object.create(null), hit = 0;
    A.forEach(function (g) { m[g] = (m[g] || 0) + 1; });
    B.forEach(function (g) { if (m[g] > 0) { hit++; m[g]--; } });
    return (2 * hit) / (A.length + B.length);
  }
  function simOne(q, t) {
    if (!t) return 0;
    if (q === t) return 1;
    if (t.indexOf(q) !== -1 && q.length >= 2) return 0.76 + 0.16 * (q.length / t.length);
    if (q.indexOf(t) !== -1) return 0.84 + 0.14 * (t.length / q.length);
    return dice(q, t);
  }
  function scoreItem(q, item) {
    var best = simOne(q, norm(item.ko));
    var kws = item.kw || [];
    for (var i = 0; i < kws.length; i++) {
      var n = norm(kws[i]);
      if (!n) continue;
      var s = 0;
      if (q === n) s = 1;
      else if (n.length === 1) s = 0;               // 한 글자 키워드는 정확히 같을 때만
      else if (q.indexOf(n) !== -1) {
        var cover = n.length / q.length;
        s = (cover >= 0.25 || n.length >= 4) ? 0.8 + 0.18 * Math.min(1, cover) : 0.38 + 0.2 * cover;
      } else if (n.indexOf(q) !== -1 && q.length >= 2) {
        s = 0.7 + 0.15 * (q.length / n.length);
      } else {
        s = dice(q, n) * 0.92;
      }
      if (s > best) best = s;
    }
    return best;
  }
  function matchDb(input) {
    var q = norm(input);
    if (!q) return [];
    var out = [];
    for (var i = 0; i < ITEMS.length; i++) {
      var s = scoreItem(q, ITEMS[i]);
      if (s >= 0.3) out.push({ item: ITEMS[i], score: s });
    }
    out.sort(function (a, b) { return b.score - a.score || a.item.ko.length - b.item.ko.length; });
    return out.slice(0, 4);
  }

  // ───────────────────────── 결과 만들기 ─────────────────────────
  function makeDbResult(item, input) {
    var L = LB[S.lang];
    var tr = item.tr[S.lang] || ['', ''];
    var keys = (item.keys || []).map(function (k) {
      var p = String(k[L.idx] || '').split('|');
      return { ko: k[0], word: p[0] || '', pron: p[1] || '' };
    });
    return {
      source: 'db', sid: item.id, cat: item._cat, input: input || item.ko, ko: item.ko,
      lang: S.lang, text: tr[0], pron: tr[1] || '', meaning: item.intent, nuance: '',
      keys: keys, alt: null
    };
  }

  // ───────────────────────── 렌더: 언어 바 ─────────────────────────
  function renderLangBar() {
    var bar = $('#langBar');
    bar.innerHTML = LANGS.map(function (l) {
      return '<button type="button" class="lang-btn" role="tab" data-lang="' + l.code + '" aria-selected="' + (l.code === S.lang ? 'true' : 'false') + '">' +
        chip(l.code) + l.name + '</button>';
    }).join('');
  }

  function setLang(code) {
    if (!LB[code]) return;
    if (code === S.lang) { renderLangBar(); return; }
    S.lang = code;
    store.set(K.lang, code);
    renderLangBar();
    if (S.cat) renderCatPanel(S.cat);
    if (S.tab === 'practice') { renderRoutine(); if (S.rp) renderRp(); }
    if (S.tab === 'saved') renderSaved();
    if (S.sel) {
      // 내장 회화 매칭 문장은 언어만 바꿔 즉시 표시
      S.result = makeDbResult(S.sel, S.input);
      S.status = 'ready';
      renderResult();
    } else if (S.input && (S.status === 'ready' || S.status === 'error' || S.status === 'loading')) {
      S.notice = '';
      runFree(S.input);
    }
  }

  // ───────────────────────── 렌더: 예시·상황별 회화 ─────────────────────────
  var EXAMPLES = ['화장실 어디예요?', '매운 거 빼고 덜 짜게 해 주세요', '계산서 주세요', '여권을 잃어버렸어요'];
  function renderExamples() {
    $('#examples').innerHTML = EXAMPLES.map(function (t) {
      return '<button type="button" class="ex-chip" data-ex="' + esc(t) + '">' + esc(t) + '</button>';
    }).join('');
  }
  function updateDbInfo() {
    $('#dbInfo').textContent = CATS.length + '가지 상황 · ' + TOTAL + '문장';
  }
  function catGridHTML(attrName) {
    return CATS.map(function (c) {
      return '<button type="button" class="cat-btn" ' + attrName + '="' + c.id + '">' +
        '<span class="cat-emoji" aria-hidden="true">' + c.emoji + '</span>' +
        '<span><span class="cat-name">' + esc(c.name) + '</span><span class="cat-count">' + c.items.length + '문장</span></span></button>';
    }).join('');
  }
  function renderCatGrid() {
    $('#catGrid').innerHTML = catGridHTML('data-cat');
    $('#rpCats').innerHTML = catGridHTML('data-rpcat');
  }
  function renderCatPanel(catId) {
    var c = CAT_BY[catId];
    if (!c) return;
    S.cat = catId;
    $('#catGrid').hidden = true;
    var panel = $('#catPanel');
    panel.hidden = false;
    $('#catTitle').textContent = c.emoji + ' ' + c.name;
    var L = LB[S.lang];
    $('#catItems').innerHTML = c.items.map(function (it) {
      var tr = it.tr[S.lang] || ['', ''];
      return '<li><button type="button" class="cat-item" data-item="' + it.id + '">' +
        '<span class="ci-ko">' + esc(it.ko) + '</span>' +
        '<span class="ci-tr" lang="' + L.bcp + '">' + chip(S.lang) + ' ' + esc(tr[0]) + '</span>' +
        '<span class="ci-pron">🗣 ' + esc(tr[1] || '발음은 듣기로 확인') + '</span>' +
        '</button></li>';
    }).join('');
  }
  function closeCatPanel() {
    S.cat = null;
    $('#catPanel').hidden = true;
    $('#catGrid').hidden = false;
  }

  // ───────────────────────── 렌더: 결과 카드 ─────────────────────────
  function isFavResult(r) {
    if (!r) return false;
    if (r.source === 'db' && r.sid) return favs.some(function (f) { return f.kind === 'db' && f.sid === r.sid; });
    if (r.source === 'gemini' || r.source === 'mymemory') {
      return favs.some(function (f) { return f.kind === 'free' && f.lang === r.lang && f.key === r.ko; });
    }
    return false;
  }

  function resultHTML(r) {
    var L = LB[r.lang] || LB.ja;
    var isDb = r.source === 'db';
    var badge, note;
    if (isDb) {
      badge = '<span class="badge db">✅ 오프라인 검증 회화</span>';
      note = '<p class="note">내장 회화 DB에서 찾은 검증 문장이에요. 인터넷 없이도 바로 쓸 수 있어요.</p>';
    } else if (r.source === 'gemini') {
      badge = '<span class="badge gm">✨ AI 맞춤 회화 · Gemini</span>';
      note = '<p class="note">내 Google AI Studio(Gemini) 키로 만든 맞춤 회화예요 · 키는 이 브라우저에만 저장됩니다.</p>';
    } else {
      badge = '<span class="badge mm">🔄 자동 직역 · 무료 API</span>';
      note = '<p class="note warn">무료 자동 번역(MyMemory)이라 직역투일 수 있어요. 한글 발음은 제공되지 않으니 🔊 듣기로 확인하세요 · 하루 무료 한도가 있어요. ⚙️ 설정에서 무료 Gemini 키를 넣으면 발음·핵심 단어까지 정확해져요.</p>';
    }
    if (S.notice) note += '<p class="note warn">' + esc(S.notice) + '</p>';

    var cat = isDb && CAT_BY[r.cat] ? '<span class="badge soft">' + CAT_BY[r.cat].emoji + ' ' + esc(CAT_BY[r.cat].name) + '</span>' : '';
    var srcLine = '';
    if (isDb && r.input && norm(r.input) !== norm(r.ko)) {
      srcLine = '<p class="src-input">말한 문장: <b>' + esc(r.input) + '</b></p>';
    } else if (!isDb) {
      srcLine = '<p class="src-input">한국어 원문: <b>' + esc(r.ko) + '</b></p>';
    }

    var pronHTML = r.pron
      ? '<div class="pron-row"><span class="pron-label">한글 발음</span><span class="pron">' + esc(r.pron) + '</span></div>'
      : '<div class="pron-row"><span class="pron-label">한글 발음</span><span class="pron none">표기 없음 · 🔊 듣기로 확인하세요</span></div>';

    var meaningHTML = r.meaning ? '<p class="meaning"><b>뜻 · 의도</b> &nbsp;' + esc(r.meaning) + '</p>' : '';
    var nuanceHTML = r.nuance ? '<p class="nuance">💡 ' + esc(r.nuance) + '</p>' : '';

    var keysHTML = '';
    if (r.keys && r.keys.length) {
      keysHTML = '<div class="keys-wrap"><span class="keys-title">핵심 명사·동사</span><ul class="keys">' + r.keys.map(function (k) {
        return '<li><span class="k-word" lang="' + L.bcp + '">' + esc(k.word) + '</span>' +
          (k.pron ? '<span class="k-pron">' + esc(k.pron) + '</span>' : '') +
          '<span class="k-eq">=</span><span class="k-ko">' + esc(k.ko) + '</span></li>';
      }).join('') + '</ul></div>';
    }

    var altHTML = '';
    if (r.alt && r.alt.text) {
      altHTML = '<div class="alt-box"><div class="alt-style">다른 표현 · ' + esc(r.alt.style || '') + '</div>' +
        '<div class="alt-text" lang="' + L.bcp + '">' + esc(r.alt.text) + '</div>' +
        (r.alt.pron ? '<div class="alt-pron">🗣 ' + esc(r.alt.pron) + '</div>' : '') + '</div>';
    }

    var fav = isFavResult(r);
    var aiBtn = (isDb && getGeminiKey())
      ? '<button type="button" class="act ai" data-act="ai">✨ AI로 더 자연스럽게 다듬기 (Gemini)</button>' : '';

    // 다른 후보
    var cands = S.cands.filter(function (c) { return !(isDb && c.item.id === r.sid); }).slice(0, 3);
    var candsHTML = '';
    if (cands.length) {
      candsHTML = '<div class="cands"><p class="cands-title">' + (isDb ? '비슷한 다른 문장' : '내장 회화에서 비슷한 문장') + '</p>' + cands.map(function (c) {
        var tr = c.item.tr[r.lang] || ['', ''];
        return '<button type="button" class="cand" data-cand="' + c.item.id + '">' +
          '<span class="c-emoji" aria-hidden="true">' + CAT_BY[c.item._cat].emoji + '</span>' +
          '<span class="c-main"><span class="c-ko">' + esc(c.item.ko) + '</span><span class="c-sub" lang="' + L.bcp + '">' + esc(tr[0]) + '</span></span>' +
          '<span class="c-go">보기 ›</span></button>';
      }).join('') + '</div>';
    }

    // 같은 상황 다음 문장 / 오늘의 루틴
    var nextHTML = '';
    if (isDb) {
      var c2 = CAT_BY[r.cat];
      var i2 = -1;
      for (var k2 = 0; k2 < c2.items.length; k2++) if (c2.items[k2].id === r.sid) i2 = k2;
      var nx = c2.items[i2 + 1];
      nextHTML = '<div class="next-row">' +
        (nx ? '<button type="button" class="next-btn" data-next="' + nx.id + '">➡️ 같은 상황 다음 문장</button>' : '') +
        '<button type="button" class="next-btn" data-act="routine">🎓 오늘의 5문장 루틴으로 연습</button></div>';
    }

    return '' +
      '<div class="badge-row">' + badge + cat + '</div>' +
      srcLine +
      '<div class="phrase-box">' +
        '<div class="phrase-lang">' + chip(r.lang) + ' ' + esc(L.name) + ' · ' + esc(L.native) + '</div>' +
        '<p class="phrase" lang="' + L.bcp + '">' + esc(r.text) + '</p>' +
        pronHTML +
      '</div>' +
      meaningHTML + nuanceHTML + keysHTML + altHTML +
      '<div class="actions">' +
        '<button type="button" class="act primary" data-act="speak">🔊 듣기</button>' +
        '<button type="button" class="act practice" data-act="practice">🎙️ 따라 말하기 연습</button>' +
        '<button type="button" class="act" data-act="slow">🐢 천천히</button>' +
        '<button type="button" class="act" data-act="show">📱 크게 보여주기</button>' +
        '<button type="button" class="act' + (fav ? ' on' : '') + '" data-act="fav">' + (fav ? '⭐ 즐겨찾기됨' : '☆ 즐겨찾기') + '</button>' +
        '<button type="button" class="act" data-act="copy">📋 복사</button>' +
        aiBtn +
      '</div>' +
      note + nextHTML + candsHTML;
  }

  function renderResult() {
    var wrap = $('#resultWrap');
    if (S.status === 'idle') { wrap.hidden = true; wrap.innerHTML = ''; return; }
    wrap.hidden = false;
    if (S.status === 'loading') {
      var c2 = S.cands.length ? '<div class="cands"><p class="cands-title">내장 회화에서 비슷한 문장</p>' + S.cands.slice(0, 3).map(function (c) {
        var tr = c.item.tr[S.lang] || ['', ''];
        return '<button type="button" class="cand" data-cand="' + c.item.id + '">' +
          '<span class="c-emoji" aria-hidden="true">' + CAT_BY[c.item._cat].emoji + '</span>' +
          '<span class="c-main"><span class="c-ko">' + esc(c.item.ko) + '</span><span class="c-sub">' + esc(tr[0]) + '</span></span>' +
          '<span class="c-go">보기 ›</span></button>';
      }).join('') + '</div>' : '';
      wrap.innerHTML = '<div class="badge-row"><span class="badge soft">⏳ 번역 중</span></div>' +
        '<div class="loading"><span class="spinner" aria-hidden="true"></span><span>' + esc(S.loadingMsg || '회화를 찾고 있어요…') + '</span></div>' +
        '<p class="src-input">한국어: <b>' + esc(S.input) + '</b></p>' + c2;
      return;
    }
    if (S.status === 'error') {
      var r = S.result || {};
      var msg;
      if (r.errType === 'quota') msg = '무료 번역(MyMemory)의 오늘 사용 한도를 다 썼어요. 내일 다시 시도하거나, ⚙️ 설정에서 무료 Gemini 키를 넣으면 바로 번역돼요.';
      else if (r.errType === 'network') msg = '인터넷에 연결하지 못했어요. 내장 회화는 오프라인에서도 그대로 쓸 수 있어요.';
      else msg = '무료 번역에서 결과를 받지 못했어요. 잠시 후 다시 시도하거나, ⚙️ 설정에서 무료 Gemini 키를 넣어 보세요.';
      var cands = S.cands.length ? '<div class="cands"><p class="cands-title">대신 내장 회화에서 비슷한 문장을 찾아봤어요</p>' + S.cands.slice(0, 4).map(function (c) {
        var tr = c.item.tr[S.lang] || ['', ''];
        return '<button type="button" class="cand" data-cand="' + c.item.id + '">' +
          '<span class="c-emoji" aria-hidden="true">' + CAT_BY[c.item._cat].emoji + '</span>' +
          '<span class="c-main"><span class="c-ko">' + esc(c.item.ko) + '</span><span class="c-sub">' + esc(tr[0]) + '</span></span>' +
          '<span class="c-go">보기 ›</span></button>';
      }).join('') + '</div>'
        : '<p class="note info">비슷한 내장 문장도 찾지 못했어요. 아래 <b>상황별 회화</b>에서 직접 찾아보세요.</p>';
      wrap.innerHTML = '<div class="badge-row"><span class="badge err">⚠️ 번역 엔진 연결 실패</span></div>' +
        (S.notice ? '<p class="note warn">' + esc(S.notice) + '</p>' : '') +
        '<p class="src-input">한국어 원문: <b>' + esc(S.input) + '</b></p>' +
        '<p class="note err">' + esc(msg) + '</p>' +
        '<div class="actions"><button type="button" class="act primary" data-act="settings">⚙️ 설정 열기 (Gemini 키)</button></div>' +
        cands;
      return;
    }
    if (!S.result) { wrap.hidden = true; wrap.innerHTML = ''; return; }
    wrap.innerHTML = resultHTML(S.result);
  }

  function scrollToResult() {
    var wrap = $('#resultWrap');
    if (wrap.hidden) return;
    var rect = wrap.getBoundingClientRect();
    // 결과 카드를 6개국어 바 바로 아래에 오도록 올려 준다 (입력 카드는 위로 지나감)
    var barH = 128;
    var topY = Math.max(0, rect.top + window.pageYOffset - barH);
    var y = topY;
    try {
      var vh = window.innerHeight || document.documentElement.clientHeight || 800;
      var wide = !!(window.matchMedia && window.matchMedia('(min-width: 760px)').matches);
      var actions = wrap.querySelector('.actions');
      if (!wide && actions) {
        // 모바일: 하단 플로팅 마이크 버튼(FAB)이 '즐겨찾기 · 복사' 버튼 줄을 가리지 않도록,
        // 버튼 줄이 FAB 위로 오게 결과 카드를 조금 더 올려서 보여 준다.
        // (단, 문장 박스가 상단 바 아래로 숨지 않는 선에서만)
        var aBottom = actions.getBoundingClientRect().bottom + window.pageYOffset;
        var fabZone = (topY > 120 ? 132 : 176);      // 스크롤 후 FAB(접힌 54px + 아래 여백 66px + 여유)
        // 문장 박스(.phrase-box)가 상단 바 아래로 숨지 않는 선에서 최대한 더 올린다.
        var phraseBox = wrap.querySelector('.phrase-box');
        var maxY = phraseBox ? (phraseBox.getBoundingClientRect().top + window.pageYOffset - barH - 2) : y;
        if (maxY < y) maxY = y;
        var want = aBottom - (vh - fabZone);
        if (want > 0) {
          var add = Math.min(want, maxY - y);
          if (add > 0) y = y + add;
        }
      }
    } catch (e) {}
    if (Math.abs(y - window.pageYOffset) > 12) {
      try { window.scrollTo({ top: y, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, y); }
    }
  }

  // ───────────────────────── 조회 흐름 ─────────────────────────
  function setInputValue(v) { var el = $('#inputText'); if (el.value !== v) el.value = v; }

  function runLookup(text) {
    var q = String(text || '').trim();
    if (!q) { toast('한국어 문장을 말하거나 입력해 주세요'); return; }
    if (S.tab !== 'talk') setTab('talk');
    S.input = q;
    S.notice = '';
    setInputValue(q);
    S.cands = matchDb(q);
    if (S.cands.length && S.cands[0].score >= THRESHOLD) {
      selectSentence(S.cands[0].item, q, true);
    } else {
      runFree(q);
    }
    scrollToResult();
  }

  function selectSentence(item, input, push) {
    S.seq++;                       // 진행 중인 비동기 요청 무효화
    S.sel = item;
    S.input = input || item.ko;
    S.status = 'ready';
    S.result = makeDbResult(item, S.input);
    if (S.cands.length === 0 || S.cands[0].item.id !== item.id) S.cands = matchDb(S.input);
    renderResult();
    if (push !== false) pushRecent({ kind: 'db', sid: item.id, input: S.input, lang: S.lang });
    scrollToResult();
  }

  function getGeminiKey() { var k = store.get(K.key, ''); return typeof k === 'string' ? k.trim() : ''; }
  function getGeminiModel() { var m = store.get(K.model, ''); return (typeof m === 'string' && m.trim()) ? m.trim() : 'gemini-2.5-flash'; }

  function cacheKey(lang, text) { return lang + '|' + text; }
  function getFreeCache(lang, text) {
    var e = freeCache[cacheKey(lang, text)];
    return (e && e.text) ? e : null;
  }
  function setFreeCache(lang, text, r) {
    freeCache[cacheKey(lang, text)] = {
      src: r.src, text: r.text, pron: r.pron || '', meaning: r.meaning || '', nuance: r.nuance || '',
      keys: r.keys || [], alt: r.alt || null, at: Date.now()
    };
    var ks = Object.keys(freeCache);
    if (ks.length > MAX_CACHE) {
      ks.sort(function (a, b) { return (freeCache[a].at || 0) - (freeCache[b].at || 0); });
      ks.slice(0, ks.length - MAX_CACHE).forEach(function (k) { delete freeCache[k]; });
    }
    store.set(K.cache, freeCache);
  }

  function applyFreeResult(r, text, lang) {
    S.sel = null;
    S.lang = lang;
    S.result = {
      source: r.src, input: text, ko: text, lang: lang, text: r.text, pron: r.pron || '',
      meaning: r.meaning || '', nuance: r.nuance || '', keys: r.keys || [], alt: r.alt || null
    };
    S.status = 'ready';
    renderResult();
    pushRecent({ kind: 'free', input: text, lang: lang, at: Date.now() });
    scrollToResult();
  }

  function runFree(text) {
    var mySeq = ++S.seq;
    var lang = S.lang;
    S.sel = null;
    S.cands = (S.cands && norm(S.input) === norm(text)) ? S.cands : matchDb(text);
    S.status = 'loading';
    S.result = null;
    S.loadingMsg = getGeminiKey() ? '✨ Gemini AI가 맞춤 회화를 만드는 중…' : '무료 번역으로 회화를 만드는 중…';
    renderResult();

    var cached = getFreeCache(lang, text);
    if (cached) {
      applyFreeResult(cached, text, lang);
      return;
    }

    (async function () {
      var geminiErr = null;
      if (getGeminiKey()) {
        try {
          var g = await callGemini(text, lang);
          if (mySeq !== S.seq) return;
          setFreeCache(lang, text, g);
          applyFreeResult(g, text, lang);
          return;
        } catch (e) { geminiErr = e || { type: 'http' }; }
      }
      try {
        var m = await callMyMemory(text, lang);
        if (mySeq !== S.seq) return;
        if (geminiErr) S.notice = geminiErrMsg(geminiErr) + ' 대신 무료 번역(MyMemory)으로 보여 드려요.';
        setFreeCache(lang, text, m);
        applyFreeResult(m, text, lang);
      } catch (e2) {
        if (mySeq !== S.seq) return;
        if (geminiErr) S.notice = geminiErrMsg(geminiErr);
        S.status = 'error';
        S.result = { source: 'error', input: text, ko: text, lang: lang, errType: (e2 && e2.type) || 'network' };
        renderResult();
      }
    })();
  }

  async function refineWithGemini() {
    if (!S.result || S.result.source !== 'db') return;
    var text = S.sel ? S.sel.ko : S.input;
    var lang = S.lang;
    var prev = S.result;
    var mySeq = ++S.seq;
    S.loadingMsg = '✨ Gemini가 더 자연스러운 표현을 만드는 중…';
    S.status = 'loading';
    renderResult();
    try {
      var r = await callGemini(text, lang);
      if (mySeq !== S.seq) return;
      S.notice = '';
      setFreeCache(lang, text, r);
      applyFreeResult(r, text, lang);
    } catch (e) {
      if (mySeq !== S.seq) return;
      S.result = prev;
      S.status = 'ready';
      renderResult();
      toast(geminiErrMsg(e));
    }
  }

  // ───────────────────────── 외부 API ─────────────────────────
  function decodeEntities(s) {
    try { var ta = document.createElement('textarea'); ta.innerHTML = s; return ta.value; } catch (e) { return s; }
  }

  async function callMyMemory(text, langCode) {
    var L = LB[langCode];
    var url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) + '&langpair=' + encodeURIComponent('ko|' + L.mm);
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
    return { src: 'mymemory', text: t, pron: '', meaning: '', nuance: '', keys: [], alt: null };
  }

  var GEMINI_SCHEMA = {
    type: 'OBJECT',
    properties: {
      text: { type: 'STRING' },
      pron: { type: 'STRING' },
      meaning: { type: 'STRING' },
      nuance: { type: 'STRING' },
      keys: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: { ko: { type: 'STRING' }, word: { type: 'STRING' }, pron: { type: 'STRING' } },
          required: ['ko', 'word', 'pron']
        }
      },
      alt: {
        type: 'OBJECT',
        properties: { style: { type: 'STRING' }, text: { type: 'STRING' }, pron: { type: 'STRING' } },
        required: ['style', 'text', 'pron']
      }
    },
    required: ['text', 'pron', 'meaning', 'nuance', 'keys', 'alt']
  };

  async function callGemini(text, langCode) {
    var key = getGeminiKey();
    var model = getGeminiModel();
    if (!key) throw { type: 'nokey' };
    var L = LB[langCode];
    var prompt = [
      '너는 한국인 여행자를 돕는 ' + L.name + ' 현지 회화 코치다.',
      '아래 한국어 문장을 ' + L.name + '(' + L.native + ')으로, 여행 현지에서 바로 쓰는 자연스러운 회화체 1문장으로 번역해 JSON으로만 답해라.',
      '한국어 문장: "' + text + '"',
      '',
      '규칙:',
      '- text: 현지인이 실제로 쓰는 자연스러운 회화체 1문장 (정중함은 유지하되 딱딱하지 않게).',
      '- pron: text의 한국어 발음 표기. 한글만 사용하고 실제 발음에 가장 가깝게 적어라. 예: トイレはどこですか？ → 토이레와 도코데스카? / Where is the restroom? → 웨어 이즈 더 레스트룸? / Où sont les toilettes ? → 우 송 레 투알레트?',
      '- meaning: 한국어 뜻 또는 의도 한 줄.',
      '- nuance: 직역과 다른 뉘앙스·사용 팁 한 줄 (없으면 빈 문자열).',
      '- keys: 문장 속 핵심 명사·동사·표현 2~4개. 각 항목 {ko: 한국어 뜻, word: ' + L.name + ' 단어/표현, pron: 그 단어의 한글 발음}.',
      '- alt: 같은 뜻의 더 공손하거나 더 캐주얼한 대체 표현 1개 {style: "더 공손하게" 같은 짧은 설명, text, pron}.'
    ].join('\n');

    var url = GEMINI_API + '/models/' + encodeURIComponent(model) + ':generateContent';
    var res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.35, responseMimeType: 'application/json', responseSchema: GEMINI_SCHEMA }
        })
      });
    } catch (e) { throw { type: 'network' }; }

    if (!res.ok) {
      if (res.status === 400 || res.status === 401 || res.status === 403) throw { type: 'key', status: res.status };
      if (res.status === 404) throw { type: 'model' };
      if (res.status === 429) throw { type: 'quota' };
      throw { type: 'http', status: res.status };
    }
    var data;
    try { data = await res.json(); } catch (e) { throw { type: 'bad' }; }
    var txt = '';
    try { txt = (data.candidates[0].content.parts || []).map(function (p) { return p.text || ''; }).join(''); } catch (e) { throw { type: 'bad' }; }
    var obj = null;
    try { obj = JSON.parse(txt); } catch (e) {
      var m = txt.match(/\{[\s\S]*\}/);
      if (m) { try { obj = JSON.parse(m[0]); } catch (e2) {} }
    }
    if (!obj || !obj.text) throw { type: 'bad' };
    var keys = Array.isArray(obj.keys) ? obj.keys.filter(function (k) { return k && k.word; }).map(function (k) {
      return { ko: String(k.ko || ''), word: String(k.word || ''), pron: String(k.pron || '') };
    }) : [];
    var alt = (obj.alt && obj.alt.text) ? { style: String(obj.alt.style || '다른 표현'), text: String(obj.alt.text), pron: String(obj.alt.pron || '') } : null;
    return { src: 'gemini', text: String(obj.text), pron: String(obj.pron || ''), meaning: String(obj.meaning || ''), nuance: String(obj.nuance || ''), keys: keys, alt: alt };
  }

  function geminiErrMsg(e) {
    var t = e && e.type;
    if (t === 'key') return 'Gemini 키가 올바르지 않거나 권한이 없어요. ⚙️ 설정에서 키를 확인해 주세요.';
    if (t === 'model') return 'Gemini 모델 이름을 찾을 수 없어요. ⚙️ 설정에서 모델명을 확인해 주세요.';
    if (t === 'quota') return 'Gemini 무료 한도를 초과했어요. 잠시 후 다시 시도해 주세요.';
    if (t === 'network') return 'Gemini에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.';
    return 'Gemini 호출에 실패했어요.';
  }

  // ───────────────────────── TTS: Gemini TTS 1순위 · 기기 내장 음성 안전 폴백 ─────────────────────────
  //  1) 저장된 Gemini 키(BYOK · localStorage)로 Gemini TTS 를 호출해 원어민 발음으로 읽는다.
  //     - Gemini 3.8 TTS: parts[].text(원문 그대로) + speechMetadata.style + speechConfig.languageCode (v1beta)
  //     - 2.5 / 3.1 preview 계열: "발음 지시 + 원문" 프롬프트, 응답 raw PCM(audio/L16) → WAV 헤더를 붙여 재생
  //     - 모델은 GET /v1beta/models 로 한 번 탐색해 캐시 + 우선순위 목록으로 자동 폴백
  //  2) 키 없음·오프라인·API 오류 시: 해당 언어 음성팩이 "있을 때만" 기기 내장 TTS 로 대신 읽는다.
  //     (음성팩이 없는데 speak 하면 한국어 보이스가 외국어를 억지로 읽으므로 절대 호출하지 않는다)
  var ttsCache = new Map();          // key: lang|text|voice → { blob, url, model, mime, kind, bytes, dur }
  var ttsAudio = null;               // 현재 재생 중인 <audio>
  var ttsAbort = null;               // 진행 중인 Gemini TTS 요청의 AbortController
  var ttsReq = 0;                    // 연속 탭 시 이전 요청 무효화용 토큰
  var ttsLoadingBtn = null;
  var ttsDiscovery = null;           // 진행 중인 모델 탐색 Promise
  var ttsModelList = null;           // 탐색된 TTS 모델 목록 (메모리)
  var ttsTestSeq = 0;

  function ttsCacheKey(lang, text, voice) { return lang + '|' + text + '|' + voice; }
  function getTtsEngine() { var v = store.get(K.ttsEngine, 'gemini'); return v === 'device' ? 'device' : 'gemini'; }
  function getTtsVoice() {
    var v = store.get(K.ttsVoice, 'Kore');
    for (var i = 0; i < TTS_VOICES.length; i++) if (TTS_VOICES[i].id === v) return v;
    return 'Kore';
  }
  function getLastTtsModel() { var v = store.get(K.ttsModel, ''); return typeof v === 'string' ? v : ''; }
  function setLastTtsModel(m) { if (m && getLastTtsModel() !== m) store.set(K.ttsModel, m); }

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

  // ── 오디오 포맷: base64 → bytes → (raw PCM 이면) 표준 44바이트 RIFF/WAVE 헤더 부착 ──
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
    dv.setUint32(4, 36 + dataLen, true);   // RIFF 청크 크기 = 36 + data
    tag(8, 'WAVE');
    tag(12, 'fmt ');
    dv.setUint32(16, 16, true);            // fmt 청크 크기
    dv.setUint16(20, 1, true);             // 오디오 포맷 = PCM
    dv.setUint16(22, ch, true);            // 채널 수
    dv.setUint32(24, sr, true);            // 샘플레이트
    dv.setUint32(28, byteRate, true);      // 초당 바이트
    dv.setUint16(32, blockAlign, true);    // 블록 정렬
    dv.setUint16(34, bps, true);           // 비트 깊이
    tag(36, 'data');
    dv.setUint32(40, dataLen, true);       // 데이터 크기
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
    if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return 'wav'; // RIFF
    if (bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return 'mp3';                   // ID3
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
      // raw 16-bit signed LE PCM → 이어 붙여서 WAV 헤더 씌우기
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
          if (!res.ok) return null;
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
    var bcp = TTS_BCP[L.code] || L.bcp;
    var part;
    if (newSchema) {
      // 3.8+: text 는 원문 그대로(딱 읽을 문장만), 전달 방식·언어는 메타데이터로 분리
      part = { text: String(text) };
      if (!minimal) part.speechMetadata = { style: TTS_STYLE };
    } else {
      // 2.5 / 3.1 preview: "Say ...: " 형식의 발음 지시 프롬프트 + 원문
      part = { text: 'Say this sentence aloud in a natural native ' + (TTS_EN[L.code] || L.name) + " speaker's pronunciation, clear and at a natural conversational pace. Say only the sentence: \"" + String(text) + '"' };
    }
    var speechCfg = { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice || 'Kore' } } };
    if (!minimal) speechCfg.languageCode = bcp;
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
      throw { type: cls, status: res.status, model: model };
    }
    var data;
    try { data = await res.json(); } catch (e3) { throw { type: 'bad', model: model }; }
    var decoded;
    try { decoded = decodeAudioResponse(collectInlineAudio(data)); } catch (e4) { e4.model = model; throw e4; }
    decoded.model = model;
    return decoded;
  }
  async function geminiTtsSynthesize(text, L, voice, signal) {
    var key = getGeminiKey();
    if (!key) throw { type: 'nokey' };
    var models = getTtsCandidates();
    var lastErr = null;
    var tries = 0;
    for (var i = 0; i < models.length && tries < 5; i++) {
      tries++;
      try {
        var r = await geminiTtsModelRequest(models[i], key, text, L, voice, signal, false);
        setLastTtsModel(models[i]);
        return r;
      } catch (e) {
        if (e && e.type === 'abort') throw e;
        lastErr = e || { type: 'http' };
        if (e && (e.type === 'key' || e.type === 'network' || e.type === 'nokey')) throw e;
        // model / badreq / server / quota → 다음 모델로 자동 폴백 (할당량·모델 지원은 모델별로 다름)
      }
    }
    throw lastErr || { type: 'model' };
  }

  // ── 오디오 재생·캐시 ──
  function setBtnLoading(btn) {
    if (!btn || btn._ttsLabel != null) return;
    btn._ttsLabel = btn.textContent;
    btn.textContent = '🔊 불러오는 중…';
    btn.classList.add('tts-loading');
    btn.setAttribute('aria-busy', 'true');
  }
  function clearBtnLoading(btn) {
    if (!btn) return;
    if (btn._ttsLabel != null) { btn.textContent = btn._ttsLabel; btn._ttsLabel = null; }
    btn.classList.remove('tts-loading');
    btn.removeAttribute('aria-busy');
  }
  function stopAudio() {
    if (!ttsAudio) return;
    var a = ttsAudio;
    ttsAudio = null;
    try { a.pause(); } catch (e) {}
    try { a.currentTime = 0; } catch (e) {}
  }
  function stopAllSpeech() {
    ttsReq++;
    if (ttsAbort) { try { ttsAbort.abort(); } catch (e) {} ttsAbort = null; }
    stopAudio();
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
    if (ttsLoadingBtn) { clearBtnLoading(ttsLoadingBtn); ttsLoadingBtn = null; }
  }
  function putTtsCache(key, entry) {
    if (ttsCache.has(key)) {
      var old = ttsCache.get(key);
      ttsCache.delete(key);
      if (old && old.url && (!entry || old.url !== entry.url) && (!ttsAudio || ttsAudio.src !== old.url)) {
        try { URL.revokeObjectURL(old.url); } catch (e) {}
      }
    }
    ttsCache.set(key, entry);
    while (ttsCache.size > MAX_TTS_CACHE) {
      var firstKey = ttsCache.keys().next().value;
      var oe = ttsCache.get(firstKey);
      ttsCache.delete(firstKey);
      if (oe && oe.url && (!ttsAudio || ttsAudio.src !== oe.url)) { try { URL.revokeObjectURL(oe.url); } catch (e) {} }
    }
  }
  function playEntry(entry, rate) {
    stopAudio();
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
    var a;
    try { a = new Audio(entry.url); } catch (e) { toast('음성을 재생하지 못했어요'); return; }
    var r = rate || 1;
    var applyRate = function () {
      try {
        a.playbackRate = r;
        a.preservesPitch = true;
        if ('webkitPreservesPitch' in a) a.webkitPreservesPitch = true;
        if ('mozPreservesPitch' in a) a.mozPreservesPitch = true;
      } catch (e) {}
    };
    try { a.preload = 'auto'; } catch (e) {}
    applyRate();
    a.addEventListener('loadedmetadata', applyRate);
    a.addEventListener('canplay', applyRate);
    a.addEventListener('ended', function () { if (ttsAudio === a) ttsAudio = null; });
    ttsAudio = a;
    var p = null;
    try { p = a.play(); } catch (e) {}
    if (p && typeof p.catch === 'function') {
      p.catch(function (err) {
        if (err && err.name === 'AbortError') return;
        if (err && err.name === 'NotAllowedError') { toast('소리를 켜려면 듣기 버튼을 한 번 더 눌러 주세요'); return; }
        toast('음성을 재생하지 못했어요 · 버튼을 한 번 더 눌러 주세요');
      });
    }
  }

  // ── 기기 내장 TTS (speechSynthesis) — 해당 언어 음성팩이 있을 때만 사용 ──
  function loadVoices() {
    try { voices = ('speechSynthesis' in window) ? (window.speechSynthesis.getVoices() || []) : []; } catch (e) { voices = []; }
  }
  function setupVoices() {
    if (!('speechSynthesis' in window)) return;
    loadVoices();
    try { window.speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (e) {}
    try { window.speechSynthesis.onvoiceschanged = loadVoices; } catch (e) {}
    // 일부 안드로이드 브라우저는 voiceschanged를 늦게(또는 한 번도) 보내지 않아 몇 번 더 확인한다.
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
    if (v.localService === false) s += 4;      // 원격(온라인) 음성이 더 자연스러운 경우가 많다
    if (name.indexOf('espeak') !== -1) s -= 6;
    if (name.indexOf('compact') !== -1) s -= 2;
    return s;
  }
  function pickVoice(L) {
    if (!voices.length) loadVoices();
    if (!voices.length) return null;
    var want = String(L.bcp || '').toLowerCase().replace(/_/g, '-');
    var vp = String(L.vp || '').toLowerCase();
    var cands = [];
    for (var i = 0; i < voices.length; i++) {
      var v = voices[i];
      var vl = String(v.lang || '').toLowerCase().replace(/_/g, '-');
      if (!vl) continue;
      if (vl === 'ko' || vl.indexOf('ko-') === 0) continue;            // 한국어 보이스로 외국어를 읽지 않는다
      var exact = vl === want;
      var prefix = (vl === vp || vl.indexOf(vp + '-') === 0);
      if (!exact && !prefix) continue;
      cands.push({ v: v, score: voiceScore(v, exact) });
    }
    if (!cands.length) return null;
    cands.sort(function (a, b) { return b.score - a.score; });
    return cands[0].v;
  }
  function speakDevice(text, L, rate) {
    if (!('speechSynthesis' in window)) { toast('이 브라우저는 음성 읽기를 지원하지 않아요'); return false; }
    var v = pickVoice(L);
    if (!v) {
      toast('이 기기에 ' + L.name + ' 음성팩이 없어요 · ⚙️ 설정(Gemini TTS 키) 또는 기기 설정 > 일반 > 텍스트 음성 변환');
      return false;
    }
    try { window.speechSynthesis.cancel(); } catch (e) {}
    var u;
    try { u = new SpeechSynthesisUtterance(text); } catch (e) { toast('음성 재생을 시작하지 못했어요'); return false; }
    u.lang = L.bcp;
    u.rate = rate || 1;
    u.voice = v;
    u.onerror = function (e) {
      if (!e || e.error === 'canceled' || e.error === 'interrupted') return;
      toast('기기 음성을 재생하지 못했어요 · 기기 TTS 설정을 확인해 주세요');
    };
    try { window.speechSynthesis.speak(u); return true; }
    catch (e) { toast('음성 재생에 실패했어요'); return false; }
  }

  // ── 듣기 진입점 ──
  function speak(text, langCode, rate, btn) {
    if (!text) return;
    var L = LB[langCode] || LB.ja;
    rate = rate || 1;
    stopAllSpeech();
    var myReq = ttsReq;
    if (getTtsEngine() === 'gemini' && getGeminiKey() && typeof fetch === 'function') {
      speakGemini(text, L, rate, btn, myReq);
    } else {
      speakDevice(text, L, rate);
    }
  }
  async function speakGemini(text, L, rate, btn, myReq) {
    var voice = getTtsVoice();
    var ck = ttsCacheKey(L.code, text, voice);
    var hit = ttsCache.get(ck);
    if (hit) { playEntry(hit, rate); return; }          // 캐시된 문장은 API 호출 없이 즉시 재생
    setBtnLoading(btn);
    ttsLoadingBtn = btn || null;
    var ctrl = null;
    try { ctrl = new AbortController(); } catch (e) {}
    ttsAbort = ctrl;
    try {
      var res = await geminiTtsSynthesize(text, L, voice, ctrl ? ctrl.signal : null);
      if (myReq !== ttsReq) return;
      var entry = { blob: res.blob, url: URL.createObjectURL(res.blob), model: res.model, mime: res.mime, kind: res.kind, bytes: res.bytes, dur: res.dur || 0, at: Date.now() };
      putTtsCache(ck, entry);
      clearBtnLoading(btn);
      if (ttsLoadingBtn === btn) ttsLoadingBtn = null;
      playEntry(entry, rate);
    } catch (err) {
      if (myReq !== ttsReq) return;
      if (err && err.type === 'abort') return;
      clearBtnLoading(btn);
      if (ttsLoadingBtn === btn) ttsLoadingBtn = null;
      var v = pickVoice(L);
      if (v) {
        toast('AI 음성 실패(' + ttsErrShort(err) + ') · 기기 음성으로 읽어요');
        speakDevice(text, L, rate);
      } else {
        toast('AI 음성 실패(' + ttsErrShort(err) + ') · 이 기기에 ' + L.name + ' 음성팩도 없어요 · ⚙️ 설정 확인');
      }
    } finally {
      if (ttsAbort === ctrl) ttsAbort = null;
    }
  }

  // ── ⚙️ 설정: 음성 엔진·보이스 선택 & 테스트 듣기 ──
  function updateTtsEngineUI() {
    var segs = document.querySelectorAll('#sheetBody [data-tts-engine]');
    for (var i = 0; i < segs.length; i++) {
      segs[i].setAttribute('aria-pressed', segs[i].getAttribute('data-tts-engine') === getTtsEngine() ? 'true' : 'false');
    }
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
    var key = getGeminiKey();
    if (!key) { setTtsTestMsg('warn', '⚠️ 먼저 아래 Gemini API 키를 저장해 주세요'); return; }
    var L = LB[S.lang] || LB.ja;
    var text = TTS_TEST[L.code] || TTS_TEST.ja;
    var voice = getTtsVoice();
    var oldLabel = btn.textContent;
    btn.textContent = '⏳ 만드는 중…';
    btn.disabled = true;
    setTtsTestMsg('load', '⏳ Gemini TTS로 ' + L.name + ' 음성을 만드는 중…');
    stopAllSpeech();
    try {
      var res = await geminiTtsSynthesize(text, L, voice, null);
      if (seq !== ttsTestSeq) return;
      var entry = { blob: res.blob, url: URL.createObjectURL(res.blob), model: res.model, mime: res.mime, kind: res.kind, bytes: res.bytes, dur: res.dur || 0, at: Date.now() };
      putTtsCache(ttsCacheKey(L.code, text, voice), entry);   // 같은 문장은 이후 듣기에서 재사용
      playEntry(entry, 1.0);
      var durTxt = res.dur ? ' · ' + res.dur.toFixed(1) + '초' : '';
      setTtsTestMsg('ok', '✅ 성공 · 모델 ' + res.model + ' · ' + res.kind + durTxt);
      refreshTtsTestHint();
    } catch (e) {
      if (seq !== ttsTestSeq) return;
      setTtsTestMsg('err', '❌ 실패 · ' + ttsErrDetail(e));
    } finally {
      if (seq === ttsTestSeq) { btn.disabled = false; btn.textContent = oldLabel; }
    }
  }
  function refreshTtsTestHint() {
    var hint = $('#ttsTestHint');
    if (!hint) return;
    var L = LB[S.lang] || LB.ja;
    var ttsNow = getLastTtsModel();
    hint.innerHTML = '지금 고른 언어(' + esc(L.name) + ')로 「' + esc(TTS_TEST[L.code] || TTS_TEST.ja) + '」를 실제로 만들어 재생해 봐요.' + (ttsNow ? ' · 최근 성공 모델 <b>' + esc(ttsNow) + '</b>' : '');
  }

  // ───────────────────────── 음성 인식: 통역 (한국어) ─────────────────────────
  var rec = null;
  var finalBuf = '';

  function showHint(msg) {
    var h = $('#micHint');
    if (!h) return;
    if (!msg) { h.hidden = true; h.textContent = ''; return; }
    h.hidden = false; h.textContent = msg;
  }
  function updateMicUI() {
    var btn = $('#fabMic');
    if (!btn) return;
    btn.classList.toggle('listening', !!S.listening);
    $('#fabIco').textContent = S.listening ? '⏹️' : '🎙️';
    $('#fabLabel').textContent = S.listening ? '듣는 중' : '말하기';
    btn.setAttribute('aria-pressed', S.listening ? 'true' : 'false');
    btn.setAttribute('aria-label', S.listening ? '듣는 중 — 탭하여 멈춤' : '한국어로 말하기');
  }
  function setupMic() {
    if (!SR) {
      var b = $('#fabMic');
      b.classList.add('unsupported');
      b.dataset.unsupported = '1';
      $('#fabIco').textContent = '⌨️';
      $('#fabLabel').textContent = '직접 입력';
      showHint('이 브라우저(기기)는 음성 인식을 지원하지 않아요. 아래 입력창에 한국어로 직접 입력하면 똑같이 6개국어 회화를 찾아 드려요. (안드로이드 크롬·삼성 인터넷에서 음성 입력 가능)');
    }
  }
  function startListening() {
    if (!SR) { toast('이 브라우저는 음성 인식을 지원하지 않아요. 직접 입력해 주세요.'); $('#inputText').focus(); return; }
    if (S.listening && rec) { try { rec.stop(); } catch (e) {} return; }
    finalBuf = '';
    try {
      rec = new SR();
      rec.lang = 'ko-KR';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
    } catch (e) { toast('음성 인식을 시작하지 못했어요. 직접 입력해 주세요.'); return; }

    rec.onstart = function () { S.listening = true; updateMicUI(); };
    rec.onresult = function (ev) {
      var interim = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var r = ev.results[i];
        var txt = r[0] ? r[0].transcript : '';
        if (r.isFinal) finalBuf += txt; else interim += txt;
      }
      var shown = (finalBuf + interim).trim();
      if (shown) setInputValue(shown);
    };
    rec.onerror = function (ev) {
      S.listening = false; updateMicUI();
      var err = ev && ev.error;
      var msg = '음성 인식에 문제가 생겼어요. 아래에 직접 입력해 주세요.';
      if (err === 'not-allowed' || err === 'service-not-allowed') msg = '마이크 권한이 필요해요. 주소창 옆 자물쇠(사이트 설정)에서 마이크를 허용한 뒤 다시 눌러 주세요.';
      else if (err === 'no-speech') msg = '잘 들리지 않았어요. 버튼을 누르고 또렷하게 말씀해 주세요.';
      else if (err === 'network') msg = '음성 인식 서버에 연결하지 못했어요. 인터넷 연결을 확인하거나 아래에 직접 입력해 주세요.';
      else if (err === 'aborted') msg = '';
      if (msg) showHint(msg);
    };
    rec.onend = function () {
      S.listening = false; updateMicUI();
      var t = (finalBuf || '').trim();
      if (t) { showHint(''); runLookup(t); }
    };
    try { rec.start(); showHint('듣고 있어요… 한국어로 말씀하세요'); }
    catch (e) { toast('음성 인식을 시작하지 못했어요. 직접 입력해 주세요.'); }
  }

  // ───────────────────────── 따라 말하기 (발음 연습) ─────────────────────────
  var PR = null;      // 따라 말하기 상태
  var prec = null;    // 따라 말하기용 인식기

  function normLoose(s) {
    s = String(s || '').toLowerCase();
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
    return s.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  }

  function compareSpeech(target, heard, lang) {
    var tNorm = normLoose(target), hNorm = normLoose(heard);
    var res = { score: 0, words: [], heard: heard };
    if (!hNorm) return res;
    var i;
    if (lang === 'zh' || lang === 'ja') {
      var ts = tNorm.replace(/\s+/g, ''), hs = hNorm.replace(/\s+/g, '');
      var tb = bigrams(ts), hb = bigrams(hs);
      var map = Object.create(null);
      tb.forEach(function (g) { map[g] = (map[g] || 0) + 1; });
      var hit = 0, covered = Object.create(null);
      hb.forEach(function (g) { if (map[g] > 0) { hit++; map[g]--; covered[g] = true; } });
      var ratio = tb.length ? hit / tb.length : 0;
      res.words = ts.split('').map(function (ch, idx) {
        var a = ts.slice(idx, idx + 2), b = ts.slice(idx - 1, idx + 1);
        var ok = (idx < ts.length - 1 && covered[a]) || (idx > 0 && covered[b]);
        return { w: ch, ok: !!ok };
      });
      res.score = Math.round(ratio * 100);
    } else {
      var tTok = tNorm.split(' ').filter(Boolean), hTok = hNorm.split(' ').filter(Boolean);
      var matched = tTok.map(function (tw) {
        var ok = hTok.some(function (hw) { return hw === tw || dice(hw, tw) >= 0.8; });
        return { w: tw, ok: ok };
      });
      var n = matched.filter(function (x) { return x.ok; }).length;
      res.words = matched;
      res.score = Math.round((tTok.length ? n / tTok.length : 0) * 100);
    }
    return res;
  }

  function feedbackMsg(score) {
    if (score >= 85) return '훌륭해요! 원어민 같은 발음이에요 🎉';
    if (score >= 60) return '좋아요! 핵심 단어는 다 맞았어요 👏';
    if (score >= 30) return '시도가 좋아요! 빨간 단어를 다시 들어 보고 따라 해 보세요 💪';
    return '괜찮아요, 한 번 더 듣고 천천히 따라 말해 봐요 🎧';
  }

  function openPractice(target, mode) {
    if (prec) { try { prec.abort(); } catch (e) {} prec = null; }
    PR = { mode: mode || 'single', target: target, status: 'idle', score: null, words: null, heard: '', partial: '', msg: '', err: '' };
    renderSheet('practice');
  }

  function practiceHTML() {
    if (!PR) return '';
    var t = PR.target, L = LB[t.lang] || LB.ja;
    var st = PR.status;
    var stage = '';
    if (st === 'idle') {
      if (!SR) {
        stage = '<p class="note info">이 브라우저는 따라 말하기 음성 인식을 지원하지 않아요.<br>🔊 듣기를 3번 따라 하고 아래 버튼으로 완료해 주세요.</p>' +
          (PR.err ? '<p class="note warn">' + esc(PR.err) + '</p>' : '') +
          '<button type="button" class="btn primary pr-manual" data-pra="done">✅ 직접 따라 말하고 연습 완료</button>';
      } else {
        stage = '<button type="button" class="pr-mic" data-pra="mic"><span class="pr-ico">🎙️</span><span>따라 말하기</span></button>' +
          '<p class="pr-tip">① 🔊 듣기로 먼저 들어 보고 → 버튼을 누른 뒤 목표 문장을 따라 말하세요.</p>' +
          (PR.err ? '<p class="note warn">' + esc(PR.err) + '</p>' : '') +
          '<button type="button" class="btn pr-manual" data-pra="done">✅ 소리 내어 따라 했어요 (직접 완료)</button>';
      }
    } else if (st === 'listening') {
      stage = '<button type="button" class="pr-mic listening" data-pra="mic"><span class="pr-ico">⏹️</span><span>듣는 중…</span></button>' +
        '<p class="pr-tip">목표 문장을 또렷하게 따라 말해 보세요. (탭하면 멈춤)</p>' +
        (PR.partial ? '<p class="pr-heard">듣는 중: <b>' + esc(PR.partial) + '</b></p>' : '');
    } else if (st === 'result') {
      var cls = PR.score == null ? 'hi' : (PR.score >= 70 ? 'hi' : PR.score >= 40 ? 'mid' : 'low');
      var scoreHTML = PR.score == null ? '<div class="pr-score hi">✓</div>' : '<div class="pr-score ' + cls + '">' + PR.score + '<small>점</small></div>';
      var wordsHTML = (PR.words && PR.words.length) ? '<div class="pr-words">' + PR.words.map(function (w) {
        return '<span class="pr-word' + (w.ok ? '' : ' miss') + '">' + esc(w.w) + '</span>';
      }).join('') + '</div>' : '';
      var heardHTML = PR.heard ? '<p class="pr-heard">들린 말: <b>' + esc(PR.heard) + '</b></p>' : '';
      stage = '<div class="pr-result">' + scoreHTML + '<p class="pr-msg">' + esc(PR.msg) + '</p>' + wordsHTML + heardHTML +
        (SR ? '<button type="button" class="mini-btn prac" data-pra="mic">🎙️ 다시 따라 말하기</button>' : '') + '</div>';
    }

    var dots = '';
    if (PR.mode === 'routine') {
      var r = getRoutine();
      dots = '<div class="pr-dots">' + r.ids.map(function (id) {
        return '<span class="pr-dot' + (r.done.indexOf(id) !== -1 ? ' done' : (id === t.sid ? ' cur' : '')) + '"></span>';
      }).join('') + '</div>';
    }

    var nextBtn = '';
    if (PR.mode === 'routine') nextBtn = '<button type="button" class="pr-next" data-pra="next">다음 문장 ➡️</button>';
    else if (PR.mode === 'role') nextBtn = '<button type="button" class="pr-next" data-pra="next">다음 턴으로 ➡️</button>';

    return '<div class="pr-card">' +
      '<span class="pr-badge">🎙️ 따라 말하기 · ' + chip(t.lang) + ' ' + esc(L.name) + '</span>' +
      '<p class="pr-phrase" lang="' + L.bcp + '">' + esc(t.text) + '</p>' +
      (t.pron ? '<span class="pr-pron">🗣 ' + esc(t.pron) + '</span>' : '') +
      '<p class="pr-ko">' + esc(t.ko) + (t.meaning ? ' · ' + esc(t.meaning) : '') + '</p>' +
      '<div class="pr-stage">' + stage + '</div>' + dots +
      '<div class="pr-btns">' +
        '<button type="button" class="mini-btn" data-pra="listen">🔊 듣기</button>' +
        '<button type="button" class="mini-btn" data-pra="slow">🐢 천천히</button>' +
        '<button type="button" class="mini-btn" data-pra="close">닫기</button>' +
      '</div>' + nextBtn +
    '</div>';
  }

  function renderPracticeSheet() {
    if (S.sheet !== 'practice') return;
    $('#sheetBody').innerHTML = practiceHTML();
  }

  function startPracticeRec() {
    if (!PR) return;
    if (!SR) { PR.status = 'idle'; PR.err = '이 브라우저는 음성 인식을 지원하지 않아요. 직접 따라 말하고 완료를 눌러 주세요.'; renderPracticeSheet(); return; }
    if (PR.status === 'listening' && prec) { try { prec.stop(); } catch (e) {} return; }
    var L = LB[PR.target.lang] || LB.ja;
    var finalT = '';
    try {
      prec = new SR();
      prec.lang = L.bcp;
      prec.interimResults = true;
      prec.continuous = false;
      prec.maxAlternatives = 1;
    } catch (e) { toast('음성 인식을 시작하지 못했어요'); return; }

    prec.onstart = function () { if (PR) { PR.status = 'listening'; PR.err = ''; PR.partial = ''; renderPracticeSheet(); } };
    prec.onresult = function (ev) {
      var interim = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var r = ev.results[i];
        var txt = r[0] ? r[0].transcript : '';
        if (r.isFinal) finalT += txt; else interim += txt;
      }
      if (PR) { PR.partial = (finalT + interim).trim(); renderPracticeSheet(); }
    };
    prec.onerror = function (ev) {
      if (!PR) return;
      var err = ev && ev.error;
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        PR.status = 'idle'; PR.err = '마이크 권한이 필요해요. 주소창 옆 자물쇠(사이트 설정)에서 마이크를 허용한 뒤 다시 눌러 주세요.';
      } else if (err === 'no-speech') {
        PR.status = 'idle'; PR.err = '잘 들리지 않았어요. 버튼을 누르고 또렷하게 따라 말해 보세요.';
      } else if (err === 'network' || err === 'language-not-supported') {
        PR.status = 'idle'; PR.err = L.name + ' 음성 인식을 이 브라우저·기기에서 쓸 수 없어요. 직접 따라 말하고 완료를 눌러 주세요.';
      } else if (err === 'aborted') {
        PR.status = 'idle';
      } else {
        PR.status = 'idle'; PR.err = '음성 인식에 문제가 생겼어요. 다시 시도하거나 직접 완료를 눌러 주세요.';
      }
      renderPracticeSheet();
    };
    prec.onend = function () {
      if (!PR) return;
      var t = finalT.trim();
      if (PR.status === 'listening') {
        if (t) finishPracticeAttempt(t);
        else { PR.status = 'idle'; PR.err = PR.err || '잘 들리지 않았어요. 다시 눌러 또렷하게 따라 말해 보세요.'; renderPracticeSheet(); }
      }
    };
    PR.status = 'listening'; PR.err = ''; PR.partial = '';
    try { prec.start(); renderPracticeSheet(); }
    catch (e) { PR.status = 'idle'; PR.err = '음성 인식을 시작하지 못했어요. 다시 시도해 주세요.'; renderPracticeSheet(); }
  }

  function finishPracticeAttempt(heard) {
    if (!PR) return;
    var res = compareSpeech(PR.target.text, heard, PR.target.lang);
    PR.status = 'result';
    PR.score = res.score;
    PR.words = res.words;
    PR.heard = heard;
    PR.partial = '';
    PR.msg = feedbackMsg(res.score);
    recordPractice(PR.target);
    renderPracticeSheet();
  }

  function manualComplete() {
    if (!PR) return;
    PR.status = 'result';
    PR.score = null;
    PR.words = null;
    PR.heard = '';
    PR.partial = '';
    PR.msg = '연습 완료! 잘했어요 👏';
    recordPractice(PR.target);
    renderPracticeSheet();
  }

  function practiceNext() {
    if (!PR) return;
    if (PR.mode === 'routine') {
      var r = getRoutine();
      var nextId = null;
      for (var i = 0; i < r.ids.length; i++) {
        if (r.done.indexOf(r.ids[i]) === -1) { nextId = r.ids[i]; break; }
      }
      if (!nextId) { closeSheet(); renderRoutine(); toast('오늘의 5문장 루틴 완료! 🎉'); return; }
      openRoutineTarget(nextId);
    } else if (PR.mode === 'role' && S.rp) {
      var c = CAT_BY[S.rp.cat];
      if (S.rp.idx + 1 < c.items.length) {
        var catId = S.rp.cat, ni = S.rp.idx + 1;
        closeSheet();
        setTab('practice');
        openRp(catId, ni);
        toast('다음 턴 ' + (ni + 1) + ' / ' + c.items.length);
      } else {
        closeSheet();
        toast('이 상황 롤플레이를 모두 마쳤어요 🎉');
      }
    }
  }

  function handlePracticeClick(ev) {
    var b = ev.target.closest('[data-pra]');
    if (!b || !PR) return;
    var a = b.getAttribute('data-pra');
    if (a === 'mic') startPracticeRec();
    else if (a === 'done') manualComplete();
    else if (a === 'next') practiceNext();
    else if (a === 'listen') speak(PR.target.text, PR.target.lang, 1, b);
    else if (a === 'slow') speak(PR.target.text, PR.target.lang, 0.7, b);
    else if (a === 'close') closeSheet();
  }

  function practiceFromResult() {
    var r = S.result;
    if (!r || !r.text) return;
    openPractice({
      text: r.text, pron: r.pron || '', lang: r.lang, ko: r.ko || r.input,
      meaning: r.meaning || '', keys: r.keys || [], sid: (r.source === 'db' ? r.sid : null)
    }, 'single');
  }

  // ───────────────────────── 오늘의 5문장 루틴 ─────────────────────────
  function todayStr() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function getRoutine() {
    var date = todayStr();
    var r = store.get(K.routine, null);
    if (!r || r.date !== date || !Array.isArray(r.ids) || r.ids.length !== 5) {
      var s = hashStr('talk-routine-' + date);
      var idxs = CATS.map(function (_, i) { return i; });
      for (var i = idxs.length - 1; i > 0; i--) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        var j = s % (i + 1);
        var tmp = idxs[i]; idxs[i] = idxs[j]; idxs[j] = tmp;
      }
      var ids = [];
      idxs.slice(0, 5).forEach(function (ci) {
        var c = CATS[ci];
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        ids.push(c.items[s % c.items.length].id);
      });
      r = { date: date, ids: ids, done: [] };
      store.set(K.routine, r);
    }
    if (!Array.isArray(r.done)) r.done = [];
    return r;
  }
  function renderRoutine() {
    var host = $('#routineCard');
    if (!host) return;
    var r = getRoutine();
    var L = LB[S.lang];
    var doneN = r.ids.filter(function (id) { return r.done.indexOf(id) !== -1; }).length;
    var firstUndone = -1;
    for (var i = 0; i < r.ids.length; i++) { if (r.done.indexOf(r.ids[i]) === -1) { firstUndone = i; break; } }
    var dots = r.ids.map(function (id, idx) {
      var done = r.done.indexOf(id) !== -1;
      var cur = !done && idx === firstUndone;
      return '<span class="rt-dot' + (done ? ' done' : (cur ? ' cur' : '')) + '">' + (done ? '✓' : (idx + 1)) + '</span>';
    }).join('');
    var list = r.ids.map(function (id, idx) {
      var it = ITEM_BY[id]; if (!it) return '';
      var done = r.done.indexOf(id) !== -1;
      var c = CAT_BY[it._cat];
      return '<li><span class="rt-no">' + (idx + 1) + '</span><span class="rt-ko">' + c.emoji + ' ' + esc(it.ko) + '</span>' +
        (done ? '<span class="rt-ok">완료 ✓</span>' : '') + '</li>';
    }).join('');
    host.innerHTML =
      '<div class="rt-top"><h2 class="rt-title">🏃 오늘의 5문장 루틴</h2><span class="rt-date">' + esc(r.date) + '</span></div>' +
      '<div class="rt-dots">' + dots + '<span class="rt-date" style="margin-left:auto">' + doneN + ' / 5</span></div>' +
      '<ol class="rt-list">' + list + '</ol>' +
      '<button type="button" class="rt-go' + (doneN === 5 ? ' all' : '') + '" id="rtGo">' +
        (doneN === 5 ? '오늘 루틴 완료! 🎉 다시 연습하기' : (doneN > 0 ? '이어서 연습하기 ▶ (' + (firstUndone + 1) + '/5)' : '오늘의 5문장 시작하기 ▶')) +
      '</button>';
  }
  function openRoutineTarget(id) {
    var it = ITEM_BY[id];
    if (!it) return;
    var tr = it.tr[S.lang] || ['', ''];
    openPractice({
      text: tr[0], pron: tr[1] || '', lang: S.lang, ko: it.ko, meaning: it.intent,
      keys: null, sid: it.id
    }, 'routine');
  }
  function startRoutine() {
    var r = getRoutine();
    var id = null;
    for (var i = 0; i < r.ids.length; i++) { if (r.done.indexOf(r.ids[i]) === -1) { id = r.ids[i]; break; } }
    if (!id) { r.done = []; store.set(K.routine, r); renderRoutine(); id = r.ids[0]; }
    setTab('practice');
    openRoutineTarget(id);
  }
  function addRoutineDone(sid) {
    if (!sid) return;
    var r = getRoutine();
    if (r.ids.indexOf(sid) === -1) return;
    if (r.done.indexOf(sid) === -1) { r.done.push(sid); store.set(K.routine, r); }
    renderRoutine();
  }

  // ───────────────────────── 상황 롤플레이 ─────────────────────────
  function openRp(catId, idx) {
    var c = CAT_BY[catId];
    if (!c) return;
    S.rp = { cat: catId, idx: Math.max(0, Math.min(idx || 0, c.items.length - 1)) };
    renderRp();
    try {
      var panel = $('#rpPanel');
      var y = Math.max(0, panel.getBoundingClientRect().top + window.pageYOffset - 132);
      window.scrollTo({ top: y, behavior: 'smooth' });
    } catch (e) {}
  }
  function closeRp() {
    S.rp = null;
    $('#rpPanel').hidden = true;
    $('#rpCats').hidden = false;
  }
  function roleTarget(item, lang) {
    var tr = item.tr[lang] || ['', ''];
    return { text: tr[0], pron: tr[1] || '', lang: lang, ko: item.ko, meaning: item.intent, keys: null, sid: item.id };
  }
  function renderRp() {
    if (!S.rp) return;
    var rp = S.rp, c = CAT_BY[rp.cat], role = ROLES[rp.cat] || ROLES.basics, L = LB[S.lang];
    var idx = rp.idx, n = c.items.length, it = c.items[idx];
    var tr = it.tr[S.lang] || ['', ''];
    var op = (role && role[S.lang]) || ['', ''];
    var keys = (it.keys || []).map(function (k) {
      var p = String(k[L.idx] || '').split('|');
      return '<span class="rp-key"><b lang="' + L.bcp + '">' + esc(p[0]) + '</b>' + (p[1] ? ' ' + esc(p[1]) : '') + ' · ' + esc(k[0]) + '</span>';
    }).join('');
    $('#rpCats').hidden = true;
    var panel = $('#rpPanel');
    panel.hidden = false;
    panel.innerHTML =
      '<div class="rp-head"><button type="button" class="link-btn" data-rpback="1">← 상황 목록</button><span class="rp-count">턴 ' + (idx + 1) + ' / ' + n + '</span></div>' +
      '<div class="rp-scene"><span class="rp-emoji" aria-hidden="true">' + c.emoji + '</span><div><b>' + esc(role.who) + '</b><span>' + esc(c.name) + ' · 상대가 먼저 말을 걸어요</span></div></div>' +
      '<div class="rp-turn rp-other">' +
        '<div class="rp-who">🗣 상대 · ' + esc(role.who) + '</div>' +
        '<div class="rp-say" lang="' + L.bcp + '">' + esc(op[0]) + '</div>' +
        (op[1] ? '<div class="rp-pron">🗣 ' + esc(op[1]) + '</div>' : '') +
        '<div class="rp-ko">“' + esc(role.ko) + '”</div>' +
        '<div class="rp-actions"><button type="button" class="mini-btn" data-rpsay="other">🔊 상대 말 듣기</button></div>' +
      '</div>' +
      '<div class="rp-turn rp-me">' +
        '<div class="rp-who">🙋 내 차례 · 이렇게 말해 보세요</div>' +
        '<div class="rp-hint">힌트: <b>' + esc(it.ko) + '</b> — ' + esc(it.intent) + '</div>' +
        '<div class="rp-say" lang="' + L.bcp + '">' + esc(tr[0]) + '</div>' +
        (tr[1] ? '<div class="rp-pron">🗣 ' + esc(tr[1]) + '</div>' : '') +
        (keys ? '<div class="rp-keys">' + keys + '</div>' : '') +
        '<div class="rp-actions">' +
          '<button type="button" class="mini-btn" data-rpsay="me">🔊 듣기</button>' +
          '<button type="button" class="mini-btn" data-rpslow="me">🐢 천천히</button>' +
          '<button type="button" class="mini-btn prac" data-rpprac="me">🎙️ 따라 말하기</button>' +
          '<button type="button" class="mini-btn" data-rpshow="me">📱 크게</button>' +
        '</div>' +
      '</div>' +
      '<div class="rp-nav">' +
        '<button type="button" class="btn" id="rpPrev"' + (idx === 0 ? ' disabled' : '') + '>← 이전</button>' +
        '<button type="button" class="btn primary" id="rpNext">' + (idx === n - 1 ? '처음부터 다시' : '다음 턴 →') + '</button>' +
      '</div>';
  }

  // ───────────────────────── 통계 ─────────────────────────
  function getStats() {
    var d = todayStr();
    var s = store.get(K.stats, null);
    if (!s || s.date !== d) s = { date: d, practice: 0, ids: [] };
    if (!Array.isArray(s.ids)) s.ids = [];
    return s;
  }
  function recordPractice(target) {
    var s = getStats();
    s.practice++;
    var key = target.sid || target.text;
    if (s.ids.indexOf(key) === -1) s.ids.push(key);
    store.set(K.stats, s);
    if (PR && PR.mode === 'routine') addRoutineDone(target.sid);
    if (S.tab === 'saved') renderSaved();
  }

  // ───────────────────────── 즐겨찾기 · 최근 ─────────────────────────
  function toggleFav() {
    var r = S.result;
    if (!r || !r.text) return;
    var idx = -1;
    if (r.source === 'db' && r.sid) idx = favs.findIndex(function (f) { return f.kind === 'db' && f.sid === r.sid; });
    else if (r.source === 'gemini' || r.source === 'mymemory') idx = favs.findIndex(function (f) { return f.kind === 'free' && f.lang === r.lang && f.key === r.ko; });
    if (idx >= 0) {
      favs.splice(idx, 1);
      toast('즐겨찾기에서 삭제했어요');
    } else {
      if (r.source === 'db') {
        favs.unshift({ kind: 'db', sid: r.sid, lang: r.lang, input: r.input, at: Date.now() });
      } else {
        favs.unshift({
          kind: 'free', key: r.ko, lang: r.lang, input: r.input, src: r.source, text: r.text, pron: r.pron || '',
          meaning: r.meaning || '', nuance: r.nuance || '', keys: r.keys || [], alt: r.alt || null, at: Date.now()
        });
      }
      toast('⭐ 즐겨찾기에 저장했어요');
    }
    store.set(K.favs, favs);
    renderResult();
    if (S.sheet === 'fav') renderSheet('fav');
    if (S.tab === 'saved') renderSaved();
  }
  function pushRecent(entry) {
    var e = Object.assign({ at: Date.now() }, entry);
    recent = recent.filter(function (x) { return !(x.input === e.input && x.lang === e.lang && (x.sid || '') === (e.sid || '')); });
    recent.unshift(e);
    if (recent.length > MAX_RECENT) recent = recent.slice(0, MAX_RECENT);
    store.set(K.recent, recent);
    if (S.sheet === 'recent') renderSheet('recent');
    if (S.tab === 'saved') renderSaved();
  }
  function restoreEntry(entry) {
    closeSheet();
    if (entry.kind === 'db') {
      var item = ITEM_BY[entry.sid];
      if (!item) return;
      if (LB[entry.lang]) { S.lang = entry.lang; store.set(K.lang, entry.lang); renderLangBar(); }
      S.cands = [];
      setTab('talk');
      selectSentence(item, entry.input || item.ko, false);
    } else {
      if (LB[entry.lang]) { S.lang = entry.lang; store.set(K.lang, entry.lang); renderLangBar(); }
      setTab('talk');
      S.input = entry.input;
      setInputValue(entry.input);
      S.notice = '';
      if (entry.text) {
        S.cands = matchDb(entry.input);
        S.seq++;
        S.sel = null;
        S.result = { source: entry.src || 'mymemory', input: entry.input, ko: entry.input, lang: entry.lang, text: entry.text, pron: entry.pron || '', meaning: entry.meaning || '', nuance: entry.nuance || '', keys: entry.keys || [], alt: entry.alt || null };
        S.status = 'ready';
        renderResult();
        scrollToResult();
      } else {
        runFree(entry.input);
      }
    }
  }

  // ───────────────────────── 시트 (즐겨찾기 · 최근 · 설정 · 따라 말하기) ─────────────────────────
  function openSheet(kind) { renderSheet(kind); }
  function closeSheet() {
    if (prec) { try { prec.abort(); } catch (e) {} prec = null; }
    if (PR && PR.status === 'listening') PR.status = 'idle';
    S.sheet = null;
    $('#sheetBackdrop').hidden = true;
    document.body.style.overflow = '';
  }
  function renderSheet(kind) {
    S.sheet = kind;
    var titles = { fav: '⭐ 즐겨찾기', recent: '🕘 최근 기록', settings: '⚙️ 설정', practice: '🎙️ 따라 말하기' };
    $('#sheetTitle').textContent = titles[kind] || '';
    var body = $('#sheetBody');
    if (kind === 'fav') body.innerHTML = favSheetHTML();
    else if (kind === 'recent') body.innerHTML = recentSheetHTML();
    else if (kind === 'settings') { body.innerHTML = settingsHTML(); bindSettings(); }
    else if (kind === 'practice') body.innerHTML = practiceHTML();
    $('#sheetBackdrop').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function favSheetHTML() {
    if (!favs.length) return '<div class="sheet-empty">아직 즐겨찾기가 없어요.<br>회화 결과에서 ☆ 즐겨찾기를 누르면 여기 저장되고,<br>인터넷 없이도 다시 볼 수 있어요.</div>';
    return '<ul class="list">' + favs.map(function (f, i) {
      var L = LB[f.lang] || LB.ja, text = '', pron = '', ko = f.input || '';
      if (f.kind === 'db') {
        var it = ITEM_BY[f.sid]; if (!it) return '';
        var tr = it.tr[f.lang] || ['', ''];
        text = tr[0]; pron = tr[1]; ko = it.ko;
      } else { text = f.text; pron = f.pron || ''; ko = f.input || f.ko || ''; }
      return '<li class="list-item"><div class="li-main">' +
        '<span class="li-ko">' + chip(f.lang) + ' ' + esc(L.name) + ' · ' + esc(ko) + '</span>' +
        '<span class="li-tr" lang="' + L.bcp + '">' + esc(text) + '</span>' +
        (pron ? '<span class="li-pron">🗣 ' + esc(pron) + '</span>' : '') +
        '</div><div class="li-btns">' +
        '<button type="button" class="mini-btn go" data-favview="' + i + '">보기</button>' +
        '<button type="button" class="mini-btn del" data-favdel="' + i + '">삭제</button>' +
        '</div></li>';
    }).join('') + '</ul>';
  }
  function recentSheetHTML() {
    if (!recent.length) return '<div class="sheet-empty">최근에 찾은 회화가 없어요.<br>한국어로 말하거나 입력해 보세요.</div>';
    return '<ul class="list">' + recent.map(function (r, i) {
      var L = LB[r.lang] || LB.ja, text = '', pron = '', ko = r.input || '';
      if (r.kind === 'db') {
        var it = ITEM_BY[r.sid]; if (!it) return '';
        var tr = it.tr[r.lang] || ['', ''];
        text = tr[0]; pron = tr[1]; ko = it.ko;
      } else {
        var c = getFreeCache(r.lang, r.input);
        text = c ? c.text : '(다시 찾으면 번역해 드려요)'; pron = c ? (c.pron || '') : '';
      }
      return '<li class="list-item"><div class="li-main">' +
        '<span class="li-ko">' + chip(r.lang) + ' ' + esc(L.name) + ' · ' + esc(ko) + '</span>' +
        '<span class="li-tr" lang="' + L.bcp + '">' + esc(text) + '</span>' +
        (pron ? '<span class="li-pron">🗣 ' + esc(pron) + '</span>' : '') +
        '</div><div class="li-btns">' +
        '<button type="button" class="mini-btn go" data-recview="' + i + '">보기</button>' +
        '</div></li>';
    }).join('') + '</ul>' +
      '<div class="row" style="margin-top:14px"><button type="button" class="btn danger" id="recClear">최근 기록 모두 지우기</button></div>';
  }

  function settingsHTML() {
    var hasKey = !!getGeminiKey();
    var cacheN = Object.keys(freeCache).length;
    var eng = getTtsEngine();
    var L = LB[S.lang] || LB.ja;
    var ttsNow = getLastTtsModel();
    return '' +
      '<div class="field">' +
        '<label>🔊 음성 듣기 엔진</label>' +
        '<div class="seg" role="group" aria-label="음성 엔진 선택">' +
          '<button type="button" class="seg-btn" data-tts-engine="gemini" aria-pressed="' + (eng === 'gemini' ? 'true' : 'false') + '"><b>✨ 고품질 AI 음성</b><small>Gemini TTS (기본)</small></button>' +
          '<button type="button" class="seg-btn" data-tts-engine="device" aria-pressed="' + (eng === 'device' ? 'true' : 'false') + '"><b>📱 기기 내장 음성</b><small>브라우저 TTS</small></button>' +
        '</div>' +
        '<div class="sub">AI 음성은 아래에 저장한 <b>Gemini 키</b>로 6개 언어 원어민 발음(일본어·중국어·영어·프랑스어·이탈리아어·스페인어)을 만들어요. 키가 없거나 인터넷이 안 되면 <b>이 기기에 해당 언어 음성팩이 있을 때만</b> 기기 음성으로 대신 읽어요.</div>' +
      '</div>' +
      '<div class="field">' +
        '<label for="setTtsVoice">🗣 원어민 음성 고르기 <span class="sub" style="font-weight:600">(Gemini TTS)</span></label>' +
        '<select id="setTtsVoice">' + TTS_VOICES.map(function (v) {
          return '<option value="' + v.id + '"' + (v.id === getTtsVoice() ? ' selected' : '') + '>' + esc(v.label) + '</option>';
        }).join('') + '</select>' +
        '<div class="sub">Google 공식 프리빌트 보이스 10가지예요 (기본 <b>Kore</b>).</div>' +
      '</div>' +
      '<div class="field">' +
        '<div class="tts-test-row">' +
          '<button type="button" class="btn primary" id="setTtsTest">🔊 테스트 듣기</button>' +
          '<span id="ttsTestMsg" class="tts-test-msg" role="status" aria-live="polite"></span>' +
        '</div>' +
        '<div class="sub" id="ttsTestHint">지금 고른 언어(' + esc(L.name) + ')로 「' + esc(TTS_TEST[L.code] || TTS_TEST.ja) + '」를 실제로 만들어 재생해 봐요.' + (ttsNow ? ' · 최근 성공 모델 <b>' + esc(ttsNow) + '</b>' : '') + '</div>' +
      '</div>' +
      '<div class="sep"></div>' +
      '<div class="field">' +
        '<label for="setKey">✨ Gemini API 키 &nbsp;<span class="state-pill ' + (hasKey ? 'on' : 'off') + '">' + (hasKey ? '등록됨' : '미등록') + '</span></label>' +
        '<input id="setKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + (hasKey ? '저장됨 · 바꾸려면 새 키를 입력하세요' : 'AIza… (선택 입력 · 비워 두면 사용 안 함)') + '">' +
        '<div class="sub">Google AI Studio에서 무료로 받은 키는 ① 자유 한국어 문장을 <b>자연스러운 현지 회화체 + 한글 발음 + 핵심 단어 + 다른 표현</b>으로 다듬고, ② <b>원어민 AI 음성(Gemini TTS)</b>을 만드는 데 함께 쓰여요. 키는 <b>이 브라우저(localStorage)에만</b> 저장되고 다른 곳으로 보내지 않아요(브라우저에서 Google로만 전송).</div>' +
        '<div class="row" style="margin-top:8px">' +
          '<button type="button" class="btn primary" id="setSave">저장</button>' +
          '<button type="button" class="btn danger" id="setDel">키 삭제</button>' +
          '<a class="btn" style="display:inline-flex;align-items:center;text-decoration:none" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">AI Studio 키 받기 ↗</a>' +
        '</div>' +
      '</div>' +
      '<div class="field">' +
        '<label for="setModel">Gemini 모델 이름 <span class="sub" style="font-weight:600">(회화 번역용)</span></label>' +
        '<input id="setModel" type="text" autocomplete="off" spellcheck="false" value="' + esc(getGeminiModel()) + '" placeholder="gemini-2.5-flash">' +
        '<div class="sub">기본값은 <b>gemini-2.5-flash</b>. 다른 무료 모델로 바꾸고 싶을 때만 바꾸세요. (음성은 TTS 모델을 자동으로 골라요)</div>' +
      '</div>' +
      '<div class="sep"></div>' +
      '<div class="kv"><span>내장 회화</span><b>' + CATS.length + '가지 상황 · ' + TOTAL + '문장</b></div>' +
      '<div class="kv"><span>자유 번역 캐시</span><b>' + cacheN + '건</b></div>' +
      '<div class="kv"><span>즐겨찾기</span><b>' + favs.length + '개</b></div>' +
      '<div class="kv"><span>음성 캐시(메모리)</span><b>' + ttsCache.size + '문장</b></div>' +
      '<div class="row" style="margin-top:10px">' +
        '<button type="button" class="btn" id="setClearCache">번역 캐시 비우기</button>' +
        '<button type="button" class="btn danger" id="setClearAll">즐겨찾기·최근 기록 지우기</button>' +
      '</div>' +
      '<p class="note" style="margin-top:14px">이 앱은 운영자 서버가 없어요. 내장 회화 ' + TOTAL + '문장은 오프라인에서도 동작하고, 자유 문장은 ① Gemini 키(등록 시) → ② 무료 MyMemory 번역 → ③ 실패 시 내장 유사 문장 안내 순서로 처리해요. 🔊 듣기는 ① Gemini TTS(저장한 키 · 원어민 AI 음성) → ② 실패·오프라인 시 해당 언어 음성팩이 있을 때만 기기 내장 TTS 순서예요.</p>';
  }
  function bindSettings() {
    var save = $('#setSave'), del = $('#setDel'), cc = $('#setClearCache'), ca = $('#setClearAll');
    // 음성 엔진 토글 (고품질 AI 음성 ↔ 기기 내장 음성)
    var segs = document.querySelectorAll('#sheetBody [data-tts-engine]');
    for (var si = 0; si < segs.length; si++) {
      segs[si].addEventListener('click', function () {
        store.set(K.ttsEngine, this.getAttribute('data-tts-engine') === 'device' ? 'device' : 'gemini');
        updateTtsEngineUI();
        updateEngineInfo();
        toast(getTtsEngine() === 'device' ? '기기 내장 음성으로 설정했어요' : '고품질 AI 음성(Gemini TTS)으로 설정했어요');
      });
    }
    var tv = $('#setTtsVoice');
    if (tv) tv.addEventListener('change', function () { store.set(K.ttsVoice, this.value); });
    var tt = $('#setTtsTest');
    if (tt) tt.addEventListener('click', runTtsTest);
    if (save) save.addEventListener('click', function () {
      var k = ($('#setKey').value || '').trim();
      var m = ($('#setModel').value || '').trim();
      if (m) store.set(K.model, m);
      if (k) {
        store.set(K.key, k);
        toast('Gemini 키를 이 브라우저에 저장했어요');
        if (!readStoredTtsModels()) { try { discoverTtsModels(k); } catch (e) {} }
      }
      else if (!getGeminiKey()) toast('키를 입력해 주세요');
      else toast('모델 설정을 저장했어요');
      updateEngineInfo();
      renderSheet('settings');
      if (S.status === 'ready') renderResult();
    });
    if (del) del.addEventListener('click', function () {
      store.del(K.key);
      toast('Gemini 키를 삭제했어요');
      updateEngineInfo();
      renderSheet('settings');
      if (S.status === 'ready') renderResult();
    });
    if (cc) cc.addEventListener('click', function () {
      freeCache = {}; store.set(K.cache, freeCache);
      toast('번역 캐시를 비웠어요');
      renderSheet('settings');
    });
    if (ca) ca.addEventListener('click', function () {
      favs = []; recent = [];
      store.set(K.favs, favs); store.set(K.recent, recent);
      toast('즐겨찾기와 최근 기록을 지웠어요');
      renderSheet('settings');
      if (S.status === 'ready') renderResult();
      if (S.tab === 'saved') renderSaved();
    });
  }

  // ───────────────────────── 저장 탭 ─────────────────────────
  function renderSaved() {
    var st = getStats(), r = getRoutine();
    var sc = $('#statsCard');
    if (sc) {
      sc.innerHTML = '<h2 class="stats-title">📊 오늘의 연습</h2><div class="stats-grid">' +
        '<div class="stat"><b>' + st.practice + '</b><span>따라 말하기</span></div>' +
        '<div class="stat"><b>' + st.ids.length + '</b><span>연습한 문장</span></div>' +
        '<div class="stat"><b>' + r.done.length + '/5</b><span>오늘 루틴</span></div>' +
        '</div>';
    }
    var fi = $('#favInfo'); if (fi) fi.textContent = favs.length + '개';
    var sf = $('#savedFav'); if (sf) sf.innerHTML = favSheetHTML();
    var sr = $('#savedRecent'); if (sr) sr.innerHTML = recentSheetHTML();
  }

  function handleListClick(ev, rerender) {
    var v = ev.target.closest('[data-favview]');
    if (v) { var f = favs[Number(v.getAttribute('data-favview'))]; if (f) restoreEntry(f); return true; }
    var d = ev.target.closest('[data-favdel]');
    if (d) {
      var i = Number(d.getAttribute('data-favdel'));
      favs.splice(i, 1); store.set(K.favs, favs);
      toast('즐겨찾기에서 삭제했어요');
      rerender();
      if (S.status === 'ready') renderResult();
      return true;
    }
    var rv = ev.target.closest('[data-recview]');
    if (rv) { var r = recent[Number(rv.getAttribute('data-recview'))]; if (r) restoreEntry(r); return true; }
    if (ev.target && ev.target.id === 'recClear') {
      recent = []; store.set(K.recent, recent); toast('최근 기록을 지웠어요'); rerender(); return true;
    }
    return false;
  }

  // ───────────────────────── 쇼카드 ─────────────────────────
  function showCard(obj) {
    if (!obj || !obj.text) return;
    S.card = { text: obj.text, pron: obj.pron || '', lang: obj.lang, ko: obj.ko || '' };
    var L = LB[obj.lang] || LB.ja;
    $('#scLang').innerHTML = chip(obj.lang) + ' ' + esc(L.name) + ' · ' + esc(L.native);
    var t = $('#scText');
    t.textContent = obj.text;
    t.lang = L.bcp;
    $('#scPron').textContent = obj.pron ? '🗣 ' + obj.pron : '';
    $('#scKo').textContent = (obj.ko && obj.ko !== obj.text) ? obj.ko : '';
    $('#showcard').hidden = false;
    document.body.style.overflow = 'hidden';
    fitShowcardText();
  }
  function fitShowcardText() {
    var el = $('#scText'), wrapEl = $('#scTextWrap');
    if (!wrapEl) return;
    var size = Math.min(Math.max(window.innerWidth * 0.14, 34), 110);
    el.style.fontSize = size + 'px';
    var guard = 0;
    while (guard++ < 60 && (el.scrollHeight > wrapEl.clientHeight - 4 || el.scrollWidth > wrapEl.clientWidth) && size > 16) {
      size -= 2;
      el.style.fontSize = size + 'px';
    }
  }
  function closeShowcard() {
    $('#showcard').hidden = true;
    if ($('#sheetBackdrop').hidden) document.body.style.overflow = '';
  }

  // ───────────────────────── 탭 ─────────────────────────
  function setTab(tab) {
    if (['talk', 'practice', 'saved'].indexOf(tab) === -1) tab = 'talk';
    S.tab = tab;
    document.body.setAttribute('data-tab', tab);
    var btns = document.querySelectorAll('.tab-btn');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-tab') === tab;
      btns[i].classList.toggle('active', on);
      if (on) btns[i].setAttribute('aria-current', 'page'); else btns[i].removeAttribute('aria-current');
    }
    $('#viewTalk').hidden = tab !== 'talk';
    $('#viewPractice').hidden = tab !== 'practice';
    $('#viewSaved').hidden = tab !== 'saved';
    if (tab === 'practice') {
      renderRoutine();
      if (S.rp) { $('#rpCats').hidden = true; $('#rpPanel').hidden = false; renderRp(); }
    }
    if (tab === 'saved') renderSaved();
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  // ───────────────────────── 토스트 · 상태 ─────────────────────────
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }
  function copyText() {
    var r = S.result; if (!r || !r.text) return;
    var txt = r.text + (r.pron ? '\n(' + r.pron + ')' : '');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast('📋 복사했어요'); }, function () { fallbackCopy(txt); });
    } else fallbackCopy(txt);
  }
  function fallbackCopy(txt) {
    try {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      toast('📋 복사했어요');
    } catch (e) { toast('복사하지 못했어요. 길게 눌러 직접 복사해 주세요'); }
  }
  function updateEngineInfo() {
    var el = $('#engineInfo');
    if (!el) return;
    var tr = getGeminiKey()
      ? '자유 문장: ✨ Gemini AI 맞춤 회화 (내 키 사용 중)'
      : '자유 문장: 무료 번역(MyMemory) · ⚙️ 설정에서 Gemini 키를 넣으면 AI 맞춤 회화';
    var tts;
    if (getTtsEngine() === 'device') tts = '🔊 기기 내장 음성';
    else if (getGeminiKey()) tts = '🔊 원어민 AI 음성(Gemini TTS)';
    else tts = '🔊 기기 음성 · Gemini 키를 넣으면 원어민 AI 음성';
    el.textContent = tr + ' · ' + tts;
  }
  function updateNetState() {
    var el = $('#netState'); if (!el) return;
    var off = navigator.onLine === false;
    el.textContent = off ? '지금 오프라인 — 내장 회화는 그대로 사용 가능' : '온라인';
    var dot = $('#netDot'); if (dot) dot.classList.toggle('off', off);
  }

  // ───────────────────────── 이벤트 ─────────────────────────
  function bindEvents() {
    // 하단 탭
    var tabs = document.querySelectorAll('.tab-btn');
    for (var ti = 0; ti < tabs.length; ti++) {
      tabs[ti].addEventListener('click', function () { setTab(this.getAttribute('data-tab')); });
    }

    // 언어 바
    $('#langBar').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-lang]'); if (!b) return;
      setLang(b.getAttribute('data-lang'));
    });

    // 통역: 말하기 FAB · 입력 · 예시
    $('#fabMic').addEventListener('click', startListening);
    $('#inputForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      runLookup($('#inputText').value);
    });
    $('#examples').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-ex]'); if (!b) return;
      runLookup(b.getAttribute('data-ex'));
    });

    // 결과 카드
    $('#resultWrap').addEventListener('click', function (ev) {
      var cand = ev.target.closest('[data-cand]');
      if (cand) {
        var it = ITEM_BY[cand.getAttribute('data-cand')];
        if (it) { S.notice = ''; selectSentence(it, S.input, true); }
        return;
      }
      var nx = ev.target.closest('[data-next]');
      if (nx) {
        var n2 = ITEM_BY[nx.getAttribute('data-next')];
        if (n2) { S.notice = ''; selectSentence(n2, n2.ko, true); }
        return;
      }
      var btn = ev.target.closest('[data-act]'); if (!btn) return;
      var act = btn.getAttribute('data-act');
      var r = S.result;
      if (act === 'speak' && r) speak(r.text, r.lang, 1.0, btn);
      else if (act === 'slow' && r) speak(r.text, r.lang, 0.7, btn);
      else if (act === 'show') showCard(r);
      else if (act === 'practice') practiceFromResult();
      else if (act === 'fav') toggleFav();
      else if (act === 'copy') copyText();
      else if (act === 'ai') refineWithGemini();
      else if (act === 'settings') openSheet('settings');
      else if (act === 'routine') startRoutine();
    });

    // 상황별 회화 탐색
    $('#catGrid').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-cat]'); if (!b) return;
      renderCatPanel(b.getAttribute('data-cat'));
    });
    $('#catBack').addEventListener('click', closeCatPanel);
    $('#catItems').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-item]'); if (!b) return;
      var it = ITEM_BY[b.getAttribute('data-item')]; if (!it) return;
      S.input = it.ko; S.notice = ''; setInputValue(it.ko);
      S.cands = [];
      selectSentence(it, it.ko, true);
    });

    // 상황 롤플레이
    $('#rpCats').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-rpcat]'); if (!b) return;
      openRp(b.getAttribute('data-rpcat'), 0);
    });
    $('#rpPanel').addEventListener('click', function (ev) {
      if (!S.rp) return;
      var c = CAT_BY[S.rp.cat], role = ROLES[S.rp.cat] || ROLES.basics, L = LB[S.lang];
      var it = c.items[S.rp.idx];
      if (ev.target.closest('[data-rpback]')) { closeRp(); return; }
      if (ev.target.closest('#rpPrev')) { if (S.rp.idx > 0) { S.rp.idx--; renderRp(); } return; }
      if (ev.target.closest('#rpNext')) {
        if (S.rp.idx < c.items.length - 1) { S.rp.idx++; } else { S.rp.idx = 0; toast('처음 턴부터 다시 시작해요'); }
        renderRp(); return;
      }
      if (ev.target.closest('[data-rpsay]')) {
        var sayEl = ev.target.closest('[data-rpsay]');
        var which = sayEl.getAttribute('data-rpsay');
        if (which === 'other') { var op = role[S.lang]; speak(op[0], S.lang, 1.0, sayEl); }
        else { var tr = it.tr[S.lang]; speak(tr[0], S.lang, 1.0, sayEl); }
        return;
      }
      if (ev.target.closest('[data-rpslow]')) { var tr2 = it.tr[S.lang]; speak(tr2[0], S.lang, 0.7, ev.target.closest('[data-rpslow]')); return; }
      if (ev.target.closest('[data-rpshow]')) { var tr3 = it.tr[S.lang]; showCard({ text: tr3[0], pron: tr3[1], ko: it.ko, lang: S.lang }); return; }
      if (ev.target.closest('[data-rpprac]')) { openPractice(roleTarget(it, S.lang), 'role'); return; }
    });

    // 오늘의 5문장 루틴 시작
    $('#routineCard').addEventListener('click', function (ev) {
      if (ev.target && ev.target.id === 'rtGo') startRoutine();
    });

    // 쇼카드
    $('#scClose').addEventListener('click', closeShowcard);
    $('#scSpeak').addEventListener('click', function () { if (S.card) speak(S.card.text, S.card.lang, 1.0, this); });
    $('#scTextWrap').addEventListener('click', function () { if (S.card) speak(S.card.text, S.card.lang, 1.0, $('#scSpeak')); });
    window.addEventListener('resize', function () { if (!$('#showcard').hidden) fitShowcardText(); });

    // 시트
    $('#btnSettings').addEventListener('click', function () { openSheet('settings'); });
    var b2 = $('#btnSettings2'); if (b2) b2.addEventListener('click', function () { openSheet('settings'); });
    $('#sheetClose').addEventListener('click', closeSheet);
    $('#sheetBackdrop').addEventListener('click', function (ev) { if (ev.target === $('#sheetBackdrop')) closeSheet(); });
    $('#sheetBody').addEventListener('click', function (ev) {
      if (S.sheet === 'practice') { handlePracticeClick(ev); return; }
      if (S.sheet === 'fav' || S.sheet === 'recent') {
        handleListClick(ev, function () { renderSheet(S.sheet); });
      }
    });

    // 저장 탭
    $('#viewSaved').addEventListener('click', function (ev) {
      handleListClick(ev, renderSaved);
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        if (!$('#showcard').hidden) closeShowcard();
        else if (!$('#sheetBackdrop').hidden) closeSheet();
      }
    });
    window.addEventListener('online', updateNetState);
    window.addEventListener('offline', updateNetState);
    window.addEventListener('scroll', function () {
      document.body.classList.toggle('scrolled', (window.pageYOffset || 0) > 120);
    }, { passive: true });
  }

  // ───────────────────────── 시작 ─────────────────────────
  function init() {
    setupVoices();
    // Gemini 키가 있고 TTS 모델 목록 캐시가 없으면 백그라운드로 한 번 탐색해 둔다 (실패해도 우선순위 목록으로 동작)
    if (getGeminiKey() && !readStoredTtsModels()) {
      try { discoverTtsModels(getGeminiKey()); } catch (e) {}
    }
    renderLangBar();
    renderExamples();
    renderCatGrid();
    updateDbInfo();
    updateEngineInfo();
    updateNetState();
    setupMic();
    updateMicUI();
    renderRoutine();
    renderSaved();
    bindEvents();
    setTab('talk');
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () {});
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
