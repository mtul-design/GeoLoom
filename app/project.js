'use strict';
// A single storage record owns both the catalogue and its features. Old keys stay read-only.
const libKey='geo.library.v3', layerKey='geo.layers', backupKey='geo.library.previous';
const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
const validColor=c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c);
const PALETTE=['#a8390b','#df5b39','#efa822','#65a30d','#059669','#0891b2','#2563eb',
 '#7c3aed','#db2777','#704631','#64748b','#15281f','#f5e8bc','#ffffff'];
const SHAPES={circle:'Круг',square:'Квадрат',pentagon:'Пятиугольник',rectangle:'Прямоугольник',ellipse:'Эллипс',ngon:'N-угольник'};
const BODIES={circle:'Цилиндр',square:'Квадратная призма',pentagon:'Пятиугольная призма',rectangle:'Прямоугольная призма',ngon:'N-угольная призма',sphere:'Шар'};
const isShape=r=>Object.hasOwn(SHAPES,r.kind)||Object.hasOwn(BODIES,r.kind);
const areaRow=r=>isShape(r)||r.kind==='polygon';
// Free polygons default to a translucent fill while their outline stays solid.
function rowFillAlpha(r){
 return (r.kind==='polygon'&&!r.threeD?(r.fillOpacity??32):(r.opacity??100))/100
}
function rowVisiblePaint(r){
 if(areaRow(r))return rowFillAlpha(r)>0||(r.strokeOpacity??r.opacity??100)>0;
 return (r.opacity??100)>0
}
const polygonDefaults={fillOpacity:32,strokeOpacity:100};
const uid=()=>crypto.randomUUID();
// Pins keep all measurements in an array; the first one is mirrored into
// value/typeId so older data and readers still see a valid single measurement.
function rowMeasurements(r){
 if(!r||r.kind!=='pin')return [];
 const list=Array.isArray(r.measurements)?r.measurements:
  r.value!=null&&r.typeId?[{typeId:r.typeId,value:r.value}]:[];
 return list.filter(m=>m&&typeof m.typeId==='string'&&Number.isFinite(m.value))
  .map(m=>({typeId:m.typeId,value:m.value}));
}
function setRowMeasurements(r,list){
 const next={...r},clean=[];
 for(const m of list||[]){
  if(!m||typeof m.typeId!=='string'||!m.typeId||!Number.isFinite(m.value))continue;
  const at=clean.findIndex(x=>x.typeId===m.typeId);
  if(at>=0)clean[at]={typeId:m.typeId,value:m.value};else clean.push({typeId:m.typeId,value:m.value});
 }
 if(clean.length){
  next.measurements=clean;next.value=clean[0].value;next.typeId=clean[0].typeId;
 }else{
  delete next.measurements;delete next.value;delete next.typeId;delete next.type;
 }
 return next;
}
function nextImportFolderName(){
 let max=0;
 for(const f of book.folders){
  if(f.deleted)continue;
  const m=String(f.name||'').trim().match(/^импорт(?: (\d+))?$/i);
  if(!m)continue;
  const n=m[1]?Number(m[1]):1;
  if(Number.isSafeInteger(n)&&n>max)max=n;
 }
 return max?'Импорт '+(max+1):'Импорт';
}
function uniqueLayerName(name,except){
 const base=String(name??'').trim().slice(0,64)||'Импорт';
 const used=n=>book.layers.some(l=>l!==except&&!l.deleted&&l.name.trim().toLowerCase()===n.toLowerCase());
 if(!used(base))return base;
 for(let i=2;;i++){
  const candidate=(base.slice(0,64-(' '+i).length)+' '+i).trim();
  if(!used(candidate))return candidate;
 }
}
const defaultBook=()=>({layers:[{id:'home',name:'Мои объекты'}],folders:[],activeLayer:'home',activeFolder:'',
 types:[{id:'tempC',name:'Температура, °C',icon:'🌡'},{id:'humidity',name:'Влажность, %',icon:'💧'},{id:'elev',name:'Высота, м',icon:'⛰'}]});
