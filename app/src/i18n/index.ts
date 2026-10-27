import en from "./catalogs/en.json";

/**
 * Interface text. Every string the app itself shows goes through t(key, vars); the page's
 * science text comes translated from the pipeline (codex/<lang>/*.json).
 *
 * Messages use a small subset of ICU MessageFormat:
 *   "{found} of {total} found"
 *   "{total, plural, one {# entry} other {# entries}}"   (# is the number, formatted)
 *
 * English (catalogs/en.json) defines the keys and is bundled; other catalogs load lazily.
 * A key missing from a catalog falls back to English. Changing language reloads the page,
 * so t() is a plain function, not a hook.
 *
 * The pseudo-locale `xx` turns every message into ⟦Áççéñţéd~~~⟧ text (40% longer) with
 * German number formatting, so tests can spot any text that skipped t() and any layout
 * that breaks with longer words.
 */

export type MessageKey = keyof typeof en;
type Catalog = Partial<Record<MessageKey, string>>;
type Vars = Record<string, string | number>;

export const PSEUDO = "xx";

const loaders = import.meta.glob<{ default: Catalog }>(["./catalogs/*.json", "!./catalogs/en.json"]);

let lang = "en";
let catalog: Catalog = en;

/** Load the interface text for a language (call once, before the first render). */
export async function initI18n(l: string): Promise<void> {
  lang = l;
  const load = loaders[`./catalogs/${l}.json`];
  catalog = l === "en" || l === PSEUDO || !load ? en : (await load()).default;
}

/** The page's language, as a BCP 47 tag ("es", "pt-BR"). */
export const currentLang = () => lang;

/** The locale numbers and plurals are formatted for (the pseudo-locale borrows German). */
export const formatLocale = () => (lang === PSEUDO ? "de" : lang);

export function t(key: MessageKey, vars: Vars = {}): string {
  const message = catalog[key] ?? en[key];
  if (lang !== PSEUDO) return render(message, vars, (s) => s);
  const body = render(message, vars, accent);
  return `⟦${body}${"~".repeat(Math.ceil(message.length * 0.4))}⟧`;
}

const ACCENTS: Record<string, string> = Object.fromEntries(
  [..."aceinorstuyACEINORSTUY"].map((c, i) => [c, "áçéíñóŕšţúýÁÇÉÍÑÓŔŠŢÚÝ"[i]]),
);
const accent = (s: string) => s.replace(/[aceinorstuyACEINORSTUY]/g, (c) => ACCENTS[c]);

/** Render a message: literal text goes through `literal`, placeholders are filled from vars. */
function render(message: string, vars: Vars, literal: (s: string) => string, hash?: string): string {
  let out = "";
  let i = 0;
  while (i < message.length) {
    const open = message.indexOf("{", i);
    const text = message.slice(i, open === -1 ? undefined : open);
    out += literal(hash === undefined ? text : text.replaceAll("#", hash));
    if (open === -1) break;
    const close = matching(message, open);
    out += placeholder(message.slice(open + 1, close), vars, literal);
    i = close + 1;
  }
  return out;
}

function matching(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}" && --depth === 0) return i;
  }
  throw new Error(`unbalanced braces in message: ${s}`);
}

function placeholder(body: string, vars: Vars, literal: (s: string) => string): string {
  const [name, kind] = body.split(",", 2).map((s) => s.trim());
  const value = vars[name];
  if (kind !== "plural") return typeof value === "number" ? formatNumber(value) : String(value ?? `{${name}}`);
  const n = Number(value);
  const options = body.slice(body.indexOf(",", body.indexOf(",") + 1) + 1);
  const cases = new Map<string, string>();
  for (let i = 0; i < options.length; ) {
    const open = options.indexOf("{", i);
    if (open === -1) break;
    const close = matching(options, open);
    cases.set(options.slice(i, open).trim(), options.slice(open + 1, close));
    i = close + 1;
  }
  const chosen = cases.get(`=${n}`) ?? cases.get(new Intl.PluralRules(formatLocale()).select(n)) ?? cases.get("other") ?? "";
  return render(chosen, vars, literal, formatNumber(n));
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat(formatLocale()).format(n);
}
