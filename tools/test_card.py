"""Integrated checks for the unified object card in the real atlas."""
from pathlib import Path
import perf
from playwright.sync_api import sync_playwright


def make_rows():
    return [
        {'id': 'line1', 'kind': 'line', 'pts': [[40, 50], [41, 50]], 'name': 'Линия 5',
         'layerId': 'home', 'folderId': '', 'folder': '', 'note': '', 'favorite': False,
         'hidden': False, 'deleted': False, 'time': 1, 'color': '#65a30d', 'opacity': 100, 'divisions': True},
        {'id': 'rect1', 'kind': 'rectangle', 'shape': 'rectangle', 'threeD': False, 'pts': [[40.5, 50.8]],
         'name': 'Участок А', 'layerId': 'home', 'folderId': '', 'folder': '', 'note': 'Старая заметка',
         'favorite': True, 'hidden': False, 'deleted': False, 'time': 2, 'color': '#2563eb', 'opacity': 100,
         'width': 1200, 'depth': 800, 'size': 500, 'height': 0, 'base': 0, 'baseMode': 'sea',
         'angle': 0, 'q': [0, 0, 0, 1], 'sides': 6},
        {'id': 'cyl1', 'kind': 'circle', 'shape': 'circle', 'threeD': True, 'pts': [[40.8, 50.2]],
         'name': 'Цилиндр', 'layerId': 'home', 'folderId': '', 'folder': '', 'note': '',
         'favorite': False, 'hidden': False, 'deleted': False, 'time': 3, 'color': '#df5b39', 'opacity': 100,
         'width': 1000, 'depth': 600, 'size': 400, 'height': 300, 'base': 10, 'baseMode': 'sea',
         'angle': 0, 'q': [0, 0, 0, 1]},
        {'id': 'pin1', 'kind': 'pin', 'pts': [[40.2, 50.2]], 'name': 'Метка 1',
         'layerId': 'home', 'folderId': '', 'folder': '', 'note': '', 'favorite': False,
         'hidden': False, 'deleted': False, 'time': 4, 'color': '#a8390b', 'opacity': 100},
    ]


def wait(p, expression):
    p.wait_for_function(expression, timeout=8000)


