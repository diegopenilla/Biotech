import { useEffect, useState } from "react";
import { facts, palette } from "../content/load";
import type { Chapter, ViewId } from "../content/schema";
import type { Molecule } from "../useMolecule";
import { VIEW_IDS, VIEW_LABELS } from "../views";

interface PanelProps {
  chapter: Chapter;
  entityId: string;
  onEntity: (id: string) => void;
  view: ViewId;
  onView: (v: ViewId) => void;
  lod: number;
  onLod: (l: number) => void;
  stopIndex: number;
  onStop: (i: number) => void;
  molecule: Molecule | null;
  onEnterVR: () => void;
}

const nf = new Intl.NumberFormat("en-US");

export function Panel(p: PanelProps) {
  const stop = p.chapter.tour[p.stopIndex];
  const entity = p.chapter.entities.find((e) => e.id === p.entityId)!;
  const meta = p.molecule?.meta;
  const roles = meta ? new Set(meta.chains.map((c) => c.role)) : new Set<string>();
  const ringLit = facts.c_ring_subunits.by_organism?.[entity.organism]?.value;
  const f1 = facts.f1_diameter;

  return (
    <aside className="panel">
      <header>
        <div className="eyebrow">{p.chapter.title} · preview</div>
        <h1>ATP synthase</h1>
        <p className="sub">The rotary motor that makes most of your ATP</p>
      </header>

      <section aria-label="Tour">
        <div className="stop-nav">
          <button onClick={() => p.onStop(p.stopIndex - 1)} disabled={p.stopIndex === 0} aria-label="Previous stop">
            ‹
          </button>
          <span>
            Stop {p.stopIndex + 1} / {p.chapter.tour.length}
          </span>
          <button
            onClick={() => p.onStop(p.stopIndex + 1)}
            disabled={p.stopIndex === p.chapter.tour.length - 1}
            aria-label="Next stop"
          >
            ›
          </button>
        </div>
        <h2>{stop.title}</h2>
        <p>{stop.body}</p>
        {stop.predict && <Predict key={stop.id} predict={stop.predict} />}
      </section>

      <section aria-label="Controls" className="controls">
        <Segmented
          label="Organism"
          options={p.chapter.entities.map((e) => ({ id: e.id, label: e.label }))}
          value={p.entityId}
          onChange={p.onEntity}
        />
        <Segmented
          label="View"
          options={VIEW_IDS.map((v) => ({ id: v, label: VIEW_LABELS[v] }))}
          value={p.view}
          onChange={(v) => p.onView(v as ViewId)}
        />
        <Segmented
          label="Detail"
          options={[
            { id: "0", label: "Atoms" },
            { id: "1", label: "Residues" },
          ]}
          value={String(p.lod)}
          onChange={(v) => p.onLod(Number(v))}
        />
      </section>

      <section aria-label="Legend">
        <h3>Colour key</h3>
        <ul className="legend">
          {palette.keys
            .filter((k) => roles.has(k.id))
            .map((k) => (
              <li key={k.id}>
                <span className="swatch" style={{ background: k.color }} />
                {k.label}
              </li>
            ))}
        </ul>
      </section>

      {meta && (
        <section aria-label="Measured from the model">
          <h3>Measured from the model</h3>
          <table className="measures">
            <tbody>
              <tr>
                <th>c subunits in ring</th>
                <td>{meta.measures.c_ring_subunits}</td>
                <td className={ringLit === meta.measures.c_ring_subunits ? "ok" : "warn"}>
                  lit. {ringLit ?? "—"}
                </td>
              </tr>
              <tr>
                <th>F1 head diameter</th>
                <td>{(meta.measures.f1_diameter / 10).toFixed(1)} nm</td>
                <td className={Math.abs(meta.measures.f1_diameter - f1.value!) <= f1.value! * f1.tolerance! ? "ok" : "warn"}>
                  lit. ~{f1.value! / 10} nm
                </td>
              </tr>
              <tr>
                <th>Height</th>
                <td>{(meta.measures.height / 10).toFixed(1)} nm</td>
                <td />
              </tr>
              <tr>
                <th>Atoms (non-H)</th>
                <td colSpan={2}>{nf.format(meta.counts.heavy_atoms)}</td>
              </tr>
            </tbody>
          </table>
        </section>
      )}

      {meta && (
        <footer className="provenance">
          <a href={meta.source.url} target="_blank" rel="noreferrer">
            PDB {meta.source.pdb_id}
          </a>{" "}
          · {meta.source.citation_title.replace(/^'|'$/g, "")} ({meta.source.year}) ·{" "}
          <a href={`https://doi.org/${meta.source.doi}`} target="_blank" rel="noreferrer">
            doi
          </a>{" "}
          · {meta.source.license}
        </footer>
      )}

      <button className="vr" onClick={p.onEnterVR}>
        Enter VR
      </button>
    </aside>
  );
}

function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      <span className="seg-label">{label}</span>
      <div className="seg-options">
        {options.map((o) => (
          <button key={o.id} role="radio" aria-checked={o.id === value} onClick={() => onChange(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Predict({ predict }: { predict: NonNullable<Chapter["tour"][number]["predict"]> }) {
  const [choice, setChoice] = useState<number | null>(null);
  useEffect(() => setChoice(null), [predict]);
  return (
    <div className="predict">
      <p className="q">Predict: {predict.question}</p>
      <div className="options">
        {predict.options.map((o, i) => (
          <button
            key={o}
            onClick={() => setChoice(i)}
            className={choice === null ? "" : i === predict.answer ? "right" : i === choice ? "wrong" : ""}
          >
            {o}
          </button>
        ))}
      </div>
      {choice !== null && <p className="reveal">{predict.reveal}</p>}
    </div>
  );
}
