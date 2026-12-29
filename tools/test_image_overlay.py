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

        with page.expect_file_chooser() as picker:
            page.evaluate("ImageOverlay.openImport()")
        picker.value.set_files([payload('test.png','image/png',png)])
        page.wait_for_function('rows.some(r=>r.imageId&&r.id===editId)')
        rid=page.evaluate('editId')
        assert page.evaluate('activeObject().lockRatio && activeObject().width===activeObject().depth*2')
        assert page.locator('#library .image-thumb').count()==1
        page.click('[data-tool="size"]')
        page.click('.editLock')
        page.wait_for_function('!activeObject().lockRatio')
        page.fill('#dimВысота','210')
        page.press('#dimВысота','Tab')
        page.wait_for_function('activeObject().depth===210')
        assert page.evaluate("applyObject({...activeObject(),angle:35,opacity:42})")
        assert page.evaluate("map.getPaintProperty('user-image-layer-'+editId,'raster-opacity')===.42")
        before=page.evaluate("map.getSource('user-image-'+editId).serialize().coordinates")
        assert page.evaluate("patch(activeObject(),{hidden:true})")
        assert page.evaluate("id=>!map.getLayer('user-image-layer-'+id)",rid)
        page.evaluate('undoLast()')
        page.wait_for_function("id=>!!map.getLayer('user-image-layer-'+id)",arg=rid)
        page.evaluate("id=>patch(rows.find(r=>r.id===id),{deleted:true})",rid)
        assert page.evaluate("id=>!map.getLayer('user-image-layer-'+id)",rid)
        page.evaluate("id=>restore(rows.find(r=>r.id===id))",rid)
        page.reload()
        page.evaluate("ImageOverlay.ready")
        assert coords_close(before,page.evaluate("id=>map.getSource('user-image-'+id).serialize().coordinates",rid))
        assert not page.evaluate("ImageOverlay.addFile(new File(['fake'],'fake.png',{type:'image/png'}))")
        assert not page.evaluate("ImageOverlay.addFile(new File(['svg'],'bad.svg',{type:'image/svg+xml'}))")
        assert not errors,errors
        print("image object: resize, rotate, hide, undo, trash, restore, reload OK",flush=True)
        ctx.close()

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
        page3.wait_for_function("rows.some(r=>r.imageId==='legacy1')")
        actual=page3.evaluate("map.getSource('user-image-'+rows.find(r=>r.imageId==='legacy1').id).serialize().coordinates")
        expected=legacy_coords([37.6173,55.7558],120,80,40)
        assert coords_close(actual,expected),actual
        page3.reload()
        page3.evaluate('ImageOverlay.ready')
        assert page3.evaluate("rows.filter(r=>r.imageId==='legacy1').length===1")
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
