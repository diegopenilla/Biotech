import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Boot } from "./codex/Boot";
import { BareSpecimen, CodexPage } from "./codex/CodexPage";
import { Home } from "./codex/Home";
import { entriesDue } from "./codex/Journal";
import { neighbours } from "./codex/nav";
import { turnDirection, turnPage } from "./codex/pageTurn";
import { TeacherSlips } from "./codex/TeacherSlips";
import type { CodexIndex, Entry } from "./content/schema";
import { loadEntry, loadIndex } from "./content/load";
import { currentLang, initI18n, t } from "./i18n";
import { negotiate } from "./i18n/negotiate";
import { createCodexStore, type CodexStore, type Look } from "./state/codex";
import { setCanonical } from "./state/head";
import { entryHref, homeHref, pageHref, params, readParams, type Params } from "./state/params";
import { readProgress } from "./state/progress";
import { parseHash, syncHash, type HashState } from "./state/urlHash";
import { preloadMolecule } from "./useMolecule";

type ViewFlags = Partial<Pick<Params, "variant" | "view" | "lod" | "stop" | "review">>;

/**
 * A store for one entry, restoring the view its link carries: query flags first, then the
 * hash (only if the hash is about this entry), then `look`, the drawing style kept from the
 * page before.
 */
function openStore(index: CodexIndex, entry: Entry, hash: HashState, q: ViewFlags, look?: Look): CodexStore {
  const fromHash = hash.entry === undefined || hash.entry === entry.id ? hash : {};
  const variant = q.variant ?? fromHash.variant;
  const view = q.view ?? fromHash.view;
  const store = createCodexStore(
    index,
    entry,
    {
      variant: entry.variants.some((v) => v.id === variant) ? variant : undefined,
      view: view ?? undefined,
      lod: q.lod ?? fromHash.lod,
      stop: q.stop ?? fromHash.stop,
      // ?stop= opens that stop; the hash may hold the lesson's beginning or recap instead.
      phase: q.stop != null ? "tour" : fromHash.phase,
      cam: q.view ? null : (fromHash.cam ?? null),
      // A cut faces the camera it was made from, so it goes wherever that camera goes.
      cut: q.view ? null : (fromHash.cut ?? null),
      look: fromHash.look ?? look,
      reviewing: q.review ?? false,
    },
    params.persist,
  );
  if (fromHash.selected && entry.parts.some((p) => p.id === fromHash.selected)) {
    store.setState({ selected: fromHash.selected });
  }
  return store;
}

/** The entries this session may open: the drawn ones, or every one while previewing drafts. */
const openable = (index: CodexIndex) =>
  index.entries.filter((e) => params.draft || e.status === "available").map((e) => e.id);

/**
 * Spell the address bar as the page's own address (/<entry>, /<lang>/<entry>), keeping the flags and the hash: an
 * older ?entry=<id>&lang=<lang> link, a link whose hash names the entry, and a page shown in the browser's language
 * rather than the one its path names all end up at the address the site lists for that page.
 */
function settleAddress(entry: string | null) {
  const want = pageHref(entry, new URLSearchParams(location.search));
  if (want !== location.pathname + location.search) history.replaceState(history.state, "", want + location.hash);
}

/**
 * Boot: read the codex index, pick the entry (query > hash), restore the shared view from
 * the hash, and render its page; with no entry asked for, the home page. Nothing here knows
 * which molecule it is showing: every entry is data under public/codex and public/packs.
 */
async function boot(): Promise<{ store?: CodexStore; index?: CodexIndex }> {
  const locale = negotiate(params.lang, navigator.languages ?? [navigator.language]);
  await initI18n(locale.id);
  document.documentElement.lang = locale.id;
  document.documentElement.dir = locale.dir;
  const lang = locale.id;
  const index = await loadIndex(lang);
  if (params.teacher) {
    document.title = t("app.title", { title: t("teacher.title") });
    return { index };
  }
  const hash = parseHash();
  const available = index.entries.filter((e) => e.status === "available").map((e) => e.id);
  const requested = params.entry ?? hash.entry;
  const found = requested && openable(index).includes(requested) ? requested : null;
  // The bare address is the home page (the bare specimen and the journal review still open an entry).
  if (!found && params.ui && !params.review) {
    document.title = t("home.title");
    setCanonical(null);
    settleAddress(null);
    return { index };
  }
  // The review with no entry asked for starts at the first entry with cards due.
  const due = !found && params.review ? entriesDue(index, readProgress(params.persist))[0]?.entry.id : undefined;
  const entry = await loadEntry(found ?? due ?? available[0], lang);
  document.title = t("app.title", { title: entry.title });
  setCanonical(entry.id);
  if (found) settleAddress(found);
  return { index, store: openStore(index, entry, hash, params) };
}

