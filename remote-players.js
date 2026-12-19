/* =========================================================
   소원 등불 · 경량 실시간 멀티플레이 (remote-players.js)
   ---------------------------------------------------------
   Supabase Realtime 의 Presence + Broadcast 만 사용한다 (DB 테이블 변경·쓰기 없음).
   - 외부 CDN 없이 vendor/supabase-js.bundle.mjs (의존성 포함 단일 ESM) 를 동적 import
   - 채널 : wish-lantern-village-1 (공개 채널 하나로 안정 운영)
   - 내 위치·회전·이동 여부를 10Hz 로만 보내고, 멈추면 마지막 상태 한 번만 보낸다
   - 받은 위치는 lerp 로 부드럽게 보간하고, 이동 중이면 다리를 걷게 한다
   - 머리 위 이름표(양 #123) · 프리셋 리액션 말풍선 · 다른 사람이 띄운 등불 연출
   - 연결이 실패하거나 차단돼도 조용히 싱글플레이로 돌아간다 (예외를 밖으로 던지지 않음)
   ========================================================= */

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './lanterns.js?v=20261219i';
import { createSheep } from './sheep.js?v=20261219i';
import { COLORS, TASSELS, PATTERNS, makePaperTexture, getStyle } from './lantern-style.js?v=20261219i';
import { clamp, lerp, easeInOut, smooth } from './world.js?v=20261219i';

export const MP_CHANNEL = 'wish-lantern-village-1';
const VENDOR_URL = './vendor/supabase-js.bundle.mjs?v=20261219i';

const SEND_INTERVAL = 0.1;       /* 10Hz */
const REACT_SEC = 3.2;           /* 말풍선이 머리 위에 머무는 시간 */
const MAX_REMOTES = 24;
const NAME_H = 0.36;             /* 이름표 스프라이트 높이(월드 단위) */
const BUBBLE_H = 0.43;          /* 말풍선 스프라이트 높이 — 이름표와 같은 글자 크기가 되도록 (96px × 0.0045) */

const LABEL_FONT = '900 42px "Noto Sans KR","Noto Sans CJK KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
const BUBBLE_FONT = '900 42px "Noto Color Emoji","Apple Color Emoji","Noto Sans KR","Noto Sans CJK KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';

/* 자유 채팅 대신 고정 프리셋만 (욕설·도배 차단) */
export const REACTIONS = [
  { k: 'hi',   emoji: '👋', text: '안녕' },
  { k: 'wish', emoji: '🏮', text: '소원' },
  { k: 'cold', emoji: '❄️', text: '춥다' },
  { k: 'baa',  emoji: '🐑', text: '메에' }
];
const REACT_BY_KEY = new Map(REACTIONS.map((r) => [r.k, r]));
const COLOR_BY_ID = new Map(COLORS.map((c) => [c.id, c]));
const TASSEL_BY_ID = new Map(TASSELS.map((t) => [t.id, t]));
const PATTERN_IDS = new Set(PATTERNS.map((p) => p.id));

/* ---------------- small helpers ---------------- */
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const num = (v, lo, hi, dflt) => {
  v = Number(v);
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
};
function cleanName(n) {
  if (typeof n !== 'string') return '';
  return n.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16);
}
function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function roundRect(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.lineTo(x + w - rr, y);
  g.arcTo(x + w, y, x + w, y + rr, rr);
  g.lineTo(x + w, y + h - rr);
  g.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  g.lineTo(x + rr, y + h);
  g.arcTo(x, y + h, x, y + h - rr, rr);
  g.lineTo(x, y + rr);
  g.arcTo(x, y, x + rr, y, rr);
  g.closePath();
}

/* 닉네임 : 한글·영문·숫자·공백·_ 만, 8자까지 (링크·특수문자 차단) */
function cleanNick(s) {
  return String(s || '').replace(/[^0-9A-Za-z\u3131-\u318e\uac00-\ud7a3 _]/g, '').replace(/\s+/g, ' ').trim().slice(0, 8);
}

