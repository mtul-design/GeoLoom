"""Regression test for a late imagery.js and versioned/stale UI resources. Run with Python Playwright and Edge."""
from pathlib import Path
import re
from playwright.sync_api import sync_playwright

app = Path(__file__).resolve().parents[1] / "app"
index = (app / "index.html").read_text(encoding="utf-8")
versions = {name: int(re.search(re.escape(name) + r'\?v=(\d+)', index).group(1)) for name in ("ui.js", "ui.css")}

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", args=["--allow-file-access-from-files"])
    page = browser.new_page(viewport={"width": 960, "height": 540})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    held, stale = [], []
    seen = set()

    def serve_ui(route, body, content_type, css=False):
        url = route.request.url
        seen.add(url)
        m = re.search(r"[?&]v=(\d+)", url)
        version = versions["ui.css" if css else "ui.js"]
        # Old cached URLs (unversioned or before the current ?v=) get stale content;
        # current versioned resources must reach the real file.
        if m and int(m.group(1)) >= version:
            route.continue_()
        else:
            stale.append(url)
            route.fulfill(content_type=content_type, body=body)

    page.route("**/ui.js*", lambda route: serve_ui(route, "stale ui", "application/javascript"))
    page.route("**/ui.css*", lambda route: serve_ui(route, "", "text/css", True))
    page.route("**/imagery.js*", lambda route: held.append(route))
    page.add_init_script("localStorage.geoTheme='dark'")
    page.goto((app / "index.html").as_uri(), wait_until="commit")
    page.wait_for_function("typeof mapReady !== 'undefined' && map.loaded()")
    assert held and not errors, errors
    assert any(f"/ui.js?v={versions['ui.js']}" in u for u in seen), seen
    assert any(f"/ui.css?v={versions['ui.css']}" in u for u in seen), seen
    # Verify the stale branch of the same route really produces old content.
    for path, expected in (("ui.js", "stale ui"), ("ui.css", "")):
        body = page.evaluate("() => fetch('" + path + "?v=" + str(versions[path] - 1) + "').then(r => r.text())")
        assert body == expected, (path, body)
    assert len(stale) == 2, stale
    assert page.evaluate("document.body.inert && typeof applyImagery === 'undefined'")
    held.pop().continue_()
    page.wait_for_function("!document.body.inert")
    page.click("#layersBtn")
    assert page.evaluate("""() => map.getLayer('points') &&
        satelliteMode()==='esri' && map.getLayer('hdBase') &&
        map.getLayoutProperty('overview','visibility')==='none' &&
        document.querySelectorAll('#layerBaseList .lui-base-card.on').length===1 &&
        [...document.querySelectorAll('#layerBaseList .layer-thumb img')].length===2 &&
        [...document.querySelectorAll('#layerBaseList .layer-thumb img')].every(img=>img.complete && img.naturalWidth>0) &&
        document.querySelectorAll('#pinnedContent > .lui-qgroup').length===5 &&
        document.querySelectorAll('#pinnedContent [data-qgroup=world3d]').length===1
    """)
    page.evaluate("setSatelliteMode('sentinel')")
    page.wait_for_function("map.getLayoutProperty('overview','visibility')==='visible' && !map.getLayer('hdBase')")
    assert not errors, errors
    browser.close()
    print("Delayed imagery startup OK")
