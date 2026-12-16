/* 월드 지형·좌표·난수 헬퍼 (game.js에서 분리) */

/* ---------------- utils ---------------- */
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const easeInOut = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));
let _seed = 20270107;
export function rnd() { _seed = (_seed * 1664525 + 1013904223) % 4294967296; return _seed / 4294967296; }
export function rndRange(a, b) { return a + rnd() * (b - a); }

/* ---------------- 모드 : 기본은 걷기, ?mode=skate 이면 언덕 위에서 스케이트로 내려가는 코스 ---------------- */
export const SKATE = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mode') === 'skate';

/* ---------------- world geometry helpers ---------------- */
export const STREAM_Z = 4;
export const STREAM_HALF = 7;
export function pathX(z) {
  if (SKATE) {
    /* 구불구불한 활강로 : 다리 앞뒤(z≈4)는 곧게 */
    const e = smooth(Math.abs(z - 4) / 22);
    return e * 13 * Math.sin((z + 10) * 0.07) + 3 * Math.sin(z * 0.16) * (0.4 + 0.6 * e);
  }
  return 8 * Math.sin((z + 20) * 0.045) + 3 * Math.sin((z - 40) * 0.11);
}
/* 위쪽 언덕(z<0)에서 아래쪽 모닥불(z>0)로 내려가는 스케이트 코스.
   -86→-6 : 긴 내리막 / -6→16 : 개울·다리가 놓인 평지 / 16→46 : 완만한 내리막 / 46~ : 모닥불 앞 평지 */
export const SLOPE_A = 10;
export const SLOPE_B = 4.5;
export function slopeH(z) {
  const a = easeInOut((z + 86) / 80);
  const b = easeInOut((z - 16) / 30);
  return SLOPE_A * (1 - a) + SLOPE_B * (1 - b);
}
export function groundHeightBase(x, z) {
  let h = Math.sin(x * 0.052) * 1.15 + Math.cos(z * 0.061) * 0.95 + Math.sin(x * 0.13 + z * 0.11) * 0.45;
  h += Math.sin(x * 0.31 + 1.7) * Math.cos(z * 0.27 + 0.6) * 0.16;
  if (SKATE) {
    h += slopeH(z);
  } else {
    const t = clamp((-z - 36) / 26, 0, 1);
    h += easeInOut(t) * 7.4;
  }
  return h;
}
export function groundHeight(x, z) {
  let h = groundHeightBase(x, z);
  const sd = Math.abs(z - STREAM_Z);
  if (sd < STREAM_HALF) {
    const k = Math.cos((sd / STREAM_HALF) * Math.PI * 0.5);
    h -= 2.15 * k * k;
  }
  return h;
}
export const BX = pathX(STREAM_Z);
export const BZ = STREAM_Z;
export const BRIDGE_LEN = 9.4;
export const BRIDGE_W = 4.4;
export const BY = groundHeight(BX, STREAM_Z + STREAM_HALF + 0.6) + 0.16;
export const CABIN_Z = SKATE ? 12 : -18;
export const CABIN_X = pathX(CABIN_Z) + 10.2;
export const CAMP_Z = SKATE ? 44 : -62;
export const CAMP_X = pathX(CAMP_Z);
export const CAMP_GY = groundHeight(CAMP_X, CAMP_Z);
export const START_Z = SKATE ? -92 : 38;
export const START_X = pathX(START_Z);

/* 마을 초입 소원 게시판 (사람들 소원을 모아 붙여 둔 나무 판) */
export const BOARD_Z = 26;
export const BOARD_OFF = -10.5;
export const BOARD_X = pathX(BOARD_Z) + BOARD_OFF;
export const BOARD_GY = groundHeight(BOARD_X, BOARD_Z);
export const BOARD_RADIUS = 7.2;
export const BOARD_YAW = 0.86;

/* 달리기 속도 : 답답하지 않게 경쾌한 속도로 상향 */
export const MOVE_SPEED = 8.4;

/* 말풍선·연출용 월드 좌표 */
export const SNOW_Z = SKATE ? -80 : 33;
export const SNOW_X = pathX(SNOW_Z) + 4.8;
export const CABIN_GY = groundHeight(CABIN_X, CABIN_Z);

export function onBridge(x, z) {
  return Math.abs(x - BX) < BRIDGE_W * 0.5 && Math.abs(z - BZ) < BRIDGE_LEN * 0.5;
}
export function floorAt(x, z) {
  let y = groundHeight(x, z);
  if (Math.abs(x - BX) < BRIDGE_W * 0.5) {
    const dz = Math.abs(z - BZ);
    const half = BRIDGE_LEN * 0.5;
    if (dz <= half) {
      const blend = smooth((half - dz) / 1.4);
      y = Math.max(y, lerp(y, BY, blend));
    }
  }
  return y;
}
