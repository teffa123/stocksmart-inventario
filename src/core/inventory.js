/**
 * Esquema del inventario y validación de datos de entrada.
 * Todo es puro (sin DOM ni red) para poder probarlo en Node y usarlo en el navegador.
 */
import { parseCSV, isBlankRecord } from './csv.js';

export const LIMITS = Object.freeze({
  maxFileBytes: 2 * 1024 * 1024,
  maxRows: 5000,
  maxSkuLength: 40,
  maxNameLength: 120,
  maxCategoryLength: 60,
  maxNumber: 1e9,
});

/** Definición de columnas: nombre interno, etiqueta visible y regla. */
export const COLUMNS = Object.freeze([
  { key: 'sku', label: 'SKU', type: 'text', required: true },
  { key: 'producto', label: 'Producto', type: 'text', required: true },
  { key: 'categoria', label: 'Categoría', type: 'text', required: false },
  { key: 'stock_actual', label: 'Stock actual', type: 'number', min: 0 },
  { key: 'venta_diaria', label: 'Venta diaria', type: 'number', min: 0 },
  { key: 'lead_time_dias', label: 'Lead time (días)', type: 'integer', min: 1 },
  { key: 'costo_unitario', label: 'Costo unitario', type: 'number', min: 0, exclusiveMin: true },
  { key: 'lote_minimo', label: 'Lote mínimo', type: 'integer', min: 1 },
]);

export const REQUIRED_HEADERS = COLUMNS.filter((c) => c.key !== 'categoria').map((c) => c.key);

