# -*- coding: utf-8 -*-
"""Build app/data/airports.json from the public-domain OurAirports CSV.

Run from the repository root: python tools/prepare_airports.py
Only airports with scheduled service or an IATA code are kept so the bundled
points stay useful and compact. Source: https://ourairports.com/data/
"""
from __future__ import annotations

import csv
import io
import json
import time
import urllib.request
from pathlib import Path

SOURCE = "https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv"
OUT = Path(__file__).resolve().parents[1] / "app" / "data" / "airports.json"


def download() -> bytes:
    last = None
    for attempt in range(4):
        try:
            req = urllib.request.Request(SOURCE, headers={"User-Agent": "GeoLoom/1.0 airports-data"})
            with urllib.request.urlopen(req, timeout=60) as res:
                return res.read()
        except Exception as error:  # retry transient network failures
            last = error
            time.sleep(2 + attempt * 2)
    raise SystemExit(f"OurAirports download failed: {last}")


def build(raw: bytes) -> dict:
    features = []
    for row in csv.DictReader(io.StringIO(raw.decode("utf-8"))):
        scheduled = row.get("scheduled_service") == "yes"
        iata = row.get("iata_code", "").strip()
        if not (scheduled or iata):
            continue
        try:
            lat = round(float(row["latitude_deg"]), 5)
            lon = round(float(row["longitude_deg"]), 5)
        except (KeyError, TypeError, ValueError):
            continue
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": {
                "name": row.get("name", ""),
                "iata": iata,
                "icao": row.get("ident", ""),
                "city": row.get("municipality", ""),
                "type": row.get("type", "").replace("_airport", ""),
            },
        })
    return {"type": "FeatureCollection", "features": features}


def main() -> None:
    data = build(download())
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"airports: {len(data['features'])} features, {OUT.stat().st_size} bytes -> {OUT}")


if __name__ == "__main__":
    main()
