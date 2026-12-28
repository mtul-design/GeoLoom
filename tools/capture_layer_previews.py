# -*- coding: utf-8 -*-
"""Capture real screenshots for all 33 layer-library cards.

Run from repo root: python tools/capture_layer_previews.py [layer ...]
Requires Playwright + Edge, Pillow and live network for open/weather layers.
Writes app/data/layer-previews/<id>.webp (480x365).
"""
from __future__ import annotations

import io
import json
import sys
import time
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

import perf

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app"
OUT = APP / "data" / "layer-previews"
FRAME_W, FRAME_H = 640, 486
OUT_W, OUT_H = 480, 365
VIEW = {"center": [12.4, 41.7], "zoom": 4.55, "pitch": 0, "bearing": 0}

# Some layers have a minimum zoom or need a slightly wider frame to show their content.
SPECIAL_VIEWS = {
    "osm": ([12.5, 41.8], 5.0),
    "osmOverlay": ([12.5, 41.8], 5.0),
    "city": ([12.5, 41.9], 5.0),
    "contours": ([12.9, 42.35], 6.3),
    "usgs-quakes": ([15.5, 40.8], 4.0),
    "hydrolakes": ([9.5, 46.3], 6.1),
    "globathy": ([10.8, 45.7], 6.3),
    "3dlakes": ([10.8, 45.7], 6.3),
}

WEATHER = {"temp2m", "temp850", "temp500", "temp250", "wind10m", "wind850", "wind250"}
LEGACY = {"osmOverlay", "city", "line", "water", "contours", "worldcover", "night"}
LAYER_IDS = [
    "satellite", "osm", "osmOverlay", "city", "line", "water", "contours", "worldcover", "night",
    "temp2m", "temp850", "temp500", "temp250", "wind10m", "wind850", "wind250",
    "opentopo", "mapterhorn-imagery", "nasa-gibs", "gebco", "emodnet", "jrc-gsw",
    "soilgrids", "macrostrat", "etopo", "dwd-icon", "koppen", "worldpop",
    "ourairports", "usgs-quakes", "hydrolakes", "globathy", "3dlakes",
]

INIT_SCRIPT = r"""
(() => {
 const view = %s;
 localStorage.setItem('geoOptions', JSON.stringify({startup:'last',graphicsQuality:'high',scaleVisible:false,coordsVisible:false}));
 localStorage.setItem('geo.layers', JSON.stringify({
  base:'satellite',modeVersion:2,satelliteMode:'sentinel',terrain:false,space:false,cloudMode:'off',oceanSurface:false,
  city:false,line:false,water:false,osmOverlay:false,contours:false,worldcover:false,night:false,
  showRivers:false,showLakes:false,osmEnabled:false,osmOpacity:80
 }));
 localStorage.setItem('geoView', JSON.stringify(view));
 localStorage.setItem('geoTheme', 'dark');
})();
""" % json.dumps(VIEW)

HIDE_CSS = """
#menubar,#dock,header,nav,.zoom,footer,#timeline,#toast,#library,#editorBar,#profilePanel,#routePanel,#shapesMenu,
#palette,#pivot,#places,#hits,#status,#viewScene,#layers,#layerLibrary,dialog,.maplibregl-ctrl-container,
.maplibregl-ctrl-bottom-left,.maplibregl-ctrl-bottom-right,.maplibregl-ctrl-top-left,.maplibregl-ctrl-top-right{
 display:none!important
}
body{background:#020617!important}
"""


def layer_object(layer):
    if layer == "ourairports":
        return "open-airports"
    if layer == "usgs-quakes":
        return "open-quakes"
    return "ecmwf-" + layer if layer in WEATHER else layer


def source_id(layer):
    if layer in ("globathy", "3dlakes"):
        return "open-" + layer
    if layer in ("ourairports", "usgs-quakes"):
        return "open-" + layer
    if layer in WEATHER:
        return "ecmwf-" + layer
    return {"city": "cities", "line": "borders", "water": "rivers"}.get(layer, layer)


def enable_js(layer):
    if layer == "osm":
        return """(() => {
         preferences.streetDetails=true;
         preferences.osmLayers={...(preferences.osmLayers||{}),osm:{roads:true,rail:true,buildings:true,names:true}};
         preferences.base='osm';
         for (const id of ['city','line','water']) document.getElementById(id).checked=true;
         applyLayers();
        })()"""
    if layer == "satellite":
        return "preferences.base='satellite';applyLayers();"
    if layer == "osmOverlay":
        return """(() => {
         preferences.osmLayers={...(preferences.osmLayers||{}),satellite:{roads:true,rail:true,buildings:true,names:true}};
         const el=document.getElementById('osmOverlay');el.checked=true;
         if (typeof el.onchange==='function') el.onchange(); else applyLayers();
        })()"""
    if layer in WEATHER:
        return f"""(() => {{
         const w=ensureWeatherPrefs();
         for (const k of weatherLayerIds) w.layers[k]=(k==={json.dumps(layer)});
         const el=document.getElementById({json.dumps(layer)});el.checked=true;el.onchange();
        }})()"""
    if layer in LEGACY:
        return f"""(() => {{
         const el=document.getElementById({json.dumps(layer)});el.checked=true;
         if (typeof el.onchange==='function') el.onchange(); else applyLayers();
        }})()"""
    return f"preferences[{json.dumps(layer)}]=true;applyLayers();"


