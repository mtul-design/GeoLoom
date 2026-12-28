"""Fixed local visual controls, in a new Edge profile with the original or published client."""
import argparse
from datetime import datetime, timezone
from pathlib import Path
import perf
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("app", type=Path)
parser.add_argument("name")
args = parser.parse_args()
perf.APP = args.app.resolve()
perf.mock_assets()
server, port = perf.start_server()
out = perf.ROOT / 'artifacts' / 'controls'
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge')
    rec = perf.Recorder()
    ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html', rec,
        layers=dict(base='satellite', terrain=False, space=True, mine=True, satelliteMode='sentinel'),
        options=dict(graphicsQuality='high'), viewport=(1440,900))
    ready, idle = perf.wait_ready_idle(page)
    print('ready, idle', ready, idle)
    # Sky orientation uses UTC. Keep rAF and performance.now running for camera motion.
    page.clock.set_fixed_time(datetime(2026, 12, 28, 9, 0, tzinfo=timezone.utc))
    for name, camera in [('globe',[40,50,2,0]),('mountain',[42.439,43.355,12.52,54.2])]:
        page.evaluate("""([x,y,zoom,pitch])=>{
         map.jumpTo({center:[x,y],zoom,pitch,bearing:0});
         preferences.terrain=zoom>6;
         if(preferences.terrain){
          rows=[{id:'ball',kind:'sphere',pts:[[x,y]],layerId:'home',name:'Sphere',threeD:true,
                 size:180,height:320,base:0,color:'#ff8040'}];
          selected='ball';draw()
         }
         applyLayers();applyGraphics()
        }""", camera)
        if name == 'mountain':
            page.wait_for_function("demReady&&map.getSource('satellite')&&map.isSourceLoaded('satellite')")
        page.wait_for_function("map.getSource('satellite')===undefined || map.isSourceLoaded('satellite')")
        page.wait_for_timeout(2500)
        page.evaluate("updateSky()")
        print(name,page.evaluate("""()=>[map.getZoom(),map.getPitch(),map.getBearing(),map.getCenter().toArray(),
            map.getLayersOrder().filter(id=>map.getLayer(id).type==='custom'),map.terrain?.meshSize]"""))
        page.screenshot(path=out / f'{args.name}-{name}.png')
        print(page.evaluate("""async()=> {
          const frames=[],tick=()=>frames.push(performance.now());
          map.on('render',tick);
          const done=map.once('moveend');
          map.easeTo({bearing:90,duration:2800,essential:true,easing:t=>t});
          await done;
          map.off('render',tick);
          const gaps=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b);
          return [1000*gaps.length/(frames.at(-1)-frames[0]),gaps[Math.ceil(.95*gaps.length)-1]]
        }"""))
    assert not errors, errors[:2]
    browser.close()
server.shutdown()
