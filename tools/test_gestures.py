"""Integrated pointer and transform checks on the real map, with synthetic data."""
from pathlib import Path
import perf
from playwright.sync_api import sync_playwright


def run(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    _, p, errors = perf.open_page(browser, url, perf.Recorder(), library=[],
                                   layers={'space': False, 'terrain': False, 'contours': False})
    ev = p.evaluate
    ev('atlasReady')
    p.click('nav [data-icon=ruler]')
    assert ev("mode==='line'")
    ev("choose('circle');previewObject({...currentDraft(),color:'#339933'});previewObject(null)")
    ev("stepShape([40,50]);previewObject({...draftShape,size:17})")
    assert ev("undoLast()") and ev("!draftShape")
    ev("redoLast()")
    ev("previewObject({...draftShape,size:17})")
    p.keyboard.press('Enter')
    p.wait_for_function('!writing')
    assert ev("rows[0].size===17")
    ev("stopShapeEdit();commit([])")
    ev("map.jumpTo({center:[40,50],zoom:14,pitch:0,bearing:0});choose('path')")
    for x, y in [(430, 400), (550, 300), (670, 400), (800, 340)]:
        p.mouse.click(x, y)
    assert ev('route.length') == 4, errors
    for marker in p.locator('.geo-nodes button').all():
        rect = marker.bounding_box()
        assert rect['width'] == rect['height'], rect
    panel = p.locator('#editorBar')
    initial = panel.bounding_box()
    assert initial['width'] <= 400
    center = ev('map.getCenter().toArray()')
    grip = p.locator('#editGrip')
    grip.hover()
    p.mouse.down()
    p.mouse.move(150, 260, steps=4)
    p.mouse.up()
    assert panel.bounding_box()['y'] > initial['y'] + 50
    assert ev('map.getCenter().toArray()') == center
    Path('artifacts').mkdir(exist_ok=True)
    p.screenshot(path='artifacts/nodes.png')
    p.locator('.geo-nodes button.insert').last.click()
    p.wait_for_function('route.length===5')
    assert ev("nodes.querySelectorAll('button.insert').length===4")
    p.keyboard.press('Control+z')
    p.wait_for_function("route.length===4 && nodes.querySelectorAll('button.insert').length===3")
    for draft in (True, False):
        before = ev('activeObject().pts')
        b = p.locator('.geo-nodes button:not(.insert)').nth(1)
        b.hover()
        p.mouse.down()
        p.mouse.move(580, 350 if draft else 380, steps=4)
        p.mouse.up()
        p.wait_for_function('!writing')
        after = ev('activeObject().pts')
        assert len(after) == 4 and before[1] != after[1], (before, after, errors)
        assert before[0] == after[0] and before[2:] == after[2:]
        if draft:
            p.keyboard.press('Enter')
            p.wait_for_function('rows.length===1')
    b.click(button='right')
    p.wait_for_function('rows[0].pts.length===3')
    for key, n in [('Control+z', 4), ('Control+y', 3), ('Control+z', 4), ('Control+Shift+z', 3)]:
        p.keyboard.press(key)
        p.wait_for_function(f'rows[0].pts.length==={n}')
    print('vertex drag, delete and history OK', flush=True)
    assert ev("""async()=>{
      choose('line');addVertex([40,50]);await addVertex([41,51]);
      await undoLast();if(route.length!==1)return false;
      await redoLast();if(rows[0].pts.length!==2)return false;
      choose('polygon');for(const pt of [[40,50],[41,51],[40,51],[41,50]])addVertex(pt);
      if(await completeDraft(currentDraft()))return false;
      choose('');
      for(const kind of Object.keys(SHAPES)){
       choose(kind);stepShape([40,50]);
       if(!await completeDraft({...currentDraft(),width:80,depth:20,size:10}))return false;
       if(kind==='rectangle'){
        await applyObject(Geo.move(rows[0],'X',10));
        await applyObject(Geo.rotate(rows[0],'Z',30))
       }
       await patch(rows[0],{hidden:true})
      }
      choose('circle3d');stepShape([40,50]);
      await completeDraft({...currentDraft(),size:10,height:40,base:30,baseMode:'sea',color:'#f59c22'});
      await applyObject(Geo.rotate(rows[0],'X',90));
      return parseImport(collection([rows[0]]))[0].q[0]>.707
    }"""), errors
    ev('decode(localStorage[libKey]).length')
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function("typeof atlasReady !== 'undefined'")
    ev('atlasReady')
    assert ev("""()=>{
      const r=rows.find(o=>o.kind==='rectangle'),body=rows[0];
      return r.width===80&&r.depth===20&&r.angle===30&&Math.abs(meters([40,50],r.pts[0])-10)<.01&&
       body.height===40&&body.size===10&&Math.abs(Geo.orient(body,[0,0,1])[2])<1e-8
    }"""), errors
    ev("""map.jumpTo({center:[40,50],zoom:16,pitch:65,bearing:70});
          startShapeEdit(rows[0]);document.querySelector('[data-tool=rotate]').click()""")
    p.wait_for_function("document.querySelectorAll('.geo-gizmo [data-axis]').length===3")
    ev("map.once('idle').then(()=>true)")
    Path('artifacts').mkdir(exist_ok=True)
    p.screenshot(path='artifacts/cylinder.png')
    p.set_viewport_size({'width': 820, 'height': 480})
    p.wait_for_function("document.getElementById('editorBar').getBoundingClientRect().bottom<=innerHeight")
    assert not errors, errors
    print('draft, dimensions and sideways cylinder OK')
    browser.close()


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        srv.shutdown()
