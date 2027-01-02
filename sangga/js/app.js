/* 상가온 (SANGGA ON) · 앱 로직 (Vanilla JS + Leaflet 1.9.4 + 공용 API)
 * 데이터 출처:
 *   1) 공용 API(Cloudflare Worker + D1)  — 대표 실매물(ilwon-real-01) + 사용자 등록 매물
 *   2) js/data.js SEED_LISTINGS          — 시연용 '예시 매물' 12건 (뱃지: 예시)
 * 본인인증: js/auth-provider.js (API /auth/verify-demo → authToken 30분)
 */
(function () {
  'use strict';

  var D = window.SANGGA_DATA;
  var A = window.SanggaAuth;
  var API = window.SanggaAPI;
  var PYEONG = D.PYEONG;

  /* ===================== helpers ===================== */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function toNum(v) { var n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : 0; }
  function comma(n) { return Math.round(num(n)).toLocaleString('ko-KR'); }
  function fmtNum1(n) {
    var r = Math.round(num(n) * 10) / 10;
    return Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : r.toFixed(1);
  }
  function escSel(s) { return (window.CSS && CSS.escape) ? CSS.escape(s) : String(s).replace(/"/g, '\\"'); }
  function isMobile() { return window.matchMedia('(max-width: 899px)').matches; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
  }
  function fmtDateTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function dataUrlBytes(dataUrl) {
    var i = dataUrl.indexOf(',');
    var b64 = i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
    var pad = 0;
    if (b64.charAt(b64.length - 1) === '=') pad++;
    if (b64.charAt(b64.length - 2) === '=') pad++;
    return Math.floor(b64.length * 3 / 4) - pad;
  }

  /* ===================== 전국 위치 검색 (roadview-proxy Worker · 0원 프록시) =====================
   * 카카오 REST 키는 Worker(roadview-proxy.shootjh.workers.dev) 비밀값에만 있고,
   * 브라우저는 키 없이 /geocode?q= 로 주소·역·장소를 조회한다. (실패·한도 초과 시 빈 배열로 조용히 폴백) */
  var GEO_BASE = 'https://roadview-proxy.shootjh.workers.dev/geocode?q=';
  var ROADVIEW_BASE = 'https://sajangtip.com/roadview/';
  var geoCache = {};
  function geoLookup(q) {
    q = String(q == null ? '' : q).trim().replace(/\s+/g, ' ');
    if (q.length < 2) return Promise.resolve([]);
    if (geoCache[q]) return geoCache[q];
    var p = fetch(GEO_BASE + encodeURIComponent(q), { headers: { 'Accept': 'application/json' }, mode: 'cors' })
      .then(function (r) { if (!r.ok) throw new Error('http_' + r.status); return r.json(); })
      .then(function (d) {
        var out = [];
        ((d && d.results) || []).forEach(function (r) {
          var lat = parseFloat(r.lat), lng = parseFloat(r.lng);
          if (!isFinite(lat) || !isFinite(lng)) return;
          out.push({
            name: String(r.name || r.address || '').trim(),
            address: String(r.address || r.roadAddress || '').trim(),
            roadAddress: String(r.roadAddress || '').trim(),
            lat: lat, lng: lng,
            kind: r.kind === 'address' ? 'address' : 'place'
          });
        });
        return out;
      })
      .catch(function () { geoCache[q] = null; return []; });
    geoCache[q] = p;
    return p;
  }
  function haversineM(a, b) {
    var R = 6371000, rad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    var la1 = a.lat * rad, la2 = b.lat * rad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  /* ===================== listing field helpers ===================== */
  function pyeongOf(areaM2) { return Math.round((num(areaM2) / PYEONG) * 10) / 10; }
  function areaText(l, unit) {
    return unit === '평' ? fmtNum1(pyeongOf(l.areaM2)) + '평' : fmtNum1(l.areaM2) + '㎡';
  }
  function areaBoth(l) { return fmtNum1(l.areaM2) + '㎡ (' + fmtNum1(pyeongOf(l.areaM2)) + '평)'; }
  function isSale(l) { return l.dealType === '매매'; }
  function dealBucket(l) {
    return (l.dealType === '임차(양도)' || l.dealType === '임대(양도)') ? '임차(양도)' : l.dealType;
  }
  function saleShort(n) {
    n = num(n);
    if (n <= 0) return '문의';
    if (n >= 10000) {
      var eok = Math.round((n / 10000) * 10) / 10;
      return (Math.abs(eok - Math.round(eok)) < 1e-9 ? String(Math.round(eok)) : eok.toFixed(1)) + '억';
    }
    return comma(n) + '만';
  }
  function saleLong(n) {
    n = num(n);
    if (n <= 0) return '문의';
    var eok = Math.floor(n / 10000), man = n % 10000;
    if (eok && man) return comma(eok) + '억 ' + comma(man);
    if (eok) return comma(eok) + '억';
    return comma(man) + '만';
  }
  // 매매가 한국어 단위 표기: 85000 → '8억 5,000만 원', 10000 → '1억 원'
  function saleWonText(n) {
    n = num(n);
    if (n <= 0) return '';
    var s = saleLong(n);
    return s + (/억$/.test(s) ? ' 원' : '만 원');
  }
  function floorText(l) { return num(l.floor) < 0 ? '지하 ' + Math.abs(num(l.floor)) + '층' : num(l.floor) + '층'; }
  function floorTextFull(l) { return floorText(l) + ' / ' + num(l.totalFloors) + '층'; }
  function parkingOf(l) {
    if (typeof l.parking === 'string' && l.parking) return l.parking;
    var p = num(l.parking);
    if (p <= 0) return '불가';
    return p >= 3 ? '3대 이상' : p + '대';
  }
  function moveInText(l) {
    var v = String(l.moveIn || '');
    if (/즉시/.test(v)) return v;
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.replace(/-/g, '.') + ' 입주';
    return v || '-';
  }
  function tagText(l) {
    if (l.registrant === '기존 임차인') return '임차인 양도';
    if (isSale(l)) return '소유자 직거래';
    return '임대인 직거래';
  }
  function phoneDigits(l) { return String(l.phone || '').replace(/\D/g, ''); }
  function phoneIsAnsim(l) { return phoneDigits(l).indexOf('0507') === 0; }
  function pinLabel(l) {
    if (isSale(l)) return '매매 ' + saleShort(l.salePrice);
    return comma(l.deposit) + '/' + comma(l.monthly);
  }
  function priceSummary(l) {
    if (isSale(l)) return '매매 ' + saleLong(l.salePrice);
    return comma(l.deposit) + '/' + comma(l.monthly);
  }
  function photosOf(l) {
    if (l.photos && l.photos.length) return l.photos;
    return D.PHOTO_BY_INDUSTRY[l.industry] || ['img/storefront.jpg'];
  }
  function thumbOf(l) {
    if (l.photos && l.photos[0]) {
      var p = l.photos[0];
      if (p.indexOf('data:') === 0) return p;
      if (p.indexOf('img/thumb/') === 0) return p;
      return p.replace(/^img\//, 'img/thumb/');
    }
    return D.THUMB_BY_INDUSTRY[l.industry] || 'img/thumb/storefront.jpg';
  }
  function badgeHTML(l, big) {
    if (l.seed) return '<span class="badge muted">' + (big ? '예시 매물' : '예시') + '</span>';
    return '<span class="badge verified">✓ ' + (big ? '직거래 · 본인인증' : '본인인증') + '</span>';
  }
  function reviewBadgeHTML(l) {
    return l.reviewFlag ? '<span class="badge review">검토 중</span>' : '';
  }

  /* ===================== storage ===================== */
  var K = {
    myListings: 'sanggaon.myListings.v1',   // [{ id, ownerToken, pin, title, createdAt }]
    pins: 'sanggaon.pins.v1',               // { listingId: managePin }
    remoteCache: 'sanggaon.remoteCache.v1', // 마지막으로 받은 공용 매물
    favs: 'sanggaon.favs.v1',
    reports: 'sanggaon.reports.v1',
    inquiries: 'sanggaon.inquiries.v1',
    unit: 'sanggaon.unit.v1'
  };
  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw == null) return fallback;
      var v = JSON.parse(raw);
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function writeJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
  }

  /* ===================== remote listing normalization ===================== */
  function detectDong(address) {
    address = String(address || '');
    for (var i = 0; i < D.DISTRICTS.length; i++) {
      if (D.DISTRICTS[i].dong && address.indexOf(D.DISTRICTS[i].dong) >= 0) return D.DISTRICTS[i].dong;
    }
    var m = address.match(/([가-힣0-9]{1,5}(?:동|가))(?:\s|$|[,\d])/) || address.match(/([가-힣]{1,4}동)/);
    if (m) return m[1];
    var g = address.match(/([가-힣]+구)/);
    return g ? g[1] : '기타';
  }
  function detectRegion(address) {
    address = String(address || '');
    var g = address.match(/([가-힣]+구)/);
    var d = detectDong(address);
    if (g && d && d !== '기타' && d !== g[1]) return g[1] + ' ' + d;
    if (g) return g[1];
    return (d && d !== '기타') ? d : '';
  }
  function guOf(l) {
    if (!l) return '';
    var s = String(l.region || '') + ' ' + String(l.address || '');
    var m = s.match(/([가-힣]+구)/);
    return m ? m[1] : '';
  }
  function normalizeRemote(raw) {
    var l = {};
    for (var k in raw) if (Object.prototype.hasOwnProperty.call(raw, k)) l[k] = raw[k];
    l.dealType = l.dealType || l.deal_type || '신규임대';
    if (l.dealType === '임대(양도)') l.dealType = '임차(양도)';
    l.registrant = l.registrant || l.posterType || l.poster_type || '임대인 본인';
    l.industry = l.industry || l.category || '기타';
    l.monthly = l.monthly != null ? num(l.monthly) : num(l.rent);
    l.maint = l.maint != null ? num(l.maint) : num(l.maintenance);
    l.premium = l.premium != null ? num(l.premium) : (l.keyMoney != null ? num(l.keyMoney) : num(l.key_money));
    l.areaM2 = l.areaM2 != null ? num(l.areaM2) : (l.areaSqm != null ? num(l.areaSqm) : num(l.area_sqm));
    l.totalFloors = l.totalFloors != null ? num(l.totalFloors) : (num(l.total_floors) || 1);
    l.floor = num(l.floor);
    l.deposit = num(l.deposit);
    l.bathrooms = num(l.bathrooms);
    l.moveIn = l.moveIn || l.move_in || '즉시 입주 가능';
    l.address = l.address || l.addressDisplay || l.address_display || '';
    var phone = l.phone != null && l.phone !== '' ? l.phone : (l.safePhone || l.safe_phone || '');
    l.phone = phone || '';
    l.photos = Array.isArray(l.photos) ? l.photos.slice(0, 6) : [];
    l.seed = false;
    l.verified = (l.authVerified === true || num(l.authVerified) === 1 || num(l.auth_verified) === 1);
    l.isFeatured = (l.isFeatured === true || num(l.isFeatured) === 1 || num(l.is_featured) === 1);
    l.contactMode = l.contactMode || l.contact_mode || (l.phone ? 'phone' : 'inquiry');
    l.reportCount = num(l.reportCount != null ? l.reportCount : l.report_count);
    l.reviewFlag = (l.reviewFlag === true) || num(l.reviewFlag) === 1 || num(l.review_flag) === 1;
    l.createdAt = l.createdAt || l.created_at || new Date().toISOString();
    l.updatedAt = l.updatedAt || l.updated_at || l.createdAt;
    l.dong = l.dong || detectDong(l.region || l.address || '');
    l.salePrice = num(l.salePrice) || num(l.sale_price) || 0;
    l.inquiryCount = num(l.inquiryCount != null ? l.inquiryCount : l.inquiry_count);
    l.status = l.status === 'done' ? 'done' : 'active';
    l.lat = num(l.lat); l.lng = num(l.lng);
    return l;
  }

  /* ===================== state ===================== */
  var myRecords = readJSON(K.myListings, []);
  if (!Array.isArray(myRecords)) myRecords = [];
  var pinMap = readJSON(K.pins, {});
  if (!pinMap || typeof pinMap !== 'object') pinMap = {};
  var remoteListings = [];
  (function () {
    var cached = readJSON(K.remoteCache, []);
    if (Array.isArray(cached)) {
      remoteListings = cached.filter(function (l) { return l && l.id; }).map(normalizeRemote).filter(function (l) { return l.status !== 'deleted'; });
    }
  })();
  var remoteError = false;
  var pendingDeepLink = null;

  var state = {
    q: '',
    deal: '전체',
    industry: '전체',
    premium: '전체',
    floor: '전체',
    depositMax: 0,
    monthlyMax: 0,
    unit: readJSON(K.unit, '평') === '㎡' ? '㎡' : '평',
    sort: 'latest',
    boundsOnly: false,
    zone: 'all',
    place: null,          // 위치 검색으로 고른 장소 { name, address, lat, lng, kind }
    placeAutoBounds: false,
    boundsBeforePlace: false,
    favs: readJSON(K.favs, []),
    filtered: [],
    selectedId: null,
    detailId: null,
    galleryIdx: 0,
    contactListingId: null,
    reportListingId: null,
    pinListingId: null,
    editListingId: null,
    inboxListingId: null,
    inboxCred: null
  };
  if (!Array.isArray(state.favs)) state.favs = [];

  function allListings() {
    var seen = {}, out = [];
    remoteListings.forEach(function (l) { if (l && l.id && !seen[l.id]) { seen[l.id] = 1; out.push(l); } });
    D.SEED_LISTINGS.forEach(function (l) { if (l && l.id && !seen[l.id]) { seen[l.id] = 1; out.push(l); } });
    return out;
  }
  function findListing(id) {
    var list = allListings();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function writeRemoteCache() {
    if (writeJSON(K.remoteCache, remoteListings)) return;
    // 저장 공간이 부족하면 data: 사진을 뺀 축약본으로 캐시 (오프라인 표시용)
    var slim = remoteListings.map(function (l) {
      var c = {};
      for (var k in l) if (Object.prototype.hasOwnProperty.call(l, k)) c[k] = l[k];
      c.photos = (l.photos || []).filter(function (p) { return String(p).indexOf('data:') !== 0; });
      return c;
    });
    writeJSON(K.remoteCache, slim);
  }

  /* ----- 내 등록(관리 권한) 기록 ----- */
  function getRecord(id) {
    for (var i = 0; i < myRecords.length; i++) if (myRecords[i].id === id) return myRecords[i];
    return null;
  }
  function upsertRecord(rec) {
    var cur = getRecord(rec.id);
    if (cur) {
      for (var k in rec) if (rec[k] != null && rec[k] !== '') cur[k] = rec[k];
    } else {
      myRecords.unshift(rec);
    }
    writeJSON(K.myListings, myRecords);
  }
  function removeRecord(id) {
    myRecords = myRecords.filter(function (r) { return r.id !== id; });
    writeJSON(K.myListings, myRecords);
  }
  function ownerCredFor(id) {
    var rec = getRecord(id);
    if (rec && rec.ownerToken) return { ownerToken: rec.ownerToken };
    var pin = pinMap[id] || (rec && rec.pin);
    if (pin) return { managePin: String(pin) };
    return null;
  }
  function myListings() {
    return myRecords.map(function (r) { return findListing(r.id); }).filter(Boolean);
  }
  function refreshRemote() {
    return API.getListings().then(function (res) {
      if (!res.ok) {
        remoteError = true;
        updateNetNote();
        return res;
      }
      remoteError = false;
      remoteListings = (res.listings || []).map(normalizeRemote).filter(function (l) { return l && l.id && l.status !== 'deleted'; });
      writeRemoteCache();
      updateNetNote();
      applyFilters();
      if (pendingDeepLink) {
        var q = pendingDeepLink;
        if (findListing(q)) { pendingDeepLink = null; openDetail(q); }
      }
      return res;
    });
  }
  function updateNetNote() {
    var el = $('#netNote');
    if (!el) return;
    el.hidden = !remoteError;
  }

  /* ===================== map state ===================== */
  var map = null, pinLayer = null, mapReady = false;
  var pinElements = {};
  var markerRefs = {};
  var pickMap = null, pickMarker = null;
  var locateLayer = null;
  var searchPinLayer = null, searchMarker = null;

  /* ===================== toast ===================== */
  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  /* ===================== overlays ===================== */
  var overlayStack = [];
  function openOverlay(id) {
    var el = document.getElementById(id);
    if (!el) return;
    if (el.hidden) { el.hidden = false; overlayStack.push(id); }
  }
  function closeOverlay(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.hidden = true;
    var i = overlayStack.indexOf(id);
    if (i >= 0) overlayStack.splice(i, 1);
    if (id === 'detailOverlay') onDetailClosed();
    if (id === 'authOverlay') { clearInterval(otpTimerId); otpTimerId = null; }
    if (id === 'reportOverlay') state.reportListingId = null;
    if (id === 'contactOverlay') state.contactListingId = null;
    if (id === 'pinOverlay') state.pinListingId = null;
    if (id === 'editOverlay') state.editListingId = null;
    if (id === 'inboxOverlay') { state.inboxListingId = null; state.inboxCred = null; }
  }
  function onDetailClosed() {
    state.detailId = null;
    try {
      var u = new URL(location.href);
      if (u.searchParams.has('id')) { u.searchParams.delete('id'); history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash); }
    } catch (e) {}
  }

  /* ===================== filter bar ===================== */
  var FILTER_GROUPS = [
    { key: 'deal', label: '거래', options: ['전체', '임차(양도)', '신규임대', '매매'] },
    { key: 'industry', label: '업종', options: ['전체'].concat(D.INDUSTRIES) },
    { key: 'premium', label: '권리금', options: ['전체', '무권리만', '3천 이하', '5천 이하'] },
    { key: 'floor', label: '층수', options: ['전체', '1층만', '지하', '2층 이상'] },
    { key: 'depositMax', label: '보증금', options: [{ v: 0, l: '전체' }, { v: 3000, l: '~3천' }, { v: 5000, l: '~5천' }, { v: 10000, l: '~1억' }] },
    { key: 'monthlyMax', label: '월세', options: [{ v: 0, l: '전체' }, { v: 150, l: '~150' }, { v: 300, l: '~300' }, { v: 500, l: '~500' }] }
  ];
  function optVal(o) { return typeof o === 'object' ? String(o.v) : o; }
  function optLabel(o) { return typeof o === 'object' ? o.l : o; }

  /* ----- 지역(권역) 셀렉터 ----- */
  function zoneById(id) {
    var zs = D.ZONES || [];
    for (var i = 0; i < zs.length; i++) if (zs[i].id === id) return zs[i];
    return null;
  }
  function buildZoneSelect() {
    var el = $('#zoneSelect');
    if (!el) return;
    var zs = D.ZONES || [];
    el.innerHTML = zs.map(function (z) { return '<option value="' + esc(z.id) + '">' + esc(z.label) + '</option>'; }).join('');
    el.value = state.zone || 'all';
    updateZoneUI();
  }
  function updateZoneUI() {
    var el = $('#zoneSelect');
    if (el) el.classList.toggle('is-filtered', !!(state.zone && state.zone !== 'all'));
  }

  function buildFilterBar() {
    var html = '';
    FILTER_GROUPS.forEach(function (g, gi) {
      if (gi > 0) html += '<span class="fdivider" aria-hidden="true"></span>';
      html += '<div class="fgroup" data-group="' + g.key + '"><span class="flabel">' + esc(g.label) + '</span><div class="fpills">';
      g.options.forEach(function (o) {
        html += '<button type="button" class="pill" data-group="' + g.key + '" data-value="' + esc(optVal(o)) + '" aria-pressed="false">' + esc(optLabel(o)) + '</button>';
      });
      html += '</div></div>';
    });
    $('#filterScroll').innerHTML = html;
    updateFilterBarUI();
  }
  function updateFilterBarUI() {
    $$('#filterScroll .pill').forEach(function (b) {
      var k = b.dataset.group;
      var active = String(state[k]) === b.dataset.value;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }
  function resetFilterState() {
    state.q = '';
    state.deal = '전체'; state.industry = '전체'; state.premium = '전체'; state.floor = '전체';
    state.depositMax = 0; state.monthlyMax = 0; state.boundsOnly = false;
    state.zone = 'all';
    clearSearchPlace(true);
    var si = $('#searchInput'); if (si) si.value = '';
    var zs = $('#zoneSelect'); if (zs) zs.value = 'all';
    var bb = $('#btnBounds'); if (bb) bb.setAttribute('aria-pressed', 'false');
    updateZoneUI();
    updateFilterBarUI();
  }

  /* ===================== filtering ===================== */
  function stationTextFor(l) {
    if (!l) return '';
    if (l.dong && D.STATION_BY_DONG && D.STATION_BY_DONG[l.dong]) return D.STATION_BY_DONG[l.dong];
    for (var i = 0; i < D.DISTRICTS.length; i++) {
      if (D.DISTRICTS[i].dong === l.dong) return D.DISTRICTS[i].station || '';
    }
    return '';
  }
  function computeFiltered(ignoreBounds) {
    var tokens = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var list = allListings().filter(function (l) {
      if (state.zone && state.zone !== 'all') {
        var z = zoneById(state.zone);
        if (z && z.gus && z.gus.indexOf(guOf(l)) < 0) return false;
      }
      if (state.deal !== '전체' && dealBucket(l) !== state.deal) return false;
      if (state.industry !== '전체' && l.industry !== state.industry) return false;
      var p = num(l.premium);
      if (state.premium === '무권리만' && p > 0) return false;
      if (state.premium === '3천 이하' && p > 3000) return false;
      if (state.premium === '5천 이하' && p > 5000) return false;
      if (state.floor === '1층만' && num(l.floor) !== 1) return false;
      if (state.floor === '지하' && !(num(l.floor) < 0)) return false;
      if (state.floor === '2층 이상' && !(num(l.floor) >= 2)) return false;
      if (state.depositMax && num(l.deposit) > state.depositMax) return false;
      if (state.monthlyMax && num(l.monthly) > state.monthlyMax) return false;
      if (tokens.length) {
        var hay = [
          l.title, l.description, l.address, l.dong, l.industry, l.dealType, l.registrant,
          tagText(l), stationTextFor(l),
          (num(l.premium) === 0 ? '무권리' : '권리금'),
          areaText(l, '평'), areaText(l, '㎡'),
          l.seed ? '예시' : '본인인증 직거래'
        ].join(' ').toLowerCase();
        for (var i = 0; i < tokens.length; i++) if (hay.indexOf(tokens[i]) < 0) return false;
      }
      return true;
    });
    if (!ignoreBounds && state.boundsOnly && map && mapReady) {
      var b = map.getBounds();
      list = list.filter(function (l) { return b.contains([l.lat, l.lng]); });
    }
    var t = function (x) { return new Date(x.createdAt || 0).getTime() || 0; };
    if (state.sort === 'deposit') list.sort(function (a, b) { return num(a.deposit) - num(b.deposit) || num(a.monthly) - num(b.monthly); });
    else if (state.sort === 'monthly') list.sort(function (a, b) { return num(a.monthly) - num(b.monthly) || num(a.deposit) - num(b.deposit); });
    else if (state.sort === 'area') list.sort(function (a, b) { return num(b.areaM2) - num(a.areaM2); });
    else list.sort(function (a, b) { return t(b) - t(a); });
    if (state.sort === 'latest') {
      for (var i = 0; i < list.length; i++) {
        if (list[i].isFeatured) { if (i > 0) list.unshift(list.splice(i, 1)[0]); break; }
      }
    }
    return list;
  }

  function applyFilters() {
    var list = computeFiltered();
    state.filtered = list;
    renderCards(list);
    renderPins(list);
    updateCounts(list);
  }
  function updateCounts(list) {
    var n = list.length;
    var rc = $('#resultCount'); if (rc) rc.textContent = n;
    var pc = $('#panelCount'); if (pc) pc.textContent = n;
    var me = $('#mapEmpty');
    if (me) {
      me.hidden = n > 0;
      me.textContent = state.boundsOnly ? '이 지역에 조건에 맞는 매물이 없어요.\n지도를 넓히거나 ‘현 지도 내 검색’을 꺼 보세요.' : '조건에 맞는 매물이 없어요.';
    }
  }

  /* ===================== cards ===================== */
  function cardPriceHTML(l) {
    if (isSale(l)) return '<span class="pl">매매</span> ' + esc(saleShort(l.salePrice));
    return '<span class="pl">보증금</span> ' + comma(l.deposit) + ' <span class="sep">/</span> <span class="pl">월세</span> ' + comma(l.monthly);
  }
  function cardSubHTML(l) {
    var p = num(l.premium);
    if (isSale(l)) {
      var parts = [];
      if (num(l.deposit) || num(l.monthly)) parts.push('<span class="dim">보증금 ' + comma(l.deposit) + ' / 월세 ' + comma(l.monthly) + '</span>');
      if (num(l.maint) > 0) parts.push('<span class="dim">관리비 ' + comma(l.maint) + '</span>');
      if (p > 0) parts.push('권리금 ' + comma(p));
      return parts.length ? parts.join(' ') : '<span class="dim">직거래 · 문의 환영</span>';
    }
    var rights = p > 0 ? '권리금 ' + comma(p) : '<span class="noprem">무권리</span>';
    return rights + ' <span class="dim">관리비 ' + comma(l.maint) + '</span>';
  }
  function cardHTML(l) {
    var fav = state.favs.indexOf(l.id) >= 0;
    var done = l.status === 'done';
    var cls = ['card'];
    if (l.isFeatured) cls.push('is-featured');
    if (done) cls.push('is-done');
    if (state.selectedId === l.id) cls.push('selected');
    var meta = badgeHTML(l, false) + reviewBadgeHTML(l);
    if (done) meta += '<span class="badge done">거래완료</span>';
    meta += '<span>' + esc(l.dong) + '</span>';
    return (
      '<article class="' + cls.join(' ') + '" data-id="' + esc(l.id) + '" tabindex="0" role="button" aria-label="' + esc(l.title) + ' 상세 보기">' +
        '<div class="card-thumb">' +
          '<img src="' + esc(thumbOf(l)) + '" alt="" loading="lazy">' +
          (done ? '<span class="done-veil">거래완료</span>' : '') +
          '<button type="button" class="heart' + (fav ? ' on' : '') + '" data-fav="' + esc(l.id) + '" aria-label="찜하기" aria-pressed="' + fav + '">♥</button>' +
        '</div>' +
        '<div class="card-main">' +
          '<div class="card-price">' + cardPriceHTML(l) + '</div>' +
          '<div class="card-sub">' + cardSubHTML(l) + '</div>' +
          '<div class="card-specs">' + esc(areaText(l, state.unit) + ' · ' + floorText(l) + ' · ' + l.industry) + '</div>' +
          '<h3 class="card-title">' + esc(l.title) + '</h3>' +
          '<div class="card-meta">' + meta + '</div>' +
        '</div>' +
      '</article>'
    );
  }
  function renderCards(list) {
    var wrap = $('#cards');
    if (!list.length) {
      wrap.innerHTML = '<div class="empty"><b>조건에 맞는 매물이 없어요</b>필터를 바꾸거나 검색어를 지워 보세요.<br><button type="button" class="btn ghost sm" id="emptyReset">필터 초기화</button></div>';
      return;
    }
    wrap.innerHTML = list.map(cardHTML).join('');
    $$('#cards .card').forEach(function (card) {
      var id = card.dataset.id;
      card.addEventListener('mouseenter', function () { highlightPin(id, true); });
      card.addEventListener('mouseleave', function () { highlightPin(id, false); });
    });
  }
  function highlightPin(id, on) {
    if (state.selectedId === id) return;
    var el = pinElements[id];
    if (el) el.classList.toggle('hover', on);
  }
  function highlightCard(id, on) {
    var card = document.querySelector('.card[data-id="' + escSel(id) + '"]');
    if (card) card.classList.toggle('hover', on);
  }

  /* ===================== map ===================== */
  function initMap() {
    if (!window.L) {
      var m = $('#map');
      if (m) m.innerHTML = '<div style="padding:40px;text-align:center;color:#6B7480;font-size:14px">지도를 불러오지 못했습니다. 새로고침해 주세요.</div>';
      return;
    }
    map = L.map('map', { zoomControl: false, attributionControl: true, minZoom: 6, maxZoom: 19 });
    // OpenStreetMap 공개 타일 (API 키 불필요 · 무료)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);
    pinLayer = L.layerGroup().addTo(map);
    searchPinLayer = L.layerGroup().addTo(map);
    // 초기 화면: 서울 전역이 한눈에 들어오도록 (데스크톱 ~줌11 · 모바일 ~줌10)
    map.setView([37.545, 126.985], isMobile() ? 10 : 11);
    mapReady = true;

    map.on('zoomend', function () {
      if (state.boundsOnly) { applyFilters(); return; }
      renderPins(state.filtered || []);
    });
    map.on('moveend', function () {
      if (state.boundsOnly) applyFilters();
    });
    map.on('click', function () {
      if (state.selectedId) clearSelection();
    });

    var me = document.createElement('div');
    me.id = 'mapEmpty';
    me.className = 'map-empty';
    me.hidden = true;
    $('.map-wrap').appendChild(me);
  }

  function clearSelection() {
    state.selectedId = null;
    var pv = $('#mapPreview'); if (pv) pv.hidden = true;
    $$('#cards .card.selected').forEach(function (c) { c.classList.remove('selected'); });
    renderPins(state.filtered || []);
  }

  function addPin(l) {
    var label = pinLabel(l);
    var cls = ['pin'];
    if (isSale(l)) cls.push('sale');
    else if (num(l.premium) === 0) cls.push('nopremium');
    if (l.isFeatured) cls.push('featured');
    if (l.status === 'done') cls.push('done');
    if (state.selectedId === l.id) cls.push('selected');
    // 서울 전역처럼 넓게 볼 때(줌 11 이하)는 일반 매물을 작은 점으로 — 대표 실매물·모음 핀만 라벨 표시
    var far = !!(map && map.getZoom() <= 11);
    if (far && !l.isFeatured) cls.push('dot');
    var html = '<div class="' + cls.join(' ') + '" role="button" tabindex="0" aria-label="' + esc(l.title + ' ' + label) + '">' + (far && !l.isFeatured ? '' : esc(label)) + '</div>';
    var icon = L.divIcon({ className: 'pin-wrap', html: html, iconSize: [0, 0], iconAnchor: [0, 0] });
    var baseZ = l.isFeatured ? 500 : 0;
    var m = L.marker([l.lat, l.lng], { icon: icon, keyboard: false, riseOnHover: true, zIndexOffset: baseZ });
    m.on('mouseover', function () { highlightCard(l.id, true); m.setZIndexOffset(1500); });
    m.on('mouseout', function () { highlightCard(l.id, false); m.setZIndexOffset(baseZ); });
    m.on('click', function (e) { L.DomEvent.stopPropagation(e); selectListing(l.id, true); });
    m.addTo(pinLayer);
    var root = m.getElement();
    var el = root ? root.querySelector('.pin') : null;
    if (el) {
      el.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); selectListing(l.id, true); }
      });
    }
    pinElements[l.id] = el;
    markerRefs[l.id] = m;
    if (state.selectedId === l.id) m.setZIndexOffset(1500);
  }

  function addCluster(group) {
    var lat = 0, lng = 0;
    var ids = [];
    group.forEach(function (g) { lat += g.l.lat; lng += g.l.lng; ids.push(g.l.id); });
    lat /= group.length; lng /= group.length;
    var selectedInside = ids.indexOf(state.selectedId) >= 0;
    var farC = !!(map && map.getZoom() <= 11);
    var html = '<div class="pin cluster' + (farC ? ' far' : '') + (selectedInside ? ' selected' : '') + '" role="button" tabindex="0" aria-label="매물 ' + group.length + '개 모음">' + group.length + '개</div>';
    var icon = L.divIcon({ className: 'pin-wrap', html: html, iconSize: [0, 0], iconAnchor: [0, 0] });
    var m = L.marker([lat, lng], { icon: icon, keyboard: false, riseOnHover: true });
    function zoomInto() {
      var b = L.latLngBounds(group.map(function (g) { return [g.l.lat, g.l.lng]; }));
      map.fitBounds(b, { padding: [70, 70], maxZoom: 17, animate: true });
    }
    m.on('click', function (e) { L.DomEvent.stopPropagation(e); zoomInto(); });
    m.on('mouseover', function () { ids.forEach(function (id) { highlightCard(id, true); }); });
    m.on('mouseout', function () { ids.forEach(function (id) { highlightCard(id, false); }); });
    m.addTo(pinLayer);
    var root = m.getElement();
    var el = root ? root.querySelector('.pin') : null;
    if (el) {
      el.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); zoomInto(); }
      });
    }
    ids.forEach(function (id) { if (!pinElements[id]) pinElements[id] = el; });
  }

  function renderPins(list) {
    if (!map || !pinLayer) return;
    pinLayer.clearLayers();
    pinElements = {};
    markerRefs = {};
    var items = list || [];
    var zoom = map.getZoom();
    var THRESH = 56;

    // 대표 실매물은 클러스터에 묻히지 않도록 항상 단독 핀으로 표시
    items.filter(function (l) { return l.isFeatured; }).forEach(addPin);

    var pts = items.filter(function (l) { return !l.isFeatured; }).map(function (l) {
      return { l: l, p: map.project([l.lat, l.lng], zoom) };
    });
    var used = pts.map(function () { return false; });
    var groups = [];
    for (var i = 0; i < pts.length; i++) {
      if (used[i]) continue;
      used[i] = true;
      var g = [pts[i]];
      for (var j = i + 1; j < pts.length; j++) {
        if (used[j]) continue;
        var dx = pts[i].p.x - pts[j].p.x, dy = pts[i].p.y - pts[j].p.y;
        if (Math.sqrt(dx * dx + dy * dy) < THRESH) { used[j] = true; g.push(pts[j]); }
      }
      groups.push(g);
    }
    groups.forEach(function (g) {
      if (g.length === 1) addPin(g[0].l);
      else addCluster(g);
    });
  }

  function fitAll() {
    if (!map || !window.L) return;
    var list = state.filtered && state.filtered.length ? state.filtered : allListings();
    if (!list.length) return;
    var b = L.latLngBounds(list.map(function (l) { return [l.lat, l.lng]; }));
    map.fitBounds(b, { padding: isMobile() ? [30, 30] : [56, 56], maxZoom: 15, animate: false });
  }

  /* 서울 전역 기본 보기 · 권역(zone)으로 이동 */
  function fitSeoul(animate) {
    if (!map || !window.L) return;
    var b = L.latLngBounds(D.SEOUL_BOUNDS[0], D.SEOUL_BOUNDS[1]);
    var pad = isMobile() ? [6, 10] : [16, 16];
    if (animate && map.flyToBounds) map.flyToBounds(b, { padding: pad, duration: 0.6 });
    else map.fitBounds(b, { padding: pad, animate: false });
  }
  function flyToZone(zoneId, animate) {
    var z = zoneById(zoneId);
    if (!map || !window.L || !z || !z.bounds) return;
    var b = L.latLngBounds(z.bounds[0], z.bounds[1]);
    var pad = isMobile() ? [10, 14] : [26, 26];
    if (animate && map.flyToBounds) map.flyToBounds(b, { padding: pad, duration: 0.7 });
    else map.fitBounds(b, { padding: pad, animate: false });
  }

  /* 임시 '검색 위치' 마커 (지우기 가능) */
  function setSearchPlaceMarker(place) {
    if (!map || !window.L) return;
    if (searchPinLayer) searchPinLayer.clearLayers();
    searchMarker = null;
    if (!place) return;
    var html = '<div class="search-pin"><span class="sp-ic" aria-hidden="true">📍</span><span class="sp-txt">검색 위치: ' + esc(place.name) + '</span>' +
      '<button type="button" class="sp-x" aria-label="검색 위치 지우기">✕</button></div>';
    var icon = L.divIcon({ className: 'search-pin-wrap', html: html, iconSize: [0, 0], iconAnchor: [0, 0] });
    searchMarker = L.marker([place.lat, place.lng], { icon: icon, keyboard: false, zIndexOffset: 1600 });
    searchMarker.addTo(searchPinLayer || map);
    var el = searchMarker.getElement();
    var btn = el ? el.querySelector('.sp-x') : null;
    if (btn) btn.addEventListener('click', function (ev) {
      L.DomEvent.stopPropagation(ev);
      clearSearchPlace(false);
      applyFilters();
    });
  }
  function clearSearchPlace(keepInput) {
    if (!state.place && !searchMarker) {
      if (!keepInput) { var i0 = $('#searchInput'); if (i0) i0.value = ''; }
      return;
    }
    state.place = null;
    if (searchPinLayer) searchPinLayer.clearLayers();
    searchMarker = null;
    if (state.placeAutoBounds) {
      state.boundsOnly = state.boundsBeforePlace;
      state.placeAutoBounds = false;
      var bb = $('#btnBounds'); if (bb) bb.setAttribute('aria-pressed', String(state.boundsOnly));
    }
    if (!keepInput) {
      var inp = $('#searchInput'); if (inp) inp.value = '';
      state.q = '';
    }
  }
  function selectSearchPlace(place) {
    if (!place || !map) return;
    closeSearchSuggest();
    var inp = $('#searchInput');
    if (inp) inp.value = place.name;
    // 장소 선택은 키워드 필터 대신 '지도 이동 + 주변 매물 보기'로 처리
    state.q = '';
    state.place = place;
    setSearchPlaceMarker(place);
    var zoom = place.kind === 'address' ? 16 : 15;
    var fired = false;
    function afterMove() {
      if (fired) return;
      fired = true;
      var base = computeFiltered(true);
      var b = map.getBounds();
      var n = base.filter(function (l) { return b.contains([l.lat, l.lng]); }).length;
      var bb = $('#btnBounds');
      if (n > 0) {
        if (!state.placeAutoBounds) { state.boundsBeforePlace = state.boundsOnly; state.placeAutoBounds = true; }
        state.boundsOnly = true;
        if (bb) bb.setAttribute('aria-pressed', 'true');
        applyFilters();
        toast('주변 매물 ' + n + '건을 표시합니다');
      } else {
        if (state.placeAutoBounds) { state.boundsOnly = state.boundsBeforePlace; state.placeAutoBounds = false; }
        if (bb) bb.setAttribute('aria-pressed', String(state.boundsOnly));
        applyFilters();
        toast('주변 매물 0건 · 전체 ' + base.length + '건 보기 가능');
      }
    }
    map.once('moveend', afterMove);
    setTimeout(afterMove, 1100);
    if (map.flyTo) map.flyTo([place.lat, place.lng], zoom, { duration: 0.65 });
    else map.setView([place.lat, place.lng], zoom);
  }

  /* ===================== 메인 검색바 · 전국 주소·역명 자동완성 ===================== */
  var suggest = { q: '', items: [], active: -1, loading: false, shown: false, token: 0, timer: null };
  var searchKeyTimer = null;

  function closeSearchSuggest() {
    suggest.shown = false;
    suggest.active = -1;
    var el = $('#searchSuggest');
    if (el) { el.hidden = true; el.innerHTML = ''; }
  }
  function suggestKindLabel(it) {
    if (it.kind === 'address') return '주소';
    return /역/.test(it.name) ? '역·장소' : '장소';
  }
  function renderSearchSuggest() {
    var el = $('#searchSuggest');
    if (!el) return;
    var q = suggest.q;
    if (!suggest.shown || q.length < 2) { el.hidden = true; el.innerHTML = ''; return; }
    var items = suggest.items || [];
    var goTxt = suggest.loading
      ? "위치 이동 — '" + esc(q) + "' 찾는 중…"
      : (items.length ? '위치 이동 — ' + esc(items[0].name) : "위치 이동 — '" + esc(q) + "'");
    var html = '<button type="button" class="ss-go" data-ss-go="1"' + ((suggest.loading || !items.length) ? ' disabled' : '') + '>' +
      '<span class="ss-go-ic" aria-hidden="true">📍</span><span class="ss-go-txt">' + goTxt + '</span></button>';
    if (suggest.loading && !items.length) {
      html += '<div class="ss-empty">전국 주소·역명을 찾는 중…</div>';
    } else if (!items.length) {
      html += '<div class="ss-empty">위치 검색 결과가 없어요 · 입력한 단어로 매물을 검색합니다</div>';
    } else {
      html += '<div class="ss-list">' + items.map(function (it, i) {
        var sub = it.address || it.roadAddress || '';
        return '<button type="button" class="ss-item' + (suggest.active === i ? ' active' : '') + '" role="option" data-ss-idx="' + i + '">' +
          '<span class="ss-ic" aria-hidden="true">' + (it.kind === 'address' ? '🏢' : '📍') + '</span>' +
          '<span class="ss-txt"><b>' + esc(it.name) + '</b>' + (sub && sub !== it.name ? '<small>' + esc(sub) + '</small>' : '') + '</span>' +
          '<span class="ss-kind">' + suggestKindLabel(it) + '</span>' +
        '</button>';
      }).join('') + '</div>';
    }
    el.innerHTML = html;
    el.hidden = false;
  }
  function runSuggest(q) {
    q = String(q || '').trim();
    if (q.length < 2) { closeSearchSuggest(); return; }
    var my = ++suggest.token;
    suggest.q = q;
    suggest.shown = true;
    suggest.loading = true;
    suggest.active = -1;
    suggest.items = [];
    renderSearchSuggest();
    geoLookup(q).then(function (res) {
      if (my !== suggest.token) return;
      suggest.loading = false;
      suggest.items = (res || []).slice(0, 8);
      if (suggest.shown) renderSearchSuggest();
    });
  }
  function scheduleSuggest(q) {
    clearTimeout(suggest.timer);
    q = String(q || '').trim();
    if (q.length < 2) { suggest.token++; suggest.loading = false; closeSearchSuggest(); return; }
    suggest.timer = setTimeout(function () { runSuggest(q); }, 250);
  }
  function moveSuggest(delta) {
    var n = (suggest.items || []).length;
    if (!suggest.shown || !n) return;
    if (suggest.active < 0) suggest.active = delta > 0 ? 0 : n - 1;
    else suggest.active = (suggest.active + delta + n) % n;
    renderSearchSuggest();
    var act = document.querySelector('#searchSuggest .ss-item.active');
    if (act && act.scrollIntoView) act.scrollIntoView({ block: 'nearest' });
  }
  function handleSearchEnter() {
    var inp = $('#searchInput');
    var q = inp ? inp.value.trim() : '';
    if (suggest.shown && suggest.q === q) {
      if (suggest.items && suggest.items.length) {
        var idx = suggest.active >= 0 ? suggest.active : 0;
        selectSearchPlace(suggest.items[idx]);
        return;
      }
      if (suggest.loading) return; // 결과가 오면 다시 Enter
      closeSearchSuggest();
      state.q = q;
      applyFilters();
      return;
    }
    if (q.length < 2) { state.q = q; applyFilters(); return; }
    // 드롭다운이 닫혀 있으면 바로 조회해서 첫 결과로 이동
    var my = ++suggest.token;
    suggest.q = q; suggest.shown = true; suggest.loading = true; suggest.items = []; suggest.active = -1;
    renderSearchSuggest();
    geoLookup(q).then(function (res) {
      if (my !== suggest.token) return;
      suggest.loading = false;
      suggest.items = (res || []).slice(0, 8);
      if (suggest.items.length) selectSearchPlace(suggest.items[0]);
      else {
        closeSearchSuggest();
        state.q = q;
        applyFilters();
        toast('위치 검색 결과가 없어 키워드로 매물을 검색했습니다');
      }
    });
  }
  function onSearchInputChanged(v) {
    v = String(v || '');
    var q = v.trim();
    if (!q) {
      clearTimeout(suggest.timer);
      suggest.token++;
      suggest.loading = false;
      closeSearchSuggest();
      if (state.place) clearSearchPlace(true);
      state.q = '';
      applyFilters();
      return;
    }
    // 장소를 고른 뒤 다시 입력을 시작하면 선택 표시·주변 고정을 해제하고 키워드 검색으로 전환
    if (state.place && v !== state.place.name) {
      clearSearchPlace(true);
      state.q = q;
      applyFilters();
    }
    clearTimeout(searchKeyTimer);
    searchKeyTimer = setTimeout(function () { state.q = v; applyFilters(); }, 160);
    scheduleSuggest(q);
  }

  function selectListing(id, fromMap) {
    var l = findListing(id);
    if (!l) return;
    state.selectedId = id;
    renderPins(state.filtered || []);
    $$('#cards .card.selected').forEach(function (c) { c.classList.remove('selected'); });
    var card = document.querySelector('.card[data-id="' + escSel(id) + '"]');
    if (card) {
      card.classList.add('selected');
      if (!isMobile()) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    if (isMobile() && fromMap) showPreview(id);
  }

  /* ===================== mobile preview ===================== */
  function showPreview(id) {
    var l = findListing(id);
    var el = $('#mapPreview');
    if (!l || !el) return;
    var fav = state.favs.indexOf(l.id) >= 0;
    el.innerHTML =
      '<button type="button" class="pv-x" data-pv="close" aria-label="닫기">✕</button>' +
      '<div class="pv-top">' +
        '<img src="' + esc(thumbOf(l)) + '" alt="">' +
        '<div class="pv-main">' +
          '<div class="pv-price">' + cardPriceHTML(l) + '</div>' +
          '<div class="pv-spec">' + esc(areaText(l, state.unit) + ' · ' + floorText(l) + ' · ' + l.industry) + '</div>' +
          '<div class="pv-title">' + esc(l.title) + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="pv-actions">' +
        '<button type="button" class="btn primary pv-detail" data-pv="detail">상세 보기</button>' +
        '<button type="button" class="btn ghost pv-fav' + (fav ? ' on' : '') + '" data-pv="fav" aria-label="찜하기" aria-pressed="' + fav + '">' + (fav ? '♥' : '♡') + '</button>' +
      '</div>';
    el.hidden = false;
  }
  function hidePreview() {
    var pv = $('#mapPreview');
    if (pv) pv.hidden = true;
  }

  /* ===================== detail modal ===================== */
  function specRow(k, v) {
    return '<div class="spec-row"><div class="s-k">' + esc(k) + '</div><div class="s-v">' + v + '</div></div>';
  }
  function contactButtonLabel(l) {
    if (!l.phone) return '직거래 문의하기';
    return (phoneIsAnsim(l) ? '안심번호 보기' : '연락처 보기') + ' · 직거래 문의';
  }
  /* ===================== 길뷰 거리뷰 연동 (sajangtip.com/roadview) =====================
   * 길뷰는 ?mode=kakao&from=주소·장소&to=주소·장소&t=walk&view=roadview 로 열면
   * 두 지점 사이의 짧은 산책 경로를 따라 로드뷰를 바로 띄운다. (좌표 문자열은 지오코딩되지 않음)
   * 매물 좌표 주변의 공개 주소·도로명·역 같은 지명만 사용하고, 상호·상세 번지·전화번호는 넘기지 않는다. */
  var rvPlanCache = {};
  function rvKeyOf(l) { return l.id + '|' + num(l.lat) + ',' + num(l.lng) + '|' + String(l.address || ''); }
  function rvTokens(l) {
    var raw = String(l.address || '');
    var cityM = raw.match(/(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)/);
    var guM = raw.match(/([가-힣]+(?:구|시|군))/);
    var dongM = raw.match(/([가-힣]{1,4}동)/);
    var dong = '';
    if (dongM) dong = dongM[1];
    else if (l.dong && l.dong !== '기타' && /(동|가)$/.test(l.dong)) dong = l.dong;
    var tokens = raw.split(/[\s·(),\[\]]+/).filter(Boolean);
    var road = '';
    tokens.forEach(function (t) {
      if (/^[가-힣0-9]{3,12}(로|길)$/.test(t) && t.length > road.length) road = t;
    });
    var landmarks = [];
    tokens.forEach(function (t) {
      if (!/^[가-힣]{2,12}(역|병원|대학교|공원|시장|백화점|아울렛|타워|광장|몰|대교)$/.test(t)) return;
      if (t === dong || t === road || landmarks.indexOf(t) >= 0) return;
      landmarks.push(t);
    });
    return { raw: raw, city: cityM ? cityM[1] : '', gu: guM ? guM[1] : '', dong: dong, road: road, landmarks: landmarks };
  }
  function rvCandidates(l) {
    var t = rvTokens(l);
    var out = [], seen = {};
    function add(q, kind) {
      q = String(q || '').trim().replace(/\s+/g, ' ');
      if (q.length < 2 || seen[q]) return;
      seen[q] = 1;
      out.push({ q: q, kind: kind });
    }
    var clean = t.raw.trim();
    if (clean && clean.length <= 46 && !/[·()]/.test(clean) && !/일대/.test(clean) && /\d/.test(clean)) add(clean, 'full');
    if (t.road) add([t.city, t.gu, t.road].filter(Boolean).join(' '), 'road');
    if (t.dong) add([t.city, t.gu, t.dong].filter(Boolean).join(' '), 'dong');
    t.landmarks.forEach(function (lm) { add(lm, 'landmark'); });
    if (t.gu) add([t.city, t.gu].filter(Boolean).join(' '), 'gu');
    return out;
  }
  function defaultRoadviewUrl(l) {
    var t = rvTokens(l);
    var dongQ = [t.city, t.gu, t.dong].filter(Boolean).join(' ');
    var roadQ = [t.city, t.gu, t.road].filter(Boolean).join(' ');
    var to = roadQ || dongQ || String(l.address || '').split(/[·,(]/)[0].trim() || t.city || '서울';
    var from = dongQ || t.gu || t.city || to;
    if (from === to) from = roadQ && roadQ !== to ? roadQ : (t.gu || t.city || '서울');
    if (from === to) return ROADVIEW_BASE;
    return ROADVIEW_BASE + '?mode=kakao&from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to) + '&t=walk&step=50&view=roadview';
  }
  function resolveRoadview(l) {
    var cands = rvCandidates(l);
    if (!cands.length) return Promise.resolve(null);
    return Promise.all(cands.map(function (c) {
      return geoLookup(c.q).then(function (res) { return { c: c, res: res || [] }; });
    })).then(function (pairs) {
      var listing = { lat: num(l.lat), lng: num(l.lng) };
      var anchors = [];
      function pushAnchor(q, r, kind) {
        if (!q || !r) return;
        for (var i = 0; i < anchors.length; i++) if (anchors[i].q === q) return;
        anchors.push({ q: q, name: r.name || q, lat: num(r.lat), lng: num(r.lng), dList: haversineM(listing, r), kind: kind || r.kind });
      }
      pairs.forEach(function (p) {
        var r0 = p.res && p.res[0];
        if (!r0) return;
        pushAnchor(p.c.q, r0, p.c.kind);
        // 같은 검색 결과 중 주소형(동 명칭) 결과도 후보로 (가까운 다른 지점 확보)
        if (p.c.kind === 'dong' || p.c.kind === 'road') {
          for (var i = 1; i < Math.min(p.res.length, 4); i++) {
            var r = p.res[i];
            if (r && r.kind === 'address' && r.name && r.name !== r0.name) pushAnchor(r.name, r, 'addr-sub');
          }
        }
      });
      var near = anchors.filter(function (a) { return a.dList <= 2500; });
      if (near.length >= 2) anchors = near;
      if (!anchors.length) return null;
      anchors.sort(function (a, b) { return a.dList - b.dList; });
      var to = anchors[0];
      var from = null, bestScore = Infinity;
      for (var i = 1; i < anchors.length; i++) {
        var d = haversineM(to, anchors[i]);
        if (d < 45) continue;
        var score = Math.abs(d - 180);
        if (d > 600) score += (d - 600) * 2;
        if (score < bestScore) { bestScore = score; from = anchors[i]; }
      }
      if (!from) return null;
      var dist = Math.round(haversineM(from, to));
      var step = dist <= 300 ? 25 : (dist <= 800 ? 50 : 100);
      var url = ROADVIEW_BASE + '?mode=kakao&from=' + encodeURIComponent(from.q) + '&to=' + encodeURIComponent(to.q) +
        '&t=walk&step=' + step + '&view=roadview';
      return { url: url, from: from.q, to: to.q, dist: dist, step: step };
    }).catch(function () { return null; });
  }
  function roadviewRowHTML(l) {
    var lat = num(l.lat), lng = num(l.lng);
    if (!lat || !lng) return '';
    var key = rvKeyOf(l);
    var plan = rvPlanCache[key];
    var rvUrl = (plan && plan.url) || defaultRoadviewUrl(l);
    var kakao = 'https://map.kakao.com/link/roadview/' + lat.toFixed(6) + ',' + lng.toFixed(6);
    return '<div class="rv-row" data-rv-row="1">' +
      '<a class="rv-btn rv-main" href="' + esc(rvUrl) + '" target="_blank" rel="noopener" aria-label="길뷰 거리뷰 새 창에서 열기"' +
        (plan ? ' data-rv-ready="1" title="약 ' + plan.dist + 'm 산책 경로 주변 거리뷰"' : ' data-rv-ready="0"') + '>🚶 길뷰 거리뷰</a>' +
      '<a class="rv-btn" href="' + esc(kakao) + '" target="_blank" rel="noopener" aria-label="카카오맵 거리뷰 새 창에서 열기">카카오맵 거리뷰</a>' +
      '</div>';
  }
  function applyRoadviewPlan(l, plan) {
    var a = document.querySelector('#detailScroll .rv-main');
    if (!a) return;
    a.href = plan.url;
    a.setAttribute('data-rv-ready', '1');
    a.title = '약 ' + plan.dist + 'm 산책 경로 주변 거리뷰';
  }
  function scheduleRoadview(l) {
    var key = rvKeyOf(l);
    if (rvPlanCache[key] && rvPlanCache[key].url) { applyRoadviewPlan(l, rvPlanCache[key]); return; }
    resolveRoadview(l).then(function (plan) {
      if (!plan) return;
      rvPlanCache[key] = plan;
      if (state.detailId === l.id) applyRoadviewPlan(l, plan);
    });
  }

  function renderDetail(l) {
    var photos = photosOf(l);
    if (state.galleryIdx >= photos.length) state.galleryIdx = 0;
    var idx = state.galleryIdx;
    var fav = state.favs.indexOf(l.id) >= 0;

    var badges = badgeHTML(l, true) + reviewBadgeHTML(l);
    badges += '<span class="badge outline">' + esc(tagText(l)) + '</span>';
    if (l.status === 'done') badges += '<span class="badge done">거래완료</span>';

    var gallery =
      '<div class="gallery">' +
        '<img src="' + esc(photos[idx]) + '" alt="매물 사진 ' + (idx + 1) + '">' +
        (photos.length > 1
          ? '<button type="button" class="gallery-nav prev" data-gal="-1" aria-label="이전 사진">‹</button>' +
            '<button type="button" class="gallery-nav next" data-gal="1" aria-label="다음 사진">›</button>' +
            '<span class="gallery-count">' + (idx + 1) + ' / ' + photos.length + '</span>' +
            '<div class="gallery-thumbs">' + photos.map(function (p, i) {
              return '<img src="' + esc(p) + '" data-goto="' + i + '" class="' + (i === idx ? 'on' : '') + '" alt="">';
            }).join('') + '</div>'
          : '') +
      '</div>';

    var saleBanner = isSale(l) ? '<div class="sale-banner"><span>매매가</span><b>' + esc(saleLong(l.salePrice)) + (num(l.salePrice) > 0 ? '만 원' : '') + '</b></div>' : '';

    var metrics =
      '<div class="metrics">' +
        '<div class="metric"><div class="m-label">보증금</div><div class="m-val">' + comma(l.deposit) + '<em>만</em></div></div>' +
        '<div class="metric"><div class="m-label">월세</div><div class="m-val">' + comma(l.monthly) + '<em>만</em></div></div>' +
        '<div class="metric"><div class="m-label">관리비</div><div class="m-val">' + (num(l.maint) > 0 ? comma(l.maint) + '<em>만</em>' : '없음') + '</div></div>' +
        '<div class="metric"><div class="m-label">권리금</div><div class="m-val' + (num(l.premium) === 0 ? ' noprem' : '') + '">' + (num(l.premium) > 0 ? comma(l.premium) + '<em>만</em>' : '무권리') + '</div></div>' +
      '</div>';

    var specs =
      '<div class="spec-table">' +
        specRow('전용면적', esc(areaBoth(l))) +
        specRow('해당층 / 총층', esc(floorTextFull(l))) +
        specRow('업종', esc(l.industry)) +
        specRow('욕실', num(l.bathrooms) >= 3 ? '3개 이상' : num(l.bathrooms) + '개') +
        specRow('주차', esc(parkingOf(l))) +
        specRow('입주가능일', esc(moveInText(l))) +
        specRow('주소', esc(l.address)) +
        specRow('등록', l.seed ? '예시 매물 (시연용)' : '본인인증 직거래 · ' + esc(fmtDate(l.createdAt))) +
        (num(l.inquiryCount) > 0 ? specRow('받은 문의', '<span class="muted">문의 ' + num(l.inquiryCount) + '건</span>') : '') +
      '</div>';

    var note =
      '<div class="detail-note">상가온은 중개·알선 없이 임대인·임차인이 직접 거래하는 <b>상가 직거래 전용 플랫폼</b>입니다(공인중개사법 제18조의2). 계약 전 등기부등본·건축물대장·시설 상태를 직접 확인하세요.' +
      (l.seed
        ? '<br>※ 이 매물은 서비스 시연용 <b>예시 매물</b>이며 실제 매물·연락처가 아닙니다.'
        : '<br>이 매물은 상가온 <b>공용 서버</b>에 저장된 직거래 매물입니다.' + (num(l.reportCount) > 0 ? ' · 누적 신고 ' + num(l.reportCount) + '건' : '')) +
      '</div>';

    var manage = (!l.seed && !l.isFeatured)
      ? '<div class="detail-manage"><button type="button" class="pin-manage-btn" data-act="pin-manage">🔑 PIN으로 내 매물 관리</button></div>'
      : '';

    $('#detailScroll').innerHTML =
      gallery +
      '<div class="detail-body">' +
        '<div class="badge-row">' + badges + '</div>' +
        '<h2 id="detailTitle">' + esc(l.title) + '</h2>' +
        '<p class="detail-addr">' + esc(l.address) + '</p>' +
        roadviewRowHTML(l) +
        saleBanner + metrics + specs +
        '<h3 class="desc-title">매물 설명</h3>' +
        '<p class="desc-text">' + esc(l.description) + '</p>' +
        note + manage +
      '</div>';

    $('#detailActions').innerHTML =
      '<button type="button" class="icon-act' + (fav ? ' on' : '') + '" data-act="fav" aria-label="찜하기" aria-pressed="' + fav + '"><span class="ic">' + (fav ? '♥' : '♡') + '</span>찜</button>' +
      '<button type="button" class="icon-act" data-act="share" aria-label="공유하기"><span class="ic">↗</span>공유</button>' +
      '<button type="button" class="icon-act report" data-act="report" aria-label="허위매물 신고"><span class="ic">⚠</span>허위신고</button>' +
      '<button type="button" class="btn primary act-contact" data-act="contact">' + esc(contactButtonLabel(l)) + '</button>';
  }

  function openDetail(id) {
    var l = findListing(id);
    if (!l) return;
    state.detailId = id;
    state.galleryIdx = 0;
    hidePreview();
    renderDetail(l);
    openOverlay('detailOverlay');
    var sc = $('#detailScroll'); if (sc) sc.scrollTop = 0;
    scheduleRoadview(l);
    try {
      var u = new URL(location.href);
      u.searchParams.set('id', id);
      history.replaceState(null, '', u.pathname + '?' + u.searchParams.toString() + u.hash);
    } catch (e) {}
  }
  function refreshDetailIfOpen(id) {
    if (state.detailId === id && $('#detailOverlay') && !$('#detailOverlay').hidden) {
      var l = findListing(id);
      if (l) renderDetail(l);
    }
  }

  /* ===================== favorites ===================== */
  function updateFavUI() {
    var c = $('#favCount');
    if (c) c.textContent = state.favs.length;
  }
  function toggleFav(id) {
    var i = state.favs.indexOf(id);
    var on;
    if (i >= 0) { state.favs.splice(i, 1); on = false; toast('찜을 해제했어요'); }
    else { state.favs.push(id); on = true; toast('찜한 매물에 추가했어요'); }
    writeJSON(K.favs, state.favs);
    updateFavUI();
    var hb = document.querySelector('.card[data-id="' + escSel(id) + '"] .heart');
    if (hb) { hb.classList.toggle('on', on); hb.setAttribute('aria-pressed', String(on)); }
    if (state.detailId === id) {
      var b = $('#detailActions [data-act="fav"]');
      if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); var ic = b.querySelector('.ic'); if (ic) ic.textContent = on ? '♥' : '♡'; }
    }
    if (!$('#mapPreview').hidden && state.selectedId === id) showPreview(id);
    if (!$('#myOverlay').hidden) renderMyDrawer(myTab);
  }

  /* ===================== share ===================== */
  function shareListing(l) {
    var url = location.origin + location.pathname + '?id=' + encodeURIComponent(l.id);
    if (navigator.share) {
      navigator.share({ title: l.title + ' · 상가온', text: '[상가온] ' + l.title, url: url }).catch(function () {});
      return;
    }
    copyText(url, '링크를 복사했어요');
  }
  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, function () { window.prompt('아래 내용을 복사하세요', text); });
    } else {
      window.prompt('아래 내용을 복사하세요', text);
    }
  }

  /* ===================== contact & inquiry modal ===================== */
  function openContact(l) {
    state.contactListingId = l.id;
    var isSeed = !!l.seed;
    var hasPhone = !!l.phone;
    var numStr = String(l.phone || '');
    var ansim = phoneIsAnsim(l);
    var phoneLabel = isSeed ? '안심번호 (예시)' : (ansim ? '안심번호' : '등록자 연락처');
    var phoneNote = isSeed ? '예시 매물의 안심번호입니다 · 실제로 연결되지 않습니다.'
      : (ansim ? '개인 휴대폰 번호 대신 안심번호로 연결됩니다.' : '등록자가 공개한 연락처입니다.');

    var phoneBox = hasPhone
      ? '<div class="phone-box">' +
          '<div class="pb-label">' + phoneLabel + '</div>' +
          '<div class="pb-num" id="contactNumber">' + esc(numStr) + '</div>' +
          '<div class="pb-note">' + phoneNote + '</div>' +
          '<div class="phone-actions">' +
            '<button type="button" class="btn ghost" data-act="copy-phone">번호 복사</button>' +
            '<a class="btn primary" href="tel:' + esc(numStr.replace(/[^0-9+]/g, '')) + '">전화 걸기</a>' +
          '</div>' +
        '</div>'
      : '<div class="no-phone-note">이 매물은 전화번호를 공개하지 않고 <b>문의 접수</b>로만 연락을 받습니다.</div>';

    var divider = hasPhone ? '<div class="section-divider">또는 문의 남기기</div>' : '<div class="section-divider">직거래 문의 남기기</div>';

    var modal = $('#contactModal');
    modal.innerHTML =
      '<button type="button" class="modal-x" data-close="contactOverlay" aria-label="닫기">✕</button>' +
      '<h3>직거래 문의</h3>' +
      '<p class="sm-sub">' + esc(l.title) + '</p>' +
      phoneBox + divider +
      '<form id="inquiryForm" novalidate>' +
        '<div class="form-row two">' +
          '<label class="field"><span>이름</span><input id="inqName" type="text" placeholder="홍길동" maxlength="30"></label>' +
          '<label class="field"><span>연락처</span><input id="inqPhone" type="tel" inputmode="numeric" placeholder="010-0000-0000" maxlength="13"></label>' +
        '</div>' +
        '<label class="field"><span>문의 내용</span><textarea id="inqMsg" rows="3" maxlength="500" placeholder="예: 현장 방문 가능한 시간대가 궁금합니다."></textarea></label>' +
        '<p class="form-error" id="inqError" role="alert"></p>' +
        '<button type="submit" class="btn primary block" id="btnInqSubmit">문의 접수</button>' +
        '<p class="mvp-note">' + (isSeed
          ? '예시 매물입니다 — 문의는 실제로 전송되지 않고 이 브라우저에만 저장됩니다.'
          : '문의 내용은 상가온 공용 서버에 접수됩니다. 등록자가 확인 후 연락드립니다.') + '</p>' +
      '</form>';
    openOverlay('contactOverlay');
  }

  function submitInquiry() {
    var l = findListing(state.contactListingId);
    if (!l) return;
    var name = $('#inqName').value.trim();
    var phone = $('#inqPhone').value.trim();
    var msg = $('#inqMsg').value.trim();
    var err = $('#inqError');
    err.textContent = '';
    if (name.length < 2) { err.textContent = '이름을 2자 이상 입력해 주세요.'; return; }
    if (!A.isValidPhone(phone) && !/^0\d{8,10}$/.test(phone.replace(/\D/g, ''))) { err.textContent = '연락처를 정확히 입력해 주세요. (예: 010-1234-5678)'; return; }
    if (msg.length < 2) { err.textContent = '문의 내용을 입력해 주세요.'; return; }

    function saveLocal(idStr, remote) {
      var list = readJSON(K.inquiries, []);
      if (!Array.isArray(list)) list = [];
      list.unshift({
        id: idStr || ('inq-' + Date.now().toString(36)),
        listingId: l.id, listingTitle: l.title,
        name: name, phone: phone, message: msg, remote: !!remote,
        createdAt: new Date().toISOString()
      });
      writeJSON(K.inquiries, list);
    }

    var form = $('#inquiryForm');
    if (l.seed) {
      saveLocal(null, false);
      if (form) form.outerHTML = '<div class="success-box" role="status">예시 매물이라 실제로 전송되지는 않았어요.<br>문의 내용은 이 브라우저에만 저장되었습니다.</div>';
      toast('예시 매물 — 브라우저에만 저장했어요');
      if (!$('#myOverlay').hidden) renderMyDrawer(myTab);
      return;
    }
    var btn = $('#btnInqSubmit');
    if (btn) { btn.disabled = true; btn.textContent = '접수 중…'; }
    API.sendInquiry(l.id, { senderName: name, senderPhone: phone, message: msg }).then(function (res) {
      if (!res.ok) {
        if (btn) { btn.disabled = false; btn.textContent = '문의 접수'; }
        err.textContent = res.error || '문의 접수에 실패했습니다.';
        return;
      }
      saveLocal(res.id, true);
      updateInquiryCount(l.id, num(l.inquiryCount) + 1);
      if (form) form.outerHTML = '<div class="success-box" role="status">문의가 접수되었어요.<br>등록한 임대인·임차인이 확인 후 연락드립니다.</div>';
      toast('문의가 접수되었어요');
      if (!$('#myOverlay').hidden) renderMyDrawer(myTab);
    });
  }

  /* ===================== report modal ===================== */
  var REPORT_REASONS = ['허위·과장 매물', '가격·조건 불일치', '중개사 개입 의심', '중복 게시', '기타'];
  function openReport(l) {
    state.reportListingId = l.id;
    var modal = $('#reportModal');
    modal.innerHTML =
      '<button type="button" class="modal-x" data-close="reportOverlay" aria-label="닫기">✕</button>' +
      '<h3>허위매물 신고</h3>' +
      '<p class="sm-sub">' + esc(l.title) + '</p>' +
      '<form id="reportForm" novalidate>' +
        '<div class="reason-list">' +
          REPORT_REASONS.map(function (r, i) {
            return '<label class="reason"><input type="radio" name="rptReason" value="' + esc(r) + '"' + (i === 0 ? ' checked' : '') + '><span>' + esc(r) + '</span></label>';
          }).join('') +
        '</div>' +
        '<label class="field"><span>상세 내용 <em>선택</em></span><textarea id="rptNote" rows="3" maxlength="400" placeholder="신고 사유를 구체적으로 적어 주세요."></textarea></label>' +
        '<p class="form-error" id="rptError" role="alert"></p>' +
        '<button type="submit" class="btn primary block" id="btnRptSubmit">신고 접수</button>' +
        '<p class="mvp-note">' + (l.seed
          ? '예시 매물입니다 — 신고는 이 브라우저에만 저장됩니다.'
          : '신고 내용은 상가온 공용 서버에 접수되며, 누적 3건 이상이면 ‘검토 중’으로 표시됩니다.') + '</p>' +
      '</form>';
    var first = modal.querySelector('.reason');
    if (first) first.classList.add('on');
    openOverlay('reportOverlay');
  }
  function submitReport() {
    var l = findListing(state.reportListingId) || findListing(state.detailId);
    if (!l) return;
    var checked = document.querySelector('#reportModal input[name="rptReason"]:checked');
    var reason = checked ? checked.value : '';
    var note = ($('#rptNote') || {}).value || '';
    if (!reason) { $('#rptError').textContent = '신고 사유를 선택해 주세요.'; return; }

    function saveLocal(idStr, remote, reportCount, reviewFlag) {
      var list = readJSON(K.reports, []);
      if (!Array.isArray(list)) list = [];
      list.unshift({
        id: idStr || ('rpt-' + Date.now().toString(36)),
        listingId: l.id, listingTitle: l.title,
        reason: reason, note: note.trim(), remote: !!remote,
        reportCount: reportCount, reviewFlag: reviewFlag,
        createdAt: new Date().toISOString()
      });
      writeJSON(K.reports, list);
    }

    var form = $('#reportForm');
    if (l.seed) {
      saveLocal(null, false);
      if (form) form.outerHTML = '<div class="success-box" role="status">신고가 저장되었어요.<br>(예시 매물 — 이 브라우저에만 저장됩니다.)</div>';
      toast('신고가 접수되었어요');
      if (!$('#myOverlay').hidden) renderMyDrawer(myTab);
      return;
    }
    var btn = $('#btnRptSubmit');
    if (btn) { btn.disabled = true; btn.textContent = '접수 중…'; }
    API.sendReport(l.id, { reason: reason, detail: note.trim() }).then(function (res) {
      if (!res.ok) {
        if (btn) { btn.disabled = false; btn.textContent = '신고 접수'; }
        $('#rptError').textContent = res.error || '신고 접수에 실패했습니다.';
        return;
      }
      l.reportCount = num(res.reportCount);
      l.reviewFlag = num(res.reviewFlag) === 1;
      writeRemoteCache();
      saveLocal(res.id, true, res.reportCount, res.reviewFlag);
      if (form) {
        form.outerHTML = '<div class="success-box" role="status">신고가 접수되었어요. (누적 ' + num(res.reportCount) + '건)' +
          (l.reviewFlag ? '<br>신고가 3건 이상 누적되어 ‘검토 중’으로 표시됩니다.' : '') + '</div>';
      }
      toast('허위매물 신고가 접수되었어요');
      applyFilters();
      renderDetail(l);
      if (!$('#myOverlay').hidden) renderMyDrawer(myTab);
    });
  }

  /* ===================== auth (STEP 1) ===================== */
  var authMethod = 'pass';
  var authReq = null;
  var otpTimerId = null;
  var lastAuthProfile = null;

  function buildMethodGrid() {
    var html = A.methods.map(function (m) {
      return '<label class="method' + (m.id === authMethod ? ' on' : '') + '" data-method="' + m.id + '">' +
        '<input type="radio" name="authMethod" value="' + m.id + '"' + (m.id === authMethod ? ' checked' : '') + '>' +
        '<span class="m-mark" style="background:' + m.color + ';color:' + m.fg + '">' + esc(m.mark) + '</span>' +
        '<span class="m-name">' + esc(m.name) + '</span>' +
      '</label>';
    }).join('');
    $('#methodGrid').innerHTML = html;
    var sel = $('#authCarrier');
    sel.innerHTML = '<option value="">통신사 선택</option>' + A.carriers.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('');
  }
  function syncCarrierField() {
    var m = A.methods.filter(function (x) { return x.id === authMethod; })[0] || A.methods[0];
    $('#carrierField').hidden = !m.needsCarrier;
  }
  function openAuthModal() {
    $('#authError').textContent = '';
    $('#otpError').textContent = '';
    $('#authForm').hidden = false;
    $('#otpForm').hidden = true;
    clearInterval(otpTimerId); otpTimerId = null;
    authReq = null;
    syncCarrierField();
    openOverlay('authOverlay');
    setTimeout(function () { var n = $('#authName'); if (n) n.focus(); }, 60);
  }
  function startOtpTimer(expiresAt) {
    clearInterval(otpTimerId);
    function tick() {
      var left = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
      var el = $('#otpTimer');
      if (!el) return;
      el.textContent = left > 0 ? pad2(Math.floor(left / 60)) + ':' + pad2(left % 60) : '시간 만료';
      if (left <= 0) { clearInterval(otpTimerId); otpTimerId = null; }
    }
    tick();
    otpTimerId = setInterval(tick, 1000);
  }
  function requestAuthCode(profile) {
    var btn = $('#btnRequestCode');
    btn.disabled = true;
    btn.textContent = '요청 중…';
    A.requestCode(profile).then(function (res) {
      btn.disabled = false;
      btn.textContent = '인증번호 받기';
      if (!res.ok) { $('#authError').textContent = res.error || '인증 요청에 실패했습니다.'; return; }
      authReq = res;
      lastAuthProfile = profile;
      $('#authError').textContent = '';
      $('#authForm').hidden = true;
      $('#otpForm').hidden = false;
      $('#otpTarget').textContent = A.maskPhone(profile.phone);
      $('#otpInput').value = '';
      $('#otpError').textContent = '';
      var hint = $('#demoHint');
      if (res.demoCode) {
        hint.hidden = false;
        hint.innerHTML = '테스트 인증 모드 · 인증번호는 <b>' + esc(res.demoCode) + '</b> 입니다.';
      } else {
        hint.hidden = true;
      }
      startOtpTimer(res.expiresAt);
      setTimeout(function () { var o = $('#otpInput'); if (o) o.focus(); }, 60);
    });
  }
  function updateAuthUI() {
    var s = A.getSession();
    var chip = $('#authChip');
    if (s) {
      chip.hidden = false;
      chip.innerHTML = '<span class="dot" aria-hidden="true"></span>' + esc(s.nameMasked) + '님 인증됨<button type="button" id="btnLogout" aria-label="로그아웃">로그아웃</button>';
    } else {
      chip.hidden = true;
      chip.innerHTML = '';
    }
  }

  /* ===================== register (STEP 2) ===================== */
  var regEditingId = null; // (레거시 호환용 — API 는 별도 간편 수정 모달 사용)
  var regPhotos = [];
  var regDeal = '신규임대';
  var regAreaUnit = '㎡';
  var regPick = null;
  var regSubmitting = false;

  function buildRegSelects() {
    $('#regRegistrant').innerHTML = ['임대인 본인', '기존 임차인'].map(function (v) { return '<option value="' + v + '">' + v + '</option>'; }).join('');
    $('#regIndustry').innerHTML = D.INDUSTRIES.map(function (v) { return '<option value="' + esc(v) + '">' + esc(v) + '</option>'; }).join('');
    var floors = [{ v: -1, l: '지하 1층' }, { v: 1, l: '1층' }, { v: 2, l: '2층' }, { v: 3, l: '3층' }, { v: 4, l: '4층' }, { v: 5, l: '5층' }, { v: 6, l: '6층 이상' }];
    $('#regFloor').innerHTML = floors.map(function (f) { return '<option value="' + f.v + '">' + f.l + '</option>'; }).join('');
    $('#regDeal').innerHTML = D.DEAL_TYPES.map(function (t) {
      return '<button type="button" data-deal="' + esc(t) + '" class="' + (t === regDeal ? 'on' : '') + '">' + esc(t) + '</button>';
    }).join('');
    $('#districtPresets').innerHTML = D.DISTRICTS.map(function (d, i) {
      return '<button type="button" class="preset" data-idx="' + i + '">' + esc(d.label || d.name || d.dong) + '</button>';
    }).join('');
  }

  function updateRegDealUI(syncRegistrant) {
    $$('#regDeal button').forEach(function (b) { b.classList.toggle('on', b.dataset.deal === regDeal); });
    var sale = regDeal === '매매';
    // 매매: 매매가 입력칸을 보이고, 보증금·월세·관리비·권리금 입력줄은 숨겨(선택→0 저장)
    $('#salePriceField').hidden = !sale;
    var rentRow = $('#regRentRow'); if (rentRow) rentRow.hidden = sale;
    var npw = $('#regNoPremiumWrap'); if (npw) npw.hidden = sale;
    if (syncRegistrant) $('#regRegistrant').value = D.REGISTRANT_BY_DEAL[regDeal] || '임대인 본인';
    $('#regPremium').disabled = sale || $('#regNoPremium').checked;
    if (sale) renderSalePriceConv();
  }
  function renderSalePriceConv() {
    var el = $('#regSalePriceConv');
    if (!el) return;
    var v = toNum(($('#regSalePrice') || {}).value);
    el.textContent = v > 0
      ? comma(v) + ' → ' + saleWonText(v)
      : '금액을 입력하세요 (만원 단위) · 예: 85000 → 8억 5,000만 원';
  }
  function renderAreaConv() {
    var v = parseFloat($('#regArea').value);
    var el = $('#regAreaConv');
    if (!isFinite(v) || v <= 0) { el.textContent = '전용면적을 입력하세요'; return; }
    if (regAreaUnit === '㎡') el.textContent = '약 ' + fmtNum1(v / PYEONG) + '평';
    else el.textContent = '약 ' + fmtNum1(v * PYEONG) + '㎡';
  }
  function renderRegPhotos() {
    var el = $('#regPhotoPreviews');
    el.innerHTML = regPhotos.map(function (p, i) {
      return '<div class="pp"><img src="' + esc(p) + '" alt="첨부 사진 ' + (i + 1) + '"><button type="button" data-remove-photo="' + i + '" aria-label="사진 삭제">✕</button></div>';
    }).join('');
  }
  function updatePickCoords() {
    var el = $('#pickCoords');
    if (!el) return;
    el.textContent = regPick ? regPick.lat.toFixed(4) + ', ' + regPick.lng.toFixed(4) + ' (지정됨)' : '위치 미지정 (지도를 클릭하세요)';
  }
  function initPickMap() {
    if (!window.L) return;
    if (!pickMap) {
      pickMap = L.map('pickMap', { zoomControl: false, scrollWheelZoom: false, attributionControl: false, minZoom: 8, maxZoom: 19 });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(pickMap);
      pickMap.on('click', function (e) {
        regPick = { lat: e.latlng.lat, lng: e.latlng.lng };
        setPickMarker();
        updatePickCoords();
        $$('.preset').forEach(function (p) { p.classList.remove('on'); });
      });
    }
    pickMap.invalidateSize();
    if (regPick) {
      pickMap.setView([regPick.lat, regPick.lng], 16);
      setPickMarker();
    } else {
      // 기본 보기: 서울 전역 (등록할 위치를 미니맵에서 고른다)
      pickMap.fitBounds(L.latLngBounds(D.SEOUL_BOUNDS[0], D.SEOUL_BOUNDS[1]), { padding: [4, 4], animate: false });
      if (pickMarker) { pickMap.removeLayer(pickMarker); pickMarker = null; }
    }
  }
  function setPickMarker() {
    if (!pickMap || !regPick) return;
    var icon = L.divIcon({ className: 'pin-wrap', html: '<div class="pin selected">선택 위치</div>', iconSize: [0, 0], iconAnchor: [0, 0] });
    if (pickMarker) { pickMarker.setLatLng([regPick.lat, regPick.lng]); pickMarker.setIcon(icon); }
    else { pickMarker = L.marker([regPick.lat, regPick.lng], { icon: icon, keyboard: false }).addTo(pickMap); }
  }
  function compressImage(file, maxSide, quality) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        var scale = Math.min(1, maxSide / Math.max(w, h));
        var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
        var c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        URL.revokeObjectURL(url);
        try { resolve(c.toDataURL('image/jpeg', quality)); } catch (e) { reject(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image_load_failed')); };
      img.src = url;
    });
  }
  /* API 한도: 사진 1장당 디코딩 180KB 이하 — 여유 있게 165KB 이하가 될 때까지 단계적으로 압축 */
  function compressToLimit(file) {
    var attempts = [
      { maxSide: 800, q: 0.72 },
      { maxSide: 800, q: 0.6 },
      { maxSide: 720, q: 0.52 },
      { maxSide: 640, q: 0.46 },
      { maxSide: 560, q: 0.4 },
      { maxSide: 480, q: 0.36 }
    ];
    var i = 0;
    function next() {
      var a = attempts[i++];
      return compressImage(file, a.maxSide, a.q).then(function (data) {
        if (dataUrlBytes(data) <= 165 * 1024 || i >= attempts.length) return data;
        return next();
      });
    }
    return next();
  }

  /* ----- STEP 2 주소 검색 (전국 주소·역명 自動완성 + 미니맵 핀 이동) ----- */
  var regAddr = { items: [], token: 0, timer: null, active: -1 };
  function hideRegAddrSuggest() {
    var el = $('#regAddrSuggest');
    if (el) { el.hidden = true; el.innerHTML = ''; }
    regAddr.items = [];
    regAddr.active = -1;
  }
  function renderRegAddrSuggest(loading) {
    var el = $('#regAddrSuggest');
    if (!el) return;
    if (loading) {
      el.innerHTML = '<div class="ss-empty">전국 주소·역명을 찾는 중…</div>';
      el.hidden = false;
      return;
    }
    var items = regAddr.items || [];
    if (!items.length) {
      el.innerHTML = '<div class="ss-empty">검색 결과가 없어요 · 주소를 직접 입력하거나 지도를 클릭해 위치를 지정하세요</div>';
      el.hidden = false;
      return;
    }
    el.innerHTML = items.map(function (it, i) {
      var sub = it.address || it.roadAddress || '';
      return '<button type="button" class="ss-item' + (regAddr.active === i ? ' active' : '') + '" role="option" data-addr-idx="' + i + '">' +
        '<span class="ss-ic" aria-hidden="true">' + (it.kind === 'address' ? '🏢' : '📍') + '</span>' +
        '<span class="ss-txt"><b>' + esc(it.name) + '</b>' + (sub && sub !== it.name ? '<small>' + esc(sub) + '</small>' : '') + '</span>' +
        '<span class="ss-kind">' + suggestKindLabel(it) + '</span>' +
      '</button>';
    }).join('');
    el.hidden = false;
  }
  function runRegAddrSearch(q, force) {
    q = String(q || '').trim();
    var el = $('#regAddrSuggest');
    if (!el) return;
    if (q.length < 2) {
      if (force) {
        el.innerHTML = '<div class="ss-empty">주소나 역명을 2자 이상 입력해 주세요 (예: 부산 서면역, 홍대입구역)</div>';
        el.hidden = false;
      } else hideRegAddrSuggest();
      return;
    }
    var my = ++regAddr.token;
    renderRegAddrSuggest(true);
    geoLookup(q).then(function (res) {
      if (my !== regAddr.token) return;
      var ov = $('#regOverlay');
      if (ov && ov.hidden) return;
      regAddr.items = (res || []).slice(0, 7);
      regAddr.active = -1;
      renderRegAddrSuggest(false);
    });
  }
  function pickRegAddress(item) {
    if (!item) return;
    var addr = item.roadAddress || item.address || item.name;
    var inp = $('#regAddress');
    if (inp) inp.value = addr;
    regPick = { lat: item.lat, lng: item.lng };
    $$('.preset').forEach(function (p) { p.classList.remove('on'); });
    // 가까운 프리셋(1km 이내)이 있으면 해당 칩 강조
    var bestI = -1, bestD = 1000;
    D.DISTRICTS.forEach(function (d, i) {
      var dd = haversineM(regPick, d);
      if (dd < bestD) { bestD = dd; bestI = i; }
    });
    if (bestI >= 0) {
      var chip = document.querySelector('#districtPresets .preset[data-idx="' + bestI + '"]');
      if (chip) chip.classList.add('on');
    }
    updatePickCoords();
    hideRegAddrSuggest();
    if (pickMap) {
      pickMap.invalidateSize();
      setPickMarker();
      pickMap.setView([item.lat, item.lng], 16, { animate: true });
    }
    if (regAddr.timer) { clearTimeout(regAddr.timer); regAddr.timer = null; }
    toast('선택한 위치로 지도를 이동했습니다');
  }

  function openRegModal() {
    if (!A.isVerified()) { openAuthModal(); return; }
    var s = A.getSession();
    regEditingId = null;
    regPhotos = [];
    regAreaUnit = '㎡';
    regPick = null;
    regSubmitting = false;
    $('#regError').textContent = '';

    $('#regForm').reset();
    $('#regMoveNow').checked = true;
    $('#regMoveDate').disabled = true;
    $('#regMoveDate').value = '';
    $('#regNoPremium').checked = false;
    $('#regPremium').disabled = false;
    $('#regTotalFloors').value = '5';
    $('#regBath').value = '1';
    $('#regParking').value = '0';
    $('#regIndustry').value = D.INDUSTRIES[0];
    $('#regFloor').value = '1';
    regDeal = '신규임대';
    if ($('#regSalePrice')) $('#regSalePrice').value = '';
    $('#regRegistrant').value = D.REGISTRANT_BY_DEAL[regDeal];
    var rc = document.querySelector('input[name="regContact"][value="inquiry"]');
    if (rc) rc.checked = true;
    $$('.radio-card').forEach(function (c) { c.classList.toggle('on', c.querySelector('input').checked); });
    $$('#regAreaUnit button').forEach(function (x) { x.classList.toggle('active', x.dataset.unit === '㎡'); });
    $$('.preset').forEach(function (p) { p.classList.remove('on'); });
    hideRegAddrSuggest();

    $('#regTitle').textContent = '상가 매물 등록';
    $('#regSub').textContent = s.nameMasked + '님 본인인증 완료 · 등록 즉시 공용 서버에 저장되어 모든 사용자에게 표시됩니다.';
    $('#btnRegSubmit').textContent = '매물 등록';
    updateRegDealUI(false);
    renderRegPhotos();
    renderAreaConv();
    updatePickCoords();
    $('.reg-body').scrollTop = 0;
    openOverlay('regOverlay');
    setTimeout(initPickMap, 80);
  }

  function regFail(msg) {
    var el = $('#regError');
    el.textContent = msg;
    if (el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function submitRegistration() {
    if (regSubmitting) return;
    var err = $('#regError');
    err.textContent = '';
    if (!A.isVerified()) {
      regFail('본인인증이 만료되었습니다. 다시 본인인증을 받아 주세요.');
      return;
    }
    var s = A.getSession();
    var title = $('#regTitleInput').value.trim();
    var address = $('#regAddress').value.trim();
    var deposit = toNum($('#regDeposit').value);
    var monthly = toNum($('#regMonthly').value);
    var maint = toNum($('#regMaint').value);
    var noPrem = $('#regNoPremium').checked;
    var premium = noPrem ? 0 : toNum($('#regPremium').value);
    var salePrice = regDeal === '매매' ? toNum($('#regSalePrice').value) : 0;
    if (regDeal === '매매') { deposit = 0; monthly = 0; maint = 0; premium = 0; }
    var areaInput = parseFloat($('#regArea').value);
    var areaM2 = regAreaUnit === '평' ? areaInput * PYEONG : areaInput;
    var floor = parseInt($('#regFloor').value, 10);
    var totalFloors = Math.round(toNum($('#regTotalFloors').value));
    var bathrooms = parseInt($('#regBath').value, 10) || 1;
    var parking = parseInt($('#regParking').value, 10) || 0;
    var moveNow = $('#regMoveNow').checked;
    var moveDate = $('#regMoveDate').value;
    var desc = $('#regDesc').value.trim();
    var contactEl = document.querySelector('input[name="regContact"]:checked');
    var contactMode = contactEl ? contactEl.value : 'inquiry';
    var pin = String($('#regPin').value || '').trim();

    if (title.length < 2) return regFail('한 줄 제목을 입력해 주세요.');
    if (!address) return regFail('주소를 입력해 주세요.');
    if (!regPick) return regFail('지도를 클릭해 매물 위치를 지정해 주세요.');
    if (regDeal !== '매매' && !(deposit > 0) && !(monthly > 0)) return regFail('보증금 또는 월세를 입력해 주세요.');
    if (regDeal === '매매' && !(salePrice > 0)) return regFail('매매가(만원)를 입력해 주세요.');
    if (!(areaInput > 0)) return regFail('전용면적을 입력해 주세요.');
    if (!isFinite(floor)) return regFail('해당층을 선택해 주세요.');
    if (!(totalFloors >= 1)) return regFail('총층을 1 이상 입력해 주세요.');
    if (floor >= 0 && floor > totalFloors) return regFail('해당층이 총층보다 클 수 없어요.');
    if (!moveNow && !moveDate) return regFail('입주 가능일을 선택하거나 즉시입주를 체크해 주세요.');
    if (desc.length < 2) return regFail('상세 설명을 입력해 주세요.');
    if (!/^\d{4,8}$/.test(pin)) return regFail('관리 비밀번호는 4~8자리 숫자로 입력해 주세요. (다른 기기에서 내 매물을 관리할 때 사용)');

    var parkingStr = parking <= 0 ? '불가' : (parking >= 3 ? '3대 이상' : parking + '대');
    var payload = {
      title: title,
      dealType: regDeal,
      posterType: $('#regRegistrant').value,
      category: $('#regIndustry').value,
      region: detectRegion(address),
      addressDisplay: address,
      lat: Math.round(regPick.lat * 1e6) / 1e6,
      lng: Math.round(regPick.lng * 1e6) / 1e6,
      deposit: Math.round(deposit),
      rent: Math.round(monthly),
      maintenance: Math.round(maint),
      keyMoney: Math.round(premium),
      salePrice: regDeal === '매매' ? Math.round(salePrice) : 0,
      areaSqm: Math.round(areaM2 * 100) / 100,
      floor: floor,
      totalFloors: totalFloors,
      bathrooms: bathrooms,
      parking: parkingStr,
      moveIn: moveNow ? '즉시 입주 가능' : moveDate,
      description: desc,
      contactMode: contactMode,
      photos: regPhotos.slice(0, 6),
      managePin: pin,
      authToken: s.authToken
    };
    if (contactMode === 'phone') payload.safePhone = String(s.phone).replace(/\D/g, '');

    var btn = $('#btnRegSubmit');
    regSubmitting = true;
    btn.disabled = true;
    btn.textContent = '등록 중…';
    function done() { regSubmitting = false; btn.disabled = false; btn.textContent = '매물 등록'; }

    API.createListing(payload).then(function (res) {
      if (!res.ok) {
        done();
        if (res.status === 401 || res.code === 'invalid_auth_token' || res.code === 'auth_required') {
          A.logout();
          updateAuthUI();
          openAuthModal();
          $('#authError').textContent = '본인인증이 만료되었습니다. 인증번호를 다시 받아 주세요.';
          return;
        }
        regFail(res.error || '매물 등록에 실패했습니다.');
        return;
      }
      var listing = normalizeRemote(res.listing || {});
      if (!listing.id && res.id) listing.id = res.id;
      remoteListings = [listing].concat(remoteListings.filter(function (x) { return x.id !== listing.id; }));
      writeRemoteCache();
      upsertRecord({ id: listing.id, ownerToken: res.ownerToken || '', pin: pin, title: listing.title, createdAt: listing.createdAt });
      closeOverlay('regOverlay');
      resetFilterState();
      applyFilters();
      if (map) map.setView([listing.lat, listing.lng], 16, { animate: true });
      state.selectedId = listing.id;
      renderPins(state.filtered || []);
      toast('매물이 등록되었습니다 — 공용 서버에 저장되어 모든 사용자에게 표시됩니다');
      setTimeout(function () { openDetail(listing.id); }, 200);
    });
  }

  /* ===================== 간편 수정 모달 (PATCH 허용 필드) ===================== */
  function openEditModal(id) {
    var l = findListing(id);
    if (!l) { toast('매물을 찾을 수 없습니다'); return; }
    var cred = ownerCredFor(id);
    if (!cred) { openPinModal(id); return; }
    state.editListingId = id;
    var sale = isSale(l);
    var modal = $('#editModal');
    modal.innerHTML =
      '<button type="button" class="modal-x" data-close="editOverlay" aria-label="닫기">✕</button>' +
      '<h3>매물 간편 수정</h3>' +
      '<p class="sm-sub">' + esc(l.title) + '</p>' +
      '<form id="editForm" novalidate>' +
        '<label class="field"><span>한 줄 제목</span><input id="editTitle" type="text" maxlength="120" value="' + esc(l.title) + '"></label>' +
        (sale
          ? '<div id="editSalePriceField"><label class="field"><span>매매가 <em>만원</em></span><input id="editSalePrice" type="number" inputmode="numeric" min="0" step="100" value="' + num(l.salePrice) + '"></label>' +
            '<div class="field-hint sale-conv" id="editSalePriceConv">' + esc(saleWonText(l.salePrice)) + '</div></div>'
          : '') +
        '<div class="form-row four">' +
          '<label class="field"><span>' + (sale ? '보증금 <em>선택</em>' : '보증금 <em>만원</em>') + '</span><input id="editDeposit" type="number" min="0" step="100" value="' + num(l.deposit) + '"></label>' +
          '<label class="field"><span>' + (sale ? '월세 <em>선택</em>' : '월세 <em>만원</em>') + '</span><input id="editRent" type="number" min="0" step="10" value="' + num(l.monthly) + '"></label>' +
          '<label class="field"><span>관리비 <em>만원</em></span><input id="editMaint" type="number" min="0" step="1" value="' + num(l.maint) + '"></label>' +
          '<label class="field"><span>권리금 <em>만원</em></span><input id="editKeyMoney" type="number" min="0" step="100" value="' + num(l.premium) + '"></label>' +
        '</div>' +
        '<label class="field"><span>입주 가능일</span><input id="editMoveIn" type="text" maxlength="60" value="' + esc(String(l.moveIn || '')) + '" placeholder="예: 즉시 입주 가능 / 2027-03-01"></label>' +
        '<label class="field"><span>상세 설명</span><textarea id="editDesc" rows="4" maxlength="5000">' + esc(l.description || '') + '</textarea></label>' +
        '<p class="form-error" id="editError" role="alert"></p>' +
        '<button type="submit" class="btn primary block" id="btnEditSubmit">수정 저장</button>' +
        '<p class="mvp-note">제목·가격·입주일·설명을 수정할 수 있습니다. (사진·주소·면적 변경은 삭제 후 재등록)</p>' +
      '</form>';
    openOverlay('editOverlay');
  }
  function submitEdit() {
    var id = state.editListingId;
    var l = findListing(id);
    var cred = ownerCredFor(id);
    if (!l || !cred) return;
    var err = $('#editError');
    err.textContent = '';
    var title = $('#editTitle').value.trim();
    if (title.length < 2) { err.textContent = '제목을 입력해 주세요.'; return; }
    var body = {
      title: title,
      deposit: Math.round(toNum($('#editDeposit').value)),
      rent: Math.round(toNum($('#editRent').value)),
      maintenance: Math.round(toNum($('#editMaint').value)),
      keyMoney: Math.round(toNum($('#editKeyMoney').value)),
      moveIn: $('#editMoveIn').value.trim(),
      description: $('#editDesc').value.trim()
    };
    if (isSale(l)) {
      var sp = toNum(($('#editSalePrice') || {}).value);
      if (!(sp > 0)) { err.textContent = '매매가(만원)를 입력해 주세요.'; return; }
      body.salePrice = Math.round(sp);
    }
    var btn = $('#btnEditSubmit');
    btn.disabled = true; btn.textContent = '저장 중…';
    API.patchListing(id, body, cred).then(function (res) {
      btn.disabled = false; btn.textContent = '수정 저장';
      if (!res.ok) {
        if (res.status === 403) err.textContent = '관리 권한이 없습니다. PIN이 바뀌었을 수 있어요.';
        else if (res.status === 404) err.textContent = '이미 삭제된 매물입니다.';
        else if (res.code === 'no_updates') err.textContent = '변경된 내용이 없습니다.';
        else err.textContent = res.error || '수정에 실패했습니다.';
        return;
      }
      var updated = normalizeRemote(res.listing);
      remoteListings = remoteListings.map(function (x) { return x.id === updated.id ? updated : x; });
      writeRemoteCache();
      closeOverlay('editOverlay');
      applyFilters();
      refreshDetailIfOpen(id);
      if (!$('#myOverlay').hidden) renderMyDrawer(myTab);
      toast('매물이 수정되었습니다');
    });
  }

  /* ===================== PIN 관리 모달 ===================== */
  function openPinModal(id) {
    var l = findListing(id);
    if (!l) return;
    state.pinListingId = id;
    var done = l.status === 'done';
    var modal = $('#pinModal');
    modal.innerHTML =
      '<button type="button" class="modal-x" data-close="pinOverlay" aria-label="닫기">✕</button>' +
      '<h3>PIN으로 내 매물 관리</h3>' +
      '<p class="sm-sub">' + esc(l.title) + '</p>' +
      '<div class="pin-status">현재 상태 <b>' + (done ? '거래완료' : '판매중') + '</b></div>' +
      '<label class="field"><span>관리 비밀번호 <em>4~8자리 숫자</em></span><input id="pinInput" type="password" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="등록할 때 설정한 PIN"></label>' +
      '<p class="form-error" id="pinError" role="alert"></p>' +
      '<div class="pin-actions">' +
        '<button type="button" class="btn ghost" data-pin-act="toggle">' + (done ? '거래중으로 되돌리기' : '거래완료 표시') + '</button>' +
        '<button type="button" class="btn danger-outline" data-pin-act="delete">매물 삭제</button>' +
      '</div>' +
      '<button type="button" class="btn ghost block pin-inbox-btn" data-pin-act="inbox">📩 받은 문의 보기</button>' +
      '<p class="mvp-note">등록할 때 설정한 관리 비밀번호로 어느 폰·PC에서나 이 매물을 관리할 수 있습니다.</p>';
    openOverlay('pinOverlay');
    setTimeout(function () { var p = $('#pinInput'); if (p) p.focus(); }, 60);
  }
  function removeRemoteListing(id) {
    remoteListings = remoteListings.filter(function (x) { return x.id !== id; });
    writeRemoteCache();
    removeRecord(id);
    if (pinMap[id]) { delete pinMap[id]; writeJSON(K.pins, pinMap); }
    var fi = state.favs.indexOf(id); if (fi >= 0) { state.favs.splice(fi, 1); writeJSON(K.favs, state.favs); updateFavUI(); }
    if (state.selectedId === id) state.selectedId = null;
    applyFilters();
  }
  function performPinAction(act) {
    var id = state.pinListingId;
    var l = findListing(id);
    if (!l) return;
    var err = $('#pinError');
    err.textContent = '';
    var pin = String($('#pinInput').value || '').trim();
    if (!/^\d{4,8}$/.test(pin)) { err.textContent = '관리 비밀번호 4~8자리 숫자를 입력해 주세요.'; return; }
    var cred = { managePin: pin };
    if (act === 'inbox') {
      API.getInquiries(id, cred).then(function (res) {
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) err.textContent = 'PIN이 일치하지 않습니다.';
          else if (res.status === 404) err.textContent = '이미 삭제된 매물입니다.';
          else err.textContent = res.error || '문의를 불러오지 못했습니다.';
          return;
        }
        pinMap[id] = pin; writeJSON(K.pins, pinMap);
        upsertRecord({ id: id, pin: pin, title: l.title, createdAt: l.createdAt });
        updateInquiryCount(id, res.count);
        openInboxModal(id, cred, res);
      });
      return;
    }
    if (act === 'delete') {
      if (!window.confirm('이 매물을 삭제할까요?\n삭제한 매물은 목록에서 사라집니다.')) return;
      API.deleteListing(id, cred).then(function (res) {
        if (!res.ok) {
          if (res.status === 403) err.textContent = 'PIN이 일치하지 않습니다.';
          else if (res.status === 404) err.textContent = '이미 삭제된 매물입니다.';
          else err.textContent = res.error || '삭제에 실패했습니다.';
          return;
        }
        closeOverlay('pinOverlay');
        closeOverlay('detailOverlay');
        removeRemoteListing(id);
        if (!$('#myOverlay').hidden) renderMyDrawer(myTab);
        toast('매물이 삭제되었습니다');
      });
      return;
    }
    // toggle
    var target = l.status === 'done' ? 'active' : 'done';
    API.patchListing(id, { status: target }, cred).then(function (res) {
      if (!res.ok) {
        if (res.status === 403) err.textContent = 'PIN이 일치하지 않습니다.';
        else if (res.status === 404) err.textContent = '이미 삭제된 매물입니다.';
        else err.textContent = res.error || '변경에 실패했습니다.';
        return;
      }
      var updated = normalizeRemote(res.listing);
      remoteListings = remoteListings.map(function (x) { return x.id === updated.id ? updated : x; });
      writeRemoteCache();
      pinMap[id] = pin; writeJSON(K.pins, pinMap);
      upsertRecord({ id: id, pin: pin, title: updated.title, createdAt: updated.createdAt });
      closeOverlay('pinOverlay');
      applyFilters();
      refreshDetailIfOpen(id);
      if (!$('#myOverlay').hidden) renderMyDrawer(myTab);
      toast(target === 'done' ? '거래완료로 표시했어요' : '다시 거래중으로 표시했어요');
    });
  }

  /* ===================== 받은 문의함 (등록자 전용) ===================== */
  function updateInquiryCount(id, count) {
    var n = Math.max(0, num(count));
    var changed = false;
    remoteListings = remoteListings.map(function (x) {
      if (x.id === id) { x.inquiryCount = n; changed = true; }
      return x;
    });
    if (changed) writeRemoteCache();
    refreshDetailIfOpen(id);
    if (!$('#myOverlay').hidden) renderMyDrawer(myTab);
  }
  function inboxHeaderHTML(l, count) {
    return '<button type="button" class="modal-x" data-close="inboxOverlay" aria-label="닫기">✕</button>' +
      '<h3 id="inboxTitle">📩 받은 문의함' + (count != null ? ' <span class="inbox-count">' + num(count) + '건</span>' : '') + '</h3>' +
      '<p class="sm-sub">' + esc(l ? l.title : '') + '</p>';
  }
  function renderInbox(l, res) {
    var modal = $('#inboxModal');
    if (!modal) return;
    var list = (res && res.inquiries) || [];
    var body;
    if (!list.length) {
      body = '<div class="inbox-empty">아직 받은 문의가 없어요.<br>문의가 접수되면 이곳에서 바로 확인하고 연락할 수 있어요.</div>';
    } else {
      body = list.map(function (q) {
        var tel = String(q.senderPhone || '').replace(/[^0-9+]/g, '');
        return '<div class="inquiry-card">' +
          '<div class="iq-head"><b>' + esc(q.senderName) + '</b><span class="iq-time">' + esc(fmtDateTime(q.createdAt)) + '</span></div>' +
          '<div class="iq-phone">' +
            '<a class="iq-tel" href="tel:' + esc(tel) + '">' + esc(q.senderPhone) + '</a>' +
            '<button type="button" class="mini-btn" data-inq-copy="' + esc(q.senderPhone) + '">번호 복사</button>' +
            '<a class="mini-btn orange" href="tel:' + esc(tel) + '">전화 걸기</a>' +
          '</div>' +
          '<p class="iq-msg">' + esc(q.message) + '</p>' +
        '</div>';
      }).join('');
    }
    modal.innerHTML =
      inboxHeaderHTML(l, list.length) +
      '<div class="inbox-list">' + body + '</div>' +
      '<div class="inbox-foot"><button type="button" class="btn ghost sm" data-inbox-act="refresh">새로고침</button></div>' +
      '<p class="mvp-note">받은 문의는 등록자만 볼 수 있습니다. 방문자의 이름·연락처는 공개되지 않습니다.</p>';
  }
  function loadInbox(id) {
    var cred = state.inboxCred || ownerCredFor(id);
    var modal = $('#inboxModal');
    var l = findListing(id);
    if (!modal || !l) return;
    modal.innerHTML = inboxHeaderHTML(l, null) + '<div class="inbox-loading">불러오는 중…</div>';
    if (!cred) {
      modal.innerHTML = inboxHeaderHTML(l, null) + '<div class="inbox-error">관리 권한이 필요합니다. PIN을 확인해 주세요.</div>';
      return;
    }
    API.getInquiries(id, cred).then(function (res) {
      if (!res.ok) {
        if (state.inboxListingId !== id) return;
        var msg;
        if (res.status === 401 || res.status === 403) msg = '관리 권한이 없습니다. PIN을 확인해 주세요.';
        else if (res.status === 404) msg = '이미 삭제된 매물입니다.';
        else msg = res.error || '문의를 불러오지 못했습니다.';
        $('#inboxModal').innerHTML = inboxHeaderHTML(l, null) + '<div class="inbox-error">' + esc(msg) + '</div>';
        return;
      }
      updateInquiryCount(id, res.count);
      if (state.inboxListingId !== id) return;
      renderInbox(findListing(id) || l, res);
    });
  }
  function openInboxModal(id, cred, preloaded) {
    var l = findListing(id);
    if (!l) { toast('매물을 찾을 수 없습니다'); return; }
    if (!cred) cred = ownerCredFor(id);
    if (!cred) { closeOverlay('myOverlay'); openPinModal(id); return; }
    state.inboxListingId = id;
    state.inboxCred = cred;
    openOverlay('inboxOverlay');
    if (preloaded) { renderInbox(l, preloaded); return; }
    loadInbox(id);
  }

  /* ===================== 광고·요금 안내 (비중개 · 단순 광고 이용료) ===================== */
  var PRICING_PRODUCTS = [
    { key: 'free',   name: '일반 직거래 등록',                 meta: '1건 · 30일',              price: '무료' },
    { key: 'boost',  name: '끌어올리기',                     meta: '상단 1회 재노출',         price: '4,900원' },
    { key: 'pin',    name: '급매·추천 강조핀',                meta: '30일 · 지도 강조',        price: '29,000원', badge: '인기·추천' },
    { key: 'top',    name: '동·역 최상단 스페셜',              meta: '30일 · 해당 동·역 맨 위',   price: '99,000원' },
    { key: 'multi',  name: '2건 이상 추가 등록',              meta: '임대인·다점포',           price: '건당 19,900원' },
    { key: 'banner', name: '협력 인테리어·설비·포스 배너',     meta: '지역별',                  price: '월 150,000원' }
  ];
  function openPricingModal(focusKey) {
    var modal = $('#pricingModal');
    if (!modal) return;
    var rows = PRICING_PRODUCTS.map(function (p) {
      return '<div class="price-card' + (p.badge ? ' is-pop' : '') + (focusKey && p.key === focusKey ? ' is-focus' : '') + '">' +
        '<div class="pc-main">' +
          '<div class="pc-name">' + esc(p.name) + (p.badge ? ' <span class="badge promo">' + esc(p.badge) + '</span>' : '') + '</div>' +
          '<div class="pc-meta">' + esc(p.meta) + '</div>' +
        '</div>' +
        '<div class="pc-price">' + esc(p.price) + '</div>' +
      '</div>';
    }).join('');
    modal.innerHTML =
      '<button type="button" class="modal-x" data-close="pricingOverlay" aria-label="닫기">✕</button>' +
      '<h3 id="pricingTitle">광고·요금</h3>' +
      '<p class="sm-sub">중개수수료 0원 · 단순 광고·노출 이용료만 (부가세 포함 제안가)</p>' +
      '<div class="price-list">' + rows + '</div>' +
      '<a class="btn primary block price-cta" href="mailto:shootjh@gmail.com?subject=' + encodeURIComponent('[상가온] 광고 문의') + '">카드 결제 연동 준비 중 · 사전 문의 (shootjh@gmail.com)</a>' +
      '<p class="pricing-legal">상가온은 거래 성사 수수료·권리금 연동 보수를 받지 않으며, 단순 직거래 광고 공간만 제공합니다.</p>' +
      '<p class="mvp-note">현재 카드 결제는 연결되어 있지 않습니다 — 위 이메일로 문의해 주시면 안내드립니다.</p>';
    openOverlay('pricingOverlay');
  }

  /* ===================== 직거래 이용약관 · 개인정보 처리방침 ===================== */
  var LEGAL_DOCS = {
    privacy: {
      title: '개인정보 처리방침',
      lead: '상가온은 개인정보 보호법 제30조에 따라 개인정보 처리 방침을 아래와 같이 공개합니다.',
      sections: [
        { h: '1. 수집 항목', b: '· 본인인증·등록자: 이름, 휴대폰 번호, 통신사·인증방식, 마스킹 이름, 관리 PIN 해시\n· 매물 정보: 주소·좌표·면적·가격·사진·설명\n· 문의자: 이름, 연락처, 문의 내용\n· 신고: 사유·상세·IP 해시\n※ 현재 본인인증은 테스트 모드(인증번호 123456)로 실제 통신사 전송은 없습니다.' },
        { h: '2. 수집·이용 목적', b: '본인확인, 매물 등록·관리, 직거래 문의 전달, 허위매물 신고 처리 및 스팸 방지.' },
        { h: '3. 보유·이용 기간 및 파기', b: '매물 삭제 요청·목적 달성 시 지체 없이 파기합니다(단, 관계 법령상 보존이 필요한 경우 해당 기간 동안 보관). 전자 파일은 복구 불가능한 방법으로 삭제합니다.' },
        { h: '4. 처리 위탁 / 국외 이전 고지', b: '· Cloudflare, Inc. — Workers·D1 데이터베이스 저장·보안 (글로벌 엣지)\n· GitHub, Inc. — GitHub Pages 정적 웹 호스팅' },
        { h: '5. 위치정보 안내', b: "'내 위치' 버튼은 이용자 단말기(브라우저)에서만 지도 이동에 사용하며, 개인 현재 좌표를 서버로 전송하거나 저장하지 않습니다." },
        { h: '6. 자동 수집 장치(localStorage)', b: '인증 세션·찜·임시 캐시 저장을 위해 브라우저 localStorage 를 사용합니다. 맞춤형 광고 쿠키는 사용하지 않습니다.' },
        { h: '7. 정보주체의 권리 및 개인정보 보호책임자', b: '열람·정정·삭제·처리정지 요청: shootjh@gmail.com\n(개인 휴대폰 번호는 비노출)' }
      ],
      footnote: '시행일 2027-01-02 · 실서비스 유료화 전 최종 법률 검토를 권장합니다.'
    },
    terms: {
      title: '직거래 이용약관',
      lead: '상가온(SANGGA ON) 서비스 이용에 관한 기본 약관입니다.',
      sections: [
        { h: '① 서비스 성격', b: '상가온은 임대인·임차인이 직접 등록하는 상가 직거래 광고판입니다. 공인중개사법상 중개·알선·계약 개입·중개보수 수취를 하지 않습니다.' },
        { h: '② 회원·등록자 의무', b: '실제로 보유·임차한 매물만 등록해야 하며, 허위·과장 매물, 타인 명의 도용, 중개사 가장 게시를 금지합니다.' },
        { h: '③ 신고 및 게시 중단', b: '누적 신고 3건 이상이면 ‘검토 중’으로 표시되며, 허위가 확인되면 삭제됩니다.' },
        { h: '④ 면책 사항', b: '직거래 조건·권리금·시설 인수·계약·대금 지급은 당사자 책임입니다. 계약 전 등기부등본·건축물대장·시설 상태를 직접 확인하시길 권장합니다.' },
        { h: '⑤ 유료 광고 안내', b: '유료 상품은 광고·노출 공간 제공료이며 거래 성사 보수가 아닙니다. 결제·환불 조건은 유료 서비스 개시 시 별도 안내합니다.' }
      ],
      footnote: '시행일 2027-01-02 · 실서비스 유료화 전 최종 법률 검토를 권장합니다.'
    }
  };
  function openLegalModal(kind) {
    var doc = LEGAL_DOCS[kind] || LEGAL_DOCS.terms;
    var modal = $('#legalModal');
    if (!modal) return;
    var secs = doc.sections.map(function (s) {
      return '<section class="legal-sec"><h4>' + esc(s.h) + '</h4><p>' + esc(s.b) + '</p></section>';
    }).join('');
    modal.innerHTML =
      '<button type="button" class="modal-x" data-close="legalOverlay" aria-label="닫기">✕</button>' +
      '<h3 id="legalTitle">' + esc(doc.title) + '</h3>' +
      '<p class="sm-sub">' + esc(doc.lead) + '</p>' +
      '<div class="legal-body">' + secs + '</div>' +
      '<p class="mvp-note legal-foot">' + esc(doc.footnote) + '</p>';
    openOverlay('legalOverlay');
  }

  /* ===================== 내 활동 드로어 ===================== */
  var myTab = 'mine';
  function openMyDrawer(tab) {
    myTab = tab || 'mine';
    renderMyDrawer(myTab);
    openOverlay('myOverlay');
  }
  function mineItemHTML(l, opts) {
    opts = opts || {};
    var done = l.status === 'done';
    var actions = '';
    if (opts.kind === 'fav') {
      actions = '<button type="button" class="mini-btn orange" data-mine="view" data-id="' + esc(l.id) + '">보기</button>' +
                '<button type="button" class="mini-btn" data-mine="unfav" data-id="' + esc(l.id) + '">찜 해제</button>';
    } else {
      var inboxBtn = !l.seed
        ? '<button type="button" class="mini-btn inbox" data-mine="inbox" data-id="' + esc(l.id) + '">📩 받은 문의 ' + num(l.inquiryCount) + '건</button>' +
          '<button type="button" class="mini-btn promo" data-mine="promo" data-id="' + esc(l.id) + '">강조핀·끌어올리기</button>'
        : '';
      actions = inboxBtn +
                '<button type="button" class="mini-btn orange" data-mine="edit" data-id="' + esc(l.id) + '">수정</button>' +
                '<button type="button" class="mini-btn" data-mine="toggle" data-id="' + esc(l.id) + '">' + (done ? '거래중으로 되돌리기' : '거래완료 표시') + '</button>' +
                '<button type="button" class="mini-btn" data-mine="view" data-id="' + esc(l.id) + '">보기</button>' +
                '<button type="button" class="mini-btn danger" data-mine="delete" data-id="' + esc(l.id) + '">삭제</button>';
    }
    return '<div class="mine-item">' +
      '<img src="' + esc(thumbOf(l)) + '" alt="">' +
      '<div class="mine-main">' +
        '<div class="mine-title">' + esc(l.title) + '</div>' +
        '<div class="mine-meta">' + (opts.kind === 'fav' ? badgeHTML(l, false) : '<span class="status-tag ' + (done ? 'done' : 'active') + '">' + (done ? '거래완료' : '판매중') + '</span>') +
          '<span>' + esc(priceSummary(l)) + '</span><span>·</span><span>' + esc(l.dong) + '</span></div>' +
        '<div class="mine-actions">' + actions + '</div>' +
      '</div>' +
    '</div>';
  }
  function renderMyDrawer(tab) {
    var el = $('#myDrawer');
    var s = A.getSession();
    var mine = myListings();
    var reports = readJSON(K.reports, []); if (!Array.isArray(reports)) reports = [];
    var inquiries = readJSON(K.inquiries, []); if (!Array.isArray(inquiries)) inquiries = [];
    var tabs = [
      { id: 'mine', label: '내 등록' + (mine.length ? ' ' + mine.length : '') },
      { id: 'favs', label: '찜' + (state.favs.length ? ' ' + state.favs.length : '') },
      { id: 'reports', label: '신고·문의' + ((reports.length + inquiries.length) ? ' ' + (reports.length + inquiries.length) : '') },
      { id: 'backup', label: '백업' }
    ];
    var body = '';
    if (tab === 'mine') {
      if (!mine.length) {
        body = '<div class="drawer-empty">' + (s ? '<b>' + esc(s.nameMasked) + '</b>님의 인증이 완료되었어요.<br>' : '') +
          '아직 등록한 매물이 없어요.<br>직거래 매물을 등록하면 모든 사용자에게 바로 보입니다.<br>' +
          '<button type="button" class="btn primary sm" data-act="new-listing">매물 등록하기</button></div>';
      } else {
        body = mine.map(function (l) { return mineItemHTML(l, { kind: 'mine' }); }).join('') +
          '<button type="button" class="btn ghost sm" data-act="new-listing" style="width:100%;margin-top:12px">+ 새 매물 등록</button>';
      }
    } else if (tab === 'favs') {
      var favs = state.favs.map(findListing).filter(Boolean);
      body = favs.length ? favs.map(function (l) { return mineItemHTML(l, { kind: 'fav' }); }).join('') : '<div class="drawer-empty">찜한 매물이 없어요.<br>마음에 드는 매물의 ♥를 눌러 저장해 보세요.</div>';
    } else if (tab === 'reports') {
      var rh = '';
      if (!reports.length && !inquiries.length) {
        rh = '<div class="drawer-empty">접수한 신고·문의가 없어요.</div>';
      } else {
        if (reports.length) {
          rh += '<div class="sub-h">허위매물 신고 ' + reports.length + '건</div>' + reports.map(function (r) {
            return '<div class="report-item"><b>' + esc(r.listingTitle || '') + '</b><div class="ri-meta">' + esc(r.reason || '') + (r.remote ? ' · 서버 접수' : ' · 예시(로컬)') + ' · ' + esc(fmtDateTime(r.createdAt)) + '</div>' + (r.note ? '<p>' + esc(r.note) + '</p>' : '') + '</div>';
          }).join('');
        }
        if (inquiries.length) {
          rh += '<div class="sub-h">직거래 문의 ' + inquiries.length + '건</div>' + inquiries.map(function (q) {
            return '<div class="report-item"><b>' + esc(q.listingTitle || '') + '</b><div class="ri-meta">' + esc(q.name || '') + ' · ' + esc(q.phone || '') + (q.remote ? ' · 서버 접수' : ' · 예시(로컬)') + ' · ' + esc(fmtDateTime(q.createdAt)) + '</div><p>' + esc(q.message || '') + '</p></div>';
          }).join('');
        }
        body = rh;
      }
    } else {
      body =
        '<div class="backup-box"><h4>JSON 백업 내보내기</h4><p>내 등록(관리 토큰·PIN)·찜·신고·문의 기록을 파일로 저장합니다. 매물 본문은 상가온 공용 서버에 저장됩니다.</p><button type="button" class="btn ghost sm" data-act="export">JSON 내보내기</button></div>' +
        '<div class="backup-box"><h4>JSON 가져오기</h4><p>이전에 내보낸 상가온 백업 파일을 불러와 현재 기록에 합칩니다.</p>' +
          '<label class="btn ghost sm" for="importFile" style="width:100%">백업 파일 선택</label>' +
          '<input type="file" id="importFile" accept=".json,application/json" hidden>' +
        '</div>' +
        '<p class="mvp-note">매물 데이터는 공용 서버(Cloudflare D1)에 저장됩니다. 내 등록의 수정·삭제 권한(토큰·PIN)과 찜·신고·문의 기록은 이 브라우저에 저장되므로 기기를 바꾸기 전에 백업해 두세요.</p>';
    }
    el.innerHTML =
      '<div class="drawer-head"><h2 id="myDrawerTitle">내 활동</h2>' +
        '<div class="drawer-head-right">' +
          '<button type="button" class="drawer-promo-btn" data-open-pricing="top" aria-label="광고·요금 안내">광고·요금</button>' +
          '<button type="button" class="drawer-x" data-close="myOverlay" aria-label="닫기">✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="drawer-tabs" role="tablist">' + tabs.map(function (t) {
        return '<button type="button" role="tab" aria-selected="' + (t.id === tab) + '" class="dtab' + (t.id === tab ? ' on' : '') + '" data-tab="' + t.id + '">' + esc(t.label) + '</button>';
      }).join('') + '</div>' +
      '<div class="drawer-body" id="myDrawerBody">' + body + '</div>';
  }

  function exportBackup() {
    var data = {
      app: 'sanggaon', version: 2, exportedAt: new Date().toISOString(),
      myListings: myRecords, pins: pinMap, favs: state.favs,
      reports: readJSON(K.reports, []), inquiries: readJSON(K.inquiries, []),
      unit: state.unit
    };
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var d = new Date();
    var name = 'sanggaon-backup-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '.json';
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast('백업 파일을 내려받았어요');
  }
  function importBackup(file) {
    file.text().then(function (text) {
      var data = JSON.parse(text);
      if (!data || data.app !== 'sanggaon') throw new Error('format');
      var n = 0;
      if (Array.isArray(data.myListings)) {
        data.myListings.forEach(function (r) { if (r && r.id && (r.ownerToken || r.pin)) { upsertRecord(r); n++; } });
      }
      if (data.pins && typeof data.pins === 'object') {
        Object.keys(data.pins).forEach(function (k) { pinMap[k] = data.pins[k]; });
        writeJSON(K.pins, pinMap);
      }
      if (Array.isArray(data.favs)) {
        data.favs.forEach(function (id) { if (state.favs.indexOf(id) < 0) state.favs.push(id); });
        writeJSON(K.favs, state.favs);
      }
      if (Array.isArray(data.reports)) {
        var curR = readJSON(K.reports, []); if (!Array.isArray(curR)) curR = [];
        var idsR = curR.map(function (r) { return r.id; });
        data.reports.forEach(function (r) { if (r && r.id && idsR.indexOf(r.id) < 0) curR.push(r); });
        writeJSON(K.reports, curR);
      }
      if (Array.isArray(data.inquiries)) {
        var curQ = readJSON(K.inquiries, []); if (!Array.isArray(curQ)) curQ = [];
        var idsQ = curQ.map(function (q) { return q.id; });
        data.inquiries.forEach(function (q) { if (q && q.id && idsQ.indexOf(q.id) < 0) curQ.push(q); });
        writeJSON(K.inquiries, curQ);
      }
      applyFilters(); updateFavUI(); renderMyDrawer(myTab);
      toast('백업을 불러왔어요 (내 매물 관리 기록 ' + n + '건)');
    }).catch(function () {
      toast('올바른 상가온 백업 파일이 아니에요');
    });
  }

  function handleMineAction(act, id) {
    if (act === 'unfav') { toggleFav(id); return; }
    var l = findListing(id);
    if (act === 'view') { closeOverlay('myOverlay'); openDetail(id); return; }
    if (act === 'inbox') { openInboxModal(id); return; }
    if (act === 'promo') { openPricingModal('pin'); return; }
    if (!l) { toast('매물을 찾을 수 없습니다 (이미 삭제되었을 수 있어요)'); return; }
    var cred = ownerCredFor(id);
    if (act === 'edit') {
      if (!cred) { closeOverlay('myOverlay'); openPinModal(id); return; }
      closeOverlay('myOverlay');
      openEditModal(id);
      return;
    }
    if (act === 'toggle') {
      if (!cred) { closeOverlay('myOverlay'); openPinModal(id); return; }
      var target = l.status === 'done' ? 'active' : 'done';
      API.patchListing(id, { status: target }, cred).then(function (res) {
        if (!res.ok) {
          toast(res.status === 403 ? '관리 권한이 없습니다 (PIN 확인 필요)' : (res.error || '변경에 실패했습니다'));
          return;
        }
        var updated = normalizeRemote(res.listing);
        remoteListings = remoteListings.map(function (x) { return x.id === updated.id ? updated : x; });
        writeRemoteCache();
        applyFilters(); renderMyDrawer(myTab); refreshDetailIfOpen(id);
        toast(target === 'done' ? '거래완료로 표시했어요' : '다시 거래중으로 표시했어요');
      });
      return;
    }
    if (act === 'delete') {
      if (!cred) { closeOverlay('myOverlay'); openPinModal(id); return; }
      if (!window.confirm('「' + l.title + '」 매물을 삭제할까요?\n삭제한 매물은 모든 사용자 목록에서 사라집니다.')) return;
      API.deleteListing(id, cred).then(function (res) {
        if (!res.ok && res.status !== 404) {
          toast(res.status === 403 ? '관리 권한이 없습니다 (PIN 확인 필요)' : (res.error || '삭제에 실패했습니다'));
          return;
        }
        removeRemoteListing(id);
        renderMyDrawer(myTab);
        toast('매물을 삭제했습니다');
      });
    }
  }

  /* ===================== events ===================== */
  function bindEvents() {
    $('#btnRegister').addEventListener('click', function () {
      if (!A.isVerified()) openAuthModal();
      else openRegModal();
    });
    $('#btnFavList').addEventListener('click', function () { openMyDrawer('favs'); });
    $('#btnMyList').addEventListener('click', function () { openMyDrawer('mine'); });

    $('.top-actions').addEventListener('click', function (e) {
      if (e.target.closest('#btnLogout')) {
        A.logout();
        updateAuthUI();
        toast('로그아웃되었습니다');
        if (!$('#myOverlay').hidden) renderMyDrawer(myTab);
      }
    });

    $('#searchForm').addEventListener('submit', function (e) { e.preventDefault(); handleSearchEnter(); });
    $('#searchInput').addEventListener('input', function (e) { onSearchInputChanged(e.target.value); });
    $('#searchInput').addEventListener('focus', function (e) {
      var v = String(e.target.value || '').trim();
      if (v.length >= 2 && !(state.place && e.target.value === state.place.name)) {
        if (suggest.shown && suggest.q === v) { renderSearchSuggest(); return; }
        if (geoCache[v]) runSuggest(v);
        else scheduleSuggest(v);
      }
    });
    // Esc로 닫은 뒤 검색창을 다시 누르면 제안 다시 열기
    $('#searchInput').addEventListener('click', function (e) {
      var v = String(e.target.value || '').trim();
      if (v.length >= 2 && !suggest.shown && !(state.place && e.target.value === state.place.name)) {
        if (geoCache[v]) runSuggest(v);
        else scheduleSuggest(v);
      }
    });
    $('#searchInput').addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeSearchSuggest();
        // Chromium은 type=search 입력에서 Esc를 누르면 값을 지운다 → 키워드 필터·선택 위치도 함께 해제
        setTimeout(function () {
          var inp = $('#searchInput');
          if (inp && !inp.value && (state.q || state.place)) onSearchInputChanged('');
        }, 0);
        return;
      }
      if (e.key === 'ArrowDown') { if (suggest.shown) { e.preventDefault(); moveSuggest(1); } return; }
      if (e.key === 'ArrowUp') { if (suggest.shown) { e.preventDefault(); moveSuggest(-1); } return; }
    });
    $('#searchSuggest').addEventListener('click', function (e) {
      var go = e.target.closest('[data-ss-go]');
      if (go) {
        if (suggest.loading) return;
        if (suggest.items && suggest.items.length) selectSearchPlace(suggest.items[0]);
        return;
      }
      var it = e.target.closest('.ss-item');
      if (!it) return;
      var item = suggest.items && suggest.items[Number(it.dataset.ssIdx)];
      if (item) selectSearchPlace(item);
    });
    var zoneSel = $('#zoneSelect');
    if (zoneSel) zoneSel.addEventListener('change', function (e) {
      state.zone = e.target.value || 'all';
      if (state.place) clearSearchPlace(false);
      updateZoneUI();
      if (state.zone === 'all') { fitSeoul(true); }
      else flyToZone(state.zone, true);
      applyFilters();
      var z = zoneById(state.zone);
      if (z) toast(z.id === 'all' ? '서울 전체 매물을 표시합니다' : z.label + ' 지역 매물만 표시합니다');
    });

    $('#filterScroll').addEventListener('click', function (e) {
      var b = e.target.closest('.pill');
      if (!b) return;
      var k = b.dataset.group;
      var v = b.dataset.value;
      if (k === 'depositMax' || k === 'monthlyMax') {
        var nv = Number(v) || 0;
        state[k] = (String(state[k]) === v) ? 0 : nv;
        updateFilterBarUI();
      } else {
        state[k] = (state[k] === v) ? '전체' : v;
        updateFilterBarUI();
      }
      applyFilters();
    });
    $('#btnReset').addEventListener('click', function () { resetFilterState(); applyFilters(); if (map) fitSeoul(true); });

    $('#unitToggle').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-unit]');
      if (!b) return;
      state.unit = b.dataset.unit;
      writeJSON(K.unit, state.unit);
      $$('#unitToggle button').forEach(function (x) { x.classList.toggle('active', x.dataset.unit === state.unit); });
      applyFilters();
    });

    $('#sortSelect').addEventListener('change', function (e) { state.sort = e.target.value; applyFilters(); });

    $('#cards').addEventListener('click', function (e) {
      var hb = e.target.closest('.heart');
      if (hb) { e.stopPropagation(); toggleFav(hb.dataset.fav); return; }
      var er = e.target.closest('#emptyReset');
      if (er) { resetFilterState(); applyFilters(); return; }
      var card = e.target.closest('.card');
      if (card) openDetail(card.dataset.id);
    });
    $('#cards').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var card = e.target.closest('.card');
      if (card && !e.target.closest('.heart')) { e.preventDefault(); openDetail(card.dataset.id); }
    });

    $('#btnZoomIn').addEventListener('click', function () { if (map) map.zoomIn(); });
    $('#btnZoomOut').addEventListener('click', function () { if (map) map.zoomOut(); });
    $('#btnBounds').addEventListener('click', function () {
      state.boundsOnly = !state.boundsOnly;
      state.placeAutoBounds = false;
      $('#btnBounds').setAttribute('aria-pressed', String(state.boundsOnly));
      applyFilters();
      if (state.boundsOnly) toast('현재 지도 영역의 매물만 표시합니다');
    });
    $('#btnLocate').addEventListener('click', function () {
      if (!map) return;
      if (!navigator.geolocation) { toast('이 브라우저에서는 위치를 사용할 수 없어요'); return; }
      toast('현재 위치를 확인하는 중…');
      navigator.geolocation.getCurrentPosition(function (pos) {
        var ll = [pos.coords.latitude, pos.coords.longitude];
        map.setView(ll, 15);
        if (locateLayer) map.removeLayer(locateLayer);
        locateLayer = L.circleMarker(ll, { radius: 7, color: '#fff', weight: 3, fillColor: '#2F80ED', fillOpacity: 1 }).addTo(map);
        toast('내 위치로 이동했어요');
      }, function () {
        fitSeoul(true);
        toast('위치 권한이 없어 서울 전체로 이동했어요');
      }, { timeout: 6000 });
    });

    $('#viewToggle').addEventListener('click', function () {
      var on = document.body.classList.toggle('show-list');
      $('#viewToggle').textContent = on ? '지도 보기' : '목록 보기';
      if (on) { hidePreview(); }
    });

    $('#mapPreview').addEventListener('click', function (e) {
      var b = e.target.closest('[data-pv]');
      if (!b) return;
      var act = b.dataset.pv;
      if (act === 'close') { clearSelection(); }
      else if (act === 'detail') { if (state.selectedId) openDetail(state.selectedId); }
      else if (act === 'fav') { if (state.selectedId) toggleFav(state.selectedId); }
    });

    document.addEventListener('click', function (e) {
      var closer = e.target.closest ? e.target.closest('[data-close]') : null;
      if (closer) { closeOverlay(closer.dataset.close); return; }
      if (e.target.classList && e.target.classList.contains('overlay')) closeOverlay(e.target.id);
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest) return;
      var lg = e.target.closest('[data-legal]');
      if (lg) { e.preventDefault(); openLegalModal(lg.dataset.legal); return; }
      var pr = e.target.closest('[data-open-pricing]');
      if (pr) { e.preventDefault(); openPricingModal(pr.dataset.openPricing); return; }
    });
    // 검색 제안 드로업: 바깥 클릭 시 닫기
    document.addEventListener('click', function (e) {
      if (!suggest.shown) return;
      if (e.target && e.target.closest && e.target.closest('#searchForm')) return;
      closeSearchSuggest();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && overlayStack.length) closeOverlay(overlayStack[overlayStack.length - 1]);
    });

    $('#detailActions').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var l = findListing(state.detailId);
      if (!l) return;
      var act = b.dataset.act;
      if (act === 'fav') toggleFav(l.id);
      else if (act === 'share') shareListing(l);
      else if (act === 'report') openReport(l);
      else if (act === 'contact') openContact(l);
    });
    $('#detailScroll').addEventListener('click', function (e) {
      var l = findListing(state.detailId);
      if (!l) return;
      var pm = e.target.closest('[data-act="pin-manage"]');
      if (pm) { openPinModal(l.id); return; }
      var photos = photosOf(l);
      var nav = e.target.closest('[data-gal]');
      var go = e.target.closest('[data-goto]');
      if (!nav && !go) return;
      if (nav) state.galleryIdx = (state.galleryIdx + Number(nav.dataset.gal) + photos.length) % photos.length;
      else if (go) state.galleryIdx = Number(go.dataset.goto);
      var sc = $('#detailScroll'); var top = sc ? sc.scrollTop : 0;
      renderDetail(l);
      if (sc) sc.scrollTop = top;
    });

    $('#contactModal').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act="copy-phone"]');
      if (b) {
        var numEl = $('#contactNumber');
        if (numEl) copyText(numEl.textContent.trim(), '번호를 복사했어요');
      }
    });
    $('#contactModal').addEventListener('submit', function (e) {
      if (e.target && e.target.id === 'inquiryForm') { e.preventDefault(); submitInquiry(); }
    });
    $('#contactModal').addEventListener('input', function (e) {
      if (e.target && e.target.id === 'inqPhone') e.target.value = A.formatPhoneInput(e.target.value);
    });

    $('#reportModal').addEventListener('change', function (e) {
      if (e.target && e.target.name === 'rptReason') {
        $$('#reportModal .reason').forEach(function (r) { r.classList.toggle('on', r.querySelector('input').checked); });
      }
    });
    $('#reportModal').addEventListener('submit', function (e) {
      if (e.target && e.target.id === 'reportForm') { e.preventDefault(); submitReport(); }
    });

    $('#pinModal').addEventListener('click', function (e) {
      var b = e.target.closest('[data-pin-act]');
      if (b) performPinAction(b.dataset.pinAct);
    });
    $('#pinModal').addEventListener('input', function (e) {
      if (e.target && e.target.id === 'pinInput') e.target.value = e.target.value.replace(/\D/g, '').slice(0, 8);
    });
    $('#editModal').addEventListener('submit', function (e) {
      if (e.target && e.target.id === 'editForm') { e.preventDefault(); submitEdit(); }
    });
    $('#editModal').addEventListener('input', function (e) {
      if (e.target && e.target.id === 'editSalePrice') {
        var el = $('#editSalePriceConv');
        if (el) el.textContent = toNum(e.target.value) > 0 ? comma(toNum(e.target.value)) + ' → ' + saleWonText(toNum(e.target.value)) : '금액을 입력하세요 (만원 단위)';
      }
    });
    $('#inboxModal').addEventListener('click', function (e) {
      var cp = e.target.closest('[data-inq-copy]');
      if (cp) { copyText(cp.dataset.inqCopy, '번호를 복사했어요'); return; }
      var rf = e.target.closest('[data-inbox-act="refresh"]');
      if (rf && state.inboxListingId) loadInbox(state.inboxListingId);
    });

    $('#methodGrid').addEventListener('change', function (e) {
      if (e.target && e.target.name === 'authMethod') {
        authMethod = e.target.value;
        $$('#methodGrid .method').forEach(function (m) { m.classList.toggle('on', m.dataset.method === authMethod); });
        syncCarrierField();
      }
    });
    $('#authPhone').addEventListener('input', function (e) { e.target.value = A.formatPhoneInput(e.target.value); });
    $('#authForm').addEventListener('submit', function (e) {
      e.preventDefault();
      $('#authError').textContent = '';
      var m = A.methods.filter(function (x) { return x.id === authMethod; })[0] || A.methods[0];
      var profile = {
        name: $('#authName').value.trim(),
        phone: $('#authPhone').value.trim(),
        carrier: m.needsCarrier ? $('#authCarrier').value : '',
        method: authMethod,
        agreePrivacy: $('#agreePrivacy').checked,
        agreePledge: $('#agreePledge').checked
      };
      if (m.needsCarrier && !profile.carrier) { $('#authError').textContent = '통신사를 선택해 주세요.'; return; }
      requestAuthCode(profile);
    });
    $('#otpInput').addEventListener('input', function (e) { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); });
    $('#otpForm').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!authReq) { $('#otpError').textContent = '인증 요청 정보가 없습니다. 처음부터 다시 시도해 주세요.'; return; }
      var code = $('#otpInput').value.replace(/\D/g, '');
      if (code.length !== 6) { $('#otpError').textContent = '인증번호 6자리를 입력해 주세요.'; return; }
      var btn = $('#btnVerifyCode');
      btn.disabled = true; btn.textContent = '인증 확인 중…';
      A.confirmCode(authReq.requestId, code).then(function (res) {
        btn.disabled = false; btn.textContent = '인증 완료';
        if (!res.ok) { $('#otpError').textContent = res.error || '인증에 실패했습니다.'; return; }
        clearInterval(otpTimerId); otpTimerId = null;
        authReq = null;
        updateAuthUI();
        var regOpen = !$('#regOverlay').hidden;
        closeOverlay('authOverlay');
        toast(res.session.nameMasked + '님 본인인증이 완료되었습니다');
        if (regOpen) {
          // 등록 폼이 열려 있던 상태에서 재인증한 경우: 폼 유지
          $('#regSub').textContent = res.session.nameMasked + '님 본인인증 완료 · 이제 매물 등록을 눌러 주세요.';
        } else {
          openRegModal();
        }
      });
    });
    $('#btnBackAuth').addEventListener('click', function () {
      clearInterval(otpTimerId); otpTimerId = null;
      $('#otpForm').hidden = true;
      $('#authForm').hidden = false;
      $('#otpError').textContent = '';
    });
    $('#btnResend').addEventListener('click', function () {
      if (!lastAuthProfile) return;
      $('#otpError').textContent = '';
      requestAuthCode(lastAuthProfile);
    });

    $('#regDeal').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-deal]');
      if (!b) return;
      regDeal = b.dataset.deal;
      updateRegDealUI(true);
    });
    $('#regNoPremium').addEventListener('change', function (e) {
      $('#regPremium').disabled = e.target.checked;
      if (e.target.checked) $('#regPremium').value = '';
    });
    $('#regSalePrice').addEventListener('input', renderSalePriceConv);
    $('#regAreaUnit').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-unit]');
      if (!b) return;
      var nu = b.dataset.unit;
      if (nu === regAreaUnit) return;
      var v = parseFloat($('#regArea').value);
      if (isFinite(v) && v > 0) {
        var m2 = regAreaUnit === '㎡' ? v : v * PYEONG;
        var conv = nu === '평' ? m2 / PYEONG : m2;
        $('#regArea').value = fmtNum1(conv);
      }
      regAreaUnit = nu;
      $$('#regAreaUnit button').forEach(function (x) { x.classList.toggle('active', x.dataset.unit === nu); });
      $('#regArea').placeholder = nu === '평' ? '24' : '79.3';
      renderAreaConv();
    });
    $('#regArea').addEventListener('input', renderAreaConv);
    $('#regMoveNow').addEventListener('change', function (e) {
      $('#regMoveDate').disabled = e.target.checked;
      if (e.target.checked) $('#regMoveDate').value = '';
    });
    $('#districtPresets').addEventListener('click', function (e) {
      var b = e.target.closest('.preset');
      if (!b) return;
      var d = D.DISTRICTS[Number(b.dataset.idx)];
      if (!d) return;
      var addr = $('#regAddress');
      var base = d.addr || ('서울 ' + d.gu + ' ' + (d.dong || d.name || ''));
      if (!addr.value.trim() || addr.value.trim().indexOf('서울 ') === 0) addr.value = base + ' ';
      hideRegAddrSuggest();
      regPick = { lat: d.lat + (Math.random() - 0.5) * 0.0016, lng: d.lng + (Math.random() - 0.5) * 0.0016 };
      $$('.preset').forEach(function (p) { p.classList.toggle('on', p === b); });
      updatePickCoords();
      if (pickMap) { pickMap.setView([regPick.lat, regPick.lng], 15); setPickMarker(); }
    });
    // STEP 2 주소 입력·주소 검색 버튼·드로업 선택
    var regAddrInput = $('#regAddress');
    if (regAddrInput) {
      regAddrInput.addEventListener('input', function (e) {
        var v = e.target.value;
        clearTimeout(regAddr.timer);
        regAddr.timer = setTimeout(function () { runRegAddrSearch(v, false); }, 250);
      });
      regAddrInput.addEventListener('keydown', function (e) {
        var el = $('#regAddrSuggest');
        var open = el && !el.hidden;
        if (!open) return;
        if (e.key === 'ArrowDown' && regAddr.items.length) {
          e.preventDefault();
          regAddr.active = (regAddr.active + 1) % regAddr.items.length;
          renderRegAddrSuggest(false);
        } else if (e.key === 'ArrowUp' && regAddr.items.length) {
          e.preventDefault();
          regAddr.active = (regAddr.active - 1 + regAddr.items.length) % regAddr.items.length;
          renderRegAddrSuggest(false);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          hideRegAddrSuggest();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (regAddr.items.length) pickRegAddress(regAddr.items[regAddr.active >= 0 ? regAddr.active : 0]);
          else hideRegAddrSuggest();
        }
      });
    }
    var addrBtn = $('#btnAddrSearch');
    if (addrBtn) addrBtn.addEventListener('click', function () {
      var inp = $('#regAddress');
      runRegAddrSearch(inp ? inp.value : '', true);
      if (inp) inp.focus();
    });
    var regSug = $('#regAddrSuggest');
    if (regSug) regSug.addEventListener('click', function (e) {
      var it = e.target.closest('.ss-item');
      if (!it) return;
      var item = regAddr.items[Number(it.dataset.addrIdx)];
      if (item) pickRegAddress(item);
    });
    $('#regPhotos').addEventListener('change', function (e) {
      var files = Array.prototype.slice.call(e.target.files || []);
      e.target.value = '';
      var chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () {
          if (regPhotos.length >= 6) { toast('사진은 최대 6장까지 첨부할 수 있어요'); return; }
          if (!/^image\//.test(f.type)) return;
          return compressToLimit(f).then(function (data) {
            if (regPhotos.length < 6) {
              regPhotos.push(data);
              renderRegPhotos();
            }
          }).catch(function () { toast('사진을 불러오지 못했어요'); });
        });
      });
    });
    $('#regPhotoPreviews').addEventListener('click', function (e) {
      var b = e.target.closest('[data-remove-photo]');
      if (!b) return;
      regPhotos.splice(Number(b.dataset.removePhoto), 1);
      renderRegPhotos();
    });
    $('#regForm').addEventListener('change', function (e) {
      if (e.target && e.target.name === 'regContact') {
        $$('.radio-card').forEach(function (c) { c.classList.toggle('on', c.querySelector('input').checked); });
      }
    });
    $('#regPin').addEventListener('input', function (e) { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 8); });
    $('#regForm').addEventListener('submit', function (e) { e.preventDefault(); submitRegistration(); });

    $('#myDrawer').addEventListener('click', function (e) {
      var tab = e.target.closest('.dtab');
      if (tab) { myTab = tab.dataset.tab; renderMyDrawer(myTab); return; }
      var m = e.target.closest('[data-mine]');
      if (m) { handleMineAction(m.dataset.mine, m.dataset.id); return; }
      var act = e.target.closest('[data-act]');
      if (act) {
        if (act.dataset.act === 'new-listing') {
          closeOverlay('myOverlay');
          if (!A.isVerified()) openAuthModal(); else openRegModal();
        } else if (act.dataset.act === 'export') exportBackup();
      }
    });
    $('#myDrawer').addEventListener('change', function (e) {
      if (e.target && e.target.id === 'importFile' && e.target.files && e.target.files[0]) {
        importBackup(e.target.files[0]);
        e.target.value = '';
      }
    });
  }

  /* ===================== service worker ===================== */
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    var okProto = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (!okProto) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () {});
    });
  }

  /* ===================== init ===================== */
  function init() {
    buildMethodGrid();
    buildZoneSelect();
    buildFilterBar();
    buildRegSelects();
    updateAuthUI();
    updateFavUI();
    $$('#unitToggle button').forEach(function (x) { x.classList.toggle('active', x.dataset.unit === state.unit); });
    $('#sortSelect').value = state.sort;
    bindEvents();
    initMap();
    applyFilters();
    fitSeoul(false);
    updateNetNote();

    var qid = null;
    try { qid = new URLSearchParams(location.search).get('id'); } catch (e) {}
    if (qid) {
      if (findListing(qid)) setTimeout(function () { openDetail(qid); }, 350);
      else pendingDeepLink = qid;
    }

    refreshRemote();
    registerSW();

    // 인증 토큰(30분) 만료 시 헤더 칩을 자동으로 되돌림
    setInterval(function () {
      var s = A.getSession();
      var chip = $('#authChip');
      if (!chip) return;
      if (!!s === chip.hidden) updateAuthUI();
    }, 30000);
    // 오프라인 → 온라인 복귀 시 공용 매물 다시 불러오기
    window.addEventListener('online', function () { refreshRemote(); });
  }

  // (디버그·검증용) 읽기 전용 핸들 — 동작에는 영향 없음
  window.SanggaApp = {
    getState: function () {
      return {
        zoom: map ? map.getZoom() : null,
        center: map ? map.getCenter() : null,
        bounds: map ? map.getBounds() : null,
        filtered: state.filtered.length,
        total: allListings().length,
        remote: remoteListings.length,
        remoteError: remoteError,
        selectedId: state.selectedId,
        detailId: state.detailId,
        unit: state.unit,
        zone: state.zone,
        place: state.place ? { name: state.place.name, lat: state.place.lat, lng: state.place.lng, kind: state.place.kind } : null,
        boundsOnly: state.boundsOnly,
        regPick: regPick ? { lat: regPick.lat, lng: regPick.lng } : null,
        regAddress: ($('#regAddress') || {}).value || '',
        verified: A.isVerified()
      };
    },
    geocode: function (q) { return geoLookup(q); },
    roadviewPlan: function (id) {
      var l = findListing(id);
      if (!l) return Promise.resolve(null);
      var key = rvKeyOf(l);
      if (rvPlanCache[key]) return Promise.resolve(rvPlanCache[key]);
      return resolveRoadview(l).then(function (plan) { if (plan) rvPlanCache[key] = plan; return plan; });
    },
    refresh: function () { return refreshRemote(); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
