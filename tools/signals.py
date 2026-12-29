#!/usr/bin/env python3
"""Traffic lights: groups the signals of OpenStreetMap into installations and gives each a fixed programme. Writes src/signals.json.

    python3 tools/signals.py [--osm data/raw/osm/area.json] [--out src/signals.json]

An installation is a group of nodes highway=traffic_signals (one stop line for each approach) and of crossings with signals. Two streams
conflict if any of the ways their vehicles may take through the junction come too close, or lead over the crossing. The programme gives
green to sets of streams without conflicts, one after the other; the times are invented. The world build is not touched: src/signals.ts looks
for the kerbs itself. Coordinates are those of the game, x to the east and z to the south; directions are those of travel."""
import argparse
import json
import math
from collections import defaultdict
from pathlib import Path

import numpy as np
from pyproj import Transformer
from shapely.geometry import LineString, MultiPoint, Point

ROOT = Path(__file__).resolve().parent.parent
OE, ON = 2635200, 1244500  # as in build_world.py
CARS = {"primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "primary_link", "secondary_link", "tertiary_link"}
MAIN = {"primary": 3, "primary_link": 3, "secondary": 2, "secondary_link": 2, "tertiary": 2, "tertiary_link": 2}
AREA = (-1800, -3600, 2300, 2300)  # around Olten and Trimbach: what lies further away is not in the game
NEAR = 38  # metres between two nodes of one installation
JOINED = [((-869, -92), (-823, -77))]  # one junction, although its nodes lie further apart
LANES = {(121, 88): ["l", "l", "t"], (139, 99): ["l", "r"], (-118, -181): ["t", "r"]}  # from photographs or the shape of the junction, where the map says nothing
LOOKS = {(-144, -179): "arms", (127, 102): "plates"}  # City-Kreuzung: arms over the lanes; Postkreuzung: posts with arrow plates; elsewhere simple posts
IGNORED = {"bus_priority", "blinker"}
STOP, KERB = 4.0, 9.0  # stop line before the middle of a crossing; before the middle of a junction without one
AMBER, CLEAR, READY, WALK, PACE = 3, 2, 1, 6, 1.15  # seconds; metres a second on foot


def arrows(tags, forward):
    """What the lanes of an approach are for: one word for each lane, from the left; letters l, t, r."""
    way = "forward" if forward else "backward"
    text = tags.get(f"turn:lanes:{way}") or (tags.get("turn:lanes") if tags.get("oneway") == "yes" or forward else None)
    if text:
        return ["".join(k for k, w in (("l", "left"), ("t", "through"), ("r", "right")) if w in lane) or "t" for lane in text.split("|")]
    lanes = int(tags.get("lanes", 0) or 0)
    n = int(tags.get(f"lanes:{way}", 0) or 0) or (lanes if tags.get("oneway") == "yes" else lanes // 2)
    return [""] * max(1, n)


def bezier(a, da, b, db):
    k = 0.45 * math.dist(a, b)
    p = np.array([a, (a[0] + da[0] * k, a[1] + da[1] * k), (b[0] - db[0] * k, b[1] - db[1] * k), b])
    t = np.linspace(0, 1, 24)[:, None]
    return LineString((1 - t) ** 3 * p[0] + 3 * (1 - t) ** 2 * t * p[1] + 3 * (1 - t) * t ** 2 * p[2] + t ** 3 * p[3])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--osm", default=ROOT / "data/raw/osm/area.json")
    ap.add_argument("--out", default=ROOT / "src/signals.json")
    arg = ap.parse_args()
    turn = Transformer.from_crs(4326, 2056, always_xy=True)
    place = lambda lon, lat: (lambda e, n: (e - OE, ON - n))(*turn.transform(lon, lat))
    elements = json.load(open(arg.osm))["elements"]
    ways = [w for w in elements if w["type"] == "way" and w.get("geometry") and w.get("tags", {}).get("highway") in CARS | {"service"}]
    at = defaultdict(list)
    for w in ways:
        w["p"] = [place(g["lon"], g["lat"]) for g in w["geometry"]]
        for i, n in enumerate(w["nodes"]):
            at[n].append((w, i))
    nodes = []
    for e in elements:
        t = e.get("tags", {})
        if e["type"] != "node" or not at[e["id"]]:
            continue
        light = t.get("highway") == "traffic_signals" and t.get("traffic_signals") not in IGNORED
        walk = t.get("crossing") == "traffic_signals" or t.get("crossing:signals") == "yes"
        x, z = place(e["lon"], e["lat"])
        if (light or walk) and AREA[0] < x < AREA[2] and AREA[1] < z < AREA[3]:
            nodes.append(dict(id=e["id"], t=t, p=(x, z), light=light, walk=walk))

    group = list(range(len(nodes)))
    root = lambda i: i if group[i] == i else root(group[i])
    for i, a in enumerate(nodes):
        for j in range(i):
            b = nodes[j]
            if math.dist(a["p"], b["p"]) < NEAR or any({True} == {min(math.dist(q["p"], c) for q in (a, b)) < 14 for c in pair} for pair in JOINED):
                group[root(i)] = root(j)
    groups = defaultdict(list)
    for i, n in enumerate(nodes):
        groups[root(i)].append(n)

    def along(w, i, step, d):
        """The point and direction of travel `d` metres from node i of a way, `step` 1 with its points or -1; the end of the way at the latest."""
        p, k = w["p"], i
        while 0 <= k + step < len(p):
            l = math.dist(p[k], p[k + step])
            u = ((p[k + step][0] - p[k][0]) / (l or 1), (p[k + step][1] - p[k][1]) / (l or 1))
            if d <= l or not 0 <= k + 2 * step < len(p):
                return (p[k][0] + u[0] * min(d, l), p[k][1] + u[1] * min(d, l)), u
            d -= l
            k += step

    out = []
    for g in groups.values():
        stops, walks = [], []
        crossings = [n for n in g if n["walk"]]

        def stop(w, i, step, back):
            """An approach whose drivers come along `w` in the direction `step` and stop `back` metres before node i, or before a crossing there."""
            if (step < 0 and w["tags"].get("oneway") == "yes") or not 0 <= i - step < len(w["p"]):
                return
            line, here = LineString(w["p"]), Point(w["p"][i])
            s = line.project(here)
            own = [(line.project(Point(c["p"])) - s) * step for c in crossings if line.distance(Point(c["p"])) < 1.5]
            for c in own:
                if -26 < c < 14:  # the zebra of this approach
                    back = max(back, STOP - c) if back != KERB else STOP - c
            (x, z), u = along(w, i, -step, max(0, back)) if back > 0 else along(w, i, step, -back)
            k = -1 if back > 0 else 1
            stops.append(dict(p=(x, z), d=(u[0] * k, u[1] * k), t=w["tags"], turns=next((v for c, v in LANES.items() if math.dist(c, (x, z)) < 6), None) or arrows(w["tags"], step > 0)))

        for n in g:
            here = [(w, i) for w, i in at[n["id"]]]
            if n["light"]:
                sides = [(w, i, s) for w, i in here for s in (1, -1) if 0 <= i - s < len(w["p"])]
                way = n["t"].get("traffic_signals:direction", n["t"].get("direction"))
                if way in ("forward", "backward"):
                    w, i = next(((w, i) for w, i in here if 0 < i < len(w["p"]) - 1), here[0])
                    stop(w, i, 1 if way == "forward" else -1, 0)
                else:  # in the middle of a junction, or a lone one for both directions
                    for w, i, s in sides:
                        if w["tags"]["highway"] in CARS:
                            stop(w, i, s, KERB if len(sides) > 2 else 3 if n["walk"] else 1)
            if n["walk"]:
                w, i = next((q for q in here if q[0]["tags"]["highway"] in CARS), (None, 0))
                if w:
                    _, u = along(w, i, 1 if i < len(w["p"]) - 1 else -1, 1)
                    walks.append(dict(p=n["p"], d=u, w=w, wide=3.3 * max(2, int(w["tags"].get("lanes", 0) or 0))))
        if not stops:  # a crossing with lights in the middle of a street
            for n in crossings:
                w, i = at[n["id"]][0]
                stop(w, i, 1, STOP), stop(w, i, -1, STOP)
        # Where streets leave the junction: at the edge of the ground between all stop lines and crossings.
        hull = MultiPoint([s["p"] for s in stops] + [w["p"] for w in walks]).buffer(6).convex_hull
        exits = []
        for w in ways:
            if w["tags"]["highway"] == "service":
                continue
            line = LineString(w["p"])
            if not line.crosses(hull.exterior):
                continue
            cut = line.intersection(hull.exterior)
            for q in getattr(cut, "geoms", [cut]):
                s = line.project(q)
                a, b = line.interpolate(max(0, s - 1)), line.interpolate(min(line.length, s + 1))
                l = a.distance(b) or 1
                u = ((b.x - a.x) / l, (b.y - a.y) / l)
                out_ = 1 if hull.contains(a) and not hull.contains(b) else -1
                if out_ < 0 and w["tags"].get("oneway") == "yes":
                    continue
                exits.append(((q.x, q.y), (u[0] * out_, u[1] * out_)))
        right = lambda p, d, o: (p[0] - d[1] * o, p[1] + d[0] * o)
        for s in stops:
            s["ways"] = [bezier(right(s["p"], s["d"], 2.2), s["d"], right(p, d, 2.2), d) for p, d in exits
                         if (p[0] - s["p"][0]) * s["d"][0] + (p[1] - s["p"][1]) * s["d"][1] > 2 and s["d"][0] * d[0] + s["d"][1] * d[1] > -0.8]
        for w in walks:
            o = w["wide"] / 2
            w["line"] = LineString([right(w["p"], w["d"], -o), right(w["p"], w["d"], o)])
        streams = stops + walks
        n, m = len(streams), len(stops)

        def fight(i, j):
            a, b = streams[i], streams[j]
            if i >= m and j >= m:
                return False
            if j < m:
                ahead = lambda a, b: math.dist(a["p"], b["p"]) < 3 and a["d"][0] * b["d"][0] + a["d"][1] * b["d"][1] < 0  # face to face at a lone light
                return not ahead(a, b) and any(p.distance(q) < 2.4 for p in a["ways"] for q in b["ways"])
            rel = (b["p"][0] - a["p"][0], b["p"][1] - a["p"][1])
            own = abs(a["d"][0] * rel[0] + a["d"][1] * rel[1]) < 9 and abs(a["d"][0] * rel[1] - a["d"][1] * rel[0]) < 4
            return own or any(p.distance(b["line"]) < 1.5 for p in a["ways"])

        foe = [[i != j and (fight(min(i, j), max(i, j))) for j in range(n)] for i in range(n)]
        # Sets of streams without conflicts, the busiest first, until everybody has had green.
        rank = lambda i: max(MAIN.get(streams[i]["t"]["highway"], 1), 2 if len(streams[i]["turns"]) > 1 else 1) if i < m else 0
        left, phases = set(range(n)), []
        while left:
            first = max(left, key=lambda i: (rank(i), -i))
            now = [first]
            for i in sorted(range(n), key=lambda i: (i not in left, -rank(i), i)):
                if i not in now and not any(foe[i][j] for j in now):
                    now.append(i)
            phases.append(sorted(now))
            left -= set(now)
        lone = len(phases) == 1  # nothing conflicts that we know of: a bus or a gate, now and then
        t, spans = 0.0, defaultdict(list)
        for number, ph in enumerate(phases):
            on = phases[(number + 1) % len(phases)]  # who goes on in the next phase needs no time to clear
            cars = [i for i in ph if i < m]
            fresh = [i for i in cars if not spans[i]] or cars
            green = max([{3: 15, 2: 12, 1: 8}[max(1, rank(i))] for i in fresh], default=WALK)
            if not cars or any(i >= m for i in ph):
                green = max(green, WALK)
            green = 90 if lone else green  # a gate or a tunnel is nearly always open
            for i in ph:
                spans[i].append([t, t + green])
            # Vehicles: amber and a clear junction. On foot: whoever has begun gets across.
            t += green + READY + max(AMBER + CLEAR if any(i not in on for i in cars) else 0, max([streams[i]["wide"] / PACE for i in ph if i >= m and i not in on], default=0))
        if lone:
            t += 8
        cycle = math.ceil(t)

        def span(i):
            """One interval of green: phases that follow each other without a break for this stream are joined."""
            l = spans[i]
            k = 0
            whole = l[0][:]
            order = [next(q for q, ph in enumerate(phases) if abs(s[0] - starts[q]) < 1e-6) for s in l]
            while k + 1 < len(l) and order[k + 1] == order[k] + 1:
                k += 1
                whole[1] = l[k][1]
            if order[-1] == len(phases) - 1 and order[0] == 0 and len(l) > 1 and k < len(l) - 1:  # round the end of the cycle
                k = len(l) - 1
                while order[k - 1] == order[k] - 1:
                    k -= 1
                whole = [l[k][0], whole[1] + cycle]
            return whole

        starts = [0.0] * len(phases)
        for q, ph in enumerate(phases):
            starts[q] = min(s[0] for i in ph for s in spans[i] if sum(1 for r in range(q) if i in phases[r]) == spans[i].index(s))
        r = lambda v, k=1: round(float(v), k)
        cx, cz = np.mean([s["p"] for s in streams], axis=0)
        order = [round(spans[i][0][0]) for i in range(n)]
        out.append(dict(x=r(cx), z=r(cz), look=next((v for c, v in LOOKS.items() if math.dist(c, (cx, cz)) < 20), ""), cycle=cycle, shift=int(abs(cx * 7 + cz * 13)) % cycle,
                        stops=[[r(s["p"][0]), r(s["p"][1]), r(s["d"][0], 3), r(s["d"][1], 3), *map(r, span(i)), "|".join(s["turns"])] for i, s in enumerate(stops)],
                        walks=[[r(w["p"][0]), r(w["p"][1]), r(w["d"][0], 3), r(w["d"][1], 3), *map(r, span(m + i)), r(w["wide"] / PACE)] for i, w in enumerate(walks)],
                        foes=[[i, j] for i in range(n) for j in range(i) if foe[i][j]]))
        print(f"({cx:.0f}, {cz:.0f}) cycle {cycle:3d} s, {len(phases)} phases", [[("w" if i >= m else "") + str(i - m if i >= m else i) for i in ph] for ph in phases], "exits", len(exits), order)
    out.sort(key=lambda q: (q["z"], q["x"]))
    Path(arg.out).write_text("[\n" + ",\n".join(json.dumps(q, separators=(",", ":")) for q in out) + "\n]\n")
    print(len(out), "installations,", sum(len(q["stops"]) for q in out), "approaches,", sum(len(q["walks"]) for q in out), "crossings,", Path(arg.out).stat().st_size, "bytes")


if __name__ == "__main__":
    main()
