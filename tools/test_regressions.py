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
    page.goto(url, wait_until='domcontentloaded')
    page.wait_for_function('typeof atlasReady !== "undefined"')
    page.evaluate('atlasReady')
    page.evaluate('map.jumpTo({center:[42.45,43.35],zoom:10,pitch:65})')
    page.wait_for_function('demFailed && demIndex === 2 && !terrainActive', timeout=8000)
    state = page.evaluate('({statusHidden:$("status").hidden,pref:preferences.terrain,label:$("terrainStatus").textContent,hasTerrain:!!map.terrain})')
    assert state['statusHidden'] and state['pref'] is True and 'Автоматический повтор через 5 с' in state['label'] and not state['hasTerrain'], state
    fail['dem'] = False
    page.evaluate('window.dispatchEvent(new Event("online"))')
    page.wait_for_function('terrainActive && demReady', timeout=8000)
    state = page.evaluate('({pref:preferences.terrain,label:$("terrainStatus").textContent,hasTerrain:!!map.terrain,water:!!map.getLayer("water-surface"),statusHidden:$("status").hidden})')
    assert state['pref'] and state['hasTerrain'] and state['water'] and 'Рельеф' in state['label'] and state['statusHidden'], state
    fail['dem'] = True
    state = page.evaluate('({bathyLayer:!!map.getLayer("bathy"),bathySource:!!map.getSource("bathy")})')
    assert not state['bathyLayer'] and not state['bathySource'], state
    page.wait_for_timeout(400)
    state = page.evaluate('({hidden:$("status").hidden,fail})')
    assert state['hidden'] and not state['fail'], state
    assert not errors, errors
    browser.close()


def horizon_look(pw, url):
    """Rotating the eye on steep terrain must update the globe as well as the sky."""
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(),
        layers={'base': 'satellite', 'terrain': True, 'space': False})
    page.evaluate('atlasReady')
    for z in (15, 15.5, 16):
        page.evaluate("""z => {
          clearSkyLook();
          map.jumpTo({center:[42.45,43.35], zoom:z, pitch:85, bearing:0});
        }""", z)
        page.wait_for_function("terrainActive && demReady && map.isSourceLoaded('heightmap')")
        result = page.evaluate("""async () => {
          const eye = Array.from(map.transform.cameraPosition);
          const drift = () => Math.hypot(...eye.map((v,i)=>v-map.transform.cameraPosition[i]))*6371008.8;
          const send = (type,x,y) => canvas.dispatchEvent(new PointerEvent(type,{
            pointerId:9, button:0, buttons:type==='pointerup'?0:1, ctrlKey:true,
            clientX:640+x, clientY:360+y, bubbles:true, cancelable:true
          }));
          send('pointerdown',0,0);
          const turns=[];
          for(const x of [40,80,-80]){
            send('pointermove',x,13);
            await new Promise(requestAnimationFrame);
            turns.push({bearing:map.getBearing(), yaw:look.yaw, drift:drift(), sky:!!skyLook});
          }
          send('pointerup',-80,13);
          await new Promise(requestAnimationFrame);
          const released = !look && !!skyLook && drift()<.1;
          send('pointerdown',-80,13);
          send('pointermove',-80,-10);
          send('pointerup',-80,-10);
          return {turns,released,back:!look && !skyLook && map.getPitch()<85 && !canvas.style.transform};
        }""")
        for turn, yaw in zip(result['turns'], (-15.2, -30.4, 30.4)):
            assert abs(turn['yaw'] - yaw) < .01 and abs(turn['bearing'] - yaw) < .2, (z, result)
            assert turn['sky'] and turn['drift'] < .1, (z, result)
        assert result['released'] and result['back'], (z, result)
    assert not errors, errors
    browser.close()


def sky_look_seam(pw, url):
    """Virtual sky must continue the native pitch limit and reach the zenith exactly."""
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(),
        layers={'base': 'satellite', 'terrain': False, 'space': False, 'contours': False},
        options={'graphicsQuality': 'medium', 'startup': 'last'}, viewport=(1280, 720))
    page.evaluate('atlasReady')
    result = page.evaluate("""async () => {
      const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
      const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
      const frameDiff=(a,b)=>Math.max(dist(a.F,b.F),dist(a.R,b.R),dist(a.U,b.U));
      map.jumpTo({center:[40.65626,46.5447],zoom:6.4,pitch:84,bearing:0});
      await new Promise(r=>requestAnimationFrame(r));
      const cx=innerWidth/2,cy=innerHeight/2;
      const send=(type,dy)=>canvas.dispatchEvent(new PointerEvent(type,{
        pointerId:9,button:0,buttons:type==='pointerup'?0:1,ctrlKey:true,
        clientX:cx,clientY:cy+dy,bubbles:true,cancelable:true}));
      send('pointerdown',0);
      send('pointermove',8);flushCameraInput();
      await new Promise(r=>requestAnimationFrame(r));
      const mouseDown=look.angle;
      send('pointermove',-8);flushCameraInput();
      await new Promise(r=>requestAnimationFrame(r));
      const mouseUp=look.angle;
      send('pointerup',-8);clearSkyLook();
      map.jumpTo({center:[40.65626,46.5447],zoom:6.4,pitch:84,bearing:0});
      await new Promise(r=>requestAnimationFrame(r));
      const reverse={mouseDown,mouseUp};
      send('pointerdown',0);
      const step=async angle=>{
        send('pointermove',(angle-84)/.38);
        flushCameraInput();
        await new Promise(r=>requestAnimationFrame(r));
      };
      await step(85.0001);
      const seam=frameDiff(skyCamera(),nativeSkyCamera());
      await step(180);
      await new Promise(r=>setTimeout(r,360));flushCameraInput();
      const eye=Array.from(map.transform.cameraPosition),len=Math.hypot(...eye);
      const zenith=1-dot(skyCamera().F,eye.map(v=>v/len));
      await step(274.9999);
      await new Promise(r=>setTimeout(r,360));flushCameraInput();
      const mirror=frameDiff(skyCamera(),nativeSkyCamera());
      send('pointerup',0);clearSkyLook();
      return {seam,zenith,mirror,sky:!!skyLook,reverse};
    }""")
    assert result['reverse']['mouseDown'] > 84 and result['reverse']['mouseUp'] < 84, result
    assert result['seam'] < 1e-4 and result['zenith'] < 1e-9 and result['mirror'] < 1e-4, result
    assert not result['sky']
    assert not errors, errors
    browser.close()


