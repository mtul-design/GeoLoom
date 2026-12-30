"""Exercise web tile schemes and the existing import routes through the library."""
import base64
import re
from playwright.sync_api import sync_playwright
import test_layers_library as library

BING = "https://www.bing.com/maps/style?styleid=aerial"
TILES = "https://t.ssl.ak.tiles.virtualearth.net/tiles/"
YANDEX = "https://core-sat.maps.yandex.net/tiles?x={x}&y={y}&z={z}"
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")


def check(pw, url):
    browser = pw.chromium.launch(channel="msedge")
    page = browser.new_page(viewport={"width": 1450, "height": 940})
    page.set_default_timeout(12000)

    def serve(route):
        path = route.request.url
        if path == BING:
            route.fulfill(json={"sources": {"bing-aerial": {"tiles": [TILES + "a{quadkey}.png"]}}},
                          headers={"Access-Control-Allow-Origin": "*"})
        elif path.startswith((TILES, "https://core-sat.maps.yandex.net/")):
            route.fulfill(body=PNG, content_type="image/png", headers={"Access-Control-Allow-Origin": "*"})
        else:
            route.abort()

    page.route("https://**/*", serve)
    page.goto(url)
    library.wait_ready(page)
    page.evaluate("preferences.terrain=false; applyLayers(); void map.jumpTo({center:[38,55],zoom:5,pitch:0})")
    page.evaluate("openLayerLibrary()")

    def editor():
        page.click("#luiAddXYZ")
        return page.locator(".xyz-editor")

    for name, template, pattern in [
        ("Bing test", BING, re.compile(re.escape(TILES) + r"a[0-3]+\.png")),
        ("Yandex test", YANDEX, re.compile(r"https://core-sat\.maps\.yandex\.net/tiles\?x=\d+&y=\d+&z=\d+")),
    ]:
        d=editor()
        for field,value in {"title":name,"urlTemplate":template,"source":"QA","license":"CC0"}.items():
            d.locator(f"[name={field}]").fill(value)
        d.locator("[data-test-tile]").click()
        d.locator("canvas").wait_for(state="visible")
        with page.expect_response(pattern):
            d.locator("[type=submit]").click()
        d.wait_for(state="hidden")

    prefs=page.evaluate("JSON.parse(localStorage['geo.customLayers.v1'])")
    assert prefs[0]["scheme"]=="quadkey" and prefs[1]["projection"]=="3395", prefs
    assert page.evaluate("id=>map.getStyle().sources[id].tiles[0].startsWith('custom-mercator://')",prefs[1]["id"])
    page.reload()
    library.wait_ready(page)
    page.evaluate("openLayerLibrary()")
    d=editor()
    d.locator("[name=sourceKind]").select_option("image")
    assert not d.locator("[name=urlTemplate]").is_visible()
    with page.expect_file_chooser():
        d.locator("[data-local-open]").click()
    page.evaluate("openLayerLibrary()")
    d=editor()
    d.locator("[name=sourceKind]").select_option("gis")
    with page.expect_file_chooser() as picker:
        d.locator("[data-local-open]").click()
    picker.value.set_files({
        "name":"boundary.geojson","mimeType":"application/geo+json",
        "buffer":b'{"type":"FeatureCollection","features":[{"type":"Feature","properties":{"name":"Boundary"},"geometry":{"type":"Polygon","coordinates":[[[38,55],[39,55],[39,56],[38,55]]]}}]}',
    })
    page.wait_for_function("document.querySelector('dialog[open]:not(.xyz-editor)') !== null")
    browser.close()
    print("Bing preview and QuadKey, Yandex projection, local raster and GIS import OK")


if __name__ == "__main__":
    server, port=library.start_server()
    try:
        with sync_playwright() as pw:
            check(pw,f"http://127.0.0.1:{port}/index.html")
    finally:
        server.shutdown()
