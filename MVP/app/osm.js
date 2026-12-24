const baseNames={satellite:'Спутник',hybrid:'Гибрид',osm:'Улицы',osmDark:'Тёмная',ggc250:'GGC 250m',ggc1000:'GGC 1km',topo1000:'Topo 1km',wikimapia:'Викимапия'};
const baseInfo={
 satellite:'EOX Sentinel-2 · z0–6 предустановлены, далее до z14 онлайн; выше 35 км — Sentinel-2, ниже — Esri World Imagery.',
 hybrid:'Снимки и OpenStreetMap · Выше 35 км — Sentinel-2, ниже — Esri World Imagery; дороги и подписи поверх.',
 osm:'OpenStreetMap · Светлая карта улиц, зданий и водоёмов.',
 osmDark:'OpenStreetMap · Тёмная карта с контрастными дорогами.',
 ggc250:'GGC 250m · Карты ГосГИСЦентра (тайлы Nakarte.me). Покрытие неполное: вне листов видна подложка.',
 ggc1000:'GGC 1km · Карты ГосГИСЦентра (тайлы Nakarte.me). Покрытие неполное: вне листов видна подложка.',
 topo1000:'Topo 1km · Топографические карты Генштаба (тайлы Nakarte.me). Покрытие неполное: вне листов видна подложка.',
 wikimapia:'Викимапия · Карта Wikimapia (CC BY-SA). Тайлы загружаются по мере просмотра.',
};
const osmGroups=['roads','rail','buildings','names'];
let osmWarning=false,osmStyle='';
const osmLayers=[];
function streetBase(){return ['osm','osmDark'].includes(preferences.base)}
function enabledOSM(group){
 return preferences.osmLayers?.[preferences.base]?.[group]??
  (streetBase()||preferences.base==='hybrid'&&group!=='buildings')
}
function usesOSM(){return streetBase()||osmGroups.some(enabledOSM)}
function setOSM(group,on){
 const byBase=preferences.osmLayers??={};
 (byBase[preferences.base]??={})[group]=on;
 applyLayers()
}
function updateOpacity(){
 const value=Number($('osmOpacity').value);
 $('osmPercent').textContent=value+'%';
 for(const {id,prop,factor} of osmLayers)if(prop)map.setPaintProperty(id,prop,value/100*factor)
}
function syncOSM(){
 const base=preferences.base,street=streetBase(),dark=base==='osmDark';
 const contrast=dark||['satellite','hybrid'].includes(base);
 $('osmOpacity').value=preferences.osmOpacity??100;
 $('layerBase').textContent=baseNames[base];
 for(const group of osmGroups){
  $(group).checked=enabledOSM(group);
  $('quick-'+group).setAttribute('aria-pressed',String(enabledOSM(group)))
 }
 $('osmStrength').hidden=!osmGroups.some(enabledOSM);
 map.setPaintProperty('land','fill-color',street?(dark?'#27313c':'#f3efe6'):'#dce4cb');
 if(street){
  map.setPaintProperty('sea','background-color',dark?'#112331':'#aad4e5');
  map.setPaintProperty('cities','text-color',dark?'#eef4ff':'#283849');
  map.setPaintProperty('cities','text-halo-color',dark?'#19232f':'#faf7ed');
  map.setPaintProperty('borders','line-color',dark?'#e1bddc':'#805876');
  show(['rivers','lakes'],false)
 }
 map.setLayerZoomRange('cities',1.5,street?7:24);
 const style=usesOSM()?base:'';
 if(style!==osmStyle){
  for(const {id} of osmLayers)map.removeLayer(id);
  osmLayers.length=0;
  if(!style)map.removeSource('osm');
  else buildOSM(street,dark,contrast);
  osmStyle=style;osmWarning=false
 }
 for(const {id,group} of osmLayers)
  show([id],group==='city'||group==='water'?preferences[group]:group==='base'||enabledOSM(group));
 updateOpacity()
}
function refreshOSM(){
 if(!osmWarning)return;
 osmWarning=false;osmStyle='';
 syncOSM()
}
// Only request Shortbread tiles for the current view through the browser cache.
function buildOSM(street,dark,contrast){
 if(!map.getSource('osm'))map.addSource('osm',{type:'vector',
  tiles:['https://vector.openstreetmap.org/shortbread_v1/{z}/{x}/{y}.mvt'],maxzoom:14,
  attribution:'<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'});
 function add(group,source,type,minzoom,paint,extra={},factor=1){
  const id='osm-'+group+'-'+osmLayers.length;
  map.addLayer({id,type,source:'osm','source-layer':source,minzoom,paint,...extra},'cities');
  const prop=osmGroups.includes(group)?(type==='symbol'?'text':type)+'-opacity':null;
  osmLayers.push({id,group,prop,factor})
 }
 const water=dark?'#112331':'#aad4e5';
 if(street){
  add('base','ocean','fill',0,{'fill-color':water});
  add('base','land','fill',5,{'fill-color':dark?'#263f39':'#d5e7c7'},
   {filter:['in','kind','forest','wood','park','grass','meadow','nature_reserve']});
  add('water','water_polygons','fill',0,{'fill-color':water});
  add('water','water_lines','line',8,{'line-color':dark?'#386383':'#84bdd7','line-width':1.4})
 }
 add('buildings','buildings','fill',13,{'fill-color':street?(dark?'#52616d':'#cfc4b7'):'#f5dfb2',
  'fill-outline-color':dark?'#728290':'#a3988e'}, {},street ? .94 : .48);
 const rail=['rail','light_rail','tram','subway','narrow_gauge'];
 const minor=['path','footway','cycleway','steps','service','track','pedestrian'];
 const roadWidth=width=>['interpolate',['linear'],['zoom'],5,.4,12,1.2,16,
  ['match',['get','kind'],minor,width*.31,['residential','unclassified'],width*.69,width]];
 const filter=['all',['!in','kind',...rail],['!=','rail',true]];
 add('roads','streets','line',5,{'line-color':contrast?'#182336':'#c7bfb4',
  'line-width':roadWidth(8)},{filter},.8);
 add('roads','streets','line',5,{'line-color':['match',['get','kind'],['motorway','trunk','primary','secondary'],
  dark?'#f5ba66':'#f6b85d',contrast?'#cdd7de':'#ffffff'],
  'line-width':roadWidth(6.4)},{filter});
 add('rail','streets','line',8,{'line-color':contrast?'#efa9bf':'#8c667e','line-width':1.6,'line-dasharray':[3,2]},
  {filter:['any',['in','kind',...rail],['==','rail',true]]});
 function label(group,source,minzoom,line){
  add(group,source,'symbol',minzoom,{'text-color':contrast?'#fff':'#293440',
   'text-halo-color':contrast?'#17232f':'#fffdf7','text-halo-width':1.5},
   {layout:{'text-field':['get','name'],'text-font':['Arial Regular'],'text-size':line?11:13,
    'symbol-placement':line?'line':'point','text-padding':5}})
 }
 if(street)label('city','place_labels',7,false);
 label('names','street_labels',12,true)
}
for(const group of osmGroups){
 $(group).onchange=()=>setOSM(group,$(group).checked);
 $('quick-'+group).onclick=()=>setOSM(group,!enabledOSM(group))
}
$('osmOpacity').oninput=updateOpacity;
$('osmOpacity').onchange=()=>{preferences.osmOpacity=Number($('osmOpacity').value);applyLayers()};
