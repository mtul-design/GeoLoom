"""Import wizard: tables, units, multiple measurements, folders, XLSX and format fixes."""
import base64
import io
import json
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import perf
from playwright.sync_api import sync_playwright

ROOT = perf.ROOT


def cp1251(text):
    return text.replace('\n', '\r\n').encode('cp1251')


def make_xlsx(sheets):
    """Minimal XLSX (inline strings and numbers) for the reader tests."""
    def cell(ref, value):
        if isinstance(value, (int, float)):
            return f'<c r="{ref}"><v>{value}</v></c>'
        from xml.sax.saxutils import escape
        return f'<c r="{ref}" t="inlineStr"><is><t>{escape(str(value))}</t></is></c>'

    def colname(i):
        s = ''
        i += 1
        while i:
            i, r = divmod(i - 1, 26)
            s = chr(65 + r) + s
        return s

    sheet_xml = []
    for rows in sheets:
        body = []
        for ri, row in enumerate(rows, 1):
            cs = ''.join(cell(f'{colname(ci)}{ri}', v) for ci, v in enumerate(row) if v not in ('', None))
            body.append(f'<row r="{ri}">{cs}</row>')
        sheet_xml.append('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                         '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                         '<sheetData>' + ''.join(body) + '</sheetData></worksheet>')
    rels = ''.join(f'<Relationship Id="rId{i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i+1}.xml"/>' for i in range(len(sheets)))
    wb_sheets = ''.join(f'<sheet name="{s}" sheetId="{i+1}" r:id="rId{i+1}"/>' for i, s in enumerate(['Точки', 'Запасной'][:len(sheets)]))
    wb = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
          'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
          f'<sheets>{wb_sheets}</sheets></workbook>')
    wb_rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
               '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
               + rels + '</Relationships>')
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('xl/workbook.xml', wb)
        z.writestr('xl/_rels/workbook.xml.rels', wb_rels)
        for i, xml in enumerate(sheet_xml):
            z.writestr(f'xl/worksheets/sheet{i+1}.xml', xml)
    return out.getvalue()


def make_zip(files, method=zipfile.ZIP_DEFLATED):
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', method) as z:
        for name, data in files.items():
            z.writestr(name, data)
    return out.getvalue()


def wait_ready(page):
    page.wait_for_function("document.querySelector('#exchange[open]') && "
                           "(document.querySelector('#exchange .exSummary strong') || "
                           "!document.querySelector('#exchange .exError').hidden)")


def supply(page, name, data, mime='application/octet-stream'):
    with page.expect_file_chooser() as fc:
        page.evaluate('importLibrary()')
    fc.value.set_files(dict(name=name, mimeType=mime, buffer=data))
    wait_ready(page)


def drop_file(page, name, text):
    page.evaluate("""([name,text]) => {
      const dt=new DataTransfer();
      dt.items.add(new File([text],name,{type:'text/csv'}));
      for(const type of ['dragenter','dragover','drop']){
        window.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:dt}));
      }
    }""", [name, text])
    wait_ready(page)


