"""E2E checks for custom georeferenced image overlays (import, corner editor, drag, IndexedDB)."""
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


def legacy_coords(center, width_km, w, h):
    lon, lat = center
    dlat = width_km * (h / w) / (2 * 110.574)
    dlon = width_km / (2 * 111.32 * math.cos(math.radians(lat)))
    return [[lon - dlon, lat + dlat], [lon + dlon, lat + dlat],
            [lon + dlon, lat - dlat], [lon - dlon, lat - dlat]]


def coords_close(a, b, eps=1e-6):
    return len(a) == len(b) and all(abs(x - y) <= eps for p, q in zip(a, b) for x, y in zip(p, q))


def src_coords(page, rid):
    return page.evaluate("(id)=>map.getSource('user-image-'+id).serialize().coordinates", rid)


def bounds_corners(page):
    b = page.evaluate("(()=>{const b=map.getBounds();return {w:b.getWest(),e:b.getEast(),s:b.getSouth(),n:b.getNorth()}})()")
    return b, [[b['w'], b['n']], [b['e'], b['n']], [b['e'], b['s']], [b['w'], b['s']]]


def clear_toast(page):
    page.evaluate("document.getElementById('toast').textContent=''")


def wait_toast(page, text):
    page.wait_for_function("(t)=>document.getElementById('toast').textContent.includes(t)", arg=text)


def wait_corners(page, rid, target, eps=1e-6):
    page.wait_for_function(
        """(a)=>{
          const r=ImageOverlay.list().find(x=>x.id===a.id);
          return !!r&&r.corners.length===4&&r.corners.every((p,i)=>
            Math.abs(p[0]-a.c[i][0])<a.eps&&Math.abs(p[1]-a.c[i][1])<a.eps);
        }""", arg={'id': rid, 'c': target, 'eps': eps})


def wait_corner_value(page, rid, i, k, value, eps=1e-9):
    page.wait_for_function(
        """(a)=>{
          const r=ImageOverlay.list().find(x=>x.id===a.id);
          return !!r&&Math.abs(r.corners[a.i][a.k]-a.v)<a.eps;
        }""", arg={'id': rid, 'i': i, 'k': k, 'v': value, 'eps': eps})


def record_corners(page, rid):
    return page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id).corners", rid)


def input_num(page, selector):
    return float(page.input_value(selector))


def new_keys():
    return {'id', 'name', 'dataUrl', 'width', 'height', 'corners', 'opacity', 'visible', 'created'}


