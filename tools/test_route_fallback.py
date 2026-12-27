"""Walking fallback and dashed walking segments for car, bike and transit routes."""
import json
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright

import perf
from test_route import encode_coords


def parse_osrm_points(url):
    part = url.split('?')[0].split('/route/v1/driving/')[1]
    return [[float(v) for v in p.split(',')] for p in part.split(';')]


def osrm_ok(route_obj, pts):
    coords = []
    for i, p in enumerate(pts):
        if i:
            prev = pts[i - 1]
            coords.append([(prev[0] + p[0]) / 2, (prev[1] + p[1]) / 2])
        coords.append(p)
    legs = [{'distance': 1000.0, 'duration': 600.0} for _ in range(len(pts) - 1)]
    body = {'code': 'Ok', 'routes': [{
        'geometry': {'type': 'LineString', 'coordinates': coords},
        'distance': sum(l['distance'] for l in legs),
        'duration': sum(l['duration'] for l in legs), 'legs': legs}],
        'waypoints': [{'location': p} for p in pts]}
    route_obj.fulfill(status=200, content_type='application/json',
                      headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(body))


def no_route(route_obj):
    route_obj.fulfill(status=200, content_type='application/json',
                      headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps({'code': 'NoRoute'}))


def transit_ok(route_obj, start, end):
    a, b = [start[1], start[0]], [end[1], end[0]]
    mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    body = {'itineraries': [{'duration': 900, 'legs': [
        {'mode': 'WALK', 'duration': 300, 'legGeometry': {'points': encode_coords([a, mid]), 'precision': 6}},
        {'mode': 'BUS', 'duration': 600, 'legGeometry': {'points': encode_coords([mid, b]), 'precision': 6}}]}],
        'direct': []}
    route_obj.fulfill(status=200, content_type='application/json',
                      headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(body))


def route_state(page):
    return page.evaluate("""() => {
      const d=map.getSource('route')._data, fs=(d.geojson||d).features;
      return {
        features: fs.map(f=>({walk:!!f.properties.walk, points:f.geometry.coordinates.length})),
        legs: [...document.querySelectorAll('.routeLeg')].map(e=>e.textContent),
        hint: $('routeHint').textContent,
        summary: $('routeSummary').textContent,
        dash: map.getPaintProperty('route-line-walk','line-dasharray'),
        walkCap: map.getLayoutProperty('route-line-walk','line-cap'),
        haloWalkLayer: !!map.getLayer('route-halo-walk'),
        lineFilter: map.getLayer('route-line').filter,
        walkFilter: map.getLayer('route-line-walk').filter
      };
    }""")


