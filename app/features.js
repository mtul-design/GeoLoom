'use strict';
function decimal(raw){
 if(typeof raw!=='number'&&typeof raw!=='string')throw Error('Введите число');
 const s=String(raw).trim().replace(',','.');
 if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)||!Number.isFinite(Number(s)))throw Error('Введите конечное число');
 return Number(s)
}
function measurement(value,name){
 const type=String(name??'').trim(),empty=String(value??'').trim()==='';
 if(empty&&!type)return {};
 if(empty||!type)throw Error('Заполните значение и тип измерения вместе');
 return {value:decimal(value),type}
}
function typeKey(name){return name.trim().normalize().toLocaleLowerCase('ru')}
function resolveType(types,name,index){
 const key=typeKey(name);
 const existing=index?index.get(key):types.find(t=>typeKey(t.name)===key);
 if(existing)return existing.id;
 const type={id:uid(),name,icon:'◉'};types.push(type);index?.set(key,type);return type.id
}
function validateObject(r){
 if(!r.pts.every(valid))throw Error('Координаты вне диапазона WGS 84');
 if(r.followTerrain!=null&&typeof r.followTerrain!=='boolean')throw Error('Неверный режим рельефа');
 if(r.kind==='polygon'){
  Geo.validatePolygon(r.pts);
  if(!Number.isFinite(r.angle??0))throw Error('Неверный угол');
  if(r.threeD){
   if(!Number.isFinite(r.height)||r.height<=0||r.height>500000)throw Error('Высота от 0 до 500 000 м, исключая 0');
   if(!Array.isArray(r.q)||r.q.length!==4||!r.q.every(Number.isFinite)||Math.abs(Math.hypot(...r.q)-1)>1e-6)throw Error('Неверная ориентация призмы');
  }
  if(r.threeD||r.followTerrain===false)Geo.triangles(Geo.profile(r),true)
 }
 if(r.kind==='line'||r.kind==='path'){
  if(r.pts.length<2||r.kind==='line'&&r.pts.length!==2)throw Error('Проверьте число точек');
  if(r.pts.some((p,i)=>i&&meters(p,r.pts[i-1])<1e-6))throw Error('Соседние точки должны отличаться')
 }
 if(isShape(r)){
  const dims=['rectangle','ellipse'].includes(r.kind)?[r.width,r.depth]:[r.size];
  if(r.threeD)dims.push(r.height);
  if(dims.some(n=>!Number.isFinite(n)||n<=0||n>500000))throw Error('Размер должен быть больше 0 и не более 500 000 м');
  if(r.kind==='ngon'&&(!Number.isInteger(r.sides)||r.sides<3||r.sides>64))throw Error('Число сторон от 3 до 64');
  if(r.kind==='sphere'&&Math.abs(r.height-2*r.size)>1e-6)throw Error('Диаметр шара равен двум радиусам');
  if(r.threeD&&(!BODIES[r.kind]||!Array.isArray(r.q)||r.q.length!==4||!r.q.every(Number.isFinite)||Math.abs(Math.hypot(...r.q)-1)>1e-6))throw Error('Недопустимая ориентация тела')
 }
 if(areaRow(r)&&(!Number.isFinite(r.base??0)||Math.abs(r.base??0)>1e7))throw Error('Проверьте отметку высоты');
 return r
}
const shapeFields=['size','width','depth','height','angle','sides','base'];
function feature(r){
 const {id,kind,name,folder,note,favorite,hidden,level,unit,divisions,showPoints,color,opacity,fillOpacity,stroke,strokeOpacity,base,baseMode,angle}=r;
 const ms=r.kind==='pin'?rowMeasurements(r):[];
 const properties={id,kind,name,folder,note,favorite,hidden,
  value:ms.length?ms[0].value:r.value,
  type:ms.length?typeOf(ms[0].typeId)?.name??r.type:typeOf(r.typeId)?.name??r.type,
  level,unit,divisions,showPoints,color,opacity,fillOpacity,stroke,strokeOpacity,base,baseMode,angle};
 if(r.kind==='pin'&&ms.length>1){
  properties.measurements=ms.map(m=>({type:typeOf(m.typeId)?.name??'',value:m.value})).filter(m=>m.type);
 }
 let geometry;
 if(r.kind==='pin')geometry={type:'Point',coordinates:r.pts[0]};
 else if(areaRow(r)){
  if(r.followTerrain!=null)properties.followTerrain=r.followTerrain;
  if(kind==='polygon'&&r.threeD)Object.assign(properties,{threeD:true,height:r.height,q:r.q});
  if(isShape(r)){
   Object.assign(properties,{version:3,center:r.pts[0],shape:kind,threeD:!!r.threeD,q:r.q,cube:r.cube,lockRatio:r.lockRatio});
   for(const key of shapeFields)properties[key]=r[key]
  }
  geometry={type:'Polygon',coordinates:[Geo.ring(r)]}
 }else geometry={type:'LineString',coordinates:r.pts};
 return {type:'Feature',properties,geometry}
}
function collection(list){return {type:'FeatureCollection',features:list.filter(r=>!r.deleted).map(feature)}}
function dedupePoints(list){
 const out=[];
 for(const p of list){
  const q=[p[0],p[1]];
  if(!out.length||out.at(-1)[0]!==q[0]||out.at(-1)[1]!==q[1])out.push(q);
 }
 return out;
}
function parseImport(data){
 const fs=data?.type==='FeatureCollection'?data.features:[data];
 if(data?.crs&&!/^(EPSG:4326|urn:ogc:def:crs:OGC:1\.3:CRS84|urn:ogc:def:crs:EPSG::4326)$/i.test(data.crs.properties?.name))throw Error('Нужны данные WGS 84');
 if(!Array.isArray(fs)||!fs.length||fs.length>50000)throw Error('Допустимо от 1 до 50 000 объектов');
 return fs.map((f,i)=>{
  try{
   const g=f?.geometry,p=f?.properties||{},kind=p.kind;
   if(f?.type!=='Feature'||!['Point','LineString','Polygon'].includes(g?.type))throw Error('Нужны простые точки, линии или полигоны');
   if(typeof p!=='object'||Array.isArray(p)||kind!=null&&typeof kind!=='string'||
     ['name','folder','note','type','unit'].some(k=>p[k]!=null&&typeof p[k]==='object'))throw Error('Проверьте атрибуты объекта');
   if(String(p.name??'').length>100||String(p.folder??'').trim().length>100||String(p.note??'').length>1500)
    throw Error('Слишком длинное название, папка или заметка');
   const name=String(p.name??'').trim()||'Импорт '+(i+1);
   const pin=g.type==='Point',poly=g.type==='Polygon';
   let pts=pin?[g.coordinates]:poly?g.coordinates?.[0]:g.coordinates;
   if(poly&&(!Array.isArray(g.coordinates)||g.coordinates.length>1))throw Error('Полигоны с отверстиями не поддерживаются');
   if(poly&&isShape({kind})&&!pts?.length)throw Error('не найден центр фигуры');
   if(!Array.isArray(pts)||!pts.every(valid))throw Error('Проверьте координаты WGS 84');
   pts=pts.map(p=>p.slice(0,2));
   if(poly){
    if(pts.length<4||pts[0].some((v,j)=>v!==pts.at(-1)[j]))throw Error('Кольцо должно быть замкнуто');
    pts=dedupePoints(pts);
    if(pts.length<4||pts[0].some((v,j)=>v!==pts.at(-1)[j]))throw Error('Кольцо должно быть замкнуто');
    pts.pop();
    if(pts.length<3)throw Error('В полигоне меньше трёх разных вершин');
   }else if(!pin){
    pts=dedupePoints(pts);
    if(pts.length<2)throw Error('В линии меньше двух разных точек');
   }
   let r;
   if(isShape({kind})&&(pin||poly)){
    // Legacy files store upright bodies without a quaternion. Version 3 must
    // preserve a body's orientation instead of falling back to an upright pose.
    if(p.version!=null&&p.version!==3)throw Error('Неизвестная версия параметров фигуры');
    if(p.version===3&&(typeof p.threeD!=='boolean'||p.threeD&&p.q==null))throw Error('Не найдена ориентация фигуры');
    const center=pin?pts[0]:p.center??Geo.center({kind:'polygon',pts});
    if(!valid(center))throw Error('не найден центр фигуры');
    r=makeShape(kind,p.threeD===true,center.slice(0,2),name);
    for(const key of shapeFields)if(p[key]!=null)r[key]=decimal(p[key]);
    if(r.threeD&&p.q!=null)r.q=p.q;
    r.cube=p.cube===true&&kind==='square'&&r.threeD;r.lockRatio=p.lockRatio===true;
    if(r.cube&&Math.abs(r.height-r.size*Math.SQRT2)>1e-6)throw Error('Рёбра куба должны быть равны');
    if(r.kind==='sphere'){
     if(p.height!=null&&Math.abs(r.height-r.size*2)>1e-6)throw Error('Диаметр шара равен двум радиусам');
     r.height=r.size*2
    }
   }else{
    const requestedLine=kind==='line';
    const shapeKind=pin?'pin':poly?'polygon':requestedLine&&pts.length===2?'line':'path';
    r=item(shapeKind,pts,name);
    if(requestedLine&&pts.length!==2)r.divisions=false;
    if(pin){
     const meas=[];
     if(p.measurements!=null&&!Array.isArray(p.measurements))throw Error('Проверьте список измерений');
     if(Array.isArray(p.measurements)){
      if(!p.measurements.length)throw Error('Пустой список измерений');
      for(const m of p.measurements){
       if(!m||typeof m!=='object'||Array.isArray(m))throw Error('Проверьте список измерений');
       if(typeof m.type!=='string')throw Error('Проверьте тип измерения');
       const type=m.type.trim();
       const value=decimal(m.value);
       if(!type)throw Error('У измерения не указан тип');
       meas.push({type,value});
      }
      const mirror=measurement(p.value,p.type);
      if(mirror.type&&(mirror.value!==meas[0].value||typeKey(mirror.type)!==typeKey(meas[0].type)))
       throw Error('Первое измерение не совпадает с полями type и value');
      const seen=new Set();
      for(const m of meas){const k=typeKey(m.type);if(seen.has(k))throw Error('Тип измерения повторяется: '+m.type);seen.add(k)}
     }else{
      const one=measurement(p.value,p.type);if(one.type)meas.push(one);
     }
     if(meas.length){
      r.value=meas[0].value;r.type=meas[0].type;
      if(meas.length>1)r.measurements=meas;
     }
    }
    if(p.divisions!=null&&(!requestedLine||pts.length===2))r.divisions=p.divisions;
    if(p.showPoints!=null)r.showPoints=p.showPoints;
   }
   if(r.kind!=='pin'&&(p.measurements!=null||p.value!=null||String(p.type??'').trim()))
    throw Error('Измерения допустимы только для точек. Для изолиний используйте уровень и единицу.');
   for(const k of ['showPoints','divisions','hidden','favorite'])if(p[k]!=null&&typeof p[k]!=='boolean')
    throw Error('Поле '+k+' должно быть true или false');
   if(p.level!=null)r.level=decimal(p.level);
   if(p.unit!=null)r.unit=String(p.unit);
   if(areaRow(r)){
    if(p.followTerrain!=null)r.followTerrain=p.followTerrain;
    if(r.kind==='polygon'){
     if(p.angle!=null)r.angle=decimal(p.angle);
     if(p.threeD===true)Object.assign(r,{threeD:true,height:decimal(p.height),q:p.q})
    }
    r.baseMode=p.baseMode==='sea'?'sea':'terrain';r.base=decimal(p.base??0)
   }
   for(const key of ['color','stroke'])if(p[key]!=null&&p[key]!==''){
    if(!validColor(p[key]))throw Error('Поле '+key+' должно быть цветом #RRGGBB');
    r[key]=p[key]
   }
   if(r.kind==='polygon'&&p.fillOpacity==null&&p.opacity!=null){
    delete r.fillOpacity;
    if(p.strokeOpacity==null)delete r.strokeOpacity
   }
   for(const key of ['opacity','fillOpacity','strokeOpacity'])if(p[key]!=null){
    const n=decimal(p[key]);if(n<0||n>100)throw Error('Непрозрачность от 0 до 100');r[key]=n
   }
   return validateObject(upgradeRow({...r,folder:String(p.folder??'').trim().slice(0,100),note:String(p.note??'').slice(0,1500),
    favorite:p.favorite===true,hidden:p.hidden===true}))
  }catch(e){throw Error('Объект '+(i+1)+': '+e.message)}
 })
}
async function importRows(added,options){
 const opts=typeof options==='string'?{layerName:options}:(options||{});
 const layers=book.layers.slice(),folders=book.folders.slice(),types=book.types.slice();
 let layer;
 if(opts.layerId){
  layer=layerOf(opts.layerId);
  if(!layer||layer.deleted||layer.analysis||layer.locked||layer.hidden){notify('Выберите доступный слой для импорта');return false}
 }else{
  const name=String(opts.layerName??'').trim().slice(0,64)||'Импорт';
  if(book.layers.some(l=>!l.deleted&&l.name.trim().toLowerCase()===name.toLowerCase())){notify('Слой с таким названием уже есть');return false}
  layer={id:uid(),name};
  layers.unshift(layer);
 }
 const usedFolders=new Set(folders.filter(f=>f.layerId===layer.id&&!f.deleted).map(f=>f.name.trim().toLowerCase()));
 let folderName=String(opts.folderName??'').trim().slice(0,100)||nextImportFolderName();
 const baseFolderName=folderName;
 for(let i=2;usedFolders.has(folderName.toLowerCase());i++){
  folderName=(baseFolderName.slice(0,100-(' '+i).length)+' '+i).trim()
 }
 const foldersByName=new Map();
 for(const f of folders)if(f.layerId===layer.id&&!f.deleted)foldersByName.set(f.name.trim().toLowerCase(),f);
 const ensureFolder=raw=>{
  const name=String(raw??'').trim().slice(0,100)||folderName,key=name.toLowerCase();
  if(foldersByName.has(key))return foldersByName.get(key);
  const f={id:uid(),layerId:layer.id,name};
  folders.push(f);foldersByName.set(key,f);return f
 };
 const importFolder=ensureFolder(folderName);
 const typeIndex=new Map(types.map(t=>[typeKey(t.name),t]));
 try{
  const list=added.map(r=>{
   const baseFolder=String(r.folder??'').trim().slice(0,100);
   const targetFolder=baseFolder?`${folderName} · ${baseFolder}`.slice(0,100):folderName;
   const folder=ensureFolder(targetFolder);
   const temp=Array.isArray(r.measurements)?r.measurements.map(m=>({type:String(m.type??'').trim(),value:m.value})):
    r.kind==='pin'&&r.type!=null&&r.value!=null?[{type:String(r.type).trim(),value:r.value}]:[];
   const next={...r,layerId:layer.id,folderId:folder.id,folder:targetFolder};
   delete next.measurements;delete next.type;
   if(next.kind!=='pin')return next;
   const resolved=[];
   for(const m of temp){
    if(!m.type)throw Error('У измерения не указан тип');
    resolved.push({typeId:resolveType(types,m.type,typeIndex),value:decimal(m.value)});
   }
   return setRowMeasurements(next,resolved)
  });
  const ok=await commit([...list,...rows],false,true,{...book,layers,folders,types,activeLayer:layer.id,activeFolder:importFolder.id});
  if(ok)resetList();
  return ok
 }catch(e){
  notify(e?.message||'Не удалось подготовить объекты импорта');return false
 }
}
function exportRows(list){
 const live=list.filter(r=>!r.deleted);
 if(!live.length)return notify('Нет объектов для экспорта');
 Exchange.save(live)
}
function exportLibrary(){
 const results=book.layers.filter(l=>l.analysis&&!l.deleted);
 if(results.some(l=>!Analysis.ready(l)))return notify('Не все результаты анализа готовы. Дождитесь расчёта или выберите отдельный слой.');
 exportRows([...rows,...results.flatMap(l=>Analysis.lines(l))])
}
function importLibrary(){Exchange.open()}
