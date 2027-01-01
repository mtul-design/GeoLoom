"""Use the published MapLibre worker and the complete local places catalogue."""
import json
from playwright.sync_api import sync_playwright
import perf


def check(pw, port):
    browser = pw.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11'])
    _, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
        perf.Recorder(), layers=dict(space=False, terrain=False, cloudMode='off'))
    page.evaluate('atlasReady')
    result = page.evaluate("""async () => {
      await loadNaturalEarth('cities');
      if(citiesData.features.length)throw Error('Search index built before first search');
      $('search').value='масква';
      $('search').oninput();
      await ensurePlaceIndex();
      const source=map.getSource('cities');
      const deadline=performance.now()+20000;
      while(!source.loaded()&&performance.now()<deadline)await new Promise(r=>setTimeout(r,50));
      return {ready:source.loaded(),count:citiesData.features.length,
        url:source.serialize().data===new URL('data/places.json',location.href).href,
        peak:Math.max(0,...__lt.map(t=>t.dur)),time:Math.round(performance.now()),
        first:findPlaces('масква')[0]?.properties.title};
    }""")
    print(result, errors, flush=True)
    assert result['ready'] and result['first'] == 'Москва' and not errors
    assert 'Москва' in page.locator('#hits').inner_text()
    expected = len(json.loads((perf.APP / 'data/places.json').read_bytes())['features'])
    assert result['count'] == expected
    # Explicit readback for the test only. Normal startup retains a URL on the main thread.
    assert page.evaluate("async()=> (await map.getSource('cities').getData()).features.length") == expected
    assert result['url'], 'Avoid cloning the entire GeoJSON collection through the main thread'
    # Other immutable local sources must also stay in the map worker.
    for layer in ['borders', 'land', 'rivers', 'lakes']:
        assert page.evaluate("""async id => {
          await loadNaturalEarth(id);
          const source=map.getSource(id);
          return source.serialize().data===new URL('data/'+id+'.json',location.href).href;
        }""", layer), layer
    # WebGL recovery recreates the source from its serialized style.
    page.evaluate("""async () => {
      const ext=map.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context');
      const lost=map.once('webglcontextlost');
      ext.loseContext();
      await lost;
      await new Promise(resolve=>setTimeout(resolve,300));
      const restored=map.once('webglcontextrestored');
      ext.restoreContext();
      await restored;
    }""")
    page.wait_for_function("map.getSource('cities')?.loaded()", timeout=60000)
    assert page.evaluate("map.getSource('cities').serialize().data===new URL('data/places.json',location.href).href"), 'Lost catalogue URL after WebGL restore'
    assert not errors, errors
    browser.close()


if __name__ == '__main__':
    perf.mock_assets()
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            check(pw, port)
    finally:
        server.shutdown()
