'use strict';
const Route=(()=>{
 const PROFILES={
  car:{type:'osrm',base:'https://routing.openstreetmap.de/routed-car/route/v1/driving/',label:'На машине'},
  transit:{type:'transit',base:'https://api.transitous.org/api/v6/plan',label:'На общественном транспорте'},
  foot:{type:'osrm',base:'https://routing.openstreetmap.de/routed-foot/route/v1/driving/',label:'Пешком'},
  bike:{type:'osrm',base:'https://routing.openstreetmap.de/routed-bike/route/v1/driving/',label:'На велосипеде'},
  offroad:{type:'offroad',label:'Без тропинок и дорог'}
 };
 const panel=$('routePanel'),trigger=$('route'),waypointsEl=$('routeWaypoints');
 const summaryEl=$('routeSummary'),hintEl=$('routeHint'),errorEl=$('routeError'),legsEl=$('routeLegs');
 const state={open:false,profile:'car',points:[],ids:[],pointSeq:0,markers:new Map(),rowEls:new Map(),route:null,loading:false,error:'',
  controller:null,timer:0,serial:0,dragging:false,suppressClick:0,layerReady:false,adding:false,lastHover:null,profileOn:false,
  color:'',opacity:100,previewColor:null,previewOpacity:null,undoStack:[],redoStack:[],routeKey:'',labels:[]};
 const routeCache=new Map(),routeGeoCache=new WeakMap();
 try{const saved=localStorage.getItem('geo.routeProfile');if(PROFILES[saved])state.profile=saved}catch{}
 try{
  const c=localStorage.getItem('geo.routeColor');if(typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c))state.color=c;
  const o=Number(localStorage.getItem('geo.routeOpacity'));if(localStorage.getItem('geo.routeOpacity')!==null&&Number.isFinite(o)&&o>=0&&o<=100)state.opacity=o
 }catch{}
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
 const MID_COLORS=['#0891b2','#7c3aed','#db2777','#65a30d','#d97706'];
 function nextPointId(){return 'p'+(++state.pointSeq)}
 function pointRole(i,total){if(i===0)return 'start';if(total>1&&i===total-1)return 'finish';return 'mid'}
 function midColor(i){return MID_COLORS[(i-1+MID_COLORS.length)%MID_COLORS.length]}
 function applyPointRole(el,i,total){
  const role=pointRole(i,total);
  el.classList.toggle('is-start',role==='start');
  el.classList.toggle('is-finish',role==='finish');
  el.classList.toggle('is-mid',role==='mid');
  if(role==='mid')el.style.setProperty('--point-color',midColor(i));else el.style.removeProperty('--point-color');
  el.dataset.role=role;
  return role
 }
 function lineMeters(coords,lengths){
  let total=0;
  for(let i=1;i<coords.length;i++){
   const [lon1,lat1]=coords[i-1],[lon2,lat2]=coords[i];
   const dLat=(lat2-lat1)*Math.PI/180,dLon=(lon2-lon1)*Math.PI/180;
   const a=Math.sin(dLat/2)**2+Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;
   const d=2*6371008.8*Math.asin(Math.min(1,Math.sqrt(a)));
   lengths?.push(d);total+=d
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
  const source=map.style?._loaded&&map.getSource('route');
  if(source)source.setData({type:'FeatureCollection',features:[]});
  if(map.style?._loaded)renderRouteLabels();
  if(typeof syncMapCredits==='function')syncMapCredits()
 }
 function routeColor(){
  const css=getComputedStyle(document.documentElement);
  return state.previewColor||state.color||css.getPropertyValue('--water').trim()||'#1857c4'
 }
 function routeOpacity(){return Math.max(0,Math.min(1,Number(state.previewOpacity??state.opacity??100)/100))}
 function updateColorButton(){
  const btn=$('routeColor'),sw=btn&&btn.firstElementChild;
  if(!sw)return;
  sw.style.background=routeColor();sw.style.opacity=String(Math.max(.25,routeOpacity()))
 }
 function syncStyle(){
  updateColorButton();
  if(!map.style?._loaded||!state.layerReady||!map.getLayer('route-line'))return;
  const css=getComputedStyle(document.documentElement);
  const color=routeColor(),alpha=routeOpacity();
  const bg=css.getPropertyValue('--bg').trim()||'#eef1ec';
  for(const id of ['route-line','route-line-walk'])if(map.getLayer(id)){
   map.setPaintProperty(id,'line-color',color);map.setPaintProperty(id,'line-opacity',alpha)
  }
  if(map.getLayer('route-halo')){map.setPaintProperty('route-halo','line-color',bg);map.setPaintProperty('route-halo','line-opacity',.9*alpha)}
 }
 function drawRoute(){
  const source=map.style?._loaded&&map.getSource('route');
  if(!source)return;
  if(!state.route){clearRouteLine();return}
  syncStyle();
  const segments=state.route.segments?.length?state.route.segments:[{walk:false,coordinates:state.route.geometry.coordinates}];
  source.setData({type:'FeatureCollection',features:segments.map(seg=>(
   {type:'Feature',properties:{walk:!!seg.walk},geometry:{type:'LineString',coordinates:seg.coordinates}}
  ))});
  renderRouteLabels();
  if(typeof syncMapCredits==='function')syncMapCredits()
 }
 function routeGeometry(){
  const route=state.route;if(!route)return null;
  if(routeGeoCache.has(route))return routeGeoCache.get(route);
  const coords=route.geometry.coordinates,segLen=[],total=lineMeters(coords,segLen);
  const geo={coords,segLen,total};routeGeoCache.set(route,geo);return geo
 }
 function pointAlong(geo,distance){
  const {coords,segLen,total}=geo;if(!coords?.length)return null;
  if(coords.length===1||!(total>0))return coords[0].slice();
  let target=Math.max(0,Math.min(total,distance)),acc=0;
  for(let i=0;i<segLen.length;i++){
   if(acc+segLen[i]>=target||i===segLen.length-1){
    const t=segLen[i]>0?(target-acc)/segLen[i]:0,a=coords[i],b=coords[i+1];
    let dl=b[0]-a[0];if(dl>180)dl-=360;else if(dl<-180)dl+=360;
    return [((a[0]+dl*t+540)%360+360)%360-180,a[1]+(b[1]-a[1])*t]
   }
   acc+=segLen[i]
  }
  return coords.at(-1).slice()
 }
 function overlaps(a,b){
  return Math.abs(a.x-b.x)<(a.w+b.w)/2+5&&Math.abs(a.y-b.y)<(a.h+b.h)/2+4
 }
 function buildRouteLabels(){
  const route=state.route,geo=routeGeometry();
  if(!route||!geo||geo.coords.length<2||!(geo.total>0))return [];
  const zoom=map.getZoom(),labels=[];
  const push=(kind,text,pos,opts={})=>{
   if(!pos)return;
   labels.push({kind,text,pos,...opts})
  };
  const total=geo.total;
  const showTime=zoom>=10&&Number.isFinite(route.duration)&&route.duration>0;
  push('total',fmtDistance(route.distance)+(showTime?' · '+fmtDuration(route.duration):''),pointAlong(geo,total/2));
  if(zoom>=10&&Array.isArray(route.legs)&&route.legs.length>1){
   const sum=route.legs.reduce((s,l)=>s+(Number(l.distance)||0),0)||total;
   let acc=0;
   route.legs.forEach((leg,i)=>{
    const d=Number(leg.distance)||0;if(!(d>0))return;
    const mid=(acc+d/2)/sum*total;acc+=d;
    const text='Участок '+(i+1)+' · '+fmtDistance(d)+(Number(leg.duration)>0?' · '+fmtDuration(leg.duration):'');
    push('leg',text,pointAlong(geo,mid))
   })
  }
  if(zoom>=12.5){
   const segs=(Array.isArray(route.segments)&&route.segments.length>1)?route.segments:[];
   for(const seg of segs){
    const c=seg?.coordinates;if(!Array.isArray(c)||c.length<2)continue;
    const segLen=[],len=lineMeters(c,segLen);if(!(len>0))continue;
    if(segs.length>3&&len<total*.04)continue;
    const pos=pointAlong({coords:c,segLen,total:len},len/2);
    const title=seg.walk?(route.offroad?'Без дорог':'Пешком'):(route.profile==='transit'?'Транспорт':state.profile==='bike'?'Велосипед':state.profile==='foot'?'Пешком':'Дорога');
    push('segment',title+' · '+fmtDistance(len),pos)
   }
   if(!segs.length&&!(Array.isArray(route.legs)&&route.legs.length>1)&&total>300){
    const step=Math.max(total/4,100);
    for(let d=step;d<total*.9;d+=step){
     if(Math.abs(d-total/2)<total*.12)continue;
     push('progress','→ '+fmtDistance(route.distance*d/total),pointAlong(geo,d),{muted:true})
    }
   }
  }
  return labels
 }
 function renderRouteLabels(){
  if(!state.layerReady||!map.getContainer||!map.style?._loaded){return}
  const wanted=(state.open&&state.route&&map.getSource('route'))?buildRouteLabels():[];
  while(state.labels.length>wanted.length){state.labels.pop().marker.remove()}
  wanted.forEach((label,i)=>{
   let item=state.labels[i];
   if(!item){
    const el=document.createElement('div');
    el.setAttribute('aria-hidden','true');
    item={el,marker:new maplibregl.Marker({element:el,anchor:'center'}).setLngLat(label.pos).addTo(map)};
    state.labels.push(item)
   }
   item.el.classList.remove('total','leg','progress','segment','muted');
   item.el.classList.add('routeLabel',label.kind);
   item.el.classList.toggle('muted',!!label.muted);
   item.el.hidden=false;
   item.el.textContent=label.text;
   item.marker.setLngLat(label.pos)
  });
  // Measure after all DOM writes. Total comes first and wins collisions.
  const boxes=state.labels.map(({el},i)=>{
   const {x,y}=map.project(wanted[i].pos);
   return {x,y,w:el.offsetWidth,h:el.offsetHeight}
  });
  const used=[];
  boxes.forEach((box,i)=>{
   const hidden=used.some(other=>overlaps(box,other));
   state.labels[i].el.hidden=hidden;
   if(!hidden)used.push(box)
  })
 }
 function clonePoints(points=state.points){return points.map(p=>[p[0],p[1]])}
 function pointSnapshot(){return {points:clonePoints(),ids:state.ids.slice()}}
 function pushUndo(){
  state.undoStack.push(pointSnapshot());
  if(state.undoStack.length>60)state.undoStack.shift();
  state.redoStack.length=0
 }
 function resetHistory(){state.undoStack.length=0;state.redoStack.length=0}
 function revertHistory(from,to){
  if(!state.open||!from.length)return false;
  to.push(pointSnapshot());
  const snap=from.pop();
  state.points=clonePoints(snap.points);state.ids=snap.ids.slice();state.error='';state.adding=false;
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
  for(const item of state.markers.values())item.marker.remove();
  state.markers.clear()
 }
 function makeAction(iconName,label,disabled,action){
  const b=document.createElement('button');
  b.type='button';b.title=label;b.setAttribute('aria-label',label);b.disabled=disabled;
  b.append(icon(iconName));b.onclick=action;return b
 }
 function renderMarkers(){
  if(!state.open||!state.layerReady){removeMarkers();return}
  const total=state.points.length,keep=new Set(state.ids);
  for(const [id,item] of state.markers){
   if(!keep.has(id)){item.marker.remove();state.markers.delete(id)}
  }
  state.points.forEach((p,i)=>{
   const id=state.ids[i];if(!id)return;
   let item=state.markers.get(id);
   if(!item){
    const el=document.createElement('div');
    el.className='routeMarker';
    el.tabIndex=0;el.setAttribute('role','button');
    el.addEventListener('click',e=>e.stopPropagation());
    el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation()}});
    const marker=new maplibregl.Marker({element:el,anchor:'center',draggable:true}).setLngLat(p).addTo(map);
    marker.on('dragstart',()=>{state.dragging=true;el.classList.add('dragging')});
    marker.on('dragend',()=>{
     state.dragging=false;state.suppressClick=performance.now();el.classList.remove('dragging');
     const idx=state.ids.indexOf(id);if(idx<0)return;
     const ll=marker.getLngLat(),next=[Number(ll.lng.toFixed(6)),Number(ll.lat.toFixed(6))];
     if(state.points[idx]&&(state.points[idx][0]!==next[0]||state.points[idx][1]!==next[1])){
      pushUndo();state.points[idx]=next;renderWaypoints();requestRoute(false)
     }
    });
    item={marker,el,prevRole:''};state.markers.set(id,item)
   }
   const {marker,el}=item;
   const cur=marker.getLngLat?marker.getLngLat():null;
   if(!cur||Math.abs(cur.lng-p[0])>1e-9||Math.abs(cur.lat-p[1])>1e-9)marker.setLngLat(p);
   el.title=pointName(i)+' · '+coordsText(p);el.setAttribute('aria-label',el.title);
   const role=applyPointRole(el,i,total);
   if(item.prevRole&&item.prevRole!==role){
    el.classList.remove('role-change');void el.offsetWidth;el.classList.add('role-change');
    clearTimeout(item.roleTimer);item.roleTimer=setTimeout(()=>el.classList.remove('role-change'),380)
   }
   item.prevRole=role
  })
 }
 function renderWaypoints(){
  const oldRects=new Map();
  for(const [id,row] of state.rowEls)oldRects.set(id,row.getBoundingClientRect());
  const keep=new Set(state.ids);
  for(const [id,row] of state.rowEls){
   if(!keep.has(id)){row.remove();state.rowEls.delete(id)}
  }
  state.points.forEach((p,i)=>{
   const id=state.ids[i],total=state.points.length;if(!id)return;
   let row=state.rowEls.get(id);
   if(!row){
    row=document.createElement('div');row.className='routePoint';
    const mark=document.createElement('span');mark.className='routePointDot';
    const text=document.createElement('div');text.className='routePointText';
    const strong=document.createElement('strong'),small=document.createElement('small');
    text.append(strong,small);
    const actions=document.createElement('div');actions.className='routePointActions';
    const up=makeAction('up','Выше',false,()=>{const idx=state.ids.indexOf(id);if(idx>=0)movePoint(idx,-1)});
    const down=makeAction('down','Ниже',false,()=>{const idx=state.ids.indexOf(id);if(idx>=0)movePoint(idx,1)});
    const del=makeAction('cross','Удалить точку',false,()=>{const idx=state.ids.indexOf(id);if(idx>=0)removePoint(idx)});
    actions.append(up,down,del);
    row.append(mark,text,actions);
    row._strong=strong;row._small=small;row._up=up;row._down=down;
    state.rowEls.set(id,row)
   }
   row._strong.textContent=pointName(i);
   row._small.textContent=coordsText(p);
   row._up.disabled=i===0;row._down.disabled=i===total-1;
   applyPointRole(row,i,total);
   waypointsEl.appendChild(row)
  });
  if(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  for(const [id,row] of state.rowEls){
   const old=oldRects.get(id);if(!old)continue;
   const now=row.getBoundingClientRect(),dy=old.top-now.top;
   if(Math.abs(dy)>.5&&typeof row.animate==='function'){
    row.style.position='relative';row.style.zIndex='2';
    const anim=row.animate([
     {transform:'translateY('+dy+'px)',opacity:.72},
     {transform:'translateY(0)',opacity:1}
    ],{duration:280,easing:'cubic-bezier(.2,.7,.2,1)'});
    const done=()=>{row.style.position='';row.style.zIndex=''};
    if(anim&&anim.finished)anim.finished.then(done,done);else setTimeout(done,300)
   }
  }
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
  else if(state.route?.offroad)hintEl.textContent='Без тропинок и дорог — по долинам и обходам крутых склонов, участки обозначены пунктиром.';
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
  const applyBtn=$('routeApply');
  if(applyBtn)applyBtn.disabled=state.points.length<2;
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
   if(state.route?.offroad)metaText+=' · без дорог';
   else if(leg.direct)metaText+=' · '+(state.profile==='foot'?'по прямой':'пешком по прямой');
   else if(state.profile!=='foot'&&leg.walk)metaText+=' · '+(leg.allWalk?'пешком':'с пешими участками');
   const meta=document.createElement('span');meta.textContent=metaText;
   row.append(name,meta);legsEl.append(row)
  })
 }
 function requestRoute(fit=false,immediate=false){
  abortRequest();
  const serial=++state.serial;
  if(state.points.length<2){
   state.route=null;state.routeKey='';state.loading=false;state.error='';state.profileOn=false;
   clearRouteLine();if(typeof Profile!=='undefined')Profile.hide('route');updateStatus();return
  }
  state.route=null;state.routeKey='';state.loading=true;state.error='';clearRouteLine();
  if(state.profileOn&&typeof Profile!=='undefined')Profile.loading('route','route','Построение маршрута…');
  updateStatus();
  state.timer=setTimeout(()=>fetchRoute(serial,fit),immediate?0:280)
 }
 function currentRouteKey(){return state.profile+'|'+state.points.map(p=>p[0].toFixed(6)+','+p[1].toFixed(6)).join(';')}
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
  const url=prof.base+coords+'?overview=full&geometries=geojson&steps=false&alternatives=false';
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
 const MAX_WALK_GRADE=.12,TP_R=6371008.8,TP_RAD=Math.PI/180;
 const tpClamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 function tpWrapLon(x){return ((x+540)%360+360)%360-180}
 function straightWalkingLeg(pair){
  const a=[pair[0][0],pair[0][1]],b=[pair[1][0],pair[1][1]];
  const distance=lineMeters([a,b]);
  return {coordinates:[a,b],distance,duration:distance/1.4}
 }
 function tpTile(lon,lat,z){
  const n=2**z,x=((tpWrapLon(lon)+180)/360)*n;
  const latc=tpClamp(lat,-85.05112878,85.05112878),latRad=latc*TP_RAD;
  const y=(1-Math.log(Math.tan(latRad)+1/Math.cos(latRad))/Math.PI)/2*n;
  const tx=((Math.floor(x)%n)+n)%n,ty=tpClamp(Math.floor(y),0,n-1);
  return {tx,ty,fx:x-Math.floor(x),fy:y-Math.floor(y)}
 }
 function tpTilesCover(minLon,maxLon,minLat,maxLat,z){
  const n=2**z;
  const x1=Math.floor(((tpWrapLon(minLon)+180)/360)*n),x2=Math.floor(((tpWrapLon(maxLon)+180)/360)*n);
  if(x1>x2)return null;
  const yLat=lat=>{const r=tpClamp(lat,-85.05112878,85.05112878)*TP_RAD;return (1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*n};
  const y1=tpClamp(Math.floor(yLat(maxLat)),0,n-1),y2=tpClamp(Math.floor(yLat(minLat)),0,n-1);
  const keys=[];
  for(let ty=y1;ty<=y2;ty++)for(let tx=x1;tx<=x2;tx++)keys.push((((tx%n)+n)%n)+','+ty);
  return keys
 }
 async function terrainWalkingPath(pair,signal){
  const a=[pair[0][0],pair[0][1]],b=[pair[1][0],pair[1][1]];
  const straight=straightWalkingLeg([a,b]);
  const straightM=straight.distance;
  if(!(straightM>2)||typeof fetchDemTile!=='function')return {...straight,terrain:false};
  const lat0=a[1]*TP_RAD,mx=TP_R*Math.cos(lat0)*TP_RAD,my=TP_R*TP_RAD;
  const dx=tpWrapLon(b[0]-a[0])*mx,dy=(b[1]-a[1])*my,L=Math.hypot(dx,dy);
  if(!(L>0))return {...straight,terrain:false};
  const ux=dx/L,uy=dy/L,vx=-uy,vy=ux;
  const stepU=Math.max(12,Math.min(60,L/40));
  const nu=Math.max(2,Math.min(48,Math.ceil(L/stepU)));
  const su=L/nu;
  const halfN=Math.max(3,Math.min(24,Math.ceil(Math.max(140,Math.min(L*.6,3000))/su)));
  const nv=halfN*2+1,cols=nu+1,nodes=cols*nv;
  const coords=new Array(nodes);
  let minLon=Infinity,maxLon=-Infinity,minLat=Infinity,maxLat=-Infinity;
  for(let i=0;i<cols;i++)for(let j=0;j<nv;j++){
   const along=i*su,lateral=(j-halfN)*su;
   const lon=tpWrapLon(a[0]+(along*ux+lateral*vx)/mx);
   const lat=a[1]+(along*uy+lateral*vy)/my;
   if(!validPoint([lon,lat]))return {...straight,terrain:false};
   coords[i*nv+j]=[lon,lat];
   if(lon<minLon)minLon=lon;if(lon>maxLon)maxLon=lon;if(lat<minLat)minLat=lat;if(lat>maxLat)maxLat=lat
  }
  let zoom=0,tiles=[];
  for(let z=12;z>=7;z--){
   const keys=tpTilesCover(minLon,maxLon,minLat,maxLat,z);
   if(keys&&keys.length<=9){zoom=z;tiles=keys;break}
  }
  if(!zoom)return {...straight,terrain:false};
  let imgs;
  try{
   imgs=await Promise.all(tiles.map(async key=>{
    const [tx,ty]=key.split(',').map(Number);
    const img=await fetchDemTile(zoom,tx,ty,signal,'auto');
    return [key,img]
   }))
  }catch(err){
   if(err?.name==='AbortError')throw err;
   return {...straight,terrain:false}
  }
  const tileMap=new Map(imgs);
  const heightAt=(lon,lat)=>{
   const t=tpTile(lon,lat,zoom),img=tileMap.get(t.tx+','+t.ty);
   if(!img||!img.data||!img.width||!img.height)return null;
   const w=img.width,h=img.height,d=img.data,px=t.fx*w-.5,py=t.fy*h-.5;
   const x0=Math.floor(px),y0=Math.floor(py),tx=px-x0,ty=py-y0;
   const at=(ix,iy)=>{ix=((ix%w)+w)%w;iy=tpClamp(iy,0,h-1);const k=4*(iy*w+ix);return d[k]*256+d[k+1]+d[k+2]/256-32768};
   const top=at(x0,y0)*(1-tx)+at(x0+1,y0)*tx,bot=at(x0,y0+1)*(1-tx)+at(x0+1,y0+1)*tx;
   return top*(1-ty)+bot*ty
  };
  const heights=new Float64Array(nodes);
  for(let i=0;i<nodes;i++){
   const hgt=heightAt(coords[i][0],coords[i][1]);
   if(hgt===null)return {...straight,terrain:false};
   heights[i]=hgt
  }
  const start=halfN,target=nu*nv+halfN;
  let maxGridH=-Infinity;
  for(const hgt of heights)if(hgt>maxGridH)maxGridH=hgt;
  const baseH=Math.min(heights[start],heights[target]);
  const relief=Math.max(5,maxGridH-baseH);
  const heur=idx=>{const i=Math.floor(idx/nv),j=(idx%nv)-halfN;return Math.hypot((nu-i)*su,j*su)};
  const findPath=blockSteep=>{
   const g=new Float64Array(nodes);g.fill(Infinity);
   const from=new Int32Array(nodes);from.fill(-1);
   const closed=new Uint8Array(nodes);
   const heapN=[],heapF=[];
   const push=(n,f)=>{let i=heapN.length;heapN.push(n);heapF.push(f);while(i>0){const p=(i-1)>>1;if(heapF[p]<=heapF[i])break;[heapN[p],heapN[i]]=[heapN[i],heapN[p]];[heapF[p],heapF[i]]=[heapF[i],heapF[p]];i=p}};
   const pop=()=>{
    const top=heapN[0],lastN=heapN.pop(),lastF=heapF.pop();
    if(heapN.length){heapN[0]=lastN;heapF[0]=lastF;let i=0;for(;;){let l=i*2+1,r=l+1,m=i;if(l<heapN.length&&heapF[l]<heapF[m])m=l;if(r<heapN.length&&heapF[r]<heapF[m])m=r;if(m===i)break;[heapN[m],heapN[i]]=[heapN[i],heapN[m]];[heapF[m],heapF[i]]=[heapF[i],heapF[m]];i=m}}
    return top
   };
   g[start]=0;push(start,heur(start));
   while(heapN.length){
    const cur=pop();
    if(closed[cur])continue;
    closed[cur]=1;
    if(cur===target)break;
    const ci=Math.floor(cur/nv),cj=cur%nv;
    for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++){
     if(!di&&!dj)continue;
     const ni=ci+di,nj=cj+dj;
     if(ni<0||ni>nu||nj<0||nj>=nv)continue;
     const nidx=ni*nv+nj;if(closed[nidx])continue;
     const dist=su*(di&&dj?Math.SQRT2:1);
     const grade=Math.abs(heights[nidx]-heights[cur])/dist,ratio=grade/MAX_WALK_GRADE;
     if(blockSteep&&grade>MAX_WALK_GRADE*1.15)continue;
     const mult=ratio<=1?1+.7*ratio*ratio:10+20*(ratio-1)+30*(ratio-1)*(ratio-1);
     const above=Math.max(0,((heights[cur]+heights[nidx])/2-baseH)/relief);
     const valley=1+18*above+24*above*above;
     const ng=g[cur]+dist*mult*valley;
     if(ng<g[nidx]){g[nidx]=ng;from[nidx]=cur;push(nidx,ng+heur(nidx))}
    }
   }
   if(from[target]<0)return null;
   const pts=[];for(let cur=target;cur>=0;cur=from[cur]){pts.push(coords[cur]);if(cur===start)break}
   return pts.reverse()
  };
  let raw=findPath(true)||findPath(false);
  if(!raw)return {...straight,terrain:false};
  raw[0]=a;raw[raw.length-1]=b;
  const segOk=(p,q)=>{
   const dist=lineMeters([p,q]);if(dist<=Math.max(1,su*.2))return true;
   const steps=Math.max(4,Math.min(200,Math.ceil(dist/Math.max(2,su*.2))));
   let prev=heightAt(p[0],p[1]);if(prev===null)return false;
   const hp=prev,hq=heightAt(q[0],q[1]);if(hq===null)return false;
   const limit=Math.max(hp,hq)+Math.max(.5,relief*.04);
   for(let k=1;k<=steps;k++){
    const t=k/steps,lon=tpWrapLon(p[0]+tpWrapLon(q[0]-p[0])*t),lat=p[1]+(q[1]-p[1])*t;
    const hgt=heightAt(lon,lat);if(hgt===null)return false;
    if(hgt>limit)return false;
    if(Math.abs(hgt-prev)/(dist/steps)>MAX_WALK_GRADE*1.02)return false;
    prev=hgt
   }
   return true
  };
  const path=[raw[0]];
  for(let i=0;i<raw.length-1;){
   let j=raw.length-1;
   while(j>i+1&&!segOk(raw[i],raw[j]))j--;
   path.push(raw[j]);i=j
  }
  return {coordinates:path,distance:lineMeters(path),terrain:true}
 }
 async function directWalkingLeg(pair,signal){
  try{
   const path=await terrainWalkingPath(pair,signal);
   return {...path,duration:path.distance/1.4,direct:true}
  }catch(err){
   if(err?.name==='AbortError')throw err;
   const straight=straightWalkingLeg(pair);
   return {...straight,duration:straight.distance/1.4,direct:true,terrain:false}
  }
 }
 async function withFootConnectors(pair,coords,signal){
  const a=[pair[0][0],pair[0][1]],b=[pair[1][0],pair[1][1]];
  const clean=[];
  for(const p of coords||[]){
   if(!validPoint(p))continue;
   const q=[Number(p[0]),Number(p[1])],last=clean.at(-1);
   if(!last||Math.abs(last[0]-q[0])>1e-9||Math.abs(last[1]-q[1])>1e-9)clean.push(q)
  }
  if(clean.length<2)return {coordinates:[a,b],extraMeters:lineMeters([a,b])};
  const out=[];let extra=0;
  const appendPath=path=>{
   for(const p of path){const last=out.at(-1);if(!last||Math.abs(last[0]-p[0])>1e-9||Math.abs(last[1]-p[1])>1e-9)out.push(p)}
  };
  if(lineMeters([a,clean[0]])>.5){const pre=await terrainWalkingPath([a,clean[0]],signal);appendPath(pre.coordinates);extra+=pre.distance}
  appendPath(clean);
  if(lineMeters([out.at(-1),b])>.5){const post=await terrainWalkingPath([out.at(-1),b],signal);appendPath(post.coordinates);extra+=post.distance}
  return {coordinates:out,extraMeters:extra}
 }
 function directRouteResult(points,fallback){
  const segments=[],legs=[];let distance=0,duration=0;
  for(let i=1;i<points.length;i++){
   const d=straightWalkingLeg([points[i-1],points[i]]);
   pushRouteSegment(segments,d.coordinates,true);
   legs.push({distance:d.distance,duration:d.duration,walk:true,allWalk:true,direct:true,fallback:!!fallback});
   distance+=d.distance;duration+=d.duration
  }
  return {coordinates:mergeRouteSegments(segments),distance,duration,legs,segments,fallback:!!fallback,direct:true}
 }
 async function fetchWalkingLeg(pair,signal){
  try{
   const r=await fetchOsrm(PROFILES.foot,pair,signal);
   const conn=await withFootConnectors(pair,r.coordinates,signal);
   const extra=conn.extraMeters;
   return {coordinates:conn.coordinates,distance:r.distance+extra,duration:r.duration+extra/1.4,legs:r.legs,direct:false}
  }catch(err){
   if(err?.name==='AbortError')throw err;
   return directWalkingLeg(pair,signal)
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
 async function fetchOffroadProfile(signal){
  const pts=state.points,segments=[],legs=[];let distance=0,duration=0;
  for(let i=1;i<pts.length;i++){
   const path=await terrainWalkingPath([pts[i-1],pts[i]],signal);
   const dist=path.distance,dur=dist/1.4;
   pushRouteSegment(segments,path.coordinates,true);
   legs.push({distance:dist,duration:dur,walk:true,allWalk:true,direct:true,offroad:true});
   distance+=dist;duration+=dur
  }
  const coordinates=mergeRouteSegments(segments);
  if(coordinates.length<2)throw Error('bad');
  return {coordinates,distance,duration,legs,segments,fallback:false,direct:true,offroad:true}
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
 function reusable(result){return !!result&&!result.fallback&&!result.direct}
 function cacheRoute(key,result){
  if(!reusable(result))return;
  routeCache.set(key,result);
  let count=0;
  for(const entry of routeCache.values())count+=entry.coordinates.length;
  while(routeCache.size>40||count>400000){
   const oldest=routeCache.keys().next().value;
   count-=routeCache.get(oldest).coordinates.length;routeCache.delete(oldest)
  }
 }
 async function fetchRoute(serial,fit){
  state.timer=0;
  if(serial!==state.serial||!state.open)return;
  const cacheKey=currentRouteKey();
  const applyResult=result=>{
   state.route={geometry:{type:'LineString',coordinates:result.coordinates},segments:result.segments,distance:result.distance,duration:result.duration,legs:result.legs,profile:state.profile,fallback:!!result.fallback,direct:!!result.direct,offroad:!!result.offroad};
   state.routeKey=cacheKey;state.loading=false;state.error='';
   drawRoute();
   if(fit)fitRoute();
   if(state.profileOn&&typeof Profile!=='undefined'){
    const payload={title:'Маршрут',coords:state.route.geometry.coordinates,kind:'route'};
    if(!Profile.update('route','route',payload))Profile.open('route','route',payload)
   }
   updateStatus();
   if(typeof logEvent==='function')logEvent('info','map','Маршрут построен',{profile:state.profile,points:state.points.length,distance:Math.round(result.distance),duration:Math.round(result.duration),fallback:!!result.fallback,direct:!!result.direct})
  };
  const cached=routeCache.get(cacheKey);
  if(cached){
   routeCache.delete(cacheKey);routeCache.set(cacheKey,cached);
   applyResult(cached);return
  }
  const ctrl=new AbortController();state.controller=ctrl;
  let timedOut=false;
  const timeout=setTimeout(()=>{timedOut=true;ctrl.abort()},30000);
  try{
   const prof=profile();let result;
   try{
    result=prof.type==='transit'?await fetchTransit(ctrl.signal):prof.type==='offroad'?await fetchOffroadProfile(ctrl.signal):await fetchOsrmProfile(prof,ctrl.signal)
   }catch(err){
    if(serial!==state.serial||!state.open)return;
    if(timedOut&&err?.name==='AbortError')result=directRouteResult(state.points,state.profile!=='foot'&&state.profile!=='offroad');
    else throw err
   }
   if(serial!==state.serial||!state.open)return;
   if(result.coordinates.length>200000)throw Error('bad');
   cacheRoute(cacheKey,result);
   applyResult(result)
  }catch(err){
   if(serial!==state.serial||!state.open)return;
   state.loading=false;state.route=null;state.routeKey='';state.profileOn=false;clearRouteLine();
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
  let lon=coords[0][0];
  for(const [rawLon,lat] of coords){
   lon+=tpWrapLon(rawLon-lon);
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
  if(state.points.length<2){state.points.push(p);state.ids.push(nextPointId())}
  else{const idx=state.points.length-1;state.points.splice(idx,0,p);state.ids.splice(idx,0,nextPointId())}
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
  const points=state.points.slice(),ids=state.ids.slice();
  [points[i],points[j]]=[points[j],points[i]];
  [ids[i],ids[j]]=[ids[j],ids[i]];
  state.points=points;state.ids=ids;state.error='';state.adding=false;hidePreview();
  renderMarkers();renderWaypoints();requestRoute(false);updateStatus();updateCursor()
 }
 function removePoint(i){
  if(i<0||i>=state.points.length)return;
  pushUndo();
  state.points.splice(i,1);state.ids.splice(i,1);state.error='';state.adding=false;hidePreview();
  renderMarkers();renderWaypoints();requestRoute(false);updateStatus();updateCursor()
 }
 function clearPoints(){
  if(!state.points.length&&!state.route&&!state.error&&!state.adding)return;
  if(state.points.length)pushUndo();
  abortRequest();state.serial++;
  state.points=[];state.ids=[];state.route=null;state.loading=false;state.error='';state.adding=false;state.profileOn=false;
  if(typeof Profile!=='undefined')Profile.hide('route');
  hidePreview();removeMarkers();renderWaypoints();clearRouteLine();updateStatus();updateCursor()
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
  state.open=true;state.error='';state.adding=false;state.lastHover=null;resetHistory();state.ids=[];state.points=[];
  panel.hidden=false;
  trigger.classList.add('on');trigger.setAttribute('aria-pressed','true');
  hidePreview();updateCursor();
  renderMarkers();renderWaypoints();drawRoute();updateStatus();
  return true
 }
 function close(){
  if(!state.open)return;
  state.open=false;abortRequest();state.serial++;
  state.points=[];state.ids=[];state.route=null;state.loading=false;state.error='';state.adding=false;state.profileOn=false;resetHistory();
  if(typeof Profile!=='undefined')Profile.hide('route');
  hidePreview();removeMarkers();renderWaypoints();clearRouteLine();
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
  const r={...item('path',clean,nextRouteName()),color:state.color||'#2563eb',opacity:state.opacity,divisions:true};
  const keepProfile=state.profileOn;
  try{
   if(await completeDraft(r)){
    notify('Маршрут сохранён в «Мои объекты»');close();
    if(keepProfile&&typeof Profile!=='undefined'&&editId)Profile.open('editor',String(editId),{title:r.name,coords:r.pts,kind:'path'})
   }
  }catch(err){notify(err.message)}
 }
 function applyRoute(){
  if(!state.open)return false;
  if(state.points.length<2){notify('Укажите минимум две точки маршрута');return false}
  const key=currentRouteKey();
  if(reusable(state.route)&&state.routeKey===key&&!state.loading){
   fitRoute();notify('Маршрут применён');return true
  }
  requestRoute(true,true);notify('Строим маршрут…');return true
 }
 function setupMap(){
  if(!map.getSource('route'))map.addSource('route',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  const before=map.getLayer('editor-scene')?'editor-scene':undefined;
  if(map.getLayer('route-halo-walk'))map.removeLayer('route-halo-walk');
  if(!map.getLayer('route-halo'))map.addLayer({
   id:'route-halo',type:'line',source:'route',filter:['!=',['get','walk'],true],layout:{'line-cap':'round','line-join':'round'},
   paint:{'line-color':'#eef1ec','line-opacity':.9,'line-width':['interpolate',['linear'],['zoom'],5,6,14,11]}
  },before);
  if(!map.getLayer('route-line'))map.addLayer({
   id:'route-line',type:'line',source:'route',filter:['!=',['get','walk'],true],layout:{'line-cap':'round','line-join':'round'},
   paint:{'line-color':'#1857c4','line-opacity':1,'line-width':['interpolate',['linear'],['zoom'],5,3.5,14,6.5]}
  },before);
  if(!map.getLayer('route-line-walk'))map.addLayer({
   id:'route-line-walk',type:'line',source:'route',filter:['==',['get','walk'],true],layout:{'line-cap':'butt','line-join':'bevel'},
   paint:{'line-color':'#1857c4','line-opacity':1,'line-width':['interpolate',['linear'],['zoom'],5,3.5,14,6.5],'line-dasharray':[1.4,1.6]}
  },before);
  state.layerReady=true;syncStyle();
  map.on('moveend',renderRouteLabels);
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
 $('routeApply').onclick=applyRoute;
 $('routeSave').onclick=saveRoute;
 const colorBtn=$('routeColor');
 if(colorBtn){
  colorBtn.onclick=()=>{
   if(typeof Palette==='undefined')return;
   Palette.color(colorBtn,{color:routeColor(),opacity:state.previewOpacity??state.opacity},{
    preview:draft=>{
     if(draft){state.previewColor=draft.color;state.previewOpacity=draft.opacity}
     else{state.previewColor=null;state.previewOpacity=null}
     syncStyle()
    },
    apply:async draft=>{
     state.color=draft.color;state.opacity=draft.opacity;state.previewColor=null;state.previewOpacity=null;
     try{localStorage.setItem('geo.routeColor',state.color);localStorage.setItem('geo.routeOpacity',String(state.opacity))}catch{}
     syncStyle();return true
    }
   })
  }
 }
 updateColorButton();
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
 map.on('style.load',()=>{if(state.layerReady)drawRoute()});
 if(typeof MutationObserver!=='undefined')new MutationObserver(syncStyle).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
 function attribution(){
  if(!state.open||!state.route||state.route.offroad)return '';
  return '© OpenStreetMap contributors · '+(state.profile==='transit'?'Transitous / MOTIS':'OSRM / FOSSGIS')
 }
 return {open,close,addPoint,attribution,active:()=>state.open,save:saveRoute,undo,redo}
})();
