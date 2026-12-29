#!/usr/bin/env python3
"""Traffic lights: groups the signals of OpenStreetMap into installations and gives each a fixed programme. Writes src/signals.json.

    python3 tools/signals.py [--osm data/raw/osm/area.json] [--out src/signals.json]

An installation is a group of nodes highway=traffic_signals (one stop line for each approach) and of crossings with signals. Two streams
conflict if any of the ways their vehicles may take through the junction come too close, or lead over the crossing. The programme gives
green to sets of streams without conflicts, one after the other; the times are invented. Lanes for different turns are streams of their own, with
their own heads and green, where the cars of the game know the lanes (tools/markings.py paints them and complains if a list here does not fit). Such a
programme is taken only if nobody waits longer for it than with one green for each approach. The world build is not touched: src/signals.ts looks for the kerbs itself. Coordinates are those of the game, x to the east and z to the south; directions are those of travel."""
import argparse
import json
import math
import random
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
LANES = {(121, 88): ["l", "l", "t"], (139, 99): ["l", "r"], (-118, -181): ["t", "r"],  # from photographs or the shape of the junction, where the map says nothing
         (-1082, 170): ["l", "tr"], (-1086, 197): [""], (-934, 240): ["lr"], (-404, 376): ["l", "tr"]}  # too narrow in the game for the lanes of the map
