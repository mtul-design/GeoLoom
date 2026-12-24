const providers={
 satellite:{maxzoom:14,url:'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg',
 attribution:'<a href="https://maps.eox.at/">EOX::Maps</a> · EOxCloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016) · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>',exportAllowed:false},
 night:{maxzoom:8,url:'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_CityLights_2012/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
 attribution:'VIIRS 2012 · NASA Earth Observatory / NOAA via NASA GIBS',exportAllowed:false}
};
const TILE_LIMIT=500*1024*1024,BLANK_PNG=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0)).buffer;
let satelliteOffline=false,retryTimer=0,retryStep=0,tileDBPromise=null,cacheBytes=0,cacheCount=0;
function tileDB(){
 if(tileDBPromise)return tileDBPromise;
 tileDBPromise=new Promise(resolve=>{
  try{
   const req=indexedDB.open('geoloom-tiles-xyz',1);
   req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('tiles'))db.createObjectStore('tiles');if(!db.objectStoreNames.contains('meta'))db.createObjectStore('meta')};
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>resolve(null)
  }catch{resolve(null)}
 });
 return tileDBPromise
}
function idbReq(r){return new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function cacheStatus(){
 const el=$('cacheStatus');
 if(el)el.textContent='Офлайн-кэш Sentinel: '+(cacheBytes/1048576).toFixed(1)+' / 500 МБ'+(cacheCount?' · '+cacheCount+' тайлов':'')
}
async function cacheInit(){
 const db=await tileDB();if(!db)return;
 try{const total=(await idbReq(db.transaction('meta').objectStore('meta').get('sentinelTotal')))||0;cacheBytes=total;const n=(await idbReq(db.transaction('meta').objectStore('meta').get('sentinelCount')))||0;cacheCount=n}catch{}
 cacheStatus()
}
async function cacheGet(key){
 const db=await tileDB();if(!db)return null;
 try{return await idbReq(db.transaction('tiles').objectStore('tiles').get(key))||null}catch{return null}
}
let cacheQueue=Promise.resolve();
function cachePut(key,buf){
 cacheQueue=cacheQueue.then(()=>doCachePut(key,buf)).catch(()=>{});
 return cacheQueue
}
async function doCachePut(key,buf){
 if(!buf||buf.byteLength>32*1024*1024)return;
 const db=await tileDB();if(!db)return;
 try{
  if(cacheBytes+buf.byteLength>TILE_LIMIT)return;
  const tx=db.transaction(['tiles','meta'],'readwrite'),ts=tx.objectStore('tiles'),ms=tx.objectStore('meta');
  if(await idbReq(ts.get(key)))return;
  const prev=await idbReq(ms.get('sentinelTotal'))||0;
  if(prev+buf.byteLength>TILE_LIMIT)return;
  await idbReq(ts.put(buf,key));
  await idbReq(ms.put(prev+buf.byteLength,'sentinelTotal'));
  const count=await idbReq(ms.get('sentinelCount'))||0;await idbReq(ms.put(count+1,'sentinelCount'));
  cacheBytes=prev+buf.byteLength;cacheCount=count+1;cacheStatus()
 }catch{}
}
// MapLibre uses z/x/y. EOX WMTS places the row before the column.
function sentinelUrl(z,x,y){
 return providers.satellite.url.replace('{z}',z).replace('{y}',y).replace('{x}',x)
}
async function fetchAndCache(z,x,y){
 const key=z+'/'+x+'/'+y;
 if(await cacheGet(key))return 'cached';
 if(cacheBytes>=TILE_LIMIT)return 'limit';
 const url=sentinelUrl(z,x,y);
 const res=await fetch(url);if(!res.ok)return 'error';
 const blob=await res.blob();if(blob.size<500)return 'empty';
 await cachePut(key,await blob.arrayBuffer());return 'saved'
}
let downloading=false;
async function downloadOfflineView(){
 if(downloading)return;
 if(options.offline){notify('Скачивание недоступно в режиме «Только локальные карты».');return}
 const b=map.getBounds(),w=Math.max(-180,b.getWest()),e=Math.min(180,b.getEast()),s=Math.max(-85.05,b.getSouth()),n=Math.min(85.05,b.getNorth());
 const base=Math.min(12,Math.max(5,Math.floor(map.getZoom()))),zooms=[...new Set([base,Math.min(14,base+1),Math.min(14,base+2)])],tiles=[];
 for(const z of zooms){
  const cnt=2**z,x0=Math.max(0,Math.floor((w+180)/360*cnt)),x1=Math.min(cnt-1,Math.floor((e+180)/360*cnt));
  const y0=Math.max(0,Math.floor((1-Math.log(Math.tan(s*Math.PI/180)+1/Math.cos(s*Math.PI/180))/Math.PI)/2*cnt));
  const y1=Math.min(cnt-1,Math.floor((1-Math.log(Math.tan(n*Math.PI/180)+1/Math.cos(n*Math.PI/180))/Math.PI)/2*cnt));
  for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)tiles.push([z,x,y]);
  if(tiles.length>1500)break
 }
 if(!tiles.length){notify('Нет области для скачивания.');return}
 downloading=true;let done=0,saved=0,limit=false;
 const btn=$('downloadView');if(btn)btn.disabled=true;
 const status=()=>{const el=$('cacheStatus');if(el)el.textContent='Скачивание Sentinel: '+done+' / '+tiles.length+' · '+(cacheBytes/1048576).toFixed(1)+' МБ';const b2=$('downloadView');if(b2)b2.textContent='';if(b2)b2.setAttribute('aria-label','Скачивание… '+Math.round(done/tiles.length*100)+'%')};
 const worker=async()=>{
  while(done<tiles.length){
   const i=done++,[z,x,y]=tiles[i];
   if(cacheBytes>=TILE_LIMIT){limit=true;continue}
   try{if(await fetchAndCache(z,x,y)==='saved')saved++}catch{}
   if(i%4===0)status()
  }
 };
 await Promise.all([worker(),worker(),worker(),worker()]);
 downloading=false;
 if(btn){btn.disabled=false;btn.innerHTML='';btn.append(icon('save'),document.createTextNode('Скачать вид в офлайн'))}
 cacheStatus();notify(limit?'Достигнут лимит офлайн-кэша 500 МБ.':'Скачано новых тайлов: '+saved+'. Кэш: '+(cacheBytes/1048576).toFixed(1)+' МБ.')
}
const downloadBtn=$('downloadView');if(downloadBtn)downloadBtn.onclick=downloadOfflineView;
// Reduce distant detail at grazing angles. Keep full resolution nearby
// without subdividing a single foreground strip many levels past the view.
function viewLod(zoom,distance,height,centerDistance){
 const scale=Math.hypot(distance,height)/centerDistance;
 const tilt=height/centerDistance;
 // At the horizon the ground recedes much faster than it does overhead.
 const grazing=Math.max(0,1-tilt/.65);
 return zoom+Math.min(1,-Math.log2(scale))-grazing*Math.min(2.5,scale*2.7)
}
const reserve=new Map();
let warmTimer,warmController;
function stopWarmup(){
 clearTimeout(warmTimer);warmController?.abort()
}
map.on('movestart',stopWarmup);
map.on('idle',()=>{
 stopWarmup();
 if(!options.offline&&map.getSource('satellite'))warmTimer=setTimeout(warmNearby,150)
});
async function warmNearby(){
 const manager=map.style.tileManagers.satellite;
 if(!manager||options.offline||map.isMoving())return;
 const ids=manager.getRenderableIds().map(id=>manager._inViewTiles.getTileById(id).tileID.canonical);
 const seen=new Set(ids.map(({z,x,y})=>[z,x,y].join('/')));
 const pos=maplibregl.MercatorCoordinate.fromLngLat(map.transform.getCameraLngLat());
 const candidates=[];
 for(const {z,x,y} of ids){
  const n=2**z;
  for(const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]]){
   const col=(x+dx+n)%n,row=y+dy,key=[z,col,row].join('/');
   if(row<0||row>=n||seen.has(key))continue;
   seen.add(key);
   const delta=Math.abs(col+.5-pos.x*n);
   candidates.push({key,d:Math.hypot(Math.min(delta,n-delta),row+.5-pos.y*n)})
  }
 }
 warmController=new AbortController();
 const signal=warmController.signal;
 // Speculative images stay in a small RAM cache until actually viewed.
 for(const {key} of candidates.sort((a,b)=>a.d-b.d).slice(0,10)){
  if(signal.aborted||options.offline)return;
  if(reserve.has(key))continue;
  try{
   let buf=await cacheGet(key);
   if(signal.aborted||options.offline)return;
   if(!buf){
    const res=await fetch(sentinelUrl(...key.split('/')),{signal,priority:'low'});
    if(!res.ok)return;
    buf=await res.arrayBuffer()
   }
   if(buf.byteLength>=500&&buf.byteLength<=256*1024){
    reserve.set(key,buf);
    if(reserve.size>32)reserve.delete(reserve.keys().next().value)
   }
  }catch{return}
 }
}
maplibregl.addProtocol('sentinel',async({url},controller)=>{
 const m=url.match(/^sentinel:\/\/(\d+)\/(\d+)\/(\d+)$/);
 if(!m)throw Error('Некорректный адрес снимка');
 const key=m[1]+'/'+m[2]+'/'+m[3];
 const ready=reserve.get(key);
 if(ready&&!options.offline){
  reserve.delete(key);cachePut(key,ready.slice(0));return {data:ready}
 }
 const cached=await cacheGet(key);
 if(cached?.byteLength)return {data:cached};
 if(options.offline)return {data:BLANK_PNG.slice(0)};
 const tileUrl=sentinelUrl(m[1],m[2],m[3]);
 const response=await fetch(tileUrl,{signal:controller.signal});
 if(!response.ok)throw Error('EOX HTTP '+response.status);
 const blob=await response.blob();
 if(blob.size<500)return {data:await blob.arrayBuffer()};
 const buf=await blob.arrayBuffer();
 cachePut(key,buf.slice(0));
 return {data:buf}
});
cacheInit();
function detailWanted(){
 return preferences.base==='satellite'&&map.getZoom()>=4.5
}
function satelliteDetail(){
 if(options.offline||!detailWanted())stopWarmup();
 const has=!!map.getSource('satellite'),want=detailWanted();
 if(has&&!want){
  clearTimeout(retryTimer);retryTimer=retryStep=0;
  raster('satellite',false)
 }
 else if(has&&satelliteOffline!==options.offline)refreshSatellite();
 else if(!has&&want)raster('satellite',true);
 satelliteOffline=options.offline
}
map.on('zoomend',()=>{if(map.getLayer('land'))satelliteDetail()});
function refreshSatellite(){
 clearTimeout(retryTimer);retryTimer=0;
 const source=map.getSource('satellite');
 if(source)source.setTiles(['sentinel://{z}/{x}/{y}'])
}
window.addEventListener('online',()=>{if(!options.offline)refreshSatellite()});
const baseNames={physical:'Физическая',vector:'Контурная',satellite:'Спутник'};
function tileFailure(id){
 if(!map.getSource(id))return;
 if(id==='satellite'){
  // Keep successful tiles visible while failed requests wait for a retry.
  if(options.offline||retryTimer)return;
  retryTimer=setTimeout(refreshSatellite,[4000,12000,30000][Math.min(retryStep++,2)]);
  notify('Часть снимков Sentinel не загрузилась. Повторю загрузку автоматически.')
 }else{
  preferences.night=false;applyLayers();
  notify('Не удалось загрузить ночные огни. Слой отключён.')
 }
}
map.on('sourcedata',e=>{if(e.sourceId==='satellite'&&!retryTimer&&e.isSourceLoaded&&retryStep)retryStep=0});
function handleTileError(e){
 const id=e.sourceId||e.tile?.source;
 if(!Object.hasOwn(providers,id))return false;
 if(e.error?.name!=='AbortError')setTimeout(()=>tileFailure(id),0);
 return true
}
function raster(id,active){
 const config=providers[id];
 if(!active){
  if(map.getLayer(id))map.removeLayer(id);
  if(map.getSource(id))map.removeSource(id);
  return
 }
 if(!map.getSource(id)){
  const sat=id==='satellite';
  map.addSource(id,{type:'raster',minzoom:sat?5:0,tiles:[id==='satellite'?'sentinel://{z}/{x}/{y}':config.url],maxzoom:config.maxzoom,tileSize:256,attribution:config.attribution});
  if(sat)map.getSource(id).calculateTileZoom=viewLod;
  const before=map.getLayer('bathy')?'bathy':(sat&&map.getLayer('night')?'night':'lakes');
  map.addLayer({id,type:'raster',source:id,paint:{'raster-fade-duration':sat?0:120}},before)
 }
 if(id==='night')map.setPaintProperty('night','raster-opacity',Number($('nightOpacity').value)/100)
}
function applyImagery(){
 if(options.offline){
  preferences.night=false;preferences.terrain=false
 }
 const id=preferences.base,night=!!preferences.night,sat=id==='satellite';
 document.body.classList.toggle('onlineMap',sat||night||!!preferences.terrain);
 $('night').checked=night;$('lightLevel').hidden=!night;
 $('night').disabled=options.offline;
 $('networkHint').textContent=options.offline?'Онлайн-слои выключены в настройках.':'Онлайн-снимки, рельеф и ночные огни загружаются через интернет.';
 $('sourceInfo').textContent=sat?(options.offline?'Sentinel-2 · локальная подложка z0–4 + офлайн-кэш':'Sentinel-2 2016 · локальная подложка z0–4 + онлайн z5–14'):'Natural Earth · локальная карта';
 $('layersBtn').title='Карта и слои · '+baseNames[id];
 for(const n of Object.keys(baseNames)){
  $(n).classList.toggle('on',id===n);$(n).setAttribute('aria-pressed',String(n===id));$(n).setAttribute('aria-checked',String(n===id))
 }
 show(['earth'],id==='physical');
 show(['marbleWorld','marble'],sat);
 show(['land'],!sat);
 map.setPaintProperty('sea','background-color',sat?'#061b32':'#28556f');
 satelliteDetail();raster('night',night);
 const fade=['interpolate',['linear'],['zoom'],7,1,10,0];
 map.setPaintProperty('rivers','line-opacity',sat?fade:1);
 map.setPaintProperty('lakes','fill-opacity',sat?['interpolate',['linear'],['zoom'],7,.18,10,0]:(night ? .18 : 1));
 map.setPaintProperty('cities','text-color',sat||night?'#ffffff':'#152b36');
 map.setPaintProperty('cities','text-halo-color',sat||night?'#102136':'#f1f3e7');
 map.setPaintProperty('borders','line-color',sat||night?'#f7f5de':'#493b45');
 syncTerrain();level()
}
for(const id of Object.keys(baseNames))$(id).onclick=()=>{preferences.base=id;applyLayers()};
$('night').onchange=()=>{preferences.night=$('night').checked;applyLayers()};
$('nightOpacity').value=preferences.nightOpacity||65;
$('nightOpacity').oninput=()=>{
 if(map.getLayer('night'))map.setPaintProperty('night','raster-opacity',Number($('nightOpacity').value)/100)
};
$('nightOpacity').onchange=()=>{preferences.nightOpacity=$('nightOpacity').value;applyLayers()};
$('sourcesBtn').onclick=()=>$('sourcesDialog').showModal();
$('closeSources').onclick=()=>$('sourcesDialog').close();
document.addEventListener('click',e=>{
 if(e.target.closest('.maplibregl-ctrl-attrib a')){e.preventDefault();$('sourcesDialog').showModal()}
},true);
setupSettings();
const creditObserver=new ResizeObserver(([entry])=>{
 document.documentElement.style.setProperty('--creditGap',Math.max(0,entry.contentRect.height-16)+'px')
});
creditObserver.observe(document.querySelector('.maplibregl-ctrl-attrib'));
