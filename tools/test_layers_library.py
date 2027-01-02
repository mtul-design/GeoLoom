# -*- coding: utf-8 -*-
"""Layers library, compact panel and connected open-layer smoke checks.

Run from tools/: python test_layers_library.py
Needs Playwright + Edge and live HTTPS access for the open-layer smoke part.
"""
from __future__ import annotations

import base64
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
    daemon_threads = True
    request_queue_size = 128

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
    assert page.evaluate("LayersUI.layers.length") == 37
    assert page.evaluate("!window.OpenMeteo && !LayersUI.layers.some(l=>l.id==='openMeteo')")
    assert page.evaluate("LayersUI.defaultPinned.length") == 18
    assert page.evaluate("LayersUI.layers.filter(l=>%r.includes(l.id)).length" % REMOVED) == 0

    page.click("#layersBtn")
    page.wait_for_timeout(250)
    panel = page.locator("#layers").bounding_box()
    assert panel["width"] <= 400.5 and panel["height"] <= 640.5, panel
    assert panel["x"] >= 0 and panel["y"] >= 0 and panel["x"] + panel["width"] <= 1280.5 and panel["y"] + panel["height"] <= 800.5, panel
    assert page.locator("#pinnedSummary").inner_text() == "18 из 37"
    assert page.locator("#enabledSummary").inner_text() == "вкл. 6"
    assert page.locator(".stack-tabs").count() == 0
    groups = page.evaluate("[...document.querySelectorAll('#pinnedContent>.lui-qgroup')].map(g=>({id:g.dataset.qgroup,open:g.open,n:g.querySelector('.lui-qg-count').textContent}))")
    assert groups == [{"id": "world3d", "open": True, "n": "1/2"}, {"id": "vector", "open": True, "n": "4/4"}, {"id": "basemaps", "open": False, "n": "0/1"}, {"id": "weather", "open": False, "n": "0/7"}, {"id": "data", "open": False, "n": "0/2"}], groups
    assert page.locator("#layerBaseList .lui-base-card").count() == 2
    assert page.locator("#layerBaseList .lui-base-card.on").count() == 1
    assert page.locator("#layerBaseList .lui-base-legend").count() == 2
    assert page.locator("#layerBaseList .lui-base-card img").evaluate_all("els=>els.length===2&&els.every(i=>i.getAttribute('src').includes('layer-previews'))")
    assert page.locator(".lui-sec-hint").count() == 2
    # Quiet, design-system "More layers" action at the bottom under the data group.
    quiet = page.evaluate("""() => {
      const el = document.getElementById('moreLayersBtn'), s = getComputedStyle(el), r = el.getBoundingClientRect();
      const c=document.getElementById('pinnedContent');
      return {bg:s.backgroundColor,border:s.borderTopWidth+' '+s.borderLeftWidth,weight:s.fontWeight,h:r.height,after:!!(c.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)&&!document.getElementById('layersForm').contains(el)};
    }""")
    assert quiet["bg"] == "rgba(0, 0, 0, 0)" and quiet["border"] == "0px 0px" and quiet["weight"] == "500" and quiet["h"] <= 30, quiet
    assert quiet["after"], quiet
    # Weather controls live in the pinned weather group (moved node, same handlers).
    page.locator('.lui-qgroup[data-qgroup="weather"]>summary').click()
    page.wait_for_timeout(150)
    assert page.evaluate("!!document.querySelector('#pinnedContent #ecmwfModel') && !!document.querySelector('#pinnedContent #ecmwfStep')")
    page.locator("#ecmwfModel").select_option("ifs01")
    page.wait_for_timeout(150)
    assert page.evaluate("preferences.weather.model === 'ifs01'")
    page.locator("#ecmwfModel").select_option("ifs025")
    page.wait_for_timeout(150)

    # Toggle vector layer in the quick panel (active group is already expanded).
    chk = page.locator('.lui-qrow[data-layer="city"] input.lui-q-check')
    assert chk.is_checked()
    chk.click()
    page.wait_for_timeout(250)
    assert page.evaluate("preferences.city === false && map.getLayoutProperty('cities','visibility') === 'none'")
    assert page.inner_text("#enabledSummary") == "вкл. 5"
    assert page.locator('.lui-qgroup[data-qgroup="vector"] .lui-qg-count').inner_text() == "3/4"
    page.locator('.lui-qrow[data-layer="city"] input.lui-q-check').click()
    page.wait_for_timeout(200)
    assert page.evaluate("preferences.city === true && map.getLayoutProperty('cities','visibility') === 'visible'")
    assert page.inner_text("#enabledSummary") == "вкл. 6"
    assert page.locator('.lui-qgroup[data-qgroup="vector"] .lui-qg-count').inner_text() == "4/4"

    # Open the library.
    page.click("#moreLayersBtn")
    page.wait_for_timeout(350)
    assert page.locator("#layerLibrary").evaluate("d=>d.open")
    assert page.locator("#layerLibrary #libResetBtn, #layerLibrary [data-action=reset]").count() == 0
    assert page.locator("#luiLibSubtitle").inner_text() == "37 слоёв · включено 6 · закреплено 18"
    cats = page.evaluate("[...document.querySelectorAll('#luiCats .lui-cat')].map(b=>b.dataset.cat+':'+b.querySelector('.lui-cat-count').textContent)")
    assert cats == ["all:37", "active:6", "pinned:18", "world3d:5", "maps:9", "nature:9", "climate-weather:9", "objects:5", "custom:0"], cats
    page.click('#luiCats [data-cat="nature"]')
    page.wait_for_timeout(200)
    assert page.locator("#luiCards .lui-card").count() == 9
    page.click('#luiCats [data-cat="all"]')
    page.wait_for_timeout(120)
    assert page.locator("#luiCards .lui-card").count() == 37
    assert page.locator("#luiCards .lui-card.is-on").count() == 6
    assert page.locator("#luiCards .lui-card .lui-pin-toggle svg").count() == 37
    assert page.evaluate("[...document.querySelectorAll('#luiCards .lui-pin-toggle')].every(b=>b.innerText.trim()==='')")
    page.wait_for_function("[...document.querySelectorAll('#luiCards .lui-preview img')].every(i=>i.complete && (i.src.endsWith('/usgs-quakes.png') ? i.naturalWidth>0 : i.naturalWidth===480 && i.naturalHeight===365))")
    previews = page.evaluate("[...document.querySelectorAll('#luiCards .lui-preview img')].map(i=>i.getAttribute('src'))")
    assert len(previews) == 37 and len(set(previews)) == 37 and all((src.endswith('.webp') or src.endswith('/usgs-quakes.png')) and '/layer-previews/' in src for src in previews), previews
    assert page.locator('[class*="lui-pv-"]').count() == 0
    # Clear "active layers" category shows only enabled cards.
    page.click('#luiCats [data-cat="active"]')
    page.wait_for_timeout(200)
    active_cards = page.evaluate("[...document.querySelectorAll('#luiCards .lui-card')].map(c=>c.dataset.id)")
    assert active_cards == ["satellite", "osmOverlay", "city", "line", "water", "contours"], active_cards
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
    assert page.input_value("#luiLibSearch") == "" and page.locator("#luiCards .lui-card").count() == 37
    page.check("#luiOnlyActive")
    page.wait_for_timeout(200)
    active_ids = page.evaluate("[...document.querySelectorAll('#luiCards .lui-card')].map(c=>c.dataset.id)")
    assert active_ids == ["satellite", "osmOverlay", "city", "line", "water", "contours"], active_ids
    page.uncheck("#luiOnlyActive")
    page.wait_for_timeout(150)
    page.fill("#luiLibSearch", "несуществующийслой")
    page.wait_for_timeout(200)
    assert page.locator("#luiEmpty").is_visible() and page.locator("#luiCards .lui-card").count() == 0
    page.click("#luiEmptyReset")
    page.wait_for_timeout(200)
    assert page.input_value("#luiLibSearch") == "" and page.locator("#luiCards .lui-card").count() == 37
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
    assert page.inner_text("#luiLibSubtitle") == "37 слоёв · включено 6 · закреплено 19"
    assert page.get_attribute('#luiCards .lui-card[data-id="macrostrat"] [data-action="pin"]', "aria-pressed") == "true"
    page.click("#luiClearSearch")
    page.wait_for_timeout(150)
    page.click("#luiDone")
    page.wait_for_timeout(300)
    assert page.inner_text("#pinnedSummary") == "19 из 37"
    assert "earth" in page.evaluate("[...document.querySelectorAll('#pinnedContent .lui-qgroup')].map(g=>g.dataset.qgroup)")
    page.reload(wait_until="load")
    wait_ready(page)
    assert page.inner_text("#pinnedSummary") == "19 из 37"
    assert page.evaluate("preferences.pinned.includes('macrostrat')")

    # Unpin through the pinned category.
    page.click("#layersBtn")
    page.wait_for_timeout(200)
    page.click("#moreLayersBtn")
    page.wait_for_timeout(300)
    page.click('#luiCats [data-cat="pinned"]')
    page.wait_for_timeout(200)
    assert page.locator("#luiCards .lui-card").count() == 19
    page.locator('#luiCards .lui-card[data-id="macrostrat"] [data-action="pin"]').click()
    page.wait_for_timeout(300)
    assert page.inner_text("#luiLibSubtitle") == "37 слоёв · включено 6 · закреплено 18"
    assert page.locator("#luiCards .lui-card").count() == 18
    page.click('#luiCats [data-cat="all"]')
    page.wait_for_timeout(150)

    # Base cards stay visible even when one is unpinned; pin state is independent.
    page.fill("#luiLibSearch", "Спутник")
    page.wait_for_timeout(200)
    page.locator('#luiCards .lui-card[data-id="satellite"] [data-action="pin"]').click()
    page.wait_for_timeout(300)
    page.click("#luiClearSearch")
    page.wait_for_timeout(150)
    page.click("#luiDone")
    page.wait_for_timeout(300)
    assert page.inner_text("#pinnedSummary") == "17 из 37"
    assert page.locator("#satellite").is_visible() and page.locator("#osm").is_visible()
    assert page.locator("#layerBaseNote").count() == 0
    page.click("#moreLayersBtn")
    page.wait_for_timeout(300)
    page.fill("#luiLibSearch", "Спутник")
    page.wait_for_timeout(200)
    page.locator('#luiCards .lui-card[data-id="satellite"] [data-action="pin"]').click()
    page.wait_for_timeout(300)
    page.click("#luiClearSearch")
    page.wait_for_timeout(150)
    page.click("#luiDone")
    page.wait_for_timeout(300)
    assert page.inner_text("#pinnedSummary") == "18 из 37"
    assert page.locator("#satellite").is_visible() and page.locator("#layerBaseNote").count() == 0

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
    assert page.inner_text("#luiLibSubtitle") == "37 слоёв · включено 7 · закреплено 18"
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
    assert page.inner_text("#luiLibSubtitle") == "37 слоёв · включено 6 · закреплено 18"
    page.click("#luiClearSearch")
    page.wait_for_timeout(150)

    # Base menu: right-click opens base and satellite source choices.
    page.click("#luiDone")
    page.wait_for_timeout(200)
    assert page.locator("#layers").is_visible()
    page.click("#satellite", button="right")
    page.wait_for_timeout(150)
    assert page.locator("#baseChoices").is_visible()
    assert page.locator('#baseChoices [data-mode="esri"]').get_attribute("aria-pressed") == "true"
    page.click('#baseChoices [data-base="osm"]')
    assert page.evaluate("preferences.base === 'osm'")
    assert "on" in (page.get_attribute("#osm", "class") or "")
    assert page.locator("#baseChoices").is_hidden()
    page.click("#osm", button="right")
    page.click('#baseChoices [data-base="satellite"]')
    assert page.evaluate("preferences.base === 'satellite'")
    page.click("#satellite", button="right")
    page.click('#baseChoices [data-mode="both"]')
    assert page.evaluate("preferences.satelliteMode === 'both'")
    assert "Авто" in page.inner_text("#satellite small, #satellite .layer-copy small")
    page.click("#satellite", button="right")
    page.click('#baseChoices [data-mode="sentinel"]')
    assert page.evaluate("preferences.satelliteMode === 'sentinel'")

    # Active unpinned layers appear in their groups and expand the group automatically.
    page.click("#moreLayersBtn")
    page.wait_for_timeout(250)
    page.fill("#luiLibSearch", "EMODnet")
    page.wait_for_timeout(150)
    page.click('#luiCards .lui-card[data-id="emodnet"] [data-action="toggle"]')
    page.wait_for_timeout(300)
    page.click("#luiClearSearch")
    page.fill("#luiLibSearch", "Macrostrat")
    page.wait_for_timeout(150)
    page.click('#luiCards .lui-card[data-id="macrostrat"] [data-action="toggle"]')
    page.wait_for_timeout(300)
    page.click("#luiClearSearch")
    page.click("#luiDone")
    page.wait_for_timeout(300)
    assert page.inner_text("#enabledSummary") == "вкл. 8"
    assert page.evaluate("(()=>{const g=document.querySelector('.lui-qgroup[data-qgroup=\"relief\"]');return !!g&&g.open&&g.querySelector('.lui-qrow[data-layer=\"emodnet\"]')})()")
    assert page.evaluate("(()=>{const g=document.querySelector('.lui-qgroup[data-qgroup=\"earth\"]');return !!g&&g.open&&g.querySelector('.lui-qrow[data-layer=\"macrostrat\"]')})()")
    # Exercise the five-layer stack independently of enabled-by-default overlays.
    page.evaluate("LayersUI.setLayerOn('contours',false);LayersUI.setLayerOn('osmOverlay',false)")
    ranks = lambda: page.evaluate("""() => Object.fromEntries([...document.querySelectorAll('#pinnedContent .lui-qrow')].map(r=>{
      const el=r.querySelector('.stack-rank'); return [r.dataset.layer, el.matches('input')?el.value:el.textContent];}))""")
    assert ranks()["emodnet"] == "2" and ranks()["macrostrat"] == "3" and ranks()["city"] == "6" and ranks()["contours"] == "—", ranks()
    rank = page.locator('.lui-qrow[data-layer="emodnet"] .stack-rank')
    rank.fill("6")
    rank.press("Enter")
    page.wait_for_timeout(200)
    assert page.locator('.lui-qrow[data-layer="emodnet"] .stack-rank').input_value() == "6"
    assert page.locator('.lui-qrow[data-layer="emodnet"] .stack-rank').evaluate("el=>el===document.activeElement")
    assert ranks()["city"] == "5" and ranks()["water"] == "3" and ranks()["macrostrat"] == "2", ranks()
    rank_style = page.locator('.lui-qrow[data-layer="emodnet"] .stack-rank').evaluate("el=>{const s=getComputedStyle(el);return [el.getBoundingClientRect().width, el.getBoundingClientRect().height, parseFloat(s.fontSize), s.fontWeight]}")
    assert rank_style[0] <= 34 and float(rank_style[2]) <= 12 and rank_style[3] == "500", rank_style
    rank = page.locator('.lui-qrow[data-layer="emodnet"] .stack-rank')
    rank.press("ArrowLeft")
    page.wait_for_timeout(150)
    assert ranks()["emodnet"] == "5" and ranks()["city"] == "6", ranks()
    assert page.locator('.lui-qrow[data-layer="emodnet"] .stack-rank').evaluate("el=>el===document.activeElement")
    page.keyboard.press("ArrowRight")
    page.keyboard.press("ArrowRight")
    page.wait_for_timeout(150)
    assert ranks()["emodnet"] == "6" and ranks()["city"] == "5", ranks()
    page.keyboard.press("ArrowRight")
    assert ranks()["emodnet"] == "6"
    # atlas.js keeps symbols above draped layers even when the logical rank is lower.
    assert page.evaluate("layerPriority('cities') < layerPriority('emodnet')")
    order = page.evaluate("()=>{const o=map.getLayersOrder();return ['macrostrat','lakes','rivers','borders','emodnet','cities'].map(id=>o.indexOf(id))}")
    assert all(i >= 0 for i in order) and order == sorted(order), order
    page.keyboard.press("ArrowLeft")
    page.wait_for_timeout(150)
    assert ranks()["emodnet"] == "5" and ranks()["city"] == "6", ranks()
    rank.fill("6")
    rank.press("Enter")
    page.wait_for_timeout(200)
    layer_order = page.evaluate("()=>{const o=map.getLayersOrder();return ['macrostrat','lakes','rivers','borders','emodnet','cities'].map(id=>o.indexOf(id))}")
    assert all(i >= 0 for i in layer_order) and layer_order == sorted(layer_order), layer_order
    rank = page.locator('.lui-qrow[data-layer="emodnet"] .stack-rank')
    rank.fill("2")
    rank.press("Enter")
    page.wait_for_timeout(200)
    assert ranks()["emodnet"] == "2" and ranks()["city"] == "6" and ranks()["macrostrat"] == "3", ranks()
    layer_order = page.evaluate("()=>{const o=map.getLayersOrder();return ['emodnet','macrostrat','lakes','rivers','borders','cities'].map(id=>o.indexOf(id))}")
    assert all(i >= 0 for i in layer_order) and layer_order == sorted(layer_order), layer_order
    bad = page.locator('.lui-qrow[data-layer="macrostrat"] .stack-rank')
    bad.fill("1")
    bad.press("Enter")
    assert bad.input_value() == "3"
    page.reload(wait_until="load")
    wait_ready(page)
    page.click("#layersBtn")
    page.wait_for_timeout(250)
    assert ranks()["emodnet"] == "2" and ranks()["city"] == "6" and ranks()["macrostrat"] == "3", ranks()

    page.evaluate("LayersUI.setLayerOn('contours',true);LayersUI.setLayerOn('osmOverlay',true)")
    # Floating legends: separate windows, no overlap, collapse, drag, remembered positions.
    page.click('.lui-qrow[data-layer="emodnet"] [data-key-legend]')
    page.click('.lui-qrow[data-layer="macrostrat"] [data-key-legend]')
    leg1 = page.locator('.floatingLegend[aria-label="Легенда · EMODnet Bathymetry"]')
    leg2 = page.locator('.floatingLegend[aria-label="Легенда · Macrostrat · геологическая карта"]')
    assert leg1.is_visible() and leg2.is_visible()
    b1, b2 = leg1.bounding_box(), leg2.bounding_box()
    assert b1["x"] + b1["width"] <= b2["x"] or b2["x"] + b2["width"] <= b1["x"] or b1["y"] + b1["height"] <= b2["y"] or b2["y"] + b2["height"] <= b1["y"], (b1, b2)
    leg1.locator('button[aria-label="Свернуть"]').click()
    assert leg1.locator(".legendBody").is_hidden()
    leg1.locator('button[aria-label="Развернуть"]').click()
    old_pos = leg1.bounding_box(); head = leg1.locator(".floatingLegendHead").bounding_box()
    page.mouse.move(head["x"] + head["width"] / 2, head["y"] + head["height"] / 2)
    page.mouse.down()
    page.mouse.move(head["x"] + head["width"] / 2 + 90, head["y"] + head["height"] / 2 - 40, steps=5)
    page.mouse.up()
    new_pos = leg1.bounding_box()
    assert abs(new_pos["x"] - old_pos["x"]) > 20 and abs(new_pos["y"] - old_pos["y"]) > 20, (old_pos, new_pos)
    saved_pos = page.evaluate("JSON.parse(localStorage.getItem('geo.legendPos.emodnet'))")
    assert abs(saved_pos[0] - new_pos["x"]) <= 2 and abs(saved_pos[1] - new_pos["y"]) <= 2, (saved_pos, new_pos)
    leg1.locator('button[aria-label="Закрыть"]').click()
    assert leg1.count() == 0
    page.click('.lui-qrow[data-layer="emodnet"] [data-key-legend]')
    leg1 = page.locator('.floatingLegend[aria-label="Легенда · EMODnet Bathymetry"]')
    reopened = leg1.bounding_box()
    assert abs(reopened["x"] - new_pos["x"]) <= 2 and abs(reopened["y"] - new_pos["y"]) <= 2, (reopened, new_pos)
    leg1.locator('button[aria-label="Закрыть"]').click()
    leg2.locator('button[aria-label="Закрыть"]').click()
    page.click('.lui-base-legend[data-key-legend="satellite"]')
    base_leg = page.locator('.floatingLegend[aria-label="Легенда · Спутник"]')
    assert base_leg.is_visible() and "числовой шкалы нет" in base_leg.inner_text()
    base_leg.locator('button[aria-label="Закрыть"]').click()

    # Structured legends: every built-in layer has a visual key or meaningful caption.
    legend_specs = page.evaluate("""() => LayersUI.layers.map(l => {
      const s = LayerLegends.spec(l.id);
      return {id: l.id, type: s && s.type, visual: !!(s && (s.type === 'scale' || s.type === 'classes' || s.type === 'symbols')), text: s && s.text || ''};
    })""")
    assert len(legend_specs) == 37, len(legend_specs)
    for item in legend_specs:
        assert item["type"] in ("scale", "classes", "symbols", "note"), item
        assert item["visual"] or item["text"], item

    def legend_check(layer_id, needle, selector=None, count=None, forbid=None):
        page.evaluate("(id) => LayerLegends.toggle(id)", layer_id)
        leg = page.locator(".floatingLegend:not(#wcLegend)").last
        leg.wait_for(state="visible")
        text = leg.inner_text()
        assert needle.lower() in text.lower(), (layer_id, text)
        if forbid:
            assert forbid.lower() not in text.lower(), (layer_id, text)
        if selector is not None and count is not None:
            assert leg.locator(selector).count() == count, (layer_id, selector, leg.locator(selector).count())
        page.evaluate("(id) => LayerLegends.toggle(id)", layer_id)
        assert page.locator(".floatingLegend:not(#wcLegend)").count() == 0, layer_id

    legend_check("emodnet", "6000", ".legendScaleTicks span", 9)
    legend_check("dwd-icon", "500", ".legendScaleBar span", 21)
    legend_check("soilgrids", "г/кг", ".legendScaleBar span", 33)
    legend_check("koppen", "28 классов", ".legendItem", 28)
    assert page.evaluate("LayerLegends.spec('koppen').groups.length") == 5
    legend_check("jrc-gsw", "Частота воды", ".legendScaleBar", 1, forbid="красн")
    legend_check("temp2m", "°C", ".legendScaleBar", 1)
    legend_check("wind10m", "направление", ".legendScaleBar", 1)
    legend_check("opentopo", "OpenTopoMap", ".legendSource", 1)
    legend_check("macrostrat", "Кайнозой", ".legendItem", 10)
    legend_check("worldpop", "672 315", ".legendScaleBar", 1)
    # Turning an unpinned active layer off removes its row and empty group.
    page.locator('.lui-qrow[data-layer="emodnet"] input.lui-q-check').click()
    page.wait_for_timeout(200)
    assert page.locator('.lui-qrow[data-layer="emodnet"]').count() == 0
    assert page.locator('.lui-qgroup[data-qgroup="relief"]').count() == 0
    page.locator('.lui-qrow[data-layer="macrostrat"] input.lui-q-check').click()
    page.wait_for_timeout(200)
    assert page.inner_text("#enabledSummary") == "вкл. 6"
    page.click("#moreLayersBtn")
    page.wait_for_timeout(250)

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
    m.locator('#luiCats [data-cat="nature"]').scroll_into_view_if_needed()
    m.locator('#luiCats [data-cat="nature"]').click()
    m.wait_for_timeout(200)
    assert m.locator("#luiCards .lui-card").count() == 9
    assert m.locator("#luiCards .lui-card").evaluate_all("els=>els.every(e=>e.getBoundingClientRect().right <= 390.5)")
    assert not merrs, merrs
    ctx.close()
    browser.close()
    print("layers panel + library UI OK", flush=True)


