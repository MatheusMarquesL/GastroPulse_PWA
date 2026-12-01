import { esc, money, icon, toast, $, $$, openSheet, closeSheet, lightDismiss } from '../ui.js';
import {
  listDishes, saveDish, deleteDish, getDish, photoURL, bus,
  listRestaurants, getRestaurant, saveRestaurant, deleteRestaurant
} from '../store.js';
import { hasCamera, startCamera, stopCamera, captureFrame, fromFile, paintBlob, kb } from '../camera.js';
import { locate, haptic } from '../native.js';
import { skeletonRows } from '../effects.js';

const CATEGORIAS = ['Regional', 'Lanches', 'Pizzas', 'Asiática', 'Saudável', 'Sobremesas', 'Bebidas'];
let aba = 'pratos';
let filtro = '';
let lastAddedId = null;

const plusIcon = icon.plus.replace('<svg', '<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4"');

export async function mount(root, { query }) {
  if (query.get('aba') === 'restaurantes') aba = 'restaurantes';
  root.innerHTML = `
    <div class="view-head">
      <div><p class="eyebrow">Área administrativa</p><h1>Gestão do Cardápio</h1></div>
      <button class="btn" id="new"></button>
    </div>
    <div class="tabs" role="tablist" id="admin-tabs">
      <button role="tab" data-aba="pratos">Pratos</button>
      <button role="tab" data-aba="restaurantes">Restaurantes</button>
    </div>
    <div class="toolbar">
      <input class="search" id="q" type="search" aria-label="Buscar" value="${esc(filtro)}">
    </div>
    <div class="admin-list" id="list">${skeletonRows(5)}</div>
    ${dishFormHTML()}
    ${restFormHTML()}`;

  const dishDlg = $('#dish-form', root);
  const restDlg = $('#rest-form', root);
  lightDismiss(dishDlg);
  lightDismiss(restDlg);
  setupDishForm(root, dishDlg, restDlg);
  setupRestForm(root, restDlg);

  const paintTabs = () => {
    $$('#admin-tabs button', root).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.aba === aba)));
    $('#new', root).innerHTML = `${plusIcon} ${aba === 'pratos' ? 'Novo prato' : 'Novo restaurante'}`;
    $('#q', root).placeholder = aba === 'pratos' ? 'Buscar por prato, categoria ou restaurante' : 'Buscar restaurante ou endereço';
  };
  paintTabs();

  $('#admin-tabs', root).addEventListener('click', (e) => {
    const b = e.target.closest('[data-aba]');
    if (!b || b.dataset.aba === aba) return;
    aba = b.dataset.aba;
    filtro = '';
    $('#q', root).value = '';
    paintTabs();
    paintList(root);
  });

  $('#new', root).addEventListener('click', () => {
    if (aba === 'pratos') openDishForm(root, dishDlg, restDlg);
    else openRestForm(root, restDlg);
  });
  $('#q', root).addEventListener('input', (e) => { filtro = e.target.value; paintList(root); });

  $('#list', root).addEventListener('click', async (e) => {
    const edit = e.target.closest('[data-edit]');
    const del = e.target.closest('[data-del]');
    if (aba === 'pratos') {
      if (edit) openDishForm(root, dishDlg, restDlg, await getDish(edit.dataset.edit));
      if (del) removeDish(del);
    } else {
      if (edit) openRestForm(root, restDlg, await getRestaurant(edit.dataset.edit));
      if (del) removeRestaurant(del);
    }
  });

  await paintList(root);
  if (query.get('novo')) {
    if (aba === 'pratos') openDishForm(root, dishDlg, restDlg);
    else openRestForm(root, restDlg);
  }

  const onChange = () => paintList(root);
  bus.addEventListener('dishes', onChange);
  bus.addEventListener('restaurants', onChange);
  return () => {
    bus.removeEventListener('dishes', onChange);
    bus.removeEventListener('restaurants', onChange);
    stopCamera();
    if (dishDlg.open) dishDlg.close();
    if (restDlg.open) restDlg.close();
  };
}

