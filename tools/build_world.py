"""Turn the raw geodata into the compact files the game loads (public/world/, see docs/tiles.md).

World axes: x = east, y = up, z = south, in metres from ORIGIN (LV95).

`--area whole` builds all of Olten and Trimbach. The core (the area of the first version) is then built first, alone, in a run of its own, and
its streets, heights, trees and kerbs are taken over from there: numbers and colours of houses, trees and lanes stay what they were, and the rest
is joined to it. The core ends at a straight edge, so what lies within a few metres of that edge may change.
"""
import argparse
import colorsys
import json
import math
import multiprocessing
import os
import pickle
import subprocess
import sys
import tempfile
import time
from collections import defaultdict

import numpy as np
import rasterio
import shapely
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import from_origin
from shapely.geometry import LineString, MultiLineString, MultiPoint, Point, Polygon, box
from shapely.ops import linemerge, polygonize, unary_union

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from centre import centre, nearest, normals, off_walls, points, section, spans  # noqa: E402
from kerbs import borders, kerbs, lowered, until  # noqa: E402
from survey import BALLAST, ISLAND, PAVED, ROAD, SETT, YARD, Deck, Survey, border, strips  # noqa: E402
from swissbuildings import RAW, read_layer  # noqa: E402
import bridges as plans  # noqa: E402
from rails import Rails  # noqa: E402
import hammer  # noqa: E402
import parking  # noqa: E402
import quay  # noqa: E402
import suedwest  # noqa: E402
import tiles  # noqa: E402
import town_map  # noqa: E402
import trimbach_station  # noqa: E402
import tunnels  # noqa: E402

options = argparse.ArgumentParser(description=__doc__)
options.add_argument("--out", default=os.path.join(os.path.dirname(os.path.dirname(RAW)), "public", "world"), help="folder for the files of the game")
options.add_argument("--faces", default=os.path.join(RAW, "faces.json"), help="list of all fronts, for tools/facade_views.py")
options.add_argument("--area", choices=("core", "whole"), default="core")
options.add_argument("--state", help=argparse.SUPPRESS)  # the core for a build of the whole area: written instead of the files of the game
options = options.parse_args()
OUT = options.out
for folder in (OUT, os.path.dirname(os.path.abspath(options.faces))):
    os.makedirs(folder, exist_ok=True)
CORE = E0, N0, E1, N1 = 2634344, 1243684, 2635984, 1245228  # LV95 metres, multiples of 4
OE, ON = 2635200, 1244500
WHOLE = options.area == "whole"
STEP = 2
MASK = 0.5
FINE = 4  # subsamples per mask pixel and direction: the game finds an edge between two pixels to a few centimetres
lv95 = Transformer.from_crs(4326, 2056, always_xy=True)


def chance(e, n, what):
    """A number in 0..1 that depends on nothing but the place and what it is for. No random numbers are drawn one after the other
    in this file: a single tree more or less would give all that follow another place, size and kind."""
    mix = np.zeros(np.broadcast(e, n).shape, np.uint64)
    with np.errstate(over="ignore"):
        for v in (np.asarray(e), np.asarray(n), np.asarray(what)):
            mix = mix ^ np.round(v * 100).astype(np.int64).astype(np.uint64)
            for shift in (30, 27):
                mix = (mix ^ mix >> np.uint64(shift)) * np.uint64(0xBF58476D1CE4E5B9) + np.uint64(0x9E3779B97F4A7C15)
        mix = mix ^ mix >> np.uint64(31)
    return (mix >> np.uint64(11)) * 2.0 ** -53

t0 = time.time()


def log(*a):
    print(f"[{time.time() - t0:5.1f}s]", *a, flush=True)


