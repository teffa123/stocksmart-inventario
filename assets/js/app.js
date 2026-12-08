/**
 * StockSmart · controlador de la interfaz.
 * Mantiene el estado, conecta eventos y delega el cálculo al núcleo (src/core)
 * y el dibujo a view.js.
 */
import { $, debounce, downloadText } from './dom.js';
import { requestAiSummary } from './ai-client.js';
import { renderAi, renderAlerts, renderBudget, renderDataStatus, renderFilters, renderKpis, renderPrintOrder, renderTable } from './view.js';
import { LIMITS, parseInventoryCSV, validateRecord, skuKey } from '../../src/core/inventory.js';
import { allocateBudget, computePlan, purchaseOrderRows, validateBudget, validateParams } from '../../src/core/replenishment.js';
import { buildAiPayload, localSummary } from '../../src/core/summary.js';
import { toCSV } from '../../src/core/csv.js';
import { isoDate } from '../../src/core/format.js';

export const APP_VERSION = '1.2.0';

const state = {
  items: [],
  sourceName: '',
  manualCount: 0,
  report: null,
  notices: [],
  plan: null,
  planId: 0,
  filter: 'all',
  query: '',
  ai: { status: 'idle' },
  stale: false,
};

const el = {
  fileInput: $('#file-input'),
  dropzone: $('#dropzone'),
  btnSample: $('#btn-sample'),
  btnClear: $('#btn-clear'),
  dataStatus: $('#data-status'),
  manualForm: $('#manual-form'),
  manualError: $('#manual-error'),
  paramsForm: $('#params-form'),
  paramsError: $('#params-error'),
  btnCalc: $('#btn-calc'),
  alerts: $('#alerts'),
  empty: $('#empty-state'),
  results: $('#resultados'),
  content: $('#results-content'),
  kpis: $('#kpis'),
  budget: $('#budget-card'),
  btnAi: $('#btn-ai'),
  aiBody: $('#ai-body'),
  filters: $('#filters'),
  search: $('#search'),
  btnPrint: $('#btn-print'),
  btnExport: $('#btn-export'),
  printOrder: $('#print-order'),
  table: { head: $('#plan-head'), body: $('#plan-body'), foot: $('#plan-foot'), subtitle: $('#plan-subtitle') },
};

/* ---------- Lectura de parámetros ---------- */

function readParams() {
  const data = new FormData(el.paramsForm);
  const { params, errors, invalid } = validateParams({
    diasSeguridad: data.get('diasSeguridad'),
    diasCobertura: data.get('diasCobertura'),
  });
  const budget = validateBudget(data.get('presupuesto'));
  if (budget.error) {
    errors.push(budget.error);
    invalid.push('presupuesto');
  }
  el.paramsError.textContent = errors.join(' ');
  for (const input of el.paramsForm.querySelectorAll('input[name]')) {
    input.setAttribute('aria-invalid', String(invalid.includes(input.name)));
  }
  return errors.length ? null : { params, presupuesto: budget.value };
}

/* ---------- Render ---------- */

function visibleRows() {
  const query = state.query.trim().toLowerCase();
  return state.plan.rows.filter((row) =>
    (state.filter === 'all' || row.estado === state.filter) &&
    (!query || row.sku.toLowerCase().includes(query) || row.producto.toLowerCase().includes(query)));
}

function renderResults() {
  const hasPlan = Boolean(state.plan);
  el.empty.hidden = hasPlan;
  el.content.hidden = !hasPlan;
  if (!hasPlan) {
    renderPrintOrder(el.printOrder, null, false);
    return;
  }

  renderKpis(el.kpis, state.plan);
  renderBudget(el.budget, state.plan);
  renderFilters(el.filters, state.plan, state.filter, (value) => {
    state.filter = value;
    renderResults();
  });
  renderTable(el.table, state.plan, visibleRows());
  renderAi(el.aiBody, state.ai);
  el.content.classList.toggle('is-stale', state.stale);
  el.btnAi.disabled = state.stale || state.ai.status === 'loading';
  el.btnAi.textContent = state.ai.status === 'done' ? 'Volver a generar' : state.ai.status === 'loading' ? 'Analizando…' : 'Explicar con IA';
  const noOrder = state.stale || purchaseOrderRows(state.plan).length === 0;
  el.btnExport.disabled = noOrder;
  el.btnPrint.disabled = noOrder;
  renderPrintOrder(el.printOrder, state.plan, state.stale);
}

function render() {
  renderDataStatus(el.dataStatus, state);
  renderAlerts(el.alerts, { report: state.report, extra: state.notices });
  el.btnCalc.disabled = state.items.length === 0;
  el.btnClear.disabled = state.items.length === 0 && !state.report;
  renderResults();
}

/* ---------- Datos ---------- */

function setDataset(text, sourceName) {
  const report = parseInventoryCSV(text);
  state.items = report.items;
  state.sourceName = sourceName;
  state.manualCount = 0;
  state.report = report;
  state.notices = [];
  state.plan = null;
  state.ai = { status: 'idle' };
  state.filter = 'all';
  state.stale = false;
  render();
}

async function loadFile(file) {
  if (!file) return;
  if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') {
    state.notices = [{ kind: 'error', icon: 'error', title: 'Formato no admitido', body: `“${file.name}” no es un archivo CSV.` }];
    render();
    return;
  }
  if (file.size > LIMITS.maxFileBytes) {
    state.notices = [{ kind: 'error', icon: 'error', title: 'Archivo demasiado grande', body: 'El máximo es 2 MB.' }];
    render();
    return;
  }
  setDataset(await file.text(), file.name);
  el.fileInput.value = ''; // permite volver a elegir el mismo archivo
}