def run(pw, port):
    perf.mock_assets()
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
        reqs = []
        flags = {'mode': 'car_fail', 'car_pairs': 0, 'transit_calls': 0}

        def osrm_handler(route_obj):
            request_url = route_obj.request.url
            reqs.append(request_url)
            pts = parse_osrm_points(request_url)
            foot = '/routed-foot/' in request_url
            bike = '/routed-bike/' in request_url
            mode = flags['mode']
            if foot:
                if mode == 'foot_fail':
                    no_route(route_obj)
                    return
                if mode == 'foot_offset':
                    a, b = pts[0], pts[-1]
                    c1 = [a[0] + (b[0] - a[0]) * .2, a[1] + (b[1] - a[1]) * .2]
                    c2 = [a[0] + (b[0] - a[0]) * .8, a[1] + (b[1] - a[1]) * .8]
                    body = {'code': 'Ok', 'routes': [{
                        'geometry': {'type': 'LineString', 'coordinates': [c1, c2]},
                        'distance': 1000.0, 'duration': 600.0,
                        'legs': [{'distance': 1000.0, 'duration': 600.0}]}],
                        'waypoints': [{'location': p} for p in pts]}
                    route_obj.fulfill(status=200, content_type='application/json',
                                      headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(body))
                    return
                osrm_ok(route_obj, pts)
                return
            if mode == 'car_fail' and not bike:
                no_route(route_obj)
                return
            if mode == 'bike_fail' and bike:
                no_route(route_obj)
                return
            if mode == 'mixed' and not bike:
                if len(pts) >= 3:
                    no_route(route_obj)
                else:
                    flags['car_pairs'] += 1
                    if flags['car_pairs'] == 1:
                        osrm_ok(route_obj, pts)
                    else:
                        no_route(route_obj)
                return
            osrm_ok(route_obj, pts)

        def transit_handler(route_obj):
            request_url = route_obj.request.url
            reqs.append(request_url)
            q = parse_qs(urlparse(request_url).query)
            start = [float(v) for v in q['fromPlace'][0].split(',')]
            end = [float(v) for v in q['toPlace'][0].split(',')]
            flags['transit_calls'] += 1
            if flags['mode'] == 'transit_mixed' and flags['transit_calls'] >= 3:
                route_obj.fulfill(status=200, content_type='application/json',
                                  headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps({'itineraries': [], 'direct': []}))
                return
            transit_ok(route_obj, start, end)

        ctx.route('https://routing.openstreetmap.de/**', osrm_handler)
        ctx.route('https://api.transitous.org/**', transit_handler)
        page.evaluate('map.jumpTo({center:[37.6173,55.7558],zoom:13,pitch:0,bearing:0})')
        page.wait_for_timeout(400)
        page.click('#route')
        page.mouse.click(560, 380)
        page.mouse.click(740, 430)
        page.wait_for_function("$('routeSummary').textContent.includes('мин')", timeout=10000)

        # Car leg has no route -> walking fallback, dashed line, hint and leg label.
        st = route_state(page)
        assert st['features'] and all(f['walk'] for f in st['features']), st
        assert st['dash'] == [1.4, 1.6] and st['walkCap'] == 'butt' and not st['haloWalkLayer'], st
        assert 'пешком' in st['hint'] and 'пунктиром' in st['hint'], st
        assert st['legs'] and 'пешком' in st['legs'][0], st
        assert any('/routed-car/' in u for u in reqs) and any('/routed-foot/' in u for u in reqs), reqs

        # Bike leg has no route -> walking fallback too.
        page.click('#routeClear')
        page.locator('[data-route-profile="bike"]').click()
        flags.update(mode='bike_fail', car_pairs=0)
        page.mouse.click(560, 380)
        page.mouse.click(740, 430)
        page.wait_for_function("$('routeSummary').textContent.includes('мин')", timeout=10000)
        st = route_state(page)
        assert all(f['walk'] for f in st['features']), st
        assert any('/routed-bike/' in u for u in reqs) and '/routed-foot/' in reqs[-1], reqs[-3:]

        # Car multi-point: whole route fails, first pair stays car, second pair walks.
        page.click('#routeClear')
        page.locator('[data-route-profile="car"]').click()
        flags.update(mode='mixed', car_pairs=0)
        page.mouse.click(560, 380)
        page.mouse.click(740, 430)
        page.wait_for_function("$('routeSummary').textContent.includes('мин')", timeout=10000)
        flags['car_pairs'] = 0
        page.click('#routeAddPoint')
        page.mouse.click(640, 350)
        page.wait_for_function("document.querySelectorAll('.routeLeg').length===2 && $('routeSummary').textContent.includes('мин')", timeout=10000)
        st = route_state(page)
        assert [f['walk'] for f in st['features']] == [False, True], st
        assert 'пешком' in st['legs'][1] and 'пешком' not in st['legs'][0], st
        assert 'пунктиром' in st['hint'], st

        # Transit: first pair has WALK + BUS, second pair has no transit -> walk fallback.
        page.click('#routeClear')
        page.locator('[data-route-profile="transit"]').click()
        flags.update(mode='transit_mixed', transit_calls=0)
        page.mouse.click(560, 380)
        page.mouse.click(740, 430)
        page.wait_for_function("$('routeSummary').textContent.includes('мин')", timeout=10000)
        page.click('#routeAddPoint')
        page.mouse.click(640, 350)
        page.wait_for_function("document.querySelectorAll('.routeLeg').length===2 && $('routeSummary').textContent.includes('мин')", timeout=10000)
        st = route_state(page)
        walks = [f['walk'] for f in st['features']]
        assert walks.count(True) >= 2 and walks.count(False) >= 1 and walks[-1] is True, st
        assert 'с пешими участками' in st['legs'][0] and 'пешком' in st['legs'][1], st
        assert 'пунктиром' in st['hint'], st
        assert any('api.transitous.org' in u for u in reqs) and '/routed-foot/' in reqs[-1], reqs[-4:]

        # Pure foot profile: the whole route is dashed walking.
        page.click('#routeClear')
        page.locator('[data-route-profile="foot"]').click()
        flags.update(mode='foot_ok')
        page.mouse.click(560, 380)
        page.mouse.click(740, 430)
        page.wait_for_function("$('routeSummary').textContent.includes('мин')", timeout=10000)
        st = route_state(page)
        assert all(f['walk'] for f in st['features']), st
        assert st['hint'] == '', st
        assert '/routed-foot/' in reqs[-1], reqs[-1]
        page.screenshot(path=str(perf.ROOT / 'artifacts' / 'route' / 'foot-dashed-dark.png'))

        # Foot routing fails completely: direct straight line to the point (still walking/dashed).
        page.click('#routeClear')
        flags.update(mode='foot_fail')
        page.mouse.click(560, 380)
        page.mouse.click(740, 430)
        page.wait_for_function("$('routeSummary').textContent.includes('мин')", timeout=10000)
        st = route_state(page)
        assert all(f['walk'] for f in st['features']), st
        assert 'напрямую' in st['hint'] and 'пунктиром' in st['hint'], st
        assert 'по прямой' in st['legs'][0], st
        assert page.locator('#routeError').is_hidden()

        # Routed foot line is snapped short of the clicked points: straight connectors reach them.
        page.click('#routeClear')
        flags.update(mode='foot_offset')
        page.evaluate("Route.addPoint([37.61,55.75]); Route.addPoint([37.62,55.76])")
        page.wait_for_function("$('routeSummary').textContent.includes('мин') && $('routeSave').disabled===false", timeout=10000)
        connected = page.evaluate("""() => {
          const d=map.getSource('route')._data, f=(d.geojson||d).features[0].geometry.coordinates;
          return {first:f[0],last:f[f.length-1],count:f.length,leg:$('routeLegs').textContent};
        }""")
        assert connected['first'] == [37.61, 55.75] and connected['last'] == [37.62, 55.76], connected
        assert connected['count'] >= 4 and connected['leg'] not in ('', None), connected
        page.screenshot(path=str(perf.ROOT / 'artifacts' / 'route' / 'foot-direct-dark.png'))
        assert not errors, errors
        ctx.close()
    finally:
        srv.shutdown()
        browser.close()

    # Everything unavailable (car, bike, transit, foot): direct walking line instead of a dead end.
    browser = pw.chromium.launch(channel='msedge', headless=True)
    srv, _ = perf.start_server()
    try:
        ctx, page, errors = perf.open_page(
            browser, f'http://127.0.0.1:{port}/index.html', perf.Recorder(), library=[],
            layers={'space': False, 'terrain': False, 'contours': False, 'base': 'satellite'},
            options={'graphicsQuality': 'low', 'startup': 'don'}, viewport=(1280, 780))
        page.evaluate('atlasReady')
        def fail_all(route_obj):
            no_route(route_obj)
        ctx.route('https://routing.openstreetmap.de/**', fail_all)
        page.click('#route')
        page.mouse.click(560, 380)
        page.mouse.click(740, 430)
        page.wait_for_function("$('routeSummary').textContent.includes('мин') && $('routeHint').textContent.includes('напрямую')", timeout=10000)
        assert page.locator('#routeError').is_hidden()
        st = route_state(page)
        assert all(f['walk'] for f in st['features']) and 'по прямой' in st['legs'][0], st
        assert not errors, errors
        ctx.close()
    finally:
        srv.shutdown()
        browser.close()
    print('route walking fallback OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            run(pw, port)
        finally:
            srv.shutdown()
