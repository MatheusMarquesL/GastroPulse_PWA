import { esc, money, dateTime, icon, toast, $, $$ } from '../ui.js';
import {
  cartDetails, setQty, placeOrder, listOrders, listOutbox, listFavorites, photoURL,
  bestUnusedCoupon, redeemedToday, stageOf, STAGES, bus
} from '../store.js';
import { getPlan, isPro } from '../freemium.js';
import { haptic, ensureNotificationPermission } from '../native.js';
import { skeletonRows } from '../effects.js';
import { cardHTML } from './vitrine.js';
import { setHero } from '../router.js';

const STAGE_LABEL = ['Recebido', 'Em preparo', 'Saiu p/ entrega', 'Entregue'];
let tab = 'historico';

export async function mount(root) {
  root.innerHTML = `
    <div class="view-head">
      <div><p class="eyebrow">Painel do cliente</p><h1>Meus Pedidos</h1></div>
    </div>
    <section aria-labelledby="h-cart"><h2 id="h-cart" class="sr-only">Sacola</h2><div class="cart" id="cart">${skeletonRows(2)}</div></section>
    <section class="section" aria-labelledby="h-live" id="live-sec">
      <div class="section-head"><h2 id="h-live">Fila em tempo real</h2>${isPro() ? '<span class="prio">★ PRIORIDADE PRO</span>' : ''}</div>
      <div class="order-live" id="live"></div>
    </section>
    <section class="section">
      <div class="tabs" role="tablist" id="tabs">
        <button role="tab" data-tab="historico" aria-selected="${tab === 'historico'}">Histórico</button>
        <button role="tab" data-tab="salvos" aria-selected="${tab === 'salvos'}">Pratos salvos</button>
        <button role="tab" data-tab="cupons" aria-selected="${tab === 'cupons'}">Cupons resgatados</button>
      </div>
      <div id="tab-panel" role="tabpanel">${skeletonRows(6)}</div>
    </section>`;

  root.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-id]');
    if (a) setHero(a.dataset.id);
  });

  $('#cart', root).addEventListener('click', async (e) => {
    const step = e.target.closest('[data-step]');
    if (step) {
      setQty(step.dataset.id, Number(step.dataset.qtd));
      return;
    }
    if (e.target.closest('#send')) {
      const btn = e.target.closest('#send');
      btn.disabled = true;
      await ensureNotificationPermission();
      try {
        const r = await placeOrder({ plano: getPlan() });
        haptic('success');
        if (r.status === 'pendente') {
          toast('Sem internet: pedido salvo. Ele será enviado sozinho quando a conexão voltar.', { duration: 5000 });
        } else {
          toast(`Pedido ${r.protocolo} enviado! Posição na fila: ${r.posicaoFila}º`);
        }
      } catch (err) {
        toast(err.message, { type: 'error' });
        btn.disabled = false;
      }
    }
  });

  $('#tabs', root).addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    tab = b.dataset.tab;
    $$('#tabs button', root).forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    paintTab(root);
  });

  await Promise.all([paintCart(root), paintLive(root), paintTab(root)]);

  const onCart = () => paintCart(root);
  const onOrders = () => { paintLive(root); if (tab === 'historico') paintTab(root); };
  const onNet = () => paintCart(root);
  bus.addEventListener('cart', onCart);
  bus.addEventListener('orders', onOrders);
  bus.addEventListener('coupons', onCart);
  window.addEventListener('online', onNet);
  window.addEventListener('offline', onNet);
  const ticker = setInterval(() => tickLive(root), 1000);

  return () => {
    clearInterval(ticker);
    bus.removeEventListener('cart', onCart);
    bus.removeEventListener('orders', onOrders);
    bus.removeEventListener('coupons', onCart);
    window.removeEventListener('online', onNet);
    window.removeEventListener('offline', onNet);
  };
}

async function paintCart(root) {
  const el = $('#cart', root);
  if (!el) return;
  const itens = await cartDetails();
  if (!itens.length) {
    el.innerHTML = `<div class="cart-empty">${icon.plate}<p>Sua sacola está vazia.</p><a class="btn btn-secondary" href="#/vitrine">Explorar a Vitrine</a></div>`;
    return;
  }
  const cupom = await bestUnusedCoupon();
  const subtotal = itens.reduce((s, i) => s + i.prato.preco * i.qtd, 0);
  const desconto = cupom ? subtotal * (cupom.off / 100) : 0;
  const offline = !navigator.onLine;
  el.innerHTML = `
    ${offline ? '<div class="offline-note">📴 <span>Você está offline. Pode montar e confirmar o pedido normalmente — ele fica guardado e é enviado automaticamente (Background Sync) quando a internet voltar.</span></div>' : ''}
    ${itens.map((i) => `
      <div class="cart-item">
        <img src="${esc(photoURL(i.prato))}" alt="" width="56" height="56">
        <div><h3>${esc(i.prato.nome)}</h3><p>${money(i.prato.preco)} · ${esc(i.prato.restaurante)}</p></div>
        <div class="qty">
          <button data-step data-id="${esc(i.id)}" data-qtd="${i.qtd - 1}" aria-label="Remover um">−</button>
          <output>${i.qtd}</output>
          <button data-step data-id="${esc(i.id)}" data-qtd="${i.qtd + 1}" aria-label="Adicionar um">+</button>
        </div>
      </div>`).join('')}
    ${cupom ? `<p class="cart-coupon">⚡ Cupom “${esc(cupom.titulo)}” aplicado: −${money(desconto)}</p>` : ''}
    <div class="cart-total"><span class="muted">Total</span><strong>${money(subtotal - desconto)}</strong></div>
    <button class="btn" id="send" style="width:100%">${offline ? 'Confirmar pedido (envio quando reconectar)' : 'Enviar pedido'}</button>`;
}

