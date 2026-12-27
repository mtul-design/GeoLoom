"""E2E checks for custom georeferenced image overlays (upload, editor, drag, IndexedDB)."""
import base64
import io
import math

from PIL import Image
from playwright.sync_api import sync_playwright

import perf


def make_png(w=80, h=40):
    img = Image.new('RGB', (w, h))
    px = img.load()
    colors = [(220, 40, 40), (40, 180, 70), (40, 90, 220), (240, 200, 40)]
    for y in range(h):
        for x in range(w):
            px[x, y] = colors[(0 if x < w // 2 else 1) + (0 if y < h // 2 else 2)]
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    return buf.getvalue()


def payload(name, mime, data):
    return {'name': name, 'mimeType': mime, 'buffer': data}


def expected_coords(rec):
    lon, lat = rec['center']
    w = rec['widthKm']
    half = w * (rec['height'] / rec['width']) / 2
    dlat = half * 1000 / 110574
    cos = math.cos(math.radians(lat))
    dlon = 180 if cos < 1e-6 else min(180, (w * 1000 / 2) / (111320 * cos))
    return [[lon - dlon, lat + dlat], [lon + dlon, lat + dlat],
            [lon + dlon, lat - dlat], [lon - dlon, lat - dlat]]


def coords_close(a, b, eps=1e-6):
    return len(a) == len(b) and all(abs(x - y) <= eps for p, q in zip(a, b) for x, y in zip(p, q))


def fit_width(bounds, aspect):
    span = bounds['e'] - bounds['w']
    if span < 0:
        span += 360
    lat = max(-85.051129, min(85.051129, (bounds['s'] + bounds['n']) / 2))
    lon_km = span * 111.320 * max(math.cos(math.radians(lat)), 0)
    lat_km = (bounds['n'] - bounds['s']) * 110.574
    return max(0.001, min(20000, max(lon_km, lat_km * aspect)))


def src_coords(page, rid):
    return page.evaluate("(id)=>map.getSource('user-image-'+id).serialize().coordinates", rid)


def file_bytes_from_b64_js():
    return """(b64)=>{const bin=atob(b64);const bytes=new Uint8Array(bin.length);
      for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);return bytes;}"""


def run(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    png = make_png(80, 40)
    png_b64 = base64.b64encode(png).decode('ascii')
    try:
        ctx, page, errors = perf.open_page(
            browser, url, perf.Recorder(), library=[],
            layers={'space': False, 'terrain': False, 'contours': False})
        page.set_default_timeout(12000)
        page.evaluate('atlasReady')
        page.evaluate('ImageOverlay.ready')
        page.evaluate("map.jumpTo({center:[37.6173,55.7558],zoom:10,pitch:0,bearing:0})")
        page.wait_for_function("!map.isMoving()")
        page.wait_for_timeout(150)

        # Панель слоёв и секция «Свои изображения».
        page.click('#layersBtn')
        page.wait_for_function("!document.getElementById('layers').hidden")
        assert page.locator('#imageOverlaySection').is_visible()
        assert page.locator('#imageOverlayAdd').inner_text().strip() == 'Добавить изображение…'
        assert page.evaluate("document.querySelector('#imageOverlaySection h3').textContent") == 'Свои изображения'
        assert page.locator('#imageOverlayFile').get_attribute('accept') == 'image/png,image/jpeg,image/webp'
        assert page.locator('#imageOverlayFile').is_hidden()

        # Загрузка через кнопку (скрытый input) и file chooser.
        with page.expect_file_chooser() as fc:
            page.click('#imageOverlayAdd')
        fc.value.set_files([payload('test.png', 'image/png', png)])
        page.wait_for_function(
            "ImageOverlay.list().length===1 && map.getSource('user-image-'+ImageOverlay.list()[0].id) &&"
            " map.getLayer('user-image-layer-'+ImageOverlay.list()[0].id)")
        rec = page.evaluate("ImageOverlay.list()[0]")
        rid = rec['id']
        assert rec['name'] == 'test.png' and rec['width'] == 80 and rec['height'] == 40
        assert rec['opacity'] == 100 and rec['visible'] is True and rec['created'] > 0
        assert rec['dataUrl'].startswith('data:image/png;base64,')
        assert set(rec.keys()) == {'id', 'name', 'dataUrl', 'width', 'height', 'center', 'widthKm', 'opacity', 'visible', 'created'}
        dbinfo = page.evaluate("""()=>new Promise((res,rej)=>{
          const r=indexedDB.open('geoloom-images');
          r.onsuccess=()=>{const db=r.result;const s=db.transaction('images').objectStore('images');
            const out={stores:[...db.objectStoreNames],keyPath:s.keyPath};db.close();res(out)};
          r.onerror=()=>rej(r.error);
        })""")
        assert 'images' in dbinfo['stores'] and dbinfo['keyPath'] == 'id', dbinfo
        for center in (page.evaluate("(id)=>ImageOverlay.centerFor(id)", rid),
                       page.evaluate("(rec)=>ImageOverlay.centerFor(rec)", rec)):
            assert abs(center[0] - rec['center'][0]) < 1e-12 and abs(center[1] - rec['center'][1]) < 1e-12
        assert coords_close(page.evaluate("(id)=>ImageOverlay.coordinatesFor(id)", rid), expected_coords(rec))
        assert page.evaluate("ImageOverlay.selected()?.id") == rid
        assert page.locator('#imageOverlayEditor').is_visible()
        editor_text = page.locator('#imageOverlayEditor').inner_text()
        for label in ('Широта', 'Долгота', 'Ширина, км', 'По размеру вида', 'По центру карты'):
            assert label in editor_text, (label, editor_text)

        # Источник, координаты, порядок слоёв и привязка к текущему виду.
        src = page.evaluate("(id)=>map.getSource('user-image-'+id).serialize()", rid)
        assert src['type'] == 'image' and src['url'] == rec['dataUrl']
        assert coords_close(src['coordinates'], expected_coords(rec))
        tl, tr, br, bl = src['coordinates']
        assert tl[0] < tr[0] and tl[1] > bl[1] and br[0] > bl[0] and br[1] < tr[1]
        cos = math.cos(math.radians(rec['center'][1]))
        h_km = (tl[1] - bl[1]) * 110.574
        w_km = (tr[0] - tl[0]) * 111.320 * cos
        assert abs(h_km / w_km - 40 / 80) < 1e-9, (h_km, w_km)
        bounds = page.evaluate("(()=>{const b=map.getBounds();return {w:b.getWest(),e:b.getEast(),s:b.getSouth(),n:b.getNorth()}})()")
        assert abs(rec['widthKm'] - fit_width(bounds, 2)) < 1e-6, (rec['widthKm'], fit_width(bounds, 2))
        assert abs(rec['center'][0] - (bounds['w'] + bounds['e']) / 2) < 1e-6
        assert abs(rec['center'][1] - (bounds['s'] + bounds['n']) / 2) < 1e-6
        layer = page.evaluate("(id)=>map.getLayer('user-image-layer-'+id)", rid)
        # image-источник в MapLibre отображается только слоем типа raster
        assert layer['type'] == 'raster' and layer['source'] == 'user-image-' + rid
        assert page.evaluate("(id)=>map.getPaintProperty('user-image-layer-'+id,'raster-opacity')", rid) == 1
        assert page.evaluate("(id)=>map.getPaintProperty('user-image-layer-'+id,'raster-fade-duration')", rid) == 0
        assert page.evaluate("(id)=>map.getLayoutProperty('user-image-layer-'+id,'visibility')", rid) == 'visible'
        order = page.evaluate("map.getLayersOrder()")
        idx = order.index('user-image-layer-' + rid)
        assert idx > order.index('land') and idx > order.index('overview'), order
        if 'editor-scene' in order:
            assert idx < order.index('editor-scene'), order

        # Нагрузка/непрозрачность.
        page.evaluate("""() => {
          const s=document.getElementById('imageOverlayOpacity');
          s.value='35'; s.dispatchEvent(new Event('input',{bubbles:true}));
          s.dispatchEvent(new Event('change',{bubbles:true}));
        }""")
        page.wait_for_function(
            "(id)=>ImageOverlay.list().find(r=>r.id===id).opacity===35 &&"
            " map.getPaintProperty('user-image-layer-'+id,'raster-opacity')===0.35", arg=rid)
        assert page.evaluate("document.getElementById('imageOverlayOpacityOut').textContent") == '35%'

        # Редактирование широты, долготы и ширины.
        page.fill('#imageOverlayLat', '55.5')
        page.press('#imageOverlayLat', 'Enter')
        page.wait_for_function("(id)=>Math.abs(ImageOverlay.list().find(r=>r.id===id).center[1]-55.5)<1e-9", arg=rid)
        rec = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        assert coords_close(src_coords(page, rid), expected_coords(rec))

        page.fill('#imageOverlayLon', '37.25')
        page.press('#imageOverlayLon', 'Enter')
        page.wait_for_function("(id)=>Math.abs(ImageOverlay.list().find(r=>r.id===id).center[0]-37.25)<1e-9", arg=rid)
        rec = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        assert coords_close(src_coords(page, rid), expected_coords(rec))

        page.fill('#imageOverlayWidth', '200')
        page.press('#imageOverlayWidth', 'Enter')
        page.wait_for_function("(id)=>ImageOverlay.list().find(r=>r.id===id).widthKm===200", arg=rid)
        rec = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        assert abs(rec['center'][0] - 37.25) < 1e-9 and abs(rec['center'][1] - 55.5) < 1e-9
        exp = expected_coords(rec)
        assert coords_close(src_coords(page, rid), exp)
        assert abs(exp[1][0] - exp[0][0] - 2 * (200 * 1000 / 2) / (111320 * math.cos(math.radians(55.5)))) < 1e-6

        # Неверные значения отклоняются, поля возвращаются к записи.
        page.fill('#imageOverlayLat', '91')
        page.press('#imageOverlayLat', 'Enter')
        page.wait_for_function("document.getElementById('toast').textContent.includes('Широта')")
        after = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        assert after['center'] == rec['center']
        assert abs(float(page.input_value('#imageOverlayLat')) - rec['center'][1]) < 1e-6
        page.fill('#imageOverlayWidth', '0')
        page.press('#imageOverlayWidth', 'Enter')
        page.wait_for_function("document.getElementById('toast').textContent.includes('Ширина')")
        after = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        assert after['widthKm'] == rec['widthKm']
        assert abs(float(page.input_value('#imageOverlayWidth')) - rec['widthKm']) < 1e-6

        # «По размеру вида»: изображение закрывает вид, карта не меняется.
        bounds = page.evaluate("(()=>{const b=map.getBounds();return {w:b.getWest(),e:b.getEast(),s:b.getSouth(),n:b.getNorth()}})()")
        needed = fit_width(bounds, 2)
        view_center = [(bounds['w'] + bounds['e']) / 2, (bounds['s'] + bounds['n']) / 2]
        map_center_before = page.evaluate("map.getCenter().toArray()")
        zoom_before = page.evaluate("map.getZoom()")
        page.click('#imageOverlayFit')
        page.wait_for_function(
            "(a)=>Math.abs(ImageOverlay.list()[0].widthKm-a.w)<1e-6 &&"
            " Math.abs(ImageOverlay.list()[0].center[0]-a.c[0])<1e-9 &&"
            " Math.abs(ImageOverlay.list()[0].center[1]-a.c[1])<1e-9",
            arg={'w': needed, 'c': view_center})
        rec = page.evaluate("ImageOverlay.list()[0]")
        assert abs(rec['widthKm'] - needed) < 1e-6
        assert page.evaluate("map.getCenter().toArray()") == map_center_before
        assert page.evaluate("map.getZoom()") == zoom_before
        assert coords_close(src_coords(page, rid), expected_coords(rec))

        # «По центру карты»: центр изображения перемещается в центр карты, ширина сохраняется.
        page.evaluate("map.jumpTo({center:[37.9,55.6],zoom:10,pitch:0,bearing:0})")
        page.wait_for_function("!map.isMoving()")
        page.wait_for_timeout(120)
        width_before = rec['widthKm']
        page.click('#imageOverlayCenter')
        page.wait_for_function(
            "(id)=>Math.abs(ImageOverlay.list().find(r=>r.id===id).center[1]-map.getCenter().lat)<1e-9 &&"
            " Math.abs(ImageOverlay.list().find(r=>r.id===id).center[0]-map.getCenter().lng)<1e-9", arg=rid)
        rec = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        assert abs(rec['widthKm'] - width_before) < 1e-9
        assert coords_close(src_coords(page, rid), expected_coords(rec))

        # Снова вписываем в вид, чтобы изображение было под курсором в центре экрана.
        bounds = page.evaluate("(()=>{const b=map.getBounds();return {w:b.getWest(),e:b.getEast(),s:b.getSouth(),n:b.getNorth()}})()")
        needed = fit_width(bounds, 2)
        center_at_fit = [(bounds['w'] + bounds['e']) / 2, (bounds['s'] + bounds['n']) / 2]
        page.click('#imageOverlayFit')
        page.wait_for_function(
            "(a)=>Math.abs(ImageOverlay.list()[0].widthKm-a.w)<1e-6 &&"
            " Math.abs(ImageOverlay.list()[0].center[0]-a.c[0])<1e-9 &&"
            " Math.abs(ImageOverlay.list()[0].center[1]-a.c[1])<1e-9",
            arg={'w': needed, 'c': center_at_fit})

        # Перетаскивание выбранного изображения: изображение движется, карта — нет.
        page.mouse.move(640, 360)
        page.wait_for_function("map.getCanvas().style.cursor==='move'")
        map_before = page.evaluate("map.getCenter().toArray()")
        rec_before = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        page.evaluate("window.addEventListener('pointerdown', e=>window.lastDragPointer=e.pointerId,true)")
        for cancel in ('blur', 'pointercancel'):
            page.mouse.down()
            page.mouse.move(720, 410, steps=8)
            page.evaluate('''kind=>window.dispatchEvent(kind==='blur'?new Event('blur'):
                new PointerEvent('pointercancel',{pointerId:window.lastDragPointer}))''', cancel)
            page.mouse.up()
            assert page.evaluate('ImageOverlay.list()[0].center') == rec_before['center']
            page.mouse.move(640, 360)
        page.mouse.down()
        page.mouse.move(720, 410, steps=8)
        page.wait_for_function(
            "(a)=>Math.abs(ImageOverlay.list().find(r=>r.id===a.id).center[0]-a.lon)>0.01",
            arg={'id': rid, 'lon': rec_before['center'][0]})
        page.mouse.up()
        page.evaluate("ImageOverlay.flush()")
        page.wait_for_timeout(60)
        map_after = page.evaluate("map.getCenter().toArray()")
        assert abs(map_after[0] - map_before[0]) < 1e-8 and abs(map_after[1] - map_before[1]) < 1e-8, (map_before, map_after)
        rec_after = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        assert rec_after['center'][0] > rec_before['center'][0] + 0.01, (rec_before, rec_after)
        assert rec_after['center'][1] < rec_before['center'][1] - 0.005, (rec_before, rec_after)
        assert abs(rec_after['widthKm'] - rec_before['widthKm']) < 1e-9
        assert coords_close(src_coords(page, rid), expected_coords(rec_after))
        assert abs(float(page.input_value('#imageOverlayLat')) - rec_after['center'][1]) < 1e-6
        assert abs(float(page.input_value('#imageOverlayLon')) - rec_after['center'][0]) < 1e-6

        # Видимость.
        cb = '#imageOverlayList input[type=checkbox]'
        page.uncheck(cb)
        page.wait_for_function(
            "(id)=>map.getLayoutProperty('user-image-layer-'+id,'visibility')==='none' &&"
            " !ImageOverlay.list().find(r=>r.id===id).visible", arg=rid)
        assert page.locator('#imageOverlayEditor').is_visible()
        page.check(cb)
        page.wait_for_function(
            "(id)=>map.getLayoutProperty('user-image-layer-'+id,'visibility')==='visible' &&"
            " ImageOverlay.list().find(r=>r.id===id).visible===true", arg=rid)

        # Сохраняем состояние (непрозрачность 40, скрыто) и перезагружаем страницу.
        page.evaluate("""() => {
          const s=document.getElementById('imageOverlayOpacity');
          s.value='40'; s.dispatchEvent(new Event('input',{bubbles:true}));
          s.dispatchEvent(new Event('change',{bubbles:true}));
        }""")
        page.wait_for_function(
            "(id)=>ImageOverlay.list().find(r=>r.id===id).opacity===40 &&"
            " map.getPaintProperty('user-image-layer-'+id,'raster-opacity')===0.4", arg=rid)
        page.uncheck(cb)
        page.wait_for_function(
            "(id)=>map.getLayoutProperty('user-image-layer-'+id,'visibility')==='none' &&"
            " !ImageOverlay.list().find(r=>r.id===id).visible", arg=rid)
        page.evaluate("ImageOverlay.flush()")
        saved = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)

        page.reload(wait_until='domcontentloaded')
        page.evaluate('atlasReady')
        page.evaluate('ImageOverlay.ready')
        page.wait_for_function(
            "(id)=>ImageOverlay.list().some(r=>r.id===id) && !!map.getSource('user-image-'+id) &&"
            " !!map.getLayer('user-image-layer-'+id)", arg=rid)
        restored = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        for key in ('id', 'name', 'dataUrl', 'width', 'height', 'opacity', 'visible', 'created'):
            assert restored[key] == saved[key], (key, saved[key], restored[key])
        assert abs(restored['widthKm'] - saved['widthKm']) < 1e-9
        assert abs(restored['center'][0] - saved['center'][0]) < 1e-9
        assert abs(restored['center'][1] - saved['center'][1]) < 1e-9
        assert page.evaluate("(id)=>map.getPaintProperty('user-image-layer-'+id,'raster-opacity')", rid) == 0.4
        assert page.evaluate("(id)=>map.getLayoutProperty('user-image-layer-'+id,'visibility')", rid) == 'none'
        assert coords_close(src_coords(page, rid), expected_coords(restored))

        page.click('#layersBtn')
        page.wait_for_function("!document.getElementById('layers').hidden")
        page.wait_for_selector('#imageOverlayList .io-item')
        assert page.locator('#imageOverlayList .io-name').inner_text() == 'test.png'
        assert not page.is_checked('#imageOverlayList input[type=checkbox]')
        page.click('#imageOverlayList .io-select')
        assert page.locator('#imageOverlayEditor').is_visible()
        assert page.evaluate("ImageOverlay.selected()?.id") == rid
        assert page.input_value('#imageOverlayOpacity') == '40'
        assert page.evaluate("document.getElementById('imageOverlayOpacityOut').textContent") == '40%'
        assert abs(float(page.input_value('#imageOverlayLat')) - restored['center'][1]) < 1e-6
        assert abs(float(page.input_value('#imageOverlayLon')) - restored['center'][0]) < 1e-6
        assert abs(float(page.input_value('#imageOverlayWidth')) - restored['widthKm']) < 1e-6
        page.check('#imageOverlayList input[type=checkbox]')
        page.wait_for_function(
            "(id)=>map.getLayoutProperty('user-image-layer-'+id,'visibility')==='visible'", arg=rid)

        # A failed transaction must leave the image available for retry.
        page.evaluate('ImageOverlay.flush()')
        assert page.evaluate('''async id=>{
          const old=IDBObjectStore.prototype.delete;
          IDBObjectStore.prototype.delete=function(key){
            if(this.name==='images'){this.transaction.abort();return}
            return old.call(this,key)
          };
          try{return !await ImageOverlay.remove(id) && !!map.getLayer('user-image-layer-'+id)
            && ImageOverlay.list().some(r=>r.id===id)}
          finally{IDBObjectStore.prototype.delete=old}
        }''',rid)
        # Удаление убирает слой, источник и запись.
        page.click('#imageOverlayList .io-del')
        page.wait_for_function(
            "(id)=>ImageOverlay.list().length===0 && !map.getLayer('user-image-layer-'+id) &&"
            " !map.getSource('user-image-'+id) && document.getElementById('imageOverlayEditor').hidden", arg=rid)
        page.evaluate("ImageOverlay.flush()")

        # Отклонение SVG и поддельного PNG.
        page.set_input_files('#imageOverlayFile', [payload(
            'vector.svg', 'image/svg+xml',
            b'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="red"/></svg>')])
        page.wait_for_function("document.getElementById('toast').textContent.includes('PNG, JPEG или WebP')")
        page.wait_for_timeout(120)
        assert page.evaluate("ImageOverlay.list().length") == 0
        assert page.evaluate("Object.keys(map.getStyle().sources).filter(k=>k.startsWith('user-image-')).length===0")

        page.set_input_files('#imageOverlayFile', [payload(
            'fake.png', 'image/png', b'<html><script>window.__xss=1</script></html>')])
        page.wait_for_function("document.getElementById('toast').textContent.includes('Не удалось прочитать')")
        page.wait_for_timeout(120)
        assert page.evaluate("ImageOverlay.list().length") == 0
        assert page.evaluate("window.__xss===undefined")

        # Ограничение размера входного файла (25 МБ).
        big = page.evaluate("""async()=>{
          const f=new File([new Uint8Array(25*1024*1024+1)],'big.png',{type:'image/png'});
          return await ImageOverlay.addFile(f);
        }""")
        assert big is None
        assert page.evaluate("document.getElementById('toast').textContent.includes('25 МБ')")
        assert page.evaluate("ImageOverlay.list().length") == 0

        # Имя пользователя выводится только как текст (без HTML-инъекции).
        evil_name = '<img src=x onerror=window.__xss=1>.png'
        page.set_input_files('#imageOverlayFile', [payload(evil_name, 'image/png', png)])
        page.wait_for_function("ImageOverlay.list().length===1")
        xrec = page.evaluate("ImageOverlay.list()[0]")
        assert xrec['name'] == evil_name
        assert page.evaluate("window.__xss===undefined")
        assert page.locator('#imageOverlayList .io-name').inner_text() == evil_name
        assert page.locator('#imageOverlayList img').count() == 1
        assert page.evaluate("document.querySelector('#imageOverlayList img').getAttribute('src').startsWith('data:image/png;base64,')")
        assert page.locator('#imageOverlayList img[src=x]').count() == 0
        page.evaluate("(id)=>ImageOverlay.remove(id)", xrec['id'])
        page.wait_for_function("ImageOverlay.list().length===0")

        # JPEG и WebP кодируются в тот же формат, что и исходник.
        for fmt, mime, prefix in (('JPEG', 'image/jpeg', 'data:image/jpeg;base64,'),
                                  ('WEBP', 'image/webp', 'data:image/webp;base64,')):
            buf = io.BytesIO()
            Image.new('RGB', (64, 32), (30, 140, 200)).save(buf, format=fmt)
            srec = page.evaluate("""async(a)=>{
              const bin=atob(a.b64);const bytes=new Uint8Array(bin.length);
              for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
              return await ImageOverlay.addFile(new File([bytes],a.name,{type:a.mime}));
            }""", {'b64': base64.b64encode(buf.getvalue()).decode('ascii'), 'name': 'sample.' + fmt.lower(), 'mime': mime})
            assert srec and srec['width'] == 64 and srec['height'] == 32, (fmt, srec)
            assert srec['dataUrl'].startswith(prefix), (fmt, srec['dataUrl'][:40])
            page.evaluate("(id)=>ImageOverlay.remove(id)", srec['id'])
            page.wait_for_function("ImageOverlay.list().length===0")

        # Уменьшение больших изображений до 2048 px по большей стороне.
        wide = Image.new('RGB', (3000, 100), (10, 120, 200))
        wbuf = io.BytesIO()
        wide.save(wbuf, format='PNG')
        page.set_input_files('#imageOverlayFile', [payload('wide.png', 'image/png', wbuf.getvalue())])
        page.wait_for_function("ImageOverlay.list().length===1")
        wrec = page.evaluate("ImageOverlay.list()[0]")
        assert wrec['width'] == 2048 and wrec['height'] == 68, (wrec['width'], wrec['height'])
        assert wrec['dataUrl'].startswith('data:image/png;base64,')
        page.evaluate("(id)=>ImageOverlay.remove(id)", wrec['id'])
        page.wait_for_function("ImageOverlay.list().length===0")

        # Ограничение количества изображений (12).
        tiny_b64 = base64.b64encode(make_png(4, 4)).decode('ascii')
        page.evaluate("""async(b64)=>{
          const bin=atob(b64);const bytes=new Uint8Array(bin.length);
          for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
          for(let i=0;i<12;i++){
            const rec=await ImageOverlay.addFile(new File([bytes],'t'+i+'.png',{type:'image/png'}));
            if(!rec)throw new Error('add '+i);
          }
        }""", tiny_b64)
        assert page.evaluate("ImageOverlay.list().length") == 12
        extra = page.evaluate("""async(b64)=>{
          const bin=atob(b64);const bytes=new Uint8Array(bin.length);
          for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
          return await ImageOverlay.addFile(new File([bytes],'extra.png',{type:'image/png'}));
        }""", tiny_b64)
        assert extra is None
        assert page.evaluate("document.getElementById('toast').textContent.includes('12 изображений')")
        assert page.evaluate("ImageOverlay.list().length") == 12
        page.evaluate("""async()=>{
          for(const r of ImageOverlay.list())await ImageOverlay.remove(r.id);
          await ImageOverlay.flush();
        }""")
        assert page.evaluate("ImageOverlay.list().length") == 0
        assert page.evaluate(
            "Object.keys(map.getStyle().sources).filter(k=>k.startsWith('user-image-')).length===0 &&"
            " map.getLayersOrder().filter(k=>k.startsWith('user-image-layer-')).length===0")

        # Удаление сохраняется после перезагрузки.
        page.reload(wait_until='domcontentloaded')
        page.evaluate('atlasReady')
        page.evaluate('ImageOverlay.ready')
        assert page.evaluate("ImageOverlay.list().length===0")
        assert page.evaluate("map.getLayersOrder().filter(k=>k.startsWith('user-image-layer-')).length===0")
        assert not errors, errors
        ctx.close()
        print('image overlay: upload/edit/drag/persist/security OK', flush=True)

        # Резервный режим в памяти, если IndexedDB недоступна (ломаем только нашу БД).
        idb_fail = """(() => {
          const idb = window.indexedDB;
          if (!idb) return;
          const open = idb.open.bind(idb);
          idb.open = function(name, ...rest) {
            if (name === 'geoloom-images') throw new DOMException('Storage denied', 'SecurityError');
            return open(name, ...rest);
          };
        })();"""
        ctx2, page2, errors2 = perf.open_page(
            browser, url, perf.Recorder(), library=[],
            layers={'space': False, 'terrain': False, 'contours': False}, extra_init=idb_fail)
        page2.set_default_timeout(12000)
        page2.evaluate('atlasReady')
        page2.evaluate('ImageOverlay.ready')
        assert page2.evaluate("!document.getElementById('imageOverlayStatus').hidden")
        assert 'Хранилище недоступно' in page2.evaluate("document.getElementById('imageOverlayStatus').textContent")
        mem = page2.evaluate("""async(b64)=>{
          const bin=atob(b64);const bytes=new Uint8Array(bin.length);
          for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
          return await ImageOverlay.addFile(new File([bytes],'mem.png',{type:'image/png'}));
        }""", png_b64)
        assert mem and mem['name'] == 'mem.png'
        page2.wait_for_function(
            "(id)=>!!map.getSource('user-image-'+id) && !!map.getLayer('user-image-layer-'+id)", arg=mem['id'])
        assert page2.evaluate("ImageOverlay.list().length===1")
        page2.reload(wait_until='domcontentloaded')
        page2.evaluate('atlasReady')
        page2.evaluate('ImageOverlay.ready')
        assert page2.evaluate("ImageOverlay.list().length===0")
        assert not errors2, errors2
        ctx2.close()
        print('image overlay: IndexedDB fallback OK', flush=True)
    finally:
        browser.close()


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        srv.shutdown()
