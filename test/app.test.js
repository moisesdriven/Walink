'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148';

async function start() {
  const cfg = loadConfig({
    PUBLIC_URL: 'https://drvn.test',
    HOME_URL: 'https://driven.example',
    ADMIN_USER: 'equipo',
    ADMIN_PASSWORD: 'clave-de-prueba-123',
    SESSION_SECRET: 'x'.repeat(40),
    COOKIE_SECURE: 'false',
  });
  assert.deepEqual(cfg.errors, []);
  const db = openDb(':memory:');
  const server = createApp(cfg, db).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const req = async (path, { method = 'GET', body, headers = {}, auth = true } = {}) => {
    const res = await fetch(base + path, {
      method,
      redirect: 'manual',
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(auth && cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return res;
  };
  return { server, db, req, close: () => new Promise((r) => server.close(r)) };
}

test('flujo completo: login, crear, redirigir, estadísticas', async (t) => {
  const app = await start();
  t.after(app.close);
  const { req } = app;

  assert.equal((await req('/api/links')).status, 401);
  assert.equal((await req('/api/login', { method: 'POST', body: { user: 'equipo', password: 'mala' } })).status, 401);
  const login = await req('/api/login', { method: 'POST', body: { user: 'equipo', password: 'clave-de-prueba-123' } });
  assert.equal(login.status, 200);

  // Crear con alias propio
  let res = await req('/api/links', {
    method: 'POST',
    body: { title: 'Navidad FB', phone: '987 654 321', message: 'Hola, quiero info de la promo', slug: 'Navidad' },
  });
  assert.equal(res.status, 201);
  const { link } = await res.json();
  assert.equal(link.slug, 'navidad');
  assert.equal(link.phone, '51987654321');
  assert.equal(link.shortUrl, 'https://drvn.test/navidad');
  assert.equal(link.targetUrl, 'https://wa.me/51987654321?text=Hola%2C%20quiero%20info%20de%20la%20promo');

  // Alias repetido, reservado o número inválido
  assert.equal((await req('/api/links', { method: 'POST', body: { phone: '987654321', slug: 'navidad' } })).status, 400);
  assert.equal((await req('/api/links', { method: 'POST', body: { phone: '987654321', slug: 'admin' } })).status, 400);
  res = await req('/api/links', { method: 'POST', body: { phone: '123' } });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /número/);

  // Alias aleatorio
  res = await req('/api/links', { method: 'POST', body: { phone: '+1 305 555 1234' } });
  const auto = (await res.json()).link;
  assert.match(auto.slug, /^[a-z2-9]{6}$/);

  // Redirección (sin sesión, con mayúsculas y UTM)
  res = await req('/NAVIDAD?utm_source=facebook&utm_campaign=dic', { auth: false, headers: { 'User-Agent': MOBILE_UA } });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), link.targetUrl);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  await req('/navidad', { auth: false, headers: { 'User-Agent': MOBILE_UA, Referer: 'https://l.instagram.com/x' } });

  // El robot de WhatsApp recibe la vista previa con la marca y no cuenta como clic
  res = await req('/navidad', { auth: false, headers: { 'User-Agent': 'WhatsApp/2.24 A' } });
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /og:title/);
  assert.match(html, /Driven/);

  res = await req(`/api/links/${link.id}/stats?days=7`);
  const stats = await res.json();
  assert.equal(stats.totals.clicks, 2);
  assert.equal(stats.byDay.length, 7);
  assert.equal(stats.byDay.at(-1).clicks, 2);
  const sources = Object.fromEntries(stats.bySource.map((r) => [r.label, r.clicks]));
  assert.deepEqual(sources, { facebook: 1, 'l.instagram.com': 1 });
  assert.equal(stats.byCampaign.find((r) => r.label === 'dic').clicks, 1);
  assert.equal(stats.byDevice[0].label, 'Celular');

  // Lista con conteo y búsqueda
  let list = (await (await req('/api/links')).json()).links;
  assert.equal(list.length, 2);
  assert.equal(list.find((l) => l.id === link.id).clicks, 2);
  list = (await (await req('/api/links?q=navidad')).json()).links;
  assert.equal(list.length, 1);

  // Editar número y mensaje
  res = await req(`/api/links/${link.id}`, { method: 'PATCH', body: { phone: '912345678', message: 'Nuevo texto' } });
  assert.equal((await res.json()).link.targetUrl, 'https://wa.me/51912345678?text=Nuevo%20texto');

  // Pausar → página de link no disponible
  await req(`/api/links/${link.id}`, { method: 'PATCH', body: { active: false } });
  res = await req('/navidad', { auth: false, headers: { 'User-Agent': MOBILE_UA } });
  assert.equal(res.status, 410);

  // QR
  res = await req(`/api/links/${link.id}/qr?format=svg`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /<svg/);
  res = await req(`/api/links/${link.id}/qr`);
  assert.equal(res.headers.get('content-type'), 'image/png');

  // Eliminar: deja de funcionar y el alias queda reservado
  assert.equal((await req(`/api/links/${link.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await req('/navidad', { auth: false })).status, 404);
  assert.equal((await req('/api/links', { method: 'POST', body: { phone: '987654321', slug: 'navidad' } })).status, 400);

  // www redirige al dominio sin www, conservando el alias
  res = await req('/navidad?utm_source=ig', { auth: false, headers: { 'X-Forwarded-Host': 'www.drvn.test' } });
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://drvn.test/navidad?utm_source=ig');

  // Raíz y alias inexistente
  res = await req('/', { auth: false });
  assert.equal(res.headers.get('location'), 'https://driven.example');
  assert.equal((await req('/no-existe', { auth: false })).status, 404);

  // Cerrar sesión
  await req('/api/logout', { method: 'POST', body: {} });
  assert.equal((await req('/api/links')).status, 401);
});

test('protecciones: solo JSON, cookie alterada y límite de intentos', async (t) => {
  const app = await start();
  t.after(app.close);
  const { req } = app;

  let res = await req('/api/login', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: undefined,
  });
  assert.equal(res.status, 415);

  res = await req('/api/links', { headers: { Cookie: 'walink_session=eyJ1IjoiYWRtaW4iLCJleHAiOjk5OTk5OTk5OTk5OTl9.firma' }, auth: false });
  assert.equal(res.status, 401);

  for (let i = 0; i < 10; i++) {
    await req('/api/login', { method: 'POST', body: { user: 'equipo', password: 'mala' } });
  }
  res = await req('/api/login', { method: 'POST', body: { user: 'equipo', password: 'clave-de-prueba-123' } });
  assert.equal(res.status, 429);
});

test('la configuración exige secretos', () => {
  const cfg = loadConfig({});
  assert.equal(cfg.errors.length, 2);
});
