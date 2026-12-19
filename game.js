
/* =========================================================
   소원 등불 · wish-lantern
   Three.js 3D winter village walking mini-game
   ========================================================= */

import { loadLanterns, postLantern, validateWish, isConfigured } from './lanterns.js?v=20261219k';
import {
  audioInit, bell, sfxCollect, sfxStep, sfxJump, sfxFlip, sfxIgnite, sfxFinale,
  isMuted, setMuted, audioSuspend, audioResume, musicNewYear, musicStop, musicPreload
} from './audio.js?v=20261219k';

import { cardCanvas, buildWishCard, wrapBalanced, getCardUrl, clearCardUrl, DEFAULT_WISH } from './card.js?v=20261219k';
import { createBgm } from './bgm.js?v=20261219k';
import { getStyle, makePaperTexture } from './lantern-style.js?v=20261219k';
import { initCraft } from './craft.js?v=20261219k';
import { initShare } from './share.js?v=20261219k';
import { createSheep } from './sheep.js?v=20261219k';
import { initNewYear } from './newyear.js?v=20261219k';
import { loadSnowmen, postSnowman } from './snowmen.js?v=20261219k';
import { createLambs } from './lambs.js?v=20261219k';
import { buildProps } from './props.js?v=20261219k';
import { initMultiplayer } from './remote-players.js?v=20261219k';
import {
  clamp, lerp, smooth, easeInOut, rnd, rndRange, STREAM_Z, STREAM_HALF, pathX, groundHeightBase, groundHeight,
  BX, BZ, BRIDGE_LEN, BRIDGE_W, BY, CABIN_Z, CABIN_X, CAMP_Z, CAMP_X, CAMP_GY, START_Z, START_X,
  BOARD_Z, BOARD_OFF, BOARD_X, BOARD_GY, BOARD_RADIUS, BOARD_YAW, MOVE_SPEED, SNOW_Z, SNOW_X, CABIN_GY,
  POND_X, POND_Z, POND_RX, POND_RZ, POND_GY, inPond, SB_X, SB_Z,
  onBridge, floorAt
} from './world.js?v=20261219k';

const SOURCES = [
  './vendor/three.module.min.js',   /* r170 최소화(≈0.7MB) → 실패 시 원본 */
  './vendor/three.module.js'
];   /* 외부 CDN 폴백은 공급망 위험(CDN 변조)이 있어 제거 : 같은 출처의 두 파일만 사용 */
let THREE = null, lastErr = null;
for (const src of SOURCES) {
  try { THREE = await import(src); break; } catch (e) { lastErr = e; }
}
if (!THREE) {
  document.getElementById('fatal').style.display = 'flex';
  console.error('three.js load failed', lastErr);
  throw lastErr || new Error('three.js load failed');
}

/* 오두막 문 앞(오두막은 -90° 돌아 서 있어 문은 길 쪽을 봅니다) */
const CABIN_DOOR = new THREE.Vector3(CABIN_X - 2.08, CABIN_GY + 1.0, CABIN_Z - 0.7);

/* 움직임 줄이기 설정(OS) : 눈 내림 속도·반짝이 연출을 줄인다 */
const REDUCE_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/* 모달 접근성 : 열 때 포커스 이동 → Tab 순환 → 닫으면 원래 자리로 */
const focusTrap = { el: null, prev: null };
function trapOpen(overlay, focusEl) {
  focusTrap.el = overlay;
  focusTrap.prev = document.activeElement;
  if (focusEl) { try { focusEl.focus({ preventScroll: true }); } catch (e) { /* silent */ } }
}
function trapClose() {
  const prev = focusTrap.prev;
  focusTrap.el = null; focusTrap.prev = null;
  if (prev && prev.focus) { try { prev.focus({ preventScroll: true }); } catch (e) { /* silent */ } }
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || !focusTrap.el || focusTrap.el.hidden) return;
  const f = Array.from(focusTrap.el.querySelectorAll('button, [href], input, [tabindex]:not([tabindex="-1"])'))
    .filter((n) => !n.disabled && n.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  else if (!focusTrap.el.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
});

/* ---------------- renderer / scene ---------------- */
const canvas = document.getElementById('scene');
let renderer;
try {
  /* 안티앨리어싱은 렌더러 생성 시에만 정할 수 있어서, 이전 방문에서 품질이 2단계 이하로 내려갔다면 처음부터 끈다 */
  let savedQ = 0;
  try {
    const m = /[?&]q=([0-3])\b/.exec(location.search);
    savedQ = m ? +m[1] : (parseInt(localStorage.getItem('wl_q') || '0', 10) || 0);
  } catch (e) { savedQ = 0; }
  renderer = new THREE.WebGLRenderer({ canvas, antialias: savedQ < 2, powerPreference: 'high-performance' });
} catch (e) {
  document.getElementById('fatal').style.display = 'flex';
  throw e;
}
const DPR = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(DPR);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;

const scene = new THREE.Scene();
const FOG_COLOR = 0xe9d6d2;   /* 은은한 노을빛 안개 */
scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0086);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 400);
camera.position.set(0, 6, 14);

/* sky dome */
const skyMat = new THREE.ShaderMaterial({
  uniforms: {
    topCol: { value: new THREE.Color(0x7f9ddc) },
    midCol: { value: new THREE.Color(0xd5bad2) },
    botCol: { value: new THREE.Color(0xffd3a6) }
  },
  vertexShader: `
    varying vec3 vPos;
    void main(){
      vPos = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform vec3 topCol; uniform vec3 midCol; uniform vec3 botCol;
    varying vec3 vPos;
    void main(){
      float h = normalize(vPos).y;
      vec3 c = mix(botCol, midCol, smoothstep(-0.05, 0.30, h));
      c = mix(c, topCol, smoothstep(0.25, 0.95, h));
      gl_FragColor = vec4(c, 1.0);
    }`,
  side: THREE.BackSide, depthWrite: false, fog: false
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 16), skyMat);
scene.add(sky);

/* lights */
const hemi = new THREE.HemisphereLight(0xc8cfe8, 0xeedfd8, 0.8);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffe0bb, 1.62);
sun.position.set(28, 42, 22);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -22;
sun.shadow.camera.right = 22;
sun.shadow.camera.top = 22;
sun.shadow.camera.bottom = -22;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 120;
sun.shadow.bias = -0.0012;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(sun.target);

/* ---------------- 품질 단계 (저사양 대응) ----------------
   0 최고 → 3 최저. 프레임이 계속 느리면 한 단계씩 내려가고(올라가진 않음 = 깜빡임 방지),
   마지막 단계를 localStorage에 기억해 다음 방문은 처음부터 그 단계로 시작한다.
   ?q=0~3 으로 강제 지정 가능(저장값도 덮어씀). */
const QUALITY = [
  { dpr: Math.min(DPR, 2),    shadow: 1024 },
  { dpr: Math.min(DPR, 1.5),  shadow: 1024 },
  { dpr: Math.min(DPR, 1.25), shadow: 512 },
  { dpr: 1,                   shadow: 0 }
];
let qLevel = 0;
function applyQuality(level) {
  qLevel = Math.max(0, Math.min(QUALITY.length - 1, level | 0));
  const q = QUALITY[qLevel];
  renderer.setPixelRatio(q.dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  if (q.shadow === 0) {
    sun.castShadow = false;
  } else {
    sun.castShadow = true;
    if (sun.shadow.mapSize.x !== q.shadow) {
      sun.shadow.mapSize.set(q.shadow, q.shadow);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
  }
  try { localStorage.setItem('wl_q', String(qLevel)); } catch (e) { /* silent */ }
}
(function initQuality() {
  let lv = 0;
  const m = /[?&]q=([0-3])\b/.exec(location.search);
  if (m) lv = +m[1];
  else {
    try { lv = parseInt(localStorage.getItem('wl_q') || '0', 10) || 0; } catch (e) { lv = 0; }
  }
  if (lv > 0) applyQuality(lv);
})();

const rimLight = new THREE.DirectionalLight(0x9fc3f0, 0.5);
rimLight.position.set(-26, 18, -30);
scene.add(rimLight);

/* ---------------- ground ---------------- */
const GROUND_SIZE = 220;
const SEG = 112;
const groundGeo = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE, SEG, SEG);
groundGeo.rotateX(-Math.PI / 2);
{
  const pos = groundGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cA = new THREE.Color(0xfbfdff), cB = new THREE.Color(0xd7e6f6), cC = new THREE.Color(0xc3d8ef);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const y = groundHeight(x, z);
    pos.setY(i, y);
    const n = (Math.sin(x * 0.6) * Math.cos(z * 0.55) + Math.sin(x * 1.7 + z * 0.9) * 0.5) * 0.5 + 0.5;
    tmp.copy(cA).lerp(n > 0.5 ? cB : cC, 0.42 + n * 0.52);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  groundGeo.computeVertexNormals();
}
const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0, flatShading: true });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.receiveShadow = true;
scene.add(ground);

/* trodden path ribbon */
{
  const pts = [];
  for (let z = 46; z >= -70; z -= 1.4) pts.push({ z, x: pathX(z) });
  const w = 2.6;
  const verts = [];
  const idx = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const pn = pts[Math.min(i + 1, pts.length - 1)];
    const pp = pts[Math.max(i - 1, 0)];
    const tx = pn.x - pp.x, tz = pn.z - pp.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len, nz = tx / len;
    const y = (i > 0 && false) ? 0 : 0;
    const lx = p.x + nx * w, lz = p.z + nz * w;
    const rx = p.x - nx * w, rz = p.z - nz * w;
    verts.push(lx, floorAt(lx, lz) + 0.06, lz);
    verts.push(rx, floorAt(rx, rz) + 0.06, rz);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({
    color: 0xdce7f4, roughness: 1, metalness: 0,
    transparent: true, opacity: 0.85, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  });
  const pathMesh = new THREE.Mesh(g, m);
  pathMesh.receiveShadow = false;
  scene.add(pathMesh);
}

/* ---------------- snow sparkle on ground (subtle points) ---------------- */
/* ---------------- trees (instanced) ---------------- */
const treeData = [];
{
  const startZ = 44, endZ = -84;
  for (let z = startZ; z > endZ; z -= 3.6) {
    const cx = pathX(z);
    for (let side = -1; side <= 1; side += 2) {
      if (rnd() < 0.3) continue;
      const off = rndRange(9, 26) * side;
      const x = cx + off + rndRange(-1, 1);
      const zz = z + rndRange(-1, 1);
      if (Math.abs(x - BX) < 7 && Math.abs(zz - BZ) < 8) continue;
      if (Math.abs(x - pathX(zz)) < 8.5) continue;
      if (Math.hypot(x - CABIN_X, zz - CABIN_Z) < 7.5) continue;
      if (Math.hypot(x - BOARD_X, zz - BOARD_Z) < 9) continue;
      if (Math.hypot(x - SB_X, zz - SB_Z) < 17) continue;
      if (Math.hypot((x - POND_X) / (POND_RX + 4), (zz - POND_Z) / (POND_RZ + 4)) < 1) continue;
      const campD = Math.hypot(x - CAMP_X, zz - CAMP_Z);
      if (campD < 6.8) continue;
      if (Math.abs(x) > 74 || Math.abs(zz) > 74) continue;
      treeData.push({ x, z: zz, s: rndRange(0.72, 1.35), r: rndRange(0, Math.PI * 2) });
    }
  }
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2, rad = rndRange(30, 74);
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    if (Math.abs(x - pathX(z)) < 6) continue;
    if (Math.hypot(x - CABIN_X, z - CABIN_Z) < 8) continue;
    if (Math.hypot(x - CAMP_X, z - CAMP_Z) < 7) continue;
    if (Math.hypot(x - SB_X, z - SB_Z) < 17) continue;
    if (Math.hypot((x - POND_X) / (POND_RX + 4), (z - POND_Z) / (POND_RZ + 4)) < 1) continue;
    treeData.push({ x, z, s: rndRange(0.8, 1.5), r: rnd() * Math.PI * 2 });
  }
}

function makeInstanced(geo, mat, list, place, castShadow = true) {
  const mesh = new THREE.InstancedMesh(geo, mat, list.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  list.forEach((d, i) => {
    place(d, p, s, q, m4);
    m4.compose(p, q, s);
    mesh.setMatrixAt(i, m4);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = false;
  scene.add(mesh);
  return mesh;
}

{
  const trunkGeo = new THREE.CylinderGeometry(0.15, 0.22, 1, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4232, roughness: 0.95, flatShading: true });
  makeInstanced(trunkGeo, trunkMat, treeData, (d, p, s, q) => {
    const gy = groundHeight(d.x, d.z);
    p.set(d.x, gy + 0.5 * d.s, d.z); s.set(d.s, d.s, d.s); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.r);
  });

  const coneGeo = new THREE.ConeGeometry(1, 1, 7);
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x2f5145, roughness: 0.9, flatShading: true });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.86, flatShading: true });

  const layers = [];
  treeData.forEach((d) => {
    const gy = groundHeight(d.x, d.z);
    for (let l = 0; l < 3; l++) {
      const rad = (1.42 - l * 0.34) * d.s;
      const h = 1.55 * d.s;
      const y = gy + (1.0 + l * 0.78) * d.s + h * 0.42;
      layers.push({ x: d.x, y, z: d.z, rad, h, r: d.r, l });
    }
  });
  makeInstanced(coneGeo, pineMat, layers, (d, p, s, q) => {
    p.set(d.x, d.y, d.z); s.set(d.rad, d.h, d.rad); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.r);
  });
  makeInstanced(coneGeo, snowMat, layers, (d, p, s, q) => {
    p.set(d.x, d.y + d.h * 0.30, d.z); s.set(d.rad * 0.99, d.h * 0.42, d.rad * 0.99); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.r);
  });
}

/* rocks */
{
  const rockGeo = new THREE.DodecahedronGeometry(0.6, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xdfe9f5, roughness: 0.95, flatShading: true });
  const rocks = [];
  for (let i = 0; i < 22; i++) {
    const z = rndRange(-66, 44);
    const x = pathX(z) + rndRange(-24, 24);
    if (Math.abs(x - pathX(z)) < 9) continue;
    if (Math.hypot(x - CABIN_X, z - CABIN_Z) < 5) continue;
    if (Math.hypot(x - BOARD_X, z - BOARD_Z) < 8) continue;
    if (Math.hypot((x - POND_X) / (POND_RX + 0.8), (z - POND_Z) / (POND_RZ + 0.8)) < 1) continue;
    if (Math.hypot(x - SB_X, z - SB_Z) < 13 || Math.hypot((x - POND_X) / (POND_RX + 3), (z - POND_Z) / (POND_RZ + 3)) < 1) continue;
    rocks.push({ x, z, s: rndRange(0.5, 1.5), r: rnd() * 6.28 });
  }
  makeInstanced(rockGeo, rockMat, rocks, (d, p, s, q) => {
    p.set(d.x, groundHeight(d.x, d.z) + 0.16 * d.s, d.z);
    s.set(d.s, d.s * 0.72, d.s);
    q.setFromEuler(new THREE.Euler(rnd() * 0.4, d.r, rnd() * 0.4));
  });
}

/* ---------------- lanterns ---------------- */
const lanternGlowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255,205,140,1)');
  rg.addColorStop(0.28, 'rgba(255,180,105,.55)');
  rg.addColorStop(1, 'rgba(255,160,80,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const warmLights = [];
const lampGlassMat = new THREE.MeshStandardMaterial({ color: 0xffd9a2, emissive: 0xffb066, emissiveIntensity: 1.9, roughness: 0.5 });
const postMat = new THREE.MeshStandardMaterial({ color: 0x32302c, roughness: 0.82, metalness: 0.12 });
const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xf6faff, roughness: 0.85, flatShading: true });
const woodMat = new THREE.MeshStandardMaterial({ color: 0x6d4b36, roughness: 0.9, flatShading: true });

function glowSprite(color, scale, tex) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex || lanternGlowTex, color: color, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.85
  }));
  s.scale.set(scale, scale, 1);
  return s;
}

function addLantern(x, z, withLight) {
  const gy = groundHeight(x, z);
  const g = new THREE.Group();
  g.position.set(x, gy, z);

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 2.9, 6), postMat);
  post.position.y = 1.45; post.castShadow = true;
  g.add(post);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.07, 0.07), postMat);
  arm.position.set(0.28, 2.86, 0); g.add(arm);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.22, 4), postMat);
  cap.position.set(0.55, 3.2, 0); cap.rotation.y = Math.PI / 4; g.add(cap);

  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 0.26), lampGlassMat);
  glass.position.set(0.55, 3.0, 0); g.add(glass);

  const capSnow = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.12, 4), snowCapMat);
  capSnow.position.set(0.55, 3.3, 0); capSnow.rotation.y = Math.PI / 4; g.add(capSnow);

  const baseSnow = new THREE.Mesh(new THREE.SphereGeometry(0.3, 7, 5), snowCapMat);
  baseSnow.position.y = 0.04; baseSnow.scale.set(1, 0.4, 1); g.add(baseSnow);

  const halo = glowSprite(0xffb877, 1.55);
  halo.position.set(0.55, 3.0, 0);
  halo.material.opacity = 0.55;
  g.add(halo);

  if (withLight) {
    const pl = new THREE.PointLight(0xffb070, 9, 17, 2);
    pl.position.set(0.55, 2.95, 0);
    g.add(pl);
    warmLights.push({ light: pl, base: 9, phase: Math.random() * 6.28 });
  }
  scene.add(g);
  return g;
}

[20, 8, -8, -26, -42, -52].forEach((z, i) => {
  const side = i % 2 === 0 ? 1 : -1;
  addLantern(pathX(z) + side * 3.4, z, i % 2 === 0);
});

/* ---------------- 소원 게시판 : 마을 입구 나무 판 ---------------- */
const wishBoard = (() => {
  const g = new THREE.Group();
  g.position.set(BOARD_X, BOARD_GY - 0.05, BOARD_Z);
  g.rotation.y = BOARD_YAW;
  g.scale.setScalar(2.3);   /* 멀리서도 눈에 띄게 크게 */

  const woodA = new THREE.MeshStandardMaterial({ color: 0x6b4830, roughness: 0.93, flatShading: true });
  const woodB = new THREE.MeshStandardMaterial({ color: 0x4e3220, roughness: 0.95, flatShading: true });
  const corkM = new THREE.MeshStandardMaterial({ color: 0xb3844c, roughness: 1, flatShading: true });
  const roofM = new THREE.MeshStandardMaterial({ color: 0x7b4630, roughness: 0.9, flatShading: true });
  const snowM = new THREE.MeshStandardMaterial({ color: 0xf8fbff, roughness: 0.86, flatShading: true });

  /* 기둥 두 개 + 받침 */
  [-1.66, 1.66].forEach((x) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 2.92, 7), woodA);
    post.position.set(x, 1.48, 0); post.castShadow = true; g.add(post);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.22, 7), woodB);
    foot.position.set(x, 0.09, 0); g.add(foot);
  });

  /* 위 가로대 + 지붕 */
  const beam = new THREE.Mesh(new THREE.BoxGeometry(3.86, 0.17, 0.17), woodB);
  beam.position.set(0, 2.84, 0); beam.castShadow = true; g.add(beam);

  [-1, 1].forEach((s) => {
    const plane = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.11, 1.16), roofM);
    plane.position.set(0, 3.02, s * 0.44);
    plane.rotation.x = -s * 0.4;
    plane.castShadow = true; g.add(plane);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(4.34, 0.1, 1.2), snowM);
    cap.position.set(0, 3.12, s * 0.45);
    cap.rotation.x = -s * 0.4;
    cap.castShadow = true; g.add(cap);
  });
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 4.34, 6), woodB);
  ridge.position.set(0, 3.28, 0); ridge.rotation.z = Math.PI / 2; g.add(ridge);

  /* 코르크 판 + 나무 테두리 */
  const panel = new THREE.Mesh(new THREE.BoxGeometry(3.3, 1.72, 0.12), corkM);
  panel.position.set(0, 1.72, 0.03); panel.castShadow = true; panel.receiveShadow = true; g.add(panel);
  [[3.46, 0.14, 2.62], [3.46, 0.14, 0.82]].forEach(([w, h, yy]) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), woodA);
    bar.position.set(0, yy, 0.02); g.add(bar);
  });
  [-1, 1].forEach((s) => {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.86, 0.2), woodA);
    side.position.set(s * 1.66, 1.72, 0.02); g.add(side);
  });

  /* 따뜻한 불빛 : 지붕 아래 작은 등 */
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xffd9a2, emissive: 0xffa04a, emissiveIntensity: 2.4, roughness: 0.5 })
  );
  bulb.position.set(0, 2.6, 0.16); g.add(bulb);
  const bulbCap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.1, 7), woodB);
  bulbCap.position.set(0, 2.73, 0.16); g.add(bulbCap);
  const bulbGlow = glowSprite(0xffb066, 1.85);
  bulbGlow.material.opacity = 0.6;
  bulbGlow.position.set(0, 2.6, 0.2);
  g.add(bulbGlow);
  const bulbLight = new THREE.PointLight(0xffa860, 5.5, 13, 2);
  bulbLight.position.set(0, 2.6, 0.5);
  g.add(bulbLight);

  /* 간판 : 소원 게시판 */
  const plateTex = (() => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 84;
    const q = c.getContext('2d');
    q.fillStyle = '#FFF3D6'; q.fillRect(0, 0, 320, 84);
    q.strokeStyle = '#3A2A1B'; q.lineWidth = 8; q.strokeRect(5, 5, 310, 74);
    q.fillStyle = '#3A2A1B';
    q.textAlign = 'center'; q.textBaseline = 'middle';
    q.font = '900 38px "Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
    q.fillText('소원 게시판', 160, 46);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(2.36, 0.36),
    new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.88, emissive: 0x2a1e12, emissiveIntensity: 0.6 })
  );
  plate.position.set(0, 2.35, 0.1);
  g.add(plate);

  /* 판에 붙은 소원 메모지들 */
  const notePalette = [
    ['#FFF0A8', '#8a6a2a'], ['#CFE9C6', '#3f6a37'], ['#F8D3DA', '#8a4356'],
    ['#CFE0F5', '#3a587f'], ['#FFF9E4', '#7a6440'], ['#F3D8B8', '#7a5230'],
    ['#E6D9F3', '#5d477e'], ['#FBE3C2', '#8a5a24']
  ];
  function noteTexture(bg, ink) {
    const c = document.createElement('canvas'); c.width = 96; c.height = 112;
    const q = c.getContext('2d');
    q.fillStyle = bg; q.fillRect(0, 0, 96, 112);
    q.strokeStyle = 'rgba(58,40,22,.22)'; q.lineWidth = 3; q.strokeRect(1.5, 1.5, 93, 109);
    q.fillStyle = ink; q.globalAlpha = 0.5;
    let y = 28;
    for (let i = 0; i < 5; i++) {
      q.fillRect(12, y, 32 + ((i * 31) % 42), 4);
      y += 15;
    }
    q.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const noteTexs = notePalette.map(([bg, ink]) => noteTexture(bg, ink));
  const noteGeo = new THREE.PlaneGeometry(0.44, 0.5);
  const noteMeshes = [];
  for (let i = 0; i < 12; i++) {
    const col = i % 4, row = Math.floor(i / 4);
    const tex = noteTexs[(i * 3 + row) % noteTexs.length];
    const m = new THREE.Mesh(noteGeo, new THREE.MeshStandardMaterial({
      map: tex, roughness: 0.95, emissive: 0x352614, emissiveIntensity: 0.28
    }));
    m.position.set(-1.11 + col * 0.74, 1.94 - row * 0.5, 0.1);
    m.rotation.z = (rnd() - 0.5) * 0.18;
    g.add(m);
    noteMeshes.push(m);
  }

  /* 아래쪽 : 눈 쌓인 받침 · 작은 화분 같은 소품 */
  const drift = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 7), snowM);
  drift.position.set(0, 0.02, 0.18);
  drift.scale.set(2.5, 0.16, 0.9);
  g.add(drift);

  scene.add(g);
  return { group: g, light: bulbLight, glow: bulbGlow, notes: noteMeshes };
})();

/* ---------------- path fences ---------------- */
{
  const posts = [];
  const boardSide = BOARD_OFF < 0 ? -1 : 1;
  for (let z = 42; z > -58; z -= 3.1) {
    if (Math.abs(z - BZ) < 9) continue;
    const cx = pathX(z);
    [-1, 1].forEach((side) => {
      /* 소원 게시판 앞은 울타리를 벌려 둔다(들어가려는 자리) */
      if (side === boardSide && Math.abs(z - BOARD_Z) < 7) return;
      posts.push({ x: cx + side * 3.3, z: z + side * 0.25, h: 1.1 + rnd() * 0 });
    });
  }
  const postGeo = new THREE.BoxGeometry(0.115, 0.8, 0.115);
  const postMatF = new THREE.MeshStandardMaterial({ color: 0x5e4531, roughness: 0.95, flatShading: true });
  makeInstanced(postGeo, postMatF, posts, (d, p2, s2, q) => {
    p2.set(d.x, groundHeight(d.x, d.z) + 0.34, d.z);
    s2.set(1, d.h, 1);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 0.5);
  });
  const capGeo = new THREE.SphereGeometry(0.1, 6, 5);
  makeInstanced(capGeo, snowCapMat, posts, (d, p2, s2, q) => {
    p2.set(d.x, groundHeight(d.x, d.z) + 0.34 + 0.4 * d.h, d.z);
    s2.set(1.2, 0.7, 1.2);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
  }, false);
}

