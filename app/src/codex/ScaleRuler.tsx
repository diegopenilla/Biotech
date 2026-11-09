import { forwardRef, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CodexIndex, MoleculeMeta } from "../content/schema";
import { t } from "../i18n";
import { quantity } from "../i18n/format";

/**
 * The Scale lens seed: a short nm bar for the current zoom, plus a log ruler from
 * 1 Å to 1 mm with cited landmarks (hair, cell) and this molecule, measured from
 * its own model. A sanguine marker shows how wide the current view is.
 */
const MIN_EXP = -10; // 1 Å
const MAX_EXP = -3; // 1 mm
const NICE_NM = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];
const UNIT_M: Record<string, number> = { micrometre: 1e-6, nanometre: 1e-9, angstrom: 1e-10 };

const pos = (m: number) => ((Math.log10(m) - MIN_EXP) / (MAX_EXP - MIN_EXP)) * 100;
/** Least space between two landmark names on one row, px. */
const NAME_GAP = 6;

export interface ScaleRulerHandle {
  update(pxPerAngstrom: number, viewWidthPx: number): void;
}

export const ScaleRuler = forwardRef<ScaleRulerHandle, { index: CodexIndex; meta: MoleculeMeta }>(function ScaleRuler(
  { index, meta },
  ref,
) {
  const bar = useRef<HTMLDivElement>(null);
  const barLabel = useRef<HTMLSpanElement>(null);
  const marker = useRef<HTMLDivElement>(null);

  useImperativeHandle(ref, () => ({
    update(pxPerA, viewWidthPx) {
      const pxPerNm = pxPerA * 10;
      const nm = NICE_NM.find((n) => n * pxPerNm >= 60) ?? NICE_NM[NICE_NM.length - 1];
      if (bar.current && barLabel.current) {
        bar.current.style.width = `${Math.round(nm * pxPerNm)}px`;
        barLabel.current.textContent = quantity(nm, "nm");
      }
      if (marker.current && viewWidthPx > 0) {
        const fieldM = (viewWidthPx / pxPerA) * 1e-10;
        marker.current.style.left = `${Math.min(100, Math.max(0, pos(fieldM)))}%`;
        marker.current.title = t("scale.viewWidth", { width: quantity(Math.round(fieldM * 1e9), "nm") });
      }
    },
  }));

  const landmarks = useMemo(() => {
    const out: { id: string; label: string; from: number; to: number; title: string }[] = [];
    const height = meta.measures.height?.value;
    if (height) {
      const m = height * 1e-10;
      out.push({ id: "model", label: quantity(Math.round(height / 10), "nm"), from: m, to: m,
        title: t("scale.model", { height: quantity(height / 10, "nm", 1), id: meta.source.pdb_id }) });
    }
    for (const [id, f] of Object.entries(index.scale)) {
      const unit = UNIT_M[f.unit ?? ""] ?? 1;
      const [lo, hi] = f.range ?? [f.value ?? 0, f.value ?? 0];
      out.push({ id, label: f.label ?? id, from: lo * unit, to: hi * unit,
        title: t("scale.landmark", { statement: f.statement, citation: f.source?.citation ?? "" }) });
    }
    return out;
  }, [index, meta]);

  // Landmark names sit on one row; a name that would come within NAME_GAP of the one before it
  // reaches up to a second row. Measured, because names differ in every language.
  const ruler = useRef<HTMLDivElement>(null);
  const [high, setHigh] = useState("");
  useLayoutEffect(() => {
    const el = ruler.current;
    if (!el) return;
    const place = () => {
      const names = [...el.querySelectorAll<HTMLElement>(".ruler-mark b")]
        .map((b) => ({ id: b.parentElement?.dataset.mark ?? "", box: b.getBoundingClientRect() }))
        .sort((a, b) => a.box.left - b.box.left);
      const ends = [-Infinity, -Infinity];
      const up: string[] = [];
      for (const n of names) {
        const row = n.box.left >= ends[0] + NAME_GAP || n.box.left < ends[1] + NAME_GAP ? 0 : 1;
        ends[row] = n.box.right;
        if (row) up.push(n.id);
      }
      setHigh(up.join(" "));
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    void document.fonts?.ready.then(place);
    return () => ro.disconnect();
  }, [landmarks]);

  const ticks = [
    { m: 1e-10, t: quantity(1, "Å") },
    { m: 1e-9, t: quantity(1, "nm") },
    { m: 1e-8, t: quantity(10, "nm") },
    { m: 1e-7, t: quantity(100, "nm") },
    { m: 1e-6, t: quantity(1, "µm") },
    { m: 1e-5, t: quantity(10, "µm") },
    { m: 1e-4, t: quantity(100, "µm") },
    { m: 1e-3, t: quantity(1, "mm") },
  ];

  return (
    <div className="scale" aria-label={t("scale.label")}>
      <div className="scale-bar">
        <div className="scale-bar-line" ref={bar} />
        <span ref={barLabel} />
      </div>
      <div className="ruler" ref={ruler} role="img" aria-label={t("scale.ruler")}>
        <div className="ruler-axis" />
        {ticks.map((k) => (
          <span key={k.t} className="ruler-tick" style={{ left: `${pos(k.m)}%` }}>
            <i />
            {k.t}
          </span>
        ))}
        {landmarks.map((l) => (
          <span
            key={l.id}
            data-mark={l.id}
            className={`ruler-mark${l.id === "model" ? " model" : ""}${high.split(" ").includes(l.id) ? " high" : ""}${l.to > l.from ? " range" : ""}`}
            style={{ left: `${pos(l.from)}%`, width: l.to > l.from ? `${pos(l.to) - pos(l.from)}%` : undefined }}
            title={l.title}
          >
            <b>{l.label}</b>
          </span>
        ))}
        <div className="ruler-view" ref={marker} />
      </div>
    </div>
  );
});
