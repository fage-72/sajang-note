/* FlyCut 플라이컷 — flight path math (smoothing, arc-length resampling, presets)
   Paths are stored as a Float32Array of N uniform samples: [u0, v0, u1, v1, ...]
   in image UV space (0..1, v=0 is the top of the photo). */

export const PATH_N = 96;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ---- Catmull-Rom spline through control points (array of [u,v]) ---- */
export function catmullRom(ctrl, perSeg) {
  const n = ctrl.length;
  if (n === 0) return [];
  if (n === 1) return [[ctrl[0][0], ctrl[0][1]]];
  const steps = perSeg || 20;
  const P = (i) => ctrl[clamp(i, 0, n - 1)];
  const out = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let j = 0; j < steps; j++) {
      const t = j / steps, t2 = t * t, t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  out.push([ctrl[n - 1][0], ctrl[n - 1][1]]);
  return out;
}

/* ---- resample a polyline uniformly by arc length to `n` points ---- */
export function resampleUniform(pts, n = PATH_N) {
  const m = pts.length;
  if (m === 0) return new Float32Array(n * 2);
  const cum = new Float32Array(m);
  let total = 0;
  for (let i = 1; i < m; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cum[i] = total;
  }
  const out = new Float32Array(n * 2);
  if (total < 1e-6) {
    for (let i = 0; i < n; i++) { out[i * 2] = pts[0][0]; out[i * 2 + 1] = pts[0][1]; }
    return out;
  }
  let seg = 1;
  for (let i = 0; i < n; i++) {
    const target = total * (i / (n - 1));
    while (seg < m - 1 && cum[seg] < target) seg++;
    const c0 = cum[seg - 1], c1 = cum[seg];
    const f = c1 > c0 ? (target - c0) / (c1 - c0) : 0;
    out[i * 2] = pts[seg - 1][0] + (pts[seg][0] - pts[seg - 1][0]) * f;
    out[i * 2 + 1] = pts[seg - 1][1] + (pts[seg][1] - pts[seg - 1][1]) * f;
  }
  return out;
}

/* ---- raw finger stroke -> smooth uniform flight path ---- */
export function makePath(raw) {
  if (!raw || raw.length < 2) return null;
  // 1) drop near-duplicate samples
  const dedup = [];
  const minStep = 0.003;
  for (const p of raw) {
    const q = [clamp(p[0], 0, 1), clamp(p[1], 0, 1)];
    if (!dedup.length || Math.hypot(q[0] - dedup[dedup.length - 1][0], q[1] - dedup[dedup.length - 1][1]) > minStep) dedup.push(q);
  }
  if (dedup.length < 2) return null;
  // reject pure taps
  let len = 0;
  for (let i = 1; i < dedup.length; i++) len += Math.hypot(dedup[i][0] - dedup[i - 1][0], dedup[i][1] - dedup[i - 1][1]);
  if (len < 0.02) return null;

  // 2) moving-average smoothing passes (removes finger jitter, keeps endpoints)
  let pts = dedup;
  const passes = dedup.length > 16 ? 3 : 2;
  for (let k = 0; k < passes; k++) {
    const next = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      next.push([
        0.25 * pts[i - 1][0] + 0.5 * pts[i][0] + 0.25 * pts[i + 1][0],
        0.25 * pts[i - 1][1] + 0.5 * pts[i][1] + 0.25 * pts[i + 1][1],
      ]);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }

  // 3) Catmull-Rom through the smoothed control points, then uniform arc-length resample
  const dense = catmullRom(pts, 16);
  return resampleUniform(dense, PATH_N);
}

/* ---- presets (control points, UV) ---- */
const PRESET_CTRL = {
  forward: [[0.500, 0.590], [0.496, 0.556], [0.504, 0.520], [0.500, 0.484]],
  sweep: [[0.360, 0.552], [0.430, 0.532], [0.500, 0.522], [0.570, 0.532], [0.640, 0.552]],
  climb: [[0.340, 0.618], [0.420, 0.572], [0.510, 0.518], [0.595, 0.466], [0.660, 0.422]],
  scurve: [[0.400, 0.400], [0.345, 0.458], [0.345, 0.535], [0.420, 0.598], [0.520, 0.600], [0.600, 0.558], [0.640, 0.490], [0.598, 0.420]],
};

export const PRESETS = [
  { id: 'forward', key: 'presetForward' },
  { id: 'sweep', key: 'presetSweep' },
  { id: 'climb', key: 'presetClimb' },
  { id: 'scurve', key: 'presetScurve' },
];

export function presetPath(id) {
  const ctrl = PRESET_CTRL[id] || PRESET_CTRL.forward;
  const dense = catmullRom(ctrl, 24);
  return resampleUniform(dense, PATH_N);
}

/* ---- sampling along the uniform path: s in 0..1 ---- */
export function sampleAt(path, s, out) {
  if (!path) return [0.5, 0.5];
  const n = path.length / 2;
  const x = clamp(s, 0, 1) * (n - 1);
  const i = Math.min(n - 2, Math.floor(x));
  const f = x - i;
  const u = path[i * 2] + (path[i * 2 + 2] - path[i * 2]) * f;
  const v = path[i * 2 + 1] + (path[i * 2 + 3] - path[i * 2 + 1]) * f;
  if (out) { out[0] = u; out[1] = v; return out; }
  return [u, v];
}

/* screen-space heading at s (y down, image aspect-corrected) */
function headingAt(path, s, imgAspect) {
  const d = 0.035;
  const a = sampleAt(path, clamp(s - d, 0, 1));
  const b = sampleAt(path, clamp(s + d, 0, 1));
  return Math.atan2((b[1] - a[1]) / imgAspect, b[0] - a[0]);
}

/* banking roll (radians, signed) from how fast the heading turns */
export function bankRoll(path, s, imgAspect) {
  if (!path) return 0;
  const d = 0.055;
  const h0 = headingAt(path, clamp(s - d, 0, 1), imgAspect);
  const h1 = headingAt(path, clamp(s + d, 0, 1), imgAspect);
  let dh = h1 - h0;
  dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  return clamp(dh * 1.5, -0.24, 0.24);
}
