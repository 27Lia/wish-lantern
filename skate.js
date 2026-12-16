/* =========================================================
   스케이트 이동 물리 (?mode=skate)
   경사 가속 · 날 방향 그립(옆으로 안 밀림) · 밀기/브레이크 · 얼음 구간은 잘 미끄러짐
   ========================================================= */

export const TUNE = {
  gravity: 9.8,
  push: 4.6,        /* 위로 밀 때 가속 (m/s²) */
  brake: 2.4,       /* 아래로 당길 때 추가 감속 (1/s) */
  drag: 0.07,       /* 구름 저항 (1/s) */
  dragIce: 0.025,
  grip: 5.0,        /* 날이 옆 미끄러짐을 지우는 속도 (1/s) */
  gripIce: 1.5,
  gripBrake: 9.0,   /* 브레이크 중에는 옆으로 끌며 멈춤 */
  maxSpeed: 12,
  turn: 2.7,        /* 조향 속도 (rad/s) */
  turnSpeedK: 0.075
};

/* p : { x, z, vx, vz, facing }   steer : -1(왼쪽)~1(오른쪽)   thrust : -1(브레이크)~1(밀기)
   terrain : { height(x, z), ice(x, z) }   반환값 : 현재 속력 */
export function stepSkate(p, steer, thrust, dt, terrain, grounded) {
  const T = TUNE;
  let spd = Math.hypot(p.vx, p.vz);

  p.facing -= steer * (T.turn / (1 + spd * T.turnSpeedK)) * dt;
  const fx = Math.sin(p.facing), fz = Math.cos(p.facing);

  if (grounded) {
    const e = 0.6;
    const gx = (terrain.height(p.x + e, p.z) - terrain.height(p.x - e, p.z)) / (2 * e);
    const gz = (terrain.height(p.x, p.z + e) - terrain.height(p.x, p.z - e)) / (2 * e);
    const k = T.gravity / (1 + gx * gx + gz * gz);
    let ax = -gx * k, az = -gz * k;
    if (thrust > 0) { ax += fx * T.push * thrust; az += fz * T.push * thrust; }
    p.vx += ax * dt;
    p.vz += az * dt;

    const ice = terrain.ice(p.x, p.z);
    const braking = thrust < 0 ? -thrust : 0;
    const vf = p.vx * fx + p.vz * fz;
    const lx = p.vx - fx * vf, lz = p.vz - fz * vf;
    const grip = ice ? T.gripIce : (braking > 0.3 ? T.gripBrake : T.grip);
    const gk = Math.exp(-grip * dt);
    p.vx = fx * vf + lx * gk;
    p.vz = fz * vf + lz * gk;

    const dk = Math.exp(-((ice ? T.dragIce : T.drag) + T.brake * braking) * dt);
    p.vx *= dk;
    p.vz *= dk;
  }

  spd = Math.hypot(p.vx, p.vz);
  if (spd > T.maxSpeed) {
    const s = (T.maxSpeed + (spd - T.maxSpeed) * Math.exp(-6 * dt)) / spd;
    p.vx *= s;
    p.vz *= s;
    spd = Math.hypot(p.vx, p.vz);
  }
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  return spd;
}
