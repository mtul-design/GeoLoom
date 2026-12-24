const demProviders=[
 {name:'Mapzen',tileSize:256,maxzoom:12,url:'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',attribution:'<a href="https://registry.opendata.aws/terrain-tiles/">Рельеф © Mapzen и поставщики</a>'},
 {name:'Mapterhorn',tileSize:512,maxzoom:12,url:'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',attribution:'<a href="https://mapterhorn.com/attribution">Рельеф © Mapterhorn</a>'}
];
let demIndex=0,terrainActive=false,demReady=false,demFailed=false,lightActive=false;
const minTerrainZoom=6;
function activeDem(){return demProviders[demIndex]}
async function fetchDemTile(z,x,y,signal){
 const url=activeDem().url.replace('{z}',z).replace('{x}',x).replace('{y}',y);
 const res=await fetch(url,{signal});
 if(!res.ok)throw Error('DEM HTTP '+res.status);
 return createImageBitmap(await res.blob())
}
maplibregl.addProtocol('dem',async({url},controller)=>{
 const m=url.match(/^dem:\/\/(\d+)\/(\d+)\/(\d+)$/);
 if(!m)throw Error('Некорректный DEM-тайл');
 const bmp=await fetchDemTile(m[1],m[2],m[3],controller.signal);
 if(controller.signal.aborted){bmp.close();throw new DOMException('Aborted','AbortError')}
 const cv=new OffscreenCanvas(bmp.width,bmp.height),ctx=cv.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(bmp,0,0);bmp.close();
 const img=ctx.getImageData(0,0,cv.width,cv.height),d=img.data;
 // Keep bathymetry in separate bathy tiles; terrain gets flat sea surface at 0 m.
 for(let i=0;i<d.length;i+=4){
  const h=d[i]*256+d[i+1]+d[i+2]/256-32768;
  if(h<0){d[i]=128;d[i+1]=0;d[i+2]=0}
 }
 ctx.putImageData(img,0,0);
 return {data:cv.transferToImageBitmap()}
});
maplibregl.addProtocol('bathy',async({url},controller)=>{
 const m=url.match(/^bathy:\/\/(\d+)\/(\d+)\/(\d+)$/);
 if(!m)throw Error('Некорректный тайл глубин');
 const bmp=await fetchDemTile(m[1],m[2],m[3],controller.signal);
 if(controller.signal.aborted){bmp.close();throw new DOMException('Aborted','AbortError')}
 const cv=new OffscreenCanvas(bmp.width,bmp.height),ctx=cv.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(bmp,0,0);bmp.close();
 const img=ctx.getImageData(0,0,cv.width,cv.height),d=img.data;
 for(let i=0;i<d.length;i+=4){
  const h=d[i]*256+d[i+1]+d[i+2]/256-32768;
  if(h>=0){d[i+3]=0;continue}
  const t=Math.min(1,-h/4500),clear=Math.pow(1-t,1.7);
  d[i]=4+68*clear;
  d[i+1]=20+185*clear;
  d[i+2]=48+162*Math.pow(1-t,1.2);
  d[i+3]=(.12+.84*Math.pow(t,.55))*255
 }
 ctx.putImageData(img,0,0);
 return {data:cv.transferToImageBitmap()}
});
function removeBathy(){
 if(map.getLayer('bathy'))map.removeLayer('bathy');
 if(map.getSource('bathy'))map.removeSource('bathy')
}
function addBathy(){
 removeBathy();
 const d=activeDem();
 map.addSource('bathy',{type:'raster',tiles:['bathy://{z}/{x}/{y}'],tileSize:d.tileSize,maxzoom:8});
 map.addLayer({id:'bathy',type:'raster',source:'bathy',paint:{'raster-fade-duration':0}},map.getLayer('lakes')?'lakes':undefined)
}
function removeSunlight(){
 if(map.getLayer('sunlight'))map.removeLayer('sunlight');
 lightActive=false
}
function handleTerrainError(e){
 if(e.sourceId!=='heightmap')return false;
 if(e.error?.name==='AbortError'||!terrainActive||demFailed)return true;
 demFailed=true;
 if(demIndex+1<demProviders.length){
  setTimeout(()=>switchDem(),0);
  return true
 }
 setTimeout(()=>{
  if(!terrainActive)return;
  preferences.terrain=false;applyLayers();
  notify('Сервис высот недоступен. Карта осталась в 2D.')
 },0);
 return true
}
function addTerrainSource(){
 const d=activeDem();
 map.addSource('heightmap',{type:'raster-dem',encoding:'terrarium',tileSize:d.tileSize,maxzoom:d.maxzoom,tiles:['dem://{z}/{x}/{y}'],attribution:d.attribution});
 map.setTerrain({source:'heightmap',exaggeration:1})
}
function switchDem(){
 if(demIndex+1>=demProviders.length||!terrainActive)return;
 demIndex++;demReady=false;demFailed=false;
 removeSunlight();
 map.setTerrain(null);
 if(map.getSource('heightmap'))map.removeSource('heightmap');
 removeBathy();
 addTerrainSource();addBathy();syncTerrainLight();
 $('terrainStatus').textContent='Загрузка высот · '+activeDem().name+'…'
}
function syncTerrainLight(){
 const lit=terrainActive&&preferences.space!==false;
 if(lit===lightActive)return;
 lightActive=lit;
 if(lit)map.addLayer({id:'sunlight',type:'hillshade',source:'heightmap',paint:{
  'hillshade-exaggeration':.24,
  'hillshade-shadow-color':'rgba(12,26,36,0.34)',
  'hillshade-highlight-color':'rgba(255,242,214,0.12)',
  'hillshade-accent-color':'rgba(0,0,0,0)',
  'hillshade-illumination-anchor':'viewport',
  'hillshade-illumination-direction':315
 }},'lakes');
 else if(map.getLayer('sunlight'))map.removeLayer('sunlight')
}
function updateTerrain(){
 const active=!!preferences.terrain&&!options.offline&&map.getZoom()>=minTerrainZoom;
 if(active!==terrainActive){
  terrainActive=active;demReady=false;demFailed=false;
  if(active){
   addTerrainSource();addBathy()
  }else{
   removeSunlight();removeBathy();
   map.setTerrain(null);
   map.transform.setElevation(0);
   if(map.getSource('heightmap'))map.removeSource('heightmap');
  }
 }
 syncTerrainLight();
 $('terrainStatus').textContent=!preferences.terrain?'':!active?'Приблизьте карту для загрузки высот':demReady?'Рельеф · '+activeDem().name:'Загрузка высот…';
 $('terrainCheck').disabled=options.offline
}
function syncTerrain(){
 if(options.offline)preferences.terrain=false;
 const enabled=!!preferences.terrain;
 $('terrainCheck').checked=enabled;
 $('terrainStatus').hidden=!enabled;
 $('terrainCheck').disabled=options.offline;
 updateTerrain()
}
function toggleTerrain(enabled){
 preferences.terrain=enabled;applyLayers();
 if(enabled){
  const z=map.getZoom();
  map.easeTo({pitch:Math.max(58,map.getPitch()),zoom:z<minTerrainZoom?8.5:z,duration:700})
 }else map.easeTo({pitch:0,duration:450})
}
$('terrainCheck').onchange=()=>toggleTerrain($('terrainCheck').checked);
map.on('zoomend',()=>{if(map.getLayer('land'))updateTerrain()});
map.on('sourcedata',e=>{
 if(e.sourceId==='heightmap'&&e.tile&&terrainActive){
  demFailed=false;
  if(!demReady){
   demReady=true;$('terrainStatus').textContent='Рельеф · '+activeDem().name
  }
 }
});
// Keep the sea-level reference until the camera or its target would be buried.
function globeElevation(tr){
 if(!terrainActive||!map.terrain)return 0;
 const metersPerPixel=2*Math.PI*6371008.8*Math.cos(tr.center.lat*Math.PI/180)/tr.worldSize;
 const height=tr.cameraToCenterDistance*metersPerPixel*Math.cos(tr.pitchInRadians);
 const cam=tr.getCameraLngLat();
 const ground=cam?map.terrain.getElevationForLngLat(cam,tr)||0:0;
 const target=map.terrain.getElevationForLngLat(tr.center,tr)||0;
 return Math.max(0,ground+250-height,target-height*.5)
}
map.transformCameraUpdate=tr=>({elevation:globeElevation(tr)});
// DEM tiles can arrive after the camera stops moving.
map.on('render',()=>{
 if(!terrainActive||!map.terrain)return;
 const t=map.transform,h=globeElevation(t);
 if(Number.isFinite(h)&&Math.abs(h-t.elevation)>.5){
  t.setElevation(h);map.triggerRepaint()
 }
});