def main_flow(p, ev):
    art = perf.ROOT / 'artifacts' / 'card'
    art.mkdir(parents=True, exist_ok=True)
    ev('startShapeEdit(rows[0])')
    p.locator('#editorBar').wait_for(state='visible')
    card = p.locator('#editorBar').bounding_box()
    assert 360 <= card['width'] <= 400, card
    assert p.locator('#editorBar [role=tablist]').count() == 0
    assert p.locator('#editMeta').is_visible()
    assert p.locator('#editName').input_value() == 'Линия 5'
    assert p.locator('#editNote').get_attribute('placeholder') == 'Добавьте описание…'
    assert p.locator('#editFolderBtn').get_attribute('title') == 'Папка: Без папки'
    assert p.locator('#editLayerBtn').get_attribute('title') == 'Слой: Мои объекты'
    assert p.locator('#editFields .editRow').count() == 3
    for field in ('dimДлина', 'moveX', 'moveY', 'axisZ'):
        assert p.locator('#' + field).count() == 1, field
    assert p.locator('#editModes [data-tool]').count() == 3
    assert p.locator('#editModes [data-tool]').first.inner_text().strip() == ''
    assert p.locator('#cancel').inner_text() == 'Отмена'
    assert p.locator('#cancel').bounding_box()['x'] < p.locator('#finish').bounding_box()['x']
    p.screenshot(path=str(art / 'line-dark.png'))

    # Inline metadata: live label, note, favorite.
    p.fill('#editName', 'Линия Севера')
    p.locator('#editName').press('Enter')
    wait(p, "rows[0].name==='Линия Севера'")
    p.fill('#editNote', 'Проверочная заметка')
    p.locator('#editNote').press('Tab')
    wait(p, "rows[0].note==='Проверочная заметка'")
    p.click('#editFavorite')
    wait(p, 'rows[0].favorite===true')
    assert p.locator('#editFavorite').get_attribute('aria-pressed') == 'true'

    # Folder picker: select, create, then layer picker with creation and filtering.
    p.click('#editFolderBtn')
    menu = p.locator('#editFolderMenu')
    menu.wait_for(state='visible')
    box = menu.bounding_box()
    assert 0 <= box['x'] and box['x'] + box['width'] <= 1280 and 0 <= box['y'] and box['y'] + box['height'] <= 760, box
    assert menu.get_by_role('menuitemradio').count() == 1
    menu.get_by_text('Новая папка…').click()
    menu.locator('input').fill('Склад')
    menu.locator('input').press('Enter')
    wait(p, "rows[0].folder==='Склад' && book.folders.some(f=>f.name==='Склад'&&f.id===rows[0].folderId)")
    assert menu.is_hidden() and 'Склад' in p.locator('#editFolderBtn').get_attribute('title')

    p.click('#editLayerBtn')
    layer_menu = p.locator('#editLayerMenu')
    layer_menu.wait_for(state='visible')
    layer_menu.get_by_text('Новый слой…').click()
    layer_menu.locator('input').fill('Полевые работы')
    layer_menu.locator('input').click()
    layer_menu.get_by_role('button', name='Создать').click()
    wait(p, "book.layers[0].name==='Полевые работы' && rows[0].layerId===book.layers[0].id && rows[0].folderId===''")
    assert 'Полевые работы' in p.locator('#editLayerBtn').get_attribute('title')
    assert p.locator('#editFolderBtn').get_attribute('title') == 'Папка: Без папки'

    # New layer has its own folder; switching layer back resets folder, existing folder is still available.
    p.click('#editFolderBtn')
    p.locator('#editFolderMenu').get_by_text('Новая папка…').click()
    p.locator('#editFolderMenu input').fill('Бригада 1')
    p.locator('#editFolderMenu input').press('Enter')
    wait(p, "rows[0].folder==='Бригада 1'")
    p.click('#editLayerBtn')
    p.locator('#editLayerMenu').get_by_role('menuitemradio', name='Мои объекты').click()
    wait(p, "rows[0].layerId==='home' && rows[0].folderId===''")
    p.click('#editFolderBtn')
    p.locator('#editFolderMenu').get_by_role('menuitemradio', name='Склад').click()
    wait(p, "rows[0].folderId && folderOf(rows[0].folderId)?.name==='Склад'")

    # Tool strip only chooses map handles; all numeric rows stay visible.
    for tool in ('move', 'rotate', 'vertices'):
        p.locator(f'#editModes [data-tool={tool}]').click()
        assert ev('editTool') == tool
        assert p.locator('#editFields .editRow').count() == 3

    # Rotation, length and move fields all operate without switching modes.
    p.fill('#axisZ', '30')
    p.locator('#axisZ').press('Enter')
    wait(p, 'Math.abs(rows[0].angle-30)<1e-6')
    p.locator('#editFields .editReset').click()
    wait(p, 'Math.abs(rows[0].angle)<1e-6')
    p.fill('#dimДлина', '80')
    p.locator('#dimДлина').press('Enter')
    wait(p, 'Math.abs(lineMetrics(rows[0].pts).total-80000)<60')
    before = ev('rows[0].pts[0][0]')
    p.fill('#moveX', '200')
    p.locator('#moveX').press('Enter')
    wait(p, f'rows[0].pts[0][0]>{before}+0.001')

    # Palette stays the existing GeoLoom color picker.
    p.click('#barColor')
    color = p.locator('#objectColor')
    color.wait_for(state='visible')
    assert color.bounding_box()['x'] > 520
    p.keyboard.press('Escape')
    color.wait_for(state='detached')
    assert ev('preview===null')

    # Secondary actions: divisions toggle, convert, advanced properties link.
    p.click('#more')
    more = p.locator('#editMore')
    more.wait_for(state='visible')
    check = more.get_by_role('menuitemcheckbox', name='Показывать деления')
    assert check.get_attribute('aria-checked') == 'true'
    check.click()
    wait(p, 'rows[0].divisions===false')
    p.click('#more')
    more.get_by_text('Преобразовать в путь').click()
    wait(p, "rows[0].kind==='path' && document.querySelector('#editKind').textContent==='Путь'")
    p.click('#more')
    assert more.get_by_text('Преобразовать в путь').count() == 0
    assert more.get_by_text('Все свойства…').count() == 1
    p.keyboard.press('Escape')

    # Eye hides the object; delete uses inline confirmation.
    p.click('#editVisibility')
    wait(p, 'rows[0].hidden===true && document.querySelector("#editorBar").hidden')
    ev("patch(rows[0],{hidden:false})")
    wait(p, 'rows[0].hidden===false')
    ev('startShapeEdit(rows[0])')
    p.locator('#editorBar').wait_for(state='visible')
    p.click('#editDelete')
    confirm = p.locator('#editConfirm')
    confirm.wait_for(state='visible')
    confirm.get_by_role('button', name='Отмена').click()
    assert confirm.is_hidden() and p.locator('#editorBar').is_visible()
    p.click('#editDelete')
    confirm.get_by_role('button', name='Удалить').click()
    wait(p, 'rows[0].deleted===true && document.querySelector("#editorBar").hidden')

    # Rectangle: all fields (size, height, move, rotate) visible together and tool modes preserved.
    ev('startShapeEdit(rows[1])')
    p.locator('#editorBar').wait_for(state='visible')
    assert p.locator('#editName').input_value() == 'Участок А'
    assert p.locator('#editFavorite').get_attribute('aria-pressed') == 'true'
    assert p.locator('#editFields .editRow').count() == 4
    assert p.locator('#dimШирина').count() == 1 and p.locator('#dimГлубина').count() == 1
    assert p.locator('#editModes [data-tool]').count() == 3
    p.fill('#dimШирина', '2000')
    p.locator('#dimШирина').press('Enter')
    wait(p, 'Math.abs(rows[1].width-2000)<1e-6')
    p.fill('#barBase', '50')
    p.locator('#barBase').press('Enter')
    wait(p, 'Math.abs(rows[1].base-50)<1e-6')
    p.locator('#editModes [data-tool=size]').click()
    assert ev('editTool') == 'size'
    p.wait_for_function("getComputedStyle(document.querySelector('.geo-gizmo')).display!=='none'")
    p.screenshot(path=str(art / 'rect-dark.png'))

    # 3D body: size, base, three move axes and three rotation axes; no duplicate ids.
    ev('startShapeEdit(rows[2])')
    p.locator('#editorBar').wait_for(state='visible')
    for field in ('dimРадиус', 'dimДиаметр', 'dimВысота', 'barBase', 'moveX', 'moveY', 'moveZ', 'axisX', 'axisY', 'axisZ'):
        assert p.locator('#' + field).count() == 1, field
    assert p.locator('#editFields .editRow').count() == 4
    p.screenshot(path=str(art / 'body3d-dark.png'))
    p.fill('#axisX', '15')
    p.locator('#axisX').press('Enter')
    wait(p, 'rows[2].q[0]!==0')

    # Pin: inline metadata, only move controls, no rotate field or map tool strip.
    ev('startShapeEdit(rows[3])')
    p.locator('#editorBar').wait_for(state='visible')
    assert p.locator('#editMeta').is_visible()
    assert p.locator('#editFields .editRow').count() == 1
    assert p.locator('#moveX').count() == 1 and p.locator('#axisZ').count() == 0
    assert p.locator('#editModes').is_hidden()

    # Delete key asks for confirmation and moves the selected object to trash.
    p.keyboard.press('Delete')
    confirm = p.locator('#editConfirm')
    confirm.wait_for(state='visible')
    assert ev('rows[3].deleted') is False
    confirm.get_by_role('button', name='Отмена').click()
    assert confirm.is_hidden() and p.locator('#editorBar').is_visible()
    p.keyboard.press('Delete')
    confirm.get_by_role('button', name='Удалить').click()
    wait(p, 'rows[3].deleted===true && document.querySelector("#editorBar").hidden')

    # Draft path: name/note/favorite/target are editable before the object is created.
    ev("stopShapeEdit(); choose('path')")
    p.locator('#editorBar').wait_for(state='visible')
    assert p.locator('#editMeta').is_visible()
    assert p.locator('#editName').input_value().startswith('Путь ')
    p.fill('#editName', 'Черновой путь')
    p.fill('#editNote', 'Заметка черновика')
    p.click('#editFavorite')
    p.click('#editFolderBtn')
    p.locator('#editFolderMenu').get_by_role('menuitemradio', name='Без папки').click()
    wait(p, '!writing && book.activeFolder===""')
    ev('addVertex([40.7,50]); addVertex([40.8,50.1])')
    wait(p, 'route.length===2')
    p.click('#finish')
    wait(p, "rows.some(r=>r.name==='Черновой путь' && r.note==='Заметка черновика' && r.favorite===true && r.kind==='path')")
    created = ev("rows.find(r=>r.name==='Черновой путь')")
    assert created['folderId'] == '' and ev('!!editId && editId===selected')


