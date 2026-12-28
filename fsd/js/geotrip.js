// FSD View — 녹화 중 GPS 누적 이동거리 (Haversine)
//  · 녹화 시작~종료 사이의 GPS 위치(latitude·longitude·accuracy)로 이동거리를 누적한다.
//  · GPS 튐 방지: 정확도(accuracy)가 50m 보다 나쁜 측정은 버리고, 직전 채택 지점에서 5m 이상 이동했을 때만 누적·갱신한다.
//  · 실내·GPS 미수신·권한 거부처럼 위치가 없으면 0 m 그대로 둔다.
//  · 무선 연결에서는 폰이 보낸 GPS 좌표(pos)를 PC가 같은 규칙으로 누적한다(거리 보정과 같이 이중 계산 없음).

export const TRIP_RULES = { maxAccuracyM: 50, minStepM: 5 };

const EARTH_R = 6371000;

/** Haversine 거리(m) */
export function haversineM(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** 340 m / 1.42 km / 0 m */
export function formatDistance(m) {
  const v = Number(m);
  if (!Number.isFinite(v) || v < 1) return '0 m';
  if (v < 1000) return `${Math.round(v)} m`;
  return `${(v / 1000).toFixed(2)} km`;
}

export class TripMeter {
  constructor(rules = TRIP_RULES) {
    this.rules = rules;
    this.reset();
  }

  reset() {
    this.distanceM = 0;
    this.anchor = null;
    this.last = null;
    this.accepted = 0;
    this.rejected = 0;
  }

  /**
   * GPS 포인트 하나를 반영한다.
   * @param {number} lat 체위도
   * @param {number} lon 경도
   * @param {number} acc accuracy(m)
   * @returns {number} 이번 포인트로 늘어난 거리(m). 채택되지 않으면 0
   */
  addPoint(lat, lon, acc, now = 0) {
    const la = Number(lat), lo = Number(lon), ac = Number(acc);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return 0;
    if (Math.abs(la) > 90 || Math.abs(lo) > 180) return 0;
    if (Number.isFinite(ac) && ac > this.rules.maxAccuracyM) { this.rejected++; return 0; } // 정확도 나쁜 측정 무시
    this.last = { lat: la, lon: lo, acc: Number.isFinite(ac) ? ac : null, t: now };
    if (!this.anchor) { this.anchor = { lat: la, lon: lo }; return 0; } // 첫 포인트 = 시작 기준점
    const d = haversineM(this.anchor.lat, this.anchor.lon, la, lo);
    if (d >= this.rules.minStepM) { // 5m 이상 이동했을 때만 누적(작은 GPS 떨림 무시)
      this.distanceM += d;
      this.anchor = { lat: la, lon: lo };
      this.accepted++;
      return d;
    }
    return 0;
  }
}
