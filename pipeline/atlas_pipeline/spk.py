"""Sphere pack (.spk) — compact binary for instanced sphere impostors.

Layout (little-endian):
    char[4]  magic  b"SPK1"
    uint32   version (=1)
    uint32   count
    uint32   reserved (=0)
    float32  xyzr[count*4]       positions + radius, Ångström, canonical frame
    uint8    attr[count*4]       palette index, ambient occlusion (255 = open), flags, 0
    uint16   chain[count]        index into meta.json `chains`
    (zero padding to a multiple of 4 bytes)

Flags: bit0 = buried (no solvent-accessible surface), bit1 = chain interface,
bit2 = hetero (ligand / non-polymer).
"""

from __future__ import annotations

import struct
from dataclasses import dataclass

import numpy as np

MAGIC = b"SPK1"
VERSION = 1
HEADER = struct.Struct("<4sIII")

FLAG_BURIED = 1
FLAG_INTERFACE = 2
FLAG_HETERO = 4


@dataclass
class SpherePack:
    xyzr: np.ndarray  # (N, 4) float32
    palette: np.ndarray  # (N,) uint8
    ao: np.ndarray  # (N,) uint8
    flags: np.ndarray  # (N,) uint8
    chain: np.ndarray  # (N,) uint16

    def __len__(self) -> int:
        return len(self.xyzr)

    def to_bytes(self) -> bytes:
        n = len(self)
        attr = np.zeros((n, 4), dtype=np.uint8)
        attr[:, 0] = self.palette
        attr[:, 1] = self.ao
        attr[:, 2] = self.flags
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
        if magic != MAGIC or version != VERSION:
            raise ValueError(f"Not an SPK{VERSION} file")
        off = HEADER.size
        xyzr = np.frombuffer(data, "<f4", n * 4, off).reshape(n, 4)
        off += n * 16
        attr = np.frombuffer(data, np.uint8, n * 4, off).reshape(n, 4)
        off += n * 4
        chain = np.frombuffer(data, "<u2", n, off)
        return cls(xyzr, attr[:, 0], attr[:, 1], attr[:, 2], chain)
