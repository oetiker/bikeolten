"""Bridges outside the core: outlines made whole, and heights where no surface model is at hand.

The survey ends at the border, which runs along the middle of the Aare, and it draws some bridges in two pieces. Here pieces
that touch at their ends are joined, a bridge cut at the border goes on along its OpenStreetMap line, and a bridge with bends is
cut into straight pieces, because a deck (tools/survey.py) has one direction. Heights come from the surface model where it covers
the bridge or one end of it, else from the streets at both ends and from the room needed by what passes below.
"""
import warnings

import numpy as np
import shapely
from shapely.geometry import LineString, MultiLineString, Point, Polygon
from shapely.ops import linemerge, unary_union

from survey import BALLAST, PAVED, ROAD, Deck

warnings.filterwarnings("ignore", "All-NaN")  # places beyond the surface model
FAST = ("motorway", "motorway_link", "trunk", "trunk_link")
CARS = ("primary", "secondary", "tertiary", "unclassified", "residential", "living_street") + FAST
FOOT = ("footway", "path", "cycleway", "track", "steps", "pedestrian")
ROOM = {"rail": 6.6, "road": 5.0, "foot": 3.4}  # from the ground below to the surface of the deck
STEEP = {"rail": 0.015, "road": 0.08, "foot": 0.12}
BEND = 12  # degrees: a joint with more is a landing, level over the width of the bridge
STEP = 1.0


def polygons(shape):
    return [g for g in getattr(shape, "geoms", [shape]) if g.geom_type == "Polygon" and not g.is_empty]


def lines_of(shape):
    return [g for g in getattr(shape, "geoms", [shape]) if g.geom_type == "LineString" and g.length > 0]


def largest(shape):
    return max(polygons(shape), key=lambda g: g.area)


def solid(shape):
    """One outline without slits between its parts."""
    return Polygon(largest(shape.buffer(0.15, join_style="mitre").buffer(-0.15, join_style="mitre")).exterior)


def unit(v):
    return np.asarray(v, float) / (np.linalg.norm(v) or 1)


def at(line, s):
    return np.array(line.interpolate(s).coords[0])


def facing(line, s, reach=1.5):
    return unit(at(line, min(line.length, s + reach)) - at(line, max(0, s - reach)))


def group(way):
    """rail, road or foot, and the rank within: the main line of a bridge is the best way on it."""
    kind = way["t"].get("highway")
    return "rail" if kind is None else "foot" if kind in FOOT else "road"


def longest_path(lines, sharp):
    """The longest way through connected lines, end to end, and the lines left over. Only footways turn sharply."""
    lines = [g for g in lines_of(linemerge(MultiLineString(lines)) if len(lines) > 1 else lines[0])]
    knots = lambda g: [tuple(np.round(g.coords[i], 1)) for i in (0, -1)]  # noqa: E731
    best = [0, []]

    def walk(node, used, length, way=None):
        if length > best[0]:
            best[:] = [length, list(used)]
        for i, g in enumerate(lines):
            if i not in [u[0] for u in used] and node in knots(g):
                a, b = knots(g)
                c = np.array(g.coords)[:, :2][::1 if node == a else -1]
                if sharp or way is None or way @ unit(c[1] - c[0]) > 0.6:
                    walk(b if node == a else a, used + [(i, node == a)], length + g.length, unit(c[-1] - c[-2]))

    for node in {k for g in lines for k in knots(g)}:
        walk(node, [], 0)
    path = [c for i, forward in best[1] for c in list(lines[i].coords)[::1 if forward else -1]]
    path = [c[:2] for k, c in enumerate(path) if not k or np.hypot(*np.subtract(c[:2], path[k - 1][:2])) > 0.05]
    return LineString(path), [g for i, g in enumerate(lines) if i not in [u[0] for u in best[1]]]


class Bridge:
    """An outline with its line from end to end, before it becomes decks."""

    def __init__(self, shape, line, kind, on, name="", more=(), branches=()):
        self.shape, self.line, self.kind, self.on, self.name, self.more, self.branches = shape, line, kind, on, name, more, branches


