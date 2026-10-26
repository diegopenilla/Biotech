import { OrbitControls, OrthographicCamera, PerspectiveCamera } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useXR } from "@react-three/xr";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { MathUtils, OrthographicCamera as OrthoCam, PerspectiveCamera as PerspCam, Vector3 } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { ViewId } from "./content/schema";
import type { ImpostorStyle } from "./render/impostor/SphereImpostorMaterial";
import { SpherePackMesh } from "./render/SpherePackMesh";
import type { Molecule } from "./useMolecule";
import { viewSpec, type ViewSpec } from "./views";

/** Desktop: 1 scene unit = 1 nm. XR: 1 Å = 2 mm, so the ~24 nm motor is ~0.5 m tall. */
const DESKTOP_SCALE = 0.1;
const XR_SCALE = 0.002;
const XR_ANCHOR = new Vector3(0, 1.25, -0.8);
const FOV = 30;

export interface SceneProps {
  molecule: Molecule;
  view: ViewId;
  lod: number;
  ortho: boolean;
  style: ImpostorStyle;
  cullBuried: boolean;
  readyKey: string;
  scaleBar: RefObject<{ bar: HTMLDivElement | null; label: HTMLSpanElement | null }>;
}

declare global {
  interface Window {
    __atlas?: Record<string, unknown>;
  }
}

export function Scene({ molecule, view, lod, ortho, style, cullBuried, readyKey, scaleBar }: SceneProps) {
  const inXR = useXR((s) => s.session != null);
  const spec = useMemo(() => viewSpec(view, molecule), [view, molecule]);
  const pack = molecule.lods[Math.min(lod, molecule.lods.length - 1)];
  useEffect(() => {
    document.body.dataset.xr = inXR ? "1" : "0";
  }, [inXR]);

  const scale = inXR ? XR_SCALE : DESKTOP_SCALE;
  const position = inXR ? XR_ANCHOR.clone().sub(spec.target.clone().multiplyScalar(XR_SCALE)) : new Vector3();

  return (
    <>
      {ortho ? (
        <OrthographicCamera makeDefault near={0.1} far={2000} />
      ) : (
        <PerspectiveCamera makeDefault fov={FOV} near={0.1} far={2000} />
      )}
      {!inXR && <OrbitControls makeDefault enableDamping={false} />}
      {!inXR && <CameraRig spec={spec} ortho={ortho} />}
      <group scale={scale} position={position}>
        <SpherePackMesh pack={pack} style={style} clip={spec.clip} cullBuried={cullBuried} />
      </group>
      {!inXR && <ScaleBarUpdater spec={spec} ortho={ortho} target={scaleBar} />}
      <ReadySignal readyKey={`${readyKey}|${inXR ? "xr" : "desktop"}`} />
    </>
  );
}

function CameraRig({ spec, ortho }: { spec: ViewSpec; ortho: boolean }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const size = useThree((s) => s.size);

  useEffect(() => {
    const s = DESKTOP_SCALE;
    const target = spec.target.clone().multiplyScalar(s);
    const [h, w] = spec.extent.map((e) => e * s);
    const aspect = size.width / size.height;
    let distance: number;
    if (ortho && camera instanceof OrthoCam) {
      camera.zoom = Math.min(size.height / h, size.width / w);
      distance = 400; // far enough to keep the whole molecule in front of the near plane
    } else {
      const t = Math.tan(MathUtils.degToRad(FOV / 2));
      distance = Math.max(h / 2 / t, w / 2 / (t * aspect));
    }
    camera.up.copy(spec.up);
    camera.position.copy(target).addScaledVector(spec.direction, distance);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    if (controls) {
      controls.target.copy(target);
      controls.update();
    }
    const halfHeightA = camera instanceof OrthoCam ? size.height / 2 / camera.zoom / s : null;
    window.__atlas = {
      ...window.__atlas,
      view: {
        id: spec.id,
        ortho,
        target: spec.target.toArray(),
        direction: spec.direction.toArray(),
        up: spec.up.toArray(),
        halfHeightA,
        viewport: [size.width, size.height],
      },
    };
  }, [spec, ortho, camera, controls, size]);
  return null;
}

const NICE_NM = [0.5, 1, 2, 5, 10, 20, 50, 100];
const _toTarget = new Vector3();

/** Live scale bar (the Scale lens seed): px per nm at the orbit target. */
function ScaleBarUpdater({ spec, ortho, target }: { spec: ViewSpec; ortho: boolean; target: SceneProps["scaleBar"] }) {
  const last = useRef("");
  useFrame(({ camera, size, controls }) => {
    const el = target.current;
    if (!el?.bar || !el.label) return;
    let pxPerUnit: number;
    if (ortho && camera instanceof OrthoCam) {
      pxPerUnit = camera.zoom;
    } else {
      const orbitTarget = (controls as OrbitControlsImpl | null)?.target ?? spec.target.clone().multiplyScalar(DESKTOP_SCALE);
      const dist = _toTarget.copy(camera.position).sub(orbitTarget).length();
      const fov = (camera as PerspCam).fov ?? FOV;
      pxPerUnit = size.height / (2 * dist * Math.tan(MathUtils.degToRad(fov / 2)));
    }
    const pxPerNm = pxPerUnit * DESKTOP_SCALE * 10;
    const nm = NICE_NM.find((n) => n * pxPerNm >= 70) ?? NICE_NM[NICE_NM.length - 1];
    const width = Math.round(nm * pxPerNm);
    const key = `${nm}:${width}`;
    if (key !== last.current) {
      last.current = key;
      el.bar.style.width = `${width}px`;
      el.label.textContent = `${nm} nm`;
    }
  });
  return null;
}

/** Sets <body data-ready> once the requested molecule/view has been drawn (used by e2e tests). */
function ReadySignal({ readyKey }: { readyKey: string }) {
  const frames = useRef(0);
  const key = useRef("");
  useFrame(() => {
    if (key.current !== readyKey) {
      key.current = readyKey;
      frames.current = 0;
      document.body.dataset.ready = "0";
    }
    if (++frames.current === 3) {
      document.body.dataset.ready = "1";
      document.body.dataset.readyKey = readyKey;
    }
  });
  return null;
}