async function loadSample() {
  el.btnSample.disabled = true;
  try {
    const response = await fetch('data/inventario_ejemplo.csv', { cache: 'no-cache' });
    if (!response.ok) throw new Error(String(response.status));
    setDataset(await response.text(), 'inventario_ejemplo.csv');
    el.fileInput.value = '';
  } catch {
    state.notices = [{ kind: 'error', icon: 'error', title: 'No se pudieron cargar los datos de ejemplo', body: 'Revisa tu conexión e inténtalo de nuevo.' }];
    render();
  } finally {
    el.btnSample.disabled = false;
  }
}

function addManualProduct(event) {
  event.preventDefault();
  const record = Object.fromEntries(new FormData(el.manualForm));
  const { item, problems } = validateRecord(record);
  if (item && state.items.some((existing) => skuKey(existing.sku) === skuKey(item.sku))) {
    problems.push(`el SKU ${item.sku} ya existe`);
  }
  if (problems.length > 0) {
    el.manualError.textContent = `Revisa: ${problems.join('; ')}.`;
    return;
  }
  el.manualError.textContent = '';
  state.items = [...state.items, { ...item, row: null }];
  state.manualCount += 1;
  const recalculated = state.plan ? recalculate() : false;
  state.notices = [{
    kind: 'success',
    icon: 'check',
    title: `Producto ${item.sku} agregado`,
    body: recalculated ? 'El plan se recalculó con el nuevo producto.' : state.plan ? 'Corrige los parámetros para recalcular el plan.' : '',
  }];
  el.manualForm.reset();
  render();
  $('#m-sku').focus();
}

function clearData() {
  Object.assign(state, { items: [], sourceName: '', manualCount: 0, report: null, notices: [], plan: null, ai: { status: 'idle' }, filter: 'all', query: '', stale: false });
  el.search.value = '';
  el.fileInput.value = '';
  render();
}

/* ---------- Cálculo ---------- */

/** Recalcula el plan. Si los parámetros son inválidos, marca los resultados como desactualizados. */
function recalculate() {
  const input = readParams();
  if (!input || state.items.length === 0) {
    if (state.plan) state.stale = true;
    return false;
  }
  state.plan = allocateBudget(computePlan(state.items, input.params, new Date()), input.presupuesto);
  state.planId += 1;
  state.stale = false;
  state.ai = { status: 'idle' };
  return true;
}

function onCalculate(event) {
  event.preventDefault();
  onParamsInput.cancel(); // evita un recálculo pendiente que borraría el resumen recién pedido
  if (!recalculate()) {
    renderResults();
    return;
  }
  state.notices = [];
  render();
  if (window.matchMedia('(max-width: 960px)').matches) el.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  el.results.focus({ preventScroll: true });
}

const onParamsInput = debounce(() => {
  if (!state.plan) {
    readParams();
    return;
  }
  recalculate();
  renderResults();
}, 300);

/* ---------- IA ---------- */

async function onExplain() {
  if (!state.plan) return;
  const planId = state.planId;
  state.ai = { status: 'loading' };
  renderResults();

  const response = await requestAiSummary(buildAiPayload(state.plan));
  if (planId !== state.planId) return; // el plan cambió mientras esperábamos

  state.ai = response.ok
    ? { status: 'done', source: 'gemini', model: response.data.modelo, result: response.data }
    : { status: 'done', source: 'local', reason: response.reason, result: localSummary(state.plan) };
  renderResults();
}

/* ---------- Exportar ---------- */

function exportPurchaseOrder() {
  const decimal = (n) => String(n).replace('.', ',');
  const withBudget = Boolean(state.plan.budget);
  const rows = purchaseOrderRows(state.plan).map((r) => [
    r.sku, r.producto, r.categoria, r.estado,
    ...(withBudget ? [r.cantidadSugerida, r.asignacion] : []),
    r.cantidadAprobada, decimal(r.costoUnitario), decimal(r.costoAprobado),
  ]);
  const headers = ['sku', 'producto', 'categoria', 'estado',
    ...(withBudget ? ['cantidad_sugerida', 'asignacion'] : []), 'cantidad', 'costo_unitario', 'costo_total'];
  const csv = toCSV(headers, rows);
  downloadText(`orden_compra_${isoDate(new Date())}.csv`, csv);
}

function printPurchaseOrder() {
  if (!state.plan || state.stale || purchaseOrderRows(state.plan).length === 0) return;
  renderPrintOrder(el.printOrder, state.plan, state.stale, new Date());
  window.print();
}

/* ---------- Eventos ---------- */

function bindEvents() {
  el.fileInput.addEventListener('change', () => loadFile(el.fileInput.files[0]));
  el.btnSample.addEventListener('click', loadSample);
  el.btnClear.addEventListener('click', clearData);
  el.manualForm.addEventListener('submit', addManualProduct);
  el.paramsForm.addEventListener('submit', onCalculate);
  el.paramsForm.addEventListener('input', onParamsInput);
  el.btnAi.addEventListener('click', onExplain);
  el.btnPrint.addEventListener('click', printPurchaseOrder);
  el.btnExport.addEventListener('click', exportPurchaseOrder);
  el.search.addEventListener('input', debounce(() => {
    state.query = el.search.value;
    if (state.plan) renderTable(el.table, state.plan, visibleRows());
  }, 150));

  for (const type of ['dragenter', 'dragover']) {
    el.dropzone.addEventListener(type, (event) => {
      event.preventDefault();
      el.dropzone.classList.add('is-dragover');
    });
  }
  for (const type of ['dragleave', 'drop']) {
    el.dropzone.addEventListener(type, () => el.dropzone.classList.remove('is-dragover'));
  }
  el.dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    loadFile(event.dataTransfer?.files?.[0]);
  });
}

$('#app-version').textContent = `v${APP_VERSION}`;
bindEvents();
render();
