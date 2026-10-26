import { useEffect, useMemo, useRef } from "react";
import {
  BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Sphere,
  Vector3,
  Vector4,
  type Camera,
  type Mesh,
  type WebGLRenderer,
} from "three";
import type { SpherePack } from "../io/spherePack";
import { createSphereImpostorMaterial, DISABLED_CLIP, type ImpostorStyle } from "./impostor/SphereImpostorMaterial";

const QUAD = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
const _viewport = new Vector4();
const _modelView = new Matrix4();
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

export interface SpherePackMeshProps {
  pack: SpherePack;
  style: ImpostorStyle;
  /** Model-space clip plane (Å); spheres with dot(xyz, n) > w are removed. */
  clip?: Vector4 | null;
  cullBuried?: boolean;
}

export function SpherePackMesh({ pack, style, clip = null, cullBuried = true }: SpherePackMeshProps) {
  const geometry = useMemo(() => buildGeometry(pack), [pack]);
  const material = useMemo(() => createSphereImpostorMaterial(style), [style]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);

  useEffect(() => {
    material.uniforms.uClip.value.copy(clip ?? DISABLED_CLIP);
    // A clip plane exposes the interior, so buried atoms must be drawn.
    material.uniforms.uCullBuried.value = cullBuried && !clip ? 1 : 0;
    // AO was baked for the intact molecule; on a cut face it only adds speckle, so slabs are drawn flat.
    material.uniforms.uAOStrength.value = clip ? 0 : style.aoStrength;
    material.uniforms.uShade.value = clip ? 0 : style.shade;
  }, [material, clip, cullBuried, style]);

  const meshRef = useRef<Mesh>(null);
  const onBeforeRender = (renderer: WebGLRenderer, _scene: unknown, camera: Camera) => {
    const u = material.uniforms;
    renderer.getCurrentViewport(_viewport);
    u.uViewportHeight.value = _viewport.w;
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
    <mesh ref={meshRef} geometry={geometry} material={material} onBeforeRender={onBeforeRender} />
  );
}
