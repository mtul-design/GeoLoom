"""Exercise the actual layer switches in Edge."""
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", args=["--allow-file-access-from-files"])
    page = browser.new_page(viewport={"width":920,"height":620})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto((Path(__file__).resolve().parents[1]/"app/index.html").as_uri(), wait_until="domcontentloaded")
    page.wait_for_function("window.LayersUI && map.getLayer('land') && !document.body.inert")
    assert page.evaluate("LayersUI.layers.filter(l=>l.group==='world3d').length") == 4
    page.evaluate("LayersUI.openLibrary('world3d')")
    for key in ["places3d", "buildings3d", "trees3d"]:
        page.locator(f'article[data-id="{key}"] [data-action="toggle"]').click(timeout=20000)
        assert page.evaluate("id=>!!map.getLayer(id)", key)
    page.evaluate("map.jumpTo({center:[2.2945,48.8583],zoom:16,pitch:55})")
    page.wait_for_function("map.queryRenderedFeatures({layers:['places3d']}).length>0")
    page.evaluate("LayersUI.setLayerOn('terrain',false)")
    assert page.evaluate("!preferences.terrain && !!map.getLayer('places3d')")
    page.evaluate("LayersUI.setLayerOn('osm',true)")
    assert page.evaluate("!!map.getLayer('buildings3d')")
    page.reload(wait_until="domcontentloaded")
    page.wait_for_function("!!map.getLayer('places3d') && !!map.getLayer('trees3d')")
    page.context.set_offline(True)
    page.evaluate("LayersUI.setLayerOn('buildings3d',false)")
    assert page.evaluate("!map.getLayer('buildings3d') && !!map.getLayer('trees3d')")
    page.evaluate("LayersUI.setLayerOn('trees3d',false)")
    assert page.evaluate("!map.getSource('worldTiles') && !!map.getLayer('places3d')")
    assert not errors, errors
    print("world3d OK")
    browser.close()