async function paintLive(root) {
  const el = $('#live', root);
  if (!el) return;
  const [pend, orders] = await Promise.all([listOutbox(), listOrders()]);
  const ativos = orders.filter((o) => !o.historico && stageOf(o) < 3).slice(0, 5);
  const recentes = orders.filter((o) => !o.historico && stageOf(o) === 3).slice(0, 1);
  const lista = [...pend.map((p) => ({ ...p, status: 'pendente' })), ...ativos, ...recentes];
  if (!lista.length) {
    el.innerHTML = '<p class="muted" style="margin:0">Nenhum pedido em andamento. Monte sua sacola e envie!</p>';
    return;
  }
  el.innerHTML = lista.map(orderCard).join('');
}

function orderCard(o) {
  const st = o.status === 'pendente' ? -1 : stageOf(o);
  const itens = o.itens.map((i) => `${i.qtd}× ${esc(i.nome)}`).join(', ');
  if (st === -1) {
    return `<div class="order-card pending" data-order="${esc(o.id)}">
      <header><h3><span class="status-dot"></span>Aguardando conexão</h3><span class="price">${money(o.total)}</span></header>
      <p class="muted" style="margin:0;font-size:13px">${itens}</p>
      <p class="muted" style="margin:6px 0 0;font-size:12px">Criado offline em ${dateTime(o.criadoEm)} · será enviado via Background Sync</p>
    </div>`;
  }
  return `<div class="order-card" data-order="${esc(o.id)}">
    <header>
      <h3>${esc(o.protocolo || '')} ${o.plano === 'pro' ? '<span class="prio">★ PRIORIDADE</span>' : ''}</h3>
      <span class="price">${money(o.total)}</span>
    </header>
    <p class="muted" style="margin:0 0 12px;font-size:13px">${itens}${o.posicaoFila ? ` · ${o.posicaoFila}º na fila` : ''}${o.sincronizadoVia ? ' · sincronizado ao reconectar' : ''}</p>
    <div class="steps">${STAGES.map((_, i) => `<span class="${i <= st ? 'on' : ''}"></span>`).join('')}</div>
    <div class="steps-labels">${STAGE_LABEL.map((l, i) => `<em class="${i === st ? 'on' : ''}" style="font-style:normal">${l}</em>`).join('')}</div>
  </div>`;
}

async function tickLive(root) {
  const cards = $$('.order-card[data-order]:not(.pending)', root);
  if (!cards.length) return;
  const orders = new Map((await listOrders()).map((o) => [o.id, o]));
  let changed = false;
  for (const card of cards) {
    const o = orders.get(card.dataset.order);
    if (!o) continue;
    const st = stageOf(o);
    const bars = card.querySelectorAll('.steps span');
    const labels = card.querySelectorAll('.steps-labels em');
    bars.forEach((b, i) => b.classList.toggle('on', i <= st));
    labels.forEach((l, i) => l.classList.toggle('on', i === st));
    if (st === 3 && card.dataset.done !== '1') { card.dataset.done = '1'; changed = true; }
  }
  if (changed && tab === 'historico') paintTab(root);
}

async function paintTab(root) {
  const panel = $('#tab-panel', root);
  if (!panel) return;
  if (tab === 'salvos') {
    const favs = await listFavorites();
    panel.innerHTML = favs.length
      ? `<div class="grid">${favs.map((p) => cardHTML(p)).join('')}</div>`
      : `<div class="empty">${icon.heart.replace('<svg', '<svg width="56" height="56" fill="none" stroke="currentColor" stroke-width="1.5"')}<p>Toque no coração de um prato para salvá-lo aqui.</p></div>`;
    return;
  }
  if (tab === 'cupons') {
    const list = await redeemedToday();
    panel.innerHTML = list.length
      ? list.map((c) => `<div class="history-row"><span class="coupon-off" style="font-size:18px">-${c.off}%</span><div><h4>${esc(c.titulo)}</h4><p>Resgatado em ${dateTime(c.em)}</p></div><span class="pill ${c.usado ? '' : 'dist'}">${c.usado ? 'Usado' : 'Disponível'}</span></div>`).join('')
      : '<div class="empty"><p>Nenhum cupom resgatado hoje. Eles aparecem na Vitrine ⚡</p></div>';
    return;
  }
  const t0 = performance.now();
  const orders = (await listOrders()).filter((o) => o.historico || stageOf(o) === 3);
  panel.innerHTML = `<p class="history-meta" id="hist-meta"></p><div class="history">${orders.map((o) => `
    <div class="history-row">
      <img src="${esc(o.itens[0]?.foto || 'img/icons/icon-192.png')}" alt="" width="44" height="44" loading="lazy" decoding="async">
      <div><h4>${o.itens.map((i) => `${i.qtd}× ${esc(i.nome)}`).join(', ')}</h4><p>${esc(o.protocolo || '')} · ${dateTime(o.criadoEm)}</p></div>
      <span class="price">${money(o.total)}</span>
    </div>`).join('')}</div>`;
  requestAnimationFrame(() => {
    const meta = $('#hist-meta', root);
    if (meta) meta.textContent = `${orders.length} pedidos · renderizados em ${Math.round(performance.now() - t0)} ms com content-visibility: auto`;
  });
}
