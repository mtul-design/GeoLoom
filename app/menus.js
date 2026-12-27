const naturalEarth='https://www.naturalearthdata.com/';
const layerCatalog={
 osmOverlay:['OpenStreetMap','https://www.openstreetmap.org/','Оранжевые линии — главные дороги. Пунктир — железные дороги. При приближении видны здания и названия улиц.'],
 city:['Города и природа','https://www.geonames.org/','Города, сёла, реки, озёра, горы, острова и другие природные объекты. На схеме при приближении используются подписи OpenStreetMap.'],
 line:['Границы',naturalEarth,'Линии государственных границ. Положение на карте обобщено.'],
 water:['Реки и озёра',naturalEarth,'Синие линии — реки, заливка — водоёмы. На схеме при приближении используется OpenStreetMap.'],
 contours:['Изолинии высот','https://registry.opendata.aws/terrain-tiles/','Линии соединяют точки одинаковой высоты. Чем они ближе, тем круче склон. Шаг уменьшается при приближении.'],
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
function paperAlpha(id){
 return preferences.paperOpacity?.[id]??(typeof providers!=='undefined'&&providers[id]?.opacity!=null?providers[id].opacity:80)
}
function openLayerMeta(id){
 if(typeof OPEN_RASTERS!=='undefined'&&OPEN_RASTERS[id])return OPEN_RASTERS[id];
 if(typeof OPEN_VECTORS!=='undefined'&&OPEN_VECTORS[id])return OPEN_VECTORS[id];
 return null
}
function layerDetails(id){
 const open=openLayerMeta(id);
 const [title,url,legend]=open?[open.title,open.url,open.details]:layerCatalog[id];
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
 paperId=typeof paperLayers!=='undefined'&&paperLayers.includes(id)?id:null;
 $('paperLevel').hidden=!paperId;
 if(paperId){
  $('paperOpacity').value=paperAlpha(id);
  $('paperPercent').textContent=paperAlpha(id)+'%'
 }
 const details=$('layerDetails');
 if(!details.open)details.showModal()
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
// The UI is rendered by layers-ui.js. Legacy modules still bind to these
// checkbox ids, so keep them in a hidden container instead of the old list.
const legacyLayerIds=['osmOverlay','city','line','water','contours','worldcover','night',...weatherLayerIds];
for(const id of legacyLayerIds){
 const input=document.createElement('input');
 input.type='checkbox';input.id=id;input.hidden=true;input.tabIndex=-1;input.setAttribute('aria-hidden','true');
 $('layerInputs').append(input)
}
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
