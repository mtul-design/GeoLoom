const defaultOptions={cacheLimit:'500',airQuality:'2',visibilityKm:'50',graphicsQuality:'medium',startup:'last',notation:'decimal',units:'metric',sensitivity:'1',invert:false,scaleVisible:true,coordsVisible:true};
// Graphics presets control LOD detail, terrain mesh subdivisions, sky resolution and raster tile LOD.
const graphicsPresets={
 low:{lodBias:-.45,lodDrop:1.45,ringNearRho:.14,ringDrops:[1.35,2,3.2,5.5,10],ringMotion:1,maxLevel:16,terrainMesh:24,skyDpr:1,zoomTileSize:512,restTileSize:512,reserveBytes:8*1024*1024,hdReserveBytes:12*1024*1024},
 medium:{lodBias:-.25,lodDrop:1,ringNearRho:.15,ringDrops:[1.35,2,3.2,5.5,10],ringMotion:1,maxLevel:16,terrainMesh:36,skyDpr:1.5,zoomTileSize:512,restTileSize:256,reserveBytes:16*1024*1024,hdReserveBytes:24*1024*1024},
 high:{lodBias:0,lodDrop:.55,ringNearRho:.16,ringDrops:[1.35,2,3.2,5.5,10],ringMotion:1,maxLevel:16,terrainMesh:48,skyDpr:2,zoomTileSize:256,restTileSize:256,reserveBytes:24*1024*1024,hdReserveBytes:32*1024*1024}
};
let options={...defaultOptions};
try{const saved=JSON.parse(localStorage.geoOptions||'{}');
 for(const k of Object.keys(defaultOptions))if(Object.hasOwn(saved,k))options[k]=saved[k]}catch(error){
 if(typeof logIssue==='function')logIssue('storage','Настройки приложения повреждены: '+error.message,error,{key:'geoOptions'})
}
// Preserve the previous layer preference until the first settings save.
try{
 const legacy=JSON.parse(localStorage['geo.layers']||'{}').airQuality;
 if(!Object.hasOwn(JSON.parse(localStorage.geoOptions||'{}'),'airQuality')&&[0,1,2,3].includes(legacy))options.airQuality=String(legacy)
}catch(error){if(typeof logIssue==='function')logIssue('storage','Старые настройки слоёв повреждены: '+error.message,error,{key:'geo.layers'})}
function validCacheLimit(value){
 const n=Number(value);
 return Number.isInteger(n)&&n>=100&&n<=2048?n:500
}
const desktopBudget=window.__geoLoomAppInfo?.cacheBudgetMB;
options.cacheLimit=String(validCacheLimit(desktopBudget??options.cacheLimit));
function showCacheLimit(){
 const n=validCacheLimit($('cacheLimit').value);
 const label=n%1024===0?n/1024+' ГБ':n+' МБ';
 $('cacheLimitValue').textContent=label;
 $('cacheLimit').setAttribute('aria-valuetext',label)
}
function terrainTextureSize(){
 // High used 1024² per draped tile, four times the storage of a 512² target.
 return options.graphicsQuality==='low'?256:512
}
function graphicsPreset(){return graphicsPresets[options.graphicsQuality]||graphicsPresets.medium}
function initialCamera(home){
 if(options.startup==='don')return {center:[40.2,50.7],zoom:5.35};
 if(options.startup==='last')try{
  const c=JSON.parse(localStorage.geoView);
  if(c&&Array.isArray(c.center)&&[...c.center,c.pitch,c.zoom,c.bearing].every(Number.isFinite))return c
 }catch(error){if(localStorage.geoView&&typeof logIssue==='function')logIssue('storage','Сохранённый вид повреждён: '+error.message,error,{key:'geoView'})}
 return home
}
function sexagesimal(p){
 function f(v,a,b){
  const n=Math.round(Math.abs(v)*3600);
  return Math.floor(n/3600)+'°'+Math.floor(n/60)%60+'′'+n%60+'″ '+(v<0?b:a)
 }
 return f(p[1],'N','S')+' '+f(p[0],'E','W')
}
function rememberView(){
 try{localStorage.geoView=JSON.stringify({center:map.getCenter().wrap().toArray(),zoom:map.getZoom(),pitch:map.getPitch(),bearing:map.getBearing()})}catch{}
}
function fillSettings(data,theme){
 $('appearance').value=theme;
 for(const k of Object.keys(defaultOptions)){
  const el=$(k);el[el.type==='checkbox'?'checked':'value']=data[k]
 }
 showCacheLimit()
}
function applyGraphics(){
 if(typeof map==='undefined'||!map?.style?._loaded)return;
 const preset=graphicsPreset();
 if(map.terrain&&map.getSource('heightmap')?.geoLoomRttSize!==terrainTextureSize()){
  removeSunlight();map.setTerrain(null);map.removeSource('heightmap');
  demReady=false;addTerrainSource();syncTerrainLight()
 }
 if(map.terrain&&map.terrain.meshSize!==preset.terrainMesh){
  map.terrain.meshSize=preset.terrainMesh;
  if(map.terrain._meshCache)map.terrain._meshCache={}
 }
 if(typeof imageryResolution==='function')imageryResolution(map.isMoving()?preset.zoomTileSize:preset.restTileSize);
 if(typeof trimReserves==='function')trimReserves();
 if(typeof resizeSky==='function')resizeSky();
 if(typeof queueSky==='function')queueSky();
 map.triggerRepaint()
}
function applySettings(){
 document.querySelector('footer').hidden=!options.coordsVisible;
 document.querySelector('.maplibregl-ctrl-scale').hidden=!options.scaleVisible;
 scaleBar.setUnit(options.units);
 updateCoords(map.getCenter());
 applyGraphics();
 renderLibrary();updateMetric()
}
function openSettings(focusId){
 layersOpen(false);
 fillSettings(options,document.documentElement.dataset.theme||'dark');
 $('cacheHelp').textContent=desktopBudget?
  'Все карты, рельеф и погода. Общий лимит до 2 ГБ вступает в силу после перезапуска. При уменьшении удаляются старые данные.':
  'В браузере лимит действует на локальные снимки и погоду. Общий сетевой кэш доступен в приложении Windows.';
 if(typeof updateCacheStatus==='function')updateCacheStatus();
 $('options').showModal();
 if(focusId)$(focusId).focus()
}
function setupSettings(){
 $('cacheLimit').oninput=showCacheLimit;
 $('closeOptions').onclick=()=>$('options').close();
 $('defaults').onclick=()=>{fillSettings(defaultOptions,'dark');if(typeof logEvent==='function')logEvent('info','settings','Сброшены значения настроек по умолчанию')};
 $('settingsForm').onsubmit=e=>{
  e.preventDefault();
  for(const key of Object.keys(defaultOptions)){
   const el=$(key);options[key]=el.type==='checkbox'?el.checked:el.value
  }
  document.documentElement.dataset.theme=$('appearance').value;
  try{localStorage.geoOptions=JSON.stringify(options);localStorage.geoTheme=$('appearance').value;if(typeof logEvent==='function')logEvent('info','settings','Настройки сохранены',{theme:options.appearance||$('appearance').value,units:options.units,notation:options.notation,graphicsQuality:options.graphicsQuality,airQuality:options.airQuality,visibilityKm:options.visibilityKm});}catch(error){
   if(typeof logIssue==='function')logIssue('storage','Не удалось сохранить настройки: '+error.message,error,{key:'geoOptions'});
   notify('Не удалось сохранить настройки на диске')
  }
  applyCacheLimit();rememberView();syncTheme();applySettings();applyLayers();$('options').close()
 };
 let saveTimer;
 map.on('moveend',()=>{clearTimeout(saveTimer);saveTimer=setTimeout(rememberView,200)});
 window.addEventListener('pagehide',rememberView);
}
