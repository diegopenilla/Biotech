"""Ink drawings: vector SVG "studies" of a model from a resolved view.

Spheres are rasterised orthographically into a z-buffer that keeps, per pixel,
the nearest atom's part. Each part's visible region is traced with marching
squares (scikit-image) into outline paths, washed with its colour, and the
union is traced again as a heavier silhouette. Coordinates are Ångström in the
view plane (x right, y down), so a drawing is exact, printable at any size,
and maps linearly back onto the model.

Drawings are committed and hash-checked, so every step is exact arithmetic: the
same bytes come out on macOS, Linux arm64 and the x86 CI runner.
"""

from __future__ import annotations

import numpy as np
from skimage.measure import find_contours

from .views import basis

PX_PER_A = 1.0
MIN_AREA_PX = 10.0
SIMPLIFY_PX = 0.7


def _dot3(a: np.ndarray, v) -> np.ndarray:
    """Row-wise dot product with a 3-vector, written out element by element.

    `a @ v` goes through BLAS, whose summation order (and FMA use) differs between
    platforms; a pixel whose centre sits on a sphere's edge can then flip and change
    the committed ink. Plain IEEE multiplies and adds give the same bits everywhere.
    """
    return a[:, 0] * v[0] + a[:, 1] * v[1] + a[:, 2] * v[2]


def rasterize(xyz, radii, part, view, px_per_a: float = PX_PER_A):
    """Return (id_map, (width_A, height_A)); id_map holds the visible part per pixel or -1."""
    right, up_s, d = basis(view["direction"], view["up"])
    c = xyz - np.asarray(view["target"])
    if view.get("clip") is not None:
        n, w = np.asarray(view["clip"][:3]), view["clip"][3]
        keep = _dot3(xyz, n) <= w
        c, radii, part = c[keep], radii[keep], part[keep]
    h_a, w_a = view["extent"]
    W, H = int(np.ceil(w_a * px_per_a)), int(np.ceil(h_a * px_per_a))
    cx = (_dot3(c, right) + w_a / 2) * px_per_a
    cy = (h_a / 2 - _dot3(c, up_s)) * px_per_a
    z = _dot3(c, d)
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


def simplify(coords: np.ndarray, tolerance: float) -> np.ndarray:
    """Douglas-Peucker on a contour of a binary mask, in exact integer arithmetic.

    Same rule as skimage.measure.approximate_polygon (perpendicular distance where a
    point projects inside the segment, else distance to the nearer end), but that
    version uses arctan2/sin/cos, whose last bit differs between maths libraries. On a
    pixel grid many points tie for "farthest", so those bits decided which vertex was
    kept. Contours of a 0/1 mask at level 0.5 lie on half-pixels, so doubled they are
    integers, and every comparison below is exact.
    """
    twice = coords * 2.0
    if not np.array_equal(twice, np.round(twice)):
        raise ValueError("simplify expects a contour of a binary mask (half-pixel coordinates)")
    p = twice.astype(np.int64)
    # Compare squared distances scaled by 100 so the tolerance stays an integer.
    tol2_100 = round((2 * tolerance) ** 2 * 100)
    keep = np.zeros(len(p), dtype=bool)
    keep[0] = keep[-1] = True
    stack = [(0, len(p) - 1)]
    while stack:
        start, end = stack.pop()
        if end - start < 2:
            continue
        a, b, pts = p[start], p[end], p[start + 1:end]
        seg = b - a
        seg2 = int(seg @ seg)
        d0, d1 = pts - a, pts - b
        along0 = d0 @ seg
        along1 = -(d1 @ seg)
        perp = (along0 > 0) & (along1 > 0)
        cross = d0[:, 0] * seg[1] - d0[:, 1] * seg[0]
        near2 = np.minimum((d0 * d0).sum(axis=1), (d1 * d1).sum(axis=1))
        # Squared distance times seg2: one common denominator for both cases.
        key = np.where(perp, cross * cross, near2 * max(seg2, 1))
        far = int(np.argmax(key))
        if key[far] * 100 > tol2_100 * max(seg2, 1):
            mid = start + 1 + far
            keep[mid] = True
            stack.append((mid, end))
            stack.append((start, mid))
    return coords[keep]


def trace(mask: np.ndarray) -> list[np.ndarray]:
    """Closed outlines (row, col in pixels) of a binary mask, simplified, specks dropped."""
    padded = np.pad(mask.astype(np.uint8), 1)
    out = []
    for c in find_contours(padded, 0.5):
        c = simplify(c - 1.0, SIMPLIFY_PX)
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
