'use strict';

const MAX_URL = 2048;

/**
 * Valida y normaliza la dirección de destino de un link web.
 * - Si no trae protocolo (ej. "driven.pe/promo"), se asume https://.
 * - Solo http y https: nada de javascript:, data:, file:, etc.
 * - Sin usuario/contraseña en la dirección (truco común de phishing: https://banco.com@sitio-falso.com).
 * - No puede apuntar al propio acortador, para evitar bucles de redirección.
 * Devuelve { url } o { error }.
 */
function normalizeTargetUrl(input, publicHost) {
  let raw = String(input ?? '').trim();
  if (!raw) return { error: 'Escribe la dirección de destino.' };
  if (raw.length > MAX_URL) return { error: `La dirección no puede pasar de ${MAX_URL} caracteres.` };
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) raw = `https://${raw}`;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return { error: 'La dirección de destino no es válida.' };
  }
  if (!['http:', 'https:'].includes(u.protocol)) {
    return { error: 'La dirección debe empezar con http:// o https://.' };
  }
  if (u.username || u.password) return { error: 'La dirección no puede incluir usuario ni contraseña.' };
  const host = u.hostname.toLowerCase();
  if (!host.includes('.') || host.endsWith('.')) return { error: 'La dirección de destino no tiene un dominio válido.' };
  const self = String(publicHost || '').toLowerCase();
  if (self && (host === self || host === `www.${self}`)) {
    return { error: 'El destino no puede ser otro link del acortador.' };
  }
  return { url: u.toString() };
}

/**
 * Pasa al destino los parámetros que trae el link corto (ej. ?utm_source=facebook),
 * sin pisar los que el destino ya tiene definidos.
 */
function forwardQuery(target, query) {
  const keys = Object.keys(query || {});
  if (!keys.length) return target;
  const u = new URL(target);
  for (const k of keys) {
    const v = query[k];
    if (typeof v !== 'string' || u.searchParams.has(k)) continue;
    u.searchParams.set(k, v);
  }
  return u.toString();
}

module.exports = { normalizeTargetUrl, forwardQuery, MAX_URL };
