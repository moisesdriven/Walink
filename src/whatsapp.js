'use strict';

/**
 * Normaliza un número a formato internacional sin "+" (lo que pide wa.me).
 * - Quita espacios, guiones, paréntesis y el "+".
 * - Quita el prefijo internacional "00".
 * - Si es un celular peruano de 9 dígitos (empieza en 9), le antepone el código de país por defecto.
 * Devuelve null si no parece un número válido (8 a 15 dígitos, estándar E.164).
 */
function normalizePhone(input, defaultCountryCode = '51') {
  if (input === undefined || input === null) return null;
  let digits = String(input).replace(/[\s\-().+]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (defaultCountryCode === '51' && /^9\d{8}$/.test(digits)) digits = '51' + digits;
  if (digits.length < 8 || digits.length > 15) return null;
  if (digits.startsWith('0')) return null;
  return digits;
}

function buildWhatsAppUrl(phone, message) {
  const base = `https://wa.me/${phone}`;
  const text = (message || '').trim();
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

module.exports = { normalizePhone, buildWhatsAppUrl };
