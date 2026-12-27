"""Off-road routing prefers valleys and avoids gentle hilltops even when straight slope is allowed."""
import io
import math
from PIL import Image
from playwright.sync_api import sync_playwright

import perf

Z = 12
TILE = 256


def tile_xy(lon, lat, z=Z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    lat_r = math.radians(max(-85.05112878, min(85.05112878, lat)))
    y = (1 - math.log(math.tan(lat_r) + 1 / math.cos(lat_r)) / math.pi) / 2 * n
    return x, y


def pixel_to_lonlat(gx, gy, z=Z):
    n = 2 ** z * TILE
    lon = gx / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * gy / n))))
    return lon, lat


def height_px(x, y):
    return 1000.0 + 45.0 * math.exp(-((x - 128) ** 2 + (y - 128) ** 2) / (2 * 26.0 ** 2))


def make_tile():
    img = Image.new('RGB', (TILE, TILE))
    px = img.load()
    for y in range(TILE):
        for x in range(TILE):
            h = height_px(x, y)
            v = h + 32768.0
            px[x, y] = (int(v // 256) % 256, int(v % 256), int((v - math.floor(v)) * 256) % 256)
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    return buf.getvalue()


def sample_h(lon, lat):
    tx, ty = tile_xy(lon, lat)
    px, py = tx * TILE - 0.5, ty * TILE - 0.5
    x0, y0 = math.floor(px), math.floor(py)
    fx, fy = px - x0, py - y0

    def at(ix, iy):
        ix = int(ix) % TILE
        iy = int(iy) % TILE
        h = height_px(ix, iy)
        v = h + 32768.0
        return int(v // 256) % 256 * 256 + int(v % 256) + (int((v - math.floor(v)) * 256) % 256) / 256.0 - 32768.0

    return ((at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy)
            + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy)


def path_stats(coords):
    def dist(a, b):
        rad = math.pi / 180
        dlat = (b[1] - a[1]) * rad
        dlon = (b[0] - a[0]) * rad
        s = math.sin(dlat / 2) ** 2 + math.cos(a[1] * rad) * math.cos(b[1] * rad) * math.sin(dlon / 2) ** 2
        return 2 * 6371008.8 * math.asin(min(1, math.sqrt(s)))

    worst = total = 0.0
    max_h = -1e9
    for i, p in enumerate(coords):
        max_h = max(max_h, sample_h(*p))
        if not i:
            continue
        a, b = coords[i - 1], p
        d = dist(a, b)
        if d < 0.2:
            continue
        total += d
        steps = max(1, int(d / 5))
        prev = sample_h(*a)
        for k in range(1, steps + 1):
            t = k / steps
            h = sample_h(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
            worst = max(worst, abs(h - prev) / (d / steps))
            max_h = max(max_h, h)
            prev = h
    return worst, total, max_h


def run(pw, port):
    perf.mock_assets()
    original = perf.MOCK_DEM['p256']
    perf.MOCK_DEM['p256'] = make_tile()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    srv, _ = perf.start_server()
    try:
        ctx, page, errors = perf.open_page(
            browser, f'http://127.0.0.1:{port}/index.html', perf.Recorder(), library=[],
            layers={'space': False, 'terrain': False, 'contours': False, 'base': 'satellite'},
            options={'graphicsQuality': 'low', 'startup': 'don'}, viewport=(1280, 780))
        page.evaluate('atlasReady')
        page.set_default_timeout(12000)
        tx, ty = tile_xy(37.6173, 55.7558)
        bx, by = math.floor(tx) * TILE, math.floor(ty) * TILE
        a = pixel_to_lonlat(bx + 76, by + 128)
        b = pixel_to_lonlat(bx + 180, by + 128)
        page.click('#route')
        page.click('[data-route-profile="offroad"]')
        page.evaluate('a => Route.addPoint(a)', list(a))
        page.evaluate('b => Route.addPoint(b)', list(b))
        page.wait_for_function("$('routeSummary').textContent.includes('мин') && !$('routeSave').disabled", timeout=12000)
        data = page.evaluate("""() => {
          const d=map.getSource('route')._data, fs=(d.geojson||d).features;
          return {coords:fs.flatMap(f=>f.geometry.coordinates),hint:$('routeHint').textContent};
        }""")
        assert 'долин' in data['hint'], data['hint']
        assert len(data['coords']) > 2, len(data['coords'])
        straight_grade, straight_len, straight_max = path_stats([list(a), list(b)])
        path_grade, path_len, path_max = path_stats(data['coords'])
        assert straight_grade < 0.10, straight_grade
        # The gentle hill would be allowed by slope limit, but valley preference goes around it.
        assert path_max < straight_max - 5, (straight_max, path_max)
        assert path_len > straight_len * 1.03, (straight_len, path_len)
        assert path_grade <= 0.16, path_grade
        page.screenshot(path=str(perf.ROOT / 'artifacts' / 'route' / 'valley-detour.png'))
        assert not errors, errors
        ctx.close()
    finally:
        srv.shutdown()
        perf.MOCK_DEM['p256'] = original
        browser.close()
    print('route valley preference OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            run(pw, port)
        finally:
            srv.shutdown()
