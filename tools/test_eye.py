"""Measure the actual globe eye during DEM changes and look gestures."""
import math
import perf
from playwright.sync_api import sync_playwright


def run(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    _, p, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html', perf.Recorder(),
        layers=dict(terrain=True, space=False, water=False, contours=False), viewport=(960, 540))
    ev = p.evaluate
    ev('atlasReady')
    ev("map.jumpTo({center:[40.6932,43.6391],zoom:16,bearing:50,pitch:78})")
    p.wait_for_function('terrainActive&&demReady')
    perf.wait_ready_idle(p)
    ev("""()=>{
        window.eye=()=>{const v=Array.from(map.transform.cameraPosition),r=Math.hypot(...v);
          return [...v.map(x=>x*6371008.8/r),(r-1)*6371008.8]};
        window.h=eye()[3]+320;
        map.terrain.getElevationForLngLatZoom=()=>h;
        map.triggerRepaint();
    }""")
    before = ev('eye()')
    p.wait_for_timeout(500)
    after = ev('eye()')
    print('lift',after[3]-before[3],'drift',math.dist(after[:3],before[:3]))
    assert after[3] >= ev('h')+69.99
    assert math.dist(after[:3],before[:3]) < .01
    p.mouse.move(480,270)
    p.keyboard.down('Control')
    for y in [325, 280, 150, 305]:
        p.mouse.down()
        p.mouse.move(545,y,steps=6)
        p.mouse.up()
        p.wait_for_timeout(280)
        delta=math.dist(ev('eye()'),after)
        print('look drift',delta)
        assert delta < .05
        p.mouse.move(480,270)
    p.keyboard.up('Control')
    assert not errors,errors
    browser.close()


if __name__=='__main__':
    srv,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw,port)
    finally:
        srv.shutdown()