def test_corner_inputs(page, corners):
    for key, i, name in (('TL', 0, 'СЗ'), ('TR', 1, 'СВ'), ('BR', 2, 'ЮВ'), ('BL', 3, 'ЮЗ')):
        lat = f'#imageOverlay{key}lat'
        lon = f'#imageOverlay{key}lon'
        assert page.locator(lat).is_visible() and page.locator(lon).is_visible(), key
        assert name in page.locator(lat).get_attribute('aria-label'), key
        assert name in page.locator(lon).get_attribute('aria-label'), key
        assert abs(input_num(page, lat) - corners[i][1]) < 1e-6, (key, 'lat')
        assert abs(input_num(page, lon) - corners[i][0]) < 1e-6, (key, 'lon')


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

        # Панель слоёв: без изображений секция скрыта, кнопки добавления нет.
        assert page.evaluate("typeof ImageOverlay.openImport==='function'")
        assert page.evaluate("typeof ImageOverlay.applyCorners==='function'")
        page.click('#layersBtn')
        page.wait_for_function("!document.getElementById('layers').hidden")
        assert not page.locator('#imageOverlaySection').is_visible()
        assert page.locator('#imageOverlayAdd').count() == 0
        assert page.locator('#imageOverlaySection h3').inner_text().startswith('Свои изображения')
        assert 'Перетащите файл' in page.locator('#imageOverlayHint').inner_text()
        assert page.locator('#imageOverlayFile').get_attribute('accept') == 'image/png,image/jpeg,image/webp'
        assert page.locator('#imageOverlayFile').is_hidden()

        page.evaluate("document.getElementById('layersBtn').click();ImageOverlay.openImport()")
        bounds_c = page.evaluate('''()=>{
            const {clientWidth:w,clientHeight:h}=map.getCanvas(), x=Math.min(w*.2375,h*.475), y=x/2;
            return [[-x,-y],[x,-y],[x,y],[-x,y]].map(([a,b])=>map.unproject([w/2+a,h/2+b]).toArray())
        }''')
        with page.expect_file_chooser() as fc:
            page.click('#imageOverlaySection .io-add')
        fc.value.set_files([payload('test.png', 'image/png', png)])
        page.wait_for_function(
            "ImageOverlay.list().length===1 && map.getSource('user-image-'+ImageOverlay.list()[0].id) &&"
            " map.getLayer('user-image-layer-'+ImageOverlay.list()[0].id)")
        rec = page.evaluate("ImageOverlay.list()[0]")
        rid = rec['id']
        assert rec['name'] == 'test.png' and rec['width'] == 80 and rec['height'] == 40
        assert rec['opacity'] == 100 and rec['visible'] is True and rec['created'] > 0
        assert rec['dataUrl'].startswith('data:image/png;base64,')
        assert set(rec.keys()) == new_keys(), set(rec.keys())
        assert len(rec['corners']) == 4 and coords_close(rec['corners'], bounds_c), (rec['corners'], bounds_c)
        assert page.locator('#imageOverlaySection').is_visible()
        dbinfo = page.evaluate("""()=>new Promise((res,rej)=>{
          const r=indexedDB.open('geoloom-images');
          r.onsuccess=()=>{const db=r.result;const s=db.transaction('images').objectStore('images');
            const out={stores:[...db.objectStoreNames],keyPath:s.keyPath};db.close();res(out)};
          r.onerror=()=>rej(r.error);
        })""")
        assert 'images' in dbinfo['stores'] and dbinfo['keyPath'] == 'id', dbinfo
        avg = [sum(p[0] for p in rec['corners']) / 4, sum(p[1] for p in rec['corners']) / 4]
        for center in (page.evaluate("(id)=>ImageOverlay.centerFor(id)", rid),
                       page.evaluate("(rec)=>ImageOverlay.centerFor(rec)", rec)):
            assert abs(center[0] - avg[0]) < 1e-12 and abs(center[1] - avg[1]) < 1e-12
        assert coords_close(page.evaluate("(id)=>ImageOverlay.cornersFor(id)", rid), rec['corners'], 1e-12)
        assert coords_close(page.evaluate("(rec)=>ImageOverlay.coordinatesFor(rec)", rec), rec['corners'], 1e-12)
        assert page.evaluate("ImageOverlay.selected()?.id") == rid
        assert page.locator('#imageOverlayEditor').is_visible()
        editor_text = page.locator('#imageOverlayEditor').inner_text()
        for label in ('СЗ', 'СВ', 'ЮВ', 'ЮЗ', 'Широта', 'Долгота', 'По размеру вида', 'По центру карты'):
            assert label in editor_text, (label, editor_text)
        assert page.locator('#imageOverlayEditor input[type=number]').count() == 8
        test_corner_inputs(page, rec['corners'])

        # Источник, координаты, порядок слоёв.
        src = page.evaluate("(id)=>map.getSource('user-image-'+id).serialize()", rid)
        assert src['type'] == 'image' and src['url'] == rec['dataUrl']
        assert coords_close(src['coordinates'], rec['corners'], 1e-12)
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

        # Непрозрачность.
        page.evaluate("""() => {
          const s=document.getElementById('imageOverlayOpacity');
          s.value='35'; s.dispatchEvent(new Event('input',{bubbles:true}));
          s.dispatchEvent(new Event('change',{bubbles:true}));
        }""")
        page.wait_for_function(
            "(id)=>ImageOverlay.list().find(r=>r.id===id).opacity===35 &&"
            " map.getPaintProperty('user-image-layer-'+id,'raster-opacity')===0.35", arg=rid)
        assert page.evaluate("document.getElementById('imageOverlayOpacityOut').textContent") == '35%'

        # Неверные значения отклоняются, состояние и источник не меняются, поля восстанавливаются.
        before = record_corners(page, rid)
        before_src = src_coords(page, rid)
        clear_toast(page)
        page.fill('#imageOverlayTLlat', '91')
        page.press('#imageOverlayTLlat', 'Enter')
        wait_toast(page, 'Широта')
        assert coords_close(record_corners(page, rid), before, 1e-12)
        assert coords_close(src_coords(page, rid), before_src, 1e-12)
        assert abs(input_num(page, '#imageOverlayTLlat') - before[0][1]) < 1e-6
        assert page.locator('#imageOverlayTLlat').get_attribute('aria-invalid') == 'true'

        clear_toast(page)
        page.fill('#imageOverlayTLlon', '181')
        page.press('#imageOverlayTLlon', 'Enter')
        wait_toast(page, 'Долгота')
        assert coords_close(record_corners(page, rid), before, 1e-12)
        assert coords_close(src_coords(page, rid), before_src, 1e-12)
        assert abs(input_num(page, '#imageOverlayTLlon') - before[0][0]) < 1e-6

        clear_toast(page)
        page.fill('#imageOverlayTLlon', repr(before[1][0]))
        page.press('#imageOverlayTLlon', 'Enter')
        wait_toast(page, 'совпадать')
        assert coords_close(record_corners(page, rid), before, 1e-12)
        assert coords_close(src_coords(page, rid), before_src, 1e-12)
        assert abs(input_num(page, '#imageOverlayTLlon') - before[0][0]) < 1e-6

        clear_toast(page)
        page.fill('#imageOverlayTLlon', repr(before[1][0] + 0.25))
        page.press('#imageOverlayTLlon', 'Enter')
        wait_toast(page, 'пересекаются')
        assert coords_close(record_corners(page, rid), before, 1e-12)
        assert coords_close(src_coords(page, rid), before_src, 1e-12)
        assert abs(input_num(page, '#imageOverlayTLlon') - before[0][0]) < 1e-6

        clear_toast(page)
        degenerate = page.evaluate("(id)=>ImageOverlay.applyCorners(id, [[0,0],[1,0],[2,0],[3,0]])", rid)
        assert degenerate is None
        wait_toast(page, 'вырождены')
        assert coords_close(record_corners(page, rid), before, 1e-12)
        assert coords_close(src_coords(page, rid), before_src, 1e-12)

        # Редактирование угла по Enter меняет только этот угол и сохраняется.
        new_tl_lat = before[0][1] - 0.01
        page.fill('#imageOverlayTLlat', repr(new_tl_lat))
        page.press('#imageOverlayTLlat', 'Enter')
        wait_corner_value(page, rid, 0, 1, new_tl_lat)
        rec = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        assert coords_close(src_coords(page, rid), rec['corners'], 1e-12)
        assert coords_close([rec['corners'][0]], [[before[0][0], new_tl_lat]], 1e-9)
        for i in (1, 2, 3):
            assert coords_close([rec['corners'][i]], [before[i]], 1e-12)
        assert abs(input_num(page, '#imageOverlayTLlat') - new_tl_lat) < 1e-6
        assert page.locator('#imageOverlayTLlat').get_attribute('aria-invalid') is None

        # Редактирование по blur (Tab) меняет только выбранный угол.
        after_tl = rec['corners']
        new_br_lon = after_tl[2][0] - 0.02
        page.fill('#imageOverlayBRlon', repr(new_br_lon))
        page.locator('#imageOverlayBRlon').press('Tab')
        wait_corner_value(page, rid, 2, 0, new_br_lon)
        rec = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        assert coords_close(src_coords(page, rid), rec['corners'], 1e-12)
        assert coords_close([rec['corners'][2]], [[new_br_lon, after_tl[2][1]]], 1e-9)
        for i in (0, 1, 3):
            assert coords_close([rec['corners'][i]], [after_tl[i]], 1e-12)
        assert abs(input_num(page, '#imageOverlayBRlon') - new_br_lon) < 1e-6

        # «По размеру вида»: углы точно совпадают с границами текущего вида, карта не меняется.
        bounds, needed = bounds_corners(page)
        map_center_before = page.evaluate("map.getCenter().toArray()")
        zoom_before = page.evaluate("map.getZoom()")
        page.click('#imageOverlayFit')
        wait_corners(page, rid, needed)
        rec = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        assert coords_close(rec['corners'], needed, 1e-6), (rec['corners'], needed)
        assert page.evaluate("map.getCenter().toArray()") == map_center_before
        assert page.evaluate("map.getZoom()") == zoom_before
        assert coords_close(src_coords(page, rid), rec['corners'], 1e-12)
        test_corner_inputs(page, rec['corners'])

        # «По центру карты»: параллельный перенос всех углов, форма сохраняется.
        page.evaluate("map.jumpTo({center:[37.95,55.62],zoom:10,pitch:0,bearing:0})")
        page.wait_for_function("!map.isMoving()")
        page.wait_for_timeout(120)
        before_move = record_corners(page, rid)
        page.click('#imageOverlayCenter')
        page.wait_for_function(
            "(id)=>{const c=ImageOverlay.centerFor(id),m=map.getCenter();"
            "return c&&Math.abs(c[0]-m.lng)<1e-9&&Math.abs(c[1]-m.lat)<1e-9}", arg=rid)
        rec = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        moved = rec['corners']
        dx = moved[0][0] - before_move[0][0]
        dy = moved[0][1] - before_move[0][1]
        for i in range(4):
            assert abs(moved[i][0] - before_move[i][0] - dx) < 1e-9
            assert abs(moved[i][1] - before_move[i][1] - dy) < 1e-9
        assert coords_close(src_coords(page, rid), moved, 1e-12)
        test_corner_inputs(page, moved)

        # Снова вписываем в вид, чтобы изображение было под курсором в центре экрана.
        _, needed = bounds_corners(page)
        page.click('#imageOverlayFit')
        wait_corners(page, rid, needed)

        # Перетаскивание: все углы сдвигаются на одну дельту, карта не движется.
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
            assert coords_close(record_corners(page, rid), rec_before['corners'], 1e-12)
            page.mouse.move(640, 360)
        c_before = page.evaluate("(id)=>ImageOverlay.centerFor(id)", rid)
        page.mouse.down()
        page.mouse.move(720, 410, steps=8)
        page.wait_for_function(
            "(a)=>{const c=ImageOverlay.centerFor(a.id);return c&&c[0]>a.lon+0.01}", arg={'id': rid, 'lon': c_before[0]})
        page.mouse.up()
        page.evaluate("ImageOverlay.flush()")
        page.wait_for_timeout(60)
        map_after = page.evaluate("map.getCenter().toArray()")
        assert abs(map_after[0] - map_before[0]) < 1e-8 and abs(map_after[1] - map_before[1]) < 1e-8, (map_before, map_after)
        rec_after = page.evaluate("(id)=>ImageOverlay.list().find(r=>r.id===id)", rid)
        c_after = page.evaluate("(id)=>ImageOverlay.centerFor(id)", rid)
        ddx = c_after[0] - c_before[0]
        ddy = c_after[1] - c_before[1]
        assert ddx > 0.01 and ddy < -0.005, (c_before, c_after)
        for i in range(4):
            assert abs(rec_after['corners'][i][0] - rec_before['corners'][i][0] - ddx) < 1e-9
            assert abs(rec_after['corners'][i][1] - rec_before['corners'][i][1] - ddy) < 1e-9
        assert coords_close(src_coords(page, rid), rec_after['corners'], 1e-12)
        test_corner_inputs(page, rec_after['corners'])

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
        assert set(restored.keys()) == new_keys()
        for key in ('id', 'name', 'dataUrl', 'width', 'height', 'opacity', 'visible', 'created'):
            assert restored[key] == saved[key], (key, saved[key], restored[key])
        assert coords_close(restored['corners'], saved['corners'], 1e-9)
        assert page.evaluate("(id)=>map.getPaintProperty('user-image-layer-'+id,'raster-opacity')", rid) == 0.4
        assert page.evaluate("(id)=>map.getLayoutProperty('user-image-layer-'+id,'visibility')", rid) == 'none'
        assert coords_close(src_coords(page, rid), restored['corners'], 1e-12)

        page.evaluate('ImageOverlay.openImport()')
        assert page.locator('#imageOverlaySection').is_visible()
        page.wait_for_selector('#imageOverlayList .io-item')
        assert page.locator('#imageOverlayList .io-name').inner_text() == 'test.png'
        assert not page.is_checked('#imageOverlayList input[type=checkbox]')
        page.click('#imageOverlayList .io-select')
        assert page.locator('#imageOverlayEditor').is_visible()
        assert page.evaluate("ImageOverlay.selected()?.id") == rid
        assert page.input_value('#imageOverlayOpacity') == '40'
        assert page.evaluate("document.getElementById('imageOverlayOpacityOut').textContent") == '40%'
        test_corner_inputs(page, restored['corners'])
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
        }''', rid)
        # Удаление убирает слой, источник, запись и скрывает секцию.
        page.click('#imageOverlayList .io-del')
        page.wait_for_function(
            "(id)=>ImageOverlay.list().length===0 && !map.getLayer('user-image-layer-'+id) &&"
            " !map.getSource('user-image-'+id) && document.getElementById('imageOverlayEditor').hidden", arg=rid)
        assert page.locator('#imageOverlaySection .io-add').is_visible()
        page.click('.io-heading button')
        page.evaluate("ImageOverlay.flush()")

        # Отклонение SVG и поддельного PNG (скрытый input доступен программно).
        clear_toast(page)
        page.set_input_files('#imageOverlayFile', [payload(
            'vector.svg', 'image/svg+xml',
            b'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="red"/></svg>')])
        wait_toast(page, 'PNG, JPEG или WebP')
        page.wait_for_timeout(120)
        assert page.evaluate("ImageOverlay.list().length") == 0
        assert page.evaluate("Object.keys(map.getStyle().sources).filter(k=>k.startsWith('user-image-')).length===0")

        clear_toast(page)
        page.set_input_files('#imageOverlayFile', [payload(
            'fake.png', 'image/png', b'<html><script>window.__xss=1</script></html>')])
        wait_toast(page, 'Проверьте формат')
        page.wait_for_timeout(120)
        assert page.evaluate("ImageOverlay.list().length") == 0
        assert page.evaluate("window.__xss===undefined")

        # Ограничение размера входного файла (25 МБ).
        clear_toast(page)
        big = page.evaluate("""async()=>{
          const f=new File([new Uint8Array(25*1024*1024+1)],'big.png',{type:'image/png'});
          return await ImageOverlay.addFile(f);
        }""")
        assert big is None
        wait_toast(page, '25 МБ')
        assert page.evaluate("ImageOverlay.list().length") == 0

        # Имя пользователя выводится только как текст (без HTML-инъекции).
        evil_name = '<img src=x onerror=window.__xss=1>.png'
        page.set_input_files('#imageOverlayFile', [payload(evil_name, 'image/png', png)])
        page.wait_for_function("ImageOverlay.list().length===1")
        xrec = page.evaluate("ImageOverlay.list()[0]")
        assert set(xrec.keys()) == new_keys() and len(xrec['corners']) == 4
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
            assert len(srec['corners']) == 4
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
        assert len(wrec['corners']) == 4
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
        assert not page.locator('#imageOverlaySection').is_visible()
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
        print('image overlay: import/corners/drag/persist/security OK', flush=True)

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
        assert mem and mem['name'] == 'mem.png' and len(mem['corners']) == 4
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

        # Старая запись с center/widthKm мигрирует в corners и сохраняется в IndexedDB.
        ctx3, page3, errors3 = perf.open_page(
            browser, url, perf.Recorder(), library=[],
            layers={'space': False, 'terrain': False, 'contours': False})
        page3.set_default_timeout(12000)
        page3.evaluate('atlasReady')
        page3.evaluate('ImageOverlay.ready')
        page3.evaluate("""async(a)=>{
          await new Promise((resolve,reject)=>{
            const req=indexedDB.open('geoloom-images',1);
            req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('images'))db.createObjectStore('images',{keyPath:'id'})};
            req.onsuccess=()=>{const db=req.result;const tx=db.transaction('images','readwrite');
              tx.objectStore('images').put({id:'legacy1',name:'legacy.png',dataUrl:a.dataUrl,width:80,height:40,
                center:[37.6173,55.7558],widthKm:120,opacity:75,visible:true,created:123});
              tx.oncomplete=()=>{db.close();resolve(true)};tx.onerror=()=>reject(tx.error)};
            req.onerror=()=>reject(req.error);
          });
        }""", {'dataUrl': 'data:image/png;base64,' + png_b64})
        page3.reload(wait_until='domcontentloaded')
        page3.evaluate('atlasReady')
        page3.evaluate('ImageOverlay.ready')
        page3.wait_for_function(
            "ImageOverlay.list().length===1 && !!map.getSource('user-image-'+ImageOverlay.list()[0].id) &&"
            " !!map.getLayer('user-image-layer-'+ImageOverlay.list()[0].id)")
        legacy = page3.evaluate("ImageOverlay.list()[0]")
        expected = legacy_coords([37.6173, 55.7558], 120, 80, 40)
        assert set(legacy.keys()) == new_keys(), set(legacy.keys())
        assert legacy['id'] == 'legacy1' and legacy['name'] == 'legacy.png' and legacy['opacity'] == 75
        assert legacy['visible'] is True and legacy['created'] == 123
        assert coords_close(legacy['corners'], expected, 1e-6), (legacy['corners'], expected)
        assert coords_close(src_coords(page3, 'legacy1'), legacy['corners'], 1e-12)
        assert page3.evaluate("map.getPaintProperty('user-image-layer-legacy1','raster-opacity')") == 0.75
        page3.evaluate('ImageOverlay.flush()')
        stored = page3.evaluate("""(id)=>new Promise((res,rej)=>{
          const r=indexedDB.open('geoloom-images');
          r.onsuccess=()=>{const db=r.result;const g=db.transaction('images').objectStore('images').get(id);
            g.onsuccess=()=>{db.close();res(g.result)};g.onerror=()=>rej(g.error)};
          r.onerror=()=>rej(r.error);
        })""", 'legacy1')
        assert stored and 'corners' in stored and 'center' not in stored and 'widthKm' not in stored, stored.keys()
        assert coords_close(stored['corners'], legacy['corners'], 1e-9)
        page3.evaluate('ImageOverlay.openImport()')
        assert page3.locator('#imageOverlaySection').is_visible()
        page3.wait_for_selector('#imageOverlayList .io-item')
        assert page3.locator('#imageOverlayList .io-name').inner_text() == 'legacy.png'
        page3.click('#imageOverlayList .io-select')
        assert page3.locator('#imageOverlayEditor').is_visible()
        test_corner_inputs(page3, legacy['corners'])
        assert not errors3, errors3
        ctx3.close()
        print('image overlay: legacy center/widthKm migration OK', flush=True)
    finally:
        browser.close()


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        srv.shutdown()