core_box = area = box(*CORE)
communes, before = None, None
if WHOLE:
    with tempfile.TemporaryDirectory() as folder:
        state = os.path.join(folder, "core.pickle")
        subprocess.run([sys.executable, os.path.abspath(__file__), "--out", folder, "--faces", os.path.join(folder, "faces.json"), "--state", state], check=True)
        with open(state, "rb") as f:
            before = pickle.load(f)
    communes = border(RAW)
    area = communes.buffer(120).union(core_box).simplify(0.5)
    E0, N0 = (int(v // 4 * 4) for v in area.bounds[:2])
    E1, N1 = (int(-(-v // 4) * 4) for v in area.bounds[2:])
    log("core done; box", E0, N0, E1, N1)
shapely.prepare(area)
shapely.prepare(core_box)
rows, cols = (N1 - N0) // STEP, (E1 - E0) // STEP
r_core, c_core = (N1 - CORE[3]) // STEP, (CORE[0] - E0) // STEP  # first cell of the core


# --- terrain -----------------------------------------------------------------
def mosaic(kind, bands):
    """The sheets of 1 km, and where there is none (outside the communes) the coarse picture of the hills."""
    out = np.full((bands, rows, cols), np.nan, np.float32)
    for e in range(E0 // 1000, (E1 - 1) // 1000 + 1):
        for n in range(N0 // 1000, (N1 - 1) // 1000 + 1):
            folder = os.path.join(RAW, f"{kind}-{e}-{n}")
            if not os.path.isdir(folder):
                continue
            r, c = (N1 - (n + 1) * 1000) // STEP, (e * 1000 - E0) // STEP
            r0, c0, r1, c1 = max(r, 0), max(c, 0), min(r + 500, rows), min(c + 500, cols)
            with rasterio.open(os.path.join(folder, next(f for f in os.listdir(folder) if f.endswith(".tif")))) as sheet:
                out[:, r0:r1, c0:c1] = sheet.read(list(range(1, bands + 1)))[:, r0 - r:r1 - r, c0 - c:c1 - c]
    i, j = np.nonzero(np.isnan(out[0]))
    if len(i):
        coarse = np.load(os.path.join(RAW, "backdrop.npz"))["height" if bands == 1 else "color"].reshape(bands, 350, 350).astype(np.float32)
        y, x = (1251000 - N1 + (i + 0.5) * STEP) / 40 - 0.5, (E0 - 2628000 + (j + 0.5) * STEP) / 40 - 0.5
        r, c = np.floor(y).astype(int), np.floor(x).astype(int)
        y, x = (y - r).astype(np.float32), (x - c).astype(np.float32)
        out[:, i, j] = (coarse[:, r, c] * (1 - x) + coarse[:, r, c + 1] * x) * (1 - y) + (coarse[:, r + 1, c] * (1 - x) + coarse[:, r + 1, c + 1] * x) * y
        inside = shapely.contains_xy(area, E0 + (j + 0.5) * STEP, N1 - (i + 0.5) * STEP).sum()
        log("no sheet of", kind, "for", len(i), "cells of 4 m2,", int(inside), "of them in the area: filled from the coarse one")
    return out


dem = mosaic("terrain", 1)[0]
natural = dem.copy()  # as surveyed, before streets and bridge ends are levelled
air = mosaic("image", 3)
log("terrain", dem.shape, dem.min(), dem.max())


def cells(bounds):
    """Rows, columns and middles of the cells whose middle lies in a box."""
    x0, y0, x1, y1 = bounds
    i = np.arange(max(0, int((N1 - y1) / STEP) - 1), min(rows, int((N1 - y0) / STEP) + 2))
    j = np.arange(max(0, int((x0 - E0) / STEP) - 1), min(cols, int((x1 - E0) / STEP) + 2))
    e, n = E0 + (j + 0.5) * STEP, N1 - (i + 0.5) * STEP
    i, j = i[(n > y0) & (n < y1)], j[(e > x0) & (e < x1)]
    i, j = (q.ravel() for q in np.meshgrid(i, j, indexing="ij"))
    return i, j, E0 + (j + 0.5) * STEP, N1 - (i + 0.5) * STEP


def with_core(grid, old, except_for=None):
    """Puts the heights of the core back, with a soft change over 16 m along its edge and around `except_for`."""
    if not WHOLE:
        return grid
    r, c = old.shape
    edge = np.minimum(np.minimum(np.arange(r), np.arange(r)[::-1])[:, None], np.minimum(np.arange(c), np.arange(c)[::-1]))
    w = np.clip(edge * STEP / 16, 0, 1)
    if except_for is not None and not except_for.is_empty:
        i, j, e, n = cells(except_for.buffer(16).intersection(core_box).bounds) if except_for.distance(core_box) < 16 else ([], [], [], [])
        if len(i):
            i, j = i - r_core, j - c_core
            ok = (i >= 0) & (j >= 0) & (i < r) & (j < c)
            w[i[ok], j[ok]] = np.minimum(w[i[ok], j[ok]], np.clip(shapely.distance(except_for, shapely.points(e[ok], n[ok])) / 16, 0, 1))
    part = grid[r_core:r_core + r, c_core:c_core + c]
    part[:] = np.where(w == 1, old, old * w + part * (1 - w))
    return grid


def ground(e, n, dem=None):
    """Bilinear terrain height; samples sit at cell centres."""
    dem = globals()["dem"] if dem is None else dem
    x = np.clip((np.asarray(e, float) - E0) / STEP - 0.5, 0, cols - 1.001)
    y = np.clip((N1 - np.asarray(n, float)) / STEP - 0.5, 0, rows - 1.001)
    i, j = np.floor(y).astype(int), np.floor(x).astype(int)
    fy, fx = y - i, x - j
    return (dem[i, j] * (1 - fx) + dem[i, j + 1] * fx) * (1 - fy) + (dem[i + 1, j] * (1 - fx) + dem[i + 1, j + 1] * fx) * fy


# --- OpenStreetMap -----------------------------------------------------------
def load(name):
    with open(os.path.join(RAW, "osm", name)) as f:
        return json.load(f)["elements"]


def coords(geometry):
    pts = [p for p in geometry if p]
    if not pts:
        return np.zeros((0, 2))
    e, n = lv95.transform([p["lon"] for p in pts], [p["lat"] for p in pts])
    return np.column_stack([e, n])


def shape_of(el):
    return el.get("geometry") or [m.get("geometry") for m in el.get("members", [])]


nodes, ways = [], []
elements = load("osm.json")
known = len(elements)
if WHOLE:  # first what the core was made of, then everything new that does not lie in it
    seen = {(el["type"], el["id"]): shape_of(el) for el in elements}
    for el in load("area.json"):
        key = el["type"], el["id"]
        if key not in seen or (el["type"] == "relation" and el["tags"].get("natural") == "water" and seen[key] != shape_of(el)):
            elements.append(el)
fresh = 0  # index of the first way that is not in the file of the core
LINKS = {"primary_link": "primary", "secondary_link": "secondary", "tertiary_link": "tertiary"}
for number, el in enumerate(elements):
    if number == known:
        fresh = len(ways)
    if number >= known and el["tags"].get("highway") in LINKS:
        el["tags"]["highway"] = LINKS[el["tags"]["highway"]]
    if el["type"] == "node":
        if number >= known and core_box.contains(Point(coords([el])[0])):
            continue
        nodes.append((el["tags"], coords([el])[0]))
    elif el["type"] == "way" and el.get("geometry"):
        c = coords(el["geometry"])
        if len(c) > 1:
            ways.append((el["tags"], c, el["id"]))
    elif el["type"] == "relation":
        lines = [LineString(coords(m["geometry"])) for m in el.get("members", [])
                 if m.get("role") != "inner" and len([p for p in m.get("geometry", []) if p]) > 1]
        for p in polygonize(unary_union(lines)) if lines else []:
            ways.append((el["tags"], np.array(p.exterior.coords), el["id"]))
fresh = fresh or len(ways)
log("osm", len(nodes), "nodes", len(ways), "ways, new", len(ways) - fresh)


survey = Survey(RAW, (E0, N0, E1, N1))
log("survey", {k: len(v) for k, v in survey.cover.items()})


def poly(c):
    p = Polygon(c) if len(c) > 3 else None
    return p if p is None or p.is_valid else p.buffer(0)


def closed(c):
    return len(c) > 3 and np.allclose(c[0], c[-1])


def new_only(shape, k):
    """The part of a shape that counts: ways that the core did not know end at its edge."""
    return shape if shape is None or k < fresh else shape.difference(core_box)


ponds = unary_union([new_only(poly(c), k) for k, (t, c, _) in enumerate(ways) if k < fresh and (t.get("natural") == "water" or t.get("leisure") == "swimming_pool") and closed(c)]
                    # Rivers are lakes with members; the survey knows their banks better as far as it reaches.
                    + [q.difference(communes) if q.area > 5000 else q for k, (t, c, _) in enumerate(ways) if k >= fresh and (t.get("natural") == "water" or t.get("leisure") == "swimming_pool")
                       and closed(c) for q in [new_only(poly(c), k)] if q is not None])

ROAD_WIDTH = {"primary": 11, "secondary": 9, "tertiary": 8, "unclassified": 6.5, "residential": 6, "living_street": 5.5,
              "service": 4, "pedestrian": 6, "cycleway": 3, "footway": 2.2, "path": 1.8, "track": 3, "steps": 2.2}
CARS = ("primary", "secondary", "tertiary", "unclassified", "residential", "living_street")


opened = set()  # ways tagged as tunnels that in fact only pass below a surveyed bridge


def under(t):
    return id(t) not in opened and (t.get("tunnel") in ("yes", "culvert") or str(t.get("layer", "0")).startswith("-"))


def width(t):
    kind = t["highway"]
    w = ROAD_WIDTH[kind]
    lanes = t.get("lanes", "")
    if kind in ("primary", "secondary", "tertiary") and lanes.isdigit():
        w = max(6.5, int(lanes) * 3.1 + (2.6 if "lane" in (t.get("cycleway"), t.get("cycleway:both")) else 0.6))
    return w


def osm_lines():
    """The streets as OpenStreetMap draws them, with their usual width."""
    return [(t, densify(line, 1.0), width(t), closed(c)) for _, t, c, _, outer in both_sides() if t.get("highway") in ROAD_WIDTH and not under(t) for line in clip_lines(c, outer)]


def level_streets(dem, water, lines, streets):
    """Make every street level across its width, as if it had been built into the slope. Lines are (tags, points 1 m apart, width, is a ring)."""
    pts, hs, half = [], [], []
    streets = unary_union([LineString(c).buffer(w / 2 + 3.5) for t, c, w in streets if t["highway"] in CARS and t.get("bridge") in (None, "no")])
    shapely.prepare(streets)
    for t, p, w, ring in lines:
        if t["highway"] == "steps" or ring or t.get("bridge") not in (None, "no"):
            continue
        h, w = ground(p[:, 0], p[:, 1], dem), np.broadcast_to(w, len(p))
        if t["highway"] in ("footway", "path", "cycleway", "track"):  # the street next to it sets the level
            keep = ~shapely.contains_xy(streets, p[:, 0], p[:, 1])
            p, h, w = p[keep], h[keep], w[keep]
            if not len(p):
                continue
        pts.append(p)
        hs.append(np.convolve(np.pad(h, 4, mode="edge"), np.ones(9) / 9, "valid"))
        half.append(w / 2 + 0.6)
    pts, hs, half = np.concatenate(pts), np.concatenate(hs), np.concatenate(half)
    out, size = dem.copy(), 512 if WHOLE else max(rows, cols)
    for r in range(0, rows, size):
        for c in range(0, cols, size):
            part, e, n = dem[r:r + size, c:c + size], E0 + c * STEP, N1 - r * STEP
            on = (pts[:, 0] > e - 12) & (pts[:, 0] < e + part.shape[1] * STEP + 12) & (pts[:, 1] < n + 12) & (pts[:, 1] > n - part.shape[0] * STEP - 12)
            if on.any() or not WHOLE:
                out[r:r + size, c:c + size] = level_block(part, e, n, pts[on], hs[on], half[on], water)
    return out


def level_block(dem, E0, N1, pts, hs, half, water):
    rows, cols = dem.shape
    best, value, reach = np.full(dem.shape, np.inf), dem.copy(), np.zeros(dem.shape)
    ci, cj = ((N1 - pts[:, 1]) / STEP).astype(int), ((pts[:, 0] - E0) / STEP).astype(int)
    for di in range(-4, 5):
        for dj in range(-4, 5):
            i, j = ci + di, cj + dj
            ok = (i >= 0) & (j >= 0) & (i < rows) & (j < cols)
            d = np.hypot(E0 + (j + 0.5) * STEP - pts[:, 0], N1 - (i + 0.5) * STEP - pts[:, 1])
            for k in np.array_split(np.flatnonzero(ok), 1):
                order = k[np.lexsort((hs[k], half[k], -d[k]))]  # nearest last, so it wins the assignment; where streets meet the widest, whatever their order
                tmp = np.full(dem.shape, np.inf)
                tmp[i[order], j[order]] = d[order]
                val, wid = np.zeros(dem.shape), np.zeros(dem.shape)
                val[i[order], j[order]], wid[i[order], j[order]] = hs[order], half[order]
                nearer = tmp < best
                best[nearer], value[nearer], reach[nearer] = tmp[nearer], val[nearer], wid[nearer]
    weight = np.clip(1 - (best - reach) / 2.5, 0, 1)
    weight[~np.isfinite(best)] = 0
    i, j = np.nonzero(weight)
    weight[i, j] *= ~shapely.contains_xy(water, E0 + (j + 0.5) * STEP, N1 - (i + 0.5) * STEP)
    return (dem * (1 - weight) + value * weight).astype(np.float32)


# --- bridges and lines with heights ---------------------------------------------
def densify(line, step=4.0):
    n = max(1, int(math.ceil(line.length / step)))
    return np.array([line.interpolate(i / n, normalized=True).coords[0] for i in range(n + 1)])


def clip_lines(c, outer=False):
    """The parts of a line in the core, or those outside it."""
    g = LineString(c)
    g = g.difference(core_box).intersection(area) if outer else g.intersection(core_box)
    return [x for x in getattr(g, "geoms", [g]) if x.geom_type == "LineString" and x.length > (0.3 if outer else 2)]


def both_sides():
    """Every way with its number, first for the core and then for what is outside."""
    return [(k, *way, outer) for outer in ((False, True) if WHOLE else (False,)) for k, way in enumerate(ways) if outer or k < fresh]


# The old covered bridge: its roof hides the deck in the surface model, and its carriageway is not tagged as a bridge.
alte = next(poly(c) for t, c, _ in ways if t.get("name") == "Alte Brücke" and t.get("man_made") == "bridge")


def old_bridges():
    """Ways tagged as bridges, by kind and name; first those of the core."""
    found = list(bridges_in(core_box))
    if WHOLE:
        found += [b for b in bridges_in(area) if not any(b[1].distance(old[1]) < 0.01 for old in found) and not core_box.contains(b[1])]
    return found


def bridges_in(area):
    groups = defaultdict(list)
    for t, c, _ in ways:
        if closed(c) or t.get("bridge") in (None, "no") or under(t):
            continue
        if t.get("highway") in ROAD_WIDTH:
            groups[("road", t["highway"], t.get("name") or t.get("alt_name", ""))].append((width(t), LineString(c)))
        elif t.get("railway") in ("rail", "narrow_gauge"):
            groups[("rail", "rail", "")].append((4.6, LineString(c)))
    for (group, kind, name), parts in groups.items():
        w, lines = max(p[0] for p in parts), [p[1] for p in parts]
        merged = linemerge(MultiLineString(lines)) if len(lines) > 1 else lines[0]
        for line in getattr(merged, "geoms", [merged]):
            if area.contains(line) and line.length > 3:
                yield "rail" if group == "rail" else kind, line, w, name


def ramp(dem, p, d, h, w, reach=9.0):
    """Blend the terrain up or down to the end of a bridge deck."""
    d = d / (np.linalg.norm(d) or 1)
    r, c = int((N1 - p[1]) / STEP), int((p[0] - E0) / STEP)
    k = int((reach + w) / STEP) + 2
    for i in range(max(0, r - k), min(rows, r + k + 1)):
        for j in range(max(0, c - k), min(cols, c + k + 1)):
            v = np.array([E0 + (j + 0.5) * STEP, N1 - (i + 0.5) * STEP]) - p
            s, t = float(v @ d), abs(float(v[0] * d[1] - v[1] * d[0]))
            if -1.5 < s < reach and t < w / 2 + 1.5:
                f = 1 - max(0.0, s - 2) / (reach - 2)
                dem[i, j] += (h - 0.02 - dem[i, j]) * max(0.0, f)


def add_bridge(dem, kind, line, w, name):
    """Ramp the terrain up to both ends of a bridge and return the bridge."""
    a, b = np.array(line.coords[0]), np.array(line.coords[-1])
    d0 = a - np.array(line.interpolate(min(3, line.length / 2)).coords[0])
    d1 = b - np.array(line.interpolate(max(line.length - 3, line.length / 2)).coords[0])

    def end(p, d):
        d = d / (np.linalg.norm(d) or 1)
        return float(max(ground(*(p + d * s), dem) for s in (0, 1.5, 3, 4.5)))

    h0, h1 = end(a, d0), end(b, d1)
    if kind != "rail":
        ramp(dem, a, d0, h0, w)
        ramp(dem, b, d1, h1, w)
    pts = densify(line, 3)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    h = h0 + (h1 - h0) * s / s[-1] + 0.05
    return dict(kind=kind, name=name, w=w, line=line, pts=pts, h=h)


def house_ground():
    """The terrain the houses stand on. Their floors were set, and their fronts drawn, on a ground levelled along the plain
    OpenStreetMap lines and ramped up to simple bridges. The streets have moved since; the houses must not follow them."""
    if WHOLE:
        streams = unary_union([LineString(c).buffer(4 if t.get("name") == "Dünnern" else 1.2) for t, c, _ in ways if t.get("waterway") in ("stream", "canal", "ditch") and t.get("tunnel") is None])
        streams = streams.difference(unary_union([LineString(c).buffer(width(t) / 2 + 1.2) for t, c, _ in ways if t.get("highway") in ROAD_WIDTH and not under(t)]))
        out = level_streets(natural, unary_union([survey.all["water"], streams, ponds]), osm_lines(), [(t, c, width(t)) for t, c, _ in ways if t.get("highway") in ROAD_WIDTH and not under(t)])
        for kind, line, w, name in old_bridges():
            if not core_box.contains(line):
                add_bridge(out, kind, line, w, name)
        return with_core(out, before["house_dem"])
    banks = [LineString(coords(e["geometry"])) for e in load("aare.json") if e["type"] == "way" and "place" not in e.get("tags", {})]
    if banks[0].is_ring:
        aare = Polygon(banks[0].coords).buffer(0).intersection(area)
    else:
        river = next(LineString(c) for t, c, _ in ways if t.get("name") == "Aare" and t.get("waterway") == "river")
        aare = unary_union([g for g in shapely.ops.split(area, banks[0]).geoms if river.intersection(g).length > 0.3 * river.intersection(area).length])
    streams = unary_union([LineString(c).buffer(4 if t.get("name") == "Dünnern" else 1.2) for t, c, _ in ways
                           if t.get("waterway") in ("stream", "canal", "ditch") and t.get("tunnel") is None])
    streams = streams.difference(unary_union([LineString(c).buffer(width(t) / 2 + 1.2) for t, c, _ in ways if t.get("highway") in ROAD_WIDTH and not under(t)]))
    out = level_streets(natural, unary_union([aare, streams.intersection(area), ponds.intersection(area)]), osm_lines(), [(t, c, width(t)) for t, c, _ in ways if t.get("highway") in ROAD_WIDTH and not under(t)])
    rect = np.array(alte.minimum_rotated_rectangle.exterior.coords)[:4]
    if np.linalg.norm(rect[0] - rect[1]) < np.linalg.norm(rect[1] - rect[2]):
        rect = np.roll(rect, -1, axis=0)
    line = [(rect[0] + rect[3]) / 2, (rect[1] + rect[2]) / 2]
    add_bridge(out, "alte", LineString(sorted(line, key=lambda p: p[0])), min(float(np.linalg.norm(rect[1] - rect[2])), 7.5), "Alte Brücke")
    for kind, line, w, name in old_bridges():
        if not alte.buffer(1).contains(line.centroid):
            add_bridge(out, kind, line, w, name)
    return out


house_dem = house_ground()


# Bridges that go on as a ramp between walls. The coarse terrain blurs those walls into a slope, so that nothing meets the deck:
# name, direction out of that end (east, north), height of the ramp, its length.
RAMPS = {"Gheidweg": ((-0.45, -0.9), 412.8, 15.0)}


def find_decks():
    """One deck for every surveyed bridge that carries a street or rails, or that joins two banks."""
    lines = [("rail" if "railway" in t else "road", t.get("bridge") not in (None, "no"), t, LineString(c)) for t, c, _ in ways if not closed(c)
             and (t.get("highway") in ROAD_WIDTH or t.get("railway") in ("rail", "narrow_gauge"))]
    line_tree = shapely.STRtree([q[3] for q in lines])
    inner, outer = core_box.buffer(-3), area.buffer(-3)
    out = []
    for shape in survey.objects["Bruecke_Passerelle"]:
        if shape.area >= 25 and inner.contains(shape):
            deck = one_deck(shape, [lines[i] for i in np.sort(line_tree.query(shape, predicate="intersects"))])
            if deck:
                deck.in_core, deck.more = True, ()
                out.append(deck)
    if WHOLE:  # outside the core tools/bridges.py joins, completes and bends them
        ways_on = [dict(t=t, line=LineString(c)) for t, c, _ in ways if math.dist(c[0], c[-1]) > 0.1 and (t.get("highway") in ROAD_WIDTH or t.get("highway") in plans.FAST or t.get("railway") in ("rail", "narrow_gauge"))]
        out += plans.decks(survey, ways_on, under, lambda e, n: ground(e, n, natural), communes, [q for q in survey.objects["Bruecke_Passerelle"] if q.area >= 25 and outer.contains(q) and not inner.contains(q)], log, where, filled)
    return out


def filled(shape, level):
    """Raise the surveyed terrain to the surface model where that sees a street about as high as `level`."""
    i, j, e, n = cells(shape.bounds)
    top = survey.surface(e, n)
    up = shapely.contains_xy(shape, e, n) & (np.abs(top - level) < 1.5) & (top > natural[i, j] + 0.3)
    natural[i[up], j[up]] = top[up]
    log("terrain filled up behind a bridge", *where(shape), int(up.sum()), "cells")


def where(shape):
    return round(shape.centroid.x - OE), round(ON - shape.centroid.y)


def one_deck(shape, lines):
    rail = survey.all["rail"].intersection(shape).area > shape.area / 2
    kind = "alte" if alte.buffer(2).contains(shape.centroid) else "rail" if rail else "road"
    on = [(tagged, t, line.intersection(shape)) for k, tagged, t, line in lines if (k == "rail") == rail and (tagged or not under(t))]
    on = sorted((x for x in on if x[2].length > 4), key=lambda x: (-x[0], -x[2].length))
    if on:
        c = np.array((max(on[0][2].geoms, key=lambda g: g.length) if hasattr(on[0][2], "geoms") else on[0][2]).coords)
        along = c[-1] - c[0]
    else:
        c = np.array(shape.minimum_rotated_rectangle.exterior.coords)
        along = max(c[1] - c[0], c[2] - c[1], key=np.linalg.norm)
    name = next((t["name"] for _, t, _ in on if t.get("name")), "")
    deck = Deck(kind, "Alte Brücke" if kind == "alte" else name, shape, along, survey, lambda e, n: ground(e, n, natural),
                [(np.array(RAMPS[name][0]), RAMPS[name][1])] if name in RAMPS else [])
    ends = [(np.array(line.interpolate(0.5, normalized=True).coords[0]) - deck.origin) @ deck.dir > 0 for line in deck.land]
    if (len(set(ends)) < 2 and not on) or deck.drop < 1:
        log("no deck for a bridge at", *where(shape), round(shape.area), "m2")
        return None
    deck.cars = any(t.get("highway") in CARS for _, t, _ in on)
    deck.piers = [p for p in survey.objects["Pfeiler"] if p.intersects(shape)]
    if kind != "alte":  # abutments reach out sideways, and only their part below the deck is drawn
        deck.piers = [g for p in deck.piers for q in [p.intersection(shape.buffer(0.1))] for g in getattr(q, "geoms", [q]) if g.geom_type == "Polygon" and g.area > 0.3]
    return deck


decks = find_decks()
# The tracks: heights of their own, and the decks of the railway with them (tools/rails.py).
tracks = Rails(ways, decks, survey, lambda e, n: ground(e, n, natural), (E0, N0, E1, N1), before and before["rails"], log, where)
decks = tracks.decks(decks, (natural, E0, N1, STEP), [(LineString(c), width(t) / 2 if "highway" in t else 1.5) for t, c, _ in ways if not under(t) and t.get("bridge") in (None, "no")
                     and (t.get("highway") in ROAD_WIDTH or t.get("waterway") in ("stream", "canal", "ditch"))], unary_union([survey.all["water"], ponds]), ground)
for d in decks:
    log("deck", d.kind, d.name, round(d.shape.area), "m2,", round(d.hi - d.lo), "m, heights", np.round([d.height(*(d.origin + d.dir * s)) for s in (d.lo, 0, d.hi)], 1),
        "from the ends" if d.guessed else "measured", "land", [round(g.length) for g in d.land], "open", [round(g.length) for g in d.open], "piers", len(d.piers))
deck_tree = shapely.STRtree([d.full for d in decks])


def decks_at(shape, reach=0):
    """The decks near a shape, in their order."""
    return [decks[i] for i in np.sort(deck_tree.query(box(*shape.bounds).buffer(reach + 0.1)))]


for t, c, _ in ways:
    if "highway" in t and under(t):
        line = LineString(c)
        for d in decks_at(line):
            below = line.intersection(d.shape)
            if below.length > 0.55 * line.length:
                p = densify(max(getattr(below, "geoms", [below]), key=lambda g: g.length), 1)
                if (d.height(p[:, 0], p[:, 1]) - ground(p[:, 0], p[:, 1], natural)).min() > 3:
                    opened.add(id(t))
                    log("open below a bridge:", t["highway"], t.get("name", ""), round(line.length), "m")


# Short road tunnels outside the core that are nothing but a street below the tracks: open, with the ground dug out under the decks.
cuttings = []
for t, c, _ in ways:
    if t.get("highway") in CARS and under(t) and not core_box.contains(LineString(c)):
        line = LineString(c)
        above = [d for d in decks_at(line, 20) if d.kind == "rail" and d.shape.distance(line) < 20]
        if line.intersection(unary_union([d.shape for d in above])).length > 0.4 * line.length:
            opened.add(id(t))
            opened.update(id(q) for q, k, _ in ways if q.get("railway") == "rail" and under(q) and line.buffer(8).contains(LineString(k)))
            cuttings.append((t.get("name"), line, [d.shape for d in above]))
            log("tunnel as a street below decks:", t.get("name", ""), round(line.length), "m,", len(above), "decks")


def settle(dem):
    """Bring the terrain to the level of a deck all along its ends, and keep it below the deck elsewhere."""
    dem = dem.copy()
    for d in decks:
        i, j, e, n = cells(d.shape.buffer(9).bounds)
        pts = shapely.points(e, n)
        inside = shapely.contains(d.shape, pts)
        dem[i[inside], j[inside]] = np.minimum(dem[i[inside], j[inside]], d.height(e, n)[inside] - 0.06)
        if d.ends.is_empty:
            continue
        gap = shapely.distance(d.ends, pts)
        near = ~inside & (gap < 8) & (gap < shapely.distance(unary_union(d.open), pts) + 1e-6 if d.open else True)
        if d.kind == "rail":  # what passes beside an abutment keeps its height, except where it lies at the level of the tracks anyway
            near &= ~shapely.contains_xy(passing_by(d), e, n)
        for g, pt, r, c in zip(gap[near], pts[near], i[near], j[near]):
            q = d.ends.interpolate(d.ends.project(pt)) if d.ends.geom_type == "LineString" else shapely.ops.nearest_points(d.ends, pt)[0]
            w = 1 - max(0.0, g - 3) / 5
            dem[r, c] += (float(d.height(q.x, q.y)) - 0.03 - dem[r, c]) * w * w * (3 - 2 * w)
    return dem


def passing_by(d):
    """The strips of all streets near a deck that lie at another level, at least so wide that no cell of the ground at the level of the deck pulls them along."""
    out = []
    for r in streets_at(d.shape, 9):
        if not above_street(d, r):
            p = densify(LineString(r["p"]), 1)
            p = p[shapely.distance(d.shape, shapely.points(p)) < 12]
            off = ground(p[:, 0], p[:, 1], natural) - d.height(p[:, 0], p[:, 1]) if len(p) else np.zeros(0)
            p = p[(off < -1.2) | (off > 0.5)]  # a little below, the terrain model only falls off beside the abutment
            if len(p) > 1:
                out.append(LineString(p).buffer(max(2.4, float(np.median(r["w"])) / 2 + 0.5)))
    return unary_union(out)


def above_street(d, r):
    """Whether a street of the game runs over a deck. Rail decks carry streets for cars too, tagged as a bridge or not."""
    return d.carries(LineString(r["c"]), r["t"].get("bridge") not in (None, "no")) and (d.kind != "rail" or r["t"]["highway"] in CARS)


def ramped(dem):
    """Fill the terrain up to the ramps, and dig out the paths below a deck: beside a wall the coarse terrain is a slope."""
    dem = dem.copy()

    def near(shape, reach):
        i, j, e, n = cells(shape.buffer(reach).bounds)
        return i, j, shapely.points(e, n)

    for d in decks:
        if d.name in RAMPS and d.in_core:
            _, h, long = RAMPS[d.name]
            ways_on = unary_union([LineString(r["p"]) for r in streets if r["t"].get("name") == d.name])
            way = ways_on.intersection(d.shape.buffer(long)).difference(d.shape.buffer(-1))
            way = min(getattr(way, "geoms", [way]), key=lambda g: abs(float(np.median(ground(*np.array(g.coords).T, natural))) - h))
            i, j, pts = near(way, 6)
            w = np.clip((5.2 - shapely.distance(way, pts)) / 2.6, 0, 1)
            fill = (h - 0.03 - dem[i, j]) * w * ~shapely.contains(d.shape, pts)
            dem[i, j] += np.maximum(fill, 0)
        for r in streets_at(d.shape):
            line = LineString(r["p"])
            if r["foot"] and r["t"]["highway"] != "steps" and line.intersects(d.shape) and not above_street(d, r):
                part = line.intersection(d.shape.buffer(4))
                for part in getattr(part, "geoms", [part]):
                    p = densify(part, 0.5)
                    if len(p) < 4:
                        continue
                    h, s = ground(p[:, 0], p[:, 1], dem), np.linspace(0, 1, len(p))
                    flat = h[0] + (h[-1] - h[0]) * s
                    if (h - flat).max() < 0.8 or (d.height(p[:, 0], p[:, 1]) - flat).min() < 2.2:
                        continue
                    log("dug out below", d.name or d.kind, r["t"]["highway"], np.round([p[0][0] - OE, ON - p[0][1]]), round(float((h - flat).max()), 1), "m")
                    i, j, pts = near(part, 1.8)
                    reach = shapely.distance(part, pts) < 1.8
                    level = h[0] + (h[-1] - h[0]) * shapely.line_locate_point(part, pts, normalized=True)
                    dem[i[reach], j[reach]] = np.minimum(dem[i, j], level)[reach]
    return dem


def clear_below(dem):
    """Below a deck the ground is as surveyed: the streets on top must not pull it up."""
    dem = dem.copy()
    for d in decks:
        i, j, e, n = cells(d.shape.buffer(12).bounds)
        beside = [LineString(r["p"]).buffer(float(np.median(r["w"])) / 2 + 0.7) for r in streets_at(d.shape, 8) if (r["t"]["highway"] in CARS or not d.in_core and r["t"]["highway"] == "track") and LineString(r["p"]).distance(d.shape) < 8 and not (LineString(r["c"]).distance(d.ends) < 3 and above_street(d, r))]
        inside = shapely.contains_xy(unary_union([d.shape.buffer(0.5), unary_union(beside).intersection(d.shape.buffer(10))]), e, n)
        if not d.in_core and not d.ends.is_empty:  # a street along the bank passes the end of the bridge and not below it
            deep = survey.surface(e, n) < d.height(e, n) - 2.5  # but it does where the surface model sees it below the end
            inside &= shapely.contains_xy(d.shape, e, n) | (shapely.distance(d.ends, shapely.points(e, n)) > 5) | deep
        heap = inside & (dem[i, j] > natural[i, j] + 0.3) & (natural[i, j] < d.height(e, n) - 2.5)
        dem[i[heap], j[heap]] = natural[i[heap], j[heap]]
    return dem.astype(np.float32)


def at_houses(dem):
    """Along the walls the ground keeps the level the houses were built on, or doors would be buried and feet hang in the air."""
    i, j = np.nonzero((np.abs(dem - house_dem) > 0.15) & (rasterize([f.buffer(4.5) for f in footprints], out_shape=dem.shape, transform=from_origin(E0, N1, STEP, STEP), all_touched=True) > 0))
    e, n = E0 + (j + 0.5) * STEP, N1 - (i + 0.5) * STEP
    pts, houses = shapely.points(e, n), shapely.STRtree(footprints)

    def far(tree):
        out = np.full(len(pts), np.inf)
        (k, _), gap = tree.query_nearest(pts, return_distance=True, all_matches=False)
        out[k] = gap
        return out

    lines = shapely.STRtree([LineString(r["p"]) for r in streets if r["t"]["highway"] != "steps"])
    ends = shapely.STRtree([d.ends for d in decks] + [d.shape for d in decks])
    w = np.clip((4.2 - far(houses)) / 2.4, 0, 1) * np.clip((far(lines) - 0.8) / 1.6, 0, 1) * np.clip((far(ends) - 1) / 2, 0, 1)
    cars = unary_union([LineString(r["p"]).buffer(float(np.median(r["w"])) / 2 + 0.7) for r in streets if r["t"]["highway"] in CARS])
    # Beside a cutting the old ground was ramped up to a simple bridge: the real one is better there.
    ramp = (far(ends) < 14) & (np.abs(dem[i, j] - natural[i, j]) < 0.3) & (np.abs(house_dem[i, j] - natural[i, j]) > 0.6)
    w[shapely.contains_xy(unary_union([water, cars]), e, n) | ramp] = 0
    out = dem.copy()
    out[i, j] += (house_dem[i, j] - dem[i, j]) * w
    return out


def dug(dem):
    """The ground of the cuttings: straight from the street before to the street behind, as wide as the span between its walls."""
    dem = dem.copy()
    for name, line, above in cuttings:
        near = [r for r in streets_at(line, 25) if r["t"].get("name") == name and r["t"]["highway"] in CARS]
        i, j, e, n = cells(line.buffer(45).bounds)
        dem[i, j] = np.minimum(dem[i, j], tunnels.cutting(line, near, above, lambda x, y: ground(x, y, natural), e, n))
    return dem


# Stairs that the coarse terrain blurs into the wall beside them: OSM way, heights of the ground at its first and last point.
LEVELS = {56994412: (393.4, 399.8), 438057703: (393.4, 393.4)}


def stairs(dem):
    dem = dem.copy()
    for r in streets:
        if (key := ways[r["k"]][2]) in LEVELS:
            line = LineString(r["p"])
            i, j, e, n = cells(line.buffer(3).bounds)
            pts = shapely.points(e, n)
            on = shapely.distance(line, pts) < 1.5
            dem[i[on], j[on]] = np.interp(shapely.line_locate_point(line, pts[on], normalized=True), [0, 1], LEVELS[key])
    return dem


def track_bed(dem):
    """The ground at the level of the tracks; streets and water keep theirs, except at level crossings."""
    lines = [(LineString(p), float(np.median(w)) / 2 + 0.5) for r in streets for _, p, w in on_ground(r) if len(p) > 1]
    # Only what crosses the tracks is lowered to them: a footway on a platform ends beside them.
    rail = shapely.STRtree(list(tracks.line.values()))
    boards = unary_union([line.buffer(half) for line, half in lines if len(rail.query(line, predicate="intersects"))])
    corridors = [line.buffer(half) for line, half in lines] + [passing_by(d) for d in decks if d.kind == "rail"]
    platforms = [q for t, c, _ in ways if t.get("railway") == "platform" or t.get("public_transport") == "platform" for q in [poly(c) if closed(c) else LineString(c).buffer(2)] if q is not None]
    return tracks.bed(dem, E0, N1, STEP, unary_union(corridors + platforms + [water]), unary_union([f.buffer(1.5) for f in footprints]), boards)


def flooded(d):
    """The water below a deck, where the survey only sees the deck: from bank to bank, but not over the paths along it."""
    river = survey.all["water"].intersection(d.shape.buffer(14, join_style="mitre"))
    if river.is_empty or d.shape.distance(river) >= 1:
        return Polygon()
    dry = [LineString(r["p"]).buffer(width(r["t"]) / 2 + 0.5) for r in streets_at(d.shape) if LineString(r["p"]).intersects(d.shape) and not above_street(d, r)]
    wet = river.convex_hull.intersection(d.shape).difference(unary_union(dry))
    parts = list(getattr(wet, "geoms", [wet]))
    return unary_union([g for g in parts if g.area > 0.2 * max(q.area for q in parts)])  # not the strip behind a path


# --- buildings: outlines and what they block; the streets must not be moved into them ---
old_town = Polygon([lv95.transform(x, y) for y, x in
                    [(47.35085, 7.9018), (47.35095, 7.9046), (47.3502, 7.90535), (47.3492, 7.9048), (47.3490, 7.9030), (47.3496, 7.9015)]])

def pieces(tri):
    """Connected parts of a record that spans half the town."""
    if np.ptp(tri[..., :2].reshape(-1, 2), axis=0).max() < 400:
        return [tri]
    _, corner = np.unique(tri.reshape(-1, 3).round(2), axis=0, return_inverse=True)
    corner = corner.reshape(-1, 3)
    part = np.arange(corner.max() + 1)
    while True:
        low = part[corner].min(1)
        was = part.copy()
        np.minimum.at(part, corner.ravel(), np.repeat(low, 3))
        if (part == was).all():
            break
    return [tri[part[corner[:, 0]] == k] for k in np.unique(part[corner[:, 0]])]


bbox = (E0 + 4, N0 + 4, E1 - 4, N1 - 4)
roofs = defaultdict(list)
for attr, tri in read_layer("Roof", bbox):
    if len(tri):
        roofs[attr["GEBAEUDEEINHEIT"] or attr["UUID"]].append(tri)
walls = {}
for attr, tri in read_layer("Wall", bbox):
    if len(tri):
        key = attr["GEBAEUDEEINHEIT"] or attr["UUID"]
        walls.setdefault(key, [attr, []])[1].append(tri)
for key in roofs:
    walls.setdefault(key, [{"OBJEKTART": "Offenes Gebaeude"}, []])
if WHOLE:
    for key in list(walls):
        attr, tris = walls[key]
        parts = pieces(np.concatenate(tris)) if tris else []
        if len(parts) > 1:
            log("building", key, "falls into", len(parts), "parts, the longest", round(max(np.ptp(q[..., :2].reshape(-1, 2), axis=0).max() for q in parts)), "m")
            near = np.concatenate(roofs[key])[..., :2].mean((0, 1)) if key in roofs else 0  # the part below the roof keeps the name
            parts.sort(key=lambda q: np.linalg.norm(q[..., :2].mean((0, 1)) - near))
            walls[key] = [attr, parts[:1]]
            walls.update({f"{key}/{k}": [attr, [q]] for k, q in enumerate(parts[1:], 1)})
    walls = {key: walls[key] for key in [*before["houses"], *(k for k in walls if k not in set(before["houses"]))]}
log("buildings", len(walls))

osm_buildings = [(t, poly(c)) for t, c, _ in ways if "building" in t and closed(c)]
osm_buildings = [(t, p) for t, p in osm_buildings if p is not None and not p.is_empty]
osm_tree = shapely.STRtree([p for _, p in osm_buildings])
shops = [(t, xy) for t, xy in nodes if "shop" in t or t.get("amenity") in
         ("restaurant", "cafe", "bar", "pub", "fast_food", "pharmacy", "bank", "cinema", "theatre", "library", "post_office", "ice_cream")]
shop_tree = shapely.STRtree([Point(xy) for _, xy in shops])

solid = np.zeros((int((N1 - N0) / MASK), int((E1 - E0) / MASK)), np.uint8)
mask_tf = from_origin(E0, N1, MASK, MASK)
prepared, footprints = [], []
OVER_EDGE = "{46EA96C8-926A-4136-99F8-32E522FF3E41}"  # the Friedenskirche stands 9 m over the edge of the core and belongs into it all the same
if not WHOLE and OVER_EDGE in walls:
    walls[OVER_EDGE] = walls.pop(OVER_EDGE)  # last, so that the draws of all other houses stay the same
for key, (attr, tris) in walls.items():
    wall = np.concatenate(tris) if tris else np.zeros((0, 3, 3))
    roof = np.concatenate(roofs[key]) if key in roofs else np.zeros((0, 3, 3))
    both = np.concatenate([wall, roof])
    xy = both[..., :2]
    if key != OVER_EDGE and (xy[..., 0].min() < E0 or xy[..., 0].max() > E1 or xy[..., 1].min() < N0 or xy[..., 1].max() > N1):
        continue
    if WHOLE and not area.contains(Point(xy[:, 0].mean(0))):
        continue
    flat = roof if len(roof) else wall
    d1, d2 = flat[:, 1, :2] - flat[:, 0, :2], flat[:, 2, :2] - flat[:, 0, :2]
    a2 = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
    keep = flat[np.abs(a2) > 0.02][:, [0, 1, 2, 0], :2]
    foot = shapely.union_all(shapely.buffer(shapely.polygons(keep), 0.02)) if len(keep) else Polygon()
    if foot.is_empty:
        continue
    if WHOLE and not core_box.intersects(foot) and any(d.kind == "road" and d.shape.intersection(foot).area > 0.7 * foot.area for d in decks_at(foot)):
        log("a building that is the bridge itself, left out", key, foot.centroid)
        continue
    mid = foot.representative_point()
    hit = [osm_buildings[i][0] for i in osm_tree.query(mid) if osm_buildings[i][1].contains(mid)]
    tag = hit[0] if hit else {}
    height = float(both[..., 2].max() - ground(mid.x, mid.y, house_dem))
    kind, art = tag.get("building", "yes"), attr["OBJEKTART"]
    if alte.buffer(2).contains(mid):
        style = 8  # covered bridge: only its roof is used
    elif art in ("Flugdach", "Offenes Gebaeude") or kind == "roof":
        style = 9
    elif art == "Mauer gross":
        style = 7
    elif art == "Turm":
        style = 6
    elif art.startswith("Sakral"):
        style = 5
    elif old_town.contains(mid):
        style = 1
    elif kind in ("garage", "garages", "shed", "service", "hut") or foot.area < 35:
        style = 7
    elif kind in ("industrial", "warehouse", "commercial", "retail") and height < 14:
        style = 4
    elif art == "Hochhaus" or kind in ("office", "school", "train_station", "hospital", "public") or (foot.area > 900 and height > 9):
        style = 3
    elif WHOLE and len(prepared) >= len(before["houses"]) and (kind in ("farm", "barn", "farm_auxiliary") or height <= 13 and foot.area > 320 and kind in ("house", "detached", "semidetached_house")
                                                              or height <= 16 and foot.area < 170 and kind != "apartments"):
        style = 0  # outside the core: farms, and one-family houses on a slope, whose height counts from the lowest ground: no balconies and never a shop
    elif kind == "apartments" or height > 13 or foot.area > 320:
        style = 2
    else:
        style = 0
    footprints.append(foot)
    prepared.append((key, wall, roof, foot, style, height))

blocking = [f.buffer(-0.15) for f, p in zip(footprints, prepared) if p[4] not in (8, 9)]
solid = rasterize([f for f in blocking if not f.is_empty], out_shape=solid.shape, transform=mask_tf, default_value=1, dtype="uint8")
inside = solid.copy()  # before carving, used to detect party walls
# Height of the roofs above sea, for walls that stand above a lower neighbour or a low wing; the highest roof counts.
_tiles = sorted(((float(t[:, 2].mean()), Polygon(t[:, :2])) for p in prepared if p[4] not in (8, 9) for t in p[2]), key=lambda q: q[0])
roof_top = rasterize([(shape, z) for z, shape in _tiles if shape.area > 0.02], out_shape=solid.shape, transform=mask_tf, fill=0, dtype="float32", all_touched=True)
del _tiles
passages = [LineString(c).buffer(max(1.4, width(t) / 2 - 0.4)) for t, c, _ in ways if t.get("highway") in ROAD_WIDTH
            and (t.get("tunnel") == "building_passage" or t.get("covered") in ("yes", "arcade")) and not closed(c)]
# A mapped street is always rideable, even where a building outline overlaps it.
passages += [LineString(c).buffer(1.0) for t, c, _ in ways if t.get("highway") in ROAD_WIDTH and t["highway"] != "steps" and not under(t)]
# The first platform of the station lies open below its canopy (src/station.ts draws the roof on posts): [x, z] in metres of the game.
OPEN = [(241, -295.6), (236.8, -282.7), (229.2, -252.7), (225.5, -231), (224.7, -224), (217.2, -151), (217.1, -149), (223.9, -149), (228.0, -193.2), (228.5, -193.6),
        (230.4, -213.1), (235.4, -250.6), (243.1, -280.9), (247.9, -295.6)]
passages.append(Polygon([(x + OE, ON - z) for x, z in OPEN]))
# The entrance building of the Kantonsspital runs far out over its forecourt (src/hospital.ts); one rides below it up to the glass.
passages.append(Polygon([(x + OE, ON - z) for x, z in [(-52.5, -704.0), (-45.8, -703.1), (-43.6, -719.0), (-50.1, -720.2)]]))
if passages:
    solid[rasterize(passages, out_shape=solid.shape, transform=mask_tf, default_value=1, dtype="uint8") > 0] = 0
# Cars, concrete blocks, hedges and walls in the grounds of the Kantonsspital, as src/hospital-grounds.ts draws them (written by dev/solids.mjs).
_things = [Polygon([(x + OE, ON - z) for x, z in ring]) for ring in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "hospital_solid.json")))]
_things = [t for t in _things if t.intersects(box(E0, N0, E1, N1))]
if _things:
    solid[rasterize(_things, out_shape=solid.shape, transform=mask_tf, default_value=1, dtype="uint8") > 0] = 1


def low_walls(wall, ground):
    """Where wall triangles stand on the ground: the lines in which they cut the level 1 m above it, n x 2 x 2."""
    z = wall[..., 2] - ground(wall[..., 0], wall[..., 1]) - 1
    out = []
    for q, h in zip(wall[..., :2], z):
        ends = [q[a] + (q[b] - q[a]) * h[a] / (h[a] - h[b]) for a, b in ((0, 1), (1, 2), (2, 0)) if (h[a] > 0) != (h[b] > 0)]
        if ends and np.hypot(*(ends[1] - ends[0])) > 0.02:
            out.append(ends)
    return np.array(out).reshape(-1, 2, 2)


# Arcades of the churches of Olten that one can ride into, then their piers and the steps before the doors (src/church-*.ts; written by hand from the same numbers).
# The same for the houses of src/house-*.ts (junctions_solid.json).
for _name in ("churches_solid.json", "junctions_solid.json"):
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), _name)) as f:
        _parts = json.load(f)
    for _what, _rings in _parts.items():
        solid[rasterize([Polygon([(x + OE, ON - z) for x, z in ring]) for ring in _rings], out_shape=solid.shape, transform=mask_tf, default_value=1, dtype="uint8") > 0] = _what == "shut"


def blocked(e, n, grid):
    i = np.clip(((N1 - np.asarray(n)) / MASK).astype(int), 0, grid.shape[0] - 1)
    j = np.clip(((np.asarray(e) - E0) / MASK).astype(int), 0, grid.shape[1] - 1)
    return grid[i, j] > 0


# --- streets moved into the surveyed shapes ---
fine = from_origin(E0, N1, MASK / FINE, MASK / FINE)
shape2 = (int((N1 - N0) / MASK * FINE), int((E1 - E0) / MASK * FINE))
CODES = {kind: k + 1 for k, kind in enumerate(("house", "green", "yard", "rail", "parking", "pavement", "island", "road"))}
kind_shapes = [(shape, code) for kind, code in CODES.items() for shape in survey.cover[kind]]
if not WHOLE:
    ground_kind = rasterize(kind_shapes, out_shape=shape2, transform=fine, fill=0, dtype="uint8")
kind_tree, kind_blocks, BLOCK = shapely.STRtree([q[0] for q in kind_shapes]), {}, 1024  # the whole area would be 7 GB: only the squares somebody asks for


def kinds(e, n):
    """What the survey calls the ground at a point (CODES, 0 for anything else)."""
    i = ((N1 - np.asarray(n)) / MASK * FINE).astype(int).clip(0, shape2[0] - 1)
    j = ((np.asarray(e) - E0) / MASK * FINE).astype(int).clip(0, shape2[1] - 1)
    if not WHOLE:
        return ground_kind[i, j]
    i, j = np.broadcast_arrays(i, j)
    key, out = (i // BLOCK) * 4096 + j // BLOCK, np.zeros(i.shape, np.uint8)
    for k in np.unique(key):
        if k not in kind_blocks:
            side = BLOCK * MASK / FINE
            x, y = E0 + (k % 4096) * side, N1 - (k // 4096) * side
            here = [kind_shapes[q] for q in np.sort(kind_tree.query(box(x, y - side, x + side, y)))]
            kind_blocks[k] = rasterize(here, out_shape=(BLOCK, BLOCK), transform=from_origin(x, y, MASK / FINE, MASK / FINE), fill=0, dtype="uint8") if here else np.zeros((BLOCK, BLOCK), np.uint8)
        on = key == k
        out[on] = kind_blocks[k][i[on] % BLOCK, j[on] % BLOCK]
    return out if out.ndim else out[()]


def pinned(r):
    """Points on bridges that the survey does not know: those are built from the plain line."""
    hold = np.zeros(len(r["p"]), bool)
    if r["t"].get("bridge") not in (None, "no"):
        hold = ~np.any([shapely.contains_xy(d.full, *r["p"].T) for d in decks], axis=0)
    return hold


def tight(e, n):
    """Too close to a wall for a bike."""
    return np.any([blocked(e + a, n + b, solid) for a, b in ((0, 0), (0.45, 0), (-0.45, 0), (0, 0.45), (0, -0.45))], axis=0)


FOOT = ("footway", "path", "cycleway", "track", "steps")
streets = []  # every street as it is in the game: t tags, c line in OSM, p points, w width at each point, island where one lies in the middle
for k, t, c, _, outer in both_sides():
    if t.get("highway") in ROAD_WIDTH and not under(t) and t.get("area") != "yes" and not (closed(c) and t["highway"] == "pedestrian"):
        for line in clip_lines(c, outer):
            streets.append(dict(k=k, outer=outer, t=t, c=c, p=points(line), raw=points(line), foot=t["highway"] in FOOT, yard=t["highway"] == "service", usual=width(t),
                                oneway=t.get("oneway") == "yes" or t.get("junction") == "roundabout"))
if WHOLE:  # the streets of the core lie where they were, and the others go on from their ends
    held = {}
    for r, old in zip([r for r in streets if not r["outer"]], before["streets"], strict=True):
        assert r["k"] == old["k"] and len(r["p"]) >= len(old["p"])  # shorter where it ends at the bank
        for i in (0, -1):
            if core_box.exterior.distance(Point(r["raw"][i])) < 0.01:
                held[tuple(r["raw"][i].round(1))] = old["p"][i] - r["raw"][i]
        r.update(p=old["p"], w=old["w"], island=old["island"])
    log("lines moved into the survey", centre([r for r in streets if r["outer"]], kinds, CODES, pinned, tight, held))
else:
    log("lines moved into the survey", centre(streets, kinds, CODES, pinned, tight))
ends_at = defaultdict(int)
for r in streets:
    for q in r["p"].round(1).tolist():
        ends_at[tuple(q)] += 1
for r in streets:  # sharp corners of footways right at a wall: nobody walks into the corner
    p = r["p"]
    for k in range(1, len(p) - 1) if r["foot"] and (r["outer"] or not WHOLE) else ():
        a, b = p[k] - p[k - 1], p[k + 1] - p[k]
        if a @ b < 0.5 * np.hypot(*a) * np.hypot(*b) and ends_at[tuple(p[k].round(1).tolist())] == 1:
            if np.any([blocked(p[k][0] + x, p[k][1] + y, solid) for x, y in ((1.1, 0), (-1.1, 0), (0, 1.1), (0, -1.1))]):
                p[k] += 0.25 * ((p[k - 1] + p[k + 1]) / 2 - p[k])


if WHOLE:
    shapely.prepare(communes)
    for r in streets:  # no survey beyond the communes: what it measured there is the gap at its edge
        if r["outer"] and r["t"]["highway"] in CARS:
            r["w"] = np.where(shapely.contains_xy(communes, *r["p"].T), r["w"], np.maximum(r["w"], r["usual"]))
    plans.follow(streets, [d for d in decks if not d.in_core])
    log("points of paths moved away from walls", off_walls([r for r in streets if r["outer"] and r["foot"]], [r for r in streets if not (r["outer"] and r["foot"])], lambda e, n: blocked(e, n, solid)))
quay.ways(streets)
way_tree = shapely.STRtree([LineString(r["p"]) for r in streets])


def streets_at(shape, reach=0):
    """The streets near a shape, in their order."""
    return [streets[i] for i in np.sort(way_tree.query(box(*shape.bounds).buffer(reach + 0.1)))]


def finer(r):
    """A street's line at about 1 m, with the widths there."""
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(r["p"], axis=0).T))]
    at = np.linspace(0, s[-1], max(2, int(np.ceil(s[-1])) + 1))
    return np.column_stack([np.interp(at, s, r["p"][:, k]) for k in (0, 1)]), np.interp(at, s, r["w"])


