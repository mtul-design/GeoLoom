const providers={
 satellite:{maxzoom:14,url:'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg',
 attribution:'<a href="https://maps.eox.at/">EOX::Maps</a> · EOxCloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016) · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>',exportAllowed:false},
 hd:{maxzoom:19,url:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
 attribution:'<a href="https://www.esri.com/">Esri World Imagery</a> · Esri, Vantor, Earthstar Geographics, and the GIS User Community · водная маска © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',exportAllowed:false},
 night:{maxzoom:8,url:'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_CityLights_2012/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
 attribution:'VIIRS 2012 · Robert Simmon, NASA Earth Observatory / NOAA NGDC · NASA GIBS',exportAllowed:false},
 worldcover:{minzoom:0,maxzoom:15,tileSize:512,url:'worldcover://{z}/{x}/{y}',
 attribution:'<a href="https://esa-worldcover.org/">ESA WorldCover project 2021</a> / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium · CC BY 4.0 · Terrascope / VITO Remote Sensing',exportAllowed:false}
};
// Open raster layers are declared in open-layers.js. Every one is an ordinary
// MapLibre raster overlay; 404/blank handling for partial layers lives in its protocol.
for(const [id,cfg] of Object.entries(OPEN_RASTERS)){
 providers[id]={minzoom:cfg.minzoom??0,maxzoom:cfg.maxzoom??18,url:cfg.urlTemplate,tileSize:cfg.tileSize??256,bounds:cfg.bounds,attribution:cfg.attribution,exportAllowed:false,paper:true,opacity:cfg.opacity??80}
}
const paperLayers=Object.keys(OPEN_RASTERS);
const satelliteModes=['both','sentinel','esri'];
const satelliteModeLabels={both:'Авто · Sentinel-2 и Esri',sentinel:'Только Sentinel-2',esri:'Только Esri'};
function satelliteMode(){return satelliteModes.includes(preferences.satelliteMode)?preferences.satelliteMode:'sentinel'}
function setSatelliteMode(mode){
 stopForecast();stopWarmup();
 if(!satelliteModes.includes(mode))return;
 preferences.satelliteMode=mode;
 preferences.base='satellite';
 if(typeof logEvent==='function')logEvent('info','imagery','Режим спутника: '+satelliteModeLabels[mode],{mode});
 applyLayers()
}
const BLANK_TILE=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0)).buffer;
async function fetchTileBuffer(url,signal){
 const res=await fetch(url,{signal});
 if(res.status===404||res.status===410)return BLANK_TILE.slice(0);
 if(!res.ok)throw Error('Tile HTTP '+res.status);
 return res.arrayBuffer()
}
maplibregl.addProtocol('worldcover',async({url},controller)=>{
 const m=url.match(/^worldcover:\/\/(\d+)\/(\d+)\/(\d+)$/);
 if(!m)throw Error('Некорректный адрес WorldCover');
 const [,zs,xs,ys]=m,z=+zs,x=+xs,y=+ys,n=2**z,C=40075016.68557849;
 const bbox=[(x/n-.5)*C,(.5-(y+1)/n)*C,((x+1)/n-.5)*C,(.5-y/n)*C].map(v=>v.toFixed(2)).join(',');
 const query=new URLSearchParams({SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetMap',LAYERS:'esa-worldcover-map-10m-2021-v2_map',STYLES:'',FORMAT:'image/png',TRANSPARENT:'true',WIDTH:'512',HEIGHT:'512',SRS:'EPSG:3857',BBOX:bbox});
 const res=await fetch('https://mapproxy.terrascope.be/mapproxy/service?'+query,{signal:controller.signal});
 if(!res.ok)throw Error('WorldCover HTTP '+res.status);
 return {data:await res.arrayBuffer()}
});
// Desktop WebView2 reserves 3/4 of this single budget for the HTTP cache.
const localBudget=mb=>validCacheLimit(mb)*(desktopBudget?262144:1048576)
 +([1,5,10].includes(+options.tileDisk)?+options.tileDisk*1073741824:0);
let TILE_LIMIT=localBudget(options.cacheLimit);
if(desktopBudget)window.chrome.webview.addEventListener('message',({data})=>{
 if(data?.type==='clearNetworkCache')notify(data.ok?'Кэш карт и погоды очищен':'Не удалось очистить сетевой кэш');
 if(data?.type==='setCacheBudget'){
  if(!data.ok)notify('Не удалось сохранить лимит кэша');
  else if(Number(options.cacheLimit)!==desktopBudget)notify('Новый лимит кэша применится после перезапуска')
 }
});
function applyCacheLimit(){
 TILE_LIMIT=localBudget(desktopBudget??options.cacheLimit);
 nearbyTiles.trim(true);trimDemSamples();
 cacheQueue=cacheQueue.then(trimCache).catch(()=>{});
 if(desktopBudget){
  window.chrome.webview.postMessage({type:'setCacheBudget',mb:validCacheLimit(options.cacheLimit)});
 }
}
let retryTimer=0,retryStep=0,tileDBPromise=null,cacheBytes=0;
const cacheIndex=new Map(),dirtyIndex=new Map();
let indexFlushTimer=0,cacheStatusTimer=0;
function tileDB(){
 if(tileDBPromise)return tileDBPromise;
 tileDBPromise=new Promise(resolve=>{
  try{
   const req=indexedDB.open('geoloom-tiles-xyz',2);
   req.onupgradeneeded=()=>{
    const db=req.result;
    if(!db.objectStoreNames.contains('tiles'))db.createObjectStore('tiles');
    if(!db.objectStoreNames.contains('meta'))db.createObjectStore('meta');
    if(!db.objectStoreNames.contains('index'))db.createObjectStore('index')
   };
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>resolve(null)
  }catch{resolve(null)}
 });
 return tileDBPromise
}
function idbReq(r){return new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function updateCacheStatus(){
 const el=document.getElementById('cacheStatus'),info=document.getElementById('tileStats');
 if(info){
  const c=perfStats.cache;
  const q=perfStats.queue,d=perfStats.dem;
  const hits=(c.nearbyHits||0)+c.demHits+c.reserveHits+c.hdReserveHits+(c.tileDiskHits||0);
  const requests=q.started+d.requests,total=hits+requests;
  const samples=q.networkSamples+(d.fetchCount||0);
  const avg=samples?Math.round((q.networkTotalMs+(d.fetchMs||0))/samples)+' мс':'—';
  info.textContent='RAM '+Math.round((nearbyTiles.used()+sampleBytes)/1048576)+' МБ · '+hits+
   ' попаданий ('+(total?Math.round(100*hits/total):0)+'%) · прочитано '+((c.localBytes||0)/1048576).toFixed(1)+
   ' МБ · запросов fetch '+requests+' · среднее время загрузки '+avg;
  info.title='За сеанс, включая предзагрузку. Запрос fetch может обслужить HTTP-кэш браузера.'
 }
 if(el)el.textContent=(cacheBytes/1048576).toFixed(1).replace('.',',')+' МБ'
}
function scheduleCacheStatus(){clearTimeout(cacheStatusTimer);cacheStatusTimer=setTimeout(updateCacheStatus,250)}
async function loadCacheIndex(db){
 // Yield between bounded batches so first-view tile reads can run immediately.
 const rows=[];
 let range;
 for(;;){
  const ix=db.transaction('index').objectStore('index');
  const [keys,values]=await Promise.all([idbReq(ix.getAllKeys(range,2048)),idbReq(ix.getAll(range,2048))]);
  for(let i=0;i<keys.length;i++){
   const v=values[i];
   rows.push({key:String(keys[i]),size:+v.size||0,at:+v.at||0,until:v.until})
  }
  if(keys.length<2048)return rows;
  range=IDBKeyRange.lowerBound(keys.at(-1),true)
 }
}
async function legacyEvict(need){
 let freed=0;
 const db=await tileDB();if(!db)return 0;
 try{
  const keys=await idbReq(db.transaction('tiles').objectStore('tiles').getAllKeys());
  const legacy=keys.map(String).filter(k=>!cacheIndex.has(k));
  for(let i=0;i<legacy.length&&freed<need;i+=32){
   const batch=legacy.slice(i,i+32);
   const ro=db.transaction('tiles').objectStore('tiles');
   const vals=await Promise.all(batch.map(k=>idbReq(ro.get(k))));
   const del=[];let batchFreed=0;
   for(let j=0;j<batch.length;j++){
    const v=vals[j];
    if(v){del.push(batch[j]);batchFreed+=v.byteLength||0}
   }
   if(!del.length)continue;
   const total=Math.max(0,cacheBytes-batchFreed);
   const tx=db.transaction(['tiles','index','meta'],'readwrite'),ts=tx.objectStore('tiles'),ix=tx.objectStore('index'),ms=tx.objectStore('meta');
   for(const k of del){ts.delete(k);ix.delete(k);dirtyIndex.delete(k);cacheIndex.delete(k)}
   ms.put(total,'sentinelTotal');
   await new Promise((res,rej)=>{tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});
   cacheBytes=total;freed+=batchFreed;
   await new Promise(r=>setTimeout(r,0))
  }
 }catch{}
 if(freed)scheduleCacheStatus();
 return freed
}
async function trimCache(){
 const expired=Date.now()-WEATHER_CACHE_TTL;
 const now=Date.now();
 const db=await tileDB();if(!db)return;
 try{
  const evict=[];let projected=cacheBytes;
  for(const [k,v] of cacheIndex){
   if(projected<=TILE_LIMIT&&!(v.until<=now)&&!(k.startsWith('weather:')&&v.at<=expired))continue;
   evict.push([k,v.size]);projected-=v.size
  }
  if(evict.length){
   const tx=db.transaction(['tiles','index','meta'],'readwrite'),ts=tx.objectStore('tiles'),ix=tx.objectStore('index'),ms=tx.objectStore('meta');
   for(const [k] of evict){ts.delete(k);ix.delete(k)}
   ms.put(projected,'sentinelTotal');
   await new Promise((res,rej)=>{tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});
   for(const [k] of evict){cacheIndex.delete(k);dirtyIndex.delete(k)}
   cacheBytes=projected
  }
  if(cacheBytes>TILE_LIMIT)await legacyEvict(cacheBytes-TILE_LIMIT)
 }catch{}
 scheduleCacheStatus()
}
async function cacheInit(){
 const db=await tileDB();if(!db)return;
 try{
  cacheBytes=(await idbReq(db.transaction('meta').objectStore('meta').get('sentinelTotal')))||0;
  const entries=await loadCacheIndex(db);
  entries.sort((a,b)=>a.at-b.at);
  cacheIndex.clear();
  for(const e of entries)cacheIndex.set(e.key,{size:e.size,at:e.at,until:e.until});
  if(cacheBytes>TILE_LIMIT||entries.some(e=>e.until<=Date.now()||e.key.startsWith('weather:')))cacheQueue=cacheQueue.then(trimCache).catch(()=>{})
 }catch{}
 scheduleCacheStatus()
}
function touchCacheIndex(key,size){
 const now=Date.now(),old=cacheIndex.get(key);
 if(old&&now-old.at<30000&&key.includes('/'))return;
 if(old){old.at=now;old.size=size||old.size;cacheIndex.delete(key);cacheIndex.set(key,old)}
 else cacheIndex.set(key,{size,at:now});
 dirtyIndex.set(key,{size:size||old?.size||0,at:now,until:old?.until});
 if(!indexFlushTimer)indexFlushTimer=setTimeout(flushCacheIndex,1500)
}
async function flushCacheIndex(){
 indexFlushTimer=0;
 if(!dirtyIndex.size)return;
 const epoch=cacheEpoch;
 const db=await tileDB();if(!db){dirtyIndex.clear();return}
 if(epoch!==cacheEpoch)return;
 const batch=[...dirtyIndex];dirtyIndex.clear();
 if(!batch.length)return;
 try{
  const tx=db.transaction('index','readwrite'),ix=tx.objectStore('index');
  for(const [k,v] of batch)ix.put(v,String(k));
  await new Promise((res,rej)=>{tx.oncomplete=res;tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error)})
 }catch{}
 if(dirtyIndex.size&&!indexFlushTimer)indexFlushTimer=setTimeout(flushCacheIndex,1500)
}
async function cacheGet(key){
 key=String(key);
 const batch=viewCache.pending.get(key);
 if(batch)await batch;
 const epoch=cacheEpoch,hot=nearbyTiles.get(key);
 if(hot){
  const row=cacheIndex.get(key);
  if(row){
   touchCacheIndex(key,hot.byteLength);
   if(row.until)bufferExpiry.set(hot,row.until)
  }
  return hot
 }
 let row=cacheIndex.get(key);
 if(!indexReady){
  const db=await tileDB();
  if(!db)return null;
  try{row=await idbReq(db.transaction('index').objectStore('index').get(key))}
  catch{return null}
 }
 if(!row&&(key.startsWith('hd:')||key.startsWith('dem:')||/^\d+\//.test(key))){perfInc('cache','idbMisses');return null}
 if(row?.until<=Date.now()){if(indexReady)expireTile(key);return null}
 const db=await tileDB();if(!db){perfInc('cache','idbMisses');return null}
 try{
  const buf=await idbReq(db.transaction('tiles').objectStore('tiles').get(key))||null;
  if(epoch!==cacheEpoch)return null;
  if(buf instanceof ArrayBuffer){
   if(row?.until)bufferExpiry.set(buf,row.until);
   nearbyTiles.keep(key,buf.slice(0),row?.until??Infinity)
  }
  if(buf){
   if(indexReady)touchCacheIndex(key,buf.byteLength);
   perfInc('cache','idbHits');
   if(buf instanceof ArrayBuffer){perfInc('cache','tileDiskHits');perfInc('cache','localBytes',buf.byteLength)}
  }else perfInc('cache','idbMisses');
  return buf
 }catch{perfInc('cache','idbMisses');return null}
}
let cacheQueue=Promise.resolve();
function expireTile(key){
 nearbyTiles.drop(key);
 cacheQueue=cacheQueue.then(async()=>{
  const db=await tileDB(),row=cacheIndex.get(key);
  if(!db||!row)return;
  const tx=db.transaction(['tiles','index','meta'],'readwrite');
  tx.objectStore('tiles').delete(key);tx.objectStore('index').delete(key);
  const total=Math.max(0,cacheBytes-row.size);
  tx.objectStore('meta').put(total,'sentinelTotal');
  await new Promise((ok,fail)=>{tx.oncomplete=ok;tx.onabort=fail});
  cacheBytes=total;cacheIndex.delete(key);dirtyIndex.delete(key)
 }).catch(()=>{})
}
function cachePut(key,buf,until){
 if(buf instanceof ArrayBuffer)nearbyTiles.keep(key,buf,until??Infinity);
 cacheQueue=cacheQueue.then(()=>cacheLoaded).then(()=>doCachePut(key,buf,until)).catch(()=>{});
 return cacheQueue
}
async function doCachePut(key,buf,until){
 if(!buf||buf.byteLength>32*1024*1024)return;
 key=String(key);
 const db=await tileDB();if(!db)return;
 try{
  const size=buf.byteLength;
  if(size>TILE_LIMIT)return;
  if(cacheIndex.has(key))return;
  if(cacheBytes+size>TILE_LIMIT){
   const evict=[];let projected=cacheBytes;
   for(const [k,v] of cacheIndex){
    if(projected+size<=TILE_LIMIT)break;
    if(k===key||v.size<=0)continue;
    evict.push([k,v.size]);projected-=v.size
   }
   if(projected+size>TILE_LIMIT){
    const freed=await legacyEvict(projected+size-TILE_LIMIT);
    projected-=freed
   }
   if(projected+size>TILE_LIMIT)return;
   if(evict.length){
    const tx=db.transaction(['tiles','index','meta'],'readwrite'),ts=tx.objectStore('tiles'),ix=tx.objectStore('index');
    for(const [k] of evict){ts.delete(k);ix.delete(k)}
    await new Promise((res,rej)=>{tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});
    for(const [k] of evict){cacheIndex.delete(k);dirtyIndex.delete(k)}
    cacheBytes=projected
   }
  }
  const now=Date.now();
  const tx=db.transaction(['tiles','index','meta'],'readwrite'),ts=tx.objectStore('tiles'),ix=tx.objectStore('index'),ms=tx.objectStore('meta');
  ts.put(buf,key);ix.put({size,at:now,until},key);ms.put(cacheBytes+size,'sentinelTotal');
  await new Promise((res,rej)=>{tx.oncomplete=res;tx.onerror=()=>rej(tx.error)});
  cacheBytes+=size;
  cacheIndex.set(key,{size,at:now,until});
  scheduleCacheStatus()
 }catch{}
}
let cacheEpoch=0,esriWarmAbort=null;
function clearTileCache(){
 cacheEpoch++;viewCache.clear();nearbyTiles.clear();demSamples.clear();sampleBytes=0;demSampleRevision++;stopForecast();stopWarmup();esriWarmAbort?.abort();esriWarmAbort=null;reserveClear('satellite');reserveClear('hd');
 recentVisible.clear();resetPrefetchState();
 if(indexFlushTimer){clearTimeout(indexFlushTimer);indexFlushTimer=0}
 dirtyIndex.clear();
 cacheQueue=cacheQueue.then(()=>cacheLoaded).then(clearStoredTiles);
 return cacheQueue
}
async function clearStoredTiles(){
 try{
  const db=await tileDB();
  if(!db)throw Error('IndexedDB');
   await new Promise((res,rej)=>{
   const tx=db.transaction(['tiles','index','meta'],'readwrite');
   tx.objectStore('tiles').clear();tx.objectStore('index').clear();tx.objectStore('meta').clear();
   tx.oncomplete=res;tx.onerror=()=>rej(tx.error)
  });
 }catch{notify('Не удалось очистить кэш снимков');if(typeof logIssue==='function')logIssue('storage','Не удалось очистить кэш снимков',null,{stage:'cache-clear'});return}
 cacheIndex.clear();dirtyIndex.clear();
 if(typeof reserveClear==='function'){reserveClear('satellite');reserveClear('hd')}
 cacheBytes=0;updateCacheStatus();
 if(typeof logEvent==='function')logEvent('info','cache','Кэш снимков очищен');
 weatherFieldCache.clear();weatherLayerCache.clear();
 if(desktopBudget)window.chrome.webview.postMessage({type:'clearNetworkCache'});
 else if(typeof notify==='function')notify('Кэш карт и погоды очищен')
}
window.addEventListener('pagehide',()=>{if(dirtyIndex.size)flushCacheIndex()});
if(typeof $==='function')$('clearCache').onclick=()=>clearTileCache();
// MapLibre uses z/x/y. EOX WMTS places the row before the column.
function sentinelUrl(z,x,y){
 return providers.satellite.url.replace('{z}',z).replace('{y}',y).replace('{x}',x)
}
// Quantized quadtree rings around the camera: finest tiles near the nadir,
// discrete coarser rings toward the horizon, one level coarser while panning.
let ringMoving=false,ringZoom=false;
function detailShift(){return typeof detailFactor==='function'?detailFactor():0}
// Full extra LOD in the focus/near field; taper the bonus toward the horizon
// where tiles are minified and extra levels add little visible detail.
function scaledDetail(scale){const d=detailShift();return d>0?d*Math.max(0,1-Math.max(0,scale-1)*.45):d}
const imageryZoomLead=Math.log2(1.1);
function imageryLevel(zoom,bias){
 // Ten percent higher camera altitude at the same tilt and latitude.
 return Math.round(zoom+bias+(zoom>=10?imageryZoomLead:0))
}
// Only native left-button zoom gets a short burst. Leave drawing gestures,
// Shift+double-click and wheel fly-throughs on the usual request budget.
let doubleZoom=false,normalImageLimit=null,zoomBurstTimer=0;
function endDoubleZoom(){
 if(!doubleZoom)return;
 maplibregl.config.MAX_PARALLEL_IMAGE_REQUESTS_PER_FRAME=doubleZoom.frameLimit;
 doubleZoom=false
}
function endZoomBurst(){
 endDoubleZoom();
 clearTimeout(zoomBurstTimer);zoomBurstTimer=0;
 if(normalImageLimit!==null){
  maplibregl.setMaxParallelImageRequests(normalImageLimit);
  normalImageLimit=null
 }
}
map.on('zoomstart',e=>{
 endZoomBurst();
 const ev=e.originalEvent;
 if(ev?.type!=='dblclick'||ev.button!==0||ev.shiftKey||!desiredSatellite()||
    networkSlow||connectionsConstrained()||document.hidden)return;
 const config=maplibregl.config;
 doubleZoom={frameLimit:config.MAX_PARALLEL_IMAGE_REQUESTS_PER_FRAME};
 config.MAX_PARALLEL_IMAGE_REQUESTS_PER_FRAME=Math.max(doubleZoom.frameLimit,16);
 const limit=maplibregl.getMaxParallelImageRequests();
 if(limit<24){
  normalImageLimit=limit;
  maplibregl.setMaxParallelImageRequests(24)
 }
 zoomBurstTimer=setTimeout(endZoomBurst,2000)
});
map.on('idle',endZoomBurst);
map.on('remove',endZoomBurst);
map.on('zoomend',endDoubleZoom);
function viewLod(zoom,distance,height,centerDistance,fov){
 const preset=graphicsPreset();
 const tilt=centerDistance>0?Math.max(-1,Math.min(1,height/centerDistance)):1;
 const rho=centerDistance>0?distance/centerDistance:0;
 const scale=centerDistance>0?Math.hypot(distance,height)/centerDistance:1;
 const detail=scaledDetail(scale),bias=(preset.lodBias||0)+detail;
 const pitch=Math.acos(tilt),sinP=Math.sin(pitch),half=(fov||.6435)/2;
 const minScale=tilt/Math.max(.2,Math.cos(Math.max(0,pitch-half)));
 let off=0;
 // Tiles under/behind the camera (pitch) are kept coarse so the quadtree
 // does not fetch hundreds of off-screen tiles near the nadir.
 if(scale<minScale*.95)off=-3;
 else{
  if(tilt<.9&&zoom>=12&&Math.abs(rho-sinP)<(preset.ringNearRho??.16)&&scale<1.06)off=1;
  const drops=preset.ringDrops||[1.35,2,3.2,5.5,10];
  for(let i=0;i<drops.length;i++)if(scale>=drops[i])off=-(i+1);
 }
 // Keep the centre ring sharp during a gesture so its detail starts loading
 // before the camera stops; only outer rings drop one extra level.
 if(ringMoving&&!ringZoom&&off<=0)off-=preset.ringMotion??1;
 // No blanket tilt drop: the focus ring keeps full detail at any pitch and
 // the distance rings above thin out only the horizon.
 const maxLevel=(preset.maxLevel??16)+Math.max(0,detail);
 const base=Math.min(imageryLevel(zoom,bias),maxLevel);
 const level=base+off;
 // Preserve strict preset ordering for diagnostics; MapLibre still rounds to level.
 return level+bias*.01
}
// Project a 3x3 lattice using the resident DEM. Ignore edges outside the
// viewport and clamp near-plane outliers before comparing texel density.
const footprints=new Map();
const projectedNodes=new Map();
function clearFootprints(){footprints.clear();projectedNodes.clear()}
map.on('sourcedata',e=>{if(e.sourceId==='heightmap')clearFootprints()});
map.on('terrain',clearFootprints);
map.on('resize',clearFootprints);
let footprintElevation;
function checkProjectionHeight(){
 const h=map.transform.elevation;
 if(h!==footprintElevation){footprintElevation=h;clearFootprints()}
}
map.on('move',clearFootprints);
function screenFootprint({x,y,z}){
 checkProjectionHeight();
 const key=z+'/'+x+'/'+y;
 if(footprints.has(key))return footprints.get(key);
 const n=2**z,t=map.transform,w=t.width,h=t.height;
 const points=[];
 let span=0,area=0;
 for(let j=0;j<=2;j++)for(let i=0;i<=2;i++){
  // Dyadic coordinates coincide exactly across neighbours and LODs.
  const u=(x+i*.5)/n,v=(y+j*.5)/n,node=u+','+v;
  let p=projectedNodes.get(node);
  if(!p){
   p=t.locationToScreenPoint(new maplibregl.MercatorCoordinate(u,v).toLngLat(),map.terrain);
   if(projectedNodes.size<8192)projectedNodes.set(node,p)
  }
  points.push(p);
  if(!i||!j)continue;
  const a=points.at(-2),b=points.at(-4),c=points.at(-5);
  const left=Math.max(0,Math.min(a.x,b.x,c.x,p.x)),right=Math.min(w,Math.max(a.x,b.x,c.x,p.x));
  const top=Math.max(0,Math.min(a.y,b.y,c.y,p.y)),bottom=Math.min(h,Math.max(a.y,b.y,c.y,p.y));
  if(!(right>left&&bottom>top))continue;
  const edge=Math.max(a.dist(p),b.dist(p),c.dist(a),c.dist(b));
  if(edge>4*Math.max(w,h))continue;
  span=Math.max(span,2*edge);
  area+=(right-left)*(bottom-top)
 }
 const result={span,area:Math.min(w*h,area)};
 if(footprints.size<2048)footprints.set(key,result);
 return result
}
// MapLibre starts only a subset of the image protocols at once. Rank the
// mixed-zoom cover before that throttle, in a common Mercator coordinate space.
function prioritizeSlope(ids){
 if(!map.terrain||map.getZoom()<12||map.getPitch()<50||options.graphicsQuality==='low'||ids.length<2)return;
 checkProjectionHeight();
 const p=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()),scale=map.transform.worldSize/map.transform.width;
 const scores=new Map();
 for(const id of ids){
  const {x,y,z}=id.canonical,n=2**z,dx=Math.abs((x+.5)/n-p.x);
  const distance=Math.hypot(Math.max(0,Math.min(dx,1-dx)-.5/n),Math.max(0,Math.abs((y+.5)/n-p.y)-.5/n));
  const projected=footprints.get(z+'/'+x+'/'+y)??footprints.get((z-1)+'/'+(x>>1)+'/'+(y>>1));
  const benefit=projected?Math.min(1,projected.area/65536):0;
  scores.set(id,distance*scale/(1+benefit))
 }
 ids.sort((a,b)=>scores.get(a)-scores.get(b))
}
function esriLod(zoom,distance,height,centerDistance,fov){
 let level=viewLod(zoom,distance,height,centerDistance,fov);
 if(centerDistance<=0)return level;
 // With the fixed boost, an extra near ring at moderate pitch can exceed
 // four source pixels per screen pixel. Keep full detail at the focus
 // and taper the distant part by its perspective scale.
 const tilt=height/centerDistance;
 if(zoom>=12&&tilt>=.55&&tilt<.9){
  const scale=Math.hypot(distance,height)/centerDistance;
  const target=imageryLevel(zoom,(graphicsPreset().lodBias||0)+detailShift());
  if(target-zoom>2)level=Math.min(level,target-(scale>1.18?1:0))
 }
 const bias=(graphicsPreset().lodBias||0)+detailShift();
 // Distance is measured to the nearest edge of a quadtree node. Allow
 // the parent of the focus tile to subdivide even at oblique angles.
 const focus=Math.sqrt(Math.max(0,centerDistance**2-height**2));
 if(zoom<12&&height<.62*centerDistance&&zoom>=7){
  const delta=(distance-focus)/centerDistance;
  const target=imageryLevel(zoom,bias);
  if(delta>=-.70&&delta<=.12)return target;
  if(delta<=.24)return target-1
 }
 // At grazing angles a distant slope occupies very few pixels. Avoid
 // subdividing the horizon before the focus and foreground are covered.
 if(zoom>=12&&height<centerDistance*.55&&distance>focus+centerDistance*.28)return level-1;
 if(!ringZoom||doubleZoom)return level;
 // Keep the full resolution in the focus ring and limit peripheral traffic.
 return distance>focus+.24*centerDistance?level-1:level
}
map.on('movestart',()=>{ringMoving=true});
map.on('zoomstart',()=>{ringZoom=true});
let ringUpdateFrame=0;
map.on('moveend',()=>{
 if(!ringMoving&&!ringZoom)return;
 ringMoving=false;ringZoom=false;
 if(ringUpdateFrame)return;
 ringUpdateFrame=requestAnimationFrame(()=>{ringUpdateFrame=0;map._update(true);map.triggerRepaint()})
});
// Smooth distance-based level for terrain DEM tiles: the focus keeps the
// requested zoom, near tiles can gain one level, the horizon thins smoothly.
function detailLod(zoom,distance,height,centerDistance){
 const preset=graphicsPreset();
 const scale=Math.max(.05,centerDistance>0?Math.hypot(distance,height)/centerDistance:1);
 const far=Math.max(0,Math.log2(scale));
 return zoom+Math.min(1,-Math.log2(scale))-far*(preset.lodDrop??.55)*.5+(preset.lodBias||0)+scaledDetail(scale)
}
function hdTileSize(){
 const base=graphicsPreset().restTileSize;
 // Esri serves 256px tiles. High's +1.75 boost would pick z17 (573 tiles at
 // z13.7, ~5 samples per screen pixel). Use a 512 grid only when the boost
 // still leaves at least native DPR2 sampling, trimming one invisible level.
 return detailShift()>=1.5?Math.max(512,base):base
}
function imageryResolution(size){
 if(!map.style?._loaded)return;
 for(const id of ['overview','satellite','hd']){
  const source=map.getSource(id);
  if(source)source.tileSize=id==='hd'?hdTileSize():graphicsPreset().restTileSize
 }
}
// Keep the target resolution stable across the gesture boundary.
map.on('zoomstart',()=>imageryResolution(graphicsPreset().zoomTileSize));
let stopForecastTimer=0;
map.on('zoomend',()=>{
 if(stopForecastTimer)clearTimeout(stopForecastTimer);
 stopForecastTimer=setTimeout(()=>{stopForecastTimer=0;stopForecast()},260);
 imageryResolution(graphicsPreset().restTileSize);
 map.triggerRepaint()
});
const reserve=new Map(),hdReserve=new Map(),sentinelPending=new Set(),HD_RESERVE_LIMIT=40;
const prefetchEntries=new Map(),recentVisible=new Map();
function noteRecentVisible(key){
 recentVisible.set(key,Date.now());
 while(recentVisible.size>512)recentVisible.delete(recentVisible.keys().next().value)
}
function isRecentVisible(key){
 const t=recentVisible.get(key);
 if(!t)return false;
 if(Date.now()-t<30000)return true;
 recentVisible.delete(key);return false
}
let reserveBytes=0,hdReserveBytes=0;
function reserveLimits(kind){
 const p=graphicsPreset();
 return kind==='hd'
  ? {bytes:p.hdReserveBytes??24*1024*1024,count:HD_RESERVE_LIMIT}
  : {bytes:p.reserveBytes??16*1024*1024,count:32}
}
function reserveUsedBytes(kind){return kind==='hd'?hdReserveBytes:reserveBytes}
function setReserveUsedBytes(kind,value){if(kind==='hd')hdReserveBytes=value;else reserveBytes=value}
function reserveMapFor(kind){return kind==='hd'?hdReserve:reserve}
const bufferExpiry=new WeakMap();
function reserveGet(kind,key){
 const map=reserveMapFor(kind),buf=map.get(key);
 if(!buf)return null;
 if(bufferExpiry.get(buf)<=Date.now()){reserveEvict(kind,key);return null}
 perfInc('cache','localBytes',buf.byteLength);
 map.delete(key);map.set(key,buf);
 return buf
}
function reserveEvict(kind,key,count=true){
 const map=reserveMapFor(kind),buf=map.get(key);
 if(!buf)return 0;
 map.delete(key);prefetchEntries.delete(kind+':'+key);
 setReserveUsedBytes(kind,Math.max(0,reserveUsedBytes(kind)-buf.byteLength));
 if(count)perfInc('cache',kind==='hd'?'hdReserveEvictions':'reserveEvictions');
 return buf.byteLength
}
function reservePut(kind,key,buf,origin){
 if(!buf||!buf.byteLength||bufferExpiry.get(buf)<=Date.now())return false;
 const limits=reserveLimits(kind),map=reserveMapFor(kind);
 if(buf.byteLength>limits.bytes)return false;
 const had=map.has(key),slot=kind+':'+key;
 let used=reserveUsedBytes(kind);
 if(had)used-=reserveEvict(kind,key,false);
 while(map.size&&(used+buf.byteLength>limits.bytes||map.size>=limits.count)){
  used-=reserveEvict(kind,map.keys().next().value,true)
 }
 map.set(key,buf);used+=buf.byteLength;setReserveUsedBytes(kind,used);
 if(!had&&(origin==='warm'||origin==='forecast')){
  perfInc('prefetch','stored');if(origin==='forecast')perfInc('prefetch','forecastStored');
  prefetchEntries.set(slot,{kind:origin})
 }else prefetchEntries.delete(slot);
 return true
}
function reserveClear(kind){
 reserveMapFor(kind).clear();setReserveUsedBytes(kind,0);
 for(const slot of [...prefetchEntries.keys()])if(slot.startsWith(kind+':'))prefetchEntries.delete(slot)
}
function trimReserves(){
 for(const kind of ['satellite','hd']){
  const limits=reserveLimits(kind),map=reserveMapFor(kind);
  while(map.size&&(reserveUsedBytes(kind)>limits.bytes||map.size>limits.count)){
   reserveEvict(kind,map.keys().next().value,true)
  }
 }
}
let warmTimer=0,warmController=null,esriWarmBusy=false,esriWarmAgain=false,lastMotionForecast=0,demForecastAbort=null,rotating=false;
function resetPrefetchState(){
 prefetchEntries.clear();
 if(perfStats.prefetch)for(const k of Object.keys(perfStats.prefetch))perfStats.prefetch[k]=0
}
function consumePrefetch(kind,key){
 const slot=kind+':'+key,entry=prefetchEntries.get(slot);
 if(!entry)return;
 prefetchEntries.delete(slot);perfInc('prefetch','consumed');
 if(entry.kind==='forecast')perfInc('prefetch','forecastConsumed');
}
function connectionInfo(){
 try{const c=navigator.connection;return {saveData:!!c?.saveData,effectiveType:c?.effectiveType||''}}catch{return {saveData:false,effectiveType:''}}
}
function connectionsConstrained(){const c=connectionInfo();return c.saveData||c.effectiveType==='2g'||c.effectiveType==='slow-2g'}
function isSpeculationAllowed(){
 if(document.hidden||connectionsConstrained()||(map.isMoving()&&frameMs>35))return false;
 if(typeof networkSlow!=='undefined'&&networkSlow)return false;
 return true
}
function prefetchHitRate(){const p=perfStats.prefetch;return p.stored?p.consumed/p.stored:1}
function prefetchThrottled(){const p=perfStats.prefetch;return p.stored>=2&&p.consumed/p.stored<.5}
function warmAllowed(){return isSpeculationAllowed()&&!prefetchThrottled()}
function prefetchLimit(){return 8}
function prefetchHorizon(){return .4}
const cameraMotion={has:false,x:0,y:0,zoom:0,lastT:0,lastMoveT:0,vx:0,vy:0,vz:0,dirX:0,dirY:0};
function resetCameraMotion(){
 cameraMotion.has=false;cameraMotion.lastT=0;cameraMotion.lastMoveT=0;
 cameraMotion.vx=0;cameraMotion.vy=0;cameraMotion.vz=0;cameraMotion.dirX=0;cameraMotion.dirY=0;
}
function sampleCameraMotion(maxAge=100){
 const now=performance.now();
 if(cameraMotion.has&&maxAge>0&&now-cameraMotion.lastMoveT<maxAge)return;
 const z=map.getZoom(),c=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
 if(!cameraMotion.has){
  cameraMotion.x=c.x;cameraMotion.y=c.y;cameraMotion.zoom=z;cameraMotion.lastT=now;cameraMotion.lastMoveT=now;cameraMotion.has=true;return
 }
 let dx=c.x-cameraMotion.x,dy=c.y-cameraMotion.y;
 if(dx>.5)dx-=1;else if(dx<-.5)dx+=1;
 const dt=(now-cameraMotion.lastT)/1000;
 if(!(dt>.025)){cameraMotion.x=c.x;cameraMotion.y=c.y;cameraMotion.zoom=z;cameraMotion.lastT=now;cameraMotion.lastMoveT=now;return}
 if(dt>.8){
  resetCameraMotion();cameraMotion.x=c.x;cameraMotion.y=c.y;cameraMotion.zoom=z;
  cameraMotion.lastT=now;cameraMotion.lastMoveT=now;cameraMotion.has=true;return
 }
 const nvx=dx/dt,nvy=dy/dt,nvz=(z-cameraMotion.zoom)/dt;
 cameraMotion.x=c.x;cameraMotion.y=c.y;cameraMotion.zoom=z;cameraMotion.lastT=now;cameraMotion.lastMoveT=now;
 const speed=Math.hypot(nvx,nvy);
 if(speed>1e-8&&(cameraMotion.dirX||cameraMotion.dirY)){
  const ds=Math.hypot(cameraMotion.dirX,cameraMotion.dirY)||1;
  if((nvx*cameraMotion.dirX+nvy*cameraMotion.dirY)<-.3*speed*ds){
   cameraMotion.vx=nvx;cameraMotion.vy=nvy;cameraMotion.vz=nvz;cameraMotion.dirX=nvx;cameraMotion.dirY=nvy;
   stopWarmup();return
  }
 }
 if(!cameraMotion.vx&&!cameraMotion.vy&&!cameraMotion.vz){cameraMotion.vx=nvx;cameraMotion.vy=nvy;cameraMotion.vz=nvz}
 else{cameraMotion.vx+=.35*(nvx-cameraMotion.vx);cameraMotion.vy+=.35*(nvy-cameraMotion.vy);cameraMotion.vz+=.35*(nvz-cameraMotion.vz)}
 if(speed>1e-8){cameraMotion.dirX=nvx;cameraMotion.dirY=nvy}
}
function predictTarget(horizon=prefetchHorizon(),inMotion=map.isMoving()){
 if(!cameraMotion.has||document.hidden||rotating||(typeof map.isRotating==='function'&&map.isRotating())||!isSpeculationAllowed())return null;
 if(performance.now()-cameraMotion.lastMoveT>1500)return null;
 const zNow=map.getZoom(),worldNow=512*2**zNow;
 if(Math.hypot(cameraMotion.vx,cameraMotion.vy)*worldNow<20)return null;
 if(cameraMotion.vz<-.35||cameraMotion.vz>4.5)return null;
 const zoomAhead=inMotion?Math.max(-1,Math.min(16,zNow+cameraMotion.vz*Math.min(horizon,.25))):zNow;
 const worldSize=512*2**zoomAhead;
 const cur=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
 const visibleX=innerWidth/worldSize,visibleY=innerHeight/worldSize;
 const dx=Math.max(-visibleX*.25,Math.min(visibleX*.25,cameraMotion.vx*horizon));
 const dy=Math.max(-visibleY*.25,Math.min(visibleY*.25,cameraMotion.vy*horizon));
 const x=((cur.x+dx)%1+1)%1,y=cur.y+dy;
 if(!(y>=0&&y<1))return null;
 return {x,y,vx:cameraMotion.vx,vy:cameraMotion.vy,zoomVel:cameraMotion.vz,zoomAhead}
}
function stopWarmup(){
 clearTimeout(warmTimer);warmTimer=0;
 const c=warmController;warmController=null;
 if(c){if(c.mode==='forecast'&&!c.signal.aborted)perfInc('prefetch','aborted');c.abort()}
 demForecastAbort?.abort();demForecastAbort=null
}
function scheduleWarmup(delay=150){
 if(!map.style?._loaded||warmTimer||warmController||!desiredSatellite()||!warmAllowed())return;
 warmTimer=setTimeout(()=>{
  warmTimer=0;
  if(document.hidden||map.isMoving()||!warmAllowed())return;
  const target=predictTarget(prefetchHorizon());
  warmNearby(target).catch(()=>{})
 },delay)
}
function scheduleMotionForecast(){
 const now=performance.now();
 if(!map.isMoving()||rotating||(typeof map.isRotating==='function'&&map.isRotating())||warmTimer||warmController||now-lastMotionForecast<220||prefetchThrottled()||!isSpeculationAllowed())return;
 const target=predictTarget(prefetchHorizon());
 if(!target)return;
 lastMotionForecast=now;
 warmNearby(target,true).catch(()=>{})
}
function schedulePredictedDem(target,signal){
 if(!target||signal.aborted)return;
 if(typeof fetchDemTile!=='function'||typeof activeDem!=='function'||typeof minTerrainZoom!=='number')return;
 if(!preferences.terrain&&!(typeof contourActive!=='undefined'&&contourActive))return;
 const maxZ=Math.min(activeDem().maxzoom??12,12);
 if(maxZ<minTerrainZoom)return;
 const z=Math.max(Math.ceil(minTerrainZoom),Math.min(maxZ,Math.floor(map.getZoom())-1));
 const n=2**z,x=((Math.floor(target.x*n)%n)+n)%n,y=Math.max(0,Math.min(n-1,Math.floor(target.y*n)));
 const keys=new Set();
 const add=(zz,xx,yy)=>{
  const key=zz+'/'+xx+'/'+yy;
  if(keys.has(key)||keys.size>=2)return;
  keys.add(key);fetchDemTile(zz,xx,yy,signal,'low').catch(()=>{})
 };
 add(z,x,y);
 if(z>minTerrainZoom)add(z-1,Math.floor(x/2),Math.max(0,Math.min(2**(z-1)-1,Math.floor(y/2))))
}
map.on('movestart',()=>{resetCameraMotion();sampleCameraMotion(0);stopWarmup()});
map.on('move',()=>{
 const want=desiredSatellite();
 if(warmController&&warmController.provider!==want)stopWarmup();
 if(rotating||(typeof map.isRotating==='function'&&map.isRotating()))return;
 sampleCameraMotion(100);scheduleMotionForecast()
});
map.on('zoom',()=>{
 if(!rotating&&!(typeof map.isRotating==='function'&&map.isRotating()))sampleCameraMotion(80)
});
map.on('moveend',()=>{
 sampleCameraMotion(0);
 const target=predictTarget(prefetchHorizon(),false);
 stopWarmup();
 if(target)scheduleWarmup(120);
 else if(!map.isMoving())scheduleWarmup(150)
});
map.on('rotatestart',()=>{rotating=true;resetCameraMotion();stopWarmup()});
map.on('rotateend',()=>{rotating=false;resetCameraMotion();stopWarmup()});
map.on('zoomanim',()=>{resetCameraMotion();stopWarmup()});
map.on('idle',()=>{scheduleWarmup(150);maybePrewarmEsri()});
async function warmNearby(target=null,allowMoving=false){
 const id=desiredSatellite();
 const manager=id?map.style?.tileManagers[id]:null;
 const mode=target?'forecast':'warm';
 if(!manager||(map.isMoving()&&!allowMoving)||(mode==='forecast'?!isSpeculationAllowed():!warmAllowed()))return;
 const has=key=>nearbyTiles.has(id==='hd'?'hd:'+key:key)||(id==='satellite'?reserve.has(key)||sentinelPending.has(key)||isRecentVisible(key):hdReserve.has(key)||hdPending.has(key));
 const minzoom=map.getSource(id)?.minzoom??0;
 const seen=new Set(),ancestors=[],border=[];
 let candidates=[];
 if(target){
  const preset=graphicsPreset(),detail=detailShift(),maxz=Math.min((preset.maxLevel??16)+Math.max(0,detail),providers[id].maxzoom);
  const tileZoom=(target.zoomAhead??map.getZoom())+Math.log2(512/preset.restTileSize);
  const z=Math.max(minzoom,Math.min(maxz,imageryLevel(tileZoom,(preset.lodBias||0)+detail)));
  const n=2**z,tx=((Math.floor(target.x*n)%n)+n)%n,ty=Math.max(0,Math.min(n-1,Math.floor(target.y*n)));
  const predicted=[];
  const add=(zz,col,row,kind)=>{
   if(zz<minzoom||zz>maxz)return;
   const nn=2**zz;if(row<0||row>=nn)return;
   const x=((col%nn)+nn)%nn,key=[zz,x,row].join('/');
   if(seen.has(key))return;
   seen.add(key);predicted.push({key,z:zz,col:x,row,kind})
  };
  const sx=target.vx>0?1:target.vx<0?-1:0,sy=target.vy>0?1:target.vy<0?-1:0;
  add(z,tx,ty,'target');
  if(sx||sy){
   add(z,tx+sx,ty+sy,'lead');
   add(z,tx+sx,ty,'lead');
   add(z,tx,ty+sy,'lead');
   add(z,tx+2*sx,ty+2*sy,'lead')
  }
  const steadyZoom=Math.abs(target.zoomVel??0)<=.4;
  if(steadyZoom){
   for(let level=1;level<=4;level++){
    const pz=z-level;if(pz<minzoom)break;
    add(pz,Math.floor(tx/(2**level)),Math.floor(ty/(2**level)),'parent')
   }
   for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
    if(!dx&&!dy)continue;
    add(z,tx+dx,ty+dy,'neighbor')
   }
  }
  const order={target:0,lead:1,parent:2,neighbor:3};
  predicted.sort((a,b)=>order[a.kind]-order[b.kind]||(a.kind==='parent'?a.z-b.z:0));
  const limit=allowMoving?Math.min(6,prefetchLimit()):prefetchLimit();
  for(const c of predicted){if(candidates.length>=limit)break;if(!has(c.key))candidates.push(c)}
 }else{
  const tiles=manager.getRenderableIds().map(tileId=>manager._inViewTiles.getTileById(tileId));
  for(const t of tiles)seen.add(t.tileID.canonical.z+'/'+t.tileID.canonical.x+'/'+t.tileID.canonical.y);
  // Coarser parents first: they cover the whole viewport during motion and zoom-out.
  for(const t of tiles){
   const {z,x,y}=t.tileID.canonical;
   for(let level=1;level<=4;level++){
    const pz=z-level;
    if(pz<minzoom)break;
    const shift=1<<level,px=Math.floor(x/shift),py=Math.floor(y/shift),key=[pz,px,py].join('/');
    if(seen.has(key))continue;
    seen.add(key);
    ancestors.push({key,z:pz,col:px,row:py})
   }
  }
  const pos=maplibregl.MercatorCoordinate.fromLngLat(map.transform.getCameraLngLat());
  for(const t of tiles){
   const {z,x,y}=t.tileID.canonical,n=1<<z;
   for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
    if(!dx&&!dy)continue;
    const col=(x+dx+n)%n,row=y+dy,key=[z,col,row].join('/');
    if(row<0||row>=n||seen.has(key))continue;
    seen.add(key);
    const delta=Math.abs(col+.5-pos.x*n);
    border.push({key,z,col,row,d:Math.hypot(Math.min(delta,n-delta),row+.5-pos.y*n)})
   }
  }
  const limit=networkSlow?2:(id==='satellite'?28:22);
  for(const c of ancestors.sort((a,b)=>a.z-b.z)){if(candidates.length>=limit)break;if(!has(c.key))candidates.push(c)}
  for(const c of border.sort((a,b)=>a.d-b.d)){if(candidates.length>=limit)break;if(!has(c.key))candidates.push(c)}
 }
 if(!candidates.length)return;
 const controller=warmController=new AbortController();
 controller.mode=mode;controller.provider=id;
 const signal=controller.signal;
 let warmed=0;
 const fetchPriority=mode==='forecast'?'auto':'low';
 perfInc('prefetch','passes');
 if(mode==='forecast'&&typeof schedulePredictedDem==='function'){
  demForecastAbort?.abort();
  const demController=demForecastAbort=new AbortController();
  controller.demController=demController;
  schedulePredictedDem(target,demController.signal)
 }
 const passOk=()=>!signal.aborted&&!document.hidden&&!connectionsConstrained()&&desiredSatellite()===id;
 const warmKey=async key=>{
  if(!passOk()||has(key))return false;
  try{
   if(id==='hd'){
    await readHD(key,signal,fetchPriority,mode);
    return hdReserve.has(key)
   }
   let buf=await cacheGet(key),origin=undefined;
   if(signal.aborted)return false;
   if(!buf){
    const meta={};
    buf=await readTile(key,signal,fetchPriority,true,undefined,meta);
    if(meta.newJob&&!meta.job?.shared&&!isRecentVisible(key))origin=mode;
   }
   if(signal.aborted)return false;
   return buf.byteLength>=SENTINEL_OCEAN_BYTES&&buf.byteLength<=256*1024&&reservePut('satellite',key,buf,origin)
  }catch{return false}
 };
 // Speculative tiles stay in a small RAM reserve until actually viewed.
 try{
  if(mode==='forecast'){
   let next=0;
   await Promise.all(Array.from({length:Math.min(3,candidates.length)},async()=>{
    while(passOk()){
     const i=next++;if(i>=candidates.length)break;
     if(await warmKey(candidates[i].key))warmed++
    }
   }))
  }else{
   for(const {key} of candidates){if(!passOk())break;if(await warmKey(key))warmed++}
  }
 }finally{
  if(warmController===controller)warmController=null;
  if(!passOk()){
   controller.abort();
   if(controller.demController&&demForecastAbort===controller.demController){demForecastAbort.abort();demForecastAbort=null}
  }
 }
 if(warmed&&typeof logEvent==='function')logEvent('debug','cache',(mode==='forecast'?'Прогнозная предзагрузка ':'Фоновая предзагрузка ')+(id==='hd'?'Esri':'Sentinel'),{source:id,mode,candidates:candidates.length,ancestors:ancestors.length,stored:warmed,reserve:id==='hd'?hdReserve.size:reserve.size,bytes:id==='hd'?hdReserveBytes:reserveBytes})
}
const NET_SAMPLE_WINDOW=8,NET_SLOW_ON=200,NET_SLOW_OFF=160,NET_MIN_SAMPLES=6;
let networkSlow=false,rasterNetMs=0,demNetMs=0,networkSamples=0;
const netRasterSamples=[],netDemSamples=[],netAllSamples=[];
function netMedian(list){
 const a=[...list].sort((x,y)=>x-y);
 return a.length?a[Math.floor((a.length-1)/2)]:0
}
function pushNetSample(list,ms){list.push(ms);if(list.length>NET_SAMPLE_WINDOW)list.shift()}
function networkSnapshot(){
 const c=connectionInfo();
 return {rasterMs:+rasterNetMs.toFixed(1),demMs:+demNetMs.toFixed(1),samples:networkSamples,slow:networkSlow,speculativeAllowed:isSpeculationAllowed(),effectiveType:c.effectiveType,saveData:c.saveData}
}
function resetNetworkState(){
 networkSlow=false;rasterNetMs=0;demNetMs=0;networkSamples=0;
 netRasterSamples.length=0;netDemSamples.length=0;netAllSamples.length=0
}
function onNetworkSlowChange(slow){
 if(slow){endZoomBurst();stopWarmup();stopForecast();esriWarmAbort?.abort()}
 else{drainTiles();scheduleWarmup(150)}
 if(typeof logEvent==='function')logEvent('info','cache','Сеть: '+(slow?'медленная — предзагрузка ограничена':'быстрая — предзагрузка восстановлена'),{slow,rasterMs:Math.round(rasterNetMs),demMs:Math.round(demNetMs),samples:networkSamples});
}
function recordNetworkSample(kind,ms){
 if(!Number.isFinite(ms)||ms<=0)return;
 networkSamples++;
 pushNetSample(netAllSamples,ms);
 if(kind==='dem'){pushNetSample(netDemSamples,ms);demNetMs=netMedian(netDemSamples)}
 else{pushNetSample(netRasterSamples,ms);rasterNetMs=netMedian(netRasterSamples)}
 const med=netMedian(netAllSamples);
 if(!networkSlow&&networkSamples>=NET_MIN_SAMPLES&&med>NET_SLOW_ON){networkSlow=true;onNetworkSlowChange(true)}
 else if(networkSlow&&networkSamples>=NET_MIN_SAMPLES&&med<NET_SLOW_OFF){networkSlow=false;onNetworkSlowChange(false)}
}
function tileFetchLimit(){return networkSlow?16:(ringZoom&&frameMs>45?16:24)}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){endZoomBurst();stopWarmup();stopForecast();esriWarmAbort?.abort()}
 else{drainTiles();scheduleWarmup(150)}
});
try{
 navigator.connection?.addEventListener?.('change',()=>{
  if(connectionsConstrained()){endZoomBurst();stopWarmup();stopForecast();esriWarmAbort?.abort()}
  else{drainTiles();scheduleWarmup(150)}
 })
}catch{}
// MapLibre decides which tiles cover the view. Rank network work from
// both providers together; keep speculative work out of the visible queue.
const tileQueue=[];
let activeTiles=0,frameMs=16,lastFrame=0;
map.on('render',()=>{
 const now=performance.now(),dt=now-lastFrame;lastFrame=now;
 if(dt>0&&dt<500){perfFrame(dt);if(map.isMoving()&&dt<200)frameMs=.8*frameMs+.2*dt}
});
// MapLibre has a FIFO in front of our protocol handlers. A ready tile
// should not wait behind network requests for the edge of the viewport.
function geoLoomImagePriority(url){
 const match=/^(hd|sentinel):\/\/(\d+\/\d+\/\d+)$/.exec(url);
 if(!match)return 0;
 const [,source,key]=match,hd=source==='hd';
 if((hd?hdReserve:reserve).has(key)||nearbyTiles.has(hd?'hd:'+key:key))return 2;
 return tileDistance(...key.split('/').map(Number))<.72?1:0
}
function tileDistance(z,x,y){
 const p=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()),n=2**z;
 const dx=Math.abs((p.x-Math.floor(p.x))*n-x-.5);
 return Math.hypot(Math.min(dx,n-dx),p.y*n-y-.5)
}
// Let all visible requests from a frame compete before spending connection slots.
let drainScheduled=false;
function scheduleTileDrain(){
 if(drainScheduled)return;
 drainScheduled=true;
 queueMicrotask(()=>{drainScheduled=false;drainTiles()})
}
function drainTiles(){
 const limit=tileFetchLimit();
 while(activeTiles<limit+2&&tileQueue.length){
  let best=0;
  for(let i=1;i<tileQueue.length;i++)if(tileQueue[i].rank<tileQueue[best].rank)best=i;
  if(activeTiles>=limit&&tileQueue[best].rank>=0)return;
  if(tileQueue[best].priority==='low'&&((map.isMoving()&&frameMs>35)||connectionsConstrained()||document.hidden))return;
  const job=tileQueue.splice(best,1)[0];
  job.signal.removeEventListener('abort',job.cancel);
  const started=performance.now();
  job.started=true;activeTiles++;
  perfInc('queue',job.priority,-1);perfInc('queue','started');
  perfMax('queue','maxActive',activeTiles);
  perfStats.queue.waitTotalMs+=started-job.enqueuedAt;perfInc('queue','waitSamples');
  fetch(job.url,{signal:job.signal,priority:job.priority,cache:job.transient?'no-store':'default'}).then(res=>{
   if(!res.ok)throw Error('Imagery HTTP '+res.status);
   job.until=tileExpiry(res,30);
   job.reusable=!!job.until||!res.headers.get('cache-control');
   return res.arrayBuffer()
  }).then(buf=>{
   const elapsed=performance.now()-started;
   perfStats.queue.networkTotalMs+=elapsed;perfInc('queue','networkSamples');perfInc('queue','completed');
   recordNetworkSample('raster',elapsed);
   job.resolve(buf)
  },err=>{
   if(err?.name==='AbortError'||job.signal.aborted)job.countAbort();else perfInc('queue','failed');
   job.reject(err)
  }).finally(()=>{activeTiles--;drainTiles()})
 }
}
function queueTile(url,key,signal,priority,owner){
 const p=priority==='high'||priority==='low'?priority:'auto';
 const [z,x,y]=key.split('/').map(Number);
 const distance=tileDistance(z,x,y);
 const point=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()),n=2**z;
 const focus=Math.floor((point.x-Math.floor(point.x))*n)===x&&Math.floor(point.y*n)===y;
 const rank=p==='low'?Infinity:focus?-2:p==='high'?-1:z<=8?distance*.3:distance;
 return new Promise((resolve,reject)=>{
  const job={url,key,signal,priority:p,rank,resolve,reject,started:false,abortCounted:false};
  if(owner){owner.request=job;job.transient=owner.transient}
  job.countAbort=()=>{if(!job.abortCounted){job.abortCounted=true;perfInc('queue','aborted')}};
  job.cancel=()=>{
   const i=tileQueue.indexOf(job);
   if(i>=0){tileQueue.splice(i,1);perfInc('queue',job.priority,-1)}
   if(!job.started)job.countAbort();
   reject(signal.reason)
  };
  signal.addEventListener('abort',job.cancel,{once:true});
  function enqueue(){
   if(!signal.aborted){
    job.enqueuedAt=performance.now();tileQueue.push(job);
    perfInc('queue','enqueued');perfInc('queue',job.priority);scheduleTileDrain()
   }
  }
  // Let fast fly-through tiles expire before they consume a connection.
  if(ringZoom&&!doubleZoom&&Math.abs(zoomSpeed)>2&&rank>1.5&&p==='auto'){
   const timer=setTimeout(enqueue,Math.min(220,Math.round(45*Math.abs(zoomSpeed))));
   signal.addEventListener('abort',()=>clearTimeout(timer),{once:true})
  }
  else enqueue()
 })
}
// Share compressed bytes, never the transferable buffer given to MapLibre.
const hdPending=new Map(),eoxPending=new Map();
function readHD(key,signal,priority,origin){return readTile(key,signal,priority,false,origin)}
async function readTile(key,signal,priority,eox,origin,meta){
 const pending=eox?eoxPending:hdPending;
 signal.throwIfAborted();
 const ready=!eox?reserveGet('hd',key):null;
 if(!eox){if(ready)consumePrefetch('hd',key);perfInc('cache',ready?'hdReserveHits':'hdReserveMisses')}
 if(ready)return ready.slice(0);
 let job=pending.get(key);
 if(job&&priority!=='low')job.priority=priority;
 const queued=job?.request;
 if(queued&&!queued.started&&queued.priority==='low'&&priority!=='low'){
  perfInc('queue','low',-1);
  queued.priority=priority==='high'?'high':'auto';
  queued.rank=queued.priority==='high'?-1:tileDistance(...key.split('/').map(Number));
  perfInc('queue',queued.priority);
  drainTiles()
 }
 if(!job){
  if(meta)meta.newJob=true;
  const [z,x,y]=key.split('/');
  const url=eox?sentinelUrl(z,x,y):providers.hd.url.replace('{z}',z).replace('{y}',y).replace('{x}',x);
  const controller=new AbortController(),epoch=cacheEpoch;
  job={controller,priority,users:0,transient:origin==='export'};
  pending.set(key,job);
  job.promise=(async()=>{
   const diskKey='hd:'+key;
   if(!eox&&!job.transient){
    const cached=await cacheGet(diskKey);
    controller.signal.throwIfAborted();
    if(cached){
     const until=cacheIndex.get(diskKey)?.until;
     if(until){
      bufferExpiry.set(cached,until);
      reservePut('hd',key,cached,origin)
     }
     return cached
    }
   }
   const buf=await queueTile(url,key,controller.signal,job.priority,job);
   if(!eox&&!job.transient&&job.request.reusable&&epoch===cacheEpoch&&!controller.signal.aborted&&
      buf.byteLength>=500&&buf.byteLength<=262144&&new Uint8Array(buf)[0]===255){
    if(job.request.until)cachePut(diskKey,buf,job.request.until);
    else nearbyTiles.keep(diskKey,buf,Infinity)
   }
   if(!job.transient&&!eox&&job.request.reusable&&epoch===cacheEpoch&&!controller.signal.aborted&&buf.byteLength&&buf.byteLength<=256*1024){
    reservePut('hd',key,buf,origin&&!job.shared?origin:undefined);
    if(job.request.until)bufferExpiry.set(buf,job.request.until)
   }
   return buf
  })().finally(()=>{if(pending.get(key)===job)pending.delete(key)})
 }
 job.users++;
 if(job.users>1)job.shared=true;
 if(meta)meta.job=job;
 let released=false;
 const release=()=>{
  if(released)return;
  released=true;
  job.users--;
  if(job.users===0&&pending.get(key)===job){
   pending.delete(key);job.controller.abort()
  }
 };
 signal.addEventListener('abort',release,{once:true});
 try{
  const buf=await job.promise;
  signal.throwIfAborted();
  const copy=buf.slice(0);
  if(eox)bufferExpiry.set(copy,job.request.reusable?(job.request.until||Date.now()+30*86400000):0);
  return copy
 }finally{signal.removeEventListener('abort',release);release()}
}
maplibregl.addProtocol('hd',async({url},controller)=>{
 const m=url.match(/^hd:\/\/(\d+\/\d+\/\d+)$/);
 if(!m)throw Error('Некорректный адрес Esri');
 return {data:await readHD(m[1],controller.signal,'auto')}
});

