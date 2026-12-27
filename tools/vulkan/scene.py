"""Build the local terrain benchmark cache. Never distribute the resulting files.

Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community.
Elevation: Mapzen and contributors (AWS Terrain Tiles).
"""
import io
import math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image

OUTPUT = Path(__file__).resolve().parents[2] / "artifacts" / "vulkan"
DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
SAT = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
LON, LAT, Z = 42.45, 43.35, 11
N = 2**Z
SIDE = 8
SIZE = SIDE * 256
GRID = SIZE // 4 + 1
X = round((LON + 180) * N / 360) - SIDE//2
Y = round((1 - math.asinh(math.tan(math.radians(LAT))) / math.pi) * N / 2) - SIDE//2
VERTEX = np.dtype([("meters", "<f4"), ("rgba", "u1", (4,))])


def tile(template, x, y):
    url = template.format(x=x, y=y, z=Z)
    with urlopen(Request(url, headers={"User-Agent": "GeoLoom/1.0.7"}), timeout=30) as response:
        payload = response.read(2**20)
    with Image.open(io.BytesIO(payload)) as image:
        if image.size != (256, 256) or len(payload) >= 2**20:
            raise ValueError(f"Unexpected tile from {url}")
        return np.asarray(image.convert("RGBA"))


def load(index):
    row, col = divmod(index, SIDE)
    x, y = X + col, Y + row
    dem = tile(DEM, x, y).astype(np.float32)
    meters = dem[..., 0] * 256 + dem[..., 1] + dem[..., 2] / 256 - 32768
    if not np.all(dem[..., 3]) or meters.min() < -500 or meters.max() > 9000:
        raise ValueError(f"Invalid Terrarium data at {x},{y}")
    return row, col, meters, tile(SAT, x, y)


def main():
    heights = np.empty((SIZE, SIZE), np.float32)
    texture = np.empty((SIZE, SIZE, 4), np.uint8)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for row, col, meters, rgba in pool.map(load, range(SIDE**2)):
            region = np.s_[row*256:(row+1)*256, col*256:(col+1)*256]
            heights[region], texture[region] = meters, rgba

    # Mesh UVs are on pixel boundaries, clamped to the outermost texel centers.
    # Average adjacent texels at each grid point as in a bilinear texture lookup.
    edge = np.arange(GRID) * 4
    left, right = np.maximum(edge-1, 0), np.minimum(edge, SIZE-1)

    def sample(data):
        return sum(data[np.ix_(r, c)].astype(np.float32)
                   for r in (left, right) for c in (left, right)) / 4

    vertices = np.empty((GRID, GRID), VERTEX)
    vertices["meters"] = sample(heights)
    vertices["rgba"] = np.rint(sample(texture))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for name, array in (("texture.rgba", texture), ("scene.bin", vertices)):
        target = OUTPUT / name
        tmp = target.with_suffix(".tmp")
        array.tofile(tmp)
        tmp.replace(target)
    scale = math.tau * 6378137 * math.cos(math.radians(LAT)) / (N * 256)
    print(f"NW tile {Z}/{X}/{Y}, {scale:.3f} m/texel, {4*scale:.3f} m/grid step")
    print(f"Elevation {vertices['meters'].min():.2f} to {vertices['meters'].max():.2f} m")


if __name__ == "__main__":
    main()
