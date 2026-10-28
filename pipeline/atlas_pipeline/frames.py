"""Canonical-frame strategies. A frame is (origin, R) with canonical = (src - origin) @ R.T,
R's rows being the canonical x, y, z axes (right-handed)."""

from __future__ import annotations

import numpy as np

from .content import ContentError


def _first_present(names: list[str], present: dict[str, np.ndarray]) -> np.ndarray | None:
    for n in names:
        if n in present and present[n].any():
            return present[n]
    return None


def _union(names: list[str], masks: dict[str, np.ndarray], n: int) -> np.ndarray:
    m = np.zeros(n, dtype=bool)
    for name in names:
        if name in masks:
            m |= masks[name]
    return m


def _orthonormal(y: np.ndarray, toward: np.ndarray) -> np.ndarray:
    x = toward - np.dot(toward, y) * y
    norm = np.linalg.norm(x)
    if norm < 1e-6:
        raise ContentError("frame: x direction is parallel to the up axis")
    x /= norm
    return np.stack([x, y, np.cross(x, y)])


def ring_axis(xyz: np.ndarray, part_masks: dict[str, np.ndarray], chain_idx: np.ndarray, spec: dict):
    """Origin at the ring's centre; +Y normal to the plane of the ring's subunit
    centroids, oriented towards `up_toward`; +X towards the first present `x_toward`."""
    ring = part_masks.get(spec["ring"])
    if ring is None or not ring.any():
        raise ContentError(f"frame ring_axis: ring part {spec['ring']} has no atoms")
    centroids = np.array([xyz[ring & (chain_idx == c)].mean(axis=0) for c in np.unique(chain_idx[ring])])
    if len(centroids) < 3:
        raise ContentError("frame ring_axis: ring needs at least 3 subunits")
    origin = centroids.mean(axis=0)
    y = np.linalg.svd(centroids - origin)[2][2]
    up = _union(spec["up_toward"], part_masks, len(xyz))
    if np.dot(xyz[up].mean(axis=0) - origin, y) < 0:
        y = -y
    side = _first_present(spec["x_toward"], part_masks)
    if side is None:
        raise ContentError("frame ring_axis: none of x_toward is present")
    return origin, _orthonormal(y, xyz[side].mean(axis=0) - origin)


def principal(xyz: np.ndarray, part_masks: dict[str, np.ndarray], chain_idx: np.ndarray, spec: dict):
    """Origin at the centroid; +Y from `up_from` towards `up_toward` (or the longest
    principal axis, sign fixed by skew); +X the largest remaining principal axis, sign
    fixed by skew."""
    origin = xyz.mean(axis=0)
    centered = xyz - origin
    axes = np.linalg.svd(centered, full_matrices=False)[2]
    if "up_toward" in spec:
        a = _union(spec.get("up_from", []), part_masks, len(xyz))
        b = _union(spec["up_toward"], part_masks, len(xyz))
        start = xyz[a].mean(axis=0) if a.any() else origin
        y = xyz[b].mean(axis=0) - start
        y /= np.linalg.norm(y)
    else:
        # An SVD axis has no fixed sign (it may differ between LAPACK builds): fix it by skew.
        y = axes[0]
        if np.mean((centered @ y) ** 3) < 0:
            y = -y
    # Largest-variance direction perpendicular to y.
    perp = centered - np.outer(centered @ y, y)
    x = np.linalg.svd(perp, full_matrices=False)[2][0]
    if np.mean((perp @ x) ** 3) < 0:  # deterministic sign
        x = -x
    return origin, _orthonormal(y, x)


STRATEGIES = {"ring_axis": ring_axis, "principal": principal}


def canonical_frame(xyz, part_masks, chain_idx, spec):
    try:
        fn = STRATEGIES[spec["strategy"]]
    except KeyError as e:
        raise ContentError(f"unknown frame strategy {spec.get('strategy')}") from e
    origin, rot = fn(xyz, part_masks, chain_idx, spec)
    assert np.linalg.det(rot) > 0.999, "frame must be right-handed"
    return origin, rot
