"""Isolated WebGL and pointer tests on the shipped MapLibre globe in Edge."""
import io
import os
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

import perf


PAGE = """<!doctype html>
<link rel="stylesheet" href="vendor/maplibre-gl.css">
<link rel="stylesheet" href="scene.css">
<div id="map" style="position:fixed;inset:0"></div>
<script src="vendor/maplibre-gl.js"></script>
<script src="geometry.js"></script>
<script src="project.js"></script>
<script src="scene.js"></script>
<script>
const map=new maplibregl.Map({container:'map',style:{version:8,
 projection:{type:['interpolate',['linear'],['zoom'],0,'vertical-perspective',24,'vertical-perspective']},
 sources:{},layers:[{id:'bg',type:'background',paint:{'background-color':'#333333'}}]},
 center:[37,56],zoom:16,maxPitch:85,attributionControl:false});
const prism={id:'a',kind:'rectangle',pts:[[37,56]],threeD:true,width:80,depth:30,height:25,
 baseMode:'sea',base:12,color:'#ee6600'};
let row=prism,tool='move',saved=[],messages=[];
function notify(s){messages.push(s)}
function show(r=row,t=tool){row=r;tool=t;previewObject(null)}
function previewObject(r){GeoScene.update([r||row],r||row,tool)}
async function applyObject(r){saved.push(r);show(r);return true}
function redraw(){return new Promise(done=>{map.once('render',()=>done(true));map.triggerRepaint()})}
map.on('load',()=>{GeoScene.setup();show();window.ready=true});
</script>"""


