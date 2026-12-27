const naturalEarth='https://www.naturalearthdata.com/';
const extraBaseMaps=['opentopo','esriTopo'];
const layerCatalog={
 osmOverlay:['OpenStreetMap','https://www.openstreetmap.org/','Оранжевые линии — главные дороги. Пунктир — железные дороги. При приближении видны здания и названия улиц.'],
 city:['Города и природа','https://www.geonames.org/','Города, сёла, реки, озёра, горы, острова и другие природные объекты. На схеме при приближении используются подписи OpenStreetMap.'],
 line:['Границы',naturalEarth,'Линии государственных границ. Положение на карте обобщено.'],
 water:['Реки и озёра',naturalEarth,'Синие линии — реки, заливка — водоёмы. На схеме при приближении используется OpenStreetMap.'],
 contours:['Изолинии высот','https://registry.opendata.aws/terrain-tiles/','Линии соединяют точки одинаковой высоты. Чем они ближе, тем круче склон. Шаг уменьшается при приближении.'],
 ggc250:['ГГЦ 250 м','https://nakarte.me/','ГосГИСЦентр · 1 см на карте соответствует 250 м. Коричневые линии — рельеф, синий — вода, зелёный — растительность. Покрытие неполное.'],
 topo1000:['Генштаб 1 км','https://nakarte.me/','Топографические листы · 1 см соответствует 1 км. Синий — вода, зелёный — лес, коричневый — рельеф. Покрытие неполное.'],
 wikimapia:['Викимапия','https://wikimapia.org/','Контуры обозначают территории и объекты, отмеченные участниками Викимапии.'],
 opentopo:['OpenTopoMap','https://opentopomap.org/','Топографическая карта мира: рельеф, высоты, лес и дороги. © OpenStreetMap contributors, SRTM · CC BY-SA.'],
 esriTopo:['Esri Топо','https://www.arcgis.com/','Топографическая карта Esri World Topographic Map с рельефом и подписями.'],
 worldcover:['ESA WorldCover · 2021','https://esa-worldcover.org/','Земной покров · разрешение 10 м.'],
 night:['Ночные огни · 2012','https://earthdata.nasa.gov/','VIIRS · Чем светлее участок, тем ярче ночное освещение.'],
 temp2m:['Температура 2 м','https://www.ecmwf.int/en/forecasts/datasets/open-data','ECMWF Open Data · IFS/AIFS · 2t. Температура воздуха на высоте 2 м, °C.'],
 temp850:['Температура 850 гПа','https://www.ecmwf.int/en/forecasts/datasets/open-data','ECMWF Open Data · IFS/AIFS · t. Температура на уровне 850 гПа (≈1,5 км), °C.'],
 temp500:['Температура 500 гПа','https://www.ecmwf.int/en/forecasts/datasets/open-data','ECMWF Open Data · IFS/AIFS · t. Температура на уровне 500 гПа (≈5,5 км), °C.'],
 temp250:['Температура 250 гПа','https://www.ecmwf.int/en/forecasts/datasets/open-data','ECMWF Open Data · IFS/AIFS · t. Температура на уровне 250 гПа (≈10,5 км), °C.'],
 wind10m:['Ветер 10 м','https://www.ecmwf.int/en/forecasts/datasets/open-data','ECMWF Open Data · IFS/AIFS · 10u/10v. Скорость и направление ветра на высоте 10 м, м/с; частицы показывают поток.'],
 wind850:['Ветер 850 гПа','https://www.ecmwf.int/en/forecasts/datasets/open-data','ECMWF Open Data · IFS/AIFS · u/v. Скорость и направление ветра на уровне 850 гПа, м/с.'],
 wind250:['Ветер 250 гПа','https://www.ecmwf.int/en/forecasts/datasets/open-data','ECMWF Open Data · IFS/AIFS · u/v. Скорость и направление ветра на уровне 250 гПа, м/с.']
};
const weatherLayerIds=['temp2m','temp850','temp500','temp250','wind10m','wind850','wind250'];
const coverClasses=[
 ['006400','Деревья'],['ffbb22','Кустарники'],['ffff4c','Травы'],['f096ff','Посевы'],
 ['fa0000','Застройка'],['b4b4b4','Открытый грунт'],['f0f0f0','Снег и лёд'],['0064c8','Вода'],
 ['0096a0','Болота'],['00cf75','Мангры'],['fae6a0','Мхи и лишайники']
];
let paperId;
function paperAlpha(id){return preferences.paperOpacity?.[id]??(extraBaseMaps.includes(id)?100:80)}
function layerDetails(id){
 const [title,url,legend]=layerCatalog[id];
 $('detailTitle').textContent=title;
 $('legend').textContent=legend;
 if(id==='worldcover')for(const [color,text] of coverClasses){
  const item=document.createElement('span');
  item.style.setProperty('--swatch','#'+color);item.textContent=text;
  $('legend').append(item)
 }
 for(const old of document.querySelectorAll('#layerDetails .legendPill'))old.remove();
 if(id==='worldcover'&&$('originLink')){
  const pill=document.createElement('button');
  pill.type='button';pill.className='legendPill';pill.id='legendShortcut';
  pill.textContent=$('wcLegend').hidden?'Легенда на карте':'Скрыть легенду';
  pill.setAttribute('aria-pressed',String(!$('wcLegend').hidden));
  pill.onclick=()=>toggleWcLegend($('wcLegend').hidden);
  $('originLink').before(pill)
 }
 $('originLink').href=url;
 $('originLink').textContent='Источник · '+new URL(url).hostname.replace(/^www\./,'')+' ↗';
 for(const [section,key] of Object.entries({osmOptions:'osmOverlay',waterOptions:'water',cityOptions:'city',wcLevel:'worldcover',lightLevel:'night',contourOptions:'contours'}))
  $(section).hidden=key!==id;
 if(id==='contours'&&typeof activeContourColor==='function'){
  const width=activeContourWidth();
  $('contourThickness').value=width;
  $('contourThicknessValue').textContent=contourWidthLabel(width);
  $('contourDensity').value=activeContourDensity();
  $('contourColor').value=activeContourColor()
 }
 const weather=weatherLayerIds.includes(id);
 $('weatherOptions').hidden=!weather;
 if(weather&&typeof fillWeatherDetails==='function')fillWeatherDetails(id);
 paperId=rasterMaps.includes(id)||extraBaseMaps.includes(id)?id:null;
 $('paperLevel').hidden=!paperId;
 if(paperId){
  $('paperOpacity').value=paperAlpha(id);
  $('paperPercent').textContent=paperAlpha(id)+'%'
 }
 const details=$('layerDetails');
 if(!details.open)details.show();
 if(!details.dataset.placed){
  details.dataset.placed='1';
  placeFloating(details,(innerWidth-details.offsetWidth)/2,Math.max(52,(innerHeight-details.offsetHeight)/2))
 }else{
  const r=details.getBoundingClientRect();placeFloating(details,r.left,r.top)
 }
}
const wcLegendEl=$('wcLegend');
function placeFloating(el,x,y){
 if(!el)return;
 const pad=8,w=el.offsetWidth,h=el.offsetHeight;
 el.style.left=Math.max(pad,Math.min(x,Math.max(pad,innerWidth-w-pad)))+'px';
 el.style.top=Math.max(pad,Math.min(y,Math.max(pad,innerHeight-h-pad)))+'px'
}
function makeDraggable(el,handle,onDrop){
 if(!el||!handle)return;
 let drag=null;
 handle.addEventListener('pointerdown',e=>{
  if(e.button||e.target.closest('button,a,input,select'))return;
  const r=el.getBoundingClientRect();drag={id:e.pointerId,dx:e.clientX-r.left,dy:e.clientY-r.top};
  handle.setPointerCapture(e.pointerId);el.classList.add('dragging');e.preventDefault()
 });
 handle.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId)placeFloating(el,e.clientX-drag.dx,e.clientY-drag.dy)});
 const end=e=>{
  if(drag?.id!==e.pointerId)return;
  drag=null;el.classList.remove('dragging');
  if(handle.hasPointerCapture(e.pointerId))handle.releasePointerCapture(e.pointerId);
  onDrop?.()
 };
 handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);handle.addEventListener('lostpointercapture',e=>{if(drag?.id===e.pointerId){drag=null;el.classList.remove('dragging')}})
}
function saveFloating(el,key){
 if(!el)return;const r=el.getBoundingClientRect();
 try{localStorage.setItem(key,JSON.stringify([Math.round(r.left),Math.round(r.top)]))}catch{}
}
function restoreFloating(el,key,fallback){
 let pos=null;
 try{const raw=JSON.parse(localStorage.getItem(key)||'null');if(Array.isArray(raw)&&raw.length===2&&raw.every(Number.isFinite))pos=raw}catch{}
 if(pos)placeFloating(el,pos[0],pos[1]);else fallback()
}
const wcLegendGrid=$('wcLegendGrid');
if(wcLegendGrid)for(const [color,text] of coverClasses){
 const item=document.createElement('span');item.style.setProperty('--swatch','#'+color);item.textContent=text;wcLegendGrid.append(item)
}
function toggleWcLegend(show){
 if(!wcLegendEl)return;
 wcLegendEl.hidden=!show;
 if(show){
  if(!wcLegendEl.dataset.placed){
   wcLegendEl.dataset.placed='1';
   restoreFloating(wcLegendEl,'geo.wcLegendPos',()=>placeFloating(wcLegendEl,16,Math.max(64,innerHeight-wcLegendEl.offsetHeight-96)))
  }else{const r=wcLegendEl.getBoundingClientRect();placeFloating(wcLegendEl,r.left,r.top)}
 }
 try{localStorage.setItem('geo.wcLegend',show?'1':'0')}catch{}
 syncLegendButtons()
}
function syncLegendButtons(){
 const open=!!wcLegendEl&&!wcLegendEl.hidden;
 for(const btn of document.querySelectorAll('.legendBtn')){btn.classList.toggle('on',open);btn.setAttribute('aria-pressed',String(open))}
 const pill=$('legendShortcut');if(pill){pill.setAttribute('aria-pressed',String(open));pill.textContent=open?'Скрыть легенду':'Легенда на карте'}
}
if(wcLegendEl){
 makeDraggable(wcLegendEl,wcLegendEl.querySelector('.floatingLegendHead'),()=>saveFloating(wcLegendEl,'geo.wcLegendPos'));
 $('wcLegendClose').onclick=()=>toggleWcLegend(false);
 try{if(localStorage.getItem('geo.wcLegend')==='1')toggleWcLegend(true)}catch{}
}
const layerDetailsEl=$('layerDetails');
const layerDetailsHead=layerDetailsEl?.querySelector('.libtitle');
if(layerDetailsHead){
 layerDetailsHead.classList.add('dragHandle');layerDetailsHead.title='Перетащите окно';
 makeDraggable(layerDetailsEl,layerDetailsHead)
}
window.addEventListener('resize',()=>{
 if(layerDetailsEl?.open){const r=layerDetailsEl.getBoundingClientRect();placeFloating(layerDetailsEl,r.left,r.top)}
 if(wcLegendEl&&!wcLegendEl.hidden){const r=wcLegendEl.getBoundingClientRect();placeFloating(wcLegendEl,r.left,r.top)}
});
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return;
 if(layerDetailsEl?.open&&!document.querySelector('dialog[open]:not(#layerDetails)')){e.preventDefault();e.stopImmediatePropagation();layerDetailsEl.close();return}
 if(wcLegendEl&&!wcLegendEl.hidden&&!document.querySelector('dialog[open]')){e.preventDefault();e.stopImmediatePropagation();toggleWcLegend(false)}
},true);
$('paperOpacity').oninput=()=>{
 const value=Number($('paperOpacity').value);
 $('paperPercent').textContent=value+'%';
 (preferences.paperOpacity??={})[paperId]=value;
 if(map.getLayer(paperId))map.setPaintProperty(paperId,'raster-opacity',value/100)
};
$('paperOpacity').onchange=()=>{
 const value=Number($('paperOpacity').value);
 (preferences.paperOpacity??={})[paperId]=value;
 applyLayers()
};
function contourWidthLabel(value){return value.toLocaleString('ru-RU',{minimumFractionDigits:1,maximumFractionDigits:1})+'×'}
$('contourThickness').oninput=()=>{
 const value=Number($('contourThickness').value);
 $('contourThicknessValue').textContent=contourWidthLabel(value);
 preferences.contoursWidth=value;
 if(typeof applyContourStyle==='function')applyContourStyle()
};
$('contourThickness').onchange=()=>applyLayers();
$('contourDensity').onchange=()=>{preferences.contoursDensity=$('contourDensity').value;applyLayers()};
$('contourColor').oninput=()=>{
 preferences.contoursColor=$('contourColor').value;
 if(typeof applyContourStyle==='function')applyContourStyle()
};
$('contourColor').onchange=()=>applyLayers();
$('closeDetails').onclick=()=>$('layerDetails').close();
const viewScene=$('viewScene');
function setSceneStatus(kind,text,hidden){
 for(const el of document.querySelectorAll('[data-scene-status="'+kind+'"]')){
  if(text!==undefined)el.textContent=text;
  if(hidden!==undefined)el.hidden=hidden
 }
}
document.addEventListener('change',e=>{
 const el=e.target.closest?.('[data-scene]');
 if(!el)return;
 const kind=el.dataset.scene;
 if(kind==='terrain'&&typeof toggleTerrain==='function')toggleTerrain(el.checked);
 else if(kind==='space'){preferences.space=el.checked;applyLayers()}
 else if(kind==='cloud'){preferences.cloudMode=el.value;applyLayers()}
 else if(kind==='ocean'){
  preferences.oceanSurface=el.checked;applyLayers();
  if(typeof syncOceanSurface==='function')syncOceanSurface()
 }
});
document.addEventListener('click',e=>{
 if(!e.target.closest?.('[data-scene-action="reset"]'))return;
 Object.assign(preferences,{terrain:false,space:true,cloudMode:'local',oceanSurface:true});
 applyLayers();
 if(typeof syncOceanSurface==='function')syncOceanSurface()
});
function layerRow(id){
 const [name]=layerCatalog[id];
 const row=document.createElement('div'),label=document.createElement('label');
 const check=document.createElement('input'),more=document.createElement('button');
 row.className='layer-row';
 check.type='checkbox';check.id=id;
 label.append(check,name);
 more.textContent='⋯';more.title='Настройки, легенда и источник · '+name;
 more.setAttribute('aria-label',more.title);
 more.onclick=()=>layerDetails(id);
 row.oncontextmenu=e=>{e.preventDefault();layerDetails(id)};
 if(id==='worldcover'){
  const legendBtn=document.createElement('button');
  legendBtn.type='button';legendBtn.className='legendBtn';legendBtn.textContent='▦';
  legendBtn.title='Показать или скрыть легенду WorldCover';
  legendBtn.setAttribute('aria-label',legendBtn.title);legendBtn.setAttribute('aria-pressed',String(!!$('wcLegend')&&!$('wcLegend').hidden));
  legendBtn.onclick=e=>{e.stopPropagation();toggleWcLegend($('wcLegend').hidden)};
  row.append(label,legendBtn,more);return row
 }
 row.append(label,more);return row
}
const layerGroups=[
 {title:'Векторные слои',ids:['osmOverlay','city','line','water','contours']},
 {title:'Картографические подложки',ids:['topo1000','ggc250','opentopo','esriTopo','wikimapia']},
 {title:'Данные и освещение',ids:['worldcover','night']},
 {title:'Погода · ECMWF Open Data',open:true,weather:true}
];
for(const group of layerGroups){
 const box=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('div');
 box.className='layer-group';box.open=!!group.open;box.dataset.defaultOpen=String(box.open);
 summary.textContent=group.title;body.className='layer-group-body';
 box.append(summary,body);
 if(group.weather){
  const controls=document.createElement('div');controls.className='weather-controls';
  controls.innerHTML='<label><span>Модель</span><select id="ecmwfModel"><option value="ifs025">IFS · 25 км (0.25°)</option><option value="ifs01">IFS · 9 км (0.1°)</option><option value="aifs025">AIFS · 25 км (0.25°)</option></select></label><label><span>Срок прогноза</span><select id="ecmwfStep"><option value="0">+0 ч</option><option value="6" selected>+6 ч</option><option value="12">+12 ч</option><option value="18">+18 ч</option><option value="24">+24 ч</option><option value="30">+30 ч</option><option value="36">+36 ч</option><option value="42">+42 ч</option><option value="48">+48 ч</option><option value="54">+54 ч</option><option value="60">+60 ч</option><option value="66">+66 ч</option><option value="72">+72 ч</option></select></label><small id="ecmwfStatus" class="panel-note" role="status">Данные ECMWF Open Data · CC BY 4.0</small>';
  body.append(controls);
  for(const [title,ids] of [['Температура',['temp2m','temp850','temp500','temp250']],['Ветер',['wind10m','wind850','wind250']]]){
   const sub=document.createElement('details'),subSummary=document.createElement('summary'),subBody=document.createElement('div');
   sub.className='layer-group';sub.open=false;sub.dataset.defaultOpen='false';
   subSummary.textContent=title;subBody.className='layer-group-body';
   for(const id of ids)subBody.append(layerRow(id));
   sub.append(subSummary,subBody);body.append(sub)
  }
 }else for(const id of group.ids)body.append(layerRow(id));
 $('overlays').append(box)
}
const satMenu=$('satelliteMenu');
function syncSatelliteMenu(){
 const mode=typeof satelliteMode==='function'?satelliteMode():'sentinel';
 for(const item of satMenu.querySelectorAll('[data-satellite-mode]'))
  item.setAttribute('aria-checked',String(item.dataset.satelliteMode===mode));
}
function closeSatelliteMenu(){satMenu.hidden=true}
$('satellite').addEventListener('contextmenu',e=>{
 e.preventDefault();e.stopPropagation();
 syncSatelliteMenu();satMenu.hidden=false;
 const pad=8,r=satMenu.getBoundingClientRect();
 satMenu.style.left=Math.max(pad,Math.min(e.clientX||0,innerWidth-r.width-pad))+'px';
 satMenu.style.top=Math.max(pad,Math.min(e.clientY||0,innerHeight-r.height-pad))+'px';
});
for(const item of satMenu.querySelectorAll('[data-satellite-mode]')){
 item.onclick=()=>{closeSatelliteMenu();setSatelliteMode(item.dataset.satelliteMode)};
}
$('satelliteSources').onclick=()=>{closeSatelliteMenu();$('sourcesDialog').showModal()};
document.addEventListener('pointerdown',e=>{
 if(!satMenu.hidden&&!satMenu.contains(e.target)&&!e.target.closest?.('#satellite'))closeSatelliteMenu();
},true);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!satMenu.hidden){e.stopPropagation();closeSatelliteMenu()}
},true);
window.addEventListener('resize',closeSatelliteMenu);
$('osm').oncontextmenu=e=>{
 e.preventDefault();
 if(streetBase())layerDetails('osmOverlay');else $('sourcesDialog').showModal()
};

