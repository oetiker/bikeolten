"""Gardens of a quarter: cut hedges as measured, and the lines of the low walls along the street. Writes src/gardens.json, read by src/gardens-plan.ts.

    .venv/bin/python tools/gardens.py [--look <folder>]     (about 20 s; --look draws what was found over the aerial image, for checking only)

A rule plus data: another quarter needs a line in AREAS (and in BY_EYE what is wrong there), its squares of the surface model (0.5 m), the terrain model and
the aerial image of 10 cm. A hedge is a band in the surface model, green in the image, that follows a line between two parcels of the survey: no band, no hedge.
Position, width and height come from the band. Metres east and south of ORIGIN as everywhere in the game.
"""
import glob
import json
import os
import sys

import numpy as np
import rasterio
import shapely
from rasterio.windows import from_bounds
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import linemerge, substring, unary_union

sys.path.insert(0, os.path.dirname(__file__))
from survey import KINDS, layer

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(HERE, "data", "raw")
E0, N0 = 2635200, 1244500
AREAS = {"hagmatt": (-170, -550, 80, -330)}
# What the rule gets wrong, seen in the image of 10 cm: hedges whose middle is within a metre of such a point are left out.
BY_EYE = {"hagmatt": [(-162.3, -334.7), (74, -377), (-35, -348), (30, -345), (-142, -443), (-160, -535.8), (8, -460), (-34, -461), (-69, -398), (-55, -406), (38, -485), (-12, -493)]}
# Parcels of shops and offices, by a point in them: no garden wall there.
NO_WALL = {"hagmatt": [(-27.7, -341), (-54, -331.5)]}
# Hedges seen in the image where the survey has no line: roughly along here the rule looks for its band, too.
ALONG = {"hagmatt": [[(-53.7, -509.7), (-54.3, -504.7), (-60.5, -504.2), (-61.4, -500)], [(-131.3, -519.7), (-131.9, -511.3)], [(-21.6, -433.5), (-14.5, -432.9), (-15.1, -425)],
                     [(71.7, -456.8), (69.1, -442)], [(68.5, -439.3), (66.5, -427.7)], [(65.2, -425), (63.3, -414.7)]]}
