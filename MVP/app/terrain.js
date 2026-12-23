const demURL='https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
let terrainActive=false, demReady=false, lightActive=false;
const minTerrainZoom=6;
function handleTerrainError(e){
 if(e.sourceId!=='heightmap')return false;
 if(e.error?.name==='AbortError'||!terrainActive)return true;
 setTimeout(()=>{
  if(!terrainActive)return;
  preferences.terrain=false;applyLayers();
  notify('Сервис высот недоступен. Карта осталась в 2D.')
 },0);
 return true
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
  }},'lakes')
 }else if(map.getLayer('sunlight'))map.removeLayer('sunlight')
}
function updateTerrain(){
 const active=!!preferences.terrain&&!options.offline&&map.getZoom()>=minTerrainZoom;
 if(active!==terrainActive){
  terrainActive=active;demReady=false;
  if(active){
   map.addSource('heightmap',{type:'raster-dem',encoding:'terrarium',tileSize:256,maxzoom:12,tiles:[demURL],attribution:'<a href="https://registry.opendata.aws/terrain-tiles/">Рельеф © Mapzen и поставщики</a>'});
   map.setTerrain({source:'heightmap',exaggeration:1})
  }else{
   if(map.getLayer('sunlight'))map.removeLayer('sunlight');
   lightActive=false;
   map.setTerrain(null);
   if(map.getSource('heightmap'))map.removeSource('heightmap')
  }
 }
 syncTerrainLight();
 $('terrainStatus').textContent=!preferences.terrain?'':!active?'Приблизьте карту для загрузки высот':demReady?'Mapzen · высоты загружены':'Загрузка высот…';
 $('terrainBtn').classList.toggle('loading',active&&!demReady)
}
function syncTerrain(){
 if(options.offline)preferences.terrain=false;
 const enabled=!!preferences.terrain;
 $('terrainCheck').checked=enabled;
 $('terrainStatus').hidden=!enabled;
 $('terrainBtn').classList.toggle('on',enabled);
 $('terrainBtn').setAttribute('aria-pressed',String(enabled));
 $('terrainBtn').textContent=enabled?'2D':'3D';
 $('terrainBtn').title=enabled?'Отключить рельеф и вернуть вид сверху':'Включить 3D-рельеф';
 for(const id of ['terrainCheck','terrainBtn'])$(id).disabled=options.offline;
 updateTerrain()
}
function toggleTerrain(enabled){
 preferences.terrain=enabled;applyLayers();
 if(enabled){
  const z=map.getZoom();
  map.easeTo({pitch:Math.max(58,map.getPitch()),zoom:z<minTerrainZoom?8.5:z,duration:800})
 }else map.easeTo({pitch:0,duration:450})
}
$('terrainBtn').onclick=()=>toggleTerrain(!preferences.terrain);
$('terrainCheck').onchange=()=>toggleTerrain($('terrainCheck').checked);
map.on('zoomend',()=>{if(map.getLayer('land'))updateTerrain()});
map.on('sourcedata',e=>{
 if(e.sourceId==='heightmap'&&e.tile&&terrainActive&&!demReady){
  demReady=true;$('terrainStatus').textContent='Mapzen · высоты загружены';$('terrainBtn').classList.remove('loading')
 }
});
