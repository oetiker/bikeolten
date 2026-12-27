"""Turn the raw geodata into the compact files the game loads (public/world/).

World axes: x = east, y = up, z = south, in metres from ORIGIN (LV95).
"""
import gzip
import json
import math
import multiprocessing
import os
import sys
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
from centre import centre, nearest, normals, points, section, spans  # noqa: E402
from kerbs import borders, kerbs  # noqa: E402
from survey import BALLAST, ISLAND, PAVED, ROAD, SETT, YARD, Deck, Survey, strips  # noqa: E402
from swissbuildings import RAW, read_layer  # noqa: E402
import tunnels  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.dirname(RAW)), "public", "world")
E0, E1, N0, N1 = 2634344, 2635984, 1243684, 1245228  # LV95 metres, multiples of 4
OE, ON = 2635200, 1244500
STEP = 2
MASK = 0.5
FINE = 4  # subsamples per mask pixel and direction: the game finds an edge between two pixels to a few centimetres
lv95 = Transformer.from_crs(4326, 2056, always_xy=True)
rng = np.random.default_rng(4600)
t0 = time.time()


def log(*a):
    print(f"[{time.time() - t0:5.1f}s]", *a, flush=True)


# --- terrain -----------------------------------------------------------------
def mosaic(kind, bands):
    full = np.zeros((bands, 1500, 1000), np.float32)
    for e in (2634, 2635):
        for n in (1243, 1244, 1245):
            folder = os.path.join(RAW, f"{kind}-{e}-{n}")
            with rasterio.open(os.path.join(folder, next(f for f in os.listdir(folder) if f.endswith(".tif")))) as r:
                full[:, (1245 - n) * 500:(1246 - n) * 500, (e - 2634) * 500:(e - 2633) * 500] = r.read(list(range(1, bands + 1)))
    r0, c0 = (1246000 - N1) // 2, (E0 - 2634000) // 2
    return full[:, r0:r0 + (N1 - N0) // 2, c0:c0 + (E1 - E0) // 2]


dem = mosaic("terrain", 1)[0]
natural = dem.copy()  # as surveyed, before streets and bridge ends are levelled
air = mosaic("image", 3)
rows, cols = dem.shape
log("terrain", dem.shape, dem.min(), dem.max())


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
    e, n = lv95.transform([p["lon"] for p in pts], [p["lat"] for p in pts])
    return np.column_stack([e, n])


nodes, ways = [], []
for el in load("osm.json"):
    if el["type"] == "node":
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
area = box(E0, N0, E1, N1)
log("osm", len(nodes), "nodes", len(ways), "ways")


survey = Survey(RAW, (E0, N0, E1, N1))
log("survey", {k: len(v) for k, v in survey.cover.items()})


def poly(c):
    p = Polygon(c) if len(c) > 3 else None
    return p if p is None or p.is_valid else p.buffer(0)


def closed(c):
    return len(c) > 3 and np.allclose(c[0], c[-1])


ponds = unary_union([poly(c) for t, c, _ in ways if (t.get("natural") == "water" or t.get("leisure") == "swimming_pool") and closed(c)])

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
    return [(t, densify(line, 1.0), width(t), closed(c)) for t, c, _ in ways if t.get("highway") in ROAD_WIDTH and not under(t) for line in clip_lines(c)]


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
    best, value, reach = np.full(dem.shape, np.inf), dem.copy(), np.zeros(dem.shape)
    ci, cj = ((N1 - pts[:, 1]) / STEP).astype(int), ((pts[:, 0] - E0) / STEP).astype(int)
    for di in range(-4, 5):
        for dj in range(-4, 5):
            i, j = ci + di, cj + dj
            ok = (i >= 0) & (j >= 0) & (i < rows) & (j < cols)
            d = np.hypot(E0 + (j + 0.5) * STEP - pts[:, 0], N1 - (i + 0.5) * STEP - pts[:, 1])
            for k in np.array_split(np.flatnonzero(ok), 1):
                order = k[np.argsort(-d[k])]  # nearest last, so it wins the assignment
                tmp = np.full(dem.shape, np.inf)
                tmp[i[order], j[order]] = d[order]
                val, wid = np.zeros(dem.shape), np.zeros(dem.shape)
                val[i[order], j[order]], wid[i[order], j[order]] = hs[order], half[order]
                nearer = tmp < best
                best[nearer], value[nearer], reach[nearer] = tmp[nearer], val[nearer], wid[nearer]
    weight = np.clip(1 - (best - reach) / 2.5, 0, 1)
    weight[~np.isfinite(best)] = 0
    ce, cn = np.meshgrid(E0 + (np.arange(cols) + 0.5) * STEP, N1 - (np.arange(rows) + 0.5) * STEP)
    weight[shapely.contains_xy(water, ce, cn)] = 0
    return (dem * (1 - weight) + value * weight).astype(np.float32)


# --- bridges and lines with heights ---------------------------------------------
def densify(line, step=4.0):
    n = max(1, int(math.ceil(line.length / step)))
    return np.array([line.interpolate(i / n, normalized=True).coords[0] for i in range(n + 1)])


def clip_lines(c):
    g = LineString(c).intersection(area)
    return [x for x in getattr(g, "geoms", [g]) if x.geom_type == "LineString" and x.length > 2]


# The old covered bridge: its roof hides the deck in the surface model, and its carriageway is not tagged as a bridge.
alte = next(poly(c) for t, c, _ in ways if t.get("name") == "Alte Brücke" and t.get("man_made") == "bridge")


def old_bridges():
    """Ways tagged as bridges, by kind and name."""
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
    out = []
    for shape in survey.objects["Bruecke_Passerelle"]:
        if shape.area < 25 or not area.buffer(-3).contains(shape):
            continue
        rail = survey.all["rail"].intersection(shape).area > shape.area / 2
        kind = "alte" if alte.buffer(2).contains(shape.centroid) else "rail" if rail else "road"
        on = [(tagged, t, line.intersection(shape)) for k, tagged, t, line in lines if (k == "rail") == rail and line.intersects(shape) and (tagged or not under(t))]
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
            log("no deck for a bridge at", round(shape.centroid.x - OE), round(ON - shape.centroid.y), round(shape.area), "m2")
            continue
        deck.cars = any(t.get("highway") in CARS for _, t, _ in on)
        deck.piers = [p for p in survey.objects["Pfeiler"] if p.intersects(shape)]
        if kind != "alte":  # abutments reach out sideways, and only their part below the deck is drawn
            deck.piers = [g for p in deck.piers for q in [p.intersection(shape.buffer(0.1))] for g in getattr(q, "geoms", [q]) if g.geom_type == "Polygon" and g.area > 0.3]
        out.append(deck)
    return out


decks = find_decks()
for d in decks:
    log("deck", d.kind, d.name, round(d.shape.area), "m2,", round(d.hi - d.lo), "m, heights", np.round([d.height(*(d.origin + d.dir * s)) for s in (d.lo, 0, d.hi)], 1),
        "from the ends" if d.guessed else "measured", "land", [round(g.length) for g in d.land], "open", [round(g.length) for g in d.open], "piers", len(d.piers))
for t, c, _ in ways:
    if "highway" in t and under(t):
        line = LineString(c)
        for d in decks:
            below = line.intersection(d.shape)
            if below.length > 0.55 * line.length:
                p = densify(max(getattr(below, "geoms", [below]), key=lambda g: g.length), 1)
                if (d.height(p[:, 0], p[:, 1]) - ground(p[:, 0], p[:, 1], natural)).min() > 3:
                    opened.add(id(t))
                    log("open below a bridge:", t["highway"], t.get("name", ""), round(line.length), "m")


def settle(dem):
    """Bring the terrain to the level of a deck all along its ends, and keep it below the deck elsewhere."""
    ce, cn = np.meshgrid(E0 + (np.arange(cols) + 0.5) * STEP, N1 - (np.arange(rows) + 0.5) * STEP)
    dem = dem.copy()
    for d in decks:
        x0, y0, x1, y1 = d.shape.buffer(9).bounds
        i, j = np.nonzero((ce > x0) & (ce < x1) & (cn > y0) & (cn < y1))
        pts = shapely.points(ce[i, j], cn[i, j])
        inside = shapely.contains(d.shape, pts)
        dem[i[inside], j[inside]] = np.minimum(dem[i[inside], j[inside]], d.height(ce[i, j], cn[i, j])[inside] - 0.06)
        if d.ends.is_empty:
            continue
        gap = shapely.distance(d.ends, pts)
        near = ~inside & (gap < 8) & (gap < shapely.distance(unary_union(d.open), pts) + 1e-6 if d.open else True)
        for g, pt, r, c in zip(gap[near], pts[near], i[near], j[near]):
            q = d.ends.interpolate(d.ends.project(pt)) if d.ends.geom_type == "LineString" else shapely.ops.nearest_points(d.ends, pt)[0]
            w = 1 - max(0.0, g - 3) / 5
            dem[r, c] += (float(d.height(q.x, q.y)) - 0.03 - dem[r, c]) * w * w * (3 - 2 * w)
    return dem


def above_street(d, r):
    """Whether a street of the game runs over a deck. Rail decks carry streets for cars too, tagged as a bridge or not."""
    return d.carries(LineString(r["c"]), r["t"].get("bridge") not in (None, "no")) and (d.kind != "rail" or r["t"]["highway"] in CARS)


def ramped(dem):
    """Fill the terrain up to the ramps, and dig out the paths below a deck: beside a wall the coarse terrain is a slope."""
    dem = dem.copy()
    ce, cn = np.meshgrid(E0 + (np.arange(cols) + 0.5) * STEP, N1 - (np.arange(rows) + 0.5) * STEP)

    def near(shape, reach):
        x0, y0, x1, y1 = shape.buffer(reach).bounds
        i, j = np.nonzero((ce > x0) & (ce < x1) & (cn > y0) & (cn < y1))
        return i, j, shapely.points(ce[i, j], cn[i, j])

    for d in decks:
        if d.name in RAMPS:
            _, h, long = RAMPS[d.name]
            ways_on = unary_union([LineString(r["p"]) for r in streets if r["t"].get("name") == d.name])
            way = ways_on.intersection(d.shape.buffer(long)).difference(d.shape.buffer(-1))
            way = min(getattr(way, "geoms", [way]), key=lambda g: abs(float(np.median(ground(*np.array(g.coords).T, natural))) - h))
            i, j, pts = near(way, 6)
            w = np.clip((5.2 - shapely.distance(way, pts)) / 2.6, 0, 1)
            fill = (h - 0.03 - dem[i, j]) * w * ~shapely.contains(d.shape, pts)
            dem[i, j] += np.maximum(fill, 0)
        for r in streets:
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
    ce, cn = np.meshgrid(E0 + (np.arange(cols) + 0.5) * STEP, N1 - (np.arange(rows) + 0.5) * STEP)
    for d in decks:
        beside = [LineString(r["p"]).buffer(float(np.median(r["w"])) / 2 + 0.7) for r in streets if r["t"]["highway"] in CARS and LineString(r["p"]).distance(d.shape) < 8 and not (LineString(r["c"]).distance(d.ends) < 3 and above_street(d, r))]
        inside = shapely.contains_xy(unary_union([d.shape.buffer(0.5), unary_union(beside).intersection(d.shape.buffer(10))]), ce, cn)
        heap = inside & (dem > natural + 0.3) & (natural < d.height(ce, cn) - 2.5)
        dem = np.where(heap, natural, dem)
    return dem.astype(np.float32)


def at_houses(dem):
    """Along the walls the ground keeps the level the houses were built on, or doors would be buried and feet hang in the air."""
    ce, cn = np.meshgrid(E0 + (np.arange(cols) + 0.5) * STEP, N1 - (np.arange(rows) + 0.5) * STEP)
    i, j = np.nonzero((np.abs(dem - house_dem) > 0.15) & (rasterize([f.buffer(4.5) for f in footprints], out_shape=dem.shape, transform=from_origin(E0, N1, STEP, STEP), all_touched=True) > 0))
    pts, houses = shapely.points(ce[i, j], cn[i, j]), shapely.STRtree(footprints)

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
    w[shapely.contains_xy(unary_union([water, cars]), ce[i, j], cn[i, j]) | ramp] = 0
    out = dem.copy()
    out[i, j] += (house_dem[i, j] - dem[i, j]) * w
    return out


def flooded(d):
    """The water below a deck, where the survey only sees the deck: from bank to bank, but not over the paths along it."""
    river = survey.all["water"].intersection(d.shape.buffer(14, join_style="mitre"))
    if river.is_empty or d.shape.distance(river) >= 1:
        return Polygon()
    dry = [LineString(r["p"]).buffer(width(r["t"]) / 2 + 0.5) for r in streets if LineString(r["p"]).intersects(d.shape) and not above_street(d, r)]
    wet = river.convex_hull.intersection(d.shape).difference(unary_union(dry))
    parts = list(getattr(wet, "geoms", [wet]))
    return unary_union([g for g in parts if g.area > 0.2 * max(q.area for q in parts)])  # not the strip behind a path


# --- buildings: outlines and what they block; the streets must not be moved into them ---
old_town = Polygon([lv95.transform(x, y) for y, x in
                    [(47.35085, 7.9018), (47.35095, 7.9046), (47.3502, 7.90535), (47.3492, 7.9048), (47.3490, 7.9030), (47.3496, 7.9015)]])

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
for key, (attr, tris) in walls.items():
    wall = np.concatenate(tris) if tris else np.zeros((0, 3, 3))
    roof = np.concatenate(roofs[key]) if key in roofs else np.zeros((0, 3, 3))
    both = np.concatenate([wall, roof])
    xy = both[..., :2]
    if xy[..., 0].min() < E0 or xy[..., 0].max() > E1 or xy[..., 1].min() < N0 or xy[..., 1].max() > N1:
        continue
    flat = roof if len(roof) else wall
    d1, d2 = flat[:, 1, :2] - flat[:, 0, :2], flat[:, 2, :2] - flat[:, 0, :2]
    a2 = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
    keep = flat[np.abs(a2) > 0.02][:, [0, 1, 2, 0], :2]
    foot = shapely.union_all(shapely.buffer(shapely.polygons(keep), 0.02)) if len(keep) else Polygon()
    if foot.is_empty:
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
    elif kind == "apartments" or height > 13 or foot.area > 320:
        style = 2
    else:
        style = 0
    footprints.append(foot)
    prepared.append((key, wall, roof, foot, style, height))

blocking = [f.buffer(-0.15) for f, p in zip(footprints, prepared) if p[4] not in (8, 9)]
solid = rasterize([f for f in blocking if not f.is_empty], out_shape=solid.shape, transform=mask_tf, default_value=1, dtype="uint8")
inside = solid.copy()  # before carving, used to detect party walls
passages = [LineString(c).buffer(max(1.4, width(t) / 2 - 0.4)) for t, c, _ in ways if t.get("highway") in ROAD_WIDTH
            and (t.get("tunnel") == "building_passage" or t.get("covered") in ("yes", "arcade")) and not closed(c)]
# A mapped street is always rideable, even where a building outline overlaps it.
passages += [LineString(c).buffer(1.0) for t, c, _ in ways if t.get("highway") in ROAD_WIDTH and t["highway"] != "steps" and not under(t)]
if passages:
    solid[rasterize(passages, out_shape=solid.shape, transform=mask_tf, default_value=1, dtype="uint8") > 0] = 0


def blocked(e, n, grid):
    i = np.clip(((N1 - np.asarray(n)) / MASK).astype(int), 0, grid.shape[0] - 1)
    j = np.clip(((np.asarray(e) - E0) / MASK).astype(int), 0, grid.shape[1] - 1)
    return grid[i, j] > 0


# --- streets moved into the surveyed shapes ---
fine = from_origin(E0, N1, MASK / FINE, MASK / FINE)
shape2 = (int((N1 - N0) / MASK * FINE), int((E1 - E0) / MASK * FINE))
CODES = {kind: k + 1 for k, kind in enumerate(("house", "green", "yard", "rail", "parking", "pavement", "island", "road"))}
ground_kind = rasterize([(shape, code) for kind, code in CODES.items() for shape in survey.cover[kind]], out_shape=shape2, transform=fine, fill=0, dtype="uint8")


def kinds(e, n):
    """What the survey calls the ground at a point (CODES, 0 for anything else)."""
    return ground_kind[((N1 - np.asarray(n)) / MASK * FINE).astype(int).clip(0, shape2[0] - 1), ((np.asarray(e) - E0) / MASK * FINE).astype(int).clip(0, shape2[1] - 1)]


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
for t, c, _ in ways:
    if t.get("highway") in ROAD_WIDTH and not under(t) and t.get("area") != "yes" and not (closed(c) and t["highway"] == "pedestrian"):
        for line in clip_lines(c):
            streets.append(dict(t=t, c=c, p=points(line), raw=points(line), foot=t["highway"] in FOOT, yard=t["highway"] == "service", usual=width(t),
                                oneway=t.get("oneway") == "yes" or t.get("junction") == "roundabout"))
log("lines moved into the survey", centre(streets, kinds, CODES, pinned, tight))
ends_at = defaultdict(int)
for r in streets:
    for q in r["p"].round(1).tolist():
        ends_at[tuple(q)] += 1
for r in streets:  # sharp corners of footways right at a wall: nobody walks into the corner
    p = r["p"]
    for k in range(1, len(p) - 1) if r["foot"] else ():
        a, b = p[k] - p[k - 1], p[k + 1] - p[k]
        if a @ b < 0.5 * np.hypot(*a) * np.hypot(*b) and ends_at[tuple(p[k].round(1).tolist())] == 1:
            if np.any([blocked(p[k][0] + x, p[k][1] + y, solid) for x, y in ((1.1, 0), (-1.1, 0), (0, 1.1), (0, -1.1))]):
                p[k] += 0.25 * ((p[k - 1] + p[k + 1]) / 2 - p[k])


def finer(r):
    """A street's line at about 1 m, with the widths there."""
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(r["p"], axis=0).T))]
    at = np.linspace(0, s[-1], max(2, int(np.ceil(s[-1])) + 1))
    return np.column_stack([np.interp(at, s, r["p"][:, k]) for k in (0, 1)]), np.interp(at, s, r["w"])


