"""The two road tunnels that can be ridden: Hausmatt (Gäustrasse) and the underpass of the Rötzmattweg below the railway.

Plan from the official survey (tunnel, wall and bridge shapes), heights from the terrain in front of the portals and the bridge deck.
Works on finished data in local axes (x east, y up, z south) and changes terrain, roads, trees, objects and the solid mask near the portals only.
The fields are described at `Tunnel` in src/tunnels.ts.
"""
import math

import numpy as np
import shapely
from rasterio.features import rasterize
from rasterio.transform import from_origin
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import substring, unary_union

OE, ON = 2635200, 1244500
GRASS, MASKS = 6, 7  # kinds of surface in `top` besides those of the bridge decks: grass, and whatever the ground masks show there
TILE = 24            # larger cuttings are cut into several pads

# Not surveyed, only guessed:
CLEAR_A, CROWN_A = 5.0, 6.6    # Hausmatt: clear height at the walls, and below the crown of the vault
BOX_EAST, BOX_WEST = 90.7, 58   # metres of box (flat ceiling) at each end: 257 m of the 406 m were driven as a vault; how the rest is shared out is a guess
SPRING_B, RISE_B = 396.73, 4.49  # Rötzmatt, from a photo of the south-west mouth: the round vault begins at this height above sea all the way, 2.4 m above the street there
TOP_B = 403.17                 # and its slab; the copings of the wing walls fall from there (metres per metre) along the surveyed outer edges
WINGS_B = dict(w1=([(-407.58, 344.4), (-419.14, 348.94)], 0.623), w2=([(-396.01, 355.2), (-399.26, 366.43)], 0.667))
KERB = 0.08
FACE_EAST = 13.3               # the survey draws the covered road from the first beams of the portal on; the tube begins so far behind them, at the side walls
NOOK = np.array([(-357.25, 320.17), (-355.75, 318.55)])
CREST = 0.12                   # top of the retaining walls above the ground behind them


def cutting(tunnel, streets, above, natural, e, n):
    """Ground (at the points e, n; infinite elsewhere) of a short tunnel that is a street below decks: straight between the places 15 m before and
    behind it, where the terrain model sees the street. Below a deck hardly wider than the street it reaches from wall to wall."""
    a, b = np.array(tunnel.coords[0]), np.array(tunnel.coords[-1])
    ends, wide = [], 6.0
    for q in (a, b):
        p, w = min(((p, w) for r in streets for k in (0, -1) for p, w in [(r["p"][::1 if k == 0 else -1], r["w"])] if not tunnel.buffer(1).contains(LineString(p))),
                   key=lambda s: np.hypot(*(s[0][0] - q)))
        wide = max(wide, float(np.median(w)))
        line = LineString(p)
        ends.append(np.array([line.interpolate(k).coords[0] for k in (15, 0)]))
    line = LineString(np.vstack([ends[0], np.array(tunnel.coords)[1:-1], ends[1][::-1]]))
    h = [float(np.min(natural(*(q[0] + np.array([[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]])).T))) for q in ends]
    open_ = line.buffer(wide / 2 + 0.8, cap_style="flat")
    narrow = [d for d in above if d.intersection(line).length > 0 and d.area / d.intersection(line).length < 2.2 * wide]
    open_ = unary_union([open_, unary_union(narrow).convex_hull.intersection(line.buffer(1.1 * wide))] if narrow else [open_])
    pts = shapely.points(e, n)
    level = np.interp(shapely.line_locate_point(line, pts), [0, line.length], h)
    return np.where(shapely.contains(open_, pts), level, np.inf)


def flip(shape):
    """LV95 to local axes."""
    return shapely.transform(shape, lambda c: np.column_stack([c[:, 0] - OE, ON - c[:, 1]]))


def unflip(shape):
    """Local axes to LV95."""
    return shapely.transform(shape, lambda c: np.column_stack([c[:, 0] + OE, ON - c[:, 1]]))


def unit(v):
    return np.asarray(v, float) / np.linalg.norm(v)


def right(d):
    return np.array([-d[1], d[0]])


def flat(p, digits=2):
    return np.asarray(p, float).round(digits).ravel().tolist()


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def edge(shape, a, b):
    """The outline of a shape from its corner next to a to the one next to b, the shorter way round."""
    ring = np.array(shape.exterior.coords)[:-1]
    i, j = (int(np.argmin(np.linalg.norm(ring - p, axis=1))) for p in (a, b))
    n = len(ring)
    ways = [ring[[(i + k) % n for k in range((j - i) % n + 1)]], ring[[(i - k) % n for k in range((i - j) % n + 1)]]]
    return min(ways, key=lambda w: np.linalg.norm(np.diff(w, axis=0), axis=1).sum())


def even(line, step):
    line = LineString(line)
    n = max(1, math.ceil(line.length / step - 1e-6))
    return np.array([line.interpolate(k / n, normalized=True).coords[0] for k in range(n + 1)])


def reach(p, d, line, far=16):
    """Distance from p in direction d to a line; nan without a hit."""
    hit = LineString([p, p + d * far]).intersection(line)
    return np.nan if hit.is_empty else Point(p).distance(hit)


class Ground:
    """The 2 m terrain as the game sees it, in local axes."""

    def __init__(self, dem, x0, z0, step):
        self.dem, self.x0, self.z0, self.step = dem, x0 + step / 2, z0 + step / 2, step

    def at(self, x, z):
        u, v = (np.asarray(x, float) - self.x0) / self.step, (np.asarray(z, float) - self.z0) / self.step
        j, i = np.floor(u).astype(int), np.floor(v).astype(int)
        f, g, d = u - j, v - i, self.dem
        return (d[i, j] * (1 - f) + d[i, j + 1] * f) * (1 - g) + (d[i + 1, j] * (1 - f) + d[i + 1, j + 1] * f) * g

    def nodes(self, shape):
        """Index and place of the nodes inside the bounds of a shape."""
        x0, z0, x1, z1 = shape.bounds
        j = np.arange(math.floor((x0 - self.x0) / self.step), math.ceil((x1 - self.x0) / self.step) + 1)
        i = np.arange(math.floor((z0 - self.z0) / self.step), math.ceil((z1 - self.z0) / self.step) + 1)
        j, i = (a.ravel() for a in np.meshgrid(j, i))
        return i, j, self.x0 + j * self.step, self.z0 + i * self.step


