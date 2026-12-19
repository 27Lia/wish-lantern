/* 새해 카운트다운 이벤트
 *  - 12월 31일 하루 동안: 상단에 '새해까지 남은 시간'이 뜨고, 자정 10초 전부터 큰 숫자 카운트다운
 *  - 자정(1월 1일 0시): 카메라가 하늘 높이 떠올라 밤하늘이 되고, 등불이 아래에서 강물처럼 떠오르며
 *    하늘 곳곳에서 불꽃(모란·고리·버들·겹꽃)이 터진다
 *  - 1월 1일 0~3시: '새해 복 많이 받으세요' 표시만
 *  - 테스트: ?ny=15  → 접속 15초 뒤를 '자정'으로 보고 같은 연출을 실행
 */

const COUNT_SECS = 10; /* 큰 숫자 카운트다운 시작 */
const SHOW_SECS = 40; /* 축하 연출 길이 */
const RETURN_SECS = 4; /* 연출 뒤 원래 시점으로 내려오는 시간 */
const LATE_GRACE_MS =
  60 * 1000; /* 자정 뒤 이 시간 안에 접속하면 연출을 바로 보여 줌 */
const AFTER_MS = 3 * 60 * 60 * 1000; /* 자정 뒤 새해 인사 표시 시간 */
const CAM_UP = 72; /* 하늘 높이 올라가는 높이(m) */

/* 불꽃 색 : [터질 때 색, 사그라들 때 색] */
const PAL = [
  [0xffd27a, 0xff6a1a],
  [0xff7fb0, 0xb02060],
  [0xb79bff, 0x5a2fd0],
  [0x7dffd0, 0x1fa070],
  [0x7fc4ff, 0x2a5fd0],
  [0xfff2c8, 0xffa040],
  [0xff6a58, 0x8a1010],
];

function pad(n) {
  return String(n).padStart(2, "0");
}
const smooth = (x) => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};
/* 시드를 줄 수 있는 난수 : 데칼코마니는 같은 시드로 양쪽을 똑같이 터뜨린다 */
let rng = Math.random;
const rnd = () => rng();
const rr = (a, b) => a + rnd() * (b - a);
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hex(c) {
  return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
}

/* 지금 시각 기준으로 이벤트 목표 시각(새해 0시)을 정한다. 해당 없으면 null */
function pickTarget() {
  const m = /[?&]ny=(\d{1,5})\b/.exec(location.search);
  if (m) return { at: Date.now() + Number(m[1]) * 1000, test: true };
  const now = new Date();
  const y = now.getFullYear();
  if (now.getMonth() === 11 && now.getDate() === 31)
    return { at: new Date(y + 1, 0, 1).getTime(), test: false };
  if (now.getMonth() === 0 && now.getDate() === 1 && now.getHours() < 3)
    return { at: new Date(y, 0, 1).getTime(), test: false };
  return null;
}

