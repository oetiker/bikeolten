"""Reads the tiles back, with code of its own, and checks them: python tools/check_tiles.py [world folder] [--ref folder] [--faces faces.json]

--ref: a world to compare with, either the files of the first version (city.json, ...) or another folder of tiles. It may be smaller: then its box
counts, and what stands there in only one of the two is listed. Heights are compared as metres above sea, so the bases may differ.
"""
import argparse
import gzip
import io
import json
import os
import sys
from collections import Counter, defaultdict

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TILE, SIZE = 256, 256 * 20
MASKS = ("road", "paved", "green", "ballast", "sett", "water")
TYPES = {"u1": np.uint8, "u2": np.dtype("<u2"), "i2": np.dtype("<i2")}
faults = []


def check(ok, *what):
    if not ok:
        faults.append(" ".join(map(str, what)))
    print("ok   " if ok else "FAULT", *what)
    return ok


def unpack(path):
    with open(path, "rb") as f:
        raw = f.read()
    if raw[:2] == b"\x1f\x8b":
        raw = gzip.decompress(raw)
    n = int(np.frombuffer(raw, "<u4", 1)[0])
    assert (4 + n) % 4 == 0, path
    head = json.loads(raw[4:4 + n])
    out = {}
    for name, (offset, count, kind) in head["arrays"].items():
        assert offset % 4 == 0, (path, name)
        out[name] = np.frombuffer(raw, TYPES[kind], count, 4 + n + offset)
    return head, out


def spread(value, digits):
    """Puts the long lists of numbers back into the head of town.bin ("~count/stride/scale")."""
    if isinstance(value, dict):
        return {k: spread(v, digits) for k, v in value.items()}
    if isinstance(value, list):
        return [spread(v, digits) for v in value]
    if not (isinstance(value, str) and value[:1] == "~"):
        return value
    n, stride, scale = (int(v) for v in value[1:].split("/"))
    d = np.array([next(digits) for _ in range(n)], np.int64).reshape(stride, -1)
    d = np.where(d & 1, -(d >> 1) - 1, d >> 1)
    first, d = d[:, :1].copy(), d.copy()
    d[:, 0] = 0  # the step to the first number is not one that goes on
    return ((first + np.cumsum(np.cumsum(d, 1), 1)).T.ravel() / scale).tolist()


def numbers(data):
    """Whole numbers of seven bits a byte; the last byte of each is below 128."""
    v = at = 0
    for b in data.tolist():
        v += (b % 128) * 128 ** at
        at += 1
        if b < 128:
            yield v
            v = at = 0


def whole_town(folder):
    town, arrays = unpack(os.path.join(folder, "town.bin"))
    if town.get("lists"):
        _, hills = unpack(os.path.join(folder, "hills.bin"))
        town = spread({k: v for k, v in town.items() if k != "lists"}, numbers(arrays.pop("lists")))
        full = lambda a, n: (np.cumsum(np.cumsum(a.reshape(-1, n).astype(np.int64), 0), 1) % 65536).astype("<u2").ravel()
        arrays = {"backHeight": full(hills["backHeight"], town["back"]["n"]), "backColor": hills["backColor"], "farHeight": full(arrays["farHeight"], town["far"]["cols"])}
    return town, arrays


