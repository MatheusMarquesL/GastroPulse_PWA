import { reducedMotion } from './ui.js';

const MAX_TILT = 10;

export function initTilt(root = document) {
  let active = null;
  let frame = 0;
  let last = null;

  const paint = () => {
    frame = 0;
    if (!active || !last) return;
    const r = active.getBoundingClientRect();
    const px = (last.x - r.left) / r.width;
    const py = (last.y - r.top) / r.height;
    const inner = active.firstElementChild;
    inner.style.setProperty('--ry', `${((px - 0.5) * 2 * MAX_TILT).toFixed(2)}deg`);
    inner.style.setProperty('--rx', `${((0.5 - py) * 2 * MAX_TILT).toFixed(2)}deg`);
    const glare = active.querySelector('.card-glare');
    if (glare) {
      glare.style.setProperty('--gx', `${((px - 0.5) * r.width).toFixed(0)}px`);
      glare.style.setProperty('--gy', `${((py - 0.2) * r.height).toFixed(0)}px`);
    }
  };

  const reset = (card) => {
    if (!card) return;
    card.classList.remove('tilting');
    const inner = card.firstElementChild;
    inner?.style.setProperty('--rx', '0deg');
    inner?.style.setProperty('--ry', '0deg');
  };

  const onMove = (e) => {
    if (reducedMotion()) return;
    const card = e.target.closest?.('.card[data-tilt]');
    if (card !== active) { reset(active); active = card; }
    if (!card) return;
    if (e.pointerType === 'touch' && e.type === 'pointermove' && !e.isPrimary) return;
    card.classList.add('tilting');
    last = { x: e.clientX, y: e.clientY };
    if (!frame) frame = requestAnimationFrame(paint);
  };
  const onLeave = (e) => {
    if (e.pointerType === 'touch' || !e.relatedTarget || !active?.contains(e.relatedTarget)) {
      reset(active); active = null;
    }
  };

  root.addEventListener('pointermove', onMove, { passive: true });
  root.addEventListener('pointerdown', onMove, { passive: true });
  root.addEventListener('pointerout', (e) => { if (active && !active.contains(e.relatedTarget)) onLeave(e); }, { passive: true });
  root.addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') { reset(active); active = null; } }, { passive: true });
  root.addEventListener('pointercancel', () => { reset(active); active = null; }, { passive: true });
}

const THRESHOLD = 64;
const MAX_PULL = 130;

export function initPullToRefresh({ view, getContent, enabled, onRefresh }) {
  const ind = document.createElement('div');
  ind.className = 'ptr';
  ind.setAttribute('aria-hidden', 'true');
  ind.innerHTML = `
    <svg viewBox="0 0 30 30">
      <circle class="ptr-track" cx="15" cy="15" r="11"/>
      <circle class="ptr-arc" cx="15" cy="15" r="11" transform="rotate(-90 15 15)"/>
      <path class="ptr-fork" d="M13 8.5v5.2a1.6 1.6 0 0 0 1 1.5V21.5h2v-6.3a1.6 1.6 0 0 0 1-1.5V8.5h-.9v4.6h-.8V8.5h-.8v4.6h-.8V8.5z"/>
    </svg>`;
  document.body.append(ind);
  const arc = ind.querySelector('.ptr-arc');
  const fork = ind.querySelector('.ptr-fork');
  const CIRC = 2 * Math.PI * 11;

  let startY = 0, startX = 0, pull = 0, tracking = false, decided = false, busy = false, frame = 0, dragged = false;
  let content = null;

  const arm = () => view.classList.toggle('ptr-armed', window.scrollY <= 0 && enabled());
  window.addEventListener('scroll', arm, { passive: true });
  arm();

  const render = () => {
    frame = 0;
    const p = Math.min(pull / THRESHOLD, 1);
    ind.style.opacity = String(Math.min(1, pull / 30));
    ind.style.transform = `translateY(${Math.min(pull, MAX_PULL) - 70 + 26}px) scale(${0.6 + 0.4 * p})`;
    arc.style.strokeDashoffset = String(CIRC * (1 - p));
    fork.style.transform = `rotate(${p * 200}deg)`;
    if (content) content.style.transform = `translate3d(0, ${pull * 0.55}px, 0)`;
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(render); };

  const onDown = (e) => {
    if (busy || !enabled() || window.scrollY > 0) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('input, textarea, select, dialog')) return;
    tracking = true; decided = false; dragged = false;
    startY = e.clientY; startX = e.clientX; pull = 0;
    content = getContent();
  };

  const onMove = (e) => {
    if (!tracking) return;
    const dy = e.clientY - startY;
    const dx = e.clientX - startX;
    if (!decided) {
      if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
      decided = true;
      if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) { tracking = false; return; }
      dragged = true;
      content?.classList.remove('settling');
      ind.classList.remove('done', 'refreshing');
      view.setPointerCapture?.(e.pointerId);
      document.documentElement.style.userSelect = 'none';
    }
    pull = Math.max(0, Math.min(MAX_PULL * 1.6, dy)) ** 0.85;
    schedule();
  };

  const onUp = async () => {
    if (!tracking) return;
    tracking = false;
    document.documentElement.style.userSelect = '';
    if (!dragged) return;
    if (content) content.classList.add('settling');
    if (pull >= THRESHOLD) {
      busy = true;
      pull = 56;
      ind.classList.add('refreshing');
      render();
      if (content) content.style.transform = 'translate3d(0, 30px, 0)';
      if ('vibrate' in navigator) navigator.vibrate(20);
      try { await onRefresh(); } finally {
        ind.classList.remove('refreshing');
        ind.classList.add('done');
        if (content) content.style.transform = '';
        pull = 0; busy = false;
        setTimeout(() => { ind.classList.remove('done'); ind.style.cssText = ''; arc.style.strokeDashoffset = ''; }, 400);
      }
    } else {
      pull = 0;
      ind.classList.add('done');
      if (content) content.style.transform = '';
      setTimeout(() => { ind.classList.remove('done'); ind.style.cssText = ''; }, 400);
    }
  };

  view.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp, { passive: true });
  window.addEventListener('pointercancel', onUp, { passive: true });
  view.addEventListener('click', (e) => { if (dragged) { e.preventDefault(); e.stopPropagation(); dragged = false; } }, true);

  return { arm };
}

export function flip(firstRect, el, duration = 460) {
  if (!firstRect || !el || reducedMotion()) return;
  const last = el.getBoundingClientRect();
  if (!last.width || !last.height) return;
  const dx = firstRect.left - last.left;
  const dy = firstRect.top - last.top;
  const sx = firstRect.width / last.width;
  const sy = firstRect.height / last.height;
  el.animate(
    [
      { transformOrigin: 'top left', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
      { transformOrigin: 'top left', transform: 'none' }
    ],
    { duration, easing: 'cubic-bezier(.2,.9,.1,1)' }
  );
}

export const skeletonCards = (n) => Array.from({ length: n }, () => `
  <div class="skeleton" aria-hidden="true">
    <div class="sk-media"></div><div class="sk-line mid"></div><div class="sk-line short"></div>
  </div>`).join('');

export const skeletonRows = (n) => Array.from({ length: n }, () => '<div class="skeleton sk-row" aria-hidden="true"></div>').join('');

export const minDelay = (promise, ms = 450) => Promise.all([promise, new Promise((r) => setTimeout(r, ms))]).then(([v]) => v);