class Plans:
    def __init__(self, survey, ways, under, natural, border, log, where, fill):
        """`ways` are dicts t, line; `natural` gives the terrain as surveyed at e, n."""
        self.survey, self.ways, self.natural, self.border, self.log, self.where = survey, ways, natural, border, log, where
        for w in ways:
            w.update(tagged=w["t"].get("bridge") not in (None, "no"), under=under(w["t"]), group=group(w))
        self.tree = shapely.STRtree([w["line"] for w in ways])
        self.fallback = []  # what was guessed, for the report
        self.fill = fill

    def near(self, shape):
        return [self.ways[i] for i in np.sort(self.tree.query(shape, predicate="intersects"))]

    # --- outlines ------------------------------------------------------------------
    def joined(self, shapes):
        """Pieces of one bridge that touch where a way tagged as a bridge runs from one to the other."""
        shapes = list(shapes)
        k = 0
        while k < len(shapes):
            for j in range(k + 1, len(shapes)):
                a, b = shapes[k], shapes[j]
                if a.distance(b) < 0.3 and any(w["tagged"] and w["line"].intersection(a).length > 4 and w["line"].intersection(b).length > 4 for w in self.near(a)):
                    self.log("bridge in two pieces", *self.where(a), "and", *self.where(b))
                    shapes[k] = solid(a.union(b))
                    del shapes[j]
                    k -= 1
                    break
            k += 1
        return shapes

    def main(self, shape):
        """The best way on a bridge: its group, all ways of that group on it, its line and what branches off."""
        # The survey calls the ground below a footbridge rails, too.
        rail = self.survey.all["rail"].intersection(shape).area > shape.area / 2 and not (
            any(w["tagged"] and w["group"] != "rail" and w["line"].intersection(shape).length > 0.5 * shape.length / 2 for w in self.near(shape)) and not any(w["tagged"] and w["group"] == "rail" for w in self.near(shape)))
        on = [w for w in self.near(shape) if (w["tagged"] or not w["under"]) and (w["group"] == "rail") == rail and w["line"].intersection(shape).length > 4]
        tagged = [w for w in on if w["tagged"]]
        for kind in ("rail", "road", "foot"):
            for found in (tagged, on):
                chosen = [w for w in found if w["group"] == kind]
                if not chosen or (found is on and tagged):
                    continue
                if found is on:  # an ordinary street that the survey sees on a bridge: the part on it
                    best = max(chosen, key=lambda w: w["line"].intersection(shape).length)
                    return kind, on, max(lines_of(best["line"].intersection(shape)), key=lambda g: g.length), []
                # Ways side by side are not one path: only those that hang together with the one longest on the bridge.
                best = max(chosen, key=lambda w: w["line"].intersection(shape).length)
                chosen = [w for w in self.ways if w["tagged"] and w["group"] == kind and w["line"].distance(shape) < 400] if kind != "foot" else [w for w in self.ways if w["tagged"] and w["group"] == kind and w["line"].distance(shape) < 5]
                chain, grown = [best["line"]], True
                while grown:
                    grown = False
                    for w in chosen:
                        if w["line"] not in chain and any(Point(p).distance(Point(q)) < 0.05 for g in chain for p in (g.coords[0], g.coords[-1]) for q in (w["line"].coords[0], w["line"].coords[-1])):
                            chain.append(w["line"])
                            grown = True
                    if kind == "foot" and not grown:  # flights that the survey joins and OpenStreetMap does not
                        gaps = [(Point(p).distance(Point(q)), p, q, w["line"]) for w in chosen if w["line"] not in chain for g in chain for p in (g.coords[0], g.coords[-1]) for q in (w["line"].coords[0], w["line"].coords[-1])]
                        gaps = [g for g in gaps if g[0] < 12 and shape.buffer(0.5).contains(LineString(g[1:3]))]
                        if gaps:
                            _, p, q, g = min(gaps, key=lambda g: g[0])
                            chain += [LineString([p, q]), g]
                            grown = True
                line, rest = longest_path(chain, kind == "foot")
                return kind, on, line, rest
        c = np.array(shape.minimum_rotated_rectangle.exterior.coords)
        a, b = sorted(((c[0], c[1]), (c[1], c[2])), key=lambda q: -np.linalg.norm(q[1] - q[0]))
        middle, way = np.array(shape.centroid.coords[0]), (a[1] - a[0]) / 2
        return "rail" if rail else "foot", on, LineString([middle - way, middle + way]), []

    def lengthened(self, shape, line):
        """The survey ends some bridges above the bank: they reach on over the way there, as far as they are tagged."""
        for i in (0, -1):
            for g in lines_of(line.difference(shape)):
                end = Point(line.coords[i])
                if g.distance(end) > 0.01 or not 3 < g.length < 25 or g.distance(shape) > 0.1:
                    continue
                s = line.project(end)
                way = 1 if i else -1
                edge = s - way * g.length
                low, high = (float(self.natural(*q)) for q in (at(line, edge + way * 2), np.array(end.coords[0])[:2] + way * facing(line, s) * 4))
                sides = self.section(shape, line, edge - way * 3)
                if high - low > 2.5 and sides:
                    shape = solid(shape.union(self.strip(shapely.ops.substring(line, *sorted((edge - way * 3, s))), sides)))
                    self.log("bridge reaches on to the end of its way", *self.where(shape), round(g.length), "m")
        return shape

    @staticmethod
    def registered(shape, line):
        """How far the line of a footbridge has to move to run in the middle of its narrow outline."""
        near = line.intersection(shape.buffer(3))
        tries = [np.array([x, y]) for x in np.arange(-2.4, 2.5, 0.4) for y in np.arange(-2.4, 2.5, 0.4)]
        score = [shape.intersection(shapely.transform(near, lambda c: c + t).buffer(0.7, cap_style="flat")).area / near.buffer(0.7, cap_style="flat").area - 0.02 * np.hypot(*t) for t in tries]
        best = int(np.argmax(score))
        return tries[best] if score[best] > score[len(tries) // 2] + 0.08 else np.zeros(2)

    def section(self, shape, line, s):
        """How far a shape reaches to the left and to the right of a line."""
        p, d = at(line, s), facing(line, s, 3)
        n = np.array([-d[1], d[0]])
        cut = [g for g in lines_of(shape.intersection(LineString([p - n * 30, p + n * 30])))]
        if not cut:
            return None
        v = np.array([[(np.array(c) - p) @ n for c in g.coords] for g in [min(cut, key=lambda g: g.distance(Point(p)))]])
        return float(v.max()), float(-v.min())

    @staticmethod
    def strip(line, sides):
        """The surface between two lines beside a line."""
        l, r = max(sides[0], 0.05), max(sides[1], 0.05)
        return unary_union([line.buffer(l, single_sided=True, join_style="mitre"), line.buffer(-r, single_sided=True, join_style="mitre")]).buffer(0.02)

    def completed(self, shape, kind, line):
        """A bridge that the survey cuts at the border, and what covers it beyond."""
        if shape.distance(self.border.exterior if self.border.geom_type == "Polygon" else self.border.boundary) > 1:
            return shape, []
        beyond = [g for g in lines_of(line.difference(shape)) if g.length > 3 and g.intersection(self.border).length < 0.5 * g.length and g.distance(shape) < 0.1]
        if not beyond:
            return shape, []
        far = max(beyond, key=lambda g: g.length)
        s0, s1 = sorted(line.project(Point(far.coords[i])) for i in (0, -1))
        cut, way = (s0, -1) if s0 > 0.5 else (s1, 1)
        inner = cut + way * 4
        whole = self.section(shape, line, inner) or (5, 5)
        lane = self.section(self.survey.all["road"], line, inner) if kind == "road" else None
        a, b = min(inner, s0 if way < 0 else s1), max(inner, s1 if way < 0 else s0)
        piece = shapely.ops.substring(line, *((inner, s1) if way < 0 else (s0, inner)))
        self.log("bridge goes on beyond the border", *self.where(shape), round(far.length), "m, sides", np.round(whole, 1), "asphalt", None if lane is None else np.round(lane, 1), "from", round(a), "to", round(b))
        piece_shape = self.strip(piece, whole)
        out = solid(shape.union(piece_shape))
        # The terrain model leaves out the ramp behind, too: filled up as high as the surface model sees the streets there.
        last = s1 if way < 0 else s0
        end = at(line, last)
        level = float(np.nanmedian(self.survey.surface(*(end + np.array([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]])).T)))
        if kind == "road" and np.isfinite(level):
            streets = [w["line"].buffer(6 if w["group"] == "road" else 2) for w in self.near(Point(end).buffer(70)) if w["group"] != "rail" and not w["under"]]
            on = unit(end - at(line, last + 4 * way)) * 70
            behind = LineString([end, end + on]).buffer(70, cap_style="flat")  # not beside the bridge, where the surface model sees its edge
            bed = unary_union(streets).intersection(Point(end).buffer(70)).intersection(behind).difference(self.border).difference(out)
            if not bed.is_empty:
                self.fill(bed, level)
        new = piece_shape.difference(shape)
        return out, [(BALLAST, new)] if kind == "rail" else [(ROAD, self.strip(piece, lane or (4, 4)).intersection(new.buffer(0.1))), (PAVED, new)]

    # --- heights -------------------------------------------------------------------
    def end_height(self, p, out, kind, shape):
        """Height of the street at an end of a bridge, from where it goes on: the coarse terrain falls off before the end."""
        n = np.array([-out[1], out[0]])

        def level(q):
            return float(np.median(self.natural(*(q[:, None] + np.outer(n, [-1.2, 0, 1.2])))))

        close = max(level(p + out * s) for s in (1.5, 2.25, 3, 3.75))
        lines = [w["line"] for w in self.near(Point(p + out * 12).buffer(14)) if not w["under"] and w["group"] == kind and (kind != "road" or w["t"]["highway"] in CARS)]
        net, got = unary_union(lines) if lines else None, []
        for s in np.arange(4, 20.1, 1):
            q = p + out * s
            if net is not None and net.distance(Point(q)) < 6:
                q = np.array(shapely.ops.nearest_points(net, Point(q))[0].coords[0])
            elif net is not None:
                continue
            if not shape.buffer(1.5).contains(Point(q)):
                got.append((s, level(q)))
        if kind == "foot":  # stairs end on a slope: only the ground right there counts
            return min(close, level(p + out * 1.5) + 0.3)
        if len(got) < 6:
            return close
        # The straight line that most of the places lie on: those beside a wall are too low.
        s, z = np.array(got).T
        best = max((((np.abs(z - z[i] - g * (s - s[i])) < 0.12).sum(), -abs(g), z[i] - g * s[i]) for i in range(len(s)) for j in range(i + 3, len(s)) for g in [(z[j] - z[i]) / (s[j] - s[i])] if abs(g) < 0.1), default=None)
        return close if best is None else float(best[2])

    @staticmethod
    def reached(s, z, ends):
        """Which heights of the surface model hang together with an end of the bridge without a jump: trees above it and trains do not."""
        out = np.zeros(len(s), bool)
        for order, start in ((np.arange(len(s)), ends[0]), (np.arange(len(s))[::-1], ends[1])):
            at, h, spare = s[order[0]], start, 1.2
            for i in order[np.isfinite(z[order])]:
                gap = abs(s[i] - at)
                if abs(z[i] - h) <= 0.8 * min(gap, 2) + 0.15 * gap + 0.1 + spare:
                    out[i], at, h, spare = True, s[i], z[i], 0
        return out

    @staticmethod
    def smooth(s, z, ok, kind):
        """A line through measured heights: straight pieces fitted around every place, without what stands on the deck."""
        reach = 2.5 if kind == "foot" else 9.0
        ok = ok.copy()
        for last in (False, False, True):
            out = np.empty(len(s))
            for i, u in enumerate(np.clip(s, s[ok].min(), s[ok].max())):
                w = np.where(ok, np.clip(1 - (np.abs(s - u) / reach) ** 3, 0, 1), 0)
                x, y = s - u, np.where(ok, z, 0)
                a0, a1, a2, b0, b1 = w.sum(), (w * x).sum(), (w * x * x).sum(), (w * y).sum(), (w * x * y).sum()
                det = a0 * a2 - a1 * a1
                out[i] = (a2 * b0 - a1 * b1) / det if det > 1e-6 * a0 * a0 else b0 / a0
            if not last and kind != "foot":
                off = np.abs(np.where(ok, z, out) - out)
                ok &= off < max(0.1, 2.5 * np.std(off[ok]))
        return out

    def profile(self, b, ends):
        """Height along the line of a bridge, every metre."""
        line, long = b.line, b.line.length
        s = np.linspace(0, long, max(3, int(np.ceil(long / STEP)) + 1))
        p = np.array([at(line, u) for u in s])
        dirs = np.array([facing(line, u) for u in s])
        across = np.column_stack([-dirs[:, 1], dirs[:, 0]])
        seen = np.stack([self.survey.surface(*(p + across * v).T) for v in ((-0.4, 0, 0.4) if b.kind == "foot" else (-1.2, -0.6, 0, 0.6, 1.2))])
        bare = self.natural(*p.T)
        inner = (s > 1) & (s < long - 1)
        z, there = np.nanmedian(seen, axis=0), np.isfinite(seen).any(axis=0)
        if b.start is not None and np.nanmin(np.r_[z[:4], np.inf]) < b.start - 2:  # stairs newer than the surface model
            there[:] = False
        share = float(there[inner].mean())
        b.measured, ok, part = False, self.reached(s, z, ends), None
        b.clear = bool((ok | ~there).all())  # nothing hides the deck
        if share > 0.8 and ok[inner].mean() > 0.4:
            b.measured = True
            near = (np.abs(z - bare) < 0.8) & ((s < 4) | (s > long - 4))  # already on the ground
            if b.kind != "foot" and (ok & ~near).sum() > 3:
                ok &= ~near
            return s, self.smooth(s, z, ok, b.kind)
        if 0.15 < share and ok[there].mean() > 0.8 and (there[1] or there[-2]):  # a raster covers one end only
            cut = np.flatnonzero(ok)[[0, -1]]
            part = self.smooth(s, z, ok, b.kind), there[1], cut[1] if there[1] else cut[0]
        need = []
        for w in self.near(b.shape):
            if w["tagged"] or w["under"] or any(w is q for q in b.on) and w["line"].intersection(b.shape).length > 0.6 * long:
                continue
            for g in lines_of(w["line"].intersection(b.shape)):
                u = sorted(line.project(Point(c)) for c in g.coords)
                if not g.intersects(line) or u[-1] < 3 or u[0] > long - 3:
                    continue
                cross = at(line, line.project(g.intersection(line).centroid))
                if abs(facing(line, line.project(Point(cross)), 3) @ facing(g, g.project(Point(cross)), 3)) > 0.94:
                    continue
                for u in (max(u[0], 0), min(u[-1], long)):
                    k = int(np.argmin(np.abs(s - u)))
                    if 4 < s[k] < long - 4:
                        need.append((s[k], float(self.natural(*cross)) + ROOM[w["group"]], w["t"].get("name") or w["group"]))
        pts = sorted([(0.0, ends[0]), (float(long), ends[1])] + [(u, h) for u, h, _ in need])
        hull = []
        for u, h in pts:  # the upper hull: from end to end like a string over the points
            while len(hull) > 1 and (hull[-1][1] - hull[-2][1]) * (u - hull[-2][0]) <= (h - hull[-2][1]) * (hull[-1][0] - hull[-2][0]):
                hull.pop()
            hull.append((u, h))
        hull = [q for q in hull if 0 <= q[0] <= long]
        z = np.interp(s, *np.array(hull).T)
        if part:  # on from the measured part with its slope there, to the height of the other end
            known, first, k = part
            far, h = (long, ends[1]) if first else (0.0, ends[0])
            slope = (known[k] - known[k - 6]) / (s[k] - s[k - 6]) if first else (known[k + 6] - known[k]) / (s[k + 6] - s[k])
            v, w = s - s[k], far - s[k]
            z = np.where(s <= s[k] if first else s >= s[k], known, known[k] + slope * v + (h - known[k] - slope * w) * (v / w) ** 2)
            low = [(name, round(q - float(np.interp(u, s, z)), 1)) for u, q, name in need if np.interp(u, s, z) < q - 0.3]
            self.log("heights half measured", *self.where(b.shape), b.name, "too low above", low)
        elif len(hull) > 2:
            r = min(8, len(z) // 4)
            wide = np.r_[2 * z[0] - z[r:0:-1], z, 2 * z[-1] - z[-2:-r - 2:-1]]
            z = np.convolve(wide, np.ones(2 * r + 1) / (2 * r + 1), "valid")
        grade = np.abs(np.diff(z)).max() / (s[1] - s[0])
        self.fallback.append((self.where(b.shape), b.kind, b.name, round(b.shape.area), round(long), round(ends[0], 1), round(float(z.max()), 1), round(ends[1], 1), round(grade * 100, 1), sorted({n for *_, n in need})))
        return s, z

    # --- pieces --------------------------------------------------------------------
    def corners(self, line, kind):
        """The points where a bridge turns, at least 4 m apart and simplified to a fifth of a metre."""
        line = LineString(np.array(line.simplify(0.2 if line.length > 60 and kind != "rail" else 0.5).coords)[:, :2])
        c = [np.array(q) for q in line.coords]
        k = 1
        while k < len(c) - 1:
            a, d = unit(c[k] - c[k - 1]), unit(c[k + 1] - c[k])
            turn = np.degrees(np.arccos(np.clip(a @ d, -1, 1)))
            if turn < 1.5 or (turn < 30 and (np.linalg.norm(c[k] - c[k - 1]) < 4 and k > 1)):
                del c[k]
            else:
                k += 1
        return LineString(c)

    def cut(self, b):
        """Straight pieces of a bridge: shape, direction, start of the piece on the line, and where that is."""
        c = np.array(b.line.coords)
        if len(c) == 2:
            return [(b.shape, unit(c[1] - c[0]), c[0], 0.0)]
        d = np.array([unit(q) for q in np.diff(c, axis=0)])
        reach = max(Point(q).distance(b.line) for q in b.shape.exterior.coords) + 1
        normal = np.column_stack([-d[:, 1], d[:, 0]])
        joints = [normal[0]] + [(normal[i] + normal[i + 1]) / (1 + normal[i] @ normal[i + 1]) for i in range(len(d) - 1)] + [normal[-1]]
        start = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]
        out, rest = [], b.shape
        if b.kind == "foot":  # flights may run back beside each other: every place belongs to the nearest one
            dots = [(i, at(b.line, u)) for i in range(len(d)) for u in np.arange(start[i] + 0.1, start[i + 1], 0.2)]
            cells = polygons(shapely.voronoi_polygons(shapely.MultiPoint([q for _, q in dots]), extend_to=b.shape.buffer(5)))
            home = shapely.STRtree(cells).query(shapely.points([q for _, q in dots]), predicate="within")
            parts = [[] for _ in d]
            for dot, cell in home.T:
                parts[dots[dot][0]].append(cells[cell])
            out, rest = [b.shape.intersection(unary_union(q)).simplify(0.03) for q in parts], Polygon()
        for i in range(len(d)) if b.kind != "foot" else ():
            p, q = c[i] - (d[i] * 40 if i == 0 else 0), c[i + 1] + (d[i] * 40 if i == len(d) - 1 else 0)
            turn = (joints[i + 1] - joints[i]) @ d[i]  # below 0: the joints meet on the left
            inner = min(reach, 0.98 * np.linalg.norm(c[i + 1] - c[i]) / max(1e-6, abs(turn)))
            left, right = (inner if turn < 0 else reach), (inner if turn > 0 else reach)
            quad = Polygon([p + joints[i] * left, q + joints[i + 1] * left, q - joints[i + 1] * right, p - joints[i] * right]).buffer(0)
            got = rest.intersection(quad)
            rest = rest.difference(quad)
            out.append(got)
        for g in polygons(rest):  # what no piece has: to the one it shares most of its edge with
            k = int(np.argmax([g.buffer(0.02).intersection(q).area - g.distance(q) for q in out]))
            out[k] = out[k].union(g.buffer(0.005))
        return [(largest(q.buffer(0.005)), d[i], c[i], start[i]) for i, q in enumerate(out) if polygons(q) and q.area > 0.5]

    def plan(self, shape):
        """The bridge of a surveyed outline, or None where nothing runs over it that is known."""
        kind, on, line, rest = self.main(shape)
        moved = self.registered(shape, line) if kind == "foot" and any(w["tagged"] for w in on) else np.zeros(2)
        if moved.any():
            line, rest = (shapely.transform(g, lambda c: c + moved) for g in (line, MultiLineString(rest)))
            rest = lines_of(rest)
            self.log("footbridge", *self.where(shape), "lies", np.round(moved, 1), "m beside its line")
        if kind == "foot":  # corners that the survey leaves out
            gaps = [g for g in lines_of(line.difference(shape)) if g.length < 8 and all(Point(g.coords[i]).distance(shape) < 0.01 for i in (0, -1))]
            shape = solid(unary_union([shape] + [g.buffer(1.1, cap_style="flat", join_style="mitre") for g in gaps])) if gaps else shape
        shape, more = self.completed(shape, kind, line)
        shape = self.lengthened(shape, line) if kind == "road" else shape
        # From edge to edge of the outline, whether the tagged line is longer or shorter.
        c = np.array(line.coords)[:, :2]
        c = np.vstack([c[0] - unit(c[1] - c[0]) * 25, c, c[-1] + unit(c[-1] - c[-2]) * 25])
        inside = [g for g in lines_of(LineString(c).intersection(shape)) if g.length > 0.5]
        if not inside:
            return None
        whole = LineString(c)
        s = [whole.project(Point(q)) for g in inside for q in (g.coords[0], g.coords[-1])]
        line = shapely.ops.substring(whole, min(s), max(s))
        line = self.corners(line, kind)
        name = next((w["t"]["name"] for w in sorted(on, key=lambda w: (-w["tagged"], -w["line"].intersection(shape).length)) if w["t"].get("name")), "")
        side = [g for g in rest if kind == "foot" and g.difference(shape).length > 4 and g.distance(line) < 1.5]
        out = Bridge(shape, line, kind, on, name, more, side)
        out.moved = moved
        return out

    def decks(self, b, known=None, beside=()):
        """The decks of a bridge, one for every straight piece; `beside` are shapes that it joins without a step."""
        long, c = b.line.length, np.array(b.line.coords)
        out_a, out_b = unit(c[0] - c[1]), unit(c[-1] - c[-2])
        b.start = known[0] if known else None
        ends = known or [self.end_height(c[0], out_a, b.kind, b.shape), self.end_height(c[-1], out_b, b.kind, b.shape)]
        s, z = self.profile(b, ends)
        cuts = self.cut(b)
        if b.kind == "foot" and len(c) > 2:
            s, z = self.landings(b, s, z) if b.measured else self.stairs(b, s, z, ends)
        b.s, b.z = s, z
        slope, out = [(z[1] - z[0]) / (s[1] - s[0]), (z[-1] - z[-2]) / (s[-1] - s[-2])], []
        on = [w["t"] for w in b.on]
        for i, (shape, d, p, s0) in enumerate(cuts):
            def level(e, n):
                u = s0 + (e - p[0]) * d[0] + (n - p[1]) * d[1]
                return np.interp(u, s, z) + np.minimum(u, 0) * slope[0] + np.maximum(u - long, 0) * slope[1]

            land = [(way, 0) for way, here in ((-d, i == 0 and not beside), (d, i == len(cuts) - 1)) if here]
            joints = [q[0] for k, q in enumerate(cuts) if abs(k - i) == 1] + list(beside) + ([g.buffer(1.1, cap_style="flat") for g in b.branches])
            deck = Deck("rail" if b.kind == "rail" else "road", b.name, shape, d, self.survey, self.natural, land, None if b.measured and b.clear and len(cuts) == 1 and b.kind != "foot" else level, joints)
            deck.guessed = not b.measured
            deck.in_core, deck.more, deck.only = False, b.more, b.kind == "foot"
            deck.cars = any(t.get("highway") in CARS for t in on)
            deck.piers = [g for p in self.survey.objects["Pfeiler"] if p.intersects(shape) for g in polygons(p.intersection(shape.buffer(0.1))) if g.area > 0.3]
            out.append(deck)
        return out

    @staticmethod
    def landings(b, s, z):
        """Measured heights, but level where the bridge turns: the pieces on both sides must meet at one height."""
        half, z = max(0.8, b.shape.area / b.line.length / 2 + 0.2), z.copy()
        turns = np.cumsum(np.hypot(*np.diff(np.array(b.line.coords), axis=0).T))[:-1]
        height = np.interp(turns, s, z)
        for u, h in zip(turns, height):
            z[np.abs(s - u) < half] = h
        return s, z

    def stairs(self, b, s, z, ends):
        """A footbridge between stairs: they climb on the pieces tagged as steps, and the rest is level."""
        steps = [shapely.transform(w["line"], lambda c: c + b.moved).buffer(0.4) for w in self.near(b.shape) if w["t"].get("highway") == "steps" and w["tagged"]]
        if not steps:
            return s, z
        on = shapely.contains_xy(unary_union(steps), *np.array([at(b.line, u) for u in s]).T)
        half = max(0.8, b.shape.area / b.line.length / 2 + 0.2)
        for u in np.cumsum(np.hypot(*np.diff(np.array(b.line.coords), axis=0).T))[:-1]:  # nobody climbs in a corner
            on[np.abs(s - u) < half + 0.5] = False
        on[(s < 1.5) | (s > s[-1] - 1.5)] = False
        cuts = np.flatnonzero(np.diff(np.r_[1, on, 1]))
        level = max(((i, j) for i, j in zip(cuts[:-1], cuts[1:]) if not on[i]), key=lambda q: q[1] - q[0])
        rails = [Point(c) for w in self.near(b.line) if w["group"] == "rail" for g in [w["line"].intersection(b.line)] for q in getattr(g, "geoms", [g]) for c in q.coords]
        room = max((float(self.natural(q.x, q.y)) for q in rails), default=z[level[0]:level[1]].max() - ROOM["rail"]) + ROOM["rail"]
        out = np.full(len(s), room)
        if level[0] == 0 or level[1] == len(s):  # stairs at one end only: at the other the bridge meets the ground
            out[level[0]:level[1]] = np.linspace(ends[0] if level[0] == 0 else room, room if level[0] == 0 else ends[1], level[1] - level[0])
        for part, end in ((slice(0, level[0] + 1), ends[0]), (slice(None, level[1] - 2, -1), ends[1])):
            climb = np.cumsum(on[part].astype(float))
            if climb[-1]:  # flights and landings
                out[part] = end + (room - end) * climb / climb[-1]
        return s, out

    def branch(self, b, line):
        """Stairs that leave a footbridge at its side."""
        if Point(line.coords[0]).distance(b.line) > Point(line.coords[-1]).distance(b.line):
            line = line.reverse()
        u = b.line.project(Point(line.coords[0]))
        h0 = float(np.interp(u, b.s, b.z))
        shape = largest(line.buffer(1.1, cap_style="square", join_style="mitre").difference(b.shape))
        c = np.array(line.coords)[:, :2]
        whole = LineString(np.vstack([c[0] - unit(c[1] - c[0]) * 2, c, c[-1] + unit(c[-1] - c[-2]) * 5]))
        s = [whole.project(Point(q)) for g in lines_of(whole.intersection(shape)) for q in (g.coords[0], g.coords[-1])]
        line = self.corners(shapely.ops.substring(whole, min(s), max(s)), "foot")
        side = Bridge(shape, line, "foot", [], b.name)
        side.moved = b.moved
        c = np.array(line.coords)
        ground = self.end_height(c[-1], unit(c[-1] - c[-2]), "foot", shape)
        return side, [h0, ground]