// One central tile per upcoming level. Cancel stale predictions without
// cancelling a visible request which has since joined the same transfer.
const predictions=new Map();
let lastZoom=0,zoomSpeed=0,lastZoomTime=0;
function stopForecast(){
 if(stopForecastTimer){clearTimeout(stopForecastTimer);stopForecastTimer=0}
 for(const job of predictions.values()){if(!job.signal.aborted){perfInc('prefetch','aborted');job.abort()}}
 predictions.clear()
}
map.on('zoomstart',()=>{
 if(stopForecastTimer){clearTimeout(stopForecastTimer);stopForecastTimer=0}
 lastZoom=map.getZoom();lastZoomTime=performance.now();zoomSpeed=0
});
map.on('zoom',()=>{
 const id=desiredSatellite();
 if(!ringZoom||!id){stopForecast();return}
 const zoom=map.getZoom(),previous=lastZoom;lastZoom=zoom;
 const now=performance.now();
 zoomSpeed=(zoom-previous)*1000/Math.max(1,now-lastZoomTime);
 lastZoomTime=now;
 const direction=Math.sign(zoom-previous);
 if(zoom===previous)return;
 if(document.hidden||connectionsConstrained()){stopForecast();return}
 const preset=graphicsPreset(),detail=detailShift(),maxLevel=(preset.maxLevel??16)+Math.max(0,detail),tileZoom=zoom+Math.log2(512/(id==='hd'?hdTileSize():preset.restTileSize));
 const z=Math.min(Math.round(maxLevel),providers[id].maxzoom,imageryLevel(tileZoom,preset.lodBias+detail)+direction);
 if(id==='satellite'&&z<ONLINE_MIN_ZOOM)return;
 if(z<1)return;
 const n=2**z,p=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
 const key=[z,((Math.floor(p.x*n)%n)+n)%n,Math.min(n-1,Math.max(0,Math.floor(p.y*n)))].join('/');
 const token=id+':'+key;
 if(predictions.has(token))return;
 let sameLevel=false;
 for(const [old,job] of predictions){
  if(job.source===id&&job.level===z){sameLevel=true;continue}
  if(job.source!==id||Math.abs(job.level-z)>1){
   if(!job.signal.aborted){perfInc('prefetch','aborted');job.abort()}
   predictions.delete(old)
  }
 }
 if(sameLevel)return;
 const controller=new AbortController();
 controller.level=z;
 controller.source=id;
 predictions.set(token,controller);
 const task=id==='hd'?readHD(key,controller.signal,'high','forecast'):predictSentinel(key,controller.signal);
 task.catch(()=>{}).finally(()=>{if(predictions.get(token)===controller)predictions.delete(token)})
});
async function predictSentinel(key,signal){
 if(reserve.has(key)||sentinelPending.has(key)||isRecentVisible(key)||cacheIndex.has(key))return;
 const meta={};
 const buf=await readTile(key,signal,'high',true,undefined,meta);
 if(signal.aborted||!meta.newJob||meta.job?.shared||isRecentVisible(key)||buf.byteLength<SENTINEL_OCEAN_BYTES||buf.byteLength>256*1024)return;
 reservePut('satellite',key,buf,'forecast')
}
// When zooming through 130–100 km in "both" mode, warm Esri tiles for the
// visible view so the automatic switch at 100 km has them ready.
function maybePrewarmEsri(){
 if(!map.style?._loaded)return;
 if(esriWarmBusy){esriWarmAgain=true;return}
 if(!isSpeculationAllowed()||preferences.base!=='satellite'||satelliteMode()!=='both'||map.getSource('hd'))return;
 const alt=cameraAltitude();
 if(!(Number.isFinite(alt)&&alt<=ESRI_PREWARM_ALTITUDE&&alt>ESRI_ALTITUDE))return;
 prewarmEsri().catch(()=>{})
}
async function prewarmEsri(){
 const manager=map.style.tileManagers.satellite;
 if(!manager||map.isMoving()||!isSpeculationAllowed())return;
 const seen=new Set(),todo=[];
 for(const id of manager.getRenderableIds()){
  const t=manager._inViewTiles.getTileById(id);
  if(!t?.hasData?.())continue;
  const {z,x,y}=t.tileID.canonical,key=[z,x,y].join('/');
  if(seen.has(key))continue;
  seen.add(key);
  if(!hdReserve.has(key)&&!nearbyTiles.has('hd:'+key))todo.push({key,distance:tileDistance(z,x,y)})
 }
 if(!todo.length)return;
 esriWarmBusy=true;esriWarmAgain=false;
 const controller=esriWarmAbort=new AbortController(),signal=controller.signal;
 let added=0;
 try{
  for(const {key} of todo.sort((a,b)=>a.distance-b.distance).slice(0,12)){
   if(signal.aborted)break;
   try{
    await readHD(key,signal,'low','warm');
    if(hdReserve.has(key))added++;
   }catch{continue}
  }
 }finally{
  esriWarmBusy=false;
  if(esriWarmAgain&&!signal.aborted){esriWarmAgain=false;maybePrewarmEsri()}
 }
 if(added&&typeof logEvent==='function')logEvent('debug','cache','Предзагрузка Esri перед переключением',{stored:added,reserve:hdReserve.size,altitude:Math.round(cameraAltitude())})
}
map.on('zoom',maybePrewarmEsri);
map.on('move',maybePrewarmEsri);
map.on('moveend',maybePrewarmEsri);
const SENTINEL_BLANK=500,SENTINEL_OCEAN_BYTES=5000;
async function esriTileBuffer(z,x,y,signal){
 try{
  const buf=await readHD([z,x,y].join('/'),signal,'auto');
  return buf.byteLength>=SENTINEL_BLANK?buf:null
 }catch{return null}
}
async function cropSentinelParent(parent,scale,dx,dy){
 const bmp=await createImageBitmap(new Blob([parent],{type:'image/jpeg'}));
 try{
  const size=bmp.width/scale;
  const cv=new OffscreenCanvas(256,256),ctx=cv.getContext('2d');
  ctx.imageSmoothingEnabled=true;
  ctx.drawImage(bmp,dx*size,dy*size,size,size,0,0,256,256);
  return await (await cv.convertToBlob({type:'image/jpeg',quality:.9})).arrayBuffer()
 }finally{bmp.close()}
}
// EOX water-only tiles arrive as jagged solid-blue placeholders or with
// mismatched tones. Use Esri World Imagery for them; keep EOX parent crop
// as a fallback when Esri is unavailable.
async function sentinelTileBuffer(z,x,y,signal,origin={}){
 const buf=await readTile([z,x,y].join('/'),signal,'auto',true);
 if(buf.byteLength>=SENTINEL_OCEAN_BYTES)return buf;
 // Strict Sentinel-only mode must not contact Esri; crop EOX parent instead.
 if(satelliteMode()!=='sentinel'){
  const esri=await esriTileBuffer(z,x,y,signal);
  if(esri){origin.esri=true;return esri}
 }
 if(buf.byteLength>=SENTINEL_BLANK||z<=0)return buf;
 for(let level=1;z-level>=0;level++){
  const scale=2**level,pz=z-level,px=Math.floor(x/scale),py=Math.floor(y/scale);
  let parent;
  try{parent=await readTile([pz,px,py].join('/'),signal,'auto',true)}
  catch{signal.throwIfAborted();continue}
  if(parent.byteLength<SENTINEL_BLANK)continue;
  try{
   const out=await cropSentinelParent(parent,scale,x-px*scale,y-py*scale);
   if(out.byteLength>=SENTINEL_BLANK)return out
  }catch{}
 }
 return buf
}
maplibregl.addProtocol('sentinel',async({url},controller)=>{
 const m=url.match(/^sentinel:\/\/(\d+)\/(\d+)\/(\d+)$/);
 if(!m)throw Error('Некорректный адрес снимка');
 const key=m[1]+'/'+m[2]+'/'+m[3];
 const epoch=cacheEpoch,ready=reserveGet('satellite',key);
 perfInc('cache',ready?'reserveHits':'reserveMisses');
 if(ready){
  consumePrefetch('satellite',key);
  cachePut(key,ready.slice(0),bufferExpiry.get(ready));return {data:ready.slice(0)}
 }
 const cached=await cacheGet(key);
 controller.signal.throwIfAborted();
 if(cached?.byteLength){noteRecentVisible(key);return {data:cached}};
 sentinelPending.add(key);
 try{
  const origin={};
  const buf=await sentinelTileBuffer(+m[1],+m[2],+m[3],controller.signal,origin);
  controller.signal.throwIfAborted();
  if(!origin.esri&&epoch===cacheEpoch&&buf.byteLength>=SENTINEL_BLANK&&bufferExpiry.get(buf)>Date.now())
   cachePut(key,buf.slice(0),bufferExpiry.get(buf));
  noteRecentVisible(key);
  return {data:buf}
 }finally{sentinelPending.delete(key)}
});
let indexReady=false;
const viewCache=lastViewCache();
const cacheLoaded=cacheInit().finally(()=>{indexReady=true});
const ESRI_ALTITUDE=100000,ESRI_PREWARM_ALTITUDE=130000;
const OVERVIEW_MAX_ZOOM=6,ONLINE_MIN_ZOOM=OVERVIEW_MAX_ZOOM+1;
// Raster layers below a fully opaque, full-coverage raster (opacity >= 99.5%)
// cannot contribute to the frame. Keep them unmounted so hidden 256/512px
// pyramids do not load, consume GPU memory and invalidate terrain textures.
function paperRasterAlpha(id){
 return typeof paperAlpha==='function'?paperAlpha(id):(OPEN_RASTERS[id]?.opacity??100)
}
function rasterCoverState(){
 const candidates=[{id:'night',on:!!preferences.night,opacity:Number(preferences.nightOpacity??65)/100,opaque:false},
  {id:'worldcover',on:!!preferences.worldcover,opacity:Number(preferences.worldcoverOpacity??60)/100,opaque:false}];
 for(const id of paperLayers)if(preferences[id])candidates.push({id,on:true,opacity:paperRasterAlpha(id)/100,opaque:OPEN_RASTERS[id]?.opaque===true});
 const stack=LayerStack.ordered(candidates,preferences.stackOrder);
 let top=stack.length-1;
 while(top>=0&&!(stack[top].opaque&&stack[top].opacity>=.995))top--;
 const covered=new Set();
 for(let i=0;i<top;i++)if(stack[i].on)covered.add(stack[i].id);
 // Base satellite layers are always below paper overlays.
 const baseCovered=top>=0;
 const topId=top>=0?stack[top].id:null;
 return {covered,baseCovered,topId,key:(baseCovered?'B':'b')+':'+topId+':'+[...covered].sort().join(',')}
}
let lastRasterCoverKey='';
function rasterCoverageChanged(){return map.style?._loaded&&rasterCoverState().key!==lastRasterCoverKey}
function baseRasterId(){
 const base=preferences.base,zoom=map.getZoom();
 if(base!=='satellite')return null;
 const mode=satelliteMode();
 if(mode==='esri')return 'hd';
 if(mode==='both'){
  const alt=cameraAltitude();
  if(Number.isFinite(alt)?alt<=ESRI_ALTITUDE:zoom>=9)return 'hd'
 }
 return zoom>OVERVIEW_MAX_ZOOM?'satellite':null
}
function desiredSatellite(){
 if(rasterCoverState().baseCovered)return null;
 return baseRasterId()
}
let retireOldSource=null;
function cancelRetire(remove){
 if(!retireOldSource)return;
 const old=retireOldSource;retireOldSource=null;
 clearInterval(old.timer);map.off('idle',old.onIdle);
 if(remove&&map.getSource(old.id)&&desiredSatellite()!==old.id)raster(old.id,false);
 else if(map.style?.tileManagers[old.id]===old.manager)old.manager?.resume()
}
function finishRetire(){
 const old=retireOldSource;
 if(!old||desiredSatellite()===old.id){cancelRetire(false);return}
 cancelRetire(true);maybePrewarmEsri()
}
function scheduleRetire(id){
 cancelRetire(false);
 // Keep the fallback underneath, including after a quick reversal.
 const activeId=desiredSatellite();
 if(activeId&&map.getLayer(activeId)&&map.style._order?.indexOf(id)>map.style._order?.indexOf(activeId))map.moveLayer(id,activeId);
 const started=performance.now();
 const check=()=>{
  if(!retireOldSource||retireOldSource.id!==id||!map.style?._loaded)return;
  const active=desiredSatellite();
  if(active===id){cancelRetire(false);return}
  if(!active||!map.getSource(active)||map.isSourceLoaded(active)||performance.now()-started>8000)finishRetire()
 };
 // Retain already loaded textures without competing for the next view's slots.
 const manager=map.style.tileManagers[id];
 manager?.pause();
 retireOldSource={id,manager,onIdle:check,timer:setInterval(check,120)};
 map.once('idle',check)
}
map.on('webglcontextlost',()=>{
 cancelRetire(false);
 clearTimeout(retryTimer);retryTimer=0;
 stopWarmup();stopForecast();esriWarmAbort?.abort()
});
function satelliteDetail(){
 const want=desiredSatellite();
 if(want!=='satellite'||(warmController&&warmController.provider!==want))stopWarmup();
 if(want!=='satellite'||satelliteMode()!=='both')esriWarmAbort?.abort();
 if(!want)stopForecast();
 // Keep a regional image between the world tile and fine detail.
 if(want==='hd'&&!map.getSource('hdMid')){
  map.addSource('hdMid',{type:'raster',tiles:['hd://{z}/{x}/{y}'],tileSize:256,maxzoom:8,attribution:providers.hd.attribution});
  map.addLayer({id:'hdMid',source:'hdMid',type:'raster',minzoom:10,paint:{'raster-fade-duration':0}},map.getLayer('hd')?'hd':layerBefore('hd'))
 }else if(want!=='hd'&&map.getSource('hdMid'))raster('hdMid',false);
 if(!want){
  cancelRetire(true);
  for(const id of ['satellite','hd'])if(map.getSource(id))raster(id,false);
  return
 }
 if(!map.getSource(want))raster(want,true);
 if(retireOldSource&&retireOldSource.id===want)cancelRetire(false);
 const other=want==='satellite'?'hd':'satellite';
 if(map.getSource(other)){
  if(want==='satellite'&&satelliteMode()==='sentinel'){
   if(retireOldSource&&retireOldSource.id===other)cancelRetire(true);
   else raster(other,false)
  }else if(!retireOldSource||retireOldSource.id!==other)scheduleRetire(other)
 }else if(retireOldSource&&retireOldSource.id!==other)cancelRetire(true)
}
// Pitch and latitude change displayed altitude even at a constant zoom.
map.on('move',()=>{
 if(!map.style?._loaded||preferences.base!=='satellite'||!map.getLayer('land'))return;
 const want=desiredSatellite();
 if(want&&(!map.getSource(want)||retireOldSource?.id===want))satelliteDetail()
});
map.on('moveend',()=>{if(map.style?._loaded&&map.getLayer('land'))satelliteDetail()});
function refreshSatellite(){
 clearTimeout(retryTimer);retryTimer=0;
 for(const id of ['hd','hdBase','hdMid','satellite','worldcover',...paperLayers]){
  const manager=map.style?.tileManagers[id];
  if(manager)retryFailedTiles(manager)
 }
}
function retryFailedTiles(manager){
  let count=0;
  // MapLibre treats expired tiles as drawable. Failed tiles have no texture,
  // so retry them as initial loads and leave successful tiles untouched.
  for(const key of manager.getIds()){
   if(manager.getTileByID(key)?.state==='errored'){
    manager._reloadTile(key,'loading');count++
   }
  }
  return count
}
// Retry failed requests in place. Keep successful and in-flight tiles,
// camera, history and unsaved drawings intact.
let nextTileRefresh=0;
function refreshMapTiles(){
 if(!map.style?._loaded||performance.now()<nextTileRefresh)return;
 nextTileRefresh=performance.now()+1200;
 stopWarmup();stopForecast();
 clearTimeout(retryTimer);retryTimer=0;
 if(preferences.terrain&&!terrainActive)updateTerrain();
 if(preferences.base==='satellite')satelliteDetail();
 let count=0;
 for(const manager of Object.values(map.style.tileManagers)){
  if(manager.used||manager.usedForTerrain)count+=retryFailedTiles(manager)
 }
 refreshOSM();
 clearFootprints();
 map.terrain?.tileManager.freeRtt();
 map._update(true);
 map.triggerRepaint();
 notify(count?'Повторная загрузка участков карты: '+count:'Обновление видимых участков карты','refreshTiles')
}

