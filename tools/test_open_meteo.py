"""Open-Meteo through the layer editor. --live uses public test coordinates."""
import sys
import test_layers_library as library


def run(page, port, live):
    errors = []
    responses = []
    page.on("response", lambda r: responses.append(r) if r.url.startswith("https://api.open-meteo.com/") else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("https://**/*", lambda route: route.abort())

    def weather(route):
        if live:
            return route.continue_()
        route.fulfill(headers={"Access-Control-Allow-Origin": "*"}, json={
            "latitude": 55.7817, "longitude": 37.570797,
            "current": {"temperature_2m": -2.1, "time": "2027-01-02T11:45"},
            "current_units": {"temperature_2m": "°C"},
        })

    page.route("https://api.open-meteo.com/**", weather)
    page.goto(f"http://127.0.0.1:{port}/index.html")
    library.wait_ready(page)
    page.evaluate("preferences.terrain=false; applyLayers(); map.jumpTo({center:[37.62,55.75],zoom:8});openLayerLibrary()")
    page.click("#luiAddXYZ")
    editor = page.locator(".xyz-editor")
    url = "https://api.open-meteo.com/v1/forecast?latitude=55.75&longitude=37.62&current=temperature_2m"
    editor.locator("[name=format]").select_option("geojson")
    for field, value in dict(title="Проверка API", source="Open-Meteo", license="CC BY 4.0",
                             urlTemplate=url, lngKey="longitude", latKey="latitude", refresh="10").items():
        editor.locator(f"[name={field}]").fill(value)
    editor.locator("[data-test-tile]").click()
    page.wait_for_function("!document.querySelector('[data-test-tile]').disabled")
    message = editor.locator("output").text_content()
    print(message, flush=True)
    assert responses and responses[0].ok
    print(responses[0].json()["current"], flush=True)
    assert "temperature_2m" in message and "Объектов GeoJSON: 1" in message, message
    editor.locator("[type=submit]").click()
    editor.wait_for(state="hidden")
    key = page.evaluate("JSON.parse(localStorage['geo.customLayers.v1']).at(-1).id")
    page.wait_for_function("id=>map.queryRenderedFeatures({layers:[id+'-circle']}).length>0", arg=key)
    assert page.evaluate("id=>map.queryRenderedFeatures({layers:[id+'-circle']})[0].properties.current.includes('temperature_2m')", key)
    with page.expect_response(url, timeout=16000) as updated:
        page.evaluate("closeLayerLibrary()")
    assert updated.value.ok and len(responses) >= 3
    print("Rendered point and refreshed", updated.value.json()["current"], flush=True)
    page.evaluate("id=>{preferences[id]=false;applyLayers()}", key)
    assert page.evaluate("id=>!map.getSource(id)&&!map.getLayer(id+'-circle')", key)
    assert not errors, errors


if __name__ == "__main__":
    server, port = library.start_server()
    try:
        with library.sync_playwright() as pw:
            browser = pw.chromium.launch(channel="msedge")
            run(browser.new_page(), port, "--live" in sys.argv)
            browser.close()
    finally:
        server.shutdown()
