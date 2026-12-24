"""Lightweight regression checks for terrain errors, tile-cache LRU and library state."""
import io, json, sys, urllib.parse
from pathlib import Path
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import perf
from playwright.sync_api import sync_playwright


def terrain_flow(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx = browser.new_context(viewport={'width': 960, 'height': 540})
    ctx.add_init_script(perf.seed_script(layers={'space': False, 'base': 'satellite', 'terrain': True, 'contours': False}))
    fail = {'dem': True}

    def handler(route, request):
        u = request.url
        if any(k in u for k in ['terrarium', 'mapterhorn', 'hotosm']):
            if fail['dem']:
                route.fulfill(status=500, body=b'no', headers={'Access-Control-Allow-Origin': '*'})
            else:
                route.fulfill(status=200, body=perf.MOCK_DEM['p256'], content_type='image/png',
                              headers={'Access-Control-Allow-Origin': '*'})
        elif '127.0.0.1' in u:
            route.continue_()
        elif 'eox.at' in u or 'arcgisonline' in u:
            route.fulfill(status=200, body=perf.MOCK_DEM['jpg'], content_type='image/jpeg',
                          headers={'Access-Control-Allow-Origin': '*'})
        else:
            route.abort()

    ctx.route('**/*', handler)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url, wait_until='commit')
    page.wait_for_function('typeof atlasReady !== "undefined"')
    page.evaluate('atlasReady')
    page.evaluate('map.jumpTo({center:[42.45,43.35],zoom:10,pitch:65})')
    page.wait_for_function('demFailed && demIndex === 2 && !terrainActive', timeout=8000)
    state = page.evaluate('({statusHidden:$("status").hidden,pref:preferences.terrain,label:$("terrainStatus").textContent,hasTerrain:!!map.terrain})')
    assert state['statusHidden'] and state['pref'] is True and 'Автоматический повтор через 5 с' in state['label'] and not state['hasTerrain'], state
    fail['dem'] = False
    page.evaluate('window.dispatchEvent(new Event("online"))')
    page.wait_for_function('terrainActive && demReady', timeout=8000)
    state = page.evaluate('({pref:preferences.terrain,label:$("terrainStatus").textContent,hasTerrain:!!map.terrain,statusHidden:$("status").hidden})')
    assert state['pref'] and state['hasTerrain'] and 'Рельеф' in state['label'] and state['statusHidden'], state
    fail['dem'] = True
    page.evaluate("() => { const s = map.getSource('bathy'); if (s) s.setTiles(['bathy://{z}/{x}/{y}']); }")
    page.wait_for_timeout(1200)
    state = page.evaluate('({hidden:$("status").hidden,fail})')
    assert state['hidden'] and not state['fail'], state
    assert not errors, errors
    browser.close()