class Whole:
    """One form for both kinds of files. Heights in cm and 0.05 m above sea, everything else from ORIGIN."""
    def __init__(self, box, base):
        self.box, self.base = [int(v) for v in box], base
        x0, z0, x1, z1 = self.box
        self.height = np.full(((z1 - z0) // 2, (x1 - x0) // 2), -1)
        self.solid = np.full((2 * (z1 - z0), 2 * (x1 - x0)), 9, np.uint8)
        self.masks = np.zeros((6, *self.solid.shape), np.uint8)
        self.air = np.zeros((*self.height.shape, 3), np.uint8)
        self.houses, self.trees, self.kerbs, self.things = {}, [], [], defaultdict(list)

    def add_house(self, number, entry, walls, info, party, roofs):
        up = np.array([0, round(self.base * 20), 0])
        info = info.astype(int).copy()
        info[:, 2:] += round(self.base * 100)
        self.houses[number] = (entry, walls + up, info, party, roofs + up)


def old_world(folder):
    with open(os.path.join(folder, "city.json")) as f:
        c = json.load(f)
    with open(os.path.join(folder, "city.bin"), "rb") as f:
        blob = gzip.decompress(f.read())
    a = {k: np.frombuffer(blob, TYPES[t], n, o) for k, (o, n, t) in c["arrays"].items()}
    w = Whole([c["x0"], c["z0"], c["x0"] + 2 * c["cols"], c["z0"] + 2 * c["rows"]], c["base"])
    w.height = a["dem"].reshape(c["rows"], c["cols"]).astype(int) + round(100 * w.base)
    w.solid = np.unpackbits(a["solid"].reshape(c["maskRows"], -1), axis=1, bitorder="little")[:, :c["maskCols"]]
    picture = lambda name: np.asarray(Image.open(os.path.join(folder, name)))
    w.masks = np.concatenate([picture("ground-a.png").transpose(2, 0, 1), picture("ground-b.png").transpose(2, 0, 1)])
    w.air = picture("aerial.jpg")
    walls, info, ids = a["wallPos"].reshape(-1, 3).astype(int), a["wallInfo"].reshape(-1, 4), a["wallId"]
    roofs, rid = a["roofPos"].reshape(-1, 3).astype(int), a["roofId"]
    for n, entry in enumerate(c["buildings"]):
        k = (ids & 32767) == n
        w.add_house(n, entry, walls[k], info[k], ids[k] >> 15, roofs[rid == n])
    t = a["trees"].reshape(-1, 4).astype(int)
    w.trees = [(x, y + round(20 * w.base), z, abs(h), h < 0) for x, y, z, h in t.tolist()]
    kerb = a["kerb"].reshape(-1, 4).astype(int) & [-1, -1, 0xffff, -1]
    for line in np.split(kerb, np.flatnonzero(kerb[:, 3] >= 1000)[1:]):
        w.kerbs.append([(x, z, y + round(100 * w.base), v % 1000) for x, z, y, v in line.tolist()])
    w.things = defaultdict(list, {**c["objects"], "signs": c["signs"]})
    w.head = {k: c.get(k) for k in ("base", "step", "mask", "back", "roads", "rails", "bridges", "decks", "tunnels", "finds", "castle")}
    w.arrays = {k: a[k] for k in ("backHeight", "backColor")}
    return w


def tiled_world(folder, loud=False):
    town, arrays = whole_town(folder)
    w = Whole(town["box"], town["base"])
    w.head, w.arrays, w.town = {k: v for k, v in town.items() if k != "arrays"}, arrays, town
    x0, z0, x1, z1 = w.box
    up, clash, rim, beyond, homes, stray, sizes = round(100 * w.base), 0, 0, 0, Counter(), 0, {}
    where = {}
    for i, j in town["tiles"]:
        path = os.path.join(folder, "t", f"{i}_{j}.bin")
        sizes[i, j] = os.path.getsize(path)
        head, a = unpack(path)
        assert (head["i"], head["j"]) == (i, j)
        # heights: difference to the left neighbour, then to the row above
        h = (np.cumsum(np.cumsum(a["height"].reshape(131, 131).astype(np.int64), 0), 1) % 65536) + up
        r, c = np.arange(131) + (256 * j - z0) // 2 - 1, np.arange(131) + (256 * i - x0) // 2 - 1
        clamp = np.ix_(r.clip(0, w.height.shape[0] - 1), c.clip(0, w.height.shape[1] - 1))
        inner = np.ix_((r >= 0) & (r < w.height.shape[0]), (c >= 0) & (c < w.height.shape[1]))
        before = w.height[np.ix_(r[(r >= 0) & (r < w.height.shape[0])], c[(c >= 0) & (c < w.height.shape[1])])]
        clash += int(((before >= 0) & (before != h[inner])).sum())
        w.height[np.ix_(r[(r >= 0) & (r < w.height.shape[0])], c[(c >= 0) & (c < w.height.shape[1])])] = h[inner]
        beyond += int((w.height[clamp] != h).sum())
        # masks and solid
        m = a["masks"].reshape(6, 528, 528)
        r, c = np.arange(528) + 2 * (256 * j - z0) - 8, np.arange(528) + 2 * (256 * i - x0) - 8
        ri, ci = (r >= 0) & (r < w.solid.shape[0]), (c >= 0) & (c < w.solid.shape[1])
        if (~ri).any() or (~ci).any():
            out = m.copy()
            out[np.ix_(range(6), ri, ci)] = 0
            beyond += int((out > 0).sum())
        w.masks[np.ix_(range(6), r[8:-8][ri[8:-8]], c[8:-8][ci[8:-8]])] = m[:, 8:-8, 8:-8][np.ix_(range(6), ri[8:-8], ci[8:-8])]
        where[i, j] = (m, r, c, ri, ci)
        s = np.unpackbits(a["solid"].reshape(512, 64), axis=1, bitorder="little")
        w.solid[np.ix_(r[8:-8][ri[8:-8]], c[8:-8][ci[8:-8]])] = s[np.ix_(ri[8:-8], ci[8:-8])]
        s[np.ix_(ri[8:-8], ci[8:-8])] = 1
        beyond += int((s != 1).sum())
        air = np.asarray(Image.open(io.BytesIO(a["aerial"].tobytes())))
        assert air.shape == (136, 136, 3)
        r, c = np.arange(128) + (256 * j - z0) // 2, np.arange(128) + (256 * i - x0) // 2
        ri, ci = (r >= 0) & (r < w.air.shape[0]), (c >= 0) & (c < w.air.shape[1])
        w.air[np.ix_(r[ri], c[ci])] = air[4:-4, 4:-4][np.ix_(ri, ci)]
        # houses
        mid = np.array([SIZE * i + SIZE // 2, 0, SIZE * j + SIZE // 2])
        walls, roofs, info = a["wallPos"].reshape(-1, 3) + mid, a["roofPos"].reshape(-1, 3) + mid, a["wallInfo"].reshape(-1, 4)
        assert len(walls) == len(info) == len(a["wallId"]) and len(roofs) == len(a["roofId"]) and len(a["houseId"]) == len(head["buildings"])
        for k, (number, entry) in enumerate(zip(a["houseId"].tolist(), head["buildings"])):
            homes[number] += 1
            q = (a["wallId"] & 32767) == k
            w.add_house(number, entry, walls[q], info[q], a["wallId"][q] >> 15, roofs[a["roofId"] == k])
        t, mark = a["trees"].reshape(-1, 4).astype(int), round(20 * w.base)
        assert len(t) == len(a["treeKind"])
        for (x, y, z, h_), k in zip(t.tolist(), a["treeKind"].tolist()):
            stray += not (abs(x) <= SIZE // 2 and abs(z) <= SIZE // 2)
            w.trees.append((x + int(mid[0]), y + mark, z + int(mid[2]), h_, k))
        for x, z, y, v in (a["kerb"].reshape(-1, 4).astype(int) & [-1, -1, 0xffff, -1]).tolist():
            p = (x + 32 * (256 * i + 128), z + 32 * (256 * j + 128), y + up, v % 1000, v >= 2000)
            if v // 1000 % 2:
                w.kerbs.append([])
            w.kerbs[-1].append(p)
            stray += v < 2000 and (abs(x) > 4096 or abs(z) > 4096)
        for kind, list_ in [*head["objects"].items(), ("signs", head["signs"])]:
            for o in list_:
                x, z = (o[1], o[3]) if kind == "signs" else (o[0], o[2])
                stray += (x // 256, z // 256) != (i, j)
                w.things[kind].append(o)
    for m, r, c, ri, ci in where.values():
        part = m[np.ix_(range(6), ri, ci)]
        whole = w.masks[np.ix_(range(6), r[ri], c[ci])]
        known = w.solid[np.ix_(r[ri], c[ci])] < 9  # in a tile that exists
        rim += int((part != whole)[:, known].sum())
    if loud:
        check(clash == 0, "heights that neighbours disagree on:", clash)
        check(rim == 0, "pixels of the rim of a ground picture that differ from the neighbour:", rim)
        check(beyond == 0, "cells outside the box without the agreed filling:", beyond)
        check(max(homes.values()) == 1, "houses in more than one tile:", sum(v > 1 for v in homes.values()))
        check(len(homes) == town["houses"], "houses:", len(homes), "of", town["houses"])
        check(stray == 0, "trees, kerbs, objects or signs in a wrong tile:", stray)
        far = town["far"]
        check(len(arrays["farHeight"]) == far["cols"] * far["rows"], "far surface has its size")
        q = np.array(sorted(sizes.values())) / 1e3
        big = max(sizes, key=sizes.get)
        print(f"      {len(q)} tiles, {q.sum() / 1e3:.2f} MB, median {np.median(q):.0f} kB, 95 % {np.percentile(q, 95):.0f}, largest {q[-1]:.0f} ({big[0]}_{big[1]}); "
              f"town.bin {os.path.getsize(os.path.join(folder, 'town.bin')) / 1e3:.0f} kB, together {q.sum() / 1e3 + os.path.getsize(os.path.join(folder, 'town.bin')) / 1e6:.2f} MB")
        parts = {k: len(gzip.compress(json.dumps(v, separators=(',', ':')).encode(), 9)) for k, v in w.head.items()} | {k: len(gzip.compress(v.tobytes(), 9)) for k, v in arrays.items()}
        print("      town.bin parts, packed kB:", {k: round(v / 1e3, 1) for k, v in sorted(parts.items(), key=lambda q: -q[1]) if v > 200})
    return w


def node_hash(x, z, k):
    s = np.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453
    return s - np.floor(s)


def old_kind(w, x, z, h, needles, planted):
    """What src/nature.ts made of one tree of the old files, written after it line by line."""
    if needles:
        return 3
    x, z, h = x / 20, z / 20, h / 100

    def solid(px, pz):
        c, r = int(np.floor((px - w.box[0]) * 2)), int(np.floor((pz - w.box[1]) * 2))
        return True if c < 0 or r < 0 or c >= w.solid.shape[1] or r >= w.solid.shape[0] else w.solid[r, c] == 1

    wall = any(solid(x + np.cos(i * 0.785) * h * 0.27, z + np.sin(i * 0.785) * h * 0.27) for i in range(8))
    if planted:
        row = node_hash(np.floor(x / 85), np.floor(z / 85), 7)
        return 2 if wall or row < 0.3 else 0 if row < 0.68 else 1
    own = node_hash(x, z, 6)
    if own < 0.75 if h < 5.6 else h < 7 and own < 0.25:
        return 4
    return 2 if wall or node_hash(x, z, 8) < 0.36 else 0 if node_hash(x, z, 9) < 0.68 else 1


def compare(new, ref):
    x0, z0, x1, z1 = ref.box
    r, c = z0 - new.box[1], x0 - new.box[0]
    part = lambda a, k: a[..., int(r * k):int((r + z1 - z0) * k), int(c * k):int((c + x1 - x0) * k)]
    size, same = (x1 - x0) * (z1 - z0), new.box == ref.box
    d = np.abs(part(new.height, 0.5) - ref.height)
    spots = np.argwhere(d > 1)
    check((d == 0).all(), "heights:", int((d > 0).sum()), "of", d.size, "differ, by more than 1 cm", len(spots), "largest", d.max(), "cm")
    if len(spots):
        print("      in", Counter(f"{int((x0 + 2 * q) // 256)}_{int((z0 + 2 * p) // 256)}" for p, q in spots).most_common(12))
    d = part(new.solid, 2) != ref.solid
    check(not d.any(), "solid:", int(d.sum()), "of", 4 * size, "cells differ", *([(x0 + np.argwhere(d)[0][1] / 2, z0 + np.argwhere(d)[0][0] / 2)] if d.any() else []))
    for k, name in enumerate(MASKS):
        d = np.abs(part(new.masks[k], 2).astype(int) - ref.masks[k])
        check(not d.any(), "ground", name + ":", int((d > 0).sum()), "pixels differ, by more than 40:", int((d > 40).sum()))
    d = np.abs(np.moveaxis(part(np.moveaxis(new.air, 2, 0), 0.5), 0, 2).astype(int) - ref.air)
    check(d.mean() < 6, f"picture from the air: mean difference {d.mean():.2f}, 99 % {np.percentile(d, 99):.0f} of 255")

    differ, missing = Counter(), 0
    for number, a in ref.houses.items():
        b = new.houses.get(number)
        if b is None:
            missing += 1
            continue
        for name, p, q in zip(("entry", "walls", "info", "party", "roof"), a, b):
            differ[name] += p != q if name == "entry" else not np.array_equal(p, q)
    check(not missing and not any(differ.values()), "houses:", len(ref.houses), "compared, missing", missing, "different", {k: int(v) for k, v in differ.items() if v} or "none")
    if same:
        check(len(new.houses) == len(ref.houses), "houses in number:", len(new.houses), len(ref.houses))

    inside = lambda x, z, k: x0 * k < x < x1 * k and z0 * k < z < z1 * k
    if isinstance(ref.trees[0][4], bool):
        woods = next(i for i, t in enumerate(ref.trees) if t[3] > 1310)
        before = Counter((*t[:4], int(old_kind(ref, t[0], t[2], t[3], t[4], i < woods))) for i, t in enumerate(ref.trees))
    else:
        before = Counter(ref.trees)
    after = Counter(t for t in new.trees if inside(t[0], t[2], 20))
    gone, come = list((before - after).elements()), list((after - before).elements())
    check(not gone and not come, "trees:", sum(before.values()), "of them", len(gone), "not there or different, and", len(come), "others; first",
          [(t[0] / 20, t[2] / 20) for t in (gone + come)[:3]])

    # Kerbs: every old point is there; new ones only on a tile border and on an old line.
    old = [q[:4] for line in ref.kerbs for q in line if len(q) == 4 or not q[4]]  # points of tiles carry a mark
    real = [[q[:4] for q in line if not q[4]] for line in new.kerbs]
    points = {q for line in real for q in line}
    added = [q for q in points - set(old) if inside(q[0], q[1], 32)]
    lost = set(old) - points
    segments = np.array([[*p[:3], *q[:3]] for line in ref.kerbs for p, q in zip(line, line[1:]) if len(p) == 4 or not (p[4] or q[4])], float)
    off = 0
    for q in added:
        a, b = segments[:, :3], segments[:, 3:]
        u, v = b[:, :2] - a[:, :2], np.array(q[:2]) - a[:, :2]
        t = np.clip((u * v).sum(1) / np.maximum((u * u).sum(1), 1e-9), 0, 1)
        gap = np.hypot(*(v - u * t[:, None]).T)
        k = int(gap.argmin())
        off += not (gap[k] <= 1 and abs(a[k, 2] + (b[k, 2] - a[k, 2]) * t[k] - q[2]) <= 1.01 and (q[0] % 8192 == 0 or q[1] % 8192 == 0))
    length = lambda lines: sum(np.hypot(p[0] - q[0], p[1] - q[1]) for line in lines for p, q in zip(line, line[1:]) if inside(p[0], p[1], 32)) / 32
    n0, n1 = length([[q for q in line if len(q) == 4 or not q[4]] for line in ref.kerbs]), length(real)
    check(not lost and not off and (abs(n0 - n1) < 0.5), "kerbs:", len(old), "points,", len(lost), "lost,", len(added), "new at tile borders,", off, f"of them wrong; {n0:.1f} m and {n1:.1f} m")

    for kind in sorted({*ref.things, *new.things}):
        k = 1 if kind == "signs" else 0
        a = Counter(json.dumps(o) for o in ref.things[kind])
        b = Counter(json.dumps(o) for o in new.things[kind] if inside(o[k], o[k + 2], 1))
        check(a == b, kind + ":", sum(a.values()), "missing", sum((a - b).values()), "more", sum((b - a).values()))
    if same:
        for k, v in ref.head.items():
            check(v == new.head.get(k), "town.bin", k, "as before")
    else:
        for k in ("roads", "rails", "bridges", "decks", "tunnels", "finds"):
            a, b = Counter(json.dumps(v) for v in ref.head[k]), Counter(json.dumps(v) for v in new.head[k])
            check(not a - b, "town.bin", k + ":", sum((a - b).values()), "of", len(ref.head[k]), "not there or different; in all", len(new.head[k]))
    for k in ("backHeight", "backColor"):
        check(np.array_equal(ref.arrays[k], new.arrays[k]), "town.bin", k, "as before")


def fronts(w, faces):
    """Every building of tools/facades.json is there and wears its colour."""
    with open(os.path.join(HERE, "tools", "facades.json")) as f:
        wanted = json.load(f)
    with open(faces) as f:
        number = {q["key"]: q["bid"] for q in json.load(f)}
    lost = [k for k in wanted if number.get(k) not in w.houses or w.houses[number[k]][0][0] != int(wanted[k]["wall"][1:], 16)]
    check(not lost, "facades.json:", len(wanted), "buildings, not found", lost)
    bad = [n for n, h in w.houses.items() if len(h[0]) > 4 and h[0][4] and len(h[0][4]) > 7 and h[0][4][7].get("of", n) not in w.houses]
    check(not bad, "fronts that name a house which does not exist:", len(bad))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("world", nargs="?", default=os.path.join(HERE, "public", "world"))
    p.add_argument("--ref")
    p.add_argument("--faces", default=os.path.join(HERE, "data", "raw", "faces.json"))
    o = p.parse_args()
    w = tiled_world(o.world, True)
    if o.ref:
        compare(w, old_world(o.ref) if os.path.exists(os.path.join(o.ref, "city.json")) else tiled_world(o.ref))
    fronts(w, o.faces)
    print("faults:", len(faults))
    sys.exit(bool(faults))