def open_app(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(
        browser, url, perf.Recorder(),
        layers={'space': False, 'terrain': False, 'contours': False},
        viewport=(1280, 820), library=[])
    page.evaluate('atlasReady')
    page.click('#panel')
    page.wait_for_function("!document.body.classList.contains('fold')")
    return browser, ctx, page, errors


def main_tables(pw, url):
    browser, ctx, p, errors = open_app(pw, url)
    ev = p.evaluate
    p.set_default_timeout(8000)
    # The import entry point lives in the library header and is visible.
    assert p.locator('#importBtn').is_visible()
    csv = cp1251('Точка;Широта;Долгота;Папка;Температура, °C;Давление (гПа);Ветер, м/с\n'
                 'Проба 1;55,75;37,62;Берег;12,5;1013;4,2\n'
                 'Проба 2;55,76;37,62;Берег;13,0;1012;5,1\n'
                 'Проба 3;55,76;37,63;Берег;11,5;1011;3,8\n'
                 'Проба 4;55,75;37,63;Берег;12,0;;4,5\n')
    with p.expect_file_chooser() as fc:
        p.click('#importBtn')
    fc.value.set_files(dict(name='Полевые.csv', mimeType='text/csv', buffer=csv))
    wait_ready(p)
    dialog = p.locator('#exchange')
    text = dialog.inner_text()
    assert '4 объекта' in text and 'точек: 4' in text, text
    assert 'Температура, °C — 4' in text and 'Давление, гПа — 3' in text and 'Ветер, м/с — 4' in text, text
    assert 'Берег' in text and 'Импорт' in text
    assert p.locator('#exLayerName').input_value() == 'Полевые'
    assert p.locator('#exchange .exTable tbody tr').count() == 4
    p.locator('#exchange .exButtons .on').click()
    p.wait_for_function('rows.length===4 && book.layers.length===2')
    state = ev("""() => ({
      layer: book.layers[0].name, active: layerOf(book.activeLayer)?.name,
      importFolder: folderOf(book.activeFolder)?.name,
      folders: book.folders.filter(f=>!f.deleted).map(f=>f.name),
      rows: rows.map(r=>({name:r.name, folder:r.folder, kind:r.kind,
        measurements:r.measurements, value:r.value,
        types:r.measurements?.map(m=>typeOf(m.typeId)?.name)})),
      types: book.types.map(t=>t.name)
    })""")
    assert state['layer'] == 'Полевые' and state['active'] == 'Полевые'
    assert state['importFolder'] == 'Импорт', state
    assert set(state['folders']) == {'Импорт', 'Импорт · Берег'}, state
    assert all(r['folder'] == 'Импорт · Берег' for r in state['rows'])
    assert len(state['rows'][0]['measurements']) == 3 and state['rows'][0]['value'] == 12.5
    assert state['rows'][0]['types'] == ['Температура, °C', 'Давление, гПа', 'Ветер, м/с']
    assert len(state['rows'][3]['measurements']) == 2
    assert [r['name'] for r in state['rows']] == ['Проба 1', 'Проба 2', 'Проба 3', 'Проба 4']

    # Second import gets numbered layer and numbered import folder.
    supply(p, 'Полевые.csv', csv, 'text/csv')
    assert p.locator('#exLayerName').input_value() == 'Полевые 2'
    assert 'Импорт 2' in p.locator('#exchange').inner_text()
    p.keyboard.press('Escape')
    assert ev('rows.length') == 4

    # Existing layer choice appends to the selected layer.
    supply(p, 'Доп.csv', 'Точка;Широта;Долгота;Температура (C)\nДоп 1;55,8;37,7;7\n'.encode('utf-8'), 'text/csv')
    p.locator('#exchange input[name=dest][value=existing]').check()
    p.locator('#exTargetLayer').select_option(label='Полевые')
    assert 'Импорт 2' in p.locator('.exFolderHint').inner_text()
    p.locator('#exchange .exButtons .on').click()
    p.wait_for_function('rows.length===5')
    state = ev("""() => ({
      layers:book.layers.filter(l=>!l.deleted).map(l=>l.name),
      folder:rows.find(r=>r.name==='Доп 1').folder,
      fid:rows.find(r=>r.name==='Доп 1').folderId
    })""")
    assert set(state['layers']) == {'Полевые', 'Мои объекты'} and state['folder'] == 'Импорт 2', state
    assert ev("folderOf(rows.find(r=>r.name==='Доп 1').folderId)?.name") == 'Импорт 2'

    # Multi-measurement card: add and remove rows, persist through commit.
    p.evaluate("startShapeEdit(rows.find(r=>r.name==='Проба 1'))")
    p.locator('#editorBar').wait_for(state='visible')
    assert p.locator('.pinMeasureItem').count() == 3
    assert p.locator('#reading').input_value() == '12.5'
    p.click('#pinAddMeasurement')
    assert p.locator('.pinMeasureItem').count() == 4
    last = p.locator('.pinMeasureItem').last
    last.locator('.measureValueInput').fill('81')
    last.locator('.measureTypeInput').fill('Влажность, %')
    last.locator('.measureTypeInput').press('Tab')
    p.wait_for_function("rows.find(r=>r.name==='Проба 1').measurements.length===4")
    assert p.evaluate("rowMeasurements(rows.find(r=>r.name==='Проба 1')).map(m=>typeOf(m.typeId)?.name).at(-1)") == 'Влажность, %'
    # Removing the extra row returns to three measurements.
    p.locator('.pinMeasureItem').last.locator('.pinMeasureRemove').click()
    p.wait_for_function("rows.find(r=>r.name==='Проба 1').measurements.length===3")
    p.keyboard.press('Escape')

    # Surfaces for different measurements are separate result layers.
    p.evaluate("Analysis.open(folderId=rows.find(r=>r.name==='Проба 1').folderId)")
    panel = p.locator('#analysisWizard')
    indicator = panel.locator('[name=indicator]')
    options = indicator.locator('option').all_text_contents()
    assert any('Температура, °C' in x for x in options) and any('Давление, гПа' in x for x in options), options
    indicator.select_option(label=[x for x in options if 'Давление' in x][0])
    panel.locator('#analysisRun').click()
    panel.locator('#analysisApply').click()
    panel.wait_for(state='detached')
    p.wait_for_function("book.layers.filter(l=>l.analysis).length===1 && Analysis.ready(book.layers.filter(l=>l.analysis)[0])")
    first_analysis = ev("book.layers.find(l=>l.analysis).name")
    assert 'Давление, гПа' in first_analysis
    ev("Analysis.open(rows.find(r=>r.name==='Проба 1').folderId)")
    p.locator('#analysisWizard [name=indicator]').select_option(label=[x for x in options if 'Температура' in x][0])
    p.locator('#analysisRun').click()
    p.locator('#analysisApply').click()
    p.locator('#analysisWizard').wait_for(state='detached')
    p.wait_for_function("book.layers.filter(l=>l.analysis).length===2")
    names = ev("book.layers.filter(l=>l.analysis).map(l=>l.name)")
    assert any('Температура, °C' in x for x in names) and any('Давление, гПа' in x for x in names), names
    assert len(set(names)) == 2

    # Generic headers: mapping fixes unrecognised coordinates and ignores extra column.
    supply(p, 'generic.csv', 'A;B;C;D\n37.6;55.75;10;99\n37.61;55.76;20;88\n'.encode(), 'text/csv')
    assert not p.locator('#exchange .exError').is_hidden()
    assert 'Не найдены столбцы долготы и широты' in p.locator('#exchange .exError').inner_text()
    rows_map = p.locator('.exMapRow')
    rows_map.nth(0).locator('select').select_option('lon')
    rows_map.nth(1).locator('select').select_option('lat')
    rows_map.nth(3).locator('select').select_option('ignore')
    wait_ready(p)
    assert p.locator('.exSummary').inner_text().find('C — 2') >= 0
    p.locator('#exLayerName').fill('Ручная')
    p.locator('#exchange .exButtons .on').click()
    p.wait_for_function('rows.length===7')
    assert ev("(()=>{const l=book.layers.find(l=>l.name==='Ручная'); const r=rows.find(r=>r.layerId===l.id); return rowMeasurements(r).length===1 && rowMeasurements(r)[0].value===10 && r.pts[0][0]===37.6 && r.pts[0][1]===55.75;})()")

    # Units row below header and drag&drop entry point.
    drop_file(p, 'units.csv', 'Точка;Широта;Долгота;Температура;Влажность\n;;;°C;%\nП1;55,1;37,1;10,5;80\n')
    assert p.locator('.exSummary').inner_text().find('Температура, °C — 1') >= 0
    assert 'Влажность, % — 1' in p.locator('.exSummary').inner_text()
    p.locator('#exchange .exButtons .on').click()
    p.wait_for_function('rows.length===8')
    got = ev("rowMeasurements(rows[0]).map(m=>typeOf(m.typeId)?.name).join('|')")
    assert got == 'Температура, °C|Влажность, %', got
    assert not errors, errors
    browser.close()


def main_formats(pw, url):
    browser, ctx, p, errors = open_app(pw, url)
    ev = p.evaluate
    p.set_default_timeout(8000)

    # XLSX with a sheet picker and multiple measurements/units.
    xlsx = make_xlsx([
        [['Точка', 'Широта', 'Долгота', 'Температура, °C', 'Давление (гПа)'],
         ['X1', 55.75, 37.62, 12.5, 1013],
         ['X2', 55.76, 37.63, 13.5, 1012]],
        [['Точка', 'Широта', 'Долгота'], ['Y1', 40, 40]],
    ])
    supply(p, 'table.xlsx', xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    assert '2 объекта' in p.locator('.exSummary').inner_text()
    assert p.locator('#exchange select[name=sheet]').count() == 1
    p.locator('#exchange .exButtons .on').click()
    p.wait_for_function('rows.length===2 && book.layers.length===2')
    assert ev("(()=>{const r=rows[0]; return r.pts[0][0]===37.62 && rowMeasurements(r).length===2 && rowMeasurements(r)[0].value===12.5;})()")

    # KML with altitude is accepted; GPX duplicate consecutive points are deduplicated.
    kml = ('<?xml version="1.0" encoding="utf-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>'
           '<Placemark><name>Точка KML</name><Point><coordinates>37.6,55.7,0</coordinates></Point></Placemark>'
           '<Placemark><name>Линия KML</name><LineString><coordinates>37.6,55.7,0 37.7,55.8,120</coordinates></LineString></Placemark>'
           '</Document></kml>')
    supply(p, 'alt.kml', kml.encode(), 'application/vnd.google-earth.kml+xml')
    assert '2 объекта' in p.locator('.exSummary').inner_text()
    p.locator('#exchange .exButtons .on').click()
    p.wait_for_function('rows.length===4 && book.layers.length===3')
    assert ev("rows[0].pts[0].length===2 && rows[1].kind==='path' && rows[1].pts.length===2")

    gpx = ('<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Дубль</name><trkseg>'
           '<trkpt lat="55" lon="37"/><trkpt lat="55" lon="37"/><trkpt lat="55.1" lon="37.1"/></trkseg></trk></gpx>')
    supply(p, 'dup.gpx', gpx.encode(), 'application/gpx+xml')
    p.locator('#exchange .exButtons .on').click()
    p.wait_for_function('rows.length===5')
    assert ev("rows[0].kind==='path' && rows[0].pts.length===2")

    # GeoJSON with multiple measurements round-trips through parseImport.
    geo = {'type': 'Feature', 'properties': {'name': 'Мульти', 'kind': 'pin',
           'measurements': [{'type': 'Температура, °C', 'value': 5}, {'type': 'Влажность, %', 'value': 80}]},
           'geometry': {'type': 'Point', 'coordinates': [40, 50]}}
    supply(p, 'multi.geojson', json.dumps(geo, ensure_ascii=False).encode(), 'application/geo+json')
    assert 'Температура, °C — 1' in p.locator('.exSummary').inner_text()
    p.locator('#exchange .exButtons .on').click()
    p.wait_for_function('rows.length===6')
    assert ev("(()=>{const r=rows[0]; const f=feature(r); return f.properties.measurements.length===2 && parseImport(f)[0].measurements.length===2;})()")

    # CSV legacy type/value/unit columns.
    legacy = cp1251('Точка;Широта;Долгота;Показатель;Значение;Единица;Папка\nЛ1;50;40;Солёность;0;‰;Устье\n')
    supply(p, 'legacy.csv', legacy, 'text/csv')
    text = p.locator('.exSummary').inner_text()
    assert 'Солёность, ‰ — 1' in text, text
    p.locator('#exchange .exButtons .on').click()
    p.wait_for_function('rows.length===7')
    assert ev("(()=>{const r=rows[0];return r.folder.endsWith('· Устье');})()")
    assert ev("rowMeasurements(rows[0])[0].value===0")
    assert ev("typeOf(rowMeasurements(rows[0])[0].typeId).name==='Солёность, ‰'")

    # Error rows are reported with numbers and do not change storage.
    before = ev("localStorage.getItem('geo.library.v3')")
    supply(p, 'bad.csv', 'lon;lat;t\n37;55;1\n38;91;2\n'.encode(), 'text/csv')
    err = p.locator('#exchange .exError')
    assert not err.is_hidden() and 'Строка 3' in err.inner_text(), err.inner_text()
    assert p.locator('#exchange .exButtons .on').is_disabled()
    p.keyboard.press('Escape')
    assert ev("localStorage.getItem('geo.library.v3')") == before
    assert not errors, errors
    ctx.close()
    browser.close()


def pure_readers(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(
        browser, url, perf.Recorder(),
        layers={'space': False, 'terrain': False, 'contours': False}, library=[])
    page.evaluate('atlasReady')
    ev = page.evaluate
    # A bare value needs an explicit type or an explicit ignore in both table readers.
    before = ev('localStorage.getItem(libKey)')
    for name, payload in [('value.csv', b'lon,lat,value\n37,55,12\n'),
                          ('value.xlsx', make_xlsx([[['lon','lat','value'],[37,55,12]]]))]:
        supply(page, name, payload)
        submit = page.locator('#exchange [type=submit]')
        assert submit.is_disabled() and 'тип' in page.locator('.exError').inner_text().lower()
        assert ev('localStorage.getItem(libKey)') == before
        page.locator('[aria-label="Роль столбца value"]').select_option('ignore')
        assert submit.is_enabled() and 'value' in page.locator('.exSummary').inner_text()
        page.locator('[aria-label="Роль столбца value"]').select_option('value')
        page.locator('#exchange [name=valueType]').fill('Высота, м')
        page.locator('#exchange [name=valueType]').press('Tab')
        assert submit.is_enabled() and 'Высота, м' in page.locator('.exSummary').inner_text()
        submit.click()
        page.wait_for_function("rows.length===1 && !writing")
        assert ev("rows[0].value===12 && typeOf(rows[0].typeId).name==='Высота, м'")
        assert ev('undoLast()')
        assert ev('localStorage.getItem(libKey)') == before
    for extra in ['101,m', '100,km', 'text,m']:
        supply(page, 'bad.csv', ('id,order,lon,lat,kind,name,level,unit\na,1,37,55,path,X,100,m\na,2,38,56,path,X,'+extra).encode())
        assert page.locator('#exchange [type=submit]').is_disabled()
        assert 'Строка 3' in page.locator('.exError').inner_text()
        page.keyboard.press('Escape')
        assert ev('localStorage.getItem(libKey)') == before
    for headers, cells in [
            (['value', 'unit'], ['12', 'm']),
            (['value','type','unit'], ['12','Высота, см','м']),
            (['level (м)','unit'], ['100','км']),
            (['value','type'], ['', 'Давление']),
            (['showPoints'], ['-1']),
            (['measurements'], ['[{"type":"T","value":false}]']),
            (['color'], ['red']),
            (['x'], ['17'])]:
        plan = ev("rows=>ImportTables.planTable(rows)", [['lon','lat', *headers],[37,55,*cells]])
        assert not plan['ok'] and plan['errors'], plan
    # Windows-1251, UTF-16 and delimiter/decimal sniffing.
    assert ev("(t=>ImportTables.decodeText(new Uint8Array([...new TextEncoder().encode('')])) === '')('')")
    cp = base64.b64encode('Долгота;Широта\n37,5;55,5\n'.encode('cp1251')).decode()
    assert ev(f"ImportTables.decodeText(Uint8Array.from(atob('{cp}'),c=>c.charCodeAt(0)))").startswith('Долгота')
    utf16 = base64.b64encode('Широта\tДолгота\n55\t37\n'.encode('utf-16')).decode()
    assert ev(f"ImportTables.parseCSV(Uint8Array.from(atob('{utf16}'),c=>c.charCodeAt(0))).delimiter") == '\t'

    # Shapefile ZIP in a nested folder with extra metadata is flattened for the host.
    files = {'layer/roads.shp': b'SHP', 'layer/roads.shx': b'SHX', 'layer/roads.dbf': b'DBF',
             'layer/roads.prj': b'PRJ', 'layer/roads.cpg': b'UTF-8',
             'layer/roads.sbn': b'IGN', '__MACOSX/layer/._roads.shp': b'JUNK', 'readme.txt': b'X'}
    nested = base64.b64encode(make_zip(files)).decode()
    out = ev(f"async b64=>{{const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)); const r=await ImportTables.normalizeShapeZip(bytes); return btoa(String.fromCharCode(...r));}}", nested)
    with zipfile.ZipFile(io.BytesIO(base64.b64decode(out))) as z:
        names = sorted(z.namelist())
        assert names == ['geoloom.cpg', 'geoloom.dbf', 'geoloom.prj', 'geoloom.shp', 'geoloom.shx'], names
        assert z.read('geoloom.shp') == b'SHP' and z.read('geoloom.prj') == b'PRJ'
    bad = base64.b64encode(make_zip({'a/x.shp': b'1', 'a/x.dbf': b'2'})).decode()
    msg = ev(f"async b64=>{{try{{await ImportTables.normalizeShapeZip(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)));return 'ok'}}catch(e){{return e.message}}}}", bad)
    assert 'не хватает' in msg and '.prj' in msg, msg
    assert not errors, errors
    ctx.close()
    browser.close()


if __name__ == '__main__':
    perf.mock_assets()
    server, number = perf.start_server()
    try:
        with sync_playwright() as pw:
            pure_readers(pw, f'http://127.0.0.1:{number}/index.html')
            main_tables(pw, f'http://127.0.0.1:{number}/index.html')
            main_formats(pw, f'http://127.0.0.1:{number}/index.html')
        print('Import tables, formats and measurements OK')
    finally:
        server.shutdown()