water = unary_union([survey.all["water"], ponds.difference(survey.all["house"])] + [flooded(d) for d in decks]).intersection(area)
def on_ground(r):
    """A street without the points on a rail deck: the ground there belongs to the street below."""
    p, w = finer(r)
    over = [d.shape for d in decks if d.kind == "rail" and LineString(r["p"]).intersects(d.shape) and above_street(d, r)]
    off = ~shapely.contains_xy(unary_union(over), *p.T) if over else np.ones(len(p), bool)
    return p[off], w[off]


dem = clear_below(at_houses(ramped(settle(level_streets(natural, water, [(r["t"], *on_ground(r), LineString(r["p"]).is_ring) for r in streets], [(r["t"], r["p"], float(np.median(r["w"]))) for r in streets])))))
log("streets levelled")
bridges = []
for kind, line, w, name in old_bridges():
    if not any(line.intersection(d.shape).length > 0.25 * line.length for d in decks):
        bridges.append(add_bridge(dem, kind, line, w, name))
for b in bridges:
    b["poly"] = b["line"].buffer(b["w"] / 2 + 0.3, cap_style="flat")
log("bridges", len(bridges), [(b["name"], round(b["line"].length), round(float(b["h"][0]), 1), round(float(b["h"][-1]), 1))
                             for b in bridges if b["name"]])


