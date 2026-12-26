"""Packs the CC0 textures from ambientCG into the small files the game loads (public/textures).

Download these into data/raw/textures and unpack each into a folder of its own name:
  https://ambientcg.com/get?file=PavingStones150_2K-JPG.zip
  https://ambientcg.com/get?file=RoofingTiles014B_1K-JPG.zip
  https://ambientcg.com/get?file=Plaster001_1K-JPG.zip
  https://ambientcg.com/get?file=Asphalt031_1K-JPG.zip

<name>.jpg: red and green hold the slope of the surface, blue its brightness relative to the average (0.5 = average).
cobble-color.jpg: colour of the stones, half desaturated, average brightness 0.22.
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "data/raw/textures", ROOT / "public/textures"
WEIGHTS = np.array([0.2126, 0.7152, 0.0722])


def read(asset: str, kind: str) -> np.ndarray:
    return np.asarray(Image.open(RAW / asset / f"{asset}_{kind}.jpg").convert("RGB"), dtype=np.float64) / 255


def linear(c: np.ndarray) -> np.ndarray:
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c: np.ndarray) -> np.ndarray:
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def save(name: str, c: np.ndarray, quality: int) -> None:
    path = OUT / name
    Image.fromarray(np.uint8(np.clip(c, 0, 1) * 255 + 0.5)).save(path, quality=quality, subsampling=0, optimize=True)
    print(f"{name}: {path.stat().st_size / 1e6:.2f} MB")


def pack(name: str, asset: str, brightness: np.ndarray, quality: int = 80) -> None:
    normal = read(asset, "NormalGL")
    save(name, np.dstack([normal[..., 0], normal[..., 1], brightness / brightness.mean() * 0.5]), quality)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    stone = linear(read("PavingStones150_2K-JPG", "Color"))
    light = stone @ WEIGHTS
    stone = (stone * 0.5 + light[..., None] * 0.5) * read("PavingStones150_2K-JPG", "AmbientOcclusion")
    save("cobble-color.jpg", srgb(stone * 0.22 / (stone @ WEIGHTS).mean()), 78)
    pack("cobble.jpg", "PavingStones150_2K-JPG", read("PavingStones150_2K-JPG", "Displacement")[..., 0], 75)
    tile = linear(read("RoofingTiles014B_1K-JPG", "Color")) @ WEIGHTS
    pack("tiles.jpg", "RoofingTiles014B_1K-JPG", tile * read("RoofingTiles014B_1K-JPG", "AmbientOcclusion")[..., 0])
    pack("plaster.jpg", "Plaster001_1K-JPG", read("Plaster001_1K-JPG", "Displacement")[..., 0])
    pack("asphalt.jpg", "Asphalt031_1K-JPG", linear(read("Asphalt031_1K-JPG", "Color")) @ WEIGHTS)


if __name__ == "__main__":
    main()
