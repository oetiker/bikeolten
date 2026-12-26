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
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box
from shapely.ops import linemerge, polygonize, unary_union

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from swissbuildings import RAW, read_layer  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.dirname(RAW)), "public", "world")
E0, E1, N0, N1 = 2634344, 2635984, 1243684, 1245228  # LV95 metres, multiples of 4
OE, ON = 2635200, 1244500
STEP = 2
MASK = 0.5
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
air = mosaic("image", 3)
rows, cols = dem.shape
log("terrain", dem.shape, dem.min(), dem.max())


def ground(e, n):
    """Bilinear terrain height; samples sit at cell centres."""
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


def poly(c):
    p = Polygon(c) if len(c) > 3 else None
    return p if p is None or p.is_valid else p.buffer(0)


def closed(c):
    return len(c) > 3 and np.allclose(c[0], c[-1])


banks = [LineString(coords(e["geometry"])) for e in load("aare.json") if e["type"] == "way" and "place" not in e.get("tags", {})]
bank = banks[0]
pieces = shapely.ops.split(area, bank) if not bank.is_ring else None
river_line = next(LineString(c) for t, c, _ in ways if t.get("name") == "Aare" and t.get("waterway") == "river")
if pieces is not None:
    aare = unary_union([g for g in pieces.geoms if river_line.intersection(g).length > 0.3 * river_line.intersection(area).length])
else:
    aare = Polygon(bank.coords).buffer(0).intersection(area)
streams = unary_union([LineString(c).buffer(4 if t.get("name") == "Dünnern" else 1.2) for t, c, _ in ways
                       if t.get("waterway") in ("stream", "canal", "ditch") and t.get("tunnel") is None])
ponds = unary_union([poly(c) for t, c, _ in ways if (t.get("natural") == "water" or t.get("leisure") == "swimming_pool") and closed(c)])
water = unary_union([aare, streams.intersection(area), ponds.intersection(area)])
log("aare area", round(aare.area), "m2 of", round(area.area))

ROAD_WIDTH = {"primary": 11, "secondary": 9, "tertiary": 8, "unclassified": 6.5, "residential": 6, "living_street": 5.5,
              "service": 4, "pedestrian": 6, "cycleway": 3, "footway": 2.2, "path": 1.8, "track": 3, "steps": 2.2}
CARS = ("primary", "secondary", "tertiary", "unclassified", "residential", "living_street")


def under(t):
    return t.get("tunnel") in ("yes", "culvert") or str(t.get("layer", "0")).startswith("-")


def width(t):
    kind = t["highway"]
    w = ROAD_WIDTH[kind]
    lanes = t.get("lanes", "")
    if kind in ("primary", "secondary", "tertiary") and lanes.isdigit():
        w = max(6.5, int(lanes) * 3.1 + (2.6 if "lane" in (t.get("cycleway"), t.get("cycleway:both")) else 0.6))
    return w


# Streets keep clear of the (approximate) stream outlines, including the approaches to bridges.
streams = streams.difference(unary_union([LineString(c).buffer(width(t) / 2 + 1.2) for t, c, _ in ways if t.get("highway") in ROAD_WIDTH and not under(t)]))
water = unary_union([aare, streams.intersection(area), ponds.intersection(area)])


def level_streets():
    """Make every street level across its width, as if it had been built into the slope."""
    pts, hs, half = [], [], []
    streets = unary_union([LineString(c).buffer(width(t) / 2 + 3.5) for t, c, _ in ways if t.get("highway") in CARS and not under(t)
                           and t.get("bridge") in (None, "no")])
    shapely.prepare(streets)
    for t, c, _ in ways:
        if t.get("highway") not in ROAD_WIDTH or t["highway"] == "steps" or under(t) or t.get("bridge") not in (None, "no") or closed(c):
            continue
        for line in clip_lines(c):
            p = densify(line, 1.0)
            h = ground(p[:, 0], p[:, 1])
            if t["highway"] in ("footway", "path", "cycleway", "track"):  # the street next to it sets the level
                keep = ~shapely.contains_xy(streets, p[:, 0], p[:, 1])
                p, h = p[keep], h[keep]
                if not len(p):
                    continue
            pad = np.pad(h, 4, mode="edge")
            pts.append(p)
            hs.append(np.convolve(pad, np.ones(9) / 9, "valid"))
            half.append(np.full(len(p), width(t) / 2 + 0.6))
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


dem = level_streets()
log("streets levelled")
groups = defaultdict(list)
for t, c, wid in ways:
    if closed(c) or t.get("bridge") in (None, "no") or under(t):
        continue
    if t.get("highway") in ROAD_WIDTH:
        groups[("road", t["highway"], t.get("name") or t.get("alt_name", ""))].append((width(t), LineString(c)))
    elif t.get("railway") in ("rail", "narrow_gauge"):
        groups[("rail", "rail", "")].append((4.6, LineString(c)))