/* ---------------- cabin ---------------- */
const cabinWindows = [];
{
  const g = new THREE.Group();
  g.position.set(CABIN_X, CABIN_GY, CABIN_Z);
  g.rotation.y = -Math.PI / 2;

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x7d5539, roughness: 0.93, flatShading: true });
  const wallDark = new THREE.MeshStandardMaterial({ color: 0x5a3a26, roughness: 0.95, flatShading: true });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8d8b85, roughness: 1, flatShading: true });

  const base = new THREE.Mesh(new THREE.BoxGeometry(5.3, 0.55, 4.4), stoneMat);
  base.position.y = 0.27; base.castShadow = true; base.receiveShadow = true; g.add(base);

  const walls = new THREE.Mesh(new THREE.BoxGeometry(4.9, 2.5, 4.0), wallMat);
  walls.position.y = 1.8; walls.castShadow = true; walls.receiveShadow = true; g.add(walls);

  for (let i = 0; i < 4; i++) {
    const y = 1.0 + i * 0.55;
    [-1, 1].forEach((s) => {
      const groove = new THREE.Mesh(new THREE.BoxGeometry(4.94, 0.045, 0.05), wallDark);
      groove.position.set(0, y, s * 2.01); g.add(groove);
      const grooveX = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 4.04), wallDark);
      grooveX.position.set(s * 2.46, y, 0); g.add(grooveX);
    });
  }
  [[-2.42, -1.96], [-2.42, 1.96], [2.42, -1.96], [2.42, 1.96]].forEach((p) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.55, 0.26), wallDark);
    post.position.set(p[0], 1.8, p[1]); post.castShadow = true; g.add(post);
  });

  /* gable roof (triangular prism) */
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x6f4a33, roughness: 0.92, flatShading: true });
  const roofSnowMat = new THREE.MeshStandardMaterial({ color: 0xf8fbff, roughness: 0.86, flatShading: true });
  function roofPrism(w, d, h) {
    const w2 = w / 2, d2 = d / 2;
    const v = [];
    const A = [-w2, 0, d2], B = [w2, 0, d2], C = [w2, h, 0], D = [-w2, h, 0];
    const E = [-w2, 0, -d2], F = [w2, 0, -d2], G = [w2, h, 0], H = [-w2, h, 0];
    const push = (a, b, c) => v.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    push(A, B, C); push(A, C, D);
    push(F, E, H); push(F, H, G);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geo.computeVertexNormals();
    return geo;
  }
  const roof = new THREE.Mesh(roofPrism(5.8, 5.0, 1.52), roofMat);
  roof.position.y = 3.02;
  roof.castShadow = true;
  g.add(roof);
  const roofSnow = new THREE.Mesh(roofPrism(5.92, 5.2, 1.58), roofSnowMat);
  roofSnow.position.y = 3.07;
  roofSnow.castShadow = true;
  g.add(roofSnow);

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-2.45, 0);
  gableShape.lineTo(2.45, 0);
  gableShape.lineTo(0, 1.5);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.16, bevelEnabled: false });
  [-1, 1].forEach((s) => {
    const gable = new THREE.Mesh(gableGeo, wallMat);
    gable.position.set(0, 3.05, s > 0 ? 2.2 : -2.36);
    gable.castShadow = true;
    g.add(gable);
  });

  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.16, 1.94, 0.12), wallDark);
  doorFrame.position.set(-0.7, 0.99, 2.02); g.add(doorFrame);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.78, 0.14), new THREE.MeshStandardMaterial({ color: 0x4a3125, roughness: 0.9, flatShading: true }));
  door.position.set(-0.7, 0.94, 2.08); g.add(door);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), new THREE.MeshStandardMaterial({ color: 0xd8a961, roughness: 0.5, metalness: 0.5 }));
  knob.position.set(-0.34, 0.9, 2.16); g.add(knob);

  const winGlassMat = new THREE.MeshStandardMaterial({ color: 0xffd7a0, emissive: 0xffb15c, emissiveIntensity: 1.5, roughness: 0.55 });
  [[1.35, 1.85]].forEach((p) => {
    const wz = p[1] > 2 ? 2.0 : 2.02;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.86, 0.12), wallDark);
    frame.position.set(p[0], p[1], wz); g.add(frame);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.68, 0.1), winGlassMat);
    glass.position.set(p[0], p[1], wz + 0.05); g.add(glass);
    const mv = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.68, 0.06), wallDark);
    mv.position.set(p[0], p[1], wz + 0.09); g.add(mv);
    const mh = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.05, 0.06), wallDark);
    mh.position.set(p[0], p[1], wz + 0.09); g.add(mh);
    const wg = glowSprite(0xffb36b, 1.05);
    wg.position.set(p[0], p[1], wz + 0.24);
    wg.material.opacity = 0.44;
    g.add(wg);
    cabinWindows.push({ glass: winGlassMat, sprite: wg });
  });

  const attic = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 12), winGlassMat);
  attic.rotation.x = Math.PI / 2;
  attic.position.set(0, 3.62, 2.4);
  g.add(attic);
  const atticRim = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.035, 6, 14), wallDark);
  atticRim.position.set(0, 3.62, 2.42);
  g.add(atticRim);

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.7, 0.62), stoneMat);
  chimney.position.set(1.5, 3.75, -1.05); chimney.castShadow = true; g.add(chimney);
  const chimSnow = new THREE.Mesh(new THREE.SphereGeometry(0.44, 8, 6), snowCapMat);
  chimSnow.position.set(1.5, 4.6, -1.05); chimSnow.scale.set(1, 0.45, 1); g.add(chimSnow);

  const doorLight = new THREE.PointLight(0xffab55, 6.5, 13, 2);
  doorLight.position.set(-0.2, 1.7, 2.8); g.add(doorLight);
  warmLights.push({ light: doorLight, base: 6.5, phase: 1.7 });

  const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 0.7), woodMat);
  step.position.set(-0.7, 0.11, 2.45); step.castShadow = true; g.add(step);

  scene.add(g);
}

/* ---------------- bridge ---------------- */
let bridgeGroup = null;
{
  const g = new THREE.Group();
  g.position.set(BX, BY, BZ);
  const plankMat = new THREE.MeshStandardMaterial({ color: 0x7c583d, roughness: 0.92, flatShading: true });

  const deckN = 13;
  for (let i = 0; i < deckN; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(BRIDGE_W, 0.15, BRIDGE_LEN / deckN - 0.06), plankMat);
    p.position.set(0, -0.075, -BRIDGE_LEN / 2 + (i + 0.5) * (BRIDGE_LEN / deckN));
    p.castShadow = true; p.receiveShadow = true;
    g.add(p);
  }
  [-1, 1].forEach((s) => {
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, BRIDGE_LEN), postMat);
    railTop.position.set(s * (BRIDGE_W / 2 - 0.08), 0.98, 0);
    g.add(railTop);
    const railTopSnow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, BRIDGE_LEN), snowCapMat);
    railTopSnow.position.set(s * (BRIDGE_W / 2 - 0.08), 1.07, 0);
    g.add(railTopSnow);
    for (let i = 0; i < 5; i++) {
      const zz = -BRIDGE_LEN / 2 + 0.6 + i * ((BRIDGE_LEN - 1.2) / 4);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.02, 0.11), postMat);
      post.position.set(s * (BRIDGE_W / 2 - 0.08), 0.5, zz);
      post.castShadow = true; g.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), snowCapMat);
      cap.position.set(s * (BRIDGE_W / 2 - 0.08), 1.04, zz); g.add(cap);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, BRIDGE_LEN), postMat);
    beam.position.set(s * (BRIDGE_W / 2 - 0.15), -0.24, 0); g.add(beam);
    [-1, 1].forEach((e) => {
      const pile = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.6, 0.22), postMat);
      pile.position.set(s * (BRIDGE_W / 2 - 0.15), -1.3, e * (BRIDGE_LEN / 2 - 0.4));
      g.add(pile);
    });
  });
  bridgeGroup = g;
  scene.add(g);
}

/* ---------------- 얼어붙은 개울 (다리 아래 빙판 + 다리 반사) ---------------- */
const ICE_DROP = 0.95;
const ICE_Z_HALF = 6.7;
function iceY(x, z) { return groundHeightBase(x, z) - ICE_DROP; }
const ICE_AT_BRIDGE = iceY(BX, BZ);
const iceMat = new THREE.ShaderMaterial({
  uniforms: {
    uTime: { value: 0 },
    uSun: { value: new THREE.Vector3(28, 42, 22).normalize() },
    uNight: { value: 0 },
    uZ: { value: STREAM_Z }
  },
  vertexShader: `
    attribute float aEdge;
    varying vec3 vW;
    varying vec3 vN;
    varying float vEdge;
    void main(){
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vW = wp.xyz;
      vN = normalize(mat3(modelMatrix) * normal);
      vEdge = aEdge;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: `
    uniform float uTime;
    uniform vec3 uSun;
    uniform float uNight;
    uniform float uZ;
    varying vec3 vW;
    varying vec3 vN;
    varying float vEdge;

    float lineMask(float v){ return pow(1.0 - abs(sin(v)), 90.0); }

    void main(){
      vec3 N = normalize(vN);
      vec3 V = normalize(cameraPosition - vW);
      float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.2);

      /* 가운데는 깊고 투명한 빙록, 가장자리는 하얀 서리 */
      float mid = 1.0 - smoothstep(0.0, 5.4, abs(vW.z - uZ));
      vec3 deep = vec3(0.13, 0.31, 0.42);
      vec3 pale = vec3(0.60, 0.78, 0.88);
      vec3 col = mix(pale, deep, mid * 0.82);

      /* 서리 낄 결정(facets) */
      float facet = sin(vW.x * 1.7 + vW.z * 2.3) * sin(vW.z * 3.1 - vW.x * 0.9);
      col += vec3(0.55, 0.72, 0.86) * smoothstep(0.62, 0.98, facet) * 0.16;

      /* 균열 */
      vec2 p = vW.xz;
      float cr = lineMask(p.x * 0.62 + sin(p.y * 0.29) * 2.3) * 0.55
               + lineMask(p.y * 0.94 + sin(p.x * 0.41) * 1.7) * 0.45;
      col += vec3(0.86, 0.96, 1.0) * cr * 0.30;

      /* 햇빛 반짝임 + 잔물결 글린트 */
      vec3 H = normalize(uSun + V);
      float spec = pow(max(dot(N, H), 0.0), 140.0);
      float tw = sin(p.x * 5.1 + uTime * 0.5) * sin(p.y * 6.3 - uTime * 0.37)
               + sin(p.x * 9.7 - uTime * 0.61) * 0.55;
      float sparkle = smoothstep(0.9, 1.25, tw) * 0.9;

      col += vec3(0.92, 0.97, 1.0) * (fres * 0.62 + spec * 1.6 + sparkle * (0.28 + uNight * 0.5));
      col += vec3(0.35, 0.45, 0.55) * uNight * 0.12;

      float a = (0.80 + fres * 0.18) * smoothstep(0.0, 0.34, vEdge);
      gl_FragColor = vec4(col, a);
    }`,
  transparent: true,
  depthWrite: true
});
{
  const xs = [], zs = [];
  for (let x = -66; x <= 66.001; x += 2.2) xs.push(x);
  for (let z = STREAM_Z - ICE_Z_HALF; z <= STREAM_Z + ICE_Z_HALF + 0.001; z += 1.1) zs.push(z);
  const nx = xs.length;
  const pos = [], edge = [], idx = [];
  zs.forEach((z) => {
    xs.forEach((x) => {
      pos.push(x, iceY(x, z) + Math.sin(x * 0.7 + z * 0.9) * 0.018, z);
      const t = clamp(Math.abs(z - STREAM_Z) / ICE_Z_HALF, 0, 1);
      edge.push(1 - t * t);
    });
  });
  for (let j = 0; j < zs.length - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, iceMat);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  scene.add(mesh);
}

/* 빙판에 비친 다리 그림자 (진짜 거울처럼) */
if (bridgeGroup) {
  const mirror = bridgeGroup.clone(true);
  mirror.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.receiveShadow = false;
    const m = o.material.clone();
    m.transparent = true;
    m.opacity = 0.22;
    m.depthWrite = false;
    m.side = THREE.DoubleSide;
    if (m.color) m.color.offsetHSL(0, -0.12, 0.06);
    o.material = m;
    o.renderOrder = 1;
  });
  mirror.position.y = 2 * ICE_AT_BRIDGE - BY + 0.04;
  mirror.scale.y = -1;
  scene.add(mirror);
}
/* ---------------- 얼어붙은 빙판 연못 (스케이트 존) ---------------- */
const pondFx = null && (() => {
  const g = new THREE.Group();
  g.position.set(POND_X, POND_GY, POND_Z);
  const pr = (i) => { const v = Math.sin(i * 12.9898 + 4.1414) * 43758.5453; return v - Math.floor(v); };

  /* 얼음 텍스처 : 하늘빛 얼음 + 하얀 스케이트 자국 */
  const ic = document.createElement('canvas'); ic.width = ic.height = 256;
  const ig = ic.getContext('2d');
  const rg = ig.createRadialGradient(128, 128, 8, 128, 128, 132);
  rg.addColorStop(0, '#e4f5ff'); rg.addColorStop(0.55, '#aedcf8'); rg.addColorStop(1, '#7ebbe6');
  ig.fillStyle = rg; ig.fillRect(0, 0, 256, 256);
  ig.lineCap = 'round';
  for (let i = 0; i < 22; i++) {
    const x = 30 + pr(i) * 196, y = 30 + pr(i + 50) * 196;
    const a = pr(i + 90) * Math.PI, len = 14 + pr(i + 7) * 30;
    ig.strokeStyle = 'rgba(255,255,255,' + (0.22 + pr(i + 13) * 0.3).toFixed(2) + ')';
    ig.lineWidth = 1.4 + pr(i + 21) * 1.4;
    ig.beginPath(); ig.moveTo(x, y); ig.quadraticCurveTo(x + Math.cos(a) * len * 0.6 + 6, y + Math.sin(a) * len * 0.6 - 5, x + Math.cos(a) * len, y + Math.sin(a) * len); ig.stroke();
  }
  const iceTex = new THREE.CanvasTexture(ic);
  if (THREE.SRGBColorSpace) iceTex.colorSpace = THREE.SRGBColorSpace;
  const iceDiscMat = new THREE.MeshStandardMaterial({
    map: iceTex, color: 0xffffff, roughness: 0.12, metalness: 0.32,
    emissive: 0x2c5f8a, emissiveIntensity: 0.22, transparent: true, opacity: 0.94
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 48), iceDiscMat);
  disc.rotation.x = -Math.PI / 2;
  disc.scale.set(POND_RX * 0.93, POND_RZ * 0.93, 1);
  disc.position.y = 0.065;
  disc.receiveShadow = true;
  g.add(disc);

  /* 살얼음 테두리 : 하얀 눈 결정 띠 */
  const frostMat = new THREE.MeshBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0.55 });
  const frost = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 6, 56), frostMat);
  frost.rotation.x = -Math.PI / 2;
  frost.scale.set(POND_RX * 0.95, POND_RZ * 0.95, 1);
  frost.position.y = 0.07;
  g.add(frost);

  /* 주변 눈둑 + 돌 테두리 (인스턴싱으로 드로우콜 최소화) */
  const snowM = new THREE.MeshStandardMaterial({ color: 0xf8fbff, roughness: 0.92, flatShading: true });
  const rockM = new THREE.MeshStandardMaterial({ color: 0xbecbdb, roughness: 0.95, flatShading: true });
  const rimGeo = new THREE.SphereGeometry(1, 8, 6);
  const rockGeo = new THREE.DodecahedronGeometry(0.24, 0);
  const SNOW_N_POND = 20, ROCK_N_POND = 10;
  const snowInst = new THREE.InstancedMesh(rimGeo, snowM, SNOW_N_POND);
  const rockInst = new THREE.InstancedMesh(rockGeo, rockM, ROCK_N_POND);
  const _m4 = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();
  let si = 0, ri = 0;
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const lx = Math.cos(a) * POND_RX * 1.02, lz = Math.sin(a) * POND_RZ * 1.04;
    const wx = POND_X + lx, wz = POND_Z + lz;
    const wy = groundHeight(wx, wz) + 0.02;
    if (i % 3 === 1 && ri < ROCK_N_POND) {
      _p.set(lx, wy + 0.06, lz);
      _e.set(pr(i) * 0.5, pr(i + 2) * 3, pr(i + 5) * 0.5); _q.setFromEuler(_e);
      const sc = 0.8 + pr(i + 3) * 0.55; _s.set(sc, sc, sc);
      _m4.compose(_p, _q, _s); rockInst.setMatrixAt(ri++, _m4);
    } else if (si < SNOW_N_POND) {
      const sc = 0.3 + pr(i + 11) * 0.26;
      _p.set(lx * 1.04, wy - sc * 0.22, lz * 1.05);
      _q.setFromEuler(_e.set(0, pr(i + 7) * 3.1, 0));
      _s.set(sc * 1.5, sc * 0.72, sc * 1.25);
      _m4.compose(_p, _q, _s); snowInst.setMatrixAt(si++, _m4);
    }
  }
  snowInst.count = si; rockInst.count = ri;
  snowInst.instanceMatrix.needsUpdate = true; rockInst.instanceMatrix.needsUpdate = true;
  g.add(snowInst, rockInst);

  /* 얼음 위 반짝임 : 점 하나로 그리는 반짝이 (드로우콜 1개) */
  const SP_N = 14;
  const spPos = new Float32Array(SP_N * 3), spCol = new Float32Array(SP_N * 3);
  const spPhase = [];
  for (let i = 0; i < SP_N; i++) {
    const a = pr(i + 33) * Math.PI * 2, rr = Math.sqrt(pr(i + 41)) * 0.82;
    spPos[i * 3] = Math.cos(a) * rr * POND_RX * 0.9;
    spPos[i * 3 + 1] = 0.13;
    spPos[i * 3 + 2] = Math.sin(a) * rr * POND_RZ * 0.9;
    spPhase.push(i * 1.37);
  }
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
  spGeo.setAttribute('color', new THREE.BufferAttribute(spCol, 3));
  const spMat = new THREE.PointsMaterial({
    map: lanternGlowTex, size: 0.62, sizeAttenuation: true, vertexColors: true,
    transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false
  });
  const sparklePts = new THREE.Points(spGeo, spMat);
  sparklePts.frustumCulled = false;
  g.add(sparklePts);
  scene.add(g);
  return { group: g, iceMat: iceDiscMat, sparkles: { positions: spCol, phases: spPhase, geo: spGeo } };
})();

/* ---------------- campfire (summit) ---------------- */
const flameGroup = new THREE.Group();
let campLight, campHalo, campHalo2, campEmberMat, woodBarkMat, woodCutMat, campLogsGroup = null;
const CAMP_GROUP_SCALE = 1.3;
{
  const gy = groundHeight(CAMP_X, CAMP_Z);
  const g = new THREE.Group();
  g.position.set(CAMP_X, gy, CAMP_Z);
  g.scale.setScalar(CAMP_GROUP_SCALE);   /* 모닥불을 한 단계 더 크게 */

  /* 장작 질감 : 나무 껍질(세로 결) · 잘린 단면(나이테) 캔버스 텍스처 */
  const woodCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const barkCanvas = woodCanvas(64, 128), bctx = barkCanvas.getContext('2d');
  bctx.fillStyle = '#5d3d27'; bctx.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 52; i++) {
    const sx = Math.floor(Math.random() * 64), sw = 1 + Math.floor(Math.random() * 3);
    const sy = Math.floor(Math.random() * 128), sh = 16 + Math.floor(Math.random() * 70);
    bctx.fillStyle = Math.random() < 0.5 ? 'rgba(30,17,9,.42)' : 'rgba(128,86,54,.38)';
    bctx.fillRect(sx, sy, sw, sh);
  }
  for (let i = 0; i < 5; i++) {
    bctx.fillStyle = 'rgba(24,13,7,.55)';
    bctx.beginPath();
    bctx.ellipse(Math.random() * 64, Math.random() * 128, 2.5 + Math.random() * 2, 4 + Math.random() * 3, 0, 0, Math.PI * 2);
    bctx.fill();
  }
  const cutCanvas = woodCanvas(64, 64), cctx = cutCanvas.getContext('2d');
  cctx.fillStyle = '#e6bb79'; cctx.fillRect(0, 0, 64, 64);
  for (let r = 27; r > 3; r -= 4.5) {
    cctx.strokeStyle = 'rgba(170,112,56,.72)'; cctx.lineWidth = 1.7;
    cctx.beginPath(); cctx.arc(32, 32, r + Math.random() * 1.4, 0, Math.PI * 2); cctx.stroke();
  }
  cctx.fillStyle = '#8f5c30'; cctx.beginPath(); cctx.arc(32, 32, 2.6, 0, Math.PI * 2); cctx.fill();
  const texFromCanvas = (cv) => {
    const t = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    return t;
  };
  woodBarkMat = new THREE.MeshStandardMaterial({ map: texFromCanvas(barkCanvas), roughness: 0.95, flatShading: true });
  woodCutMat = new THREE.MeshStandardMaterial({ map: texFromCanvas(cutCanvas), roughness: 0.82, flatShading: true });
  const logMats = [woodBarkMat, woodCutMat, woodCutMat];

  /* 돌 단 : 비탈 위 지형 메시가 모닥불 밑동을 덮지 않도록 평평한 받침을 깐다 */
  const plat = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.85, 1.3, 20), new THREE.MeshStandardMaterial({ color: 0x9a948c, roughness: 1, flatShading: true }));
  plat.position.y = -0.61; plat.receiveShadow = true; g.add(plat);
  const platSnow = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.16, 6, 28), snowCapMat);
  platSnow.rotation.x = Math.PI / 2; platSnow.position.y = 0.0; g.add(platSnow);

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcfd9e4, roughness: 0.95, flatShading: true });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), stoneMat);
    s.position.set(Math.cos(a) * 1.42, 0.12, Math.sin(a) * 1.42);
    s.rotation.set(rnd(), rnd(), rnd());
    s.castShadow = true; g.add(s);
  }
  const ash = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.12, 0.12, 12), new THREE.MeshStandardMaterial({ color: 0x4c4640, roughness: 1 }));
  ash.position.y = 0.06; g.add(ash);

  /* 교차된 통나무 장작 : 바닥에 엇갈린 두 자루 + 불 쪽으로 기대어 X자로 걸친 네 자루 */
  campLogsGroup = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.165, 1.5, 10, 1), logMats);
    lg.rotation.z = Math.PI / 2;
    lg.rotation.y = 0.55 + i * 1.25;
    lg.position.set(i ? 0.08 : -0.08, 0.21 + i * 0.02, i ? -0.06 : 0.07);
    lg.castShadow = true;
    campLogsGroup.add(lg);
  }
  const leanLogs = [
    { a: 0.35, lean: 0.82, len: 1.78 },
    { a: 0.35 + Math.PI, lean: 0.86, len: 1.66 },
    { a: 0.35 + Math.PI * 0.5, lean: 0.84, len: 1.74 },
    { a: 0.35 + Math.PI * 1.5, lean: 0.80, len: 1.70 }
  ];
  leanLogs.forEach(({ a, lean, len }) => {
    const holder = new THREE.Group();
    holder.rotation.y = a;
    const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.165, len, 10, 1), logMats);
    const baseR = 0.7;
    lg.rotation.z = lean;
    lg.position.set(baseR - Math.sin(lean) * len / 2, 0.13 + Math.cos(lean) * len / 2, 0);
    lg.castShadow = true;
    holder.add(lg);
    campLogsGroup.add(holder);
  });
  g.add(campLogsGroup);

  /* 장작 밑 불똥 : 은은하게 붉게 빛나는 받침 */
  campEmberMat = new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
  const embers = new THREE.Mesh(new THREE.CircleGeometry(0.74, 18), campEmberMat);
  embers.rotation.x = -Math.PI / 2;
  embers.position.y = 0.145;
  g.add(embers);

  const flameMatOuter = new THREE.MeshBasicMaterial({ color: 0xff6f22, transparent: true, opacity: 0.86, depthWrite: false });
  const flameMatMid = new THREE.MeshBasicMaterial({ color: 0xffa53a, transparent: true, opacity: 0.94, depthWrite: false });
  const flameMatCore = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 1, depthWrite: false });

  const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.66, 1.95, 7), flameMatOuter);
  flameOuter.position.set(0, 1.0, 0);
  flameOuter.rotation.y = 0.3;
  const flameOuter2 = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.55, 6), flameMatMid);
  flameOuter2.position.set(0.16, 0.86, -0.12);
  flameOuter2.rotation.z = -0.18;
  const flameMid = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.4, 7), flameMatMid);
  flameMid.position.set(0, 0.82, 0);
  flameMid.rotation.y = 0.9;
  const flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.82, 6), flameMatCore);
  flameCore.position.set(0, 0.58, 0);

  flameGroup.add(flameOuter, flameOuter2, flameMid, flameCore);
  flameGroup.position.set(0, 0.16, 0);
  flameGroup.scale.setScalar(0.9);
  g.add(flameGroup);

  const halo = glowSprite(0xff8a2e, 3.2);
  halo.position.y = 1.0;
  halo.material.opacity = 0.22;
  g.add(halo);
  campHalo = halo;
  const halo2 = glowSprite(0xffb35e, 1.5);
  halo2.position.y = 0.8;
  halo2.material.opacity = 0.4;
  g.add(halo2);
  campHalo2 = halo2;

  campLight = new THREE.PointLight(0xff8a3c, 11, 30, 2);
  campLight.position.set(0, 1.4, 0);
  g.add(campLight);

  const benchMat = woodMat;
  for (let i = 0; i < 2; i++) {
    const a = 0.9 + i * Math.PI;
    const wx = Math.cos(a) * 2.6;
    const wz = Math.sin(a) * 2.6;
    const groundLocal = groundHeight(CAMP_X + wx, CAMP_Z + wz) - gy;
    const bench = new THREE.Group();
    bench.position.set(wx, groundLocal + 0.02, wz);
    bench.rotation.y = -a + Math.PI / 2;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 0.42), benchMat);
    seat.position.y = 0.44;
    seat.castShadow = true;
    bench.add(seat);
    const seatSnow = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.06, 0.46), snowCapMat);
    seatSnow.position.y = 0.55;
    bench.add(seatSnow);
    [-0.78, 0.78].forEach((o) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.46, 0.34), benchMat);
      leg.position.set(o, 0.23, 0);
      leg.castShadow = true;
      bench.add(leg);
    });
    g.add(bench);
  }

  scene.add(g);
}

/* ---------------- 장작 넣기 : 모닥불에 통나무를 던져 넣는 짧은 연출 ---------------- */
const WOOD_BTN_RADIUS = 4.8;
const wood = { near: false };
let woodBoost = 0;          /* 장작을 넣은 직후 잠깐 불꽃·빛이 커지는 정도 (0~1.35) */
let woodCount = 0;
let woodCooldown = 0;
const woodThrow = { active: false, t: 0, dur: 0.54, sx: 0, sy: 0, sz: 0, tx: CAMP_X, ty: 0, tz: CAMP_Z, spin: 0 };
const throwLog = (() => {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.155, 1.15, 10, 1), [woodBarkMat, woodCutMat, woodCutMat]);
  m.castShadow = true;
  g.add(m);
  g.visible = false;
  scene.add(g);
  return g;
})();

function spawnWoodBurst(scale) {
  const gy = groundHeight(CAMP_X, CAMP_Z);
  const n = REDUCE_MOTION ? 4 : Math.max(6, Math.round(20 * scale));
  for (let i = 0; i < n; i++) {
    sparks.spawn(
      CAMP_X + rndRange(-0.5, 0.5), gy + rndRange(0.5, 1.4), CAMP_Z + rndRange(-0.5, 0.5),
      rndRange(-1.3, 1.3), rndRange(1.5, 3.4), rndRange(-1.3, 1.3),
      rndRange(0.6, 1.3), rndRange(0.08, 0.17), i % 3 ? 0xffb04a : 0xff7a2a, 0.4, 0.95
    );
  }
}

function boostCampfire(amount) {
  woodBoost = Math.min(1.35, woodBoost + (amount || 1));
  spawnWoodBurst(1);
}

function throwWood() {
  if (state !== 'play' || !wood.near) return false;
  if (woodThrow.active || woodCooldown > 0) return false;
  player.facing = Math.atan2(CAMP_X - player.pos.x, CAMP_Z - player.pos.z);
  woodThrow.active = true;
  woodThrow.t = 0;
  woodThrow.sx = player.pos.x + Math.sin(player.facing) * 0.38;
  woodThrow.sy = player.pos.y + 1.15;
  woodThrow.sz = player.pos.z + Math.cos(player.facing) * 0.38;
  woodThrow.tx = CAMP_X;
  woodThrow.ty = groundHeight(CAMP_X, CAMP_Z) + 0.62;
  woodThrow.tz = CAMP_Z;
  woodThrow.spin = (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 2);
  throwLog.visible = true;
  throwLog.scale.setScalar(1);
  throwLog.position.set(woodThrow.sx, woodThrow.sy, woodThrow.sz);
  throwLog.rotation.set(0.4, player.facing, 0.7);
  audioInit();
  bell(520, null, 0.22, 0.04);
  return true;
}

function updateWoodThrow(dt) {
  if (woodCooldown > 0) woodCooldown = Math.max(0, woodCooldown - dt);
  if (!woodThrow.active) return;
  woodThrow.t += dt;
  const k = Math.min(1, woodThrow.t / woodThrow.dur);
  const x = lerp(woodThrow.sx, woodThrow.tx, k);
  const z = lerp(woodThrow.sz, woodThrow.tz, k);
  const y = lerp(woodThrow.sy, woodThrow.ty, k * k * (3 - 2 * k)) + Math.sin(k * Math.PI) * 1.5;
  throwLog.position.set(x, y, z);
  throwLog.rotation.x += dt * woodThrow.spin;
  throwLog.rotation.z += dt * woodThrow.spin * 0.7;
  throwLog.rotation.y += dt * 2.4;
  const sink = Math.max(0, k - 0.8) / 0.2;
  throwLog.scale.setScalar(Math.max(0.2, 1 - sink * 0.78));
  if (k >= 1) {
    woodThrow.active = false;
    throwLog.visible = false;
    throwLog.scale.setScalar(1);
    woodCount++;
    woodCooldown = 0.45;
    boostCampfire(1);
    sfxIgnite();
    if (mp && typeof mp.sendWood === 'function') mp.sendWood({});
    showToast('장작을 넣었어요 · 불이 활활 타올라요', 1700);
  }
}

/* ---------------- wish lantern : 정상에서 띄우는 소원 등불 ---------------- */
const wishLantern = (() => {
  const g = new THREE.Group();

  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xffdca4, emissive: 0xff8f28, emissiveIntensity: 1.2,
    roughness: 0.55, metalness: 0.02, transparent: true, opacity: 0.96
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0xd7a05a, roughness: 0.4, metalness: 0.42, emissive: 0x3a2106, emissiveIntensity: 0.9
  });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 16), paperMat);
  body.scale.set(1, 1.2, 1);
  g.add(body);

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), new THREE.MeshBasicMaterial({ color: 0xfffbe8 }));
  core.scale.set(1, 1.55, 1);
  g.add(core);

  [[-0.42, 0.575], [0, 0.628], [0.42, 0.555]].forEach(([y, r]) => {
    const band = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 4, 26), frameMat);
    band.position.y = y;
    band.rotation.x = Math.PI / 2;
    g.add(band);
  });

  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.27, 0.11, 12), frameMat);
  capTop.position.y = 0.77;
  g.add(capTop);
  const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.18, 0.11, 12), frameMat);
  capBot.position.y = -0.77;
  g.add(capBot);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.021, 4, 14), frameMat);
  hook.position.y = 0.9;
  hook.rotation.x = Math.PI / 2;
  g.add(hook);

  const tasselLine = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 5), frameMat);
  tasselLine.position.y = -0.95;
  g.add(tasselLine);
  const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6),
    new THREE.MeshStandardMaterial({ color: 0xc4553f, emissive: 0x5a1408, emissiveIntensity: 0.7, roughness: 0.8 }));
  tassel.position.y = -1.2;
  tassel.rotation.x = Math.PI;
  g.add(tassel);

  const glowA = glowSprite(0xffb04e, 4.6);
  glowA.material.opacity = 0.32;
  g.add(glowA);
  const glowB = glowSprite(0xffe2ab, 2.1);
  glowB.material.opacity = 0.55;
  g.add(glowB);

  const light = new THREE.PointLight(0xffb066, 14, 34, 2);
  g.add(light);

  g.visible = false;
  g.position.set(CAMP_X, groundHeight(CAMP_X, CAMP_Z) + 1.6, CAMP_Z);
  scene.add(g);

  return { group: g, core, glowA, glowB, light, tassel, paper: body };
})();

/* 오두막에서 고른 색·무늬·술을 3D 소원 등불에 반영 */
let paperTex = null;
function applyLanternStyle() {
  const st = getStyle();
  const m = wishLantern.paper.material;
  m.color.setHex(st.color.body3d);
  m.emissive.setHex(st.color.emis);
  if (paperTex) paperTex.dispose();
  paperTex = makePaperTexture(THREE, st);
  m.map = paperTex;
  m.emissiveMap = paperTex;
  m.needsUpdate = true;
  wishLantern.tassel.material.color.setHex(st.tassel.c3d);
  wishLantern.glowA.material.color.set(st.color.glow);
  wishLantern.light.color.set(st.color.glow);
}
applyLanternStyle();

/* 등불 날리기 시네마틱 상태 */
const cine = {
  active: false, t: 0, t0: 0, dur: 3.6, done: false, cheer: false,
  start: new THREE.Vector3(), yaw: 0, night: 0, hop: 0,
  look: new THREE.Vector3()
};
let wishText = '';

/* ---------------- snowman near start ---------------- */
{
  const sx = SNOW_X, sz = SNOW_Z;
  const g = new THREE.Group();
  g.position.set(sx, groundHeight(sx, sz), sz);
  g.scale.setScalar(0.78);
  const white = new THREE.MeshStandardMaterial({ color: 0xfdfeff, roughness: 0.9, flatShading: true });
  const parts = [[0.52, 0.36], [0.4, 1.0], [0.28, 1.45]];
  parts.forEach(([r, y]) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), white);
    s.position.y = y; s.castShadow = true; g.add(s);
  });
  const carrot = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.26, 6), new THREE.MeshStandardMaterial({ color: 0xe07a35, roughness: 0.8 }));
  carrot.position.set(0, 1.45, 0.3); carrot.rotation.x = Math.PI / 2; g.add(carrot);
  [-0.1, 0.1].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), new THREE.MeshStandardMaterial({ color: 0x2b2b2b }));
    eye.position.set(x, 1.55, 0.24); g.add(eye);
  });
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.065, 6, 14), new THREE.MeshStandardMaterial({ color: 0xc4553f, roughness: 0.9 }));
  scarf.position.y = 1.24; scarf.rotation.x = Math.PI / 2; g.add(scarf);
  const beanie = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.5, 8), new THREE.MeshStandardMaterial({ color: 0x2f5b4f, roughness: 0.9 }));
  beanie.position.y = 1.72; g.add(beanie);
  scene.add(g);
}

/* ---------------- 마을 소품 → props.js ---------------- */
const village = buildProps(THREE, scene);

/* ---------------- distant hills ---------------- */
{
  const hillM = new THREE.MeshStandardMaterial({ color: 0xe2ecf7, roughness: 1, flatShading: true });
  const hillM2 = new THREE.MeshStandardMaterial({ color: 0xd4e2f1, roughness: 1, flatShading: true });
  for (let i = 0; i < 13; i++) {
    const a = -Math.PI * 0.95 + (i / 12) * Math.PI * 1.9 + (rnd() - 0.5) * 0.14;
    const d = 205 + rnd() * 75;
    const h = 20 + rnd() * 18;
    const m = new THREE.Mesh(new THREE.ConeGeometry(84 + rnd() * 52, h, 7), i % 3 === 0 ? hillM2 : hillM);
    m.position.set(Math.cos(a) * d, h * 0.2, Math.sin(a) * d);
    m.rotation.y = rnd() * 3;
    scene.add(m);
  }
}

/* ---------------- snow mounds near the path ---------------- */
{
  const moundGeo = new THREE.SphereGeometry(1, 8, 6);
  const moundMat = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.9, flatShading: true });
  const mounds = [];
  for (let i = 0; i < 60; i++) {
    const z = rndRange(-66, 44);
    const off = rndRange(6, 18) * (rnd() < 0.5 ? -1 : 1);
    const x = pathX(z) + off;
    if (Math.abs(x - BX) < 5 && Math.abs(z - BZ) < 6) continue;
    if (Math.hypot(x - CABIN_X, z - CABIN_Z) < 4.5) continue;
    if (Math.hypot(x - BOARD_X, z - BOARD_Z) < 8) continue;
    if (Math.hypot(x - CAMP_X, z - CAMP_Z) < 4.5) continue;
    if (Math.hypot((x - POND_X) / (POND_RX + 0.5), (z - POND_Z) / (POND_RZ + 0.5)) < 1) continue;
    if (Math.hypot(x - SB_X, z - SB_Z) < 13 || Math.hypot((x - POND_X) / (POND_RX + 3), (z - POND_Z) / (POND_RZ + 3)) < 1) continue;
    mounds.push({ x, z, s: rndRange(0.5, 1.7), r: rnd() * 6.28 });
  }
  makeInstanced(moundGeo, moundMat, mounds, (d, p, s, q) => {
    p.set(d.x, groundHeight(d.x, d.z) - d.s * 0.42, d.z);
    s.set(d.s * 1.5, d.s * 0.62, d.s * 1.4);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.r);
  }, false);
}

/* ---------------- stars (등불을 띄우는 밤) ---------------- */
const stars = (() => {
  const N = 520;
  const pos = new Float32Array(N * 3);
  const siz = new Float32Array(N);
  let s = 987654321;
  const rr2 = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  for (let i = 0; i < N; i++) {
    const a = rr2() * Math.PI * 2;
    const e = Math.acos(rr2() * 0.94);
    const r = 250;
    pos[i * 3] = Math.cos(a) * Math.sin(e) * r;
    pos[i * 3 + 1] = Math.cos(e) * r;
    pos[i * 3 + 2] = Math.sin(a) * Math.sin(e) * r;
    siz[i] = 0.8 + rr2() * 1.5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: `
      attribute float aSize;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * 1.85 * (330.0 / max(-mv.z, 0.001));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uOpacity;
      void main(){
        float d = length(gl_PointCoord - vec2(0.5));
        float a = smoothstep(0.5, 0.02, d);
        gl_FragColor = vec4(1.0, 0.96, 0.86, a * uOpacity);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  return { pts, mat };
})();

