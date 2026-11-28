/**
 * Funciones de presentación: reciben datos y dibujan la interfaz.
 * No modifican el estado de la aplicación.
 */
import { h, clear, icon } from './dom.js';
import { ESTADOS } from '../../src/core/replenishment.js';
import { formatMoney, formatNumber, formatInteger, formatDays, formatDate } from '../../src/core/format.js';

const BADGE = { [ESTADOS.CRITICO]: 'badge-crit', [ESTADOS.REPONER]: 'badge-warn', [ESTADOS.OK]: 'badge-ok' };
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
    kpi('kpi-money', 'Costo del pedido', formatMoney(totals.costoTotal),
      `${plural(totals.productosAPedir, 'producto')} · ${plural(totals.unidades, 'unidad', 'unidades')}`),
  );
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

const COLUMNS = [
  { label: 'Estado', cell: (r) => h('span', { class: `badge ${BADGE[r.estado]}` }, r.estado) },
  {
    label: 'Producto',
    class: 'cell-product',
    cell: (r) => [h('b', {}, r.producto), h('small', {}, `${r.sku} · ${r.categoria}`)],
  },
  { label: 'Stock', num: true, cell: (r) => formatNumber(r.stockActual) },
  { label: 'Venta/día', num: true, cell: (r) => formatNumber(r.ventaDiaria) },
  {
    label: 'Cobertura',
    num: true,
    cell: (r) => h('span', { class: r.estado === ESTADOS.CRITICO ? 'cell-crit' : r.sinVentas ? 'cell-muted' : '' }, formatDays(r.coberturaDias)),
  },
  { label: 'Lead time', num: true, cell: (r) => formatDays(r.leadTimeDias) },
  { label: 'Punto de reorden', num: true, cell: (r) => formatNumber(r.puntoReorden) },
  { label: 'Quiebre estimado', num: true, cell: (r) => (r.fechaQuiebre ? formatDate(r.fechaQuiebre) : '—') },
  {
    label: 'Pedido sugerido',
    num: true,
    cell: (r) => (r.cantidadSugerida > 0 ? h('span', { class: 'cell-strong' }, `${formatInteger(r.cantidadSugerida)} u`) : '—'),
  },
  { label: 'Costo', num: true, cell: (r) => (r.costoPedido > 0 ? formatMoney(r.costoPedido) : '—') },
];

export function renderTable({ head, body, foot, subtitle }, plan, rows) {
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

  const { totals } = plan;
  clear(foot).append(h('tr', {},
    h('td', { colspan: COLUMNS.length - 2 }, 'Total del pedido'),
    h('td', { class: 'num' }, `${formatInteger(totals.unidades)} u`),
    h('td', { class: 'num' }, formatMoney(totals.costoTotal)),
  ));

  subtitle.textContent = `${plural(totals.productos, 'producto')} analizados · ${plan.params.diasSeguridad} días de seguridad · ${plan.params.diasCobertura} días de cobertura`;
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
  el.append(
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
  );
}
