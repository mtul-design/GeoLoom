// Diagnostic passes only. MapLibre 5.15.0's painter.render encloses layer
// preparation, RTT and mesh draws. It excludes presentation and DOM overlays.
function labDiagnostics(map,gl){
 const restore=[],pending=[],lodHistory=new Map();
 const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
 const gpu={available:!!ext,issued:0,skipped:0,disjoint:0,unfinished:0,samples:[]};
 const out={gpu,frames:0,operations:{},lod:{},rttUpdates:0,rttPeak:0,rttFrames:0,
  textureBytes:0,unknownTextures:0,bufferBytes:0,pboReads:0,directReads:0};
 let stopped=false;
 function wrap(target,key,make){
  if(typeof target?.[key]!=='function')return;
  const descriptor=Object.getOwnPropertyDescriptor(target,key);
  const wrapped=make(target[key]);
  target[key]=wrapped;
  restore.push(()=>{
   if(target[key]!==wrapped)return;
   if(descriptor)Object.defineProperty(target,key,descriptor);
   else delete target[key]
  })
 }
 function measure(obj,key){
  wrap(obj,key,fn=>{
   const op=out.operations[key]={calls:0,totalMs:0,maxMs:0};
   return function(...args){
    const t=performance.now();
    try{return fn.apply(this,args)}
    finally{
     const dt=performance.now()-t;
     op.calls++;op.totalMs+=dt;op.maxMs=Math.max(op.maxMs,dt)
    }
   }
  })
 }
 for(const key of ['jumpTo','easeTo','triggerRepaint','_update','transformCameraUpdate'])measure(map,key);
 for(const key of ['cameraFloor','rotateOrbit','draw','predictTarget','satelliteDetail'])measure(globalThis,key);
 measure(map.getSource?.('draw'),'setData');
 measure(map.terrain,'getElevationForLngLatZoom');

 // Count logical pixel payload only, not padding, mip generation, allocations
 // with null data or GPU-local transfers from PIXEL_UNPACK_BUFFER.
 const channels=new Map([[6403,1],[6406,1],[6409,1],[6410,2],[33319,2],[6407,3],[6408,4],
                         [36244,1],[33320,2],[36248,3],[36249,4]]);
 const sizes=new Map([[5120,1],[5121,1],[5122,2],[5123,2],[5131,2],[5124,4],[5125,4],[5126,4]]);
 const packed=new Map([[32819,2],[32820,2],[33635,2],[33640,4],[35899,4],[35902,4]]);
 for(const key of ['texImage2D','texSubImage2D']){
  wrap(gl,key,fn=>function(...args){
   const full=args.length>=9;
   const sourceIndex=full?8:args.length-1;
   const input=args[sourceIndex];
   if(input!=null&&typeof input!=='number'){
    const width=full?args[key==='texImage2D'?3:4]:input.width;
    const height=full?args[key==='texImage2D'?4:5]:input.height;
    const type=args[sourceIndex-1],format=args[sourceIndex-2];
    const bytes=width*height*(packed.get(type)??channels.get(format)*sizes.get(type));
    if(Number.isFinite(bytes))out.textureBytes+=bytes;
    else out.unknownTextures++
   }
   return fn.apply(this,args)
  })
 }
 for(const key of ['bufferData','bufferSubData']){
  wrap(gl,key,fn=>function(...args){
   const data=args[key==='bufferData'?1:2];
   if(data&&typeof data.byteLength==='number'){
    const stride=data.BYTES_PER_ELEMENT||1;
    out.bufferBytes+=args[4]?args[4]*stride:data.byteLength-(args[3]||0)*stride
   }
   return fn.apply(this,args)
  })
 }
 wrap(gl,'readPixels',fn=>function(...args){
  if(typeof args[6]==='number')out.pboReads++;else out.directReads++;
  return fn.apply(this,args)
 });

 // Track changes of the highest renderable central tile. This is a manager
 // signal only. A cropped parent can carry the requested child's key.
 function levels(){
  const center=map.getCenter();
  const x=(center.lng/360+.5)%1,y=(1-Math.asinh(Math.tan(center.lat*Math.PI/180))/Math.PI)/2;
  for(const id of ['hd','satellite','heightmap']){
   const manager=map.style.tileManagers[id];
   if(!manager){lodHistory.delete(id);continue}
   const stat=out.lod[id]??={centerChanges:0,missing:0,centerLevels:{},added:0,removed:0,peak:0};
   const ids=new Set(manager.getRenderableIds()),prev=lodHistory.get(id);
   let level=-1;
   for(const key of ids){
    if(prev&&!prev.ids.has(key))stat.added++;
    const tile=manager._inViewTiles.getTileById(key)?.tileID.canonical;
    if(!tile)continue;
    const n=2**tile.z;
    if(tile.x===Math.floor((x<0?x+1:x)*n)&&tile.y===Math.floor(y*n))level=Math.max(level,tile.z)
   }
   if(prev)for(const key of prev.ids)if(!ids.has(key))stat.removed++;
   if(level<0)stat.missing++;
   else{
    if(prev&&prev.level>=0&&prev.level!==level)stat.centerChanges++;
    stat.centerLevels[level]=(stat.centerLevels[level]||0)+1
   }
   stat.peak=Math.max(stat.peak,ids.size);
   lodHistory.set(id,{ids,level})
  }
 }
 // Never wait for a query. Bound both in-flight objects and serialized samples.
 function poll(){
  if(!ext)return;
  const invalid=gl.getParameter(ext.GPU_DISJOINT_EXT);
  if(invalid)gpu.disjoint++;
  while(pending.length){
   const {q,frame}=pending[0];
   if(!invalid&&!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))break;
   if(!invalid){
    const ns=gl.getQueryParameter(q,gl.QUERY_RESULT);
    if(Number.isFinite(ns))gpu.samples.push([frame,ns/1e6])
   }
   gl.deleteQuery(q);pending.shift()
  }
 }
 wrap(map.painter,'render',fn=>function(...args){
  poll();
  const frame=++out.frames;
  const pool=this.renderToTexture?.pool,stamp=pool?._stamp;
  const q=ext&&pending.length<8&&gpu.issued<4096?gl.createQuery():null;
  if(q){gl.beginQuery(ext.TIME_ELAPSED_EXT,q);gpu.issued++}
  else if(ext)gpu.skipped++;
  try{return fn.apply(this,args)}
  finally{
   if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push({q,frame})}
   // One pool stamp for each newly rendered terrain tile/stack, including
   // repeated writes caused by pool churn. Cached reuse keeps its stamp.
   if(Number.isFinite(stamp)){
    const updates=pool._stamp-stamp;
    out.rttUpdates+=updates;out.rttPeak=Math.max(out.rttPeak,updates);
    if(updates)out.rttFrames++
   }
   levels()
  }
 });
 return function stop(){
  if(stopped)return out;
  stopped=true;
  for(const undo of restore.reverse())undo();
  poll();
  gpu.unfinished=pending.length;
  for(const {q} of pending)gl.deleteQuery(q);
  pending.length=0;
  return out
 }
}
