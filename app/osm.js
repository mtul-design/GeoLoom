const baseNames={satellite:'Спутник',osm:'Улицы'};
const osmGroups=['roads','rail','buildings','names'];
let osmWarning=false,osmStyle='';
const osmLayers=[];
function streetBase(){return preferences.base==='osm'}
function osmEnabled(){
 return streetBase()?preferences.streetDetails!==false:
  preferences.osmEnabled??osmGroups.some(g=>preferences.osmLayers?.satellite?.[g])
}
function enabledOSM(group){return preferences.osmLayers?.[preferences.base]?.[group]??true}
function usesOSM(){return streetBase()||osmEnabled()&&osmGroups.some(enabledOSM)}
$('osmOverlay').onchange=()=>{
 preferences[streetBase()?'streetDetails':'osmEnabled']=$('osmOverlay').checked;
 if(osmEnabled()&&!osmGroups.some(enabledOSM))preferences.osmLayers[preferences.base]={};
 applyLayers()
};
function setOSM(group,on){
 const byBase=preferences.osmLayers??={};
 (byBase[preferences.base]??={})[group]=on;
 if(!osmGroups.some(enabledOSM))preferences[streetBase()?'streetDetails':'osmEnabled']=false;
 applyLayers()
}
function updateOpacity(){
 const value=Number($('osmOpacity').value);
 $('osmPercent').textContent=value+'%';
 for(const {id,prop,factor} of osmLayers)if(prop)map.setPaintProperty(id,prop,value/100*factor)
}
$('osmTheme').onchange=()=>{preferences.osmTheme=$('osmTheme').value;applyLayers()};
function syncOSM(){
 const base=preferences.base,street=streetBase();
 const theme=preferences.osmTheme??'auto';
 $('osmTheme').value=theme;
 const dark=theme==='auto'?street&&document.documentElement.dataset.theme==='dark':theme==='dark';
 const contrast=!street||dark;
 $('osmOpacity').value=preferences.osmOpacity??100;
 $('layerBase').textContent=baseNames[base];
 for(const group of osmGroups){
  $(group).checked=enabledOSM(group);
 }
 $('osmOverlay').checked=osmEnabled();
 map.setPaintProperty('land','fill-color',street?(dark?'#27313c':'#f3efe6'):'#dce4cb');
 if(street){
  map.setPaintProperty('sea','background-color',dark?'#112331':'#aad4e5');
  map.setPaintProperty('cities','text-color',['match',['get','kind'],'water',dark?'#a8dcff':'#1f5f8f','relief',dark?'#f0d3a6':'#6f5a45','land',dark?'#c5ebbf':'#3f6b4a',dark?'#eef4ff':'#283849']);
  map.setPaintProperty('cities','text-halo-color',dark?'#19232f':'#faf7ed');
  map.setPaintProperty('borders','line-color',dark?'#e1bddc':'#805876');
  show(['rivers','lakes'],false)
 }
 map.setLayerZoomRange('cities',1.5,street?7:24);
 const style=usesOSM()?base+dark+contrast:'';
 if(style!==osmStyle){
  for(const {id} of osmLayers){map.removeLayer(id);forgetLayerPriority(id)}
  osmLayers.length=0;
  if(!style)map.removeSource('osm');
  else buildOSM(street,dark,contrast);
  osmStyle=style;osmWarning=false
 }
 for(const {id,group} of osmLayers){
  if(group==='city')show([id],preferences.city);
  else if(group==='showRivers'||group==='showLakes')show([id],preferences.water&&$(group).checked);
  else show([id],group==='base'||osmEnabled()&&enabledOSM(group))
 }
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
  const priority=group==='base'||street&&['showRivers','showLakes'].includes(group)?LAYER_PRIORITY.base:
   ['showRivers','showLakes'].includes(group)?LAYER_PRIORITY.water:
   ['buildings','roads','rail'].includes(group)?LAYER_PRIORITY.osmOverlay:LAYER_PRIORITY.osmLabels;
  setLayerPriority(id,priority);
  const anchor=priority===LAYER_PRIORITY.base?'overview':layerBefore(id);
  map.addLayer({id,type,source:'osm','source-layer':source,minzoom,paint,...extra},anchor);
  const prop=osmGroups.includes(group)?(type==='symbol'?'text':type)+'-opacity':null;
  osmLayers.push({id,group,prop,factor})
 }
 const water=street&&dark?'#112331':'#aad4e5';
 if(street){
  add('base','ocean','fill',0,{'fill-color':water});
  add('base','land','fill',5,{'fill-color':dark?'#263f39':'#d5e7c7'},
   {filter:['in','kind','forest','wood','park','grass','meadow','nature_reserve']});
 }
 add('showLakes','water_polygons','fill',0,{'fill-color':water});
 add('showRivers','water_lines','line',8,{'line-color':street&&dark?'#386383':'#84bdd7','line-width':1.4});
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
 label('city','place_labels',7,false);
 label('names','street_labels',12,true)
}
for(const group of osmGroups){
 $(group).onchange=()=>setOSM(group,$(group).checked);
}
$('osmOpacity').oninput=updateOpacity;
$('osmOpacity').onchange=()=>{preferences.osmOpacity=Number($('osmOpacity').value);applyLayers()};