/** An entry's page, its second-language page and its specimen, fetched once per session. */
const fetched = new Map<string, Promise<{ entry: Entry; alt: Entry | null }>>();

function fetchPage(index: CodexIndex, id: string, second: string | undefined) {
  const lang = currentLang();
  const other = second && second !== lang && index.locales.some((l) => l.id === second) ? second : null;
  const key = `${lang}|${other ?? ""}|${id}`;
  let page = fetched.get(key);
  if (!page) {
    page = Promise.all([loadEntry(id, lang), other ? loadEntry(id, other).catch(() => null) : null]).then(
      async ([entry, alt]) => {
        const pack = entry.variants.find((v) => v.id === entry.default_variant)?.pack ?? entry.variants[0].pack;
        await preloadMolecule(pack).catch(() => undefined); // the page shows its own error if it still fails
        return { entry, alt };
      },
    );
    page.catch(() => fetched.get(key) === page && fetched.delete(key));
    fetched.set(key, page);
  }
  return page;
}

/**
 * After a turn, focus goes to the new page's title (as a new step's heading takes it in the
 * lesson), so the keyboard and a screen reader start at the top of the page just opened.
 * The page is not scrolled to it: it opens at its top anyway.
 */
const focusTitle = () => document.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });

/**
 * Links to other entries (previous/next, Contents, related entries, the home page's specimens),
 * links home (the wordmark) and the browser's back and forward open the page in place: an
 * entry's page and specimen load while the old page stays up, then the leaf turns
 * (codex/pageTurn.ts); home turns back. A link that changes anything else (the language)
 * reloads. The pages before and after are fetched once this one is drawn, and any entry link
 * once the pointer rests on it or focus reaches it, so a turn rarely waits for the network.
 */
