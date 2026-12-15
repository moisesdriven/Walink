'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizePhone, buildWhatsAppUrl } = require('../src/whatsapp');
const { validateSlug, randomSlug, normalizeSlug } = require('../src/slug');
const { isPreviewBot, parseDevice } = require('../src/ua');
const { hashPassword, verifyPassword } = require('../src/auth');

test('normaliza números de Perú y con código de país', () => {
  assert.equal(normalizePhone('987 654 321'), '51987654321');
  assert.equal(normalizePhone('+51 987-654-321'), '51987654321');
  assert.equal(normalizePhone('0051987654321'), '51987654321');
  assert.equal(normalizePhone('(51) 987654321'), '51987654321');
  assert.equal(normalizePhone('+1 (305) 555-1234'), '13055551234');
  assert.equal(normalizePhone('5215512345678'), '5215512345678');
});

test('rechaza números inválidos', () => {
  for (const bad of ['', null, 'abc', '123', '0987654321', '1234567890123456', '98765abc1']) {
    assert.equal(normalizePhone(bad), null, `debió rechazar ${bad}`);
  }
});

test('arma el link de WhatsApp con el texto codificado', () => {
  assert.equal(buildWhatsAppUrl('51987654321', ''), 'https://wa.me/51987654321');
  assert.equal(
    buildWhatsAppUrl('51987654321', 'Hola, quiero info & precio?\n¡Gracias! 🙌'),
    'https://wa.me/51987654321?text=Hola%2C%20quiero%20info%20%26%20precio%3F%0A%C2%A1Gracias!%20%F0%9F%99%8C',
  );
});

test('valida alias', () => {
  assert.equal(validateSlug('promo-navidad'), null);
  assert.equal(validateSlug('a'), null);
  assert.ok(validateSlug('admin'));
  assert.ok(validateSlug('-promo'));
  assert.ok(validateSlug('con espacio'));
  assert.ok(validateSlug('ñandú'));
  assert.equal(normalizeSlug('  PromoNavidad '), 'promonavidad');
  assert.match(randomSlug(), /^[a-z2-9]{6}$/);
});

test('detecta robots de vista previa y dispositivos', () => {
  assert.ok(isPreviewBot('WhatsApp/2.23.20.0 A'));
  assert.ok(isPreviewBot('facebookexternalhit/1.1'));
  assert.ok(!isPreviewBot('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148'));
  assert.deepEqual(parseDevice('Mozilla/5.0 (Linux; Android 14) Mobile Safari'), { device: 'Celular', os: 'Android' });
  assert.deepEqual(parseDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), { device: 'Escritorio', os: 'Windows' });
});

test('hash de contraseña', () => {
  const h = hashPassword('una-clave-larga');
  assert.ok(verifyPassword('una-clave-larga', h));
  assert.ok(!verifyPassword('otra-clave', h));
  assert.ok(!h.includes('$'));
});