def satellite_osm_overlay(pw, url):
    """OSM water and place labels must stay above satellite and paper overlays."""
    browser = pw.chromium.launch(channel='msedge', headless=True)
    layers = {
        'space': False, 'terrain': False, 'contours': False,
        'base': 'satellite', 'satelliteMode': 'sentinel', 'osmTheme': 'light',
        'osmEnabled': True, 'city': True, 'line': True, 'water': True,
        'showRivers': True, 'showLakes': True, 'mapterhorn-imagery': True,
    }
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(), layers=layers,
        options={'airQuality': 0}, viewport=(1280, 720))
    page.evaluate('atlasReady')
    page.evaluate("map.jumpTo({center:[40.2,43.75],zoom:11.2,pitch:0,bearing:0})")
    page.wait_for_function("map.getLayer('mapterhorn-imagery') && osmLayers.length > 0", timeout=8000)
    state = page.evaluate("""() => {
      const order = map.getLayersOrder();
      const ids = g => osmLayers.filter(l => l.group === g).map(l => l.id);
      const lakes = ids('showLakes'), rivers = ids('showRivers'), city = ids('city');
      return {
        style: osmStyle, order, lakes, rivers, city, satellite: !!map.getLayer('satellite'),
        visible: [...lakes, ...rivers, ...city].every(id => map.getLayoutProperty(id, 'visibility') === 'visible'),
        lakeFill: lakes.length ? map.getPaintProperty(lakes[0], 'fill-color') : null,
        riverColor: rivers.length ? map.getPaintProperty(rivers[0], 'line-color') : null,
        cityText: city.length ? map.getPaintProperty(city[0], 'text-color') : null,
        cityHalo: city.length ? map.getPaintProperty(city[0], 'text-halo-color') : null,
        indexes: {
          sat: order.indexOf('satellite'), overlay: order.indexOf('mapterhorn-imagery'), lake: order.indexOf(lakes[0]),
          river: order.indexOf(rivers[0]), neLakes: order.indexOf('lakes'), neRivers: order.indexOf('rivers'),
          borders: order.indexOf('borders'), city: order.indexOf(city[0]), cities: order.indexOf('cities')
        }
      };
    }""")
    assert state['style'].startswith('satellite'), state
    assert not state['satellite'], state
    assert len(state['lakes']) == 1 and len(state['rivers']) == 2 and len(state['city']) == 1, state
    assert state['visible'], state
    assert state['lakeFill'] == '#aad4e5' and state['riverColor'] == '#84bdd7', state
    assert state['cityText'] == '#fff' and state['cityHalo'] == '#17232f', state
    ix = state['indexes']
    assert -1 < ix['overlay'] < ix['neLakes'] < ix['neRivers'] < ix['river'] < ix['lake'] < ix['borders'], state
    assert ix['borders'] < ix['city'] < ix['cities'], state
    # A translucent overlay no longer covers the base, so Sentinel returns below it.
    page.evaluate("preferences.paperOpacity={...(preferences.paperOpacity||{}),'mapterhorn-imagery':50}; applyLayers()")
    page.wait_for_function("map.getLayer('satellite') && map.getLayer('mapterhorn-imagery')", timeout=5000)
    order = page.evaluate("map.getLayersOrder()")
    assert -1 < order.index('satellite') < order.index('mapterhorn-imagery'), order
    page.evaluate("preferences.paperOpacity={...(preferences.paperOpacity||{}),'mapterhorn-imagery':100}; applyLayers()")
    page.wait_for_function("!map.getLayer('satellite')", timeout=5000)
    page.evaluate("$('water').click()")
    hidden = page.evaluate("""() => osmLayers.filter(l => ['showLakes','showRivers'].includes(l.group))
        .every(l => map.getLayoutProperty(l.id, 'visibility') === 'none')""")
    assert hidden
    page.evaluate("$('water').click()")
    page.evaluate("$('osmOverlay').click()")
    off = page.evaluate("({n: osmLayers.length, groups: osmLayers.map(l => l.group).sort(), source: !!map.getSource('osm')})")
    assert off == {'n': 5, 'groups': ['lakeLabels', 'riverLabels', 'showLakes', 'showRivers', 'showRivers'], 'source': True}, off
    labels = page.evaluate("(() => osmLayers.filter(l => l.group === 'lakeLabels' || l.group === 'riverLabels').every(l => map.getLayoutProperty(l.id, 'visibility') === 'visible'))()")
    assert labels, 'water labels must stay visible without OSM overlay'
    page.evaluate("$('osmOverlay').click()")
    page.evaluate("$('osm').click()")
    page.wait_for_function("preferences.base === 'osm' && osmLayers.length > 0")
    street = page.evaluate("""() => {
      const ids = g => osmLayers.filter(l => l.group === g).map(l => l.id);
      const lakes = ids('showLakes'), rivers = ids('showRivers'), city = ids('city');
      return {
        baseLayers: ids('base').length, lakes: lakes.length, rivers: rivers.length, city: city.length,
        visible: [...lakes, ...rivers, ...city].every(id => map.getLayoutProperty(id, 'visibility') === 'visible'),
        lakeFill: lakes.length ? map.getPaintProperty(lakes[0], 'fill-color') : null,
        riverColor: rivers.length ? map.getPaintProperty(rivers[0], 'line-color') : null,
        cityText: city.length ? map.getPaintProperty(city[0], 'text-color') : null,
        neRivers: map.getLayoutProperty('rivers', 'visibility'),
        neLakes: map.getLayoutProperty('lakes', 'visibility'),
        citiesMax: map.getLayer('cities').maxzoom
      };
    }""")
    assert street['baseLayers'] == 2 and street['lakes'] == 1 and street['rivers'] == 2 and street['city'] == 1, street
    assert street['visible'], street
    assert street['lakeFill'] == '#aad4e5' and street['riverColor'] == '#84bdd7', street
    assert street['cityText'] == '#293440', street
    assert street['neRivers'] == street['neLakes'] == 'none' and street['citiesMax'] == 7, street
    assert not errors, errors
    browser.close()


def terrain_distance_labels_visible(pw, url):
    """Distance labels and map points must stay visible over 3D terrain."""
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    base = {'folder': '', 'note': '', 'favorite': False, 'hidden': False, 'deleted': False, 'time': 1}
    rows = [
        {**base, 'id': 'path1', 'kind': 'path', 'pts': [[39.74, 47.095], [39.8, 47.095], [39.86, 47.095]],
         'name': 'Путь', 'color': '#ffa626', 'opacity': 100, 'divisions': True},
        {**base, 'id': 'line1', 'kind': 'line', 'pts': [[39.74, 47.115], [39.86, 47.115]],
         'name': 'Линейка', 'color': '#00ffff', 'opacity': 100, 'divisions': True, 'time': 2},
        {**base, 'id': 'pin1', 'kind': 'pin', 'pts': [[39.803, 47.105]],
         'name': 'Метка', 'value': '5', 'color': '#ff00ff', 'time': 3},
    ]
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(),
        layers={'space': False, 'base': 'satellite', 'contours': False, 'terrain': True, 'weather': {'layers': []}},
        library=rows, options={'airQuality': 0}, viewport=(960, 540))
    perf.wait_ready_idle(page)
    page.evaluate("map.jumpTo({center: [39.8, 47.105], zoom: 12.7, pitch: 0, bearing: 0})")

    def settle():
        page.wait_for_timeout(500)
        page.wait_for_function("map.loaded()", timeout=20000)
        page.evaluate("map.triggerRepaint()")
        page.wait_for_timeout(700)

    def sample():
        state = page.evaluate("""() => {
          const fs=map.getSource('draw').serialize().data.features;
          const labels=fs.filter(f=>f.properties.role==='label').map(f=>{
            const p=map.project(f.geometry.coordinates);
            return {id:f.properties.id,label:f.properties.label,x:p.x,y:p.y};
          }).filter(o=>o.x>60&&o.x<900&&o.y>70&&o.y<470);
          const p=map.project([39.803,47.105]);
          return {labels,pin:[p.x,p.y],terrain:!!map.terrain};
        }""")
        im = Image.open(io.BytesIO(page.screenshot())).convert('RGB')

        def around(x, y, rx, ry, pred):
            return sum(1 for yy in range(max(0, y - ry), min(im.height, y + ry + 1))
                       for xx in range(max(0, x - rx), min(im.width, x + rx + 1)) if pred(*im.getpixel((xx, yy))))

        count = {}
        for rid in ('path1', 'line1'):
            count[rid] = sum(1 for o in state['labels'] if o['id'] == rid and
                around(round(o['x']), round(o['y']), 34, 26,
                       lambda r, g, b: min(r, g, b) > 170) > 20)
        px, py = round(state['pin'][0]), round(state['pin'][1])
        count['pin'] = around(px, py, 12, 12, lambda r, g, b: r > 170 and b > 170 and g < 130)
        count['terrain'] = state['terrain']
        return count

    settle()
    on = sample()
    assert on['terrain'] and on['path1'] >= 2 and on['line1'] >= 1 and on['pin'] >= 20, on
    page.evaluate("preferences.terrain=false; syncTerrain()")
    settle()
    off = sample()
    assert not off['terrain'] and off['path1'] >= 2 and off['line1'] >= 1 and off['pin'] >= 20, off
    assert not errors, errors
    browser.close()
    print('terrain distance labels OK', flush=True)


