"""Exercise the actual XYZ dialog with a local synthetic HTTPS tile service."""
import base64
import sys
from pathlib import Path
import test_layers_library as library
from playwright.sync_api import sync_playwright

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
URL = "https://tiles.example.test/{z}/{x}/{y}.png"


def check(pw, url):
    browser = pw.chromium.launch(channel="msedge")
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.set_default_timeout(7000)
    hits = []

    def serve(route):
        if route.request.url.startswith("https://tiles.example.test/"):
            hits.append(route.request.url)
            route.fulfill(body=PNG, content_type="image/png", headers={"Access-Control-Allow-Origin": "*"})
        else:
            route.abort()

    page.route("https://**/*", serve)
    page.goto(url)
    library.wait_ready(page)
    page.click("#layersBtn")
    print("Default:", page.evaluate("LayersUI.layers.filter(l=>LayersUI.isLayerOn(l.id)).map(l=>l.id)"), flush=True)
    page.click("#moreLayersBtn")
    page.click("#luiAddXYZ")
    editor = page.locator(".xyz-editor")
    for field, value in dict(title="QA XYZ", source="QA & Co", license="CC0").items():
        editor.locator(f"[name={field}]").fill(value)

    def submit(template):
        editor.locator("[name=urlTemplate]").fill(template)
        editor.locator("[type=submit]").click()

    for bad in [URL.replace("https:", "http:"), URL.replace("{x}", "1"), URL + "#fragment"]:
        submit(bad)
        assert editor.locator("output").inner_text()
    if '--baseline' not in sys.argv:
        for bad in [URL+"?key={apiKey}", URL.replace("tiles", "{z}"), URL+"?x={x}", URL+"#"]:
            submit(bad)
            assert editor.locator("output").inner_text()
    submit(URL)
    editor.wait_for(state="hidden")
    page.wait_for_function("document.querySelector('.maplibregl-ctrl-attrib').innerText.includes('QA & Co')")
    layer = page.evaluate("JSON.parse(localStorage['geo.customLayers.v1'])[0].id")
    page.wait_for_function("id=>map.getSource(id)?.loaded()", arg=layer)
    assert hits and all("{" not in h for h in hits)
    if "--baseline" not in sys.argv:
        assert page.get_attribute('[data-cat="custom"]', "aria-selected") == "true"
        assert page.locator("#luiCards .lui-card h3").all_inner_texts() == ["QA XYZ"]
    print("XYZ + credit OK", flush=True)

    def edit():
        page.evaluate("openLayerLibrary()")
        page.fill("#luiLibSearch", "QA XYZ")
        if not page.is_visible("#layerLibrary [data-action=settings]"):
            page.click("#layerLibrary [data-action=details]")
        page.click("#layerLibrary [data-action=settings]")

    edit()
    hits.clear()
    if "--baseline" not in sys.argv:
        editor.get_by_role("button", name="Справка по тайлам").click()
        help_dialog=editor.get_by_role("dialog", name="Как настроить тайлы")
        assert help_dialog.get_by_text("Переход между тайлами.", exact=True).is_visible()
        help_dialog.get_by_role("button", name="Понятно").click()
        assert not help_dialog.is_visible()
        editor.locator("[name=minzoom]").fill("2")
        editor.locator("[name=zoomOffset]").select_option("1")
        editor.locator("[name=fade]").fill("0")
        editor.locator("[name=resampling]").select_option("nearest")
    submit(URL + "?key=PUBLIC_TEST")
    page.reload()
    library.wait_ready(page)
    page.wait_for_function("id=>map.getSource(id)?.loaded()", arg=layer)
    assert any(h.endswith("?key=PUBLIC_TEST") for h in hits)
    if "--baseline" not in sys.argv:
        source = page.evaluate("id=>map.getStyle().sources[id]", layer)
        assert source["minzoom"] == 2 and source["tileSize"] == 128, source
        assert page.evaluate("id=>map.getPaintProperty(id,'raster-fade-duration')", layer) == 0
        assert page.evaluate("id=>map.getPaintProperty(id,'raster-resampling')", layer) == "nearest"
    credits = page.evaluate("async()=> (await MapExport.viewPng(new AbortController().signal)).credits")
    assert "QA & Co" in credits and "PUBLIC_TEST" not in credits
    if "--baseline" not in sys.argv:
        assert "https://www.openstreetmap.org/copyright" in credits, credits
    print("API query + reload + PNG OK", flush=True)

    if "--baseline" not in sys.argv:
        page.evaluate("preferences.terrain=false; applyLayers(); void map.jumpTo({center:[38,55],zoom:5,pitch:0})")
        for name in ("topo1000", "ggc250"):
            edit()
            editor.locator("[name=zoomOffset]").select_option("0")
            hits.clear()
            with page.expect_response(f"https://tiles.example.test/{name}/**", timeout=15000):
                submit(URL.replace("/{z}", f"/{name}/{{z}}").replace("{y}", "{-y}"))
            editor.wait_for(state="hidden")
            page.wait_for_function("id=>map.getSource(id)?.loaded()", arg=layer)
            assert page.evaluate("id=>map.getStyle().sources[id].scheme", layer) == "tms"
            requests = [h for h in hits if f"/{name}/" in h]
            assert requests, (name,hits[-6:])
            for hit in requests:
                z, x, y = hit.removesuffix(".png").split("/")[-3:]
                assert int(y) >= 2 ** (int(z) - 1), hit
        print("Both TMS templates request flipped Y", flush=True)
    edit()
    page.once("dialog", lambda d: d.accept())
    editor.locator("[data-remove]").click()
    assert page.evaluate("id=>!map.getSource(id) && !JSON.parse(localStorage['geo.customLayers.v1']).length", layer)
    print("Delete OK", flush=True)
    browser.close()


if __name__ == "__main__":
    if '--baseline' in sys.argv:
        library.APP = Path(sys.argv[1]).resolve()
    server, port = library.start_server()
    try:
        with sync_playwright() as pw:
            check(pw, f"http://127.0.0.1:{port}/index.html")
    finally:
        server.shutdown()
