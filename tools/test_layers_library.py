# -*- coding: utf-8 -*-
"""Layers library, compact panel and connected open-layer smoke checks.

Run from tools/: python test_layers_library.py
Needs Playwright + Edge and live HTTPS access for the open-layer smoke part.
"""
from __future__ import annotations

import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parents[1] / "app"

NEW_LAYERS = {
    "opentopo": "tile.opentopomap.org",
    "mapterhorn-imagery": "tiles.mapterhorn.com/imagery/",
    "nasa-gibs": "gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor",
    "gebco": "wms.gebco.net/mapserv",
    "emodnet": "ows.emodnet-bathymetry.eu/wms",
    "jrc-gsw": "storage.googleapis.com/global-surface-water/tiles2021/occurrence/",
    "soilgrids": "maps.isric.org/mapserv",
    "macrostrat": "tiles.macrostrat.org/carto/",
    "etopo": "gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic_hillshade",
    "dwd-icon": "maps.dwd.de/geoserver/wms",
    "koppen": "tiles.arcgis.com/tiles/nv4hu30QaS73Lf3E/arcgis/rest/services/Beck_CurrentKoeppenClimates/MapServer/tile/",
    "worldpop": "worldpop.arcgis.com/arcgis/rest/services/WorldPop_Total_Population_1km",
    "ourairports": "/data/airports.json",
    "usgs-quakes": "earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson",
}
REMOVED = ["ggc250", "topo1000", "wikimapia", "esriTopo"]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


