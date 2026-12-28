#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Self-check for generated local lake-depth MVT bundles (no network)."""
import gzip
import json
from pathlib import Path

import mapbox_vector_tile as mvt

BASE = Path(__file__).resolve().parents[1] / "app" / "data" / "lake-depth"


def main():
    for name, min_tiles in (("globathy", 150), ("3dlakes", 120)):
        meta = json.loads((BASE / f"{name}.json").read_text(encoding="utf-8"))
        blob = (BASE / meta["bin"]).read_bytes()
        assert meta["maxzoom"] == 4 and meta["gzip"] and meta["extent"] == 65536, meta
        assert len(meta["tiles"]) >= min_tiles, (name, len(meta["tiles"]))
        for key, location in list(meta["tiles"].items())[:24]:
            z, x, y = map(int, key.split("/"))
            assert 0 <= x < (1 << z) and 0 <= y < (1 << z), key
            offset, length = location
            assert 0 <= offset and length > 0 and offset + length <= len(blob), (name, key)
            raw = gzip.decompress(blob[offset:offset + length])
            decoded = mvt.decode(raw, default_options={"y_coord_down": True})
            features = decoded["lakes"]["features"]
            assert features, (name, key)
            for feature in features:
                px, py = feature["geometry"]["coordinates"]
                assert 0 <= px <= meta["extent"] and 0 <= py <= meta["extent"], (name, key, px, py)
                assert 0 <= float(feature["properties"]["d"]) < 2500, (name, key, feature["properties"])
        print(f"{name}: {len(meta['tiles'])} tiles, {meta['features']} features OK")
    print("lake bundles OK")


if __name__ == "__main__":
    main()
