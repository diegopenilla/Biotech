"""Ink drawings: vector SVG "studies" of a model from a resolved view.

Spheres are rasterised orthographically into a z-buffer that keeps, per pixel,
the nearest atom's part. Each part's visible region is traced with marching
squares (scikit-image) into outline paths, washed with its colour, and the
union is traced again as a heavier silhouette. Coordinates are Ångström in the
view plane (x right, y down), so a drawing is exact, printable at any size,
and maps linearly back onto the model.
"""

from __future__ import annotations

import numpy as np
from skimage.measure import approximate_polygon, find_contours

from .views import basis

PX_PER_A = 1.0
MIN_AREA_PX = 10.0
SIMPLIFY_PX = 0.7


def rasterize(xyz, radii, part, view, px_per_a: float = PX_PER_A):
    """Return (id_map, (width_A, height_A)); id_map holds the visible part per pixel or -1."""
    right, up_s, d = basis(view["direction"], view["up"])
    c = xyz - np.asarray(view["target"])
    if view.get("clip") is not None:
        n, w = np.asarray(view["clip"][:3]), view["clip"][3]
        keep = xyz @ n <= w
        c, radii, part = c[keep], radii[keep], part[keep]
    h_a, w_a = view["extent"]
    W, H = int(np.ceil(w_a * px_per_a)), int(np.ceil(h_a * px_per_a))
    cx = (c @ right + w_a / 2) * px_per_a
    cy = (h_a / 2 - c @ up_s) * px_per_a
    z = c @ d
    r = radii * px_per_a
    rmax = int(np.ceil(r.max()))
    fx, fy = np.floor(cx).astype(np.int64), np.floor(cy).astype(np.int64)

    idx_all, z_all, id_all = [], [], []
    for dy in range(-rmax, rmax + 1):
        for dx in range(-rmax, rmax + 1):
            px, py = fx + dx, fy + dy
            d2 = (px + 0.5 - cx) ** 2 + (py + 0.5 - cy) ** 2
            ok = (d2 <= r * r) & (px >= 0) & (px < W) & (py >= 0) & (py < H)
            if not ok.any():
                continue
            idx_all.append(py[ok] * W + px[ok])
            z_all.append(z[ok] + np.sqrt(r[ok] ** 2 - d2[ok]) / px_per_a)
            id_all.append(part[ok])
    idx, zz, ids = np.concatenate(idx_all), np.concatenate(z_all), np.concatenate(id_all)
    order = np.lexsort((-zz, idx))  # per pixel, nearest (largest z) first
    idx, ids = idx[order], ids[order]
    first = np.ones(len(idx), dtype=bool)
    first[1:] = idx[1:] != idx[:-1]
    id_map = np.full(W * H, -1, dtype=np.int32)
    id_map[idx[first]] = ids[first]
    return id_map.reshape(H, W), (w_a, h_a)


def _polygon_area(p: np.ndarray) -> float:
    x, y = p[:, 1], p[:, 0]
    return 0.5 * abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1)))


def trace(mask: np.ndarray) -> list[np.ndarray]:
    """Closed outlines (row, col in pixels) of a binary mask, simplified, specks dropped."""
    padded = np.pad(mask.astype(np.uint8), 1)
    out = []
    for c in find_contours(padded, 0.5):
        c = approximate_polygon(c - 1.0, tolerance=SIMPLIFY_PX)
        if len(c) >= 4 and _polygon_area(c) >= MIN_AREA_PX:
            out.append(c)
    return out


def _path(contours: list[np.ndarray], size_a, px_per_a) -> str:
    w_a, h_a = size_a
    parts = []
    for c in contours:
        x = c[:, 1] / px_per_a - w_a / 2
        y = c[:, 0] / px_per_a - h_a / 2
        pts = " ".join(f"{a:.1f},{b:.1f}" for a, b in zip(x[:-1], y[:-1]))
        parts.append(f"M{pts}Z")
    return "".join(parts)


def svg(id_map, size_a, part_ids: list[str], part_colors: list[str], ink: str, view_id: str,
        px_per_a: float = PX_PER_A) -> str:
    w_a, h_a = size_a
    wash, lines = [], []
    for k, pid in enumerate(part_ids):
        mask = id_map == k
        if mask.sum() < MIN_AREA_PX:
            continue
        d = _path(trace(mask), size_a, px_per_a)
        if not d:
            continue
        wash.append(f'<path data-part="{pid}" fill="{part_colors[k]}" fill-rule="evenodd" d="{d}"/>')
        lines.append(f'<path class="part-line" data-part="{pid}" vector-effect="non-scaling-stroke" d="{d}"/>')
    silhouette = _path(trace(id_map >= 0), size_a, px_per_a)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-w_a / 2:.1f} {-h_a / 2:.1f} {w_a:.1f} {h_a:.1f}" '
        f'data-view="{view_id}" data-units="angstrom">'
        f'<g class="wash" fill-opacity="0.55" stroke="none">{"".join(wash)}</g>'
        f'<g class="ink" fill="none" stroke="{ink}" stroke-linejoin="round">'
        f'<g stroke-width="0.6">{"".join(lines)}</g>'
        f'<path class="silhouette" stroke-width="1.4" vector-effect="non-scaling-stroke" d="{silhouette}"/>'
        f"</g></svg>\n"
    )