def lift(pts, kind, line=None, tagged=True, over_rail=False):
    """Heights along a line: the bridge deck where the line runs over one, terrain elsewhere."""
    h = ground(pts[:, 0], pts[:, 1])
    for d in decks:
        if ((d.kind == "rail") == (kind == "rail") or over_rail) and (line is None or (line.intersects(d.shape) and d.carries(line, tagged))):
            on = shapely.contains_xy(d.full, pts[:, 0], pts[:, 1])
            h[on] = d.height(pts[on, 0], pts[on, 1])
        elif kind != "rail" and (d.kind != "rail" or over_rail) and line is not None and line.intersection(d.shape).length < 2:  # a street that begins at the end of the deck
            on = shapely.contains_xy(d.full, pts[:, 0], pts[:, 1]) & (shapely.distance(d.ends, shapely.points(pts)) < 2.7)
            h[on] = d.height(pts[on, 0], pts[on, 1])
    if not tagged:
        return h
    for b in bridges:
        if (b["kind"] == "rail") != (kind == "rail"):
            continue
        inside = shapely.contains_xy(b["poly"], pts[:, 0], pts[:, 1])
        for i in np.flatnonzero(inside):
            s = b["line"].project(Point(pts[i])) / b["line"].length
            h[i] = max(h[i], b["h"][0] + (b["h"][-1] - b["h"][0]) * s)
    return h


