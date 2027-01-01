"""Full HD navigation on local imagery and mocked online sources. Run with Edge."""
import perf
from playwright.sync_api import sync_playwright
perf.mock_assets()
srv, port = perf.start_server()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge')
    rec = perf.Recorder()
    ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html', rec,
        layers={'space': False, 'base':'satellite','terrain':False,'contours':False}, viewport=(1920,1080))
    perf.wait_ready_idle(page)
    print("zoom [render FPS, p95 ms, settle ms] imagery requests")
    for z in [5,9,13,16,3]:
        rec.requests.clear()
        print(z,page.evaluate("""async z=>{
          const frames=[], start=performance.now();
          const frame=()=>frames.push(performance.now());
          map.on('render',frame);
          const done=new Promise(r=>map.once('idle',()=>r(true)));
          map.easeTo({center:[40,50],zoom:z,duration:1200});
          await new Promise(r=>map.once('moveend',r));
          map.off('render',frame);
          const end=performance.now();
          const idle=await Promise.race([done,new Promise(r=>setTimeout(()=>r(false),6000))]);
          const dt=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b);
          const id=desiredSatellite()||'overview', manager=map.style.tileManagers[id];
          // Higher detail presets may refine past z+1. Require that the
          // centre itself is covered at the requested resolution or better.
          const center=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
          const levels=manager.getRenderableIds().map(k=>manager._inViewTiles.getTileById(k))
            .filter(t=>t.hasData()).map(t=>t.tileID.canonical)
            .filter(t=>t.x===Math.floor(center.x*2**t.z)&&t.y===Math.floor(center.y*2**t.z))
            .map(t=>t.z);
          if(!idle || map.getSource(id).tileSize!==256 || !levels.some(level=>level>=Math.min(z+1,map.getSource(id).maxzoom)))
            throw Error('Incomplete refinement at '+z+' idle='+idle+' tileSize='+map.getSource(id).tileSize+': '+levels);
          return [Math.round(frames.length*1000/(end-start)), Math.round(dt[Math.floor(.95*dt.length)]),idle?Math.round(performance.now()-end):null]
        }""", z),len([r for r in rec.requests if 'sentinel/' in r['url'] or r['kind']=='raster']),flush=True)
    page.wait_for_function("""['borders','lakes','rivers'].every(id=>map.querySourceFeatures(id).length>0)""")
    assert not page.evaluate('fail') and not errors, errors
    browser.close()
srv.shutdown()
