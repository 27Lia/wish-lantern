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

/* 새해 연출 음악 : 저작권 없는 곡(CC0)을 36초 길이로 잘라 쓴다.
   곡의 박자(분석값 약 104BPM, 첫 박 0.277초)를 알려 줘서 불꽃이 박자에 맞춰 터지게 한다. */
export const MUSIC_BPM = 104;
const MUSIC_OFFSET = 0.277;
const MUSIC_VOL = 0.75;
let musicEl = null;
export function musicNewYear() {
  if (muted) return null;
  try {
    musicEl = new Audio('./newyear-music.mp3?v=20261217m');
    musicEl.volume = MUSIC_VOL;
    const p = musicEl.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (e) { musicEl = null; return null; }
  return { beat: 60 / MUSIC_BPM, offset: MUSIC_OFFSET, dur: 38 };
}
export function musicStop() {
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
  if (musicEl && muted) { try { musicEl.pause(); } catch (e) { /* silent */ } }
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