/** "Stock actual" -> "stock_actual"; "Categoría" -> "categoria". */
export function normalizeHeader(header) {
  return String(header ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Convierte un texto en número aceptando punto o coma decimal ("2.5" o "2,5").
 * Rechaza símbolos y separadores de miles. "4.500" es ambiguo (¿4500 o 4,5?),
 * así que se rechaza en lugar de adivinar.
 * @returns {{ ok: true, value: number } | { ok: false, reason: 'empty'|'nan'|'ambiguous' }}
 */
export function parseNumber(raw) {
  const text = String(raw ?? '').trim().replace(/\s+/g, '');
  if (text === '') return { ok: false, reason: 'empty' };
  if (/^-?[1-9]\d{0,2}(?:\.\d{3})+$/.test(text)) return { ok: false, reason: 'ambiguous' };
  if (!/^-?\d+(?:[.,]\d+)?$/.test(text)) return { ok: false, reason: 'nan' };
  return { ok: true, value: Number(text.replace(',', '.')) };
}

function validateNumberField(column, raw) {
  const parsed = parseNumber(raw);
  if (!parsed.ok) {
    const shown = String(raw).trim();
    if (parsed.reason === 'empty') return `${column.key} está vacío`;
    if (parsed.reason === 'ambiguous') {
      return `${column.key} es ambiguo ("${shown}"): escribe ${shown.replace(/\./g, '')} si son miles o usa coma decimal`;
    }
    return `${column.key} no es un número válido ("${shown}")`;
  }
  const { value } = parsed;
  if (value < 0) return `${column.key} no puede ser negativo (${value})`;
  if (column.type === 'integer' && !Number.isInteger(value)) {
    return `${column.key} debe ser un número entero (${value})`;
  }
  if (column.exclusiveMin && value <= column.min) return `${column.key} debe ser mayor que ${column.min}`;
  if (value < column.min) return `${column.key} debe ser mayor o igual a ${column.min} (${value})`;
  if (value > LIMITS.maxNumber) return `${column.key} es demasiado grande (${value})`;
  return null;
}

/**
 * Valida un registro ya mapeado por nombre de columna.
 * @param {Record<string, string>} record
 * @returns {{ item: object|null, problems: string[] }}
 */
export function validateRecord(record) {
  const problems = [];
  const sku = String(record.sku ?? '').trim();
  const producto = String(record.producto ?? '').trim();
  const categoria = String(record.categoria ?? '').trim();

  if (sku === '') problems.push('sku está vacío');
  else if (sku.length > LIMITS.maxSkuLength) problems.push(`sku supera ${LIMITS.maxSkuLength} caracteres`);
  if (producto === '') problems.push('producto está vacío');
  else if (producto.length > LIMITS.maxNameLength) problems.push(`producto supera ${LIMITS.maxNameLength} caracteres`);
  if (categoria.length > LIMITS.maxCategoryLength) problems.push(`categoria supera ${LIMITS.maxCategoryLength} caracteres`);

  for (const column of COLUMNS) {
    if (column.type === 'text') continue;
    const problem = validateNumberField(column, record[column.key]);
    if (problem) problems.push(problem);
  }

  if (problems.length > 0) return { item: null, problems };

  return {
    item: {
      sku,
      producto,
      categoria: categoria || 'Sin categoría',
      stockActual: parseNumber(record.stock_actual).value,
      ventaDiaria: parseNumber(record.venta_diaria).value,
      leadTimeDias: parseNumber(record.lead_time_dias).value,
      costoUnitario: parseNumber(record.costo_unitario).value,
      loteMinimo: parseNumber(record.lote_minimo).value,
    },
    problems,
  };
}

/** Clave para detectar SKU repetidos sin importar mayúsculas ni espacios. */
export const skuKey = (sku) => String(sku ?? '').trim().toUpperCase();

/**
 * Lee y valida un inventario completo desde texto CSV.
 * Las filas inválidas se excluyen y se informan con su número de fila y motivo.
 *
 * @param {string} text
 * @returns {{
 *   items: object[],
 *   rowErrors: Array<{ row: number, sku: string, message: string }>,
 *   fileError: string|null,
 *   stats: { dataRows: number, valid: number, invalid: number },
 *   delimiter: string
 * }}
 */
export function parseInventoryCSV(text) {
  const result = {
    items: [],
    rowErrors: [],
    fileError: null,
    stats: { dataRows: 0, valid: 0, invalid: 0 },
    delimiter: ',',
  };

  const { delimiter, records } = parseCSV(text);
  result.delimiter = delimiter;
  const nonBlank = records.filter((r) => !isBlankRecord(r.values));

  if (nonBlank.length === 0) {
    result.fileError = 'El archivo no tiene filas de datos.';
    return result;
  }

  const [header, ...dataRecords] = nonBlank;
  const headers = header.values.map(normalizeHeader);
  const missing = REQUIRED_HEADERS.filter((key) => !headers.includes(key));
  if (missing.length > 0) {
    result.fileError = `Faltan columnas obligatorias: ${missing.join(', ')}.`;
    return result;
  }
  if (dataRecords.length === 0) {
    result.fileError = 'El archivo no tiene filas de datos.';
    return result;
  }
  if (dataRecords.length > LIMITS.maxRows) {
    result.fileError = `El archivo tiene ${dataRecords.length} filas; el máximo es ${LIMITS.maxRows}.`;
    return result;
  }

  const seen = new Map(); // skuKey -> fila donde apareció primero
  for (const { row, values } of dataRecords) {
    const record = Object.fromEntries(headers.map((key, i) => [key, values[i] ?? '']));
    const { item, problems } = validateRecord(record);

    const key = skuKey(record.sku);
    if (key !== '') {
      if (seen.has(key)) problems.push(`sku ${String(record.sku).trim()} duplicado (ya aparece en la fila ${seen.get(key)})`);
      else seen.set(key, row);
    }

    if (problems.length > 0) {
      result.rowErrors.push({ row, sku: String(record.sku ?? '').trim(), message: problems.join('; ') });
    } else {
      result.items.push({ ...item, row });
    }
  }

  result.stats = {
    dataRows: dataRecords.length,
    valid: result.items.length,
    invalid: result.rowErrors.length,
  };
  if (result.items.length === 0) {
    result.fileError = 'Ninguna fila es válida. Corrige los errores indicados y vuelve a cargar el archivo.';
  }
  return result;
}
