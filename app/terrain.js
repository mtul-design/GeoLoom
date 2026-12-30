const demProviders=[
 {name:'Mapzen',tileSize:256,maxzoom:12,url:'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',attribution:'<a href="https://registry.opendata.aws/terrain-tiles/">Рельеф © Mapzen и поставщики</a>'},
 {name:'Mapterhorn',tileSize:512,maxzoom:12,url:'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',attribution:'<a href="https://mapterhorn.com/attribution">Рельеф © Mapterhorn</a>'},
 {name:'Copernicus GLO-30',tileSize:256,maxzoom:12,url:'https://api.imagery.hotosm.org/raster/collections/cop-dem-glo-30/tiles/WebMercatorQuad/{z}/{x}/{y}.png?assets=data&algorithm=terrarium',attribution:'<a href="https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM">Рельеф © Copernicus DEM GLO-30 (DLR/Airbus, ESA)</a>'}
];
let demIndex=0,terrainActive=false,demReady=false,demFailed=false,lightActive=false;
const minTerrainZoom=6;
function activeDem(){return demProviders[demIndex]}
// Keep unmodified Terrarium samples for the cursor. Only the terrain mesh
// clamps negative heights to sea level. Share downloads and image decoding.
const demSamples=new Map(),demPending=new Map(),demQueue=[];
const DEM_MAX_ACTIVE=4,DEM_PRIORITY_RANK={high:0,auto:1,low:2};
let demSampleRevision=0,sampleBytes=0,cursorRequest,activeDemTiles=0,demJobSeq=0;
function demKey(z,x,y){return [demIndex,z,x,y].join('/')}
function demPriority(p){return p==='high'||p==='low'?p:'auto'}
function demRank(p){return DEM_PRIORITY_RANK[demPriority(p)]}
function bestDemQueueIndex(){
 let best=0,bestRank=demRank(demQueue[0].priority);
 for(let i=1;i<demQueue.length;i++){
  const r=demRank(demQueue[i].priority);
  if(r<bestRank||(r===bestRank&&demQueue[i].seq<demQueue[best].seq)){best=i;bestRank=r}
 }
 return best
}
function cancelDemJob(job){
 if(!job.queued)return;
 job.queued=false;
 const i=demQueue.indexOf(job);
 if(i>=0){demQueue.splice(i,1);perfInc('dem',job.priority,-1)}
 job.cancelQueued?.()
}
function drainDem(){
 while(activeDemTiles<DEM_MAX_ACTIVE&&demQueue.length){
  const i=bestDemQueueIndex(),job=demQueue[i];
  if(demRank(job.priority)>1&&activeDemTiles>=2)return;
  demQueue.splice(i,1);perfInc('dem',job.priority,-1);job.queued=false;
  job.start()
 }
}
function cancelAllDemPending(){
 for(const job of [...demPending.values()]){
  if(job.queued)cancelDemJob(job);
  if(!job.controller.signal.aborted)job.controller.abort()
 }
}
function queueDemFetch(job,url){
 return new Promise((resolve,reject)=>{
  const signal=job.controller.signal;
  if(signal.aborted){reject(signal.reason||new DOMException('Aborted','AbortError'));return}
  job.cancelQueued=()=>reject(signal.reason||new DOMException('Aborted','AbortError'));
  job.start=()=>{
   job.started=true;activeDemTiles++;perfInc('dem','requests');perfMax('dem','maxActive',activeDemTiles);
   const started=performance.now();
   fetch(url,{signal}).then(res=>{
    if(!res.ok)throw Error('DEM HTTP '+res.status);
    job.until=tileExpiry(res,90);
    job.reusable=!!job.until||!res.headers.get('cache-control');
    return res.blob()
   }).then(blob=>{
    perfInc('dem','fetchCount');perfInc('dem','fetchMs',performance.now()-started);
    if(typeof recordNetworkSample==='function')recordNetworkSample('dem',performance.now()-started);
    resolve(blob)
   },reject).finally(()=>{activeDemTiles--;drainDem()})
  };
  job.queued=true;demQueue.push(job);perfInc('dem',job.priority);drainDem()
 })
}
// Mapzen has false peaks in Icy Bay. Blend the local Copernicus GLO-90
// grid at its perimeter, preserving measured depths below the waterline.
let icyBayGrid;
async function correctIcyBay(img,z,x,y){
 const n=2**z;
 if(z<7||x/n>=39/360||(+x+1)/n<=38/360)return;
 const latitude=row=>Math.atan(Math.sinh(Math.PI*(1-2*row/n)))*180/Math.PI;
 if(latitude(+y)<59.8||latitude(+y+1)>60.3)return;
 icyBayGrid??=fetch('data/icy-bay.bin').then(async res=>{
  const buf=await res.arrayBuffer();
  if(!res.ok||buf.byteLength!==800*601*2)throw Error('Icy Bay grid');
  return new Int16Array(buf)
 }).catch(()=>null);
 const grid=await icyBayGrid;
 if(!grid)return;
 const {data:d,width:w,height:h}=img;
 for(let j=0;j<h;j++){
  const v=(60.3-latitude(+y+(j+.5)/h))*1200,b=Math.floor(v),fy=v-b;
  if(b<0||b>=600)continue;
  for(let i=0;i<w;i++){
   const u=(((+x+(i+.5)/w)/n)*360-38)*800,a=Math.floor(u),fx=u-a;
   if(a<0||a>=799)continue;
   const k=b*800+a,o=(j*w+i)*4;
   const top=grid[k]*(1-fx)+grid[k+1]*fx,bot=grid[k+800]*(1-fx)+grid[k+801]*fx;
   const ref=Math.max(0,top*(1-fy)+bot*fy);
   const raw=d[o]*256+d[o+1]+d[o+2]/256-32768;
   if(ref===0&&raw<0)continue;
   const blend=Math.min(1,u/20,(799-u)/20,v/30,(600-v)/30);
   const value=Math.round((32768+raw+(ref-raw)*blend)*256);
   d[o]=value>>16;d[o+1]=(value>>8)&255;d[o+2]=value&255
  }
 }
}
function trimDemSamples(){
 while(sampleBytes>nearbyTiles.demBytes()&&demSamples.size){
  const first=demSamples.keys().next().value;
  sampleBytes-=demSamples.get(first).data.byteLength;demSamples.delete(first)
 }
}
async function fetchDemTile(z,x,y,signal,priority='auto'){
 const key=demKey(z,x,y);
 const cached=demSamples.get(key);
 if(cached&&bufferExpiry.get(cached)<=Date.now()){
  demSamples.delete(key);sampleBytes-=cached.data.byteLength
 }else if(cached){demSamples.delete(key);demSamples.set(key,cached);perfInc('dem','hits');perfInc('cache','demHits');perfInc('cache','localBytes',cached.data.byteLength);return cached}
 if(signal.aborted)throw signal.reason||new DOMException('Aborted','AbortError');
 perfInc('dem','misses');perfInc('cache','demMisses');
 const p=demPriority(priority);
 let job=demPending.get(key);
 if(!job){
  const url=activeDem().url.replace('{z}',z).replace('{x}',x).replace('{y}',y);
  job={controller:new AbortController(),users:0,priority:p,seq:++demJobSeq,queued:false,started:false};
  job.data=(async()=>{
   const diskKey='dem:'+key,epoch=cacheEpoch;
   const stored=await cacheGet(diskKey);
   job.controller.signal.throwIfAborted();
   let blob=stored?new Blob([stored]):await queueDemFetch(job,url);
   job.controller.signal.throwIfAborted();
   const decodeStart=performance.now();
   let bmp;
   try{bmp=await createImageBitmap(blob)}catch(error){
    if(!stored)throw error;
    expireTile(diskKey);
    blob=await queueDemFetch(job,url);
    bmp=await createImageBitmap(blob)
   }
   if(job.controller.signal.aborted){bmp.close();job.controller.signal.throwIfAborted()}
   const cv=new OffscreenCanvas(bmp.width,bmp.height),ctx=cv.getContext('2d',{willReadFrequently:true});
   ctx.drawImage(bmp,0,0);bmp.close();
   const img=ctx.getImageData(0,0,cv.width,cv.height);
   await correctIcyBay(img,z,x,y);
   perfStats.dem.decodeMs+=performance.now()-decodeStart;perfInc('dem','decodeCount');
   job.controller.signal.throwIfAborted();
   if(epoch!==cacheEpoch||job.reusable===false)return img;
   const until=job.until||cacheIndex.get(diskKey)?.until;
   if(until)bufferExpiry.set(img,until);
   if(job.until)blob.arrayBuffer().then(buf=>{
    if(epoch===cacheEpoch)cachePut(diskKey,buf,job.until)
   }).catch(()=>{});
   demSamples.set(key,img);demSampleRevision++;sampleBytes+=img.data.byteLength;
   trimDemSamples();
   return img
  })().finally(()=>{
   if(job.queued)cancelDemJob(job);
   if(demPending.get(key)===job)demPending.delete(key)
  });
  demPending.set(key,job)
 }
 job.users++;
 if(demRank(p)<demRank(job.priority)){
  const old=job.priority;job.priority=p;
  if(job.queued){perfInc('dem',old,-1);perfInc('dem',p);drainDem()}
 }
 let released=false;
 const release=()=>{
  if(released)return;released=true;
  if(!--job.users&&demPending.get(key)===job){
   demPending.delete(key);perfInc('dem','aborted');cancelDemJob(job);job.controller.abort()
  }
 };
 signal.addEventListener('abort',release,{once:true});
 const abortReason=()=>signal.reason||new DOMException('Aborted','AbortError');
 try{
  return await new Promise((resolve,reject)=>{
   let settled=false;
   const onAbort=()=>{
    if(settled)return;settled=true;
    reject(abortReason())
   };
   signal.addEventListener('abort',onAbort,{once:true});
   job.data.then(value=>{
    if(settled)return;settled=true;
    signal.removeEventListener('abort',onAbort);resolve(value)
   },err=>{
    if(settled)return;settled=true;
    signal.removeEventListener('abort',onAbort);reject(err)
   });
   if(signal.aborted)onAbort()
  })
 }finally{
  signal.removeEventListener('abort',release);
  if(!signal.aborted)release()
 }

}
function demPointLocation(p){
 const pos=maplibregl.MercatorCoordinate.fromLngLat(p);
 if(pos.y<0||pos.y>=1)return null;
 const z=Math.min(8,Math.max(4,Math.floor(map.getZoom())));
 const x=level=>Math.floor(pos.x*2**level)%2**level,y=level=>Math.floor(pos.y*2**level);
 return {pos,z,x:x(z),y:y(z),at:level=>[x(level),y(level)]}
}
function demSampleHeight(img,level,pos){
 const size=2**level*img.width;
 const i=4*((Math.floor(pos.y*size)%img.height)*img.width+Math.floor(pos.x*size)%img.width);
 const d=img.data;
 return d[i]*256+d[i+1]+d[i+2]/256-32768
}
function cachedPointHeight(p){
 const loc=demPointLocation(p);
 if(!loc)return {loc:null,h:null};
 for(let level=activeDem().maxzoom;level>=loc.z;level--){
  const [x,y]=loc.at(level),img=demSamples.get(demKey(level,x,y));
  if(img)return {loc,h:demSampleHeight(img,level,loc.pos)}
 }
 return {loc,h:null}
}
async function fetchPointHeight(loc,signal){
 const img=await fetchDemTile(loc.z,loc.x,loc.y,signal,'high');
 return demSampleHeight(img,loc.z,loc.pos)
}
function sampleCursorHeight(p,serial){
 const {loc,h}=cachedPointHeight(p);
 if(!loc)return false;
 const show=value=>{if(serial===cursorSerial)$('elevation').textContent='высота '+Math.round(value).toLocaleString('ru-RU')+' м'};
 if(h!==null){show(h);return true}
 cursorTimer=setTimeout(async()=>{
  if(serial!==cursorSerial)return;
  cursorRequest?.abort();cursorRequest=new AbortController();
  try{show(await fetchPointHeight(loc,cursorRequest.signal))}catch{}
 },180);
 return false
}
// putImageData reads the cache without transferring it. Only a tile with
// bathymetry needs a private copy for the sea-level mesh.
function terrainPixels(raw){
 const bytes=raw.data;
 let i=0;
 while(i<bytes.length&&bytes[i]>=128)i+=4;
 if(i===bytes.length)return raw;
 const d=bytes.slice();
 for(;i<d.length;i+=4){
  if(d[i]<128){d[i]=128;d[i+1]=0;d[i+2]=0}
 }
 return new ImageData(d,raw.width,raw.height)
}
maplibregl.addProtocol('dem',async({url},controller)=>{
 const m=url.match(/^dem:\/\/(\d+)\/(\d+)\/(\d+)$/);
 if(!m)throw Error('Некорректный DEM-тайл');
 const raw=await fetchDemTile(m[1],m[2],m[3],controller.signal);
 controller.signal.throwIfAborted();
 const cv=new OffscreenCanvas(raw.width,raw.height);
 cv.getContext('2d').putImageData(terrainPixels(raw),0,0);
 return {data:cv.transferToImageBitmap()}
});
function removeSunlight(){
 if(map.getLayer('sunlight'))map.removeLayer('sunlight');
 lightActive=false
}
let terrainErrorTimer=0,terrainRetryTimer=0,terrainRetryStep=0;
function handleTerrainError(e){
 if(e.sourceId!=='heightmap')return false;
 if(!map.style?._loaded||e.error?.name==='AbortError'||!terrainActive||demFailed)return true;
 demFailed=true;
 if(demIndex+1<demProviders.length){
  if(typeof logIssue==='function')logIssue('terrain','DEM '+activeDem().name+': '+(e.error?.message||'ошибка загрузки тайлов'),e.error||null,{sourceId:'heightmap',provider:activeDem().name,demIndex,next:demProviders[demIndex+1].name});
  terrainErrorTimer=setTimeout(()=>switchDem(),0);
  return true
 }
 terrainErrorTimer=setTimeout(()=>{
  if(!terrainActive||!map.style?._loaded)return;
  clearTimeout(terrainRetryTimer);
  removeSunlight();
  map.setTerrain(null);
  if(map.getSource('heightmap'))map.removeSource('heightmap');
  terrainActive=false;demReady=false;
  const delay=[5000,15000,30000][Math.min(terrainRetryStep++,2)];
  const message='DEM · Тайлы высот недоступны. Автоматический повтор через '+delay/1000+' с.';
  setSceneStatus('terrain',message);
  if(typeof logIssue==='function')logIssue('terrain',message,e.error||null,{sourceId:'heightmap',provider:activeDem().name,demIndex,retry:delay/1000});
  notify(message,'dem');
  terrainRetryTimer=setTimeout(()=>{
   terrainRetryTimer=0;
   if(!preferences.terrain)return;
   demIndex=0;demFailed=false;
   updateTerrain()
  },delay)
 },0);
 return true
}
function addTerrainSource(){
 const d=activeDem();
 map.addSource('heightmap',{type:'raster-dem',encoding:'terrarium',tileSize:d.tileSize,maxzoom:d.maxzoom,tiles:['dem://{z}/{x}/{y}'],attribution:d.attribution});
 configureTerrain()
}
function restoreTerrain(){
 if(terrainActive){
  demReady=false;demFailed=false;
  configureTerrain()
 }
 lightActive=!!map.getLayer('sunlight');
 setTerrainLightVisible(true)
}
function configureTerrain(){
 // The pinned MapLibre patch reads this before constructing the RTT pool.
 map.getSource('heightmap').geoLoomRttSize=terrainTextureSize();
 map.getSource('heightmap').calculateTileZoom=(zoom,distance,height,centerDistance)=>{
  return detailLod(zoom,distance,height,centerDistance)
 };
 map.setTerrain({source:'heightmap',exaggeration:1});
 // Limit the terrain grid subdivisions per edge according to graphics quality.
 map.terrain.meshSize=graphicsPreset().terrainMesh
}
function switchDem(){
 if(!map.style?._loaded||demIndex+1>=demProviders.length||!terrainActive)return;
 cancelAllDemPending();
 const from=activeDem().name;
 demIndex++;demReady=false;demFailed=false;
 if(typeof logEvent==='function')logEvent('warn','terrain','Переключение DEM: '+from+' → '+activeDem().name,{from,to:activeDem().name,demIndex});
 if(typeof clearContourCache==='function')clearContourCache();
 removeSunlight();
 map.setTerrain(null);
 if(map.getSource('heightmap'))map.removeSource('heightmap');
 addTerrainSource();syncTerrainLight();
 setSceneStatus('terrain','Загрузка высот · '+activeDem().name+'…')
}
function setTerrainLightVisible(on){
 if(!map.style||!map.getLayer('sunlight'))return;
 const v=on?'visible':'none';
 if(map.getLayoutProperty('sunlight','visibility')!==v)map.setLayoutProperty('sunlight','visibility',v)
}
function syncTerrainLight(){
 const lit=terrainActive&&preferences.space!==false;
 if(lit===lightActive)return;
 lightActive=lit;
 if(lit){
  map.addLayer({id:'sunlight',type:'hillshade',source:'heightmap',paint:{
   'hillshade-exaggeration':.24,
   'hillshade-shadow-color':'rgba(12,26,36,0.34)',
   'hillshade-highlight-color':'rgba(255,242,214,0.12)',
   'hillshade-accent-color':'rgba(0,0,0,0)',
   'hillshade-illumination-anchor':'viewport',
   'hillshade-illumination-direction':315
  }},layerBefore('sunlight'));
  setTerrainLightVisible(true)
 }
 else if(map.getLayer('sunlight'))map.removeLayer('sunlight')
}
// Hillshade stays visible while tilting so relief detail does not disappear
// during a gesture.
map.on('webglcontextlost',()=>{
 clearTimeout(terrainErrorTimer);
 clearTimeout(terrainRetryTimer);terrainRetryTimer=0;
 cancelPanMotion();cursorRequest?.abort()
});
function updateTerrain(){
 if(!map.style?._loaded)return;
 const active=!!preferences.terrain&&map.getZoom()>=minTerrainZoom;
 if(active!==terrainActive){
  cancelPanMotion();manualHeight=null;terrainActive=active;demReady=false;demFailed=false;
  if(active){
   clearTimeout(terrainRetryTimer);terrainRetryTimer=0;
   addTerrainSource()
  }else{
   clearTimeout(terrainRetryTimer);terrainRetryTimer=0;
   removeSunlight();
   map.setTerrain(null);
   map.transform.setElevation(0);
   if(map.getSource('heightmap'))map.removeSource('heightmap');
  }
 }
 if(!preferences.terrain){clearTimeout(terrainRetryTimer);terrainRetryTimer=0;terrainRetryStep=0}
 syncTerrainLight();
 setSceneStatus('terrain',!preferences.terrain?'':!active?'Загрузка DEM доступна при приближении':demReady?'Рельеф · '+activeDem().name:'Загрузка высот…');
}
function syncTerrain(){
 const enabled=!!preferences.terrain;
 for(const el of document.querySelectorAll('[data-scene="terrain"]'))el.checked=enabled;
 setSceneStatus('terrain',undefined,!enabled);
 updateTerrain()
}
function toggleTerrain(enabled){
 if(typeof logEvent==='function')logEvent('info','terrain','3D-рельеф '+(enabled?'включён':'выключен'),{enabled});
 preferences.terrain=enabled;applyLayers();
 if(enabled){
  const z=map.getZoom();
  map.easeTo({pitch:Math.max(58,map.getPitch()),zoom:z<minTerrainZoom?8.5:z,duration:700})
 }else map.easeTo({pitch:0,duration:450})
}
map.on('zoomend',()=>{if(map.style?._loaded&&map.getLayer('land'))updateTerrain()});
map.on('sourcedata',e=>{
 if(e.sourceId==='heightmap'&&e.tile&&terrainActive){
  demFailed=false;terrainRetryStep=0;
  if(!demReady){
   demReady=true;setSceneStatus('terrain','Рельеф · '+activeDem().name);
   if(typeof logEvent==='function')logEvent('info','terrain','DEM готов: '+activeDem().name,{provider:activeDem().name,demIndex})
  }
 }
});
window.addEventListener('online',()=>{
 if(preferences.terrain&&!terrainActive){
  clearTimeout(terrainRetryTimer);terrainRetryTimer=0;
  demIndex=0;demFailed=false;
  updateTerrain()
 }
});
// MapLibre 5.15 estimates collisions in Mercator even for the globe. Its
// pitch/zoom correction runs before transformCameraUpdate and moves the eye.
const nativeCollision=map._elevateCameraIfInsideTerrain.bind(map);
map._elevateCameraIfInsideTerrain=t=>terrainActive?{}:nativeCollision(t);
const cameraMargin=70;
// Circumscribe the clearance disk. The outer probes extend slightly beyond
// 70 m so the chord midway between neighbours still touches a vertical wall.
const clearanceRays=Array.from({length:16},(_,i)=>{
 const a=i*Math.PI/8,r=cameraMargin/Math.cos(Math.PI/16);
 return [Math.sin(a)*r,Math.cos(a)*r]
});
let manualHeight=null,panElevation=null,panSettle=null;
const flight={last:null,time:0,speed:0,ground:null};
function cancelPanMotion(){
 panElevation=null;panSettle=null;flight.speed=0;flight.last=null
}
function eyePoint(tr){
 const [x,y,z]=tr.cameraPosition;
 return new maplibregl.LngLat(Math.atan2(x,z)*180/Math.PI,Math.atan2(y,Math.hypot(x,z))*180/Math.PI)
}
function nearbyPoint(ll,e,n){
 const a=n*180/(Math.PI*orbitEarthRadius);
 return new maplibregl.LngLat(ll.lng+e*180/(Math.PI*orbitEarthRadius*Math.max(.00001,Math.cos(ll.lat*Math.PI/180))),
  Math.max(-90,Math.min(90,ll.lat+a))).wrap()
}
// Only reuse samples at the same eye coordinates and DEM level. A new
// source tile can alter the sides of the footprint without changing its centre.
let footprint=null;
map.on('sourcedata',e=>{if(e.sourceId==='heightmap')footprint=null});
map.on('terrain',()=>{footprint=null});
function cameraFloor(tr,previous=null,dt=0){
 const ll=eyePoint(tr),height=(Math.hypot(...tr.cameraPosition)-1)*orbitEarthRadius;
 const sample=p=>terrainActive&&map.terrain?GeoScene.elevation(p.toArray()):0;
 const ground=sample(ll);
 let safe=(ground??flight.ground??0)+cameraMargin;
 // Test the footprint of a 70 m sphere, including steep lateral faces.
 if(map.terrain&&height<12000){
  const last=footprint;
  if(last&&last.terrain===map.terrain&&last.zoom===map.transform.tileZoom&&last.ground===ground&&
     ground!==null&&Math.abs(ll.lat-last.lat)<1e-10&&Math.abs(ll.lng-last.lng)<1e-10){
   safe=last.safe
  }else{
   for(const [e,n] of clearanceRays){
    const far=sample(nearbyPoint(ll,e,n));
    const mid=sample(nearbyPoint(ll,e/2,n/2));
    // Support of a ball against the sampled slope. A 45 degree plane
    // requires 70*sqrt(2) vertical clearance, not just 70 metres.
    if(far!==null){
     safe=Math.max(safe,far);
     if(ground!==null&&far>ground)safe=Math.max(safe,ground+Math.hypot(cameraMargin,far-ground))
    }
    if(mid!==null)safe=Math.max(safe,mid+cameraMargin*Math.sqrt(.75))
   }
   footprint={terrain:map.terrain,zoom:map.transform.tileZoom,lat:ll.lat,lng:ll.lng,ground,safe}
  }
 }
 safe=Math.max(safe,GeoScene.obstacleHeight(ll,cameraMargin));
 let ahead=safe;
 if(previous&&dt>0&&map.terrain){
  const k=Math.PI*orbitEarthRadius/180;
  const e=((ll.lng-previous.lng+540)%360-180)*k*Math.cos(ll.lat*Math.PI/180),n=(ll.lat-previous.lat)*k;
  const d=Math.hypot(e,n);
  if(d>.01&&d<2000){
   const f=Math.min(450/d,.65/dt);
   for(const part of [.25,.5,1]){
    const p=nearbyPoint(ll,e*f*part,n*f*part),h=sample(p);
    if(h!==null)ahead=Math.max(ahead,h+cameraMargin,GeoScene.obstacleHeight(p,cameraMargin))
   }
  }
 }
 return {ll,height,safe,ahead,ground,clearance:tr.elevation+safe-height}
}
// Changing only the target elevation translates along the target normal.
// Rotate the target back by the angular error so the eye rises radially.
function verticalPose(t,height){
 const R=orbitEarthRadius,rad=Math.PI/180,r=R+height;
 const distance=2*Math.PI*R*Math.cos(t.center.lat*rad)*t.cameraToCenterDistance/t.worldSize;
 const side=distance*Math.sin(t.pitchInRadians),vertical=distance*Math.cos(t.pitchInRadians);
 const current=R*Math.hypot(...t.cameraPosition);
 const angle=Math.asin(side/r)-Math.asin(side/current);
 const a=t.center.lat*rad,b=t.bearingInRadians;
 const lat=Math.asin(Math.max(-1,Math.min(1,Math.sin(a)*Math.cos(angle)+Math.cos(a)*Math.sin(angle)*Math.cos(b))));
 const dl=Math.atan2(Math.sin(b)*Math.sin(angle)*Math.cos(a),Math.cos(angle)-Math.sin(a)*Math.sin(lat));
 const center=new maplibregl.LngLat(t.center.lng+dl/rad,lat/rad).wrap();
 const turn=2*Math.atan2(Math.sin(dl/2)*Math.sin((a+lat)/2),Math.cos(dl/2)*Math.cos((a-lat)/2));
 return {center,bearing:t.bearing+turn/rad,zoom:t.zoom+Math.log2(Math.cos(lat)/Math.cos(a)),
  elevation:Math.sqrt(r*r-side*side)-R-vertical}
}
function globeElevation(t){
 const floor=cameraFloor(t);
 return Math.max(manualHeight??0,floor.clearance)
}
map.on('dragstart',()=>{
 cancelPanMotion();panElevation=dragFrame?.elevation??map.transform.elevation;
});
map.on('moveend',()=>{if(!map.dragPan?.isActive?.())panElevation=null});
window.addEventListener('blur',cancelPanMotion);
map.transformCameraUpdate=t=>{
 if(look||orbit&&!orbit.plane)return {elevation:t.elevation};
 if(!terrainActive&&!GeoScene.hasObstacles()){
  const retry=preferences.terrain&&demFailed&&t.zoom>=minTerrainZoom;
  return {elevation:retry?map.transform.elevation:orbit?manualHeight??t.elevation:0}
 }
 const floor=cameraFloor(t);
 // Keep the lift between pointer samples. Only the time-based descent may release it.
 const reference=panElevation===null?t.elevation:Math.max(panElevation,map.transform.elevation);
 const required=Math.max(floor.safe,floor.height+reference-t.elevation);
 return floor.height<required?verticalPose(t,required):{}
};
map.on('render',()=>{
 if(!terrainActive&&!GeoScene.hasObstacles())return;
 const t=map.transform,now=performance.now(),dt=Math.max(.001,Math.min(.08,(now-flight.time)/1000));
 const floor=cameraFloor(t,flight.last,dt);
 flight.last=floor.ll;flight.time=now;
 if(floor.ground!==null)flight.ground=floor.ground;
 const locked=look||skyLook||orbit;
 const base=panElevation??manualHeight??0;
 const desired=locked||floor.ground===null?floor.height:Math.max(floor.ahead,floor.height+base-t.elevation);
 let h=floor.height;
 if(!locked&&Math.abs(desired-h)>.01){
  // Damped vertical response with bounded acceleration and terminal speed.
  const goal=Math.sign(desired-h)*Math.min(120,Math.sqrt(400*Math.abs(desired-h)),4*Math.abs(desired-h));
  flight.speed+=Math.max(-300*dt,Math.min(300*dt,goal-flight.speed));
  const step=flight.speed*dt;
  h+=Math.sign(step)===Math.sign(desired-h)?Math.sign(step)*Math.min(Math.abs(step),Math.abs(desired-h)):0;
  panSettle=true;map.triggerRepaint()
 }else{flight.speed=0;panSettle=null}
 h=Math.max(h,floor.safe);
 if(Math.abs(h-floor.height)<.00001)return;
 const pose=verticalPose(t,h);
 t.setCenter(pose.center);t.setBearing(pose.bearing);t.setZoom(pose.zoom);t.setElevation(pose.elevation);
 if(look){
  look.radius=orbitEarthRadius+h;
  if(look.preview)look.preview={...look.preview,...pose}
 }
 if(skyLook)skyLook.radius=orbitEarthRadius+h;
 if(locked)manualHeight=t.elevation;
 map.triggerRepaint()
});
