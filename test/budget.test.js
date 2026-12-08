import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInventoryCSV } from '../src/core/inventory.js';
import {
  allocateBudget, buildPrintableOrder, computePlan, parseMoney, purchaseOrderRows, validateBudget, ASIGNACION, DEFAULT_PARAMS,
} from '../src/core/replenishment.js';
import { buildAiPayload, localSummary } from '../src/core/summary.js';
import { sanitizePayload, buildPrompt } from '../src/server/ai-service.js';
import { readData, TODAY } from './helpers.js';

const basePlan = () => computePlan(parseInventoryCSV(readData('inventario_ejemplo.csv')).items, DEFAULT_PARAMS, TODAY);
const bySku = (plan) => Object.fromEntries(plan.rows.map((row) => [row.sku, row]));

test('prueba 3 (mejora): presupuesto $800.000 cubre los críticos y recorta el resto', () => {
  const plan = allocateBudget(basePlan(), 800_000);
  const rows = bySku(plan);

  for (const sku of ['FER-003', 'FER-001', 'FER-011', 'FER-009']) {
    assert.equal(rows[sku].asignacion, ASIGNACION.COMPLETO, sku);
  }
  assert.equal(rows['FER-010'].asignacion, ASIGNACION.PARCIAL);
  assert.equal(rows['FER-010'].cantidadAprobada, 12);
  assert.equal(rows['FER-006'].asignacion, ASIGNACION.POSTERGADO);
  assert.equal(rows['FER-004'].asignacion, ASIGNACION.POSTERGADO);
  assert.equal(rows['FER-002'].asignacion, null, 'los productos OK no participan');

  assert.deepEqual(
    { aprobado: plan.budget.aprobado, saldo: plan.budget.saldo, postergado: plan.budget.postergado },
    { aprobado: 757_200, saldo: 42_800, postergado: 1_052_400 },
  );
  assert.deepEqual(plan.budget.criticosNoCubiertos, []);
  assert.deepEqual([plan.budget.completos, plan.budget.parciales, plan.budget.postergados], [4, 1, 2]);
});

test('presupuesto $600.000: un crítico queda parcial y se informa', () => {
  const plan = allocateBudget(basePlan(), 600_000);
  const rows = bySku(plan);
  assert.equal(rows['FER-009'].asignacion, ASIGNACION.PARCIAL);
  assert.equal(rows['FER-009'].cantidadAprobada, 5);
  assert.equal(plan.budget.aprobado, 593_400);
  assert.deepEqual(plan.budget.criticosNoCubiertos.map((c) => c.sku), ['FER-009']);
});

test('nunca se excede el presupuesto y las cantidades respetan el lote', () => {
  for (const presupuesto of [1, 50_000, 333_333, 800_000, 1_809_599, 5_000_000]) {
    const plan = allocateBudget(basePlan(), presupuesto);
    assert.ok(plan.budget.aprobado <= presupuesto, `aprobado ≤ ${presupuesto}`);
    for (const row of plan.rows) assert.equal(row.cantidadAprobada % row.loteMinimo, 0);
  }
});

test('presupuesto suficiente: todo completo y saldo positivo', () => {
  const plan = allocateBudget(basePlan(), 2_000_000);
  assert.equal(plan.budget.aprobado, 1_809_600);
  assert.equal(plan.budget.saldo, 190_400);
  assert.equal(plan.budget.postergado, 0);
});

test('sin presupuesto se aprueba todo lo sugerido (comportamiento v1.0)', () => {
  const plan = allocateBudget(basePlan(), null);
  assert.equal(plan.budget, null);
  assert.ok(plan.rows.every((row) => row.cantidadAprobada === row.cantidadSugerida && row.asignacion === null));
});

test('la orden de compra usa la cantidad aprobada y omite lo postergado', () => {
  const orden = purchaseOrderRows(allocateBudget(basePlan(), 800_000));
  assert.deepEqual(orden.map((r) => r.sku), ['FER-003', 'FER-001', 'FER-011', 'FER-009', 'FER-010']);
});

