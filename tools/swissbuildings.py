"""Read swissBUILDINGS3D 3.0 layers, whose TIN geometry shapely cannot parse."""
import glob
import os
import struct

import numpy as np
import pyogrio

RAW = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "raw")


def tin_triangles(wkb):
    """Decode a WKB TIN / PolyhedralSurface / MultiPolygon (Z) into an (n, 3, 3) array."""
    def header(pos):
        order = "<" if wkb[pos] == 1 else ">"
        code = struct.unpack_from(order + "I", wkb, pos + 1)[0]
        has_z = bool(code & 0x80000000) or 1000 <= (code & 0xFFFFFFF) < 2000
        return order, (code & 0xFFFFFFF) % 1000, 3 if has_z else 2, pos + 5

    order, _, _, pos = header(0)
    count = struct.unpack_from(order + "I", wkb, pos)[0]
    pos += 4
    out = []
    for _ in range(count):
        order, _, dim, pos = header(pos)
        rings = struct.unpack_from(order + "I", wkb, pos)[0]
        pos += 4
        for ring in range(rings):
            n = struct.unpack_from(order + "I", wkb, pos)[0]
            pos += 4
            pts = np.frombuffer(wkb, order + "f8", n * dim, pos).reshape(n, dim)
            pos += n * dim * 8
            if ring == 0 and dim == 3:
                for i in range(1, n - 2):
                    out.append(pts[[0, i, i + 1]])
    return np.array(out) if out else np.zeros((0, 3, 3))


def read_layer(layer, bbox):
    """Yield (attributes, triangles) for all features of a layer inside an LV95 bbox."""
    for path in sorted(glob.glob(os.path.join(RAW, "buildings-*", "*.gdb.zip"))):
        sheet = os.path.basename(path).split("_")[4]
        source = f"/vsizip/{path}/swissBUILDINGS3D_3-0_{sheet}.gdb"
        meta, _, geoms, cols = pyogrio.raw.read(
            source, sql=f"SELECT CAST(Shape AS geometry(MULTIPOLYGONZ)), * FROM {layer}", bbox=bbox)
        for i, geom in enumerate(geoms):
            if geom is not None:
                yield {k: c[i] for k, c in zip(meta["fields"], cols)}, tin_triangles(bytes(geom))
