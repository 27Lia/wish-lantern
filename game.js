
/* =========================================================
   소원 등불 · wish-lantern
   Three.js 3D winter village walking mini-game
   ========================================================= */

import { loadLanterns, postLantern, validateWish, isConfigured } from './lanterns.js?v=20261216q';

const SOURCES = [
  './vendor/three.module.min.js',   /* r170 최소화(≈0.7MB) → 실패 시 원본 → CDN */
  './vendor/three.module.js',
  'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js',
  'https://unpkg.com/three@0.170.0/build/three.module.js'
];
let THREE = null, lastErr = null;
for (const src of SOURCES) {
  try { THREE = await import(src); break; } catch (e) { lastErr = e; }
}
if (!THREE) {
  document.getElementById('fatal').style.display = 'flex';
  console.error('three.js load failed', lastErr);
  throw lastErr || new Error('three.js load failed');
}

/* ---------------- utils ---------------- */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeInOut = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));
let _seed = 20270107;
function rnd() { _seed = (_seed * 1664525 + 1013904223) % 4294967296; return _seed / 4294967296; }
function rndRange(a, b) { return a + rnd() * (b - a); }

/* ---------------- world geometry helpers ---------------- */
const STREAM_Z = 4;
const STREAM_HALF = 7;
function pathX(z) {
  return 8 * Math.sin((z + 20) * 0.045) + 3 * Math.sin((z - 40) * 0.11);
}
function groundHeightBase(x, z) {
  let h = Math.sin(x * 0.052) * 1.15 + Math.cos(z * 0.061) * 0.95 + Math.sin(x * 0.13 + z * 0.11) * 0.45;
  h += Math.sin(x * 0.31 + 1.7) * Math.cos(z * 0.27 + 0.6) * 0.16;
  const t = clamp((-z - 36) / 26, 0, 1);
  h += easeInOut(t) * 7.4;
  return h;
}
function groundHeight(x, z) {
  let h = groundHeightBase(x, z);
  const sd = Math.abs(z - STREAM_Z);
  if (sd < STREAM_HALF) {
    const k = Math.cos((sd / STREAM_HALF) * Math.PI * 0.5);
    h -= 2.15 * k * k;
  }
  return h;
}
const BX = pathX(STREAM_Z);
const BZ = STREAM_Z;
const BRIDGE_LEN = 9.4;
const BRIDGE_W = 4.4;
const BY = groundHeight(BX, STREAM_Z + STREAM_HALF + 0.6) + 0.16;
const CABIN_Z = -18;
const CABIN_X = pathX(CABIN_Z) + 10.2;
const CAMP_Z = -62;
const CAMP_X = pathX(CAMP_Z);
const CAMP_GY = groundHeight(CAMP_X, CAMP_Z);
const START_Z = 38;
const START_X = pathX(START_Z);

/* 마을 초입 소원 게시판 (사람들 소원을 모아 붙여 둔 나무 판) */
const BOARD_Z = 26;
const BOARD_OFF = -5.0;
const BOARD_X = pathX(BOARD_Z) + BOARD_OFF;
const BOARD_GY = groundHeight(BOARD_X, BOARD_Z);
const BOARD_RADIUS = 3.6;
const BOARD_YAW = 0.86;

/* 달리기 속도 : 답답하지 않게 경쾌한 속도로 상향 */
const MOVE_SPEED = 8.4;

/* 말풍선·연출용 월드 좌표 */
const SNOW_Z = 33;
const SNOW_X = pathX(SNOW_Z) + 4.8;
const CABIN_GY = groundHeight(CABIN_X, CABIN_Z);
/* 오두막 문 앞(오두막은 -90° 돌아 서 있어 문은 길 쪽을 봅니다) */
const CABIN_DOOR = new THREE.Vector3(CABIN_X - 2.08, CABIN_GY + 1.0, CABIN_Z - 0.7);

function onBridge(x, z) {
  return Math.abs(x - BX) < BRIDGE_W * 0.5 && Math.abs(z - BZ) < BRIDGE_LEN * 0.5;
}
function floorAt(x, z) {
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
const FOG_COLOR = 0xcfdceb;
scene.fog = new THREE.FogExp2(FOG_COLOR, 0.0086);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 400);
camera.position.set(0, 6, 14);