class Tube:
    """Centre line, inner walls, kerbs and floor of one tunnel."""

    def __init__(self, left, right_, road, start, end, split=0.0):
        """left, right_: inner walls along the direction of travel; road: shape of the carriageway;
        start, end: height and slope (up, along the direction) at the faces; split: length over which the line moves to the middle of a wider mouth."""
        left, right_ = LineString(left), LineString(right_)
        wall = even(right_.coords, 1)  # the line follows this wall; the other one may step back
        d = np.gradient(wall, axis=0)
        wide = np.array([reach(q, -right(unit(t)), left) for q, t in zip(wall, d)])
        wide = np.where(np.isfinite(wide), wide, np.nanmedian(wide))
        half = np.full(len(wall), np.median(wide) / 2)
        s = np.arange(len(wall)) * right_.length / (len(wall) - 1)
        if split:
            half += (wide[1] / 2 - half) * (1 - smooth(s / split))
        p = np.array([q - right(unit(t)) * h for q, t, h in zip(wall, d, half)])
        for _ in range(12):  # the survey rounds to centimetres
            p[1:-1] = (p[:-2] + 2 * p[1:-1] + p[2:]) / 4
        for e in (0, -1):  # the ends stand square on the faces
            q, face = (np.array(left.coords[e]) + right_.coords[e]) / 2, left.coords[e] - np.array(right_.coords[e])
            n = unit(right(face)) * np.sign(right(face) @ (p[5 if e == 0 else -6] - q))
            far = np.linalg.norm(p - p[e], axis=1)
            w = smooth((far - 2.5) / 9)[:, None]
            p = (q + n * far[:, None]) * (1 - w) + p * w
        line, sides, rim = LineString(p), (left, right_), road.exterior
        self.line, self.length = line, line.length

        def across(s):
            q, d = self.point(s), self.direction(s)
            out = [reach(q, -right(d) * (1 - 2 * k), side) for k, side in enumerate(sides)]
            kerbs = [reach(q, -right(d) * (1 - 2 * k), rim) for k in (0, 1)]
            out = [o if np.isfinite(o) else np.linalg.norm(np.array(side.coords[0 if s < 5 else -1]) - q) for o, side in zip(out, sides)]
            return np.array(out + [k if np.isfinite(k) and k < o - 0.3 else o for o, k in zip(out, kerbs)])

        at = [k * line.length / math.ceil(line.length / 2) for k in range(math.ceil(line.length / 2) + 1)]
        cut = [across(v) for v in at]
        for e, v in ((0, 0.05), (-1, line.length - 0.05)):  # the surveyed carriageway ends just behind the face
            near, wall = cut[1 if e == 0 else -2], across(v)[:2]
            cut[e] = np.r_[wall, np.where(near[2:] < near[:2], near[2:], wall)]
        for a, b, ca, cb in list(zip(at[:-1], at[1:], cut[:-1], cut[1:])):
            if np.abs(cb - ca).max() > 0.4:  # a step in a wall or the end of a pavement
                while b - a > 0.02:
                    m = (a + b) / 2
                    cm = across(m)
                    a, b = (a, m) if np.abs(cm - ca).max() > np.abs(cm - cb).max() else (m, b)
                at += [a - 0.15, b + 0.15]
                cut += [ca, cb]
        order = np.argsort(at)
        self.s, self.cut = np.array(at)[order], np.array(cut)[order]
        self.xz = np.array([self.point(v) for v in self.s])
        (h0, m0), (h1, m1), n, t = start, end, line.length, self.s / line.length
        self.y = h0 + (h1 - h0) * smooth(t) + m0 * n * (t ** 3 - 2 * t * t + t) + m1 * n * (t ** 3 - t * t)

    def point(self, s):
        return np.array(self.line.interpolate(s).coords[0])

    def direction(self, s):
        s = min(max(s, 1), self.length - 1)
        return unit(self.point(s + 1) - self.point(s - 1))

    def outline(self, a=0.0, b=None):
        """Plan of the inside between two running lengths."""
        ok = (self.s >= a - 1e-6) & (self.s <= (self.length if b is None else b) + 1e-6)
        n = np.array([right(self.direction(s)) for s in self.s])
        return Polygon(np.vstack([(self.xz - n * self.cut[:, :1])[ok], (self.xz + n * self.cut[:, 1:2])[ok][::-1]]))


def cells(ring, grid_x, grid_z):
    """Triangles inside a ring, cut along the cells of a grid."""
    tri = []
    shapely.prepare(ring)
    for x in map(int, grid_x[:-1]):
        for z in map(int, grid_z[:-1]):
            box = shapely.box(x, z, x + 1, z + 1)
            if ring.contains(box):
                tri += [x, z, x, z + 1, x + 1, z, x + 1, z, x, z + 1, x + 1, z + 1]
            elif ring.intersects(box):
                piece = ring.intersection(box)
                for g in getattr(piece, "geoms", [piece]):
                    if g.geom_type == "Polygon" and g.area > 1e-3:
                        for t in shapely.constrained_delaunay_triangles(g).geoms:
                            if t.area > 1e-5:
                                tri += flat(np.array(shapely.geometry.polygon.orient(t).exterior.coords)[:3])
    return tri


