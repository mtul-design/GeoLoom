"""Exercise Open-Meteo's multi-location layer in a disposable Edge profile."""
import sys
from urllib.parse import parse_qs, urlsplit
import test_layers_library as library


def run(page, port, live):
    calls, errors = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("https://**/*", lambda route: route.abort())

    def weather(route):
        query = parse_qs(urlsplit(route.request.url).query)
        calls.append(query)
        if live:
            return route.continue_()
        current = {name: 12.5 for name in query["current"][0].split(",")}
        current.update(time="2027-01-02T11:45", wind_direction_10m=270)
        route.fulfill(headers={"Access-Control-Allow-Origin": "*"},
                      json=[dict(current=current) for _ in query["latitude"][0].split(",")])

    page.route("https://api.open-meteo.com/**", weather)
    page.set_default_timeout(12000)
    page.add_init_script("""if(!localStorage.getItem('geo.layers'))localStorage.setItem('geo.layers',
        JSON.stringify({terrain:false,base:'osm',osmEnabled:false,city:false,water:false,contours:false,pinned:[]}))""")
    page.route("https://vector.openstreetmap.org/**", lambda route: route.fulfill(
        body=b"", content_type="application/x-protobuf", headers={"Access-Control-Allow-Origin":"*"}))
    page.goto(f"http://127.0.0.1:{port}/index.html")
    library.wait_ready(page)
    page.evaluate("preferences.terrain=false; applyLayers(); map.jumpTo({center:[37.62,55.75],zoom:7});openLayerLibrary('custom')")
    card = page.locator('#luiCards [data-id="openMeteo"]')
    assert not errors, errors
    card.wait_for(timeout=12000)
    assert page.locator("#myLayers [data-layer=openMeteo]").count() > 0
    assert not calls
    card.locator('[data-action="toggle"]').click()
    page.wait_for_function("map.getLayer('openMeteo') && map.queryRenderedFeatures({layers:['openMeteo']}).length>1", timeout=20000)
    assert len(calls) == 1 and len(calls[0]["current"][0].split(",")) == 10
    print(len(calls[0]["latitude"][0].split(",")), "locations", card.locator("output").inner_text(), flush=True)
    if "--screenshots" in sys.argv:
        page.screenshot(path="artifacts/grid-settings.png")
    assert page.locator("#myMeteo [data-meteo=metric]").input_value()=="temperature_2m"
    card.locator('[data-meteo="metric"]').select_option("wind_speed_10m")
    card.locator('[data-meteo="mode"]').select_option("numbers")
    page.wait_for_function("""map.queryRenderedFeatures({layers:['openMeteo-label']})
      .some(f=>f.properties.label.includes('м/с'))""")
    assert page.evaluate("map.getLayoutProperty('openMeteo','visibility')==='none'")
    assert len(calls) == 1
    assert page.locator("#myMeteo [data-meteo=mode]").input_value()=="numbers"
    page.evaluate("closeLayerLibrary();layersOpen(true)")
    quick = page.locator("#myMeteo")
    quick.locator("[data-meteo=mode]").select_option("dots")
    assert page.evaluate("map.getLayoutProperty('openMeteo-label','visibility')==='none'")
    for name in quick.locator("[data-meteo=metric] option").evaluate_all("els=>els.map(el=>el.value)"):
        quick.locator("[data-meteo=metric]").select_option(name)
        assert page.evaluate("preferences.meteoMetric") == name
    quick.locator("[data-meteo=metric]").select_option("wind_speed_10m")
    quick.locator("[data-meteo=mode]").select_option("numbers")
    assert len(calls) == 1
    page.evaluate("layersOpen(false)")
    if "--screenshots" in sys.argv:
        page.screenshot(path="artifacts/grid-map.png")
    with page.expect_response("https://api.open-meteo.com/**", timeout=25000):
        page.evaluate("openLayerLibrary('custom');map.jumpTo({center:[38,56]});void 0")
    page.wait_for_function("document.querySelector('#luiCards [data-meteo-status]').textContent.includes('UTC') && !map.isMoving()")
    assert len(calls) == 2, len(calls)
    card.locator('[data-action="toggle"]').click()
    assert page.evaluate("!map.getSource('openMeteo')")
    page.reload()
    library.wait_ready(page)
    page.evaluate("openLayerLibrary('custom')")
    assert card.locator('[data-meteo="metric"]').input_value() == "wind_speed_10m"
    card.locator('[data-action="details"]').click()
    card.locator('[data-action="membership"]').click()
    assert not card.count()
    page.reload()
    library.wait_ready(page)
    page.evaluate("openLayerLibrary('custom')")
    assert not card.count() and len(calls) == 2
    assert not page.locator("#myMeteo").count()
    assert not errors, errors
    print("Grid, settings, request reuse, move, shutdown and removal OK")


if __name__ == "__main__":
    server, port = library.start_server()
    try:
        with library.sync_playwright() as pw:
            browser = pw.chromium.launch(channel="msedge")
            run(browser.new_page(), port, "--live" in sys.argv)
            browser.close()
    finally:
        server.shutdown()
