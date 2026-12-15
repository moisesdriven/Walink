'use strict';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function layout(brand, { title, body, head = '' }) {
  const logo = brand.logoUrl
    ? `<img src="${esc(brand.logoUrl)}" alt="${esc(brand.name)}" class="logo">`
    : `<div class="wordmark">${esc(brand.name)}</div>`;
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)}</title>
${head}
<style>
  :root { --brand: ${esc(brand.color)}; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
         font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
         background: #0b0f17; color: #e5e7eb; padding: 24px; }
  .card { max-width: 420px; width: 100%; text-align: center; background: #111827;
          border: 1px solid #1f2937; border-radius: 16px; padding: 32px 24px; }
  .logo { max-height: 48px; margin-bottom: 16px; }
  .wordmark { font-weight: 800; font-size: 28px; letter-spacing: -0.02em; color: var(--brand); margin-bottom: 16px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  p { color: #9ca3af; margin: 0 0 20px; line-height: 1.5; }
  a.btn { display: inline-block; background: var(--brand); color: #fff; text-decoration: none;
          padding: 12px 20px; border-radius: 10px; font-weight: 600; }
</style>
</head>
<body><main class="card">${logo}${body}</main></body>
</html>`;
}

function notFoundPage(brand, homeUrl) {
  return layout(brand, {
    title: `Link no encontrado · ${brand.name}`,
    body: `<h1>Este link no existe</h1><p>Revisa que esté bien escrito.</p>
           <a class="btn" href="${esc(homeUrl)}">Ir a ${esc(brand.name)}</a>`,
  });
}

function inactivePage(brand, homeUrl) {
  return layout(brand, {
    title: `Link no disponible · ${brand.name}`,
    body: `<h1>Este link ya no está disponible</h1><p>La campaña terminó o el link fue pausado.</p>
           <a class="btn" href="${esc(homeUrl)}">Ir a ${esc(brand.name)}</a>`,
  });
}

// Página que ven los robots de vista previa (WhatsApp, Facebook, etc.).
function previewPage(brand, { url, title, description, target }) {
  const img = brand.previewImage || brand.logoUrl;
  const head = [
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(brand.name)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    img ? `<meta property="og:image" content="${esc(img)}">` : '',
    `<meta name="twitter:card" content="${img ? 'summary_large_image' : 'summary'}">`,
  ].join('\n');
  return layout(brand, {
    title,
    head,
    body: `<h1>${esc(title)}</h1><p>${esc(description)}</p>
           <a class="btn" href="${esc(target)}">Abrir WhatsApp</a>`,
  });
}

module.exports = { notFoundPage, inactivePage, previewPage, esc };
