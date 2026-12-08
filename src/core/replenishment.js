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

/* ---------- v1.1 · Presupuesto ---------- */

export const ASIGNACION = Object.freeze({ COMPLETO: 'Completo', PARCIAL: 'Parcial', POSTERGADO: 'Postergado' });
export const MAX_BUDGET = 1e12;

/**
 * Interpreta un monto escrito por una persona: "800000", "800.000", "$ 800.000" o "1.250.000,50".
 * @returns {{ ok: true, value: number } | { ok: false }}
 */
export function parseMoney(raw) {
  const text = String(raw ?? '').replace(/\$/g, '').replace(/\s+/g, '');
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(text)) return { ok: true, value: Number(text.replace(/\./g, '').replace(',', '.')) };
  if (/^\d+(?:[.,]\d{1,2})?$/.test(text)) return { ok: true, value: Number(text.replace(',', '.')) };
  return { ok: false };
}

/**
 * Valida el presupuesto opcional. Vacío = sin límite.
 * @returns {{ value: number|null, error: string|null }}
 */
export function validateBudget(raw) {
  if (String(raw ?? '').trim() === '') return { value: null, error: null };
  const parsed = parseMoney(raw);
  if (!parsed.ok || parsed.value <= 0 || parsed.value > MAX_BUDGET) {
    return { value: null, error: 'Presupuesto: ingresa un monto mayor que 0, por ejemplo 800.000, o déjalo vacío para no limitar el pedido.' };
  }
  return { value: parsed.value, error: null };
}

/**
 * Ajusta el pedido a un presupuesto respetando la prioridad del plan:
 * 1. Recorre los productos a pedir en orden (Crítico → Reponer, menor cobertura primero).
 * 2. Si el costo completo cabe en el saldo, se aprueba completo.
 * 3. Si no cabe, se aprueban los lotes completos que quepan (Parcial); si no cabe ninguno, Postergado.
 * 4. Continúa con el siguiente producto aunque uno no haya cabido.
 *
 * Sin presupuesto, todo lo sugerido queda aprobado y `plan.budget` es null.
 */
export function allocateBudget(plan, presupuesto = null) {
  if (presupuesto === null || presupuesto === undefined) {
    return {
      ...plan,
      budget: null,
      rows: plan.rows.map((row) => ({ ...row, cantidadAprobada: row.cantidadSugerida, costoAprobado: row.costoPedido, asignacion: null })),
    };
  }

  let saldo = presupuesto;
  const counts = { completos: 0, parciales: 0, postergados: 0 };

  const rows = plan.rows.map((row) => {
    if (row.cantidadSugerida === 0) return { ...row, cantidadAprobada: 0, costoAprobado: 0, asignacion: null };

    let cantidadAprobada;
    let asignacion;
    if (row.costoPedido <= saldo + EPSILON) {
      cantidadAprobada = row.cantidadSugerida;
      asignacion = ASIGNACION.COMPLETO;
      counts.completos += 1;
    } else {
      const costoLote = row.loteMinimo * row.costoUnitario;
      const lotes = Math.floor(saldo / costoLote + EPSILON);
      cantidadAprobada = lotes * row.loteMinimo;
      asignacion = lotes > 0 ? ASIGNACION.PARCIAL : ASIGNACION.POSTERGADO;
      counts[lotes > 0 ? 'parciales' : 'postergados'] += 1;
    }

    const costoAprobado = round(cantidadAprobada * row.costoUnitario, 2);
    saldo = round(saldo - costoAprobado, 2);
    return { ...row, cantidadAprobada, costoAprobado, asignacion };
  });

  const aprobado = round(presupuesto - saldo, 2);
  const criticosNoCubiertos = rows
    .filter((row) => row.estado === ESTADOS.CRITICO && row.asignacion && row.asignacion !== ASIGNACION.COMPLETO)
    .map((row) => ({ sku: row.sku, producto: row.producto, asignacion: row.asignacion, cantidadAprobada: row.cantidadAprobada, cantidadSugerida: row.cantidadSugerida }));

  return {
    ...plan,
    rows,
    budget: {
      presupuesto,
      aprobado,
      saldo,
      postergado: round(plan.totals.costoTotal - aprobado, 2),
      unidadesAprobadas: rows.reduce((sum, row) => sum + row.cantidadAprobada, 0),
      ...counts,
      criticosNoCubiertos,
    },
  };
}

/** Filas que forman la orden de compra: productos con cantidad aprobada (o sugerida) > 0. */
export function purchaseOrderRows(plan) {
  return plan.rows.filter((row) => (row.cantidadAprobada ?? row.cantidadSugerida) > 0);
}

/* ---------- v1.2 · Orden imprimible ---------- */

/**
 * Arma la estructura de datos de la orden de compra lista para imprimir o guardar en PDF.
 * Usa la cantidad aprobada cuando existe presupuesto y omite productos sin pedido o postergados.
 */
export function buildPrintableOrder(plan, now = new Date()) {
  if (!plan) return null;
  const rows = purchaseOrderRows(plan);
  const items = rows.map((row) => ({
    sku: row.sku,
    producto: row.producto,
    categoria: row.categoria,
    estado: row.estado,
    asignacion: row.asignacion ?? null,
    cantidadSugerida: row.cantidadSugerida,
    cantidad: row.cantidadAprobada ?? row.cantidadSugerida,
    costoUnitario: row.costoUnitario,
    costoTotal: row.costoAprobado ?? row.costoPedido,
  }));

  const date = now instanceof Date && !Number.isNaN(now.getTime())
    ? now
    : new Date(plan.generatedAt ?? Date.now());

  return {
    title: 'Orden de compra · StockSmart',
    date,
    params: {
      diasSeguridad: plan.params.diasSeguridad,
      diasCobertura: plan.params.diasCobertura,
    },
    budget: plan.budget
      ? {
        presupuesto: plan.budget.presupuesto,
        aprobado: plan.budget.aprobado,
        saldo: plan.budget.saldo,
        postergado: plan.budget.postergado,
        completos: plan.budget.completos,
        parciales: plan.budget.parciales,
        postergados: plan.budget.postergados,
        criticosNoCubiertos: plan.budget.criticosNoCubiertos,
      }
      : null,
    items,
    totals: {
      productos: items.length,
      unidades: items.reduce((sum, item) => sum + item.cantidad, 0),
      costoTotal: round(items.reduce((sum, item) => sum + item.costoTotal, 0), 2),
    },
  };
}
