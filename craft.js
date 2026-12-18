/* =========================================================
   오두막 : 소원 등불 꾸미기 UI (색 · 무늬 · 술을 탭으로 고르면 미리보기가 바로 바뀐다)
   ========================================================= */
import { COLORS, PATTERNS, TASSELS, getStyle, setStyle } from './lantern-style.js?v=20261216zs';
import { drawLanternArt } from './card.js?v=20261216zs';

export function initCraft({ onChange }) {
  const canvas = document.getElementById('craftPreview');
  const g = canvas.getContext('2d');
  const wrapColors = document.getElementById('craftColors');
  const wrapPatterns = document.getElementById('craftPatterns');
  const wrapTassels = document.getElementById('craftTassels');

  function render() {
    g.clearRect(0, 0, canvas.width, canvas.height);
    drawLanternArt(g, canvas.width / 2, 280, 0.9);
  }

  function sync() {
    const st = getStyle();
    wrapColors.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === st.color.id));
    wrapPatterns.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === st.pattern));
    wrapTassels.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === st.tassel.id));
    render();
  }

  function pick(patch) {
    setStyle(patch);
    sync();
    onChange();
  }

  COLORS.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.dataset.id = c.id;
    b.style.background = c.paper;
    b.setAttribute('aria-label', '종이 색 ' + c.name);
    b.addEventListener('click', () => pick({ color: c.id }));
    wrapColors.appendChild(b);
  });
  PATTERNS.forEach((p) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.id = p.id;
    b.textContent = p.name;
    b.addEventListener('click', () => pick({ pattern: p.id }));
    wrapPatterns.appendChild(b);
  });
  TASSELS.forEach((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.id = t.id;
    b.textContent = t.name;
    b.addEventListener('click', () => pick({ tassel: t.id }));
    wrapTassels.appendChild(b);
  });

  sync();
  return { sync };
}
