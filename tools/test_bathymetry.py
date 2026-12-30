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
    assert p.evaluate("""async()=>{
      const img=new ImageData(2,2);
      img.data.set([128,0,0,255,126,0,0,255,128,9,0,255,128,0,0,255]);
      const grid=parseMarineGrid('Grid bounds: GeneralBounds[(3, 53), (8, 56)]\\nContents:\\nBand 0:\\n-41.5 NaN\\n-42 -43');
      const actual=new ImageData(2,2);
      actual.data.set(img.data);
      const ok=await marineDepth(actual,10,526,328,{controller:new AbortController(),priority:'high'});
      return ok&&actual.marineSamples===3&&actual.data[8]===128&&actual.data[9]===9&&grid.data[0]===-41.5&&Number.isNaN(grid.data[1])&&
        !marineRequest(10,30,500)&&marineRequest(10,526,328).includes('emodnet__mean')
    }""")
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
    p.evaluate("""()=>{
      document.querySelector('[data-scene=ocean]').click();
      const slider=document.querySelector('[data-ocean-opacity]');
      slider.value=35;slider.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('[data-dive]').click()
    }""")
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
    assert p.evaluate('''()=>{
      const z=terrainDepthPyramid();
      if(!z||z.length!==7||!z[0].some(Number.isFinite))return false;
      for(let i=1;i<z.length;i++){
        const w=64>>i;
        for(let j=0;j<w*w;j++){
          const a=Math.floor(j/w)*4*w+2*(j%w),d=z[i-1];
          if(z[i][j]!==Math.max(d[a],d[a+1],d[a+2*w],d[a+2*w+1]))return false
        }
      }
      return true
    }''')
    assert not errors,errors[:2]
    browser.close()

if __name__=='__main__':
    srv,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw,port)
    finally:
        srv.shutdown()
