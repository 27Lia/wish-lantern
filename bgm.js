/* =========================================================
   배경음악 (BGM)
   브라우저 자동재생 정책 때문에 '게임 시작' 클릭(첫 사용자 제스처) 순간에 재생을 시작한다.
   사운드 토글·탭 숨김과 연동: 음소거/숨김 → pause, 해제/복귀 → 이어서 재생.
   ========================================================= */

const BGM_SRC = './bgm-wish-lantern.mp3?v=20261216zd';
const BGM_VOLUME = 0.3;

export function createBgm({ isMuted, isHidden }) {
  let bgm = null;
  let wanted = false;        /* 게임 시작 버튼을 누른 뒤 = BGM 재생 의도 있음 */

  function ensure() {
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

  function play() {
    if (!wanted || isMuted() || isHidden()) return;
    const a = ensure();
    if (!a) return;
    try {
      a.volume = BGM_VOLUME;
      const p = a.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) { /* silent */ }
  }

  function pause() {
    if (!bgm) return;
    try { bgm.pause(); } catch (e) { /* silent */ }
  }

  /* 게임 시작(첫 사용자 제스처)에서만 호출 */
  function start() {
    wanted = true;
    play();
  }

  function debugInfo() {
    return bgm ? {
      paused: bgm.paused, muted: bgm.muted, volume: bgm.volume, loop: bgm.loop, ended: bgm.ended,
      currentTime: bgm.currentTime, duration: bgm.duration, readyState: bgm.readyState, src: bgm.src
    } : null;
  }

  function seek(t) { if (bgm) bgm.currentTime = t; }

  return { play, pause, start, debugInfo, seek };
}
