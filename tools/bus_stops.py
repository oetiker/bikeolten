"""Bus stops: where the posts, the shelters and the yellow zigzag lines are. Writes src/bus-stops.json, read by src/bus-stops-plan.ts.

    .venv/bin/python tools/bus_stops.py [--list] [--look <folder>]     (about 30 s; --list prints every stop, --look draws the result over the aerial image, for checking only)

Places and names: OpenStreetMap. Shelters: outlines of the survey ("Unterstand") or of OpenStreetMap; where only a tag says that there is one, the usual size at the back
of the pavement, if there is room. Zigzag lines: seen in the aerial image of 10 cm (MARKED) and measured there; where that image does not reach, small streets get one, as
nearly all small streets have in the image. Buses halt on their right, so the side of the street gives the direction. Metres east and south of ORIGIN as everywhere in the game.
"""
import glob
import json
import os
import sys

import numpy as np
import rasterio
import shapely
import shapely.affinity
from pyproj import Transformer
from rasterio.windows import from_bounds
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import nearest_points, unary_union

sys.path.insert(0, os.path.dirname(__file__))
from survey import layer
from tiles import read_town, unpack

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, WORLD = os.path.join(HERE, "data", "raw"), os.path.join(HERE, "public", "world")
E0, N0 = 2635200, 1244500
MAIN = ("primary", "secondary", "tertiary", "unclassified", "residential", "living_street")
SMALL = ("tertiary", "unclassified", "residential", "living_street")
FINE = (-1200, -1500, 800, 1500)  # what the image of 10 cm shows
# Stops with a zigzag line in the image of 10 cm, by a point near them.
MARKED = [(40, -229), (-607, 50), (-61, -947), (565, 736), (283, 257), (292, 250), (734, 811), (740, 823), (525, -1115), (-319, -1214), (-268, -1239), (-143, 374), (-140, 392),
          (-154, -258), (-145, -311), (-87, -1453), (-65, -1465), (498, 712), (183, -134), (186, -161), (187, -181), (190, -201), (-629, 316), (-605, 351), (429, 665), (616, 450),
          (618, 462), (-824, -1466), (-289, 210), (-282, 196), (-362, 38), (-350, 48), (376, 326), (388, 336), (135, -809), (257, -1211), (-1180, 233), (-1134, 224)]
# Where the measuring fails: first and last metre of the line, from the stop in the direction of the bus.
BY_EYE = [(-319, -1214, 0.5, 15), (740, 823, -11.5, 2)]
# Outlines near a stop that are none of its shelters, seen in the image: pavilions, stands for bicycles, things on roofs.
NOT = [(-289, -972), (518, 187), (-673, 3), (42, -242), (-884, -95), (-327, -1214), (142, -123), (146, -143)]
# Long roofs at the station that the world draws already: posts, glass and benches are missing below them.
CANOPY = [(144, -128, 399.45), (162, -233, 399.65)]  # with the height of their underside above sea
USUAL = (3.8, 1.5)  # metres, where only a tag tells of a shelter
near = lambda table, x, z, r=2.5: any(np.hypot(a - x, b - z) < r for a, b, *_ in table)


def load():
    raw = json.load(open(os.path.join(RAW, "osm", "area.json")))["elements"]
    head = read_town(WORLD)[0]
    turn = Transformer.from_crs(4326, 2056, always_xy=True)
    xz = lambda p: (lambda e, n: (e - E0, N0 - n))(*turn.transform(p["lon"], p["lat"]))
    border = Polygon(np.array(head["border"]).reshape(-1, 2))
    stops = [(e["tags"], Point(xz(e))) for e in raw if e["type"] == "node" and e.get("tags", {}).get("highway") == "bus_stop"]
    stops = sorted([(t, p) for t, p in stops if border.contains(p)], key=lambda s: (s[0]["name"], s[1].x))
    b = border.bounds
    box = (E0 + b[0], N0 - b[3], E0 + b[2], N0 - b[1])
    game = lambda o: shapely.transform(shapely.force_2d(shapely.make_valid(o)), lambda q: q * [1, -1] + [-E0, N0])
    cover = [(k, game(o)) for k, o in layer(RAW, "bodenbedeckung", box) if k in ("Strasse_Weg", "Trottoir", "Gebaeude", "Verkehrsinsel", "Parkplatz")]
    roofs = [game(o) for k, o in layer(RAW, "einzelobjekt_flaeche", box) if k == "Unterstand" and 3 < o.area < 250]
    roofs += [Polygon(map(xz, e["geometry"])) for e in raw if e["type"] == "way" and e.get("tags", {}).get("shelter_type") == "public_transport" and len(e.get("geometry", [])) > 3]
    walls = [game(o) for k, o in layer(RAW, "einzelobjekt_flaeche", box) if k == "Mauer"]
    return head, stops, cover, roofs, walls