def local(pts, h):
    return np.column_stack([pts[:, 0] - OE, h, ON - pts[:, 1]]).round(2)


roads, rails = [], []
for r in streets:
    t, on_bridge = r["t"], r["t"].get("bridge") not in (None, "no")
    h = lift(r["p"], "road", LineString(r["c"]), on_bridge, t["highway"] in CARS)
    gaps = [[int(a), int(b)] for a, b in np.flatnonzero(np.diff(np.r_[0, r["island"], 0])).reshape(-1, 2)]
    roads.append(dict(k=t["highway"], n=t.get("name", ""), w=round(float(np.percentile(r["w"], 35)), 1), o=1 if t.get("oneway") == "yes" else 0,
                      b=int(on_bridge), l=int(t["lanes"]) if t.get("lanes", "").isdigit() else 0,
                      c=int("lane" in (t.get("cycleway"), t.get("cycleway:both"), t.get("cycleway:right"))),
                      p=local(r["p"], h).ravel().tolist(), wide=[round(float(w), 1) for w in r["w"]], **(dict(gaps=gaps) if gaps else {})))
for t, c, _ in ways:
    if t.get("railway") == "rail" and not under(t):
        for line in clip_lines(c):
            pts = densify(line, 6)
            rails.append(dict(m=int(t.get("service") is None), p=local(pts, lift(pts, "rail", LineString(c))).ravel().tolist()))
log("roads", len(roads), "rails", len(rails))


# --- ground masks ----------------------------------------------------------------


