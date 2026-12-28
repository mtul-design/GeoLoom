"""Exercise MapLibre's real WebGL context loss with local tiles and a live editor."""
from playwright.sync_api import sync_playwright

import perf


SNAPSHOT = """() => {
  const order=map.getLayersOrder(), dem=map.getSource('heightmap'), tr=map.terrain;
  const detail=desiredSatellite(), center=map.getCenter();
  const point=map.project(center);
  return {
    order, sources:Object.keys(map.style.tileManagers).sort(),
    custom:order.filter(id=>map.getLayer(id).type==='custom'),
    mesh:tr?.meshSize, rtt:dem?.geoLoomRttSize, actual:tr?.qualityFactor*tr?.tileManager.tileSize,
    lod:[dem,map.getSource(detail)].every(s=>typeof s?.calculateTileZoom==='function'),
    selected:map.getFeatureState({source:'draw',id:'ball'}).selected,
    editing:editId, hit:GeoScene.hit(point), height:GeoScene.elevation(center.toArray()),
    light:map.getLayoutProperty('sunlight','visibility'),
    handlers:Object.fromEntries(Object.entries(map._listeners).map(([k,v])=>[k,v.length])),
    gizmos:document.querySelectorAll('.geo-gizmo').length,
    size:[map.getCanvas().width,map.getCanvas().height],
    state:recovery.dataset.state, hidden:recovery.hidden, retired:!!retireOldSource
  }
}"""


