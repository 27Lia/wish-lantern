/* =========================================================
   소원 등불 꾸미기 : 색 · 무늬 · 술 팔레트와 선택값 저장, 2D 무늬 그리기, 3D 종이 텍스처
   ========================================================= */

export const COLORS = [
  { id: 'gold',  name: '황금', paper: '#FFC94A', glow: '#FFB04E', body3d: 0xffdca4, emis: 0xff8f28 },
  { id: 'rose',  name: '분홍', paper: '#FF9DB0', glow: '#FF8FAE', body3d: 0xffc9d6, emis: 0xff5f86 },
  { id: 'mint',  name: '민트', paper: '#8FE0B5', glow: '#7FE3B2', body3d: 0xc9f4de, emis: 0x35c98a },
  { id: 'sky',   name: '하늘', paper: '#8EC9FF', glow: '#7DBBFF', body3d: 0xc8e4ff, emis: 0x3f93e6 },
  { id: 'lilac', name: '보라', paper: '#C3A6FF', glow: '#B494FF', body3d: 0xddd0ff, emis: 0x8a5df0 },
  { id: 'coral', name: '주황', paper: '#FF8A5C', glow: '#FF7A4A', body3d: 0xffc2a8, emis: 0xf0502a }
];

export const PATTERNS = [
  { id: 'none',  name: '없음' },
  { id: 'star',  name: '별' },
  { id: 'heart', name: '하트' },
  { id: 'snow',  name: '눈꽃' },
  { id: 'sheep', name: '양' }
];

export const TASSELS = [
  { id: 'orange', name: '주황', color: '#F06438', c3d: 0xc4553f },
  { id: 'green',  name: '초록', color: '#2C8A57', c3d: 0x2c8a57 },
  { id: 'cream',  name: '크림', color: '#FFF0D6', c3d: 0xfff0d6 }
];

const KEY = 'wl_style';
const sel = { color: 'gold', pattern: 'none', tassel: 'orange' };

try {
  const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (saved && typeof saved === 'object') {
    if (COLORS.some((c) => c.id === saved.color)) sel.color = saved.color;
    if (PATTERNS.some((p) => p.id === saved.pattern)) sel.pattern = saved.pattern;
    if (TASSELS.some((t) => t.id === saved.tassel)) sel.tassel = saved.tassel;
  }
} catch (e) { /* silent */ }

export function setStyle(patch) {
  Object.assign(sel, patch);
  try { localStorage.setItem(KEY, JSON.stringify(sel)); } catch (e) { /* silent */ }
}

/* 현재 선택값을 객체(색·무늬·술 정의)로 풀어서 돌려준다 */
export function getStyle() {
  return {
    color: COLORS.find((c) => c.id === sel.color) || COLORS[0],
    pattern: sel.pattern,
    tassel: TASSELS.find((t) => t.id === sel.tassel) || TASSELS[0]
  };
}

export function hexToRgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}

/* (x, y) 중심, 반지름 r 안에 무늬 하나를 그린다 */
export function drawPattern(g, kind, x, y, r, color) {
  g.save();
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (kind === 'star') {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.45 : r;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
    g.fill();
  } else if (kind === 'heart') {
    g.beginPath();
    g.moveTo(x, y + r * 0.95);
    g.bezierCurveTo(x - r * 1.35, y + r * 0.2, x - r * 0.85, y - r * 0.95, x, y - r * 0.35);
    g.bezierCurveTo(x + r * 0.85, y - r * 0.95, x + r * 1.35, y + r * 0.2, x, y + r * 0.95);
    g.fill();
  } else if (kind === 'snow') {
    g.lineWidth = Math.max(2, r * 0.2);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      g.beginPath();
      g.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
      g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      g.stroke();
    }
    g.beginPath(); g.arc(x, y, r * 0.2, 0, 7); g.fill();
  } else if (kind === 'sheep') {
    [[-0.5, 0.05], [-0.15, -0.38], [0.3, -0.32], [0.45, 0.15], [-0.12, 0.3]].forEach(([dx, dy]) => {
      g.beginPath(); g.arc(x + dx * r, y + dy * r, r * 0.46, 0, 7); g.fill();
    });
    g.beginPath(); g.arc(x + r * 0.92, y + r * 0.02, r * 0.3, 0, 7); g.fill();
    g.fillRect(x - r * 0.35, y + r * 0.45, r * 0.16, r * 0.4);
    g.fillRect(x + r * 0.15, y + r * 0.45, r * 0.16, r * 0.4);
  }
  g.restore();
}

/* 3D 등불 종이에 입힐 텍스처(무늬가 없으면 null). 흰 바탕 + 어두운 무늬 → map/emissiveMap 에 같이 쓴다 */
export function makePaperTexture(THREE, style) {
  if (style.pattern === 'none') return null;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 4; i++) {
      drawPattern(g, style.pattern, (i + 0.5 + row * 0.5) * 128, 92 + row * 82, 30, 'rgba(120,60,20,.82)');
    }
  }
  const tex = new THREE.CanvasTexture(c);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
