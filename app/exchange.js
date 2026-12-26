'use strict';
window.Exchange=(()=>{
 const formats={geojson:'GeoJSON',csv:'CSV · UTF-8',kml:'KML',gpx:'GPX',zip:'Shapefile · ZIP',gpkg:'GeoPackage'};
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
  const lines=[['id','order','lon','lat',...attrs].join(',')];
  let bytes=0;
  features.forEach(({id,geometry:g,properties:p},i)=>{
   const tail=attrs.map(k=>cell(p[k])).join(',');
   pts(g).forEach(([x,y],j)=>{
    const line=[cell(p.id??id??i+1),j+1,x,y,tail].join(',');
    guardSize(bytes+=encoder.encode(line).length+2);
    check(lines.length<=maxFeatures,'Для CSV доступно до 50 000 строк вершин.');
    lines.push(line)
   })
  });
  return '\uFEFF'+lines.join('\r\n')+'\r\n'
 }
 function readCSV(text,sep){
  const rows=[];let row=[],s='',quoted=false,done=false;
  for(let i=0;i<=text.length;i++){
   const ch=text[i];
   if(quoted){
    if(ch==='"'){if(text[i+1]==='"'){s+='"';i++}else{quoted=false;done=true}}
    else s+=ch;
   }else if(ch===sep||ch==='\n'||ch==='\r'||ch===undefined){
    row.push(s.trim());s='';done=false;
    check(row.length<=128,'В CSV более 128 столбцов.');
    if(ch!==sep){
     if(row.some(Boolean))rows.push(row);
     row=[];if(ch==='\r'&&text[i+1]==='\n')i++;
     check(rows.length<=maxFeatures+1,'В CSV более 50 000 записей.')
    }
   }else if(!s&&!done&&ch==='"')quoted=true;
   else{
    check(!done&&ch!=='"','Проверьте разделитель и кавычки в записи '+(rows.length+1)+'.');
    s+=ch
   }
  }
  check(!quoted&&rows.length>1,'Нужна таблица с заголовком. Проверьте кавычки.');
  return rows
 }
 function fromCSV([titles,...lines],cols,decimal){
  const features=[],paths=new Map();
  check(cols.lon!==''&&cols.lat!==''&&cols.lon!==cols.lat,'Сопоставьте разные столбцы долготы и широты.');
  const num=s=>number(decimal===','?s?.replace(',','.'):s);
  lines.forEach((row,i)=>{
   const msg='Запись '+(i+2)+' · ', get=k=>row[cols[k]]||'';
   check(row.length===titles.length,msg+'проверьте число столбцов.');
   const coord=[num(get('lon')),num(get('lat'))];
   check(extent(coord),msg+'неверные координаты WGS 84.');
   const p={};
   for(const k of attrs)if(get(k)){
    p[k]=get(k);
    if(k==='value'||k==='level'){p[k]=num(p[k]);check(Number.isFinite(p[k]),msg+'неверное число.')}
   }
   if(!p.kind||p.kind==='pin'||p.kind==='point'){
    check(!!p.type===(p.value!==undefined),msg+'укажите тип вместе со значением.');
    features.push(feature('Point',coord,{...p,kind:'pin'}));return
   }
   check(['line','path'].includes(p.kind)&&get('id')&&get('order'),msg+'нужны line или path, id и order.');
   const order=number(get('order'));
   let path=paths.get(get('id'));
   if(!path){
    path=feature('LineString',[],p);features.push(path);paths.set(get('id'),path)
   }
   check(path.properties.kind===p.kind&&Number.isInteger(order)&&order===path.geometry.coordinates.length+1,msg+'нарушен порядок вершин.');
   path.geometry.coordinates.push(coord)
  });
  return pack(features)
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
   if(ext)for(const e of ext.children){
    const key=kml?e.getAttribute('name'):e.localName;
    if(!attrs.includes(key)||key==='name')continue;
    const value=kml?content(e,'value'):e.textContent;
    if(key==='value'||key==='level'){p[key]=number(value);check(Number.isFinite(p[key]),'Неверное измерение.')}
    else p[key]=value
   }
   return p
  }
  if(kml){
   for(const mark of root.getElementsByTagNameNS('*','Placemark')){
    const shapes=Array.from(mark.children).filter(e=>['Point','LineString','Polygon'].includes(e.localName));
    const msg='Объект '+(features.length+1)+' · ';
    check(shapes.length===1,msg+'нужна одна простая геометрия.');
    const g=shapes[0],parts=g.getElementsByTagNameNS('*','coordinates');
    check(parts.length===1&&!children(g,'innerBoundaryIs').length,msg+'части и отверстия не поддерживаются.');
    const xy=parts[0].textContent.trim().split(/\s+/).map(s=>s.split(',').map(number));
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
 function element(tag,parent,text){
  const node=document.createElement(tag);if(text!=null)node.textContent=text;
  parent.append(node);return node
 }
 function control(parent,title,key,options,value){
  const label=element('label',parent,title),el=element(options?'select':'input',label);
  el.name=key;
  if(options)for(const [v,t] of Object.entries(options))el.add(new Option(t,v));
  if(value!==undefined)el.value=value;
  return el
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
  function refresh(){
   const fmt=format.value;
   preview.className='';preview.textContent='';
   element('strong',preview,'Объекты · '+list.length+'   /   скрытые · '+hidden+'   /   WGS 84');
   submit.disabled=false;
   const warn=s=>element('p',preview,s);
   if(fmt!=='geojson'){
    warn('Сохраняются геометрия и основные атрибуты. Для полного переноса стиля и параметров фигур выберите GeoJSON.');
    if(types.has('Polygon'))warn('Объёмные тела и фигуры будут представлены плоскими контурами.');
   }
   if(fmt==='zip')warn('DBF · имена полей до 10 знаков, текст до 254 байт. Ключи сокращены до name, type, value и др.');
   if(fmt==='csv')warn('Точки и вершины по id и order. Текст, похожий на формулу, получает начальный апостроф.');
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
 function csvControls(fields,text,preview,fail){
  const sample=text.split(/\r?\n/,1)[0],sep=[';',',','\t'].sort((a,b)=>sample.split(b).length-sample.split(a).length)[0];
  const delimiter=control(fields,'Разделитель','delimiter',{';':'Точка с запятой',',':'Запятая','\t':'Табуляция'},sep);
  const decimal=control(fields,'Десятичный знак','decimal',{'.':'Точка',',':'Запятая'});
  const mappings=element('div',fields);mappings.className='exFields';
  const names={lon:['Долгота','longitude','lng','x'],lat:['Широта','latitude','y'],name:['Имя','название'],folder:['Папка'],
   type:['Тип','показатель'],value:['Значение'],kind:['Геометрия'],id:['ID объекта'],order:['Порядок'],note:['Заметка'],level:['Уровень'],unit:['Единица'],color:['Цвет']};
  function map(){
   mappings.replaceChildren();
   try{
    const rows=readCSV(text,delimiter.value),cols={};
    const options=Object.fromEntries(rows[0].map((s,i)=>[i,s||'Столбец '+(i+1)]));options['']='—';
    for(const [key,aliases] of Object.entries(names)){
     const i=rows[0].findIndex(t=>[key,...aliases.map(s=>s.toLowerCase())].includes(t.toLowerCase()));
     if(i<0&&!['lon','lat','name','type','value','folder'].includes(key))continue;
     cols[key]=control(mappings,aliases[0],key,options,i<0?'':i)
    }
    const change=()=>{
     try{preview(fromCSV(rows,Object.fromEntries(Object.entries(cols).map(([k,c])=>[k,c.value])),decimal.value))}
     catch(e){fail(e)}
    };
    mappings.onchange=decimal.onchange=change;change()
   }catch(e){fail(e)}
  }
  delimiter.onchange=map;map()
 }
 function open(csvOnly=false){
  const picker=document.createElement('input');picker.type='file';picker.dataset.private='';
  picker.accept=csvOnly?'.csv':'.geojson,.json,.csv,.kml,.gpx,.gpkg,.zip';
  picker.onchange=async()=>{
   const file=picker.files[0];if(!file)return;
   const {dlg,form,fields,preview,submit,fail,cancel}=modal('Импорт в новый слой','Добавить');
   const name=control(fields,'Название слоя','layer',null,file.name.replace(/\.[^.]+$/,'').slice(0,64));
   name.maxLength=64;name.required=true;
   let added=null;
   const update=data=>{
    const checked=verify(data);
    added=parseImport(checked);
    preview.textContent='';preview.className='';
    element('strong',preview,'WGS 84 · '+added.length+' объектов → новый слой');
    for(const f of checked.features.slice(0,5)){
     const p=f.properties||{},xy=pts(f.geometry);
     element('div',preview,[p.name||'—',f.geometry.type,xy.length===1?xy[0].join(' · '):xy.length+' вершин',p.type,p.value].filter(s=>s!=null).join('   '))
    }
    submit.disabled=false
   };
   form.onsubmit=async e=>{
    e.preventDefault();if(submit.disabled||!added)return;
    if(!name.value.trim()){name.focus();return}
    submit.disabled=cancel.disabled=true;
    try{
     if(await importRows(added,name.value.trim())){dlg.close();notify('Добавлено объектов · '+added.length)}
     else fail(new Error('Слой не сохранён. Проверьте свободное место и изменения в других окнах.'))
    }catch{fail(new Error('Слой не сохранён. Проверьте данные.'))}
    finally{cancel.disabled=false}
   };
   try{
    guardSize(file.size);
    const fmt=file.name.split('.').at(-1).toLowerCase();
    check((!csvOnly||fmt==='csv')&&(Object.hasOwn(formats,fmt)||fmt==='json'),'Неподдерживаемый тип файла.');
    if(fmt==='zip'||fmt==='gpkg'){
     const url=await new Promise((resolve,reject)=>{
      const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('Ошибка чтения файла.'));r.readAsDataURL(file)
     });
     const b64=url.slice(url.indexOf(',')+1);
     if(fmt==='zip')update(await native('read',fmt,b64));
     else{
      const names=await native('tables',fmt,b64);
      const table=control(fields,'Таблица','table',Object.fromEntries(names.map(s=>[s,s])));
      table.onchange=async()=>{
       submit.disabled=table.disabled=true;preview.textContent='';
       try{update(await native('read',fmt,b64,table.value))}catch(e){fail(e)}
       finally{table.disabled=false}
      };
      await table.onchange()
     }
    }else{
     let text;
     try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
     catch{throw new Error('Проверьте кодировку файла. Поддерживается UTF-8.')}
     if(fmt==='csv')csvControls(fields,text,update,fail);
     else if(fmt==='gpx'||fmt==='kml')update(readXML(text,fmt==='kml'));
     else update(JSON.parse(text))
    }
   }catch(e){fail(e)}
  };
  picker.click()
 }
 return {open,save}
})();