def wait_for_layer(page, layer):
    lyr, src = layer_object(layer), source_id(layer)
    if layer in ("city", "line", "water"):
        if layer == "city":
            try:
                page.wait_for_function("map.querySourceFeatures('cities').length>0", timeout=15000)
            except Exception:
                pass
        page.wait_for_timeout(1200)
        return
    if layer == "satellite":
        page.wait_for_timeout(1000)
        return
    if layer == "osm":
        page.wait_for_function("!!map.getSource('osm')", timeout=20000)
        for check in ("map.querySourceFeatures('osm').length>0", "map.querySourceFeatures('cities').length>0"):
            try:
                page.wait_for_function(check, timeout=20000)
            except Exception:
                pass
        page.wait_for_timeout(1800)
        return
    if layer == "osmOverlay":
        page.wait_for_function("!!map.getSource('osm')", timeout=20000)
        try:
            page.wait_for_function("map.querySourceFeatures('osm').length>0", timeout=20000)
        except Exception:
            pass
        page.wait_for_timeout(1800)
        return
    page.wait_for_function("([l,s])=>!!map.getLayer(l)&&!!map.getSource(s)", arg=[lyr, src], timeout=45000)
    if layer in WEATHER:
        page.wait_for_function("(s)=>{try{return map.isSourceLoaded(s)}catch(e){return false}}", arg=src, timeout=120000)
        page.wait_for_timeout(1800)
    elif layer in ("ourairports", "usgs-quakes"):
        try:
            page.wait_for_function("(s)=>map.querySourceFeatures(s).length>0", arg=src, timeout=20000)
        except Exception:
            print(f"  note: no vector features visible for {layer} in this frame", flush=True)
            page.wait_for_timeout(2500)
        page.wait_for_timeout(700)
    elif layer == "contours":
        try:
            page.wait_for_function("!!map.getSource('contours') && map.querySourceFeatures('contours').length>0", timeout=30000)
        except Exception:
            print("  warn: contour features did not arrive", flush=True)
        page.wait_for_timeout(1500)
    else:
        try:
            page.wait_for_function("(s)=>{try{return map.isSourceLoaded(s)}catch(e){return false}}", arg=src, timeout=60000)
        except Exception:
            print(f"  warn: source not settled for {layer}", flush=True)
        page.wait_for_timeout(1200)


def capture_one(pw, port, layer):
    browser = pw.chromium.launch(channel="msedge", headless=True)
    context = browser.new_context(viewport={"width": FRAME_W, "height": FRAME_H}, device_scale_factor=1, locale="ru-RU")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script(INIT_SCRIPT)
    page.goto(f"http://127.0.0.1:{port}/index.html", wait_until="load")
    page.wait_for_function(
        "!document.body.inert && typeof preferences!=='undefined' && typeof LayersUI!=='undefined' && typeof MapExport!=='undefined'",
        timeout=25000,
    )
    view = VIEW
    if layer in SPECIAL_VIEWS:
        center, zoom = SPECIAL_VIEWS[layer]
        view = {"center": center, "zoom": zoom, "pitch": 0, "bearing": 0}
    page.evaluate("(v)=>map.jumpTo(v)", view)
    page.wait_for_timeout(600)
    page.evaluate(enable_js(layer))
    wait_for_layer(page, layer)
    page.add_style_tag(content=HIDE_CSS)
    page.wait_for_timeout(250)
    raw = page.screenshot(clip={"x": 0, "y": 0, "width": FRAME_W, "height": FRAME_H})
    image = Image.open(io.BytesIO(raw)).convert("RGB").resize((OUT_W, OUT_H), Image.Resampling.LANCZOS)
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{layer}.webp"
    image.save(path, "WEBP", quality=82, method=6)
    if errors:
        print(f"  page errors for {layer}: {errors[:2]}", flush=True)
    context.close()
    browser.close()
    return path


def main():
    layers = sys.argv[1:] or LAYER_IDS
    unknown = [layer for layer in layers if layer not in LAYER_IDS]
    if unknown:
        raise SystemExit(f"Unknown layers: {unknown}")
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            for layer in layers:
                started = time.time()
                path = capture_one(pw, port, layer)
                print(f"{layer}: {path.stat().st_size // 1024} KB, {time.time() - started:.1f}s", flush=True)
    finally:
        srv.shutdown()
    print(f"Captured {len(layers)} layer previews -> {OUT}")


if __name__ == "__main__":
    main()
