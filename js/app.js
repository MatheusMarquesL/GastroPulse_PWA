import { $, toast, installRipples } from './ui.js';
import * as store from './store.js';
import { initFreemium } from './freemium.js';
import { initInstall, localNotify, haptic } from './native.js';
import { initTilt, initPullToRefresh, skeletonCards } from './effects.js';
import { route, startRouter, currentView } from './router.js';

const view = $('#view');

view.innerHTML = `<div class="view-head"><div><p class="eyebrow">Flash Food · perto de você</p><h1>O que vai ser hoje?</h1></div></div><div class="grid">${skeletonCards(6)}</div>`;

route('/vitrine', () => import('./views/vitrine.js'));
route('/prato/:id', () => import('./views/detalhe.js'));
route('/pedidos', () => import('./views/pedidos.js'));
route('/cardapio', () => import('./views/cardapio.js'));

async function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          toast('Nova versão do GastroPulse disponível.', { action: 'Atualizar', duration: 10000, onAction: () => nw.postMessage({ type: 'SKIP_WAITING' }) });
        }
      });
    });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading || !sessionStorage.getItem('gp.hadController')) { sessionStorage.setItem('gp.hadController', '1'); return; }
      reloading = true;
      location.reload();
    });
    if (navigator.serviceWorker.controller) sessionStorage.setItem('gp.hadController', '1');
  } catch (err) {
    console.warn('[sw] registro falhou', err);
  }
}

navigator.serviceWorker?.addEventListener('message', async (e) => {
  const msg = e.data || {};
  if (msg.type === 'OUTBOX_FLUSHED') {
    store.emit('orders');
    haptic('success');
    toast(`Conexão de volta: ${msg.total} pedido(s) offline enviado(s) ✓`);
  }
  if (msg.type === 'DATA_UPDATED') {
    await store.pullRemoteMenu().catch(() => {});
  }
  if (msg.type === 'NAVIGATE' && msg.hash) location.hash = msg.hash;
});

function paintNet() {
  $('#net-pill').hidden = navigator.onLine;
}
window.addEventListener('offline', () => { paintNet(); toast('Você está offline. O app continua funcionando.'); });
window.addEventListener('online', () => {
  paintNet();
  setTimeout(async () => {
    const n = await store.flushOutboxFromPage();
    if (n && !navigator.serviceWorker?.controller) toast(`${n} pedido(s) offline enviado(s) ✓`);
  }, 2500);
});

function paintCartCount(bump = false) {
  const el = $('#cart-count');
  const n = store.cartCount();
  el.hidden = n === 0;
  el.textContent = n;
  if (bump && n) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
}
store.bus.addEventListener('cart', () => paintCartCount(true));

async function watchOrders() {
  const orders = await store.listOrders();
  for (const o of orders) {
    if (o.historico) continue;
    const st = store.stageOf(o);
    if (st >= 2 && !o.notificadoEntrega) {
      await store.putOrder({ ...o, notificadoEntrega: true });
      haptic('success');
      await localNotify('Seu pedido saiu para entrega! 🛵', `${o.protocolo}: ${o.itens.map((i) => i.nome).join(', ')} está a caminho.`, `entrega-${o.id}`);
    }
    if (o.sincronizadoEm && Date.now() - new Date(o.sincronizadoEm).getTime() > 3 * 60 * 1000) break;
  }
}

document.addEventListener('error', (e) => {
  const img = e.target;
  if (img.tagName !== 'IMG' || img.dataset.fallback) return;
  img.dataset.fallback = '1';
  img.src = 'img/icons/icon-512.png';
  img.style.objectFit = 'contain';
  img.style.padding = '12%';
}, true);

(async function boot() {
  installRipples();
  initFreemium();
  initInstall($('#install-btn'));
  initTilt(document);
  paintNet();
  registerSW();

  try {
    await store.init();
  } catch (err) {
    console.error(err);
    toast('Não foi possível abrir o banco local (IndexedDB).', { type: 'error' });
  }
  paintCartCount();

  initPullToRefresh({
    view,
    enabled: () => ['', '#', '#/'].includes(location.hash) || location.hash.startsWith('#/vitrine'),
    getContent: () => view.querySelector('.ptr-content'),
    onRefresh: () => currentView().api?.refresh?.()
  });

  startRouter(view);
  setInterval(watchOrders, 2000);
})();
