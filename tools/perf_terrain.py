"""Isolate terrain costs on a repeatable z11 pan. Measures render events, not display FPS."""
import argparse
import io
import json
import math
import statistics

from PIL import Image
from playwright.sync_api import sync_playwright

import perf


def summarize(times):
    gaps = sorted(b-a for a, b in zip(times, times[1:]))
    if not gaps or gaps[0] <= 0:
        raise ValueError('Missing or unordered render events')
    return dict(fps=round(1000/statistics.mean(gaps), 2),
                p95=round(gaps[math.ceil(.95*len(gaps))-1], 1),
                worst=round(gaps[-1], 1), stalls=sum(x > 100 for x in gaps))


PAN = """async ([seconds, pitch, mode]) => {
 const gl=map.getCanvas().getContext('webgl2');
 const times=[], reads=[], stacks=new Set();
 const read=gl.readPixels;
 gl.readPixels=function(...args){
   const t=performance.now();
   const value=read.apply(this,args);
   reads.push(performance.now()-t);
   if(reads.length===1)stacks.add(new Error().stack);
   return value;
 };
 let invalid=false;
 const tick=()=>{
   times.push(performance.now());
   if(Math.abs(map.getPitch()-pitch)>.01 || Math.abs(map.getZoom()-11)>.01 ||
      !!map.terrain!==(mode!=='off'))invalid=true;
 };
 map.on('render',tick);
 for(const lng of [42.50,42.45]){
   const done=new Promise(resolve=>map.once('moveend',resolve));
   map.easeTo({center:[lng,43.35],duration:seconds*500,easing:t=>t});
   await done;
 }
 map.off('render',tick);
 gl.readPixels=read;
 if(invalid)throw Error('Camera or terrain state changed');
 const ext=gl.getExtension('WEBGL_debug_renderer_info');
 return {times, reads:reads.length,readMs:Math.round(reads.reduce((a,b)=>a+b,0)),
    stack:[...stacks][0],gpu:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
    mesh:map.terrain?.meshSize,rtt:map.getSource('heightmap')?.geoLoomRttSize};
}"""


def measure(browser, url, mode, pitch, args):
    recorder = perf.Recorder()
    camera = dict(center=[42.45, 43.35], zoom=11, pitch=pitch, bearing=0)
    ctx, page, errors = perf.open_page(browser, url, recorder,
        layers=dict(base='satellite', satelliteMode='esri', terrain=mode!='off',
                    space=False, oceanSurface=False, contours=False, osmEnabled=False),
        options=dict(graphicsQuality='high', startup='last'), viewport=(1920, 992),
        extra_init=f"localStorage.geoView=JSON.stringify({json.dumps(camera)});")
    try:
        perf.wait_ready_idle(page)
        page.evaluate("()=>{stopWarmup();warmAllowed=isSpeculationAllowed=()=>false}")
        if mode != 'off':
            page.wait_for_function('terrainActive && demReady')
        page.evaluate(PAN, [2, pitch, mode])
        page.wait_for_timeout(1200)
        if args.check_scale:
            page.evaluate("""async ()=>{
              const el=document.querySelector('.maplibregl-ctrl-scale');
              const original=map.terrain.pointCoordinate;
              let calls=0;
              map.terrain.pointCoordinate=function(...args){
                calls++;return original.apply(this,args)
              };
              const before=el.textContent+' '+el.style.width;
              const done=new Promise(resolve=>map.once('moveend',resolve));
              map.easeTo({zoom:12,duration:900});
              await done;
              const during=calls;
              await new Promise(resolve=>setTimeout(resolve,500));
              map.terrain.pointCoordinate=original;
              if(during)throw Error('Synchronous terrain queries during zoom: '+during);
              const after=el.textContent+' '+el.style.width;
              if(calls<2||after===before)throw Error('Scale did not refresh after zoom');
              scaleBar.setUnit(options.units);
              if(after!==el.textContent+' '+el.style.width)throw Error('Incorrect scale');
              map.jumpTo({zoom:11});
            }""")
            page.wait_for_timeout(1000)
        variants = ['stock', 'preview'] if args.compare else ['preview']
        samples = {v: [] for v in variants}
        for run in range(args.runs):
            for variant in (variants if run%2==0 else variants[::-1]):
                if args.compare:
                    page.evaluate("""stock=>{
                      map.removeControl(window.currentScale || scaleBar);
                      window.currentScale=stock?new maplibregl.ScaleControl({unit:options.units}):scaleBar;
                      map.addControl(window.currentScale,'bottom-left');
                    }""", variant=='stock')
                page.wait_for_timeout(600)
                start = len(recorder.requests)
                result = page.evaluate(PAN, [args.seconds, pitch, mode])
                assert not errors, errors
                result.update(summarize(result.pop('times')))
                result['requests'] = sum(r['kind'] in ('dem', 'raster') for r in recorder.requests[start:])
                stack = result.pop('stack', None)
                if args.trace and stack:
                    print(stack)
                print(pitch, mode, variant, result, flush=True)
                samples[variant].append(result)
        for variant, rows in samples.items():
            print('median', pitch, mode, variant,
                  {key: statistics.median(r[key] for r in rows)
                   for key in ('fps','p95','readMs','requests','stalls')}, flush=True)
    finally:
        ctx.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--seconds', type=float, default=20)
    parser.add_argument('--runs', type=int, default=5)
    parser.add_argument('--trace', action='store_true')
    parser.add_argument('--check-scale', action='store_true')
    parser.add_argument('--compare', action='store_true', help='Alternate stock and preview scales')
    parser.add_argument('--modes', nargs='+', choices=['off','zero','full'], default=['off','zero','full'])
    args = parser.parse_args()
    if args.check_scale:
        args.modes = ['full']
    perf.mock_assets()
    full = perf.MOCK_DEM.copy()
    zero = {}
    for size in (256, 512):
        buf = io.BytesIO()
        Image.new('RGB', (size, size), (128, 0, 0)).save(buf, 'PNG', compress_level=1)
        zero[f'p{size}'] = buf.getvalue()
    srv, port = perf.start_server()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='msedge')
            for pitch in (0, 58):
                for mode in args.modes:
                    perf.MOCK_DEM.update(zero if mode=='zero' else full)
                    measure(browser, f'http://127.0.0.1:{port}/index.html', mode, pitch, args)
            browser.close()
    finally:
        srv.shutdown()


if __name__ == '__main__':
    main()
