"""Cuts the finished world into public/world/town.bin and public/world/t/<i>_<j>.bin; the format is described in docs/tiles.md.
On its own: .venv/bin/python tools/tiles.py <world folder> packs the town.bin of a finished world anew (also one from before hills.bin); its tiles stay as they are.

Everything comes in whole arrays over the box, x east and z south of ORIGIN, rows from north to south, so there are no seams to mend.
"""
import gzip
import io
import json
import multiprocessing
import os
import sys

import numpy as np
from PIL import Image

TILE = 256
CORE = [-856, -728, 784, 816]  # the area of the first version of the game
STEP, MASK, FAR = 2, 0.5, 16
LIME_TREE, PLANE_TREE, STREET_TREE, CONIFER, SHRUB = range(5)  # as in src/plants.ts


def put(path, data):
    """In one move, because a running game may be reading."""
    with open(path + ".new", "wb") as f:
        f.write(data)
    os.replace(path + ".new", path)


def pack(head, arrays):
    blob, table = bytearray(), {}
    for name, a in arrays.items():
        a = np.ascontiguousarray(a)
        blob += b"\0" * (-len(blob) % 4)
        table[name] = [len(blob), a.size, {"uint16": "u2", "int16": "i2", "uint8": "u1"}[a.dtype.name]]
        blob += a.tobytes()
    text = json.dumps({**head, "arrays": table}, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    return gzip.compress(len(text).to_bytes(4, "little") + text + bytes(blob), 9, mtime=0)


def unpack(path):
    """The opposite of `pack`: head and arrays as they are in the file."""
    with open(path, "rb") as f:
        raw = f.read()
    raw = gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw
    n = int.from_bytes(raw[:4], "little")
    head = json.loads(raw[4:4 + n])
    table = head.pop("arrays")
    return head, {k: np.frombuffer(raw, {"u1": np.uint8, "u2": "<u2", "i2": "<i2"}[t], c, 4 + n + o) for k, (o, c, t) in table.items()}


# Long lists of numbers in the head of town.bin stand in one array as differences of differences; in their place is "~count/stride/scale".
# Stride: x, y, z of a line are three columns, each by itself.
STRIDE = dict(p=3, ring=2, top=2, open=2, land=2, seam=2, piers=2, hole=2, border=2, edge=2)
LONG = 8


def shorten(value, out, stride=1):
    """`value` with its long lists of numbers taken out and appended to the bytes `out`."""
    if isinstance(value, dict):
        return {k: shorten(v, out, STRIDE.get(k, 1)) for k, v in value.items()}
    if not isinstance(value, list):
        return value
    if len(value) < LONG or not all(type(v) in (int, float) for v in value):
        return [shorten(v, out, stride) for v in value]
    stride = stride if len(value) % stride == 0 else 1
    for scale in (1, 10, 100, 1000):
        whole = [round(v * scale) for v in value]
        if all(w / scale == v for w, v in zip(whole, value)):  # the game divides, too: it gets exactly these numbers
            break
    else:
        return value
    for c in range(stride):
        last = step = 0
        for i, v in enumerate(whole[c::stride]):
            d = v - last - step
            last, step = v, v - last if i else 0
            d = 2 * d if d >= 0 else -2 * d - 1
            while d > 127:  # seven bits a byte, the lowest first
                out.append(d & 127 | 128)
                d >>= 7
            out.append(d)
    return f"~{len(value)}/{stride}/{scale}"


def lengthen(value, data):
    """The opposite of `shorten`; `data` is an iterator over the bytes."""
    if isinstance(value, dict):
        return {k: lengthen(v, data) for k, v in value.items()}
    if isinstance(value, list):
        return [lengthen(v, data) for v in value]
    if not (isinstance(value, str) and value.startswith("~")):
        return value
    n, stride, scale = map(int, value[1:].split("/"))
    out = [0] * n
    for c in range(stride):
        last = step = 0
        for i in range(c, n, stride):
            d = shift = 0
            while True:
                b = next(data)
                d |= (b & 127) << shift
                shift += 7
                if b < 128:
                    break
            v = (d >> 1 ^ -(d & 1)) + last + step
            last, step = v, v - last if i >= stride else 0
            out[i] = v if scale == 1 else v / scale
    return out


def twice(grid):
    """Differences to the left neighbour, then to the row above, modulo 65536."""
    a = np.diff(np.asarray(grid).astype(np.uint16), axis=1, prepend=np.uint16(0))
    return np.diff(a, axis=0, prepend=np.uint16(0))


HILLS = ("backHeight", "backColor")


def write_town(folder, head, arrays):
    """town.bin with what the game has to know before the start, hills.bin with the hills around, which may come later."""
    arrays, lists = dict(arrays), bytearray()
    hills = {k: arrays.pop(k) for k in HILLS}
    n, far = head["back"]["n"], head["far"]
    put(os.path.join(folder, "hills.bin"), pack({}, dict(hills, backHeight=twice(hills["backHeight"].reshape(n, n)))))
    short = shorten({k: v for k, v in head.items() if k not in ("arrays", "lists")}, lists)
    town = pack(dict(short, lists=2), dict(arrays, farHeight=twice(arrays["farHeight"].reshape(far["rows"], far["cols"])), lists=np.frombuffer(bytes(lists), np.uint8)))
    put(os.path.join(folder, "town.bin"), town)
    return len(town)


def read_town(folder):
    """Head and arrays as they were given to `write_town`, also from a world of the time before it."""
    head, arrays = unpack(os.path.join(folder, "town.bin"))
    if head.pop("lists", None):
        head, back = lengthen(head, iter(arrays.pop("lists").tolist())), unpack(os.path.join(folder, "hills.bin"))[1]
        full = lambda a, columns: np.cumsum(np.cumsum(a.reshape(-1, columns), 0, dtype=np.uint16), 1, dtype=np.uint16).ravel()
        arrays.update(back, farHeight=full(arrays["farHeight"], head["far"]["cols"]), backHeight=full(back["backHeight"], head["back"]["n"]))
    return head, arrays


RIM = 9  # metres: as far as a kerb lifts the ground of the tile next door, and one cell more


def kerb_rims(folder, tiles):
    """For every tile the kerbs of its neighbours within RIM metres, in its own coordinates and coded like `kerb` (without the points that are there
    for the angle only): `rim` with all of them in the order of `tiles`, `rimAt` with the number of points of each. src/pavement.ts needs them,
    because a tile may be drawn before its neighbours are there."""
    lines = {}
    for i, j in tiles:
        k = unpack(os.path.join(folder, "t", f"{i}_{j}.bin"))[1]["kerb"].reshape(-1, 4).astype(int)
        starts, only = k[:, 3] // 1000 & 1 == 1, k[:, 3] >= 2000
        a = np.flatnonzero(~starts[1:] & ~only[1:] & ~only[:-1])
        middle = [TILE * 32 * i + TILE * 16, TILE * 32 * j + TILE * 16, 0, 0]
        k[:, 3] %= 1000
        lines[i, j] = k[a] + middle, k[a + 1] + middle
    rims, counts = [], []
    for i, j in tiles:
        middle, reach, points = np.array([TILE * 32 * i + TILE * 16, TILE * 32 * j + TILE * 16, 0, 0]), (TILE // 2 + RIM) * 32, []
        for key in ((i + a, j + b) for a in (-1, 0, 1) for b in (-1, 0, 1) if (a or b) and (i + a, j + b) in lines):
            p, q = (e - middle for e in lines[key])
            near = (np.minimum(p, q)[:, :2] < reach).all(1) & (np.maximum(p, q)[:, :2] > -reach).all(1)
            for a, b in zip(p[near].tolist(), q[near].tolist()):
                if not points or points[-1] != a:
                    points.append([*a[:3], a[3] + 1000])
                points.append(b)
        rims += points
        counts.append(len(points))
    return dict(rim=np.array(rims, int).reshape(-1, 4).astype(np.uint16).view(np.int16).ravel(), rimAt=np.array(counts, np.uint16))


BESIDE = 45  # metres: as far as the fronts look at the walls and the ground around them


def first_tiles(folder, tiles):
    """Tiles that the game needs before the start wherever it begins: under and beside the fronts and buildings that are built once and for the whole town."""
    known, out = {tuple(t) for t in tiles}, set()
    for i, j in sorted(known):
        head, a = unpack(os.path.join(folder, "t", f"{i}_{j}.bin"))
        own = [k for k, b in enumerate(head["buildings"]) if (len(b) > 5 and b[5] and not b[5].startswith(("church-", "house-"))) or (len(b) > 4 and b[4] and len(b[4]) > 7 and b[4][7])]
        if not own:
            continue
        for k in own:
            p = np.concatenate([a[q + "Pos"].reshape(-1, 3)[(a[q + "Id"] & 32767) == k] for q in ("wall", "roof")])[:, [0, 2]] / 20 + [TILE * (i + 0.5), TILE * (j + 0.5)]
            if len(p):
                (x0, z0), (x1, z1) = np.floor((p.min(0) - BESIDE) / TILE).astype(int), np.floor((p.max(0) + BESIDE) / TILE).astype(int)
                out |= {(x, z) for x in range(x0, x1 + 1) for z in range(z0, z1 + 1)} & known
    return [list(map(int, t)) for t in sorted(out)]


def jpeg(rgb, quality=85):
    f = io.BytesIO()
    Image.fromarray(rgb).save(f, "JPEG", quality=quality, optimize=True)
    return np.frombuffer(f.getvalue(), np.uint8)


def window(a, r0, c0, h, w, outside=None):
    """A part of a grid; cells beyond its edge get the nearest value or `outside`."""
    r, c = np.arange(r0, r0 + h), np.arange(c0, c0 + w)
    out = a[r.clip(0, a.shape[0] - 1)[:, None], c.clip(0, a.shape[1] - 1)]
    if outside is not None:
        out[(r < 0) | (r >= a.shape[0])] = outside
        out[:, (c < 0) | (c >= a.shape[1])] = outside
    return out


def noise(x, z, k):
    """`hash` in src/nature.ts."""
    s = np.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453
    return s - np.floor(s)


def tree_kinds(x, z, height, needles, planted, blocked):
    """What stands there. `planted`: mapped trees and rows, not woods or gardens."""
    # A wide crown would stand in the rooms of a house next to it.
    wall = np.zeros(len(x), bool)
    for i in range(8):
        wall |= blocked(x + np.cos(i * 0.785) * height * 0.27, z + np.sin(i * 0.785) * height * 0.27)
    row, own = noise(np.floor(x / 85), np.floor(z / 85), 7), noise(x, z, 6)  # rows and squares were planted with one kind
    street = np.where(planted, wall | (row < 0.3), wall | (noise(x, z, 8) < 0.36))
    lime = np.where(planted, row < 0.68, noise(x, z, 9) < 0.68)
    kind = np.where(street, STREET_TREE, np.where(lime, LIME_TREE, PLANE_TREE))
    kind[~planted & np.where(height < 5.6, own < 0.75, (height < 7) & (own < 0.25))] = SHRUB
    kind[needles] = CONIFER
    return kind.astype(np.uint8)


def split_kerbs(kerb):
    """Lines cut at the tile borders: {tile: [x, z, height, lift + marks]} still in units from ORIGIN. A piece keeps the points before and after
    it for the angle, marked with 2000."""
    size, out = TILE * 32, {}
    starts = np.flatnonzero(kerb[:, 3] >= 1000)
    for a, b in zip(starts, [*starts[1:], len(kerb)]):
        line = kerb[a:b].astype(int).tolist()
        line[0][3] -= 1000
        points = [line[0]]
        for p, q in zip(line, line[1:]):
            cuts = []
            for k in (0, 1):
                lo, hi = sorted((p[k], q[k]))
                for edge in range((lo // size + 1) * size, hi, size):
                    t = (edge - p[k]) / (q[k] - p[k])
                    cut = [round(u + (v - u) * t) for u, v in zip(p, q)]
                    cut[k] = edge
                    cuts.append((t, cut))
            for _, cut in sorted(cuts):
                if cut[:2] != points[-1][:2] and cut[:2] != q[:2]:
                    points.append(cut)
            points.append(q)
        home = [((p[0] + q[0]) // 2 // size, (p[1] + q[1]) // 2 // size) for p, q in zip(points, points[1:])]
        first = 0
        for n in range(1, len(home) + 1):
            if n < len(home) and home[n] == home[first]:
                continue
            piece = [list(p) for p in points[max(0, first - 1):n + 2]]
            if first:
                piece[0][3] += 2000
            if n + 1 < len(points):
                piece[-1][3] += 2000
            piece[0][3] += 1000
            out.setdefault(home[first], []).extend(piece)
            first = n
    return out


def coarse(a, box, step, far):
    """Means over cells of `far` metres whose corners are whole multiples of it: x0, z0 and the grid."""
    n, (x0, z0, x1, z1) = int(far // step), box
    c0, r0 = int(x0 // far), int(z0 // far)
    cols, rows = int(-(-x1 // far)) - c0, int(-(-z1 // far)) - r0
    a = window(a, round((r0 * far - z0) / step), round((c0 * far - x0) / step), rows * n, cols * n)
    return c0 * far, r0 * far, a.reshape(rows, n, cols, n, -1).mean((1, 3))


def write(out, head, *, height, solid, masks, aerial, buildings, owner, walls, wall_info, wall_id, wall_party, roofs, roof_id, trees, planted, kerb,
          objects, signs, arrays, core=CORE, tiles=None, parked=None):
    """head: what town.bin carries besides `arrays`; `box` gives the extent. height u2 in cm, solid 0/1, masks: road, paved, green, ballast, sett,
    water, aerial: rows x cols x RGB. owner: for every entry of `buildings` the house it stands on (itself; a front of its own: its house).
    walls, roofs, trees: whole numbers of 0.05 m from ORIGIN / base (trees: + height in cm, negative for needles); kerb: 1/32 m, cm, mm.
    parked: cells that are solid only because of a parked car, a tree beside them keeps its kind.
    tiles: which to write, all of the box if left out. Files of tiles that no longer exist are left alone, the list in town.bin counts."""
    global cut  # the processes below get it by forking
    x0, z0, x1, z1 = head["box"]
    n, size = len(buildings), TILE * 20
    if tiles is None:
        tiles = [[i, j] for j in range(int(z0 // TILE), int(-(-z1 // TILE))) for i in range(int(x0 // TILE), int(-(-x1 // TILE)))]
    tiles = [[int(i), int(j)] for i, j in tiles]

    # Houses go to the tile in the middle of all their corners, their fronts with them.
    owner, lo, hi = np.asarray(owner), np.full((n, 2), 1 << 30), np.full((n, 2), -(1 << 30))
    for pos, ids in ((walls, owner[wall_id]), (roofs, owner[roof_id])):
        np.minimum.at(lo, ids, pos[:, [0, 2]])
        np.maximum.at(hi, ids, pos[:, [0, 2]])

    def homes(p):
        """Members of every tile, in the order of the town."""
        parts = {}
        for k, key in enumerate(map(tuple, (np.asarray(p) // size).tolist())):
            parts.setdefault(key, []).append(k)
        return parts

    house_at = homes(np.where((lo <= hi).all(1)[:, None], (lo + hi) // 2, 1 << 29)[owner])
    lost = house_at.pop((((1 << 29) // size),) * 2, [])
    tree_at = homes(trees[:, [0, 2]])
    wall_n, roof_n = np.bincount(wall_id, minlength=n), np.bincount(roof_id, minlength=n)
    wall_order, roof_order = np.argsort(wall_id, kind="stable"), np.argsort(roof_id, kind="stable")
    wall_from, roof_from = np.r_[0, np.cumsum(wall_n)], np.r_[0, np.cumsum(roof_n)]

    def corners(order, start, members):
        parts = [order[start[b]:start[b + 1]] for b in members]
        return np.sort(np.concatenate(parts)) if parts else np.zeros(0, int)

    kerb_at = split_kerbs(kerb)
    thing_at = {}
    for kind, list_ in [*objects.items(), (None, signs)]:
        for o in list_:
            x, z = (o[0], o[2]) if kind else (o[1], o[3])
            thing_at.setdefault((int(x // TILE), int(z // TILE)), {}).setdefault(kind, []).append(o)

    def blocked(x, z):
        c, r = np.floor((x - x0) / MASK).astype(int), np.floor((z - z0) / MASK).astype(int)
        inside = (c >= 0) & (r >= 0) & (c < solid.shape[1]) & (r < solid.shape[0])
        r, c = r.clip(0, solid.shape[0] - 1), c.clip(0, solid.shape[1] - 1)
        return ~inside | (solid[r, c] > 0) & (parked is None or ~parked[r, c])

    kind = tree_kinds(trees[:, 0] / 20, trees[:, 2] / 20, np.abs(trees[:, 3]) / 100, trees[:, 3] < 0, np.asarray(planted, bool), blocked)
    kind[np.asarray(planted) == 2] = STREET_TREE  # young trees

    def cut(t):
        (i, j), key = t, tuple(t)
        x, z, mid = TILE * i, TILE * j, np.array([size * i + size // 2, 0, size * j + size // 2])
        r, c = round((z - z0) / STEP), round((x - x0) / STEP)
        h = window(height, r - 1, c - 1, 131, 131).astype(np.uint16)
        h = twice(h)
        air = window(aerial, r - 4, c - 4, 136, 136)
        r, c, k = round((z - z0) / MASK), round((x - x0) / MASK), 2 * TILE
        members = house_at.get(key, [])
        local = np.zeros(n, np.uint16)
        local[members] = np.arange(len(members))
        w, f, g = corners(wall_order, wall_from, members), corners(roof_order, roof_from, members), tree_at.get(key, [])
        ker = np.array(kerb_at.get(key, []), int).reshape(-1, 4) - [32 * int(TILE * (i + 0.5)), 32 * int(TILE * (j + 0.5)), 0, 0]
        for name, a in (("houses", walls[w] - mid), ("roofs", roofs[f] - mid), ("trees", trees[g][:, :3] - mid), ("kerbs", ker - [0, 0, 32768, 0])):
            if len(a) and np.abs(a).max() > 32767:
                raise ValueError(f"tile {i} {j}: {name} reach too far")
        things = dict(thing_at.get(key, {}))
        own = dict(i=i, j=j, buildings=[buildings[b] for b in members], signs=things.pop(None, []), objects=things)
        data = pack(own, dict(
            height=h, masks=np.stack([window(m, r - 8, c - 8, k + 16, k + 16, 0) for m in masks]),
            solid=np.packbits(window(solid, r, c, k, k, 1), axis=1, bitorder="little"), aerial=jpeg(air),
            houseId=np.array(members, np.uint16), wallPos=(walls[w] - mid).astype(np.int16), wallInfo=wall_info[w],
            wallId=local[wall_id[w]] | (wall_party[w].astype(np.uint16) << 15), roofPos=(roofs[f] - mid).astype(np.int16), roofId=local[roof_id[f]],
            trees=np.column_stack([trees[g][:, :3] - mid, np.abs(trees[g][:, 3])]).astype(np.int16), treeKind=kind[g], kerb=ker.astype(np.uint16).view(np.int16)))  # heights go up to 655 m, read without a sign
        put(os.path.join(out, "t", f"{i}_{j}.bin"), data)
        return len(data)

    os.makedirs(os.path.join(out, "t"), exist_ok=True)
    with multiprocessing.get_context("fork").Pool(4, initializer=os.nice, initargs=(5,)) as pool:
        sizes = pool.map(run, tiles, chunksize=4)
    fx, fz, far = coarse(height, head["box"], STEP, FAR)
    first = first_tiles(out, tiles)
    town = write_town(out, {**head, "core": core, "tile": TILE, "tiles": tiles, "first": first, "houses": n,
                            "far": dict(x0=fx, z0=fz, cols=far.shape[1], rows=far.shape[0], step=FAR)},
                      {**arrays, **kerb_rims(out, tiles), "farHeight": far.round().astype(np.uint16)})
    from far import write_far  # it needs pack() from here
    write_far(out)

    # What lies in no tile that is written would silently be missing.
    known = {tuple(t) for t in tiles}
    left = {name: sum(len(v) for k, v in at.items() if k not in known) for name, at in (("houses", house_at), ("trees", tree_at), ("kerb points", kerb_at))}
    left["things"] = sum(len(v) for k, at in thing_at.items() if k not in known for v in at.values())
    left["houses without corners"] = len(lost)
    q = np.percentile(sizes, [50, 95, 100]) / 1e3
    print(f"tiles {len(tiles)}: {sum(sizes) / 1e6:.2f} MB, median {q[0]:.0f}, 95 % {q[1]:.0f}, largest {q[2]:.0f} kB; town.bin {town / 1e3:.0f} kB, {len(first)} tiles before the start;",
          "left out", {k: v for k, v in left.items() if v} or "nothing", flush=True)
    return dict(zip(map(tuple, tiles), sizes))


def run(t):
    return cut(t)


if __name__ == "__main__":
    folder = sys.argv[1]
    old = os.path.getsize(os.path.join(folder, "town.bin"))
    head, arrays = read_town(folder)
    head["first"] = first_tiles(folder, head["tiles"])
    arrays.update(kerb_rims(folder, head["tiles"]))
    size = write_town(folder, head, arrays)
    again, back = read_town(folder)
    if again != head or any(not np.array_equal(back[k], v) for k, v in arrays.items()):
        sys.exit("town.bin does not read back as it was")
    print(f"town.bin {old / 1e3:.0f} -> {size / 1e3:.0f} kB, hills.bin {os.path.getsize(os.path.join(folder, 'hills.bin')) / 1e3:.0f} kB, {len(head['first'])} tiles before the start: {head['first']}")
