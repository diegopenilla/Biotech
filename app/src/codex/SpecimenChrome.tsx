import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { asset } from "../content/load";
import { t } from "../i18n";
import { formatNumber, formatPercent } from "../i18n/format";
import { CUT_MAX, CUT_START, cutAt, cutDepth } from "../render/cut";
import { COACH, isAtBaseline, LOOKS, readerOpen, stepIndex, type CodexStore } from "../state/codex";
import { params } from "../state/params";
import type { Molecule } from "../useMolecule";
import { viewDirection } from "../views";
import { CaretIcon, CheckIcon, CrossIcon, CutIcon, GeneIcon, HeadsetIcon, IllustrationIcon, KeyIcon, LinkIcon, ResetIcon, ShadedIcon } from "./icons";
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
            <img
              src={asset(molecule.path + s.ink)}
              alt=""
              draggable={false}
              // A drawing that doesn't arrive (offline) leaves its place blank, not the browser's broken image.
              onError={(e) => e.currentTarget.setAttribute("data-missing", "")}
              onLoad={(e) => e.currentTarget.removeAttribute("data-missing")}
            />
            <span>{s.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}

/**
 * How the dock keeps to one row, roomiest first: words beside the tools, then beside Cut only,
 * then the variants in a menu, then (phones) everything that is shown behind one pill and a sheet.
 */
const FITS = [
  { words: "all", menu: false, fold: false },
  { words: "cut", menu: false, fold: false },
  { words: "cut", menu: true, fold: false },
  { words: "none", menu: true, fold: false },
  { words: "none", menu: true, fold: true },
] as const;
/** The same, for an entry with one variant (no variant menu to fall back to). */
const FITS_ONE = [FITS[0], FITS[1], { words: "none", menu: false, fold: false }, { words: "none", menu: false, fold: true }] as const;

/**
 * The dock no longer fits one row: what is shown wraps (wider screens) or would scroll (phones),
 * or the variant menu has to cut its name short.
 */
function crowded(dock: HTMLElement): boolean {
  const view = dock.querySelector<HTMLElement>(".dock-view");
  if (!view?.firstElementChild) return false;
  const groups = [...view.children] as HTMLElement[];
  const top = groups[0].offsetTop;
  const names = [...view.querySelectorAll(".variant-name")];
  return (
    view.scrollWidth > view.clientWidth + 1 ||
    groups.some((g) => g.offsetTop > top + 8 || g.offsetHeight > 40) ||
    names.some((name) => name.scrollWidth > name.clientWidth + 1)
  );
}

/**
 * The chosen option of a segmented control is marked by an ink thumb that slides between
 * options: its place and size go to the pill as CSS variables (codex.css, .seg[data-thumb]).
 */
function Seg({ label, chosen, className, children }: { label: string; chosen: unknown; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const seg = ref.current;
    if (!seg) return;
    const place = () => {
      const b = seg.querySelector<HTMLElement>('[aria-checked="true"]');
      if (!b) return seg.removeAttribute("data-thumb");
      seg.style.setProperty("--thumb-x", `${b.offsetLeft}px`);
      seg.style.setProperty("--thumb-y", `${b.offsetTop}px`);
      seg.style.setProperty("--thumb-w", `${b.offsetWidth}px`);
      seg.style.setProperty("--thumb-h", `${b.offsetHeight}px`);
      seg.setAttribute("data-thumb", "");
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(seg);
    return () => ro.disconnect();
  }, [chosen]);
  return (
    <div ref={ref} className={className ? `seg ${className}` : "seg"} role="radiogroup" aria-label={label}>
      {children}
    </div>
  );
}

/**
 * The organisms or forms (or Atoms and Residues) as one pill naming the one shown, opening a menu
 * of them all (when the dock is short of room). The menu is laid in the dock, not in the row,
 * which may scroll and clip it.
 */
