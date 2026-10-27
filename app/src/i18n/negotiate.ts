import { PSEUDO } from "./index";

/**
 * Which language to show. The languages the pipeline compiled come from
 * content/i18n/locales.yaml at build time (vite.config.ts), so the app never
 * requests a language that does not exist.
 *
 * Precedence: ?lang= in the URL, then the browser's languages, then the source (English).
 * A regional tag falls back to its language ("es-MX" -> "es", "pt-PT" -> "pt-BR"). The
 * pseudo-locale is only ever chosen by an explicit ?lang=xx.
 */
export interface CompiledLocale {
  id: string;
  dir: "ltr" | "rtl";
  visibility: "live" | "beta" | "pseudo";
}

export const LOCALES: CompiledLocale[] = __LOCALES__;
export const SOURCE_LANG = LOCALES[0].id;

const base = (tag: string) => tag.toLowerCase().split("-")[0];

function match(tag: string, among: CompiledLocale[]): CompiledLocale | undefined {
  const lower = tag.toLowerCase();
  return among.find((l) => l.id.toLowerCase() === lower) ?? among.find((l) => base(l.id) === base(tag));
}

export function negotiate(requested: string | null, preferred: readonly string[]): CompiledLocale {
  const offered = LOCALES.filter((l) => l.visibility !== "pseudo");
  if (requested) {
    const exact = requested.toLowerCase() === PSEUDO ? LOCALES.find((l) => l.id === PSEUDO) : match(requested, offered);
    if (exact) return exact;
  }
  for (const tag of preferred) {
    const m = match(tag, offered);
    if (m) return m;
  }
  return LOCALES[0];
}