class Place:
    """Survey around one stop."""

    def __init__(self, p, trees, roads):
        zone = p.buffer(30)
        pick = lambda k: unary_union([trees[k][1][i] for i in trees[k][0].query(zone)])
        self.road, self.walk, self.house, self.wall = pick("Strasse_Weg"), pick("Trottoir"), pick("Gebaeude"), pick("Mauer")
        # The nearest street, main streets before drives; what the bus rides on.
        lines, kinds, tree = roads
        best = min(tree.query(p.buffer(45)), key=lambda i: lines[i].distance(p) + (0 if kinds[i] in MAIN else 4))
        self.line, self.kind = lines[best], kinds[best]
        s = self.line.project(p)
        a, b = self.line.interpolate(max(0, s - 2)), self.line.interpolate(min(self.line.length, s + 2))
        d = np.array([b.x - a.x, b.y - a.y]) / (np.hypot(b.x - a.x, b.y - a.y) or 1)
        foot = self.line.interpolate(s)
        self.way = 1 if (p.x - foot.x) * -d[1] + (p.y - foot.y) * d[0] >= 0 else -1
        self.s, self.dir = s, d * self.way  # direction of the bus, the stop on its right

    def edge(self, u):
        """Metres from the line of the street to the kerb on the side of the stop, `u` metres further on; None where there is no street."""
        s, long = self.s + u * self.way, self.line.length
        over = s - min(long, max(0, s))  # lines end at junctions; a little beyond them the street goes straight on
        if abs(over) > 12:
            return None
        s = min(max(s, min(1, long / 2)), max(long - 1, long / 2)) if over else s
        a, b = self.line.interpolate(max(0, s - 1)), self.line.interpolate(min(long, s + 1))
        d = np.array([b.x - a.x, b.y - a.y]) * self.way
        d /= np.hypot(*d) or 1
        end = self.line.interpolate(long if over > 0 else 0) if over else self.line.interpolate(s)
        c, r = Point(end.x + d[0] * abs(over) * np.sign(u), end.y + d[1] * abs(over) * np.sign(u)), np.array([-d[1], d[0]])
        hit = LineString([(c.x + r[0] * 0.5, c.y + r[1] * 0.5), (c.x + r[0] * 14, c.y + r[1] * 14)]).intersection(self.road)
        parts = [g for g in getattr(hit, "geoms", [hit]) if g.length > 0 and g.distance(Point(c.x + r[0] * 0.5, c.y + r[1] * 0.5)) < 1.2]
        if not parts:
            return None
        return np.array([c.x, c.y]), r, max(np.hypot(q[0] - c.x, q[1] - c.y) for g in parts for q in g.coords)


def zigzag(place, u0, u1):
    """The line as points: teeth of about 2.1 m by 2.1 m, 0.3 m from the kerb, which is followed."""
    n = max(4, round((u1 - u0) / 2.1))
    at = [place.edge(u) for u in np.linspace(u0, u1, n + 1)]
    if any(a is None for a in at):
        return None
    d = np.array([a[2] for a in at])
    d = np.array([np.median(d[max(0, i - 1):i + 2]) for i in range(len(d))])
    if d.min() < 1.6 or np.abs(np.diff(d)).max() > 2.2:
        return None
    return [round(float(v), 2) for i, (c, r, _) in enumerate(at) for v in c + r * (d[i] - (0.3 if i % 2 else min(2.4, d[i] - 0.2)))]


