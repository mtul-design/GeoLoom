// Keep overrides separate so switching graphics presets restores their defaults.
// Preserve the saved 256/512 indices. Each terrain pool allocates 40–48 RGBA tiles.
const terrainTextureSizes=[256,512,640,768,896,1024];
const detailControls={
 detailFactor:['Карта и рельеф',DETAIL_MIN,DETAIL_MAX],
 terrainMesh:['Сетка рельефа',16,48],
 textureLevel:['Текстуры рельефа',0,terrainTextureSizes.length-1,terrainTextureSizes.map(size=>size+' px')],
 distance:['Дальность детализации снимков',70,140],
 terrainDistance:['Дальность детализации 3D-рельефа',50,500],
 motion:['При движении',0,1,['Экономно','Чётко']],
 requests:['Запросы снимков, до',4,26],
 cacheLimit:['Кэш',100,2048]
};
let detailOverrides={};
try{
 const saved=JSON.parse(localStorage.geoDetail||'{}');
 if(saved?.quality===options.graphicsQuality){
  for(const [key,[,min,max]] of Object.entries(detailControls)){
   if(key!=='cacheLimit'&&key!=='detailFactor'&&Number.isInteger(saved[key])&&saved[key]>=min&&saved[key]<=max)detailOverrides[key]=saved[key]
  }
 }
}catch{}
function buildDetailPreset(){
 const quality=options.graphicsQuality;
 const base=graphicsPresets[quality]||graphicsPresets.medium;
 const detailed=quality==='medium'||quality==='high';
 const p={...base,textureLevel:detailed?5:quality==='low'?0:1,distance:detailed?124:100,
  terrainDistance:detailed?124:100,motion:detailed?1:0,requests:26,...detailOverrides};
 p.texture=terrainTextureSizes[p.textureLevel];
 p.ringDrops=base.ringDrops.map(v=>1+(v-1)*p.distance/100);

 p.ringMotion=1-p.motion;

 return p
}
detailPreset=buildDetailPreset();
function syncDetail(reset=false){
 if(reset)detailOverrides={};
 detailPreset=buildDetailPreset();
 for(const [key,[,,,labels]] of Object.entries(detailControls)){
  const input=$('detail-'+key);
  const n=key==='detailFactor'?detailFactor():key==='cacheLimit'?Number(options.cacheLimit):detailPreset[key];
  const value=key==="detailFactor"?formatDetailFactor(n):labels?.[n]??String(n)+((key==='distance'||key==='terrainDistance')?' %':key==='cacheLimit'?' МБ':'');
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
 <small></small><div class="detailBottom"><span id="detailStats">Дальность 3D до 500 %</span><button>Сбросить</button></div></div>`;
 document.body.append(panel);
 panel.querySelector('small').textContent=desktopBudget?'Лимит кэша изменится после перезапуска.':'Кэш браузера для снимков и погоды.';
 let timer;
 function update(){
  clearTimeout(timer);
  applyGraphics();
  scheduleDetailUpdate();
  drainTiles()
 }
 function saveOptions(){
  try{localStorage.geoOptions=JSON.stringify(options)}catch{notify('Не удалось сохранить лимит кэша')}

 }
 for(const [key,[name,min,max]] of Object.entries(detailControls)){
  const label=document.createElement('label');
  label.innerHTML=`<span>${name}</span><output></output><input type="range" id="detail-${key}" aria-label="${name}" min="${min}" max="${max}">`;
  $('detailRows').append(label);
  const input=label.lastElementChild;
  if(key==='detailFactor'){
   input.step=DETAIL_STEP;
   const scale=document.createElement('span');
   scale.className='detailScale';
   scale.setAttribute('aria-hidden','true');
   for(let i=DETAIL_MIN;i<=DETAIL_MAX;i++){
    const tick=document.createElement('span');
    tick.textContent=formatDetailFactor(i);
    scale.append(tick)
   }
   label.append(scale)
  }
  if(key==='terrainDistance')label.title='Дальние склоны сохраняют детализацию дольше. Высокие значения увеличивают нагрузку и трафик.';
  if(key==='textureLevel')label.title='Размер текстуры одного тайла. Чем выше разрешение, тем больше расход видеопамяти.';
  input.oninput=()=>{
   // Preview the size while dragging without rebuilding the entire terrain pool.
   if(key==='textureLevel'){
    const value=detailControls.textureLevel[3][input.valueAsNumber];
    input.previousElementSibling.textContent=value;
    input.setAttribute('aria-valuetext',value);
    return
   }
   if(key==='cacheLimit'||key==='detailFactor')options[key]=input.value;
   else detailOverrides[key]=input.valueAsNumber;
   syncDetail();
   if(key!=='cacheLimit'){
    clearTimeout(timer);
    timer=setTimeout(update,120)
   }
  };
  input.onchange=()=>{
   if(key==='textureLevel'){
    detailOverrides.textureLevel=input.valueAsNumber;
    syncDetail()
   }
   if(key==='cacheLimit'||key==='detailFactor')saveOptions();
   if(key==='cacheLimit')applyCacheLimit();else update()
  }
 }
 syncDetail();
 panel.querySelector('.detailBottom button').onclick=()=>{
  options.cacheLimit=defaultOptions.cacheLimit;
  options.detailFactor=String(detailPreset.detailFactor);
  syncDetail(true);saveOptions();applyCacheLimit();update()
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
  panel.classList.toggle('folded',folded);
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
 toggle.click();
 panel.style.left="auto";panel.style.right="76px";
 window.addEventListener('resize',fit);
 fit()
}