/* ---------------- 모두의 등불 : 다른 사람들의 소원 등불 (하늘) ---------------- */
const skyField = (() => {
  const root = new THREE.Group();
  scene.add(root);

  /* 하늘 등불은 안개를 무시하고 스스로 빛나게 (멀리 있어도 또렷하게 보이도록) */
  const paperMat = new THREE.MeshStandardMaterial({
    color: 0xffc47a, emissive: 0xff7c1c, emissiveIntensity: 1.15,
    roughness: 0.58, metalness: 0.02, transparent: true, opacity: 0.9, fog: false
  });
  const bellyMat = new THREE.MeshBasicMaterial({ color: 0xffd98f, transparent: true, opacity: 0.88, fog: false });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd8a24e, emissive: 0x6a3a0a, emissiveIntensity: 1.2, roughness: 0.5, metalness: 0.3, fog: false
  });
  /* 다른 사람들의 등불은 파스텔 색(분홍·보라·민트·하늘)으로 — 금빛으로 반짝이는 '불빛(수집품)'과 구분되게 한다.
     내가 띄운 등불만 금빛이다. */
  const TINTS = [
    { c: 0xffb8cf, e: 0xff5f95, b: 0xffe3ec, h: 0xff8fb5, ho: 0xffb3cd },
    { c: 0xcdbdff, e: 0x8a63ff, b: 0xece6ff, h: 0xa58bff, ho: 0xc7b6ff },
    { c: 0xa9ecd2, e: 0x2fcf94, b: 0xe0fbf0, h: 0x63dcae, ho: 0xa0efd2 },
    { c: 0xa9d8ff, e: 0x3f95ff, b: 0xe1f1ff, h: 0x6fb4ff, ho: 0xa6d3ff }
  ];
  const tintSets = TINTS.map((t) => ({
    paper: new THREE.MeshStandardMaterial({
      color: t.c, emissive: t.e, emissiveIntensity: 1.15,
      roughness: 0.58, metalness: 0.02, transparent: true, opacity: 0.9, fog: false
    }),
    belly: new THREE.MeshBasicMaterial({ color: t.b, transparent: true, opacity: 0.88, fog: false }),
    halo: t.h, haloOut: t.ho
  }));
  let tintN = 0;
  const hitGeo = new THREE.SphereGeometry(2.3, 8, 6);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  const items = [];
  const hits = [];
  let order = 0;
  let flyP = 0; /* 0~1 : 흩어져 날아가는 정도 */

  function add(data, opts) {
    const o = opts || {};
    const g = new THREE.Group();

    const ts = data.mine ? null : tintSets[tintN++ % tintSets.length];
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.6, 18, 14), ts ? ts.paper : paperMat);
    body.scale.set(0.9, 1.06, 0.9);
    g.add(body);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.31, 12, 9), ts ? ts.belly : bellyMat);
    belly.scale.set(1, 1.28, 1);
    g.add(belly);
    /* 종이 등불의 가로 살 : 가까이 봐도 풍선이 아니라 등불로 보이게 */
    [0.28, -0.28].forEach((y) => {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.013, 3, 24), rimMat);
      band.position.y = y;
      band.rotation.x = Math.PI / 2;
      g.add(band);
    });
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.27, 0.18, 8), rimMat);
    capTop.position.y = 0.7;
    g.add(capTop);
    const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.17, 0.24, 8), rimMat);
    capBot.position.y = -0.72;
    g.add(capBot);
    /* 후광 : 안쪽 진한 불빛 + 바깥 넓은 번짐 (안개 무시하고 밤하늘에서 또렷하게) */
    const halo = glowSprite(ts ? ts.halo : 0xffa94f, 2.5);
    halo.material.opacity = 0.5;
    halo.material.fog = false;
    halo.renderOrder = 2;
    g.add(halo);
    const haloOut = glowSprite(ts ? ts.haloOut : 0xffc27a, 5.6);
    haloOut.material.opacity = 0.26;
    haloOut.material.fog = false;
    haloOut.renderOrder = 1;
    g.add(haloOut);
    const hit = new THREE.Mesh(hitGeo, hitMat);
    g.add(hit);

    root.add(g);

    const base = (o.angle !== undefined && o.radius !== undefined)
      ? {
        x: CAMP_X + Math.cos(o.angle) * o.radius,
        z: CAMP_Z + Math.sin(o.angle) * o.radius * 0.82
      }
      : { x: o.bx !== undefined ? o.bx : CAMP_X, z: o.bz !== undefined ? o.bz : CAMP_Z };

    const item = {
      data,
      group: g,
      body,
      halo,
      haloOut,
      hit,
      bx: base.x,
      bz: base.z,
      radius: o.radius !== undefined ? o.radius : 0,
      baseY: o.baseY !== undefined ? o.baseY : CAMP_GY + rndRange(17, 22),
      phase: rnd() * 6.283,
      bob: rndRange(0.5, 1.4),
      scale: o.scale !== undefined ? o.scale : rndRange(3.0, 3.9),
      sway: o.sway !== undefined ? o.sway : rndRange(0.9, 1.8),
      enter: o.enter !== undefined ? o.enter : 0,
      own: !!data.mine,
      tint: ts
    };
    g.scale.setScalar(item.scale);
    g.rotation.y = rnd() * 6.28;
    hit.userData.item = item;
    hits.push(hit);
    items.push(item);
    position(item, 0);
    return item;
  }

  function position(it, t) {
    const gx = it.bx + Math.sin(t * 0.21 + it.phase) * it.sway;
    const gz = it.bz + Math.cos(t * 0.17 + it.phase) * it.sway * 0.85;
    const lift = it.enter > 0 ? -it.enter * 2.1 : 0;
    let y = it.baseY + lift + Math.sin(t * 0.11 + it.phase) * 1.6 + Math.sin(t * 0.9 + it.phase) * 0.35;
    if (flyP > 0) {
      /* 새해 연출 : 한곳에 모여 있던 등불이 사방으로 흩어지며 하늘 높이 날아간다 */
      if (it.fa === undefined) { it.fa = rnd() * 6.283; it.fs = rndRange(0.6, 1.5); it.fr = rndRange(0.7, 1.4); }
      const e = flyP * flyP;
      y += e * (70 + it.fr * 90);
      it.group.position.set(gx + Math.cos(it.fa) * e * 190 * it.fs, y, gz + Math.sin(it.fa) * e * 190 * it.fs);
      return;
    }
    it.group.position.set(gx, y, gz);
  }

  return {
    items,
    hits,
    add,
    setFly(p) { flyP = p; },
    build(list, max) {
      const n = Math.min(list.length, max || 20);
      items.length = 0;
      hits.length = 0;
      root.clear();
      order = 0;
      /* 정상 하늘 몫은 30%만 (나머지는 산길을 따라) */
      const summitCount = n;
      const summitFrom = Math.max(0, n - summitCount);
      for (let i = 0; i < n; i++) {
        const u = summitFrom <= 1 ? 0.5 : Math.min(1, i / (summitFrom - 1));
        if (i >= summitFrom) {
          /* 정상 위 하늘 : 등불 피날레에서도 프레임에 들어오게 부채꼴로 */
          const k = (summitCount <= 1) ? 0.5 : (i - summitFrom) / (summitCount - 1);
          const off = (k - 0.5) * 3.4 + rndRange(-0.14, 0.14);
          const r = rndRange(10, 50);
          add(list[i], {
            angle: -Math.PI / 2 + off,
            radius: r,
            baseY: CAMP_GY + 36 + r * 0.12 + rndRange(-3, 8),
            scale: rndRange(2.9, 3.6)
          });
        } else if (i % 4 === 1) {
          /* 산 중턱 : 길에서 떨어진 비탈 위에 낮게 떠 있는 등불 */
          const z = lerp(START_Z - 30, CAMP_Z + 10, u) + rndRange(-4, 4);
          const side = (i % 2 === 0) ? 1 : -1;
          const bx = pathX(z) + side * rndRange(12, 44);
          const gy = groundHeight(bx, z);
          add(list[i], { bx, bz: z, baseY: gy + rndRange(38, 50), scale: rndRange(2.8, 3.4), sway: rndRange(1.4, 2.4) });
        } else {
          /* 산길 하늘 : 출발 지점에서 정상까지 길 위 하늘에 기둥처럼 이어지게.
             마을에서 멀수록 조금 더 높이 띄워, 걷는 동안 늘 같은 하늘 띠에 보이도록 */
          const z = lerp(START_Z - 52, CAMP_Z + 2, u) + rndRange(-8, 8);
          const side = (i % 2 === 0) ? -1 : 1;
          const bx = pathX(z) + side * rndRange(4, 32);
          const gy = groundHeight(bx, z);
          const far = clamp((START_Z - z) / 100, 0, 1);
          add(list[i], {
            bx, bz: z,
            baseY: gy + 38 + far * 12 + rndRange(-4, 9),
            scale: rndRange(3.3, 4.2), sway: rndRange(1.0, 2.0)
          });
        }
      }
    },
    update(dt, t, night) {
      const nrm = clamp(night, 0, 1);
      paperMat.opacity = 0.66 + 0.3 * nrm;
      paperMat.emissiveIntensity = 1.05 + 0.95 * nrm;
      bellyMat.opacity = 0.55 + 0.35 * nrm;
      for (const ts of tintSets) {
        ts.paper.opacity = 0.66 + 0.3 * nrm;
        ts.paper.emissiveIntensity = 1.05 + 0.95 * nrm;
        ts.belly.opacity = 0.55 + 0.35 * nrm;
      }
      for (const it of items) {
        if (it.enter > 0) it.enter = Math.max(0, it.enter - dt * 0.9);
        position(it, t);
        it.group.rotation.y = Math.atan2(camera.position.x - it.group.position.x, camera.position.z - it.group.position.z) + Math.sin(t * 0.4 + it.phase) * 0.12;
        const fl = 0.86 + Math.sin(t * 2.3 + it.phase) * 0.14;
        const boost = it.own ? 1.25 : 1;
        it.halo.material.opacity = (0.3 + 0.24 * nrm) * fl * boost;
        it.haloOut.material.opacity = (0.16 + 0.16 * nrm) * fl * boost;
        it.body.material = it.tint ? it.tint.paper : paperMat;
      }
    },
    pick(raycaster) {
      const hits = raycaster.intersectObjects(hitsList(), false);
      if (!hits.length) return null;
      return hits[0].object.userData.item || null;
    },
    random() {
      if (!items.length) return null;
      return items[Math.floor(Math.random() * items.length)];
    }
  };

  function hitsList() { return hits; }
})();

/* ---------------- 말풍선 (눈사람·오두막·다리·모닥불 · 하늘 등불) ---------------- */
const elBubble = document.getElementById('bubble');
const elBubbleWho = document.getElementById('bubbleWho');
const elBubbleText = document.getElementById('bubbleText');
const bubbleState = { t: 0, dur: 0, anchor: null, owner: null, active: false };

function showBubble(who, text, anchor, dur, owner) {
  elBubbleWho.textContent = who;
  elBubbleText.textContent = text;
  bubbleState.anchor = anchor;
  bubbleState.t = 0;
  bubbleState.dur = dur || 3;
  bubbleState.owner = owner || 'world';
  bubbleState.active = true;
  elBubble.style.visibility = 'visible';
  elBubble.classList.add('show');
  /* 말풍선이 화면 밖으로 잘리지 않게 실제 크기를 한 번 재 둡니다 */
  bubbleState.w = elBubble.offsetWidth || 160;
  bubbleState.h = elBubble.offsetHeight || 56;
}
function hideBubble() {
  bubbleState.active = false;
  bubbleState.anchor = null;
  elBubble.classList.remove('show');
}

const _bp = new THREE.Vector3();
function updateBubblePos() {
  if (!bubbleState.active || !bubbleState.anchor) return;
  const p = typeof bubbleState.anchor === 'function' ? bubbleState.anchor() : bubbleState.anchor;
  if (!p) return;
  _bp.copy(p).project(camera);
  const w = window.innerWidth, h = window.innerHeight;
  const x = (_bp.x * 0.5 + 0.5) * w;
  const y = (-_bp.y * 0.5 + 0.5) * h;
  /* 화면 밖이나 카메라 뒤면 잠시 숨김 (타이머는 계속) */
  if (_bp.z > 1 || x < -60 || x > w + 60 || y < -40 || y > h + 60) {
    elBubble.style.visibility = 'hidden';
    return;
  }
  elBubble.style.visibility = 'visible';
  const halfW = (bubbleState.w || 160) / 2 + 8;
  const bh = bubbleState.h || 56;
  elBubble.style.left = clamp(x, halfW, w - halfW).toFixed(1) + 'px';
  elBubble.style.top = clamp(y, bh + 96, h - 132).toFixed(1) + 'px';
}

const talkSpots = [
  {
    key: 'snowman', who: '눈사람',
    pos: new THREE.Vector3(SNOW_X, groundHeight(SNOW_X, SNOW_Z) + 1.62, SNOW_Z),
    radius: 3.7, lastLine: -1,
    lines: [
      '올해도 잘 버텼다',
      '내 코 당근 먹지 마',
      '양털은 겨울이 더 잘 어울려',
      '눈만 오면 다 좋아',
      '가기 전에 사진 한 장' 
    ]
  },
  {
    key: 'cabin', who: '오두막',
    pos: new THREE.Vector3(CABIN_DOOR.x, CABIN_DOOR.y + 2.0, CABIN_DOOR.z),
    radius: 5.2, lastLine: -1,
    lines: [
      '안에 코코아 식기 전에 갔다 와',
      '문 두드려도 난 못 열어',
      '굴뚝 연기 맡고 왔구나',
      '발 털고 들어와'
    ]
  },
  {
    key: 'bridge', who: '나무다리',
    pos: new THREE.Vector3(BX, BY + 1.85, BZ),
    radius: 4.4, lastLine: -1,
    lines: [
      '밑에 얼음 얼었어. 미끄러지지 마',
      '여기서 소원 빌면 빨리 온대',
      '난간 잡고 천천히',
      '물소리 들리면 나 잘 지내는 거야'
    ]
  },
  {
    key: 'camp', who: '모닥불',
    pos: new THREE.Vector3(CAMP_X, groundHeight(CAMP_X, CAMP_Z) + 2.3, CAMP_Z),
    radius: 5.2, lastLine: -1,
    lines: [
      '여기 앉아. 손 녹여',
      '소원은 짧을수록 잘 붙어',
      '불씨 하나 아껴 뒀어',
      '올해도 수고했어'
    ]
  }
];

const talkState = { cooldown: 0, lastKey: '' };
function updateBubbles(dt) {
  if (bubbleState.active) {
    bubbleState.t += dt;
    if (bubbleState.t > bubbleState.dur) hideBubble();
  }
  if (talkState.cooldown > 0) talkState.cooldown -= dt;

  if (state === 'play' && !bubbleState.active && talkState.cooldown <= 0) {
    let best = null, bestD = Infinity;
    for (const s of talkSpots) {
      const d = Math.hypot(s.pos.x - player.pos.x, s.pos.z - player.pos.z);
      if (d < s.radius && d < bestD) { bestD = d; best = s; }
    }
    if (best) {
      /* 불빛을 다 못 모으고 모닥불에 왔다면 먼저 모아 오라고 알려 준다 */
      if (best.key === 'camp' && collectedCount < 5) {
        const left = 5 - collectedCount;
        const msgs = [
          '불빛 ' + left + '개가 더 필요해. 모아서 다시 와',
          '아직 불빛이 모자라. 마을 쪽을 둘러봐',
          '불빛 ' + left + '개만 더! 나침반을 따라가 봐'
        ];
        talkState.cooldown = 5.5;
        showBubble(best.who, msgs[Math.floor(Math.random() * msgs.length)], best.pos, 3.4, 'world');
        updateBubblePos();
        return;
      }
      let idx = Math.floor(Math.random() * best.lines.length);
      if (idx === best.lastLine) idx = (idx + 1 + Math.floor(Math.random() * (best.lines.length - 1))) % best.lines.length;
      best.lastLine = idx;
      talkState.lastKey = best.key;
      talkState.cooldown = 4.6;
      showBubble(best.who, best.lines[idx], best.pos, 3.1, 'world');
    }
  }
  updateBubblePos();
}

/* ---------------- falling snow ---------------- */
const snowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,255,255,1)');
  rg.addColorStop(0.42, 'rgba(255,255,255,.82)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(32, 32, 32, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const SNOW_N = 2600;
const snowPos = new Float32Array(SNOW_N * 3);
const snowVel = new Float32Array(SNOW_N * 3);
const snowSpan = 34;
for (let i = 0; i < SNOW_N; i++) {
  snowPos[i * 3] = rndRange(-snowSpan, snowSpan) + START_X;
  snowPos[i * 3 + 1] = rndRange(0, 40);
  snowPos[i * 3 + 2] = rndRange(-snowSpan, snowSpan) + START_Z;
  snowVel[i * 3] = rndRange(-0.22, 0.22);
  snowVel[i * 3 + 1] = -rndRange(0.55, 1.5);
  snowVel[i * 3 + 2] = rndRange(-0.22, 0.22);
}
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snowPts = new THREE.Points(snowGeo, new THREE.PointsMaterial({
  map: snowTex, size: 0.19, sizeAttenuation: true, transparent: true,
  opacity: 0.92, depthWrite: false, color: 0xffffff
}));
snowPts.frustumCulled = false;
scene.add(snowPts);

/* ---------------- character : 겨울 아기 양 (2027 정미년) → sheep.js ---------------- */
const sheep = createSheep(THREE, scene);
const lambsCrew = createLambs(THREE, scene, floorAt, { x: START_X, z: START_Z });
/* ---------------- collectible : 불빛 (별빛 수정) ---------------- */
/* 수집 '불빛' : 하늘의 등불(종이 등불 모양)과 확실히 구분되도록 반짝이는 '별빛 수정' 모양으로 만든다 */
const emberCrystalMat = new THREE.MeshStandardMaterial({
  color: 0xfff6c8, emissive: 0xffd24a, emissiveIntensity: 1.9, roughness: 0.25, metalness: 0.1, flatShading: true
});
const emberSparkMat = new THREE.MeshBasicMaterial({ color: 0xfffbe6 });

function buildEmber() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(1.3);
  g.add(body);

  /* 길쭉한 팔면체 수정 + 위·아래로 뻗는 별빛 뿔 */
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), emberCrystalMat);
  crystal.scale.set(0.82, 1.3, 0.82);
  body.add(crystal);
  [1, -1].forEach((d) => {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.42, 4), emberCrystalMat);
    spike.position.y = d * 0.62;
    if (d < 0) spike.rotation.x = Math.PI;
    body.add(spike);
  });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), emberSparkMat);
  body.add(core);

  /* 몸 둘레를 도는 작은 별 가루 */
  [[0.52, 0.1, 0], [-0.5, -0.12, 1.7], [0.1, 0.32, 3.4]].forEach(([r, y, a]) => {
    const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), emberSparkMat);
    sp.position.set(Math.cos(a) * Math.abs(r), y, Math.sin(a) * Math.abs(r));
    body.add(sp);
  });

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.6, 0.017, 5, 30),
    new THREE.MeshBasicMaterial({ color: 0xfff2b8, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.5;
  body.add(ring);
  const glow = glowSprite(0xfff0a0, 2.4);
  g.add(glow);
  return { group: g, ring, glow };
}

const ITEM_SPOTS = [
  { x: pathX(30) + 2.8, z: 30, name: '숲길 입구' },
  { x: pathX(16) - 3.4, z: 16, name: '소나무 아래' },
  { x: BX, z: BZ + 0.4, name: '나무다리 위' },
  { x: pathX(-15) + 6.6, z: -15, name: '오두막 앞' },
  { x: pathX(-44) - 4.4, z: -44, name: '정상 언덕' }
];

const items = ITEM_SPOTS.map((spot, i) => {
  const built = buildEmber();
  const y = floorAt(spot.x, spot.z) + 1.08;
  built.group.position.set(spot.x, y, spot.z);
  scene.add(built.group);
  return {
    ...built,
    x: spot.x, y, z: spot.z, name: spot.name,
    idx: i, collected: false, phase: i * 1.31, baseY: y
  };
});

/* ---------------- particle pool (shader points) ---------------- */
const partVert = `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main(){
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (330.0 / max(-mv.z, 0.001));
    gl_Position = projectionMatrix * mv;
  }`;
const partFrag = `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;
  void main(){
    vec4 t = texture2D(uMap, gl_PointCoord);
    float a = t.a * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * t.rgb, a);
  }`;

function makePool(count, blending) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const siz = new Float32Array(count);
  const alp = new Float32Array(count);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: snowTex } },
    vertexShader: partVert,
    fragmentShader: partFrag,
    transparent: true, depthWrite: false, blending: blending || THREE.NormalBlending
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);

  const vel = new Float32Array(count * 3);
  const life = new Float32Array(count);
  const ttl = new Float32Array(count);
  const grav = new Float32Array(count);
  const s0 = new Float32Array(count);
  const a0 = new Float32Array(count);
  let cur = 0;

  return {
    spawn(x, y, z, vx, vy, vz, lifetime, size, color, gravity, alpha) {
      const i = cur;
      cur = (cur + 1) % count;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
      const c = new THREE.Color(color);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      life[i] = lifetime; ttl[i] = lifetime;
      grav[i] = gravity === undefined ? -2.2 : gravity;
      s0[i] = size; a0[i] = alpha === undefined ? 1 : alpha;
      siz[i] = size; alp[i] = a0[i];
    },
    update(dt) {
      let alive = 0;
      for (let i = 0; i < count; i++) {
        if (life[i] <= 0) continue;
        alive++;
        life[i] -= dt;
        const k = Math.max(0, life[i] / ttl[i]);
        vel[i * 3 + 1] += grav[i] * dt;
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        siz[i] = s0[i] * (0.45 + k * 0.75);
        alp[i] = a0[i] * Math.min(1, k * 1.8);
        if (life[i] <= 0) { alp[i] = 0; siz[i] = 0; }
      }
      if (alive > 0 || pts.visible) {
        geo.attributes.position.needsUpdate = true;
        geo.attributes.aSize.needsUpdate = true;
        geo.attributes.aAlpha.needsUpdate = true;
        geo.attributes.aColor.needsUpdate = true;
      }
    }
  };
}

