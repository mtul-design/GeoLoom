"""Local framebuffer diagnostics, deliberately separate from performance runs.

Read the raw WebGL canvas inside render. A nadir z11 camera over an inland
mountain scene has ground at every pixel. UI lives outside the canvas. Disable
unrelated overlays so the only allowed colours come from the raster sources.
Use --bundle to try a generated MapLibre candidate without editing app/vendor.
"""
import argparse
import io
import json
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image
from playwright.sync_api import sync_playwright

import perf


@lru_cache(maxsize=32)
def marker(z, sentinel):
    # Uncompressed PNG clears the Sentinel ocean placeholder threshold.
    colour = (0, 0, 224) if z <= 6 else (128, 0, 128) if z not in (11, 12) else (
        (224, 16, 64 if sentinel else 16) if z == 11 else
        (16, 224, 64 if sentinel else 16))
    buf = io.BytesIO()
    Image.new("RGB", (256, 256), colour).save(buf, "PNG", compress_level=0)
    return buf.getvalue()


class Tiles(perf.Recorder):
    def __init__(self, bundle):
        super().__init__()
        self.bundle = bundle
        self.levels = set()

    def handle(self, route, request):
        url = urlparse(request.url)
        if self.bundle and url.path == "/vendor/maplibre-gl.js":
            return route.fulfill(body=self.bundle, content_type="application/javascript")
        if url.hostname in ("server.arcgisonline.com", "tiles.maps.eox.at") or url.path.startswith("/data/sentinel/"):
            z = int(url.path.split("/")[-3])
            self.levels.add(z)
            return route.fulfill(body=marker(z, url.hostname == "tiles.maps.eox.at"),
                                 headers={"Access-Control-Allow-Origin": "*"}, content_type="image/png")
        return super().handle(route, request)


INIT = r"""
localStorage.geoView=JSON.stringify({center:[46.45,43.35],zoom:11,pitch:0,bearing:0});
const labFetch=window.fetch;
window.fetch=async (url,opts)=>{
 if(/arcgisonline\.com|maps\.eox\.at/.test(String(url))){
  await new Promise(resolve=>setTimeout(resolve,240));
  opts?.signal?.throwIfAborted()
 }
 return labFetch(url,opts)
}
"""

RUN = r"""async ([id,ms])=>{
 const wait=delay=>new Promise(r=>setTimeout(r,delay));
 const waitIdle=async()=>{
  const ready=new Promise(r=>map.once('idle',()=>r(true)));
  map.triggerRepaint();
  if(!await Promise.race([ready,wait(10000).then(()=>false)]))throw Error('idle timeout');
 };
 stopWarmup();stopForecast();warmAllowed=isSpeculationAllowed=()=>false;
 for(const layer of map.getLayersOrder()){
  // The depth-aware atmosphere composites inside MapLibre even with space disabled.
  if(map.getLayer(layer).type==='custom')map.removeLayer(layer);
  else if(!['sea','overview','hdBase',id].includes(layer))map.setLayoutProperty(layer,'visibility','none');
 }
 map.setPaintProperty('sea','background-color','#000000');
 map.setPaintProperty(id,'raster-fade-duration',ms);
 const raster=map.getSource(id),manager=map.style.tileManagers[id];
 let target=11;
 raster.calculateTileZoom=()=>target;
 map.jumpTo({center:[42.45,43.35]});
 map._update(true);
 await waitIdle();
 const gl=map.getCanvas().getContext('webgl2');
 const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
 if(!map.terrain||!demReady||map.getPitch()!==0||map.getZoom()!==11)throw Error('Invalid terrain pose');
 const pixels=new Uint8Array(w*h*4);
 function classify(){
  gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  if(gl.getError()!==gl.NO_ERROR)throw Error('Unreadable framebuffer');
  let missing=0,edge=0,overview=0,parent=0,detail=0,mixed=0;
  const source=id==='hd'?16:64;
  for(let i=0;i<pixels.length;i+=4){
   const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
   if(b>205&&r<15&&g<15){overview++;continue}
   if(Math.abs(r+g-240)>6||Math.abs(b-source)>6||pixels[i+3]<250){
    missing++;
    const p=i/4;
    if(p<w||p>=w*(h-1)||p%w===0||p%w===w-1)edge++;
   }else if(r>=222)parent++;
   else if(g>=222)detail++;
   else mixed++;
  }
  const i=4*(Math.floor(h/2)*w+Math.floor(w/2));
  return {missing,edge,overview,parent,detail,mixed,center:[...pixels.slice(i,i+3)]};
 }
 // Delete exactly one pixel at the right edge in the actual framebuffer.
 const control=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('control frame timeout')),10000);
  map.once('render',()=>{
   const clean=classify();
   const box=gl.getParameter(gl.SCISSOR_BOX),enabled=gl.isEnabled(gl.SCISSOR_TEST);
   gl.enable(gl.SCISSOR_TEST);gl.scissor(w-1,Math.floor(h/2),1,1);
   gl.clearBufferfv(gl.COLOR,0,new Float32Array([0,0,0,1]));
   const hole=classify();
   gl.scissor(...box);if(!enabled)gl.disable(gl.SCISSOR_TEST);
   clearTimeout(timer);resolve({clean,hole})
  });
  map.triggerRepaint()
 });
 const pool=map.painter.renderToTexture.pool,stamp=pool.stampObject;
 let redraws=0;
 pool.stampObject=function(...args){redraws++;return stamp.apply(this,args)};
 const frames=[],queries=[];
 const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
 const painter=map.painter,paint=painter.render;
 if(ext){
  // Stop the GPU interval before the diagnostic readback in the render event.
  painter.render=function(...args){
   const q=gl.createQuery();
   gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
   try{return paint.apply(this,args)}
   finally{gl.endQuery(ext.TIME_ELAPSED_EXT);queries.push(q)}
  }
 }
 let start=performance.now();
 function capture(){
  const time=performance.now()-start,frame=classify();
  frames.push({...frame,time,target,redraws,pairs:manager.geoLoomFade?.pairs.size||0});
  redraws=0
 }
 try{
  map.on('render',capture);
  for(const z of [12,11]){
   target=z;start=performance.now();
   map._update(true);
   await waitIdle();
   await wait(ms+80);
   await waitIdle()
  }
 }finally{
  map.off('render',capture);
  pool.stampObject=stamp;
  painter.render=paint
 }
 if(ext){
  try{
   for(let i=0;i<20&&!queries.every(q=>gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE));i++)await wait(10);
   if(queries.length===frames.length&&queries.every(q=>gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))&&
      !gl.getParameter(ext.GPU_DISJOINT_EXT)){
    for(let i=0;i<frames.length;i++)frames[i].gpuMs=gl.getQueryParameter(queries[i],gl.QUERY_RESULT)/1e6
   }
  }finally{for(const q of queries)gl.deleteQuery(q)}
 }
 return {id,ms,w,h,control,frames}
}"""


