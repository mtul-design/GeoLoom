'use strict';
const Route=(()=>{
 const PROFILES={
  car:{type:'osrm',base:'https://routing.openstreetmap.de/routed-car/route/v1/driving/',label:'На машине'},
  transit:{type:'transit',base:'https://api.transitous.org/api/v6/plan',label:'На общественном транспорте'},
  foot:{type:'osrm',base:'https://routing.openstreetmap.de/routed-foot/route/v1/driving/',label:'Пешком'},
  bike:{type:'osrm',base:'https://routing.openstreetmap.de/routed-bike/route/v1/driving/',label:'На велосипеде'}
 };
 const panel=$('routePanel'),trigger=$('route'),waypointsEl=$('routeWaypoints');
 const summaryEl=$('routeSummary'),hintEl=$('routeHint'),errorEl=$('routeError'),legsEl=$('routeLegs');
 const state={open:false,profile:'car',points:[],markers:[],route:null,loading:false,error:'',
  controller:null,timer:0,serial:0,dragging:false,suppressClick:0,layerReady:false,adding:false,lastHover:null,profileOn:false,
  undoStack:[],redoStack:[]};
 try{const saved=localStorage.getItem('geo.routeProfile');if(PROFILES[saved])state.profile=saved}catch{}
 const previewEl=document.createElement('div');
 previewEl.className='routeMarker preview';previewEl.hidden=true;previewEl.setAttribute('aria-hidden','true');
 let previewMarker=null;
 function validPoint(p){return Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90}
 function profile(){return PROFILES[state.profile]||PROFILES.car}
 function fmtDistance(m){return typeof formatDistance==='function'?formatDistance(m):Math.round(m)+' м'}
 function fmtDuration(s){
  if(!Number.isFinite(s))return '—';
  const min=Math.round(s/60);
  if(min<1)return '<1 мин';
  if(min<60)return min+' мин';
  const h=Math.floor(min/60),m=min%60;
  return h+' ч'+(m?' '+m+' мин':'')
 }
 function coordsText(p){return typeof format==='function'?format(p):p[1].toFixed(4)+'°, '+p[0].toFixed(4)+'°'}
 function pointName(i){return 'Точка '+(i+1)}
 function lineMeters(coords){
  let total=0;
  for(let i=1;i<coords.length;i++){
   const [lon1,lat1]=coords[i-1],[lon2,lat2]=coords[i];
   const dLat=(lat2-lat1)*Math.PI/180,dLon=(lon2-lon1)*Math.PI/180;
   const a=Math.sin(dLat/2)**2+Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;
   total+=2*6371008.8*Math.asin(Math.min(1,Math.sqrt(a)))
  }
  return total
 }
 function decodePolyline(str,precision=6){
  const factor=10**precision,out=[];
  let index=0,lat=0,lng=0;
  while(index<str.length){
   let result=0,shift=0,b;
   do{if(index>=str.length)return out;b=str.charCodeAt(index++)-63;result|=(b&31)<<shift;shift+=5}while(b>=32);
   lat+=(result&1)?~(result>>1):(result>>1);
   result=0;shift=0;
   do{if(index>=str.length)return out;b=str.charCodeAt(index++)-63;result|=(b&31)<<shift;shift+=5}while(b>=32);
   lng+=(result&1)?~(result>>1):(result>>1);
   const p=[lng/factor,lat/factor];
   if(!validPoint(p))return out;
   out.push(p)
  }
  return out
 }
 function clearTimer(){clearTimeout(state.timer);state.timer=0}
 function abortRequest(){clearTimer();if(state.controller){state.controller.abort();state.controller=null}}
 function clearRouteLine(){
  const source=map.getSource('route');
  if(source)source.setData({type:'FeatureCollection',features:[]})
 }
 function syncStyle(){
  if(!state.layerReady||!map.getLayer('route-line'))return;
  const css=getComputedStyle(document.documentElement);
  const water=css.getPropertyValue('--water').trim()||'#1857c4';
  const bg=css.getPropertyValue('--bg').trim()||'#eef1ec';
  for(const id of ['route-line','route-line-walk'])if(map.getLayer(id))map.setPaintProperty(id,'line-color',water);
  for(const id of ['route-halo','route-halo-walk'])if(map.getLayer(id))map.setPaintProperty(id,'line-color',bg)
 }
 function drawRoute(){
  const source=map.getSource('route');
  if(!source)return;
  if(!state.route){clearRouteLine();return}
  syncStyle();
  const segments=state.route.segments?.length?state.route.segments:[{walk:false,coordinates:state.route.geometry.coordinates}];
  source.setData({type:'FeatureCollection',features:segments.map(seg=>(
   {type:'Feature',properties:{walk:!!seg.walk},geometry:{type:'LineString',coordinates:seg.coordinates}}
  ))})
 }
 function clonePoints(points=state.points){return points.map(p=>[p[0],p[1]])}
 function pushUndo(){
  state.undoStack.push(clonePoints());
  if(state.undoStack.length>60)state.undoStack.shift();
  state.redoStack.length=0
 }
 function resetHistory(){state.undoStack.length=0;state.redoStack.length=0}
 function revertHistory(from,to){
  if(!state.open||!from.length)return false;
  to.push(clonePoints());
  const points=from.pop();
  state.points=clonePoints(points);state.error='';state.adding=false;
  hidePreview();renderMarkers();renderWaypoints();updateCursor();requestRoute(false);updateStatus();
  return true
 }
 function undo(){return revertHistory(state.undoStack,state.redoStack)}
 function redo(){return revertHistory(state.redoStack,state.undoStack)}
 function hidePreview(){previewEl.hidden=true}
 function showPreview(p){
  if(!state.open||!state.layerReady||!validPoint(p)||!(state.points.length<2||state.adding)){hidePreview();return}
  previewEl.hidden=false;
  if(!previewMarker){previewMarker=new maplibregl.Marker({element:previewEl,anchor:'center'}).setLngLat(p).addTo(map)}
  else previewMarker.setLngLat(p)
 }
 function updateCursor(){
  if(!state.open||typeof map==='undefined'||!map.getCanvas)return;
  map.getCanvas().style.cursor=state.points.length<2||state.adding?'crosshair':''
 }
 function removeMarkers(){
  for(const marker of state.markers)marker.remove();
  state.markers=[]
 }
 function makeAction(iconName,label,disabled,action){
  const b=document.createElement('button');
  b.type='button';b.title=label;b.setAttribute('aria-label',label);b.disabled=disabled;
  b.append(icon(iconName));b.onclick=action;return b
 }
 function renderMarkers(){
  removeMarkers();
  if(!state.open||!state.layerReady)return;
  state.points.forEach((p,i)=>{
   const el=document.createElement('div');
   el.className='routeMarker';
   el.tabIndex=0;el.setAttribute('role','button');
   el.title=pointName(i)+' · '+coordsText(p);
   el.setAttribute('aria-label',el.title);
   el.addEventListener('click',e=>e.stopPropagation());
   el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation()}});
   const marker=new maplibregl.Marker({element:el,anchor:'center',draggable:true}).setLngLat(p).addTo(map);
   marker.on('dragstart',()=>{state.dragging=true;el.classList.add('dragging')});
   marker.on('dragend',()=>{
    state.dragging=false;state.suppressClick=performance.now();el.classList.remove('dragging');
    const ll=marker.getLngLat(),next=[Number(ll.lng.toFixed(6)),Number(ll.lat.toFixed(6))];
    if(i<state.points.length&&(state.points[i][0]!==next[0]||state.points[i][1]!==next[1])){
     pushUndo();state.points[i]=next;renderWaypoints();requestRoute(false)
    }
   });
   state.markers.push(marker)
  })
 }
 function renderWaypoints(){
  waypointsEl.replaceChildren();
  state.points.forEach((p,i)=>{
   const total=state.points.length;
   const row=document.createElement('div');row.className='routePoint';
   const mark=document.createElement('span');mark.className='routePointDot';
   const text=document.createElement('div');text.className='routePointText';
   const strong=document.createElement('strong');strong.textContent=pointName(i);
   const small=document.createElement('small');small.textContent=coordsText(p);
   text.append(strong,small);
   const actions=document.createElement('div');actions.className='routePointActions';
   actions.append(
    makeAction('up','Выше',i===0,()=>movePoint(i,-1)),
    makeAction('down','Ниже',i===total-1,()=>movePoint(i,1)),
    makeAction('cross','Удалить точку',false,()=>removePoint(i))
   );
   row.append(mark,text,actions);waypointsEl.append(row)
  })
 }
 function updateStatus(){
  errorEl.hidden=!state.error;errorEl.textContent=state.error||'';
  if(state.error)summaryEl.textContent='Маршрут не построен';
  else if(state.loading)summaryEl.textContent='Построение маршрута…';
  else if(state.route)summaryEl.textContent=fmtDistance(state.route.distance)+' · '+fmtDuration(state.route.duration);
  else summaryEl.textContent=state.points.length===0?'Укажите точки маршрута':state.points.length===1?'Укажите следующую точку':'Готово к построению';
  if(state.points.length===0)hintEl.textContent='Кликните по карте, чтобы поставить первую точку.';
  else if(state.points.length===1)hintEl.textContent='Кликните по карте, чтобы поставить вторую точку.';
  else if(state.adding)hintEl.textContent='Кликните по карте, чтобы добавить ещё одну точку.';
  else if(state.route?.direct)hintEl.textContent='Пеший участок проложен напрямую — участки обозначены пунктиром.';
  else if(state.route?.fallback)hintEl.textContent='Часть маршрута пешком — участки обозначены пунктиром.';
  else hintEl.textContent='';
  const addPointBtn=$('routeAddPoint');
  addPointBtn.hidden=state.points.length<2;
  addPointBtn.disabled=state.points.length<2;
  addPointBtn.setAttribute('aria-pressed',String(state.adding));
  addPointBtn.textContent=state.adding?'Отменить добавление':'+ Добавить точку';
  $('routeClear').disabled=!state.points.length&&!state.route;
  $('routeSave').disabled=!state.route||state.loading;
  const profileRow=$('routeProfileRow'),profileToggle=$('routeProfileToggle');
  if(profileRow&&profileToggle){
   profileRow.hidden=!(state.route||state.loading||state.profileOn);
   profileToggle.checked=!!state.profileOn;
   profileToggle.disabled=!state.route&&!state.profileOn
  }
  for(const button of panel.querySelectorAll('[data-route-profile]')){
   const on=button.dataset.routeProfile===state.profile;
   button.setAttribute('aria-pressed',String(on));button.classList.toggle('on',on)
  }
  legsEl.replaceChildren();
  const legs=state.route?.legs||[];
  if(legs.length<1||state.route.geometry.coordinates.length<2){legsEl.hidden=true;return}
  legsEl.hidden=false;
  legs.forEach((leg,i)=>{
   const row=document.createElement('div');row.className='routeLeg';
   const name=document.createElement('b');name.textContent=pointName(i)+' → '+pointName(i+1);
   let metaText=fmtDistance(leg.distance)+' · '+fmtDuration(leg.duration);
   if(leg.direct)metaText+=' · '+(state.profile==='foot'?'по прямой':'пешком по прямой');
   else if(state.profile!=='foot'&&leg.walk)metaText+=' · '+(leg.allWalk?'пешком':'с пешими участками');
   const meta=document.createElement('span');meta.textContent=metaText;
   row.append(name,meta);legsEl.append(row)
  })
 }
 function requestRoute(fit=false){
  abortRequest();
  const serial=++state.serial;
  if(state.points.length<2){
   state.route=null;state.loading=false;state.error='';state.profileOn=false;
   clearRouteLine();if(typeof Profile!=='undefined')Profile.hide('route');updateStatus();return
  }
  state.route=null;state.loading=true;state.error='';clearRouteLine();
  if(state.profileOn&&typeof Profile!=='undefined')Profile.loading('route','route','Построение маршрута…');
  updateStatus();
  state.timer=setTimeout(()=>fetchRoute(serial,fit),280)
 }
 function mergeRouteSegments(segments){
  const out=[];
  for(const seg of segments||[])for(const p of seg?.coordinates||[]){
   if(!validPoint(p))continue;
   const q=[Number(p[0]),Number(p[1])],last=out.at(-1);
   if(!last||Math.abs(last[0]-q[0])>1e-9||Math.abs(last[1]-q[1])>1e-9)out.push(q)
  }
  return out
 }
 function pushRouteSegment(segments,coords,walk){
  if(!Array.isArray(coords)||coords.length<2)return;
  const clean=[];
  for(const p of coords){
   if(!validPoint(p))continue;
   const q=[Number(p[0]),Number(p[1])],last=clean.at(-1);
   if(!last||Math.abs(last[0]-q[0])>1e-9||Math.abs(last[1]-q[1])>1e-9)clean.push(q)
  }
  if(clean.length<2)return;
  const prev=segments.at(-1);
  if(prev&&!!prev.walk===!!walk){
   const end=prev.coordinates.at(-1),start=clean[0];
   if(Math.abs(end[0]-start[0])<=1e-9&&Math.abs(end[1]-start[1])<=1e-9){prev.coordinates.push(...clean.slice(1));return}
  }
  segments.push({walk:!!walk,coordinates:clean})
 }
 async function fetchOsrm(prof,points,signal){
  const coords=points.map(([lon,lat])=>lon.toFixed(6)+','+lat.toFixed(6)).join(';');
  const url=prof.base+coords+'?overview=full&geometries=geojson&steps=true&alternatives=false';
  const res=await fetch(url,{signal,headers:{Accept:'application/json'}});
  if(!res.ok)throw Error('http');
  const data=await res.json();
  if(!data||data.code!=='Ok'||!Array.isArray(data.routes)||!data.routes.length)throw Error(data?.code==='NoRoute'||data?.code==='NoSegment'?'no-route':'bad');
  const route=data.routes[0],geom=route?.geometry;
  if(!geom||geom.type!=='LineString'||!Array.isArray(geom.coordinates)||geom.coordinates.length<2)throw Error('bad');
  const coordinates=[];
  for(const p of geom.coordinates){
   if(!validPoint(p))throw Error('bad');
   coordinates.push([p[0],p[1]])
  }
  const distance=Number(route.distance),duration=Number(route.duration);
  if(!Number.isFinite(distance)||distance<0||!Number.isFinite(duration)||duration<0)throw Error('bad');
  const legs=Array.isArray(route.legs)?route.legs.map(l=>({distance:Number(l.distance)||0,duration:Number(l.duration)||0})):[];
  return {coordinates,distance,duration,legs}
 }
 function directWalkingLeg(pair){
  const a=[pair[0][0],pair[0][1]],b=[pair[1][0],pair[1][1]];
  const distance=lineMeters([a,b]);
  return {coordinates:[a,b],distance,duration:distance/1.4,direct:true}
 }
 function withFootConnectors(pair,coords){
  const a=[pair[0][0],pair[0][1]],b=[pair[1][0],pair[1][1]];
  const clean=[];
  for(const p of coords||[]){
   if(!validPoint(p))continue;
   const q=[Number(p[0]),Number(p[1])],last=clean.at(-1);
   if(!last||Math.abs(last[0]-q[0])>1e-9||Math.abs(last[1]-q[1])>1e-9)clean.push(q)
  }
  if(clean.length<2)return {coordinates:[a,b],extraMeters:lineMeters([a,b])};
  const out=[];
  let extra=0;
  if(lineMeters([a,clean[0]])>.5){out.push(a);extra+=lineMeters([a,clean[0]])}
  for(const p of clean){const last=out.at(-1);if(!last||Math.abs(last[0]-p[0])>1e-9||Math.abs(last[1]-p[1])>1e-9)out.push(p)}
  if(lineMeters([out.at(-1),b])>.5){extra+=lineMeters([out.at(-1),b]);out.push(b)}
  return {coordinates:out,extraMeters:extra}
 }
 function directRouteResult(points,fallback){
  const segments=[],legs=[];let distance=0,duration=0;
  for(let i=1;i<points.length;i++){
   const d=directWalkingLeg([points[i-1],points[i]]);
   pushRouteSegment(segments,d.coordinates,true);
   legs.push({distance:d.distance,duration:d.duration,walk:true,allWalk:true,direct:true,fallback:!!fallback});
   distance+=d.distance;duration+=d.duration
  }
  return {coordinates:mergeRouteSegments(segments),distance,duration,legs,segments,fallback:!!fallback,direct:true}
 }
 async function fetchWalkingLeg(pair,signal){
  try{
   const r=await fetchOsrm(PROFILES.foot,pair,signal);
   const conn=withFootConnectors(pair,r.coordinates);
   const extra=conn.extraMeters;
   return {coordinates:conn.coordinates,distance:r.distance+extra,duration:r.duration+extra/1.4,legs:r.legs,direct:false}
  }catch(err){
   if(err?.name==='AbortError')throw err;
   return directWalkingLeg(pair)
  }
 }
 async function fetchOsrmProfile(prof,signal){
  const pts=state.points;
  if(state.profile==='foot'){
   const segments=[],legs=[];let distance=0,duration=0,direct=false;
   for(let i=1;i<pts.length;i++){
    const r=await fetchWalkingLeg([pts[i-1],pts[i]],signal);
    pushRouteSegment(segments,r.coordinates,true);
    legs.push({distance:r.distance,duration:r.duration,walk:true,allWalk:true,direct:!!r.direct});
    distance+=r.distance;duration+=r.duration;if(r.direct)direct=true
   }
   const coordinates=mergeRouteSegments(segments);
   if(coordinates.length<2)throw Error('bad');
   return {coordinates,distance,duration,legs,segments,fallback:false,direct}
  }
  try{
   const r=await fetchOsrm(prof,pts,signal);
   return {coordinates:r.coordinates,distance:r.distance,duration:r.duration,
    legs:(r.legs.length?r.legs:[{distance:r.distance,duration:r.duration}]).map(l=>({distance:l.distance,duration:l.duration,walk:false,allWalk:false})),
    segments:[{walk:false,coordinates:r.coordinates}],fallback:false,direct:false}
  }catch(err){
   if(err?.name==='AbortError')throw err;
   if(pts.length<=2){
    const foot=await fetchWalkingLeg(pts,signal);
    return {coordinates:foot.coordinates,distance:foot.distance,duration:foot.duration,
     legs:[{distance:foot.distance,duration:foot.duration,walk:true,allWalk:true,fallback:true,direct:!!foot.direct}],
     segments:[{walk:true,coordinates:foot.coordinates}],fallback:true,direct:!!foot.direct}
   }
   const segments=[],legs=[];let distance=0,duration=0,fallback=false,direct=false;
   for(let i=1;i<pts.length;i++){
    const pair=[pts[i-1],pts[i]];let r,walk=false;
    try{r=await fetchOsrm(prof,pair,signal)}
    catch(e){
     if(e?.name==='AbortError')throw e;
     r=await fetchWalkingLeg(pair,signal);walk=true;fallback=true;if(r.direct)direct=true
    }
    pushRouteSegment(segments,r.coordinates,walk);
    legs.push({distance:r.distance,duration:r.duration,walk,allWalk:walk,fallback:walk,direct:!!r.direct});
    distance+=r.distance;duration+=r.duration
   }
   const coordinates=mergeRouteSegments(segments);
   if(coordinates.length<2)throw Error('bad');
   return {coordinates,distance,duration,legs,segments,fallback,direct}
  }
 }
 async function fetchTransitPair(a,b,signal){
  const [lon1,lat1]=a,[lon2,lat2]=b;
  const q='?fromPlace='+lat1.toFixed(6)+','+lon1.toFixed(6)+'&toPlace='+lat2.toFixed(6)+','+lon2.toFixed(6)+'&numItineraries=1&language=ru';
  const res=await fetch(PROFILES.transit.base+q,{signal,headers:{Accept:'application/json'}});
  if(!res.ok)throw Error('http');
  const data=await res.json();
  const it=(Array.isArray(data?.itineraries)&&data.itineraries[0])||(Array.isArray(data?.direct)&&data.direct[0]);
  if(!it||!Array.isArray(it.legs)||!it.legs.length)throw Error('no-route');
  return it
 }
 async function fetchTransit(signal){
  const segments=[],legs=[];let distance=0,duration=0,fallback=false,direct=false;
  const pts=state.points;
  for(let i=1;i<pts.length;i++){
   const pair=[pts[i-1],pts[i]];let it=null;
   try{it=await fetchTransitPair(pair[0],pair[1],signal)}
   catch(err){
    if(err?.name==='AbortError')throw err;
    const foot=await fetchWalkingLeg(pair,signal);
    pushRouteSegment(segments,foot.coordinates,true);
    legs.push({distance:foot.distance,duration:foot.duration,walk:true,allWalk:true,fallback:true,direct:!!foot.direct});
    distance+=foot.distance;duration+=foot.duration;fallback=true;if(foot.direct)direct=true;continue
   }
   const pairCoords=[];let anyWalk=false,anyRide=false;
   for(const leg of it.legs){
    const geom=leg?.legGeometry;
    if(!geom||typeof geom.points!=='string')continue;
    const precision=Number(geom.precision);
    const coords=decodePolyline(geom.points,Number.isFinite(precision)&&precision>=0&&precision<=8?precision:6);
    if(coords.length<2)continue;
    const walk=String(leg.mode||'').toUpperCase()==='WALK';
    if(walk)anyWalk=true;else anyRide=true;
    pushRouteSegment(segments,coords,walk);
    for(const p of coords){const last=pairCoords.at(-1);if(!last||Math.abs(last[0]-p[0])>1e-9||Math.abs(last[1]-p[1])>1e-9)pairCoords.push(p)}
   }
   if(pairCoords.length<2){
    const foot=await fetchWalkingLeg(pair,signal);
    pushRouteSegment(segments,foot.coordinates,true);
    legs.push({distance:foot.distance,duration:foot.duration,walk:true,allWalk:true,fallback:true,direct:!!foot.direct});
    distance+=foot.distance;duration+=foot.duration;fallback=true;if(foot.direct)direct=true;continue
   }
   const legDistance=Number.isFinite(Number(it.distance))?Number(it.distance):lineMeters(pairCoords);
   const legDuration=Number.isFinite(Number(it.duration))?Number(it.duration):it.legs.reduce((s,l)=>s+(Number(l.duration)||0),0);
   const d=Math.max(0,legDistance),t=Math.max(0,legDuration);
   legs.push({distance:d,duration:t,walk:anyWalk,allWalk:anyWalk&&!anyRide,fallback:false,direct:false});
   distance+=d;duration+=t
  }
  const coordinates=mergeRouteSegments(segments);
  if(coordinates.length<2)throw Error('bad');
  return {coordinates,distance,duration,legs,segments,fallback,direct}
 }
 async function fetchRoute(serial,fit){
  state.timer=0;
  if(serial!==state.serial||!state.open)return;
  const ctrl=new AbortController();state.controller=ctrl;
  let timedOut=false;
  const timeout=setTimeout(()=>{timedOut=true;ctrl.abort()},30000);
  try{
   const prof=profile();let result;
   try{
    result=prof.type==='transit'?await fetchTransit(ctrl.signal):await fetchOsrmProfile(prof,ctrl.signal)
   }catch(err){
    if(serial!==state.serial||!state.open)return;
    if(timedOut&&err?.name==='AbortError')result=directRouteResult(state.points,state.profile!=='foot');
    else throw err
   }
   if(serial!==state.serial||!state.open)return;
   if(result.coordinates.length>200000)throw Error('bad');
   state.route={geometry:{type:'LineString',coordinates:result.coordinates},segments:result.segments,distance:result.distance,duration:result.duration,legs:result.legs,profile:state.profile,fallback:!!result.fallback,direct:!!result.direct};
   state.loading=false;state.error='';
   drawRoute();
   if(fit)fitRoute();
   if(state.profileOn&&typeof Profile!=='undefined'){
    const payload={title:'Маршрут',coords:state.route.geometry.coordinates,kind:'route'};
    if(!Profile.update('route','route',payload))Profile.open('route','route',payload)
   }
   updateStatus();
   if(typeof logEvent==='function')logEvent('info','map','Маршрут построен',{profile:state.profile,points:state.points.length,distance:Math.round(result.distance),duration:Math.round(result.duration),fallback:!!result.fallback,direct:!!result.direct})
  }catch(err){
   if(serial!==state.serial||!state.open)return;
   state.loading=false;state.route=null;state.profileOn=false;clearRouteLine();
   if(typeof Profile!=='undefined')Profile.hide('route');
   state.error=timedOut?'Превышено время ожидания. Попробуйте ещё раз.':
    err?.message==='no-route'?'Маршрут не найден. Проверьте точки или профиль.':
    err?.message==='http'?'Сервис маршрутов временно недоступен. Попробуйте позже.':
    'Не удалось построить маршрут. Проверьте соединение с интернетом.';
   updateStatus()
  }finally{
   clearTimeout(timeout);
   if(state.controller===ctrl)state.controller=null
  }
 }
 function fitRoute(){
  if(!state.route)return;
  const coords=state.route.geometry.coordinates;
  let minLon=Infinity,minLat=Infinity,maxLon=-Infinity,maxLat=-Infinity;
  for(const [lon,lat] of coords){
   if(lon<minLon)minLon=lon;if(lon>maxLon)maxLon=lon;
   if(lat<minLat)minLat=lat;if(lat>maxLat)maxLat=lat
  }
  if(![minLon,minLat,maxLon,maxLat].every(Number.isFinite))return;
  const narrow=innerWidth<=720;
  map.fitBounds([[minLon,minLat],[maxLon,maxLat]],{
   padding:narrow?{top:120,bottom:70,left:32,right:32}:{top:100,bottom:70,left:410,right:70},
   maxZoom:15,duration:500
  })
 }
 function placePoint(p){
  const fit=state.points.length===1;
  pushUndo();
  if(state.points.length<2)state.points.push(p);
  else state.points.splice(state.points.length-1,0,p);
  state.error='';renderMarkers();renderWaypoints();updateCursor();requestRoute(fit)
 }
 function addPoint(point){
  if(!validPoint(point))return false;
  if(!open())return false;
  const p=[Number(point[0].toFixed(6)),Number(point[1].toFixed(6))];
  state.adding=false;hidePreview();
  placePoint(p);updateStatus();return true
 }
 function toggleAdding(){
  if(state.points.length<2)return;
  state.adding=!state.adding;hidePreview();
  if(state.adding&&state.lastHover)showPreview(state.lastHover);
  updateStatus();updateCursor()
 }
 function movePoint(i,delta){
  const j=i+delta;
  if(i<0||j<0||i>=state.points.length||j>=state.points.length)return;
  pushUndo();
  const points=state.points.slice();
  [points[i],points[j]]=[points[j],points[i]];
  state.points=points;state.error='';state.adding=false;hidePreview();
  renderMarkers();renderWaypoints();requestRoute(false);updateStatus();updateCursor()
 }
 function removePoint(i){
  if(i<0||i>=state.points.length)return;
  pushUndo();
  state.points.splice(i,1);state.error='';state.adding=false;hidePreview();
  renderMarkers();renderWaypoints();requestRoute(false);updateStatus();updateCursor()
 }
 function clearPoints(){
  if(!state.points.length&&!state.route&&!state.error&&!state.adding)return;
  if(state.points.length)pushUndo();
  abortRequest();state.serial++;
  state.points=[];state.route=null;state.loading=false;state.error='';state.adding=false;state.profileOn=false;
  if(typeof Profile!=='undefined')Profile.hide('route');
  hidePreview();removeMarkers();clearRouteLine();updateStatus();updateCursor()
 }
 function setProfile(next){
  if(!PROFILES[next]||state.profile===next)return;
  state.profile=next;
  try{localStorage.setItem('geo.routeProfile',next)}catch{}
  updateStatus();
  if(state.points.length>=2)requestRoute(false)
 }
 function open(){
  if(state.open)return true;
  if(typeof writing!=='undefined'&&writing){notify('Дождитесь сохранения');return false}
  if(typeof choose==='function'&&((typeof mode!=='undefined'&&mode)||(typeof editId!=='undefined'&&editId)))choose('');
  if(typeof toggleLibrary==='function')toggleLibrary(false);
  if(typeof layersOpen==='function')layersOpen(false);
  if(typeof Palette!=='undefined'&&typeof Palette.close==='function')Palette.close();
  if(typeof dismiss==='function')dismiss();
  state.open=true;state.error='';state.adding=false;state.lastHover=null;resetHistory();
  panel.hidden=false;
  trigger.classList.add('on');trigger.setAttribute('aria-pressed','true');
  hidePreview();updateCursor();
  renderMarkers();renderWaypoints();drawRoute();updateStatus();
  return true
 }
 function close(){
  if(!state.open)return;
  state.open=false;abortRequest();state.serial++;
  state.points=[];state.route=null;state.loading=false;state.error='';state.adding=false;state.profileOn=false;resetHistory();
  if(typeof Profile!=='undefined')Profile.hide('route');
  hidePreview();removeMarkers();clearRouteLine();
  panel.hidden=true;
  trigger.classList.remove('on');trigger.setAttribute('aria-pressed','false');
  if(typeof map!=='undefined'&&map.getCanvas)map.getCanvas().style.cursor=typeof mode!=='undefined'&&mode?'crosshair':'';
  updateStatus()
 }
 function nextRouteName(){
  const used=new Set(rows.map(r=>r.name));let i=1;
  while(used.has('Маршрут '+i))i++;
  return 'Маршрут '+i
 }
 async function saveRoute(){
  if(!state.route||state.loading)return;
  const coords=state.route.geometry.coordinates;
  let pts=typeof contourSimplify==='function'?contourSimplify(coords.slice(),2e-5):coords.slice();
  const clean=[];
  for(const p of pts){
   const q=clean.at(-1);
   if(!q||Math.abs(p[0]-q[0])>1e-9||Math.abs(p[1]-q[1])>1e-9)clean.push([p[0],p[1]])
  }
  if(clean.length<2)clean.push(coords.at(-1));
  const r={...item('path',clean,nextRouteName()),color:'#2563eb',opacity:100,divisions:true};
  const keepProfile=state.profileOn;
  try{
   if(await completeDraft(r)){
    notify('Маршрут сохранён в «Мои объекты»');close();
    if(keepProfile&&typeof Profile!=='undefined'&&editId)Profile.open('editor',String(editId),{title:r.name,coords:r.pts,kind:'path'})
   }
  }catch(err){notify(err.message)}
 }
 function setupMap(){
  if(!map.getSource('route'))map.addSource('route',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  const before=map.getLayer('editor-scene')?'editor-scene':undefined;
  if(!map.getLayer('route-halo'))map.addLayer({
   id:'route-halo',type:'line',source:'route',filter:['!=',['get','walk'],true],layout:{'line-cap':'round','line-join':'round'},
   paint:{'line-color':'#eef1ec','line-opacity':.9,'line-width':['interpolate',['linear'],['zoom'],5,6,14,11]}
  },before);
  if(!map.getLayer('route-halo-walk'))map.addLayer({
   id:'route-halo-walk',type:'line',source:'route',filter:['==',['get','walk'],true],layout:{'line-cap':'round','line-join':'round'},
   paint:{'line-color':'#eef1ec','line-opacity':.9,'line-width':['interpolate',['linear'],['zoom'],5,6,14,11],'line-dasharray':[1.4,1.6]}
  },before);
  if(!map.getLayer('route-line'))map.addLayer({
   id:'route-line',type:'line',source:'route',filter:['!=',['get','walk'],true],layout:{'line-cap':'round','line-join':'round'},
   paint:{'line-color':'#1857c4','line-opacity':1,'line-width':['interpolate',['linear'],['zoom'],5,3.5,14,6.5]}
  },before);
  if(!map.getLayer('route-line-walk'))map.addLayer({
   id:'route-line-walk',type:'line',source:'route',filter:['==',['get','walk'],true],layout:{'line-cap':'round','line-join':'round'},
   paint:{'line-color':'#1857c4','line-opacity':1,'line-width':['interpolate',['linear'],['zoom'],5,3.5,14,6.5],'line-dasharray':[1.4,1.6]}
  },before);
  state.layerReady=true;syncStyle();
  document.addEventListener('pointermove',e=>{
   if(!state.open||!state.layerReady||e.pointerType==='touch')return;
   const el=e.target instanceof Element?e.target:null;
   if(!el||el.closest('#routePanel,#menubar,header,nav,#dock,.maplibregl-ctrl,dialog,#toast')){hidePreview();return}
   const rect=map.getCanvas().getBoundingClientRect();
   const p=new maplibregl.Point(e.clientX-rect.left,e.clientY-rect.top);
   if(p.x<0||p.y<0||p.x>rect.width||p.y>rect.height){hidePreview();return}
   let ll=typeof surface==='function'?surface(p):null;
   if(!ll)ll=map.unproject(p);
   if(!ll){hidePreview();return}
   ll=ll.wrap?ll.wrap():ll;
   const pt=[Number(ll.lng.toFixed(6)),Number(ll.lat.toFixed(6))];
   state.lastHover=pt;
   if(state.points.length<2||state.adding)showPreview(pt);else hidePreview()
  });
  panel.addEventListener('pointerenter',hidePreview);
  map.on('click',e=>{
   if(!state.open||state.dragging||performance.now()-state.suppressClick<250)return;
   if((e.originalEvent?.button??0)!==0)return;
   const ll=e.lngLat.wrap?e.lngLat.wrap():e.lngLat;
   const p=[Number(ll.lng.toFixed(6)),Number(ll.lat.toFixed(6))];
   if(state.points.length<2){
    placePoint(p);showPreview(p);updateStatus()
   }else if(state.adding){
    state.adding=false;placePoint(p);hidePreview();updateStatus()
   }
  });
  if(state.open){renderMarkers();drawRoute()}
 }
 document.querySelector('.routeGlyph').append(icon('route'));
 $('routeClose').append(icon('cross'));
 trigger.onclick=()=>state.open?close():open();
 $('routeClose').onclick=close;
 $('routeClear').onclick=clearPoints;
 $('routeAddPoint').onclick=toggleAdding;
 $('routeSave').onclick=saveRoute;
 $('routeProfileToggle').onchange=()=>{
  const toggle=$('routeProfileToggle');
  if(toggle.checked){
   if(!state.route||typeof Profile==='undefined'){toggle.checked=false;return}
   state.profileOn=true;
   if(!Profile.open('route','route',{title:'Маршрут',coords:state.route.geometry.coordinates,kind:'route'})){
    state.profileOn=false;toggle.checked=false
   }
  }else{
   state.profileOn=false;if(typeof Profile!=='undefined')Profile.hide('route');updateStatus()
  }
 };
 document.addEventListener('profilechange',()=>{
  if(typeof Profile==='undefined')return;
  if(!Profile.active('route','route')&&state.profileOn){state.profileOn=false;updateStatus()}
 });
 for(const button of panel.querySelectorAll('[data-route-profile]')){
  button.append(icon(button.dataset.routeProfile));
  button.onclick=()=>setProfile(button.dataset.routeProfile)
 }
 updateStatus();
 if(typeof mapReady!=='undefined'&&mapReady&&typeof mapReady.then==='function')mapReady.then(setupMap);
 if(typeof MutationObserver!=='undefined')new MutationObserver(syncStyle).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
 return {open,close,addPoint,active:()=>state.open,save:saveRoute,undo,redo}
})();
