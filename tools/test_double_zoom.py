"""Exercise native double-click zoom and retry with an isolated Edge profile."""
import perf
import subprocess
import sys

baseline='--baseline' in sys.argv
from playwright.sync_api import sync_playwright

INIT = """
const nativeFetch=window.fetch;
window.fetch=async (url,opts)=>{
 if(String(url).includes('arcgisonline.com')){
  await new Promise(resolve=>setTimeout(resolve,110));
  opts?.signal?.throwIfAborted()
 }
 return nativeFetch(url,opts)
}
"""
perf.mock_assets()
srv,port=perf.start_server()
try:
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge')
        ctx,page,errors=perf.open_page(browser,f'http://127.0.0.1:{port}/index.html',
            perf.Recorder(),layers=dict(base='satellite', satelliteMode='esri', modeVersion=2,
            terrain=False, space=False, contours=False),extra_init=INIT,
            options=dict(graphicsQuality='medium'),viewport=(1440,800))
        perf.wait_ready_idle(page)
        if baseline:
            original=subprocess.check_output(['git','show','22e3ceb:app/imagery.js'])
            page.route('**/imagery.js*',lambda route:route.fulfill(body=original,content_type='application/javascript'))
            page.reload()
            perf.wait_ready_idle(page)
        for lng in (6.79, 10.1, 13.8):
            page.evaluate("""lng=>new Promise(resolve=>{
              map.once('idle',()=>resolve(true));
              map.jumpTo({center:[lng,45.836],zoom:13,pitch:0})
            })""",lng)
            page.evaluate("""()=>{
              window.before=maplibregl.getMaxParallelImageRequests();
              window.peak=before;window.frameLimit=maplibregl.config.MAX_PARALLEL_IMAGE_REQUESTS_PER_FRAME;
              window.elapsed=0;
              map.once('zoomstart',()=>{
               const start=performance.now();
               window.loadedAt={};
               const frame=()=>{
                peak=Math.max(peak,maplibregl.getMaxParallelImageRequests());
                const m=map.style.tileManagers.hd;
                for(const k of m.getRenderableIds())loadedAt[k]??=performance.now()-start
               };
               map.on('render',frame);
               map.once('idle',()=>{elapsed=performance.now()-start;map.off('render',frame)})
              })
            }""")
            page.mouse.dblclick(940,410)
            page.wait_for_function('elapsed>0')
            print(page.evaluate("""()=>{
             const ids=map.style.tileManagers.hd.getRenderableIds();
             return {idle:elapsed,peak,tiles:ids.length,lastTile:Math.max(...ids.map(k=>loadedAt[k]))}
            }"""),flush=True)
            if not baseline:
                assert page.evaluate('peak===24 && maplibregl.config.MAX_PARALLEL_IMAGE_REQUESTS_PER_FRAME===frameLimit')
            assert page.evaluate('Math.abs(map.getZoom()-14)<.01 && maplibregl.getMaxParallelImageRequests()===before')
        for zoom in (11.2,11.35,11.38,11.51):
            page.evaluate("""zoom=>new Promise(resolve=>{
             map.once('idle',()=>resolve(true));map.jumpTo({center:[42.4343,43.324],zoom})
            })""",zoom)
            levels=page.evaluate("""()=>{
              const m=map.style.tileManagers.hd;
              const p=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
              const tiles=m.getRenderableIds().map(k=>m.getTileByID(k).tileID.canonical);
              const focus=tiles.filter(t=>Math.floor(p.x*2**t.z)===t.x&&Math.floor(p.y*2**t.z)===t.y);
              return {focus:Math.max(...focus.map(t=>t.z)),min:Math.min(...tiles.map(t=>t.z))}
            }""")
            print(zoom,levels,flush=True)
            assert levels['min']>=13 and levels['focus']==(14 if zoom>=(11.5 if baseline else 11.363) else 13)
        if not baseline:
            page.evaluate("""()=>{
             const m=map.style.tileManagers.hd, retry=m._reloadTile.bind(m);
             window.beforeRefresh=JSON.stringify([map.getCenter(),map.getZoom(),map.getBearing(),map.getPitch()]);
             window.calls=[];
             window.failed=m.getRenderableIds()[0];
             m.getTileByID(failed).state='errored';
             m._reloadTile=(key,state)=>{calls.push(key);return retry(key,state)}
            }""")
            assert not page.locator('.zoom #refreshTiles').count()
            page.locator('#menubar > button',has_text='Данные').click()
            page.locator('#commands').get_by_text('Обновить тайлы карты',exact=True).click()
            page.wait_for_function("map.style.tileManagers.hd.getTileByID(failed).state==='loaded'",timeout=5000)
            assert page.evaluate("calls.length===1 && calls[0]===failed && beforeRefresh===JSON.stringify([map.getCenter(),map.getZoom(),map.getBearing(),map.getPitch()])")
        assert not errors,errors
        browser.close()
finally:
    srv.shutdown()
