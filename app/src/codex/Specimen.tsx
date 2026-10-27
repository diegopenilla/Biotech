import { Canvas, invalidate, useThree } from "@react-three/fiber";
import { createXRStore, XR } from "@react-three/xr";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Color, LinearSRGBColorSpace } from "three";
import { hexToRgb } from "../content/style";
import type { ImpostorStyle } from "../render/impostor/SphereImpostorMaterial";
import { createTable, writePartStates, writeRoleColors } from "../render/table";
import { Scene } from "../Scene";
import type { CodexStore } from "../state/codex";
import { params } from "../state/params";
import type { Molecule } from "../useMolecule";
import { viewSpec } from "../views";
import type { LabelInput } from "./labels";
import { LeaderLabels } from "./LeaderLabels";
import { ScaleRuler, type ScaleRulerHandle } from "./ScaleRuler";

if (params.xremu && navigator.xr) {
  // Desktop Chrome exposes a native XRSystem even with no headset attached, which stops
  // the emulator from installing. Hide it so ?xremu=1 always gets the emulated Quest.
  Object.defineProperty(navigator, "xr", { value: undefined, configurable: true });
}
export const xrStore = createXRStore({
  // Controller/hand models are self-hosted (public/xr-profiles), so VR needs no CDN.
  baseAssetPath: new URL(`${import.meta.env.BASE_URL}xr-profiles/`, window.location.href).href,
  defaultControllerProfileId: "meta-quest-touch-plus",
  // No synthetic room: it is fetched from a CDN and would show passthrough scenery, not our scene.
  emulate: params.xremu ? { type: "metaQuest3", syntheticEnvironment: false } : false,
});

const reducedMotion = () =>
  !params.motion || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);

/** Background set without colour conversion so it matches the palette hex (and the fog target) exactly. */
function PaperBackground({ hex }: { hex: string }) {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    scene.background = new Color().setRGB(...hexToRgb(hex), LinearSRGBColorSpace);
  }, [scene, hex]);
  return null;
}

export function Specimen({ store, molecule, children }: { store: CodexStore; molecule: Molecule; children?: React.ReactNode }) {
  const index = store((s) => s.index);
  const entry = store((s) => s.entry);
  const view = store((s) => s.view);
  const lod = store((s) => s.lod);
  const cam = store((s) => s.cam);
  const focus = store((s) => s.focus);
  const nudge = store((s) => s.nudge);
  const meta = molecule.meta;
  const spec = useMemo(() => viewSpec(meta, view), [meta, view]);
  const pal = index.palette;

  const table = useMemo(() => createTable(), []);
  useEffect(() => {
    writeRoleColors(table, meta.roles, pal.colors);
    invalidate();
  }, [table, meta, pal]);

  // Hover / selection / pulse -> per-part dim and highlight, written to the shader's table.
  useEffect(() => {
    const n = meta.parts.length;
    const dim = new Float32Array(n);
    const hi = new Float32Array(n);
    let raf = 0;
    const write = (pulse = 0, pulsePart = -1) => {
      const s = store.getState();
      const focusPart = s.hovered ?? s.selected;
      const k = meta.parts.findIndex((p) => p.id === focusPart);
      for (let i = 0; i < n; i++) {
        dim[i] = k >= 0 && i !== k ? 1 : 0;
        hi[i] = i === k ? 1 : 0;
      }
      if (pulsePart >= 0) hi[pulsePart] = pulse;
      writePartStates(table, dim, hi);
      invalidate();
    };
    write();
    const unsub = store.subscribe((s, prev) => {
      if (s.pulse !== prev.pulse && s.pulse && !reducedMotion()) {
        const k = meta.parts.findIndex((p) => p.id === s.pulse!.part);
        const start = performance.now();
        cancelAnimationFrame(raf);
        const step = () => {
          const t = (performance.now() - start) / 900;
          if (t >= 1) return write();
          write(0.5 + 0.5 * Math.cos(t * 4 * Math.PI), k); // two pulses
          raf = requestAnimationFrame(step);
        };
        step();
      } else if (s.hovered !== prev.hovered || s.selected !== prev.selected) {
        write();
      }
    });
    return () => {
      unsub();
      cancelAnimationFrame(raf);
    };
  }, [store, table, meta]);

  const style = useMemo<ImpostorStyle>(
    () => ({
      outline: hexToRgb(pal.outline),
      accent: hexToRgb(pal.accent),
      background: hexToRgb(pal.background),
      haloPx: params.halo ? 1.6 : 0,
      haloDepth: 4,
      aoStrength: params.flat ? 0 : 0.55,
      shade: params.flat ? 0 : 0.5,
      interfaceDarken: params.flat ? 0 : 0.12,
      fogStrength: params.flat ? 0 : 0.45,
    }),
    [pal],
  );

  const [labels, setLabels] = useState<{ items: LabelInput[] | null; w: number; h: number }>({ items: null, w: 0, h: 0 });
  const onLabels = useCallback((items: LabelInput[] | null, w: number, h: number) => setLabels({ items, w, h }), []);
  const ruler = useRef<ScaleRulerHandle>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const onScale = useCallback((pxPerA: number) => ruler.current?.update(pxPerA, viewport.current?.clientWidth ?? 0), []);

  const s = store.getState();
  return (
    <div className="specimen">
      <div className="specimen-stage" ref={viewport}>
      <Canvas
        className="specimen-canvas"
        frameloop="demand" // draw only when something changes (XR runs its own loop)
        linear
        flat
        dpr={params.ortho ? 1 : [1, 2]}
        gl={{ antialias: true }}
        // A click on the paper (not a drag) lets go of the selected part.
        onPointerMissed={(e) => e.type === "click" && s.select(null)}
      >
        <PaperBackground hex={pal.background} />
        <XR store={xrStore}>
          <Scene
            molecule={molecule}
            entry={entry}
            spec={spec}
            lod={lod}
            cam={cam}
            ortho={params.ortho}
            animate={!reducedMotion()}
            style={style}
            table={table}
            cullBuried={params.cull}
            readyKey={`${meta.id}|${view}|${lod}`}
            focus={focus}
            nudge={nudge}
            onCam={s.setCam}
            onOrbiting={s.setOrbiting}
            onHover={s.hover}
            onSelect={s.toggle}
            onScale={params.ui ? onScale : undefined}
            onLabels={params.ui ? onLabels : undefined}
          />
        </XR>
      </Canvas>
      {params.ui && <LeaderLabels store={store} labels={labels.items} width={labels.w} height={labels.h} />}
      {params.ui && <ScaleRuler ref={ruler} index={index} meta={meta} />}
      </div>
      {children}
    </div>
  );
}
