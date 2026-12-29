"""Shapes of streets and bridges from the official cadastral survey of the canton of Solothurn (data/raw/survey-*).

Everything is in LV95 metres. The survey has no heights: decks take theirs from the surface model where that is at hand
(data/raw/surface-*, 0.5 m, the squares with bridges) and from the terrain at their ends elsewhere.
"""
import os
from collections import defaultdict

import numpy as np
import pyogrio
import rasterio
import shapely
from rasterio.windows import from_bounds
from shapely.geometry import LineString, MultiLineString, Point, Polygon
from shapely.ops import unary_union

ROAD, PAVED, ISLAND, BALLAST, SETT, YARD = range(6)
# What the survey calls the ground, and what it looks like in the game; all other kinds are green or bare.
KINDS = {"Strasse_Weg": "road", "Parkplatz": "parking", "Trottoir": "pavement", "Verkehrsinsel": "island", "Bahn": "rail",
         "Gebaeudeerschliessung": "yard", "uebrige_befestigte": "yard", "Lagerplatz": "yard", "Sportanlage_befestigt": "yard",
         "Boeschungsbauwerk": "yard", "uebrige_vegetationslose": "bare", "Geroell_Sand": "yard",
         "fliessendes Gewaesser": "water", "Wasserbecken": "water", "Gebaeude": "house",
         "Gartenanlage": "green", "uebrige_humusierte": "green", "geschlossener_Wald": "forest", "Hecke": "green", "Parkanlage_humusiert": "green",
         "Sportanlage_humusiert": "green", "Acker_Wiese": "green", "Friedhof": "green", "Parkanlage_bestockt": "green", "Obstkultur": "green",
         "uebrige_Intensivkultur": "green", "Reben": "green", "uebrige_bestockte": "forest", "stehendes Gewaesser": "water", "Fels": "bare", "Steinbruch": "bare", "Deponie": "bare"}


def layer(raw, name, bbox):
    """Pairs of kind and shape of one layer, from all communes."""
    for folder in sorted(f for f in os.listdir(raw) if f.startswith("survey-") and os.path.isdir(os.path.join(raw, f))):
        path = os.path.join(raw, folder, next(f for f in os.listdir(os.path.join(raw, folder)) if f.endswith(".gpkg")))
        meta, _, shapes, fields = pyogrio.raw.read(path, layer=name, bbox=bbox, columns=["art_txt"])
        yield from zip(fields[list(meta["fields"]).index("art_txt")], shapely.from_wkb(shapes))


def border(raw):
    """Outline of all surveyed communes together."""
    shapes = []
    for folder in sorted(f for f in os.listdir(raw) if f.startswith("survey-") and os.path.isdir(os.path.join(raw, f))):
        path = os.path.join(raw, folder, next(f for f in os.listdir(os.path.join(raw, folder)) if f.endswith(".gpkg")))
        shapes += list(shapely.from_wkb(pyogrio.raw.read(path, layer="gemeindegrenze", columns=[])[2]))
    return unary_union(shapes)


