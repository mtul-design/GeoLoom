"""Run P4/P5 against local MapLibre, the real worker and v3 storage in a fresh Edge profile."""
import perf
from playwright.sync_api import sync_playwright


SHELL = """<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="vendor/maplibre-gl.css"><link rel="stylesheet" href="ui.css">
<link rel="stylesheet" href="analysis.css"><div id="map"></div><span id="storage"></span>
<script src="vendor/maplibre-gl.js"></script><script src="project.js"></script>
<script src="analysis-core.js"></script><script src="analysis.js"></script>
<script>
const $=id=>document.getElementById(id);
const errors=[];
const map=new maplibregl.Map({container:'map',style:{version:8,sources:{},layers:[]},center:[40,50],zoom:12});
map.on('error',e=>errors.push(String(e.error)));
function notify(s){window.warning=s}
function logEvent(){}
const LayerStack={custom:new Map()};
function drawingAnchor(){}
function renderLibrary(){}
function syncEditUI(){}
function renderUserLayers(){}
function draw(){Analysis.update()}
const ready=Promise.all([loadLibrary(),new Promise(resolve=>map.once('load',resolve))]).then(draw);
</script>"""


def run(pw, port):
    browser = pw.chromium.launch(channel='msedge', headless=True)
    page = browser.new_page(viewport={"width": 900, "height": 610})
    page.set_default_timeout(10000)
    page.route('**/__analysis__', lambda route: route.fulfill(content_type='text/html', body=SHELL))
    failures = []
    page.on('pageerror', lambda e: failures.append(str(e)))
    page.goto(f'http://127.0.0.1:{port}/__analysis__')
    page.evaluate('ready')
    assert page.evaluate("""() => {
      const folders=['A','B'].map(id=>({id,layerId:'home',name:'<b>Берег</b>'}));
      const pins=[[39.99,50,10],[40,50.01,20],[40.01,50,30],[40,49.99,40],[40,50,999]]
        .map(([x,y,value],i)=>({...item('pin',[[x,y]],'Точка '+i),hidden:i===1,
         value,typeId:'tempC',folderId:i===4?'B':'A'}));
      return commit(pins,false,true,{...book,folders});
    }""")
    page.evaluate("Analysis.open('A',rows)")
    assert 'папк' in page.evaluate('window.warning')
    page.evaluate("Analysis.open('A')")
    panel = page.locator('#analysisWizard')
    assert panel.locator('b').count() == 0
    assert 'скрытых 1' in panel.inner_text().lower()
    panel.locator('[name=interval]').fill('5')
    page.evaluate("document.getElementById('analysisRun').click(); document.getElementById('analysisCancel').click()")
    assert page.evaluate('book.layers.length') == 1
    page.evaluate("""() => {
      Analysis.open('A');
      $('analysisRun').click();
      const step=document.querySelector('[name=step]');
      step.value='0';
      step.dispatchEvent(new Event('input',{bubbles:true}));
    }""")
    assert panel.locator('#analysisApply').is_disabled()
    assert panel.locator('#analysisRun').is_disabled()
    panel.locator('#analysisCancel').click()
    page.evaluate("""() => {
      Analysis.open('A');
      $('analysisRun').click();
      rows=rows.map((r,i)=>i===0?{...r,value:11}:r);
    }""")
    panel.wait_for(state='detached')
    assert 'изменился' in page.evaluate('window.warning')
    assert page.evaluate('book.layers.length') == 1
    page.evaluate('rows=rows.map((r,i)=>i===0?{...r,value:10}:r)')
    page.evaluate("Analysis.open('A')")
    panel.locator('[name=interval]').fill('5')
    panel.locator('#analysisRun').click()
    panel.locator('#analysisApply').click()
    panel.wait_for(state='detached')
    page.wait_for_function('Analysis.ready(book.layers[0])')
    assert page.evaluate("""() => {
      const layer=book.layers[0], a=layer.analysis, lines=Analysis.lines(layer);
      return a.points.length===4 && !Analysis.status(layer) && lines.length>0 &&
       lines.every(l=>l.kind==='path'&&l.unit==='°C'&&l.level%5===0&&l.pts.length>1) &&
       !JSON.stringify(a).includes('pixels') && undoStack.length===2 &&
       map.getStyle().layers.some(l=>l.type==='raster');
    }""")
    assert page.evaluate('undoLast()')
    assert page.evaluate('book.layers.length===1 && !map.getStyle().layers.some(l=>l.type==="raster")')
    assert page.evaluate('redoLast()')
    page.wait_for_function('Analysis.ready(book.layers[0])')
    assert page.evaluate("""() => {
      const layer=book.layers[0];
      book.layers.unshift({...layer,id:'another',analysis:{...layer.analysis}});
      draw();
      return true;
    }""")
    page.wait_for_function('Analysis.ready(book.layers[0])')
    original = page.evaluate("map.getStyle().layers.filter(l=>l.type==='raster').map(l=>l.id)")
    assert len(original) == 2
    page.evaluate('book.layers.splice(0,2,book.layers[1],book.layers[0]);draw()')
    assert page.evaluate("map.getStyle().layers.filter(l=>l.type==='raster').map(l=>l.id)") == original[::-1]
    page.evaluate('book.layers.splice(1,1);draw()')
    assert page.evaluate('patch(rows[0],{pts:[[39.98,50]]})')
    assert 'пересчёт' in page.evaluate('Analysis.status(book.layers[0])')
    page.evaluate("Analysis.open('A',[],book.layers[0].id)")
    panel.locator('#analysisRun').click()
    panel.locator('#analysisApply').click()
    panel.wait_for(state='detached')
    assert page.evaluate('book.layers.length===2 && !Analysis.status(book.layers[0])')
    # Mirror trashGroup's detach option and keep other folders intact.
    assert page.evaluate("""commit(rows.map(r=>r.folderId==='A'?{...r,folderId:'',folder:''}:r),
      false,true,{...book,folders:book.folders.map(f=>f.id==='A'?{...f,deleted:true}:f)})""")
    assert 'удалён' in page.evaluate('Analysis.status(book.layers[0])')
    assert not page.evaluate('errors')
    page.reload()
    page.evaluate('ready')
    page.wait_for_function('Analysis.ready(book.layers[0])')
    assert page.evaluate('Analysis.lines(book.layers[0]).length>0')
    page.evaluate("Analysis.open('A',[],book.layers[0].id)")
    assert 'удалён' in page.evaluate('window.warning')
    assert not page.evaluate('errors')
    assert not failures, failures
    browser.close()


