# -*- coding: utf-8 -*-
import functools, threading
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
    p.wait_for_timeout(300)

    def geom(): return p.evaluate("() => ({state: __exportProto.getState(), layout: __exportProto.getLayout()})")
    def set_range(sel, value):
        p.locator(sel).evaluate("(el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }", value)
        p.wait_for_timeout(80)
    def set_num(sel, value):
        p.fill(sel, str(value)); p.locator(sel).dispatch_event('change'); p.wait_for_timeout(100)

    # --- 1. Stage 1 controls exist; removed things are gone ---
    assert p.locator('.mx-tabs button').count() == 5
    assert p.locator('#projSel option').count() == 6
    assert p.locator('#knifeBtn').count() == 0
    assert p.locator('#objOpacity').count() == 0 and p.locator('#objRotate').count() == 0
    g = geom(); assert g['state']['projection']['id'] == 'mercator' and g['state']['tiles']['lod'] == 8 and g['state']['tiles']['maxTiles'] == 120
    assert not p.locator('#objAppearanceFold').evaluate("e => e.open") and not p.locator('#objContentFold').evaluate("e => e.open")
    print('stage1 base UI OK')

    # --- 2. Real LOD / tile loading (EOX public tiles) ---
    p.click('#tabMap'); p.wait_for_timeout(100)
    assert p.locator('#mapSubTabs button').count() == 3
    assert p.locator('.map-subpanel:not([hidden])').count() == 1
    assert p.locator('.icon-chip').count() == 7 and p.locator('.icon-chip svg').count() == 7
    assert p.locator('#objectPick button svg').count() == 5
    assert p.evaluate("() => { const e=document.querySelector('#panelStyle'); return e.scrollHeight <= e.clientHeight + 1; }")
    p.click('#mapSubTabs [data-map-sub="tiles"]'); p.wait_for_timeout(100)
    assert p.locator('.map-subpanel:not([hidden])').count() == 1
    assert p.locator('#tilesEnabled').is_checked()
    p.wait_for_function("() => __exportProto.getMapDebug().tilePlanKey.startsWith('satellite|8|')", timeout=5000)
    p.wait_for_function("() => __exportProto.getMapDebug().tiles.loaded > 0", timeout=15000)
    d = p.evaluate("__exportProto.getMapDebug()")
    assert d['tilePlanKey'].startswith('satellite|8|'), d
    assert 'z8' in p.inner_text('#tileStatus') and ('тайлов' in p.inner_text('#tileStatus'))
    assert p.locator('#mapBadge').is_visible() and 'z8' in p.inner_text('#mapBadge')
    p.locator('#exportDialog').screenshot(path=str(OUT / 'stage1-tiles-z8-loading.png'))
    # lower target LOD to z6: only 12 tiles, wait until fully loaded
    set_range('#lodRange', 6)
    assert geom()['state']['tiles']['lod'] == 6
    p.wait_for_function("() => __exportProto.getMapDebug().tilePlanKey.startsWith('satellite|6|')", timeout=5000)
    p.wait_for_function("() => /Загружено: 12 \\/ 12 тайлов · z6/.test(document.querySelector('#tileStatus').textContent)", timeout=15000)
    p.wait_for_function("() => __exportProto.getMapDebug().mosaicKey.startsWith('satellite|6|')", timeout=5000)
    d = p.evaluate("__exportProto.getMapDebug()")
    assert d['tiles']['loaded'] >= 12 and d['mosaicKey'].startswith('satellite|6|'), d
    assert 'EOX Sentinel-2 cloudless' in p.inner_text('#tileSourceNote')
    p.locator('#exportDialog').screenshot(path=str(OUT / 'stage1-tiles-z6-loaded.png'))
    # disable real tiles -> local preview fallback and explicit badge/status
    p.locator('#tilesEnabled').uncheck(); p.wait_for_timeout(400)
    assert not geom()['state']['tiles']['enabled']
    assert 'локальный снимок' in p.inner_text('#tileStatus').lower()
    assert 'Локальный снимок' in p.inner_text('#mapBadge')
    assert p.evaluate("__exportProto.getMapDebug().tilePlanKey") == ''
    p.locator('#exportDialog').screenshot(path=str(OUT / 'stage1-offline-toggle.png'))
    print('real LOD tiles + local fallback OK')

    # --- 3. Projections ---
    p.click('#mapSubTabs [data-map-sub="projection"]'); p.wait_for_timeout(80)
    for pid in ['equirect', 'lcc', 'albers', 'stereo', 'utm']:
        p.select_option('#projSel', pid); p.wait_for_timeout(320)
        g = geom(); assert g['state']['projection']['id'] == pid, (pid, g['state']['projection'])
        assert p.inner_text('#projNote').strip() != ''
        rt = p.evaluate("""() => { const l=__exportProto.getLayout(), cx=l.F.x+l.F.w/2, cy=l.F.y+l.F.h/2; const g=__exportProto.pageToGeo(cx,cy); const q=__exportProto.geoToPage(g.lon,g.lat); return {g,q,cx,cy}; }""")
        assert abs(rt['q']['x'] - rt['cx']) < 0.05 and abs(rt['q']['y'] - rt['cy']) < 0.05, (pid, rt)
        assert -180 <= rt['g']['lon'] <= 180 and -89 <= rt['g']['lat'] <= 89, (pid, rt)
        if pid in ('lcc', 'stereo', 'utm'): p.locator('#exportDialog').screenshot(path=str(OUT / f'stage1-proj-{pid}.png'))
    # UTM / GK controls: auto zone + manual zone + system switch
    g = geom(); assert g['state']['projection']['params']['zone'] == 33 and g['state']['projection']['params']['lon0'] == 15
    p.select_option('#projSystem', 'gk'); p.wait_for_timeout(200)
    g = geom(); pr = g['state']['projection']['params']
    assert pr['system'] == 'gk' and pr['zone'] == 3 and pr['lon0'] == 15, pr
    set_num('#projZone', 7)
    g = geom(); pr = g['state']['projection']['params']
    assert pr['zone'] == 7 and pr['lon0'] == 39, pr
    p.click('#projAutoZone'); p.wait_for_timeout(150)
    assert geom()['state']['projection']['params']['zone'] == 3
    # convergence shown in north inspector should become non-zero for UTM center east of CM (or GK)
    p.click('#tabObject'); p.click('#objectPick [data-select="north"]'); p.wait_for_timeout(100)
    p.evaluate("() => { const a=document.querySelector('#objAppearanceFold'), c=document.querySelector('#objContentFold'); if (a) a.open=true; if (c) c.open=true; }"); p.wait_for_timeout(60)
    assert p.inner_text('#convValue').endswith('°') and p.inner_text('#magValue').endswith(('В', 'З'))
    # projection parameter change for LCC
    p.click('#tabMap'); p.select_option('#projSel', 'lcc'); p.wait_for_timeout(150)
    set_num('#projLon0', 20)
    assert abs(geom()['state']['projection']['params']['lon0'] - 20) < 1e-6
    p.select_option('#projSel', 'mercator'); p.wait_for_timeout(200)
    print('projections + parameters OK')

    # --- 4. Coordinate frame ---
    p.click('#tabSheet'); p.wait_for_timeout(80)
    if not p.locator('#frameFold').get_attribute('open'):
        p.click('#frameFold summary'); p.wait_for_timeout(80)
    p.select_option('#frameLines', '3'); p.select_option('#frameColor', '#2864a5')
    p.locator('#frameMinute').check(); p.locator('#frameCorners').check(); p.locator('#frameLabelsAll').check(); p.locator('#frameNeighbors').check()
    p.fill('#frameNomenclature', 'L-33-144'); p.locator('#frameNomenclature').dispatch_event('input')
    set_range('#frameWidth', 1.2); set_range('#frameInset', 1.5); set_range('#frameGap', 2)
    f = geom()['state']['frame']
    assert f['lines'] == 3 and f['color'] == '#2864a5' and f['minute'] and f['corners'] and f['labels'] == 'all' and f['neighbors'], f
    assert f['nomenclature'] == 'L-33-144' and abs(f['width'] - 1.2) < 1e-6 and abs(f['inset'] - 1.5) < 1e-6 and abs(f['gap'] - 2) < 1e-6, f
    assert '3 линии' in p.inner_text('#frameSummary') and 'минутная' in p.inner_text('#frameSummary')
    p.locator('#exportDialog').screenshot(path=str(OUT / 'stage1-frame-full.png'))
    print('coordinate frame OK')

    # --- 5. Grids, styles, formats, rotation ---
    p.click('#tabMap'); p.wait_for_timeout(80)
    p.click('#mapSubTabs [data-map-sub="grid"]'); p.wait_for_timeout(80)
    p.select_option('#gridMode', 'geo'); p.select_option('#gridFormat', 'dms'); p.select_option('#gridStyle', 'dashed')
    p.select_option('#gridLabelPos', 'all')
    set_num('#gridStepLon', 2); set_num('#gridStepLat', 2); set_range('#gridRotation', 20)
    gr = geom()['state']['grid']
    assert gr['mode'] == 'geo' and gr['format'] == 'dms' and gr['style'] == 'dashed' and gr['labels'] == 'all', gr
    assert abs(gr['stepLon'] - 2) < 1e-6 and abs(gr['stepLat'] - 2) < 1e-6 and abs(gr['rotation'] - 20) < 1e-6, gr
    p.locator('#exportDialog').screenshot(path=str(OUT / 'stage1-grid-geo-dms.png'))
    p.select_option('#gridMode', 'rect'); p.select_option('#gridStyle', 'cross'); set_num('#gridStepMeters', 25); p.select_option('#gridFormat', 'ddm')
    assert geom()['state']['grid']['mode'] == 'rect' and geom()['state']['grid']['style'] == 'cross' and geom()['state']['grid']['stepMeters'] == 25
    p.locator('#exportDialog').screenshot(path=str(OUT / 'stage1-grid-rect-cross.png'))
    p.select_option('#gridMode', 'utm'); set_num('#gridStepMeters', 100); p.select_option('#gridStyle', 'solid')
    assert geom()['state']['grid']['mode'] == 'utm'
    p.locator('#exportDialog').screenshot(path=str(OUT / 'stage1-grid-utm.png'))
    p.select_option('#gridMode', 'gk'); p.wait_for_timeout(200)
    assert geom()['state']['grid']['mode'] == 'gk'
    p.locator('#exportDialog').screenshot(path=str(OUT / 'stage1-grid-gk.png'))
    print('coordinate grids OK')

    # --- 6. Scale & orientation objects (detailed assertions; screenshots) ---
    p.click('#tabObject'); p.click('#objectPick [data-select="scale"]'); p.wait_for_timeout(100)
    p.evaluate("() => { document.querySelector('#objAppearanceFold').open = false; document.querySelector('#objContentFold').open = false; }"); p.wait_for_timeout(60)
    assert not p.locator('#objAppearanceFold').evaluate("e => e.open")
    assert not p.locator('#objContentFold').evaluate("e => e.open")
    assert p.evaluate("() => { const e=document.querySelector('#panelObject'); return e.scrollHeight <= e.clientHeight + 1; }")
    p.click('#objContentFold summary'); p.wait_for_timeout(80)
    g0 = geom(); h0 = g0['layout']['scale']['h']
    p.locator('#scaleNamed').check(); p.locator('#scaleTransverse').check()
    p.locator('#scaleUnitM').check(); p.locator('#scaleUnitMi').check(); p.locator('#scaleUnitFt').check(); p.locator('#scaleUnitNmi').check(); p.wait_for_timeout(150)
    g1 = geom(); sc = g1['state']['scaleCfg']
    assert sc['named'] and sc['transverse'] and all(u in sc['units'] for u in ['m', 'km', 'ft', 'mi', 'nmi']), sc
    assert g1['layout']['scale']['h'] > h0 + 8, (h0, g1['layout']['scale'])
    assert 'Авто: 1 :' in p.inner_text('#scaleAutoInfo')
    p.locator('#exportDialog').screenshot(path=str(OUT / 'stage1-scale-all.png'))
    # orientation diagram with real declination/convergence
    p.click('#objectPick [data-select="north"]'); p.wait_for_timeout(100)
    p.select_option('#objNorthVariant', 'triad'); p.locator('#objNorthGrid').check(); p.wait_for_timeout(120)
    assert geom()['state']['northCfg']['gridN'] and geom()['state']['objStyles']['north']['variant'] == 'triad'
    assert geom()['layout']['north']['w'] > 50
    assert p.inner_text('#convValue').endswith('°') and p.inner_text('#magValue').endswith(('В', 'З'))
    p.locator('#exportDialog').screenshot(path=str(OUT / 'stage1-north-triad.png'))
    print('scale + orientation OK')

    # --- 7. Offline / all-tile-failure fallback on a fresh page with blocked tile host ---
    p2 = ctx.new_page()
    errors2 = []
    p2.on('pageerror', lambda e: errors2.append('PAGEERROR ' + str(e)))
    p2.route('**/tiles.maps.eox.at/**', lambda route: route.abort())
    p2.goto(url, wait_until='load')
    p2.wait_for_function("() => window.__exportProto && window.__exportProto.getLayout() && window.__exportProto.getLayout().watermark", timeout=10000)
    p2.click('#tabMap')
    p2.wait_for_function("() => { const d=__exportProto.getMapDebug(); return d.tiles.failed >= 108 || /ошибок/.test(document.querySelector('#tileStatus').textContent); }", timeout=20000)
    p2.wait_for_timeout(500)
    d2 = p2.evaluate("__exportProto.getMapDebug()")
    assert d2['tiles']['failed'] >= 108 and d2['tiles']['loaded'] == 0, d2
    assert 'Офлайн-снимок' in p2.inner_text('#mapBadge'), p2.inner_text('#mapBadge')
    assert 'ошибок' in p2.inner_text('#tileStatus')
    p2.locator('#exportDialog').screenshot(path=str(OUT / 'stage1-offline-failed.png'))
    p2.close()
    assert not errors and not errors2, (errors, errors2)
    print('ALL STAGE 1 CHECKS OK')
    browser.close()
srv.shutdown()