water = unary_union([survey.all["water"], ponds.difference(survey.all["house"])] + [flooded(d) for d in decks]).intersection(area)
plain = [b for b in old_bridges() if sum(b[1].intersection(d.shape).length for d in decks_at(b[1])) <= 0.25 * b[1].length]  # bridges that the survey does not know
if WHOLE:
    tagged = [dict(line=LineString(c), tagged=t.get("bridge") not in (None, "no")) for t, c, _ in ways if t.get("highway") in ROAD_WIDTH and not under(t)]
    plain = [(k, line if core_box.contains(line) else plans.over_water(line, [q for q in tagged if q["line"].distance(line) < 0.05], water), w, name) for k, line, w, name in plain]
bridged = [line.buffer(w / 2 + 0.5) for _, line, w, _ in plain] + [d.full for d in decks]
water = plans.dry(streets, water, bridged, log, where, outer=False)
water = plans.dry(streets, water, bridged, log, where) if WHOLE else water
if WHOLE:  # a stream crosses the tracks in a pipe, unless there is a bridge
    water = water.difference(survey.all["rail"].difference(unary_union([core_box.buffer(20), *bridged])))


def on_ground(r):
    """A street without the points on a rail deck, in pieces (tags, points, widths): the ground there belongs to the street below."""
    p, w = finer(r)
    over = [d.shape for d in decks_at(LineString(r["p"])) if d.kind == "rail" and LineString(r["p"]).intersects(d.shape) and above_street(d, r)]
    off = ~shapely.contains_xy(unary_union(over), *p.T) if over else np.ones(len(p), bool)
    t = r["t"]
    if r["outer"] and t.get("bridge") not in (None, "no") and (on := [d.full for d in decks_at(LineString(r["p"])) if d.full.intersects(LineString(r["p"]))]):
        # A line tagged as a bridge often begins before the deck.
        off &= ~shapely.contains_xy(unary_union(on), *p.T)
        cuts = np.flatnonzero(np.diff(off)) + 1
        return [({**t, "bridge": "no"}, a, b) for a, b, c in zip(np.split(p, cuts), np.split(w, cuts), np.split(off, cuts)) if c[0]]
    return [(t, p[off], w[off])]


# The station of Trimbach has a builder of its own (tools/trimbach_station.py): nothing below changes the ground or the houses around it.
RESERVED = Point(OE - 26, ON + 1740).buffer(150)


def roomy(r, t, p, w):
    """Outside the core the ground is level a metre further out: a corner of the 2 m mesh just beside the asphalt stood up in it like a saw-tooth."""
    return t, p, w + 2 if r["outer"] and not RESERVED.intersects(LineString(r["p"])) else w


dem = track_bed(stairs(clear_below(at_houses(ramped(settle(level_streets(quay.clean(natural, E0, N1), water, [(*roomy(r, *q), LineString(r["p"]).is_ring) for r in streets for q in on_ground(r)], [(r["t"], r["p"], float(np.median(r["w"]))) for r in streets])))))))
levelled = dem.copy() if not WHOLE else None
dem = with_core(dem, before["dem"], unary_union([d.shape for d in decks if not d.in_core])) if WHOLE else dem
dem = dug(dem)


