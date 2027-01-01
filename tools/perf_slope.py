"""Sample visible Esri and terrain render targets on the right, using isolated Edge profiles."""
import argparse
import io
import json
import subprocess
from urllib.parse import urlparse
from PIL import Image
from pathlib import Path
import perf
from playwright.sync_api import sync_playwright


class TileTraffic:
    """CDP encoded transfer sizes for Esri only, never store full URLs."""
    def __init__(self, page):
        self.pending = set()
        self.bytes = self.cancelled = self.failed = 0
        self.cdp = page.context.new_cdp_session(page)
        self.cdp.send('Network.enable')
        self.cdp.on('Network.requestWillBeSent', self.start)
        self.cdp.on('Network.loadingFinished', self.finish)
        self.cdp.on('Network.loadingFailed', self.finish)

    def start(self, event):
        if urlparse(event['request']['url']).hostname == 'server.arcgisonline.com':
            self.pending.add(event['requestId'])

    def finish(self, event):
        if event['requestId'] in self.pending:
            self.pending.remove(event['requestId'])
            self.bytes += event.get('encodedDataLength', 0)
            self.cancelled += int(event.get('canceled', False))
            self.failed += int('errorText' in event and not event.get('canceled'))


class SlopeRecorder(perf.Recorder):
    live = False
    before_port = False

    def handle(self, route, request):
        url = urlparse(request.url)
        if self.before_port and url.hostname == '127.0.0.1' and url.path in (
                '/drawing.js', '/terrain.js', '/imagery.js', '/vendor/maplibre-gl.js'):
            return route.fulfill(body=subprocess.check_output(
                ['git', 'show', 'e3be8a1:app'+url.path]), content_type='application/javascript')
        if self.live and url.scheme == 'https' and (
                (url.hostname == 's3.amazonaws.com' and url.path.startswith('/elevation-tiles-prod/terrarium/'))
                or url.hostname == 'server.arcgisonline.com'):
            self.requests.append(dict(kind='raster' if 'arcgis' in url.hostname else 'dem',
                                      size=0, url=url.path))
            return route.continue_()
        super().handle(route, request)

# Optional instrumentation. Count submissions without forcing GPU completion.
PROFILE = """() => {
 const gl=map.painter.context.gl, calls={},restore=[];
 for(const name of ['drawElements','drawArrays','texImage2D','texSubImage2D','readPixels']){
  const original=gl[name];
  calls[name]=0;
  gl[name]=function(...args){calls[name]++;return original.apply(this,args)};
  restore.push(()=>{gl[name]=original})
 }
 const decode=window.createImageBitmap, times=[];
 window.createImageBitmap=function(...args){
  const start=performance.now();
  return decode.apply(this,args).finally(()=>times.push(performance.now()-start))
 };
 window.stopSlopeProfile=()=>{
  restore.forEach(fn=>fn());
  window.createImageBitmap=decode;
  times.sort((a,b)=>a-b);
  return {calls,bitmapCount:times.length,bitmapP95:times[Math.floor(times.length*.95)]??null}
 }
}"""

TRACE = """() => {
 const start=performance.now(),frames=[],seen=new Map();
 let queuePeak=0,activePeak=0,first=null;
 let rt=map.painter.renderToTexture,normal=0,detail=0;
 let lastNormal=rt?.pool._stamp||0,lastDetail=rt?.detailPool?._stamp||0;
 const dataEvents={};
 function onData(e){
  if(e.dataType==='style'||e.tile){
   const key=e.sourceId||'style';
   dataEvents[key]=(dataEvents[key]||0)+1
  }
 }
 map.on('data',onData);
 const transform=map.transform, project=transform.locationToScreenPoint;
 let projections=0;
 transform.locationToScreenPoint=function(...args){
  projections++;
  return project.apply(this,args)
 };
 function frame(){
  if(rt!==map.painter.renderToTexture){
   rt=map.painter.renderToTexture;
   lastNormal=lastDetail=0
  }
  if(rt){
   normal+=rt.pool._stamp-lastNormal;
   detail+=(rt.detailPool?._stamp||0)-lastDetail;
   lastNormal=rt.pool._stamp;
   lastDetail=rt.detailPool?._stamp||0
  }
  const ms=performance.now()-start;
  frames.push(ms);
  queuePeak=Math.max(queuePeak,tileQueue.length);
  activePeak=Math.max(activePeak,activeTiles);
  const hd=map.style.tileManagers.hd;
  if(!hd)return;
  for(const key of hd.getRenderableIds()){
   if(seen.has(key))continue;
   const {x,y,z}=hd._inViewTiles.getTileById(key).tileID.canonical;
   seen.set(key,{x,y,z,ms});
   first??=ms
  }
 }
 map.on('render',frame);
 window.slopeTrace=()=>{
  map.off('render',frame);
  map.off('data',onData);
  transform.locationToScreenPoint=project;
  const intervals=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b);
  const percentile=p=>intervals[Math.floor(intervals.length*p)]??null;
  return {first,activePeak,queuePeak,projections,normal,detail,dataEvents,stacks:rt?._stacks,frames:frames.length,p95:percentile(.95),
   p99:percentile(.99),fps:1000*intervals.length/(frames.at(-1)-frames[0]),seen:[...seen.values()]}
 }
}"""