const commandGroups=[
 [{label:'Импорт в ГИС…',items:[['Таблицы и ГИС-файлы…',()=>importLibrary()],['Своё изображение на карту…',()=>typeof ImageOverlay!=='undefined'&&ImageOverlay.openImport&&ImageOverlay.openImport()]]},['Экспорт в ГИС…',()=>exportLibrary()],['Экспорт карты…',()=>typeof MapExport!=='undefined'&&MapExport.open()],['Мои объекты',()=>{toggleLibrary(true);if(bin)resetList()}],['Корзина',()=>{toggleLibrary(true);resetList(true)}]],
 [['Карта и слои',()=>layersOpen(true)],['Источники карт','sourcesBtn'],['Добавить метку','pin'],['Линия · измерить расстояние','ruler'],['Измерить путь',()=>choose('path')]],
 [['Весь мир','world'],['Север сверху','north']],
 [['Настройки приложения…',()=>openSettings()],['Управление камерой…',()=>openSettings('sensitivity')],['Сеть и хранилище…',()=>openSettings('clearCache')],['Журнал событий…',()=>typeof openLogs==='function'&&openLogs()],['Справка по управлению',()=>$('guide').showModal()],[()=>typeof updateAboutLabel==='function'?updateAboutLabel():'О GeoLoom',()=>{openSettings();setTimeout(()=>$('updateCheck')?.focus(),80)}]]
];
const commandBar=$('menubar'),commands=$('commands');
let currentMenu;
function closeCommands(){
 currentMenu?.setAttribute('aria-expanded','false');
 currentMenu=null;commands.hidden=true;
 if(viewScene.parentElement===commands)viewScene.hidden=true
}
commandBar.querySelectorAll(':scope > button').forEach((button,index)=>{
 button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','commands');
 button.onclick=()=>{
  const same=button===currentMenu;
  closeCommands();if(same)return;
  currentMenu=button;button.setAttribute('aria-expanded','true');
  commands.replaceChildren();
  for(const entry of commandGroups[index]){
   if(entry&&entry.items){
    const sub=document.createElement('div');sub.className='cmd-sub';
    const toggle=document.createElement('button');toggle.type='button';toggle.setAttribute('aria-haspopup','menu');toggle.setAttribute('aria-expanded','false');
    toggle.append(document.createTextNode(entry.label),Object.assign(document.createElement('i'),{className:'cmd-arrow',textContent:'▸'}));
    const menu=document.createElement('div');menu.className='cmd-submenu';menu.setAttribute('role','menu');menu.hidden=true;
    for(const [label,fn] of entry.items){
     const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.textContent=label;
     b.onclick=e=>{e.stopPropagation();closeCommands();fn()};menu.append(b)
    }
    const setOpen=open=>{sub.classList.toggle('open',open);menu.hidden=!open;toggle.setAttribute('aria-expanded',String(open))};
    toggle.onclick=e=>{e.stopPropagation();setOpen(true);menu.querySelector('button')?.focus()};
    toggle.onmouseenter=()=>setOpen(true);
    sub.onmouseleave=()=>setOpen(false);
    toggle.onkeydown=e=>{if(e.key==='ArrowRight'||e.key==='Enter'){e.preventDefault();e.stopPropagation();setOpen(true);menu.querySelector('button')?.focus()}else if(e.key==='ArrowLeft'||e.key==='Escape'){e.preventDefault();e.stopPropagation();setOpen(false);toggle.focus()}};
    menu.onkeydown=e=>{
     const items=[...menu.querySelectorAll('button')],i=items.indexOf(document.activeElement);
     if(e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();items[(i+1)%items.length]?.focus()}
     else if(e.key==='ArrowUp'){e.preventDefault();e.stopPropagation();items[(i-1+items.length)%items.length]?.focus()}
     else if(e.key==='ArrowLeft'||e.key==='Escape'){e.preventDefault();e.stopPropagation();setOpen(false);toggle.focus()}
    };
    sub.append(toggle,menu);commands.append(sub);continue
   }
   const [name,action]=entry;
   const item=document.createElement('button');
   item.textContent=typeof name==='function'?name():name;
   item.setAttribute('role','menuitem');
   item.onclick=()=>{closeCommands();if(typeof action==='string')$(action).click();else action()};
   commands.append(item)
  }
  if(index===2){viewScene.hidden=false;commands.append(viewScene)}
  commands.hidden=false;
  commands.style.left=Math.min(button.offsetLeft,innerWidth-commands.offsetWidth-8)+'px'
 };
 button.onmouseenter=()=>{if(currentMenu&&currentMenu!==button)button.click()}
});
document.addEventListener('pointerdown',e=>{if(!commandBar.contains(e.target))closeCommands()});
commandBar.onfocusout=e=>{if(e.relatedTarget&&!commandBar.contains(e.relatedTarget))closeCommands()};
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&currentMenu){
  e.stopImmediatePropagation();currentMenu.focus();closeCommands()
 }
},true);
