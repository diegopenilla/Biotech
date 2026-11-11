import { Canvas, invalidate, useThree } from "@react-three/fiber";
import { createXRStore, XR } from "@react-three/xr";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Color, LinearSRGBColorSpace, type DataTexture } from "three";
import type { CodexIndex, MoleculeMeta } from "../content/schema";
import { hexToRgb } from "../content/style";
import type { ImpostorStyle } from "../render/impostor/SphereImpostorMaterial";
import { createTable, writePartStates, writeRoleColors } from "../render/table";
import { Scene, type FrameReserve } from "../Scene";
import { readerOpen, type CodexStore, type Look } from "../state/codex";
import { params } from "../state/params";
import type { Molecule } from "../useMolecule";
import { viewSpec } from "../views";
import type { LabelInput, LabelSides } from "./labels";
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

/** House drawing styles. `?flat=1` (the fidelity tests) wins over the learner's choice: bare colour, no outline. */
function impostorStyle(pal: CodexIndex["palette"], look: Look): ImpostorStyle {
  const flat = params.flat || look === "illustration";
  return {
    outline: hexToRgb(pal.outline),
    accent: hexToRgb(pal.accent),
    background: hexToRgb(pal.background),
    haloPx: params.halo ? 1.6 : 0,
    haloDepth: 4,
    aoStrength: flat ? 0 : 0.55,
    shade: flat ? 0 : 0.5,
    interfaceDarken: flat ? 0 : 0.12,
    fogStrength: flat ? 0 : 0.45,
  };
}

/** The palette key of each base's colour, by its letter. */
export const BASE_KEYS = [["A", "base_a"], ["C", "base_c"], ["G", "base_g"], ["T", "base_t"], ["U", "base_u"]] as const;

/** How long a lost graphics context may take to come back before the page falls back to ink, ms. */
const RESTORE_MS = 3000;

/**
 * The canvas is shown once its first frame is measured, dissolving over `plate` (the ink drawing
 * the page showed while loading). A lost graphics context brings the plate back while the
 * browser restores it; one that does not come back throws to the page's SpecimenBoundary.
 */
function useDrawn() {
  const [drawn, setDrawn] = useState(false);
  const [lost, setLost] = useState<"no" | "waiting" | "gone">("no");
  const [plateKept, setPlateKept] = useState(true);
  useEffect(() => {
    if (!drawn) return;
    const id = window.setTimeout(() => setPlateKept(false), 300); // after the canvas's 250 ms dissolve
    return () => window.clearTimeout(id);
  }, [drawn]);
  useEffect(() => {
    if (lost !== "waiting") return;
    const id = window.setTimeout(() => setLost("gone"), RESTORE_MS);
    return () => window.clearTimeout(id);
  }, [lost]);
  if (lost === "gone") throw new Error("the graphics context was lost and did not come back");
  const watch = useCallback((canvas: HTMLCanvasElement) => {
    canvas.addEventListener("webglcontextlost", () => setLost("waiting"));
    canvas.addEventListener("webglcontextrestored", () => {
      setLost("no");
      invalidate();
    });
  }, []);
  const onDrawn = useCallback(() => setDrawn(true), []);
  return { drawn: drawn && lost === "no", plateShown: plateKept || lost !== "no", watch, onDrawn };
}

/** Space kept between the model and the controls drawn over it, px. */
const CLEARANCE = 8;
/** Height of the cut slider's row at the foot of the canvas (codex.css .cut-bar: 10px + 32px), px. */
const CUT_ROW = 42;

/**
 * The canvas px a preset framing leaves free: under the dock, above the scale ruler and the
 * cut slider's row. Measured, because the dock wraps and the ruler hides on small screens.
 */
function useFrameReserve(root: React.RefObject<HTMLDivElement | null>, stage: React.RefObject<HTMLDivElement | null>) {
  const [frame, setFrame] = useState<FrameReserve | undefined>(undefined);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!params.ui || !el || !root.current) return;
    const measure = () => {
      const s = el.getBoundingClientRect();
      const dock = root.current?.querySelector(".dock")?.getBoundingClientRect();
      const ruler = el.querySelector(".scale");
      const r = ruler && getComputedStyle(ruler).display !== "none" ? ruler.getBoundingClientRect() : null;
      const top = dock && dock.height ? Math.ceil(dock.bottom - s.top) + CLEARANCE : 0;
      const bottom = Math.max(r ? Math.ceil(s.bottom - r.top) : 0, CUT_ROW) + CLEARANCE;
      setFrame((f) => (f && f.top === top && f.bottom === bottom ? f : { top, bottom }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const dock = root.current.querySelector(".dock");
    if (dock) ro.observe(dock);
    return () => ro.disconnect();
  }, [root, stage]);
  return frame;
}

