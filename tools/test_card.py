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
        {'id': 'poly1', 'kind': 'polygon', 'pts': [[40.1, 50.1], [40.3, 50.1], [40.3, 50.3], [40.1, 50.3]],
         'name': 'Полигон', 'layerId': 'home', 'folderId': '', 'folder': '', 'note': '', 'favorite': False,
         'hidden': False, 'deleted': False, 'time': 5, 'color': '#65a30d', 'opacity': 100},
        {'id': 'circle2d', 'kind': 'circle', 'shape': 'circle', 'threeD': False, 'pts': [[40.4, 50.4]],
         'name': 'Круг', 'layerId': 'home', 'folderId': '', 'folder': '', 'note': '', 'favorite': False,
         'hidden': False, 'deleted': False, 'time': 6, 'color': '#2563eb', 'opacity': 100,
         'width': 800, 'depth': 800, 'size': 200, 'height': 0, 'base': 0, 'baseMode': 'sea',
         'angle': 0, 'q': [0, 0, 0, 1]},
        {'id': 'ellipse2d', 'kind': 'ellipse', 'shape': 'ellipse', 'threeD': False, 'pts': [[40.5, 50.5]],
         'name': 'Эллипс', 'layerId': 'home', 'folderId': '', 'folder': '', 'note': '', 'favorite': False,
         'hidden': False, 'deleted': False, 'time': 7, 'color': '#0891b2', 'opacity': 100,
         'width': 600, 'depth': 300, 'size': 200, 'height': 0, 'base': 0, 'baseMode': 'sea',
         'angle': 0, 'q': [0, 0, 0, 1]},
        {'id': 'square2d', 'kind': 'square', 'shape': 'square', 'threeD': False, 'pts': [[40.6, 50.6]],
         'name': 'Квадрат', 'layerId': 'home', 'folderId': '', 'folder': '', 'note': '', 'favorite': False,
         'hidden': False, 'deleted': False, 'time': 8, 'color': '#7c3aed', 'opacity': 100,
         'width': 300, 'depth': 300, 'size': 150, 'height': 0, 'base': 0, 'baseMode': 'sea',
         'angle': 0, 'q': [0, 0, 0, 1]},
        {'id': 'pent2d', 'kind': 'pentagon', 'shape': 'pentagon', 'threeD': False, 'pts': [[40.7, 50.7]],
         'name': 'Пятиугольник', 'layerId': 'home', 'folderId': '', 'folder': '', 'note': '', 'favorite': False,
         'hidden': False, 'deleted': False, 'time': 9, 'color': '#db2777', 'opacity': 100,
         'width': 240, 'depth': 240, 'size': 120, 'height': 0, 'base': 0, 'baseMode': 'sea',
         'angle': 0, 'q': [0, 0, 0, 1]},
        {'id': 'ngon2d', 'kind': 'ngon', 'shape': 'ngon', 'threeD': False, 'pts': [[40.8, 50.8]],
         'name': 'N-угольник', 'layerId': 'home', 'folderId': '', 'folder': '', 'note': '', 'favorite': False,
         'hidden': False, 'deleted': False, 'time': 10, 'color': '#059669', 'opacity': 100,
         'width': 200, 'depth': 200, 'size': 100, 'height': 0, 'base': 0, 'baseMode': 'sea',
         'angle': 0, 'q': [0, 0, 0, 1], 'sides': 6},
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
    assert p.locator('#editFields .editRow').count() == 2
    assert p.locator('#vertexCoordRow').count() == 1
    assert p.locator('#dimДлина').count() == 1
    for field in ('moveX', 'moveY', 'axisZ', 'axisX'):
        assert p.locator('#' + field).count() == 0, field
    assert p.locator('#editFields').get_by_text('Перемещение', exact=True).count() == 0
    assert p.locator('#editFields').get_by_text('Поворот', exact=True).count() == 0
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
    assert 'Добавлено в избранное' in p.locator('#toast').inner_text()
    p.click('#editFavorite')
    wait(p, 'rows[0].favorite===false')
    assert 'Убрано из избранного' in p.locator('#toast').inner_text()
    p.click('#editFavorite')
    wait(p, 'rows[0].favorite===true')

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

    # Tool strip only chooses map handles; move and rotate are not duplicated as fields.
    for tool in ('move', 'rotate', 'vertices'):
        p.locator(f'#editModes [data-tool={tool}]').click()
        assert ev('editTool') == tool
        assert p.locator('#editFields .editRow').count() == (2 if tool == 'vertices' else 1)

    # Length stays editable in the card.
    p.fill('#dimДлина', '80')
    p.locator('#dimДлина').press('Enter')
    wait(p, 'Math.abs(lineMetrics(rows[0].pts).total-80000)<60')

    # Palette stays the existing GeoLoom color picker and docks beside the card:
    # right when there is no room on the left, left when the card is moved right.
    p.click('#barColor')
    color = p.locator('#objectColor')
    color.wait_for(state='visible')
    card_box = p.locator('#editorBar').bounding_box()
    panel_box = color.bounding_box()
    assert 0 < panel_box['x'] - (card_box['x'] + card_box['width']) <= 10, (card_box, panel_box)
    p.keyboard.press('Escape')
    color.wait_for(state='detached')
    assert ev('preview===null')
    ev("editorBar.style.left='820px'")
    p.click('#barColor')
    color.wait_for(state='visible')
    card_box = p.locator('#editorBar').bounding_box()
    panel_box = color.bounding_box()
    assert 0 < card_box['x'] - (panel_box['x'] + panel_box['width']) <= 10, (card_box, panel_box)
    p.keyboard.press('Escape')
    color.wait_for(state='detached')
    ev("editorBar.style.left='12px'")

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
    assert more.get_by_text('Все свойства…').count() == 0
    p.keyboard.press('Escape')

    # Eye hides only the object: the card stays open, edits work, and the eye brings it back.
    p.click('#editVisibility')
    wait(p, 'rows[0].hidden===true && !document.querySelector("#editorBar").hidden')
    assert p.locator('#editorBar').is_visible()
    assert 'Показать объект' in p.locator('#editVisibility').get_attribute('title')
    assert ev('editId') == 'line1'
    assert p.locator('#editModes').is_hidden()
    p.fill('#editName', 'Скрытая линия')
    p.locator('#editName').press('Enter')
    wait(p, "rows[0].name==='Скрытая линия'")
    p.fill('#dimДлина', '120')
    p.locator('#dimДлина').press('Enter')
    wait(p, 'rows[0].hidden===true && Math.abs(lineMetrics(rows[0].pts).total-120000)<100')
    p.click('#editVisibility')
    wait(p, 'rows[0].hidden===false && !document.querySelector("#editorBar").hidden')
    assert 'Скрыть объект' in p.locator('#editVisibility').get_attribute('title')
    p.click('#cancel')
    wait(p, 'document.querySelector("#editorBar").hidden && !rows[0].deleted')
    ev('startShapeEdit(rows[0])')
    p.locator('#editorBar').wait_for(state='visible')
    p.click('#editVisibility')
    wait(p, 'rows[0].hidden===true && !document.querySelector("#editorBar").hidden')

    # Delete works while hidden and uses inline confirmation; hover keeps the danger button readable.
    p.click('#editDelete')
    confirm = p.locator('#editConfirm')
    confirm.wait_for(state='visible')
    confirm_delete = confirm.get_by_role('button', name='Удалить')
    confirm_delete.hover()
    colors = confirm_delete.evaluate("el=>{const s=getComputedStyle(el);return [s.color,s.backgroundColor]}")
    assert colors[0] != colors[1], colors
    confirm.get_by_role('button', name='Отмена').click()
    assert confirm.is_hidden() and p.locator('#editorBar').is_visible()
    p.click('#editDelete')
    confirm_delete.hover()
    colors = confirm_delete.evaluate("el=>{const s=getComputedStyle(el);return [s.color,s.backgroundColor]}")
    assert colors[0] != colors[1], colors
    confirm_delete.click()
    wait(p, 'rows[0].deleted===true && document.querySelector("#editorBar").hidden')

    # Rectangle: size, surface and height fields stay; move/rotate live on the tool icons only.
    ev('startShapeEdit(rows[1])')
    p.locator('#editorBar').wait_for(state='visible')
    assert p.locator('#editName').input_value() == 'Участок А'
    assert p.locator('#editFavorite').get_attribute('aria-pressed') == 'true'
    assert p.locator('#editFields .editRow').count() == 3
    assert p.locator('#followTerrain').is_visible()
    assert not p.is_checked('#followTerrain')
    assert p.locator('#editFields').get_by_text('Перемещение', exact=True).count() == 0
    assert p.locator('#editFields').get_by_text('Поворот', exact=True).count() == 0
    assert p.locator('#editFields').get_by_text('Отсчёт', exact=True).count() == 0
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

    # 3D body: size and height fields only; move/rotate use the map tool icons.
    ev('startShapeEdit(rows[2])')
    p.locator('#editorBar').wait_for(state='visible')
    for field in ('dimРадиус', 'dimДиаметр', 'dimВысота', 'barBase'):
        assert p.locator('#' + field).count() == 1, field
    for field in ('moveX', 'moveY', 'moveZ', 'axisX', 'axisY', 'axisZ'):
        assert p.locator('#' + field).count() == 0, field
    assert p.locator('#editFields .editRow').count() == 2
    p.screenshot(path=str(art / 'body3d-dark.png'))
    p.locator('#editModes [data-tool=rotate]').click()
    assert ev('editTool') == 'rotate'
    p.wait_for_function("getComputedStyle(document.querySelector('.geo-gizmo')).display!=='none'")

    # Pin: inline metadata, coordinates in header, elevation and measurement rows, no map tool strip.
    ev("window.__pinElev=GeoScene.elevation; GeoScene.elevation=()=>123.4")
    ev('startShapeEdit(rows[3])')
    p.locator('#editorBar').wait_for(state='visible')
    assert p.locator('#editMeta').is_visible()
    assert p.locator('#pinCoordBar').is_visible()
    assert p.locator('#editFields .editRow').count() == 2
    for field in ('latitude', 'longitude', 'reading', 'measureType', 'pinPaste', 'pinCopy', 'pinElevationValue'):
        assert p.locator('#' + field).count() == 1, field
    p.wait_for_function("document.querySelector('#pinElevationValue').textContent==='123'")
    ev("(()=>{GeoScene.elevation=window.__pinElev})()")
    assert p.locator('#editFields').get_by_text('Высота', exact=True).count() == 1
    assert p.locator('#editFields').get_by_text('Перемещение', exact=True).count() == 0
    assert p.locator('#moveX').count() == 0 and p.locator('#axisZ').count() == 0
    assert p.locator('#editModes').is_hidden()
    assert ev("editTool===''")
    assert p.locator('.geo-gizmo').is_hidden()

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


