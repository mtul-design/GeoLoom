# -*- coding: utf-8 -*-
import functools, threading, sys, math
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import tempfile
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(tempfile.gettempdir()) / 'geoloom-export-prototype'
OUT.mkdir(parents=True, exist_ok=True)

class H(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
class S(ThreadingHTTPServer):
    daemon_threads = True
    def handle_error(self, *a): pass

srv = S(("127.0.0.1", 0), functools.partial(H, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{srv.server_address[1]}/prototypes/export-redesign/index.html"

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx = browser.new_context(viewport={'width': 1360, 'height': 860}, device_scale_factor=1)
    p = ctx.new_page()
    errors = []
    p.on('pageerror', lambda e: errors.append('PAGEERROR ' + str(e)))
    p.on('console', lambda m: errors.append('CONSOLE ' + m.type + ': ' + m.text) if m.type in ('error', 'warning') else None)
    p.goto(url, wait_until='load')
    p.wait_for_function("() => window.__exportProto && window.__exportProto.getLayout() && window.__exportProto.getLayout().watermark", timeout=10000)
    p.wait_for_timeout(500)

    def geom():
        return p.evaluate("() => ({state: __exportProto.getState(), layout: __exportProto.getLayout(), selected: __exportProto.getSelected(), hover: __exportProto.getHover()})")
    def canvas_rect():
        return p.locator('#previewCanvas').bounding_box()
    def mm_to_client(x, y, g=None):
        g = g or geom(); r = canvas_rect()
        fm = {'A3': [297, 420], 'A4': [210, 297], 'A5': [148, 210], 'Letter': [215.9, 279.4]}
        a, b = fm[g['state']['format']]
        W, H = (b, a) if g['state']['orientation'] == 'landscape' else (a, b)
        return r['x'] + x / W * r['width'], r['y'] + y / H * r['height'], r, W, H
    def set_range(sel, value):
        p.locator(sel).evaluate("(el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }", value)
        p.wait_for_timeout(80)
    def drag_mm(x1, y1, x2, y2, steps=6, alt=False):
        g = geom(); cx, cy, r, W, H = mm_to_client(x1, y1, g)
        tx = cx + (x2 - x1) / W * r['width']; ty = cy + (y2 - y1) / H * r['height']
        p.mouse.move(cx, cy); p.mouse.down()
        if alt: p.keyboard.down('Alt')
        p.mouse.move(tx, ty, steps=steps)
        if alt: p.keyboard.up('Alt')
        p.mouse.up(); p.wait_for_timeout(120)
    def click_mm(x, y):
        cx, cy, *_ = mm_to_client(x, y)
        p.mouse.click(cx, cy); p.wait_for_timeout(120)

    g = geom()
    assert g['state']['style'] == 'atlas'
    assert g['state']['mapTint'] == 0 and g['state']['show']['title'] is True
    assert g['layout']['watermark'] is not None
    assert p.locator('.style-tile').count() == 10
    assert p.locator('#styleCaption').count() == 0  # лишние подписи под стилями убраны
    assert p.locator('.mx-tabs button').count() == 5
    assert p.locator('#knifeBtn').count() == 0
    assert p.locator('#objOpacity').count() == 0 and p.locator('#objRotate').count() == 0
    style_scroll = p.evaluate("() => {const e=document.querySelector('#panelStyle'); return [e.clientHeight, e.scrollHeight];}")
    print('initial OK; style panel scroll', style_scroll)
    p.screenshot(path=str(OUT / 'v2-main.png'))

    # --- Style default doesn't tint map; tint slider does ---
    p.click('.style-tile[data-style="engineering"]'); p.wait_for_timeout(220)
    g = geom(); assert g['state']['style'] == 'engineering' and g['state']['mapTint'] == 0
    set_range('#mapTintRange', 100)
    assert geom()['state']['mapTint'] == 100 and p.inner_text('#mapTintOut') == '100%'
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v2-engineering-tint100.png'))
    set_range('#mapTintRange', 0)
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v2-engineering-tint0.png'))
    p.click('#tabStyle'); p.click('.style-tile[data-style="atlas"]'); p.wait_for_timeout(200)
    print('style tint default 0/slider OK')

    # --- Поля карты независимо с каждой стороны ---
    p.click('#resetAllBtn'); p.wait_for_timeout(220)
    p.click('#tabSheet'); p.wait_for_timeout(80)
    def set_margin(sel, value):
        p.fill(sel, str(value)); p.locator(sel).dispatch_event('change'); p.wait_for_timeout(90)
    set_margin('#marginTop', 28); set_margin('#marginRight', 6); set_margin('#marginBottom', 18); set_margin('#marginLeft', 36)
    g = geom(); F = g['layout']['F']
    assert abs(F['x'] - 36) < 0.01 and abs(F['y'] - 28) < 0.01, F
    assert abs(F['w'] - (297 - 36 - 6)) < 0.01 and abs(F['h'] - (210 - 28 - 18)) < 0.01, F
    assert g['layout']['mapRect'] == F
    assert p.input_value('#marginTop') == '28' and p.input_value('#marginLeft') == '36'
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v3-margins.png'))
    p.click('#resetAllBtn'); p.wait_for_timeout(220)
    print('margins per side OK')

    # --- Приближение редактора: колесо мыши и кнопки + / − без компаса ---
    assert p.locator('#zoomInBtn').is_visible() and p.locator('#zoomOutBtn').is_visible()
    assert p.locator('.mx-zoom .mx-zoom-btn').count() == 2
    assert p.locator('#zoomOutBtn').is_disabled() and not p.locator('#zoomInBtn').is_disabled()
    base_rect = canvas_rect()
    p.click('#zoomInBtn'); p.wait_for_timeout(160)
    z1 = geom()['state']['stage']['zoom']; assert 1.2 <= z1 <= 1.3, z1
    assert geom()['state']['map']['scale'] == 1  # масштаб карты не тронут — приближается весь лист
    big_rect = canvas_rect(); assert big_rect['width'] > base_rect['width'] * 1.2, (base_rect, big_rect)
    p.click('#zoomOutBtn'); p.wait_for_timeout(160)
    assert abs(geom()['state']['stage']['zoom'] - 1) < 1e-6 and p.locator('#zoomOutBtn').is_disabled()
    g = geom(); F = g['layout']['F']; cx, cy, *_ = mm_to_client(F['x'] + F['w'] / 2, F['y'] + F['h'] / 2, g)
    p.mouse.move(cx, cy); p.mouse.wheel(0, -360); p.wait_for_timeout(160)
    zw = geom()['state']['stage']['zoom']; assert zw > 1.3, zw
    assert geom()['state']['map']['scale'] == 1
    # панорамирование вида: Space + перетаскивание
    cx0 = geom()['state']['stage']['cx']; cy0 = geom()['state']['stage']['cy']
    p.keyboard.down('Space'); p.mouse.move(cx, cy); p.mouse.down(); p.mouse.move(cx + 70, cy + 40, steps=5); p.mouse.up(); p.keyboard.up('Space'); p.wait_for_timeout(120)
    gs = geom()['state']['stage']; assert gs['cx'] < cx0 - 0.02 and gs['cy'] < cy0 - 0.02, (gs, cx0, cy0)
    p.mouse.move(cx, cy); p.mouse.wheel(0, 2400); p.wait_for_timeout(160)
    assert abs(geom()['state']['stage']['zoom'] - 1) < 1e-6
    assert abs(geom()['state']['stage']['cx'] - 0.5) < 1e-6
    p.click('#resetAllBtn'); p.wait_for_timeout(220)
    print('editor wheel zoom + buttons + pan OK')

    # --- Title / legend hide chips ---
    p.click('.chip[data-toggle="legend"]'); p.wait_for_timeout(100)
    assert geom()['layout']['legend'] is None
    p.click('.chip[data-toggle="legend"]'); p.wait_for_timeout(100)
    assert geom()['layout']['legend'] is not None
    p.click('.chip[data-toggle="title"]'); p.wait_for_timeout(100)
    assert geom()['layout']['title'] is None and geom()['state']['show']['title'] is False
    # object pick title disabled while hidden
    p.click('#tabObject'); p.wait_for_timeout(80)
    assert p.locator('#objectPick [data-select="title"]').is_disabled()
    p.click('.chip[data-toggle="title"]'); p.wait_for_timeout(100)
    assert geom()['layout']['title'] is not None
    print('title/legend hide OK')

    # --- House color picker: presets + custom HSV + Cancel/Apply ---
    p.click('#tabStyle'); p.wait_for_timeout(80)
    p.click('#paperPick'); p.wait_for_timeout(120)
    assert p.locator('#colorPop').is_visible()
    assert p.locator('#cpHsv').is_visible()  # atlas paper not in the 14 presets → custom expanded
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v2-color-pop.png'))
    sw = p.locator('#colorSwatches .color-swatch').nth(12)  # #f5e8bc
    sw.click(); p.wait_for_timeout(150)
    assert geom()['state']['paper'] == '#f5e8bc', geom()['state']['paper']
    assert p.locator('#colorPop').is_visible()  # draft preview stays open until Apply
    p.click('#cpApply'); p.wait_for_timeout(150)
    assert not p.locator('#colorPop').is_visible()
    assert geom()['state']['paper'] == '#f5e8bc' and p.inner_text('#paperHex') == '#F5E8BC'
    # cancel reverts live preview
    p.click('#paperPick'); p.wait_for_timeout(80)
    p.locator('#colorSwatches .color-swatch').nth(6).click(); p.wait_for_timeout(100)
    assert geom()['state']['paper'] == '#2563eb'
    p.click('#cpCancel'); p.wait_for_timeout(140)
    assert not p.locator('#colorPop').is_visible() and geom()['state']['paper'] == '#f5e8bc'
    # custom hex + hue/sv editing
    p.click('#paperPick'); p.wait_for_timeout(80)
    assert not p.locator('#cpHsv').is_visible()  # preset color → "Свой цвет" свёрнут
    p.click('#cpMore'); p.wait_for_timeout(80); assert p.locator('#cpHsv').is_visible()
    p.fill('#paperHexInput', '#e3d5c0'); p.wait_for_timeout(150)
    assert geom()['state']['paper'] == '#e3d5c0'
    # collapse/expand "Свой цвет"
    p.click('#cpMore'); p.wait_for_timeout(80); assert not p.locator('#cpHsv').is_visible()
    p.click('#cpMore'); p.wait_for_timeout(80); assert p.locator('#cpHsv').is_visible()
    # drag SV field and change hue
    svbox = p.locator('#cpSv').bounding_box()
    p.mouse.move(svbox['x'] + svbox['width'] * 0.5, svbox['y'] + svbox['height'] * 0.4); p.mouse.down()
    p.mouse.move(svbox['x'] + svbox['width'] * 0.8, svbox['y'] + svbox['height'] * 0.2, steps=4); p.mouse.up(); p.wait_for_timeout(120)
    assert geom()['state']['paper'] != '#e3d5c0'
    set_range('#cpHue', 210)
    assert geom()['state']['paper'].startswith('#')
    p.fill('#paperHexInput', 'zzzzzz'); p.wait_for_timeout(80)
    assert 'is-invalid' in (p.locator('#paperHexInput').get_attribute('class') or '')
    p.keyboard.press('Escape'); p.wait_for_timeout(120)
    assert not p.locator('#colorPop').is_visible()
    p.click('#paperReset'); p.wait_for_timeout(140)
    assert geom()['state']['paper'] is None and geom()['state']['style'] == 'atlas'
    print('color picker OK')

    # --- Selecting object on canvas switches to Object tab; per-object radius ---
    g = geom(); lb = g['layout']['legend']
    click_mm(lb['x'] + lb['w'] / 2, lb['y'] + lb['h'] / 2)
    g = geom(); assert g['selected'] == 'legend'
    assert p.locator('#panelObject').is_visible() and p.locator('#objectProps').is_visible()
    assert p.inner_text('#objName') == 'Легенда'
    assert p.locator('#objectPick [data-select="legend"]').get_attribute('aria-pressed') == 'true'
    set_range('#objRadius', 3.2)
    assert abs(geom()['state']['radii']['legend'] - 3.2) < 1e-6 and p.inner_text('#objRadiusOut') == '3,2 мм'
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v2-legend-selected.png'))
    # title radius
    p.click('#objectPick [data-select="title"]'); p.wait_for_timeout(100)
    assert geom()['selected'] == 'title'
    set_range('#objRadius', 2.5)
    assert abs(geom()['state']['radii']['title'] - 2.5) < 1e-6
    # scale radius
    p.click('#objectPick [data-select="scale"]'); p.wait_for_timeout(100)
    set_range('#objRadius', 1.8)
    assert abs(geom()['state']['radii']['scale'] - 1.8) < 1e-6
    # watermark radius
    p.click('#objectPick [data-select="watermark"]'); p.wait_for_timeout(100)
    set_range('#objRadius', 3.0)
    assert abs(geom()['state']['radii']['watermark'] - 3.0) < 1e-6
    print('per-object radius OK')

    # --- Resize handle: click increments, drag scales, dblclick resets ---
    p.click('#objectPick [data-select="legend"]'); p.wait_for_timeout(120)
    g = geom(); b = g['layout']['legend']; hx, hy = b['x'] + b['w'], b['y']
    cx, cy, *_ = mm_to_client(hx, hy, g)
    p.mouse.move(cx, cy); p.wait_for_timeout(100)
    assert geom()['hover'] == 'legend', geom()
    p.mouse.click(cx, cy); p.wait_for_timeout(150)
    sc = geom()['state']['scales']['legend']; assert abs(sc - 1) < 1e-6, sc
    # drag handle outward along the diagonal from top-left anchor
    g = geom(); b = g['layout']['legend']; hx, hy = b['x'] + b['w'], b['y']
    cx, cy, r, W, H = mm_to_client(hx, hy, g)
    p.mouse.move(cx, cy); p.mouse.down(); p.mouse.move(cx + 55, cy - 34, steps=6); p.mouse.up(); p.wait_for_timeout(150)
    sc2 = geom()['state']['scales']['legend']; assert sc2 > sc + 0.1, (sc, sc2)
    # snapshot with selection + handle + resize HUD? handle remains
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v2-legend-resized.png'))
    # double click handle resets to 100%
    g = geom(); b = g['layout']['legend']; hx, hy = b['x'] + b['w'], b['y']
    cx, cy, *_ = mm_to_client(hx, hy, g)
    p.mouse.dblclick(cx, cy); p.wait_for_timeout(180)
    assert abs(geom()['state']['scales']['legend'] - 1) < 1e-6, geom()['state']['scales']
    print('resize handle click/drag/dblclick OK')

    # --- Free positioning onto margins (outside map frame) ---
    p.click('#objReset'); p.wait_for_timeout(120)
    p.click('#resetLayoutBtn') if p.locator('#resetLayoutBtn').is_visible() else None
    p.wait_for_timeout(100)
    g = geom(); lb = g['layout']['legend']; F = g['layout']['F']
    # move legend into left paper margin by dragging; target top-left = (1.2, 130) -> snaps x to 0
    drag_mm(lb['x'] + lb['w'] / 2, lb['y'] + lb['h'] / 2, 1.2 + lb['w'] / 2, 130 + lb['h'] / 2)
    g = geom(); lb = g['layout']['legend']
    assert lb['x'] < F['x'] - 5, (lb, F)
    assert lb['y'] == 130 or abs(lb['y'] - 130) < 0.01, lb
    # drag to bottom paper margin (bottom beyond frame)
    drag_mm(lb['x'] + lb['w'] / 2, lb['y'] + lb['h'] / 2, 90, 215)
    g = geom(); lb = g['layout']['legend']; F = g['layout']['F']; W, H = g['state'] and (297, 210)
    assert lb['y'] + lb['h'] > F['y'] + F['h'] - 0.1, (lb, F)
    assert lb['y'] + lb['h'] <= 210.01 and lb['x'] >= 0
    print('objects can move outside map frame onto margins OK', round(lb['x'], 1), round(lb['y'], 1))
    # Reset object via Object tab
    p.click('#objReset'); p.wait_for_timeout(120)
    g = geom(); assert g['layout']['legend']['x'] == 17.2 and abs(g['layout']['legend']['y'] + g['layout']['legend']['h'] - (210 - 12 - 9.8)) < 0.1, g['layout']['legend']

    # --- Object-to-object guide snapping ---
    # Move legend to an exact arbitrary position via Object X/Y inputs: x=80, y=130
    p.click('#objectPick [data-select="legend"]'); p.wait_for_timeout(80)
    p.fill('#objX', '80'); p.locator('#objX').dispatch_event('change'); p.wait_for_timeout(80)
    p.fill('#objY', '130'); p.locator('#objY').dispatch_event('change'); p.wait_for_timeout(100)
    g = geom(); assert abs(g['layout']['legend']['x'] - 80) < 0.05 and abs(g['layout']['legend']['y'] - 130) < 0.05, g['layout']['legend']
    p.click('#objectPick [data-select="title"]'); p.wait_for_timeout(80)
    g = geom(); tb = g['layout']['title']; lb = g['layout']['legend']
    # drag title so its left edge aligns with legend left edge (80 + 0.6, within tolerance)
    drag_mm(tb['x'] + tb['w'] / 2, tb['y'] + tb['h'] / 2, 80.6 + tb['w'] / 2, 60 + tb['h'] / 2)
    g2 = geom(); nt = g2['layout']['title']
    assert abs(nt['x'] - lb['x']) < 0.05, (nt, lb)
    print('object-to-object guide snap OK', nt['x'], lb['x'])

    # --- Grid 5 mm snapping ---
    p.click('.chip[data-toggle="grid"]'); p.wait_for_timeout(100)
    assert geom()['state']['show']['grid'] is True
    g = geom(); tb = g['layout']['title']
    # target top-left (112.4, 100.1) — away from guides
    drag_mm(tb['x'] + tb['w'] / 2, tb['y'] + tb['h'] / 2, 112.4 + tb['w'] / 2, 100.1 + tb['h'] / 2)
    nt = geom()['layout']['title']
    # could snap to a guide if nearby; ensure at least one axis is multiple of 5
    assert abs(nt['x'] % 5) < 0.02 or abs(nt['y'] % 5) < 0.02, nt
    p.click('.chip[data-toggle="grid"]'); p.wait_for_timeout(80)
    print('grid snap OK', round(nt['x'], 2), round(nt['y'], 2))

    # --- Legend items reorder/hide ---
    p.click('#resetAllBtn'); p.wait_for_timeout(250)
    p.click('#tabObject'); p.wait_for_timeout(80)
    p.click('#objectPick [data-select="legend"]'); p.wait_for_timeout(120)
    p.evaluate("() => { const f=document.querySelector('#objContentFold'); if (f) f.open = true; }"); p.wait_for_timeout(60)
    assert p.locator('#legendItemsWrap').is_visible()
    assert p.locator('#legendItemsList .legend-order-row').count() == 3
    first_label = p.locator('#legendItemsList .legend-order-label').first.inner_text()
    p.locator('#legendItemsList .legend-order-row').first.locator('button[data-action="down"]').click(); p.wait_for_timeout(150)
    g = geom(); assert g['state']['legendOrder'][0] == 'elev', g['state']['legendOrder']
    assert [s['id'] for s in g['layout']['legendPlan']['items']] == ['elev', 's2', 'route'], [s['id'] for s in g['layout']['legendPlan']['items']]
    # hide first item via eye
    p.locator('#legendItemsList .legend-order-row').first.locator('button[data-action="toggle"]').click(); p.wait_for_timeout(120)
    g = geom(); assert g['state']['legendHidden'] == ['elev'], g['state']['legendHidden']
    assert [s['id'] for s in g['layout']['legendPlan']['items']] == ['s2', 'route']
    # show again
    p.locator('#legendItemsList .legend-order-row').first.locator('button[data-action="toggle"]').click(); p.wait_for_timeout(120)
    # legend title toggle
    p.locator('#legendTitleToggle').uncheck(); p.wait_for_timeout(100)
    assert geom()['state']['legendTitle'] is False
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v2-legend-items.png'))
    p.locator('#legendTitleToggle').check(); p.wait_for_timeout(100)
    print('legend items reorder/hide/title OK')

    # --- Нож убран из прототипа ---
    assert p.locator('#knifeBtn').count() == 0
    p.click('#resetAllBtn'); p.wait_for_timeout(220)
    p.click('#tabObject'); p.click('#objectPick [data-select="scale"]'); p.wait_for_timeout(100)
    assert p.locator('#objRadius').is_visible()

    # --- Coordinate labels + font size + font family + placement + magnetic ---
    p.click('#tabText'); p.wait_for_timeout(80)
    p.evaluate("() => { const f=document.querySelector('#coordTextFold'); if (f) f.open = true; }"); p.wait_for_timeout(60)
    set_range('#coordFontRange', 3.2)
    assert abs(geom()['state']['coordFont'] - 3.2) < 1e-6 and p.inner_text('#coordFontOut') == '3,2 мм'
    p.select_option('#coordFontFamily', 'serif'); p.select_option('#coordWeight', '700')
    p.click('#coordPlaceSeg button[data-coord-place="frame"]')
    set_range('#coordOffsetX', -6); set_range('#coordOffsetY', -4)
    g = geom(); cs = g['state']
    assert cs['coordFontFamily'] == 'serif' and cs['coordWeight'] == 700 and cs['coordPlace'] == 'frame', cs
    assert abs(cs['coordOffsetX'] + 6) < 1e-6 and abs(cs['coordOffsetY'] + 4) < 1e-6, cs
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v3-coord-frame.png'))
    p.click('#coordPlaceSeg button[data-coord-place="inside"]')
    set_range('#coordOffsetX', 0); set_range('#coordOffsetY', 0)
    p.select_option('#coordFontFamily', 'auto'); p.select_option('#coordWeight', '600')
    p.locator('#coordGridToggle').uncheck(); p.wait_for_timeout(80); assert geom()['state']['show']['coordGrid'] is False
    p.locator('#coordGridToggle').check(); p.wait_for_timeout(80)
    p.click('.chip[data-toggle="mag"]'); p.wait_for_timeout(120)
    assert geom()['state']['show']['mag'] is True
    p.click('#tabObject'); p.click('#objectPick [data-select="north"]'); p.wait_for_timeout(100)
    p.evaluate("() => { const a=document.querySelector('#objAppearanceFold'), c=document.querySelector('#objContentFold'); if (a) a.open=true; if (c) c.open=true; }"); p.wait_for_timeout(60)
    assert p.locator('#declinationRange').count() == 0 and p.locator('#objMagnetWrap').count() == 0
    assert p.locator('#objNorthMag').is_checked() and p.locator('#objNorthMag').is_visible()
    center_dec = p.evaluate("() => __exportProto.magCenter()")
    assert 3.9 < center_dec < 4.4, center_dec
    # WMM2025 test values NOAA (80N, 0E, 2025 -> +1.2815; 0N, 120E -> -0.1583)
    t1 = p.evaluate("() => __exportProto.magDeclination(80, 0, 2025)")
    t2 = p.evaluate("() => __exportProto.magDeclination(0, 120, 2025)")
    assert abs(t1 - 1.2815) < 0.01 and abs(t2 + 0.1583) < 0.01, (t1, t2)
    assert 'WMM2025' in p.inner_text('#magNote')
    rows = p.locator('#objInkRow .mini-swatch').count()
    assert rows == 6
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v3-magnetic.png'))
    p.click('.chip[data-toggle="mag"]'); p.wait_for_timeout(80)
    print('coordinate labels / font / WMM magnetic OK')

    # --- Расширенные настройки объектов: шрифт, цвета, поворот, слой, блокировка, масштаб ---
    p.click('#resetAllBtn'); p.wait_for_timeout(240)
    p.click('#tabObject'); p.click('#objectPick [data-select="title"]'); p.wait_for_timeout(100)
    p.evaluate("() => { const a=document.querySelector('#objAppearanceFold'), c=document.querySelector('#objContentFold'); if (a) a.open=true; if (c) c.open=true; }"); p.wait_for_timeout(60)
    base_title = geom()['layout']['title']
    assert p.locator('.obj-specific[data-obj-only="title"]').is_visible()
    assert not p.locator('.obj-specific[data-obj-only="legend"]').is_visible()
    # свой цвет через общий компонент выбора цвета (HEX + HSV), не только пресеты
    p.click('#objInkRow .obj-color-more'); p.wait_for_timeout(120)
    assert p.locator('#colorPop').is_visible() and p.inner_text('#cpTitle') == 'Цвет текста / знака'
    assert p.locator('#cpHsv').is_visible() and p.locator('#cpAuto').is_visible()
    p.fill('#paperHexInput', '#c77dff'); p.wait_for_timeout(120)
    assert geom()['state']['objStyles']['title']['ink'] == '#c77dff'
    p.click('#cpApply'); p.wait_for_timeout(120)
    assert not p.locator('#colorPop').is_visible() and geom()['state']['objStyles']['title']['ink'] == '#c77dff'
    p.click('#objAccentRow .obj-color-more'); p.wait_for_timeout(100)
    assert p.locator('#colorPop').is_visible() and p.inner_text('#cpTitle') == 'Цвет акцента'
    p.fill('#paperHexInput', '#e3d5c0'); p.wait_for_timeout(100)
    assert geom()['state']['objStyles']['title']['accentColor'] == '#e3d5c0'
    p.click('#cpAuto'); p.wait_for_timeout(120)
    assert not p.locator('#colorPop').is_visible() and geom()['state']['objStyles']['title']['accentColor'] == ''
    # отмена возвращает прежний свой цвет
    p.click('#objInkRow .obj-color-more'); p.wait_for_timeout(100)
    assert p.input_value('#paperHexInput') == '#C77DFF'
    p.fill('#paperHexInput', '#123456'); p.wait_for_timeout(100)
    p.click('#cpCancel'); p.wait_for_timeout(120)
    assert geom()['state']['objStyles']['title']['ink'] == '#c77dff'
    p.select_option('#objFontFamily', 'mono'); p.select_option('#objTitleWeight', 'regular')
    set_range('#objFontScale', 130)
    p.locator('#objTitleItalic').check(); p.locator('#objTitleUpper').check(); p.locator('#objTitleSub').uncheck()
    p.select_option('#objTitleAlign', 'right')
    p.locator('#objFill').uncheck(); p.locator('#objBorder').uncheck(); p.locator('#objAccent').uncheck()
    p.locator('#objInkRow .mini-swatch').nth(4).click(); p.locator('#objAccentRow .mini-swatch').nth(3).click()
    g = geom(); o = g['state']['objStyles']['title']
    assert o['font'] == 'mono' and o['weight'] == 'regular' and o['italic'] and o['upper'] and not o['showSub'], o
    assert o['align'] == 'right' and not o['fill'] and not o['border'] and not o['accent'], o
    assert o['ink'] == '#1d6f8b' and o['accentColor'] == '#b84a1e', o
    assert abs(g['layout']['title']['h'] - base_title['h']) > 0.2
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v3-title-rich.png'))
    # блокировка запрещает перетаскивание
    p.locator('#objLock').check(); p.wait_for_timeout(80)
    tb = geom()['layout']['title']; x0, y0 = tb['x'], tb['y']
    drag_mm(x0 + tb['w'] / 2, y0 + tb['h'] / 2, x0 + tb['w'] / 2 - 25, y0 + tb['h'] / 2 + 15)
    tb2 = geom()['layout']['title']; assert abs(tb2['x'] - x0) < 0.01 and abs(tb2['y'] - y0) < 0.01, (tb, tb2)
    p.locator('#objLock').uncheck(); p.wait_for_timeout(80)
    # выравнивание по рамке и порядок слоя
    p.click('.obj-align-grid button[data-align="right"]'); p.wait_for_timeout(80)
    p.click('.obj-align-grid button[data-align="bottom"]'); p.wait_for_timeout(90)
    g = geom(); tb = g['layout']['title']; F = g['layout']['F']
    assert abs(tb['x'] + tb['w'] - (F['x'] + F['w'])) < 0.05, (tb, F)
    assert abs(tb['y'] + tb['h'] - (F['y'] + F['h'])) < 0.05, (tb, F)
    p.click('#objFront'); p.wait_for_timeout(70); assert geom()['state']['zOrder'][-1] == 'title'
    p.click('#objBack'); p.wait_for_timeout(70); assert geom()['state']['zOrder'][0] == 'title'
    assert p.locator('#objOpacity').count() == 0 and p.locator('#objRotate').count() == 0
    # видимость из инспектора синхронизируется с чипом
    p.locator('#objVisible').uncheck(); p.wait_for_timeout(100)
    g = geom(); assert g['layout']['title'] is None and g['state']['show']['title'] is False and g['selected'] is None
    p.click('.chip[data-toggle="title"]'); p.wait_for_timeout(100)
    assert geom()['layout']['title'] is not None
    p.click('#objectPick [data-select="title"]'); p.wait_for_timeout(80)
    p.click('#objReset'); p.wait_for_timeout(120)
    o = geom()['state']['objStyles']['title']
    assert o['font'] == 'auto' and o['ink'] == '' and o['showSub'] is True, o
    # легенда: плотность, кегли, подложка, шрифт
    p.click('#objectPick [data-select="legend"]'); p.wait_for_timeout(80)
    lh0 = geom()['layout']['legend']['h']
    p.select_option('#objLegendDensity', 'spacious'); set_range('#objLegendTitleScale', 130); set_range('#objFontScale', 115)
    p.select_option('#objFontFamily', 'sans')
    p.locator('#objFill').uncheck(); p.locator('#objBorder').uncheck(); p.locator('#objAccent').uncheck()
    g = geom(); lo = g['state']['objStyles']['legend']
    assert lo['density'] == 'spacious' and lo['titleScale'] == 130 and lo['fontScale'] == 115 and lo['font'] == 'sans', lo
    assert g['layout']['legend']['h'] > lh0 + 2, (lh0, g['layout']['legend'])
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v3-legend-rich.png'))
    # масштаб: численный/именованный/линейный/поперечный, несколько единиц
    p.click('#objectPick [data-select="scale"]'); p.wait_for_timeout(80)
    h_scale0 = geom()['layout']['scale']['h']
    p.locator('#scaleNamed').check(); p.locator('#scaleTransverse').check()
    p.locator('#scaleUnitMi').check(); p.locator('#scaleUnitFt').check(); p.locator('#scaleUnitNmi').check()
    p.select_option('#objScaleStyle', 'gradient'); set_range('#objScaleSegments', 5)
    p.locator('#objScaleLabels').uncheck(); p.locator('#objScaleTicks').uncheck()
    p.locator('#objAccentRow .mini-swatch').nth(5).click()
    g = geom(); so = g['state']['objStyles']['scale']; scfg = g['state']['scaleCfg']
    assert so['barStyle'] == 'gradient' and so['segments'] == 5 and so['labels'] is False and so['ticks'] is False and so['accentColor'] == '#d7a239', so
    assert scfg['named'] is True and scfg['transverse'] is True and all(u in scfg['units'] for u in ['km', 'mi', 'ft', 'nmi']), scfg
    assert g['layout']['scale']['h'] > h_scale0 + 8, (h_scale0, g['layout']['scale'])
    assert 'Авто: 1 :' in p.inner_text('#scaleAutoInfo')
    p.fill('#scaleManualDenom', '25000'); p.locator('#scaleManualDenom').dispatch_event('change'); p.wait_for_timeout(100)
    assert geom()['state']['scaleCfg']['manualDenom'] == 25000
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v5-scale-rich.png'))
    # север: схема трёх северов, истинный/магнитный/сеточный, склонение и сходимость
    p.click('#objectPick [data-select="north"]'); p.wait_for_timeout(80)
    p.select_option('#objNorthVariant', 'triad'); p.locator('#objNorthRing').uncheck(); p.locator('#objNorthLetter').uncheck()
    p.locator('#objNorthGrid').check(); p.locator('#objNorthMag').check(); p.wait_for_timeout(110)
    g = geom(); no = g['state']['objStyles']['north']; nc = g['state']['northCfg']
    assert no['variant'] == 'triad' and no['ring'] is False and no['letter'] is False, no
    assert nc['gridN'] is True and nc['trueN'] is True and nc['magnetic'] is True and g['state']['show']['mag'] is True, nc
    assert g['layout']['north']['w'] > 50, g['layout']['north']
    assert p.inner_text('#convValue').endswith('°') and p.inner_text('#magValue').endswith('В') or p.inner_text('#magValue').endswith('З')
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v5-north-triad.png'))
    p.locator('#objNorthMag').uncheck(); p.wait_for_timeout(90)
    assert geom()['state']['show']['mag'] is False
    # логотип: размер знака и подложка
    p.click('#objectPick [data-select="watermark"]'); p.wait_for_timeout(80)
    set_range('#objWatermarkLogo', 130)
    p.locator('#objFill').uncheck(); p.locator('#objBorder').uncheck()
    wo = geom()['state']['objStyles']['watermark']
    assert wo['logoScale'] == 130 and wo['fill'] is False and wo['border'] is False, wo
    assert p.locator('#objVisible').is_disabled()
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v3-object-rich.png'))
    p.click('#resetAllBtn'); p.wait_for_timeout(240)
    print('rich object inspector OK')

    # --- Watermark placement + scaling from Object tab ---
    p.click('#resetAllBtn'); p.wait_for_timeout(250)
    g = geom(); wm = g['layout']['watermark']; F = g['layout']['F']
    assert wm['y'] > F['y'] + F['h'] - 0.1, (wm, F)  # in bottom paper margin, outside map frame
    p.click('#tabObject'); p.wait_for_timeout(80)
    p.click('#objectPick [data-select="watermark"]'); p.wait_for_timeout(110)
    assert p.inner_text('#objName') == 'Логотип GeoLoom'
    set_range('#objScaleRange', 150)
    assert abs(geom()['state']['scales']['watermark'] - 1.5) < 1e-6
    p.locator('#exportDialog').screenshot(path=str(OUT / 'v2-watermark.png'))
    # hide is not offered for watermark; object exists even when title hidden
    p.click('.chip[data-toggle="title"]'); p.wait_for_timeout(100)
    assert geom()['layout']['watermark'] is not None
    print('watermark OK')

    # --- Tabs / sheet / text / theme / file / close still work ---
    p.click('#resetAllBtn'); p.wait_for_timeout(220)
    p.click('#tabSheet'); p.wait_for_timeout(80)
    p.select_option('#formatSel', 'A3'); p.wait_for_timeout(100); assert 'A3' in p.inner_text('#headMeta')
    p.click('#orientSeg button[data-orient="portrait"]'); p.wait_for_timeout(140); assert 'Книжная' in p.inner_text('#headMeta')
    p.click('#orientSeg button[data-orient="landscape"]'); p.select_option('#formatSel', 'A4'); p.wait_for_timeout(100)
    p.click('#tabText'); p.fill('#titleInput', 'Южный берег Крыма'); p.wait_for_timeout(120); assert geom()['state']['title'] == 'Южный берег Крыма'
    p.click('#fileSeg button[data-file="PDF"]'); p.wait_for_timeout(60); assert p.inner_text('#downloadBtn') == 'Скачать PDF'
    p.click('#downloadBtn'); p.wait_for_timeout(650); assert 'PDF' in p.inner_text('#toast')
    p.click('#cancelBtn'); p.wait_for_timeout(100); assert p.locator('#exportDialog').is_hidden()
    p.click('#reopenBtn'); p.wait_for_timeout(250); assert p.locator('#exportDialog').is_visible()
    p.click('#themeBtn'); p.wait_for_timeout(300); assert p.evaluate("document.documentElement.dataset.theme") == 'light'
    p.screenshot(path=str(OUT / 'v2-light.png'))
    p.click('#themeBtn'); p.wait_for_timeout(100)
    assert not errors, errors
    print('ALL V2 PROTOTYPE CHECKS OK')
    browser.close()
srv.shutdown()
