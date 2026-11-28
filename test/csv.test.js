import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCSV, detectDelimiter, toCSV } from '../src/core/csv.js';

test('detecta coma o punto y coma como separador', () => {
  assert.equal(detectDelimiter('a,b,c\n1,2,3'), ',');
  assert.equal(detectDelimiter('a;b;c\n1;2;3'), ';');
  assert.equal(detectDelimiter('"x;y",b,c'), ',', 'ignora separadores dentro de comillas');
});

test('respeta comillas, comillas escapadas y saltos de línea internos', () => {
  const { records } = parseCSV('sku,producto\nA-1,"Tornillo, 1"""\nA-2,"Línea 1\nLínea 2"\nA-3,Fin');
  assert.deepEqual(records[1].values, ['A-1', 'Tornillo, 1"']);
  assert.deepEqual(records[2].values, ['A-2', 'Línea 1\nLínea 2']);
  assert.equal(records[3].row, 5, 'el salto de línea interno cuenta como fila de la planilla');
});

test('elimina BOM y acepta finales de línea CRLF', () => {
  const { records } = parseCSV('﻿sku,producto\r\nA-1,Martillo\r\n');
  assert.equal(records.length, 2);
  assert.deepEqual(records[0].values, ['sku', 'producto']);
  assert.deepEqual(records[1].values, ['A-1', 'Martillo']);
});

test('numera las filas como en la planilla (cabecera = fila 1)', () => {
  const { records } = parseCSV('h1,h2\n\nx,y\n');
  assert.deepEqual(records.map((r) => r.row), [1, 2, 3]);
});

test('toCSV escapa celdas y neutraliza fórmulas sin tocar números negativos', () => {
  const csv = toCSV(['a', 'b'], [['=SUMA(A1)', 'con;separador'], [-5, 'normal']], { bom: false });
  assert.equal(csv, "a;b\r\n'=SUMA(A1);\"con;separador\"\r\n-5;normal\r\n");
});
