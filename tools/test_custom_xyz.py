import sys
from test_layers_library import start_server, sync_playwright, wait_ready, APP

srv, port = start_server()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    page = browser.new_page()
    page.set_default_timeout(6000)
    page.on("pageerror", lambda e: print("ERROR", str(e)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto(f"http://127.0.0.1:{port}/index.html")
    wait_ready(page)
    page.evaluate("document.getElementById('imageObjects').click()")
    page.wait_for_selector("#imageOverlaySection")
    drag=page.evaluate_handle("""async()=>{
      const transfer=new DataTransfer();
      const blob=await (await fetch('data/layer-previews/usgs-quakes.png')).blob();
      transfer.items.add(new File([blob],'test.png',{type:'image/png'}));
      return transfer
    }""")
    def drop_at(selector):
        for event in ('dragenter','dragover','drop'):
            page.dispatch_event(selector,event,{'dataTransfer':drag})
        assert page.is_hidden('#importDropOverlay')
    page.dispatch_event('#map','dragenter',{'dataTransfer':drag})
    assert page.is_visible('#importDropOverlay')
    page.keyboard.press('Escape')
    assert page.is_hidden('#importDropOverlay')
    drop_at('#imageOverlaySection')
    page.wait_for_function('ImageOverlay.list().length===1')
    page.click(".io-heading button")
    drop_at('#map')
    page.wait_for_function('ImageOverlay.list().length===2')
    page.click(".io-heading button")
    page.click("#layersBtn")
    page.click("#moreLayersBtn")
    page.click("#luiAddXYZ")
    for field, value in dict(title="Test",source="Test",license="CC0",urlTemplate="https://example.org/{z}/{x}/{y}.png",legendText="#ff2200 Test").items():
        page.fill(".xyz-editor [name="+field+"]",value)
    box=page.locator('.xyz-editor').bounding_box()
    print(box,flush=True)
    assert box['width']>box['height']
    drop_at('.xyz-cover')
    page.wait_for_selector(".xyz-editor img")
    page.click(".xyz-editor [type=submit]")
    page.wait_for_selector('.lui-card[data-id^="custom-"]')
    page.reload()
    wait_ready(page)
    assert page.evaluate("Object.values(OPEN_RASTERS).some(x=>x.custom && x.legend[0].label==='Test' && map.getLayer(x.id))")
    live="--live" in sys.argv
    responses=[]
    page.on("response", lambda r: responses.append(r.status) if r.url.startswith("https://vector.openstreetmap.org/") else None)
    page.route("https://vector.openstreetmap.org/**",lambda r:r.continue_() if live else r.fulfill(status=200,body=b'',content_type="application/x-protobuf"))
    page.evaluate("preferences.base='osm';applyLayers();map.jumpTo({zoom:8,pitch:0})")
    page.wait_for_function("map.getSource('osm') && map.isSourceLoaded('osm')")
    result=page.evaluate('''async()=>{
        const src=map.getSource('osm'),size=src.tileSize;
        const frame=await ExportTiles.capture(map,9,new AbortController().signal,()=>{},async()=>({
          ids:map.style.tileManagers.osm.getRenderableIds().map(id=>map.style.tileManagers.osm.getTileByID(id).tileID.canonical.z)
        }));
        return [frame.tiles.name,frame.ids.length,[...new Set(frame.ids)],src.tileSize===size]
    }''')
    print(result)
    assert result[1]>0 and 9 in result[2] and result[3]
    if live:
        print(responses)
        assert 200 in responses
    print("OK")
    browser.close()
srv.shutdown()
