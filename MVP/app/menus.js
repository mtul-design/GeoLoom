const naturalEarth='https://www.naturalearthdata.com/';
const layerCatalog={
 osmOverlay:['OpenStreetMap','https://www.openstreetmap.org/','Оранжевые линии — главные дороги. Пунктир — железные дороги. При приближении видны здания и названия улиц.'],
 city:['Города',naturalEarth,'Названия населённых пунктов. На схеме при приближении используются подписи OpenStreetMap.'],
 line:['Границы',naturalEarth,'Линии государственных границ. Положение на карте обобщено.'],
 water:['Реки и озёра',naturalEarth,'Синие линии — реки, заливка — водоёмы. На схеме при приближении используется OpenStreetMap.'],
 contours:['Изолинии высот','https://registry.opendata.aws/terrain-tiles/','Линии соединяют точки одинаковой высоты. Чем они ближе, тем круче склон. Шаг уменьшается при приближении.'],
 ggc250:['ГГЦ 250 м','https://nakarte.me/','ГосГИСЦентр · 1 см на карте соответствует 250 м. Коричневые линии — рельеф, синий — вода, зелёный — растительность. Покрытие неполное.'],
 topo1000:['Генштаб 1 км','https://nakarte.me/','Топографические листы · 1 см соответствует 1 км. Синий — вода, зелёный — лес, коричневый — рельеф. Покрытие неполное.'],
 wikimapia:['Викимапия','https://wikimapia.org/','Контуры обозначают территории и объекты, отмеченные участниками Викимапии.'],
 worldcover:['ESA WorldCover · 2021','https://esa-worldcover.org/','Земной покров · разрешение 10 м.'],
 night:['Ночные огни · 2012','https://earthdata.nasa.gov/','VIIRS · Чем светлее участок, тем ярче ночное освещение.']
};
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
 for(const [section,key] of Object.entries({osmOptions:'osmOverlay',waterOptions:'water',cityOptions:'city',wcLevel:'worldcover',lightLevel:'night'}))
  $(section).hidden=key!==id;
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
});
document.addEventListener('click',e=>{
 if(!e.target.closest?.('[data-scene-action="reset"]'))return;
 Object.assign(preferences,{terrain:false,space:true,cloudMode:'local'});
 applyLayers()
});
for(const [id,[name]] of Object.entries(layerCatalog)){
 const row=document.createElement('div'),label=document.createElement('label');
 const check=document.createElement('input'),more=document.createElement('button');
 check.type='checkbox';check.id=id;
 label.append(check,name);
 more.textContent='⋯';more.title='Настройки, легенда и источник · '+name;
 more.setAttribute('aria-label',more.title);
 more.onclick=()=>layerDetails(id);
 row.oncontextmenu=e=>{e.preventDefault();layerDetails(id)};
 row.append(label,more);$('overlays').append(row)
}
for(const [base,id] of [['osm','osmOverlay'],['satellite',null]]){
 $(base).oncontextmenu=e=>{
  e.preventDefault();
  if(id&&streetBase())layerDetails(id);else $('sourcesDialog').showModal()
 }
}

const commandGroups=[
 [['Импорт GeoJSON…','import'],['Экспорт GeoJSON…','save'],['Мои объекты',()=>{toggleLibrary(true);if(bin)resetList()}],['Корзина',()=>{toggleLibrary(true);resetList(true)}]],
 [['Карта и слои',()=>layersOpen(true)],['Источники карт','sourcesBtn'],['Добавить метку','pin'],['Измерить путь','path']],
 [['Весь мир','world'],['Север сверху','north']],
 [['Настройки приложения…',()=>openSettings()],['Управление камерой…',()=>openSettings('sensitivity')],['Сеть и хранилище…',()=>openSettings('clearCache')],['Журнал ошибок…',()=>typeof openLogs==='function'&&openLogs()],['Справка по управлению',()=>$('guide').showModal()]]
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
   item.textContent=name;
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