class QuietServer(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        pass


def start_server():
    srv = QuietServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(APP)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def wait_ready(page):
    page.wait_for_function("!document.body.inert && typeof LayersUI !== 'undefined'", timeout=20000)
    page.wait_for_timeout(500)


def fresh(page, url):
    page.goto(url, wait_until="load")
    wait_ready(page)
    page.evaluate("localStorage.clear()")
    page.reload(wait_until="load")
    wait_ready(page)


def check_ui(pw, url):
    browser = pw.chromium.launch(channel="msedge", headless=True)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    fresh(page, url)

    # Lightweight catalog sanity even before opening the dialog.
    assert page.evaluate("LayersUI.layers.length") == 30
    assert page.evaluate("LayersUI.defaultPinned.length") == 17
    assert page.evaluate("LayersUI.layers.filter(l=>%r.includes(l.id)).length" % REMOVED) == 0

    page.click("#layersBtn")
    page.wait_for_timeout(250)
    panel = page.locator("#layers").bounding_box()
    assert panel["width"] <= 372.5 and panel["height"] <= 640.5, panel
    assert panel["x"] >= 0 and panel["y"] >= 0 and panel["x"] + panel["width"] <= 1280.5 and panel["y"] + panel["height"] <= 800.5, panel
    assert page.locator("#layerBaseList .on").count() == 1
    assert page.locator("#myLayers .layer-import").is_visible()
    assert page.locator("#addLayer").is_visible()
    assert page.locator("#pinnedContent .lui-qrow").count() == 3
    page.click("#moreLayersBtn")
    assert page.locator("#layers #layerLibrary").is_visible()
    assert page.locator("#layersForm").is_hidden()
    assert page.locator("#luiLibSearch").evaluate("el=>el===document.activeElement")
    assert page.locator("#luiCards article").count() == 30
    page.select_option("#luiCats", "relief")
    assert page.locator("#luiCards article").count() == 3
    page.fill("#luiLibSearch", "zzz-no-layer")
    assert page.locator("#luiEmpty").is_visible()
    page.click("#luiEmptyReset")
    page.fill("#luiLibSearch", "emodnet")
    card = page.locator('[data-id="emodnet"]')
    assert card.locator(".lui-star").get_attribute("aria-pressed") == "false"
    card.locator(".lui-toggle").focus()
    page.keyboard.press("Space")
    assert card.locator(".lui-toggle").evaluate("el=>el===document.activeElement")
    assert page.input_value("#luiLibSearch") == "emodnet"
    page.keyboard.press("Escape")
    assert page.locator("#moreLayersBtn").evaluate("el=>el===document.activeElement")
    active = page.locator('#pinnedContent input[data-layer="emodnet"]')
    assert active.is_checked()
    active.click()
    assert active.count() == 0 and not page.evaluate("LayersUI.isLayerOn('emodnet')")
    page.click("#moreLayersBtn")
    card.locator(".lui-star").click()
    assert not page.evaluate("LayersUI.isLayerOn('emodnet')")
    page.select_option("#luiCats", "pinned")
    assert card.count() == 1
    page.select_option("#luiCats", "base")
    page.click('[data-id="satellite"] .lui-star')
    page.click('[data-id="osm"] .lui-toggle')
    page.click("#luiDone")
    assert page.locator("#layerBaseList .lui-base-card:visible").count() == 2
    assert page.locator("#osm").get_attribute("aria-pressed") == "true"
    page.click("#satellite")
    page.reload()
    wait_ready(page)
    page.click("#layersBtn")
    assert page.evaluate("LayersUI.isPinned('emodnet') && !LayersUI.isPinned('satellite')")
    assert page.locator("#satellite.on").is_visible()
    page.click("#layerFavorites summary")
    page.click('#favoriteRows input[data-layer="emodnet"]')
    assert active.is_checked()
    page.click('#favoriteRows input[data-layer="temp2m"]')
    assert page.locator("#pinnedContent #ecmwfModel").is_visible()
    page.select_option("#ecmwfModel", "ifs01")
    assert page.evaluate("preferences.weather.model === 'ifs01'")
    page.click('#pinnedContent input[data-layer="temp2m"]')
    page.click("#moreLayersBtn")
    page.fill("#luiLibSearch", "Macrostrat")
    page.click('[data-id="macrostrat"] [data-action="toggle"]')
    page.click('[data-id="macrostrat"] [data-action="details"]')

    assert page.locator("#lui-more-macrostrat").is_visible()
    slider = page.locator('#luiCards .lui-card[data-id="macrostrat"] input[data-opacity]')
    slider.evaluate("el=>{el.value=50;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}")
    page.wait_for_timeout(300)
    assert page.evaluate("preferences.paperOpacity.macrostrat === 50 && Math.abs(map.getPaintProperty('macrostrat','raster-opacity')-.5) < .001")
    page.locator('#luiCards .lui-card[data-id="macrostrat"] [data-action="settings"]').click()
    page.wait_for_timeout(350)
    assert page.locator("#layerLibrary").is_visible()
    assert page.locator("#layerDetails").evaluate("d=>d.open") and page.inner_text("#detailTitle") == "Macrostrat · геологическая карта"
    assert page.locator("#paperLevel").is_visible()
    page.click("#closeDetails")
    page.wait_for_timeout(200)
    assert not page.locator("#layerDetails").evaluate("d=>d.open")
    page.click('[data-id="macrostrat"] [data-action="toggle"]')
    assert not page.evaluate("LayersUI.isLayerOn('macrostrat')")
    # Light theme contrast sanity (wait for the app's theme transition).
    page.evaluate("document.documentElement.dataset.theme='light'")
    page.wait_for_timeout(1600)
    assert page.locator("#luiCards .lui-info").first.evaluate(
        "el=>getComputedStyle(el).color===getComputedStyle(document.querySelector('#layers')).color")
    page.evaluate("document.documentElement.dataset.theme='dark'")
    page.wait_for_timeout(1600)
    page.click("#luiDone")
    page.wait_for_timeout(250)
    assert not errors, errors
    ctx.close()

    # Mobile-sized window.
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    m = ctx.new_page()
    merrs = []
    m.on("pageerror", lambda e: merrs.append(str(e)))
    m.on("console", lambda msg: merrs.append(msg.text) if msg.type == "error" else None)
    fresh(m, url)
    m.click("#layersBtn")
    m.wait_for_timeout(300)
    box = m.locator("#layers").bounding_box()
    assert box["x"] >= 0 and box["x"] + box["width"] <= 390.5 and box["y"] >= 0 and box["y"] + box["height"] <= 844.5, box
    assert m.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
    m.click("#moreLayersBtn")
    m.wait_for_timeout(350)
    shell = m.locator("#layerLibrary").bounding_box()
    assert shell["x"] >= 0 and shell["x"] + shell["width"] <= 390.5 and shell["y"] >= 0 and shell["y"] + shell["height"] <= 844.5, shell
    assert m.evaluate("document.querySelector('#layerLibrary').scrollWidth <= document.querySelector('#layerLibrary').clientWidth + 1")
    m.select_option("#luiCats", "relief")
    assert m.locator("#luiCards").evaluate("el=>el.scrollWidth <= el.clientWidth + 1")
    assert m.locator("#luiCards .lui-card").count() == 3
    assert m.locator("#luiCards .lui-card").evaluate_all("els=>els.every(e=>e.getBoundingClientRect().right <= 390.5)")
    assert not merrs, merrs
    ctx.close()
    browser.close()
    print("layers panel + library UI OK", flush=True)


def check_live_layers(pw, url):
    browser = pw.chromium.launch(channel="msedge", headless=True)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    errors, responses = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("response", lambda r: responses.append((r.status, r.url)))
    fresh(page, url)
    page.evaluate("map.jumpTo({center:[20,50],zoom:4.2,pitch:0,bearing:0})")
    page.wait_for_timeout(1500)
    for layer_id, needle in NEW_LAYERS.items():
        responses.clear()
        page.evaluate("(id)=>{preferences[id]=true;applyLayers()}", layer_id)
        src = "open-ourairports" if layer_id == "ourairports" else "open-usgs-quakes" if layer_id == "usgs-quakes" else layer_id
        lyr = {"ourairports": "open-airports", "usgs-quakes": "open-quakes"}.get(layer_id, layer_id)
        ok = False
        deadline = 0
        while deadline < 24:
            good = [u for s, u in responses if s == 200 and needle in u and ("image" in u or "airports.json" in u or "geojson" in u or "tile" in u or "arcgis" in u or "mapserv" in u or "wms" in u or "gibs" in u or "fcgi" in u or "occurrence" in u or "worldpop" in u or "opentopo" in u or "carto" in u)]
            state = page.evaluate("""([id, src]) => {
              const s = map.getSource(src); let n = 0;
              try { n = map.querySourceFeatures(src).length } catch {}
              return {layer: !!map.getLayer(id), source: !!s, n};
            }""", [lyr, src])
            if state["layer"] and state["source"] and good and (layer_id not in ("ourairports", "usgs-quakes") or state["n"] > 0 or deadline > 12):
                ok = True
                break
            page.wait_for_timeout(500)
            deadline += 0.5
        assert ok, (layer_id, page.evaluate("([id,src])=>({layer:!!map.getLayer(id),source:!!map.getSource(src)})", [lyr, src]), [ (s, u[:140]) for s, u in responses[-6:] ])
        page.evaluate("(id)=>{preferences[id]=false;applyLayers()}", layer_id)
        page.wait_for_function("([id,src])=>!map.getLayer(id) && !map.getSource(src)", arg=[lyr, src], timeout=5000)
        page.wait_for_timeout(200)
    assert not errors, errors[:5]
    ctx.close()
    browser.close()
    print(f"live open layers OK ({len(NEW_LAYERS)})", flush=True)


def main():
    srv, port = start_server()
    url = f"http://127.0.0.1:{port}/index.html"
    try:
        with sync_playwright() as pw:
            check_ui(pw, url)
            check_live_layers(pw, url)
    finally:
        srv.shutdown()
    print("Layers library checks OK")


if __name__ == "__main__":
    main()
