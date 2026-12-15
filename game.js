
/* =========================================================
   소원 등불 · wish-lantern
   Three.js 3D winter village walking mini-game
   ========================================================= */

const SOURCES = [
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
function groundHeight(x, z) {
  let h = Math.sin(x * 0.052) * 1.15 + Math.cos(z * 0.061) * 0.95 + Math.sin(x * 0.13 + z * 0.11) * 0.45;   
  h += Math.sin(x * 0.31 + 1.7) * Math.cos(z * 0.27 + 0.6) * 0.16;
  const t = clamp((-z - 36) / 26, 0, 1);
  h += easeInOut(t) * 7.4;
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
const START_Z = 38;
const START_X = pathX(START_Z);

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

/* ---------------- renderer / scene ---------------- */
const canvas = document.getElementById('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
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

/* ---------------- path fences ---------------- */
{
  const posts = [];
  for (let z = 42; z > -58; z -= 3.1) {
    if (Math.abs(z - BZ) < 6.4) continue;
    const cx = pathX(z);
    [-1, 1].forEach((side) => {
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
{
  const g = new THREE.Group();
  g.position.set(CABIN_X, groundHeight(CABIN_X, CABIN_Z), CABIN_Z);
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
  scene.add(g);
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
  const sx = pathX(33) + 4.8, sz = 33;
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
const footGeo = new THREE.PlaneGeometry(0.4, 0.4);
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
  if (!player.onGround) return;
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
}
document.getElementById('jump').addEventListener('pointerdown', (e) => { e.preventDefault(); doJump(); });

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (k === ' ') { if (!e.repeat) doJump(); return; }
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
  try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging || e.pointerId !== dragId) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  camYaw -= dx * 0.0072;
  camPitch = clamp(camPitch + dy * 0.0042, 0.06, 1.02);
});
function endDrag() { dragging = false; dragId = null; }
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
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

  const targetSpeed = player.moving ? 3.6 * Math.min(1, inLen) : 0;
  player.speed += (targetSpeed - player.speed) * Math.min(1, dt * 9);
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
    if (player.stepTimer > 0.29) {
      player.stepTimer = 0;
      sfxStep();
      const side = Math.sin(player.animT) > 0 ? 1 : -1;
      const ox = Math.cos(player.facing) * 0.16 * side;
      const oz = -Math.sin(player.facing) * 0.16 * side;
      for (let i = 0; i < 4; i++) {
        puffs.spawn(player.pos.x + ox + rndRange(-0.1, 0.1), player.pos.y + 0.05, player.pos.z + oz + rndRange(-0.1, 0.1),
          rndRange(-0.5, 0.5), rndRange(0.25, 0.75), rndRange(-0.5, 0.5), rndRange(0.3, 0.6), rndRange(0.1, 0.2), 0xfdfdff, -1.1, 0.7);
      }
      addFoot(player.pos.x + ox * 0.8, player.pos.z + oz * 0.8);
    }
  } else {
    player.stepTimer = 0.24;
  }
  if (state === 'play') player.playTime += dt;
}

/* ---------------- fox animation ---------------- */
function updateFox(dt) {
  const moving = player.moving;
  const spd = clamp(player.speed / 3.6, 0, 1);
  player.animT += dt * (moving ? 8.8 * (0.55 + spd * 0.55) : 2.2);

  const sw = Math.sin(player.animT);
  const air = !player.onGround;

  if (air) {
    fox.legL.rotation.x = lerp(fox.legL.rotation.x, -0.55, dt * 10);
    fox.legR.rotation.x = lerp(fox.legR.rotation.x, 0.35, dt * 10);
    fox.armL.rotation.x = lerp(fox.armL.rotation.x, -1.5, dt * 10);
    fox.armR.rotation.x = lerp(fox.armR.rotation.x, -1.5, dt * 10);
    fox.bob.position.y = 0;
  } else if (moving) {
    fox.legL.rotation.x = sw * 0.72 * spd;
    fox.legR.rotation.x = -sw * 0.72 * spd;
    fox.armL.rotation.x = -sw * 0.58 * spd;
    fox.armR.rotation.x = sw * 0.58 * spd;
    fox.bob.position.y = Math.abs(Math.sin(player.animT)) * 0.055 * spd;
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
function applyNight(n) {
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
  document.getElementById('app').classList.add('cinema');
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
  elWishOverlay.hidden = true;
  try { elWishInput.blur(); } catch (err) {}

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

/* 글자 단위 줄바꿈 */
function wrapChars(g, text, maxW) {
  const lines = [];
  let line = '';
  for (const ch of text) {
    if (ch === '\n') { lines.push(line); line = ''; continue; }
    const test = line + ch;
    if (g.measureText(test).width > maxW && line) { lines.push(line); line = ch; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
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

  /* 소원 문구 */
  let size = 56;
  let lines = [];
  for (const fs of [56, 50, 45, 40]) {
    size = fs;
    g.font = '900 ' + fs + 'px "Galmuri11","Noto Sans KR",sans-serif';
    lines = wrapChars(g, wish, 760);
    if (lines.length <= 3) break;
  }
  if (lines.length > 3) {
    lines = lines.slice(0, 3);
    lines[2] = lines[2].slice(0, Math.max(1, lines[2].length - 1)) + '…';
  }
  const lh = Math.round(size * 1.42);
  const top = 900 - ((lines.length - 1) * lh) / 2;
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
function dataUrlToBlob(dataUrl) {
  const parts = dataUrl.split(',');
  const mime = parts[0].match(/:(.*?);/)[1];
  const bin = atob(parts[1]);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function openPreview() {
  document.getElementById('pvImg').src = cardDataUrl;
  document.getElementById('pvDl').href = cardDataUrl;
  document.getElementById('preview').hidden = false;
}

document.getElementById('saveBtn').addEventListener('click', () => {
  if (!cardDataUrl) return;
  try {
    const blob = dataUrlToBlob(cardDataUrl);
    const file = new File([blob], 'wish-lantern-card.jpg', { type: 'image/jpeg' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({
        files: [file],
        title: '나의 소원 등불',
        text: '소원 등불 카드'
      }).catch(() => {});
      return;
    }
  } catch (err) { /* fall through */ }
  openPreview();
});

document.getElementById('pvClose').addEventListener('click', () => {
  document.getElementById('preview').hidden = true;
});
document.getElementById('pvDl').addEventListener('click', () => {
  setTimeout(() => { document.getElementById('preview').hidden = true; }, 700);
});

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

const soundBtn = document.getElementById('soundBtn');
soundBtn.addEventListener('click', () => {
  muted = !muted;
  document.getElementById('sndOn').hidden = muted;
  document.getElementById('sndOff').hidden = !muted;
  if (!muted) { audioInit(); showToast('소리를 켰어요'); }
  else showToast('소리를 껐어요');
});

document.getElementById('startBtn').addEventListener('click', () => {
  audioInit();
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
let perfAcc = 0, perfN = 0, perfDone = false;
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;

  /* one-time adaptive quality: slow device -> lighter render */
  if (!perfDone && state === 'play') {
    perfAcc += dt; perfN++;
    if (perfN === 80) {
      perfDone = true;
      if (perfAcc / perfN > 0.03) renderer.setPixelRatio(Math.min(DPR, 1.25));
    }
  }

  if (state === 'intro') {
    camYaw += dt * 0.14;
    player.animT += dt * 1.6;
  }

  updatePlayer(dt);
  updateFox(dt);
  updateCine(dt, t);
  updateCamera(dt);
  updateItems(dt, t);
  updateCampfire(dt, t);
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
  get camYaw() { return camYaw; },
  player, items,
  camp: { x: CAMP_X, z: CAMP_Z },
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
  reset: resetGame
};
