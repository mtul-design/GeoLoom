"""Color/gradient library, slope-colored elevation profile and usage tracking."""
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
                    coords.append([(prev[0] + p[0]) / 2, (prev[1] + p[1]) / 2 + 0.001])
                coords.append(p)
            legs = [{'distance': 1200.0 + 500.0 * i, 'duration': 180.0 + 60.0 * i} for i in range(len(pts) - 1)]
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
        page.click('#routeProfileToggle')
        page.wait_for_function("!$('profileChart').hidden && $('profileChart').querySelector('svg')", timeout=12000)

        # Slope mode uses the elevation chart (meters axis) and recolors it by slope magnitude.
        page.click('[data-profile-mode="slope"]')
        page.wait_for_function("$('profileSubtitle').textContent.includes('Уклоны')", timeout=5000)
        slope = page.evaluate("""() => {
          const svg=$('profileChart').querySelector('svg');
          const grad=svg.querySelector('#profileGrad');
          const axis=[...svg.querySelectorAll('text[text-anchor=end]')].map(t=>t.textContent);
          return {slope:!!svg.querySelector('#profilePlotClip'),
            yLabels:axis, gradAttrs:{x2:grad.getAttribute('x2'),y2:grad.getAttribute('y2')},
            stops:grad.querySelectorAll('stop').length,
            hasArea:!!svg.querySelector('path[fill="url(#profileGrad)"]'),
            hasMax:svg.textContent.includes('макс.')||svg.textContent.includes('↑')};
        }""")
        assert slope['yLabels'] and any('м' in t for t in slope['yLabels']) and not any('%' in t for t in slope['yLabels']), slope
        assert slope['gradAttrs'] == {'x2': '1', 'y2': '0'} and slope['stops'] >= 3, slope
        assert slope['hasArea'] and slope['hasMax'], slope
        page.click('[data-profile-mode="height"]')
        page.wait_for_function("$('profileSubtitle').textContent.includes('Высота')", timeout=5000)
        height_grad = page.evaluate("""() => { const g=$('profileChart').querySelector('#profileGrad');
          return {x2:g.getAttribute('x2'),y2:g.getAttribute('y2'),stops:g.querySelectorAll('stop').length}; }""")
        assert height_grad['x2'] == '0' and height_grad['y2'] == '0' and height_grad['stops'] >= 2, height_grad

        # Color library dialog from profile header.
        page.click('#profileColors')
        dlg = page.locator('#colorLibrary')
        dlg.wait_for(state='visible')
        assert dlg.get_by_role('heading', name='Цвета и градиенты').is_visible()
        # Layout: sidebar previews align in one column, swatches and stop rows fit without overlap/overflow.
        layout = page.evaluate("""() => {
          const r = el => el.getBoundingClientRect();
          const side = document.querySelector('#colorLibrary .clSide');
          const main = document.querySelector('#colorLibrary .clMain');
          const gradLefts = [...document.querySelectorAll('.clGradItem')].map(b =>
            Math.round(r(b.querySelector('.clGradPreview')).left - r(b).left));
          const swatches = [...document.querySelectorAll('.clColorSwatch')].map(r);
          const stops = [...document.querySelectorAll('.clStopRow')].map(r);
          return {
            sideOverflow: side.scrollWidth > side.clientWidth + 1,
            mainOverflow: main.scrollWidth > main.clientWidth + 1,
            previewSpread: Math.max(...gradLefts) - Math.min(...gradLefts),
            swatchesInside: swatches.every(b => b.left >= r(side).left && b.right <= r(side).right),
            stopOverlap: stops.some((b, i) => i && b.top < stops[i - 1].bottom - 1),
            stopOverflow: [...document.querySelectorAll('.clStopRow')].some(row => row.scrollWidth > row.clientWidth + 1),
            hints: [...document.querySelectorAll('#colorLibrary .clHint')].map(n => n.textContent)
          };
        }""")
        assert not layout['sideOverflow'] and not layout['mainOverflow'], layout
        assert layout['previewSpread'] == 0, layout
        assert layout['swatchesInside'], layout
        assert not layout['stopOverlap'] and not layout['stopOverflow'], layout
        assert any('плавный переход цветов' in h for h in layout['hints']), layout
        grad_items = page.evaluate("[...document.querySelectorAll('#clGradientList [data-grad-id]')].map(b=>b.dataset.gradId)")
        for gid in ('profile-height', 'profile-slope', 'weather-temp', 'weather-wind', 'thermal', 'ocean', 'forest'):
            assert gid in grad_items, (gid, grad_items)
        # Usage labels are visible for weather/profile gradients.
        page.click('#clGradientList [data-grad-id="profile-height"]')
        assert 'Профиль · Высота' in page.locator('.clUsageList').inner_text()
        page.click('#clGradientList [data-grad-id="weather-temp"]')
        assert 'Погода · Температура' in page.locator('.clUsageList').inner_text()
        # Editing a weather gradient changes the live weather LUT; reset restores built-in stops.
        page.locator('#clStops .clStopRow .clHex').first.fill('#112233')
        page.locator('#clStops .clStopRow .clHex').first.dispatch_event('input')
        page.wait_for_function("weatherPaletteStops('temp')[0].color==='#112233' && weatherLut(WEATHER_LAYERS.temp2m)[0]===17 && weatherLut(WEATHER_LAYERS.temp2m)[1]===34 && weatherLut(WEATHER_LAYERS.temp2m)[2]===51", timeout=5000)
        page.click('#clResetGradient')
        page.wait_for_function("weatherPaletteStops('temp')[0].color==='#27156e'", timeout=5000)

        # Create a custom gradient, edit a stop/color, add a stop, assign it to height chart.
        page.click('#clNewGradient')
        page.wait_for_function("[...document.querySelectorAll('#clGradientList [data-grad-id]')].some(b=>b.dataset.gradId.startsWith('g-'))", timeout=5000)
        new_id = page.evaluate("[...document.querySelectorAll('#clGradientList [data-grad-id]')].find(b=>b.dataset.gradId.startsWith('g-')).dataset.gradId")
        page.fill('#clGradName', 'Тестовый градиент')
        page.locator('#clGradName').dispatch_event('input')
        page.locator('#clStops .clStopRow .clHex').first.fill('#00ff00')
        page.locator('#clStops .clStopRow .clHex').first.dispatch_event('input')
        stops_before = page.locator('#clStops .clStopRow').count()
        page.click('#clAddStop')
        assert page.locator('#clStops .clStopRow').count() == stops_before + 1
        page.select_option('#clAssignprofileHeight', new_id)
        page.wait_for_function("ColorLibrary.assignments().profileHeight==='%s'" % new_id, timeout=5000)
        page.wait_for_timeout(150)
        assert '#00ff00' in page.evaluate("document.querySelector('#profileChart #profileGrad').innerHTML")
        stored = page.evaluate("JSON.parse(localStorage.getItem('geo.colorLibrary.v1'))")
        assert any(g['id'] == new_id and g['name'] == 'Тестовый градиент' and len(g['stops']) == stops_before + 1 for g in stored['gradients']), stored['gradients']

        # A gradient that is in use cannot be deleted; after reassigning it can be.
        page.click('#clDeleteGradient')
        assert 'используется' in page.locator('#clStatus').inner_text()
        page.select_option('#clAssignprofileHeight', 'profile-height')
        page.wait_for_function("ColorLibrary.assignments().profileHeight==='profile-height'", timeout=5000)
        page.click('#clGradientList [data-grad-id="%s"]' % new_id)
        page.click('#clDeleteGradient')
        page.wait_for_function("!document.querySelector('#clGradientList [data-grad-id=\"%s\"]')" % new_id, timeout=5000)

        # Custom colors: add, assign to mono chart, block deletion while used, delete after.
        colors_before = page.locator('#clColorList .clColorItem').count()
        page.fill('#clNewColorHex', '#123456')
        page.locator('#clNewColorHex').dispatch_event('input')
        page.locator('.clAddColor button[type=submit]').click()
        page.wait_for_function("document.querySelectorAll('#clColorList .clColorItem').length===%d" % (colors_before + 1), timeout=5000)
        custom_color = page.evaluate("ColorLibrary.colors().find(c=>c.color==='#123456')?.id")
        assert custom_color
        page.select_option('#clAssignprofileMono', custom_color)
        page.keyboard.press('Escape')
        dlg.wait_for(state='hidden')
        page.click('[data-profile-mode="mono"]')
        page.wait_for_function("$('profileSubtitle').textContent.includes('Моно')", timeout=5000)
        mono = page.evaluate("""() => { const p=$('profileChart').querySelector('path');
          return {stroke:p.getAttribute('stroke'),count:$('profileChart').querySelectorAll('path').length}; }""")
        assert mono['stroke'].lower() == '#123456' and mono['count'] == 1, mono
        page.screenshot(path=str(perf.ROOT / 'artifacts' / 'profile' / 'color-library-mono.png'))
        page.click('#profileColors')
        dlg.wait_for(state='visible')
        page.click('#clColorList [data-color-del="%s"]' % custom_color)
        assert 'используется' in page.locator('#clStatus').inner_text()
        page.select_option('#clAssignprofileMono', 'palette-6')
        page.wait_for_function("ColorLibrary.assignments().profileMono==='palette-6'", timeout=5000)
        page.click('#clColorList [data-color-del="%s"]' % custom_color)
        page.wait_for_function("!ColorLibrary.colors().some(c=>c.id==='%s')" % custom_color, timeout=5000)
        page.click('#colorLibrary .clClose')
        dlg.wait_for(state='hidden')

        # Narrow viewport stacks sidebar above main without overlapping controls.
        page.set_viewport_size({'width': 560, 'height': 780})
        page.click('#profileColors')
        dlg.wait_for(state='visible')
        narrow = page.evaluate("""() => {
          const r = el => el.getBoundingClientRect();
          const body = document.querySelector('#colorLibrary .clBody');
          const side = document.querySelector('#colorLibrary .clSide');
          const main = document.querySelector('#colorLibrary .clMain');
          return {gap: Math.round(r(main).top - r(side).bottom),
            bodyOverflow: body.scrollWidth > body.clientWidth + 1,
            stopOverflow: [...document.querySelectorAll('.clStopRow')].some(row => row.scrollWidth > row.clientWidth + 1),
            headOverflow: document.querySelector('.clEditorHead').scrollWidth > document.querySelector('.clEditorHead').clientWidth + 1};
        }""")
        assert narrow['gap'] >= 0 and not narrow['bodyOverflow'] and not narrow['stopOverflow'] and not narrow['headOverflow'], narrow
        page.click('#colorLibrary .clClose')
        dlg.wait_for(state='hidden')
        page.set_viewport_size({'width': 1280, 'height': 780})

        # Settings has the library entry point.
        page.evaluate("openSettings()")
        page.locator('#options').wait_for(state='visible')
        assert page.locator('#openColorLibrary').is_visible()
        page.click('#openColorLibrary')
        dlg.wait_for(state='visible')
        page.click('#colorLibrary .clClose')
        page.evaluate("$('options').close()")
        assert not errors, errors
        ctx.close()
    finally:
        srv.shutdown()
        browser.close()
    print('color library OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            run(pw, port)
        finally:
            srv.shutdown()
