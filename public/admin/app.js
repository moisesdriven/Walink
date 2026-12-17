'use strict';

const $ = (sel) => document.querySelector(sel);
const state = { config: null, links: [], editing: null, detail: null, typeFilter: '' };

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') {
    showLogin();
    throw new Error('Tu sesión expiró. Vuelve a ingresar.');
  }
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 2200);
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Link copiado');
  } catch {
    prompt('Copia el link:', text);
  }
}

// Igual que el servidor: celular peruano de 9 dígitos → se le agrega 51.
function normalizePhone(input) {
  let d = String(input || '').replace(/[\s\-().+]/g, '');
  if (!/^\d+$/.test(d)) return null;
  if (d.startsWith('00')) d = d.slice(2);
  if (state.config.defaultCountryCode === '51' && /^9\d{8}$/.test(d)) d = '51' + d;
  if (d.length < 8 || d.length > 15 || d.startsWith('0')) return null;
  return d;
}

function formatPhone(p) {
  if (!p) return '';
  if (p.startsWith('51') && p.length === 11) return `+51 ${p.slice(2, 5)} ${p.slice(5, 8)} ${p.slice(8)}`;
  return `+${p}`;
}

function fmtDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
}

// ---------- Marca ----------
function applyBrand() {
  const { brand } = state.config;
  document.documentElement.style.setProperty('--brand', brand.color);
  document.title = `${brand.name} · Walink`;
  document.querySelectorAll('.brand-name').forEach((el) => {
    if (brand.logoUrl) {
      el.innerHTML = `<img src="${esc(brand.logoUrl)}" alt="${esc(brand.name)}">`;
    } else {
      el.textContent = brand.name;
    }
  });
  $('#slug-prefix').textContent = `${state.config.publicUrl.replace(/^https?:\/\//, '')}/`;
}

// ---------- Sesión ----------
function showLogin() {
  $('#app-view').hidden = true;
  $('#login-view').hidden = false;
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
}

function showApp(user) {
  $('#login-view').hidden = true;
  $('#app-view').hidden = false;
  $('#me').textContent = user;
  loadLinks();
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const err = $('#login-error');
  err.hidden = true;
  try {
    const { user } = await api('/login', { method: 'POST', body: { user: f.get('user'), password: f.get('password') } });
    e.target.reset();
    showApp(user);
  } catch (ex) {
    err.textContent = ex.message;
    err.hidden = false;
  }
});

$('#logout-btn').addEventListener('click', async () => {
  await api('/logout', { method: 'POST', body: {} }).catch(() => {});
  showLogin();
});

// ---------- Lista ----------
async function loadLinks() {
  try {
    const params = new URLSearchParams();
    const q = $('#search').value.trim();
    if (q) params.set('q', q);
    if (state.typeFilter) params.set('type', state.typeFilter);
    const qs = params.toString();
    const { links } = await api(`/links${qs ? `?${qs}` : ''}`);
    state.links = links;
    renderLinks();
  } catch (e) { toast(e.message); }
}

function renderLinks() {
  const box = $('#links');
  $('#empty').hidden = state.links.length > 0 || $('#search').value.trim() !== '' || state.typeFilter !== '';
  box.innerHTML = state.links.map((l) => `
    <div class="link-row ${l.active ? '' : 'inactive'}" data-id="${l.id}">
      <div class="link-main">
        <div class="link-title">
          ${esc(l.title || l.slug)}
          <span class="badge type">${l.type === 'url' ? 'Web' : 'WhatsApp'}</span>
          <span class="badge ${l.active ? '' : 'off'}">${l.active ? 'Activo' : 'Pausado'}</span>
        </div>
        <a class="link-short" href="${esc(l.shortUrl)}" target="_blank" rel="noopener">${esc(l.shortUrl.replace(/^https?:\/\//, ''))}</a>
        <div class="link-meta">${l.type === 'url'
          ? '→ ' + esc(l.destination)
          : esc(formatPhone(l.phone)) + (l.message ? ' · “' + esc(l.message) + '”' : '')}</div>
      </div>
      <div class="link-side">
        <div class="clicks">${l.clicks}<small>clics</small></div>
        <button class="btn small" data-act="copy">Copiar</button>
        <button class="btn small" data-act="detail">QR y estadísticas</button>
        <button class="btn small" data-act="edit">Editar</button>
        <button class="btn small" data-act="toggle">${l.active ? 'Pausar' : 'Activar'}</button>
        <button class="btn small danger" data-act="delete">Eliminar</button>
      </div>
    </div>`).join('');
}

