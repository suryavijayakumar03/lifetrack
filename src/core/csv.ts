/**
 * CSV export with spreadsheet formula-injection protection (OWASP CSV injection).
 * Cells beginning with = + - @ TAB or CR are prefixed with an apostrophe so
 * spreadsheet applications treat them as text instead of formulas.
 */
const DANGEROUS = /^[=+\-@\t\r\uFF1D\uFF0B\uFF0D\uFF20]/;

export function sanitizeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = typeof value === 'string' ? value : String(value);
  // Numbers we generate ourselves (e.g. "-12.50") are safe and must stay numeric.
  const isPlainNumber = typeof value === 'number' || /^-?\d+(\.\d+)?$/.test(s);
  if (!isPlainNumber && DANGEROUS.test(s)) s = "'" + s;
  if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCSV(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(sanitizeCell).join(','), ...rows.map((r) => r.map(sanitizeCell).join(','))];
  // BOM so Excel opens UTF-8 (native scripts) correctly.
  return '﻿' + lines.join('\r\n') + '\r\n';
}
