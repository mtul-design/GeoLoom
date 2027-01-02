'use strict';
window.Exchange=(()=>{
 const formats={geojson:'GeoJSON',csv:'CSV · UTF-8',kml:'KML',gpx:'GPX',zip:'Shapefile · ZIP',gpkg:'GeoPackage'};
 const inputFormats={kmz:'KMZ',geojson:'GeoJSON',json:'GeoJSON',csv:'CSV',tsv:'CSV · TSV',txt:'Текстовая таблица',kml:'KML',gpx:'GPX',zip:'Shapefile · ZIP',gpkg:'GeoPackage',xlsx:'Excel · XLSX'};
 const maxBytes=32000000, maxFeatures=50000;
 const host=window.chrome?.webview, encoder=new TextEncoder();
 const check=(ok,message)=>{if(!ok)throw new Error(message)};
 const extent=(p)=>p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
 const number=s=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s?.trim())?Number(s):NaN;
 const feature=(type,coordinates,properties)=>({type:'Feature',geometry:{type,coordinates},properties});
 const pack=features=>({type:'FeatureCollection',features});
 const attrs=['kind','name','folder','note','type','value','level','unit','color'];
 const shortened=properties=>Object.fromEntries(attrs.filter(k=>properties[k]!=null).map(k=>[k,properties[k]]));
 const field=(tag,s)=>'<'+tag+'>'+String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</'+tag+'>';
 const pts=g=>g.type==='Point'?[g.coordinates]:g.type==='Polygon'?g.coordinates[0]:g.coordinates;
 function guardSize(n){check(n<=maxBytes,'Превышен лимит 32 МБ. Разделите данные на части.')}
 function validCount(n){check(n&&n<=maxFeatures,'Нужно от 1 до 50 000 объектов.')}
 function checkCRS(d){
  if(!('crs' in d))return;
  const name=d.crs?.properties?.name;
  check(d.crs?.type==='name'&&typeof name==='string'&&/^(?:EPSG:4326|urn:ogc:def:crs:EPSG::4326|urn:ogc:def:crs:OGC:1\.3:CRS84|OGC:CRS84)$/i.test(name),
   'Неизвестная система координат. Перепроецируйте в WGS 84 (EPSG:4326).');
 }
 function verify(data){
  check(data&&typeof data==='object','Нужен GeoJSON.');
  checkCRS(data);
  const items=data.type==='FeatureCollection'?data.features:[data];
  check(Array.isArray(items),'Нет списка объектов.');
  validCount(items.length);
  let vertices=0;
  for(const [i,f] of items.entries()){
   const g=f?.geometry, message='Объект '+(i+1)+' · ';
   check(f?.type==='Feature'&&g&&['Point','LineString','Polygon'].includes(g.type),message+'нужна точка, простая линия или полигон без частей.');
   checkCRS(f);checkCRS(g);
   if(g.type==='Polygon')check(g.coordinates?.length===1,message+'пустые полигоны и отверстия не поддерживаются.');
   const p=pts(g);
   check(Array.isArray(p)&&p.every(q=>Array.isArray(q)&&extent(q)),message+'нужны пары долготы и широты WGS 84 без Z и M.');
   check((vertices+=p.length)<=1000000,message+'в файле больше миллиона вершин.');
   if(g.type==='LineString')check(p.length>=2,message+'в линии меньше двух точек.');
   if(g.type==='Polygon')check(p.length>=4&&p[0].every((v,k)=>v===p.at(-1)[k]),message+'контур не замкнут.');
  }
  return pack(items)
 }

 function writeCSV(features){
  // Prefix potentially executable spreadsheet cells, but leave signed numbers numeric.
  const cell=v=>{
   if(v==null)return '';
   if(typeof v==='number')return String(v);
   const s=String(v);
   return '"'+(/^[\s\uFEFF]*[=+\-@]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'
  };
  const fields=[...attrs,'opacity','stroke','strokeOpacity','divisions','showPoints','favorite','hidden'];
  if(features.some(f=>f.properties.measurements?.length))fields.push('measurements');
  const lines=[['id','order','lon','lat',...fields].join(',')];
  let bytes=0;
  features.forEach(({id,geometry:g,properties:p},i)=>{
   const tail=fields.map(k=>cell(k==='measurements'?JSON.stringify(p[k]):p[k])).join(',');
   pts(g).forEach(([x,y],j)=>{
    const line=[cell(p.id??id??i+1),j+1,x,y,tail].join(',');
    guardSize(bytes+=encoder.encode(line).length+2);
    check(lines.length<=maxFeatures,'Для CSV доступно до 50 000 строк вершин.');
    lines.push(line)
   })
  });
  return '\uFEFF'+lines.join('\r\n')+'\r\n'
 }
 function writeXML(features,kml){
  const chunks=[kml?'<kml xmlns="http://www.opengis.net/kml/2.2"><Document>':
    '<gpx version="1.1" creator="GeoLoom" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gl="urn:geoloom:1">'];
  const rank=f=>f.geometry.type==='Point'?0:f.properties.kind==='line'?1:2;
  for(const {geometry:g,properties:p} of kml?features:[...features].sort((a,b)=>rank(a)-rank(b))){
   const name=field('name',p.name||''), values=Object.entries(shortened(p)).filter(([k])=>k!=='name');
   if(kml){
    const attrs=values.map(([k,v])=>'<Data name="'+k+'">'+field('value',v)+'</Data>').join('');
    let body=field('coordinates',pts(g).map(c=>c.join(',')).join(' '));
    if(g.type==='Polygon')body='<outerBoundaryIs><LinearRing>'+body+'</LinearRing></outerBoundaryIs>';
    chunks.push('<Placemark>'+name+'<ExtendedData>'+attrs+'</ExtendedData><'+g.type+'>'+body+'</'+g.type+'></Placemark>')
   }else{
    const track=p.kind!=='line',point=(tag,[x,y],s='')=>'<'+tag+' lat="'+y+'" lon="'+x+'">'+s+'</'+tag+'>';
    const meta=name+'<extensions>'+values.map(([k,v])=>field('gl:'+k,v)).join('')+'</extensions>';
    if(g.type==='Point')chunks.push(point('wpt',g.coordinates,meta));
    else{
     const path=pts(g).map(c=>point(track?'trkpt':'rtept',c)).join('');
     chunks.push(track?'<trk>'+meta+'<trkseg>'+path+'</trkseg></trk>':'<rte>'+meta+path+'</rte>')
    }
   }
  }
  chunks.push(kml?'</Document></kml>':'</gpx>');
  const text=chunks.join('\n');
  check(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text),'XML не поддерживает управляющие символы в тексте.');
  return text
 }
 function readXML(text,kml){
  check(!/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(text),'Внешние ресурсы и DTD запрещены.');
  const root=new DOMParser().parseFromString(text,'application/xml').documentElement;
  const children=(el,k)=>Array.from(el.children).filter(e=>e.localName===k);
  const one=(el,k)=>children(el,k)[0], content=(el,k)=>one(el,k)?.textContent||'';
  check(root.localName===(kml?'kml':'gpx')&&!root.getElementsByTagNameNS('*','parsererror').length,'Повреждённый XML.');
  const features=[];
  for(const el of root.getElementsByTagNameNS('*','*')){
   check(!['NetworkLink','Link','href','MultiGeometry','GroundOverlay','Track','Model'].includes(el.localName)
    &&(el.localName!=='styleUrl'||el.textContent.trim().startsWith('#'))
    &&!Array.from(el.attributes).some(a=>['href','src'].includes(a.localName)),
    'Ссылки, внешние данные и составные объекты не поддерживаются.')
  }
  function props(el){
   const p={name:content(el,'name')};
   const ext=one(el,kml?'ExtendedData':'extensions');
   const put=(key,raw)=>{
    if(!attrs.includes(key)||key==='name')return;
    if(key==='value'||key==='level'){p[key]=number(raw);check(Number.isFinite(p[key]),'Неверное измерение.')}
    else p[key]=String(raw)
   };
   if(kml&&ext){
    const visit=node=>{
     for(const e of node.children){
      if(e.localName==='Data'||e.localName==='SimpleData')put(e.getAttribute('name'),e.localName==='Data'?content(e,'value'):e.textContent);
      else visit(e)
     }
    };
    visit(ext)
   }else if(!kml&&ext){
    for(const e of ext.children)put(e.localName,e.textContent)
   }
   return p
  }
  const coordinate=s=>{
   const parts=String(s??'').trim().split(',').map(number);
   check(parts.length>=2&&Number.isFinite(parts[0])&&Number.isFinite(parts[1]),'Проверьте координаты WGS 84.');
   return [parts[0],parts[1]]
  };
  if(kml){
   for(const mark of root.getElementsByTagNameNS('*','Placemark')){
    const shapes=Array.from(mark.children).filter(e=>['Point','LineString','Polygon'].includes(e.localName));
    const msg='Объект '+(features.length+1)+' · ';
    check(shapes.length===1,msg+'нужна одна простая геометрия.');
    const g=shapes[0],parts=g.getElementsByTagNameNS('*','coordinates');
    check(parts.length===1&&!children(g,'innerBoundaryIs').length,msg+'части и отверстия не поддерживаются.');
    const xy=parts[0].textContent.trim().split(/\s+/).map(coordinate);
    if(g.localName==='Point')check(xy.length===1,msg+'в точке несколько позиций.');
    const p=props(mark);
    if(g.localName==='Polygon')p.kind='polygon';
    features.push(feature(g.localName,g.localName==='Point'?xy[0]:g.localName==='Polygon'?[xy]:xy,p))
   }
  }else{
   const xy=e=>[number(e.getAttribute('lon')),number(e.getAttribute('lat'))];
   for(const e of root.children){
    const p=props(e);
    if(e.localName==='wpt')features.push(feature('Point',xy(e),p));
    if(e.localName==='rte'){
     const line=children(e,'rtept').map(xy);
     features.push(feature('LineString',line,{...p,kind:line.length===2?'line':'path'}))
    }
    if(e.localName==='trk'){
     const segments=children(e,'trkseg');check(segments.length,'Пустой трек GPX.');
     for(const seg of segments)features.push(feature('LineString',children(seg,'trkpt').map(xy),{...p,kind:'path'}))
    }
   }
  }
  return pack(features)
 }

 let request=0;
 function native(action,format,data,table){
  check(host,'Откройте настольную версию GeoLoom для этого формата.');
  return new Promise((resolve,reject)=>{
   const id=++request;
   function receive({data:m}){
    if(m?.type!=='gis'||m.id!==id)return;
    host.removeEventListener('message',receive);
    if(m.error)reject(new Error(m.error));else resolve(m.result)
   }
   host.addEventListener('message',receive);
   try{host.postMessage({type:'gis',action,format,id,data,table})}
   catch{host.removeEventListener('message',receive);reject(new Error('Ошибка обмена с окном GeoLoom.'))}
  })
 }
 function element(tag,parent,text,cls){
  const node=document.createElement(tag);if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  parent?.append(node);return node
 }
 function control(parent,title,key,options,value){
  const label=element('label',parent,title),el=element(options?'select':'input',label);
  el.name=key;
  if(options)for(const [v,t] of Object.entries(options))el.add(new Option(t,v));
  if(value!==undefined)el.value=value;
  return el
 }
 function bytesToBase64(bytes){
  let s='';
  for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));
  return btoa(s)
 }
 function fileFormat(name){
  const fmt=String(name||'').split('.').pop().toLowerCase();
  return fmt
 }
 function formatSize(n){
  if(n<1024)return n+' Б';
  if(n<1024*1024)return (n/1024).toLocaleString('ru-RU',{maximumFractionDigits:1})+' КБ';
  return (n/1024/1024).toLocaleString('ru-RU',{maximumFractionDigits:2})+' МБ'
 }
 function objectBounds(list){
  if(typeof maplibregl==='undefined'||!maplibregl.LngLatBounds)return null;
  const bounds=new maplibregl.LngLatBounds();let any=false;
  for(const r of list){
   for(const p of areaRow(r)?Geo.ring(r):r.pts){if(extent(p)){bounds.extend(p);any=true}}
  }
  return any?bounds:null
 }

 function modal(title,action){
  const previous=document.getElementById('exchange');
  if(previous){previous.close();previous.remove()}
  const dlg=element('dialog',document.body);
  dlg.id='exchange';dlg.dataset.private='';dlg.setAttribute('aria-label',title);
  const form=element('form',dlg);
  element('h2',form,title);
  const fields=element('div',form);fields.className='exFields';
  const preview=element('div',form);preview.dataset.preview='';preview.setAttribute('aria-live','polite');
  const buttons=element('div',form);buttons.className='exButtons';
  const cancel=element('button',buttons,'Отмена');cancel.type='button';cancel.onclick=()=>dlg.close();
  const submit=element('button',buttons,action);submit.className='on';submit.type='submit';submit.disabled=true;
  const fail=e=>{
   preview.textContent=e instanceof SyntaxError?'Не удалось разобрать файл.':e.message||'Ошибка чтения данных.';
   preview.className='exError';submit.disabled=true
  };
  dlg.onclose=()=>dlg.remove();dlg.showModal();
  return {dlg,form,fields,preview,submit,fail,cancel}
 }
 function save(list){
  list=list.filter(r=>!r.deleted);
  let data;
  try{data=verify(collection(list))}catch(e){notify(e.message);return}
  const {dlg,form,fields,preview,submit,fail,cancel}=modal('Экспорт в ГИС','Сохранить…');
  const format=control(fields,'Формат','format',formats);
  const hidden=list.filter(r=>!isVisible(r)).length,types=new Set(data.features.map(f=>f.geometry.type));
  const multiple=list.some(r=>r.kind==='pin'&&rowMeasurements(r).length>1);
  function refresh(){
   const fmt=format.value;
   preview.className='';preview.textContent='';
   element('strong',preview,'Объекты · '+list.length+'   /   скрытые · '+hidden+'   /   WGS 84');
   submit.disabled=false;
   const warn=s=>element('p',preview,s);
   if(fmt!=='geojson'){
    warn('Сохраняются геометрия и основные атрибуты. Для полного переноса стиля и параметров фигур выберите GeoJSON.');
    if(multiple&&fmt!=='csv')warn('У меток несколько измерений: в этот формат попадёт только первое измерение. Полный набор сохраняется в GeoJSON.');
    if(types.has('Polygon'))warn('Объёмные тела и фигуры будут представлены плоскими контурами.');
   }
   if(fmt==='zip')warn('DBF · имена полей до 10 знаков, текст до 254 байт. Ключи сокращены до name, type, value и др.');
   if(fmt==='csv'){
    warn('Точки и вершины по id и order. Текст, похожий на формулу, получает начальный апостроф.');
    if(multiple)warn('Полный список измерений хранится в столбце measurements (JSON). Первое также записано в type и value.')
   }
   if(fmt==='gpx')warn('Линии → маршруты, пути → треки. Высоты и время не добавляются.');
   if(['csv','gpx'].includes(fmt)&&types.has('Polygon')||fmt==='zip'&&types.size>1){
    warn('Этот набор геометрий не поддерживается. Смените формат или выделение.');submit.disabled=true
   }
   if(!host&&['zip','gpkg'].includes(fmt)){warn('Для этого формата нужна настольная сборка.');submit.disabled=true}
  }
  format.onchange=refresh;refresh();
  form.onsubmit=async e=>{
   e.preventDefault();if(submit.disabled)return;
   submit.disabled=true;format.disabled=cancel.disabled=true;
   const fmt=format.value;
   try{
    const payload=fmt==='geojson'?JSON.stringify(data):fmt==='csv'?writeCSV(data.features):
     ['kml','gpx'].includes(fmt)?writeXML(data.features,fmt==='kml'):JSON.stringify(pack(data.features.map(f=>({
      ...f,properties:{...shortened(f.properties),kind:f.geometry.type==='Polygon'?'polygon':f.properties.kind}
     }))));
    guardSize(encoder.encode(payload).length);
    if(host){
     if(!await native('save',fmt,payload)){refresh();return}
    }else{
     const link=document.createElement('a');
     link.download='GeoLoom.'+fmt;
     link.href=URL.createObjectURL(new Blob([payload],{type:'application/octet-stream'}));
     link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)
    }
    dlg.close()
   }catch(error){fail(error)}
   finally{format.disabled=cancel.disabled=false}
  }
 }

 // ---------- Import wizard ----------
 function previewMeasurements(r){
  if(r.kind!=='pin'&&r.level!=null)return (r.level+' '+(r.unit||'')).trim();
  if(Array.isArray(r.measurements))return r.measurements.map(m=>m.type+': '+m.value).join('; ');
  if(r.type!=null&&r.value!=null)return r.type+': '+r.value;
  return '—'
 }
 function summarize(added,ignored=[]){
  const counts={pin:0,line:0,path:0,other:0},folders=new Set(),meas=new Map();
  for(const r of added){
   if(r.kind==='pin'){
    counts.pin++;
    if(Array.isArray(r.measurements))for(const m of r.measurements)meas.set(m.type,(meas.get(m.type)||0)+1);
    else if(r.type!=null&&r.value!=null)meas.set(r.type,(meas.get(r.type)||0)+1);
   }else if(r.kind==='line')counts.line++;
   else if(r.kind==='path')counts.path++;
   else counts.other++;
   if(r.folder)folders.add(r.folder)
  }
  return {counts,folders:[...folders],measurements:[...meas.entries()].map(([name,count])=>({name,count})),ignored}
 }
 function openWizard(file,csvOnly=false){
  if(!file)return;
  const previous=document.getElementById('exchange');
  if(previous){previous.close();previous.remove()}
  const dlg=element('dialog',document.body);
  dlg.id='exchange';dlg.className='importWizard';dlg.dataset.private='';dlg.setAttribute('aria-label','Импорт данных');
  let busy=false,closed=false;
  const state={file,format:'',kind:'',source:null,added:null,table:null,rows:null,roles:{},decimal:'',delimiter:';',sheetIndex:0,plan:null,ignored:[]};
  const form=element('form',dlg);form.className='exForm';form.noValidate=true;
  const head=element('div',form);head.className='exHead';
  const titleBox=element('div',head);
  element('h2',titleBox,'Импорт данных');
  const fileLine=element('div',titleBox,'', 'exFileLine');
  const closeBtn=element('button',head,'×','exClose');closeBtn.type='button';closeBtn.setAttribute('aria-label','Закрыть');closeBtn.onclick=()=>{if(!busy)dlg.close()};
  const drop=element('div',form);drop.className='exDrop';drop.tabIndex=0;drop.setAttribute('role','button');
  const dropText=element('div',drop,'','exDropText');
  const fileInput=element('input',drop);fileInput.type='file';fileInput.className='sr-only';fileInput.tabIndex=-1;
  fileInput.accept=csvOnly?'.csv,.tsv':'.geojson,.json,.csv,.tsv,.txt,.kml,.kmz,.gpx,.gpkg,.zip,.xlsx';
  fileInput.onchange=()=>{const f=fileInput.files?.[0];if(f)load(f)};
  drop.onclick=()=>{if(!busy)fileInput.click()};
  drop.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();drop.click()}};
  const summary=element('div',form);summary.className='exSummary';summary.setAttribute('aria-live','polite');
  const errorBox=element('div',form);errorBox.className='exError';errorBox.hidden=true;errorBox.setAttribute('role','alert');
  const mappingDetails=element('details',form);mappingDetails.className='exColumns';mappingDetails.hidden=true;
  const mappingSummary=element('summary',mappingDetails,'Столбцы и формат таблицы');
  const mappingBox=element('div',mappingDetails);mappingBox.className='exMapping';
  const previewWrap=element('div',form);previewWrap.className='exPreviewWrap';previewWrap.hidden=true;
  const previewTitle=element('div',previewWrap,'Предпросмотр','exSub');
  const preview=element('div',previewWrap);preview.dataset.preview='';preview.className='exPreview';preview.setAttribute('aria-live','polite');
  const dest=element('div',form);dest.className='exDest';dest.hidden=true;
  const legend=element('fieldset',dest);const legendTitle=element('legend',legend,'Слой и папка импорта');
  const radioNew=element('label',legend,'','exRadio');const inputNew=element('input',radioNew);inputNew.type='radio';inputNew.name='dest';inputNew.value='new';inputNew.checked=true;radioNew.append(document.createTextNode(' Новый слой'));
  const radioExisting=element('label',legend,'','exRadio');const inputExisting=element('input',radioExisting);inputExisting.type='radio';inputExisting.name='dest';inputExisting.value='existing';radioExisting.append(document.createTextNode(' Существующий слой'));
  const layerNewBox=element('div',legend,'','exField');
  const layerNameLabel=element('label',layerNewBox,'Название нового слоя');
  const layerName=element('input',layerNameLabel);layerName.name='layer';layerName.id='exLayerName';layerName.maxLength=64;layerName.autocomplete='off';layerName.placeholder='Название слоя';
  const layerPickBox=element('div',legend,'','exField');layerPickBox.hidden=true;
  const layerPickLabel=element('label',layerPickBox,'Слой назначения');
  const layerSelect=element('select',layerPickLabel);layerSelect.name='targetLayer';layerSelect.id='exTargetLayer';
  const folderHint=element('div',legend,'','exFolderHint');
  const buttons=element('div',form);buttons.className='exButtons';
  const cancel=element('button',buttons,'Отмена','exCancel');cancel.type='button';cancel.onclick=()=>{if(!busy)dlg.close()};
  const submit=element('button',buttons,'Импортировать','on');submit.type='submit';submit.disabled=true;
  const status=element('div',form,'','exStatus');status.hidden=true;status.setAttribute('role','status');
  dlg.onclose=()=>{closed=true;dlg.remove()};
  dlg.oncancel=e=>{if(busy)e.preventDefault()};
  dlg.showModal();
  function setStatus(text){if(text){status.hidden=false;status.textContent=text}else status.hidden=true}
  function showError(message){
   errorBox.hidden=!message;errorBox.textContent=message||'';
   submit.disabled=!!message||!state.added||busy
  }
  function clearError(){showError('')}
  function updateDest(){
   const layers=book.layers.filter(l=>!l.deleted&&!l.analysis&&!l.locked&&!l.hidden);
   layerSelect.replaceChildren(...layers.map(l=>new Option(l.name,l.id)));
   if(!layers.length){inputExisting.disabled=true;if(inputExisting.checked){inputNew.checked=true}}
   else inputExisting.disabled=false;
   const existing=inputExisting.checked&&!inputExisting.disabled;
   layerNewBox.hidden=existing;layerPickBox.hidden=!existing;
  }
  function syncDestMode(){
   const existing=inputExisting.checked&&!inputExisting.disabled;
   layerNewBox.hidden=existing;layerPickBox.hidden=!existing;
  }
  function resetFileUi(){
   state.added=null;state.plan=null;state.ignored=[];state.roles={};state.valueType='';
   layerName.value='';layerName.dataset.auto='true';layerName.removeAttribute('aria-invalid');
   summary.replaceChildren();previewReplace([]);previewWrap.hidden=true;dest.hidden=true;mappingDetails.hidden=true;mappingBox.replaceChildren();
   clearError();submit.disabled=true;submit.textContent='Импортировать';setStatus('')
  }
  function previewReplace(rows){
   preview.replaceChildren();
   if(!rows.length)return;
   const table=element('table',preview);table.className='exTable';
   const thead=element('thead',table);const hr=element('tr',thead);
   for(const t of ['№','Название','Тип','Координаты','Измерения','Папка'])element('th',hr,t);
   const tbody=element('tbody',table);
   rows.forEach((r,i)=>{
    const tr=element('tr',tbody);const cells=[];
    cells.push(String(i+1));cells.push(r.name||'—');
    cells.push(kindLabel(r));
    if(r.pts.length===1&&r.kind==='pin')cells.push(Number(r.pts[0][1]).toFixed(5)+', '+Number(r.pts[0][0]).toFixed(5));
    else if(r.kind==='pin')cells.push(Number(r.pts[0][1]).toFixed(5)+', '+Number(r.pts[0][0]).toFixed(5));
    else cells.push(r.pts.length+' т.');
    cells.push(previewMeasurements(r));cells.push(r.folder||'—');
    for(const c of cells)element('td',tr,c)
   })
  }
  function populateSummary(){
   summary.replaceChildren();
   const s=summarize(state.added,state.ignored);
   const parts=[];
   if(s.counts.pin)parts.push('точек: '+s.counts.pin);
   if(s.counts.line)parts.push('линий: '+s.counts.line);
   if(s.counts.path)parts.push('путей: '+s.counts.path);
   if(s.counts.other)parts.push('фигур: '+s.counts.other);
   const strong=element('strong',summary,'Готово к импорту · '+state.added.length+' '+plural(state.added.length,'объект','объекта','объектов'));
   const line=element('div',summary,parts.join(' · '),'exSummaryLine');
   if(s.measurements.length){
    const box=element('div',summary,'','exChips');
    element('span',box,'Измерения:','exChipLabel');
    for(const m of s.measurements)element('span',box,m.name+' — '+m.count,'exChip')
   }
   if(s.folders.length){
    const folders=element('div',summary,'','exSummaryNote');
    folders.textContent='Папки из файла: '+s.folders.slice(0,6).join(', ')+(s.folders.length>6?' и ещё '+(s.folders.length-6):'');
   }
   if(s.ignored.length){
    const ig=element('div',summary,'','exSummaryNote');
    ig.textContent='Не импортируются столбцы: '+s.ignored.slice(0,8).join(', ')+(s.ignored.length>8?' и ещё '+(s.ignored.length-8):'')
   }
  }
  function plural(n,a,b,c){const m=Math.abs(n)%100,k=m%10;return m>10&&m<20?c:k>1&&k<5?b:k===1?a:c}
  function fileCard(){
   fileLine.replaceChildren();
   element('span',fileLine,state.format,'exBadge');
   const name=element('span',fileLine,state.file.name,'exFileName');name.title=state.file.name;
   element('span',fileLine,formatSize(state.file.size),'exFileSize');
   drop.classList.add('compact');
   dropText.replaceChildren();
   element('strong',dropText,'Файл выбран');
   element('span',dropText,'Перетащите другой файл или нажмите, чтобы заменить','exDropHint')
  }
  function buildMapping(){
   mappingBox.replaceChildren();
   if(!state.table){mappingDetails.hidden=true;return}
   mappingDetails.hidden=false;mappingDetails.open=true;
   const controls=element('div',mappingBox,'','exMapControls');
   if(['csv','tsv','txt'].includes(state.kind)){
    const del=control(controls,'Разделитель','delimiter',{';':'Точка с запятой',',':'Запятая','\t':'Табуляция','|':'Вертикальная черта'},state.delimiter);
    del.onchange=()=>{state.delimiter=del.value;try{state.rows=ImportTables.parseDelimited(ImportTables.decodeText(state.bytes),state.delimiter);state.roles={};state.valueType='';analyzeTable()}catch(e){showError(e.message)}};
   }
   if(!Array.isArray(state.sheets)||state.sheets.length<1)return;
   if(state.sheets.length>1||state.kind==='xlsx'){
    const sel=control(controls,'Лист','sheet',Object.fromEntries(state.sheets.map((s,i)=>[i,s.name||('Лист '+(i+1))])),String(state.sheetIndex));
    sel.onchange=()=>{state.sheetIndex=Number(sel.value)||0;state.rows=state.sheets[state.sheetIndex].rows;state.roles={};state.valueType='';analyzeTable()}
   }
   const dec=control(controls,'Десятичный знак','decimal',{'': 'Определять автоматически','.':'Точка',',':'Запятая'},state.decimal);
   dec.onchange=()=>{state.decimal=dec.value;analyzeTable()};
   if(!state.plan)return;
   if(state.plan.needsValueType){
    const input=control(controls,'Тип для значений без типа','valueType',null,state.valueType);
    input.maxLength=100;input.placeholder='Например, Высота, м';
    input.oninput=()=>{submit.disabled=true};
    input.onchange=()=>{state.valueType=input.value.trim();analyzeTable()};
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();input.blur()}}
   }
   const grid=element('div',mappingBox,'','exMapGrid');
   state.plan.columns.forEach((c,i)=>{
    const row=element('div',grid,'','exMapRow');
    const title=element('span',row,c.title+(c.unit&&!c.base.includes(',')&&c.role==='measurement'?' · '+c.unit:''),'exMapTitle');
    title.title=c.title;
    const select=element('select',row);select.setAttribute('aria-label','Роль столбца '+c.title);
    for(const role of ['auto','ignore','measurement',...ImportTables.ROLE_ORDER]){
     select.add(new Option(ImportTables.ROLE_LABELS[role],role))
    }
    select.value=state.roles[i]|| (c.role===c.autoRole?'auto':c.role) || 'auto';
    // If automatic detection chose a concrete role, show it so the user sees it.
    if(!state.roles[i])select.value=c.role;
    select.onchange=()=>{state.roles[i]=select.value==='auto'?undefined:select.value;analyzeTable()};
    if(c.autoRole&&c.role!==c.autoRole)element('span',row,'авто: '+(ImportTables.ROLE_LABELS[c.autoRole]||c.autoRole),'exAutoHint')
   })
  }
  function analyzeTable(){
   if(closed)return;
   setStatus('Разбор таблицы…');
   try{
    const rows=state.rows;
    const plan=ImportTables.planTable(rows,{decimal:state.decimal,roles:state.roles,valueType:state.valueType});
    state.plan=plan;state.ignored=plan.summary.ignored;
    clearError();
    if(!plan.ok){
     buildMapping();state.added=null;summary.replaceChildren();previewWrap.hidden=false;previewTitle.textContent='Проверьте таблицу';previewReplace([]);
     showError(plan.errors.join('\n'));setStatus('');submit.disabled=true;return
    }
    finishPlan(plan.features)
   }catch(e){
    state.plan=null;state.added=null;buildMapping();previewWrap.hidden=true;
    showError(e.message||'Не удалось разобрать таблицу');setStatus('');submit.disabled=true
   }
  }
  function prepareDest(){
   dest.hidden=false;
   const base=state.file.name.replace(/\.[^.]+$/,'').trim().slice(0,64)||'Импорт';
   if(!layerName.value||layerName.dataset.auto==='true'){
    layerName.value=uniqueLayerName(base);layerName.dataset.auto='true'
   }
   updateDest();
   const fn=nextImportFolderName();
   folderHint.replaceChildren();
   const b=element('strong',folderHint,fn);
   element('span',folderHint,' — каждый импорт получает свою папку; папки из файла станут «'+fn+' · имя».');
   folderHint.dataset.folder=fn
  }
  function finishPlan(fc){
   const checked=verify(fc);
   const added=parseImport(checked);
   state.added=added;state.ignored=state.plan?.summary?.ignored||state.ignored;
   clearError();
   populateSummary();
   previewWrap.hidden=false;previewTitle.textContent='Предпросмотр · первые '+Math.min(added.length,20)+' из '+added.length;
   previewReplace(added.slice(0,20));
   prepareDest();
   submit.disabled=false;submit.textContent='Импортировать · '+added.length;
   setStatus('');
   if(state.table)buildMapping()
  }
  function analyzeFeatureCollection(fc){
   state.added=null;clearError();setStatus('Проверка объектов…');
   try{
    // verify and parseImport are synchronous, but keep the status paint on large files.
    setTimeout(()=>{
     if(closed)return;
     try{
      mappingBox.replaceChildren();
      mappingDetails.hidden=true;
      const items=fc?.type==='FeatureCollection'?fc.features:[fc];
      const missing=Array.isArray(items)?items.filter(f=>f?.geometry?.type==='Point'&&
       f.properties?.value!=null&&!String(f.properties.type??'').trim()&&f.properties.measurements==null):[];
      if(missing.length){
       mappingDetails.hidden=false;mappingDetails.open=true;
       const input=control(mappingBox,'Тип для значений без типа','valueType',null,'');
       input.onchange=()=>{
        submit.disabled=true;state.added=null;
        try{
         for(const f of missing){
          const p=f.properties;
          p.type=input.value.trim();
          if(p.type&&p.unit)p.type+=', '+p.unit;
         }
         finishPlan(fc)
        }catch(e){showError(e.message);previewWrap.hidden=true}
       };
       throw Error('Укажите тип измерения для значений без типа.')
      }
      finishPlan(fc)
     }catch(e){state.added=null;showError(e instanceof SyntaxError?'Не удалось разобрать файл.':e.message);summary.replaceChildren();previewWrap.hidden=true;dest.hidden=true;submit.disabled=true;setStatus('')}
    },0)
   }catch(e){showError(e.message);setStatus('')}
  }
  async function load(f){
   if(busy)return;
   state.file=f;state.bytes=null;state.sheets=null;state.rows=null;state.table=false;state.kind='';
   state.added=null;state.plan=null;state.ignored=[];state.roles={};state.valueType='';state.decimal='';state.sheetIndex=0;state.delimiter=';';
   resetFileUi();
   const fmt=fileFormat(f.name);
   state.format=inputFormats[fmt]||'Файл';
   fileCard();
   try{
    guardSize(f.size);
    check(fmt!=='xls','Старый формат .xls не поддерживается. Сохраните таблицу как .xlsx или CSV.');
    check(inputFormats[fmt],'Неподдерживаемый тип файла.');
    check(!csvOnly||['csv','tsv','txt'].includes(fmt),'Здесь нужна таблица CSV/TSV.');
    state.kind=fmt;
    setStatus('Чтение файла…');
    if(fmt==='zip'||fmt==='gpkg'){
     const bytes=new Uint8Array(await f.arrayBuffer());
     if(fmt==='zip'){
      const normalized=await ImportTables.normalizeShapeZip(bytes);
      const fc=await native('read',fmt,bytesToBase64(normalized));
      setStatus('');analyzeFeatureCollection(fc);return
     }
     const b64=bytesToBase64(bytes);
     const names=await native('tables',fmt,b64);
     state.sheets=names.map(name=>({name}));
     buildGpkgTablePicker(b64);
     setStatus('');return
    }
    if(fmt==='geojson'||fmt==='json'){
     const text=ImportTables.decodeText(new Uint8Array(await f.arrayBuffer()));
     setStatus('');analyzeFeatureCollection(JSON.parse(text));return
    }
    if(fmt==='kmz'){
     const archive=await ImportTables.unzipEntries(new Uint8Array(await f.arrayBuffer()));
     const files=archive.entries.filter(e=>/\.kml$/i.test(e.name)&&!e.name.startsWith('__MACOSX/'));
     const main=files.find(e=>/^doc\.kml$/i.test(e.name))||(files.length===1&&files[0]);
     check(main,'В KMZ нужен doc.kml или единственный документ KML.');
     const bytes=await ImportTables.readZipEntry(archive,main,ImportTables.MAX_BYTES);
     setStatus('');analyzeFeatureCollection(readXML(ImportTables.decodeText(bytes),true));return
    }
    if(fmt==='kml'||fmt==='gpx'){
     const text=ImportTables.decodeText(new Uint8Array(await f.arrayBuffer()));
     setStatus('');analyzeFeatureCollection(readXML(text,fmt==='kml'));return
    }
    if(fmt==='csv'||fmt==='tsv'||fmt==='txt'){
     state.bytes=new Uint8Array(await f.arrayBuffer());
     const parsed=ImportTables.parseCSV(state.bytes);
     state.sheets=parsed.sheets;state.delimiter=parsed.delimiter;state.rows=state.sheets[0].rows;
     state.table=true;mappingDetails.hidden=false;
     await new Promise(r=>setTimeout(r,0));
     analyzeTable();return
    }
    if(fmt==='xlsx'){
     state.bytes=new Uint8Array(await f.arrayBuffer());
     const parsed=await ImportTables.readXLSX(state.bytes);
     state.sheets=parsed.sheets;state.sheetIndex=0;state.rows=state.sheets[0].rows;
     state.table=true;mappingDetails.hidden=false;
     analyzeTable();return
    }
   }catch(e){
    setStatus('');showError(e?.message||'Не удалось прочитать файл.');summary.replaceChildren();dest.hidden=true;submit.disabled=true
   }
  }
  function buildGpkgTablePicker(b64){
   state.kind='gpkg';state.table=false;mappingDetails.hidden=false;mappingBox.replaceChildren();
   const controls=element('div',mappingBox,'','exMapControls');
   const label=element('label',controls,'Таблица GeoPackage');
   const sel=element('select',label);sel.name='table';
   for(const s of state.sheets)sel.add(new Option(s.name,s.name));
   sel.onchange=async()=>{if(busy)return;busy=true;setStatus('Чтение таблицы…');try{const fc=await native('read','gpkg',b64,sel.value);busy=false;analyzeFeatureCollection(fc)}catch(e){busy=false;setStatus('');showError(e.message)}};
   sel.onchange().catch(e=>{showError(e.message);setStatus('')})
  }
  inputNew.onchange=()=>{if(inputNew.checked)syncDestMode()};
  inputExisting.onchange=()=>{if(inputExisting.checked)syncDestMode()};
  layerName.oninput=()=>{layerName.dataset.auto='false';layerName.removeAttribute('aria-invalid')};
  form.onsubmit=async e=>{
   e.preventDefault();if(busy||!state.added||submit.disabled)return;
   const existing=inputExisting.checked&&!inputExisting.disabled;
   let layerNameValue='',layerId='';
   if(existing){
    layerId=layerSelect.value;
    const l=layerOf(layerId);
    if(!l||l.deleted||l.analysis||l.locked||l.hidden){showError('Выберите доступный слой для импорта.');return}
   }else{
    layerNameValue=layerName.value.trim().slice(0,64);
    if(!layerNameValue){layerName.setAttribute('aria-invalid','true');layerName.focus();showError('Введите название нового слоя.');return}
    if(book.layers.some(l=>!l.deleted&&l.name.trim().toLowerCase()===layerNameValue.toLowerCase())){layerName.setAttribute('aria-invalid','true');layerName.focus();showError('Слой с таким названием уже есть. Измените название или выберите существующий слой.');return}
   }
   busy=true;clearError();submit.disabled=true;cancel.disabled=true;const oldLabel=submit.textContent;submit.textContent='Сохранение…';setStatus('Сохранение импорта…');
   try{
    const ok=await importRows(state.added,{layerName:layerNameValue,layerId,folderName:folderHint.dataset.folder});
    if(!ok){showError('Слой не сохранён. Проверьте свободное место и изменения в других окнах.');return}
    const activeLayer=layerOf(book.activeLayer),activeFolder=folderOf(book.activeFolder);
    const bounds=objectBounds(state.added);
    dlg.close();
    notify('Импортировано: '+state.added.length+' · слой «'+(activeLayer?.name||'')+'» · папка «'+(activeFolder?.name||'')+'»');
    if(bounds&&!bounds.isEmpty())map.fitBounds(bounds,{padding:60,maxZoom:16,duration:500})
   }catch(err){
    showError(err?.message||'Не удалось сохранить импорт.')
   }finally{
    busy=false
    if(!closed){cancel.disabled=false;submit.disabled=false;submit.textContent=oldLabel;setStatus('')}
   }
  };
  load(file)
 }
 function open(csvOnly=false){
  const picker=document.createElement('input');picker.type='file';picker.dataset.private='';
  picker.accept=csvOnly?'.csv,.tsv':'.geojson,.json,.csv,.tsv,.txt,.kml,.kmz,.gpx,.gpkg,.zip,.xlsx';
  picker.onchange=()=>{const file=picker.files[0];picker.remove();if(file)openWizard(file,csvOnly)};
  picker.click()
 }
 function openFile(file,csvOnly=false){openWizard(file,csvOnly)}

 // Global drag-and-drop of a file anywhere in the app.
 let dropOverlay,dropTimer;
 const imageType=t=>/^image\/(png|jpeg|webp)$/i.test(t);
 function clearDrop(){
  clearTimeout(dropTimer);
  if(dropOverlay)dropOverlay.hidden=true;
 }
 function dragFiles(e){
  const dt=e.dataTransfer;
  if(!dt?.types.includes('Files'))return;
  e.preventDefault();
  dt.dropEffect='copy';
  if(document.querySelector('dialog:modal'))return clearDrop();
  if(!dropOverlay){
   dropOverlay=element('div',document.body,'','exDropOverlay');
   dropOverlay.id='importDropOverlay';
   element('strong',dropOverlay,'Отпустите файл для импорта');
   element('span',dropOverlay,'PNG, JPEG, WebP или ГИС-файл · Esc для отмены');
  }
  dropOverlay.firstChild.textContent=Array.from(dt.items).some(i=>imageType(i.type))
   ?'Отпустите изображение, чтобы добавить на карту':'Отпустите файл для импорта';
  dropOverlay.hidden=false;
  clearTimeout(dropTimer);
  dropTimer=setTimeout(clearDrop,1400);
 }
 window.addEventListener('dragenter',dragFiles);
 window.addEventListener('dragover',dragFiles);
 window.addEventListener('dragleave',e=>{if(!e.relatedTarget)clearDrop()});
 // Capture cleanup also covers drops consumed by a child or an empty transfer.
 for(const type of ['drop','dragend','blur','pagehide','pointerdown'])
  window.addEventListener(type,clearDrop,true);
 document.addEventListener('visibilitychange',clearDrop);
 window.addEventListener('keydown',e=>{if(e.key==='Escape')clearDrop()},true);
 window.addEventListener('drop',e=>{
  const files=Array.from(e.dataTransfer?.files||[]);
  if(!files.length)return;
  e.preventDefault();
  if(document.querySelector('dialog:modal'))return;
  const images=files.filter(f=>imageType(f.type)||/\.(png|jpe?g|webp)$/i.test(f.name));
  if(images.length){
   for(const file of images)ImageOverlay.addFile(file);
  }
  const gis=files.find(f=>!images.includes(f));
  if(gis)openWizard(gis,false)
 });
 return {open,save,openFile}
})();
