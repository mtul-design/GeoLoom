"""End-to-end editor checks against an isolated Edge profile with local tile fixtures."""
import sys
import perf
from playwright.sync_api import sync_playwright


def run(pw, url):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    old = perf.make_library(5)
    old[0].update(name='<img src=x onerror=alert(1)>', favorite=True)
    old[1].update(kind='pentagon', shape='pentagon', base=32)
    old[2].update(kind='line', pts=[[40, 50], [41, 50], [42, 51], [42, 52]], hidden=True)
    old[3].update(kind='square', size=350, deleted=True, pts=[[42, 51]])
    ctx, p, errors = perf.open_page(browser, url, perf.Recorder(), library=old,
                                     layers={'space': False, 'terrain': False, 'contours': False})
    p.evaluate('atlasReady')
    ev = p.evaluate
    assert ev('rows[2].kind') == 'path'
    assert ev('rows[2].pts') == old[2]['pts']
    assert ev('rows[2].hidden && !rows[2].divisions && rows[0].favorite && rows[3].deleted')
    assert ev('rows[1].threeD && rows[1].base===32 && rows[1].height===200 && rows[3].size===350')
    assert ev('rows.every(r=>book.folders.find(f=>f.id===r.folderId)?.name===r.folder)')
    assert ev('JSON.parse(localStorage["geo.library.v2"])') == old
    assert not p.locator('#objects img').count()
    p.reload()
    p.evaluate('atlasReady')
    assert ev('rows.length===5 && book.folders.length===5')
    assert ev("""async()=>{
      const origin=rows;
      await newLayer('Второй');
      await newFolder(book.activeLayer,'Папка 1');
      const target=book.activeFolder;
      await moveRows(rows,target,book.activeLayer);
      if(!rows.every(r=>r.folderId===target||r.deleted))return false;
      await undoLast();
      if(rows[0].folderId!==origin[0].folderId)return false;
      await redoLast();
      if(rows[0].folderId!==target)return false;
      await changeLayer(book.activeLayer,{locked:true});
      if(await patch(rows[0],{name:'bad'}))return false;
      await undoLast();
      await patch(rows[0],{name:'ok'});
      return !redoStack.length && rows[0].name==='ok'
    }""")
    assert ev("""async()=>{
      const layer=book.activeLayer, folder=book.activeFolder;
      await newFolder('home','Группа');
      const five=rows.filter(r=>!r.deleted);
      five.push(item('pin',[[40,50]],'Пятая'));
      await commit([...five,rows.find(r=>r.deleted)]);
      await moveRows(rows,book.activeFolder,'home');
      const active=rows.filter(r=>!r.deleted);
      await moveRows(active,folder,layer);
      if(rows.filter(r=>r.folderId===folder).length!==5)return false;
      await reorderLayer(layer,1);
      await changeLayer(layer,{hidden:true});
      if(rows.some(isVisible)||book.layers[1].id!==layer)return false;
      await undoLast();await undoLast();await undoLast();
      if(rows.filter(r=>r.folderId===folder).length!==0||book.layers[0].id!==layer)return false;
      await redoLast();await redoLast();
      return true
    }""")
    p.reload(wait_until='domcontentloaded')
    ev('atlasReady')
    assert ev("rows.filter(r=>r.layerId===book.layers[1].id&&!r.deleted).length===5")
    assert not errors, errors
    print("migration / layer history OK", flush=True)
    if 'model' in sys.argv:
        return
    p.click('#pin')
    p.locator('#editorBar').wait_for(state='visible')
    p.fill('#latitude', '55,751244')
    p.fill('#longitude', '37,618423')
    p.fill('#reading', '0')
    p.focus('#measureType')
    assert p.is_visible('#typeChoices')
    p.click('#customType')
    p.fill('#measureType', 'С')
    assert not p.is_visible('#typeChoices')
    p.fill('#measureType', '')
    p.keyboard.insert_text('Солёность, ‰')
    assert ev("$('measureType').value==='Солёность, ‰' && $('typeChoices').hidden")
    p.focus('#reading')
    p.focus('#measureType')
    assert not p.is_visible('#typeChoices')
    p.fill('#measureType', '')
    assert p.is_visible('#typeChoices')
    p.fill('#measureType', 'Солёность, ‰')
    p.click('#finish')
    p.wait_for_function('rows[0].value===0')
    assert ev('feature(rows[0]).geometry.coordinates') == [37.618423,55.751244]
    assert ev('feature(rows[0]).properties.type') == 'Солёность, ‰'
    assert not errors, errors
    p.click('#pin')
    p.fill('#latitude', '91')
    p.fill('#longitude', '0')
    p.click('#finish')
    assert ev("$('latitude').getAttribute('aria-invalid')==='true'")
    p.fill('#latitude', '0')
    p.fill('#reading', '-5')
    p.click('#finish')
    assert ev("$('measureType').getAttribute('aria-invalid')==='true' && rows.length===7")
    assert ev('''()=>{
      for(const corrupt of [b=>b.layers.push({...b.layers[0]}),
                            b=>b.layers[0].analysis={points:[]},
                            b=>b.folders[0].layerId='missing']){
       const data=JSON.parse(localStorage[libKey]);corrupt(data.book);
       try{decode(JSON.stringify(data));return false}catch{}
      }
      return true
    }'''), 'corrupt catalogue accepted'
    print('coordinates / measurement OK')
    p.keyboard.press('Escape')
    assert not p.is_visible('#typeChoices') and p.is_visible('#editorBar')
    p.click('#cancel')
    p.wait_for_function("document.querySelector('#editorBar').hidden")
    p.keyboard.press('Escape')
    assert ev("""async()=>{
      const data=()=>JSON.stringify([book,rows]),states=[data()];
      const pins=rows.filter(r=>r.kind==='pin'&&!r.deleted);
      await moveRows(pins,'','home');states.push(data());
      startShapeEdit(rows.find(r=>r.id===pins[0].id));
      await applyObject({...activeObject(),color:'#abcdef'});states.push(data());
      await applyObject(Geo.move(activeObject(),'X',10));states.push(data());
      await importRows([item('pin',[[43,52]],'Импорт')],'Тест');states.push(data());
      if(new Set(states).size!==5)return false;
      for(let i=3;i>=0;i--){await undoLast();if(states[i]!==data())return false}
      for(let i=1;i<=4;i++){await redoLast();if(states[i]!==data())return false}
      return true
    }""")
    ctx.close()
    ctx, p, errors = perf.open_page(browser, url, perf.Recorder(), library=old, extra_init="""
       const put=Storage.prototype.setItem;
       Storage.prototype.setItem=function(k,v){
         if(k==='geo.library.v3') throw new DOMException('quota','QuotaExceededError');
         return put.call(this,k,v)
       }
    """)
    p.evaluate('atlasReady')
    assert p.evaluate("locked && rows.length===5 && !localStorage[libKey]")
    assert p.evaluate("JSON.parse(localStorage['geo.library.v2'])") == old
    assert not errors, errors
    print('mixed history and migration quota OK')
    browser.close()


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, f'http://127.0.0.1:{port}/index.html')
    finally:
        srv.shutdown()
