"""Regression test for a late imagery.js. Run with Python Playwright and Edge."""
from pathlib import Path
from playwright.sync_api import sync_playwright


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", args=["--allow-file-access-from-files"])
    page = browser.new_page(viewport={"width": 960, "height": 540})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    held = []
    # Simulate the old unversioned resources still being cached by WebView2.
    page.route("**/ui.js", lambda route: route.fulfill(
        content_type="application/javascript", body="earth['3/4/2']"))
    page.route("**/ui.css", lambda route: route.fulfill(content_type="text/css", body=""))
    page.route("**/imagery.js*", lambda route: held.append(route))
    page.add_init_script("localStorage.geoTheme='dark'")
    page.goto((Path(__file__).resolve().parents[1] / "index.html").as_uri(), wait_until="commit")
    page.wait_for_function("typeof mapReady !== 'undefined' && map.loaded()")
    assert held and not errors, errors
    assert page.evaluate("document.body.inert && typeof applyImagery === 'undefined'")
    held.pop().continue_()
    page.wait_for_function("!document.body.inert")
    page.click("#layersBtn")
    assert page.evaluate("""() => map.getLayer('points') &&
        map.getLayoutProperty('marble','visibility')==='visible' &&
        document.querySelectorAll('.layer-option.on').length===1 &&
        [...document.querySelectorAll('.layer-thumb')].every(el=>getComputedStyle(el).backgroundImage!=='none')
    """)
    assert not errors, errors
    browser.close()
    print("Delayed imagery startup OK")
