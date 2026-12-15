'use strict';

// Robots que abren el link solo para armar la vista previa (WhatsApp, Facebook, etc.).
// No cuentan como clic y reciben una página con la marca en vez de la redirección.
const BOT_RE = /(facebookexternalhit|facebot|whatsapp|telegrambot|twitterbot|slackbot|linkedinbot|discordbot|skypeuripreview|pinterest|googlebot|bingbot|applebot|embedly|vkshare|redditbot|bot\b|crawler|spider|preview)/i;

function isPreviewBot(ua) {
  return BOT_RE.test(ua || '');
}

function parseDevice(ua = '') {
  let os = 'Otro';
  if (/android/i.test(ua)) os = 'Android';
  else if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/linux/i.test(ua)) os = 'Linux';

  let device = 'Escritorio';
  if (/ipad|tablet/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) device = 'Tablet';
  else if (/mobi|iphone|ipod|android/i.test(ua)) device = 'Celular';
  return { device, os };
}

module.exports = { isPreviewBot, parseDevice };
