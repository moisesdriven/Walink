'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');

const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14) Mobile Safari';

async function login(req) {
  const r = await req('/api/login', { method: 'POST', body: { user: 'equipo', password: 'clave-de-prueba-123' } });
  assert.equal(r.status, 200);
}

test('módulo 2: links web', async (t) => {
  const app = await start();
  t.after(app.close);
  const { req } = app;
  await login(req);

  // Crear
  let res = await req('/api/links', {
    method: 'POST',
    body: { type: 'url', title: 'Landing Navidad', destination: 'driven.pe/navidad?ref=corto', slug: 'web-navidad' },
  });
  assert.equal(res.status, 201);
  const { link } = await res.json();
  assert.equal(link.type, 'url');
  assert.equal(link.destination, 'https://driven.pe/navidad?ref=corto');
  assert.equal(link.targetUrl, 'https://driven.pe/navidad?ref=corto');
  assert.equal(link.phone, null);

  // Destinos rechazados
  for (const destination of ['javascript:alert(1)', 'https://drvn.test/otro', '', undefined]) {
    res = await req('/api/links', { method: 'POST', body: { type: 'url', destination } });
    assert.equal(res.status, 400, `debió rechazar ${destination}`);
  }
  res = await req('/api/links', { method: 'POST', body: { type: 'otro', destination: 'https://a.com' } });
  assert.equal(res.status, 400);

  // Un link web no exige número, y uno de WhatsApp sigue funcionando igual (por defecto)
  res = await req('/api/links', { method: 'POST', body: { phone: '987654321', message: 'Hola', slug: 'wa' } });
  assert.equal(res.status, 201);
  assert.equal((await res.json()).link.type, 'whatsapp');

  // Redirección con UTM reenviados y conteo de clic
  res = await req('/web-navidad?utm_source=facebook&utm_campaign=dic', { auth: false, headers: { 'User-Agent': MOBILE_UA } });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'),
    'https://driven.pe/navidad?ref=corto&utm_source=facebook&utm_campaign=dic');

  // Los robots de vista previa siguen la redirección (para ver la imagen del destino) y no cuentan
  res = await req('/web-navidad', { auth: false, headers: { 'User-Agent': 'facebookexternalhit/1.1' } });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), 'https://driven.pe/navidad?ref=corto');

  res = await req(`/api/links/${link.id}/stats`);
  const stats = await res.json();
  assert.equal(stats.totals.clicks, 1);
  assert.equal(stats.bySource[0].label, 'facebook');

  // Filtros y búsqueda por destino
  let list = (await (await req('/api/links?type=url')).json()).links;
  assert.deepEqual(list.map((l) => l.slug), ['web-navidad']);
  list = (await (await req('/api/links?type=whatsapp')).json()).links;
  assert.deepEqual(list.map((l) => l.slug), ['wa']);
  list = (await (await req('/api/links?q=driven.pe')).json()).links;
  assert.deepEqual(list.map((l) => l.slug), ['web-navidad']);

  // Editar destino; el tipo no se puede cambiar
  res = await req(`/api/links/${link.id}`, { method: 'PATCH', body: { destination: 'https://driven.pe/nueva' } });
  assert.equal((await res.json()).link.targetUrl, 'https://driven.pe/nueva');
  res = await req(`/api/links/${link.id}`, { method: 'PATCH', body: { type: 'whatsapp' } });
  assert.equal(res.status, 400);
  res = await req(`/api/links/${link.id}`, { method: 'PATCH', body: { destination: 'javascript:alert(1)' } });
  assert.equal(res.status, 400);

  // QR del link web
  res = await req(`/api/links/${link.id}/qr?format=svg`);
  assert.equal(res.status, 200);
});