/* sky dome */
const skyMat = new THREE.ShaderMaterial({
  uniforms: {
    topCol: { value: new THREE.Color(0x4f7fb8) },
    midCol: { value: new THREE.Color(0xa9c9e9) },
    botCol: { value: new THREE.Color(0xffe2bf) }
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
const hemi = new THREE.HemisphereLight(0xbcd6f2, 0xe8ecf2, 0.78);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff0d8, 1.62);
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
      if (rnd() < 0.22) continue;
      const off = rndRange(6.5, 26) * side;
      const x = cx + off + rndRange(-2, 2);
      const zz = z + rndRange(-1.6, 1.6);
      if (Math.abs(x - BX) < 7 && Math.abs(zz - BZ) < 8) continue;
      if (Math.abs(x - pathX(zz)) < 5.4) continue;
      if (Math.hypot(x - CABIN_X, zz - CABIN_Z) < 7.5) continue;
      if (Math.hypot(x - BOARD_X, zz - BOARD_Z) < 6.4) continue;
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
  for (let i = 0; i < 34; i++) {
    const z = rndRange(-66, 44);
    const x = pathX(z) + rndRange(-24, 24);
    if (Math.abs(x - pathX(z)) < 4) continue;
    if (Math.hypot(x - CABIN_X, z - CABIN_Z) < 5) continue;
    if (Math.hypot(x - BOARD_X, z - BOARD_Z) < 5) continue;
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
    if (Math.abs(z - BZ) < 6.4) continue;
    const cx = pathX(z);
    [-1, 1].forEach((side) => {
      /* 소원 게시판 앞은 울타리를 벌려 둔다(들어가려는 자리) */
      if (side === boardSide && Math.abs(z - BOARD_Z) < 4.6) return;
      posts.push({ x: cx + side * 3.3, z: z + side * 0.25, h: 1 + rnd() * 0.28 });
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
/* ---------------- campfire (summit) ---------------- */
const flameGroup = new THREE.Group();
let campLight;
{
  const gy = groundHeight(CAMP_X, CAMP_Z);
  const g = new THREE.Group();
  g.position.set(CAMP_X, gy, CAMP_Z);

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

  for (let i = 0; i < 4; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.5, 6), woodMat);
    log.rotation.z = Math.PI / 2 - 0.2;
    log.rotation.y = (i / 4) * Math.PI;
    log.position.y = 0.22;
    log.castShadow = true;
    g.add(log);
  }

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
  const halo2 = glowSprite(0xffb35e, 1.5);
  halo2.position.y = 0.8;
  halo2.material.opacity = 0.4;
  g.add(halo2);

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
  for (let i = 0; i < 90; i++) {
    const z = rndRange(-66, 44);
    const off = rndRange(3.2, 16) * (rnd() < 0.5 ? -1 : 1);
    const x = pathX(z) + off;
    if (Math.abs(x - BX) < 5 && Math.abs(z - BZ) < 6) continue;
    if (Math.hypot(x - CABIN_X, z - CABIN_Z) < 4.5) continue;
    if (Math.hypot(x - BOARD_X, z - BOARD_Z) < 5.2) continue;
    if (Math.hypot(x - CAMP_X, z - CAMP_Z) < 4.5) continue;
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
  const hitGeo = new THREE.SphereGeometry(2.3, 8, 6);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  const items = [];
  const hits = [];
  let order = 0;

  function add(data, opts) {
    const o = opts || {};
    const g = new THREE.Group();

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.6, 18, 14), paperMat);
    body.scale.set(0.9, 1.06, 0.9);
    g.add(body);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.31, 12, 9), bellyMat);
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
    const halo = glowSprite(0xffa94f, 2.5);
    halo.material.opacity = 0.5;
    halo.material.fog = false;
    halo.renderOrder = 2;
    g.add(halo);
    const haloOut = glowSprite(0xffc27a, 5.6);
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
      baseY: o.baseY !== undefined ? o.baseY : CAMP_GY + rndRange(4, 9),
      phase: rnd() * 6.283,
      bob: rndRange(0.5, 1.4),
      scale: o.scale !== undefined ? o.scale : rndRange(3.0, 3.9),
      sway: o.sway !== undefined ? o.sway : rndRange(0.9, 1.8),
      enter: o.enter !== undefined ? o.enter : 0,
      own: !!data.mine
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
    const y = it.baseY + lift + Math.sin(t * 0.11 + it.phase) * 1.6 + Math.sin(t * 0.9 + it.phase) * 0.35;
    it.group.position.set(gx, y, gz);
  }

  return {
    items,
    hits,
    add,
    build(list, max) {
      const n = Math.min(list.length, max || 20);
      items.length = 0;
      hits.length = 0;
      root.clear();
      order = 0;
      /* 정상 하늘 몫은 30%만 (나머지는 산길을 따라) */
      const summitCount = Math.min(8, Math.max(2, Math.round(n * 0.3)));
      const summitFrom = Math.max(0, n - summitCount);
      for (let i = 0; i < n; i++) {
        const u = summitFrom <= 1 ? 0.5 : Math.min(1, i / (summitFrom - 1));
        if (i >= summitFrom) {
          /* 정상 위 하늘 : 등불 피날레에서도 프레임에 들어오게 부채꼴로 */
          const k = (summitCount <= 1) ? 0.5 : (i - summitFrom) / (summitCount - 1);
          const off = (k - 0.5) * 1.5 + rndRange(-0.06, 0.06);
          const r = rndRange(26, 48);
          add(list[i], {
            angle: -Math.PI / 2 + off,
            radius: r,
            baseY: CAMP_GY + 4 + r * 0.07,
            scale: rndRange(2.9, 3.6)
          });
        } else if (i % 4 === 1) {
          /* 산 중턱 : 길에서 떨어진 비탈 위에 낮게 떠 있는 등불 */
          const z = lerp(START_Z - 30, CAMP_Z + 10, u) + rndRange(-4, 4);
          const side = (i % 2 === 0) ? 1 : -1;
          const bx = pathX(z) + side * rndRange(13, 22);
          const gy = groundHeight(bx, z);
          add(list[i], { bx, bz: z, baseY: gy + rndRange(5.5, 8.5), scale: rndRange(2.8, 3.4), sway: rndRange(1.4, 2.4) });
        } else {
          /* 산길 하늘 : 출발 지점에서 정상까지 길 위 하늘에 기둥처럼 이어지게.
             마을에서 멀수록 조금 더 높이 띄워, 걷는 동안 늘 같은 하늘 띠에 보이도록 */
          const z = lerp(START_Z - 48, CAMP_Z + 2, u) + rndRange(-3, 3);
          const side = (i % 2 === 0) ? -1 : 1;
          const bx = pathX(z) + side * rndRange(3, 11);
          const gy = groundHeight(bx, z);
          const far = clamp((START_Z - z) / 100, 0, 1);
          add(list[i], {
            bx, bz: z,
            baseY: gy + 7 + far * 9 + rndRange(-2.2, 4.2),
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
      for (const it of items) {
        if (it.enter > 0) it.enter = Math.max(0, it.enter - dt * 0.9);
        position(it, t);
        it.group.rotation.y += dt * 0.12;
        const fl = 0.86 + Math.sin(t * 2.3 + it.phase) * 0.14;
        const boost = it.own ? 1.25 : 1;
        it.halo.material.opacity = (0.3 + 0.24 * nrm) * fl * boost;
        it.haloOut.material.opacity = (0.16 + 0.16 * nrm) * fl * boost;
        it.body.material = paperMat;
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
      '여우는 겨울이 더 잘 어울려',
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
    radius: 3.8, lastLine: -1,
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

const SNOW_N = 1200;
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
  map: snowTex, size: 0.17, sizeAttenuation: true, transparent: true,
  opacity: 0.92, depthWrite: false, color: 0xffffff
}));
snowPts.frustumCulled = false;
scene.add(snowPts);

/* ---------------- character : 겨울 아기 여우 ---------------- */
const fox = (() => {
  const root = new THREE.Group();
  const bob = new THREE.Group();
  root.add(bob);
  const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.86, metalness: 0, flatShading: true }, o));
  const orange = M(0xe07c3c);
  const orangeDeep = M(0xc8662c);
  const cream = M(0xfdf2e2);
  const dark = M(0x2b2028);
  const red = M(0xbe4234);
  const redDeep = M(0xa3352a);

  function limb(len, rTop, rBot, mat, x, y, z) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 6), mat);
    mesh.position.y = -len / 2;
    mesh.castShadow = true;
    pivot.add(mesh);
    const end = new THREE.Mesh(new THREE.SphereGeometry(rBot * 1.25, 7, 6), mat);
    end.position.y = -len;
    end.castShadow = true;
    pivot.add(end);
    return pivot;
  }

  const legL = limb(0.42, 0.095, 0.085, orangeDeep, -0.135, 0.47, 0.02);
  const legR = limb(0.42, 0.095, 0.085, orangeDeep, 0.135, 0.47, 0.02);
  bob.add(legL, legR);

  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), orange);
  torso.scale.set(1.02, 1.12, 0.9);
  torso.position.y = 0.82;
  torso.castShadow = true;
  bob.add(torso);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), cream);
  belly.scale.set(0.95, 1.05, 0.62);
  belly.position.set(0, 0.76, 0.21);
  bob.add(belly);

  const armL = limb(0.33, 0.078, 0.07, orange, -0.355, 0.96, 0.02);
  const armR = limb(0.33, 0.078, 0.07, orange, 0.355, 0.96, 0.02);
  armL.rotation.z = 0.18;
  armR.rotation.z = -0.18;
  bob.add(armL, armR);

  const head = new THREE.Group();
  head.position.set(0, 1.3, 0.01);
  bob.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), orange);
  skull.scale.set(1, 0.96, 0.98);
  skull.castShadow = true;
  head.add(skull);

  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), cream);
  muzzle.scale.set(1, 0.8, 1.05);
  muzzle.position.set(0, -0.06, 0.22);
  head.add(muzzle);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), dark);
  nose.position.set(0, -0.015, 0.37);
  head.add(nose);

  [-1, 1].forEach((s) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.047, 8, 6), dark);
    eye.position.set(s * 0.115, 0.055, 0.26);
    head.add(eye);
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), M(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.4 }));
    shine.position.set(s * 0.128, 0.075, 0.295);
    head.add(shine);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), M(0xf0a994, { transparent: true, opacity: 0.55 }));
    cheek.position.set(s * 0.19, -0.03, 0.2);
    head.add(cheek);

    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.3, 5), orange);
    ear.position.set(s * 0.185, 0.29, -0.02);
    ear.rotation.z = s * 0.3;
    ear.castShadow = true;
    head.add(ear);
    const earIn = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.2, 5), M(0xf6d9c4));
    earIn.position.set(s * 0.185, 0.28, 0.03);
    earIn.rotation.z = s * 0.3;
    head.add(earIn);
  });

  const beanie = new THREE.Mesh(
    new THREE.SphereGeometry(0.305, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    red
  );
  beanie.position.y = 0.1;
  beanie.castShadow = true;
  head.add(beanie);
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.283, 0.055, 7, 16), M(0xf4e4cd));
  brim.position.y = 0.095;
  brim.rotation.x = Math.PI / 2;
  head.add(brim);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), M(0xf4e4cd));
  pom.position.set(0, 0.4, 0.02);
  pom.castShadow = true;
  head.add(pom);

  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.075, 7, 16), M(0x2f5b4f, { roughness: 0.95 }));
  scarf.position.y = 1.06;
  scarf.rotation.x = Math.PI / 2;
  scarf.scale.set(1, 1, 1.15);
  bob.add(scarf);

  const scarfTail = new THREE.Group();
  scarfTail.position.set(0.12, 1.02, 0.18);
  const scarfPiece = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.34, 0.06), M(0x2f5b4f, { roughness: 0.95 }));
  scarfPiece.position.y = -0.16;
  scarfPiece.castShadow = true;
  scarfTail.add(scarfPiece);
  bob.add(scarfTail);

  const tail = new THREE.Group();
  tail.position.set(0, 0.72, -0.28);
  const tailMain = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), orange);
  tailMain.scale.set(0.92, 0.92, 2.05);
  tailMain.position.z = -0.3;
  tailMain.rotation.x = 0.32;
  tailMain.castShadow = true;
  tail.add(tailMain);
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.155, 9, 7), cream);
  tailTip.position.set(0, 0.09, -0.62);
  tailTip.scale.set(0.9, 0.9, 0.8);
  tail.add(tailTip);
  bob.add(tail);

  const satchel = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), M(0xd9a04c, { emissive: 0x3a2408, emissiveIntensity: 0.4 }));
  satchel.position.set(-0.26, 0.68, -0.16);
  satchel.scale.set(1, 1.05, 0.8);
  bob.add(satchel);
  const satchelStrap = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.022, 5, 14), M(0x7a5233));
  satchelStrap.position.set(0, 0.86, 0.0);
  satchelStrap.rotation.set(Math.PI / 2, 0, 0.5);
  bob.add(satchelStrap);

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  root.scale.setScalar(1.06);
  scene.add(root);

  return { root, bob, head, legL, legR, armL, armR, tail, scarfTail };
})();
/* ---------------- collectible : 불빛 (작은 등불) ---------------- */
const emberPaperMat = new THREE.MeshStandardMaterial({
  color: 0xffe3b2, emissive: 0xffa63c, emissiveIntensity: 1.55, roughness: 0.6, metalness: 0.04
});
const emberFrameMat = new THREE.MeshStandardMaterial({
  color: 0xdfae6c, roughness: 0.42, metalness: 0.4, emissive: 0x45280a, emissiveIntensity: 0.8
});
const emberCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff7dd });
const emberTasselMat = new THREE.MeshStandardMaterial({ color: 0xc4553f, roughness: 0.85 });