$('#links').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const id = Number(btn.closest('.link-row').dataset.id);
  const link = state.links.find((l) => l.id === id);
  if (!link) return;
  try {
    switch (btn.dataset.act) {
      case 'copy': return copy(link.shortUrl);
      case 'edit': return openEditor(link);
      case 'detail': return openDetail(link);
      case 'toggle':
        await api(`/links/${id}`, { method: 'PATCH', body: { active: !link.active } });
        toast(link.active ? 'Link pausado' : 'Link activado');
        return loadLinks();
      case 'delete':
        if (!confirm(`¿Eliminar el link ${link.shortUrl}?\n\nDejará de funcionar y su alias no se podrá volver a usar.`)) return;
        await api(`/links/${id}`, { method: 'DELETE' });
        toast('Link eliminado');
        return loadLinks();
    }
  } catch (ex) { toast(ex.message); }
});

$('#type-filter').addEventListener('click', (e) => {
  const tab = e.target.closest('.tab');
  if (!tab) return;
  state.typeFilter = tab.dataset.type;
  document.querySelectorAll('#type-filter .tab').forEach((t) => t.classList.toggle('active', t === tab));
  loadLinks();
});

let searchTimer;
$('#search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadLinks, 250);
});

// ---------- Crear / editar ----------
const form = $('#link-form');

function currentType() {
  return state.editing ? state.editing.type : form.querySelector('input[name=type]:checked').value;
}

function setMode(type) {
  form.dataset.mode = type;
  form.phone.required = type === 'whatsapp';
  form.destination.required = type === 'url';
}

function openEditor(link = null) {
  state.editing = link;
  form.reset();
  $('#link-error').hidden = true;
  $('#link-dialog-title').textContent = link ? 'Editar link' : 'Nuevo link';
  $('#link-submit').textContent = link ? 'Guardar cambios' : 'Crear link';
  const defaultType = state.typeFilter || 'whatsapp';
  form.querySelector(`input[name=type][value="${link ? link.type : defaultType}"]`).checked = true;
  // El tipo se elige al crear; un link ya creado no cambia de tipo.
  $('#type-picker').hidden = !!link;
  if (link) {
    form.title.value = link.title;
    form.slug.value = link.slug;
    if (link.type === 'url') form.destination.value = link.destination || '';
    else {
      form.phone.value = link.phone;
      form.message.value = link.message;
    }
  }
  setMode(currentType());
  updatePreview();
  $('#link-dialog').showModal();
  (currentType() === 'url' ? form.destination : form.phone).focus();
}

$('#new-btn').addEventListener('click', () => openEditor());

// Misma regla que el servidor: sin protocolo se asume https://, y solo se aceptan http y https.
function parseDestination(value) {
  let raw = String(value || '').trim();
  if (!raw) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) raw = `https://${raw}`;
  try {
    const u = new URL(raw);
    if (!['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.')) return null;
    return u;
  } catch {
    return null;
  }
}

function updatePreview() {
  const slug = form.slug.value.trim().toLowerCase();
  $('#pv-short').textContent = `${state.config.publicUrl.replace(/^https?:\/\//, '')}/${slug || '…'}`;
  const dest = parseDestination(form.destination.value);
  const urlHint = $('#url-hint');
  if (!form.destination.value.trim()) {
    urlHint.textContent = 'Pega la dirección completa. Si no tiene https://, se agrega sola.';
    urlHint.className = 'hint';
  } else if (dest) {
    urlHint.textContent = `Llevará a ${dest.hostname}`;
    urlHint.className = 'hint ok';
  } else {
    urlHint.textContent = 'Dirección no válida';
    urlHint.className = 'hint bad';
  }
  $('#pv-domain').textContent = dest ? dest.hostname.replace(/^www\./, '') : '—';
  $('#pv-full').textContent = dest ? dest.toString() : '';

  const phone = normalizePhone(form.phone.value);
  const hint = $('#phone-hint');
  if (!form.phone.value.trim()) {
    hint.textContent = 'Incluye el código de país. Si es un celular de Perú basta con los 9 dígitos.';
    hint.className = 'hint';
  } else if (phone) {
    hint.textContent = `Se abrirá el chat con ${formatPhone(phone)}`;
    hint.className = 'hint ok';
  } else {
    hint.textContent = 'Número no válido';
    hint.className = 'hint bad';
  }
  $('#pv-number').textContent = phone ? formatPhone(phone) : '—';
  const msg = form.message.value;
  $('#msg-count').textContent = msg.length;
  const input = $('#pv-input');
  input.textContent = msg.trim() || 'Mensaje';
  input.classList.toggle('placeholder', !msg.trim());
}

