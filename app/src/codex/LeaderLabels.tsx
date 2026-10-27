import { useMemo } from "react";
import type { CodexStore } from "../state/codex";
import { labelColumn, layoutLabels, type LabelInput } from "./labels";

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
  const placed = useMemo(
    () =>
      labels
        ? layoutLabels(labels, { width, height, column: labelColumn(width), gap: narrow ? 20 : 24, margin: 56 })
        : [],
    [labels, width, height, narrow],
  );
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
      {placed.map((l) => {
        const tx = l.side === "left" ? l.x - 4 : l.x + 4;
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
            <text x={tx} y={l.y} dy="0.32em" textAnchor={l.side === "left" ? "end" : "start"}>
              {l.text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
