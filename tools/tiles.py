"""Cuts the finished world into public/world/town.bin and public/world/t/<i>_<j>.bin; the format is described in docs/tiles.md.

Everything comes in whole arrays over the box, x east and z south of ORIGIN, rows from north to south, so there are no seams to mend.
"""
import gzip
import io
import json
import multiprocessing
import os

import numpy as np
from PIL import Image

TILE = 256
CORE = [-856, -728, 784, 816]  # the first version of the game: loaded before the start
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
        h = np.diff(h, axis=1, prepend=np.uint16(0))
        h = np.diff(h, axis=0, prepend=np.uint16(0))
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
    town = pack({**head, "core": core, "tile": TILE, "tiles": tiles, "houses": n,
                 "far": dict(x0=fx, z0=fz, cols=far.shape[1], rows=far.shape[0], step=FAR)},
                {**arrays, "farHeight": far.round().astype(np.uint16)})
    put(os.path.join(out, "town.bin"), town)
    from far import write_far  # it needs pack() from here
    write_far(out)

    # What lies in no tile that is written would silently be missing.
    known = {tuple(t) for t in tiles}
    left = {name: sum(len(v) for k, v in at.items() if k not in known) for name, at in (("houses", house_at), ("trees", tree_at), ("kerb points", kerb_at))}
    left["things"] = sum(len(v) for k, at in thing_at.items() if k not in known for v in at.values())
    left["houses without corners"] = len(lost)
    q = np.percentile(sizes, [50, 95, 100]) / 1e3
    print(f"tiles {len(tiles)}: {sum(sizes) / 1e6:.2f} MB, median {q[0]:.0f}, 95 % {q[1]:.0f}, largest {q[2]:.0f} kB; town.bin {len(town) / 1e3:.0f} kB;",
          "left out", {k: v for k, v in left.items() if v} or "nothing", flush=True)
    return dict(zip(map(tuple, tiles), sizes))


def run(t):
    return cut(t)
