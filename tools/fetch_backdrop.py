"""Read coarse swisstopo terrain and aerial overviews for the hills around Olten.

Only the overview levels of the cloud-optimised files are read, so this
transfers a few KB per square kilometre instead of whole tiles.
"""
import json
import os
import re
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import rasterio

E0, E1, N0, N1 = 2628, 2642, 1237, 1251  # LV95 kilometres
N = 25  # samples per kilometre
RAW = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "raw")
API = "https://data.geo.admin.ch/api/stac/v0.9/collections/{}/items?bbox=7.80,47.27,8.02,47.42&limit=100"


def latest_assets(collection, suffix):
    found, url = {}, API.format(collection)
    while url:
        with urllib.request.urlopen(url, timeout=30) as r:
            page = json.load(r)
        for item in page["features"]:
            m = re.search(r"_(\d{4})_(\d{4})-(\d{4})$", item["id"])
            if not m:
                continue
            key = (int(m[2]), int(m[3]))
            for name, asset in item["assets"].items():
                if name.endswith(suffix) and m[1] > found.get(key, ("", ""))[0]:
                    found[key] = (m[1], asset["href"])
        url = next((l["href"] for l in page.get("links", []) if l["rel"] == "next"), None)
    return {k: v[1] for k, v in found.items()}


def mosaic(collection, suffix, bands, fill):
    tiles = latest_assets(collection, suffix)
    out = np.full((bands, (N1 - N0) * N, (E1 - E0) * N), fill, np.float32)

    def one(key):
        e, n = key
        if not (E0 <= e < E1 and N0 <= n < N1):
            return 0
        try:
            with rasterio.open("/vsicurl/" + tiles[key]) as src:
                a = src.read(list(range(1, bands + 1)), out_shape=(bands, N, N),
                             resampling=rasterio.enums.Resampling.average)
        except rasterio.errors.RasterioError as err:
            print("skipped", key, err)
            return 0
        r, c = (N1 - 1 - n) * N, (e - E0) * N
        out[:, r:r + N, c:c + N] = a
        return 1

    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_TIMEOUT="20"):
        with ThreadPoolExecutor(12) as pool:
            done = sum(pool.map(one, list(tiles)))
    print(collection, "tiles used:", done, "of", (E1 - E0) * (N1 - N0))
    return out


if __name__ == "__main__":
    height = mosaic("ch.swisstopo.swissalti3d", "_2_2056_5728.tif", 1, np.nan)[0]
    color = mosaic("ch.swisstopo.swissimage-dop10", "_2_2056.tif", 3, 90)
    np.savez_compressed(os.path.join(RAW, "backdrop.npz"), height=height, color=color.astype(np.uint8))
    print("height range", np.nanmin(height), np.nanmax(height), "missing", int(np.isnan(height).sum()))
