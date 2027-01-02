"""A buried orbit pivot must not determine zoom on return to nadir."""
from playwright.sync_api import sync_playwright
import perf
import io
from PIL import Image


def run(pw, port):
    perf.mock_assets()
    for size in (256, 512):
        buf = io.BytesIO()
        Image.new('RGB', (size, size), (136, 52, 0)).save(buf, 'PNG')  # 2100 m
        perf.MOCK_DEM[f'p{size}'] = buf.getvalue()
    browser = pw.chromium.launch(channel='msedge', args=['--enable-gpu','--use-angle=d3d11'])
    _, p, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html', perf.Recorder(),
        options=dict(startup='last'), layers=dict(terrain=True, space=False, contours=False, water=False), viewport=(1440,800))
    perf.wait_ready_idle(p)
    p.evaluate("map.jumpTo({center:[40.99246,43.569364],zoom:10.3,pitch:0})")
    p.wait_for_function('terrainActive&&demReady')
    perf.wait_ready_idle(p)
    step = p.evaluate("""()=>{
      const t=map.transform;
      manualHeight=t.elevation+4000-cameraAltitude();
      t.setElevation(manualHeight);
      const length=cameraAltitude()-manualHeight;
      const limit=terrainWheelLimit(t.centerPoint);
      map._update(true);
      return length*(1-2**(-limit.advance))
    }""")
    assert 0 < step <= (4000-2170)/4, step
    p.wait_for_function("map.getZoom()>13")
    perf.wait_ready_idle(p)
    def state():
        return p.evaluate("""()=>({z:map.getZoom(),alt:cameraAltitude(),ref:map.transform.elevation,
          floor:cameraFloor(map.transform).safe,tiles:map.terrain.tileManager.getRenderableTiles().map(i=>i.tileID.canonical.z)})""")
    s=state()
    print(s,flush=True)
    assert abs(s['alt']-4000)<1 and s['z']>13 and max(s['tiles'])>=11
    p.mouse.move(720, 400)
    for _ in range(32):
        p.mouse.wheel(0, -120)
        p.wait_for_timeout(55)
    p.wait_for_timeout(800)
    end = state()
    print(end, flush=True)
    assert 2169.99 <= end['alt'] < 3500 and end['alt'] >= end['floor']-.01
    assert end['z'] > s['z']
    # A sky miss must not turn a floating transform centre into a pivot.
    assert p.evaluate("""()=>{
      const terrain=map.terrain,pick=terrain.pointCoordinate;
      terrain.pointCoordinate=()=>null;
      try{return orbitAnchor(map.transform,new maplibregl.Point(700,20))===null}
      finally{terrain.pointCoordinate=pick}
    }""")
    p.evaluate("""()=>{
      map.jumpTo({zoom:13.1,pitch:40,bearing:15,elevation:49000});
      const t=map.transform;
      window.eyeBefore=Array.from(t.cameraPosition);
      window.rayBefore=Array.from(t.getRayDirectionFromPixel(t.centerPoint))
    }""")
    p.wait_for_function("map.getZoom()<12")
    assert p.evaluate("""()=>{
      const t=map.transform,ray=t.getRayDirectionFromPixel(t.centerPoint);
      return Math.hypot(...eyeBefore.map((x,i)=>x-t.cameraPosition[i]))*orbitEarthRadius<.01 &&
             Math.hypot(...rayBefore.map((x,i)=>x-ray[i]))<1e-6
    }""")
    before_reload = state()
    p.evaluate("rememberView()")
    p.reload()
    p.wait_for_function('terrainActive&&demReady')
    perf.wait_ready_idle(p)
    after_reload = state()
    print('reload', before_reload['alt'], after_reload['alt'], flush=True)
    assert abs(before_reload['alt'] - after_reload['alt']) < 1
    p.evaluate("void map.jumpTo({pitch:85,zoom:11,elevation:2100})")
    perf.wait_ready_idle(p)
    p.mouse.move(720, 65)
    assert p.evaluate("!map.terrain.pointCoordinate(new maplibregl.Point(720,65))")
    before = state()
    p.mouse.wheel(0, -120)
    p.wait_for_timeout(600)
    assert abs(state()['z']-before['z']) < .001
    p.mouse.wheel(0, 120)
    p.wait_for_timeout(600)
    assert state()['z'] < before['z']
    assert not errors,errors
    browser.close()


if __name__=='__main__':
    srv,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw,port)
    finally:
        srv.shutdown()