# Ground read by eye from the image of 10 cm, over what a first rule had marked there by its colour: paths and terraces as (width, line), places for cars and beds as
# outlines, sheds as (end, end, half width). What lies in the shade of houses and trees (45 % of the gardens) is not in it.
GROUND = {"hagmatt": {
    "paved": [(1.5, [(-155.2, -522.7), (-149.0, -522.2)]), (1.6, [(-142.2, -521.0), (-119.2, -518.3)]), (1.2, [(-118.3, -524.4), (-119.4, -517.6)]),
                (1.5, [(-116.9, -517.1), (-107.2, -515.9)]), (1.5, [(-104.5, -515.3), (-87.8, -512.9)]), (1.6, [(-85.2, -512.4), (-78.2, -511.6)]),
                (0.8, [(-82.3, -511.6), (-82.3, -504.0)]), (1.0, [(-145.3, -492.8), (-131.4, -490.7)]), (0.7, [(-137.5, -491.0), (-138.0, -485.7)]),
                (1.0, [(-122.1, -488.9), (-108.7, -486.3)]), (0.8, [(-120.5, -488.2), (-121.3, -481.3)]), (0.8, [(-115.0, -480.0), (-110.1, -479.2)]),
                (1.2, [(-104.5, -489.9), (-105.6, -480.0)]), (1.6, [(-103.0, -484.7), (-89.9, -483.3)]), (2.0, [(-81.0, -479.3), (-75.1, -478.4)]),
                (2.0, [(-69.0, -477.2), (-63.2, -476.2)]), (1.0, [(-137.6, -458.0), (-135.9, -453.9), (-132.2, -450.2)]), (1.2, [(-129.6, -456.2), (-117.1, -454.1)]),
                (0.8, [(-126.2, -454.9), (-126.5, -447.4)]), (1.4, [(-116.6, -467.5), (-117.3, -454.9), (-120.4, -445.0)]), (1.3, [(-114.0, -453.3), (-94.1, -449.9)]),
                (2.4, [(-93.0, -453.9), (-94.1, -446.5), (-96.4, -441.5)]), (1.2, [(-85.7, -447.1), (-77.4, -445.7)]), (2.0, [(-85.7, -413.9), (-77.4, -412.9)]),
                (1.2, [(7.2, -503.4), (6.9, -499.8)]), (1.6, [(10.7, -502.9), (10.5, -500.4)]), (2.2, [(19.2, -501.8), (19.2, -498.9)]),
                (0.8, [(10.5, -499.8), (10.5, -497.9), (9.5, -491.6)]), (1.0, [(41.3, -487.8), (40.5, -482.9)]), (2.0, [(-43.5, -474.2), (-41.0, -473.9)]),
                (1.0, [(-29.9, -473.9), (-25.9, -473.2)]), (1.2, [(-46.3, -464.7), (-42.7, -463.3)]), (0.9, [(-15.7, -472.5), (-16.8, -460.5)]), (2.0, [(-14.1, -469.3), (4.2, -466.0)]),
                (2.4, [(12.1, -463.8), (32.8, -461.1)]), (1.8, [(36.1, -459.5), (38.8, -458.6)]), (1.1, [(-56.4, -445.5), (-36.8, -441.8)]), (1.2, [(-27.2, -440.4), (-14.6, -438.2)]),
                (0.9, [(-32.9, -443.6), (-33.2, -437.1)]), (1.0, [(-8.1, -436.0), (5.0, -433.6)]), (1.0, [(14.5, -431.3), (32.6, -428.0)]), (0.8, [(19.9, -429.5), (18.9, -421.3)]),
                (0.8, [(26.3, -428.4), (25.0, -419.3)]), (2.6, [(-45.2, -406.5), (-25.5, -403.6)]), (0.9, [(-40.3, -403.3), (-41.4, -396.7)]), (2.2, [(-22.3, -402.2), (-2.3, -398.9)]),
                (0.8, [(-21.2, -401.1), (-23.0, -390.7)]), (0.8, [(-16.3, -400.0), (-16.8, -389.9)]), (2.0, [(2.3, -397.1), (14.8, -395.1)]), (0.8, [(13.2, -395.6), (12.3, -388.0)]),
                (1.4, [(-41.4, -376.0), (-42.2, -365.1)]), (1.4, [(-41.4, -375.5), (-33.7, -373.1)]), (3.0, [(-16.1, -366.5), (-12.1, -364.8)]),
                (1.2, [(-17.9, -368.9), (-14.6, -368.6)]), (1.6, [(-3.7, -366.2), (2.3, -364.5)]), (1.2, [(9.9, -357.1), (7.9, -349.1)])],
    "places": [[(-59.6, -504.6), (-54.4, -504.0), (-55.4, -498.6), (-61.2, -499.0)], [(-53.9, -468.2), (-49.5, -467.1), (-50.1, -464.4), (-54.5, -464.9)],
                [(-20.4, -432.7), (-14.1, -432.0), (-15.2, -425.9), (-21.9, -426.2)], [(-8.9, -430.0), (-1.2, -429.1), (-1.8, -423.7), (-9.9, -424.3)]],
    "beds": [[(20.6, -427.3), (25.7, -426.5), (25.0, -421.8), (19.9, -422.4)], [(15.9, -429.5), (19.2, -428.9), (18.1, -421.8), (14.8, -422.4)],
                [(27.1, -427.8), (31.7, -427.3), (30.1, -419.6), (26.3, -420.7)], [(-20.4, -398.9), (-16.8, -398.4), (-17.6, -391.3), (-21.9, -392.0)],
                [(-15.7, -397.3), (-4.3, -396.2), (-5.1, -388.3), (-16.8, -389.1)], [(0.6, -362.9), (2.8, -362.4), (2.3, -359.6), (0.4, -360.2)]],
    "sheds": [((-11.0, -510.4), (-11.0, -507.8), 1.0), ((-7.7, -383.9), (-7.7, -381.8), 0.9), ((5.3, -381.1), (7.9, -380.7), 1.0)]}}