def tiles(ring):
    """Cut a long ring into pieces whose grids stay small."""
    x0, z0, x1, z1 = ring.bounds
    for x in np.arange(math.floor(x0 / TILE), math.ceil(x1 / TILE)):
        for z in np.arange(math.floor(z0 / TILE), math.ceil(z1 / TILE)):
            piece = ring.intersection(shapely.box(x * TILE, z * TILE, (x + 1) * TILE, (z + 1) * TILE))
            yield from (g for g in getattr(piece, "geoms", [piece]) if g.geom_type == "Polygon" and g.area > 1e-3)


def raster(ring, height, kind):
    """A fine height grid (1 m, on the nodes of the terrain) over a ring; height is a function of x and z."""
    x0, z0, x1, z1 = ring.bounds
    gx, gz = np.arange(math.floor(x0), math.ceil(x1) + 1), np.arange(math.floor(z0), math.ceil(z1) + 1)
    x, z = np.meshgrid(gx, gz)
    h = height(x.ravel().astype(float), z.ravel().astype(float))
    return dict(ring=flat(np.array(ring.exterior.coords)[:-1]), o=[int(gx[0]), int(gz[0]), 1, 0], step=1, nu=len(gx), nv=len(gz), h=flat(h, 3), top=[[kind, cells(ring, gx, gz)]])


def grid_height(g, x, z):
    u, v = np.asarray(x, float) - g["o"][0], np.asarray(z, float) - g["o"][1]
    h = np.array(g["h"]).reshape(g["nv"], g["nu"])
    j, i = np.floor(u).astype(int).clip(0, g["nu"] - 2), np.floor(v).astype(int).clip(0, g["nv"] - 2)
    f, k = u - j, v - i
    return (h[i, j] * (1 - f) + h[i, j + 1] * f) * (1 - k) + (h[i + 1, j] * (1 - f) + h[i + 1, j + 1] * f) * k


def on_pads(tunnels, x, z, h):
    """Heights h, but those of the pads where a point lies on one."""
    h = np.array(h, float)
    for t in tunnels:
        for g in t["pads"]:
            on = shapely.contains_xy(ring_of(g), x, z)
            h[on] = grid_height(g, x[on], z[on])
    return h


def ring_of(g):
    return Polygon(np.array(g["ring"]).reshape(-1, 2))


def nearest(x, z, px, pz, value, count=4):
    """Mean of the nearest known values, weighted by distance."""
    d = np.hypot(np.asarray(x)[:, None] - px, np.asarray(z)[:, None] - pz) + 0.05
    k = np.argsort(d, axis=1)[:, :count]
    w = np.take_along_axis(d, k, 1) ** -2.0
    return (value[k] * w).sum(1) / w.sum(1)


def on_grid(ring, open_, stone, ground):
    """Move the open edges of a ring onto the lines between the terrain nodes: only there do a fine grid and the folded terrain meet without a gap.
    Cells that an open edge crosses go to the ring, or to the terrain where they are steep or touch a wall.
    Returns the ring and its open edges, run on to the next nodes: along these lines the terrain has to stay as it is."""
    k, inside, outside = ground.step, [], []
    for u, v in zip(*ground.nodes(open_)[2:]):
        c = shapely.box(u, v, u + k, v + k)
        if c.intersection(open_).length > 1e-6:
            corners = ground.at(np.array([u, u + k, u, u + k]), np.array([v, v, v + k, v + k]))
            (inside if c.distance(stone) > 0.02 and np.ptp(corners) < 0.6 else outside).append(c)
    ring = ring.union(unary_union(inside)).difference(unary_union(outside))
    ring = max(getattr(ring, "geoms", [ring]), key=lambda g: g.area)
    assert ring.is_valid and not ring.interiors, "ring"
    edge_, lines = ring.exterior.difference(stone.buffer(0.02)), []
    for u, v in zip(*ground.nodes(edge_)[2:]):
        lines += [c for c in (LineString([(u, v), (u + k, v)]), LineString([(u, v), (u, v + k)])) if c.intersection(edge_).length > 1e-6]
    return ring, unary_union(lines)


class Cutting:
    """The sunken road in front of the portals: an exact floor between walls, while the terrain keeps the level above them."""

    def __init__(self, ground, chains, faces, out=(), nook=None):
        """chains: lines of walls and portal faces in order round the ring, the street goes on at terrain level between them, beyond the points `out`;
        faces: for each portal the middle of the mouth, direction outward, height and slope outward;
        nook: more ground that belongs to the street, and the line along nodes where it meets the terrain."""
        self.solid = unary_union([LineString(c) for c in chains])
        ring = Polygon(np.vstack([*chains, *([out] if len(out) else [])]))
        self.ring, self.open = on_grid(ring, ring.exterior.difference(self.solid.buffer(0.02)), self.solid, ground)
        if nook:
            more, line = Polygon(nook[0]), LineString(nook[1])
            self.ring = shapely.set_precision(self.ring.union(more.buffer(1e-3)), 1e-3)
            self.ring = max(getattr(self.ring, "geoms", [self.ring]), key=lambda g: g.area)
            assert not self.ring.interiors, "nook"
            self.solid, self.open = self.solid.union(self.ring.exterior.intersection(more.buffer(0.01)).difference(line.buffer(0.05))), unary_union([g for g in getattr(self.open.difference(more.buffer(0.02)), "geoms", [self.open]) if g.length > 0.6] + [line])
        self.faces = faces

    def floor(self, before, raw):
        """Street level inside: taken where the 2 m terrain is not smeared by the walls, level with the tunnel at the faces."""
        i, j, x, z = before.nodes(self.ring)
        p = shapely.points(x, z)
        ok = shapely.contains(self.ring, p) & (shapely.distance(self.solid, p) > 2.4)
        px, pz = x[ok], z[ok]
        # Near a portal the levelled streets are wrong: there they climb over the hill.
        far = np.min([np.hypot(px - f[0][0], pz - f[0][1]) for f in self.faces], axis=0)
        w = smooth((far - 9) / 8)
        value = before.dem[i[ok], j[ok]] * w + raw.dem[i[ok], j[ok]] * (1 - w)

        def height(x, z):
            p = shapely.points(x, z)
            h = nearest(x, z, px, pz, value)
            for q, d, level, slope in self.faces:
                s = (x - q[0]) * d[0] + (z - q[1]) * d[1]
                w = (1 - smooth((s - 2) / 10)) * (np.hypot(x - q[0], z - q[1]) < 25)
                h = h * (1 - w) + (level + slope * s) * w
            off = shapely.distance(self.open, p)
            w = 1 - smooth(off / 3)
            edge_ = before.at(x, z)
            edge_ = np.where(off > 0.01, np.minimum(edge_, h + 0.1), edge_)  # no heaps of smeared wall beside the edge
            return h * (1 - w) + edge_ * w
        return height


