/* 졸졸 따라다니는 아기 양들 — 가볍게(재질 공유·지오메트리 공유) 만들고 update(dt, t, player)로 움직인다 */
export function createLambs(THREE, scene, floorAt, start) {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.95, metalness: 0, flatShading: true }, o));
  const wool = M(0xfffdf6, { roughness: 1 });
  const face = M(0xf3d9cc);
  const pink = M(0xf5a9b8);
  const eye = new THREE.MeshBasicMaterial({ color: 0x2a1d22 });
  const shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const gold = M(0xf3c75a, { emissive: 0x6a4a10, emissiveIntensity: 0.5 });
  const G = {
    body: new THREE.SphereGeometry(0.2, 10, 8),
    puff: new THREE.SphereGeometry(0.085, 7, 6),
    head: new THREE.SphereGeometry(0.15, 10, 8),
    ear: new THREE.SphereGeometry(0.06, 7, 6),
    leg: new THREE.CylinderGeometry(0.03, 0.028, 0.1, 6),
    eye: new THREE.SphereGeometry(0.024, 6, 5),
    shine: new THREE.SphereGeometry(0.009, 5, 4),
    nose: new THREE.SphereGeometry(0.022, 6, 5),
    cheek: new THREE.CircleGeometry(0.03, 8),
    bell: new THREE.SphereGeometry(0.02, 6, 5),
  };
  const bowTints = [0xe9778a, 0x7fb6e8, 0xf0c04f];

  function makeLamb(i) {
    const root = new THREE.Group();
    const bob = new THREE.Group();
    root.add(bob);
    // 다리
    const legs = [];
    for (const [x, z] of [[-0.09, 0.07], [0.09, 0.07], [-0.09, -0.07], [0.09, -0.07]]) {
      const l = new THREE.Mesh(G.leg, face);
      l.position.set(x, 0.1, z);
      l.geometry.translate && 0;
      bob.add(l);
      legs.push(l);
    }
    // 몸
    const body = new THREE.Mesh(G.body, wool);
    body.scale.set(1, 0.9, 1.1);
    body.position.y = 0.26;
    bob.add(body);
    for (const [x, y, z] of [[-0.14, 0.34, 0.02], [0.14, 0.34, 0.02], [0, 0.42, -0.02], [-0.1, 0.24, -0.16], [0.1, 0.24, -0.16], [0, 0.32, -0.2], [-0.15, 0.22, 0.06], [0.15, 0.22, 0.06]]) {
      const p = new THREE.Mesh(G.puff, wool);
      p.position.set(x, y, z);
      bob.add(p);
    }
    const tail = new THREE.Mesh(G.puff, wool);
    tail.position.set(0, 0.28, -0.24);
    bob.add(tail);
    // 머리(크고 동글동글)
    const head = new THREE.Group();
    head.position.set(0, 0.38, 0.19);
    bob.add(head);
    const hm = new THREE.Mesh(G.head, face);
    hm.scale.set(1.08, 0.98, 1);
    head.add(hm);
    const tuft = new THREE.Mesh(G.puff, wool);
    tuft.position.set(0, 0.13, 0.0);
    tuft.scale.setScalar(1.15);
    head.add(tuft);
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(G.eye, eye);
      e.position.set(s * 0.058, 0.01, 0.13);
      e.scale.set(1, 1.25, 0.7);
      head.add(e);
      const sh = new THREE.Mesh(G.shine, shine);
      sh.position.set(s * 0.058 + 0.008, 0.026, 0.145);
      head.add(sh);
      const ear = new THREE.Mesh(G.ear, pink);
      ear.position.set(s * 0.155, 0.0, -0.01);
      ear.scale.set(1.5, 0.7, 1);
      ear.rotation.z = s * -0.5;
      head.add(ear);
      const ck = new THREE.Mesh(G.cheek, new THREE.MeshBasicMaterial({ color: 0xf59aa8, transparent: true, opacity: 0.7 }));
      ck.position.set(s * 0.1, -0.035, 0.125);
      ck.lookAt(s * 0.3, -0.035, 0.4);
      head.add(ck);
    }
    const nose = new THREE.Mesh(G.nose, pink);
    nose.position.set(0, -0.035, 0.145);
    head.add(nose);
    // 목에 작은 리본 + 방울
    const bowM = M(bowTints[i % bowTints.length]);
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(G.puff, bowM);
      b.position.set(s * 0.05, 0.31, 0.15);
      b.scale.set(1, 0.7, 0.7);
      bob.add(b);
    }
    const bell = new THREE.Mesh(G.bell, gold);
    bell.position.set(0, 0.28, 0.2);
    bob.add(bell);
    root.scale.setScalar(1.45);
    scene.add(root);
    return { root, bob, head, legs, tail, phase: i * 1.7, hop: 0, pos: new THREE.Vector3(), vel: 0, face: 0 };
  }

  const lambs = [0, 1].map(makeLamb);
  const trail = [{ d: 1.5, side: -0.55 }, { d: 2.5, side: 0.6 }];
  lambs.forEach((l, i) => {
    l.pos.set(start.x + trail[i].side, 0, start.z + trail[i].d);
    l.pos.y = floorAt(l.pos.x, l.pos.z);
    l.root.position.copy(l.pos);
  });

  const hist = []; // 플레이어 이동 자취
  let lastX = start.x, lastZ = start.z;

  function update(dt, t, player, active) {
    // 자취 기록(0.35 간격)
    if (Math.hypot(player.pos.x - lastX, player.pos.z - lastZ) > 0.35) {
      hist.unshift({ x: player.pos.x, z: player.pos.z });
      lastX = player.pos.x; lastZ = player.pos.z;
      if (hist.length > 24) hist.pop();
    }
    lambs.forEach((l, i) => {
      // 목표: 자취의 (i+1)*3 칸 뒤, 없으면 플레이어 옆
      const h = hist[Math.min(hist.length - 1, 3 + i * 3)];
      const side = i ? 0.95 : -0.95;
      let tx = (h ? h.x : player.pos.x - Math.sin(player.facing) * (1.4 + i)) + Math.cos(player.facing) * side;
      let tz = (h ? h.z : player.pos.z - Math.cos(player.facing) * (1.4 + i)) - Math.sin(player.facing) * side;
      // 너무 멀어졌으면 순간이동 (맵 점프·재시작 대비)
      const far = Math.hypot(player.pos.x - l.pos.x, player.pos.z - l.pos.z);
      if (far > 14) { l.pos.x = player.pos.x - 1.2; l.pos.z = player.pos.z - 1.2; hist.length = 0; }
      const dx = tx - l.pos.x, dz = tz - l.pos.z;
      const dist = Math.hypot(dx, dz);
      const want = dist > 0.55 ? Math.min(4.6, dist * 2.4) : 0;
      l.vel += (want - l.vel) * Math.min(1, dt * 8);
      if (dist > 0.001 && l.vel > 0.02) {
        l.pos.x += (dx / dist) * l.vel * dt;
        l.pos.z += (dz / dist) * l.vel * dt;
        const ang = Math.atan2(dx, dz);
        let d = ang - l.face;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        l.face += d * Math.min(1, dt * 9);
      } else {
        // 멈추면 플레이어 쪽 바라보기
        const ang = Math.atan2(player.pos.x - l.pos.x, player.pos.z - l.pos.z);
        let d = ang - l.face;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        l.face += d * Math.min(1, dt * 3);
      }
      const gy = floorAt(l.pos.x, l.pos.z);
      l.pos.y += (gy - l.pos.y) * Math.min(1, dt * 14);
      const moving = l.vel > 0.3;
      const ph = t * (moving ? 13 : 2) + l.phase;
      const hop = moving ? Math.abs(Math.sin(ph)) * 0.09 : Math.sin(ph) * 0.008;
      l.root.position.set(l.pos.x, l.pos.y, l.pos.z);
      l.root.rotation.y = l.face;
      l.bob.position.y = hop;
      l.bob.rotation.z = moving ? Math.sin(ph) * 0.06 : 0;
      l.head.rotation.x = moving ? 0.06 : Math.sin(t * 1.6 + l.phase) * 0.08;
      l.head.rotation.y = moving ? 0 : Math.sin(t * 0.8 + l.phase) * 0.35;
      l.tail.position.x = Math.sin(t * (moving ? 18 : 3) + l.phase) * 0.03;
      l.legs.forEach((lg, k) => { lg.rotation.x = moving ? Math.sin(ph + (k % 2 ? Math.PI : 0)) * 0.6 : 0; });
    });
    for (const l of lambs) l.root.visible = active !== false;
  }
  return { lambs, update };
}
