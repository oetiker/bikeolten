"""The promenade below the Bahnhofquai (Ländiweg): two levels with an upright wall between them, which a ground with one height every 2 m cannot show.

The plan is in src/laendiweg-plan.json. `ways` moves the lines of the paths to the level they belong to, `clean` parts the smeared terrain into the two
levels before the streets are levelled, and `Bank` cuts the ground along the walls: both levels become pads of a tunnel entry (see tools/tunnels.py and
src/tunnels.ts), drawn and ridden on exactly up to the wall. The tunnel itself is the underpass below the terrace. All shapes in local axes (x east, z south).
"""
import json
import math
import os

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import substring, unary_union

OE, ON = 2635200, 1244500
STEP = 2
with open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "laendiweg-plan.json")) as f:
    PLAN = json.load(f)
LOW, SQUARE, WATER = PLAN["low"], PLAN["square"], PLAN["water"]

_n, _s, HALF = np.array(PLAN["tube"]["n"]), np.array(PLAN["tube"]["s"]), PLAN["tube"]["half"]
_d = (_s - _n) / np.hypot(*(_s - _n))
RIGHT = np.array([-_d[1], _d[0]])
WALL = LineString(PLAN["wall"])
EDGE = LineString(PLAN["edge"])
STAIRS = [Polygon(s["ring"]) for s in PLAN["stairs"]]
BEDS = [Polygon(b) for b in PLAN["beds"]]
# The ends of the tube are square to it, the faces of the terrace are not: the lower ground reaches in as far as the tube.
_mouths = [[_n + RIGHT * HALF, _n - RIGHT * HALF], [_s - RIGHT * HALF, _s + RIGHT * HALF]]
_t = PLAN["terrace"]
_north = LineString(_t[:3])
_south = LineString(_t[3:])


def _cross(line, p, d):
    """Where a ray from p meets a line."""
    return np.array(shapely.get_coordinates(line.intersection(LineString([p - d * 3, p + d * 3])))[0])


_in_n = _cross(_north, _mouths[0][0], _d)
PROMENADE = Polygon([*PLAN["wall"][::-1], *([_cross(_south, _mouths[1][0], _d), *_mouths[1]]), *PLAN["edge"]])
YARD = Polygon([*PLAN["squareWall"][:-1], (134.5, -103), _mouths[0][1], _mouths[0][0], _in_n, (126.1, -101.9), *PLAN["squareEdge"][-2::-1]])
LOWER = unary_union([PROMENADE, YARD])
TERRACE = Polygon([*PLAN["terrace"], (140, -83), (140, -103)])
# Everything at the level of the street, as far as it matters here.
LAND = Polygon([*PLAN["squareWall"], *PLAN["terrace"][1:], *PLAN["wall"][1:], (118, 101), (121, 60), (134, 20), (150, -80), (158, -161), (139.3, -161)]).difference(LOWER)
FACE = unary_union([LineString(PLAN["squareWall"]), LineString(PLAN["terrace"]), WALL])
SHORE = unary_union([substring(EDGE, 0, EDGE.project(Point(100.6, 68))), LineString(PLAN["squareEdge"][:-1]), LineString(PLAN["terrace"][2:5])])  # with water below
for g in (LOWER, LAND, TERRACE, FACE):
    assert g.is_valid
    shapely.prepare(g)


def _along(points):
    """x of a line at given z."""
    p = np.array(points)
    p = p[np.argsort(p[:, 1])]
    return lambda z: np.interp(z, p[:, 1], p[:, 0])


edge_x, wall_x = _along(PLAN["edge"]), _along(PLAN["wall"])


def ways(streets):
    """Moves the paths to the middle of their level. Points change, their number does not; a second call changes nothing."""
    old, new = np.array(PLAN["moves"])[:, :2], np.array(PLAN["moves"])[:, 2:]
    for r in streets:
        p = np.column_stack([r["p"][:, 0] - OE, ON - r["p"][:, 1]])
        if not ((p[:, 0] > 90) & (p[:, 0] < 146) & (p[:, 1] > -160) & (p[:, 1] < 104)).any():
            continue
        t, q = r["t"], p.copy()
        for a, b in zip(old, new):
            q[np.hypot(*(p - a).T) < 0.12] = b
        x, z = q.T
        if t.get("name") == "Ländiweg" and len(p) > 20:
            on = (z > -86) & (z < 101)
            x[on] = np.where(z[on] < 45, edge_x(z[on]) + 1.45, (edge_x(z[on]) + wall_x(z[on])) / 2)
            r["w"] = np.where(on, np.minimum(r["w"], 2.4), r["w"])
            for k in np.flatnonzero(z <= -84.5):
                x[k], z[k] = _s + _d * 0.9
        elif r["foot"] and len(p) > 20 and np.median(x - wall_x(z)) < 4 and -80 < np.median(z) < 30:  # footway and cycleway on top of the wall
            on = (z > -82) & (z < 32)
            x[on] = np.maximum(x[on], wall_x(z[on]) + (2.7 if t["highway"] == "cycleway" else 1.4))
        r["p"] = np.column_stack([q[:, 0] + OE, ON - q[:, 1]]) if (q != p).any() else r["p"]