export function initNewYear(ctx) {
  const {
    THREE,
    scene,
    camera,
    renderer,
    player,
    floorAt,
    bell,
    musicPrep,
    bgmFadeOut,
    musicStart,
    musicStop,
    getQuality,
    isBusy,
    getNight,
    applyNight,
    normalCam,
    getWishes,
    getCamp,
    setSkyFly,
  } = ctx;
  const target = pickTarget();
  if (!target)
    return {
      update() {},
      camera() {
        return false;
      },
      active: false,
    };

  const elPill = document.getElementById("nyPill");
  const elCount = document.getElementById("nyCount");
  const elNum = document.getElementById("nyNum");
  const elMsg = document.getElementById("nyMsg");

  let prepped = false;
  let bgmFaded = false;
  let phase = "wait"; /* wait → count → show → done */
  let lastSec = -1;
  let showT = 0;
  let msgTimer = 0;
  let sys = null; /* 연출 중에만 만드는 3D 객체 묶음 */
  let night0 = 0;
  let countK = 0;

  /* ------------------------------------------------------------------
     빛 입자 시스템 : 한 번에 그리는 Points (불꽃·불씨·등불 후광 공용)
  ------------------------------------------------------------------ */
  const glowVert = `
    attribute float aSize; attribute float aAlpha; attribute vec3 aColor; attribute float aSharp;
    uniform float uPx;
    varying float vA; varying vec3 vC; varying float vS;
    void main(){
      vA = aAlpha; vC = aColor; vS = aSharp;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = clamp(aSize * uPx / max(-mv.z, 0.1), 0.0, 240.0);
      gl_Position = projectionMatrix * mv;
    }`;
  const glowFrag = `
    varying float vA; varying vec3 vC; varying float vS;
    void main(){
      float r = length(gl_PointCoord - 0.5) * 2.0;
      if (r > 1.0) discard;
      /* 번지는 빛(불꽃) <-> 또렷한 동그란 점(글자·그림) */
      float soft = pow(1.0 - r, 3.4) + pow(1.0 - r, 2.1) * 0.2;   /* 바깥 번짐(헤일로)을 줄여 겹쳐도 하얗게 뭉치지 않게 */
      float crisp = smoothstep(1.0, 0.62, r);
      float core = mix(pow(1.0 - r, 3.0), crisp, vS);
      float a = mix(soft, crisp, vS);
      gl_FragColor = vec4(vC + core * mix(0.42, 0.16, vS), a * vA);
    }`;
  function makeGlow(count) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const siz = new Float32Array(count);
    const alp = new Float32Array(count);
    const shp = new Float32Array(count);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(siz, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alp, 1));
    geo.setAttribute("aSharp", new THREE.BufferAttribute(shp, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uPx: { value: 800 } },
      vertexShader: glowVert,
      fragmentShader: glowFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    return { pts, geo, mat, pos, col, siz, alp, shp, count };
  }
  const _sz = new THREE.Vector2();
  function pxScale() {
    renderer.getDrawingBufferSize(_sz);
    return _sz.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }

  /* ------------------------------------------------------------------
     불꽃 입자 시뮬레이션
  ------------------------------------------------------------------ */
  function makeFx(N) {
    const g = makeGlow(N);
    const S = {
      x: new Float32Array(N),
      y: new Float32Array(N),
      z: new Float32Array(N),
      vx: new Float32Array(N),
      vy: new Float32Array(N),
      vz: new Float32Array(N),
      life: new Float32Array(N),
      ttl: new Float32Array(N),
      s0: new Float32Array(N),
      cr: new Float32Array(N),
      cg: new Float32Array(N),
      cb: new Float32Array(N),
      er: new Float32Array(N),
      eg: new Float32Array(N),
      eb: new Float32Array(N),
      drag: new Float32Array(N),
      grav: new Float32Array(N),
      trail: new Float32Array(N),
      trailT: new Float32Array(N),
      tw: new Float32Array(N),
      kind: new Uint8Array(N),
    };
    let cur = 0;
    function emit(
      kind,
      x,
      y,
      z,
      vx,
      vy,
      vz,
      life,
      size,
      c1,
      c2,
      drag,
      grav,
      trail,
    ) {
      const i = cur;
      cur = (cur + 1) % N;
      S.kind[i] = kind;
      S.x[i] = x;
      S.y[i] = y;
      S.z[i] = z;
      S.vx[i] = vx;
      S.vy[i] = vy;
      S.vz[i] = vz;
      S.life[i] = life;
      S.ttl[i] = life;
      S.s0[i] = kind === 0 ? size * 1.2 : size; /* 불꽃 별은 굵고 또렷하게 */
      S.cr[i] = c1[0];
      S.cg[i] = c1[1];
      S.cb[i] = c1[2];
      S.er[i] = c2[0];
      S.eg[i] = c2[1];
      S.eb[i] = c2[2];
      S.drag[i] = drag;
      S.grav[i] = grav;
      S.trail[i] = trail || 0;
      S.trailT[i] = Math.random() * (trail || 0);
      S.tw[i] = Math.random() * 6.28;
    }
    function step(dt, time) {
      for (let i = 0; i < N; i++) {
        if (S.life[i] <= 0) {
          g.alp[i] = 0;
          g.siz[i] = 0;
          continue;
        }
        S.life[i] -= dt;
        if (S.life[i] <= 0) {
          g.alp[i] = 0;
          g.siz[i] = 0;
          continue;
        }
        const k = S.life[i] / S.ttl[i];
        const f = Math.exp(-S.drag[i] * dt);
        S.vx[i] *= f;
        S.vy[i] = S.vy[i] * f - S.grav[i] * dt;
        S.vz[i] *= f;
        S.x[i] += S.vx[i] * dt;
        S.y[i] += S.vy[i] * dt;
        S.z[i] += S.vz[i] * dt;
        const t = 1 - Math.min(1, k / 0.62); /* 끝으로 갈수록 불씨 색 */
        const r = S.cr[i] + (S.er[i] - S.cr[i]) * t;
        const gg = S.cg[i] + (S.eg[i] - S.cg[i]) * t;
        const b = S.cb[i] + (S.eb[i] - S.cb[i]) * t;
        if (S.kind[i] === 0 && S.trail[i] > 0) {
          S.trailT[i] -= dt;
          if (S.trailT[i] <= 0) {
            S.trailT[i] = S.trail[i];
            emit(
              1,
              S.x[i],
              S.y[i],
              S.z[i],
              S.vx[i] * 0.04 + rr(-1, 1),
              S.vy[i] * 0.04 + rr(-1, 1),
              S.vz[i] * 0.04 + rr(-1, 1),
              rr(0.55, 0.95),
              S.s0[i] * 0.5,
              [r, gg, b],
              [S.er[i], S.eg[i], S.eb[i]],
              2.2,
              3,
            );
          }
        }
        let a, sz;
        g.shp[i] = S.kind[i] === 3 ? 1 : 0;
        if (S.kind[i] === 3) {
          /* 글자·그림 : 깜빡임 없이 또렷하게 유지하다 마지막에 꺼진다 */
          a = Math.min(1, k * 7);
          sz = S.s0[i] * (k < 0.12 ? 0.5 + 4 * k : 1);
        } else if (S.kind[i] === 2) {
          a = k * k * 0.65;   /* 번쩍임은 겹치면 화면이 하얗게 번지니 약하게 */
          sz = S.s0[i] * (1.5 - 0.6 * k);
        } /* 번쩍임 */ else if (S.kind[i] === 1) {
          a = k * 0.8;
          sz = S.s0[i] * (0.4 + 0.6 * k);
        } /* 꼬리 불씨 */ else {
          const tw =
            0.72 + 0.28 * Math.sin(S.tw[i] + time * (14 + 20 * (1 - k)));
          a = Math.min(1, k * 3.2) * (k < 0.45 ? tw : 1);
          sz = S.s0[i] * (0.55 + 0.45 * Math.sqrt(k));
        }
        g.pos[i * 3] = S.x[i];
        g.pos[i * 3 + 1] = S.y[i];
        g.pos[i * 3 + 2] = S.z[i];
        g.col[i * 3] = r;
        g.col[i * 3 + 1] = gg;
        g.col[i * 3 + 2] = b;
        g.alp[i] = a;
        g.siz[i] = sz;
      }
      g.geo.attributes.position.needsUpdate = true;
      g.geo.attributes.aColor.needsUpdate = true;
      g.geo.attributes.aSize.needsUpdate = true;
      g.geo.attributes.aAlpha.needsUpdate = true;
      g.geo.attributes.aSharp.needsUpdate = true;
    }
    return { g, emit, step };
  }

  /* 구 위에 고르게 퍼지는 방향 (피보나치 구) */
  function shell(
    fx,
    cx,
    cy,
    cz,
    n,
    speed,
    spread,
    c1,
    c2,
    drag,
    grav,
    life,
    size,
    trailEvery,
  ) {
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n;
      const r = Math.sqrt(1 - y * y);
      const phi = i * 2.39996;
      const sp = speed * (1 + (rnd() - 0.5) * spread);
      fx.emit(
        0,
        cx,
        cy,
        cz,
        Math.cos(phi) * r * sp,
        y * sp,
        Math.sin(phi) * r * sp,
        life * rr(0.85, 1.15),
        size,
        c1,
        c2,
        drag,
        grav,
        i % 3 === 0 ? trailEvery : 0,
      );
    }
  }
  function ring(fx, cx, cy, cz, n, speed, c1, c2, drag, grav, life, size) {
    /* 임의 방향의 고리 */
    const nx = rr(-1, 1),
      ny = rr(-0.6, 0.6),
      nz = rr(-1, 1);
    const nl = Math.hypot(nx, ny, nz);
    const ax = nx / nl,
      ay = ny / nl,
      az = nz / nl;
    let ux = -az,
      uy = 0,
      uz = ax;
    const ul = Math.hypot(ux, uz) || 1;
    ux /= ul;
    uz /= ul;
    const vx = ay * uz - az * uy,
      vy = az * ux - ax * uz,
      vz = ax * uy - ay * ux;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.2832;
      const c = Math.cos(a),
        s = Math.sin(a);
      fx.emit(
        0,
        cx,
        cy,
        cz,
        (ux * c + vx * s) * speed,
        (uy * c + vy * s) * speed,
        (uz * c + vz * s) * speed,
        life * rr(0.92, 1.08),
        size,
        c1,
        c2,
        drag,
        grav,
        i % 2 === 0 ? 0.08 : 0,
      );
    }
  }

  /* ------------------------------------------------------------------
     모양 불꽃 : 캔버스에 그린 그림의 색 있는 점들로 퍼져서 하늘에 모양을 만든다
  ------------------------------------------------------------------ */
  const newYearNum = target.test
    ? new Date().getFullYear() + 1
    : new Date(target.at).getFullYear();
  const SHAPES = {
    heart: {
      w: 160, h: 160, E: 22, fast: true,
      draw(c) {
        const g = c.createLinearGradient(0, 30, 0, 145);
        g.addColorStop(0, "#ffb3cf"); g.addColorStop(1, "#ff4f86");
        c.fillStyle = g; c.beginPath(); c.moveTo(80, 146);
        c.bezierCurveTo(8, 96, 14, 28, 60, 31); c.bezierCurveTo(72, 32, 78, 41, 80, 50);
        c.bezierCurveTo(82, 41, 88, 32, 100, 31); c.bezierCurveTo(146, 28, 152, 96, 80, 146); c.fill();
      },
    },
    star: {
      w: 160, h: 160, E: 22, fast: true,
      draw(c) {
        const g = c.createLinearGradient(0, 10, 0, 150);
        g.addColorStop(0, "#fff3b0"); g.addColorStop(1, "#ffb43a");
        c.fillStyle = g; c.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 31 : 72;
          const x = 80 + Math.cos(a) * r, y = 86 + Math.sin(a) * r;
          if (i) c.lineTo(x, y); else c.moveTo(x, y);
        }
        c.closePath(); c.fill();
      },
    },
    smile: {
      w: 160, h: 160, E: 21, fast: true,
      draw(c) {
        c.fillStyle = "#ffe066"; c.beginPath(); c.arc(80, 80, 66, 0, 6.2832); c.fill();
        c.fillStyle = "#000"; c.beginPath(); c.arc(58, 66, 8, 0, 6.2832); c.arc(102, 66, 8, 0, 6.2832); c.fill();
        c.strokeStyle = "#000"; c.lineWidth = 9; c.lineCap = "round";
        c.beginPath(); c.arc(80, 88, 34, 0.25, Math.PI - 0.25); c.stroke();
      },
    },
    sheep: {
      w: 160,
      h: 160,
      E: 27,
      draw(c) {
        /* 귀 → 구름 같은 양털 → 얼굴 → 눈(검정은 점에서 빠져 구멍이 된다) · 볼 */
        c.fillStyle = "#ff5f8a";
        [
          [-1, 0.45],
          [1, -0.45],
        ].forEach(([sx, rot]) => {
          c.save();
          c.translate(80 + sx * 48, 92);
          c.rotate(rot * sx);
          c.beginPath();
          c.ellipse(0, 0, 18, 9, 0, 0, 6.2832);
          c.fill();
          c.restore();
        });
        /* 양털 : 하늘색 테두리 위에 흰 구름 → 얼굴은 진한 주황으로 확 구별되게 */
        for (const [col, pad] of [["#4fb8ff", 6], ["#ffffff", 0]]) {
          c.fillStyle = col;
          for (let i = 0; i < 9; i++) {
            const a = (i / 9) * 6.2832 - 1.5708;
            c.beginPath();
            c.arc(80 + Math.cos(a) * 42, 76 + Math.sin(a) * 38, 24 + pad, 0, 6.2832);
            c.fill();
          }
          c.beginPath();
          c.arc(80, 78, 46 + pad, 0, 6.2832);
          c.fill();
        }
        c.fillStyle = "#ff7a3d";
        c.beginPath();
        c.ellipse(80, 96, 29, 33, 0, 0, 6.2832);
        c.fill();
        c.fillStyle = "#000";
        c.beginPath();
        c.arc(67, 92, 5, 0, 6.2832);
        c.arc(93, 92, 5, 0, 6.2832);
        c.fill();
        c.fillStyle = "#ff9fb2";
        c.beginPath();
        c.arc(60, 106, 7, 0, 6.2832);
        c.arc(100, 106, 7, 0, 6.2832);
        c.fill();
      },
    },
    year: {
      w: 340,
      h: 130,
      E: 13,
      life: [6.4, 7.2],
      draw(c) {
        const g = c.createLinearGradient(0, 15, 0, 115);
        g.addColorStop(0, "#fff6c8");
        g.addColorStop(1, "#ffb43a");
        c.fillStyle = g;
        c.font =
          '900 112px "Noto Sans KR","Apple SD Gothic Neo",Arial,sans-serif';
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(String(newYearNum), 170, 70);
      },
    },
  };
  /* 소원을 불꽃 글자로 : 줄바꿈(한 줄 14자·최대 3줄) 후 캔버스에 써서 점으로 뽑는다 */
  function wrapWish(text) {
    let t = String(text || "")
      .replace(/\s+/g, " ")
      .trim();
    if (t.length > 42) t = t.slice(0, 41) + "…"; /* 입력 최대 40자라 거의 잘리지 않는다 */
    const words = t.split(" ");
    const lines = [];
    let cur = "";
    words.forEach((w) => {
      while (w.length > 14) {
        if (cur) {
          lines.push(cur);
          cur = "";
        }
        lines.push(w.slice(0, 14));
        w = w.slice(14);
      }
      if (!cur) cur = w;
      else if ((cur + " " + w).length <= 14) cur += " " + w;
      else {
        lines.push(cur);
        cur = w;
      }
    });
    if (cur) lines.push(cur);
    return lines.slice(0, 3);
  }
  const WISH_COL = [
    ["#fff6d8", "#ffd27a"],
    ["#ffe3ef", "#ff9fc4"],
    ["#ece6ff", "#b79bff"],
    ["#e0fbf0", "#7dffd0"],
    ["#e1f1ff", "#7fc4ff"],
  ];
  function registerWish(text, i) {
    const lines = wrapWish(text);
    const maxLen = Math.max(...lines.map((l) => l.length));
    const fs = 64,
      lh = 86;
    const w = Math.max(180, Math.round(maxLen * fs * 0.98 + 50)),
      h = lines.length * lh + 36;
    const col = WISH_COL[i % WISH_COL.length];
    const key = "wish" + i;
    SHAPES[key] = {
      w,
      h,
      st: 3,
      cap: 4400,
      life: [4.2, 4.6],
      size: 0.66,   /* 점이 서로 이어져 글자가 또렷하게 읽히도록 */
      fast: true,
      E: Math.min(13, 32 / (w / h), 26 / lines.length),
      draw(c) {
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, col[0]);
        g.addColorStop(1, col[1]);
        c.fillStyle = g;
        c.font =
          "900 " +
          fs +
          'px "Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",Arial,sans-serif';
        c.textAlign = "center";
        c.textBaseline = "middle";
        lines.forEach((l, k) => c.fillText(l, w / 2, 18 + lh * (k + 0.5)));
      },
    };
    return key;
  }

  /* 양 폭죽 작은 버전 : 연출 내내 양옆에서 계속 터진다 */
  SHAPES.sheepS = { ...SHAPES.sheep, E: 27, life: [4.4, 5.0], size: 1.3 }; /* 양은 본 크기에 가깝게 크고 오래 */
  SHAPES.heartS = { ...SHAPES.heart, E: 15 };
  SHAPES.starS = { ...SHAPES.star, E: 15 };
  SHAPES.smileS = { ...SHAPES.smile, E: 14.5 };
  const shapeCache = {};
  function shapePoints(name, quality) {
    const key = name + quality;
    if (shapeCache[key]) return shapeCache[key];
    const def = SHAPES[name];
    const cv = document.createElement("canvas");
    cv.width = def.w;
    cv.height = def.h;
    const c = cv.getContext("2d");
    def.draw(c);
    const data = c.getImageData(0, 0, def.w, def.h).data;
    const pts = [];
    const st =
      (def.st || (name === "year" ? 4 : 5)) + (quality < 1 && def.st ? 2 : 0);
    for (let y = 0; y < def.h; y += st) {
      for (let x = 0; x < def.w; x += st) {
        const i = (y * def.w + x) * 4;
        const a = data[i + 3];
        if (a < 140) continue;
        const r = data[i] / 255,
          g = data[i + 1] / 255,
          b = data[i + 2] / 255;
        if (0.3 * r + 0.59 * g + 0.11 * b < 0.2) continue;
        pts.push({
          u: (((x + rr(0, st)) / def.w) * 2 - 1) * (def.w / def.h),
          v: -(((y + rr(0, st)) / def.h) * 2 - 1),
          r,
          g,
          b,
        });
      }
    }
    const keep = Math.max(
      120,
      Math.min(
        def.cap || 9999,
        def.st ? pts.length : Math.round(pts.length * quality),
      ),
    );
    while (pts.length > keep) pts.splice((Math.random() * pts.length) | 0, 1);
    return (shapeCache[key] = pts);
  }
  function shapeBurst(fx, cx, cy, cz, name, q) {
    const def = SHAPES[name];
    const pts = shapePoints(name, q);
    const drag = def.fast ? 5.5 : 3.4;
    const R = sys.right;
    fx.emit(
      2,
      cx,
      cy,
      cz,
      0,
      0,
      0,
      0.3,
      def.fast ? 46 : 80,
      [1, 0.95, 0.82],
      [1, 0.8, 0.5],
      0,
      0,
    );
    if (!def.fast)
      fx.emit(
        2,
        cx,
        cy,
        cz,
        0,
        0,
        0,
        1.1,
        130,
        [1, 0.8, 0.6],
        [1, 0.6, 0.3],
        0,
        0,
      );
    pts.forEach((p) => {
      const sx = p.u * def.E * drag,
        sy = p.v * def.E * drag;
      const lf = def.life || (name === "year" ? [6.0, 6.8] : [3.3, 3.9]);
      fx.emit(
        3,
        cx,
        cy,
        cz,
        R.x * sx,
        sy,
        R.z * sx,
        rr(lf[0], lf[1]),
        def.size || (name === "year" ? 1.0 : 1.15),
        [p.r, p.g, p.b],
        [p.r * 0.7, p.g * 0.6, p.b * 0.5],
        drag,
        0,
        0,
      );
    });
  }

  /* 모양 윤곽선 점 : ring · heart · square · crown 을 -1~1 범위 2D 좌표로 고르게 뽑는다 */
  function outlinePoints(name, n) {
    const out = [];
    if (name === "ring") {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.2832;
        out.push([Math.cos(a), Math.sin(a)]);
      }
      return out;
    }
    if (name === "heart") {
      for (let i = 0; i < n; i++) {
        const t = (i / n) * 6.2832;
        const x = 16 * Math.pow(Math.sin(t), 3);
        const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        out.push([x / 17, y / 17 + 0.05]);
      }
      return out;
    }
    /* square · crown : 꼭짓점을 이은 다각형 둘레를 같은 간격으로 */
    const poly =
      name === "crown"
        ? [[-0.9, -0.6], [0.9, -0.6], [0.9, 0.5], [0.45, 0.05], [0, 0.62], [-0.45, 0.05], [-0.9, 0.5]]
        : [[-0.85, -0.85], [0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]];
    const segs = poly.map((p, i) => {
      const q = poly[(i + 1) % poly.length];
      return { p, q, len: Math.hypot(q[0] - p[0], q[1] - p[1]) };
    });
    const total = segs.reduce((s, g) => s + g.len, 0);
    for (let i = 0; i < n; i++) {
      let d = (i / n) * total;
      for (const g of segs) {
        if (d <= g.len) {
          const k = d / g.len;
          out.push([g.p[0] + (g.q[0] - g.p[0]) * k, g.p[1] + (g.q[1] - g.p[1]) * k]);
          break;
        }
        d -= g.len;
      }
    }
    return out;
  }

  /* 글자 점 : 화면 밖 캔버스에 글자를 그리고 칠해진 픽셀을 촘촘히 샘플링한다 (고화질 최대 1500개) */
  const textCache = {};
  function textPoints(text, hi) {
    const ck = text + (hi ? "H" : "L");
    if (textCache[ck]) return textCache[ck];
    const W = 320, H = 110;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const c = cv.getContext("2d");
    c.fillStyle = "#fff";
    c.font = "900 96px sans-serif";
    c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText(text, W / 2, H / 2 + 4);
    const data = c.getImageData(0, 0, W, H).data;
    let pts = [];
    const st = hi ? 2 : 3;
    for (let y = 0; y < H; y += st)
      for (let x = 0; x < W; x += st)
        if (data[(y * W + x) * 4 + 3] > 128)
          pts.push([((x / W) * 2 - 1) * (W / H), -((y / H) * 2 - 1)]);
    /* 너무 많으면 무작위로 덜어낸다 (글자가 듬성듬성해지지 않도록 상한을 넉넉히) */
    const cap = hi ? 1500 : 650;
    while (pts.length > cap) pts.splice((Math.random() * pts.length) | 0, 1);
    return (textCache[ck] = pts);
  }

  let curOpt = null; /* 지금 터지는 로켓의 추가 정보(shape, text 등) */
  let forcedPal = -1; /* 물결 불꽃처럼 색을 지정해서 터뜨릴 때 */
  /* 대형 불꽃놀이에서 쓰는 전형적인 종류 : 국화 · 야자수 · 크래클(반짝이) · 폭포 · 변색 */
  function burstNew(fx, cx, cy, cz, type, q, c1, c2, d1, d2) {
    const R = sys.right;
    if (type === "willow") {
      /* 버드나무 : 금빛 별이 느리게 퍼졌다가 강한 중력에 길게 꼬리를 끌며 축 처진다 */
      const n = Math.round(100 * q);
      const w1 = hex(0xffd27a), w2 = hex(0xff5a14);
      for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), phi = i * 2.39996;
        const sp = 24 * rr(0.85, 1.1);
        fx.emit(0, cx, cy, cz, Math.cos(phi) * r * sp, y * sp, Math.sin(phi) * r * sp, rr(3, 4), 1.25, w1, w2, 0.9, 13, 0.03);
      }
      return true;
    }
    if (type === "crossette") {
      /* 크로세트 : 4~6개 줄기로 갈라졌다가 0.4초 뒤 각 줄기가 다시 4갈래로 분열한다 */
      const stems = 4 + Math.floor(rr(0, 3));
      const dr = 1.2, gr = 3, T = 0.4;
      for (let s = 0; s < stems; s++) {
        const a = (s / stems) * 6.2832 + rr(-0.2, 0.2), e = rr(-0.25, 0.85), sp = 36;
        const vx = Math.cos(a) * Math.cos(e) * sp, vy = Math.sin(e) * sp, vz = Math.sin(a) * Math.cos(e) * sp;
        fx.emit(0, cx, cy, cz, vx, vy, vz, T, 1.4, c1, c2, dr, gr, 0.03);
        /* 0.4초 뒤 줄기 끝 위치와 속도 (공기 저항·중력 반영) */
        const k = (1 - Math.exp(-dr * T)) / dr, f = Math.exp(-dr * T);
        const px = cx + vx * k, py = cy + vy * k - 0.5 * gr * T * T, pz = cz + vz * k;
        const bx = vx * f, by = vy * f - gr * T, bz = vz * f;
        const rot = rr(0, 6.2832);
        const dirs = [0, 1, 2, 3].map((j) => {
          const b = rot + (j * Math.PI) / 2;
          return [Math.cos(b), rr(-0.3, 0.3), Math.sin(b)];
        });
        sys.later.push({
          t: showT + T,
          f: () => {
            dirs.forEach((d) => {
              fx.emit(0, px, py, pz, bx * 0.3 + d[0] * 20, by * 0.3 + d[1] * 20 + 4, bz * 0.3 + d[2] * 20, rr(1.7, 2.3), 1.3, d1, d2, 1.3, 5, 0.04);
            });
            fx.emit(2, px, py, pz, 0, 0, 0, 0.25, 12, [1, 0.95, 0.8], c2, 0, 0);
          },
        });
      }
      return true;
    }
    if (type === "shape") {
      /* 모양 불꽃 : 윤곽선 점들을 화면 쪽(카메라를 마주 보는 면)으로 펼쳐 정면에서 모양이 보이게 한다 */
      const pts = outlinePoints((curOpt && curOpt.shape) || "ring", Math.round(Math.min(130, 110 * q)));
      const drag = 5.5, E = 24;
      pts.forEach((p) => {
        fx.emit(3, cx, cy, cz, R.x * p[0] * E * drag, p[1] * E * drag, R.z * p[0] * E * drag, rr(3.2, 3.8), 1.2, c1, c2, drag, 0, 0);
      });
      return true;
    }
    if (type === "text") {
      /* 글자 불꽃 : 캔버스 글자 픽셀(최대 300개)로 빠르게 퍼진 뒤 잠깐 멈췄다가 아래로 떨어진다 */
      const pts = textPoints((curOpt && curOpt.text) || "2027", q >= 0.7);
      const drag = 4.5, E = 22;
      pts.forEach((p) => {
        fx.emit(3, cx, cy, cz, R.x * p[0] * E * drag, p[1] * E * drag, R.z * p[0] * E * drag, rr(3.4, 4.0), 1.15, c1, c2, drag, 7, 0);
      });
      return true;
    }
    if (type === "chrysanthemum") {
      /* 국화 : 모든 별이 꼬리를 길게 끌며 둥글게 퍼진다 */
      const n = Math.round(110 * q);
      for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), phi = i * 2.39996;
        const sp = 50 * rr(0.92, 1.08);
        fx.emit(0, cx, cy, cz, Math.cos(phi) * r * sp, y * sp, Math.sin(phi) * r * sp, rr(3.0, 3.6), 1.15, c1, c2, 1.5, 4.5, 0.045);
      }
    } else if (type === "palm") {
      /* 야자수 : 굵은 줄기 몇 가닥이 뻗어 올라 끝이 늘어진다 */
      const arms = 9, g1 = hex(0xffd27a), g2 = hex(0xff5a14);
      for (let a = 0; a < arms; a++) {
        const az = (a / arms) * 6.2832 + rr(-0.15, 0.15), el = rr(0.3, 0.95);
        const dx = Math.cos(el) * Math.cos(az), dy = Math.sin(el), dz = Math.cos(el) * Math.sin(az);
        for (let j = 0; j < Math.round(11 * q); j++) {
          const sp = 22 + j * 3.4;
          fx.emit(0, cx, cy, cz, dx * sp, dy * sp, dz * sp, rr(3.2, 3.8), 1.3, g1, g2, 1.1, 10, 0.05);
        }
      }
    } else if (type === "crackle") {
      /* 크래클 : 은빛 별들이 자글자글 반짝이며 흩어진다 */
      const n = Math.round(170 * q);
      const w1 = hex(0xfff6d8), w2 = hex(0xffc060);
      for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), phi = i * 2.39996;
        const sp = 36 * rr(0.6, 1.1);
        fx.emit(0, cx, cy, cz, Math.cos(phi) * r * sp, y * sp, Math.sin(phi) * r * sp, rr(2.8, 4.2), 0.95, w1, w2, 1.2, 5, 0);
      }
    } else if (type === "waterfall") {
      /* 폭포 : 가로로 넓게 터져 금빛 줄기가 아래로 쏟아진다 */
      const g1 = hex(0xffe0a0), g2 = hex(0xff7a1a);
      const n = Math.round(90 * q);
      for (let i = 0; i < n; i++) {
        const u = rr(-24, 24);
        fx.emit(0, cx + R.x * u, cy, cz + R.z * u, rr(-1.5, 1.5) + R.x * u * 0.1, rr(-2, 4), rr(-1.5, 1.5) + R.z * u * 0.1, rr(3.6, 5), 1.1, g1, g2, 0.3, 6.5, 0.05);
      }
    } else if (type === "spiral") {
      /* 소용돌이 : 두 팔이 빙글 돌며 바깥으로 말려 나간다 (화면을 마주 보는 면) */
      const n = Math.round(60 * q);
      for (let arm = 0; arm < 2; arm++) {
        for (let j = 0; j < n; j++) {
          const a = arm * Math.PI + j * 0.34, sp = 10 + j * (34 / n) * 1.25;
          fx.emit(0, cx, cy, cz, R.x * Math.cos(a) * sp, Math.sin(a) * sp, R.z * Math.cos(a) * sp, rr(2.8, 3.4), 1.15, arm ? d1 : c1, arm ? d2 : c2, 1.6, 1.5, j % 5 === 0 ? 0.07 : 0);
        }
      }
    } else if (type === "comet") {
      /* 혜성 : 굵은 별 몇 개가 긴 꼬리를 끌며 날아간다 */
      const g1 = hex(0xfff2c8), g2 = hex(0xff7a1a);
      const n = 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.2832 + rr(-0.2, 0.2), e = rr(-0.2, 0.9);
        fx.emit(0, cx, cy, cz, Math.cos(a) * Math.cos(e) * 44, Math.sin(e) * 44, Math.sin(a) * Math.cos(e) * 44, rr(2.4, 3.0), 2.0, g1, g2, 0.9, 7, 0.018);
      }
    } else if (type === "strobe") {
      /* 스트로브 : 하얀 별들이 터진 뒤 번쩍번쩍 깜빡인다 */
      const n = Math.round(110 * q);
      const w1 = hex(0xffffff), w2 = hex(0xffe9a8);
      for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), phi = i * 2.39996;
        const sp = 40 * rr(0.8, 1.05);
        fx.emit(0, cx, cy, cz, Math.cos(phi) * r * sp, y * sp, Math.sin(phi) * r * sp, rr(3.4, 4.6), 1.5, w1, w2, 1.6, 2.2, 0);
      }
    } else if (type === "horsetail") {
      /* 말꼬리 : 위로 솟은 별들이 금빛 꼬리를 길게 끌며 말갈기처럼 늘어진다 */
      const g1 = hex(0xffe3a0), g2 = hex(0xff6a12);
      const n = Math.round(70 * q);
      for (let i = 0; i < n; i++) {
        const a = rr(0, 6.2832), e = rr(0.15, 1.1), sp = rr(22, 40);
        fx.emit(0, cx, cy, cz, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp * 1.1, Math.sin(a) * Math.cos(e) * sp, rr(4.4, 5.6), 1.2, g1, g2, 1.0, 9, 0.032);
      }
    } else if (type === "mine") {
      /* 마인 : 땅에서 작은 불꽃 여러 개가 한꺼번에 튀어 오르며 흩어진다 */
      const m1 = [c1, d1, hex(0xffffff), c2];
      for (let k = 0; k < Math.round(16 * q); k++) {
        const a = rr(0, 6.2832), e = rr(0.5, 1.4), sp = rr(30, 52);
        fx.emit(0, cx, cy - 6, cz, Math.cos(a) * Math.cos(e) * sp * 0.6, Math.sin(e) * sp, Math.sin(a) * Math.cos(e) * sp * 0.6, rr(2.4, 3.2), 2.0, m1[k & 3], d2, 0.9, 12, 0.04);
      }
      shell(fx, cx, cy, cz, Math.round(60 * q), 26, 0.3, c1, c2, 1.6, 6, 2.6, 1.1, 0);
    } else if (type === "colorshift") {
      /* 변색 : 터질 때와 사그라들 때 색이 확 달라진다 */
      shell(fx, cx, cy, cz, Math.round(150 * q), 50, 0.14, c1, d1, 1.55, 5, 3.2, 1.2, 0.09);
    } else {
      return false;
    }
    if (type === "chrysanthemum" || type === "colorshift" || type === "palm")
      shell(fx, cx, cy, cz, Math.round(50 * q), 20, 0.1, d1, d2, 1.7, 3, 2.6, 1.0, 0); /* 심 */
    return true;
  }

  /* 터뜨리기 : opt.seed 가 있으면 같은 시드로 같은 모양을 만들고, opt.flip 이면 좌우(sys.right 축)로 뒤집어 데칼코마니로 터뜨린다 */
  function burst(fx, cx, cy, cz, type, q, opt) {
    curOpt = opt || null;
    /* 원근감 : 먼 불꽃은 작고 어둡게, 가까운 불꽃은 크고 밝게 */
    if (opt && opt.big) {
      /* 크게 터뜨리기 : 퍼지는 속도를 키워 반지름이 커지고, 입자도 조금 굵게 한다 */
      const base0 = fx, B = opt.big;
      fx = { emit: (kd, x, y, z, vx, vy, vz, life, size, ...rest) => base0.emit(kd, x, y, z, vx * B, vy * B, vz * B, life, size * (kd === 2 ? 1 + (B - 1) * 0.3 : 1.05), ...rest) };
    }
    if (opt && opt.deep) {
      const k = Math.max(0, Math.min(1, (opt.deep + 55) / 225)); /* 0 가까움 ~ 1 멂 */
      const br = 1.0 - 0.4 * k, sz = 1.05 - 0.25 * k; /* 먼 불꽃도 가늘어 보이지 않게 */
      const base = fx;
      fx = {
        emit: (kd, x, y, z, vx, vy, vz, life, size, c0, c1, ...rest) =>
          base.emit(kd, x, y, z, vx, vy, vz, life, size * sz, c0.map((v) => v * br), c1.map((v) => v * br), ...rest),
      };
    }
    if (!opt || opt.seed === undefined) return burstMain(fx, cx, cy, cz, type, q);
    const saved = rng;
    rng = mulberry32(opt.seed);
    const R = sys.right;
    const fxp = opt.flip
      ? {
          emit: (k, x, y, z, vx, vy, vz, ...rest) => {
            const s = vx * R.x + vz * R.z;
            fx.emit(k, x, y, z, vx - 2 * s * R.x, vy, vz - 2 * s * R.z, ...rest);
          },
        }
      : fx;
    try {
      burstMain(fxp, cx, cy, cz, type, q);
    } finally {
      rng = saved;
    }
  }

  function burstMain(fx, cx, cy, cz, type, q) {
    if (SHAPES[type]) {
      shapeBurst(fx, cx, cy, cz, type, q);
      return;
    }
    const pal = forcedPal >= 0 ? PAL[forcedPal % PAL.length] : PAL[(rnd() * PAL.length) | 0];
    const pal2 = forcedPal >= 0 ? PAL[(forcedPal + 3) % PAL.length] : PAL[(rnd() * PAL.length) | 0];
    const c1 = hex(pal[0]),
      c2 = hex(pal[1]);
    const d1 = hex(pal2[0]),
      d2 = hex(pal2[1]);
    const m = q * (q < 0.7 ? 1 : 1.45); /* 입자 수 배율 : 촘촘할수록 꽃이 꽉 차 보인다 */
    /* 번쩍임 */
    fx.emit(
      2,
      cx,
      cy,
      cz,
      0,
      0,
      0,
      0.32,
      70,
      [1, 0.95, 0.82],
      [1, 0.8, 0.5],
      0,
      0,
    );
    fx.emit(2, cx, cy, cz, 0, 0, 0, 0.9, 120, c1, c2, 0, 0);
    if (burstNew(fx, cx, cy, cz, type, m, c1, c2, d1, d2)) return;
    if (type === "peony") {
      shell(
        fx,
        cx,
        cy,
        cz,
        Math.round(150 * m),
        52,
        0.14,
        c1,
        c2,
        1.55,
        5,
        3.0,
        1.2,
        0.09,
      );
    } else if (type === "double") {
      shell(
        fx,
        cx,
        cy,
        cz,
        Math.round(120 * m),
        54,
        0.1,
        c1,
        c2,
        1.6,
        5,
        3.0,
        1.2,
        0.09,
      );
      shell(
        fx,
        cx,
        cy,
        cz,
        Math.round(70 * m),
        30,
        0.1,
        d1,
        d2,
        1.5,
        4,
        2.6,
        1.0,
        0,
      );
    } else if (type === "ring") {
      ring(fx, cx, cy, cz, Math.round(96 * m), 50, c1, c2, 1.5, 4, 3.0, 1.3);
      shell(
        fx,
        cx,
        cy,
        cz,
        Math.round(46 * m),
        24,
        0.2,
        d1,
        d2,
        1.4,
        3,
        2.4,
        1.0,
        0,
      );
    } else {
      /* 버들 : 금빛으로 길게 늘어지며 떨어지는 꼬리 */
      const w1 = hex(0xffd27a),
        w2 = hex(0xff5a14);
      shell(
        fx,
        cx,
        cy,
        cz,
        Math.round(104 * m),
        40,
        0.45,
        w1,
        w2,
        1.05,
        11,
        4.6,
        1.15,
        0.055,
      );
    }
    if (type === "peony" || type === "ring")
      shell(fx, cx, cy, cz, Math.round(46 * m), 20, 0.1, d1, d2, 1.7, 3, 2.6, 1.0, 0); /* 심 : 속에 다른 색 꽃 */
  }

  /* ------------------------------------------------------------------
     연출 시작 · 정리
  ------------------------------------------------------------------ */
  function setMsg(text, ms) {
    elMsg.textContent = text;
    elMsg.classList.add("show");
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => elMsg.classList.remove("show"), ms);
  }

  /* 소원 글자 5개(실제 모두의 소원에서)와 양 → 새해 숫자. 글자가 터질 때 일반 불꽃도 함께 터진다 */
  function buildScript() {
    let pool = [];
    try {
      pool = (getWishes() || []).filter(
        (x) => x && String(x).trim().length >= 2,
      );
    } catch (e) {
      pool = [];
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    pool = pool.map((x) => String(x).trim()).filter((x, i, a) => a.indexOf(x) === i); /* 같은 소원은 한 번만 */
    /* 실제 소원만 쓴다. 5개보다 적으면 있는 소원을 돌려 쓰고, 하나도 없으면 글자 없이 일반 불꽃만 터진다 */
    const picks = pool.length ? [0, 1, 2, 3, 4, 5, 6].map((i) => pool[i % pool.length]) : [];
    const k = picks.map((w, i) => registerWish(w, i));
    try { console.info("[새해] 불러온 소원 " + pool.length + "개 / 쓸 소원 " + picks.length + "개"); } catch (e) { /* silent */ }
    const wishEv = (t, i, sib, hi) => (k[i]
      ? { t, k: "shape", s: k[i], sib, hi }
      : { t, k: "pair", a: sib[0], b: sib[1], pal: i });
    /* 계획된 순서(막) : 개막 → 소원 → 절정 → 대단원. 박자에 맞춰 도착하므로 시각은 대략이다. */
    return [
      /* 1막 개막 : 차분하게 */
      /* 맨 처음 폭죽이 "새해 복 많이 받으세요" 글자로 터진다 */
      /* 맨 처음 : 아주 먼 곳에서 불꽃 하나가 길게 쏘아 올라가 크게 터지며 시작한다 */
      { t: 0.1, k: "opening" },
      /* 글자 불꽃은 약 4.5초 떠 있다. 위·아래 두 줄을 번갈아 써서 2.4초마다 하나씩 터뜨려도 겹치지 않는다 */
      { t: 4.0, k: "shape", s: registerWish("새해 복 많이 받으세요", 9), sib: ["peony", "peony"], hi: 22 },
      wishEv(6.4, 0, ["ring", "ring"], -8),
      wishEv(8.8, 1, ["peony", "peony"], 22),
      wishEv(11.2, 2, ["willow", "willow"], -8),
      wishEv(13.6, 3, ["chrysanthemum", "chrysanthemum"], 22),
      wishEv(16.0, 4, ["ring", "ring"], -8),
      wishEv(18.4, 5, ["double", "double"], 22),
      wishEv(20.8, 6, ["willow", "willow"], -8),
      { t: 23.4, k: "finale" },
    ];
  }

  function startShow() {
    phase = "show";
    showT = 0;
    elCount.classList.remove("on"); /* 카운트다운 숫자는 0에서 바로 사라진다 */
    const music = musicStart();

    const low = getQuality() >= 2;
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    /* 연등이 모여 있는 정상 쪽을 바라보게 한다 (너무 가까우면 지금 보던 방향) */
    const camp = getCamp();
    const cdx = camp.x - player.pos.x,
      cdz = camp.z - player.pos.z;
    if (Math.hypot(cdx, cdz) > 30) fwd.set(cdx, 0, cdz);
    fwd.y = 0;
    fwd.normalize();
    sys = {
      fx: makeFx(low ? 6000 : 26000),
      q: low ? 0.6 : 1,
      fwd,
      right: new THREE.Vector3(-fwd.z, 0, fwd.x),
      camStart: camera.position.clone(),
      lookStart: new THREE.Vector3(
        player.pos.x + fwd.x * 20,
        player.pos.y + 1.3,
        player.pos.z + fwd.z * 20,
      ),
      look: new THREE.Vector3(),
      high: new THREE.Vector3(),
      rockets: [],
      later: [],
      nextRocket: 1.2,
      nextSheep: 4,
      beat: music ? music.beat : 0.5,
      off: music ? music.offset : 0,
      music,
      volleys: [21.5, 23.2, 24.8, 32],
      waves: [{ t: 7, d: 1 }, { t: 14.8, d: -1 }, { t: 24, d: 1 }, { t: 30, d: -1 }],
      gerbAcc: 0,
      gerbs: low ? [] : [-100, -75, -50, -25, 0, 25, 50, 75, 100],
      sheepSide: 1,
      script: buildScript(),
      finale: false,
      fovBase: camera.fov,
    };
    scene.add(sys.fx.g.pts);
    sys.look.copy(sys.lookStart);
  }

  function endShow() {
    if (!sys) return;
    scene.remove(sys.fx.g.pts);
    sys.fx.g.geo.dispose();
    sys.fx.g.mat.dispose();
    musicStop();
    if (setSkyFly) setSkyFly(0);
    if (camera.fov !== sys.fovBase) {
      camera.fov = sys.fovBase;
      camera.updateProjectionMatrix();
    }
    sys = null;
  }

  /* 로켓이 가장 가까운 박자에 정확히 도착하도록 속도를 맞춰서 발사 목록에 넣는다 */
  function pushRocket(r) {
    /* 원근감 : 글자·모양 불꽃은 읽혀야 하니 제자리에 두고, 나머지는 앞뒤 거리를 달리해 가까운 건 크게·먼 건 작게 보이게 한다 */
    if (!r.shape && !r.text && r.type !== "text" && r.type !== "shape" && r.deep === undefined) {
      const lx = (r.x - player.pos.x) * sys.right.x + (r.z - player.pos.z) * sys.right.z;
      const h = Math.sin(Math.abs(lx) * 0.37 + 1.7) * 43758.5453;
      const f = h - Math.floor(h);
      const dz = f < 0.34 ? -55 + f * 60 : f < 0.67 ? 20 + (f - 0.34) * 100 : 90 + (f - 0.67) * 240; /* 앞 · 중 · 뒤 세 겹 (-55 ~ +170) */
      r.x += sys.fwd.x * dz;
      r.z += sys.fwd.z * dz;
      r.deep = dz;
    }
    const beat = sys.beat;
    const dly = r.delay || 0;
    const travel = (r.ty - r.y) / r.vy;
    const arrive = showT + dly + travel;
    const off = sys.off || 0;
    const snapped = Math.max(off + Math.ceil((arrive - off) / beat - 1e-6) * beat, showT + dly + 0.5);
    r.vy = (r.ty - r.y) / (snapped - showT - dly);
    sys.rockets.push(r);
  }

  /* 물결 폭죽 : 한 줄로 늘어선 불꽃이 파도처럼 차례로 터지며 높낮이가 출렁인다 (색도 한 줄로 이어진다) */
  function launchWave(dir) {
    const n = 9,
      d = rr(118, 138),
      y0 = player.pos.y - 8,
      p0 = (Math.random() * PAL.length) | 0,
      ph = rr(0, 6.28);
    for (let i = 0; i < n; i++) {
      const u = (i / (n - 1)) * 2 - 1;
      const side = dir * u * 0.85 * d;
      const ty = player.pos.y + CAM_UP - 6 + 11 * Math.sin(i * 0.95 + ph);
      pushRocket({
        x: player.pos.x + sys.fwd.x * d + sys.right.x * side,
        z: player.pos.z + sys.fwd.z * d + sys.right.z * side,
        y: y0,
        vy: 110,
        ty,
        type: i % 3 === 1 ? "chrysanthemum" : "peony",
        pal: p0 + (i >> 1),
        delay: i * sys.beat * 0.5,
        tt: 0,
      });
    }
  }

  function launchShape(name, sib, hi) {
    const d = rr(135, 150);
    const side = rr(-0.1, 0.1) * d;
    const x = player.pos.x + sys.fwd.x * d + sys.right.x * side;
    const z = player.pos.z + sys.fwd.z * d + sys.right.z * side;
    const y0 = player.pos.y - 8;
    const ty = player.pos.y + CAM_UP + 16 + (hi || 0) + rr(-2, 4);
    const vy = 150;
    const p0 = (Math.random() * PAL.length) | 0;
    pushRocket({ x, z, y: y0, vy, ty, type: name, tt: 0, deep: 0 });
    /* 같은 순간에 양옆에서 일반 불꽃이 함께 터지도록 도착 시간을 맞춘다 */
    const T = (ty - y0) / vy;
    const kinds = ["peony", "ring", "willow", "double"];
    [-1, 1].forEach((sg) => {
      const dd = rr(120, 170);
      const sd = sg * rr(0.42, 0.8) * dd;
      const ty2 = player.pos.y + CAM_UP + rr(-4, 34);
      pushRocket({
        x: player.pos.x + sys.fwd.x * dd + sys.right.x * sd,
        z: player.pos.z + sys.fwd.z * dd + sys.right.z * sd,
        y: y0,
        vy: (ty2 - y0) / T,
        ty: ty2,
        type: sib ? sib[sg < 0 ? 0 : 1] : kinds[(Math.random() * kinds.length) | 0],
        pal: sib ? p0 + (sg < 0 ? 0 : 3) : undefined,
        tt: 0,
      });
    });
  }
  /* 케이크 : 발사관 다발에서 작은 불꽃이 연달아 쏘아 올라간다 */
  function launchCake(c) {
    const d = 135, c0 = (c === undefined ? rr(-0.7, 0.7) : c) * d, p0 = (Math.random() * PAL.length) | 0;
    for (let i = 0; i < 8; i++) {
      const side = c0 + (i - 3.5) * 5;
      pushRocket({
        x: player.pos.x + sys.fwd.x * d + sys.right.x * side,
        z: player.pos.z + sys.fwd.z * d + sys.right.z * side,
        y: player.pos.y - 8,
        vy: 95,
        ty: player.pos.y + CAM_UP + rr(-4, 14),
        type: "peony",
        pal: p0 + i,
        delay: i * sys.beat * 0.25,
        tt: 0,
      });
    }
  }
  /* 데칼코마니 : 가운데 기준 +u / -u 에서 같은 종류·같은 색을 같은 순간 쏘고, 터지는 방향도 좌우 대칭으로 만든다 */
  function launchMirror(type, u, h, pal) {
    const seed = (Math.random() * 1e9) | 0;
    const d = 140;
    const sides = u === 0 ? [0] : [-1, 1];
    sides.forEach((sg) => {
      const side = sg * u * 0.8 * d;
      pushRocket({
        x: player.pos.x + sys.fwd.x * d + sys.right.x * side,
        z: player.pos.z + sys.fwd.z * d + sys.right.z * side,
        y: player.pos.y - 8,
        vy: 85,
        ty: player.pos.y + CAM_UP + h,
        type,
        pal,
        seed,
        flip: sg > 0,
        tt: 0,
      });
    });
  }

  /* 피날레 : 박자(sys.beat)에 맞춰 차오르는 5막 — ① 데칼코마니 상승 ② 케이크 + 버드나무 장막 ③ 양쪽 물결 · 새해 숫자 ④ 스트로브 일제 + 가운데로 모이는 연속 데칼코마니 ⑤ 대단원 일제 */
  function runFinale() {
    const S = sys, b = S.beat, t0 = showT;
    const at = (beats, f) => S.later.push({ t: t0 + beats * b, f });
    /* ① 좌우 대칭 불꽃이 점점 높이, 안쪽으로 모이며 올라간다 */
    [0.9, 0.75, 0.6, 0.45, 0.3, 0.15].forEach((u, i) =>
      at(i * 0.5, () => launchMirror(i % 2 ? "chrysanthemum" : "peony", u, 4 + i * 4, i * 2)));
    /* ② 케이크 세 줄기 + 금빛 버드나무 장막 */
    at(4, () => [-0.6, 0, 0.6].forEach((c) => launchCake(c)));
    for (let i = 0; i < 10; i++)
      at(6 + i * 0.5, () => launchSingle("willow", -0.9 + i * 0.2, 18 + (i % 3) * 6));
    /* ③ 양쪽에서 물결이 마주 오고, 가운데에서 새해 숫자 */
    at(9, () => launchWave(1));
    at(10.5, () => launchWave(-1));
    at(12.5, () => launchShape("year", ["chrysanthemum", "chrysanthemum"]));
    /* ④ 스트로브 일제 → 바깥에서 가운데로 모이는 빠른 데칼코마니 */
    at(15, () => launchVolley(["strobe", "peony", "chrysanthemum", "strobe", "willow", "strobe", "chrysanthemum", "peony", "strobe"]));
    const kinds = ["chrysanthemum", "peony", "strobe", "double", "colorshift"];
    for (let i = 0; i < 14; i++)
      at(17 + i * 0.25, () => launchMirror(kinds[i % kinds.length], 0.95 - i * 0.065, 6 + i * 1.6, i));
    /* ⑤ 대단원 : 케이크 · 야자수 · 크로세트가 한꺼번에, 그 위로 가장 큰 일제 사격 */
    at(21, () => [-0.8, -0.4, 0, 0.4, 0.8].forEach((c) => launchCake(c)));
    at(21.5, () => launchVolley(["palm", "crossette", "strobe", "willow", "chrysanthemum", "willow", "strobe", "crossette", "palm"]));
    at(23, () => launchVolley(["strobe", "chrysanthemum", "strobe", "peony", "strobe", "peony", "strobe", "chrysanthemum", "strobe", "peony", "strobe"]));
    [0.2, 0.5, 0.8].forEach((u, i) => at(23.5 + i * 0.5, () => launchMirror("willow", u, 22 + i * 4, i)));
  }

  /* 하나 : 가운데(u=0)에서 좌우(±1)로 얼마나 벌어지는지, h = 높이. extra 로 shape·text 같은 추가 값을 넘긴다 */
  function launchSingle(type, u, h, pal, extra) {
    const d = 140;
    const side = u * 0.8 * d;
    pushRocket(Object.assign({
      x: player.pos.x + sys.fwd.x * d + sys.right.x * side,
      z: player.pos.z + sys.fwd.z * d + sys.right.z * side,
      y: player.pos.y - 8,
      vy: 85,
      ty: player.pos.y + CAM_UP + h,
      type,
      pal,
      tt: 0,
    }, extra || {}));
  }
  /* 오프닝 : 가운데에서 아주 낮은 곳부터 하늘 끝까지 길게 솟아올라(약 3초) 크게 한 번 터진다 */
  function launchOpening() {
    launchSingle("chrysanthemum", 0, 46, 0, { y: player.pos.y - 60, vy: 50, big: 2.0 });
  }
  /* 좌우 대칭 한 쌍 : 같은 순간 양쪽에서 같은 높이로 */
  function launchPair(a, b, pal) {
    const T = 1.1;
    const y0 = player.pos.y - 8;
    const h = rr(8, 20);
    [-1, 1].forEach((sg) => {
      const d = 135;
      const side = sg * 0.62 * d;
      pushRocket({
        x: player.pos.x + sys.fwd.x * d + sys.right.x * side,
        z: player.pos.z + sys.fwd.z * d + sys.right.z * side,
        y: y0,
        vy: (player.pos.y + CAM_UP + h - y0) / T,
        ty: player.pos.y + CAM_UP + h,
        type: sg < 0 ? a : b,
        pal: pal + (sg < 0 ? 0 : 3),
        tt: 0,
      });
    });
  }
  /* 일제 사격 : 정해진 종류 5발이 부채꼴로 같은 순간 터진다 */
  function launchVolley(kinds) {
    const y0 = player.pos.y - 8, T = 1.3, p0 = (Math.random() * PAL.length) | 0;
    kinds.forEach((type, k) => {
      const d = 135;
      const u = (k / (kinds.length - 1)) * 2 - 1;
      const ty = player.pos.y + CAM_UP + 22 - Math.abs(u) * 14;
      pushRocket({
        x: player.pos.x + sys.fwd.x * d + sys.right.x * u * 0.8 * d,
        z: player.pos.z + sys.fwd.z * d + sys.right.z * u * 0.8 * d,
        y: y0,
        vy: (ty - y0) / T,
        ty,
        type,
        pal: p0 + k,
        tt: 0,
      });
    });
  }
  function launchRocket() {
    const d = rr(120, 190);
    const side = (Math.random() < 0.5 ? -1 : 1) * rr(0.4, 0.85) * d;
    const x = player.pos.x + sys.fwd.x * d + sys.right.x * side;
    const z = player.pos.z + sys.fwd.z * d + sys.right.z * side;
    const ty = player.pos.y + CAM_UP + rr(-6, 42);
    const r = ["peony", "chrysanthemum", "chrysanthemum", "palm", "palm", "crackle", "waterfall", "colorshift", "colorshift", "ring", "willow", "double", "spiral", "comet", "strobe", "horsetail", "mine"];
    pushRocket({
      x,
      z,
      y: player.pos.y - 8,
      vy: rr(62, 78),
      ty,
      type: r[(Math.random() * r.length) | 0],
      tt: 0,
    });
  }

  function stepShow(dt) {
    const S = sys;
    showT += dt;
    const t = showT;

    /* 예약된 일 : 크로세트 분열, 피날레의 박자별 발사 */
    for (let i = S.later.length - 1; i >= 0; i--) {
      if (t >= S.later[i].t) S.later.splice(i, 1)[0].f();
    }

    /* 계획표대로 : 시각이 된 항목을 차례로 실행한다 */
    while (S.script.length && t >= S.script[0].t) {
      const ev = S.script.shift();
      if (ev.k === "shape") launchShape(ev.s, ev.sib, ev.hi);
      else if (ev.k === "opening") launchOpening();
      else if (ev.k === "single") launchSingle(ev.type, ev.u, ev.h, ev.pal);
      else if (ev.k === "pair") launchPair(ev.a, ev.b, ev.pal);
      else if (ev.k === "wave") launchWave(ev.d);
      else if (ev.k === "volley") launchVolley(ev.kinds);
      else if (ev.k === "cake") launchCake(ev.c);
      else if (ev.k === "finale") runFinale();
      else if (ev.k === "mirror") launchMirror(ev.type, ev.u, ev.h, ev.pal);
    }
    /* 지상 분수 : 지평선에 늘어선 분수가 색을 바꿔 가며 솟는다. 중반부터 시작해 피날레에서 가장 높고 화려해진다 */
    if (S.gerbs.length && t > 6 && t < SHOW_SECS - 3) {
      const peak = t > 23 ? 1.5 : t > 15 ? 1.15 : 0.8; /* 갈수록 높고 빽빽하게 */
      S.gerbAcc += dt * 90 * peak;
      const per = Math.floor(S.gerbAcc);
      S.gerbAcc -= per;
      const dd = 108;
      S.gerbs.forEach((off, gi) => {
        const gx = player.pos.x + S.fwd.x * dd + S.right.x * off;
        const gz = player.pos.z + S.fwd.z * dd + S.right.z * off;
        const gy = floorAt(gx, gz) + 0.6;
        const pal = PAL[(gi + Math.floor(t / 1.6)) % PAL.length]; /* 분수마다 다른 색, 1.6초마다 바뀐다 */
        const c1 = hex(pal[0]), c2 = hex(pal[1]);
        const pulse = 0.75 + 0.25 * Math.sin(t * 6 + gi * 1.3); /* 분수가 숨 쉬듯 출렁인다 */
        for (let k = 0; k < per; k++) {
          const sp = rr(26, 40) * peak * pulse;
          const a = rr(0, 6.2832), cone = rr(2, 9) * peak; /* 부채꼴로 퍼짐 */
          S.fx.emit(1, gx, gy, gz, Math.cos(a) * cone, sp, Math.sin(a) * cone, rr(1.1, 1.9), 1.0, c1, c2, 0.35, 15, 0);
          if (k % 3 === 0) /* 하얗게 달궈진 중심 */
            S.fx.emit(1, gx, gy, gz, rr(-2, 2), sp * 1.1, rr(-2, 2), rr(0.7, 1.1), 0.9, [1.3, 1.25, 1.1], [1, 0.8, 0.4], 0.4, 15, 0);
        }
        S.fx.emit(2, gx, gy + 1, gz, 0, 0, 0, 0.12, 9 * peak, c1, c2, 0, 0, 0); /* 바닥을 비추는 번쩍임 */
      });
    }
    /* 로켓 상승 + 불씨 꼬리 */
    const warm = [1, 0.78, 0.4],
      dark = [0.9, 0.3, 0.05];
    for (let i = S.rockets.length - 1; i >= 0; i--) {
      const r = S.rockets[i];
      if (r.delay > 0) {
        r.delay -= dt; /* 물결 : 차례로 늦게 출발 */
        continue;
      }
      r.y += r.vy * dt;
      r.tt -= dt;
      S.fx.emit(
        2,
        r.x,
        r.y,
        r.z,
        0,
        0,
        0,
        0.05,
        r.big ? 8 : 3.4, /* 오프닝 로켓은 머리가 크고 밝게 */
        [1, 0.9, 0.6],
        [1, 0.7, 0.3],
        0,
        0,
      );
      if (r.tt <= 0) {
        r.tt = r.big ? 0.008 : 0.025; /* 오프닝은 꼬리를 촘촘하게 */
        S.fx.emit(
          1,
          r.x,
          r.y,
          r.z,
          rr(-2, 2),
          rr(-8, -3),
          rr(-2, 2),
          r.big ? rr(1.4, 2.2) : rr(0.6, 1.1),
          r.big ? 2.2 : 1.1,
          warm,
          dark,
          1.6,
          2,
        );
      }
      if (r.y >= r.ty) {
        forcedPal = r.pal === undefined ? -1 : r.pal;
        burst(S.fx, r.x, r.y, r.z, r.type, r.big ? S.q * 1.7 : S.q, r); /* 오프닝은 입자를 훨씬 촘촘하게 */
        forcedPal = -1;
        S.rockets.splice(i, 1);
      }
    }
    S.fx.step(dt, t);
    S.fx.g.mat.uniforms.uPx.value = pxScale();
  }

  const elApp = document.getElementById("app");
  elPill.hidden = false;

  return {
    active: true,

    /* 카운트다운이 이미 시작됐거나 불꽃이 터질 시간대인지 (이때 들어오면 시작 화면을 건너뛴다) */
    inEventWindow() {
      const remain = target.at - Date.now();
      return remain <= COUNT_SECS * 1000 && -remain <= LATE_GRACE_MS;
    },

    /* 연출 중 카메라 : 하늘 높이 떠올라 불꽃과 등불을 내려다보지 않고 마주 본다. 쓰고 있으면 true */
    camera(dt, camPos) {
      if (!sys || phase !== "show" || isBusy()) return false;
      const t = showT;
      const S = sys;
      const rise = smooth(t / 7);
      const back = 16;
      S.high.set(
        player.pos.x - S.fwd.x * back,
        player.pos.y + CAM_UP,
        player.pos.z - S.fwd.z * back,
      );
      const sway = Math.sin(t * 0.25) * 2.2;
      const goalLook = new THREE.Vector3(
        S.high.x + S.fwd.x * 120 + S.right.x * sway * 6,
        S.high.y + 16,
        S.high.z + S.fwd.z * 120 + S.right.z * sway * 6,
      );
      const pos = new THREE.Vector3().lerpVectors(S.camStart, S.high, rise);
      pos.x += S.right.x * sway;
      pos.z += S.right.z * sway;
      const look = new THREE.Vector3().lerpVectors(S.lookStart, goalLook, rise);
      /* 세로로 긴 폰 화면은 가로 시야가 좁아 폭죽이 잘리므로, 화면이 길수록 시야각을 더 넓힌다 (가로 화면은 그대로) */
      const wide = camera.aspect < 1 ? Math.min(28, (1 - camera.aspect) * 60) : 0;
      let fov = S.fovBase + (9 + wide) * rise;
      /* 마무리 : 원래 시점으로 내려온다 */
      const back0 = t - SHOW_SECS;
      if (back0 > 0) {
        const e = smooth(back0 / RETURN_SECS);
        const n = normalCam();
        pos.lerp(n.pos, e);
        look.lerp(n.look, e);
        fov = S.fovBase + (9 + wide) * (1 - e);
      }
      S.look.lerp(look, 1 - Math.exp(-dt * 6));
      camPos.copy(pos);
      camera.position.copy(pos);
      camera.lookAt(S.look);
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      return true;
    },

    update(dt) {
      const remain = target.at - Date.now();
      /* 음악을 미리 내려받아 둔다 (시작할 때 끊기지 않도록) */
      if (!prepped && musicPrep && !isBusy()) { prepped = true; musicPrep(); }

      /* 카운트다운이 시작되기 5초 전부터 배경음악을 5초에 걸쳐 서서히 줄인다 */
      if (!bgmFaded && phase === "wait" && remain <= (COUNT_SECS + 5) * 1000 && remain > 0) {
        bgmFaded = true;
        if (bgmFadeOut) bgmFadeOut(5000);
      }

      if (phase === "wait" || phase === "count") {
        if (remain <= 0) {
          if (-remain <= LATE_GRACE_MS) {
            if (phase === "wait") night0 = getNight();
            startShow();
          } else {
            phase = "done";
          }
        } else if (remain <= COUNT_SECS * 1000) {
          if (phase === "wait") {
            phase = "count";
            elCount.classList.add("on");
            night0 = getNight();
          }
          const sec = Math.ceil(remain / 1000);
          if (sec !== lastSec) {
            lastSec = sec;
            elNum.textContent = String(sec);
            elNum.classList.remove("tick");
            void elNum.offsetWidth;
            elNum.classList.add("tick");
            bell(sec <= 3 ? 880 : 660, 0, 0.5, sec <= 3 ? 0.16 : 0.1);
          }
          /* 카운트다운이 진행될수록 하늘이 어두워진다 */
          countK = 1 - remain / (COUNT_SECS * 1000);
          if (!isBusy())
            applyNight(night0 + (1 - night0) * 0.55 * smooth(countK));
        }
      }

      /* 카운트다운·연출 중에는 나침반 등 안내를 숨긴다 */
      elApp.classList.toggle("nyfocus", phase === "count" || phase === "show");

      /* 상단 알림 */
      if (phase === "wait" || phase === "count") {
        const s = Math.max(0, Math.ceil(remain / 1000));
        elPill.textContent =
          "🎍 새해까지 " +
          pad(Math.floor(s / 3600)) +
          ":" +
          pad(Math.floor(s / 60) % 60) +
          ":" +
          pad(s % 60) +
          "\n🔊 소리를 켜고 감상하세요";
        elApp.classList.add("nypill");
      } else {
        elPill.hidden = true;
        elApp.classList.remove("nypill");
      }

      if (phase !== "show") return;

      stepShow(dt);

      /* 모여 있던 풍등이 사방으로 흩어져 날아간다 (끝나면 제자리로 돌아온다) */
      if (setSkyFly)
        setSkyFly(
          showT <= SHOW_SECS
            ? smooth((showT - 1) / (SHOW_SECS - 4))
            : 1 - smooth((showT - SHOW_SECS) / RETURN_SECS),
        );

      /* 밤하늘 : 연출 동안 완전한 밤으로, 끝나면 원래대로 */
      if (!isBusy()) {
        const up = 0.55 + 0.45 * smooth(showT / 4);
        const down =
          showT > SHOW_SECS ? smooth((showT - SHOW_SECS) / RETURN_SECS) : 0;
        applyNight(night0 + (1 - night0) * up * (1 - down));
      }

      if (showT >= SHOW_SECS + RETURN_SECS) {
        phase = "done";
        if (!isBusy()) applyNight(night0);
        endShow();
      }
    },
  };
}
