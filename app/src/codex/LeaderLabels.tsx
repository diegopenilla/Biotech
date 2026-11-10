import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CodexStore } from "../state/codex";
import { fitLabel, LABEL_MARGIN, labelColumn, layoutLabels, type LabelInput, type LabelSides } from "./labels";

/** Space kept between a label and the canvas edge, px. */
const EDGE = 8;
/** Size of the second-language line relative to the label. */
const ALT_SCALE = 0.8;
const NONE: ReadonlySet<string> = new Set();

/**
 * Handwritten labels in the specimen's margins with ink leader lines to their parts.
 * Hovering a label lights the part (and its live words); clicking selects it, clicking again lets go.
 */
export function LeaderLabels({
  store,
  labels,
  width,
  height,
  sides,
}: {
  store: CodexStore;
  labels: LabelInput[] | null;
  width: number;
  height: number;
  /** Margins the framing kept clear for labels (Scene, labelSides). */
  sides?: LabelSides;
}) {
  const hovered = store((s) => s.hovered);
  const selected = store((s) => s.selected);
  const orbiting = store((s) => s.orbiting);
  const reviewing = store((s) => s.reviewing);
  const alt = store((s) => s.alt);
  const keyOpen = store((s) => s.keyOpen);
  const narrow = width < 560;
  // Names are measured with the labels' own font (a hidden probe label), once fonts have loaded.
  const probe = useRef<SVGTextElement>(null);
  const [fontsReady, setFontsReady] = useState(() => document.fonts?.status === "loaded");
  useEffect(() => void document.fonts?.ready.then(() => setFontsReady(true)), []);
  const placed = useMemo(() => {
    if (!labels) return [];
    const column = labelColumn(width);
    const el = probe.current;
    // One line's box height and the font size, to give wrapped labels their real height.
    const lineBox = el ? ((el.textContent = "Hg"), el.getBBox().height) : 0;
    const fontSize = el ? parseFloat(getComputedStyle(el).fontSize) : 0;
    const fitted = labels.map((l) => {
      if (!el) return { ...l, lines: [l.text], small: false, altLine: null };
      const measure = (s: string) => ((el.textContent = s), el.getComputedTextLength());
      const fit = fitLabel(l.text, l.short, column - EDGE - 4, measure);
      let height = (lineBox + (fit.lines.length - 1) * 1.1 * fontSize) * (fit.small ? 0.85 : 1);
      // Bilingual mode: the second language's name on one more, smaller line (cut to fit).
      const second = alt?.parts.find((p) => p.id === l.part);
      let altLine: string | null = null;
      if (second) {
        const max = (column - EDGE - 4) / ALT_SCALE;
        altLine = second.short && measure(second.name) > max ? second.short : second.name;
        while (altLine.length > 1 && measure(altLine) > max) altLine = `${altLine.slice(0, -2)}…`;
        height += 1.1 * fontSize * ALT_SCALE;
      }
      return { ...l, ...fit, height, lines: altLine ? [...fit.lines, altLine] : fit.lines, altLine };
    });
    const extras = new Map(fitted.map((l) => [l.part, { small: l.small, alt: l.altLine !== null }]));
    return layoutLabels(fitted, { width, height, column, gap: narrow ? 20 : 24, margin: LABEL_MARGIN, sides }).map((l) => ({
      ...l,
      small: extras.get(l.part)?.small ?? false,
      alt: extras.get(l.part)?.alt ?? false,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fontsReady: re-measure once fonts load
  }, [labels, width, height, narrow, fontsReady, alt, sides]);
  const lit = hovered ?? selected;
  const { hover, toggle } = store.getState();

  // Labels under the open colour key would show through it: they step aside until it closes.
  const svg = useRef<SVGSVGElement>(null);
  const [covered, setCovered] = useState(NONE);
  useLayoutEffect(() => {
    const key = keyOpen ? svg.current?.closest(".specimen")?.querySelector(".key") : null;
    if (!key || !svg.current) return setCovered(NONE);
    const k = key.getBoundingClientRect();
    const under = new Set<string>();
    for (const g of svg.current.querySelectorAll<SVGGElement>("g.leader-label")) {
      const r = g.querySelector("text")?.getBoundingClientRect();
      if (r && r.left < k.right && k.left < r.right && r.top < k.bottom && k.top < r.bottom) under.add(g.dataset.part ?? "");
    }
    setCovered(under);
  }, [keyOpen, placed]);

  return (
    <svg
      ref={svg}
      className={`leaders${orbiting || reviewing || !labels ? " hidden" : ""}`}
      width={width}
      height={height}
      data-labels={labels ? placed.length : ""}
      aria-hidden={!labels}
    >
      <g className="label-probe" aria-hidden>
        <text ref={probe} />
      </g>
      {placed.map((l) => {
        const tx = l.side === "left" ? l.x - 4 : l.x + 4;
        const lines = l.lines ?? [l.text];
        return (
          <g
            key={`${l.part}-${Math.round(l.ax)}-${Math.round(l.ay)}`}
            className={`leader-label${lit === l.part ? " lit" : lit ? " dim" : ""}${covered.has(l.part) ? " covered" : ""}`}
            data-part={l.part}
            data-side={l.side}
            onMouseEnter={() => hover(l.part)}
            onMouseLeave={() => hover(null)}
            onClick={() => toggle(l.part)}
          >
            <line x1={l.x} y1={l.y} x2={l.ax} y2={l.ay} pathLength={1} />
            <circle cx={l.ax} cy={l.ay} r={2.4} />
            <text x={tx} y={l.y} textAnchor={l.side === "left" ? "end" : "start"} className={l.small ? "small" : undefined}>
              {lines.map((line, i) => {
                const isAlt = l.alt && i === lines.length - 1;
                // Lines are centred on the anchor height: 1.1em apart, 0.32em puts the middle on y.
                return (
                  <tspan
                    key={i}
                    x={tx}
                    dy={i === 0 ? `${0.32 - (lines.length - 1) * 0.55}em` : "1.1em"}
                    className={isAlt ? "alt" : undefined}
                    lang={isAlt ? alt?.lang : undefined}
                  >
                    {line}
                  </tspan>
                );
              })}
              {(l.alt ? lines.slice(0, -1) : lines).join(" ") !== l.text && <title>{l.text}</title>}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
