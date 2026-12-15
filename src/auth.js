'use strict';
const crypto = require('node:crypto');

const COOKIE = 'walink_session';

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 64);
  return `scrypt:${salt.toString("hex")}:${key.toString("hex")}`;
}

function verifyPassword(password, stored) {
  const [algo, saltHex, keyHex] = String(stored).split(":");
  if (algo !== 'scrypt' || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

function safeEqualStrings(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function createAuth(cfg) {
  const sign = (payload) =>
    crypto.createHmac('sha256', cfg.sessionSecret).update(payload).digest('base64url');

  function checkCredentials(user, password) {
    if (typeof user !== 'string' || typeof password !== 'string') return false;
    const userOk = safeEqualStrings(user, cfg.adminUser);
    const passOk = cfg.adminPasswordHash
      ? verifyPassword(password, cfg.adminPasswordHash)
      : safeEqualStrings(password, cfg.adminPassword);
    return userOk && passOk;
  }

  function issue(res, user) {
    const exp = Date.now() + cfg.sessionHours * 3600 * 1000;
    const payload = Buffer.from(JSON.stringify({ u: user, exp })).toString('base64url');
    res.cookie(COOKIE, `${payload}.${sign(payload)}`, {
      httpOnly: true,
      secure: cfg.cookieSecure,
      sameSite: 'strict',
      path: '/',
      maxAge: cfg.sessionHours * 3600 * 1000,
    });
  }

  function clear(res) {
    res.clearCookie(COOKIE, { path: '/' });
  }

  function read(req) {
    const raw = parseCookies(req.headers.cookie)[COOKIE];
    if (!raw) return null;
    const [payload, sig] = raw.split('.');
    if (!payload || !sig) return null;
    const expected = sign(payload);
    if (sig.length !== expected.length ||
        !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
      if (!data.exp || data.exp < Date.now()) return null;
      return data.u;
    } catch {
      return null;
    }
  }

  function requireAuth(req, res, next) {
    const user = read(req);
    if (!user) return res.status(401).json({ error: 'No autorizado' });
    req.user = user;
    next();
  }

  return { checkCredentials, issue, clear, read, requireAuth };
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignorar */ }
  }
  return out;
}

// Límite simple en memoria para los intentos de inicio de sesión.
function createRateLimiter({ max, windowMs }) {
  const hits = new Map();
  return {
    tooMany(key) {
      const now = Date.now();
      const entry = hits.get(key);
      if (!entry || entry.reset < now) return false;
      return entry.count >= max;
    },
    fail(key) {
      const now = Date.now();
      const entry = hits.get(key);
      if (!entry || entry.reset < now) hits.set(key, { count: 1, reset: now + windowMs });
      else entry.count++;
      if (hits.size > 10000) {
        for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
      }
    },
    reset(key) { hits.delete(key); },
  };
}

module.exports = { createAuth, hashPassword, verifyPassword, createRateLimiter };
