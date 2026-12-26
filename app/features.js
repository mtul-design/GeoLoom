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
 if(r.kind==='polygon')Geo.validatePolygon(r.pts);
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
 const {id,kind,name,folder,note,favorite,hidden,value,level,unit,divisions,color,opacity,stroke,strokeOpacity,base,baseMode,angle}=r;
 const properties={id,kind,name,folder,note,favorite,hidden,value,type:typeOf(r.typeId)?.name??r.type,
  level,unit,divisions,color,opacity,stroke,strokeOpacity,base,baseMode,angle};
 let geometry;
 if(r.kind==='pin')geometry={type:'Point',coordinates:r.pts[0]};
 else if(areaRow(r)){
  if(isShape(r)){
   Object.assign(properties,{version:3,center:r.pts[0],shape:kind,threeD:!!r.threeD,q:r.q,cube:r.cube,lockRatio:r.lockRatio});
   for(const key of shapeFields)properties[key]=r[key]
  }
  geometry={type:'Polygon',coordinates:[Geo.ring(r)]}
 }else geometry={type:'LineString',coordinates:r.pts};
 return {type:'Feature',properties,geometry}
}
function collection(list){return {type:'FeatureCollection',features:list.filter(r=>!r.deleted).map(feature)}}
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
   const name=String(p.name||'Импорт '+(i+1)).slice(0,100);
   const pin=g.type==='Point',poly=g.type==='Polygon';
   let pts=pin?[g.coordinates]:poly?g.coordinates?.[0]:g.coordinates;
   if(poly&&(!Array.isArray(g.coordinates)||g.coordinates.length>1))throw Error('Полигоны с отверстиями не поддерживаются');
   if(poly&&isShape({kind})&&!pts?.length)throw Error('не найден центр фигуры');
   if(!Array.isArray(pts)||!pts.every(valid))throw Error('Проверьте координаты WGS 84');
   pts=pts.map(p=>p.slice(0,2));
   if(poly){
    if(pts.length<4||pts[0].some((v,j)=>v!==pts.at(-1)[j]))throw Error('Кольцо должно быть замкнуто');
    pts.pop()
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
    r=item(pin?'pin':poly?'polygon':kind==='line'?'line':'path',pts,name);
    if(pin)Object.assign(r,measurement(p.value,p.type));
    if(p.divisions===false)r.divisions=false;
    if(p.level!=null){r.level=decimal(p.level);r.unit=String(p.unit??'')}
   }
   if(areaRow(r)){
    r.baseMode=p.baseMode==='sea'?'sea':'terrain';r.base=decimal(p.base??0)
   }
   for(const key of ['color','stroke'])if(validColor(p[key]))r[key]=p[key];
   for(const key of ['opacity','strokeOpacity'])if(p[key]!=null){
    const n=decimal(p[key]);if(n<0||n>100)throw Error('Непрозрачность от 0 до 100');r[key]=n
   }
   return validateObject(upgradeRow({...r,folder:String(p.folder??'').trim().slice(0,64),note:String(p.note??'').slice(0,1500),
    favorite:p.favorite===true,hidden:p.hidden===true}))
  }catch(e){throw Error('Объект '+(i+1)+': '+e.message)}
 })
}
async function importRows(added,name){
 const layer={id:uid(),name:name||'Импорт'},folders=book.folders.slice(),types=book.types.slice(),ids=new Map();
 const typeIndex=new Map(types.map(t=>[typeKey(t.name),t]));
 const list=added.map(r=>{
  if(r.folder&&!ids.has(r.folder)){
   const f={id:uid(),layerId:layer.id,name:r.folder};folders.push(f);ids.set(r.folder,f.id)
  }
  const {type,...data}=r;
  return {...data,layerId:layer.id,folderId:ids.get(r.folder)||'',typeId:type?resolveType(types,type,typeIndex):undefined}
 });
 const ok=await commit([...list,...rows],false,true,{...book,layers:[layer,...book.layers],folders,types,activeLayer:layer.id,activeFolder:''});
 if(ok)resetList();
 return ok
}
function exportRows(list){
 const live=list.filter(r=>!r.deleted);
 if(!live.length)return notify('Нет объектов для экспорта');
 Exchange.save(live)
}
$('save').onclick=()=>{
 const results=book.layers.filter(l=>l.analysis&&!l.deleted);
 if(results.some(l=>!Analysis.ready(l)))return notify('Не все результаты анализа готовы. Дождитесь расчёта или выберите отдельный слой.');
 exportRows([...rows,...results.flatMap(l=>Analysis.lines(l))])
};
$('single').onclick=()=>{const r=editing;$('edit').close();exportRows([r])};
$('import').onclick=()=>Exchange.open();
