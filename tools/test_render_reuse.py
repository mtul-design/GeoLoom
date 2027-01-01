"""Count actual repeated work inside the editor, without adding probes to the app."""
from playwright.sync_api import sync_playwright

import perf


def run(browser, url):
    perf.mock_assets()
    _, page, errors = perf.open_page(browser, url, perf.Recorder(), library=[], viewport=(960, 540),
                                     layers={'space': False, 'terrain': False, 'contours': False})
    ev = page.evaluate
    ev('atlasReady')
    ev("""async () => {
      map.jumpTo({center:[40,50], zoom:10, pitch:35, bearing:0});
      window.repaint = () => new Promise(resolve => {
        map.once('render', () => resolve(true));
        map.triggerRepaint();
      });
      await repaint();
      await repaint();
    }""")
    assert ev("""async () => {
      const key='14/8160/5412';
      await cacheGet(key);
      const old=activeTiles;
      activeTiles=tileFetchLimit()+2;
      const bg=new AbortController(), visible=new AbortController();
      try {
        readHD(key,bg.signal,'low').catch(()=>{});
        readHD(key,visible.signal,'auto').catch(()=>{});
        bg.abort();
        // readHD resolves the asynchronous disk lookup before entering the queue.
        await Promise.resolve();
        const jobs=tileQueue.filter(j=>j.key===key);
        return jobs.length===1 && jobs[0].priority==='auto' && jobs[0].rank===tileDistance(14,8160,5412);
      } finally {visible.abort();activeTiles=old}
    }""")
    paths = ev("""async () => {
      const result=[];
      choose('path');
      for(const size of [10,100]){
        route=Array.from({length:size}, (_,i)=>[40+(i-size/2)*.003,50]);
        draw();
        await repaint();
        const focus=nodes.querySelector('button:not(.insert)');
        focus.focus();
        const before=focus.style.transform;
        let writes=0,projections=0,midpoints=0;
        const observer=new MutationObserver(records=>writes+=records.length);
        observer.observe(nodes,{subtree:true,attributes:true,childList:true});
        const project=map.project,arc=arcPoint;
        map.project=function(...args){projections++;return project.apply(this,args)};
        arcPoint=(...args)=>{midpoints++;return arc(...args)};
        try{
          for(let i=0;i<10;i++)await repaint();
        }finally{
          observer.disconnect();
          map.project=project;
          arcPoint=arc;
        }
        result.push({count:nodes.children.length,writes,projections,midpoints,
          focused:document.activeElement===focus,label:focus.getAttribute('aria-label')});
        map.transform.setBearing(map.getBearing()+15);
        await repaint();
        result.at(-1).moved=focus.style.transform!==before;
        nodeIndex=1;paintNodes();
        result.at(-1).chosen=!!nodes.querySelector('.chosen[data-index="1"]');
        nodeIndex=-1;
      }
      choose('');
      map.jumpTo({bearing:0});
      await repaint();
      return result;
    }""")
    print('paths', paths, flush=True)
    assert not errors, errors
    for result, size in zip(paths, (10, 100), strict=True):
        assert result['count'] == size * 2 - 1
        assert result['focused'] and result['label'] == 'Вершина 1'
        assert result['moved'] and result['chosen']
        assert result['writes'] == 0, result
        assert result['midpoints'] == 0 and result['projections'] == 0, result
    scenes = ev("""async () => {
      const result=[],layer=map.getLayer('editor-scene').implementation;
      const render=layer.render;
      for(const count of [0,1,25]){
        const rows=Array.from({length:count}, (_,i)=>({
          id:'sphere'+i,kind:'sphere',threeD:true,size:300,height:600,opacity:70,baseMode:'sea',
          pts:[[40+(count===1?0:i%5-2)*.02,50+(count===1?0:Math.floor(i/5)-2)*.02]]
        }));
        let uploads=0,bytes=0,draws=0,vertices=0;
        layer.render=function(gl,...args){
          const upload=gl.bufferData,sub=gl.bufferSubData,draw=gl.drawArrays;
          gl.bufferData=function(target,data,...rest){
            uploads++;bytes+=data.byteLength??data;return upload.call(this,target,data,...rest);
          };
          gl.bufferSubData=function(target,offset,data,...rest){
            uploads++;bytes+=data.byteLength;return sub.call(this,target,offset,data,...rest);
          };
          gl.drawArrays=function(mode,first,n){draws++;vertices+=n;return draw.call(this,mode,first,n)};
          try{return render.call(this,gl,...args)}
          finally{gl.bufferData=upload;gl.bufferSubData=sub;gl.drawArrays=draw}
        };
        try{
          GeoScene.update(rows,null,'');
          await repaint();
          const warm={uploads,bytes,draws,vertices};
          uploads=bytes=draws=vertices=0;
          for(let i=0;i<10;i++)await repaint();
          const sample={count,warm,uploads,bytes,draws,vertices,hit:GeoScene.hit([480,270])};
          result.push(sample);
          if(count===1){
            uploads=0;
            GeoScene.update([...rows],null,'');
            await repaint();
            sample.unchanged=uploads;
            map.transform.setBearing(10);
            await repaint();
            sample.rotated=uploads;
            GeoScene.update([{...rows[0],locked:true}],null,'');
            await repaint();
            sample.locked=GeoScene.hit([480,270]);
            GeoScene.update([{...rows[0],color:'#00ff00'}],null,'');
            await repaint();
            sample.edited=uploads;
            map.transform.setBearing(0);
            await repaint();
          }
        }finally{layer.render=render}
      }
      return result;
    }""")
    print('scenes', scenes, flush=True)
    assert not errors, errors
    for result, hit in zip(scenes, (None, 'sphere0', 'sphere12'), strict=True):
        assert result['hit'] == hit
        assert result['warm']['uploads'] == int(hit is not None)
        assert result['uploads'] == 0 and result['bytes'] == 0, result
        assert result['draws'] == (10 if hit else 0)
        assert result['vertices'] == 10 * result['warm']['vertices']
    one = scenes[1]
    assert one['unchanged'] == 0 and one['rotated'] == 1
    assert one['locked'] is None and one['edited'] == 3
    # A new height tile must reproject even after the camera stopped.
    ev("""() => {
      choose('path');route=[[39.95,50],[40,50],[40.05,50]];draw();
      window.flatY=nodes.querySelector('button:not(.insert)[data-index="1"]').style.transform;
      preferences.terrain=true;updateTerrain();
    }""")
    page.wait_for_function('GeoScene.elevation([40,50])>0')
    ev("repaint()")
    assert ev("""() => {
      const button=nodes.querySelector('button:not(.insert)[data-index="1"]');
      const p=map.project([40,50]),rect=button.getBoundingClientRect();
      return button.style.transform!==flatY&&Math.abs(rect.top+rect.height/2-p.y)<.05
    }""")
    assert not errors, errors


if __name__ == '__main__':
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            run(browser, f'http://127.0.0.1:{port}/index.html')
            browser.close()
    finally:
        srv.shutdown()
