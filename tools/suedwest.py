"""Olten SuedWest, the quarter between Autorenstrasse, Gruenderstrasse, Buehnenstrasse and Erfinderstrasse: what the survey does not know.

Outlines, heights, streets, lamps and the strip along Gruenderstrasse come from the survey and OpenStreetMap. Read from two photos: the forecourts are asphalt, that strip is
gravel with boulders and young trees on stakes, the lamps are slim and tall with two spotlights, "30" on the asphalt, white domes and rows of dark collectors on planted
roofs, the old gravel pit is bare with dry grass. The places of single boulders, trees, domes and collectors are invented.
src/suedwest.ts gives the shapes of the objects boulder, stake, spotlamp, speed30, dome, vent and collector. Coordinates of the world: x east, z south of ORIGIN.
"""
import math

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon

STREETS = Polygon([(-642, 313), (-560, 385), (-722, 530), (-796, 434)])  # the middle of the four streets
AROUND = STREETS.buffer(20, join_style="mitre")
INSIDE = STREETS.buffer(-4.5, join_style="mitre")
STRIP = Polygon([(-719, 503), (-658, 450), (-648, 461), (-709, 517)])  # gravel along Gruenderstrasse, green in the survey
FACING = [LineString([(-590, 424), (-712, 533)]), LineString([(-566, 372), (-640, 307)])]  # across Gruenderstrasse and Autorenstrasse
RIM = [(-1040, 860), (-1105, 765), (-1156, 670), (-1160, 600), (-1145, 530), (-1108, 484), (-1015, 385), (-911, 303), (-900, 255), (-818, 197), (-725, 194)]  # middle of the slope round the pit
PIT = Polygon([(-1062, 872), *((x + dx, z + dz) for (x, z), (dx, dz) in zip(RIM[1:], ((-18, 9), (-20, 0), (-20, -6), (-18, -10), (-14, -15), (-14, -15), (-12, -14), (-14, -14), (-4, -13), (6, -12)))),
               (-650, 205), (-640, 312), (-797, 434), (-722, 531), (-700, 575), (-800, 712), (-920, 809), (-1000, 880)])
GROVE = Polygon([(-835, 225), (-745, 212), (-732, 330), (-790, 332)])  # the only grown trees in the pit
SLOPE = LineString(RIM).buffer(15)
PATH = LineString([(-1122, 508), (-1104, 480), (-1074, 463), (-1043, 444), (-1010, 430), (-972, 408), (-949, 388)])  # trodden, from the notch in the slope down to the quarter
SPEED = [(-736.1, 514.7, -0.61, -0.79), (-707.0, 521.3, 0.745, -0.667), (-578.6, 400.0, -0.745, 0.667)]  # place on the right-hand lane and direction of travel
PALE, DRY, HERB = (180, 171, 153), (152, 119, 62), (112, 114, 62)  # gravel, dry grass and weeds; as colours of the aerial image, which the game mixes with a grey
COLLECTORS = ("{3C7B3C25", "{D89F0A80", "{22A65E42", "{35232961", "{7DEA9709")  # houses with rows of collectors, the first three as in the photo


def chance(x, z, salt):
    """0 to 1, hangs on the place alone."""
    v = np.sin(np.asarray(x) * 12.9898 + np.asarray(z) * 78.233 + salt * 37.719) * 43758.5453
    return v - np.floor(v)


def clouds(x, z, size, salt):
    """Soft noise, 0 to 1, with spots of about `size` metres."""
    u, v = x / size, z / size; i, j = np.floor(u), np.floor(v); s, t = (w * w * (3 - 2 * w) for w in (u - i, v - j))
    return (chance(i, j, salt) * (1 - s) + chance(i + 1, j, salt) * s) * (1 - t) + (chance(i, j + 1, salt) * (1 - s) + chance(i + 1, j + 1, salt) * s) * t


