import { useEffect, useState } from "react";
import { loadEntry } from "../content/load";
import { currentLang, t } from "../i18n";
import type { CodexStore } from "../state/codex";
import { useMolecule } from "../useMolecule";
import { Ledger } from "./Ledger";
import { Specimen } from "./Specimen";
import { ControlsDock, CutBar, FoundNote, OrbitStrip } from "./SpecimenChrome";
import { Tips } from "./Tip";
import { TopBar } from "./TopBar";

const KEY_TURN: Record<string, [number, number]> = {
  ArrowLeft: [-15, 0],
  ArrowRight: [15, 0],
  ArrowUp: [0, 10],
  ArrowDown: [0, -10],
};

function usePackMolecule(store: CodexStore) {
  const variant = store((s) => s.variant);
  const entry = store((s) => s.entry);
  const pack = entry.variants.find((v) => v.id === variant)?.pack ?? entry.variants[0].pack;
  return useMolecule(pack);
}

/** Bilingual mode: fetch this entry in the learner's second language, if they chose one. */
function useSecondLanguage(store: CodexStore) {
  const second = store((s) => s.progress.settings.second);
  const offered = store((s) => s.index.locales.some((l) => l.id === second));
  const id = store((s) => s.entry.id);
  const setAlt = store((s) => s.setAlt);
  useEffect(() => {
    if (!second || !offered || second === currentLang()) return setAlt(null);
    let live = true;
    loadEntry(id, second)
      .then((alt) => live && setAlt(alt))
      .catch(() => live && setAlt(null));
    return () => {
      live = false;
    };
  }, [second, offered, id, setAlt]);
}

/** A codex entry as a two-page spread: ledger on the left, living specimen on the right. */
export function CodexPage({ store }: { store: CodexStore }) {
  const { molecule, error } = usePackMolecule(store);
  useSecondLanguage(store);
  const [sheetOpen, setSheetOpen] = useState(false);
  const turn = store((s) => s.turn);
  const select = store((s) => s.select);
  useEffect(() => {
    // Escape lets go of the selected part, wherever focus is (inside a dialog it closes the dialog instead;
    // an open menu stops the key itself).
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && !(e.target instanceof Element && e.target.closest("dialog")) && select(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [select]);
  return (
    <div className="codex">
      <TopBar store={store} />
      <main className="spread">
        <section className={`page page-left${sheetOpen ? " open" : ""}`} aria-label={t("page.ledger")}>
          <button className="sheet-handle" onClick={() => setSheetOpen((o) => !o)} aria-expanded={sheetOpen}>
            <span className="sr">{t(sheetOpen ? "page.notesCollapse" : "page.notesExpand")}</span>
          </button>
          <Ledger store={store} molecule={molecule} />
        </section>
        <section
          className="page page-right"
          aria-label={t("page.specimen")}
          tabIndex={0}
          onKeyDown={(e) => {
            const d = KEY_TURN[e.key];
            if (!d || e.target !== e.currentTarget) return;
            e.preventDefault();
            turn(d[0], d[1]);
          }}
        >
          {molecule ? (
            <Specimen
              store={store}
              molecule={molecule}
              overlay={
                <>
                  <CutBar store={store} molecule={molecule} />
                  <FoundNote store={store} />
                </>
              }
            >
              <ControlsDock store={store} molecule={molecule} />
              <OrbitStrip store={store} molecule={molecule} />
            </Specimen>
          ) : (
            <div className="loading">{error ? t("page.specimenError", { error }) : t("page.specimenLoading")}</div>
          )}
        </section>
      </main>
      <Tips />
    </div>
  );
}

/** ?ui=0: the specimen alone, full window (used by the fidelity tests). */
export function BareSpecimen({ store }: { store: CodexStore }) {
  const { molecule, error } = usePackMolecule(store);
  if (error) return <div className="error">{error}</div>;
  return <div className="bare">{molecule && <Specimen store={store} molecule={molecule} />}</div>;
}

