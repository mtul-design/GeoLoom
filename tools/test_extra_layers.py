"""Additional basemap overlays: exclusive switching, opacity, persistence."""
import perf
from playwright.sync_api import sync_playwright


def run(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, p, errors = perf.open_page(browser, url, perf.Recorder(), library=[],
                                    layers={'space': False, 'terrain': False, 'contours': False})
    # Fulfil external extra basemap tiles locally.
    for pattern in ('https://tile.opentopomap.org/**', 'https://basemaps.cartocdn.com/**'):
        ctx.route(pattern, lambda route: route.fulfill(status=200, body=perf.MOCK_DEM['jpg'],
                                                        content_type='image/jpeg',
                                                        headers={'Access-Control-Allow-Origin': '*'}))
    ev = p.evaluate
    ev('atlasReady')
    p.wait_for_function('typeof map !== "undefined" && map.loaded()')
    ev("map.jumpTo({center:[40,50],zoom:8,pitch:0,bearing:0})")
    p.click('#layersBtn')
    # Layer checkboxes stay where QA expects them; extra basemaps live in their own container.
    assert ev("document.querySelectorAll('#overlays input[type=checkbox]').length") == 17
    assert ev("document.querySelectorAll('#extraMaps input[type=checkbox]').length") == 4
    # Switch to Esri Topo.
    p.locator('#extraMaps label', has_text='Esri Топо').click()
    p.wait_for_function("!!map.getSource('esriTopo') && !!map.getLayer('esriTopo') && preferences.esriTopo===true")
    order = ev("map.getLayersOrder()")
    assert order.index('esriTopo') > order.index('overview'), order[:20]
    ev("$('esriTopo').click()")
    p.wait_for_function("!map.getSource('esriTopo') && !preferences.esriTopo")
    # Select OpenTopoMap, then switch to CARTO Dark: only one alternative basemap is active.
    p.locator('#extraMaps label', has_text='OpenTopoMap').click()
    p.wait_for_function("!!map.getSource('opentopo') && preferences.opentopo===true")
    p.locator('#extraMaps label', has_text='CARTO Тёмная').click()
    p.wait_for_function("!!map.getSource('cartoDark') && !map.getSource('opentopo') && preferences.cartoDark===true && !preferences.opentopo")
    assert ev("JSON.parse(localStorage['geo.layers']).cartoDark") is True
    # Opacity is controlled from the layer settings window, which is non-modal.
    ev("layerDetails('cartoDark')")
    p.wait_for_selector('#layerDetails[open]')
    assert ev("$('layerDetails').matches(':modal')===false")
    ev("$('paperOpacity').value='65';$('paperOpacity').onchange()")
    assert abs(ev("map.getPaintProperty('cartoDark','raster-opacity')") - 0.65) < 0.01
    ev("$('closeDetails').click()")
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
