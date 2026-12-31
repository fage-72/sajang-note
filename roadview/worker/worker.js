/**
 * 길뷰(RoadView) — Kakao 프록시 Worker
 * https://roadview-proxy.shootjh.workers.dev
 *
 * REST API 키(KAKAO_REST_KEY)는 Cloudflare Worker Secret 으로만 보관한다(코드·git·프런트에 없음).
 * CORS 는 https://sajangtip.com (및 로컬 테스트 localhost)만 허용.
 *
 * 엔드포인트
 *   GET /health
 *   GET /geocode?q=일원로9길 22
 *   GET /route/car?from=lng,lat&to=lng,lat
 *   GET /route/walk?from=lng,lat&to=lng,lat
 *   GET /route/bike?from=lng,lat&to=lng,lat
 */

const ALLOWED_ORIGINS = new Set([
  'https://sajangtip.com',
  'https://www.sajangtip.com',
]);

function pickOrigin(request) {
  const origin = request.headers.get('Origin') || '';
  if (!origin) return '';
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return null; // present but not allowed
}

function corsHeaders(origin) {
  const h = {
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
  if (origin) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function json(body, status, origin, extra) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(origin),
      ...(extra || {}),
    },
  });
}

/* 간단한 IP별 분당 요청 제한(엣지 아이솔레이트 메모리 기준, 최선 노력) */
const RL = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const win = 60_000;
  const max = 100;
  let e = RL.get(ip);
  if (!e || now - e.t > win) { e = { t: now, n: 0 }; RL.set(ip, e); }
  e.n += 1;
  if (RL.size > 5000) RL.clear();
  return e.n > max;
}

function parsePair(s) {
  if (!s) return null;
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(s);
  if (!m) return null;
  const a = parseFloat(m[1]), b = parseFloat(m[2]);
  if (!isFinite(a) || !isFinite(b)) return null;
  // lng,lat 순서로 받는다
  if (a < -180 || a > 180 || b < -90 || b > 90) return null;
  return { lng: a, lat: b };
}

async function fetchJson(url, opts = {}, ms = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...opts, signal: ctrl.signal });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (_) { /* not json */ }
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return { ok: false, status: 0, data: null, error: String(err && err.name === 'AbortError' ? 'timeout' : err) };
  } finally {
    clearTimeout(timer);
  }
}

function dedupePoints(pts) {
  // pts: [[lat,lng], ...]  연속 중복 제거 + 최대 4000개로 솎아내기
  const out = [];
  let lastLat = null, lastLng = null;
  for (const p of pts) {
    const lat = Math.round(p[0] * 1e6) / 1e6;
    const lng = Math.round(p[1] * 1e6) / 1e6;
    if (lat === lastLat && lng === lastLng) continue;
    if (!isFinite(lat) || !isFinite(lng)) continue;
    out.push([lat, lng]);
    lastLat = lat; lastLng = lng;
  }
  if (out.length <= 4000) return out;
  const step = Math.ceil(out.length / 4000);
  const thin = [];
  for (let i = 0; i < out.length; i += step) thin.push(out[i]);
  const last = out[out.length - 1];
  if (thin[thin.length - 1][0] !== last[0] || thin[thin.length - 1][1] !== last[1]) thin.push(last);
  return thin;
}

/* ---------------- geocode ---------------- */
async function handleGeocode(q, key, origin) {
  if (!q || q.trim().length < 1) return json({ error: 'missing_query' }, 400, origin);
  if (q.length > 200) return json({ error: 'query_too_long' }, 400, origin);

  const auth = { Authorization: `KakaoAK ${key}` };
  const enc = encodeURIComponent(q.trim());
  const [addr, kw] = await Promise.all([
    fetchJson(`https://dapi.kakao.com/v2/local/search/address.json?query=${enc}&size=5`, { headers: auth }),
    fetchJson(`https://dapi.kakao.com/v2/local/search/keyword.json?query=${enc}&size=5`, { headers: auth }),
  ]);

  if (addr.status === 401 || addr.status === 403 || kw.status === 401 || kw.status === 403) {
    return json({ error: 'kakao_auth_error', status: addr.status || kw.status }, 502, origin);
  }
  if (!addr.ok && !kw.ok && addr.status !== 0 && kw.status !== 0) {
    return json({ error: 'upstream_error', status: addr.status || kw.status }, 502, origin);
  }

  const results = [];
  const seen = new Set();
  const push = (item) => {
    const k = `${item.lat.toFixed(5)},${item.lng.toFixed(5)}`;
    if (seen.has(k)) return;
    seen.add(k);
    results.push(item);
  };

  for (const d of ((addr.data && addr.data.documents) || [])) {
    const road = d.road_address ? d.road_address.address_name : '';
    push({
      name: road || d.address_name,
      address: d.address_name || road,
      roadAddress: road,
      lat: parseFloat(d.y), lng: parseFloat(d.x), kind: 'address',
    });
  }
  for (const d of ((kw.data && kw.data.documents) || [])) {
    push({
      name: d.place_name,
      address: d.road_address_name || d.address_name || '',
      roadAddress: d.road_address_name || '',
      lat: parseFloat(d.y), lng: parseFloat(d.x), kind: 'place',
    });
  }
  return json({ provider: 'kakao', query: q, results: results.slice(0, 10) }, 200, origin, {
    'Cache-Control': 'public, max-age=21600',
  });
}

