/** Formato de números, montos y fechas en español (separador de miles con punto). */

export const LOCALE = 'es-AR';

const integerFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0, useGrouping: 'always' });
const decimalFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1, useGrouping: 'always' });
const dateFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/** 1809600 -> "$ 1.809.600" */
export const formatMoney = (value) => (isNumber(value) ? `$ ${integerFormat.format(Math.round(value))}` : '—');

/** 2.6667 -> "2,7" ; 12 -> "12" */
export const formatNumber = (value) => (isNumber(value) ? decimalFormat.format(value) : '—');

/** 48 -> "48" */
export const formatInteger = (value) => (isNumber(value) ? integerFormat.format(value) : '—');

/** 2.6667 -> "2,7 días" ; null -> "sin ventas" */
export const formatDays = (value) => {
  if (!isNumber(value)) return 'sin ventas';
  const text = decimalFormat.format(value);
  return `${text} ${text === '1' ? 'día' : 'días'}`;
};

/** Date -> "1 dic 2026" */
export const formatDate = (date) => (date instanceof Date && !Number.isNaN(date.getTime()) ? dateFormat.format(date) : '—');

/** Date -> "2026-12-01" (para nombres de archivo y JSON) */
export const isoDate = (date) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
