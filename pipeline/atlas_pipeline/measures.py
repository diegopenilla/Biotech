"""Measurements on a built model, in the canonical frame (Å). Generic measures are
always computed; recipe measures are declared per entry in recipe.yaml."""

from __future__ import annotations

import numpy as np

from .content import ContentError


def _r(x: float, nd: int = 1) -> float:
    return round(float(x), nd)


def generic(xyz: np.ndarray, radii: np.ndarray, polymer: np.ndarray) -> dict[str, dict]:
    if not polymer.any():  # a small molecule on its own: measure all of it
        polymer = np.ones(len(xyz), dtype=bool)
    p, r = xyz[polymer], radii[polymer]
    y_lo, y_hi = (p[:, 1] - r).min(), (p[:, 1] + r).max()
    width = max((p[:, 0] + r).max() - (p[:, 0] - r).min(), (p[:, 2] + r).max() - (p[:, 2] - r).min())
    return {
        "height": {"value": _r(y_hi - y_lo), "unit": "angstrom", "method": "y extent of polymer atom surfaces"},
        "width": {"value": _r(width), "unit": "angstrom", "method": "largest x/z extent of polymer atom surfaces"},
        "y_min": {"value": _r((xyz[:, 1] - radii).min()), "unit": "angstrom", "method": "lowest atom surface"},
        "y_max": {"value": _r((xyz[:, 1] + radii).max()), "unit": "angstrom", "method": "highest atom surface"},
        "bounding_radius": {
            "value": _r(np.linalg.norm(xyz, axis=1).max() + radii.max()),
            "unit": "angstrom",
            "method": "max distance of an atom surface from the origin",
        },
    }


def _mask(parts: list[str] | str, masks: dict[str, np.ndarray], n: int) -> np.ndarray:
    names = [parts] if isinstance(parts, str) else parts
    m = np.zeros(n, dtype=bool)
    for name in names:
        if name in masks:
            m |= masks[name]
    return m


def _own_axis(xyz, sel, chain_idx):
    """Normal to the plane of the selected chains' centroids (a pseudo-symmetry axis)."""
    cents = np.array([xyz[sel & (chain_idx == c)].mean(axis=0) for c in np.unique(chain_idx[sel])])
    center = cents.mean(axis=0)
    axis = np.linalg.svd(cents - center)[2][2]
    return center, axis * (np.sign(axis[1]) or 1.0)


def recipe_measures(spec: dict[str, dict], xyz, radii, chain_idx, masks) -> dict[str, dict]:
    n = len(xyz)
    out: dict[str, dict] = {}
    for key, m in spec.items():
        if "count_instances" in m:
            sel = _mask(m["count_instances"], masks, n)
            out[key] = {"value": int(len(np.unique(chain_idx[sel]))), "unit": "count",
                        "method": f"chains in {m['count_instances']}"}
            continue
        if "centroid_y" in m:
            sel = _mask(m["centroid_y"], masks, n)
            out[key] = {"value": _r(xyz[sel, 1].mean()), "unit": "angstrom",
                        "method": f"mean y of {', '.join(m['centroid_y'])}"}
            continue
        if "ring_diameter" in m or "ring_tilt" in m:
            parts = m.get("ring_diameter") or m.get("ring_tilt")
            sel = _mask(parts, masks, n)
            center, axis = _own_axis(xyz, sel, chain_idx)
            if "ring_tilt" in m:
                out[key] = {"value": _r(np.degrees(np.arccos(np.clip(axis[1], -1, 1)))), "unit": "degree",
                            "method": f"angle between the pseudo-symmetry axis of {', '.join(parts)} and +Y"}
            else:
                rel = xyz[sel] - center
                radial = np.linalg.norm(rel - np.outer(rel @ axis, axis), axis=1) + radii[sel]
                out[key] = {"value": _r(2 * np.percentile(radial, m.get("pct", 99))), "unit": "angstrom",
                            "method": f"2 × p{m.get('pct', 99)} radial extent about the own axis of {', '.join(parts)}"}
            continue
        if "radial_diameter" in m:
            sel = _mask(m["radial_diameter"], masks, n)
            radial = np.hypot(xyz[sel, 0], xyz[sel, 2]) + radii[sel]
            out[key] = {"value": _r(2 * np.percentile(radial, m.get("pct", 99))), "unit": "angstrom",
                        "method": f"2 × p{m.get('pct', 99)} distance from the Y axis"}
            continue
        raise ContentError(f"measure {key}: unknown recipe {m}")
    return out
