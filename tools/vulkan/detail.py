"""Local GPU cache only. Do not distribute the generated data.
Esri, Maxar, Earthstar Geographics, and the GIS User Community.
Elevation: Mapzen and contributors (AWS Terrain Tiles).
"""
import math
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.error import URLError

import numpy as np
from PIL import Image

import scene

CACHE = scene.OUTPUT / "tiles"
SIZE = scene.SIZE
FACTOR = 4
FINE = SIZE * FACTOR


def cached(args):
    kind, col, row = args
    factor = 1 if kind == "dem" else FACTOR
    z = scene.Z if kind == "dem" else scene.Z + 2
    x, y = scene.X * factor + col, scene.Y * factor + row
    path = CACHE / f"{kind}-{z}-{x}-{y}.npy"
    if not path.exists():
        template = scene.DEM if kind == "dem" else scene.SAT.replace("{z}", str(z))
        for attempt in range(3):
            try:
                pixels = scene.tile(template, x, y)
                break
            except (URLError, TimeoutError):
                if attempt == 2:
                    raise
                time.sleep(2**attempt)
        tmp = path.with_suffix(".tmp.npy")
        np.save(tmp, pixels)
        tmp.replace(path)
    return col, row, np.load(path, allow_pickle=False)


def save(name, data):
    path = scene.OUTPUT / name
    tmp = path.with_suffix(".tmp")
    data.tofile(tmp)
    tmp.replace(path)


def elevation(pool):
    CACHE.mkdir(parents=True, exist_ok=True)
    heights = np.empty((SIZE, SIZE), np.float32)
    jobs = [("dem", c, r) for r in range(scene.SIDE) for c in range(scene.SIDE)]
    for c, r, pixels in pool.map(cached, jobs):
        rgb = pixels.astype(np.float32)
        h = rgb[..., 0]*256 + rgb[..., 1] + rgb[..., 2]/256 - 32768
        if not pixels[..., 3].all() or h.min() < -500 or h.max() > 9000:
            raise ValueError(f"Invalid elevation at {c},{r}")
        heights[r*256:(r+1)*256, c*256:(c+1)*256] = h
    # Match the scene.py grid at texel boundaries without decimating.
    padded = np.pad(heights, 1, mode="edge")
    grid = (padded[:-1, :-1] + padded[:-1, 1:] +
            padded[1:, :-1] + padded[1:, 1:]) * 0.25
    save("elev.f32", grid.astype("<f4"))
    print(f"{len(jobs)} DEM tiles, range {grid.min()} to {grid.max()} m", flush=True)


def local(lon, lat):
    x = (lon + 180) * scene.N / 360
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) * scene.N / 2
    return (x - scene.X) * FACTOR, (y - scene.Y) * FACTOR


def selected():
    # Coordinates in z13 tile units, y positive south. Use a local metric scale.
    cx, cy = local(scene.LON, scene.LAT)
    sx, sy = local(42.439, 43.355)
    km = math.tau * 6378.137 * math.cos(math.radians(scene.LAT)) / (scene.N * FACTOR)
    half = km / 2
    root = math.sqrt(2)
    for r in range(scene.SIDE * FACTOR):
        for c in range(scene.SIDE * FACTOR):
            x, y = c + 0.5, r + 0.5
            dx, dy = max(0, abs(x-cx)-0.5), max(0, abs(y-cy)-0.5)
            central = math.hypot(dx, dy) * km <= 16
            # Separating axes of the tile and the rotated 35 x 12 km rectangle.
            u, v = (sx-x)*km, (sy-y)*km
            corridor = (min(u, v) >= -6/root-half and max(u, v) <= 41/root+half
                        and -km <= u+v <= 35*root+km and abs(u-v) <= 6*root+km)
            if central or corridor:
                yield "sat", c, r


def imagery(pool):
    jobs = list(selected())
    print(f"{len(jobs)} Esri z13 tiles selected", flush=True)
    tiles = pool.map(cached, jobs)
    base = Image.frombytes("RGBA", (SIZE, SIZE), (scene.OUTPUT / "texture.rgba").read_bytes())
    rgba = np.array(base.resize((FINE, FINE), Image.Resampling.BILINEAR))
    for c, r, pixels in tiles:
        rgba[r*256:(r+1)*256, c*256:(c+1)*256] = pixels
    save("detail.rgba", rgba)
    print(f"Texture {FINE} x {FINE}, {rgba.nbytes} bytes")


if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=5) as pool:
        elevation(pool)
        imagery(pool)
