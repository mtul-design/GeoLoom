"""Zoom out across the Esri boundary, then through the former z7 cutoff."""
import statistics
import perf
from playwright.sync_api import sync_playwright

INIT = r"""
const nativeFetch=window.fetch;
window.countTiles=0;
window.fetch=async (url,opts)=>{
 if(/arcgisonline|tiles\.maps\.eox/.test(String(url))){
  countTiles++;
  await new Promise(resolve=>setTimeout(resolve,240));
  opts?.signal?.throwIfAborted()
 }
 return nativeFetch(url,opts)
}
"""
RUN = """async ([lng,z])=>{
 const center=[lng,42.4625];
 map.jumpTo({center,zoom:10.8,pitch:0});
 await new Promise(r=>map.once('idle',r));
 const point=maplibregl.MercatorCoordinate.fromLngLat(center);
 const begin=performance.now(),before=countTiles;
 let end,sharp,frames=0;
 function sample(){
  if(!end)frames++;
  const m=map.style.tileManagers.satellite;
  if(!sharp&&m?.getRenderableIds().some(k=>{
   const t=m._inViewTiles.getTileById(k).tileID.canonical;
   // Detail +1 may already supply Z9. Require at least Z8 at this exact point.
   return t.z>=8&&t.x===Math.floor(point.x*2**t.z)&&t.y===Math.floor(point.y*2**t.z)
  }))sharp=performance.now()
 }
 map.on('render',sample);
 map.easeTo({zoom:z,duration:1250});
 await new Promise(r=>map.once('moveend',r));
 end=performance.now();
 await Promise.race([new Promise(r=>map.once('idle',r)),new Promise(r=>setTimeout(r,6000))]);
 sample();map.off('render',sample);
 return {ms:sharp?Math.round(sharp-end):null,fps:Math.round(1000*frames/(end-begin)),
  requests:countTiles-before,source:desiredSatellite()}
}"""

def main():
    perf.mock_assets()
    srv,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='msedge')
            ctx,page,errors=perf.open_page(browser,f'http://127.0.0.1:{port}/index.html',
                perf.Recorder(),layers=dict(base='satellite',satelliteMode='both',modeVersion=2,terrain=False,space=False),
                viewport=(1920,960),extra_init=INIT)
            perf.wait_ready_idle(page)
            results=[]
            for lng,z in [(42.8464,7.2),(32,7.2),(55,7.2),(42.8464,7)]:
                result=page.evaluate(RUN,[lng,z])
                print(lng,z,result,flush=True)
                results.append(result)
            assert all(r['ms'] is not None and r['source']=='satellite' for r in results)
            print('median',statistics.median(r['ms'] for r in results[:3]))
            assert statistics.median(r['ms'] for r in results[:3]) <= 164
            assert page.evaluate("""async ()=>{
              openSettings();
              const slider=$('cacheLimit');
              if(slider.value!=='500')return false;
              slider.value=slider.max;slider.dispatchEvent(new Event('input'));
              if($('cacheLimitValue').textContent!=='2 ГБ')return false;
              $('settingsForm').requestSubmit();
              return TILE_LIMIT===2147483648&&JSON.parse(localStorage.geoOptions).cacheLimit==='2048'
            }""")
            page.reload()
            perf.wait_ready_idle(page)
            assert page.evaluate("""async ()=>{
              if(TILE_LIMIT!==2147483648)return false;
              openSettings();
              $('cacheLimit').value=100;
              $('settingsForm').requestSubmit();
              await cacheQueue;
              return TILE_LIMIT===104857600&&validCacheLimit('99999')===500
            }""")
            assert page.evaluate("""async ()=>{
              await clearTileCache();
              const field={grid:{width:2},values:new Float32Array([3,5])};
              await weatherCachePut('probe',field);
              const cached=await weatherCacheGet('probe');
              if(cached?.values[1]!==5||!cacheIndex.has('weather:probe'))return false;
              cacheIndex.get('weather:probe').at=0;
              if(await weatherCacheGet('probe'))return false;
              await cacheQueue;
              return !cacheIndex.has('weather:probe')
            }""")
            assert not errors,errors
            browser.close()
    finally:
        srv.shutdown()

if __name__=='__main__':
    main()
