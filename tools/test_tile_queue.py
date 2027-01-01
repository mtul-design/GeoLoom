"""Exercise throttling, missing imagery and shared cancellation without external requests."""
import perf
from playwright.sync_api import sync_playwright

CHECK = """async ()=>{
 const orig=window.fetch, hits=[];
 const read=async key=>{
  try{return (await readHD(key,new AbortController().signal,'auto')).byteLength}
  catch(e){return e.message}
 };
 try{
  window.fetch=async url=>{
   hits.push(url);
   if(url.endsWith('/100'))return new Response(null,{status:404});
   if(url.endsWith('/101'))return new Response(null,{status:429,headers:{'Retry-After':'1'}});
   return new Response(new Uint8Array(512))
  };
  await read('14/100/120');
  await read('14/100/120');
  if(hits.length!==1)throw Error('Missing tile fetched twice');
  await read('14/101/120');
  const start=performance.now();
  const values=await Promise.all([read('14/102/120'),read('14/102/120')]);
  if(performance.now()-start<900||hits.length!==3||values.some(v=>v!==512))
   throw Error('Rate limiting or coalescing failed');
  await read('14/102/120');
  if(hits.length!==3)throw Error('Compressed cache miss')
 }finally{window.fetch=orig}
}"""

if __name__ == '__main__':
    perf.mock_assets()
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge')
            ctx, page, errors = perf.open_page(browser, f'http://127.0.0.1:{port}/index.html',
                perf.Recorder(), layers=dict(base='none', space=False, terrain=False))
            perf.wait_ready_idle(page)
            page.evaluate(CHECK)
            assert not errors, errors
            browser.close()
    finally:
        server.shutdown()
    print('Tile queue OK')
