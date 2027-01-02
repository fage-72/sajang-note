/* 상가온 · 본인인증 어댑터 (js/auth-provider.js)
 * ---------------------------------------------------------------------------
 * 지금 모드: 'demo' — 테스트 인증 모드 (공용 API 서버 연동).
 *   · 1) requestCode(): 이름·휴대폰·통신사·약관 동의 로컬 검증 → 인증번호 입력 단계로
 *   · 2) confirmCode(): POST {API}/auth/verify-demo { name, phone, method, consent:true, code:'123456' }
 *        → 서버가 HMAC 서명 authToken(30분)을 발급 → localStorage('sanggaon.auth.v1')에 저장
 *   · authToken 은 POST /api/listings 등록 요청 본문에 그대로 실려 서버에서 검증됩니다.
 *   · 만료(expiresAt 경과 또는 서버 401) 시 getSession() 이 null 을 돌려주어 STEP 1을 다시 요구합니다.
 *   · 실제 통신사/PASS 인증이 아니며 법적 효력이 있는 본인확인이 아닙니다.
 *
 * 실서비스 전환 (UI는 그대로, 서버 교체 지점만 변경):
 *   · Worker: POST /api/auth/verify-portone (현재 501 portone_not_configured 스텁)
 *     - PortOne V2 브라우저 SDK: requestIdentityVerification({ storeId, identityVerificationId, channelKey })
 *     - Worker: GET https://api.portone.io/identity-verifications/{id} → verifiedCustomer 확인 → authToken 발급
 *   · 예상 단가: 통합본인인증 약 ₩40/건 (PG 계약 필요)
 * ---------------------------------------------------------------------------
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'sanggaon.auth.v1';
  var DEMO_CODE = '123456';
  var CODE_TTL_MS = 3 * 60 * 1000; // 3분
  var API_BASE = global.SANGGA_API_BASE || 'https://sanggaon-api.shootjh.workers.dev/api';

  var METHODS = [
    { id: 'pass',  name: 'PASS 휴대폰',    desc: '통신사 본인확인',   mark: 'PASS', color: '#E7352C', fg: '#FFFFFF', needsCarrier: true },
    { id: 'kakao', name: '카카오 간편인증', desc: '카카오톡으로 인증', mark: 'TALK', color: '#FEE500', fg: '#191600', needsCarrier: false },
    { id: 'naver', name: '네이버 간편인증', desc: '네이버 앱으로 인증', mark: 'N',    color: '#03C75A', fg: '#FFFFFF', needsCarrier: false },
    { id: 'toss',  name: '토스 인증',       desc: '토스 앱으로 인증',  mark: 'toss', color: '#3182F6', fg: '#FFFFFF', needsCarrier: false },
    { id: 'sms',   name: '문자(SMS)',      desc: '인증번호 문자 수신', mark: 'SMS',  color: '#4B5563', fg: '#FFFFFF', needsCarrier: true }
  ];

  var CARRIERS = ['SKT', 'KT', 'LG U+', '알뜰폰'];

  // 진행 중인 인증 요청(메모리) — requestId → { expiresAt, profile }
  var pending = {};

  function lsGet() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) { return null; }
  }
  function lsSet(v) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(v)); return true; } catch (e) { return false; }
  }
  function lsDel() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  }

  function digits(s) { return String(s || '').replace(/\D/g, ''); }

  // 입력 중 휴대폰 번호 자동 포맷: 010-1234-5678
  function formatPhoneInput(v) {
    var d = digits(v).slice(0, 11);
    if (d.length < 4) return d;
    if (d.length < 8) return d.slice(0, 3) + '-' + d.slice(3);
    if (d.length < 11) return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
    if (d.slice(0, 2) === '02') return d.slice(0, 2) + '-' + d.slice(2, 6) + '-' + d.slice(6);
    return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
  }
  function isValidPhone(v) {
    var d = digits(v);
    return /^01[016789]\d{7,8}$/.test(d);
  }

  function maskName(name) {
    var n = String(name || '').trim();
    if (!n) return '';
    if (n.length === 1) return n;
    if (n.length === 2) return n[0] + '*';
    return n[0] + '*'.repeat(n.length - 2) + n[n.length - 1];
  }
  function maskPhone(v) {
    var d = digits(v);
    if (d.length < 7) return d;
    return d.slice(0, 3) + '-****-' + d.slice(-4);
  }

  function randId() {
    return 'idv-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  /* ---------- 공개 API ---------- */
  var SanggaAuth = {
    mode: 'demo', // 'demo' | 'portone-v2'
    demoCode: DEMO_CODE,
    apiBase: API_BASE,
    methods: METHODS,
    carriers: CARRIERS,
    formatPhoneInput: formatPhoneInput,
    isValidPhone: isValidPhone,
    maskName: maskName,
    maskPhone: maskPhone,
    normalizePhone: digits,

    /* 1단계: (로컬 검증 후) 인증번호 입력 단계 시작 */
    requestCode: function (profile) {
      return new Promise(function (resolve) {
        var name = String(profile.name || '').trim();
        var phone = String(profile.phone || '');
        var methodId = profile.method || 'pass';
        var method = METHODS.filter(function (m) { return m.id === methodId; })[0] || METHODS[0];

        if (name.length < 2) return resolve({ ok: false, error: '이름을 2자 이상 정확히 입력해 주세요.' });
        if (!isValidPhone(phone)) return resolve({ ok: false, error: '휴대폰 번호를 정확히 입력해 주세요. (예: 010-1234-5678)' });
        if (method.needsCarrier && !profile.carrier) return resolve({ ok: false, error: '통신사를 선택해 주세요.' });
        if (!profile.agreePrivacy || !profile.agreePledge) return resolve({ ok: false, error: '필수 약관에 모두 동의해 주세요.' });

        var requestId = randId();
        pending[requestId] = {
          expiresAt: Date.now() + CODE_TTL_MS,
          profile: { name: name, phone: phone, carrier: profile.carrier || '', method: method.id }
        };
        resolve({
          ok: true,
          requestId: requestId,
          expiresAt: pending[requestId].expiresAt,
          mode: SanggaAuth.mode,
          demoCode: SanggaAuth.mode === 'demo' ? DEMO_CODE : undefined
        });
      });
    },

    /* 2단계: 인증번호 확인 — 서버 /auth/verify-demo 호출 → authToken 저장 */
    confirmCode: function (requestId, code) {
      return new Promise(function (resolve) {
        var p = pending[requestId];
        if (!p) return resolve({ ok: false, error: '인증 요청 정보가 없습니다. 처음부터 다시 시도해 주세요.' });
        if (Date.now() > p.expiresAt) {
          delete pending[requestId];
          return resolve({ ok: false, error: '인증 시간이 만료되었습니다. 인증번호를 다시 받아 주세요.' });
        }
        var c = digits(code);
        if (c.length !== 6) return resolve({ ok: false, error: '인증번호 6자리를 입력해 주세요.' });

        var method = METHODS.filter(function (m) { return m.id === p.profile.method; })[0] || METHODS[0];
        var body = {
          name: p.profile.name,
          phone: p.profile.phone,
          method: p.profile.method,
          consent: true,
          code: c
        };
        fetch(API_BASE + '/auth/verify-demo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          mode: 'cors',
          body: JSON.stringify(body)
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            if (!res.ok || !data.ok || !data.authToken) {
              if (data && data.code === 'invalid_code') {
                return resolve({ ok: false, error: '인증번호가 일치하지 않습니다. 다시 확인해 주세요.' });
              }
              return resolve({ ok: false, error: (data && data.error) || '본인인증에 실패했습니다. 잠시 후 다시 시도해 주세요.' });
            }
            var now = Date.now();
            var ttl = Math.max(60, Number(data.expiresInSec) || 1800);
            var session = {
              authToken: data.authToken,
              authMethod: data.authMethod || 'demo',
              verifyMethod: data.verifyMethod || method.id,
              methodName: method.name,
              name: p.profile.name,
              nameMasked: data.maskedName || maskName(p.profile.name),
              phone: formatPhoneInput(p.profile.phone),
              phoneMasked: data.maskedPhone || maskPhone(p.profile.phone),
              carrier: p.profile.carrier,
              verifiedAt: new Date(now).toISOString(),
              expiresAt: now + ttl * 1000,
              mode: data.mode || 'demo'
            };
            delete pending[requestId];
            lsSet(session);
            resolve({ ok: true, session: session });
          });
        }).catch(function () {
          resolve({ ok: false, network: true, error: '인증 서버에 연결할 수 없습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.' });
        });
      });
    },

    /* 저장된 세션 — authToken 이 있고 만료 전일 때만 유효 */
    getSession: function () {
      var s = lsGet();
      if (!s || !s.authToken || !s.expiresAt) return null;
      if (Date.now() >= Number(s.expiresAt) - 3000) return null;
      return s;
    },
    isVerified: function () {
      return !!SanggaAuth.getSession();
    },
    remainingSec: function () {
      var s = SanggaAuth.getSession();
      return s ? Math.max(0, Math.round((Number(s.expiresAt) - Date.now()) / 1000)) : 0;
    },
    logout: function () {
      lsDel();
    },

    /* ---------------------------------------------------------------
     * 실서비스 연동 지점 (PortOne V2 통합본인인증)
     *   Worker: POST {API}/auth/verify-portone { identityVerificationId, channel } (현재 501 스텁)
     *   성공 시 verify-demo 와 동일한 authToken 을 돌려주도록 Worker만 채우면
     *   이 파일의 confirmCode 도 그 엔드포인트로 바꾸는 것만으로 전환됩니다.
     * --------------------------------------------------------------- */
    verifyWithPortOne: function (payload) {
      return fetch(API_BASE + '/auth/verify-portone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        mode: 'cors',
        body: JSON.stringify(payload || {})
      }).then(function (r) { return r.json(); }).catch(function () {
        return { ok: false, code: 'network_error', error: '인증 서버에 연결할 수 없습니다.' };
      });
    }
  };

  global.SanggaAuth = SanggaAuth;
})(window);
