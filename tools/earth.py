"""Makes the picture of the Earth the rocket from the trampoline sees (public/space/earth.webp).

Download these two into data/raw/earth (115 MB together, "Blue Marble: Next Generation w/ Topography and
Bathymetry", July 2004, NASA Earth Observatory); the script does not download:
  https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/july/world.topo.bathy.200407.3x21600x21600.C1.jpg
  https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/july/world.topo.bathy.200407.3x21600x10800.jpg
The first covers 0 to 90 E, 0 to 90 N in 500 m and gives the innermost picture, the second the whole Earth in 2 km
and gives the three others.

earth.webp holds four squares of 1,024 pixels: 0 top left, 1 top right, 2 bottom left, 3 bottom right, north up.
Square k shows the stereographic plane that touches the Earth (a sphere of radius R) at Olten, out to HALF[k]
kilometres to each side. For a unit vector p with x east, y north, z away from the centre at that place:
(x, y) = 2 R p.xy / (1 + p.z). src/space.ts uses the same numbers.

    python tools/earth.py          makes the picture
    python tools/earth.py --check  checks the colours of the finished picture at a few places
"""
import io
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "data/raw/earth", ROOT / "public/space/earth.webp"
NEAR = "world.topo.bathy.200407.3x21600x21600.C1.jpg"
WHOLE = "world.topo.bathy.200407.3x21600x10800.jpg"
R = 6371.0
LAT, LON = 47.3454, 7.9164  # Olten, where the planes touch
HALF = [256.0, 1024.0, 4096.0, 16384.0]  # km
SIZE = 1024  # pixels of one square
SUB = 4  # points between, per pixel and axis
LIMIT = 600_000  # bytes of the finished file


def axes() -> np.ndarray:
    """East, north and up at Olten as the rows of a matrix, in coordinates fixed to the Earth."""
    f, l = np.radians(LAT), np.radians(LON)
    return np.array([
        [-np.sin(l), np.cos(l), 0.0],
        [-np.sin(f) * np.cos(l), -np.sin(f) * np.sin(l), np.cos(f)],
        [np.cos(f) * np.cos(l), np.cos(f) * np.sin(l), np.sin(f)],
    ])


def to_plane(lat: float, lon: float) -> tuple[float, float]:
    f, l = np.radians(lat), np.radians(lon)
    p = axes() @ [np.cos(f) * np.cos(l), np.cos(f) * np.sin(l), np.sin(f)]
    return 2 * R * p[0] / (1 + p[2]), 2 * R * p[1] / (1 + p[2])


