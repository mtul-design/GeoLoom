"""Terrarium protocol integrity and memory-copy benchmark with real Edge bitmaps."""
from playwright.sync_api import sync_playwright

import perf


PROBE = """async () => {
  const protocol=maplibregl.config.REGISTERED_PROTOCOLS.dem;
  const controller=new AbortController(), results=[];
  const measure=async (provider,size,terrain)=>{
    demIndex=provider;
    const key=demKey(9,256,256);
    const raw=new ImageData(size,size), bytes=raw.data;
    const pixels=size*size;
    for(let i=0;i<pixels;i++){
      const negative=terrain==='ocean'||(terrain==='coast'&&i>=pixels/2);
      bytes.set(negative?[127,255,128,255]:[129,21,128,255],i*4)
    }
    const original=bytes.slice();
    demSamples.set(key,raw);sampleBytes+=bytes.byteLength;
    const render=async()=> (await protocol({url:'dem://9/256/256'},controller)).data;
    let copied=0;
    const proto=OffscreenCanvasRenderingContext2D.prototype,put=proto.putImageData;
    proto.putImageData=function(img,...args){
      if(img.data.buffer!==bytes.buffer)copied+=img.data.byteLength;
      return put.call(this,img,...args)
    };
    let bmp;
    try{bmp=await render()}finally{proto.putImageData=put}
    const ctx=new OffscreenCanvas(size,size).getContext('2d',{willReadFrequently:true});
    ctx.drawImage(bmp,0,0);bmp.close();
    const out=ctx.getImageData(0,0,size,size).data;
    for(let i=0;i<original.length;i++){
      const expected=original[i-i%4]===127?[128,0,0,255][i%4]:original[i];
      if(bytes[i]!==original[i]||out[i]!==expected)throw Error('Incorrect sample '+terrain+'/'+i)
    }
    // Alternate the previous full-copy algorithm with current production
    // preparation in one process, using the exact same decoded tile.
    const reference=async()=>{
      const img=new ImageData(bytes.slice(),size,size),d=img.data;
      for(let i=0;i<d.length;i+=4){
        if(d[i]<128){d[i]=128;d[i+1]=0;d[i+2]=0}
      }
      const cv=new OffscreenCanvas(size,size);
      cv.getContext('2d').putImageData(img,0,0);
      return cv.transferToImageBitmap()
    };
    const samples=[[],[]];
    for(let round=0;round<10;round++){
      for(const index of round%2?[1,0]:[0,1]){
        const run=index?render:reference;
        const start=performance.now();
        for(let j=0;j<18;j++)(await run()).close();
        if(round)samples[index].push((performance.now()-start)/18)
      }
    }
    const [before,after]=samples.map(a=>+a.sort((a,b)=>a-b)[4].toFixed(3));
    results.push({size,terrain,copied,before,after});
    demSamples.delete(key);sampleBytes-=bytes.byteLength
  };
  for(const [provider,size] of [[0,256],[1,512]]){
    for(const terrain of ['land','coast','ocean'])await measure(provider,size,terrain)
  }
  demIndex=0;
  // Check a real decode through the local Icy Bay grid before rendering.
  await fetchDemTile(9,55,148,controller.signal);
  const before=perfStats.dem.decodeMs;
  const raw=await fetchDemTile(9,54,148,controller.signal);
  const decodedMs=perfStats.dem.decodeMs-before;
  if(!await icyBayGrid||raw!==await fetchDemTile(9,54,148,controller.signal))
    throw Error('Missing local correction or cache hit');
  const coast=4*(170*raw.width+238);
  if(raw.data[coast]!==128||raw.data[coast+1]!==0)throw Error('Missing Icy Bay sea-level correction');
  const copy=raw.data.slice();
  (await protocol({url:'dem://9/54/148'},controller)).data.close();
  if(!copy.every((v,i)=>v===raw.data[i]))throw Error('Changed Icy Bay samples');
  return {results,decodedMs}
}"""


def main():
    perf.mock_assets()
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge', headless=True)
            ctx, page, errors = perf.open_page(
                browser, f'http://127.0.0.1:{port}/index.html', perf.Recorder(),
                layers=dict(terrain=False, space=False, base='satellite', contours=False))
            perf.wait_ready_idle(page)
            result = page.evaluate(PROBE)
            print(result, flush=True)
            assert not errors, errors[:2]
            for row in result['results']:
                expected = 0 if row['terrain'] == 'land' else row['size']**2 * 4
                assert row['copied'] == expected, row
            ctx.close()
            browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
