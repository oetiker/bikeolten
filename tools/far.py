"""Makes far.bin, the town as it is seen from afar: .venv/bin/python tools/far.py <world folder>. Also called by tools/tiles.py.

Reads the finished world (town.bin and its tiles) and, for the houses of the neighbours, the building sheets in data/raw. Format: docs/tiles.md.
"""
import io
import os
import sys

import numpy as np
import shapely
import shapely.affinity
from PIL import Image, ImageDraw

import suedwest
import survey
import swissbuildings
import tiles

CORE = tiles.CORE
OE, ON = 2635200, 1244500  # as in build_world.py
TILE, FINE, STEP = 256, 2, 4  # metres: tile, pixel of the computed picture, pixel of the stored one
BEYOND = 1500  # metres around the box in which the houses of the neighbours stand
RIM = 120  # the world has houses up to here beyond the communes, as in build_world.py
WATER = (.035, .10, .085)


def linear(v):
    v = np.asarray(v, np.float32) / 255
    return np.where(v < .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4).astype(np.float32)


def srgb(v):
    v = np.clip(v, 0, 1)
    return (np.where(v < .0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - .055) * 255).round().astype(np.uint8)


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mean(a, n):
    r, c = a.shape[0] // n, a.shape[1] // n
    return a[:r * n, :c * n].reshape(r, n, c, n, -1).mean((1, 3), dtype=np.float32)


# --- colours of the ground --------------------------------------------------------
# The mixtures of src/ground.ts in linear light, so that a tile that comes changes nothing.
BARE, GRASS, PAVED, ROAD, BALLAST, SETT = [np.array(c, np.float32) for c in
                                          ((.34, .33, .31), (.10, .19, .045), (.27, .262, .248), (.092, .093, .097), (.21, .175, .15), (.235, .222, .205))]


def over(col, new, share):
    return col + (new - col) * share[..., None]


def ground(photo, green):
    return over(BARE * .45 + photo * 1.15 * .55, GRASS * .65 + photo * np.array([.95, 1.15, .7], np.float32) * .35, green)


