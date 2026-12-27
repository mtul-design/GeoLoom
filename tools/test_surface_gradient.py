"""Editing a gradient in ColorLibrary recolors an existing surface without recalculating it."""
import perf
from playwright.sync_api import sync_playwright

SHELL = """<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="vendor/maplibre-gl.css"><link rel="stylesheet" href="ui.css">
<link rel="stylesheet" href="analysis.css"><link rel="stylesheet" href="color-library.css">
<div id="map"></div><span id="storage"></span>
<script src="vendor/maplibre-gl.js"></script><script src="project.js"></script>
<script src="color-library.js"></script><script src="analysis-core.js"></script><script src="analysis.js"></script>
<script>
const $=id=>document.getElementById(id);
const errors=[];
const map=new maplibregl.Map({container:'map',style:{version:8,sources:{},layers:[]},center:[40,50],zoom:12});
map.on('error',e=>errors.push(String(e.error)));
function notify(s){window.warning=s}
function logEvent(){}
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
    page.set_default_timeout(12000)
    failures = []
    page.on('pageerror', lambda e: failures.append(str(e)))
    page.route('**/__surface_gradient__', lambda route: route.fulfill(content_type='text/html', body=SHELL))
    page.goto(f'http://127.0.0.1:{port}/__surface_gradient__')
    page.evaluate('ready')
    page.evaluate("""() => {
      const folders=[{id:'A',layerId:'home',name:'Берег'}];
      const pins=[[39.99,50,10],[40,50.01,20],[40.01,50,30],[40,49.99,40]]
        .map(([x,y,value],i)=>({...item('pin',[[x,y]],'Точка '+i),
          value,typeId:'tempC',folderId:'A'}));
      return commit(pins,false,true,{...book,folders});
    }""")
    page.evaluate("Analysis.open('A')")
    assert page.locator('#analysisWizard [name=palette]').input_value() == 'thermal'
    page.locator('#analysisRun').click()
    page.locator('#analysisApply').click()
    page.wait_for_function("Analysis.ready(book.layers[0]) && map.getStyle().layers.some(l=>l.type==='raster')")

    def first_pixel():
        return page.evaluate("""() => {
          const layer=map.getStyle().layers.find(l=>l.type==='raster');
          const src=map.getSource(layer.source),canvas=src?.getCanvas?.()||src?.canvas;
          if(!canvas||!canvas.width)return null;
          const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
          for(let i=0;i<data.length;i+=4)if(data[i+3]>200)return [data[i],data[i+1],data[i+2]];
          return null;
        }""")

    before = first_pixel()
    assert before and before != [255, 0, 0], before
    # Editing the gradient used by the surface recolors the live raster; no worker recalculation.
    ok = page.evaluate("ColorLibrary.updateGradient('thermal',{stops:[{pos:0,color:'#ff0000'},{pos:1,color:'#ff0000'}]})")
    assert ok
    page.wait_for_function("""() => {
      const layer=map.getStyle().layers.find(l=>l.type==='raster');
      const src=layer&&map.getSource(layer.source),canvas=src&&(src.getCanvas?.()||src.canvas);
      if(!canvas||!canvas.width)return false;
      const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      for(let i=0;i<data.length;i+=4)if(data[i+3]>200)return data[i]===255&&data[i+1]===0&&data[i+2]===0;
      return false;
    }""", timeout=5000)
    after = first_pixel()
    assert after == [255, 0, 0], after
    assert page.evaluate('Analysis.ready(book.layers[0])')
    assert not failures and not page.evaluate('errors'), (failures, page.evaluate('errors'))
    browser.close()
    print('surface gradient recolor OK', flush=True)


if __name__ == '__main__':
    perf.mock_assets()
    with sync_playwright() as pw:
        srv, port = perf.start_server()
        try:
            run(pw, port)
        finally:
            srv.shutdown()
