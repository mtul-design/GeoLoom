"""Generate user samples and exercise browser import/export. Run at repository root."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT = Path('artifacts/exchange')
OUT.mkdir(exist_ok=True, parents=True)
LINES = dict(type="FeatureCollection", features=[
    dict(type="Feature", id="a", properties=dict(name="Отрезок", kind="line"),
         geometry=dict(type="LineString", coordinates=[[37.618423,55.751244],[37.62356,55.75]])),
    dict(type="Feature", id="b", properties=dict(name="Путь", kind="path"),
         geometry=dict(type="LineString", coordinates=[[37.6,55.76],[37.61,55.75],[37.62,55.759],[37.625,55.751]]))
])

def main(page):
    # Isolated secure origin for real Storage, navigator.locks and import history.
    page.route("https://atlas.geoloom.local/", lambda r:r.fulfill(content_type="text/html", body=
        '<button id="import"></button><button id="single"></button><button id="save"></button><span id="storage"></span>'))
    page.goto("https://atlas.geoloom.local/")
    page.evaluate("""() => {
      const noop=()=>{};
      Object.assign(window,{$:id=>document.getElementById(id),notify:noop,renderLibrary:noop,resetList:noop,
        logEvent:noop,renderUserLayers:noop,syncEditUI:noop,draw:noop,map:{terrain:false},
        meters:(a,b)=>maplibregl.LngLat.convert(a).distanceTo(maplibregl.LngLat.convert(b))})
    }""")
    for module in ('vendor/maplibre-gl','geometry','project','features','import-tables','exchange','analysis'):
        page.add_script_tag(path=f"app/{module}.js")
    assert page.evaluate("typeof Exchange==='object'"), 'No exchange UI'
    page.evaluate('loadLibrary()')
    bare = {'type':'Feature', 'geometry':{'type':'Point','coordinates':[37,55]},
            'properties':{'value':0,'unit':'m'}}
    load(page,'bare.geojson',json.dumps(bare).encode())
    assert page.locator('#exchange [type=submit]').is_disabled()
    assert page.locator('#exchange [name=valueType]').count()==1
    page.locator('#exchange [name=valueType]').fill('Высота')
    page.locator('#exchange [name=valueType]').press('Tab')
    page.locator('#exchange [type=submit]').click()
    page.wait_for_function('rows.length===1 && !writing')
    assert page.evaluate("rows[0].value===0 && typeOf(rows[0].typeId).name==='Высота, m'")
    assert page.evaluate('undoLast()')
    for fmt in ('csv','geojson'):
        page.evaluate("""() => Exchange.save([
          {...item('path',[[37,55],[38,56]],'100 m'),level:100,unit:'m',color:'#003344',
            stroke:'#112233',opacity:59,strokeOpacity:20,showPoints:false,divisions:false},
          {...item('line',[[37,55],[38,56]],'L'),level:0,unit:'m',showPoints:true},
          setRowMeasurements(item('pin',[[37,55]],'M'),[{typeId:'tempC',value:-1.55},{typeId:'humidity',value:0}])
        ])""")
        page.locator('#exchange [name=format]').select_option(fmt)
        with page.expect_download() as save:
            page.locator('#exchange [type=submit]').click()
        load(page,'roundtrip.'+fmt,save.value.path().read_bytes())
        assert page.locator('#exchange [type=submit]').is_enabled(),page.locator('#exchange').inner_text()
        page.locator('#exchange [type=submit]').click()
        page.wait_for_function('rows.length===3 && !writing')
        result = page.evaluate('collection(rows).features.map(f=>f.properties)')
        assert [x.get('level') for x in result[:2]] == [100,0] and [x.get('unit') for x in result[:2]] == ['m','m'], result
        assert [x.get('showPoints') for x in result[:2]] == [False,True], result
        assert all(result[0].get(k)==v for k,v in dict(stroke='#112233',color='#003344',opacity=59,
                                                        strokeOpacity=20,divisions=False).items()),result
        assert result[2]['measurements']==[{'type':'Температура, °C','value':-1.55},
                                           {'type':'Влажность, %','value':0}], result
        assert page.evaluate('undoLast()')
    for fmt in ('geojson','csv','gpx','kml'):
        page.evaluate('d=>Exchange.save([...parseImport(d),{deleted:true}])', LINES)
        page.locator('#exchange [name=format]').select_option(fmt)
        dest = OUT / f'lines.{fmt}'
        with page.expect_download() as save:
            page.locator('#exchange [type=submit]').click()
        save.value.save_as(dest)
        load(page, dest.name, dest.read_bytes())
        page.locator('#exchange [type=submit]').click()
        page.wait_for_function('rows.length===2')
        rows = page.evaluate('collection(rows).features')
        assert [x['geometry'] for x in rows] == [x['geometry'] for x in LINES['features']], fmt
        assert [x['properties']['name'] for x in rows] == ['Отрезок', 'Путь'], fmt
        assert [x['properties']['kind'] for x in rows] == ['line','path'], fmt
        assert page.evaluate('book.layers.length===2&&undoStack.length===1')
        assert page.evaluate('undoLast()')
        assert page.evaluate('book.layers.length===1&&rows.length===0')
    page.evaluate("""() => {
        const cylinder = {...makeShape('circle',true,[37.6,55.75],'Цилиндр'),size:10,height:40,base:100};
        Exchange.save([Geo.rotate(cylinder,'X',90)])
    }""")
    with page.expect_download() as save:
        page.locator('#exchange [type=submit]').click()
    body = save.value.path().read_bytes()
    load(page,'body.geojson',body)
    page.locator('#exchange [type=submit]').click()
    page.wait_for_function('rows.length===1')
    assert page.evaluate("""() => {
        const r=rows[0],axis=Geo.orient(r,[0,0,1]);
        return r.name==='Цилиндр'&&r.threeD&&r.kind==='circle'&&r.size===10&&r.height===40
          &&r.baseMode==='sea'&&Math.abs(r.base-110)<1e-8&&Math.abs(axis[1]+1)<1e-8
    }""")
    assert page.evaluate('undoLast()')
    invalid=json.loads(body)
    del invalid['features'][0]['properties']['q']
    load(page,'body.geojson',json.dumps(invalid).encode())
    assert page.locator('#exchange [type=submit]').is_disabled(),'Missing versioned orientation accepted'
    page.keyboard.press('Escape')
    load(page,"test.csv",'X;Y;Тип;Значение;Папка;Имя\n37,6;55,5;"Солёность, ‰";0;Берег;<img src=x>'.encode())
    page.locator('#exchange [name=decimal]').select_option(',')
    assert page.locator('#exchange img').count()==0
    page.locator('#exchange [type=submit]').click()
    page.wait_for_function('rows.length===1')
    row = page.evaluate('feature(rows[0])')
    assert row['geometry']['coordinates'] == [37.6,55.5]
    assert row['properties']['folder']=='Импорт · Берег' and row['properties']['value']==0
    assert row['properties']['type']=='Солёность, ‰'
    assert row['properties']['name']=='<img src=x>'
    original=page.evaluate('localStorage.getItem(libKey)')
    errors=[]
    for filename, payload in [('bad.csv',b'lon,lat\n5,2\n6,91'),('bad.kml',b'<!DOCTYPE kml><kml/>'),
           ('links.kml',b'<kml><Placemark><Point><coordinates>1,2</coordinates></Point><styleUrl>https://example.invalid/style</styleUrl></Placemark></kml>'),
           ('bad-kind.geojson',b'{"type":"Feature","properties":{"kind":["circle"]},"geometry":{"type":"Point","coordinates":[0,1]}}'),
           ('bad-fields.geojson',b'{"type":"Feature","properties":{"value":[5],"type":"t"},"geometry":{"type":"Point","coordinates":[0,1]}}'),
           ('bad-crs.geojson',b'{"type":"Feature","crs":{"type":"name","properties":{"name":["EPSG:4326"]}},"geometry":{"type":"Point","coordinates":[0,1]}}'),
           ('bad.gpx',b'<gpx><wpt lat="3"/></gpx>'),('bad.geojson',b'{'),
           ('bad.geojson',json.dumps(dict(**LINES,crs={'type':'name','properties':{'name':'EPSG:3857'}})).encode())]:
        load(page,filename,payload)
        if not page.locator('#exchange [type=submit]').is_disabled():
            errors.append(filename)
        page.keyboard.press('Escape')
        assert page.evaluate('localStorage.getItem(libKey)')==original
    page.evaluate("book.layers.push({id:'recovering',analysis:{points:[]}})")
    page.evaluate('exportLibrary()')
    if page.locator('#exchange[open]').count():
        errors.append("Partial export while analysis pending")
        page.keyboard.press('Escape')
    page.evaluate("book.layers.pop()")
    assert not errors,errors
    load(page,'lines.geojson',json.dumps(LINES).encode())
    page.keyboard.press('Escape')
    assert page.evaluate('localStorage.getItem(libKey)')==original
    load(page,'lines.geojson',json.dumps(LINES).encode())
    page.evaluate("""()=>{Storage.prototype.setItem=()=>{throw new DOMException('Full','QuotaExceededError')}}""")
    page.locator('#exchange [type=submit]').click()
    page.wait_for_selector('#exchange .exError')
    assert page.evaluate('localStorage.getItem(libKey)')==original
    assert page.evaluate('rows.length===1&&book.layers.length===2&&undoStack.length===1')
    print("Exchange browser round-trips, CSV mapping, markup, corrupt input and cancel passed")

def load(page,filename,data):
    with page.expect_file_chooser() as opening:
        page.evaluate('importLibrary()')
    opening.value.set_files(dict(name=filename,mimeType='application/octet-stream',buffer=data))
    page.wait_for_function("document.querySelector('#exchange[open]') && (document.querySelector('#exchange .exSummary').childElementCount>0 || !document.querySelector('#exchange .exError').hidden)")

if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge',headless=True)
        page = browser.new_page()
        page.set_default_timeout(4000)
        main(page)
        browser.close()
