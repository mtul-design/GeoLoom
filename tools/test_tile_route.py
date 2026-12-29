"""Exercise steep mountain view, fast retreat and return with local fixtures."""
import sys
from pathlib import Path
import perf
from playwright.sync_api import sync_playwright

PROBE = """async ([zoom,pitch])=>{
 const start=performance.now(), q=perfStats.queue.started;
 let sharp=null;
 const sample=()=>{
  const manager=map.style.tileManagers.hd;
  if(!manager||sharp!==null)return;
  const point=maplibregl.MercatorCoordinate.fromLngLat([40.6932,43.6391]);
  for(const id of manager.getVisibleCoordinates()){
   const {z,x,y}=id.canonical;
   if(z>=Math.floor(zoom)&&x===Math.floor(point.x*2**z)&&y===Math.floor(point.y*2**z)){
    sharp=Math.round(performance.now()-start);break
   }
  }
 };
 map.on('render',sample);
 map.jumpTo({center:[40.6932,43.6391],bearing:115,pitch,zoom});
 await Promise.race([new Promise(r=>map.once('idle',r)),new Promise(r=>setTimeout(r,4500))]);
 map.off('render',sample);sample();
 const m=map.style.tileManagers,t=map.terrain?.tileManager;
 const result={zoom,pitch,sharp,ms:Math.round(performance.now()-start),requests:perfStats.queue.started-q};
 for(const id of ['hd','hdMid','hdBase','overview','satellite']){
  if(!m[id])continue;
  const levels={}, covered=new Set();
  for(const coord of m[id].getVisibleCoordinates()){
   const z=coord.canonical.z;
   levels[z]=(levels[z]||0)+1;
   if(t)for(const k in t.getTerrainCoords(coord,null))covered.add(k)
  }
  result[id]=[levels,covered.size]
 }
 result.terrain=t?.getRenderableTiles().length;
 result.order=map.style._order.slice(0,9);
 return result
}"""


def run(pw, port):
    baseline = len(sys.argv)>1
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
        perf.Recorder(), layers=dict(base='satellite', satelliteMode='esri', modeVersion=2,
                                   terrain=True, space=False, contours=False), viewport=(1280,720))
    page.evaluate('atlasReady')
    perf.wait_ready_idle(page)
    for target in [[11.5,78],[17,60],[7.2,0],[11.5,78]]:
        result=page.evaluate(PROBE,target)
        print(result,flush=True)
        if not baseline and target[0]>=10:
            assert result['hdMid'][1]==result['terrain']>0
            assert result['order'].index('hdMid')<result['order'].index('hd')
    retained=page.evaluate("""()=>{
     const now=Date.now,buf=new ArrayBuffer(8192);
     for(const z of [15,16,17,18,19])nearbyTiles.keep('hd:'+z+'/1/2',buf,Infinity);
     try{
      Date.now=()=>now()+20*60000;nearbyTiles.trim();
      return [15,16,17,18,19].filter(z=>nearbyTiles.get('hd:'+z+'/1/2'))
     }finally{Date.now=now}
    }""")
    print('retained after 20 min',retained)
    if not baseline:
        assert page.evaluate('''()=>{
          const now=Date.now, buf=new ArrayBuffer(16);
          for(const z of [14,15,16,17,18,19])nearbyTiles.keep('hd:'+z+'/2/3',buf,Infinity);
          try{
           const start=now();
           for(const [z,minutes] of [[14,20],[15,30],[16,40],[17,45],[18,60],[19,60]]){
            Date.now=()=>start+minutes*60000+100;
            if(nearbyTiles.get('hd:'+z+'/2/3'))return false
           }
           return true
          }finally{Date.now=now}
        }''')
    if not baseline:
        assert retained==[15,16,17,18,19]
        assert result['requests']<30
        assert result['sharp'] is not None
        # Fail one visible request, leaving the coarse mosaic available.
        page.evaluate(r'''()=>{
          const native=window.fetch;
          window.failedUrl='';window.retried=false;
          window.fetch=(url,opts)=>{
           if(!failedUrl && /arcgisonline.*tile\/1[2-9]\//.test(String(url)) && opts?.priority==='auto'){
            failedUrl=String(url);
            return Promise.resolve(new Response('unavailable',{status:503}))
           }
           if(String(url)===failedUrl)retried=true;
           return native(url,opts)
          };
          map.jumpTo({center:[40.1,43.32],zoom:13,pitch:55})
        }''')
        page.wait_for_function('failedUrl && retryTimer',timeout=10000)
        page.wait_for_function('map.style.tileManagers.hdMid.getRenderableIds().length>0')
        page.wait_for_function('retried',timeout=15000)
        print('Esri retry OK')
    assert not errors, errors[:2]
    browser.close()


if __name__ == '__main__':
    if len(sys.argv)>1:
        perf.APP=Path(sys.argv[1]).resolve()
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, port)
    finally:
        server.shutdown()
