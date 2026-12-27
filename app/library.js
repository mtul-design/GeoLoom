'use strict';
function notify(msg,key='action'){
 const box=$('toast');
 const item=Array.from(box.children).find(el=>el.dataset.key===key)||document.createElement('div');
 clearTimeout(item.timer);
 item.dataset.key=key;item.textContent=msg;
 box.prepend(item);box.hidden=false;
 if(box.childElementCount>3)box.lastElementChild.remove();
 item.timer=setTimeout(()=>{item.remove();box.hidden=!box.childElementCount},4200)
}
function meters(a,b){return maplibregl.LngLat.convert(a).distanceTo(maplibregl.LngLat.convert(b))}
function formatDistance(m){
 if(options.units==='nautical')return (m/1852).toLocaleString('ru',{maximumFractionDigits:3})+' мор. миль';
 if(options.units==='imperial')return m<1609.344?Math.round(m/.3048)+' фут.':(m/1609.344).toLocaleString('ru',{maximumFractionDigits:2})+' миль';
 return m<1000?Math.round(m)+' м':(m/1000).toLocaleString('ru',{maximumFractionDigits:2})+' км';
}
function distance(pts){
 let m=0;
 for(let i=1;i<pts.length;i++)m+=meters(pts[i-1],pts[i]);
 return formatDistance(m)
}
function fmtMeters(m){
 const n=Number(m)||0;return Math.abs(n)>=1000?(n/1000).toLocaleString('ru-RU',{maximumFractionDigits:2})+' км':Math.round(n).toLocaleString('ru-RU')+' м'
}
function shapeRing(r){return Geo.ring(r)}
function shapeSummary(r){
 const size=r.kind==='rectangle'||r.kind==='ellipse'?fmtMeters(r.width)+' × '+fmtMeters(r.depth):
  r.kind==='square'?fmtMeters(r.size*Math.SQRT2):'R '+fmtMeters(r.size);
 return kindLabel(r)+' · '+size+(r.threeD&&r.kind!=='sphere'?' · H '+fmtMeters(r.height):'')
}
function arcPoint(a,b,t){
 const rad=Math.PI/180;
 const xyz=([x,y])=>[Math.cos(y*rad)*Math.cos(x*rad),Math.cos(y*rad)*Math.sin(x*rad),Math.sin(y*rad)];
 const u=xyz(a),v=xyz(b),angle=Math.acos(Math.min(1,Math.max(-1,u.reduce((s,n,i)=>s+n*v[i],0))));
 if(angle<1e-10)return a;
 const [x,y,z]=u.map((n,i)=>n*Math.sin((1-t)*angle)+v[i]*Math.sin(t*angle));
 return [Math.atan2(y,x)/rad,Math.atan2(z,Math.hypot(x,y))/rad]
}
// Decimal ladder keeps labels readable at any zoom while spaces stay round numbers.
const divisionSteps=[1,2,2.5,5,10,20,25,50,100,200,250,500,1000,2000,2500,5000,10000,20000,25000,50000,100000,200000,250000,500000,1000000,2000000,2500000,5000000];
const divisionGapPx=96,divisionLimit=2000;
function lineMetrics(pts){
 const seg=[];let total=0,lo=90,hi=-90;
 for(const p of pts){if(p[1]<lo)lo=p[1];if(p[1]>hi)hi=p[1]}
 for(let i=1;i<pts.length;i++){const d=meters(pts[i-1],pts[i]);seg.push(d);total+=d}
 return {seg,total,lat:(lo+hi)/2}
}
function divisionsFromSegments(pts,seg,total,zoom=null,lat=0){
 if(!(total>0))return [];
 let step;
 if(zoom==null)step=divisionSteps.find(s=>total/s<=8)||divisionSteps.at(-1);
 else{
  const mpp=40075016.686*Math.cos(Math.max(-85,Math.min(85,lat))*Math.PI/180)/(512*Math.pow(2,zoom));
  step=divisionSteps.find(s=>s>=mpp*divisionGapPx&&s>=total/divisionLimit)||divisionSteps.at(-1);
 }
 const out=[];
 let idx=0,segAcc=0;
 for(let k=1;k*step<total-1e-6;k++){
  const target=k*step;
  while(idx<seg.length-1&&segAcc+seg[idx]<target){segAcc+=seg[idx];idx++}
  const t=seg[idx]?Math.max(0,Math.min(1,(target-segAcc)/seg[idx])):0;
  const a=pts[idx],b=pts[idx+1];
  out.push({pos:arcPoint(a,b,t),label:fmtMeters(target)})
 }
 return out
}
function pathDivisions(pts,zoom=map.getZoom()){
 const {seg,total,lat}=lineMetrics(pts);
 return divisionsFromSegments(pts,seg,total,zoom,lat)
}
const divisionCache=new WeakMap();
function rowDistance(r,zoom=map.getZoom()){
 const cached=divisionCache.get(r.pts);
 if(cached&&cached.zoom===zoom)return cached;
 const {seg,total,lat}=lineMetrics(r.pts);
 const value={zoom,total,divisions:divisionsFromSegments(r.pts,seg,total,zoom,lat)};
 divisionCache.set(r.pts,value);
 return value
}
function rowDivisions(r,zoom=map.getZoom()){return rowDistance(r,zoom).divisions}
const rowCache=new WeakMap();
function rowMetrics(r){
 const key=(typeOf(r.typeId)?.name||'')+'|'+(options.units||'metric')+'|'+(options.notation||'decimal');
 const cached=rowCache.get(r);
 if(cached&&cached.key===key)return cached;
 const kind=kindLabel(r),m={key,kind,sub:'',search:''};
 if(r.kind==='pin')m.sub=(r.typeId?r.value+' · '+typeOf(r.typeId)?.name+' · ':'')+format(r.pts[0]);
 else if(isShape(r))m.sub=shapeSummary(r);
 else{
  const {total}=lineMetrics(r.pts);
  m.sub=kind+' · '+formatDistance(total)+' · '+r.pts.length+' т.';
 }
 m.sub=(r.folder?r.folder+' · ':'')+m.sub;
 m.search=[r.name,r.folder,r.note,kind,m.sub,format(r.pts[0])].join(' ').toLowerCase();
 rowCache.set(r,m);
 return m
}
async function locate(r){
 if(typeof logEvent==='function')logEvent('info','library','Переход к объекту',{id:r.id,kind:r.kind});
 if(r.hidden&&!await patch(r,{hidden:false}))return;
 if(!$('mine').checked){$('mine').checked=true;applyLayers()}
 selected=r.id;draw();renderLibrary();toggleLibrary(false);
 if(r.kind==='pin'||isShape(r))map.flyTo({center:r.pts[0],zoom:Math.max(map.getZoom(),isShape(r)?14:6),duration:700});
 else{
  const bounds=new maplibregl.LngLatBounds();let lng=r.pts[0][0];for(const pt of r.pts){lng+=((pt[0]-lng+540)%360+360)%360-180;bounds.extend([lng,pt[1]])}
  map.fitBounds(bounds,{padding:64,maxZoom:8,duration:800});
 }
}
function action(key,title,fn){
 const b=document.createElement('button');b.type='button';b.title=title;b.setAttribute('aria-label',title);b.append(icon(key));b.onclick=fn;return b
}
function closeFolderMenu(restore=false){
 const menu=$('folderFilterMenu'),btn=$('folderFilterBtn');
 if(!menu||menu.hidden)return;
 menu.hidden=true;btn.setAttribute('aria-expanded','false');
 if(restore)btn.focus()
}
function syncFolderMenu(pool){
 const group=$('group'),menu=$('folderFilterMenu'),label=$('folderFilterLabel'),btn=$('folderFilterBtn');
 const options=[...group.options];
 const current=options.find(o=>o.value===group.value)||options[0];
 const text=current?.textContent||'Все папки';
 if(label)label.textContent=text;
 if(btn)btn.title='Фильтр по папке: '+text;
 menu.replaceChildren(...options.map(o=>{
  const count=pool.filter(r=>!o.value||(o.value==='-'?!r.folder:r.folderId===o.value.slice(1))).length;
  const b=document.createElement('button');b.type='button';b.className='folder-option'+(o.value===group.value?' on':'');
  b.setAttribute('role','option');b.setAttribute('aria-selected',String(o.value===group.value));
  const mark=document.createElement('span');mark.className='fo-mark';mark.textContent='✓';
  const name=document.createElement('span');name.className='fo-name';name.textContent=o.textContent;
  const n=document.createElement('span');n.className='fo-count';n.textContent=count;
  b.append(mark,name,n);
  b.onclick=()=>{group.value=o.value;closeFolderMenu();renderLibrary()};
  return b
 }))
}
function renderLibrary(){
 const box=$('objects'),group=$('group'),old=group.value,q=$('query').value.toLowerCase().trim();
 const pool=rows.filter(r=>!!r.deleted===bin);
 const folders=book.folders.filter(f=>!f.deleted&& !layerOf(f.layerId)?.deleted);
 group.replaceChildren(new Option('Все папки',''),new Option('Без папки','-'),...folders.map(f=>new Option(layerOf(f.layerId).name+' / '+f.name,'+'+f.id)));
 if([...group.options].some(o=>o.value===old))group.value=old;
 syncFolderMenu(pool);
 const counts={all:pool.length,pin:pool.filter(r=>r.kind==='pin').length,path:pool.filter(r=>r.kind!=='pin').length,star:pool.filter(r=>r.favorite).length};
 for(const [key,value] of Object.entries(counts)){const el=document.querySelector(`[data-count="${key}"]`);if(el)el.textContent=value}
 for(const b of $('objectTypeTabs').children){const on=b.dataset.filter===filter;b.classList.toggle('on',on);b.setAttribute('aria-selected',String(on))}
 const list=pool.filter(r=>(filter==='all'||(filter==='star'?r.favorite:filter==='pin'?r.kind==='pin':r.kind!=='pin'))&&
  (!group.value||(group.value==='-'?!r.folder:r.folderId===group.value.slice(1)))&&
  rowMetrics(r).search.includes(q));
 list.sort((a,b)=>alpha?a.name.localeCompare(b.name,'ru',{numeric:true}):b.time-a.time);
 $('amount').textContent=list.length;$('trash').classList.toggle('on',bin);
 $('trash').replaceChildren(icon(bin?'undo':'trash'),bin?'В библиотеку':'Корзина · '+rows.filter(r=>r.deleted).length);
 $('libHeading').textContent=bin?'Корзина':'Мои объекты';
 $('library').classList.toggle('is-bin',bin);
 $('clearQuery').hidden=!$('query').value;
 $('orderLabel').textContent=alpha?'А → Я':'Новые';
 $('save').disabled=!rows.some(r=>!r.deleted);
 $('objectType').value=filter;
 // Retain a small window of fixed-height cards for large libraries.
 const virtual=list.length>100, stride=58;
 let first=-1;
 function paint(){
 const start=virtual?Math.min(list.length-40,Math.max(0,Math.floor(box.scrollTop/stride)-8)):0;
 if(start===first)return;
 first=start;
 const end=virtual?Math.min(list.length,start+Math.max(40,Math.ceil(box.clientHeight/stride)+16)):list.length;
 const frag=document.createDocumentFragment();
 function spacer(n){
  if(!n)return;
  const el=document.createElement('div');el.style.flex='0 0 '+(stride*n-3)+'px';frag.append(el)
 }
 spacer(start);
 for(const r of list.slice(start,end)){
  const card=document.createElement('div');card.className='object'+(selected===r.id?' selected':'')+(r.hidden?' muted':'')+(editId===r.id?' editing':'');
  const main=document.createElement('button');main.type='button';main.className='main';
  main.title=bin?'Восстановить':r.name;main.setAttribute('aria-label',(bin?'Восстановить ':'Перейти к ')+r.name);
  main.onclick=()=>bin?restore(r):locate(r);
  const ic=document.createElement('span');ic.className='object-ic';
  ic.append(icon(r.kind==='pin'?'pin':isShape(r)?'shapes':'ruler'));
  const info=document.createElement('span'),title=document.createElement('strong'),sub=document.createElement('small');info.className='object-info';
  title.textContent=r.name;
  if(r.favorite){const mark=document.createElement('span');mark.className='object-fav';mark.append(icon('star'));title.append(mark)}
  sub.textContent=rowMetrics(r).sub;
  if(!bin){
   const check=document.createElement('input');check.type='checkbox';check.className='object-check';check.checked=checkedRows.has(r.id);
   check.setAttribute('aria-label','Выделить '+r.name);check.onchange=()=>{check.checked?checkedRows.add(r.id):checkedRows.delete(r.id);renderUserLayers()};card.append(check)
  }
  info.append(title,sub);main.append(ic,info);card.append(main);
  if(bin){
   const restoreBtn=action('restore','Восстановить',()=>restore(r));restoreBtn.className='row-action';
   const delBtn=action('trash','Удалить навсегда',()=>{
    if(layerOf(r.layerId).locked)return notify('Слой заблокирован');
    if(confirm('Удалить «'+r.name+'» навсегда?'))commit(rows.filter(x=>x.id!==r.id))
   });delBtn.className='row-action danger';
   card.append(restoreBtn,delBtn);
  }else{
   const eyeBtn=action(r.hidden?'hidden':'eye',r.hidden?'Показать':'Скрыть',()=>{
    if(r.hidden&&!$('mine').checked){$('mine').checked=true;applyLayers()}
    patch(r,{hidden:!r.hidden})
   });eyeBtn.className='row-action'+(r.hidden?' off':'');eyeBtn.setAttribute('aria-pressed',String(!r.hidden));
   const editBtn=action('edit','Редактировать объект',()=>startShapeEdit(r));editBtn.className='row-action edit';
   card.append(eyeBtn,editBtn);
  }
  if(virtual)card.style.flex='0 0 54px';
  frag.append(card)
 }
 if(!list.length){
  const state=document.createElement('div');state.className='empty';
  const head=document.createElement('strong'),desc=document.createElement('p');
  head.textContent=pool.length?'Ничего не найдено':bin?'Корзина пуста':'Сохраните первое место';
  desc.textContent=pool.length?'Измените запрос или сбросьте фильтры.':bin?'Удалённые объекты можно восстановить здесь.':'Поставьте метку на карте или нарисуйте линию, путь либо фигуру.';
  state.append(icon(bin?'trash':'folder'),head,desc);
  if(pool.length||!bin){const b=document.createElement('button');b.textContent=pool.length?'Сбросить фильтры':'+ Добавить метку';b.onclick=()=>pool.length?resetList(bin):choose('pin');state.append(b)}
  frag.append(state)
 }
 spacer(list.length-end);
 box.replaceChildren(frag)
 }
 box.onscroll=virtual?paint:null;
 paint()
}
function resetList(deleted=false){bin=deleted;renderUserLayers();filter='all';$('query').value='';$('group').value='';renderLibrary()}
async function restore(r){if(r.trashedBy)return restoreGroup(r.trashedBy);if(layerOf(r.layerId).deleted||folderOf(r.folderId)?.deleted)return notify('Сначала восстановите слой и папку');if(await patch(r,{deleted:false})){notify('Восстановлено: '+r.name)}}
let queryTimer=0;
$('query').oninput=()=>{
 $('clearQuery').hidden=!$('query').value;
 clearTimeout(queryTimer);queryTimer=setTimeout(renderLibrary,120)
};
$('clearQuery').onclick=()=>{$('query').value='';$('clearQuery').hidden=true;$('query').focus();renderLibrary()};
$('group').onchange=renderLibrary;
$('folderFilterBtn').onclick=e=>{
 e.stopPropagation();
 const menu=$('folderFilterMenu'),open=menu.hidden;
 closeFolderMenu(false);
 if(open){menu.hidden=false;$('folderFilterBtn').setAttribute('aria-expanded','true')}
};
document.addEventListener('pointerdown',e=>{
 if(!$('folderFilterMenu').hidden&&!$('folderFilterMenu').contains(e.target)&&!$('folderFilterBtn').contains(e.target))closeFolderMenu();
},true);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!$('folderFilterMenu').hidden){e.preventDefault();e.stopPropagation();closeFolderMenu(true)}
},true);
$('order').onclick=()=>{alpha=!alpha;renderLibrary()};
$('trash').onclick=()=>resetList(!bin);
$('objectType').onchange=()=>{filter=$('objectType').value;renderLibrary()};
$('objectTypeTabs').onclick=e=>{const b=e.target.closest('button[data-filter]');if(!b)return;filter=b.dataset.filter;$('objectType').value=filter;renderLibrary()};
const toggles={city:['cities'],line:['borders']};
let preferences={};
try{Object.assign(preferences,JSON.parse(localStorage[layerKey]))}catch{}
// Older versions stored city label size in application settings.
if(!preferences.fontSize)try{preferences.fontSize=JSON.parse(localStorage.geoOptions).fontSize}catch{}
$('fontSize').value=preferences.fontSize||'12';
if(!$('fontSize').value)$('fontSize').value='12';
$('fontSize').onchange=applyLayers;
// Migrate former standalone maps without losing selected OSM groups.
const previousBase=preferences.base;
if(['vector','osmDark'].includes(previousBase))preferences.base='osm';
if(previousBase==='hybrid'){
 preferences.osmEnabled=true;
 preferences.osmLayers={...preferences.osmLayers,satellite:{buildings:false,...preferences.osmLayers?.hybrid}}
}
if(previousBase==='osmDark'&&preferences.osmLayers?.osmDark)preferences.osmLayers.osm=preferences.osmLayers.osmDark;
if(['ggc250','ggc1000','topo1000','wikimapia'].includes(previousBase))
 preferences[previousBase==='ggc1000'?'ggc250':previousBase]=true;
