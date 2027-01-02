/* 상가온 · 공용 API 클라이언트 (js/api.js)
 * ---------------------------------------------------------------------------
 * 백엔드: Cloudflare Worker + D1  →  https://sanggaon-api.shootjh.workers.dev/api
 *   GET    /health
 *   GET    /listings                    (is_featured DESC, created_at DESC)
 *   GET    /listings/:id
 *   POST   /auth/verify-demo            { name, phone, method, consent, code } → { authToken(30분) ... }
 *   POST   /listings                    (authToken 필수) → { id, ownerToken, listing }
 *   PATCH  /listings/:id                (X-Owner-Token 또는 body.managePin) → { listing }
 *   DELETE /listings/:id                (X-Owner-Token 또는 body.managePin)
 *   POST   /listings/:id/inquiries      { senderName, senderPhone, message }
 *   GET    /listings/:id/inquiries      (등록자 전용 문의함 — X-Owner-Token / X-Manage-Pin) → { listingId, count, inquiries[] }
 *   POST   /listings/:id/reports        { reason, detail } → { reportCount, reviewFlag }
 * 모든 함수는 Promise<{ok, ...}> 형태로 돌려주며 네트워크 오류도 reject 대신 {ok:false, network:true} 로 정규화한다.
 * ---------------------------------------------------------------------------
 */
(function (global) {
  'use strict';

  var BASE = global.SANGGA_API_BASE || 'https://sanggaon-api.shootjh.workers.dev/api';

  function request(method, path, body, opts) {
    opts = opts || {};
    var headers = { 'Accept': 'application/json' };
    if (body != null) headers['Content-Type'] = 'application/json';
    if (opts.ownerToken) headers['X-Owner-Token'] = opts.ownerToken;
    if (opts.managePin) headers['X-Manage-Pin'] = String(opts.managePin);
    var init = { method: method, headers: headers, mode: 'cors', cache: 'no-store' };
    if (body != null) init.body = JSON.stringify(body);
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = null;
    if (ctrl) {
      init.signal = ctrl.signal;
      timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, opts.timeout || 15000);
    }
    return fetch(BASE + path, init).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.text().then(function (txt) {
        var data = {};
        try { data = txt ? JSON.parse(txt) : {}; } catch (e) { data = {}; }
        if (!res.ok || data.ok === false) {
          return {
            ok: false, status: res.status,
            code: data.code || ('http_' + res.status),
            error: data.error || (res.status === 429 ? '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' : '요청을 처리하지 못했습니다.'),
            errors: data.errors || [],
            data: data
          };
        }
        data.status = res.status;
        return data;
      });
    }).catch(function () {
      if (timer) clearTimeout(timer);
      return { ok: false, status: 0, code: 'network_error', network: true, error: '서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.' };
    });
  }

  function enc(id) { return encodeURIComponent(String(id)); }

  global.SanggaAPI = {
    base: BASE,
    _request: request,
    health: function () { return request('GET', '/health', null, { timeout: 8000 }); },
    getListings: function () { return request('GET', '/listings?limit=200', null, { timeout: 12000 }); },
    getListing: function (id) { return request('GET', '/listings/' + enc(id)); },
    verifyDemo: function (payload) { return request('POST', '/auth/verify-demo', payload, { timeout: 15000 }); },
    createListing: function (payload) { return request('POST', '/listings', payload, { timeout: 30000 }); },
    patchListing: function (id, body, cred) { return request('PATCH', '/listings/' + enc(id), body, cred || {}); },
    deleteListing: function (id, cred) {
      cred = cred || {};
      var body = cred.managePin ? { managePin: String(cred.managePin) } : {};
      return request('DELETE', '/listings/' + enc(id), body, cred);
    },
    sendInquiry: function (id, payload) { return request('POST', '/listings/' + enc(id) + '/inquiries', payload); },
    getInquiries: function (id, cred) {
      cred = cred || {};
      var opts = {};
      if (cred.ownerToken) opts.ownerToken = cred.ownerToken;
      if (cred.managePin) opts.managePin = String(cred.managePin);
      return request('GET', '/listings/' + enc(id) + '/inquiries', null, opts);
    },
    sendReport: function (id, payload) { return request('POST', '/listings/' + enc(id) + '/reports', payload); }
  };
})(window);
