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
    assert page.locator("#pinnedSummary").inner_text() == "17 из 30"
    assert page.locator("#enabledSummary").inner_text() == "вкл. 4"
    groups = page.evaluate("[...document.querySelectorAll('#pinnedContent>.lui-qgroup')].map(g=>({id:g.dataset.qgroup,open:g.open,n:g.querySelector('.lui-qg-count').textContent}))")
    assert groups == [{"id": "vector", "open": False, "n": "3/5"}, {"id": "basemaps", "open": False, "n": "0/1"}, {"id": "weather", "open": False, "n": "0/7"}, {"id": "data", "open": False, "n": "0/2"}], groups
    assert page.locator("#layerBaseList .lui-base-card").count() == 2
    assert page.locator("#layerBaseList .lui-base-card.on").count() == 1
    # Quiet, design-system "More layers" action at the bottom under the data group.
    quiet = page.evaluate("""() => {
      const el = document.getElementById('moreLayersBtn'), s = getComputedStyle(el), r = el.getBoundingClientRect();
      const more = el.closest('.lui-quick-more').getBoundingClientRect(), data = document.querySelector('.lui-qgroup[data-qgroup="data"]').getBoundingClientRect();
      const c=document.getElementById('pinnedContent');
      return {bg:s.backgroundColor,border:s.borderTopWidth+' '+s.borderLeftWidth,weight:s.fontWeight,h:r.height,below:data.bottom<=more.top+1,after:!!(c.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)&&!document.getElementById('layersForm').contains(el)};
    }""")
    assert quiet["bg"] == "rgba(0, 0, 0, 0)" and quiet["border"] == "0px 0px" and quiet["weight"] == "500" and quiet["h"] <= 30, quiet
    assert quiet["below"] and quiet["after"], quiet
    # Weather controls live in the pinned weather group (moved node, same handlers).
    page.locator('.lui-qgroup[data-qgroup="weather"]>summary').click()
    page.wait_for_timeout(150)
    assert page.evaluate("!!document.querySelector('#pinnedContent #ecmwfModel') && !!document.querySelector('#pinnedContent #ecmwfStep')")
    page.locator("#ecmwfModel").select_option("ifs01")
    page.wait_for_timeout(150)
    assert page.evaluate("preferences.weather.model === 'ifs01'")
    page.locator("#ecmwfModel").select_option("ifs025")
    page.wait_for_timeout(150)

    # Toggle vector layer in the quick panel.
    page.locator('.lui-qgroup[data-qgroup="vector"]>summary').click()
    page.wait_for_timeout(120)
    chk = page.locator('.lui-qrow[data-layer="city"] input')
    assert chk.is_checked()
    chk.click()
    page.wait_for_timeout(250)
    assert page.evaluate("preferences.city === false && map.getLayoutProperty('cities','visibility') === 'none'")
    assert page.inner_text("#enabledSummary") == "вкл. 3"
    assert page.locator('.lui-qgroup[data-qgroup="vector"] .lui-qg-count').inner_text() == "2/5"
    chk.click()
    page.wait_for_timeout(200)
    assert page.evaluate("preferences.city === true && map.getLayoutProperty('cities','visibility') === 'visible'")
    assert page.inner_text("#enabledSummary") == "вкл. 4"
    assert page.locator('.lui-qgroup[data-qgroup="vector"] .lui-qg-count').inner_text() == "3/5"

    # Open the library.
    page.click("#moreLayersBtn")
    page.wait_for_timeout(350)
    assert page.locator("#layerLibrary").evaluate("d=>d.open")
    assert page.locator("#layerLibrary #libResetBtn, #layerLibrary [data-action=reset]").count() == 0
    assert page.locator("#luiLibSubtitle").inner_text() == "30 слоёв · включено 4 · закреплено 17"
    cats = page.evaluate("[...document.querySelectorAll('#luiCats .lui-cat')].map(b=>b.dataset.cat+':'+b.querySelector('.lui-cat-count').textContent)")
    assert cats == ["all:30", "active:4", "pinned:17", "base:2", "vector:5", "basemaps:1", "satellite:2", "relief:3", "earth:3", "climate:2", "weather:7", "data:2", "society:1", "places:1", "events:1"], cats
    assert page.locator("#luiCards .lui-card").count() == 30
    assert page.locator("#luiCards .lui-card.is-on").count() == 4
    assert page.locator("#luiCards .lui-card .lui-pin-toggle svg").count() == 30
    assert page.evaluate("[...document.querySelectorAll('#luiCards .lui-pin-toggle')].every(b=>b.innerText.trim()==='')")
    page.wait_for_function("[...document.querySelectorAll('#luiCards .lui-preview img')].every(i=>i.complete && i.naturalWidth===480 && i.naturalHeight===365)")
    previews = page.evaluate("[...document.querySelectorAll('#luiCards .lui-preview img')].map(i=>i.getAttribute('src'))")
    assert len(previews) == 30 and len(set(previews)) == 30 and all(src.endswith('.webp') and '/layer-previews/' in src for src in previews), previews
    assert page.locator('[class*="lui-pv-"]').count() == 0
    # Clear "active layers" category shows only enabled cards.
    page.click('#luiCats [data-cat="active"]')
    page.wait_for_timeout(200)
    active_cards = page.evaluate("[...document.querySelectorAll('#luiCards .lui-card')].map(c=>c.dataset.id)")
    assert active_cards == ["satellite", "city", "line", "water"], active_cards
    assert page.evaluate("[...document.querySelectorAll('#luiCards .lui-card .lui-badge.state')].every(b=>b.textContent==='Включён')")
    page.click('#luiCats [data-cat="all"]')
    page.wait_for_timeout(150)

    # Search with Russian inflection, clear button, only-active filter, empty state.
    page.fill("#luiLibSearch", "геология")
    page.wait_for_timeout(200)
    assert page.locator("#luiCards .lui-card h3").all_inner_texts() == ["Macrostrat · геологическая карта"]
    page.fill("#luiLibSearch", "температура")
    page.wait_for_timeout(200)
    assert page.locator("#luiCards .lui-card").count() == 4
    page.click("#luiClearSearch")
    page.wait_for_timeout(200)
    assert page.input_value("#luiLibSearch") == "" and page.locator("#luiCards .lui-card").count() == 30
    page.check("#luiOnlyActive")
    page.wait_for_timeout(200)
    active_ids = page.evaluate("[...document.querySelectorAll('#luiCards .lui-card')].map(c=>c.dataset.id)")
    assert active_ids == ["satellite", "city", "line", "water"], active_ids
    page.uncheck("#luiOnlyActive")
    page.wait_for_timeout(150)
    page.fill("#luiLibSearch", "несуществующийслой")
    page.wait_for_timeout(200)
    assert page.locator("#luiEmpty").is_visible() and page.locator("#luiCards .lui-card").count() == 0
    page.click("#luiEmptyReset")
    page.wait_for_timeout(200)
    assert page.input_value("#luiLibSearch") == "" and page.locator("#luiCards .lui-card").count() == 30
    # Escape closes dialog.
    page.keyboard.press("Escape")
    page.wait_for_timeout(250)
    assert not page.locator("#layerLibrary").evaluate("d=>d.open")

    # Pin Macrostrat, check persistence and quick-panel group.
    page.click("#moreLayersBtn")
    page.wait_for_timeout(300)
    page.fill("#luiLibSearch", "Macrostrat")
    page.wait_for_timeout(200)
    card = page.locator('#luiCards .lui-card[data-id="macrostrat"]')
    card.locator('[data-action="pin"]').click()
    page.wait_for_timeout(300)
    assert page.inner_text("#luiLibSubtitle") == "30 слоёв · включено 4 · закреплено 18"
    assert page.get_attribute('#luiCards .lui-card[data-id="macrostrat"] [data-action="pin"]', "aria-pressed") == "true"
    page.click("#luiClearSearch")
    page.wait_for_timeout(150)
    page.click("#luiDone")
    page.wait_for_timeout(300)
    assert page.inner_text("#pinnedSummary") == "18 из 30"
    assert "earth" in page.evaluate("[...document.querySelectorAll('#pinnedContent .lui-qgroup')].map(g=>g.dataset.qgroup)")
    page.reload(wait_until="load")
    wait_ready(page)
    assert page.inner_text("#pinnedSummary") == "18 из 30"
    assert page.evaluate("preferences.pinned.includes('macrostrat')")

    # Unpin through the pinned category.
    page.click("#layersBtn")
    page.wait_for_timeout(200)
    page.click("#moreLayersBtn")
    page.wait_for_timeout(300)
    page.click('#luiCats [data-cat="pinned"]')
    page.wait_for_timeout(200)
    assert page.locator("#luiCards .lui-card").count() == 18
    page.locator('#luiCards .lui-card[data-id="macrostrat"] [data-action="pin"]').click()
    page.wait_for_timeout(300)
    assert page.inner_text("#luiLibSubtitle") == "30 слоёв · включено 4 · закреплено 17"
    assert page.locator("#luiCards .lui-card").count() == 17
    page.click('#luiCats [data-cat="all"]')
    page.wait_for_timeout(150)

    # Active base unpinned -> note + quick pin.
    page.fill("#luiLibSearch", "Спутник")
    page.wait_for_timeout(200)
    page.locator('#luiCards .lui-card[data-id="satellite"] [data-action="pin"]').click()
    page.wait_for_timeout(300)
    page.click("#luiClearSearch")
    page.wait_for_timeout(150)
    page.click("#luiDone")
    page.wait_for_timeout(300)
    note = page.locator("#layerBaseNote")
    assert note.is_visible() and "Активная основа «Спутник» не закреплена" in note.inner_text()
    assert page.locator("#satellite").is_hidden()
    note.locator("[data-quick-pin]").click()
    page.wait_for_timeout(350)
    assert page.inner_text("#pinnedSummary") == "17 из 30"
    assert page.locator("#satellite").is_visible() and page.locator("#layerBaseNote").is_hidden()

    # Toggle Macrostrat via UI, opacity, settings dialog, then turn off.
    page.click("#moreLayersBtn")
    page.wait_for_timeout(300)
    page.fill("#luiLibSearch", "Macrostrat")
    page.wait_for_timeout(200)
    page.locator('#luiCards .lui-card[data-id="macrostrat"] [data-action="toggle"]').click()
    page.wait_for_timeout(1800)
    assert page.evaluate("preferences.macrostrat === true && !!map.getSource('macrostrat') && !!map.getLayer('macrostrat')")
    badges = page.evaluate("[...document.querySelectorAll('#luiCards .lui-card[data-id=macrostrat] .lui-badge')].map(x=>x.textContent)")
    assert badges[1] == "Включён", badges
    assert "is-on" in page.get_attribute('#luiCards .lui-card[data-id="macrostrat"]', "class")
    assert page.inner_text("#luiLibSubtitle") == "30 слоёв · включено 5 · закреплено 17"
    assert page.locator("#luiCards .lui-card.is-off").count() == 0
    page.locator('#luiCards .lui-card[data-id="macrostrat"] [data-action="details"]').click()
    page.wait_for_timeout(250)
    assert page.locator("#lui-more-macrostrat").is_visible()
    slider = page.locator('#luiCards .lui-card[data-id="macrostrat"] input[data-opacity]')
    slider.evaluate("el=>{el.value=50;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}")
    page.wait_for_timeout(300)
    assert page.evaluate("preferences.paperOpacity.macrostrat === 50 && Math.abs(map.getPaintProperty('macrostrat','raster-opacity')-.5) < .001")
    page.locator('#luiCards .lui-card[data-id="macrostrat"] [data-action="settings"]').click()
    page.wait_for_timeout(350)
    assert not page.locator("#layerLibrary").evaluate("d=>d.open")
    assert page.locator("#layerDetails").evaluate("d=>d.open") and page.inner_text("#detailTitle") == "Macrostrat · геологическая карта"
    assert page.locator("#paperLevel").is_visible()
    page.click("#closeDetails")
    page.wait_for_timeout(200)
    assert not page.locator("#layerDetails").evaluate("d=>d.open")
    if page.locator("#layers").is_hidden():
        page.click("#layersBtn")
        page.wait_for_timeout(200)
    page.click("#moreLayersBtn")
    page.wait_for_timeout(300)
    page.fill("#luiLibSearch", "Macrostrat")
    page.wait_for_timeout(200)
    page.locator('#luiCards .lui-card[data-id="macrostrat"] [data-action="toggle"]').click()
    page.wait_for_timeout(350)
    assert page.evaluate("preferences.macrostrat === false && !map.getSource('macrostrat') && !map.getLayer('macrostrat')")
    assert "is-off" in page.get_attribute('#luiCards .lui-card[data-id="macrostrat"]', "class")
    assert page.inner_text("#luiLibSubtitle") == "30 слоёв · включено 4 · закреплено 17"
    page.click("#luiClearSearch")
    page.wait_for_timeout(150)

    # Light theme contrast sanity (wait for the app's theme transition).
    page.evaluate("document.documentElement.dataset.theme='light'")
    page.wait_for_timeout(1600)
    light_bg = page.evaluate("""() => {
      const c = getComputedStyle(document.querySelector('#luiCards .lui-card')).backgroundColor;
      const m = (c.match(/[0-9.]+/g) || []).map(Number);
      return {c, ok: m.length >= 3 && m.slice(0, 3).every(v => v > 0.7)};
    }""")
    assert light_bg["ok"], light_bg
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
    shell = m.locator(".lui-shell").bounding_box()
    assert shell["x"] >= 0 and shell["x"] + shell["width"] <= 390.5 and shell["y"] >= 0 and shell["y"] + shell["height"] <= 844.5, shell
    assert m.evaluate("document.querySelector('.lui-shell').scrollWidth <= document.querySelector('.lui-shell').clientWidth + 1")
    m.locator('#luiCats [data-cat="relief"]').scroll_into_view_if_needed()
    m.locator('#luiCats [data-cat="relief"]').click()
    m.wait_for_timeout(200)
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
