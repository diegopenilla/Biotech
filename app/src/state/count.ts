/**
 * The site's one usage signal: how often each page is shown, counted by this site itself.
 *
 * Each page the app shows (setCanonical in ./head.ts) sends one POST /hit to this origin, which worker/index.js turns
 * into +1 on that day's count for that page. It carries the page's address as the sitemap spells it (no query, no
 * hash) and where the visit came from: the referring site's host for the first page, "app" for a page turned inside
 * the app. No identifier, no cookie, nothing stored on the device, nothing to another origin.
 *
 * Nothing is sent when the browser asks for privacy (Global Privacy Control, Do Not Track) or is driven by automation
 * (navigator.webdriver: crawlers that run script, and the tests, which switch it on where they check the counter).
 * The privacy notice (site/words.mjs, "What we count") says exactly this: change both together.
 */
let last: string | null = null;
let first = true;

export function countPage(path: string) {
  if (path === last) return; // the same page settled twice (the boot, an older link moving to its address)
  last = path;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (nav.webdriver || nav.globalPrivacyControl || nav.doNotTrack === "1") return;
  let from = "app";
  if (first) {
    first = false;
    from = "";
    try {
      if (document.referrer) from = new URL(document.referrer).hostname;
    } catch {
      // an unreadable referrer counts as none
    }
  }
  fetch("/hit", { method: "POST", body: JSON.stringify({ p: path, f: from }), keepalive: true, credentials: "omit" }).catch(() => undefined);
}
