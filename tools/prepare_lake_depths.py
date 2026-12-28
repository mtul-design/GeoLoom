#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build compact point-tile bundles for the GLOBathy and 3D-LAKES depth layers.

Sources (not stored in the repository; pass paths explicitly):
  GLOBathy basic parameters (CC0, Figshare 13402070):
    https://doi.org/10.6084/m9.figshare.13402070
  GLOBathy_basic_parameters.zip -> GLOBathy_basic_parameters(ALL_LAKES).csv
  Fields used: Pour_long, Pour_lat, Dmax_use_m (suggested maximum-depth estimate, m).

  3D-LAKES v3 (CC BY 4.0, Zenodo 15869612):
    https://doi.org/10.5281/zenodo.15869612
  3D-LAKES-ST.csv -> Hylak_id, Pour_long, Pour_lat
  L1 A-E product.json -> elevation range of the L1 area-elevation curve
  (max(elevation) - min(elevation)); this is a derived depth span, not a 3D grid.

Build dependency (generation only): pip install mapbox-vector-tile
Run from the repository root:
  python tools/prepare_lake_depths.py --globathy-zip .../GLOBathy_basic_parameters.zip \
    --lakes3d-st .../3D-LAKES-ST.csv --l1-json ".../L1 A-E product.json" \
    --out app/data/lake-depth
"""
from __future__ import annotations

import argparse
import csv
import gzip
import io
import json
import math
import zipfile
from collections import defaultdict
from pathlib import Path

import mapbox_vector_tile as mvt

EXTENT = 65536          # MVT integer extent: ~38 m at z4
SAMPLE_EXTENT = 4096    # sampling grid matches the original 256 px tiles
CELLS_BY_ZOOM = (40, 32, 24, 20, 16)
MAX_DEPTH_M = 2500.0


def project(lon: float, lat: float) -> tuple[float, float]:
    lon = max(-180.0, min(180.0, lon))
    lat = max(-85.05112878, min(85.05112878, lat))
    x = (lon + 180.0) / 360.0
    s = math.sin(math.radians(lat))
    y = 0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)
    return x, y


def load_globathy(zip_path: Path) -> list[tuple[float, float, float]]:
    points = []
    with zipfile.ZipFile(zip_path) as zf:
        csv_name = next(n for n in zf.namelist() if n.endswith("GLOBathy_basic_parameters(ALL_LAKES).csv"))
        with zf.open(csv_name) as raw:
            rows = csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline=""))
            for row in rows:
                try:
                    lon = float(row["Pour_long"])
                    lat = float(row["Pour_lat"])
                    depth = float(row["Dmax_use_m"])
                except (KeyError, TypeError, ValueError):
                    continue
                if not (-180 <= lon <= 180 and -90 <= lat <= 90) or not (0 < depth < MAX_DEPTH_M):
                    continue
                x, y = project(lon, lat)
                points.append((x, y, depth))
    return points


def load_lakes3d(st_path: Path, l1_path: Path) -> list[tuple[float, float, float]]:
    coords = {}
    with open(st_path, encoding="utf-8-sig", newline="") as f:
        reader = csv.reader(f)
        next(reader, None)
        for row in reader:
            if len(row) < 3:
                continue
            try:
                coords[row[0]] = (float(row[1]), float(row[2]))
            except ValueError:
                continue
    curves = json.loads(Path(l1_path).read_text(encoding="utf-8"))
    points = []
    for lake_id, curve in curves.items():
        coord = coords.get(str(lake_id))
        if not coord:
            continue
        elevation = curve.get("Elevation (m)") or []
        if len(elevation) < 2:
            continue
        try:
            depth = max(elevation) - min(elevation)
        except (TypeError, ValueError):
            continue
        if not (0 < depth < MAX_DEPTH_M):
            continue
        lon, lat = coord
        if not (-180 <= lon <= 180 and -90 <= lat <= 90):
            continue
        x, y = project(lon, lat)
        points.append((x, y, depth))
    return points


def build_bundle(points, out_dir: Path, name: str, layer_name: str = "lakes") -> dict:
    tiles_index: dict[str, list[int]] = {}
    chunks: list[bytes] = []
    offset = 0
    total_features = 0
    depth_min = min(p[2] for p in points)
    depth_max = max(p[2] for p in points)
    for z, cell in enumerate(CELLS_BY_ZOOM):
        n = 1 << z
        inv = cell / (SAMPLE_EXTENT * n)
        cells: dict[tuple[int, int], tuple[float, float, float]] = {}
        for x, y, depth in points:
            key = (int(x / inv), int(y / inv))
            previous = cells.get(key)
            if previous is None or depth > previous[2]:
                cells[key] = (x, y, depth)
        tiles: dict[tuple[int, int], list] = defaultdict(list)
        for x, y, depth in cells.values():
            tx = min(n - 1, max(0, int(x * n)))
            ty = min(n - 1, max(0, int(y * n)))
            px = round((x * n - tx) * EXTENT)
            py = round((y * n - ty) * EXTENT)
            tiles[(tx, ty)].append({
                "geometry": {"type": "Point", "coordinates": (px, py)},
                "properties": {"d": round(depth, 2 if name == "3dlakes" else 1)},
            })
        for (tx, ty), features in sorted(tiles.items()):
            raw = mvt.encode(
                [{"name": layer_name, "features": features}],
                default_options={"y_coord_down": True, "extents": EXTENT},
            )
            packed = gzip.compress(raw, compresslevel=6, mtime=0)
            tiles_index[f"{z}/{tx}/{ty}"] = [offset, len(packed)]
            chunks.append(packed)
            offset += len(packed)
            total_features += len(features)
    out_dir.mkdir(parents=True, exist_ok=True)
    bin_name = f"{name}.bin"
    (out_dir / bin_name).write_bytes(b"".join(chunks))
    meta = {
        "name": name,
        "layer": layer_name,
        "bin": bin_name,
        "maxzoom": len(CELLS_BY_ZOOM) - 1,
        "gzip": True,
        "extent": EXTENT,
        "tileSize": 256,
        "features": total_features,
        "sourcePoints": len(points),
        "depthMin": round(depth_min, 2),
        "depthMax": round(depth_max, 2),
        "breaks": [2, 5, 10, 25, 50, 100, 300],
        "tiles": tiles_index,
    }
    (out_dir / f"{name}.json").write_text(
        json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
    return meta


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--globathy-zip", required=True, type=Path)
    parser.add_argument("--lakes3d-st", required=True, type=Path)
    parser.add_argument("--l1-json", required=True, type=Path)
    parser.add_argument("--out", default=Path("app/data/lake-depth"), type=Path)
    args = parser.parse_args()
    g_points = load_globathy(args.globathy_zip)
    d_points = load_lakes3d(args.lakes3d_st, args.l1_json)
    for name, points in (("globathy", g_points), ("3dlakes", d_points)):
        if not points:
            raise SystemExit(f"{name}: no valid points")
        meta = build_bundle(points, args.out, name)
        print(f"{name}: {meta['sourcePoints']} points -> {meta['features']} tile features, "
              f"{meta['depthMin']}–{meta['depthMax']} m, "
              f"{(args.out / meta['bin']).stat().st_size / 1048576:.2f} MiB")


if __name__ == "__main__":
    main()
