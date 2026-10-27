import { useEffect, useMemo, useRef, useState } from "react";
import type { CodexStore } from "../state/codex";
import { fitLabel, labelColumn, layoutLabels, type LabelInput } from "./labels";

/** Space kept between a label and the canvas edge, px. */
const EDGE = 8;

/**
 * Handwritten labels in the specimen's margins with ink leader lines to their parts.
 * Hovering a label lights the part (and its live words); clicking selects it, clicking again lets go.
 */
export function LeaderLabels({
  store,
  labels,
  width,
  height,
}: {
  store: CodexStore;
  labels: LabelInput[] | null;
  width: number;
  height: number;
}) {
  const hovered = store((s) => s.hovered);
  const selected = store((s) => s.selected);
  const orbiting = store((s) => s.orbiting);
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
      if (!el) return { ...l, lines: [l.text], small: false };
      const measure = (s: string) => ((el.textContent = s), el.getComputedTextLength());
      const fit = fitLabel(l.text, l.short, column - EDGE - 4, measure);
      const height = (lineBox + (fit.lines.length - 1) * 1.1 * fontSize) * (fit.small ? 0.85 : 1);
      return { ...l, ...fit, height };
    });
    const small = new Map(fitted.map((l) => [l.part, l.small]));
    return layoutLabels(fitted, { width, height, column, gap: narrow ? 20 : 24, margin: 56 }).map((l) => ({
      ...l,
      small: small.get(l.part) ?? false,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fontsReady: re-measure once fonts load
  }, [labels, width, height, narrow, fontsReady]);
  const lit = hovered ?? selected;
  const { hover, toggle } = store.getState();

  return (
    <svg
      className={`leaders${orbiting || !labels ? " hidden" : ""}`}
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
            className={`leader-label${lit === l.part ? " lit" : lit ? " dim" : ""}`}
            data-part={l.part}
            data-side={l.side}
            onMouseEnter={() => hover(l.part)}
            onMouseLeave={() => hover(null)}
            onClick={() => toggle(l.part)}
          >
            <line x1={l.x} y1={l.y} x2={l.ax} y2={l.ay} pathLength={1} />
            <circle cx={l.ax} cy={l.ay} r={2.4} />
            <text x={tx} y={l.y} textAnchor={l.side === "left" ? "end" : "start"} className={l.small ? "small" : undefined}>
              {lines.map((line, i) => (
                // Lines are centred on the anchor height: 1.1em apart, 0.32em puts the middle on y.
                <tspan key={i} x={tx} dy={i === 0 ? `${0.32 - (lines.length - 1) * 0.55}em` : "1.1em"}>
                  {line}
                </tspan>
              ))}
              {lines.join(" ") !== l.text && <title>{l.text}</title>}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
