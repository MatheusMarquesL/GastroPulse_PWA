importScripts('./js/idb-core.js');

const VERSION = 'v1.4.1';
const STATIC_CACHE = `gp-static-${VERSION}`;
const IMG_CACHE = `gp-img-${VERSION}`;
const DATA_CACHE = `gp-data-${VERSION}`;
const SYNC_TAG = 'gp-sync-pedidos';

const APP_SHELL = [
  './',
  './index.html',
  './offline.html',
  './manifest.json',
  './css/app.css',
  './js/idb-core.js',
  './js/app.js',
  './js/router.js',
  './js/store.js',
  './js/freemium.js',
  './js/native.js',
  './js/camera.js',
  './js/effects.js',
  './js/views/vitrine.js',
  './js/views/detalhe.js',
  './js/views/pedidos.js',
  './js/views/cardapio.js',
  './js/ui.js',
  './img/icons/icon-192.png',
  './img/icons/icon-512.png',
  './img/icons/maskable-192.png',
  './img/icons/apple-touch-icon.png',
  './img/icons/favicon-32.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    await (await caches.open(STATIC_CACHE)).addAll(APP_SHELL);
    await warmCatalog();
    await self.skipWaiting();
  })());
});

async function warmCatalog() {
  try {
    const dataCache = await caches.open(DATA_CACHE);
    const menuUrl = new URL('./data/menu.json', self.registration.scope).href;
    let res = await dataCache.match(menuUrl);
    if (!res) {
      res = await fetch(menuUrl);
      if (!res.ok) return;
      await dataCache.put(menuUrl, res.clone());
    }
    const menu = await res.json();
    const imgCache = await caches.open(IMG_CACHE);
    await Promise.all(menu.pratos.map(async (p) => {
      if (!p.foto || (await imgCache.match(p.foto))) return;
      try {
        const img = await fetch(p.foto, { mode: 'cors', credentials: 'omit' });
        if (img.ok) await imgCache.put(p.foto, img);
      } catch (_) {}
    }));
  } catch (_) {}
}

self.addEventListener('activate', (event) => {
  const keep = [STATIC_CACHE, IMG_CACHE, DATA_CACHE];
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('gp-') && !keep.includes(k)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    if (request.method === 'GET' && request.destination === 'image') event.respondWith(remoteImage(event));
    return;
  }

  if (url.pathname.endsWith('/api/pedidos') && request.method === 'POST') {
    event.respondWith(fakeOrderApi(request));
    return;
  }
  if (request.method !== 'GET') return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(event));
    return;
  }
  if (url.pathname.includes('/data/') && url.pathname.endsWith('.json')) {

    event.respondWith(url.searchParams.has('fresh') ? networkFirstData(request) : staleWhileRevalidate(event, DATA_CACHE, true));
    return;
  }
  if (request.destination === 'image' || url.pathname.includes('/img/')) {
    event.respondWith(staleWhileRevalidate(event, IMG_CACHE, false));
    return;
  }
  if (url.pathname.endsWith('/ping.txt')) return;
  event.respondWith(cacheFirst(request));
});

