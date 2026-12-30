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
    dialog.locator('[data-add="circle"]').click()
    dialog.get_by_label("X", exact=True).fill("90")
    dialog.locator('[data-add="line"]').click()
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
    pixel = page.evaluate("""async()=>{
      const item=JSON.parse(localStorage['geo.legendArtwork.v1']).items[3];
      await LegendEditor.imageFor(item.src).decode();
      const c=new OffscreenCanvas(LegendEditor.width,LegendEditor.height);
      const x=c.getContext('2d');LegendEditor.draw(x);
      return Array.from(x.getImageData(item.x+item.w/2,item.y+item.h/2,1,1).data);
    }""")
    assert pixel[0] > 230 and pixel[1] < 30 and pixel[2] < 30 and pixel[3] == 255, pixel
    print(f"Legend PDF pixel and draggable scene persistence OK, row size {row_size}")
    browser.close()


if __name__ == "__main__":
    server, port = library.start_server()
    try:
        with sync_playwright() as pw:
            exercise(pw, f"http://127.0.0.1:{port}/index.html")
    finally:
        server.shutdown()