function useEntryTurns(index: CodexIndex | undefined, store: CodexStore | undefined, show: (next: CodexStore | null) => void) {
  const seq = useRef(0);
  useEffect(() => {
    if (!index || !params.ui || params.teacher) return;
    const here = () => store?.getState().entry.id ?? null;
    const second = () => (store?.getState().progress ?? readProgress(params.persist)).settings.second;
    const prefetch = (id: string) => {
      if (openable(index).includes(id)) fetchPage(index, id, second()).catch(() => undefined);
    };
    const closeDialogs = () => {
      for (const d of document.querySelectorAll("dialog[open]")) (d as HTMLDialogElement).close();
    };
    const open = async (id: string, push: string | null) => {
      const token = ++seq.current;
      const from = store?.getState();
      try {
        const { entry, alt } = await fetchPage(index, id, second());
        if (token !== seq.current) return; // another page was asked for meanwhile
        const next = openStore(index, entry, push === null ? parseHash() : {}, {}, from?.look);
        if (alt) next.setState({ alt });
        closeDialogs();
        const pager = document.activeElement?.closest(".pager-link")?.getAttribute("data-action");
        await turnPage(from ? turnDirection(index, from.entry.id, id) : "next", () => {
          if (push !== null) history.pushState(null, "", push);
          flushSync(() => show(next));
          document.title = t("app.title", { title: entry.title });
          setCanonical(entry.id);
          // Paging with the keyboard keeps focus on the pager.
          if (pager) {
            const again = document.querySelector<HTMLElement>(`.pager-link[data-action="${pager}"][href]`);
            (again ?? document.querySelector<HTMLElement>(".pager-link[href]"))?.focus();
          } else focusTitle();
        });
      } catch {
        if (push !== null) window.location.assign(push);
        else window.location.reload();
      }
    };
    const goHome = (push: string | null) => {
      ++seq.current;
      closeDialogs();
      void turnPage("prev", () => {
        if (push !== null) history.pushState(null, "", push);
        flushSync(() => show(null));
        document.title = t("home.title");
        setCanonical(null);
        focusTitle();
      });
    };

    /** Where an in-place link leads (an entry, or home when `id` is null), or null for any other link. */
    const pageLink = (target: EventTarget | null): { id: string | null; href: string } | null => {
      const a = target instanceof Element ? target.closest("a[href]") : null;
      if (!(a instanceof HTMLAnchorElement) || (a.target && a.target !== "_self") || a.hasAttribute("download")) return null;
      const url = new URL(a.href);
      if (url.origin !== location.origin) return null;
      const id = readParams(url.search, url.pathname).entry;
      const page = url.pathname + url.search;
      const href = page + url.hash;
      if (!id) return page === homeHref() ? { id: null, href } : null;
      if (page !== entryHref(id) || !openable(index).includes(id)) return null;
      return { id, href };
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = pageLink(e.target);
      if (!link) return;
      e.preventDefault();
      if (link.id === null) {
        if (here() !== null) goHome(link.href);
      } else if (link.id !== here()) void open(link.id, link.href);
    };
    // A pointer only passing over a link (sweeping across the home page's cabinet) fetches nothing.
    let resting = 0;
    const onPointer = (e: Event) => {
      window.clearTimeout(resting);
      const link = pageLink(e.target);
      if (!link?.id || link.id === here()) return;
      const id = link.id;
      resting = window.setTimeout(() => prefetch(id), 150);
    };
    const onFocus = (e: Event) => {
      const link = pageLink(e.target);
      if (link?.id && link.id !== here()) prefetch(link.id);
    };
    const onPop = () => {
      const id = readParams().entry ?? parseHash().entry;
      if (!id) {
        if (here() !== null) goHome(null);
      } else if (id !== here() && openable(index).includes(id)) void open(id, null);
    };
    // Once this page is drawn and the browser is idle, fetch the pages it leads to next.
    let idle = 0;
    const waitDrawn = window.setInterval(() => {
      if (document.body.dataset.ready !== "1") return;
      window.clearInterval(waitDrawn);
      const later = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 200));
      idle = later(() => {
        const id = here();
        if (id === null) {
          const start = document.querySelector<HTMLElement>(".home-start")?.dataset.entry;
          if (start) prefetch(start);
          return;
        }
        const { prev, next } = neighbours(index, id);
        for (const e of [next, prev]) if (e) prefetch(e.id);
      });
    }, 250);
    document.addEventListener("click", onClick);
    document.addEventListener("pointerover", onPointer);
    document.addEventListener("focusin", onFocus);
    window.addEventListener("popstate", onPop);
    return () => {
      window.clearInterval(waitDrawn);
      window.clearTimeout(resting);
      (window.cancelIdleCallback ?? window.clearTimeout)(idle);
      document.removeEventListener("click", onClick);
      document.removeEventListener("pointerover", onPointer);
      document.removeEventListener("focusin", onFocus);
      window.removeEventListener("popstate", onPop);
    };
  }, [index, store, show]);
}

export function App() {
  const [state, setState] = useState<{ store?: CodexStore; index?: CodexIndex; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    boot()
      .then((booted) => setState(booted))
      .catch((e: unknown) => {
        console.warn(e); // the page says it calmly; the details are for whoever opens the console
        setState({ error: String(e) });
      });
  }, [attempt]);
  const retry = useCallback(() => {
    setState({});
    setAttempt((a) => a + 1);
  }, []);
  const store = state.store;
  useEffect(() => {
    (window.__atlas ??= {}).store = store;
    if (store && params.ui) return syncHash(store);
  }, [store]);
  const show = useCallback((next: CodexStore | null) => setState((s) => ({ index: s.index, store: next ?? undefined })), []);
  useEntryTurns(state.index, store, show);
  if (state.error) return <Boot retry={retry} />;
  if (state.index && params.teacher) return <TeacherSlips index={state.index} />;
  if (state.index && !store) return <Home index={state.index} />;
  if (!store) return <Boot />;
  // Keyed by entry: another entry is a fresh page (its own specimen, scroll and sheet).
  const id = store.getState().entry.id;
  return params.ui ? <CodexPage key={id} store={store} /> : <BareSpecimen store={store} />;
}
