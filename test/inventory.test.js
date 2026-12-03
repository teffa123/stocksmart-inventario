import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInventoryCSV, parseNumber, normalizeHeader } from '../src/core/inventory.js';
import { readData } from './helpers.js';

test('inventario_ejemplo.csv: 12 productos válidos y sin errores', () => {
  const result = parseInventoryCSV(readData('inventario_ejemplo.csv'));
  assert.equal(result.fileError, null);
  assert.equal(result.items.length, 12);
  assert.equal(result.rowErrors.length, 0);
  assert.deepEqual(result.stats, { dataRows: 12, valid: 12, invalid: 0 });
});

test('inventario_vacio.csv: informa que no hay filas de datos', () => {
  const result = parseInventoryCSV(readData('inventario_vacio.csv'));
  assert.equal(result.fileError, 'El archivo no tiene filas de datos.');
  assert.equal(result.items.length, 0);
});

test('archivo sin contenido: mismo mensaje que solo cabecera', () => {
  assert.equal(parseInventoryCSV('').fileError, 'El archivo no tiene filas de datos.');
  assert.equal(parseInventoryCSV('\n  \n').fileError, 'El archivo no tiene filas de datos.');
});

test('inventario_invalido.csv: 6 errores con fila y motivo, 2 filas válidas', () => {
  const result = parseInventoryCSV(readData('inventario_invalido.csv'));
  assert.equal(result.fileError, null);
  assert.deepEqual(
    result.rowErrors.map(({ row, message }) => `Fila ${row}: ${message}`),
    [
      'Fila 2: stock_actual está vacío',
      'Fila 3: venta_diaria no puede ser negativo (-3)',
      'Fila 4: lead_time_dias no es un número válido ("diez")',
      'Fila 5: producto está vacío',
      'Fila 6: lote_minimo debe ser mayor o igual a 1 (0)',
      'Fila 9: sku INV-007 duplicado (ya aparece en la fila 8)',
    ],
  );
  assert.deepEqual(result.items.map((item) => item.sku), ['INV-006', 'INV-007']);
});

test('faltan columnas: las lista por nombre', () => {
  const result = parseInventoryCSV('sku,producto,stock_actual\nA,B,1');
  assert.equal(
    result.fileError,
    'Faltan columnas obligatorias: venta_diaria, lead_time_dias, costo_unitario, lote_minimo.',
  );
});

test('acepta cabeceras con mayúsculas, espacios y tildes, y CSV con punto y coma y coma decimal', () => {
  const csv = 'SKU;Producto;Categoría;Stock actual;Venta diaria;Lead time días;Costo unitario;Lote mínimo\nP-1;Pegamento;Varios;10;2,5;3;1500;6\n';
  const result = parseInventoryCSV(csv);
  assert.equal(result.fileError, null);
  assert.equal(result.items[0].ventaDiaria, 2.5);
  assert.equal(result.items[0].categoria, 'Varios');
});

test('si ninguna fila es válida, lo informa como error de archivo', () => {
  const result = parseInventoryCSV('sku,producto,categoria,stock_actual,venta_diaria,lead_time_dias,costo_unitario,lote_minimo\nA,,x,1,1,1,1,1');
  assert.match(result.fileError, /Ninguna fila es válida/);
  assert.equal(result.rowErrors.length, 1);
});

test('parseNumber: acepta punto o coma decimal y rechaza textos ambiguos', () => {
  assert.deepEqual(parseNumber('12'), { ok: true, value: 12 });
  assert.deepEqual(parseNumber(' 2,5 '), { ok: true, value: 2.5 });
  assert.deepEqual(parseNumber('-3'), { ok: true, value: -3 });
  assert.deepEqual(parseNumber(''), { ok: false, reason: 'empty' });
  for (const bad of ['diez', '1.234,5', '$100', '1e3', '12abc']) {
    assert.deepEqual(parseNumber(bad), { ok: false, reason: 'nan' }, bad);
  }
});

test('"4.500" es ambiguo: se rechaza con un mensaje que explica cómo corregirlo', () => {
  for (const ambiguous of ['4.500', '1.000', '12.345', '1.250.000']) {
    assert.deepEqual(parseNumber(ambiguous), { ok: false, reason: 'ambiguous' }, ambiguous);
  }
  assert.deepEqual(parseNumber('0.500'), { ok: true, value: 0.5 }, 'un cero inicial no es separador de miles');
  assert.deepEqual(parseNumber('2.50'), { ok: true, value: 2.5 });
  const result = parseInventoryCSV('sku,producto,stock_actual,venta_diaria,lead_time_dias,costo_unitario,lote_minimo\nA,Tornillo,10,2,5,4.500,10');
  assert.equal(result.rowErrors[0].message, 'costo_unitario es ambiguo ("4.500"): escribe 4500 si son miles o usa coma decimal');
});

test('normalizeHeader', () => {
  assert.equal(normalizeHeader('  Lead Time (días) '), 'lead_time_dias');
  assert.equal(normalizeHeader('Categoría'), 'categoria');
});
