/**
 * Money helpers. Amounts are handled as integer centavos in JavaScript and as
 * NUMERIC(12,2) in PostgreSQL, so no floating-point drift enters balances.
 * The database is the source of truth for every recorded amount.
 */

/** Parses user input like "1,000.50" or "₱ 1000" into centavos, or null if invalid. */
export function parseCentavos(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  const text = String(input).replace(/[₱,\s]/g, "").replace(/^PHP/i, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) return null;
  const [whole, frac = ""] = text.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** Converts centavos to the decimal string PostgreSQL expects ("1234.50"). */
export function centavosToDecimal(centavos: number): string {
  const sign = centavos < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(centavos));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Converts a numeric value returned by PostgreSQL to centavos exactly. */
export function toCentavos(value: number | string): number {
  const parsed = parseCentavos(typeof value === "number" ? value.toFixed(2) : value);
  if (parsed === null) {
    const n = Number(value);
    return Math.round(n * 100);
  }
  return parsed;
}

export function sumCentavos(values: (number | string)[]): number {
  return values.reduce<number>((total, v) => total + toCentavos(v), 0);
}
