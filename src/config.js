'use strict';

function bool(v, def) {
  if (v === undefined || v === '') return def;
  return ['1', 'true', 'yes', 'si', 'sí'].includes(String(v).toLowerCase());
}

function parseTrustProxy(v) {
  if (v === undefined || v === '') return 1;
  if (/^\d+$/.test(String(v))) return Number(v);
  if (['true', 'false'].includes(String(v).toLowerCase())) return String(v).toLowerCase() === 'true';
  return v; // lista de IPs o subredes
}

function loadConfig(env = process.env) {
  const cfg = {
    port: Number(env.PORT || 3000),
    dbPath: env.DB_PATH || './data/walink.db',
    // Dominio público del acortador, sin barra final. Ej: https://drvn.pe
    publicUrl: (env.PUBLIC_URL || 'http://localhost:3000').replace(/\/+$/, ''),
    // A dónde va quien entra a la raíz del dominio corto.
    homeUrl: env.HOME_URL || 'https://driven.pe',
    defaultCountryCode: String(env.DEFAULT_COUNTRY_CODE || '51').replace(/\D/g, ''),
    adminUser: env.ADMIN_USER || 'admin',
    adminPassword: env.ADMIN_PASSWORD || '',
    adminPasswordHash: env.ADMIN_PASSWORD_HASH || '',
    sessionSecret: env.SESSION_SECRET || '',
    sessionHours: Number(env.SESSION_HOURS || 12),
    cookieSecure: bool(env.COOKIE_SECURE, (env.PUBLIC_URL || '').startsWith('https://')),
    // Zona horaria de las estadísticas por día (Perú = -5).
    tzOffsetHours: Number(env.TZ_OFFSET_HOURS ?? -5),
    // Cantidad de proxies delante (Traefik/Caddy = 1), para leer bien el IP real del visitante.
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    brand: {
      name: env.BRAND_NAME || 'Driven',
      color: env.BRAND_COLOR || '#2563eb',
      logoUrl: env.BRAND_LOGO_URL || '',
      previewTitle: env.PREVIEW_TITLE || 'Escríbenos por WhatsApp',
      previewDescription: env.PREVIEW_DESCRIPTION || 'Te atendemos al instante.',
      previewImage: env.PREVIEW_IMAGE_URL || '',
    },
  };

  const errors = [];
  if (!cfg.sessionSecret || cfg.sessionSecret.length < 32) {
    errors.push('SESSION_SECRET debe tener al menos 32 caracteres.');
  }
  if (!cfg.adminPassword && !cfg.adminPasswordHash) {
    errors.push('Define ADMIN_PASSWORD_HASH (recomendado) o ADMIN_PASSWORD.');
  }
  if (!cfg.defaultCountryCode) errors.push('DEFAULT_COUNTRY_CODE no es válido.');
  cfg.errors = errors;
  return cfg;
}

module.exports = { loadConfig };
