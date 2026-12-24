const defaultOptions={airQuality:'2',visibilityKm:'50',startup:'last',notation:'decimal',units:'metric',sensitivity:'1',invert:false,scaleVisible:true,coordsVisible:true};
let options={...defaultOptions};
try{const saved=JSON.parse(localStorage.geoOptions||'{}');
 for(const k of Object.keys(defaultOptions))if(Object.hasOwn(saved,k))options[k]=saved[k]}catch{}
// Preserve the previous layer preference until the first settings save.
try{
 const legacy=JSON.parse(localStorage['geo.layers']||'{}').airQuality;
 if(!Object.hasOwn(JSON.parse(localStorage.geoOptions||'{}'),'airQuality')&&[0,1,2,3].includes(legacy))options.airQuality=String(legacy)
}catch{}
function initialCamera(home){
 if(options.startup==='don')return {center:[40.2,50.7],zoom:5.35};
 if(options.startup==='last')try{
  const c=JSON.parse(localStorage.geoView);
  if(c&&Array.isArray(c.center)&&[...c.center,c.pitch,c.zoom,c.bearing].every(Number.isFinite))return c
 }catch{}
 return home
}
function sexagesimal(p){
 function f(v,a,b){
  const n=Math.round(Math.abs(v)*3600);
  return Math.floor(n/3600)+'°'+Math.floor(n/60)%60+'′'+n%60+'″ '+(v<0?b:a)
 }
 return f(p[1],'N','S')+' '+f(p[0],'E','W')
}
function rememberView(){
 try{localStorage.geoView=JSON.stringify({center:map.getCenter().wrap().toArray(),zoom:map.getZoom(),pitch:map.getPitch(),bearing:map.getBearing()})}catch{}
}
function fillSettings(data,theme){
 $('appearance').value=theme;
 for(const k of Object.keys(defaultOptions)){
  const el=$(k);el[el.type==='checkbox'?'checked':'value']=data[k]
 }
}
function applySettings(){
 document.querySelector('footer').hidden=!options.coordsVisible;
 document.querySelector('.maplibregl-ctrl-scale').hidden=!options.scaleVisible;
 scaleBar.setUnit(options.units);
 updateCoords(map.getCenter());
 renderLibrary();updateMetric()
}
function setupSettings(){
 $('settingsBtn').onclick=()=>{
  layersOpen(false);fillSettings(options,document.documentElement.dataset.theme||'light');$('options').showModal()
 };
 $('closeOptions').onclick=()=>$('options').close();
 $('defaults').onclick=()=>fillSettings(defaultOptions,'light');
 $('settingsForm').onsubmit=e=>{
  e.preventDefault();
  for(const key of Object.keys(defaultOptions)){
   const el=$(key);options[key]=el.type==='checkbox'?el.checked:el.value
  }
  document.documentElement.dataset.theme=$('appearance').value;
  try{localStorage.geoOptions=JSON.stringify(options);localStorage.geoTheme=$('appearance').value}catch{notify('Не удалось сохранить настройки на диске')}
  rememberView();syncTheme();applySettings();applyLayers();$('options').close()
 };
 let saveTimer;
 map.on('moveend',()=>{clearTimeout(saveTimer);saveTimer=setTimeout(rememberView,200)});
 window.addEventListener('pagehide',rememberView);
}
