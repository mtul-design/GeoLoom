// Custom sources. Credentials live only in this page, outside saved definitions.
window.CustomLayers = (() => {
 const key='geo.customLayers.v1', records=new Map();
 const bingStyle='https://www.bing.com/maps/style?styleid=aerial';
 function templateOptions(template,scheme='auto',projection='3857'){
  const url=new URL(template);
  const tail=template.match(/^https:\/\/[^/?#{}]+([/?].*)$/i)?.[1];
  if(scheme==='auto')scheme=tail?.includes('{quadkey}')?'quadkey':tail?.includes('{-y}')?'tms':'xyz';
  if(projection==='auto')projection=url.hostname==='core-sat.maps.yandex.net'?'3395':'3857';
  const tokens={xyz:['{z}','{x}','{y}'],tms:['{z}','{x}','{-y}'],quadkey:['{quadkey}']}[scheme];
  if(!tail||url.username||url.password||/[#\\\s<>]/.test(template)||!tokens||
     !tokens.every(token=>tail.split(token).length===2)||
     /[{}]/.test(tokens.reduce((rest,token)=>rest.replace(token,''),tail))||
     !['3857','3395'].includes(projection)||(projection==='3395'&&scheme!=='xyz'))
   throw Error('Проверьте HTTPS-адрес, схему тайлов и проекцию.');
  return {url,scheme,projection};
 }
 function quadkey(z,x,y){
  let key='';
  for(let bit=z-1;bit>=0;bit--)key+=((x>>bit)&1)+2*((y>>bit)&1);
  return key;
 }
 function tileUrl(template,scheme,z,x,y){
  return template.replace('{z}',z).replace('{x}',x).replace('{y}',y)
   .replace('{-y}',2**z-1-y).replace('{quadkey}',quadkey(z,x,y));
 }
 function projectedRow(y,z){
  const n=2**z,e=.08181919084262149;
  const mercator=Math.PI*(1-2*y/n);
  const sin=Math.tanh(mercator);
  return y+n*e*Math.atanh(e*sin)/(2*Math.PI);
 }
 async function fetchTile(url,signal){
  const response=await fetch(url,{signal,credentials:'omit'});
  if(!response.ok)throw Error('Сервер тайлов вернул HTTP '+response.status+'.');
  return createImageBitmap(await response.blob());
 }
 async function reprojectTile(template,size,z,x,y,signal){
  const rows=Array.from({length:size},(_,i)=>projectedRow(y+(i+.5)/size,z));
  const images=new Map();
  try{
   for(const row of new Set(rows.map(Math.floor))){
    if(row<0||row>=2**z)continue;
    images.set(row,await fetchTile(tileUrl(template,'xyz',z,x,row),signal));
   }
   const canvas=new OffscreenCanvas(size,size),ctx=canvas.getContext('2d');
   rows.forEach((v,i)=>{
    const row=Math.floor(v),image=images.get(row);
    if(image){
     const py=Math.min(image.height-1,Math.floor((v-row)*image.height));
     ctx.drawImage(image,0,py,image.width,1,0,i,size,1);
    }
   });
   return (await canvas.convertToBlob()).arrayBuffer();
  }finally{images.forEach(image=>image.close())}
 }
 maplibregl.addProtocol('custom-mercator',async({url},controller)=>{
  const match=url.match(/^custom-mercator:\/\/(custom-[a-f0-9-]+)\/(\d+)\/(\d+)\/(\d+)$/);
  const record=match&&records.get(match[1]);
  if(!record||record.projection!=='3395')throw Error('Источник тайлов недоступен.');
  const [, ,z,x,y]=match;
  return {data:await reprojectTile(record.urlTemplate,record.tileSize,+z,+x,+y,controller.signal)};
 });
 async function resolveTemplate(template,signal){
  if(template!==bingStyle)return template;
  const response=await fetch(bingStyle,{signal,credentials:'omit'});
  if(!response.ok)throw Error('Bing вернул HTTP '+response.status+'.');
  const resolved=(await response.json()).sources?.['bing-aerial']?.tiles?.[0]?.replace(/^raster:\/\//,'https://');
  if(typeof resolved!=='string')throw Error('В стиле Bing нет спутникового шаблона.');
  const parsed=templateOptions(resolved,'quadkey','3857');
  if(!parsed.url.hostname.endsWith('.tiles.virtualearth.net'))throw Error('Неожиданный сервер тайлов Bing.');
  return resolved;
 }

 const secrets=new Map(),pollers=new Map();
 const terrain=r=>['terrarium','mapbox'].includes(r?.format);
 const vector=r=>['geojson','mvt'].includes(r?.format);
 function endpoint(raw){
  let url;
  try{url=new URL(raw)}catch{}
  if(!url||url.protocol!=='https:'||url.username||url.password||url.hash||/[\\\s<>]/.test(raw))
   throw Error('Нужен HTTPS-адрес без логина, пароля и фрагмента.');
  return url;
 }
 function checkPublicAddress(raw,secret){
  const url=endpoint(raw);
  for(const [name,value] of url.searchParams){
   if(value&&(/^(?:api[_-]?key|key|token|access[_-]?token|auth|signature|sig|password)$/i.test(name)||value===secret))
    throw Error('Уберите ключ из адреса и укажите его в разделе «Доступ к API».');
  }
  if(secret&&secret.length>=6&&(raw.includes(secret)||raw.includes(encodeURIComponent(secret))))
   throw Error('Уберите ключ из адреса. Он сохраняется вместе со слоем.');
 }
 async function requestData(r,raw,signal,secret=secrets.get(r.id)){
  const url=endpoint(raw),headers=new Headers();
  if(r.auth!=='none'){
   if(!secret||/[^\x20-\x7e]/.test(secret)||url.origin!==endpoint(r.urlTemplate).origin)throw Error('Введите ключ доступа для этого сервера.');
   if(r.auth==='query')url.searchParams.set(r.parameter,secret);
   else headers.set(r.auth==='bearer'?'Authorization':r.parameter,r.auth==='bearer'?'Bearer '+secret:secret);
  }
  let res;
  try{res=await fetch(url,{headers,signal,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'})}
  catch(e){signal?.throwIfAborted();throw Error('Нет соединения. Проверьте адрес и CORS.')}
  if(!res.ok)throw Error('HTTP '+res.status);
  return res;
 }
 function address(r,z,x,y){
  if(r.format==='wms'){
   const half=20037508.342789244,step=2*half/2**z;
   const box=[x*step-half,half-(y+1)*step,(x+1)*step-half,half-y*step];
   const url=endpoint(r.urlTemplate);
   const fields={SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetMap',SRS:'EPSG:3857',LAYERS:r.layerName,
     STYLES:'',FORMAT:'image/png',TRANSPARENT:'TRUE',WIDTH:r.tileSize,HEIGHT:r.tileSize,BBOX:box.join(',')};
   for(const k of [...url.searchParams.keys()])if(Object.hasOwn(fields,k.toUpperCase()))url.searchParams.delete(k);
   for(const [k,v] of Object.entries(fields))url.searchParams.set(k,v);
   return url.href;
  }
  return tileUrl(r.resolvedTemplate||r.urlTemplate,r.scheme,z,x,y);
 }
 maplibregl.addProtocol('loomtiles',async({url},controller)=>{
  const m=/^loomtiles:\/\/(custom-[a-f0-9-]+)\/(\d+)\/(\d+)\/(\d+)$/.exec(url);
  const r=m&&records.get(m[1]);
  if(!r)throw Error('Источник удалён.');
  const res=await requestData(r,address(r,+m[2],+m[3],+m[4]),controller.signal);
  return {data:await res.arrayBuffer()};
 });
 async function geoData(r,signal,secret){
  const res=await requestData(r,r.urlTemplate,signal,secret);
  let data;
  try{data=await res.json()}catch{throw Error('Ожидается ответ GeoJSON.')}
  if(data&&typeof data==='object'&&!Array.isArray(data)&&!['Feature','FeatureCollection'].includes(data.type)
    &&Object.hasOwn(data,r.lngKey)&&Object.hasOwn(data,r.latKey))data=[data];
  if(Array.isArray(data)){
   const features=data.map(item=>{
    if(item?.type==='Feature')return item;
    const coordinates=[item?.[r.lngKey],item?.[r.latKey]];
    if(!coordinates.every(Number.isFinite)||Math.abs(coordinates[0])>180||Math.abs(coordinates[1])>90)
     throw Error('Проверьте поля долготы и широты. Нужны числа в градусах.');
    return {type:'Feature',properties:item,geometry:{type:'Point',coordinates}};
   });
   data={type:'FeatureCollection',features};
  }
  if(data?.type==='Feature')data={type:'FeatureCollection',features:[data]};
  if(data?.type!=='FeatureCollection'||!Array.isArray(data.features)||data.features.some(f=>f?.type!=='Feature'))
   throw Error('Нужен GeoJSON, объект с координатами или массив таких объектов.');
  return data;
 }
 function renderVector(r,on){
  const id=r.id,geo=r.format==='geojson';
  if(!on){
   pollers.get(id)?.abort();pollers.delete(id);
   for(const type of ['circle','line','fill'])if(map.getLayer(id+'-'+type))map.removeLayer(id+'-'+type);
   if(map.getSource(id))map.removeSource(id);
   return;
  }
  if(!map.getSource(id)){
   map.addSource(id,geo?{type:'geojson',data:{type:'FeatureCollection',features:[]},attribution:r.attribution}:
    {type:'vector',tiles:[providers[id].url],minzoom:r.minzoom,maxzoom:r.maxzoom,attribution:r.attribution});
   if(geo){
    pollers.get(id)?.abort();
    const control=new AbortController();pollers.set(id,control);
    const refresh=async()=>{
     try{
      const data=await geoData(r,control.signal);
      if(!control.signal.aborted)map.getSource(id)?.setData(data);
     }catch(e){if(!control.signal.aborted)notify(r.title+' · '+e.message)}
     if(r.refresh&&!control.signal.aborted)setTimeout(()=>{if(!control.signal.aborted)refresh()},r.refresh*1000);
    };
    refresh();
   }
  }
  for(const [type,geometry,paint] of [['fill','Polygon',{}],['line','LineString',{'line-width':2}],['circle','Point',{'circle-radius':5}]]){
   const key=id+'-'+type;
   if(!map.getLayer(key))map.addLayer({id:key,type,source:id,...(geo?{}:{'source-layer':r.layerName}),
    filter:['==','$type',geometry],paint:{...paint,[type+'-color']:r.tint}},layerBefore(id));
   map.setPaintProperty(key,type+'-opacity',paperAlpha(id)/100);
  }
 }
 function activate(id){
  if(!terrain(records.get(id)))return;
  for(const r of records.values())if(terrain(r))preferences[r.id]=r.id===id;
  preferences.terrain=true;
 }
 function render(id,on){
  const r=records.get(id);
  if(!r)return false;
  if(r.auth!=='none'&&!secrets.has(id)){
   if(on)notify('Введите ключ в настройках слоя «'+r.title+'».');
   preferences[id]=false;on=false;
   if(!terrain(r)&&!vector(r))return true;
  }
  if(vector(r)){renderVector(r,on);return true}
  if(terrain(r)){
   if(on||customDem?.id===id)selectCustomDem(on?r:null);
   return true;
  }
  return false;
 }
 function validate(r){
  if(!/^custom-[a-f0-9-]+$/.test(r.id)||!r.title||!r.source||!r.license||
     ![r.title,r.source,r.license,r.desc,r.legendText,r.urlTemplate].every(s=>typeof s==='string'&&!/[<>]/.test(s)))
    throw Error('Заполните название, источник и лицензию. Символы < и > недопустимы.');
  const {lngKey='lon',latKey='lat',heightScale=1,format='raster',auth='none',parameter='',layerName='',tint='#2288ee',refresh=0}=r;
  if(!Number.isFinite(heightScale)||heightScale<0.1||heightScale>5||!['raster','wms','mvt','geojson','terrarium','mapbox','tilejson','wmts'].includes(format)||
    !['none','query','header','bearer'].includes(auth)||!/^#[a-f0-9]{6}$/i.test(tint)||
    !Number.isInteger(refresh)||refresh!==0&&(refresh<10||refresh>86400))throw Error('Проверьте тип и интервал обновления (0 или 10–86400 с).');
  if(['header','query'].includes(auth)&&!/^[a-z0-9_.-]{1,80}$/i.test(parameter))throw Error('Укажите имя параметра или заголовка.');
  if(['wms','mvt'].includes(format)&&(!layerName||/[<>]/.test(layerName)))throw Error('Укажите имя слоя на сервере.');
  const origin=endpoint(r.urlTemplate);
  const {url,scheme,projection}=['geojson','wms'].includes(format)?{url:origin,scheme:'xyz',projection:'3857'}:templateOptions(r.resolvedTemplate||r.urlTemplate,r.tileScheme??'auto',r.projectionChoice??'auto');
  if(projection==='3395'&&(format!=='raster'||auth!=='none'))throw Error('Для этого источника выберите EPSG:3857.');
  if(format==='tilejson'&&(!r.resolvedTemplate||auth!=='none'&&url.origin!==origin.origin))throw Error('Проверьте TileJSON. Ключ доступен только на исходном сервере.');
  if(r.resolvedTemplate&&format!=='tilejson'&&r.urlTemplate!==bingStyle)throw Error('Шаблон Bing изменился.');
  const minzoom=r.minzoom??0,zoomOffset=r.zoomOffset??0,fade=r.fade??120,resampling=r.resampling??'linear';
  if(!Number.isInteger(minzoom)||minzoom<0||minzoom>r.maxzoom||
     !Number.isInteger(zoomOffset)||Math.abs(zoomOffset)>2||
     !Number.isInteger(fade)||fade<0||fade>500||!['linear','nearest'].includes(resampling))
   throw Error('Проверьте диапазон зумов и настройки отображения.');
  if(![256,512].includes(r.tileSize)||!Number.isInteger(r.maxzoom)||r.maxzoom<1||r.maxzoom>22||
    !(r.opacity>=10&&r.opacity<=100)||r.preview&&!/^data:image\/webp;base64,[a-z0-9+/=]+$/i.test(r.preview))throw Error('Проверьте параметры слоя.');
  const sheet=r.legendSheet;
  if(sheet&&(!/^data:image\/webp;base64,[a-z0-9+/=]+$/i.test(sheet.src)||sheet.src.length>1500000||
    ![sheet.w,sheet.h].every(n=>Number.isInteger(n)&&n>=1&&n<=1200)))throw Error('Некорректная страница легенды.');
  const legend=r.legendText.split(/\r?\n/).filter(s=>s.trim()).map(s=>{
   const m=s.trim().match(/^(#[\da-f]{6})\s+(.+)$/i);
   if(!m)throw Error('Каждая строка легенды должна начинаться с цвета, например #3399ff Вода');
   return {color:m[1],label:m[2]};
  });
  return {lngKey,latKey,heightScale,format,auth,parameter,layerName,tint,refresh,id:r.id,title:r.title,desc:r.desc,details:r.desc||(`${format.toUpperCase()} · ${scheme.toUpperCase()}`),source:r.source,
   license:r.license,urlTemplate:r.urlTemplate,resolvedTemplate:r.resolvedTemplate||null,tileScheme:r.tileScheme??'auto',projectionChoice:r.projectionChoice??'auto',scheme,projection,url:url.origin,opacity:r.opacity,maxzoom:r.maxzoom,tileSize:r.tileSize,minzoom,zoomOffset,fade,resampling,
   preview:r.preview,legendText:r.legendText,legend,legendSheet:sheet||null,custom:true,group:'basemaps',
   attribution:(r.source+' · '+r.license).replaceAll('&','&amp;')};
 }
 function register(r){
  const id=r.id;
  records.set(id,r);
  OPEN_RASTERS[id]=r;
  const template=r.resolvedTemplate||r.urlTemplate;
  const proxy=r.auth!=='none'||['wms','mvt'].includes(r.format);
  const url=proxy?'loomtiles://'+id+'/{z}/{x}/{y}':r.projection==='3395'?`custom-mercator://${id}/{z}/{x}/{y}`:template.replace('{-y}','{y}');
  providers[id]={minzoom:r.minzoom,maxzoom:r.maxzoom,url,
    scheme:!proxy&&r.scheme==='tms'?'tms':'xyz',tileSize:r.tileSize / 2**r.zoomOffset,fade:r.fade,resampling:r.resampling,
    attribution:r.attribution,exportAllowed:false,paper:true,opacity:r.opacity};
  if(!paperLayers.includes(id))paperLayers.push(id);
 }
 try{for(const r of JSON.parse(localStorage.getItem(key)||'[]')){
  try{register(validate(r))}catch(e){console.warn('Пропущен слой',e.message)}
 }}catch(e){console.warn(e.message)}
 function open(id,changed,copyFrom){
  const old=records.get(id), dlg=document.createElement('dialog');
  dlg.className='xyz-editor';
  dlg.innerHTML=`<form>
   <div class="xyz-heading">
    <h2>Свой слой</h2>
    <button type="button" class="xyz-help-button" aria-label="Справка по тайлам" title="Справка по тайлам">?</button>
   </div>
   <div class="xyz-source-kind" data-source-picker>
    <label>Тип источника<select name="sourceKind"><option value="web">Веб-сервис, API или 3D-рельеф</option><option value="image">Локальное изображение</option><option value="gis">ГИС-файл</option></select></label>
   </div>
   <div class="xyz-local-source" data-local-source hidden>
    <p data-local-help></p><button type="button" data-local-open>Выбрать файл…</button><button type="button" data-local-cancel>Отмена</button>
   </div>
   <section data-web-fields><strong>Источник и отображение</strong>
   <label>Примеры подключения<select name="preset"><option value="">Свой адрес</option><option value="osm">OpenStreetMap · XYZ</option><option value="mapzen">Mapzen · высоты Terrarium</option><option value="bing">Bing · QuadKey</option></select></label>
   <label>Название<input name="title" maxlength="80" required placeholder="Например, веломаршруты"></label>
   <label>Формат<select name="format"><option value="raster">Растровые тайлы · XYZ / TMS / QuadKey</option><option value="wmts">WMTS · шаблон Web Mercator</option><option value="wms">WMS · 1.1.1</option><option value="tilejson">TileJSON · растр</option><option value="terrarium">3D-рельеф · Terrarium</option><option value="mapbox">3D-рельеф · Terrain-RGB</option><option value="mvt">Векторные тайлы · MVT / PBF</option><option value="geojson">REST API · GeoJSON / JSON</option></select></label>
   <label>Адрес источника<input name="urlTemplate" required placeholder="https://example.org/{z}/{x}/{y}.png"></label>
   <small data-hint></small>
   <label>Имя слоя на сервере<input name="layerName" maxlength="160"></label>
   <label>Масштаб высоты · ×<input name="heightScale" type="number" step="0.1" min="0.1" max="5" value="1"></label>
   <div data-coordinates><label>Поле долготы<input name="lngKey" value="lon" maxlength="80"></label><label>Поле широты<input name="latKey" value="lat" maxlength="80"></label></div>
   <label>Импорт оформления из MapLibre Style JSON<input name="styleFile" type="file" accept=".json,application/json"></label>
   <label>Цвет объектов<input type="color" name="tint" value="#2288ee"></label>
   <label>Обновление в секундах · 0 отключает<input type="number" name="refresh" min="0" max="86400" value="0"></label>
   <label>Доступ к API<select name="auth"><option value="none">Без ключа</option><option value="query">Ключ в параметре URL</option><option value="header">Свой HTTP-заголовок</option><option value="bearer">Bearer Token</option></select></label>
   <label>Имя параметра или заголовка<input name="parameter" placeholder="X-API-Key"></label>
   <label>Ключ до закрытия приложения<input type="password" autocomplete="off" name="secret"></label>
   <small>HTTPS с CORS. Адрес сохраняется целиком. Секреты вводите только в поле ключа.</small>
   <div><label>Схема тайлов<select name="tileScheme"><option value="auto">Авто</option><option value="xyz">XYZ</option><option value="tms">TMS</option><option value="quadkey">QuadKey</option></select></label>
    <label>Проекция<select name="projectionChoice"><option value="auto">Авто</option><option value="3857">EPSG:3857</option><option value="3395">EPSG:3395</option></select></label></div>
   <div class="xyz-tile-preview"><button type="button" data-test-tile>Проверить тайл</button><canvas width="96" height="96" hidden aria-label="Предпросмотр тайла"></canvas></div>
   <div><label>Размер тайла<select name="tileSize"><option>256</option><option>512</option></select></label>
    <label>Макс. зум<input name="maxzoom" type="number" min="1" max="22" required value="18"></label>
    <label>Непрозрачность, %<input name="opacity" type="number" min="10" max="100" required value="80"></label></div>
   <div><label>Мин. зум<input name="minzoom" type="number" min="0" max="22" required value="0"></label>
    <label>Смещение детализации<select name="zoomOffset"><option value="-2">−2</option><option value="-1">−1</option><option value="0" selected>0</option><option value="1">+1</option><option value="2">+2</option></select></label></div>
   <div><label>Переход между тайлами, мс<input name="fade" type="number" min="0" max="500" step="1" required value="120"></label>
    <label>Масштабирование<select name="resampling"><option value="linear">Плавное</option><option value="nearest">Чёткие пиксели</option></select></label></div>
   <template data-tile-help>
    <h2 id="xyzTileHelpTitle">Как настроить тайлы</h2>
    <p><b>Спутниковые слои.</b> Для Bing можно вставить адрес стиля aerial или HTTPS-шаблон с {quadkey}. Для Яндекса обычно нужна EPSG:3395. GeoLoom определяет её автоматически для core-sat.maps.yandex.net.</p>
    <p>GeoLoom запрашивает небольшие изображения карты по адресу сервера. Настройки управляют выбором тайла и его отображением при зуме.</p>
    <p><b>XYZ и TMS.</b> Подставьте {z} для уровня, {x} для столбца и {y} для строки. В TMS счёт строк идёт снизу, поэтому используется {-y}.</p>
    <p><b>Размер тайла.</b> Укажите размер, для которого поставщик настроил свою сетку. Не меняйте его ради увеличения резкости.</p>
    <p><b>Минимальный и максимальный зум.</b> Это уровни, которые сервер действительно отдаёт. При приближении выше максимума GeoLoom увеличивает последний доступный тайл.</p>
    <p><b>Смещение детализации.</b> +1 запрашивает на один уровень подробнее при том же масштабе карты, если сервер его отдаёт. −1 загружает менее детальные тайлы. Начните с 0.</p>
    <p><b>Переход между тайлами.</b> 0 мс убирает плавное смешивание после загрузки детального тайла. Режим «Чёткие пиксели» отключает сглаживание при увеличении, сохраняя исходные пиксели.</p>
    <p><b>Если слой размывается при подлёте.</b> Проверьте размер тайла и максимальный зум источника, затем попробуйте смещение +1. Если сервер уже на своём максимуме, более подробных тайлов нет.</p>
    <p><b>Если слой не загружается.</b> Проверьте адрес и доступность сервера. Некоторые источники недоступны из отдельных сетей или регионов. Если поставщик разрешает такой доступ, попробуйте VPN и повторите загрузку. VPN не исправит ошибку CORS, отсутствие тайлов или истёкший ключ.</p>
    <button type="button" data-help-done>Понятно</button>
   </template>
   <label>Описание<textarea name="desc" maxlength="1200"></textarea></label>
   <div><label>Автор или источник<input name="source" required maxlength="160"></label>
    <label>Лицензия<input name="license" required maxlength="160" placeholder="Из условий поставщика"></label></div>
   </section><section data-web-fields><strong>Карточка слоя</strong>
   <div class="xyz-cover"><img hidden alt="Обложка слоя" width="116"><label>Перетащите обложку или нажмите Ctrl+V<input name="photo" type="file" accept="image/png,image/jpeg,image/webp"></label></div>
   <label>Легенда · цвет и название в каждой строке<textarea name="legendText" rows="3" placeholder="#3388ff Вода&#10;#58ac68 Лес"></textarea></label>
   <label>Загрузить легенду из TXT<input name="legendFile" type="file" accept=".txt"></label>
   <label>Страница легенды из PDF<input name="legendPdf" type="file" accept=".pdf,application/pdf"></label>
   <div data-legend-sheet hidden><img alt="Страница легенды" width="160"><button type="button" data-clear-sheet>Убрать страницу</button></div>
   </section><output role="alert"></output>
   <div data-web-fields><button type="button" data-copy>Создать копию</button><button type="button" data-remove>Удалить</button><button type="button" data-close>Отмена</button><button type="submit">Сохранить</button></div>
  </form>`;
  (document.querySelector('#layerLibrary[open]')||document.body).append(dlg);
  dlg.addEventListener('click',e=>e.stopPropagation());
  const form=dlg.querySelector('form'), f=form.elements, img=dlg.querySelector('img'), err=dlg.querySelector('output');
  const helpButton=dlg.querySelector('.xyz-help-button');
  helpButton.onclick=()=>{
   const help=document.createElement('dialog');
   help.className='xyz-help-dialog';help.setAttribute('aria-labelledby','xyzTileHelpTitle');
   help.append(dlg.querySelector('[data-tile-help]').content.cloneNode(true));
   dlg.append(help);
   help.querySelector('[data-help-done]').onclick=()=>help.close();
   help.addEventListener('close',()=>{help.remove();helpButton.focus()});
   help.showModal();
  };
  if(old)for(const k of ['title','urlTemplate','tileScheme','projectionChoice','tileSize','minzoom','maxzoom','zoomOffset','fade','resampling','desc','source','license','legendText','opacity'])
    f.namedItem(k).value=k==='opacity'?paperAlpha(id):old[k];
  for(const name of ['heightScale','format','auth','parameter','layerName','lngKey','latKey','refresh','tint'])if(old)f[name].value=old[name];
  const hints={
   raster:'XYZ — {z}/{x}/{y}, TMS — {z}/{x}/{-y}, Bing — {quadkey}.',
   wmts:'Шаблон с {TileMatrix}, {TileCol}, {TileRow}. Матрицы с нуля, EPSG:3857.',
   wms:'Базовый адрес WMS и имя слоя. Запрос GetMap, EPSG:3857, PNG.',
   tilejson:'URL документа TileJSON с массивом tiles. Повторно сохраните для обновления.',
   mvt:'Шаблон {z}/{x}/{y}.pbf и имя source-layer внутри тайла.',
   geojson:'GeoJSON, объект JSON или массив объектов. Для JSON задайте имена полей с числовыми координатами.',
   terrarium:'PNG {z}/{x}/{y}. Заменяет текущие высоты. Приблизьте и наклоните карту.',
   mapbox:'Terrain-RGB PNG {z}/{x}/{y}. Активен один источник высот.'
  };
  function fields(){
   const kind=f.format.value,dem=['mapbox','terrarium'].includes(kind);
   const show=(keys,on)=>keys.split(' ').forEach(k=>f[k].closest('label').hidden=!on);
   show('layerName',['wms','mvt'].includes(kind));
   dlg.querySelector('[data-coordinates]').hidden=kind!=='geojson';
   show('refresh',kind==='geojson');show('tint styleFile',['geojson','mvt'].includes(kind));
   show('parameter',['query','header'].includes(f.auth.value));show('secret',f.auth.value!=='none');
   show('projectionChoice',kind==='raster');show('tileScheme',['raster','mvt'].includes(kind)||dem);
   show('zoomOffset resampling fade',!dem&&!['geojson','mvt'].includes(kind));
   show('tileSize',!['geojson','mvt'].includes(kind));show('minzoom maxzoom',kind!=='geojson');
   show('opacity',!dem);show('heightScale',dem);
   dlg.querySelector('[data-hint]').textContent=hints[kind];
   dlg.querySelector('[data-test-tile]').textContent=kind==='raster'?'Проверить тайл':'Проверить источник';
  }
  f.format.onchange=()=>{f.tileScheme.value='auto';f.projectionChoice.value='auto';fields()};
  f.preset.onchange=()=>{
   const presets={
    osm:['raster','https://tile.openstreetmap.org/{z}/{x}/{y}.png','OpenStreetMap',19],
    mapzen:['terrarium','https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png','Mapzen',12],
    bing:['raster',bingStyle,'Bing',19]
   };
   const preset=presets[f.preset.value];if(!preset)return;
   [f.format.value,f.urlTemplate.value,f.source.value,f.maxzoom.value]=preset;
   f.namedItem('title').value=preset[2];f.license.value='';
   f.tileSize.value=256;f.minzoom.value=0;f.auth.value='none';f.secret.value='';f.format.onchange();
  };
  f.styleFile.onchange=async()=>{
   try{
    const file=f.styleFile.files[0];if(!file)return;
    if(file.size>4000000)throw Error('Размер файла стиля до 4 МБ.');
    const style=JSON.parse(await file.text());
    const name=f.layerName.value.trim();
    const layer=style.layers?.find(l=>['fill','line','circle'].includes(l.type)&&
      (!name||l['source-layer']===name)&&/^#[0-9a-f]{6}$/i.test(l.paint?.[l.type+'-color']));
    if(style.version!==8||!layer)throw Error('Нужен стиль v8 со сплошным цветом #RRGGBB для выбранного слоя.');
    f.tint.value=layer.paint[layer.type+'-color'];
    if(f.format.value==='mvt'&&layer['source-layer'])f.layerName.value=layer['source-layer'];
    err.textContent='Импортирован цвет слоя «'+layer.id+'». Другие свойства стиля не применяются.';
   }catch(e){err.textContent=e.message}
  };
  f.auth.onchange=()=>{f.secret.value='';fields()};
  f.urlTemplate.onchange=()=>{
   if(f.format.value!=='raster')return;
   const u=f.urlTemplate.value;
   const kind=/tilejson\b/i.test(u)?'tilejson':/\.geojson\b/i.test(u)?'geojson':/\.(pbf|mvt)\b/i.test(u)?'mvt':/\{tilematrix\}/i.test(u)?'wmts':/\/wms(?:\?|$)/i.test(u)?'wms':/terrarium/i.test(u)?'terrarium':/terrain-rgb/i.test(u)?'mapbox':null;
   if(kind){f.format.value=kind;f.format.onchange()}
  };
  fields();
  if(copyFrom){
   for(const k of ['title','urlTemplate','tileScheme','projectionChoice','tileSize','minzoom','maxzoom','zoomOffset','fade','resampling','desc','source','license','legendText','opacity','heightScale','format','auth','parameter','layerName','lngKey','latKey','refresh','tint'])
    f.namedItem(k).value=copyFrom[k];
   f.namedItem('title').value+=' · копия';fields();
  }
  let preview=(old||copyFrom)?.preview||'';
  if(preview){img.src=preview;img.hidden=false}
  const submit=dlg.querySelector('[type=submit]');
  const sourceKind=f.sourceKind,localPanel=dlg.querySelector('[data-local-source]');
  dlg.querySelector('[data-source-picker]').hidden=!!old;
  sourceKind.onchange=()=>{
   const web=sourceKind.value==='web';
   dlg.querySelectorAll('[data-web-fields]').forEach(node=>{node.hidden=!web});
   localPanel.hidden=web;
   err.textContent='';
   localPanel.querySelector('[data-local-help]').textContent=sourceKind.value==='image'
    ?'Импортируйте PNG, JPEG или WebP и привяжите изображение к карте.'
    :'Импортируйте границы или другие объекты из GeoJSON, GeoPackage, KML, KMZ, GPX или Shapefile в ZIP.';
  };
  localPanel.querySelector('[data-local-cancel]').onclick=()=>dlg.close();
  localPanel.querySelector('[data-local-open]').onclick=()=>{
   const image=sourceKind.value==='image';
   dlg.close();
   if(typeof closeLayerLibrary==='function')closeLayerLibrary();
   if(image)window.ImageOverlay?.openImport();
   else if(typeof importLibrary==='function')importLibrary();
  };
  const sheetBlock=dlg.querySelector('[data-legend-sheet]');
  let legendSheet=(old||copyFrom)?.legendSheet||null;
  function showSheet(){
   sheetBlock.hidden=!legendSheet;
   const picture=sheetBlock.querySelector('img');
   if(legendSheet)picture.src=legendSheet.src;else picture.removeAttribute('src');
  }
  showSheet();
  sheetBlock.querySelector('button').onclick=()=>{legendSheet=null;showSheet()};
  f.legendPdf.onchange=async()=>{
   const file=f.legendPdf.files[0];if(!file||submit.disabled)return;
   submit.disabled=true;
   try{
    const sheet=await LegendEditor.pdfPage(file,LegendEditor.choosePage);
    if(sheet){
     if(sheet.src.length>1500000)throw Error('Страница легенды слишком большая.');
     legendSheet=sheet;showSheet();err.textContent='';
    }
   }catch(error){err.textContent=error.message}
   finally{submit.disabled=false;f.legendPdf.value=''}
  };
  async function photo(file){
   if(!file||submit.disabled)return;
   submit.disabled=true;
   try{
    if(file.size>16000000||!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('Выберите PNG, JPEG или WebP до 16 МБ.');
    const bmp=await createImageBitmap(file), c=document.createElement('canvas');
    c.width=480;c.height=365;
    const k=Math.max(c.width/bmp.width,c.height/bmp.height);
    c.getContext('2d').drawImage(bmp,(480-bmp.width*k)/2,(365-bmp.height*k)/2,bmp.width*k,bmp.height*k);
    bmp.close();preview=c.toDataURL('image/webp',.84);img.src=preview;img.hidden=false;err.textContent='';
   }catch(e){err.textContent=e.message}finally{submit.disabled=false}
  }
  dlg.ondrop=e=>{
   e.preventDefault();e.stopPropagation();
   const file=e.dataTransfer.files[0];
   if(file)photo(file);
  };
  f.photo.onchange=()=>photo(f.photo.files[0]);
  dlg.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();photo(e.clipboardData.files[0])}};
  f.legendFile.onchange=async()=>{
   const file=f.legendFile.files[0];if(!file)return;
   if(file.size>64000){err.textContent='Легенда до 64 КБ';return}
   f.legendText.value=await file.text();
  };
  function save(r,secret){
   const list=[...records.values()].filter(x=>x.id!==id);
   if(r)list.push(r);
   localStorage.setItem(key,JSON.stringify(list));
   if(old)raster(id,false);
   secrets.delete(id);
   if(r&&secret)secrets.set(r.id,secret);
   if(r){
    register(r);(preferences.paperOpacity??={})[r.id]=r.opacity;
    if(!old||secret||terrain(r))preferences[r.id]=true;
    if(terrain(r))activate(r.id);
   }else{
    records.delete(id);delete OPEN_RASTERS[id];delete providers[id];delete preferences[id];
    delete preferences.paperOpacity?.[id];preferences.pinned=preferences.pinned.filter(x=>x!==id);
    paperLayers.splice(paperLayers.indexOf(id),1);
   }
   dlg.close();changed(id,r);
  }
  const request=new AbortController();
  const testButton=dlg.querySelector('[data-test-tile]');
  async function readSource(test){
   const r={id:id||'custom-'+crypto.randomUUID(),preview,legendSheet};
   for(const k of ['title','urlTemplate','desc','source','license','legendText','resampling','tileScheme','projectionChoice','format','auth','parameter','layerName','lngKey','latKey','tint'])r[k]=f.namedItem(k).value.trim();
   for(const k of ['heightScale','opacity','minzoom','maxzoom','tileSize','zoomOffset','fade','refresh'])r[k]=Number(f.namedItem(k).value);
   if(test)for(const k of ['title','source','license'])r[k]||='—';
   if(r.format==='wmts')r.urlTemplate=r.urlTemplate.replace(/\{TileMatrix\}/gi,'{z}').replace(/\{TileCol\}/gi,'{x}').replace(/\{TileRow\}/gi,'{y}');
   const secret=r.auth==='none'?'':f.secret.value.trim()||
    (old?.urlTemplate===r.urlTemplate&&old.auth===r.auth&&old.parameter===r.parameter?secrets.get(id):'');
   checkPublicAddress(r.urlTemplate,secret);
   if(r.urlTemplate===bingStyle&&r.auth!=='none')throw Error('Для стиля Bing выберите доступ без ключа.');
   if(r.auth!=='none'&&(!secret||/[^\x20-\x7e]/.test(secret)))throw Error('Введите ключ доступа.');
   if(r.format==='tilejson'){
    if(r.auth!=='none')throw Error('Для закрытых тайлов укажите прямой шаблон вместо TileJSON.');
    const doc=await (await requestData(r,r.urlTemplate,request.signal,secret)).json();
    if(!doc.tiles?.[0]||doc.vector_layers)throw Error('Нужен растровый TileJSON.');
    checkPublicAddress(doc.tiles[0]);
    r.resolvedTemplate=doc.tiles[0];r.minzoom=doc.minzoom??0;r.maxzoom=doc.maxzoom??r.maxzoom;
    if(doc.scheme==='tms')r.resolvedTemplate=r.resolvedTemplate.replace('{y}','{-y}');
   }else if(r.urlTemplate===bingStyle)r.resolvedTemplate=await resolveTemplate(r.urlTemplate,request.signal);
   return [validate(r),secret];
  }
  testButton.onclick=async()=>{
   const canvas=dlg.querySelector('canvas');
   testButton.disabled=true;err.textContent='';canvas.hidden=true;
   try{
    const [r,secret]=await readSource(true);
    if(r.format==='geojson'){
     const data=await geoData(r,request.signal,secret);
     const first=data.features[0]?.properties;
     const sample=first&&r.auth==='none'?JSON.stringify(first).slice(0,320):'';
     err.textContent='Объектов GeoJSON: '+data.features.length+(sample&&sample!=='{}'?' · '+sample:'');return;
    }
    const {projection,urlTemplate:template}=r;
    const center=map.getCenter(),lat=Math.max(-85,Math.min(85,center.lat))*Math.PI/180;
    const z=Math.max(r.minzoom,Math.min(r.maxzoom,Math.floor(map.getZoom())));
    const n=2**z,x=Math.floor((center.wrap().lng+180)/360*n),y=Math.floor((1-Math.asinh(Math.tan(lat))/Math.PI)/2*n);
    const res=projection==='3395'?null:await requestData(r,address(r,z,x,y),request.signal,secret);
    if(r.format==='mvt'){err.textContent='Получено байт: '+(await res.arrayBuffer()).byteLength;return}
    const image=projection==='3395'
     ?await createImageBitmap(new Blob([await reprojectTile(template,+f.tileSize.value,z,x,y,request.signal)]))
     :await createImageBitmap(await res.blob());
    try{
     if(!dlg.open)return;
     canvas.getContext('2d').drawImage(image,0,0,96,96);canvas.hidden=false;
     err.textContent=`Проверен тайл z${z}. Размер ${image.width} × ${image.height} px.`;
    }finally{image.close()}
   }catch(error){if(dlg.open)err.textContent='Проверка источника: '+error.message}
   finally{testButton.disabled=false}
  };
  form.onsubmit=async e=>{
   e.preventDefault();
   if(sourceKind.value!=='web')return;
   submit.disabled=true;
   try{
    const [r,secret]=await readSource(false);
    if(dlg.open)save(r,secret);
   }catch(e){if(dlg.open)err.textContent=e.message}
   finally{submit.disabled=false}
  };
  const remove=dlg.querySelector('[data-remove]');
  const copy=dlg.querySelector('[data-copy]');
  copy.hidden=remove.hidden=!old;
  copy.onclick=()=>{
   dlg.close();
   open(null,changed,old);
  };
  remove.onclick=()=>{if(confirm('Удалить слой из библиотеки?'))save(null)};
  dlg.querySelector('[data-close]').onclick=()=>dlg.close();
  dlg.onclose=()=>{request.abort();dlg.remove()};dlg.showModal();
 }
 return {open,render,activate,terrain,vector,requestData,address};
})();