window.addEventListener('online',()=>{
 refreshSatellite();
 if(typeof refreshOSM==='function')refreshOSM();
 if(typeof contourActive!=='undefined'&&contourActive&&typeof scheduleContours==='function')scheduleContours(0)
});

function tileFailure(id,error){
 if(!map.getSource(id))return;
 if(['hd','hdBase','hdMid','satellite','worldcover'].includes(id)||paperLayers.includes(id)){
  // Keep successful tiles visible while failed requests wait for a retry.
  if(retryTimer)return;
  const delay=[4,12,30][Math.min(retryStep++,2)];
  retryTimer=setTimeout(refreshSatellite,delay*1000);
  const name={hd:'Esri',hdBase:'Esri',hdMid:'Esri',satellite:'Sentinel-2',worldcover:'WorldCover'}[id]||OPEN_RASTERS[id]?.title||id;
  const message=name+' · Ошибка загрузки тайлов. Автоматический повтор через '+delay+' с.';
  if(typeof logIssue==='function')logIssue('tile',message,error||null,{layer:id,retry:delay});
  notify(message,'raster')
 }else{
  preferences.night=false;applyLayers();
  const message='VIIRS · Ошибка загрузки тайлов. Слой ночных огней отключён.';
  if(typeof logIssue==='function')logIssue('tile',message,error||null,{layer:'night'});
  notify(message,'night')
 }
}
map.on('sourcedata',e=>{if((['hd','hdBase','hdMid','satellite','worldcover'].includes(e.sourceId)||paperLayers.includes(e.sourceId))&&!retryTimer&&e.isSourceLoaded&&retryStep)retryStep=0});
function handleTileError(e){
 const id=e.sourceId||e.tile?.source;
 if(id==='osm'){
  if(e.error?.name!=='AbortError'&&!osmWarning){
   osmWarning=true;
   const message='OpenStreetMap · Часть векторных тайлов недоступна.';
   if(typeof logIssue==='function')logIssue('tile',message,e.error||null,{sourceId:'osm'});
   notify(message,'osm')
  }
  return true
 }
 if(id!=='hdBase'&&id!=='hdMid'&&!Object.hasOwn(providers,id))return false;
 const style=map.style;
 if(style?._loaded&&e.error?.name!=='AbortError')setTimeout(()=>{
  if(map.style===style)tileFailure(id,e.error)
 },0);
 return true
}
function restoreImagery(){
 for(const id of ['satellite','hd'])if(map.getSource(id))configureRasterLod(id)
}
function configureRasterLod(id){
 const source=map.getSource(id);
 if(id==='satellite')source.calculateTileZoom=(zoom,d,h,c,fov)=>{
  const level=viewLod(zoom,d,h,c,fov);
  if(!ringZoom||doubleZoom)return level;
  const fast=Math.abs(zoomSpeed)>2;
  return (fast||frameMs>35)&&d>c*(fast?.32:1)?level-1:level
 };
 if(id==='hd')source.calculateTileZoom=esriLod
 if(id==='hd'||id==='satellite')source.geoLoomPrioritize=prioritizeSlope
}
function raster(id,active){
 if(window.CustomLayers?.render(id,active))return;
 const config=providers[id];
 if(!active){
  if(map.getLayer(id))map.removeLayer(id);
  if(map.getSource(id))map.removeSource(id);
  return
 }
 if(!map.getSource(id)){
  const sat=id==='satellite'||id==='hd';
  const preset=graphicsPreset();
  const coarse=map.isMoving()&&!sat;
  const tileSize=id==='hd'?hdTileSize():(sat?(coarse?preset.zoomTileSize:preset.restTileSize):(config.tileSize||256));
  map.addSource(id,{type:'raster',minzoom:id==='hd'?0:(sat?ONLINE_MIN_ZOOM:(config.minzoom??0)),tiles:[id==='satellite'?'sentinel://{z}/{x}/{y}':id==='hd'?'hd://{z}/{x}/{y}':config.url],scheme:config.scheme??'xyz',maxzoom:config.maxzoom,tileSize,attribution:config.attribution,...(config.bounds?{bounds:config.bounds}:{})});
  configureRasterLod(id);
  // Zoom changes recreate the base tiles while overlays stay mounted.
  map.addLayer({id,type:'raster',source:id,paint:{'raster-fade-duration':sat?0:(config.fade??120),'raster-resampling':config.resampling??'linear'}},layerBefore(id))
 }
 if(id==='night')map.setPaintProperty('night','raster-opacity',Number($('nightOpacity').value)/100)
 if(id==='worldcover')map.setPaintProperty('worldcover','raster-opacity',Number($('worldcoverOpacity').value)/100)
 if(config.paper)map.setPaintProperty(id,'raster-opacity',paperAlpha(id)/100)
}
function syncRasterOverlays(){
 const covered=rasterCoverState().covered;
 for(const id of paperLayers){
  const wanted=!!preferences[id],on=wanted&&!covered.has(id);
  const input=$(id);if(input)input.checked=wanted;
  raster(id,on);
 }
}
// Esri's public coverage index is global. No viewport coordinates are sent.
// Treat every contributor name as untrusted text, including in printed maps.
let imageryContributors=[],creditsPending=false,creditsRetryAt=0;
function regionalCredits(contributors,bounds,z){
 const levels=Array.isArray(z)?z:[z];
 const south=bounds.getSouth(),north=bounds.getNorth(),west=bounds.getWest(),east=bounds.getEast();
 const end=east<west?east+360:east;
 const names=new Set();
 for(const entry of contributors){
  if(typeof entry?.attribution!=='string'||entry.attribution.length>300||!Array.isArray(entry.coverageAreas))continue;
  const visible=entry.coverageAreas.some(area=>{
   if(!Array.isArray(area?.bbox)||area.bbox.length!==4||!area.bbox.every(Number.isFinite)||
     !levels.some(level=>area.zoomMin<=level&&level<=area.zoomMax))return false;
   const [s,w,n,e]=area.bbox;
   return s<=north&&n>=south&&[-360,0,360].some(offset=>w+offset<=end&&e+offset>=west)
  });
  const name=entry.attribution.replace(/[<>]/g,'').trim();
  if(visible&&name&&!['Earthstar Geographics','Vantor','Esri'].includes(name))names.add(name)
 }
 return [...names].join(', ')
}
function esriCreditText(){
 if(!imageryContributors.length)return '';
 const levels=new Set();
 for(const id of ['hd','hdMid','hdBase']){
  const manager=map.style?.tileManagers?.[id];
  if(!manager?.used)continue;
  for(const key of manager.getRenderableIds()){
   const z=manager._inViewTiles.getTileById(key)?.tileID?.canonical?.z;
   if(Number.isInteger(z))levels.add(z)
  }
 }
 if(!levels.size)levels.add(Math.min(19,Math.max(0,Math.round(map.getZoom()+1))));
 return regionalCredits(imageryContributors,map.getBounds(),[...levels])
}
async function loadImageryCredits(){
 if(creditsPending||imageryContributors.length||Date.now()<creditsRetryAt)return;
 creditsPending=true;
 try{
  const res=await fetch('https://static.arcgis.com/attribution/World_Imagery?f=json',
   {credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
  if(!res.ok)throw Error('HTTP '+res.status);
  const data=await res.json();
  if(!Array.isArray(data.contributors)||!data.contributors.length)throw Error('World Imagery');
  imageryContributors=data.contributors;
  syncMapCredits()
 }catch{creditsRetryAt=Date.now()+60000}
 finally{creditsPending=false}
}
function sceneCredits(){
 const credits=[];
 if(preferences.terrain&&preferences.oceanSurface!==false&&preferences.oceanOpacity!==0)
  credits.push('Маска океана © OpenStreetMap contributors · ODbL 1.0');
 if(preferences.space!==false)credits.push('NASA SVS · ESA/Gaia/DPAC');
 if(preferences.cloudMode==='live')credits.push('Matt Eason · Contains modified EUMETSAT data');
 return credits
}
function syncMapCredits(){
 if(!map.style?._loaded)return;
 const credits=sceneCredits();
 if(typeof Route!=='undefined'&&Route.attribution())credits.push(Route.attribution());
 if((map.getLayer('contours')||map.getLayer('slope'))&&!map.getTerrain())credits.push(terrainAttribution());
 if(['hd','hdBase','hdMid'].some(id=>map.getLayer(id)&&map.getLayoutProperty(id,'visibility')!=='none')){
  loadImageryCredits();
  const names=esriCreditText();
  if(names)credits.push(names.replaceAll('&','&amp;'))
 }
 mapCredits.options.customAttribution=credits;
 mapCredits._updateAttributions()
}
map.on('moveend',syncMapCredits);
map.on('idle',syncMapCredits);
function applyImagery(){
 const id=preferences.base,night=!!preferences.night,wc=!!preferences.worldcover,sat=id==='satellite',paper=paperLayers.some(key=>preferences[key]);
 const cover=rasterCoverState();lastRasterCoverKey=cover.key;
 const vectorsOn=typeof OPEN_VECTORS!=='undefined'&&Object.keys(OPEN_VECTORS).some(key=>preferences[key]);
 document.body.classList.toggle('onlineMap',sat||paper||usesOSM()||!!preferences.water||night||wc||vectorsOn||!!preferences.terrain);
 $('night').checked=night;
 $('worldcover').checked=wc;
 $('worldcoverOpacity').value=preferences.worldcoverOpacity??60;$('wcPercent').textContent=$('worldcoverOpacity').value+'%';
 $('layersBtn').title='Карта и слои · '+baseNames[id];
 for(const n of Object.keys(baseNames)){
  $(n).classList.toggle('on',id===n);$(n).setAttribute('aria-pressed',String(n===id))
 }
 const mode=satelliteMode();
 const sub=$('satellite').querySelector('small');
 if(sub)sub.textContent=mode==='sentinel'?'Sentinel-2 · EOX 2016':satelliteModeLabels[mode];
 show(['overview'],sat&&mode!=='esri');
 // Keep a single world tile behind the detail layer across camera jumps.
 if(sat&&mode==='esri'&&!cover.baseCovered){
  if(!map.getSource('hdBase')){
   map.addSource('hdBase',{type:'raster',tiles:['hd://{z}/{x}/{y}'],tileSize:256,maxzoom:0,attribution:providers.hd.attribution});
   map.addLayer({id:'hdBase',source:'hdBase',type:'raster',paint:{'raster-fade-duration':0}},'overview')
  }
 }else{
  stopForecast();
  if(map.getSource('hdBase'))raster('hdBase',false)
 }
 // Natural Earth water is only the low-zoom fallback; detailed OSM Shortbread
 // water polygons/rivers and their labels take over from z4/z9.
 map.setLayerZoomRange('rivers',2,sat?9:24);
 map.setLayerZoomRange('lakes',2,sat?6:24);
 loadVisibleWater();
 show(['land'],!sat);
 if(!sat)loadNaturalEarth('land').catch(()=>{});
 map.setPaintProperty('sea','background-color',sat?'#020617':'#28556f');
 satelliteDetail();syncRasterOverlays();raster('night',night&&!cover.covered.has('night'));raster('worldcover',wc&&!cover.covered.has('worldcover'));
 map.setPaintProperty('rivers','line-opacity',sat?['interpolate',['linear'],['zoom'],7,1,9,0]:1);
 map.setPaintProperty('lakes','fill-opacity',sat?['interpolate',['linear'],['zoom'],4,1,6,0]:(night ? .18 : 1));
 map.setPaintProperty('cities','text-color',['match',['get','kind'],'water',sat||night?'#b9e2ff':'#1f5f8f','relief',sat||night?'#ffe2b5':'#6f5a45','land',sat||night?'#cdeec6':'#3f6b4a',sat||night?'#ffffff':'#152b36']);
 map.setPaintProperty('cities','text-halo-color',sat||night?'#102136':'#f1f3e7');
 map.setPaintProperty('borders','line-color',sat||night?'#f7f5de':'#493b45');
 window.OpenMeteo?.sync();syncTerrain();syncOSM();syncWorld3d();syncSlope();syncContours();syncMapCredits();if(typeof syncOpenVectorLayers==='function')syncOpenVectorLayers();level();
 if(typeof normalizeDrapeOrder==='function')normalizeDrapeOrder()
}
for(const id of Object.keys(baseNames))$(id).onclick=()=>{preferences.base=id;applyLayers()};
$('night').onchange=()=>{preferences.night=$('night').checked;applyLayers()};
$('nightOpacity').value=preferences.nightOpacity||65;
$('nightOpacity').oninput=()=>{
 if(map.getLayer('night'))map.setPaintProperty('night','raster-opacity',Number($('nightOpacity').value)/100)
};
$('nightOpacity').onchange=()=>{preferences.nightOpacity=$('nightOpacity').value;applyLayers()};
$('worldcover').onchange=()=>{preferences.worldcover=$('worldcover').checked;applyLayers()};
$('worldcoverOpacity').oninput=()=>{
 $('wcPercent').textContent=$('worldcoverOpacity').value+'%';
 if(map.getLayer('worldcover'))map.setPaintProperty('worldcover','raster-opacity',Number($('worldcoverOpacity').value)/100)
};
$('worldcoverOpacity').onchange=()=>{preferences.worldcoverOpacity=$('worldcoverOpacity').value;applyLayers()};
$('sourcesBtn').onclick=()=>$('sourcesDialog').showModal();
$('closeSources').onclick=()=>$('sourcesDialog').close();
document.addEventListener('click',e=>{
 const external=e.target.closest('#sourcesDialog a');
 if(external)external.target='_blank';
 if(e.target.closest('.maplibregl-ctrl-attrib a')){e.preventDefault();$('sourcesDialog').showModal()}
},true);
// Last script in both entry points. Run once in either load order.
const atlasReady=Promise.all([mapReady,loadLibrary()]).then(()=>{
 setupDrawing();
 setupSettings();renderUserLayers();
 syncTheme();
 applySettings();
 applyLayers();
 if(typeof normalizeDrapeOrder==='function')normalizeDrapeOrder();
 atlasInitialized=true;
 document.body.inert=false;
 const kickNaturalEarth=()=>requestAnimationFrame(()=>setTimeout(startNaturalEarth,0));
 if(map.loaded())kickNaturalEarth();
 else{map.once('idle',kickNaturalEarth);setTimeout(kickNaturalEarth,1500)}
}).catch(error=>{window.onerror(error.message);throw error});
const creditObserver=new ResizeObserver(([entry])=>{
 document.documentElement.style.setProperty('--creditGap',Math.max(0,entry.contentRect.height-16)+'px')
});
creditObserver.observe(document.querySelector('.maplibregl-ctrl-attrib'));