async function removeDish(btn) {
  const row = btn.closest('.admin-row');
  const original = await getDish(btn.dataset.del);
  row.classList.add('removing');
  haptic('tap');
  row.addEventListener('animationend', async () => {
    await deleteDish(original.id);
    toast(`“${original.nome}” excluído`, {
      action: 'Desfazer', duration: 5000,
      onAction: async () => { lastAddedId = original.id; await saveDish({ ...original, excluido: false }); }
    });
  }, { once: true });
}

async function removeRestaurant(btn) {
  const row = btn.closest('.admin-row');
  const original = await getRestaurant(btn.dataset.del);
  const r = await deleteRestaurant(original.id);
  if (r.bloqueado) {
    haptic('error');
    row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake');
    toast(`“${original.nome}” tem ${r.bloqueado} prato(s). Exclua ou mude esses pratos de restaurante antes.`, { type: 'error', duration: 5000 });
    return;
  }
  haptic('tap');
  toast(`“${original.nome}” excluído`, {
    action: 'Desfazer', duration: 5000,
    onAction: async () => { lastAddedId = original.id; await saveRestaurant({ ...original, excluido: false }); }
  });
}

async function paintList(root) {
  const list = $('#list', root);
  if (!list) return;
  const q = filtro.trim().toLowerCase();
  if (aba === 'pratos') {
    const pratos = (await listDishes()).filter((p) => !q || `${p.nome} ${p.categoria} ${p.restaurante}`.toLowerCase().includes(q));
    if (!pratos.length) {
      list.innerHTML = `<div class="empty">${icon.plate}<p>${q ? 'Nada encontrado para essa busca.' : 'Nenhum prato cadastrado.'}</p></div>`;
      return;
    }
    list.innerHTML = pratos.map((p) => `
      <div class="admin-row ${p.id === lastAddedId ? 'added' : ''}">
        <img src="${esc(photoURL(p))}" alt="" width="64" height="64" loading="lazy" decoding="async">
        <div>
          <h3>${esc(p.nome)}${tag(p)}</h3>
          <p>${esc(p.categoria)} · ${money(p.preco)} · ${esc(p.tempoPreparo)} min</p>
          <p>${esc(p.restaurante || 'Sem restaurante')}</p>
        </div>
        <div class="row-actions">
          <button class="icon-btn" data-edit="${esc(p.id)}" aria-label="Editar ${esc(p.nome)}">${icon.edit}</button>
          <button class="icon-btn" data-del="${esc(p.id)}" aria-label="Excluir ${esc(p.nome)}">${icon.trash}</button>
        </div>
      </div>`).join('');
  } else {
    const rs = (await listRestaurants()).filter((r) => !q || `${r.nome} ${r.categoria || ''} ${r.endereco}`.toLowerCase().includes(q));
    if (!rs.length) {
      list.innerHTML = `<div class="empty">${icon.plate}<p>${q ? 'Nada encontrado para essa busca.' : 'Nenhum restaurante cadastrado.'}</p></div>`;
      return;
    }
    list.innerHTML = rs.map((r) => `
      <div class="admin-row ${r.id === lastAddedId ? 'added' : ''}">
        <span class="rest-avatar" aria-hidden="true">${esc(iniciais(r.nome))}</span>
        <div>
          <h3>${esc(r.nome)}${tag(r)}</h3>
          <p>${esc(r.categoria || 'Restaurante')} · ${r.totalPratos} ${r.totalPratos === 1 ? 'prato' : 'pratos'}</p>
          <p>${esc(r.endereco || '')}</p>
        </div>
        <div class="row-actions">
          <button class="icon-btn" data-edit="${esc(r.id)}" aria-label="Editar ${esc(r.nome)}">${icon.edit}</button>
          <button class="icon-btn" data-del="${esc(r.id)}" aria-label="Excluir ${esc(r.nome)}">${icon.trash}</button>
        </div>
      </div>`).join('');
  }
  lastAddedId = null;
}

