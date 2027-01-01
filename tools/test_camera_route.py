"""Sample actual globe eye and frame times. Use --live to allow normal map tile requests."""
import json
import psutil
import sys
import statistics
import time
from pathlib import Path
import perf
from playwright.sync_api import sync_playwright

LIVE = '--live' in sys.argv
MAX_ZOOM = 16 if '--common' in sys.argv else 19
BASE = '--baseline' in sys.argv
if BASE:
    perf.APP=Path(sys.argv[sys.argv.index('--baseline')+1]).resolve()

class Tiles(perf.Recorder):
    def handle(self, route, request):
        if LIVE and request.url.startswith('https://'):
            self.requests.append({'kind':'network'})
            return route.continue_()
        return super().handle(route,request)

PROBE = """async ([lng,lat,maxZoom])=>{
  const frames=[],gaps=[],steps=[],lag=[],loads=[],start=performance.now();
  let prev=null,then=0;
  for(let z=11;z<=maxZoom;z++){
   for(const pitch of [0,45,70,85]){
    const now=performance.now();
    map.jumpTo({center:[lng,lat],zoom:z,pitch,bearing:(z-11)*5});
    const first=await new Promise(requestAnimationFrame);
    if(then)frames.push(first-then);
    then=first;
    lag.push(performance.now()-now);
    const t=map.transform;
    for(let i=0;i<4;i++){
     const stamp=await new Promise(requestAnimationFrame);
     if(then)frames.push(stamp-then);
     then=stamp;
     const [x,y,w]=t.cameraPosition,alt=(Math.hypot(x,y,w)-1)*6371008.8;
     const h=GeoScene.elevation([Math.atan2(x,w)*180/Math.PI,Math.atan2(y,Math.hypot(x,w))*180/Math.PI]);
     if(h!==null)gaps.push(alt-h);
     if(i&&prev!==null)steps.push(Math.abs(alt-prev));
     prev=alt
    }
    loads.push(t.zoom)
   }
  }
  return {frames,lag,peak:Math.max(...steps),jumps:steps.filter(v=>v>5).length,
    samples:gaps.length,min:gaps.length?Math.min(...gaps):null,maxZoom:Math.max(...loads)}
}"""

def run(pw,port):
    perf.mock_assets()
    browser=pw.chromium.launch(channel='msedge',headless=True,args=['--enable-gpu','--use-angle=d3d11'])
    rec=Tiles()
    ctx,p,errors=perf.open_page(browser,f'http://127.0.0.1:{port}/index.html',rec,
        layers=dict(terrain=True,space=False,water=False,contours=False),viewport=(960,540))
    p.evaluate('atlasReady')
    cdp=ctx.new_cdp_session(p)
    for name,lng,lat in [('caucasus',40.6932,43.6391),('habl',38.3236,44.7233),('plain',39.7,47.2)]:
        n=len(rec.requests)
        start=time.monotonic()
        p.evaluate('center=>{map.jumpTo({center,zoom:15,pitch:45})}',[lng,lat])
        try:
            p.wait_for_function('terrainActive&&demReady&&GeoScene.elevation(map.getCenter().toArray())!==null',timeout=20000)
        except Exception:
            print(name,'DEM not ready',flush=True)
            if LIVE:
                print('Network test incomplete',flush=True)
            raise
        load=round((time.monotonic()-start)*1000)
        data=p.evaluate(PROBE,[lng,lat,MAX_ZOOM])
        ids=browser.new_browser_cdp_session()
        try:
            processes=ids.send('SystemInfo.getProcessInfo')['processInfo']
            data['workingSetMiB']=round(sum(psutil.Process(item['id']).memory_info().rss for item in processes
                if psutil.pid_exists(item['id']))/2**20,1)
        finally:
            ids.detach()
        frames=sorted(data.pop('frames'))
        lag=data.pop('lag')
        data.update(fps=round(1000/statistics.mean(frames),2),p95=frames[int(.95*len(frames))],
                    p99=frames[int(.99*len(frames))],firstFrame=statistics.median(lag),
                    heapMiB=round(cdp.send('Runtime.getHeapUsage')['usedSize']/2**20,1),
                    requests=len(rec.requests)-n,readyMs=load)
        print(name,json.dumps(data),flush=True)
        if not BASE:
            assert data['maxZoom']>=MAX_ZOOM-.01 and data['samples'] and data['min']>=69.95, data
            if not LIVE:
                assert data['jumps']==0, data
        p.evaluate('center=>{map.jumpTo({center,zoom:14,pitch:70,bearing:0})}',[lng,lat])
        p.wait_for_timeout(3500 if LIVE else 800)
        suffix=('live' if LIVE else 'local')+('-base' if BASE else '-test')
        p.screenshot(path=perf.ROOT/'artifacts'/f'{name}-{suffix}.png')
    print('page errors',errors[:2],flush=True)
    assert not errors
    browser.close()

if __name__=='__main__':
    srv,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw,port)
    finally:
        srv.shutdown()
