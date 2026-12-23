// Only requested online layers create a raster source. No bulk download or persistent tile cache.
const providers={
 satellite:{maxzoom:14,url:'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg',
 attribution:'<a href="https://maps.eox.at/">EOX::Maps</a> · EOxCloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016) · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>',exportAllowed:false},
 night:{maxzoom:8,url:'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_CityLights_2012/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
 attribution:'VIIRS 2012 · NASA Earth Observatory / NOAA via NASA GIBS',exportAllowed:false}
};
// Edge-limited sharpening on the satellite raster alone. Never alter labels or measurements.
function sharpen(tile){
 const {width:w,height:h,data}=tile;
 const orig=data.slice(),stride=w*4;
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const i=y*stride+4*x;
  const delta=k=>orig[k]-.25*(orig[k-4]+orig[k+4]+orig[k-stride]+orig[k+stride]);
  const detail=.25*delta(i)+.6*delta(i+1)+.15*delta(i+2);
  if(Math.abs(detail)<1.4)continue;
  const change=Math.max(-16,Math.min(16,detail*.85));
  for(let c=0;c<3;c++)data[i+c]=orig[i+c]+change
 }
}
maplibregl.addProtocol('sharpview',async({url},controller)=>{
 const coords=url.match(/^sharpview:\/\/(\d+)\/(\d+)\/(\d+)$/);
 if(!coords)throw Error('Некорректный адрес снимка');
 const tileUrl=providers.satellite.url.replace('{z}',coords[1]).replace('{y}',coords[2]).replace('{x}',coords[3]);
 const response=await fetch(tileUrl,{signal:controller.signal});
 if(!response.ok)throw Error('EOX HTTP '+response.status);
 const blob=await response.blob();
 if(controller.signal.aborted)throw new DOMException('Aborted','AbortError');
 try{
  const bitmap=await createImageBitmap(blob);
  const surface=new OffscreenCanvas(bitmap.width,bitmap.height);
  const ctx=surface.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(bitmap,0,0);bitmap.close();
  const tile=ctx.getImageData(0,0,surface.width,surface.height);
  sharpen(tile);ctx.putImageData(tile,0,0);
  return {data:await (await surface.convertToBlob({type:'image/png'})).arrayBuffer()}
 }catch{return {data:await blob.arrayBuffer()}}
});
let renderedQuality=null;
const baseNames={physical:'Физическая',vector:'Контурная',satellite:'Спутник · 2016'};
function tileFailure(id){
 if(!map.getSource(id))return;
 if(id==='satellite')preferences.base='physical';
 else preferences.night=false;
 applyLayers();
 notify(id==='satellite'?'Снимки недоступны. Включена локальная карта.':'Не удалось загрузить ночные огни. Слой отключён.')
}
function handleTileError(e){
 const id=e.sourceId||e.tile?.source;
 if(!Object.hasOwn(providers,id))return false;
 if(e.error?.name!=='AbortError')setTimeout(()=>tileFailure(id),0);
 return true
}
function raster(id,active){
 const config=providers[id];
 if(id==='satellite'&&active&&map.getSource(id)&&renderedQuality!==options.quality)raster(id,false);
 if(!active){
  if(map.getLayer(id))map.removeLayer(id);
  if(map.getSource(id))map.removeSource(id);
  return
 }
 if(!map.getSource(id)){
  const sat=id==='satellite',sharp=sat&&options.quality==='sharp';
  if(sat)renderedQuality=options.quality;
  // A 128 CSS pixel footprint requests one additional 256px WMTS level.
  const tileSize=sat&&options.quality!=='normal'?128:256;
  const template=sharp?'sharpview://{z}/{y}/{x}':config.url;
  map.addSource(id,{type:'raster',tiles:[template],maxzoom:config.maxzoom,tileSize,
   attribution:config.attribution+(sharp?' · усилена резкость':'')});
  const before=id==='satellite'&&map.getLayer('night')?'night':'lakes';
  map.addLayer({id,type:'raster',source:id,paint:{'raster-fade-duration':120}},before);
 }
 if(id==='satellite')map.setPaintProperty(id,'raster-contrast',options.quality==='sharp' ? .065 : 0);
 if(id==='night')map.setPaintProperty('night','raster-opacity',Number($('nightOpacity').value)/100)
}
function applyImagery(){
 if(options.offline){
  if(preferences.base==='satellite')preferences.base='physical';
  preferences.night=false
 }
 const id=preferences.base,night=!!preferences.night,sat=id==='satellite';
 document.body.classList.toggle('onlineMap',sat||night);
 $('night').checked=night;$('lightLevel').hidden=!night;
 $('satellite').disabled=$('night').disabled=options.offline;
 $('networkHint').textContent=options.offline?'Онлайн-слои выключены в настройках.':'Спутник и ночные огни загружаются через интернет.';
 $('sourceInfo').textContent=sat?'Sentinel-2 · 2016 · EOX. Реки обобщены и скрываются при приближении.':'Natural Earth · локальная карта';
 $('layersBtn').title='Карта и слои · '+baseNames[id];
 for(const n of Object.keys(baseNames)){
  $(n).classList.toggle('on',id===n);$(n).setAttribute('aria-pressed',String(n===id))
 }
 show(['earth'],id==='physical');
 raster('satellite',sat);raster('night',night);
 const fade=['interpolate',['linear'],['zoom'],7,1,10,0];
 for(const line of ['rivers','halo','don'])map.setPaintProperty(line,'line-opacity',sat?fade:1);
 map.setPaintProperty('lakes','fill-opacity',sat?['interpolate',['linear'],['zoom'],7,.18,10,0]:(night ? .18 : 1));
 map.setPaintProperty('cities','text-color',sat||night?'#ffffff':'#152b36');
 map.setPaintProperty('cities','text-halo-color',sat||night?'#102136':'#f1f3e7');
 map.setPaintProperty('borders','line-color',sat||night?'#f7f5de':'#493b45');
 level()
}
for(const id of Object.keys(baseNames))$(id).onclick=()=>{preferences.base=id;applyLayers()};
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
