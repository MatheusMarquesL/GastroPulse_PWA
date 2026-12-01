import { esc, money, km, icon, toast, $, $$ } from '../ui.js';
import { listDishes, listRestaurants, photoURL, pullRemoteMenu, COUPONS, redeemedToday, bus } from '../store.js';
import { couponQuota, tryRedeem, isPro, FREE_DAILY_COUPONS } from '../freemium.js';
import { locate, lastPosition, sortByDistance, haversine } from '../native.js';
import { skeletonCards, minDelay } from '../effects.js';
import { setHero } from '../router.js';

let state = { categoria: 'Todos', pos: null, restaurante: null };

export function cardHTML(p, { eager = false } = {}) {
  const dist = Number.isFinite(p.distancia) ? `<span class="pill dist">${icon.pin.replace('<svg', '<svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4"')} ${km(p.distancia)}</span>` : `<span class="pill">${esc(p.categoria)}</span>`;
  return `
  <article class="card" data-tilt>
    <a class="card-3d" href="#/prato/${encodeURIComponent(p.id)}" data-id="${esc(p.id)}" aria-label="${esc(p.nome)}, ${money(p.preco)}">
      <div class="card-media">
        <img data-hero="${esc(p.id)}" src="${esc(photoURL(p))}" alt="" width="400" height="300" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">
        <span class="badge-tag">${icon.clock} ${esc(p.tempoPreparo)} min</span>
      </div>
      <div class="card-body">
        <h3 class="card-title">${esc(p.nome)}</h3>
        <p class="card-sub">${esc(p.restaurante)}</p>
        <div class="card-meta"><span class="price">${money(p.preco)}</span>${dist}</div>
      </div>
      <span class="card-glare"></span>
    </a>
  </article>`;
}

function couponHTML(c, redeemed) {
  return `
  <div class="coupon ${redeemed ? 'redeemed' : ''}" data-coupon="${c.id}">
    <span class="coupon-off">-${c.off}%</span>
    <div>
      <h3>${esc(c.titulo)}</h3>
      <p>${esc(c.descricao)}</p>
      ${redeemed ? '<span class="pill dist">✓ Resgatado — aplicado na sacola</span>' : `<button class="btn" data-redeem="${c.id}">Resgatar</button>`}
    </div>
  </div>`;
}

export async function mount(root, { query }) {
  state.pos = lastPosition();
  root.innerHTML = `
  <div class="ptr-content">
    <div class="view-head">
      <div>
        <p class="eyebrow">Flash Food · perto de você</p>
        <h1>O que vai ser hoje?</h1>
      </div>
    </div>

    <div class="locbar" id="locbar">
      ${icon.pin}
      <p id="loc-text">${state.pos ? `Ordenado por distância real · precisão ~${state.pos.acc} m` : 'Ative a localização para ordenar pela distância real.'}</p>
      <button class="btn btn-secondary" id="loc-btn" style="min-height:40px">${state.pos ? 'Atualizar' : 'Usar localização'}</button>
    </div>

    <div class="chips" id="chips" role="toolbar" aria-label="Filtrar por categoria"></div>

    <section class="section" aria-labelledby="h-rest" style="margin-top:var(--s5)">
      <div class="section-head"><h2 id="h-rest">Restaurantes próximos</h2><button class="link" id="rest-clear" hidden>Ver todos</button></div>
      <div class="rest-strip" id="rest-strip"></div>
    </section>

    <section class="section" aria-labelledby="h-dest">
      <div class="section-head"><h2 id="h-dest">Destaques</h2><span class="muted" style="font-size:13px">deslize ↔</span></div>
      <div class="carousel" id="carousel">${skeletonCards(3)}</div>
    </section>

    <section class="section" aria-labelledby="h-cup" id="cupons">
      <div class="section-head"><h2 id="h-cup">Cupons Relâmpago ⚡</h2><span class="quota" id="quota"></span></div>
      <div class="coupons" id="coupons"></div>
    </section>

    <section class="section" aria-labelledby="h-all">
      <div class="section-head"><h2 id="h-all">Todos os pratos</h2><span class="muted" style="font-size:13px" id="count"></span></div>
      <div class="grid" id="grid">${skeletonCards(6)}</div>
    </section>
  </div>`;

  root.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-id]');
    if (a) setHero(a.dataset.id);
  });

  $('#loc-btn', root).addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    $('#loc-text', root).textContent = 'Obtendo sua localização…';
    try {
      state.pos = await locate();
      $('#loc-text', root).textContent = `Ordenado por distância real · precisão ~${state.pos.acc} m`;
      btn.textContent = 'Atualizar';
      await fill(root);
      toast('Restaurantes ordenados pelo mais próximo.');
    } catch (err) {
      $('#loc-text', root).textContent = err.message;
      toast(err.message, { type: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  $('#rest-strip', root).addEventListener('click', (e) => {
    const card = e.target.closest('[data-rest]');
    if (!card) return;
    state.restaurante = state.restaurante === card.dataset.rest ? null : card.dataset.rest;
    fill(root, { skipChips: true });
  });
  $('#rest-clear', root).addEventListener('click', () => { state.restaurante = null; fill(root, { skipChips: true }); });

  $('#chips', root).addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.categoria = chip.dataset.cat;
    $$('.chip', root).forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
    fill(root, { skipChips: true });
  });

  $('#coupons', root).addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-redeem]');
    if (!btn) return;
    const c = COUPONS.find((x) => x.id === btn.dataset.redeem);
    const el = btn.closest('.coupon');
    const rec = await tryRedeem(c, el);
    if (rec) {
      el.outerHTML = couponHTML(c, true);
      toast(`Cupom ${c.titulo} resgatado!`);
      paintQuota(root);
    }
  });

  await fill(root);
  await paintCoupons(root);
  if (query.get('cupons')) $('#cupons', root).scrollIntoView({ block: 'start' });

  let refreshing = false;
  const onChange = () => { if (!refreshing) fill(root); };
  const onPlan = () => { paintCoupons(root); };
  bus.addEventListener('dishes', onChange);
  bus.addEventListener('plan', onPlan);

  return {
    cleanup() {
      bus.removeEventListener('dishes', onChange);
      bus.removeEventListener('plan', onPlan);
    },
    async refresh() {
      refreshing = true;
      $('#carousel', root).innerHTML = skeletonCards(3);
      $('#grid', root).innerHTML = skeletonCards(6);
      try {
        const r = await minDelay(pullRemoteMenu({ fresh: true }), 700);
        toast(`Cardápio atualizado · ${r.total} pratos do catálogo`);
      } catch (err) {
        toast('Sem conexão — mostrando o cardápio salvo no aparelho.', { type: 'error' });
      }
      refreshing = false;
      await fill(root);
    }
  };
}