def area_flow(browser, url):
    perf.mock_assets()
    art = perf.ROOT / 'artifacts' / 'card'
    art.mkdir(parents=True, exist_ok=True)
    ctx, p, errors = perf.open_page(
        browser, url, perf.Recorder(), library=make_rows(), viewport=(1280, 760),
        layers={'space': False, 'terrain': False, 'contours': False})
    p.evaluate('atlasReady')
    ev = p.evaluate
    btn = p.locator('#areaBtn')
    for object_id in ('rect1', 'poly1', 'circle2d', 'ellipse2d', 'square2d', 'pent2d', 'ngon2d'):
        ev(f"startShapeEdit(rows.find(r=>r.id==='{object_id}'))")
        btn.wait_for(state='visible')
        text = btn.inner_text().strip()
        assert 'м²' in text, (object_id, text)
        if object_id == 'poly1':
            assert 'м²' not in p.locator('#metric').inner_text()
        btn.click()
        assert 'га' in btn.inner_text(), (object_id, btn.inner_text())
        for _ in range(4):
            btn.click()
        assert 'м²' in btn.inner_text()
        ev('stopShapeEdit()')

    for object_id in ('cyl1', 'pin1'):
        ev(f"startShapeEdit(rows.find(r=>r.id==='{object_id}'))")
        assert btn.is_hidden(), object_id
        ev('stopShapeEdit()')

    ev("startShapeEdit(rows.find(r=>r.id==='rect1'))")
    seen = []
    for suffix in ('га', 'км²', 'сотк', 'акр', 'м²'):
        btn.click()
        text = btn.inner_text().strip()
        seen.append(text)
        assert suffix in text, (suffix, text)
    for _ in range(4):
        btn.click()
    assert 'акр' in btn.inner_text()
    assert ev("localStorage.getItem('geo.areaUnit')") == 'acre'
    p.screenshot(path=str(art / 'area-acres.png'))

    p.reload(wait_until='domcontentloaded')
    p.wait_for_function("typeof atlasReady !== 'undefined'")
    p.evaluate('atlasReady')
    p.evaluate("startShapeEdit(rows.find(r=>r.id==='rect1'))")
    btn.wait_for(state='visible')
    assert 'акр' in btn.inner_text()
    assert not errors, errors
    ctx.close()
    assert len(seen) == 5


