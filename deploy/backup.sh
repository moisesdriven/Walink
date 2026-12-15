#!/usr/bin/env bash
# Respaldo en caliente de la base SQLite (seguro aunque el servicio esté recibiendo clics).
# Uso (en el VPS, desde la carpeta del proyecto): ./deploy/backup.sh /ruta/de/respaldos
# Sugerido en cron, todos los días a las 3:15 a. m.:
#   15 3 * * * cd /opt/walink && ./deploy/backup.sh /opt/backups/walink >> /var/log/walink-backup.log 2>&1
set -euo pipefail
DEST="${1:-./backups}"
mkdir -p "$DEST"
CONTAINER="$(docker ps --filter 'name=walink' --format '{{.Names}}' | head -n1)"
[ -n "$CONTAINER" ] || { echo "No encontré el contenedor de walink" >&2; exit 1; }
FILE="walink-$(date +%Y%m%d-%H%M%S).db"
docker exec "$CONTAINER" node -e "
  const D=require('better-sqlite3'); const db=new D('/data/walink.db', {readonly:true});
  db.backup('/data/$FILE').then(()=>{db.close();console.log('ok')});"
docker cp "$CONTAINER:/data/$FILE" "$DEST/$FILE"
docker exec "$CONTAINER" rm -f "/data/$FILE"
gzip -f "$DEST/$FILE"
find "$DEST" -name 'walink-*.db.gz' -mtime +30 -delete
echo "Respaldo listo: $DEST/$FILE.gz"