# --- houses -----------------------------------------------------------------------
def blur(a, n):
    """Mean over squares of 2 n + 1 cells."""
    p = np.pad(np.pad(a.astype(np.float64), n, mode="edge").cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    k = 2 * n + 1
    return (p[k:, k:] - p[:-k, k:] - p[k:, :-k] + p[:-k, :-k]) / k / k


def split(shape, depth=3):
    """Rectangles that together cover about the shape: [(cx, cy, half length, half width, angle)], length >= width."""
    if shape.is_empty or shape.area < 12:
        return []
    rect = shape.minimum_rotated_rectangle
    if rect.geom_type != "Polygon":
        return []
    p = np.array(rect.exterior.coords)[:4]
    a, b = p[1] - p[0], p[2] - p[1]
    if np.hypot(*a) < np.hypot(*b):
        p = np.roll(p, -1, 0)
        a, b = p[1] - p[0], p[2] - p[1]
    long, wide = np.hypot(*a), np.hypot(*b)
    if depth and shape.area > 50 and (shape.area < rect.area * .8 or long > 125):
        best, parts = -1, None
        for u, v, n in ((a, b, long), (b, a, wide)):
            for t in ((.5,) if long > 125 else (.2, .3, .4, .5, .6, .7, .8)):
                if n * min(t, 1 - t) < 4:
                    continue
                o = p[0] if u is a else p[1]
                w = v if u is a else -a
                cut = shapely.Polygon([o - w, o + u * t - w, o + u * t + 2 * w, o + 2 * w]).buffer(0)
                one, two = shape.intersection(cut), shape.difference(cut)
                if one.is_empty or two.is_empty:
                    continue
                full = shape.area / (one.minimum_rotated_rectangle.area + two.minimum_rotated_rectangle.area + 1e-6)
                if full > best:
                    best, parts = full, (one, two)
        if parts and (best > shape.area / rect.area + .08 or long > 125):
            return split(parts[0], depth - 1) + split(parts[1], depth - 1)
    c = p.mean(0)
    return [(c[0], c[1], long / 2, wide / 2, np.arctan2(a[1], a[0]))]


def steeple(roof):
    """Tower and nave of a church apart, so that each gets its own box: the triangles above the widest gap in height."""
    h = roof[:, :, 2].mean(1)
    s = np.sort(h)
    gap = np.diff(s)
    cut = s[gap.argmax()] + gap.max() / 2
    return [roof[h < cut], roof[h > cut]] if gap.max() > 3 else [roof]


def boxes(roof):
    """Boxes with roofs for one house, from its roof triangles (n, 3, 3) in metres, third value the height: rows of
    x, y, half length, half width, angle, eaves, rise of the ridge, kind (0 flat, 1 gable, 2 hip; ridge along the length, 3 gable across)."""
    e1, e2 = roof[:, 1] - roof[:, 0], roof[:, 2] - roof[:, 0]
    area = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2
    roof, area = roof[area > .05], area[area > .05]
    if not len(roof):
        return []
    foot = shapely.union_all(shapely.buffer(shapely.polygons(roof[:, [0, 1, 2, 0], :2]), .02))
    # Points spread over the roof.
    n = np.maximum(3, np.minimum(400, area * 2)).astype(int)
    t = np.repeat(np.arange(len(roof)), n)
    u, v = np.random.default_rng(np.abs(roof[0, 0, :2]).astype(int)).random((2, len(t)))  # every house its own
    turn = u + v > 1
    u[turn], v[turn] = 1 - u[turn], 1 - v[turn]
    pts = roof[t, 0] + (roof[t, 1] - roof[t, 0]) * u[:, None] + (roof[t, 2] - roof[t, 0]) * v[:, None]
    out = []
    for x, y, l, w, a in (r for part in shapely.get_parts(foot) for r in split(part)):
        c, s = np.cos(a), np.sin(a)
        d = pts[:, :2] - (x, y)
        p, q, h = (d[:, 0] * c + d[:, 1] * s) / l, (-d[:, 0] * s + d[:, 1] * c) / w, pts[:, 2]
        on = (np.abs(p) < 1) & (np.abs(q) < 1)
        if on.sum() < 6:
            continue
        p, q, h = np.abs(p[on]), np.abs(q[on]), h[on]
        low = np.median(h)
        best, fit = np.mean((h - low) ** 2) * .6, (low, 0, 0)
        if np.ptp(np.percentile(h, [5, 95])) > 1.1:
            for kind, f in ((1, 1 - q), (3, 1 - p), (2, np.minimum(1 - q, (1 - p) * l / w))):
                m = f.mean()
                b = np.mean((f - m) * (h - h.mean())) / (np.var(f) + 1e-9)
                e = h.mean() - b * m
                r = np.mean((h - e - b * f) ** 2)
                if 1 < b < 30 and r < best * (1 if kind != 2 else .9):
                    best, fit = r, (e, b, kind)
        # The eaves hang over the walls by about half a metre.
        out.append((x, y, max(l - .45, 1), max(w - .45, 1), a, *fit))
    return out


def coarse(town, arrays, x, z):
    """`World.coarse` in src/world.ts for whole arrays."""
    def between(h, cols, rows, u, v):
        c, r = np.floor(u).astype(int), np.floor(v).astype(int)
        at = lambda r, c: h[r.clip(0, rows - 1) * cols + c.clip(0, cols - 1)].astype(float)
        return (at(r, c) * (1 - u + c) + at(r, c + 1) * (u - c)) * (1 - v + r) + (at(r + 1, c) * (1 - u + c) + at(r + 1, c + 1) * (u - c)) * (v - r)
    g, b = town["far"], town["back"]
    u, v = (x - g["x0"]) / g["step"] - .5, (z - g["z0"]) / g["step"] - .5
    near = (u >= -.5) & (v >= -.5) & (u <= g["cols"] - .5) & (v <= g["rows"] - .5)
    return np.where(near, town["base"] + between(arrays["farHeight"], g["cols"], g["rows"], u, v) / 100,
                    between(arrays["backHeight"], b["n"], b["n"], (x - b["x0"]) / b["step"] - .5, (z - b["z0"]) / b["step"] - .5))


def write_far(out):
    """Writes far.bin beside town.bin; returns its size."""
    town, arrays = tiles.read_town(out)
    grid, base, (bx0, bz0, bx1, bz1) = town["far"], town["base"], town["box"]
    x0, z0 = grid["x0"], grid["z0"]
    w, h = grid["cols"] * 16 // FINE, grid["rows"] * 16 // FINE

    # --- picture from the air, the green and the rest from the tiles
    photo = np.zeros((h, w, 3), np.float32)
    # Coarse from the picture of the hills, fine where a sheet lies; the two run into each other over about 100 m.
    back = town["back"]
    colour = Image.fromarray(arrays["backColor"].reshape(back["n"], back["n"], 3))
    corner = [(v - o) / back["step"] for v, o in ((x0, back["x0"]), (z0, back["z0"]), (x0 + w * FINE, back["x0"]), (z0 + h * FINE, back["z0"]))]
    wide = linear(np.asarray(colour.resize((w // 4, h // 4), Image.BICUBIC, box=corner)).repeat(4, 0).repeat(4, 1))
    have = np.zeros((h, w), np.float32)
    # Sheets of the aerial image where no tile lies.
    try:
        import rasterio
        for name in sorted(os.listdir(swissbuildings.RAW)):
            if name.startswith("image-"):
                e, n = map(int, name.split("-")[1:])
                c, r = (e * 1000 - OE - x0) // FINE, (ON - (n + 1) * 1000 - z0) // FINE
                r0, c0, r1, c1 = max(r, 0), max(c, 0), min(r + 500, h), min(c + 500, w)
                if r1 <= r0 or c1 <= c0:
                    continue
                folder = os.path.join(swissbuildings.RAW, name)
                with rasterio.open(os.path.join(folder, next(f for f in os.listdir(folder) if f.endswith(".tif")))) as sheet:
                    photo[r0:r1, c0:c1] = linear(np.moveaxis(suedwest.pit(sheet.read([1, 2, 3])[:, r0 - r:r1 - r, c0 - c:c1 - c], x0 + c0 * FINE, z0 + r0 * FINE, FINE)[0], 0, 2))
                have[r0:r1, c0:c1] = 1
    except (ImportError, OSError, StopIteration) as e:
        print("far: no aerial sheets,", e)
    for i, j in town["tiles"]:
        r, c = (TILE * j - z0) // FINE, (TILE * i - x0) // FINE
        have[max(0, r - 26):r + 154, max(0, c - 26):c + 154] *= 1.001  # marks: there it stays fine
    keep = have > 1
    have = np.where(keep, 1, smooth(.55, 1, blur(have.clip(0, 1), 25))) * (have > 0)
    photo = over(wide, photo, have)
    seen = mean(photo, 2).repeat(2, 0).repeat(2, 1)
    col = ground(photo, smooth(-.004, .02, seen[..., 1] - np.maximum(seen[..., 0], seen[..., 2])))
    water, inside = np.zeros((h, w), np.float32), np.zeros((h, w), bool)
    trees, rows = [], []
    for i, j in town["tiles"]:
        head, a = tiles.unpack(os.path.join(out, "t", f"{i}_{j}.bin"))
        r, c = (TILE * j - z0) // FINE, (TILE * i - x0) // FINE
        a0, b0 = max(0, -r), max(0, -c)
        a1, b1 = min(128, h - r), min(128, w - c)
        m = mean(np.moveaxis(a["masks"].reshape(6, 528, 528)[:, 8:-8, 8:-8], 0, 2), 4) / 255
        p = photo[r + a0:r + a1, c + b0:c + b1]
        m = m[a0:a1, b0:b1]
        g = ground(p, smooth(.36, .64, m[..., 2]))
        for k, colour in ((np.minimum(1, m[..., 1] + m[..., 0] + m[..., 4]), PAVED), (m[..., 0], ROAD), (m[..., 4], SETT), (m[..., 3], BALLAST)):
            g = over(g, colour, k)
        col[r + a0:r + a1, c + b0:c + b1] = g
        water[r + a0:r + a1, c + b0:c + b1] = m[..., 5]
        inside[r + a0:r + a1, c + b0:c + b1] = True
        t = a["trees"].reshape(-1, 4).astype(float)
        trees.append(np.column_stack([t[:, 0] / 20 + TILE * i + 128, t[:, 2] / 20 + TILE * j + 128, t[:, 3] / 100, a["treeKind"] == 3]))
        ids = a["roofId"].astype(int)
        pos = a["roofPos"].reshape(-1, 3, 3) / 20 + [TILE * i + 128, base, TILE * j + 128]
        ids = ids.reshape(-1, 3)[:, 0] if len(ids) == 3 * len(pos) else ids
        for b in np.unique(ids):
            entry = head["buildings"][b]
            church = len(entry) > 5 and str(entry[5]).startswith(("church-", "house-"))  # src/churches.ts draws them with their tile only
            if entry[2] == 8 or len(entry) > 5 and not church:  # the covered bridge; buildings that src/town-buildings.ts always draws
                continue
            roof = pos[ids == b][:, :, [0, 2, 1]]
            for q in (q for part in (steeple(roof) if church and entry[5].startswith("church-") else [roof]) for q in boxes(part)):
                rows.append((*q, entry[0], entry[1], entry[2]))
    own = len(rows)

    # --- bridges, flat on the ground
    paint = [Image.new("L", (w, h)) for _ in range(4)]
    pens = [ImageDraw.Draw(p) for p in paint]
    for d in town["decks"]:
        for kind, t in d["top"]:
            pen = pens[0 if kind == 0 else 2 if kind == 3 else 3 if kind == 4 else 1]
            for tri in (np.array(t).reshape(-1, 3, 2) - (x0, z0)) / FINE:
                pen.polygon([tuple(v) for v in tri], fill=255)
    col = over(col, np.array(WATER, np.float32), water)
    for p, colour in zip(paint, (ROAD, PAVED, BALLAST, SETT)):
        k = np.asarray(p, np.float32) / 255
        col, water = over(col, colour, k), water * (1 - k)

    # --- houses of the neighbours: the game gives them colours of ours
    area = shapely.box(CORE[0] + OE, ON - CORE[3], CORE[2] + OE, ON - CORE[1])
    if town["box"] != town["core"]:  # the whole of both communes
        area = area.union(survey.border(swissbuildings.RAW).buffer(RIM))
    shapely.prepare(area)
    groups = {}
    for attr, tri in swissbuildings.read_layer("Roof", (OE + bx0 - BEYOND, ON - bz1 - BEYOND, OE + bx1 + BEYOND, ON - bz0 + BEYOND)):
        if len(tri):
            groups.setdefault(attr["GEBAEUDEEINHEIT"] or attr["UUID"], []).append(tri)
    for tris in groups.values():
        tri = np.concatenate(tris)
        mid = tri[..., :2].reshape(-1, 2).mean(0)
        if area.contains(shapely.Point(mid)):
            continue
        tri = np.stack([tri[..., 0] - OE, ON - tri[..., 1], tri[..., 2]], -1)
        for q in boxes(tri):
            if q[2] * q[3] > 12:
                rows.append((*q, 0, 0, 0))

    # --- trees: at most one in a square of 8 m, the highest
    trees = np.concatenate(trees)
    cols, high = w // 4, h // 4
    row, column = (trees[:, 1] - z0).astype(int) // 8, (trees[:, 0] - x0).astype(int) // 8
    order = np.argsort(trees[:, 2], kind="stable")
    best = np.full((high, cols), -1)
    best[row[order], column[order]] = order
    top = np.where(best >= 0, trees[best, 2], 0)
    share = blur(top > 0, 1)
    wood = share > .7  # closed: there the game sets the trees itself
    single = (top >= 5) & ~wood
    # Their mean height, over squares of 64 m.
    pad = lambda a: np.pad(a, ((0, -high % 8), (0, -cols % 8)))
    n = mean(pad((top > 0) & wood).astype(np.float32), 8)[..., 0]
    tall = np.where(n > 0, mean(pad(top * wood).astype(np.float32), 8)[..., 0] / np.maximum(n, 1e-6), 16)
    # Beyond the communes trees are guessed: dark and green in the picture.
    m8 = mean(photo, 4)
    m8 = np.stack([blur(m8[..., k], 1) for k in range(3)], -1)
    guess = (m8.mean(2) < .115) & (m8[..., 1] - np.maximum(m8[..., 0], m8[..., 2]) > .012)
    X, Z = np.meshgrid(x0 + 8 * np.arange(cols) + 4, z0 + 8 * np.arange(high) + 4)
    out_ = ~shapely.contains_xy(area.buffer(-RIM + 8 if town["box"] != town["core"] else 0), OE + X, ON - Z)
    wet = mean(water, 4)[..., 0] > .2
    wild = (blur(guess, 2) > .5) & out_ & ~wet & (blur(top > 0, 1) < .1)
    flat = np.zeros((high, cols), bool)
    for q in rows:
        flat[np.clip(int((q[1] - z0) // 8), 0, high - 1), np.clip(int((q[0] - x0) // 8), 0, cols - 1)] = True
    wild &= blur(flat, 1) < .01

    # The ground below the woods is hardly seen: dark, and without detail that costs bytes.
    under = smooth(.3, .8, blur(wood | wild, 2)).astype(np.float32).repeat(4, 0).repeat(4, 1)
    soft = np.stack([blur(mean(col, 8)[..., k], 1) for k in range(3)], -1).astype(np.float32).repeat(8, 0).repeat(8, 1)
    col = over(col, soft[:h, :w] * .55 if soft.shape[:2] >= (h, w) else np.pad(soft, ((0, h - soft.shape[0]), (0, w - soft.shape[1]), (0, 0)), mode="edge") * .55, under)
    f = io.BytesIO()
    Image.fromarray(srgb(mean(col, STEP // FINE))).save(f, "WEBP", quality=68, method=6)

    r, c = np.nonzero(single)
    t = trees[best[r, c]]
    dx, dz = ((t[:, 0] - x0) % 8 // 2).astype(int), ((t[:, 1] - z0) % 8 // 2).astype(int)
    kind = np.clip((t[:, 2] - 5) // 4, 0, 3).astype(int)  # 7, 11, 15, 19 m
    bits = lambda a: np.packbits(a, axis=1, bitorder="little")

    # Houses in squares of 128 m, places in half metres from their corner: one byte each.
    q = np.array(rows, float)
    ox, oz = (int((v - BEYOND) // 128 * 128) for v in (x0, z0))
    size = [int((v + BEYOND + 256) // 128) for v in (bz1 - oz, bx1 - ox)]
    persist = ~shapely.contains_xy(area, OE + q[:, 0], ON - q[:, 1])
    home = ((q[:, 1] - oz) // 128 * size[1] + (q[:, 0] - ox) // 128).astype(int)
    on = (q[:, 0] >= ox) & (q[:, 1] >= oz) & (q[:, 0] < ox + 128 * size[1]) & (home < size[0] * size[1])
    order = np.lexsort((persist, home))
    order = order[on[order]]
    q, persist, home = q[order], persist[order], home[order]
    count = np.bincount(home, minlength=size[0] * size[1])
    if count.max() > 255:
        raise ValueError("too many houses in a square")
    # Eaves above the coarse ground, as the game sees it (World.coarse).
    ground_ = coarse(town, arrays, q[:, 0], q[:, 1])
    rgb = lambda v: ((v.astype(int) >> 19 << 11) | (v.astype(int) >> 10 & 63) << 5 | v.astype(int) >> 3 & 31).astype(np.uint16)
    byte = lambda v, low=0: np.clip(np.round(v), low, 255).astype(np.uint8)
    data = tiles.pack(dict(x0=x0, z0=z0, cols=cols, rows=high, ox=ox, oz=oz, squares=size[1], houses=len(q), width=w // 2, height=h // 2), dict(
        farAerial=np.frombuffer(f.getvalue(), np.uint8), water=bits(mean(water, 2)[..., 0] > .5), wood=bits(wood), wild=bits(wild), tall=byte(tall),
        tree=bits(single), treeIs=(kind | dx << 2 | dz << 4).astype(np.uint8), houseCount=count.astype(np.uint8),
        houseX=byte((q[:, 0] - ox) % 128 * 2), houseZ=byte((q[:, 1] - oz) % 128 * 2), houseL=byte(q[:, 2] * 4, 1), houseW=byte(q[:, 3] * 4, 1),
        houseTurn=(np.round(q[:, 4] / np.pi * 256).astype(int) % 256).astype(np.uint8), houseEaves=byte((q[:, 5] - ground_) * 4, 8),
        houseRise=byte(q[:, 6] * 8), houseKind=(q[:, 7].astype(int) | persist * 4).astype(np.uint8),
        houseWall=rgb(q[~persist, 8]), houseRoof=rgb(q[~persist, 9])))
    tiles.put(os.path.join(out, "far.bin"), data)
    print(f"far.bin {len(data) / 1e3:.0f} kB: ground {len(f.getvalue()) / 1e3:.0f}, {len(q)} boxes for houses ({int(persist.sum())} of them the neighbours'), {len(t)} single trees,",
          f"{int(wood.sum())} squares of wood, {int(wild.sum())} beyond the communes", flush=True)
    return len(data)


if __name__ == "__main__":
    write_far(sys.argv[1])
