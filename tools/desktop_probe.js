// Runs only in the throwaway copy built by desktop_probe.py.
(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 const send=data=>chrome.webview.postMessage({type:'logBatch',entries:[{probe:probeId,...data}]});
 const long=[];
 const observer=new PerformanceObserver(list=>long.push(...list.getEntries().map(e=>e.duration)));
 observer.observe({type:'longtask',buffered:true});
 const canvas=map.getCanvas(),gl=canvas.getContext('webgl2');
 const debug=gl.getExtension('WEBGL_debug_renderer_info');
 const renderer=debug&&gl.getParameter(debug.UNMASKED_RENDERER_WEBGL);
 const first=map.once('render').then(()=>performance.now());
 await atlasReady;
 const ready=performance.now();
 const wait=async(test)=>{
  const until=performance.now()+30000;
  while(!test()){
   if(performance.now()>until)throw Error('deadline');
   await pause(100)
  }
 };
 const center=[42.439,43.355];
 const initial={center,zoom:12.52,pitch:54.2,bearing:44.7};
 options.graphicsQuality='high';
 Object.assign(preferences,{base:'satellite',satelliteMode:'sentinel',terrain:true});
 map.jumpTo(initial);
 applyLayers();applyGraphics();
 await wait(()=>demReady&&map.getTerrain()&&map.queryTerrainElevation(center)>0&&map.getSource('satellite')&&map.isSourceLoaded('satellite'));
 const layers=['water-surface','air-volume','editor-scene'];
 const check=()=>{
  if(fail||!layers.every(id=>map.getLayer(id))||map.terrain.meshSize!==48||map.terrain.qualityFactor*map.terrain.tileManager.tileSize!==terrainTextureSize()||gl.isContextLost())throw Error('scene');
 };
 check();
 send({renderer,ready,firstAfterScripts:await first,baseAndHeight:performance.now(),
  startupLongestTask:long.reduce((peak,ms)=>Math.max(peak,ms),0),
  startupOver100:long.filter(ms=>ms>100).length,
  dpr:devicePixelRatio,w:canvas.width,h:canvas.height,objects:rows.length,
  air:options.airQuality,clouds:preferences.cloudMode,mesh:map.terrain.meshSize,rtt:terrainTextureSize(),
  height:map.queryTerrainElevation(center),stats:perfSnapshot()});
 // Instrument the QA copy only. Count submitted draws, not GPU completions.
 const draws={},timings={};
 for(const name of ['drawElements','drawArrays','texImage2D','texSubImage2D','readPixels']){
  const original=gl[name];
  gl[name]=function(...args){
   draws[name]=(draws[name]||0)+1;
   return original.apply(this,args)
  }
 }
 for(const [object,name] of [[map,'_render'],[map.style,'_updateSources'],[map.painter,'render'],[map.terrain,'getElevationForLngLatZoom']]){
  const original=object[name];
  if(typeof original!=='function')continue;
  object[name]=function(...args){
   const start=performance.now();
   try{return original.apply(this,args)}
   finally{timings[name]=(timings[name]||0)+performance.now()-start}
  }
 }
 function coverage(){
  const result={};
  for(const id of ['satellite','hd','heightmap']){
   const manager=map.style.tileManagers[id];
   if(!manager)continue;
   const levels={};
   for(const key of manager.getRenderableIds()){
    const tile=manager.getTileByID(key);
    const z=tile.tileID.canonical.z;
    levels[z]=(levels[z]||0)+1
   }
   result[id]=levels
  }
  return result
 }
 const begin=performance.now();
 for(let i=0;i<2||performance.now()-begin<soakMs;i++){
  map.jumpTo(initial);
  await pause(650);
  check();
  const frames=[],raf=[];
  let animation;
  const tick=t=>{raf.push(t);animation=requestAnimationFrame(tick)};
  let min=canvas.width;
  const render=()=>{frames.push(performance.now());min=Math.min(min,canvas.width)};
  for(const group of [draws,timings])for(const key of Object.keys(group))group[key]=0;
  long.length=0;
  animation=requestAnimationFrame(tick);
  map.on('render',render);
  const end=map.once('moveend');
  map.easeTo({bearing:134.7,duration:4000,easing:t=>t,essential:true});
  await end;
  map.off('render',render);
  cancelAnimationFrame(animation);
  const finish=performance.now();
  const profile={draws:{...draws},timings:{...timings},coverage:coverage(),frames:frames.length};
  await pause(400);
  check();
  const gaps=frames.slice(1).map((t,j)=>t-frames[j]).sort((a,b)=>a-b);
  if(!gaps.length||min!==canvas.width||Math.abs(map.getBearing()-134.7)>.01)throw Error('route');
  const q=p=>gaps[Math.ceil(gaps.length*p)-1];
  const low=gaps.slice(-Math.ceil(gaps.length*.01));
  send({i,profile,elapsed:performance.now()-begin,fps:1000*gaps.length/(frames.at(-1)-frames[0]),
   rafHz:1000*(raf.length-1)/(raf.at(-1)-raf[0]),p50:q(.5),p95:q(.95),p99:q(.99),max:q(1),
   low:1000*low.length/low.reduce((a,b)=>a+b),over50:gaps.filter(t=>t>50).length,over100:gaps.filter(t=>t>100).length,
   tasks:long.length,taskMs:long.reduce((a,b)=>a+b,0),min,rest:canvas.width,
   heap:performance.memory?.usedJSHeapSize,loaded:map.areTilesLoaded(),finish,stats:perfSnapshot()})
 }
 if(measureIdle){
  await pause(3000);
  check();
  const idleStart=Date.now();
  let idleFrames=0;
  const count=()=>idleFrames++;
  map.on('render',count);
  await pause(20050);
  map.off('render',count);
  check();
  const sources={};
  for(const [id,manager] of Object.entries(map.style.tileManagers)){
   if(map.isSourceLoaded(id))continue;
   const states={},renderable=new Set(manager.getRenderableIds());
   for(const key of manager.getIds()){
    const state=manager.getTileByID(key)?.state;
    const label=(renderable.has(key)?'renderable:':'other:')+state;
    states[label]=(states[label]||0)+1;
   }
   sources[id]=states;
  }
  send({sources,dem:perfSnapshot().dem,idleStart,idleMs:Date.now()-idleStart,idleFrames,loaded:map.areTilesLoaded(),
        moving:map.isMoving(),width:canvas.width,heap:performance.memory?.usedJSHeapSize})
 }
 observer.disconnect();
 document.title='Atlas QA Probe OK'
})().catch(e=>{document.title='QA probe '+e.message});