const puffs = makePool(160);
const sparks = makePool(220, THREE.AdditiveBlending);
const fireworks = makePool(420, THREE.AdditiveBlending);

/* ---------------- footprints in the snow ---------------- */
const footTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  rg.addColorStop(0, 'rgba(120,146,176,.85)');
  rg.addColorStop(0.55, 'rgba(140,164,192,.5)');
  rg.addColorStop(1, 'rgba(160,182,206,0)');
  g.fillStyle = rg;
  g.beginPath(); g.ellipse(32, 32, 22, 28, 0, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const footGeo = new THREE.PlaneGeometry(0.46, 0.46);
const footPool = [];
for (let i = 0; i < 30; i++) {
  const m = new THREE.Mesh(footGeo, new THREE.MeshBasicMaterial({
    map: footTex, transparent: true, depthWrite: false, opacity: 0.5
  }));
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  m.renderOrder = 2;
  scene.add(m);
  footPool.push({ mesh: m, life: 0 });
}
let footIdx = 0;
function addFoot(x, z) {
  const f = footPool[footIdx];
  footIdx = (footIdx + 1) % footPool.length;
  f.mesh.position.set(x, floorAt(x, z) + 0.045, z);
  f.mesh.rotation.z = player.facing;
  f.mesh.visible = true;
  f.life = 9;
  f.mesh.material.opacity = 0.5;
}
function updateFootprints(dt) {
  for (let i = 0; i < footPool.length; i++) {
    const f = footPool[i];
    if (f.life <= 0) continue;
    f.life -= dt;
    const k = Math.max(0, f.life / 9);
    f.mesh.material.opacity = 0.5 * k * k;
    if (f.life <= 0) f.mesh.visible = false;
  }
}
/* ---------------- player ---------------- */
const player = {
  pos: new THREE.Vector3(START_X, floorAt(START_X, START_Z), START_Z),
  vy: 0,
  onGround: true,
  facing: Math.PI,
  speed: 0,
  animT: 0,
  moving: false,
  stepTimer: 0,
  playTime: 0
};
sheep.root.position.copy(player.pos);
sheep.root.rotation.y = player.facing;

/* ---------------- 경량 실시간 멀티플레이 (Supabase Realtime Presence · Broadcast) ----------------
   연결이 안 되면 remote-players.js 안에서 조용히 싱글플레이로 돌아간다 */
const mp = initMultiplayer({
  THREE, scene, floorAt, localRoot: sheep.root,
  getLocal: () => ({ x: player.pos.x, y: player.pos.y, z: player.pos.z, rotY: player.facing, moving: player.moving }),
  /* 다른 양이 모닥불에 장작을 넣으면 이쪽 불꽃도 잠깐 커진다 */
  onWood: () => { if (woodBoost < 1.0) { boostCampfire(0.95); sfxIgnite(); } }
});

/* 점프 두 번(앞구르기) · 가만히 있을 때 장난 모션 */
const jumpState = { lastTap: -9, taps: 0 };
const flip = { active: false, t: 0, dur: 0.66 };
const IDLE_MOVES = ['tilt', 'tail', 'look', 'hop'];
const idle = { t: 0, next: 2.4, action: null, time: 0, dur: 1 };

let state = 'loading';
let collectedCount = 0;

/* ---------------- input ---------------- */
const keys = new Set();
const joy = { x: 0, y: 0, active: false, id: null };
const joyEl = document.getElementById('joy');
const joyThumb = document.getElementById('joyThumb');

function joyMove(e) {
  const r = joyEl.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  let dx = e.clientX - cx;
  let dy = e.clientY - cy;
  const max = r.width * 0.34;
  const d = Math.hypot(dx, dy);
  if (d > max) { dx = dx / d * max; dy = dy / d * max; }
  joyThumb.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
  joy.x = dx / max;
  joy.y = -dy / max;
}
function joyEnd() {
  joy.active = false;
  joy.id = null;
  joy.x = 0; joy.y = 0;
  joyThumb.style.transform = 'translate(0px,0px)';
}
joyEl.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  joy.active = true;
  joy.id = e.pointerId;
  try { joyEl.setPointerCapture(e.pointerId); } catch (err) {}
  joyMove(e);
});
joyEl.addEventListener('pointermove', (e) => {
  if (joy.active && e.pointerId === joy.id) { e.preventDefault(); joyMove(e); }
});
joyEl.addEventListener('pointerup', joyEnd);
joyEl.addEventListener('pointercancel', joyEnd);
joyEl.addEventListener('pointerleave', (e) => { if (joy.active && e.pointerId === joy.id) joyEnd(); });

function doJump() {
  if (state !== 'play') return;
  if (sit.on) { standUp(); return; }

  /* 점프(스페이스)를 0.6초 안에 두 번 누르면 앞구르기(공중제비) */
  const now = performance.now() / 1000;
  jumpState.taps = now - jumpState.lastTap < 0.6 ? jumpState.taps + 1 : 0;
  jumpState.lastTap = now;
  const wantFlip = false;   /* 더블 점프 덤블링은 없앰 */

  if (!player.onGround) {
    if (wantFlip) startFlip();
    return;
  }

  if (inPond(player.pos.x, player.pos.z)) {
    /* 빙판 위 점프 : 공중에서 한 바퀴 빙글 */
    spin.active = true; spin.t = 0;
  }
  player.vy = 5.4;
  player.onGround = false;
  audioInit();
  sfxJump();
  for (let i = 0; i < 8; i++) {
    puffs.spawn(
      player.pos.x + rndRange(-0.2, 0.2), player.pos.y + 0.06, player.pos.z + rndRange(-0.2, 0.2),
      rndRange(-0.9, 0.9), rndRange(0.3, 1.2), rndRange(-0.9, 0.9),
      rndRange(0.35, 0.65), rndRange(0.12, 0.24), 0xffffff, -1.4, 0.75
    );
  }
  if (wantFlip) startFlip();
}

function startFlip() {
  flip.active = true;
  flip.t = 0;
  jumpState.taps = 0;
  sfxFlip();
  for (let i = 0; i < (REDUCE_MOTION ? 0 : 12); i++) {
    sparks.spawn(
      player.pos.x + rndRange(-0.35, 0.35), player.pos.y + rndRange(0.3, 1.2), player.pos.z + rndRange(-0.35, 0.35),
      rndRange(-1.1, 1.1), rndRange(0.1, 1.3), rndRange(-1.1, 1.1),
      rndRange(0.4, 0.8), rndRange(0.09, 0.18), 0xfff1c7, -0.6, 0.9
    );
  }
}
function endFlip() {
  flip.active = false;
  flip.t = 0;
  sheep.bob.rotation.x = 0;
}
document.getElementById('jump').addEventListener('pointerdown', (e) => { e.preventDefault(); doJump(); });

window.addEventListener('keydown', (e) => {
  const tg = e.target;
  if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA')) return;   /* 닉네임·소원 입력 중에는 게임 키 무시 */
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (k === ' ') { if (!e.repeat) doJump(); return; }
  /* E : 가까이 있으면 소원 게시판 열기/닫기 */
  if (k === 'e' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (state === 'play' && camp.near) { e.preventDefault(); openWish(); return; }
    if (state === 'play' && craft.near) { e.preventDefault(); openCraft(); return; }
    if (state === 'craft') { e.preventDefault(); closeCraft(true); return; }
    if (state === 'play' && sit.near >= 0 && !sit.on) { e.preventDefault(); sitDown(sit.near); return; }
    if (state === 'play' && board.near) { e.preventDefault(); openBoard(); return; }
    if (state === 'board') { e.preventDefault(); closeBoard(); return; }
  }
  /* G : 가까이 있는 즐길 거리(종·과녁·망원경) */
  if (k === 'g' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (state === 'play' && spotNear) { e.preventDefault(); spotNear.use(); return; }
  }
  /* F : 모닥불 가까이에서 장작 넣기 */
  if (k === 'f' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (state === 'play' && wood.near) { e.preventDefault(); throwWood(); return; }
  }
  /* M : 모닥불 근처·벤치에 앉아서 마시멜로 굽기 / R : 2027 행운 쪽지 뽑기 */
  if (k === 'm' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (state === 'play' && roast.near) { e.preventDefault(); startRoast(); return; }
  }
  if (k === 'r' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (state === 'play' && mail.near) { e.preventDefault(); openLuck(); return; }
  }
  if (k === 'escape' && state === 'luck') { closeLuck(); return; }
  if (k === 'escape' && state === 'board') { closeBoard(); return; }
  if (k === 'escape' && state === 'craft') { closeCraft(false); return; }
  keys.add(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

/* camera drag */
let camYaw = 0;
let camPitch = 0.25;
const camDist = 9.6;
/* 시작할 때 왼쪽 앞 소원 게시판이 화면에 들어오도록 카메라를 살짝 왼쪽으로 돌려 둔다 */
const START_CAM_YAW = 0.5;
let dragging = false, dragId = null, lastX = 0, lastY = 0;

canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  dragId = e.pointerId;
  lastX = e.clientX;
  lastY = e.clientY;
  tapMoved = 0;
  tapT0 = performance.now();
  try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging || e.pointerId !== dragId) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  tapMoved += Math.abs(dx) + Math.abs(dy);
  camYaw -= dx * 0.0072;
  camPitch = clamp(camPitch + dy * 0.0042, -0.85, 1.02);   /* 0.06 아래로 내리면 시선이 하늘 쪽으로 들린다 */
});
let tapMoved = 0, tapT0 = 0;
function endDrag(e) {
  const wasDrag = dragging;
  dragging = false;
  dragId = null;
  if (wasDrag && e && tapMoved < 12 && performance.now() - tapT0 < 620) tapSkyLantern(e);
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', () => { dragging = false; dragId = null; });
window.addEventListener('contextmenu', (e) => { if (e.target === canvas) e.preventDefault(); });

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});
/* ---------------- HUD ---------------- */
const elCount = document.getElementById('pouchCount');
const elToast = document.getElementById('toast');
const elCdir = document.getElementById('cdir');
const elCdist = document.getElementById('cdist');
const elArrow = document.querySelector('#compass .dial svg');
const pips = Array.from(document.querySelectorAll('#pouchbar .pip'));
let toastTimer = 0;

function showToast(msg, ms) {
  elToast.textContent = msg;
  elToast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elToast.classList.remove('show'), ms || 2100);
}
function updateHUD() {
  elCount.textContent = collectedCount + '/5';
  pips.forEach((p, i) => p.classList.toggle('on', i < collectedCount));
}

/* ---------------- collect ---------------- */
function collect(item) {
  if (item.collected) return;
  item.collected = true;
  item.fade = 0.001;
  collectedCount++;
  updateHUD();
  sfxCollect(collectedCount);
  for (let i = 0; i < 30; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.5;
    sparks.spawn(
      item.x + Math.cos(a) * r, item.y + rndRange(-0.2, 0.4), item.z + Math.sin(a) * r,
      Math.cos(a) * rndRange(0.6, 2.2), rndRange(0.8, 2.6), Math.sin(a) * rndRange(0.6, 2.2),
      rndRange(0.5, 1.1), rndRange(0.1, 0.26), 0xffd27a, -3.2, 1
    );
  }
  sparks.spawn(item.x, item.y, item.z, 0, 0.4, 0, 0.5, 1.7, 0xfff0c0, 0, 0.85);
  showToast('불빛 ' + collectedCount + '/5 · ' + item.name);
  if (collectedCount >= 5) {
    sfxIgnite();
    setTimeout(() => showToast('불빛을 다 모았어요 · 정상으로 가요', 2600), 900);
  }
}

