"""Resolve recipe views (elevations, slab slices, orbit turnaround) to concrete
camera framings in the canonical frame, so the app only applies numbers."""

from __future__ import annotations

import math

import numpy as np

from .content import ContentError

MARGIN = 1.08


def _unit(v: np.ndarray) -> np.ndarray:
    # Not np.linalg.norm: its BLAS dot can differ in the last bit between platforms.
    return v / math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])


def basis(direction, up) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(right, screen_up, toward_camera) for a camera looking along -direction."""
    d = _unit(np.asarray(direction, dtype=np.float64))
    right = _unit(np.cross(np.asarray(up, dtype=np.float64), d))
    return right, np.cross(d, right), d


def _frame(xyz, radii, direction, up, plane_point=None):
    right, up_s, d = basis(direction, up)
    u, v = xyz @ right, xyz @ up_s
    u0, u1 = (u - radii).min(), (u + radii).max()
    v0, v1 = (v - radii).min(), (v + radii).max()
    depth = (xyz @ d).mean() if plane_point is None else plane_point
    target = right * (u0 + u1) / 2 + up_s * (v0 + v1) / 2 + d * depth
    return target, [float((v1 - v0) * MARGIN), float((u1 - u0) * MARGIN)]


def _r(a) -> list[float]:
    return [round(float(x), 3) for x in a]


def resolve(views: list[dict], orbit: dict, xyz, radii, masks) -> tuple[list[dict], list[dict]]:
    out = []
    for v in views:
        if v["kind"] == "elevation":
            target, extent = _frame(xyz, radii, v["direction"], v["up"])
            out.append({"id": v["id"], "label": v["label"], "kind": "elevation", "target": _r(target),
                        "direction": _r(basis(v["direction"], v["up"])[2]), "up": _r(v["up"]),
                        "extent": _r(extent), "clip": None})
            continue
        n = np.asarray(v["normal"], dtype=np.float64)
        n /= np.linalg.norm(n)
        through = v["through"]
        if "y" in through:
            w = float(through["y"])
        else:
            sel = np.zeros(len(xyz), dtype=bool)
            for p in through["centroid"]:
                sel |= masks.get(p, False)
            if not sel.any():
                raise ContentError(f"view {v['id']}: centroid parts have no atoms")
            w = float(xyz[sel].mean(axis=0) @ n)
        h = xyz @ n
        slab = (h <= w) & (h >= w - v.get("depth", 28))
        up = (0.0, 0.0, -1.0) if abs(n[1]) > 0.99 else (0.0, 1.0, 0.0)
        target, extent = _frame(xyz[slab], radii[slab], n, up, plane_point=w)
        out.append({"id": v["id"], "label": v["label"], "kind": "slice", "target": _r(target),
                    "direction": _r(n), "up": _r(up), "extent": _r(extent), "clip": _r([*n, w])})

    turns = []
    steps = int(orbit.get("steps", 8))
    for i in range(steps):
        theta = 2 * np.pi * i / steps
        direction = (np.sin(theta), 0.0, np.cos(theta))
        target, extent = _frame(xyz, radii, direction, (0, 1, 0))
        turns.append({"id": f"orbit-{i}", "angle": round(360 * i / steps, 3), "target": _r(target),
                      "direction": _r(direction), "up": [0.0, 1.0, 0.0], "extent": _r(extent), "clip": None})
    return out, turns
