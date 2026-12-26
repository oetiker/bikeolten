"""Match street-level photos to house fronts and compute straight-on views.

    facade_views.py plan      choose the best photos per front (metadata only)
    facade_views.py fetch     download those photos (2048 px previews)
    facade_views.py sheets    render straightened fronts as contact sheets

The photos are reference material for tools/facades.json and are never shipped.
"""
import json
import math
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import rasterio
import shapely
from pyproj import Transformer
from shapely.geometry import LineString, Point

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
STREETS = ("Hauptgasse", "Kirchgasse")
EYE = 1.7
lv95 = Transformer.from_crs(4326, 2056, always_xy=True)


def load(*path):
    with open(os.path.join(RAW, *path)) as f:
        return json.load(f)


def rotation(v):
    """Axis-angle vector to matrix (world east/north/up -> camera right/down/forward)."""
    v = np.array(v, float)
    a = np.linalg.norm(v)
    if a < 1e-9:
        return np.eye(3)
    x, y, z = v / a
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + math.sin(a) * k + (1 - math.cos(a)) * k @ k


class Camera:
    def __init__(self, p, height):
        self.id, self.kind = p["id"], p["camera_type"]
        x, y = lv95.transform(*p["computed_geometry"]["coordinates"])
        self.at = np.array([x, y, height(x, y) + EYE])
        self.rot = rotation(p["computed_rotation"])
        self.w, self.h = p["width"], p["height"]
        self.lens = (list(p.get("camera_parameters") or []) + [0, 0, 0])[:3]
        self.who, self.year = (p.get("creator") or {}).get("username"), p["captured_at"]

    def project(self, pts):
        """Image position as a fraction of width and height, NaN where not visible."""
        c = (np.asarray(pts) - self.at) @ self.rot.T
        x, y, z = c[..., 0], c[..., 1], c[..., 2]
        if self.kind in ("spherical", "equirectangular"):
            return np.stack([np.arctan2(x, z) / (2 * np.pi) + 0.5, np.arctan2(y, np.hypot(x, z)) / np.pi + 0.5], -1)
        f, k1, k2 = self.lens
        f = f or 0.85
        with np.errstate(divide="ignore", invalid="ignore"):
            if self.kind == "fisheye":
                r = np.hypot(x, y)
                t = np.arctan2(r, z)
                s = np.where(r > 1e-9, t * (1 + t * t * (k1 + t * t * k2)) / r, 1 / z)
                ok = t < 1.35
            else:
                s = 1 / z
                r2 = (x * x + y * y) * s * s
                s = s * (1 + r2 * (k1 + r2 * k2))
                ok = (z > 0.3) & (r2 < 2.2)
            size = max(self.w, self.h)
            uv = np.stack([x * s * f * size / self.w + 0.5, y * s * f * size / self.h + 0.5], -1)
        uv[~ok] = np.nan
        return uv