def globe_backside_occlusion(pw, url):
    """Personal points on the far side of the globe must be occluded, not drawn through."""
    browser = pw.chromium.launch(channel='msedge', headless=True)
    row = {
        'id': 'pin-far', 'kind': 'pin', 'pts': [[40.0, 55.0]], 'name': 'Дальняя точка',
        'folder': '', 'note': '', 'favorite': False, 'hidden': False, 'deleted': False,
        'time': 1766500000000, 'color': '#ff00ff', 'opacity': 100,
    }
    layers = {'base': 'satellite', 'satelliteMode': 'sentinel', 'space': False, 'terrain': False,
              'contours': False, 'city': False, 'line': False, 'water': False,
              'mine': True, 'osmEnabled': False}
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(), library=[row], layers=layers,
        options={'airQuality': 0, 'startup': 'last'}, viewport=(1280, 720))
    page.evaluate('atlasReady')
    page.evaluate("map.jumpTo({center:[-150,0],zoom:1.8,pitch:0,bearing:0})")
    page.wait_for_timeout(700)
    far = page.screenshot()
    far_pixels = sum(1 for r, g, b in Image.open(io.BytesIO(far)).convert('RGB').getdata()
                     if r > 180 and b > 180 and g < 90)
    assert far_pixels == 0, far_pixels
    page.evaluate("map.jumpTo({center:[40,55],zoom:1.8,pitch:0,bearing:0})")
    page.wait_for_timeout(700)
    near = page.screenshot()
    near_pixels = sum(1 for r, g, b in Image.open(io.BytesIO(near)).convert('RGB').getdata()
                      if r > 180 and b > 180 and g < 90)
    assert near_pixels > 20, near_pixels
    assert not errors, errors
    browser.close()


def virtual_look_atmosphere(pw, url, zoom=11):
    """Atmosphere must not paint over higher terrain in the upward look mode."""
    browser = pw.chromium.launch(channel='msedge', headless=True)
    layers = {'base': 'satellite', 'satelliteMode': 'sentinel', 'space': True, 'terrain': True,
              'contours': False, 'city': False, 'line': False, 'water': False,
              'mine': True, 'osmEnabled': False, 'oceanSurface': False, 'cloudMode': 'off'}
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(), layers=layers,
        options={'airQuality': '2', 'startup': 'last', 'visibilityKm': '50', 'graphicsQuality': 'low'},
        viewport=(960, 540))
    page.evaluate('atlasReady')
    page.evaluate("zoom=>map.jumpTo({center:[40.2,43.75],zoom,pitch:85,bearing:0})",zoom)
    page.wait_for_function("terrainActive && demReady && map.terrain && map.terrain._fboDepthTexture", timeout=30000)
    page.wait_for_timeout(1200)
    page.evaluate("map.triggerRepaint()")
    page.wait_for_timeout(600)
    state = page.evaluate("""() => {
      clearSkyLook();
      const el=document.querySelector('#map'),box=el.getBoundingClientRect();
      const mx=box.left+box.width/2,my=box.top+box.height/2;
      const ev=(type,y,buttons)=>el.dispatchEvent(new PointerEvent(type,{
        pointerId:9,button:0,buttons,ctrlKey:true,clientX:mx,clientY:y,bubbles:true,cancelable:true}));
      ev('pointerdown',my,1);ev('pointermove',my+45,1);flushCameraInput();ev('pointerup',my+45,0);
      return {sky:!!skyLook,viewEl:skyLook?.viewEl,shift:lookShiftPx(),
        clip:document.getElementById('air').style.clipPath,terrain:terrainActive};
    }""")
    assert state['sky'] and state['terrain'] and 8 < state['viewEl'] < 16, state
    assert state['shift'] and state['shift'] > 100, state
    page.wait_for_timeout(700)
    clip = page.evaluate("document.getElementById('air').style.clipPath")
    assert not clip and page.evaluate("lookOffset>100 && !map.getCanvas().style.transform && Math.abs(map.transform.centerOffset.y-lookOffset)<1"), clip
    png = page.screenshot()
    im = Image.open(io.BytesIO(png)).convert('RGB')
    bottom = list(im.crop((0, 400, 960, 530)).getdata())
    terrain = sum(1 for r, g, b in bottom if g > r and g > b * .85)
    assert terrain > 15000, terrain
    top = list(im.crop((100, 60, 860, 240)).getdata())
    blue = sum(1 for r, g, b in top if b > r + 40 and b > 150)
    if zoom==11:
        assert blue > 50000, blue
    else:
        # The steep nearby mock ridge reaches above the former canvas edge.
        assert sum(g>r and g>b*.85 for r,g,b in top)>25000
    assert page.evaluate("()=>{clearSkyLook();return !lookOffset && !map.transform.centerOffset.y}")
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
    page.goto(url, wait_until='domcontentloaded')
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
    race = page.evaluate("""async () => {
      const old = contourBlobUrl;
      map.jumpTo({center:[39.4,46.2],zoom:7.4,pitch:0,bearing:0});
      const t0 = Date.now();
      while (Date.now() - t0 < 12000 && contourBlobUrl === old) await new Promise(r => setTimeout(r, 100));
      const changed = contourBlobUrl !== old;
      const readable = changed ? await fetch(old).then(r => r.ok).catch(() => false) : false;
      return {changed, readable};
    }""")
    assert race['changed'] and race['readable'], race
    page.wait_for_timeout(600)
    state = page.evaluate("({fail,hidden:$('status').hidden})")
    assert not state['fail'] and state['hidden'], state
    assert not errors, errors
    browser.close()


def contour_settings_flow(pw, url):
    """Contour layer details: width, density and color apply live and persist."""
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(), library=[],
        layers={'space': False, 'terrain': False, 'contours': True, 'base': 'osm'},
        options={'graphicsQuality': 'low', 'startup': 'don'}, viewport=(1100, 680))
    page.evaluate('atlasReady')
    page.set_default_timeout(10000)
    page.evaluate("map.jumpTo({center:[40.2,50.7],zoom:7.5,pitch:0,bearing:0})")
    page.wait_for_function('contourActive && contourLastCount > 0', timeout=20000)
    page.click('#layersBtn')
    assert page.locator('#resetLayers').count() == 0 and page.locator('#sourcesBtn').is_visible()
    row = page.locator('.lui-qrow[data-layer="contours"]')
    if not row.is_visible():
        page.locator('.lui-qgroup[data-qgroup="vector"] > summary').click()
    row.locator('[data-quick-settings]').click()
    assert page.locator('#layerDetails').evaluate('el=>el.open') and page.locator('#contourOptions').is_visible()
    initial = page.evaluate("""() => ({width:$('contourThickness').value,label:$('contourThicknessValue').textContent,
      density:$('contourDensity').value,color:$('contourColor').value.toLowerCase(),
      colorPaint:map.getPaintProperty('contours','line-color')})""")
    assert initial['width'] == '1' and initial['label'].startswith('1,0') and initial['density'] == 'normal', initial
    assert initial['colorPaint'] == initial['color'] in ('#e0b070', '#8b5a2b'), initial
    page.locator('#contourThickness').evaluate("""el => {
      el.value='2.5';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}""")
    width = page.evaluate("""() => ({pref:preferences.contoursWidth,
      saved:JSON.parse(localStorage['geo.layers']).contoursWidth,label:$('contourThicknessValue').textContent,
      paint:JSON.stringify(map.getPaintProperty('contours','line-width'))})""")
    assert width['pref'] == 2.5 and width['saved'] == 2.5 and width['label'].startswith('2,5'), width
    assert '4.25' in width['paint'] and '2.5' in width['paint'], width
    page.locator('#contourColor').evaluate("""el => {
      el.value='#00ff00';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));}""")
    color = page.evaluate("({pref:preferences.contoursColor,saved:JSON.parse(localStorage['geo.layers']).contoursColor,paint:map.getPaintProperty('contours','line-color')})")
    assert color == {'pref': '#00ff00', 'saved': '#00ff00', 'paint': '#00ff00'}, color
    old = page.evaluate('({blob:contourBlobUrl,key:contourLastKey,count:contourLastCount})')
    page.locator('#contourDensity').select_option('high')
    page.wait_for_function(f"preferences.contoursDensity==='high' && contourLastKey!=={old['key']!r} && contourLastCount>0", timeout=20000)
    dense = page.evaluate("({pref:preferences.contoursDensity,saved:JSON.parse(localStorage['geo.layers']).contoursDensity,key:contourLastKey,blob:contourBlobUrl})")
    assert dense['pref'] == 'high' and dense['saved'] == 'high' and dense['key'].split('|')[1] == '100', dense
    assert dense['blob'] != old['blob']
    page.click('#closeDetails')
    page.evaluate("layerDetails('contours')")
    reopen = page.evaluate("({width:$('contourThickness').value,density:$('contourDensity').value,color:$('contourColor').value.toLowerCase()})")
    assert reopen == {'width': '2.5', 'density': 'high', 'color': '#00ff00'}, reopen
    page.click('#closeDetails')
    assert page.locator('#resetLayers').count() == 0
    assert not errors, errors
    ctx.close()
    browser.close()
    print('contour settings OK', flush=True)


