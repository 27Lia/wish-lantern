/* 클리어 증명서 카드 (캔버스 1080×1350) — game.js에서 분리 */
import { getStyle, hexToRgba, drawPattern } from './lantern-style.js?v=20261217zq';

export const DEFAULT_WISH = '올 겨울, 원하는 모든 일이 이루어지길';

/* ---------------- wish card (canvas 1080×1350) : 게임 클리어 증명서 ---------------- */
export const cardCanvas = document.createElement('canvas');
cardCanvas.width = 1080;
cardCanvas.height = 1350;
let cardDataUrl = '';
export const getCardUrl = () => cardDataUrl;
export const clearCardUrl = () => { cardDataUrl = ''; };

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
export function wrapBalanced(g, text, maxW) {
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
export function drawLanternArt(g, cx, cy, s) {
  const st = getStyle();
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);

  /* 빛무리 (동심원) */
  g.fillStyle = hexToRgba(st.color.paper, 0.22);
  g.beginPath(); g.arc(0, 4, 246, 0, 7); g.fill();
  g.fillStyle = hexToRgba(st.color.paper, 0.3);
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
  g.fillStyle = st.color.paper;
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
  /* 고른 무늬 : 몸통 좌우에 하나씩 */
  if (st.pattern !== 'none') {
    drawPattern(g, st.pattern, -76, -18, 28, hexToRgba(st.color.paper, 0.95));
    drawPattern(g, st.pattern, 76, -18, 28, hexToRgba(st.color.paper, 0.95));
    drawPattern(g, st.pattern, -60, 56, 21, hexToRgba(st.color.paper, 0.9));
    drawPattern(g, st.pattern, 60, 56, 21, hexToRgba(st.color.paper, 0.9));
  }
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
  g.fillStyle = st.tassel.color;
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

export function buildWishCard(text) {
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
  g.fillText('★ 2027 정미년', W - 108, 142);

  /* 부제 */
  g.textAlign = 'center';
  g.fillStyle = ORANGE;
  g.font = '900 26px "Galmuri11","Noto Sans KR",sans-serif';
  spacedText(g, 'GAME CLEAR · 새해 소원 카드', W / 2, 236, 5);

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
  g.fillText('양과 함께 띄웠어요', 118, 1140);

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