def run(p):
    p.route('**/geometry-test', lambda r: r.fulfill(body=PAGE, content_type='text/html'))
    errors = []
    p.on('pageerror', lambda e: errors.append(e.stack))
    p.goto('http://127.0.0.1:9417/geometry-test')
    p.wait_for_function('window.ready || typeof GeoScene==="undefined"')
    assert p.evaluate('window.ready === true'), errors

    def frame(script, shot=None):
        p.evaluate('async()=>{' + script + ';await redraw()}')
        assert not errors, errors
        if shot and os.getenv('GEOLOOM_GEOMETRY_SHOTS'):
            p.screenshot(path=Path(os.environ['GEOLOOM_GEOMETRY_SHOTS']) / (shot + '.png'))

    def drag(axis, cancel=''):
        pos = p.locator(f'.geo-gizmo [data-axis="{axis}"] text').bounding_box()
        x, y = pos['x'] + pos['width']/2, pos['y'] + pos['height']/2
        p.mouse.move(x, y)
        p.mouse.down()
        p.mouse.move(x+34, y-44, steps=4)
        if cancel == 'esc':
            p.keyboard.press('Escape')
        if cancel == 'lost':
            p.evaluate("""() => document.querySelector('.geo-gizmo').dispatchEvent(
                new PointerEvent('lostpointercapture', {pointerId:1}))""")
        p.mouse.up()
        frame('')

    frame("GeoScene.update([prism],null,'move')")
    assert p.evaluate('GeoScene.hit({x:400,y:300})') == 'a'
    assert p.evaluate('GeoScene.hit({x:450,y:350})') is None
    px = Image.open(io.BytesIO(p.screenshot())).getpixel((400, 300))
    assert px[0] > px[1] > px[2], px
    frame("GeoScene.update([{...prism,id:'high',base:80},prism],null,'move')")
    assert p.evaluate('GeoScene.hit({x:400,y:300})') == 'high'
    # The far blue prism must remain visible through the closer red prism.
    # A cached repaint must draw again after the map clears the framebuffer.
    frame("""window.front={...prism,id:'front',base:80,opacity:50,color:'#ff0000'};
      window.back={...prism,id:'back',opacity:50,color:'#0000ff'};
      GeoScene.update([front,back],null,'')""")
    mixed = Image.open(io.BytesIO(p.screenshot())).getpixel((400, 300))
    assert mixed[0] > mixed[2] > mixed[1] + 20, mixed
    for redraw in ('', 'GeoScene.update([back,front],null,"")', ''):
        frame(redraw)
        assert p.evaluate('GeoScene.hit([400,300])') == 'front'
        assert Image.open(io.BytesIO(p.screenshot())).getpixel((400, 300)) == mixed
    assert p.evaluate('GeoScene.elevation([37,56])') is None
    frame("map.jumpTo({pitch:53,bearing:29});show()")
    for mode in ('move', 'rotate', 'size'):
        frame(f"show(prism,'{mode}')", mode)
        assert p.locator('.geo-gizmo [data-axis]').count() == 3
        for axis in 'XYZ':
            frame(f"show(prism,'{mode}')")
            count = p.evaluate('saved.length')
            drag(axis)
            assert p.evaluate('saved.length') == count+1, (mode, axis, p.evaluate('messages'))
            if mode == 'move':
                assert p.evaluate('[row.pts[0][0]!==37,row.pts[0][1]!==56,row.base!==12]') == [axis == a for a in 'XYZ']
            elif mode == 'rotate':
                q = p.evaluate('row.q')
                assert [v != 0 for v in q[:3]] == [axis == a for a in 'XYZ']
            else:
                assert p.evaluate('[row.width!==80,row.depth!==30,row.height!==25]') == [axis == a for a in 'XYZ']
    frame("show({...prism,threeD:false},'move')")
    assert p.locator('.geo-gizmo [data-axis]').count() == 2
    for why in ('esc', 'lost'):
        drag('X', why)
        assert p.evaluate('saved.length') == 9
    frame("show(row,'rotate')")
    assert p.locator('.geo-gizmo [data-axis]').count() == 1
    drag('Z')
    assert p.evaluate('row.angle!==0 && saved.length===10')
    assert p.evaluate('map.getCenter().lng===37 && map.getCenter().lat===56')
    frame("GeoScene.update([{...prism,opacity:0,strokeOpacity:0}],null,'move')")
    assert p.evaluate('GeoScene.hit({x:400,y:300})') is None
    frame("""map.jumpTo({pitch:68,bearing:72,zoom:17.5});
        window.cylinder=Geo.rotate({...prism,kind:'circle',size:10,height:40,base:20},'X',90);
        GeoScene.update([cylinder],null,'move')""", 'cylinder')
    assert p.evaluate('Math.abs(cylinder.base-30)<1e-8')
    assert p.evaluate('GeoScene.hit({x:400,y:300})') is None
    frame("""map.jumpTo({center:[37,56],zoom:16.5,pitch:45,bearing:30});
        window.sphereRow={id:'sphere',kind:'sphere',pts:[[37,56]],threeD:true,size:30,height:60,
          base:10,baseMode:'sea',q:[0,0,0,1],color:'#3399ff'};
        GeoScene.update([sphereRow],null,'size')""", 'sphere')
    assert p.evaluate('GeoScene.hit({x:400,y:300})') == 'sphere'
    assert abs(p.evaluate('Geo.pivot(sphereRow)') - 40) < 1e-8
    assert p.evaluate('Geo.sphere(sphereRow).faces.length') > 0
    assert p.locator('.geo-gizmo [data-axis]').count() == 1
    px = Image.open(io.BytesIO(p.screenshot())).getpixel((400, 300))
    assert px[2] > px[0] and px[2] > 90, px
    # Constant Terrarium DEM at 100 m. Empty tiles must not masquerade as zero.
    dem = io.BytesIO()
    Image.new('RGB', (256, 256), (128, 100, 0)).save(dem, format='PNG')
    p.route('**/dem/**', lambda route: route.fulfill(body=dem.getvalue(), content_type='image/png'))
    frame("""map.jumpTo({pitch:0,bearing:0,zoom:15});
      map.addSource('heightmap',{type:'raster-dem',encoding:'terrarium',tileSize:256,maxzoom:12,
        tiles:['http://127.0.0.1:9417/dem/{z}/{x}/{y}']});
      map.setTerrain({source:'heightmap',exaggeration:1});
      window.firstElevation=GeoScene.elevation([37,56]);
      window.flat={...prism,base:30,baseMode:'terrain',threeD:false};
      GeoScene.update([flat],null,'move')""")
    assert p.evaluate('firstElevation') is None
    p.wait_for_function('GeoScene.ready(flat)', timeout=7500)
    frame("", "terrain")
    assert p.evaluate('GeoScene.elevation([37,56])') == 100
    assert p.evaluate('GeoScene.hit({x:400,y:300})') == 'a', p.evaluate("""() => {
      const m = map.transform.modelViewProjectionMatrix;
      const c = map.transform.getMatrixForModel([37,56],130);
      const w = m[3]*c[12]+m[7]*c[13]+m[11]*c[14]+m[15];
      return [map.terrain.depthAtPoint({x:400,y:300}),1-16/w,map.transform.elevation]
    }""")
    assert Image.open(io.BytesIO(p.screenshot())).getpixel((400, 300))[0] > 170
    frame("GeoScene.update([{...flat,baseMode:'sea'}],null,'move')", "below")
    assert p.evaluate('GeoScene.hit({x:400,y:300})') is None
    assert Image.open(io.BytesIO(p.screenshot())).getpixel((400, 300))[0] < 100
    assert not errors, errors


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge', headless=True)
        page = browser.new_page(viewport={'width': 800, 'height': 600})
        assets = ('project.js', 'geometry.js', 'scene.js', 'scene.css', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css')
        urls = {'http://127.0.0.1:9417/' + path: perf.APP / path for path in assets}
        def asset(route):
            file = urls.get(route.request.url)
            if file and file.is_file():
                route.fulfill(path=file)
            else:
                route.abort()

        page.route('**/*', asset)
        run(page)
        browser.close()
        print('geometry UI OK')