def terrain():
    tiles = {}
    for e in (2634, 2635):
        folder = os.path.join(RAW, f"terrain-{e}-1244")
        with rasterio.open(os.path.join(folder, next(f for f in os.listdir(folder) if f.endswith(".tif")))) as r:
            tiles[e] = r.read(1)
    return lambda x, y: float(tiles[int(x // 1000)][int((1245000 - y) / 2), int((x % 1000) / 2)])


def cameras():
    height = terrain()
    return [Camera(p, height) for p in load("mapillary", "photos.json") if p.get("computed_rotation") and p.get("camera_type")]


def streets():
    lines = []
    for el in load("osm", "osm.json")["elements"]:
        if el["type"] == "way" and el["tags"].get("name") in STREETS and "highway" in el["tags"]:
            lines.append(LineString([lv95.transform(p["lon"], p["lat"]) for p in el["geometry"] if p]))
    return shapely.union_all(lines)


def grid(f, us, vs):
    """Points on a wall: us runs left to right as seen from the street, vs up from the ground (metres)."""
    a, b, n = np.array(f["p0"]), np.array(f["p1"]), np.array(f["out"])
    d = (b - a) / np.linalg.norm(b - a)
    if d[0] * -n[1] + d[1] * n[0] < 0:  # make u run to the viewer's right
        a, d = b, -d
    uu, vv = np.meshgrid(us, vs)
    return np.stack([a[0] + d[0] * uu, a[1] + d[1] * uu, f["foot"] + vv], -1)


def make_plan():
    faces, cams, street = load("faces.json"), cameras(), streets()
    walls = [LineString([f["p0"], f["p1"]]) for f in faces]
    tree = shapely.STRtree(walls)

    def hidden(line, skip):
        return any(walls[j].intersects(line) for j in tree.query(line) if j != skip)

    plan = []
    for i, f in enumerate(faces):
        a, b, n = np.array(f["p0"]), np.array(f["p1"]), np.array(f["out"])
        mid, w, h = (a + b) / 2, float(np.linalg.norm(b - a)), f["top"] - f["foot"]
        if f["party"] or w < 2.5 or h < 4 or street.distance(Point(mid)) > 22:
            continue
        reach = [np.array(street.interpolate(s).coords[0]) for s in np.arange(0, street.length, 3)]
        if not any((q - mid) @ n > 0.35 * np.linalg.norm(q - mid) and np.linalg.norm(q - mid) < 26
                   and not hidden(LineString([mid + n * 0.4, q]), i) for q in reach):
            continue  # not visible from the street
        pts = grid(f, np.linspace(0.06, 0.94, 7) * w, np.linspace(0.1, 0.9, 5) * (f["eaves"] - f["foot"]))
        views = []
        for c in cams:
            d = c.at[:2] - mid
            dist, depth = float(np.linalg.norm(d)), float(d @ n)
            if depth < 1.5 or dist > 38:
                continue
            uv = c.project(pts)
            inside = np.all((uv > 0.02) & (uv < 0.98), axis=-1)
            for k in range(7):
                if inside[:, k].any() and hidden(LineString([pts[0, k, :2] + n * 0.3, c.at[:2]]), i):
                    inside[:, k] = False
            share = float(inside.mean())
            if share < 0.35:
                continue
            slant = depth / dist
            views.append((round(share * slant ** 0.8 / (1 + dist / 18), 3), c.id, round(share, 2), round(slant, 2), round(dist, 1)))
        views.sort(reverse=True)
        plan.append(dict(face=i, **f, w=round(w, 2), views=views[:3]))
    with open(os.path.join(RAW, "mapillary", "plan.json"), "w") as out:
        json.dump(plan, out)
    seen = [p for p in plan if p["views"]]
    print(len(cams), "usable photos;", len(plan), "street fronts on", len({p["key"] for p in plan}), "buildings;",
          len(seen), "fronts seen on", len({p["key"] for p in seen}), "buildings")
    print("score histogram", np.histogram([p["views"][0][0] for p in seen], bins=[0, .1, .2, .3, .4, .5, .7, 1])[0])
    print("photos needed", len({v[1] for p in seen for v in p["views"]}))


def fetch():
    from fetch_mapillary import api
    folder = os.path.join(RAW, "mapillary", "photos")
    os.makedirs(folder, exist_ok=True)
    need = sorted({v[1] for p in load("mapillary", "plan.json") for v in p["views"]})

    def one(pid):
        path = os.path.join(folder, pid + ".jpg")
        if os.path.exists(path):
            return 0
        url = api(pid, fields="thumb_2048_url").get("thumb_2048_url")
        if not url:
            print("no preview for", pid)
            return 0
        with urllib.request.urlopen(url, timeout=60) as r:
            data = r.read()
        with open(path, "wb") as f:
            f.write(data)
        return len(data)

    with ThreadPoolExecutor(8) as pool:
        got = list(pool.map(one, need))
    print(len(need), "photos,", round(sum(got) / 1e6, 1), "MB downloaded")


def sheets(per_sheet=8, scale=40, margin=1.0):
    import cv2
    plan = [p for p in load("mapillary", "plan.json") if p["views"]]
    cams = {c.id: c for c in cameras()}
    folder = os.path.join(RAW, "mapillary", "sheets")
    os.makedirs(folder, exist_ok=True)

    def view(f, v):
        w, h = f["w"] + 2 * margin, f["top"] - f["foot"] + 1.5 * margin
        us = np.arange(int(w * scale)) / scale - margin
        vs = f["top"] - f["foot"] + margin - np.arange(int(h * scale)) / scale
        img = cv2.imread(os.path.join(RAW, "mapillary", "photos", v[1] + ".jpg"))
        uv = np.nan_to_num(cams[v[1]].project(grid(f, us, vs)), nan=-9)
        out = cv2.remap(img, (uv[..., 0] * img.shape[1]).astype(np.float32), (uv[..., 1] * img.shape[0]).astype(np.float32), cv2.INTER_AREA)
        x0, x1, y0 = int(margin * scale), int((margin + f["w"]) * scale), int(margin * scale)
        cv2.rectangle(out, (x0, y0), (x1, int((margin + f["top"] - f["foot"]) * scale)), (0, 0, 255), 1)
        ye = int((margin + f["top"] - f["eaves"]) * scale)
        cv2.line(out, (x0, ye), (x1, ye), (0, 255, 255), 1)
        return out

    def page(k):
        tiles = []
        for p in plan[k:k + per_sheet]:
            row = [view(p, v) for v in p["views"][:2]]
            hh = 420
            row = [cv2.resize(r, (max(40, min(700, int(r.shape[1] * hh / r.shape[0]))), hh), interpolation=cv2.INTER_AREA) for r in row]
            strip = cv2.hconcat(row)
            head = np.full((26, strip.shape[1], 3), 255, np.uint8)
            cv2.putText(head, f"#{p['face']} b{p['bid']} {p['w']:.0f}m h{p['eaves'] - p['foot']:.0f}", (3, 19), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 0, 0), 1)
            tiles.append(cv2.vconcat([head, strip]))
        width, rows, line, used = 1900, [], [], 0
        for t in tiles + [None]:
            if t is None or (line and used + t.shape[1] > width):
                row = cv2.hconcat(line)
                rows.append(cv2.copyMakeBorder(row, 0, 6, 0, max(0, width + 60 - row.shape[1]), cv2.BORDER_CONSTANT, value=(255, 255, 255)))
                line, used = [], 0
            if t is not None:
                line += [t, np.full((t.shape[0], 8, 3), 255, np.uint8)]
                used += t.shape[1] + 8
        w = max(r.shape[1] for r in rows)
        rows = [cv2.copyMakeBorder(r, 0, 0, 0, w - r.shape[1], cv2.BORDER_CONSTANT, value=(255, 255, 255)) for r in rows]
        name = os.path.join(folder, f"sheet-{k // per_sheet:02d}.jpg")
        cv2.imwrite(name, cv2.vconcat(rows), [cv2.IMWRITE_JPEG_QUALITY, 88])
        return name

    with ThreadPoolExecutor(4) as pool:
        for name in pool.map(page, range(0, len(plan), per_sheet)):
            print(name)


if __name__ == "__main__":
    {"plan": make_plan, "fetch": fetch, "sheets": sheets}[sys.argv[1]]()