let book=defaultBook(), rows=[], snapshot=null, locked=false, writing=false, seq=0, colorSeq=0;
let sizeStage='',nodeIndex=-1; let mode='', route=[], selected='', filter='all', bin=false, alpha=false;
let draftColor=PALETTE[0],draftStyle={},draftShape=null,editId=null,editTool='vertices',preview=null,vertexDrag=null;
let draftName='',draftNote='',draftFavorite=false,draftTarget=null;
const undoStack=[],redoStack=[],checkedRows=new Set();
function nextColor(){return PALETTE[colorSeq++%PALETTE.length]}
function rowColor(r){return validColor(r.color)?r.color:PALETTE[0]}
function kindLabel(r){
 if(r.imageId)return 'Изображение';
 if(r.threeD&&r.kind==='polygon')return 'Призма';
 if(r.threeD)return r.cube?'Куб':BODIES[r.kind];
 return SHAPES[r.kind]||({pin:'Точка',line:'Линия',path:'Путь',polygon:'Полигон'})[r.kind]
}
function item(kind,pts,name){
 return {id:uid(),kind,pts,name,layerId:book.activeLayer,folderId:book.activeFolder,folder:folderOf(book.activeFolder)?.name||'',
  note:'',favorite:false,hidden:false,deleted:false,time:Date.now()+seq++,color:draftColor,opacity:100,...(kind==='polygon'?polygonDefaults:{})}
}
function makeShape(kind,threeD,pos,name=nextName(kind,threeD)){
 return {...item(kind,[pos],name),shape:kind,threeD,size:500,width:1000,depth:600,sides:kind==='pentagon'?5:6,
  height:threeD?(kind==='sphere'?1000:200):0,base:0,baseMode:threeD&&!map.terrain?'sea':'terrain',angle:0,q:[0,0,0,1]}
}
function migrate(old){
 if(!Array.isArray(old.marks)||!Array.isArray(old.route)||![...old.marks,...old.route].every(valid))throw Error();
 const list=old.marks.map((p,i)=>item('pin',[p],'Метка '+(i+1)));
 if(old.route.length)list.push(item(old.route.length===1?'pin':'path',old.route,'Путь 1'));
 return list
}
function upgradeRow(r){
 if(r.kind==='polygon'){
  // Older projects used a shared percentage. Respect explicit zeroes.
  const percent=(n,fallback)=>Number.isFinite(n)&&n>=0&&n<=100?n:fallback;
  const legacy=percent(r.opacity,null);
  return {...r,fillOpacity:percent(r.fillOpacity,legacy??32),
   strokeOpacity:percent(r.strokeOpacity,r.fillOpacity==null?legacy??100:100)}
 }
 if(r.kind==='line'&&r.pts.length>2)return {...r,kind:'path',divisions:false};
 if(r.threeD&&!r.q)return {...r,q:[0,0,0,1]};
 return r
}
function checkRows(list){
 const okMeasurements=r=>r.measurements==null||Array.isArray(r.measurements)&&r.measurements.every(m=>
  m&&typeof m.typeId==='string'&&m.typeId&&Number.isFinite(m.value));
 if(!Array.isArray(list)||!list.every(r=>typeof r.name==='string'&&typeof r.folder==='string'&&typeof r.note==='string'&&
  typeof r.id==='string'&&r.id&&kindLabel(r)&&r.pts?.length&&r.pts.every(valid)&&okMeasurements(r))||new Set(list.map(r=>r.id)).size!==list.length)throw Error();
 return list
}
function decode(raw){
 const data=JSON.parse(raw);
 if(Array.isArray(data))return checkRows(data);
 if(data?.version!==3||!['layers','folders','types'].every(k=>Array.isArray(data.book[k])&&data.book[k].every(x=>x.id&&typeof x.name==='string')))throw Error();
 const {layers,folders,types}=data.book;
 for(const list of [layers,folders,types]){
  if(list.some(x=>typeof x.id!=='string')||new Set(list.map(x=>x.id)).size!==list.length)throw Error()
 }
 const sources=new Set(layers.filter(l=>!l.analysis).map(l=>l.id));
 const owners=new Map(folders.map(f=>[f.id,f.layerId]));
 if(folders.some(f=>!sources.has(f.layerId)))throw Error();
 for(const {analysis:a} of layers)if(a){
  if(!Array.isArray(a.points)||!a.points.every(p=>Array.isArray(p)&&p.length===4&&typeof p[0]==='string')||
   !a.settings||typeof a.unit!=='string')throw Error();
  IDW.plan(a.points,a.settings)
 }
 const list=checkRows(data.rows);
 if(list.some(r=>!sources.has(r.layerId)||r.folderId&&owners.get(r.folderId)!==r.layerId))throw Error();
 return list
}
function legacyProject(raw){
 const catalog=defaultBook(), ids=new Map();
 const list=raw!==null?decode(raw):localStorage.atlasDraw?migrate(JSON.parse(localStorage.atlasDraw)):[];
 const features=list.map(r=>{
  if(r.folder&&!ids.has(r.folder)){
   const f={id:uid(),layerId:'home',name:r.folder};ids.set(f.name,f.id);catalog.folders.push(f)
  }
  return {...upgradeRow(r),layerId:'home',folderId:ids.get(r.folder)||''}
 });
 return {book:catalog,rows:features}
}
function loadProject(raw){
 const list=decode(raw),catalog=JSON.parse(raw).book;
 if(!catalog)throw Error();
 rows=list.map(upgradeRow);book=catalog;snapshot=raw
}
async function loadLibrary(){
 try{
  await navigator.locks.request(libKey,()=>{
   const stored=localStorage.getItem(libKey);
   if(stored!==null)return loadProject(stored);
   const old=localStorage.getItem('geo.library.v2')??localStorage.getItem(backupKey);
   ({rows,book}=legacyProject(old));
   const source=old??localStorage.atlasDraw;
   if(source){
    const copy=libKey+'.migration';
    localStorage.setItem(copy,source);
    if(localStorage.getItem(copy)!==source)throw Error()
   }
   const text=JSON.stringify({version:3,book,rows});
   localStorage.setItem(libKey,text);
   loadProject(localStorage.getItem(libKey))
  })
 }catch{
  locked=true;
  if(!rows.length)for(const key of ['geo.library.v2',backupKey]){
   try{if(localStorage[key]){({rows,book}=legacyProject(localStorage[key]));break}}catch{}
  }
  $('storage').textContent='Только чтение';
  notify('Не удалось открыть хранилище для записи. Исходные данные сохранены. Доступен экспорт.')
 }
}
function layerOf(id){return book.layers.find(l=>l.id===id)}
function folderOf(id){return book.folders.find(f=>f.id===id)}
function typeOf(id){return book.types.find(t=>t.id===id)}
function canTarget(layerId,folderId,explain=true){
 const l=layerOf(layerId),f=folderOf(folderId);
 const ok=l&&!l.analysis&&!l.deleted&&!l.hidden&&!l.locked&&(!folderId||f&&f.layerId===l.id&&!f.deleted&&!f.hidden);
 if(!ok&&explain){notify('Выберите доступный слой и папку. Проверьте видимость и блокировку.');layersOpen(true)}
 return !!ok
}
function isVisible(r){
 const l=layerOf(r.layerId),f=folderOf(r.folderId);
 return !!l&&!l.hidden&&!l.deleted&&!r.hidden&&!r.deleted&&(!r.folderId||!!f&&!f.hidden&&!f.deleted)
}
function editable(r){return r&&isVisible(r)&&!layerOf(r.layerId).locked}
function editTarget(r){
 if(!r||r.deleted)return false;
 const l=layerOf(r.layerId),f=r.folderId?folderOf(r.folderId):null;
 return !!l&&!l.deleted&&!l.hidden&&!l.locked&&(!r.folderId||!!f&&!f.deleted&&!f.hidden)
}
function draftState(){
 return {route,mode,editTool,draftColor,draftStyle,draftShape,sizeStage,nodeIndex,draftName,draftNote,draftFavorite,draftTarget,
  pinForm:mode==='pin'?capturePinDraft():null}
}
function state(){return {rows,book,selected,editId,...draftState()}}
function restoreDraft(s){
 ({route,mode,editTool,draftColor,draftStyle,draftShape,sizeStage,nodeIndex,draftName,draftNote,draftFavorite,draftTarget}=s);
 if(typeof resetPinFields==='function')resetPinFields();
 refresh();
 if(mode==='pin'&&s.pinForm)restorePinDraft(s.pinForm)
}