def theme_flow(browser, url):
    perf.mock_assets()
    art = perf.ROOT / 'artifacts' / 'card'
    rows = make_rows()
    ctx, p, errors = perf.open_page(
        browser, url, perf.Recorder(), library=rows, theme='light', viewport=(390, 760),
        layers={'space': False, 'terrain': False, 'contours': False})
    p.evaluate('atlasReady')
    p.evaluate("startShapeEdit(rows.find(r=>r.id==='line1'))")
    p.locator('#editorBar').wait_for(state='visible')
    box = p.locator('#editorBar').bounding_box()
    assert 8 <= box['x'] and box['x'] + box['width'] <= 390 and box['y'] + box['height'] <= 760, box
    p.click('#editFolderBtn')
    menu = p.locator('#editFolderMenu')
    menu.wait_for(state='visible')
    mb = menu.bounding_box()
    assert mb['x'] >= 8 and mb['x'] + mb['width'] <= 390 and mb['y'] >= 0 and mb['y'] + mb['height'] <= 760, mb
    p.screenshot(path=str(art / 'line-light-mobile.png'))
    assert not errors, errors
    ctx.close()


def batch_flow(browser, url):
    perf.mock_assets()
    ctx, p, errors = perf.open_page(
        browser, url, perf.Recorder(), library=make_rows(), viewport=(1280, 760),
        layers={'space': False, 'terrain': False, 'contours': False})
    p.evaluate('atlasReady')
    p.evaluate("checkedRows.add('line1'); checkedRows.add('rect1'); document.activeElement?.blur()")
    p.once('dialog', lambda dialog: dialog.accept())
    p.keyboard.press('Delete')
    p.wait_for_function("['line1','rect1'].every(id=>rows.find(r=>r.id===id).deleted) && !rows.find(r=>r.id==='cyl1').deleted")
    assert p.evaluate('checkedRows.size') == 0
    assert not errors, errors
    ctx.close()


def run(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, p, errors = perf.open_page(
        browser, url, perf.Recorder(), library=make_rows(), viewport=(1280, 760),
        layers={'space': False, 'terrain': False, 'contours': False})
    p.evaluate('atlasReady')
    ev = p.evaluate
    main_flow(p, ev)
    assert not errors, errors
    ctx.close()
    theme_flow(browser, url)
    batch_flow(browser, url)
    browser.close()
    print('unified object card OK')


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        srv.shutdown()
