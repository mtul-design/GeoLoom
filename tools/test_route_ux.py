"""Route apply button, on-line distance labels with zoom LOD and request caching."""
import json
import math
import perf
from playwright.sync_api import sync_playwright


def haversine(a, b):
    lat1, lon1, lat2, lon2 = map(math.radians, [a[1], a[0], b[1], b[0]])
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371008.8 * math.asin(math.sqrt(h))


def run(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    reqs = []
    try:
        url = f'http://127.0.0.1:{port}/index.html'
        ctx, page, errors = perf.open_page(browser, url, perf.Recorder(), library=[],
                                           layers={'space': False, 'terrain': False, 'contours': False})
        # Route mock is installed on the page context directly.
        def handler(route, request):
            reqs.append(request.url)
            assert 'routed-car' in request.url, request.url
            pts = request.url.split('/route/v1/driving/')[1].split('?')[0].split(';')
            pts = [[float(v) for v in p.split(',')] for p in pts]
            coords = []
            legs = []
            for a, b in zip(pts, pts[1:]):
                mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
                coords.extend([a, mid])
                d = haversine(a, mid) + haversine(mid, b)
                legs.append({'distance': d, 'duration': d / 12})
            coords.append(pts[-1])
            total = sum(l['distance'] for l in legs) * 1.15  # provider distance differs from geometry
            body = {'code': 'Ok', 'routes': [{
                'geometry': {'type': 'LineString', 'coordinates': coords},
                'distance': total, 'duration': total / 12, 'legs': legs}]}
            route.fulfill(status=200, content_type='application/json',
                          headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(body))

        page.route('https://routing.openstreetmap.de/**', handler)
        ev = page.evaluate
        ev('atlasReady')
        ev("map.jumpTo({center:[40,50],zoom:13,pitch:0,bearing:0}); 0")
        page.click('#route')
        assert page.locator('#routePanel').is_visible()
        assert page.locator('#routeApply').is_disabled()
        # Two points + immediate Apply: the pending debounce is replaced by one request.
        page.mouse.click(480, 380)
        assert page.locator('#routeApply').is_disabled()
        page.mouse.click(760, 400)
        page.wait_for_function("!$('routeApply').disabled")
        page.click('#routeApply')
        page.wait_for_function("$('routeSummary').textContent.includes('мин') && !$('routeSave').disabled", timeout=8000)
        assert len(reqs) == 1 and 'steps=false' in reqs[0] and '&alternatives=false' in reqs[0], reqs
        ev("map.jumpTo({center:[40,50],zoom:14,pitch:0,bearing:0}); 0")
        page.wait_for_function("document.querySelectorAll('.routeLabel.total').length===1")
        labels = ev("""() => ({
          total:[...document.querySelectorAll('.routeLabel.total')].map(e=>e.textContent),
          legs:[...document.querySelectorAll('.routeLabel.leg')].map(e=>e.textContent),
          segs:[...document.querySelectorAll('.routeLabel.segment')].map(e=>e.textContent),
          progress:[...document.querySelectorAll('.routeLabel.progress')].map(e=>e.textContent)});""")
        assert len(labels['total']) == 1 and 'км' in labels['total'][0] and 'мин' in labels['total'][0], labels
        assert len(labels['progress']) >= 1
        assert labels['total'][0] == ev("$('routeSummary').textContent")
        assert ev('''()=>{
          const rects=[...document.querySelectorAll('.routeLabel:not([hidden])')].map(e=>e.getBoundingClientRect());
          return rects.every((a,i)=>rects.slice(i+1).every(b=>a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top))
        }'''), labels
        # Marker classes must survive className updates: pills stay compact and anchored to the line.
        geom = ev("""()=>{const el=document.querySelector('.routeLabel.total'),r=el.getBoundingClientRect(),c=getComputedStyle(el);return {pos:c.position,w:r.width,h:r.height,cls:el.className}}""")
        assert geom['pos'] == 'absolute' and 20 < geom['w'] < 360 and geom['h'] < 40 and 'maplibregl-marker' in geom['cls'], geom
        # Zoom out: only the general total distance remains.
        ev("map.jumpTo({center:[40,50],zoom:8,pitch:0,bearing:0}); 0")
        page.wait_for_function("document.querySelectorAll('.routeLabel.total').length===1 && document.querySelectorAll('.routeLabel.progress,.routeLabel.leg,.routeLabel.segment').length===0")
        low = ev("document.querySelector('.routeLabel.total').textContent")
        assert 'км' in low and 'мин' not in low, low
        # Third waypoint: two legs and detailed leg labels at mid zoom.
        page.click('#routeAddPoint')
        page.mouse.click(620, 330)
        page.wait_for_function("document.querySelectorAll('.routeLeg').length===2 && $('routeSummary').textContent.includes('мин') && !$('routeSave').disabled", timeout=8000)
        assert len(reqs) == 2 and reqs[1].count(';') == 2 and 'steps=false' in reqs[1], reqs
        ev("map.jumpTo({center:[40,50],zoom:11,pitch:0,bearing:0}); 0")
        page.wait_for_function("document.querySelectorAll('.routeLabel.leg').length===2")
        leg_texts = ev("[...document.querySelectorAll('.routeLabel.leg')].map(e=>e.textContent)")
        assert all('Участок' in t and 'км' in t for t in leg_texts), leg_texts
        # Apply on an already built route just refits without extra network.
        before = len(reqs)
        page.evaluate("map.jumpTo({center:[30,45],zoom:5}); 0")
        page.click('#routeApply')
        page.wait_for_function("map.getZoom()>7")
        page.wait_for_timeout(300)
        assert len(reqs) == before, reqs
        assert page.evaluate("document.querySelectorAll('.routeLabel').length>0")
        assert not errors, errors
        ctx.close()
    finally:
        browser.close()
    print('route UX OK')


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, port)
    finally:
        srv.shutdown()
