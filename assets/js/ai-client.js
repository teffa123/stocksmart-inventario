/**
 * Cliente de la ruta /api/resumen. Nunca lanza excepciones: devuelve
 * { ok: true, data } o { ok: false, reason } para que la interfaz
 * pueda caer al resumen automático sin romperse.
 */
const TIMEOUT_MS = 30_000;

function reasonFor(status, body) {
  if (status === 404) return 'el servicio de IA no está disponible en este alojamiento.';
  if (body?.code === 'NO_API_KEY') return 'el servidor no tiene configurada la clave de la IA.';
  return body?.error ?? `el servidor respondió con el error ${status}.`;
}

export async function requestAiSummary(payload) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch('api/resumen', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null);
    if (response.ok && body?.resumen) return { ok: true, data: body };
    return { ok: false, reason: reasonFor(response.status, body) };
  } catch (error) {
    return {
      ok: false,
      reason: error?.name === 'AbortError' ? 'la IA tardó demasiado en responder.' : 'no hay conexión con el servicio de IA.',
    };
  } finally {
    clearTimeout(timer);
  }
}