/* ---------------- route ---------------- */
function normalizeWalk(data) {
  if (!data || data.status !== 'OK' || !data.route) {
    return { error: 'no_route', status: data && data.status ? data.status : 'UNKNOWN' };
  }
  const props = data.route.properties || {};
  const pts = [];
  for (const leg of (data.route.legs || [])) {
    for (const step of (leg.steps || [])) {
      const path = step && step.path;
      const points = path && Array.isArray(path.points) ? path.points : [];
      for (const p of points) {
        if (Array.isArray(p) && p.length >= 2) pts.push([p[1], p[0]]); // [x=lng, y=lat] -> [lat, lng]
      }
    }
  }
  return {
    distance: Math.round(props.totalDistance || 0),
    duration: Math.round(props.totalTime || 0),
    landingUrl: props.landingUrl || props.landingURL || '',
    points: dedupePoints(pts),
  };
}

async function handleRoute(mode, url, key, origin) {
  const from = parsePair(url.searchParams.get('from'));
  const to = parsePair(url.searchParams.get('to'));
  if (!from || !to) return json({ error: 'bad_coordinates' }, 400, origin);

  if (mode === 'car') {
    const u = 'https://apis-navi.kakaomobility.com/v1/directions'
      + `?origin=${from.lng},${from.lat}&destination=${to.lng},${to.lat}`
      + '&priority=RECOMMEND&alternatives=false&road_details=false&summary=false';
    const r = await fetchJson(u, { headers: { Authorization: `KakaoAK ${key}` } });
    if (r.status === 401 || r.status === 403) return json({ error: 'kakao_auth_error', status: r.status }, 502, origin);
    if (!r.ok || !r.data) return json({ error: 'upstream_error', status: r.status, detail: r.error || '' }, 502, origin);
    const rt = r.data.routes && r.data.routes[0];
    if (!rt) return json({ error: 'no_route' }, 200, origin);
    if (rt.result_code !== undefined && rt.result_code !== 0) {
      return json({ error: 'no_route', code: rt.result_code, message: rt.result_message || '' }, 200, origin);
    }
    const pts = [];
    for (const sec of (rt.sections || [])) {
      for (const road of (sec.roads || [])) {
        const v = road.vertexes || [];
        for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i + 1], v[i]]);
      }
    }
    const sum = rt.summary || {};
    const body = {
      provider: 'kakao', mode: 'car',
      distance: Math.round(sum.distance || 0),
      duration: Math.round(sum.duration || 0),
      landingUrl: '',
      points: dedupePoints(pts),
    };
    return json(body, 200, origin, { 'Cache-Control': 'public, max-age=300' });
  }

  if (mode === 'walk' || mode === 'bike') {
    const path = mode === 'walk' ? 'walk' : 'bicycle';
    const u = `https://dapi.kakao.com/v2/routing/${path}`
      + `?start_x=${from.lng}&start_y=${from.lat}&end_x=${to.lng}&end_y=${to.lat}`;
    const r = await fetchJson(u, { headers: { Authorization: `KakaoAK ${key}` } });
    if (r.status === 401 || r.status === 403) return json({ error: 'kakao_auth_error', status: r.status }, 502, origin);
    if (r.status === 400 && r.data && r.data.code === -10) return json({ error: 'quota_exceeded' }, 200, origin);
    if (!r.ok || !r.data) return json({ error: 'upstream_error', status: r.status, detail: r.error || '' }, 502, origin);
    const n = normalizeWalk(r.data);
    if (n.error) return json(n, 200, origin);
    return json({ provider: 'kakao', mode, ...n }, 200, origin, { 'Cache-Control': 'public, max-age=300' });
  }

  return json({ error: 'unsupported_mode' }, 400, origin);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = pickOrigin(request);

    if (origin === null) {
      return json({ error: 'origin_not_allowed' }, 403, '');
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== 'GET') {
      return json({ error: 'method_not_allowed' }, 405, origin);
    }

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (url.pathname !== '/health' && rateLimited(ip)) {
      return json({ error: 'rate_limited' }, 429, origin, { 'Retry-After': '60' });
    }

    const key = env.KAKAO_REST_KEY || '';

    try {
      if (url.pathname === '/health') {
        return json({
          ok: true,
          service: 'roadview-proxy',
          configured: !!key,
          endpoints: ['/geocode', '/route/car', '/route/walk', '/route/bike'],
          time: new Date().toISOString(),
        }, 200, origin);
      }

      if (url.pathname !== '/geocode' && !url.pathname.startsWith('/route/')) {
        return json({ error: 'not_found' }, 404, origin);
      }

      if (!key) {
        return json({ error: 'not_configured', message: 'Kakao REST key is not set on this Worker yet.' }, 503, origin);
      }

      // 성공 응답은 엣지 캐시에 잠깐 보관해 쿼터를 아낀다 (반복 미리보기·시연용)
      const cache = typeof caches !== 'undefined' ? caches.default : null;
      const cacheKey = new Request(url.toString(), { method: 'GET' });
      if (cache) {
        const hit = await cache.match(cacheKey);
        if (hit) {
          const h = new Headers(hit.headers);
          const ch = corsHeaders(origin);
          for (const k of Object.keys(ch)) h.set(k, ch[k]);
          return new Response(hit.body, { status: hit.status, headers: h });
        }
      }

      let res;
      if (url.pathname === '/geocode') {
        res = await handleGeocode(url.searchParams.get('q') || '', key, origin);
      } else {
        const mode = url.pathname.slice('/route/'.length);
        res = await handleRoute(mode, url, key, origin);
      }

      if (cache && res.status === 200 && (res.headers.get('Cache-Control') || '').startsWith('public')) {
        const toCache = res.clone();
        try { await cache.put(cacheKey, toCache); } catch (_) { /* ignore */ }
      }
      return res;
    } catch (err) {
      return json({ error: 'internal_error', detail: String(err) }, 500, origin);
    }
  },
};
