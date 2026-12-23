const demProviders=[
 {name:'Mapzen',tileSize:256,maxzoom:12,url:'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',attribution:'<a href="https://registry.opendata.aws/terrain-tiles/">Рельеф © Mapzen и поставщики</a>'},
 {name:'Mapterhorn',tileSize:512,maxzoom:12,url:'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',attribution:'<a href="https://mapterhorn.com/attribution">Рельеф © Mapterhorn</a>'}
];
let demIndex=0,terrainActive=false,demReady=false,demFailed=false,lightActive=false;
const minTerrainZoom=6;
function activeDem(){return demProviders[demIndex]}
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
 map.addSource('heightmap',{type:'raster-dem',encoding:'terrarium',tileSize:d.tileSize,maxzoom:d.maxzoom,tiles:[d.url],attribution:d.attribution});
 map.setTerrain({source:'heightmap',exaggeration:1})
}
function switchDem(){
 if(demIndex+1>=demProviders.length||!terrainActive)return;
 demIndex++;demReady=false;demFailed=false;
 removeSunlight();
 map.setTerrain(null);
 if(map.getSource('heightmap'))map.removeSource('heightmap');
 addTerrainSource();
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
   if(map.getProjection().type!=='mercator')map.setProjection({type:'mercator'});
   addTerrainSource()
  }else{
   removeSunlight();
   map.setTerrain(null);
   map.transform.setElevation(0);
   if(map.getSource('heightmap'))map.removeSource('heightmap');
   if(map.getProjection().type!=='globe')map.setProjection({type:'globe'})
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
// Keep the camera above the real terrain while the center stays on the 0 m datum.
map.transformCameraUpdate=tr=>{
 if(!terrainActive||!map.terrain)return {};
 const alt=tr.getCameraAltitude(),cam=tr.getCameraLngLat();
 if(!cam||!Number.isFinite(alt))return {};
 const ground=map.terrain.getElevationForLngLat(cam,tr)||0;
 const want=ground+250,base=alt-tr.elevation;
 if(alt>=want)return tr.elevation>0?{elevation:0}:{};
 return {elevation:Math.max(0,want-base)}
};