class Survey:
    def __init__(self, raw, bbox):
        self.cover = defaultdict(list)
        for kind, shape in layer(raw, "bodenbedeckung", bbox):
            if kind not in KINDS:
                print("WARNING survey: unknown ground", kind)
            self.cover[KINDS.get(kind, "yard")].append(shape if shape.is_valid else shape.buffer(0))
        self.objects = defaultdict(list)
        for kind, shape in layer(raw, "einzelobjekt_flaeche", bbox):
            self.objects[kind].append(shape if shape.is_valid else shape.buffer(0))
        self.all = {kind: unary_union(shapes) for kind, shapes in self.cover.items()}
        self.raw, self.tiles = raw, {}

    def surface(self, e, n):
        """Height of the surface model (bridges included), nan where there is none."""
        e, n = np.broadcast_arrays(np.asarray(e, float), np.asarray(n, float))
        out = np.full(e.shape, np.nan)
        for tile in set(zip((e.ravel() // 1000).astype(int), (n.ravel() // 1000).astype(int))):
            if tile not in self.tiles:
                folder = os.path.join(self.raw, "surface-%d-%d" % tile)
                name = next((f for f in os.listdir(folder) if f.endswith(".tif")), None) if os.path.isdir(folder) else None
                self.tiles[tile] = rasterio.open(os.path.join(folder, name)) if name else None
            src = self.tiles[tile]
            here = (e // 1000 == tile[0]) & (n // 1000 == tile[1])
            if src is None or not here.any():
                continue
            w = from_bounds(e[here].min() - 1, n[here].min() - 1, e[here].max() + 1, n[here].max() + 1, src.transform).round_offsets().round_lengths(op="ceil")
            a, t = src.read(1, window=w, boundless=True), src.window_transform(w)
            r = ((t.f - n[here]) / -t.e).astype(int).clip(0, a.shape[0] - 1)
            c = ((e[here] - t.c) / t.a).astype(int).clip(0, a.shape[1] - 1)
            out[here] = a[r, c]
        return out


def runs(flags, ring):
    """Start and end (exclusive, may pass the end of the ring) of each run of equal flags along a closed ring."""
    n = len(flags)
    cuts = [i for i in range(n) if flags[i] != flags[i - 1]]
    return [(a, cuts[(k + 1) % len(cuts)] + (n if k + 1 == len(cuts) else 0), bool(flags[a])) for k, a in enumerate(cuts)] if cuts else [(0, n, int(flags[0]))]


class Deck:
    """A surveyed bridge: its outline, a height profile along its direction, and where it meets the ground."""
    REACH = 2.6  # the deck runs on over the ground at its ends, so that the coarse terrain mesh cannot open a gap
    STEP = 2.0

    def __init__(self, kind, name, shape, along, survey, raw_ground, ramps=(), plan=None, joints=()):
        """`ramps` are ends whose height is known: (unit vector pointing out of that end, height). `plan` gives the heights where
        tools/bridges.py has worked them out, and `joints` are the other pieces of the same bridge."""
        self.kind, self.name, self.shape = kind, name, shapely.simplify(shape, 0.02)
        ring = np.array(self.shape.exterior.coords)[:-1]
        self.dir = along / np.linalg.norm(along)
        self.origin = np.array([self.shape.centroid.x, self.shape.centroid.y])
        s = (ring - self.origin) @ self.dir
        self.lo, self.hi = s.min(), s.max()
        self.ramps = [(1 if way @ self.dir > 0 else -1, h) for way, h in ramps]
        self.only = False  # a footbridge: every way tagged as a bridge there is on it
        self.joints = unary_union(joints).buffer(0.12) if len(joints) else None
        if plan:
            self.guessed, self.across = True, 0.0
            at = np.arange(self.lo - 6, self.hi + 6.01, self.STEP)
            self.s0, self.h = at[0], plan(*(self.origin[:, None] + self.dir[:, None] * np.clip(at, self.lo, self.hi)))
        else:
            self.levels(survey, raw_ground)
        self.edges(raw_ground)

    def levels(self, survey, raw_ground):
        """Height along the deck, and its slope across: a smooth surface through the surface model, or a line between the ends."""
        cross = np.array([-self.dir[1], self.dir[0]])
        length = self.hi - self.lo
        x0, y0, x1, y1 = self.shape.bounds
        gx, gy = np.meshgrid(np.arange(x0, x1, 0.8), np.arange(y0, y1, 0.8))
        hit = shapely.contains_xy(self.shape.buffer(-0.7), gx, gy)
        p = np.column_stack([gx[hit], gy[hit]]) - self.origin
        z = survey.surface(gx[hit], gy[hit])
        self.guessed = self.kind == "alte" or np.isnan(z).mean() > 0.2
        self.across = 0.0
        at = np.arange(self.lo - 6, self.hi + 6.01, self.STEP)
        if self.guessed:
            ends = []
            for e in (-1, 1):
                # The coarse terrain falls off before the end of the deck; the street is as high as the best place a few metres on.
                far = np.arange(1.5, 6.1, 0.75)[:, None] * e + (self.lo if e < 0 else self.hi)
                spot = self.origin + far[..., None] * self.dir + np.array([-1.5, 0, 1.5])[None, :, None] * cross
                ends.append(float(np.median(raw_ground(spot[..., 0], spot[..., 1]), axis=1).max()))
            for e, h in self.ramps:
                ends[e > 0] = h
            self.h = np.interp(at, [self.lo, self.hi], ends)
        else:
            s, v = p @ self.dir / (length / 2), p @ cross
            grade = 4 if length > 30 else 2
            basis = np.column_stack([s ** k for k in range(grade + 1)] + [v])
            ok = free = np.isfinite(z) & (z - raw_ground(gx[hit], gy[hit]) > 0.8)  # not where the deck runs into a hillside
            low, high = (s[free].min(), s[free].max()) if free.any() else (-1, 1)
            for _ in range(8):  # cars and people stand on the deck in the surface model: leave out what is far from the fit
                fit = np.linalg.lstsq(basis[ok], z[ok], rcond=None)[0]
                off = z - basis @ fit
                ok = free & (np.abs(off) < max(0.08, 2 * np.std(off[ok])))
            self.across = float(fit[-1])
            self.h = sum(fit[k] * np.clip(at / (length / 2), low - 0.02, high + 0.02) ** k for k in range(grade + 1))
        self.s0 = at[0]

    def height(self, e, n):
        x, y = np.asarray(e, float) - self.origin[0], np.asarray(n, float) - self.origin[1]
        level = np.interp(x * self.dir[0] + y * self.dir[1], self.s0 + np.arange(len(self.h)) * self.STEP, self.h)
        return level + self.across * (y * self.dir[0] - x * self.dir[1])

    def edges(self, raw_ground):
        """Sort the outline: land where the ground goes on at the same height, open where it falls off, else a hillside above it."""
        outline = shapely.geometry.polygon.orient(self.shape).exterior  # counterclockwise: the outside is on the right
        ring, n = np.array(outline.coords), int(outline.length / 0.5)
        p = np.array([outline.interpolate(i / n, normalized=True).coords[0] for i in range(n)])
        q = np.array([outline.interpolate((i + 0.5) / n, normalized=True).coords[0] for i in range(n)])
        d = np.roll(p, -1, axis=0) - p
        d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
        out = np.column_stack([d[:, 1], -d[:, 0]])
        level = self.height(q[:, 0], q[:, 1])
        gap = np.array([raw_ground(q[:, 0] + out[:, 0] * m, q[:, 1] + out[:, 1] * m) - level for m in (1.7, 2.6, 3.5, 4.4, 5.3)])
        gap[1:, np.abs(out @ self.dir) < 0.5] = np.nan  # only where the deck ends may the ground begin further away
        land = np.nanmin(np.abs(gap), axis=0) < 0.55
        for e, _ in self.ramps:
            land |= (out @ self.dir * e > 0.5) & ((q - self.origin) @ self.dir * e > max(-self.lo, self.hi) * 0.5)
        self.drop = float(-np.percentile(gap[0], 15))
        kind = np.where(land, 1, np.where(gap[0] > 0.55, 2, 0))
        for size, value in ((3, 1), (3, 0)):  # short runs are noise of the terrain model
            for a, b, flag in runs(kind, p):
                if flag != value and b - a < size * 2 and b - a < n:
                    kind[np.arange(a, b) % n] = value
        if self.joints is not None:
            kind[shapely.contains_xy(self.joints, q[:, 0], q[:, 1])] = 3
        self.land, self.open, self.seam = [], [], []
        for a, b, flag in runs(kind, p):
            what, c = kind[a % n], p[np.arange(a, b + 1) % n]
            if self.joints is not None and what == 0:  # up to the corner at the next piece of the bridge, or side and railing have a gap there
                for i, q in ((0, (a - 1) % n), (-1, b % n)):
                    corner = ring[np.hypot(*(ring - (p[q] + p[(q + 1) % n] if i == 0 else p[q] + p[q - 1]) / 2).T).argmin()] if kind[q] == 3 else c[i]
                    if np.hypot(*(corner - c[i])) < 0.6:
                        c[i] = corner
            line = LineString(c).simplify(0.03)
            if what == 3:
                self.seam.append(line)
            elif flag < 2:
                (self.land if flag else self.open).append(line)
        self.ends = unary_union(self.land) if self.land else MultiLineString()
        # The deck runs on over the ground there, but not sideways past its own edges.
        self.full = unary_union([self.shape] + [line.buffer(self.REACH, cap_style="flat") for line in self.land] + [line.buffer(0.04, cap_style="flat") for line in self.seam]).buffer(0.01).buffer(-0.01)
        if self.full.geom_type != "Polygon":
            self.full = max(self.full.geoms, key=lambda g: g.area)
        self.full = shapely.simplify(Polygon(self.full.exterior), 0.03)

    def carries(self, line, tagged):
        """Whether a way that meets the outline runs over the deck (True) or below it."""
        if self.only and tagged:
            return True
        if self.shape.contains(line):
            return tagged
        cut = line.intersection(self.shape.exterior)
        points = [Point(c) for g in getattr(cut, "geoms", [cut]) for c in g.coords]
        near = [self.ends.distance(p) < 0.6 or tagged and any(g.distance(p) < 0.6 for g in self.seam) for p in points]
        return sum(near) * 2 >= len(near) if near else tagged


def strips(shape, deck):
    """Cut a part of a deck across its direction, so that its triangles can follow the height profile; triangles as n x 3 x 2."""
    cross = np.array([-deck.dir[1], deck.dir[0]])
    if not any(g.geom_type == "Polygon" for g in getattr(shape, "geoms", [shape])) or shape.is_empty:
        return np.zeros((0, 3, 2))
    s = (np.vstack([np.array(g.exterior.coords) for g in getattr(shape, "geoms", [shape]) if g.geom_type == "Polygon"]) - deck.origin) @ deck.dir
    out = []
    first = int(np.floor((s.min() - deck.s0) / deck.STEP))
    for k in range(first, int(np.ceil((s.max() - deck.s0) / deck.STEP))):
        a, b = deck.s0 + k * deck.STEP, deck.s0 + (k + 1) * deck.STEP
        band = Polygon([deck.origin + deck.dir * u + cross * v for u, v in ((a, -99), (b, -99), (b, 99), (a, 99))])
        piece = shape.intersection(band)
        for g in getattr(piece, "geoms", [piece]):
            if g.geom_type == "Polygon" and g.area > 0.002:
                for tri in shapely.constrained_delaunay_triangles(g).geoms:
                    c = np.array(shapely.geometry.polygon.orient(tri).exterior.coords)[:3]
                    if tri.area > 1e-4:
                        out.append(c)
    return np.array(out).reshape(-1, 3, 2)