def ramps_up(dem):
    """Outside the core: where a path or track rolls onto the side or the end of a deck and finds a small step, the ground beside the deck comes up to it."""
    dem, done = dem.copy(), []
    for r in streets if WHOLE else ():
        if not r["outer"] or r["t"]["highway"] in (*CARS, "steps") or r["t"].get("bridge") not in (None, "no"):
            continue
        p, _ = finer(r)
        for d in decks_at(LineString(r["p"])):
            on = shapely.contains_xy(d.full, *p.T)
            for k in np.flatnonzero(on[1:] != on[:-1]):
                a, b = (k + 1, k) if on[k + 1] else (k, k + 1)  # the last point on the deck and the first beside it
                level = float(d.height(*p[a][:, None])[0])
                step = level - float(ground(*p[b][:, None], dem)[0])
                if core_box.contains(Point(p[a])) or not 0.2 < step < 1:
                    continue
                i, j, e, n = cells(Point(p[a]).buffer(6).bounds)
                gap = np.hypot(e - p[a][0], n - p[a][1])
                want = level - 0.04 - 0.14 * np.maximum(gap - 2.5, 0)
                near = (gap < 6) & (dem[i, j] < want) & (dem[i, j] > level - 1.4) & ~shapely.contains_xy(water, e, n)
                want = np.where(shapely.contains_xy(d.shape, e, n), np.minimum(want, d.height(e, n) - 0.06), want)
                dem[i[near], j[near]] = np.maximum(dem[i[near], j[near]], want[near])
                done.append((*map(round, (p[a][0] - OE, ON - p[a][1])), round(step, 2)))
    log("steps at decks evened out", len(done), done[:40])
    return dem


def smoother(dem):
    """Outside the core, where neither street, house nor bridge holds the ground: small pits between a street and a house are filled, and a cliff at the water,
    which the mesh of 2 m would draw as a row of teeth, becomes an even steep bank. Below a deck that lies on a dam the ground stays out of sight."""
    dem = dem.copy()
    ii, jj = np.indices(dem.shape, sparse=True)
    e, n = E0 + (jj + 0.5) * STEP, N1 - (ii + 0.5) * STEP
    free = ((e < CORE[0] - 2) | (e > CORE[2] + 2) | (n < CORE[1] - 2) | (n > CORE[3] + 2)) & (np.hypot(e - OE + 26, n - ON - 1740) > 150)
    tf = from_origin(E0, N1, STEP, STEP)
    fill = lambda shapes, all_=True: rasterize(shapes, out_shape=dem.shape, transform=tf, default_value=1, dtype="uint8", all_touched=all_) > 0
    wet = fill([water], False)
    river = [g for g in getattr(water, "geoms", [water]) if g.area > 20000]  # the Aare
    cars = fill([LineString(r["p"]).buffer(float(np.median(r["w"])) / 2 + 0.7) for r in streets if r["t"]["highway"] in CARS])
    ways_ = fill([LineString(r["p"]).buffer(float(np.median(r["w"])) / 2 + 1.5) for r in streets])
    houses, tracks_ = fill([f.buffer(2) for f in footprints]), fill([survey.all["rail"].buffer(1)])
    under_ = fill([q for d in decks if not (q := d.shape.difference(d.ends.buffer(3.5))).is_empty], False)  # nothing to keep there but the ground of a way below, which is in `beside_`
    beside_ = fill([LineString(r["p"]).buffer(float(np.median(r["w"])) / 2 + 1.5) for r in streets if not any(above_street(d, r) for d in decks_at(LineString(r["p"])) if d.shape.intersects(LineString(r["p"])))])
    held = fill([d.full.buffer(1.5) for d in decks])

    def window(a, k, pick):
        """Largest or smallest value within k cells."""
        for axis in (0, 1):
            wide = np.pad(a, [(k, k) if q == axis else (0, 0) for q in (0, 1)], mode="edge")
            a = pick.reduce([wide[(slice(None),) * axis + (slice(q, q + a.shape[axis]),)] for q in range(2 * k + 1)])
        return a

    near = window(houses, 2, np.maximum) & window(cars, 3, np.maximum)
    closed_ = window(window(dem, 3, np.maximum), 3, np.minimum)
    pit = free & near & ~(wet | cars | held | tracks_) & (closed_ - dem > 0.9) & (closed_ - dem < 2.2)
    dem[pit] = closed_[pit]
    surface = window(np.where(fill(river, False), dem, np.inf).astype(np.float32), 4, np.minimum)
    keep = houses | tracks_ | np.where(under_, beside_, ways_ | held)
    i, j = np.nonzero(free & np.isfinite(surface) & ~(wet | keep))
    level = surface[i, j]
    d = shapely.distance(unary_union(river), shapely.points(E0 + (j + 0.5) * STEP, N1 - (i + 0.5) * STEP))
    most = level + 0.3 + 1.1 * d + 1.5 * np.maximum(d - 5, 0) ** 1.5
    low = (dem[i, j] > most) & (d < 8) & ((dem[i, j] - most < 5) | under_[i, j])  # high rock stays rock
    dem[i[low], j[low]] = most[low]
    sunk = 0
    for q in decks:
        if not q.in_core:
            a, b, x, y = cells(q.full.bounds)
            top = q.height(x, y) - np.where(shapely.contains_xy(q.shape.buffer(-1.5), x, y), 0.3, 0.06)
            on = shapely.contains_xy(q.full, x, y) & free[a, b] & (dem[a, b] > top)
            dem[a[on], b[on]] = top[on]
            sunk += int(on.sum())
    log("cells: pits filled", int(pit.sum()), "cliffs at the water", int(low.sum()), "sunk below decks", sunk)
    return dem


dem = smoother(ramps_up(dem)) if WHOLE else dem
if WHOLE:  # needs the lines of the tracks as the game gets them
    _lines = [dict(p=np.c_[q[:, 0] - OE, tracks.height(k, q), ON - q[:, 1]].ravel().tolist()) for k, t, c, _, outer in both_sides() if t.get("railway") == "rail" and not under(t) for a in clip_lines(c, outer) for q in [densify(a, 6)]]
    dem = trimbach_station.ground(dem, E0 - OE, ON - N1, STEP, _lines)
bank = quay.Bank(dem, natural, E0, N1)
ground = bank.over(ground)  # from here on with an upright wall along the Aare
log("streets levelled")
bridges = []
tagged_lines = [b[1] for b in old_bridges()]
for kind, line, w, name in plain:
    bridges.append(dict(add_bridge(dem, kind, line, w, name), longer=not any(line.equals(old) for old in tagged_lines)))
for b in bridges:
    b["poly"] = b["line"].buffer(b["w"] / 2 + 0.3, cap_style="flat")
log("bridges", len(bridges), [(b["name"], round(b["line"].length), round(float(b["h"][0]), 1), round(float(b["h"][-1]), 1))
                             for b in bridges if b["name"]])


def lift(pts, kind, line=None, tagged=True, over_rail=False):
    """Heights along a line: the bridge deck where the line runs over one, terrain elsewhere."""
    h = ground(pts[:, 0], pts[:, 1])
    for d in decks_at(MultiPoint(pts), 1):
        if ((d.kind == "rail") == (kind == "rail") or over_rail) and (line is None or (line.intersects(d.shape) and d.carries(line, tagged))):
            on = shapely.contains_xy(d.full, pts[:, 0], pts[:, 1])
            h[on] = d.height(pts[on, 0], pts[on, 1])
        elif kind != "rail" and (d.kind != "rail" or over_rail) and line is not None and line.intersection(d.shape).length < 2:  # a street that begins at the end of the deck
            on = shapely.contains_xy(d.full, pts[:, 0], pts[:, 1]) & (shapely.distance(d.ends, shapely.points(pts)) < 2.7)
            h[on] = d.height(pts[on, 0], pts[on, 1])
    for b in bridges:
        if (b["kind"] == "rail") != (kind == "rail") or not tagged and not b["longer"]:
            continue
        inside = shapely.contains_xy(b["poly"], pts[:, 0], pts[:, 1])
        for i in np.flatnonzero(inside):
            s = b["line"].project(Point(pts[i])) / b["line"].length
            h[i] = max(h[i], b["h"][0] + (b["h"][-1] - b["h"][0]) * s)
    return h


def local(pts, h):
    return np.column_stack([pts[:, 0] - OE, h, ON - pts[:, 1]]).round(2)


def until_walls(r):
    """Paths outside the core: a short end that the map draws on beyond a wall (under the foot of stairs, from a bridge down to the lower street) is left out."""
    p, _ = finer(r)
    s, over = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))], [d for d in decks_at(LineString(r["p"]))]
    levels = np.column_stack([ground(*p.T)] + [np.where(shapely.contains_xy(d.full, *p.T), d.height(*p.T), np.nan) for d in over])
    for turn in (1, -1):
        q, at = levels[::turn], s if turn > 0 else s[-1] - s[::-1]
        here = np.nanmin(q[0])
        for k in range(1, len(q)):
            low = q[k][q[k] < here + 0.55]
            top = low.max() if len(low) else here
            edge = ((q[k][1:] > here + 0.55) & (q[k][1:] < here + 1.9)).any()  # a deck too low to pass under
            fall = top < here - 0.9 and np.isfinite(q[k - 1][1:]).any()  # off the side of a deck
            if (edge or fall) and at[-1] - at[k] < 5 and at[k] > 2:
                old = np.r_[0, np.cumsum(np.hypot(*np.diff(r["p"], axis=0).T))]
                keep = old < at[k] - 1 if turn > 0 else old > old[-1] - at[k] + 1
                if keep.sum() < 2:
                    return False
                log("path ends before a wall", r["t"]["highway"], (p[::turn][k] - (OE, ON)).round() * (1, -1), "below a deck" if edge else "off a deck")
                for key in ("p", "w", "island", "raw"):
                    r[key] = np.asarray(r[key])[keep]
                return True
            here = top
    return False


roads, rails = [], []
for r in streets:
    if WHOLE and r["outer"] and r["foot"] and r["t"]["highway"] != "steps" and r["t"].get("bridge") in (None, "no") and len(decks_at(LineString(r["p"]))):
        until_walls(r)
    t, on_bridge = r["t"], r["t"].get("bridge") not in (None, "no")
    h = lift(r["p"], "road", LineString(r["c"]), on_bridge, t["highway"] in CARS or r["outer"] and on_bridge)
    gaps = [[int(a), int(b)] for a, b in np.flatnonzero(np.diff(np.r_[0, r["island"], 0])).reshape(-1, 2)]
    roads.append(dict(k=t["highway"], n=t.get("name", ""), w=round(float(np.percentile(r["w"], 35)), 1), o=int(r["oneway"]),
                      b=int(on_bridge), l=int(t["lanes"]) if t.get("lanes", "").isdigit() else 0,
                      c=int("lane" in (t.get("cycleway"), t.get("cycleway:both"), t.get("cycleway:right"))),
                      p=local(r["p"], h).ravel().tolist(), wide=[round(float(w), 1) for w in r["w"]], **(dict(gaps=gaps) if gaps else {})))
for k, t, c, _, outer in both_sides():
    if t.get("railway") == "rail" and not under(t):
        for line in clip_lines(c, outer):
            pts = densify(line, 6)
            rails.append(dict(m=int(t.get("service") is None), p=local(pts, tracks.height(k, pts)).ravel().tolist()))
if WHOLE:
    trimbach_station.lift(roads, rails)
log("roads", len(roads), "rails", len(rails))


# --- posts of open roofs ---


def posts(roof, foot, house=None):
    """Outside the core: the posts below a roof that has no walls at all, or below its part `foot` that stands out from the `house`, as wall triangles, about every
    6 m along its edge and clear of every street."""
    line = max(getattr(foot, "geoms", [foot]), key=lambda g: g.area).simplify(0.6)
    line = line.buffer(-0.5)
    if line.is_empty or line.geom_type != "Polygon":
        return []
    c = np.array(line.simplify(0.5).exterior.coords)
    spots = np.concatenate([np.linspace(a, b, max(1, int(np.hypot(*(b - a)) / 6.5)), endpoint=False) for a, b in zip(c[:-1], c[1:]) if np.hypot(*(b - a)) > 0.6] or [np.zeros((0, 2))])
    out, taken_ = [], []
    lanes_ = unary_union([LineString(r["p"]).buffer(float(np.median(r["w"])) / 2 + 0.6) for r in streets_at(foot, 6)])
    for x, y in spots:
        if house is not None and house.distance(Point(x, y)) < 2:
            continue
        if any(math.hypot(x - a, y - b) < 2.5 for a, b in taken_) or lanes_.distance(Point(x, y)) < 0.2 or water.distance(Point(x, y)) < 0.3:
            continue
        a, b, c_ = roof[:, 0], roof[:, 1], roof[:, 2]
        det = (b[:, 1] - c_[:, 1]) * (a[:, 0] - c_[:, 0]) + (c_[:, 0] - b[:, 0]) * (a[:, 1] - c_[:, 1])
        with np.errstate(divide="ignore", invalid="ignore"):
            u = ((b[:, 1] - c_[:, 1]) * (x - c_[:, 0]) + (c_[:, 0] - b[:, 0]) * (y - c_[:, 1])) / det
            v = ((c_[:, 1] - a[:, 1]) * (x - c_[:, 0]) + (a[:, 0] - c_[:, 0]) * (y - c_[:, 1])) / det
        hit = (np.abs(det) > 0.02) & (u >= -0.01) & (v >= -0.01) & (u + v <= 1.01)
        if not hit.any():
            continue
        top = float((u * a[:, 2] + v * b[:, 2] + (1 - u - v) * c_[:, 2])[hit].min())
        low = float(ground(np.array([x]), np.array([y]))[0])
        if not 1.8 < top - low < 14:
            continue
        taken_.append((x, y))
        h = 0.11 if top - low < 6 else 0.16
        ring = [(x - h, y - h), (x + h, y - h), (x + h, y + h), (x - h, y + h)]  # counterclockwise from above: the fronts look outwards
        for (px, py), (qx, qy) in zip(ring, ring[1:] + ring[:1]):
            A, B, C, D = (px, py, low - 0.3), (qx, qy, low - 0.3), (qx, qy, top), (px, py, top)
            out += [(A, B, C), (A, C, D)]
    return out


if WHOLE:
    stood = 0
    for k, (key, wall, roof, foot, style, height) in enumerate(prepared):
        if k >= len(before["houses"]) and style == 9 and not len(wall) and len(roof) and not RESERVED.intersects(foot) and (made := posts(roof, foot)):
            prepared[k], stood = (key, np.array(made, dtype=roof.dtype), roof, foot, style, height), stood + len(made) // 8
    log("posts below open roofs", stood)


def overhang(wall, roof, foot):
    """The parts of a roof that run far out beyond the walls and low enough to be a canopy; walls that nearly close count as closed."""
    low = roof[..., 2].min()
    if roof[..., 2].max() - low < 2 and np.ptp(wall[..., 2]) < 8:
        return []
    sides = wall[:, [0, 1, 2, 0], :2]
    rooms = shapely.get_parts(shapely.polygonize([shapely.node(shapely.union_all(shapely.linestrings(sides)))]))
    within = shapely.union_all(rooms).buffer(0.05)
    if within.area < 0.4 * foot.area:
        return []
    out = []
    for g in shapely.get_parts(foot.difference(within).buffer(-1.6).buffer(1.6, join_style="mitre")):
        if g.area < 25:
            continue
        flat = [t for t in roof if Polygon(t[:, :2]).intersection(g).area > 0.5]
        at = g.representative_point()
        clear = np.min([t[:, 2].min() for t in flat]) - float(ground(at.x, at.y)) if flat else 0
        free = g.boundary.intersection(foot.boundary.buffer(0.1)).length / g.length
        if 2.4 < clear < 9 and free > 0.4 and roof[..., 2].max() - max(t[:, 2].max() for t in flat) > 2 and shapely.distance(g, neighbours(foot)) > 0.3:
            out.append(g)
    return out


def neighbours(foot):
    """All other houses that touch this one."""
    return unary_union([footprints[i] for i in foot_tree.query(foot.buffer(1)) if footprints[i] is not foot])


