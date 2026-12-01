const DB = globalThis.GPDB;

export const bus = new EventTarget();
export const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));

const SYNC_TAG = 'gp-sync-pedidos';
const LS_CART = 'gp.cart';
const LS_SEEDED = 'gp.seeded.v2';

export async function init() {
  await DB.open();
  try {
    await pullRemoteMenu();
  } catch (err) {
    console.warn('[store] Não foi possível atualizar o cardápio', err);
  }
  if (!localStorage.getItem(LS_SEEDED)) {
    await seedHistory();
    localStorage.setItem(LS_SEEDED, '1');
  }
}

async function mergeRemote(store, itens, atualizadoEm) {
  const locais = new Map((await DB.getAll(store)).map((x) => [x.id, x]));
  const novos = [];
  for (const item of itens) {
    const local = locais.get(item.id);
    if (local?.editadoLocalmente || local?.excluido) continue;
    novos.push({ ...item, origem: 'remoto', atualizadoEm });
  }
  const ids = new Set(itens.map((x) => x.id));
  const sairam = [...locais.values()].filter((x) => x.origem === 'remoto' && !x.editadoLocalmente && !ids.has(x.id));
  await DB.bulkPut(store, novos);
  await Promise.all(sairam.map((x) => DB.del(store, x.id)));
  return novos.length;
}