const tag = (x) => (x.origem === 'local' ? '<span class="local-tag">LOCAL</span>' : x.editadoLocalmente ? '<span class="local-tag">EDITADO</span>' : '');
const iniciais = (nome) => nome.split(/\s+/).filter((w) => w.length > 2 || /^[A-ZÀ-Ú]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

function restFormHTML() {
  return `
  <dialog class="sheet" id="rest-form" aria-labelledby="rest-title">
    <form class="sheet-inner form" id="rform" novalidate>
      <button type="button" class="sheet-close" data-close aria-label="Fechar">✕</button>
      <h2 id="rest-title">Novo restaurante</h2>
      <div class="field"><label for="r-nome">Nome do restaurante *</label><input id="r-nome" name="nome" required minlength="2" maxlength="60" placeholder="Ex.: Casa da Chipa"></div>
      <div class="field"><label for="r-cat">Tipo de cozinha</label><input id="r-cat" name="categoria" maxlength="40" placeholder="Ex.: Regional, Pizzaria, Japonesa"></div>
      <div class="field"><label for="r-end">Endereço *</label><input id="r-end" name="endereco" required maxlength="120" placeholder="Rua, número – bairro, cidade"></div>
      <div class="row-2">
        <div class="field"><label for="r-lat">Latitude *</label><input id="r-lat" name="lat" type="number" step="any" min="-90" max="90" required placeholder="-20.4711"></div>
        <div class="field"><label for="r-lng">Longitude *</label><input id="r-lng" name="lng" type="number" step="any" min="-180" max="180" required placeholder="-55.7872"></div>
      </div>
      <button type="button" class="btn btn-secondary" id="geo-fill">📍 Usar minha localização atual</button>
      <button class="btn" type="submit" id="rsave">Cadastrar restaurante</button>
    </form>
  </dialog>`;
}

let editingRest = null;
let afterRestSave = null;

function openRestForm(root, dlg, r = null, onSaved = null) {
  editingRest = r;
  afterRestSave = onSaved;
  const form = $('#rform', root);
  form.reset();
  $('#rest-title', root).textContent = r ? 'Editar restaurante' : 'Novo restaurante';
  $('#rsave', root).textContent = r ? 'Salvar alterações' : 'Cadastrar restaurante';
  if (r) for (const k of ['nome', 'categoria', 'endereco', 'lat', 'lng']) if (r[k] != null) form.elements[k].value = r[k];
  openSheet(dlg);
}

function setupRestForm(root, dlg) {
  const form = $('#rform', root);
  $('[data-close]', form).addEventListener('click', () => closeSheet(dlg, 'cancel'));

  $('#geo-fill', root).addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const pos = await locate();
      form.elements.lat.value = pos.lat.toFixed(6);
      form.elements.lng.value = pos.lng.toFixed(6);
      toast(`Coordenadas preenchidas (precisão ~${pos.acc} m)`);
    } catch (err) {
      toast(err.message, { type: 'error' });
    } finally {
      btn.disabled = false;
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!checkForm(form)) return;
    const fd = Object.fromEntries(new FormData(form));
    const salvo = await saveRestaurant({
      ...(editingRest || {}),
      nome: fd.nome.trim(),
      categoria: fd.categoria.trim(),
      endereco: fd.endereco.trim(),
      lat: Number(fd.lat),
      lng: Number(fd.lng)
    });
    lastAddedId = salvo.id;
    haptic('success');
    closeSheet(dlg, 'saved');
    toast(editingRest ? 'Restaurante atualizado ✓' : 'Restaurante cadastrado ✓');
    afterRestSave?.(salvo);
    afterRestSave = null;
  });
}

function checkForm(form) {
  if (form.checkValidity()) return true;
  const bad = form.querySelector(':invalid');
  bad?.focus();
  haptic('error');
  toast(`Confira o campo “${bad?.labels?.[0]?.textContent.replace(' *', '') || 'obrigatório'}”.`, { type: 'error' });
  return false;
}

