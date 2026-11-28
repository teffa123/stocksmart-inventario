/**
 * Motor de reposición: punto de reorden, estado de riesgo y cantidad a pedir.
 *
 * Fórmulas (por producto):
 *   stock_seguridad = venta_diaria × días_seguridad
 *   punto_reorden   = venta_diaria × lead_time + stock_seguridad
 *   cobertura_días  = stock_actual / venta_diaria
 *   Crítico  si cobertura_días < lead_time  (se agota antes de que llegue un pedido hecho hoy)
 *   Reponer  si stock_actual ≤ punto_reorden
 *   OK       en otro caso (o si no hay ventas)
 *   necesidad = venta_diaria × (lead_time + días_cobertura) + stock_seguridad − stock_actual
 *   cantidad  = necesidad redondeada hacia arriba al múltiplo del lote mínimo
 */

export const ESTADOS = Object.freeze({ CRITICO: 'Crítico', REPONER: 'Reponer', OK: 'OK' });

const ESTADO_RANK = { [ESTADOS.CRITICO]: 0, [ESTADOS.REPONER]: 1, [ESTADOS.OK]: 2 };

export const DEFAULT_PARAMS = Object.freeze({ diasSeguridad: 3, diasCobertura: 14 });

export const PARAM_LIMITS = Object.freeze({
  diasSeguridad: { min: 0, max: 60 },
  diasCobertura: { min: 1, max: 180 },
});

const EPSILON = 1e-9;
const MS_PER_DAY = 86_400_000;

/** Redondeo seguro para evitar errores de coma flotante (p. ej. 47.99999999). */
const round = (value, decimals = 6) => Math.round(value * 10 ** decimals) / 10 ** decimals;

/**
 * Valida los parámetros de la simulación.
 * @returns {{ params: object|null, errors: string[], invalid: string[] }}
 */
export function validateParams(input = {}) {
  const errors = [];
  const invalid = [];
  const params = {};
  const labels = { diasSeguridad: 'Días de seguridad', diasCobertura: 'Días de cobertura' };

  for (const [key, { min, max }] of Object.entries(PARAM_LIMITS)) {
    const raw = input[key] ?? DEFAULT_PARAMS[key];
    const value = typeof raw === 'number' ? raw : Number(String(raw).trim().replace(',', '.'));
    let error = null;
    if (String(raw).trim() === '' || !Number.isFinite(value)) error = 'ingresa un número';
    else if (!Number.isInteger(value)) error = 'debe ser un número entero';
    else if (value < min || value > max) error = `debe estar entre ${min} y ${max}`;

    if (error) {
      errors.push(`${labels[key]}: ${error}.`);
      invalid.push(key);
    } else {
      params[key] = value;
    }
  }

  return { params: errors.length ? null : params, errors, invalid };
}

/** Suma días a una fecha conservando solo el día calendario local. */
export function addDays(date, days) {
  const base = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return new Date(base.getTime() + days * MS_PER_DAY + 12 * 3_600_000); // mediodía: evita saltos por horario de verano
}

/**
 * Calcula la reposición de un producto.
 * @param {object} item   Producto validado (ver inventory.js).
 * @param {{ diasSeguridad: number, diasCobertura: number }} params
 * @param {Date} today
 */
export function computeItem(item, params, today = new Date()) {
  const { stockActual, ventaDiaria, leadTimeDias, costoUnitario, loteMinimo } = item;
  const sinVentas = ventaDiaria === 0;

  const stockSeguridad = round(ventaDiaria * params.diasSeguridad);
  const puntoReorden = round(ventaDiaria * leadTimeDias + stockSeguridad);
  const coberturaDias = sinVentas ? null : round(stockActual / ventaDiaria);

  let estado = ESTADOS.OK;
  if (!sinVentas && coberturaDias < leadTimeDias) estado = ESTADOS.CRITICO;
  else if (!sinVentas && stockActual <= puntoReorden) estado = ESTADOS.REPONER;

  let necesidad = 0;
  let cantidadSugerida = 0;
  if (estado !== ESTADOS.OK) {
    necesidad = round(ventaDiaria * (leadTimeDias + params.diasCobertura) + stockSeguridad - stockActual);
    cantidadSugerida = necesidad > 0 ? Math.ceil(necesidad / loteMinimo - EPSILON) * loteMinimo : 0;
  }

  return {
    ...item,
    sinVentas,
    stockSeguridad,
    puntoReorden,
    coberturaDias,
    fechaQuiebre: sinVentas ? null : addDays(today, Math.floor(coberturaDias + EPSILON)),
    estado,
    necesidad,
    cantidadSugerida,
    costoPedido: round(cantidadSugerida * costoUnitario, 2),
  };
}

/** Orden: Crítico → Reponer → OK; luego menor cobertura; empate por SKU. */
export function compareRows(a, b) {
  return (
    ESTADO_RANK[a.estado] - ESTADO_RANK[b.estado] ||
    (a.coberturaDias ?? Infinity) - (b.coberturaDias ?? Infinity) ||
    a.sku.localeCompare(b.sku, 'es', { numeric: true })
  );
}

/**
 * Calcula el plan completo de reposición.
 * @returns {{ rows: object[], totals: object, params: object, generatedAt: string }}
 */
export function computePlan(items, params = DEFAULT_PARAMS, today = new Date()) {
  const rows = items.map((item) => computeItem(item, params, today)).sort(compareRows);

  const totals = rows.reduce(
    (acc, row) => {
      if (row.estado === ESTADOS.CRITICO) acc.criticos += 1;
      else if (row.estado === ESTADOS.REPONER) acc.reponer += 1;
      else acc.ok += 1;
      acc.unidades += row.cantidadSugerida;
      acc.costoTotal = round(acc.costoTotal + row.costoPedido, 2);
      if (row.cantidadSugerida > 0) acc.productosAPedir += 1;
      return acc;
    },
    { productos: rows.length, criticos: 0, reponer: 0, ok: 0, productosAPedir: 0, unidades: 0, costoTotal: 0 },
  );

  return { rows, totals, params: { ...params }, generatedAt: today.toISOString() };
}

/** Filas que forman la orden de compra (solo productos con cantidad > 0). */
export function purchaseOrderRows(plan) {
  return plan.rows.filter((row) => row.cantidadSugerida > 0);
}
