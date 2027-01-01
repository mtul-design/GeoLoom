"""Performance harness for GeoLoom (Playwright + Edge, local mock tiles, fresh profiles).

Run from repo root:
  python tools/perf.py --label baseline --runs 3 --out perf/baseline.json
  python tools/perf.py --label net --only network --delay 240 --runs 3 --out perf/net.json
"""
import argparse
import io
import json
import math
import statistics
import threading
import urllib.parse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / 'app'
MOCK_DEM = {}


def make_dem_png(size):
    img = Image.new('RGB', (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            h = (1000
                 + 900 * math.sin(x / size * math.tau * 3) * math.cos(y / size * math.tau * 2)
                 + 260 * math.sin((x + y) / size * math.tau * 5))
            v = max(0.0, h + 32768.0)
            r = int(v // 256)
            g = int(v % 256)
            b = int((v - math.floor(v)) * 256)
            px[x, y] = (r, g, b)
    buf = io.BytesIO()
    img.save(buf, format='PNG', optimize=False, compress_level=1)
    return buf.getvalue()


def mock_assets():
    if MOCK_DEM:
        return
    MOCK_DEM['p256'] = make_dem_png(256)
    MOCK_DEM['p512'] = make_dem_png(512)
    MOCK_DEM['jpg'] = (APP / 'data/sentinel/5/19/10.jpg').read_bytes()


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


class QuietServer(ThreadingHTTPServer):
    # Concurrent requests for local map assets and editor modules on Windows.
    request_queue_size = 128

    def handle_error(self, request, client_address):
        pass


def start_server():
    handler = partial(QuietHandler, directory=str(APP))
    srv = QuietServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


class Recorder:
    def __init__(self):
        self.requests = []

    def handle(self, route, request):
        url = request.url
        host = urllib.parse.urlparse(url).hostname or ''
        path = urllib.parse.urlparse(url).path
        try:
            if host in ('127.0.0.1', 'localhost'):
                try:
                    size = (APP / urllib.parse.unquote(path).lstrip('/')).stat().st_size
                except OSError:
                    size = 0
                self.requests.append({'url': path, 'size': size, 'kind': 'local'})
                route.continue_()
            elif 'mapterhorn.com' in url:
                self.requests.append({'url': path, 'size': len(MOCK_DEM['p512']), 'kind': 'dem'})
                route.fulfill(status=200, body=MOCK_DEM['p512'], content_type='image/png',
                              headers={'Access-Control-Allow-Origin': '*'})
            elif 'terrarium' in url or 'cop-dem-glo-30' in url or 'hotosm' in url:
                self.requests.append({'url': path, 'size': len(MOCK_DEM['p256']), 'kind': 'dem'})
                route.fulfill(status=200, body=MOCK_DEM['p256'], content_type='image/png',
                              headers={'Access-Control-Allow-Origin': '*'})
            elif 'eox.at' in url or 'arcgisonline.com' in url:
                self.requests.append({'url': path, 'size': len(MOCK_DEM['jpg']), 'kind': 'raster'})
                route.fulfill(status=200, body=MOCK_DEM['jpg'], content_type='image/jpeg',
                              headers={'Access-Control-Allow-Origin': '*'})
            elif 'openstreetmap.org' in url:
                self.requests.append({'url': path, 'size': 0, 'kind': 'osm'})
                route.fulfill(status=204, body=b'')
            elif 'science.nasa.gov' in url or 'wikimedia' in url:
                route.fulfill(status=404, body=b'')
            else:
                self.requests.append({'url': url, 'size': 0, 'kind': 'other'})
                route.abort()
        except Exception:
            try:
                route.abort()
            except Exception:
                pass

    def count(self, pred):
        return sum(1 for r in self.requests if pred(r))

    def size(self, pred):
        return sum(r['size'] for r in self.requests if pred(r))


INIT_SCRIPT = r"""
(() => {
  window.__lt = [];
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) window.__lt.push({start: e.startTime, dur: e.duration,
        attr: (e.attribution || []).map(a => ({name: a.name, src: a.containerSrc, type: a.containerType}))});
    }).observe({entryTypes: ['longtask']});
  } catch {}
})();
"""

SEED_LAYERS_JS = r"""
try { localStorage.setItem('geo.layers', %s); } catch {}
"""


def seed_script(layers=None, library=None, options=None, theme=None):
    parts = [INIT_SCRIPT]
    if layers is not None:
        parts.append("try{localStorage.setItem('geo.layers',%s)}catch{}" % json.dumps(json.dumps(layers)))
    if options is not None:
        parts.append("try{localStorage.setItem('geoOptions',%s)}catch{}" % json.dumps(json.dumps(options)))
    if theme is not None:
        parts.append("try{localStorage.setItem('geoTheme',%s)}catch{}" % json.dumps(theme))
    if library is not None:
        parts.append("try{localStorage.setItem('geo.library.v2',%s)}catch{}" % json.dumps(json.dumps(library, ensure_ascii=False, separators=(',', ':'))))
    return '\n'.join(parts)


def open_page(browser, url, recorder, layers=None, library=None, options=None, theme=None,
              viewport=(1280, 720), extra_init=''):
    ctx = browser.new_context(viewport={'width': viewport[0], 'height': viewport[1]}, device_scale_factor=1)
    ctx.add_init_script(seed_script(layers, library, options, theme) + extra_init)
    ctx.route('**/*', recorder.handle)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url, wait_until='commit')
    page.wait_for_load_state('domcontentloaded', timeout=30000)
    page.wait_for_function("typeof atlasReady !== 'undefined'", timeout=30000)
    return ctx, page, errors


async_ready_js = "() => atlasReady.then(()=>{window.__readyAt=performance.now();return window.__readyAt})"


def wait_ready_idle(page):
    ready = page.evaluate(async_ready_js)
    idle = page.evaluate("""async () => {
      if (!map.loaded()) await Promise.race([new Promise(r => map.once('idle', r)), new Promise(r => setTimeout(r, 5000))]);
      const f = await new Promise(r => requestAnimationFrame(t => r(t)));
      return {idle: performance.now(), raf: f, loaded: map.loaded(), zoom: map.getZoom()};
    }""")
    return ready, idle


def heap_mb(page, cdp):
    try:
        cdp.send('HeapProfiler.collectGarbage')
    except Exception:
        pass
    return page.evaluate("() => performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null")


def longtasks(page):
    lt = page.evaluate("() => window.__lt || []")
    return {
        'lt_count': len(lt),
        'lt_max': round(max((x['dur'] for x in lt), default=0), 1),
        'lt_sum': round(sum(x['dur'] for x in lt), 1),
    }


def scenario_cold(pw, url, runs):
    out = []
    launch_args = ['--enable-precise-memory-info', '--allow-file-access-from-files']
    for i in range(runs):
        mock_assets()
        browser = pw.chromium.launch(channel='msedge', headless=True, args=launch_args)
        rec = Recorder()
        ctx, page, errors = open_page(browser, url, rec, viewport=(1280, 720))
        ready, idle = wait_ready_idle(page)
        cdp = ctx.new_cdp_session(page)
        lt = longtasks(page)
        lt_items = page.evaluate("() => window.__lt || []")
        timing = page.evaluate("""() => {
          const fcp = performance.getEntriesByName('first-contentful-paint')[0];
          return {
            fcp: fcp ? fcp.startTime : null,
            dcl: performance.timing.domContentLoadedEventEnd - performance.timing.navigationStart,
            load: performance.timing.loadEventEnd - performance.timing.navigationStart,
            nodes: document.getElementsByTagName('*').length,
            resources: performance.getEntriesByType('resource').map(r => r.name.split('/').pop().split('?')[0]),
          };
        }""")
        heap = heap_mb(page, cdp)
        out.append({
            'ready_ms': round(ready, 1),
            'idle_ms': round(idle['idle'], 1),
            'first_raf_ms': round(idle['raf'], 1),
            'fcp_ms': round(timing['fcp'], 1) if timing['fcp'] is not None else None,
            'dcl_ms': round(timing['dcl'], 1),
            'load_ms': round(timing['load'], 1),
            'heap_mb': round(heap, 1) if heap else None,
            'dom_nodes': timing['nodes'],
            'stars_requests': rec.count(lambda r: 'stars' in r['url']),
            'stars_bytes': rec.size(lambda r: 'stars' in r['url']),
            'dem_requests': rec.count(lambda r: r['kind'] == 'dem'),
            'requests_total': len(rec.requests),
            'resources': timing['resources'],
            'lt_items': lt_items,
            'errors': errors,
            **lt,
        })
        ctx.close()
        browser.close()
    return out


def scenario_sky_off(pw, url, runs):
    out = []
    for _ in range(runs):
        mock_assets()
        browser = pw.chromium.launch(channel='msedge', headless=True, args=['--enable-precise-memory-info'])
        rec = Recorder()
        ctx, page, errors = open_page(browser, url, rec,
                                      layers={'space': False, 'base': 'satellite', 'contours': False},
                                      viewport=(1280, 720))
        ready, idle = wait_ready_idle(page)
        cdp = ctx.new_cdp_session(page)
        info = page.evaluate("""() => ({
          space: preferences.space, skyHidden: $('sky').hidden,
          skyReady: typeof skyReady !== 'undefined' ? skyReady : null,
          gl: typeof gl !== 'undefined' ? !!gl : null,
          lt: window.__lt.slice(),
        })""")
        heap = heap_mb(page, cdp)
        out.append({
            'ready_ms': round(ready, 1),
            'idle_ms': round(idle['idle'], 1),
            'heap_mb': round(heap, 1) if heap else None,
            'stars_requests': rec.count(lambda r: 'stars' in r['url']),
            'stars_bytes': rec.size(lambda r: 'stars' in r['url']),
            'gl_created': info['gl'],
            'sky_ready': info['skyReady'],
            'lt_count': len(info['lt']),
            'lt_max': round(max((x['dur'] for x in info['lt']), default=0), 1),
            'errors': errors,
        })
        ctx.close()
        browser.close()
    return out


def scenario_steady(pw, url, runs):
    """Returns per-run steady state map animation, library, terrain, contours, cursor."""
    out = []
    for _ in range(runs):
        mock_assets()
        browser = pw.chromium.launch(channel='msedge', headless=True, args=['--enable-precise-memory-info'])
        run = {}

        # 1. Pan/zoom/rotate frames on local overview (no network).
        rec = Recorder()
        ctx, page, errors = open_page(browser, url, rec, layers={'space': False, 'base': 'satellite'})
        wait_ready_idle(page)
        anim = page.evaluate("""async () => {
          const frames = [];
          let run = true;
          function loop(t) { if (!run) return; frames.push(t); requestAnimationFrame(loop); }
          requestAnimationFrame(loop);
          window.__lt.length = 0;
          const animStart = performance.now();
          await new Promise(res => {
            map.easeTo({center: [40, 50], zoom: 5.1, duration: 1200});
            map.once('moveend', res); setTimeout(res, 2500);
          });
          const zoomFrames = frames.splice(0);
          map.rotateTo(140, {duration: 900});
          await new Promise(res => { map.once('moveend', res); setTimeout(res, 2000); });
          const animEnd = performance.now();
          run = false;
          const d = a => a.slice(1).map((t, i) => t - a[i]).sort((x, y) => x - y);
          const stats = a => {
            const x = d(a), n = x.length || 1;
            return {frames: a.length, avg: +(1000 * n / Math.max(1, a[a.length - 1] - a[0])).toFixed(1),
                    p50: +x[Math.floor(n * .5)]?.toFixed(1), p95: +x[Math.floor(n * .95)]?.toFixed(1)};
          };
          return {zoom: stats(zoomFrames), rotate: stats(frames), lt: window.__lt.filter(x => x.start >= animStart && x.start <= animEnd)};
        }""")
        run['anim_zoom'] = anim['zoom']
        run['anim_rotate'] = anim['rotate']
        run['anim_lt_max'] = round(max((x['dur'] for x in anim['lt']), default=0), 1)
        run['anim_lt_count'] = len(anim['lt'])
        ctx.close()

        # 2. Terrain + 3D + cursor elevation.
        rec = Recorder()
        ctx, page, errors = open_page(browser, url, rec,
                                      layers={'space': False, 'base': 'satellite', 'terrain': True, 'contours': False})
        wait_ready_idle(page)
        terrain = page.evaluate("""async () => {
          const out = [];
          for (const z of [10, 12, 14, 16]) {
            window.__lt.length = 0;
            const before = performance.now();
            map.jumpTo({center: [42.45, 43.35], zoom: z, pitch: 65, bearing: 0});
            await Promise.race([new Promise(r => map.once('idle', r)), new Promise(r => setTimeout(r, 4500))]);
            const tEnd = performance.now();
            const idle = tEnd - before;
            const lt = window.__lt.filter(x => x.start >= before && x.start <= tEnd);
            out.push({z, idle_ms: +idle.toFixed(1), lt_max: +Math.max(0, ...lt.map(x => x.dur)).toFixed(1),
                      lt_count: lt.length, terrain: !!map.terrain,
                      tiles: map.style.tileManagers.heightmap ? map.style.tileManagers.heightmap._tiles ? Object.keys(map.style.tileManagers.heightmap._tiles).length : null : 0});
          }
          const before = performance.now();
          const c = map.getCanvas(), w = c.clientWidth, h = c.clientHeight;
          for (let i = 0; i < 100; i++) {
            const pt = new maplibregl.Point(c.getBoundingClientRect().left + w * (.2 + .6 * (i % 10) / 9),
                                            c.getBoundingClientRect().top + h * (.2 + .6 * Math.floor(i / 10) / 9));
            updateCoords(cursorLocation(pt), true);
          }
          const cursor_ms = (performance.now() - before) / 100;
          return {zooms: out, cursor_ms: +cursor_ms.toFixed(3), dem_samples: demSamples.size,
                  dem_sample_mb: +(sampleBytes / 1048576).toFixed(2),
                  lt_all: window.__lt.length};
        }""")
        run['terrain'] = terrain
        run['errors_terrain'] = errors
        run['terrain_dem_requests'] = rec.count(lambda r: r['kind'] == 'dem')
        cdp = ctx.new_cdp_session(page)
        h = heap_mb(page, cdp)
        run['terrain_heap_mb'] = round(h, 1) if h else None
        ctx.close()

        # 3. Contours on OSM at z10,12,14,15,16 plus repeat z14 (cache check).
        rec = Recorder()
        ctx, page, errors = open_page(browser, url, rec,
                                      layers={'space': False, 'base': 'osm', 'contours': True})
        wait_ready_idle(page)
        page.wait_for_timeout(600)
        contours = page.evaluate("""async () => {
          const out = [];
          async function run(z, label) {
            const before = performance.now();
            window.__lt.length = 0;
            const p = new Promise(resolve => {
              const timer = setTimeout(() => resolve({label, z, timeout: true}), 9000);
              const onDone = ev => {
                clearTimeout(timer);
                map.off('contoursupdated', onDone);
                const tEnd = performance.now();
                const lt = window.__lt.filter(x => x.start >= before && x.start <= tEnd);
                resolve({label, z, features: ev.features, cached: !!ev.cached,
                         total_ms: +(tEnd - before).toFixed(1),
                         lt_max: +Math.max(0, ...lt.map(x => x.dur)).toFixed(1), lt_count: lt.length,
                         lt_sum: +lt.reduce((a, b) => a + b.dur, 0).toFixed(1), lt_items: lt});
              };
              map.on('contoursupdated', onDone);
            });
            map.jumpTo({center: [42.45, 43.35], zoom: z, pitch: 0, bearing: 0});
            out.push(await p);
          }
          window.__fetchStart = window.__fetchCount || 0;
          for (const z of [10, 12, 14, 15, 16]) await run(z, 'z' + z);
          window.__demBetween = (window.__fetchCount || 0) - window.__fetchStart;
          window.__fetchStart = window.__fetchCount || 0;
          await run(14, 'z14repeat');
          window.__demRepeat = (window.__fetchCount || 0) - window.__fetchStart;
          return {updates: out, dem_requests: window.__demBetween, dem_repeat: window.__demRepeat,
                  dem_total: window.__fetchCount || 0};
        }""")
        run['contours'] = contours
        run['errors_contours'] = errors
        run['contours_dem_requests'] = rec.count(lambda r: r['kind'] == 'dem')
        ctx.close()

        # 4. Library with 2000 objects.
        rows = make_library(2000)
        rec = Recorder()
        ctx, page, errors = open_page(browser, url, rec, layers={'space': False, 'base': 'satellite'},
                                      library=rows, viewport=(1280, 720))
        wait_ready_idle(page)
        lib = page.evaluate("""() => {
          $('panel').click();
          const time = fn => { const t = performance.now(); fn(); return performance.now() - t; };
          const initial = time(() => renderLibrary());
          const nodes = document.getElementsByTagName('*').length;
          const objects = $('objects').children.length;
          const searchAll = time(() => { $('query').value = 'Путь'; renderLibrary(); });
          const matched = $('amount').textContent;
          const searchNone = time(() => { $('query').value = 'неттакого'; renderLibrary(); });
          $('query').value = '';
          const drawOnly = time(() => draw());
          const save = time(() => {
            const next = [{...rows[0], favorite: !rows[0].favorite}, ...rows.slice(1)];
            commit(next);
          });
          const afterNodes = document.getElementsByTagName('*').length;
          return {initial_render_ms: +initial.toFixed(1), search_all_ms: +searchAll.toFixed(1),
                  search_none_ms: +searchNone.toFixed(1), matched, draw_ms: +drawOnly.toFixed(1),
                  save_ms: +save.toFixed(1), objects, nodes, after_nodes: afterNodes};
        }""")
        run['library'] = lib
        run['errors_library'] = errors
        ctx.close()
        browser.close()
        out.append(run)
    return out


NETWORK_LEGS = [
    dict(name='esri_terrain', source='hd', mode='esri', terrain=True, pitch=40,
         center=[37.6, 54.5], startZoom=7.8, endZoom=9.8, target=[38.8, 54.5]),
    dict(name='sentinel_flat', source='satellite', mode='sentinel', terrain=False, pitch=0,
         center=[37.6, 54.5], startZoom=8.2, endZoom=10.2, target=[38.8, 54.5]),
]


def delay_init(delay):
    return r"""
(() => {
  const delay = %d;
  window.__tileAborts = 0;
  const nativeFetch = window.fetch;
  window.fetch = async function(input, init) {
    const u = String(input && input.url ? input.url : input);
    if (/tiles\.maps\.eox\.at|arcgisonline\.com|elevation-tiles-prod|mapterhorn\.com|hotosm\.org|cop-dem-glo-30|terrarium/.test(u)) {
      try {
        if (delay) await new Promise(r => setTimeout(r, delay));
        init?.signal?.throwIfAborted();
        return await nativeFetch.apply(this, arguments);
      } catch (error) {
        if (error?.name === 'AbortError' || init?.signal?.aborted) window.__tileAborts++;
        throw error;
      }
    }
    return nativeFetch.apply(this, arguments);
  };
})();
""" % int(delay)


PREPARE_NETWORK = r"""
async leg => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  map.jumpTo({center: leg.center, zoom: leg.startZoom, pitch: leg.pitch, bearing: 0});
  await wait(120);
  await Promise.race([new Promise(r => map.once('idle', r)), wait(9000)]);
  await wait(300);
}
"""


RUN_NETWORK = r"""
async leg => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const source = leg.source, preset = graphicsPreset();
  const targetZ = Math.min(preset.maxLevel ?? 16, providers[source].maxzoom,
    Math.round(leg.endZoom + Math.log2(512 / preset.restTileSize) + (preset.lodBias || 0)));
  const minFullZ = Math.max(0, targetZ);
  const centerPoint = maplibregl.MercatorCoordinate.fromLngLat(leg.target);
  function loadedAt(id, p, minZ) {
    const m = map.style.tileManagers[id];
    if (!m) return false;
    for (const k of m.getRenderableIds()) {
      const t = m._inViewTiles.getTileById(k);
      if (!t || !t.hasData()) continue;
      const c = t.tileID.canonical;
      if (c.z < minZ) continue;
      const n = 2 ** c.z;
      const ix = ((Math.floor(p.x * n) % n) + n) % n;
      const iy = Math.max(0, Math.min(n - 1, Math.floor(p.y * n)));
      if (ix === c.x && iy === c.y) return true;
    }
    return false;
  }
  function uncovered(holesOnly) {
    const cv = map.getCanvas(), r = cv.getBoundingClientRect(), out = [];
    for (const fx of [.15, .5, .85]) for (const fy of [.15, .5, .85]) {
      const ll = map.unproject([r.left + cv.clientWidth * fx, r.top + cv.clientHeight * fy]);
      const p = maplibregl.MercatorCoordinate.fromLngLat(ll);
      if (holesOnly) {
        if (!loadedAt(source, p, 0) && !(source === 'hd' && loadedAt('hdBase', p, 0))) out.push(p);
      } else if (!loadedAt(source, p, minFullZ)) out.push(p);
    }
    return out;
  }
  const state = {centerAt: null, fullAt: null};
  let end = 0, moving = true;
  function check() {
    const now = performance.now();
    if (state.centerAt === null && loadedAt(source, centerPoint, targetZ)) state.centerAt = now;
    if (state.fullAt === null && uncovered(false).length === 0) state.fullAt = now;
  }
  check();
  const poll = setInterval(check, 25);
  const frames = [];
  const onFrame = () => { if (moving) frames.push(performance.now()); };
  window.__tileAborts = 0;
  map.on('render', onFrame);
  window.__lt.length = 0;
  const start = performance.now();
  map.panBy([360, 0], {duration: 1600, easing: t => t, essential: true});
  await wait(700);
  // easeTo cancels the previous pan synchronously, including its moveend.
  map.stop();
  const finalMove = new Promise(r => map.once('moveend', r));
  map.easeTo({center: leg.target, zoom: leg.endZoom, pitch: leg.pitch, bearing: 0,
              duration: 650, easing: t => t, essential: true});
  await Promise.race([finalMove, wait(4000)]);
  if (map.isMoving() || Math.abs(map.getZoom() - leg.endZoom) > .01) throw Error('Incomplete network zoom');
  end = performance.now();
  moving = false;
  // Only measure coverage of the destination, never the previous viewport.
  state.centerAt = state.fullAt = null;
  check();
  while (performance.now() - end < 6500 && (state.centerAt === null || state.fullAt === null)) await wait(25);
  check();
  await wait(60);
  clearInterval(poll);
  map.off('render', onFrame);
  const holes = uncovered(true).length;
  const gaps = frames.slice(1).map((t, i) => t - frames[i]).sort((a, b) => a - b);
  const duration = Math.max(1, end - start);
  const lt = window.__lt.filter(x => x.start >= start && x.start <= performance.now());
  return {
    centerMs: state.centerAt === null ? null : Math.round(state.centerAt - end),
    fullMs: state.fullAt === null ? null : Math.round(state.fullAt - end),
    holes, targetZ, minFullZ, tileAborts: window.__tileAborts,
    over100: gaps.filter(ms => ms > 100).length,
    fps: +(frames.length * 1000 / duration).toFixed(1),
    frameP95: gaps.length ? +gaps[Math.min(gaps.length - 1, Math.ceil(gaps.length * .95) - 1)].toFixed(1) : 0,
    ltCount: lt.length, ltMax: +(Math.max(0, ...lt.map(x => x.dur))).toFixed(1),
    elapsedMs: Math.round(end - start),
    centerCovered: loadedAt(source, centerPoint, targetZ),
    fullUncovered: uncovered(false).length
  };
}
"""


def scenario_network(pw, url, runs, delay=240):
    out = []
    for _ in range(runs):
        mock_assets()
        run = {}
        browser = pw.chromium.launch(channel='msedge', headless=True, args=['--enable-precise-memory-info'])
        for leg in NETWORK_LEGS:
            rec = Recorder()
            layers = {'space': False, 'base': 'satellite', 'satelliteMode': leg['mode'], 'modeVersion': 2,
                      'terrain': leg['terrain'], 'contours': False}
            ctx, page, errors = open_page(
                browser, url, rec, layers=layers,
                options={'graphicsQuality': 'medium', 'startup': 'last'},
                viewport=(1280, 720), extra_init=delay_init(delay))
            wait_ready_idle(page)
            page.evaluate(PREPARE_NETWORK, leg)
            if leg['terrain']:
                page.wait_for_function('terrainActive && demReady', timeout=15000)
            page.wait_for_timeout(250)
            page.evaluate("""() => {
              if (typeof stopWarmup === 'function') stopWarmup();
              if (typeof stopForecast === 'function') stopForecast();
            }""")
            page.wait_for_timeout(80)
            rec.requests.clear()
            page.evaluate("""() => {
              if (typeof resetNetworkState === 'function') resetNetworkState();
              return window.__perfReset ? window.__perfReset() : null;
            }""")
            res = page.evaluate(RUN_NETWORK, leg)
            snap = page.evaluate("() => window.__perfSnapshot ? window.__perfSnapshot() : null")
            res['rasterRequests'] = rec.count(lambda r: r['kind'] == 'raster')
            res['rasterBytes'] = rec.size(lambda r: r['kind'] == 'raster')
            res['demRequests'] = rec.count(lambda r: r['kind'] == 'dem')
            res['demBytes'] = rec.size(lambda r: r['kind'] == 'dem')
            if snap:
                res['reserveBytes'] = snap['cache']['reserveBytes']
                res['hdReserveBytes'] = snap['cache']['hdReserveBytes']
                res['reserveLimitBytes'] = snap['cache']['reserveLimitBytes']
                res['hdReserveLimitBytes'] = snap['cache']['hdReserveLimitBytes']
                ps = snap['prefetch']
                res['prefetchStored'] = ps.get('stored', 0)
                res['prefetchConsumed'] = ps.get('consumed', 0)
                res['prefetchHitRate'] = round(ps['consumed'] / ps['stored'], 3) if ps.get('stored') else None
                res['queue'] = snap['queue']
                res['demStats'] = snap['dem']
                res['networkState'] = snap['network']
            res['errors'] = errors
            run[leg['name']] = res
            ctx.close()
        browser.close()
        out.append(run)
    return out


def make_library(n):
    rows = []
    now = 1766500000000
    for i in range(n):
        base_lng = 39 + (i % 200) * .02
        base_lat = 49 + ((i // 200) % 20) * .02
        kind = 'pin' if i % 5 == 0 else ('circle' if i % 20 == 1 else ('line' if i % 7 == 0 else 'path'))
        if kind == 'pin':
            pts = [[round(base_lng, 5), round(base_lat, 5)]]
        elif kind in ('circle', 'square', 'pentagon'):
            pts = [[round(base_lng, 5), round(base_lat, 5)]]
        else:
            pts = [[round(base_lng + j * .01, 5), round(base_lat + j * .004, 5)] for j in range(20)]
        r = {'id': f'perf-{i:04d}-{i*7919 % 99991}', 'kind': kind, 'pts': pts,
             'name': ('Путь ' if kind in ('path', 'line') else 'Метка ' if kind == 'pin' else 'Фигура ') + str(i + 1),
             'folder': 'Папка ' + str(i % 12), 'note': 'Тестовая заметка ' + str(i),
             'favorite': i % 17 == 0, 'hidden': False, 'deleted': False, 'time': now + i}
        if kind in ('line', 'path'):
            r['color'] = '#a8390b'
        if kind in ('circle', 'square', 'pentagon'):
            r.update({'shape': kind, 'threeD': i % 40 == 1, 'size': 500 + i, 'height': 200, 'base': 0,
                      'baseMode': 'terrain', 'color': '#2563eb'})
        rows.append(r)
    return rows


def summarize(values):
    vals = [v for v in values if isinstance(v, (int, float))]
    if not vals:
        return None
    return {'median': round(statistics.median(vals), 2), 'min': round(min(vals), 2), 'max': round(max(vals), 2),
            'p95': round(sorted(vals)[max(0, math.ceil(len(vals) * .95) - 1)], 2)}


def aggregate(results):
    """Derive flat median/p95 table from scenario outputs."""
    agg = {}
    cold = results.get('cold', [])
    for k in ['ready_ms', 'idle_ms', 'first_raf_ms', 'fcp_ms', 'dcl_ms', 'heap_mb', 'dom_nodes',
              'stars_requests', 'stars_bytes', 'lt_count', 'lt_max', 'lt_sum', 'requests_total']:
        agg['cold.' + k] = summarize([r[k] for r in cold if r.get(k) is not None])
    skyoff = results.get('sky_off', [])
    for k in ['ready_ms', 'idle_ms', 'heap_mb', 'stars_requests', 'stars_bytes']:
        agg['sky_off.' + k] = summarize([r[k] for r in skyoff if r.get(k) is not None])
    steady = results.get('steady', [])
    if steady:
        agg['anim.zoom.p50'] = summarize([r['anim_zoom']['p50'] for r in steady])
        agg['anim.zoom.avg_fps'] = summarize([r['anim_zoom']['avg'] for r in steady])
        agg['anim.rotate.p95'] = summarize([r['anim_rotate']['p95'] for r in steady])
        agg['anim.lt_max'] = summarize([r['anim_lt_max'] for r in steady])
        agg['anim.lt_count'] = summarize([r['anim_lt_count'] for r in steady])
        agg['terrain.idle_ms_sum'] = summarize([sum(z['idle_ms'] for z in r['terrain']['zooms']) for r in steady])
        agg['terrain.lt_max'] = summarize([max(z['lt_max'] for z in r['terrain']['zooms']) for r in steady])
        agg['terrain.dem_requests'] = summarize([r['terrain_dem_requests'] for r in steady])
        agg['terrain.sample_mb'] = summarize([r['terrain']['dem_sample_mb'] for r in steady])
        agg['terrain.cursor_ms'] = summarize([r['terrain']['cursor_ms'] for r in steady])
        agg['terrain.heap_mb'] = summarize([r['terrain_heap_mb'] for r in steady if r.get('terrain_heap_mb')])
        for zl in ['z10', 'z12', 'z14', 'z15', 'z16', 'z14repeat']:
            agg[f'contours.{zl}.total_ms'] = summarize(
                [next((u['total_ms'] for u in r['contours']['updates'] if u['label'] == zl), 0) for r in steady])
            agg[f'contours.{zl}.lt_max'] = summarize(
                [next((u['lt_max'] for u in r['contours']['updates'] if u['label'] == zl), 0) for r in steady])
            agg[f'contours.{zl}.features'] = summarize(
                [next((u['features'] for u in r['contours']['updates'] if u['label'] == zl), 0) for r in steady])
        agg['contours.z14repeat.cached'] = summarize(
            [1 if next((u.get('cached') for u in r['contours']['updates'] if u['label'] == 'z14repeat'), False) else 0 for r in steady])
        agg['contours.dem_requests'] = summarize([r['contours']['dem_requests'] for r in steady])
        agg['contours.dem_repeat'] = summarize([r['contours']['dem_repeat'] for r in steady])
        for k in ['initial_render_ms', 'search_all_ms', 'search_none_ms', 'draw_ms', 'save_ms', 'nodes', 'after_nodes']:
            agg['library.' + k] = summarize([r['library'][k] for r in steady])
    network = results.get('network', [])
    for leg in NETWORK_LEGS:
        name = leg['name']
        for k in ['centerMs', 'fullMs', 'holes', 'tileAborts', 'over100', 'fps', 'frameP95', 'ltCount', 'ltMax', 'elapsedMs',
                  'rasterRequests', 'rasterBytes', 'demRequests', 'demBytes', 'reserveBytes',
                  'hdReserveBytes', 'reserveLimitBytes', 'hdReserveLimitBytes', 'prefetchStored',
                  'prefetchConsumed', 'prefetchHitRate']:
            vals = [r.get(name, {}).get(k) for r in network]
            vals = [v for v in vals if isinstance(v, (int, float))]
            if vals:
                agg[f'network.{name}.{k}'] = summarize(vals)
    return agg


EXTRA_FETCH_INIT = r"""
(() => {
  window.__fetchCount = 0;
  const of = window.fetch;
  window.fetch = function(u, o) {
    const s = String(u && u.url ? u.url : u);
    if (/terrarium|mapterhorn|cop-dem/.test(s)) window.__fetchCount++;
    return of.apply(this, arguments);
  };
})();
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--label', default='run')
    ap.add_argument('--runs', type=int, default=3)
    ap.add_argument('--cold-runs', type=int, default=None)
    ap.add_argument('--out', default='')
    ap.add_argument('--only', default='')
    ap.add_argument('--delay', type=int, default=240, help='network scenario mock latency in ms')
    args = ap.parse_args()
    runs = args.runs
    cold_runs = args.cold_runs or runs
    srv, port = start_server()
    url = f'http://127.0.0.1:{port}/index.html'
    results = {'label': args.label, 'runs': runs, 'cold_runs': cold_runs, 'delay_ms': args.delay}
    with sync_playwright() as pw:
        # Extra fetch counter is installed via init script for contour scenario only.
        global open_page
        orig_open = open_page

        def open_page_counted(*a, **k):
            k['extra_init'] = EXTRA_FETCH_INIT + k.get('extra_init', '')
            return orig_open(*a, **k)

        if not args.only or args.only in ('cold', 'all'):
            print('cold...', flush=True)
            results['cold'] = scenario_cold(pw, url, cold_runs)
        if not args.only or args.only in ('sky', 'all'):
            print('sky_off...', flush=True)
            results['sky_off'] = scenario_sky_off(pw, url, runs)
        if not args.only or args.only in ('steady', 'all'):
            print('steady...', flush=True)
            open_page = open_page_counted
            try:
                results['steady'] = scenario_steady(pw, url, runs)
            finally:
                open_page = orig_open
        if not args.only or args.only in ('network', 'all'):
            print('network...', flush=True)
            results['network'] = scenario_network(pw, url, runs, args.delay)
    srv.shutdown()
    results['summary'] = aggregate(results)
    if args.out:
        out = Path(args.out)
        if not out.is_absolute():
            out = ROOT / out
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding='utf-8')
    print(json.dumps(results['summary'], ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