function dishFormHTML() {
  return `
  <dialog class="sheet" id="dish-form" aria-labelledby="form-title">
    <form class="sheet-inner form" id="form" novalidate>
      <button type="button" class="sheet-close" data-close aria-label="Fechar">✕</button>
      <h2 id="form-title">Novo prato</h2>

      <div class="photo-box">
        <div class="photo-preview" id="preview">
          <p class="ph" id="ph">Tire uma foto do prato ou escolha da galeria.<br>Ela será comprimida no próprio aparelho.</p>
          <img id="prev-img" alt="" hidden style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">
          <canvas id="prev-canvas" hidden></canvas>
          <video id="video" hidden playsinline muted></video>
          <button type="button" class="shutter" id="shutter" hidden aria-label="Tirar foto"></button>
          <div class="flash" id="flash"></div>
        </div>
        <div class="photo-actions">
          <button type="button" class="btn btn-secondary" id="cam-btn">📷 Câmera</button>
          <label class="btn btn-secondary" for="file">🖼️ Galeria</label>
          <input type="file" id="file" accept="image/*" hidden>
        </div>
        <p class="photo-info" id="photo-info" aria-live="polite"></p>
      </div>

      <div class="field"><label for="f-nome">Nome do prato *</label><input id="f-nome" name="nome" required minlength="2" maxlength="60" placeholder="Ex.: Sopa Paraguaia"></div>
      <div class="row-2">
        <div class="field"><label for="f-cat">Categoria *</label>
          <select id="f-cat" name="categoria" required>${CATEGORIAS.map((c) => `<option>${c}</option>`).join('')}</select></div>
        <div class="field"><label for="f-preco">Preço (R$) *</label><input id="f-preco" name="preco" type="number" inputmode="decimal" min="0.5" step="0.01" required placeholder="0,00"></div>
      </div>
      <div class="field"><label for="f-tempo">Tempo de preparo (min) *</label><input id="f-tempo" name="tempoPreparo" type="number" inputmode="numeric" min="1" max="240" required placeholder="15"></div>
      <div class="field">
        <label for="f-rest">Restaurante *</label>
        <select id="f-rest" name="restauranteId" required></select>
        <p class="rest-info" id="rest-info"></p>
        <button type="button" class="link" id="new-rest-inline">+ Cadastrar novo restaurante</button>
      </div>
      <div class="field"><label for="f-desc">Descrição</label><textarea id="f-desc" name="descricao" maxlength="240" placeholder="Ingredientes, modo de preparo…"></textarea></div>

      <button class="btn" type="submit" id="save">Salvar prato</button>
    </form>
  </dialog>`;
}

let photo = null;
let editing = null;
let restCache = [];

function resetPhotoUI(root) {
  $('#prev-img', root).hidden = true;
  $('#prev-canvas', root).hidden = true;
  $('#video', root).hidden = true;
  $('#shutter', root).hidden = true;
  $('#ph', root).hidden = false;
  $('#photo-info', root).textContent = '';
  $('#cam-btn', root).textContent = '📷 Câmera';
}

async function fillRestSelect(root, selectedId) {
  restCache = await listRestaurants();
  const sel = $('#f-rest', root);
  sel.innerHTML = '<option value="">Selecione o restaurante</option>' +
    restCache.map((r) => `<option value="${esc(r.id)}">${esc(r.nome)}</option>`).join('');
  sel.value = selectedId && restCache.some((r) => r.id === selectedId) ? selectedId : '';
  paintRestInfo(root);
}

function paintRestInfo(root) {
  const r = restCache.find((x) => x.id === $('#f-rest', root).value);
  $('#rest-info', root).textContent = r
    ? `📍 ${r.endereco} · ${Number(r.lat).toFixed(4)}, ${Number(r.lng).toFixed(4)}`
    : 'O endereço e as coordenadas do prato vêm do restaurante escolhido.';
}

async function openDishForm(root, dlg, restDlg, prato = null) {
  if (!prato && !(await listRestaurants()).length) {
    toast('Cadastre um restaurante primeiro — todo prato pertence a um restaurante.');
    openRestForm(root, restDlg, null, () => openDishForm(root, dlg, restDlg));
    return;
  }
  editing = prato;
  photo = null;
  const form = $('#form', root);
  form.reset();
  resetPhotoUI(root);
  await fillRestSelect(root, prato?.restauranteId);
  $('#form-title', root).textContent = prato ? 'Editar prato' : 'Novo prato';
  $('#save', root).textContent = prato ? 'Salvar alterações' : 'Cadastrar prato';
  if (prato) {
    for (const k of ['nome', 'categoria', 'preco', 'tempoPreparo', 'descricao']) {
      if (form.elements[k] && prato[k] != null) form.elements[k].value = prato[k];
    }
    $('#ph', root).hidden = true;
    if (prato.fotoBlob) {
      await paintBlob(prato.fotoBlob, $('#prev-canvas', root));
      $('#prev-canvas', root).hidden = false;
      $('#photo-info', root).textContent = `Foto atual · ${kb(prato.fotoBlob.size)} (${prato.fotoBlob.type})`;
    } else {
      const img = $('#prev-img', root);
      img.src = photoURL(prato);
      img.hidden = false;
      $('#photo-info', root).textContent = 'Foto atual do catálogo';
    }
  }
  openSheet(dlg);
}

