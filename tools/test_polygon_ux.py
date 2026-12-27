"""Polygon drawing order, translucent fill, coordinates and toolbar cleanup."""
from pathlib import Path
import perf
from playwright.sync_api import sync_playwright


def run(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, p, errors = perf.open_page(browser, url, perf.Recorder(), library=[],
                                    layers={'space': False, 'terrain': False, 'contours': False})
    ev = p.evaluate
    ev('atlasReady')
    p.wait_for_function('typeof map !== "undefined" && map.loaded()')
    ev("map.jumpTo({center:[40,50],zoom:13,pitch:0,bearing:0})")
    p.wait_for_timeout(150)
    # Removed by request: snapping magnet and top-toolbar move button.
    assert p.locator('#snapToggle').count() == 0 and p.locator('#moveShape').count() == 0
    assert p.locator('#snapIndicator').count() == 0

    def screen(lon, lat):
        pt = ev(f"(()=>{{const p=map.project([{lon},{lat}]);return [p.x,p.y]}})()")
        return pt[0], pt[1]

    # 1. Draw a polygon point by point: every new click appends after the previous point.
    ev("choose('polygon')")
    clicks = [(40.015, 50.008), (40.035, 50.009), (40.036, 49.992), (40.012, 49.991)]
    for lon, lat in clicks:
        x, y = screen(lon, lat)
        p.mouse.click(x, y)
    assert ev('route.length') == 4, ev('route')
    projected = [screen(*c) for c in clicks]
    route_px = ev("route.map(pt=>{const p=map.project(pt);return [p.x,p.y]})")
    for i, (rx, ry) in enumerate(route_px):
        assert abs(rx - projected[i][0]) < 3 and abs(ry - projected[i][1]) < 3, (i, route_px, projected)
    drawn = ev("(()=>{const f=[];drawingFeatures(currentDraft(),f);return f.map(x=>({role:x.properties.role,alpha:x.properties.alpha,edge:x.properties.edge}))})()")
    area = [f for f in drawn if f['role'] == 'area']
    assert len(area) == 1 and abs(area[0]['alpha'] - .32) < 1e-6 and area[0]['edge'] == 1, drawn
    assert ev("!!map.getLayer('shape-outline-halo') && !!map.getLayer('shape-outline')")

    # 2. Clicking the first vertex completes the polygon with points in click order.
    p.locator('.geo-nodes button:not(.insert)').first.click()
    p.wait_for_function('rows.length===1 && !writing')
    poly = ev("rows[0]")
    assert poly['kind'] == 'polygon' and len(poly['pts']) == 4
    saved_px = ev("rows[0].pts.map(pt=>{const p=map.project(pt);return [p.x,p.y]})")
    for i, (rx, ry) in enumerate(saved_px):
        assert abs(rx - projected[i][0]) < 3 and abs(ry - projected[i][1]) < 3, (i, saved_px, projected)
    assert ev("Math.abs(rowFillAlpha(rows[0])-.32)<1e-6 && Math.abs(rows[0].opacity-100)<1e-9")
    ev("stopShapeEdit()")
    p.wait_for_function("!editId && !mode")
    poly_id = ev("rows[0].id")

    # 3. Free vertex drag without snapping.
    ev(f"startShapeEdit(rows.find(r=>r.id==='{poly_id}'))")
    p.wait_for_function(f"editId==='{poly_id}'")
    node = p.locator('.geo-nodes button:not(.insert)').nth(1)
    box = node.bounding_box()
    before = ev(f"rows.find(r=>r.id==='{poly_id}').pts[1]")
    p.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    p.mouse.down()
    p.mouse.move(box['x'] + box['width'] / 2 + 35, box['y'] + box['height'] / 2 - 25, steps=6)
    p.mouse.up()
    p.wait_for_function('!writing && !vertexDrag')
    after = ev(f"rows.find(r=>r.id==='{poly_id}').pts[1]")
    assert after != before
    assert ev(f"rows.find(r=>r.id==='{poly_id}').pts.length") == 4

    # 4. Exact vertex coordinates and vertex arrow layout.
    p.locator('.geo-nodes button:not(.insert)').nth(1).click()
    p.wait_for_selector('#vertexLat')
    assert ev("$('vertexCoordRow').dataset.index==='1'")
    geo = ev("""()=>{const row=$('vertexCoordRow'),fields=row.querySelector('.vertexCoordFields');
      const a=row.querySelector('.editRowLabel').getBoundingClientRect(),b=fields.getBoundingClientRect();
      const kids=[...fields.children].map(el=>el.getBoundingClientRect());
      return {labelSingle:a.height<26,rowH:row.getBoundingClientRect().height,fieldsH:b.height,
        sameLine:kids.every(k=>Math.abs(k.top-kids[0].top)<4),inside:kids.every(k=>k.right<=row.getBoundingClientRect().right+1)}}""")
    assert geo['labelSingle'] and geo['sameLine'] and geo['inside'] and geo['rowH'] < 80, geo
    p.fill('#vertexLat', '50.003')
    p.locator('#vertexLat').press('Enter')
    p.wait_for_function('!writing')
    p.fill('#vertexLon', '40.03')
    p.locator('#vertexLon').press('Enter')
    p.wait_for_function('!writing')
    p.wait_for_function(f"Math.abs(rows.find(r=>r.id==='{poly_id}').pts[1][1]-50.003)<1e-9 && Math.abs(rows.find(r=>r.id==='{poly_id}').pts[1][0]-40.03)<1e-9")
    p.fill('#vertexLat', '91')
    p.locator('#vertexLat').press('Enter')
    assert p.get_attribute('#vertexLat', 'aria-invalid') == 'true'
    assert abs(ev(f"rows.find(r=>r.id==='{poly_id}').pts[1][1]") - 50.003) < 1e-9
    p.fill('#vertexLon', 'ошибка')
    p.locator('#vertexLon').press('Enter')
    assert p.get_attribute('#vertexLon', 'aria-invalid') == 'true'
    assert p.get_attribute('#vertexLat', 'aria-invalid') is None
    assert ev("document.activeElement.id==='vertexLon'")

    # 5. Real area/size survive a move across 40 degrees of latitude (spherical area).
    assert ev(f"""(()=>{{
      const r=rows.find(x=>x.id==='{poly_id}');
      const a=Geo.area(r.pts), b=Geo.bounds(r);
      const moved=Geo.move(r,'Y',4000000);
      const lat=Geo.center(moved)[1];
      return lat>45 && Math.abs(Geo.area(moved.pts)/a-1)<2e-3 &&
        Math.abs(Geo.bounds(moved)[0]/b[0]-1)<.02 && Math.abs(Geo.bounds(moved)[1]/b[1]-1)<.02;
    }})()""")
    # 6. Independent fill and edge, including the endpoints.
    for value in (0, 32, 50, 100):
        p.click('#barColor')
        p.fill('#objectColor [name=opacity]', str(value))
        p.locator('#objectColor').get_by_role('button', name='Применить').click()
        p.wait_for_function("!writing && !$('objectColor')")
        assert ev("rowFillAlpha(activeObject())") == value / 100
        assert ev("activeObject().strokeOpacity") == 100
    p.reload()
    ev('atlasReady')
    assert ev(f"rows.find(r=>r.id==='{poly_id}').fillOpacity") == 100
    assert not errors, errors
    Path('artifacts').mkdir(exist_ok=True)
    p.screenshot(path='artifacts/polygon-ux.png')
    browser.close()
    print('polygon UX OK')


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        srv.shutdown()