def pit(picture, x0, z0, step):
    """The old gravel pit in late summer. `picture`: red, green, blue (0 to 255) of the aerial image, which was taken in May, from the corner (x0, z0) in cells of `step` metres. Gives the
    picture with pale gravel on the slopes and dry grass where the pit was green, and how much of the lawn stays, 1 outside the pit and 0 in it: what is green there shows in the picture only. tools/build_world.py uses it for the tiles
    and tools/far.py for the far view, so the two are the same."""
    rows, cols = picture.shape[1:]; green = np.ones((rows, cols), np.float32); a, b, c, d = PIT.bounds
    j0, j1, i0, i1 = max(0, int((a - x0) / step)), min(cols, int((c - x0) / step) + 2), max(0, int((b - z0) / step)), min(rows, int((d - z0) / step) + 2)
    if j1 <= j0 or i1 <= i0:
        return picture, green
    x, z = np.meshgrid(x0 + (np.arange(j0, j1) + 0.5) * step, z0 + (np.arange(i0, i1) + 0.5) * step); at = shapely.points(x, z)
    p = picture[:, i0:i1, j0:j1].astype(np.float32); r, g, b = p; soft = lambda lo, hi, v: (w := np.clip((v - lo) / (hi - lo), 0, 1)) * w * (3 - 2 * w)
    inside, slope = soft(0, 5, shapely.distance(at, PIT.exterior)) * shapely.contains(PIT, at), soft(6, 0, shapely.distance(at, SLOPE))
    light, tint = p.mean(0), 2 * g - r - b; grown = soft(10, 34, tint); trees = grown * soft(76, 60, light)  # woods and shrubs are dark in the picture, grass is not
    patch = 0.6 * clouds(x, z, 23, 1) + 0.4 * clouds(x, z, 6, 2)
    dry = np.array(DRY, np.float32)[:, None, None] * (0.82 + 0.3 * patch); pale = np.array(PALE, np.float32)[:, None, None] * (0.93 + 0.12 * clouds(x, z, 5, 3))
    herbs = soft(0.62, 0.8, patch) * 0.45  # what still grows on the slopes and between the grass
    meadow = dry + (np.array(HERB, np.float32)[:, None, None] - dry) * herbs
    out = p + (meadow - p) * grown; out += (pale + (np.array(HERB, np.float32)[:, None, None] - pale) * herbs - out) * slope
    out += (pale - out) * soft(3, 1, shapely.distance(at, PATH)); share = np.maximum(trees * (1 - slope), 0)
    out += (p - out) * share; picture = picture.astype(np.float32); picture[:, i0:i1, j0:j1] += (out - p) * inside; green[i0:i1, j0:j1] = 1 - inside
    return picture, green