function ChoiceMenu({ label, choices, chosen, choose, action }: {
  label: string;
  /** An option with an icon shows only its icon in the pill (its name is in the menu and the pill's label). */
  choices: { id: string; label: string; hint?: string; icon?: ReactNode }[];
  chosen: string;
  choose(id: string): void;
  action: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const id = useId();
  useLayoutEffect(() => setDock(root.current?.closest<HTMLElement>(".dock") ?? null), []);
  const inside = (n: EventTarget | null) => n instanceof Node && (root.current?.contains(n) || menu.current?.contains(n));
  // A press anywhere else closes the menu.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => inside(e.target) || setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  // Under the pill, wherever the row has scrolled to.
  useLayoutEffect(() => {
    if (!open || !dock || !menu.current || !button.current) return;
    const b = button.current.getBoundingClientRect();
    const d = dock.getBoundingClientRect();
    menu.current.style.left = `${Math.max(0, Math.round(b.left - d.left))}px`;
    menu.current.style.top = `${Math.round(b.bottom - d.top + 8)}px`;
  }, [open, dock]);
  const current = choices.find((v) => v.id === chosen) ?? choices[0];
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key !== "Escape" || !open) return;
    e.stopPropagation(); // closes the menu only; the selected part stays selected
    close();
  };
  const blur = (e: React.FocusEvent) => open && !inside(e.relatedTarget) && setOpen(false);
  // In the dock, yet still inside this component for React: its keys and focus reach the handlers below.
  const options = (
    <div id={id} ref={menu} className="dock-menu" role="radiogroup" aria-label={label} hidden={!open}>
      {choices.map((v) => (
        <button
          key={v.id}
          role="radio"
          aria-checked={v.id === chosen}
          title={v.hint}
          onClick={() => {
            choose(v.id);
            close();
          }}
        >
          <span className="dock-menu-name">
            {v.icon}
            {v.label}
          </span>
          {v.id === chosen && <CheckIcon />}
        </button>
      ))}
    </div>
  );
  return (
    <div className="variant-menu" ref={root} onKeyDown={keys} onBlur={blur}>
      <button
        ref={button}
        className="variant-button"
        data-action={action}
        aria-expanded={open}
        aria-controls={id}
        aria-label={t("dock.variantChoice", { group: label, choice: current.label })}
        onClick={() => setOpen((o) => !o)}
      >
        {current.icon ?? <span className="variant-name">{current.label}</span>}
        <CaretIcon />
      </button>
      {dock && createPortal(options, dock)}
    </div>
  );
}

/** One group of choices in the view sheet: a radiogroup of rows a thumb can hit, each at full length. */
function SheetChoices({ label, choices, chosen, choose, attr, wide }: {
  label: string;
  choices: { id: string; label: string; hint?: string; icon?: ReactNode }[];
  chosen: string;
  choose(id: string): void;
  /** The data attribute each row carries, for tests and styles (data-variant, data-lod, data-look). */
  attr: string;
  /** One row each (long names); otherwise side by side. */
  wide?: boolean;
}) {
  const id = useId();
  return (
    <section className="sheet-group">
      <h3 id={id}>{label}</h3>
      <div className={`sheet-choices${wide ? " wide" : ""}`} role="radiogroup" aria-labelledby={id}>
        {choices.map((c) => (
          <button key={c.id} role="radio" aria-checked={c.id === chosen} {...{ [`data-${attr}`]: c.id }} onClick={() => choose(c.id)}>
            {c.icon}
            <span className="sheet-choice-name">
              {c.label}
              {c.hint && <small>{c.hint}</small>}
            </span>
            {c.id === chosen && <CheckIcon />}
          </button>
        ))}
      </div>
    </section>
  );
}

/**
 * Phones: what is shown (the organism or form, atoms or residues, the drawing style) behind one
 * pill that names the variant in full (on two lines if it must), opening a sheet from the bottom
 * with every choice at full length and a thumb's height. The model stays in view above the sheet,
 * so each choice is seen as it is made; Close, Escape or a tap above the sheet puts it away.
 */