def point_flow(browser, url):
    perf.mock_assets()
    art = perf.ROOT / 'artifacts' / 'card'
    art.mkdir(parents=True, exist_ok=True)
    ctx, p, errors = perf.open_page(
        browser, url, perf.Recorder(), library=make_rows(), viewport=(1280, 760),
        layers={'space': False, 'terrain': False, 'contours': False})
    p.evaluate('atlasReady')
    p.click('#pin')
    card = p.locator('#editorBar')
    card.wait_for(state='visible')
    assert p.locator('#editKind').inner_text() == 'Точка'
    assert p.locator('#editMeta').is_visible()
    assert p.locator('#editNote').get_attribute('placeholder') == 'Добавьте описание…'
    assert p.locator('#pinCoordBar').is_visible()
    assert p.locator('#editFields .editRow').count() == 2
    for field in ('latitude', 'longitude', 'reading', 'measureType', 'pinPaste', 'pinCopy', 'pinElevationValue'):
        assert p.locator('#' + field).is_visible(), field
    assert p.locator('#dialog, #edit').count() == 0
    p.screenshot(path=str(art / 'point-dark.png'))

    # Card pickers: Escape closes only the menu, Card stays open.
    p.click('#editLayerBtn')
    layer_menu = p.locator('#editLayerMenu')
    layer_menu.wait_for(state='visible')
    p.keyboard.press('Escape')
    assert layer_menu.is_hidden() and card.is_visible()

    # Create a layer and a folder from the card, same as for any draft.
    p.click('#editLayerBtn')
    layer_menu.get_by_text('Новый слой…').click()
    layer_menu.locator('input').fill('Полевые точки')
    layer_menu.locator('input').press('Enter')
    wait(p, "book.layers[0].name==='Полевые точки' && book.activeLayer===book.layers[0].id")
    assert 'Полевые точки' in p.locator('#editLayerBtn').get_attribute('title')
    p.click('#editFolderBtn')
    folder_menu = p.locator('#editFolderMenu')
    folder_menu.wait_for(state='visible')
    folder_menu.get_by_text('Новая папка…').click()
    folder_menu.locator('input').fill('Пробы')
    folder_menu.locator('button', has_text='Создать').click()
    wait(p, "book.folders.some(f=>f.name==='Пробы'&&f.id===book.activeFolder)")
    assert 'Пробы' in p.locator('#editFolderBtn').get_attribute('title')

    # Fill coordinates, type, measurement, note and favorite, then save in the card.
    p.fill('#editName', 'Проба 1')
    p.fill('#editNote', 'Вода у берега')
    p.click('#editFavorite')
    p.fill('#latitude', '55,751244')
    p.fill('#longitude', '37,618423')
    p.fill('#reading', '12.5')
    p.focus('#measureType')
    choices = p.locator('#typeChoices')
    choices.wait_for(state='visible')
    choices.get_by_text('Температура, °C').click()
    assert p.locator('#measureType').input_value() == 'Температура, °C'

    # Coordinates copy/paste icons use the clipboard in lat, lon order.
    ctx.grant_permissions(['clipboard-read', 'clipboard-write'])
    p.click('#pinCopy')
    p.wait_for_timeout(100)
    assert p.evaluate('navigator.clipboard.readText()') == '55.751244, 37.618423'
    p.evaluate("window.__pinElev=GeoScene.elevation; GeoScene.elevation=()=>42")
    p.evaluate("navigator.clipboard.writeText('12,5; 34.25')")
    p.click('#pinPaste')
    p.wait_for_function("document.querySelector('#latitude').value==='12.5' && document.querySelector('#longitude').value==='34.25'")
    p.wait_for_function("document.querySelector('#pinElevationValue').textContent==='42'")
    p.evaluate("(()=>{GeoScene.elevation=window.__pinElev})()")
    p.evaluate("navigator.clipboard.writeText('нет координат')")
    p.click('#pinPaste')
    p.wait_for_function("document.querySelector('#toast').textContent.includes('В буфере нет координат')")
    assert p.locator('#latitude').input_value() == '12.5' and p.locator('#longitude').input_value() == '34.25'
    p.fill('#latitude', '55,751244')
    p.fill('#longitude', '37,618423')
    p.click('#finish')
    p.wait_for_function("rows.some(r=>r.name==='Проба 1')")
    saved = p.evaluate("rows.find(r=>r.name==='Проба 1')")
    layer = p.evaluate("id=>layerOf(id)?.name", saved['layerId'])
    folder = p.evaluate("id=>folderOf(id)?.name", saved['folderId'])
    assert layer == 'Полевые точки' and folder == 'Пробы'
    assert saved['note'] == 'Вода у берега' and saved['favorite'] is True
    assert saved['value'] == 12.5 and p.evaluate("typeOf(rows.find(r=>r.name==='Проба 1').typeId)?.name") == 'Температура, °C'
    assert abs(saved['pts'][0][0] - 37.618423) < 1e-6 and abs(saved['pts'][0][1] - 55.751244) < 1e-6
    assert card.is_visible() and p.locator('#editName').input_value() == 'Проба 1'

    # A new point starts with an empty card and Cancel closes it.
    p.click('#pin')
    card.wait_for(state='visible')
    assert p.locator('#latitude').input_value() == '' and p.locator('#reading').input_value() == ''
    p.click('#cancel')
    p.wait_for_function("document.querySelector('#editorBar').hidden")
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
    area_flow(browser, url)
    point_flow(browser, url)
    browser.close()
    print('unified object card OK')


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        srv.shutdown()