function setupDishForm(root, dlg, restDlg) {
  const form = $('#form', root);
  const video = $('#video', root);
  const canvas = $('#prev-canvas', root);

  const showResult = (r, origem) => {
    photo = r;
    video.hidden = true;
    $('#shutter', root).hidden = true;
    $('#prev-img', root).hidden = true;
    $('#ph', root).hidden = true;
    canvas.hidden = false;
    $('#cam-btn', root).textContent = '📷 Tirar outra';
    const ext = r.blob.type.split('/')[1].toUpperCase();
    const ganho = Math.max(0, Math.round((1 - r.bytes / r.originalBytes) * 100));
    $('#photo-info', root).textContent = `✓ ${origem} · ${ext} ${r.width}×${r.height} · ${kb(r.bytes)} (antes ${kb(r.originalBytes)}, −${ganho}%)`;
  };

  $('[data-close]', form).addEventListener('click', () => closeSheet(dlg, 'cancel'));
  dlg.addEventListener('close', () => stopCamera());
  $('#f-rest', root).addEventListener('change', () => paintRestInfo(root));

  $('#new-rest-inline', root).addEventListener('click', () => {
    openRestForm(root, restDlg, null, async (novo) => {
      await fillRestSelect(root, novo.id);
    });
  });

  $('#cam-btn', root).addEventListener('click', async () => {
    if (!hasCamera()) { toast('Câmera indisponível neste navegador. Use a Galeria.', { type: 'error' }); return; }
    try {
      $('#ph', root).hidden = true;
      canvas.hidden = true;
      $('#prev-img', root).hidden = true;
      video.hidden = false;
      $('#shutter', root).hidden = false;
      await startCamera(video);
      $('#photo-info', root).textContent = 'Enquadre o prato e toque no botão branco.';
    } catch (err) {
      resetPhotoUI(root);
      const msg = err.name === 'NotAllowedError' ? 'Permissão da câmera negada.' : err.name === 'NotFoundError' ? 'Nenhuma câmera encontrada.' : `Erro na câmera: ${err.message}`;
      toast(`${msg} Use a Galeria.`, { type: 'error' });
    }
  });

  $('#shutter', root).addEventListener('click', async () => {
    try {
      const flash = $('#flash', root);
      flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go');
      haptic('tap');
      const r = await captureFrame(video, canvas);
      stopCamera();
      showResult(r, 'Câmera');
    } catch (err) {
      toast(err.message, { type: 'error' });
    }
  });

  $('#file', root).addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    try {
      showResult(await fromFile(file, canvas), 'Galeria');
    } catch (err) {
      toast('Não foi possível ler essa imagem.', { type: 'error' });
    }
    e.target.value = '';
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!checkForm(form)) return;
    if (!editing && !photo) {
      haptic('error');
      toast('Adicione uma foto do prato (câmera ou galeria).', { type: 'error' });
      $('.photo-box', root).classList.remove('shake'); void form.offsetWidth; $('.photo-box', root).classList.add('shake');
      return;
    }
    const fd = Object.fromEntries(new FormData(form));
    const dados = {
      ...(editing || {}),
      nome: fd.nome.trim(),
      categoria: fd.categoria,
      preco: Number(fd.preco),
      tempoPreparo: Number(fd.tempoPreparo),
      restauranteId: fd.restauranteId,
      descricao: fd.descricao.trim()
    };
    if (photo) { dados.fotoBlob = photo.blob; dados.foto = null; dados.fotoCredito = null; }
    const salvo = await saveDish(dados);
    lastAddedId = salvo.id;
    haptic('success');
    closeSheet(dlg, 'saved');
    toast(editing ? 'Prato atualizado ✓' : 'Prato cadastrado ✓ — já aparece na Vitrine');
  });
}