WHOLE = [(39, -191), (144, -180), (37, 2284), (49, 2248)]  # approaches whose lanes are not painted, on a bridge or at the edge of the world: all lanes together
CLOSE = [((-957, 237), "ltr", (-931, 223), "t"), ((-1234, 286), "l", (-1241, 312), "r")]  # ways that come nearer to each other in the narrow streets of the game than they seem to here: approach and turns, twice
LOOKS = {(-144, -179): "arms", (127, 102): "plates"}  # City-Kreuzung: arms over the lanes; Postkreuzung: posts with arrow plates; elsewhere simple posts
IGNORED = {"bus_priority", "blinker"}
STOP, KERB = 4.0, 9.0  # stop line before the middle of a crossing; before the middle of a junction without one
LONGER, WORTH = 3, 5  # seconds: no red may grow by more than this through a new programme, and some red has to shrink by so much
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
            known = arrows(w["tags"], step > 0)
            turns = next((v for c, v in LANES.items() if math.dist(c, (x, z)) < 6), None) or known
            stops.append(dict(p=(x, z), d=(u[0] * k, u[1] * k), t=w["tags"], turns=turns, many=max(len(known), len(turns)) > 1))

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

        def letter(a, b):
            """Whether one turns left, straight on or right from direction a to b; as `turning` in src/lanes.ts."""
            w = math.degrees(math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]))
            return "l" if w < -45 else "r" if w > 45 else "t"

        for w in walks:
            o = w["wide"] / 2
            w["line"] = LineString([right(w["p"], w["d"], -o), right(w["p"], w["d"], o)])

        def split(apart):
            """The streams on wheels. `apart`: lanes that share a turn go together, others apart; a turn without an arrow belongs to the outermost lane on that side. Otherwise one stream for each approach."""
            streams = []
            for k, s in enumerate(stops):
                turns, groups = s["turns"], []
                whole = not apart or "" in turns or any(math.dist(q, s["p"]) < 3 for q in WHOLE)
                for i, t in enumerate(turns):
                    old = next((g for g in groups if whole or set(t) & set("".join(turns[j] for j in g))), None)
                    old.append(i) if old else groups.append([i])
                known = set("".join(turns))
                for g in groups:
                    mine = set("".join(turns[i] for i in g)) | ({"l"} - known if 0 in g else set()) | ({"t", "r"} - known if len(turns) - 1 in g else set())
                    bends = [bezier(right(s["p"], s["d"], o), s["d"], right(p, d, 2.2), d) for p, d in exits for o in ([2.2] if len(groups) == 1 else [1.7 + 3 * i for i in g])
                             if (p[0] - s["p"][0]) * s["d"][0] + (p[1] - s["p"][1]) * s["d"][1] > 2 and s["d"][0] * d[0] + s["d"][1] * d[1] > -0.8 and (len(groups) == 1 or letter(s["d"], d) in mine)]
                    streams.append(dict(s, ways=bends, stop=k, lanes=g))
            return streams

        def design(streams, limits=None):
            """Phases, length of the cycle and green for some streams on wheels and all on foot. Without `limits` the busiest go first; with them it is the best of many
            orders in which nobody has a longer red than that, None if there is none."""
            m, streams = len(streams), streams + walks
            n = len(streams)

            def fight(i, j):
                a, b = streams[i], streams[j]
                if i >= m and j >= m:
                    return False
                if j < m:
                    ahead = lambda a, b: math.dist(a["p"], b["p"]) < 3 and a["d"][0] * b["d"][0] + a["d"][1] * b["d"][1] < 0  # face to face at a lone light
                    word = lambda s: set("".join(s["turns"][k] for k in s["lanes"])) or set("ltr")
                    if any(math.dist(u["p"], p) < 3 and math.dist(v["p"], q) < 3 and word(u) & set(s) and word(v) & set(t) for p, s, q, t in CLOSE for u, v in ((a, b), (b, a))):
                        return True
                    return a["stop"] != b["stop"] and not ahead(a, b) and any(p.distance(q) < 2.4 for p in a["ways"] for q in b["ways"])
                rel = (b["p"][0] - a["p"][0], b["p"][1] - a["p"][1])
                own = abs(a["d"][0] * rel[0] + a["d"][1] * rel[1]) < 9 and abs(a["d"][0] * rel[1] - a["d"][1] * rel[0]) < 4
                return own or any(p.distance(b["line"]) < 1.5 for p in a["ways"])

            foe = [[i != j and (fight(min(i, j), max(i, j))) for j in range(n)] for i in range(n)]
            rank = lambda i: max(MAIN.get(streams[i]["t"]["highway"], 1), 1 + streams[i]["many"]) if i < m else 0

            def sets(order):
                """Sets of streams without conflicts, until everybody has had green; `order` says who comes first."""
                left, phases = set(range(n)), []
                while left:
                    now = [next(i for i in order if i in left)]
                    for i in sorted(order, key=lambda i: i not in left):
                        if i not in now and not any(foe[i][j] for j in now):
                            now.append(i)
                    phases.append(sorted(now))
                    left -= set(now)
                return phases

            def programme(phases):
                """Length of the cycle and the green of every stream."""
                lone = len(phases) == 1  # nothing conflicts that we know of: a bus or a gate, now and then
                t, spans, seen = 0.0, [], set()
                for number, ph in enumerate(phases):
                    on = phases[(number + 1) % len(phases)]  # who goes on in the next phase needs no time to clear
                    cars = [i for i in ph if i < m]
                    fresh = [i for i in cars if i not in seen] or cars
                    green = max([{3: 15, 2: 12, 1: 8}[max(1, rank(i))] for i in fresh], default=WALK)
                    if not cars or any(i >= m for i in ph):
                        green = max(green, WALK)
                    green = 90 if lone else green  # a gate or a tunnel is nearly always open
                    spans.append((t, t + green))
                    seen |= set(ph)
                    # Vehicles: amber and a clear junction. On foot: whoever has begun gets across.
                    t += green + READY + max(AMBER + CLEAR if any(i not in on for i in cars) else 0, max([streams[i]["wide"] / PACE for i in ph if i >= m and i not in on], default=0))
                cycle, out = math.ceil(t + 8 * lone), []
                for i in range(n):  # one interval for each: the longest row of phases that follow each other
                    best = None
                    for q in range(len(phases)):
                        k = 0
                        while k < len(phases) and i in phases[(q + k) % len(phases)]:
                            k += 1
                        if k and not lone:
                            e = q + k - 1
                            a, b = spans[q][0], spans[e % len(phases)][1] + cycle * (e >= len(phases))
                            if best is None or b - a > best[1] - best[0]:
                                best = (a, min(b, a + cycle - AMBER - READY - 1))
                    out.append(best or spans[0])
                return cycle, out

            orders = [sorted(range(n), key=lambda i: (-rank(i), i))]
            if limits:  # by trial: whatever makes the cycle shorter and the waits less long
                dice = random.Random(1)
                orders += [dice.sample(range(n), n) for _ in range(3000)]
            best = None
            for order in orders:
                phases = sets(order)
                cycle, span = programme(phases)
                red = [cycle - b + a for a, b in span]
                if limits and any(u > v for u, v in zip(red, limits)):
                    continue
                pain = (sum(v * max(1, rank(i)) for i, v in enumerate(red)), cycle)
                if best is None or pain < best[0]:
                    best = (pain, phases, cycle, span, red)
            return best and best[1:]

        # One green for each approach, as long as nothing better is found; then with the lanes apart.
        streams = split(False)
        phases, cycle, span, red = design(streams)
        fine = split(True)
        before = [red[s["stop"]] for s in fine] + red[len(stops):]
        found = design(fine, [v + LONGER for v in before]) if len(fine) > len(stops) else None
        news = found and max(a - b for a, b in zip(before, found[3])) >= WORTH
        if news:
            streams, (phases, cycle, span, red) = fine, found
        m = len(streams)
        r = lambda v, k=1: round(float(v), k)
        cx, cz = np.mean([s["p"] for s in stops + walks], axis=0)

        def times(k):
            """Green of an approach, that of its straight on or rightmost lane; then the arrows; then the green of every lane, if they differ."""
            mine = [i for i in range(m) if streams[i]["stop"] == k]
            lanes = {j: [r(v) for v in span[i]] for i in mine for j in streams[i]["lanes"]}
            main = next((i for i in mine if any("t" in streams[i]["turns"][j] for j in streams[i]["lanes"])), mine[-1])
            return [*map(r, span[main]), "|".join(stops[k]["turns"])] + ([[lanes[j] for j in sorted(lanes)]] if len({tuple(v) for v in lanes.values()}) > 1 else [])

        out.append(dict(x=r(cx), z=r(cz), look=next((v for c, v in LOOKS.items() if math.dist(c, (cx, cz)) < 20), ""), cycle=cycle, shift=int(abs(cx * 7 + cz * 13)) % cycle,
                        stops=[[r(s["p"][0]), r(s["p"][1]), r(s["d"][0], 3), r(s["d"][1], 3), *times(k)] for k, s in enumerate(stops)],
                        walks=[[r(w["p"][0]), r(w["p"][1]), r(w["d"][0], 3), r(w["d"][1], 3), *map(r, span[m + i]), r(w["wide"] / PACE)] for i, w in enumerate(walks)]))
        word = lambda i: f"w{i - m}" if i >= m else str(streams[i]["stop"]) + ("" if len(streams[i]["lanes"]) == len(streams[i]["turns"]) else "".join(sorted({c for j in streams[i]["lanes"] for c in streams[i]["turns"][j]})))
        print(f"({cx:.0f}, {cz:.0f}) cycle {cycle:3d} s, {len(phases)} phases", [[word(i) for i in ph] for ph in phases])
        if news:
            print("    new programme, longest red before and now:", ", ".join(f"{word(i)} {a:.0f} {b:.0f}" for i, (a, b) in enumerate(zip(before, red))))
    out.sort(key=lambda q: (q["z"], q["x"]))
    Path(arg.out).write_text("[\n" + ",\n".join(json.dumps(q, separators=(",", ":")) for q in out) + "\n]\n")
    print(len(out), "installations,", sum(len(q["stops"]) for q in out), "approaches,", sum(len(q["walks"]) for q in out), "crossings,", Path(arg.out).stat().st_size, "bytes")


if __name__ == "__main__":
    main()