/* ---------------- movement ---------------- */
function angleLerp(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

const inputVec = new THREE.Vector2();
/* 빙판 스케이트 : 관성 속도(월드 좌표) + 점프 빙글 한 바퀴 */
const SKATE_SPEED = MOVE_SPEED * 1.24;
const skate = { on: false, vx: 0, vz: 0, hinted: false };
const spin = { active: false, t: 0, dur: 0.66 };

function updatePlayer(dt) {
  const playing = state === 'play';
  let ix = 0, iy = 0;
  if (playing) {
    ix += joy.x;
    iy += joy.y;
    if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
    if (keys.has('d') || keys.has('arrowright')) ix += 1;
    if (keys.has('w') || keys.has('arrowup')) iy += 1;
    if (keys.has('s') || keys.has('arrowdown')) iy -= 1;
  }
  inputVec.set(clamp(ix, -1, 1), clamp(iy, -1, 1));
  if (inputVec.length() > 1) inputVec.normalize();
  const inLen = inputVec.length();
  player.moving = inLen > 0.06 && playing;
  if (sit.on) {
    if (inLen > 0.25 || !playing) standUp();
    else {
      const S = SEATS[sit.idx];
      player.pos.x = lerp(player.pos.x, S.x, Math.min(1, dt * 10));
      player.pos.z = lerp(player.pos.z, S.z, Math.min(1, dt * 10));
      player.pos.y = lerp(player.pos.y, S.y, Math.min(1, dt * 10));
      player.facing = angleLerp(player.facing, S.yaw, Math.min(1, dt * 8));
      player.vy = 0; player.speed = 0; player.moving = false; player.onGround = true;
      return;
    }
  }

  const fx = -Math.sin(camYaw);
  const fz = -Math.cos(camYaw);
  const rx = Math.cos(camYaw);
  const rz = -Math.sin(camYaw);
  let wx = fx * inputVec.y + rx * inputVec.x;
  let wz = fz * inputVec.y + rz * inputVec.x;
  const wl = Math.hypot(wx, wz);
  if (wl > 0.0001) { wx /= wl; wz /= wl; }

  const targetSpeed = player.moving ? MOVE_SPEED * Math.min(1, inLen) * (snowRoll.on ? 0.72 : 1) : 0;
  const overPond = playing && !sit.on && inPond(player.pos.x, player.pos.z);
  const onIce = overPond && player.onGround;
  if (onIce) {
    if (!skate.on) {
      /* 빙판에 올라서는 순간 : 지금 걷던 방향의 속도를 이어 받는다 */
      if (wl > 0.0001) { skate.vx = wx * player.speed; skate.vz = wz * player.speed; }
      else { skate.vx = Math.sin(player.facing) * player.speed; skate.vz = Math.cos(player.facing) * player.speed; }
      skate.on = true;
      if (!skate.hinted) { skate.hinted = true; showToast('얼음 위에 올랐어요 · 미끄러지듯 스케이트!', 2300); }
    }
    /* 미끄러운 빙판 : 가속은 부드럽게, 발을 떼면 관성으로 한참 미끄러진다 */
    const skTarget = player.moving ? SKATE_SPEED * Math.min(1, inLen) : 0;
    const k = Math.min(1, dt * (player.moving ? 2.6 : 0.55));
    skate.vx = lerp(skate.vx, player.moving ? wx * skTarget : 0, k);
    skate.vz = lerp(skate.vz, player.moving ? wz * skTarget : 0, k);
    const sp = Math.hypot(skate.vx, skate.vz);
    if (sp > 0.05) {
      player.pos.x += skate.vx * dt;
      player.pos.z += skate.vz * dt;
    }
    player.speed = sp;
    if (sp > 0.35) {
      player.facing = angleLerp(player.facing, Math.atan2(skate.vx, skate.vz), Math.min(1, dt * 5));
      player.moving = true;   /* 미끄러지는 동안 걷기 동작 */
    }
  } else if (overPond) {
    /* 빙판 위에서 점프한 공중 : 미끄러지던 관성 속도를 이어 간다 */
    if (player.moving && wl > 0.0001) {
      skate.vx += wx * 5.5 * dt; skate.vz += wz * 5.5 * dt;
      const hs = Math.hypot(skate.vx, skate.vz);
      if (hs > SKATE_SPEED) { skate.vx *= SKATE_SPEED / hs; skate.vz *= SKATE_SPEED / hs; }
    }
    player.speed = Math.hypot(skate.vx, skate.vz);
  } else {
    if (skate.on) { skate.on = false; skate.vx = 0; skate.vz = 0; }
    player.speed += (targetSpeed - player.speed) * Math.min(1, dt * 14);
    if (player.speed > 0.02 && wl > 0.0001) {
      player.pos.x += wx * player.speed * dt;
      player.pos.z += wz * player.speed * dt;
      const targetAngle = Math.atan2(wx, wz);
      player.facing = angleLerp(player.facing, targetAngle, Math.min(1, dt * 11));
    }
  }
  const skNow = skate.on;

  const rad = Math.hypot(player.pos.x, player.pos.z);
  if (rad > 70) {
    player.pos.x *= 70 / rad;
    player.pos.z *= 70 / rad;
  }

  const floor = floorAt(player.pos.x, player.pos.z);
  if (!player.onGround || player.pos.y > floor + 0.001) {
    player.vy -= 15.5 * dt;
    player.pos.y += player.vy * dt;
    if (player.pos.y <= floor) {
      if (player.vy < -3.5) {
        for (let i = 0; i < 10; i++) {
          puffs.spawn(player.pos.x + rndRange(-0.3, 0.3), floor + 0.05, player.pos.z + rndRange(-0.3, 0.3),
            rndRange(-1.2, 1.2), rndRange(0.2, 1), rndRange(-1.2, 1.2), rndRange(0.4, 0.7), rndRange(0.14, 0.28), 0xffffff, -1.2, 0.8);
        }
      }
      player.pos.y = floor;
      player.vy = 0;
      player.onGround = true;
    }
  } else {
    player.pos.y = floor;
  }

  if (player.moving && player.onGround && !skNow) {
    player.stepTimer += dt;
    if (player.stepTimer > 0.145) {
      player.stepTimer = 0;
      sfxStep();
      const side = Math.sin(player.animT) > 0 ? 1 : -1;
      const ox = Math.cos(player.facing) * 0.16 * side;
      const oz = -Math.sin(player.facing) * 0.16 * side;
      for (let i = 0; i < 6; i++) {
        puffs.spawn(player.pos.x + ox + rndRange(-0.13, 0.13), player.pos.y + 0.05, player.pos.z + oz + rndRange(-0.13, 0.13),
          rndRange(-0.6, 0.6), rndRange(0.3, 0.9), rndRange(-0.6, 0.6), rndRange(0.34, 0.68), rndRange(0.14, 0.3), 0xfdfdff, -1.1, 0.78);
      }
      addFoot(player.pos.x + ox * 0.8, player.pos.z + oz * 0.8);
    }
  } else {
    player.stepTimer = 0.18;
  }
  if (state === 'play') player.playTime += dt;
}

/* ---------------- sheep animation ---------------- */
function updateSheep(dt) {
  const moving = player.moving;
  const spd = clamp(player.speed / MOVE_SPEED, 0, 1);
  player.animT += dt * (moving ? 12.4 * (0.55 + spd * 0.55) : 2.2);

  const sw = Math.sin(player.animT);
  const air = !player.onGround;

  if (air) {
    sheep.legL.rotation.x = lerp(sheep.legL.rotation.x, -0.55, dt * 10);
    sheep.legR.rotation.x = lerp(sheep.legR.rotation.x, 0.35, dt * 10);
    sheep.armL.rotation.x = lerp(sheep.armL.rotation.x, -1.5, dt * 10);
    sheep.armR.rotation.x = lerp(sheep.armR.rotation.x, -1.5, dt * 10);
    sheep.bob.position.y = 0;
  } else if (moving) {
    sheep.legL.rotation.x = sw * 0.8 * spd;
    sheep.legR.rotation.x = -sw * 0.8 * spd;
    sheep.armL.rotation.x = -sw * 0.66 * spd;
    sheep.armR.rotation.x = sw * 0.66 * spd;
    sheep.bob.position.y = Math.abs(Math.sin(player.animT)) * 0.065 * spd;
  } else {
    sheep.legL.rotation.x = lerp(sheep.legL.rotation.x, 0, dt * 8);
    sheep.legR.rotation.x = lerp(sheep.legR.rotation.x, 0, dt * 8);
    sheep.armL.rotation.x = lerp(sheep.armL.rotation.x, Math.sin(player.animT) * 0.05, dt * 6);
    sheep.armR.rotation.x = lerp(sheep.armR.rotation.x, -Math.sin(player.animT) * 0.05, dt * 6);
    sheep.bob.position.y = Math.sin(player.animT) * 0.014;
  }

  sheep.tail.rotation.y = Math.sin(player.animT * 0.62) * 0.22;
  sheep.tail.rotation.x = Math.sin(player.animT * 0.45) * 0.08 + (air ? 0.2 : 0);
  sheep.scarfTail.rotation.x = Math.sin(player.animT * 0.9) * 0.22 - (moving ? 0.28 : 0) - (air ? 0.3 : 0);
  sheep.head.rotation.z = Math.sin(player.animT * 0.5) * 0.035;
  sheep.head.rotation.x = air ? -0.12 : Math.sin(player.animT * 0.42) * 0.02;

  /* 등불을 바라보며 두 손 흔들기 */
  if (cine.cheer) {
    const w = Math.sin(cine.t * 8.4);
    sheep.armR.rotation.x = -2.42 + w * 0.26;
    sheep.armL.rotation.x = -2.22 - w * 0.26;
    sheep.armR.rotation.z = -0.18 - Math.abs(w) * 0.3;
    sheep.armL.rotation.z = 0.18 + Math.abs(w) * 0.3;
    sheep.head.rotation.x = -0.32 + Math.sin(cine.t * 2.4) * 0.05;
    sheep.tail.rotation.y = Math.sin(cine.t * 3.4) * 0.34;
  }

  /* 공중제비 : 몸을 앞으로 한 바퀴 */
  if (flip.active) {
    flip.t += dt;
    const fk = clamp(flip.t / flip.dur, 0, 1);
    sheep.bob.rotation.x = -Math.PI * 2 * smooth(fk);
    sheep.bob.position.y += Math.sin(fk * Math.PI) * 0.22;
    sheep.armL.rotation.x = -2.1;
    sheep.armR.rotation.x = -2.1;
    sheep.legL.rotation.x = -0.7;
    sheep.legR.rotation.x = -0.5;
    if (Math.random() < dt * 46) {
      sparks.spawn(
        player.pos.x + rndRange(-0.32, 0.32), player.pos.y + rndRange(0.4, 1.35), player.pos.z + rndRange(-0.32, 0.32),
        rndRange(-0.7, 0.7), rndRange(-0.1, 0.7), rndRange(-0.7, 0.7),
        rndRange(0.4, 0.85), rndRange(0.08, 0.17), 0xfff0c4, -0.5, 0.9
      );
    }
    if (fk >= 1 || (player.onGround && flip.t > 0.16)) endFlip();
  }

  /* 빙판 점프 빙글 : 몸을 세로축으로 한 바퀴 */
  if (spin.active) {
    spin.t += dt;
    const sk = clamp(spin.t / spin.dur, 0, 1);
    sheep.bob.rotation.y = Math.PI * 2 * smooth(sk);
    if (sk >= 1 || (player.onGround && spin.t > 0.2)) { spin.active = false; sheep.bob.rotation.y = 0; }
  }

  /* 가만히 서 있을 때 아이들 모션 : 고개 갸웃 · 꼬리 살랑 · 두리번 · 살짝 콩 */
  if (!moving && player.onGround && state === 'play' && !cine.cheer) {
    idle.t += dt;
    if (!idle.action && idle.t >= idle.next) {
      idle.action = IDLE_MOVES[Math.floor(Math.random() * IDLE_MOVES.length)];
      idle.time = 0;
      idle.dur = idle.action === 'hop' ? 0.52 : 0.92;
      idle.t = 0;
      idle.next = 3.2 + Math.random() * 4.8;
    }
  } else {
    idle.t = 0;
    idle.action = null;
  }

  if (idle.action) {
    idle.time += dt;
    const ik = clamp(idle.time / idle.dur, 0, 1);
    const env = Math.sin(ik * Math.PI);
    if (idle.action === 'tilt') {
      sheep.head.rotation.z += env * 0.44;
      sheep.head.rotation.y = -env * 0.22;
    } else if (idle.action === 'tail') {
      sheep.tail.rotation.y += Math.sin(ik * Math.PI * 4) * 0.52 * env;
      sheep.scarfTail.rotation.x -= env * 0.12;
    } else if (idle.action === 'look') {
      sheep.head.rotation.y = env * 0.62;
      sheep.head.rotation.z += -env * 0.06;
    } else if (idle.action === 'hop') {
      sheep.bob.position.y += env * 0.075;
      sheep.scarfTail.rotation.x -= env * 0.26;
    }
    if (ik >= 1) {
      idle.action = null;
      idle.time = 0;
      sheep.head.rotation.y = 0;
    }
  }

  if (sit.on) {
    const kind = SEATS[sit.idx].kind;
    sheep.legL.rotation.x = lerp(sheep.legL.rotation.x, -1.45, dt * 12);
    sheep.legR.rotation.x = lerp(sheep.legR.rotation.x, -1.45, dt * 12);
    sheep.bob.position.y = Math.sin(player.animT * 0.9) * 0.012;
    if (kind === 'onsen') {
      /* 온천 : 팔을 양옆 바위에 걸치고 머리를 뒤로 젖혀 느긋하게 */
      sheep.armL.rotation.x = lerp(sheep.armL.rotation.x, -0.5, dt * 6); sheep.armR.rotation.x = lerp(sheep.armR.rotation.x, -0.5, dt * 6);
      sheep.armL.rotation.z = lerp(sheep.armL.rotation.z, 1.15, dt * 6); sheep.armR.rotation.z = lerp(sheep.armR.rotation.z, -1.15, dt * 6);
      sheep.head.rotation.x = -0.18 + Math.sin(player.animT * 0.5) * 0.04;
      sheep.head.rotation.y = Math.sin(player.animT * 0.3) * 0.12;
    } else {
      sheep.armL.rotation.x = lerp(sheep.armL.rotation.x, -0.25, dt * 8);
      sheep.armR.rotation.x = lerp(sheep.armR.rotation.x, -0.25, dt * 8);
      sheep.head.rotation.y = Math.sin(player.animT * 0.35) * 0.25;
    }
  } else {
    /* 눈 굴리기 : 몸을 숙이고 두 팔로 민다 */
    sheep.bob.rotation.x = lerp(sheep.bob.rotation.x, snowRoll.on ? 0.28 : 0, dt * 8);
    if (snowRoll.on) { sheep.armL.rotation.x = -1.15; sheep.armR.rotation.x = -1.15; }
  }

  /* 모닥불 마시멜로 굽기 : 두 손으로 꼬치를 불 쪽으로 내밀어 굽는다 */
  if (roast.active) {
    const rk = clamp(roast.t / roast.dur, 0, 1);
    const reach = -1.5 - smooth(clamp(rk * 5, 0, 1)) * 0.38;
    const wob = Math.sin(roast.t * 6.4) * 0.05;
    sheep.armL.rotation.x = reach + wob;
    sheep.armR.rotation.x = reach - wob;
    sheep.armL.rotation.z = 0.46;
    sheep.armR.rotation.z = -0.46;
    sheep.head.rotation.x = 0.16 + Math.sin(roast.t * 3.1) * 0.03;
  }
  if (!(sit.on && SEATS[sit.idx].kind === 'onsen')) { sheep.armL.rotation.z = lerp(sheep.armL.rotation.z, 0.18, dt * 8); sheep.armR.rotation.z = lerp(sheep.armR.rotation.z, -0.18, dt * 8); }
  sheep.root.position.set(player.pos.x, player.pos.y, player.pos.z);
  sheep.root.rotation.y = player.facing;
}

/* ---------------- camera ---------------- */
const camPos = new THREE.Vector3(START_X + Math.sin(0) * camDist, floorAt(START_X, START_Z) + 4, START_Z + camDist);
/* 평소 따라가는 카메라가 가야 할 자리 (새해 연출에서 돌아올 때 쓴다) */
function normalCamTarget() {
  const tgt = new THREE.Vector3(player.pos.x, player.pos.y + 1.25, player.pos.z);
  const effPitch = Math.max(camPitch, 0.06);
  const pos = new THREE.Vector3(
    Math.sin(camYaw) * Math.cos(effPitch), Math.sin(effPitch), Math.cos(camYaw) * Math.cos(effPitch)
  ).multiplyScalar(camDist).add(tgt);
  const minY = groundHeight(pos.x, pos.z) + 1.45;
  if (pos.y < minY) pos.y = minY;
  return { pos, look: tgt };
}
let roastCamK = 0, decoCamK = 0;
function updateCamera(dt) {
  if (newYear.camera(dt, camPos)) return;   /* 새해 연출 중에는 하늘 높이 뜬 시점 */
  /* 등불이 떠오를 때 : 양과 등불을 함께 담는 시네마틱 앵글 */
  if (cine.active) {
    const lant = wishLantern.group.position;
    const sheepPt = new THREE.Vector3(player.pos.x, player.pos.y + 1.32, player.pos.z);
    const k = clamp(cine.t / cine.dur, 0, 1);
    const look = sheepPt.clone().lerp(lant, smooth(k) * 0.58);
    cine.look.lerp(look, 1 - Math.exp(-dt * 3.4));
    const dist = 8.4 + Math.min(2.6, cine.t * 0.7);
    const pitch = 0.19;
    const desired = new THREE.Vector3(
      Math.sin(cine.yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(cine.yaw) * Math.cos(pitch)
    ).multiplyScalar(dist).add(new THREE.Vector3(player.pos.x, player.pos.y + 0.9, player.pos.z));
    camPos.lerp(desired, 1 - Math.exp(-dt * 3.2));
    camera.position.copy(camPos);
    camera.lookAt(cine.look);
    return;
  }

  const tgt = new THREE.Vector3(player.pos.x, player.pos.y + 1.25, player.pos.z);
  /* 카메라는 0.06 rad 아래로는 내려가지 않고(땅에 파묻힘), 대신 바라보는 점을 위로 올려 하늘을 올려다본다 */
  const effPitch = Math.max(camPitch, 0.06);
  const lookUp = Math.max(0, 0.06 - camPitch);
  const off = new THREE.Vector3(
    Math.sin(camYaw) * Math.cos(effPitch),
    Math.sin(effPitch),
    Math.cos(camYaw) * Math.cos(effPitch)
  ).multiplyScalar(camDist);
  /* 마시멜로를 구울 때 : 양의 옆모습과 모닥불이 함께 보이도록 카메라가 천천히 돌아간다 */
  roastCamK = lerp(roastCamK, roast.active && !cine.active ? 1 : 0, 1 - Math.exp(-dt * 2.6));
  if (roastCamK > 0.003) {
    const ry = player.facing + 1.2, rp = 0.14, rd = 4.3;
    const roff = new THREE.Vector3(Math.sin(ry) * Math.cos(rp), Math.sin(rp), Math.cos(ry) * Math.cos(rp)).multiplyScalar(rd);
    off.lerp(roff, smooth(roastCamK));
    tgt.x = lerp(tgt.x, lerp(player.pos.x, CAMP_X, 0.3), smooth(roastCamK));
    tgt.z = lerp(tgt.z, lerp(player.pos.z, CAMP_Z, 0.3), smooth(roastCamK));
    tgt.y -= 0.12 * smooth(roastCamK);
  }
  /* 눈사람을 꾸밀 때 : 눈사람이 잘 보이도록 옆에서 비춘다 */
  decoCamK = lerp(decoCamK, decoView.on && !cine.active ? 1 : 0, 1 - Math.exp(-dt * 3));
  if (decoCamK > 0.003) {
    off.multiplyScalar(lerp(1, 0.62, smooth(decoCamK)));   /* 방향은 사용자가 돌린 그대로, 거리만 가까이 */
    tgt.x = lerp(tgt.x, lerp(player.pos.x, decoView.x, 0.7), smooth(decoCamK));
    tgt.z = lerp(tgt.z, lerp(player.pos.z, decoView.z, 0.7), smooth(decoCamK));
    tgt.y += 0.25 * smooth(decoCamK);
  }
  const desired = tgt.clone().add(off);
  const minY = groundHeight(desired.x, desired.z) + 1.45;
  if (desired.y < minY) desired.y = minY;
  const k = 1 - Math.exp(-dt * (state === 'intro' ? 2.6 : lerp(10, 4.5, roastCamK)));
  camPos.lerp(desired, k);
  camera.position.copy(camPos);
  if (lookUp > 0) tgt.y += lookUp * camDist * 3.2;
  camera.lookAt(tgt);
}
/* ---------------- items ---------------- */
let sparkleTimer = 0;
function updateItems(dt, t) {
  items.forEach((it) => {
    if (it.collected) {
      if (it.fade !== undefined) {
        it.fade += dt * 2.6;
        const k = Math.max(0, 1 - it.fade);
        it.group.scale.setScalar(0.9 * k + 0.1 * k * k);
        it.group.position.y = it.baseY + (1 - k) * 1.1;
        it.glow.material.opacity = 0.85 * k;
        if (k <= 0.02) { it.group.visible = false; it.fade = undefined; }
      }
      return;
    }
    const bobY = it.baseY + Math.sin(t * 1.7 + it.phase) * 0.13;
    it.group.position.y = bobY;
    it.group.rotation.y = t * 0.85 + it.phase;
    const pulse = 0.52 + Math.sin(t * 2.6 + it.phase) * 0.12;
    it.glow.material.opacity = pulse;
    it.glow.scale.setScalar(1.15 + Math.sin(t * 2.6 + it.phase) * 0.14);
    it.ring.rotation.z = t * 0.9 + it.phase;
    it.ring.scale.setScalar(1 + Math.sin(t * 1.9 + it.phase) * 0.07);
    it.ring.material.opacity = 0.34 + Math.sin(t * 1.6 + it.phase) * 0.12;

    if (state === 'play') {
      const dx = it.x - player.pos.x;
      const dz = it.z - player.pos.z;
      const dy = bobY - (player.pos.y + 0.8);
      if (dx * dx + dz * dz < 1.55 * 1.55 && Math.abs(dy) < 1.5) collect(it);
    }
  });

  sparkleTimer += dt;
  if (sparkleTimer > 0.16) {
    sparkleTimer = 0;
    items.forEach((it) => {
      if (it.collected) return;
      const a = Math.random() * 6.28;
      sparks.spawn(
        it.x + Math.cos(a) * 0.42, it.baseY + rndRange(-0.3, 0.4), it.z + Math.sin(a) * 0.42,
        Math.cos(a) * 0.18, rndRange(0.15, 0.5), Math.sin(a) * 0.18,
        rndRange(0.7, 1.3), rndRange(0.06, 0.13), 0xffe1a0, 0.15, 0.9
      );
    });
  }
}

/* ---------------- 분위기 연출 : 얼음 반짝임 · 창문 불빛 펄스 · 하늘 등불 ---------------- */
function updateAmbient(dt, t) {
  village.update(t);
  iceMat.uniforms.uTime.value = t;
  iceMat.uniforms.uNight.value = nightLevel;
  /* 빙판 연못 반짝임 */
  if (pondFx) {
    const p = pondFx.sparkles, cols = p.positions;
    for (let i = 0; i < p.phases.length; i++) {
      const k = Math.max(0, Math.sin(t * 1.7 + p.phases[i]));
      const v = 0.1 + k * k * 0.9;
      cols[i * 3] = v; cols[i * 3 + 1] = v; cols[i * 3 + 2] = v * 1.05;
    }
    pondFx.sparkles.geo && (pondFx.sparkles.geo.attributes.color.needsUpdate = true);
  }

  for (let i = 0; i < cabinWindows.length; i++) {
    const w = cabinWindows[i];
    const p = 0.5 + 0.5 * Math.sin(t * 1.55 + i * 2.1);
    w.glass.emissiveIntensity = 1.28 + p * 0.52;
    w.sprite.material.opacity = 0.33 + p * 0.22;
    w.sprite.scale.set(1.0 + p * 0.2, 1.0 + p * 0.2, 1);
  }

  skyField.update(dt, t, nightLevel);
}

/* ---------------- campfire ---------------- */
let flameLevel = 0.55;
const FIRE_BASE_COL = new THREE.Color(0xff8a3c);
const FIRE_WARM_COL = new THREE.Color(0xffb45c);
function updateCampfire(dt, t) {
  if (woodBoost > 0) woodBoost = Math.max(0, woodBoost - dt * (0.42 + woodBoost * 0.25));
  const woodK = Math.min(1, woodBoost);
  const target = collectedCount >= 5 ? (cine.active ? 1.05 : 1.55) : 0.85;
  flameLevel += (target - flameLevel) * Math.min(1, dt * 1.4);
  const flick = 1 + Math.sin(t * 11.3) * 0.06 + Math.sin(t * 7.1) * 0.05;
  const FIRE_BOOST = 1.25;
  const boost = 1 + woodBoost * 0.55;
  flameGroup.scale.set(flameLevel * flick * FIRE_BOOST * boost, flameLevel * (1 + Math.sin(t * 9.4) * 0.09) * FIRE_BOOST * boost, flameLevel * flick * FIRE_BOOST * boost);
  flameGroup.rotation.y = t * 0.6;
  campLight.intensity = (collectedCount >= 5 ? (cine.active ? 17 : 26) : 11) * (0.9 + Math.sin(t * 12.1) * 0.1) * (1 + woodBoost * 0.8);
  campLight.color.copy(FIRE_BASE_COL).lerp(FIRE_WARM_COL, woodK);
  if (campHalo) campHalo.material.opacity = 0.22 + woodK * 0.16;
  if (campHalo2) campHalo2.material.opacity = 0.4 + woodK * 0.24;
  if (campEmberMat) campEmberMat.opacity = 0.42 + Math.sin(t * 5.3) * 0.1 + woodK * 0.34;
  if (collectedCount >= 5 && Math.random() < dt * 22) {
    sparks.spawn(
      CAMP_X + rndRange(-0.5, 0.5), groundHeight(CAMP_X, CAMP_Z) + rndRange(0.4, 1.4), CAMP_Z + rndRange(-0.5, 0.5),
      rndRange(-0.3, 0.3), rndRange(1.1, 2.4), rndRange(-0.3, 0.3),
      rndRange(0.8, 1.8), rndRange(0.07, 0.16), 0xffb761, 0.5, 0.95
    );
  }
  /* 장작을 넣은 직후에는 불똥이 활발하게 튄다 */
  if (woodBoost > 0.03 && Math.random() < dt * (24 + woodBoost * 46)) {
    sparks.spawn(
      CAMP_X + rndRange(-0.6, 0.6), groundHeight(CAMP_X, CAMP_Z) + rndRange(0.5, 1.6), CAMP_Z + rndRange(-0.6, 0.6),
      rndRange(-0.5, 0.5), rndRange(1.4, 3.0), rndRange(-0.5, 0.5),
      rndRange(0.7, 1.5), rndRange(0.08, 0.18), 0xffb761, 0.5, 0.95
    );
  }
  warmLights.forEach((w) => {
    w.light.intensity = w.base * (0.92 + Math.sin(t * 3.1 + w.phase) * 0.06 + Math.sin(t * 7.7 + w.phase) * 0.04);
  });
}

/* ---------------- snow fall ---------------- */
function updateSnow(dt) {
  if (REDUCE_MOTION) dt *= 0.35;
  const px = player.pos.x, pz = player.pos.z;
  for (let i = 0; i < SNOW_N; i++) {
    const i3 = i * 3;
    snowPos[i3] += (snowVel[i3] + Math.sin((snowPos[i3 + 1] + i) * 0.7) * 0.18) * dt;
    snowPos[i3 + 1] += snowVel[i3 + 1] * dt;
    snowPos[i3 + 2] += (snowVel[i3 + 2] + Math.cos((snowPos[i3 + 1] + i) * 0.6) * 0.18) * dt;
    if (snowPos[i3 + 1] < player.pos.y - 6) {
      snowPos[i3] = px + rndRange(-snowSpan, snowSpan);
      snowPos[i3 + 1] = player.pos.y + rndRange(24, 36);
      snowPos[i3 + 2] = pz + rndRange(-snowSpan, snowSpan);
    }
    if (snowPos[i3] - px > snowSpan) snowPos[i3] -= snowSpan * 2;
    if (snowPos[i3] - px < -snowSpan) snowPos[i3] += snowSpan * 2;
    if (snowPos[i3 + 2] - pz > snowSpan) snowPos[i3 + 2] -= snowSpan * 2;
    if (snowPos[i3 + 2] - pz < -snowSpan) snowPos[i3 + 2] += snowSpan * 2;
  }
  snowGeo.attributes.position.needsUpdate = true;
}

/* ---------------- compass ---------------- */
function updateCompass() {
  let tx, tz, label;
  const remaining = items.filter((i) => !i.collected);
  if (remaining.length > 0) {
    let best = remaining[0], bd = Infinity;
    remaining.forEach((i) => {
      const d = (i.x - player.pos.x) ** 2 + (i.z - player.pos.z) ** 2;
      if (d < bd) { bd = d; best = i; }
    });
    tx = best.x; tz = best.z;
    label = '불빛';
  } else {
    tx = CAMP_X; tz = CAMP_Z;
    label = '모닥불';
  }
  const dx = tx - player.pos.x;
  const dz = tz - player.pos.z;
  const dist = Math.hypot(dx, dz);
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
  const nx = dx / (dist || 1), nz = dz / (dist || 1);
  const cross = fx * nz - fz * nx;
  const dot = fx * nx + fz * nz;
  const bearing = Math.atan2(cross, dot) * 180 / Math.PI;
  elArrow.style.transform = 'rotate(' + bearing.toFixed(1) + 'deg)';
  elCdir.textContent = label;
  elCdist.textContent = dist < 4 ? '아주 가까워요' : Math.round(dist * 0.6) + 'm';
}

/* ---------------- ending : 소원 적기 → 등불 날리기 ---------------- */
const elWishOverlay = document.getElementById('wishOverlay');
const elWishInput = document.getElementById('wishInput');
const elWishCount = document.getElementById('wishCount');
const elFlyBtn = document.getElementById('flyBtn');
let endingStarted = false;

const dayTint = {
  top: new THREE.Color(0x7f9ddc), mid: new THREE.Color(0xd5bad2), bot: new THREE.Color(0xffd3a6),
  fog: new THREE.Color(FOG_COLOR), sun: 1.62, hemi: 0.78, rim: 0.5
};
const nightTint = {
  top: new THREE.Color(0x060d1c), mid: new THREE.Color(0x101d36), bot: new THREE.Color(0x2a3552),
  fog: new THREE.Color(0x141d30), sun: 0.14, hemi: 0.3, rim: 0.18
};

/* 해질녘 → 밤하늘로 서서히 물들이기 */
let nightLevel = 0;
function applyNight(n) {
  nightLevel = n;
  skyMat.uniforms.topCol.value.copy(dayTint.top).lerp(nightTint.top, n);
  skyMat.uniforms.midCol.value.copy(dayTint.mid).lerp(nightTint.mid, n);
  skyMat.uniforms.botCol.value.copy(dayTint.bot).lerp(nightTint.bot, n);
  scene.fog.color.copy(dayTint.fog).lerp(nightTint.fog, n);
  sun.intensity = lerp(dayTint.sun, nightTint.sun, n);
  hemi.intensity = lerp(dayTint.hemi, nightTint.hemi, n);
  rimLight.intensity = lerp(dayTint.rim, nightTint.rim, n);
  stars.mat.uniforms.uOpacity.value = smooth(clamp(n * 1.15, 0, 1)) * 0.95;
}

/* 정상 도착 → 소원 입력 */
function openWish() {
  if (endingStarted) return;
  endingStarted = true;
  state = 'wish';
  setCampNear(false);
  player.moving = false;
  player.speed = 0;
  player.facing = Math.atan2(CAMP_X - player.pos.x, CAMP_Z - player.pos.z);
  camYaw = player.facing + Math.PI;
  camPitch = 0.26;
  elWishInput.value = '';
  elWishCount.textContent = '0/40';
  clearWishError();
  elWishOverlay.hidden = false;
  /* 키보드가 있는 기기에서만 입력창에 바로 포커스(터치 기기는 키보드가 불쑥 뜨는 걸 피함) */
  trapOpen(elWishOverlay, window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches ? elWishInput : null);
  document.getElementById('app').classList.add('cinema');
  hideBubble();
  sfxIgnite();
  showToast('모닥불에 도착했어요 · 소원을 적어 보세요', 2600);
}

const elWishError = document.getElementById('wishError');
function clearWishError() {
  elWishInput.classList.remove('bad');
  elWishError.hidden = true;
}
function currentWish() {
  const v = (elWishInput.value || '').replace(/\s+/g, ' ').trim();
  return (v || DEFAULT_WISH).slice(0, 40);
}

/* 등불 날리기 시작 */
function startWishFlight() {
  if (state !== 'wish') return;
  /* 소원을 안 적었으면 날리지 않고 입력칸에 안내를 보여 준다 */
  if (!elWishInput.value.replace(/\s+/g, '').length) {
    elWishError.hidden = false;
    elWishInput.classList.remove('bad'); void elWishInput.offsetWidth; elWishInput.classList.add('bad');
    try { elWishInput.focus(); } catch (err) {}
    return;
  }
  wishText = currentWish();
  /* 모두의 등불에 올라갈 수 없는 문구(욕설·링크 등)는 연출 전에 미리 알려 준다 */
  const chk = validateWish(wishText);
  if (!chk.ok && (chk.reason === 'blocked' || chk.reason === 'link')) {
    showToast(chk.reason === 'link'
      ? '링크나 연락처는 적을 수 없어요. 소원만 적어 주세요'
      : '이 표현은 쓸 수 없어요. 다른 말로 적어 주세요', 2800);
    elWishInput.classList.remove('bad'); void elWishInput.offsetWidth; elWishInput.classList.add('bad');
    try { elWishInput.focus(); } catch (err) {}
    return;
  }
  hideBubble();
  elWishOverlay.hidden = true;
  trapClose();
  try { elWishInput.blur(); } catch (err) {}
  publishOwnWish(wishText);

  state = 'ending';
  cine.active = true;
  cine.t = 0;
  cine.t0 = performance.now();
  cine.done = false;
  cine.cheer = true;
  cine.night = 0;
  cine.hop = 0;

  /* 양 옆에서 시작해 양이 올려다보는 구도 */
  cine.yaw = player.facing + Math.PI + 0.62;
  camYaw = cine.yaw;
  camPitch = 0.17;
  const fx = Math.sin(player.facing), fz = Math.cos(player.facing);
  cine.start.set(player.pos.x + fx * 0.95, player.pos.y + 1.15, player.pos.z + fz * 0.95);
  /* 다른 양들 화면에도 같은 자리에서 등불이 떠오르도록 알린다 (DB 저장 없음 · 화면 연출만) */
  mp.shareLantern({ x: cine.start.x, y: cine.start.y, z: cine.start.z });
  wishLantern.group.position.copy(cine.start);
  wishLantern.group.scale.setScalar(0.12);
  wishLantern.group.visible = true;
  cine.look.set(player.pos.x, player.pos.y + 1.35, player.pos.z);
  applyNight(0);

  sfxFinale();
  showToast('등불이 떠올라요', 1900);
}

/* 3초여 간의 상승 연출 */
function updateCine(dt, t) {
  if (!cine.active) return;
  /* 프레임률과 무관하게 실제 시간으로 진행 (느린 기기에서도 3.6초) */
  cine.t = (performance.now() - cine.t0) / 1000;
  const k = clamp(cine.t / cine.dur, 0, 1);
  const rise = easeInOut(k) * 12.5 + (cine.done ? Math.min(24, (cine.t - cine.dur) * 1.4) : 0);
  const swirl = 0.22 + k * 0.34;
  wishLantern.group.position.set(
    cine.start.x + Math.sin(cine.t * 1.5) * swirl,
    cine.start.y + rise,
    cine.start.z + Math.cos(cine.t * 1.15) * swirl
  );
  const sc = (0.08 + 0.6 * smooth(Math.min(1, cine.t / 0.55))) * (1 - 0.13 * k);
  wishLantern.group.scale.setScalar(sc);
  wishLantern.group.rotation.y = cine.t * 0.42;

  const flick = 0.86 + Math.sin(t * 9.1) * 0.09 + Math.sin(t * 5.3) * 0.05;
  wishLantern.light.intensity = lerp(17, 7, k) * flick;
  wishLantern.glowA.material.opacity = (0.34 - 0.14 * k) * flick * 1.15;
  wishLantern.glowB.material.opacity = (0.58 - 0.26 * k) * flick;
  wishLantern.core.scale.set(1 + Math.sin(t * 7.7) * 0.03, 1.55 + Math.sin(t * 7.7) * 0.09, 1);
  wishLantern.tassel.rotation.z = Math.sin(cine.t * 1.9) * 0.22;

  /* 등불을 따라 흩날리는 황금빛 불티 */
  if (Math.random() < dt * 44) {
    const p = wishLantern.group.position;
    sparks.spawn(
      p.x + rndRange(-0.34, 0.34), p.y + rndRange(-0.5, 0.2), p.z + rndRange(-0.34, 0.34),
      rndRange(-0.14, 0.14), rndRange(-0.05, 0.55), rndRange(-0.14, 0.14),
      rndRange(0.9, 1.8), rndRange(0.05, 0.12), 0xffcf82, 0.3, 0.95
    );
  }

  cine.night = smooth(clamp((cine.t - 0.2) / 2.4, 0, 1));
  applyNight(cine.night);

  /* 양이 꽃잖게 껑충 */
  cine.hop += dt;
  if (cine.cheer && cine.hop > 1.15 && player.onGround) {
    cine.hop = 0;
    player.vy = 2.9;
    player.onGround = false;
  }

  if (!cine.done && cine.t >= cine.dur) finishFlight();
}

function finishFlight() {
  cine.done = true;
  cine.cheer = false;
  buildWishCard(wishText);
  document.getElementById('cardImg').src = getCardUrl();
  document.getElementById('cardOverlay').hidden = false;
  document.getElementById('cardEyebrow').textContent = 'GAME CLEAR ★ WINTER';
}

/* ---------------- share / save → share.js ---------------- */
initShare({ getWishText: () => wishText });

/* ---------------- 모두의 등불 : 카운터 · 하늘 등불 · 내 소원 등록 ---------------- */
const elLanternBadge = document.getElementById('lanternBadge');
const elLanternNum = document.getElementById('lanternNum');
let lanternTotal = 0;
let lanternSource = 'seed';

/* 게시판과 공유하는 최신 목록 */
const board = {
  items: [],
  count: 0,
  source: 'seed',
  mine: [],
  loading: false,
  near: false,
  open: false
};

function setLanternTotal(n, bump) {
  lanternTotal = Math.max(0, n | 0);
  elLanternNum.textContent = lanternTotal.toLocaleString('ko-KR');
  if (bump) {
    elLanternBadge.classList.remove('pulse');
    void elLanternBadge.offsetWidth;
    elLanternBadge.classList.add('pulse');
  }
}

async function loadSkyLanterns() {
  const res = await loadLanterns({ limit: 30 });
  lanternSource = res.source;
  skyField.build(res.items || [], 24);
  setLanternTotal(res.count || (res.items || []).length);
  board.items = res.items || [];
  board.source = res.source;
  board.count = res.count || board.items.length;
  if (board.open) renderBoard();
  if (res.source === 'supabase') elLanternBadge.classList.add('pulse');
}

/* 내가 띄운 소원도 하늘에 하나 더 (Supabase 키가 있으면 POST) */
async function publishOwnWish(text) {
  const v = validateWish(text);
  if (!v.ok) {
    if (v.reason === 'blocked' || v.reason === 'link') showToast('이 소원은 모두의 등불에 올라가지 않아요');
    return;
  }
  skyField.add(
    { id: 'me-' + Date.now(), wish: v.wish, nickname: '', mine: true },
    { angle: -Math.PI / 2 + rndRange(-0.3, 0.3), radius: 17, baseY: CAMP_GY + 8, enter: 3.2, scale: rndRange(3.1, 3.8) }
  );
  setLanternTotal(lanternTotal + 1, true);
  if (!isConfigured()) return;
  const res = await postLantern({ wish: v.wish });
  if (!res.ok) {
    console.warn('[lanterns] 내 소원 등록 실패', res.reason);
    /* 서버가 거절한 경우 : 내 등불은 하늘에 남기되 모두의 등불 카운트엔 넣지 않는다 */
    if (res.reason === 'rate_limited' || res.reason === 'rejected') {
      setLanternTotal(Math.max(0, lanternTotal - 1));
      showToast(res.reason === 'rate_limited'
        ? '소원을 너무 자주 띄웠어요. 잠시 뒤에 다시 올려 주세요'
        : '이 소원은 모두의 등불에 올라가지 않아요');
    }
    return;
  }
  /* 게시판에도 바로 붙도록 (서버가 돌려준 행을 그대로 기억) */
  const row = res.item || {};
  board.mine.unshift({
    id: String(row.id || ('me-' + Date.now())),
    wish: row.wish || res.wish || v.wish,
    created_at: row.created_at || new Date().toISOString(),
    mine: true
  });
  if (board.mine.length > 8) board.mine.length = 8;
  if (board.open) renderBoard();
}

function skyWho(d) {
  if (d.mine) return '내 등불';
  return d.nickname ? '@' + d.nickname : '누군가의 소원';
}

function showSkyWish(it) {
  if (!it) return;
  showBubble(
    skyWho(it.data), it.data.wish,
    () => new THREE.Vector3(it.group.position.x, it.group.position.y + 1.1 * it.scale, it.group.position.z),
    4.4, 'sky'
  );
  bell(1046, null, 0.7, 0.055);
}

/* '모두의 등불 보기' : 소원 게시판 모달을 연다 (게시판 앞까지 가지 않아도 볼 수 있다) */
elLanternBadge.addEventListener('click', () => {
  audioInit();
  openBoard();
});

/* 더블클릭·더블탭 확대와 텍스트 선택을 막는다 (입력창은 제외). 핀치 확대는 접근성을 위해 그대로 허용 */
document.addEventListener('dblclick', (e) => {
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
  e.preventDefault();
}, { passive: false });

/* 하늘 등불 탭 · 클릭 */
const raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
function tapSkyLantern(e) {
  if (state === 'loading' || state === 'wish') return;
  const rect = canvas.getBoundingClientRect();
  _ndc.set(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(_ndc, camera);
  showSkyWish(skyField.pick(raycaster));
}

/* ---------------- 모닥불 벤치에 앉기 ---------------- */
const SEATS = [0, 1].map((i) => {
  const a = 0.9 + i * Math.PI;
  const x = CAMP_X + Math.cos(a) * 2.6 * 1.3, z = CAMP_Z + Math.sin(a) * 2.6 * 1.3;
  return { x, z, yaw: -a + Math.PI / 2 + Math.PI, y: groundHeight(x, z) + 0.72 - 0.3, kind: 'bench', r: 1.9, icon: '🪑', label: '앉기' };
});
const sit = { on: false, idx: 0, near: -1 };
const elSitPrompt = document.getElementById('sitPrompt');
const sitKind = () => (sit.on ? SEATS[sit.idx].kind : '');
const sitAtCamp = () => sit.on && SEATS[sit.idx].kind === 'bench';
function sitDown(i) {
  sit.on = true; sit.idx = i;
  elSitPrompt.classList.remove('show');
  const k = SEATS[i].kind;
  sheep.setOutfit(k);
  if (k === 'onsen') { bell(392, null, 0.9, 0.04); showToast('♨ 온천 · 수건을 얹고 뜨끈하게 쉬는 중… 움직이면 나와요', 3200); }
  else bell(520, null, 0.3, 0.03);
}
function standUp() {
  if (!sit.on) return;
  const S = SEATS[sit.idx];
  sit.on = false;
  sheep.setOutfit('default');
  if (S.exit) { player.pos.x = S.exit.x; player.pos.z = S.exit.z; }
  else { player.pos.x += Math.sin(S.yaw) * 1.1; player.pos.z += Math.cos(S.yaw) * 1.1; }
  player.pos.y = floorAt(player.pos.x, player.pos.z);
  player.onGround = true; player.vy = 0;
}
function updateSit(dt) {
  if (state !== 'play' && sit.on) standUp();
  let near = -1;
  if (state === 'play' && !sit.on) {
    SEATS.forEach((S, i) => { if (Math.hypot(player.pos.x - S.x, player.pos.z - S.z) < (S.r || 1.9) && player.pos.y < S.y + 2.2) near = i; });
  }
  if (near !== sit.near) {
    sit.near = near;
    elSitPrompt.classList.toggle('show', near >= 0);
    if (near >= 0) {
      const S = SEATS[near];
      elSitPrompt.children[0].textContent = S.icon; elSitPrompt.children[1].textContent = S.label;
    }
  }
}
elSitPrompt.addEventListener('click', () => { if (sit.near >= 0) sitDown(sit.near); });

/* ---------------- 소원 게시판 : 다가가면 열리는 모두의 소원 ---------------- */
const elBoardPrompt = document.getElementById('boardPrompt');
const elBoardOverlay = document.getElementById('boardOverlay');
const elBoardNotes = document.getElementById('boardNotes');
const elBoardTotal = document.getElementById('boardTotal');
const elBoardFoot = document.getElementById('boardFoot');
const elBoardScroll = document.getElementById('boardScroll');

function boardList() {
  const own = board.mine.map((m) => Object.assign({}, m));
  const ownIds = new Set(own.map((o) => String(o.id)));
  const rest = board.items.filter((it) => !ownIds.has(String(it.id)));
  return own.concat(rest);
}

function boardCount() {
  return Math.max(lanternTotal | 0, board.count | 0, boardList().length);
}

function shortDate(iso) {
  const d = new Date(iso);
  if (!iso || isNaN(d.getTime())) return '';
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return (d.getMonth() + 1) + '.' + p(d.getDate());
}

function renderBoard() {
  const items = boardList();
  elBoardTotal.textContent = boardCount().toLocaleString('ko-KR');
  elBoardNotes.textContent = '';

  if (!items.length) {
    const empty = document.createElement('p');
    empty.className = 'board-empty';
    empty.textContent = board.loading
      ? '마을 사람들 소원을 모으는 중…'
      : '아직 붙은 소원이 없어요. 정상 모닥불에서 첫 소원을 남겨 보세요.';
    elBoardNotes.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  items.forEach((it, i) => {
    const card = document.createElement('article');
    const taped = i % 3 === 1;
    card.className = 'wnote c' + (i % 5) + (taped ? ' tape' : '');
    card.style.setProperty('--tilt', (((i * 41) % 17) / 10 - 0.8).toFixed(2) + 'deg');

    const meta = document.createElement('div');
    meta.className = 'meta';
    const no = document.createElement('b');
    no.textContent = '#' + (i + 1);
    const when = document.createElement('span');
    when.textContent = it.mine ? '방금' : shortDate(it.created_at);
    meta.appendChild(no);
    meta.appendChild(when);

    const txt = document.createElement('p');
    txt.className = 'txt';
    txt.textContent = it.wish;

    card.appendChild(meta);
    card.appendChild(txt);

    if (it.mine) {
      const badge = document.createElement('span');
      badge.className = 'mineBadge';
      badge.textContent = '내 소원';
      card.appendChild(badge);
    } else if (!taped) {
      const pin = document.createElement('span');
      pin.className = 'pin';
      card.appendChild(pin);
    }
    frag.appendChild(card);
  });
  elBoardNotes.appendChild(frag);
}

async function refreshBoard() {
  if (board.loading) return;
  board.loading = true;
  try {
    const res = await loadLanterns({ limit: 60 });
    if (res.items && res.items.length) {
      board.items = res.items;
      board.source = res.source;
      board.count = Math.max(res.count || 0, res.items.length);
    }
  } catch (err) {
    console.warn('[board] refresh failed', err);
  } finally {
    board.loading = false;
  }
  renderBoard();
  updateBoardFoot();
}

function updateBoardFoot() {
  if (board.source === 'supabase') {
    elBoardFoot.textContent = '방금 띄운 소원도 바로 붙어요 · 최신순';
  } else {
    elBoardFoot.textContent = '연결이 잠시 쉬는 중 · 마을 사람들 소원으로 보여 드려요';
  }
}

function openBoard() {
  if (state !== 'play') return;
  state = 'board';
  board.open = true;
  player.moving = false;
  player.speed = 0;
  audioInit();
  bell(784, null, 0.75, 0.05);
  board.near = false;
  elBoardPrompt.classList.remove('show');
  document.getElementById('app').classList.remove('nearboard');
  elBoardOverlay.hidden = false;
  trapOpen(elBoardOverlay, document.getElementById('boardClose'));
  elBoardScroll.scrollTop = 0;
  renderBoard();
  updateBoardFoot();
  refreshBoard();
}

function closeBoard() {
  if (!board.open) return;
  board.open = false;
  elBoardOverlay.hidden = true;
  trapClose();
  if (state === 'board') state = 'play';
}

function updateBoardProximity() {
  const d = Math.hypot(player.pos.x - BOARD_X, player.pos.z - BOARD_Z);
  const near = state === 'play' && d < BOARD_RADIUS;
  if (near !== board.near) {
    board.near = near;
    elBoardPrompt.classList.toggle('show', near);
    document.getElementById('app').classList.toggle('nearboard', near);
    if (near) bell(660, null, 0.4, 0.035);
  }
  /* 게시판 위 작은 불빛은 살짝씩 흔들리게 */
  const t = performance.now() / 1000;
  const fl = 0.9 + Math.sin(t * 3.4) * 0.06 + Math.sin(t * 8.1) * 0.04;
  wishBoard.light.intensity = 5.5 * fl;
  wishBoard.glow.material.opacity = 0.52 * fl;
}

elBoardPrompt.addEventListener('click', () => { openBoard(); });
document.getElementById('boardClose').addEventListener('click', closeBoard);
document.getElementById('boardRefresh').addEventListener('click', () => { refreshBoard(); });
elBoardOverlay.addEventListener('click', (e) => { if (e.target === elBoardOverlay) closeBoard(); });

/* ---------------- 모닥불 버튼 · 오두막 등불 꾸미기 ---------------- */
const CAMP_BTN_RADIUS = 4.6;
const CRAFT_RADIUS = 3.4;
const camp = { near: false };
const craft = { open: false, near: false };
const elCampPrompt = document.getElementById('campPrompt');
const elCraftPrompt = document.getElementById('craftPrompt');
const elCraftOverlay = document.getElementById('craftOverlay');
const appEl = document.getElementById('app');

function setCampNear(near) {
  if (near === camp.near) return;
  camp.near = near;
  elCampPrompt.classList.toggle('show', near);
  appEl.classList.toggle('nearcamp', near);
  if (near) bell(660, null, 0.45, 0.04);
}
function updateCampProximity() {
  const d = Math.hypot(player.pos.x - CAMP_X, player.pos.z - CAMP_Z);
  setCampNear(state === 'play' && collectedCount >= 5 && d < CAMP_BTN_RADIUS);
}

function setCraftNear(near) {
  if (near === craft.near) return;
  craft.near = near;
  elCraftPrompt.classList.toggle('show', near);
  appEl.classList.toggle('nearcraft', near);
  if (near) bell(587, null, 0.4, 0.035);
}
function updateCraftProximity() {
  const d = Math.hypot(player.pos.x - CABIN_DOOR.x, player.pos.z - CABIN_DOOR.z);
  setCraftNear(state === 'play' && d < CRAFT_RADIUS);
}

const craftUi = initCraft({
  onChange: () => { applyLanternStyle(); bell(880, null, 0.3, 0.04); }
});

function openCraft() {
  if (state !== 'play') return;
  state = 'craft';
  craft.open = true;
  player.moving = false;
  player.speed = 0;
  audioInit();
  bell(784, null, 0.75, 0.05);
  setCraftNear(false);
  setCampNear(false);
  hideBubble();
  craftUi.sync();
  elCraftOverlay.hidden = false;
  trapOpen(elCraftOverlay, document.getElementById('craftDone'));
}
function closeCraft(done) {
  if (!craft.open) return;
  craft.open = false;
  elCraftOverlay.hidden = true;
  trapClose();
  if (state === 'craft') state = 'play';
  if (done) showToast(collectedCount >= 5 ? '등불 완성 · 모닥불에서 띄워 보세요' : '등불 완성 · 불빛 5개를 모아 모닥불에서 띄워요', 2800);
}
elCampPrompt.addEventListener('click', () => { if (state === 'play' && camp.near) openWish(); });

/* ---------------- 장작 넣기 버튼 (모닥불 근처에서 ? 불빛 수와 상관없이) ---------------- */
const elWoodPrompt = document.getElementById('woodPrompt');
function setWoodNear(near) {
  if (near === wood.near) return;
  wood.near = near;
  elWoodPrompt.classList.toggle('show', near);
  appEl.classList.toggle('nearwood', near);
  if (near) bell(585, null, 0.35, 0.035);
}
function updateWoodProximity() {
  const d = Math.hypot(player.pos.x - CAMP_X, player.pos.z - CAMP_Z);
  setWoodNear(state === 'play' && !cine.active && d < WOOD_BTN_RADIUS);
}
elWoodPrompt.addEventListener('click', () => { if (state === 'play' && wood.near) throwWood(); });
elCraftPrompt.addEventListener('click', () => { openCraft(); });
document.getElementById('craftDone').addEventListener('click', () => closeCraft(true));
document.getElementById('craftClose').addEventListener('click', () => closeCraft(false));
elCraftOverlay.addEventListener('click', (e) => { if (e.target === elCraftOverlay) closeCraft(false); });

/* ---------------- 모닥불 마시멜로 굽기 ---------------- */
const ROAST_RADIUS = 4.2;
const roast = { active: false, t: 0, dur: 2.4, near: false, count: 0, last: '' };
const elRoastPrompt = document.getElementById('roastPrompt');
const RAW_COL = new THREE.Color(0xfff7e6);
const TOAST_COL = new THREE.Color(0xd28a3e);
const ROAST_GLOW = new THREE.Color(0x8a3f0c);
const mallowMat = new THREE.MeshStandardMaterial({ color: 0xfff7e6, roughness: 0.82, emissive: 0x000000, flatShading: false });
const stickMat = new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.9 });
const roastHolds = [];
{
  /* 꼬치 두 자루 (왼손·오른손) : 손끝에 매달아 팔을 앞으로 뻗으면 불 쪽을 향한다 */
  [sheep.armL, sheep.armR].forEach((arm) => {
    const h = new THREE.Group();
    h.position.set(0, -0.33, 0);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.62, 5), stickMat);
    stick.position.y = -0.28; h.add(stick);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.005, 0.08, 5), stickMat);
    tip.position.y = -0.63; h.add(tip);
    [-0.34, -0.49].forEach((y) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.105, 12), mallowMat);
      m.rotation.x = Math.PI / 2;
      m.position.y = y; h.add(m);
    });
    h.visible = false;
    arm.add(h);
    roastHolds.push(h);
  });
}
function setRoastHold(v) {
  for (const h of roastHolds) h.visible = !!v;
  if (!v) {
    mallowMat.color.copy(RAW_COL); mallowMat.emissive.setHex(0x000000);
    sheep.armL.rotation.z = 0.18; sheep.armR.rotation.z = -0.18;
    sheep.head.rotation.x = 0;
  }
}
function updateRoastProximity() {
  const d = Math.hypot(player.pos.x - CAMP_X, player.pos.z - CAMP_Z);
  const near = state === 'play' && !cine.active && (sitAtCamp() || d < ROAST_RADIUS) && !(sit.on && !sitAtCamp());
  if (near !== roast.near) {
    roast.near = near;
    elRoastPrompt.classList.toggle('show', near);
    if (near) bell(640, null, 0.3, 0.03);
  }
}
function startRoast() {
  if (state !== 'play' || cine.active || roast.active) return false;
  if (sit.on && !sitAtCamp()) return false;
  if (!(sit.on || roast.near)) return false;
  if (!sit.on) player.facing = Math.atan2(CAMP_X - player.pos.x, CAMP_Z - player.pos.z);
  roast.active = true; roast.t = 0;
  setRoastHold(true);
  audioInit(); bell(540, null, 0.22, 0.035);
  return true;
}
function cancelRoast() {
  if (!roast.active) return;
  roast.active = false;
  setRoastHold(false);
}
function updateRoast(dt) {
  if (!roast.active) return;
  if (state !== 'play' || cine.active || (!sit.on && player.moving)) { cancelRoast(); return; }
  if (!sit.on) player.facing = Math.atan2(CAMP_X - player.pos.x, CAMP_Z - player.pos.z);
  roast.t += dt;
  const k = clamp(roast.t / roast.dur, 0, 1);
  const tk = smooth(clamp((k - 0.18) / 0.72, 0, 1));
  mallowMat.color.copy(RAW_COL).lerp(TOAST_COL, tk);
  mallowMat.emissive.copy(ROAST_GLOW).multiplyScalar(tk * 0.45);
  /* 자글자글 연기 · 불티 */
  if (Math.random() < dt * (14 + tk * 16)) {
    const fx = Math.sin(player.facing), fz = Math.cos(player.facing);
    puffs.spawn(
      player.pos.x + fx * 0.78 + rndRange(-0.12, 0.12), player.pos.y + 1.05 + rndRange(-0.05, 0.12), player.pos.z + fz * 0.78 + rndRange(-0.12, 0.12),
      rndRange(-0.15, 0.15), rndRange(0.35, 0.8), rndRange(-0.15, 0.15),
      rndRange(0.6, 1.0), rndRange(0.08, 0.16), 0xfff3e0, 0.2, 0.5
    );
  }
  if (tk > 0.35 && Math.random() < dt * 10) {
    const fx = Math.sin(player.facing), fz = Math.cos(player.facing);
    sparks.spawn(
      player.pos.x + fx * 0.8 + rndRange(-0.1, 0.1), player.pos.y + 1.0 + rndRange(-0.06, 0.06), player.pos.z + fz * 0.8 + rndRange(-0.1, 0.1),
      rndRange(-0.25, 0.25), rndRange(0.25, 0.7), rndRange(-0.25, 0.25),
      rndRange(0.35, 0.6), rndRange(0.05, 0.1), 0xffb347, 0.1, 0.8
    );
  }
  if (k >= 1) {
    roast.active = false;
    setRoastHold(false);
    roast.count++;
    roast.last = '노릇하게 구웠어요! 겉바속쫀 마시멜로 🍡';
    showToast('노릇하게 구웠어요! 겉바속쫀 마시멜로 🍡', 2400);
    bell(880, null, 0.32, 0.05);
  }
}
elRoastPrompt.addEventListener('click', () => { startRoast(); });