function ViewSheet({ store, groupLabel }: { store: CodexStore; groupLabel: string }) {
  const entry = store((s) => s.entry);
  const variant = store((s) => s.variant);
  const lod = store((s) => s.lod);
  const look = store((s) => s.look);
  const { setVariant, setLod, setLook } = store.getState();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  const many = entry.variants.length > 1;
  const name = many
    ? (entry.variants.find((v) => v.id === variant) ?? entry.variants[0]).label
    : t(lod === 0 ? "dock.atoms" : "dock.residues");
  const LookIcon = LOOK_ICONS[look];
  const close = () => dialog.current?.close();
  const sheet = (
    <dialog
      id={id}
      ref={dialog}
      className="view-sheet"
      aria-labelledby={`${id}-title`}
      onClose={() => setOpen(false)}
      // A press on the backdrop (the dialog box itself, outside its content) puts the sheet away.
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div className="view-sheet-inner">
        <div className="view-sheet-head">
          <h2 id={`${id}-title`}>{t("dock.view")}</h2>
          <button className="view-sheet-close" data-action="close" onClick={close} aria-label={t("dock.viewClose")}>
            <CrossIcon />
          </button>
        </div>
        {many && (
          <SheetChoices label={groupLabel} choices={entry.variants} chosen={variant} choose={setVariant} attr="variant" wide />
        )}
        <SheetChoices
          label={t("dock.detail")}
          choices={[
            { id: "0", label: t("dock.atoms"), hint: t("dock.atomsHint") },
            { id: "1", label: t("dock.residues"), hint: t("dock.residuesHint") },
          ]}
          chosen={String(lod)}
          choose={(v) => setLod(Number(v))}
          attr="lod"
          wide
        />
        <SheetChoices
          label={t("dock.style")}
          choices={LOOKS.map((l) => {
            const Icon = LOOK_ICONS[l];
            return { id: l, label: t(LOOK_NAMES[l]), icon: <Icon /> };
          })}
          chosen={look}
          choose={(v) => setLook(v as (typeof LOOKS)[number])}
          attr="look"
        />
      </div>
    </dialog>
  );
  return (
    <div className="variant-menu view-menu">
      <button
        className="variant-button view-button"
        data-action="view"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        aria-label={t("dock.variantChoice", { group: t("dock.view"), choice: name })}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        <LookIcon />
        <span className="view-name">{name}</span>
        <CaretIcon />
      </button>
      {createPortal(sheet, document.body)}
    </div>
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
 * A first visit on this device points out Cut once, with a line saying what it does; it stays
 * until the learner presses or types anything, and is remembered (settings.coach in codex:v2).
 * On a phone it waits until the learner has touched the model or gone past the lesson's first
 * step, so it is not over the specimen while the page is first read (codex.css sets it beside Cut,
 * in a shorter line that keeps within the dock's row).
 */
function useCutCoach(store: CodexStore, ready: boolean) {
  const seen = store((s) => ((s.progress.settings.coach ?? 0) & COACH.cut) !== 0);
  const reviewing = store((s) => s.reviewing);
  const moved = store((s) => stepIndex(s) > 0);
  const [touched, setTouched] = useState(false);
  const [phone] = useState(() => window.matchMedia("(max-width: 900px)").matches);
  const [showing, setShowing] = useState(false);
  useEffect(() => {
    if (!phone || touched || moved || seen) return;
    const touch = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest("#specimen canvas")) setTouched(true);
    };
    document.addEventListener("pointerup", touch);
    return () => document.removeEventListener("pointerup", touch);
  }, [phone, touched, moved, seen]);
  const later = !phone || touched || moved;
  useEffect(() => {
    if (seen || !ready || reviewing || !later) return setShowing(false);
    setShowing(true);
    const done = () => store.getState().seeCoach(COACH.cut);
    document.addEventListener("pointerdown", done);
    document.addEventListener("keydown", done);
    return () => {
      document.removeEventListener("pointerdown", done);
      document.removeEventListener("keydown", done);
    };
  }, [store, seen, ready, reviewing, later]);
  return { showing, phone };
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
  const hasBases = Boolean(molecule?.bases);
  const seqOpen = store((s) => readerOpen(s, hasBases));
  const { setVariant, setLod, setLook, toggleKey, toggleSeq } = store.getState();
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

  // One row, whatever the width and language: when it is crowded, step down FITS (measured
  // before paint); a change of width, or the fonts arriving, starts again from the roomiest.
  const dock = useRef<HTMLDivElement>(null);
  const fits = entry.variants.length > 1 ? FITS : FITS_ONE;
  const [fit, setFit] = useState(0);
  const [measure, setMeasure] = useState(0);
  const { words, menu, fold } = fits[Math.min(fit, fits.length - 1)];
  useLayoutEffect(() => {
    const el = dock.current;
    if (!el) return;
    // Measured without the fade's room at the end (codex.css), which only an overflowing row takes.
    const view = el.querySelector(".dock-view");
    view?.removeAttribute("data-more");
    if (fit < fits.length - 1 && crowded(el)) return setFit(fit + 1);
    // Still too wide at the last step (phones): the row scrolls, and fades out where it goes on.
    view?.toggleAttribute("data-more", view.scrollWidth > view.clientWidth + 1);
  }, [fit, fits, measure]);
  useEffect(() => {
    const el = dock.current;
    if (!el) return;
    let width = el.clientWidth;
    const again = () => {
      setFit(0);
      setMeasure((n) => n + 1);
    };
    const ro = new ResizeObserver(() => el.clientWidth !== width && ((width = el.clientWidth), again()));
    ro.observe(el);
    void document.fonts?.ready.then(again);
    return () => ro.disconnect();
  }, []);
  const word = (tool: "cut" | "other", text: string) =>
    (words === "all" || (words === "cut" && tool === "cut")) && <span className="tool-word">{text}</span>;
  const { showing: coach, phone } = useCutCoach(store, molecule !== null);
  const coachId = useId();
  const groupLabel = t(oneOrganism ? "dock.form" : "dock.organism");

  return (
    <div className="dock" ref={dock}>
      <div className="dock-view">
        {fold ? (
          <ViewSheet store={store} groupLabel={groupLabel} />
        ) : (
          <>
            {entry.variants.length > 1 &&
              (menu ? (
                <ChoiceMenu
                  label={groupLabel}
                  choices={entry.variants}
                  chosen={variant}
                  choose={setVariant}
                  action="variants"
                />
              ) : (
                <Seg label={groupLabel} chosen={variant}>
                  {entry.variants.map((v) => (
                    <button key={v.id} role="radio" aria-checked={v.id === variant} onClick={() => setVariant(v.id)}>
                      {v.label}
                    </button>
                  ))}
                </Seg>
              ))}
            <Seg label={t("dock.detail")} chosen={lod}>
              <button role="radio" aria-checked={lod === 0} onClick={() => setLod(0)} title={t("dock.atomsHint")}>
                {t("dock.atoms")}
              </button>
              <button role="radio" aria-checked={lod === 1} onClick={() => setLod(1)} title={t("dock.residuesHint")}>
                {t("dock.residues")}
              </button>
            </Seg>
            <Seg label={t("dock.style")} chosen={look} className="seg-icons">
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
                    data-tip={t(LOOK_NAMES[l])}
                  >
                    <Icon />
                  </button>
                );
              })}
            </Seg>
          </>
        )}
      </div>
      <div className="dock-tools">
        <ResetButton store={store} />
        <button
          className="tool"
          data-action="cut"
          onClick={toggleCut}
          aria-pressed={cutOn}
          aria-label={t("dock.cut")}
          aria-describedby={coach ? coachId : undefined}
          data-tip={t("dock.cutHint")}
        >
          <CutIcon />
          {word("cut", t("dock.cut"))}
          {coach && (
            <span className="coach" id={coachId} aria-hidden>
              {/* On a phone it sits beside Cut, over the dock's own row: a shorter line keeps it off the model. */}
              {t(phone ? "dock.cutCoachShort" : "dock.cutCoach")}
            </span>
          )}
        </button>
        {(molecule?.seq || hasBases) && (
          <button
            className="tool"
            data-action="seq"
            onClick={() => toggleSeq(!seqOpen)}
            aria-pressed={seqOpen}
            aria-label={t(hasBases ? "dock.bases" : "dock.gene")}
            data-tip={t(hasBases ? "dock.basesHint" : "dock.geneHint")}
          >
            <GeneIcon />
            {word("other", t(hasBases ? "dock.bases" : "dock.gene"))}
          </button>
        )}
        <button
          className="tool"
          data-action="key"
          onClick={() => toggleKey()}
          aria-expanded={keyOpen}
          aria-label={t("dock.key")}
          data-tip={t("dock.colourKey")}
        >
          <KeyIcon />
          {word("other", t("dock.key"))}
        </button>
        <button className={`tool${copied ? " done" : ""}`} data-action="copy" onClick={copy} aria-label={copyLabel} data-tip={copyLabel}>
          {copied ? <CheckIcon /> : <LinkIcon />}
          {word("other", t("dock.copy"))}
        </button>
        {/* VR has only ever run in the emulator, never on a headset, so the button is offered there alone (?xremu=1). */}
        {params.xremu && (
          <button className="tool" data-action="vr" onClick={() => xrStore.enterVR()} aria-label={t("dock.vr")} data-tip={t("dock.vr")}>
            <HeadsetIcon />
            {word("other", t("dock.vr"))}
          </button>
        )}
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

/**
 * Back to the current tour stop's framing: the first tool, shown only once the view has changed.
 * Its place is kept while it is away (codex.css), so the row never moves when it comes.
 */
function ResetButton({ store }: { store: CodexStore }) {
  const changed = store((s) => !isAtBaseline(s));
  const reset = store((s) => s.reset);
  if (!changed) return null;
  return (
    <button className="tool reset" data-action="reset" onClick={reset} aria-label={t("dock.resetView")} data-tip={t("dock.resetView")}>
      <ResetIcon />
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