async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const res = await fetch(request);
    if (res.ok) (await caches.open(STATIC_CACHE)).put(request, res.clone());
    return res;
  } catch (err) {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

async function remoteImage(event) {
  const url = event.request.url;
  const cache = await caches.open(IMG_CACHE);
  const cached = await cache.match(url);
  const network = fetch(url, { mode: 'cors', credentials: 'omit' })
    .then(async (res) => {
      if (res.ok) await cache.put(url, res.clone());
      return res;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const res = await network;
  if (res && res.ok) return res;
  try {
    return await fetch(event.request);
  } catch (_) {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

async function networkFirstData(request) {
  const key = request.url.split('?')[0];
  const cache = await caches.open(DATA_CACHE);
  try {
    const res = await fetch(key, { cache: 'no-store' });
    if (res.ok) await cache.put(key, res.clone());
    return res;
  } catch (_) {
    return (await cache.match(key)) || new Response('', { status: 504, statusText: 'Offline' });
  }
}

async function staleWhileRevalidate(event, cacheName, notifyOnChange) {
  const { request } = event;
  const sameOrigin = new URL(request.url).origin === self.location.origin;
  const key = sameOrigin ? request.url.split('?')[0] : request.url;
  const cache = await caches.open(cacheName);
  const cached = await cache.match(key);
  const cachedCopy = notifyOnChange && cached ? cached.clone() : null;

  const network = fetch(request).then(async (res) => {
    if (res.ok) {
      if (cachedCopy) {
        const [a, b] = await Promise.all([cachedCopy.text(), res.clone().text()]);
        if (a !== b) broadcast({ type: 'DATA_UPDATED', url: request.url });
      }
      await cache.put(key, res.clone());
    }
    return res;
  }).catch(() => null);

  if (cached) {
    event.waitUntil(network);
    return cached;
  }
  const res = await network;
  return res || new Response('', { status: 504, statusText: 'Offline' });
}

async function handleNavigation(event) {
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  const isAppShell = url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html';

  if (isAppShell) {

    const cached = await caches.match('./index.html');
    if (cached) {
      event.waitUntil(updateShell());
      return cached;
    }
  }

  try {
    return await fetch(event.request);
  } catch (err) {
    const cached = await caches.match(event.request, { ignoreSearch: true });
    return cached || caches.match('./offline.html');
  }
}

async function updateShell() {
  try {
    const res = await fetch('./index.html', { cache: 'no-cache' });
    if (res.ok) await (await caches.open(STATIC_CACHE)).put('./index.html', res);
  } catch (_) {  }
}

async function isReallyOnline() {
  try {
    const res = await fetch(`./ping.txt?t=${Date.now()}`, { cache: 'no-store' });
    return res.ok;
  } catch (_) {
    return false;
  }
}
async function fakeOrderApi(request) {
  if (!(await isReallyOnline())) return Response.error();
  const body = await request.json();
  const prioridade = body.plano === 'pro';
  return new Response(JSON.stringify({
    ok: true,
    protocolo: `GP-${Math.floor(100000 + Math.random() * 899999)}`,
    posicaoFila: prioridade ? 1 : 3 + Math.floor(Math.random() * 4),
    recebidoEm: new Date().toISOString()
  }), { status: 201, headers: { 'Content-Type': 'application/json' } });
}

self.addEventListener('sync', (event) => {
  if (event.tag === SYNC_TAG) event.waitUntil(flushOutbox('background-sync'));
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'FLUSH_OUTBOX') event.waitUntil(flushOutbox('online-event'));
  if (msg.type === 'SKIP_WAITING') self.skipWaiting();
});

async function flushOutbox(origem) {
  const pendentes = await GPDB.getAll('outbox');
  if (!pendentes.length) return;
  if (!(await isReallyOnline())) throw new Error('Ainda offline — o navegador tentará de novo.');

  for (const item of pendentes) {
    const prioridade = item.plano === 'pro';
    const pedido = {
      ...item,
      status: 'recebido',
      protocolo: `GP-${Math.floor(100000 + Math.random() * 899999)}`,
      posicaoFila: prioridade ? 1 : 3 + Math.floor(Math.random() * 4),
      sincronizadoEm: new Date().toISOString(),
      sincronizadoVia: origem
    };
    await GPDB.put('pedidos', pedido);
    await GPDB.del('outbox', item.id);
  }
  broadcast({ type: 'OUTBOX_FLUSHED', total: pendentes.length, origem });
  await notify('Pedido enviado! 📡', {
    body: `${pendentes.length} pedido(s) feito(s) offline foram enviados agora que a conexão voltou.`,
    tag: 'gp-sync'
  });
}

async function notify(title, options) {
  if (self.Notification && Notification.permission === 'granted') {
    await self.registration.showNotification(title, {
      icon: './img/icons/icon-192.png',
      badge: './img/icons/maskable-192.png',
      vibrate: [80, 40, 80],
      data: { url: './#/pedidos' },
      ...options
    });
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || './', self.registration.scope).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if ('focus' in c) {
        await c.focus();
        c.postMessage({ type: 'NAVIGATE', hash: '#/pedidos' });
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

async function broadcast(msg) {
  const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  all.forEach((c) => c.postMessage(msg));
}
