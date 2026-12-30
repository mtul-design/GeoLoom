"""Check the real desktop graphics controls against separate DEM and imagery LOD functions."""
import perf
from playwright.sync_api import sync_playwright

def run(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel="msedge", headless=True)
    ctx, page, errors = perf.open_page(browser, f"http://127.0.0.1:{port}/index.html", perf.Recorder(),
        options={"graphicsQuality":"medium"}, layers={"terrain":True,"space":False})
    ev=page.evaluate
    ev("atlasReady")
    ev("void map.jumpTo({center:[40.69,43.64],zoom:11,pitch:55})")
    page.wait_for_function("document.getElementById('detail-terrainDistance') && map.terrain",timeout=12000)
    assert ev("Array.from(document.querySelectorAll('#detailRows input'),s=>s.valueAsNumber)")==[1.75,48,5,124,124,1,26,2048]
    assert ev("terrainTextureSize()===1024 && map.terrain.meshSize===48")
    def measure(n):
        return ev("""n=>{
          const input=$('detail-terrainDistance');
          input.value=n;input.dispatchEvent(new Event('input'));input.dispatchEvent(new Event('change'));
          const dem=map.getSource('heightmap').calculateTileZoom;
          return [dem(10,4,.3,1),dem(10,0,1,1),viewLod(10,4,.3,1)]
        }""",n)
    low,high=measure(50),measure(500)
    print(low,high)
    assert high[0]>low[0]+1 and high[1:]==low[1:]
    assert ev("JSON.parse(localStorage.geoDetail).terrainDistance")==500
    page.reload()
    ev("atlasReady")
    assert ev("graphicsPreset().terrainDistance")==500
    page.click("#detailGrip button")
    page.screenshot(path=perf.ROOT/"artifacts"/"detail-500.png")
    page.click(".detailBottom button")
    assert ev("graphicsPreset().terrainDistance")==124
    assert not errors,errors
    browser.close()

if __name__=="__main__":
    srv,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw,port)
    finally:
        srv.shutdown()
