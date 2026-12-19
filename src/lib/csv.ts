/**
 * Builds RFC 4180 CSV. Cells that a spreadsheet would treat as formulas
 * (=, +, -, @, tab, CR) are prefixed with an apostrophe to prevent CSV injection.
 * Numbers are written as-is so they stay numeric.
 */
export function toCsv(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const lines = [headers, ...rows].map((row) => row.map(cell).join(","));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

function cell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}
