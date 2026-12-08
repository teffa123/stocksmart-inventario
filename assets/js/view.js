/**
 * Funciones de presentación: reciben datos y dibujan la interfaz.
 * No modifican el estado de la aplicación.
 */
import { h, clear, icon } from './dom.js';
import { buildPrintableOrder, ESTADOS, ASIGNACION } from '../../src/core/replenishment.js';
import { formatMoney, formatNumber, formatInteger, formatDays, formatDate } from '../../src/core/format.js';

const BADGE = { [ESTADOS.CRITICO]: 'badge-crit', [ESTADOS.REPONER]: 'badge-warn', [ESTADOS.OK]: 'badge-ok' };
const ASIGNACION_BADGE = { [ASIGNACION.COMPLETO]: 'badge-ok', [ASIGNACION.PARCIAL]: 'badge-warn', [ASIGNACION.POSTERGADO]: 'badge-neutral' };
const ROW_CLASS = { [ESTADOS.CRITICO]: 'row-crit', [ESTADOS.REPONER]: 'row-warn', [ESTADOS.OK]: '' };
const MAX_LISTED_ERRORS = 10;

const plural = (n, singular, pluralForm = `${singular}s`) => `${formatInteger(n)} ${n === 1 ? singular : pluralForm}`;

/* ---------- Datos cargados ---------- */

export function renderDataStatus(el, { items, sourceName, manualCount }) {
  clear(el);
  if (items.length === 0) {
    el.append('Sin datos cargados.');
    return;
  }
  const fromFile = items.length - manualCount;
  el.append(h('strong', {}, plural(items.length, 'producto')), ' listos para calcular');
  if (fromFile > 0 && sourceName) el.append(' · ', plural(fromFile, 'cargado', 'cargados'), ' desde ', h('code', {}, sourceName));
  if (manualCount > 0) el.append(' · ', plural(manualCount, 'agregado', 'agregados'), ' a mano');
  el.append('.');
}

/* ---------- Avisos ---------- */

function alertBox(kind, iconName, title, ...body) {
  return h('div', { class: `alert alert-${kind}`, role: kind === 'error' ? 'alert' : 'status' },
    icon(iconName),
    h('div', {}, h('p', { class: 'alert-title' }, title), body.length ? h('div', { class: 'alert-body' }, ...body) : null),
  );
}

export function renderAlerts(el, { report, extra = [] }) {
  clear(el);
  for (const message of extra) el.append(alertBox(message.kind, message.icon ?? 'info', message.title, message.body ?? ''));
  if (!report) return;

  if (report.rowErrors.length > 0) {
    const listed = report.rowErrors.slice(0, MAX_LISTED_ERRORS);
    const rest = report.rowErrors.length - listed.length;
    const list = h('ul', { class: 'error-list' },
      listed.map(({ row, message }) => h('li', {}, h('b', {}, `Fila ${row}: `), message)),
      rest > 0 ? h('li', {}, `… y ${plural(rest, 'fila más', 'filas más')}.`) : null,
    );
    const summary = report.items.length > 0
      ? `Se procesarán ${plural(report.items.length, 'fila válida', 'filas válidas')}. Corrige estas filas en tu planilla y vuelve a cargarla:`
      : 'Corrige estas filas en tu planilla y vuelve a cargarla:';
    el.append(alertBox(
      report.items.length > 0 ? 'warning' : 'error',
      'alert',
      `Se excluyeron ${plural(report.rowErrors.length, 'fila', 'filas')} con errores`,
      h('p', {}, summary),
      list,
    ));
  }

  if (report.fileError && report.rowErrors.length === 0) {
    el.append(alertBox('error', 'error', 'No se pudo usar el archivo', report.fileError));
  } else if (report.fileError) {
    el.append(alertBox('error', 'error', 'No hay filas para calcular', report.fileError));
  }
}

/* ---------- Indicadores ---------- */

function kpi(variant, label, value, caption) {
  return h('div', { class: `card kpi ${variant}` },
    h('p', { class: 'kpi-label' }, label),
    h('p', { class: 'kpi-value' }, value),
    h('p', { class: 'kpi-caption' }, caption),
  );
}

export function renderKpis(el, plan) {
  const { totals } = plan;
  clear(el).append(
    kpi('kpi-crit', 'Críticos', formatInteger(totals.criticos), 'se agotan antes de la entrega'),
    kpi('kpi-warn', 'A reponer', formatInteger(totals.reponer), 'en o bajo el punto de reorden'),
    kpi('kpi-ok', 'Stock suficiente', formatInteger(totals.ok), 'no requieren pedido'),
    kpi('kpi-money', plan.budget ? 'Pedido sugerido' : 'Costo del pedido', formatMoney(totals.costoTotal),
      `${plural(totals.productosAPedir, 'producto')} · ${plural(totals.unidades, 'unidad', 'unidades')}`),
  );
}