/* 양 이름 : 닉네임이 있으면 그것, 없으면 탭마다 고정된 '양 #123' (sessionStorage), 탭을 새로 열면 새 번호 */
function sheepName() {
  try {
    const nick = cleanNick(localStorage.getItem('wl_nick') || '');
    if (nick) return nick;
    let n = sessionStorage.getItem('wl_sheep_no');
    if (!n || !/^[0-9]{3}$/.test(n)) {
      n = String(100 + Math.floor(Math.random() * 900));
      sessionStorage.setItem('wl_sheep_no', n);
    }
    return '양 #' + n;
  } catch (e) {
    return '양 #' + (100 + Math.floor(Math.random() * 900));
  }
}

/* ---------------- canvas textures ---------------- */
function canvasTex(THREE, c) {
  const t = new THREE.CanvasTexture(c);
  if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}

function makeNameTexture(THREE, text) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = LABEL_FONT;
  const tw = Math.ceil(g.measureText(text).width);
  const w = Math.min(420, Math.max(140, tw + 58));
  const h = 80;
  c.width = w; c.height = h;
  g.font = LABEL_FONT;
  g.textBaseline = 'middle'; g.textAlign = 'center';
  roundRect(g, 5, 5, w - 10, h - 10, 24);
  g.fillStyle = '#FFF9EC'; g.fill();
  g.lineWidth = 7; g.strokeStyle = '#24201E'; g.stroke();
  g.fillStyle = '#24201E';
  g.fillText(text, w / 2, h / 2 + 2, w - 42);
  const tex = canvasTex(THREE, c);
  tex.userData = { w, h };
  return tex;
}

function makeBubbleTexture(THREE, text) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = BUBBLE_FONT;
  const tw = Math.ceil(g.measureText(text).width);
  const w = Math.min(260, Math.max(110, tw + 46));
  const h = 96;
  c.width = w; c.height = h;
  g.font = BUBBLE_FONT;
  g.textBaseline = 'middle'; g.textAlign = 'center';
  /* 말풍선 본체 (아래쪽에 꼬리) */
  roundRect(g, 5, 5, w - 10, h - 24, 24);
  g.fillStyle = '#FFF9EC'; g.fill();
  g.lineWidth = 7; g.strokeStyle = '#24201E'; g.stroke();
  /* 꼬리 : 먹색 삼각형 → 크림색 삼각형 */
  g.beginPath();
  g.moveTo(w / 2 - 14, h - 22); g.lineTo(w / 2 + 14, h - 22); g.lineTo(w / 2, h - 3);
  g.closePath(); g.fillStyle = '#24201E'; g.fill();
  g.beginPath();
  g.moveTo(w / 2 - 7, h - 22); g.lineTo(w / 2 + 7, h - 22); g.lineTo(w / 2, h - 11);
  g.closePath(); g.fillStyle = '#FFF9EC'; g.fill();
  g.fillStyle = '#24201E';
  g.fillText(text, w / 2, (h - 24) / 2 + 2, w - 34);
  const tex = canvasTex(THREE, c);
  tex.userData = { w, h };
  return tex;
}

function makeGlowTexture(THREE) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255,235,200,1)');
  rg.addColorStop(0.3, 'rgba(255,205,140,.55)');
  rg.addColorStop(1, 'rgba(255,180,105,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  return canvasTex(THREE, c);
}

/* ---------------- 방송 payload 풀기 ----------------
   supabase-js 버전에 따라 콜백 인자가 메시지 전체({type,event,payload})거나 안쪽 payload 일 수 있어 둘 다 받는다 */
function unwrap(arg) {
  if (!arg || typeof arg !== 'object') return null;
  if (arg.__wl === 1) return arg;
  if (arg.payload && typeof arg.payload === 'object' && arg.payload.__wl === 1) return arg.payload;
  return null;
}

