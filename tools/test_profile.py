"""Elevation/slope profile checks: route, line, ruler, path, modes and export."""
import io
import json
import xml.etree.ElementTree as ET
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

import perf


def mock_osrm(ctx, reqs):
    def handler(route_obj):
        request_url = route_obj.request.url
        reqs.append(request_url)
        parts = request_url.split('?')[0].split('/route/v1/driving/')[1]
        pts = [[float(v) for v in s.split(',')] for s in parts.split(';')]
        coords = []
        for i, p in enumerate(pts):
            if i:
                prev = pts[i - 1]
                coords.append([(prev[0] + p[0]) / 2, (prev[1] + p[1]) / 2 + 0.001])
            coords.append(p)
        legs = [{'distance': 1200.0 + 400.0 * i, 'duration': 180.0 + 60.0 * i} for i in range(len(pts) - 1)]
        body = {'code': 'Ok', 'routes': [{
            'geometry': {'type': 'LineString', 'coordinates': coords},
            'distance': sum(l['distance'] for l in legs),
            'duration': sum(l['duration'] for l in legs), 'legs': legs}],
            'waypoints': [{'location': p} for p in pts]}
        route_obj.fulfill(status=200, content_type='application/json',
                          headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(body))
    ctx.route('https://routing.openstreetmap.de/**', handler)


def make_rows():
    base = {'layerId': 'home', 'folderId': '', 'folder': '', 'note': '', 'favorite': False,
            'hidden': False, 'deleted': False, 'time': 1, 'color': '#2563eb', 'opacity': 100, 'divisions': True}
    return [
        {**base, 'id': 'line1', 'kind': 'line', 'pts': [[37.610, 55.750], [37.630, 55.764]], 'name': 'Линия <тест> & "1"'},
        {**base, 'id': 'path1', 'kind': 'path', 'pts': [[37.615, 55.752], [37.622, 55.757], [37.631, 55.761]], 'name': 'Путь 1'},
        {**base, 'id': 'poly1', 'kind': 'polygon', 'pts': [[37.61, 55.75], [37.63, 55.75], [37.63, 55.77], [37.61, 55.77]], 'name': 'Полигон'},
    ]


def wait_chart(page):
    page.wait_for_function("$('profilePanel') && !$('profilePanel').hidden && !$('profileChart').hidden && $('profileChart').querySelector('svg')", timeout=12000)
    page.wait_for_function("!$('profileExport').disabled", timeout=12000)


def save_download(page, click_selector):
    with page.expect_download(timeout=12000) as info:
        page.click(click_selector)
    download = info.value
    path = download.path()
    return download.suggested_filename, Path(path).read_bytes()


