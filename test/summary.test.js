import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInventoryCSV } from '../src/core/inventory.js';
import { computePlan, DEFAULT_PARAMS } from '../src/core/replenishment.js';
import { buildAiPayload, localSummary } from '../src/core/summary.js';
import { readData, TODAY } from './helpers.js';

const plan = computePlan(parseInventoryCSV(readData('inventario_ejemplo.csv')).items, DEFAULT_PARAMS, TODAY);

test('el payload para la IA lleva solo resultados de productos a pedir', () => {
  const payload = buildAiPayload(plan);
  assert.equal(payload.fecha, '2026-11-28');
  assert.equal(payload.productos.length, 7);
  assert.equal(payload.productos[0].sku, 'FER-003');
  assert.equal(payload.totales.costoTotal, 1_809_600);
  assert.ok(!('row' in payload.productos[0]), 'no envía datos internos');
});

test('el resumen automático menciona totales y las acciones más urgentes', () => {
  const summary = localSummary(plan);
  assert.match(summary.resumen, /4 están en estado crítico/);
  assert.match(summary.resumen, /\$ 1\.809\.600/);
  assert.equal(summary.acciones.length, 3);
  assert.match(summary.acciones[0], /FER-003/);
  assert.match(summary.riesgo, /Cinta aisladora/);
});

test('sin productos a pedir, el resumen lo dice explícitamente', () => {
  const { items } = parseInventoryCSV(readData('inventario_ejemplo.csv'));
  const calm = computePlan(items.filter((i) => ['FER-002', 'FER-008'].includes(i.sku)), DEFAULT_PARAMS, TODAY);
  assert.match(localSummary(calm).resumen, /No hace falta hacer pedidos/);
});
