import { useEffect, useId, useRef, useState } from "react";
import { asset } from "../content/load";
import { t } from "../i18n";
import { formatNumber, formatPercent } from "../i18n/format";
import { CUT_MAX, CUT_START, cutAt, cutDepth } from "../render/cut";
import { isAtBaseline, LOOKS, type CodexStore } from "../state/codex";
import type { Molecule } from "../useMolecule";
import { viewDirection } from "../views";
import { CheckIcon, CutIcon, HeadsetIcon, IllustrationIcon, KeyIcon, LinkIcon, ResetIcon, ShadedIcon } from "./icons";
import { xrStore } from "./Specimen";

const LOOK_NAMES = { shaded: "dock.shaded", illustration: "dock.illustration" } as const;
const LOOK_ICONS = { shaded: ShadedIcon, illustration: IllustrationIcon } as const;
/** The turnaround shows a study every quarter turn (the packs draw one every 45°). */
const STUDY_STEP = 90;

/** Leonardo's turnaround: ink studies of the same model; each one is a camera preset. */
export function OrbitStrip({ store, molecule }: { store: CodexStore; molecule: Molecule }) {
  const view = store((s) => s.view);
  const setView = store((s) => s.setView);
  const names = new Map(store((s) => s.entry.views).map((v) => [v.id, v.label]));
  const meta = molecule.meta;
  const studies = [
    ...meta.views.map((v) => ({ id: v.id, label: names.get(v.id) ?? v.id, ink: v.ink })),
    ...meta.orbit
      .slice(1)
      .filter((v) => v.angle % STUDY_STEP === 0)
      .map((v) => ({ id: v.id, label: t("studies.angle", { angle: formatNumber(v.angle) }), ink: v.ink })),
  ];
  // The row fades out at an edge with more studies beyond it, instead of cutting one in half.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const edges = () => {
      const start = Math.abs(el.scrollLeft); // negative in right-to-left pages
      el.toggleAttribute("data-more-start", start > 1);
      el.toggleAttribute("data-more-end", start + el.clientWidth < el.scrollWidth - 1);
    };
    edges();
    el.addEventListener("scroll", edges, { passive: true });
    const ro = new ResizeObserver(edges);
    ro.observe(el);
    for (const study of el.children) ro.observe(study);
    return () => {
      el.removeEventListener("scroll", edges);
      ro.disconnect();
    };
  }, [studies.length]);
  return (
    <nav className="orbit-strip" aria-label={t("studies.label")}>
      <div className="studies" ref={row}>
        {studies.map((s) => (
          <button
            key={s.id}
            className={`study${s.id === view ? " active" : ""}`}
            data-view={s.id}
            onClick={() => setView(s.id)}
            aria-pressed={s.id === view}
          >
            <img src={asset(molecule.path + s.ink)} alt="" draggable={false} />
            <span>{s.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}

/**
 * What each colour means, with the parts each one paints. A row whose colour is one part's
 * lights that part on the model while pointed at or focused, as its label does; a click selects it.
 */
function ColourKey({ store, molecule }: { store: CodexStore; molecule: Molecule | null }) {
  const palette = store((s) => s.index.palette);
  const lit = store((s) => s.hovered ?? s.selected);
  const selected = store((s) => s.selected);
  const { hover, toggle } = store.getState();
  const id = useId();
  const parts = molecule?.meta.parts.filter((p) => p.atoms > 0) ?? [];
  const rows = (molecule?.meta.roles ?? []).map((role) => {
    const painted = parts.filter((p) => p.roles?.includes(role));
    return { role, part: painted.length === 1 ? painted[0].id : null };
  });
  // Closing the key lets go of a part one of its rows was lighting.
  useEffect(
    () => () => {
      const s = store.getState();
      if (s.hovered && rows.some((r) => r.part === s.hovered)) s.hover(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on close only
    [],
  );
  return (
    <div className="key" role="group" aria-labelledby={id}>
      <p className="key-heading" id={id}>
        {t("dock.colourKey")}
      </p>
      <ul>
        {rows.map(({ role, part }) => {
          const swatch = <span className="swatch" style={{ background: palette.colors[role] }} aria-hidden />;
          return (
            <li key={role}>
              {part ? (
                <button
                  className={`key-row${lit === part ? " lit" : ""}`}
                  data-part={part}
                  aria-pressed={selected === part}
                  onMouseEnter={() => hover(part)}
                  onMouseLeave={() => hover(null)}
                  onFocus={() => hover(part)}
                  onBlur={() => hover(null)}
                  onClick={() => toggle(part)}
                >
                  {swatch}
                  {palette.labels[role]}
                </button>
              ) : (
                <span className="key-row">
                  {swatch}
                  {palette.labels[role]}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * The specimen's controls, in one quiet row over the drawing: what is shown on the left
 * (organism or state, atoms or residues, shaded or illustration), tools on the right (reset
 * view, cut, colour key, copy link, VR). The row lets clicks through to the model between its groups.
 */
export function ControlsDock({ store, molecule }: { store: CodexStore; molecule: Molecule | null }) {
  const entry = store((s) => s.entry);
  const variant = store((s) => s.variant);
  const lod = store((s) => s.lod);
  const look = store((s) => s.look);
  const cutOn = store((s) => s.cut !== null);
  const keyOpen = store((s) => s.keyOpen);
  const { setVariant, setLod, setLook, toggleKey } = store.getState();
  // Variants of one organism are its forms (states, conformations); otherwise they are organisms.
  const oneOrganism = entry.variants.every((v) => v.organism === entry.variants[0].organism);
  const toggleCut = () => {
    const s = store.getState();
    if (s.cut || !molecule) return s.setCut(null);
    // Perpendicular to the current view, halfway in: the first press already shows the inside.
    const n = viewDirection(molecule.meta, s.view, s.cam).toArray();
    s.setCut(cutAt(molecule.lods[0], n, CUT_START));
  };
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt(t("dock.copyPrompt"), window.location.href);
    }
  };
  const copyLabel = t(copied ? "dock.copied" : "dock.copy");
  return (
    <div className="dock">
      <div className="dock-view">
        {entry.variants.length > 1 && (
          <div className="seg" role="radiogroup" aria-label={t(oneOrganism ? "dock.form" : "dock.organism")}>
            {entry.variants.map((v) => (
              <button key={v.id} role="radio" aria-checked={v.id === variant} onClick={() => setVariant(v.id)}>
                {v.label}
              </button>
            ))}
          </div>
        )}
        <div className="seg" role="radiogroup" aria-label={t("dock.detail")}>
          <button role="radio" aria-checked={lod === 0} onClick={() => setLod(0)} title={t("dock.atomsHint")}>
            {t("dock.atoms")}
          </button>
          <button role="radio" aria-checked={lod === 1} onClick={() => setLod(1)} title={t("dock.residuesHint")}>
            {t("dock.residues")}
          </button>
        </div>
        <div className="seg seg-icons" role="radiogroup" aria-label={t("dock.style")}>
          {LOOKS.map((l) => {
            const Icon = LOOK_ICONS[l];
            return (
              <button
                key={l}
                role="radio"
                data-look={l}
                aria-checked={look === l}
                onClick={() => setLook(l)}
                aria-label={t(LOOK_NAMES[l])}
                title={t(LOOK_NAMES[l])}
              >
                <Icon />
              </button>
            );
          })}
        </div>
      </div>
      <div className="dock-tools">
        <ResetButton store={store} />
        <button
          className="tool"
          data-action="cut"
          onClick={toggleCut}
          aria-pressed={cutOn}
          aria-label={t("dock.cut")}
          title={t("dock.cutHint")}
        >
          <CutIcon />
        </button>
        <button
          className="tool"
          data-action="key"
          onClick={() => toggleKey()}
          aria-expanded={keyOpen}
          aria-label={t("dock.key")}
          title={t("dock.colourKey")}
        >
          <KeyIcon />
        </button>
        <button className={`tool${copied ? " done" : ""}`} data-action="copy" onClick={copy} aria-label={copyLabel} title={copyLabel}>
          {copied ? <CheckIcon /> : <LinkIcon />}
        </button>
        <button className="tool" data-action="vr" onClick={() => xrStore.enterVR()} aria-label={t("dock.vr")} title={t("dock.vr")}>
          <HeadsetIcon />
        </button>
        <span className="tool-note" role="status">
          {copied ? t("dock.copied") : ""}
        </span>
        {keyOpen && <ColourKey store={store} molecule={molecule} />}
      </div>
    </div>
  );
}

/**
 * The cut's depth, at the foot of the canvas while a cut is on: from nothing cut away (left)
 * to almost everything (right). It is a native range input, so arrow keys, Page Up/Down,
 * Home and End all work; the plane stays perpendicular to the view (Scene re-aims it).
 */
export function CutBar({ store, molecule }: { store: CodexStore; molecule: Molecule }) {
  const cut = store((s) => s.cut);
  const setCut = store((s) => s.setCut);
  if (!cut) return null;
  const pack = molecule.lods[0];
  const percent = Math.round(cutDepth(pack, cut) * 100);
  return (
    <label className="cut-bar" title={t("dock.cutDepth")}>
      <CutIcon />
      <span className="sr">{t("dock.cutDepth")}</span>
      <input
        type="range"
        min={0}
        max={Math.round(CUT_MAX * 100)}
        step={1}
        value={percent}
        aria-valuetext={t("dock.cutValue", { n: percent })}
        onChange={(e) => setCut(cutAt(pack, cut, Number(e.currentTarget.value) / 100))}
      />
      <output aria-hidden>{formatPercent(percent / 100)}</output>
    </label>
  );
}

/** Back to the current tour stop's framing; shown only once the view has changed. */
function ResetButton({ store }: { store: CodexStore }) {
  const changed = store((s) => !isAtBaseline(s));
  const reset = store((s) => s.reset);
  if (!changed) return null;
  return (
    <button className="reset" onClick={reset} title={t("dock.resetView")}>
      <ResetIcon />
      <span className="label">{t("dock.resetView")}</span>
    </button>
  );
}

/** How long the note naming a part just found stays by the specimen, ms. */
const FOUND_MS = 4000;

/**
 * Feedback where the learner is looking: a part found for the first time is named by the
 * specimen, with how many of the entry's labelled parts are found now (counted as the parts
 * list counts them). Read out politely by screen readers; it fades after a few seconds.
 */
export function FoundNote({ store }: { store: CodexStore }) {
  const [note, setNote] = useState<{ text: string; n: number } | null>(null);
  useEffect(() => {
    let timer = 0;
    const unsub = store.subscribe((s, prev) => {
      const found = s.progress.discovered[s.entry.id] ?? [];
      const before = prev.progress.discovered[s.entry.id] ?? [];
      // A discovery of the part just picked (not one from another tab or an imported file).
      if (found.length <= before.length || !s.selected || found[found.length - 1] !== s.selected) return;
      const part = s.entry.parts.find((p) => p.id === s.selected);
      if (!part) return;
      const labelled = s.entry.parts.filter((p) => p.label);
      const text = part.label
        ? t("parts.foundNote", { part: part.name, found: labelled.filter((p) => found.includes(p.id)).length, total: labelled.length })
        : t("parts.foundNoteOne", { part: part.name });
      setNote((n) => ({ text, n: (n?.n ?? 0) + 1 }));
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setNote(null), FOUND_MS);
    });
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
  }, [store]);
  return (
    <p className="found-note" role="status">
      {note && <span key={note.n}>{note.text}</span>}
    </p>
  );
}
