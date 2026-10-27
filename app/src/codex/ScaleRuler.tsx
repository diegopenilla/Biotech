import { forwardRef, useImperativeHandle, useMemo, useRef } from "react";
import type { CodexIndex, MoleculeMeta } from "../content/schema";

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
        barLabel.current.textContent = `${nm} nm`;
      }
      if (marker.current && viewWidthPx > 0) {
        const fieldM = (viewWidthPx / pxPerA) * 1e-10;
        marker.current.style.left = `${Math.min(100, Math.max(0, pos(fieldM)))}%`;
        marker.current.title = `This view is about ${(fieldM * 1e9).toFixed(0)} nm wide`;
      }
    },
  }));

  const landmarks = useMemo(() => {
    const out: { id: string; label: string; from: number; to: number; title: string }[] = [];
    const height = meta.measures.height?.value;
    if (height) {
      const m = height * 1e-10;
      out.push({ id: "model", label: `${(height / 10).toFixed(0)} nm`, from: m, to: m,
        title: `This model: ${(height / 10).toFixed(1)} nm tall (PDB ${meta.source.pdb_id})` });
    }
    for (const [id, f] of Object.entries(index.scale)) {
      const unit = UNIT_M[f.unit ?? ""] ?? 1;
      const [lo, hi] = f.range ?? [f.value ?? 0, f.value ?? 0];
      const label = id.includes("hair") ? "hair" : id.includes("cell") ? "cell" : id;
      out.push({ id, label, from: lo * unit, to: hi * unit, title: `${f.statement} (${f.source?.citation ?? ""})` });
    }
    return out;
  }, [index, meta]);

  const ticks = [
    { m: 1e-10, t: "1 Å" },
    { m: 1e-9, t: "1 nm" },
    { m: 1e-8, t: "10 nm" },
    { m: 1e-7, t: "100 nm" },
    { m: 1e-6, t: "1 µm" },
    { m: 1e-5, t: "10 µm" },
    { m: 1e-4, t: "100 µm" },
    { m: 1e-3, t: "1 mm" },
  ];

  return (
    <div className="scale" aria-label="Scale">
      <div className="scale-bar">
        <div className="scale-bar-line" ref={bar} />
        <span ref={barLabel} />
      </div>
      <div className="ruler" role="img" aria-label="Log scale from 1 ångström to 1 millimetre">
        <div className="ruler-axis" />
        {ticks.map((k) => (
          <span key={k.t} className="ruler-tick" style={{ left: `${pos(k.m)}%` }}>
            <i />
            {k.t}
          </span>
        ))}
        {landmarks.map((l, i) => (
          <span
            key={l.id}
            className={`ruler-mark${l.id === "model" ? " model" : ""}${i % 2 ? " high" : ""}${l.to > l.from ? " range" : ""}`}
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
