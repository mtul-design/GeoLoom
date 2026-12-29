"""Count actual loader calls in isolated Edge, with fixture tiles and explicit HTTP freshness."""
import perf
from playwright.sync_api import sync_playwright


def run(pw, port):
    perf.mock_assets()
    browser = pw.chromium.launch(channel='msedge', headless=True)
    ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
        perf.Recorder(), layers=dict(base='osm', terrain=False, space=False, contours=False))
    def prepare():
        page.evaluate('atlasReady')
        page.evaluate(r"""()=>{
          const orig=window.fetch;
          window.calls=0;window.policy='public, max-age=3600';
          window.fetch=async (url,options)=>{
            if(!/\/19\/12345\/12345|\/12\/1234\/1234/.test(String(url)))return orig(url,options);
            calls++;
            const res=await orig(url,options);
            return new Response(await res.blob(),{headers:{'Cache-Control':policy}})
          };
          window.probe=async()=>{
            const s=new AbortController().signal;
            const [a,b,c]=await Promise.all([readHD('19/12345/12345',s,'auto'),
              readHD('19/12345/12345',s,'auto'),fetchDemTile(12,1234,1234,s)]);
            if(!a.byteLength||b===a||!c.width)throw Error('invalid tile');
            await cacheQueue;
            return calls
          }
        }""")
    prepare()
    assert page.evaluate('probe()') == 2
    assert page.evaluate('probe()') == 2
    page.reload()
    prepare()
    count = page.evaluate('probe()')
    print('cold=2, repeat=0, reload=', count, flush=True)
    assert count == 0
    assert page.evaluate('''async()=>{
      reserveClear('hd');demSamples.clear();sampleBytes=0;
      const before=perfStats.cache.nearbyHits||0;
      return await probe()===0 && perfStats.cache.nearbyHits===before+2
    }''')
    assert page.evaluate('''async()=>{
      await clearTileCache();
      policy='no-store';
      if(await probe()!==2||await probe()!==4)return false;
      policy='public, max-age=3600';
      if(await probe()!==6)return false;
      const clock=Date.now;
      try{
        Date.now=()=>clock()+3700000;
        return await probe()===8
      }finally{Date.now=clock}
    }''')
    print('RAM promotion, clear, no-store, expiry OK')
    assert page.evaluate('''()=>{
      openSettings();
      $('tileDisk').value='10';$('tileRam').value='128';
      $('settingsForm').requestSubmit();
      return TILE_LIMIT===10740*1048576 && nearbyTiles.demBytes()===32*1048576
    }''')
    page.reload()
    page.evaluate('atlasReady')
    assert page.evaluate("options.tileDisk==='10' && options.tileRam==='128'")
    print('settings and reload OK')
    assert not errors, errors
    browser.close()


if __name__ == '__main__':
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            run(pw, port)
    finally:
        server.shutdown()