test('validateBudget y parseMoney aceptan formatos habituales y rechazan inválidos', () => {
  assert.deepEqual(validateBudget(''), { value: null, error: null });
  for (const [raw, value] of [['800000', 800_000], ['800.000', 800_000], ['$ 800.000', 800_000], ['1.250.000,50', 1_250_000.5], ['99,9', 99.9]]) {
    assert.equal(validateBudget(raw).value, value, raw);
  }
  for (const raw of ['-5', '0', 'abc', '8.00.000', '1e6']) {
    assert.match(validateBudget(raw).error ?? '', /Presupuesto/, raw);
  }
  assert.deepEqual(parseMoney('12,345'), { ok: false });
});

test('la IA recibe el presupuesto y la asignación, y el prompt lo explica', () => {
  const payload = buildAiPayload(allocateBudget(basePlan(), 800_000));
  assert.deepEqual(payload.presupuesto, { monto: 800_000, aprobado: 757_200, saldo: 42_800, postergado: 1_052_400, criticosNoCubiertos: [] });
  assert.equal(payload.productos.find((p) => p.sku === 'FER-010').asignacion, 'Parcial');

  const clean = sanitizePayload(payload);
  assert.equal(clean.presupuesto.aprobado, 757_200);
  assert.match(buildPrompt(clean), /explica qué se posterga/);
});

test('el resumen automático explica lo aprobado y lo postergado', () => {
  const summary = localSummary(allocateBudget(basePlan(), 800_000));
  assert.match(summary.resumen, /se aprueban \$ 757\.200/);
  assert.match(summary.resumen, /\$ 1\.052\.400 postergados/);
  assert.match(summary.riesgo, /Silicona/);
  const tight = localSummary(allocateBudget(basePlan(), 600_000));
  assert.match(tight.resumen, /no quedan cubiertos/);
  assert.match(tight.riesgo, /FER-009/);
});

test('buildPrintableOrder con presupuesto usa cantidades aprobadas y omite postergados', () => {
  const plan = allocateBudget(basePlan(), 800_000);
  const order = buildPrintableOrder(plan, TODAY);

  assert.equal(order.title, 'Orden de compra · StockSmart');
  assert.equal(order.date.getTime(), TODAY.getTime());
  assert.deepEqual(order.params, DEFAULT_PARAMS);
  assert.equal(order.budget.presupuesto, 800_000);
  assert.equal(order.budget.aprobado, 757_200);
  assert.equal(order.items.length, 5);
  assert.deepEqual(order.items.map((item) => item.sku), ['FER-003', 'FER-001', 'FER-011', 'FER-009', 'FER-010']);
  assert.equal(order.items.find((item) => item.sku === 'FER-010').cantidad, 12);
  assert.equal(order.items.find((item) => item.sku === 'FER-010').asignacion, ASIGNACION.PARCIAL);
  assert.equal(order.items.find((item) => item.sku === 'FER-010').costoTotal, 46_800);
  assert.deepEqual(order.totals, { productos: 5, unidades: 256, costoTotal: 757_200 });
});

test('buildPrintableOrder sin presupuesto usa cantidades sugeridas y deja presupuesto en null', () => {
  const plan = allocateBudget(basePlan(), null);
  const order = buildPrintableOrder(plan, TODAY);

  assert.equal(order.budget, null);
  assert.equal(order.items.length, 7);
  assert.deepEqual(order.totals, { productos: 7, unidades: 420, costoTotal: 1_809_600 });
});

test('buildPrintableOrder sin productos a pedir devuelve lista vacía y total cero', () => {
  const onlyOk = computePlan(
    parseInventoryCSV(readData('inventario_ejemplo.csv')).items.filter((item) => item.sku === 'FER-012'),
    DEFAULT_PARAMS,
    TODAY,
  );
  const order = buildPrintableOrder(onlyOk, TODAY);

  assert.equal(order.items.length, 0);
  assert.deepEqual(order.totals, { productos: 0, unidades: 0, costoTotal: 0 });
  assert.equal(buildPrintableOrder(null, TODAY), null);
});
