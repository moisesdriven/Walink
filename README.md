# Walink · Acortador de links de WhatsApp de Driven (v1)

Acortador propio, sin anuncios ni páginas intermedias. Cada link corto (por ejemplo `driv.fyi/navidad`)
abre directo el chat de WhatsApp del número elegido con el mensaje ya escrito.

- **Panel** en `/admin`: crear, editar, pausar y eliminar links, con vista previa del mensaje.
- **Redirección directa** (302) a `https://wa.me/<número>?text=<mensaje>`.
- **QR** de cada link en PNG o SVG. Sus escaneos se registran aparte, con la fuente `qr`.
- **Estadísticas** por link: clics por día, personas únicas, fuente (UTM o sitio de origen), campaña, dispositivo y sistema.
- **Vista previa con la marca** cuando el link se comparte en WhatsApp o Facebook. Los robots de vista previa no cuentan como clic.
- **Privacidad:** no se guarda el IP. Para contar personas únicas se usa un identificador anónimo que cambia cada día.

> v2 (módulo de páginas web): la tabla `links` ya trae `type` y `target_url`, y `resolveTarget()` en
> `src/links.js` es el único lugar que decide a dónde redirige cada tipo de link.

## Cómo se usa

1. Entra a `https://<dominio>/admin` con el usuario y la contraseña configurados.
2. **+ Nuevo link** → número (para un celular de Perú bastan los 9 dígitos), mensaje y, si quieres, un alias.
3. El link queda copiado. Para saber de qué anuncio viene cada clic, agrégale UTM:
   `https://driv.fyi/navidad?utm_source=facebook&utm_campaign=navidad`

Reglas que conviene saber:
- Los alias no distinguen mayúsculas: `driv.fyi/Navidad` y `driv.fyi/navidad` son el mismo link.
- **Pausar** muestra la página "Este link ya no está disponible". Se puede volver a activar cuando quieras.
- **Eliminar** apaga el link para siempre y su alias **no se puede volver a usar**. Así un QR ya impreso nunca termina en otro número.
- Si cambias el número o el mensaje de un link, los QR ya impresos siguen sirviendo y llevan al dato nuevo.

## Desarrollo local

```bash
npm install
cp .env.example .env   # completa SESSION_SECRET y ADMIN_PASSWORD_HASH
npm run dev            # http://localhost:3000/admin
npm test
```

Requiere Node 20 o superior. La base de datos es SQLite (`data/walink.db`) y no necesita otro servidor.

## Despliegue en el VPS (Contabo)

En los VPS de Driven ya hay un proxy ocupando los puertos 80 y 443: Traefik en S2 (Swarm) y S4, y Caddy en S5.
Por eso `docker-compose.yml` **se engancha al Traefik que ya existe** y no levanta un proxy nuevo.

### 1. DNS
Crea un registro `A` del dominio corto (por ejemplo `driv.fyi`) que apunte al IP del VPS elegido.

### 2. Código y configuración
```bash
git clone <repo> /opt/walink && cd /opt/walink
cp .env.example .env
```
En `.env` completa:
- `PUBLIC_URL`, `WALINK_DOMAIN` y `HOME_URL`.
- `SESSION_SECRET`: genéralo con `openssl rand -hex 32`.
- `ADMIN_USER` y `ADMIN_PASSWORD_HASH`: el hash se genera en el paso 3.
- `TRAEFIK_NETWORK`, `TRAEFIK_ENTRYPOINT` y `TRAEFIK_CERTRESOLVER`: deben ser los mismos nombres que usa el Traefik del servidor.
  Para verlos:
  ```bash
  docker network ls | grep -i traefik
  docker inspect traefik --format '{{json .Config.Cmd}}'   # busca entrypoints y certificatesresolvers
  ```

### 3. Construir y generar la contraseña
```bash
docker compose build
docker run --rm walink:latest node scripts/hash-password.js "TuClaveSegura"
```
Pega el resultado en `ADMIN_PASSWORD_HASH`. El formato es `scrypt:...` y no lleva `$`, así que Docker no lo altera.

### 4. Levantar

**Traefik con Docker Compose (como S4):**
```bash
docker compose up -d
docker compose logs -f walink
```

**Traefik en Docker Swarm (como S2):** Swarm no lee `.env` por sí solo:
```bash
set -a && . ./.env && set +a
docker stack deploy -c docker-compose.yml walink
```

**Servidor sin proxy (puertos 80 y 443 libres):** usa la variante con Caddy, que saca el certificado HTTPS automáticamente:
```bash
docker compose -f deploy/docker-compose.caddy.yml --env-file .env up -d --build
```

### 5. Verificar
- `https://<dominio>/health` debe responder `{"ok":true}`.
- Entra a `/admin`, crea un link y ábrelo desde el celular.

### Actualizar
```bash
git pull && docker compose up -d --build
```
Los cambios a la base de datos se aplican solos al arrancar.

### Respaldos
La base de datos vive en el volumen `walink-data`. Para sacar un respaldo en caliente, comprimido y con limpieza a los 30 días:
```bash
./deploy/backup.sh /opt/backups/walink
```
Para que corra todos los días, agrégalo al cron (el ejemplo está dentro del script).

## Variables de entorno

| Variable | Para qué sirve |
|---|---|
| `PUBLIC_URL` | URL pública del acortador, por ejemplo `https://driv.fyi` |
| `HOME_URL` | A dónde va quien entra a la raíz del dominio |
| `ADMIN_USER` / `ADMIN_PASSWORD_HASH` | Acceso al panel (`ADMIN_PASSWORD` en texto plano solo para pruebas) |
| `SESSION_SECRET` | Clave para firmar sesiones (mínimo 32 caracteres) |
| `DEFAULT_COUNTRY_CODE` | Código de país por defecto (`51`) |
| `TZ_OFFSET_HOURS` | Zona horaria de las estadísticas (`-5` para Perú) |
| `BRAND_*`, `PREVIEW_*` | Nombre, color, logo y vista previa al compartir |
| `TRUST_PROXY` | Cuántos proxies hay delante (`1` con Traefik o Caddy) |

## Estructura

```
src/
  server.js      arranque
  app.js         rutas: redirección pública, API y panel
  links.js       lógica de links, clics y estadísticas
  whatsapp.js    normalización de números y armado del link wa.me
  slug.js        alias aleatorios y validación
  auth.js        sesión firmada, hash de contraseña, límite de intentos
  ua.js          detección de robots de vista previa y dispositivos
  views.js       páginas públicas con la marca (404, link pausado, vista previa)
  db.js          SQLite y migraciones
public/admin/    panel (HTML, CSS y JS, sin compilación)
test/            pruebas (node --test)
deploy/          variante con Caddy y script de respaldo
```