/* ---------------- 2027 행운 쪽지 우체통 (소원 게시판 근처) ---------------- */
const MAIL_X = BOARD_X + 5.4, MAIL_Z = BOARD_Z + 5.4, MAIL_RADIUS = 3.4;
const mail = { near: false, open: false, idx: -1 };
const elMailPrompt = document.getElementById('mailPrompt');
const elLuckOverlay = document.getElementById('luckOverlay');
const elLuckText = document.getElementById('luckText');
const elLuckWhen = document.getElementById('luckWhen');
const luckBox = (() => {
  const g = new THREE.Group();
  const gy = groundHeight(MAIL_X, MAIL_Z);
  g.position.set(MAIL_X, gy, MAIL_Z);
  g.rotation.y = Math.PI / 2 - 0.28;
  const woodD = new THREE.MeshStandardMaterial({ color: 0x5c3b25, roughness: 0.93, flatShading: true });
  const bodyM = new THREE.MeshStandardMaterial({ color: 0x2f8f7a, roughness: 0.72, flatShading: true });
  const trimM = new THREE.MeshStandardMaterial({ color: 0xfff3d6, roughness: 0.85, flatShading: true });
  const goldM = new THREE.MeshStandardMaterial({ color: 0xf0c75e, roughness: 0.5, metalness: 0.25, flatShading: true });
  const snowM = new THREE.MeshStandardMaterial({ color: 0xf8fbff, roughness: 0.9, flatShading: true });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  /* 기둥 + 받침 */
  add(new THREE.CylinderGeometry(0.09, 0.12, 0.82, 7), woodD, 0, 0.41, 0);
  add(new THREE.CylinderGeometry(0.26, 0.3, 0.12, 8), woodD, 0, 0.06, 0);
  /* 동그란 몸통 (반원 지붕 우체통) */
  const body = add(new THREE.BoxGeometry(0.66, 0.4, 0.46), bodyM, 0, 1.02, 0);
  const roof = add(new THREE.CylinderGeometry(0.33, 0.33, 0.46, 14, 1, false, 0, Math.PI), bodyM, 0, 1.22, 0);
  roof.rotation.z = Math.PI / 2; roof.rotation.y = Math.PI / 2;
  const roofSnow = add(new THREE.CylinderGeometry(0.345, 0.345, 0.48, 14, 1, false, 0, Math.PI), snowM, 0, 1.27, 0);
  roofSnow.rotation.z = Math.PI / 2; roofSnow.rotation.y = Math.PI / 2; roofSnow.scale.set(1.04, 1, 1.06);
  const snowTop = add(new THREE.SphereGeometry(0.3, 10, 6), snowM, 0, 1.45, 0);
  snowTop.scale.set(1.25, 0.42, 0.86);
  /* 편지 넣는 틈 + 밀려 나온 봉투 */
  add(new THREE.BoxGeometry(0.42, 0.06, 0.02), trimM, 0, 1.06, 0.235);
  const env = add(new THREE.BoxGeometry(0.3, 0.2, 0.03), trimM, 0.02, 1.15, 0.25);
  env.rotation.z = 0.2;
  add(new THREE.BoxGeometry(0.06, 0.06, 0.035), new THREE.MeshStandardMaterial({ color: 0xd9563f, roughness: 0.6 }), 0.02, 1.15, 0.27);
  /* 깃발 */
  add(new THREE.BoxGeometry(0.03, 0.3, 0.03), goldM, 0.35, 1.15, 0.02);
  const flag = add(new THREE.BoxGeometry(0.16, 0.1, 0.02), goldM, 0.43, 1.26, 0.02);
  /* 간판 : 2027 행운 쪽지 */
  const sc = document.createElement('canvas'); sc.width = 320; sc.height = 92;
  const q = sc.getContext('2d');
  q.fillStyle = '#FFF3D6'; q.fillRect(0, 0, 320, 92);
  q.strokeStyle = '#3A2A1B'; q.lineWidth = 8; q.strokeRect(5, 5, 310, 82);
  q.fillStyle = '#3A2A1B'; q.textAlign = 'center'; q.textBaseline = 'middle';
  q.font = '900 40px "Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
  q.fillText('2027 행운 쪽지', 160, 50);
  const st = new THREE.CanvasTexture(sc); if (THREE.SRGBColorSpace) st.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.235), new THREE.MeshStandardMaterial({ map: st, roughness: 0.85, emissive: 0x2a2012, emissiveIntensity: 0.45 }));
  sign.position.set(0, 0.74, 0.12); g.add(sign);
  const signBack = add(new THREE.BoxGeometry(0.86, 0.27, 0.04), woodD, 0, 0.74, 0.095);
  const glow = glowSprite(0xffd27a, 1.7);
  glow.position.set(0, 1.3, 0.1); glow.material.opacity = 0.34; g.add(glow);
  scene.add(g);
  return { group: g, glow };
})();

const LUCKY_NOTES = [
  '2027년, 미뤄 둔 그 한 가지는 꼭 해내요',
  '문이 닫히면 옆문이 열리는 한 해',
  '작은 기회가 용돈처럼 세 번은 찾아와요',
  '잘 자고 잘 먹으면 올해 목표는 반은 이룬 거예요',
  '이름만 적어 둔 일이 하나둘 모습을 드러내요',
  '오늘의 나를 너무 몰아세우지 않아도 돼요',
  '당신이 기다린 소식이 누군가에겐 좋은 소식이에요',
  '느린 달도 지나면 꼭 목적지에 닿아요',
  '올해는 웃는 날이 더 많은 한 해예요',
  '당신이 만든 것을 누군가 오래 기억해요',
  '작게 시작한 일이 길게 남아요',
  '좋은 사람과 밥 먹는 날이 늘어나요',
  '겨울 끝에는 생각지 못한 선물이 와 있어요',
  '지난해의 수고가 올해의 여유로 돌아와요',
  '한 걸음 쉬어 가도 길은 그대로 이어져요',
  '당신의 이름이 불리는 자리가 하나 늘어요',
  '고민하던 일, 의외로 간단히 풀려요',
  '마음 맞는 사람과 오래 이야기할 한 해',
  '아껴 둔 용기가 드디어 쓰일 때가 와요',
  '당신이 걷는 길에 꼭 필요한 사람이 서 있어요',
  '절반만 해도 충분해요. 나머지는 천천히 해요',
  '뜻대로 안 되는 날에도 당신 편인 사람이 있어요',
  '돈도 건강도 조금씩이 잘 듣는 해',
  '욕심내지 않은 일이 칭찬받아요',
  '오랜만에 연락한 사람이 반갑게 맞아 줘요',
  '굽힐 때는 쉬고, 나아갈 때는 기세 있게',
  '양처럼 폭신하게, 가끔은 뭉쳐서',
  '올해 뽑은 쪽지가 당신의 작은 부적이 돼요',
  '2027년의 문 앞에서, 한숨보다 기대가 먼저 나요',
  '당신이 지나간 자리에 따뜻한 이야기가 남아요'
];
function luckToday() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function loadLuck() {
  try {
    const raw = localStorage.getItem('wl_luck_2027');
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (o && o.d === luckToday() && Number.isInteger(o.i) && o.i >= 0 && o.i < LUCKY_NOTES.length) return o;
  } catch (e) { /* silent */ }
  return null;
}
function saveLuck(i) {
  try { localStorage.setItem('wl_luck_2027', JSON.stringify({ d: luckToday(), i })); } catch (e) { /* silent */ }
}
function pickLuck(exclude) {
  let i = Math.floor(Math.random() * LUCKY_NOTES.length);
  if (LUCKY_NOTES.length > 1 && i === exclude) i = (i + 1 + Math.floor(Math.random() * (LUCKY_NOTES.length - 1))) % LUCKY_NOTES.length;
  return i;
}
function showLuck(i, fresh) {
  mail.idx = i;
  elLuckText.textContent = LUCKY_NOTES[i];
  elLuckText.classList.remove('pop'); void elLuckText.offsetWidth; elLuckText.classList.add('pop');
  elLuckWhen.textContent = fresh ? '방금 뽑은 쪽지' : '오늘 뽑아 둔 쪽지 · 다시 뽑아도 돼요';
}
function openLuck() {
  if (state !== 'play') return;
  state = 'luck';
  mail.open = true;
  player.moving = false; player.speed = 0;
  audioInit(); bell(784, null, 0.6, 0.05);
  setMailNear(false);
  const saved = loadLuck();
  if (saved) showLuck(saved.i, false);
  else { const i = pickLuck(-1); saveLuck(i); showLuck(i, true); }
  elLuckOverlay.hidden = false;
  trapOpen(elLuckOverlay, document.getElementById('luckAgain'));
}
function drawLuckAgain() {
  if (!mail.open) return;
  const i = pickLuck(mail.idx);
  saveLuck(i); showLuck(i, true);
  bell(880, null, 0.3, 0.04);
}
function closeLuck() {
  if (!mail.open) return;
  mail.open = false;
  elLuckOverlay.hidden = true;
  trapClose();
  if (state === 'luck') state = 'play';
}
function setMailNear(near) {
  if (near === mail.near) return;
  mail.near = near;
  elMailPrompt.classList.toggle('show', near);
  if (near) bell(700, null, 0.4, 0.035);
}
function updateMailProximity(t) {
  const d = Math.hypot(player.pos.x - MAIL_X, player.pos.z - MAIL_Z);
  setMailNear(state === 'play' && !cine.active && d < MAIL_RADIUS);
  const fl = 0.3 + 0.12 * Math.sin((t || 0) * 3.1);
  luckBox.glow.material.opacity = fl;
}
elMailPrompt.addEventListener('click', () => { openLuck(); });

document.getElementById('luckAgain').addEventListener('click', drawLuckAgain);
document.getElementById('luckClose').addEventListener('click', closeLuck);
elLuckOverlay.addEventListener('click', (e) => { if (e.target === elLuckOverlay) closeLuck(); });

