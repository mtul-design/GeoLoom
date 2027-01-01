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
  if(map.style?._loaded&&!map.isMoving()){resolve();return}
  map.once('idle',resolve)
 })
}
function loadNaturalEarth(id){
 if(neJobs[id])return neJobs[id];
 const job=(async()=>{
  await neIdle();
  const url=new URL('data/'+(neFiles[id]||id)+'.json',location.href).href;
  // The local WebView origin lets the map worker read the original GeoJSON
  // independently of the search index. Keep only the URL in the map style.
  const localWorker=location.protocol!=='file:';
  if(localWorker)return map.getSource(id).setData(url,true);
  const res=await fetch(url);
  if(!res.ok)throw Error('Данные '+id+' HTTP '+res.status);
  let data;
  if(id==='cities'){
   data=await indexPlaces(res);
   if($('search').value.trim().length>=2)$('search').oninput();

   await neIdle()
  }else{
   const text=await res.text();
   await neIdle();
   data=JSON.parse(text)
  }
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
// Built-in layer hierarchy: a higher number paints above a lower one.
const LAYER_PRIORITY={
 base:1, oceanSurface:2, night:6, worldcover:7, openRaster:7.5, sunlight:8, weather:9,
 contours:10, water:11, borders:12, osmOverlay:13, osmLabels:14, cities:15, openAirports:15.2, openQuakes:15.4, atmosphere:16
};
const builtInLayerPriority={
 sea:LAYER_PRIORITY.base, land:LAYER_PRIORITY.base, overview:LAYER_PRIORITY.base,
 hdBase:LAYER_PRIORITY.base, hdMid:LAYER_PRIORITY.base, satellite:LAYER_PRIORITY.base, hd:LAYER_PRIORITY.base,
 // Keep the temporary print raster above the base and below all overlays
 // when LayerStack.sync or normalizeDrapeOrder reorders the live map.
 'geoloom-export-detail':(LAYER_PRIORITY.base+LAYER_PRIORITY.oceanSurface)/2,
 'water-surface':LAYER_PRIORITY.oceanSurface,
 night:LAYER_PRIORITY.night, worldcover:LAYER_PRIORITY.worldcover, sunlight:LAYER_PRIORITY.sunlight,
 contours:LAYER_PRIORITY.contours, lakes:LAYER_PRIORITY.water, rivers:LAYER_PRIORITY.water,
 borders:LAYER_PRIORITY.borders, cities:LAYER_PRIORITY.cities, 'air-volume':LAYER_PRIORITY.atmosphere
};
const layerPriorityOverrides=new Map();
function setLayerPriority(id,priority){layerPriorityOverrides.set(id,priority)}
function forgetLayerPriority(id){layerPriorityOverrides.delete(id)}
// The list runs bottom to top. Keep hidden entries in their slots so re-enabling
// a layer restores its position. Only visible entries receive consecutive numbers.
const LayerStack = (() => {
 const owner = new Map([
  ['cities','city'],['borders','line'],['lakes','water'],['rivers','water'],
  ['open-airports','ourairports'],['open-quakes','usgs-quakes']
 ]);
 const custom = new Map();
 let ranks = new Map();
 function key(id) {
  if (custom.has(id)) return custom.get(id);
  if (id.startsWith('ecmwf-')) return id.slice(6);
  if (id.startsWith('osm-')) {
   const priority = layerPriorityOverrides.get(id);
   if (priority === LAYER_PRIORITY.base) return null;
   return priority === LAYER_PRIORITY.water ? 'water' : 'osmOverlay';
  }
  return owner.get(id) || id;
 }
 function priority(id) {
  const rank = ranks.get(key(id));
  if (rank == null) return undefined;
  // Preserve the internal OSM order and keep editor handles above the stack.
  const part = layerPriorityOverrides.get(id) === LAYER_PRIORITY.osmLabels ? .5 : 0;
  return 3 + (rank + part) * 12 / ranks.size;
 }
 function ordered(layers, saved) {
  const available = new Map(layers.map(l => [l.id,l]));
  const result = [];
  if (Array.isArray(saved)) for (const id of saved) {
   if (available.has(id)) { result.push(available.get(id)); available.delete(id); }
  }
  return result.concat([...available.values()]);
 }
 function insert(layers, id, number) {
  const visible = layers.filter(l => l.on).map(l => l.id);
  const from = visible.indexOf(id);
  if (from < 0 || !Number.isInteger(number) || number < 2 || number > visible.length + 1) return null;
  visible.splice(number - 2,0,...visible.splice(from,1));
  let i = 0;
  return layers.map(l => l.on ? visible[i++] : l.id);
 }
 function sync(layers) {
  ranks = new Map(layers.map((l,i) => [l.id,i]));
  if (!map.style || !map.getLayer('land')) return;
  const ids = map.getLayersOrder();
  // Stable sort preserves multi-part features, base tile fades and editor UI.
  const wanted = ids.slice().sort((a,b) => layerPriority(a) - layerPriority(b));
  for (let i=0;i<wanted.length;i++) {
   if (wanted[i] === ids[i]) continue;
   map.moveLayer(wanted[i],ids[i]);
   ids.splice(i,0,...ids.splice(ids.indexOf(wanted[i]),1));
  }
 }
 return {ordered,insert,priority,sync,custom};
})();

function layerPriority(id){
 const rank=LayerStack.priority(id);
 if(rank!==undefined)return rank;
 const explicit=layerPriorityOverrides.get(id);
 if(explicit!==undefined)return explicit;
 if(Object.hasOwn(builtInLayerPriority,id))return builtInLayerPriority[id];
 if(id==='open-airports')return LAYER_PRIORITY.openAirports;
 if(id==='open-quakes')return LAYER_PRIORITY.openQuakes;
 if(typeof paperLayers!=='undefined'&&paperLayers.includes(id))return LAYER_PRIORITY.openRaster;
 if(id.startsWith('ecmwf-'))return LAYER_PRIORITY.weather;
 return Infinity
}
function layerBefore(id){
 const priority=layerPriority(id);
 for(const other of map.getLayersOrder())if(other!==id&&layerPriority(other)>priority)return other
}
function orderLayer(id){
 const priority=layerPriority(id);
 if(priority===Infinity||!map.getLayer(id))return;
 const order=map.getLayersOrder(),index=order.indexOf(id);
 let lastLower=-1,firstHigher=-1;
 for(let i=0;i<order.length;i++){
  const p=layerPriority(order[i]);
  if(p<priority)lastLower=i;
  else if(p>priority&&firstHigher<0)firstHigher=i
 }
 if(index>lastLower&&(firstHigher<0||index<firstHigher))return;
 map.moveLayer(id,firstHigher<0?undefined:order[firstHigher])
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
const map=new maplibregl.Map({container:'map',style:{version:8,projection:{type:globeProjection},sources,layers},...initialCamera(home),minZoom:-1.6,maxZoom:19,maxPitch:85,cancelPendingTileRequestsWhileZooming:true,centerClampedToGround:false,localFontFamily:'IBM Plex Sans',attributionControl:false,renderWorldCopies:false});
// MapLibre renders contiguous runs of ground layers (fill/line/raster/background/
// hillshade) into one terrain texture per run. Every non-ground layer between
// them adds another full terrain texture and mesh pass, so keep all ground
// layers together below symbols and custom layers.
const DRAPE_TYPES=new Set(['background','fill','line','raster','hillshade','color-relief']);
const rawAddLayer=map.addLayer.bind(map),rawRemoveLayer=map.removeLayer.bind(map),rawMoveLayer=map.moveLayer.bind(map);
let drapeOrderFrame=0,drapeOrderBusy=false;
function isDrapeLayer(id){const layer=map.getLayer(id);return !!layer&&DRAPE_TYPES.has(layer.type)}
function normalizeDrapeOrder(){
 if(drapeOrderBusy||!map.style)return;
 drapeOrderBusy=true;
 try{
  const order=map.getLayersOrder();
  const ground=[],above=[];
  for(const id of order)(isDrapeLayer(id)?ground:above).push(id);
  const rank=(a,b)=>{
   const pa=layerPriority(a),pb=layerPriority(b);
   return pa===pb?0:pa===Infinity?1:pb===Infinity?-1:pa-pb
  };
  const desired=[...ground.sort(rank),...above.sort(rank)];
  if(order.every((id,i)=>id===desired[i]))return;
  // Appending layers to the top in desired order produces exactly that order.
  for(const id of desired)rawMoveLayer(id);
 }finally{drapeOrderBusy=false}
}
function scheduleDrapeOrder(){
 if(drapeOrderFrame||drapeOrderBusy)return;
 drapeOrderFrame=requestAnimationFrame(()=>{drapeOrderFrame=0;normalizeDrapeOrder()})
}
map.addLayer=function(...args){const result=rawAddLayer(...args);scheduleDrapeOrder();return result};
map.removeLayer=function(...args){const result=rawRemoveLayer(...args);scheduleDrapeOrder();return result};
map.moveLayer=function(...args){const result=rawMoveLayer(...args);if(!drapeOrderBusy)scheduleDrapeOrder();return result};
// MapLibre serializes sources and ordinary layers only. Detach terrain
// before serialization, so its replacement uses the preset from the start.
let recoveryTimer,atlasInitialized=false;
const trackResize=map._trackResize;
const recovery=document.createElement('div'),message=document.createTextNode('');
recovery.setAttribute('role','alert');
recovery.id='mapRecovery';
const retry=document.createElement('button');
retry.textContent='Перезагрузить';
retry.onclick=()=>{
 if(confirm('Перезагрузить карту? Несохранённые изменения могут быть потеряны.'))location.reload()
};
recovery.append(message,retry);
map.getContainer().after(recovery);
function recoveryState(state,text=''){
 recovery.dataset.state=state;
 recovery.hidden=state==='ready'||state==='restored';
 message.data=text;
 retry.hidden=state!=='failed';
 clearTimeout(recoveryTimer);
 if(!recovery.hidden&&retry.hidden)recoveryTimer=setTimeout(()=>{
  recoveryState('failed','Карта не восстановлена. Можно подождать или перезагрузить карту. ')
 },state==='lost'?8000:15000)
}
recoveryState('ready');
map.getCanvas().addEventListener('webglcontextlost',()=>{
 if(!map.style?._loaded)return;
 map.stop();
 if(map.terrain)map.setTerrain(null)
},true);
map.on('webglcontextlost',()=>{
 recoveryState('lost','Потеряно соединение с видеодрайвером…');
 // A resize against a lost context makes 5.15 clamp all future frames
 // to the empty drawing buffer. MapLibre resizes once on restoration.
 map._trackResize=false;
 map.getContainer().inert=true;
 clearTimeout(cursorTimer);cursorSerial++;
 cancelAnimationFrame(coordFrame);coordFrame=0;
 map.off('render',verifyRecovery)
});
map.on('webglcontextrestored',()=>{
 map._trackResize=trackResize;
 recoveryState('restoring','Восстановление карты…')
});
map.on('style.load',()=>{
 if(recovery.hidden)return;
 try{
  if(atlasInitialized){
   restoreTerrain();
   restoreImagery();
   addWaterLayer();addAirLayer();GeoScene.setup();
   applyGraphics();applyLayers();normalizeDrapeOrder();
   if(contourActive)scheduleContours(0)
  }
  recoveryState('verifying','Проверка карты и рельефа…');
  map.getContainer().inert=false;
  map.on('render',verifyRecovery);
  map.triggerRepaint()
 }catch(error){
  recoveryState('failed','Не удалось восстановить сцену. ');
  window.onerror(error.message)
 }
});
function verifyRecovery(){
 if(!atlasInitialized||!map.style?._loaded||document.hidden||!map.getCanvas().height)return;
 const ids=['water-surface','air-volume','editor-scene'];
 const order=map.getLayersOrder();
 if(ids.some((id,i)=>map.getLayer(id)?.type!=='custom'||i&&order.indexOf(id)<order.indexOf(ids[i-1])))return;
 if(!map.getLayer('points')||!map.getSource('draw')||!map.isSourceLoaded('draw'))return;
 const base=desiredSatellite();
 if(base&&(!map.getLayer(base)||!map.getSource(base)?.calculateTileZoom||
    !map.style.tileManagers[base].getRenderableIds().length))return;
 if(preferences.terrain&&map.getZoom()>=minTerrainZoom){
  const source=map.getSource('heightmap'),terrain=map.terrain;
  if(!source?.calculateTileZoom||source.geoLoomRttSize!==terrainTextureSize()||
     terrain?.meshSize!==graphicsPreset().terrainMesh||
     terrain.qualityFactor*terrain.tileManager.tileSize!==terrainTextureSize()||
     preferences.space!==false&&!map.getLayer('sunlight')||
     !demReady||GeoScene.elevation(map.getCenter().toArray())===null)return
 }
 map.off('render',verifyRecovery);
 recoveryState('restored')
}
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&!recovery.hidden&&map.style?._loaded)map.triggerRepaint()
});
// The map can finish before the parser reaches imagery.js.
const mapReady=map.once('load');
if(window.chrome?.webview){
 // Report the renderer of the actual map after it has drawn a frame.
 const reportMapRenderer=()=>{
  const gl=map.getCanvas().getContext('webgl2');
  if(!gl||gl.isContextLost())return;
  const debug=gl.getExtension('WEBGL_debug_renderer_info');
  const renderer=gl.getParameter(debug?debug.UNMASKED_RENDERER_WEBGL:gl.RENDERER);
  window.chrome.webview.postMessage({type:'mapRenderer',renderer})
 };
 map.once('render',reportMapRenderer);
 map.on('webglcontextrestored',()=>map.once('render',reportMapRenderer))
}
const scaleBar=new maplibregl.ScaleControl({unit:options.units});
// MapLibre 5.15 measures the scale with two synchronous terrain pixel reads.
// Defer those reads until the final frame, when projection and depth are valid.
const updateScale=scaleBar._onMove;
let scalePending=false,scaleTimer=0;
scaleBar._onMove=()=>{
 if(!map.terrain&&map.style)updateScale();
 else scalePending=true
};
function scheduleScale(){
 if(scaleTimer)return;
 scaleTimer=setTimeout(()=>{
  scaleTimer=0;
  if(!scalePending||map.isMoving()||!map.style||!map.painter?.style)return;
  scalePending=false;
  updateScale()
 },180)
}
map.on('webglcontextrestored',()=>{scalePending=true});
map.on('render',()=>{
 if(!scalePending||map.isMoving()||!map.style||!map.painter?.style)return;
 scheduleScale()
});
const mapCredits=new maplibregl.AttributionControl({compact:false});
map.addControl(mapCredits).addControl(scaleBar,'bottom-left');
const bottomLeft=map.getContainer().querySelector('.maplibregl-ctrl-bottom-left');
if(bottomLeft)bottomLeft.append(document.querySelector('footer'));
map.on('error',e=>{
 if(typeof handleTerrainError==='function'&&handleTerrainError(e))return;
 if(typeof handleTileError==='function'&&handleTileError(e))return;
 if(typeof logMapError==='function')logMapError(e);
 window.onerror(e.error?.message||'Ошибка карты')
});
function show(ids,b){for(const id of ids)map.setLayoutProperty(id,'visibility',b?'visible':'none')}
$('world').onclick=()=>map.flyTo({...home,duration:1300});
const placeKey=s=>s.toLowerCase().replaceAll('ё','е').replace(/[\s.\-‐‑–—'’]+/gu,'');
let placeNames=[],placeAliases=[];
let nameLengths=new Map(),placePairs=new Map();
function* placeBatches(bytes){
 // prepare_places.py emits compact, sorted Point features. Cut only at a
 // feature boundary (quotes in titles are escaped), even across UTF-8 reads.
 const decoder=new TextDecoder('utf-8',{fatal:true});
 const header='{"type":"FeatureCollection","features":[',chunk=64*1024;
 let pending='';
 for(let offset=0;offset<bytes.length;offset+=chunk){
  const more=offset+chunk<bytes.length;
  pending+=decoder.decode(bytes.subarray(offset,offset+chunk),{stream:more});
  const end=more?pending.lastIndexOf(',{"type":"Feature",'):pending.length;
  if(end<0)throw new SyntaxError('Некорректный формат каталога мест');
  const batch=JSON.parse(pending.slice(0,end)+(more?']}':''));
  if(more)pending=header+pending.slice(end+1);
  if(batch.type!=='FeatureCollection'||!Array.isArray(batch.features))throw new SyntaxError('Некорректный формат каталога мест');
  yield batch.features
 }
}
async function indexPlaces(response){
 const bytes=new Uint8Array(await response.arrayBuffer());
 const features=[],names=[],aliases=[],lengths=new Map(),pairs=new Map();
 let deadline=performance.now()+4;
 for(const batch of placeBatches(bytes)){
  for(const feature of batch){
   const i=features.length;
   features.push(feature);
   const title=feature.properties.title,short=title.replace(/^(озеро|река|гора|остров|море) /i,'');
   if(short!==title)aliases.push({name:placeKey(short),i});
   const name=placeKey(title),n=name.length;
   names.push(name);
   if(!lengths.has(n))lengths.set(n,[]);
   lengths.get(n).push(i);
   for(let j=1;j<n;j++){
    const pair=name.slice(j-1,j+1);
    let list=pairs.get(pair);
    if(!list)pairs.set(pair,list=[]);
    if(list[list.length-1]!==i)list.push(i)
   }
  }
  if(performance.now()>=deadline){
   await (globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0)));
   deadline=performance.now()+4
  }
 }
 if(!features.length)throw new SyntaxError('Каталог мест пуст');
 // Publish only after the final batch so a late parse error or a search
 // between slices can never expose a partial ranking or mismatched IDs.
 placeNames=names;placeAliases=aliases;nameLengths=lengths;placePairs=pairs;
 citiesData={type:'FeatureCollection',features};
 return citiesData
}
function keyboardRu(s){
 const en="qwertyuiop[]asdfghjkl;'zxcvbnm,.";
 const ru="йцукенгшщзхъфывапролджэячсмитьбю";
 return Array.from(s,ch=>ru[en.indexOf(ch)]||ch).join('')
}
// Bounded optimal string alignment, including adjacent transpositions.
function typoDistance(a,b,k){
 if(Math.abs(a.length-b.length)>k)return k+1;
 let prev=Array.from({length:b.length+1},(_,i)=>i),older;
 for(let i=1;i<=a.length;i++){
  const row=[i];let best=i;
  for(let j=1;j<=b.length;j++){
   let d=Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+(a[i-1]!==b[j-1]));
   if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d=Math.min(d,older[j-2]+1);
   row.push(d);best=Math.min(best,d)
  }
  if(best>k)return k+1;
  older=prev;prev=row
 }
 return prev[b.length]
}
function findPlaces(text){
 const q=placeKey(text),alt=placeKey(keyboardRu(text));
 if(q.length<2)return [];
 const keys=alt!==q?[q,alt]:[q],hits=[];
 for(const key of keys){
  const k=key.length>=8?2:key.length>=4?1:0;
  for(const {name,i} of placeAliases){
   if(name===key)hits.push({i,score:0});
   else if(k&&typoDistance(key,name,k)<=k)hits.push({i,score:1})
  }
  for(const i of placePairs.get(key.slice(0,2))||[]){
   const name=placeNames[i],pos=name.indexOf(key);
   if(pos>=0)hits.push({i,score:name===key?0:pos===0?2:4})
  }
  if(!k)continue;
  // A swap destroys at most three adjacent pairs. Count surviving pairs
  // before spending time on the edit matrix. Four letters may lose all.
  const need=key.length-1-3*k,counts=new Uint16Array(placeNames.length);
  function check(i){
   const name=placeNames[i];
   if(Math.abs(name.length-key.length)>k)return;
   if(k===1&&!name.slice(0,2).includes(key[0])&&!name.slice(0,2).includes(key[1]))return;
   const d=typoDistance(key,name,k);
   if(d<=k)hits.push({i,score:citiesData.features[i].properties.rank<4?d:1+d})
  }
  if(need<=0){
   for(let len=key.length-k;len<=key.length+k;len++)for(const i of nameLengths.get(len)||[])check(i)
  }else for(let j=1;j<key.length;j++){
   for(const i of placePairs.get(key.slice(j-1,j+1))||[])if(++counts[i]===need)check(i)
  }
 }
 const seen=new Set(),out=[];
 for(const {i} of hits.sort((a,b)=>a.score-b.score||a.i-b.i)){
  if(seen.has(placeNames[i]))continue;
  seen.add(placeNames[i]);out.push(citiesData.features[i]);if(out.length===5)break
 }
 return out
}
function goDon(){map.flyTo({center:[40.2,50.7],zoom:5.35,duration:1450,pitch:0,bearing:0})}
$('plus').onclick=()=>map.zoomIn();$('minus').onclick=()=>map.zoomOut();$('north').onclick=()=>map.resetNorthPitch();
function format(p){if(options.notation==='dms')return sexagesimal(p);return decimalCoordinates(p,options.precision)}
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
 const t=map.transform;
 if(t.isGlobeRendering&&t.cameraPosition)return (Math.hypot(...t.cameraPosition)-1)*6371008.8;
 const built=t.getCameraAltitude?.();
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
 if(!map.style?._loaded||!cursorPoint||coordFrame||map.isMoving()||orbit)return;
 coordFrame=requestAnimationFrame(()=>{
  coordFrame=0;
  if(map.style?._loaded&&cursorPoint&&!map.isMoving()&&!orbit)updateCoords(cursorLocation(cursorPoint),true)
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
let placeIndexJob;
function ensurePlaceIndex(){
 if(citiesData.features.length)return Promise.resolve(citiesData);
 if(location.protocol==='file:')return loadNaturalEarth('cities');
 if(!placeIndexJob){
  placeIndexJob=fetch('data/places.json').then(response=>{
   if(!response.ok)throw Error('HTTP '+response.status);
   return indexPlaces(response)
  }).finally(()=>{placeIndexJob=null})
 }
 return placeIndexJob
}
let searchRevision=0;
$('search').oninput=()=>{
 const revision=++searchRevision;
 const q=$('search').value.toLowerCase().trim(),box=$('hits');box.replaceChildren();if(q.length<2)return;
 const add=(name,center)=>{const b=document.createElement('button');b.textContent=name;b.onclick=()=>{if(typeof logEvent==='function')logEvent('info','search','Выбран результат поиска',{});toggleLibrary(false);map.flyTo({center,zoom:7});box.replaceChildren();$('search').value=name};box.append(b)};
 const pair=q.split(/[,; ]+/).map(Number);
 if(pair.length===2&&Math.abs(pair[0])<=90&&Math.abs(pair[1])<=180)add(format([...pair].reverse()),pair.reverse());
 if('дон'.startsWith(q)){add('Дон · река',[40.2,50.7]);box.lastChild.onclick=()=>{if(typeof logEvent==='function')logEvent('info','search','Выбран результат поиска',{});goDon();box.replaceChildren();$('search').value='Дон'}}
 if(!citiesData.features.length){
  if(!box.children.length)box.textContent='Подготовка поиска…';
  const current=()=>revision===searchRevision&&$('search').value.toLowerCase().trim()===q;
  ensurePlaceIndex().then(()=>{
   if(current())$('search').oninput()
  },()=>{
   if(current()&&!box.children.length)box.textContent='Не удалось загрузить каталог мест'
  });
  return
 }
 const found=findPlaces(q);
 for(const f of found)add(f.properties.title,f.geometry.coordinates);
 if(typeof logEvent==='function')logEvent('debug','search','Поиск',{results:found.length+((pair.length===2&&Math.abs(pair[0])<=90&&Math.abs(pair[1])<=180)?1:0)+(('дон'.startsWith(q))?1:0)});
 if(!box.children.length)box.textContent='Нет совпадений в обзорном атласе'
};
$('search').onkeydown=e=>{if(e.key==='Enter')$('find').click()};
