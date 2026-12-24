'use strict';
const libKey='geo.library.v2', layerKey='geo.layers', backupKey='geo.library.previous';
const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
const validColor=c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c);
const PALETTE=['#a8390b','#2563eb','#059669','#7c3aed','#db2777','#d97706','#0891b2','#65a30d'];
const SHAPES={circle:'Круг',square:'Квадрат',pentagon:'Пятигранник'};
const SHAPE_MODES={circle:['circle',false],square:['square',false],pentagon:['pentagon',false],circle3d:['circle',true],square3d:['square',true],pentagon3d:['pentagon',true]};
const EARTH_R=6371008.8;
const isShape=r=>Object.hasOwn(SHAPES,r.kind);
const clampNum=(v,min,max,fallback)=>{const n=Number(v);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback};
let seq=0,colorSeq=0,undoStack=[];
let draftColor='#a8390b',editId=null,shapeDrag=null;
function nextColor(){return PALETTE[colorSeq++%PALETTE.length]}
function rowColor(r){return validColor(r.color)?r.color:'#a8390b'}
function kindLabel(r){return isShape(r)?SHAPES[r.kind]+(r.threeD?' 3D':''):r.kind==='pin'?'Метка':r.kind==='line'?'Линия':'Путь'}
function item(kind,pts,name){
 const r={id:crypto.randomUUID(),kind,pts,name,folder:'',note:'',favorite:false,hidden:false,deleted:false,time:Date.now()+seq++};
 if(kind==='line'||kind==='path')r.color=nextColor();
 return r;
}
function makeShape(kind,threeD,pos){
 return {...item(kind,[pos],nextName(kind,threeD)),shape:kind,threeD,size:500,height:threeD?200:0,base:0,baseMode:'terrain',color:draftColor}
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
function pushUndo(){
 undoStack.push(JSON.stringify({rows,route,mode,selected,editId,draftColor}));
 if(undoStack.length>80)undoStack.shift();
}
function commit(next,keepUndo=false){
 if(locked){notify('Хранилище недоступно. Изменения не сохранены.');return false}
 try{
  if(localStorage.getItem(libKey)!==snapshot){notify('Библиотека изменилась в другом окне. Обновите приложение.');return false}
  if(!keepUndo)pushUndo();
  const text=JSON.stringify(next);
  if(snapshot)try{localStorage.setItem(backupKey,snapshot)}catch{}
  try{localStorage.setItem(libKey,text)}catch{localStorage.removeItem(backupKey);localStorage.setItem(libKey,text)}
  snapshot=text;rows=next;$('storage').textContent='Сохранено';
 }catch{$('storage').textContent='Не сохранено';notify('Не хватает места или нет доступа к хранилищу. Экспортируйте библиотеку.');return false}
 renderLibrary();draw();syncEditUI();return true
}
function undoLast(){
 const raw=undoStack.pop();if(!raw)return false;
 let s;try{s=JSON.parse(raw)}catch{return false}
 rows=s.rows||[];route=s.route||[];selected=s.selected||'';editId=s.editId||null;draftColor=s.draftColor||'#a8390b';
 const text=JSON.stringify(rows);
 try{if(snapshot)localStorage.setItem(backupKey,snapshot);localStorage.setItem(libKey,text);snapshot=text}catch{}
 applyMode(s.mode||'');renderLibrary();draw();syncEditUI();notify('Действие отменено');return true
}
window.addEventListener('storage',e=>{
 if(e.key!==libKey||!e.newValue||editing)return;
 try{rows=decode(e.newValue);snapshot=e.newValue;renderLibrary();draw();syncEditUI()}catch{notify('Некорректные данные из другого окна')}
});
function patch(r,fields){return commit(rows.map(x=>x.id===r.id?{...x,...fields}:x))}
function meters(a,b){return maplibregl.LngLat.convert(a).distanceTo(maplibregl.LngLat.convert(b))}
function distance(pts){
 let m=0;
 for(let i=1;i<pts.length;i++)m+=meters(pts[i-1],pts[i]);
 if(options.units==='nautical')return (m/1852).toLocaleString('ru',{maximumFractionDigits:3})+' мор. миль';
 if(options.units==='imperial')return m<1609.344?Math.round(m/.3048)+' фут.':(m/1609.344).toLocaleString('ru',{maximumFractionDigits:2})+' миль';
 return m<1000?Math.round(m)+' м':(m/1000).toLocaleString('ru',{maximumFractionDigits:2})+' км';
}
function fmtMeters(m){
 const n=Number(m)||0;return Math.abs(n)>=1000?(n/1000).toLocaleString('ru-RU',{maximumFractionDigits:2})+' км':Math.round(n).toLocaleString('ru-RU')+' м'
}
function offsetLL(center,dist,bearing){
 const rad=Math.PI/180,δ=dist/EARTH_R,θ=bearing*rad,φ1=center[1]*rad,λ1=center[0]*rad;
 const φ2=Math.asin(Math.sin(φ1)*Math.cos(δ)+Math.cos(φ1)*Math.sin(δ)*Math.cos(θ));
 const λ2=λ1+Math.atan2(Math.sin(θ)*Math.sin(δ)*Math.cos(φ1),Math.cos(δ)-Math.sin(φ1)*Math.sin(φ2));
 return [λ2/rad,φ2/rad]
}
function shapeRing(r){
 const center=r.pts[0],radius=Math.max(1,Number(r.size)||1),ring=[];
 if(r.kind==='circle'){
  for(let i=0;i<48;i++)ring.push(offsetLL(center,radius,i*7.5));
 }else if(r.kind==='square'){
  for(let i=0;i<4;i++)ring.push(offsetLL(center,radius,45+i*90));
 }else{
  for(let i=0;i<5;i++)ring.push(offsetLL(center,radius,-90+i*72));
 }
 ring.push(ring[0].slice());return ring
}
function shapeSummary(r){
 return (SHAPES[r.kind]||'Фигура')+(r.threeD?' 3D':'')+' · R '+fmtMeters(r.size||0)+(r.threeD?' · H '+fmtMeters(r.height||0):'')+' · '+(r.baseMode==='sea'?'от моря':'от рельефа')+' '+(Number(r.base)||0)+' м'
}
function pathDivisions(pts){
 const seg=[];let total=0;
 for(let i=1;i<pts.length;i++){const d=meters(pts[i-1],pts[i]);seg.push(d);total+=d}
 if(!(total>0))return [];
 const steps=[1,2,5,10,25,50,100,250,500,1000,2000,5000,10000,25000,50000,100000,250000,500000,1000000,2000000,5000000];
 const step=steps.find(s=>total/s<=8)||steps[steps.length-1],out=[];
 let idx=0,segAcc=0;
 for(let k=1;k*step<total-1e-6;k++){
  const target=k*step;
  while(idx<seg.length-1&&segAcc+seg[idx]<target){segAcc+=seg[idx];idx++}
  const t=seg[idx]?Math.max(0,Math.min(1,(target-segAcc)/seg[idx])):0;
  const a=pts[idx],b=pts[idx+1];
  out.push({pos:[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],label:fmtMeters(target)})
 }
 return out
}
function feature(r){
 const {id,kind,name,folder,note,favorite,hidden}=r;
 const p={id,kind,name,folder,note,favorite,hidden};
 if(r.kind==='pin')return {type:'Feature',properties:p,geometry:{type:'Point',coordinates:r.pts[0]}};
 if(isShape(r)){
  Object.assign(p,{shape:r.kind,threeD:!!r.threeD,size:Number(r.size)||0,height:Number(r.height)||0,base:Number(r.base)||0,baseMode:r.baseMode==='sea'?'sea':'terrain',color:rowColor(r),center:r.pts[0]});
  return {type:'Feature',properties:p,geometry:{type:'Polygon',coordinates:[shapeRing(r)]}};
 }
 p.color=rowColor(r);
 return {type:'Feature',properties:p,geometry:{type:'LineString',coordinates:r.pts}};
}
function collection(list){return {type:'FeatureCollection',features:list.map(feature)}}
function draw(){
 const source=map.getSource('draw');if(!source)return;
 const feats=[],add=f=>feats.push(f);
 const point=(props,coord)=>add({type:'Feature',properties:props,geometry:{type:'Point',coordinates:coord}});
 const vertices=(id,kind,pts,color,active)=>{for(let i=0;i<pts.length;i++)point({id,kind,role:'vertex',index:i,color,edit:active},pts[i])};
 if($('mine').checked)for(const r of rows){
  if(r.deleted||r.hidden)continue;
  const color=rowColor(r),active=editId===r.id;
  if(r.kind==='pin'){point({id:r.id,kind:'pin',role:'pin',color},r.pts[0]);continue}
  if(isShape(r)){
   const base=Math.max(0,Number(r.base)||0),height=Math.max(0,Number(r.height)||0);
   const ground=r.baseMode==='sea'&&map.terrain?Math.max(0,map.queryTerrainElevation(r.pts[0])||0):0;
   const baseHeight=base-ground,topHeight=baseHeight+(r.threeD?Math.max(1,height):0.01);
   const props={id:r.id,kind:r.kind,color,threeD:!!r.threeD,baseHeight,topHeight,edit:active,twoD:!r.threeD};
   add({type:'Feature',properties:props,geometry:{type:'Polygon',coordinates:[shapeRing(r)]}});
   point({id:r.id,kind:r.kind,role:'handle',color,edit:active},r.pts[0]);continue
  }
  add({type:'Feature',properties:{id:r.id,kind:r.kind,color,edit:active},geometry:{type:'LineString',coordinates:r.pts}});
  vertices(r.id,r.kind,r.pts,color,active);
  if(r.kind==='path')for(const d of pathDivisions(r.pts))point({id:r.id,kind:'divider',role:'divider',label:d.label,color},d.pos)
 }
 if(route.length){
  const id='draft',kind=mode==='line'?'line':'path',color=draftColor,active=true;
  if(route.length>1)add({type:'Feature',properties:{id,kind,color,edit:active},geometry:{type:'LineString',coordinates:route}});
  vertices(id,kind,route,color,active);
  if(mode==='path'&&route.length>1)for(const d of pathDivisions(route))point({id,kind:'divider',role:'divider',label:d.label,color},d.pos)
 }
 source.setData({type:'FeatureCollection',features:feats});
 if(map.getLayer('points'))map.setPaintProperty('points','circle-radius',['case',['==',['get','id'],selected],8,['==',['get','role'],'pin'],5,5]);
 if(map.getLayer('handles'))map.setPaintProperty('handles','circle-radius',['case',['==',['get','edit'],true],8,6]);
 if(map.getLayer('path'))map.setPaintProperty('path','line-width',['case',['==',['get','id'],selected],4.5,2.8]);
 if(map.getLayer('shape-outline'))map.setPaintProperty('shape-outline','line-width',['case',['==',['get','id'],selected],3,1.5]);
 if(map.getLayer('vertices'))map.setPaintProperty('vertices','circle-radius',['case',['==',['get','edit'],true],6,4]);
}
function locate(r){
 if(r.hidden&&!patch(r,{hidden:false}))return;
 if(!$('mine').checked){$('mine').checked=true;applyLayers()}
 selected=r.id;draw();renderLibrary();toggleLibrary(false);
 if(r.kind==='pin'||isShape(r))map.flyTo({center:r.pts[0],zoom:Math.max(map.getZoom(),isShape(r)?14:6),duration:700});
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
 const list=pool.filter(r=>(filter==='all'||(filter==='star'?r.favorite:filter==='pin'?r.kind==='pin':r.kind!=='pin'))&&
  (!group.value||(group.value==='-'?!r.folder:r.folder===group.value.slice(1)))&&
  [r.name,r.folder,r.note,kindLabel(r),format(r.pts[0])].join(' ').toLowerCase().includes(q));
 list.sort((a,b)=>alpha?a.name.localeCompare(b.name,'ru',{numeric:true}):b.time-a.time);
 $('amount').textContent=list.length;$('trash').classList.toggle('on',bin);
 $('trash').replaceChildren(icon(bin?'undo':'trash'),bin?'В библиотеку':'Корзина · '+rows.filter(r=>r.deleted).length);
 $('libHeading').textContent=bin?'Корзина':'Мои объекты';
 $('save').disabled=!rows.some(r=>!r.deleted);
 for(const b of document.querySelectorAll('[data-type]'))b.classList.toggle('on',b.dataset.type===filter);
 box.replaceChildren();
 for(const r of list){
  const card=document.createElement('div');card.className='object'+(selected===r.id?' selected':'')+(r.hidden?' muted':'')+(editId===r.id?' editing':'');
  const main=action(r.kind==='pin'?'pin':isShape(r)?'shapes':'ruler',bin?'Восстановить':r.name,()=>bin?restore(r):locate(r));
  main.className='main';
  const info=document.createElement('span'),title=document.createElement('strong'),sub=document.createElement('small');
  title.textContent=(r.favorite?'★ ':'')+r.name;
  sub.textContent=(r.folder?r.folder+' · ':'')+(r.kind==='pin'?format(r.pts[0]):isShape(r)?shapeSummary(r):kindLabel(r)+' · '+distance(r.pts)+' · '+r.pts.length+' т.');
  info.append(title,sub);main.append(info);card.append(main);
  if(bin)card.append(action('restore','Восстановить',()=>restore(r)),action('trash','Удалить навсегда',()=>{
   if(confirm('Удалить «'+r.name+'» навсегда?'))commit(rows.filter(x=>x.id!==r.id))
  }));
  else card.append(action(r.hidden?'hidden':'eye',r.hidden?'Показать':'Скрыть',()=>{
   if(r.hidden&&!$('mine').checked){$('mine').checked=true;applyLayers()}
   patch(r,{hidden:!r.hidden})
  }),action('edit','Свойства и действия',()=>editor(r)));
  box.append(card)
 }
 if(!list.length){
  const state=document.createElement('div');state.className='empty';
  const head=document.createElement('strong'),desc=document.createElement('p');
  head.textContent=pool.length?'Ничего не найдено':bin?'Корзина пуста':'Сохраните первое место';
  desc.textContent=pool.length?'Измените запрос или сбросьте фильтры.':bin?'Удалённые объекты можно восстановить здесь.':'Поставьте метку на карте или нарисуйте линию, путь либо фигуру.';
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
function syncEditorFields(r){
 const shape=isShape(r),line=r.kind==='line'||r.kind==='path';
 $('threeDLabel').hidden=!shape;
 if(shape)$('threeDLabel').textContent=r.threeD?'3D-фигура':'2D-фигура';
 const show=(id,on)=>$(id).hidden=!on;
 show('colorRow',r.kind!=='pin');show('sizeRow',shape);show('baseModeRow',shape);show('baseRow',shape);show('heightRow',shape&&!!r.threeD);
 for(const id of ['colorRow','sizeRow','baseModeRow','baseRow','heightRow']){const row=$(id);const lab=row.closest('label')||row;lab.hidden=row.hidden}
 $('color').value=rowColor(r);
 $('size').value=Math.round(Number(r.size)||100);
 $('sizeRange').value=Math.min(100000,Math.max(10,Math.round(Number(r.size)||100)));
 $('sizeOut').textContent=fmtMeters(r.size||0);
 $('baseMode').value=r.baseMode==='sea'?'sea':'terrain';
 $('base').value=Math.round(Number(r.base)||0);
 $('shapeHeight').value=Math.round(Number(r.height)||100);
 $('threeDLabel').textContent=r.threeD?'3D-фигура':'2D-фигура';
}
function editor(r){
 const existing=rows.some(x=>x.id===r.id);
 if(existing)selected=r.id;
 editing=r;$('editTitle').textContent=kindLabel(r)+(existing?'':' · создание');
 $('meta').textContent=r.kind==='pin'?format(r.pts[0]):isShape(r)?shapeSummary(r):distance(r.pts)+' · точек: '+r.pts.length;
 $('folders').replaceChildren(...[...new Set(rows.filter(x=>!x.deleted&&x.folder).map(x=>x.folder))].map(f=>new Option(f,f)));
 $('name').value=r.name;$('folder').value=existing?r.folder:($('group').value.slice(1)||'');
 $('note').value=r.note;$('favorite').checked=r.favorite;
 syncEditorFields(r);
 for(const id of ['remove','single','locate'])$(id).hidden=!existing;
 $('editMap').hidden=!existing||r.kind==='pin';
 $('edit').showModal();$('name').select()
}
$('exitEdit').onclick=()=>$('edit').close();
$('edit').onclose=()=>{editing=null};
$('sizeRange').oninput=()=>{const v=Math.max(10,Number($('sizeRange').value)||10);$('size').value=Math.round(v);$('sizeOut').textContent=fmtMeters(v)};
$('size').oninput=()=>{const v=clampNum($('size').value,10,500000,100);$('sizeRange').value=Math.min(100000,Math.max(10,v));$('sizeOut').textContent=fmtMeters(v)};
$('editMap').onclick=()=>{const r=editing;$('edit').close();if(r)startShapeEdit(r)};
$('form').onsubmit=e=>{
 e.preventDefault();const name=$('name').value.trim();if(!name){$('name').focus();return}
 const r={...editing,name,folder:$('folder').value.trim(),note:$('note').value.trim(),favorite:$('favorite').checked};
 if(r.kind!=='pin')r.color=validColor($('color').value)?$('color').value:rowColor(r);
 if(isShape(r)){
  r.size=clampNum($('size').value,10,500000,Number(editing.size)||100);
  r.baseMode=$('baseMode').value==='sea'?'sea':'terrain';
  r.base=Number($('base').value)||0;
  if(r.threeD)r.height=clampNum($('shapeHeight').value,10,100000,Number(editing.height)||100);
 }
 const existing=rows.some(x=>x.id===r.id);
 if(!commit(existing?rows.map(x=>x.id===r.id?r:x):[r,...rows]))return;
 $('edit').close();selected=r.id;
 if(!existing){route=[];choose('');resetList();$('objects').scrollTop=0;if(!$('mine').checked){$('mine').checked=true;applyLayers()}}
 renderLibrary();draw();syncEditUI();notify('Сохранено: '+name)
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
function ringCenter(ring){
 let minx=180,maxx=-180,miny=90,maxy=-90;
 for(const [x,y] of ring||[]){minx=Math.min(minx,x);maxx=Math.max(maxx,x);miny=Math.min(miny,y);maxy=Math.max(maxy,y)}
 return [(minx+maxx)/2,(miny+maxy)/2]
}
function parseImport(data){
 const fs=data.type==='FeatureCollection'?data.features:[data];
 if(!Array.isArray(fs)||!fs.length||fs.length>2000)throw Error('Выберите от 1 до 2000 объектов.');
 return fs.map((f,i)=>{
  const g=f.geometry,p=f.properties||{},kind=typeof p.kind==='string'?p.kind:'';
  if(f.type!=='Feature'||!g)throw Error('Объект '+(i+1)+': нужен объект GeoJSON.');
  if(isShape({kind})&&(g.type==='Polygon'||g.type==='Point')){
   const center=g.type==='Point'&&valid(g.coordinates)?g.coordinates:Array.isArray(p.center)&&valid(p.center)?p.center:ringCenter(g.coordinates?.[0])?.map(Number);
   if(!valid(center))throw Error('Объект '+(i+1)+': не найден центр фигуры.');
   const r=item(kind,[center],String(p.name||'Импорт '+(i+1)).slice(0,100)),threeD=p.threeD===true;
   Object.assign(r,{shape:kind,threeD,size:clampNum(p.size,10,500000,500),height:threeD?clampNum(p.height,10,100000,100):0,base:Number(p.base)||0,baseMode:p.baseMode==='sea'?'sea':'terrain',color:validColor(p.color)?p.color:rowColor(r),
    folder:String(p.folder??'Импорт').slice(0,64),note:String(p.note??'').slice(0,1500),favorite:p.favorite===true,hidden:p.hidden===true});
   return r
  }
  const pin=g.type==='Point',pts=pin?[g.coordinates]:g.type==='LineString'?g.coordinates:null;
  if(!Array.isArray(pts)||(!pin&&pts.length<2)||!pts.every(valid))throw Error('Объект '+(i+1)+': нужны точки или линии в WGS84.');
  const r=item(pin?'pin':kind==='line'?'line':'path',pts.map(a=>a.slice(0,2)),String(p.name||'Импорт '+(i+1)).slice(0,100));
  if(!pin&&validColor(p.color))r.color=p.color;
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
 Object.assign(preferences,{terrain:false,space:true,night:false,nightOpacity:65,osmOpacity:100,osmLayers:{},contours:true,worldcover:false,worldcoverOpacity:60});
 $('nightOpacity').value=65;
 applyLayers()
};
document.addEventListener('pointerdown',e=>{
 if(!$('dock').contains(e.target))layersOpen(false);
 if(!$('search').parentElement.contains(e.target))$('hits').replaceChildren()
});
function updateModeUI(){
 const lineMode=mode==='line'||mode==='path',shapeMode=!!SHAPE_MODES[mode];
 $('drawing').hidden=!lineMode;
 $('intro').hidden=!(mode==='pin'||shapeMode);
 $('intro').textContent=mode==='pin'?'Отметьте место на карте · Esc — отмена':shapeMode?'Нажмите на карту, чтобы добавить фигуру · Esc — отмена':'';
 $('pin').classList.toggle('on',mode==='pin');
 $('path').classList.toggle('on',mode==='path');
 $('shapes').classList.toggle('on',mode==='line'||shapeMode);
 $('shapeEdit').classList.toggle('on',!!editId);
 $('draftColor').hidden=!lineMode;$('draftColor').value=draftColor;
 if(!lineMode&&!shapeMode&&!mode)$('intro').hidden=true;
 map.getCanvas().style.cursor=mode?'crosshair':(editId?'grab':'');
 updateMetric()
}
function applyMode(next){
 mode=next;
 $('shapeMenu').hidden=true;$('shapes').setAttribute('aria-expanded','false');
 updateModeUI()
}
function choose(next){
 if(next!==mode&&route.length){
  if(!confirm('Отменить построение незавершённой линии?'))return false;
  pushUndo();route=[]
 }
 if(next&&next!==mode&&(next==='line'||next==='path'||SHAPE_MODES[next]))draftColor=nextColor();
 if(editId)stopShapeEdit();
 mode=next;
 if(mode){toggleLibrary(false);$('map').querySelector('canvas').focus()}
 $('shapeMenu').hidden=true;$('shapes').setAttribute('aria-expanded','false');
 updateModeUI();return true
}
function updateMetric(){
 $('metric').textContent=route.length?distance(route)+' · '+route.length+' т.':'Начните линию на карте';
 $('undo').disabled=!route.length;$('finish').disabled=route.length<2;
 draw()
}
function nextName(kind,threeD=false){
 let i=1;const prefix=isShape({kind})?SHAPES[kind]+(threeD?' 3D':'')+' ':kind==='pin'?'Метка ':kind==='line'?'Линия ':'Путь ';
 const used=new Set(rows.map(r=>r.name));while(used.has(prefix+i))i++;return prefix+i
}
function createPin(pos){
 if(mode&&mode!=='pin'&&!choose('pin'))return;
 editor(item('pin',[pos],nextName('pin')))
}
function addVertex(pos){
 if(mode!=='path'&&mode!=='line'&&!choose('path'))return;
 if(!route.length)draftColor=nextColor();
 pushUndo();route.push(pos);updateMetric()
}
$('path').onclick=()=>choose('path');$('pin').onclick=()=>choose('pin');
$('finish').onclick=()=>{
 if(route.length>1){
  const kind=mode==='line'?'line':'path',r=item(kind,route.slice(),nextName(kind));r.color=draftColor;editor(r)
 }
};
$('undo').onclick=()=>{if(route.length){pushUndo();route.pop();updateMetric()}};
$('cancel').onclick=()=>choose('');
$('shapes').onclick=()=>{const open=$('shapeMenu').hidden;$('shapeMenu').hidden=!open;$('shapes').setAttribute('aria-expanded',String(open))};
for(const b of document.querySelectorAll('[data-shape-mode]'))b.onclick=()=>choose(b.dataset.shapeMode);
$('draftColor').oninput=()=>{draftColor=$('draftColor').value;draw()};
map.on('click',e=>{
 if((e.originalEvent?.button??0)!==0)return;
 if(editId||shapeDrag)return;
 const ll=surface(e.point);
 if(!ll)return;
 const pos=ll.wrap().toArray();
 if(mode==='pin')createPin(pos);
 else if(mode==='path'||mode==='line')addVertex(pos);
 else if(SHAPE_MODES[mode]){
  const [kind,threeD]=SHAPE_MODES[mode];editor(makeShape(kind,threeD,pos));
 }else{
  const layers=['points','path','shape-fill','shape-outline','handles','vertices'].filter(id=>map.getLayer(id));
  const f=map.queryRenderedFeatures(e.point,{layers})[0];
  const r=rows.find(x=>x.id===f?.properties.id);
  if(r)editor(r)
 }
});
function syncEditUI(){
 $('shapeEdit').classList.toggle('on',!!editId);
 const r=editId?rows.find(x=>x.id===editId):null;
 $('shapeEditBar').hidden=!r;
 if(!r){if(editId){editId=null;$('shapeEdit').classList.remove('on')}return}
 const shape=isShape(r);
 $('editBarTitle').textContent='Редактирование: '+r.name;
 $('barColor').value=rowColor(r);
 for(const el of $('shapeEditBar').querySelectorAll('.shape-field'))el.hidden=!shape;
 $('barHeightRow').hidden=!shape||!r.threeD;
 $('barSize').value=Math.round(Number(r.size)||100);
 $('barSizeRange').value=Math.min(100000,Math.max(10,Math.round(Number(r.size)||100)));
 $('barSizeOut').textContent=fmtMeters(r.size||0);
 $('barBaseMode').value=r.baseMode==='sea'?'sea':'terrain';
 $('barBase').value=Math.round(Number(r.base)||0);
 $('barHeight').value=Math.round(Number(r.height)||100);
}
function shapeHandleAt(pt,rowId){
 const r=rows.find(x=>x.id===rowId);if(!r)return null;
 if(isShape(r))return map.project(r.pts[0]).dist(pt)<=11?{properties:{role:'handle'}}:null;
 for(let i=0;i<r.pts.length;i++)if(map.project(r.pts[i]).dist(pt)<=10)return {properties:{role:'vertex',index:i}};
 return null
}
function startShapeEdit(r){
 if(!r||r.deleted||r.kind==='pin'){notify('Выберите линию, путь или фигуру для редактирования.');return false}
 if(mode)choose('');
 selected=r.id;editId=r.id;renderLibrary();draw();syncEditUI();
 if(!$('shapeEditBar').hidden)notify('Тяните точки ЛКМ; Ctrl+Z отменяет действия.');
 return true
}
function stopShapeEdit(){
 if(!editId)return;
 editId=null;shapeDrag=null;
 syncEditUI();renderLibrary();draw();
 if(!mode)map.getCanvas().style.cursor=''
}
$('shapeEdit').onclick=()=>{
 if(editId){stopShapeEdit();return}
 const r=rows.find(x=>x.id===selected&&!x.deleted);startShapeEdit(r)
};
$('barColor').onchange=()=>{const r=rows.find(x=>x.id===editId);if(r)patch(r,{color:$('barColor').value})};
$('barSize').onchange=()=>{const r=rows.find(x=>x.id===editId);if(r)patch(r,{size:clampNum($('barSize').value,10,500000,Number(r.size)||100)})};
let rangeUndo=false;
function liveField(field,value){
 const r=rows.find(x=>x.id===editId);if(!r)return;
 if(!rangeUndo){pushUndo();rangeUndo=true}
 rows=rows.map(x=>x.id===editId?{...x,[field]:value}:x);draw()
}
$('barSizeRange').oninput=()=>{
 const v=Math.max(10,Number($('barSizeRange').value)||10);$('barSize').value=Math.round(v);$('barSizeOut').textContent=fmtMeters(v);liveField('size',v)
};
$('barSizeRange').onchange=()=>{rangeUndo=false;commit(rows,true);syncEditUI()};
$('barBaseMode').onchange=()=>{const r=rows.find(x=>x.id===editId);if(r)patch(r,{baseMode:$('barBaseMode').value==='sea'?'sea':'terrain'})};
$('barBase').onchange=()=>{const r=rows.find(x=>x.id===editId);if(r)patch(r,{base:Number($('barBase').value)||0})};
$('barHeight').onchange=()=>{const r=rows.find(x=>x.id===editId);if(r)patch(r,{height:clampNum($('barHeight').value,10,100000,Number(r.height)||100)})};
$('barDone').onclick=()=>stopShapeEdit();
$('barProps').onclick=()=>{const r=rows.find(x=>x.id===editId);stopShapeEdit();if(r)editor(r)};
$('barDelete').onclick=()=>{const r=rows.find(x=>x.id===editId);if(!r)return;if(patch(r,{deleted:true})){stopShapeEdit();notify('Перемещено в корзину')}};
if(typeof map!=='undefined'){
 const shapeCanvas=map.getCanvas();
 const localPoint=e=>{const r=shapeCanvas.getBoundingClientRect();return new maplibregl.Point(e.clientX-r.left,e.clientY-r.top)};
 shapeCanvas.addEventListener('pointerdown',e=>{
  if(e.ctrlKey||e.button!==0||!editId||shapeDrag||(typeof orbit!=='undefined'&&orbit)||(typeof look!=='undefined'&&look))return;
  const pt=localPoint(e),hit=shapeHandleAt(pt,editId);
  if(!hit)return;
  const r=rows.find(x=>x.id===editId);if(!r)return;
  e.preventDefault();e.stopPropagation();map.stop();pushUndo();
  shapeDrag={id:e.pointerId,rowId:r.id,role:hit.properties.role,index:Number(hit.properties.index),x:e.clientX,y:e.clientY,moved:false};
  try{shapeCanvas.setPointerCapture(e.pointerId)}catch{}
  shapeCanvas.style.cursor='grabbing';
 },true);
 shapeCanvas.addEventListener('mousedown',e=>{if(shapeDrag&&e.button===0){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation()}},true);
 shapeCanvas.addEventListener('pointermove',e=>{
  if(!shapeDrag||e.pointerId!==shapeDrag.id)return;
  const ll=surface(localPoint(e));if(!ll)return;
  const pos=ll.wrap().toArray();const d=shapeDrag;
  rows=rows.map(r=>{
   if(r.id!==d.rowId)return r;
   if(d.role==='vertex'){const pts=r.pts.slice();pts[d.index]=pos;return {...r,pts}}
   return {...r,pts:[pos]}
  });
  d.moved=true;draw();
 });
 const endDrag=()=>{
  if(!shapeDrag)return;
  const d=shapeDrag;shapeDrag=null;
  try{shapeCanvas.releasePointerCapture(d.id)}catch{}
  shapeCanvas.style.cursor=editId?'grab':'';
  if(d.moved){rangeUndo=false;commit(rows,true)}else if(undoStack.length)undoStack.pop();
  renderLibrary();syncEditUI();
 };
 for(const ev of ['pointerup','pointercancel','lostpointercapture'])shapeCanvas.addEventListener(ev,e=>{
  if(shapeDrag?.id!==e.pointerId)return;
  if(ev==='lostpointercapture'&&document.pointerLockElement===shapeCanvas)return;
  endDrag()
 });
}
window.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]'))return;
 if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'){
  if(undoLast()){e.preventDefault();e.stopPropagation()}
  return
 }
 if(e.target.matches('input,textarea,select,button'))return;
 if(e.key==='Escape'){
  if(orbit)return; // Let navigation finish rotation without cancelling the drawing.
  if(editId){stopShapeEdit();return}
  if(!$('layers').hidden){layersOpen(false);return}
  if(!$('shapeMenu').hidden){$('shapeMenu').hidden=true;$('shapes').setAttribute('aria-expanded','false');return}
  if(!$('places').hidden)return;
  if($('hits').childNodes.length){$('hits').replaceChildren();$('search').blur();return}
  if(!document.body.classList.contains('fold')){toggleLibrary(false);return}
  $('hits').replaceChildren();choose('');
 }
 if(e.key==='Enter'&&(mode==='path'||mode==='line'))$('finish').click();
 if(e.key==='Backspace'&&(mode==='path'||mode==='line'))$('undo').click()
});
function setupDrawing(){
 map.addSource('draw',{type:'geojson',data:collection([])});
 const color=['coalesce',['get','color'],'#a8390b'];
 map.addLayer({id:'shape-fill',type:'fill',source:'draw',filter:['all',['==',['geometry-type'],'Polygon'],['==',['get','twoD'],true]],paint:{'fill-color':color,'fill-opacity':.28}});
 map.addLayer({id:'shape-3d',type:'fill-extrusion',source:'draw',filter:['all',['==',['geometry-type'],'Polygon'],['==',['get','threeD'],true]],paint:{'fill-extrusion-color':color,'fill-extrusion-height':['coalesce',['get','topHeight'],0],'fill-extrusion-base':['coalesce',['get','baseHeight'],0],'fill-extrusion-opacity':.72}});
 map.addLayer({id:'shape-outline',type:'line',source:'draw',filter:['==',['geometry-type'],'Polygon'],paint:{'line-color':color,'line-width':1.5}});
 map.addLayer({id:'path',source:'draw',type:'line',filter:['==',['geometry-type'],'LineString'],layout:{'line-join':'round','line-cap':'round'},paint:{'line-width':2.8,'line-color':color}});
 map.addLayer({id:'vertices',source:'draw',type:'circle',filter:['==',['get','role'],'vertex'],paint:{'circle-radius':4,'circle-color':color,'circle-stroke-width':1.5,'circle-stroke-color':'#ffffff'}});
 map.addLayer({id:'path-dividers',source:'draw',type:'circle',filter:['==',['get','role'],'divider'],paint:{'circle-radius':3,'circle-color':color,'circle-stroke-width':1,'circle-stroke-color':'#ffffff'}});
 map.addLayer({id:'points',source:'draw',type:'circle',filter:['==',['get','role'],'pin'],paint:{'circle-radius':5,'circle-color':color,'circle-stroke-width':2,'circle-stroke-color':'#ffffff'}});
 map.addLayer({id:'handles',source:'draw',type:'circle',filter:['==',['get','role'],'handle'],paint:{'circle-radius':6,'circle-color':color,'circle-stroke-width':2,'circle-stroke-color':'#ffffff'}});
 map.addLayer({id:'path-labels',source:'draw',type:'symbol',filter:['==',['get','role'],'divider'],layout:{'text-field':['get','label'],'text-font':['Arial Regular'],'text-size':11,'text-padding':2,'text-allow-overlap':true,'text-offset':[0,-.9]},paint:{'text-color':'#ffffff','text-halo-color':'#18212b','text-halo-width':1.5}});
}
