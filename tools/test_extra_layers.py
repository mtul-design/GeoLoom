"""OpenTopoMap lives in the layer library; legacy CARTO/Esri/GGC basemaps are gone."""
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
    ev("map.jumpTo({center:[40,50],zoom:8,pitch:0,bearing:0}); 0")
    assert p.locator('#extraMaps, #overlays').count() == 0
    assert ev("typeof extraBaseMaps==='undefined' && typeof rasterMaps==='undefined'") is True
    assert ev("!['cartoLight','cartoDark','esriTopo','ggc250','topo1000','wikimapia'].some(id=>providers[id]||document.getElementById(id))") is True
    assert ev("LayersUI.layers.length===30 && LayersUI.layers.some(l=>l.id==='opentopo')") is True
    p.click('#layersBtn')
    assert p.locator('.lui-qrow[data-layer="esriTopo"], .lui-qrow[data-layer="ggc250"]').count() == 0
    p.click('#moreLayersBtn')
    p.locator('#layerLibrary[open]').wait_for(state='visible')
    p.locator('#luiCats [data-cat="basemaps"]').click()
    assert p.locator('#luiCards .lui-card').count() == 1
    card = p.locator('#luiCards .lui-card[data-id="opentopo"]')
    assert 'OpenTopoMap' in card.inner_text()
    card.locator('[data-action="toggle"]').click()
    p.wait_for_function("!!map.getSource('opentopo') && !!map.getLayer('opentopo') && preferences.opentopo===true")
    assert ev("JSON.parse(localStorage['geo.layers']).opentopo") is True
    p.click('#luiDone')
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
