import { currentLang, formatLocale } from "./index";

/** Numbers and quantities in the reader's conventions ("11.7 nm", "11,7 nm", "11,7 nm"). */

const cache = new Map<string, Intl.NumberFormat>();
function nf(options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${formatLocale()}|${JSON.stringify(options)}`;
  let f = cache.get(key);
  if (!f) cache.set(key, (f = new Intl.NumberFormat(formatLocale(), options)));
  return f;
}

export function formatNumber(v: number, fractionDigits?: number): string {
  return nf(fractionDigits === undefined ? {} : { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }).format(v);
}

/**
 * A number with a unit symbol (nm, Å, µm, turns/s). Intl has no nanometre or ångström
 * unit, so the symbol is appended after a no-break space; French typography uses a
 * narrow one.
 */
export function quantity(v: number, symbol: string, fractionDigits?: number): string {
  const space = currentLang().startsWith("fr") ? " " : " ";
  return `${formatNumber(v, fractionDigits)}${space}${symbol}`;
}

export function formatRange(lo: number, hi: number, symbol?: string): string {
  const range = `${formatNumber(lo)}–${formatNumber(hi)}`;
  if (!symbol) return range;
  return `${range}${currentLang().startsWith("fr") ? " " : " "}${symbol}`;
}

/** A share as a percentage in the reader's conventions ("45%", "45 %"). */
export const formatPercent = (share: number) => nf({ style: "percent", maximumFractionDigits: 0 }).format(share);

/** Codex numbers are three digits: 047. */
export const paddedNumber = (n: number) => nf({ minimumIntegerDigits: 3, useGrouping: false }).format(n);

/** For search: case- and accent-insensitive ("Célula" finds "celula"). */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase(formatLocale());
