"""Exercise real Edge clipboard events for all map palette entries."""
import perf
from playwright.sync_api import sync_playwright
from test_image_overlay import make_png, payload


def run(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, p, errors = perf.open_page(browser, url, perf.Recorder(), library=[],
                                   layers={'space': False, 'terrain': False, 'contours': False})
    ev = p.evaluate
    ev('atlasReady')
    ev('ImageOverlay.ready')
    ev('map.jumpTo({center:[37,55],zoom:10,pitch:0,bearing:0})')
    with p.expect_file_chooser() as picker:
        ev('ImageOverlay.openImport()')
    picker.value.set_files(payload('sample.png', 'image/png', make_png()))
    p.wait_for_function('!!ImageOverlay.selected()')
    ev("""async()=>{
      const c=[37,55], pts=[c,[37.01,55],[37,55.01]];
      const shapes=[...Object.keys(SHAPES).map(k=>makeShape(k,false,c)),
                    ...Object.keys(BODIES).map(k=>makeShape(k,true,c))];
      shapes.find(r=>r.threeD&&r.kind==='square').cube=true;
      await commit([...rows,...shapes,item('pin',[c],'pin'),item('line',pts.slice(0,2),'line'),
                    item('path',pts,'path'),item('polygon',pts,'polygon')])
    }""")
    ids = ev('rows.map(r=>r.id)')
    for rid in ids:
        assert ev('id=>startShapeEdit(rows.find(r=>r.id===id))', rid)
        ev('map.getCanvas().focus()')
        original = ev('activeObject()')
        p.keyboard.press('Control+c')
        p.mouse.move(640, 350)
        p.keyboard.press('Control+v')
        p.wait_for_function('n=>rows.length===n+1', arg=len(ids), timeout=3000)
        assert ev("""()=>{const r=activeObject(), q=map.project(Geo.center(r));
            return r===rows[0] && Math.hypot(q.x-640,q.y-350)<1}""")
        copy = ev('activeObject()')
        assert copy['id'] not in ids
        assert all(copy[k] == v for k,v in original.items() if k not in ('pts','id','time'))
        if original.get('imageId'):
            assert ev("!!map.getLayer('user-image-layer-'+editId)")
            p.keyboard.press('Control+v')
            p.wait_for_function('n=>rows.length===n+2', arg=len(ids))
            assert ev('patch(activeObject(),{deleted:true})')
            assert ev('id=>!rows.find(r=>r.id===id).deleted',rid)
            assert ev('undoLast()')
            assert ev('applyObject({...activeObject(),angle:35})')
            assert ev('undoLast()')
            assert ev('undoLast()')
        p.keyboard.press('Control+z')
        p.wait_for_function('n=>rows.length===n', arg=len(ids))
        assert ev('id=>rows.find(r=>r.id===id)',rid) == original
    # A locked destination must not accept even a previously copied row.
    assert ev("""()=>commit(rows,false,true,{...book,layers:book.layers.map(l=>
        l.id===activeObject().layerId?{...l,locked:true}:l)})""")
    p.keyboard.press('Control+v')
    p.wait_for_function('!writing')
    assert ev('rows.length') == len(ids)
    assert ev('undoLast()')
    ev('''()=>{const t=document.createElement("textarea");document.body.append(t);
        t.id="clipboard-test";t.value="Текст";t.select()}''')
    p.keyboard.press('Control+c')
    p.keyboard.press('End')
    p.keyboard.press('Control+v')
    assert p.input_value('#clipboard-test') == 'ТекстТекст'
    ev('map.getCanvas().focus()')
    p.keyboard.press('Control+v')
    p.wait_for_function('!writing')
    assert ev('rows.length') == len(ids)
    # A pasted image file still goes through the normal importer.
    ev("""async data=>{
        const dt=new DataTransfer();
        dt.items.add(new File([new Uint8Array(data)],'external.png',{type:'image/png'}));
        document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,cancelable:true}));
        await ImageOverlay.flush()
    }""", list(make_png()))
    p.wait_for_function('n=>rows.length===n+1', arg=len(ids), timeout=5000)
    assert ev('rows[0].imageId && rows[0].imageId!==rows[1].imageId')
    assert not errors, errors
    ctx.close()
    browser.close()
    print('Clipboard OK', len(ids))


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        srv.shutdown()