# The old covered bridge is not tagged on its carriageway, so derive it from its outline.
alte = next(poly(c) for t, c, _ in ways if t.get("name") == "Alte Brücke" and t.get("man_made") == "bridge")
rect = np.array(alte.minimum_rotated_rectangle.exterior.coords)[:4]
if np.linalg.norm(rect[0] - rect[1]) < np.linalg.norm(rect[1] - rect[2]):
    rect = np.roll(rect, -1, axis=0)
alte_line = LineString([(rect[0] + rect[3]) / 2, (rect[1] + rect[2]) / 2])
alte_width = float(np.linalg.norm(rect[1] - rect[2]))
if alte_line.coords[0][0] > alte_line.coords[1][0]:
    alte_line = LineString(alte_line.coords[::-1])

bridges = []


def ramp(p, d, h, w, reach=9.0):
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


def add_bridge(kind, line, w, name):
    a, b = np.array(line.coords[0]), np.array(line.coords[-1])
    d0 = a - np.array(line.interpolate(min(3, line.length / 2)).coords[0])
    d1 = b - np.array(line.interpolate(max(line.length - 3, line.length / 2)).coords[0])

    def end(p, d):
        d = d / (np.linalg.norm(d) or 1)
        return float(max(ground(*(p + d * s)) for s in (0, 1.5, 3, 4.5)))

    h0, h1 = end(a, d0), end(b, d1)
    if kind != "rail":
        ramp(a, d0, h0, w)
        ramp(b, d1, h1, w)
    pts = densify(line, 3)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    h = h0 + (h1 - h0) * s / s[-1] + 0.05
    bridges.append(dict(kind=kind, name=name, w=w, line=line, pts=pts, h=h))


add_bridge("alte", alte_line, min(alte_width, 7.5), "Alte Brücke")
for (group, kind, name), parts in groups.items():
    w, lines = max(p[0] for p in parts), [p[1] for p in parts]
    merged = linemerge(MultiLineString(lines)) if len(lines) > 1 else lines[0]
    for line in getattr(merged, "geoms", [merged]):
        if area.contains(line) and line.length > 3 and not alte.buffer(1).contains(line.centroid):
            add_bridge("rail" if group == "rail" else kind, line, w, name)
for b in bridges:
    b["poly"] = b["line"].buffer(b["w"] / 2 + 0.3, cap_style="flat")
log("bridges", len(bridges), [(b["name"], round(b["line"].length), round(float(b["h"][0]), 1), round(float(b["h"][-1]), 1))
                             for b in bridges if b["name"]])


def lift(pts, kind):
    """Heights along a line: the bridge deck where the line runs over one, terrain elsewhere."""
    h = ground(pts[:, 0], pts[:, 1])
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
for t, c, _ in ways:
    if t.get("highway") in ROAD_WIDTH and not under(t) and t.get("area") != "yes" and not (closed(c) and t["highway"] == "pedestrian"):
        on_bridge = t.get("bridge") not in (None, "no")
        for line in clip_lines(c):
            pts = densify(line)
            h = lift(pts, "road") if on_bridge or t.get("name") in ("Alte Brücke", "Hauptgasse") else ground(pts[:, 0], pts[:, 1])
            roads.append(dict(k=t["highway"], n=t.get("name", ""), w=round(width(t), 1), o=1 if t.get("oneway") == "yes" else 0,
                              b=int(on_bridge), l=int(t["lanes"]) if t.get("lanes", "").isdigit() else 0,
                              c=int("lane" in (t.get("cycleway"), t.get("cycleway:both"), t.get("cycleway:right"))),
                              p=local(pts, h).ravel().tolist()))
    elif t.get("railway") == "rail" and not under(t):
        for line in clip_lines(c):
            pts = densify(line, 6)
            rails.append(dict(m=int(t.get("service") is None), p=local(pts, lift(pts, "rail")).ravel().tolist()))
log("roads", len(roads), "rails", len(rails))


# --- ground masks ----------------------------------------------------------------
shape2 = (int((N1 - N0) / MASK * 2), int((E1 - E0) / MASK * 2))
fine = from_origin(E0, N1, MASK / 2, MASK / 2)


