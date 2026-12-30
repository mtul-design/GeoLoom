'use strict';
// A single command surface for the authenticated desktop gateway. No commands from page postMessage.
(() => {
 const web=window.chrome?.webview;
 if(!web)return;
 class Fault extends Error {
  constructor(status,code,message){super(message);this.status=status;this.code=code}
 }
 function check(ok){if(!ok)throw new Fault(400,'invalid_input','Проверьте параметры команды')}
 function available(ok){if(!ok)throw new Fault(409,'conflict','Операция недоступна в текущем состоянии')}
 function found(value){if(!value)throw new Fault(404,'not_found','Запись или команда не найдена');return value}
 function fields(b,keys='',required=false){
  check(b&&typeof b==='object'&&!Array.isArray(b));
  const names=Object.keys(b),allowed=keys.split(' ').filter(Boolean);
  check((!required||names.length)&&names.every(k=>allowed.includes(k)&&b[k]!==null))
 }
 function num(v,min,max){check(Number.isFinite(v)&&v>=min&&v<=max);return v}
 function integer(v,min,max){check(Number.isInteger(v));return num(v,min,max)}
 function bool(v){check(typeof v==='boolean');return v}
 function label(v,n){check(typeof v==='string'&&v.length<=n&&v.trim()&&!v.includes('\0'));return v.trim()}
 function idOf(v){check(typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v));return v}
 function point(p){check(valid(p)&&p.length===2);return p}
 function points(pts,min=1,max=2048){
  check(Array.isArray(pts)&&pts.length>=min&&pts.length<=max);
  pts.forEach(point);return pts
 }
 function geometry(fn){
  try{return fn()}catch(error){if(error instanceof Fault)throw error;throw new Fault(400,'geometry','Недопустимая геометрия')}
 }

 function camera(){
  const t=map.transform,{lng,lat}=map.getCenter(),pitch=map.getPitch();
  const distance=2*Math.PI*6371008.8*t.cameraToCenterDistance*Math.cos(lat*Math.PI/180)/t.worldSize;
  const eye=eyePoint(t),altitude=(Math.hypot(...t.cameraPosition)-1)*orbitEarthRadius;
  return {lng,lat,eyeLng:eye.lng,eyeLat:eye.lat,pitch,bearing:map.getBearing(),zoom:map.getZoom(),height:distance*Math.cos(pitch*Math.PI/180),
   distance,altitude,moving:map.isMoving(),locked:mapLocked,sky:!!skyLook}
 }
 function navigate(action,b){
  const orbiting=action==='orbit',fly=action==='fly-to';
  const reset=action==='reset',stop=action==='stop';
  fields(b,stop||reset?'':orbiting?'bearing pitch duration':action==='zoom'?'zoom duration':
   'lng lat height distance pitch bearing zoom duration'+(fly?' speed':''),!stop&&!reset);
  check(action!=='set'||Object.keys(b).some(k=>k!=='duration'));
  available(!look&&!orbit&&(!mapLocked||stop));
  const cur=camera();
  const center=b.lng!==undefined||b.lat!==undefined?point([b.lng,b.lat]):[cur.lng,cur.lat];
  check(!(fly||action==='look-at')||b.lng!==undefined);
  check(action!=='zoom'||b.zoom!==undefined);
  check(!orbiting||b.bearing!==undefined||b.pitch!==undefined);
  check([b.zoom,b.distance,b.height].filter(n=>n!==undefined).length<=1);
  check(b.speed===undefined||b.duration===undefined);
  const pitch=b.pitch===undefined?cur.pitch:num(num(b.pitch,-85,85)+(orbiting?cur.pitch:0),0,map.getMaxPitch());
  const bearing=b.bearing===undefined?cur.bearing:num(b.bearing,-360,360)+(orbiting?cur.bearing:0);
  const duration=num(b.duration??(action==='set'?0:850),0,60000);
  const speed=num(b.speed??1.2,.1,10);
  let zoom=b.zoom??cur.zoom;
  if(b.height!==undefined||b.distance!==undefined){
   const t=map.transform,d=b.distance===undefined?num(b.height,1,1e8)/Math.cos(pitch*Math.PI/180):num(b.distance,1,1e8);
   zoom=Math.log2(2*Math.PI*6371008.8*t.cameraToCenterDistance*Math.cos(center[1]*Math.PI/180)/(t.tileSize*d))
  }
  num(zoom,map.getMinZoom(),map.getMaxZoom());
  map.stop();stopTurn();cancelPanMotion();
  if(stop)return camera();
  clearSkyLook();manualHeight=null;
  const target=reset?home:{center,pitch,bearing,zoom};
  if(fly&&duration)map.flyTo({...target,...(b.speed!==undefined?{speed,maxDuration:60000}:{duration})});
  else if(duration)map.easeTo({...target,duration});
  else map.jumpTo(target);
  return {...camera(),target}
 }
 function mapState(){
  return {camera:camera(),base:preferences.base,terrain:!!preferences.terrain,terrainActive,
   mine:$('mine').checked,city:$('city').checked,line:$('line').checked,water:$('water').checked,
   width:map.transform.width,height:map.transform.height}
 }
 function screenPoint(b){
  fields(b,'x y');
  return new maplibregl.Point(num(b.x,0,map.transform.width),num(b.y,0,map.transform.height))
 }
 function mapAction(action,b){
  if(action==='project'){
   fields(b,'lng lat');
   const {x,y}=map.project(point([b.lng,b.lat]));
   available(Number.isFinite(x)&&Number.isFinite(y));return {x,y}
  }
  if(action==='unproject'||action==='raycast'){
   const ll=surface(screenPoint(b));available(ll);
   const {lng,lat}=ll.wrap();
   return action==='raycast'?{lng,lat,elevation:map.terrain?map.queryTerrainElevation(ll):0}:{lng,lat}
  }
  if(action==='terrain'){
   fields(b,'enabled');toggleTerrain(bool(b.enabled))
  }else if(action==='base'){
   fields(b,'id');check(Object.hasOwn(baseNames,idOf(b.id)));LayersUI.setLayerOn(b.id,true)
  }else{
   fields(b,'mine city line water',true);Object.values(b).forEach(bool);
   for(const [k,v] of Object.entries(b))$(k).checked=v;
   applyLayers()
  }
  return mapState()
 }

 const kinds=['point','line','route','polygon',...Object.keys(SHAPES),'sphere','image'];
 function describe(r){
  const kind=r.imageId?'image':r.kind==='pin'?'point':r.kind==='path'?'route':r.kind;
  return {id:r.id,kind,points:r.pts,layerId:r.layerId,name:r.name,note:r.note,color:r.color,
   opacity:r.kind==='polygon'?rowFillAlpha(r):(r.opacity??100)/100,visible:isVisible(r)&&$('mine').checked,
   favorite:!!r.favorite,imageId:r.imageId,threeD:!!r.threeD,orientation:r.q,
   ...Object.fromEntries(shapeFields.filter(k=>r[k]!==undefined).map(k=>[k,r[k]]))}
 }
 function inView(r){
  if(!isVisible(r)||!$('mine').checked)return false;
  const bounds=map.getBounds(),pts=isShape(r)?Geo.ring(r):r.pts;
  if(pts.some(p=>bounds.contains(p)))return true;
  const box=new maplibregl.LngLatBounds();
  for(const p of pts)box.extend(p);
  return box.getWest()<=bounds.getEast()&&box.getEast()>=bounds.getWest()&&
   box.getSouth()<=bounds.getNorth()&&box.getNorth()>=bounds.getSouth()
 }
 function objects(b){
  fields(b,'offset limit visible');
  const start=integer(b.offset??0,0,1e7),limit=integer(b.limit??100,1,500),visible=integer(b.visible??0,0,1);
  const list=rows.filter(r=>!r.deleted&&(!visible||inView(r)));
  return {total:list.length,items:list.slice(start,start+limit).map(describe)}
 }
 function writable(){available(snapshot!==null&&!locked&&!writing&&!mode&&!editId&&!preview&&!vertexDrag)}
 function objectDraft(b,old){
  fields(b,'points layerId name note color opacity size width depth height base sides angle favorite '+
   (old?'center rotate':'kind threeD imageId'),true);
  let r;
  if(old){
   available(editTarget(old));r={...old};
   if(b.points!==undefined)r.pts=points(b.points);
   check(!(b.center!==undefined&&b.points!==undefined))
  }else{
   check(kinds.includes(b.kind));
   const pts=points(b.points),kind=b.kind==='point'?'pin':b.kind==='route'?'path':b.kind;
   const threeD=bool(b.threeD??(kind==='sphere'));
   check(!threeD||Object.hasOwn(BODIES,kind));check(kind!=='sphere'||threeD);
   check(kind==='image'||b.imageId===undefined);
   if(kind==='image'){
    const imageId=idOf(b.imageId);
    const source=found(rows.find(x=>x.imageId===imageId&&!x.deleted));
    r={...source,id:uid(),pts,time:Date.now(),hidden:false,favorite:false,note:''}
   }else if(isShape({kind})){
    r=makeShape(kind,threeD,pts[0],kind);r.pts=pts
   }else r=item(kind,pts,kind);
   r.name=kindLabel(r);r.color=PALETTE[0]
  }

  if(isShape(r)||r.kind==='pin')check(r.pts.length===1);
  if(!old||b.layerId!==undefined&&b.layerId!==old.layerId){
   const layerId=idOf(b.layerId??book.activeLayer);
   const folderId=b.layerId===undefined?book.activeFolder:'';
   available(canTarget(layerId,folderId,false));
   Object.assign(r,{layerId,folderId,folder:folderOf(folderId)?.name||''})
  }
  if(b.name!==undefined)r.name=label(b.name,100);
  if(b.note!==undefined){check(typeof b.note==='string'&&b.note.length<=1500&&!b.note.includes('\0'));r.note=b.note}
  if(b.color!==undefined){check(validColor(b.color)&&!r.imageId);r.color=b.color}
  if(b.favorite!==undefined)r.favorite=bool(b.favorite);
  if(b.opacity!==undefined){
   r.opacity=num(b.opacity,0,1)*100;
   if(r.kind==='polygon')r.fillOpacity=r.opacity
  }
  for(const k of ['width','depth','size','height','sides','base']){
   if(b[k]===undefined)continue;
   const rectangular=['rectangle','ellipse'].includes(r.kind);
   check(k==='base'?areaRow(r):k==='height'?r.threeD:k==='sides'?r.kind==='ngon':
    k==='size'?isShape(r)&&!rectangular:rectangular);
   r[k]=num(b[k],-1e7,1e7)
  }
  if(r.kind==='sphere'&&b.height===undefined)r.height=r.size*2;
  if(b.center!==undefined)r=Geo.moveTo(r,point(b.center));
  check(!(b.angle!==undefined&&b.rotate!==undefined));
  if(b.angle!==undefined){check(!r.threeD||!old);r=Geo.rotate(r,'Z',num(b.angle,-360,360)-(r.angle??0))}
  if(b.rotate!==undefined)r=Geo.rotate(r,'Z',num(b.rotate,-360,360));
  validateObject(r);if(isShape(r))Geo.ring(r);
  return r
 }
 async function objectCommand(method,id,b){
  const old=id?found(rows.find(r=>r.id===id&&!r.deleted)):null;
  if(method==='GET'){if(!old)return objects(b);fields(b);return describe(old)}
  writable();
  if(method==='DELETE'){
   fields(b);available(editTarget(old));available(await patch(old,{deleted:true}));return {id,deleted:true}
  }
  const next=geometry(()=>objectDraft(b,old));
  if(!old)available(await commit([next,...rows]));
  else if(JSON.stringify(next)!==JSON.stringify(old))available(await patch(old,next));
  return describe(next)
 }

 function layerList(){
  const active=LayersUI.stackLayers().filter(l=>l.on);
  const order=new Map(active.map((l,i)=>[l.id,i+2]));
  const built=LayersUI.layers.map(l=>({id:l.id,name:l.title,type:l.group,visible:LayersUI.isLayerOn(l.id),
   opacity:Object.hasOwn(OPEN_RASTERS,l.id)?paperAlpha(l.id)/100:undefined,order:l.group==='base'?1:order.get(l.id)}));
  return [...book.layers.filter(l=>!l.deleted).map(l=>({id:l.id,name:l.name,visible:!l.hidden,
   locked:!!l.locked,type:l.analysis?'analysis':'user',opacity:l.analysis?undefined:l.opacity??1,order:order.get('user:'+l.id)})),...built]
 }
 async function layerCommand(method,id,b){
  const read=()=>found(layerList().find(l=>l.id===id));
  if(method==='GET'){fields(b);return id?read():{items:layerList()}}
  if(method==='POST'){
   fields(b,'name');writable();
   const name=label(b.name,64);available(!liveLayerName(name));
   available(await newLayer(name));id=book.activeLayer;return read()
  }
  const current=read(),user=layerOf(id);
  if(user){writable();available(!user.locked)}
  if(method==='DELETE'){
   fields(b);available(user);available(await trashLayer(user));return {id,deleted:true}
  }
  fields(b,'visible opacity order name',true);
  if(b.order!==undefined){
   fields(b,'order');
   const order=LayerStack.insert(LayersUI.stackLayers(),user?'user:'+id:id,b.order);
   check(order);preferences.stackOrder=order;saveLayerPreferences()
  }else if(user){
   const next={};
   if(b.name!==undefined){next.name=label(b.name,64);available(!liveLayerName(next.name,user))}
   if(b.visible!==undefined)next.hidden=!bool(b.visible);
   if(b.opacity!==undefined){check(!user.analysis);next.opacity=num(b.opacity,0,1)}
   if(Object.entries(next).some(([k,v])=>v!==user[k]))available(await changeLayer(id,next))
  }else{
   check(b.name===undefined);
   if(b.visible!==undefined)check(bool(b.visible)||current.type!=='base');
   if(b.opacity!==undefined){
    check(current.opacity!==undefined);
    LayersUI.setOpacityFromUI(id,num(b.opacity,.1,1)*100)
   }
   if(b.visible!==undefined)LayersUI.setLayerOn(id,b.visible);
   else applyLayers()
  }
  return read()
 }
 function measure(action,b){
  fields(b,'points');
  const pts=points(b.points,2,action==='azimuth'?2:2048);
  if(action==='area'){
   geometry(()=>Geo.validatePolygon(pts));return {squareMeters:Geo.area(pts)}
  }
  if(action==='azimuth'){
   const [[a,u],[c,v]]=pts,rad=Math.PI/180,d=(c-a)*rad;
   check(meters(...pts)>1e-6);
   const y=Math.sin(d)*Math.cos(v*rad),x=Math.cos(u*rad)*Math.sin(v*rad)-Math.sin(u*rad)*Math.cos(v*rad)*Math.cos(d);
   check(Math.hypot(x,y)>1e-12);return {degrees:(Math.atan2(y,x)/rad+360)%360}
  }
  return {meters:pts.slice(1).reduce((sum,p,i)=>sum+meters(pts[i],p),0)}
 }

 let activeQueries=0;
 async function terrain(action,b){
  const single=action==='elevation',profile=action==='profile';
  fields(b,single?'lng lat':profile?'points samples':'points');
  const pts=single?[point([b.lng,b.lat])]:points(b.points,profile?2:1,128);
  check(pts.every(p=>Math.abs(p[1])<=85.051128));
  const count=integer(b.samples??64,2,128);
  if(profile)check(pts.some(p=>meters(pts[0],p)>1e-6));
  available(activeQueries<2);activeQueries++;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  try{
   if(profile)return await Profile.computeProfile(pts,controller.signal,null,count);
   const samples=await Promise.all(pts.map(async p=>{
    const {loc,h}=cachedPointHeight(p);
    const elevation=h??await fetchPointHeight(loc,controller.signal);
    if(!Number.isFinite(elevation))throw Error();
    return {lng:p[0],lat:p[1],elevation}
   }));
   return single?samples[0]:{samples}
  }catch{throw new Fault(503,'dem_unavailable','Нет доступных данных высоты')}
  finally{clearTimeout(timer);controller.abort();activeQueries--}
 }

 // Bound retained results; no arbitrary paths, source tile extraction or permanent files.
 const jobs=new Map();
 function prune(){
  for(const [id,job] of jobs)if(job.expires<Date.now())jobs.delete(id)
 }
 function jobResponse({id,status,result,error}){return {id,status,result,error}}
 async function runJob(job,format,list){
  if(job.status!=='queued')return;
  job.status='running';
  try{
   let result;
   if(format==='image')result=await MapExport.viewPng(job.controller.signal);
   else{
    const features=[];
    for(let i=0;i<list.length;i+=100){
     if(job.controller.signal.aborted)return;
     features.push(...collection(list.slice(i,i+100)).features);
     if(i+100<list.length)await new Promise(resolve=>setTimeout(resolve,0))
    }
    result={type:'FeatureCollection',features}
   }
   if(job.controller.signal.aborted)return;
   if(!result||(format==='geojson'&&JSON.stringify(result).length>32000000))throw Error();
   job.result=result;job.status='completed';emit('export.completed',{id:job.id})
  }catch{
   if(job.controller.signal.aborted)return;
   job.status='failed';job.error={code:'export_failed',message:'Снимок недоступен или превышен лимит экспорта'};
   emit('application.error',{code:'export_failed'})
  }
 }
 function exportCommand(format,b){
  fields(b,format==='geojson'?'visible':'');prune();
  const visible=bool(b.visible??false);
  available(![...jobs.values()].some(j=>j.status==='queued'||j.status==='running'));
  while(jobs.size>=3)jobs.delete(jobs.keys().next().value);
  const id=uid(),job={id,status:'queued',controller:new AbortController(),expires:Date.now()+120000};
  const list=format==='geojson'?rows.filter(r=>!r.deleted&&(!visible||inView(r))):[];
  available(list.length<=50000);
  jobs.set(id,job);
  setTimeout(()=>jobs.delete(id),120000);
  setTimeout(()=>runJob(job,format,list),60);
  return jobResponse(job)
 }
 function jobCommand(method,id,b){
  fields(b);prune();const job=found(jobs.get(id));
  if(method==='DELETE'){
   available(['queued','running'].includes(job.status));job.controller.abort();job.status='cancelled'
  }
  return jobResponse(job)
 }

 let unsubscribe=null,changes=null;
 function emit(event,data={}){
  if(unsubscribe)web.postMessage({type:'api-event',event,data})
 }
 function subscribe(on){
  if(!on){unsubscribe?.();unsubscribe=changes=null;return}
  if(unsubscribe)return;
  let previous=rows,previousLayers=book.layers,selection=selected,previousMap=JSON.stringify(preferences);
  changes=()=>{
   if(previous!==rows){
    const before=new Map(previous.filter(r=>!r.deleted).map(r=>[r.id,r]));
    let count=0;
    for(const r of rows){
     if(r.deleted)continue;
     const old=before.get(r.id);before.delete(r.id);
     if(old!==r&&++count<=64)emit(old?'object.updated':'object.created',{id:r.id})
    }
    for(const id of before.keys())if(++count<=64)emit('object.deleted',{id});
    if(count>64)emit('object.updated',{refresh:true});
    previous=rows
   }
   const next=JSON.stringify(preferences);
   if(previousLayers!==book.layers||previousMap!==next){
    previousLayers=book.layers;previousMap=next;emit('layer.changed')
   }
   if(selected!==selection){selection=selected;emit('selection.changed',{id:selection||null})}
  };
  const last=new Map();
  function limited(event,data,ms=200){
   const now=performance.now();
   if(now-(last.get(event)??-Infinity)>=ms){last.set(event,now);emit(event,data)}
  }
  const handlers={
   move:()=>limited('camera.changed',camera(),100),moveend:()=>limited('camera.stopped',camera(),100),
   load:()=>emit('map.loaded'),dataloading:()=>limited('tiles.loading'),idle:()=>limited('tiles.loaded'),
   error:()=>limited('application.error',{code:'map_error'},1000)
  };
  for(const [name,fn] of Object.entries(handlers))map.on(name,fn);
  const timer=setInterval(changes,300);
  unsubscribe=()=>{clearInterval(timer);for(const [name,fn] of Object.entries(handlers))map.off(name,fn)};
  if(map.isStyleLoaded())emit('map.loaded')
 }

 async function dispatch({method,path,body:b}){
  await atlasReady;
  check(b&&typeof b==='object'&&!Array.isArray(b));
  const action=path.split('/').at(-1);
  if(method==='GET'){
   if(path==='/terrain/elevation')return terrain(action,b);
   if(path==='/objects')return objects(b);
   fields(b);
   switch(path){
    case '/capabilities':return {api:'v1',kinds,bases:Object.keys(baseNames),minZoom:map.getMinZoom(),maxZoom:map.getMaxZoom(),
     maxPitch:map.getMaxPitch(),maxPoints:2048,maxSamples:128,events:'sse',exports:['image','geojson']};
    case '/camera':return camera();
    case '/map/state':return mapState();
    case '/map/bounds':{
     const box=map.getBounds();
     return {west:box.getWest(),south:box.getSouth(),east:box.getEast(),north:box.getNorth()}
    }
    case '/performance':return perfSnapshot();
    case '/cache/stats':return {...perfSnapshot().cache,diskBytes:cacheBytes,diskLimitBytes:TILE_LIMIT,entries:cacheIndex.size}
   }
  }
  const match=path.match(/^\/(objects|layers|export\/jobs)\/([a-zA-Z0-9_-]{1,128})$/);
  if(match){
   const [,group,id]=match;
   if(group==='export/jobs'&&['DELETE','GET'].includes(method))return jobCommand(method,id,b);
   if(group!=='export/jobs'&&['GET','DELETE','PATCH'].includes(method))
    return group==='objects'?objectCommand(method,id,b):layerCommand(method,id,b)
  }
  if(path==='/layers'&&['POST','GET'].includes(method))return layerCommand(method,null,b);
  if(method==='POST'){
   if(path==='/objects')return objectCommand(method,null,b);
   if(/^\/camera\/(set|look-at|fly-to|zoom|reset|stop|orbit)$/.test(path))return navigate(action,b);
   if(/^\/map\/(project|unproject|base|terrain|settings)$/.test(path)||path==='/terrain/raycast')return mapAction(action,b);
   if(/^\/measure\/(area|distance|azimuth)$/.test(path))return measure(action,b);
   if(/^\/terrain\/(profile|elevations)$/.test(path))return terrain(action,b);
   if(/^\/export\/(image|geojson)$/.test(path))return exportCommand(action,b);
   if(path==='/history/undo'||path==='/history/redo'){
    fields(b);writable();
    const stack=action==='undo'?undoStack:redoStack,top=stack.at(-1);
    available(top);available(await (action==='undo'?undoLast():redoLast()));
    available(stack.at(-1)!==top);return {undo:undoStack.length,redo:redoStack.length}
   }
  }
  found(null)
 }

 web.addEventListener('message',async({data})=>{
  if(data?.type==='api-subscribe'){await atlasReady;subscribe(data.enabled===true);return}
  if(data?.type!=='api-request')return;
  const reply={type:'api-response',requestId:data.requestId,status:200};
  try{
   reply.result=await dispatch(data);
   changes?.()
  }catch(error){
   const fault=error instanceof Fault?error:new Fault(500,'internal','Команда не выполнена');
   reply.status=fault.status;reply.result={error:{code:fault.code,message:fault.message}};
   if(fault.status>=500)emit('application.error',{code:fault.code})
  }
  web.postMessage(reply)
 })
})();
