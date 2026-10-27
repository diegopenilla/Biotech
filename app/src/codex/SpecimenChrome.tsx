import { useState } from "react";
import { asset } from "../content/load";
import { t } from "../i18n";
import { formatNumber } from "../i18n/format";
import { isAtBaseline, type CodexStore } from "../state/codex";
import type { Molecule } from "../useMolecule";
import { xrStore } from "./Specimen";

/** Leonardo's turnaround: ink studies of the same model; each one is a camera preset. */
export function OrbitStrip({ store, molecule }: { store: CodexStore; molecule: Molecule }) {
  const view = store((s) => s.view);
  const setView = store((s) => s.setView);
  const names = new Map(store((s) => s.entry.views).map((v) => [v.id, v.label]));
  const meta = molecule.meta;
  const studies = [
    ...meta.views.map((v) => ({ id: v.id, label: names.get(v.id) ?? v.id, ink: v.ink })),
    ...meta.orbit.slice(1).map((v) => ({ id: v.id, label: t("studies.angle", { angle: formatNumber(v.angle) }), ink: v.ink })),
  ];
  return (
    <nav className="orbit-strip" aria-label={t("studies.label")}>
      {studies.map((s) => (
        <button
          key={s.id}
          className={`study${s.id === view ? " active" : ""}`}
          data-view={s.id}
          onClick={() => setView(s.id)}
          aria-pressed={s.id === view}
          title={s.label}
        >
          <img src={asset(molecule.path + s.ink)} alt="" draggable={false} />
          <span>{s.label}</span>
        </button>
      ))}
    </nav>
  );
}

export function ControlsDock({ store, molecule }: { store: CodexStore; molecule: Molecule | null }) {
  const entry = store((s) => s.entry);
  const index = store((s) => s.index);
  const variant = store((s) => s.variant);
  const lod = store((s) => s.lod);
  const keyOpen = store((s) => s.keyOpen);
  const { setVariant, setLod, toggleKey } = store.getState();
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
  const roles = molecule?.meta.roles ?? [];
  return (
    <div className="dock">
      {entry.variants.length > 1 && (
        <div className="seg" role="radiogroup" aria-label={t("dock.organism")}>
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
      <div className="dock-row">
        <button data-action="key" onClick={() => toggleKey()} aria-expanded={keyOpen}>
          {t("dock.key")}
        </button>
        <button data-action="copy" onClick={copy}>{t(copied ? "dock.copied" : "dock.copy")}</button>
        <button data-action="vr" onClick={() => xrStore.enterVR()}>{t("dock.vr")}</button>
      </div>
      {keyOpen && (
        <ul className="key" aria-label={t("dock.colourKey")}>
          {roles.map((r) => (
            <li key={r}>
              <span className="swatch" style={{ background: index.palette.colors[r] }} />
              {index.palette.labels[r]}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ResetButton({ store }: { store: CodexStore }) {
  const changed = store((s) => !isAtBaseline(s));
  const reset = store((s) => s.reset);
  if (!changed) return null;
  return (
    <button className="reset" onClick={reset}>
      {t("dock.resetView")}
    </button>
  );
}
