"""Route point history: marker drag undo/redo via Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y."""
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
        page.wait_for_timeout(700)
        original = page.locator('.routePoint small').first.inner_text()

        marker = page.locator('.routeMarker:not(.preview)').first
        box = marker.bounding_box()
        cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        page.mouse.move(cx, cy)
        page.mouse.down()
        page.mouse.move(cx + 70, cy - 35, steps=6)
        page.mouse.up()
        page.wait_for_function(
            "t => document.querySelector('.routePoint small').textContent !== t && "
            "$('routeSummary').textContent.includes('мин')", arg=original, timeout=10000)
        moved = page.locator('.routePoint small').first.inner_text()
        assert moved != original, (original, moved)

        # Ctrl+Z restores the previous point; Ctrl+Shift+Z moves it forward again.
        page.keyboard.press('Control+z')
        page.wait_for_function(
            "t => document.querySelector('.routePoint small').textContent === t && "
            "$('routeSummary').textContent.includes('мин')", arg=original, timeout=10000)
        assert page.locator('.routePoint small').first.inner_text() == original

        page.keyboard.press('Control+Shift+z')
        page.wait_for_function(
            "t => document.querySelector('.routePoint small').textContent === t && "
            "$('routeSummary').textContent.includes('мин')", arg=moved, timeout=10000)
        assert page.locator('.routePoint small').first.inner_text() == moved

        # Ctrl+Z + Ctrl+Y also redo.
        page.keyboard.press('Control+z')
        page.wait_for_function(
            "t => document.querySelector('.routePoint small').textContent === t && "
            "$('routeSummary').textContent.includes('мин')", arg=original, timeout=10000)
        page.keyboard.press('Control+y')
        page.wait_for_function(
            "t => document.querySelector('.routePoint small').textContent === t && "
            "$('routeSummary').textContent.includes('мин')", arg=moved, timeout=10000)
        assert page.locator('.routePoint small').first.inner_text() == moved

        # Adding an intermediate point is undoable/redoable too.
        page.click('#routeAddPoint')
        page.mouse.click(640, 350)
        page.wait_for_function(
            "document.querySelectorAll('.routeMarker:not(.preview)').length===3 && "
            "$('routeSummary').textContent.includes('мин')", timeout=10000)
        page.keyboard.press('Control+z')
        page.wait_for_function(
            "document.querySelectorAll('.routeMarker:not(.preview)').length===2 && "
            "$('routeSummary').textContent.includes('мин')", timeout=10000)
        page.keyboard.press('Control+y')
        page.wait_for_function(
            "document.querySelectorAll('.routeMarker:not(.preview)').length===3 && "
            "$('routeSummary').textContent.includes('мин')", timeout=10000)
        assert not errors, errors
        ctx.close()
    finally:
        srv.shutdown()
        browser.close()
    print('route point history OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            run(pw, port)
        finally:
            srv.shutdown()