def level_ahead(ground, q, d):
    """Height and slope of the street in front of a face, from the terrain 3 to 13 m away (d points outward)."""
    s = np.arange(3, 13.1, 1)
    h = np.array([np.median(ground.at(*(q + d * a + right(d) * np.arange(-2, 2.1, 1)[:, None]).T)) for a in s])
    m, b = np.polyfit(s, h, 1)
    return float(b), float(m)


def add(survey, dem, natural, x0, z0, step, roads, rails, decks, solid, mask, trees, objects, base):
    """Build both tunnels. Changes dem, roads, rails, decks, solid and objects in place;
    returns the tunnels, the trees that are left and the plan of walls, mouths and box, where no kerb can be (local axes)."""
    carriageway = unary_union([flip(s) for s in survey.cover["road"]])
    tubes = [flip(s) for s in survey.objects["Tunnel_Unterfuehrung_Galerie"]]
    mauer = [flip(s) for s in survey.objects["Mauer"]]
    dem[:] = dem.round(2)  # as it is stored
    ground, before, raw = Ground(dem, x0, z0, step), Ground(dem.copy(), x0, z0, step), Ground(natural, x0, z0, step)

    def shape(shapes, *at):
        """The survey shape with a corner at a place."""
        return min((s for s in shapes if s.distance(Point(at)) < 1), key=lambda s: np.linalg.norm(np.array(s.exterior.coords) - at, axis=1).min())

    # --- plan ---
    middle = shape(tubes, 79.65, 543.67)
    whole = unary_union([middle, shape(tubes, -308.83, 449.48), shape(tubes, -315.79, 457.32)]).buffer(0.03, join_style="mitre").buffer(-0.03, join_style="mitre")
    north, south = (np.array(substring(LineString(g), FACE_EAST, 1e4).coords) for g in (
        edge(whole, (77.56, 530.97), (-308.83, 449.48)), edge(whole, (79.65, 543.67), (-315.79, 457.32))))
    bridge = next(d for d in decks if d["n"] == "Gäustrasse" and abs(d["o"][0] - 108) < 9)

    def deck_level(x, z):
        ox, oz, dx, dz = bridge["o"]
        return float(np.interp((x - ox) * dx + (z - oz) * dz, bridge["s"] + np.arange(len(bridge["h"])) * bridge["step"], bridge["h"])) - bridge["x"] * ((z - oz) * dx - (x - ox) * dz)

    q = (north[0] + south[0]) / 2
    out = unit(right(north[0] - south[0]))
    out = out if out[0] > 0 else -out
    seen = q + FACE_EAST * out  # from here on the surface model shows the deck; behind it the deck runs on evenly below the portal
    fall = (deck_level(*seen) - deck_level(*(seen + 8 * out))) / 8
    east = deck_level(*seen) + fall * FACE_EAST, fall
    q = (north[-1] + south[-1]) / 2
    far = unit(q - (north[-3] + south[-3]) / 2)
    west_level, west_slope = level_ahead(raw, q, far)
    a = Tube(south, north, middle, east, (west_level, west_slope), split=53 - FACE_EAST)

    lane = shape(tubes, -404.85, 346.47)
    walk = shape(tubes, -365.72, 317.5)
    d = unit(np.array([-372.31, 311.39]) - [-404.85, 346.47])
    fronts = [edge(shape(mauer, *m), *ab) for m, ab in ((((-407.58, 344.4)), ((-407.58, 344.4), (-396.01, 355.2))), ((-364.09, 318.53), ((-373.99, 309.37), (-364.09, 318.53))))]

    def through(p):
        """A wall line of the underpass, run on to the front of both head walls."""
        ray = LineString([p - d * 20, p + d * 80])
        return [np.array(ray.intersection(LineString([f[0] - 3 * unit(f[-1] - f[0]), f[-1] + 3 * unit(f[-1] - f[0])])).coords[0]) for f in fronts]

    left, right_ = through(np.array([-404.85, 346.47])), through(np.array([-398.29, 352.6]))
    ends = []
    for k, sign in ((0, -1), (1, 1)):
        level, slope = level_ahead(raw, (left[k] + right_[k]) / 2, d * sign)
        ends.append((level, slope * sign))
    b = Tube(left, right_, lane, ends[0], ends[1])

    # --- cuttings ---
    trough, opposite = shape(mauer, -308.83, 449.48), shape(mauer, -350.01, 428.92)
    wings = [shape(mauer, -418.65, 349.39), shape(mauer, -399.44, 362.65), shape(mauer, -366.0, 301.66), shape(mauer, -357.25, 320.17)]
    lines = dict(
        n=np.vstack([edge(trough, (-308.83, 449.48), (-399.11, 367.45)), edge(wings[1], (-399.8, 366.05), (-399.8, 366.05))]), s=edge(trough, (-315.79, 457.32), (-344.51, 433.09)),
        s2=edge(opposite, (-350.01, 428.92), (-411.21, 381.42)),
        w1=edge(wings[0], (-405.27, 346.56), (-418.65, 349.39)), w2=edge(wings[1], (-398.04, 353.31), (-399.8, 366.05)),
        w3=edge(wings[2], (-372.06, 311.11), (-371.64, 286.4)), w4=edge(wings[3], (-365.94, 317.74), (-357.25, 320.17)))
    for key, f in (("w1", fronts[0]), ("w2", fronts[0]), ("w3", fronts[1]), ("w4", fronts[1])):  # they begin on the line of the face
        (p, q), (u, v) = lines[key][:2], (f[0], f[-1])
        lines[key][0] = p + (q - p) * np.cross([*(u - p), 0], [*(v - u), 0])[2] / np.cross([*(q - p), 0], [*(v - u), 0])[2]
        if key in WINGS_B:  # the survey runs them into the arch; in the photo they stand 0.6 m beside it
            lines[key][0] += unit(np.subtract(WINGS_B[key][0][0], lines[key][0])) * 0.6
    # The survey has an opening here towards a yard 4 m higher, too narrow for the 2 m terrain: closed with a wall, only guessed.
    lines["gap"] = np.vstack([lines["s"][-1], lines["s2"][0]])
    yard = Polygon(np.vstack([lines["gap"], (lines["gap"] + right(unit(lines["gap"][1] - lines["gap"][0])) * -0.6)[::-1]]))
    lines["w5"] = NOOK  # invented: closes the step between w4 and the house beside it
    bodies = dict(gap=yard, n=trough, s=trough, s2=opposite, w5=Polygon([*NOOK, NOOK[1] + [0.33, 0.3], NOOK[0] + [0.33, 0.3]]), w1=wings[0], w2=wings[1], w3=wings[2], w4=wings[3])
    # The street runs between walls all the way from the underpass to the west portal of the tunnel.
    long = Cutting(ground, [np.vstack([lines["w1"][::-1], lines["w2"], lines["n"][-2::-1], lines["s"], lines["s2"]])],
                   [(a.xz[-1], a.direction(a.length), a.y[-1], west_slope), (b.xz[0], -b.direction(0), b.y[0], -ends[0][1])])
    short = Cutting(ground, [np.vstack([lines["w3"][::-1], lines["w4"]])], [(b.xz[-1], b.direction(b.length), b.y[-1], ends[1][1])], [[-360, 306], [-363, 297], [-368, 285]],
                    # The corner between the wall and the house beside it: there the coarse terrain rises in front of both.
                    ([[-359, 317], [-359.001, 318.55], *lines["w4"][lines["w4"][:, 0] > -358.99], [-357.1, 320.3], [-355.7, 318.7], [-355, 317.7], [-355, 317]], [[-357, 317], [-355, 317]]))
    everything = [long, short]
    i, j = round((429 - ground.z0) / step), round((-351 - ground.x0) / step)  # end of the south wall at a yard entrance: one node smears the wall into the street
    for level in (dem, before.dem):
        level[i, j] = level[i, j + 1]

    # --- plan of the portal above the river bank, which src/portals.ts draws ---
    rim = shape(mauer, 48.83, 534.13)
    box = Polygon([(48.83, 534.13), (76.49, 528.67), (77.17, 528.59), (80.03, 546.0), (79.5, 546.1), (52.25, 549.53), (51.34, 549.73)])
    box = Polygon([edge(rim, c, c)[0] for c in np.array(box.exterior.coords)[:-1]])

    # --- terrain: natural again around the box and behind the faces, and at the level above the walls inside the cuttings ---
    rings = unary_union([c.ring for c in everything])
    masonry = unary_union([trough, opposite, yard, *wings] + [LineString(f).buffer(0.9, cap_style="flat") for f in fronts])
    for spot in (Polygon([(46, 526), (64, 526), (66, 553), (48, 553)]), *(Point(f[0]).buffer(11) for c in everything for f in c.faces)):
        i, j, x, z = before.nodes(spot)
        ok = shapely.contains_xy(spot, x, z) & ~shapely.contains_xy(rings, x, z) & (shapely.distance(unary_union([c.open for c in everything]), shapely.points(x, z)) > 3)
        dem[i[ok], j[ok]] = natural[i[ok], j[ok]]
    for c in everything:
        i, j, x, z = ground.nodes(c.ring.buffer(9))
        p = shapely.points(x, z)
        near = shapely.distance(c.ring, p) < 9
        smeared = shapely.distance(unary_union([rings, masonry]), p) < 0.7
        keep = shapely.distance(c.open, p) < 0.1
        good, bad = near & ~smeared & ~keep, shapely.distance(c.ring.union(masonry.intersection(c.ring.buffer(2.5))), p) < 0.7
        bad &= ~keep & (shapely.distance(c.solid, p) < 6)
        dem[i[bad], j[bad]] = nearest(x[bad], z[bad], x[good], z[good], dem[i[good], j[good]], 3)
    i, j, x, z = ground.nodes(box)  # the roof meets the plateau there; the nodes under its edge belong to both
    p = shapely.points(x, z)
    ok = shapely.contains(box, p) & (shapely.distance(LineString([(48.83, 534.13), (51.34, 549.73)]), p) < 3.4) & (shapely.distance(LineString(box.exterior.coords[:3]).union(LineString(box.exterior.coords[3:7])), p) > 2.1)
    dem[i[ok], j[ok]] = 401.2
    roof_west = np.array([[48.83, 534.13], [51.34, 549.73]])

    for line, drop in WINGS_B.values():  # the bank does not rise above the copings
        i, j, x, z = ground.nodes(LineString(line).buffer(3))
        p, line = shapely.points(x, z), LineString(line)
        off = shapely.distance(line, p)
        ok = (off < 3) & ~shapely.contains_xy(rings, x, z)
        most = TOP_B - 0.1 - drop * shapely.line_locate_point(line, p) + 0.35 * np.maximum(0, off - 0.6)
        dem[i[ok], j[ok]] = np.minimum(dem[i[ok], j[ok]], most[ok])

    dem[:] = dem.round(2)

    # --- floor grids ---
    pads = [raster(g, h, MASKS) for c in everything for h in [c.floor(before, raw)] for g in tiles(c.ring)]

    def floor(x, z):
        """Street level in the cuttings, also just outside their rings."""
        p, best = shapely.points(x, z), np.full(len(x), np.nan)
        gap = np.array([shapely.distance(ring_of(g), p) for g in pads])
        for k in np.unique(gap.argmin(0)):
            on = gap.argmin(0) == k
            best[on] = grid_height(pads[k], x[on], z[on])
        return best

    def mine(g):
        """0 for pads near the tunnel Hausmatt, 1 for those near the underpass."""
        q = ring_of(g).centroid
        return int(q.distance(Point(a.xz[-1])) > min(q.distance(Point(b.xz[k])) for k in (0, -1)))
    sides = unary_union([LineString(box.exterior.coords[:3]), LineString(box.exterior.coords[2:7])])
    hole_end = []
    for side in ((box.exterior.coords[0], box.exterior.coords[1]), (box.exterior.coords[5], box.exterior.coords[4])):
        line = even(side, 0.25)
        low = np.flatnonzero(ground.at(line[:, 0], line[:, 1]) < a.y[0] - 0.7)
        hole_end.append(line[low[0]])
    hole = Polygon([box.exterior.coords[0], hole_end[0], hole_end[1], box.exterior.coords[5], box.exterior.coords[6]])
    hole, _ = on_grid(hole, LineString([box.exterior.coords[6], box.exterior.coords[0]]), sides, ground)

    # --- walls ---
    def behind(line, side, t):
        """Highest ground behind a wall, for each point of its front face."""
        out = []
        for k, p in enumerate(line):
            d = unit(line[min(k + 1, len(line) - 1)] - line[max(k - 1, 0)])
            n = right(d) * side
            q = p + n * np.arange(0.05, t + 0.61, 0.15)[:, None]
            q = q[~shapely.contains_xy(rings, q[:, 0], q[:, 1])]
            out.append(ground.at(q[:, 0], q[:, 1]).max() + CREST if len(q) else np.nan)
        out = np.array(out)
        k = np.arange(len(out))
        out = np.interp(k, k[np.isfinite(out)], out[np.isfinite(out)])
        most = np.pad(out, 2, mode="edge")
        most = np.max([most[m:m + len(out) + 2] for m in range(3)], axis=0)
        return np.mean([most[m:m + len(out)] for m in range(3)], axis=0)  # an even coping, never below the ground

    def wall(k, line, body):
        line = even_corners(line, 1)
        side = 1 if body.intersection(LineString(line).buffer(0.5, single_sided=True)).area > body.intersection(LineString(line).buffer(-0.5, single_sided=True)).area else -1
        depth = [reach(p + right(unit(q - p)) * side * 0.02, right(unit(q - p)) * side, body.exterior) for p, q in zip(line[:-1], line[1:])]
        t = float(np.clip(np.nanmedian(depth), 0.4, 1.6))
        return dict(k=k, p=flat(line, 3), lo=flat(floor(line[:, 0], line[:, 1]) - 0.4), hi=flat(behind(line, side, t)), t=round(t, 2), side=side)

    def head(tube, start, ends, bottom, top, t=0.9):
        """Head wall in up to three pieces; the mouth stays open."""
        q, d = tube.xz[0 if start else -1], tube.direction(0 if start else tube.length)
        cut, y = tube.cut[0 if start else -1], float(tube.y[0 if start else -1])
        n = right(d)
        a, b = q - n * cut[0], q + n * cut[1]
        side = -1 if start else 1  # the pieces run from left to right as seen along the tunnel; its inside is behind them
        ends = sorted(ends, key=lambda e: (np.asarray(e) - q) @ n)
        o = 0.0 if tube.y[0] > 394.5 and start else 0.02  # the pieces overlap each other and the wing walls a little: no light between them
        pieces = [(ends[0] - n * o, a + n * 0.01, bottom), (a - n * 0.02, b + n * 0.02, y + tube.clear), (b - n * 0.01, ends[1] + n * o, bottom)]
        return [dict(k="head", p=flat([u, v], 3), lo=flat([lo, lo]), hi=flat([top(u), top(v)]), t=t, side=side) for u, v, lo in pieces if np.dot(np.subtract(v, u), n) > 0.012]

    def battered(key, outer, fall=None):
        """A wing wall that leans back: `q` is the outer edge of its coping, one point for each one of its foot `p`; `hi` the height there."""
        w = wall("wing", lines[key], bodies[key])
        foot, outer = np.reshape(w["p"], (-1, 2)), np.array(outer, float)
        corners = [np.linalg.norm(foot - c, axis=1).argmin() for c in lines[key]] if len(lines[key]) == len(outer) else [0, len(foot) - 1]
        q = np.column_stack([np.interp(np.arange(len(foot)), corners, outer[:, k]) for k in (0, 1)])
        s = np.r_[0, np.hypot(*np.diff(q, axis=0).T).cumsum()]
        w.update(q=flat(q), hi=flat(TOP_B - fall * s if fall else behind(q, w["side"], 0)))
        return w

    a.clear, b.clear = CLEAR_A, float(SPRING_B - b.y[0])

    def crest(tube, start):
        """Ground right behind a face, along its whole width."""
        q, d = tube.xz[0 if start else -1], tube.direction(0 if start else tube.length) * (1 if start else -1)

        def top(p):
            back = np.asarray(p) + d * np.arange(0.05, 1.6, 0.15)[:, None]
            return float(ground.at(back[:, 0], back[:, 1]).max()) + CREST
        return top

    walls_a = head(a, False, (lines["s"][0], lines["n"][0]), float(a.y[-1]) - 0.4, crest(a, False), 1.2)
    walls_a += [wall("wing", lines[k], bodies[k]) for k in ("n", "s", "gap", "s2")]
    walls_b = head(b, True, (lines["w1"][0], lines["w2"][0]), float(b.y[0]) - 0.4, crest(b, True)) + head(b, False, (lines["w3"][0], lines["w4"][0]), float(b.y[-1]) - 0.4, crest(b, False))
    walls_b += [battered(k, *WINGS_B[k]) for k in ("w1", "w2")]
    walls_b += [battered("w3", [(-373.99, 309.37), (-370.44, 305.76), (-367.72, 301.3), (-368.19, 295.56), (-372.19, 286.65)]), *(wall("wing", lines[k], bodies[k]) for k in ("w4", "w5"))]
    leaning = [Polygon(np.vstack([np.reshape(w["p"], (-1, 2)), np.reshape(w["q"], (-1, 2))[::-1]])).buffer(0) for w in walls_b if "q" in w]
    under_b = [max(getattr(g, "geoms", [g]), key=lambda v: v.area) for g in (v.difference(LineString(np.reshape(w["q"], (-1, 2))).buffer(0.2)).difference(rings) for v, w in zip(leaning, (w for w in walls_b if "q" in w)))]

    # --- roads ---
    tunnels = []
    for index, (tube, name, k, lanes, c, vault, crown, group, hole_, roof_, walls, under_) in enumerate((
            (a, "Tunnel Hausmatt", "primary", 2, 0, [BOX_EAST, round(a.length - BOX_WEST, 2)], CROWN_A, [g for g in pads if not mine(g)], [flat(np.array(hole.exterior.coords)[:-1])], None, walls_a, None),
            (b, "Rötzmattunterführung", "residential", 2, -1, [-2, round(b.length + 2, 2)], b.clear + RISE_B, [g for g in pads if mine(g)], [flat(np.array(g.exterior.coords)[:-1]) for g in under_b], None, walls_b, None))):
        p = np.column_stack([tube.xz[:, 0], tube.y, tube.xz[:, 1]])
        cut = tube.cut.round(3)
        tunnels.append(dict(n=name, k=k, l=lanes, c=c, p=flat(p, 3), s=flat(tube.s, 3), w=[flat(cut[:, 0], 3), flat(cut[:, 1], 3)], kerb=[flat(cut[:, 2], 3), flat(cut[:, 3], 3)],
                            up=KERB, h=round(tube.clear, 3), **(dict(level=SPRING_B) if tube is b else {}), vault=vault, crown=crown, pads=group, hole=hole_, roof=roof_, walls=walls, under=under_))
        street = "Gäustrasse" if tube is a else "Rötzmattweg"
        for end in (0, -1):
            face, d = tube.xz[end], tube.direction(0 if end == 0 else tube.length) * (-1 if end == 0 else 1)  # d points out of the tunnel
            best = min(((np.linalg.norm(np.array(r["p"])[[0, 2] if e == 0 else [-3, -1]] - tube.xz[end] - (0 if end or tube is b else [2.2, -0.4])), n, e)
                        for n, r in enumerate(roads) if r["n"] == street and "t" not in r for e in (0, -1)), key=lambda v: v[0])
            r = roads[best[1]]
            pts = np.array(r["p"]).reshape(-1, 3)
            pts = pts if best[2] == 0 else pts[::-1]
            ahead = (pts[:, [0, 2]] - face) @ d
            first = int(np.argmax(ahead > 1.5))
            pts = np.vstack([[face[0], tube.y[end], face[1]], pts[first:]])
            r["p"] = flat(pts if best[2] == 0 else pts[::-1])
            if "wide" in r:  # one width per point, and islands counted in points
                was, w = len(r["wide"]), r["wide"] if best[2] == 0 else r["wide"][::-1]
                w = [w[first], *w[first:]]
                if tube is b:  # the lanes meet those inside
                    w[:2] = [min(v, round(float(np.median(tube.cut[:, 2] + tube.cut[:, 3])), 1)) for v in w[:2]]
                r["wide"] = w if best[2] == 0 else w[::-1]
                if "gaps" in r and best[2] == 0:
                    r["gaps"] = [[max(0, u - first + 1), v - first + 1] for u, v in r["gaps"] if v > first]
                elif "gaps" in r:
                    r["gaps"] = [[u, min(v, was - first)] for u, v in r["gaps"] if u < was - first]
        wide = float(np.median(tube.cut[:, 2] + tube.cut[:, 3]))
        line = flat(p[np.unique(np.r_[0:len(p) - 1:2, len(p) - 1])])
        roads.append({**{key: v for key, v in r.items() if not isinstance(v, (list, dict))}, "k": k, "n": street, "w": round(wide, 1), "o": 0, "b": 0, "l": lanes, "c": int(c != 0), "t": index + 1,
                      "p": line, "wide": [round(wide, 1)] * (len(line) // 3)})
    for r in roads:
        if "t" in r:
            continue
        pts = np.array(r["p"]).reshape(-1, 3)
        for g in pads:
            on = shapely.contains_xy(ring_of(g), pts[:, 0], pts[:, 2])
            if on.any():
                pts[on, 1] = grid_height(g, pts[on, 0], pts[on, 2])
                r["p"] = flat(pts)

    # Tracks above a tunnel followed the dug street down; they lie on the ground again.
    over = unary_union([a.outline(), b.outline()]).buffer(25)
    for r in rails:
        pts = np.array(r["p"]).reshape(-1, 3)
        on = shapely.contains_xy(over, pts[:, 0], pts[:, 2])
        if on.any():
            low = ground.at(pts[on, 0], pts[on, 2]) - before.at(pts[on, 0], pts[on, 2])
            pts[on, 1] += np.where(low > 0.05, low, 0)
            r["p"] = flat(pts)

    # --- bridge deck below the portal ---
    ox, oz, dx, dz = bridge["o"]
    for k in range(len(bridge["h"])):
        s = bridge["s"] + k * bridge["step"]
        q = np.array([ox + dx * s, oz + dz * s])
        if q[0] < seen[0] and q[0] >= a.xz[0, 0] - 2.1:
            bridge["h"][k] = round(east[0] - fall * float((q - a.xz[0]) @ out), 3)
        elif q[0] < seen[0]:
            bridge["h"][k] = round(float(np.interp(a.line.project(Point(q)), a.s, a.y)) - 0.06, 3)
    inside, top = a.outline(), []  # its surface ends at the face, where the floor of the tunnel begins
    for kind, tri in bridge["top"]:
        out = []
        for t in np.array(tri).reshape(-1, 3, 2):
            shape_ = Polygon(t)
            if not shape_.intersects(inside):
                out += flat(t)
                continue
            rest = shape_.difference(inside)
            for g in getattr(rest, "geoms", [rest]):
                if g.geom_type == "Polygon" and g.area > 1e-3:
                    for v in shapely.constrained_delaunay_triangles(g).geoms:
                        out += flat(np.array(shapely.geometry.polygon.orient(v, 1 if shapely.LinearRing(t).is_ccw else -1).exterior.coords)[:3])
        if out:
            top.append([kind, out])
    bridge["top"] = top

    # --- solid mask, trees, objects ---
    # As drawn: the survey shapes are thicker in places and carry thin walls that nobody sees.
    stone = [LineString(np.reshape(w["p"], (-1, 2))).simplify(0.01).buffer(w["t"] * w["side"], single_sided=True, join_style="mitre").buffer(0.05) for w in walls_a + walls_b if w["k"] == "wing"]
    stone += [g.buffer(0.05) for g in leaning]
    for tube, first, wide in ((a, False, 0), (b, True, 0.6), (b, False, 0.6)):
        q, d = tube.xz[0 if first else -1], tube.direction(0 if first else tube.length) * (1 if first else -1)
        n, cut = right(d), tube.cut[0 if first else -1][:2] + 0.6 + wide
        cut = cut if first else cut[::-1]
        stone.append(Polygon([q - n * cut[0], q + n * cut[1], q + n * cut[1] + d, q - n * cut[0] + d]))
    # The narrow house between the end of w4 and the next one is an "open building" in the data, which one can walk through. It is drawn with
    # walls down to the ground and has no opening; through it one fell into the cutting.
    stone.append(shape([flip(s) for s in survey.cover["house"]], -357.25, 320.17))
    transform = from_origin(x0, -z0, mask, mask)
    solid |= rasterize([shapely.transform(s, lambda c: c * [1, -1]) for s in stone if not s.is_empty], out_shape=solid.shape, transform=transform, default_value=1, dtype="uint8")

    bare = Polygon([(43.5, 535), (70, 535), (70, 515), (64, 494), (56, 494), (56, 513), (50, 520), (46, 526)])  # slope north of the portal: photos show low shrubs only
    gone = unary_union([rings, masonry.buffer(0.7), box.buffer(1.5), bare])
    x, z = trees[:, 0] / 20, trees[:, 2] / 20
    keep = ~shapely.contains_xy(gone, x, z)
    near = np.zeros(len(trees), bool)
    for c in everything:
        near |= shapely.contains_xy(c.ring.buffer(12), x, z)
    near |= shapely.contains_xy(box.buffer(12), x, z)
    trees = trees.copy()
    trees[near, 1] = np.round((ground.at(x[near], z[near]) - base) * 20)
    street = carriageway.intersection(rings)
    mouths = unary_union([Point(f[0]).buffer(5) for c in everything for f in c.faces])
    for kind, list_ in objects.items():
        for o in list_:
            q = Point(o[0], o[2])
            if kind == "signal" and Point(b.xz[0]).distance(q) < 5:  # holds those who leave the underpass, so it stands on their right, on the pavement
                p = b.xz[0] - b.direction(0) * 5 - right(b.direction(0)) * (b.cut[0][0] + 1.2)
                o[0], o[2] = round(float(p[0]), 2), round(float(p[1]), 2)
                q = Point(o[0], o[2])
            for g in pads:
                if ring_of(g).contains(q):
                    o[1] = round(float(grid_height(g, o[0], o[2])), 2)
            if kind == "lamp" and rings.union(masonry).contains(q):  # mapped a little too far into the street: it stands behind the wall
                k = min(walls_a + walls_b, key=lambda w: LineString(np.reshape(w["p"], (-1, 2))).distance(q))
                line = LineString(np.reshape(k["p"], (-1, 2)))
                s = line.project(q)
                if line.distance(q) < 2 and 1 < s < line.length - 1:
                    u, v = (np.array(line.interpolate(s + m).coords[0]) for m in (-0.5, 0.5))
                    q = (u + v) / 2 + right(v - u) * k["side"] * (k["t"] + 0.4)
                    o[:3] = [round(float(q[0]), 2), round(float(ground.at(*q)), 2), round(float(q[1]), 2)]
        # No place for the signal at the west portal of the Hausmatt tunnel: the walls stand right beside the lanes.
        list_[:] = [o for o in list_ if not (kind == "signal" and Point(a.xz[-1]).distance(Point(o[0], o[2])) < 5) and (kind in ("zebra", "signal") or not unary_union([street, masonry, box]).contains(Point(o[0], o[2])))]
    return tunnels, trees[keep], unary_union([masonry.buffer(0.15), box, *(t.outline(*e).buffer(0.8) for t in (a, b) for e in ((0, 4), (t.length - 4, None)))])  # the surveyed street ends a little behind each face


def even_corners(line, step):
    """Points at most step apart, with all corners of the line kept."""
    return np.vstack([even(line[k:k + 2], step)[:-1] for k in range(len(line) - 1)] + [line[-1:]])