def cover(geoms):
    """Antialiased coverage of the shapes, 0..255 per mask pixel."""
    geoms = [g for g in geoms if g is not None and not g.is_empty]
    if not geoms:
        return np.zeros((shape2[0] // 2, shape2[1] // 2), np.uint8)
    a = rasterize(geoms, out_shape=shape2, transform=fine, fill=0, default_value=1, dtype="uint8")
    return (a.reshape(shape2[0] // 2, 2, shape2[1] // 2, 2).sum((1, 3)) * 63.75).astype(np.uint8)


road_shapes, paved, sett, ballast, green, forest = [], [], [], [], [], []
bridge_union = unary_union([b["poly"] for b in bridges if b["line"].length > 12])
for t, c, _ in ways:
    kind = t.get("highway")
    ring = closed(c)
    if kind in ROAD_WIDTH and not under(t):
        shape = poly(c) if ring and (t.get("area") == "yes" or kind == "pedestrian") else LineString(c).buffer(width(t) / 2)
        if t.get("bridge") not in (None, "no") and LineString(c).length > 12:
            continue
        if t.get("surface") == "sett" or (kind == "pedestrian" and t.get("surface") != "asphalt"):
            sett.append(shape)
        elif kind in ("footway", "steps", "pedestrian"):
            paved.append(shape)
        elif kind not in ("path", "track"):
            road_shapes.append(shape)
        if kind in CARS and not ring:  # pavements on both sides
            paved.append(LineString(c).buffer(width(t) / 2 + 1.8))
    elif kind == "platform" or t.get("railway") == "platform" or t.get("place") == "square":
        paved.append(poly(c) if ring else LineString(c).buffer(2))
    elif t.get("railway") == "rail" and not under(t):
        if t.get("bridge") in (None, "no"):
            ballast.append(LineString(c).buffer(2.4))
    elif ring and (t.get("landuse") == "forest" or t.get("natural") == "wood"):
        forest.append(poly(c))
        green.append(poly(c))
    elif ring and (t.get("landuse") in ("grass", "meadow", "village_green", "allotments", "flowerbed", "farmland", "cemetery")
                   or t.get("leisure") in ("park", "garden", "pitch", "playground") or t.get("natural") in ("scrub", "grassland")):
        green.append(poly(c))
forest = unary_union([f for f in forest if f is not None]) if forest else Polygon()

old_town = Polygon([lv95.transform(x, y) for y, x in
                    [(47.35085, 7.9018), (47.35095, 7.9046), (47.3502, 7.90535), (47.3492, 7.9048), (47.3490, 7.9030), (47.3496, 7.9015)]])
# The old town lanes are cobbled from wall to wall.
cobbles = unary_union([f for f in sett if f is not None]).buffer(5).intersection(old_town)
sett.append(cobbles)

# Everything that looks green from the air and is not covered by something else is green too.
r, g, b = air
lush = np.clip((2 * g - r - b) / 24 + 0.15, 0, 1) * 255
k = int(STEP / MASK)
lush = np.repeat(np.repeat(lush, k, 0), k, 1).astype(np.uint8)
lush[cover([cobbles]) > 100] = 0  # awnings and potted palms, not lawns
m_road, m_paved, m_green = cover(road_shapes), cover(paved), np.maximum(cover(green), lush)
m_ballast, m_sett, m_water = cover(ballast), cover(sett), cover([water])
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

# --- buildings -------------------------------------------------------------------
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
    height = float(both[..., 2].max() - ground(mid.x, mid.y))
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
        foot = float(ground(cx + out * nx, cy + out * ny))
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
car_width = [width(t) for t, c, _ in ways if t.get("highway") in CARS]


def heading(xy):
    i = line_tree.nearest(Point(xy))
    s = all_lines[i].project(Point(xy))
    p, q = all_lines[i].interpolate(max(0, s - 1)), all_lines[i].interpolate(s + 1)
    return math.atan2(-(q.y - p.y), q.x - p.x), car_width[i], all_lines[i].distance(Point(xy))


for t, xy in nodes:
    if not area.contains(Point(xy)):
        continue
    h = float(lift(np.array([xy]), "road")[0])
    a, w, dist = heading(xy)
    for (k1, v1), kind in OBJ.items():
        if t.get(k1) == v1 and not (kind != "fountain" and blocked(xy[0], xy[1], solid)):
            objects[kind].append([round(xy[0] - OE, 2), round(h, 2), round(ON - xy[1], 2), round(a, 3)])
    if t.get("highway") == "crossing" and t.get("crossing") != "unmarked" and dist < 2:
        objects["zebra"].append([round(xy[0] - OE, 2), round(h, 2), round(ON - xy[1], 2), round(a, 3), round(w, 1)])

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
        signs.append([trade, round(x - OE, 2), round(float(ground(x + nx, y + ny)), 2), round(ON - y, 2), round(math.atan2(nx, -ny), 3)])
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
bridge_out = [dict(k=b["kind"], n=b["name"], w=round(b["w"], 2), p=local(b["pts"], b["h"]).ravel().tolist()) for b in bridges]
arrays = {
    "dem": ((dem - BASE) * 100).round().astype("<u2"),
    "solid": np.packbits(solid, axis=1, bitorder="little"),
    "wallPos": q3(wall_pos), "wallInfo": info_q,
    "wallId": (wall_ids | (wall_info[:, 4].astype(int) << 15)).astype("<u2"),
    "roofPos": q3(roof_pos), "roofId": roof_ids.astype("<u2"),
    "trees": tree_out,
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
    arrays=table, buildings=meta, roads=roads, rails=rails, bridges=bridge_out, objects=objects, signs=signs, finds=finds,
    castle=[round(castle[0] - OE), round(ON - castle[1])])
with open(os.path.join(OUT, "city.json"), "w") as f:
    json.dump(world, f, separators=(",", ":"), ensure_ascii=False)
for name in sorted(os.listdir(OUT)):
    log(name, round(os.path.getsize(os.path.join(OUT, name)) / 1e6, 2), "MB")