form.addEventListener('input', updatePreview);
form.addEventListener('change', (e) => {
  if (e.target.name === 'type') {
    setMode(e.target.value);
    $('#link-error').hidden = true;
    (e.target.value === 'url' ? form.destination : form.phone).focus();
  }
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const type = currentType();
  const body = {
    title: form.title.value,
    slug: form.slug.value.trim() || undefined,
    ...(type === 'url'
      ? { destination: form.destination.value }
      : { phone: form.phone.value, message: form.message.value }),
  };
  if (!state.editing) body.type = type;
  const btn = $('#link-submit');
  btn.disabled = true;
  try {
    if (state.editing) {
      if (body.slug && body.slug !== state.editing.slug &&
          !confirm('Si cambias el alias, el link anterior dejará de funcionar (incluidos los QR ya impresos). ¿Continuar?')) {
        return;
      }
      await api(`/links/${state.editing.id}`, { method: 'PATCH', body });
      toast('Cambios guardados');
    } else {
      const { link } = await api('/links', { method: 'POST', body });
      await copy(link.shortUrl);
      toast('Link creado y copiado');
    }
    $('#link-dialog').close();
    loadLinks();
  } catch (ex) {
    $('#link-error').textContent = ex.message;
    $('#link-error').hidden = false;
  } finally {
    btn.disabled = false;
  }
});

// ---------- Detalle ----------
async function openDetail(link) {
  state.detail = link;
  $('#d-title').textContent = link.title || link.slug;
  $('#d-short').textContent = link.shortUrl.replace(/^https?:\/\//, '');
  $('#d-short').href = link.shortUrl;
  const base = `/api/links/${link.id}/qr`;
  $('#d-qr').src = `${base}?format=png&t=${Date.now()}`;
  $('#d-qr-png').href = `${base}?format=png&download=1`;
  $('#d-qr-svg').href = `${base}?format=svg&download=1`;
  $('#detail-dialog').showModal();
  await loadStats();
}

async function loadStats() {
  const link = state.detail;
  if (!link) return;
  try {
    const s = await api(`/links/${link.id}/stats?days=${$('#d-days').value}`);
    $('#d-clicks').textContent = s.totals.clicks;
    $('#d-visitors').textContent = s.totals.visitors;
    const max = Math.max(1, ...s.byDay.map((d) => d.clicks));
    $('#d-chart').innerHTML = s.byDay.map((d) =>
      `<div class="bar" style="height:${(d.clicks / max) * 100}%" title="${esc(d.day)}: ${d.clicks} clics"></div>`).join('');
    const list = (rows) => rows.length
      ? rows.map((r) => `<li><span>${esc(r.label)}</span><strong>${r.clicks}</strong></li>`).join('')
      : '<li class="muted"><span>Sin datos</span></li>';
    $('#d-source').innerHTML = list(s.bySource);
    $('#d-device').innerHTML = list(s.byDevice);
    $('#d-os').innerHTML = list(s.byOs);
    $('#d-campaign').innerHTML = list(s.byCampaign);
  } catch (e) { toast(e.message); }
}

$('#d-days').addEventListener('change', loadStats);

document.querySelectorAll('[data-close]').forEach((b) =>
  b.addEventListener('click', () => b.closest('dialog').close()));

// ---------- Inicio ----------
(async function init() {
  state.config = await fetch('/admin/config.json').then((r) => r.json());
  applyBrand();
  try {
    const { user } = await api('/me');
    showApp(user);
  } catch {
    showLogin();
  }
})();
