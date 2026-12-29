"""Parking bays along the streets and on the large lots, and the cars that stand in them.

Where: outlines of OpenStreetMap (amenity=parking: street_side, lane, surface) and the ground the survey calls "Parkplatz". The aerial image of the build has
2 m to a pixel: lines cannot be read in it, but rows of cars stand out from the asphalt around them. Of the ways to lay rows on a lot the one is taken that
holds the most bays, those that stand out counting more; the surface model does not help, it was cleaned of vehicles. Lines of streets keep their aisles free.
With GUESS wide quarter streets without an outline would also get short rows at the kerb, alternately on both sides, by rule and not surveyed.
Every bay is decided by its place alone, so a bay more or less changes no other one.

`bays` returns [x, 0, z, heading, code], heading as in src/cars.ts (0 looks to +z), code: bits 0-2 shape, 3-6 paint, 7 taken, 8-9 form (0 across, 1 along,
2 slanting), 10 blue zone, 11 beside a street, 12 guessed. Cars are drawn into `solid`. src/parking.ts reads the same code.
"""
import json
import math
import os
import zlib

import numpy as np
import shapely
from rasterio.features import rasterize
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

CELL = 0.5
GUESS = False  # short rows at the kerb of wide quarter streets, by rule only
WIDE, DEEP, LONG, SLIM, AISLE = 2.5, 5.0, 5.8, 2.1, 6.0
#          small car, estate, SUV, saloon, van: length and width as SPECS in src/cars.ts
SIZE = [(4.04, 1.78), (4.64, 1.82), (4.46, 1.86), (4.7, 1.82), (5.3, 1.98)]
SHAPES, PAINTS = [34, 24, 27, 8, 7], [22, 13, 14, 14, 8, 9, 6, 4, 4, 2, 2, 2]  # shares; paints as PAINTS in src/cars.ts
# Rows that neither the map nor the survey outlines, read from the aerial image of 2024 (10 cm): tags as in OpenStreetMap, corners in metres of the game.
SEEN = [({"parking": "street_side", "orientation": "perpendicular"}, [(-57, -0.4), (-46, -1.8), (-38, -2.7), (-29, -2.7), (-17, -1.3), (-17.8, 3.6), (-29, 2.3), (-38, 2.3), (-46, 3.2), (-56.2, 4.6)]),  # Klosterplatz, along the old town
        ({"parking": "street_side", "orientation": "perpendicular"}, [(-9.6, 1.2), (-2.4, 3.6), (-4, 8.3), (-11.2, 5.9)]),
        ({"parking": "street_side", "orientation": "perpendicular"}, [(250.8, 39.5), (255.8, 39.8), (253, 60.4), (248, 60)]),  # beside the tracks at the bridge of the Martin-Disteli-Strasse
        ({"parking": "street_side", "orientation": "perpendicular"}, [(246.4, 62.5), (251.4, 63.2), (246.4, 95.4), (241.4, 95)]),
        ({"parking": "street_side", "orientation": "perpendicular"}, [(263.4, 20.6), (268.2, 21.6), (265.2, 50.4), (260.4, 49.8)]),
        ({"parking": "street_side", "orientation": "perpendicular"}, [(255.4, 62), (260.2, 64.4), (257.2, 96.6), (252.4, 95)])]
CARS = {"primary": 5.4, "secondary": 5.4, "tertiary": 5.2, "unclassified": 4.2, "residential": 3.6, "living_street": 3.4, "service": 3.4}  # what stays free of the carriageway
FREE = {"footway": 1.3, "path": 1.1, "cycleway": 1.6, "steps": 1.5, "pedestrian": 1.7, "track": 1.5, "bridleway": 1.3}  # from the line of a way to a car


