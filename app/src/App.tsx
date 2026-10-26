import { Canvas, useThree } from "@react-three/fiber";
import { createXRStore, XR } from "@react-three/xr";
import { useEffect, useMemo, useRef, useState } from "react";
import { Color, LinearSRGBColorSpace } from "three";
import { chapter, hexToRgb, palette } from "./content/load";
import type { ViewId } from "./content/schema";
import type { ImpostorStyle } from "./render/impostor/SphereImpostorMaterial";
import { Scene } from "./Scene";
import { Panel } from "./ui/Panel";
import { useMolecule } from "./useMolecule";
import { VIEW_IDS } from "./views";

/**
 * URL parameters (used by tests and for sharing a framing):
 *   entity=<chapter entity id>  view=side|top|membrane  lod=0|1  stop=<tour index>
 *   ortho=1  ui=0  flat=1 (no halo/AO/shade/fog/seams)  halo=0  cull=0  xremu=1
 */
function readParams() {
  const q = new URLSearchParams(window.location.search);
  const flag = (k: string, dflt: boolean) => (q.has(k) ? q.get(k) !== "0" : dflt);
  const flat = flag("flat", false);
  const view = q.get("view") as ViewId | null;
  return {
    entity: q.get("entity"),
    view: view && VIEW_IDS.includes(view) ? view : null,
    lod: q.has("lod") ? Number(q.get("lod")) : null,
    stop: q.has("stop") ? Number(q.get("stop")) : null,
    ortho: flag("ortho", false),
    ui: flag("ui", true),
    flat,
    halo: flag("halo", !flat),
    cull: flag("cull", true),
    xremu: flag("xremu", false),
  };
}

const params = readParams();
if (params.xremu && navigator.xr) {
  // Desktop Chrome exposes a native XRSystem even with no headset attached, which stops
  // the emulator from installing. Hide it so ?xremu=1 always gets the emulated Quest.
  Object.defineProperty(navigator, "xr", { value: undefined, configurable: true });
}
const xrStore = createXRStore({
  // Controller/hand models are self-hosted (public/xr-profiles), so VR needs no CDN.
  baseAssetPath: new URL(`${import.meta.env.BASE_URL}xr-profiles/`, window.location.href).href,
  defaultControllerProfileId: "meta-quest-touch-plus",
  // No synthetic room: it is fetched from a CDN and would show passthrough scenery, not our scene.
  emulate: params.xremu ? { type: "metaQuest3", syntheticEnvironment: false } : false,
});

/** Background set without colour conversion so it matches the palette hex (and the fog target) exactly. */
function PaperBackground() {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    scene.background = new Color().setRGB(...hexToRgb(palette.background), LinearSRGBColorSpace);
  }, [scene]);
  return null;
}

export function App() {
  const firstStop = chapter.tour[params.stop ?? 0] ?? chapter.tour[0];
  const [stopIndex, setStopIndex] = useState(chapter.tour.indexOf(firstStop));
  const [entityId, setEntityId] = useState(params.entity ?? firstStop.entity);
  const [view, setView] = useState<ViewId>(params.view ?? firstStop.view);
  const [lod, setLod] = useState(params.lod ?? firstStop.lod);

  const entity = chapter.entities.find((e) => e.id === entityId) ?? chapter.entities[0];
  const { molecule, error } = useMolecule(entity.pack);
  const scaleBar = useRef<{ bar: HTMLDivElement | null; label: HTMLSpanElement | null }>({ bar: null, label: null });

  const style = useMemo<ImpostorStyle>(() => {
    const byId = new Map(palette.keys.map((k) => [k.id, k.color]));
    const keys = molecule?.meta.palette_keys ?? palette.keys.map((k) => k.id);
    return {
      palette: keys.map((id) => hexToRgb(byId.get(id) ?? "#ff00ff")),
      outline: hexToRgb(palette.outline),
      background: hexToRgb(palette.background),
      haloPx: params.halo ? 1.6 : 0,
      haloDepth: 4,
      aoStrength: params.flat ? 0 : 0.55,
      shade: params.flat ? 0 : 0.5,
      interfaceDarken: params.flat ? 0 : 0.12,
      fogStrength: params.flat ? 0 : 0.45,
    };
  }, [molecule?.meta.palette_keys]);

  const goToStop = (i: number) => {
    const stop = chapter.tour[i];
    setStopIndex(i);
    setEntityId(stop.entity);
    setView(stop.view);
    setLod(stop.lod);
  };

  // While the next organism loads, keep drawing the previous one.
  const current = molecule && molecule.meta.id === entity.pack ? molecule : null;

  return (
    <div className="app">
      <Canvas
        className="viewport"
        linear
        flat
        dpr={params.ortho ? 1 : [1, 2]}
        gl={{ antialias: true }}
      >
        <PaperBackground />
        <XR store={xrStore}>
          {molecule && (
            <Scene
              molecule={molecule}
              view={view}
              lod={lod}
              ortho={params.ortho}
              style={style}
              cullBuried={params.cull}
              readyKey={`${molecule.meta.id}|${view}|${lod}`}
              scaleBar={scaleBar}
            />
          )}
        </XR>
      </Canvas>

      {params.ui && (
        <>
          <Panel
            chapter={chapter}
            entityId={entity.id}
            onEntity={setEntityId}
            view={view}
            onView={setView}
            lod={lod}
            onLod={setLod}
            stopIndex={stopIndex}
            onStop={goToStop}
            molecule={current}
            onEnterVR={() => xrStore.enterVR()}
          />
          <div className="scalebar" aria-label="Scale bar">
            <div className="scalebar-bar" ref={(el) => void (scaleBar.current.bar = el)} />
            <span ref={(el) => void (scaleBar.current.label = el)} />
          </div>
        </>
      )}
      {error && <div className="error">Could not load {entity.pack}: {error}</div>}
    </div>
  );
}
