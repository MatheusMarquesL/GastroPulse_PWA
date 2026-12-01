import { esc, money, km, icon, toast, $ } from '../ui.js';
import { getDish, photoURL, addToCart, isFavorite, toggleFavorite, bus } from '../store.js';
import { isPro, openProModal } from '../freemium.js';
import { haptic, shareDish, lastPosition, haversine } from '../native.js';
import { back } from '../router.js';

export async function mount(root, { params }) {
  const p = await getDish(params.id);
  if (!p || p.excluido) {
    root.innerHTML = `<div class="empty">${icon.plate}<h1>Prato não encontrado</h1><p>Ele pode ter sido removido do cardápio.</p><a class="btn" href="#/vitrine">Voltar à Vitrine</a></div>`;
    return;
  }
  const pos = lastPosition();
  const dist = pos && Number.isFinite(p.lat) ? haversine(pos.lat, pos.lng, p.lat, p.lng) : null;
  const fav = await isFavorite(p.id);
  const n = p.nutricao || {};
  let qtd = 1;

  root.innerHTML = `
  <article class="detail">
    <div class="detail-hero">
      <img data-hero="${esc(p.id)}" src="${esc(photoURL(p))}" alt="${esc(p.nome)}" width="800" height="600" fetchpriority="high">
      <button class="icon-btn back-btn" id="back" aria-label="Voltar">${icon.back}</button>
      <div class="hero-actions">
        <span></span>
        <button class="zoom-btn" id="zoom">${isPro() ? icon.zoom : icon.lock} Zoom HD · 360°</button>
      </div>
    </div>

    <div class="detail-body">
      <p class="eyebrow">${esc(p.categoria)}</p>
      <h1>${esc(p.nome)}</h1>
      <p class="detail-rest">${esc(p.restaurante)} · ${esc(p.endereco || '')}</p>
      <div class="facts">
        <span class="pill">${icon.clock} ${esc(p.tempoPreparo)} min de preparo</span>
        ${dist != null ? `<span class="pill dist">${km(dist)} de você</span>` : ''}
        <span class="pill" style="color:var(--text)">${money(p.preco)}</span>
      </div>
      ${p.descricao ? `<p>${esc(p.descricao)}</p>` : ''}
      ${p.fotoCredito ? `<p class="photo-credit">Foto: <a href="${esc(p.fotoCredito)}" target="_blank" rel="noopener">Wikimedia Commons</a></p>` : ''}

      <div class="detail-actions">
        <button class="btn" id="add">Adicionar · <span id="add-total">${money(p.preco)}</span></button>
        <button class="icon-btn" id="fav" aria-pressed="${fav}" aria-label="Favoritar">${icon.heart}</button>
        <button class="icon-btn" id="share" aria-label="Compartilhar">${icon.share}</button>
      </div>
      <div style="display:flex;align-items:center;gap:12px;margin-top:-8px">
        <span class="muted" style="font-size:14px">Quantidade</span>
        <div class="qty"><button id="minus" aria-label="Menos">−</button><output id="qtd">1</output><button id="plus" aria-label="Mais">+</button></div>
      </div>

      <section class="section" aria-labelledby="h-nutri">
        <div class="section-head"><h2 id="h-nutri">Tabela nutricional & alérgenos</h2>${isPro() ? '' : '<span class="pill" style="color:var(--gold)">PRO</span>'}</div>
        <div class="locked-wrap" id="nutri-wrap" data-locked="${!isPro()}">
          <div class="locked-content" ${isPro() ? '' : 'aria-hidden="true"'}>
            <table class="nutri">
              <tbody>
                <tr><th>Energia</th><td>${n.kcal ?? '—'} kcal</td></tr>
                <tr><th>Proteínas</th><td>${n.proteinas ?? '—'} g</td></tr>
                <tr><th>Carboidratos</th><td>${n.carboidratos ?? '—'} g</td></tr>
                <tr><th>Gorduras totais</th><td>${n.gorduras ?? '—'} g</td></tr>
                <tr><th>Sódio</th><td>${n.sodio ?? '—'} mg</td></tr>
              </tbody>
            </table>
            <div class="allergens">${(p.alergenos?.length ? p.alergenos : ['Não informado']).map((a) => `<span>${esc(a)}</span>`).join('')}</div>
          </div>
          <button class="lock-overlay" id="unlock" aria-label="Desbloquear tabela nutricional com o plano PRO">
            <span class="lock-ic">${icon.lock}</span>
            <strong>Conteúdo exclusivo PRO</strong>
            <small>Toque no cadeado para conhecer o GastroPulse Pass</small>
          </button>
        </div>
      </section>
    </div>
  </article>`;

  $('#back', root).addEventListener('click', () => back());

  const paintQty = () => {
    $('#qtd', root).textContent = qtd;
    $('#add-total', root).textContent = money(p.preco * qtd);
  };
  $('#minus', root).addEventListener('click', () => { qtd = Math.max(1, qtd - 1); paintQty(); });
  $('#plus', root).addEventListener('click', () => { qtd = Math.min(20, qtd + 1); paintQty(); });

  $('#add', root).addEventListener('click', () => {
    addToCart(p.id, qtd);
    haptic('tap');
    toast(`${qtd}× ${p.nome} na sacola`, { action: 'Ver sacola', onAction: () => { location.hash = '#/pedidos'; } });
  });

  $('#fav', root).addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const on = await toggleFavorite(p.id);
    btn.setAttribute('aria-pressed', String(on));
    haptic('tap');
    toast(on ? 'Salvo nos seus pratos favoritos' : 'Removido dos favoritos');
  });

  $('#share', root).addEventListener('click', () => shareDish(p, p.fotoBlob));

  $('#unlock', root).addEventListener('click', async () => {
    haptic('error');
    await openProModal('A tabela nutricional completa e os alérgenos fazem parte do GastroPulse Pass.');
  });

  $('#zoom', root).addEventListener('click', async () => {
    if (!isPro()) {
      haptic('error');
      const ok = await openProModal('Inspecione cada detalhe com o Zoom HD e a Degustação 360°.');
      if (!ok) return;
    }
    openZoom(p);
  });

  const onPlan = () => {
    const pro = isPro();
    const wrap = $('#nutri-wrap', root);
    wrap.dataset.locked = String(!pro);
    wrap.querySelector('.locked-content').toggleAttribute('aria-hidden', !pro);
    if (pro) { wrap.classList.add('unlock-anim'); setTimeout(() => wrap.classList.remove('unlock-anim'), 700); }
    $('#zoom', root).innerHTML = `${pro ? icon.zoom : icon.lock} Zoom HD · 360°`;
  };
  bus.addEventListener('plan', onPlan);
  return () => { bus.removeEventListener('plan', onPlan); closeZoom(); };
}

