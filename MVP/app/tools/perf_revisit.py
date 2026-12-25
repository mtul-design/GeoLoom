"""Repeat a coastal camera path in one session, reporting slow and incomplete frames."""
from collections import Counter
import json
import sys

import perf
from playwright.sync_api import sync_playwright


def main(rounds):
    perf.mock_assets()
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            recorder = perf.Recorder()
            _, page, errors = perf.open_page(
                browser, f'http://127.0.0.1:{port}/index.html', recorder,
                layers={'terrain': True, 'space': True, 'base': 'satellite'},
                viewport=(1920, 990))
            page.evaluate('atlasReady')
            page.evaluate('void map.jumpTo({center:[40.42,43.62],zoom:9.94,pitch:68.2,bearing:-73})')
            page.wait_for_function('terrainActive && demReady')
            for i in range(rounds):
                start = len(recorder.requests)
                result = page.evaluate("""async () => {
                  const gaps=[], wait=ms=>new Promise(r=>setTimeout(r,ms));
                  let previous=0, timeouts=0, longest=0;
                  function frame(){
                    const t=performance.now();
                    if(previous)gaps.push(t-previous);
                    previous=t;
                  }
                  for(const bearing of [-60,-73,-86,-73]){
                    previous=0;
                    map.on('render',frame);
                    await new Promise(resolve=>{
                      map.once('moveend',resolve);
                      map.easeTo({bearing,duration:1100,essential:true});
                    });
                    map.off('render',frame);
                    const t=performance.now();
                    await wait(50);
                    while(!map.areTilesLoaded() && performance.now()-t<1500)await wait(50);
                    if(!map.areTilesLoaded())timeouts++;
                    longest=Math.max(longest,performance.now()-t);
                    await wait(350);
                  }
                  gaps.sort((a,b)=>a-b);
                  return {frames:gaps.length,p95:Math.round(gaps[Math.floor(gaps.length*.95)]),
                    max:Math.round(gaps.at(-1)),long:gaps.filter(t=>t>100).length,
                    timeouts,settle:Math.round(longest),heapMiB:Math.round(performance.memory.usedJSHeapSize/1048576),
                    sources:Object.fromEntries(Object.entries(map.style.tileManagers).map(([id,m])=>
                      [id,[m.getRenderableIds().length,map.isSourceLoaded(id)]])),
                    reports:logEntries.filter(e=>e.category==='performance').length};
                }""")
                print(i+1, Counter(r['kind'] for r in recorder.requests[start:]), json.dumps(result), flush=True)
            if rounds >= 3:
                assert result['reports'] > 0, 'No performance telemetry'
            assert not errors, errors[:3]
            browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main(int(sys.argv[1]) if len(sys.argv)>1 else 30)
