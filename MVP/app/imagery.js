// Only requested online layers create a raster source. No bulk download or persistent tile cache.
const providers={
 satellite:{maxzoom:19,url:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
 attribution:'<a href="https://www.esri.com/">Esri World Imagery</a> · Esri, Maxar, Earthstar Geographics, and the GIS User Community',exportAllowed:false},
 night:{maxzoom:8,url:'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_CityLights_2012/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
 attribution:'VIIRS 2012 · NASA Earth Observatory / NOAA via NASA GIBS',exportAllowed:false}
};
let detailAvailable=true,retryTimer=0,retryStep=0;
function detailWanted(){
 return preferences.base==='satellite'&&!options.offline&&detailAvailable&&map.getZoom()>=4.5
}
function satelliteDetail(){
 const has=!!map.getSource('satellite'),want=detailWanted();
 if(has&&!want)raster('satellite',false);
 else if(!has&&want)raster('satellite',true)
}
map.on('zoomend',()=>{if(map.getLayer('land'))satelliteDetail()});
window.addEventListener('online',()=>{detailAvailable=true;applyLayers()});
const baseNames={physical:'Физическая',vector:'Контурная',satellite:'Спутник'};
function tileFailure(id){
 if(!map.getSource(id))return;
 if(id==='satellite'){
  detailAvailable=false;applyLayers();
  clearTimeout(retryTimer);
  retryTimer=setTimeout(()=>{
   if(options.offline||preferences.base!=='satellite')return;
   detailAvailable=true;satelliteDetail()
  },[4000,12000,30000][Math.min(retryStep++,2)]);
  notify('Онлайн-снимки временно недоступны. Остаётся локальная подложка Esri, повторю загрузку автоматически.')
 }else{
  preferences.night=false;applyLayers();
  notify('Не удалось загрузить ночные огни. Слой отключён.')
 }
}
map.on('sourcedata',e=>{if(e.sourceId==='satellite'&&e.tile&&retryStep)retryStep=0});
function handleTileError(e){
 const id=e.sourceId||e.tile?.source;
 if(!Object.hasOwn(providers,id))return false;
 if(e.error?.name!=='AbortError')setTimeout(()=>tileFailure(id),0);
 return true
}
function raster(id,active){
 const config=providers[id];
 if(!active){
  if(map.getLayer(id))map.removeLayer(id);
  if(map.getSource(id))map.removeSource(id);
  return
 }
 if(!map.getSource(id)){
  const sat=id==='satellite';
  map.addSource(id,{type:'raster',tiles:[config.url],maxzoom:config.maxzoom,tileSize:256,attribution:config.attribution});
  const before=map.getLayer('bathy')?'bathy':(sat&&map.getLayer('night')?'night':'lakes');
  map.addLayer({id,type:'raster',source:id,paint:{'raster-fade-duration':120}},before)
 }
 if(id==='night')map.setPaintProperty('night','raster-opacity',Number($('nightOpacity').value)/100)
}
function applyImagery(){
 if(options.offline){
  preferences.night=false;preferences.terrain=false
 }
 const id=preferences.base,night=!!preferences.night,sat=id==='satellite';
 document.body.classList.toggle('onlineMap',sat||night||!!preferences.terrain);
 $('night').checked=night;$('lightLevel').hidden=!night;
 $('night').disabled=options.offline;
 $('networkHint').textContent=options.offline?'Онлайн-слои выключены в настройках.':'Онлайн-снимки, рельеф и ночные огни загружаются через интернет.';
 $('sourceInfo').textContent=sat?(options.offline||!detailAvailable?'Esri World Imagery · локальная подложка z0–4':'Esri World Imagery · локальная подложка + онлайн z5–19'):'Natural Earth · локальная карта';
 $('layersBtn').title='Карта и слои · '+baseNames[id];
 for(const n of Object.keys(baseNames)){
  $(n).classList.toggle('on',id===n);$(n).setAttribute('aria-pressed',String(n===id));$(n).setAttribute('aria-checked',String(n===id))
 }
 show(['earth'],id==='physical');
 show(['marbleWorld','marble'],sat);
 show(['land'],!sat);
 map.setPaintProperty('sea','background-color',sat?'#061b32':'#28556f');
 satelliteDetail();raster('night',night);
 const fade=['interpolate',['linear'],['zoom'],7,1,10,0];
 map.setPaintProperty('rivers','line-opacity',sat?fade:1);
 map.setPaintProperty('lakes','fill-opacity',sat?['interpolate',['linear'],['zoom'],7,.18,10,0]:(night ? .18 : 1));
 map.setPaintProperty('cities','text-color',sat||night?'#ffffff':'#152b36');
 map.setPaintProperty('cities','text-halo-color',sat||night?'#102136':'#f1f3e7');
 map.setPaintProperty('borders','line-color',sat||night?'#f7f5de':'#493b45');
 syncTerrain();level()
}
for(const id of Object.keys(baseNames))$(id).onclick=()=>{preferences.base=id;detailAvailable=true;applyLayers()};
$('night').onchange=()=>{preferences.night=$('night').checked;applyLayers()};
$('nightOpacity').value=preferences.nightOpacity||65;
$('nightOpacity').oninput=()=>{
 if(map.getLayer('night'))map.setPaintProperty('night','raster-opacity',Number($('nightOpacity').value)/100)
};
$('nightOpacity').onchange=()=>{preferences.nightOpacity=$('nightOpacity').value;applyLayers()};
$('sourcesBtn').onclick=()=>$('sourcesDialog').showModal();
$('closeSources').onclick=()=>$('sourcesDialog').close();
document.addEventListener('click',e=>{
 if(e.target.closest('.maplibregl-ctrl-attrib a')){e.preventDefault();$('sourcesDialog').showModal()}
},true);
setupSettings();
const creditObserver=new ResizeObserver(([entry])=>{
 document.documentElement.style.setProperty('--creditGap',Math.max(0,entry.contentRect.height-16)+'px')
});
creditObserver.observe(document.querySelector('.maplibregl-ctrl-attrib'));