def cache_and_library(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    rows = perf.make_library(3)
    rows[0]['name'] = 'Створ'
    rec = perf.Recorder()
    ctx, page, errors = perf.open_page(browser, url, rec, layers={'space': False, 'base': 'satellite', 'contours': False},
                                       library=rows)
    perf.wait_ready_idle(page)
    res = page.evaluate("""async () => {
      const db = await tileDB();
      const put = (store, val, key) => new Promise((res, rej) => {
        const tx = db.transaction(store, 'readwrite'); tx.objectStore(store).put(val, key);
        tx.oncomplete = res; tx.onerror = () => rej(tx.error);
      });
      const keys = store => new Promise((res, rej) => {
        const rq = db.transaction(store).objectStore(store).getAllKeys(); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
      });
      const buf = n => new Uint8Array(n).buffer;
      await clearTileCache();
      await put('tiles', buf(40), '1/1/1'); await put('tiles', buf(40), '1/1/2');
      await put('index', {size: 40, at: 1}, '1/1/1'); await put('index', {size: 40, at: 2}, '1/1/2');
      cacheBytes = TILE_LIMIT - 100; cacheIndex.clear();
      cacheIndex.set('1/1/1', {size: 40, at: 1}); cacheIndex.set('1/1/2', {size: 40, at: 2});
      await cachePut('new', buf(80));
      const first = {bytes: cacheBytes, tiles: await keys('tiles'), order: [...cacheIndex.keys()]};
      await cacheGet('1/1/2');
      await cachePut('new2', buf(80));
      const second = {bytes: cacheBytes, tiles: await keys('tiles'), order: [...cacheIndex.keys()]};
      const over = cacheBytes > TILE_LIMIT;
      await clearTileCache();
      const cleared = {bytes: cacheBytes, tiles: await keys('tiles'), index: await keys('index'), ui: $('cacheStatus').textContent};
      // Legacy tiles without index entries (v1 cache): no background rebuild; evict lazily only when full.
      await put('tiles', buf(40), 'legacy/a'); await put('tiles', buf(40), 'legacy/b');
      cacheIndex.clear(); dirtyIndex.clear(); cacheBytes = TILE_LIMIT - 20;
      await cachePut('new-legacy', buf(80));
      const legacy = {bytes: cacheBytes, tiles: await keys('tiles'), index: await keys('index')};
      await clearTileCache();
      return {limit: TILE_LIMIT, first, second, over, cleared, legacy};
    }""")
    assert res['first']['bytes'] <= res['limit'] and 'new' in res['first']['tiles'] and '1/1/2' in res['first']['tiles'], res
    assert 'new' not in res['second']['tiles'] and '1/1/1' not in res['second']['tiles']
    assert '1/1/2' in res['second']['tiles'] and 'new2' in res['second']['tiles'], res
    assert not res['over'] and res['cleared']['bytes'] == 0 and not res['cleared']['tiles'] and not res['cleared']['index'], res
    assert res['legacy']['bytes'] <= res['limit'] and res['legacy']['tiles'] == ['new-legacy']
    assert res['legacy']['index'] == ['new-legacy'], res
    lib = page.evaluate("""async () => {
      const src = map.getSource('draw');
      let sets = 0; const orig = src.setData.bind(src); src.setData = d => { sets++; return orig(d); };
      $('panel').click();
      const line = rows.find(r => r.kind === 'line' || r.kind === 'path');
      selected = line.id; draw();
      const a = {sets, state: map.getFeatureState({source: 'draw', id: line.id})};
      startShapeEdit(line);
      const b = {sets, state: map.getFeatureState({source: 'draw', id: line.id})};
      stopShapeEdit();
      const c = {sets, state: map.getFeatureState({source: 'draw', id: line.id})};
      $('query').value = 'Створ'; $('query').oninput();
      const immediate = $('amount').textContent;
      await new Promise(r => setTimeout(r, 220));
      return {a, b, c, immediate, debounced: $('amount').textContent};
    }""")
    assert lib['a']['sets'] == 0 and lib['a']['state']['selected'] and lib['b']['sets'] == 0 and lib['b']['state']['editing'], lib
    assert lib['c']['sets'] == 0 and not lib['c']['state']['editing'], lib
    assert lib['immediate'] == '3' and lib['debounced'] == '1', lib
    assert not errors, errors
    browser.close()


def contours_flow(pw, url):
    perf.mock_assets()
    low = io.BytesIO()
    Image.new('RGB', (256, 256), (127, 156, 0)).save(low, format='PNG')
    low = low.getvalue()
    mountain = perf.MOCK_DEM['p256']
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx = browser.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
    view = json.dumps({'center': [38.87659160996395, 45.96736991953291], 'zoom': 6.914353055183095, 'pitch': 0.38, 'bearing': 0})
    ctx.add_init_script(perf.seed_script(layers={'space': False, 'base': 'satellite', 'terrain': False, 'contours': True},
                                          options={'startup': 'last'}) +
                        "try{localStorage.geoView=%s}catch{}" % json.dumps(view))

    def handler(route, request):
        u = request.url
        if 'terrarium' in u or 'mapterhorn' in u or 'hotosm' in u:
            parts = urllib.parse.urlparse(u).path.split('/')
            try:
                x, y = int(parts[-2]), int(parts[-1].split('.')[0])
            except ValueError:
                x = y = 0
            body = mountain if (x + y) % 2 == 0 else low
            route.fulfill(status=200, body=body, content_type='image/png', headers={'Access-Control-Allow-Origin': '*'})
        elif 'eox.at' in u or 'arcgisonline' in u:
            route.fulfill(status=200, body=perf.MOCK_DEM['jpg'], content_type='image/jpeg', headers={'Access-Control-Allow-Origin': '*'})
        elif '127.0.0.1' in u:
            route.continue_()
        elif 'openstreetmap.org' in u:
            route.fulfill(status=204, body=b'')
        else:
            route.abort()

    ctx.route('**/*', handler)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url, wait_until='commit')
    page.wait_for_function("document.readyState === 'complete'", timeout=30000)
    page.wait_for_function("typeof contourActive !== 'undefined' && contourActive && contourLastCount > 0", timeout=15000)
    page.wait_for_timeout(800)
    state = page.evaluate("""async () => {
      let parsed = null, parseError = null;
      try { parsed = await (await fetch(contourBlobUrl)).json(); } catch (e) { parseError = e.message; }
      return {fail, statusHidden: $('status').hidden, status: $('status').textContent,
              count: contourLastCount, features: parsed?.features?.length ?? -1, parseError};
    }""")
    assert not state['fail'] and state['statusHidden'], state
    assert state['count'] > 0 and state['features'] == state['count'], state
    assert not errors, errors
    browser.close()


def main():
    perf.mock_assets()
    srv, port = perf.start_server()
    url = f'http://127.0.0.1:{port}/index.html'
    try:
        with sync_playwright() as pw:
            terrain_flow(pw, url)
            cache_and_library(pw, url)
            contours_flow(pw, url)
    finally:
        srv.shutdown()
    print('Robustness regressions OK')


if __name__ == '__main__':
    main()
