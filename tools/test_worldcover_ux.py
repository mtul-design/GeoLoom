"""WorldCover: non-modal draggable layer settings and floating legend with map interaction."""
import re
import perf
from playwright.sync_api import sync_playwright


def run(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, p, errors = perf.open_page(browser, url, perf.Recorder(), library=[],
                                    extra_init="""if (!localStorage.getItem('geo.layers'))
                                    localStorage.setItem('geo.layers', JSON.stringify({space:false,terrain:false,contours:false}));""")
    ev = p.evaluate
    ev('atlasReady')
    p.wait_for_function('typeof map !== "undefined" && map.loaded()')
    ev("map.jumpTo({center:[40,50],zoom:8,pitch:0,bearing:0}); 0")
    p.wait_for_timeout(120)
    p.click('#layersBtn')
    assert p.locator('#layers').is_visible()

    # A fully opaque OpenTopoMap may suppress only lower layers.
    ev("Object.assign(preferences,{opentopo:true,worldcover:true,stackOrder:['worldcover','opentopo']});applyLayers()")
    assert not ev("!!map.getLayer('worldcover')")
    ev('''() => {
      const input=document.querySelector('[data-layer="worldcover"] .stack-rank');
      input.value=document.querySelector('[data-layer="opentopo"] .stack-rank').value;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }''')
    above = "map.getLayersOrder().indexOf('worldcover') > map.getLayersOrder().indexOf('opentopo') && !!map.getLayer('opentopo')"
    assert ev(above)
    p.reload()
    ev('atlasReady')
    p.wait_for_function(above)
    ev("Object.assign(preferences,{opentopo:false,worldcover:false});applyLayers()")
    if not p.locator('#layers').is_visible():
        p.click('#layersBtn')
    # Quick legend access in the WorldCover row (group is collapsed by default).
    if not p.locator('.lui-qrow[data-layer="worldcover"]').is_visible():
        p.locator('.lui-qgroup[data-qgroup="data"]>summary').click()
    wc_row = p.locator('.lui-qrow[data-layer="worldcover"]')
    assert wc_row.locator('.legendBtn').is_visible()
    wc_row.locator('.legendBtn').click()
    p.wait_for_selector('#wcLegend:not([hidden])')
    assert p.locator('#wcLegendGrid span').count() == 11
    assert 'Деревья' in p.locator('#wcLegendGrid').inner_text()
    assert ev("$('wcLegend').matches(':modal')===false")
    assert not ev("document.body.inert")
    # Drag the legend window.
    hb = p.locator('#wcLegend .floatingLegendHead').bounding_box()
    before = p.locator('#wcLegend').bounding_box()
    p.mouse.move(hb['x'] + 40, hb['y'] + 10)
    p.mouse.down()
    p.mouse.move(hb['x'] + 160, hb['y'] + 90, steps=5)
    p.mouse.up()
    after = p.locator('#wcLegend').bounding_box()
    assert abs(after['x'] - (before['x'] + 120)) < 4 and abs(after['y'] - (before['y'] + 80)) < 4, (before, after)
    # Internal button in the WorldCover settings toggles the same legend.
    if not p.locator('#layers').is_visible():
        p.click('#layersBtn')
        p.wait_for_selector('#layers:not([hidden])')
    wc_row.locator('[data-quick-settings="worldcover"]').click()
    p.wait_for_selector('#layerDetails[open]')
    assert ev("$('layerDetails').matches(':modal')===false"), 'layer settings must be non-modal'
    assert p.locator('#legendShortcut').get_attribute('aria-pressed') == 'true'
    p.click('#legendShortcut')
    p.wait_for_function("$('wcLegend').hidden && $('legendShortcut').getAttribute('aria-pressed')==='false'")
    p.click('#legendShortcut')
    p.wait_for_function("!$('wcLegend').hidden")
    # Drag the layer details window by its header.
    db = p.locator('#layerDetails').bounding_box()
    h = p.locator('#layerDetails .libtitle').bounding_box()
    p.mouse.move(h['x'] + 30, h['y'] + 12)
    p.mouse.down()
    p.mouse.move(h['x'] + 30 - 140, h['y'] + 12 + 30, steps=4)
    p.mouse.up()
    db2 = p.locator('#layerDetails').bounding_box()
    assert db2['x'] < db['x'] - 100, (db, db2)
    # Map pan and wheel zoom work while the non-modal window is open.
    if p.locator('#layers').is_visible():
        p.click('#hideLayers')
    def free_point():
        r = p.locator('#layerDetails').bounding_box()
        x = r['x'] + r['width'] + 120
        if x > 1240:
            x = r['x'] - 120
        y = 420
        return x, y
    c0 = ev('map.getCenter().toArray()')
    x, y = free_point()
    p.mouse.move(x, y)
    p.mouse.down()
    p.mouse.move(x + 90, y + 50, steps=5)
    p.mouse.up()
    p.wait_for_timeout(150)
    c1 = ev('map.getCenter().toArray()')
    assert c0 != c1, (c0, c1)
    assert p.locator('#layerDetails').evaluate('el=>el.open')
    z0 = ev('map.getZoom()')
    x, y = free_point()
    p.mouse.move(x, y)
    p.mouse.wheel(0, -400)
    p.wait_for_timeout(500)
    assert ev('map.getZoom()') > z0 + 0.2, (z0, ev('map.getZoom()'))
    # Opacity slider in the open window still updates the layer.
    ev("$('worldcover').click()")
    p.wait_for_function("!!map.getLayer('worldcover')")
    ev("$('worldcoverOpacity').value='45';$('worldcoverOpacity').onchange()")
    assert abs(ev("map.getPaintProperty('worldcover','raster-opacity')") - 0.45) < 0.01
    # A modeless details window must not consume editor shortcuts on the map.
    ev("choose('path');addVertex([40,50]);addVertex([40.01,50]);map.getCanvas().focus()")
    p.keyboard.press('Control+z')
    p.wait_for_function("route.length===1 && $('layerDetails').open")
    p.keyboard.press('Control+y')
    p.wait_for_function("route.length===2")
    p.keyboard.press('Enter')
    p.wait_for_function("!!editId && !writing")
    ev("stopShapeEdit()")
    # Escape closes the window, then the legend; map keeps working.
    p.keyboard.press('Escape')
    p.wait_for_function("!$('layerDetails').open")
    assert not ev("$('wcLegend').hidden")
    p.keyboard.press('Escape')
    p.wait_for_function("$('wcLegend').hidden")
    # Reload restores the legend independently of the layer options.
    ev('toggleWcLegend(true)')
    p.reload()
    ev('atlasReady')
    restored = p.locator('#wcLegend').bounding_box()
    assert abs(restored['x'] - after['x']) <= 2 and abs(restored['y'] - after['y']) <= 2
    p.click('#wcLegendClose')
    assert ev("$('wcLegend').hidden")
    # Legend close button and persistent position.
    p.keyboard.press('Escape')  # close layers panel if open
    assert not errors, errors
    ctx.close()
    browser.close()
    print('worldcover UX OK')


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        srv.shutdown()
