/**
 * Función serverless de Vercel: POST /api/resumen
 * Recibe los resultados calculados y devuelve un resumen generado con Gemini.
 * Configura GEMINI_API_KEY (y opcionalmente GEMINI_MODEL) en Vercel → Settings → Environment Variables.
 */
import { handleResumenRequest } from '../src/server/ai-service.js';

export default async function handler(req, res) {
  const forwarded = req.headers['x-forwarded-for'];
  const clientId = (Array.isArray(forwarded) ? forwarded[0] : forwarded ?? '').split(',')[0].trim() || 'anon';

  const { status, body } = await handleResumenRequest({
    method: req.method,
    body: req.body,
    env: process.env,
    clientId,
  });

  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (status === 405) res.setHeader('Allow', 'POST');
  res.end(JSON.stringify(body));
}