export async function pullRemoteMenu({ fresh = false } = {}) {
  const url = fresh ? `data/menu.json?fresh=${Date.now()}` : 'data/menu.json';
  const res = await fetch(url, { cache: fresh ? 'no-cache' : 'default' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const menu = await res.json();
  await mergeRemote('restaurantes', menu.restaurantes || [], menu.atualizadoEm);
  const total = await mergeRemote('pratos', menu.pratos, menu.atualizadoEm);
  emit('restaurants');
  emit('dishes');
  return { total, versao: menu.versao };
}

const urlCache = new Map();
export function photoURL(p) {
  if (!p) return '';
  if (p.fotoBlob instanceof Blob) {
    const key = `${p.id}:${p.atualizadoEm}`;
    if (!urlCache.has(key)) urlCache.set(key, URL.createObjectURL(p.fotoBlob));
    return urlCache.get(key);
  }
  return p.foto || 'img/icons/icon-512.png';
}

async function restaurantMap() {
  return new Map((await DB.getAll('restaurantes')).filter((r) => !r.excluido).map((r) => [r.id, r]));
}

function joinDish(p, mapa) {
  const r = p.restauranteId ? mapa.get(p.restauranteId) : null;
  if (!r) return p;
  return { ...p, restaurante: r.nome, endereco: r.endereco, lat: r.lat, lng: r.lng };
}

export async function listDishes() {
  const [all, mapa] = await Promise.all([DB.getAll('pratos'), restaurantMap()]);
  return all
    .filter((p) => !p.excluido)
    .map((p) => joinDish(p, mapa))
    .sort((a, b) => (b.criadoLocalEm || '').localeCompare(a.criadoLocalEm || '') || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export async function getDish(id) {
  const p = await DB.get('pratos', id);
  return p ? joinDish(p, await restaurantMap()) : p;
}

export async function saveDish(data) {
  const now = new Date().toISOString();
  const limpo = { ...data };
  if (limpo.restauranteId) for (const k of ['restaurante', 'endereco', 'lat', 'lng']) delete limpo[k];
  const prato = {
    ...limpo,
    id: data.id || DB.uid('prato'),
    origem: data.origem || 'local',
    editadoLocalmente: true,
    criadoLocalEm: data.criadoLocalEm || now,
    atualizadoEm: now
  };
  await DB.put('pratos', prato);
  emit('dishes');
  return prato;
}

export async function listRestaurants() {
  const [rs, pratos] = await Promise.all([DB.getAll('restaurantes'), DB.getAll('pratos')]);
  const conta = new Map();
  pratos.filter((p) => !p.excluido).forEach((p) => conta.set(p.restauranteId, (conta.get(p.restauranteId) || 0) + 1));
  return rs
    .filter((r) => !r.excluido)
    .map((r) => ({ ...r, totalPratos: conta.get(r.id) || 0 }))
    .sort((a, b) => (b.criadoLocalEm || '').localeCompare(a.criadoLocalEm || '') || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export const getRestaurant = (id) => DB.get('restaurantes', id);

export async function saveRestaurant(data) {
  const now = new Date().toISOString();
  const { totalPratos, ...limpo } = data;
  const r = {
    ...limpo,
    id: data.id || DB.uid('rest'),
    origem: data.origem || 'local',
    editadoLocalmente: true,
    criadoLocalEm: data.criadoLocalEm || now,
    atualizadoEm: now
  };
  await DB.put('restaurantes', r);
  emit('restaurants');
  emit('dishes');
  return r;
}

export async function deleteRestaurant(id) {
  const vinculados = (await DB.getAll('pratos')).filter((p) => p.restauranteId === id && !p.excluido).length;
  if (vinculados) return { bloqueado: vinculados };
  const r = await DB.get('restaurantes', id);
  if (!r) return { ok: true };
  if (r.origem === 'remoto') await DB.put('restaurantes', { ...r, excluido: true, editadoLocalmente: true });
  else await DB.del('restaurantes', id);
  emit('restaurants');
  return { ok: true };
}

export async function deleteDish(id) {
  const p = await DB.get('pratos', id);
  if (!p) return;
  if (p.origem === 'remoto') await DB.put('pratos', { ...p, excluido: true, editadoLocalmente: true });
  else await DB.del('pratos', id);
  await DB.del('favoritos', id);
  setCart(getCart().filter((i) => i.id !== id));
  emit('dishes');
}

export async function isFavorite(id) { return !!(await DB.get('favoritos', id)); }
export async function toggleFavorite(id) {
  const fav = await isFavorite(id);
  if (fav) await DB.del('favoritos', id);
  else await DB.put('favoritos', { id, em: new Date().toISOString() });
  emit('favorites');
  return !fav;
}
export async function listFavorites() {
  const favs = await DB.getAll('favoritos');
  const pratos = await Promise.all(favs.map((f) => getDish(f.id)));
  return pratos.filter((p) => p && !p.excluido);
}

export function getCart() {
  try { return JSON.parse(localStorage.getItem(LS_CART)) || []; } catch { return []; }
}
function setCart(items) {
  localStorage.setItem(LS_CART, JSON.stringify(items));
  emit('cart', items);
}
export function addToCart(id, qtd = 1) {
  const items = getCart();
  const found = items.find((i) => i.id === id);
  if (found) found.qtd += qtd; else items.push({ id, qtd });
  setCart(items);
}
export function setQty(id, qtd) {
  setCart(getCart().map((i) => (i.id === id ? { ...i, qtd } : i)).filter((i) => i.qtd > 0));
}
export function clearCart() { setCart([]); }
export const cartCount = () => getCart().reduce((s, i) => s + i.qtd, 0);

export async function cartDetails() {
  const items = getCart();
  const pratos = await Promise.all(items.map((i) => getDish(i.id)));
  return items.map((i, k) => ({ ...i, prato: pratos[k] })).filter((i) => i.prato && !i.prato.excluido);
}

export const COUPONS = [
  { id: 'relampago-15', titulo: 'Relâmpago 15%', descricao: 'Em qualquer prato regional', off: 15 },
  { id: 'jantar-20', titulo: 'Jantar a dois', descricao: 'Pedidos acima de R$ 80', off: 20 },
  { id: 'acai-10', titulo: 'Açaí da tarde', descricao: 'Válido até 18h', off: 10 },
  { id: 'ramen-25', titulo: 'Noite do Ramen', descricao: 'Só hoje, estoque limitado', off: 25 },
  { id: 'frete-0', titulo: 'Entrega grátis', descricao: 'Raio de até 5 km', off: 8 }
];
export const today = () => new Date().toLocaleDateString('sv-SE');

export async function redeemedToday() {
  const all = await DB.getAll('cupons');
  return all.filter((c) => c.data === today());
}
export async function redeemCoupon(coupon) {
  const rec = { id: `${today()}:${coupon.id}`, cupomId: coupon.id, titulo: coupon.titulo, off: coupon.off, data: today(), usado: false, em: new Date().toISOString() };
  await DB.put('cupons', rec);
  emit('coupons');
  return rec;
}
export async function bestUnusedCoupon() {
  const list = (await redeemedToday()).filter((c) => !c.usado);
  return list.sort((a, b) => b.off - a.off)[0] || null;
}

export async function placeOrder({ plano }) {
  const itens = await cartDetails();
  if (!itens.length) throw new Error('Sacola vazia');
  const cupom = await bestUnusedCoupon();
  const subtotal = itens.reduce((s, i) => s + i.prato.preco * i.qtd, 0);
  const desconto = cupom ? subtotal * (cupom.off / 100) : 0;
  const pedido = {
    id: DB.uid('pedido'),
    itens: itens.map((i) => ({ id: i.prato.id, nome: i.prato.nome, qtd: i.qtd, preco: i.prato.preco, foto: i.prato.foto || null, tempoPreparo: i.prato.tempoPreparo })),
    subtotal, desconto, total: subtotal - desconto,
    cupom: cupom ? { id: cupom.id, titulo: cupom.titulo, off: cupom.off } : null,
    plano,
    criadoEm: new Date().toISOString()
  };
  if (cupom) await DB.put('cupons', { ...cupom, usado: true });

  let resultado;
  try {
    const resp = await sendToServer(pedido);
    resultado = { ...pedido, ...resp, status: 'recebido', sincronizadoEm: resp.recebidoEm };
    await DB.put('pedidos', resultado);
  } catch (err) {
    resultado = { ...pedido, status: 'pendente' };
    await DB.put('outbox', resultado);
    await requestBackgroundSync();
  }
  clearCart();
  emit('orders');
  return resultado;
}

async function sendToServer(pedido) {
  if (!navigator.onLine) throw new Error('offline');
  if (navigator.serviceWorker?.controller) {
    const res = await fetch('api/pedidos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pedido) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }
  return { protocolo: `GP-${Math.floor(100000 + Math.random() * 899999)}`, posicaoFila: pedido.plano === 'pro' ? 1 : 4, recebidoEm: new Date().toISOString() };
}

export async function requestBackgroundSync() {
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg && 'sync' in reg) { await reg.sync.register(SYNC_TAG); return 'background-sync'; }
  } catch (err) {
    console.info('[sync] Background Sync indisponível, usando o evento "online":', err.message);
  }
  return 'online-event';
}

export async function flushOutboxFromPage() {
  const pend = await DB.getAll('outbox');
  if (!pend.length) return 0;
  const ctrl = navigator.serviceWorker?.controller;
  if (ctrl) { ctrl.postMessage({ type: 'FLUSH_OUTBOX' }); return pend.length; }
  for (const p of pend) {
    await DB.put('pedidos', { ...p, status: 'recebido', protocolo: `GP-${Math.floor(100000 + Math.random() * 899999)}`, posicaoFila: p.plano === 'pro' ? 1 : 4, sincronizadoEm: new Date().toISOString(), sincronizadoVia: 'online-event' });
    await DB.del('outbox', p.id);
  }
  emit('orders');
  return pend.length;
}

export const listOutbox = () => DB.getAll('outbox');
export async function listOrders() {
  const all = await DB.getAll('pedidos');
  return all.sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}
export const putOrder = (o) => DB.put('pedidos', o);

export const STAGES = ['recebido', 'preparo', 'entrega', 'entregue'];
export function stageOf(order, now = Date.now()) {
  if (order.historico) return 3;
  if (order.status === 'pendente') return -1;
  const t0 = new Date(order.sincronizadoEm || order.criadoEm).getTime();
  const maxPrep = Math.max(...order.itens.map((i) => i.tempoPreparo || 10));
  let prep = Math.min(Math.max(maxPrep * 0.4, 6), 18) * 1000;
  if (order.plano === 'pro') prep *= 0.6;
  const elapsed = now - t0;
  if (elapsed < 4000) return 0;
  if (elapsed < 4000 + prep) return 1;
  if (elapsed < 4000 + prep + 14000) return 2;
  return 3;
}

async function seedHistory() {
  let pratos = await DB.getAll('pratos');
  if (!pratos.length) return;
  let seed = 42;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const now = Date.now();
  const pedidos = [];
  for (let i = 0; i < 640; i++) {
    const p = pratos[Math.floor(rnd() * pratos.length)];
    const qtd = 1 + Math.floor(rnd() * 3);
    const criado = new Date(now - (i + 1) * (6 + rnd() * 10) * 3600 * 1000).toISOString();
    pedidos.push({
      id: `hist-${String(i).padStart(4, '0')}`,
      historico: true,
      status: 'entregue',
      itens: [{ id: p.id, nome: p.nome, qtd, preco: p.preco, foto: p.foto, tempoPreparo: p.tempoPreparo }],
      subtotal: p.preco * qtd, desconto: 0, total: p.preco * qtd,
      protocolo: `GP-${100000 + i * 7}`,
      plano: 'free',
      criadoEm: criado
    });
  }
  await DB.bulkPut('pedidos', pedidos);
}