def logging_flow(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx = browser.new_context(viewport={'width': 960, 'height': 540}, device_scale_factor=1)
    ctx.add_init_script(perf.seed_script(layers={'space': False, 'base': 'satellite', 'terrain': False, 'contours': False}))
    ctx.add_init_script("window.__geoLoomHostQueue=[{level:'info',message:'QA early host',data:{early:true}}];")
    rec = perf.Recorder()
    ctx.route('**/*', rec.handle)
    page = ctx.new_page()
    page.goto(url, wait_until='domcontentloaded')
    page.wait_for_function("document.readyState === 'complete' && typeof openLogs === 'function' && typeof logFlushNow === 'function'", timeout=30000)
    perf.wait_ready_idle(page)
    page.evaluate("void map.easeTo({bearing:45,duration:2400,essential:true})")
    page.wait_for_function("""logEntries.some(e=>e.category==='performance' &&
        e.data.movingFrames>1 && e.data.fps>0 && e.data.p95Ms!==null)""", timeout=10000)
    page.wait_for_function("""logEntries.some(e=>e.category==='performance' &&
        e.data.phase==='покой' && e.data.fps===0)""", timeout=15000)
    samples = page.evaluate("logEntries.filter(e=>e.category==='performance').map(e=>e.data)")
    assert len(samples) >= 2 and all('network' in s and 'sources' in s for s in samples), samples
    page.evaluate("() => clearLogs()")
    page.evaluate("""() => {
      document.querySelectorAll('#menubar>button')[3].click();
      [...$('commands').children].find(b => b.textContent === 'Журнал событий…').click();
    }""")
    assert page.evaluate("$('logsDialog').open")
    page.evaluate("""async () => {
      console.log('QA console log');
      console.debug('QA console debug');
      console.info('QA console info');
      console.warn('QA console warn', new Error('QA warning detail'));
      console.error('QA console error');
      setTimeout(() => { throw new Error('QA uncaught error'); }, 0);
      setTimeout(() => { Promise.reject(new Error('QA rejection')); }, 0);
      logEvent('info', 'test', 'QA big data', {big: 'x'.repeat(10000)});
      window.__geoLoomHostLog('warn', 'QA host warn', {n: 2});
      const img = new Image(); img.src = '/missing-qa-log.png'; document.body.append(img);
      $('north').click();
      const fs = $('fontSize'); fs.value = '15'; fs.dispatchEvent(new Event('change', {bubbles: true}));
      await commit([...rows, item('pin', [[40.2, 50.7]], 'QA log object')]);
      await undoLast();
      map.fire('moveend');
      map.fire('idle');
      logEvent('info', 'live', 'QA live event');
    }""")
    page.evaluate("setTimeout(() => { throw new Error('QA log capture'); }, 0)")
    page.wait_for_function("$('status').textContent.includes('QA log capture')", timeout=5000)
    page.wait_for_timeout(200)
    page.evaluate("void map.fire('error', {error: new SyntaxError('QA map JSON'), sourceId: 'contours'})")
    page.wait_for_function("$('status').textContent.includes('QA map JSON')", timeout=5000)
    page.evaluate("void map.fire('error', {error: new Error('QA osm tile'), sourceId: 'osm'})")
    page.evaluate("fetch('/missing-qa-network.json').catch(() => {})")
    page.wait_for_timeout(300)
    page.evaluate("__geoLoomNetFlush()")
    assert 'QA log capture' in page.evaluate("$('logsText').value")
    assert 'QA live event' in page.evaluate("$('logsText').value")
    page.evaluate("""() => {
      $('logsLevel').value = 'error'; $('logsLevel').dispatchEvent(new Event('change', {bubbles: true}));
    }""")
    errors_only = page.evaluate("$('logsText').value")
    assert 'QA uncaught error' in errors_only and 'QA console log' not in errors_only, errors_only[:500]
    page.evaluate("""() => {
      $('logsLevel').value = 'all'; $('logsLevel').dispatchEvent(new Event('change', {bubbles: true}));
      $('logsCategory').value = 'host'; $('logsCategory').dispatchEvent(new Event('change', {bubbles: true}));
    }""")
    host_only = page.evaluate("$('logsText').value")
    assert 'QA host warn' in host_only and 'QA live event' not in host_only, host_only[:500]
    page.evaluate("""() => {
      $('logsCategory').value = 'all'; $('logsCategory').dispatchEvent(new Event('change', {bubbles: true}));
      $('logsSearch').value = 'QA live'; $('logsSearch').dispatchEvent(new Event('input', {bubbles: true}));
    }""")
    page.wait_for_timeout(300)
    searched = page.evaluate("$('logsText').value")
    assert 'QA live event' in searched and 'QA console log' not in searched, searched[:500]
    page.evaluate("""() => {
      $('logsSearch').value = ''; $('logsSearch').dispatchEvent(new Event('input', {bubbles: true}));
    }""")
    page.wait_for_timeout(300)
    state = page.evaluate("""async () => {
      await logFlushNow();
      const db = await logOpenDB();
      const rows = await new Promise((resolve, reject) => {
        const rq = db.transaction(LOG_STORE).objectStore(LOG_STORE).openCursor(null, 'prev');
        const out = []; rq.onsuccess = () => { const c = rq.result; if (!c || out.length >= 300) { resolve(out); return; } out.push(c.value); c.continue(); };
        rq.onerror = () => reject(rq.error);
      });
      const find = part => logEntries.find(e => e.message.includes(part));
      const js = find('QA log capture') || find('QA uncaught error');
      const mapErr = find('QA map JSON');
      const tile = logEntries.find(e => e.category === 'network' && e.message.includes('OpenStreetMap')) || logEntries.find(e => e.message.includes('QA osm tile'));
      const warn = logEntries.find(e => e.category === 'console' && e.message.includes('QA console warn'));
      const consoleLog = logEntries.find(e => e.category === 'console' && e.message.includes('QA console log'));
      const click = logEntries.find(e => e.category === 'ui' && e.data?.target?.id === 'north');
      const change = logEntries.find(e => e.category === 'ui' && e.data?.target?.id === 'fontSize');
      const lib = logEntries.find(e => e.category === 'library' && e.message.includes('сохранены'));
      const undo = logEntries.find(e => e.category === 'library' && e.message.includes('отменено'));
      const move = logEntries.find(e => e.category === 'map' && e.message.includes('завершено'));
      const big = find('QA big data');
      const host = logEntries.find(e => e.category === 'host' && e.message.includes('QA host warn'));
      const net = logEntries.find(e => e.category === 'network' && e.message.includes('HTTP 404'));
      const agg = logEntries.find(e => e.category === 'network' && e.message.startsWith('Сеть:'));
      const resource = logEntries.find(e => e.category === 'network' && e.message.includes('missing-qa-log.png'));
      const jsonl = logsJsonl(logEntries).trim().split('\\n').map(l => JSON.parse(l));
      return {
        open: $('logsDialog').open, text: $('logsText').value, info: $('logsInfo').textContent, count: $('logsCount').textContent,
        js: js && {level: js.level, cat: js.category, stack: !!js.stack, view: !!js.ctx?.view},
        map: mapErr && {level: mapErr.level, source: mapErr.data?.sourceId, name: mapErr.data?.errorName, stack: !!mapErr.stack},
        tile: tile && {level: tile.level, cat: tile.category, source: tile.data?.sourceId || 'network', stack: !!tile.stack},
        warn: warn && {level: warn.level, stack: !!warn.stack}, consoleLog: consoleLog && consoleLog.level,
        click: click && click.data?.target?.id, change: change && (change.data?.value?.value ?? change.data?.value), lib: !!lib, undo: !!undo, move: !!move,
        big: !!(big && typeof big.data?.big === 'string' && big.data.big.length <= 500), host: !!host, net: !!net, agg: agg && agg.data?.requests > 0,
        resource: !!resource, dbRows: rows.length, dbHasLive: rows.some(e => e.message.includes('QA live event')),
        jsonlOk: jsonl.length === logEntries.length && jsonl.every(e => e.seq && e.level && e.category && e.message),
        legacy: localStorage.getItem('geo.logs.v1'), iconv: true
      };
    }""")
    assert state['open'] and 'QA log capture' in state['text'], state
    assert state['js'] and state['js']['level'] == 'error' and state['js']['stack'] and state['js']['view'], state
    assert state['map'] and state['map']['level'] == 'error' and state['map']['source'] == 'contours' and state['map']['name'] == 'SyntaxError' and state['map']['stack'], state
    assert state['tile'] and state['tile']['stack'], state
    assert state['warn'] and state['warn']['level'] == 'warn' and state['warn']['stack'], state
    assert state['consoleLog'] == 'info' and state['click'] == 'north' and state['change'] == '15', state
    assert state['lib'] and state['undo'] and state['move'], state
    assert state['big'] and state['host'] and state['net'] and state['agg'] and state['resource'], state
    assert state['dbRows'] >= 10 and state['dbHasLive'] and state['jsonlOk'] and state['legacy'] is None, state
    assert page.evaluate("logEntries.filter(e => e.message.includes('QA console log')).length") == 1
    page.evaluate("$('logsDialog').close()")
    page.evaluate("() => logFlushNow()")
    page.reload(wait_until='domcontentloaded')
    page.wait_for_function("document.readyState === 'complete' && typeof logEvent === 'function'", timeout=30000)
    page.wait_for_function("logEntries.some(e => e.message.includes('QA live event'))", timeout=5000)
    persisted = page.evaluate("({live: logEntries.some(e => e.message.includes('QA live event')), early: logEntries.some(e => e.message === 'QA early host' && e.category === 'host'), sessions: new Set(logEntries.map(e => e.session)).size})")
    assert persisted['live'] and persisted['early'] and persisted['sessions'] >= 2, persisted
    page.evaluate("() => openLogs()")
    assert not page.evaluate("$('logsText').value.startsWith('Журнал пуст.')")
    page.evaluate("() => clearLogs()")
    cleared = page.evaluate("""async () => {
      const db = await logOpenDB();
      const count = await new Promise((resolve, reject) => { const rq = db.transaction(LOG_STORE).objectStore(LOG_STORE).count(); rq.onsuccess = () => resolve(rq.result); rq.onerror = () => reject(rq.error); });
      return {len: logEntries.length, count, text: logsText(), fallback: localStorage.getItem('geo.logs.v2'), legacy: localStorage.getItem('geo.logs.v1'), countUi: $('logsCount').textContent};
    }""")
    assert cleared['len'] == 0 and cleared['count'] == 0 and cleared['text'] == 'Журнал пуст.' and cleared['fallback'] is None and cleared['legacy'] is None, cleared
    browser.close()


def update_flow(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx = browser.new_context(viewport={'width': 960, 'height': 540}, device_scale_factor=1)
    ctx.add_init_script(perf.seed_script(layers={'space': False, 'base': 'satellite', 'terrain': False, 'contours': False}))
    ctx.add_init_script("window.__geoLoomAppInfo={version:'1.0.3',fullVersion:'1.0.3+test',revision:'test',repo:'mtul-design/GeoLoom',host:true,canInstall:true};")
    rec = perf.Recorder()
    api = {'tag': 'v9.9.9', 'status': 200, 'calls': 0}

    def handler(route, request):
        if 'api.github.com/repos/mtul-design/GeoLoom/releases/latest' in request.url:
            api['calls'] += 1
            if api['status'] != 200:
                route.fulfill(status=api['status'], content_type='application/json', headers={'Access-Control-Allow-Origin': '*'},
                              body=json.dumps({'message': 'API rate limit exceeded'}))
                return
            tag = api['tag']
            version = tag.lstrip('v')
            base = f'https://github.com/mtul-design/GeoLoom/releases/download/{tag}/'
            body = json.dumps({
                'tag_name': tag, 'name': 'GeoLoom ' + version, 'html_url': f'https://github.com/mtul-design/GeoLoom/releases/tag/{tag}',
                'published_at': '2026-12-25T12:00:00Z', 'body': 'Новая версия: исправления и журнал событий.',
                'assets': [
                    {'name': f'GeoLoom-Setup-{version}.exe', 'size': 1000, 'browser_download_url': base + f'GeoLoom-Setup-{version}.exe'},
                    {'name': f'GeoLoom-Setup-{version}.sha256', 'size': 80, 'browser_download_url': base + f'GeoLoom-Setup-{version}.sha256'}
                ]
            })
            route.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=body)
        else:
            rec.handle(route, request)

    ctx.route('**/*', handler)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url, wait_until='domcontentloaded')
    page.wait_for_function("typeof updateState !== 'undefined' && updateState.status === 'available'", timeout=30000)
    page.evaluate("() => openSettings()")
    state = page.evaluate("""() => ({
      status: updateState.status, latest: updateState.latest && updateState.latest.version, calls: 0,
      version: $('appVersion').textContent, info: $('appVersionMeta').textContent,
      updateText: $('updateStatus').textContent, panelHidden: $('updatePanel').hidden,
      notes: $('updateNotes').textContent, href: $('updateReleaseLink').href,
      installDisabled: $('updateInstall').disabled, label: updateAboutLabel()
    })""")
    assert api['calls'] == 1 and state['status'] == 'available' and state['latest'] == '9.9.9', (api, state)
    assert state['version'] == '1.0.3' and '1.0.3+test' in state['info'] and '9.9.9' in state['updateText'], state
    assert not state['panelHidden'] and 'исправления' in state['notes'] and state['href'].endswith('/releases/tag/v9.9.9'), state
    assert not state['installDisabled'] and '1.0.3' in state['label'] and '9.9.9' in state['label'], state
    page.evaluate("""() => {
      window.chrome = {webview: {postMessage: m => { window.__posted = m; }}};
      $('updateInstall').click();
    }""")
    posted = page.evaluate("({posted: window.__posted, status: updateState.status, text: $('updateStatus').textContent})")
    assert posted['posted']['type'] == 'updateInstall' and posted['posted']['version'] == '9.9.9', posted
    assert posted['posted']['installerUrl'].startswith('https://github.com/mtul-design/GeoLoom/releases/download/v9.9.9/'), posted
    assert posted['status'] == 'downloading' and 'Скачивание' in posted['text'], posted
    page.evaluate("window.__geoLoomUpdateState({state:'error',message:'SHA-256 не совпадает'})")
    err_state = page.evaluate("({status: updateState.status, text: $('logsText').textContent})")
    assert err_state['status'] == 'error' and 'SHA-256' in page.evaluate("$('updateStatus').textContent"), err_state
    page.evaluate("() => checkForUpdates(true)")
    page.wait_for_function("updateState.status === 'available'", timeout=15000)
    assert api['calls'] == 2
    api['tag'] = 'v1.0.3'
    page.evaluate("() => checkForUpdates(true)")
    page.wait_for_function("updateState.status === 'current'", timeout=15000)
    cur = page.evaluate("({status: updateState.status, text: $('updateStatus').textContent, panelHidden: $('updatePanel').hidden, logs: logEntries.filter(e => e.category === 'update').length})")
    assert cur['status'] == 'current' and 'последняя версия' in cur['text'] and cur['panelHidden'] and cur['logs'] >= 3, cur
    api['status'] = 403
    page.evaluate("() => checkForUpdates(true)")
    page.wait_for_function("updateState.status === 'error'", timeout=15000)
    err2 = page.evaluate("({status: updateState.status, text: $('updateStatus').textContent, disabled: $('updateCheck').disabled})")
    assert err2['status'] == 'error' and 'лимит' in err2['text'] and not err2['disabled'], err2
    assert not errors, errors
    browser.close()