SAMPLE = """async () => {
 const trace=window.slopeTrace();
 const tm=map.terrain.tileManager, rt=map.painter.renderToTexture;
 const sizes=new Map(), get=rt.getTexture;
 rt.getTexture=function(tile){
  if(this._stacks.at(-1).includes('hd')){
   const rid=tile.rtt[this._stacks.length-1];
   sizes.set(tile.tileID.key,(rid.detail?this.detailPool:this.pool)._tileSize)
  }
  return get.call(this,tile)
 };
 try{
  await new Promise(resolve=>{map.once('render',resolve);map.triggerRepaint()})
 }finally{rt.getTexture=get}
 const tiles=tm.getRenderableTiles(), hd=map.style.tileManagers.hd;
 const ids=hd.getRenderableIds().map(k=>hd._inViewTiles.getTileById(k).tileID.canonical);
 const at=(p,t)=>Math.floor(p.x*2**t.z)===t.x&&Math.floor(p.y*2**t.z)===t.y;
 const samples=[];
 // Depth may have been cached before asynchronous DEM arrival. Refresh
 // the coordinate attachment before reading terrain, in both builds.
 map.painter.terrainFacilitator.dirty=true;
 map.painter.maybeDrawDepthAndCoords(true);
 for(const x of [.72,.78,.84,.9])for(const y of [.25,.35,.45,.55,.65]){
  const ll=map.unproject([map.getCanvas().clientWidth*x,map.getCanvas().clientHeight*y]);
  const p=maplibregl.MercatorCoordinate.fromLngLat(ll);
  const tile=tiles.find(t=>at(p,t.tileID.canonical));
  const drawn=rt._coordsAscending.hd?.[tile?.tileID.key]||[];
  const z=Math.max(-1,...drawn.map(t=>t.canonical).filter(t=>at(p,t)).map(t=>t.z));
  const size=sizes.get(tile?.tileID.key)??null;
  const render=tile?.tileID.canonical.z;
  const effective=size&&z>=0?Math.min(z,render+Math.log2(size/256)):null;
  const mpp=40075016.686*Math.cos(ll.lat*Math.PI/180)/256;
  samples.push({x,y,lng:ll.lng,lat:ll.lat,z,render,size,effective,loss:effective===null?null:z-effective,
   sourceMpp:z>=0?mpp/2**z:null,effectiveMpp:effective===null?null:mpp/2**effective,
   ready:trace.seen.find(t=>t.z===z&&at(p,t))?.ms,
   dem:tile&&tm.getSourceTile(tile.tileID,true)?.tileID.canonical.z})
 }
 const gl=map.painter.context.gl, ext=gl.getExtension('WEBGL_debug_renderer_info');
 delete trace.seen;
 return {...trace,gpu:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),alt:cameraAltitude(),center:map.getCenter(),zoom:map.getZoom(),actualPitch:map.getPitch(),demSource:activeDem().name,
   imagery:ids.length,terrain:tiles.length,samples,
   coverage:tiles.map(t=>{
    const id=t.tileID,images=rt._coordsAscending.hd?.[id.key]||[];
    return {key:id.canonical.toString(),...(typeof screenFootprint==='function'?screenFootprint(id.canonical):{}),
     deep:images.filter(v=>v.canonical.z>=id.canonical.z+3).length}
   }),
   targets:tiles.filter(t=>sizes.get(t.tileID.key)===1024).map(t=>t.tileID.canonical.toString()),
   rttBytes:[rt.pool,rt.detailPool].reduce((n,p)=>n+(p&&(p===rt.pool||rt.detailFbo)?4*p._tileSize**2*(1+p._objects.length):0),0)}
}
"""

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('label')
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--live', action='store_true')
    parser.add_argument('--before-port', action='store_true', help='Use the e3be8a1 renderer')
    parser.add_argument('--revisit', action='store_true')
    parser.add_argument('--steady', action='store_true', help='Measure 90 forced repaints after loading')
    parser.add_argument('--profile', action='store_true', help='Count GL calls and time main-window bitmap decoding')
    parser.add_argument('--quality', choices=['low','medium','high'], default='medium')
    parser.add_argument('--altitude', type=float)
    parser.add_argument('--pose', nargs=4, type=float, default=[6.760547,45.821596,14.8,115])
    parser.add_argument('--pitch', nargs='+', type=int, default=[60, 70, 75])
    args = parser.parse_args()
    out = Path('artifacts') / Path(args.label).name
    out.mkdir(parents=True, exist_ok=True)
    perf.mock_assets()
    buf = io.BytesIO()
    Image.new('RGB', (256, 256), (128, 0, 0)).save(buf, 'PNG')
    perf.MOCK_DEM['p256'] = buf.getvalue()
    server, port = perf.start_server()
    rows = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge')
        for pitch in args.pitch:
            rec = SlopeRecorder()
            rec.live = args.live
            rec.before_port = args.before_port
            ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
                rec, layers=dict(base='satellite', satelliteMode='esri', modeVersion=2, terrain=True,
                                 space=False, contours=False),
                options=dict(graphicsQuality=args.quality), viewport=(1920, 960))
            perf.wait_ready_idle(page)
            rec.requests.clear()
            traffic = TileTraffic(page)
            if args.profile:
                page.evaluate(PROFILE)
            page.evaluate(TRACE)
            elapsed = page.evaluate("""async ([pitch,lng,lat,zoom,bearing,altitude])=>{
              const t=performance.now();
              const pose={center:[lng,lat],zoom,bearing,pitch};
              map.jumpTo(pose);
              if(altitude){
               const tr=map.transform;
               tr.setElevation(verticalPose(tr,altitude).elevation);
               map._update(true)
              }
              return new Promise(resolve=>{
               map.once('idle',()=>resolve(performance.now()-t));
               setTimeout(()=>resolve(null),30000)
              })
            }""", [pitch,*args.pose,args.altitude])
            page.wait_for_function('!!map.terrain && map.style.tileManagers.hd', timeout=30000)
            profile = page.evaluate('window.stopSlopeProfile()') if args.profile else None
            row = page.evaluate(SAMPLE)
            if profile:
                row['profile'] = profile
            if args.steady:
                page.evaluate(TRACE)
                row['steady'] = page.evaluate("""() => new Promise(resolve=>{
                 let left=90;
                 function repaint(){
                  if(--left) return map.triggerRepaint();
                  map.off('render',repaint);
                  resolve(window.slopeTrace())
                 }
                 map.on('render',repaint);
                 map.triggerRepaint()
                })""")
                del row['steady']['seen']
            row.update(beforePort=args.before_port, pitch=pitch, pose=args.pose, live=args.live,
                       quality=args.quality, idle=round(elapsed) if elapsed else None,
                       requests=rec.count(lambda r:r['kind']=='raster'),
                       encodedBytes=traffic.bytes, cancelled=traffic.cancelled, failed=traffic.failed)
            rows.append(row)
            (out/'results.json').write_text(json.dumps(rows, indent=1))
            print({k:v for k,v in row.items() if k not in ('samples','coverage')}, flush=True)
            print([(s['z'],s.get('render'),s['loss']) for s in row['samples']], flush=True)
            page.screenshot(path=out/f'{pitch}.png')
            page.evaluate("""samples=>{
             const mapBox=map.getCanvas().getBoundingClientRect();
             for(const s of samples){
              const label=document.createElement('div');
              label.style.cssText='position:fixed;z-index:9999;color:white;font:14px monospace;padding:6px;border:1px solid white';
              label.style.left=mapBox.x+mapBox.width*s.x-36+'px';
              label.style.top=mapBox.y+mapBox.height*s.y-16+'px';
              label.style.background=s.loss===0?'#00634d':s.loss===1?'#925004':'#9d1834';
              label.textContent=s.z+' → '+(s.effective??'?');
              document.body.append(label)
             }
            }""", row['samples'])
            page.screenshot(path=out/f'{pitch}-lod.png')
            if args.revisit:
                page.evaluate("""async ()=>{
                 map.jumpTo({bearing:map.getBearing()+30});
                 await new Promise(resolve=>{map.once('idle',resolve);setTimeout(resolve,20000)})
                }""")
                rec.requests.clear()
                page.evaluate(TRACE)
                row['returnIdle']=page.evaluate("""async bearing=>{
                 const start=performance.now();
                 map.jumpTo({bearing});
                 return new Promise(resolve=>{
                  map.once('idle',()=>resolve(performance.now()-start));
                  setTimeout(()=>resolve(null),20000)
                 })
                }""", args.pose[-1])
                row['returnRequests']=rec.count(lambda r:r['kind']=='raster')
                row['returnTrace']=page.evaluate(SAMPLE)
                (out/'results.json').write_text(json.dumps(rows, indent=1))
            assert not errors, errors
            ctx.close()
        browser.close()
    server.shutdown()
    if args.check:
        for row in rows:
            limit = dict(low=12.25, medium=49, high=49)[args.quality]
            assert row['idle'] and row['rttBytes'] <= limit*1024**2, row['pitch']
            if args.steady:
                assert row['steady']['frames'] >= 90
            if args.altitude:
                assert abs(row['alt']-args.altitude)<1
            if args.live:
                assert not row['failed'] and row['encodedBytes']>0 and row['demSource']=='Mapzen'
            if args.revisit:
                assert row['returnIdle'] and row['returnRequests']==0
                for a,b in zip(row['samples'],row['returnTrace']['samples']):
                    assert abs(a['lat']-b['lat'])<.001 and abs(a['lng']-b['lng'])<.001
            assert all(s['z']>=0 and s['loss'] is not None and s['loss']<=1
                       for s in row['samples']), row['pitch']

if __name__ == '__main__':
    main()
