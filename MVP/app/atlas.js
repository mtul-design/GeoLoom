const $=id=>document.getElementById(id);
let fail=false;
window.onerror=m=>{fail=true;$('status').hidden=false;$('status').classList.add('error');$('status').textContent='[×] '+m};
const attribution='Made with Natural Earth', geoNamesAttribution='<a href="https://www.geonames.org/">GeoNames</a> · CC BY 4.0', exportAllowed=true;
const overviewAttribution='<a href="https://maps.eox.at/">EOX::Maps</a> · EOxCloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016) · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>';
const sources={overview:{type:'raster',tiles:[new URL('data/sentinel/',location.href).href+'{z}/{x}/{y}.jpg'],
 tileSize:256,maxzoom:6,attribution:overviewAttribution}};
const neLayers=['land','lakes','borders','rivers','cities'], neFiles={cities:'places'};
for(const id of neLayers){
 sources[id]={type:'geojson',data:{type:'FeatureCollection',features:[]},maxzoom:8,tolerance:.55,attribution:id==='cities'?geoNamesAttribution:attribution};
}
let citiesData={features:[]};
const neJobs={};
function neIdle(){
 return new Promise(resolve=>{
  if(!map.isMoving()){resolve();return}
  map.once('idle',resolve)
 })
}
function loadNaturalEarth(id){
 if(neJobs[id])return neJobs[id];
 const job=(async()=>{
  await neIdle();
  const url=new URL('data/'+(neFiles[id]||id)+'.json',location.href).href;
  // Only place search needs a JS copy. Let MapLibre workers fetch and
  // index the other collections without cloning them through the UI.
  if(id!=='cities'&&location.protocol!=='file:')return map.getSource(id).setData(url,true);
  const res=await fetch(url);
  if(!res.ok)throw Error('Данные '+id+' HTTP '+res.status);
  const text=await res.text();
  await neIdle();
  const data=JSON.parse(text);
  if(id==='cities'){citiesData=data;if($('search').value.trim().length>=2)$('search').oninput()}
  const source=map.getSource(id);
  if(source)source.setData(data);
  return data
 })();
 job.catch(error=>{delete neJobs[id];console.warn(error.message);if(typeof logIssue==='function')logIssue('data','Данные '+id+': '+error.message,error,{source:id})});
 neJobs[id]=job;
 return job
}
let neStarted=false;
function loadVisibleWater(){
 const z=map.getZoom();
 if(!neStarted||z<2||(z>=10&&preferences.base==='satellite'))return;
 for(const id of ['lakes','rivers'])loadNaturalEarth(id).catch(()=>{})
}
function startNaturalEarth(){
 if(neStarted)return;neStarted=true;
 (async()=>{
  for(const id of ['cities','borders']){
   try{await loadNaturalEarth(id)}catch{}
  }
  loadVisibleWater();
  const base=typeof preferences!=='undefined'?preferences.base:'satellite';
  if(base!=='satellite')loadNaturalEarth('land').catch(()=>{})
 })()
}
const layers=[
 {id:'sea',type:'background',paint:{'background-color':'#28556f'}},
 {id:'land',type:'fill',source:'land',paint:{'fill-color':'#dce4cb'}},
 {id:'overview',type:'raster',source:'overview',layout:{visibility:'none'},paint:{'raster-fade-duration':0}},
 {id:'lakes',type:'fill',source:'lakes',minzoom:2,paint:{'fill-color':'#4486ab'}},
 {id:'rivers',type:'line',source:'rivers',minzoom:2,paint:{'line-color':'#2876ab','line-width':['interpolate',['linear'],['zoom'],2,.3,7,1.6]}},
 {id:'borders',type:'line',source:'borders',paint:{'line-color':'#493b45','line-opacity':.6,'line-width':.85,'line-dasharray':[4,2]}},
 {id:'cities',type:'symbol',source:'cities',minzoom:1.5,filter:['step',['zoom'],['<=',['get','rank'],0],2,['<=',['get','rank'],1],3,['<=',['get','rank'],3],5,['<=',['get','rank'],5],7,['<=',['get','rank'],7],9,true],layout:{'symbol-sort-key':['get','rank'],'text-field':['get','title'],'text-font':['Arial Regular'],'text-size':12,'text-padding':10},paint:{'text-color':['match',['get','kind'],'water','#1f5f8f','relief','#6f5a45','land','#3f6b4a','#152b36'],'text-halo-color':'#f1f3e7','text-halo-width':1.5}}
];
const home={center:[36,37],zoom:Math.max(-1,Math.log2(Math.min(innerHeight,innerWidth)/206)),bearing:0,pitch:0};
// MapLibre's 'globe' preset blends into Mercator at z11–12. Keep its
// globe camera helper and spherical transform throughout the zoom range.
const globeProjection=['interpolate',['linear'],['zoom'],0,'vertical-perspective',24,'vertical-perspective'];
const map=new maplibregl.Map({container:'map',style:{version:8,projection:{type:globeProjection},sources,layers},...initialCamera(home),minZoom:-1.6,maxZoom:16,maxPitch:85,cancelPendingTileRequestsWhileZooming:true,centerClampedToGround:false,localFontFamily:'IBM Plex Sans',attributionControl:false,renderWorldCopies:false});
// The map can finish before the parser reaches imagery.js.
const mapReady=map.once('load');
const scaleBar=new maplibregl.ScaleControl({unit:options.units});
map.addControl(new maplibregl.AttributionControl({compact:false})).addControl(scaleBar,'bottom-left');
const bottomLeft=map.getContainer().querySelector('.maplibregl-ctrl-bottom-left');
if(bottomLeft)bottomLeft.prepend(document.querySelector('footer'));
map.on('error',e=>{
 if(typeof handleTerrainError==='function'&&handleTerrainError(e))return;
 if(typeof handleTileError==='function'&&handleTileError(e))return;
 if(typeof logMapError==='function')logMapError(e);
 window.onerror(e.error?.message||'Ошибка карты')
});
function show(ids,b){for(const id of ids)map.setLayoutProperty(id,'visibility',b?'visible':'none')}
$('world').onclick=()=>map.flyTo({...home,duration:1300});
function goDon(){map.flyTo({center:[40.2,50.7],zoom:5.35,duration:1450,pitch:0,bearing:0})}
$('plus').onclick=()=>map.zoomIn();$('minus').onclick=()=>map.zoomOut();$('north').onclick=()=>map.resetNorthPitch();
function format(p){if(options.notation==='dms')return sexagesimal(p);return p[1].toFixed(4)+'°, '+p[0].toFixed(4)+'°'}
function fmtAlt(m){
 if(!Number.isFinite(m))return '—';
 if(Math.abs(m)>=10000)return (m/1000).toLocaleString('ru-RU',{maximumFractionDigits:1})+' км';
 return Math.round(m).toLocaleString('ru-RU')+' м'
}
function updateCoords(ll,cursor=false){
 clearTimeout(cursorTimer);cursorSerial++;

 if(!ll){$('coords').textContent='—';$('elevation').textContent='высота —';return}
 const p=ll.wrap?ll.wrap():new maplibregl.LngLat(ll[0],ll[1]);
 $('coords').textContent=format(p.toArray());
 const h=map.terrain?map.queryTerrainElevation(p):null;
 if(cursor&&!(h>0)&&sampleCursorHeight(p,cursorSerial))return;
 $('elevation').textContent='высота '+(Number.isFinite(h)?Math.round(h).toLocaleString('ru-RU')+' м':'—')
}
function cameraAltitude(){
 const t=map.transform,built=t.getCameraAltitude?.();
 if(Number.isFinite(built))return built;
 const cp=t._verticalPerspectiveTransform?.cameraPosition;
 if(cp){const mag=Math.hypot(cp[0],cp[1],cp[2]);if(Number.isFinite(mag))return (mag-1)*6371008.8}
 return null
}
let cursorTimer=0,cursorSerial=0,coordFrame=0,cursorPoint;
function cursorLocation(p){
 const t=map.transform;
 if(!t.isPointOnMapSurface(p))return null;
 if(map.terrain){
  const ll=t.screenPointToLocation(p);
  return ll&&ll.wrap?ll.wrap():ll
 }
 const ll=map.unproject(p);
 return ll&&map.project(ll).dist(p)<2?ll:null
}
function refreshCursor(){
 if(!cursorPoint||coordFrame||map.isMoving()||orbit)return;
 coordFrame=requestAnimationFrame(()=>{
  coordFrame=0;
  if(cursorPoint&&!map.isMoving()&&!orbit)updateCoords(cursorLocation(cursorPoint),true)
 })
}
map.on('mousemove',e=>{cursorPoint=e.point;refreshCursor()});
map.on('mouseout',()=>{cursorPoint=null;updateCoords(null)});
map.on('movestart',()=>{clearTimeout(cursorTimer);cursorSerial++});
map.on('moveend',refreshCursor);
map.on('zoomend',loadVisibleWater);
function level(){
 $('level').textContent='z '+map.getZoom().toFixed(1);
 const ca=cameraAltitude();
 $('cameraAlt').textContent='камера '+fmtAlt(ca);
 $('cameraAlt').title='Высота камеры над уровнем моря'+(Number.isFinite(ca)?': '+Math.round(ca).toLocaleString('ru-RU')+' м':'');
 if(!fail)$('status').hidden=true
}
map.on('idle',level);map.on('moveend',level);
$('search').oninput=()=>{
 const q=$('search').value.toLowerCase().trim(),box=$('hits');box.replaceChildren();if(q.length<2)return;
 const add=(name,center)=>{const b=document.createElement('button');b.textContent=name;b.onclick=()=>{toggleLibrary(false);map.flyTo({center,zoom:7});box.replaceChildren();$('search').value=name};box.append(b)};
 const pair=q.split(/[,; ]+/).map(Number);
 if(pair.length===2&&Math.abs(pair[0])<=90&&Math.abs(pair[1])<=180)add(format([...pair].reverse()),pair.reverse());
 if('дон'.startsWith(q)){add('Дон · река',[40.2,50.7]);box.lastChild.onclick=()=>{goDon();box.replaceChildren();$('search').value='Дон'}}
 for(const f of citiesData.features.filter(f=>f.properties.title.toLowerCase().includes(q)).slice(0,5))add(f.properties.title,f.geometry.coordinates);
 if(!box.children.length)box.textContent='Нет совпадений в обзорном атласе'
};
$('search').onkeydown=e=>{if(e.key==='Enter')$('find').click()};
