'use strict';
const libKey='geo.library.v2', layerKey='geo.layers', backupKey='geo.library.previous';
const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
let seq=0;
function item(kind,pts,name){
 return {id:crypto.randomUUID(),kind,pts,name,folder:'',note:'',favorite:false,hidden:false,deleted:false,time:Date.now()+seq++};
}
function migrate(old){
 const rows=[];
 if(!Array.isArray(old.marks)||!Array.isArray(old.route)||![...old.marks,...old.route].every(valid))throw Error('Формат прежних данных не распознан');
 old.marks.forEach((p,i)=>rows.push(item('pin',[p],'Метка '+(i+1))));
 if(old.route.length)rows.push(item(old.route.length===1?'pin':'path',old.route,'Путь 1'+(old.route.length===1?' · начало':'')));
 return rows;
}
function decode(raw){
 const rows=JSON.parse(raw);
 if(!Array.isArray(rows)||!rows.every(r=>typeof r.name==='string'&&typeof r.folder==='string'&&typeof r.note==='string'&&r.pts?.length&&r.pts.every(valid)))throw Error('Повреждённая библиотека');
 return rows;
}
let rows=[],snapshot=null,locked=false,mode='',route=[],editing=null,selected='',filter='all',bin=false,alpha=false,toastTimer;
function notify(msg){
 clearTimeout(toastTimer);$('toast').hidden=false;$('toast').textContent=msg;
 toastTimer=setTimeout(()=>$('toast').hidden=true,4200);
}
try{
 snapshot=localStorage.getItem(libKey);
 if(snapshot!==null)rows=decode(snapshot);
 else if(localStorage.atlasDraw){
  rows=migrate(JSON.parse(localStorage.atlasDraw));
  if(rows.length){snapshot=JSON.stringify(rows);localStorage.setItem(libKey,snapshot);notify('Перенесено объектов: '+rows.length)}
 }
}catch{
 locked=true;$('storage').textContent='Только чтение';
 try{if(localStorage[backupKey])rows=decode(localStorage[backupKey])}catch{}
 notify('Не удалось открыть хранилище. Сохраните доступные объекты через экспорт.');
}
function commit(next){
 if(locked){notify('Хранилище недоступно. Изменения не сохранены.');return false}
 try{
  if(localStorage.getItem(libKey)!==snapshot){notify('Библиотека изменилась в другом окне. Обновите приложение.');return false}
  const text=JSON.stringify(next);
  if(snapshot)try{localStorage.setItem(backupKey,snapshot)}catch{}
  try{localStorage.setItem(libKey,text)}catch{localStorage.removeItem(backupKey);localStorage.setItem(libKey,text)}
  snapshot=text;rows=next;$('storage').textContent='Сохранено';
 }catch{$('storage').textContent='Не сохранено';notify('Не хватает места или нет доступа к хранилищу. Экспортируйте библиотеку.');return false}
 renderLibrary();draw();return true
}
window.addEventListener('storage',e=>{
 if(e.key!==libKey||!e.newValue||editing)return;
 try{rows=decode(e.newValue);snapshot=e.newValue;renderLibrary();draw()}catch{notify('Некорректные данные из другого окна')}
});
function patch(r,fields){return commit(rows.map(x=>x.id===r.id?{...x,...fields}:x))}
function distance(pts){
 let m=0;
 for(let i=1;i<pts.length;i++)m+=maplibregl.LngLat.convert(pts[i-1]).distanceTo(maplibregl.LngLat.convert(pts[i]));
 if(options.units==='nautical')return (m/1852).toLocaleString('ru',{maximumFractionDigits:3})+' мор. миль';
 if(options.units==='imperial')return m<1609.344?Math.round(m/.3048)+' фут.':(m/1609.344).toLocaleString('ru',{maximumFractionDigits:2})+' миль';
 return m<1000?Math.round(m)+' м':(m/1000).toLocaleString('ru',{maximumFractionDigits:2})+' км';
}
function feature(r){
 const {id,kind,name,folder,note,favorite,hidden}=r;
 return {type:'Feature',properties:{id,kind,name,folder,note,favorite,hidden},geometry:kind==='pin'?{type:'Point',coordinates:r.pts[0]}:{type:'LineString',coordinates:r.pts}}
}
function collection(list){return {type:'FeatureCollection',features:list.map(feature)}}
function draw(){
 const source=map.getSource('draw');if(!source)return;
 const data=collection($('mine').checked?rows.filter(r=>!r.deleted&&!r.hidden):[]);
 if(route.length>1)data.features.push(feature({kind:'path',pts:route,id:'draft'}));
 for(const pt of route)data.features.push(feature({kind:'pin',pts:[pt],id:'draft'}));
 source.setData(data);
 map.setPaintProperty('points','circle-radius',['case',['==',['get','id'],selected],9,5]);
 map.setPaintProperty('path','line-width',['case',['==',['get','id'],selected],6,3]);
}
function locate(r){
 if(r.hidden&&!patch(r,{hidden:false}))return;
 if(!$('mine').checked){$('mine').checked=true;applyLayers()}
 selected=r.id;draw();renderLibrary();toggleLibrary(false);
 if(r.kind==='pin')map.flyTo({center:r.pts[0],zoom:Math.max(map.getZoom(),6),duration:700});
 else{
  const bounds=new maplibregl.LngLatBounds();for(const pt of r.pts)bounds.extend(pt);
  map.fitBounds(bounds,{padding:64,maxZoom:8,duration:800});
 }
}
function action(key,title,fn){
 const b=document.createElement('button');b.title=title;b.setAttribute('aria-label',title);b.append(icon(key));b.onclick=fn;return b
}
function renderLibrary(){
 const box=$('objects'),group=$('group'),old=group.value,q=$('query').value.toLowerCase().trim();
 const pool=rows.filter(r=>!!r.deleted===bin);
 const folders=[...new Set(pool.map(r=>r.folder).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
 group.replaceChildren(new Option('Все папки',''),new Option('Без папки','-'),...folders.map(f=>new Option(f,'+'+f)));
 if([...group.options].some(o=>o.value===old))group.value=old;
 const list=pool.filter(r=>(filter==='all'||(filter==='star'?r.favorite:r.kind===filter))&&
  (!group.value||(group.value==='-'?!r.folder:r.folder===group.value.slice(1)))&&
  [r.name,r.folder,r.note,format(r.pts[0])].join(' ').toLowerCase().includes(q));
 list.sort((a,b)=>alpha?a.name.localeCompare(b.name,'ru',{numeric:true}):b.time-a.time);
 $('amount').textContent=list.length;$('trash').classList.toggle('on',bin);
 $('trash').replaceChildren(icon(bin?'undo':'trash'),bin?'В библиотеку':'Корзина · '+rows.filter(r=>r.deleted).length);
 $('libHeading').textContent=bin?'Корзина':'Мои объекты';
 $('save').disabled=!rows.some(r=>!r.deleted);
 for(const b of document.querySelectorAll('[data-type]'))b.classList.toggle('on',b.dataset.type===filter);
 box.replaceChildren();
 for(const r of list){
  const card=document.createElement('div');card.className='object'+(selected===r.id?' selected':'')+(r.hidden?' muted':'');
  const main=action(r.kind==='pin'?'pin':'ruler',bin?'Восстановить':r.name,()=>bin?restore(r):locate(r));
  main.className='main';
  const info=document.createElement('span'),title=document.createElement('strong'),sub=document.createElement('small');
  title.textContent=(r.favorite?'★ ':'')+r.name;
  sub.textContent=(r.folder?r.folder+' · ':'')+(r.kind==='pin'?format(r.pts[0]):distance(r.pts)+' · '+r.pts.length+' т.');
  info.append(title,sub);main.append(info);card.append(main);
  if(bin)card.append(action('restore','Восстановить',()=>restore(r)),action('trash','Удалить навсегда',()=>{
   if(confirm('Удалить «'+r.name+'» навсегда?'))commit(rows.filter(x=>x.id!==r.id))
  }));
  else card.append(action(r.hidden?'hidden':'eye',r.hidden?'Показать':'Скрыть',()=>{
   if(r.hidden&&!$('mine').checked){$('mine').checked=true;applyLayers()}
   patch(r,{hidden:!r.hidden})
  }),action('edit','Свойства и действия',()=>editor(r)));
  box.append(card);
 }
 if(!list.length){
  const state=document.createElement('div');state.className='empty';
  const head=document.createElement('strong'),desc=document.createElement('p');
  head.textContent=pool.length?'Ничего не найдено':bin?'Корзина пуста':'Сохраните первое место';
  desc.textContent=pool.length?'Измените запрос или сбросьте фильтры.':bin?'Удалённые объекты можно восстановить здесь.':'Поставьте метку на карте или измерьте путь по нескольким точкам.';
  state.append(icon(bin?'trash':'folder'),head,desc);
  if(pool.length||!bin){const b=document.createElement('button');b.textContent=pool.length?'Сбросить фильтры':'+ Добавить метку';b.onclick=()=>pool.length?resetList(bin):choose('pin');state.append(b)}
  box.append(state)
 }
}
function resetList(deleted=false){bin=deleted;filter='all';$('query').value='';$('group').value='';renderLibrary()}
function restore(r){if(patch(r,{deleted:false})){notify('Восстановлено: '+r.name)}}
$('query').oninput=renderLibrary;$('group').onchange=renderLibrary;
$('order').onclick=()=>{alpha=!alpha;$('order').textContent=alpha?'А → Я':'Новые ↓';renderLibrary()};
$('trash').onclick=()=>resetList(!bin);
for(const b of document.querySelectorAll('[data-type]'))b.onclick=()=>{filter=b.dataset.type;renderLibrary()};
function editor(r){
 const existing=rows.some(x=>x.id===r.id);
 editing=r;$('editTitle').textContent=(r.kind==='pin'?'Метка':'Путь')+(existing?'':' · создание');
 $('meta').textContent=r.kind==='pin'?format(r.pts[0]):distance(r.pts)+' · точек: '+r.pts.length;
 $('folders').replaceChildren(...[...new Set(rows.filter(x=>!x.deleted&&x.folder).map(x=>x.folder))].map(f=>new Option(f,f)));
 $('name').value=r.name;$('folder').value=existing?r.folder:($('group').value.slice(1)||'');
 $('note').value=r.note;$('favorite').checked=r.favorite;
 for(const id of ['remove','single','locate'])$(id).hidden=!existing;
 $('edit').showModal();$('name').select()
}
$('exitEdit').onclick=()=>$('edit').close();
$('edit').onclose=()=>{editing=null};
$('form').onsubmit=e=>{
 e.preventDefault();const name=$('name').value.trim();if(!name){$('name').focus();return}
 const r={...editing,name,folder:$('folder').value.trim(),note:$('note').value.trim(),favorite:$('favorite').checked};
 const existing=rows.some(x=>x.id===r.id);
 if(!commit(existing?rows.map(x=>x.id===r.id?r:x):[r,...rows]))return;
 $('edit').close();selected=r.id;
 if(!existing){route=[];choose('');resetList();$('objects').scrollTop=0;if(!$('mine').checked){$('mine').checked=true;applyLayers()}}
 renderLibrary();draw();notify('Сохранено: '+name)
};
$('remove').onclick=()=>{if(patch(editing,{deleted:true})){$('edit').close();notify('Перемещено в корзину')}};
$('locate').onclick=()=>{locate(editing);$('edit').close()};
function exportRows(list){
 const data=collection(list);
 if(window.chrome?.webview){window.chrome.webview.postMessage(data);return}
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/geo+json'}));a.download='GeoLoom.geojson';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
$('save').onclick=()=>exportRows(rows.filter(r=>!r.deleted));
$('single').onclick=()=>exportRows([editing]);
$('import').onclick=()=>$('file').click();
function parseImport(data){
 const fs=data.type==='FeatureCollection'?data.features:[data];
 if(!Array.isArray(fs)||!fs.length||fs.length>2000)throw Error('Выберите от 1 до 2000 объектов.');
 return fs.map((f,i)=>{
  const g=f.geometry,p=f.properties||{},pin=g?.type==='Point',pts=pin?[g.coordinates]:g?.coordinates;
  if(f.type!=='Feature'||(!pin&&g?.type!=='LineString')||!Array.isArray(pts)||(!pin&&pts.length<2)||!pts.every(valid))throw Error('Объект '+(i+1)+': нужны точки или линии в WGS84.');
  const r=item(pin?'pin':'path',pts.map(a=>a.slice(0,2)),String(p.name||'Импорт '+(i+1)).slice(0,100));
  return {...r,folder:String(p.folder??'Импорт').slice(0,64),note:String(p.note??'').slice(0,1500),favorite:p.favorite===true,hidden:p.hidden===true};
 })
}
$('file').onchange=async()=>{
 const file=$('file').files[0];if(!file)return;
 try{
  if(file.size>3000000)throw Error('Выберите GeoJSON до 3 МБ.');
  const added=parseImport(JSON.parse(await file.text()));
  if(confirm('Добавить объектов: '+added.length+'? Существующие останутся на месте.')&&commit([...added,...rows])){resetList();notify('Добавлено: '+added.length)}
 }catch(e){notify(e instanceof SyntaxError?'Не удалось прочитать GeoJSON':e.message)}
 finally{$('file').value=''}
};
const toggles={city:['cities'],water:['rivers','lakes'],line:['borders']};
let preferences={};
try{Object.assign(preferences,JSON.parse(localStorage[layerKey]))}catch{}
if(preferences.base==='vector')preferences.base='osm';
if(!Object.hasOwn(baseNames,preferences.base))preferences.base='satellite';
for(const id of [...Object.keys(toggles),'mine']){
 $(id).checked=preferences[id]!==false;$(id).onchange=applyLayers
}
function applyLayers(){
 for(const id of [...Object.keys(toggles),'mine'])preferences[id]=$(id).checked;
 if(map.getLayer('land')){
  syncSpace();
  for(const [id,names] of Object.entries(toggles))show(names,preferences[id]);
  applyImagery();draw()
 }
 try{localStorage.setItem(layerKey,JSON.stringify(preferences))}catch{notify('Настройки слоёв не сохранены')}
}
function layersOpen(open){
 if(open&&innerWidth<880)toggleLibrary(false);
 $('layers').hidden=!open;$('layersBtn').setAttribute('aria-expanded',String(open));
 $('layersBtn').classList.toggle('on',open)
}
$('layersBtn').onclick=()=>layersOpen($('layers').hidden);$('hideLayers').onclick=()=>layersOpen(false);
$('openLayerList').onclick=()=>{$('layerDialog').showModal();layersOpen(false)};
$('closeLayerDialog').onclick=()=>$('layerDialog').close();
$('resetLayers').onclick=()=>{
 for(const id of ['water','line','city','mine'])$(id).checked=true;
 Object.assign(preferences,{terrain:false,space:true,night:false,nightOpacity:65,osmOpacity:100,osmLayers:{},contours:true});
 $('nightOpacity').value=65;
 applyLayers()
};
document.addEventListener('pointerdown',e=>{
 if(!$('dock').contains(e.target))layersOpen(false);
 if(!$('search').parentElement.contains(e.target))$('hits').replaceChildren()
});
function choose(next){
 if(next!==mode&&route.length){
  if(!confirm('Отменить построение незавершённого пути?'))return false;
  route=[];draw()
 }
 mode=next;
 if(mode){toggleLibrary(false);$('map').querySelector('canvas').focus()}
 for(const id of ['pin','path'])$(id).classList.toggle('on',id===mode);
 map.getCanvas().style.cursor=mode?'crosshair':'';
 $('drawing').hidden=mode!=='path';
 $('intro').hidden=mode!=='pin';
 $('intro').textContent=mode==='pin'?'Отметьте место на карте · Esc — отмена':mode==='path'?'Укажите точки пути · Enter — завершить':'ЛКМ — сдвиг · Зажатое колесо — вращение · ПКМ — меню точки';
 updateMetric();return true
}
function updateMetric(){
 $('metric').textContent=route.length?distance(route)+' · '+route.length+' т.':'Начните путь на карте';
 $('undo').disabled=!route.length;$('finish').disabled=route.length<2;
 draw()
}
function nextName(kind){
 let i=1;const prefix=kind==='pin'?'Метка ':'Путь ';
 const used=new Set(rows.map(r=>r.name));while(used.has(prefix+i))i++;return prefix+i
}
function createPin(pos){
 if(mode==='path'&&!choose('pin'))return;
 editor(item('pin',[pos],nextName('pin')))
}
function addVertex(pos){
 if(mode!=='path')choose('path');
 route.push(pos);updateMetric()
}
$('path').onclick=()=>choose('path');$('pin').onclick=()=>choose('pin');
$('finish').onclick=()=>{if(route.length>1)editor(item('path',route.slice(),nextName('path')))};
$('undo').onclick=()=>{route.pop();updateMetric()};$('cancel').onclick=()=>choose('');
map.on('click',e=>{
 if((e.originalEvent?.button??0)!==0)return;
 const ll=surface(e.point);
 if(!ll)return;
 const pos=ll.wrap().toArray();
 if(mode==='pin')createPin(pos);
 else if(mode==='path')addVertex(pos);
 else{
  const f=map.queryRenderedFeatures(e.point,{layers:['points','path']})[0];
  const r=rows.find(x=>x.id===f?.properties.id);
  if(r)editor(r)
 }
});
window.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]'))return;
 if(e.key==='Escape'){
  if(orbit)return; // Let navigation finish rotation without cancelling the drawing.
  if(!$('layers').hidden){layersOpen(false);return}
  if(!$('places').hidden)return;
  if($('hits').childNodes.length){$('hits').replaceChildren();$('search').blur();return}
  if(!document.body.classList.contains('fold')){toggleLibrary(false);return}
  $('hits').replaceChildren();choose('');
 }
 if(e.target.matches('input,textarea,select,button'))return;
 if(e.key==='Enter'&&mode==='path')$('finish').click();
 if(e.key==='Backspace'&&mode==='path')$('undo').click()
});
function setupDrawing(){
 map.addSource('draw',{type:'geojson',data:collection([])});
 map.addLayer({id:'path',source:'draw',type:'line',filter:['==',['geometry-type'],'LineString'],paint:{'line-width':3,'line-color':'#a8390b'}});
 map.addLayer({id:'points',source:'draw',type:'circle',filter:['==',['geometry-type'],'Point'],paint:{'circle-radius':5,'circle-color':'#a8390b','circle-stroke-width':2,'circle-stroke-color':'white'}});
}
