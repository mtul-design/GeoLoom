"""Exercise signed DEM, adaptive mesh, water controls and dive in WebGL."""
import io, os
from PIL import Image
from playwright.sync_api import sync_playwright
import perf

def run(pw, port):
    perf.mock_assets()
    for size in (256,512):
        buf=io.BytesIO()
        Image.new('RGB',(size,size),(126,0,0)).save(buf,'PNG')
        perf.MOCK_DEM[f'p{size}']=buf.getvalue()
    browser=pw.chromium.launch(channel='msedge',headless=True,args=['--enable-gpu','--use-angle=d3d11'])
    ctx,p,errors=perf.open_page(browser,f'http://127.0.0.1:{port}/index.html',perf.Recorder(),
        layers=dict(terrain=True,space=False,contours=False,water=False),viewport=(960,540))
    perf.wait_ready_idle(p)
    p.evaluate("void map.jumpTo({center:[-150,30],zoom:18,pitch:0,elevation:0})")
    p.wait_for_function('terrainActive&&demReady&&GeoScene.elevation([-150,30])!==null')
    perf.wait_ready_idle(p)
    probe=p.evaluate("""()=>{
      const values=contourFeatures([-212,212,-212,212],2,2,[0,1],[0,1],7);
      const levels=values.map(f=>f.properties);
      const wheel=()=>{
        const e=new WheelEvent('wheel',{deltaY:-120,clientX:480,clientY:270,bubbles:true,cancelable:true});
        canvas.dispatchEvent(e);return map.scrollZoom._wheelZoomRate*450
      };
      const old=map.terrain.pointCoordinate;
      map.terrain.pointCoordinate=()=>null;
      // Measure braking relative to the configured unbraked wheel speed.
      const speed=Number(options.zoomSpeed);
      const expected=terrainWheelLimit(new maplibregl.Point(480,270)).factor;
      const rate=wheel()/speed;
      map.terrain.pointCoordinate=old;
      return {rate,expected,major:levels.filter(s=>s.major).map(s=>s.elevation),minor:levels.some(s=>s.elevation===-7&&!s.major),
        shade:!!map.getLayer('sunlight'),step:contourInterval(17)}
    }""")
    print('probe',probe,flush=True)
    assert probe['major']==[-200,-100,0,100,200] and probe['minor'] and probe['step']==5
    assert probe['shade'] and 0<probe['rate']<1
    assert abs(probe['rate']-probe['expected'])<1e-8
    p.wait_for_timeout(500)
    p.evaluate("void map.jumpTo({zoom:18})")
    if os.getenv('LIVE_EMODNET'):
        p.route("**/wcs?**", lambda r:r.continue_())
        value=p.evaluate("""async()=>{
          const pos=maplibregl.MercatorCoordinate.fromLngLat([5.05,54.05]);
          const x=Math.floor(pos.x*4096),y=Math.floor(pos.y*4096);
          const img=await fetchDemTile(12,x,y,new AbortController().signal);
          return [img.marineSamples,demSampleHeight(img,12,pos)]
        }""")
        print('North Sea',value,flush=True)
        assert value[0] and -60<value[1]<-20
    p.route("**/wcs?**",lambda r:r.fulfill(body="Grid bounds: GeneralBounds[(3, 53), (8, 56)]\nContents:\nBand 0:\n-41.5 NaN\n-42 -43",headers={"Access-Control-Allow-Origin":"*"}))
    marine=p.evaluate("""async()=>{
      const img=new ImageData(2,2);
      img.data.set([128,0,0,255,126,0,0,255,128,9,0,255,128,0,0,255]);
      const grid=parseMarineGrid('Grid bounds: GeneralBounds[(3, 53), (8, 56)]\\nContents:\\nBand 0:\\n-41.5 NaN\\n-42 -43');
      const actual=new ImageData(2,2);
      actual.data.set(img.data);
      const originalParse=parseMarineGrid,originalMerge=mergeMarine;
      let uiCalls=0;
      parseMarineGrid=(...args)=>{uiCalls++;return originalParse(...args)};
      mergeMarine=(...args)=>{uiCalls++;return originalMerge(...args)};
      const ok=await marineDepth(actual,10,526,328,{controller:new AbortController(),priority:'high'});
      parseMarineGrid=originalParse;mergeMarine=originalMerge;
      mergeMarine(img,10,526,328,grid);
      return {uiCalls,correct:ok&&actual.marineSamples===3&&actual.data[8]===128&&actual.data[9]===9&&
        actual.data.every((v,i)=>v===img.data[i])&&grid.data[0]===-41.5&&Number.isNaN(grid.data[1])&&
        !marineRequest(10,30,500)&&marineRequest(10,526,328).includes('emodnet__mean')}
    }""")
    print('marine',marine,flush=True)
    # Abort after dispatch, then simulate a worker failure. Neither may
    # detach or partially overwrite the original full-resolution DEM.
    recovery=p.evaluate("""async()=>{
      const post=Worker.prototype.postMessage,controller=new AbortController();
      const img=new ImageData(512,512);
      img.data.fill(0);img.data.set([128,9,0,255]);
      try{
        Worker.prototype.postMessage=function(...args){
          post.apply(this,args);
          if(args[0]?.img)controller.abort()
        };
        const ok=await marineDepth(img,10,526,328,{controller,priority:'high'});
        const intact=controller.signal.aborted&&!ok&&img.data.length===1048576&&
           img.data[1]===9&&img.data[4]===0&&img.marineSamples===undefined;
        Worker.prototype.postMessage=function(...args){
          if(args[0]?.img)throw Error('worker failed');
          post.apply(this,args)
        };
        const recovered=await marineDepth(img,10,526,328,{controller:new AbortController(),priority:'high'});
        return {intact,recovered,samples:img.marineSamples,land:img.data[1]}
      }finally{Worker.prototype.postMessage=post}
    }""")
    print('recovery',recovery,flush=True)
    assert recovery==dict(intact=True,recovered=True,samples=512*512-1,land=9),recovery
    depth=p.evaluate('GeoScene.elevation([-150,30])')
    print('floor',depth,flush=True)
    assert depth==-512
    stats=p.evaluate('''()=>{
      const t=map.terrain,id=t.tileManager.getRenderableTiles()[0].tileID;
      const full=t.meshSize,flat=t.getTerrainMesh(id).segments.get()[0].primitiveLength;
      return {flat,full:2*full*full}
    }''')
    print(stats,flush=True)
    assert stats['flat']<stats['full']
    p.evaluate("void map.jumpTo({zoom:15.5})")
    perf.wait_ready_idle(p)
    before=p.evaluate('map.getZoom()')
    p.evaluate("""()=>{
      document.querySelector('[data-scene=ocean]').click();
      const slider=document.querySelector('[data-ocean-opacity]');
      slider.value=35;slider.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('[data-dive]').click()
    }""")
    assert abs(p.evaluate('map.getZoom()')-before)<.15
    p.wait_for_function('cameraAltitude()< -10')
    print('camera',p.evaluate('cameraAltitude()'),flush=True)
    assert p.evaluate("Array.from(document.querySelectorAll('[data-ocean-opacity]')).every(el=>el.value==='35')")
    p.evaluate("document.querySelector('[data-dive]').click()")
    p.wait_for_function('cameraAltitude()>0')
    p.evaluate("void map.jumpTo({pitch:48,zoom:12,elevation:0})")
    perf.wait_ready_idle(p)
    p.evaluate("void map.triggerRepaint()")
    p.wait_for_timeout(500)
    print('visibility',p.evaluate('map.terrain.geoVisibility?.stats'),flush=True)
    pyramid=p.evaluate('''()=>{
      const terrain=map.terrain,original=terrain.getElevationForLngLatZoom,locations=new Set();
      let samples=0;
      terrain.getElevationForLngLatZoom=function(ll,zoom){
        locations.add(ll.lng+'/'+ll.lat);samples++;
        return original.call(this,ll,zoom)
      };
      const z=terrainDepthPyramid();
      terrain.getElevationForLngLatZoom=original;
      if(!z||z.length!==7||!z[0].some(Number.isFinite))return false;
      for(let i=1;i<z.length;i++){
        const w=64>>i;
        for(let j=0;j<w*w;j++){
          const a=Math.floor(j/w)*4*w+2*(j%w),d=z[i-1];
          if(z[i][j]!==Math.max(d[a],d[a+1],d[a+2*w],d[a+2*w+1]))return false
        }
      }
      return {samples,unique:locations.size}
    }''')
    print('pyramid',pyramid,flush=True)
    assert marine['correct'] and marine['uiCalls']==0,marine
    assert pyramid and pyramid['samples']==pyramid['unique']>0,pyramid
    assert not errors,errors[:2]
    browser.close()

if __name__=='__main__':
    srv,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw,port)
    finally:
        srv.shutdown()
