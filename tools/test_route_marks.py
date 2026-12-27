"""Route waypoint colors, start/finish textures and animated list reordering."""
import json
from playwright.sync_api import sync_playwright

import perf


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
        page.set_default_timeout(10000)

        def handler(route_obj):
            request_url = route_obj.request.url
            part = request_url.split('?')[0].split('/route/v1/driving/')[1]
            pts = [[float(v) for v in p.split(',')] for p in part.split(';')]
            coords = []
            for i, p in enumerate(pts):
                if i:
                    prev = pts[i - 1]
                    coords.append([(prev[0] + p[0]) / 2, (prev[1] + p[1]) / 2])
                coords.append(p)
            legs = [{'distance': 900.0, 'duration': 600.0} for _ in range(len(pts) - 1)]
            body = {'code': 'Ok', 'routes': [{
                'geometry': {'type': 'LineString', 'coordinates': coords},
                'distance': sum(l['distance'] for l in legs),
                'duration': sum(l['duration'] for l in legs), 'legs': legs}],
                'waypoints': [{'location': p} for p in pts]}
            route_obj.fulfill(status=200, content_type='application/json',
                              headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(body))

        ctx.route('https://routing.openstreetmap.de/**', handler)
        page.evaluate('map.jumpTo({center:[37.6173,55.7558],zoom:13,pitch:0,bearing:0})')
        page.wait_for_timeout(400)
        page.click('#route')
        page.mouse.click(540, 380)
        page.mouse.click(760, 430)
        page.wait_for_function("$('routeSummary').textContent.includes('мин')", timeout=10000)
        for x, y in ((640, 330), (600, 470)):
            page.click('#routeAddPoint')
            page.mouse.click(x, y)
            page.wait_for_function(
                "n => document.querySelectorAll('.routeMarker:not(.preview)').length===n && $('routeSummary').textContent.includes('мин')",
                arg=2 + (1 if x == 640 else 2), timeout=10000)
        page.wait_for_timeout(400)
        state = page.evaluate("""() => {
          const markers=[...document.querySelectorAll('.routeMarker:not(.preview)')]
            .sort((a,b)=>Number(a.title.match(/\\d+/)[0])-Number(b.title.match(/\\d+/)[0]));
          const rows=[...document.querySelectorAll('.routePoint')];
          const css=(el,p)=>getComputedStyle(el,p);
          return {
            markerRoles: markers.map(m=>m.dataset.role),
            markerClasses: markers.map(m=>m.className),
            rowRoles: rows.map(r=>r.dataset.role),
            markerColors: markers.map(m=>css(m,'::before').backgroundColor),
            markerImages: markers.map(m=>css(m,'::before').backgroundImage),
            rowImages: rows.map(r=>css(r.querySelector('.routePointDot')).backgroundImage),
            startAnims: markers.map(m=>css(m,'::after').animationName),
            finishAnims: markers.map(m=>css(m,'::before').animationName),
            rowAnimDot: rows.map(r=>css(r.querySelector('.routePointDot')).animationName),
            titles: rows.map(r=>r.querySelector('strong').textContent),
            coords: rows.map(r=>r.querySelector('small').textContent)
          };
        }""")
        assert state['markerRoles'] == ['start', 'mid', 'mid', 'finish'], state
        assert state['rowRoles'] == ['start', 'mid', 'mid', 'finish'], state
        assert state['titles'] == ['Точка 1', 'Точка 2', 'Точка 3', 'Точка 4'], state
        # First point: green dot and pulsing outer ring.
        assert 'routeStartRing' in state['startAnims'][0], state['startAnims']
        assert state['markerColors'][0] != state['markerColors'][1], state['markerColors']
        # Intermediate points have distinct colors.
        assert state['markerColors'][1] != state['markerColors'][2], state['markerColors']
        # Finish point: black-and-white checkered texture on map and in list, with wave animation.
        assert 'conic-gradient' in state['markerImages'][3], state['markerImages'][3]
        assert 'conic-gradient' in state['rowImages'][3], state['rowImages'][3]
        assert 'routeFinishWave' in state['finishAnims'][3], state['finishAnims']
        assert 'routeFinishWave' in state['rowAnimDot'][3], state['rowAnimDot']
        assert 'conic-gradient' not in state['markerImages'][1], state['markerImages'][1]
        page.screenshot(path=str(perf.ROOT / 'artifacts' / 'route' / 'points-roles.png'))

        # Reordering via the Up button animates the rows and updates point roles/colors.
        before_coords = state['coords']
        rows = page.locator('.routePoint')
        rows.nth(1).get_by_role('button', name='Выше').click()
        page.wait_for_timeout(60)
        mid = page.evaluate("""() => {
          const rows=[...document.querySelectorAll('.routePoint')];
          return {coords:rows.map(r=>r.querySelector('small').textContent),
            titles:rows.map(r=>r.querySelector('strong').textContent),
            running:rows.map(r=>r.getAnimations().length),
            transforms:rows.map(r=>getComputedStyle(r).transform)};
        }""")
        assert mid['coords'][0] == before_coords[1] and mid['coords'][1] == before_coords[0], (before_coords, mid)
        assert mid['titles'] == ['Точка 1', 'Точка 2', 'Точка 3', 'Точка 4'], mid
        assert any(n > 0 for n in mid['running']) or any(t != 'none' for t in mid['transforms']), mid
        page.wait_for_function("$('routeSummary').textContent.includes('мин')", timeout=10000)
        after = page.evaluate("""() => ({
          markerRoles:[...document.querySelectorAll('.routeMarker:not(.preview)')]
            .sort((a,b)=>Number(a.title.match(/\\d+/)[0])-Number(b.title.match(/\\d+/)[0])).map(m=>m.dataset.role),
          rowRoles:[...document.querySelectorAll('.routePoint')].map(r=>r.dataset.role)
        })""")
        assert after['markerRoles'] == ['start', 'mid', 'mid', 'finish'], after
        assert after['rowRoles'] == ['start', 'mid', 'mid', 'finish'], after
        page.screenshot(path=str(perf.ROOT / 'artifacts' / 'route' / 'points-reordered.png'))
        assert not errors, errors
    finally:
        srv.shutdown()
        browser.close()
    print('route point markers and reorder animation OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            run(pw, port)
        finally:
            srv.shutdown()
