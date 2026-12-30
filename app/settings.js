const defaultOptions={tileRam:'512',tileDisk:window.__geoLoomAppInfo?.host?'10':'0',cacheLimit:'500',airQuality:'2',visibilityKm:'50',graphicsQuality:'medium',detailFactor:'1',precision:'4',updateFrequency:'daily',startup:'last',notation:'decimal',units:'metric',sensitivity:'1',zoomSpeed:'1.5',zoomBraking:'60',zoomExponent:'1.3',invert:false,scaleVisible:true,coordsVisible:true};
// Graphics presets control LOD detail, terrain mesh subdivisions, sky resolution and raster tile LOD.
const graphicsPresets={
 low:{lodBias:-.45,lodDrop:1.45,ringNearRho:.14,ringDrops:[1.35,2,3.2,5.5,10],ringMotion:1,maxLevel:16,terrainMesh:24,skyDpr:1,zoomTileSize:512,restTileSize:512,reserveBytes:8*1024*1024,hdReserveBytes:12*1024*1024,detailFactor:0},
 medium:{lodBias:-.25,lodDrop:1,ringNearRho:.15,ringDrops:[1.35,2,3.2,5.5,10],ringMotion:1,maxLevel:16,terrainMesh:36,skyDpr:1.5,zoomTileSize:512,restTileSize:256,reserveBytes:16*1024*1024,hdReserveBytes:24*1024*1024,detailFactor:0},
 high:{lodBias:0,lodDrop:.55,ringNearRho:.16,ringDrops:[1.35,2,3.2,5.5,10],ringMotion:1,maxLevel:16,terrainMesh:48,skyDpr:2,zoomTileSize:256,restTileSize:256,reserveBytes:24*1024*1024,hdReserveBytes:32*1024*1024,detailFactor:1.75}
};
let options={...defaultOptions},savedOptions={};
try{const saved=JSON.parse(localStorage.geoOptions||'{}');savedOptions=saved;
 for(const k of Object.keys(defaultOptions))if(Object.hasOwn(saved,k))options[k]=saved[k]}catch(error){
 if(typeof logIssue==='function')logIssue('storage','Настройки приложения повреждены: '+error.message,error,{key:'geoOptions'})
}
if(Object.hasOwn(savedOptions,'graphicsQuality')&&!Object.hasOwn(savedOptions,'detailFactor'))options.detailFactor=String(graphicsPreset().detailFactor||0);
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
const DETAIL_MIN=-2,DETAIL_MAX=2,DETAIL_STEP=.25;
function normalizeDetailFactor(value){
 const n=Number(value);
 return Number.isFinite(n)?Math.round(Math.max(DETAIL_MIN,Math.min(DETAIL_MAX,n))/DETAIL_STEP)*DETAIL_STEP:0
}
function detailFactor(){return normalizeDetailFactor(options.detailFactor)}
function formatDetailFactor(value){
 const n=Math.round(value*100)/100;
 return (n>0?'+':'')+String(n).replace('-','−').replace('.',',')
}
function detailDefault(){
 const preset=graphicsPresets[$('graphicsQuality')?.value||options.graphicsQuality]||graphicsPreset();
 return normalizeDetailFactor(preset.detailFactor??0)
}
function syncDetailControl(value=detailFactor()){
 const slider=$('detailFactor'),out=$('detailValue');
 if(!slider)return;
 const v=normalizeDetailFactor(value);
 slider.value=String(v);
 if(out)out.textContent=formatDetailFactor(v);
 slider.setAttribute('aria-valuetext',formatDetailFactor(v)+' · сдвиг LOD')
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
function setupDetailControl(){
 const slider=$('detailFactor');
 if(!slider)return;
 syncDetailControl();
 slider.oninput=()=>syncDetailControl(slider.value);
 slider.ondblclick=()=>syncDetailControl(detailDefault());
 $('graphicsQuality')?.addEventListener('change',()=>syncDetailControl(detailDefault()))
}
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
 syncDetailControl(Number(data.detailFactor));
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
 syncDetailControl();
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
function setupZoomTuning(){
 const panel=document.createElement('aside');
 panel.setAttribute('aria-label','Настройка зума');
 Object.assign(panel.style,{
  position:'fixed',left:'16px',top:'96px',zIndex:'30',padding:'12px',
  width:'220px',background:'#18232a',color:'#fff',borderRadius:'8px',
  font:'13px system-ui',boxShadow:'0 2px 12px #0006'
 });
 const title=document.createElement('button');
 title.type='button';
 title.textContent='Настройка зума ▾';
 title.setAttribute('aria-expanded','true');
 Object.assign(title.style,{cursor:'move',touchAction:'none'});
 const controls=document.createElement('div');
 panel.append(title,controls);
 let drag=null,moved=false;
 title.addEventListener('pointerdown',event=>{
  if(event.button!==0)return;
  const rect=panel.getBoundingClientRect();
  moved=false;
  drag={x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};
  title.setPointerCapture(event.pointerId)
 });
 title.addEventListener('pointermove',event=>{
  if(!drag)return;
  const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
  if(!moved&&Math.hypot(dx,dy)<4)return;
  moved=true;
  panel.style.left=Math.max(0,Math.min(innerWidth-panel.offsetWidth,drag.left+dx))+'px';
  panel.style.top=Math.max(0,Math.min(innerHeight-panel.offsetHeight,drag.top+dy))+'px'
 });
 title.addEventListener('lostpointercapture',()=>{drag=null});
 title.addEventListener('click',event=>{
  if(event.detail&&moved){moved=false;return}
  controls.hidden=!controls.hidden;
  title.setAttribute('aria-expanded',String(!controls.hidden));
  title.textContent=controls.hidden?'Зум ▸':'Настройка зума ▾';
  panel.style.width=controls.hidden?'max-content':'220px';
  const rect=panel.getBoundingClientRect();
  panel.style.left=Math.max(0,Math.min(rect.left,innerWidth-rect.width))+'px';
  panel.style.top=Math.max(0,Math.min(rect.top,innerHeight-rect.height))+'px'
 });
 for(const id of ['zoomSpeed','zoomBraking','zoomExponent']){
  const control=$(id);
  const label=control.closest('label').cloneNode(true);
  const slider=label.querySelector('input'),value=label.querySelector('output');
  slider.removeAttribute('id');value.removeAttribute('id');
  label.style.display='block';
  label.style.marginTop='8px';
  slider.style.display='block';
  slider.style.width='100%';
  slider.value=options[id];
  const refresh=()=>{
   value.textContent=Number(slider.value).toLocaleString('ru-RU')+
    (id==='zoomSpeed'?'×':id==='zoomBraking'?' м':'')
  };
  refresh();
  slider.addEventListener('input',()=>{
   options[id]=slider.value;
   control.value=slider.value;
   refresh();
   showZoomOptions()
  });
  slider.addEventListener('change',()=>localStorage.geoOptions=JSON.stringify(options));
  document.addEventListener('geoZoomSettingsSaved',()=>{slider.value=options[id];refresh()});
  controls.append(label)
 }
 document.body.append(panel)
}
function setupSettings(){
 setupDetailControl();
 setupZoomTuning();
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
 $('detailReset').onclick=()=>syncDetailControl(detailDefault());
 $('cancelSettings').onclick=()=>$('options').close();
 $('cacheLimit').oninput=showCacheLimit;
 $('closeOptions').onclick=()=>{syncDetailControl();$('options').close()};
 $('options').addEventListener('close',()=>syncDetailControl());
 $('defaults').onclick=()=>{fillSettings(defaultOptions,'dark');if(typeof logEvent==='function')logEvent('info','settings','Сброшены значения настроек по умолчанию')};
 $('settingsForm').onsubmit=e=>{
  e.preventDefault();
  for(const key of Object.keys(defaultOptions)){
   const el=$(key);if(!el)continue;options[key]=el.type==='checkbox'?el.checked:el.value
  }
  document.dispatchEvent(new Event('geoZoomSettingsSaved'));
  options.detailFactor=String(normalizeDetailFactor(options.detailFactor));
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
