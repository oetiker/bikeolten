#!/usr/bin/env python3
"""Paint on the road at the junctions with lights: python3 tools/markings.py [world folder] -> src/markings.json (a few seconds, no build of the world).

Stop lines and lanes come from src/signals.json (approaches with their turn lanes, from OpenStreetMap) and lie on the asphalt of the finished
world, whose kerbs and islands are measured here. Without turn lanes in the map an approach gets a stop line and a middle line, no arrows.
CITY and POST hold what two photographs of the junctions show. src/markings.ts draws the list. Run it again after the world or the lights change.

Output, coordinates of the game: `clear` [x, z, dx, dz, length, right, left]: before a stop line the ordinary middle line is left out, with a 1 at the end those of the cycle lanes too; `holes` [x, z, r]: so it is
within the junction; `lines` [colour, width, dash, gap, x, z, x, z, ...] (dash 0: unbroken); `arrows` [turns, x, z, heading]; `names` [text, x, z, heading,
width, length]; `bikes` [x, z, heading]; `lanes` [x, z, dx, dz, junction x, z, r, [[turns, back, [x, z, ...]], ...]]: the middles of the lanes of an approach for the cars (src/lanes.ts),
a point every 3 m from the stop line backwards, `back` metres between the stop line of the lane and that of the approach; colours 0 white, 1 yellow, 2 red. A heading points in the direction of travel, 0 = +z, 90 = +x."""
import json, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tiles import read_town, unpack

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORLD = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "public/world")
WHITE, YELLOW, RED = 0, 1, 2
CARS = {"primary", "secondary", "tertiary", "unclassified", "residential", "service", "living_street"}
BACK, SOLID = 30, 14          # metres of lanes before a stop line, and how much of the lines there is unbroken
CITY, POST = (-142.2, -161.6), (121.2, 88)  # the approaches of the two photographs

head, _ = read_town(WORLD); roads = [r for r in head["roads"] if r["k"] in CARS and not r.get("t")]; masks, zebras = {}, {}


def asphalt(x, z):
    i, j = math.floor(x / 256), math.floor(z / 256)
    if (i, j) not in masks:
        path = os.path.join(WORLD, "t", f"{i}_{j}.bin"); masks[i, j] = np.asarray(unpack(path)[1]["masks"]).reshape(6, 528, 528)[0] if os.path.exists(path) else None
    m = masks[i, j]
    return m is not None and m[int((z - j * 256) * 2) + 8, int((x - i * 256) * 2) + 8] > 127