export function Specimen({
  store,
  molecule,
  children,
  overlay,
  plate,
}: {
  store: CodexStore;
  molecule: Molecule;
  children?: React.ReactNode;
  /** Controls drawn over the canvas itself (the cut slider), inside the framing's reserve. */
  overlay?: React.ReactNode;
  /** What the stage showed before the model was drawn (codex/InkPlate.tsx): the canvas dissolves in over it. */
  plate?: React.ReactNode;
}) {
  const index = store((s) => s.index);
  const entry = store((s) => s.entry);
  const view = store((s) => s.view);
  const lod = store((s) => s.lod);
  const cam = store((s) => s.cam);
  const cut = store((s) => s.cut);
  const look = store((s) => s.look);
  const focus = store((s) => s.focus);
  const nudge = store((s) => s.nudge);
  const hasBases = molecule.bases !== null;
  const seqOpen = store((s) => readerOpen(s, hasBases)) && (hasBases || molecule.seq !== null);
  const codon = store((s) => s.codonHover ?? s.codon);
  const codonFocus = store((s) => s.codonFocus);
  const meta = molecule.meta;
  const spec = useMemo(() => viewSpec(meta, view), [meta, view]);
  const pal = index.palette;

  // One colour table per molecule: while one organism or state dissolves into another, each
  // layer keeps its own colours (roles are pack-local, so the same index can mean another role).
  // They are 2 KB each and an entry has a handful of variants, so they live as long as the page.
  const tables = useRef(new Map<MoleculeMeta, DataTexture>());
  const table = useMemo(() => {
    let tex = tables.current.get(meta);
    if (!tex) {
      tex = createTable();
      // After the pack's own roles, a column for each base's colour (the base reader's lens).
      writeRoleColors(tex, [...meta.roles, ...BASE_KEYS.map(([, key]) => key)], pal.colors);
      tables.current.set(meta, tex);
    }
    return tex;
  }, [meta, pal]);
  const baseColumns = useMemo(
    () => (hasBases && seqOpen ? Object.fromEntries(BASE_KEYS.map(([letter], i) => [letter, meta.roles.length + i])) : null),
    [hasBases, seqOpen, meta],
  );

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

  const style = useMemo(() => impostorStyle(pal, look), [pal, look]);

  const [labels, setLabels] = useState<{ items: LabelInput[] | null; w: number; h: number; sides?: LabelSides }>({
    items: null, w: 0, h: 0,
  });
  const onLabels = useCallback(
    (items: LabelInput[] | null, w: number, h: number, sides?: LabelSides) => setLabels({ items, w, h, sides }),
    [],
  );
  const ruler = useRef<ScaleRulerHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const { drawn, plateShown, watch, onDrawn } = useDrawn();
  const onScale = useCallback(
    (pxPerA: number) => {
      ruler.current?.update(pxPerA, viewport.current?.clientWidth ?? 0);
      onDrawn();
    },
    [onDrawn],
  );
  const frame = useFrameReserve(root, viewport);

  const s = store.getState();
  return (
    <div className="specimen" ref={root} data-look={look} data-drawn={drawn ? "1" : undefined}>
      <div className="specimen-stage" ref={viewport}>
      {plateShown && plate}
      <Canvas
        className="specimen-canvas"
        frameloop="demand" // draw only when something changes (XR runs its own loop)
        linear
        flat
        dpr={params.ortho ? 1 : [1, 2]}
        gl={{ antialias: true }}
        onCreated={({ gl }) => watch(gl.domElement)}
        // A click on the paper (not a drag) lets go of the selected part.
        onPointerMissed={(e) => e.type === "click" && (s.select(null), s.selectCodon(null))}
      >
        <PaperBackground hex={pal.background} />
        <XR store={xrStore}>
          <Scene
            molecule={molecule}
            entry={entry}
            spec={spec}
            lod={lod}
            cam={cam}
            cut={cut}
            ortho={params.ortho}
            animate={!reducedMotion()}
            style={style}
            table={table}
            cullBuried={params.cull}
            readyKey={`${meta.id}|${view}|${lod}`}
            focus={focus}
            codon={seqOpen ? codon : null}
            baseColumns={baseColumns}
            codonFocus={codonFocus}
            onCodonHover={seqOpen ? s.hoverCodon : undefined}
            onCodonPick={seqOpen ? s.selectCodon : undefined}
            nudge={nudge}
            frame={frame}
            onCam={s.setCam}
            onCut={s.setCut}
            onOrbiting={s.setOrbiting}
            onHover={s.hover}
            onSelect={s.toggle}
            onScale={params.ui ? onScale : undefined}
            onLabels={params.ui ? onLabels : undefined}
          />
        </XR>
      </Canvas>
      {params.ui && <LeaderLabels store={store} labels={labels.items} width={labels.w} height={labels.h} sides={labels.sides} />}
      {params.ui && <ScaleRuler ref={ruler} index={index} meta={meta} />}
      {overlay}
      </div>
      {children}
    </div>
  );
}
