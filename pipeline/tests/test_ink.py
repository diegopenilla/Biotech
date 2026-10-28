"""Ink drawings must be identical on every CPU, because committed SVGs are checked by hash."""

from __future__ import annotations

import hashlib
import os
import subprocess
import sys

import numpy as np
import pytest

from atlas_pipeline import ink

# Random unions of discs, like rasterised atoms. With skimage's approximate_polygon,
# about 1 in 40 of these traced differently on AVX2 and AVX-512 builds of numpy.
TRACE_HASH = """
import hashlib, numpy as np
from atlas_pipeline import ink
rng = np.random.default_rng(1)
yy, xx = np.mgrid[:96, :96]
h = hashlib.sha256()
for _ in range(300):
    mask = np.zeros((96, 96), bool)
    for _ in range(12):
        cx, cy, r = rng.uniform(20, 76), rng.uniform(20, 76), rng.uniform(2, 12)
        mask |= (xx + 0.5 - cx) ** 2 + (yy + 0.5 - cy) ** 2 <= r * r
    for c in ink.trace(mask):
        h.update(c.tobytes())
print(h.hexdigest())
"""


def _trace_hash(env: dict[str, str]) -> str:
    out = subprocess.run([sys.executable, "-c", TRACE_HASH], env={**os.environ, **env},
                         capture_output=True, text=True, check=True)
    return out.stdout.strip()


def test_trace_does_not_depend_on_simd_math():
    """numpy's AVX-512 and AVX2 sin/cos/arctan2 differ in the last bit; tracing must not use them."""
    from numpy._core._multiarray_umath import __cpu_features__ as features

    if not features.get("X86_V4"):
        pytest.skip("needs an AVX-512 CPU to compare against the AVX2 code path")
    assert _trace_hash({}) == _trace_hash({"NPY_DISABLE_CPU_FEATURES": "X86_V4 AVX512_ICL AVX512_SPR"})


def test_simplify_keeps_shape_within_tolerance():
    yy, xx = np.mgrid[:120, :120]
    mask = (xx - 60) ** 2 + ((yy - 55) / 0.7) ** 2 <= 40**2
    (raw,) = ink.find_contours(np.pad(mask.astype(np.uint8), 1), 0.5)
    simple = ink.simplify(raw, ink.SIMPLIFY_PX)
    assert 8 < len(simple) < len(raw) / 3
    assert np.array_equal(simple[0], raw[0]) and np.array_equal(simple[-1], raw[-1])
    # Every dropped point lies within tolerance of the simplified outline.
    a, b = simple[:-1, None], simple[1:, None]
    d = b - a
    t = np.clip(((raw[None] - a) * d).sum(-1) / (d * d).sum(-1), 0, 1)
    dist = np.linalg.norm(raw[None] - (a + t[..., None] * d), axis=-1).min(0)
    assert dist.max() <= ink.SIMPLIFY_PX + 1e-9
    assert hashlib.sha256(simple.tobytes()).hexdigest() == hashlib.sha256(
        ink.simplify(raw.copy(), ink.SIMPLIFY_PX).tobytes()).hexdigest()
