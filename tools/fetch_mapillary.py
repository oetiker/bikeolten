"""List Mapillary photos around the pilot streets (metadata only).

The access token is read from .env and only ever sent to graph.mapillary.com.
"""
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "raw", "mapillary")
BOX = (7.9000, 47.3488, 7.9062, 47.3512)  # Kirchgasse, Hauptgasse, both ends of the Alte Bruecke
FIELDS = ("id,captured_at,computed_geometry,geometry,computed_compass_angle,compass_angle,is_pano,camera_type,"
          "camera_parameters,computed_rotation,width,height,sequence,creator,quality_score")


def token():
    with open(os.path.join(ROOT, ".env")) as f:
        for line in f:
            key, _, value = line.strip().removeprefix("export ").partition("=")
            if key.strip() in ("MAPILLARY_TOKEN", "MAPPILARY_TOKEN"):
                return value.strip().strip("'\"")
    raise SystemExit("MAPILLARY_TOKEN missing in .env")


def api(path, **query):
    url = f"https://graph.mapillary.com/{path}?" + urllib.parse.urlencode(query)
    request = urllib.request.Request(url, headers={"Authorization": "OAuth " + token()})
    try:
        with urllib.request.urlopen(request, timeout=45) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        return {"error": e.code, "text": e.read(300).decode(errors="replace").replace(token(), "***")}


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    w, s, e, n = BOX
    k = 4
    cells = [(w + (e - w) * i / k, s + (n - s) * j / k, w + (e - w) * (i + 1) / k, s + (n - s) * (j + 1) / k) for i in range(k) for j in range(k)]
    with ThreadPoolExecutor(6) as pool:
        answers = list(pool.map(lambda c: api("images", bbox=",".join(f"{v:.6f}" for v in c), fields=FIELDS, limit=2000), cells))
    photos = {}
    for c, a in zip(cells, answers):
        if "data" not in a:
            print("failed", c, a)
        for p in a.get("data", []):
            photos[p["id"]] = p
        if len(a.get("data", [])) >= 2000:
            print("cell is full, split it further", c)
    with open(os.path.join(OUT, "photos.json"), "w") as f:
        json.dump(list(photos.values()), f)
    print(len(photos), "photos")
