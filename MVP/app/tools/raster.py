"""Build the local satellite pyramid from NASA Blue Marble, July 2004."""
from pathlib import Path
import math
import sys
from PIL import Image

# https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/july/world.200407.3x21600x10800.jpg
out = Path(__file__).resolve().parents[1] / "data" / "earth"
out.mkdir(exist_ok=True)
Image.MAX_IMAGE_PIXELS = 250_000_000
with Image.open(sys.argv[1]) as src:
    assert src.size == (21600, 10800), src.size
    src.load()
    for z in range(6):
        n = 2 ** z
        def row(i):
            return (0.5 - math.atan(math.sinh(math.pi * (1 - 2*i/n))) / math.pi) * src.height
        # Reproject latitude in narrow strips, resampling each row only once.
        for y in range(n):
            strip = Image.new("RGB", (512*n, 512))
            for j in range(64):
                box = (0, row(y+j/64), src.width, row(y+(j+1)/64))
                strip.paste(src.resize((512*n, 8), Image.Resampling.BILINEAR, box), (0, 8*j))
            for x in range(n):
                tile = strip.crop((x*512, 0, (x+1)*512, 512))
                tile.save(out / f"{z}-{x}-{y}.webp", quality=88, method=2)
        print(z, flush=True)
