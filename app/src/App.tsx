import { useEffect, useState } from "react";
import { BareSpecimen, CodexPage } from "./codex/CodexPage";
import { TeacherSlips } from "./codex/TeacherSlips";
import type { CodexIndex } from "./content/schema";
import { loadEntry, loadIndex } from "./content/load";
import { initI18n, t } from "./i18n";
import { negotiate } from "./i18n/negotiate";
import { createCodexStore, type CodexStore } from "./state/codex";
import { params } from "./state/params";
import { parseHash, syncHash } from "./state/urlHash";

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
  const known = params.draft ? index.entries.map((e) => e.id) : available;
  const entryId = requested && known.includes(requested) ? requested : available[0];
  const entry = await loadEntry(entryId, lang);
  document.title = t("app.title", { title: entry.title });

  const fromHash = hash.entry === undefined || hash.entry === entryId ? hash : {};
  const variant = params.variant ?? fromHash.variant;
  const view = params.view ?? fromHash.view;
  const store = createCodexStore(
    index,
    entry,
    {
      variant: entry.variants.some((v) => v.id === variant) ? variant : undefined,
      view: view ?? undefined,
      lod: params.lod ?? fromHash.lod,
      stop: params.stop ?? fromHash.stop,
      // ?stop= opens that stop; the hash may hold the lesson's beginning or recap instead.
      phase: params.stop !== null ? "tour" : fromHash.phase,
      cam: params.view ? null : (fromHash.cam ?? null),
      // A cut faces the camera it was made from, so it goes wherever that camera goes.
      cut: params.view ? null : (fromHash.cut ?? null),
      look: fromHash.look,
      reviewing: params.review,
    },
    params.persist,
  );
  if (fromHash.selected && entry.parts.some((p) => p.id === fromHash.selected)) {
    store.setState({ selected: fromHash.selected });
  }
  if (params.ui) syncHash(store);
  (window.__atlas ??= {}).store = store;
  return { store };
}

export function App() {
  const [state, setState] = useState<{ store?: CodexStore; index?: CodexIndex; error?: string }>({});
  useEffect(() => {
    boot()
      .then((booted) => setState(booted))
      .catch((e: unknown) => setState({ error: String(e) }));
  }, []);
  if (state.error) return <div className="error">{t("app.error", { error: state.error })}</div>;
  if (state.index && !state.store) return <TeacherSlips index={state.index} />;
  if (!state.store) return <div className="loading">{t("app.loading")}</div>;
  return params.ui ? <CodexPage store={state.store} /> : <BareSpecimen store={state.store} />;
}