def places_catalog():
    data = json.loads((perf.APP / 'data/places.json').read_text(encoding='utf-8'))
    features = data['features']
    kinds = {f['properties']['kind'] for f in features}
    titles = {f['properties']['title'] for f in features}
    assert {'city', 'water', 'relief', 'land'} <= kinds and len(features) > 100000, (len(features), kinds)
    assert 'Москва' in titles and 'Волга' in titles and any('Байкал' in t for t in titles), list(titles)[:10]
    ranks = {f['properties']['rank'] for f in features}
    assert ranks and min(ranks) == 0 and max(ranks) <= 9, ranks


def ring_lod_flow(pw, url):
    """Quantized raster LOD rings, motion coarsening and bordered tile prefetch."""
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(),
        layers={'base': 'satellite', 'terrain': False, 'space': False, 'contours': False, 'satelliteMode': 'sentinel'},
        options={'graphicsQuality': 'high', 'startup': 'don', 'detailFactor': '0'}, viewport=(960, 540))
    page.evaluate('atlasReady')
    page.evaluate("map.jumpTo({center:[37.6,55.75],zoom:12.3,pitch:70,bearing:0})")
    lods = page.evaluate("""() => {
      const p = (rho, h = .423, c = 1) => Math.round(viewLod(14.05, rho * c, h * c, c));
      const f = (rho, h = 1, c = 1) => Math.round(viewLod(11, rho * c, h * c, c));
      return {
        centre: p(.906),
        mid: p(1.5),
        horizon: p(4),
        nadir: p(0),
        flatCentre: f(.05),
        flatEdge: f(.5),
        topNear: Math.round(viewLod(17, .03, 1, 1)),
        topEdge: Math.round(viewLod(17, .3, 1, 1))
      };
    }""")
    assert lods == {'centre': 15, 'mid': 13, 'horizon': 11, 'nadir': 11, 'flatCentre': 11, 'flatEdge': 11, 'topNear': 16, 'topEdge': 16}, lods
    page.evaluate("map.fire('movestart')")
    assert page.evaluate('ringMoving && Math.round(viewLod(14.05,.906,.423,1))') == 15
    page.evaluate("map.fire('moveend')")
    page.wait_for_function('!ringMoving')
    page.wait_for_function('reserve.size > 0', timeout=10000)
    page.evaluate("setSatelliteMode('esri')")
    # Visible transfers now populate the reserve before the old layer retires.
    page.wait_for_function("map.getSource('hd') && hdReserve.size > 0 && !map.getSource('satellite')", timeout=10000)
    assert page.evaluate("!!map.getSource('hdBase')")
    hd = page.evaluate("({tiles: map.getSource('hd').tiles, hd: hdReserve.size, sat: !!map.getSource('satellite')})")
    assert hd['tiles'] == ['hd://{z}/{x}/{y}'] and hd['hd'] > 0 and not hd['sat'], hd
    page.evaluate("setSatelliteMode('sentinel')")
    page.wait_for_function("map.getSource('satellite') && !map.getSource('hd')")
    assert page.evaluate("!map.getSource('hdBase')")
    during = page.evaluate("() => { setSatelliteMode('esri'); return {sat: !!map.getSource('satellite'), hd: !!map.getSource('hd')}; }")
    assert during == {'sat': True, 'hd': True}, during
    page.wait_for_function("!map.getSource('satellite') && map.getSource('hd')", timeout=10000)
    page.evaluate("() => { setSatelliteMode('both'); reserveClear('hd'); map.jumpTo({center:[37.6,55.75],zoom:8.25,pitch:0,bearing:0}); }")
    page.wait_for_function("cameraAltitude() > 100000 && cameraAltitude() <= 130000 && map.getSource('satellite') && !map.getSource('hd')", timeout=10000)
    page.wait_for_function('hdReserve.size > 0', timeout=10000)
    pre = page.evaluate("({hd: !!map.getSource('hd'), n: hdReserve.size, alt: Math.round(cameraAltitude())})")
    assert not pre['hd'] and pre['n'] > 0 and 100000 < pre['alt'] <= 130000, pre
    assert not errors, errors
    browser.close()