/* 연결을 못 해도 게임은 그대로 (모든 호출이 무해한 빈 동작) */
function offlineApi() {
  return {
    update() {},
    react() {},
    shareLantern() {},
    sendWood() {},
    state() { return { connected: false, channel: MP_CHANNEL, online: 0, name: '', id: '', remotes: [], lanterns: 0, bubbles: '', stats: { sentPos: 0, sentReact: 0, sentLantern: 0, sentWood: 0, recv: 0 } }; },
    channelName: MP_CHANNEL
  };
}

/* =========================================================
   initMultiplayer({ THREE, scene, getLocal, localRoot, floorAt })
   ========================================================= */
export function initMultiplayer(opts) {
  opts = opts || {};
  const THREE = opts.THREE;
  const scene = opts.scene;
  const getLocal = typeof opts.getLocal === 'function' ? opts.getLocal : null;
  const localRoot = opts.localRoot || null;
  const floorAt = typeof opts.floorAt === 'function' ? opts.floorAt : null;
  if (!THREE || !scene || !getLocal) return offlineApi();

  const myId = 'wl' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  let myName = sheepName();
  /* 시작 화면에서 닉네임을 정하면 game.js 가 이 이벤트를 보낸다 */
  window.addEventListener('wl-nick', () => {
    myName = sheepName();
    try { if (channel && joined) channel.track({ id: myId, n: myName }); } catch (e) {}
  });

  let client = null, channel = null;
  let joined = false;
  let onlineIds = new Set();
  let prevIds = new Set();
  let onlineCount = 0;
  let forceSend = true;
  let dirty = true;
  let lastSendMs = 0;
  let prevSample = null;
  const stats = { sentPos: 0, sentReact: 0, sentLantern: 0, sentWood: 0, recv: 0 };

  const remotes = new Map();   /* id -> 원격 양 */
  const flying = [];           /* 다른 사람이 띄운 등불 연출 */
  const nameCache = new Map();
  const bubbleTexCache = new Map();
  let glowTex = null;

  /* ---------- 스프라이트(이름표 · 말풍선) ---------- */
  function getNameTex(name) {
    if (!nameCache.has(name)) nameCache.set(name, makeNameTexture(THREE, name));
    return nameCache.get(name);
  }
  function getBubbleTex(k) {
    if (!bubbleTexCache.has(k)) {
      const r = REACT_BY_KEY.get(k);
      bubbleTexCache.set(k, makeBubbleTexture(THREE, r.emoji + ' ' + r.text));
    }
    return bubbleTexCache.get(k);
  }
  function makeBubble() {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false }));
    sprite.visible = false;
    sprite.renderOrder = 31;
    return { sprite, startMs: 0, key: '' };
  }
  function popBubble(b, key) {
    const preset = REACT_BY_KEY.get(key);
    if (!preset || !b || !b.sprite) return;
    const tex = getBubbleTex(key);
    const ud = tex.userData || { w: 1, h: 1 };
    b.sprite.material.map = tex;
    b.sprite.material.needsUpdate = true;
    b.sprite.userData.baseW = BUBBLE_H * ud.w / ud.h;
    b.sprite.userData.baseH = BUBBLE_H;
    b.sprite.material.opacity = 1;
    b.sprite.scale.set(b.sprite.userData.baseW, b.sprite.userData.baseH, 1);
    b.sprite.visible = true;
    b.startMs = nowMs(); b.key = key;
  }
  function tickBubble(b, dt) {
    const sp = b.sprite;
    if (!sp.visible) return;
    const age = (nowMs() - b.startMs) / 1000;
    if (age >= REACT_SEC) { sp.visible = false; b.key = ''; return; }
    const s = Math.min(1, age / 0.16);
    const pop = s < 1 ? 0.55 + 0.45 * s + Math.sin(s * Math.PI) * 0.1 : 1;
    const bw = sp.userData.baseW || 1, bh = sp.userData.baseH || 0.5;
    sp.scale.set(bw * pop, bh * pop, 1);
    const fade = age > REACT_SEC - 0.35 ? (REACT_SEC - age) / 0.35 : 1;
    sp.material.opacity = Math.max(0, Math.min(1, fade));
  }

  /* 내 양 머리 위 말풍선 (내가 누른 리액션을 내 화면에서도 보여 준다) */
  let localBubble = null;
  if (localRoot) {
    try {
      localBubble = makeBubble();
      localBubble.sprite.position.set(0, 3.12, 0);
      localRoot.add(localBubble.sprite);
    } catch (e) { localBubble = null; }
  }

  /* ---------- 원격 양 ---------- */
  function spawnRemote(d) {
    if (remotes.size >= MAX_REMOTES) return null;
    let parts;
    try { parts = createSheep(THREE, scene); } catch (e) { return null; }
    const name = cleanName(d.n) || '양';
    const x = num(d.x, -70, 70, 0);
    const z = num(d.z, -70, 70, 0);
    let y = num(d.y, -30, 60, NaN);
    if (!Number.isFinite(y)) y = floorAt ? floorAt(x, z) : 0;
    const rot = num(d.r, -1000, 1000, 0);
    parts.root.position.set(x, y, z);
    parts.root.rotation.y = rot;

    const ntex = getNameTex(name);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: ntex, transparent: true, depthWrite: false, depthTest: false }));
    const nud = ntex.userData || { w: 1, h: 1 };
    label.userData.baseW = NAME_H * nud.w / nud.h;
    label.userData.baseH = NAME_H;
    label.scale.set(label.userData.baseW, label.userData.baseH, 1);
    label.position.set(0, 2.42, 0);
    label.renderOrder = 30;
    parts.root.add(label);

    const bubble = makeBubble();
    bubble.sprite.position.set(0, 3.1, 0);
    parts.root.add(bubble.sprite);

    const r = {
      id: d.id, name, s: parts, label, bubble,
      target: new THREE.Vector3(x, y, z), targetRot: rot, moving: !!d.m,
      animT: Math.random() * 6.28,
      lastSeen: performance.now()
    };
    remotes.set(d.id, r);
    return r;
  }

  function removeRemote(id) {
    const r = remotes.get(id);
    if (!r) return;
    remotes.delete(id);
    try {
      const root = r.s.root;
      if (root.parent) root.parent.remove(root);
      root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        /* 이름표·말풍선 텍스처는 캐시에서 다른 양과 함께 쓰므로 남겨 둔다 */
        if (o.material && o.material.dispose) o.material.dispose();
      });
    } catch (e) { /* silent */ }
  }
  function clearRemotes() {
    for (const id of Array.from(remotes.keys())) removeRemote(id);
  }

  function refreshNameLabel(r, nm) {
    const ntex = getNameTex(nm);
    const nud = ntex.userData || { w: 1, h: 1 };
    r.label.material.map = ntex;
    r.label.material.needsUpdate = true;
    r.label.userData.baseW = NAME_H * nud.w / nud.h;
    r.label.userData.baseH = NAME_H;
    r.label.scale.set(r.label.userData.baseW, r.label.userData.baseH, 1);
  }

  function onPos(d) {
    if (!d.id) return;
    let r = remotes.get(d.id);
    if (!r) r = spawnRemote(d);
    if (!r) return;
    if (d.n) {
      const nm = cleanName(d.n);
      if (nm && nm !== r.name) { r.name = nm; refreshNameLabel(r, nm); }
    }
    const nx = num(d.x, -70, 70, r.target.x);
    const ny = num(d.y, -30, 60, r.target.y);
    const nz = num(d.z, -70, 70, r.target.z);
    /* 순간이동·급가속(5m 이상)은 보간하지 않고 바로 스냅한다 */
    const cur = r.s.root.position;
    if (Math.hypot(nx - cur.x, ny - cur.y, nz - cur.z) >= 5) {
      cur.set(nx, ny, nz);
    }
    r.target.set(nx, ny, nz);
    r.targetRot = num(d.r, -1000, 1000, r.targetRot);
    r.moving = !!d.m;
    r.lastSeen = performance.now();
  }

  function onReact(d) {
    if (!d.id) return;
    const preset = REACT_BY_KEY.get(d.k);
    if (!preset) return;
    const r = remotes.get(d.id);
    if (!r) return;
    popBubble(r.bubble, d.k);
  }

  /* ---------- 다른 사람이 띄운 등불 연출 (DB 저장 없음, 화면에만) ---------- */
  function getGlowTex() {
    if (!glowTex) glowTex = makeGlowTexture(THREE);
    return glowTex;
  }

  function spawnRemoteLantern(d) {
    if (flying.length > 6) return;
    const color = COLOR_BY_ID.get(d.c) || COLORS[0];
    const tassel = TASSEL_BY_ID.get(d.t) || TASSELS[0];
    const pattern = PATTERN_IDS.has(d.p) ? d.p : 'none';
    const start = new THREE.Vector3(num(d.x, -70, 70, 0), num(d.y, -10, 60, 10), num(d.z, -70, 70, 0));

    const g = new THREE.Group();
    const mats = [];
    let patTex = null;
    const paperMat = new THREE.MeshStandardMaterial({
      color: color.body3d, emissive: color.emis, emissiveIntensity: 1.2,
      roughness: 0.55, metalness: 0.02, transparent: true, opacity: 0.96
    });
    if (pattern !== 'none') {
      try {
        patTex = makePaperTexture(THREE, { pattern });
        if (patTex) { paperMat.map = patTex; paperMat.emissiveMap = patTex; }
      } catch (e) { patTex = null; }
    }
    mats.push(paperMat);
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xd7a05a, roughness: 0.4, metalness: 0.42, emissive: 0x3a2106, emissiveIntensity: 0.9, transparent: true, opacity: 1
    });
    mats.push(frameMat);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfffbe8, transparent: true, opacity: 1 });
    mats.push(coreMat);
    const tasselMat = new THREE.MeshStandardMaterial({
      color: tassel.c3d, emissive: tassel.c3d, emissiveIntensity: 0.45, roughness: 0.8, transparent: true, opacity: 1
    });
    mats.push(tasselMat);

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 14), paperMat);
    body.scale.set(1, 1.2, 1);
    g.add(body);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), coreMat);
    core.scale.set(1, 1.55, 1);
    g.add(core);
    [[-0.42, 0.575], [0, 0.628], [0.42, 0.555]].forEach(([y, rr]) => {
      const band = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.018, 4, 22), frameMat);
      band.position.y = y; band.rotation.x = Math.PI / 2; g.add(band);
    });
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.27, 0.11, 12), frameMat);
    capTop.position.y = 0.77; g.add(capTop);
    const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.18, 0.11, 12), frameMat);
    capBot.position.y = -0.77; g.add(capBot);
    const tasselMesh = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), tasselMat);
    tasselMesh.position.y = -1.0; tasselMesh.rotation.x = Math.PI; g.add(tasselMesh);

    const glowMat = new THREE.SpriteMaterial({
      map: getGlowTex(), color: new THREE.Color(color.glow), transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6
    });
    mats.push(glowMat);
    const glow = new THREE.Sprite(glowMat);
    glow.scale.set(3.4, 3.4, 1);
    glow.position.y = 0.1;
    g.add(glow);

    g.position.copy(start);
    g.scale.setScalar(0.08);
    scene.add(g);
    flying.push({
      group: g, mats, baseOps: mats.map((m) => m.opacity), patTex,
      start, age: 0, dur: 3.6, extra: 2.6
    });
  }

  function updateLanterns(dt) {
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i];
      f.age += dt;
      const age = f.age;
      const k = clamp(age / f.dur, 0, 1);
      const rise = easeInOut(k) * 12.5 + (age > f.dur ? Math.min(24, (age - f.dur) * 1.4) : 0);
      const swirl = 0.22 + k * 0.34;
      f.group.position.set(
        f.start.x + Math.sin(age * 1.5) * swirl,
        f.start.y + rise,
        f.start.z + Math.cos(age * 1.15) * swirl
      );
      const sc = (0.08 + 0.6 * smooth(Math.min(1, age / 0.55))) * (1 - 0.13 * k);
      f.group.scale.setScalar(sc);
      f.group.rotation.y = age * 0.42;
      if (age > f.dur) {
        const fade = clamp(1 - (age - f.dur) / f.extra, 0, 1);
        for (let j = 0; j < f.mats.length; j++) f.mats[j].opacity = f.baseOps[j] * fade;
      }
      if (age >= f.dur + f.extra) {
        try {
          scene.remove(f.group);
          f.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
          for (const m of f.mats) m.dispose();
          if (f.patTex) f.patTex.dispose();
        } catch (e) { /* silent */ }
        flying.splice(i, 1);
      }
    }
  }

  /* ---------- 배지 · 버튼 ---------- */
  const badge = typeof document !== 'undefined' ? document.getElementById('onlineBadge') : null;
  const badgeNum = typeof document !== 'undefined' ? document.getElementById('onlineNum') : null;
  function updateBadge() {
    if (!badge) return;
    if (!joined) { badge.hidden = true; return; }
    const n = Math.max(1, onlineCount);
    badge.hidden = false;
    if (badgeNum) badgeNum.textContent = String(n);
    badge.classList.toggle('solo', n <= 1);
    badge.setAttribute('aria-label', '지금 함께 걷는 양 ' + n + '명');
  }

  function bindReactionButtons() {
    if (typeof document === 'undefined') return;
    const btns = document.querySelectorAll('#reactBar .react-btn');
    for (const btn of btns) {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-react');
        react(k);
        btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
      });
    }
  }

  /* ---------- 보내기 ---------- */
  function send(event, payload) {
    if (!channel || !joined) return;
    try {
      const p = channel.send({ type: 'broadcast', event, payload: Object.assign({ __wl: 1 }, payload) });
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) { /* silent */ }
  }

  function shareLantern(pos) {
    const p = pos || {};
    let st;
    try { st = getStyle(); } catch (e) { st = null; }
    if (!st) return;
    send('lantern', {
      id: myId, n: myName,
      x: r2(num(p.x, -70, 70, 0)),
      y: r2(num(p.y, -10, 60, 10)),
      z: r2(num(p.z, -70, 70, 0)),
      c: st.color && st.color.id, p: st.pattern, t: st.tassel && st.tassel.id
    });
    stats.sentLantern++;
  }

  function react(k) {
    if (!REACT_BY_KEY.has(k)) return;
    if (localBubble) popBubble(localBubble, k);
    send('react', { id: myId, n: myName, k });
    if (joined) stats.sentReact++;
  }

  /* 모닥불에 장작을 넣었다는 신호 (위치·이름만, DB 쓰기 없음) */
  function sendWood(payload) {
    const w = payload && Number(payload.w) ? Math.min(1.35, Math.max(0.3, Number(payload.w))) : 1;
    send('wood', { id: myId, n: myName, w: r2(w) });
    if (joined) stats.sentWood++;
  }

  /* ---------- 접속자(Presence) ---------- */
  function handlePresence() {
    if (!channel) return;
    let st = null;
    try { st = channel.presenceState(); } catch (e) { return; }
    const ids = new Set();
    if (st && typeof st === 'object') {
      for (const key of Object.keys(st)) {
        const arr = st[key];
        if (Array.isArray(arr)) {
          for (const m of arr) {
            if (m && typeof m.id === 'string' && m.id) ids.add(m.id);
          }
        }
      }
    }
    /* 새로 들어온 양이 있으면 내 위치를 바로 보내 준다 */
    for (const id of ids) {
      if (id !== myId && !prevIds.has(id)) { forceSend = true; break; }
    }
    prevIds = ids;
    onlineIds = ids;
    onlineCount = ids.size;
    for (const id of Array.from(remotes.keys())) {
      if (!ids.has(id)) removeRemote(id);
    }
    updateBadge();
  }

  /* ---------- 연결 ---------- */
  async function connect() {
    try {
      const mod = await import(VENDOR_URL);
      const createClient = mod && (mod.createClient || (mod.default && mod.default.createClient));
      if (typeof createClient !== 'function') return;
      client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });
      channel = client.channel(MP_CHANNEL, {
        config: {
          broadcast: { self: false, ack: false },
          presence: { key: myId },
          private: false
        }
      });
      channel.on('presence', { event: 'sync' }, () => { try { handlePresence(); } catch (e) {} });
      channel.on('broadcast', { event: 'pos' }, (arg) => {
        const d = unwrap(arg);
        if (!d || d.id === myId) return;
        stats.recv++;
        try { onPos(d); } catch (e) {}
      });
      channel.on('broadcast', { event: 'react' }, (arg) => {
        const d = unwrap(arg);
        if (!d || d.id === myId) return;
        stats.recv++;
        try { onReact(d); } catch (e) {}
      });
      channel.on('broadcast', { event: 'lantern' }, (arg) => {
        const d = unwrap(arg);
        if (!d || d.id === myId) return;
        stats.recv++;
        try { spawnRemoteLantern(d); } catch (e) {}
      });
      channel.on('broadcast', { event: 'wood' }, (arg) => {
        const d = unwrap(arg);
        if (!d || d.id === myId) return;
        stats.recv++;
        try { if (typeof opts.onWood === 'function') opts.onWood(d); } catch (e) {}
      });
      channel.subscribe(async (status) => {
        try {
          if (status === 'SUBSCRIBED') {
            joined = true;
            forceSend = true;
            try { await channel.track({ id: myId, n: myName }); } catch (e) {}
            handlePresence();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (joined) {
              joined = false;
              onlineCount = 0;
              onlineIds = new Set();
              prevIds = new Set();
              clearRemotes();
              updateBadge();
            }
          }
        } catch (e) { /* silent */ }
      });
    } catch (err) {
      /* 오프라인 · 차단 환경 : 조용히 싱글플레이 (게임 동작에는 영향 없음) */
      if (typeof console !== 'undefined') console.info('[mp] 실시간 연결 없이 혼자 걷기', err && err.message ? err.message : String(err));
    }
  }

  /* ---------- 매 프레임 ---------- */
  function animRemote(r, dt) {
    /* 탭 전환에서 돌아오면 dt가 크게 들어와 위치가 튀므로 상한을 둔다 */
    dt = Math.min(dt, 0.05);
    const s = r.s;
    const moving = r.moving;
    r.animT += dt * (moving ? 11.8 : 2.0);
    const sw = Math.sin(r.animT);
    if (moving) {
      s.legL.rotation.x = sw * 0.78;
      s.legR.rotation.x = -sw * 0.78;
      s.armL.rotation.x = -sw * 0.64;
      s.armR.rotation.x = sw * 0.64;
      s.bob.position.y = Math.abs(Math.sin(r.animT)) * 0.06;
    } else {
      const kk = Math.min(1, dt * 8);
      s.legL.rotation.x = lerp(s.legL.rotation.x, 0, kk);
      s.legR.rotation.x = lerp(s.legR.rotation.x, 0, kk);
      s.armL.rotation.x = lerp(s.armL.rotation.x, Math.sin(r.animT) * 0.05, Math.min(1, dt * 6));
      s.armR.rotation.x = lerp(s.armR.rotation.x, -Math.sin(r.animT) * 0.05, Math.min(1, dt * 6));
      s.bob.position.y = Math.sin(r.animT) * 0.014;
    }
    s.tail.rotation.y = Math.sin(r.animT * 0.62) * 0.22;
    s.scarfTail.rotation.x = Math.sin(r.animT * 0.9) * 0.22 - (moving ? 0.28 : 0);
    s.head.rotation.z = Math.sin(r.animT * 0.5) * 0.035;
    /* target 으로 부드럽게 보간 */
    s.root.position.lerp(r.target, Math.min(1, dt * 11));
    s.root.rotation.y += angleDelta(s.root.rotation.y, r.targetRot) * Math.min(1, dt * 10);
    if (r.bubble) tickBubble(r.bubble, dt);
  }

  function update(dt, t) {
    if (!(dt > 0)) dt = 0.016;
    for (const r of remotes.values()) {
      try { animRemote(r, dt); } catch (e) {}
    }
    if (localBubble) tickBubble(localBubble, dt);
    updateLanterns(dt);

    if (!joined) return;
    /* 내 상태 : 움직이거나 돌 때만 10Hz, 멈추면 마지막 상태 한 번 */
    let s;
    try { s = getLocal(); } catch (e) { return; }
    if (!s) return;
    const x = +s.x, y = +s.y, z = +s.z, rot = +s.rotY;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(rot)) return;
    const moving = !!s.moving;
    let changed = true;
    if (prevSample) {
      changed = moving !== prevSample.moving ||
        Math.abs(x - prevSample.x) > 0.004 ||
        Math.abs(y - prevSample.y) > 0.004 ||
        Math.abs(z - prevSample.z) > 0.004 ||
        Math.abs(angleDelta(prevSample.rot, rot)) > 0.015;
    }
    prevSample = { x, y, z, rot, moving };
    if (changed) dirty = true;
    /* 실제 시간 기준 100ms 간격(10Hz) : 프레임률이 낮은 기기에서도 간격이 늘어지지 않게
       새 양이 들어오면(forceSend) 멈춰 있어도 내 위치를 바로 한 번 보내 준다 */
    const now = nowMs();
    if ((dirty || forceSend) && (forceSend || now - lastSendMs >= SEND_INTERVAL * 1000)) {
      send('pos', { id: myId, n: myName, x: r2(x), y: r2(y), z: r2(z), r: r3(rot), m: moving ? 1 : 0 });
      stats.sentPos++;
      dirty = false;
      forceSend = false;
      lastSendMs = now;
    }
  }

  function state() {
    const list = [];
    for (const r of remotes.values()) {
      list.push({
        id: r.id, name: r.name,
        x: +r.s.root.position.x.toFixed(2), y: +r.s.root.position.y.toFixed(2), z: +r.s.root.position.z.toFixed(2),
        tx: +r.target.x.toFixed(2), tz: +r.target.z.toFixed(2),
        rot: +r.s.root.rotation.y.toFixed(3),
        moving: r.moving,
        bubble: r.bubble && r.bubble.sprite.visible ? r.bubble.key : ''
      });
    }
    return {
      connected: joined,
      channel: MP_CHANNEL,
      online: joined ? Math.max(1, onlineCount) : 0,
      name: myName, id: myId,
      remotes: list,
      lanterns: flying.length,
      bubbles: localBubble && localBubble.sprite.visible ? localBubble.key : '',
      stats: { sentPos: stats.sentPos, sentReact: stats.sentReact, sentLantern: stats.sentLantern, sentWood: stats.sentWood, recv: stats.recv }
    };
  }

  /* 창 닫기·새로고침 시 Presence에서 즉시 빠지도록 (유령 인원 지연 감소 방지) */
  function leaveNow() {
    const ch = channel;
    if (!ch) return;
    channel = null;
    joined = false;
    try {
      const p = ch.untrack();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) { /* silent */ }
    try {
      if (client && typeof client.removeChannel === 'function') {
        const p = client.removeChannel(ch);
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch (e) { /* silent */ }
    onlineCount = 0;
    onlineIds = new Set();
    prevIds = new Set();
    clearRemotes();
    updateBadge();
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', leaveNow);
    window.addEventListener('beforeunload', leaveNow);
  }

  bindReactionButtons();
  connect();

  return { update, react, shareLantern, sendWood, state, channelName: MP_CHANNEL };
}
