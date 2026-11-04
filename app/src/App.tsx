import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { BareSpecimen, CodexPage } from "./codex/CodexPage";
import { neighbours } from "./codex/nav";
import { turnDirection, turnPage } from "./codex/pageTurn";
import { TeacherSlips } from "./codex/TeacherSlips";
import type { CodexIndex, Entry } from "./content/schema";
import { loadEntry, loadIndex } from "./content/load";
import { currentLang, initI18n, t } from "./i18n";
import { negotiate } from "./i18n/negotiate";
import { createCodexStore, type CodexStore, type Look } from "./state/codex";
import { entryHref, params, readParams, type Params } from "./state/params";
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
 * Boot: read the codex index, pick the entry (query > hash > first available),
 * restore the shared view from the hash, and render the page. Nothing here knows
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
  const entryId = requested && openable(index).includes(requested) ? requested : available[0];
  const entry = await loadEntry(entryId, lang);
  document.title = t("app.title", { title: entry.title });
  return { store: openStore(index, entry, hash, params) };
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
 * Links to other entries (previous/next, Contents, related entries) and the browser's back and
 * forward open the entry in place: its page and specimen load while the old page stays up, then
 * the leaf turns (codex/pageTurn.ts). A link that changes anything else (the language) reloads.
 * The pages before and after are fetched once this one is drawn, and any entry link as soon as
 * the pointer or focus reaches it, so a turn rarely waits for the network.
 */
function useEntryTurns(store: CodexStore | undefined, show: (next: CodexStore) => void) {
  const seq = useRef(0);
  useEffect(() => {
    if (!store || !params.ui) return;
    const prefetch = (id: string) => {
      const { index, progress } = store.getState();
      if (openable(index).includes(id)) fetchPage(index, id, progress.settings.second).catch(() => undefined);
    };
    const open = async (id: string, push: string | null) => {
      const token = ++seq.current;
      const { index, entry: from, look, progress } = store.getState();
      try {
        const { entry, alt } = await fetchPage(index, id, progress.settings.second);
        if (token !== seq.current) return; // another page was asked for meanwhile
        const next = openStore(index, entry, push === null ? parseHash() : {}, {}, look);
        if (alt) next.setState({ alt });
        for (const d of document.querySelectorAll("dialog[open]")) (d as HTMLDialogElement).close();
        const pager = document.activeElement?.closest(".pager-link")?.getAttribute("data-action");
        await turnPage(turnDirection(index, from.id, id), () => {
          if (push !== null) history.pushState(null, "", push);
          flushSync(() => show(next));
          document.title = t("app.title", { title: entry.title });
          // Paging with the keyboard keeps focus on the pager.
          if (pager) {
            const again = document.querySelector<HTMLElement>(`.pager-link[data-action="${pager}"][href]`);
            (again ?? document.querySelector<HTMLElement>(".pager-link[href]"))?.focus();
          }
        });
      } catch {
        if (push !== null) window.location.assign(push);
        else window.location.reload();
      }
    };

    /** The entry an in-place link leads to, or null for any other link. */
    const entryLink = (target: EventTarget | null): { id: string; href: string } | null => {
      const a = target instanceof Element ? target.closest("a[href]") : null;
      if (!(a instanceof HTMLAnchorElement) || (a.target && a.target !== "_self") || a.hasAttribute("download")) return null;
      const url = new URL(a.href);
      const id = url.searchParams.get("entry");
      if (url.origin !== location.origin || url.pathname !== location.pathname || !id) return null;
      if (url.search !== entryHref(id) || !openable(store.getState().index).includes(id)) return null;
      return { id, href: url.pathname + url.search + url.hash };
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = entryLink(e.target);
      if (!link) return;
      e.preventDefault();
      if (link.id !== store.getState().entry.id) void open(link.id, link.href);
    };
    const onIntent = (e: Event) => {
      const link = entryLink(e.target);
      if (link && link.id !== store.getState().entry.id) prefetch(link.id);
    };
    const onPop = () => {
      const id = readParams().entry ?? parseHash().entry;
      if (id && id !== store.getState().entry.id && openable(store.getState().index).includes(id)) void open(id, null);
    };
    // Once this page is drawn and the browser is idle, fetch the pages on either side.
    let idle = 0;
    const waitDrawn = window.setInterval(() => {
      if (document.body.dataset.ready !== "1") return;
      window.clearInterval(waitDrawn);
      const later = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 200));
      idle = later(() => {
        const { prev, next } = neighbours(store.getState().index, store.getState().entry.id);
        for (const e of [next, prev]) if (e) prefetch(e.id);
      });
    }, 250);
    document.addEventListener("click", onClick);
    document.addEventListener("pointerover", onIntent);
    document.addEventListener("focusin", onIntent);
    window.addEventListener("popstate", onPop);
    return () => {
      window.clearInterval(waitDrawn);
      (window.cancelIdleCallback ?? window.clearTimeout)(idle);
      document.removeEventListener("click", onClick);
      document.removeEventListener("pointerover", onIntent);
      document.removeEventListener("focusin", onIntent);
      window.removeEventListener("popstate", onPop);
    };
  }, [store, show]);
}

export function App() {
  const [state, setState] = useState<{ store?: CodexStore; index?: CodexIndex; error?: string }>({});
  useEffect(() => {
    boot()
      .then((booted) => setState(booted))
      .catch((e: unknown) => setState({ error: String(e) }));
  }, []);
  const store = state.store;
  useEffect(() => {
    if (!store) return;
    (window.__atlas ??= {}).store = store;
    if (params.ui) return syncHash(store);
  }, [store]);
  useEntryTurns(store, useCallback((next: CodexStore) => setState({ store: next }), []));
  if (state.error) return <div className="error">{t("app.error", { error: state.error })}</div>;
  if (state.index && !state.store) return <TeacherSlips index={state.index} />;
  if (!store) return <div className="loading">{t("app.loading")}</div>;
  // Keyed by entry: another entry is a fresh page (its own specimen, scroll and sheet).
  const id = store.getState().entry.id;
  return params.ui ? <CodexPage key={id} store={store} /> : <BareSpecimen store={store} />;
}
