"""Esri-only zoom with controlled network latency in Edge."""
import statistics
import perf
from playwright.sync_api import sync_playwright

INIT = """
const nativeFetch=window.fetch;
window.requestsHD=0;window.probeRequests=0;
window.fetch=async (url,opts)=>{
 if(String(url).includes('arcgisonline.com')){
  window.requestsHD++; if(String(url).endsWith('/15/13000/12000'))probeRequests++;
  await new Promise(r=>setTimeout(r,240));
  opts?.signal?.throwIfAborted()
 }
 return nativeFetch(url,opts)
}
"""
RUN = """async ([lng,lat,pitch])=>{
 map.jumpTo({center:[lng,lat],zoom:7.3,bearing:42,pitch});
 await new Promise(r=>map.once('idle',r));
 const start=performance.now(), count=requestsHD;
 let end,sharp,frames=0,holes=0;
 function covers(id,point,min){
  const m=map.style.tileManagers[id];
  if(!m)return false;
  const p=maplibregl.MercatorCoordinate.fromLngLat(point);
  return m.getRenderableIds().some(k=>{
   const {x,y,z}=m._inViewTiles.getTileById(k).tileID.canonical;
   return z>=min && x===Math.floor(p.x*2**z)&&y===Math.floor(p.y*2**z)
  })
 }
 function sample(){
  if(!end)frames++;
  if(!sharp&&covers('hd',[lng,lat],11))sharp=performance.now();
  if(!covers('hd',[lng,lat],0)&&!covers('hdBase',[lng,lat],0))holes++
 }
 map.on('render',sample);
 map.easeTo({zoom:10.2,duration:1200});
 await new Promise(r=>map.once('moveend',r));
 end=performance.now();
 await Promise.race([new Promise(r=>map.once('idle',r)),new Promise(r=>setTimeout(r,6000))]);
 map.off('render',sample);
 return {ms:sharp?Math.round(sharp-end):null,holes,fps:Math.round(frames*1000/(end-start)),requests:requestsHD-count}
}"""

def main():
    perf.mock_assets()
    srv, port = perf.start_server()
    results = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge')
        for terrain in (False, True):
            ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
                perf.Recorder(), layers=dict(base='satellite', satelliteMode='esri', modeVersion=2,
                terrain=terrain, space=False, contours=False), extra_init=INIT,
                options=dict(graphicsQuality='medium'), viewport=(1920, 960))
            perf.wait_ready_idle(page)
            assert page.evaluate("desiredSatellite()==='hd' && satelliteMode()==='esri'")
            for lng in (-78.9461, -76.2, -81.4):
                result = page.evaluate(RUN, [lng, -3.2496, 40 if terrain else 0])
                print(terrain, result, flush=True)
                results.append(result)
            if terrain:
                steep = page.evaluate(RUN, [-78.9461, -3.2496, 68])
                print('68 degrees', steep, flush=True)
                assert page.evaluate("""()=>{
                  const source=map.getSource('heightmap');
                  return source?.geoLoomRttSize===512 && source.calculateTileZoom(11.2,.92,.375,1)>=10.7
                }"""), "Terrain texture would downsample the focus tile"
                assert steep['ms'] is not None and not steep['holes'] and steep['requests'] < 110
            # Force an uncached jump before any new detail can arrive.
            assert page.evaluate("""async ()=>{
              map.jumpTo({center:[64.1865,10.8661],zoom:4.4,pitch:0});
              await new Promise(r=>map.once('render',r));
              const base=map.style.tileManagers.hdBase;
              return base?.getRenderableIds().some(k=>{
                const tile=base._inViewTiles.getTileById(k);
                return tile.tileID.canonical.z===0 && tile.hasData()
              }) && map.getLayoutProperty('overview','visibility')==='none'
            }"""), "Esri world tile missing during jump"
            assert page.evaluate("""async ()=>{
              const key='15/12000/13000',a=new AbortController(),b=new AbortController();
              const count=probeRequests;
              const first=readHD(key,a.signal,'high').catch(e=>e.name);
              const second=readHD(key,b.signal,'auto');
              a.abort();
              const buf=await second;
              const cached=await readHD(key,b.signal,'auto');
              return await first==='AbortError' && probeRequests-count===1 &&
                buf!==cached && buf.byteLength===cached.byteLength && hdReserve.size<=40
            }"""), "Shared request or cancellation failed"
            assert not errors, errors
            ctx.close()
        browser.close()
    srv.shutdown()
    assert all(r['ms'] is not None and not r['holes'] for r in results)
    median = statistics.median(r['ms'] for r in results)
    print('median ms relative to moveend', median)
    assert median < 0
    assert statistics.median(r['ms'] for r in results[3:]) < 1091 * .6
    assert max(r['requests'] for r in results) < 110

if __name__ == '__main__':
    main()
