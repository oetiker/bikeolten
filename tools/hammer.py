"""Stadtteilverbindung Hammer: the new link for bikes and people below the station Olten Hammer (src/hammer-plan.json, src/hammer.ts).

The structure from bank to slope is one more tunnel entry (see tools/tunnels.py and src/tunnels.ts) that is `open` at both ends, its two bridges are decks,
and the quarter at the far end is filled up to the height of the bridge. Local axes: x east, z south; plan axes: u along the link, v to the right of it.
"""
import json
import math
import os

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box

import quay

with open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "hammer-plan.json")) as f:
    PLAN = json.load(f)
O, D = np.array(PLAN["origin"]), np.array(PLAN["along"]) / np.hypot(*PLAN["along"])
R = np.array([-D[1], D[0]])


def xz(u, v):
    u, v = np.asarray(u, float), np.asarray(v, float)
    return O[0] + D[0] * u + R[0] * v, O[1] + D[1] * u + R[1] * v


def uv(x, z):
    x, z = np.asarray(x, float) - O[0], np.asarray(z, float) - O[1]
    return x * D[0] + z * D[1], x * R[0] + z * R[1]


def bent(at, w, u):
    """Straight pieces between the points `at` and beyond them, rounded over `w` metres on both sides of every corner. The same in src/hammer.ts."""
    at, u = np.array(at, float), np.asarray(u, float)
    g = np.diff(at[:, 1]) / np.diff(at[:, 0])
    h = at[0, 1] + g[0] * (u - at[0, 0])
    for a, b, c in zip(at[1:-1, 0], g, g[1:]):
        t = u - a
        h = h + (c - b) * np.where(t <= -w, 0, np.where(t >= w, t, (t + w) ** 2 / (4 * w)))
    return h


def level(u):
    """Height of the way."""
    return bent(PLAN["profile"]["at"], PLAN["profile"]["round"], u)


def dip(u):
    """How much deeper the side of the bikes lies below the stairs."""
    (a, b, c, d), deep = PLAN["dip"]["at"], PLAN["dip"]["deep"]
    return bent([[a - 99, 0], [a, 0], [b, deep], [c, deep], [d, 0], [d + 99, 0]], PLAN["dip"]["round"], u)


def top(u):
    """Upper edge of the walls at the mouths: from the roof down to a low kerb, like wings. The same in src/hammer.ts."""
    w, u = PLAN["wing"], np.asarray(u, float)
    t = np.maximum(*((u - w[k][0]) / (w[k][1] - w[k][0]) for k in ("north", "south"))).clip(0, 1)
    low = level(u) + w["kerb"]
    return low + (w["roof"] - low) * (1 - t) ** w["curve"]


def line(name, u):
    p = np.array(PLAN[name])
    return np.interp(u, p[:, 0], p[:, 1])


def ring(points):
    p = np.array(points, float)
    return Polygon(np.column_stack(xz(p[:, 0], p[:, 1])))


def rect(u0, u1, v0, v1):
    return ring([(u0, v0), (u1, v0), (u1, v1), (u0, v1)])


FIND = [round(float(c), 2) for c in (xz(118, 0)[0], level(118) + 0.0, xz(118, 0)[1])]


def between(u0, u1, more=0.0):
    """The way from wall to wall."""
    u = np.unique(np.r_[u0, [q[0] for k in ("left", "right") for q in PLAN[k] if u0 < q[0] < u1], u1])
    return ring([*zip(u, line("left", u) - more), *zip(u[::-1], line("right", u[::-1]) + more)])


def flat(p, digits=2):
    return np.asarray(p, float).round(digits).ravel().tolist()


def standing(x, z):
    """Whether a house at this place (local axes) has to go: the round pavilion above the old stairs."""
    return any(math.hypot(x - a, z - b) < r for a, b, r in PLAN["gone"])


def holes():
    """Where the ground is open: above both mouths, above the stairs to platform 1 and those to platform 2/3."""
    (a, b), (c, d), arc, t = PLAN["tube"], PLAN["covered"], PLAN["arc"], PLAN["wall"]
    left, right = line("left", c) - t, line("right", c) + t
    front = [(c + arc * math.sqrt(max(0, 1 - s * s)), (left + right) / 2 + s * (right - left) / 2) for s in np.linspace(-1, 1, 13)]
    s = PLAN["stairs"]
    one, two, mid = s["one"], s["two"], s["middle"]
    return [ring([(a, left), *front, (a, right)]), between(d, b, t),
            rect(one["room"][0] - 0.3, one["room"][1] + 0.3, one["room"][2] + 0.3, one["end"] + 0.3),
            ring([(two["at"][0] - 1.7, two["up"][0] + 2.5), (two["at"][0] + 1.7, two["up"][0] + 2.5), (two["at"][1] + 1.7, two["up"][1]), (two["at"][1] - 1.7, two["up"][1])]),
            rect(mid["landing"][0] - 0.2, mid["landing"][1] + 0.2, mid["up"][1], 0.4)]


