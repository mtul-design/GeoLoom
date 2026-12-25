"""Build the Icy Bay numeric elevation grid from two Copernicus GLO-90 COGs.
Run with the directory containing the N59 and N60 W142 source files.
https://registry.opendata.aws/copernicus-dem/
"""
from pathlib import Path
import sys
import cv2
import numpy as np

def band(lat):
    name = f"Copernicus_DSM_COG_30_N{lat}_00_W142_00_DEM.tif"
    dem = cv2.imread(str(Path(sys.argv[1]) / name), cv2.IMREAD_UNCHANGED)
    assert dem.shape == (1200, 600 if lat == 60 else 800)
    return dem

# Grid posts are spaced at 1/1200 degree latitude. GLO-90 changes
# longitude spacing at 60 N. Interpolate both bands onto the same grid.
north = band(60)[-360:]
south = band(59)[:241]
lon = np.arange(800) * 600 / 800
grid = np.vstack(([np.interp(lon, np.arange(600), row) for row in north], south))
assert np.isfinite(grid).all() and grid.min() >= -100 and grid.max() < 5000
np.rint(grid).astype('<i2').tofile(Path(__file__).resolve().parents[1] / 'app' / 'data' / 'icy-bay.bin')
