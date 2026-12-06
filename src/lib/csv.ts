const FORMULA_PREFIX_RE = /^[\s\u00A0]*[=+\-@\t\r]/;

/**
 * Neutralize CSV formula injection (DDE / Excel formulas) and properly double-quote escape cells.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const normalized = raw.replace(/\r\n|\r|\n/g, " ");
  const safe = FORMULA_PREFIX_RE.test(normalized)
    ? `'${normalized}`
    : normalized;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

/**
 * Build a UTF-8 BOM prefixed CSV string for safe Excel/Sheets import.
 */
export function buildCsvString(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map((h) => escapeCsvCell(h)).join(","),
    ...rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(",")),
  ];
  return `\uFEFF${lines.join("\n")}`;
}
