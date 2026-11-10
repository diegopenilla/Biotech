import { Component, useEffect, type ReactNode } from "react";
import { asset } from "../content/load";
import { t } from "../i18n";
import { formatPercent } from "../i18n/format";
import type { CodexStore } from "../state/codex";
import type { Molecule } from "../useMolecule";

/**
 * An ink drawing of the specimen where the model is not (yet) drawn, centred in the stage with
 * a caption under it: pulsing while the pack loads, still with a kind note where the browser
 * cannot draw in 3D, and with a Retry button when the pack did not arrive.
 */
export function InkPlate({
  src,
  caption,
  progress,
  pulse = false,
  retry,
}: {
  src?: string;
  caption: string;
  /** Share of the pack arrived (0..1), shown after the caption. */
  progress?: number | null;
  pulse?: boolean;
  retry?: () => void;
}) {
  return (
    <div className={`ink-plate${pulse ? " pulse" : ""}`}>
      {src && <img src={src} alt="" draggable={false} />}
      <p className="ink-plate-caption" role="status">
        {caption}
        {progress != null && progress > 0 && <span className="pct" aria-hidden>{formatPercent(progress)}</span>}
      </p>
      {retry && (
        <button className="retry" data-action="retry" onClick={retry}>
          {t("app.retry")}
        </button>
      )}
    </div>
  );
}

/** The page's own drawing of an entry (its index thumbnail: the default form, side on). */
export function useThumbnail(store: CodexStore): string | undefined {
  const thumbnail = store((s) => s.index.entries.find((e) => e.id === s.entry.id)?.thumbnail);
  return thumbnail && asset(thumbnail);
}

/**
 * The specimen as ink only, where the browser cannot draw it in 3D (no WebGL, or the canvas
 * failed): the study for the current view, so tour stops and the turnaround below still turn
 * the page's drawing, with a note saying why.
 */
export function InkSpecimen({ store, molecule, children }: { store: CodexStore; molecule: Molecule; children?: ReactNode }) {
  const view = store((s) => s.view);
  const meta = molecule.meta;
  const study = [...meta.views, ...meta.orbit].find((v) => v.id === view) ?? meta.views[0];
  useEffect(() => {
    document.body.dataset.ready = "1"; // drawn, as far as page turns and tests are concerned
  }, [study]);
  return (
    <div className="specimen ink-only" data-view={study.id}>
      <div className="specimen-stage">
        <InkPlate src={asset(molecule.path + study.ink)} caption={t("page.noWebgl")} />
      </div>
      {children}
    </div>
  );
}

/** Catches a specimen that fails while drawing (a lost graphics driver, a shader the GPU refuses) and shows `fallback`. */
export class SpecimenBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn(error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
