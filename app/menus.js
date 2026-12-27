const naturalEarth='https://www.naturalearthdata.com/';
const layerCatalog={
 osmOverlay:['OpenStreetMap','https://www.openstreetmap.org/','Оранжевые линии — главные дороги. Пунктир — железные дороги. При приближении видны здания и названия улиц.'],
 city:['Города и природа','https://www.geonames.org/','Города, сёла, реки, озёра, горы, острова и другие природные объекты. На схеме при приближении используются подписи OpenStreetMap.'],
 line:['Границы',naturalEarth,'Линии государственных границ. Положение на карте обобщено.'],
 water:['Реки и озёра',naturalEarth,'Синие линии — реки, заливка — водоёмы. На схеме при приближении используется OpenStreetMap.'],
 contours:['Изолинии высот','https://registry.opendata.aws/terrain-tiles/','Линии соединяют точки одинаковой высоты. Чем они ближе, тем круче склон. Шаг уменьшается при приближении.'],
 ggc250:['ГГЦ 250 м','https://nakarte.me/','ГосГИСЦентр · 1 см на карте соответствует 250 м. Коричневые линии — рельеф, синий — вода, зелёный — растительность. Покрытие неполное.'],
 topo1000:['Генштаб 1 км','https://nakarte.me/','Топографические листы · 1 см соответствует 1 км. Синий — вода, зелёный — лес, коричневый — рельеф. Покрытие неполное.'],
 wikimapia:['Викимапия','https://wikimapia.org/','Контуры обозначают территории и объекты, отмеченные участниками Викимапии.'],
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
function paperAlpha(id){return preferences.paperOpacity?.[id]??80}
function layerDetails(id){
 const [title,url,legend]=layerCatalog[id];
 $('detailTitle').textContent=title;
 $('legend').textContent=legend;
 if(id==='worldcover')for(const [color,text] of coverClasses){
  const item=document.createElement('span');
  item.style.setProperty('--swatch','#'+color);item.textContent=text;
  $('legend').append(item)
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
 paperId=rasterMaps.includes(id)?id:null;
 $('paperLevel').hidden=!paperId;
 if(paperId){
  $('paperOpacity').value=paperAlpha(id);
  $('paperPercent').textContent=paperAlpha(id)+'%'
 }
 $('layerDetails').showModal()
}
$('paperOpacity').oninput=()=>{
 const value=Number($('paperOpacity').value);
 $('paperPercent').textContent=value+'%';
 (preferences.paperOpacity??={})[paperId]=value;
 if(map.getLayer(paperId))map.setPaintProperty(paperId,'raster-opacity',value/100)
};
$('paperOpacity').onchange=()=>applyLayers();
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
 row.append(label,more);return row
}
const layerGroups=[
 {title:'Векторные слои',ids:['osmOverlay','city','line','water','contours']},
 {title:'Картографические подложки',ids:['ggc250','topo1000','wikimapia']},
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
function resetLayerGroups(){for(const box of document.querySelectorAll('#overlays .layer-group'))box.open=box.dataset.defaultOpen==='true'}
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
 [['Импорт в ГИС…',()=>importLibrary()],['Экспорт в ГИС…',()=>exportLibrary()],['Мои объекты',()=>{toggleLibrary(true);if(bin)resetList()}],['Корзина',()=>{toggleLibrary(true);resetList(true)}]],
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
  for(const [name,action] of commandGroups[index]){
   const item=document.createElement('button');
   item.textContent=typeof name==='function'?name():name;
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
