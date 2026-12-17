'use strict';
// Arranca una instancia de prueba con base de datos en memoria. No contiene pruebas.
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config');
const { openDb } = require('../src/db');
const { createApp } = require('../src/app');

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

module.exports = { start };
