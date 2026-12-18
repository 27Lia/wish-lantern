/* =========================================================
   소원 등불 · 오디오 (Web Audio API 합성 효과음)
   game.js 에서 분리된 모듈 : 종소리·발소리·점프·공중제비·모닥불·피날레
   ========================================================= */
let actx = null;
let muted = false;
let noiseBuf = null;

export function audioInit() {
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

export function bell(freq, when, dur, gain) {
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

export function sfxCollect(n) {
  audioInit();
  if (!actx || muted) return;
  const base = 784 * Math.pow(2, n / 12);
  bell(base, actx.currentTime, 1.15, 0.15);
  bell(base * 1.5, actx.currentTime + 0.085, 0.95, 0.1);
}

export function sfxStep() {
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

export function sfxJump() {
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
export function sfxFlip() {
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

export function sfxIgnite() {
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

export function sfxFinale() {
  audioInit();
  if (!actx || muted) return;
  const t0 = actx.currentTime;
  const melody = [523, 659, 784, 1046, 1318];
  melody.forEach((f, i) => {
    bell(f, t0 + i * 0.13, 1.4, 0.13);
    bell(f / 2, t0 + i * 0.13, 1.0, 0.05);
  });
}

/* 멀리서 터지는 불꽃 : 낮은 '쿵' + 뒤이어 자글자글 (delay 초 뒤, power 0~1) */
export function sfxBoom(delay, power) {
  if (!actx || muted || !noiseBuf) return;
  const p = power === undefined ? 0.7 : power;
  const t0 = actx.currentTime + (delay || 0);
  const src = actx.createBufferSource();
  src.buffer = noiseBuf;
  const lp = actx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(520, t0);
  lp.frequency.exponentialRampToValueAtTime(90, t0 + 0.7);
  const g = actx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.2 * p, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.85);
  src.connect(lp); lp.connect(g); g.connect(actx.destination);
  src.start(t0); src.stop(t0 + 0.9);
  const o = actx.createOscillator();
  const og = actx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(95, t0);
  o.frequency.exponentialRampToValueAtTime(38, t0 + 0.5);
  og.gain.setValueAtTime(0.0001, t0);
  og.gain.exponentialRampToValueAtTime(0.16 * p, t0 + 0.02);
  og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
  o.connect(og); og.connect(actx.destination);
  o.start(t0); o.stop(t0 + 0.65);
  /* 자글자글 : 짧은 고음 잡음 여러 번 */
  for (let i = 0; i < 7; i++) {
    const tc = t0 + 0.18 + Math.random() * 0.9;
    const s2 = actx.createBufferSource();
    s2.buffer = noiseBuf;
    const hp = actx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3800 + Math.random() * 2500;
    const g2 = actx.createGain();
    g2.gain.setValueAtTime(0.0001, tc);
    g2.gain.exponentialRampToValueAtTime(0.03 * p, tc + 0.004);
    g2.gain.exponentialRampToValueAtTime(0.0001, tc + 0.05);
    s2.connect(hp); hp.connect(g2); g2.connect(actx.destination);
    s2.start(tc); s2.stop(tc + 0.06);
  }
}

/* 새해 연출 음악 : Liquid Flame (Of Far Different Nature, CC0) 앞 40초를 편집 없이 그대로 쓴다.
   분석한 박자는 125BPM, 첫 박은 0초 근처이며 불꽃은 이 박자에 맞춰 터진다. */
export const MUSIC_BPM = 125;
const MUSIC_VOL = 0.9;
const MUSIC_FIRST_BEAT = 0;     /* 파일의 첫 박 위치(초) */
const DRUMS_URL = './newyear-liquid.mp3?v=20261217zq';
let drumBuf = null, musicLoading = false;
let musicNodes = null;
let musicEl = null;   /* Web Audio 로 못 쓸 때의 대비용 */

/* 연출 전에 미리 내려받아 디코딩해 둔다 (시작할 때 끊기지 않게) */
export function musicPreload() {
  if (musicLoading || drumBuf) return;
  audioInit();
  if (!actx) return;
  musicLoading = true;
  fetch(DRUMS_URL).then((r) => r.arrayBuffer())
    .then((ab) => new Promise((res, rej) => actx.decodeAudioData(ab, res, rej)))
    .then((b) => { drumBuf = b; }).catch(() => {});
}

export function musicNewYear() {
  audioInit();
  const beat = 60 / MUSIC_BPM;
  if (actx && drumBuf) {
    const lead = 0.1;
    const t0 = actx.currentTime + lead;
    const master = actx.createGain();
    master.gain.setValueAtTime(0.0001, t0);
    master.gain.linearRampToValueAtTime(1, t0 + 0.4);
    const mg = actx.createGain();   /* 음소거 전용 : 페이드 값과 따로 둬서 껐다 켜도 소리가 돌아온다 */
    mg.gain.value = muted ? 0 : 1;
    master.connect(mg); mg.connect(actx.destination);
    const d = actx.createBufferSource();
    d.buffer = drumBuf;
    const g = actx.createGain();
    g.gain.value = MUSIC_VOL;
    d.connect(g); g.connect(master);
    d.start(t0);
    musicNodes = { master, mg, srcs: [d] };
    return { beat, offset: lead + MUSIC_FIRST_BEAT, dur: 40 };
  }
  /* 아직 못 내려받았으면 일반 재생 */
  try {
    musicEl = new Audio(DRUMS_URL);
    musicEl.volume = MUSIC_VOL;
    if (muted) return { beat, offset: MUSIC_FIRST_BEAT + 0.15, dur: 40 };
    const p = musicEl.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (e) { musicEl = null; return null; }
  return { beat, offset: MUSIC_FIRST_BEAT + 0.15, dur: 40 };
}
export function musicStop() {
  if (musicNodes && actx) {
    const n = musicNodes;
    musicNodes = null;
    try {
      n.master.gain.cancelScheduledValues(actx.currentTime);
      n.master.gain.setValueAtTime(n.master.gain.value, actx.currentTime);
      n.master.gain.linearRampToValueAtTime(0.0001, actx.currentTime + 0.8);
      n.srcs.forEach((s) => { try { s.stop(actx.currentTime + 0.9); } catch (e) { /* silent */ } });
    } catch (e) { /* silent */ }
  }
  const a = musicEl;
  if (!a) return;
  musicEl = null;
  let v = a.volume;
  const iv = setInterval(() => {
    v -= 0.08;
    if (v <= 0) { clearInterval(iv); try { a.pause(); } catch (e) { /* silent */ } }
    else { try { a.volume = v; } catch (e) { /* silent */ } }
  }, 60);
}

/* ---- game.js 가 쓰는 상태 접근자 ---- */
export function isMuted() { return muted; }
export function setMuted(v) {
  muted = !!v;
  if (musicEl) { try { if (muted) musicEl.pause(); else musicEl.play(); } catch (e) { /* silent */ } }
  if (musicNodes && actx) {
    try {
      const gn = musicNodes.mg.gain;
      gn.cancelScheduledValues(actx.currentTime);
      gn.setValueAtTime(muted ? 0 : 1, actx.currentTime);
    } catch (e) { /* silent */ }
  }
  return muted;
}
/* 탭이 숨겨질 때 일시정지 / 돌아오면 재개 : 실제로 멈췄는지(true) 돌려준다 */
export function audioSuspend() {
  try {
    if (actx && actx.state === 'running') { actx.suspend(); return true; }
  } catch (e) { /* silent */ }
  return false;
}
export function audioResume() {
  try { if (actx) actx.resume(); } catch (e) { /* silent */ }
}