def ocean_and_place_height_flow(pw, url):
    """View-menu ocean surface toggle and right-click elevation line below coordinates."""
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(), library=[],
        layers={'space': False, 'terrain': False, 'contours': False}, viewport=(1100, 680))
    page.evaluate('atlasReady')
    page.set_default_timeout(8000)
    page.locator('#menubar > button').nth(2).click()
    assert page.locator('#viewScene').is_visible()
    ocean = page.locator('#viewScene [data-scene="ocean"]')
    assert ocean.count() == 1 and ocean.is_checked()
    assert page.locator('#viewScene label:has([data-scene="ocean"])').inner_text().strip() == 'Поверхность океана'
    ocean.click()
    off = page.evaluate("""() => ({pref:preferences.oceanSurface,
      saved:JSON.parse(localStorage['geo.layers']).oceanSurface,
      checked:[...document.querySelectorAll('[data-scene="ocean"]')].map(e=>e.checked),
      layer:!!map.getLayer('water-surface'), sync:typeof syncOceanSurface})""")
    assert off == {'pref': False, 'saved': False, 'checked': [False, False], 'layer': True, 'sync': 'function'}, off
    page.evaluate('map.triggerRepaint(); syncOceanSurface()')
    ocean.click()
    assert page.evaluate("preferences.oceanSurface===true && [...document.querySelectorAll('[data-scene=\"ocean\"]')].every(e=>e.checked)")
    page.evaluate('preferences.oceanSurface=false; applyLayers()')
    assert page.evaluate("[...document.querySelectorAll('[data-scene=\"ocean\"]')].every(e=>!e.checked)")
    page.evaluate('preferences.oceanSurface=true; applyLayers()')
    page.locator('#viewScene [data-scene-action="reset"]').click()
    assert page.evaluate('''preferences.oceanSurface===false && preferences.terrain===true &&
        preferences.space===true && preferences.cloudMode==='local' &&
        [...document.querySelectorAll('[data-scene="ocean"]')].every(e=>!e.checked)''')
    page.keyboard.press('Escape')
    page.evaluate("map.jumpTo({center:[40.2,50.7],zoom:9,pitch:0,bearing:0})")
    page.wait_for_timeout(250)
    page.mouse.click(550, 340, button='right')
    page.locator('#places').wait_for(state='visible')
    layout = page.evaluate("""() => {
      const c=document.getElementById('placeCoords').getBoundingClientRect();
      const h=document.getElementById('placeHeight'),hr=h.getBoundingClientRect();
      const first=document.querySelector('#places button').getBoundingClientRect();
      return {coords:document.getElementById('placeCoords').textContent,height:h.textContent,
        order:c.top<hr.top&&hr.bottom<=first.top+1,inside:hr.left>=c.left&&hr.right<=c.right+1};
    }""")
    assert layout['coords'] and layout['height'].startswith('высота') and layout['order'] and layout['inside'], layout
    page.wait_for_function("document.getElementById('placeHeight').textContent.includes(' м')", timeout=8000)
    assert any(ch.isdigit() for ch in page.locator('#placeHeight').inner_text())
    page.mouse.click(600, 360, button='right')
    page.wait_for_function("document.getElementById('placeHeight').textContent.includes(' м')", timeout=8000)
    assert page.locator('#places').is_visible()
    page.keyboard.press('Escape')
    assert page.locator('#places').is_hidden()
    assert not errors, errors
    ctx.close()
    browser.close()
    print('ocean surface toggle and place height OK', flush=True)


