import { $$, reducedMotion } from './ui.js';
import { flip } from './effects.js';

const routes = [];
let current = { path: null, cleanup: null, params: {}, api: {} };
let heroHint = null;
const scrollMemory = new Map();
let container;

export function route(pattern, loader) {
  const keys = [];
  const rx = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ rx, keys, loader });
}

export function setHero(id) { heroHint = id; }

export function go(hash, { replace = false } = {}) {
  if (replace) history.replaceState(null, '', hash);
  if (location.hash === hash && !replace) { render(); return; }
  if (replace) render(); else location.hash = hash;
}

let internalNavs = 0;
export function back(fallback = '#/vitrine') {
  if (internalNavs > 1) history.back();
  else go(fallback, { replace: true });
}

function parse() {
  const raw = location.hash.replace(/^#/, '') || '/vitrine';
  const [path, qs = ''] = raw.split('?');
  for (const r of routes) {
    const m = path.match(r.rx);
    if (m) {
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      return { path, params, query: new URLSearchParams(qs), loader: r.loader };
    }
  }
  return null;
}

function visible(el) {
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width > 0;
}
function heroEl(id) {
  if (!id) return null;
  const els = $$(`[data-hero="${CSS.escape(id)}"]`, container);
  return els.find(visible) || null;
}
function clearHeroNames() {
  $$('[data-hero]', container).forEach((el) => { el.style.viewTransitionName = ''; });
}

async function render() {
  internalNavs++;
  const next = parse();
  if (!next) { go('#/vitrine', { replace: true }); return; }

  const heroId = heroHint || current.params?.id || null;
  heroHint = null;

  const tab = next.path.split('/')[1];
  $$('.tabbar a').forEach((a) => a.toggleAttribute('aria-current', a.dataset.tab === tab || (tab === 'prato' && a.dataset.tab === 'vitrine')));
  $$('.tabbar a').forEach((a) => { if (a.hasAttribute('aria-current')) a.setAttribute('aria-current', 'page'); });

  if (current.path) scrollMemory.set(current.path, scrollY);
  const fromEl = heroEl(heroId);
  const fromRect = fromEl?.getBoundingClientRect();

  const update = async () => {
    current.cleanup?.();
    clearHeroNames();
    const mod = await next.loader();
    container.replaceChildren();
    const result = await mod.mount(container, { params: next.params, query: next.query, heroId });
    const api = typeof result === 'function' ? { cleanup: result } : (result || {});
    current = { path: next.path, cleanup: api.cleanup, params: next.params, api };
    const y = scrollMemory.get(next.path) ?? 0;
    scrollTo({ top: next.path.startsWith('/prato/') ? 0 : y, behavior: 'instant' });
    const toEl = heroEl(heroId);
    if (toEl && document.startViewTransition) toEl.style.viewTransitionName = 'dish-hero';
    return toEl;
  };

  if (document.startViewTransition && !reducedMotion()) {
    if (fromEl) fromEl.style.viewTransitionName = 'dish-hero';
    const vt = document.startViewTransition(update);
    vt.ready.catch(() => {});
    vt.finished.finally(clearHeroNames);
    try { await vt.updateCallbackDone; } catch (err) { console.error(err); }
  } else {
    const toEl = await update();
    if (fromRect && toEl) flip(fromRect, toEl);
  }
  document.title = `${container.querySelector('h1')?.textContent || 'GastroPulse'} · GastroPulse`;
}

export const currentView = () => current;

export function startRouter(el) {
  container = el;
  window.addEventListener('hashchange', render);
  render();
}
