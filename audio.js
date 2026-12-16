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

/* ---- game.js 가 쓰는 상태 접근자 ---- */
export function isMuted() { return muted; }
export function setMuted(v) { muted = !!v; return muted; }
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

/* ---------------- 스케이트 : 속도에 따라 높낮이·볼륨이 변하는 얼음 긁는 소리 ---------------- */
let skate = null;
export function sfxSkateUpdate(speed, grounded) {
  if (!actx || !noiseBuf) return;
  if (!skate) {
    const src = actx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const bp = actx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    const g = actx.createGain();
    g.gain.value = 0;
    src.connect(bp); bp.connect(g); g.connect(actx.destination);
    src.start();
    skate = { src, bp, g };
  }
  const t = actx.currentTime;
  const k = Math.min(1, speed / 14);
  const vol = muted || !grounded ? 0 : Math.min(1, speed / 2.5) * (0.018 + k * 0.07);
  skate.bp.frequency.setTargetAtTime(1300 + k * 2600, t, 0.08);
  skate.g.gain.setTargetAtTime(vol, t, 0.06);
}
export function sfxSkateStop() {
  if (!actx || !skate) return;
  skate.g.gain.setTargetAtTime(0, actx.currentTime, 0.05);
}
