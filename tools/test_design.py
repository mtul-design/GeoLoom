from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
catalog = root / "docs/design/index.html"
assert catalog.exists(), "Missing offline catalog"
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge")
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto(catalog.as_uri())
    assert page.locator(".glyph").count() == 30
    assert page.locator("article").count() >= 50
    print(page.locator("article").count(), "examples")
    for theme in ("light", "dark"):
        page.locator("#theme").click()
        assert page.locator("html").get_attribute("data-theme") == theme
        for size in (32, 44):
            assert page.locator(f".size{size}").bounding_box()["height"] == size
    page.fill("#filter", "Компас")
    assert set(page.locator("article:visible h3").all_text_contents()) == {"Справка", "Компас и масштаб"}
    page.fill("#filter", "zzzzzz")
    assert page.locator("article:visible").count() == 0
    page.fill("#filter", "")
    assert page.locator(".menu-sep").first.bounding_box()["height"] == 1
    page.locator("article").filter(has_text="Выбор слоя · радио").locator("#osm").click()
    assert page.locator("article").filter(has_text="Выбор слоя · радио").locator("#osm").get_attribute("aria-pressed") == "true"
    page.set_viewport_size({"width": 390, "height": 800})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    browser.close()
