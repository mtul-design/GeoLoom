// A single request for all variables and screen samples, independent of display settings.
window.OpenMeteo=(()=>{
 const id='openMeteo',endpoint='https://api.open-meteo.com/v1/forecast';
 const metrics={
  temperature_2m:['Температура','°C',[-30,-10,0,15,30]],
  apparent_temperature:['Ощущается','°C',[-30,-10,0,15,30]],
  relative_humidity_2m:['Влажность','%',[0,25,50,75,100]],
  precipitation:['Осадки','мм',[0,.1,1,3,10]],
  snowfall:['Снегопад','см',[0,.1,.5,1,3]],
  cloud_cover:['Облачность','%',[0,25,50,75,100]],
  pressure_msl:['Давление на уровне моря','гПа',[970,990,1010,1030,1050]],
  wind_speed_10m:['Скорость ветра','м/с',[0,3,7,12,20]],
  wind_direction_10m:['Ветер откуда','°',[0,90,180,270,360]],
  wind_gusts_10m:['Порывы ветра','м/с',[0,5,10,15,25]]
 };
 const modes={both:'Точки и числа',numbers:'Числа',dots:'Цветные точки'};
 const colors=['#5157cc','#0083cc','#009677','#e69815','#d84343'];
 const metric=()=>Object.hasOwn(metrics,preferences.meteoMetric)?preferences.meteoMetric:'temperature_2m';
 const mode=()=>Object.hasOwn(modes,preferences.meteoMode)?preferences.meteoMode:'both';
 const layer={id,title:'Open-Meteo',group:'climate',custom:true,license:'CC BY 4.0',
  preview:'data/layer-previews/open-meteo.svg',source:'Open-Meteo',url:'https://open-meteo.com/',
  desc:'Погода сейчас · сетка по видимой карте. При включении координаты сетки отправляются в Open-Meteo.',
  details:'Модельные значения в точках сетки. Обновление после перемещения карты и каждые 15 минут. Стрелка показывает, куда дует ветер. Направление в градусах указывает, откуда он дует.',
  get legend(){
   const [title,unit,values]=metrics[metric()];
   return values.map((value,i)=>({color:colors[i],label:title+' · '+value+' '+unit}));
  }};
 let status='',points=[],rows=[],timer,request,loadedAt=0,active=false;
 const empty=()=>({type:'FeatureCollection',features:[]});
 function report(message){
  status=message;
  document.querySelectorAll('[data-meteo-status]').forEach(node=>node.textContent=message);
 }
 function controls(){
  const options=(items,selected)=>Object.entries(items).map(([key,title])=>
   '<option value="'+key+'"'+(key===selected?' selected':'')+'>'+(Array.isArray(title)?title[0]+' · '+title[1]:title)+'</option>').join('');
  return '<div class="meteo-controls"><label>Показатель<select data-meteo="metric">'+options(metrics,metric())+
   '</select></label><label>На карте<select data-meteo="mode">'+options(modes,mode())+
   '</select></label><output data-meteo-status aria-live="polite">'+status+'</output></div>';
 }
 function change(input){
  if(input.dataset.meteo==='metric')preferences.meteoMetric=input.value;
  else preferences.meteoMode=input.value;
  if(active)paint();
  saveLayerPreferences();
 }
 function grid(){
  const {clientWidth:w,clientHeight:h}=map.getCanvas();
  const cols=Math.min(6,Math.max(2,Math.floor(w/170))),count=Math.min(4,Math.max(2,Math.floor(h/140)));
  const result=[];
  for(let y=0;y<count;y++)for(let x=0;x<cols;x++){
   const p=new maplibregl.Point(w*(x+.5)/cols,60+(h-130)*(y+.5)/count);
   if(!map.transform.isPointOnMapSurface(p))continue;
   const ll=map.unproject(p).wrap();
   if(Number.isFinite(ll.lng)&&Math.abs(ll.lat)<=90)result.push([+ll.lng.toFixed(5),+ll.lat.toFixed(5)]);
  }
  return result;
 }
 function paint(){
  const name=metric(),[title,unit,values]=metrics[name],style=mode(),wind=name.startsWith('wind_');
  const data=empty();
  rows.forEach((row,i)=>{
   const current=row?.current,value=current?.[name];
   if(!Number.isFinite(value)||!points[i])return;
   const label=value.toLocaleString('ru-RU',{maximumFractionDigits:2})+' '+unit;
   const dir=current.wind_direction_10m;
   data.features.push({type:'Feature',geometry:{type:'Point',coordinates:points[i]},
    properties:{value,label,angle:Number.isFinite(dir)?(dir+180)%360:-1}});
  });
  const scale=['interpolate',['linear'],['get','value'],...values.flatMap((v,i)=>[v,colors[i]])];
  map.getSource(id).setData(data);
  map.setPaintProperty(id,'circle-color',scale);
  for(const [suffix,visible] of [['',style!=='numbers'],['-label',style!=='dots'],['-wind',wind]])
   map.setLayoutProperty(id+suffix,'visibility',visible?'visible':'none');
  if(rows.length){
   const time=rows[0]?.current?.time;
   const stamp=typeof time==='string'&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}$/.test(time)?time.slice(11)+' UTC':'';
   report(data.features.length?title+' · '+stamp+' · Точек: '+data.features.length:'Нет данных для этого показателя');
  }
 }
 async function refresh(){
  if(!active)return;
  const next=grid();
  if(!next.length){map.getSource(id).setData(empty());rows=[];points=[];report('Наведите карту на поверхность Земли');return}
  const age=Date.now()-loadedAt;
  if(age<900000&&JSON.stringify(next)===JSON.stringify(points)){
   timer=setTimeout(refresh,900000-age);return;
  }
  const controller=new AbortController();
  request=controller;
  const timeout=setTimeout(()=>controller.abort(),20000);
  const url=new URL(endpoint);
  url.search=new URLSearchParams({latitude:next.map(p=>p[1]).join(','),longitude:next.map(p=>p[0]).join(','),
    current:Object.keys(metrics).join(','),wind_speed_unit:'ms',timezone:'GMT'});
  report('Загрузка погоды…');
  try{
   const res=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
   if(!res.ok)throw Error();
   const body=await res.json(),list=Array.isArray(body)?body:[body];
   if(request!==controller)return;
   if(list.length!==next.length||list.some(row=>!row?.current))throw Error();
   points=next;rows=list;loadedAt=Date.now();
   paint();
  }catch{
   if(request!==controller)return;
   report('Не удалось обновить погоду. Повтор через 15 минут.');
   notify('Open-Meteo · не удалось получить данные');
  }finally{
   clearTimeout(timeout);
   if(request===controller){request=null;timer=setTimeout(refresh,900000)}
  }
 }
 function cancel(){
  clearTimeout(timer);
  request?.abort();request=null;
 }
 function moved(){cancel();timer=setTimeout(refresh,750)}
 function mount(){
  const arrow='meteo-arrow';
  if(!map.hasImage(arrow)){
   const canvas=new OffscreenCanvas(48,48),ctx=canvas.getContext('2d');
   ctx.beginPath();ctx.moveTo(24,4);ctx.lineTo(39,42);ctx.lineTo(24,34);ctx.lineTo(9,42);ctx.closePath();
   ctx.fillStyle='#15364b';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.stroke();
   map.addImage(arrow,ctx.getImageData(0,0,48,48),{pixelRatio:2});
  }
  map.addSource(id,{type:'geojson',data:empty(),attribution:'<a href="https://open-meteo.com/">Open-Meteo</a> · CC BY 4.0'});
  map.addLayer({id,source:id,type:'circle',paint:{'circle-radius':8,'circle-stroke-width':2,'circle-stroke-color':'white'}},layerBefore(id));
  map.addLayer({id:id+'-label',source:id,type:'symbol',layout:{'text-field':['get','label'],'text-size':14,
   'text-font':['IBM Plex Sans Regular'],'text-offset':[0,1.35],'text-allow-overlap':true},
   paint:{'text-color':'#122636','text-halo-color':'white','text-halo-width':2}},layerBefore(id));
  map.addLayer({id:id+'-wind',source:id,type:'symbol',filter:['>=','angle',0],layout:{
   'icon-image':arrow,'icon-rotate':['get','angle'],'icon-rotation-alignment':'map','icon-allow-overlap':true}},layerBefore(id));
 }
 for(const suffix of ['-wind','-label'])LayerStack.custom.set(id+suffix,id);
 function sync(){
  const on=!!preferences[id];
  if(on&&active&&map.getSource(id))return;
  if(active){
   cancel();map.off('moveend',moved);map.off('resize',moved);
   active=false;report('');
   for(const suffix of ['-wind','-label',''])if(map.getLayer(id+suffix))map.removeLayer(id+suffix);
   if(map.getSource(id))map.removeSource(id);
  }
  if(!on)return;
  mount();active=true;map.on('moveend',moved);map.on('resize',moved);
  paint();refresh();
 }
 return {layer,sync,controls,change};
})();