def exercise(browser, url):
    ctx, page, errors = perf.open_page(
        browser, url, perf.Recorder(), viewport=(960, 540),
        layers=dict(terrain=True, space=True, mine=True, satelliteMode='sentinel', base='satellite'),
        options=dict(graphicsQuality='high'))
    perf.wait_ready_idle(page)
    page.evaluate("""() => {
      map.jumpTo({center:[42.439,43.355],zoom:12.52,pitch:54.2,bearing:0});
      rows=[{id:'ball',kind:'sphere',pts:[[42.439,43.355]],layerId:'home',name:'Sphere',
             threeD:true,size:100,height:200,base:0,color:'#ff0000'}];
      selected=editId='ball';draw();
    }""")
    page.wait_for_function('terrainActive && demReady')
    page.evaluate("""() => {
      const dims=map._containerDimensions;
      map._containerDimensions=undefined;
      try{useTerrainPreview()}finally{map._containerDimensions=dims}
      if(terrainPreview)throw Error('Preview should be disabled on incompatible MapLibre')
    }""")
    for quality, mode, mesh, rtt, delay in [
        ('high', 'sentinel', 48, 512, 3500),
        ('medium', 'esri', 36, 512, 8250),
        ('low', 'sentinel', 24, 256, 500)
    ]:
        page.evaluate("""([quality, mode]) => {
          options.graphicsQuality=quality;preferences.satelliteMode=mode;applyGraphics();applyLayers();
        }""", [quality, mode])
        ready = """() => map.loaded() && !retireOldSource &&
          GeoScene.elevation(map.getCenter().toArray())!==null && !map.isMoving()"""
        page.wait_for_function(ready)
        before = page.evaluate(SNAPSHOT)
        assert before['hit'] == 'ball' and before['selected'], before
        page.evaluate("""async moving => {
          const gl=map.getCanvas().getContext('webgl2');
          window.loss=gl.getExtension('WEBGL_lose_context');
          if(moving){
            map.easeTo({bearing:40,duration:2000,essential:true});
            await map.once('render')
          }
          scheduleRetire(desiredSatellite()==='hd'?'satellite':'hd');
          const lost=map.once('webglcontextlost');
          loss.loseContext();await lost;
          draw();syncSelectionState();
          if(GeoScene.hit([480,270])!==null)throw Error('Stale hit on lost context');
          window.pose=[map.getZoom(),map.getBearing(),map.getPitch(),...map.getCenter().toArray()];
        }""", quality == 'medium')
        if quality == 'medium':
            page.set_viewport_size(dict(width=1000, height=610))
        page.wait_for_timeout(delay)
        lost = page.evaluate("({hidden:recovery.hidden, state:recovery.dataset.state})")
        page.evaluate("""async () => {
          const restored=map.once('webglcontextrestored');loss.restoreContext();await restored;
          window.hiddenAtRestore=recovery.hidden
        }""")
        page.wait_for_function(ready)
        page.wait_for_function('recovery.hidden', timeout=15000)
        after = page.evaluate(SNAPSHOT)
        print(quality, 'errors', len(errors), errors[:2], 'lost', lost,
              'mesh/RTT', after['mesh'], after['actual'], 'custom', after['custom'], flush=True)
        assert not errors, errors[:2]
        assert not lost['hidden'] and not page.evaluate('hiddenAtRestore')
        assert lost['state'] == ('failed' if delay >= 8000 else 'lost')
        assert after['hidden'] and after['state'] == 'restored' and not after['retired']
        assert after['custom'] == ['water-surface', 'air-volume', 'editor-scene']
        assert after['mesh'] == mesh and after['rtt'] == after['actual'] == rtt and after['lod']
        assert after['size'] == ([960, 540] if quality == 'high' else [1000, 610])
        assert after['height'] == before['height'] and after['height'] > 0
        assert after['light'] == 'visible' and after['gizmos'] == 1
        for key in ['order', 'sources', 'selected', 'editing', 'hit', 'handlers']:
            assert after[key] == before[key], (key, before[key], after[key])
        assert page.evaluate("""[map.getZoom(),map.getBearing(),map.getPitch(),...map.getCenter().toArray()]
                               .every((v,i)=>Math.abs(v-pose[i])<1e-6)""")
        assert not page.evaluate('fail')
    # Lose the context as a new provider is still loading. The target must
    # win even if the old imagery was retained as a fallback underneath it.
    for mode, detail in [('esri', 'hd'), ('sentinel', 'satellite')]:
        page.evaluate("""async mode => {
          const ext=map.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context');
          setSatelliteMode(mode);
          if(mode==='esri')switchDem();
          const lost=map.once('webglcontextlost');ext.loseContext();await lost;
          await new Promise(resolve=>setTimeout(resolve,200));
          const restored=map.once('webglcontextrestored');ext.restoreContext();await restored
        }""", mode)
        page.wait_for_function(ready)
        page.wait_for_function("recovery.dataset.state==='restored'")
        snap = page.evaluate(SNAPSHOT)
        assert detail in snap['sources'] and snap['lod'] and snap['hit'] == 'ball', snap
        assert not errors, errors[:2]
    from test_image_overlay import make_png, payload
    page.evaluate('ImageOverlay.ready')
    page.set_input_files('#imageOverlayFile', payload('control.png', 'image/png', make_png()))
    page.wait_for_function('ImageOverlay.list().length===1')
    page.evaluate('ImageOverlay.flush()')
    rid = page.evaluate('ImageOverlay.list()[0].id')
    image = page.evaluate("id=>map.getSource('user-image-'+id).serialize().coordinates", rid)
    # A vector response can arrive while MapLibre has no style. Apply it to
    # the reconstructed source, even if the data object is already cached.
    page.evaluate("""async () => {
      const ext=map.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context');
      const id='ourairports';
      let complete;
      openVectorState.loading.set(id,new Promise(resolve=>complete=resolve));
      preferences[id]=true;
      syncOpenVectorLayers();
      const lost=map.once('webglcontextlost');ext.loseContext();await lost;
      const data={type:'FeatureCollection',features:[{type:'Feature',properties:{},
                  geometry:{type:'Point',coordinates:[42.439,43.355]}}]};
      openVectorState.data.set(id,data);
      openVectorState.loading.delete(id);
      complete(data);
      await ImageOverlay.update(ImageOverlay.list()[0].id,{opacity:37});
      await new Promise(resolve=>setTimeout(resolve,300));
      const restored=map.once('webglcontextrestored');ext.restoreContext();await restored;
    }""")
    page.wait_for_function("recovery.dataset.state==='restored'")
    assert not errors, errors[:2]
    assert page.evaluate("""async () => !!map.getLayer('open-airports') &&
      (await map.getSource('open-ourairports').getData()).features.length===1""")
    assert page.evaluate("""id=>map.getLayer('user-image-layer-'+id) &&
        map.getSource('user-image-'+id).serialize().coordinates""", rid) == image
    assert page.evaluate("id=>map.getPaintProperty('user-image-layer-'+id,'raster-opacity')", rid) == .37
    ctx.close()


if __name__ == '__main__':
    perf.mock_assets()
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            exercise(browser, f'http://127.0.0.1:{port}/index.html')
            browser.close()
    finally:
        server.shutdown()
