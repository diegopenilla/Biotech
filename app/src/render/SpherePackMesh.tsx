import { invalidate, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Ray,
  Sphere,
  Vector3,
  Vector4,
  type Camera,
  type DataTexture,
  type Intersection,
  type Mesh,
  type Raycaster,
  type WebGLRenderer,
} from "three";
import type { SpherePack } from "../io/spherePack";
import { createSphereImpostorMaterial, DISABLED_CLIP, type ImpostorStyle } from "./impostor/SphereImpostorMaterial";
import { pickSphere } from "./pick";

const QUAD = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
const _viewport = new Vector4();
const _modelView = new Matrix4();
const _inverse = new Matrix4();
const _ray = new Ray();
const _center = new Vector3();
const _normal = new Vector3();

function buildGeometry(pack: SpherePack): InstancedBufferGeometry {
  const geo = new InstancedBufferGeometry();
  geo.setAttribute("position", new BufferAttribute(QUAD, 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute("aSphere", new InstancedBufferAttribute(pack.xyzr, 4));
  geo.setAttribute("aAttr", new InstancedBufferAttribute(pack.attr, 4));
  geo.instanceCount = pack.count;

  // Bounding sphere in model space (Å) for frustum culling and depth fog.
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const p = new Vector3();
  for (let i = 0; i < pack.count; i++) {
    p.fromArray(pack.xyzr, i * 4);
    min.min(p);
    max.max(p);
  }
  const center = min.clone().add(max).multiplyScalar(0.5);
  let radius = 0;
  for (let i = 0; i < pack.count; i++) {
    radius = Math.max(radius, p.fromArray(pack.xyzr, i * 4).distanceTo(center) + pack.xyzr[i * 4 + 3]);
  }
  geo.boundingSphere = new Sphere(center, radius);
  return geo;
}

/** Progress of a cross-dissolve, shared by the two layers taking part (1 = not fading). */
export interface Fade {
  value: number;
}

export interface SpherePackMeshProps {
  pack: SpherePack;
  /** Coarser pack used for picking (one bead per residue). */
  pickPack: SpherePack;
  style: ImpostorStyle;
  table: DataTexture;
  /** Model-space clip plane (Å); spheres with dot(xyz, n) > w are removed. */
  clip?: Vector4 | null;
  cullBuried?: boolean;
  /** Cross-dissolve: this layer draws its share of a 4×4 screen-door (dither.glsl). */
  fade?: Fade;
  /** The layer being dissolved away: it keeps the pixels the incoming one leaves, and is never picked. */
  outgoing?: boolean;
  onPointerMove?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  meshRef?: React.RefObject<Mesh | null>;
}

export function SpherePackMesh({
  pack,
  pickPack,
  style,
  table,
  clip = null,
  cullBuried = true,
  fade,
  outgoing = false,
  onPointerMove,
  onPointerOut,
  onClick,
  meshRef: externalRef,
}: SpherePackMeshProps) {
  const geometry = useMemo(() => buildGeometry(pack), [pack]);
  const material = useMemo(() => createSphereImpostorMaterial(style, table), [style, table]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  const meshRef = useRef<Mesh>(null);
  const cull = cullBuried && !clip; // a clip plane exposes the interior, so buried atoms must be drawn

  // The caller's ref follows whichever layer is the live one (a layer keeps its mesh while it fades out).
  useEffect(() => {
    if (!externalRef) return;
    externalRef.current = meshRef.current;
    return () => {
      if (externalRef.current === meshRef.current) externalRef.current = null;
    };
  }, [externalRef]);

  useEffect(() => {
    material.uniforms.uClip.value.copy(clip ?? DISABLED_CLIP);
    material.uniforms.uCullBuried.value = cull ? 1 : 0;
    // AO was baked for the intact molecule; on a cut face it only adds speckle, so slabs are drawn flat.
    material.uniforms.uAOStrength.value = clip ? 0 : style.aoStrength;
    material.uniforms.uShade.value = clip ? 0 : style.shade;
    material.uniforms.uFadeOut.value = outgoing ? 1 : 0;
    invalidate();
  }, [material, clip, cull, style, outgoing]);

  // Picking: R3F pointer events (and later XR controller rays) call this instead of
  // testing the billboard quads. Uses the residue beads, respecting clip and culling.
  // A layer fading out is never hit: picking and labels belong to the incoming molecule.
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.raycast = (raycaster: Raycaster, intersects: Intersection[]) => {
      if (outgoing) return;
      _inverse.copy(mesh.matrixWorld).invert();
      _ray.copy(raycaster.ray).applyMatrix4(_inverse);
      const hit = pickSphere(pickPack, _ray.origin, _ray.direction, clip, cull);
      if (!hit) return;
      const point = _ray.at(hit.t, new Vector3()).applyMatrix4(mesh.matrixWorld);
      intersects.push({ distance: raycaster.ray.origin.distanceTo(point), point, object: mesh, instanceId: hit.index });
    };
  }, [pickPack, clip, cull, outgoing]);

  const onBeforeRender = (renderer: WebGLRenderer, _scene: unknown, camera: Camera) => {
    const u = material.uniforms;
    renderer.getCurrentViewport(_viewport);
    u.uViewportHeight.value = _viewport.w;
    u.uFade.value = fade?.value ?? 1;
    // Depth fog spans the molecule's own depth range, whatever the zoom or scale band.
    const bs = geometry.boundingSphere!;
    _modelView.multiplyMatrices(camera.matrixWorldInverse, meshRef.current!.matrixWorld);
    const scale = _modelView.getMaxScaleOnAxis();
    const depth = -_center.copy(bs.center).applyMatrix4(_modelView).z;
    if (clip) {
      // Slab view: fog starts at the cut face, the nearest visible surface.
      const n = _normal.set(clip.x, clip.y, clip.z);
      _center.copy(bs.center).addScaledVector(n, clip.w - n.dot(bs.center));
      u.uFogNear.value = -_center.applyMatrix4(_modelView).z;
    } else {
      u.uFogNear.value = depth - 0.2 * bs.radius * scale;
    }
    u.uFogFar.value = u.uFogNear.value + 1.2 * bs.radius * scale;
    material.uniformsNeedUpdate = true;
  };

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      onBeforeRender={onBeforeRender}
      onPointerMove={outgoing ? undefined : onPointerMove}
      onPointerOut={outgoing ? undefined : onPointerOut}
      onClick={outgoing ? undefined : onClick}
    />
  );
}
