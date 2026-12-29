"""Places of the signs with the name of the town, for src/town-signs.ts: python tools/town_signs.py <folder of the whole world>

Which streets, which names: the table below. Names beyond the border come from addresses and villages of OpenStreetMap near the crossing, kilometres were measured along
its streets. Swiss rules (Signalisationsverordnung, article 50 and signals 4.27 to 4.30): white on blue on main roads, black on white on the others; the front has the
name of the place, the back the next place above and one further on below, with its distance; where two places touch, both sides show the beginning of a place.
Real signs stand where the houses begin; here they stand at the border of the game. The script finds the point on the street, the right-hand side for those who come in,
and a spot beside the roadway. Heights are not needed, the game takes them from its ground.
"""
import json
import os
import sys

import numpy as np
from shapely.geometry import LineString, Point, Polygon

sys.argv, FOLDER = sys.argv[:1], sys.argv[1]
from tiles import TILE, read_town, unpack  # noqa: E402

BEFORE = 14  # metres of street between the sign and the end of the ride
W, R, S = "Wangen b. Olten", "Rickenbach SO", "Starrkirch-Wil"
# x, z of the crossing; main road; name of the town, what stands below it; back: a string = the neighbour begins here, a list = [next place, place further on, km], None = not known
SIGNS = [
    (1457, -227, 1, "Olten", "", S), (1443, 233, 0, "Olten", "", S), (1459, 155, 0, "Olten", "", S), (1420, 310, 0, "Olten", "", S), (1392, 452, 0, "Olten", "", S), (1382, 499, 0, "Olten", "", S),
    (1195, -1986, 0, "Olten", "", "Winznau"), (1019, -2150, 0, "Trimbach", "", "Winznau"), (982, -2233, 0, "Trimbach", "", "Winznau"), (678, -2401, 0, "Trimbach", "", ["", "Mahren", 2]),
    (-1511, 527, 1, "Olten", "", W), (-1592, 473, 0, "Olten", "", W), (-1359, 754, 0, "Olten", "", [W, R, 3]), (-1946, 1175, 0, "Olten", "", [W, R, 2]), (-1570, 1757, 0, "Olten", "", [W, R, 3]), (-1463, 1960, 0, "Olten", "", [W, R, 3]),
    (313, 960, 1, "Olten", "SO", ["Aarburg", "Oftringen", 4]), (-457, 3348, 0, "Olten", "SO", ["Aarburg", "Oftringen", 2]), (-1801, 4178, 0, "Olten", "SO", None),
    (-2624, -2445, 1, "Trimbach", "", ["", "Hauenstein", 1]), (-1856, -3510, 0, "Trimbach", "", ["", "Hauenstein", 2]), (-3612, -2463, 0, "Trimbach", "", ["", "Hauenstein", 0]), (-3411, -2357, 0, "Trimbach", "", ["", "Hauenstein", 0]),
    (-3632, -2320, 0, "Trimbach", "", ["", "Hauenstein", 0]), (-1241, -3801, 0, "Trimbach", "", None), (-1632, -3771, 0, "Trimbach", "", None), (-3136, -1280, 0, "Trimbach", "", None),
]
# Between the two towns: x, z; main road; front for those who ride in the direction (dx, dz); name on the back
BETWEEN = [(-258, -675, 1, "Trimbach", "Olten", (0, -1)), (101, -671, 0, "Trimbach", "Olten", (0, -1)), (202, -870, 0, "Trimbach", "Olten", (0, -1))]
# Crossings where nothing fits by rule: the place itself [x, z, angle], None = no sign, or other distances to try (the border lies on the bridge to Winznau: the sign stands on the pavement behind it)
OTHER = {(1195, -1986): [1044.0, -1949.2, 1.857], (-1511, 527): range(4, 60, 2)}
STREETS = ("primary", "secondary", "tertiary", "unclassified", "residential", "living_street")

head, _ = read_town(FOLDER)
edge = Polygon(np.reshape(head["edge"], (-1, 2)))
lines = [(r, LineString(np.reshape(r["p"], (-1, 3))[:, [0, 2]])) for r in head["roads"] if r["k"] in STREETS and len(r["p"]) > 3]
tiles = {}


