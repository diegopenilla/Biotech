import { OrbitControls, OrthographicCamera, PerspectiveCamera } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useXR } from "@react-three/xr";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  MathUtils,
  Matrix4,
  OrthographicCamera as OrthoCam,
  PerspectiveCamera as PerspCam,
  Quaternion,
  Raycaster,
  Vector2,
  Vector3,
  Vector4,
  type Camera,
  type DataTexture,
  type Mesh,
} from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { labelColumn, labelSides, type LabelInput, type LabelSides } from "./codex/labels";
import type { Entry } from "./content/schema";
import { baseRanges, pairBeads, pairMarks, pairOfBead } from "./content/bases";
import { codonOfBead, marksAt, residuesAt } from "./content/sequence";
import type { SpherePack } from "./io/spherePack";
import { reaim, type Cut } from "./render/cut";
import { pickSphere } from "./render/pick";
import type { ImpostorStyle } from "./render/impostor/SphereImpostorMaterial";
import { SpherePackMesh, type Fade } from "./render/SpherePackMesh";
import type { Cam } from "./state/codex";
import { camEquals } from "./state/urlHash";
import type { Molecule } from "./useMolecule";
import { camFromPose, poseFromCam, presetPose, slerpDirection, type Pose, type ViewSpec } from "./views";

/** Desktop: 1 scene unit = 1 nm. XR: the model is sized to about half a metre. */
const DESKTOP_SCALE = 0.1;
const XR_SIZE_M = 0.25;
const XR_ANCHOR = new Vector3(0, 1.25, -0.8);
const FOV = 30;
const FLIGHT_MS = 600;
/** Atoms ↔ residues, or one organism or state to another: a short screen-door dissolve. */
const FADE_MS = 250;

/** Canvas px kept clear of the model at the top (the dock) and the bottom (scale ruler, cut slider). */
export interface FrameReserve {
  top: number;
  bottom: number;
}

export interface SceneProps {
  molecule: Molecule;
  entry: Entry;
  spec: ViewSpec;
  lod: number;
  cam: Cam | null;
  /** The learner's cut (render/cut.ts); it replaces the view's own clip while set. */
  cut: Cut | null;
  ortho: boolean;
  animate: boolean;
  style: ImpostorStyle;
  /** Colour and part-state table of this molecule (each molecule has its own, so a fading one keeps its colours). */
  table: DataTexture;
  cullBuried: boolean;
  readyKey: string;
  focus: { part: string; nonce: number } | null;
  /**
   * The reader's place lit in the model: a codon's residue (gene reader), in every copy of the
   * chain the gene makes, or a base pair's two bases (base reader).
   */
  codon?: number | null;
  /** Colour a duplex's bases by letter: the table column of each letter's colour (base reader open). */
  baseColumns?: Record<string, number> | null;
  /** Bumped when the camera should turn so that codon's residue faces the reader. */
  codonFocus?: { codon: number; nonce: number } | null;
  /** While the gene reader is open: the codon of the residue under the pointer, and of one clicked. */
  onCodonHover?(codon: number | null): void;
  onCodonPick?(codon: number): void;
  nudge?: { az: number; el: number; nonce: number } | null;
  /** Space the framing keeps clear for controls drawn over the canvas. */
  frame?: FrameReserve;
  onCam(cam: Cam): void;
  /** The view turned while a cut is on: the same depth, re-aimed to face the camera. */
  onCut?(cut: Cut): void;
  onOrbiting(on: boolean): void;
  onHover(part: string | null): void;
  onSelect(part: string): void;
  onScale?(pxPerAngstrom: number): void;
  onLabels?(labels: LabelInput[] | null, width: number, height: number, sides?: LabelSides): void;
}

/** Labelled parts this model has: how many leader labels its framing may need room for. */
const labelCount = (p: SceneProps) =>
  p.entry.parts.filter((part) => part.label && p.molecule.meta.parts.some((x) => x.id === part.id && x.atoms > 0)).length;

