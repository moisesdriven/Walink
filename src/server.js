'use strict';
const { loadConfig } = require('./config');
const { openDb } = require('./db');
const { createApp } = require('./app');

const cfg = loadConfig();
if (cfg.errors.length) {
  console.error('Configuración incompleta:\n- ' + cfg.errors.join('\n- '));
  process.exit(1);
}

const db = openDb(cfg.dbPath);
const app = createApp(cfg, db);
const server = app.listen(cfg.port, () => {
  console.log(`Walink escuchando en el puerto ${cfg.port} · ${cfg.publicUrl}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
