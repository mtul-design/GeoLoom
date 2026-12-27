"""Integrated checks for the My Objects tree, selection mode and layers/folders organizer."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import perf
from playwright.sync_api import sync_playwright

TYPES = [
    {'id': 'tempC', 'name': 'Температура, °C', 'icon': '🌡'},
    {'id': 'humidity', 'name': 'Влажность, %', 'icon': '💧'},
    {'id': 'elev', 'name': 'Высота, м', 'icon': '⛰'},
]


def row(rid, kind, name, layer, folder, folder_name, time, **extra):
    base = {'id': rid, 'kind': kind, 'pts': [[40.2, 50.2]], 'name': name, 'layerId': layer,
            'folderId': folder, 'folder': folder_name, 'note': '', 'favorite': False,
            'hidden': False, 'deleted': False, 'time': time, 'color': '#2563eb', 'opacity': 100}
    base.update(extra)
    return base


def payload():
    rows = [
        row('pin1', 'pin', 'Точка 4', 'field', 'exp', 'Экспедиция', 8, favorite=True),
        row('poly1', 'polygon', 'Полигон 2', 'field', 'exp', 'Экспедиция', 7,
            pts=[[40.1, 50.1], [40.3, 50.1], [40.3, 50.3], [40.1, 50.3]]),
        row('line9', 'line', 'Линия 9', 'field', 'routes', 'Маршруты', 6, pts=[[40, 50], [41, 50]]),
        row('rect2', 'rectangle', 'Прямоугольник 2', 'stock', 'warehouse', 'Склад', 4,
            shape='rectangle', pts=[[40.5, 50.8]], width=1200, depth=800, size=500, height=0, base=0,
            baseMode='sea', angle=0, q=[0, 0, 0, 1], sides=6),
        row('circle1', 'circle', 'Круг 1', 'stock', 'warehouse', 'Склад', 3, hidden=True,
            shape='circle', pts=[[40.4, 50.4]], width=800, depth=800, size=200, height=0, base=0,
            baseMode='sea', angle=0, q=[0, 0, 0, 1]),
        row('cyl1', 'circle', 'Цилиндр 1', 'stock', '', '', 2, shape='circle', threeD=True,
            pts=[[40.8, 50.2]], width=1000, depth=600, size=400, height=300, base=10,
            baseMode='sea', angle=0, q=[0, 0, 0, 1]),
        row('sample', 'pin', 'Проба №3', 'field', '', '', 1),
    ]
    return {
        'version': 3,
        'book': {
            'layers': [{'id': 'field', 'name': 'Полевые работы'}, {'id': 'stock', 'name': 'Склад и логистика'}],
            'folders': [{'id': 'exp', 'layerId': 'field', 'name': 'Экспедиция'},
                        {'id': 'routes', 'layerId': 'field', 'name': 'Маршруты'},
                        {'id': 'warehouse', 'layerId': 'stock', 'name': 'Склад'}],
            'activeLayer': 'field', 'activeFolder': '', 'types': TYPES,
        },
        'rows': rows,
    }


def seed_js(data):
    return "try{if(!localStorage.getItem('geo.library.v3'))localStorage.setItem('geo.library.v3',%s)}catch{}" % json.dumps(
        json.dumps(data, ensure_ascii=False, separators=(',', ':')))


def open_atlas(pw, url, data=None):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(
        browser, url, perf.Recorder(),
        layers={'space': False, 'terrain': False, 'contours': False},
        viewport=(1280, 800), extra_init=seed_js(data or payload()))
    page.evaluate('atlasReady')
    page.click('#panel')
    page.wait_for_function("!document.body.classList.contains('fold')")
    page.wait_for_timeout(350)
    return browser, ctx, page, errors


def main_flow(pw, url):
    browser, ctx, p, errors = open_atlas(pw, url)
    art = perf.ROOT / 'artifacts' / 'library'
    art.mkdir(parents=True, exist_ok=True)
    ev = p.evaluate
    box = p.locator('#library').bounding_box()
    assert box['x'] == 0 and box['y'] == 31 and box['width'] == 368, box
    assert p.locator('#objects .layer-group').count() == 2
    assert p.locator('#objects .object').count() == 7
    assert p.locator('#objects .object-ic').count() == 0
    assert [x.strip() for x in p.locator('#objects .layer-name').all_text_contents()] == ['Полевые работы', 'Склад и логистика']
    # Footer is compact: only trash stays visible; storage is an accessibility-only status.
    assert p.locator('#storage').text_content() == 'На устройстве'
    assert p.locator('#storage').bounding_box()['width'] <= 1
    assert p.locator('#library .files, #library #import, #library #save').count() == 0
    assert p.locator('#clearTrash').is_hidden()
    p.screenshot(path=str(art / 'tree-dark.png'))

    # Hierarchical filter popover.
    p.click('#folderFilterBtn')
    p.locator('#libPop').wait_for(state='visible')
    text = p.locator('#libPop').text_content()
    for needle in ['Все объекты', 'Полевые работы', 'Экспедиция', 'Маршруты', 'Склад', 'Без папки', 'Слои и папки…']:
        assert needle in text, needle
    p.screenshot(path=str(art / 'filter-popover.png'))
    p.locator('#libPop .pick-item.pick-sub', has_text='Экспедиция').click()
    p.wait_for_function("document.querySelector('#folderFilterLabel').textContent==='Экспедиция'")
    assert p.locator('#objects .object').count() == 2
    p.click('#folderFilterBtn')
    p.locator('#libPop .pick-item', has_text='Все объекты').click()
    assert p.locator('#objects .object').count() == 7

    # Search matches layer names as well as rows.
    p.fill('#query', 'склад')
    p.wait_for_function("document.querySelector('#amount').textContent==='3'")
    p.fill('#query', '')
    p.locator('#query').dispatch_event('input')
    p.wait_for_function("document.querySelector('#amount').textContent==='7'")

    # Collapse layer and folder groups.
    p.locator('.layer-group[data-layer-id=field] .layer-toggle').click()
    assert 'collapsed' in p.locator('.layer-group[data-layer-id=field]').get_attribute('class')
    assert p.locator('.layer-group[data-layer-id=field] .object').first.is_hidden()
    p.locator('.layer-group[data-layer-id=field] .layer-toggle').click()
    p.locator('.folder-head', has_text='Маршруты').locator('.folder-toggle').click()
    assert 'collapsed' in p.locator('.folder-head', has_text='Маршруты').locator('xpath=..').get_attribute('class')
    p.locator('.folder-head', has_text='Маршруты').locator('.folder-toggle').click()

    # Clicking a row selects and centers it while the drawer remains open.
    p.locator('.object[data-id=pin1] .main').click()
    p.wait_for_function("selected==='pin1'")
    assert p.evaluate("!document.body.classList.contains('fold')")
    assert 'selected' in p.locator('.object[data-id=pin1]').get_attribute('class')
    p.wait_for_function("!map.isMoving()")
    assert ev('Math.abs(map.getCenter().lng-40.2)<0.01&&Math.abs(map.getCenter().lat-50.2)<0.01'), ev('map.getCenter()')

    # Pencil opens the unified card beside the open drawer; Escape closes only the card.
    p.locator('.object[data-id=pin1] .row-action.edit').click()
    p.locator('#editorBar').wait_for(state='visible')
    p.wait_for_timeout(150)
    assert ev('editId') == 'pin1' and p.evaluate("!document.body.classList.contains('fold')")
    eb = p.locator('#editorBar').bounding_box()
    assert eb['x'] >= 375 and eb['y'] == 94, eb
    assert 'Экспедиция' in p.locator('#editFolderBtn').get_attribute('title')
    assert 'Полевые работы' in p.locator('#editLayerBtn').get_attribute('title')
    p.screenshot(path=str(art / 'card-with-drawer.png'))
    p.keyboard.press('Escape')
    p.locator('#editorBar').wait_for(state='hidden')
    assert p.evaluate("!document.body.classList.contains('fold')")

    # Selection mode: Ctrl-click and the toolbar both toggle checkboxes and the batch panel.
    p.locator('.object[data-id=pin1] .main').click(modifiers=['Control'])
    p.wait_for_function("checkedRows.has('pin1')")
    assert p.locator('#batch').is_visible() and p.locator('.object-check').count() == 7
    p.locator('.object[data-id=rect2] .main').click(modifiers=['Control'])
    p.wait_for_function("checkedRows.size===2")
    assert 'Выбрано 2' in p.locator('#batch').text_content()
    p.screenshot(path=str(art / 'selection.png'))

    # Batch move into a brand-new folder in another layer.
    p.click('#batchFolder')
    p.locator('#libPop').wait_for(state='visible')
    p.locator('#libPop .pick-item', has_text='Новая папка…').click()
    p.locator('#libPopInput').fill('Общая')
    p.select_option('#libPopSelect', 'stock')
    p.locator('#libPop button[type=submit]').click()
    p.wait_for_function("rows.filter(r=>r.folder==='Общая').length===2 && book.folders.some(f=>f.name==='Общая'&&f.layerId==='stock')")
    p.wait_for_function("checkedRows.size===0 && document.querySelector('#batch').hidden")
    assert ev("rows.find(r=>r.id==='pin1').layerId==='stock' && rows.find(r=>r.id==='rect2').layerId==='stock'")
    assert ev("folderOf(rows.find(r=>r.id==='pin1').folderId)?.layerId==='stock'")
    assert p.locator('#objects .layer-group[data-layer-id=stock] .object').count() == 4

    # Toolbar selection mode and Снять.
    p.click('#selectModeBtn')
    p.wait_for_function("document.querySelectorAll('.object-check').length===7")
    p.locator('.object[data-id=sample] .object-check').check()
    p.wait_for_function("checkedRows.size===1")
    assert 'Выбрано 1' in p.locator('#batch').text_content()
    p.click('#batchClear')
    p.wait_for_function("checkedRows.size===0 && document.querySelector('#batch').hidden && document.querySelectorAll('.object-check').length===0")

    # DnD: row -> folder head, folder head -> other layer head.
    p.locator('.object[data-id=sample]').drag_to(p.locator('.folder-head', has_text='Маршруты'))
    p.wait_for_function("folderOf(rows.find(r=>r.id==='sample').folderId)?.name==='Маршруты'")
    assert ev("rows.find(r=>r.id==='sample').folder==='Маршруты'")
    p.locator('.folder-head', has_text='Маршруты').drag_to(p.locator('.layer-group[data-layer-id=stock] .layer-head'))
    p.wait_for_function("folderOf(rows.find(r=>r.id==='sample').folderId)?.layerId==='stock' && rows.find(r=>r.id==='sample').layerId==='stock'")
    assert ev("rows.find(r=>r.id==='line9').layerId==='stock' && folderOf(rows.find(r=>r.id==='line9').folderId)?.layerId==='stock'")
    assert p.locator('.layer-group[data-layer-id=stock] .folder-head', has_text='Маршруты').count() == 1

    # Row visibility toggles.
    p.locator('.object[data-id=sample] .row-action').first.click()
    p.wait_for_function("rows.find(r=>r.id==='sample').hidden===true")
    assert not ev("isVisible(rows.find(r=>r.id==='sample'))")
    p.locator('.object[data-id=sample] .row-action').first.click()
    p.wait_for_function("rows.find(r=>r.id==='sample').hidden===false")

    # Lock layer: pencil blocked and folder actions disabled; unlock restores.
    p.locator('.layer-group[data-layer-id=field] .layer-actions .head-btn').last.click()
    p.locator('#libPop .pick-item', has_text='Заблокировать слой').click()
    p.wait_for_function("layerOf('field').locked===true")
    p.locator('.object[data-id=poly1] .row-action.edit').click()
    p.wait_for_timeout(150)
    assert p.locator('#editorBar').is_hidden()
    p.locator('.layer-group[data-layer-id=field] .layer-actions .head-btn').last.click()
    p.locator('#libPop .pick-item', has_text='Разблокировать слой').click()
    p.wait_for_function("layerOf('field').locked===false")

    # Organizer: inline creation and renaming (including duplicate validation).
    p.click('#manageBtn')
    p.locator('#organizerView').wait_for(state='visible')
    assert p.locator('#listView').is_hidden()
    assert p.locator('.org-layer').count() == 2
    p.screenshot(path=str(art / 'organizer-dark.png'))
    p.click('#orgAddLayer')
    p.locator('#orgList .org-new-row input').fill('Архив')
    p.locator('#orgList .org-new-row input').press('Enter')
    p.wait_for_function("book.layers.some(l=>l.name==='Архив'&&!l.deleted)")
    assert p.locator('.org-layer').count() == 3
    field = p.locator('.org-layer[data-layer-id=field]')
    field.locator('.org-add-folder').click()
    p.locator('.org-layer[data-layer-id=field] .org-new-row input').fill('Полевая')
    p.locator('.org-layer[data-layer-id=field] .org-new-row input').press('Enter')
    p.wait_for_function("book.folders.some(f=>f.name==='Полевая'&&f.layerId==='field'&&!f.deleted)")
    field = p.locator('.org-layer[data-layer-id=field]')
    frow = field.locator('.org-folder').filter(has=p.locator('.org-folder-name', has_text='Полевая'))
    frow.locator('.head-btn').last.click()
    p.locator('#libPop .pick-item', has_text='Переименовать…').click()
    assert p.locator('#libPopInput').input_value() == 'Полевая'
    p.locator('#libPopInput').fill('Полевая зона')
    p.locator('#libPop button[type=submit]').click()
    p.wait_for_function("book.folders.some(f=>f.name==='Полевая зона')")
    field = p.locator('.org-layer[data-layer-id=field]')
    frow = field.locator('.org-folder').filter(has=p.locator('.org-folder-name', has_text='Полевая зона'))
    frow.locator('.head-btn').last.click()
    p.locator('#libPop .pick-item', has_text='Переименовать…').click()
    p.locator('#libPopInput').fill('Экспедиция')
    p.locator('#libPop button[type=submit]').click()
    p.wait_for_timeout(150)
    assert p.locator('#libPopInput').get_attribute('aria-invalid') == 'true'
    p.keyboard.press('Escape')
    p.wait_for_timeout(100)

    # Move folder "Экспедиция" into "Архив" via organizer menu.
    field = p.locator('.org-layer[data-layer-id=field]')
    frow = field.locator('.org-folder').filter(has=p.locator('.org-folder-name', has_text='Экспедиция'))
    frow.locator('.head-btn').last.click()
    p.locator('#libPop .pick-item', has_text='Переместить в слой…').click()
    p.locator('#libPop .pick-item', has_text='Архив').click()
    p.wait_for_function("folderOf('exp').layerId===book.layers.find(l=>l.name==='Архив').id && rows.find(r=>r.id==='poly1').layerId===book.layers.find(l=>l.name==='Архив').id")
    arch = p.locator('.org-layer').filter(has=p.locator('.org-name', has_text='Архив'))
    assert 'Экспедиция' in arch.locator('.org-folder-name').all_text_contents()

    # Folder -> layer conversion (with undo/redo and persisted payload validation).
    frow = arch.locator('.org-folder').filter(has=p.locator('.org-folder-name', has_text='Экспедиция'))
    frow.locator('.head-btn').last.click()
    p.locator('#libPop .pick-item', has_text='Превратить в слой').click()
    p.wait_for_function("book.layers.some(l=>l.name==='Экспедиция'&&!l.deleted) && !book.folders.some(f=>f.id==='exp')")
    new_layer = ev("book.layers.find(l=>l.name==='Экспедиция').id")
    assert ev("(id)=>rows.find(r=>r.id==='poly1').layerId===id && rows.find(r=>r.id==='poly1').folderId===''", new_layer)
    assert ev("decode(localStorage.getItem(libKey)).length===7")
    assert 'объектов: 1' in p.locator('#toast').text_content()
    ev('undoLast()')
    p.wait_for_function("book.folders.some(f=>f.id==='exp'&&!f.deleted) && !book.layers.some(l=>l.name==='Экспедиция'&&!l.deleted)")
    ev('redoLast()')
    p.wait_for_function("book.layers.some(l=>l.name==='Экспедиция'&&!l.deleted)")

    # Layer -> folder back into the origin layer ("исходный" hint).
    p.wait_for_function("document.querySelectorAll('.org-layer').length===4")
    card = p.locator('.org-layer').filter(has=p.locator('.org-name', has_text='Экспедиция'))
    card.locator('.org-layer-head .head-btn').last.click()
    p.locator('#libPop .pick-item', has_text='Превратить в папку…').click()
    poptxt = p.locator('#libPop').text_content()
    assert 'исходный' in poptxt and poptxt.index('Архив') < poptxt.index('Полевые работы')
    p.screenshot(path=str(art / 'layer-to-folder.png'))
    p.locator('#libPop .pick-item', has_text='Полевые работы').click()
    p.wait_for_function("!book.layers.some(l=>l.name==='Экспедиция') && book.folders.some(f=>f.name==='Экспедиция'&&f.layerId==='field'&&!f.deleted)")
    assert ev("rows.find(r=>r.id==='poly1').layerId==='field' && folderOf(rows.find(r=>r.id==='poly1').folderId)?.name==='Экспедиция'")
    assert ev("decode(localStorage.getItem(libKey)).length===7")

    # Delete a folder with objects: objects stay in the layer without a folder.
    field = p.locator('.org-layer[data-layer-id=field]')
    frow = field.locator('.org-folder').filter(has=p.locator('.org-folder-name', has_text='Экспедиция'))
    frow.locator('.head-btn').last.click()
    p.locator('#libPop .pick-item', has_text='Удалить папку…').click()
    assert 'останутся' in p.locator('#libPop').text_content()
    p.click('#libPopConfirmBtn')
    p.wait_for_function("book.folders.find(f=>f.name==='Экспедиция'&&f.layerId==='field'&&f.deleted) && rows.find(r=>r.id==='poly1').folderId==='' && !rows.find(r=>r.id==='poly1').deleted")
    assert p.locator('#toast').is_visible()

    # Delete a layer with objects -> group in trash -> restore group.
    p.click('#orgAddLayer')
    p.locator('#orgList .org-new-row input').fill('Временный')
    p.locator('#orgList .org-new-row input').press('Enter')
    p.wait_for_function("book.layers.some(l=>l.name==='Временный'&&!l.deleted)")
    stock = p.locator('.org-layer[data-layer-id=stock]')
    frow = stock.locator('.org-folder').filter(has=p.locator('.org-folder-name', has_text='Маршруты'))
    frow.locator('.head-btn').last.click()
    p.locator('#libPop .pick-item', has_text='Переместить в слой…').click()
    p.locator('#libPop .pick-item', has_text='Временный').click()
    p.wait_for_function("folderOf('routes').layerId===book.layers.find(l=>l.name==='Временный').id && rows.find(r=>r.id==='line9').layerId===book.layers.find(l=>l.name==='Временный').id")
    tmp = p.locator('.org-layer').filter(has=p.locator('.org-name', has_text='Временный'))
    tmp.locator('.org-layer-head .head-btn').last.click()
    p.locator('#libPop .pick-item', has_text='Удалить слой…').click()
    p.click('#libPopConfirmBtn')
    p.wait_for_function("book.layers.find(l=>l.name==='Временный').deleted===true && rows.find(r=>r.id==='line9').deleted===true")
    p.click('#orgDone')
    p.locator('#listView').wait_for(state='visible')
    p.click('#trash')
    p.wait_for_function("bin===true")
    p.locator('#groupTrash button').first.wait_for(state='visible')
    p.screenshot(path=str(art / 'trash-groups.png'))
    p.locator('#groupTrash button').first.click()
    p.wait_for_function("book.layers.find(l=>l.name==='Временный').deleted===false")
    assert ev("rows.find(r=>r.id==='line9').deleted===false")
    # Trash view has its own "Очистить корзину" action with confirmation.
    clear = p.locator('#clearTrash')
    assert clear.is_visible() and not clear.is_disabled()
    p.once('dialog', lambda dialog: dialog.accept())
    clear.click()
    p.wait_for_function("document.querySelector('#clearTrash').disabled && rows.every(r=>!r.deleted) && !book.folders.some(f=>f.deleted) && !book.layers.some(l=>l.deleted)")
    assert p.locator('#groupTrash button').count() == 0
    assert 'Корзина пуста' in p.locator('#objects').text_content()
    p.screenshot(path=str(art / 'trash-empty.png'))
    p.click('#trash')
    p.wait_for_function("bin===false")
    assert p.locator('#clearTrash').is_hidden()

    # Duplicate names and bad conversion targets are rejected.
    edge = ev("""async () => {
      const out = {};
      out.first = await newLayer('Копия');
      out.dupLayer = await newLayer('Копия');
      await newLayer('Маршруты');
      out.folderToLayerConflict = !!(await convertFolderToLayer(book.folders.find(f=>f.name==='Маршруты' && !f.deleted).id));
      out.badTarget = !!(await convertLayerToFolder('field','field'));
      return out;
    }""")
    assert edge['first'] is True and edge['dupLayer'] is False and edge['folderToLayerConflict'] is False and edge['badTarget'] is False, edge
    assert not errors, errors
    ctx.close()

    # Persistence: card pickers keep working with the tree and changes survive reload.
    browser2, ctx, p, errors = open_atlas(pw, url)
    p.locator('.object[data-id=pin1] .row-action.edit').click()
    p.locator('#editorBar').wait_for(state='visible')
    p.locator('#editFolderBtn').click()
    p.locator('#editFolderMenu').get_by_text('Новая папка…').click()
    p.locator('#editFolderMenu input').fill('Из карточки')
    p.locator('#editFolderMenu input').press('Enter')
    p.wait_for_function("folderOf(rows.find(r=>r.id==='pin1').folderId)?.name==='Из карточки'")
    p.keyboard.press('Escape')
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function("typeof atlasReady !== 'undefined'")
    p.evaluate('atlasReady')
    p.click('#panel')
    p.wait_for_function("document.querySelectorAll('#objects .object').length===7")
    assert p.evaluate("folderOf(rows.find(r=>r.id==='pin1').folderId)?.name==='Из карточки'")
    assert not errors, errors
    ctx.close()
    browser.close()
    browser2.close()
    print('my objects UX OK', flush=True)


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            main_flow(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        srv.shutdown()