def snap(x, z, dx, dz):
    """As `snap` in src/signals.ts: the street, the place on it, its number of the point before and its direction there."""
    best, out = 5, None
    for r in roads:
        p = r["p"]
        for i in range(0, len(p) - 3, 3):
            ex, ez = p[i + 3] - p[i], p[i + 5] - p[i + 2]; l = math.hypot(ex, ez)
            if l < .01 or abs(ex * dx + ez * dz) / l < .8: continue
            t = max(0, min(1, ((x - p[i]) * ex + (z - p[i + 2]) * ez) / l / l)); d = math.hypot(p[i] + ex * t - x, p[i + 2] + ez * t - z)
            if d < best: best, out = d, (r, p[i] + ex * t, p[i + 2] + ez * t, i, 1 if ex * dx + ez * dz > 0 else -1, (r["wide"][i // 3] * (1 - t) + r["wide"][i // 3 + 1] * t) / 2)
    return out


def back(hit, length, roads_on=True):
    """Points every metre from the stop line against the traffic: x, z and the direction of travel. Goes on into the next piece of the same street."""
    r, x, z, i, way, _ = hit; pts = [(x, z)]; p = r["p"]; ks = list(range(i, -1, -3)) if way > 0 else list(range(i + 3, len(p), 3)); seen = {id(r)}
    while True:
        pts += [(p[k], p[k + 2]) for k in ks]; e = pts[-1]
        if sum(math.dist(a, b) for a, b in zip(pts, pts[1:])) > length + 3: break
        nxt = [(q, 1 if math.dist(e, (q["p"][-3], q["p"][-1])) < .3 else -1) for q in roads if id(q) not in seen and q.get("n") == r.get("n") and q["k"] != "service" and min(math.dist(e, (q["p"][-3], q["p"][-1])), math.dist(e, (q["p"][0], q["p"][2]))) < .3]
        if len(nxt) != 1: break
        q, w = nxt[0]; seen.add(id(q)); p = q["p"]; ks = list(range(len(p) - 3, -1, -3)) if w > 0 else list(range(0, len(p), 3))
    out, k, done = [], 0, 0.0; pts = [a for a, b in zip(pts, pts[1:] + [None]) if b is None or math.dist(a, b) > .05]
    for a, b in zip(pts, pts[1:]):
        l = math.dist(a, b); u = ((a[0] - b[0]) / l, (a[1] - b[1]) / l)
        while k <= done + l and k <= length: t = k - done; out.append((a[0] - u[0] * t, a[1] - u[1] * t, *u)); k += 1
        done += l
    for n in range(len(out)):  # corners of the line are rounded
        a, b = out[max(0, n - 3)], out[min(len(out) - 1, n + 3)]; l = math.hypot(a[0] - b[0], a[1] - b[1]) or 1
        if len(out) > 6: out[n] = (*out[n][:2], (a[0] - b[0]) / l, (a[1] - b[1]) / l)
    return out


side = lambda q, b, a=0: (q[0] - q[3] * b + q[2] * a, q[1] + q[2] * b + q[3] * a)  # b metres to the right, a ahead
turn = lambda q: round(math.degrees(math.atan2(q[2], q[3])), 1)
r1 = lambda v: round(v, 2)
flat = lambda pts: [r1(v) for p in pts for v in p]


def edges(q, half, oneway):
    """The approach at a place of its line: left and right rim of the asphalt, or the middle of the street."""
    ok = lambda b: asphalt(*side(q, b)); mid = next((b for b in (half * .5, half * .35, half * .7, 1.5) if ok(b)), None)
    if mid is None: return None
    a = b = mid
    while a > (-half - 1 if oneway else 0) and ok(a - .25): a -= .25
    while b < half + 1.5 and ok(b + .25): b += .25
    return (max(a, 0) if not oneway else a, b)


def smooth(v, n=4):
    return [float(np.median(v[max(0, i - n):i + n + 1])) for i in range(len(v))]


def approach(out, stop, junction):
    x, z, dx, dz, turns = *stop[:4], stop[6]; hit = snap(x, z, dx, dz)
    if not hit or not asphalt(hit[1] - dx * 3 - dz * 2, hit[2] - dz * 3 + dx * 2): return
    r, half, oneway = hit[0], hit[5], bool(hit[0].get("o")); line = back(hit, BACK + 15); lanes = [t for t in turns.split("|")] if turns else [""]
    if len(line) < 6: return
    rims = []
    for q in line:
        e = edges(q, half, oneway)
        if e is None or (rims and abs(e[1] - e[0]) < 2.2): break
        rims.append(e)
    if len(rims) < 5: return
    near = [i for i in range(len(rims))]; left, right = smooth([e[0] for e in rims]), smooth([e[1] for e in rims])
    if near_to(stop, POST): return post(out, line, rims, left, right, stop, junction)
    wanted = len(lanes)
    while len(lanes) > 1 and (np.median(right[:12]) - np.median(left[:12]) - .3) / len(lanes) < 2.55: lanes[-2:] = ["".join(c for c in "ltr" if c in lanes[-2] + lanes[-1])]
    if len(lanes) < wanted: print("too narrow for its lanes, now", "|".join(lanes) or "one", "at", x, z)
    if near_to(stop, CITY): return city(out, line, left, right, stop, junction)
    at = next((i for i in range(1, min(9, len(rims))) if not any(on_zebra(*side(line[i], b)) for b in (rims[i][0] + .5, (rims[i][0] + rims[i][1]) / 2, rims[i][1] - .5))), 1)  # never on a zebra
    if at > 3: print("line moved back", at - 1, "m at", round(x), round(z))
    stopline(out, line, rims, r.get("c") and 1.65, at)
    m, n = len(rims) - 1, len(lanes); long = min(m, BACK if n > 1 else SOLID); room = 1.6 if r.get("c") and n < 2 else 0
    # Lanes only as far as the street has room for all of them.
    if n > 1: long = next((i for i in range(4, long) if (right[i] - left[i]) / n < 2.45), long)
    q = line[0]; out["clear"].append([r1(v) for v in (*q, long + 1, max(right[:long + 1]) + .5, min(left[:long + 1]) - (.6 if oneway else .6))])
    middle = not oneway and np.median(left[:long]) < .3
    if middle: lane_line(out, [side(line[i], 0) for i in range(at, long + 1)], .15, True)
    for k in range(1, n):
        pts = [side(line[i], left[i] + .1 + (right[i] - room - left[i] - .1) * k / n) for i in range(at, long + 1)]; lane_line(out, pts, .12)
    if n > 1:
        start = at; mid = lambda i, k: side(line[i], left[i] + .1 + (right[i] - room - left[i] - .1) * (k + .5) / n)
        for at in (6, 21):
            if at + 5 > long: continue
            for k, t in enumerate(lanes):
                if t: out["arrows"].append([t, *map(r1, mid(at + 4, k)), turn(line[at + 4])])
        tracks(out, stop, junction, [(t, start, lambda i, k=k: mid(i, k)) for k, t in enumerate(lanes)], long)


def tracks(out, stop, junction, lanes, long):
    """What the cars need to know: the middle of each lane, (turns, stop line, point at so many metres before the line)."""
    x, z, dx, dz = stop[:4]; r = max(math.dist(s[:2], (junction["x"], junction["z"])) for s in junction["stops"])
    out["lanes"].append([x, z, dx, dz, junction["x"], junction["z"], r1(r), [[t, back, flat([f(i) for i in range(0, long + 1, 3)])] for t, back, f in lanes]])


def on_zebra(x, z):
    """Whether a stop line at a place would touch a zebra (3.4 m wide; `w` long, across the street)."""
    i, j = math.floor(x / 256), math.floor(z / 256)
    for t in {(i, j), (math.floor((x - 9) / 256), math.floor((z - 9) / 256)), (math.floor((x + 9) / 256), math.floor((z + 9) / 256))}:
        if t not in zebras: path = os.path.join(WORLD, "t", f"{t[0]}_{t[1]}.bin"); zebras[t] = unpack(path)[0]["objects"].get("zebra", []) if os.path.exists(path) else []
        for a, _, b, turned, w in zebras[t]:
            c, s = math.cos(turned), math.sin(turned)
            if abs((x - a) * c + (z - b) * s) < 2.25 and abs((z - b) * c - (x - a) * s) < w / 2 + 1: return True
    return False


near_to = lambda s, p: math.dist(s[:2], p) < 3


def lane_line(out, pts, width, whole=False):
    """Unbroken near the stop line, long dashes further back."""
    cut = len(pts) if whole else min(len(pts), SOLID); out["lines"].append([WHITE, width, 0, 0, *flat(pts[:cut:3] + ([pts[cut - 1]] if (cut - 1) % 3 else []))])
    if len(pts) - cut > 5: out["lines"].append([WHITE, width, 3, 3, *flat(pts[cut + 2::3])])


def stopline(out, line, rims, lane=0, at=1, a=None, b=None):
    """Across the approach, on asphalt only; a cycle lane at the right keeps free."""
    q = line[at]; lo, hi = (a if a is not None else rims[at][0] + .15), (b if b is not None else rims[at][1] - .1 - (lane or 0)); run = None; v = lo
    while v <= hi + .01:
        ok = all(asphalt(*side(q, v, s)) for s in (-.3, .3))
        if ok and run is None: run = v
        if run is not None and (not ok or v + .25 > hi):
            if v - run > 1: out["lines"].append([WHITE, .45, 0, 0, *flat([side(q, run), side(q, v)])])
            run = None
        v += .25


def city(out, line, left, right, stop, junction):
    """City-Kreuzung, Baslerstrasse: straight on, right, and at the kerb a lane with a yellow edge that ends in a box for bicycles."""
    n = min(len(line), len(left)) - 1; long = min(BACK, n); at = lambda i, k: side(line[i], [left[i] + .1, left[i] + .1 + (right[i] - 3.2 - left[i]) / 2, right[i] - 3.1][k])
    lane = lambda i: right[i] - 3.1; b = lane(1); stopline(out, line, None, a=left[1] + .15, b=b - .2); q = line[0]; out["clear"].append([r1(v) for v in (*q, long + 1, max(right) + .5, min(left) - .5)] + [1])
    lane_line(out, [at(i, 1) for i in range(1, long + 1)], .12); out["lines"].append([YELLOW, .15, 0, 0, *flat([at(i, 2) for i in range(4, long + 1, 3)])]); out["lines"].append([YELLOW, .15, .5, .4, *flat([at(1, 2), at(4, 2)])])
    out["lines"] += [[YELLOW, .15, 0, 0, *flat([side(line[i], lane(i) + .15), side(line[i], right[i] - (.2 if i == 1 else 1))])] for i in (1, 4)]
    q = line[2]; out["bikes"].append([*map(r1, side(q, lane(2) + 1.45, -.45)), turn(q)])
    for a in (6, 20):
        if a + 5 < long:
            for t, k in (("t", 0), ("r", 1)): w = (at(a + 4, k), at(a + 4, k + 1)); out["arrows"].append([t, r1((w[0][0] + w[1][0]) / 2), r1((w[0][1] + w[1][1]) / 2), turn(line[a + 4])])
    tracks(out, stop, junction, [(t, 1, lambda i, k=k: [(a + b) / 2 for a, b in zip(at(i, k), at(i, k + 1))]) for k, t in enumerate("tr")], long)
    # The red patch at the left behind the zebra; its exact place is a guess.
    surface(out, [side(line[0], left[0] + 1.1, a) for a in (7.5, 9, 11, 13)], 1.5)


def surface(out, pts, width):
    """A red surface for bicycles with yellow dashes along both edges."""
    out["lines"].append([RED, width, 0, 0, *flat(pts)])
    for s in (-1, 1): out["lines"].append([YELLOW, .12, .6, .5, *flat(shift(pts, s * (width / 2 + .1)))])


def shift(pts, d):
    res = []
    for i in range(len(pts)):
        a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]; l = math.dist(a, b); res.append((pts[i][0] - (b[1] - a[1]) / l * d, pts[i][1] + (b[0] - a[0]) / l * d))
    return res


def round_(pts, step=1.2):
    """A curve through the points."""
    out = []; p = [pts[0], *pts, pts[-1]]
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        n = max(1, int(math.dist(b, c) / step))
        for t in (k / n for k in range(n)): out.append(tuple(.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t ** 3) for i in (0, 1)))
    return out + [pts[-1]]


def post(out, line, rims, left, right, stop, junction):
    """Postkreuzung, Bahnhofquai towards the south: POST, AARAU, ROTHRIST and AARBURG. Lanes from the photo, laid into the kerbs of the world (survey before the rebuilding)."""
    n = len(left) - 1; long = min(n, 42); L = lambda i: left[i] + .15; R = lambda i: right[i] - .75; w = lambda i: R(i) - L(i)
    one, two = (lambda i: L(i) + w(i) * .295), (lambda i: L(i) + w(i) * .59); mid = [lambda i: L(i) + w(i) * .148, lambda i: L(i) + w(i) * .442, lambda i: L(i) + w(i) * .795]
    q = line[0]; out["clear"].append([r1(v) for v in (*q, long + 1, max(right) + .5, min(left) - .6)] + [1])
    # The lane POST ends where the median does; its line bends to the left round the first island, the next one round the second.
    lane_line(out, [side(line[i], one(i)) for i in range(8, long)], .15); lane_line(out, [side(line[i], two(i)) for i in range(5, long)], .15)
    a = side(line[8], one(8)); out["lines"].append([WHITE, .15, 0, 0, *flat(round_([a, side(line[5], one(5) - .5), side(line[3], one(3) - 1.6)]))])
    b = side(line[5], two(5)); out["lines"].append([WHITE, .15, 0, 0, *flat(round_([b, side(line[3], two(3) + .15), side(line[1], two(1) + .7), side(line[0], two(0) + 1.2, .8)]))])
    stopline(out, line, rims, at=8, a=L(8) + .1, b=one(8) - .2); stopline(out, line, rims, at=1, a=max(L(1), one(1) - .6), b=two(1) + .4); stopline(out, line, rims, at=1, a=two(1) + 1, b=R(1) - .1)
    names = [("POST", 0, 20, 2.2), ("AARAU", 1, 20, 2.5), ("ROTHRIST", 2, 22, 3.9), ("AARBURG", 2, 27, 3.9)]
    for text, k, i, wide in names: out["names"].append([text, *map(r1, side(line[i], mid[k](i))), turn(line[i]), wide, 2.3])
    for t, k in (("l", 0), ("l", 1), ("t", 2)): out["arrows"].append([t, *map(r1, side(line[14], mid[k](14))), turn(line[14])])
    # The cars know the same lanes; from the lane POST they pass the first island on its left, as its line shows; beside them there is room for the end of a bus.
    tracks(out, stop, junction, [(t, b, lambda i, k=k: side(line[i], mid[k](i) - (2.1 * (8 - i) / 8 if k == 0 and i < 8 else -.3 if k == 1 else 0))) for k, (t, b) in enumerate((("l", 8), ("l", 1), ("t", 1)))], long - 1)
    # White blocks along the kerb.
    out["lines"].append([WHITE, .5, .55, .55, *flat([side(line[i], right[i] - .35) for i in range(2, long, 2)])])
    # Red for bicycles round the corner to the station side, and on the far side at the kerb of the river: as in the photo, places fitted to the kerbs.
    surface(out, round_([(133.4, 74), (133.4, 80), (134.1, 84.6), (136.4, 87.9), (138.4, 89.6)]), 1.5); surface(out, [(110.9, 104), (110.9, 108), (111, 112)], 1.3)


data = dict(clear=[], holes=[], lines=[], arrows=[], names=[], bikes=[], lanes=[])
for p in json.load(open(os.path.join(HERE, "src/signals.json"))):
    before = len(data["clear"])
    for s in p["stops"]:
        lines = len(data["lines"]); approach(data, s, p)
        if len(data["lines"]) == lines and any(asphalt(p["x"] + a, p["z"] + b) for a in (0, 12, -12) for b in (0, 12, -12)): print("no paint, not on asphalt:", *s[:2])
    if len(data["clear"]) > before: data["holes"].append([p["x"], p["z"], r1(max(math.dist(s[:2], (p["x"], p["z"])) for s in p["stops"]) + 1)])
text = "{\n" + ",\n".join(f'"{k}":[' + ",\n".join(json.dumps(v, separators=(",", ":")) for v in d) + "]" for k, d in data.items()) + "\n}\n"
open(os.path.join(HERE, "src/markings.json"), "w").write(text); print({k: len(v) for k, v in data.items()}, len(text), "bytes")
