"""Independent river geometry and labels, including real Shortbread data with --live."""
import sys
import perf
from playwright.sync_api import sync_playwright


class WaterTiles(perf.Recorder):
    def handle(self, route, request):
        if '--live' in sys.argv and 'vector.openstreetmap.org' in request.url:
            return route.continue_()
        super().handle(route, request)


def check_belaya(p):
    # Shortbread classifies neighbouring reaches of the same river as water and river.
    # Check rendered fills including pixels, not just the layout flags.
    import io
    from PIL import Image
    p.evaluate("map.jumpTo({center:[40.1775,44.285],zoom:15,pitch:0,bearing:0})")
    p.wait_for_function("""()=>map.queryRenderedFeatures().some(f=>f.properties.name==='Белая') &&
        map.queryRenderedFeatures().some(f=>f.properties.name==='Красное озеро')""",timeout=15000)
    p.wait_for_timeout(600)
    def fills(lon,lat):
        return p.evaluate("""pt=>map.queryRenderedFeatures(map.project(pt))
          .filter(f=>f.sourceLayer==='water_polygons').map(f=>f.properties.kind)""",[lon,lat])
    assert fills(40.18043,44.28308)==['water']
    assert not fills(40.17460,44.28736), fills(40.17460,44.28736)
    assert not fills(40.18042,44.28082)
    p.evaluate("map.jumpTo({center:[40.19482,44.26456],zoom:16,bearing:20})")
    p.wait_for_function("map.queryRenderedFeatures().some(f=>f.properties.name==='Белая')")
    for mode in ('both','labels','geometry','labels'):
        p.evaluate("""mode=>{const el=$('riverMode');el.value=mode;el.dispatchEvent(new Event('change'))}""",mode)
        p.wait_for_timeout(700)
        img=Image.open(io.BytesIO(p.screenshot())).convert('RGB')
        count=sum(n for n,rgb in img.crop((585,305,695,415)).getcolors(12100)
                  if max(abs(a-b) for a,b in zip(rgb,(170,212,229)))<4)
        print(mode,count,flush=True)
        assert count==0 if mode=='labels' else count>100
        assert bool(fills(40.19482,44.26456))==(mode!='labels')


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
        p.check('#showLakes')
        p.select_option('#riverMode','labels')
        ev("$('layerDetails').close()")
        check_belaya(p)
        ev("layerDetails('water')")
        p.uncheck('#showLakes')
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
