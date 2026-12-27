"""Polygon drawing order, translucent fill, snapping, coordinates and move button."""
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
    # Each consecutive pair joins only adjacent clicks (no random earlier vertex jumps).
    drawn = ev("(()=>{const f=[];drawingFeatures(currentDraft(),f);return f.map(x=>({role:x.properties.role,alpha:x.properties.alpha,edge:x.properties.edge}))})()")
    area = [f for f in drawn if f['role'] == 'area']
    assert len(area) == 1 and abs(area[0]['alpha'] - .32) < 1e-6 and area[0]['edge'] == 1, drawn
    assert ev("!!map.getLayer('shape-outline-halo') && !!map.getLayer('shape-outline')")

    # 2. Clicking the first vertex closes the polygon with the points in click order.
    fx, fy = projected[0]
    p.mouse.move(fx + 9, fy + 6)
    p.wait_for_function("!document.getElementById('snapIndicator').hidden")
    p.mouse.click(fx + 9, fy + 6)
    p.wait_for_function('rows.length===1 && !writing')
    poly = ev("rows[0]")
    assert poly['kind'] == 'polygon' and len(poly['pts']) == 4
    saved_px = ev("rows[0].pts.map(pt=>{const p=map.project(pt);return [p.x,p.y]})")
    for i, (rx, ry) in enumerate(saved_px):
        assert abs(rx - projected[i][0]) < 3 and abs(ry - projected[i][1]) < 3, (i, saved_px, projected)
    assert ev("Math.abs(rowFillAlpha(rows[0])-.32)<1e-6 && Math.abs(rows[0].opacity-100)<1e-9")
    ev("stopShapeEdit()")
    p.wait_for_function("!editId && !mode")

    # 3. Snapping while drawing to an existing pin.
    ev("(async()=>{await commit([...rows,item('pin',[[40.02,50.0]],'Опора')])})()")
    p.wait_for_function('rows.length===2 && !writing')
    ev("choose('polygon')")
    pin_x, pin_y = screen(40.02, 50.0)
    p.mouse.move(pin_x + 7, pin_y - 4)
    p.wait_for_function("!document.getElementById('snapIndicator').hidden")
    assert ev("document.querySelector('#snapIndicator b').textContent.includes('Опора')")
    p.mouse.click(pin_x + 7, pin_y - 4)
    assert ev("route.length===1 && Math.abs(route[0][0]-40.02)<1e-9 && Math.abs(route[0][1]-50.0)<1e-9"), ev('route')
    for lon, lat in [(40.033, 50.005), (40.034, 49.994)]:
        x, y = screen(lon, lat)
        p.mouse.click(x, y)
    p.mouse.click(*screen(40.02, 50.0))
    p.wait_for_function('rows.length===3 && !writing')
    ev("stopShapeEdit()")
    p.wait_for_function("!editId && !mode")

    # 4. Drag a vertex of the first polygon onto the pin: it snaps exactly to the pin.
    poly_id = ev("rows[0].id")
    pin_pos = ev("rows.find(r=>r.kind==='pin').pts[0]")
    ev(f"startShapeEdit(rows.find(r=>r.id==='{poly_id}'))")
    p.wait_for_function(f"editId==='{poly_id}'")
    # Move the polygon first so a vertex is close to the pin (within ~10 px at z13).
    ev(f"""async()=>{{
      const r=rows.find(x=>x.id==='{poly_id}');
      const target=[{pin_pos[0]}-0.006,{pin_pos[1]}+0.002];
      const dx=(target[0]-r.pts[0][0])*111320*Math.cos(r.pts[0][1]*Math.PI/180);
      const dy=(target[1]-r.pts[0][1])*110574;
      await applyObject(Geo.move(Geo.move(r,'X',dx),'Y',dy));
    }}""")
    p.wait_for_function('!writing')
    # Aim the first node just next to the pin.
    tx, ty = screen(*pin_pos)
    node = p.locator('.geo-nodes button:not(.insert)').first
    box = node.bounding_box()
    p.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    p.mouse.down()
    p.mouse.move(tx + 5, ty + 4, steps=6)
    p.wait_for_function("!document.getElementById('snapIndicator').hidden")
    p.mouse.up()
    p.wait_for_function('!writing && !vertexDrag')
    snapped = ev(f"rows.find(r=>r.id==='{poly_id}').pts[0]")
    assert abs(snapped[0] - pin_pos[0]) < 1e-9 and abs(snapped[1] - pin_pos[1]) < 1e-9, (snapped, pin_pos)

    # Pick the second vertex (not the snapped one) by clicking its DOM node.
    nodes = p.locator('.geo-nodes button:not(.insert)')
    nodes.nth(1).click()
    p.wait_for_selector('#vertexLat')
    assert ev("$('vertexCoordRow').dataset.index==='1'")
    p.fill('#vertexLat', '50.003')
    p.locator('#vertexLat').press('Enter')
    p.wait_for_function('!writing')
    p.fill('#vertexLon', '40.03')
    p.locator('#vertexLon').press('Enter')
    p.wait_for_function('!writing')
    p.wait_for_function(f"Math.abs(rows.find(r=>r.id==='{poly_id}').pts[1][1]-50.003)<1e-9 && Math.abs(rows.find(r=>r.id==='{poly_id}').pts[1][0]-40.03)<1e-9")
    # Invalid latitude is rejected and flagged.
    p.fill('#vertexLat', '91')
    p.locator('#vertexLat').press('Enter')
    assert p.get_attribute('#vertexLat', 'aria-invalid') == 'true'
    assert abs(ev(f"rows.find(r=>r.id==='{poly_id}').pts[1][1]") - 50.003) < 1e-9

    p.fill('#vertexLon', 'ошибка')
    p.locator('#vertexLon').press('Enter')
    assert p.get_attribute('#vertexLon', 'aria-invalid') == 'true'
    assert p.get_attribute('#vertexLat', 'aria-invalid') is None
    assert ev("document.activeElement.id==='vertexLon'")
    # Editing one item and selecting a different library row cannot move the old item.
    ev("toggleLibrary(true)")
    pin_id = ev("rows.find(r=>r.kind==='pin').id")
    p.locator(f'#objects .object[data-id="{pin_id}"] .main').click()
    p.click('#moveShape')
    assert ev("editId===selected && editTool==='move' && activeObject().kind==='pin'")

    # 6. Move button works without the pencil edit button.
    ev("stopShapeEdit()")
    p.wait_for_function('!editId')
    ev("toggleLibrary(true)")
    p.locator(f'#objects .object[data-id="{poly_id}"] .main').click()
    assert ev('selected') == poly_id
    p.wait_for_function("!$('moveShape').disabled")
    p.click('#moveShape')
    p.wait_for_function(f"editId==='{poly_id}' && editTool==='move' && !$('editorBar').hidden")
    assert p.get_attribute('#moveShape', 'aria-pressed') == 'true'
    assert ev("document.querySelector('[data-tool=move]').classList.contains('on')")

    # 7. Real area/size survive a move across 40 degrees of latitude (spherical area).
    assert ev(f"""(()=>{{
      const r=rows.find(x=>x.id==='{poly_id}');
      const a=Geo.area(r.pts), b=Geo.bounds(r);
      const moved=Geo.move(r,'Y',4000000);
      const lat=Geo.center(moved)[1];
      return lat>45 && Math.abs(Geo.area(moved.pts)/a-1)<2e-3 &&
        Math.abs(Geo.bounds(moved)[0]/b[0]-1)<.02 && Math.abs(Geo.bounds(moved)[1]/b[1]-1)<.02;
    }})()""")
    # Independent fill and edge, including the endpoints.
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
