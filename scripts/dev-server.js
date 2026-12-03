/**
 * Servidor local sin dependencias: sirve la app y la ruta /api/resumen igual que Vercel.
 * Uso: npm start  (puerto 3000 o el definido en PORT)
 *
 * - Lee .env si existe (sin sobrescribir variables ya definidas).
 * - Aplica las mismas cabeceras de seguridad declaradas en vercel.json.
 * - Bloquea archivos ocultos (.env, .git) y rutas fuera del proyecto.
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleResumenRequest, MAX_BODY_BYTES } from '../src/server/ai-service.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORT = Number(process.env.PORT) || 3000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
};

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (!match || line.trim().startsWith('#')) continue;
    const [, key, rawValue] = match;
    if (process.env[key] === undefined) process.env[key] = rawValue.replace(/^(['"])(.*)\1$/, '$2');
  }
}

function securityHeaders() {
  const config = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
  return Object.fromEntries((config.headers?.[0]?.headers ?? []).map(({ key, value }) => [key, value]));
}

/** Lee el cuerpo con un tope de tamaño; si lo supera, descarta el resto y responde 413. */
function readBody(req) {
  return new Promise((resolveBody, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    });
    req.on('end', () => {
      if (size > MAX_BODY_BYTES) reject(Object.assign(new Error('too large'), { status: 413 }));
      else resolveBody(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

function send(res, status, headers, body) {
  res.writeHead(status, headers);
  res.end(body);
}

async function serveStatic(pathname, res, headers) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return send(res, 400, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' }, 'Solicitud inválida');
  }
  const relative = decoded === '/' ? 'index.html' : normalize(decoded).replace(/^([/\\])+/, '');
  const hidden = relative.split(/[/\\]/).some((part) => part.startsWith('.'));
  const target = resolve(ROOT, relative);

  if (hidden || !(target === ROOT || target.startsWith(ROOT + sep))) {
    return send(res, 404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' }, 'No encontrado');
  }

  try {
    let file = target;
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const content = await readFile(file);
    return send(res, 200, { ...headers, 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }, content);
  } catch {
    return send(res, 404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' }, 'No encontrado');
  }
}

loadEnvFile(join(ROOT, '.env'));
const HEADERS = securityHeaders();

async function handle(req, res) {
  const { pathname } = new URL(req.url, 'http://localhost');

  if (pathname === '/api/resumen') {
    let body;
    try {
      body = req.method === 'POST' ? await readBody(req) : undefined;
    } catch (error) {
      return send(res, error.status ?? 400, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
        JSON.stringify({ error: 'La solicitud es demasiado grande.', code: 'PAYLOAD_TOO_LARGE' }));
    }
    const result = await handleResumenRequest({ method: req.method, body, env: process.env, clientId: req.socket.remoteAddress });
    return send(res, result.status, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      JSON.stringify(result.body));
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return send(res, 405, { ...HEADERS, Allow: 'GET, HEAD' }, '');
  }
  return serveStatic(pathname, res, HEADERS);
}

const server = createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error('[servidor]', error?.message);
    if (!res.headersSent) send(res, 400, { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' }, 'Solicitud inválida');
    else res.end();
  });
});

server.listen(PORT, () => {
  const ai = process.env.GEMINI_API_KEY ? `IA activa (${process.env.GEMINI_MODEL || 'modelo por defecto'})` : 'IA sin configurar: se usará el resumen automático';
  console.log(`StockSmart en http://localhost:${PORT}  ·  ${ai}`);
});
