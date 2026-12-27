"""Additional basemaps live in the cartographic overlays group; CARTO removed."""
import perf
from playwright.sync_api import sync_playwright


def run(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, p, errors = perf.open_page(browser, url, perf.Recorder(), library=[],
                                    layers={'space': False, 'terrain': False, 'contours': False})
    ctx.route('https://tile.opentopomap.org/**', lambda route: route.fulfill(
        status=200, body=perf.MOCK_DEM['jpg'], content_type='image/jpeg',
        headers={'Access-Control-Allow-Origin': '*'}))
    ev = p.evaluate
    ev('atlasReady')
    p.wait_for_function('typeof map !== "undefined" && map.loaded()')
    ev("map.jumpTo({center:[40,50],zoom:8,pitch:0,bearing:0})")
    p.click('#layersBtn')
    assert p.locator('#extraMaps').count() == 0
    assert p.locator('.layer-row', has_text='CARTO').count() == 0
    assert ev("Object.keys(providers).some(k=>/carto/i.test(k))") is False
    # 17 previous overlays + OpenTopoMap + Esri Topo inside the cartographic group.
    assert ev("document.querySelectorAll('#overlays input[type=checkbox]').length") == 19
    # Switch to Esri Topo inside the collapsed 'Картографические подложки' group.
    p.locator('#overlays > details.layer-group > summary', has_text='Картографические подложки').click()
    group = p.locator('#overlays > details.layer-group', has_text='Картографические подложки')
    assert 'OpenTopoMap' in group.inner_text() and 'Esri Топо' in group.inner_text()
    p.locator('.layer-row', has=p.locator('input#esriTopo')).click()
    p.wait_for_function("!!map.getSource('esriTopo') && !!map.getLayer('esriTopo') && preferences.esriTopo===true")
    p.locator('.layer-row', has=p.locator('input#opentopo')).click()
    p.wait_for_function("!!map.getSource('opentopo') && !map.getSource('esriTopo') && preferences.opentopo===true && !preferences.esriTopo")
    assert ev("JSON.parse(localStorage['geo.layers']).opentopo") is True
    ev("layerDetails('opentopo')")
    p.wait_for_selector('#layerDetails[open]')
    assert ev("$('layerDetails').matches(':modal')===false")
    ev("$('paperOpacity').value='65';$('paperOpacity').onchange()")
    assert abs(ev("map.getPaintProperty('opentopo','raster-opacity')") - 0.65) < 0.01
    assert not errors, errors
    ctx.close()
    browser.close()
    print('extra layers OK')


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        srv.shutdown()
