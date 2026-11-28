/**
 * Lectura y escritura de CSV sin dependencias.
 *
 * - Soporta separador "," o ";" (se detecta en la cabecera).
 * - Respeta comillas dobles, comillas escapadas ("") y saltos de línea dentro de comillas.
 * - Elimina el BOM UTF-8 que agregan Excel y otras planillas.
 * - Conserva el número de fila real de cada registro (la cabecera es la fila 1),
 *   para que los mensajes de error coincidan con lo que la persona ve en su planilla.
 */

const BOM = '﻿';

/** Detecta el separador contando "," y ";" fuera de comillas en la primera línea. */
export function detectDelimiter(text) {
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === '\n' || ch === '\r')) break;
    else if (!inQuotes && ch === ',') commas += 1;
    else if (!inQuotes && ch === ';') semicolons += 1;
  }
  return semicolons > commas ? ';' : ',';
}

/**
 * Convierte texto CSV en registros.
 * @param {string} input
 * @returns {{ delimiter: string, records: Array<{ row: number, values: string[] }> }}
 */
export function parseCSV(input) {
  const text = String(input ?? '').replace(/^﻿/, '');
  const delimiter = detectDelimiter(text);
  const records = [];

  let values = [];
  let field = '';
  let inQuotes = false;
  let row = 1;
  let recordStartRow = 1;

  const pushField = () => {
    values.push(field);
    field = '';
  };
  const pushRecord = () => {
    pushField();
    records.push({ row: recordStartRow, values });
    values = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') row += 1;
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      pushField();
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      pushRecord();
      row += 1;
      recordStartRow = row;
    } else {
      field += ch;
    }
  }

  // Último registro si el archivo no termina en salto de línea.
  if (field !== '' || values.length > 0) pushRecord();

  return { delimiter, records };
}

/** Un registro está vacío si todas sus celdas están en blanco. */
export function isBlankRecord(values) {
  return values.every((value) => value.trim() === '');
}

/**
 * Neutraliza fórmulas para que una planilla no ejecute contenido al abrir el archivo
 * (inyección CSV). Solo afecta textos, nunca números.
 */
function neutralizeFormula(value) {
  if (typeof value !== 'string') return value;
  return /^[=+@\t\r]|^-(?!\d)/.test(value) ? `'${value}` : value;
}

function escapeCell(value, delimiter) {
  const text = String(neutralizeFormula(value ?? ''));
  const mustQuote = text.includes(delimiter) || /["\r\n]/.test(text);
  return mustQuote ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Serializa filas como CSV.
 * @param {string[]} headers
 * @param {Array<Array<string|number>>} rows
 * @param {{ delimiter?: string, bom?: boolean }} [options]
 */
export function toCSV(headers, rows, { delimiter = ';', bom = true } = {}) {
  const lines = [headers, ...rows].map((cells) =>
    cells.map((cell) => escapeCell(cell, delimiter)).join(delimiter),
  );
  return (bom ? BOM : '') + lines.join('\r\n') + '\r\n';
}
