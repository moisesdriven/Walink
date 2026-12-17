'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeTargetUrl, forwardQuery } = require('../src/weburl');

test('normaliza direcciones de destino', () => {
  assert.equal(normalizeTargetUrl('https://driven.pe/promo', 'driv.fyi').url, 'https://driven.pe/promo');
  assert.equal(normalizeTargetUrl('  driven.pe/promo?x=1 ', 'driv.fyi').url, 'https://driven.pe/promo?x=1');
  assert.equal(normalizeTargetUrl('http://tienda.com', 'driv.fyi').url, 'http://tienda.com/');
  assert.equal(normalizeTargetUrl('https://www.youtube.com/watch?v=abc&t=10', 'driv.fyi').url,
    'https://www.youtube.com/watch?v=abc&t=10');
  assert.equal(normalizeTargetUrl('https://ejemplo.pe/página con espacio', 'driv.fyi').url,
    'https://ejemplo.pe/p%C3%A1gina%20con%20espacio');
});

test('rechaza destinos peligrosos o inválidos', () => {
  const bad = [
    '', 'javascript:alert(1)', 'data:text/html,hola', 'file:///etc/passwd', 'ftp://x.com/a',
    'https://banco.com@sitio-falso.com', 'https://localhost:3000', 'https://driv.fyi/otro',
    'https://www.driv.fyi/otro', 'http://', 'no es una url', 'https://' + 'a'.repeat(2050) + '.com',
  ];
  for (const b of bad) assert.ok(normalizeTargetUrl(b, 'driv.fyi').error, `debió rechazar ${b.slice(0, 40)}`);
});

test('pasa los UTM al destino sin pisar los que ya tiene', () => {
  assert.equal(forwardQuery('https://a.com/x', {}), 'https://a.com/x');
  assert.equal(forwardQuery('https://a.com/x', { utm_source: 'fb', utm_campaign: 'dic' }),
    'https://a.com/x?utm_source=fb&utm_campaign=dic');
  assert.equal(forwardQuery('https://a.com/x?utm_source=google', { utm_source: 'fb', utm_medium: 'cpc' }),
    'https://a.com/x?utm_source=google&utm_medium=cpc');
  assert.equal(forwardQuery('https://a.com/x', { lista: ['1', '2'] }), 'https://a.com/x');
});