def measured(place, air):
    """First and last metre along the street with yellow paint beside the kerb."""
    us, seen = np.arange(-17, 17, 0.2), []
    for u in us:
        e = place.edge(u)
        if e is None:
            seen.append(0)
            continue
        off = np.arange(0.2, 2.6, 0.1)
        c = air(e[0][:, None] + e[1][:, None] * (e[2] - off)).astype(float)
        y = (c[0] + c[1]) / 2 / np.maximum(c[2], 8)
        seen.append(int((y > np.median(y) * 1.12 + 0.03).sum() >= 1))
    k = np.convolve(seen, np.ones(7) / 7, "same") > 0.55
    runs, start = [], None
    for i, v in enumerate([*k, False]):
        if v and start is None:
            start = i
        elif not v and start is not None:
            runs.append((us[start], us[i - 1]))
            start = None
    joined = []
    for r in runs:
        if joined and r[0] - joined[-1][1] < 1.6:
            joined[-1] = (joined[-1][0], r[1])
        else:
            joined.append(r)
    good = [r for r in joined if 8 < r[1] - r[0] < 22 and r[0] < 6 and r[1] > -8]
    return max(good, key=lambda r: r[1] - r[0]) if good else None


def picture():
    files = {}
    for f in glob.glob(os.path.join(RAW, "swissimage-2024-10cm", "*_0.1_2056.tif")):
        e, n = map(int, os.path.basename(f).split("_")[2].split("-"))
        files[e, n] = rasterio.open(f)

    def at(p):
        e, n = E0 + p[0], N0 - p[1]
        out = np.full((3, len(e)), 60, np.uint8)
        for key in set(zip((e // 1000).astype(int), (n // 1000).astype(int))):
            if key in files:
                m = (e // 1000 == key[0]) & (n // 1000 == key[1])
                out[:, m] = np.array(list(files[key].sample(zip(e[m], n[m])))).T
        return out
    return at


def main():
    head, stops, cover, roofs, walls = load()
    trees = {}
    for k in ("Strasse_Weg", "Trottoir", "Gebaeude"):
        shapes = [o for kind, o in cover if kind == k]
        trees[k] = shapely.STRtree(shapes), shapes
    trees["Mauer"] = shapely.STRtree(walls), walls
    flat = [(LineString(np.array(r["p"]).reshape(-1, 3)[:, [0, 2]]), r["k"]) for r in head["roads"] if len(r["p"]) > 5 and not r.get("t")]
    motor = [(o, k) for o, k in flat if k in MAIN + ("service",)]
    roads = [o for o, _ in motor], [k for _, k in motor], shapely.STRtree([o for o, _ in motor])
    foot = [o for o, k in flat if k not in MAIN + ("service",)]
    foot_tree, air = shapely.STRtree(foot), picture()
    out, lines, sheds, columns, log, taken = [], [], [], [], [], []
    ways = lambda o, r: any(foot[i].distance(o) < r for i in foot_tree.query(o.buffer(r)))
    for t, p in stops:
        q = Place(p, trees, roads)
        d, right = q.dir, np.array([-q.dir[1], q.dir[0]])
        solid = unary_union([q.house, q.wall])
        # Shelters first: the post keeps clear of them.
        mine, says = [], t.get("shelter")
        for o in sorted(roofs, key=lambda o: o.distance(p)):
            c = o.centroid
            far = o.distance(p)
            if far > 13:
                break
            if near(NOT, c.x, c.y) or (not near(CANOPY, c.x, c.y, 3) and (o.area > 60 or far > 5 and says != "yes")):
                continue
            if any(np.hypot(c.x - s[0], c.y - s[1]) < 2 for s in taken):
                mine.append("shared")
                continue
            r = np.array(o.minimum_rotated_rectangle.exterior.coords)
            e = r[1] - r[0], r[2] - r[1]
            long, deep = sorted((np.hypot(*e[0]), np.hypot(*e[1])), reverse=True)
            axis = (e[0] if np.hypot(*e[0]) >= np.hypot(*e[1]) else e[1]) / long
            to = nearest_points(c, q.road)[1]
            n = np.array([-axis[1], axis[0]])
            if n @ [to.x - c.x, to.y - c.y] < 0:
                n = -n
            taken.append((c.x, c.y))
            mine.append([c.x, c.y, float(np.arctan2(n[0], n[1])), long, deep, 1 if near(CANOPY, c.x, c.y, 3) else 0, o])
        source = "outline" if mine else ""
        if not mine and says == "yes":
            w, dp = USUAL
            room = q.walk.difference(solid.buffer(0.15)).difference(q.road)
            found = None
            for u in sorted(np.arange(-8, 8.1, 0.5), key=abs):
                for v in np.arange(6, 1.4, -0.25):
                    c = np.array([p.x, p.y]) + d * u + right * (v - 2)
                    box = Polygon([c + d * a * w / 2 + right * b * dp / 2 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
                    if room.contains(box) and box.distance(q.road) > 1.3 and not ways(box, 0.5):
                        found = [*c, float(np.arctan2(-right[0], -right[1])), w, dp, 0, box]
                        break
                if found:
                    break
            if found:
                mine, source = [found], "usual size, guessed place"
                taken.append(tuple(found[:2]))
            else:
                source = "tag only, no room or none seen"
        boxes = [s for s in mine if s != "shared"]
        for s in boxes:
            x, z, a, long, deep, canopy, shape = s
            n, along = np.array([np.sin(a), np.cos(a)]), np.array([np.cos(a), -np.sin(a)])
            lines_in = [foot[i] for i in foot_tree.query(shape.buffer(1)) if foot[i].distance(shape) < 0.35]
            free = lambda c, r: all(o.distance(Point(c)) > r for o in lines_in)
            if canopy:
                # Columns below the edge of the roof, glass with a bench between some of them.
                top = CANOPY[near(CANOPY[1:], x, z, 3)][2]
                k = round(long / 5.2)
                for i in range(k + 1):
                    for side in (-1, 1):
                        c = np.array([x, z]) + along * (i / k - 0.5) * (long - 0.8) + n * side * (deep / 2 - 0.35)
                        if free(c, 0.6) and q.road.distance(Point(c)) > 0.4 and solid.distance(Point(c)) > 0.3:
                            columns.append([round(c[0], 2), round(c[1], 2), top])
                    c = np.array([x, z]) + along * ((i + 0.5) / k - 0.5) * (long - 0.8) - n * (deep / 2 - 0.55)
                    if i < k and i % 2 == 0 and all(free(c + along * u, 0.9) for u in (-1.5, 0, 1.5)):
                        sheds.append([*(round(float(v), 2) for v in c), round(a, 3), 3, 0.8, 1, t["name"], 0])
                continue
            # People walk lengthwise through some shelters: those have no panes at their ends. A line at the glass of the back: the shelter gives way.
            shift = 0
            while lines_in and shift < 1 and any(o.distance(LineString([np.array([x, z]) + n * (shift - deep / 2) + along * u * long / 2 for u in (-1, 1)])) < 0.65 for o in lines_in if o.length > 1.5):
                shift += 0.1
            x, z = np.array([x, z]) + n * (shift if shift < 1 else 0)
            shape = shapely.affinity.translate(shape, *(n * (shift if shift < 1 else 0)))
            s[6] = shape
            through = any(o.distance(shape.buffer(-0.2)) < 0.35 for o in lines_in)
            sheds.append([round(float(x), 2), round(float(z), 2), round(a, 3), round(long, 2), round(deep, 2), 2 if through else 0, t["name"], shape.intersection(q.road).area])
            if shift:
                log.append("    shelter of %s moved by %.1f m to the street" % (t["name"], shift))
        # The post: as near as possible to its place in the map, on a pavement, off carriageway, walls, shelters and lines of ways.
        keep = unary_union([s[6].buffer(0.35) for s in boxes if not s[5]])
        best = None
        for a in np.arange(-9, 9.01, 0.3):
            for b in np.arange(-9, 9.01, 0.3):
                c = Point(p.x + a, p.y + b)
                far = np.hypot(a, b)
                if best and far >= best[0]:
                    continue
                gap = q.road.distance(c)
                if gap < 0.7 or solid.distance(c) < 0.45 or keep.distance(c) < 0.01 or ways(c, 0.8):
                    continue
                if not near(CANOPY, c.x, c.y, 0.1) and q.walk.distance(c) > 0 and far < 6:
                    far += 2.5  # better on a pavement
                if best is None or far < best[0]:
                    best = far, c
        post = best[1] if best else p
        turned = float(np.arctan2(d[0], d[1]))
        # Paint.
        seen, mark, how = near(MARKED, p.x, p.y, 3), None, "none"
        fine = FINE[0] < p.x < FINE[2] and FINE[1] < p.y < FINE[3]
        if seen:
            run = measured(q, air)
            hand = next((r for x, z, *r in BY_EYE if np.hypot(x - p.x, z - p.y) < 3), None)
            mark, how = zigzag(q, *(hand or run or (-11.5, 2.5))), "by eye" if hand else "measured" if run else "seen, usual length"
        elif not fine and q.kind in SMALL:
            mark, how = zigzag(q, -11.5, 2.5), "guess"
        if mark:
            lines.append(mark)
        elif how != "none":
            how = "FAILED " + how
        out.append([t["name"], round(post.x, 2), round(post.y, 2), round(turned, 3)])
        log.append("%-24s %6.0f %6.0f  moved %.1f  %-12s shelter %-3s %d %-28s zigzag %s" % (t["name"], post.x, post.y, post.distance(p), q.kind, says or "-", len(mine), source, how))
    data = {"stops": out, "shelters": [s[:6] for s in sheds], "columns": columns, "lines": lines}
    text = ",\n".join('"%s": [\n%s\n]' % (k, ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in v)) for k, v in data.items())
    with open(os.path.join(HERE, "src", "bus-stops.json"), "w") as f:
        f.write("{\n" + text + "\n}\n")
    if "--list" in sys.argv:
        print("\n".join(log))
    print("%d stops with %d names, %d shelters and screens (%d screens below the long roofs, %d open at their ends), %d zigzag lines" % (len(out), len({s[0] for s in out}), len(sheds), sum(s[5] == 1 for s in sheds), sum(s[5] == 2 for s in sheds), len(lines)))
    for s in sheds:
        if s[7] > 0.3:
            print("over the carriageway:", s)
    if "--look" in sys.argv:
        look(sys.argv[sys.argv.index("--look") + 1], data, air)


def look(folder, data, air, half=14, px=230, cols=8):
    from PIL import Image, ImageDraw
    fine = [s for s in data["stops"] if FINE[0] < s[1] < FINE[2] and FINE[1] < s[2] < FINE[3]]
    sheet = Image.new("RGB", (cols * px, px * -(-len(fine) // cols)))
    for i, s in enumerate(fine):
        gx, gz = np.meshgrid(s[1] + np.linspace(-half, half, px), s[2] + np.linspace(-half, half, px))
        im = Image.fromarray(air(np.array([gx.ravel(), gz.ravel()])).T.reshape(px, px, 3))
        g, to = ImageDraw.Draw(im), lambda x, z: ((x - s[1] + half) * px / 2 / half, (z - s[2] + half) * px / 2 / half)
        for l in data["lines"]:
            g.line([to(*l[k:k + 2]) for k in range(0, len(l), 2)], fill=(255, 0, 255))
        for x, z, a, w, dp, *_ in data["shelters"]:
            n, t = np.array([np.sin(a), np.cos(a)]), np.array([np.cos(a), -np.sin(a)])
            c = [np.array([x, z]) + t * u * w / 2 + n * v * dp / 2 for u, v in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
            g.line([to(*q) for q in c], fill=(0, 255, 255))
        a, b = to(s[1], s[2])
        g.ellipse([a - 3, b - 3, a + 3, b + 3], fill=(255, 0, 0))
        g.line([(a, b), (a + 22 * np.sin(s[3]), b + 22 * np.cos(s[3]))], fill=(255, 0, 0))
        g.text((3, 3), s[0], fill=(255, 0, 0))
        sheet.paste(im, (i % cols * px, i // cols * px))
    sheet.save(os.path.join(folder, "bus-stops.jpg"), quality=85)


main()
