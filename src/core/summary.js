/**
 * Prepara los datos que se envían a la IA y genera un resumen automático
 * (sin IA) para cuando el servicio no está disponible.
 */
import { ESTADOS, ASIGNACION } from './replenishment.js';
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
      ...(plan.budget ? { cantidadAprobada: row.cantidadAprobada, asignacion: row.asignacion } : {}),
    })),
    productosOmitidos: Math.max(0, aPedir.length - MAX_AI_PRODUCTS),
    ...(plan.budget
      ? {
          presupuesto: {
            monto: plan.budget.presupuesto,
            aprobado: plan.budget.aprobado,
            saldo: plan.budget.saldo,
            postergado: plan.budget.postergado,
            criticosNoCubiertos: plan.budget.criticosNoCubiertos.map((c) => c.sku),
          },
        }
      : {}),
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

  const budget = plan.budget;
  const situacion = `De ${totals.productos} productos, ${totals.criticos} están en estado crítico y ${totals.reponer} requieren reposición.`;
  const pedido = `El pedido sugerido incluye ${totals.productosAPedir} productos y ${formatInteger(totals.unidades)} unidades por un total de ${formatMoney(totals.costoTotal)}.`;
  const urgencia = criticos.length > 0
    ? 'Los productos críticos se agotarán antes de que llegue un pedido hecho hoy, por lo que deben pedirse primero.'
    : 'Ningún producto se agotará antes de que llegue un pedido hecho hoy.';
  const resumen = [situacion, pedido, urgencia].join(' ');

  const cantidad = (row) => (budget ? row.cantidadAprobada : row.cantidadSugerida);
  const urgentes = [...criticos, ...reponer].filter((row) => cantidad(row) > 0).slice(0, 3);
  const acciones = urgentes.map(
    (row) =>
      `Pedir ${formatInteger(cantidad(row))} u de ${row.producto} (${row.sku}): cubre ${formatDays(row.coberturaDias)} y el proveedor tarda ${formatDays(row.leadTimeDias)}.`,
  );

  if (!budget) {
    const peor = criticos[0];
    const riesgo = peor
      ? `${peor.producto} (${peor.sku}) tiene la menor cobertura: ${formatDays(peor.coberturaDias)} frente a ${formatDays(peor.leadTimeDias)} de entrega. Si no se pide hoy, habrá quiebre de stock.`
      : `Los productos a reponer están cerca de su punto de reorden; un retraso del proveedor los volvería críticos.`;
    return { resumen, acciones, riesgo };
  }

  const recortados = rows.filter((row) => row.asignacion === ASIGNACION.PARCIAL || row.asignacion === ASIGNACION.POSTERGADO);
  const resumenPresupuesto = [
    situacion,
    `El pedido sugerido suma ${formatMoney(totals.costoTotal)}. Con un presupuesto de ${formatMoney(budget.presupuesto)} se aprueban ${formatMoney(budget.aprobado)} y quedan ${formatMoney(budget.postergado)} postergados.`,
    budget.criticosNoCubiertos.length === 0
      ? 'Todos los productos críticos quedan cubiertos por completo.'
      : `Atención: ${budget.criticosNoCubiertos.length} producto(s) crítico(s) no quedan cubiertos por completo.`,
  ].join(' ');

  const primero = budget.criticosNoCubiertos[0] ?? recortados[0];
  const riesgo = primero
    ? `${primero.producto} (${primero.sku}) queda ${primero.asignacion === ASIGNACION.PARCIAL ? 'con pedido parcial' : 'postergado'}: si la demanda se mantiene, se agotará antes del próximo pedido. Conviene reservar saldo o adelantar presupuesto para cubrirlo.`
    : 'El presupuesto cubre todo el pedido sugerido; el principal riesgo es un retraso del proveedor en los productos críticos.';

  return { resumen: resumenPresupuesto, acciones, riesgo };
}
