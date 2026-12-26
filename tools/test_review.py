"""Regression checks for the GeoLoom 1.0.0 review fixes."""
import io
import json
import sys
import urllib.parse
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import perf
from playwright.sync_api import sync_playwright


def make_pin(pid, name, pos=(40.2, 50.7)):
    return {'id': pid, 'kind': 'pin', 'pts': [list(pos)], 'name': name, 'folder': '', 'note': '',
            'favorite': False, 'hidden': False, 'deleted': False, 'time': 1}


def library_safety(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx = browser.new_context(viewport={'width': 960, 'height': 540})
    ctx.add_init_script(perf.seed_script(layers={'space': False, 'base': 'satellite', 'contours': False}, library=[]))
    ctx.route('**/*', perf.Recorder().handle)
    # Exercise a render between atmosphere.js and sky.js, independent of network timing.
    def early_render(route):
        source = (perf.APP / 'atmosphere.js').read_text(encoding='utf-8')
        probe = "window.earlyCamera = typeof skyCamera; syncAtmosphere();"
        route.fulfill(content_type='application/javascript', body=source + '\n' + probe)

    ctx.route('**/atmosphere.js*', early_render)
    a, b = ctx.new_page(), ctx.new_page()
    errors = []
    for p in (a, b):
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.goto(url, wait_until='domcontentloaded')
        p.wait_for_function('typeof atlasReady !== "undefined"', timeout=30000)
        p.evaluate('atlasReady')
        p.wait_for_function("window.earlyCamera !== undefined")
        assert p.evaluate("window.earlyCamera") == 'function'
    a.evaluate("commit([{...item('pin',[[40.2,50.7]],'A')}])")
    b.wait_for_function("rows.length === 1 && rows[0].name === 'A'")
    b.evaluate("commit([item('pin',[[41,51]],'B'), ...rows])")
    a.wait_for_function("rows.length === 2 && rows.some(r => r.name === 'B')")
    assert a.evaluate('undoStack.length') == 0, 'storage update must discard stale undo'
    a.evaluate("""() => {
      $('search').focus();
      $('search').dispatchEvent(new KeyboardEvent('keydown', {key:'z', code:'KeyZ', ctrlKey:true, bubbles:true, cancelable:true}));
    }""")
    state = a.evaluate("""() => {
      window.dispatchEvent(new KeyboardEvent('keydown', {key:'z', code:'KeyZ', ctrlKey:true, bubbles:true, cancelable:true}));
      const saved = JSON.parse(localStorage.getItem(libKey));
      return {names: rows.map(r => r.name), saved: saved.rows.map(r => r.name)};
    }""")
    assert sorted(state['names']) == ['A', 'B'] and sorted(state['saved']) == ['A', 'B'], state
    write = a.evaluate("""async () => {
      const orig = Storage.prototype.setItem;
      const fail = function(k, v) {
        if (k === libKey) throw new DOMException('quota', 'QuotaExceededError');
        return orig.call(this, k, v);
      };
      const rawBefore = localStorage.getItem(libKey);
      Storage.prototype.setItem = fail;
      const renameOk = await patch(rows.find(r => r.name === 'A'), {name: 'X'});
      const afterFail = {names: rows.map(r => r.name), raw: localStorage.getItem(libKey),
                         storage: $('storage').textContent, toast: $('toast').textContent};
      Storage.prototype.setItem = orig;
      const ok = await patch(rows.find(r => r.name === 'A'), {name: 'A2'});
      const beforeUndo = JSON.stringify(rows.map(r => r.name));
      Storage.prototype.setItem = fail;
      const handled = await undoLast();
      const undoState = {handled, names: rows.map(r => r.name), raw: localStorage.getItem(libKey),
                         toast: $('toast').textContent};
      Storage.prototype.setItem = orig;
      return {renameOk, afterFail, ok, beforeUndo, undoState};
    }""")
    assert not write['renameOk'] and sorted(write['afterFail']['names']) == ['A', 'B'], write
    assert write['afterFail']['storage'] == 'Не сохранено' and 'Ошибка записи' in write['afterFail']['toast'], write
    assert write['ok'] and write['undoState']['handled'] and sorted(write['undoState']['names']) == ['A2', 'B'], write
    assert 'A2' in write['undoState']['raw'] and 'Действие отменено' not in write['undoState']['toast'], write
    imported = a.evaluate("""() => {
      const many = Array.from({length: 2001}, (_, i) => ({
        ...item('pin', [[30 + (i % 90) * 0.2, 50 + (i % 30) * 0.2]], 'Точка ' + i), id: 'p' + i, time: i
      }));
      const path = {...item('path', [[179, 0], [-179, 0]], 'Через антимеридиан'), color: '#123456'};
      const shape = makeShape('circle', true, [40, 50]);
      shape.size = 1200; shape.height = 300; shape.base = -20; shape.baseMode = 'sea';
      const src = [...many, path, shape];
      const restored = parseImport(JSON.parse(JSON.stringify(collection(src))));
      const bad = () => { try { parseImport({type:'Feature', geometry:{type:'Polygon', coordinates:[]},
        properties:{kind:'circle'}}); return 'no error'; } catch (e) { return e.message; } };
      const line = restored.find(r => r.kind === 'path');
      const ring = restored.find(r => r.kind === 'circle');
      const seg = [], pts = [[179, 0], [-179, 0]], labels = [];
      let total = 0;
      for (let i = 1; i < pts.length; i++) { const d = meters(pts[i-1], pts[i]); seg.push(d); total += d; }
      for (const d of divisionsFromSegments(pts, seg, total)) labels.push(d.pos);
      return {count: restored.length, name: line.name, color: line.color, shape: ring && {size: ring.size, base: ring.base},
              labels, bad: bad()};
    }""")
    assert imported['count'] == 2003 and imported['name'] == 'Через антимеридиан' and imported['color'] == '#123456', imported
    assert imported['shape'] == {'size': 1200, 'base': -20}, imported
    assert len(imported['labels']) >= 2 and all(abs(p[0]) > 170 for p in imported['labels']), imported
    assert 'не найден центр фигуры' in imported['bad'], imported
    assert not errors, errors
    browser.close()


def line_divisions(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    base = {'folder': '', 'note': '', 'favorite': False, 'hidden': False, 'deleted': False, 'time': 1}
    rows = [
        {**base, 'id': 'line1', 'kind': 'line', 'pts': [[40, 50], [41, 50]], 'name': 'Линейка'},
        {**base, 'id': 'path1', 'kind': 'path', 'pts': [[41, 51], [42, 52]], 'name': 'Путь', 'time': 2},
        {**base, 'id': 'off', 'kind': 'line', 'pts': [[40, 50], [41, 50]], 'name': 'Без делений',
         'time': 3, 'divisions': False},
    ]
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(),
        layers={'space': False, 'base': 'satellite', 'contours': False, 'terrain': False}, library=rows)
    perf.wait_ready_idle(page)
    res = page.evaluate("""async () => {
      const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const sample = async zoom => {
        map.jumpTo({center: [40.5, 50.5], zoom, pitch: 0, bearing: 0});
        await frame();
        const fs = map.getSource('draw').serialize().data.features;
        const pick = id => ({
          dividers: fs.filter(f => f.properties.id === id && f.properties.role === 'divider').length,
          labels: fs.filter(f => f.properties.id === id && f.properties.role === 'label').map(f => f.properties.label)
        });
        return {line: pick('line1'), path: pick('path1'), off: pick('off')};
      };
      return {z7: await sample(7), z9: await sample(9), z12: await sample(12)};
    }""")
    for zoom in ('z7', 'z9', 'z12'):
        assert res[zoom]['off']['dividers'] == 0 and res[zoom]['off']['labels'] == [], (zoom, res)
    assert res['z7']['line']['labels'][0] == '0 м' and len(res['z7']['line']['labels']) == 3, res
    assert res['z7']['line']['labels'][1] == '50 км' and res['z7']['line']['labels'][2].endswith(' км'), res
    assert res['z7']['path']['labels'][:3] == ['0 м', '50 км', '100 км'] and len(res['z7']['path']['labels']) == 4, res
    assert res['z9']['line']['labels'][0] == '0 м' and res['z9']['line']['labels'][1] == '10 км' and res['z9']['line']['dividers'] == 7, res
    assert res['z12']['line']['dividers'] > res['z9']['line']['dividers'], res
    assert res['z12']['path']['dividers'] > res['z9']['path']['dividers'], res
    assert res['z12']['line']['labels'][0] == '0 м' and res['z12']['line']['labels'][-1] != '0 м', res
    assert not errors, errors
    browser.close()


def terrain_points_visible(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    base = {'folder': '', 'note': '', 'favorite': False, 'hidden': False, 'deleted': False, 'time': 1}
    rows = [
        {**base, 'id': 'path1', 'kind': 'path', 'pts': [[39.74, 47.1], [39.8, 47.1], [39.86, 47.1]],
         'name': 'Путь', 'color': '#ffa626'},
        {**base, 'id': 'pin1', 'kind': 'pin', 'pts': [[39.803, 47.112]], 'name': 'Метка',
         'value': '5', 'color': '#ff00ff', 'time': 2},
    ]
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(),
        layers={'space': False, 'base': 'satellite', 'contours': False, 'terrain': True,
                'weather': {'layers': []}}, library=rows, viewport=(960, 540))
    perf.wait_ready_idle(page)
    page.evaluate("map.jumpTo({center: [39.8, 47.105], zoom: 12.7, pitch: 0, bearing: 0})")

    def settle():
        page.evaluate("""async () => {
          const wait = ms => new Promise(r => setTimeout(r, ms));
          let prev = null, same = 0;
          for (let i = 0; i < 50; i++) {
            await wait(120);
            const p = map.project([39.803, 47.112]);
            const cur = Math.round(p.x * 10) + ',' + Math.round(p.y * 10);
            if (cur === prev) same++; else { same = 0; prev = cur; }
            if (same >= 3) break;
          }
          await wait(700);
        }""")

    settle()
    def locate():
        return page.evaluate("""() => {
          const fs = map.getSource('draw').serialize().data.features;
          const labels = fs.filter(f => f.properties.role === 'label').map(f => ({
            label: f.properties.label, p: map.project(f.geometry.coordinates)
          })).filter(o => o.p.x > 120 && o.p.x < 760 && o.p.y > 80 && o.p.y < 420);
          const pin = map.project([39.803, 47.112]);
          return {pin: {x: pin.x, y: pin.y}, label: labels[0] || null,
                  rendered: map.queryRenderedFeatures({layers: ['path-labels']}).length, terrain: !!map.terrain};
        }""")

    pos = locate()
    assert pos['terrain'] and pos['label'] and pos['rendered'] >= 1, pos

    def sample(shot, coords):
        im = Image.open(io.BytesIO(shot)).convert('RGB')
        px = im.load()

        def count(x0, y0, x1, y1, pred):
            return sum(1 for y in range(max(0, y0), min(im.height, y1))
                       for x in range(max(0, x0), min(im.width, x1)) if pred(*px[x, y]))

        pin_x, pin_y = round(coords['pin']['x']), round(coords['pin']['y'])
        label_x, label_y = round(coords['label']['p']['x']), round(coords['label']['p']['y'])
        magenta = count(pin_x - 12, pin_y - 12, pin_x + 13, pin_y + 13,
                        lambda r, g, b: r > 170 and b > 170 and g < 130)
        white = count(label_x - 24, label_y - 24, label_x + 25, label_y - 5,
                      lambda r, g, b: min(r, g, b) > 170)
        return magenta, white

    magenta, white = sample(page.screenshot(), pos)
    assert magenta >= 20 and white >= 12, (magenta, white, pos)
    page.evaluate("preferences.terrain = false; syncTerrain()")
    settle()
    pos = locate()
    assert not pos['terrain'], pos
    magenta, white = sample(page.screenshot(), pos)
    assert magenta >= 20 and white >= 12, (magenta, white, pos)
    assert not errors, errors
    browser.close()


def theme_sky_cache_weather(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    rows = [{'id': 'line1', 'kind': 'line', 'pts': [[40, 50], [40.5, 50.5]], 'name': 'Линия', 'folder': '', 'note': '',
             'favorite': False, 'hidden': False, 'deleted': False, 'time': 1, 'color': '#ff0000'}]
    rec = perf.Recorder()
    ctx, page, errors = perf.open_page(browser, url, rec,
        layers={'space': False, 'base': 'satellite', 'contours': False, 'terrain': False}, library=rows)
    perf.wait_ready_idle(page)
    res = page.evaluate("""async () => {
      const paintBefore = map.getPaintProperty('path', 'line-color');
      syncTheme();
      const paintAfter = map.getPaintProperty('path', 'line-color');
      const hiddenBefore = {hidden: skyCanvas.hidden, display: getComputedStyle(skyCanvas).display};
      preferences.space = true; syncSpace();
      const start = performance.now();
      while (performance.now() - start < 5000 && !(skyReady && !skyCovered)) await new Promise(r => setTimeout(r, 50));
      const sky = {spaceOn, skyReady, skyCovered, display: getComputedStyle(skyCanvas).display};
      preferences.space = false; syncSpace();
      await clearTileCache();
      const puts = [];
      for (let i = 0; i < 8; i++) puts.push(cachePut('race/' + i, new Uint8Array(1000).buffer));
      await Promise.allSettled([...puts, clearTileCache()]);
      await cacheQueue;
      const db = await tileDB();
      const keys = await new Promise((resolve, reject) => {
        const rq = db.transaction('tiles').objectStore('tiles').getAllKeys();
        rq.onsuccess = () => resolve(rq.result); rq.onerror = () => reject(rq.error);
      });
      const now = Date.now(), anchor = floor6h(now), latest = stampFromMs(anchor);
      weatherHistoryCache.set('ifs025', [latest]);
      const w = {model: 'ifs025', step: '72', run: latest};
      const frames = timelineFrames(w), idx = timelineFrameIndex(w, frames);
      const weather = {sel: frames[idx], expected: stampFromMs(anchor + 72 * 3600000), count: frames.length};
      const waitStart = performance.now();
      while (!citiesData.features.length && performance.now() - waitStart < 10000) await new Promise(r => setTimeout(r, 50));
      const search = {
        typo: findPlaces('Масква')[0]?.properties.title,
        layout: findPlaces('Vjcrdf')[0]?.properties.title,
        spaced: findPlaces('Санкт Питербург')[0]?.properties.title
      };
      return {paintBefore, paintAfter, hiddenBefore, sky, keys, bytes: cacheBytes, weather, search};
    }""")
    assert isinstance(res['paintBefore'], list) and res['paintAfter'] == res['paintBefore'], res
    assert res['hiddenBefore']['hidden'] and res['hiddenBefore']['display'] == 'none', res
    assert res['sky']['spaceOn'] and res['sky']['skyReady'] and not res['sky']['skyCovered'], res
    assert res['sky']['display'] != 'none', res
    assert res['keys'] == [] and res['bytes'] == 0, res
    assert res['weather']['sel']['step'] == '72' and res['weather']['sel']['stamp'] == res['weather']['expected'], res
    assert res['search'] == {'typo': 'Москва', 'layout': 'Москва', 'spaced': 'Санкт-Петербург'}, res
    assert not errors, errors
    browser.close()


def dry_water_and_worker(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    rec = perf.Recorder()
    ctx, page, errors = perf.open_page(browser, url, rec,
        layers={'space': False, 'base': 'satellite', 'contours': False, 'terrain': True})
    page.evaluate('atlasReady')
    page.evaluate("map.jumpTo({center:[40,50],zoom:10,pitch:0,bearing:0})")
    page.wait_for_function("terrainActive && demReady", timeout=15000)
    perf.wait_ready_idle(page)
    # Late DEM and imagery uploads can render after the first idle event.
    # Continuous water animation must fail this bounded quiet-period check.
    page.evaluate("""() => {
      window.lastMapRender = performance.now();
      map.on('render', () => { window.lastMapRender = performance.now(); });
    }""")
    page.wait_for_function('map.loaded() && performance.now() - window.lastMapRender > 1200',
                           timeout=15000)
    info = page.evaluate("""async () => {
      let renders = 0;
      const onRender = () => renders++;
      map.on('render', onRender);
      await new Promise(r => setTimeout(r, 2000));
      map.off('render', onRender);
      activeWeather.set('temp2m', {
        grid:{ni:4,nj:3,lat1:90,rowStep:-90,lon1:0,lonStep:90},
        values:new Float32Array(12).fill(280), token:2
      });
      const tile = await weatherCompute({id:'temp2m',tile:[1,0,0]}, () => null);
      activeWeather.delete('temp2m');
      return {renders, layer: !!map.getLayer('water-surface'), bytes: tile?.size || 0};
    }""")
    assert info['layer'] and info['renders'] <= 2, info
    assert info['bytes'] > 0, info
    assert not errors, errors
    browser.close()


def main():
    perf.mock_assets()
    srv, port = perf.start_server()
    url = f'http://127.0.0.1:{port}/index.html'
    try:
        with sync_playwright() as pw:
            library_safety(pw, url)
            line_divisions(pw, url)
            terrain_points_visible(pw, url)
            theme_sky_cache_weather(pw, url)
            dry_water_and_worker(pw, url)
    finally:
        srv.shutdown()
    print('Review regressions OK')


if __name__ == '__main__':
    main()
