"""Route line color palette: preview, opacity, apply/cancel and saving into path."""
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
            legs = [{'distance': 1000.0, 'duration': 600.0} for _ in range(len(pts) - 1)]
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
        page.mouse.click(560, 380)
        page.mouse.click(740, 430)
        page.wait_for_function("$('routeSummary').textContent.includes('мин')", timeout=10000)
        page.wait_for_timeout(150)
        auto_color = page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--water').trim()")
        assert page.locator('#routeColor').is_visible()
        assert page.evaluate("map.getPaintProperty('route-line','line-color')").lower() == auto_color.lower()
        swatch = page.evaluate("$('routeColor').firstElementChild.style.background")

        # Open palette: preview a preset and opacity without committing; Cancel restores.
        page.click('#routeColor')
        dialog = page.locator('#objectColor')
        dialog.wait_for(state='visible')
        assert dialog.locator('.preset-grid .swatch').count() >= 12
        box = dialog.bounding_box()
        assert box['x'] >= 0 and box['y'] >= 0 and box['x'] + box['width'] <= 1280 and box['y'] + box['height'] <= 780, box
        dialog.locator('.preset-grid .swatch[data-sample="#df5b39"]').click()
        page.wait_for_function("map.getPaintProperty('route-line','line-color').toLowerCase()==='#df5b39'", timeout=5000)
        dialog.locator('input[name=opacity]').fill('60')
        dialog.locator('input[name=opacity]').dispatch_event('input')
        page.wait_for_function("Math.abs(map.getPaintProperty('route-line','line-opacity')-.6)<0.001", timeout=5000)
        dialog.get_by_role('button', name='Отмена').click()
        dialog.wait_for(state='detached')
        page.wait_for_timeout(100)
        assert page.evaluate("map.getPaintProperty('route-line','line-color')").lower() == auto_color.lower()
        assert page.evaluate("map.getPaintProperty('route-line','line-opacity')") == 1
        assert page.evaluate("$('routeColor').firstElementChild.style.background") == swatch

        # Apply preset + opacity: route and dashed walking layer use the chosen color/opacity.
        page.click('#routeColor')
        dialog.wait_for(state='visible')
        dialog.locator('.preset-grid .swatch[data-sample="#df5b39"]').click()
        dialog.locator('input[name=opacity]').fill('60')
        dialog.locator('input[name=opacity]').dispatch_event('input')
        dialog.get_by_role('button', name='Применить').click()
        dialog.wait_for(state='detached')
        page.wait_for_function("localStorage.getItem('geo.routeColor')==='#df5b39' && localStorage.getItem('geo.routeOpacity')==='60'", timeout=5000)
        style = page.evaluate("""() => ({
          line:map.getPaintProperty('route-line','line-color'),
          lineOpacity:map.getPaintProperty('route-line','line-opacity'),
          walk:map.getPaintProperty('route-line-walk','line-color'),
          walkOpacity:map.getPaintProperty('route-line-walk','line-opacity'),
          halo:map.getPaintProperty('route-halo','line-color'),
          haloOpacity:map.getPaintProperty('route-halo','line-opacity'),
          btn:$('routeColor').firstElementChild.style.background
        })""")
        assert style['line'].lower() == '#df5b39' and style['walk'].lower() == '#df5b39', style
        assert abs(style['lineOpacity'] - .6) < .001 and abs(style['walkOpacity'] - .6) < .001, style
        assert abs(style['haloOpacity'] - .54) < .001, style
        assert 'rgb(223, 91, 57)' in style['btn'], style
        page.wait_for_timeout(200)
        page.screenshot(path=str(perf.ROOT / 'artifacts' / 'route' / 'route-color-palette.png'))

        # Save as path keeps the chosen color and opacity.
        page.click('#routeSave')
        page.wait_for_function("rows.some(r=>r.kind==='path')", timeout=10000)
        saved = page.evaluate("(() => { const r=rows.find(x=>x.kind==='path'); return {color:r.color,opacity:r.opacity}; })()")
        assert saved == {'color': '#df5b39', 'opacity': 60}, saved
        assert not errors, errors
        ctx.close()
    finally:
        srv.shutdown()
        browser.close()
    print('route color palette OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            run(pw, port)
        finally:
            srv.shutdown()