def cover(geoms):
    """Antialiased coverage of the shapes, 0..255 per mask pixel."""
    geoms = [g for g in geoms if g is not None and not g.is_empty]
    if not geoms:
        return np.zeros((shape2[0] // FINE, shape2[1] // FINE), np.uint8)
    a = rasterize(geoms, out_shape=shape2, transform=fine, fill=0, default_value=1, dtype="uint8")
    return (a.reshape(shape2[0] // FINE, FINE, shape2[1] // FINE, FINE).sum((1, 3), dtype=np.uint16) * (255 / FINE ** 2)).astype(np.uint8)


def below(d):
    """What lies under a deck, where the survey only sees the deck: the water between the banks, and streets."""
    wet, road, path = flooded(d), [], []
    for t, c, _ in ways:
        line = LineString(c)
        if t.get("highway") in ROAD_WIDTH and not under(t) and line.intersects(d.shape) and not d.carries(line, t.get("bridge") not in (None, "no")):
            (road if t["highway"] in CARS + ("service",) else path).append(line.buffer(width(t) / 2).intersection(d.shape))
    return wet, unary_union(road), d.shape.difference(wet) if road else unary_union(path)


hard = unary_union([survey.all[k] for k in ("road", "parking", "pavement", "island", "yard", "rail")])
paths, bare, sett, green, forest = [], [], [], [], []
moved = defaultdict(list)  # by way: its moved lines, which are what people walk along
for r in streets:
    moved[id(r["c"])].append(LineString(r["p"]))
bridge_union = unary_union([b["poly"] for b in bridges if b["line"].length > 12] + [d.full for d in decks])
for t, c, _ in ways:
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
        paths.append(poly(c) if ring else LineString(c).buffer(2))
    elif ring and (t.get("landuse") == "forest" or t.get("natural") == "wood"):
        forest.append(poly(c))
        green.append(poly(c))
    elif ring and (t.get("landuse") in ("grass", "meadow", "village_green", "allotments", "flowerbed", "farmland", "cemetery")
                   or t.get("leisure") in ("park", "garden", "pitch", "playground") or t.get("natural") in ("scrub", "grassland")):
        green.append(poly(c))
forest = unary_union([f for f in forest if f is not None]) if forest else Polygon()
# The old town lanes are cobbled from wall to wall; elsewhere the cobbles end where the survey ends the street.
# Sideways only: past the end of a lane the asphalt of the next street begins.
lanes = [line.buffer(width(r["t"]) / 2 + 5, cap_style="flat") for r in streets for line in moved[id(r["c"])]
         if r["t"].get("surface") == "sett" or (r["t"]["highway"] == "pedestrian" and r["t"].get("surface") != "asphalt")]
cobbles = unary_union([f for f in sett if f is not None] + lanes).intersection(old_town)
asphalt = unary_union([line.buffer(max(r["usual"], float(np.median(r["w"]))) / 2 + 1, cap_style="flat") for r in streets if r["t"]["highway"] in CARS and r["t"].get("surface") != "sett" for line in moved[id(r["c"])]])
sett = unary_union([cobbles, unary_union([f for f in sett if f is not None]).buffer(2).difference(asphalt).intersection(survey.all["road"])])

# Everything that looks green from the air is green, unless the survey knows that it is paved.
r, g, b = air
lush = np.clip((2 * g - r - b) / 24 + 0.15, 0, 1) * 255
k = int(STEP / MASK)
lush = np.repeat(np.repeat(lush, k, 0), k, 1).astype(np.uint8)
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
paved = unary_union([survey.all["pavement"]] + [s for s, grass in islands if not grass] + [p for p in paths if p is not None]).difference(unary_union([deck_union, road, water]))
yard = unary_union([survey.all["yard"], survey.all["house"].buffer(0.3), *bare]).difference(deck_union)
rail = survey.all["rail"].difference(unary_union([deck_union] + [p for p in paths if p is not None]))
m_road, m_paved = cover([road] + [x[1] for x in lower]), cover([paved] + [x[2].difference(x[1]) for x in lower])
m_ballast, m_sett, m_water = cover([rail]), cover([sett.difference(deck_union)]), cover([water])
m_hard = np.maximum.reduce([cover([yard]), m_road, m_paved, m_ballast, m_sett, cover([x[0] for x in lower])])
m_green = np.minimum(np.maximum(cover(green + [survey.all["green"], survey.all["forest"], grass_island]), np.where(cover([hard]) > 0, 0, lush)), 255 - m_hard)
log("masks", m_road.shape)


def write_image(name, bands, **options):
    bands = np.stack(bands).astype(np.uint8)
    driver = "PNG" if name.endswith(".png") else "JPEG"
    path = os.path.join(OUT, name)
    with rasterio.open(path, "w", driver=driver, width=bands.shape[2], height=bands.shape[1], count=len(bands), dtype="uint8", **options) as d:
        d.write(bands)
    if os.path.exists(path + ".aux.xml"):
        os.replace(path + ".aux.xml", os.path.join(RAW, name + ".aux.xml"))


os.makedirs(OUT, exist_ok=True)
write_image("ground-a.png", [m_road, m_paved, m_green], zlevel=6)
write_image("ground-b.png", [m_ballast, m_sett, m_water], zlevel=6)
write_image("aerial.jpg", list(air), quality=85)

# --- fronts ----------------------------------------------------------------------
REACH = np.array([0.9, 1.7, 2.6])


def skyline(u, z, at):
    """Top edge of a triangulated wall at one position along it."""
    best = -np.inf
    for i, j in ((0, 1), (1, 2), (2, 0)):
        a, b = u[:, i], u[:, j]
        hit = (np.minimum(a, b) <= at) & (np.maximum(a, b) >= at) & (a != b)
        if hit.any():
            best = max(best, (z[hit, i] + (at - a[hit]) / (b[hit] - a[hit]) * (z[hit, j] - z[hit, i])).max())
    return best if np.isfinite(best) else float(z.max())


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
MODERN = [0xD5D2CA, 0xC4C2BC, 0xE6E3DB, 0xB9B4AA, 0xCFC4B2, 0xA9ABAA]
# Real fronts, read by eye from street photos: colours, storeys, metres per window axis, window width, ground floor.
GROUND = ["windows", "shop", "arches"]
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "facades.json")) as f:
    observed = json.load(f)


def hexa(c):
    return int(c[1:], 16) if c else -1


def look(real):
    return [real["storeys"], real["bay"], real["window"], GROUND.index(real["ground"]),
            hexa(real.get("shutter")), hexa(real["frame"]), hexa(real.get("base"))]


def solid_front(real):
    """What src/facade.ts needs to build a front as real geometry; only for entries with "detail": true."""
    out = {name: hexa(real[name]) for name in ("joinery", "door", "soffit") if name in real}
    out |= {name: real[name] for name in ("height", "plan", "rail") if name in real}
    if "parts" in real:
        # Several houses behind one wall, from left to right as seen from the street.
        rest = {k: v for k, v in real.items() if k not in ("parts", "fronts")}
        out["parts"] = [[p["metres"], hexa(both["wall"]), look(both) + [solid_front(both)]]
                        for p in real["parts"] for both in [{**rest, **p}]]
    return out


def describe(entry, real):
    entry = [hexa(real["wall"]), *entry[1:4]]
    if "storeys" in real:
        entry.append(look(real) + ([solid_front(real)] if real.get("detail") else []))
    return entry


wall_pos, wall_info, roof_pos, meta, extra = [], [], [], [], []
# faces_out: every wall face, for tools that match street photos to buildings
jobs = [(p[0], bid, p[1]) for bid, p in enumerate(prepared) if p[4] != 8 and len(p[1])]
with multiprocessing.get_context("fork").Pool(4) as pool:
    analysed = {job[1]: result for job, result in zip(jobs, pool.map(facades, jobs, chunksize=40))}
faces_out = [face for _, faces in analysed.values() for face in faces]
roof_ids, wall_ids = [], []
for key, wall, roof, foot, style, height in prepared:
    bid = len(meta)
    mid = foot.representative_point()
    pal = OLD if style == 1 else MODERN if style in (3, 4) else PLASTER
    color = pal[int(rng.integers(len(pal)))]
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
    real = observed.pop(key, None)
    if real:
        entry = describe(entry, real)
        # Fronts of the same building that look different are matched by width and get an entry of their own at the end.
        for width_, front_ in real.get("fronts", {}).items():
            ids, info = wall_ids[-1], wall_info[-1]
            here = (np.abs(info[:, 1] - float(width_)) < 0.15) & (info[:, 4] == 0)
            if not here.any():
                log("WARNING facades.json: no front", width_, "on", key)
            ids[here] = len(prepared) + len(extra)
            part = describe(entry, {**real, **front_})
            if real.get("detail"):
                part[4][7]["of"] = bid  # the house this wall belongs to
            extra.append(part)
    meta.append(entry)
meta += extra
if observed:
    log("WARNING facades.json names unknown buildings:", list(observed))
wall_pos, wall_info, wall_ids = np.concatenate(wall_pos), np.concatenate(wall_info), np.concatenate(wall_ids)
roof_pos, roof_ids = np.concatenate(roof_pos), np.concatenate(roof_ids)
with open(os.path.join(RAW, "faces.json"), "w") as f:
    json.dump(faces_out, f)
log("building triangles", len(wall_pos) // 3, "+", len(roof_pos) // 3, "styles", np.bincount([m[2] for m in meta]).tolist())

BASE = 380.0


def q3(p):
    return np.column_stack([(p[:, 0] - OE) * 20, (p[:, 2] - BASE) * 20, (ON - p[:, 1]) * 20]).round().astype("<i2")


info_q = np.column_stack([wall_info[:, 0] * 100, wall_info[:, 1] * 100, (wall_info[:, 2] - BASE) * 100,
                          np.maximum(wall_info[:, 3] - BASE, 0) * 100]).round().clip(0, 65535).astype("<u2")

# --- trees and street objects --------------------------------------------------------
taken = np.maximum.reduce([m_road, m_paved, m_ballast, m_sett, m_water]) > 90
taken |= solid > 0
taken |= rasterize([bridge_union.buffer(2)], out_shape=solid.shape, transform=mask_tf, default_value=1, dtype="uint8") > 0


def free(e, n):
    return E0 + 3 < e < E1 - 3 and N0 + 3 < n < N1 - 3 and not blocked(e, n, taken)


trees = []
for t, xy in nodes:
    if t.get("natural") == "tree" and E0 < xy[0] < E1 and N0 < xy[1] < N1 and not blocked(xy[0], xy[1], solid):
        needle = t.get("leaf_type") == "needleleaved"
        trees.append((xy[0], xy[1], 1 if needle else 0, 7 + 6 * rng.random()))
mapped = len(trees)
for t, c, _ in ways:
    if t.get("natural") == "tree_row":
        for x, y in densify(LineString(c), 8):
            if free(x, y):
                trees.append((x, y, 0, 8 + 4 * rng.random()))
woods = forest.intersection(area)
if not woods.is_empty:
    x0, y0, x1, y1 = woods.bounds
    gx, gy = np.meshgrid(np.arange(x0, x1, 6.5), np.arange(y0, y1, 6.5))
    gx, gy = gx + rng.uniform(-2.6, 2.6, gx.shape), gy + rng.uniform(-2.6, 2.6, gy.shape)
    for x, y in zip(gx[shapely.contains_xy(woods, gx, gy)], gy[shapely.contains_xy(woods, gx, gy)]):
        if free(x, y):
            trees.append((x, y, int(rng.random() < 0.3), 13 + 9 * rng.random()))
wooded = len(trees)
# Dark green spots in the aerial image are most likely garden trees.
dark = (g > r + 3) & (g > b + 6) & (r + g + b < 270)
occupied = set((int(x // 6), int(y // 6)) for x, y, *_ in trees)
for i, j in rng.permutation(np.argwhere(dark)):
    x, y = E0 + (j + 0.5) * STEP, N1 - (i + 0.5) * STEP
    cell = (int(x // 6), int(y // 6))
    if cell not in occupied and rng.random() < 0.3 and free(x, y):
        occupied.add(cell)
        trees.append((x, y, int(rng.random() < 0.12), 4.5 + 6 * rng.random()))
log("trees", mapped, "mapped,", wooded - mapped, "forest/rows,", len(trees) - wooded, "from aerial image")
tr = np.array(trees)
tree_out = np.column_stack([(tr[:, 0] - OE) * 20, (ground(tr[:, 0], tr[:, 1]) - BASE) * 20, (ON - tr[:, 1]) * 20,
                            tr[:, 3] * 100 * np.where(tr[:, 2] > 0, -1, 1)]).round().astype("<i2")

objects = defaultdict(list)
OBJ = {("highway", "street_lamp"): "lamp", ("amenity", "bench"): "bench", ("amenity", "fountain"): "fountain",
       ("amenity", "bicycle_parking"): "rack", ("amenity", "waste_basket"): "bin", ("amenity", "post_box"): "post",
       ("highway", "bus_stop"): "bus", ("highway", "traffic_signals"): "signal"}
all_lines = [LineString(c) for t, c, _ in ways if t.get("highway") in CARS]
line_tree = shapely.STRtree(all_lines)


def heading(xy):
    i = line_tree.nearest(Point(xy))
    s = all_lines[i].project(Point(xy))
    p, q = all_lines[i].interpolate(max(0, s - 1)), all_lines[i].interpolate(s + 1)
    return math.atan2(-(q.y - p.y), q.x - p.x)


for t, xy in nodes:
    if not area.contains(Point(xy)):
        continue
    h = float(lift(np.array([xy]), "road")[0])
    a = heading(xy)
    for (k1, v1), kind in OBJ.items():
        if t.get(k1) == v1 and not (kind != "fountain" and blocked(xy[0], xy[1], solid)):
            objects[kind].append([round(xy[0] - OE, 2), round(h, 2), round(ON - xy[1], 2), round(a, 3)])

# Zebras lie from kerb to kerb, in parts where an island divides them.
driven = [r for r in streets if r["t"]["highway"] in CARS + ("service",)]
raw_points, raw_owner = np.concatenate([r["raw"] for r in driven]), [(r, i) for r in driven for i in range(len(r["raw"]))]
walks = [r for r in streets if r["foot"]]
walk_points, walk_owner = np.concatenate([r["raw"] for r in walks]), [(r, i) for r in walks for i in range(len(r["raw"]))]
stripes = []  # middle (LV95) and half width, for the kerbs
for t, xy in nodes:
    if t.get("highway") != "crossing" or t.get("crossing") == "unmarked" or t.get("crossing:markings") == "no" or not area.contains(Point(xy)):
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
]
walkable = shapely.STRtree([LineString(np.array(rd["p"]).reshape(-1, 3)[:, [0, 2]]) for rd in roads if rd["k"] != "steps"])
road_lines = list(walkable.geometries)
finds = []
for name, text, lat, lon in FINDS:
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
    finds.append([name, text, round(x, 2), round(h, 2), round(z, 2)])

castle = lv95.transform(7.91885, 47.33502)
back = np.load(os.path.join(RAW, "backdrop.npz"))

# --- write -----------------------------------------------------------------------------
TOPS = [(SETT, sett), (ROAD, unary_union([survey.all["road"], survey.all["parking"]])), (PAVED, survey.all["pavement"]), (ISLAND, survey.all["island"]),
        (BALLAST, survey.all["rail"]), (YARD, area)]


def flat(p):
    return np.column_stack([np.asarray(p)[:, 0] - OE, ON - np.asarray(p)[:, 1]]).round(2).ravel().tolist()


deck_out = []
barriers = unary_union(survey.objects["Mauer"])
for d in decks:
    rest, top = d.full, []
    roofed = unary_union([p[3] for p in prepared if p[4] == 8]).buffer(0.3) if d.kind == "alte" else Polygon()
    rest = rest.difference(roofed)  # planks there, drawn by src/street.ts
    for kind, shape in TOPS:
        part = rest.intersection(shape)
        rest = rest.difference(shape)
        if kind == ROAD and not d.cars:
            kind = PAVED
        tri = strips(part, d)
        if len(tri):
            top.append([kind, flat(tri.reshape(-1, 2))])
    spans = len({round(((p.centroid.x - d.origin[0]) * d.dir[0] + (p.centroid.y - d.origin[1]) * d.dir[1]) / 6) for p in d.piers}) + 1
    edge = unary_union(d.open).buffer(0.8) if d.open else Polygon()
    rim = barriers.intersection(edge).area / max(1, sum(g.length for g in d.open))
    deck_out.append(dict(
        k=d.kind, n=d.name, o=[round(float(d.origin[0] - OE), 2), round(float(ON - d.origin[1]), 2), round(float(d.dir[0]), 5), round(float(-d.dir[1]), 5)],
        s=round(float(d.s0), 2), step=d.STEP, x=round(d.across, 5), h=[round(float(h), 3) for h in d.h], ring=flat(d.full.exterior.coords[:-1]), top=top,
        open=[flat(g.coords) for g in d.open], land=[flat(g.coords) for g in d.land], rim=round(float(np.clip(rim, 0.25, 1)), 2),
        thick=round(float(np.clip((d.hi - d.lo) / spans / 22, 0.45, 1.4)), 2), piers=[flat(p.exterior.coords[:-1]) for p in d.piers],
        roof=[round(float(f((np.array(roofed.exterior.coords) - d.origin) @ d.dir)), 2) for f in (np.min, np.max)] if d.kind == "alte" else None))
bridge_out = [dict(k=b["kind"], n=b["name"], w=round(b["w"], 2), p=local(b["pts"], b["h"]).ravel().tolist()) for b in bridges]
# --- road tunnels: change terrain, roads, decks, solid, trees and objects near their portals only ---
tunnel_out, tree_out, portals = tunnels.add(survey, dem, natural, E0 - OE, ON - N1, STEP, roads, rails, deck_out, solid, MASK, tree_out, objects, BASE)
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
    for deck in decks:
        level, on = deck.height(e, n), shapely.contains_xy(deck.full, e, n)
        inside = shapely.contains_xy(deck.shape, e, n)
        if deck.kind == "rail":  # the survey shows the street below there, except beside a street on top
            on &= shapely.contains_xy(on_rails, e, n)
        on &= inside | (np.abs(ground(e, n, natural) - level) < 1.5)  # past its end only where the land is as high
        h[on] = level[on]
    return tunnels.on_pads(tunnel_out, e - OE, ON - n, h)


on_rails = unary_union([LineString(r["p"]).buffer(float(np.median(r["w"])) / 2 + 3) for r in streets if r["t"]["highway"] in CARS
                        and any(d.kind == "rail" and LineString(r["p"]).intersects(d.shape) and above_street(d, r) for d in decks)])


drives = unary_union([survey.all["road"], survey.all["parking"]])
beside = drives.buffer(0.04)
shapely.prepare(beside)
beds = [g for g in survey.cover["green"] if g.area < 500 and beside.intersects(g)]
beds = [g for g in beds if g.boundary.intersection(shapely.clip_by_rect(beside, *g.buffer(1).bounds)).length > 0.8 * g.length]  # planted islands
raised = unary_union([survey.all["pavement"], survey.all["island"], *beds]).difference(cobbles)  # the lanes of the old town are level
rims = unary_union([g for d in decks for g in d.open]).buffer(0.3)  # the edge of a deck is no kerb
rims = rims.union(tunnels.unflip(portals))  # nor is a wall at a tunnel
edges = borders(shapely.clip_by_rect(drives, E0 + 4, N0 + 4, E1 - 4, N1 - 4), raised)
edges = [np.array(g.coords) for c in edges for q in [LineString(c).difference(rims)] for g in getattr(q, "geoms", [q]) if g.length > 0.8]
low = [(Point(m + n * s * half), 2.1) for m, half, n in stripes for s in (-1, 1)]
edge_tree = shapely.STRtree([LineString(c) for c in edges])
for r in streets:
    line, kind = LineString(r["p"]), r["t"]["highway"]
    reach = 1.2 if kind in FOOT else min(r["w"].min() if kind == "service" else float(np.median(r["w"])), 7) / 2 + 0.6
    for i in edge_tree.query(line, predicate="intersects"):
        low += [(Point(q), reach) for q in shapely.get_coordinates(line.intersection(edge_tree.geometries[i]))]
kerb = [k for k in kerbs(edges, low, drawn) if k[:, 3].max() > 0.02]
steep = [np.abs(np.diff(k[:, 2])) > 0.25 + 0.5 * np.hypot(*np.diff(k[:, :2], axis=0).T) for k in kerb]  # up a wall: there is none
kerb = [q for k, s in zip(kerb, steep) for q in np.split(k, np.flatnonzero(s) + 1) if len(q) > 1]
kerb_out = np.concatenate([np.column_stack([(k[:, 0] - OE) * 32, (ON - k[:, 1]) * 32, (k[:, 2] - BASE) * 100, k[:, 3] * 1000 + 1000 * (np.arange(len(k)) == 0)]) for k in kerb])
log("kerbs", len(kerb), "lines", round(sum(np.hypot(*np.diff(k[:, :2], axis=0).T).sum() for k in kerb) / 1000, 1), "km", len(kerb_out), "points", len(stripes), "zebras")

arrays = {
    "dem": ((dem - BASE) * 100).round().astype("<u2"),
    "solid": np.packbits(solid, axis=1, bitorder="little"),
    "wallPos": q3(wall_pos), "wallInfo": info_q,
    "wallId": (wall_ids | (wall_info[:, 4].astype(int) << 15)).astype("<u2"),
    "roofPos": q3(roof_pos), "roofId": roof_ids.astype("<u2"),
    "trees": tree_out,
    "kerb": kerb_out.round().clip(-32767, 32767).astype("<i2"),  # x and z in 1/32 m, height in cm above BASE, lift in mm; 1000 more starts a new line
    "backHeight": back["height"].round().astype("<u2"), "backColor": np.moveaxis(back["color"], 0, 2),
}
blob, table = bytearray(), {}
for name, a in arrays.items():
    blob += b"\0" * (-len(blob) % 4)
    a = np.ascontiguousarray(a)
    table[name] = [len(blob), a.size, {"uint16": "u2", "int16": "i2", "uint8": "u1"}[a.dtype.name]]
    blob += a.tobytes()
with open(os.path.join(OUT, "city.bin"), "wb") as f:
    f.write(gzip.compress(bytes(blob), 9, mtime=0))
world = dict(
    x0=E0 - OE, z0=ON - N1, cols=cols, rows=rows, step=STEP, base=BASE, mask=MASK, maskCols=solid.shape[1], maskRows=solid.shape[0],
    back=dict(x0=2628000 - OE, z0=ON - 1251000, n=int(back["height"].shape[0]), step=40),
    arrays=table, buildings=meta, roads=roads, rails=rails, bridges=bridge_out, decks=deck_out, objects=objects, signs=signs, finds=finds,
    castle=[round(castle[0] - OE), round(ON - castle[1])])
world["tunnels"] = tunnel_out
with open(os.path.join(OUT, "city.json"), "w") as f:
    json.dump(world, f, separators=(",", ":"), ensure_ascii=False)
for name in sorted(os.listdir(OUT)):
    log(name, round(os.path.getsize(os.path.join(OUT, name)) / 1e6, 2), "MB")
