import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { pairs, type PairInfo } from "../content/bases";
import type { Bases, CodexIndex } from "../content/schema";
import { t, type MessageKey } from "../i18n";
import { formatNumber } from "../i18n/format";
import type { CodexStore } from "../state/codex";
import type { Molecule } from "../useMolecule";
import { CrossIcon } from "./icons";
import { BASE_KEYS } from "./Specimen";

/** Width of one base pair in the reader, px (the gene reader's column, codex.css --codon). */
const PAIR_PX = 46;

const baseName = (letter: string) => t(`bases.name.${letter}` as MessageKey);
const baseColour = (palette: CodexIndex["palette"], letter: string) =>
  palette.colors[BASE_KEYS.find(([l]) => l === letter)?.[1] ?? ""] ?? "transparent";

/**
 * The base reader: a duplex's two strands, letter against letter, one base pair per column
 * under the specimen, with the hydrogen bonds between them. While it is open the model's bases
 * take their letters' colours. Pointing at a pair lights its two bases in the model; pointing
 * at the model lights the pair. The store keeps the pair lit or picked where a gene's page
 * keeps its codon.
 */
export function BaseTrack({
  store,
  bases,
  molecule,
  waiting = false,
}: {
  store: CodexStore;
  bases: Bases;
  molecule: Molecule;
  /** A question about the bases is still open: the band keeps its place but shows no letters yet. */
  waiting?: boolean;
}) {
  const cells = useMemo(() => pairs(bases), [bases]);
  const palette = store((s) => s.index.palette);
  const parts = store((s) => s.entry.parts);
  const picked = store((s) => s.codon);
  const pointed = store((s) => s.codonHover);
  const { hoverCodon, selectCodon, toggleSeq } = store.getState();
  const scroller = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLOListElement>(null);
  const inside = useRef(false);
  const shown = pointed ?? picked;
  // Each strand goes by its part's name on this page ("strand 1"), found through its first bead.
  const names = useMemo(() => {
    const beads = molecule.lods[Math.min(1, molecule.lods.length - 1)];
    return bases.strands.map((s) => {
      const part = beads && molecule.meta.parts[beads.attr[s.bead0 * 4 + 3]]?.id;
      return parts.find((p) => p.id === part)?.name ?? "";
    });
  }, [bases, molecule, parts]);

  useLayoutEffect(() => {
    const list = track.current;
    if (!list) return;
    for (const el of list.querySelectorAll("[data-lit]")) el.removeAttribute("data-lit");
    for (const el of list.querySelectorAll('[aria-pressed="true"]')) el.setAttribute("aria-pressed", "false");
    for (const el of list.querySelectorAll('[tabindex="0"]')) el.setAttribute("tabindex", "-1");
    const button = (pair: number | null) => (pair ? list.querySelector<HTMLElement>(`[data-codon="${pair}"]`) : null);
    button(shown)?.setAttribute("data-lit", "");
    button(picked)?.setAttribute("aria-pressed", "true");
    (button(picked) ?? button(1))?.setAttribute("tabindex", "0");
  }, [shown, picked, cells]);

  // Brought to the middle of the band: a place newly picked (anywhere), or one the model points
  // at. Never because the pointer merely left the band: the reader stays where it was scrolled.
  const seen = useRef<{ picked: number | null; pointed: number | null }>({ picked: null, pointed: null });
  useEffect(() => {
    const el = scroller.current;
    const before = seen.current;
    seen.current = { picked, pointed };
    const to = picked !== before.picked && picked ? picked : pointed !== before.pointed && pointed && !inside.current ? pointed : null;
    if (!el || !to) return;
    const left = (to - 0.5) * PAIR_PX - el.clientWidth / 2;
    if (Math.abs(el.scrollLeft - left) > el.clientWidth / 2 - PAIR_PX) el.scrollLeft = left;
  }, [picked, pointed]);

  const pairOf = (target: EventTarget | null) => {
    const el = target instanceof Element ? target.closest<HTMLElement>("[data-codon]") : null;
    return el ? Number(el.dataset.codon) : null;
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = pairOf(e.target);
    if (at === null) return;
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 1, End: cells.length }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    track.current?.querySelector<HTMLElement>(`[data-codon="${Math.min(Math.max(to, 1), cells.length)}"]`)?.focus();
  };

  const info = shown ? cells[shown - 1] : null;
  if (waiting) {
    return (
      <section className="seq bases" data-waiting="" aria-label={t("bases.label")}>
        <div className="seq-head">
          <p className="seq-title">
            <span className="seq-symbol">{t("bases.label")}</span>
          </p>
          <p className="seq-readout">
            <span className="seq-hint">{t("bases.waiting")}</span>
          </p>
        </div>
        <div className="seq-body base-waiting" aria-hidden />
      </section>
    );
  }
  return (
    <section className="seq bases" aria-label={t("bases.label")} style={{ "--codon": `${PAIR_PX}px` } as React.CSSProperties}>
      <div className="seq-head">
        <p className="seq-title">
          <span className="seq-symbol">{t("bases.label")}</span>
          <span className="seq-count">{t("bases.summary", { pairs: cells.length })}</span>
        </p>
        <p className="seq-readout" role="status">
          {info ? <Readout info={info} total={cells.length} palette={palette} /> : <span className="seq-hint">{t("bases.hint")}</span>}
        </p>
        <button className="tool seq-close" data-action="seq-close" onClick={() => toggleSeq(false)} aria-label={t("bases.close")} data-tip={t("bases.close")}>
          <CrossIcon />
        </button>
      </div>
      <div className="seq-body">
        <div className="seq-rows base-rows" aria-hidden>
          <span>
            {names[0]} <b translate="no">5′→3′</b>
          </span>
          <span />
          <span>
            {names[1]} <b translate="no">3′←5′</b>
          </span>
        </div>
        <div
          className="seq-scroll"
          ref={scroller}
          onPointerEnter={() => (inside.current = true)}
          onPointerLeave={() => {
            inside.current = false;
            hoverCodon(null);
          }}
        >
          <span className="base-more" title={t("bases.more")} aria-hidden>
            <span>(…)</span>
            <span>(…)</span>
          </span>
          <ol
            className="seq-track"
            ref={track}
            onPointerOver={(e) => hoverCodon(pairOf(e.target))}
            onFocus={(e) => {
              inside.current = true;
              hoverCodon(pairOf(e.target));
            }}
            onBlur={() => {
              inside.current = false;
              hoverCodon(null);
            }}
            onClick={(e) => {
              const pair = pairOf(e.target);
              if (pair !== null) selectCodon(pair === store.getState().codon ? null : pair, true);
            }}
            onKeyDown={onKeyDown}
          >
            {cells.map((c) => (
              <li key={c.pair} className="codon base-pair">
                <button
                  data-codon={c.pair}
                  tabIndex={-1}
                  aria-pressed={false}
                  aria-label={t("bases.cell", { n: c.pair, a: baseName(c.letters[0]), b: baseName(c.letters[1]) })}
                >
                  <span className="base" translate="no" style={{ "--base": baseColour(palette, c.letters[0]) } as React.CSSProperties}>
                    {c.letters[0]}
                  </span>
                  <span className="base-bonds" data-bonds={c.bonds ?? 0} aria-hidden>
                    {Array.from({ length: c.bonds ?? 0 }, (_, i) => (
                      <i key={i} />
                    ))}
                  </span>
                  <span className="base" translate="no" style={{ "--base": baseColour(palette, c.letters[1]) } as React.CSSProperties}>
                    {c.letters[1]}
                  </span>
                  <span className="seq-num" aria-hidden>
                    {formatNumber(c.pair)}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <span className="base-more" title={t("bases.more")} aria-hidden>
            <span>(…)</span>
            <span>(…)</span>
          </span>
          <span className="sr">{t("bases.more")}</span>
        </div>
      </div>
    </section>
  );
}

/** What the lit pair says: which base pairs with which, and how many hydrogen bonds hold them. */
function Readout({ info, total, palette }: { info: PairInfo; total: number; palette: CodexIndex["palette"] }) {
  const chip = (letter: string) => (
    <strong className="seq-name" style={{ "--chem": baseColour(palette, letter) } as React.CSSProperties}>
      {baseName(letter)}
    </strong>
  );
  return (
    <>
      <span className="seq-flow" translate="no">
        <b>{info.letters[0]}</b> · <b>{info.letters[1]}</b>
      </span>{" "}
      {chip(info.letters[0])} {t("bases.pairsWith")} {chip(info.letters[1])}{" "}
      <span className="seq-where">
        {info.bonds !== null && <>{t("bases.bonds", { n: info.bonds })} · </>}
        {t("bases.pairN", { n: info.pair, total })}
      </span>
    </>
  );
}
