/* =========================================================
   카드 저장 · 공유 : [사진 저장] [친구에게 공유] 버튼과 미리보기 모달
   ========================================================= */

import { getCardUrl } from './card.js?v=20261216zc';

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

function isMobile() {
  return isIOS() || /Android/i.test(navigator.userAgent || '');
}

function makeCardFile() {
  try { return new File([dataUrlToBlob(getCardUrl())], CARD_FILE, { type: 'image/jpeg' }); } catch (err) { return null; }
}

/* 이미지 파일만 담아 기본 공유 시트를 연다(iOS는 시트의 '이미지 저장'으로 사진에 저장).
   성공·사용자 취소면 true, 시트를 열 수 없으면 false */
async function shareCardFile(extra) {
  const file = makeCardFile();
  if (!file || !navigator.share || !navigator.canShare || !navigator.canShare({ files: [file] })) return false;
  try {
    await navigator.share(Object.assign({ files: [file] }, extra));
    return true;
  } catch (err) {
    return !!(err && err.name === 'AbortError');
  }
}

function openPreview() {
  document.getElementById('pvImg').src = getCardUrl();
  document.getElementById('pvDl').href = getCardUrl();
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

/* ① 사진 저장 : <a download> + iOS는 길게 눌러 저장 안내 모달 */
function downloadCardFile() {
  try {
    const a = document.createElement('a');
    a.href = getCardUrl();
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

export function initShare({ getWishText }) {
  document.getElementById('saveBtn').addEventListener('click', async () => {
    if (!getCardUrl()) return;
    /* 폰: 기본 공유 시트 → '이미지 저장' / 컴퓨터: 파일 다운로드 */
    if (isMobile() && await shareCardFile()) return;
    if (!isIOS() && downloadCardFile()) { showCardToast('사진 폴더에 저장했어요', 2400); return; }
    document.getElementById('pvGuide').innerHTML = '카드를 <b>길게 눌러</b> ‘사진에 저장’을 눌러 주세요.';
    openPreview();
    showCardToast('카드를 길게 눌러 저장해요', 2400);
  });

  document.getElementById('shareBtn').addEventListener('click', async () => {
    if (!getCardUrl()) return;
    const wish = getWishText();
    const text = (wish ? '내 소원: ' + wish : '소원 등불에서 소원을 띄웠어요') + '\n' + SHARE_URL;

    /* 결과 카드 이미지를 먼저 공유한다(url 필드를 같이 주면 앱에 따라 이미지가 빠져서 링크는 문구에 넣는다) */
    if (await shareCardFile({ text })) return;
    if (navigator.share) {
      try { await navigator.share({ title: '나의 소원 등불', text }); return; } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    const ok = await copyText(text);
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
}