let zoomEl = null;
function closeZoom() {
  if (!zoomEl) return;
  zoomEl.remove();
  zoomEl = null;
  document.removeEventListener('keydown', onKey);
}
const onKey = (e) => { if (e.key === 'Escape') closeZoom(); };

function openZoom(p) {
  closeZoom();
  const src = photoURL(p);
  zoomEl = document.createElement('div');
  zoomEl.className = 'zoom-stage';
  zoomEl.setAttribute('role', 'dialog');
  zoomEl.setAttribute('aria-label', `Zoom HD de ${p.nome}`);
  zoomEl.innerHTML = `
    <header>
      <strong>${esc(p.nome)}</strong>
      <button class="icon-btn" id="z-close" aria-label="Fechar zoom">✕</button>
    </header>
    <div class="zoom-viewport" id="z-vp">
      <img class="zoom-img" id="z-img" src="${esc(src)}" alt="${esc(p.nome)} em alta definição" draggable="false">
      <div class="loupe" id="z-loupe"><img src="${esc(src)}" alt="" draggable="false"></div>
    </div>
    <footer>
      <div class="seg" role="group" aria-label="Modo de inspeção">
        <button data-mode="pinch" aria-pressed="true">Pinça / Zoom</button>
        <button data-mode="loupe" aria-pressed="false">Lupa</button>
        <button data-mode="spin" aria-pressed="false">360°</button>
      </div>
      <p class="zoom-hint" id="z-hint">Use dois dedos (ou a roda do mouse) para ampliar · toque duplo alterna 2,5×</p>
    </footer>`;
  document.body.append(zoomEl);
  document.addEventListener('keydown', onKey);
  zoomEl.querySelector('#z-close').addEventListener('click', closeZoom);

  const vp = zoomEl.querySelector('#z-vp');
  const img = zoomEl.querySelector('#z-img');
  const loupe = zoomEl.querySelector('#z-loupe');
  const loupeImg = loupe.querySelector('img');
  const hint = zoomEl.querySelector('#z-hint');
  const HINTS = {
    pinch: 'Use dois dedos (ou a roda do mouse) para ampliar · toque duplo alterna 2,5×',
    loupe: 'Passe o dedo ou o cursor sobre o prato — lupa de 3× sem perda de qualidade',
    spin: 'Arraste para os lados para girar o prato em 360°'
  };

  let mode = 'pinch';
  const t = { x: 0, y: 0, s: 1, r: 0 };
  const pointers = new Map();
  let pinch = null;
  let frame = 0;
  let loupePt = null;
  let lastTap = 0;

  const apply = () => {
    frame = 0;
    img.style.transform = `translate3d(${t.x}px, ${t.y}px, 0) scale(${t.s}) rotate(${t.r}deg)`;
    if (mode === 'loupe' && loupePt) {
      const r = img.getBoundingClientRect();
      const vr = vp.getBoundingClientRect();
      const Z = 3;
      loupeImg.style.width = `${r.width * Z}px`;
      const ix = loupePt.x - r.left, iy = loupePt.y - r.top;
      loupe.style.transform = `translate3d(${loupePt.x - vr.left - 90}px, ${loupePt.y - vr.top - 90}px, 0)`;
      loupeImg.style.transform = `translate3d(${-ix * Z + 90}px, ${-iy * Z + 90}px, 0)`;
    }
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(apply); };

  const zoomAt = (clientX, clientY, ns) => {
    ns = Math.min(6, Math.max(1, ns));
    const vr = vp.getBoundingClientRect();
    const cx = clientX - (vr.left + vr.width / 2);
    const cy = clientY - (vr.top + vr.height / 2);
    t.x = cx - (ns * (cx - t.x)) / t.s;
    t.y = cy - (ns * (cy - t.y)) / t.s;
    t.s = ns;
    if (ns === 1) { t.x = 0; t.y = 0; }
    schedule();
  };

  zoomEl.querySelector('.seg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    mode = b.dataset.mode;
    zoomEl.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    hint.textContent = HINTS[mode];
    loupe.classList.remove('on');
    if (mode !== 'pinch') { t.x = 0; t.y = 0; t.s = 1; }
    if (mode !== 'spin') t.r = 0;
    schedule();
  });

  vp.addEventListener('pointerdown', (e) => {
    vp.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mode === 'loupe') { loupePt = { x: e.clientX, y: e.clientY }; loupe.classList.add('on'); schedule(); }
    if (pointers.size === 2 && mode === 'pinch') {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: t.s };
    }
    if (mode === 'pinch' && e.pointerType !== 'mouse' && pointers.size === 1) {
      const now = performance.now();
      if (now - lastTap < 300) zoomAt(e.clientX, e.clientY, t.s > 1 ? 1 : 2.5);
      lastTap = now;
    }
  });

  vp.addEventListener('pointermove', (e) => {
    if (mode === 'loupe') {
      if (e.pointerType === 'mouse' || pointers.has(e.pointerId)) {
        loupePt = { x: e.clientX, y: e.clientY };
        loupe.classList.add('on');
        schedule();
      }
      return;
    }
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, cur);
    if (mode === 'spin') {
      t.r += (cur.x - prev.x) * 0.6;
    } else if (pointers.size === 2 && pinch) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, pinch.s * (d / pinch.d));
      return;
    } else if (t.s > 1) {
      t.x += cur.x - prev.x;
      t.y += cur.y - prev.y;
    }
    schedule();
  });

  const end = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (mode === 'loupe' && e.pointerType !== 'mouse') loupe.classList.remove('on');
  };
  vp.addEventListener('pointerup', end);
  vp.addEventListener('pointercancel', end);
  vp.addEventListener('pointerleave', (e) => { if (mode === 'loupe' && e.pointerType === 'mouse') loupe.classList.remove('on'); });
  vp.addEventListener('dblclick', (e) => { if (mode === 'pinch') zoomAt(e.clientX, e.clientY, t.s > 1 ? 1 : 2.5); });
  vp.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (mode === 'spin') { t.r += e.deltaY * 0.3; schedule(); return; }
    if (mode === 'pinch') zoomAt(e.clientX, e.clientY, t.s * Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });
}