if WHOLE:
    foot_tree, canopies = shapely.STRtree(footprints), []
    for k, (key, wall, roof, foot, style, height) in enumerate(prepared):
        if k < len(before["houses"]) or style in (7, 8, 9) or not len(wall) or not len(roof) or foot.area < 80 or RESERVED.intersects(foot):
            continue
        for g in overhang(wall, roof, foot):
            made = posts(roof, g, foot.difference(g.buffer(0.1)))
            if made:
                prepared[k] = (key, np.concatenate([prepared[k][1], np.array(made, dtype=wall.dtype)]), roof, foot, style, height)
                canopies.append((round(g.centroid.x - OE), round(ON - g.centroid.y), round(g.area), len(made) // 8))
                solid[(rasterize([g.buffer(-0.3)], out_shape=solid.shape, transform=mask_tf, default_value=1, dtype="uint8") > 0)] = 0
                for q in range(0, len(made), 8):  # one cell each
                    x, y = np.mean([p[:2] for t in made[q:q + 8] for p in t], axis=0)
                    solid[int((N1 - y) / MASK), int((x - E0) / MASK)] = 1
    log("canopies of houses that got posts (x, z, m2, posts)", len(canopies), canopies)

# --- walls of open buildings ---
# A roof on posts stays open. But where walls of such a building, or a wall on its own, stand on the ground, nobody rides through them;
# what they enclose is solid too. After the streets, which stay where they are, and with a way through for every street.
shut = []
for key, wall, _, foot, style, _ in prepared:
    free_wall = walls[key][0]["OBJEKTART"] == "Mauer gross"
    if (style == 9 or free_wall) and len(cut := low_walls(wall, lambda e, n: ground(e, n, house_dem))):
        strip = shapely.union_all(shapely.linestrings(cut)).buffer(0.36)
        shut.append(strip if free_wall else unary_union([Polygon(g.exterior) for g in getattr(strip, "geoms", [strip])]))
if shut:
    log("walls of open buildings", len(shut))
    way_through = [LineString(q).buffer(1.0) for r in streets for q in (r["c"], r["p"])]
    solid[(rasterize(shut, out_shape=solid.shape, transform=mask_tf, default_value=1, dtype="uint8") > 0)
          & (rasterize(passages + way_through, out_shape=solid.shape, transform=mask_tf, default_value=1, dtype="uint8") == 0)] = 1


# --- ground masks ----------------------------------------------------------------


def cover(geoms):
    """Antialiased coverage of the shapes, 0..255 per mask pixel."""
    geoms = [g for g in geoms if g is not None and not g.is_empty]
    if not geoms:
        return np.zeros((shape2[0] // FINE, shape2[1] // FINE), np.uint8)
    if WHOLE:
        return cover_blocks([q for g in geoms for q in getattr(g, "geoms", [g])])
    a = rasterize(geoms, out_shape=shape2, transform=fine, fill=0, default_value=1, dtype="uint8")
    return (a.reshape(shape2[0] // FINE, FINE, shape2[1] // FINE, FINE).sum((1, 3), dtype=np.uint16) * (255 / FINE ** 2)).astype(np.uint8)


def cover_blocks(parts):
    """The same in squares of 256 m, each with the parts it needs: in one piece the area would have 7 billion pixels."""
    global cover_block  # for the processes below
    tree, size = shapely.STRtree(parts), 512
    out = np.zeros((shape2[0] // FINE, shape2[1] // FINE), np.uint8)

    def cover_block(at):
        r, c = at
        x, y, h, w = E0 + c * MASK, N1 - r * MASK, min(size, out.shape[0] - r), min(size, out.shape[1] - c)
        near = [parts[i] for i in np.sort(tree.query(box(x, y - h * MASK, x + w * MASK, y)))]
        # Large shapes are cut first, a little outside, or every square would go through all their corners.
        near = [shapely.clip_by_rect(g, x - 1, y - h * MASK - 1, x + w * MASK + 1, y + 1) if shapely.get_num_coordinates(g) > 2000 else g for g in near]
        near = [g for g in near if not g.is_empty]
        if not near:
            return None
        a = rasterize(near, out_shape=(h * FINE, w * FINE), transform=from_origin(x, y, MASK / FINE, MASK / FINE), fill=0, default_value=1, dtype="uint8")
        return (a.reshape(h, FINE, w, FINE).sum((1, 3), dtype=np.uint16) * (255 / FINE ** 2)).astype(np.uint8)

    todo = [(r, c) for r in range(0, out.shape[0], size) for c in range(0, out.shape[1], size)]
    with multiprocessing.get_context("fork").Pool(4) as pool:
        for (r, c), part in zip(todo, pool.imap(run_cover, todo, chunksize=8)):
            if part is not None:
                out[r:r + part.shape[0], c:c + part.shape[1]] = part
    return out


def run_cover(at):
    return cover_block(at)


all_ways = shapely.STRtree([LineString(c) for _, c, _ in ways])


def below(d):
    """What lies under a deck, where the survey only sees the deck: the water between the banks, and streets."""
    wet, road, path = flooded(d), [], []
    for t, c, _ in (ways[i] for i in np.sort(all_ways.query(d.shape))):
        line = LineString(c)
        if t.get("highway") in ROAD_WIDTH and not under(t) and line.intersects(d.shape) and not d.carries(line, t.get("bridge") not in (None, "no")):
            (road if t["highway"] in CARS + ("service",) else path).append(line.buffer(width(t) / 2).intersection(d.shape))
    return wet, unary_union(road), d.shape.difference(wet) if road else unary_union(path)


hard = unary_union([survey.all[k] for k in ("road", "parking", "pavement", "island", "yard", "rail")])
paths, bare, sett, green, forest, courts = [], [], [], [], [], []
boards = unary_union(survey.objects["Bahnsteig"]).difference(unary_union([LineString(np.reshape(r["p"], (-1, 3))[:, [0, 2]] * [1, -1] + [OE, ON]).buffer(1.75) for r in rails]))  # platforms between the tracks
moved = defaultdict(list)  # by way: its moved lines, which are what people walk along
for r in streets:
    moved[id(r["c"])].append(LineString(r["p"]))
bridge_union = unary_union([b["poly"] for b in bridges if b["line"].length > 12] + [d.full for d in decks])
for number, (t, c, _) in enumerate(ways):
    kind = t.get("highway")
    ring = closed(c)
    if kind in ROAD_WIDTH and not under(t):
        shape = poly(c) if ring and (t.get("area") == "yes" or kind == "pedestrian") else MultiLineString(moved[id(c)] or [c]).buffer(width(t) / 2)
        if t.get("surface") == "sett" or (kind == "pedestrian" and t.get("surface") != "asphalt"):
            sett.append(shape)
        elif kind in ("path", "track") or t.get("surface") in ("gravel", "fine_gravel", "compacted", "ground", "dirt", "unpaved", "pebblestone"):
            bare.append(shape)
        elif kind in ("footway", "steps", "cycleway", "service"):
            paths.append(shape)
    elif kind == "platform" or t.get("railway") == "platform" or t.get("place") == "square":
        paths.append(new_only(poly(c) if ring else LineString(c).buffer(2), number))
    elif ring and (t.get("landuse") == "forest" or t.get("natural") == "wood"):
        forest.append(new_only(poly(c), number))
        green.append(forest[-1])
    elif ring and t.get("leisure") in ("pitch", "playground") and t.get("surface") in ("sand", "tartan", "rubber", "asphalt", "concrete", "clay", "woodchips", "gravel", "fine_gravel"):
        courts.append(new_only(poly(c), number))
    elif ring and (t.get("landuse") in ("grass", "meadow", "village_green", "allotments", "flowerbed", "farmland", "cemetery")
                   or t.get("leisure") in ("park", "garden", "pitch", "playground") or t.get("natural") in ("scrub", "grassland")):
        green.append(new_only(poly(c), number))
forest = unary_union([f for f in forest if f is not None]) if forest else Polygon()
# The old town lanes are cobbled from wall to wall; elsewhere the cobbles end where the survey ends the street.
# Sideways only: past the end of a lane the asphalt of the next street begins.
lanes = [line.buffer(width(r["t"]) / 2 + 5, cap_style="flat") for r in streets for line in moved[id(r["c"])]
         if r["t"].get("surface") == "sett" or (r["t"]["highway"] == "pedestrian" and r["t"].get("surface") != "asphalt")]
cobbles = unary_union([f for f in sett if f is not None] + lanes).intersection(old_town)
asphalt = unary_union([line.buffer(max(r["usual"], float(np.median(r["w"]))) / 2 + 1, cap_style="flat") for r in streets if r["t"]["highway"] in CARS and r["t"].get("surface") != "sett" for line in moved[id(r["c"])]])
# A square of the old town that is mostly cobbled is so to its edges.
_squares = [g for k in ("road", "pavement") for g in survey.cover[k] if old_town.contains(g.representative_point()) and g.intersection(cobbles).area > 0.6 * g.area]
cobbles = unary_union([cobbles, *_squares]).intersection(old_town)
sett = unary_union([cobbles, unary_union([f for f in sett if f is not None]).buffer(2).difference(asphalt).intersection(survey.all["road"])])

# Everything that looks green from the air is green, unless the survey knows that it is paved.
r, g, b = air
lush = np.clip((2 * g - r - b) / 24 + 0.15, 0, 1) * 255
k = int(STEP / MASK)
lush = np.repeat(np.repeat(lush, k, 0), k, 1).astype(np.uint8)


def fallow(lush, tint, barren):
    """Fallow land outside the core (gravel, dry grass, young shrubs) is green only where the plants close: a weak tint of green is still
    bare ground there. Fades in from 8 to 88 m beyond the core: no edge shows, and the core with the margin of its tiles stays as it is."""
    e, n = E0 + (np.arange(tint.shape[1]) + 0.5) * STEP, N1 - (np.arange(tint.shape[0]) + 0.5) * STEP
    beyond = np.hypot(np.maximum(np.maximum(CORE[0] - e, e - CORE[2]), 0)[None], np.maximum(np.maximum(CORE[1] - n, n - CORE[3]), 0)[:, None])
    beyond = np.clip((beyond - 8) / 80, 0, 1).astype(np.float32)
    thin = ((np.clip(tint / 24 + 0.15, 0, 1) * (1 - beyond) + np.clip(tint / 56, 0, 1) * beyond) * 255).astype(np.uint8)
    wide = lambda a: np.repeat(np.repeat(a, k, 0), k, 1)
    return np.where(wide(beyond > 0) & (barren > 127), wide(thin), lush)


sparse = fallow(lush, 2 * g - r - b, cover([survey.all["bare"]])) if WHOLE else lush
islands = []
for shape in survey.cover["island"]:
    x0, y0, x1, y1 = shape.bounds
    seen = lush[int((N1 - y1) / MASK):int((N1 - y0) / MASK) + 1, int((x0 - E0) / MASK):int((x1 - E0) / MASK) + 1]
    islands.append((shape, shape.area > 40 and seen.size > 0 and seen.mean() > 110))
deck_union = unary_union([d.shape for d in decks])
lower = [below(d) for d in decks]
grass_island = unary_union([s for s, grass in islands if grass])
# Where a street for cars leaves the surveyed ones (through a house, over a yard), it still needs asphalt.
gap_fill = []
for st in streets:
    if st["t"]["highway"] in CARS and st["t"].get("surface") in (None, "asphalt", "paved"):
        p, w = finer(st)
        off = np.isin(kinds(*p.T), [0, CODES["house"], CODES["green"], CODES["yard"]])
        gap_fill += [LineString(p[k:k + 2]).buffer(st["usual"] / 2) for k in np.flatnonzero(off[:-1] & off[1:])]
        # Between banks or pavements the yard is nothing but the street: asphalt from side to side.
        n, sides = normals(p), {}
        for k in np.flatnonzero(kinds(*p.T) == CODES["yard"]):
            if q := nearest(spans(section(kinds, p[k:k + 1], n[k:k + 1])[0] == CODES["yard"]), 0.5, 2.2 * st["usual"]):
                if np.isin(kinds(*(p[k] + np.outer([q[0] - 0.4, q[1] + 0.4], n[k])).T), [CODES["green"], CODES["pavement"]]).all():
                    sides[k] = [p[k] + n[k] * q[0], p[k] + n[k] * q[1]]
        gap_fill += [MultiPoint(sides[k] + sides[k + 1]).convex_hull for k in sides if k + 1 in sides]
road = unary_union([survey.all["road"], survey.all["parking"], unary_union(gap_fill).difference(unary_union([survey.all["pavement"], cobbles]))]).difference(deck_union)
paved = unary_union([survey.all["pavement"]] + [s for s, grass in islands if not grass] + [p for p in paths if p is not None] + [boards]).difference(unary_union([deck_union, road, water]))


def greyish(shape):
    """Yards of asphalt, concrete or slabs look grey from the air, gravel is yellowish, courts for sports are red. The darker part lies in the shade and does not count."""
    x0, y0, x1, y1 = shape.buffer(-0.7).bounds if not shape.buffer(-0.7).is_empty else shape.bounds
    i, j = np.arange(max(0, int((N1 - y1) / STEP)), min(rows, int((N1 - y0) / STEP) + 1)), np.arange(max(0, int((x0 - E0) / STEP)), min(cols, int((x1 - E0) / STEP) + 1))
    e, n = np.meshgrid(E0 + (j + 0.5) * STEP, N1 - (i + 0.5) * STEP)
    on = shapely.contains_xy(shape, e, n)
    if on.sum() < 3:
        return True
    p = air[:, i[0]:i[-1] + 1, j[0]:j[-1] + 1][:, on]
    r_, g_, b_ = np.median(p[:, p.mean(0) >= np.percentile(p.mean(0), 40)], axis=1)
    return not (r_ >= g_ and (r_ - b_) * 3 > 0.13 * (r_ + g_ + b_))


grey = [greyish(s) for s in survey.cover["yard"]]
log("yards drawn as asphalt", sum(grey), "of", len(grey))
grey_yard = unary_union([s for s, q in zip(survey.cover["yard"], grey) if q]).difference(unary_union([deck_union, road, water, *[c.buffer(0) for c in courts if c is not None], *bare]))
yard = unary_union([survey.all["yard"], survey.all["house"].buffer(0.3), *bare]).difference(deck_union)
rail = survey.all["rail"].difference(unary_union([deck_union, boards] + [p for p in paths if p is not None]))
if WHOLE:
    road, rail = trimbach_station.paving(road, rail, OE, ON)
    # The forecourt of St. Mauritius in Trimbach is laid with slabs (photo); the survey only calls it a yard.
    _slabs = survey.all["yard"].intersection(box(OE - 712, ON + 1404, OE - 661, ON + 1457)).difference(unary_union([road, survey.all["parking"], survey.all["house"]]))
    paved = paved.union(_slabs)
m_road, m_paved = cover([road] + [x[1] for x in lower]), cover([paved, grey_yard] + [x[2].difference(x[1]) for x in lower])
m_ballast, m_sett, m_water = cover([rail]), cover([sett.difference(deck_union)]), cover([water])
m_hard = np.maximum.reduce([cover([yard]), m_road, m_paved, m_ballast, m_sett, cover([x[0] for x in lower])])
m_green = np.minimum(np.maximum(cover(green + [survey.all["green"], survey.all["forest"], grass_island]), np.where(cover([hard]) > 0, 0, sparse)), 255 - m_hard)
m_green = np.minimum(m_green, 255 - cover([c for c in courts if c is not None]))  # sand and synthetic floors show the colour of the aerial image
log("masks", m_road.shape)
# The forecourt of the Kantonsspital is asphalt, not paving; its light island is drawn by src/hospital-grounds.ts.
_court = cover([Polygon([(x + OE, ON - z) for x, z in [(-105.5, -692.5), (-49, -685), (-46, -703), (-44, -703.2), (-42.5, -715), (-50, -720.5), (-50, -728), (-60, -737), (-84, -737), (-99, -739), (-106, -712)]])])
m_road, m_paved, m_green = np.maximum(m_road, _court).astype(m_road.dtype), np.minimum(m_paved, 255 - _court).astype(m_paved.dtype), np.minimum(m_green, 255 - _court).astype(m_green.dtype)

# --- fronts ----------------------------------------------------------------------
REACH = np.array([0.9, 1.7, 2.6])
FREE = 5.5  # metres of a wall above the neighbour's roof, about two storeys, from which on it has windows


def roof_height(e, n):
    """Height above sea of the roofs at these points, 0 where there is none."""
    i, j = ((N1 - n) / MASK).astype(int), ((e - E0) / MASK).astype(int)
    ok = (i >= 0) & (j >= 0) & (i < roof_top.shape[0]) & (j < roof_top.shape[1])
    return np.where(ok, roof_top[i.clip(0, roof_top.shape[0] - 1), j.clip(0, roof_top.shape[1] - 1)], 0)



def skyline(u, z, at):
    """Top edge of a triangulated wall at one position along it."""
    best = -np.inf
    for i, j in ((0, 1), (1, 2), (2, 0)):
        a, b = u[:, i], u[:, j]
        hit = (np.minimum(a, b) <= at) & (np.maximum(a, b) >= at) & (a != b)
        if hit.any():
            best = max(best, (z[hit, i] + (at - a[hit]) / (b[hit] - a[hit]) * (z[hit, j] - z[hit, i])).max())
    return best if np.isfinite(best) else float(z.max())


def names(which, width, eaves):
    """Whether a key of "fronts" in facades.json means a wall: its width, or "width@height of the eaves above sea" where two walls of a house are equally wide."""
    w, _, top = which.partition("@")
    return (np.abs(width - float(w)) < 0.15) & (not top or np.abs(eaves - float(top or 0)) < 0.6)


def facades(job):
    """Group wall triangles into planar faces; returns per-vertex (u, width, foot, eaves, party) and a list of the faces."""
    key, bid, wall = job
    faces_out = []
    n = np.cross(wall[:, 1] - wall[:, 0], wall[:, 2] - wall[:, 0])
    length = np.linalg.norm(n, axis=1)
    n = n / np.maximum(length, 1e-9)[:, None]
    # Grow each face from its largest triangle; winding may differ, so compare planes, not directions.
    center, faces = wall.mean(1), []
    open_ = (length > 1e-6) & (np.hypot(n[:, 0], n[:, 1]) > 0.5)
    while open_.any():
        seed = int(np.argmax(np.where(open_, length, 0)))
        cos = n @ n[seed]
        same = open_ & (np.abs(cos) > 0.99) & (np.abs((center - center[seed]) @ n[seed]) < 0.4)
        same[seed] = True
        n[same & (cos < 0)] *= -1
        faces.append(np.flatnonzero(same))
        open_ &= ~same
    info = np.zeros((len(wall), 3, 5), np.float32)
    for idx in faces:
        nx, ny = n[idx, 0].mean(), n[idx, 1].mean()
        norm = math.hypot(nx, ny)
        if norm < 0.5:
            continue
        nx, ny = nx / norm, ny / norm
        p = wall[idx].reshape(-1, 3)
        u = -p[:, 0] * ny + p[:, 1] * nx
        lo, hi = u.min(), u.max()
        w = hi - lo
        # Height of the wall along its width. Eaves: the level most of it shares, else (gables) the lower end.
        tops = np.array([skyline(u.reshape(-1, 3), p[:, 2].reshape(-1, 3), lo + s * w) for s in (0.06, 0.2, 0.35, 0.5, 0.65, 0.8, 0.94)])
        cx, cy = p[:, 0].min() / 2 + p[:, 0].max() / 2, p[:, 1].min() / 2 + p[:, 1].max() / 2
        along = np.array([-0.3, 0, 0.3]) * w
        # The winding in the source data is not reliable, so look at both sides of the wall.
        # Footprints come from the roofs, so look past the eaves (up to 2.6 m) for open air.
        side = np.array([1, -1])[:, None, None] * REACH[:, None]
        shut = blocked(cx + side * nx - ny * along, cy + side * ny + nx * along, inside).sum(2)
        out = 1 if shut[0].sum() <= shut[1].sum() else -1
        foot = float(ground(cx + out * nx, cy + out * ny, house_dem))
        # Strips that end near the ground (steps, cellar walls) say nothing about the eaves.
        high = tops[tops > foot + 2.2] if (tops > foot + 2.2).any() else tops
        shared = max(high, key=lambda t: (np.sum(np.abs(high - t) < 0.4), t))
        level = high[np.abs(high - shared) < 0.4]
        # A level shared by half the wall counts too if it is the upper one: the rest is then a lower wing, not a gable.
        enough = 0.5 if shared >= high.max() - 0.4 else 0.7
        eaves = float(np.median(level) if len(level) >= enough * len(high) else min(high[0], high[-1]))
        if os.environ.get("SHOW") and key[1:9] in os.environ["SHOW"].split(","):
            print("SHOW", key[1:9], round(float(w), 2), np.round(tops - foot, 1), "eaves", round(eaves - foot, 1), flush=True)
        party = float((shut[0 if out > 0 else 1] >= 2).all())
        if party and key not in kept_shut:
            # Only what a neighbour really covers has no windows: the lowest roof past the wall, since the own eaves reach out as well.
            # Built up on both sides, the outside is where the roof is lower.
            beside = roof_height(cx + side * nx - ny * along, cy + side * ny + nx * along).min(1).max(1)
            way = out if shut[0].sum() != shut[1].sum() else 1 if beside[0] <= beside[1] else -1
            base = float(ground(cx + way * nx, cy + way * ny, house_dem))
            if eaves - max(base, beside[0 if way > 0 else 1]) > max(FREE, 0.4 * (eaves - base)):
                party, out, foot = 0.0, way, base
        opened = [front["open"] for which, front in observed.get(key, {}).get("fronts", {}).items() if front.get("open") and names(which, w, eaves)]
        if opened:
            party = 0.0  # a low annex or a neighbour close by hides that this wall has windows
            if "low" in opened:  # a storey set back above a lower part of the same house: the outside is where the roof is lower
                beside = roof_height(cx + side * nx - ny * along, cy + side * ny + nx * along).min(1).max(1)
                out = 1 if beside[0] <= beside[1] else -1
                foot = float(ground(cx + out * nx, cy + out * ny, house_dem))
        info[idx, :, 0] = (u - lo).reshape(-1, 3)
        info[idx, :, 1] = w
        info[idx, :, 2] = foot
        info[idx, :, 3] = eaves
        info[idx, :, 4] = party
        if w > 2 and p[:, 2].max() - foot > 3:
            q0, q1 = p[u.argmin(), :2], p[u.argmax(), :2]
            faces_out.append(dict(key=key, bid=bid, tri=len(idx), p0=[round(float(v), 2) for v in q0], p1=[round(float(v), 2) for v in q1],
                                  out=[round(float(out * nx), 4), round(float(out * ny), 4)], foot=round(foot, 2),
                                  eaves=round(eaves, 2), top=round(float(p[:, 2].max()), 2),
                                  low=round(float(p[:, 2].min()), 2), party=int(party), flip=int(out < 0)))
    return info, faces_out


PLASTER = [0xEFE6D3, 0xE9DCC0, 0xF2EEE4, 0xE4D3B0, 0xDDD8CC, 0xEAD9C6, 0xD9CDB8, 0xF0E3B8, 0xD8DAD3, 0xE8E4DC]
OLD = [0xE8CF9A, 0xE9DDC2, 0xD9A98A, 0xC9CDB4, 0xEFE4CC, 0xD8B779, 0xC8D0D2, 0xE6C3A6, 0xF1ECDD, 0xCBB391]
# Outside the core: cream 9, white 8, yellow 1, grey 1, pink or blue 1 of 20 houses; blocks: white 9, cream 5, salmon 3, grey 2, yellow 1.
SUBURB = [0xEFE6D3, 0xE9DCC0, 0xEAE0CB, 0xE4D9C2, 0xEDE3CE, 0xE6D8BC, 0xEAD9C6, 0xDDD2BC, 0xF0E8D6, 0xF2EEE4, 0xEFEDE6, 0xE8E6DF, 0xF1F0EB, 0xECE8DD, 0xE6E4DE, 0xEEEBE1, 0xF0ECE2, 0xEBD9A0, 0xCFCFC9, 0xDDB9A6]
BLOCKS = [0xEFEDE6, 0xE8E6DF, 0xF1F0EB, 0xECE8DD, 0xE6E4DE, 0xEEEBE1, 0xF0ECE2, 0xE3E1DA, 0xEAE8E2, 0xE9DCC0, 0xE4D9C2, 0xEFE6D3, 0xDDD2BC, 0xE6D8BC, 0xD9AE98, 0xD2A08A, 0xDDB9A6, 0xC9C9C4, 0xB9BBB8, 0xE6D09A]
MODERN = [0xD5D2CA, 0xC4C2BC, 0xE6E3DB, 0xB9B4AA, 0xCFC4B2, 0xA9ABAA]
# Real fronts, read by eye from street photos: colours, storeys, metres per window axis, window width, ground floor.
GROUND = ["windows", "shop", "arches", "bands", "bands-glazed", "calm", "calm-glazed", "single"]  # from "bands" on: whole fronts of Olten SuedWest, `banded` in src/buildings.ts
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "facades.json")) as f:
    observed = json.load(f)
# Colours measured in aerial photos (dev/photo/colours.py): key -> [wall, roof], the real colours, null = not known. The roof also counts for houses described above without a "roof".
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "colours.json")) as f:
    measured = json.load(f)


def hexa(c):
    return int(c[1:], 16) if c else -1


def aerial(c):
    """The roof colour that src/buildings.ts turns into the real colour c: it raises the saturation by 1.35 and darkens by 0.85 (HSL, lightness kept in 0.2-0.62)."""
    h, l, s = colorsys.rgb_to_hls(*(int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)))
    r, g, b = (round(255 * v) for v in colorsys.hls_to_rgb(h, min(1, l / 0.85), s / 1.35))
    return r << 16 | g << 8 | b


def look(real):
    return [real["storeys"], real["bay"], real["window"], GROUND.index(real["ground"]),
            hexa(real.get("shutter")), hexa(real["frame"]), hexa(real.get("base"))]


def solid_front(real):
    """What src/facade.ts needs to build a front as real geometry; only for entries with "detail": true."""
    out = {name: hexa(real[name]) for name in ("joinery", "door", "soffit") if name in real}
    out |= {name: real[name] for name in ("height", "plan", "rail", "windows", "balconies", "posts", "rubble") if name in real}
    if "parts" in real:
        # Several houses behind one wall, from left to right as seen from the street.
        rest = {k: v for k, v in real.items() if k not in ("parts", "fronts")}
        out["parts"] = [[p["metres"], hexa(both["wall"]), look(both) + [solid_front(both)]]
                        for p in real["parts"] for both in [{**rest, **p}]]
    return out


def describe(entry, real):
    entry = [hexa(real["wall"]), hexa(real["roof"]) if "roof" in real else entry[1], *entry[2:4]]
    if "storeys" in real:
        entry.append(look(real) + ([solid_front(real)] if real.get("detail") else []))
    if "special" in real:  # drawn by src/town-buildings.ts
        entry += [None] * (5 - len(entry)) + [real["special"]]
    return entry


wall_pos, wall_info, roof_pos, meta, extra, owner = [], [], [], [], [], []  # owner: the house each entry of `extra` belongs to
# faces_out: every wall face, for tools that match street photos to buildings
n_core = len(before["houses"]) if WHOLE else len(prepared)
fronts_core = sum(len(observed[p[0]].get("fronts", {})) for p in prepared[:n_core] if p[0] in observed)
first_extra, core_owner = n_core, []
# Shutters and soffits go by the number: the fronts of houses that came into facades.json after the first 315 stand behind the others.
rank = {key: i for i, key in enumerate(observed)}
fronts_first = sum(len(observed[p[0]].get("fronts", {})) for p in prepared[:n_core] if rank.get(p[0], 315) < 315)
newer, newer_owner = [], []
number_of = [*range(n_core), *range(n_core + fronts_core, len(prepared) + fronts_core)]  # the fronts of their own stand after the houses of the core
# Houses of the old town and those built as real geometry: their gables above lower neighbours are fire walls, read from photos where windows are known.
kept_shut = {p[0] for p in prepared if p[4] == 1} | {k for k, q in observed.items() if q.get("detail")}
jobs = [(p[0], number_of[bid], p[1]) for bid, p in enumerate(prepared) if p[4] != 8 and len(p[1])]
with multiprocessing.get_context("fork").Pool(4) as pool:
    analysed = {job[1]: result for job, result in zip(jobs, pool.map(facades, jobs, chunksize=40))}
faces_out = [face for _, faces in analysed.values() for face in faces]
roof_ids, wall_ids = [], []
for at, (key, wall, roof, foot, style, height) in enumerate(prepared):
    if at == n_core:
        meta += extra + newer  # those of the houses outside the core go to the very end, so that no number of the core changes
        core_owner, extra, owner, newer, newer_owner, first_extra = owner + newer_owner, [], [], [], [], len(prepared) + fronts_core
    bid = number_of[at]
    mid = foot.representative_point()
    pal = OLD if style == 1 else MODERN if style in (3, 4) else PLASTER
    color = pal[int(chance(mid.x, mid.y, 1) * len(pal))]
    if at >= n_core and style in (0, 2):  # the mixture counted on 166 houses of the right bank (photo), in twentieths
        mix = SUBURB if style == 0 else BLOCKS
        color = mix[int(chance(mid.x, mid.y, 1) * len(mix))]
    if style == 5:
        color = 0xE9E3D4
    elif style == 6:
        color = 0xCFC3A8
    gx, gy = np.meshgrid(np.linspace(foot.bounds[0], foot.bounds[2], 9), np.linspace(foot.bounds[1], foot.bounds[3], 9))
    core = foot.buffer(-1.2)
    hit = shapely.contains_xy(core if not core.is_empty else foot, gx, gy)
    px = air[:, ((N1 - gy[hit]) / STEP).astype(int).clip(0, rows - 1), ((gx[hit] - E0) / STEP).astype(int).clip(0, cols - 1)]
    rc = np.median(px, axis=1) if px.shape[1] else np.array([140, 105, 90])
    front = int(len(shop_tree.query(foot.buffer(1.5), predicate="intersects")) > 0)
    if bid in analysed:
        info = analysed[bid][0]
        wall_pos.append(wall.reshape(-1, 3))
        wall_info.append(info.reshape(-1, 5))
        wall_ids.append(np.full(len(wall) * 3, bid))
    if len(roof):
        roof_pos.append(roof.reshape(-1, 3))
        roof_ids.append(np.full(len(roof) * 3, bid))
    entry = [color, int(rc[0]) << 16 | int(rc[1]) << 8 | int(rc[2]), style, front]
    if key in measured:  # after the draws, so that all other houses keep their colours; a house described in facades.json takes only the roof from here
        paint, tiles_ = measured[key]
        entry[:2] = [hexa(paint) if paint and key not in observed else entry[0], aerial(tiles_) if tiles_ else entry[1]]
    real = observed.pop(key, None)
    if real:
        entry = describe(entry, real)
        # Fronts of the same building that look different are matched by width and get an entry of their own at the end.
        for width_, front_ in real.get("fronts", {}).items():
            ids, info = wall_ids[-1], wall_info[-1]
            here = names(width_, info[:, 1], info[:, 3]) & (info[:, 4] == 0)
            if not here.any():
                log("WARNING facades.json: no front", width_, "on", key)
            late = at < n_core and rank[key] >= 315
            ids[here] = first_extra + (fronts_first + len(newer) if late else len(extra))
            part = describe(entry, {**real, **front_})
            if real.get("detail"):
                part[4][7]["of"] = bid  # the house this wall belongs to
            (newer if late else extra).append(part)
            (newer_owner if late else owner).append(bid)
    meta.append(entry)
meta += extra + newer
stands_on = np.arange(len(meta))
stands_on[first_extra:first_extra + len(extra) + len(newer)] = owner + newer_owner
stands_on[n_core:n_core + len(core_owner)] = core_owner
if observed:
    log("WARNING facades.json names unknown buildings:", list(observed))
wall_pos, wall_info, wall_ids = np.concatenate(wall_pos), np.concatenate(wall_info), np.concatenate(wall_ids)
roof_pos, roof_ids = np.concatenate(roof_pos), np.concatenate(roof_ids)
with open(options.faces, "w") as f:
    json.dump(faces_out, f)
log("building triangles", len(wall_pos) // 3, "+", len(roof_pos) // 3, "styles", np.bincount([m[2] for m in meta]).tolist())

BASE = 370.0 if WHOLE else 380.0  # the lowest ground of the whole area lies at 378.6 m


def q3(p):
    return np.column_stack([(p[:, 0] - OE) * 20, (p[:, 2] - BASE) * 20, (ON - p[:, 1]) * 20]).round().astype(int)


info_q = np.column_stack([wall_info[:, 0] * 100, wall_info[:, 1] * 100, (wall_info[:, 2] - BASE) * 100,
                          np.maximum(wall_info[:, 3] - BASE, 0) * 100]).round().clip(0, 65535).astype("<u2")

# --- trees and street objects --------------------------------------------------------
taken = np.maximum.reduce([m_road, cover([paved] + [x[2].difference(x[1]) for x in lower]), m_ballast, m_sett, m_water]) > 90
if WHOLE:
    taken &= cover([_slabs]) <= 90  # the trees between the slabs stay
taken |= solid > 0
taken |= rasterize([bridge_union.buffer(2)], out_shape=solid.shape, transform=mask_tf, default_value=1, dtype="uint8") > 0


def all_trees(bed, old=None):
    """East, north, needles, height, planted (mapped or in a row, neither wood nor garden) of every tree within `bed`; without the
    squares of 6 m where `old` has one. Everything left to chance hangs on the place of the tree."""
    shapely.prepare(bed)

    def keep(p, full=taken):
        p = np.reshape(p, (-1, 2))
        p = p[(p[:, 0] > E0 + 3) & (p[:, 0] < E1 - 3) & (p[:, 1] > N0 + 3) & (p[:, 1] < N1 - 3)]
        return p[~blocked(p[:, 0], p[:, 1], full) & shapely.contains_xy(bed, *p.T)]

    def stand(p, needles, low, more, planted):
        """`needles`: for all alike, or the share of them."""
        is_needle = chance(*p.T, 2) < needles
        return np.column_stack([p, is_needle, low + more * chance(*p.T, 3), np.full(len(p), planted)])

    single = [(xy, t.get("leaf_type") == "needleleaved") for t, xy in nodes if t.get("natural") == "tree"]
    out = [stand(keep([xy for xy, q in single if q == needles], solid), needles, 7, 6, 1) for needles in (0, 1)]
    rows_ = [densify(LineString(c), 8) for t, c, _ in ways if t.get("natural") == "tree_row"]
    out.append(stand(keep(np.concatenate([np.zeros((0, 2)), *rows_])), 0, 8, 4, 1))
    planted = sum(len(q) for q in out)
    woods = forest.intersection(bed)
    if not woods.is_empty:
        shapely.prepare(woods)
        x0, y0, x1, y1 = np.array(woods.bounds) / 6.5
        p = np.stack(np.meshgrid(np.arange(np.floor(x0), x1 + 1), np.arange(np.floor(y0), y1 + 1)), -1).reshape(-1, 2) * 6.5
        p = p + np.column_stack([chance(*p.T, 4), chance(*p.T, 5)]) * 5.2 - 2.6
        out.append(stand(keep(p[shapely.contains_xy(woods, *p.T)]), 0.3, 13, 9, 0))
    wood = sum(len(q) for q in out) - planted
    # Dark green spots in the aerial image are most likely garden trees: one of three, and one at most in a square of 6 m.
    dark = np.argwhere((g > r + 3) & (g > b + 6) & (r + g + b < 270))
    p = np.column_stack([E0 + (dark[:, 1] + 0.5) * STEP, N1 - (dark[:, 0] + 0.5) * STEP])
    p = keep(p[chance(*p.T, 6) < 0.3])
    if old is not None and not woods.is_empty:
        p = p[~shapely.contains_xy(woods, *p.T)]  # the woods are full already
    p = p[np.argsort(chance(*p.T, 7), kind="stable")]
    square = lambda q: (q[:, 0] // 6).astype(np.int64) * 10000000 + (q[:, 1] // 6).astype(np.int64)
    p = p[~np.isin(square(p), square(np.vstack([q[:, :2] for q in ([] if old is None else [old]) + out])))]
    p = p[np.sort(np.unique(square(p), return_index=True)[1])]
    out.append(stand(p, 0.12, 4.5, 6, 0))
    log("trees", planted, "mapped or in rows,", wood, "forest,", len(p), "from aerial image", "" if old is None else "(outside the core)")
    return np.vstack(out)


def off_the_ways(tr, on_islands=False):
    """No tree stands where somebody rides or walks: mapped ones step aside by up to 4 m, the others go."""
    strips = []
    for r in streets:
        kind, wide = r["t"]["highway"], float(np.median(r["w"]))
        half = 1.5 if kind == "pedestrian" else r["usual"] / 2 + 0.3 if r["foot"] else min(wide, r["usual"] * 1.2) / 2 + 0.2
        strips.append(LineString(r["p"]).buffer(half))
    tree, pts, keep, moved = shapely.STRtree(strips), shapely.points(tr[:, 0], tr[:, 1]), np.ones(len(tr), bool), 0
    inside = np.unique(tree.query(pts, predicate="within")[0])
    if on_islands:  # a tree in a bed or on an island between the lanes stays
        inside = inside[~np.isin(kinds(*tr[inside, :2].T), [CODES["island"], CODES["green"]])]
    tr = tr.copy()
    for k in inside:
        keep[k] = False
        if tr[k, 4] > 0:
            p = pts[k]
            here = unary_union([strips[i] for i in tree.query(p.buffer(6))]).buffer(0.1)
            q = shapely.ops.nearest_points(here.boundary, p)[0]
            if q.distance(p) < 4 and not blocked(q.x, q.y, tight_bed):
                tr[k, :2], keep[k], moved = (q.x, q.y), True, moved + 1
    log("trees on streets and paths:", moved, "moved,", int((~keep).sum()), "left out")
    return tr[keep]


tight_bed = (np.maximum.reduce([m_road, m_ballast, m_water]) > 90) | (solid > 0)
if WHOLE:
    tr = before["trees"]
    stays = ~np.where(tr[:, 4] > 0, blocked(tr[:, 0], tr[:, 1], solid), blocked(tr[:, 0], tr[:, 1], taken))
    log("trees of the core that new things take away:", int((~stays).sum()))
    tr = off_the_ways(np.vstack([tr[stays], all_trees(area.difference(core_box), tr)]))
else:
    tr = off_the_ways(all_trees(box(E0, N0, E1, N1)))


def crowns(tr):
    """Where the surface model of 0.5 m has been fetched, trees stand where it sees crowns and are as high as they are there. Mapped trees and those of the woods
    keep their places and take the height, in the woods 10 m at least, or young growth would have gaps; those guessed from dark spots of the aerial image stay as shrubs where it is
    low, and give way elsewhere to the tops that are really there."""
    seen, high, low, new = np.zeros(len(tr), bool), np.zeros(len(tr)), np.zeros(len(tr)), []

    def window(a, k, pick):
        a = np.pad(a, k, mode="edge")
        for axis in (0, 1):
            a = pick.reduce([np.roll(a, q, axis) for q in range(-k, k + 1)])
        return a[k:-k, k:-k]

    shut_tree = shapely.STRtree(shut_ := [*[f.buffer(1) for f in footprints], *[d.full.buffer(2) for d in decks], *[b["poly"].buffer(2) for b in bridges]])
    lots = survey.all["parking"]
    shapely.prepare(lots)
    for te in range(E0 // 1000, E1 // 1000 + 1):
        for tn in range(N0 // 1000, N1 // 1000 + 1):
            tile = box(max(te * 1000, E0 + 4), max(tn * 1000, N0 + 4), min(te * 1000 + 1000, E1 - 4), min(tn * 1000 + 1000, N1 - 4))
            if tile.is_empty or not tile.intersects(area) or not os.path.isdir(os.path.join(RAW, f"surface-{te}-{tn}")):
                continue
            e, n = np.meshgrid(te * 1000 + np.arange(1000) + 0.5, tn * 1000 + 999.5 - np.arange(1000))
            top = survey.surface(e, n) - ground(e, n, natural)
            known_, top = np.isfinite(top), np.nan_to_num(top)
            here = [shut_[q] for q in shut_tree.query(tile)]
            if here:
                top[rasterize(here, out_shape=top.shape, transform=from_origin(te * 1000, tn * 1000 + 1000, 1, 1), default_value=1, dtype="uint8") > 0] = 0
            top = window(window(top, 1, np.minimum), 1, np.maximum)  # without wires, poles and railings
            a, b_ = ((N1 - n) / STEP).astype(int).clip(0, rows - 1), ((e - E0) / STEP).astype(int).clip(0, cols - 1)
            leafy = (g[a, b_] >= r[a, b_]) & (g[a, b_] > b[a, b_] + 2)
            leafy = window(leafy.astype(np.float32), 2, np.add) >= 9
            soft = window(top.astype(np.float32), 1, np.add) / 9
            mine = np.flatnonzero((tr[:, 0] // 1000 == te) & (tr[:, 1] // 1000 == tn))
            y, x = (tn * 1000 + 1000 - tr[mine, 1]).astype(int).clip(0, 999), (tr[mine, 0] - te * 1000).astype(int).clip(0, 999)
            seen[mine], high[mine] = known_[y, x], window(top, 2, np.maximum)[y, x]
            low[mine] = top[y, x]
            canopy = (soft >= 2.8) & leafy
            canopy[(~shapely.contains_xy(area, e, n)) | shapely.contains_xy(forest, e, n)] = False
            peak, spots = canopy & (soft == window(soft, 1, np.maximum)), []
            held_ = mine[(tr[mine, 4] > 0) | shapely.contains_xy(forest, *tr[mine, :2].T)]
            crowns_ = [(tn * 1000 + 1000 - tr[q, 1], tr[q, 0] - te * 1000, high[q]) for q in held_]
            for places, reach in ((peak, 0.26), (canopy, 0.42)):  # first the tops, then what is left of wide crowns and closed rows
                covered = np.zeros(canopy.shape, bool)

                def lay(y_, x_, h_):
                    w = max(2.8, reach * h_ + 1)
                    a0, b0 = max(0, int(y_ - w)), max(0, int(x_ - w))
                    yy, xx = np.ogrid[a0:min(1000, int(y_ + w) + 2), b0:min(1000, int(x_ + w) + 2)]
                    covered[a0:a0 + yy.shape[0], b0:b0 + xx.shape[1]] |= (yy + 0.5 - y_) ** 2 + (xx + 0.5 - x_) ** 2 < w * w

                for q in crowns_:
                    lay(*q)
                i, j = np.nonzero(places)
                for q in np.lexsort((chance(e[i, j], n[i, j], 11), -soft[i, j].round(1))):
                    if not covered[i[q], j[q]]:
                        crowns_.append((i[q] + 0.5, j[q] + 0.5, float(top[i[q], j[q]])))
                        spots.append((e[i[q], j[q]], n[i[q], j[q]], crowns_[-1][2]))
                        lay(*crowns_[-1])
            p, h = np.array(spots).reshape(-1, 3)[:, :2], np.array(spots).reshape(-1, 3)[:, 2]
            bad = blocked(*p.T, tight_bed) & ~(shapely.contains_xy(lots, *p.T) & ~blocked(*p.T, solid) & ~blocked(*p.T, m_water > 90))
            for q in np.flatnonzero(bad):  # the top leans over a street or a roof: the trunk stands beside it
                s = p[q] + RING_[RING_FAR <= min(6, 0.3 * h[q] + 1)]
                s = s[~blocked(*s.T, tight_bed)]
                if len(s):
                    p[q], bad[q] = s[0], False
            p, h = p[~bad], h[~bad]
            hard_ = blocked(*p.T, np.maximum(m_paved, m_road) > 90)
            new.append(np.column_stack([p, ~hard_ & (chance(*p.T, 2) < 0.12), np.minimum(h, 32), hard_]))
    wood = shapely.contains_xy(forest, *tr[:, :2].T)
    # Without the surface model a guess on even ground is a dark meadow, not a tree. Where the model is known, this takes away half of the wrong ones and one in forty of the right ones.
    light = (r + g + b).astype(np.float32) / 3
    even = lambda a: np.add.reduce([np.roll(a, q, axis=(0, 1)) for q in [(y, x) for y in (-1, 0, 1) for x in (-1, 0, 1)]]) / 9
    flat = np.sqrt(np.maximum(even(light * light) - even(light) ** 2, 0))[((N1 - tr[:, 1]) / STEP).astype(int).clip(0, rows - 1), ((tr[:, 0] - E0) / STEP).astype(int).clip(0, cols - 1)] < 5.4
    guess = ~wood & (tr[:, 4] == 0)
    log("guesses on even ground: right ones %.3f, wrong ones %.3f, without the model %d" % (flat[seen & guess & (high > 2.5)].mean(), flat[seen & guess & (high < 1)].mean(), (flat & guess & ~seen).sum()) if seen.any() else "")
    bush = seen & ~wood & (tr[:, 4] == 0) & (low > 0.9) & (high < 3.2)  # hedges and shrubs
    keep = ~seen & ~(flat & guess) | (tr[:, 4] > 0) | wood | bush
    tr = tr.copy()
    tr[bush, 3] = np.maximum(high[bush], 1.5)
    tr[:, 3] = np.where(seen & ~bush & (tr[:, 4] != 2), np.where(high > 4, np.clip(high, np.where(wood, 10, 0), 34), np.where(tr[:, 4] > 0, 5 + chance(*tr[:, :2].T, 12), tr[:, 3])), tr[:, 3])
    made = np.concatenate(new) if new else np.zeros((0, 5))
    log("trees by the surface model: heights", int((seen & keep).sum()), "shrubs", int(bush.sum()), "guessed ones out", int((~keep).sum()), "crowns in", len(made))
    made = off_the_ways(made, True)
    made = made[(made[:, 0] > E0 + 4) & (made[:, 0] < E1 - 4) & (made[:, 1] > N0 + 4) & (made[:, 1] < N1 - 4)]
    by_crown.update(map(tuple, made[:, :2]))
    return np.vstack([tr[keep], made])


def trunks(tr, fresh, roads, zebras, bays, pits, shut, crown):
    """The surface model shows where a crown is highest, not where its trunk stands. Small round islands in the street are tree pits: the tree next to one stands in
    its middle, and a pit below a crown gets a tree if it has none. Other trees by the surface model step off ways, zebras and parking bays by up to 3 m, or go.
    `fresh`: which trees may step aside; `shut(e, n)`: where no trunk can stand; `crown(e, n)`: height of the surface model above the ground."""
    tr, keep, pit_of, added = tr.copy(), np.ones(len(tr), bool), {}, []
    at = shapely.STRtree(shapely.points(tr[:, :2]))
    for pit in pits:
        c = pit.centroid
        high = crown(c.x + PIT_, c.y + PIT_[:, None])
        if np.isnan(high).all() or np.nanmedian(high) < 2.5:
            continue
        near = sorted((k for k in at.query(c, "dwithin", max(3, math.sqrt(pit.area / math.pi) + 1)) if k not in pit_of), key=lambda k: math.hypot(tr[k, 0] - c.x, tr[k, 1] - c.y))
        one = [c.x, c.y, 0, min(float(np.nanmax(high)), 32), 1]
        if near:
            tr[near[0]], pit_of[near[0]] = one, pit
            keep[[k for k in near[1:] if fresh[k] or pit.contains(Point(tr[k, :2]))]] = False
        else:
            added.append(one)
    strips = []
    for r in roads:
        if not r.get("t"):
            q = np.reshape(r["p"], (-1, 3))
            q = np.column_stack([q[:, 0] + OE, ON - q[:, 2]])
            strips += [LineString(q[i:i + 2]).buffer((3 if r["k"] == "pedestrian" else r["wide"][i]) / 2 + 0.2) for i in range(len(q) - 1)]  # squares have room beside the way
    block = lambda o, long, wide: Polygon(parking.rect(o[0] + OE, ON - o[2], math.sin(o[3]), -math.cos(o[3]), long, wide))
    strips += [block(o, o[4] + 0.6, 4.6) for o in zebras]
    strips += [block(o, *((parking.LONG, parking.SLIM) if o[4] >> 8 & 3 == 1 else (parking.DEEP, parking.WIDE))) for o in bays]
    tree, stepped = shapely.STRtree(strips), 0
    on = np.unique(tree.query(shapely.points(tr[:, :2]), "within")[0])
    for k in on[fresh[on] & keep[on]]:
        if k in pit_of or kinds(*tr[k, :2]) == CODES["island"]:
            continue
        s = tr[k, :2] + RING_[RING_FAR <= 3]
        s = s[~shut(*s.T)]
        s = np.delete(s, np.unique(tree.query(shapely.points(s), "within")[0]), 0)
        s = [q for q in s if all(j == k or not keep[j] for j in at.query(Point(q), "dwithin", 1.5))]
        keep[k] = len(s) > 0
        if len(s):
            tr[k, :2], stepped = s[0], stepped + 1
    log("trunks: in tree pits", len(pit_of), "new there", len(added), "off the ways", stepped, "left out", int((~keep).sum()))
    return np.vstack([tr[keep], np.array(added).reshape(-1, 5)])


by_crown = set()  # places of the trees that only the surface model knows
PIT_ = np.arange(-1, 1.1, 0.5)


RING_ = np.array([(d * math.cos(w), d * math.sin(w)) for d in np.arange(0.5, 6.1, 0.5) for w in np.linspace(0, 2 * math.pi, 24, endpoint=False)])
RING_FAR = np.hypot(*RING_.T) - 1e-6
if not options.state:
    tr = crowns(tr)
# The forecourt of the Kantonsspital was laid out anew: young trees (2: always the slim form, see tools/tiles.py) instead of the grown ones of the survey. Written by dev/solids.mjs from src/hospital-grounds.ts.
_new = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "hospital_trees.json")))
_lot = Polygon([(x + OE, ON - z) for x, z in _new["cleared"]])
_young = [(x + OE, ON - z, 0, h, 2) for x, z, h in _new["young"] if E0 + 3 < x + OE < E1 - 3 and N0 + 3 < ON - z < N1 - 3]
if _young:
    tr = np.vstack([tr[~shapely.contains_xy(_lot, *tr[:, :2].T)], _young])
# Two young trees before the Marienkirche that the survey does not know (src/church-marien.ts).
tr = np.vstack([tr, [(x + OE, ON - z, 0, 5.5, 1) for x, z in ((664.9, 275.7), (665.2, 278.4))]])
quarter = suedwest.Quarter(OE, ON)
tr = quarter.trees(tr, lambda e, n: blocked(np.asarray(e), np.asarray(n), tight_bed))


def written(tr):
    """The trees as they are written."""
    return np.column_stack([(tr[:, 0] - OE) * 20, (ground(tr[:, 0], tr[:, 1]) - BASE) * 20, (ON - tr[:, 1]) * 20,
                            tr[:, 3] * 100 * np.where(tr[:, 2] > 0, -1, 1), tr[:, 4]]).round().astype(int)


tree_out = written(tr)

objects = defaultdict(list)
OBJ = {("highway", "street_lamp"): "lamp", ("amenity", "bench"): "bench", ("amenity", "fountain"): "fountain",
       ("amenity", "bicycle_parking"): "rack", ("amenity", "waste_basket"): "bin", ("amenity", "post_box"): "post",
       ("highway", "bus_stop"): "bus", ("highway", "traffic_signals"): "signal"}
all_lines = [LineString(c) for t, c, _ in ways if t.get("highway") in CARS]
line_tree = shapely.STRtree(all_lines)
known_tree = shapely.STRtree([LineString(c) for t, c, _ in ways[:fresh] if t.get("highway") in CARS])  # the first of all_lines


def heading(xy):
    i = (known_tree if core_box.contains(Point(xy)) else line_tree).nearest(Point(xy))
    s = all_lines[i].project(Point(xy))
    p, q = all_lines[i].interpolate(max(0, s - 1)), all_lines[i].interpolate(s + 1)
    return math.atan2(-(q.y - p.y), q.x - p.x)


lanes = [LineString(r["p"]).buffer(max(1.2, float(np.percentile(r["w"], 35)) / 2 - 0.2), cap_style="flat")
         for r in streets if r["t"]["highway"] in CARS + ("service",) and len(r["p"]) > 1]
lane_tree = shapely.STRtree(lanes)
RING = np.array([(d * math.cos(w), d * math.sin(w)) for d in np.arange(0.5, 14, 0.5) for w in np.linspace(0, 2 * math.pi, 48, endpoint=False)])


def beside(xy, a, t):
    """The nearest place off the carriageway: OSM draws signals on the line of the street. On the right of those who arrive, if that is as near;
    `None` where there is none within 14 m."""
    def on_road(p):
        out = kinds(p[:, 0], p[:, 1]) == CODES["road"]
        out[lane_tree.query(shapely.points(p), predicate="intersects")[0]] = True
        return out
    if not on_road(np.array([xy]))[0]:
        return xy
    p, d = np.array(xy) + RING, np.array([math.cos(a), -math.sin(a)]) * (-1 if t.get("traffic_signals:direction", t.get("direction")) == "backward" else 1)
    feet = np.array([(0, 0), (0.5, 0), (-0.5, 0), (0, 0.5), (0, -0.5)])
    good = ~on_road((p[:, None] + feet).reshape(-1, 2)).reshape(-1, 5).any(axis=1)
    good &= ~(blocked(*p.T, solid) | blocked(*p.T, m_water > 100)) & (np.abs(lift(p, "road") - lift(np.array([xy]), "road")[0]) < 0.6)
    if not good.any():
        return None
    cost = np.hypot(*RING.T) + np.where(RING @ np.array([d[1], -d[0]]) > 0, 0, 1.5) + 0.3 * np.abs(RING @ d)
    cost += np.where(np.isin(kinds(*p.T), [CODES["yard"], CODES["parking"]]), 4, 0)  # better a pavement a little further on than open asphalt
    return tuple(p[good][cost[good].argmin()].tolist())


moved = defaultdict(int)
STAND = np.array([(0, 0), (0.9, 0), (-0.9, 0), (0, 0.9), (0, -0.9)])


def off_asphalt(xy):
    """A bench outside the core that stands partly on the asphalt of a way steps back to the nearest place beside it, up to 4 m."""
    clear = lambda p: ~(blocked(*(p[:, None] + STAND).reshape(-1, 2).T, np.maximum(m_road, m_water) > 100) | blocked(*(p[:, None] + STAND).reshape(-1, 2).T, solid)).reshape(-1, 5).any(axis=1)
    p = np.array([xy])
    if core_box.contains(Point(xy)) or clear(p)[0]:
        return xy
    p = p + RING[np.hypot(*RING.T) <= 4]
    p = p[clear(p)]
    return tuple(p[0].tolist()) if len(p) else xy


for t, xy in nodes:
    if not area.contains(Point(xy)):
        continue
    if WHOLE and t.get("amenity") == "bench":
        xy = off_asphalt(xy)
    if t.get("highway") == "street_lamp" and blocked(*xy, m_water > 100):  # drawn a little beside its bridge
        near = [d.shape.buffer(-0.35) for d in decks_at(Point(xy), 4) if d.kind != "rail" and not d.shape.buffer(-0.35).is_empty]
        if near and not any(q.contains(Point(xy)) for q in near):
            q = shapely.ops.nearest_points(unary_union(near), Point(xy))[0]
            xy = (q.x, q.y) if q.distance(Point(xy)) < 4 else xy
    h = float(lift(np.array([xy]), "road")[0])
    a = heading(xy)
    for (k1, v1), kind in OBJ.items():
        if t.get(k1) == v1 and not (kind != "fountain" and blocked(xy[0], xy[1], solid)):
            if kind not in ("fountain", "rack") and (place := beside(xy, a, t)) is not xy:
                moved[kind + (" left out" if place is None else "")] += 1
                if place is None:
                    continue
                xy, h = place, float(lift(np.array([place]), "road")[0])
            objects[kind].append([round(xy[0] - OE, 2), round(h, 2), round(ON - xy[1], 2), round(a, 3)])

# Stands for bicycles at the head of the Bahnhofbrücke: five rows, counted in the aerial image of 2024; the map knows only one point.
objects["rack"] = [q for q in objects["rack"] if math.hypot(q[0] - 148.9, q[2] + 162.9) > 3]
for x, z in [(x0_ + 3 * k, z) for x0_, z, many in ((143.9, -170.6, 2), (145.0, -166.6, 2), (146.0, -162.2, 2), (146.0, -158.0, 3), (146.6, -153.6, 2)) for k in range(many)]:
    objects["rack"].append([x, round(float(lift(np.array([(x + OE, ON - z)]), "road")[0]), 2), z, round(math.pi / 2, 3)])
quarter.objects(objects, lambda p: lift(p, "road"), [(p[0], p[2]) for p in prepared if len(p[2])], (solid, E0 - OE, ON - N1), MASK)

# Zebras lie from kerb to kerb, in parts where an island divides them.
driven = [r for r in streets if r["t"]["highway"] in CARS + ("service",)]
raw_points, raw_owner = np.concatenate([r["raw"] for r in driven]), [(r, i) for r in driven for i in range(len(r["raw"]))]
walks = [r for r in streets if r["foot"]]
walk_points, walk_owner = np.concatenate([r["raw"] for r in walks]), [(r, i) for r in walks for i in range(len(r["raw"]))]
stripes = []  # middle (LV95) and half width, for the kerbs
for t, xy in nodes:
    at_lights = t.get("highway") == "traffic_signals" and t.get("crossing:markings") == "zebra"  # mapped as one with its traffic lights
    if t.get("highway") != "crossing" and not at_lights or t.get("crossing") == "unmarked" or t.get("crossing:markings") == "no" or not area.contains(Point(xy)):
        continue
    gap = np.hypot(*(raw_points - xy).T)
    if gap.min() > 2:
        continue
    r, i = raw_owner[int(gap.argmin())]
    if kinds(*r["p"][i]) == CODES["pavement"]:  # the pavement runs on across the mouth of the street
        continue
    p, half = r["p"][i], 0.7 * r["w"][i] + 0.5
    asphalt_here = [CODES["road"], CODES["parking"] if r["t"]["highway"] == "service" else 0, CODES["yard"] if kinds(*p) == CODES["yard"] else 0]

    def across(n):
        """The asphalt in this direction, from kerb to kerb, and whether there is a pavement at both ends."""
        row = section(kinds, p[None], n[None])[0]
        on_road = (row > 0) & np.isin(row, asphalt_here)
        whole = [q for q in spans(on_road if r["oneway"] else on_road | (row == CODES["island"])) if q[0] < 1 and q[1] > -1][:1]
        return n, on_road, whole, bool(whole) and all(kinds(*(p + n * s)) == CODES["pavement"] for s in (whole[0][0] - 0.4, whole[0][1] + 0.4))

    n, on_road, whole, good = across(normals(r["p"])[i])
    if not good or max(-whole[0][0], whole[0][1]) > half:  # a mouth or a fork: there the zebra follows the footway, if that finds the kerbs
        ways_over = [across(d / np.hypot(*d)) for f, k in (walk_owner[j] for j in np.flatnonzero(np.hypot(*(walk_points - xy).T) < 0.3))
                     for d in np.diff(f["p"], axis=0)[max(0, k - 1):k + 1]]
        if ways_over := [q for q in ways_over if q[3]]:
            n, on_road, whole, good = min(ways_over, key=lambda q: q[2][0][1] - q[2][0][0])
            half = np.inf
    parts = [(max(a, -half), min(b, half)) for a, b in spans(on_road) if whole and a > whole[0][0] - 0.2 and b < whole[0][1] + 0.2]
    for a, b in parts or [(-r["w"][i] / 2, r["w"][i] / 2)]:
        m = p + n * (a + b) / 2
        if b - a < 1.4 or any(np.hypot(*(m - q)) < 1.5 for q, _, _ in stripes):
            continue
        stripes.append((m, (b - a) / 2, n))
        deck_h = float(lift(m[None], "road")[0])
        objects["zebra"].append([round(m[0] - OE, 2), round(deck_h, 2), round(ON - m[1], 2), round(math.atan2(n[0], n[1]), 3), round(b - a, 1)])

# Shop signs: snapped to the nearest outside wall; only the trade is shown, never a business name.
TRADE = {"hairdresser": "Coiffure", "clothes": "Mode", "beauty": "Kosmetik", "kiosk": "Kiosk", "supermarket": "Lebensmittel",
         "jewelry": "Bijouterie", "boutique": "Boutique", "optician": "Optik", "convenience": "Quartierladen", "bakery": "Bäckerei",
         "florist": "Blumen", "travel_agency": "Reisen", "books": "Bücher", "shoes": "Schuhe", "bicycle": "Velos", "butcher": "Metzgerei",
         "chocolate": "Confiserie", "confectionery": "Confiserie", "toys": "Spielwaren", "restaurant": "Restaurant", "cafe": "Café",
         "bar": "Bar", "pub": "Beiz", "fast_food": "Imbiss", "pharmacy": "Apotheke", "bank": "Bank", "cinema": "Kino",
         "theatre": "Theater", "library": "Bibliothek", "ice_cream": "Gelateria"}
foot_tree = shapely.STRtree(footprints)
signs = []
for t, xy in shops:
    trade = TRADE.get(t.get("shop")) or TRADE.get(t.get("amenity"))
    p = Point(xy)
    if not trade or not area.contains(p):
        continue
    i = foot_tree.nearest(p)
    if footprints[i].distance(p) > 6 or prepared[i][4] in (8, 9):
        continue
    near = all_lines[line_tree.nearest(p)]
    outer = unary_union(footprints[i]).boundary
    best = None
    for s in np.arange(0, outer.length, 1.0):
        q, q2 = outer.interpolate(s), outer.interpolate(s + 0.5)
        dx, dy = q2.x - q.x, q2.y - q.y
        norm = math.hypot(dx, dy)
        if norm < 0.4:
            continue
        for sg in (1, -1):
            nx, ny = sg * dy / norm, -sg * dx / norm
            if blocked(q.x + nx * 0.9, q.y + ny * 0.9, inside) or blocked(q.x + nx * 2.5, q.y + ny * 2.5, inside):
                continue
            score = q.distance(p) + 0.05 * near.distance(q)
            if best is None or score < best[0]:
                best = (score, q.x + nx * 0.25, q.y + ny * 0.25, nx, ny)
    if best and best[0] < 14:
        _, x, y, nx, ny = best
        signs.append([trade, round(x - OE, 2), round(float(ground(x + nx, y + ny, house_dem)), 2), round(ON - y, 2), round(math.atan2(nx, -ny), 3)])
log("objects moved off the carriageway", dict(moved))
log("signs", len(signs), {k: len(v) for k, v in objects.items()})

# --- finds -----------------------------------------------------------------------------
FINDS = [
    ("Stadtturm", "Der Turm der alten Stadtkirche. Die Kirche ging, der Turm blieb.", 47.34958, 7.90375),
    ("Alte Brücke", "Gedeckt, aus Holz und seit jeher der schönste Weg über die Aare.", 47.34952, 7.90515),
    ("Stunde-Null-Stein", "Hier beginnt die Zählung: Kilometer 0 der Schweizer Bahnen.", 47.35192, 7.90839),
    ("Stadtkirche", "Zwei Türme, eine breite Treppe und viel Platz zum Kurven.", 47.35003, 7.90245),
    ("Zielemp", "Das alte Stadtschloss hoch über der Aare.", 47.35032, 7.90455),
    ("Kapuzinerkloster", "Klostergarten mit Aussicht. Bitte leise klingeln.", 47.35109, 7.90442),
    ("Bahnhof Olten", "Umsteigen, bitte. Fast alle waren schon einmal hier.", 47.35228, 7.90745),
    ("Bahnhofbrücke", "Mit Schwung über die Aare.", 47.35208, 7.90560),
    ("Stadttheater", "Vorhang auf für den Bremsweg.", 47.35200, 7.90435),
    ("Haus der Museen", "Natur, Geschichte und Archäologie unter einem Dach.", 47.35035, 7.90125),
    ("Schützenmatt", "Chilbi, Badi, Aare: alles in Rollweite.", 47.34830, 7.90330),
    ("Klosterplatz", "Beim Klosterbrunnen gibt es Wasser für alle.", 47.35083, 7.90440),
    ("Stadtgarten", "Die grüne Ecke unter dem Hagberg.", 47.35365, 7.90221),
    ("Ruine Hagberg", "Viel Aufstieg für wenig Mauer. Die Abfahrt lohnt sich.", 47.35540, 7.90118),
    ("Känzeli", "Der Blick über die Stadt.", 47.35521, 7.91029),
    ("Trottermatte", "Ein Park auf der rechten Aareseite.", 47.35149, 7.91035),
    ("Friedenskirche", "Der Turm, den man von überall sieht.", 47.34735, 7.91415),
    ("Martinskirche", "Neuromanisch und ziemlich gross.", 47.35075, 7.89860),
    ("Pumptrack", "Wer hier nicht hüpft, ist selber schuld. Leertaste!", 47.34325, 7.89492),
    ("Platanen am Schäntzli", "Schatten, Kies und die Aare gleich daneben.", 47.34508, 7.90385),
    ("Toulouse", "Aufrecht auf grünem Stein, mit goldener Krone: der König von Olten.", 47.349729, 7.904301),
]
# The great tour: the finds beyond the first round. They carry a 1 as sixth value. The game stores finds by name: never rename one, or it is lost to those who have it.
TOUR = [
    ("Kantonsspital", "Viel Glas und noch mehr Fenster. Schön, wenn man nur zum Velofahren herkommt.", 47.356619, 7.904671),
    ("Badi", "Rutschbahnen in allen Farben. Fürs Velo gilt: Beckenrand beachten.", 47.347825, 7.903999),
    ("Römermatte", "Mauern einer römischen Villa, ausgegraben 1961. Ein Veloständer war nicht dabei.", 47.351677, 7.892187),
    ("Kiesgrube Olten SüdWest", "Früher Kies, heute vor allem Platz. Schatten bitte selber mitbringen.", 47.346404, 7.890567),
    ("Schulhaus Kleinholz", "Schule ist hier seit August 2024. Wer klingelt, hat Pause.", 47.341837, 7.901247),
    ("Skulpturenweg", "Eule, Jäger und Krokodil stehen in Wirklichkeit am Weg. Hier wacht eine Tanne.", 47.339898, 7.902633),
    ("Ecce-Homo-Kapelle", "Im Quartier heisst sie Käppeli. Klein, aber bremsen lohnt sich.", 47.349479, 7.917632),
    ("Gheidbrunnen", "Trinkwasser für alle, die es bis ins Gheid geschafft haben.", 47.343627, 7.887553),
    ("Bahnhof Trimbach", "Ein kleiner Halt an der Linie durch den Hauenstein. Den Tunnel weiter oben gibt es seit 1858.", 47.366002, 7.904435),
    ("Johanneskirche", "Die reformierte Kirche von Trimbach, eingeweiht 1951. Viel Wand, klare Kante.", 47.362559, 7.901652),
    ("St. Mauritius", "Die römisch-katholische Kirche von Trimbach, halb versteckt hinter Bäumen.", 47.363502, 7.895200),
    ("Stauwehr Winznau", "Seit 1917 wird die Aare hier gestaut. Das meiste Wasser biegt in den Kanal ab, du nicht.", 47.364682, 7.921422),
    ("Dickenbännli", "Schon in der Jungsteinzeit eine gute Wohnlage. Durch die Bäume sieht man bis Olten.", 47.359942, 7.896877),
    ("Rumpel", "Der Name passt: Nach diesem Aufstieg rumpelt es in den Beinen.", 47.358964, 7.873029),
    ("Ruine Froburg", "Hier wohnten die Grafen von Frohburg. Mit dem Velo kam damals niemand herauf.", 47.379254, 7.889826),
    ("Alpenpanorama", "In Wirklichkeit erklärt hier eine Tafel die Alpen. Den Nebel musst du selber ausschalten.", 47.383682, 7.893823),
    ("Unter dem Säli-Schlössli", "Das Schlössli selber steht schon jenseits der Gemeindegrenze. Der Aufstieg zählt trotzdem.", 47.337185, 7.917164),
    ("Ruttigen", "Ein Hof, ein Hügel, die Aare. Mehr braucht eine Velotour nicht.", 47.330994, 7.897978),
    ("Born", "690 Meter über Meer, alles selber hinaufgetreten. Ab hier rollt es.", 47.323829, 7.887757),
    ("Höfli", "Weit im Süden, wo die Aare einen Bogen macht. Du darfst hier auch wenden.", 47.320362, 7.895744),
]
walkable = shapely.STRtree([LineString(np.array(rd["p"]).reshape(-1, 3)[:, [0, 2]]) for rd in roads if rd["k"] != "steps"])
road_lines = list(walkable.geometries)
finds = []
for name, text, lat, lon in FINDS + TOUR:
    e, n = lv95.transform(lon, lat)
    x, z = e - OE, ON - n
    # The ruin itself stands on a steep mound, so its find sits on the path below.
    if name == "Ruine Hagberg" or blocked(e, n, solid) or blocked(e, n, m_water > 100):
        order = sorted(walkable.query(Point(x, z).buffer(120)), key=lambda i: road_lines[i].distance(Point(x, z)))
        for i in order:
            line = road_lines[i]
            s0 = line.project(Point(x, z))
            spot = next((q for q in (line.interpolate(s0 + d) for d in (0, 3, -3, 7, -7)) if not blocked(q.x + OE, ON - q.y, solid)
                         and (not blocked(q.x + OE, ON - q.y, m_water > 100) or bridge_union.contains(Point(q.x + OE, ON - q.y)))), None)
            if spot is not None:
                x, z = spot.x, spot.y
                break
        else:
            log("WARNING no free place for", name)
    h = float(lift(np.array([[x + OE, ON - z]]), "road")[0])
    finds.append([name, text, round(x, 2), round(h, 2), round(z, 2), *([1] if len(finds) >= len(FINDS) else [])])
# On a terrace of the building, which the ground of the world does not know (src/school-terrace.ts).
finds.append(["Stadtteilverbindung Hammer", "Unter den Gleisen hindurch nach Olten SüdWest: in Wirklichkeit noch im Bau, im Spiel schon offen.", *hammer.FIND])
finds.append(["Kantonsschule", "Viel Beton, viele Treppen. Auf die grosse Terrasse geht es am oberen Platz auch ohne Stufen.", 592.0, 447.55, -481.0])

castle = lv95.transform(7.91885, 47.33502)
back = np.load(os.path.join(RAW, "backdrop.npz"))

# --- parked cars -----------------------------------------------------------------------
parked = solid > 0
objects["parking"] = parking.bays(RAW, survey.all, lv95, air, roads, [p[3] for p in prepared], tree_out, objects["zebra"], rails, _things,
                                  solid, m_green, m_water, mask_tf, (E0, N0, E1, N1), OE, ON, area, dem, STEP)
parked = (solid > 0) & ~parked
log("parking", len(objects["parking"]), "bays,", sum(b[4] >> 7 & 1 for b in objects["parking"]), "taken")
if by_crown:
    _lots = survey.all["parking"]
    shapely.prepare(_lots)
    pits_ = [q for q in survey.cover["island"] if q.area < 30 and 4 * math.pi * q.area > 0.8 * q.length ** 2]
    tr = trunks(tr, np.array([q in by_crown for q in map(tuple, tr[:, :2])]), roads, objects["zebra"], objects["parking"], pits_,
                lambda e, n: blocked(e, n, solid) | blocked(e, n, m_water > 90) | blocked(e, n, m_ballast > 90) | blocked(e, n, m_road > 90) & ~shapely.contains_xy(_lots, e, n),
                lambda e, n: survey.surface(e, n) - ground(e, n, natural))
    tree_out = written(tr)

# --- write -----------------------------------------------------------------------------
TOPS = [(SETT, sett), (ROAD, unary_union([survey.all["road"], survey.all["parking"]])), (PAVED, survey.all["pavement"]), (ISLAND, survey.all["island"]), (PAVED, boards),
        (BALLAST, survey.all["rail"]), (YARD, area)]


def flat(p):
    return np.column_stack([np.asarray(p)[:, 0] - OE, ON - np.asarray(p)[:, 1]]).round(2).ravel().tolist()


deck_out, slim = [], {}
barriers = unary_union(survey.objects["Mauer"])
for d in decks:
    rest, top = d.full, []
    roofed = unary_union([p[3] for p in prepared if p[4] == 8]).buffer(0.3) if d.kind == "alte" else Polygon()
    rest = rest.difference(roofed)  # planks there, drawn by src/street.ts
    for kind, shape in (*d.more, *TOPS):
        part = rest.intersection(shape)
        rest = rest.difference(shape)
        if kind == ROAD and not d.cars and d.in_core:  # outside, the way before and behind the deck has the asphalt of the survey, too
            kind = PAVED
        tri = strips(part, d)
        if len(tri):
            top.append([kind, flat(tri.reshape(-1, 2))])
    spans = len({round(((p.centroid.x - d.origin[0]) * d.dir[0] + (p.centroid.y - d.origin[1]) * d.dir[1]) / 6) for p in d.piers}) + 1
    edge = unary_union(d.open).buffer(0.8) if d.open else Polygon()
    rim = barriers.intersection(edge).area / max(1, sum(g.length for g in d.open))
    slim[id(d)] = float(np.clip((d.hi - d.lo) / spans / 22, 0.45, 1.4))
    deck_out.append(dict(
        k=d.kind, n=d.name, o=[round(float(d.origin[0] - OE), 2), round(float(ON - d.origin[1]), 2), round(float(d.dir[0]), 5), round(float(-d.dir[1]), 5)],
        s=round(float(d.s0), 2), step=d.STEP, x=round(d.across, 5), h=[round(float(h), 3) for h in d.h], ring=flat(d.full.exterior.coords[:-1]), top=top,
        open=[flat(g.coords) for g in d.open], land=[flat(g.coords) for g in d.land], **(dict(seam=[flat(g.coords) for g in d.seam]) if d.seam else {}), rim=round(float(np.clip(rim, 0.25, 1)), 2),
        thick=slim[id(d)], piers=[flat(p.exterior.coords[:-1]) for p in d.piers],
        roof=[round(float(f((np.array(roofed.exterior.coords) - d.origin) @ d.dir)), 2) for f in (np.min, np.max)] if d.kind == "alte" else None))
for d, out in zip(decks, deck_out):  # the pieces of a bridge in bends are as thick as the thickest of them, stairs stay slim
    out["thick"] = round(slim[id(d)] if d.in_core or d.only or not hasattr(d, "bridge") else max(slim[id(q)] for q in decks if getattr(q, "bridge", None) == d.bridge), 2)
bridge_out = [dict(k=b["kind"], n=b["name"], w=round(b["w"], 2), p=local(b["pts"], b["h"]).ravel().tolist()) for b in bridges]
# --- portals where tracks enter a tunnel ---
mouths = [dict(p=[*local(m["at"][None], np.array([m["h"]])).ravel().tolist()], d=[round(float(m["dir"][0]), 4), round(float(-m["dir"][1]), 4)], w=round(m["half"], 2), top=round(m["top"], 2))
          for m in tracks.mouths(under, lambda e, n: ground(e, n, natural), area)]
for m in mouths:
    log("portal of a railway tunnel", m)
# --- road tunnels: change terrain, roads, decks, solid, trees and objects near their portals only ---
tunnel_out, tree_out, portals = tunnels.add(survey, dem, natural, E0 - OE, ON - N1, STEP, roads, [], deck_out, solid, MASK, tree_out, objects, BASE)
tree_out = bank.finish(tunnel_out, roads, solid, MASK, E0, N1, tree_out, objects)
tree_out = hammer.add(dem, E0 - OE, ON - N1, STEP, roads, deck_out, tunnel_out, solid, MASK, tree_out, objects, BASE)


def open_canopy():
    """
    The Stadthaus stands on pairs of blue columns, the glass set back behind them (src/town-buildings.ts, townHallBase): the strip below the canopy lies open up to
    a quarter of a metre before the glass. The north side has no canopy. The columns stop the bike. Called after trees, racks and benches have found their places.
    """
    se, ne, nw, sw = [np.array((x + OE, ON - z)) for x, z in ((-242, -27.8), (-244, -71.1), (-298.4, -68.6), (-283.7, -25.9))]  # corners of the front edge
    strips, columns = [], []
    # Front from a to b as seen from outside: depth of the strip, metres it goes on past both ends, middles of the pairs of columns.
    for a, b, deep, before_, after, pairs in ((se, ne, 1.75, 3, 3, [0.38 + i * 7.09 for i in range(7)]), (nw, sw, 1.75, 3, 3, [45.16 - 7.1 * (i + 1) for i in range(6)]),
                                              (sw, se, 0.65, 3, 3, [0.4 + i * 6.95 for i in range(6)])):
        r = (b - a) / np.hypot(*(b - a))
        out = np.array((r[1], -r[0]))  # away from the building
        strips.append(Polygon([a - out * deep - r * before_, b - out * deep + r * after, b + out * 4 + r * after, a + out * 4 - r * before_]))
        columns += [a + r * (m + side) - out * 0.24 for m in pairs for side in (-0.29, 0.29)]
    solid[rasterize(strips, out_shape=solid.shape, transform=mask_tf, default_value=1, dtype="uint8") > 0] = 0
    for e, n in columns:  # one cell each, so that a bike fits between them and the glass
        solid[int((N1 - n) / MASK), int((e - E0) / MASK)] = 1


open_canopy()
log("tunnels", [(t["n"], t["s"][-1]) for t in tunnel_out])

# --- kerbs -----------------------------------------------------------------------------
def drawn(e, n):
    """Height of a kerb: on the ground as src/ground.ts draws it, in triangles, or on the deck it belongs to."""
    e, n = np.asarray(e, float), np.asarray(n, float)
    x, y = (e - E0) / STEP - 0.5, (N1 - n) / STEP - 0.5
    i, j = np.floor(y).astype(int).clip(0, rows - 2), np.floor(x).astype(int).clip(0, cols - 2)
    fy, fx = y - i, x - j
    a, b, c, d = dem[i, j], dem[i + 1, j], dem[i, j + 1], dem[i + 1, j + 1]
    h = np.where(fx + fy <= 1, a + (c - a) * fx + (b - a) * fy, d + (b - d) * (1 - fx) + (c - d) * (1 - fy))
    for deck in decks_at(MultiPoint(np.column_stack([e, n]))):
        level, on = deck.height(e, n), shapely.contains_xy(deck.full, e, n)
        inside = shapely.contains_xy(deck.shape, e, n)
        if deck.kind == "rail":  # the survey shows the street below there, except beside a street on top
            on &= shapely.contains_xy(on_rails, e, n)
        on &= inside | (np.abs(ground(e, n, natural) - level) < 1.5)  # past its end only where the land is as high
        h[on] = level[on]
    return tunnels.on_pads(tunnel_out, e - OE, ON - n, h)


on_rails = unary_union([LineString(r["p"]).buffer(float(np.median(r["w"])) / 2 + 3) for r in streets if r["t"]["highway"] in CARS
                        and any(d.kind == "rail" and LineString(r["p"]).intersects(d.shape) and above_street(d, r) for d in decks_at(LineString(r["p"])))])


drives = unary_union([survey.all["road"], survey.all["parking"]])
beside = drives.buffer(0.04)
shapely.prepare(beside)
beds = [g for g in survey.cover["green"] if g.area < 500 and beside.intersects(g)]
beds = [g for g in beds if g.boundary.intersection(shapely.clip_by_rect(beside, *g.buffer(1).bounds)).length > 0.8 * g.length]  # planted islands
raised = unary_union([survey.all["pavement"], survey.all["island"], *beds]).difference(cobbles)  # the lanes of the old town are level
rims = unary_union([g for d in decks for g in d.open]).buffer(0.3)  # the edge of a deck is no kerb
rims = rims.union(tunnels.unflip(portals))  # nor is a wall at a tunnel
if WHOLE:
    seam = core_box.buffer(-6, join_style="mitre")  # those of the core are ready; its own end 2 m further out
    rims = rims.union(seam)
edges = borders(shapely.clip_by_rect(drives, E0 + 4, N0 + 4, E1 - 4, N1 - 4), raised)
edges = [np.array(g.coords) for c in edges for q in [LineString(c).difference(rims)] for g in getattr(q, "geoms", [q]) if g.length > 0.8]
low = lowered(edges, streets, stripes, FOOT, unary_union([survey.all["island"], *beds]))
kerb = [k for k in kerbs(edges, low, drawn, seam.boundary if WHOLE else None) if k[:, 3].max() > 0.02]
steep = [np.abs(np.diff(k[:, 2])) > 0.25 + 0.5 * np.hypot(*np.diff(k[:, :2], axis=0).T) for k in kerb]  # up a wall: there is none
kerb = [q for k, s in zip(kerb, steep) for q in np.split(k, np.flatnonzero(s) + 1) if len(q) > 1]
if options.state:
    with open(options.state, "wb") as f:
        pickle.dump(dict(houses=[p[0] for p in prepared], house_dem=house_dem, dem=levelled, rails=tracks.state(), trees=tr, kerb=kerb,
                         streets=[{k: r[k] for k in ("k", "p", "w", "island")} for r in streets]), f)
    sys.exit()
if WHOLE:
    kerb = until(before["kerb"], seam, drawn, 24) + kerb
kerb_out = np.concatenate([np.column_stack([(k[:, 0] - OE) * 32, (ON - k[:, 1]) * 32, (k[:, 2] - BASE) * 100, k[:, 3] * 1000 + 1000 * (np.arange(len(k)) == 0)]) for k in kerb])
log("kerbs", len(kerb), "lines", round(sum(np.hypot(*np.diff(k[:, :2], axis=0).T).sum() for k in kerb) / 1000, 1), "km", len(kerb_out), "points", len(stripes), "zebras")

gone = [bid for bid, p in enumerate(prepared) if hammer.standing(p[3].centroid.x - OE, ON - p[3].centroid.y)]  # their numbers stay, or all shutters would change
stay, stay_roof = ~np.isin(wall_ids, gone), ~np.isin(roof_ids, gone)
wall_pos, wall_info, info_q, wall_ids, roof_pos, roof_ids = wall_pos[stay], wall_info[stay], info_q[stay], wall_ids[stay], roof_pos[stay_roof], roof_ids[stay_roof]
head = dict(base=BASE, step=STEP, mask=MASK, back=dict(x0=2628000 - OE, z0=ON - 1251000, n=int(back["height"].shape[0]), step=40),
            roads=roads, rails=rails, bridges=bridge_out, decks=deck_out, tunnels=tunnel_out, **(dict(mouths=mouths) if mouths else {}), finds=finds, castle=[round(castle[0] - OE), round(ON - castle[1])],
            box=[E0 - OE, ON - N1, E1 - OE, ON - N0])
squares = None
if WHOLE:
    corners = [(i, j) for j in range((ON - N1) // tiles.TILE, -((N0 - ON) // tiles.TILE)) for i in range((E0 - OE) // tiles.TILE, -((OE - E1) // tiles.TILE))]
    squares = [(i, j) for i, j in corners if area.intersects(box(OE + i * tiles.TILE, ON - (j + 1) * tiles.TILE, OE + (i + 1) * tiles.TILE, ON - j * tiles.TILE))]
    solid[rasterize([area], out_shape=solid.shape, transform=mask_tf, fill=0, default_value=1, dtype="uint8") == 0] = 1  # nothing is built there, so nobody goes there
# Ballast does not lie on a slope: the survey counts the banks of the railway to its bed, but they are green, except close to the tracks (a pit beside a platform).
r, c = np.nonzero(m_ballast)
if len(r):
    gy, gx = np.gradient(dem.astype(np.float32), STEP)
    y, x = (np.clip(((q + 0.5) * MASK - STEP / 2) / STEP, 0, n - 1.001).astype(np.float32) for q, n in zip((r, c), dem.shape))
    i, j = y.astype(int), x.astype(int)
    u, v = y - i, x - j
    gy, gx = ((g[i, j] * (1 - v) + g[i, j + 1] * v) * (1 - u) + (g[i + 1, j] * (1 - v) + g[i + 1, j + 1] * v) * u for g in (gy, gx))
    up = 1 / np.sqrt(1 + gx ** 2 + gy ** 2)
    t = np.clip((up - 0.9) / 0.075, 0, 1)
    beds = cover([unary_union([LineString([(OE + x, ON - z) for x, _, z in np.reshape(q["p"], (-1, 3))]).buffer(2.6) for q in rails])])
    bank = m_ballast[r, c] * (1 - t * t * (3 - 2 * t)) * (1 - beds[r, c] / 255.0)
    m_green[r, c] = np.maximum(m_green[r, c], bank)
    m_ballast[r, c] -= bank.astype(np.uint8)
    log("banks of the railway in green", round(float(bank.sum()) / 255 * MASK ** 2), "m2 of", round(float(len(r)) * MASK ** 2))
air, m_road, m_paved, m_green = quarter.ground(cover, air, E0 - OE, ON - N1, STEP, MASK, m_road, m_paved, m_green)
tiles.write(OUT, head, height=((dem - BASE) * 100).round().astype("<u2"), solid=solid, parked=parked, masks=[m_road, m_paved, m_green, m_ballast, m_sett, m_water],
            aerial=np.moveaxis(air, 0, 2).astype(np.uint8), buildings=meta, owner=stands_on, walls=q3(wall_pos), wall_info=info_q,
            wall_id=wall_ids, wall_party=wall_info[:, 4] > 0, roofs=q3(roof_pos), roof_id=roof_ids, trees=tree_out[:, :4], planted=tree_out[:, 4],
            kerb=kerb_out.round().astype(int),  # x and z in 1/32 m, height in cm above BASE, lift in mm; 1000 more starts a new line
            objects=objects, signs=signs, tiles=squares,
            arrays={"backHeight": back["height"].round().astype("<u2"), "backColor": np.moveaxis(suedwest.hills(back["color"], head["back"]["x0"], head["back"]["z0"], head["back"]["step"]), 0, 2)})
town_map.add(OUT)
log("written")