def route_flow(pw, port):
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
        reqs = []
        mock_osrm(ctx, reqs)
        page.evaluate('map.jumpTo({center:[37.6173,55.7558],zoom:13,pitch:0,bearing:0})')
        page.wait_for_timeout(400)
        page.click('#route')
        page.mouse.click(560, 380)
        page.mouse.click(740, 430)
        page.wait_for_function("$('routeSummary').textContent.includes('мин')", timeout=10000)
        assert page.locator('#routeProfileRow').is_visible()
        assert not page.locator('#routeProfileToggle').is_checked()
        assert page.locator('#profilePanel').is_hidden()
        page.click('#routeProfileToggle')
        wait_chart(page)
        assert page.locator('#profileTitle').inner_text() == 'Маршрут'
        summary = page.locator('#profileSummary').inner_text()
        assert 'Длина' in summary and 'Высоты' in summary and 'Подъём' in summary and '%' in summary and '°' in summary, summary
        style = page.evaluate("""() => { const c=getComputedStyle($('profilePanel')); return {
          radius:c.borderRadius, backdrop:c.backdropFilter||c.webkitBackdropFilter}; }""")
        assert style['radius'] == '16px' and 'blur(4px)' in style['backdrop'], style
        art = perf.ROOT / 'artifacts' / 'profile'
        art.mkdir(parents=True, exist_ok=True)
        page.wait_for_timeout(300)
        page.screenshot(path=str(art / 'route-height-dark.png'))

        # The panel can be dragged by its header (but not from its buttons).
        before_panel = page.locator('#profilePanel').bounding_box()
        page.mouse.move(before_panel['x'] + 90, before_panel['y'] + 22)
        page.mouse.down()
        page.mouse.move(before_panel['x'] + 210, before_panel['y'] - 48, steps=5)
        page.mouse.up()
        moved_panel = page.locator('#profilePanel').bounding_box()
        assert moved_panel['x'] > before_panel['x'] + 90, (before_panel, moved_panel)
        assert moved_panel['y'] < before_panel['y'] - 45, (before_panel, moved_panel)
        assert moved_panel['x'] + moved_panel['width'] <= 1280 and moved_panel['y'] >= 36, moved_panel
        page.screenshot(path=str(art / 'route-dragged-dark.png'))

        # Default mode is height with gradient fill and max-height marker.
        chart = page.locator('#profileChart')
        assert chart.locator('#profileGrad').count() == 1
        assert 'макс.' in chart.locator('svg').text_content()
        assert chart.locator('path[fill="url(#profileGrad)"]').count() == 1

        # Switch to slope mode: gradient chart + max uphill/downhill labels in % and degrees.
        page.click('[data-profile-mode="slope"]')
        page.wait_for_function("$('profileSubtitle').textContent.includes('Уклоны')", timeout=5000)
        assert page.evaluate("localStorage.getItem('geo.profileMode')") == 'slope'
        slope_text = chart.locator('svg').text_content()
        assert '%' in slope_text and '°' in slope_text and ('↑' in slope_text or '↓' in slope_text), slope_text
        assert chart.locator('path[fill="url(#profileGrad)"]').count() == 1
        page.wait_for_timeout(200)
        page.screenshot(path=str(art / 'route-slope-dark.png'))

        # Mono mode: one plain line, no gradient.
        page.click('[data-profile-mode="mono"]')
        page.wait_for_function("$('profileSubtitle').textContent.includes('Моно')", timeout=5000)
        assert chart.locator('#profileGrad').count() == 0
        assert chart.locator('svg path').count() == 1
        assert 'макс.' not in chart.locator('svg').text_content()
        page.click('[data-profile-mode="height"]')
        page.wait_for_function("$('profileSubtitle').textContent.includes('Высота')", timeout=5000)

        # Hover readout contains distance, elevation and slope in % and degrees.
        box = chart.bounding_box()
        page.mouse.move(box['x'] + box['width'] * 0.55, box['y'] + box['height'] * 0.5)
        page.wait_for_function("!$('profileTip').hidden && $('profileTip').textContent.includes('%') && $('profileTip').textContent.includes('°')", timeout=5000)
        tip = page.locator('#profileTip').inner_text()
        assert 'м' in tip and '%' in tip and '°' in tip, tip
        # A synced marker slides along the route geometry on the map while hovering the profile.
        map_marker = page.locator('.profileMapMarker')
        assert map_marker.count() == 1 and map_marker.is_visible()
        pos1 = map_marker.bounding_box()
        assert pos1 is not None, pos1
        page.wait_for_timeout(150)
        page.screenshot(path=str(art / 'route-profile-map-marker.png'))
        page.mouse.move(box['x'] + box['width'] * 0.8, box['y'] + box['height'] * 0.5)
        page.wait_for_function("$('profileTip').textContent.includes('км') || $('profileTip').textContent.includes('м')", timeout=5000)
        page.wait_for_timeout(120)
        pos2 = map_marker.bounding_box()
        assert pos2 is not None and (abs(pos2['x'] - pos1['x']) > 1 or abs(pos2['y'] - pos1['y']) > 1), (pos1, pos2)
        page.mouse.move(10, 10)
        page.wait_for_function("$('profileTip').hidden && document.querySelector('.profileMapMarker').hidden", timeout=5000)

        # Export menu: PNG, SVG, HTML, presets and custom ratio.
        page.click('#profileExport')
        assert page.locator('#profileExportMenu').is_visible()
        formats = page.evaluate("[...document.querySelectorAll('[data-profile-format]')].map(b=>b.dataset.profileFormat)")
        assert formats == ['png', 'svg', 'html'], formats
        ratios = page.evaluate("[...document.querySelectorAll('[data-profile-ratio]')].map(b=>b.dataset.profileRatio)")
        assert ratios == ['16:9', '3:2', '4:3', '1:1'], ratios

        page.click('[data-profile-format="svg"]')
        page.click('[data-profile-ratio="3:2"]')
        fname, data = save_download(page, '#profileDownload')
        assert fname.endswith('.svg') and '-height-3x2.svg' in fname, fname
        text = data.decode('utf-8')
        root = ET.fromstring(text)
        assert root.attrib['width'] == '1600' and root.attrib['height'] == '1067', root.attrib
        assert 'Маршрут' in text and 'Длина' in text and 'макс.' in text and '%' in text and '°' in text

        page.click('#profileExport')
        page.click('[data-profile-format="png"]')
        page.click('[data-profile-ratio="1:1"]')
        fname, png = save_download(page, '#profileDownload')
        assert fname.endswith('.png') and '-height-1x1.png' in fname, fname
        assert png[:8] == b'\x89PNG\r\n\x1a\n'
        img = Image.open(io.BytesIO(png))
        assert img.size == (1600, 1600), img.size

        page.click('#profileExport')
        page.click('[data-profile-format="html"]')
        page.fill('#profileRatioW', '4')
        page.fill('#profileRatioH', '3')
        page.locator('#profileRatioH').press('Enter')
        ratio_state = page.evaluate("[localStorage.getItem('geo.profileAspect'),$('profileRatioW').value,$('profileRatioH').value,$('profileExportMenu').hidden,document.activeElement.id]")
        assert ratio_state[0] == '4:3' and ratio_state[1] == '4' and ratio_state[2] == '3', ratio_state
        page.wait_for_timeout(100)
        fname, html = save_download(page, '#profileDownload')
        assert fname.endswith('.html') and '-height-4x3.html' in fname, fname
        html_text = html.decode('utf-8')
        assert '<!doctype html>' in html_text and '<svg' in html_text and 'Длина' in html_text
        assert '<script' not in html_text and 'src=' not in html_text and 'href=' not in html_text

        # Invalid custom ratio is rejected and keeps the valid one.
        page.click('#profileExport')
        page.fill('#profileRatioW', '10')
        page.fill('#profileRatioH', '1')
        page.locator('#profileRatioH').press('Enter')
        invalid_state = page.evaluate("[localStorage.getItem('geo.profileAspect'),$('profileRatioW').value,$('profileRatioH').value,$('toast').innerText,$('profileExportMenu').hidden]")
        assert invalid_state[0] == '4:3' and '1:4 до 4:1' in invalid_state[3], invalid_state
        page.keyboard.press('Escape')
        assert page.locator('#profileExportMenu').is_hidden()

        # Route geometry update reloads the profile; closing the route hides it.
        before = page.locator('#profileSummary').inner_text()
        page.click('#routeAddPoint')
        page.mouse.click(640, 350)
        page.wait_for_function("!$('profileStatus').hidden && $('profileStatus').textContent.includes('Построение маршрута')", timeout=5000)
        wait_chart(page)
        page.wait_for_function("$('profileSummary').textContent.includes('Длина')", timeout=8000)
        assert len(reqs) == 2
        assert page.locator('#profileSummary').inner_text() != before
        # Saving the route keeps the profile open on the created path; close hides it.
        page.click('#routeSave')
        page.wait_for_function("rows.some(r=>r.kind==='path'&&r.name.startsWith('Маршрут'))", timeout=8000)
        page.wait_for_function("!$('profilePanel').hidden && $('editProfileToggle').checked && $('profileTitle').textContent.startsWith('Маршрут')", timeout=8000)
        page.click('#profileClose')
        assert page.locator('#profilePanel').is_hidden() and not page.locator('#editProfileToggle').is_checked()
        assert not errors, errors
        ctx.close()
    finally:
        srv.shutdown()
        browser.close()
    print('route profile OK', flush=True)


