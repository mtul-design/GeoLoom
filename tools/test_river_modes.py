"""Independent river geometry and labels, including real Shortbread data with --live."""
import sys
import perf
from playwright.sync_api import sync_playwright


class WaterTiles(perf.Recorder):
    def handle(self, route, request):
        if '--live' in sys.argv and 'vector.openstreetmap.org' in request.url:
            return route.continue_()
        super().handle(route, request)


def run(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, p, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html', WaterTiles(),
        extra_init='''if(!localStorage.getItem("geo.layers"))localStorage.setItem("geo.layers",
        JSON.stringify({terrain:false,space:false,water:true,contours:false}))''')
    ev = p.evaluate
    ev('atlasReady')
    ev("map.jumpTo({center:[8.67703,46.27249],zoom:16})")
    ev("layerDetails('water')")
    for mode in ('labels','geometry','both'):
        p.select_option('#riverMode',mode,timeout=3000)
        state = ev("""()=>osmLayers.filter(l=>['showRivers','riverLabels','showLakes'].includes(l.group))
            .map(l=>[l.group,map.getLayer(l.id).type,map.getLayoutProperty(l.id,'visibility')!=='none'])""")
        assert ['showRivers','line',mode!='labels'] in state
        assert ['showRivers','fill',mode!='labels'] in state
        assert ['riverLabels','symbol',mode!='geometry'] in state
        assert ['showLakes','fill',True] in state
        assert ev("map.getLayoutProperty('rivers','visibility')!=='none'") == (mode!='labels')
    p.uncheck('#showLakes')
    if '--live' in sys.argv:
        ev("$('layerDetails').close()")
        p.wait_for_function("""()=>map.queryRenderedFeatures().some(f=>f.sourceLayer==='water_polygons'
            &&f.properties.kind==='river')""",timeout=12000)
        p.wait_for_timeout(1200)
        p.wait_for_function("""()=>map.queryRenderedFeatures().some(f=>f.properties.name==='Maggia')""")
        p.screenshot(path=perf.ROOT/'artifacts'/'maggia.png')
        ev("layerDetails('water')")
    p.select_option('#riverMode','labels')
    p.reload()
    ev('atlasReady')
    assert ev("$('riverMode').value==='labels'&&!$('showLakes').checked")
    assert not errors,errors
    browser.close()
    print('River modes OK')


if __name__=='__main__':
    srv,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw,port)
    finally:
        srv.shutdown()