function buildEmber() {
  const g = new THREE.Group();

  /* 불씨 본체 — 따뜻하게 빛나는 작은 등불 */
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), emberPaperMat);
  body.scale.set(1, 1.14, 1);
  g.add(body);

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), emberCoreMat);
  core.scale.set(1, 1.32, 1);
  g.add(core);

  /* 등불 살대(테) */
  [-0.3, 0, 0.3].forEach((y) => {
    const band = new THREE.Mesh(new THREE.TorusGeometry(y === 0 ? 0.304 : 0.268, 0.012, 4, 18), emberFrameMat);
    band.position.y = y;
    band.rotation.x = Math.PI / 2;
    g.add(band);
  });
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.06, 10), emberFrameMat);
  capTop.position.y = 0.36;
  g.add(capTop);
  const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.06, 10), emberFrameMat);
  capBot.position.y = -0.36;
  g.add(capBot);
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 4, 10), emberFrameMat);
  hook.position.y = 0.44;
  hook.rotation.x = Math.PI / 2;
  g.add(hook);
  const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 6), emberTasselMat);
  tassel.position.y = -0.47;
  tassel.rotation.x = Math.PI;
  g.add(tassel);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.6, 0.017, 5, 30),
    new THREE.MeshBasicMaterial({ color: 0xffdf9a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.44;
  g.add(ring);
  const glow = glowSprite(0xffc873, 1.35);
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
/* ---------------- audio (Web Audio API) ---------------- */
let actx = null;
let muted = false;
let noiseBuf = null;

function audioInit() {
  try {
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      actx = new AC();
      const len = Math.floor(actx.sampleRate * 1.2);
      noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (actx.state === 'suspended') actx.resume();
  } catch (e) { /* silent */ }
}

function bell(freq, when, dur, gain) {
  if (!actx || muted) return;
  const t0 = when || actx.currentTime;
  const o1 = actx.createOscillator();
  const o2 = actx.createOscillator();
  const g = actx.createGain();
  o1.type = 'sine';
  o2.type = 'triangle';
  o1.frequency.value = freq;
  o2.frequency.value = freq * 2.01;
  const g2 = actx.createGain();
  g2.gain.value = 0.24;
  o2.connect(g2);
  g2.connect(g);
  o1.connect(g);
  g.connect(actx.destination);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain || 0.16, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + (dur || 1.15));
  o1.start(t0); o2.start(t0);
  o1.stop(t0 + (dur || 1.15) + 0.05);
  o2.stop(t0 + (dur || 1.15) + 0.05);
}

function sfxCollect(n) {
  audioInit();
  if (!actx || muted) return;
  const base = 784 * Math.pow(2, n / 12);
  bell(base, actx.currentTime, 1.15, 0.15);
  bell(base * 1.5, actx.currentTime + 0.085, 0.95, 0.1);
}

function sfxStep() {
  if (!actx || muted || !noiseBuf) return;
  const t0 = actx.currentTime;
  const src = actx.createBufferSource();
  src.buffer = noiseBuf;
  const bp = actx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1500 + Math.random() * 900;
  bp.Q.value = 0.9;
  const g = actx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.05, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
  src.connect(bp); bp.connect(g); g.connect(actx.destination);
  src.start(t0);
  src.stop(t0 + 0.13);
}

function sfxJump() {
  if (!actx || muted) return;
  const t0 = actx.currentTime;
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(320, t0);
  o.frequency.exponentialRampToValueAtTime(680, t0 + 0.16);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
  o.connect(g); g.connect(actx.destination);
  o.start(t0); o.stop(t0 + 0.24);
}

/* 공중제비 : 바람을 가르는 휘익 */
function sfxFlip() {
  if (!actx || muted || !noiseBuf) return;
  const t0 = actx.currentTime;
  const src = actx.createBufferSource();
  src.buffer = noiseBuf;
  const bp = actx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 2.2;
  bp.frequency.setValueAtTime(420, t0);
  bp.frequency.exponentialRampToValueAtTime(2400, t0 + 0.26);
  bp.frequency.exponentialRampToValueAtTime(700, t0 + 0.6);
  const g = actx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
  src.connect(bp); bp.connect(g); g.connect(actx.destination);
  src.start(t0); src.stop(t0 + 0.66);
}

function sfxIgnite() {
  audioInit();
  if (!actx || muted) return;
  const t0 = actx.currentTime;
  [392, 523, 659, 784].forEach((f, i) => bell(f, t0 + i * 0.09, 1.0, 0.1));
  const src = actx.createBufferSource();
  src.buffer = noiseBuf;
  const lp = actx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  const g = actx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.12);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.5);
  src.connect(lp); lp.connect(g); g.connect(actx.destination);
  src.start(t0); src.stop(t0 + 1.6);
}

