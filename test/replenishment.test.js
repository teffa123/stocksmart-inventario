import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInventoryCSV } from '../src/core/inventory.js';
import { computePlan, computeItem, validateParams, purchaseOrderRows, DEFAULT_PARAMS, ESTADOS } from '../src/core/replenishment.js';
import { readData, TODAY } from './helpers.js';

const sample = () => computePlan(parseInventoryCSV(readData('inventario_ejemplo.csv')).items, DEFAULT_PARAMS, TODAY);
const bySku = (plan) => Object.fromEntries(plan.rows.map((row) => [row.sku, row]));

test('prueba 1 (uso habitual): 4 críticos, 3 a reponer, 5 OK y pedido de $1.809.600', () => {
  const plan = sample();
  assert.deepEqual(
    { criticos: plan.totals.criticos, reponer: plan.totals.reponer, ok: plan.totals.ok },
    { criticos: 4, reponer: 3, ok: 5 },
  );
  assert.equal(plan.totals.costoTotal, 1_809_600);
  assert.equal(plan.totals.productosAPedir, 7);
});

test('orden de prioridad: Crítico → Reponer → OK, menor cobertura primero', () => {
  assert.deepEqual(
    sample().rows.map((row) => row.sku),
    ['FER-003', 'FER-001', 'FER-011', 'FER-009', 'FER-010', 'FER-006', 'FER-004', 'FER-005', 'FER-002', 'FER-007', 'FER-008', 'FER-012'],
  );
});

test('cantidades sugeridas redondeadas al lote mínimo', () => {
  const rows = bySku(sample());
  const expected = { 'FER-003': 72, 'FER-001': 80, 'FER-011': 72, 'FER-009': 20, 'FER-010': 48, 'FER-006': 32, 'FER-004': 96 };
  for (const [sku, cantidad] of Object.entries(expected)) {
    assert.equal(rows[sku].cantidadSugerida, cantidad, sku);
    assert.equal(rows[sku].cantidadSugerida % rows[sku].loteMinimo, 0, `${sku} es múltiplo del lote`);
  }
});

test('casos límite: sin ventas y stock apenas sobre el punto de reorden', () => {
  const rows = bySku(sample());
  assert.equal(rows['FER-012'].sinVentas, true);
  assert.equal(rows['FER-012'].estado, ESTADOS.OK);
  assert.equal(rows['FER-012'].coberturaDias, null);
  assert.equal(rows['FER-012'].fechaQuiebre, null);
  // FER-005: stock 7 > punto de reorden 6,5 → OK
  assert.equal(rows['FER-005'].puntoReorden, 6.5);
  assert.equal(rows['FER-005'].estado, ESTADOS.OK);
});

test('fecha estimada de quiebre = hoy + días de cobertura (truncados)', () => {
  const row = bySku(sample())['FER-003']; // cobertura 2,67 días
  assert.equal(row.fechaQuiebre.getDate(), 30);
  assert.equal(row.fechaQuiebre.getMonth(), 10);
});

test('prueba 2 (datos inválidos): se calculan solo las filas válidas', () => {
  const { items } = parseInventoryCSV(readData('inventario_invalido.csv'));
  const rows = bySku(computePlan(items, DEFAULT_PARAMS, TODAY));
  assert.equal(rows['INV-006'].estado, ESTADOS.CRITICO);
  assert.equal(rows['INV-006'].cantidadSugerida, 42);
  assert.equal(rows['INV-006'].costoPedido, 310_800);
  assert.equal(rows['INV-007'].estado, ESTADOS.OK);
});

test('evita errores de coma flotante al redondear al lote', () => {
  // En coma flotante, 0,1 × 33 − 0,3 = 3,0000000000000004: sin protección se pediría 4.
  const row = computeItem(
    { sku: 'X', producto: 'X', stockActual: 0.3, ventaDiaria: 0.1, leadTimeDias: 3, costoUnitario: 1, loteMinimo: 1 },
    { diasSeguridad: 0, diasCobertura: 30 },
    TODAY,
  );
  assert.equal(row.estado, ESTADOS.REPONER);
  assert.equal(row.cantidadSugerida, 3);
});

test('validateParams: acepta enteros dentro de rango y rechaza el resto', () => {
  assert.deepEqual(validateParams({ diasSeguridad: '3', diasCobertura: '14' }), { params: { diasSeguridad: 3, diasCobertura: 14 }, errors: [], invalid: [] });
  assert.equal(validateParams({ diasSeguridad: -1, diasCobertura: 14 }).errors.length, 1);
  assert.equal(validateParams({ diasSeguridad: 3, diasCobertura: 'abc' }).errors.length, 1);
  assert.equal(validateParams({ diasSeguridad: 2.5, diasCobertura: 0 }).errors.length, 2);
});

test('la orden de compra incluye solo productos con cantidad > 0', () => {
  const orden = purchaseOrderRows(sample());
  assert.equal(orden.length, 7);
  assert.ok(orden.every((row) => row.cantidadSugerida > 0));
});