/* ---------------- 즐길 거리 스팟 : 행운의 종 · 눈덩이 과녁 · 별 보는 망원경 ---------------- */
const spots = [];
let spotNear = null;
const snowRoll = { on: false, size: 0.25, stage: 0, site: 0, moved: 0, ready: false, deco: false };
const decoView = { on: false, x: 0, z: 0 };
const elSpotPrompt = document.getElementById('spotPrompt');
{
  const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.88, flatShading: true }, o));
  const wood = M(0x8a5a36), woodD = M(0x5c3b25), snow = M(0xf8fbff, { roughness: 0.95 }), gold = M(0xf0c75e, { metalness: 0.4, roughness: 0.4, emissive: 0x5a3c08, emissiveIntensity: 0.4 });
  const mk = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; return m; };
  const place = (g, x, z, yaw = 0) => { g.position.set(x, groundHeight(x, z), z); g.rotation.y = yaw; scene.add(g); return g; };
  const SF = '"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
  function plate(text, w, h, bg) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const q = c.getContext('2d');
    q.fillStyle = bg || '#FFF3D6'; q.fillRect(0, 0, w, h);
    q.strokeStyle = '#3A2A1B'; q.lineWidth = 10; q.strokeRect(6, 6, w - 12, h - 12);
    q.fillStyle = '#3A2A1B'; q.textAlign = 'center'; q.textBaseline = 'middle';
    q.font = '900 ' + Math.round(h * 0.46) + 'px ' + SF; q.fillText(text, w / 2, h / 2 + 3, w - 30);
    const t = new THREE.CanvasTexture(c); if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5 * h / w), new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, emissive: 0x2a2012, emissiveIntensity: 0.4 }));
  }

  /* ♨ 노천 온천 : 정상 동쪽 언덕의 큰 노천탕 */
  {
    const cx = POND_X, cz = POND_Z, gy = POND_GY;
    const g = new THREE.Group(); g.position.set(cx, gy, cz);
    const rockM = M(0x9a9792), rockD = M(0x757270), rockL = M(0xb3afa8), bambooM = M(0xc2aa62), bambooD = M(0x9a8445), plankM = M(0xa8743f);
    /* 물 : 가운데는 깊은 청록, 가장자리는 옅은 옥색으로 번지는 그라데이션 */
    const wc = document.createElement('canvas'); wc.width = wc.height = 256;
    {
      const q = wc.getContext('2d');
      const gr = q.createRadialGradient(128, 128, 8, 128, 128, 128);
      gr.addColorStop(0, '#2fb7b3'); gr.addColorStop(0.55, '#52cdc6'); gr.addColorStop(0.9, '#a6efe3'); gr.addColorStop(1, '#d9fff5');
      q.fillStyle = gr; q.fillRect(0, 0, 256, 256);
    }
    const wtex = new THREE.CanvasTexture(wc); if (THREE.SRGBColorSpace) wtex.colorSpace = THREE.SRGBColorSpace;
    const waterM = new THREE.MeshStandardMaterial({ map: wtex, roughness: 0.18, metalness: 0.15, emissive: 0x2a9a9c, emissiveIntensity: 0.42, transparent: true, opacity: 0.94 });
    const water = new THREE.Mesh(new THREE.CircleGeometry(1, 40), waterM);
    water.rotation.x = -Math.PI / 2; water.position.y = 0.3; water.scale.set(POND_RX * 0.9, POND_RZ * 0.9, 1);
    g.add(water);
    const bed = new THREE.Mesh(new THREE.CircleGeometry(1, 28), M(0xe9f3f2)); bed.rotation.x = -Math.PI / 2; bed.position.y = 0.1; bed.scale.set(POND_RX * 0.94, POND_RZ * 0.94, 1); g.add(bed);
    /* 물결 고리 (천천히 퍼져 나감) */
    const ripples = [0, 1, 2].map((i) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.32; g.add(m); return m;
    });
    /* 가장자리 바위 : 큰 돌 + 작은 돌 두 겹, 눈 모자 */
    const N = 34;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const outer = i % 2 === 0;
      const rr = outer ? 1.02 + ((i * 37) % 5) * 0.03 : 0.93;
      const s = outer ? 0.78 + ((i * 53) % 9) * 0.07 : 0.5 + ((i * 29) % 5) * 0.05;
      const px = Math.cos(a) * POND_RX * rr, pz = Math.sin(a) * POND_RZ * rr;
      const rk = mk(new THREE.DodecahedronGeometry(s * 0.72, 1), outer ? (i % 4 ? rockM : rockD) : rockL, px, 0.2 + s * 0.12, pz);
      rk.scale.set(1.1, outer ? 0.78 : 0.6, 1); rk.rotation.set(i * 0.7, i * 1.9, 0); g.add(rk);
      if (outer) {
        const cap = mk(new THREE.SphereGeometry(s * 0.58, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.42), snow, px, 0.2 + s * 0.12 + s * 0.4, pz);
        cap.scale.set(1.1, 0.5, 1); g.add(cap);
      }
    }
    /* 입구 쪽(서쪽) 나무 데크 + 계단 */
    for (let i = 0; i < 6; i++) {
      const p = mk(new THREE.BoxGeometry(2.6, 0.12, 0.56), plankM, -POND_RX - 2.2, 0.22, -1.7 + i * 0.68); g.add(p);
    }
    g.add(mk(new THREE.BoxGeometry(2.7, 0.08, 0.1), woodD, -POND_RX - 2.2, 0.1, -1.7), mk(new THREE.BoxGeometry(2.7, 0.08, 0.1), woodD, -POND_RX - 2.2, 0.1, 2.0));
    /* 뒤쪽(북쪽) 대나무 울타리 : 키 다른 대나무 + 가로대 + 눈 */
    for (let i = -6; i <= 6; i++) {
      const h = 2.3 + (Math.abs(i) % 3) * 0.18;
      g.add(mk(new THREE.CylinderGeometry(0.075, 0.085, h, 7), (i % 2 ? bambooM : bambooD), i * 0.98, h / 2, -POND_RZ - 2.0));
      g.add(mk(new THREE.BoxGeometry(0.17, 0.07, 0.17), snow, i * 0.98, h + 0.02, -POND_RZ - 2.0));
    }
    [0.8, 1.7].forEach((y) => g.add(mk(new THREE.BoxGeometry(12.2, 0.09, 0.1), woodD, 0, y, -POND_RZ - 1.93)));
    /* 대나무 물받이 : 가운데로 졸졸 */
    {
      const sp = new THREE.Group(); sp.position.set(0, 0, -POND_RZ - 1.2);
      sp.add(mk(new THREE.CylinderGeometry(0.09, 0.09, 1.7, 7), bambooM, 0, 1.2, 0.2).rotateX(Math.PI / 2 - 0.25));
      sp.add(mk(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 5), woodD, 0, 0.5, -0.4));
      g.add(sp);
    }
    /* 석등 두 개 + 종이 등롱 */
    const lampM = new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffa43a, emissiveIntensity: 1.2 });
    [-1, 1].forEach((s) => {
      const L = new THREE.Group(); L.position.set(-POND_RX - 3.8, 0, s * 3.2);
      L.add(mk(new THREE.CylinderGeometry(0.14, 0.2, 0.34, 6), rockD, 0, 0.17, 0));
      L.add(mk(new THREE.CylinderGeometry(0.1, 0.13, 0.8, 6), rockM, 0, 0.74, 0));
      L.add(mk(new THREE.BoxGeometry(0.46, 0.36, 0.46), lampM, 0, 1.3, 0));
      L.add(mk(new THREE.ConeGeometry(0.46, 0.3, 4), rockD, 0, 1.62, 0).rotateY(Math.PI / 4));
      L.add(mk(new THREE.SphereGeometry(0.07, 6, 5), rockL, 0, 1.82, 0));
      g.add(L);
    });
    [-1, 1].forEach((s) => {
      const r = mk(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe45a43, emissive: 0xc2321f, emissiveIntensity: 0.9 }), POND_RX * 0.55 * s, 2.35, -POND_RZ - 1.8);
      r.scale.y = 1.25; g.add(r);
      g.add(mk(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 4), woodD, POND_RX * 0.55 * s, 2.7, -POND_RZ - 1.8));
    });
    /* 탈의 오두막 (동쪽 옆) : 눈 쌓인 지붕, 수건 걸이 */
    {
      const h = new THREE.Group(); h.position.set(POND_RX + 3.4, 0, 0.6); h.rotation.y = -Math.PI / 2 - 0.25;
      h.add(mk(new THREE.BoxGeometry(2.6, 1.9, 2.0), M(0x9a6a3e), 0, 0.95, 0));
      h.add(mk(new THREE.BoxGeometry(3.1, 0.14, 2.5), M(0x5c3b25), 0, 2.0, 0));
      const roof = mk(new THREE.BoxGeometry(3.0, 0.28, 2.3), snow, 0, 2.18, 0); h.add(roof);
      h.add(mk(new THREE.BoxGeometry(0.8, 1.35, 0.06), M(0x3a2a1b), 0, 0.7, 1.02));
      const pl = plate('♨ 탈의실', 300, 90, '#FFE9D6'); pl.scale.setScalar(0.95); pl.position.set(0, 1.6, 1.04); h.add(pl);
      g.add(h);
    }
    /* 세숫대야·수건 더미·바가지 */
    g.add(mk(new THREE.CylinderGeometry(0.3, 0.23, 0.26, 10), wood, -POND_RX - 1.5, 0.13, 3.0));
    for (let i = 0; i < 3; i++) g.add(mk(new THREE.BoxGeometry(0.56, 0.1, 0.36), M(i % 2 ? 0xffffff : 0xbfe3f5), POND_RX + 1.2, 0.07 + i * 0.1, 2.4));
    /* 둥둥 떠다니는 오리 + 귤 쟁반 */
    const duck = new THREE.Group();
    {
      const body = mk(new THREE.SphereGeometry(0.2, 10, 8), M(0xffe04a, { flatShading: false }), 0, 0.2, 0); body.scale.set(1.25, 0.85, 1); duck.add(body);
      duck.add(mk(new THREE.SphereGeometry(0.13, 10, 8), M(0xffe04a, { flatShading: false }), 0.17, 0.4, 0));
      const beak = mk(new THREE.ConeGeometry(0.045, 0.1, 6), M(0xf08a2e), 0.32, 0.38, 0); beak.rotation.z = -Math.PI / 2; duck.add(beak);
      [-1, 1].forEach((s) => duck.add(mk(new THREE.SphereGeometry(0.02, 5, 4), M(0x111111), 0.27, 0.44, s * 0.06)));
    }
    g.add(duck);
    const tray = new THREE.Group();
    tray.add(mk(new THREE.CylinderGeometry(0.38, 0.34, 0.07, 12), wood, 0, 0.05, 0));
    [[-0.1, 0.05], [0.12, -0.08], [0.0, -0.14]].forEach(([x, z]) => tray.add(mk(new THREE.SphereGeometry(0.1, 8, 6), M(0xf29a2e, { flatShading: false }), x, 0.14, z)));
    g.add(tray);
    scene.add(g);
    /* 징검돌 : 길에서 온천까지 */
    const px0 = pathX(cz) + 4.5, steps = Math.floor((cx - POND_RX - 5.2 - px0) / 2.1);
    for (let i = 0; i <= steps; i++) {
      const x = px0 + i * 2.1, z = cz + Math.sin(i * 0.9) * 0.5;
      scene.add(mk(new THREE.CylinderGeometry(0.6, 0.66, 0.16, 9), M(0xb8b4ae), x, groundHeight(x, z) + 0.05, z));
    }
    /* 길목 안내 팻말 */
    {
      const sg = new THREE.Group();
      [-1, 1].forEach((s) => sg.add(mk(new THREE.CylinderGeometry(0.09, 0.12, 3.1, 7), woodD, s * 1.7, 1.55, 0)));
      const pl = plate('♨ 온천 →', 520, 150, '#FFE9D6'); pl.scale.setScalar(2.2); pl.position.set(0, 2.4, 0.08); sg.add(pl);
      const sub = plate('정상 오른쪽 언덕 · 수건 쓰고 뜨끈하게', 560, 90, '#FFF3D6'); sub.scale.setScalar(2.0); sub.position.set(0, 1.45, 0.08); sg.add(sub);
      place(sg, pathX(-44) + 5.2, -44, 0.1);
    }
    SEATS.push({ x: cx, z: cz, yaw: Math.PI, y: gy + 0.3 - 0.5, kind: 'onsen', r: POND_RX + 0.4, icon: '♨', label: '온천 들어가기', exit: { x: cx - POND_RX - 1.2, z: cz + 0.3 } });
    let steamT = 0;
    spots.push({
      x: 1e5, z: 1e5, r: 0,
      update(dt, t) {
        waterM.emissiveIntensity = 0.4 + Math.sin(t * 1.6) * 0.08;
        ripples.forEach((m, i) => { const k = ((t * 0.18 + i / 3) % 1); m.scale.set(POND_RX * (0.15 + k * 0.78), POND_RZ * (0.15 + k * 0.78), 1); m.material.opacity = 0.38 * (1 - k); });
        duck.position.set(Math.cos(t * 0.22) * POND_RX * 0.5, 0.3 + Math.sin(t * 1.7) * 0.025, Math.sin(t * 0.22) * POND_RZ * 0.5); duck.rotation.y = -t * 0.22 + 0.3;
        tray.position.set(Math.cos(t * 0.15 + 2.6) * POND_RX * 0.55, 0.3 + Math.sin(t * 1.3 + 1) * 0.02, Math.sin(t * 0.15 + 2.6) * POND_RZ * 0.55); tray.rotation.y = t * 0.1;
        const near = Math.hypot(player.pos.x - cx, player.pos.z - cz) < 24;
        if (!near) return;
        steamT -= dt;
        const rate = sit.on && SEATS[sit.idx].kind === 'onsen' ? 0.05 : 0.1;
        while (steamT < 0) {
          steamT += rate;
          const a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * 0.85;
          puffs.spawn(cx + Math.cos(a) * POND_RX * rr, gy + 0.4, cz + Math.sin(a) * POND_RZ * rr, rndRange(-0.08, 0.08), rndRange(0.5, 0.9), rndRange(-0.08, 0.08), rndRange(2.0, 3.0), rndRange(0.6, 1.0), 0xffffff, 0.05, 0.3);
        }
      }
    });
  }

  /* ⛄ 눈사람 전시장 : 눈을 굴려 눈사람을 만들면 사람들이 만든 눈사람 사이에 전시돼요 */
  {
    const HATS = [0x3b3b4f, 0xd9563f, 0x2f7d5b, 0x4a6fa5, 0xf0c75e, 0x9b6bd1];
    const SCARVES = [0xd9563f, 0x2f5b4f, 0x4a6fa5, 0xf0c75e, 0xe58fb3, 0xf4f4f4];
    const BTNS = [0x2a2a2a, 0xd9563f, 0xf0c75e];
    const SIZES = [0.9, 1.0, 1.12];
    const RAD = [0.78, 0.56, 0.38];
    const matCache = {};
    const cm = (c) => matCache[c] || (matCache[c] = M(c, { flatShading: false }));
    const ballMat = M(0xffffff, { flatShading: false, roughness: 1 });
    const eyeM = M(0x222222, { flatShading: false }), carrotM = M(0xf08a2e);
    const GEO = { b: RAD.map((r) => new THREE.SphereGeometry(r, 14, 10)), eye: new THREE.SphereGeometry(0.045, 6, 5), nose: new THREE.ConeGeometry(0.06, 0.34, 7), arm: new THREE.CylinderGeometry(0.025, 0.02, 0.8, 5), btn: new THREE.SphereGeometry(0.05, 8, 6), petal: new THREE.SphereGeometry(0.05, 7, 6), brim: null, top: null, scarf: null };
    /* 눈사람 하나 만들기 : 공은 balls[], 장식은 detail 그룹(완성 때 보임) */
    function makeSnowman(st) {
      const g = new THREE.Group(); const balls = [];
      const ys = [RAD[0] * 0.92];
      ys.push(ys[0] + RAD[0] * 0.8 + RAD[1] * 0.82);
      ys.push(ys[1] + RAD[1] * 0.8 + RAD[2] * 0.82);
      RAD.forEach((r, i) => { const m = new THREE.Mesh(GEO.b[i], ballMat); m.position.y = ys[i]; m.castShadow = true; g.add(m); balls.push(m); });
      const d = new THREE.Group();
      const hy = ys[2], hr = RAD[2], my = ys[1], mr = RAD[1];
      [-1, 1].forEach((s) => d.add(mk(GEO.eye, eyeM, s * 0.13, hy + 0.08, hr * 0.92)));
      const nose = mk(GEO.nose, carrotM, 0, hy - 0.02, hr + 0.1); nose.rotation.x = Math.PI / 2; d.add(nose);
      const hatM = cm(HATS[st.hat]), scM = cm(SCARVES[st.scarf]);
      d.add(mk(new THREE.CylinderGeometry(hr * 0.8, hr * 0.8, 0.05, 12), hatM, 0, hy + hr * 0.9, 0));
      d.add(mk(new THREE.CylinderGeometry(hr * 0.52, hr * 0.52, 0.34, 12), hatM, 0, hy + hr * 0.9 + 0.19, 0));
      const sc = mk(new THREE.TorusGeometry(hr * 0.86, 0.08, 6, 14), scM, 0, hy - hr * 0.78, 0); sc.rotation.x = Math.PI / 2; d.add(sc);
      d.add(mk(new THREE.BoxGeometry(0.12, 0.36, 0.05), scM, hr * 0.5, hy - hr * 1.15, hr * 0.7));
      [-1, 1].forEach((s) => { const arm = mk(GEO.arm, woodD, s * (mr + 0.3), my + 0.1, 0); arm.rotation.z = s * 1.05; d.add(arm); });
      const btnM = cm(BTNS[st.btn || 0]);
      [0.17, 0, -0.17].forEach((dy) => d.add(mk(GEO.btn, btnM, 0, my + dy, Math.sqrt(mr * mr - dy * dy) * 0.98)));
      const acc = st.acc || 0, ty = hy + hr * 0.9;
      if (acc === 1) {
        const gm = cm(0x2b2b33);
        [-1, 1].forEach((s) => { const r = mk(new THREE.TorusGeometry(0.095, 0.017, 6, 14), gm, s * 0.13, hy + 0.1, hr * 0.9); d.add(r); });
        d.add(mk(new THREE.BoxGeometry(0.1, 0.02, 0.02), gm, 0, hy + 0.1, hr * 0.92));
      } else if (acc === 2) {
        const em = cm(0xe58fb3);
        [-1, 1].forEach((s) => d.add(mk(new THREE.SphereGeometry(0.13, 10, 8), em, s * (hr * 0.98), hy + 0.02, 0)));
        const band = mk(new THREE.TorusGeometry(hr * 0.98, 0.024, 6, 18, Math.PI), cm(0xf4f4f4), 0, hy + 0.02, 0); band.rotation.z = 0; d.add(band);
      } else if (acc === 3) {
        const fx = hr * 0.5, fz = hr * 0.42;
        for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; d.add(mk(GEO.petal, cm(0xff9ec2), fx + Math.cos(a) * 0.075, ty + 0.08 + Math.sin(a) * 0.075, fz)); }
        d.add(mk(GEO.petal, cm(0xffd54a), fx, ty + 0.08, fz + 0.02));
      } else if (acc === 4) {
        const star = mk(new THREE.OctahedronGeometry(0.13), new THREE.MeshStandardMaterial({ color: 0xffe08a, emissive: 0xffc94a, emissiveIntensity: 1.2 }), 0, ty + 0.34 + 0.2, 0); d.add(star);
      } else if (acc === 5) {
        [-1, 1].forEach((s) => { const c = mk(GEO.eye, cm(0xff8fb0), s * 0.2, hy - 0.06, hr * 0.84); c.scale.set(2.2, 1.5, 0.5); d.add(c); });
      }
      d.visible = false; g.add(d);
      g.scale.setScalar(SIZES[st.size]);
      return { g, balls, d };
    }
    const randStyle = () => ({ hat: Math.floor(Math.random() * 6), scarf: Math.floor(Math.random() * 6), size: Math.floor(Math.random() * 3), acc: Math.floor(Math.random() * 6), btn: Math.floor(Math.random() * 3) });

    /* 전시장 바닥 + 슬롯 : 길 왼쪽 빈터 */
    const COLS = 6, ROWS = 3, GX = SB_X - 3.4, GZ = SB_Z;
    const slotPos = (i) => ({ x: GX - Math.floor(i / COLS) * 2.7 - 1.2, z: GZ + ((i % COLS) - (COLS - 1) / 2) * 2.5 });
    const GW = ROWS * 2.7 + 1.6, GD = COLS * 2.5 + 1.2;
    const GX0 = GX - (ROWS - 1) * 1.35 - 1.2, GZ0 = GZ;
    /* 경사진 땅에서도 상판이 파묻히거나 뜨지 않게, 발자국 전체에서 가장 높은 지형에 덱 상판을 맞춘다 */
    let deckY = -Infinity;
    for (const ox of [-GW / 2, 0, GW / 2]) for (const oz of [-GD / 2, 0, GD / 2]) deckY = Math.max(deckY, groundHeight(GX0 + ox, GZ0 + oz));
    deckY += 0.12;
    {
      const g = new THREE.Group();
      /* 두툼한 눈 덱 : 아래쪽은 눈 속에 묻혀 경계가 들뜨지 않는다 */
      const floor = mk(new THREE.BoxGeometry(GW, 1.2, GD), snow, GX0, deckY - 0.6, GZ0); g.add(floor);
      const wb = M(0x8a5a36);
      [[GW / 2, 0, 0.18, GD], [-GW / 2, 0, 0.18, GD], [0, GD / 2, GW, 0.18], [0, -GD / 2, GW, 0.18]].forEach(([ox, oz, sx, sz]) => g.add(mk(new THREE.BoxGeometry(sx, 0.22, sz), wb, GX0 + ox, deckY + 0.05, GZ0 + oz)));
      scene.add(g);
      /* 입구 간판 (길쪽) */
      const sg = new THREE.Group();
      [-1, 1].forEach((s) => sg.add(mk(new THREE.CylinderGeometry(0.09, 0.12, 3.2, 7), woodD, s * 1.8, 1.6, 0)));
      const pl = plate('⛄ 눈사람 전시장', 560, 130, '#E8F4FF'); pl.scale.setScalar(2.3); pl.position.set(0, 2.55, 0.08); sg.add(pl);
      const sub = plate('눈을 굴려 만들면 여기 전시돼요', 520, 80, '#FFF3D6'); sub.scale.setScalar(2.0); sub.position.set(0, 1.55, 0.08); sg.add(sub);
      place(sg, SB_X + 4.6, SB_Z + 2.6, 0.5);
    }
    const gallery = new THREE.Group(); scene.add(gallery);
    const flyers = [];
    const MINE_KEY = 'wl_snow_mine', IDS_KEY = 'wl_snow_ids';
    const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) { return []; } };
    const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 불가는 무시 */ } };
    let mine = readJSON(MINE_KEY).filter((s) => s && Number.isInteger(s.hat) && Number.isInteger(s.scarf) && Number.isInteger(s.size)).map((s) => ({ hat: s.hat, scarf: s.scarf, size: s.size, acc: s.acc | 0, btn: s.btn | 0 })).slice(-6);
    let remote = [], lastFetch = -1e9, galleryCount = 0;
    const SEEDS = [[0, 1, 1, 1, 1], [1, 3, 0, 3, 0], [2, 4, 2, 4, 2], [3, 0, 1, 5, 1]].map(([hat, scarf, size, acc, btn], i) => ({ id: 'seed' + i, hat, scarf, size, acc, btn }));
    function rebuildGallery() {
      gallery.clear();
      const myIds = new Set(readJSON(IDS_KEY));
      const list = [];
      mine.slice().reverse().forEach((s) => list.push(Object.assign({ mine: true }, s)));
      remote.forEach((r) => { if (!myIds.has(r.id)) list.push(r); });
      if (list.length < 6) SEEDS.forEach((s) => { if (list.length < COLS * ROWS) list.push(s); });
      list.slice(0, COLS * ROWS).forEach((st, i) => {
        const sm = makeSnowman(st); sm.d.visible = true;
        const p = slotPos(i);
        sm.g.position.set(p.x, deckY - 0.045, p.z);
        sm.g.rotation.y = Math.PI / 2 + (((i * 7) % 5) - 2) * 0.12;
        sm.g.scale.multiplyScalar(0.82);
        if (st.mine) { const star = mk(new THREE.OctahedronGeometry(0.16), new THREE.MeshStandardMaterial({ color: 0xffe08a, emissive: 0xffc94a, emissiveIntensity: 1.4 }), 0, 2.5, 0); sm.g.add(star); }
        gallery.add(sm.g);
      });
      galleryCount = list.length;
    }
    async function refresh(t) {
      lastFetch = t;
      const r = await loadSnowmen(COLS * ROWS);
      remote = r.items;
      rebuildGallery();
    }
    rebuildGallery();
    refresh(0);

    /* 눈 굴리기 : 한 자리에서 큰 몸통 → 중간 → 얼굴 순서로 쌓는다 */
    const padX = SB_X + 1.6, padZ = SB_Z + 6.4;
    const startX = padX, startZ = padZ + 3.4;   /* 눈 굴리기 시작 칩은 만드는 자리 근처에서 뜬다 */
    {
      const g = new THREE.Group();
      g.add(mk(new THREE.CylinderGeometry(1.25, 1.3, 0.12, 20), M(0xb8864f), 0, 0.06, 0));
      g.add(mk(new THREE.CylinderGeometry(1.1, 1.1, 0.14, 20), snow, 0, 0.08, 0));
      place(g, padX, padZ, 0);
    }
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.8, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.92, 28), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(padX, groundHeight(padX, padZ) + 0.2, padZ); scene.add(ring);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), ballMat); ball.castShadow = true; ball.visible = false; scene.add(ball);
    let cur = null;   /* 지금 쌓는 눈사람 */
    function stop(msg) { snowRoll.on = false; ball.visible = false; snowRoll.ready = false; if (msg) showToast(msg, 2200); }
    function place1() {
      const st = snowRoll.stage;
      if (st === 0) { cur = { style: randStyle() }; cur.sm = makeSnowman(cur.style); cur.sm.balls.forEach((b) => { b.visible = false; }); const y0 = groundHeight(padX, padZ) + 0.12; cur.sm.g.position.set(padX, y0, padZ); scene.add(cur.sm.g); }
      cur.sm.balls[st].visible = true;
      for (let i = 0; i < 12; i++) puffs.spawn(padX + rndRange(-0.4, 0.4), groundHeight(padX, padZ) + 0.6 + st * 0.6, padZ + rndRange(-0.4, 0.4), rndRange(-1, 1), rndRange(0.3, 1.4), rndRange(-1, 1), rndRange(0.5, 0.9), rndRange(0.12, 0.24), 0xffffff, -1.2, 0.9);
      bell(520 + st * 160, null, 0.35, 0.05);
      snowRoll.stage++;
      if (snowRoll.stage >= 3) { stop(); openDeco(); return; }
      stop(['큰 몸통 완성! 이번엔 중간 눈덩이를 굴려요', '가운데 몸통 완성! 마지막으로 얼굴 눈덩이를 굴려요'][st]);
    }
    /* 꾸미기 패널 : 모자·목도리·꾸밈·단추·크기를 고르고 '완성' */
    const TABS = [
      { k: 'hat', t: '🎩 모자', n: 6, sw: HATS }, { k: 'scarf', t: '🧣 목도리', n: 6, sw: SCARVES },
      { k: 'acc', t: '✨ 꾸밈', n: 6, lb: ['없음', '🕶 안경', '🎧 귀마개', '🌸 꽃', '⭐ 별', '💗 볼터치'] },
      { k: 'btn', t: '🔘 단추', n: 3, sw: BTNS }, { k: 'size', t: '📏 크기', n: 3, lb: ['작게', '보통', '크게'] }
    ];
    const deco = document.getElementById('decoPanel');
    let decoTab = 0;
    const hex = (c) => '#' + c.toString(16).padStart(6, '0');
    function rebuildCur() {
      if (!cur) return;
      const old = cur.sm.g, pos = old.position.clone(), ry = old.rotation.y;
      scene.remove(old);
      cur.sm = makeSnowman(cur.style); cur.sm.d.visible = true;
      cur.sm.g.position.copy(pos); cur.sm.g.rotation.y = ry; scene.add(cur.sm.g);
    }
    function renderDeco() {
      const tab = TABS[decoTab];
      deco.querySelector('.tabs').innerHTML = TABS.map((x, i) => '<button data-tab="' + i + '" class="' + (i === decoTab ? 'on' : '') + '">' + x.t + '</button>').join('');
      let h = '';
      for (let i = 0; i < tab.n; i++) {
        const on = cur.style[tab.k] === i ? ' on' : '';
        h += tab.sw ? '<button data-v="' + i + '" class="sw' + on + '" style="background:' + hex(tab.sw[i]) + '" aria-label="' + (i + 1) + '번 색"></button>'
                    : '<button data-v="' + i + '" class="tx' + on + '">' + tab.lb[i] + '</button>';
      }
      deco.querySelector('.opts').innerHTML = h;
    }
    function openDeco() {
      snowRoll.deco = true; decoView.on = true; decoView.x = padX; decoView.z = padZ;
      camYaw = Math.atan2(player.pos.x - padX, player.pos.z - padZ) + 0.55;   /* 처음 한 번만 옆에서 비추고, 그 뒤엔 마음대로 돌릴 수 있다 */
      cur.sm.d.visible = true; decoTab = 0; renderDeco();
      deco.classList.add('show'); document.getElementById('app').classList.add('deco');
      showToast('⛄ 눈사람을 꾸며 보세요! 다 되면 "완성"', 2600);
    }
    deco.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || !cur || !snowRoll.deco) return;
      if (b.dataset.tab != null) { decoTab = +b.dataset.tab; renderDeco(); bell(660, null, 0.15, 0.03); return; }
      if (b.dataset.v != null) { cur.style[TABS[decoTab].k] = +b.dataset.v; rebuildCur(); renderDeco(); bell(780 + (+b.dataset.v) * 60, null, 0.18, 0.03); return; }
      if (b.dataset.act === 'rand') { cur.style = randStyle(); rebuildCur(); renderDeco(); bell(880, null, 0.2, 0.04); return; }
      if (b.dataset.act === 'done') finishSnowman();
    });
    function finishSnowman() {
      if (!snowRoll.deco || !cur) return;
      snowRoll.deco = false; decoView.on = false; deco.classList.remove('show'); document.getElementById('app').classList.remove('deco');
      {
        cur.sm.d.visible = true;
        const done = cur; cur = null;
        for (let i = 0; i < 26; i++) sparks.spawn(padX + rndRange(-0.6, 0.6), groundHeight(padX, padZ) + rndRange(0.4, 2.4), padZ + rndRange(-0.6, 0.6), rndRange(-1.2, 1.2), rndRange(0.5, 2), rndRange(-1.2, 1.2), rndRange(0.8, 1.5), rndRange(0.1, 0.2), 0xffe9a8, -0.5, 1);
        [784, 988, 1175].forEach((f, i) => setTimeout(() => bell(f, null, 0.7, 0.05), i * 130));
        snowRoll.stage = 0;
        /* 전시장으로 폴짝 옮기기 + 서버에 등록 */
        mine.push(done.style); mine = mine.slice(-6); writeJSON(MINE_KEY, mine);
        flyers.push({ sm: done.sm, t: 0, sx: padX, sz: padZ, size: done.style.size });
        postSnowman(done.style).then((r) => { if (r.ok && r.id) { const ids = readJSON(IDS_KEY); ids.push(r.id); writeJSON(IDS_KEY, ids.slice(-30)); } });
        showToast('⛄ 눈사람 완성! 전시장에 세워 둘게요 · 내 눈사람엔 ★ 표시', 2600);
      }
    }
    function startRoll() {
      snowRoll.on = true; snowRoll.size = 0.25; snowRoll.moved = 0; snowRoll.ready = false;
      ball.visible = true;
      showToast('⛄ ' + ['큰 몸통', '중간 몸통', '얼굴'][snowRoll.stage] + ' 눈덩이를 굴려요 · 걸어 다니면 점점 커져요', 2800);
      bell(600, null, 0.25, 0.04);
    }
    const stopSpot = { x: 0, z: 0, r: 0, icon: '✋', label: '그만 굴리기', use() { stop('눈덩이를 내려놨어요'); } };
    let toldGallery = false;
    spots.push({
      x: startX, z: startZ, r: 4.6, icon: '⛄', label: '눈 굴리기',
      use() { if (!snowRoll.on && !snowRoll.deco) startRoll(); },
      stopSpot,
      update(dt, t) {
        ringMat.opacity = snowRoll.on ? (snowRoll.ready ? 0.5 + (0.55 + Math.sin(t * 4) * 0.25) * 0.5 : 0.45) : 0.3;
        /* 전시장 근처에 오면 최신 목록 */
        const dg = Math.hypot(player.pos.x - (GX - 3), player.pos.z - GZ);
        if (dg < 26 && performance.now() / 1000 - lastFetch > 90) refresh(performance.now() / 1000);
        if (dg < 7) { if (!toldGallery && state === 'play') { toldGallery = true; showToast('⛄ 눈사람 전시장 · 사람들이 만든 눈사람 ' + galleryCount + '개', 2800); } } else if (dg > 14) toldGallery = false;
        /* 완성된 눈사람이 전시장 자리로 폴짝 이동 */
        for (let i = flyers.length - 1; i >= 0; i--) {
          const f = flyers[i]; f.t += dt / 1.3;
          const slot = slotPos(0);
          const k = Math.min(1, f.t);
          const x = lerp(f.sx, slot.x, smooth(k)), z = lerp(f.sz, slot.z, smooth(k));
          f.sm.g.position.set(x, groundHeight(x, z) + 0.12 + Math.sin(k * Math.PI) * 1.4, z);
          f.sm.g.scale.setScalar(SIZES[f.size | 0] * lerp(1, 0.82, k));
          if (k >= 1) { scene.remove(f.sm.g); flyers.splice(i, 1); rebuildGallery(); bell(1046, null, 0.5, 0.05); }
        }
        if (snowRoll.deco) {
          if (state !== 'play' || Math.hypot(player.pos.x - padX, player.pos.z - padZ) > 12) finishSnowman();
          return;
        }
        if (!snowRoll.on) return;
        if (state !== 'play' || cine.active || sit.on || roast.active) { stop(); return; }
        const dist = player.speed * dt;
        if (dist > 0.001 && player.onGround) {
          snowRoll.size = Math.min(RAD[snowRoll.stage], snowRoll.size + dist * 0.05);
          ball.rotation.x += dist / Math.max(0.2, snowRoll.size);
          if (Math.random() < dt * 8) puffs.spawn(ball.position.x, ball.position.y - snowRoll.size * 0.7, ball.position.z, rndRange(-0.4, 0.4), rndRange(0.2, 0.7), rndRange(-0.4, 0.4), rndRange(0.4, 0.7), rndRange(0.08, 0.16), 0xffffff, -0.6, 0.8);
        }
        if (snowRoll.size >= RAD[snowRoll.stage] - 0.005 && !snowRoll.ready) { snowRoll.ready = true; showToast('다 커졌어요! 반짝이는 링까지 밀어 주세요', 2600); bell(988, null, 0.4, 0.05); }
        const sz = snowRoll.size; ball.scale.setScalar(sz);
        const ahead = 0.5 + sz;
        const bx = player.pos.x + Math.sin(player.facing) * ahead, bz = player.pos.z + Math.cos(player.facing) * ahead;
        ball.position.set(bx, groundHeight(bx, bz) + sz * 0.92, bz);
        if (snowRoll.ready && Math.hypot(bx - padX, bz - padZ) < 1.5) place1();
      }
    });
  }
}
function updateSpots(dt, t) {
  let best = null, bd = Infinity;
  for (const s of spots) {
    if (s.update) s.update(dt, t);
    const d = Math.hypot(player.pos.x - s.x, player.pos.z - s.z);
    if (state === 'play' && !cine.active && !roast.active && !sit.on && !snowRoll.deco && d < s.r && d < bd) { best = s; bd = d; }
  }
  if (snowRoll.on) best = spots.find((s) => s.stopSpot).stopSpot;
  if (best !== spotNear) {
    spotNear = best;
    elSpotPrompt.classList.toggle('show', !!best);
    if (best) {
      elSpotPrompt.querySelector('.ic').textContent = best.icon;
      elSpotPrompt.querySelector('.lb').textContent = best.label;
      bell(700, null, 0.25, 0.03);
    }
  }
}
elSpotPrompt.addEventListener('click', () => { if (spotNear && state === 'play') spotNear.use(); });

