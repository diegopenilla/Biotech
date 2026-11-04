"""Sphere pack (.spk) — compact binary for instanced sphere impostors.

Layout (little-endian):
    char[4]  magic  b"SPK1"
    uint32   version (=2)
    uint32   count
    uint32   reserved (=0)
    float32  xyzr[count*4]       positions + radius, Ångström, canonical frame
    uint8    attr[count*4]       role index, ambient occlusion (255 = open), flags, leaf part index
    uint16   chain[count]        index into meta.json `chains`
    (zero padding to a multiple of 4 bytes)

Role and part indices point into the pack's own meta.json `roles` and `parts`.
Version 1 files have the same layout with attr[3] unused (read as part 0).

Flags: bit0 = buried (no solvent-accessible surface), bit1 = chain interface,
bit2 = hetero (ligand / non-polymer), bit3 = buried within its own piece (its part ∩ its
chain instance, as if that piece stood alone; so bit3 implies bit0). Draw with bit3 culling
when a piece is shown isolated or taken apart, so it reads as solid rather than a hollow shell.
"""

from __future__ import annotations

import struct
from dataclasses import dataclass

import numpy as np

MAGIC = b"SPK1"
VERSION = 2
HEADER = struct.Struct("<4sIII")

FLAG_BURIED = 1
FLAG_INTERFACE = 2
FLAG_HETERO = 4
FLAG_BURIED_UNIT = 8


@dataclass
class SpherePack:
    xyzr: np.ndarray  # (N, 4) float32
    role: np.ndarray  # (N,) uint8
    ao: np.ndarray  # (N,) uint8
    flags: np.ndarray  # (N,) uint8
    chain: np.ndarray  # (N,) uint16
    part: np.ndarray  # (N,) uint8

    def __len__(self) -> int:
        return len(self.xyzr)

    def to_bytes(self) -> bytes:
        n = len(self)
        attr = np.stack([self.role, self.ao, self.flags, self.part], axis=1).astype(np.uint8)
        body = (
            HEADER.pack(MAGIC, VERSION, n, 0)
            + np.ascontiguousarray(self.xyzr, dtype="<f4").tobytes()
            + attr.tobytes()
            + np.ascontiguousarray(self.chain, dtype="<u2").tobytes()
        )
        return body + b"\0" * (-len(body) % 4)

    @classmethod
    def from_bytes(cls, data: bytes) -> "SpherePack":
        magic, version, n, _ = HEADER.unpack_from(data, 0)
        if magic != MAGIC or version not in (1, 2):
            raise ValueError("Not an SPK file")
        off = HEADER.size
        xyzr = np.frombuffer(data, "<f4", n * 4, off).reshape(n, 4)
        off += n * 16
        attr = np.frombuffer(data, np.uint8, n * 4, off).reshape(n, 4)
        off += n * 4
        chain = np.frombuffer(data, "<u2", n, off)
        part = attr[:, 3] if version >= 2 else np.zeros(n, dtype=np.uint8)
        return cls(xyzr, attr[:, 0], attr[:, 1], attr[:, 2], chain, part)
