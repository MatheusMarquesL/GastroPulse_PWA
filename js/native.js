import { toast } from './ui.js';

const LS_POS = 'gp.lastPosition';

export function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function lastPosition() {
  try { return JSON.parse(localStorage.getItem(LS_POS)); } catch { return null; }
}

export function locate() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('Geolocalização não suportada neste navegador.'));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy), em: Date.now() };
        localStorage.setItem(LS_POS, JSON.stringify(p));
        resolve(p);
      },
      (err) => reject(new Error(({ 1: 'Permissão de localização negada.', 2: 'Localização indisponível.', 3: 'Tempo esgotado ao obter localização.' })[err.code] || err.message)),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  });
}

export function sortByDistance(pratos, pos) {
  return pratos
    .map((p) => ({ ...p, distancia: Number.isFinite(p.lat) && Number.isFinite(p.lng) ? haversine(pos.lat, pos.lng, p.lat, p.lng) : Infinity }))
    .sort((a, b) => a.distancia - b.distancia);
}

const PATTERNS = { tap: 50, success: [40, 60, 40], error: [120, 60, 120] };
export function haptic(kind = 'tap') {
  if ('vibrate' in navigator) {
    try { navigator.vibrate(PATTERNS[kind] ?? 50); } catch (_) {  }
  }
}

export async function shareDish(prato, imageBlob) {
  const url = new URL(`#/prato/${encodeURIComponent(prato.id)}`, location.href).href;
  const data = {
    title: `${prato.nome} · GastroPulse`,
    text: `🍽️ ${prato.nome} no ${prato.restaurante} por R$ ${Number(prato.preco).toFixed(2).replace('.', ',')} — pronto em ~${prato.tempoPreparo} min.`,
    url
  };
  if (imageBlob && navigator.canShare) {
    const file = new File([imageBlob], `${prato.id}.${imageBlob.type.split('/')[1] || 'jpg'}`, { type: imageBlob.type });
    if (navigator.canShare({ files: [file] })) data.files = [file];
  }
  if (navigator.share) {
    try {
      await navigator.share(data);
      haptic('tap');
      return true;
    } catch (err) {
      if (err.name === 'AbortError') return false;
      delete data.files;
      try { await navigator.share(data); return true; } catch (_) {  }
    }
  }
  try {
    await navigator.clipboard.writeText(`${data.text} ${url}`);
    toast('Link copiado — cole no WhatsApp ou Instagram.');
  } catch (_) {
    toast('Compartilhamento não suportado neste navegador.', { type: 'error' });
  }
  return false;
}

export async function ensureNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'default') return Notification.requestPermission();
  return Notification.permission;
}

export async function localNotify(title, body, tag) {
  if (!('Notification' in window) || Notification.permission !== 'granted') {
    toast(`${title} ${body}`);
    return;
  }
  const reg = await navigator.serviceWorker?.getRegistration();
  const opts = { body, tag, icon: 'img/icons/icon-192.png', badge: 'img/icons/maskable-192.png', vibrate: [80, 40, 80], data: { url: './#/pedidos' } };
  if (reg) await reg.showNotification(title, opts);
  else new Notification(title, opts);
}

let deferredPrompt = null;
export function initInstall(button) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    button.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    button.hidden = true;
    deferredPrompt = null;
    toast('GastroPulse instalado! Procure o ícone na tela inicial.');
  });
  button.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    button.hidden = true;
  });
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (isIOS && !standalone && !localStorage.getItem('gp.iosHint')) {
    setTimeout(() => {
      toast('No iPhone: toque em Compartilhar → "Adicionar à Tela de Início".', { duration: 7000 });
      localStorage.setItem('gp.iosHint', '1');
    }, 2500);
  }
}