def editor_flow(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    srv, _ = perf.start_server()
    try:
        url = f'http://127.0.0.1:{port}/index.html'
        ctx, page, errors = perf.open_page(
            browser, url, perf.Recorder(), library=make_rows(),
            layers={'space': False, 'terrain': False, 'contours': False, 'base': 'satellite'},
            options={'graphicsQuality': 'low', 'startup': 'don'}, viewport=(1280, 780))
        page.evaluate('atlasReady')
        page.set_default_timeout(12000)

        # Saved line: checkbox in editor card, profile panel, close/uncheck sync.
        page.evaluate("startShapeEdit(rows.find(r=>r.id==='line1'))")
        page.locator('#editorBar').wait_for(state='visible')
        assert page.locator('#editProfileRow').is_visible()
        page.click('#editProfileToggle')
        wait_chart(page)
        assert page.locator('#profileTitle').inner_text() == 'Линия <тест> & "1"'
        assert 'Длина' in page.locator('#profileSummary').inner_text()
        # Export escapes object names in SVG and HTML.
        page.click('#profileExport')
        page.click('[data-profile-format="html"]')
        fname, html = save_download(page, '#profileDownload')
        assert fname.endswith('.html') and 'height-16x9.html' in fname, fname
        html_text = html.decode('utf-8')
        assert '&lt;тест&gt; &amp; &quot;1&quot;' in html_text and '<тест>' not in html_text and '<img' not in html_text
        page.click('#profileExport')
        page.click('[data-profile-format="svg"]')
        fname, svg = save_download(page, '#profileDownload')
        svg_text = svg.decode('utf-8')
        ET.fromstring(svg_text)
        assert '&lt;тест&gt; &amp; &quot;1&quot;' in svg_text and '<тест>' not in svg_text

        # Switching to a polygon hides the line profile and its checkbox.
        page.evaluate("startShapeEdit(rows.find(r=>r.id==='poly1'))")
        page.locator('#editorBar').wait_for(state='visible')
        assert page.locator('#editProfileRow').is_hidden()
        assert page.locator('#profilePanel').is_hidden()

        # Saved path: works too.
        page.evaluate("startShapeEdit(rows.find(r=>r.id==='path1'))")
        page.locator('#editorBar').wait_for(state='visible')
        assert page.locator('#editProfileRow').is_visible()
        page.click('#editProfileToggle')
        wait_chart(page)
        assert page.locator('#profileTitle').inner_text() == 'Путь 1'
        # Close button hides panel and unchecks the source checkbox.
        page.click('#profileClose')
        assert page.locator('#profilePanel').is_hidden()
        assert not page.locator('#editProfileToggle').is_checked()
        assert page.locator('#editorBar').is_visible()

        # Draft path: checkbox is available after two points and survives finishing.
        page.evaluate("stopShapeEdit();choose('path');addVertex([37.615,55.752]);addVertex([37.622,55.757])")
        page.wait_for_function("route.length===2 && !$('editProfileRow').hidden", timeout=5000)
        page.click('#editProfileToggle')
        wait_chart(page)
        page.click('#finish')
        page.wait_for_function("rows.some(r=>r.kind==='path'&&r.pts.length===2&&r.name.startsWith('Путь'))", timeout=8000)
        page.wait_for_function("!$('profilePanel').hidden && $('editProfileToggle').checked", timeout=8000)
        assert page.locator('#profileTitle').inner_text().startswith('Путь')

        # Ruler/line creation: after second point the saved line card shows the profile checkbox.
        page.evaluate("stopShapeEdit();choose('line');addVertex([37.61,55.75]);addVertex([37.63,55.764])")
        page.wait_for_function("rows.filter(r=>r.kind==='line').length===2 && editId", timeout=8000)
        page.wait_for_function("!$('editProfileRow').hidden", timeout=5000)
        page.click('#editProfileToggle')
        wait_chart(page)
        assert 'Длина' in page.locator('#profileSummary').inner_text()
        assert page.locator('#profileTitle').inner_text().startswith('Линия')
        assert not errors, errors
        ctx.close()

        # Light theme, mobile width: panel fits viewport, no overflow.
        ctx, page, errors = perf.open_page(
            browser, url, perf.Recorder(), library=make_rows(), theme='light', viewport=(390, 760),
            layers={'space': False, 'terrain': False, 'contours': False, 'base': 'satellite'},
            options={'graphicsQuality': 'low', 'startup': 'don'})
        page.evaluate('atlasReady')
        page.set_default_timeout(12000)
        page.evaluate("startShapeEdit(rows.find(r=>r.id==='line1'))")
        page.locator('#editorBar').wait_for(state='visible')
        page.click('#editProfileToggle')
        wait_chart(page)
        art = perf.ROOT / 'artifacts' / 'profile'
        art.mkdir(parents=True, exist_ok=True)
        page.wait_for_timeout(250)
        panel = page.locator('#profilePanel').bounding_box()
        assert panel['x'] >= 0 and panel['x'] + panel['width'] <= 390, panel
        assert panel['y'] >= 0 and panel['y'] + panel['height'] <= 760, panel
        editor = page.locator('#editorBar').bounding_box()
        assert panel['y'] >= editor['y'] + editor['height'] - 2 or editor['y'] >= panel['y'] + panel['height'] - 2, (editor, panel)
        page.screenshot(path=str(art / 'line-light-mobile.png'))
        page.click('#profileExport')
        menu = page.locator('#profileExportMenu').bounding_box()
        assert menu['x'] >= 0 and menu['x'] + menu['width'] <= 390, menu
        assert menu['y'] >= 0 and menu['y'] + menu['height'] <= 760, menu
        page.screenshot(path=str(art / 'line-light-mobile-export.png'))
        assert not errors, errors
        ctx.close()
    finally:
        srv.shutdown()
        browser.close()
    print('editor profile OK', flush=True)


def error_flow(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    srv, _ = perf.start_server()
    try:
        url = f'http://127.0.0.1:{port}/index.html'
        ctx, page, errors = perf.open_page(
            browser, url, perf.Recorder(), library=make_rows(),
            layers={'space': False, 'terrain': False, 'contours': False, 'base': 'satellite'},
            options={'graphicsQuality': 'low', 'startup': 'don'}, viewport=(1280, 780))
        ctx.route('**/elevation-tiles-prod/**', lambda r: r.fulfill(status=500, body=b''))
        page.evaluate('atlasReady')
        page.evaluate("startShapeEdit(rows.find(r=>r.id==='line1'))")
        page.locator('#editorBar').wait_for(state='visible')
        page.click('#editProfileToggle')
        page.wait_for_function("!$('profileStatus').hidden && $('profileStatus').classList.contains('is-error')", timeout=10000)
        assert 'Не удалось получить высоты' in page.locator('#profileStatus').inner_text()
        assert page.locator('#profileStatus').get_by_role('button', name='Повторить').is_visible()
        assert page.locator('#profileExport').is_disabled()
        assert page.locator('#profilePanel').is_visible()
        page.click('#editProfileToggle')
        assert page.locator('#profilePanel').is_hidden()
        assert not errors, errors
        ctx.close()
    finally:
        srv.shutdown()
        browser.close()
    print('profile error OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            route_flow(pw, port)
            editor_flow(pw, port)
            error_flow(pw, port)
        finally:
            srv.shutdown()
