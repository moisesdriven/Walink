'use strict';
const crypto = require('node:crypto');
const { normalizePhone, buildWhatsAppUrl } = require('./whatsapp');
const { normalizeSlug, validateSlug, randomSlug } = require('./slug');
const { parseDevice } = require('./ua');
const { normalizeTargetUrl } = require('./weburl');

const TYPES = ['whatsapp', 'url'];

const MAX_MESSAGE = 1000;
const MAX_TITLE = 120;

class ValidationError extends Error {}

function createLinkService(db, cfg) {
  const q = {
    bySlug: db.prepare('SELECT * FROM links WHERE slug = ?'),
    byId: db.prepare('SELECT * FROM links WHERE id = ? AND deleted_at IS NULL'),
    insert: db.prepare(`INSERT INTO links (slug, type, title, phone, message, target_url, created_by)
                        VALUES (@slug, @type, @title, @phone, @message, @target_url, @created_by)`),
    insertClick: db.prepare(`INSERT INTO clicks (link_id, device, os, referer_host, utm_source, utm_medium, utm_campaign, visitor)
                             VALUES (@link_id, @device, @os, @referer_host, @utm_source, @utm_medium, @utm_campaign, @visitor)`),
  };

  function toDto(row) {
    if (!row) return null;
    return {
      id: row.id,
      slug: row.slug,
      type: row.type,
      title: row.title,
      phone: row.phone,
      message: row.message,
      destination: row.type === 'url' ? row.target_url : undefined,
      active: !!row.active,
      shortUrl: `${cfg.publicUrl}/${row.slug}`,
      targetUrl: resolveTarget(row),
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      clicks: row.clicks ?? undefined,
      lastClickAt: row.last_click_at ?? undefined,
    };
  }

  const publicHost = new URL(cfg.publicUrl).hostname;

  // Punto único para saber a dónde manda cada tipo de link.
  function resolveTarget(row) {
    if (row.type === 'whatsapp') return buildWhatsAppUrl(row.phone, row.message);
    return row.target_url || null;
  }

  function cleanFields(input, { partial, type }) {
    const out = {};
    if (type === 'url') {
      if (!partial || input.destination !== undefined) {
        const r = normalizeTargetUrl(input.destination, publicHost);
        if (r.error) throw new ValidationError(r.error);
        out.target_url = r.url;
      }
    }
    if (type === 'whatsapp' && (!partial || input.phone !== undefined)) {
      const phone = normalizePhone(input.phone, cfg.defaultCountryCode);
      if (!phone) throw new ValidationError('El número de WhatsApp no es válido. Usa el formato con código de país, por ejemplo 51987654321.');
      out.phone = phone;
    }
    if (type === 'whatsapp' && (!partial || input.message !== undefined)) {
      const message = String(input.message ?? '').replace(/\r\n/g, '\n').trim();
      if (message.length > MAX_MESSAGE) throw new ValidationError(`El mensaje no puede pasar de ${MAX_MESSAGE} caracteres.`);
      out.message = message;
    }
    if (!partial || input.title !== undefined) {
      const title = String(input.title ?? '').trim();
      if (title.length > MAX_TITLE) throw new ValidationError(`El nombre no puede pasar de ${MAX_TITLE} caracteres.`);
      out.title = title;
    }
    if (input.slug !== undefined && input.slug !== null && String(input.slug).trim() !== '') {
      const slug = normalizeSlug(input.slug);
      const err = validateSlug(slug);
      if (err) throw new ValidationError(err);
      out.slug = slug;
    }
    if (partial && input.active !== undefined) out.active = input.active ? 1 : 0;
    return out;
  }

  function slugTaken(slug, exceptId) {
    // Los alias de links eliminados siguen reservados: un QR impreso nunca debe apuntar a otro número.
    const row = q.bySlug.get(slug);
    return !!row && row.id !== exceptId;
  }

  function create(input, user) {
    const type = input.type === undefined ? 'whatsapp' : input.type;
    if (!TYPES.includes(type)) throw new ValidationError('Tipo de link no válido.');
    const f = { phone: null, message: '', target_url: null, ...cleanFields(input, { partial: false, type }), type };
    if (f.slug) {
      if (slugTaken(f.slug)) throw new ValidationError(`El alias "${f.slug}" ya está en uso.`);
    } else {
      let tries = 0;
      do {
        f.slug = randomSlug(tries < 5 ? 6 : 8);
        tries++;
      } while (slugTaken(f.slug) && tries < 20);
    }
    const info = q.insert.run({ ...f, created_by: user || null });
    return toDto(q.byId.get(info.lastInsertRowid));
  }

  function update(id, input) {
    const existing = q.byId.get(id);
    if (!existing) return null;
    if (input.type !== undefined && input.type !== existing.type) {
      throw new ValidationError('No se puede cambiar el tipo de un link ya creado. Crea uno nuevo.');
    }
    const f = cleanFields(input, { partial: true, type: existing.type });
    if (f.slug && f.slug !== existing.slug && slugTaken(f.slug, id)) {
      throw new ValidationError(`El alias "${f.slug}" ya está en uso.`);
    }
    const keys = Object.keys(f);
    if (keys.length) {
      const sets = keys.map((k) => `${k} = @${k}`).join(', ');
      db.prepare(`UPDATE links SET ${sets}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = @id`)
        .run({ ...f, id });
    }
    return get(id);
  }

  function remove(id) {
    const info = db.prepare(`UPDATE links SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), active = 0
                             WHERE id = ? AND deleted_at IS NULL`).run(id);
    return info.changes > 0;
  }

  function get(id) {
    const row = db.prepare(`
      SELECT l.*, (SELECT COUNT(*) FROM clicks c WHERE c.link_id = l.id) AS clicks,
             (SELECT MAX(ts) FROM clicks c WHERE c.link_id = l.id) AS last_click_at
      FROM links l WHERE l.id = ? AND l.deleted_at IS NULL`).get(id);
    return toDto(row);
  }

  function list({ search, type } = {}) {
    const term = search ? `%${String(search).toLowerCase()}%` : null;
    const t = TYPES.includes(type) ? type : null;
    const rows = db.prepare(`
      SELECT l.*, COUNT(c.id) AS clicks, MAX(c.ts) AS last_click_at
      FROM links l LEFT JOIN clicks c ON c.link_id = l.id
      WHERE l.deleted_at IS NULL
        AND (@t IS NULL OR l.type = @t)
        AND (@term IS NULL OR lower(l.slug) LIKE @term OR lower(l.title) LIKE @term
             OR l.phone LIKE @term OR lower(l.message) LIKE @term OR lower(l.target_url) LIKE @term)
      GROUP BY l.id ORDER BY l.created_at DESC, l.id DESC`).all({ term, t });
    return rows.map(toDto);
  }

  function findForRedirect(slug) {
    return q.bySlug.get(normalizeSlug(slug)) || null;
  }

  function recordClick(link, { ua, referer, query, ip }) {
    const { device, os } = parseDevice(ua);
    let refererHost = null;
    try { if (referer) refererHost = new URL(referer).hostname.slice(0, 200); } catch { /* ignorar */ }
    const pick = (k) => (typeof query[k] === 'string' && query[k] ? query[k].slice(0, 100) : null);
    // Visitante anónimo: hash del IP + navegador con la clave del servidor, rota cada día. No se guarda el IP.
    const day = new Date().toISOString().slice(0, 10);
    const visitor = crypto.createHmac('sha256', cfg.sessionSecret)
      .update(`${day}|${ip}|${ua || ''}`).digest('base64url').slice(0, 22);
    q.insertClick.run({
      link_id: link.id, device, os, referer_host: refererHost,
      utm_source: pick('utm_source'), utm_medium: pick('utm_medium'), utm_campaign: pick('utm_campaign'),
      visitor,
    });
  }

  function stats(id, days = 30) {
    const link = get(id);
    if (!link) return null;
    const d = Math.min(Math.max(Number(days) || 30, 1), 365);
    const off = Number(cfg.tzOffsetHours) || 0;
    const localDay = (msAgo) => new Date(Date.now() + off * 3600000 - msAgo).toISOString().slice(0, 10);
    const since = localDay((d - 1) * 86400000);
    const shift = `${off >= 0 ? '+' : '-'}${Math.abs(off) * 60} minutes`;
    // `sinceUtc` deja que SQLite use el índice; `date(ts, @shift)` hace el corte exacto en hora local.
    const sinceUtc = new Date(Date.now() - (d + 1) * 86400000).toISOString();
    const p = { id, since, shift, sinceUtc };
    const where = `link_id = @id AND ts >= @sinceUtc AND date(ts, @shift) >= @since`;
    const totals = db.prepare(`SELECT COUNT(*) AS clicks, COUNT(DISTINCT visitor) AS visitors FROM clicks WHERE ${where}`).get(p);
    const group = (col, empty = 'Directo / desconocido') => db.prepare(
      `SELECT COALESCE(${col}, '${empty}') AS label, COUNT(*) AS clicks FROM clicks
       WHERE ${where} GROUP BY label ORDER BY clicks DESC LIMIT 10`).all(p);
    const byDayRows = db.prepare(
      `SELECT date(ts, @shift) AS day, COUNT(*) AS clicks FROM clicks WHERE ${where} GROUP BY day`).all(p);
    const map = new Map(byDayRows.map((r) => [r.day, r.clicks]));
    const byDay = [];
    for (let i = d - 1; i >= 0; i--) {
      const day = localDay(i * 86400000);
      byDay.push({ day, clicks: map.get(day) || 0 });
    }
    return {
      link, days: d, totals, byDay,
      byDevice: group('device', 'Otro'),
      byOs: group('os', 'Otro'),
      bySource: group("COALESCE(utm_source, referer_host)"),
      byCampaign: group('utm_campaign', 'Sin campaña'),
    };
  }

  return { create, update, remove, get, list, findForRedirect, recordClick, stats, resolveTarget };
}

module.exports = { createLinkService, ValidationError, TYPES };
