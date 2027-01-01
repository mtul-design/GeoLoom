"""Measure the actual globe eye during DEM changes and look gestures."""
import math
import perf
from playwright.sync_api import sync_playwright


def run(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    _, p, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html', perf.Recorder(),
        layers=dict(terrain=True, space=False, water=False, contours=False), viewport=(960, 540))
    ev = p.evaluate
    ev('atlasReady')
    ev("map.jumpTo({center:[40.6932,43.6391],zoom:16,bearing:50,pitch:78})")
    p.wait_for_function('terrainActive&&demReady')
    perf.wait_ready_idle(p)
    before = ev("""()=>{
        window.eye=()=>{const v=Array.from(map.transform.cameraPosition),r=Math.hypot(...v);
          return [...v.map(x=>x*6371008.8/r),(r-1)*6371008.8]};
        const initial=eye();window.h=initial[3]+320;
        map.terrain.getElevationForLngLatZoom=()=>h;
        map.triggerRepaint();return initial
    }""")
    p.wait_for_function('eye()[3]>=h+69.99')
    after = ev('eye()')
    print('lift',after[3]-before[3],'drift',math.dist(after[:3],before[:3]))
    assert abs(after[3]-before[3]-390)<.01
    assert math.dist(after[:3],before[:3]) < .01
    p.mouse.move(480,270)
    p.keyboard.down('Control')
    for y in [325, 280, 150, 305]:
        p.mouse.down()
        p.mouse.move(545,y,steps=6)
        p.mouse.up()
        p.wait_for_timeout(280)
        delta=math.dist(ev('eye()'),after)
        print('look drift',delta)
        assert delta < .05
        p.mouse.move(480,270)
    # New DEM while the Ctrl preview is held must survive its final jumpTo.
    p.mouse.down()
    p.mouse.move(500,340,steps=4)
    p.wait_for_function('look&&look.preview')
    ev("h+=280; map.triggerRepaint()")
    p.wait_for_function('eye()[3]>=h+69.99')
    held=ev('eye()')
    ev("window.framesAtRelease=[];map.on('move',()=>framesAtRelease.push(eye()[3]))")
    p.mouse.up()
    p.keyboard.up('Control')
    assert all(v>=held[3]-.01 for v in ev('framesAtRelease')),ev('framesAtRelease')
    assert math.dist(held,ev('eye()'))<.05
    # Plane midway between two probes. Measure perpendicular distance.
    gap=ev("""()=>{
      const saved=GeoScene.elevation,t=map.transform,p=eyePoint(t),a=Math.PI/16,k=Math.PI*6371008.8/180;
      GeoScene.elevation=([x,y])=>1000+k*((x-p.lng)*Math.cos(p.lat*Math.PI/180)*Math.sin(a)+(y-p.lat)*Math.cos(a));
      try{return (cameraFloor(t).safe-1000)/Math.SQRT2}finally{GeoScene.elevation=saved}
    }""")
    print('slope clearance',gap)
    assert gap>=69.99
    assert ev('map.getMaxZoom()')>=19
    drift=ev("""()=>{
      function trial(rise){
       const t=map.transform.clone();
       canvas.dispatchEvent(new PointerEvent('pointerdown',{button:0,pointerId:6,bubbles:true}));
       for(let i=0;i<8;i++){
        if(i===3&&rise)t.setElevation(t.elevation+rise);
        globeHelper.handleMapControlsPan({panDelta:new maplibregl.Point(8,3),around:new maplibregl.Point(480+8*i,270+3*i)},t)
       }
       canvas.dispatchEvent(new PointerEvent('pointerup',{button:0,pointerId:6,bubbles:true}));
       return eyePoint(t)
      }
      return trial(0).distanceTo(trial(300))
    }""")
    print('replayed drag drift',drift)
    assert drift<.1
    # The next pointer sample must not discard a lift over a ridge.
    delta=ev("""()=>{
      clearSkyLook();
      const t=map.transform,requested=t.clone(),old=t.elevation;
      panElevation=old;
      t.setElevation(old+300);
      try {
        const pose=map.transformCameraUpdate(requested);
        return (pose.elevation??requested.elevation)-t.elevation
      } finally {t.setElevation(old);panElevation=null}
    }""")
    print('ridge release step',delta)
    assert abs(delta)<.01
    # Visible 3D geometry is local to this isolated render and is not saved.
    top=ev("""()=>{
      const solid=makeShape('rectangle',true,eyePoint(map.transform).toArray(),'box');
      solid.baseMode='sea';solid.width=150;solid.depth=150;solid.height=eye()[3]+200;
      GeoScene.update([solid],null,'');
      return solid.height
    }""")
    p.wait_for_function('top=>eye()[3]>=top+69.99',arg=top,timeout=5000)
    print('object clearance',ev('eye()')[3]-top)
    assert not errors,errors
    # Recreate the reported view over an alpine plateau. A stale orbit target
    # can lie far below ground even while the actual globe eye is safe.
    ev("""()=>{
      GeoScene.update([],null,''); clearSkyLook();
      window.h=2840;GeoScene.elevation=()=>h;
      map.jumpTo({center:[10.3735,46.7488],zoom:11.1,pitch:29.6,bearing:101.4,elevation:0});
      const t=map.transform,pose=verticalPose(t,4520);
      manualHeight=pose.elevation-3000;
      map.jumpTo(pose); map.triggerRepaint()
    }""")
    start=ev('eye()')
    # Place a narrow ridge halfway through a single large wheel update.
    crossed=ev("""()=>{
      const t=map.transform.clone(),a=eyePoint(t),saved=GeoScene.elevation;
      t.setZoom(t.zoom+.25);
      const b=eyePoint(t),d=a.distanceTo(b);
      const zooming=map.scrollZoom.isZooming;
      try{
        map.scrollZoom.isZooming=()=>true;
        GeoScene.elevation=p=>Math.abs(a.distanceTo(maplibregl.LngLat.convert(p))-d/2)<55?4700:100;
        const pose=map.transformCameraUpdate(t);
        if(pose.center)t.setCenter(pose.center);
        if(pose.zoom!=null)t.setZoom(pose.zoom);
        if(pose.elevation!=null)t.setElevation(pose.elevation);
        return a.distanceTo(eyePoint(t))>d/2
      }finally{GeoScene.elevation=saved;map.scrollZoom.isZooming=zooming;footprint=null}
    }""")
    print('crossed ridge',crossed,flush=True)
    p.wait_for_timeout(1400)
    drift=math.dist(start,ev('eye()'))
    print('idle drift',drift,flush=True)
    ev("""()=>{
      window.track=[];
      map.on('render',()=>track.push([cameraAltitude(),map.getPitch(),map.getZoom()]))
    }""")
    p.mouse.move(480,270)
    for _ in range(8):
        p.mouse.wheel(0,-120)
        p.wait_for_timeout(80)
    p.wait_for_timeout(1000)
    samples=ev('track')
    print('wheel min height, pitch range',min(x[0] for x in samples),
          min(x[1] for x in samples),max(x[1] for x in samples),flush=True)
    assert not crossed
    assert drift<.05
    assert min(x[0] for x in samples)>=2909.99
    assert min(x[0] for x in samples)<start[3]-1
    assert all(abs(x[1]-29.6)<.01 for x in samples)
    held=ev('eye()')
    p.wait_for_timeout(1200)
    assert math.dist(held,ev('eye()'))<.05
    p.mouse.wheel(0,120)
    p.wait_for_timeout(1200)
    print('wheel retreat',ev('eye()[3]')-held[3],flush=True)
    assert ev('eye()[3]')>held[3]+1
    assert not errors,errors[:2]
    browser.close()


if __name__=='__main__':
    srv,port=perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw,port)
    finally:
        srv.shutdown()