/** Everything the probe and the anchors need: the props plus the clip actually drawn. */
type ProbeProps = SceneProps & { clip: Vector4 | null; pickPack: SpherePack };

interface Layer {
  key: string;
  pack: SpherePack;
  table: DataTexture;
}

declare global {
  interface Window {
    __atlas?: Record<string, unknown>;
  }
}

export function Scene(p: SceneProps) {
  const inXR = useXR((s) => s.session != null);
  const { molecule, spec, lod } = p;
  const level = Math.min(lod, molecule.lods.length - 1);
  const pack = molecule.lods[level];
  // While the atoms are still loading, the residue beads hold their place: the layer is keyed by
  // the level actually drawn, so the atoms dissolve in over the beads when they arrive.
  const drawn = molecule.lods.lastIndexOf(pack);
  const waiting = molecule.partial?.includes(level) ?? false;
  const pickPack = molecule.lods[Math.min(1, molecule.lods.length - 1)];
  const meshRef = useRef<Mesh>(null);
  // The plane actually drawn: the learner's cut wins over a slice view's own clip. Picking and
  // label anchors use the same one, so they work on the cut face.
  const clip = useMemo(() => (p.cut ? new Vector4(...p.cut) : spec.clip), [p.cut, spec.clip]);
  const { outgoing, fade } = useCrossFade({ key: `${molecule.path}|${drawn}`, pack, table: p.table }, p.animate);
  useEffect(() => {
    document.body.dataset.xr = inXR ? "1" : "0";
    // Margin labels are a desktop overlay; in a headset they would float meaninglessly.
    if (inXR) p.onLabels?.(null, 0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inXR]);

  const xrScale = XR_SIZE_M / (molecule.meta.measures.bounding_radius?.value ?? 200);
  const scale = inXR ? xrScale : DESKTOP_SCALE;
  const position = inXR ? XR_ANCHOR.clone().sub(spec.target.clone().multiplyScalar(xrScale)) : new Vector3();

  const beadAt = (e: ThreeEvent<PointerEvent | MouseEvent>) =>
    e.intersections.find((x) => x.object === meshRef.current)?.instanceId;
  const partAt = (e: ThreeEvent<PointerEvent | MouseEvent>) => {
    const i = beadAt(e);
    return i === undefined ? null : (molecule.meta.parts[pickPack.attr[i * 4 + 3]]?.id ?? null);
  };
  const codonAt = (e: ThreeEvent<PointerEvent | MouseEvent>) => {
    const i = beadAt(e);
    if (i === undefined) return null;
    return molecule.seq ? codonOfBead(molecule.seq, i) : molecule.bases ? pairOfBead(molecule.bases, i) : null;
  };
  // The lit residue, as sphere ranges of the level drawn (beads stand in while the atoms load).
  const seq = molecule.seq;
  const bases = molecule.bases;
  const marks = useMemo(
    () =>
      !p.codon ? null
      : seq ? marksAt(seq, p.codon, pack === pickPack)
      : bases ? pairMarks(bases, p.codon, pack === pickPack)
      : null,
    [seq, bases, p.codon, pack, pickPack],
  );
  // Bases coloured by letter, where every atom is drawn (a residue bead is base and backbone at once).
  const tints = useMemo(
    () =>
      bases && p.baseColumns && pack !== pickPack
        ? baseRanges(bases).flatMap(([s, e, l]): [number, number, number][] =>
            p.baseColumns![l] === undefined ? [] : [[s, e, p.baseColumns![l]]],
          )
        : null,
    [bases, p.baseColumns, pack, pickPack],
  );

  return (
    <>
      {p.ortho ? (
        <OrthographicCamera makeDefault near={0.1} far={4000} />
      ) : (
        <PerspectiveCamera makeDefault fov={FOV} near={0.1} far={4000} />
      )}
      {!inXR && (
        <OrbitControls
          makeDefault
          enableDamping={false}
          onStart={() => p.onOrbiting(true)}
          onEnd={() => p.onOrbiting(false)}
        />
      )}
      {!inXR && <CameraRig {...p} />}
      {!inXR && p.onCut && <CutAim cut={p.cut} pack={molecule.lods[0]} onCut={p.onCut} />}
      <group scale={scale} position={position}>
        {outgoing && (
          // Keyed by layer, so the mesh that was live keeps its geometry while it dissolves away.
          <SpherePackMesh
            key={outgoing.key}
            pack={outgoing.pack}
            pickPack={pickPack}
            style={p.style}
            table={outgoing.table}
            clip={clip}
            cullBuried={p.cullBuried}
            fade={fade}
            outgoing
          />
        )}
        <SpherePackMesh
          key={`${molecule.path}|${drawn}`}
          meshRef={meshRef}
          pack={pack}
          pickPack={pickPack}
          style={p.style}
          table={p.table}
          clip={clip}
          cullBuried={p.cullBuried}
          marks={marks}
          tints={tints}
          fade={fade}
          onPointerMove={(e) => {
            e.stopPropagation();
            p.onHover(partAt(e));
            p.onCodonHover?.(codonAt(e));
          }}
          onPointerOut={() => {
            p.onHover(null);
            p.onCodonHover?.(null);
          }}
          onClick={(e) => {
            if (e.delta > 2) return; // the end of an orbit drag, not a click
            // With the gene reader open, a residue of the gene's chain picks its codon instead of its part.
            const codon = p.onCodonPick ? codonAt(e) : null;
            if (codon) return p.onCodonPick!(codon);
            const part = partAt(e);
            if (part) p.onSelect(part);
          }}
        />
      </group>
      {!inXR && <Probe {...p} clip={clip} meshRef={meshRef} pickPack={pickPack} />}
      <ReadySignal readyKey={`${p.readyKey}|${inXR ? "xr" : "desktop"}${waiting ? "|beads" : ""}`} needsRig={!inXR} waiting={waiting} />
    </>
  );
}

/**
 * Cross-dissolve between what was drawn and what replaces it (atoms ↔ residues, another
 * organism or state). The outgoing layer stays mounted for FADE_MS while both draw their
 * complementary share of a screen-door; with reduced motion the swap is instant.
 */
function useCrossFade(layer: Layer, animate: boolean): { outgoing: Layer | null; fade: Fade } {
  const [shown, setShown] = useState(layer);
  const [outgoing, setOutgoing] = useState<Layer | null>(null);
  const fade = useRef<Fade>({ value: 1 }).current;
  const start = useRef(0);
  if (shown.key !== layer.key) {
    // Derived from the previous render (React's "adjusting state while rendering"): the next
    // frame already draws both layers at their starting shares, so nothing flashes.
    setShown(layer);
    setOutgoing(animate ? shown : null);
    fade.value = animate ? 0 : 1;
    start.current = 0;
    rig.fading = animate;
  }
  useFrame(({ invalidate }) => {
    if (!outgoing) return;
    const now = performance.now();
    if (!start.current) start.current = now;
    const t = Math.min((now - start.current) / FADE_MS, 1);
    fade.value = t * t * (3 - 2 * t); // smoothstep
    invalidate();
    if (t >= 1) {
      fade.value = 1;
      rig.fading = false;
      setOutgoing(null);
    }
  });
  useEffect(() => () => void (rig.fading = false), []);
  return { outgoing, fade };
}

const _dir = new Vector3();

/**
 * A cut faces the viewer: whenever the camera turns (an orbit, a flight to another view), the
 * plane is re-aimed along the new viewing direction at the same depth. The first placement is
 * not a turn, so a cut restored from a link stays exactly as it was shared.
 */
function CutAim({ cut, pack, onCut }: { cut: Cut | null; pack: SpherePack; onCut(cut: Cut): void }) {
  const camera = useThree((s) => s.camera);
  const last = useRef<Vector3 | null>(null);
  useFrame(() => {
    if (!rig.placed) return;
    // The model group has no rotation on the desktop, so world directions are model directions.
    const dir = camera.getWorldDirection(_dir).negate();
    if (!last.current) {
      last.current = dir.clone();
      return;
    }
    if (1 - last.current.dot(dir) < 1e-8) return; // still (orbit controls jitter by float noise)
    last.current.copy(dir);
    if (cut) onCut(reaim(pack, cut, dir.toArray()));
  });
  return null;
}

/** Shared with ReadySignal: the desktop camera has been put in place at least once; a flight or dissolve is running. */
const rig = { placed: false, flying: false, fading: false };

/** Flies the camera to the view's framing or to a stored camera, and reports user orbits. */
function CameraRig(p: SceneProps) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const size = useThree((s) => s.size);
  const flight = useRef<{ from: Pose; to: Pose; start: number } | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  const settled = useRef<Cam | null>(null);
  // The first framing (preset or restored from a link) snaps, never flies. So does any framing
  // right after the controls are rebuilt (drei recreates them when the default camera mounts).
  const placedWith = useRef<OrbitControlsImpl | null>(null);
  const aspect = size.width / size.height;
  // With labels on, presets frame the model between the label columns (only the left one on a
  // phone whose labels all fit there), and below the dock and above the scale ruler: the drawing
  // is centred in that free band (a view offset), not on the canvas, so a tall model never runs
  // under the controls.
  const columns = !p.onLabels ? 0 : labelSides(size.width, size.height, labelCount(p)) === "left" ? 1 : 2;
  const column = labelColumn(size.width);
  const fitWidth = Math.max(size.width - columns * column, columns ? size.width * 0.5 : size.width);
  const fitAspect = fitWidth / size.height;
  const top = p.frame?.top ?? 0;
  const bottom = p.frame?.bottom ?? 0;
  const fitHeight = Math.max(size.height - top - bottom, size.height * 0.5);
  const shift = Math.round((bottom - top) / 2);
  const shiftX = columns === 1 ? -Math.round(column / 2) : 0;
  // The next page's specimen starts unplaced (turning to another entry remounts the scene).
  useEffect(() => () => void (rig.placed = rig.flying = false), []);

  const desired = useMemo(
    () => (p.cam ? poseFromCam(p.cam) : presetPose(p.spec, fitAspect, FOV, fitHeight / size.height)),
    [p.cam, p.spec, fitAspect, fitHeight, size.height],
  );

  useLayoutEffect(() => {
    const cam = camera as PerspCam | OrthoCam;
    if (shift || shiftX) cam.setViewOffset(size.width, size.height, shiftX, shift, size.width, size.height);
    else cam.clearViewOffset();
    cam.updateProjectionMatrix();
    invalidate();
    return () => {
      cam.clearViewOffset();
      cam.updateProjectionMatrix();
    };
  }, [camera, size.width, size.height, shift, shiftX, invalidate]);

  const apply = (pose: Pose) => {
    const s = DESKTOP_SCALE;
    const target = pose.target.clone().multiplyScalar(s);
    camera.up.set(0, 1, 0);
    if (camera instanceof OrthoCam) {
      // Orthographic: keep the camera far back and fit the framing with zoom.
      camera.position.copy(target).addScaledVector(pose.direction, 400);
      const [h, w] = p.cam ? [pose.dist * 0.5, pose.dist * 0.5 * aspect] : p.spec.extent;
      camera.zoom = Math.min((p.cam ? size.height : fitHeight) / (h * s), fitWidth / (w * s));
    } else {
      camera.position.copy(target).addScaledVector(pose.direction, pose.dist * s);
    }
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    if (controls) controls.target.copy(target);
  };

  const currentPose = (): Pose => {
    const target = (controls?.target ?? new Vector3()).clone().divideScalar(DESKTOP_SCALE);
    const offset = camera.position.clone().divideScalar(DESKTOP_SCALE).sub(target);
    return { target, direction: offset.clone().normalize(), dist: offset.length() };
  };

  // New destination: fly there (or jump, with reduced motion / first frame).
  // Wait for the orbit controls: placing the camera before they mount lets them re-aim it.
  useEffect(() => {
    if (!controls) return;
    if (p.cam && camEquals(p.cam, settled.current)) return; // the user just put the camera here
    const first = placedWith.current !== controls;
    placedWith.current = controls;
    rig.placed = true;
    if (!p.animate || first) {
      apply(desired);
      controls.update();
      flight.current = null;
      rig.flying = false;
    } else {
      flight.current = { from: currentPose(), to: desired, start: performance.now() };
      rig.flying = true;
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desired, controls, camera]);

  // A live word asked to frame a part: keep the viewing direction, centre the part.
  useEffect(() => {
    if (!p.focus) return;
    const part = p.molecule.meta.parts.find((x) => x.id === p.focus!.part);
    if (!part?.centroid || !part.radius) return;
    const cur = currentPose();
    const t = Math.tan(MathUtils.degToRad(FOV / 2));
    const dist = Math.max((part.radius * 1.5) / t, (part.radius * 1.5) / (t * aspect));
    p.onCam(camFromPose({ target: new Vector3(...part.centroid), direction: cur.direction, dist }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.focus?.nonce]);

  // A codon was picked in the reader: turn the model so its residue faces the reader, keeping
  // the framing. Of several copies of the chain, the one needing the smallest turn.
  useEffect(() => {
    const { seq, bases } = p.molecule;
    const pick = p.molecule.lods[Math.min(1, p.molecule.lods.length - 1)];
    if (!p.codonFocus || !pick || !(seq || bases)) return;
    const cur = currentPose();
    let best: Vector3 | null = null;
    const beads = seq
      ? residuesAt(seq, p.codonFocus.codon).map(({ chain, k }) => chain.bead0 + k)
      : pairBeads(bases!, p.codonFocus.codon);
    for (const bead of beads) {
      const out = new Vector3().fromArray(pick.xyzr, bead * 4).sub(cur.target);
      if (out.length() < 1) continue; // at the middle: every direction is as good
      out.normalize();
      if (!best || out.dot(cur.direction) > best.dot(cur.direction)) best = out;
    }
    if (best) p.onCam(camFromPose({ target: cur.target, direction: best, dist: cur.dist }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.codonFocus?.nonce]);

  // Keyboard orbit: turn around the current target.
  useEffect(() => {
    if (!p.nudge) return;
    const cam = camFromPose(currentPose());
    p.onCam({ ...cam, az: cam.az + p.nudge.az, el: MathUtils.clamp(cam.el + p.nudge.el, -89, 89) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.nudge?.nonce]);

  // Report where the user left the camera after an orbit.
  useEffect(() => {
    if (!controls) return;
    const onEnd = () => {
      const cam = camFromPose(currentPose());
      settled.current = cam;
      p.onCam(cam);
    };
    controls.addEventListener("end", onEnd);
    return () => controls.removeEventListener("end", onEnd);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controls]);

  useFrame(({ invalidate }) => {
    const f = flight.current;
    if (!f) return;
    invalidate();
    const t = Math.min((performance.now() - f.start) / FLIGHT_MS, 1);
    const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2; // ease-in-out
    apply({
      target: f.from.target.clone().lerp(f.to.target, e),
      direction: slerpDirection(f.from.direction, f.to.direction, e),
      dist: MathUtils.lerp(f.from.dist, f.to.dist, e),
    });
    if (t >= 1) {
      flight.current = null;
      rig.flying = false;
      controls?.update();
    }
  });

  // Exposed for tests and the "copy view" tooling.
  useEffect(() => {
    window.__atlas = {
      ...window.__atlas,
      view: {
        id: p.spec.id,
        ortho: camera instanceof OrthoCam,
        target: p.spec.target.toArray(),
        direction: p.spec.direction.toArray(),
        halfHeightA: camera instanceof OrthoCam ? size.height / 2 / camera.zoom / DESKTOP_SCALE : null,
        viewport: [size.width, size.height],
      },
      camera: () => camFromPose(currentPose()),
    };
  });
  return null;
}

const _ndc = new Vector3();
const _world = new Vector3();
const _normal = new Vector3();
const _toCam = new Vector3();
const _viewDir = new Vector3();
const _inv = new Matrix4();
const _raycaster = new Raycaster();
const _v2 = new Vector2();

/**
 * Per-frame probe: scale (px per Å at the target), label anchors once the camera
 * has settled, and the picking hook used by tests.
 */
function Probe(p: ProbeProps & { meshRef: RefObject<Mesh | null> }) {
  const lastScale = useRef(0);
  const lastLayoutKey = useRef("");
  const stillFrames = useRef(0);
  const lastPos = useRef(new Vector3(Infinity, 0, 0));
  const lastQuat = useRef(new Quaternion());
  const lastSize = useRef<[number, number]>([0, 0]);
  const camEpoch = useRef(0);
  const { camera, size } = useThree();
  const clip = p.clip;
  // Residue beads of each part: extra label-anchor candidates on big parts and on cut faces.
  const beadsByPart = useMemo(() => {
    const out: number[][] = p.molecule.meta.parts.map(() => []);
    for (let i = 0; i < p.pickPack.count; i++) out[p.pickPack.attr[i * 4 + 3]]?.push(i);
    return out;
  }, [p.pickPack, p.molecule]);

  /** What a click at canvas px (x, y) hits: the part, and the residue bead (Å, model frame). */
  const pickHit = (x: number, y: number): { part: string; bead: number[]; codon?: number } | null => {
    const mesh = p.meshRef.current;
    if (!mesh) return null;
    _raycaster.setFromCamera(_v2.set((x / size.width) * 2 - 1, -(y / size.height) * 2 + 1), camera);
    const hits = _raycaster.intersectObject(mesh, false);
    const i = hits[0]?.instanceId;
    const part = i === undefined ? null : p.molecule.meta.parts[p.pickPack.attr[i * 4 + 3]]?.id;
    if (!part) return null;
    const codon = p.molecule.seq ? codonOfBead(p.molecule.seq, i!) : p.molecule.bases ? pairOfBead(p.molecule.bases, i!) : null;
    return { part, bead: [...p.pickPack.xyzr.subarray(i! * 4, i! * 4 + 3)], ...(codon ? { codon } : {}) };
  };

  useEffect(() => {
    window.__atlas = {
      ...window.__atlas,
      pick: (x: number, y: number) => pickHit(x, y)?.part ?? null,
      pickHit,
      project: (part: string) => {
        const c = p.molecule.meta.parts.find((x) => x.id === part)?.centroid;
        const mesh = p.meshRef.current;
        if (!c || !mesh) return null;
        _world.set(...c).applyMatrix4(mesh.matrixWorld).project(camera);
        return [((_world.x + 1) / 2) * size.width, ((1 - _world.y) / 2) * size.height];
      },
      /** Canvas px of each residue bead a codon became (one per copy of the gene's chain). */
      projectCodon: (codon: number) => {
        const mesh = p.meshRef.current;
        const { seq, bases } = p.molecule;
        if (!mesh || !(seq || bases)) return [];
        const beads = seq ? residuesAt(seq, codon).map(({ chain, k }) => chain.bead0 + k) : pairBeads(bases!, codon);
        return beads.map((bead) => {
          _world.fromArray(p.pickPack.xyzr, bead * 4).applyMatrix4(mesh.matrixWorld).project(camera);
          return [((_world.x + 1) / 2) * size.width, ((1 - _world.y) / 2) * size.height];
        });
      },
    };
  });

  useFrame(({ invalidate }) => {
    const mesh = p.meshRef.current;
    if (!mesh) return;
    // Scale: px per Å at the orbit target.
    let pxPerA: number;
    if (camera instanceof OrthoCam) {
      pxPerA = camera.zoom * DESKTOP_SCALE;
    } else {
      const fov = (camera as PerspCam).fov ?? FOV;
      const dist = camera.position.distanceTo(_world.copy(p.spec.target).multiplyScalar(DESKTOP_SCALE));
      pxPerA = (size.height / (2 * dist * Math.tan(MathUtils.degToRad(fov / 2)))) * DESKTOP_SCALE;
    }
    if (Math.abs(pxPerA - lastScale.current) > lastScale.current * 0.005) {
      lastScale.current = pxPerA;
      p.onScale?.(pxPerA);
    }

    if (!p.onLabels) return;
    // Labels: hidden while the camera moves, re-inked once it has been still for a few frames.
    // Movement is judged with a tolerance: OrbitControls' per-frame update can jitter the
    // camera by float noise (notably looking straight down), which must not count as moving.
    const moved =
      camera.position.distanceTo(lastPos.current) > 1e-4 * Math.max(1, camera.position.length()) ||
      1 - Math.abs(camera.quaternion.dot(lastQuat.current)) > 1e-8 ||
      size.width !== lastSize.current[0] ||
      size.height !== lastSize.current[1];
    if (moved) {
      lastPos.current.copy(camera.position);
      lastQuat.current.copy(camera.quaternion);
      lastSize.current = [size.width, size.height];
      camEpoch.current++;
      stillFrames.current = 0;
      if (lastLayoutKey.current) {
        lastLayoutKey.current = "";
        p.onLabels(null, size.width, size.height);
      }
      invalidate();
      return;
    }
    const camKey = String(camEpoch.current);
    const layoutKey = `${camKey}|${p.molecule.meta.id}|${p.spec.id}|${p.lod}`;
    if (layoutKey === lastLayoutKey.current) return;
    if (++stillFrames.current < 3) {
      invalidate(); // keep drawing until the camera has visibly settled
      return;
    }
    lastLayoutKey.current = layoutKey;
    const sides = labelSides(size.width, size.height, labelCount(p));
    p.onLabels(placeAnchors(p, beadsByPart, mesh, camera, size.width, size.height, sides), size.width, size.height, sides);
  });

  // The anchor computation depends on the clip plane, detail level and model too. Labels
  // drawn for the old ones may point at atoms that are gone, so they go until re-inked.
  const invalidateAll = useThree((s) => s.invalidate);
  useEffect(() => {
    if (lastLayoutKey.current) p.onLabels?.(null, size.width, size.height);
    lastLayoutKey.current = "";
    stillFrames.current = 0;
    invalidateAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip, p.lod, p.molecule, invalidateAll]);

  return null;
}

const BEAD_CANDIDATES = 24;
const CUT_DEPTH = 4; // Å below the cut plane that count as the cut face

/**
 * Pick one visible anchor per labelled part. Candidates are the pipeline's surface
 * anchors plus a stride of the part's residue beads (and, in a slab view, beads on the
 * cut face). A candidate counts when it faces the camera and the first thing on its
 * line of sight is the same part, at that depth. Candidates towards the labels' margin win
 * (outward, or leftward when they all sit on the left), so leaders stay short.
 */
function placeAnchors(
  p: ProbeProps,
  beadsByPart: number[][],
  mesh: Mesh,
  camera: Camera,
  width: number,
  height: number,
  sides: LabelSides,
): LabelInput[] {
  const out: LabelInput[] = [];
  const clip = p.clip;
  const cull = p.cullBuried && !clip;
  const beads = p.pickPack.xyzr;
  _inv.copy(mesh.matrixWorld).invert();
  const camModel = camera.position.clone().applyMatrix4(_inv);
  const ortho = camera instanceof OrthoCam;
  if (ortho) camera.getWorldDirection(_viewDir).negate();

  for (const part of p.entry.parts) {
    if (!part.label) continue;
    const k = p.molecule.meta.parts.findIndex((x) => x.id === part.id);
    const meta = p.molecule.meta.parts[k];
    if (!meta?.atoms || !meta.centroid) continue;
    const [cx, cy, cz] = meta.centroid;

    const candidates: number[][] = [...(meta.anchors ?? [])];
    const own = beadsByPart[k] ?? [];
    const step = Math.max(1, Math.ceil(own.length / BEAD_CANDIDATES));
    for (let j = 0; j < own.length; j += step) {
      const i = own[j];
      const x = beads[i * 4], y = beads[i * 4 + 1], z = beads[i * 4 + 2];
      const len = Math.hypot(x - cx, y - cy, z - cz) || 1;
      candidates.push([x, y, z, (x - cx) / len, (y - cy) / len, (z - cz) / len]);
    }
    if (clip) {
      const onCut = own.filter((i) => {
        const h = beads[i * 4] * clip.x + beads[i * 4 + 1] * clip.y + beads[i * 4 + 2] * clip.z;
        return h <= clip.w && h >= clip.w - CUT_DEPTH;
      });
      const cutStep = Math.max(1, Math.ceil(onCut.length / BEAD_CANDIDATES));
      for (let j = 0; j < onCut.length; j += cutStep) {
        const i = onCut[j];
        candidates.push([beads[i * 4], beads[i * 4 + 1], beads[i * 4 + 2], clip.x, clip.y, clip.z]);
      }
    }

    let best: { score: number; x: number; y: number } | null = null;
    for (const a of candidates) {
      _world.set(a[0], a[1], a[2]).applyMatrix4(mesh.matrixWorld);
      _ndc.copy(_world).project(camera);
      if (Math.abs(_ndc.x) > 0.98 || Math.abs(_ndc.y) > 0.98 || _ndc.z > 1) continue;
      _normal.set(a[3], a[4], a[5]);
      if (ortho) _toCam.copy(_viewDir);
      else _toCam.copy(camModel).sub(_world.set(a[0], a[1], a[2])).normalize();
      const facing = _normal.dot(_toCam);
      if (facing < 0.1) continue;
      _raycaster.setFromCamera(_v2.set(_ndc.x, _ndc.y), camera);
      const ray = _raycaster.ray.clone().applyMatrix4(_inv);
      const hit = pickSphere(p.pickPack, ray.origin, ray.direction, clip, cull);
      if (!hit || p.pickPack.attr[hit.index * 4 + 3] !== k) continue;
      const tAnchor = _world.set(a[0], a[1], a[2]).sub(ray.origin).dot(ray.direction);
      if (Math.abs(hit.t - tAnchor) > 8) continue;
      const x = ((_ndc.x + 1) / 2) * width;
      const y = ((1 - _ndc.y) / 2) * height;
      const outward = sides === "left" ? 1 - x / width : Math.abs(x - width / 2) / (width / 2);
      const score = facing + 0.6 * outward;
      if (!best || score > best.score) best = { score, x, y };
    }
    if (best) out.push({ part: part.id, text: part.name, short: part.short, ax: best.x, ay: best.y });
  }
  return out;
}

/**
 * Sets <body data-ready> once the requested framing has been drawn (used by e2e tests). Not
 * while `waiting`: residue beads standing in for atoms still on their way are not that framing.
 */
function ReadySignal({ readyKey, needsRig, waiting }: { readyKey: string; needsRig: boolean; waiting: boolean }) {
  const frames = useRef(0);
  const key = useRef("");
  useFrame(({ invalidate }) => {
    if (key.current !== readyKey) {
      key.current = readyKey;
      frames.current = 0;
      document.body.dataset.ready = "0";
    }
    if (waiting) return;
    if (frames.current < 3) invalidate();
    if (document.fonts && document.fonts.status !== "loaded") return;
    if (rig.fading || (needsRig && (!rig.placed || rig.flying))) return void invalidate();
    if (++frames.current === 3) {
      document.body.dataset.ready = "1";
      document.body.dataset.readyKey = readyKey;
    }
  });
  return null;
}
