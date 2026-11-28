/**
 * Prepara los datos que se envían a la IA y genera un resumen automático
 * (sin IA) para cuando el servicio no está disponible.
 */
import { ESTADOS } from './replenishment.js';
import { formatDays, formatMoney, formatInteger, isoDate } from './format.js';

export const MAX_AI_PRODUCTS = 25;

const toNumber = (value, decimals = 2) => (Number.isFinite(value) ? Number(value.toFixed(decimals)) : null);

/**
 * Datos compactos para la IA: solo resultados calculados, nunca el archivo completo.
 * Se priorizan los productos a pedir y se limitan a MAX_AI_PRODUCTS.
 */
export function buildAiPayload(plan) {
  const aPedir = plan.rows.filter((row) => row.estado !== ESTADOS.OK);
  return {
    fecha: isoDate(new Date(plan.generatedAt)),
    parametros: { ...plan.params },
    totales: { ...plan.totals },
    productos: aPedir.slice(0, MAX_AI_PRODUCTS).map((row) => ({
      sku: row.sku,
      producto: row.producto,
      categoria: row.categoria,
      estado: row.estado,
      stockActual: row.stockActual,
      ventaDiaria: row.ventaDiaria,
      coberturaDias: toNumber(row.coberturaDias, 1),
      leadTimeDias: row.leadTimeDias,
      cantidadSugerida: row.cantidadSugerida,
      costoPedido: toNumber(row.costoPedido, 0),
    })),
    productosOmitidos: Math.max(0, aPedir.length - MAX_AI_PRODUCTS),
  };
}

/**
 * Resumen determinista con la misma estructura que devuelve la IA.
 * @returns {{ resumen: string, acciones: string[], riesgo: string }}
 */
export function localSummary(plan) {
  const { totals, rows, params } = plan;
  const criticos = rows.filter((row) => row.estado === ESTADOS.CRITICO);
  const reponer = rows.filter((row) => row.estado === ESTADOS.REPONER);

  if (totals.productosAPedir === 0) {
    return {
      resumen: `Los ${totals.productos} productos analizados tienen stock suficiente para cubrir su tiempo de entrega más ${params.diasSeguridad} días de seguridad. No hace falta hacer pedidos esta semana.`,
      acciones: ['Mantener el control semanal del inventario.', 'Actualizar la venta diaria promedio si cambia la demanda.'],
      riesgo: 'Una subida inesperada de la demanda podría adelantar los quiebres; conviene revisar los productos con menor cobertura.',
    };
  }

  const resumen = [
    `De ${totals.productos} productos, ${totals.criticos} están en estado crítico y ${totals.reponer} requieren reposición.`,
    `El pedido sugerido incluye ${totals.productosAPedir} productos y ${formatInteger(totals.unidades)} unidades por un total de ${formatMoney(totals.costoTotal)}.`,
    criticos.length > 0
      ? `Los productos críticos se agotarán antes de que llegue un pedido hecho hoy, por lo que deben pedirse primero.`
      : `Ningún producto se agotará antes de que llegue un pedido hecho hoy.`,
  ].join(' ');

  const urgentes = [...criticos, ...reponer].slice(0, 3);
  const acciones = urgentes.map(
    (row) =>
      `Pedir ${formatInteger(row.cantidadSugerida)} u de ${row.producto} (${row.sku}): cubre ${formatDays(row.coberturaDias)} y el proveedor tarda ${formatDays(row.leadTimeDias)}.`,
  );

  const peor = criticos[0];
  const riesgo = peor
    ? `${peor.producto} (${peor.sku}) tiene la menor cobertura: ${formatDays(peor.coberturaDias)} frente a ${formatDays(peor.leadTimeDias)} de entrega. Si no se pide hoy, habrá quiebre de stock.`
    : `Los productos a reponer están cerca de su punto de reorden; un retraso del proveedor los volvería críticos.`;

  return { resumen, acciones, riesgo };
}