STEP = 0.5  # metres between two profiles across a parcel line
LOW, HIGH = 0.6, 3.6  # metres: what a cut hedge measures
WIDE = 2.6  # wider is a shrubbery


def raster(pattern, bands, step, b):
    """A piece of the squares of a kilometre, rows from north to south; b in metres of the survey."""
    out = np.full((bands, round((b[3] - b[1]) / step), round((b[2] - b[0]) / step)), np.nan, np.float32)
    for e in range(int(b[0] // 1000), int(b[2] // 1000) + 1):
        for n in range(int(b[1] // 1000), int(b[3] // 1000) + 1):
            files = glob.glob(os.path.join(RAW, pattern % (e, n)))
            x0, y0, x1, y1 = max(b[0], e * 1000), max(b[1], n * 1000), min(b[2], e * 1000 + 1000), min(b[3], n * 1000 + 1000)
            if not files or x1 <= x0 or y1 <= y0:
                continue
            with rasterio.open(files[0]) as s:
                d = s.read(list(range(1, bands + 1)), window=from_bounds(x0, y0, x1, y1, s.transform), out_shape=(bands, round((y1 - y0) / step), round((x1 - x0) / step)))
            r, c = round((b[3] - y1) / step), round((x0 - b[0]) / step)
            out[:, r:r + d.shape[1], c:c + d.shape[2]] = d
    return out


class Quarter:
    """Pictures and survey of one area, asked in coordinates of the game."""

    def __init__(self, area, ground):
        self.x0, self.z0, x1, z1 = area[0] - 6, area[1] - 6, area[2] + 6, area[3] + 6
        b = (E0 + self.x0, N0 - z1, E0 + x1, N0 - self.z0)
        self.high = raster("surface-%d-%d/*.tif", 1, 0.5, b)[0] - raster("terrain-%d-%d/*.tif", 1, 0.5, b)[0]
        self.air = np.nan_to_num(raster("swissimage-2024-10cm/*_%d-%d_0.1_2056.tif", 3, 0.1, b))
        r, g, bl = self.air
        # Leaves against roofs, asphalt and cars; in deep shade there is no telling, there the height decides.
        self.leaf = (((g > r * 1.02) & (g > bl * 1.1)) | (self.air.max(0) < 75)).astype(np.float32)
        turn = lambda o: shapely.transform(o, lambda p: p[:, :2] * [1, -1] + [-E0, N0])
        kinds = [(k, turn(shapely.make_valid(shapely.force_2d(o)))) for k, o in layer(RAW, "bodenbedeckung", b)]
        self.kinds = kinds
        self.house = unary_union([o for k, o in kinds if k == "Gebaeude"])
        self.paved = unary_union([o for k, o in kinds if KINDS.get(k) in ("road", "parking", "pavement", "yard")])
        # What was seen in the image counts like what was surveyed: no hedge grows over a path.
        self.seen = [LineString(p).buffer(w / 2, cap_style="flat", join_style="mitre") for w, p in ground["paved"]] + [Polygon(p) for p in ground["places"]]
        # Eaves hide the terrace at the foot of the house: it goes on to the wall.
        self.seen = [o.union(o.buffer(1.3, cap_style="flat").intersection(self.house.buffer(1.4))) if o.distance(self.house) < 1.3 and o.area > 4 else o for o in self.seen]
        self.seen = [max(getattr(o, "geoms", [o]), key=lambda g: g.area).simplify(0.1) for o in self.seen]
        self.paved = unary_union([self.paved, *(o.buffer(-0.2) for o in self.seen)])
        self.street = unary_union([o for k, o in kinds if k in ("Strasse_Weg", "Trottoir")])
        self.garden = unary_union([o for k, o in kinds if k in ("Gartenanlage", "uebrige_humusierte", "Hecke")])
        self.parcels = [turn(shapely.force_2d(o)) for _, o in layer(RAW, "grundstueck", b)]
        self.inside = box(*area)

    def at(self, grid, step, x, z):
        r, c = ((z - self.z0) / step).astype(int), ((x - self.x0) / step).astype(int)
        return grid[np.clip(r, 0, grid.shape[0] - 1), np.clip(c, 0, grid.shape[1] - 1)]


def smooth(v, n=2):
    """Middle value of the neighbours, then their mean."""
    m = np.array([np.median(v[max(0, i - n):i + n + 1]) for i in range(len(v))])
    return np.array([m[max(0, i - n):i + n + 1].mean() for i in range(len(v))])


def bands(q, along):
    """Runs of [x, z, half width, height, whether both sides were seen] along the parcel lines, every STEP metres."""
    lines = linemerge(unary_union([p.boundary for p in q.parcels]).intersection(q.inside))
    # A parking place cut out of a front garden often has a hedge around it, too.
    places = [o.boundary for k, o in q.kinds if k == "Parkplatz" and o.intersects(q.garden) and o.area < 120]
    more = unary_union(places).difference(lines.buffer(1.5)).intersection(q.inside)
    offs, found = np.arange(-2.8, 2.81, 0.2), []
    for line in [*getattr(lines, "geoms", [lines]), *getattr(more, "geoms", [more]), *map(LineString, along)]:
        n = int(line.length / STEP)
        if n < 6:
            continue
        s = (np.arange(n) + 0.5) * STEP
        mid = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
        d = shapely.get_coordinates(shapely.line_interpolate_point(line, np.minimum(s + 0.6, line.length))) - shapely.get_coordinates(shapely.line_interpolate_point(line, np.maximum(s - 0.6, 0)))
        d /= np.hypot(*d.T)[:, None] + 1e-9
        x, z = mid[:, :1] - d[:, 1:] * offs, mid[:, 1:] + d[:, :1] * offs
        # Means over three places along the line: a single leaf does not make a hedge.
        h = np.mean([q.at(q.high, 0.5, x + d[:, :1] * a, z + d[:, 1:] * a) for a in (-0.3, 0, 0.3)], 0)
        leaf = np.mean([q.at(q.leaf, 0.1, x + a, z + b) for a in (-0.2, 0, 0.2) for b in (-0.2, 0, 0.2)], 0)
        built = shapely.contains_xy(q.house.buffer(0.6), x, z)
        row, last = [], None
        for i in range(n):
            ok = (h[i] > LOW) & (h[i] < HIGH) & ~built[i]
            best = None
            low = (h[i] < LOW) & ~built[i]
            for a in np.flatnonzero(ok & ~np.r_[False, ok[:-1]]):
                b = a
                while b + 1 < len(ok) and ok[b + 1]:
                    b += 1
                if (b - a + 1) * 0.2 < 0.4:
                    continue
                free_a, free_b = a > 0 and low[a - 1], b + 1 < len(ok) and low[b + 1]
                wall = (a > 0 and built[i, a - 1]) or (b + 1 < len(ok) and built[i, b + 1])
                parts = []
                if (free_a and free_b or (free_a or free_b) and wall) and (b - a + 1) * 0.2 <= WIDE:
                    parts.append((a, b, 1))
                else:  # shrubs or a crown behind it: only the side that ends in the open is known
                    parts += [(a, a + 6, 0)] * bool(free_a and b - a >= 6 and abs(offs[a]) < 1.3) + [(b - 6, b, 0)] * bool(free_b and b - a >= 6 and abs(offs[b]) < 1.3)
                for c, e, whole in parts:
                    if leaf[i, c:e + 1].mean() < 0.5:
                        continue
                    middle, wide, top = (offs[c] + offs[e]) / 2, (e - c + 1) * 0.2, np.percentile(h[i, c:e + 1], 75)
                    score = abs(middle) + (abs(middle - last) if last is not None else 0)
                    if best is None or score < best[0]:
                        best = score, middle, wide, top, whole
            last = best[1] if best else None
            row.append(best[1:] if best else None)
        # Together belongs what goes on without a jump; gaps up to 1.5 m are closed.
        run = []
        def end():
            if len(run) and run[-1][0] - run[0][0] >= 5 and len(run) >= 0.75 * (run[-1][0] - run[0][0] + 1):
                k = np.arange(run[0][0], run[-1][0] + 1)
                # The top is cut along a string: heights are taken over 5 m.
                o, w, t = (smooth(np.interp(k, [r[0] for r in run], [r[j] for r in run]), n) for j, n in ((1, 2), (2, 2), (3, 5)))
                # A cut hedge has an even top and goes straight on; shrubs do not. The surface model makes everything about a cell wider than it is.
                if np.median(np.abs(np.diff([r[3] for r in run]))) < 0.22 and np.median(np.abs(np.diff([r[1] for r in run]))) < 0.25:
                    found.append(np.c_[mid[k, 0] - d[k, 1] * o, mid[k, 1] + d[k, 0] * o, np.clip(w - 0.5, 0.6, 1.8) / 2, t, np.interp(k, [r[0] for r in run], [r[4] for r in run])])
        for i, r in enumerate(row):
            if r is None:
                continue
            if run and (i - run[-1][0] > 4 or abs(r[0] - run[-1][1]) > 0.7 or abs(r[2] - run[-1][3]) > 1.1):
                end()
                run = []
            run.append((i, *r))
        end()
    return found


def free(q, found):
    """Keeps hedges off everything paved, or a path would be narrower than it is, or closed."""
    out = []
    for f in found:
        pts, new = shapely.points(f[:, :2]), []
        dist = np.where(shapely.contains_xy(q.paved, f[:, 0], f[:, 1]), -1, 1) * shapely.distance(q.paved.boundary, pts)
        near = shapely.get_coordinates(shapely.get_point(shapely.shortest_line(pts, q.paved.boundary), 1))
        for (x, z, half, h, whole), d, (px, pz) in zip(f, dist, near):
            u = np.array([x - px, z - pz]) * np.sign(d) / (abs(d) or 1)
            # The survey ends the pavement where the hedge begins; the measured band hangs over it.
            if d < half + 0.05:
                thin = max(0.3, (half + d) / 2)
                if d < -0.45:
                    new.append(None)
                    continue
                x, z, half = x + u[0] * (thin + 0.05 - d), z + u[1] * (thin + 0.05 - d), thin
                if q.paved.contains(Point(x, z)) or q.paved.distance(Point(x, z)) < half - 0.1 or q.house.distance(Point(x, z)) < half:
                    new.append(None)
                    continue
            new.append((x, z, half, h, whole))
        run = []
        for p in new + [None]:
            if p and (not run or np.hypot(p[0] - run[-1][0], p[1] - run[-1][1]) < 1.2):
                run.append(p)
                continue
            if len(run) >= 5:
                out.append(np.array(run))
            run = [p] if p else []
    return out


def join(q, found):
    """Two pieces of the same hedge below a crown: the space between them, up to 3 m, is not open ground."""
    found = list(found)
    while True:
        best = None
        for i, a in enumerate(found):
            for j, b in enumerate(found):
                if i == j:
                    continue
                for A in (a, a[::-1]):
                    gap = np.hypot(*(b[0, :2] - A[-1, :2]))
                    if gap > 3 or best and gap > best[0]:
                        continue
                    n = max(2, int(gap / 0.25))
                    way = A[-1, :2] + (b[0, :2] - A[-1, :2]) * np.linspace(0, 1, n)[:, None]
                    d1, d2 = A[-1, :2] - A[-5, :2], b[4, :2] - b[0, :2]
                    if gap > 0.7 and (q.at(q.high, 0.5, *way[1:-1].T).size and q.at(q.high, 0.5, *way[1:-1].T).min() < LOW):
                        continue
                    if d1 @ d2 / (np.hypot(*d1) * np.hypot(*d2)) < 0.8 or LineString(way).buffer(0.3).intersects(q.paved.buffer(-0.02)) or LineString(way).buffer(0.3).intersects(q.house) or abs(A[-1, 3] - b[0, 3]) > 1:
                        continue
                    best = gap, i, j, np.vstack([A, b])
        if not best:
            return found
        found = [f for k, f in enumerate(found) if k not in best[1:3]] + [best[3]]


def once(found):
    """What was found from two lines stays in the longer piece."""
    out = []
    for f in sorted(found, key=len, reverse=True):
        twice = np.zeros(len(f), bool)
        for o in out:
            twice |= shapely.distance(LineString(o[:, :2]), shapely.points(f[:, :2])) < o[:, 2].mean() + 0.2
        keep = f[~twice]
        if len(keep) >= 5 and np.hypot(*np.diff(keep[:, :2], axis=0).T).max() < 1.2:
            out.append(keep)
    return out


def colour(q, f):
    """Middle colour of the hedge from above. The image is from May: bright green are fresh leaves, so the hedge sheds them; dark ones, and those in the shade, are taken for evergreen. A guess."""
    x, z = (np.concatenate([f[:, i] + a for a in (-0.2, 0, 0.2)]) for i in (0, 1))
    return np.array([np.median(q.at(b, 0.1, x, z)) for b in q.air]) / 255


def thin(f):
    """Leaves out points that lie within 6 cm of the line through their neighbours, in place, width and height."""
    f = f[:, :4]

    def go(a, b):
        if b - a < 2:
            return []
        t = np.linspace(0, 1, b - a + 1)[1:-1, None]
        far = np.abs(f[a + 1:b] - (f[a] + (f[b] - f[a]) * t)) / [0.06, 0.06, 0.12, 0.15]
        k = far.max(1).argmax()
        return go(a, a + 1 + k) + [a + 1 + k] + go(a + 1 + k, b) if far[k].max() > 1 else []
    return f[[0, *go(0, len(f) - 1), len(f) - 1]]


def walls(q, never):
    """Street side of every parcel with a house (no hall, no school) and a garden: lines along the pavement, and the openings where something paved meets it."""
    front, gates = [], []
    street, seen = q.street.buffer(0.12), unary_union(q.seen).buffer(0.3)
    for p in q.parcels:
        own = p.intersection(unary_union([o for k, o in q.kinds if k == "Gartenanlage" and o.intersects(p)]))
        if not p.intersects(q.inside) or own.area < 40 or not 40 < p.intersection(q.house).area < 800 or p.area > 3500 or any(p.contains(Point(o)) for o in never):
            continue
        # Street and garden meet on the border of the survey's surfaces; a parcel may reach under the pavement.
        side = own.buffer(0.02).boundary.intersection(street).intersection(q.inside)
        gates += [g for g in getattr(side.intersection(seen), "geoms", [side.intersection(seen)]) if g.length > 0]
        side = side.difference(seen)
        front += [g for g in getattr(side, "geoms", [side]) if g.length > 0]
        hard = p.intersection(unary_union([o for k, o in q.kinds if k in ("Gebaeudeerschliessung", "Parkplatz", "uebrige_befestigte") and o.intersects(p)]))
        door = hard.buffer(0.02).boundary.intersection(street).intersection(q.inside)
        gates += [g for g in getattr(door, "geoms", [door]) if g.length > 0]
    whole = lambda g: [o for o in getattr(linemerge(unary_union(g)), "geoms", [linemerge(unary_union(g))]) if o.length > 0.8]
    return whole(front), whole(gates)


def high(q, a, b):
    """Height of a shed: the middle of what the surface model has along it."""
    t = np.linspace(0, 1, 9)
    return round(float(np.clip(np.median(q.at(q.high, 0.5, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)), 1.8, 3)), 1)


def rows(bed):
    """Rows of plants along the longer side of a bed, 1.3 m apart, the earth between them bare; that there are some is seen, where each of them stands is a guess."""
    c = shapely.get_coordinates(bed.minimum_rotated_rectangle)
    a, b = (c[1] - c[0], c[2] - c[1]) if np.hypot(*(c[1] - c[0])) > np.hypot(*(c[2] - c[1])) else (c[2] - c[1], c[0] - c[1])
    start, wide = c[1], np.hypot(*b)
    n = max(1, int(wide / 1.3))
    lines = [LineString([start + b * (i + 0.5) / n - a, start + b * (i + 0.5) / n + a]).intersection(bed.buffer(-0.25)) for i in range(n)]
    return [g for g in lines if g.length > 1]


def main():
    look = sys.argv[sys.argv.index("--look") + 1] if "--look" in sys.argv else None
    out = {}
    for name, area in AREAS.items():
        g = GROUND[name]
        q = Quarter(area, g)
        hedges = [f for f in join(q, once(free(q, bands(q, ALONG[name])))) if np.hypot(*np.diff(f[:, :2], axis=0).T).sum() > 2 and not any(np.hypot(f[:, 0] - x, f[:, 1] - z).min() < 1 for x, z in BY_EYE[name])]
        low, gates = walls(q, NO_WALL[name])
        out[name] = {"hedges": [{"p": [round(float(v), 2) for r in thin(f) for v in r], "e": int(colour(q, f)[1] < 0.41)} for f in hedges],
                     "walls": [[round(float(v), 2) for r in shapely.get_coordinates(g.simplify(0.04)) for v in r] for g in low],
                     # Paved, beds: outlines. Rows, sheds: posts like those of the hedges.
                     "paved": [[round(float(v), 1) for r in o.exterior.coords[:-1] for v in r] for o in q.seen],
                     "beds": [[v for r in o for v in r] for o in g["beds"]],
                     "rows": [[round(float(v), 2) for r in shapely.get_coordinates(o) for v in (*r, 0.14, 0.16 + 0.07 * (i % 3))] for i, o in enumerate(o for b in g["beds"] for o in rows(Polygon(b)))],
                     "sheds": [[*a, w, high(q, a, b), *b, w, high(q, a, b)] for a, b, w in g["sheds"]]}
        long = [np.hypot(*np.diff(f[:, :2], axis=0).T).sum() for f in hedges]
        print(f"{name}: {len(hedges)} hedges, {sum(long):.0f} m, height {np.percentile(np.concatenate([f[:, 3] for f in hedges]), [5, 50, 95]).round(1)}, width {np.percentile(np.concatenate([f[:, 2] * 2 for f in hedges]), [5, 50, 95]).round(1)}; {np.mean(np.concatenate([f[:, 4] for f in hedges]) < 0.5):.0%} with shrubs behind, where 1.4 m of the band are taken; walls {sum(o.length for o in low):.0f} m in {len(low)} pieces, {len(gates)} openings of {np.median([o.length for o in gates]):.1f} m, longest {max(o.length for o in gates):.0f} m; "
              f"{sum(o.area for o in q.seen):.0f} m2 paved, {sum(Polygon(b).area for b in g['beds']):.0f} m2 beds, {len(g['sheds'])} sheds")
        if look:
            draw(q, hedges, low, os.path.join(look, name))
    with open(os.path.join(HERE, "src", "gardens.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))


def draw(q, hedges, low, to):
    from PIL import Image, ImageDraw
    im = Image.fromarray(q.air.astype(np.uint8).transpose(1, 2, 0))
    d = ImageDraw.Draw(im)
    px = lambda x, z: ((x - q.x0) * 10, (z - q.z0) * 10)
    for i, f in enumerate(hedges):
        for s in (-1, 1):
            t = np.gradient(f[:, :2], axis=0)
            t /= np.hypot(*t.T)[:, None] + 1e-9
            d.line([px(x - tz * w * s, z + tx * w * s) for (x, z, w, *_), (tx, tz) in zip(f, t)], fill=(255, 0, 200), width=2)
        d.text(px(*f[len(f) // 2, :2]), f"{i}: {np.median(f[:, 3]):.1f}", fill=(255, 255, 0), font_size=20)
    for g in low:
        d.line([px(x, z) for x, z in shapely.get_coordinates(g)], fill=(0, 220, 255), width=3)
    im.save(to + ".png")


if __name__ == "__main__":
    main()
