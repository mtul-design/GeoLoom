"""Off-road route profile: built directly by the app without road/trail routing queries."""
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
        page.set_default_timeout(12000)
        routed = []

        def fail_route(route_obj):
            routed.append(route_obj.request.url)
            route_obj.fulfill(status=500, body=b'')

        ctx.route('https://routing.openstreetmap.de/**', fail_route)
        ctx.route('https://api.transitous.org/**', fail_route)
        page.click('#route')
        profiles = page.evaluate("[...document.querySelectorAll('[data-route-profile]')].map(b=>({k:b.dataset.routeProfile,title:b.title,svg:b.querySelectorAll('svg').length}))")
        assert [p['k'] for p in profiles] == ['car', 'transit', 'foot', 'bike', 'offroad'], profiles
        off = profiles[-1]
        assert off['title'] == 'Без тропинок и дорог' and off['svg'] == 1, off
        page.click('[data-route-profile="offroad"]')
        assert page.evaluate("localStorage.getItem('geo.routeProfile')") == 'offroad'
        page.evaluate('Route.addPoint([37.61,55.75]); Route.addPoint([37.63,55.76])')
        page.wait_for_function("$('routeSummary').textContent.includes('мин') && !$('routeSave').disabled", timeout=12000)
        data = page.evaluate("""() => {
          const d=map.getSource('route')._data, fs=(d.geojson||d).features;
          return {hint:$('routeHint').textContent, legs:$('routeLegs').textContent,
            features:fs.map(f=>({walk:!!f.properties.walk,points:f.geometry.coordinates.length})),
            summary:$('routeSummary').textContent,
            color:map.getPaintProperty('route-line-walk','line-color')};
        }""")
        assert 'Без тропинок и дорог' in data['hint'] and 'пунктиром' in data['hint'], data
        assert 'без дорог' in data['legs'], data
        assert data['features'] and all(f['walk'] and f['points'] >= 2 for f in data['features']), data
        assert routed == [], routed

        # Adding an intermediate point builds two off-road legs with no routing requests either.
        page.evaluate('Route.addPoint([37.62,55.755])')
        page.wait_for_function("document.querySelectorAll('.routeLeg').length===2 && $('routeSummary').textContent.includes('мин')", timeout=12000)
        legs = page.locator('.routeLeg').all_inner_texts()
        assert len(legs) == 2 and all('без дорог' in t for t in legs), legs
        assert routed == [], routed
        page.wait_for_timeout(200)
        page.screenshot(path=str(perf.ROOT / 'artifacts' / 'route' / 'offroad-dark.png'))

        # Saved path keeps the route data; profile panel works on the off-road line.
        page.click('#routeProfileToggle')
        page.wait_for_function("!$('profileChart').hidden && $('profileChart').querySelector('svg')", timeout=12000)
        page.click('#routeProfileToggle')
        page.click('#routeSave')
        page.wait_for_function("rows.some(r=>r.kind==='path'&&r.name.startsWith('Маршрут'))", timeout=10000)
        assert not errors, errors
        ctx.close()
    finally:
        srv.shutdown()
        browser.close()
    print('offroad route profile OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            run(pw, port)
        finally:
            srv.shutdown()
