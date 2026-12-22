// Small HTTP helpers shared by server routes.
import {timingSafeEqual} from 'node:crypto';

export function sendJson(res, status, data) {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(data));
}

export function sendText(res, status, text, contentType) {
  res.writeHead(status, {'Content-Type': contentType, 'Cache-Control': 'no-cache'});
  res.end(text);
}

export function redirect(res, location) {
  res.writeHead(302, {Location: location, 'Cache-Control': 'no-store'});
  res.end();
}

export async function readBody(req, limit = 24 * 1024 * 1024) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > limit) throw new Error('请求超过 24MB');
  }
  return JSON.parse(raw);
}

export function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const CONTENT_TYPES = {'.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.ttf':'font/ttf', '.html': 'text/html; charset=utf-8'};
export function contentTypeFor(file) {
  const dot = file.lastIndexOf('.');
  return CONTENT_TYPES[file.slice(dot)] ?? 'text/html; charset=utf-8';
}
