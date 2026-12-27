"""Replay a small pan with delayed, zoom-coloured Esri tiles over terrain."""
import io
from PIL import Image
from playwright.sync_api import sync_playwright
import perf
from test_esri_zoom import INIT


class Levels(perf.Recorder):
    def handle(self, route, request):
        if 'arcgisonline.com' in request.url:
            z = int(request.url.split('/')[-3])
            buf = io.BytesIO()
            Image.new('RGB', (256, 256), (220, 40, 40) if z % 2 else (40, 220, 40)).save(buf, 'PNG')
            perf.MOCK_DEM['jpg'] = buf.getvalue()
        super().handle(route, request)


PAN = """async pitch=>{
 map.jumpTo({center:[42.45,43.35],zoom:11.82,pitch,bearing:0});
 await new Promise(resolve=>map.once('idle',resolve));
 const manager=map.style.tileManagers.hd;
 function centerLevel(){
   const p=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
   const levels=manager.getRenderableIds().map(k=>manager._inViewTiles.getTileById(k).tileID.canonical)
    .filter(({x,y,z})=>x===Math.floor(p.x*2**z)&&y===Math.floor(p.y*2**z)).map(t=>t.z);
   return Math.max(-1,...levels);
 }
 const initial=centerLevel(), seen=new Set(), start=requestsHD;
 const record=()=>seen.add(centerLevel());
 map.on('render',record);
 const done=new Promise(resolve=>map.once('moveend',resolve));
 map.easeTo({center:[42.451,43.35],duration:1300,easing:t=>t});
 await done;
 await new Promise(resolve=>map.once('idle',resolve));
 map.off('render',record);
 return {initial,levels:[...seen],requests:requestsHD-start,final:centerLevel()};
}"""


def main():
    perf.mock_assets()
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge')
            ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
                Levels(), layers=dict(base='satellite', satelliteMode='esri', terrain=True,
                space=False, contours=False, oceanSurface=False), options=dict(graphicsQuality='high'),
                viewport=(1280,720), extra_init=INIT)
            perf.wait_ready_idle(page)
            page.evaluate("()=>{stopWarmup();warmAllowed=isSpeculationAllowed=()=>false}")
            results = []
            for pitch in (0, 60):
                result = page.evaluate(PAN, pitch)
                print(pitch, result, flush=True)
                results.append(result)
            assert not errors, errors
            for r in results:
                assert r['initial'] >= 12 and r['levels'] == [r['initial']] and r['final']==r['initial'], r
            # Reproduce MapLibre's style reload on an already decoded DEM.
            reload = page.evaluate('''async()=>{
              const manager=map.style.tileManagers.heightmap;
              const key=manager.getRenderableIds().find(id=>manager.getTileByID(id)?.dem);
              const tile=manager.getTileByID(key),dem=tile.dem,actor=tile.actor;
              const requests=__perfSnapshot().dem.requests;
              await manager._reloadTile(key,'reloading');
              return {state:tile.state,reused:!!actor&&tile.actor===actor&&tile.dem===dem,
                requests:__perfSnapshot().dem.requests-requests};
            }''')
            print('DEM style reload',reload)
            assert reload == dict(state='loaded',reused=True,requests=0), reload
            orbit = page.evaluate("""async ()=>{
              const draw=map.getSource('draw'), setData=draw.setData;
              let writes=0;
              draw.setData=function(...args){writes++;return setData.apply(this,args)};
              const height=map.getSource('heightmap').calculateTileZoom;
              const before=height(11.66,1.4,.619,1), after=height(11.66,1.4,.621,1);
              const raster=map.getSource('hd').calculateTileZoom;
              const levels=[.619,.621].map(h=>raster(11.66,1.4,h,1));
              for(const pitch of [59,56,53,52,48,42,30,18,0]){
                map.jumpTo({pitch,bearing:60-pitch,zoom:10.66+(60-pitch)*.006});
                await new Promise(resolve=>map.once('render',resolve));
              }
              draw.setData=setData;
              await new Promise(resolve=>map.once('idle',resolve));
              return {writes,before,after,levels};
            }""")
            print('orbit',orbit)
            assert orbit['writes']==0 and abs(orbit['after']-orbit['before']) < .15, orbit
            assert abs(orbit['levels'][0]-orbit['levels'][1]) <= 1, orbit
            assert not errors, errors
            ctx.close()
            browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