def around(a, k):
    """Mean over k x k cells."""
    s = np.pad(np.pad(a, k // 2, mode="edge").astype(np.float64).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    return (s[k:, k:] - s[:-k, k:] - s[k:, :-k] + s[:-k, :-k]) / k ** 2


def chance(x, z, what):
    return zlib.crc32(b"%d %d %d" % (round(x * 10), round(z * 10), what)) / 2 ** 32


def pick(shares, c):
    c *= sum(shares)
    for i, s in enumerate(shares):
        c -= s
        if c < 0:
            return i
    return 0


def rect(e, n, ue, un, long, wide):
    a, b = np.array([ue, un]) * long / 2, np.array([-un, ue]) * wide / 2
    return np.array([(e, n) + a + b, (e, n) - a + b, (e, n) - a - b, (e, n) + a - b])


class Ground:
    """The town in cells of 0.5 m: where no car may stand, where the aerial image shows something on the asphalt, which bays are taken already."""

    def __init__(self, bbox, tf, shape, seen, bad):
        self.e0, self.n0, self.e1, self.n1 = bbox
        self.tf, self.shape, self.seen, self.bad, self.used = tf, shape, seen, bad, np.zeros(shape, bool)

    def at(self, grid, e, n, out=False):
        r, c = np.floor((self.n1 - np.asarray(n)) / CELL).astype(int), np.floor((np.asarray(e) - self.e0) / CELL).astype(int)
        ok = (r >= 0) & (c >= 0) & (r < self.shape[0]) & (c < self.shape[1])
        return np.where(ok, grid[r.clip(0, self.shape[0] - 1), c.clip(0, self.shape[1] - 1)], out)

    def spots(self, e, n, ue, un, long, wide):
        a, b = np.meshgrid(np.linspace(-0.5, 0.5, 11) * long, np.linspace(-0.5, 0.5, 5) * wide)
        return e + ue * a - un * b, n + un * a + ue * b

    def free(self, e, n, ue, un, long, wide):
        q = self.spots(e, n, ue, un, long - 0.3, wide - 0.3)
        return self.at(self.bad, *q, True).mean() < 0.03 and self.at(self.used, *q).mean() < 0.03

    def car(self, e, n, ue, un):
        """Whether something stands out from the asphalt there."""
        return self.at(self.seen, *self.spots(e, n, ue, un, 3.4, 1.3)).mean() > 0.5

    def take(self, ring):
        r0, c0 = int((self.n1 - ring[:, 1].max()) / CELL) - 1, int((ring[:, 0].min() - self.e0) / CELL) - 1
        r1, c1 = int((self.n1 - ring[:, 1].min()) / CELL) + 2, int((ring[:, 0].max() - self.e0) / CELL) + 2
        r0, c0 = max(r0, 0), max(c0, 0)
        n, e = np.meshgrid(self.n1 - (np.arange(r0, min(r1, self.shape[0])) + 0.5) * CELL, self.e0 + (np.arange(c0, min(c1, self.shape[1])) + 0.5) * CELL, indexing="ij")
        self.used[r0:r1, c0:c1] |= shapely.contains_xy(Polygon(ring), e, n)


def lot(g, zone, add, aisles):
    """Rows on a large lot: the direction and the distances that hold the most bays, cars seen there count more, and rows stand along
    the mapped aisles."""
    ring = np.array(shapely.set_precision(zone.exterior, 0.01).normalize().simplify(0.4).coords)  # the same first corner whatever area is built
    d = np.diff(ring, axis=0)
    turn, long = np.degrees(np.arctan2(d[:, 1], d[:, 0])) % 90, np.hypot(*d.T)
    order, tried, best = np.argsort(-long.round(1), kind="stable"), [], (0, None)
    for k in order[:12]:
        if all(min(abs(turn[k] - t), 90 - abs(turn[k] - t)) > 4 for t in tried) and long[k] > 6 and len(tried) < 4:
            tried.append(turn[k])
    for t in [t + s for t in tried or [0.0] for s in (0, 90)]:
        u = np.array([math.cos(math.radians(t)), math.sin(math.radians(t))])
        v = np.array([-u[1], u[0]])
        a, b = ring @ u, ring @ v
        a0, b0, na, nb = a.min(), b.min(), int(np.ptp(a) / CELL) + 1, int(np.ptp(b) / CELL) + 1
        if nb < 9 or na < 5:
            continue
        A, B = np.meshgrid(a0 + (np.arange(na) + 0.5) * CELL, b0 + (np.arange(nb) + 0.5) * CELL)
        E, N = A * u[0] + B * v[0], A * u[1] + B * v[1]
        shut = (~shapely.contains_xy(zone, E, N) | g.at(g.bad, E, N, True) | g.at(g.used, E, N)).astype(float)
        seen = g.at(g.seen, E, N).astype(float)
        total = lambda q: np.pad(q.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        S, C = total(shut), total(seen)
        block = lambda T, r, c, h, w: T[r + h, c + w] - T[r, c + w] - T[r + h, c] + T[r, c]
        rows = {}  # by first cell across: value, first bay, which bays
        for r in range(nb - 9):
            got = (0, 0, [])
            for phase in range(5):
                c = np.arange(phase, na - 4, 5)
                if not len(c):
                    continue
                ok = block(S, r, c, 10, 5) <= 1.5
                hit = block(C, r + 2, c + 1, 6, 3) / 18
                value = (ok * (1 + 0.6 * (hit > 0.5))).sum()
                if value > got[0]:
                    got = (value, 0, c[ok])
            rows[r] = got
        lane = np.array([block(C, r, 0, 12, na) / 40 for r in range(max(0, nb - 11))])  # cars that would stand in the aisle
        # Tokens along the lot: a row (10 cells), an aisle (12), a gap (1). 0 after an aisle, 1 one row after it, 2 two rows, 3 a row that still waits for its aisle.
        small, worst = nb * CELL < 11.5, -1e9
        val = np.full((nb + 13, 4), worst)
        back = {}
        val[0, 0 if small else 3] = 0
        first = True
        for r in range(nb):
            for s in range(4):
                x = val[r, s]
                if x == worst:
                    continue
                moves = [(1, s, 0, None)]
                if r in rows and rows[r][0] > 0 and s != 2 and not (s == 3 and back.get((r, 3), (0, 0, None))[2] is not None):
                    moves.append((10, {0: 1, 1: 2, 3: 3}[s], rows[r][0], r))
                if r < len(lane):
                    moves.append((12, 0, -lane[r] * 0.4, None))
                for step, to, plus, row in moves:
                    if r + step <= nb and x + plus > val[r + step, to] + 1e-9:
                        # State 3 keeps that a row was laid, until an aisle comes.
                        mark = row if row is not None else (back.get((r, 3), (0, 0, None))[2] if s == 3 and to == 3 else None)
                        val[r + step, to] = x + plus
                        back[r + step, to] = (r, s, mark, row)
        cross = sum(np.hypot(*w) for w in aisles if abs(w @ u) < 0.97 * np.hypot(*w)) / (sum(np.hypot(*w) for w in aisles) or 1)
        val[nb] *= 1 - 0.4 * cross
        end = max((0, 1) if not small else (0, 1, 2, 3), key=lambda s: val[nb, s])
        if val[nb, end] > best[0] + 0.01:  # not decided by the last digits
            r, s, chosen = nb, end, []
            while (r, s) in back and r > 0:
                r, s, _, row = back[r, s]
                if row is not None:
                    chosen.append(row)
            best = (val[nb, end], (u, v, a0, b0, [(q, rows[q][2]) for q in chosen], sorted(chosen)))
    if best[1]:
        u, v, a0, b0, list_, all_ = best[1]
        for r, cols in list_:
            away = 1 if (r - 10) in all_ or (r - 11) in all_ else -1 if (r + 10) in all_ or (r + 11) in all_ else 0
            for c in cols:
                p = u * (a0 + (c + 2.5) * CELL) + v * (b0 + (r + 5) * CELL)
                add(p[0], p[1], v[0], v[1], 0, False, away)


def bays(raw, cover, lv95, air, roads, houses, trees, zebras, rails, things, solid, green, water, tf, bbox, oe, on, area, dem, step):
    """`air`: the aerial image, 2 m to a pixel; `roads`, `trees` and `zebras` as they are written; `things`: outlines at the hospital; `dem`: heights every `step` metres; `solid` is changed."""
    draw = lambda shapes: rasterize([s for s in shapes if not s.is_empty], out_shape=solid.shape, transform=tf, default_value=1, dtype="uint8").astype(bool) if shapes else np.zeros(solid.shape, bool)
    line = lambda p: LineString([(x + oe, on - z) for x, _, z in np.reshape(p, (-1, 3))])
    lines = [line(r["p"]) for r in roads]
    tree = shapely.STRtree(lines)
    osm, none = [], []
    with open(os.path.join(raw, "osm", "area.json")) as f:
        for el in json.load(f)["elements"]:
            t = el.get("tags", {})
            if "highway" in t and len([q for q in el.get("geometry", []) if q]) > 1 and any(k.startswith("parking:") and v in ("no", "no_parking", "no_stopping") for k, v in t.items()):
                none.append(LineString(np.column_stack(lv95.transform([q["lon"] for q in el["geometry"] if q], [q["lat"] for q in el["geometry"] if q]))).buffer(3))
            if t.get("amenity") == "parking" and el["type"] == "way" and t.get("parking") not in ("multi-storey", "underground", "rooftop") and not t.get("building") and t.get("layer", "0") == "0":
                p = [q for q in el.get("geometry", []) if q]
                if len(p) > 3:
                    shape = Polygon(np.column_stack(lv95.transform([q["lon"] for q in p], [q["lat"] for q in p]))).buffer(0)
                    if shape.intersects(area) and shape.area > 8:
                        osm.append((t, shape))
    for t, ring in SEEN:
        shape = Polygon([(x + oe, on - z) for x, z in ring])
        if shape.intersects(area):
            osm = [(u, q.difference(shape.buffer(0.5))) for u, q in osm] + [(t, shape)]
    osm = [(t, q) for t, q in osm if q.area > 8]
    none = unary_union(none)
    known = unary_union([s for _, s in osm]) if osm else Polygon()
    rest = cover["parking"].intersection(area).difference(known.buffer(1.0)).buffer(-0.6).buffer(0.6)
    zones = osm + [({"parking": "surveyed"}, s) for s in sorted(getattr(rest, "geoms", [rest]), key=lambda s: (round(s.centroid.x), round(s.centroid.y))) if s.area > 25]
    light = np.asarray(air, np.float32).mean(0)
    asphalt = draw([cover["road"], cover["parking"], known])
    hard = asphalt[1::4, 1::4][:light.shape[0], :light.shape[1]]
    count = around(hard, 21)
    usual = around(light * hard, 21) / np.maximum(count, 0.02)  # mean of the asphalt within 20 m
    seen = np.kron(np.abs(light - usual) > 0.16 * usual, np.ones((4, 4), bool)) & asphalt

    # Where nothing may stand. Cars, bicycles and people of the game drive and walk beside the line of a street or way.
    keep = [ln.buffer(FREE[r["k"]] if r["k"] in FREE else 1.55 if r["k"] == "service" else 1.45, cap_style="flat") for ln, r in zip(lines, roads)]
    bad = draw([h.buffer(0.35) for h in houses] + keep + [line(q["p"]).buffer(2.4) for q in rails] + [Point(oe + z[0], on - z[2]).buffer(z[4] / 2 + 1.5) for z in zebras]
               + [q.buffer(4) for q in things])  # the hospital has cars of its own
    if len(trees):
        bad |= draw([Point(oe + x, on - z).buffer(0.75) for x, z in np.asarray(trees)[:, [0, 2]] / 20])
    # Mouths of streets: nobody parks within 5 m of a crossing.
    ends = {}
    for ln, r in zip(lines, roads):
        if r["k"] in CARS and r["k"] != "service":
            for q in (ln.coords[0], ln.coords[-1]):
                ends[round(q[0]), round(q[1])] = ends.get((round(q[0]), round(q[1])), 0) + 1
    bad |= draw([Point(q).buffer(7) for q, k in ends.items() if k > 2])
    bad |= (solid > 0) | (water > 100)
    lawn = green > 150
    g = Ground(bbox, tf, solid.shape, seen, bad)
    out, rings = [], []

    def nearest(p, kinds, reach=16):
        best = (reach, None)
        for i in tree.query(p.buffer(reach)):
            if roads[i]["k"] in kinds:
                best = min(best, (lines[i].distance(p), int(i)))
        return best

    def room(e, n, ue, un, long, wide):
        """Whether the street beside the bay stays wide enough for the cars that drive there."""
        d, i = nearest(Point(e, n), CARS, 9)
        if i is None:
            return True
        ln, r = lines[i], roads[i]
        s = ln.project(Point(e, n))
        q, a, b = ln.interpolate(s), ln.interpolate(max(0, s - 1)), ln.interpolate(min(ln.length, s + 1))
        k = math.hypot(b.x - a.x, b.y - a.y) or 1
        nx, ny = -(b.y - a.y) / k, (b.x - a.x) / k
        half = (r["wide"][int(np.argmin([math.hypot(x + oe - q.x, on - z - q.y) for x, _, z in np.reshape(r["p"], (-1, 3))]))] if r.get("wide") else r["w"]) / 2
        own = Polygon(rect(e, n, ue, un, long, wide))
        free = 0
        for sign in (1, -1):
            t = 0.5
            while t < half and not g.at(g.used, q.x + sign * nx * t, q.y + sign * ny * t) and not own.contains(Point(q.x + sign * nx * t, q.y + sign * ny * t)):
                t += 0.25
            free += min(t, half)
        need = CARS[r["k"]] if not r["o"] else 3.4
        return free >= min(need, 2 * half - 0.1)

    def add(e, n, ue, un, form, street, away=0, blue=False, guess=False):
        long, wide = (DEEP, WIDE) if form != 1 else (LONG, SLIM)
        if not g.free(e, n, ue, un, long if form != 1 else 5.0, wide) or not area.contains(Point(e, n)) or g.at(lawn, *g.spots(e, n, ue, un, long, wide)).mean() > 0.5 or not room(e, n, ue, un, long, wide):
            return False
        q = rect(e, n, ue, un, long, wide)
        h = dem[((bbox[3] - q[:, 1]) / step).round().astype(int).clip(0, dem.shape[0] - 1), ((q[:, 0] - bbox[0]) / step).round().astype(int).clip(0, dem.shape[1] - 1)]
        if np.ptp(h) > 0.17 * math.hypot(long, wide):
            return False  # across a wall or on a slope
        x, z = e - oe, on - n
        car = g.car(e, n, ue, un)
        taken = chance(x, z, 1) < (0.76 if car else 0.6)
        if away:
            ue, un = (-ue, -un) if away < 0 else (ue, un)
        if form != 1 and chance(x, z, 2) < 0.22 or form != 1 and not away and chance(x, z, 6) < 0.3:
            ue, un = -ue, -un  # most people drive in forwards
        shape, paint = pick(SHAPES, chance(x, z, 3)), pick(PAINTS, chance(x, z, 4))
        if shape == 4 and chance(x, z, 5) < 0.75:
            paint = 0
        g.take(rect(e, n, ue, un, long - 0.5, wide - 0.5))
        out.append([round(x, 2), 0, round(z, 2), round(math.atan2(ue, -un), 3), shape | paint << 3 | taken << 7 | form << 8 | blue << 10 | street << 11 | guess << 12])
        if taken:
            rings.append(Polygon(rect(e, n, ue, un, SIZE[shape][0], SIZE[shape][1])))
        return True

    def along(t, zone, depth):
        """Bays of a narrow outline: one row that follows the street beside it."""
        c = zone.representative_point()
        d, i = min((nearest(q, CARS, 18) for q in (c, zone.centroid)), key=lambda q: q[0])
        frame = np.array(shapely.set_precision(zone, 0.01).normalize().minimum_rotated_rectangle.exterior.coords)[:3]
        k = int(np.hypot(*(frame[1] - frame[0])) < np.hypot(*(frame[2] - frame[1])))
        axis = (frame[k + 1] - frame[k]) / np.hypot(*(frame[k + 1] - frame[k]))
        guide = LineString([np.array(zone.centroid.coords[0]) - axis * 80, np.array(zone.centroid.coords[0]) + axis * 80])
        if i is not None:
            s = lines[i].project(c)
            a, b = (np.array(lines[i].interpolate(q).coords[0]) for q in (max(0, s - 2), min(lines[i].length, s + 2)))
            if abs(np.dot((b - a) / (np.hypot(*(b - a)) or 1), axis)) > 0.94:
                p, q = np.array(lines[i].coords), axis if np.dot(b - a, axis) > 0 else -axis
                guide = LineString([p[0] - q * 25, *p, p[-1] + q * 25])
        way = t.get("orientation", "")
        form = 1 if way == "parallel" else 2 if way == "diagonal" else 0 if way == "perpendicular" else 0 if depth >= 4.0 else 1
        if form != 1 and depth < 3.4:
            form = 1
        step = LONG if form == 1 else WIDE if form == 0 else WIDE / math.sin(math.radians(60))
        span = [guide.project(Point(q)) for q in zone.exterior.coords]
        s, hi, side = min(span), max(span), np.arange(-26, 26, 0.25)
        shapely.prepare(zone)
        blue = "disc" in str(t.get("authentication:disc", "")) or t.get("authentication:disc") == "yes"
        while s + step * 0.9 <= hi:
            m = s + step / 2
            a, b = (np.array(guide.interpolate(q).coords[0]) for q in (m - 0.5, m + 0.5))
            u = (b - a) / (np.hypot(*(b - a)) or 1)
            v = np.array([-u[1], u[0]])
            p = (a + b) / 2 + side[:, None] * v
            into = np.flatnonzero(shapely.contains_xy(zone, p[:, 0], p[:, 1]))
            if len(into):
                o = side[into].mean()
                q = (a + b) / 2 + o * v
                look = v * np.sign(o or 1)
                if form == 2:
                    look = look * math.sin(math.radians(60)) + u * math.cos(math.radians(60)) * (1 if o < 0 else -1)
                if form == 1:
                    look = u if o < 0 else -u  # on the right-hand side of the street
                if add(q[0], q[1], look[0], look[1], form, True, away=0 if form == 1 else 1, blue=blue):
                    s += step
                    continue
            s += 0.5

    for t, zone in sorted(zones, key=lambda q: (q[0].get("parking") not in ("street_side", "lane"), -q[1].area)):
        for part in getattr(zone, "geoms", [zone]):
            half = part.exterior.length / 2
            depth = (half - math.sqrt(max(0, half * half - 4 * part.area))) / 2
            if t.get("parking") in ("street_side", "lane") or depth < 6.6:
                along(t, part, depth)
            else:
                inner = part.buffer(-2)
                inside = [lines[i].intersection(inner) for i in tree.query(part) if roads[i]["k"] == "service"]
                lot(g, part, add, [w for q in inside for h in getattr(q, "geoms", [q]) if h.length > 6 for w in np.diff(np.array(h.coords), axis=0)])
    named = len(out)

    # Wide quarter streets without an outline: two to four bays at the kerb, then a gap, then on the other side.
    walk = draw([cover["pavement"]])
    for ln, r in zip(lines, roads) if GUESS else ():
        if r["k"] not in ("residential", "unclassified", "living_street") or ln.length < 45 or r.get("t") or none.intersects(ln):
            continue
        x, z = ln.coords[0][0] - oe, on - ln.coords[0][1]
        s, sign = 12 + 12 * chance(x, z, 7), 1 if chance(x, z, 8) < 0.5 else -1
        while s < ln.length - 14:
            for _ in range(2 + int(3 * chance(x, s, 9))):
                a, b = (np.array(ln.interpolate(q).coords[0]) for q in (s - 0.5, s + 0.5))
                u = (b - a) / (np.hypot(*(b - a)) or 1)
                v, m = np.array([u[1], -u[0]]) * sign, (a + b) / 2
                out_ = np.arange(1.5, 6, 0.25)
                on_road = g.at(asphalt, m[0] + v[0] * out_, m[1] + v[1] * out_)
                kerb = out_[np.argmin(on_road)] if not on_road.all() else 0
                p = m + v * (kerb + 1)
                # No bay before a driveway: behind the kerb there has to be a pavement or a lawn.
                if kerb > 2.6 and all(g.at(walk, *(p + u * k)) or g.at(green, *(p + u * k)) > 120 for k in (-2, 0, 2)) and s < ln.length - 12:
                    q = m + v * (kerb - 1.1)
                    add(q[0], q[1], *(u * sign), 1, True, guess=True)
                s += LONG
            s += 14 + 22 * chance(x, s, 10)
            sign = -sign
    print("parking: outlines", len(zones), "bays in them", named, "guessed at the kerb", len(out) - named, flush=True)
    if rings:
        solid[draw(rings)] = 1
    return out
