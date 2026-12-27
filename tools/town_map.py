"""Adds the map and the border to a finished world, as the last step of build_world.py or alone:

    .venv/bin/python tools/town_map.py <folder of the world>

Writes map.webp, a flat picture of water, woods, houses and paved ground at 2 m a pixel over the box of the world (streets, names and the border are
drawn by src/map.ts, so they are sharp at every size), and puts into the head of town.bin:

- `border`: outline of the two communes as surveyed, `edge`: how far the bike goes, both closed rings [x, z, ...]. Not in a world that lies within them.
- `map`: {file, step, names: [[name, kind, x, z], ...], under: [[kind, x, z, ...], ...]}: kind of a name is `town`, `beyond` (a village outside),
  `part` or `water`, the important ones first; `under` are tunnels of railways and roads that cannot be ridden.
"""
import gzip
import json
import os
import sys

import numpy as np
import pyogrio
import shapely
from PIL import Image, ImageDraw
from pyproj import Transformer
from shapely import LineString, Point, Polygon, box, unary_union
from shapely.ops import linemerge

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from survey import border, layer  # noqa: E402
from swissbuildings import RAW  # noqa: E402
from tiles import TILE, put  # noqa: E402

OE, ON = 2635200, 1244500
STEP = 2  # metres a pixel
BESIDE = 10  # a street on the border can be used in its full width
DETOUR = 60  # streets that leave the communes by less than this and come back belong to the game
LAND, WOOD, PAVED, HOUSE, WATER = 0, 1, 2, 5, 8  # numbers in the palette; between two of them lie the mixtures at an edge
COLORS = ["#e9e6d5", "#b9cfa0", "#f3f0e6", "#ddcfbd", "#ccb8a2", "#bca28a", "#c9d6d6", "#a5c5d6", "#7fb3d5"]
STREETS = ("motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential")
TYPES = {"u1": np.uint8, "u2": np.uint16, "i2": np.int16}


def read(path):
    with open(path, "rb") as f:
        data = gzip.decompress(f.read())
    n = int.from_bytes(data[:4], "little")
    return json.loads(data[4:4 + n]), data[4 + n:]


def array(head, blob, name):
    at, count, kind = head["arrays"][name]
    return np.frombuffer(blob, TYPES[kind], count, at)


def ring(shape):
    p = np.array(shape.exterior.coords[:-1])
    return np.column_stack([p[:, 0] - OE, ON - p[:, 1]]).round(1).ravel().tolist()


def largest(shape):
    return max(getattr(shape, "geoms", [shape]), key=lambda g: g.area)


def edge_of(communes, streets):
    """The communes, a little more where a street runs along their border: it must not end every few metres."""
    out = communes.buffer(BESIDE)
    beyond = linemerge(unary_union([s for s in streets if not communes.contains(s)]).difference(out))
    for g in getattr(beyond, "geoms", [beyond]):
        ends = [Point(g.coords[0]), Point(g.coords[-1])]
        if max(out.distance(p) for p in ends) < 0.1 and max(communes.distance(p) for p in shapely.points(np.array(g.coords))) < DETOUR:
            out = out.union(g.buffer(BESIDE))
    return Polygon(largest(out.buffer(BESIDE).buffer(-BESIDE)).exterior).simplify(1)


def names(communes, places, area):
    """What is written on the map: district and field names of the survey, towns and villages of OpenStreetMap."""
    out = [(n, "town" if communes.contains(p) else "beyond", p, 1e9 if kind == "town" else 1e8) for kind, n, p in places if kind in ("town", "village")]
    for folder in sorted(f for f in os.listdir(RAW) if f.startswith("survey-") and os.path.isdir(os.path.join(RAW, f))):
        path = os.path.join(RAW, folder, next(f for f in os.listdir(os.path.join(RAW, folder)) if f.endswith(".gpkg")))
        _, _, shapes, (texts,) = pyogrio.raw.read(path, layer="flurname", columns=["flurname"])
        for text, shape in zip(texts, shapely.from_wkb(shapes)):
            water = text == "Aare"
            out.append((text, "water" if water else "part", shapely.maximum_inscribed_circle(largest(shape), 1).interpolate(0), shape.area / (3 if water else 1)))
    out = [o for o in out if area.contains(o[2])]
    return [[n, k, round(p.x - OE), round(ON - p.y)] for n, k, p, _ in sorted(out, key=lambda o: -o[3])]


