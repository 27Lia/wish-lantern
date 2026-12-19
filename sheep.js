/* 겨울 아기 양 캐릭터 모델 (game.js에서 분리) — 부위 이름(bob/head/legL/legR/armL/armR/tail/scarfTail)으로 애니메이션을 건다 */

/* ---------------- character : 겨울 아기 양 (2027 정미년) ---------------- */
export function createSheep(THREE, scene) {
  const root = new THREE.Group();
  const bob = new THREE.Group();
  root.add(bob);
  const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.9, metalness: 0, flatShading: true }, o));
  const wool = M(0xffffff, { roughness: 0.97 });
  const woolShade = M(0xf6f0e8, { roughness: 0.97 });
  const skin = M(0xfde9dc);          // 얼굴·다리 (뽀얀 흰 양)
  const skinSoft = M(0xfff3ea);
  const dark = M(0x241b20);
  const red = M(0xbe4234);

  function limb(len, rTop, rBot, mat, x, y, z) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 6), mat);
    mesh.position.y = -len / 2;
    pivot.add(mesh);
    const end = new THREE.Mesh(new THREE.SphereGeometry(rBot * 1.3, 7, 6), skin);
    end.position.y = -len;
    pivot.add(end);
    return pivot;
  }

  const legL = limb(0.42, 0.085, 0.075, skin, -0.135, 0.47, 0.02);
  const legR = limb(0.42, 0.085, 0.075, skin, 0.135, 0.47, 0.02);
  bob.add(legL, legR);

  /* 양털 몸통 : 큰 구 + 몽실몽실한 털 뭉치 */
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), wool);
  torso.scale.set(1.05, 1.1, 0.95);
  torso.position.y = 0.82;
  bob.add(torso);
  const puffs = [
    [-0.30, 0.98, 0.10, 0.17], [0.30, 0.98, 0.10, 0.17], [-0.33, 0.78, 0.04, 0.18], [0.33, 0.78, 0.04, 0.18],
    [-0.22, 0.60, 0.12, 0.16], [0.22, 0.60, 0.12, 0.16], [0, 0.56, 0.22, 0.17], [0, 0.98, 0.28, 0.16],
    [-0.20, 0.72, -0.26, 0.17], [0.20, 0.72, -0.26, 0.17], [0, 0.92, -0.30, 0.18], [0, 0.62, -0.28, 0.15],
    [-0.16, 0.86, 0.30, 0.15], [0.16, 0.86, 0.30, 0.15]
  ];
  puffs.forEach(([x, y, z, r], i) => {
    const p = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), i % 3 === 0 ? woolShade : wool);
    p.position.set(x, y, z);
    bob.add(p);
  });

  const armL = limb(0.33, 0.07, 0.062, skinSoft, -0.37, 0.96, 0.02);
  const armR = limb(0.33, 0.07, 0.062, skinSoft, 0.37, 0.96, 0.02);
  armL.rotation.z = 0.18;
  armR.rotation.z = -0.18;
  bob.add(armL, armR);

  const head = new THREE.Group();
  head.position.set(0, 1.34, 0.01);
  head.scale.setScalar(1.16);
  bob.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.29, 12, 10), skin);
  skull.scale.set(0.98, 1.0, 1.0);
  head.add(skull);

  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), skinSoft);
  muzzle.scale.set(1, 0.82, 1.05);
  muzzle.position.set(0, -0.07, 0.21);
  head.add(muzzle);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), M(0xe9a0a6));
  nose.position.set(0, -0.035, 0.355);
  nose.scale.set(1.3, 0.85, 0.9);
  head.add(nose);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x120b0f });
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-1, 1].forEach((s) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), eyeMat);
    eye.position.set(s * 0.125, 0.025, 0.255);
    eye.scale.set(0.92, 1.12, 0.6);
    head.add(eye);
    const shineBig = new THREE.Mesh(new THREE.SphereGeometry(0.028, 7, 6), shineMat);
    shineBig.position.set(s * 0.125 + 0.026, 0.025 + 0.036, 0.3);
    head.add(shineBig);
    const shineSmall = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), shineMat);
    shineSmall.position.set(s * 0.125 - 0.024, 0.025 - 0.032, 0.3);
    head.add(shineSmall);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 6), M(0xf59aa8, { transparent: true, opacity: 0.7 }));
    cheek.position.set(s * 0.2, -0.055, 0.2);
    cheek.scale.set(1.15, 0.8, 0.5);
    head.add(cheek);

    /* 옆으로 살짝 처진 귀 */
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 6), skin);
    ear.scale.set(1.5, 0.55, 0.85);
    ear.position.set(s * 0.34, 0.03, -0.01);
    ear.rotation.z = s * -0.5;
    head.add(ear);
    const earIn = new THREE.Mesh(new THREE.SphereGeometry(0.07, 7, 5), M(0xe9a0a6));
    earIn.scale.set(1.3, 0.4, 0.6);
    earIn.position.set(s * 0.335, 0.025, 0.04);
    earIn.rotation.z = s * -0.5;
    head.add(earIn);
  });

  const beanie = new THREE.Mesh(
    new THREE.SphereGeometry(0.305, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    red
  );
  beanie.position.y = 0.145;
  head.add(beanie);
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.283, 0.055, 7, 16), M(0xf4e4cd));
  brim.position.y = 0.14;
  brim.rotation.x = Math.PI / 2;
  head.add(brim);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), wool);
  pom.position.set(0, 0.445, 0.02);
  head.add(pom);

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.075, 7, 16), M(0x2f5b4f, { roughness: 0.95 }));
  scarf.position.y = 1.06;
  scarf.rotation.x = Math.PI / 2;
  scarf.scale.set(1, 1, 1.15);
  bob.add(scarf);

  const scarfTail = new THREE.Group();
  scarfTail.position.set(0.12, 1.02, 0.2);
  const scarfPiece = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.34, 0.06), M(0x2f5b4f, { roughness: 0.95 }));
  scarfPiece.position.y = -0.16;
  scarfTail.add(scarfPiece);
  bob.add(scarfTail);

  /* 짧고 동그란 꼬리 털뭉치 */
  const tail = new THREE.Group();
  tail.position.set(0, 0.72, -0.34);
  const tailMain = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), wool);
  tailMain.position.set(0, 0, -0.12);
  tail.add(tailMain);
  bob.add(tail);

  const satchel = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), M(0xd9a04c, { emissive: 0x3a2408, emissiveIntensity: 0.4 }));
  satchel.position.set(-0.3, 0.68, -0.16);
  satchel.scale.set(1, 1.05, 0.8);
  bob.add(satchel);
  const satchelStrap = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.022, 5, 14), M(0x7a5233));
  satchelStrap.position.set(0, 0.86, 0.0);
  satchelStrap.rotation.set(Math.PI / 2, 0, 0.5);
  bob.add(satchelStrap);

  /* 온천용 수건 (평소엔 숨김) */
  const towel = new THREE.Group();
  const towelM = M(0xffffff, { roughness: 1 });
  const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.12, 12), towelM); tw.position.y = 0.33; towel.add(tw);
  const tw2 = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), towelM); tw2.scale.set(1, 0.55, 1); tw2.position.y = 0.42; towel.add(tw2);
  const twStripe = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.025, 5, 14), M(0x7fc4e8)); twStripe.rotation.x = Math.PI / 2; twStripe.position.y = 0.3; towel.add(twStripe);
  towel.visible = false;
  head.add(towel);
  const winter = [beanie, brim, pom, scarf, scarfTail, satchel, satchelStrap];

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  root.scale.setScalar(1.06);
  scene.add(root);

  function setOutfit(kind) {
    const onsen = kind === 'onsen';
    winter.forEach((m) => { m.visible = !onsen; });
    towel.visible = onsen;
  }
  return { root, bob, head, legL, legR, armL, armR, tail, scarfTail, setOutfit };
}
