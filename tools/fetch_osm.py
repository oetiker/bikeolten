"""Fetch the OpenStreetMap data for Olten and Trimbach from an Overpass server.

Writes data/raw/osm/area.json: everything with the listed keys in the box around both municipalities, with geometry.
The box reaches 250 m past the borders, so that streets do not end at them.
"""
import json
import urllib.parse
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data/raw/osm/area.json"
BOX = "47.3085,7.8519,47.3876,7.9327"  # south, west, north, east
WAYS = ("highway", "railway", "bridge", "man_made", "waterway", "natural", "landuse", "leisure", "place", "public_transport", "amenity", "historic", "building", "barrier")
NODES = ("highway", "natural", "amenity", "shop", "tourism", "historic", "public_transport", "man_made", "place", "office")
SERVERS = ("https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter")

query = f"[out:json][timeout:170][bbox:{BOX}];(" + "".join(f'way["{k}"];' for k in WAYS) + "".join(f'node["{k}"];' for k in NODES) \
    + "".join(f'relation["type"="multipolygon"]["{k}"];' for k in ("natural", "landuse", "building", "leisure", "waterway", "highway")) + ");out geom;"

for server in SERVERS:
    try:
        request = urllib.request.Request(server, urllib.parse.urlencode({"data": query}).encode(), {"User-Agent": "city-model-build-script/1.0"})
        with urllib.request.urlopen(request, timeout=200) as r:
            raw = r.read()
        data = json.loads(raw)
        if data.get("remark"):
            raise RuntimeError(data["remark"])
        OUT.write_bytes(raw)
        print(server, len(data["elements"]), "elements", round(len(raw) / 1e6, 1), "MB")
        break
    except Exception as error:
        print("failed:", server, error)
