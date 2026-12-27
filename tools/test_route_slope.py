"""App-built walking detours avoid steep DEM slopes when terrain data is available."""
import io
import json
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
    my = math.pi * (1 - 2 * gy / n)
    lat = math.degrees(math.atan(math.sinh(my)))
    return lon, lat


def height_at_px(ix, iy):
    d = math.hypot(ix - 128, iy - 128)
    return 1000.0 + 180.0 * max(0.0, 1.0 - d / 16.0)


def make_tile():
    img = Image.new('RGB', (TILE, TILE))
    px = img.load()
    for y in range(TILE):
        for x in range(TILE):
            h = height_at_px(x, y)
            v = max(0.0, h + 32768.0)
            r = int(v // 256) % 256
            g = int(v % 256)
            b = int((v - math.floor(v)) * 256) % 256
            px[x, y] = (r, g, b)
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    return buf.getvalue()


def decode_px(ix, iy):
    h = height_at_px(ix, iy)
    v = int(h + 32768.0)
    r = (v // 256) % 256
    g = v % 256
    return r * 256 + g + height_at_px(ix, iy) % 1 - 32768


def norm_xy(gx, gy):
    n = 2 ** Z * TILE
    x = gx % n
    y = max(0, min(n - 1, gy))
    return x, y


def sample_height(lon, lat):
    tx, ty = tile_xy(lon, lat)
    gx, gy = tx * TILE, ty * TILE
    px, py = gx - 0.5, gy - 0.5
    x0, y0 = math.floor(px), math.floor(py)
    fx, fy = px - x0, py - y0

    def at(ix, iy):
        ix = int(ix) % TILE
        iy = int(iy) % TILE
        h = height_at_px(ix, iy)
        v = h + 32768.0
        r = int(v // 256) % 256
        g = int(v % 256)
        b = int((v - math.floor(v)) * 256) % 256
        return r * 256 + g + b / 256.0 - 32768.0

    top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx
    bot = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx
    return top * (1 - fy) + bot * fy


def path_max_grade(coords):
    def line_dist(a, b):
        rad = math.pi / 180
        dlat = (b[1] - a[1]) * rad
        dlon = (b[0] - a[0]) * rad
        s = math.sin(dlat / 2) ** 2 + math.cos(a[1] * rad) * math.cos(b[1] * rad) * math.sin(dlon / 2) ** 2
        return 2 * 6371008.8 * math.asin(min(1, math.sqrt(s)))

    worst = 0.0
    total = 0.0
    for a, b in zip(coords, coords[1:]):
        dist = line_dist(a, b)
        if dist < 0.5:
            continue
        total += dist
        steps = max(1, int(dist / 5))
        prev = sample_height(*a)
        for k in range(1, steps + 1):
            t = k / steps
            lon = a[0] + (b[0] - a[0]) * t
            lat = a[1] + (b[1] - a[1]) * t
            h = sample_height(lon, lat)
            worst = max(worst, abs(h - prev) / (dist / steps))
            prev = h
    return worst, total


def run(pw, port):
    perf.mock_assets()
    original = perf.MOCK_DEM['p256']
    perf.MOCK_DEM['p256'] = make_tile()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    srv, _ = perf.start_server()
    try:
        url = f'http://127.0.0.1:{port}/index.html'
        ctx, page, errors = perf.open_page(
            browser, url, perf.Recorder(), library=[],
            layers={'space': False, 'terrain': False, 'contours': False, 'base': 'satellite'},
            options={'graphicsQuality': 'low', 'startup': 'don'}, viewport=(1280, 780))
        page.evaluate('atlasReady')
        page.set_default_timeout(12000)

        def no_route(route_obj):
            route_obj.fulfill(status=200, content_type='application/json',
                              headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps({'code': 'NoRoute'}))

        ctx.route('https://routing.openstreetmap.de/**', no_route)
        # Two points on opposite sides of a 180 m hill centered in the tile.
        lon0, lat0 = 37.6173, 55.7558
        tx, ty = tile_xy(lon0, lat0)
        base_x, base_y = math.floor(tx) * TILE, math.floor(ty) * TILE
        a = pixel_to_lonlat(base_x + 104, base_y + 128)
        b = pixel_to_lonlat(base_x + 152, base_y + 128)
        page.click('#route')
        page.evaluate('a => Route.addPoint(a)', list(a))
        page.evaluate('b => Route.addPoint(b)', list(b))
        page.wait_for_function("$('routeSummary').textContent.includes('мин') && !$('routeSave').disabled", timeout=12000)
        result = page.evaluate("""() => {
          const d=map.getSource('route')._data, fs=(d.geojson||d).features;
          return {walk:fs.every(f=>f.properties.walk), length:fs.reduce((n,f)=>n+f.geometry.coordinates.length,0),
            coords:fs.flatMap(f=>f.geometry.coordinates), hint:$('routeHint').textContent,
            legs:$('routeLegs').textContent};
        }""")
        assert result['walk'] and result['hint'], result
        assert result['length'] > 2, result
        straight_grade, straight_len = path_max_grade([list(a), list(b)])
        path_grade, path_len = path_max_grade(result['coords'])
        assert straight_grade > 0.25, straight_grade
        assert path_grade < straight_grade * 0.5, (straight_grade, path_grade, straight_len, path_len)
        assert path_grade <= 0.16, path_grade
        assert path_len > straight_len * 1.02, (straight_len, path_len)
        page.screenshot(path=str(perf.ROOT / 'artifacts' / 'route' / 'slope-detour.png'))
        assert not errors, errors
        ctx.close()
    finally:
        srv.shutdown()
        perf.MOCK_DEM['p256'] = original
        browser.close()
    print('route slope avoidance OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            run(pw, port)
        finally:
            srv.shutdown()