def to_earth(x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Latitude and longitude in degrees of points of the plane."""
    u, v = x / (2 * R), y / (2 * R)
    s = u * u + v * v
    p = np.stack([2 * u, 2 * v, 1 - s], axis=-1) / (1 + s)[..., None]
    w = p @ axes()
    return np.degrees(np.arcsin(np.clip(w[..., 2], -1, 1))), np.degrees(np.arctan2(w[..., 1], w[..., 0]))


def linear(c: np.ndarray) -> np.ndarray:
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c: np.ndarray) -> np.ndarray:
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


class Source:
    """A part of an equirectangular picture: pixel (0, 0) begins at latitude `top` and longitude `left`."""

    def __init__(self, pixels: np.ndarray, top: float, left: float, step: float, wraps: bool):
        self.pixels, self.top, self.left, self.step, self.wraps = pixels, top, left, step, wraps

    def sample(self, lat: np.ndarray, lon: np.ndarray, table: np.ndarray) -> np.ndarray:
        """Bilinear between the pixel centres, in linear light."""
        height, width = self.pixels.shape[:2]
        col = ((lon - self.left) / self.step - 0.5).astype(np.float32)
        row = ((self.top - lat) / self.step - 0.5).astype(np.float32)
        c, r = np.floor(col).astype(np.int32), np.floor(row).astype(np.int32)
        fc, fr = (col - c)[..., None], (row - r)[..., None]
        if self.wraps:
            c0, c1 = c % width, (c + 1) % width
        else:
            # A cut out part has to hold everything asked of it: at its edge there is no neighbour.
            assert c.min() >= 0 and c.max() + 1 < width and r.min() >= 0 and r.max() + 1 < height
            c0, c1 = c, c + 1
        r0, r1 = np.clip(r, 0, height - 1), np.clip(r + 1, 0, height - 1)
        px = self.pixels
        above = table[px[r0, c0]] * (1 - fc) + table[px[r0, c1]] * fc
        below = table[px[r1, c0]] * (1 - fc) + table[px[r1, c1]] * fc
        return above * (1 - fr) + below * fr


def read(name: str, size: tuple[int, int], box: tuple[int, int, int, int]) -> np.ndarray:
    """The part `box` of a source picture. Copied band by band: converted as a whole it would be held several times."""
    left, top, right, bottom = box
    pixels = np.empty((bottom - top, right - left, 3), dtype=np.uint8)
    with Image.open(RAW / name) as im:
        assert im.size == size and im.mode == "RGB"
        for y in range(top, bottom, 512):
            end = min(y + 512, bottom)
            pixels[y - top:end - top] = np.asarray(im.crop((left, y, right, end)))
    return pixels


def near_source() -> Source:
    """Of the large file only what the innermost square reaches: unpacked, the whole takes Pillow 1.9 GB."""
    edge = np.linspace(-HALF[0], HALF[0], 201)
    lat, lon = to_earth(*np.meshgrid(edge, edge))
    step = 90 / 21600
    left, right = int((lon.min()) / step) - 2, int(lon.max() / step) + 3
    top, bottom = int((90 - lat.max()) / step) - 2, int((90 - lat.min()) / step) + 3
    pixels = read(NEAR, (21600, 21600), (left, top, right, bottom))
    return Source(pixels, 90 - top * step, left * step, step, False)


def whole_source() -> Source:
    return Source(read(WHOLE, (21600, 10800), (0, 0, 21600, 10800)), 90.0, -180.0, 360 / 21600, True)


def square(source: Source, half: float) -> np.ndarray:
    table = linear(np.arange(256) / 255).astype(np.float32)
    # The points between, from west to east; from north to south the same with the sign turned.
    at = ((np.arange(SIZE * SUB) + 0.5) / (SIZE * SUB) * 2 - 1) * half
    out = np.empty((SIZE, SIZE, 3), dtype=np.uint8)
    band = 32  # rows of pixels at a time, to stay small
    for row in range(0, SIZE, band):
        x, y = np.meshgrid(at, -at[row * SUB:(row + band) * SUB])
        light = source.sample(*to_earth(x, y), table)
        light = light.reshape(band, SUB, SIZE, SUB, 3).mean(axis=(1, 3))
        out[row:row + band] = np.uint8(srgb(light) * 255 + 0.5)
    return out


def make() -> None:
    Image.MAX_IMAGE_PIXELS = None
    picture = np.empty((2 * SIZE, 2 * SIZE, 3), dtype=np.uint8)
    source = near_source()
    picture[:SIZE, :SIZE] = square(source, HALF[0])
    print("square 0 done", flush=True)
    del source  # before the other is opened
    source = whole_source()
    for k in (1, 2, 3):
        row, col = divmod(k, 2)
        picture[row * SIZE:(row + 1) * SIZE, col * SIZE:(col + 1) * SIZE] = square(source, HALF[k])
        print(f"square {k} done", flush=True)
    image = Image.fromarray(picture)
    for quality in range(78, 0, -1):
        data = io.BytesIO()
        image.save(data, "WEBP", quality=quality, method=6)
        if data.tell() <= LIMIT:
            break
    else:
        sys.exit(f"does not fit into {LIMIT} bytes")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(data.getvalue())
    print(f"{OUT.name}: quality {quality}, {data.tell()} bytes")


def check() -> None:
    picture = np.asarray(Image.open(OUT).convert("RGB"), dtype=np.float64)
    assert picture.shape == (2 * SIZE, 2 * SIZE, 3)

    def colour(k: int, lat: float, lon: float, km: float) -> np.ndarray:
        """Mean colour of square k within `km` to each side of a place."""
        x, y = to_plane(lat, lon)
        pixel = 2 * HALF[k] / SIZE
        col, row = (x + HALF[k]) / pixel, (HALF[k] - y) / pixel
        n = km / pixel
        part = picture[k // 2 * SIZE:, k % 2 * SIZE:][:SIZE, :SIZE]
        part = part[round(row - n):max(round(row + n), round(row - n) + 1), round(col - n):max(round(col + n), round(col - n) + 1)]
        assert part.size, f"({lat}, {lon}) is outside square {k}"
        return part.reshape(-1, 3).mean(axis=0)

    def rgb(c: np.ndarray) -> str:
        return "(" + ", ".join(f"{v:.0f}" for v in c) + ")"

    failed = 0

    def report(ok: bool, text: str) -> None:
        nonlocal failed
        failed += not ok
        print("ok  " if ok else "FAIL", text)

    lake, olten = colour(0, 46.45, 6.55, 1.5), colour(0, LAT, LON, 1.5)
    report(lake.sum() < olten.sum() and lake[2] / lake.sum() > olten[2] / olten.sum(),
           f"lake of Geneva {rgb(lake)} darker and bluer than Olten {rgb(olten)}")
    po, blanc = colour(0, 45.1, 10.0, 4), colour(0, 45.83, 6.86, 2)
    report(po[1] / po.sum() > blanc[1] / blanc.sum(), f"Po plain {rgb(po)} greener than Mont Blanc {rgb(blanc)}")
    sea = colour(3, 0.0, -30.0, 64)
    report(sea[2] > sea[0] and sea[2] > sea[1], f"0 N, 30 W {rgb(sea)} is sea in square 3")
    two, three = colour(2, 23.0, 10.0, 64), colour(3, 23.0, 10.0, 64)
    report(np.abs(two - three).max() <= 12, f"Sahara: square 2 {rgb(two)}, square 3 {rgb(three)} alike within 12")
    inner, outer = colour(0, LAT, LON, 16), colour(1, LAT, LON, 16)
    report(np.abs(inner - outer).max() <= 12, f"middle: square 0 {rgb(inner)}, square 1 {rgb(outer)} alike within 12")
    print("ALL OK" if not failed else f"{failed} FAILED")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    check() if "--check" in sys.argv[1:] else make()
