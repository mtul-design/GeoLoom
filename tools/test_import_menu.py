"""File -> Import GIS submenu: import types and own image picker."""
import io
import perf
from PIL import Image
from playwright.sync_api import sync_playwright


def png_bytes(w=64, h=32):
    buf = io.BytesIO()
    im = Image.new('RGB', (w, h), (40, 120, 200))
    for x in range(w // 2):
        for y in range(h):
            im.putpixel((x, y), (220, 80, 40))
    im.save(buf, format='PNG')
    return buf.getvalue()


def payload(name, mime, data):
    return {'name': name, 'mimeType': mime, 'buffer': data}


def run(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, p, errors = perf.open_page(browser, url, perf.Recorder(), library=[],
                                    layers={'space': False, 'terrain': False, 'contours': False})
    ev = p.evaluate
    ev('atlasReady')
    ev('ImageOverlay.ready')
    p.wait_for_function('typeof map !== "undefined" && map.loaded()')
    ev("map.jumpTo({center:[39.7,47.2],zoom:11,pitch:0,bearing:0})")
    p.wait_for_timeout(250)
    # No add button / section in the layer panel until an image exists.
    assert p.locator('#imageOverlayAdd').count() == 0
    assert not p.locator('#imageOverlaySection').is_visible()
    p.click('#layersBtn')
    assert 'Добавление' not in p.locator('#layersForm').inner_text() or not p.locator('#imageOverlaySection').is_visible()
    p.click('#hideLayers')

    # File menu has a nested import submenu with several types.
    p.locator('#menubar > button').first.click()
    assert p.locator('#commands .cmd-sub > button').inner_text().strip().startswith('Импорт в ГИС')
    sub = p.locator('#commands .cmd-submenu')
    toggle = p.locator('#commands .cmd-sub > button')
    toggle.hover()
    p.wait_for_function("!document.querySelector('#commands .cmd-submenu').hidden")
    texts = sub.locator('button').all_inner_texts()
    assert any('Таблицы и ГИС-файлы' in t for t in texts), texts
    assert any('Своё изображение на карту' in t for t in texts), texts
    # Clicking own-image import opens the file picker and adds the image through ImageOverlay.
    with p.expect_file_chooser() as fc:
        sub.locator('button', has_text='Своё изображение на карту').click()
    fc.value.set_files([payload('site.png', 'image/png', png_bytes())])
    p.wait_for_function("ImageOverlay.list().length===1 && ImageOverlay.selected()", timeout=15000)
    rec = ev("ImageOverlay.list()[0]")
    assert len(rec['corners']) == 4
    assert p.locator('#commands').is_hidden()
    p.click('#layersBtn')
    p.wait_for_selector('#imageOverlaySection')
    assert p.locator('#imageOverlaySection').is_visible()
    assert p.locator('#imageOverlayAdd').count() == 0
    assert 'Файл → Импорт в ГИС' in p.locator('#imageOverlayHint').inner_text()
    # Four corners x two coordinates are editable.
    for key in ('TL', 'TR', 'BR', 'BL'):
        assert p.locator(f'#imageOverlay{key}lat').is_visible() and p.locator(f'#imageOverlay{key}lon').is_visible()
    # Standard GIS import type still opens the existing wizard file picker.
    p.locator('#menubar > button').first.click()
    p.locator('#commands .cmd-sub > button').hover()
    with p.expect_file_chooser() as fc2:
        p.locator('#commands .cmd-submenu button', has_text='Таблицы и ГИС-файлы').click()
    assert '.geojson' in (fc2.value.element.get_attribute('accept') or '')
    fc2.value.set_files([])
    assert p.locator('#commands').is_hidden()
    assert not errors, errors
    ctx.close()
    browser.close()
    print('import menu OK')


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        srv.shutdown()