def decks(survey, ways, under, natural, border, shapes, log, where, fill):
    """The decks of all surveyed bridges outside the core."""
    plans, out = Plans(survey, ways, under, natural, border, log, where, fill), []
    for shape in plans.joined(shapes):
        try:
            b = plans.plan(shape)
            made = plans.decks(b) if b else []
            sides = {(np.array(line.interpolate(0.5, normalized=True).coords[0]) - d.origin) @ d.dir > 0 for d in made for line in d.land} if len(made) == 1 else {0, 1}
            if not made or max(d.drop for d in made) < 1 or (len(sides) < 2 and not b.on):
                log("no deck for a bridge at", *where(shape), round(shape.area), "m2")
                if b and plans.fallback and plans.fallback[-1][0] == where(b.shape):
                    plans.fallback.pop()
                continue
            for line in b.branches:
                side, ends = plans.branch(b, line)
                made += plans.decks(side, ends, [b.shape])
            for d in made:
                d.moved, d.bridge = b.moved, len(out)
            out += made
        except Exception as error:
            log("SKIPPED a deck at", *where(shape), repr(error))
    for row in plans.fallback:
        log("heights guessed", *row)
    return out


def follow(streets, decks):
    """Footways move with their bridge (in place), and the ways that lead to it bend towards its new end."""
    for d in decks:
        if not d.moved.any():
            continue
        on = [r for r in streets if r["outer"] and r["foot"] and r["t"].get("bridge") not in (None, "no") and LineString(r["c"]).distance(d.shape) < 1 and not r.get("moved")]
        ends = unary_union([Point(r["c"][i]) for r in on for i in (0, -1)])
        for r in streets:
            if not r["outer"] or r.get("moved") or not on:
                continue
            for key in ("p", "c"):
                q = np.array(r[key], float)
                if any(r is o for o in on):
                    q[:, :2] += d.moved
                elif r["foot"]:
                    for i in (0, -1):
                        if ends.distance(Point(r[key][i][:2])) < 0.3:
                            q[:, :2] += d.moved * np.clip(1 - np.hypot(*(np.array(r[key], float)[:, :2] - r[key][i][:2]).T) / 8, 0, 1)[:, None]
                r[key] = q if key == "p" else [tuple(c) for c in q]
        for r in on:
            r["moved"] = True


