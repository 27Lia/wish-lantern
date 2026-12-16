/* 마을 소품 : 선물·썰매·눈토끼·우체통·벤치·장작·항아리 (game.js에서 분리)
   난수를 쓰지 않아 다른 장식의 배치가 바뀌지 않는다 */
import { pathX, groundHeight, CABIN_X, CABIN_Z, CAMP_Z, SKATE, START_Z } from './world.js?v=20261216zd';

export function buildProps(THREE, scene) {
  const MS = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.88, flatShading: true }, o));
  const snowM = MS(0xfbfdff, { roughness: 0.95 });
  const wood = MS(0x8a5a36), woodDark = MS(0x5c3b25), woodLight = MS(0xb98556);
  const put = (g, z, off, yaw = 0, base = pathX) => {
    const x = (base === pathX ? pathX(z) : 0) + off;
    g.position.set(x, groundHeight(x, z), z);
    g.rotation.y = yaw;
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(g);
    return g;
  };
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
  const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);

  /* 선물 상자 (리본 + 눈 모자) */
  function gift(size, body, ribbon) {
    const g = new THREE.Group();
    const rb = MS(ribbon);
    g.add(box(size, size, size, MS(body), 0, size / 2, 0));
    g.add(box(size * 1.04, size * 1.04, size * 0.16, rb, 0, size / 2, 0));
    g.add(box(size * 0.16, size * 1.04, size * 1.04, rb, 0, size / 2, 0));
    const bow = mesh(new THREE.TorusGeometry(size * 0.15, size * 0.045, 5, 10), rb, 0, size * 1.08, 0);
    bow.rotation.x = Math.PI / 2; g.add(bow);
    const cap = mesh(new THREE.SphereGeometry(size * 0.5, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.32), snowM, 0, size * 0.96, 0);
    cap.scale.set(1, 0.5, 1); g.add(cap);
    return g;
  }
  {
    const g = new THREE.Group();
    const a = gift(0.7, 0xc4553f, 0xf4e4cd); g.add(a);
    const b = gift(0.5, 0x2f7d5b, 0xf0c75e); b.position.set(0.62, 0, 0.18); b.rotation.y = 0.5; g.add(b);
    const c = gift(0.4, 0x4a6fa5, 0xf4e4cd); c.position.set(0.1, 0.7, 0); c.rotation.y = 0.3; g.add(c);
    
  }

  /* 썰매 */
  {
    const g = new THREE.Group();
    g.add(box(1.5, 0.08, 0.62, wood, 0, 0.3, 0));
    [-0.22, 0, 0.22].forEach((z) => g.add(box(1.5, 0.02, 0.05, woodLight, 0, 0.345, z)));
    [-0.27, 0.27].forEach((z) => {
      const r = box(1.75, 0.06, 0.07, woodDark, 0, 0.1, z); g.add(r);
      const tip = mesh(new THREE.TorusGeometry(0.16, 0.035, 5, 8, Math.PI * 0.6), woodDark, 0.9, 0.2, z);
      tip.rotation.z = -Math.PI * 0.2; g.add(tip);
      [-0.55, 0.55].forEach((x) => g.add(box(0.06, 0.22, 0.06, woodDark, x, 0.2, z)));
    });
    const rope = mesh(new THREE.TorusGeometry(0.28, 0.012, 4, 14), MS(0xc4553f), 1.15, 0.28, 0);
    rope.rotation.y = Math.PI / 2; g.add(rope);
    const sc = mesh(new THREE.SphereGeometry(0.4, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.4), snowM, -0.1, 0.32, 0); sc.scale.set(1.4, 0.45, 0.8); g.add(sc);
    
  }

  /* 눈토끼 */
  function bunny() {
    const g = new THREE.Group();
    const b = mesh(new THREE.SphereGeometry(0.2, 9, 7), snowM, 0, 0.17, 0); b.scale.set(1, 0.85, 1.25); g.add(b);
    const h = mesh(new THREE.SphereGeometry(0.14, 8, 6), snowM, 0, 0.3, 0.2); g.add(h);
    [-1, 1].forEach((s) => {
      const e = mesh(new THREE.SphereGeometry(0.05, 6, 5), MS(0x7a2e2e), s * 0.07, 0.34, 0.31); g.add(e);
      const ear = mesh(new THREE.SphereGeometry(0.06, 6, 5), snowM, s * 0.07, 0.5, 0.15); ear.scale.set(0.7, 2.5, 0.5); ear.rotation.z = s * -0.2; g.add(ear);
      const leaf = mesh(new THREE.ConeGeometry(0.035, 0.11, 4), MS(0x2f7d5b), s * 0.06, 0.45, 0.28); leaf.rotation.x = 0.6; g.add(leaf);
    });
    return g;
  }
  

  /* 우체통 */
  {
    const g = new THREE.Group();
    g.add(box(0.12, 1.1, 0.12, woodDark, 0, 0.55, 0));
    const red = MS(0xc4402f);
    const body = mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.56, 10), red, 0, 1.22, 0);
    body.rotation.x = Math.PI / 2; g.add(body);
    g.add(box(0.52, 0.26, 0.56, red, 0, 1.09, 0));
    const flag = box(0.04, 0.2, 0.12, MS(0xf0c75e), 0.28, 1.3, 0); g.add(flag);
    const sc = mesh(new THREE.SphereGeometry(0.28, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.4), snowM, 0, 1.4, 0); sc.scale.set(1, 0.6, 1.1); g.add(sc);
    put(g, CABIN_Z + 3.6, CABIN_X - pathX(CABIN_Z + 3.6) - 4.2, 0);
  }

  /* 벤치 */
  {
    const g = new THREE.Group();
    g.add(box(1.5, 0.08, 0.45, wood, 0, 0.5, 0));
    g.add(box(1.5, 0.4, 0.07, wood, 0, 0.85, -0.22).rotateX(-0.12));
    [-0.62, 0.62].forEach((x) => { g.add(box(0.08, 0.5, 0.45, woodDark, x, 0.25, 0)); });
    const sc = mesh(new THREE.SphereGeometry(0.5, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.4), snowM, 0, 0.55, 0); sc.scale.set(1.5, 0.3, 0.45); g.add(sc);
    put(g, CABIN_Z - 3.4, CABIN_X - pathX(CABIN_Z - 3.4) - 4.6, Math.PI / 2);
  }

  /* 장작더미 + 항아리 (오두막 옆) */
  {
    const g = new THREE.Group();
    const logGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.1, 7);
    [[-0.26, 0.11], [0, 0.11], [0.26, 0.11], [-0.13, 0.32], [0.13, 0.32], [0, 0.53]].forEach(([x, y], i) => {
      const l = mesh(logGeo, i % 2 ? wood : woodLight, x, y, 0); l.rotation.x = Math.PI / 2; g.add(l);
      g.add(mesh(new THREE.CircleGeometry(0.1, 7), MS(0xd9b98a), x, y, 0.551));
    });
    const sc = mesh(new THREE.SphereGeometry(0.5, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.4), snowM, 0, 0.62, 0); sc.scale.set(0.9, 0.3, 1.1); g.add(sc);
    const x = CABIN_X + 1.4, z = CABIN_Z + 5.2;
    g.position.set(x, groundHeight(x, z), z); g.rotation.y = -0.4;
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(g);
  }
  {
    const clay = MS(0x7b4a32), clayDark = MS(0x5e3825);
    [[0, 0, 0.42], [0.62, 0.2, 0.34], [-0.5, 0.3, 0.3]].forEach(([dx, dz, s], i) => {
      const g = new THREE.Group();
      const body = mesh(new THREE.SphereGeometry(0.4, 9, 7), i % 2 ? clayDark : clay, 0, 0.42, 0); body.scale.set(1, 1.1, 1); g.add(body);
      g.add(mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.14, 9), clayDark, 0, 0.84, 0));
      g.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 9), woodDark, 0, 0.94, 0));
      const cap = mesh(new THREE.SphereGeometry(0.3, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.4), snowM, 0, 0.94, 0); cap.scale.set(1, 0.7, 1); g.add(cap);
      g.scale.setScalar(s / 0.42 * 0.9);
      const x = CABIN_X + 2.6 + dx, z = CABIN_Z - 4.4 + dz;
      g.position.set(x, groundHeight(x, z), z);
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      scene.add(g);
    });
  }

  /* 꼬마 눈사람 둘 */
  function kidSnowman(hat, scarf) {
    const g = new THREE.Group();
    [[0.34, 0.26], [0.24, 0.72]].forEach(([r, y]) => g.add(mesh(new THREE.SphereGeometry(r, 9, 7), snowM, 0, y, 0)));
    g.add(mesh(new THREE.ConeGeometry(0.045, 0.2, 5), MS(0xe07a35), 0, 0.74, 0.24)).rotation.x = Math.PI / 2;
    [-1, 1].forEach((s) => g.add(mesh(new THREE.SphereGeometry(0.03, 5, 4), MS(0x2b2b2b), s * 0.08, 0.8, 0.2)));
    g.add(mesh(new THREE.TorusGeometry(0.2, 0.055, 5, 12), MS(scarf), 0, 0.55, 0)).rotation.x = Math.PI / 2;
    g.add(mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.2, 8), MS(hat), 0, 1.05, 0));
    [-1, 1].forEach((s) => { const arm = box(0.4, 0.035, 0.035, woodDark, s * 0.36, 0.62, 0); arm.rotation.z = s * -0.5; g.add(arm); });
    return g;
  }

  /* 정상 오르는 길 : 나무 계단(디딤판) + 소원 문(홍살문) + 등롱 기둥
     디딤판은 지면과 거의 맞닿게 놓아(+4cm) 걷는 데 걸리지 않고, 계단 느낌만 낸다 */
  {
    const plankM = MS(0x9a6a40), plankEdge = MS(0x6b4528), stoneM = MS(0xcfd6de);
    for (let i = 0; i < (SKATE ? 0 : 15); i++) {
      const z = -37.5 - i * 1.55;
      const x = pathX(z);
      const hF = groundHeight(x, z + 0.6), hB = groundHeight(x, z - 0.6);
      const g = new THREE.Group();
      g.add(box(2.9, 0.1, 1.0, plankM, 0, 0, 0));
      g.add(box(2.9, 0.12, 0.1, plankEdge, 0, 0.01, 0.5));
      const cap = mesh(new THREE.SphereGeometry(0.9, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.32), snowM, 0, 0.04, -0.05);
      cap.scale.set(1.6, 0.16, 0.5); g.add(cap);
      g.position.set(x, groundHeight(x, z) + 0.04, z);
      g.rotation.x = Math.atan2(hF - hB, 1.2);
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      scene.add(g);
    }

    const lampMat = new THREE.MeshStandardMaterial({ color: 0xf2d9a8, emissive: 0xc98a3c, emissiveIntensity: 0.55, roughness: 0.6 });
    /* 소원 문 : 모닥불 앞 나무 아치 (작고 단정하게) */
    {
      const gz = SKATE ? START_Z + 7 : -55.6, gx = pathX(gz);
      const post = MS(0x8a5a36), beamM = MS(0x6b4528), warm = new THREE.MeshStandardMaterial({ color: 0xf2d9a8, emissive: 0xc98a3c, emissiveIntensity: 0.6, roughness: 0.6 });
      const gate = new THREE.Group();
      [-2.1, 2.1].forEach((x) => {
        gate.add(mesh(new THREE.CylinderGeometry(0.15, 0.19, 3.7, 8), post, x, 1.85, 0));
        gate.add(mesh(new THREE.CylinderGeometry(0.27, 0.3, 0.16, 8), beamM, x, 0.08, 0));
      });
      gate.add(box(5.2, 0.2, 0.28, beamM, 0, 3.6, 0));
      gate.add(box(4.5, 0.14, 0.2, post, 0, 3.12, 0));
      const snow = mesh(new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.4), snowM, 0, 3.72, 0);
      snow.scale.set(2.7, 0.2, 0.3); gate.add(snow);
      [-1.4, 0, 1.4].forEach((x) => {
        gate.add(box(0.012, 0.36, 0.012, woodDark, x, 2.94, 0));
        const lamp = mesh(new THREE.SphereGeometry(0.17, 8, 6), warm, x, 2.6, 0); lamp.scale.set(0.9, 1.15, 0.9); gate.add(lamp);
      });
      gate.position.set(gx, groundHeight(gx, gz), gz);
      gate.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      scene.add(gate);
    }

    /* 길가 등롱 기둥 (오르막 양옆) */
    (SKATE ? [START_Z + 15, START_Z + 21, START_Z + 27] : [-42, -47, -52]).forEach((z, k) => {
      [-1, 1].forEach((s) => {
        const x = pathX(z) + s * 2.7;
        const g = new THREE.Group();
        g.add(box(0.12, 1.5, 0.12, woodDark, 0, 0.75, 0));
        g.add(box(0.5, 0.06, 0.5, woodDark, 0, 1.52, 0));
        const lamp = mesh(new THREE.SphereGeometry(0.2, 8, 6), lampMat, 0, 1.72, 0); lamp.scale.set(0.9, 1.15, 0.9); g.add(lamp);
        g.add(mesh(new THREE.ConeGeometry(0.28, 0.2, 6), woodDark, 0, 2.0, 0));
        const cap = mesh(new THREE.SphereGeometry(0.3, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.4), snowM, 0, 2.05, 0); cap.scale.set(1, 0.5, 1); g.add(cap);
        g.position.set(x, groundHeight(x, z), z);
        g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
        scene.add(g);
      });
    });
  }

  return { update() {} };
}
