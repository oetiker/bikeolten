"""Heights of the railway: one smooth profile for all tracks together, and the ground, decks and slopes that belong to it.

The terrain model is a grid of 2 m without bridges: beside an abutment it falls off over some 10 m, and it dips into every underpass. So the
tracks do not follow it. They are a network of points 3 m apart with the least bending that agrees with what is known: the surface model (0.5 m, with
bridges, data/raw/surface-*) where there is one, the terrain elsewhere, nothing near bridges and in tunnels. What contradicts a smooth line
(underpasses, trains in the surface model) loses its weight in the course of the calculation.
"""
import os
from collections import defaultdict

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import split, unary_union

from survey import BALLAST, Deck

SPACE = 3.0  # between two points of a track
BEND = 12.0 ** 4  # against bending: waves shorter than about 75 m are noise
STEEP = {"main": 0.03, "side": 0.04}
LAST = 11  # turn of the calculation
BLUR = 12.0  # so far from a bridge the terrain may already fall off
HALF = 2.6  # half the width of the level bed of a track: sleepers, and masts beside it
INSIDE = 90.0  # so far into a tunnel a track is calculated
SLOPE = 0.67  # of an embankment
SLEEPER = 0.02  # the ground lies this much below the height of a track


def is_track(t):
    return t.get("railway") in ("rail", "narrow_gauge")


def on_bridge(t):
    return t.get("bridge") not in (None, "no")


def in_tunnel(t):
    return t.get("tunnel") not in (None, "no") and t.get("tunnel") != "avalanche_protector"


class Levels:
    """Solves symmetric equations between the points of a network: sorted by their distance in steps from an end, each group of points
    is only tied to the one before and the one behind, so that small dense blocks do."""
    def __init__(self, n, ties):
        ties = np.unique(np.sort(ties, axis=1), axis=0)
        both = np.vstack([ties, ties[:, ::-1]])
        both = both[np.argsort(both[:, 0], kind="stable")]
        first, to = np.searchsorted(both[:, 0], np.arange(n + 1)), both[:, 1]
        done, self.groups = np.full(n, -1), []

        def spread(start):
            groups, seen = [np.array([start])], {start}
            while True:
                more = {q for p in groups[-1] for q in to[first[p]:first[p + 1]].tolist()} - seen
                if not more:
                    return groups
                seen |= more
                groups.append(np.array(sorted(more)))

        for p in range(n):
            if done[p] < 0:
                groups = spread(p)
                groups = spread(int(spread(int(groups[-1][0]))[-1][0]))  # from an end the groups are smaller
                for g in groups:
                    done[g] = len(self.groups)
                    self.groups.append(g)
        self.group, self.place = done, np.zeros(n, int)
        for g in self.groups:
            self.place[g] = np.arange(len(g))
        size = self.size = np.array([len(g) for g in self.groups])
        self.at = np.r_[0, np.cumsum(size * size)]
        self.below = np.r_[0, np.cumsum(size[1:] * size[:-1])]

    def solve(self, i, j, v, right):
        a, b, size = self.group[i], self.group[j], self.size
        same, down = a == b, a == b + 1
        own = np.bincount(self.at[a[same]] + self.place[i[same]] * size[a[same]] + self.place[j[same]], v[same], self.at[-1])
        tie = np.bincount(self.below[b[down]] + self.place[i[down]] * size[b[down]] + self.place[j[down]], v[down], self.below[-1])
        inverse, load = [], []
        for k, g in enumerate(self.groups):
            block, x = own[self.at[k]:self.at[k + 1]].reshape(size[k], size[k]), right[g]
            if k and self.below[k] > self.below[k - 1]:
                t = tie[self.below[k - 1]:self.below[k]].reshape(size[k], size[k - 1])
                if t.any():
                    block, x = block - t @ inverse[-1] @ t.T, x - t @ (inverse[-1] @ load[-1])
            inverse.append(np.linalg.inv(block))
            load.append(x)
        out = np.zeros(len(right))
        for k in range(len(self.groups) - 1, -1, -1):
            x = load[k]
            if k + 1 < len(self.groups):
                x = x - tie[self.below[k]:self.below[k + 1]].reshape(size[k + 1], size[k]).T @ out[self.groups[k + 1]]
            out[self.groups[k]] = inverse[k] @ x
        return out