def hills(colour, x0, z0, step):
    """The same for the coarse picture of the hills, squares of `step` metres: what one sees of the pit where the world ends within it."""
    a, b, c, d = PIT.bounds; j0, j1, i0, i1 = (int(v // step) for v in (a - x0, c - x0 + step, b - z0, d - z0 + step)); n = 8; part = colour[:, i0:i1, j0:j1]
    fine = pit(np.repeat(np.repeat(part, n, 1), n, 2), x0 + j0 * step, z0 + i0 * step, step / n)[0]
    colour = colour.copy(); colour[:, i0:i1, j0:j1] = fine.reshape(3, i1 - i0, n, j1 - j0, n).mean((2, 4)).round().astype(colour.dtype); return colour


class Quarter:
    def __init__(self, oe, on):
        self.oe, self.on = oe, on

    def lv95(self, shape):
        return shapely.transform(shape, lambda p: np.column_stack([self.oe + p[:, 0], self.on - p[:, 1]]))

    def ground(self, cover, air, x0, z0, step, mask, road, paved, green):
        """The colours and masks of the ground as they are drawn: forecourts and pavements of asphalt, gravel instead of lawn in the strip, the pit. Kerbs, trees and lanes were decided before."""
        strip = STRIP & STREETS.buffer(-3.75, join_style="mitre"); gravel = cover([self.lv95(strip)]); k = int(step / mask)
        air, share = pit(air, x0, z0, step); share = np.repeat(np.repeat(share, k, 0), k, 1)
        green = np.minimum(np.minimum(green, 255 - cover([self.lv95(STRIP)])), np.where(share < 1, share * 255, 255)).astype(green.dtype)
        yard = (cover([self.lv95(STREETS)]) > 127) & ((gravel < 1) | (paved > 127)) & (green < 128)
        air = np.where(gravel[::k, ::k] > 127, np.array(PALE, np.float32)[:, None, None], air)
        return air, np.where(yard, 255, road).astype(road.dtype), np.where(yard, 0, paved).astype(paved.dtype), green

    def trees(self, tr, taken):
        """Rows of east, north, needles, height, planted: only young ones in the quarter (2: always the slim form, see tools/tiles.py), low shrubs in the pit, half as many as the picture from May shows. `taken(east, north)`: streets and houses."""
        x, z = tr[:, 0] - self.oe, self.on - tr[:, 1]
        tr = tr.copy(); near = shapely.contains_xy(AROUND, x, z); pit = shapely.contains_xy(PIT, x, z) & ~shapely.contains_xy(GROVE, x, z) & ~near; self.free = lambda x, z: not taken(self.oe + x, self.on - z)
        tr[near, 2:] = np.column_stack([np.zeros(near.sum()), 3.6 + 2.2 * chance(x[near], z[near], 1), np.full(near.sum(), 2)])
        tr[pit, 3] = np.minimum(tr[pit, 3], 1.8 + 2.8 * chance(x[pit], z[pit], 2))
        tr = tr[keep := ~pit | (chance(x, z, 9) < 0.5)]; new = np.array([(self.oe + a, self.on - b, 0, 4 + 1.2 * chance(a, b, 3), 2) for a, b in self.row()])
        far = np.hypot(tr[:, 0][:, None] - new[:, 0], tr[:, 1][:, None] - new[:, 1]).min(1) > 3
        return np.vstack([tr[far], new])

    def row(self):
        """Middle of the strip, and across the two streets."""
        out = [LineString([(-712.5, 509), (-654.5, 456.5)]).interpolate(d) for d in np.arange(4, 76, 8)]
        return [(p.x, p.y) for p in out + [line.interpolate(d) for line in FACING for d in np.arange(5, line.length - 3, 13)] if self.free(p.x, p.y)]

    def boulders(self):
        """x, z, angle, size: in a row between the strip and the pavement, and a few across Gruenderstrasse."""
        out = []
        for line, step, share in ((LineString([(-710.5, 512.5), (-651.5, 459.5)]), 2.1, 0.9), (FACING[0], 3.4, 0.45)):
            for d in np.arange(1, line.length, step):
                p = line.interpolate(d); r = chance(p.x, p.y, 4)
                if r < share:
                    out.append((p.x + chance(p.x, p.y, 5) - 0.5, p.y + chance(p.x, p.y, 6) - 0.5, r * 17, 0.5 + 0.7 * chance(p.x, p.y, 7)))
        return [b for b in out if self.free(b[0], b[1]) and all(math.hypot(b[0] - a[0], b[1] - a[1]) > 0.9 + b[3] / 2 for a in self.row())]

    def objects(self, objects, height, houses, solid, mask):
        """Adds to `objects`; big boulders stop the bike. `height(points)`: ground at LV95 places; `houses`: key, roof triangles; `solid` has cells of `mask` metres from (`x0`, `z0`)."""
        solid, x0, z0 = solid
        at = lambda x, z: round(float(height(np.array([[self.oe + x, self.on - z]]))[0]), 2)
        put = lambda kind, x, z, *more: objects[kind].append([round(x, 2), at(x, z), round(z, 2), *(round(v, 3) for v in more)])
        for x, z, a, size in self.boulders():
            put("boulder", x, z, -a, size); r = size * 0.8
            for i in range(int((z - r - z0) / mask), int((z + r - z0) / mask) + 1):
                for j in range(int((x - r - x0) / mask), int((x + r - x0) / mask) + 1):
                    if math.hypot(x0 + (j + 0.5) * mask - x, z0 + (i + 0.5) * mask - z) < r:
                        solid[i, j] = 1
        for x, z in self.row():
            put("stake", x, z, chance(x, z, 8) * 3)
        for x, z, dx, dz in SPEED:
            put("speed30", x, z, -math.atan2(dx, dz))
        for x, z in ((-706, 500.5), (-683, 480), (-664, 463)):
            put("rack", x, z, -math.atan2(0.74, -0.68))
        edge = STREETS.buffer(-3.7, join_style="mitre").exterior
        for d in np.arange(1.5, edge.length - 1.5, 3):  # the light line between pavement and forecourt
            p, a, b = edge.interpolate(d), edge.interpolate(d - 1.5), edge.interpolate(d + 1.5)
            if math.hypot(b.x - a.x, b.y - a.y) > 2.9:
                put("seam", p.x, p.y, -math.atan2(a.y - b.y, b.x - a.x))
        around = STREETS.buffer(9, join_style="mitre")
        mine = [q for q in objects["lamp"] if around.contains(Point(q[0], q[2]))]
        objects["lamp"] = [q for q in objects["lamp"] if q not in mine]
        for q in mine:  # the arm points to the middle of the street
            p = STREETS.exterior.interpolate(STREETS.exterior.project(Point(q[0], q[2])))
            objects["spotlamp"].append([*q[:3], round(-math.atan2(p.x - q[0], p.y - q[2]), 3)])
        for key, roof in houses:
            flat = np.reshape(roof, (-1, 3)); x, z = flat[:, 0] - self.oe, self.on - flat[:, 1]
            if not INSIDE.contains(Point(x.mean(), z.mean())):
                continue
            top, foot = float(np.percentile(flat[:, 2], 60)), shapely.MultiPoint(np.column_stack([x, z])).convex_hull
            ring = np.array(foot.minimum_rotated_rectangle.exterior.coords); a, b = ring[1] - ring[0], ring[2] - ring[1]
            if np.hypot(*a) < np.hypot(*b):
                ring, a, b = np.roll(ring[:-1], -1, 0), b, -a
            la, lb = np.hypot(*a), np.hypot(*b); turn = math.atan2(-a[1], a[0])
            roofed = shapely.union_all([Polygon(t) for t in np.column_stack([x, z]).reshape(-1, 3, 2)]).buffer(-1.2)
            place = lambda kind, s, t: roofed.contains(Point(p := ring[0] + a * s + b * t)) and objects[kind].append([round(p[0], 2), round(top, 2), round(p[1], 2), round(-turn, 3)])
            rows = key.startswith(COLLECTORS)
            for i, (s, t) in enumerate(((0.2, 0.55), (0.5, 0.42), (0.8, 0.58))):
                j = 0.12 * (chance(*ring[0], i) - 0.5)
                place("dome", s + j, 0.84 if rows else t + j)
            for i in range(3 if rows else 0):
                for k in range(int(la * 0.45 / 4.1)):
                    place("collector", 0.08 + (k + 0.5) * 4.1 / la, 0.2 + i * 2.4 / lb)