def check_new_layers(pw, url):
    png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==")
    browser = pw.chromium.launch(channel="msedge", headless=True)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    errors = []
    failed_requests = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("requestfailed", lambda r: failed_requests.append(r.url))
    page.route("https://data-gis.unep-wcmc.org/**", lambda route: route.fulfill(
        status=200, content_type="image/png", body=png, headers={"Access-Control-Allow-Origin": "*"}))
    fresh(page, url)

    # Detailed OSM water + labels are built for the water layer even without OSM overlay/street base.
    page.evaluate("LayersUI.setLayerOn('osmOverlay',false)")
    water = page.evaluate("""() => {
      const ids = map.getLayersOrder().filter(id => id.startsWith('osm-'));
      const styles = map.getStyle().layers.filter(l => ids.includes(l.id));
      return {
        ids, sourceLayers: styles.map(l => l['source-layer']), visible: ids.every(id => map.getLayoutProperty(id, 'visibility') === 'visible'),
        base: preferences.base, osmEnabled: !!preferences.osmEnabled,
        neRiversMax: map.getLayer('rivers').maxzoom, neLakesMax: map.getLayer('lakes').maxzoom,
        riverFade: JSON.stringify(map.getPaintProperty('rivers', 'line-opacity'))
      };
    }""")
    assert "water_polygons_labels" in water["sourceLayers"] and "water_lines_labels" in water["sourceLayers"], water
    assert water["visible"] and water["neRiversMax"] == 9 and water["neLakesMax"] == 6, water
    assert water["riverFade"] != "1", water
    page.evaluate("$('water').click()")
    page.wait_for_timeout(250)
    assert page.evaluate("!map.getSource('osm') && !map.getLayersOrder().some(id=>id.startsWith('osm-'))")
    page.evaluate("$('water').click()")
    page.wait_for_timeout(250)
    assert page.evaluate("map.getLayersOrder().filter(id=>id.startsWith('osm-')).length===5 && !!map.getSource('osm')")

    page.evaluate("preferences.globathy=true;preferences['3dlakes']=true;preferences.hydrolakes=true;applyLayers()")
    page.wait_for_timeout(500)
    layers = page.evaluate("""() => {
      const source = id => map.getSource('open-' + id);
      const style = map.getStyle();
      return {
        has: ['globathy', '3dlakes'].every(id => !!map.getLayer(id) && !!source(id)) && !!map.getLayer('hydrolakes') && !!map.getSource('hydrolakes'),
        types: [style.sources['open-globathy'].type, style.sources['open-3dlakes'].type, style.sources.hydrolakes.type],
        tiles: style.sources['open-globathy'].tiles[0] + '|' + style.sources['open-3dlakes'].tiles[0],
        hydroTiles: style.sources.hydrolakes.tiles[0],
        earth: Object.fromEntries(LayersUI.layers.filter(l => l.group === 'earth').map(l => [l.id, l.group])),
        order: map.getLayersOrder().filter(id => ['globathy', '3dlakes', 'hydrolakes'].includes(id))
      };
    }""")
    assert layers["has"] and layers["types"] == ["vector", "vector", "raster"], layers
    assert layers["tiles"] == "globathy://{z}/{x}/{y}|3dlakes://{z}/{x}/{y}", layers
    assert "data-gis.unep-wcmc.org" in layers["hydroTiles"] and "bbox={bbox-epsg-3857}" in layers["hydroTiles"], layers
    assert set(layers["earth"]) == {"jrc-gsw", "soilgrids", "macrostrat", "hydrolakes", "globathy", "3dlakes"}, layers
    page.evaluate("map.jumpTo({center:[10.8,45.7],zoom:6.4,pitch:0,bearing:0})")
    page.wait_for_function("map.queryRenderedFeatures({layers:['globathy']}).length>0 && map.queryRenderedFeatures({layers:['3dlakes']}).length>0", timeout=20000)
    sample = page.evaluate("""() => ({
      g: map.queryRenderedFeatures({layers:['globathy']}).slice(0,3).map(f=>f.properties.d),
      d: map.queryRenderedFeatures({layers:['3dlakes']}).slice(0,3).map(f=>f.properties.d),
      h: map.queryRenderedFeatures({layers:['globathy']}).every(f=>typeof f.properties.d === 'number')
    })""")
    assert sample["g"] and sample["d"] and sample["h"] and len(sample["g"]) == 3, sample
    page.evaluate("map.jumpTo({center:[0,-28],zoom:5.2,pitch:0,bearing:0})")
    page.wait_for_timeout(700)

    page.click("#layersBtn")
    page.wait_for_timeout(250)
    for layer in ("globathy", "3dlakes", "hydrolakes"):
        page.click(f'.lui-qrow[data-layer="{layer}"] [data-key-legend]')
    legends = page.evaluate("""() => [...document.querySelectorAll('.floatingLegend')].filter(e=>!e.hidden).map(e=>e.innerText)""")
    assert any("GLOBathy" in t and "оценка" in t.lower() for t in legends), legends
    assert any("3D-LAKES" in t for t in legends), legends
    assert any("HydroLAKES" in t for t in legends), legends
    page.evaluate("document.querySelectorAll('.floatingLegend:not([hidden]) button[aria-label=\"Закрыть\"]').forEach(b=>b.click())")
    page.wait_for_timeout(150)
    page.reload(wait_until="load")
    wait_ready(page)
    page.wait_for_function("!!map.getLayer('globathy') && !!map.getLayer('3dlakes') && !!map.getLayer('hydrolakes')", timeout=20000)
    assert not errors, (errors, failed_requests[:5])
    ctx.close()
    browser.close()
    print("detailed water and bathymetry layers OK", flush=True)


def check_live_layers(pw, url):
    browser = pw.chromium.launch(channel="msedge", headless=True)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    errors, responses = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("response", lambda r: responses.append((r.status, r.url)))
    fresh(page, url)
    page.evaluate("map.jumpTo({center:[10.8,45.7],zoom:7.2,pitch:0,bearing:0})")
    page.wait_for_function("""() => {
      const l = map.getLayersOrder().find(id => id.includes('lakeLabels'));
      return !!l && map.getLayoutProperty(l, 'visibility') === 'visible' &&
        map.querySourceFeatures('osm', {sourceLayer: 'water_polygons_labels'}).length > 0;
    }""", timeout=30000)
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
            check_new_layers(pw, url)
            check_live_layers(pw, url)
    finally:
        srv.shutdown()
    print("Layers library checks OK")


if __name__ == "__main__":
    main()
