"""Path settings: show/hide vertex points in the More menu."""
from playwright.sync_api import sync_playwright

import perf


def make_rows():
    base = {'layerId': 'home', 'folderId': '', 'folder': '', 'note': '', 'favorite': False,
            'hidden': False, 'deleted': False, 'time': 1, 'color': '#2563eb', 'opacity': 100, 'divisions': True}
    return [{
        **base, 'id': 'path1', 'kind': 'path', 'name': 'Путь 1',
        'pts': [[40.10, 50.00], [40.20, 50.05], [40.30, 50.01], [40.40, 50.08], [40.50, 50.04], [40.60, 50.10]]
    }]


def draw_counts(page):
    return page.evaluate("""() => {
      const src=map.getSource('draw');
      const d=src&&src._data;const fs=d?(d.geojson||d).features||[]:[];
      const mine=fs.filter(f=>f.properties&&f.properties.id==='path1');
      return {vertices:mine.filter(f=>f.properties.role==='vertex').length,
        path:mine.filter(f=>f.properties.role==='path').length,
        nodes:[...document.querySelectorAll('.geo-nodes button:not(.insert)')].length};
    }""")


def run(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    srv, _ = perf.start_server()
    try:
        url = f'http://127.0.0.1:{port}/index.html'
        ctx, page, errors = perf.open_page(
            browser, url, perf.Recorder(), library=make_rows(),
            layers={'space': False, 'terrain': False, 'contours': False, 'base': 'satellite'},
            options={'graphicsQuality': 'low', 'startup': 'don'}, viewport=(1280, 780))
        page.evaluate('atlasReady')
        page.set_default_timeout(10000)
        page.evaluate("startShapeEdit(rows.find(r=>r.id==='path1'))")
        page.locator('#editorBar').wait_for(state='visible')
        visibility = page.evaluate("""() => [true,false,undefined].map(showPoints=>{
            const f=JSON.parse(JSON.stringify(feature({...rows[0],showPoints})));
            return [f.properties.showPoints,parseImport(f)[0].showPoints!==false]
        })""")
        assert visibility == [[True, True], [False, False], [None, True]], visibility
        before = draw_counts(page)
        assert before == {'vertices': 6, 'path': 1, 'nodes': 6}, before

        page.click('#more')
        menu = page.locator('#editMore')
        menu.wait_for(state='visible')
        toggle = menu.get_by_role('menuitemcheckbox', name='Показывать точки')
        assert toggle.is_visible() and toggle.get_attribute('aria-checked') == 'true'
        assert menu.get_by_role('menuitemcheckbox', name='Показывать деления').is_visible()
        toggle.click()
        page.wait_for_function("rows.find(r=>r.id==='path1').showPoints===false && !writing", timeout=10000)
        page.wait_for_timeout(150)
        hidden = draw_counts(page)
        assert hidden == {'vertices': 0, 'path': 1, 'nodes': 0}, hidden
        page.screenshot(path=str(perf.ROOT / 'artifacts' / 'path' / 'points-hidden.png'))

        # The setting is persisted on the path row and survives closing the card.
        page.click('#more')
        menu.wait_for(state='visible')
        toggle = menu.get_by_role('menuitemcheckbox', name='Показывать точки')
        assert toggle.get_attribute('aria-checked') == 'false'
        page.evaluate('stopShapeEdit()')
        page.wait_for_function("!editId", timeout=5000)
        closed = draw_counts(page)
        assert closed['vertices'] == 0 and closed['path'] == 1, closed
        stored = page.evaluate("localStorage.getItem('geo.library.v3')")
        assert '"showPoints":false' in stored, stored[:300]

        # Turning points back on restores both map vertices and edit handles.
        page.evaluate("startShapeEdit(rows.find(r=>r.id==='path1'))")
        page.locator('#editorBar').wait_for(state='visible')
        page.click('#more')
        menu.wait_for(state='visible')
        menu.get_by_role('menuitemcheckbox', name='Показывать точки').click()
        page.wait_for_function("rows.find(r=>r.id==='path1').showPoints===true && !writing", timeout=10000)
        page.wait_for_timeout(150)
        shown = draw_counts(page)
        assert shown == {'vertices': 6, 'path': 1, 'nodes': 6}, shown
        assert not errors, errors
        ctx.close()
    finally:
        srv.shutdown()
        browser.close()
    print('path points visibility OK', flush=True)


if __name__ == '__main__':
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            run(pw, port)
        finally:
            srv.shutdown()