/* ---------- Presupuesto (v1.1) ---------- */

export function renderBudget(el, plan) {
  const { budget } = plan;
  el.hidden = !budget;
  clear(el);
  if (!budget) return;

  const pct = Math.min(100, (budget.aprobado / budget.presupuesto) * 100);
  const fill = h('div', { class: 'meter-fill' });
  fill.style.setProperty('width', `${pct.toFixed(1)}%`);

  el.append(
    h('div', { class: 'card-header' },
      h('div', {},
        h('h2', { id: 't-budget' }, 'Pedido ajustado al presupuesto'),
        h('p', { class: 'card-subtitle' },
          `${plural(budget.completos, 'completo', 'completos')} · ${plural(budget.parciales, 'parcial', 'parciales')} · ${plural(budget.postergados, 'postergado', 'postergados')}`),
      ),
      h('span', { class: 'badge badge-ai' }, `Presupuesto ${formatMoney(budget.presupuesto)}`),
    ),
    h('div', { class: 'meter', role: 'img', 'aria-label': `Se usa el ${Math.round(pct)} % del presupuesto` }, fill),
    h('div', { class: 'meter-legend' }, h('span', {}, `Usado: ${pct.toFixed(1).replace('.', ',')} %`), h('span', {}, `Presupuesto: ${formatMoney(budget.presupuesto)}`)),
    h('dl', { class: 'budget-grid' },
      h('div', { class: 'budget-stat' }, h('dt', {}, 'Total aprobado'), h('dd', {}, formatMoney(budget.aprobado), h('small', {}, `${formatInteger(budget.unidadesAprobadas)} unidades`))),
      h('div', { class: 'budget-stat' }, h('dt', {}, 'Saldo sin usar'), h('dd', {}, formatMoney(budget.saldo),
        h('small', {}, budget.postergado > 0 ? 'no alcanza para otro lote pendiente' : 'disponible para otros gastos'))),
      h('div', { class: 'budget-stat' }, h('dt', {}, 'Monto postergado'), h('dd', {}, formatMoney(budget.postergado), h('small', {}, 'queda para el próximo pedido'))),
    ),
  );

  if (budget.criticosNoCubiertos.length > 0) {
    el.append(alertBox('error', 'alert',
      `${plural(budget.criticosNoCubiertos.length, 'producto crítico no queda cubierto', 'productos críticos no quedan cubiertos')} con este presupuesto`,
      h('ul', { class: 'error-list' }, budget.criticosNoCubiertos.map((c) =>
        h('li', {}, h('b', {}, `${c.sku} · ${c.producto}: `),
          c.asignacion === ASIGNACION.PARCIAL ? `se aprueban ${formatInteger(c.cantidadAprobada)} de ${formatInteger(c.cantidadSugerida)} u.` : 'postergado.'))),
      h('p', {}, 'Se agotarán antes de que llegue un nuevo pedido. Considera ampliar el presupuesto.'),
    ));
  } else {
    el.append(alertBox('success', 'check', 'Todos los productos críticos quedan cubiertos por completo.'));
  }
}

/* ---------- Filtros ---------- */

export function renderFilters(el, plan, active, onSelect) {
  const options = [
    ['all', 'Todos', plan.totals.productos],
    [ESTADOS.CRITICO, 'Críticos', plan.totals.criticos],
    [ESTADOS.REPONER, 'Reponer', plan.totals.reponer],
    [ESTADOS.OK, 'OK', plan.totals.ok],
  ];
  clear(el).append(...options.map(([value, label, count]) =>
    h('button', { type: 'button', 'aria-pressed': String(active === value), onClick: () => onSelect(value) },
      label, h('span', { class: 'count' }, formatInteger(count))),
  ));
}

/* ---------- Tabla ---------- */

const sub = (text) => h('small', { class: 'cell-sub' }, text);

