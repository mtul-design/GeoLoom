"""Reproduce the low-altitude Ctrl+drag benchmark with local imagery and DEM."""
import perf
from playwright.sync_api import sync_playwright


MEASURE = """async zoom => {
  clearSkyLook();
  applySettings();
  applyLayers();
  map.jumpTo({bearing:0,pitch:85,zoom,center:[42.45,43.35]});
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  await wait(2400);
  const eye = Array.from(map.transform.cameraPosition);
  const cv = map.getCanvas(), width = cv.width;
  const send = (type,x,y) => cv.dispatchEvent(new PointerEvent(type,{
    pointerId:9, button:0, buttons:type==='pointerup'?0:1, ctrlKey:true,
    clientX:960+x, clientY:540+y, bubbles:true, cancelable:true
  }));
  send('pointerdown',0,0);
  send('pointermove',0,-13);
  flushCameraInput();
  await wait(500);
  const ts=[], frame=()=>ts.push(performance.now()), start=performance.now();
  map.on('render',frame);
  while(performance.now()-start<3000){
    send('pointermove',80*(performance.now()-start)/3000,-13);
    await new Promise(requestAnimationFrame);
  }
  const dt=performance.now()-start;
  map.off('render',frame);
  const intervals=ts.slice(1).map((v,i)=>v-ts[i]).sort((a,b)=>a-b);
  const info={fps:+(1000*ts.length/dt).toFixed(1),
    p95:Math.round(intervals[Math.floor(intervals.length*.95)]),
    angle:look?.angle,virtual:!!skyLook,bearing:map.getBearing(),
    altitude:Math.round(cameraAltitude()),terrain:!!map.terrain,width,preview:cv.width};
  send('pointermove',80,-13);
  send('pointerup',80,-13);
  info.driftMeters=Math.hypot(...eye.map((v,i)=>v-map.transform.cameraPosition[i]))*6371008;
  info.after=cv.width;
  return info;
}"""


def main():
    perf.mock_assets()
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            _, page, errors = perf.open_page(
                browser, f'http://127.0.0.1:{port}/index.html', perf.Recorder(),
                layers={'space': False, 'base': 'satellite', 'terrain': False},
                viewport=(1920, 1080))
            perf.wait_ready_idle(page)
            page.wait_for_function('citiesData.features.length>0')
            page.evaluate("""()=>{
              preferences.space=true;preferences.terrain=true;applyLayers();
              map.jumpTo({center:[42.45,43.35],zoom:16,pitch:85,bearing:0});
            }""")
            page.wait_for_function('terrainActive&&demReady')
            page.wait_for_timeout(3000)
            for zoom in (16, 15.5, 15):
                result = page.evaluate(MEASURE, zoom)
                print(zoom, result)
                assert result['terrain'] and result['width'] == result['after']
                assert result['bearing'] and result['fps'] > 0
                assert result['virtual'] and abs(result['angle'] - 90) < 1
                assert result['driftMeters'] < 0.1
            assert not errors, errors
            browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
