"""Restart Edge with the same isolated profile. No native HTTP cache or live traffic."""
import sys
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
import perf


class Tiles(perf.Recorder):
    def handle(self, route, request):
        url = request.url
        headers = {'Access-Control-Allow-Origin': '*', 'Cache-Control': 'max-age=3600'}
        if 'terrarium' in url:
            kind, data = 'dem', perf.MOCK_DEM['p256']
            headers.pop('Cache-Control')
            headers['Last-Modified'] = 'Fri, 17 Nov 2017 11:46:18 GMT'
        elif 'arcgisonline.com' in url or 'eox.at' in url:
            kind, data = 'image', perf.MOCK_DEM['jpg']
        elif 'shortbread_v1' in url:
            kind, data = 'osm', bytes([26, 5, 10, 1, 97, 120, 2])
        else:
            return super().handle(route, request)
        self.requests.append(dict(kind=kind))
        route.fulfill(status=200, body=data, headers=headers)


def run(pw, folder, base, iteration):
    ctx = pw.chromium.launch_persistent_context(folder, channel='msedge', headless=True,
                                               viewport={'width': 960, 'height': 540})
    rec = Tiles()
    if '--live' in sys.argv:
        from perf_slope import SlopeRecorder
        rec = SlopeRecorder()
        rec.live = True
    ctx.route('**/*', rec.handle)
    if not iteration:
        ctx.add_init_script(perf.seed_script(dict(base=base, satelliteMode='esri', terrain=True,
            contours=False, space=False, water=False, osmEnabled=False), options=dict(startup='last')) +
            "localStorage.geoView=JSON.stringify({center:[42.4343,43.324],zoom:11.2,pitch:0,bearing:0});")
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url, wait_until='domcontentloaded')
    page.evaluate(perf.async_ready_js)
    page.wait_for_function('map.loaded()', timeout=30000)
    loaded = page.evaluate('performance.now()')
    page.wait_for_timeout(450)
    page.evaluate('async()=>{await cacheQueue;rememberView()}')
    result = page.evaluate("""() => ({
      keys:JSON.parse(localStorage.getItem('geo.visibleTiles.v1'))?.keys||[],
      hits:perfStats.cache.restoredTiles||0, ram:perfStats.cache.nearbyHits||0,
      stored:cacheIndex.size,base:preferences.base,zoom:map.getZoom()
    })""")
    counts = {k:sum(('image' if r['kind']=='raster' else r['kind'])==k for r in rec.requests) for k in ('dem','image','osm')}
    print(base,iteration,round(loaded),counts,len(result['keys']),result['hits'],result['ram'],result['stored'],errors,flush=True)
    assert not errors and result['base']==base
    if iteration and '--baseline' not in sys.argv:
        assert result['hits'] and result['ram']
        assert any(k.startswith('dem:') for k in result['keys'])
        assert any(k.startswith('hd:' if base=='satellite' else 'osm:') for k in result['keys'])
        assert not any(k.startswith('osm:' if base=='satellite' else 'hd:') for k in result['keys'])
        page.evaluate('async()=>{await clearTileCache()}')
        assert page.evaluate("!localStorage.getItem('geo.visibleTiles.v1') && !nearbyTiles.used()")
    ctx.close()
    return counts


if __name__ == '__main__':
    if '--baseline' in sys.argv:
        perf.APP = perf.ROOT / 'GeoLoom' / 'app'
    perf.mock_assets()
    server, port = perf.start_server()
    url = f'http://127.0.0.1:{port}/index.html'
    with sync_playwright() as pw:
        for base in (('satellite',) if '--live' in sys.argv else ('satellite','osm')):
            with TemporaryDirectory() as profile:
                first = run(pw,profile,base,0)
                second = run(pw,profile,base,1)
                if '--baseline' in sys.argv:
                    continue
                for k in ('dem','image' if base=='satellite' else 'osm'):
                    assert second[k] < first[k], (first,second)
    server.shutdown()
