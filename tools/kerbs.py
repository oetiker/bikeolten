"""Kerbs: the surveyed borders between carriageway and pavement or traffic island, lowered where somebody drives or walks across."""
import numpy as np
import shapely
from shapely.geometry import LineString, MultiLineString, Point
from shapely.ops import linemerge

HIGH, LOW = 0.06, 0.012  # above the ground, and where it is lowered
SOFT = 0.8  # metres from low to high


def borders(road, raised):
    """Lines with the raised side on their left."""
    line = shapely.intersection(raised.boundary, road.buffer(0.04))
    pieces = [g for g in getattr(line, "geoms", [line]) if g.geom_type == "LineString" and g.length > 0.05]
    merged = linemerge(MultiLineString(pieces))
    shapely.prepare(raised)
    out = []
    for g in getattr(merged, "geoms", [merged]):
        g = shapely.simplify(g, 0.02)
        if g.length < 0.8:
            continue
        at = [g.interpolate(k, normalized=True) for k in np.linspace(0.1, 0.9, 7)]
        to = [g.interpolate(min(1, k + 0.02), normalized=True) for k in np.linspace(0.1, 0.9, 7)]
        side = 0
        for p, q in zip(at, to):
            d = np.array([q.x - p.x, q.y - p.y])
            d /= np.linalg.norm(d) or 1
            here = [bool(shapely.contains_xy(raised, p.x - s * d[1] * 0.3, p.y + s * d[0] * 0.3)) for s in (1, -1)]
            side += int(here[0]) - int(here[1])
        out.append(np.array(g.coords)[::1 if side >= 0 else -1])
    return out


def thin(q, limit):
    """Leave out points that lie on the straight line between their neighbours (in place, height and lift alike)."""
    keep, stack = np.zeros(len(q), bool), [(0, len(q) - 1)]
    keep[[0, -1]] = True
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        k = np.arange(1, b - a)[:, None] / (b - a)
        off = np.abs(q[a + 1:b] - (q[a] * (1 - k) + q[b] * k)).max(1)
        i = int(off.argmax())
        if off[i] > limit:
            keep[a + 1 + i] = True
            stack += [(a, a + 1 + i), (a + 1 + i, b)]
    return q[keep]


def lowered(edges, streets, stripes, foot, islands):
    """Crossings for kerbs(): the ends of the zebras (middle, half length, direction) and every street line that runs over a kerb.
    The line of a two-way street runs through the middle of its islands, but the cars pass beside them: only ways on `foot` cross those."""
    low = [(Point(m + n * s * half), 2.1) for m, half, n in stripes for s in (-1, 1)]
    tree = shapely.STRtree([LineString(c) for c in edges])
    shapely.prepare(rim := islands.buffer(0.1))
    for r in streets:
        line, kind = LineString(r["p"]), r["t"]["highway"]
        reach = 1.2 if kind in foot else min(r["w"].min() if kind == "service" else float(np.median(r["w"])), 7) / 2 + 0.6
        for i in tree.query(line, predicate="intersects"):
            q = shapely.get_coordinates(line.intersection(tree.geometries[i]))
            low += [(Point(p), reach) for p in (q if kind in foot else q[~shapely.contains_xy(rim, q)])]
    return low


def kerbs(lines, crossings, height):
    """Points (e, n, height of the ground, lift) of every kerb. Crossings are (point, radius) where it is lowered."""
    tree = shapely.STRtree([p.buffer(r + SOFT) for p, r in crossings])
    out = []
    for c in lines:
        g = LineString(c)
        s = np.unique(np.r_[np.linspace(0, g.length, max(2, int(np.ceil(g.length / 0.4)) + 1)), [0]])
        at = shapely.line_interpolate_point(g, s)
        p = shapely.get_coordinates(at)
        up = np.full(len(p), HIGH)
        if not np.allclose(c[0], c[-1], rtol=0, atol=0.05):  # an end runs out flat
            up = np.minimum(up, HIGH * np.minimum(s, g.length - s) / SOFT)
        for i in tree.query(g):
            q, r = crossings[i]
            up = np.minimum(up, LOW + (HIGH - LOW) * np.clip((shapely.distance(at, q) - r) / SOFT, 0, 1))
        out.append(thin(np.column_stack([p, height(p[:, 0], p[:, 1]), np.maximum(up, 0)]), 0.012))
    return out
