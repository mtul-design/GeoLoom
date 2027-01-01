"""Verify that a wet tile outside the viewport cannot keep a stationary map awake."""
from playwright.sync_api import sync_playwright
import perf


class Coast(perf.Recorder):
    unavailable = False

    def handle(self, route, request):
        if 'vector.openstreetmap.org/shortbread' in request.url:
            if self.unavailable:
                route.fulfill(status=503, headers={'Access-Control-Allow-Origin': '*'})
                return
            # MVT ocean layer, 3/128 of the tile along the north edge (extent 128).
            geom = bytes([9, 0, 0, 26, 128, 2, 0, 0, 6, 255, 1, 0, 15])
            feature = bytes([24, 3, 34, len(geom)]) + geom
            layer = b'\x0a\x05ocean' + bytes([18, len(feature)]) + feature + bytes([40, 128, 1, 120, 2])
            route.fulfill(status=200, body=bytes([26, len(layer)]) + layer,
                          headers={'Access-Control-Allow-Origin': '*'})
        else:
            super().handle(route, request)


def run(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11'])
    coast = Coast()
    ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
        coast, layers=dict(base='satellite', terrain=True, oceanSurface=True, oceanOpacity=70,
                             space=False, cloudMode='off', contours=False), viewport=(640, 320))
    perf.wait_ready_idle(page)
    page.evaluate("""() => {
      window.waterFrames=0;
      map.on('render',()=>waterFrames++);
      window.gotoRow=y=>{
        const ll=new maplibregl.MercatorCoordinate(0.5005,0.5+y/1024).toLngLat();
        map.jumpTo({center:ll, zoom:10, pitch:0, bearing:0});
      };
      gotoRow(.01);
    }""")
    page.wait_for_function('terrainActive && demReady && map.areTilesLoaded()')

    def count(y):
        page.evaluate('y=>gotoRow(y)', y)
        page.wait_for_timeout(2200)
        page.evaluate('waterFrames=0')
        page.wait_for_timeout(1300)
        return page.evaluate('waterFrames')

    counts = [count(y) for y in (.01, .5, .01)]
    print('visible, offscreen, visible:', counts, errors, flush=True)
    assert not errors, errors
    assert counts[0] >= 3 and counts[2] >= 3, counts
    assert counts[1] <= 2, counts
    # Move far enough to leave the last wet mask behind. Recover without
    # requiring an unrelated camera event or a continuous animation.
    coast.unavailable = True
    page.evaluate('gotoRow(40.01)')
    page.wait_for_timeout(2700)
    coast.unavailable = False
    page.wait_for_timeout(4000)
    page.evaluate('waterFrames=0')
    page.wait_for_timeout(1300)
    assert page.evaluate('waterFrames') >= 3, 'Visible waves did not restart after HTTP 503'
    assert not errors, errors
    ctx.close()
    browser.close()


if __name__ == '__main__':
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, port)
    finally:
        server.shutdown()