def integrated(pw, port):
    """Exercise the actual catalogue, styling and drawing order, including a fill without lines."""
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, failures = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
                                         perf.Recorder(), library=[],
                                         layers={'space': False, 'terrain': False, 'contours': False})
    page.set_default_timeout(10000)
    ev = page.evaluate
    ev('atlasReady')
    assert ev("""() => {
      const points=[[39.99,50,10],[40,50.01,20],[40.01,50,30],[40,49.99,40]];
      return importRows(points.map(([x,y,value],i)=>({...item('pin',[[x,y]],'Проба '+i),
        value,type:'Температура, °C',folder:'Берег'})),'Вода')
    }""")
    ev('layersOpen(true)')
    page.locator('#myLayers .sub', has_text='Берег').locator('select').select_option('Построить поверхность')
    panel = page.locator('#analysisWizard')
    panel.locator('[name=mode]').select_option('color')
    panel.locator('#analysisRun').click()
    panel.locator('#analysisApply').click()
    panel.wait_for(state='detached')
    assert ev('Analysis.ready(book.layers[0]) && !Analysis.lines(book.layers[0]).length')
    ev('layersOpen(true)')
    page.locator('#myLayers .catalogRow select').first.select_option('Экспорт')
    assert 'изолиний' in page.locator('#toast').inner_text()
    ev('map.jumpTo({center:[25,46]}); layersOpen(true)')
    page.locator('#myLayers .destination').first.click()
    page.wait_for_function('!map.isMoving()')
    assert ev('Math.abs(map.getCenter().lng-40)<.001 && Math.abs(map.getCenter().lat-50)<.001'), ev('map.getCenter()')
    # Rebuilding vector layers must preserve the order of the derived raster.
    assert ev("newLayer('Ещё один слой')")
    assert ev('reorderLayer(book.layers[0].id,3)')
    assert ev('reorderLayer(book.layers[3].id,2)')
    assert ev("""() => {
      const ids=map.getLayersOrder();
      const i=ids.findIndex(id=>id.startsWith('idw-'));
      // Draped paths and rasters precede live point symbols on the globe.
      const path=ids.indexOf('path-'+book.layers[1].id), points=ids.indexOf('points-'+book.layers[1].id);
      return path>=0 && path<i && i<points && points<ids.indexOf('editor-scene');
    }"""), ev("map.getLayersOrder().slice(-28)")
    assert not failures, failures
    ctx.close()
    browser.close()


if __name__ == '__main__':
    server, number = perf.start_server()
    try:
        with sync_playwright() as playwright:
            run(playwright, number)
            integrated(playwright, number)
        print('P4/P5 Edge OK')
    finally:
        server.shutdown()
