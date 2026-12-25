"""Download EOX Sentinel-2 cloudless 2016 overview tiles into data/sentinel."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen
import argparse
import io
import sys
import time
from PIL import Image

URL = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg"


def fetch(job):
    z, x, y, path, retries = job
    if path.exists() and path.stat().st_size > 0:
        return 0
    last = None
    for attempt in range(retries):
        try:
            req = Request(URL.format(z=z, x=x, y=y), headers={"User-Agent": "GeoLoom/1.0"})
            with urlopen(req, timeout=30) as res:
                data = res.read()
            with Image.open(io.BytesIO(data)) as im:
                im.verify()
            if data[:3] != b"\xff\xd8\xff":
                with Image.open(io.BytesIO(data)) as im:
                    rgba = im.convert("RGBA")
                    rgb = Image.new("RGB", rgba.size, (238, 242, 246))
                    rgb.paste(rgba, mask=rgba.getchannel("A"))
                    out = io.BytesIO()
                    rgb.save(out, "JPEG", quality=88)
                    data = out.getvalue()
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            return len(data)
        except Exception as exc:
            last = exc
            time.sleep(1 + attempt)
    raise RuntimeError(f"{z}/{x}/{y}: {last}")


def main():
    root = Path(__file__).resolve().parents[1] / "app" / "data" / "sentinel"
    parser = argparse.ArgumentParser()
    parser.add_argument("--max-zoom", type=int, default=6)
    parser.add_argument("--workers", type=int, default=24)
    parser.add_argument("--retries", type=int, default=4)
    args = parser.parse_args()
    jobs = []
    for z in range(args.max_zoom + 1):
        n = 2 ** z
        for x in range(n):
            for y in range(n):
                jobs.append((z, x, y, root / str(z) / str(x) / f"{y}.jpg", args.retries))
    total = 0
    errors = []
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(fetch, job) for job in jobs]
        for i, fut in enumerate(futures, 1):
            try:
                total += fut.result()
            except Exception as exc:
                errors.append(str(exc))
            if i % 256 == 0 or i == len(futures):
                print(f"{i}/{len(futures)} tiles, {total / 1048576:.1f} MiB, errors {len(errors)}, {time.time() - t0:.0f}s", flush=True)
    if errors:
        print("\n".join(errors[:20]), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