def smooth_pan_flow(pw, url):
    """LMB drag panning freezes reference elevation, then settles smoothly; other controls stay live."""
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(), library=[],
        layers={'space': False, 'terrain': True, 'contours': False},
        options={'graphicsQuality': 'low', 'startup': 'don'}, viewport=(1100, 680))
    page.evaluate('atlasReady')
    page.evaluate("map.jumpTo({center:[40.2,50.7],zoom:16,pitch:65,bearing:0})")
    page.wait_for_function('terrainActive && map.terrain', timeout=12000)
    page.wait_for_timeout(900)
    page.evaluate("""() => {
      // Test screen anchoring in free air. Clearance must take precedence
      // when the synthetic ridge intrudes (covered by test_camera_plane).
      manualHeight=2400;map.transform.setElevation(manualHeight);
      window.__panMoves=[]; window.__panStart=null;
      map.once('movestart',()=>{window.__panStart=map.unproject(new maplibregl.Point(550,340)).wrap().toArray()});
      map.on('move',()=>{const p=map.project(maplibregl.LngLat.convert(window.__panStart));
        window.__panMoves.push([map.transform.elevation,p.y,map.getZoom()])});
    }""")
    page.mouse.move(550, 340)
    page.mouse.down()
    for i in range(1, 41):
        page.mouse.move(550 + i*5, 340, steps=1)
        page.wait_for_timeout(16)
    during = page.evaluate("""(() => { const m=window.__panMoves; return {n:m.length,
      el:[Math.min(...m.map(x=>x[0])),Math.max(...m.map(x=>x[0]))],
      y:[Math.min(...m.map(x=>x[1])),Math.max(...m.map(x=>x[1]))],
      zoom:m.map(x=>x[2])}; })()""")
    assert during['n'] > 25 and during['el'][1] - during['el'][0] < .01, during
    assert during['y'][1] - during['y'][0] < .25, during
    assert max(during['zoom']) - min(during['zoom']) < 1e-6, during
    page.mouse.up()
    page.wait_for_function('!map.isMoving() && !panSettle && panElevation === null', timeout=8000)
    settled = page.evaluate('({el:map.transform.elevation,floor:globeElevation(map.transform)})')
    assert abs(settled['el'] - settled['floor']) < .5, settled
    page.mouse.move(550, 300)
    page.mouse.wheel(0, 300)
    page.wait_for_function('map.getZoom()<15.95 && Math.abs(map.transform.elevation-globeElevation(map.transform))<.5 && !map.isMoving()', timeout=8000)
    zoomed = page.evaluate('map.getZoom()')
    assert zoomed < 15.95, zoomed
    page.mouse.move(550, 340)
    page.mouse.down(button='middle')
    page.mouse.move(610, 330, steps=5)
    page.mouse.up(button='middle')
    page.wait_for_timeout(500)
    orb = page.evaluate("({bearing:map.getBearing(),pitch:map.getPitch(),el:map.transform.elevation,floor:globeElevation(map.transform),pan:panElevation,settle:panSettle})")
    assert abs(orb['bearing']) > .5 and abs(orb['pitch'] - 65) > .5, orb
    assert orb['pan'] is None and orb['settle'] is None and abs(orb['el'] - orb['floor']) < 1, orb
    assert not errors, errors
    ctx.close()
    browser.close()
    print('smooth LMB panning OK', flush=True)


def layers_dock_flow(pw, url):
    """Layers panel drops below the toggle, which hides while open and returns on close."""
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(browser, url, perf.Recorder(), library=[],
        layers={'space': False, 'terrain': False, 'contours': False}, viewport=(1100, 680))
    page.evaluate('atlasReady')
    page.wait_for_timeout(500)
    closed = page.evaluate("""() => { const b=$('layersBtn'),r=b.getBoundingClientRect();
      return {hidden:b.hidden,layerHidden:$('layers').hidden,rect:[r.left,r.top,r.right,r.bottom]}; }""")
    assert not closed['hidden'] and closed['layerHidden'], closed
    page.click('#layersBtn')
    opened = page.evaluate("""() => { const b=$('layersBtn'),p=$('layers').getBoundingClientRect(),d=$('dock').getBoundingClientRect();
      return {btnHidden:b.hidden,btnDisplay:getComputedStyle(b).display,panel:[p.left,p.top,p.right,p.bottom],
        dockBottom:d.bottom,visible:!$('layers').hidden,open:$('dock').classList.contains('layers-open')}; }""")
    assert opened['btnHidden'] and opened['btnDisplay'] == 'none' and opened['visible'] and opened['open'], opened
    assert abs(opened['panel'][3] - (opened['dockBottom'] + 6)) <= 1.5 and opened['panel'][3] <= 680, opened
    page.click('#hideLayers')
    restored = page.evaluate("""() => { const b=$('layersBtn'),r=b.getBoundingClientRect();
      return {hidden:b.hidden,display:getComputedStyle(b).display,layerHidden:$('layers').hidden,
        rect:[r.left,r.top,r.right,r.bottom],open:$('dock').classList.contains('layers-open')}; }""")
    assert not restored['hidden'] and restored['display'] != 'none' and restored['layerHidden'] and not restored['open'], restored
    assert max(abs(a - b) for a, b in zip(closed['rect'], restored['rect'])) < .5, (closed, restored)
    page.click('#layersBtn')
    assert page.locator('#layersBtn').is_hidden() and page.locator('#layers').is_visible()
    page.mouse.click(20, 300)
    assert page.locator('#layersBtn').is_visible() and page.locator('#layers').is_hidden()
    assert not errors, errors
    ctx.close()
    browser.close()
    print('layers dock placement OK', flush=True)


