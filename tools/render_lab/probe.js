// Embedded only in RenderLab. No remote debugging port or arbitrary script input.
const send=data=>chrome.webview.postMessage({type:'labResult',...data});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const pose=t=>labRoute(cfg.route,t,cfg.pitch);
localStorage.geoView=JSON.stringify(pose(0));
localStorage.geoOptions=JSON.stringify({graphicsQuality:cfg.quality,startup:'last'});
localStorage['geo.layers']=JSON.stringify({base:'satellite',satelliteMode:cfg.provider,
 terrain:cfg.mode!=='off',...(cfg.mode==='minimal'?{oceanSurface:false,space:false,osmEnabled:false,contours:false}:{})});
let network={},keys=new Set();
const originalFetch=window.fetch;
window.fetch=async function(input,init){
 const url=String(input.url||input);
 const kind=url.includes('arcgisonline')?'hd':url.includes('eox.at')?'eox':
 /elevation-tiles|mapterhorn|cop-dem/.test(url)?'dem':null;
 if(!kind)return originalFetch.call(this,input,init);
 const stats=network[kind]??={starts:0,ok:0,failed:0,abort:0,repeat:0};
 stats.starts++;
 if(keys.has(url))stats.repeat++;
 keys.add(url);
 try{
  let res;
  if(kind==='dem'&&cfg.mode==='zero'){
   const size=url.includes("mapterhorn")?512:256;
   const c=new OffscreenCanvas(size,size),ctx=c.getContext('2d');
   ctx.fillStyle='#800000';ctx.fillRect(0,0,size,size);
   res=new Response(await c.convertToBlob());
  }else res=await originalFetch.call(this,input,init);
  if(res.ok)stats.ok++;else stats.failed++;
  return res
 }catch(e){if(e.name==='AbortError')stats.abort++;else stats.failed++;throw e}
};
async function main(){
 await atlasReady;
 const gl=map.getCanvas().getContext('webgl2');
 const ext=gl.getExtension('WEBGL_debug_renderer_info');
 const gpu=ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
 const timers=!!gl.getExtension('EXT_disjoint_timer_query_webgl2');
 const states=()=>Object.fromEntries(Object.entries(map.style.tileManagers).map(([id,m])=>{
  const counts={};
  for(const t of m._inViewTiles.getAllTiles()){
   const key=t.state+'-'+t.hasData()+'-'+!!t.dem;
   counts[key]=(counts[key]||0)+1
  }
  return [id,counts]
 }));
 const scene=()=>({states:states(),gpu,timers,canvas:[gl.drawingBufferWidth,gl.drawingBufferHeight],
  quality:options.graphicsQuality,mesh:map.terrain?.meshSize,rtt:map.getSource('heightmap')?.geoLoomRttSize,
  heights:!!map.terrain&&demReady,ready:map.areTilesLoaded(),pitch:map.getPitch(),zoom:map.getZoom()});
 const move=async()=>{
  for(const t of [.5,1]){
   const done=new Promise(resolve=>map.once('moveend',resolve));
   map.easeTo({...pose(t),duration:cfg.seconds*500,easing:v=>v,essential:true});
   await done
  }
 };
 async function settle(){
  const start=performance.now();
  do{
   await wait(150);
   if(performance.now()-start>2000&&!activeTiles&&!activeDemTiles&&!tileQueue.length&&!demPending.size)break
  }while(!map.areTilesLoaded()&&performance.now()-start<10000);
  return performance.now()-start
 }
 await settle();
 if(!cfg.cold){await move();await settle()}
 if(cfg.present){
  chrome.webview.postMessage({type:'labCapture'});
  await wait(1000);
  const marker=document.createElement('div');
  marker.style.cssText='position:fixed;top:50px;width:10px;height:10px;background:white;z-index:9999';
  document.body.appendChild(marker);
  marker.animate([{left:'0px'},{left:'200px'}],2000);
  await wait(2000);marker.remove()
 }
 const warm={scene:scene(),network};
 network={};keys.clear();
 const events={},times=[],long=[],raf=[],glStats={},before=__perfSnapshot();
 let focused=true,active=true;
 const observer=new PerformanceObserver(list=>{for(const t of list.getEntries())long.push(t.duration)});
 observer.observe({entryTypes:['longtask']});
 if(cfg.trace){
  for(const name of ['drawElements','drawArrays','texImage2D','texSubImage2D','createTexture','deleteTexture','createFramebuffer','readPixels']){
   const fn=gl[name];
   gl[name]=function(...args){
    glStats[name]=(glStats[name]||0)+1;
    if(name==='readPixels'){
     const key=new Error().stack.split('\n').slice(2,9).join('\n');
     const stacks=glStats.stacks??={};stacks[key]=(stacks[key]||0)+1
    }
    const t=performance.now(),out=fn.apply(this,args);
    glStats[name+'Ms']=(glStats[name+'Ms']||0)+performance.now()-t;
    return out
   }
  }
  for(const name of ['move','moveend','zoom','zoomend','pitch','rotate','sourcedata'])
   map.on(name,()=>events[name]=(events[name]||0)+1);
 }
 const record=()=>{times.push(performance.now());focused&&=document.hasFocus()&&!document.hidden};
 map.on('render',record);
 requestAnimationFrame(function tick(t){if(active){raf.push(t);requestAnimationFrame(tick)}});
 const stopDiagnostics=cfg.trace?labDiagnostics(map,gl):null;
 const start=performance.now();
 await move();
 const end=performance.now();
 await map.once("render");
 const diagnostics=stopDiagnostics?.();
 active=false;map.off('render',record);observer.disconnect();
 const after=__perfSnapshot(),final=scene(),motion=structuredClone(network);
 const settleMs=await settle();
 send({diagnostics,warm,final,focused,times,raf,start,end,timeOrigin:performance.timeOrigin,events,long,glStats,
  before,after,motion,settleMs,settled:map.areTilesLoaded(),network})
}
window.addEventListener('load',()=>main().catch(e=>send({error:String(e).slice(0,250)})),{once:true});
