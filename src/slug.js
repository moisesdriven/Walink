'use strict';
const crypto = require('node:crypto');

// Sin caracteres que se confunden al leerlos o dictarlos (0/o, 1/l/i).
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const RESERVED = new Set([
  'admin', 'api', 'health', 'assets', 'static', 'login', 'logout',
  'favicon.ico', 'robots.txt', 'www', 'app', 'web',
]);
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-_]{0,62}[a-z0-9])?$/;

function normalizeSlug(input) {
  return String(input || '').trim().toLowerCase();
}

function validateSlug(slug) {
  if (!SLUG_RE.test(slug)) {
    return 'El alias solo puede tener letras, números, guiones o guion bajo (máx. 64) y no puede empezar ni terminar con guion.';
  }
  if (RESERVED.has(slug)) return `"${slug}" es una palabra reservada.`;
  return null;
}

function randomSlug(length = 6) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

module.exports = { normalizeSlug, validateSlug, randomSlug, RESERVED };