def _nodes(shape, e0, n1, like):
    """Rows, columns and places of the height samples in a box around a shape."""
    x0, z0, x1, z1 = shape.bounds
    a, b = e0 - OE + STEP / 2, ON - n1 + STEP / 2
    j = np.arange(max(0, math.ceil((x0 - a) / STEP)), min(like.shape[1], int((x1 - a) // STEP) + 1))
    i = np.arange(max(0, math.ceil((z0 - b) / STEP)), min(like.shape[0], int((z1 - b) // STEP) + 1))
    i, j = (q.ravel() for q in np.meshgrid(i, j, indexing="ij"))
    return i, j, a + j * STEP, b + i * STEP


def _nearest(x, z, px, pz, value, count=4):
    d = np.hypot(np.asarray(x)[:, None] - px, np.asarray(z)[:, None] - pz) + 0.05
    k = np.argsort(d, axis=1)[:, :count]
    w = np.take_along_axis(d, k, 1) ** -2.0
    return (value[k] * w).sum(1) / w.sum(1)


def _smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def _upper(natural, e0, n1, x, z):
    """The level of the street, run on up to and beyond the wall: the terrain model smears the wall over one or two samples."""
    i, j, u, v = _nodes(box(100, -161, 152, 105), e0, n1, natural)
    p = shapely.points(u, v)
    ok = shapely.contains(LAND, p) & (shapely.distance(FACE, p) > 2.6)
    return _nearest(x, z, u[ok], v[ok], natural[i[ok], j[ok]])


def lower_level(x, z):
    return np.where(np.asarray(z) < -95, SQUARE, LOW)


def clean(natural, e0, n1):
    """The terrain with both levels up to the wall, for levelling the streets."""
    dem = natural.copy()
    i, j, x, z = _nodes(LOWER.union(LAND).buffer(1), e0, n1, dem)
    p = shapely.points(x, z)
    down, up = shapely.contains(LOWER, p), shapely.contains(LAND, p) & (shapely.distance(FACE, p) <= 2.6)
    dem[i[down], j[down]] = lower_level(x[down], z[down])
    dem[i[up], j[up]] = _upper(natural, e0, n1, x[up], z[up])
    return dem


def _flat(p, digits=3):
    return np.asarray(p, float).round(digits).ravel().tolist()


def _pad(ring, height, kind):
    """A patch as in src/tunnels.ts, on the samples of the terrain."""
    ring = shapely.geometry.polygon.orient(ring)
    assert ring.is_valid and not ring.interiors
    x0, z0, x1, z1 = ring.bounds
    gx, gz = (np.arange(math.floor((a - 1) / 2) * 2 + 1, math.ceil((b - 1) / 2) * 2 + 2, 2) for a, b in ((x0, x1), (z0, z1)))
    x, z = np.meshgrid(gx, gz)
    tri = [np.array(shapely.geometry.polygon.orient(t).exterior.coords)[:3] for t in shapely.constrained_delaunay_triangles(ring).geoms if t.area > 1e-5]
    return dict(ring=_flat(np.array(ring.exterior.coords)[:-1]), o=[int(gx[0]), int(gz[0]), 1, 0], step=2, nu=len(gx), nv=len(gz),
                h=_flat(height(x.ravel().astype(float), z.ravel().astype(float))), top=[[kind, _flat(tri)]])


def _height(g, x, z):
    """Height on a patch, folded like in the game."""
    u, v = (np.asarray(x) - g["o"][0]) / 2, (np.asarray(z) - g["o"][1]) / 2
    h = np.array(g["h"]).reshape(g["nv"], g["nu"])
    j, i = np.floor(u).astype(int).clip(0, g["nu"] - 2), np.floor(v).astype(int).clip(0, g["nv"] - 2)
    f, k = u - j, v - i
    a, b, c, d = h[i, j], h[i, j + 1], h[i + 1, j], h[i + 1, j + 1]
    return np.where(f + k < 1, a + (b - a) * f + (c - a) * k, d + (c - d) * (1 - f) + (b - d) * (1 - k))


class Bank:
    """Changes the terrain in place: samples below the pads and next to them get the level that the ground beside the pads needs."""

    def __init__(self, dem, natural, e0, n1):
        i, j, x, z = _nodes(LOWER.union(LAND).buffer(9), e0, n1, dem)
        p = shapely.points(x, z)
        land, down, off = shapely.contains(LAND, p), shapely.contains(LOWER, p), shapely.distance(FACE, p)
        near = land & (off < 6)
        w = _smooth((off[near] - 3) / 3)
        value = dem[i[near], j[near]] * w + _upper(natural, e0, n1, x[near], z[near]) * (1 - w)
        dem[i[near], j[near]] = value
        south = {int(a): float(b) for a, b, c in zip(x, dem[i, j], z) if c == 101 and 95 <= a <= 103}

        def floor(u, v):
            end = np.interp(u, list(south), list(south.values()))
            return LOW + (end - LOW) * _smooth((v - 89) / 12)

        dem[i[down], j[down]] = np.where(z[down] < -95, SQUARE, floor(x[down], z[down]))
        # The cells between shore and water are cut off at the edge of the slab: what is left of them has to lie in the water.
        wet = shapely.distance(SHORE, p) < 3
        dem[i[wet], j[wet]] = WATER
        bank = ~land & ~down & ~wet & (shapely.distance(LOWER, p) < 3) & (z < 100) & (x < 134)
        dem[i[bank], j[bank]] = np.minimum(dem[i[bank], j[bank]], LOW - 0.1)
        self.dem = dem

        cells = [box(a, b, a + 2, b + 2) for a in range(97, 151, 2) for b in range(-161, 101, 2)]
        cells = [c for c in cells if c.intersects(LAND) and (c.distance(FACE) < 3.2 or c.intersects(TERRACE.intersection(box(120, -104, 134, -82))))]
        upper = unary_union(cells).intersection(LAND).buffer(-1e-3, join_style="mitre").buffer(1e-3, join_style="mitre")
        upper = max(getattr(upper, "geoms", [upper]), key=lambda g: g.area)
        ui, uj, ux, uz = _nodes(LAND.buffer(6), e0, n1, dem)
        up = shapely.points(ux, uz)
        here = shapely.contains(LAND, up) & ~(shapely.distance(SHORE, up) < 3)
        px, pz, ph = ux[here], uz[here], dem[ui[here], uj[here]].astype(float)

        def street(u, v):
            return _nearest(u, v, px, pz, ph)

        def stair(s, level):
            line, top = LineString(s["line"]), s["top"]

            def h(u, v):
                q = shapely.points(u, v)
                a, b = np.array(line.coords[0]), np.array(line.coords[-1])
                t = shapely.line_locate_point(line, q)
                t = np.where(t <= 0, ((u - a[0]) * (line.coords[1][0] - a[0]) + (v - a[1]) * (line.coords[1][1] - a[1])) / math.dist(line.coords[1], a), t)
                over = ((u - b[0]) * (b[0] - line.coords[-2][0]) + (v - b[1]) * (b[1] - line.coords[-2][1])) / math.dist(line.coords[-2], b)
                return level + (top - level) * np.where(t >= line.length - 1e-6, line.length + np.maximum(over, 0), t) / line.length
            return h

        square = YARD.difference(unary_union(STAIRS)).buffer(-1e-3, join_style="mitre").buffer(1e-3, join_style="mitre")
        parts = [(g, lambda u, v: np.full(len(u), SQUARE), 1) for g in getattr(square, "geoms", [square]) if g.area > 0.5]
        # In pieces, or every triangle of the ground would be compared with all of it. Cut along the lines of the samples.
        for a, b in ((-161, -103), (-103, -61), (-61, -1), (-1, 101)):
            for shape, h, kind in ((upper, street, 7), (PROMENADE, floor, 1)):
                piece = shape.intersection(box(80, a, 170, b))
                parts += [(g, h, kind) for g in getattr(piece, "geoms", [piece]) if g.geom_type == "Polygon" and g.area > 1e-3]
        self.pads = [_pad(g, h, kind) for g, h, kind in parts] + [_pad(g, stair(s, SQUARE), 1) for g, s in zip(STAIRS, PLAN["stairs"])]
        self.rings = [Polygon(np.reshape(g["ring"], (-1, 2))) for g in self.pads]
        length = float(np.hypot(*(_s - _n)))
        line = [(*(_n + _d * length * k), k) for k in np.linspace(0, 1, 7)]
        self.tunnel = dict(n="Ländiweg", k="path", l=0, c=0, p=_flat([(x, SQUARE + (LOW - SQUARE) * k, z) for x, z, k in line]), s=_flat([length * k for *_, k in line]),
                           w=[[HALF] * 7] * 2, kerb=[[HALF] * 7] * 2, up=0, h=PLAN["tube"]["high"], vault=None, crown=PLAN["tube"]["high"], under=None, pads=self.pads, hole=[], roof=None, walls=[])

    def over(self, ground):
        """The function for heights of the ground, with the pads."""
        def layered(e, n, dem=None):
            h = ground(e, n, dem)
            if dem is None or dem is self.dem:
                x, z = np.asarray(e, float) - OE, ON - np.asarray(n, float)
                h = np.array(h, float)
                for g, ring in zip(self.pads, self.rings):
                    on = shapely.intersects_xy(ring, x, z)
                    if np.any(on):
                        h = np.where(on, _height(g, x, z), h)
            return h
        return layered

    def finish(self, tunnels, roads, solid, mask, e0, n1, trees, objects):
        """Adds the underpass, sets what blocks the way on both levels and takes away what stands there by mistake. Returns the trees that are left."""
        tunnels.append(self.tunnel)
        p = np.reshape(self.tunnel["p"], (-1, 3))[[0, -1]]
        p = np.vstack([[133.4, SQUARE, -103.2], p, [*(_s + _d * 0.9)[:1], LOW, (_s + _d * 0.9)[1]]])
        roads.append(dict(k="path", n="Ländiweg", w=2.0, o=0, b=0, l=0, c=0, t=len(tunnels), p=_flat(p, 2), wide=[2.0] * len(p)))
        doors = [Polygon([a + s * _d * 1.5, b + s * _d * 1.5, b - s * _d * 1.2, a - s * _d * 1.2]).buffer(-0.02) for (a, b), s in ((_mouths[0], -1), (_mouths[1], 1))]
        steps = []
        for ring, s in zip(STAIRS, PLAN["stairs"]):
            line = LineString(s["line"])
            a, b = np.array(line.coords[-2]), np.array(line.coords[-1])
            u = (b - a) / math.dist(a, b)
            c, d = np.array(line.coords[0]), np.array(line.coords[1])
            on = LineString([c - (d - c) / math.dist(c, d) * 1.2, *line.coords[:-1], b + u * 1.6])
            steps.append((ring, on.buffer(1.15, cap_style="flat").union(ring.buffer(-0.45))))
        open_ = unary_union([*doors, *(s for _, s in steps)])
        fountain = Point(PLAN["fountain"][:2]).buffer(PLAN["fountain"][2] + 0.05)
        posts = unary_union([*(Point(q["at"]).buffer(0.32) for q in PLAN["pits"]), *(Point(q[:2]).buffer(0.2) for q in PLAN["lamps"]), *(Point(q).buffer(0.35) for q in [*PLAN["bins"], PLAN["drink"]])])
        rail = unary_union([EDGE.buffer(0.45), LineString(PLAN["squareEdge"]).buffer(0.45)])
        shut = unary_union([FACE.buffer(0.42), rail, *BEDS, fountain, posts, *(r.exterior.buffer(0.3) for r, _ in steps)]).difference(open_)
        shut = shut.difference(box(97, 99.6, 105, 102))  # the way on to the south
        reach = unary_union([LOWER, FACE.buffer(0.6)])
        x0, z0, x1, z1 = (int(v) for v in reach.buffer(2).bounds)
        r, c = np.arange(int((z0 - ON + n1) / mask), int((z1 - ON + n1) / mask)), np.arange(int((x0 - e0 + OE) / mask), int((x1 - e0 + OE) / mask))
        c, r = (q.ravel() for q in np.meshgrid(c, r))
        q = shapely.points(e0 - OE + (c + 0.5) * mask, ON - n1 + (r + 0.5) * mask)
        inside, closed = shapely.contains(LOWER, q), shapely.contains(shut, q)
        solid[r[inside], c[inside]] = 0
        solid[r[closed], c[closed]] = 1
        keep = shapely.distance(unary_union([LOWER, FACE]), shapely.points(trees[:, 0] / 20, trees[:, 2] / 20)) > 0.9
        free = PROMENADE.union(YARD).difference(shut.buffer(0.3))
        for kind, things in objects.items():
            left = []
            for o in things:
                at = Point(o[0], o[2])
                if LOWER.distance(at) < 0.6:
                    if kind in ("lamp", "fountain", "bin"):
                        continue  # src/laendiweg.ts draws those of the photo
                    if not free.contains(at):
                        at = shapely.ops.nearest_points(free, at)[0]
                    o = [round(at.x, 2), SQUARE if at.y < -95 else LOW, round(at.y, 2), *o[3:]]
                left.append(o)
            things[:] = left
        return trees[keep]