const BASE_COLUMNS = [
  { label: 'Estado', cell: (r) => h('span', { class: `badge ${BADGE[r.estado]}` }, r.estado) },
  {
    label: 'Producto',
    class: 'cell-product',
    cell: (r) => [h('b', {}, r.producto), sub(`${r.sku} · ${r.categoria}`)],
  },
  {
    label: 'Stock',
    num: true,
    cell: (r) => [`${formatNumber(r.stockActual)} u`, sub(`${formatNumber(r.ventaDiaria)}/día · reorden ${formatNumber(r.puntoReorden)}`)],
  },
  {
    label: 'Cobertura',
    num: true,
    cell: (r) => [
      h('span', { class: r.estado === ESTADOS.CRITICO ? 'cell-crit' : r.sinVentas ? 'cell-muted' : '' }, formatDays(r.coberturaDias)),
      sub(`entrega en ${formatDays(r.leadTimeDias)}`),
    ],
  },
  { label: 'Quiebre', num: true, cell: (r) => (r.fechaQuiebre ? formatDate(r.fechaQuiebre) : '—') },
  {
    label: 'Sugerido',
    num: true,
    cell: (r) => (r.cantidadSugerida > 0 ? h('span', { class: 'cell-strong' }, `${formatInteger(r.cantidadSugerida)} u`) : '—'),
  },
  { label: 'Costo', num: true, cell: (r) => (r.costoPedido > 0 ? formatMoney(r.costoPedido) : '—') },
];

/** Con presupuesto se agregan la cantidad aprobada, la asignación y el costo aprobado. */
const BUDGET_COLUMNS = [
  ...BASE_COLUMNS.slice(0, -1),
  {
    label: 'Aprobado',
    num: true,
    cell: (r) => (r.asignacion
      ? [
        h('span', { class: 'cell-strong' }, `${formatInteger(r.cantidadAprobada)} u`),
        h('span', { class: 'cell-badge' }, h('span', { class: `badge badge-sm ${ASIGNACION_BADGE[r.asignacion]}` }, r.asignacion)),
      ]
      : '—'),
  },
  { label: 'Costo aprobado', num: true, cell: (r) => (r.costoAprobado > 0 ? formatMoney(r.costoAprobado) : '—') },
];

export function renderTable({ head, body, foot, subtitle }, plan, rows) {
  const COLUMNS = plan.budget ? BUDGET_COLUMNS : BASE_COLUMNS;
  clear(head).append(h('tr', {}, COLUMNS.map((c) => h('th', { scope: 'col', class: c.num ? 'num' : null }, c.label))));

  clear(body);
  if (rows.length === 0) {
    body.append(h('tr', {}, h('td', { colspan: COLUMNS.length, class: 'table-empty' }, 'No hay productos que coincidan con el filtro.')));
  } else {
    body.append(...rows.map((row) =>
      h('tr', { class: ROW_CLASS[row.estado] || null },
        COLUMNS.map((c) => h('td', { class: [c.num ? 'num' : '', c.class ?? ''].join(' ').trim() || null }, c.cell(row)))),
    ));
  }

  const { totals, budget } = plan;
  clear(foot).append(budget
    ? h('tr', {},
      h('td', { colspan: COLUMNS.length - 3 }, 'Total del pedido'),
      h('td', { class: 'num' }, `${formatInteger(totals.unidades)} u`),
      h('td', { class: 'num' }, `${formatInteger(budget.unidadesAprobadas)} u`),
      h('td', { class: 'num' }, formatMoney(budget.aprobado)))
    : h('tr', {},
      h('td', { colspan: COLUMNS.length - 2 }, 'Total del pedido'),
      h('td', { class: 'num' }, `${formatInteger(totals.unidades)} u`),
      h('td', { class: 'num' }, formatMoney(totals.costoTotal))));

  subtitle.textContent = [
    `${plural(totals.productos, 'producto')} analizados`,
    `${plan.params.diasSeguridad} días de seguridad`,
    `${plan.params.diasCobertura} días de cobertura`,
    budget ? `presupuesto ${formatMoney(budget.presupuesto)}` : null,
  ].filter(Boolean).join(' · ');
}

/* ---------- Resumen (IA o automático) ---------- */