def check(result):
    w, h = result["w"], result["h"]
    clean, hole = result["control"]["clean"], result["control"]["hole"]
    assert clean["parent"] == w*h, clean
    assert hole["edge"] == 1 and hole["missing"] == 1 and hole["parent"] == w*h-1, hole
    frames = result["frames"]
    for row in frames:
        assert row["missing"] == 0 and row["overview"] == 0, row
    summary = []
    for z, kind in [(12, "detail"), (11, "parent")]:
        group = [r for r in frames if r["target"] == z]
        assert group and group[-1][kind] == w*h and group[-1]["pairs"] == 0, group[-1:]
        values = [clean["center"][1] if z == 12 else 224] + [r["center"][1] for r in group]
        gpu = [row["gpuMs"] for row in group if row.get("gpuMs",0) > 0]
        summary.append(dict(z=z, frames=len(group), rtt=sum(r["redraws"] for r in group),
                            paintGpuMs=round(sum(gpu),2) if len(gpu) == len(group) else None,
                            mixedFrames=sum(r["mixed"] > 0 for r in group),
                            centerMix=sum(18 < v < 222 for v in values),
                            mixedPct=round(100*max(r["mixed"] for r in group)/(w*h),2),
                            maxGreenStep=max(abs(a-b) for a,b in zip(values, values[1:])),
                            fullMs=round(next(r["time"] for r in group if r[kind] == w*h))))
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", type=Path)
    parser.add_argument("--durations", nargs="+", type=int, choices=[0, 100, 150, 200, 300], default=[0])
    parser.add_argument("--providers", nargs="+", choices=["esri","sentinel"], default=["esri","sentinel"])
    args = parser.parse_args()
    bundle = args.bundle.read_bytes() if args.bundle else None
    perf.mock_assets()
    server, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="msedge")
            for provider in args.providers:
                for duration in args.durations:
                    tiles = Tiles(bundle)
                    ctx, page, errors = perf.open_page(browser, f"http://127.0.0.1:{port}/index.html",
                        tiles, layers=dict(base="satellite", satelliteMode=provider, terrain=True,
                        space=False, contours=False, oceanSurface=False, osmEnabled=False),
                        options=dict(graphicsQuality="high"), viewport=(1280,720), extra_init=INIT)
                    try:
                        perf.wait_ready_idle(page)
                        result = page.evaluate(RUN, ["hd" if provider == "esri" else "satellite", duration])
                        assert not errors, errors
                        assert {11,12}.issubset(tiles.levels), tiles.levels
                        summary = check(result)
                        print(provider, duration, json.dumps(summary), flush=True)
                        if duration:
                            assert any(row["pairs"] for row in result["frames"]), "No fade pairs in candidate"
                    finally:
                        ctx.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
