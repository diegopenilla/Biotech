import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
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

/** How far the handle must travel before a press counts as a drag, not a tap, px. */
const DRAG_SLOP = 6;

/**
 * Phones: the notes are a bottom sheet, opened and closed by its handle. A tap (or Enter) toggles
 * it; a drag moves it with the finger and settles open or closed, whichever is nearer or the way
 * it was flung. A second finger is ignored; a drag the browser takes back (pointercancel), lost
 * capture or the window losing focus puts the sheet back where it was, and the next drag works.
 */
function useSheetDrag(open: boolean, setOpen: (open: boolean) => void) {
  const sheet = useRef<HTMLElement>(null);
  const drag = useRef<{ id: number; y0: number; h0: number; lo: number; hi: number; y: number; t: number; v: number; moved: boolean } | null>(null);
  const swallowUntil = useRef(0);
  const release = () => {
    const el = sheet.current;
    drag.current = null;
    if (!el) return;
    el.style.removeProperty("height");
    el.removeAttribute("data-dragging");
  };
  useEffect(() => {
    // Switching away mid-drag (a call, another app) leaves no sheet stuck under a finger that is gone.
    const cancel = () => drag.current && release();
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, []);
  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const el = sheet.current;
    if (drag.current || !el || (e.pointerType === "mouse" && e.button !== 0)) return;
    // The sheet's two resting heights, read from the stylesheet (codex.css), so the drag stays between them.
    const h0 = el.getBoundingClientRect().height;
    const style = getComputedStyle(el);
    // Registered as lengths (@property), so they compute to px; where they can't, the handle only taps.
    const px = (name: string) => {
      const v = style.getPropertyValue(name).trim();
      return (v.endsWith("px") && parseFloat(v)) || h0;
    };
    const lo = px("--sheet-closed");
    const hi = px("--sheet-open");
    drag.current = { id: e.pointerId, y0: e.clientY, h0, lo: Math.min(lo, hi), hi: Math.max(lo, hi), y: e.clientY, t: e.timeStamp, v: 0, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    const el = sheet.current;
    if (!d || !el || e.pointerId !== d.id) return;
    const dy = e.clientY - d.y0;
    if (!d.moved && Math.abs(dy) < DRAG_SLOP) return;
    d.moved = true;
    const dt = Math.max(1, e.timeStamp - d.t);
    d.v = (e.clientY - d.y) / dt; // px per ms, down is positive
    d.y = e.clientY;
    d.t = e.timeStamp;
    el.setAttribute("data-dragging", "");
    el.style.height = `${Math.min(d.hi, Math.max(d.lo, d.h0 - dy))}px`;
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    if (d.moved) {
      // A drag never doubles as a tap: a click that follows it at once is not a toggle.
      swallowUntil.current = e.timeStamp + 400;
      const h = d.h0 - (e.clientY - d.y0);
      const flung = Math.abs(d.v) > 0.5;
      setOpen(flung ? d.v < 0 : h > (d.lo + d.hi) / 2);
    }
    release();
  };
  const onClick = (e: ReactMouseEvent) => {
    if (e.timeStamp < swallowUntil.current) return;
    setOpen(!open);
  };
  return {
    sheet,
    handle: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: () => drag.current && release(),
      onLostPointerCapture: (e: ReactPointerEvent<HTMLButtonElement>) => drag.current?.id === e.pointerId && release(),
      onClick,
    },
  };
}

/** A codex entry as a two-page spread: ledger on the left, living specimen on the right. */
export function CodexPage({ store }: { store: CodexStore }) {
  const pack = usePackMolecule(store);
  const molecule = pack.molecule;
  useSecondLanguage(store);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { sheet, handle } = useSheetDrag(sheetOpen, setSheetOpen);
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
        <section ref={sheet} className={`page page-left${sheetOpen ? " open" : ""}`} aria-label={t("page.ledger")}>
          <button className="sheet-handle" {...handle} aria-expanded={sheetOpen}>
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

