import { useEffect, useState } from "react";
import { loadEntry } from "../content/load";
import { currentLang, t } from "../i18n";
import { formatPercent } from "../i18n/format";
import type { CodexStore } from "../state/codex";
import { useMolecule, type MoleculeState } from "../useMolecule";
import { InkPlate, InkSpecimen, SpecimenBoundary, useThumbnail } from "./InkPlate";
import { Ledger } from "./Ledger";
import { Specimen } from "./Specimen";
import { SequenceTrack } from "./SequenceTrack";
import { ControlsDock, CutBar, FoundNote, OrbitStrip } from "./SpecimenChrome";
import { Tips } from "./Tip";
import { SkipLinks, TopBar } from "./TopBar";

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

/**
 * At the foot of the stage while a drawn model is still loading: its atoms (residue beads stand
 * in), or another form of it (the one before stays up). Says so calmly if they don't arrive.
 */
function InkingNote({ state }: { state: MoleculeState }) {
  const { molecule, error, progress, retry } = state;
  if (error) {
    return (
      <p className="inking" role="status">
        {t(molecule?.partial ? "page.atomsError" : "page.specimenError")}
        <button className="retry" data-action="retry" onClick={retry}>
          {t("app.retry")}
        </button>
      </p>
    );
  }
  if (progress === null) return null;
  return (
    <p className="inking" role="status">
      {t(molecule?.partial ? "page.atomsLoading" : "page.specimenLoading")}
      {progress > 0 && <span className="pct" aria-hidden>{formatPercent(progress)}</span>}
    </p>
  );
}

/**
 * The right-hand page: the living specimen, or while its pack loads the entry's ink drawing in
 * the same place (the dock and the turnaround strip already at their heights, so nothing jumps),
 * or, where the browser cannot draw in 3D, the ink drawings with the turnaround to page through.
 */
function SpecimenPage({ store, state }: { store: CodexStore; state: MoleculeState }) {
  const { molecule, error, progress, retry } = state;
  const thumbnail = useThumbnail(store);
  if (!molecule) {
    return (
      <div className="specimen waiting">
        <div className="specimen-stage">
          <InkPlate
            src={thumbnail}
            caption={t(error ? "page.specimenError" : "page.specimenLoading")}
            progress={error ? null : progress}
            pulse={!error}
            retry={error ? retry : undefined}
          />
          <div inert>
            <ControlsDock store={store} molecule={null} />
          </div>
        </div>
        <div className="orbit-strip" aria-hidden />
      </div>
    );
  }
  const inkOnly = (
    <InkSpecimen store={store} molecule={molecule}>
      <SequenceTrack store={store} molecule={molecule} />
      <OrbitStrip store={store} molecule={molecule} />
    </InkSpecimen>
  );
  if (!molecule.lods.length) return inkOnly;
  return (
    <SpecimenBoundary fallback={inkOnly}>
      <Specimen
        store={store}
        molecule={molecule}
        plate={<InkPlate src={thumbnail} caption={t("page.specimenLoading")} pulse />}
        overlay={
          <>
            <CutBar store={store} molecule={molecule} />
            <InkingNote state={state} />
            <FoundNote store={store} />
          </>
        }
      >
        <ControlsDock store={store} molecule={molecule} />
        <SequenceTrack store={store} molecule={molecule} />
        <OrbitStrip store={store} molecule={molecule} />
      </Specimen>
    </SpecimenBoundary>
  );
}

/** A codex entry as a two-page spread: ledger on the left, living specimen on the right. */
export function CodexPage({ store }: { store: CodexStore }) {
  const pack = usePackMolecule(store);
  const molecule = pack.molecule;
  useSecondLanguage(store);
  const [sheetOpen, setSheetOpen] = useState(false);
  const turn = store((s) => s.turn);
  const select = store((s) => s.select);
  const selectCodon = store((s) => s.selectCodon);
  useEffect(() => {
    // Escape lets go of the selected part, wherever focus is (inside a dialog it closes the dialog instead;
    // an open menu stops the key itself).
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && !(e.target instanceof Element && e.target.closest("dialog")) && (select(null), selectCodon(null));
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [select, selectCodon]);
  return (
    <div className="codex">
      <SkipLinks store={store} />
      <TopBar store={store} />
      <main className="spread">
        <section className={`page page-left${sheetOpen ? " open" : ""}`} aria-label={t("page.ledger")}>
          <button className="sheet-handle" onClick={() => setSheetOpen((o) => !o)} aria-expanded={sheetOpen}>
            <span className="sr">{t(sheetOpen ? "page.notesCollapse" : "page.notesExpand")}</span>
          </button>
          <Ledger store={store} molecule={molecule} />
        </section>
        <section
          id="specimen"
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
          <SpecimenPage store={store} state={pack} />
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
  if (molecule && !molecule.lods.length) return <div className="error">{t("page.noWebgl")}</div>;
  return (
    <div className="bare">
      {molecule && (
        <SpecimenBoundary fallback={<div className="error">{t("page.noWebgl")}</div>}>
          <Specimen store={store} molecule={molecule} />
        </SpecimenBoundary>
      )}
    </div>
  );
}