def dense(bits, reach):
    """Where at least half of the pixels up to `reach` away are set: closes woods and drops single trees."""
    n = 2 * reach + 1
    s = np.pad(bits, ((reach + 1, reach), (reach + 1, reach)), mode="edge").astype(np.int32).cumsum(0).cumsum(1)
    return (s[n:, n:] - s[:-n, n:] - s[n:, :-n] + s[:-n, :-n]) * 2 >= n * n


def picture(folder, head, built, forest):
    """The flat picture, from the squares of the world and outlines of woods. `built`: where there is something; the files call everything else solid."""
    x0, z0, x1, z1 = head["box"]
    n = round(STEP / head["mask"])
    cols, rows, size = int((x1 - x0) // STEP), int((z1 - z0) // STEP), TILE // STEP
    image = np.zeros((rows + 2 * size, cols + 2 * size), np.uint8)
    woods = np.zeros_like(image, bool)
    share = lambda bits: bits.reshape(size, n, size, n).mean((1, 3))  # noqa: E731
    for i, j in head["tiles"]:
        own, blob = read(os.path.join(folder, "t", f"{i}_{j}.bin"))
        solid = np.unpackbits(array(own, blob, "solid"), bitorder="little").reshape(2 * TILE, 2 * TILE)
        masks = array(own, blob, "masks").reshape(6, 2 * TILE + 16, 2 * TILE + 16)[:, 8:-8, 8:-8]
        house, water, road = share(solid), share(masks[5] > 127), share((masks[0] > 127) | (masks[1] > 127) | (masks[4] > 127))
        part = np.full((size, size), LAND, np.uint8)
        part[road > 0.5] = PAVED
        part[water > 0.2], part[water > 0.45], part[water > 0.75] = WATER - 2, WATER - 1, WATER
        part[house > 0.2], part[house > 0.45], part[house > 0.7] = HOUSE - 2, HOUSE - 1, HOUSE
        c, r = round((TILE * i - x0) / STEP) + size, round((TILE * j - z0) / STEP) + size
        if 0 <= r <= rows + size and 0 <= c <= cols + size:
            image[r:r + size, c:c + size] = part
        trees = array(own, blob, "trees").reshape(-1, 4)
        for radius in range(1, 5):  # pixels
            t = trees[np.clip(np.round(np.abs(trees[:, 3]) / 100 * 0.3 / STEP), 1, 4) == radius]
            a, b = (np.round(t[:, k] / 20 / STEP).astype(int) + size // 2 for k in (0, 2))
            for u in range(-radius, radius + 1):
                for v in range(-radius, radius + 1):
                    if u * u + v * v <= radius * radius + 0.5:
                        woods[(r + b + v).clip(0, len(woods) - 1), (c + a + u).clip(0, woods.shape[1] - 1)] = True
    wood = Image.new("1", (cols, rows))
    pen = ImageDraw.Draw(wood)
    for g in forest:
        for q, fill in [(g.exterior, 1), *[(hole, 0) for hole in g.interiors]]:
            pen.polygon([((x - OE - x0) / STEP, (ON - y - z0) / STEP) for x, y in q.coords], fill=fill)
    woods = dense(woods, 3)
    woods[size:-size, size:-size] |= np.array(wood)
    image[woods & ((image == LAND) | (image == PAVED))] = WOOD
    image, mask = image[size:-size, size:-size], Image.new("1", (cols, rows))
    ImageDraw.Draw(mask).polygon([((x - OE - x0) / STEP, (ON - y - z0) / STEP) for x, y in largest(built).exterior.coords], fill=1)
    image[~np.array(mask)] = LAND
    return image


def add(folder):
    path = os.path.join(folder, "town.bin")
    head, blob = read(path)
    x0, z0, x1, z1 = head["box"]
    area = box(OE + x0, ON - z1, OE + x1, ON - z0)
    communes = border(RAW)
    lv95 = Transformer.from_crs(4326, 2056, always_xy=True)
    with open(os.path.join(RAW, "osm", "area.json")) as f:
        elements = json.load(f)["elements"]
    places, streets, under, forest = [], [], [], [g for kind, g in layer(RAW, "bodenbedeckung", (OE + x0, ON - z1, OE + x1, ON - z0)) if kind == "geschlossener_Wald"]
    ridden = [LineString(np.array(r["p"]).reshape(-1, 3)[:, [0, 2]] * [1, -1] + [OE, ON]).buffer(20) for r in head["roads"] if r.get("t")]
    for el in elements:
        t = el.get("tags", {})
        if el["type"] == "node" and t.get("place") in ("town", "village") and t.get("name"):
            places.append((t["place"], t["name"], Point(lv95.transform(el["lon"], el["lat"]))))
        elif el["type"] == "way" and (t.get("landuse") == "forest" or t.get("natural") == "wood"):
            p = [lv95.transform(q["lon"], q["lat"]) for q in el.get("geometry", []) if q]
            if len(p) > 3 and p[0] == p[-1]:
                forest.append(Polygon(p))
        elif el["type"] == "way" and ("highway" in t or t.get("railway") == "rail"):
            p = [lv95.transform(q["lon"], q["lat"]) for q in el.get("geometry", []) if q]
            if len(p) < 2:
                continue
            line = LineString(p)
            if "highway" in t:
                streets.append(line)
            if t.get("tunnel") == "yes" and line.length > 30 and line.intersects(area) and (t.get("railway") == "rail" or t["highway"].replace("_link", "") in STREETS) \
                    and not any(r.contains(line.interpolate(0.5, normalized=True)) for r in ridden):
                under.append(["rail" if "railway" in t else "road", *np.column_stack([np.array(p)[:, 0] - OE, ON - np.array(p)[:, 1]]).round(1).ravel().tolist()])
    for key in ("border", "edge", "map"):
        head.pop(key, None)
    if not communes.contains(area):
        head["border"], head["edge"] = ring(largest(communes).simplify(0.7)), ring(edge_of(communes, streets))
    core = head["core"]
    built = communes.buffer(120).union(box(OE + core[0], ON - core[3], OE + core[2], ON - core[1])).buffer(-STEP) if "edge" in head else area
    image = Image.fromarray(picture(folder, head, built, forest), "P")
    image.putpalette([int(c[k:k + 2], 16) for c in COLORS for k in (1, 3, 5)])
    file = "map.webp"
    image.convert("RGB").save(os.path.join(folder, file + ".new"), "WEBP", lossless=True, quality=100, method=6)
    os.replace(os.path.join(folder, file + ".new"), os.path.join(folder, file))
    head["map"] = dict(file=file, step=STEP, names=names(communes, places, area), under=under)
    text = json.dumps(head, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    old = os.path.getsize(path)
    put(path, gzip.compress(len(text).to_bytes(4, "little") + text + blob, 9, mtime=0))
    print(f"map {image.width} x {image.height}, {os.path.getsize(os.path.join(folder, file)) / 1e3:.0f} kB; town.bin {old / 1e3:.0f} -> {os.path.getsize(path) / 1e3:.0f} kB;",
          f"border {len(head.get('border', [])) // 2} points, edge {len(head.get('edge', [])) // 2}, {len(head['map']['names'])} names, {len(under)} tunnels", flush=True)


if __name__ == "__main__":
    add(sys.argv[1])