def over_water(line, ways, water):
    """A bridge that OpenStreetMap ends in the stream goes on along the way it is part of, to the bank."""
    for _ in range(2):
        line = line.reverse()
        end, grown, long = Point(line.coords[-1]), [], 0
        while water.distance(end) < 0.6 and long < 15:
            on = next((w for w in ways if not w["tagged"] and min(Point(w["line"].coords[i]).distance(end) for i in (0, -1)) < 0.05 and w["line"].length > 1), None)
            if on is None:
                break
            way = on["line"] if Point(on["line"].coords[0]).distance(end) < 0.05 else on["line"].reverse()
            for s in np.arange(1, way.length + 1, 1):
                end = way.interpolate(min(s, way.length))
                grown, long = grown + [end.coords[0]], long + 1
                if water.distance(end) >= 0.6 or long >= 15:
                    break
            else:
                break
        if grown and water.distance(end) >= 0.6:
            line = LineString([*[c[:2] for c in line.coords], *grown])
    return line


def dry(streets, water, spans, log, where, outer=True):
    """Paths through ponds and basins run on a dam, and a way that ends in the river ends at its bank. Gives the water that is left."""
    ends = [Point(r["p"][i]) for r in streets for i in (0, -1)]
    tree, dams, spans = shapely.STRtree(ends), [], unary_union(spans)
    for r in streets:
        line = LineString(r["p"])
        if r["outer"] != outer or not r["foot"] or r["t"].get("bridge") not in (None, "no") or line.distance(water) > 0.8:
            continue
        wet = shapely.contains_xy(water, *r["p"].T)
        for i in (0, -1):  # a slipway
            if wet[i] and not wet.all() and len(tree.query(Point(r["p"][i]).buffer(0.5), predicate="intersects")) == 1:
                k = int(np.argmin(wet)) if i == 0 else len(wet) - int(np.argmin(wet[::-1]))
                keep = slice(k, None) if i == 0 else slice(0, k)
                if len(wet[keep]) > 1:
                    for key in ("p", "w", "island"):
                        r[key] = r[key][keep]
                    wet = wet[keep]
                    log("ends at the bank:", r["t"]["highway"], *where(line))
        part = LineString(r["p"]).intersection(water.buffer(0.8)).difference(spans)
        if part.length > 0.5:
            log("dam for", r["t"]["highway"], *where(part), round(part.length), "m")
            dams.append(LineString(r["p"]).intersection(part.buffer(2)).buffer(1.5))
    return water.difference(unary_union(dams)) if dams else water
