"""Exercise the legend art editor, PDF rendering, and responsive row details."""
import json
from playwright.sync_api import sync_playwright
import test_layers_library as library


def sample_pdf():
    stream = b"1 0 0 rg 10 10 80 80 re f"
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Contents 4 0 R >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
    ]
    doc = bytearray(b"%PDF-1.4\n")
    offsets = []
    for index, obj in enumerate(objects, 1):
        offsets.append(len(doc))
        doc += b"%d 0 obj\n" % index + obj + b"\nendobj\n"
    xref = len(doc)
    doc += b"xref\n0 5\n0000000000 65535 f \n"
    for offset in offsets:
        doc += b"%010d 00000 n \n" % offset
    doc += b"trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % xref
    return bytes(doc)


def exercise(pw, url):
    browser = pw.chromium.launch(channel="msedge")
    page = browser.new_page(viewport={"width": 1800, "height": 960})
    page.set_default_timeout(10000)
    page.route("https://**/*", lambda route: route.abort())
    page.goto(url)
    library.wait_ready(page)
    page.evaluate("openLayerLibrary()")
    cards = page.locator("#luiCards .lui-card")
    row_size = cards.evaluate_all(
        "cards=>cards.filter(c=>Math.abs(c.getBoundingClientRect().top-cards[0].getBoundingClientRect().top)<1).length"
    )
    assert row_size >= 2, row_size
    cards.first.locator("[data-action=details]").click()
    assert page.locator("#luiCards .is-expanded").count() == row_size
    cards.nth(row_size - 1).locator("[data-action=details]").click()
    assert page.locator("#luiCards .is-expanded").count() == 0
    page.click("#luiDone")
    page.evaluate("MapExport.open()")
    page.click("#mapExportLegendEditor")
    dialog = page.locator(".legend-art-editor")
    page.wait_for_function("MapExport.info().legend.sections.length > 0", timeout=5000)
    sections = page.evaluate("MapExport.info().legend.sections")
    assert dialog.locator("[data-items] button").count() >= len(sections)
    assert page.evaluate("""()=>{
      const pair=LegendBlocks.split([{...LegendBlocks.block('symbol','Река',20,30,300,36)}])
      return pair.length===2 && pair[0].w===62 && pair[1].x===92 && pair[1].text==='Река'
    }""")
    dialog.locator("[data-items] button").first.click()
    dialog.get_by_label("Текст", exact=True).fill("Карта")
    columns = dialog.evaluate("""d=>['.legend-art-tools','.legend-art-stage','.legend-art-properties']
        .map(q=>d.querySelector(q).getBoundingClientRect().x)""")
    assert columns[0] < columns[1] < columns[2]
    dialog.get_by_label("Шрифт", exact=True).select_option("Georgia")
    dialog.get_by_label("Начертание", exact=True).select_option("700")
    dialog.get_by_label("Толщина обводки", exact=True).fill("2")
    dialog.locator("[data-grid]").check()
    dialog.get_by_role("button", name="Цвет текста", exact=True).click()
    page.locator("#mapExportColorHex").fill("#117744")
    page.locator("#mapExportColorApply").click()
    assert dialog.locator(".legend-color").first.inner_text() == "#117744"
    dialog.locator("[data-grid]").uncheck()
    dialog.locator('[data-create=rectangle]').click()
    dialog.get_by_text("Заливка с карты",exact=True).click()
    dialog.locator("[data-reject]").click()
    dialog.get_by_text("Заливка с карты",exact=True).click()
    region=dialog.locator(".texture-box")
    bounds=region.bounding_box()
    before=page.evaluate("({z:map.getZoom(),x:map.getCenter().lng})")
    page.mouse.move(bounds["x"]+50,bounds["y"]+24)
    page.mouse.down()
    page.mouse.move(bounds["x"]+150,bounds["y"]+70)
    page.mouse.up()
    page.wait_for_function("x=>map.getCenter().lng!==x",arg=before["x"])
    page.mouse.wheel(0,-240)
    page.wait_for_function("z=>map.getZoom()>z",arg=before["z"])
    assert region.bounding_box() == bounds
    # A pending tile outside the swatch must not block capture of the visible frame.
    page.evaluate("""()=>{
      map.addLayer({id:'qa-swatch',type:'background',paint:{'background-color':'#ee12ac'}})
      window.originalLoaded=map.areTilesLoaded
      map.areTilesLoaded=()=>false
    }""")
    dialog.locator("[data-accept]").click()
    dialog.get_by_text("Вернуть исходную заливку").wait_for(timeout=20000)
    page.evaluate("()=>{map.areTilesLoaded=window.originalLoaded;map.removeLayer('qa-swatch')}")
    page.wait_for_function("""()=>{
      const c=document.querySelector('.legend-paper canvas[aria-label="Холст легенды"]')
      const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data
      let count=0
      for(let i=0;i<pixels.length;i+=4)
        if(pixels[i]===238 && pixels[i+1]===18 && pixels[i+2]===172 && ++count>100)return true
      return false
    }""")
    assert abs(page.evaluate("map.getZoom()")-before["z"])<0.0001
    page.keyboard.press("Control+z")
    dialog.get_by_text("Заливка с карты",exact=True).wait_for()
    page.keyboard.press("Control+y")
    dialog.get_by_text("Вернуть исходную заливку").wait_for()
    dialog.locator("[data-layout] summary").click()
    dialog.get_by_text("Атлас", exact=True).click()
    dialog.locator("[data-items] button").first.click()
    dialog.get_by_label("Отметки 1", exact=True).fill("2500")
    dialog.locator("[data-insert] summary").click()
    dialog.get_by_text("+ Знак и подпись", exact=True).click()
    dialog.locator("[data-icons] summary").click()
    dialog.locator(".legend-icons").get_by_text("Река", exact=True).click()
    dialog.locator("[data-items] button").last.click()
    assert dialog.get_by_label("Текст", exact=True).input_value() == "Дорога"
    x = dialog.get_by_label("X", exact=True)
    old_x = x.input_value()
    x.fill("230")
    page.keyboard.press("Control+z")
    assert x.input_value() == old_x
    page.keyboard.press("Control+y")
    assert x.input_value() == "230"
    dialog.locator("[data-insert] summary").click()
    dialog.get_by_text("Обвести на карте").click()
    studio = dialog.locator(".legend-studio")
    box = studio.locator("canvas").bounding_box()
    page.mouse.move(box["x"]+10, box["y"]+10)
    page.mouse.down()
    page.mouse.move(box["x"]+90, box["y"]+95, steps=10)
    page.mouse.up()
    studio.get_by_text("Применить").click()
    dialog.get_by_text("Мой знак", exact=False).first.wait_for()
    dialog.evaluate("""async el=>{
      const c=document.createElement('canvas'), g=c.getContext('2d')
      g.fillStyle='green';g.fillRect(0,0,300,150)
      const dt=new DataTransfer()
      dt.items.add(new File([await new Promise(r=>c.toBlob(r))],'forest.png',{type:'image/png'}))
      el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt}))
    }""")
    dialog.get_by_text("Кадрировать").click()
    studio.locator("input").fill("2")
    studio.get_by_text("Применить").click()
    dialog.get_by_text("Образец с подписью").click()
    studio.get_by_text("Применить").click()
    dialog.get_by_label("Текст", exact=True).fill("Лесной массив")
    page.keyboard.press("Control+z")
    assert dialog.get_by_label("Текст", exact=True).input_value() == "Лес"
    page.keyboard.press("Control+y")
    assert dialog.get_by_label("Текст", exact=True).input_value() == "Лесной массив"
    page.keyboard.press("Control+z")
    page.keyboard.press("Control+Shift+z")
    assert dialog.get_by_label("Текст", exact=True).input_value() == "Лесной массив"
    dialog.locator("[data-save]").click()
    assert page.evaluate("""async()=>{
      const b=await MapExport.exportBlob()
      return b.size>1000 && b.type==='image/png'
    }""")
    items = page.evaluate("JSON.parse(localStorage['geo.legendArtwork.v1']).items")
    assert [a['type'] for a in items[-2:]] == ['image','text']
    assert all(not a.get('text') for a in items if a['type']=='symbol')
    page.click("#mapExportLegendEditor")
    dialog.locator("[data-layout] summary").click()
    dialog.get_by_text("Сохранённая", exact=True).click()
    dialog.get_by_text("Лесной массив", exact=False).first.wait_for()
    for data in [b"bad", bytes(12*1024*1024+1)]:
        dialog.locator('input[type=file]').set_input_files(
            {"name": "bad.png", "mimeType": "image/png", "buffer": data}
        )
        dialog.locator("output").filter(has_text="Не удалось открыть файл").wait_for()
    dialog.locator("[data-layout] summary").click()
    dialog.get_by_text("Чистый лист", exact=True).click()
    dialog.locator("[data-insert] summary").click()
    dialog.locator('[data-add="circle"]').click()
    surface = dialog.locator(".legend-art-stage canvas[aria-label='Холст легенды']")
    box = surface.bounding_box()
    left, top = box["x"], box["y"]
    def move(x1, y1, x2, y2):
        page.mouse.move(left+x1, top+y1)
        page.mouse.down()
        page.mouse.move(left+x2, top+y2, steps=6)
        page.mouse.up()
    move(-10, 70, 90, 70)
    move(40, 40, 104, 40)
    x = dialog.get_by_label("X", exact=True)
    assert x.input_value() == "90"
    page.keyboard.press("Control+z")
    assert x.input_value() == "24"
    page.keyboard.press("Control+y")
    assert x.input_value() == "90"
    page.keyboard.down("Alt")
    move(106, 40, 109, 40)
    page.keyboard.up("Alt")
    assert x.input_value() == "93"
    page.keyboard.press("Control+z")
    move(130, -10, 130, 120)
    move(90, 160, 180, 160)
    page.keyboard.press("Control+z")
    move(90, 170, 190, 170)
    move(190, 170, -10, 170)
    page.keyboard.press('Control+z')
    page.keyboard.press('Control+z')
    move(138, 72, 179, 118)
    assert dialog.get_by_label("Высота", exact=True).input_value() == "96"
    page.keyboard.press("Control+z")
    dialog.locator("[data-guides]").click()
    assert not dialog.locator("[data-guides]").is_checked()
    dialog.locator("[data-guides]").click()
    dialog.locator("[data-insert] summary").click()
    dialog.locator('[data-add="line"]').click()
    dialog.get_by_label("Толщина обводки",exact=True).fill("2")
    move(40, 40, 80, 40)
    assert x.input_value() == "66"
    page.keyboard.press("Control+z")
    dialog.locator("[data-insert] summary").click()
    dialog.locator('[data-add="text"]').click()
    dialog.get_by_label("Текст", exact=True).fill("Legend test")
    dialog.locator('input[type=file]').set_input_files(
        {"name": "sample.pdf", "mimeType": "application/pdf", "buffer": sample_pdf()}
    )
    try:
        dialog.locator('[data-items] button').nth(3).wait_for()
    except Exception:
        print(dialog.locator('output').inner_text(), flush=True)
        raise
    dialog.locator("[data-save]").click()
    page.reload()
    library.wait_ready(page)
    state = json.loads(page.evaluate("localStorage['geo.legendArtwork.v1']"))
    assert state["enabled"] and [item["type"] for item in state["items"]] == [
        "circle", "line", "text", "image"
    ], state
    assert state["items"][0]["x"] == 90
    assert state["guides"] == {"x": [90], "y": [120]}
    assert state["items"][0]["h"] == 52
    assert page.evaluate("""()=>{
      const c=new OffscreenCanvas(480,560), ctx=c.getContext('2d');
      LegendEditor.draw(ctx);
      return ctx.getImageData(90,510,1,1).data[3]===0 &&
             ctx.getImageData(240,510,1,1).data[3]===0 &&
             ctx.getImageData(460,120,1,1).data[3]===0
    }""")
    pixel = page.evaluate("""async()=>{
      const item=JSON.parse(localStorage['geo.legendArtwork.v1']).items[3];
      await LegendEditor.imageFor(item.src).decode();
      const c=new OffscreenCanvas(LegendEditor.width,LegendEditor.height);
      const x=c.getContext('2d');LegendEditor.draw(x);
      return Array.from(x.getImageData(item.x+item.w/2,item.y+item.h/2,1,1).data);
    }""")
    assert pixel[0] > 230 and pixel[1] < 30 and pixel[2] < 30 and pixel[3] == 255, pixel
    page.evaluate("""()=>{
        window.parts=['osm','opentopo'].flatMap(id=>[
          {kind:'heading',id:'layer:'+id,label:id},
          {kind:'symbol',id:id+':s0',shape:'line',color:'#077337',label:'Road '+id}
        ]);
        LegendEditor.open(()=>{},parts,true)
    }""")
    for layer in ['osm','opentopo']:
        dialog.locator('[data-items] button').filter(has_text='Road '+layer).click()
        dialog.get_by_label('Текст',exact=True).fill('Edited '+layer)
    dialog.locator('[data-save]').click()
    page.wait_for_selector('.legend-art-editor',state='detached')
    parts=page.evaluate("parts")
    page.reload()
    library.wait_ready(page)
    page.evaluate("sections=>{window.parts=sections}",parts)
    for layer in ['osm','opentopo']:
        result=page.evaluate("""id=>LegendEditor.forMap(parts.filter(s=>s.id.includes(id)),true).items.map(a=>a.text)""",layer)
        assert [x for x in result if x and x.startswith('Edited')] == ['Edited '+layer],result
    print(f"Legend PDF pixel and draggable scene persistence OK, row size {row_size}")
    browser.close()


if __name__ == "__main__":
    server, port = library.start_server()
    try:
        with sync_playwright() as pw:
            exercise(pw, f"http://127.0.0.1:{port}/index.html")
    finally:
        server.shutdown()
