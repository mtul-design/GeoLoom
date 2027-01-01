"""Bounded flight across 42 camera poses plus rotation, zoom and network recovery.

Use --seconds 3600 for the extended run. All external traffic is mocked.
"""
import argparse
import io
import json
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
import perf

NETWORK = """
const nativeFetchSlope=window.fetch;
window.slowSlope=false;window.sequence=0;window.offlineSlope=false;
window.fetch=async (url,options)=>{
 if(slowSlope&&String(url).includes('arcgisonline.com')){
  const index=++window.sequence;
  await new Promise(resolve=>setTimeout(resolve,100+index%5*100));
  options?.signal?.throwIfAborted();
  if(offlineSlope)throw new TypeError('Offline');
  if(index%17===0)return new Response(null,{status:500})
 }
 return nativeFetchSlope(url,options)
}
"""

FLIGHT = """async seconds=>{
 const t=map.transform;
 const stats=[],frames=[],start=performance.now();
 let peak=0,maxQueue=0,holes=0,active=0;
 const watch=()=>{
  frames.push(performance.now()-start);
  const rt=map.painter.renderToTexture;
  if(rt&&map.terrain){
   const bytes=[rt.pool,rt.detailPool].flatMap(p=>p?p._objects:[])
    .reduce((n,o)=>n+8*o.fbo.width**2,0);
   peak=Math.max(peak,bytes)
  }
  maxQueue=Math.max(maxQueue,tileQueue.length);
  active=Math.max(active,activeTiles);
  if(!map.style.tileManagers.hdBase?.getRenderableIds().length)holes++
 };
 const render=async pose=>{
  map.jumpTo(pose);
  await new Promise(resolve=>map.once('render',resolve))
 };
 const center=[6.760547,45.821596];
 const sample=()=>stats.push({time:performance.now()-start,heap:performance.memory?.usedJSHeapSize,
  pending:hdPending.size,cache:hdReserve.size,dem:sampleBytes,footprints:footprints.size,
  projected:projectedNodes.size});
 map.on('render',watch);
 const poses=[];
 for(const height of [5420,7000,10000,20000,50000,100000]){
  for(const pitch of [0,30,45,60,70,75,80]){
   const radius=6371008.8,vertical=radius*Math.cos(pitch*Math.PI/180);
   const distance=Math.sqrt(vertical**2+height*(2*radius+height))-vertical;
   const zoom=Math.log2(t.cameraToCenterDistance*2*Math.PI*radius*
    Math.cos(center[1]*Math.PI/180)/(512*distance));
   await render({center,pitch,zoom,bearing:115});
   poses.push({height,pitch,zoom,actual:cameraAltitude()})
  }
  sample()
 }
 let loops=0;
 do{
  for(const [lng,lat,zoom,pitch] of [[6.79,45.836,14.8,65],[2.35,48.86,15,45],
      [4.9,52.37,12,30],[6.79,45.836,14.8,65],[6.79,45.836,2,0],[6.79,45.836,14.8,65]]){
   await render({center:[lng,lat],zoom,pitch})
  }
  slowSlope=loops===0;
  for(let angle=0;angle<720;angle+=15){
   offlineSlope=angle>=180&&angle<270;
   await render({bearing:angle%360,pitch:65});
   if(angle===270)window.dispatchEvent(new Event('online'))
  }
  slowSlope=false;offlineSlope=false;
  window.dispatchEvent(new Event('online'));
  sample();loops++
 }while(performance.now()-start<seconds*1000);
 await new Promise(resolve=>{
  map.once('idle',resolve);
  setTimeout(resolve,20000)
 });
 map.off('render',watch);
 sample();
 const intervals=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b);
 return {poses,loops,peak,maxQueue,active,holes,stats,requestsWithDelay:window.sequence,
  frames:frames.length,p95:intervals[Math.floor(intervals.length*.95)],
  p99:intervals[Math.floor(intervals.length*.99)],loaded:map.loaded(),
  contextLost:map.painter.context.gl.isContextLost()}
}"""


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--seconds', type=int, default=60)
    parser.add_argument('--label', default='slope-flight')
    args = parser.parse_args()
    perf.mock_assets()
    buf = io.BytesIO()
    Image.new('RGB', (256, 256), (128, 0, 0)).save(buf, 'PNG')
    perf.MOCK_DEM['p256'] = buf.getvalue()
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', args=['--enable-precise-memory-info'])
            ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
                perf.Recorder(), layers=dict(base='satellite', satelliteMode='esri',
                    space=False, terrain=True, contours=False), extra_init=NETWORK,
                options=dict(graphicsQuality='medium'), viewport=(1280,720))
            perf.wait_ready_idle(page)
            page.wait_for_function('map.style.tileManagers.hdBase?.getRenderableIds().length')
            result = page.evaluate(FLIGHT, args.seconds)
            out = Path('artifacts') / (Path(args.label).name + '.json')
            out.parent.mkdir(exist_ok=True)
            out.write_text(json.dumps(result, indent=1))
            print({k:v for k,v in result.items() if k not in ('poses','stats')})
            assert not errors, errors[:5]
            assert not result['holes'] and not result['contextLost']
            assert result['requestsWithDelay']>0
            assert 0 < result['peak'] <= 60*1024**2 and result['active']<=26
            assert all(s['cache']<=40 and s['dem']<=16*1024**2 and s['footprints']<=2048 and s['projected']<=8192
                       for s in result['stats'])
            assert all(abs(p['actual']/p['height']-1)<.05 for p in result['poses'])
            browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
