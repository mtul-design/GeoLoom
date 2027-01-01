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
const demSamples=new Map(),demPending=new Map();
let sampleBytes=0,cursorRequest;
function demKey(z,x,y){return [demIndex,z,x,y].join('/')}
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
async function fetchDemTile(z,x,y,signal){
 const key=demKey(z,x,y);
 const cached=demSamples.get(key);
 if(cached){demSamples.delete(key);demSamples.set(key,cached);return cached}
 let job=demPending.get(key);
 if(!job){
  const url=activeDem().url.replace('{z}',z).replace('{x}',x).replace('{y}',y);
  job={controller:new AbortController(),users:0};
  job.data=(async()=>{
   const res=await fetch(url,{signal:job.controller.signal});
   if(!res.ok)throw Error('DEM HTTP '+res.status);
   const blob=await res.blob();
   job.controller.signal.throwIfAborted();
   const bmp=await createImageBitmap(blob);
   if(job.controller.signal.aborted){bmp.close();job.controller.signal.throwIfAborted()}
   const cv=new OffscreenCanvas(bmp.width,bmp.height),ctx=cv.getContext('2d',{willReadFrequently:true});
   ctx.drawImage(bmp,0,0);bmp.close();
   const img=ctx.getImageData(0,0,cv.width,cv.height);
   await correctIcyBay(img,z,x,y);
   job.controller.signal.throwIfAborted();
   demSamples.set(key,img);sampleBytes+=img.data.byteLength;
   while(sampleBytes>16*1024*1024){
    const first=demSamples.keys().next().value;
    sampleBytes-=demSamples.get(first).data.byteLength;demSamples.delete(first)
   }
   return img
  })().finally(()=>{if(demPending.get(key)===job)demPending.delete(key)});
  demPending.set(key,job)
 }
 job.users++;
 const release=()=>{
  if(!--job.users&&demPending.get(key)===job){demPending.delete(key);job.controller.abort()}
 };
 signal.addEventListener('abort',release,{once:true});
 try{return await job.data}finally{
  signal.removeEventListener('abort',release);
  if(!signal.aborted)release()
 }
}
function sampleCursorHeight(p,serial){
 const pos=maplibregl.MercatorCoordinate.fromLngLat(p);
 if(pos.y<0||pos.y>=1)return false;
 const z=Math.min(8,Math.max(4,Math.floor(map.getZoom())));
 function sample(img,level){
  const size=2**level*img.width;
  const i=4*((Math.floor(pos.y*size)%img.height)*img.width+Math.floor(pos.x*size)%img.width);
  const d=img.data,h=d[i]*256+d[i+1]+d[i+2]/256-32768;
  if(serial===cursorSerial)$('elevation').textContent='высота '+Math.round(h).toLocaleString('ru-RU')+' м'
 }
 const x=level=>Math.floor(pos.x*2**level)%2**level,y=level=>Math.floor(pos.y*2**level);
 for(let level=activeDem().maxzoom;level>=z;level--){
  const img=demSamples.get(demKey(level,x(level),y(level)));
  if(img){sample(img,level);return true}
 }
 cursorTimer=setTimeout(async()=>{
  if(serial!==cursorSerial)return;
  cursorRequest?.abort();cursorRequest=new AbortController();
  try{sample(await fetchDemTile(z,x(z),y(z),cursorRequest.signal),z)}catch{}
 },180);
 return false
}
async function demCanvas(m,signal){
 const raw=await fetchDemTile(m[1],m[2],m[3],signal);
 signal.throwIfAborted();
 const cv=new OffscreenCanvas(raw.width,raw.height),ctx=cv.getContext('2d');
 const img=new ImageData(raw.data.slice(),raw.width,raw.height);
 return {cv,ctx,img,d:img.data}
}
maplibregl.addProtocol('dem',async({url},controller)=>{
 const m=url.match(/^dem:\/\/(\d+)\/(\d+)\/(\d+)$/);
 if(!m)throw Error('Некорректный DEM-тайл');
 const {cv,ctx,img,d}=await demCanvas(m,controller.signal);
 for(let i=0;i<d.length;i+=4){
  if(d[i]<128){d[i]=128;d[i+1]=0;d[i+2]=0}
 }
 ctx.putImageData(img,0,0);
 return {data:cv.transferToImageBitmap()}
});
function removeSunlight(){
 if(map.getLayer('sunlight'))map.removeLayer('sunlight');
 lightActive=false
}
let terrainRetryTimer=0,terrainRetryStep=0;
function handleTerrainError(e){
 if(e.sourceId!=='heightmap')return false;
 if(e.error?.name==='AbortError'||!terrainActive||demFailed)return true;
 demFailed=true;
 if(demIndex+1<demProviders.length){
  if(typeof logIssue==='function')logIssue('terrain','DEM '+activeDem().name+': '+(e.error?.message||'ошибка загрузки тайлов'),e.error||null,{sourceId:'heightmap',provider:activeDem().name,demIndex,next:demProviders[demIndex+1].name});
  setTimeout(()=>switchDem(),0);
  return true
 }
 setTimeout(()=>{
  if(!terrainActive)return;
  clearTimeout(terrainRetryTimer);
  removeSunlight();
  map.setTerrain(null);map.transform.setElevation(0);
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
// Each 1024 target replaces four 512 targets. Only promote a drape stack
// containing enough resident image texels to benefit from the extra pixels.
function trimRttSlots(pool,capacity){
 pool._size=capacity;
 if(pool._objects.length<=capacity)return;
 pool._recentlyUsed=pool._recentlyUsed.filter(id=>id<capacity);
 for(const slot of pool._objects.splice(capacity)){
  slot.texture.destroy();slot.fbo.destroy()
 }
}
// Protect later cache hits from earlier misses in MapLibre's LRU walk.
function protectRttSlots(renderer,selected){
 const stack=renderer._stacks.length-1;
 for(const pool of [renderer.pool,renderer.detailPool]){
  const keep=new Set();
  for(const tile of renderer._renderableTiles){
   const slot=tile.rtt[stack];
   if(slot&&slot.detail===(pool===renderer.detailPool)&&
      slot.detail===selected.has(tile.tileID.key)&&pool._objects[slot.id]?.stamp===slot.stamp)
    keep.add(slot.id)
  }
  if(keep.size&&keep.size<pool._recentlyUsed.length)
   pool._recentlyUsed.sort((a,b)=>Number(keep.has(a))-Number(keep.has(b)))
 }
}
function makeRttSelector(){
 let previous=new Set();
 return (renderer,layers)=>{
  const source=layers.includes('hd')?'hd':layers.includes('satellite')?'satellite':null;
  const total=renderer._renderableTiles.length;
  if(!source&&renderer._renderableLayerIds.some(id=>id==='hd'||id==='satellite'))return;
  if(!source||map.getZoom()<11||map.getPitch()<45||total>27){
   if(renderer.pool._size<30){
    trimRttSlots(renderer.detailPool,0);
    renderer.pool._size=30;
    previous.clear()
   }
   return
  }
  // Avoid repeatedly compositing a large target while a burst of child
  // images is still arriving. Existing promoted slots remain available.
  if(activeTiles>2&&!previous.size){
   protectRttSlots(renderer,previous);
   return
  }
  const coords=renderer._coordsAscending[source];
  const candidates=[];
  for(const {tileID} of renderer._renderableTiles){
   const {z}=tileID.canonical;
   const images=coords?.[tileID.key];
   if(!images?.some(id=>id.canonical.z>=z+2))continue;
   const {span,area}=screenFootprint(tileID.canonical);
   if(span<512||!area)continue;
   const pressure=images.some(id=>id.canonical.z>=z+3)?2:1;
   const score=area*pressure*Math.min(2,span/512)*(previous.has(tileID.key)?1.25:1);
   candidates.push({key:tileID.key,score})
  }
  candidates.sort((a,b)=>b.score-a.score);
  // Avoid pushing a previously cacheable view over the batch boundary.
  const count=Math.min(2,Math.floor((30-total)/3));
  // During a gesture reuse resident slots. Grow by at most one per frame
  // as imagery arrives, then finish the selection on the last loaded frame.
  const moving=map.isMoving()&&graphicsPreset().ringMotion;
  const allowance=moving?0:activeTiles>0?1:count;
  let additions=0;
  const chosen=new Set();
  for(const candidate of candidates){
   if(chosen.size===count)break;
   if(!previous.has(candidate.key)&&++additions>allowance)continue;
   chosen.add(candidate.key)
  }
  previous=chosen;
  // Keep the full ordinary pool until detail is actually needed. Between
  // batches all slots are free. The renderer checks stamps on stale handles.
  const pool=renderer.pool;
  const spare=Math.floor((30-total+previous.size)/4);
  const slots=Math.max(previous.size,Math.min((30-pool._size)/4,spare,count));
  trimRttSlots(renderer.detailPool,slots);
  trimRttSlots(pool,30-4*slots);
  protectRttSlots(renderer,previous);
  return previous
 }
}
function addTerrainSource(){
 const d=activeDem();
 map.addSource('heightmap',{type:'raster-dem',encoding:'terrarium',tileSize:d.tileSize,maxzoom:d.maxzoom,tiles:['dem://{z}/{x}/{y}'],attribution:d.attribution});
 // The pinned MapLibre patch reads this before constructing the RTT pool.
 map.getSource('heightmap').geoLoomRttSize=terrainTextureSize();
 if(terrainTextureSize()===512&&options.graphicsQuality!=='low')
  map.getSource('heightmap').geoLoomSelectRtt=makeRttSelector();
 map.getSource('heightmap').calculateTileZoom=(zoom,distance,height,centerDistance,fov,node)=>{
  const tilt=Math.max(0,1-height/centerDistance/.55),cosP=Math.max(0,Math.min(1,height/centerDistance));
  const steep=cosP<.62?1:0;
  const level=detailLod(zoom,distance,height,centerDistance)-tilt*(options.graphicsQuality==='high'?.35:1.65)-steep-(steep&&zoom<12?1:0);
  // Don't compound the imagery pitch penalty with the DEM penalty on
  // close, steep slopes. DEM still comes from its own capped source.
  if(node&&steep&&zoom>=12&&preferences.base==='satellite'&&options.graphicsQuality!=='low'){
   // A footprint can extend across the eye plane. Refine the closest
   // cells by distance to their edges even when the corners project behind us.
   const target=Math.floor(zoom)-1;
   if(node.z===target-1&&level<target){
    const n=2**node.z,p=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
    const dx=Math.abs(p.x*n-node.x-.5),dy=Math.abs(p.y*n-node.y-.5);
    const gap=Math.hypot(Math.max(0,Math.min(dx,n-dx)-.5),Math.max(0,dy-.5));
    if(gap*map.transform.worldSize/n<map.transform.width*.6)return target
   }
  }
  if(node&&steep&&zoom>=12&&preferences.base==='satellite'&&options.graphicsQuality==='high'){
   const scale=Math.hypot(distance,height)/centerDistance;
   const budget=Math.floor(zoom-Math.log2(Math.max(1,scale))-.25);
   if(node.z<budget&&node.z>=budget-2){
    const {span,area}=screenFootprint(node);
    if(span>720&&area>32000)return Math.max(level,node.z+1)
   }
  }
  // Terrain render textures inherit DEM resolution. Avoid losing several
  // imagery levels in the focus area, tapering the floor toward the horizon.
  if(steep&&zoom>=7&&zoom<12&&preferences.base==='satellite'&&satelliteMode()==='esri'&&options.graphicsQuality!=='low'){
   const rho=distance/centerDistance;
   if(rho<1.6)return Math.max(level,zoom-.4-Math.max(0,rho-1.05)*5)
  }
  return level
 };
 map.setTerrain({source:'heightmap',exaggeration:1});
 // Limit the terrain grid subdivisions per edge according to graphics quality.
 map.terrain.meshSize=graphicsPreset().terrainMesh
}
function switchDem(){
 if(demIndex+1>=demProviders.length||!terrainActive)return;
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
 if(!map.getLayer('sunlight'))return;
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
  }},'lakes');
  setTerrainLightVisible(!map.isMoving())
 }
 else if(map.getLayer('sunlight'))map.removeLayer('sunlight')
}
// Consecutive jumpTo calls each emit moveend. Avoid invalidating all
// terrain textures twice per frame during orbit and look gestures.
let restoreLighting;
map.on('movestart',()=>{
 clearTimeout(restoreLighting);
 if(lightActive)setTerrainLightVisible(false)
});
map.on('moveend',()=>{
 clearTimeout(restoreLighting);
 restoreLighting=setTimeout(()=>{
  if(lightActive)setTerrainLightVisible(true)
 },180)
});
function updateTerrain(){
 const active=!!preferences.terrain&&map.getZoom()>=minTerrainZoom;
 if(active!==terrainActive){
  terrainActive=active;demReady=false;demFailed=false;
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
map.on('zoomend',()=>{if(map.getLayer('land'))updateTerrain()});
let pendingTerrainDepth=false;
map.on('idle',()=>{
 if(!pendingTerrainDepth)return;
 pendingTerrainDepth=false;
 if(map.terrain&&map.painter?.terrainFacilitator)map.painter.terrainFacilitator.dirty=true
});
map.on('sourcedata',e=>{
 if(e.sourceId==='heightmap'&&e.tile&&terrainActive){
  // The screen-to-ground buffer can still describe the pre-DEM sphere.
  // Coalesce the burst of DEM events before the next idle pick.
  if(e.tile.dem)pendingTerrainDepth=true;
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
// Keep the sea-level reference until the camera or its target would be buried.
function cameraFloor(tr){
 if(!terrainActive||!map.terrain)return {elevation:0,clearance:0};
 const metersPerPixel=2*Math.PI*6371008.8*Math.cos(tr.center.lat*Math.PI/180)/tr.worldSize;
 const height=tr.cameraToCenterDistance*metersPerPixel*Math.cos(tr.pitchInRadians);
 const cam=tr.getCameraLngLat();
 const z=Math.min(activeDem().maxzoom,Math.floor(tr.zoom));
 const ground=cam?map.terrain.getElevationForLngLatZoom(cam,z)||0:0;
 const target=map.terrain.getElevationForLngLatZoom(tr.center,z)||0;
 const clearance=ground+250-height;
 return {elevation:Math.max(0,clearance,target-height*.5),clearance}
}
function globeElevation(tr){return cameraFloor(tr).elevation}
// A Ctrl+drag rotates about an existing eye. Its reference sphere is
// determined by the look solver, not by the terrain at the new target.
map.transformCameraUpdate=tr=>({elevation:look?tr.elevation:globeElevation(tr)});
// DEM tiles can arrive after the camera stops moving.
map.on('render',()=>{
 if(!terrainActive||!map.terrain||look||skyLook)return;
 const t=map.transform,h=globeElevation(t);
 if(Number.isFinite(h)&&Math.abs(h-t.elevation)>.5){
  t.setElevation(h);clearFootprints();map.triggerRepaint()
 }
});