// Each window holds only its own backup lock. Project writes still use libKey.
const draftPrefix='geo.draft.v1.';
let draftKey='',draftTimer=0,draftFailed=false;
function draftFailure(){
 if(!draftFailed)notify('Не удалось сохранить копию черновика. Не закрывайте окно до сохранения объекта.');
 draftFailed=true
}
function flushDraft(){
 clearTimeout(draftTimer);draftTimer=0;
 if(!draftKey||locked)return;
 try{
  if(mode&&hasDraftContent())localStorage.setItem(draftKey,JSON.stringify(draftState()));
  else localStorage.removeItem(draftKey);
  draftFailed=false
 }catch{draftFailure()}
}
function scheduleDraft(){
 if(!draftKey||draftTimer||!mode||locked)return;
 draftTimer=setTimeout(flushDraft,750)
}
async function startDraftRecovery(){
 if(locked||draftKey)return;
 const key=draftPrefix+uid();
 await navigator.locks.request(key,async()=>{
  draftKey=key;
  for(const old of Object.keys(localStorage).filter(k=>k.startsWith(draftPrefix)&&k!==key)){
   if(mode||editId||writing)break;
   await navigator.locks.request(old,{ifAvailable:true},lock=>{
    if(!lock||mode||editId||writing)return;
    const raw=localStorage.getItem(old);
    if(!raw)return;
    let s;
    try{s=parseDraftBackup(raw)}
    catch{notify('Не удалось прочитать черновик. Исходная копия сохранена.');return}
    if(!confirm('Восстановить незавершённый черновик? Библиотека при этом не изменится.')){
     if(confirm('Удалить эту резервную копию черновика? Отмена сохранит её до следующего запуска.'))localStorage.removeItem(old);
     return
    }
    selected='';showObjects();restoreDraft(s);
    flushDraft();
    if(!draftFailed)localStorage.removeItem(old)
   })
  }
  if(mode&&!draftFailed)scheduleDraft();
  // Closing or losing the document releases the lock, including after a crash.
  await new Promise(resolve=>window.addEventListener('pagehide',()=>{
   flushDraft();draftKey='';resolve()
  },{once:true}))
 })
}
function remember(stack,s){
 // Immutable row/vertex arrays are shared. Cap the conservative retained-size estimate as well as depth.
 s.cost=JSON.stringify([s.rows,s.book,s.route]).length*2;
 stack.push(s);
 let total=0;
 for(let i=stack.length-1;i>=0;i--){
  total+=stack[i].cost;
  if(i<stack.length-80||total>33554432){stack.splice(0,i+1);break}
 }
}
function pushUndo(){remember(undoStack,state());redoStack.length=0}
function refresh(){
 if(editId&&!editTarget(rows.find(r=>r.id===editId)))editId=null;
 for(const id of checkedRows)if(!rows.some(r=>r.id===id&&!r.deleted))checkedRows.delete(id);
 renderLibrary();renderUserLayers();syncEditUI();draw();window.syncLayersUI?.()
}
async function commit(next,keepUndo=false,paint=true,catalog=book){
 if(locked||writing){notify(locked?'Хранилище доступно только для чтения':'Дождитесь сохранения');return false}
 const expected=snapshot;
 writing=true;
 try{
  const ok=await navigator.locks.request(libKey,()=>{
   if(localStorage.getItem(libKey)!==expected||snapshot!==expected){
    notify('Данные изменились в другом окне. Повторите правку.');return false
   }
   const text=JSON.stringify({version:3,book:catalog,rows:next});
   if(text===snapshot)return keepUndo;
   localStorage.setItem(libKey,text);
   if(!keepUndo)pushUndo();
   snapshot=text;rows=next;book=catalog;$('storage').textContent='Сохранено';
   return true
  });
  if(!ok)return false
 }catch{
  $('storage').textContent='Не сохранено';
  notify('Ошибка записи в хранилище. Прежние данные сохранены.');return false
 }finally{writing=false}
 if(paint)refresh();
 logEvent('info','library','Изменения библиотеки сохранены',{objects:next.length});
 return true
}
async function replay(from,to){
 const s=from.at(-1);if(!s||writing||vertexDrag||preview&&(!draftShape||GeoScene.dragging()))return false;
 preview=null;
 const current=state();
 if((s.rows!==rows||s.book!==book)&&!await commit(s.rows,true,false,s.book))return true;
 from.pop();remember(to,current);
 ({selected,editId}=s);
 restoreDraft(s);
 if(!mode&&draftKey)flushDraft();
 const msg=from===undoStack?'Действие отменено':'Действие повторено';
 logEvent('info','library',msg);notify(msg);return true
}
function undoLast(){return replay(undoStack,redoStack)}
function redoLast(){return replay(redoStack,undoStack)}
window.addEventListener('storage',e=>{
 if(e.key!==libKey&&e.key!==null)return;
 try{
  const raw=localStorage.getItem(libKey);
  if(raw===snapshot)return;
  const copy=editId?pendingEditCopy():null;
  loadProject(raw);
  undoStack.length=redoStack.length=0;
  // Never reuse an edit session bound to the old rows. A new draft is independent.
  editId=null;
  if(!mode){
   preview=vertexDrag=null;
   if(copy){
    selected='';restoreDraft(copy);
    notify('Объект изменён в другом окне. Сохраните локальные правки как копию или отмените построение.');
    return
   }
   if(typeof resetPinFields==='function')resetPinFields()
  }
  refresh();
  notify(mode&&!canTarget(draftTarget.layerId,draftTarget.folderId,false)
   ?'Черновик сохранён в редакторе. Выберите доступный слой для копии или отмените построение.'
   :'Изменения из другого окна загружены. История сброшена.')
 }catch{locked=true;notify('Не удалось прочитать изменения. Запись отключена.')}
});
async function patch(r,fields){
 if(!r||!rows.includes(r)||layerOf(r.layerId)?.locked){notify('Объект заблокирован или изменился');return false}
 return commit(rows.map(x=>x===r?{...x,...fields}:x))
}
