const defaultOptions={tileRam:'512',tileDisk:window.__geoLoomAppInfo?.host?'10':'0',cacheLimit:'500',airQuality:'2',visibilityKm:'50',graphicsQuality:'medium',detailFactor:'2.25',terrainRange:'1',precision:'4',updateFrequency:'daily',startup:'last',notation:'decimal',units:'metric',sensitivity:'1',zoomSpeed:'3.2',zoomBraking:'30',zoomExponent:'1.25',invert:false,scaleVisible:true,coordsVisible:true};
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
options.detailFactor=defaultOptions.detailFactor;
options.terrainRange=normalizeTerrainRange(options.terrainRange);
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
function detailFactor(){return Number(defaultOptions.detailFactor)}
function normalizeTerrainRange(value){
 const n=Number(value);
 return n>=1&&n<=4?String(Math.round(n*4)/4):defaultOptions.terrainRange
}
function showTerrainRange(){
 $('terrainRangeValue').textContent=Number($('terrainRange').value).toLocaleString('ru-RU')+'×'
}
let detailFrame=0;
function scheduleDetailUpdate(){
 if(detailFrame||typeof map==='undefined'||!map?.style?._loaded)return;
 detailFrame=requestAnimationFrame(()=>{
  detailFrame=0;
  if(typeof map==='undefined'||!map?.style?._loaded)return;
  map._update(true);map.triggerRepaint()
 })
}
function initialCamera(home){
 if(options.startup==='don')return {center:[40.2,50.7],zoom:5.35};
 if(options.startup==='last')try{
  const c=JSON.parse(localStorage.geoView);
  if(c&&!Number.isFinite(c.elevation))delete c.elevation;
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
 try{localStorage.geoView=JSON.stringify({center:map.getCenter().wrap().toArray(),zoom:map.getZoom(),
  pitch:map.getPitch(),bearing:map.getBearing(),elevation:map.terrain&&!diving?map.transform.elevation:0})}catch{}
}
function decimalCoordinates(p,precision){
 const digits=['2','4','6'].includes(precision)?Number(precision):4;
 return p[1].toFixed(digits)+'°, '+p[0].toFixed(digits)+'°'
}
function refreshSettingsHints(){
 const dms=$('notation').value==='dms',sample=[37.617312,55.755826];
 $('precisionRow').hidden=dms;
 $('coordSample').textContent=dms?sexagesimal(sample):decimalCoordinates(sample,$('precision').value);
 $('qualityHint').textContent={
  low:'Меньше нагрузка на видеокарту. Подходит для ноутбуков.',
  medium:'Баланс плавности и чёткости карты.',
  high:'Более чёткий рельеф. Загружается больше данных.'
 }[$('graphicsQuality').value]
}
function jumpToPreference(section){
 const page=section.closest('.prefsPage');
 for(const item of document.querySelectorAll('#prefsScroll .prefsPage'))item.hidden=item!==page;
 for(const btn of $('prefsNav').querySelectorAll('button')){
  const active=btn.getAttribute('aria-controls')===page.id;
  btn.setAttribute('aria-current',String(active));
  btn.classList.toggle('active',active);
  if(active){
   if($('prefsCategory'))$('prefsCategory').value=btn.dataset.section;
   $('prefsSummary').textContent=btn.textContent.trim()
  }
 }
 $('prefsScroll').scrollTop=0
}
function showZoomOptions(){
 for(const [id,unit] of [['zoomSpeed','×'],['zoomBraking',' м'],['zoomExponent','']]){
  $(id+'Value').textContent=Number($(id).value).toLocaleString('ru-RU')+unit
 }
}
function fillSettings(data,theme){
 $('appearance').value=theme;
 for(const k of Object.keys(defaultOptions)){
  const el=$(k);if(!el)continue;el[el.type==='checkbox'?'checked':'value']=data[k]
 }
 showTerrainRange();
 showCacheLimit();showZoomOptions();refreshSettingsHints()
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
 scheduleDetailUpdate();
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
  'Все карты, рельеф и погода. Базовый лимит до 2 ГБ вступает в силу после перезапуска. При уменьшении удаляются старые данные.':
  'В браузере лимит действует на локальные снимки и погоду. Общий сетевой кэш доступен в приложении Windows.';
 if(typeof updateCacheStatus==='function')updateCacheStatus();
 $('options').showModal();
 jumpToPreference($('generalPrefs'));
 if(focusId){const el=$(focusId);jumpToPreference(el.closest('section'));el.focus()}
}
function setupSettings(){
 $('terrainRange').oninput=showTerrainRange;
 for(const id of ['zoomSpeed','zoomBraking','zoomExponent'])$(id).oninput=showZoomOptions;
 const category=document.createElement('select');
 category.id='prefsCategory';
 category.setAttribute('aria-label','Раздел настроек');
 for(const btn of $('prefsNav').querySelectorAll('button')){
  category.add(new Option(btn.textContent.trim(),btn.dataset.section));
  btn.onclick=()=>jumpToPreference($(btn.dataset.section))
 }
 category.onchange=()=>jumpToPreference($(category.value));
 $('prefsNav').append(category);
 $('settingsForm').addEventListener('change',refreshSettingsHints);
 $('cancelSettings').onclick=()=>$('options').close();
 $('cacheLimit').oninput=showCacheLimit;
 $('closeOptions').onclick=()=>$('options').close();
 $('defaults').onclick=()=>{fillSettings(defaultOptions,'dark');if(typeof logEvent==='function')logEvent('info','settings','Сброшены значения настроек по умолчанию')};
 $('settingsForm').onsubmit=e=>{
  e.preventDefault();
  for(const key of Object.keys(defaultOptions)){
   const el=$(key);if(!el)continue;options[key]=el.type==='checkbox'?el.checked:el.value
  }
  options.detailFactor=defaultOptions.detailFactor;
  options.terrainRange=normalizeTerrainRange(options.terrainRange);
  minTerrainZoom=terrainStartZoom();
  document.documentElement.dataset.theme=$('appearance').value;
  try{localStorage.geoOptions=JSON.stringify(options);localStorage.geoTheme=$('appearance').value;if(typeof logEvent==='function')logEvent('info','settings','Настройки сохранены',{theme:options.appearance||$('appearance').value,units:options.units,notation:options.notation,graphicsQuality:options.graphicsQuality,detailFactor:options.detailFactor,airQuality:options.airQuality,visibilityKm:options.visibilityKm});}catch(error){
   if(typeof logIssue==='function')logIssue('storage','Не удалось сохранить настройки: '+error.message,error,{key:'geoOptions'});
   notify('Не удалось сохранить настройки на диске')
  }
  applyCacheLimit();rememberView();syncTheme();applySettings();applyLayers();$('options').close()
 };
 let saveTimer;
 map.on('moveend',()=>{clearTimeout(saveTimer);saveTimer=setTimeout(rememberView,200)});
 window.addEventListener('pagehide',rememberView);
}
