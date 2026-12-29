"""Exercise surface modes in an isolated browser, including a concave prism."""
import io
import math
from PIL import Image
import perf
from playwright.sync_api import sync_playwright


def run(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
        perf.Recorder(), layers=dict(space=False, terrain=False, contours=False))
    ev = page.evaluate
    ev('atlasReady')
    page.set_default_timeout(6000)
    assert ev("""async()=>{
      map.jumpTo({center:[38.001,45.001],zoom:15,pitch:40});
      const p=item('polygon',[[38,45],[38.002,45],[38.002,45.001],[38.001,45.001],
        [38.001,45.002],[38,45.002]],'L');
      return await commit([p,...Object.keys(SHAPES).map(k=>makeShape(k,false,[38,45]))])
    }""")
    for i in [1, 2, 3, 4, 5, 6, 0]:
        assert ev('i=>startShapeEdit(rows[i])', i)
        if ev("activeObject().baseMode==='sea'"):
            page.click('#followTerrain')
            page.wait_for_function("activeObject().baseMode==='terrain'")
        assert page.is_checked('#followTerrain')
        page.click('#followTerrain')
        page.wait_for_function('activeObject().followTerrain===false')
        assert ev('parseImport(feature(activeObject()))[0].followTerrain===false')
    assert ev('''()=>{
      const f=GeoScene.vertexPlane(rows[0]), p=rows[0].pts[2];
      return f.position(f.screen(p)).every((v,i)=>Math.abs(p[i]-v)<1e-8)
    }''')
    print('flat shapes OK')
    page.click('#polygonVolume')
    page.wait_for_function('rows[0].threeD && editTool==="move"')
    assert ev("applyObject(Geo.rotateLocal(rows[0],'Z',90))")
    page.wait_for_function("document.querySelector('[data-axis=X] circle')?.cy.baseVal.value < -70")
    badge = page.locator('[data-axis=X] circle').bounding_box()
    x, y = badge['x']+10, badge['y']+10
    origin = ev('Geo.center(rows[0])')
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x, y-28, steps=5)
    page.mouse.up()
    page.wait_for_function('Geo.center(rows[0])[1]>45.00101')
    assert abs(ev('Geo.center(rows[0])[0]')-origin[0]) < 1e-7
    print('rotated X drag OK')
    page.fill('#dimZ', '42')
    page.press('#dimZ', 'Enter')
    page.wait_for_function('rows[0].height===42')
    assert ev('undoLast()') is not False
    page.wait_for_function('rows[0].height===20')
    ev('redoLast()')
    page.wait_for_function('rows[0].height===42')
    assert ev("""()=>{
      const f=feature(rows[0]), p=parseImport(f)[0];
      if(!p.threeD||p.height!==42||Math.abs(p.q[3]-Math.SQRT1_2)>1e-6)return false;
      f.properties.height=-1;
      try{parseImport(f);return false}catch{return true}
    }""")
    page.reload()
    ev('atlasReady')
    assert ev('rows[0].height===42 && rows[0].threeD && startShapeEdit(rows[0])')
    page.click('#polygonVolume')
    page.wait_for_function('!rows[0].threeD')
    assert not page.is_checked('#followTerrain')
    assert ev('rows[0].pts.length===6 && !rows.some(r=>r.followTerrain!==false)')
    assert not errors, errors
    print('prism, history, GeoJSON, reload OK')
    ctx.close()
    for size in (256, 512):
        dem = Image.new('RGB', (size, size))
        for y in range(size):
            z = 500 - y*256//size
            dem.paste((128+z//256, z%256, 0), (0, y, size, y+1))
        buf = io.BytesIO()
        dem.save(buf, 'PNG')
        perf.MOCK_DEM[f'p{size}'] = buf.getvalue()
    ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
        perf.Recorder(), layers=dict(space=False, terrain=True, contours=False))
    ev = page.evaluate
    ev('atlasReady')
    lat = math.degrees(math.atan(math.sinh(math.pi*(1-2*1478.5/4096))))
    ev('lat=>map.jumpTo({center:[38.398,lat],zoom:15,pitch:55})', lat)
    page.wait_for_function('terrainActive && demReady')
    perf.wait_ready_idle(page)
    assert ev('''async lat=>{
      const pts=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>[38.398+x*.001,lat+y*.001]);
      const r=item('polygon',pts,'Slope');
      return Math.abs(GeoScene.elevation(pts[0])-GeoScene.elevation(pts[2]))>1 &&
        await commit([r]) && startShapeEdit(rows[0])
    }''', lat)
    page.click('#followTerrain')
    page.wait_for_function('rows[0].followTerrain===false')
    page.wait_for_function('''()=>{
      const r=rows[0], f=GeoScene.vertexPlane(r);
      return GeoScene.hit(f.screen(Geo.center(r)))===r.id
    }''', timeout=8000)
    assert ev('''()=>{
      const r=rows[0], f=GeoScene.vertexPlane(r);
      return r.pts.some(p=>Math.abs(f.screen(p).y-map.project(p).y)>1)
    }''')
    assert not errors, errors
    print('flat surface on slope OK')
    browser.close()


if __name__ == '__main__':
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, port)
    finally:
        server.shutdown()