def way(points, step, tube, name, kind, width, low=0.0):
    """An entry for the streets of the game; parts below the ground carry the number of the tunnel."""
    p = LineString(points)
    n = max(1, int(round(p.length / step)))
    q = np.array(sorted({*np.linspace(0, p.length, n + 1), *(p.project(Point(c)) for c in points)}))
    q = q[np.r_[True, np.diff(q) > 0.3]]
    q = np.array([p.interpolate(s).coords[0] for s in q])
    x, z = xz(q[:, 0], q[:, 1])
    h = level(q[:, 0]) - low * dip(q[:, 0])
    return dict(k=kind, n=name, w=width, o=0, b=0, l=0, c=0, t=tube, p=flat(np.column_stack([x, h, z])), wide=[width] * len(x))


def add(dem, x0, z0, step, roads, decks, tunnels, solid, mask, trees, objects, base):
    """Changes everything in place except the trees, which are returned."""
    a, b = PLAN["tube"]
    # --- ground: the quarter is filled up behind the bridge, the passage beside the houses is level ---
    land = PLAN["landing"]
    rows, cols = dem.shape
    x, z = np.meshgrid(x0 + (np.arange(cols) + 0.5) * step, z0 + (np.arange(rows) + 0.5) * step)
    near = (np.abs(x - O[0]) < 220) & (np.abs(z - O[1]) < 220)
    i, j = np.nonzero(near)
    u, v = uv(x[near], z[near])
    shift = 0.13 * (u - land["front"])
    plateau = ring([(land["fill"], land["v"][0]), (land["to"] - 4, land["v"][0] + 5), (land["to"] - 4, land["v"][1] + 5), (land["fill"], land["v"][1])])
    corridor = LineString([(PLAN["ways"]["cycle"][k][0], PLAN["ways"]["cycle"][k][1]) for k in (-4, -3, -2, -1)]).buffer(4.5, cap_style="flat")
    p, h = shapely.points(x[near], z[near]), dem[i, j].copy()
    off = shapely.distance(plateau, p)
    front = (u < land["fill"]) & (v - shift > land["v"][0] - 0.5) & (v - shift < land["v"][1] + 0.5)
    want = level(u) - off / 1.5
    fill = (off < 11) & ~front & (want > h)
    h[fill] = want[fill]
    way_on = shapely.contains_xy(corridor, u, v) & (u >= land["fill"])
    fade = np.clip((u - (land["to"] - 5)) / 5, 0, 1)
    h[way_on] = (level(u) * (1 - fade) + h * fade)[way_on]
    passage = shapely.contains_xy(Polygon(PLAN["passage"]).buffer(1.5), u, v) & (v > -4) & (u < 1)
    h[passage] = PLAN["profile"]["at"][0][1]
    below = shapely.contains_xy(shapely.transform(shapely.union_all([between(-0.4, a, 1.9), between(b, land["front"], 1.2)]), lambda c: np.column_stack(uv(c[:, 0], c[:, 1]))), u, v)
    h[below] = np.minimum(h[below], level(u[below]) - PLAN["bridges"]["thick"] - 0.3)  # nothing of the bank looks through the bridges
    for u0, u1 in ((a - 1, PLAN["wing"]["north"][0] + 1), (PLAN["wing"]["south"][0] - 1, b + 1)):  # beside the wings the ground slopes down to them
        beside = np.maximum(line("left", u) - v, v - line("right", u)) - PLAN["wall"]
        on = (np.abs(u - (a if u0 < a else b)) < 2) & (beside <= -0.5)
        h[on] = np.minimum(h[on], level(u[on]) - 1.2)  # between the walls nothing sticks out where the opening in the ground ends
        on = (u > u0) & (u < u1) & (beside > -0.5) & (beside < 8)
        h[on] = np.minimum(h[on], top(u[on]) + 0.8 * np.maximum(0, beside[on]) - 0.12)  # the curve of the wings sinks up to 0.1 m below a straight line between two points
        on = (u > (a if u0 < a else PLAN["covered"][1])) & (u < (PLAN["covered"][0] if u0 < a else b)) & (beside <= -0.5)
        h[on] = np.minimum(h[on], top(u[on]) - 0.12)  # the ground is cut out there, but these points still pull up its edge
    # The Hammerallee beside it keeps its ground on both banks; src/hammer.ts (BANKS) cuts the ground out between it and the link, src/hammer-look.ts draws the wall there.
    street = ((u > 1) & (u < 13.5) & (v < -4)) | ((u > a) & (u < 37) & (v < -5))
    h[street] = dem[i, j][street]
    dem[i, j] = h.round(2)
    changed = shapely.union_all([plateau.buffer(10), Polygon()])

    def plane(px, pz):
        return level(uv(px, pz)[0])

    lf, lb, (v0, v1) = land["front"], land["back"], land["v"]
    pads = [quay._pad(ring([(lf, v0), (lb, v0), (lb, v1), (lf, v1)]), plane, 1), quay._pad(ring(PLAN["passage"]), plane, 1)]
    # --- the structure ---
    s = np.unique(np.r_[np.arange(a, b, 2.0), [q[0] for k in ("left", "right") for q in PLAN[k] if a < q[0] < b], b])
    line_v = np.interp(s, [a, 106.9, b], [0, 0, 0.13 * (b - 106.9)])
    px, pz = xz(s, line_v)
    run = np.r_[0, np.cumsum(np.hypot(np.diff(px), np.diff(pz)))]
    w = [flat(line_v - line("left", s), 3), flat(line("right", s) - line_v, 3)]
    c, d = (float(np.interp(q, s, run)) for q in PLAN["covered"])
    tunnels.append(dict(n=PLAN["name"], k="cycleway", l=0, c=0, p=flat(np.column_stack([px, level(s), pz]), 3), s=flat(run, 3), w=w, kerb=w, up=0, h=3.3, vault=None, crown=3.3, under=None,
                        level=PLAN["ceiling"], open=[round(c + PLAN["arc"] / 2, 2), round(d, 2)], pads=pads, hole=[flat(np.array(g.exterior.coords)[:-1], 3) for g in holes()], roof=None, walls=[]))
    number = len(tunnels)
    thick = PLAN["bridges"]["thick"]
    for (u0, u1), (e0, e1) in ((PLAN["bridges"]["north"], (0.3, 2.6)), (PLAN["bridges"]["south"], (2.6, 0.3))):
        shape = between(u0 - e0, u1 + e1)
        at = np.arange(u0 - 6, u1 + 6.01, 2.0)
        edge = np.linspace(u0, u1, 12)
        sides = [flat(np.column_stack(xz(edge, line("right", edge)))), flat(np.column_stack(xz(edge[::-1], line("left", edge[::-1]))))]
        decks.append(dict(k="road", n=PLAN["name"], o=[*flat(O), *flat(D, 5)], s=float(at[0]), step=2.0, x=0, h=flat(level(at), 3), ring=flat(np.array(shape.exterior.coords)[:-1]), top=[],
                          open=sides, land=[], rim=0.25, thick=thick, piers=[], roof=None, own=1))
    # --- streets: the two sides of the link, and the path that climbed from the passage to the street over stairs that go ---
    first, new = np.array(xz(*PLAN["ways"]["cycle"][0])), []
    for r in roads:
        q = np.reshape(r["p"], (-1, 3))
        d2 = np.hypot(q[:, 0] - first[0], q[:, 2] - first[1])
        if r["k"] == "footway" and len(q) > 5 and d2.min() < 7 and np.hypot(q[0, 0] + 468.1, q[0, 2] - 148.9) < 1.5:
            k = next(n for n in range(len(q)) if q[n, 1] < 400.6)
            PLAN["ways"]["cycle"][0] = [float(e) for e in uv(q[k, 0], q[k, 2])]
            # The first part is for bikes too, up to where the ground is level with the Hammerallee beside it; there both get a short link.
            m = int(np.argmin(np.hypot(q[:, 0] + 437.4, q[:, 2] - 81.7)))
            to = min((c for e in roads if e["n"] == "Hammerallee" for c in np.reshape(e["p"], (-1, 3))), key=lambda c: math.hypot(c[0] - q[m, 0], c[2] - q[m, 2]))
            new = [dict(r, k="pedestrian", p=flat(q[k:m + 1]), wide=r["wide"][k:m + 1]), dict(r, k="service", p=flat(np.array([q[m], (q[m] + to) / 2, to])), w=3, wide=[3] * 3)]
            r["p"], r["wide"] = flat(q[m:]), r["wide"][m:]
        elif r["n"] == "Zementweg" and r["k"] == "path":
            r["k"] = "track"  # with the link it is a way for bikes from end to end
    # Ways around the old pavilion and along the platform that lead over the new openings: what is left of them still hangs on the net of streets, or they go.
    lost = shapely.union_all([g.buffer(1) for g in holes()])
    for r in [r for r in roads if r["k"] in ("footway", "steps") and "t" not in r]:
        q = np.reshape(r["p"], (-1, 3))
        dry = ~shapely.contains_xy(lost, q[:, 0], q[:, 2])
        if dry.all():
            continue
        head, tail = (int(np.argmin(d)) for d in (dry, dry[::-1]))  # points before the first and after the last opening
        part = slice(0, head) if head >= tail else slice(len(q) - tail, len(q))
        if max(head, tail) > 1:
            r["p"], r["wide"] = flat(q[part]), r["wide"][part]
        else:
            roads.remove(r)
    roads += new
    roads.append(way(PLAN["ways"]["cycle"], 4, number, PLAN["name"], "cycleway", 3.4, 1.0))
    roads.append(way(PLAN["ways"]["walk"], 4, number, PLAN["name"], "footway", 3.0))
    end = roads[-2]["p"]
    cross = min(((math.hypot(q[0] - end[-3], q[2] - end[-1]), q) for r in roads[:-2] if r["n"] == "Zementweg" for q in np.reshape(r["p"], (-1, 3))), default=(99, None), key=lambda e: e[0])
    if cross[0] < 3:
        end[-3:] = [float(e) for e in cross[1]]
    # --- what blocks the way, on the ground as well as above the mouths ---
    r, k = np.meshgrid(np.arange(int((O[1] - 60 - z0) / mask), int((O[1] + 220 - z0) / mask)), np.arange(int((O[0] - 160 - x0) / mask), int((O[0] + 60 - x0) / mask)), indexing="ij")
    r, k = r.ravel(), k.ravel()
    ok = (r >= 0) & (k >= 0) & (r < solid.shape[0]) & (k < solid.shape[1])
    r, k = r[ok], k[ok]
    cx, cz = x0 + (k + 0.5) * mask, z0 + (r + 0.5) * mask
    free = shapely.union_all([between(0, a), between(b, 140.4), ring(PLAN["passage"]), corridor_xz(corridor), *(Point(q[0], q[1]).buffer(q[2] + 1) for q in PLAN["gone"])])
    shut = shapely.union_all([g.buffer(0.5) for g in holes()]).difference(shapely.union_all([between(0, a - 0.2), between(b + 0.2, 140.4)]))
    rails = shapely.union_all([LineString([xz(lf, v0), xz(lf, line("left", lf) - 0.3)]).buffer(0.4), LineString([xz(lf, v1), xz(lf, line("right", lf) + 0.3)]).buffer(0.4),
                               LineString([xz(-14, -4.6), xz(0, -4.6)]).buffer(0.35),
                               LineString([xz(0.3, -6.5), xz(16, -6.5)]).buffer(0.3), LineString([xz(27.2, -6.5), xz(35.2, -6.5)]).buffer(0.3)])  # rails of the Hammerallee
    solid[r[on := shapely.contains_xy(free, cx, cz)], k[on]] = 0
    solid[r[on := shapely.contains_xy(shapely.union_all([shut, rails]), cx, cz)], k[on]] = 1
    # --- trees and things ---
    site = shapely.union_all([between(0, a, 2.5), between(a, b, 1.5).difference(between(41, 105, 3)), between(b, 140.4, 3), plateau.buffer(6), corridor_xz(corridor.buffer(2)), ring(PLAN["passage"]).buffer(1.5), *(g.buffer(1.5) for g in holes())])
    tx, tz = trees[:, 0] / 20, trees[:, 2] / 20
    trees = trees[~shapely.contains_xy(site, tx, tz)]
    tx, tz = trees[:, 0] / 20, trees[:, 2] / 20
    on = np.flatnonzero(shapely.contains_xy(changed, tx, tz))
    rr, cc = ((tz[on] - z0) / step - 0.5).round().astype(int), ((tx[on] - x0) / step - 0.5).round().astype(int)
    trees[on, 1] = ((dem[rr, cc] - base) * 20).round()
    row = [xz(q, v + 0.13 * (q - lf)) for q in (149, 156, 163, 170) for v in (-3.2, 11.5)]
    planted = [[px * 20, (float(level(uv(px, pz)[0])) - base) * 20, pz * 20, 700 + 40 * n, *([1] * (trees.shape[1] - 4))] for n, (px, pz) in enumerate(row)]
    trees = np.vstack([trees, np.array(planted).round().astype(trees.dtype)])
    blocked = shapely.union_all([site.intersection(box(-1e4, -1e4, 1e4, 1e4)), *(g.buffer(1) for g in holes())])
    for things in objects.values():
        things[:] = [q for q in things if not blocked.contains(Point(q[0], q[2]))]
    return trees


def corridor_xz(shape):
    return shapely.transform(shape, lambda c: np.column_stack(xz(c[:, 0], c[:, 1])))