if(!Object.hasOwn(baseNames,preferences.base))preferences.base='satellite';
for(const id of [...Object.keys(toggles),'water','mine']){
 $(id).checked=preferences[id]!==false;$(id).onchange=applyLayers
}
for(const id of ['showRivers','showLakes']){
 $(id).onchange=()=>{
  preferences[id]=$(id).checked;
  $('water').checked=$('showRivers').checked||$('showLakes').checked;
  applyLayers()
 }
}
function applyLayers(){
 if($('water').checked&&preferences.showRivers===false&&preferences.showLakes===false)
  preferences.showRivers=preferences.showLakes=true;
 for(const id of ['showRivers','showLakes'])$(id).checked=preferences[id]!==false;
 for(const el of document.querySelectorAll('[data-scene="ocean"]'))el.checked=preferences.oceanSurface!==false;
 preferences.fontSize=$('fontSize').value;

 for(const id of [...Object.keys(toggles),'water','mine'])preferences[id]=$(id).checked;
 if(map.getLayer('land')){
  const size=Number(preferences.fontSize);
  if(map.getLayoutProperty('cities','text-size')!==size)map.setLayoutProperty('cities','text-size',size);
  syncSpace();
  for(const [id,names] of Object.entries(toggles))show(names,preferences[id]);
  show(['rivers'],preferences.water&&$('showRivers').checked);
  show(['lakes'],preferences.water&&$('showLakes').checked);
  applyImagery();draw();
  if(typeof syncWeather==='function')syncWeather()
 }
 try{localStorage.setItem(layerKey,JSON.stringify(preferences))}catch(error){
  if(typeof logIssue==='function')logIssue('storage','Настройки слоёв не сохранены: '+error.message,error,{stage:'save',key:layerKey});
  notify('Настройки слоёв не сохранены')
 }
}
function layersOpen(open){
 if(open&&innerWidth<880)toggleLibrary(false);
 $('layers').hidden=!open;$('layersBtn').hidden=open;
 $('layersBtn').setAttribute('aria-expanded',String(open));
 $('layersBtn').classList.toggle('on',open);
 $('dock').classList.toggle('layers-open',open)
}
$('layersBtn').onclick=()=>layersOpen($('layers').hidden);$('hideLayers').onclick=()=>layersOpen(false);
$('resetLayers').onclick=()=>{
 for(const id of ['water','line','city'])$(id).checked=true;
 $('fontSize').value='12';$('nightOpacity').value=65;
 Object.assign(preferences,{showRivers:true,showLakes:true,osmTheme:'auto',osmOpacity:100,osmLayers:{},osmEnabled:false,streetDetails:true,contours:false,contoursWidth:1,contoursDensity:'normal',contoursColor:'',ggc250:false,topo1000:false,wikimapia:false,paperOpacity:{},night:false,nightOpacity:65,worldcover:false,worldcoverOpacity:60,weather:{model:'ifs025',step:'6',run:'',layers:{}},satelliteMode:'sentinel'});
 if(typeof resetLayerGroups==='function')resetLayerGroups();
 applyLayers()
};
document.addEventListener('pointerdown',e=>{
 if(!$('dock').contains(e.target))layersOpen(false);
 if(!$('search').parentElement.contains(e.target))$('hits').replaceChildren()
});