async function fill(root, { skipChips = false } = {}) {
  let pratos = await listDishes();
  if (state.pos) pratos = sortByDistance(pratos, state.pos);

  if (!skipChips) {
    const cats = ['Todos', ...new Set(pratos.map((p) => p.categoria))];
    if (!cats.includes(state.categoria)) state.categoria = 'Todos';
    $('#chips', root).innerHTML = cats.map((c) => `<button class="chip" data-cat="${esc(c)}" aria-pressed="${c === state.categoria}">${esc(c)}</button>`).join('');
  }

  await paintRestaurants(root);
  let filtrados = state.categoria === 'Todos' ? pratos : pratos.filter((p) => p.categoria === state.categoria);
  if (state.restaurante) filtrados = filtrados.filter((p) => p.restauranteId === state.restaurante);
  const destaques = (state.pos ? filtrados : [...filtrados].sort((a, b) => a.tempoPreparo - b.tempoPreparo)).slice(0, 6);

  const carousel = $('#carousel', root);
  const grid = $('#grid', root);
  if (!filtrados.length) {
    carousel.innerHTML = '';
    grid.innerHTML = `<div class="empty">${icon.plate}<p>Nenhum prato por aqui ainda.<br>Cadastre um na aba Cardápio.</p></div>`;
  } else {
    carousel.innerHTML = destaques.map((p, i) => cardHTML(p, { eager: i === 0 })).join('');
    grid.innerHTML = filtrados.map((p) => cardHTML(p)).join('');
  }
  $('#count', root).textContent = `${filtrados.length} ${filtrados.length === 1 ? 'prato' : 'pratos'}`;
}

async function paintRestaurants(root) {
  let rs = await listRestaurants();
  if (state.restaurante && !rs.some((r) => r.id === state.restaurante)) state.restaurante = null;
  if (state.pos) {
    rs = rs.map((r) => ({ ...r, distancia: haversine(state.pos.lat, state.pos.lng, r.lat, r.lng) })).sort((a, b) => a.distancia - b.distancia);
  }
  $('#rest-strip', root).innerHTML = rs.map((r) => `
    <button class="rest-card" data-rest="${esc(r.id)}" aria-pressed="${r.id === state.restaurante}">
      <span class="rest-avatar" aria-hidden="true">${esc(r.nome.split(/\s+/).filter((w) => w.length > 2).slice(0, 2).map((w) => w[0].toUpperCase()).join(''))}</span>
      <span><strong>${esc(r.nome)}</strong><small>${Number.isFinite(r.distancia) ? `<b>${km(r.distancia)}</b> · ` : ''}${r.totalPratos} ${r.totalPratos === 1 ? 'prato' : 'pratos'}</small></span>
    </button>`).join('');
  $('#rest-clear', root).hidden = !state.restaurante;
}

async function paintCoupons(root) {
  const redeemed = new Set((await redeemedToday()).map((c) => c.cupomId));
  $('#coupons', root).innerHTML = COUPONS.map((c) => couponHTML(c, redeemed.has(c.id))).join('');
  paintQuota(root);
}

async function paintQuota(root) {
  const q = await couponQuota();
  const el = $('#quota', root);
  if (!el) return;
  el.innerHTML = isPro()
    ? '<b style="color:var(--gold)">PRO</b> · resgates ilimitados'
    : `<b>${q.left}</b> de ${FREE_DAILY_COUPONS} restantes hoje`;
}