function sfxFinale() {
  audioInit();
  if (!actx || muted) return;
  const t0 = actx.currentTime;
  const melody = [523, 659, 784, 1046, 1318];
  melody.forEach((f, i) => {
    bell(f, t0 + i * 0.13, 1.4, 0.13);
    bell(f / 2, t0 + i * 0.13, 1.0, 0.05);
  });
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
fox.root.position.copy(player.pos);
fox.root.rotation.y = player.facing;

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

  /* 점프(스페이스)를 0.6초 안에 두 번 누르면 앞구르기(공중제비) */
  const now = performance.now() / 1000;
  jumpState.taps = now - jumpState.lastTap < 0.6 ? jumpState.taps + 1 : 0;
  jumpState.lastTap = now;
  const wantFlip = jumpState.taps >= 1 && !flip.active;

  if (!player.onGround) {
    if (wantFlip) startFlip();
    return;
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
  fox.bob.rotation.x = 0;
}
document.getElementById('jump').addEventListener('pointerdown', (e) => { e.preventDefault(); doJump(); });

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (k === ' ') { if (!e.repeat) doJump(); return; }
  /* E : 가까이 있으면 소원 게시판 열기/닫기 */
  if (k === 'e' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (state === 'play' && board.near) { e.preventDefault(); openBoard(); return; }
    if (state === 'board') { e.preventDefault(); closeBoard(); return; }
  }
  if (k === 'escape' && state === 'board') { closeBoard(); return; }
  keys.add(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

/* camera drag */
let camYaw = 0;
let camPitch = 0.25;
const camDist = 9.6;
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
  camPitch = clamp(camPitch + dy * 0.0042, 0.06, 1.02);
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

  const fx = -Math.sin(camYaw);
  const fz = -Math.cos(camYaw);
  const rx = Math.cos(camYaw);
  const rz = -Math.sin(camYaw);
  let wx = fx * inputVec.y + rx * inputVec.x;
  let wz = fz * inputVec.y + rz * inputVec.x;
  const wl = Math.hypot(wx, wz);
  if (wl > 0.0001) { wx /= wl; wz /= wl; }

  const targetSpeed = player.moving ? MOVE_SPEED * Math.min(1, inLen) : 0;
  player.speed += (targetSpeed - player.speed) * Math.min(1, dt * 14);
  if (player.speed > 0.02 && wl > 0.0001) {
    player.pos.x += wx * player.speed * dt;
    player.pos.z += wz * player.speed * dt;
    const targetAngle = Math.atan2(wx, wz);
    player.facing = angleLerp(player.facing, targetAngle, Math.min(1, dt * 11));
  }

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

  if (player.moving && player.onGround) {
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

/* ---------------- fox animation ---------------- */
function updateFox(dt) {
  const moving = player.moving;
  const spd = clamp(player.speed / MOVE_SPEED, 0, 1);
  player.animT += dt * (moving ? 12.4 * (0.55 + spd * 0.55) : 2.2);

  const sw = Math.sin(player.animT);
  const air = !player.onGround;

  if (air) {
    fox.legL.rotation.x = lerp(fox.legL.rotation.x, -0.55, dt * 10);
    fox.legR.rotation.x = lerp(fox.legR.rotation.x, 0.35, dt * 10);
    fox.armL.rotation.x = lerp(fox.armL.rotation.x, -1.5, dt * 10);
    fox.armR.rotation.x = lerp(fox.armR.rotation.x, -1.5, dt * 10);
    fox.bob.position.y = 0;
  } else if (moving) {
    fox.legL.rotation.x = sw * 0.8 * spd;
    fox.legR.rotation.x = -sw * 0.8 * spd;
    fox.armL.rotation.x = -sw * 0.66 * spd;
    fox.armR.rotation.x = sw * 0.66 * spd;
    fox.bob.position.y = Math.abs(Math.sin(player.animT)) * 0.065 * spd;
  } else {
    fox.legL.rotation.x = lerp(fox.legL.rotation.x, 0, dt * 8);
    fox.legR.rotation.x = lerp(fox.legR.rotation.x, 0, dt * 8);
    fox.armL.rotation.x = lerp(fox.armL.rotation.x, Math.sin(player.animT) * 0.05, dt * 6);
    fox.armR.rotation.x = lerp(fox.armR.rotation.x, -Math.sin(player.animT) * 0.05, dt * 6);
    fox.bob.position.y = Math.sin(player.animT) * 0.014;
  }

  fox.tail.rotation.y = Math.sin(player.animT * 0.62) * 0.22;
  fox.tail.rotation.x = Math.sin(player.animT * 0.45) * 0.08 + (air ? 0.2 : 0);
  fox.scarfTail.rotation.x = Math.sin(player.animT * 0.9) * 0.22 - (moving ? 0.28 : 0) - (air ? 0.3 : 0);
  fox.head.rotation.z = Math.sin(player.animT * 0.5) * 0.035;
  fox.head.rotation.x = air ? -0.12 : Math.sin(player.animT * 0.42) * 0.02;

  /* 등불을 바라보며 두 손 흔들기 */
  if (cine.cheer) {
    const w = Math.sin(cine.t * 8.4);
    fox.armR.rotation.x = -2.42 + w * 0.26;
    fox.armL.rotation.x = -2.22 - w * 0.26;
    fox.armR.rotation.z = -0.18 - Math.abs(w) * 0.3;
    fox.armL.rotation.z = 0.18 + Math.abs(w) * 0.3;
    fox.head.rotation.x = -0.32 + Math.sin(cine.t * 2.4) * 0.05;
    fox.tail.rotation.y = Math.sin(cine.t * 3.4) * 0.34;
  }

  /* 공중제비 : 몸을 앞으로 한 바퀴 */
  if (flip.active) {
    flip.t += dt;
    const fk = clamp(flip.t / flip.dur, 0, 1);
    fox.bob.rotation.x = -Math.PI * 2 * smooth(fk);
    fox.bob.position.y += Math.sin(fk * Math.PI) * 0.22;
    fox.armL.rotation.x = -2.1;
    fox.armR.rotation.x = -2.1;
    fox.legL.rotation.x = -0.7;
    fox.legR.rotation.x = -0.5;
    if (Math.random() < dt * 46) {
      sparks.spawn(
        player.pos.x + rndRange(-0.32, 0.32), player.pos.y + rndRange(0.4, 1.35), player.pos.z + rndRange(-0.32, 0.32),
        rndRange(-0.7, 0.7), rndRange(-0.1, 0.7), rndRange(-0.7, 0.7),
        rndRange(0.4, 0.85), rndRange(0.08, 0.17), 0xfff0c4, -0.5, 0.9
      );
    }
    if (fk >= 1 || (player.onGround && flip.t > 0.16)) endFlip();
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
      fox.head.rotation.z += env * 0.44;
      fox.head.rotation.y = -env * 0.22;
    } else if (idle.action === 'tail') {
      fox.tail.rotation.y += Math.sin(ik * Math.PI * 4) * 0.52 * env;
      fox.scarfTail.rotation.x -= env * 0.12;
    } else if (idle.action === 'look') {
      fox.head.rotation.y = env * 0.62;
      fox.head.rotation.z += -env * 0.06;
    } else if (idle.action === 'hop') {
      fox.bob.position.y += env * 0.075;
      fox.scarfTail.rotation.x -= env * 0.26;
    }
    if (ik >= 1) {
      idle.action = null;
      idle.time = 0;
      fox.head.rotation.y = 0;
    }
  }

  fox.root.position.set(player.pos.x, player.pos.y, player.pos.z);
  fox.root.rotation.y = player.facing;
}

/* ---------------- camera ---------------- */
const camPos = new THREE.Vector3(START_X + Math.sin(0) * camDist, floorAt(START_X, START_Z) + 4, START_Z + camDist);
function updateCamera(dt) {
  /* 등불이 떠오를 때 : 여우와 등불을 함께 담는 시네마틱 앵글 */
  if (cine.active) {
    const lant = wishLantern.group.position;
    const foxPt = new THREE.Vector3(player.pos.x, player.pos.y + 1.32, player.pos.z);
    const k = clamp(cine.t / cine.dur, 0, 1);
    const look = foxPt.clone().lerp(lant, smooth(k) * 0.58);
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
  const off = new THREE.Vector3(
    Math.sin(camYaw) * Math.cos(camPitch),
    Math.sin(camPitch),
    Math.cos(camYaw) * Math.cos(camPitch)
  ).multiplyScalar(camDist);
  const desired = tgt.clone().add(off);
  const minY = groundHeight(desired.x, desired.z) + 1.45;
  if (desired.y < minY) desired.y = minY;
  const k = 1 - Math.exp(-dt * (state === 'intro' ? 2.6 : 10));
  camPos.lerp(desired, k);
  camera.position.copy(camPos);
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
  iceMat.uniforms.uTime.value = t;
  iceMat.uniforms.uNight.value = nightLevel;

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
function updateCampfire(dt, t) {
  const target = collectedCount >= 5 ? (cine.active ? 1.05 : 1.55) : 0.85;
  flameLevel += (target - flameLevel) * Math.min(1, dt * 1.4);
  const flick = 1 + Math.sin(t * 11.3) * 0.06 + Math.sin(t * 7.1) * 0.05;
  flameGroup.scale.set(flameLevel * flick, flameLevel * (1 + Math.sin(t * 9.4) * 0.09), flameLevel * flick);
  flameGroup.rotation.y = t * 0.6;
  campLight.intensity = (collectedCount >= 5 ? (cine.active ? 17 : 26) : 11) * (0.9 + Math.sin(t * 12.1) * 0.1);
  if (collectedCount >= 5 && Math.random() < dt * 22) {
    sparks.spawn(
      CAMP_X + rndRange(-0.5, 0.5), groundHeight(CAMP_X, CAMP_Z) + rndRange(0.4, 1.4), CAMP_Z + rndRange(-0.5, 0.5),
      rndRange(-0.3, 0.3), rndRange(1.1, 2.4), rndRange(-0.3, 0.3),
      rndRange(0.8, 1.8), rndRange(0.07, 0.16), 0xffb761, 0.5, 0.95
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
const DEFAULT_WISH = '올 겨울, 원하는 모든 일이 이루어지길';
let endingStarted = false;

const dayTint = {
  top: new THREE.Color(0x4f7fb8), mid: new THREE.Color(0xa9c9e9), bot: new THREE.Color(0xffe2bf),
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
  player.moving = false;
  player.speed = 0;
  player.facing = Math.atan2(CAMP_X - player.pos.x, CAMP_Z - player.pos.z);
  camYaw = player.facing + Math.PI;
  camPitch = 0.26;
  elWishInput.value = '';
  elWishCount.textContent = '0/40';
  document.querySelectorAll('#wishChips .chip').forEach((c) => c.classList.remove('on'));
  elWishOverlay.hidden = false;
  /* 키보드가 있는 기기에서만 입력창에 바로 포커스(터치 기기는 키보드가 불쑥 뜨는 걸 피함) */
  trapOpen(elWishOverlay, window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches ? elWishInput : null);
  document.getElementById('app').classList.add('cinema');
  hideBubble();
  sfxIgnite();
  showToast('모닥불에 도착했어요 · 소원을 적어 보세요', 2600);
}

function currentWish() {
  const v = (elWishInput.value || '').replace(/\s+/g, ' ').trim();
  return (v || DEFAULT_WISH).slice(0, 40);
}

/* 등불 날리기 시작 */
function startWishFlight() {
  if (state !== 'wish') return;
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

  /* 여우 옆에서 시작해 여우가 올려다보는 구도 */
  cine.yaw = player.facing + Math.PI + 0.62;
  camYaw = cine.yaw;
  camPitch = 0.17;
  const fx = Math.sin(player.facing), fz = Math.cos(player.facing);
  cine.start.set(player.pos.x + fx * 0.95, player.pos.y + 1.15, player.pos.z + fz * 0.95);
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

  /* 여우가 꽃잖게 껑충 */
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
  document.getElementById('cardImg').src = cardDataUrl;
  document.getElementById('cardOverlay').hidden = false;
  document.getElementById('cardEyebrow').textContent = 'GAME CLEAR ★ WINTER';
}

/* ---------------- wish card (canvas 1080×1350) : 게임 클리어 증명서 ---------------- */
const cardCanvas = document.createElement('canvas');
cardCanvas.width = 1080;
cardCanvas.height = 1350;
let cardDataUrl = '';

const INK = '#24201E';
const PAPER = '#FFF9EC';
const PAPER_2 = '#FBEED2';
const GREEN = '#2E8B57';
const ORANGE = '#F06438';
const YELLOW = '#FFC94A';

function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function spacedText(g, text, cx, y, spacing) {
  const chars = text.split('');
  let total = 0;
  chars.forEach((c) => { total += g.measureText(c).width + spacing; });
  total -= spacing;
  let x = cx - total / 2;
  chars.forEach((c) => {
    g.fillText(c, x, y);
    x += g.measureText(c).width + spacing;
  });
}

/* 낱말 우선 줄바꿈 (한국어 띄어쓰기 존중) */
function wrapWords(g, text, maxW) {
  const lines = [];
  let line = '';
  const flush = () => { if (line.trim()) lines.push(line.trim()); line = ''; };
  const words = String(text).split(/\s+/).filter(Boolean);
  for (const word of words) {
    const cand = line ? line + ' ' + word : word;
    if (g.measureText(cand).width <= maxW) { line = cand; continue; }
    if (line) flush();
    if (g.measureText(word).width <= maxW) { line = word; continue; }
    for (const ch of word) {
      if (line && g.measureText(line + ch).width > maxW) { lines.push(line); line = ''; }
      line += ch;
    }
  }
  flush();
  return lines;
}

/* 줄 수는 그대로 두고 가장 좁은 폭으로 다시 나누기 → 마지막 줄에 한 글자만 남는 현상 방지 */
function wrapBalanced(g, text, maxW) {
  const greedy = wrapWords(g, text, maxW);
  const target = greedy.length;
  if (target < 2) return greedy;
  let lo = maxW * 0.42, hi = maxW, best = greedy;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const ls = wrapWords(g, text, mid);
    if (ls.length <= target) { best = ls; hi = mid; } else { lo = mid; }
  }
  for (let guard = 0; guard < 8; guard++) {
    const last = best[best.length - 1];
    const prev = best[best.length - 2];
    if (!prev || prev.length <= 3) break;
    if (g.measureText(last).width >= maxW * 0.34) break;
    const ch = prev.slice(-1);
    const nextLast = (ch + last).trim();
    if (g.measureText(nextLast).width > maxW) break;
    best[best.length - 2] = prev.slice(0, -1).trim();
    best[best.length - 1] = nextLast;
  }
  return best.filter((l) => l.length > 0);
}

function lanternBodyPath(g) {
  g.beginPath();
  g.moveTo(-92, -100);
  g.bezierCurveTo(-138, -28, -128, 62, 0, 100);
  g.bezierCurveTo(128, 62, 138, -28, 92, -100);
  g.bezierCurveTo(34, -122, -34, -122, -92, -100);
  g.closePath();
}

/* 카드 속 소원 등불 : 굵은 먹선의 게임 아이콘 */
function drawLanternArt(g, cx, cy, s) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);

  /* 빛무리 (동심원) */
  g.fillStyle = 'rgba(255,201,74,.22)';
  g.beginPath(); g.arc(0, 4, 246, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,201,74,.3)';
  g.beginPath(); g.arc(0, 4, 178, 0, 7); g.fill();

  /* 매다는 줄 · 고리 */
  g.strokeStyle = INK;
  g.lineWidth = 7;
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, -134); g.lineTo(0, -196); g.stroke();
  g.beginPath(); g.arc(0, -122, 18, Math.PI * 0.12, Math.PI * 0.88, true); g.stroke();

  /* 뚜껑 */
  function cap(y, w1, w2, h, fill) {
    g.beginPath();
    g.moveTo(-w1, y); g.lineTo(-w2, y + h); g.lineTo(w2, y + h); g.lineTo(w1, y);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = INK; g.lineWidth = 7; g.lineJoin = 'round';
    g.stroke();
  }
  cap(-150, 32, 48, 24, '#F2A03C');
  cap(96, 48, 32, 24, '#F2A03C');

  /* 몸통 */
  lanternBodyPath(g);
  g.fillStyle = YELLOW;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 8;
  g.lineJoin = 'round';
  g.stroke();

  /* 몸통 안쪽 불빛 */
  g.save();
  lanternBodyPath(g);
  g.clip();
  g.fillStyle = '#FFF1C6';
  g.beginPath(); g.ellipse(0, 8, 92, 108, 0, 0, 7); g.fill();
  /* 촛불 */
  g.beginPath();
  g.moveTo(0, -40);
  g.bezierCurveTo(26, -8, 30, 24, 0, 44);
  g.bezierCurveTo(-30, 24, -26, -8, 0, -40);
  g.closePath();
  g.fillStyle = '#FFFDF4';
  g.fill();
  g.strokeStyle = INK; g.lineWidth = 5; g.stroke();
  g.restore();

  /* 가로 테 */
  g.strokeStyle = INK;
  g.lineWidth = 6;
  [[-64, 88], [0, 102], [64, 86]].forEach(([y, w]) => {
    g.beginPath();
    g.ellipse(0, y, w, 12, 0, 0.06, Math.PI - 0.06);
    g.stroke();
  });

  /* 아래 술 */
  g.strokeStyle = INK; g.lineWidth = 6;
  g.beginPath(); g.moveTo(0, 120); g.lineTo(0, 146); g.stroke();
  g.beginPath();
  g.moveTo(-16, 144); g.lineTo(16, 144); g.lineTo(7, 182); g.lineTo(-7, 182);
  g.closePath();
  g.fillStyle = ORANGE;
  g.fill();
  g.lineWidth = 6;
  g.stroke();

  /* 반짝임 */
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.5;
    const r = 190 + (i % 3) * 26;
    const x = Math.cos(a) * r, y = 6 + Math.sin(a) * r * 0.86;
    g.fillStyle = i % 2 ? ORANGE : GREEN;
    g.fillRect(x - 4, y - 4, 8, 8);
  }
  g.restore();
}

function buildWishCard(text) {
  const wish = (text || DEFAULT_WISH).slice(0, 40);
  const g = cardCanvas.getContext('2d');
  const W = 1080, H = 1350;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'center';

  /* 종이 */
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);

  /* 종이 눈금 점 */
  g.fillStyle = 'rgba(36,32,30,.055)';
  for (let y = 40; y < H; y += 34) {
    for (let x = 40; x < W; x += 34) {
      g.fillRect(x, y, 2.4, 2.4);
    }
  }

  /* 이중 테두리 */
  g.strokeStyle = INK;
  g.lineWidth = 14;
  g.lineJoin = 'round';
  rr(g, 28, 28, W - 56, H - 56, 26);
  g.stroke();
  g.lineWidth = 4;
  rr(g, 58, 58, W - 116, H - 116, 16);
  g.stroke();

  /* 상단 타이틀 바 */
  g.fillStyle = INK;
  rr(g, 78, 66, W - 156, 116, 14);
  g.fill();
  g.fillStyle = PAPER;
  g.font = '900 46px "Galmuri11","Noto Sans KR",sans-serif';
  g.textAlign = 'left';
  g.fillText('소원 등불', 108, 145);
  g.textAlign = 'right';
  g.fillStyle = YELLOW;
  g.font = '900 30px "Galmuri11","Noto Sans KR",sans-serif';
  g.fillText('★ WINTER', W - 108, 142);

  /* 부제 */
  g.textAlign = 'center';
  g.fillStyle = ORANGE;
  g.font = '900 26px "Galmuri11","Noto Sans KR",sans-serif';
  spacedText(g, 'GAME CLEAR · 소원 카드', W / 2, 236, 5);

  /* 등불 */
  drawLanternArt(g, W / 2, 486, 1.0);

  /* 소원 박스 */
  g.fillStyle = PAPER_2;
  rr(g, 104, 764, W - 208, 268, 22);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 8;
  g.stroke();

  /* MY WISH 탭 */
  g.fillStyle = GREEN;
  rr(g, 132, 738, 208, 52, 12);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 7;
  g.stroke();
  g.fillStyle = PAPER;
  g.font = '900 26px "Galmuri11","Noto Sans KR",sans-serif';
  g.textAlign = 'left';
  g.fillText('MY WISH', 158, 774);

  /* 소원 문구 : 줄 수를 확정한 뒤 가장 균형 잡힌 폭으로 다시 나눔 */
  const WISH_W = 748;
  let size = 56;
  let lines = [];
  for (const fs of [56, 52, 47, 43, 40]) {
    size = fs;
    g.font = '900 ' + fs + 'px "Galmuri11","Noto Sans KR",sans-serif';
    lines = wrapBalanced(g, wish, WISH_W);
    if (lines.length <= 3) break;
  }
  /* 3줄은 위쪽 MY WISH 탭과 붙지 않게 한 단계 작게 */
  if (lines.length >= 3) {
    for (const fs of [49, 45, 41]) {
      g.font = '900 ' + fs + 'px "Galmuri11","Noto Sans KR",sans-serif';
      const ls = wrapBalanced(g, wish, WISH_W);
      if (ls.length <= 3) { size = fs; lines = ls; break; }
    }
  }
  if (lines.length > 3) {
    lines = lines.slice(0, 3);
    lines[2] = lines[2].slice(0, Math.max(1, lines[2].length - 1)) + '…';
  }
  const lh = Math.round(size * 1.42);
  const centerY = lines.length >= 3 ? 916 : 898;
  const top = centerY - ((lines.length - 1) * lh) / 2;
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.font = '900 ' + size + 'px "Galmuri11","Noto Sans KR",sans-serif';
  lines.forEach((l, i) => g.fillText(l, W / 2, top + i * lh));

  /* 왼쪽 안내 */
  g.textAlign = 'left';
  g.fillStyle = 'rgba(36,32,30,.72)';
  g.font = '700 24px "Galmuri11","Noto Sans KR",sans-serif';
  g.fillText('정상 모닥불에서', 118, 1102);
  g.fillText('여우와 함께 띄웠어요', 118, 1140);

  /* 스탬프 도장 */
  g.save();
  g.translate(842, 1104);
  g.rotate(-0.22);
  g.strokeStyle = ORANGE;
  g.lineWidth = 9;
  g.beginPath(); g.arc(0, 0, 108, 0, 7); g.stroke();
  g.lineWidth = 4;
  g.beginPath(); g.arc(0, 0, 90, 0, 7); g.stroke();
  g.fillStyle = ORANGE;
  g.textAlign = 'center';
  g.font = '900 30px "Galmuri11","Noto Sans KR",sans-serif';
  g.fillText('WISH', 0, -34);
  g.fillText('CLEAR', 0, 4);
  g.font = '900 26px "Galmuri11","Noto Sans KR",sans-serif';
  g.fillText('★ WINTER ★', 0, 46);
  g.restore();

  /* 하단 */
  const d = new Date();
  const dateStr = d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
  g.textAlign = 'center';
  g.fillStyle = 'rgba(36,32,30,.4)';
  g.font = '700 19px "Galmuri11","Noto Sans KR",sans-serif';
  g.fillText('wish-lantern · 27lia.github.io/wish-lantern · ' + dateStr, W / 2, 1246);

  cardDataUrl = cardCanvas.toDataURL('image/jpeg', 0.93);
  return cardDataUrl;
}

/* ---------------- share / save ---------------- */
const CARD_FILE = 'wish-lantern-card.jpg';
const SHARE_URL = 'https://27lia.github.io/wish-lantern/';

function dataUrlToBlob(dataUrl) {
  const parts = dataUrl.split(',');
  const mime = parts[0].match(/:(.*?);/)[1];
  const bin = atob(parts[1]);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function isIOS() {
  const ua = navigator.userAgent || '';
  return /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function openPreview() {
  document.getElementById('pvImg').src = cardDataUrl;
  document.getElementById('pvDl').href = cardDataUrl;
  document.getElementById('preview').hidden = false;
}

/* 화면 위 어느 덮개가 떠 있어도 보이는 안내 */
const elCardToast = document.getElementById('cardToast');
let cardToastTimer = 0;
function showCardToast(msg, ms) {
  elCardToast.textContent = msg;
  elCardToast.classList.add('show');
  clearTimeout(cardToastTimer);
  cardToastTimer = setTimeout(() => elCardToast.classList.remove('show'), ms || 2200);
}
function toastAnywhere(msg, ms) {
  if (!document.getElementById('cardOverlay').hidden || !document.getElementById('preview').hidden) showCardToast(msg, ms);
  else showToast(msg, ms);
}

/* ① 사진 저장 : <a download> + iOS는 길게 눌러 저장 안내 모달 */
function downloadCardFile() {
  try {
    const a = document.createElement('a');
    a.href = cardDataUrl;
    a.download = CARD_FILE;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  } catch (err) {
    return false;
  }
}

document.getElementById('saveBtn').addEventListener('click', () => {
  if (!cardDataUrl) return;
  if (isIOS()) {
    /* iOS Safari는 <a download>가 막혀서 카드를 크게 열고 길게 눌러 저장하는 길을 바로 보여 줍니다 */
    document.getElementById('pvGuide').innerHTML = '카드를 <b>길게 눌러</b> ‘사진에 저장’을 눌러 주세요.';
    openPreview();
    showCardToast('카드를 길게 눌러 사진에 저장해요', 2600);
    return;
  }
  const ok = downloadCardFile();
  if (ok) showCardToast('사진 폴더에 저장했어요', 2400);
  else {
    openPreview();
    showCardToast('카드를 길게 눌러 저장해요', 2400);
  }
});

/* ② 친구에게 공유 : 파일 공유 → 링크/문구 공유 → 링크 복사 */
async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (err) {
    return false;
  }
}

document.getElementById('shareBtn').addEventListener('click', async () => {
  if (!cardDataUrl) return;
  const text = wishText ? '내 소원: ' + wishText : '소원 등불에서 소원을 띄웠어요';
  let file = null;
  try { file = new File([dataUrlToBlob(cardDataUrl)], CARD_FILE, { type: 'image/jpeg' }); } catch (err) { file = null; }

  if (navigator.share) {
    try {
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: '나의 소원 등불', text, url: SHARE_URL });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      await navigator.share({ title: '나의 소원 등불', text, url: SHARE_URL });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  const ok = await copyText(text + '\n' + SHARE_URL);
  if (ok) showCardToast('링크를 복사했어요 · 친구에게 붙여넣기', 2800);
  else {
    openPreview();
    showCardToast('카드를 길게 눌러 공유해 주세요', 2800);
  }
});

document.getElementById('pvClose').addEventListener('click', () => {
  document.getElementById('preview').hidden = true;
});
document.getElementById('pvDl').addEventListener('click', () => {
  setTimeout(() => { document.getElementById('preview').hidden = true; }, 700);
});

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

elLanternBadge.addEventListener('click', () => {
  audioInit();
  showSkyWish(skyField.random());
});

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
  camYaw = 0;
  camPitch = 0.30;
  camPos.set(START_X, floorAt(START_X, START_Z) + 4.2, START_Z + camDist);
  endingStarted = false;
  flameLevel = 0.6;
  document.getElementById('cardOverlay').hidden = true;
  document.getElementById('preview').hidden = true;
  document.getElementById('wishOverlay').hidden = true;
  document.getElementById('boardOverlay').hidden = true;
  board.open = false;
  board.near = false;
  elBoardPrompt.classList.remove('show');
  document.getElementById('app').classList.remove('nearboard');
  document.getElementById('app').classList.remove('cinema');
  wishText = '';
  cardDataUrl = '';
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

/* ---------------- 배경음악 (BGM) ----------------
   브라우저 자동재생 정책 때문에 '게임 시작' 클릭(첫 사용자 제스처) 순간에 재생을 시작한다.
   사운드 토글·탭 숨김과 연동: 음소거/숨김 → pause, 해제/복귀 → 이어서 재생. */
const BGM_SRC = './bgm-wish-lantern.mp3?v=20261216q';
const BGM_VOLUME = 0.3;
let bgm = null;
let bgmWanted = false;       /* 게임 시작 버튼을 누른 뒤 = BGM 재생 의도 있음 */

function bgmEnsure() {
  if (bgm) return bgm;
  try {
    bgm = new Audio(BGM_SRC);
    bgm.loop = true;
    bgm.preload = 'auto';
    bgm.volume = BGM_VOLUME;
    bgm.addEventListener('error', () => { /* silent */ });
  } catch (e) { bgm = null; }
  return bgm;
}
function bgmPlay() {
  if (!bgmWanted || muted || pageHidden) return;
  const a = bgmEnsure();
  if (!a) return;
  try {
    a.volume = BGM_VOLUME;
    const p = a.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (e) { /* silent */ }
}
function bgmPause() {
  if (!bgm) return;
  try { bgm.pause(); } catch (e) { /* silent */ }
}
function bgmStart() {        /* 게임 시작(첫 사용자 제스처)에서만 호출 */
  bgmWanted = true;
  bgmPlay();
}

const soundBtn = document.getElementById('soundBtn');
soundBtn.addEventListener('click', () => {
  muted = !muted;
  document.getElementById('sndOn').hidden = muted;
  document.getElementById('sndOff').hidden = !muted;
  if (!muted) { audioInit(); bgmPlay(); showToast('소리를 켰어요'); }
  else { bgmPause(); showToast('소리를 껐어요'); }
});

document.getElementById('startBtn').addEventListener('click', () => {
  audioInit();
  bgmStart();
  document.getElementById('app').classList.add('playing');
  const intro = document.getElementById('intro');
  intro.style.opacity = '0';
  setTimeout(() => { intro.hidden = true; }, 520);
  state = 'play';
  player.facing = Math.PI;
  camYaw = 0;
  showToast('불빛 5개를 모아 보세요');
});

/* ---------------- wish input UI ---------------- */
function syncWishCount() {
  elWishCount.textContent = elWishInput.value.length + '/40';
  document.querySelectorAll('#wishChips .chip').forEach((c) => {
    c.classList.toggle('on', c.dataset.wish === elWishInput.value.trim());
  });
}
elWishInput.addEventListener('input', syncWishCount);
elWishInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); elWishInput.blur(); startWishFlight(); }
});
document.querySelectorAll('#wishChips .chip').forEach((c) => {
  c.addEventListener('click', () => {
    elWishInput.value = c.dataset.wish;
    syncWishCount();
  });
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
  try {
    if (actx && actx.state === 'running') { actx.suspend(); audioSuspendedByHide = true; }
  } catch (e) { /* silent */ }
  bgmPause();                             /* 탭 숨김 → BGM 정지(bgmWanted 유지) */
}
function onPageShow() {
  if (!pageHidden) return;
  pageHidden = false;
  const away = performance.now() - hiddenAt;
  clock.getDelta();                       /* 숨겨 있던 시간이 dt로 들어가지 않게 버림 */
  perfWarm = 60; perfAcc = 0; perfN = 0;   /* 복귀 직후 프레임은 품질 판단에서 제외 */
  if (cine.active && !cine.done) cine.t0 += away;   /* 엔딩 연출은 멈춘 지점에서 이어서 */
  try {
    if (actx && audioSuspendedByHide && !muted) actx.resume();
  } catch (e) { /* silent */ }
  audioSuspendedByHide = false;
  bgmPlay();                              /* 복귀 시 음소거가 아니면 BGM 재개 */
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
  updateFox(dt);
  updateBoardProximity();
  updateCine(dt, t);
  updateCamera(dt);
  updateItems(dt, t);
  updateCampfire(dt, t);
  updateAmbient(dt, t);
  updateBubbles(dt);
  updateSnow(dt);
  puffs.update(dt);
  sparks.update(dt);
  fireworks.update(dt);
  updateFootprints(dt);
  updateCompass();

  if (state === 'play' && collectedCount >= 5) {
    const d = Math.hypot(player.pos.x - CAMP_X, player.pos.z - CAMP_Z);
    if (d < 3.8) openWish();
  }

  sun.position.set(player.pos.x + 26, player.pos.y + 42, player.pos.z + 22);
  sun.target.position.set(player.pos.x, player.pos.y, player.pos.z);
  sun.target.updateMatrixWorld();
  sky.position.copy(camera.position);

  renderer.render(scene, camera);
}

/* ---------------- boot ---------------- */
updateHUD();
state = 'intro';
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
  get muted() { return muted; },
  bgm: () => (bgm ? {
    paused: bgm.paused, muted: bgm.muted, volume: bgm.volume, loop: bgm.loop, ended: bgm.ended,
    currentTime: bgm.currentTime, duration: bgm.duration, readyState: bgm.readyState, src: bgm.src
  } : null),
  bgmSeek(t) { if (bgm) bgm.currentTime = t; },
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
  startWishFlight,
  lantern: wishLantern.group,
  cine,
  wish: () => wishText,
  buildCard: buildWishCard,
  card: () => cardDataUrl,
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
  bubbleText: () => (document.getElementById('bubble').classList.contains('show') ? document.getElementById('bubbleText').textContent : '')
};
