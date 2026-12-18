/* 새해 카운트다운 이벤트
 *  - 12월 31일 하루 동안: 상단에 '새해까지 남은 시간'이 뜨고, 자정 10초 전부터 큰 숫자 카운트다운
 *  - 자정(1월 1일 0시): 카메라가 하늘 높이 떠올라 밤하늘이 되고, 등불이 아래에서 강물처럼 떠오르며
 *    하늘 곳곳에서 불꽃(모란·고리·버들·겹꽃)이 터진다
 *  - 1월 1일 0~3시: '새해 복 많이 받으세요' 표시만
 *  - 테스트: ?ny=15  → 접속 15초 뒤를 '자정'으로 보고 같은 연출을 실행
 */

const COUNT_SECS = 10; /* 큰 숫자 카운트다운 시작 */
const SHOW_SECS = 36; /* 축하 연출 길이 */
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
const LANT_TINT = [
  [1, 1, 1],
  [1, 0.82, 0.9],
  [0.92, 0.86, 1],
  [0.86, 1, 0.93],
  [0.86, 0.94, 1],
  [1, 0.95, 0.8],
];

function pad(n) {
  return String(n).padStart(2, "0");
}
const smooth = (x) => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};
const rr = (a, b) => a + Math.random() * (b - a);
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
    sfxFinale,
    sfxBoom,
    getQuality,
    isBusy,
    getNight,
    applyNight,
    normalCam,
    getWishes,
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
      float soft = pow(1.0 - r, 3.2) + pow(1.0 - r, 1.6) * 0.32;
      float crisp = smoothstep(1.0, 0.62, r);
      float core = mix(pow(1.0 - r, 3.2), crisp, vS);
      float a = mix(soft, crisp, vS);
      gl_FragColor = vec4(vC + core * mix(0.55, 0.22, vS), a * vA);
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
      S.s0[i] = size;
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
          a = k * k;
          sz = S.s0[i] * (1.7 - 0.7 * k);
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
      const sp = speed * (1 + (Math.random() - 0.5) * spread);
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
    sheep: {
      w: 160,
      h: 160,
      E: 27,
      draw(c) {
        /* 귀 → 구름 같은 양털 → 얼굴 → 눈(검정은 점에서 빠져 구멍이 된다) · 볼 */
        c.fillStyle = "#ffc9aa";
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
        c.fillStyle = "#ffffff";
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * 6.2832 - 1.5708;
          c.beginPath();
          c.arc(80 + Math.cos(a) * 42, 76 + Math.sin(a) * 38, 24, 0, 6.2832);
          c.fill();
        }
        c.beginPath();
        c.arc(80, 78, 46, 0, 6.2832);
        c.fill();
        c.fillStyle = "#ffd9bf";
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
  /* 소원을 불꽃 글자로 : 줄바꿈(한 줄 10자·최대 2줄) 후 캔버스에 써서 점으로 뽑는다 */
  const DEFAULT_WISHES = [
    "올해는 마음 편히 웃는 날이 많기를",
    "사랑하는 사람들 모두 건강하기를",
    "하고 싶은 일을 하나씩 이루기를",
    "좋은 일이 가득한 한 해가 되기를",
  ];
  function wrapWish(text) {
    let t = String(text || "")
      .replace(/\s+/g, " ")
      .trim();
    if (t.length > 20) t = t.slice(0, 19) + "…";
    const words = t.split(" ");
    const lines = [];
    let cur = "";
    words.forEach((w) => {
      while (w.length > 10) {
        if (cur) {
          lines.push(cur);
          cur = "";
        }
        lines.push(w.slice(0, 10));
        w = w.slice(10);
      }
      if (!cur) cur = w;
      else if ((cur + " " + w).length <= 10) cur += " " + w;
      else {
        lines.push(cur);
        cur = w;
      }
    });
    if (cur) lines.push(cur);
    return lines.slice(0, 2);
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
      size: 0.46,
      fast: true,
      E: Math.min(15, 36 / (w / h)),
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
    sfxBoom(0.3, 1);
  }

  function burst(fx, cx, cy, cz, type, q) {
    if (SHAPES[type]) {
      shapeBurst(fx, cx, cy, cz, type, q);
      return;
    }
    const pal = PAL[(Math.random() * PAL.length) | 0];
    const pal2 = PAL[(Math.random() * PAL.length) | 0];
    const c1 = hex(pal[0]),
      c2 = hex(pal[1]);
    const d1 = hex(pal2[0]),
      d2 = hex(pal2[1]);
    const m = q; /* 입자 수 배율 */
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
    sfxBoom(0.3 + Math.random() * 0.25, type === "willow" ? 0.6 : 0.8);
  }

  /* ------------------------------------------------------------------
     등불 : 아래에서 강물처럼 떠오르는 종이 등불 (한 번에 그림)
  ------------------------------------------------------------------ */
  function makeLanterns(n) {
    const geo = new THREE.CylinderGeometry(0.62, 0.42, 1.25, 10, 1, false);
    const cols = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const y = geo.attributes.position.getY(i);
      const t = (y + 0.625) / 1.25; /* 0 아래 · 1 위 */
      cols[i * 3] = 1;
      cols[i * 3 + 1] = 0.96 - t * 0.5;
      cols[i * 3 + 2] = 0.72 - t * 0.5;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      fog: false,
      toneMapped: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.frustumCulled = false;
    const halo = makeGlow(n);
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    const base = Math.atan2(fwd.x, fwd.z);
    const list = [];
    for (let i = 0; i < n; i++) {
      const a =
        base +
        (Math.random() < 0.7
          ? (Math.random() - 0.5) * 2.2
          : Math.random() * 6.28);
      const r = rr(10, 95);
      const x = player.pos.x + Math.sin(a) * r;
      const z = player.pos.z + Math.cos(a) * r;
      const tint = LANT_TINT[(Math.random() * LANT_TINT.length) | 0];
      mesh.setColorAt(i, new THREE.Color(tint[0], tint[1], tint[2]));
      list.push({
        x,
        z,
        y0: floorAt(x, z) + 0.6,
        s: rr(1.1, 2.1),
        delay: rr(0, 15),
        speed: rr(4.4, 7.6),
        ph: Math.random() * 6.28,
        tint,
        spin: rr(-0.4, 0.4),
      });
    }
    mesh.instanceColor.needsUpdate = true;
    return { mesh, geo, mat, halo, list, dummy: new THREE.Object3D() };
  }

  function updateLanterns(L, t, py) {
    const top = py + CAM_UP + 85;
    L.list.forEach((l, i) => {
      const a = t - l.delay;
      const D = L.dummy;
      if (a < 0) {
        D.position.set(l.x, -999, l.z);
        D.scale.setScalar(0.0001);
        D.updateMatrix();
        L.mesh.setMatrixAt(i, D.matrix);
        L.halo.alp[i] = 0;
        L.halo.siz[i] = 0;
        return;
      }
      const ease = Math.min(1, a / 3.5);
      const y = l.y0 + a * l.speed * (0.45 + 0.55 * ease);
      const px = l.x + Math.sin(a * 0.35 + l.ph) * 2.6 + a * 0.5;
      const pz = l.z + Math.cos(a * 0.3 + l.ph) * 2.2;
      const grow = smooth(a / 1.2);
      const fade = Math.min(1, Math.max(0, (top - y) / 14));
      const sc = l.s * grow * fade;
      D.position.set(px, y, pz);
      D.rotation.set(
        Math.sin(a * 0.8 + l.ph) * 0.07,
        a * l.spin,
        Math.cos(a * 0.7 + l.ph) * 0.07,
      );
      D.scale.set(sc, sc, sc);
      D.updateMatrix();
      L.mesh.setMatrixAt(i, D.matrix);
      const fl =
        0.82 + 0.18 * Math.sin(t * 7 + l.ph * 3) * Math.sin(t * 3.1 + l.ph);
      const h = L.halo;
      h.pos[i * 3] = px;
      h.pos[i * 3 + 1] = y - 0.1 * sc;
      h.pos[i * 3 + 2] = pz;
      h.col[i * 3] = 1;
      h.col[i * 3 + 1] = 0.66 * l.tint[1] + 0.2;
      h.col[i * 3 + 2] = 0.32 * l.tint[2] + 0.05;
      h.alp[i] = 0.5 * fl * fade * grow;
      h.siz[i] = 7.5 * l.s * fade * grow;
    });
    L.mesh.instanceMatrix.needsUpdate = true;
    const h = L.halo;
    h.geo.attributes.position.needsUpdate = true;
    h.geo.attributes.aColor.needsUpdate = true;
    h.geo.attributes.aSize.needsUpdate = true;
    h.geo.attributes.aAlpha.needsUpdate = true;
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
    const picks = pool.slice(0, 5);
    while (picks.length < 5)
      picks.push(DEFAULT_WISHES[picks.length % DEFAULT_WISHES.length]);
    const k = picks.map((w, i) => registerWish(w, i));
    return [
      { t: 2, s: k[0] },
      { t: 5.5, s: k[1] },
      { t: 9, s: k[2] },
      { t: 12.5, s: "sheep" },
      { t: 16, s: k[3] },
      { t: 19.5, s: k[4] },
      { t: 26, s: "year" },
    ];
  }

  function startShow() {
    phase = "show";
    showT = 0;
    elCount.classList.remove("on"); /* 카운트다운 숫자는 0에서 바로 사라진다 */
    setMsg("새해 복 많이 받으세요", 1000);
    sfxFinale();

    const low = getQuality() >= 2;
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    sys = {
      fx: makeFx(low ? 5200 : 12000),
      L: makeLanterns(low ? 70 : 150),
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
      nextRocket: 1.2,
      script: buildScript(),
      finale: false,
      fovBase: camera.fov,
    };
    scene.add(sys.fx.g.pts);
    scene.add(sys.L.mesh);
    scene.add(sys.L.halo.pts);
    sys.look.copy(sys.lookStart);
  }

  function endShow() {
    if (!sys) return;
    scene.remove(sys.fx.g.pts);
    sys.fx.g.geo.dispose();
    sys.fx.g.mat.dispose();
    scene.remove(sys.L.mesh);
    sys.L.geo.dispose();
    sys.L.mat.dispose();
    sys.L.mesh.dispose();
    scene.remove(sys.L.halo.pts);
    sys.L.halo.geo.dispose();
    sys.L.halo.mat.dispose();
    if (camera.fov !== sys.fovBase) {
      camera.fov = sys.fovBase;
      camera.updateProjectionMatrix();
    }
    sys = null;
  }

  function launchShape(name) {
    const d = rr(135, 150);
    const side = rr(-0.1, 0.1) * d;
    const x = player.pos.x + sys.fwd.x * d + sys.right.x * side;
    const z = player.pos.z + sys.fwd.z * d + sys.right.z * side;
    const y0 = player.pos.y - 8;
    const ty = player.pos.y + CAM_UP + 16 + rr(-2, 4);
    const vy = 150;
    sys.rockets.push({ x, z, y: y0, vy, ty, type: name, tt: 0 });
    /* 같은 순간에 양옆에서 일반 불꽃이 함께 터지도록 도착 시간을 맞춘다 */
    const T = (ty - y0) / vy;
    const kinds = ["peony", "ring", "willow", "double"];
    [-1, 1].forEach((sg) => {
      const dd = rr(120, 170);
      const sd = sg * rr(0.42, 0.8) * dd;
      const ty2 = player.pos.y + CAM_UP + rr(-4, 34);
      sys.rockets.push({
        x: player.pos.x + sys.fwd.x * dd + sys.right.x * sd,
        z: player.pos.z + sys.fwd.z * dd + sys.right.z * sd,
        y: y0,
        vy: (ty2 - y0) / T,
        ty: ty2,
        type: kinds[(Math.random() * kinds.length) | 0],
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
    const r = ["peony", "peony", "ring", "willow", "willow", "double"];
    sys.rockets.push({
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

    /* 모양 불꽃은 정해 둔 순서로 : 소원 글자 → 양 → 소원 글자 → 새해 숫자 */
    while (S.script.length && t >= S.script[0].t)
      launchShape(S.script.shift().s);
    /* 모양이 또렷하게 보이도록 그 앞뒤로는 일반 불꽃을 쉬고, 마지막에 한꺼번에 터뜨린다 */
    const randomOk = true;
    if (t < SHOW_SECS - 3 && randomOk) {
      S.nextRocket -= dt;
      if (S.nextRocket <= 0) {
        const fin = t > 22 && t < 26;
        const n = fin ? 2 : 1;
        for (let k = 0; k < n; k++) launchRocket();
        S.nextRocket = fin ? rr(0.2, 0.4) : rr(0.7, 1.3);
      }
    }
    /* 로켓 상승 + 불씨 꼬리 */
    const warm = [1, 0.78, 0.4],
      dark = [0.9, 0.3, 0.05];
    for (let i = S.rockets.length - 1; i >= 0; i--) {
      const r = S.rockets[i];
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
        3.4,
        [1, 0.9, 0.6],
        [1, 0.7, 0.3],
        0,
        0,
      );
      if (r.tt <= 0) {
        r.tt = 0.025;
        S.fx.emit(
          1,
          r.x,
          r.y,
          r.z,
          rr(-2, 2),
          rr(-8, -3),
          rr(-2, 2),
          rr(0.6, 1.1),
          1.1,
          warm,
          dark,
          1.6,
          2,
        );
      }
      if (r.y >= r.ty) {
        burst(S.fx, r.x, r.y, r.z, r.type, S.q);
        S.rockets.splice(i, 1);
      }
    }
    S.fx.step(dt, t);
    S.fx.g.mat.uniforms.uPx.value = pxScale();
    updateLanterns(S.L, t, player.pos.y);
    S.L.halo.mat.uniforms.uPx.value = S.fx.g.mat.uniforms.uPx.value;
  }

  const elApp = document.getElementById("app");
  elPill.hidden = false;

  return {
    active: true,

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
      let fov = S.fovBase + 9 * rise;
      /* 마무리 : 원래 시점으로 내려온다 */
      const back0 = t - SHOW_SECS;
      if (back0 > 0) {
        const e = smooth(back0 / RETURN_SECS);
        const n = normalCam();
        pos.lerp(n.pos, e);
        look.lerp(n.look, e);
        fov = S.fovBase + 9 * (1 - e);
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

      if (phase === "wait" || phase === "count") {
        if (remain <= 0) {
          if (-remain <= LATE_GRACE_MS) {
            if (phase === "wait") night0 = getNight();
            startShow();
          } else {
            phase = "done";
            if (-remain < AFTER_MS) setMsg("새해 복 많이 받으세요", 2200);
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
          pad(s % 60);
      } else {
        elPill.hidden = true;
      }

      if (phase !== "show") return;

      stepShow(dt);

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
