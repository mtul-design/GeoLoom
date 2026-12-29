// Keep overrides separate so switching graphics presets restores their defaults.
const detailControls={
 clarity:['Снимки карты',0,3,['Экономно','Обычно','Чётко','Максимум']],
 terrainMesh:['Сетка рельефа',16,80],
 textureLevel:['Текстуры рельефа',0,2,['256 px','512 px','1024 px']],
 distance:['Дальность детализации',70,140],
 motion:['При движении',0,1,['Экономно','Чётко']],
 requests:['Запросы снимков',4,32],
 cacheLimit:['Кэш',100,2048]
};
let detailOverrides={};
try{
 const saved=JSON.parse(localStorage.geoDetail||'{}');
 if(saved?.quality===options.graphicsQuality){
  for(const [key,[,min,max]] of Object.entries(detailControls)){
   if(key!=='cacheLimit'&&Number.isInteger(saved[key])&&saved[key]>=min&&saved[key]<=max)detailOverrides[key]=saved[key]
  }
 }
}catch{}
function buildDetailPreset(){
 const quality=options.graphicsQuality;
 const base=graphicsPresets[quality]||graphicsPresets.medium;
 const p={...base,clarity:quality==='low'?0:quality==='high'?3:2,
  textureLevel:quality==='low'?0:quality==='high'?2:1,distance:100,motion:0,requests:26,...detailOverrides};
 p.texture=256*2**p.textureLevel;
 p.restTileSize=p.clarity===0?512:256;
 p.lodBias=[-.45,-.75,-.25,0][p.clarity];
 p.ringDrops=base.ringDrops.map(v=>1+(v-1)*p.distance/100);
 p.lodDrop=base.lodDrop*100/p.distance;
 p.ringMotion=1-p.motion;
 if(p.motion)p.zoomTileSize=256;
 return p
}
let detailPreset=buildDetailPreset();
function showDetailStats(fps,loaded){
 const status=$('detailStats');
 if(status)status.textContent=(fps?Math.round(fps)+' FPS':'Покой')+' · '+(loaded?'Загружено':'Загрузка…')
}
function syncDetail(reset=false){
 if(reset)detailOverrides={};
 detailPreset=buildDetailPreset();
 for(const [key,[,,,labels]] of Object.entries(detailControls)){
  const input=$('detail-'+key);
  const n=key==='cacheLimit'?Number(options.cacheLimit):detailPreset[key];
  const value=labels?.[n]??String(n)+(key==='distance'?' %':key==='cacheLimit'?' МБ':'');
  input.value=n;
  input.setAttribute('aria-valuetext',value);
  input.previousElementSibling.textContent=value
 }
 try{
  localStorage.geoDetail=JSON.stringify({quality:options.graphicsQuality,...detailOverrides})
 }catch{notify('Не удалось сохранить детализацию')}
}
function setupDetail(){
 const panel=document.createElement('section');
 panel.id='detailPanel';
 panel.setAttribute('aria-label','Детализация');
 panel.innerHTML=`<div id="detailGrip"><strong>Детализация</strong>
 <button aria-controls="detailBody" aria-expanded="true" aria-label="Свернуть">−</button></div>
 <div id="detailBody"><div id="detailRows"></div>
 <small></small><div class="detailBottom"><span id="detailStats">Загрузка…</span><button>Сбросить</button></div></div>`;
 document.body.append(panel);
 panel.querySelector('small').textContent=desktopBudget?'Лимит кэша изменится после перезапуска.':'Кэш браузера для снимков и погоды.';
 let timer;
 function update(){
  clearTimeout(timer);
  applyGraphics();
  map._update(true);
  drainTiles()
 }
 function saveCache(){
  try{localStorage.geoOptions=JSON.stringify(options)}catch{notify('Не удалось сохранить лимит кэша')}
  applyCacheLimit()
 }
 for(const [key,[name,min,max]] of Object.entries(detailControls)){
  const label=document.createElement('label');
  label.innerHTML=`<span>${name}</span><output></output><input type="range" id="detail-${key}" aria-label="${name}" min="${min}" max="${max}">`;
  $('detailRows').append(label);
  const input=label.lastElementChild;
  input.oninput=()=>{
   if(key==='cacheLimit')options.cacheLimit=input.value;
   else detailOverrides[key]=input.valueAsNumber;
   syncDetail();
   if(key!=='cacheLimit'){
    clearTimeout(timer);
    timer=setTimeout(update,120)
   }
  };
  input.onchange=key==='cacheLimit'?saveCache:update
 }
 syncDetail();
 panel.querySelector('.detailBottom button').onclick=()=>{
  options.cacheLimit=defaultOptions.cacheLimit;
  syncDetail(true);saveCache();update()
 };
 const grip=$('detailGrip'),toggle=grip.querySelector('button');
 function place(x,y){
  panel.style.right='auto';
  panel.style.left=Math.max(6,Math.min(x,innerWidth-panel.offsetWidth-6))+'px';
  panel.style.top=Math.max(6,Math.min(y,innerHeight-panel.offsetHeight-6))+'px'
 }
 function fit(){place(panel.offsetLeft,panel.offsetTop)}
 toggle.onclick=()=>{
  const folded=$('detailBody').hidden=!$('detailBody').hidden;
  toggle.textContent=folded?'+':'−';
  toggle.setAttribute('aria-expanded',String(!folded));
  toggle.setAttribute('aria-label',folded?'Развернуть':'Свернуть');
  fit()
 };
 grip.onpointerdown=e=>{
  if(e.button!==0||e.target.closest('button'))return;
  const dx=e.clientX-panel.offsetLeft,dy=e.clientY-panel.offsetTop;
  grip.setPointerCapture(e.pointerId);
  grip.onpointermove=event=>{
   if(grip.hasPointerCapture(event.pointerId))place(event.clientX-dx,event.clientY-dy)
  }
 };
 window.addEventListener('resize',fit);
 fit()
}
