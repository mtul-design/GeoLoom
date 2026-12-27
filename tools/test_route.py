"""Route builder UI checks with mocked OSRM and Transitous endpoints (no external network)."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

import perf


def encode_coords(coords, precision=6):
    out, prev_lat, prev_lng = [], 0, 0
    for lng, lat in coords:
        ilat, ilng = round(lat * 10**precision), round(lng * 10**precision)
        for value in (ilat - prev_lat, ilng - prev_lng):
            value = ~(value << 1) if value < 0 else value << 1
            while value >= 0x20:
                out.append(chr((0x20 | (value & 0x1f)) + 63))
                value >>= 5
            out.append(chr(value + 63))
        prev_lat, prev_lng = ilat, ilng
    return ''.join(out)


def route(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    srv, _ = perf.start_server()
    try:
        url = f'http://127.0.0.1:{port}/index.html'
        ctx, page, errors = perf.open_page(
            browser, url, perf.Recorder(), library=[],
            layers={'space': False, 'terrain': False, 'contours': False, 'base': 'satellite'},
            options={'graphicsQuality': 'low', 'startup': 'don'}, viewport=(1200, 780))
        page.evaluate('atlasReady')
        page.set_default_timeout(10000)
        reqs = []
        mode = {'kind': 'ok'}

        def handler(route_obj):
            request_url = route_obj.request.url
            reqs.append(request_url)
            parts = request_url.split('?')[0].split('/route/v1/driving/')[1]
            pts = [[float(v) for v in s.split(',')] for s in parts.split(';')]
            headers = {'Access-Control-Allow-Origin': '*'}
            if mode['kind'] == 'noroute':
                route_obj.fulfill(status=200, content_type='application/json', headers=headers,
                                  body=json.dumps({'code': 'NoRoute', 'message': 'No route found'}))
                return
            coords = []
            for i, p in enumerate(pts):
                if i:
                    prev = pts[i - 1]
                    coords.append([(prev[0] + p[0]) / 2, (prev[1] + p[1]) / 2])
                coords.append(p)
            legs = [{'distance': 1200.0 + 500.0 * i, 'duration': 180.0 + 60.0 * i} for i in range(len(pts) - 1)]
            body = {'code': 'Ok', 'routes': [{
                'geometry': {'type': 'LineString', 'coordinates': coords},
                'distance': sum(l['distance'] for l in legs),
                'duration': sum(l['duration'] for l in legs), 'legs': legs}],
                'waypoints': [{'location': p} for p in pts]}
            route_obj.fulfill(status=200, content_type='application/json', headers=headers, body=json.dumps(body))

        def transit_handler(route_obj):
            request_url = route_obj.request.url
            reqs.append(request_url)
            query = dict(pair.split('=') for pair in request_url.split('?')[1].split('&'))
            start = [float(v) for v in query['fromPlace'].split(',')]
            end = [float(v) for v in query['toPlace'].split(',')]
            headers = {'Access-Control-Allow-Origin': '*'}
            if mode['kind'] == 'noroute':
                route_obj.fulfill(status=200, content_type='application/json', headers=headers,
                                  body=json.dumps({'itineraries': [], 'direct': []}))
                return
            a, b = [start[1], start[0]], [end[1], end[0]]
            coords = [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b]
            encoded = encode_coords(coords)
            body = {'itineraries': [{'duration': 900, 'legs': [
                {'mode': 'WALK', 'duration': 300, 'legGeometry': {'points': encode_coords([a, coords[1]]), 'precision': 6}},
                {'mode': 'BUS', 'duration': 600, 'legGeometry': {'points': encode_coords([coords[1], b]), 'precision': 6}}]}],
                'direct': []}
            route_obj.fulfill(status=200, content_type='application/json', headers=headers, body=json.dumps(body))

        ctx.route('https://routing.openstreetmap.de/**', handler)
        ctx.route('https://api.transitous.org/**', transit_handler)
        page.evaluate('map.jumpTo({center:[37.6173,55.7558],zoom:13,pitch:0,bearing:0})')
        page.wait_for_timeout(500)
        assert page.locator('nav #route').is_visible() and page.locator('#route svg').count() == 1
        page.click('#route')
        assert page.locator('#routePanel').is_visible()
        assert page.evaluate("$('route').getAttribute('aria-pressed')==='true'")
        style = page.evaluate("""(() => { const c=getComputedStyle($('routePanel')); return {
          radius:c.borderRadius,backdrop:c.backdropFilter||c.webkitBackdropFilter,font:c.fontFamily}; })()""")
        assert style['radius'] == '16px' and 'blur(4px)' in style['backdrop'] and 'IBM Plex Sans' in style['font'], style
        profiles = page.evaluate("""() => [...document.querySelectorAll('[data-route-profile]')].map(b => ({
          key:b.dataset.routeProfile,text:b.innerText.trim(),title:b.title,svg:b.querySelectorAll('svg').length}))""")
        assert [p['key'] for p in profiles] == ['car', 'transit', 'foot', 'bike', 'offroad'], profiles
        assert all(not p['text'] and p['svg'] == 1 and p['title'] for p in profiles), profiles
        keys = [p['key'] for p in profiles]

        # Cursor preview: first point follows cursor, click places it, second preview follows then click builds route.
        page.mouse.move(540, 380)
        page.wait_for_timeout(100)
        preview = page.locator('.routeMarker.preview')
        assert preview.count() == 1 and preview.is_visible()
        box1 = preview.bounding_box()
        page.mouse.move(620, 420, steps=4)
        page.wait_for_timeout(100)
        box2 = preview.bounding_box()
        assert box2['x'] > box1['x'] + 20 and box2['y'] > box1['y'] + 10, (box1, box2)
        assert page.locator('.routeMarker:not(.preview)').count() == 0
        page.mouse.click(560, 380)
        page.wait_for_timeout(150)
        assert page.locator('.routeMarker:not(.preview)').count() == 1
        assert preview.is_visible()
        page.mouse.move(740, 430, steps=4)
        page.wait_for_timeout(100)
        box3 = preview.bounding_box()
        assert box3['x'] > box1['x'] + 80 and box3['y'] > box1['y'] + 20, (box1, box3)
        page.mouse.click(740, 430)
        page.wait_for_function("$('routeSummary').textContent.includes('мин')", timeout=8000)
        assert page.locator('.routeMarker:not(.preview)').count() == 2
        assert not page.locator('.routeMarker.preview').is_visible()
        assert len(reqs) == 1 and '/routed-car/' in reqs[0], reqs
        two = page.evaluate("""() => {
          const d=map.getSource('route')._data; const g=d.geojson||d;
          return {summary:$('routeSummary').textContent,markers:document.querySelectorAll('.routeMarker:not(.preview)').length,
            legs:[...document.querySelectorAll('.routeLeg')].map(e=>e.textContent),
            titles:[...document.querySelectorAll('.routePoint strong')].map(e=>e.textContent),
            geometry:g.features[0].geometry,addHidden:$('routeAddPoint').hidden,
            addLabel:$('routeAddPoint').textContent,saveDisabled:$('routeSave').disabled,
            color:map.getPaintProperty('route-line','line-color'),halo:map.getPaintProperty('route-halo','line-color')};
        }""")
        assert two['markers'] == 2 and len(two['legs']) == 1 and 'Точка 1 → Точка 2' in two['legs'][0], two
        assert two['titles'] == ['Точка 1', 'Точка 2'] and two['addLabel'] == '+ Добавить точку', two
        assert two['geometry']['type'] == 'LineString' and len(two['geometry']['coordinates']) >= 3, two
        assert not two['saveDisabled'] and not two['addHidden'], two
        assert two['color'].lower() == '#86b4ff' and two['halo'] == '#101a15', two
        page.wait_for_timeout(650)
        art = perf.ROOT / 'artifacts' / 'route'
        art.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(art / 'two-points-dark.png'))

        # Plain map click does not add a point after two points until the add-point button is enabled.
        page.mouse.click(650, 350)
        page.wait_for_timeout(500)
        assert page.locator('.routeMarker:not(.preview)').count() == 2 and len(reqs) == 1
        page.click('#routeAddPoint')
        assert page.evaluate("$('routeAddPoint').getAttribute('aria-pressed')==='true'")
        page.mouse.move(660, 350)
        page.wait_for_timeout(150)
        assert preview.is_visible()
        page.mouse.click(660, 350)
        page.wait_for_function("document.querySelectorAll('.routeMarker:not(.preview)').length===3 && $('routeSummary').textContent.includes('мин') && !$('routeSave').disabled", timeout=8000)
        assert len(reqs) == 2
        coords = reqs[-1].split('/route/v1/driving/')[1].split('?')[0].split(';')
        assert len(coords) == 3, coords
        three = page.evaluate("""() => ({markers:document.querySelectorAll('.routeMarker:not(.preview)').length,
          legs:[...document.querySelectorAll('.routeLeg')].map(e=>e.textContent),
          titles:[...document.querySelectorAll('.routePoint strong')].map(e=>e.textContent),
          previewHidden:document.querySelector('.routeMarker.preview').hidden,
          adding:$('routeAddPoint').getAttribute('aria-pressed'),label:$('routeAddPoint').textContent})""")
        assert three['markers'] == 3 and len(three['legs']) == 2 and three['previewHidden'], three
        assert three['titles'] == ['Точка 1', 'Точка 2', 'Точка 3'] and three['adding'] == 'false', three
        assert three['label'] == '+ Добавить точку', three
        page.wait_for_timeout(450)
        page.screenshot(path=str(art / 'three-points-dark.png'))

        page.locator('[data-route-profile="bike"]').click()
        page.wait_for_function("$('routeSummary').textContent.includes('мин') && !$('routeSave').disabled", timeout=8000)
        assert len(reqs) == 3 and '/routed-bike/' in reqs[2], reqs
        assert page.evaluate("localStorage.getItem('geo.routeProfile')") == 'bike'
        page.locator('[data-route-profile="foot"]').click()
        page.wait_for_function("$('routeSummary').textContent.includes('мин') && !$('routeSave').disabled", timeout=8000)
        assert len(reqs) == 5 and '/routed-foot/' in reqs[3] and '/routed-foot/' in reqs[4], reqs
        page.locator('[data-route-profile="transit"]').click()
        page.wait_for_function("$('routeSummary').textContent.includes('30 мин') && !$('routeSave').disabled", timeout=8000)
        assert len(reqs) == 7 and 'api.transitous.org' in reqs[5] and 'api.transitous.org' in reqs[6], reqs
        assert page.evaluate("localStorage.getItem('geo.routeProfile')") == 'transit'
        transit = page.evaluate("""() => { const d=map.getSource('route')._data; const fs=(d.geojson||d).features;
          return {features:fs.map(f=>({walk:!!f.properties.walk,points:f.geometry.coordinates.length})),
            legs:[...document.querySelectorAll('.routeLeg')].map(e=>e.textContent),
            dash:map.getPaintProperty('route-line-walk','line-dasharray')};}""")
        assert sum(f['points'] for f in transit['features']) >= 3 and len(transit['legs']) == 2, transit
        assert any(f['walk'] for f in transit['features']) and any(not f['walk'] for f in transit['features']), transit
        assert transit['dash'] == [1.4, 1.6], transit
        paths = Path(perf.ROOT / 'artifacts' / 'route')
        page.wait_for_timeout(450)
        page.screenshot(path=str(paths / 'transit-dark.png'))
        page.locator('[data-route-profile="car"]').click()
        page.wait_for_function("$('routeSummary').textContent.includes('мин') && !$('routeSave').disabled", timeout=8000)
        # The earlier car route is reused from the in-memory cache.
        assert len(reqs) == 7 and page.evaluate("localStorage.getItem('geo.routeProfile')") == 'car', reqs
        rows = page.locator('.routePoint')
        rows.nth(1).get_by_role('button', name='Выше').click()
        page.wait_for_function("document.querySelectorAll('.routeLeg').length===2 && $('routeSummary').textContent.includes('мин')", timeout=8000)
        assert page.locator('.routeMarker:not(.preview)').count() == 3
        rows = page.locator('.routePoint')
        rows.nth(1).get_by_role('button', name='Удалить точку').click()
        page.wait_for_function("document.querySelectorAll('.routeMarker:not(.preview)').length===2 && $('routeSummary').textContent.includes('мин') && !$('routeSave').disabled", timeout=8000)
        # Reordering and deleting the middle point each fetch a new pair once.
        assert len(reqs) == 9 and '/routed-car/' in reqs[7] and '/routed-car/' in reqs[8], reqs

        page.click('#routeSave')
        page.wait_for_function("rows.some(r=>r.kind==='path'&&r.name.startsWith('Маршрут'))", timeout=8000)
        saved = page.evaluate("""() => { const r=rows.find(x=>x.kind==='path'&&x.name.startsWith('Маршрут'));
          const d=map.getSource('route')._data; return {pts:r.pts.length,color:r.color,panelHidden:$('routePanel').hidden,
            markers:document.querySelectorAll('.routeMarker:not(.preview)').length,empty:(d.geojson||d).features.length===0,
            pressed:$('route').getAttribute('aria-pressed')}; }""")
        assert saved == {'pts': 2, 'color': '#2563eb', 'panelHidden': True, 'markers': 0, 'empty': True, 'pressed': 'false'}, saved

        mode['kind'] = 'noroute'
        page.click('#route')
        page.mouse.move(560, 380)
        page.mouse.click(560, 380)
        page.mouse.click(740, 430)
        page.wait_for_function("$('routeSummary').textContent.includes('мин') && !$('routeSave').disabled", timeout=8000)
        direct = page.evaluate("""() => { const d=map.getSource('route')._data,fs=(d.geojson||d).features;
          return {errorHidden:$('routeError').hidden,hint:$('routeHint').textContent,
            legs:[...document.querySelectorAll('.routeLeg')].map(e=>e.textContent),
            features:fs.map(f=>({walk:!!f.properties.walk,points:f.geometry.coordinates.length}))};}""")
        assert direct['errorHidden'] and 'напрямую' in direct['hint'], direct
        assert direct['features'] and all(f['walk'] and f['points']>=2 for f in direct['features']), direct
        assert 'по прямой' in direct['legs'][0], direct
        page.click('#routeClose')
        assert page.locator('#routePanel').is_hidden() and page.locator('#route').get_attribute('aria-pressed') == 'false'

        mode['kind'] = 'ok'
        page.mouse.click(600, 400, button='right')
        page.locator('#places').wait_for(state='visible')
        assert page.locator('#places [data-action="route"]').is_visible()
        page.click('#places [data-action="route"]')
        assert page.locator('#routePanel').is_visible()
        assert page.locator('.routeMarker:not(.preview)').count() == 1
        assert page.locator('.routePoint strong').first.inner_text() == 'Точка 1'
        page.click('#route')
        assert page.locator('#routePanel').is_hidden() and page.locator('.routeMarker:not(.preview)').count() == 0
        assert not errors, errors
        ctx.close()
    finally:
        srv.shutdown()
        browser.close()
    print('route builder OK')


if __name__ == '__main__':
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            route(pw, port)
        finally:
            srv.shutdown()