/* ---------------- 상호작용 버튼 세로 쌓기 (겹치지 않게) ---------------- */
const promptStack = [elBoardPrompt, elCampPrompt, elCraftPrompt, elMailPrompt];   /* 큰 버튼 : 세로로 쌓기 */
const chipStack = [elWoodPrompt, elRoastPrompt, elSitPrompt, elSpotPrompt];                      /* 작은 버튼 : 한 줄로 나란히 */
function setPromptBottom(el, px) {
  const v = px == null ? '' : 'calc(var(--safe-b) + ' + px + 'px)';
  if (el && el.style.bottom !== v) el.style.bottom = v;
}
function setPromptLeft(el, off) {
  const v = off == null ? '' : 'calc(50% + ' + off + 'px)';
  if (el && el.style.left !== v) el.style.left = v;
}
function layoutPrompts() {
  /* 모닥불 곁 행동(장작·마시멜로·앉기)은 아래 한 줄에 작은 칩으로, 큰 버튼(소원 등)은 그 위에 */
  const chips = chipStack.filter((el) => el && el.classList.contains('show'));
  const gap = window.innerWidth < 400 ? 94 : 104;
  chipStack.forEach((el) => {
    const i = chips.indexOf(el);
    if (i < 0) { setPromptBottom(el, null); setPromptLeft(el, null); return; }
    setPromptBottom(el, 158);
    setPromptLeft(el, (i - (chips.length - 1) / 2) * gap);
  });
  let slot = chips.length ? 1 : 0;
  let used = chips.length ? 1 : 0;
  for (const el of promptStack) {
    if (el && el.classList.contains('show')) { setPromptBottom(el, 158 + (chips.length ? 50 : 0) + (slot - (chips.length ? 1 : 0)) * 56); slot++; used++; }
    else setPromptBottom(el, null);
  }
  setPromptBottom(elToast, used ? 172 + (chips.length ? 50 : 0) + (used - (chips.length ? 1 : 0)) * 56 : null);
}

/* ---------------- reset / sound / start ---------------- */
function resetGame() {
  collectedCount = 0;
  updateHUD();
  items.forEach((it) => {
    it.collected = false;
    it.fade = undefined;
    it.group.visible = true;
    it.group.scale.setScalar(1);
    it.group.position.set(it.x, it.baseY, it.z);
  });
  player.pos.set(START_X, floorAt(START_X, START_Z), START_Z);
  player.vy = 0;
  player.onGround = true;
  player.facing = Math.PI;
  player.speed = 0;
  player.playTime = 0;
  player.stepTimer = 0;
  camYaw = START_CAM_YAW;
  camPitch = 0.30;
  camPos.set(START_X + Math.sin(START_CAM_YAW) * camDist, floorAt(START_X, START_Z) + 4.2, START_Z + Math.cos(START_CAM_YAW) * camDist);
  endingStarted = false;
  flameLevel = 0.6;
  woodBoost = 0; woodCount = 0; woodCooldown = 0;
  woodThrow.active = false; throwLog.visible = false; throwLog.scale.setScalar(1);
  setWoodNear(false);
  document.getElementById('cardOverlay').hidden = true;
  document.getElementById('preview').hidden = true;
  document.getElementById('wishOverlay').hidden = true;
  document.getElementById('boardOverlay').hidden = true;
  board.open = false;
  board.near = false;
  elBoardPrompt.classList.remove('show');
  document.getElementById('app').classList.remove('nearboard');
  document.getElementById('app').classList.remove('cinema');
  setCampNear(false);
  craft.open = false;
  setCraftNear(false);
  elCraftOverlay.hidden = true;
  cancelRoast();
  roast.near = false;
  elRoastPrompt.classList.remove('show');
  if (mail.open) closeLuck();
  elLuckOverlay.hidden = true;
  setMailNear(false);
  spin.active = false; sheep.bob.rotation.y = 0;
  skate.on = false; skate.vx = 0; skate.vz = 0;
  wishText = '';
  clearCardUrl();
  cine.active = false;
  cine.done = false;
  cine.cheer = false;
  cine.t = 0;
  cine.night = 0;
  wishLantern.group.visible = false;
  applyNight(0);
  state = 'play';
  showToast('다시 시작해요');
}

document.getElementById('againBtn').addEventListener('click', resetGame);

/* ---------------- 배경음악 (BGM) → bgm.js ---------------- */
let nyHold = false; /* 새해 불꽃놀이 중에는 배경음악이 다시 켜지지 않게 막는다 */
const bgm = createBgm({ isMuted, isHidden: () => pageHidden || nyHold });

const soundBtn = document.getElementById('soundBtn');
soundBtn.addEventListener('click', () => {
  const nowMuted = setMuted(!isMuted());
  document.getElementById('sndOn').toggleAttribute('hidden', nowMuted); /* SVG 에는 .hidden 속성이 없어서 attribute 로 */
  document.getElementById('sndOff').toggleAttribute('hidden', !nowMuted);
  if (!nowMuted) { audioInit(); bgm.play(); showToast('소리를 켰어요'); }
  else { bgm.pause(); showToast('소리를 껐어요'); }
});

/* 게임 시작 : 버튼을 누르거나, 새해 카운트다운이 이미 시작된 뒤 들어왔으면 자동으로 (시작 화면 없이 바로 불꽃) */
/* 닉네임 : 시작 화면 입력칸 → localStorage → 멀티플레이 이름표 */
const nickInput = document.getElementById('nickInput');
try { if (nickInput) nickInput.value = localStorage.getItem('wl_nick') || ''; } catch (e) { /* 저장 불가는 무시 */ }
function applyNick() {
  if (!nickInput) return;
  const v = nickInput.value.replace(/[^0-9A-Za-z\u3131-\u318e\uac00-\ud7a3 _]/g, '').replace(/\s+/g, ' ').trim().slice(0, 8);
  nickInput.value = v;
  try { if (v) localStorage.setItem('wl_nick', v); else localStorage.removeItem('wl_nick'); } catch (e) { /* 무시 */ }
  window.dispatchEvent(new Event('wl-nick'));
}
function beginGame(auto) {
  applyNick();
  audioInit();
  bgm.start();
  document.getElementById('app').classList.add('playing');
  const intro = document.getElementById('intro');
  if (auto) {
    intro.hidden = true;
  } else {
    intro.style.opacity = '0';
    setTimeout(() => { intro.hidden = true; }, 520);
  }
  state = 'play';
  player.facing = Math.PI;
  camYaw = START_CAM_YAW;
  if (!auto) showToast('불빛 5개를 모아 보세요');
}
/* ---------------- 시작 화면 버튼 (2단계) ----------------
   1) '투표하고 게임하기!' : 첫선 공개 부스를 새 탭으로 열기만 하고 인트로는 그대로 둔다.
   2) 새 탭에 다녀와서 돌아오면(visibilitychange visible · focus · pageshow)
      같은 버튼이 '게임 시작'으로 바뀐다.
   3) '게임 시작'을 누르면 beginGame() 으로 게임에 들어간다. */
const BOOTH_URL = 'https://cheotseon.com/?booth=entry-mxpnkzfh-po8ir';
const startBtn = document.getElementById('startBtn');
let startStep = 'vote';        /* 'vote' = 투표하고 게임하기! / 'play' = 게임 시작 */
let voteOpenedAt = 0;
let leftForVote = false;       /* 투표 버튼을 누른 뒤 실제로 탭/창을 떠났는지 */
let voteFallback = 0;          /* 새 탭이 뒤로 열리거나 차단돼 복귀 이벤트가 없을 때 대비 */

function switchStartToPlay() {
  if (startStep !== 'vote') return;
  startStep = 'play';
  clearTimeout(voteFallback);
  startBtn.textContent = '게임 시작';
  startBtn.setAttribute('aria-label', '게임 시작');
  startBtn.title = '게임을 시작해요';
}

function onVoteLeave() {
  if (startStep === 'vote' && voteOpenedAt) leftForVote = true;
}

function onReturnFromVote() {
  if (startStep !== 'vote' || !voteOpenedAt) return;
  /* 클릭 직후 같은 탭 안에서 생기는 포커스 이벤트는 무시 (복귀는 실제로 떠난 뒤에만) */
  if (!leftForVote && performance.now() - voteOpenedAt < 600) return;
  switchStartToPlay();
}

startBtn.addEventListener('click', () => {
  if (startStep === 'vote') {
    /* 새 탭은 클릭 이벤트 안에서 동기적으로 연다 (모바일/iOS Safari 팝업 차단 방지) */
    voteOpenedAt = performance.now();
    leftForVote = false;
    try { window.open(BOOTH_URL, '_blank', 'noopener,noreferrer'); } catch (e) { /* silent */ }
    if (document.hidden) leftForVote = true;
    /* 새 탭이 뒤로 열려 원래 탭이 계속 보이면 복귀 이벤트가 없으니 잠시 뒤 전환 */
    clearTimeout(voteFallback);
    voteFallback = setTimeout(() => { if (!document.hidden) switchStartToPlay(); }, 1600);
    return;
  }
  beginGame(false);
});

window.addEventListener('blur', onVoteLeave);
window.addEventListener('pagehide', onVoteLeave);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) onVoteLeave();
  else onReturnFromVote();
});
window.addEventListener('focus', onReturnFromVote);
window.addEventListener('pageshow', () => { if (!document.hidden) onReturnFromVote(); });

/* ---------------- wish input UI ---------------- */
function syncWishCount() {
  elWishCount.textContent = elWishInput.value.length + '/40';
  clearWishError();
}
elWishInput.addEventListener('input', syncWishCount);
elWishInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); elWishInput.blur(); startWishFlight(); }
});
elFlyBtn.addEventListener('click', () => startWishFlight());

/* iOS 키보드가 올라오면 소원 입력 시트도 따라 올라가게 */
if (window.visualViewport) {
  const vv = window.visualViewport;
  const syncKB = () => {
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    document.documentElement.style.setProperty('--kb', kb > 40 ? kb + 'px' : '0px');
  };
  vv.addEventListener('resize', syncKB);
  vv.addEventListener('scroll', syncKB);
}

/* ---------------- main loop ---------------- */
const clock = new THREE.Clock();
/* 프레임 모니터 : 워밍업(셰이더 컴파일·탭 복귀 직후)을 건너뛰고 60프레임 평균이
   25ms(40fps 미만)를 넘으면 한 단계 내린다. */
let perfAcc = 0, perfN = 0, perfWarm = 90;

/* ---------------- 탭 비활성 처리 ----------------
   rAF는 숨겨진 탭에서 브라우저가 대부분 멈추지만, 그 사이 오디오는 계속 나고
   performance.now() 기반 엔딩 시계는 흘러가 버린다. 숨김 → 렌더·소리·입력 정지,
   복귀 → 흘러간 시간을 시계에서 빼고 이어서 재생. */
let pageHidden = document.hidden;
let hiddenAt = 0;
let audioSuspendedByHide = false;
function onPageHide() {
  if (pageHidden) return;
  pageHidden = true;
  hiddenAt = performance.now();
  keys.clear();
  joyEnd();
  if (audioSuspend()) audioSuspendedByHide = true;
  bgm.pause();                            /* 탭 숨김 → BGM 정지(재생 의도는 유지) */
}
function onPageShow() {
  if (!pageHidden) return;
  pageHidden = false;
  const away = performance.now() - hiddenAt;
  clock.getDelta();                       /* 숨겨 있던 시간이 dt로 들어가지 않게 버림 */
  perfWarm = 60; perfAcc = 0; perfN = 0;   /* 복귀 직후 프레임은 품질 판단에서 제외 */
  if (cine.active && !cine.done) cine.t0 += away;   /* 엔딩 연출은 멈춘 지점에서 이어서 */
  if (audioSuspendedByHide && !isMuted()) audioResume();
  audioSuspendedByHide = false;
  bgm.play();                             /* 복귀 시 음소거가 아니면 BGM 재개 */
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) onPageHide(); else onPageShow();
});
window.addEventListener('pagehide', onPageHide);
window.addEventListener('pageshow', () => { if (!document.hidden) onPageShow(); });

function loop() {
  requestAnimationFrame(loop);
  if (pageHidden) return;
  const rawDt = clock.getDelta();
  const dt = Math.min(0.05, rawDt);
  const t = clock.elapsedTime;

  /* adaptive quality : 느리면 단계적으로 낮춤 */
  if (qLevel < QUALITY.length - 1 && state !== 'board') {
    if (perfWarm > 0) { perfWarm--; }
    else {
      perfAcc += Math.min(rawDt, 0.25); perfN++;   /* 한 프레임 이상치가 평균을 독차지하지 않게 상한 */
      if (perfN >= 60) {
        const avg = perfAcc / perfN;
        perfAcc = 0; perfN = 0;
        if (avg > 0.025) { applyQuality(qLevel + 1); perfWarm = 90; }
      }
    }
  }

  if (state === 'intro') {
    camYaw += dt * 0.14;
    player.animT += dt * 1.6;
  }

  updatePlayer(dt);
  updateSheep(dt);
  mp.update(dt, t);
  lambsCrew.update(dt, t, player, state !== 'intro');
  updateBoardProximity();
  updateCampProximity();
  updateWoodProximity();
  updateCraftProximity();
  updateSit(dt);
  updateSpots(dt, t);
  updateRoastProximity();
  updateMailProximity(t);
  updateRoast(dt);
  layoutPrompts();
  updateCine(dt, t);
  updateCamera(dt);
  updateItems(dt, t);
  updateWoodThrow(dt);
  updateCampfire(dt, t);
  updateAmbient(dt, t);
  updateBubbles(dt);
  updateSnow(dt);
  puffs.update(dt);
  sparks.update(dt);
  fireworks.update(dt);
  newYear.update(dt);
  updateFootprints(dt);
  updateCompass();

  sun.position.set(player.pos.x + 26, player.pos.y + 42, player.pos.z + 22);
  sun.target.position.set(player.pos.x, player.pos.y, player.pos.z);
  sun.target.updateMatrixWorld();
  sky.position.copy(camera.position);

  renderer.render(scene, camera);
}

/* ---------------- boot ---------------- */
const newYear = initNewYear({
  THREE, scene, camera, renderer, player, floorAt, bell,
  /* 연출 중에는 배경음악을 멈추고 새해 음악(박자에 맞춰 불꽃이 터짐)을 튼다 */
  musicPrep: () => musicPreload(),
  /* 카운트다운 시작 5초 전부터 배경음악을 서서히 줄인다 (끝날 때까지 다시 켜지지 않게 막는다) */
  bgmFadeOut: (ms) => { nyHold = true; bgm.fadeOut(ms); },
  musicStart: () => { nyHold = true; bgm.pause(); return musicNewYear(); },
  musicStop: () => { musicStop(); nyHold = false; bgm.play(); },
  getQuality: () => qLevel,
  setSkyFly: (p) => skyField.setFly(p),
  isBusy: () => state !== 'play' || cine.active,
  getNight: () => nightLevel,
  applyNight,
  normalCam: normalCamTarget,
  getCamp: () => ({ x: CAMP_X, z: CAMP_Z }),
  getWishes: () => (board.items || []).map((it) => it.wish).concat((board.mine || []).map((it) => it.wish))
});
updateHUD();
state = 'intro';
/* 새해 카운트다운이 이미 시작됐거나 불꽃이 터지는 중이면 시작 화면을 건너뛰고 바로 보여 준다 */
if (newYear.inEventWindow && newYear.inEventWindow()) beginGame(true);
loop();
loadSkyLanterns();
requestAnimationFrame(() => {
  const l = document.getElementById('loading');
  l.style.opacity = '0';
  setTimeout(() => { l.hidden = true; }, 520);
});
document.documentElement.dataset.ready = '1';

/* debug hook (used by automated smoke test) */
window.__WW = {
  get state() { return state; },
  get count() { return collectedCount; },
  get muted() { return isMuted(); },
  bgm: bgm.debugInfo,
  bgmSeek: bgm.seek,
  get camYaw() { return camYaw; },
  player, items,
  camp: { x: CAMP_X, z: CAMP_Z },
  get quality() { return qLevel; },
  setQuality(l) { applyQuality(l); },
  setInput(x, y) { joy.x = x; joy.y = y; joy.active = false; },
  setCam(yaw, pitch) { camYaw = yaw; if (pitch !== undefined) camPitch = pitch; },
  setFacing(f) { player.facing = f; },
  hideUI() { document.querySelector('.hud').style.display = 'none'; },
  keys,
  teleport(x, z) { player.pos.set(x, floorAt(x, z), z); player.vy = 0; player.onGround = true; },
  jump: doJump,
  openWish,
  campBtn: () => ({ near: camp.near, shown: elCampPrompt.classList.contains('show') }),
  woodBtn: () => ({ near: wood.near, shown: elWoodPrompt.classList.contains('show') }),
  throwWood,
  woodState: () => ({ near: wood.near, active: woodThrow.active, boost: woodBoost, thrown: woodCount, light: campLight.intensity, flame: flameGroup.scale.x, logs: campLogsGroup ? campLogsGroup.children.length : 0 }),
  craftBtn: () => ({ near: craft.near, open: craft.open, shown: elCraftPrompt.classList.contains('show') }),
  openCraft,
  closeCraft,
  cabinDoor: { x: CABIN_DOOR.x, z: CABIN_DOOR.z },
  startWishFlight,
  lantern: wishLantern.group,
  cine,
  wish: () => wishText,
  buildCard: buildWishCard,
  card: () => getCardUrl(),
  reset: resetGame,

  /* 2026-12-16 업그레이드 검증용 */
  speed: MOVE_SPEED,
  flip,
  idle,
  jumpState,
  bubble: bubbleState,
  talkSpots,
  talkState,
  forceIdle(name) { idle.action = String(name); idle.time = 0; idle.dur = 1.1; },
  sky: skyField,
  board: () => ({
    open: board.open, near: board.near, source: board.source,
    count: boardCount(), items: boardList().length,
    pos: { x: BOARD_X, z: BOARD_Z }, radius: BOARD_RADIUS
  }),
  boardOpen: openBoard,
  boardClose: closeBoard,
  boardRefresh: refreshBoard,
  boardList,
  boardNotes: () => Array.from(document.querySelectorAll('#boardNotes .wnote')).map((n) => n.textContent.replace(/\s+/g, ' ').trim()),
  skyInfo: () => ({ total: lanternTotal, source: lanternSource }),
  publishOwnWish,
  loadSkyLanterns,
  wrap: (text, w) => { const g = cardCanvas.getContext('2d'); g.font = '900 56px "Galmuri11","Noto Sans KR",sans-serif'; return wrapBalanced(g, text, w || 748); },
  lanternBadge: () => document.getElementById('lanternNum').textContent,
  ice: () => ({ y: ICE_AT_BRIDGE, uniforms: iceMat.uniforms }),
  applyNight,
  skyTapPoint() {
    const w = window.innerWidth, h = window.innerHeight;
    const out = [];
    skyField.items.forEach((it, i) => {
      const p = it.group.position.clone();
      p.y += 1.1 * it.scale;
      p.project(camera);
      const x = (p.x * 0.5 + 0.5) * w;
      const y = (-p.y * 0.5 + 0.5) * h;
      out.push({ i, x: Math.round(x), y: Math.round(y), z: Number(p.z.toFixed(4)) });
    });
    return out;
  },
  skyScreen(i) {
    const it = skyField.items[i || 0];
    if (!it) return null;
    const p = it.group.position.clone();
    p.y += 1.1 * it.scale;
    p.project(camera);
    return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight, z: p.z };
  },
  bubbleText: () => (document.getElementById('bubble').classList.contains('show') ? document.getElementById('bubbleText').textContent : ''),
  /* 멀티플레이 검증용 */
  mp: {
    state: () => mp.state(),
    react: (k) => mp.react(k),
    shareLantern: () => mp.shareLantern({ x: player.pos.x, y: player.pos.y + 1.15, z: player.pos.z })
  },
  /* 2026-12-19 즐길 거리 3종 검증용 */
  pond: { x: POND_X, z: POND_Z, rx: POND_RX, rz: POND_RZ, y: POND_GY },
  skateState: () => ({ on: skate.on, vx: +skate.vx.toFixed(2), vz: +skate.vz.toFixed(2), speed: +player.speed.toFixed(2), spin: spin.active, bobY: +sheep.bob.rotation.y.toFixed(2) }),
  roastBtn: () => ({ near: roast.near, shown: elRoastPrompt.classList.contains('show') }),
  startRoast, roastState: () => ({ active: roast.active, t: +roast.t.toFixed(2), count: roast.count, last: roast.last, hold: roastHolds[0].visible, toast: elToast.classList.contains('show') ? elToast.textContent : '', mallow: '#' + mallowMat.color.getHexString() }),
  mailBtn: () => ({ near: mail.near, shown: elMailPrompt.classList.contains('show') }),
  mail: { x: MAIL_X, z: MAIL_Z },
  luck: () => ({ open: mail.open, idx: mail.idx, text: elLuckText.textContent, when: elLuckWhen.textContent, pool: LUCKY_NOTES.length, stored: (() => { try { return localStorage.getItem('wl_luck_2027'); } catch (e) { return null; } })() }),
  openLuck, closeLuck, drawLuckAgain
};