def layer_hierarchy_flow(pw, url):
    """Built-in layers share one numeric hierarchy; user layers stay above."""
    browser = pw.chromium.launch(channel='msedge', headless=True)
    layers = {
        'space': True, 'terrain': True, 'contours': True,
        'base': 'satellite', 'satelliteMode': 'sentinel', 'osmTheme': 'light',
        'osmEnabled': True, 'city': True, 'line': True, 'water': True,
        'showRivers': True, 'showLakes': True,
        'worldcover': True, 'night': True, 'mapterhorn-imagery': True,
        'paperOpacity': {'mapterhorn-imagery': 50},
    }
    ctx = browser.new_context(viewport={'width': 1280, 'height': 720})
    ctx.add_init_script(perf.seed_script(layers=layers))

    def handler(route, request):
        u = request.url
        if '127.0.0.1' in u or u.startswith('file:'):
            route.continue_()
        elif 'vector.openstreetmap.org' in u:
            route.fulfill(status=204, body=b'', headers={'Access-Control-Allow-Origin': '*'})
        elif any(k in u for k in ('terrarium', 'mapterhorn', 'hotosm', 'cop-dem',
                                  'eox.at', 'arcgisonline', 'nakarte', 'wikimapia',
                                  'terrascope', 'worldcover')):
            route.fulfill(status=200, body=perf.MOCK_DEM['p256'], content_type='image/png',
                          headers={'Access-Control-Allow-Origin': '*'})
        else:
            route.fulfill(status=204, body=b'', headers={'Access-Control-Allow-Origin': '*'})

    ctx.route('**/*', handler)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url, wait_until='domcontentloaded')
    page.wait_for_function('typeof atlasReady !== "undefined"')
    page.evaluate('atlasReady')
    page.evaluate("map.jumpTo({center:[40,50],zoom:8,pitch:0,bearing:0})")
    expected_layers = ['satellite', 'water-surface',
                       'night', 'worldcover', 'mapterhorn-imagery', 'sunlight', 'contours', 'lakes', 'rivers',
                       'borders', 'cities', 'air-volume', 'editor-scene']
    page.wait_for_function(
        "ids => ids.every(id => map.getLayer(id)) && osmLayers.length > 0",
        arg=expected_layers, timeout=10000)
    state = page.evaluate("""() => {
      const order = map.getLayersOrder();
      const ids = g => osmLayers.filter(l => l.group === g).map(l => l.id);
      const fixed = ['sea','land','overview','satellite','hd','water-surface',
        'night','worldcover','mapterhorn-imagery','sunlight','ecmwf-temp2m','contours','lakes','rivers','borders','cities',
        'air-volume','editor-scene'];
      const priorities = Object.fromEntries(fixed.map(id => {
        const p = layerPriority(id); return [id, p === Infinity ? 'inf' : p];
      }));
      return {
        order, priorities,
        osm: {
          lake: ids('showLakes')[0], river: ids('showRivers')[0], riverFill: ids('showRivers')[1], building: ids('buildings')[0],
          roads: ids('roads'), rail: ids('rail')[0], city: ids('city')[0], names: ids('names')[0]
        },
        osmPriorities: osmLayers.map(l => [l.group, layerPriority(l.id)]),
      };
    }""")
    pr = state['priorities']
    assert all(pr[id] == 1 for id in ('sea', 'land', 'overview', 'satellite', 'hd')), pr
    assert pr['water-surface'] == 2 and pr['sunlight'] == 8 and pr['air-volume'] == 16 and pr['editor-scene'] == 'inf', pr
    assert all(3 <= pr[id] <= 15 for id in ('night', 'worldcover', 'mapterhorn-imagery', 'ecmwf-temp2m', 'contours', 'lakes', 'rivers', 'borders', 'cities')), pr
    order = state['order']

    def ix(layer_id):
        assert layer_id in order, (layer_id, order)
        return order.index(layer_id)

    osm = state['osm']
    assert osm['lake'] and osm['river'] and osm['building'] and len(osm['roads']) == 2 and osm['rail'] and osm['city'] and osm['names'], osm
    op = dict(state['osmPriorities'])
    assert op['showLakes'] == pr['lakes'] and op['showRivers'] == pr['rivers'], (op, pr)
    assert pr['borders'] < op['buildings'] == op['roads'] == op['rail'] < op['city'] == op['names'] < pr['cities'], (op, pr)
    ground_sequence = [
        'overview', 'satellite', 'night', 'worldcover', 'mapterhorn-imagery', 'sunlight',
        'contours', 'lakes', 'rivers', osm['river'], osm['riverFill'], osm['lake'], 'borders',
        osm['building'], osm['roads'][0], osm['roads'][1], osm['rail'],
    ]
    live_sequence = ['water-surface', osm['city'], osm['names'], 'cities', 'air-volume', 'editor-scene']
    positions = [ix(id) for id in ground_sequence + live_sequence]
    assert positions == sorted(positions) and len(set(positions)) == len(positions), (ground_sequence, live_sequence, positions, order)
    assert max(ix(id) for id in ground_sequence) < min(ix(id) for id in live_sequence), order
    assert order[-1] == 'editor-scene', order

    def check_drape_order():
        return page.evaluate("""async () => {
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          map.triggerRepaint();
          await new Promise(r => map.once('render', r));
          const drape = new Set(['background','fill','line','raster','hillshade','color-relief']);
          const order = map.getLayersOrder();
          const isGround = id => drape.has(map.getLayer(id)?.type);
          let live = false;
          const bad = [];
          for (const id of order) {
            if (!isGround(id)) live = true;
            else if (live) bad.push(id);
          }
          for (const group of [order.filter(isGround), order.filter(id => !isGround(id))]) {
            for (let i = 1; i < group.length; i++) {
              const a = layerPriority(group[i - 1]), b = layerPriority(group[i]);
              if (a !== Infinity && b < a) bad.push([group[i - 1], group[i]]);
            }
          }
          return {bad, stacks: map.painter?.renderToTexture?._stacks?.length ?? null, order};
        }""")
    drape = check_drape_order()
    assert not drape['bad'] and drape['stacks'] == 1, drape

    # Forbidden layers are gone from the catalog and the project.
    removed = page.evaluate("""() => ({
      providers: ['ggc250','topo1000','wikimapia','esriTopo'].filter(id => Object.hasOwn(providers, id)),
      inputs: ['ggc250','topo1000','wikimapia','esriTopo'].filter(id => !!document.getElementById(id)),
    })""")
    assert removed == {'providers': [], 'inputs': []}, removed

    # A weather layer moved to top must return to its band under vectors and user objects.
    weather = page.evaluate("""async () => {
      preferences.weather = {model:'ifs025', step:'6', run:'', layers:{temp2m:true}};
      historyExpiry.set('ifs025', Date.now() + 60000);
      weatherAdded.set('temp2m', {key:'ifs025|6|test'});
      activeWeather.set('temp2m', {run:{stamp:'20261227000000'}});
      map.addLayer({id:'ecmwf-temp2m', type:'raster', source:'overview'}, layerBefore('ecmwf-temp2m'));
      map.moveLayer('ecmwf-temp2m');
      const moved = map.getLayersOrder();
      const topBefore = moved[moved.length - 1] === 'ecmwf-temp2m';
      const before = layerBefore('ecmwf-temp2m');
      syncWeather();
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const order = map.getLayersOrder();
      return {
        topBefore, before, order,
        priority: layerPriority('ecmwf-temp2m'),
        index: Object.fromEntries(order.map((id, i) => [id, i]))
      };
    }""")
    assert weather['topBefore'] and weather['before'] == 'contours', weather
    assert 3 <= weather['priority'] <= 15, weather
    wix = weather['index']
    assert wix['worldcover'] < wix['sunlight'] < wix['ecmwf-temp2m'] < wix['contours'] < wix['lakes'], weather['order']
    assert wix['ecmwf-temp2m'] < wix['water-surface'] < wix['cities'] < wix['air-volume'] < wix['editor-scene'], weather['order']
    drape = check_drape_order()
    assert not drape['bad'] and drape['stacks'] == 1, drape

    # Esri base fallback stays under overview and above the base layer.
    esri = page.evaluate("""async () => {
      setSatelliteMode('esri');
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const order = map.getLayersOrder();
      return {
        hd: !!map.getLayer('hd'), base: !!map.getLayer('hdBase'), order,
        index: Object.fromEntries(order.map((id, i) => [id, i]))
      };
    }""")
    assert esri['hd'] and esri['base'], esri
    eix = esri['index']
    assert eix['hdBase'] < eix['overview'] < eix['hd'] < eix['mapterhorn-imagery'], esri['order']
    assert eix['mapterhorn-imagery'] < eix['water-surface'] < eix['cities'] < eix['editor-scene'], esri['order']
    assert esri['order'][-1] == 'editor-scene', esri['order']
    drape = check_drape_order()
    assert not drape['bad'] and drape['stacks'] == 1, drape
    # Rebuilding OSM layers on the street base clears old priorities and stays sorted.
    street = page.evaluate("""async () => {
      $('osm').click();
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const order = map.getLayersOrder();
      return {
        order,
        base: osmLayers.filter(l => l.group === 'base').length,
        overrides: layerPriorityOverrides.size, osms: osmLayers.length,
        water: osmLayers.filter(l => ['showLakes','showRivers'].includes(l.group))
          .every(l => layerPriority(l.id) === 1)
      };
    }""")
    assert street['base'] == 2 and street['overrides'] == street['osms'] and street['water'], street
    assert street['order'][-1] == 'editor-scene', street['order']
    drape = check_drape_order()
    assert not drape['bad'] and drape['stacks'] == 1, drape
    assert not errors, errors
    ctx.close()
    browser.close()
    print('layer hierarchy OK', flush=True)


def main():
    perf.mock_assets()
    places_catalog()
    srv, port = perf.start_server()
    url = f'http://127.0.0.1:{port}/index.html'
    try:
        with sync_playwright() as pw:
            terrain_flow(pw, url)
            horizon_look(pw, url)
            sky_look_seam(pw, url)
            satellite_osm_overlay(pw, url)
            layer_hierarchy_flow(pw, url)
            terrain_distance_labels_visible(pw, url)
            globe_backside_occlusion(pw, url)
            virtual_look_atmosphere(pw, url)
            virtual_look_atmosphere(pw, url, 13)
            cache_and_library(pw, url)
            contours_flow(pw, url)
            contour_settings_flow(pw, url)
            logging_flow(pw, url)
            update_flow(pw, url)
            ring_lod_flow(pw, url)
            ocean_and_place_height_flow(pw, url)
            smooth_pan_flow(pw, url)
            layers_dock_flow(pw, url)
    finally:
        srv.shutdown()
    print('Robustness regressions OK')


if __name__ == '__main__':
    main()