def cell(x, z):
    """Whether a post can stand there, and whether it is off the pavement."""
    key = (int(x // TILE), int(z // TILE))
    if key not in tiles:
        path = os.path.join(FOLDER, "t", "%d_%d.bin" % key)
        tiles[key] = unpack(path) if os.path.exists(path) else None
    if tiles[key] is None:
        return False, False
    h, a = tiles[key]
    c, r = int((x - key[0] * TILE) * 2), int((z - key[1] * TILE) * 2)
    solid = np.unpackbits(a["solid"], bitorder="little")[r * 512 + c]
    road, paved, _, ballast, sett, water = a["masks"].reshape(6, 528, 528)[:, r + 8, c + 8]
    return not solid and max(road, ballast, sett, water) < 90, paved < 90


def level(x, z):
    """Height of the ground above sea."""
    h, a = tiles[(int(x // TILE), int(z // TILE))]
    grid = np.cumsum(np.cumsum(a["height"].reshape(131, 131), 0, dtype=np.uint16), 1, dtype=np.uint16)  # the file has differences
    return head["base"] + grid[int((z % TILE) / 2) + 1, int((x % TILE) / 2) + 1] / 100


def hidden(at, d):
    """Whether a crown hides the board from somebody on the street 15 m before or behind it."""
    key = (int(at[0] // TILE), int(at[1] // TILE))
    if not tiles.get(key):
        return False
    t = tiles[key][1]["trees"].reshape(-1, 4)
    p = np.column_stack([t[:, 0] / 20 + key[0] * TILE + TILE / 2, t[:, 2] / 20 + key[1] * TILE + TILE / 2])
    wide = t[:, 3].astype(np.uint16) / 100 * np.where(tiles[key][1]["treeKind"] == 4, 0.5, 0.25)  # shrubs are green down to the ground
    for way in (LineString([at - d * 15 + np.array([d[1], -d[0]]) * 3, at]), LineString([at + d * 15 + np.array([d[1], -d[0]]) * 3, at])):
        near = [way.distance(Point(q)) for q in p]
        if (np.array(near) < wide + 0.2).any():
            return True
    return False


def spot(x, z, inward, tries):
    """The first distance along the street with a good spot on the right, else the best there is: not on bridges, not behind a wall."""
    found = [place(x, z, inward, back) for back in tries]
    return next((f for f in found if f[2] and f[2][0] < 3.5), min(found, key=lambda f: f[2][0] if f[2] else 1e9))


def place(x, z, inward, back):
    """Point beside the street and the direction (dx, dz) in which one comes in there."""
    here = Point(x, z)
    r, line = min(lines, key=lambda q: q[1].distance(here))
    assert line.distance(here) < 4, (x, z, line.distance(here))
    s = line.project(here)
    ahead = line.interpolate(min(line.length, s + 4))
    behind = line.interpolate(max(0, s - 4))
    d = np.array([ahead.x - behind.x, ahead.y - behind.y])
    d /= np.hypot(*d)
    if d @ inward < 0:
        d = -d
    q = np.array([line.interpolate(s).x, line.interpolate(s).y])
    if back:  # further along whatever street goes on there
        t = q + d * back
        r, line = min(lines, key=lambda k: k[1].distance(Point(t)))
        s = line.project(Point(t))
        a, b = line.interpolate(max(0, s - 3)), line.interpolate(min(line.length, s + 3))
        e = np.array([b.x - a.x, b.y - a.y])
        e /= np.hypot(*e)
        d = e if e @ d > 0 else -e
        q = np.array([line.interpolate(s).x, line.interpolate(s).y])
    points = np.reshape(r["p"], (-1, 3))
    high = np.interp(line.project(Point(q)), np.r_[0, np.cumsum(np.hypot(*np.diff(points[:, [0, 2]], axis=0).T))], points[:, 1])
    side = np.array([-d[1], d[0]])  # right-hand side; z grows to the south
    best = None
    for hand in (1, -1):
        for off in np.arange(r["w"] / 2 + 1.1, r["w"] / 2 + 4.7, 0.3):
            posts = [cell(*(q + side * hand * (off + k))) for k in (-0.65, 0, 0.65)]
            at = q + side * hand * off
            clear = [cell(*(at + side * k + d * e))[0] for k in (-1, 1) for e in (-0.6, 0.6)]
            # Next to the street, not below its bridge or up on a bank.
            if all(p[0] for p in posts) and all(clear[2:] if hand > 0 else clear[:2]) and abs(level(*at) - high) < 1.2:
                cost = off - r["w"] / 2 + 2 * sum(not p[1] for p in posts) / 3 + (0 if hand > 0 else 6) + (4 if hidden(q + side * hand * off, d) else 0)
                if best is None or cost < best[0]:
                    best = (cost, q + side * hand * off, hand)
    return r, d, best


out = []
for x, z, main, name, below, back in SIGNS:
    own = OTHER.get((x, z), range(BEFORE, 100, 6))
    if own is None:
        continue
    if isinstance(own, list):
        out.append([*own, main, name, below, back])
        print("by hand", name, back, own)
        continue
    here = Point(x, z)
    near = edge.exterior.interpolate(edge.exterior.project(here))
    probe = np.array([[np.cos(a), np.sin(a)] for a in np.arange(0, 6.28, 0.2)])
    inward = sum(p for p in probe if edge.contains(Point(x + p[0] * 25, z + p[1] * 25)))
    r, d, best = spot(near.x, near.y, inward, own)
    if best is None:
        print("NO ROOM", x, z, r["n"])
        continue
    out.append([*np.round(best[1], 2).tolist(), round(float(np.arctan2(-d[0], -d[1])), 3), main, name, below, back])
    print(f"{r['k'][:5]:6}{r['n'] or '-':28}{name:9}{str(back):42} ({best[1][0]:.0f}, {best[1][1]:.0f}) beside {best[0]:.1f} {'right' if best[2] > 0 else 'LEFT'}  to the edge {edge.exterior.distance(Point(best[1])):.0f}")
for x, z, main, name, back, inward in BETWEEN:
    r, d, best = spot(x, z, np.array(inward), (0, 6, -6, 12, -12, 18, -18, 26, -26, 34, -34))
    if best is None:  # the border lies on a bridge
        r, d, best = spot(x, z, np.array(inward), [k * s for k in range(38, 100, 4) for s in (-1, 1)])
    if best is None:
        print("NO ROOM", x, z, r["n"])
        continue
    out.append([*np.round(best[1], 2).tolist(), round(float(np.arctan2(-d[0], -d[1])), 3), main, name, "", back])
    print("between", r["n"], best[1].round(), "right" if best[2] > 0 else "LEFT")
path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "town-signs.json")
with open(path, "w") as f:
    f.write("[\n" + ",\n".join(json.dumps(s, ensure_ascii=False) for s in out) + "\n]\n")
print(len(out), "signs")
