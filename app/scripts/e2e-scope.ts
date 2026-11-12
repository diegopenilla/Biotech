/**
 * Which browser tests a push to main needs, from what changed since the last main commit whose
 * run succeeded. Most of the 70 minutes of the full suite is 3D screenshots of every entry
 * (views.spec), a walk through every entry (nav.spec) and a sweep of every language (i18n.spec):
 * a change to translations, facts or docs cannot break the first two, so it skips them.
 *
 * Safe by default: a changed file this script does not know by name needs the whole suite, and
 * so does anything it cannot work out (no earlier success, a rewritten history, a long diff).
 * A nightly run of the whole suite (ci.yml) is the net under the rules.
 *
 *   node --experimental-strip-types scripts/e2e-scope.ts      (in CI: prints GITHUB_OUTPUT lines)
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

export interface Scope {
  /** "full": every test. "some": only `specs`. "none": no browser test can be affected. */
  mode: "full" | "some" | "none";
  specs: string[];
  /** A test title to leave out of `specs` (Playwright --grep-invert), or "". */
  skip: string;
  reason: string;
}

/** Docs and notes: nothing a browser shows. */
const DOCS = [/\.md$/, /^\.claude\//, /^docs\//, /^LICENSE/, /^\.gitignore$/];

/**
 * Words only: translations, cited facts and the compiled pages made from them. The structure a
 * page is drawn from (recipe.yaml, entry.yaml, codex.yaml, the palette, the packs) is not here,
 * and the pipeline tests keep the compiled JSON equal to its sources, so a compiled page that
 * changed without one of those changing changed only in its words.
 */
const WORDS = [
  /^content\/i18n\/(?!locales\.yaml)/,
  /^content\/entries\/[^/]+\/i18n\//,
  /^content\/facts\//,
  /^content\/glossary\.yaml$/,
  /^app\/public\/codex\//,
];

/** Never skipped (cheap): the schema export, this script's own rules and the privacy guarantee. */
export const ALWAYS = ["e2e/schema.spec.ts", "e2e/scope.spec.ts", "e2e/privacy.spec.ts"];

/**
 * What changed words can break: text that no longer fits (labels, the contents, the lesson, in
 * every language), numbers and sources, the home page. Not the 3D drawing of any entry.
 */
export const WORDS_SPECS = [
  "e2e/i18n.spec.ts",
  "e2e/nav.spec.ts",
  "e2e/lesson.spec.ts",
  "e2e/home.spec.ts",
  "e2e/stats.spec.ts",
  "e2e/strip.spec.ts",
];

/** Nav's walk through every entry (about 9 minutes) depends on the entries, not on their words. */
export const WALK = "previous and next turn through the codex in reading order";

export function scope(files: string[] | null): Scope {
  if (files === null) return { mode: "full", specs: [], skip: "", reason: "the changes could not be worked out" };
  let words = false;
  for (const f of files) {
    if (DOCS.some((r) => r.test(f))) continue;
    if (WORDS.some((r) => r.test(f))) {
      words = true;
      continue;
    }
    return { mode: "full", specs: [], skip: "", reason: `${f} is not words or docs` };
  }
  if (!words) {
    return { mode: "none", specs: [], skip: "", reason: files.length ? "only docs changed" : "nothing changed since the last passing run" };
  }
  return { mode: "some", specs: [...ALWAYS, ...WORDS_SPECS], skip: WALK, reason: "only words changed" };
}

// --- CI: work out the files, then print the choice -------------------------------------------

const MAX_FILES = 250; // GitHub's compare lists at most 300 files; a long diff is not a words change

function gh(...args: string[]): string {
  return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

/** The files changed from the last main commit whose run succeeded to this one, or null if unsure. */
function changedFiles(repo: string, head: string): string[] | null {
  try {
    const last = gh("run", "list", "--workflow", "ci.yml", "--branch", "main", "--status", "success", "--limit", "1",
      "--json", "headSha", "--jq", ".[0].headSha");
    if (!last) return null;
    // Every success validated what changed since the one before it, so the chain covers a push
    // whose run was cancelled by a newer one: its changes are in this diff too.
    const status = gh("api", `repos/${repo}/compare/${last}...${head}`, "--jq", ".status");
    if (status === "identical") return [];
    if (status !== "ahead") return null; // history was rewritten: the diff would miss changes
    const files = gh("api", `repos/${repo}/compare/${last}...${head}`, "--paginate", "--jq", ".files[].filename")
      .split("\n").filter(Boolean);
    return files.length >= MAX_FILES ? null : files;
  } catch {
    return null;
  }
}

function main() {
  const event = process.env.GITHUB_EVENT_NAME ?? "";
  const repo = process.env.GITHUB_REPOSITORY ?? "";
  const head = process.env.GITHUB_SHA ?? "";
  // A nightly or hand-started run is the whole suite: it is what catches anything the rules let by.
  let result: Scope;
  try {
    result =
      event === "schedule" || event === "workflow_dispatch"
        ? { mode: "full", specs: [], skip: "", reason: `${event}: the whole suite` }
        : scope(repo && head ? changedFiles(repo, head) : null);
  } catch (e) {
    result = { mode: "full", specs: [], skip: "", reason: `the rules failed (${e}): the whole suite` };
  }
  console.log(`browser tests: ${result.mode} (${result.reason})`);
  if (result.specs.length) console.log(`  ${result.specs.join(" ")}${result.skip ? `  (not "${result.skip}")` : ""}`);
  const out = process.env.GITHUB_OUTPUT;
  if (out) {
    appendFileSync(out, `mode=${result.mode}\nspecs=${result.specs.join(" ")}\nskip=${result.skip}\n`);
  }
}

if (process.argv[1]?.endsWith("e2e-scope.ts")) main();