export function renderAi(el, ai) {
  clear(el);

  if (ai.status === 'idle') {
    el.append(
      h('p', { class: 'ai-intro' }, 'Genera un resumen ejecutivo, las tres acciones más urgentes y el principal riesgo del plan calculado.'),
      h('p', { class: 'ai-note' }, 'Solo se envían los resultados calculados; tu archivo no sale del navegador.'),
    );
    return;
  }

  if (ai.status === 'loading') {
    el.append(h('p', { class: 'ai-intro', role: 'status' }, 'Analizando el plan de reposición…'));
    return;
  }

  const { result, source, reason, model } = ai;
  // Se filtran los null: Element.append() los escribiría como texto "null".
  el.append(...[
    h('div', { class: 'ai-meta' },
      source === 'gemini'
        ? h('span', { class: 'badge badge-ai' }, `Generado con IA · ${model}`)
        : h('span', { class: 'badge badge-neutral' }, 'Resumen automático (sin IA)'),
      source === 'gemini' ? h('span', {}, 'Revisa las cifras antes de decidir.') : null,
    ),
    source !== 'gemini' ? h('p', { class: 'ai-note' }, `La IA no está disponible: ${reason} Se muestra un resumen calculado directamente a partir del plan.`) : null,
    h('p', { class: 'ai-summary' }, result.resumen),
    h('div', { class: 'ai-section' },
      h('h3', {}, 'Acciones prioritarias'),
      h('ol', { class: 'ai-actions' }, result.acciones.map((a) => h('li', {}, a))),
    ),
    result.riesgo
      ? h('div', { class: 'ai-section' }, h('h3', {}, 'Riesgo a vigilar'), h('p', { class: 'ai-risk' }, result.riesgo))
      : null,
  ].filter(Boolean));
}

/* ---------- Orden de compra imprimible (v1.2) ---------- */

const printStat = (label, value) => h('div', { class: 'print-stat' }, h('dt', {}, label), h('dd', {}, value));

export function renderPrintOrder(el, plan, stale = false, now = new Date()) {
  clear(el);
  if (!plan || stale) return;

  const order = buildPrintableOrder(plan, now);
  if (!order || order.items.length === 0) return;

  const withBudget = Boolean(order.budget);
  const headers = [
    { label: 'SKU' },
    { label: 'Producto' },
    { label: 'Estado' },
    ...(withBudget ? [{ label: 'Asignación' }] : []),
    { label: 'Cantidad', num: true },
    { label: 'Costo unitario', num: true },
    { label: 'Costo total', num: true },
  ];

  el.append(
    h('header', { class: 'print-header' },
      h('div', {},
        h('h1', { class: 'print-title' }, order.title),
        h('p', { class: 'print-subtitle' }, `${plural(order.totals.productos, 'producto')} aprobados · ${plural(order.totals.unidades, 'unidad', 'unidades')}`),
      ),
      h('p', { class: 'print-date' }, `Fecha: ${formatDate(order.date)}`),
    ),
    h('dl', { class: 'print-meta' },
      printStat('Días de seguridad', formatDays(order.params.diasSeguridad)),
      printStat('Días de cobertura', formatDays(order.params.diasCobertura)),
      ...(withBudget
        ? [
          printStat('Presupuesto', formatMoney(order.budget.presupuesto)),
          printStat('Total aprobado', formatMoney(order.budget.aprobado)),
          printStat('Saldo sin usar', formatMoney(order.budget.saldo)),
          printStat('Postergado', formatMoney(order.budget.postergado)),
        ]
        : [printStat('Presupuesto', 'Sin límite')]),
    ),
    // Element.append() escribe "null" como texto: el aviso solo se agrega si existe.
    ...(order.budget?.criticosNoCubiertos?.length
      ? [h('p', { class: 'print-warning' },
        `Atención: ${plural(order.budget.criticosNoCubiertos.length, 'producto crítico no queda cubierto', 'productos críticos no quedan cubiertos')} por completo (${order.budget.criticosNoCubiertos.map((c) => c.sku).join(', ')}).`)]
      : []),
    h('table', { class: 'print-table' },
      h('thead', {}, h('tr', {}, headers.map((col) => h('th', { scope: 'col', class: col.num ? 'num' : null }, col.label)))),
      h('tbody', {}, order.items.map((item) => h('tr', {},
        h('td', { class: 'print-sku' }, item.sku),
        h('td', {}, h('b', {}, item.producto), item.categoria ? h('span', { class: 'print-cat' }, ` · ${item.categoria}`) : null),
        h('td', {}, item.estado),
        withBudget ? h('td', {}, item.asignacion) : null,
        h('td', { class: 'num' }, `${formatInteger(item.cantidad)} u`),
        h('td', { class: 'num' }, formatMoney(item.costoUnitario)),
        h('td', { class: 'num' }, formatMoney(item.costoTotal)),
      ))),
      h('tfoot', {}, h('tr', {},
        h('td', { colspan: withBudget ? 4 : 3 }, 'Total del pedido'),
        h('td', { class: 'num' }, `${formatInteger(order.totals.unidades)} u`),
        h('td', {}, ''),
        h('td', { class: 'num' }, formatMoney(order.totals.costoTotal)),
      )),
    ),
  );
}
