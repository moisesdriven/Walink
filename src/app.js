'use strict';
const path = require('node:path');
const express = require('express');
const QRCode = require('qrcode');
const { createAuth, createRateLimiter } = require('./auth');
const { createLinkService, ValidationError } = require('./links');
const { isPreviewBot } = require('./ua');
const { forwardQuery } = require('./weburl');
const views = require('./views');

function createApp(cfg, db) {
  const app = express();
  const links = createLinkService(db, cfg);
  const auth = createAuth(cfg);
  const loginLimiter = createRateLimiter({ max: 10, windowMs: 15 * 60 * 1000 });

  app.disable('x-powered-by');
  app.set('trust proxy', cfg.trustProxy);

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'DENY',
    });
    next();
  });

  // www.dominio → dominio, conservando el alias y los parámetros (ej. www.driv.fyi/navidad → driv.fyi/navidad).
  const publicHost = new URL(cfg.publicUrl).hostname;
  app.use((req, res, next) => {
    if (req.hostname === `www.${publicHost}`) return res.redirect(301, cfg.publicUrl + req.originalUrl);
    next();
  });

  app.get('/health', (req, res) => {
    db.prepare('SELECT 1').get();
    res.json({ ok: true });
  });

  app.get('/robots.txt', (req, res) => {
    res.type('text/plain').send('User-agent: *\nDisallow: /admin\nDisallow: /api\n');
  });

  // ---------- Panel de administración ----------
  app.use('/admin', express.static(path.join(__dirname, '..', 'public', 'admin'), {
    index: 'index.html',
    setHeaders: (res) => res.set('Cache-Control', 'no-cache'),
  }));
  app.get('/admin/config.json', (req, res) => {
    res.json({ brand: cfg.brand, publicUrl: cfg.publicUrl, defaultCountryCode: cfg.defaultCountryCode });
  });

  // ---------- API ----------
  const api = express.Router();
  api.use(express.json({ limit: '20kb' }));
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Las escrituras con cuerpo solo se aceptan como JSON: junto con la cookie SameSite=Strict, frena CSRF.
    // (Un formulario de otro sitio no puede enviar JSON ni hacer DELETE sin pasar por CORS.)
    if (['POST', 'PUT', 'PATCH'].includes(req.method) && !req.is('application/json')) {
      return res.status(415).json({ error: 'Se esperaba JSON' });
    }
    next();
  });

  api.post('/login', (req, res) => {
    const key = req.ip;
    if (loginLimiter.tooMany(key)) {
      return res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos.' });
    }
    const { user, password } = req.body || {};
    if (!auth.checkCredentials(user, password)) {
      loginLimiter.fail(key);
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
    }
    loginLimiter.reset(key);
    auth.issue(res, user);
    res.json({ user });
  });

  api.post('/logout', (req, res) => {
    auth.clear(res);
    res.json({ ok: true });
  });

  api.get('/me', auth.requireAuth, (req, res) => res.json({ user: req.user }));

  api.get('/links', auth.requireAuth, (req, res) => {
    res.json({ links: links.list({ search: req.query.q, type: req.query.type }) });
  });

  api.post('/links', auth.requireAuth, (req, res) => {
    res.status(201).json({ link: links.create(req.body || {}, req.user) });
  });

  const idParam = (req, res, next) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'No encontrado' });
    req.linkId = id;
    next();
  };

  api.get('/links/:id', auth.requireAuth, idParam, (req, res) => {
    const link = links.get(req.linkId);
    if (!link) return res.status(404).json({ error: 'No encontrado' });
    res.json({ link });
  });

  api.patch('/links/:id', auth.requireAuth, idParam, (req, res) => {
    const link = links.update(req.linkId, req.body || {});
    if (!link) return res.status(404).json({ error: 'No encontrado' });
    res.json({ link });
  });

  api.delete('/links/:id', auth.requireAuth, idParam, (req, res) => {
    if (!links.remove(req.linkId)) return res.status(404).json({ error: 'No encontrado' });
    res.json({ ok: true });
  });

  api.get('/links/:id/stats', auth.requireAuth, idParam, (req, res) => {
    const s = links.stats(req.linkId, req.query.days);
    if (!s) return res.status(404).json({ error: 'No encontrado' });
    res.json(s);
  });

  // QR del link corto. Lleva utm_source=qr para distinguir en las estadísticas los escaneos de los clics.
  api.get('/links/:id/qr', auth.requireAuth, idParam, async (req, res, next) => {
    try {
      const link = links.get(req.linkId);
      if (!link) return res.status(404).json({ error: 'No encontrado' });
      const url = `${link.shortUrl}?utm_source=qr`;
      const opts = { errorCorrectionLevel: 'M', margin: 2, color: { dark: '#000000', light: '#ffffff' } };
      const filename = `qr-${link.slug}`;
      if (req.query.format === 'svg') {
        const svg = await QRCode.toString(url, { ...opts, type: 'svg' });
        res.type('image/svg+xml');
        if (req.query.download) res.attachment(`${filename}.svg`);
        return res.send(svg);
      }
      const png = await QRCode.toBuffer(url, { ...opts, width: 1024 });
      res.type('image/png');
      if (req.query.download) res.attachment(`${filename}.png`);
      res.send(png);
    } catch (e) { next(e); }
  });

  api.use((req, res) => res.status(404).json({ error: 'No encontrado' }));
  app.use('/api', api);

  // ---------- Redirección pública ----------
  app.get('/', (req, res) => res.redirect(302, cfg.homeUrl));

  app.get('/:slug', (req, res) => {
    const link = links.findForRedirect(req.params.slug);
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex');
    if (!link || link.deleted_at) {
      return res.status(404).type('html').send(views.notFoundPage(cfg.brand, cfg.homeUrl));
    }
    if (!link.active) {
      return res.status(410).type('html').send(views.inactivePage(cfg.brand, cfg.homeUrl));
    }
    let target = links.resolveTarget(link);
    const ua = req.get('user-agent') || '';
    const bot = isPreviewBot(ua);
    if (link.type === 'url') {
      try {
        target = forwardQuery(target, req.query);
      } catch {
        /* si el destino guardado no se puede leer, se usa tal cual */
      }
      // Los robots siguen la redirección: así la vista previa muestra la imagen y el título del destino.
      if (bot) return res.redirect(302, target);
    } else if (bot) {
      return res.type('html').send(views.previewPage(cfg.brand, {
        url: `${cfg.publicUrl}/${link.slug}`,
        title: cfg.brand.previewTitle,
        description: cfg.brand.previewDescription,
        target,
      }));
    }
    try {
      links.recordClick(link, { ua, referer: req.get('referer'), query: req.query, ip: req.ip });
    } catch (e) {
      // Si falla el registro, igual se redirige: el cliente nunca debe quedarse sin llegar al WhatsApp.
      console.error('No se pudo registrar el clic:', e.message);
    }
    res.redirect(302, target);
  });

  app.use((req, res) => {
    res.status(404).type('html').send(views.notFoundPage(cfg.brand, cfg.homeUrl));
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof ValidationError) return res.status(400).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Solicitud demasiado grande' });
    console.error(err);
    res.status(500).json({ error: 'Error interno' });
  });

  return app;
}

module.exports = { createApp };