class Rails:
    def __init__(self, ways, decks, survey, natural, box, known=None, log=print, where=lambda p: p):
        """`ways` (tags, points, id), `natural` the height of the bare terrain at points, valid inside `box`. `known`: heights
        that hold, as `state` gives them."""
        self.log, self.where, self.natural, self.survey = log, where, natural, survey
        self.ways = {k: (t, np.asarray(c, float)) for k, (t, c, _) in enumerate(ways) if is_track(t) and len(c) > 1}
        self.number = {k: ways[k][2] for k in self.ways}
        self.network()
        self.evidence(decks, box, known)
        self.links()
        self.solve()

    # --- the network ---
    def network(self):
        count = defaultdict(int)
        for _, c in self.ways.values():
            for q in map(tuple, c.round(2).tolist()):
                count[q] += 1
        number, xy, self.line, self.s, self.nodes = {}, [], {}, {}, {}
        for k, (_, c) in self.ways.items():
            line = self.line[k] = LineString(c)
            at = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
            stops = [i for i, q in enumerate(map(tuple, c.round(2).tolist())) if i in (0, len(c) - 1) or count[q] > 1]
            s = [at[0]]
            for a, b in zip(stops[:-1], stops[1:]):
                if at[b] - at[a] > 0.01:
                    s += np.linspace(at[a], at[b], max(1, int(round((at[b] - at[a]) / SPACE))) + 1)[1:].tolist()
            s = np.array(s)
            p = np.array([line.interpolate(v).coords[0] for v in s])
            joint = {round(float(at[i]), 6): tuple(c[i].round(2).tolist()) for i in stops}
            ids = []
            for v, q in zip(s, p):
                key = joint.get(round(float(v), 6))
                if key is None or key not in number:
                    if key is not None:
                        number[key] = len(xy)
                    ids.append(len(xy))
                    xy.append(q)
                else:
                    ids.append(number[key])
            self.s[k], self.nodes[k] = s, np.array(ids)
        self.xy = np.array(xy)
        n = len(xy)
        self.dir, self.bridge, self.tunnel, self.main = np.zeros((n, 2)), np.zeros(n, bool), np.zeros(n, bool), np.zeros(n, bool)
        for k, (t, _) in self.ways.items():
            i, p = self.nodes[k], self.xy[self.nodes[k]]
            if len(i) < 2:
                continue
            d = np.gradient(p, axis=0)
            d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
            self.dir[i] = d
            self.bridge[i] |= on_bridge(t)
            self.main[i] |= t.get("service") is None
        open_air = [self.nodes[k] for k, (t, _) in self.ways.items() if not in_tunnel(t)]
        self.tunnel[:] = True
        self.tunnel[np.concatenate(open_air)] = False
        # Only the first metres inside a tunnel matter: they lead the line on beyond the mouth.
        self.gone = self.tunnel & (shapely.distance(shapely.multipoints(self.xy[~self.tunnel]), shapely.points(self.xy)) > INSIDE)

    def surveyed(self, p):
        """Whether there is a sheet of the fine terrain at points."""
        square = (p // 1000).astype(int)
        known = {q: os.path.isdir(os.path.join(self.survey.raw, "terrain-%d-%d" % q)) for q in set(map(tuple, square.tolist()))}
        return np.array([known[q] for q in map(tuple, square.tolist())])

    def evidence(self, decks, box, known):
        """What is known about the height of each point: `z` and its weight."""
        p, n = self.xy, len(self.xy)
        cross = np.column_stack([-self.dir[:, 1], self.dir[:, 0]])
        x0, y0, x1, y1 = box
        inside = (p[:, 0] > x0 + 2) & (p[:, 0] < x1 - 2) & (p[:, 1] > y0 + 2) & (p[:, 1] < y1 - 2)
        self.gone |= ~shapely.contains_xy(shapely.box(x0 - INSIDE, y0 - INSIDE, x1 + INSIDE, y1 + INSIDE), *p.T)
        self.inside = inside
        self.ground = np.where(inside, self.natural(p[:, 0], p[:, 1]), np.nan)
        spots = np.array([p + cross * a + self.dir * b for a in (-1.2, -0.6, 0, 0.6, 1.2) for b in (-0.5, 0, 0.5)])
        seen = self.survey.surface(spots[..., 0], spots[..., 1])
        seen = np.where(seen > 0, seen, np.nan)
        whole = np.isfinite(seen).all(0) & inside
        top, rough = np.full(n, np.nan), np.full(n, np.inf)
        top[whole], rough[whole] = np.median(seen[:, whole], 0), np.ptp(seen[:, whole], axis=0)
        rail = [d for d in decks if d.kind == "rail"]
        spans = [d.shape for d in rail] + [self.line[k] for k, (t, _) in self.ways.items() if on_bridge(t)]
        self.gap = shapely.distance(unary_union(spans), shapely.points(p)) if spans else np.full(n, np.inf)
        self.on_deck = np.any([shapely.contains_xy(d.shape, *p.T) for d in rail], axis=0) if rail else np.zeros(n, bool)
        near, fits = self.gap < BLUR, np.abs(top - self.ground) < 0.25
        mouth = [self.xy[self.nodes[k][e]] for k, (t, _) in self.ways.items() for e in (0, -1) if in_tunnel(t) and not self.tunnel[self.nodes[k][e]]]
        # Beside a wall the coarse terrain is a slope: at a mouth it says nothing about the track.
        slump = shapely.distance(shapely.multipoints(mouth), shapely.points(p)) < 4 if mouth else np.zeros(n, bool)
        self.z = np.where(near & np.isfinite(top), top, np.where(fits, top, self.ground))
        w = np.ones(n)
        w[near & ~np.isfinite(top)] = 0
        w[near & (rough > 0.45)] = 0
        w[slump & ~near] = 0
        w[~self.surveyed(p)] *= 0.01  # only the coarse picture of the hills
        w[self.tunnel | self.gone | ~np.isfinite(self.z)] = 0
        self.z[~np.isfinite(self.z)] = 0
        self.weight, self.doubt = w, near  # `doubt`: may be the roof of a train, so these points count only once the others have spoken
        self.held = np.zeros(n, bool)
        if known:
            for k, number in self.number.items():
                if number in known:
                    s, h = known[number]
                    i = self.nodes[k]
                    there = np.interp(self.s[k], s, np.isfinite(h).astype(float)) > 0.999
                    i, at = i[there], self.s[k][there]
                    self.z[i], self.weight[i], self.held[i], self.doubt[i] = np.interp(at, s, np.nan_to_num(h)), 1e4, True, False

    def links(self):
        """Three points in a row bend little; two tracks beside each other lie at one level, unless the ground says otherwise."""
        rows = []  # a, b, c, distance a-b, distance b-c
        ends = defaultdict(list)
        for k in self.ways:
            i, s = self.nodes[k], self.s[k]
            if len(i) < 2:
                continue
            rows += zip(i[:-2], i[1:-1], i[2:], np.diff(s)[:-1], np.diff(s)[1:])
            ends[i[0]].append((i[1], s[1] - s[0]))
            ends[i[-1]].append((i[-2], s[-1] - s[-2]))
            for m in range(1, len(i) - 1):  # points in the middle of a line where another one begins
                ends[i[m]] += [(i[m - 1], s[m] - s[m - 1]), (i[m + 1], s[m + 1] - s[m])]
        for b, others in ends.items():
            if len(others) < 2:
                continue
            for u in range(len(others)):
                for v in range(u):
                    (a, la), (c, lc) = others[u], others[v]
                    x, y = self.xy[a] - self.xy[b], self.xy[c] - self.xy[b]
                    if x @ y < -0.94 * np.hypot(*x) * np.hypot(*y):
                        rows.append((a, b, c, la, lc))
        rows = [r for r in rows if not (self.gone[r[0]] or self.gone[r[1]] or self.gone[r[2]])]
        rows = np.array(sorted({tuple(r) if r[0] < r[2] else (r[2], r[1], r[0], r[4], r[3]) for r in rows}))
        self.abc, la, lc = rows[:, :3].astype(int), rows[:, 3], rows[:, 4]
        mean = (la + lc) / 2
        self.second = np.column_stack([1 / la, -(1 / la + 1 / lc), 1 / lc]) / mean[:, None] * np.sqrt(BEND * mean)[:, None]
        self.edge = np.concatenate([np.column_stack([self.nodes[k][:-1], self.nodes[k][1:]]) for k in self.ways])
        self.length = np.concatenate([np.diff(self.s[k]) for k in self.ways])
        self.limit = np.concatenate([np.full(len(self.nodes[k]) - 1, STEEP["main" if t.get("service") is None else "side"]) for k, (t, _) in self.ways.items()])
        self.size = np.zeros(len(self.xy))
        for e in self.edge.T:
            np.add.at(self.size, e, self.length / 2)
        pts = shapely.points(self.xy)
        tree = shapely.STRtree(pts)
        i, j = tree.query(pts, predicate="dwithin", distance=6.5)
        keep = i < j
        i, j = i[keep], j[keep]
        v = self.xy[j] - self.xy[i]
        along, off = np.abs(np.einsum("ij,ij->i", v, self.dir[i])), np.hypot(*v.T)
        parallel = np.abs(np.einsum("ij,ij->i", self.dir[i], self.dir[j])) > 0.97
        same = (self.tunnel[i] == self.tunnel[j]) & (self.weight[i] > 0) & (self.weight[j] > 0) & (np.abs(self.z[i] - self.z[j]) < 0.3)
        beside = parallel & same & (along < SPACE * 0.6) & (off > 0.5)
        i, j, off = i[beside], j[beside], off[beside]
        joined = (~self.gone)[self.edge].all(1)
        self.pair, self.pull = np.column_stack([i, j]), np.sqrt(np.where(off < 2.5, 6.0, 1.5))
        self.levels = Levels(len(self.xy), np.vstack([self.abc[:, [0, 1]], self.abc[:, [1, 2]], self.abc[:, [0, 2]], self.pair, self.edge[joined]]))

    # --- the heights ---
    def solve(self):
        n = len(self.xy)
        w = self.weight * ~self.doubt
        h = np.interp(np.arange(n), np.flatnonzero(w), self.z[w > 0])  # to begin with, along each line
        steep = np.zeros(len(self.edge))
        for turn in range(LAST + 1):
            h = self.least(w * self.size, h, steep)
            r = h - self.z
            scale = 0.5 if turn < 3 else 0.2
            w = self.weight / (1 + (r / scale) ** 2) ** 2
            if turn < 2:
                w[self.doubt] = 0  # bridges as the tracks before and behind them would have it
            w[self.doubt & (np.abs(r) > 1.2)] = 0
            w[self.held] = 1e4
            slope = (h[self.edge[:, 1]] - h[self.edge[:, 0]]) / self.length
            over = (np.abs(slope) > 0.98 * self.limit) & ~self.gone[self.edge].any(1)
            steep = np.where(over | (steep != 0), np.clip(slope, -0.97 * self.limit, 0.97 * self.limit), 0) if turn > 3 else steep
        h[self.gone] = np.nan
        self.h, self.trust = h, w
        slope = np.abs(h[self.edge[:, 1]] - h[self.edge[:, 0]]) / self.length
        off = np.abs(h - self.ground)[(self.weight > 0) & ~self.doubt & ~self.gone]
        self.log("rails:", len(self.ways), "tracks,", n, "points, steepest main %.1f %%, others %.1f %%;" % tuple(100 * np.nanmax(slope[self.limit == q]) for q in STEEP.values()),
                 "from the terrain median %.2f, 99 %% %.2f m" % tuple(np.percentile(off, (50, 99))))

    def least(self, w, h0, steep):
        """Least squares: weight * (h - z)^2 + bending^2 + pull of the neighbours^2 + slope beyond its limit^2. Points without anything to
        hold them stay where they were (h0)."""
        n, (i, j), on, stiff = len(h0), self.pair.T, np.flatnonzero(steep), 60.0
        u, v, want = self.edge[on, 0], self.edge[on, 1], stiff * steep[on] * self.length[on]
        pull = self.pull ** 2
        rows = [np.arange(n)] + [self.abc[:, p] for p in range(3) for _ in range(3)] + [i, j, i, j, u, v, u, v]
        cols = [np.arange(n)] + [self.abc[:, q] for _ in range(3) for q in range(3)] + [i, j, j, i, u, v, v, u]
        tie = np.full(len(on), stiff)
        values = [w + 1e-7] + [self.second[:, p] * self.second[:, q] for p in range(3) for q in range(3)] + [pull, pull, -pull, -pull, tie, tie, -tie, -tie]
        right = w * self.z + 1e-7 * h0 + np.bincount(v, want, n) - np.bincount(u, want, n)
        return self.levels.solve(np.concatenate(rows), np.concatenate(cols), np.concatenate(values), right)

    def state(self):
        """Heights along every way by its number, nan outside the box."""
        h = np.where(self.inside, self.h, np.nan)
        return {self.number[k]: (self.s[k], h[self.nodes[k]]) for k in self.ways}

    def height(self, k, pts):
        """Height of way `k` at points on it."""
        at = shapely.line_locate_point(self.line[k], shapely.points(pts))
        return np.interp(at, self.s[k], self.h[self.nodes[k]])

    def along(self, shape, step=1.0, air=True):
        """Tracks near a shape at small steps: number of the way, points, heights, and whether they lie in a tunnel."""
        out = []
        for k, line in self.line.items():
            if (in_tunnel(self.ways[k][0]) and air) or not line.intersects(shape):
                continue
            for part in lines_of(line.intersection(shape)):
                p = np.array([part.interpolate(v).coords[0] for v in np.linspace(0, part.length, max(2, int(part.length / step) + 1))])
                h = self.height(k, p)
                if np.isfinite(h).all():
                    out.append((k, p, h))
        return out

    def carried(self, shape):
        """The tracks on a deck, without those that pass below it."""
        found = self.along(shape)
        level = [float(np.median(h)) for _, _, h in found]
        return [q for q, h in zip(found, level) if h > max(level) - 2.5]

    # --- decks ---
    def decks(self, decks, grid, crossings, water, on_ground):
        """The decks with those of the railway at the height of their tracks; new ones where a track crosses a street or water without
        one. `crossings` are streets and streams that may pass below (line, half width), `on_ground` tells heights in a grid."""
        out = []
        for d in decks:
            out += self.stepped(d) if d.kind == "rail" else [d]
        out += self.missing(out, crossings, water)
        self.shapes = unary_union([d.shape for d in out if d.kind == "rail"])
        corridors = unary_union([line.buffer(half + 0.7) for line, half in crossings if line.distance(self.shapes) < 40] + [water])
        ground = self.bed(grid[0], *grid[1:], corridors)
        for d in out:
            if d.kind == "rail":
                self.fit(d)
                d.edges(lambda e, n: on_ground(e, n, ground))
                # No railing between two halves of different height, nor where another deck goes on.
                next_to = unary_union([q.shape.buffer(0.7) for q in out if q is not d and q.kind == "rail" and q.shape.distance(d.shape) < 0.7] + ([d.step] if d.step is not None else []))
                d.open = [g for line in d.open for g in lines_of(line.difference(next_to)) if g.length > 0.5]
        return out

    def stepped(self, d):
        """A deck in two if its tracks lie at two levels."""
        cross = np.array([-d.dir[1], d.dir[0]])
        d.step, tracks = None, []
        found = self.carried(d.shape)
        for k, p, h in found:
            if len(p) > 0.6 * max(len(q) for _, q, _ in found):
                tracks.append((float(np.mean((p - d.origin) @ cross)), float(np.mean(h)), p))
        tracks.sort(key=lambda q: q[0])
        for (_, a, p), (_, b, q) in zip(tracks[:-1], tracks[1:]):
            if abs(a - b) > 0.3:
                s = np.array([d.lo - 9, d.lo, d.hi, d.hi + 9])
                v = [np.polyfit((c - d.origin) @ d.dir, (c - d.origin) @ cross, 1) for c in (p, q)]
                middle = LineString(d.origin + np.outer(s, d.dir) + np.outer(np.polyval((v[0] + v[1]) / 2, s), cross))
                parts = [g for g in split(d.shape, middle).geoms if g.area > 5]
                if len(parts) == 2:
                    self.log("deck in two halves at", *self.where(d.shape), "step", round(abs(a - b), 2), "m")
                    out = []
                    for g in parts:
                        out += self.stepped(self.renew(d, g))
                    for half in out:
                        half.step = middle.buffer(0.4) if half.step is None else half.step.union(middle.buffer(0.4))
                    return out
        return [d]

    def renew(self, d, shape):
        new = Deck(d.kind, d.name, shape, d.dir, self.survey, self.natural)
        for name, value in vars(d).items():
            if name not in vars(new) or name in ("joints", "only"):  # `decks` sorts the outline anew after this
                setattr(new, name, value)
        new.piers = [p for p in d.piers if p.intersects(shape)]
        return new

    def missing(self, decks, crossings, water):
        """Decks for tracks that have none where they cross something."""
        have = unary_union([d.shape for d in decks if d.kind == "rail"])
        tree, pieces = shapely.STRtree([line for line, _ in crossings]), []
        for k, line in self.line.items():
            t = self.ways[k][0]
            if in_tunnel(t):
                continue
            below = [crossings[i][0].buffer(crossings[i][1] + 1.2) for i in tree.query(line, predicate="intersects")]
            zone = line.intersection(unary_union(below + [water]))
            if on_bridge(t):
                zone = unary_union([zone, line])
            for part in lines_of(zone):
                p = np.array([part.interpolate(v, normalized=True).coords[0] for v in np.linspace(0, 1, max(3, int(part.length / 2)))])
                over = self.height(k, p) - self.natural(p[:, 0], p[:, 1])
                if not over.max() > (1.0 if on_bridge(t) else 2.2):
                    continue
                left = part.difference(have)
                least = 12 if part.intersects(have) else 1.5  # the survey knows best how long a bridge is
                pieces += [q.buffer(2.5, cap_style="flat") for q in lines_of(left) if q.length > least]
        out, pieces = [], [self.beside_ways(q, tree, crossings) for q in pieces]
        for shape in getattr(joined := unary_union(pieces).buffer(0.6, join_style="mitre").buffer(-0.6, join_style="mitre"), "geoms", [joined]):
            shape = Polygon(shape.exterior).buffer(0.8, join_style="mitre").difference(have.buffer(0.02)) if not shape.is_empty else shape
            for g in getattr(shape, "geoms", [shape]):
                tracks = self.along(g) if g.area > 8 else []
                if not tracks:
                    continue
                p = max((p for _, p, _ in tracks), key=len)
                d = Deck("rail", "", g, p[-1] - p[0], self.survey, self.natural)
                d.step, d.cars, d.in_core, d.more = None, False, False, [(BALLAST, g.buffer(6))]
                d.moved = np.zeros(2)  # as tools/bridges.py marks a deck that lies where the map has it
                d.piers = [q for q in self.survey.objects["Pfeiler"] if q.intersects(g)]
                self.log("new deck for", len(tracks), "tracks at", *self.where(g), round(g.area), "m2,", round(d.hi - d.lo), "m")
                out.append(d)
        return out

    def beside_ways(self, shape, tree, crossings):
        """A new deck without the ways that run beside it at its level: nobody can ride over its edge."""
        level = [float(np.median(h)) for _, _, h in self.along(shape)]
        if not level:
            return shape
        strips = []
        for i in tree.query(shape.buffer(4), predicate="intersects"):
            p = shapely.get_coordinates(shapely.segmentize(crossings[i][0], 1.0))
            p = p[shapely.contains_xy(shape.buffer(6), *p.T)]
            p = p[self.natural(*p.T) > min(level) - 1.5] if len(p) else p
            if len(p) > 1:
                strips.append(shapely.union_all(shapely.buffer(shapely.points(p), crossings[i][1] + 1.6)))
        tracks = unary_union([line.intersection(shape).buffer(1.7, cap_style="flat") for line in self.line.values() if line.intersects(shape)])
        return shape.difference(unary_union(strips).difference(tracks)) if strips else shape

    def fit(self, d):
        """Heights of a deck from the tracks on it."""
        cross = np.array([-d.dir[1], d.dir[0]])
        mine = {k for k, _, _ in self.carried(d.shape)}
        found = [q for q in self.along(d.shape.buffer(8, cap_style="flat", join_style="mitre")) if q[0] in mine or q[0] not in {k for k, _, _ in self.along(d.shape)}]
        core = d.shape.buffer(0.5)
        found = [(p, h) for _, p, h in found if LineString(p).intersection(core).length > 2]
        if not found:
            return
        p, h = np.concatenate([q[0] for q in found]), np.concatenate([q[1] for q in found])
        off = h - d.height(*p.T)
        if np.abs(off[shapely.contains_xy(d.shape, *p.T)]).max(initial=0) < 0.05:
            return
        s, v = (p - d.origin) @ d.dir, (p - d.origin) @ cross
        at, lean = d.s0 + np.arange(len(d.h)) * d.STEP, 0.0
        for _ in range(4):
            near = np.maximum(0, 1 - np.abs(s[:, None] - at) / 3.0) + 1e-9
            level = ((h - lean * v)[:, None] * near).sum(0) / near.sum(0)
            has = near.max(0) > 0.01
            level = np.interp(at, at[has], level[has])
            rest = h - np.interp(s, at, level)
            if np.std(v) > 1:
                lean = float(np.clip(lean + ((rest - lean * v) * (v - v.mean())).sum() / ((v - v.mean()) ** 2).sum(), -0.08, 0.08))
        d.h, d.across = level, lean
        left = np.abs(h - d.height(*p.T))[shapely.contains_xy(d.shape, *p.T)]
        self.log("deck at", *self.where(d.shape), "moved to its tracks by up to", round(float(np.abs(off).max()), 2), "m, now within", round(float(left.max(initial=0)), 2))

    def mouths(self, under, natural, area):
        """Where drawn tracks end at a tunnel: middle of the tracks side by side, direction into the hill, half width and height of the wall."""
        closed = {k for k, (t, _) in self.ways.items() if under(t)}
        daylight = {int(q) for k in self.ways if k not in closed for q in self.nodes[k]}
        found = []
        for k in closed:
            i = self.nodes[k]
            for order in (i, i[::-1]):
                far = order[min(len(order) - 1, 4)]
                if int(order[0]) in daylight and self.inside[order[0]] and np.isfinite(self.h[order[0]]) and area.contains(Point(self.xy[order[0]])) and self.line[k].length > 40:
                    way = self.xy[far] - self.xy[order[0]]
                    found.append((self.xy[order[0]], way / np.hypot(*way), float(self.h[order[0]])))
        out = []
        while found:
            at, way, h = found.pop(0)
            group = [(at, way, h)] + [q for q in found if q[1] @ way > 0.95 and np.hypot(*(q[0] - at)) < 7 and abs(q[2] - h) < 0.6]
            found = [q for q in found if not any(q is g for g in group)]
            way = np.mean([q[1] for q in group], axis=0)
            way /= np.hypot(*way)
            cross = np.array([-way[1], way[0]])
            side, along = [np.array([(q[0] - at) @ v for q in group]) for v in (cross, way)]
            middle = at + cross * (side.min() + side.max()) / 2 + way * along.min()
            half, level = 2.7 + float(np.ptp(side)) / 2, float(np.mean([q[2] for q in group]))
            crown = 7.0 if half > 3.5 else 6.0  # as in src/mouths.ts
            spots = middle + way * np.array([3.0, 5.0, 7.0])[:, None, None] + cross * np.array([-half, 0, half])[None, :, None]
            behind = float(np.median(natural(spots[..., 0], spots[..., 1]))) - level
            out.append(dict(at=middle, dir=way, h=level, half=half, top=float(np.clip(behind + 0.6, crown + 0.8, crown + 3.5))))
        return out

    # --- the ground ---
    def bed(self, dem, E0, N1, STEP, keep, solid=None, boards=None):
        """The terrain at the level of the tracks, with embankments and cuttings where it was not. `keep`: streets and water, which stay
        except where they cross the tracks; `solid`: houses, whose ground stays; `boards`: the part of `keep` that crosses, all of it if not given."""
        rows, cols = dem.shape
        p, h = [], []
        shapes = self.shapes
        for k, line in self.line.items():
            t, tube = self.ways[k][0], in_tunnel(self.ways[k][0])
            s = np.linspace(0, line.length, max(2, int(line.length) + 1))
            if tube:  # a step into the mouth, so that the slope of the coarse ground lies behind its face
                ends = [e for e in (0, -1) if not self.tunnel[self.nodes[k][e]]]
                s = s[(s < 1.6) & (0 in ends) | (s > line.length - 1.6) & (-1 in ends)]
            if len(s):
                q = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
                p.append(q)
                h.append(np.interp(s, self.s[k], self.h[self.nodes[k]]))
        p, h = np.concatenate(p), np.concatenate(h) - SLEEPER
        ok = np.isfinite(h) & ~shapely.contains_xy(shapes, *p.T) & (p[:, 0] > E0) & (p[:, 0] < E0 + cols * STEP) & (p[:, 1] < N1) & (p[:, 1] > N1 - rows * STEP)
        p, h = p[ok], h[ok]
        lo, hi = np.full(dem.shape, -np.inf), np.full(dem.shape, np.inf)
        near, level = np.full(dem.shape, np.inf), np.zeros(dem.shape)
        i0, j0 = ((N1 - p[:, 1]) / STEP).astype(int), ((p[:, 0] - E0) / STEP).astype(int)
        # Where the terrain carries the track its own slopes and walls are right; only elsewhere an embankment is built.
        around = np.pad(dem, 1, mode="edge")
        low = np.min([around[i0 + a, j0 + b] for a in range(3) for b in range(3)], axis=0) < h - 0.5
        buried = dem[i0, j0] > h + 0.4  # and only there a cutting: beside other tracks may stand walls and abutments
        reach = 8
        for di in range(-reach, reach + 1):
            for dj in range(-reach, reach + 1):
                i, j = i0 + di, j0 + dj
                on = (i >= 0) & (j >= 0) & (i < rows) & (j < cols)
                if max(abs(di), abs(dj)) > 2:
                    on &= low
                i, j, z, deep = i[on], j[on], h[on], low[on]
                d = np.hypot(E0 + (j + 0.5) * STEP - p[on, 0], N1 - (i + 0.5) * STEP - p[on, 1])
                np.maximum.at(lo, (i, j), np.where(deep | (d < HALF), z - np.where(d < 1.6, 0, 0.12) - SLOPE * np.maximum(0, d - HALF), -np.inf))
                close = (d < 1.6) | (d < HALF + 1.6) & buried[on]
                np.minimum.at(hi, (i[close], j[close]), z[close] + np.where(d[close] < 1.6, 0, 0.6) + 1.6 * np.maximum(0, d[close] - HALF))
                order = np.argsort(-d)
                i, j, z, d = i[order], j[order], z[order], d[order]
                nearer = d < near[i, j]
                i, j, z, d = i[nearer], j[nearer], z[nearer], d[nearer]
                near[i, j], level[i, j] = d, z
        new = np.minimum(np.maximum(dem, lo), np.maximum(hi, lo))
        new = np.where(near < 1.5, level, new)
        i, j = np.nonzero(np.abs(new - dem) > 0.005)
        e, n = E0 + (j + 0.5) * STEP, N1 - (i + 0.5) * STEP
        change, d = new[i, j] - dem[i, j], near[i, j]
        stay = shapely.contains_xy(shapes.buffer(0.3), e, n)
        crossed = shapely.contains_xy(keep, e, n)
        # Beside a platform only the cells right under a track come down, or the footway on it would end in a ramp.
        cross = crossed & (d < (1.6 if boards is None else np.where(shapely.contains_xy(boards, e, n), 1.6, 1.0))) & (np.abs(change) < 0.8)  # a level crossing: boards up to the top of the rails
        new[i[cross], j[cross]] = np.clip(dem[i[cross], j[cross]], level[i[cross], j[cross]], level[i[cross], j[cross]] + 0.22)
        stay |= crossed & ~cross
        if solid is not None:
            stay |= shapely.contains_xy(solid, e, n) & (d > HALF)
        out = dem.copy()
        out[i[~stay], j[~stay]] = new[i[~stay], j[~stay]]
        self.log("bed of the tracks:", int((~stay).sum()), "cells changed,", int((np.abs(change[~stay]) > 0.3).sum()), "of them by more than 0.3 m")
        return out.astype(dem.dtype)


def lines_of(shape):
    return [g for g in getattr(shape, "geoms", [shape]) if g.geom_type == "LineString" and not g.is_empty]
