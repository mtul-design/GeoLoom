"""Exercise the actual library entry point with isolated service fixtures."""
import io
import zipfile
from PIL import Image
from test_custom_tile_sources import PNG, library, sync_playwright


def run(page, port):
    rgb = io.BytesIO()
    Image.new("RGB", (256, 256), (1, 138, 136)).save(rgb, "PNG")  # 101000 = 100 m
    terrarium = io.BytesIO()
    Image.new("RGB", (256, 256), (127, 246, 128)).save(terrarium, "PNG")
    calls = []
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    def serve(route):
        req = route.request
        if not req.url.startswith("https://example.org/"):
            return route.abort()
        calls.append((req.url, req.headers))
        headers = {"Access-Control-Allow-Origin": "*"}
        if "/dem/" in req.url:
            return route.fulfill(headers=headers, body=terrarium.getvalue(), content_type="image/png")
        if "/data" in req.url:
            return route.fulfill(headers=headers, json=[{"x":38,"y":55}])
        if "/rgb/" in req.url:
            return route.fulfill(headers=headers, body=rgb.getvalue(), content_type="image/png")
        if ".pbf" in req.url:
            # MVT v2, one point at (2048,2048) in layer roads.
            tile = bytes.fromhex("1a 17 78 02 0a 05 72 6f 61 64 73 12 09 18 01 22 05 09 80 20 80 20 28 80 20")
            return route.fulfill(headers=headers, body=tile, content_type="application/x-protobuf")
        if "/points" in req.url:
            return route.fulfill(headers=headers, json={"type": "Feature", "properties": {},
                "geometry": {"type": "Point", "coordinates": [38, 55]}})
        if "/tiles.json" in req.url:
            return route.fulfill(headers=headers, json={"tiles": ["https://example.org/{z}/{x}/{y}.png"]})
        route.fulfill(headers=headers, body=PNG, content_type="image/png")

    page.route("https://**/*", serve)
    page.goto(f"http://127.0.0.1:{port}/index.html")
    library.wait_ready(page)
    page.evaluate("preferences.terrain=false; applyLayers(); map.jumpTo({center:[38,55],zoom:8});openLayerLibrary()")
    for kind, path in [("geojson", "points"), ("geojson", "data"), ("wms", "wms"), ("tilejson", "tiles.json"),
                       ("wmts", "{TileMatrix}/{TileCol}/{TileRow}"), ("mvt", "{z}/{x}/{y}.pbf"),
                       ("terrarium", "dem/{z}/{x}/{y}.png"), ("mapbox", "rgb/{z}/{x}/{y}.png")]:
        page.click("#luiAddXYZ")
        d = page.locator(".xyz-editor")
        d.locator("[name=format]").select_option(kind)
        for k, v in dict(title=kind, source="QA", license="CC0", urlTemplate="https://example.org/"+path).items():
            d.locator(f"[name={k}]").fill(v)
        if kind == "mapbox":
            d.locator("[name=maxzoom]").fill("7")
            d.locator("[name=heightScale]").fill("1.5")
        if kind in ("wms", "mvt"):
            d.locator("[name=layerName]").fill("roads")
        if path == "data":
            d.locator("[name=lngKey]").fill("x")
            d.locator("[name=latKey]").fill("y")
        if kind == "geojson":
            d.locator("[name=auth]").select_option("bearer")
            d.locator("[name=secret]").fill("fixture-secret")
        if kind == "wms":
            d.locator("[name=auth]").select_option("query")
            d.locator("[name=parameter]").fill("apikey")
            d.locator("[name=urlTemplate]").fill("https://example.org/wms?apikey=fixture-secret")
            d.locator("[name=secret]").fill("fixture-secret")
            d.locator("[type=submit]").click()
            d.locator("output").filter(has_text="Уберите").wait_for(timeout=2000)
            d.locator("[name=urlTemplate]").fill("https://example.org/wms")
            d.locator("[name=secret]").fill("fixture-secret")
        if kind == "wmts":
            d.locator("[name=auth]").select_option("header")
            d.locator("[name=parameter]").fill("X-API-Key")
            d.locator("[name=secret]").fill("fixture-secret")
        if kind == "mvt":
            d.locator("[name=styleFile]").set_input_files({
                "name": "style.json", "mimeType": "application/json",
                "buffer": b'{"version":8,"layers":[{"id":"a","source-layer":"roads","type":"circle","paint":{"circle-color":"#884422"}}]}'})
            page.wait_for_function("document.querySelector('[name=tint]').value==='#884422'")
        d.locator("[data-test-tile]").click()
        page.wait_for_function("!document.querySelector('[data-test-tile]').disabled")
        msg = d.locator("output").text_content()
        print(kind, ascii(msg), flush=True)
        assert any(t in msg for t in ("Объектов", "Проверен", "Получено")), msg
        d.locator("[type=submit]").click()
        d.wait_for(state="hidden")
        key = page.evaluate("JSON.parse(localStorage['geo.customLayers.v1']).at(-1).id")
        assert page.evaluate("!JSON.stringify(localStorage).includes('fixture-secret')")
        if kind in ("mvt", "geojson"):
            page.wait_for_function("id=>map.queryRenderedFeatures({layers:[id+'-circle']}).length>0", arg=key)
        if kind == "mapbox":
            assert page.evaluate("id=>activeDem().id===id && !!map.getTerrain()", key)
            assert page.evaluate("()=>{map.jumpTo({zoom:10}); return contourTiles().tiles.every(t=>t[0]===7)}")
            assert page.evaluate("map.getTerrain().exaggeration") == 1.5
            assert page.evaluate("demPointLocation(map.getCenter()).z") == 7
            assert page.evaluate("fetchPointHeight(demPointLocation(map.getCenter()), new AbortController().signal)") == 100
            assert page.evaluate("()=>{const b=new Uint8ClampedArray([1,134,160,255]);terrainRGBToTerrarium(b);return b[0]===128&&b[1]===0&&b[2]===0}")
        elif kind == "terrarium":
            assert page.evaluate("fetchPointHeight(demPointLocation(map.getCenter()), new AbortController().signal)") == -9.5
        else:
            assert page.evaluate("id=>!!map.getSource(id)", key)
        page.evaluate("id=>{preferences[id]=false;applyLayers()}", key)
        assert page.evaluate("id=>!map.getSource(id)&&activeDem().id!==id", key)
    assert any(h.get("authorization") == "Bearer fixture-secret" for _, h in calls)
    assert any("BBOX=" in u and "LAYERS=roads" in u for u, _ in calls)
    assert any(h.get("x-api-key") == "fixture-secret" for _, h in calls)
    assert any("apikey=fixture-secret" in u for u, _ in calls)
    page.click("#luiAddXYZ")
    page.locator(".xyz-editor [name=sourceKind]").select_option("gis")
    with page.expect_file_chooser() as picker:
        page.click("[data-local-open]")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("doc.kml", "<kml><Document><Placemark><name>Test</name><Point><coordinates>38,55</coordinates></Point></Placemark></Document></kml>")
    picker.value.set_files({"name":"test.kmz","mimeType":"application/zip","buffer":buf.getvalue()})
    page.locator("#exchange .exSummary strong").first.wait_for()
    calls.clear()
    page.reload()
    library.wait_ready(page)
    page.evaluate("""() => {
        for(const r of JSON.parse(localStorage['geo.customLayers.v1']))
            if(r.auth!=='none')preferences[r.id]=true;
        applyLayers()
    }""")
    assert page.evaluate("""JSON.parse(localStorage['geo.customLayers.v1']).filter(r=>r.auth!=='none')
        .every(r=>!preferences[r.id]&&!map.getSource(r.id))""")
    assert not calls, calls
    assert not errors, errors


if __name__ == "__main__":
    server, port = library.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="msedge")
            page = browser.new_page(viewport={"width": 1450, "height": 940})
            page.set_default_timeout(10000)
            run(page, port)
            browser.close()
    finally:
        server.shutdown()
