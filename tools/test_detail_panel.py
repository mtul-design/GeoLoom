"""Exercise the floating detail controls with local map fixtures in Edge."""
import perf
from playwright.sync_api import sync_playwright

perf.mock_assets()
srv, port = perf.start_server()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge')
    ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
        perf.Recorder(), layers=dict(space=False, base='satellite', terrain=True))
    perf.wait_ready_idle(page)
    page.set_default_timeout(5000)
    page.wait_for_function("document.querySelector('#detailStats').textContent.includes('·')")
    page.click('#layersBtn')
    page.click('#hideLayers')
    assert page.locator('#detailPanel').bounding_box()['y'] >= 90
    assert page.locator('#detailRows input').count() == 7
    slider = page.locator('#detail-detailFactor')
    assert slider.bounding_box()['width'] >= 480
    for value in [-4, -3.75, 0, 3.75, 4]:
        slider.fill(str(value))
        assert page.evaluate('detailShift()') == value
        assert float(page.locator('#detailFactor').input_value()) == value
    assert page.evaluate('normalizeDetailFactor(-5)===-4 && normalizeDetailFactor(5)===4')
    page.evaluate("map.jumpTo({center:[40,50],zoom:10,pitch:45});true")
    page.wait_for_function('!!map.terrain')
    for key, value in dict(detailFactor=0.5, terrainMesh=48, textureLevel=0, distance=125,
                           motion=1, requests=12, cacheLimit=750).items():
        page.locator('#detail-'+key).fill(str(value))
    page.wait_for_function("""map.terrain?.meshSize===48 &&
        map.getSource('heightmap').geoLoomRttSize===256 &&
        detailShift()===0.5""")
    assert page.evaluate('graphicsPreset().ringDrops[1]===2.25 && graphicsPreset().ringMotion===0')
    texture = page.locator('#detail-textureLevel')
    for index, size in enumerate([256, 512, 640, 768, 896, 1024]):
        texture.fill(str(index))
        page.wait_for_function('size => map.painter.renderToTexture._rttSize === size', arg=size)
        assert texture.get_attribute('aria-valuetext') == f'{size} px'
        page.evaluate('() => new Promise(resolve => map.once("render", () => resolve(true)) && map.triggerRepaint())')
    page.reload()
    perf.wait_ready_idle(page)
    assert page.evaluate('detailShift()===0.5 && graphicsPreset().requests===12 && options.cacheLimit==="750" && map.terrain.meshSize===48')
    assert page.evaluate('map.painter.renderToTexture._rttSize === 1024')
    page.click('#detailGrip button')
    assert page.is_hidden('#detailBody')
    page.locator('#detailGrip strong').drag_to(page.locator('#map'), target_position=dict(x=500,y=180))
    assert page.locator('#detailPanel').bounding_box()['x'] < 550
    page.click('#detailGrip button')
    page.click('.detailBottom button')
    assert page.evaluate('graphicsPreset().requests===26 && options.cacheLimit==="500" && map.terrain.meshSize===36')
    assert page.evaluate('map.painter.renderToTexture._rttSize === 512')
    assert not errors, errors
    browser.close()
srv.shutdown()
print('detail OK')
