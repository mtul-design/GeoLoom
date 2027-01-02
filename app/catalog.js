'use strict';
async function changeBook(fields){
 if(!mode||!Object.hasOwn(fields,'activeLayer'))return commit(rows,false,true,{...book,...fields});
 const {activeLayer:layerId,activeFolder:folderId=''}=fields;
 if(!canTarget(layerId,folderId,false)&&!fields.layers&&!fields.folders)return false;
 if(layerId===book.activeLayer&&folderId===book.activeFolder&&Object.keys(fields).every(k=>k==='activeLayer'||k==='activeFolder')){
  if(layerId===draftTarget.layerId&&folderId===draftTarget.folderId)return true;
  pushUndo()
 }else if(!await commit(rows,false,false,{...book,...fields}))return false;
 draftTarget={layerId,folderId};refresh();return true
}
function replaceRecord(list,id,fields){return list.map(x=>x.id===id?{...x,...fields}:x)}
const liveLayerName=(name,except)=>{const n=String(name??'').trim().toLowerCase();return !n||book.layers.some(l=>l!==except&&!l.deleted&&l.name.trim().toLowerCase()===n)}
const liveFolderName=(layerId,name,except)=>{const n=String(name??'').trim().toLowerCase();return !n||book.folders.some(f=>f!==except&&!f.deleted&&f.layerId===layerId&&f.name.trim().toLowerCase()===n)}
function changeLayer(id,fields){
 const l=layerOf(id);if(!l)return false;
 if('name' in fields){
  const name=String(fields.name??'').trim();
  if(!name){notify('Введите название слоя');return false}
  if(liveLayerName(name,l)){notify('Слой с таким названием уже есть');return false}
  fields={...fields,name};
 }
 return changeBook({layers:replaceRecord(book.layers,id,fields)})
}
function reorderLayer(id,index){
 const layers=book.layers.slice(),i=layers.findIndex(l=>l.id===id);
 if(i<0||index<0||index>=layers.length)return false;
 layers.splice(index,0,...layers.splice(i,1));return changeBook({layers})
}
function newLayer(name){
 const n=String(name??'').trim();if(!n)return false;
 if(liveLayerName(n)){notify('Слой с таким названием уже есть');return false}
 const layer={id:uid(),name:n};
 return changeBook({layers:[layer,...book.layers],activeLayer:layer.id,activeFolder:''})
}
function newFolder(layerId,name){
 const n=String(name??'').trim();if(!n||!canTarget(layerId,''))return false;
 const f={id:uid(),layerId,name:n};
 if(book.folders.some(x=>x.layerId===layerId&&!x.deleted&&x.name.trim().toLowerCase()===n.toLowerCase())){notify('Такая папка уже есть в этом слое');return false}
 return changeBook({folders:[...book.folders,f],activeLayer:layerId,activeFolder:f.id})
}
function changeFolder(f,fields){
 const layer=f&&layerOf(f.layerId);if(!f||!layer||layer.deleted)return false;
 if(layer.locked){notify('Слой заблокирован');return false}
 if('name' in fields){
  const name=String(fields.name??'').trim();
  if(!name){notify('Введите название папки');return false}
  if(liveFolderName(f.layerId,name,f)){notify('Такая папка уже есть');return false}
  fields={...fields,name};
 }
 return commit(fields.name?rows.map(r=>r.folderId===f.id?{...r,folder:fields.name}:r):rows,false,true,
  {...book,folders:replaceRecord(book.folders,f.id,fields)})
}
function selection(){return rows.filter(r=>!r.deleted&&checkedRows.has(r.id))}
async function moveRows(list,folderId,layerId,create=''){
 if(!canTarget(layerId,folderId))return false;
 const picked=new Set(list.filter(r=>!r.deleted));
 if([...picked].some(r=>layerOf(r.layerId).locked)){notify('Среди выбранных есть заблокированные объекты');return false}
 let folders=book.folders;
 if(create){
  const name=String(create).trim();
  if(!name)return false;
  if(folders.some(f=>!f.deleted&&f.layerId===layerId&&f.name.trim().toLowerCase()===name.toLowerCase())){notify('Выберите существующую папку');return false}
  folderId=uid();folders=[...folders,{id:folderId,name,layerId}]
 }
 const folder=create?String(create).trim():(folderOf(folderId)?.name||'');
 const ok=await commit(rows.map(r=>picked.has(r)?{...r,folder,folderId,layerId}:r),false,false,
  {...book,folders,activeLayer:layerId,activeFolder:folderId});
 if(ok){checkedRows.clear();refresh()}
 return ok
}
async function moveFolderToLayer(folderId,layerId){
 const f=folderOf(folderId),from=f&&layerOf(f.layerId),to=layerOf(layerId);
 if(!f||f.deleted||!from||from.deleted||from.analysis||!to||to.deleted||to.analysis||from===to)return false;
 if(from.locked||to.locked||to.hidden||f.locked){notify('Слой или папка недоступны: проверьте видимость и блокировку');return false}
 if(book.folders.some(x=>x!==f&&!x.deleted&&x.layerId===to.id&&x.name.trim().toLowerCase()===f.name.trim().toLowerCase())){notify('В этом слое уже есть папка с таким названием');return false}
 const active=book.activeLayer===from.id&&book.activeFolder===f.id?{activeLayer:to.id,activeFolder:f.id}:{};
 const ok=await commit(rows.map(r=>r.folderId===f.id?{...r,layerId:to.id}:r),false,true,
  {...book,...active,folders:replaceRecord(book.folders,f.id,{layerId:to.id})});
 if(ok)notify(`Папка «${f.name}» перенесена в слой «${to.name}»`);
 return ok
}
async function convertFolderToLayer(folderId){
 const f=folderOf(folderId);if(!f||f.deleted)return false;
 const from=layerOf(f.layerId);
 if(!from||from.deleted||from.analysis)return notify('Папка не найдена');
 if(from.locked){notify('Слой заблокирован — сначала снимите замок');return false}
 if(liveLayerName(f.name)){notify(`Слой «${f.name}» уже есть — переименуйте папку`);return false}
 const layer={id:uid(),name:f.name.trim(),hidden:!!(f.hidden||from.hidden),fromFolderLayer:from.id};
 const moved=rows.filter(r=>r.folderId===f.id&&!r.deleted).length;
 const layers=book.layers.slice(),idx=layers.indexOf(from);
 layers.splice(idx+1,0,layer);
 const active=book.activeLayer===from.id&&book.activeFolder===f.id?{activeLayer:layer.id,activeFolder:''}:{};
 const ok=await commit(rows.map(r=>r.folderId===f.id?{...r,layerId:layer.id,folderId:'',folder:''}:r),false,true,
  {...book,...active,layers,folders:book.folders.filter(x=>x!==f)});
 if(ok)notify(`Папка «${f.name}» превращена в слой${moved?` · объектов: ${moved}`:''}`);
 return ok
}
async function convertLayerToFolder(layerId,targetLayerId){
 const src=layerOf(layerId),dst=layerOf(targetLayerId);
 if(!src||src.deleted||src.analysis)return notify('Этот слой нельзя превратить в папку');
 if(!dst||dst.deleted||dst.analysis||src===dst)return notify('Выберите доступный слой для папки');
 if(src.locked||dst.locked||dst.hidden){notify('Слой недоступен: проверьте видимость и блокировку');return false}
 if(book.layers.filter(l=>!l.deleted&&!l.analysis).length<2){notify('Нельзя превратить единственный слой в папку');return false}
 if(book.folders.some(f=>!f.deleted&&f.layerId===dst.id&&f.name.trim().toLowerCase()===src.name.trim().toLowerCase())){notify(`В слое «${dst.name}» уже есть папка «${src.name}»`);return false}
 const folder={id:uid(),layerId:dst.id,name:src.name.trim(),hidden:!!src.hidden};
 const oldFolders=new Set(book.folders.filter(f=>f.layerId===src.id).map(f=>f.id));
 const moved=rows.filter(r=>r.layerId===src.id&&!r.deleted).length;
 const nextRows=rows.map(r=>{
  let trashedBy=r.trashedBy;
  if(trashedBy&&(trashedBy===src.id||oldFolders.has(trashedBy)))trashedBy=null;
  const hit=r.layerId===src.id;
  if(!hit&&trashedBy===r.trashedBy)return r;
  const next={...r};
  if(hit){next.layerId=dst.id;next.folderId=folder.id;next.folder=folder.name}
  if(trashedBy===null)delete next.trashedBy;else next.trashedBy=trashedBy;
  return next;
 });
 const active=book.activeLayer===src.id?{activeLayer:dst.id,activeFolder:folder.id}:{};
 const ok=await commit(nextRows,false,true,{
  ...book,...active,
  layers:book.layers.filter(l=>l!==src),
  folders:[...book.folders.filter(f=>f.layerId!==src.id),folder]
 });
 if(ok)notify(`Слой «${src.name}» превращён в папку в слое «${dst.name}»${moved?` · объектов: ${moved}`:''}`);
 return ok
}
async function detachFolder(folderId){
 const f=folderOf(folderId);if(!f||f.deleted)return false;
 const layer=layerOf(f.layerId);if(!layer||layer.deleted||layer.analysis)return false;
 if(layer.locked){notify('Слой заблокирован — сначала снимите замок');return false}
 const active=book.activeFolder===folderId?{activeFolder:''}:{};
 const ok=await commit(rows.map(r=>r.folderId===folderId?{...r,folder:'',folderId:''}:r),false,true,
  {...book,...active,folders:replaceRecord(book.folders,folderId,{deleted:true})});
 if(ok)notify(`Папка «${f.name}» удалена · объекты остались в «Без папки»`);
 return ok
}
async function trashLayer(l){
 if(!l||l.deleted)return false;
 if(l.locked){notify('Сначала разблокируйте слой');return false}
 if(!l.analysis&&book.layers.filter(x=>!x.deleted&&!x.analysis).length<2){notify('Нельзя удалить единственный слой');return false}
 const ids=new Set(rows.filter(r=>!r.deleted&&r.layerId===l.id).map(r=>r.id));
 let active={};
 if(book.activeLayer===l.id){
  const next=book.layers.find(x=>!x.deleted&&!x.analysis&&x.id!==l.id);
  if(next)active={activeLayer:next.id,activeFolder:''};
 }
 const ok=await commit(rows.map(r=>ids.has(r.id)?{...r,deleted:true,trashedBy:l.id}:r),false,true,
  {...book,...active,layers:replaceRecord(book.layers,l.id,{deleted:true})});
 if(ok)notify(ids.size?`Слой «${l.name}» удалён · объектов в корзине: ${ids.size}`:`Слой «${l.name}» удалён`);
 return ok
}
function trashGroup(g,folder=false){
 if(g.locked||folder&&layerOf(g.layerId).locked)return notify('Сначала разблокируйте слой');
 const matches=r=>folder?r.folderId===g.id:r.layerId===g.id;
 const count=rows.filter(r=>!r.deleted&&matches(r)).length;
 const deps=book.layers.filter(l=>!l.deleted&&l.analysis&&matches(l.analysis)).length;
 const msg='«'+g.name+'» · объектов '+count+' · результатов анализа '+deps;
 let detach=false;
 if(folder&&count){
  const choice=prompt(msg+'\n1 — оставить объекты в слое без папки\n2 — в корзину с содержимым','1');
  if(!['1','2'].includes(choice))return;
  detach=choice==='1'
 }else if(!confirm(msg+'\nПереместить в корзину?'))return;
 const key=folder?'folders':'layers';
 return commit(rows.map(r=>!matches(r)||r.deleted?r:detach?{...r,folder:'',folderId:''}:{...r,deleted:true,trashedBy:g.id}),
  false,true,{...book,[key]:replaceRecord(book[key],g.id,{deleted:true})})
}
function restoreGroup(id){
 const folder=folderOf(id),layer=layerOf(folder?.layerId||id);
 if(layer?.locked||folder&&layer?.deleted)return notify('Сначала восстановите и разблокируйте слой');
 const key=folder?'folders':'layers';
 return commit(rows.map(r=>r.trashedBy===id?{...r,deleted:false,trashedBy:null}:r),false,true,
  {...book,[key]:replaceRecord(book[key],id,{deleted:false})})
}
function zoomRows(list){
 const b=new maplibregl.LngLatBounds();
 for(const r of list)for(const p of areaRow(r)?Geo.ring(r):r.pts)b.extend(p);
 if(b.isEmpty())return notify('Нет объектов');
 layersOpen(false);map.fitBounds(b,{padding:70,maxZoom:16})
}
function control(text,fn,label=text){
 const b=document.createElement('button');b.type='button';b.textContent=text;b.title=label;b.setAttribute('aria-label',label);b.onclick=fn;return b
}
function actionList(actions){
 const select=document.createElement('select');select.setAttribute('aria-label','Действия');
 select.add(new Option('•••',''));
 for(const [text,fn] of actions)if(fn)select.add(new Option(text,text));
 select.onchange=()=>{const fn=actions.find(([label])=>label===select.value)?.[1];select.selectedIndex=0;fn?.()};
 return select
}
function renderUserLayers(){
 const box=$('myLayers');box.replaceChildren();
 const trash=$('groupTrash');trash.replaceChildren();
 if(bin)for(const g of [...book.layers,...book.folders].filter(g=>g.deleted)){
  trash.append(control('↶ '+g.name,()=>restoreGroup(g.id),'Восстановить '+g.name))
 }
 const create=actionList([['Пустой слой',()=>newLayer(prompt('Название слоя'))],['Таблица координат…',()=>Exchange.open(true)]]);
 create.options[0].textContent='+ Создать';create.id='addLayer';
 create.setAttribute('aria-label','Создать слой или таблицу координат');
 const importFile=control('Импорт',()=>Exchange.open(),'Импорт данных');
 importFile.className='layer-import';
 const title=document.createElement('div');title.className='catalogTitle';title.append('Мои слои',importFile,create);box.append(title);
 window.LayersUI?.renderMeteoRow();
 const count=new Map();
 for(const r of rows)if(!r.deleted){
  for(const key of [r.layerId,r.folderId||r.layerId+'-none'])count.set(key,(count.get(key)||0)+1)
 }
 function row(g,active,n,choose,hide,actions,sub=false){
  const line=document.createElement('div');line.className='catalogRow'+(sub?' sub':'')+(active?' active':'');
  if(hide)line.append(action(g.hidden?'hidden':'eye',g.hidden?'Показать':'Скрыть',hide));
  const b=control((active?'● ':'')+g.name,choose);b.className='destination';line.append(b);
  if(g.locked)line.append(icon('lock'));
  if(n!==null)line.append(String(n||0));
  line.append(actionList(actions));box.append(line);return line
 }
 const select=(l,f='')=>{if(canTarget(l.id,f))changeBook({activeLayer:l.id,activeFolder:f})};
 const live=book.layers.filter(l=>!l.deleted);
 const ranks=window.LayersUI ? LayerStack.numbers(LayersUI.stackLayers()) : new Map();
 for(const [i,l] of live.entries()){
  const source=()=>rows.filter(r=>!r.deleted&&r.layerId===l.id);
  const rename=(g,fn)=>{const name=prompt('Новое имя',g.name)?.trim();if(name)fn(name)};
  const result=l.analysis;
  const zoom=()=>zoomRows(result?[{pts:result.points.map(([,x,y])=>[x,y])}]:source());
  function exportLayer(){
   if(!result)return exportRows(source());
   if(!Analysis.ready(l))return notify('Результат ещё не готов. Дождитесь расчёта или обновите слой.');
   const lines=Analysis.lines(l);
   if(!lines.length)return notify('В этом результате нет изолиний для экспорта.');
   exportRows(lines)
  }
  const line=row(l,l.id===book.activeLayer,result?null:count.get(l.id),result?zoom:()=>select(l),
   ()=>changeLayer(l.id,{hidden:!l.hidden}),[
    ['Создать папку',!result&&(()=>newFolder(l.id,prompt('Название папки')))],
    ['Переименовать',!l.locked&&(()=>rename(l,name=>changeLayer(l.id,{name})))],
    [l.locked?'Разблокировать':'Заблокировать',()=>changeLayer(l.id,{locked:!l.locked})],
    ['Выше',i>0&&(()=>reorderLayer(l.id,book.layers.indexOf(live[i-1])))],
    ['Ниже',i<live.length-1&&(()=>reorderLayer(l.id,book.layers.indexOf(live[i+1])))],
    ['Приблизить',zoom],
    ['Экспорт',exportLayer],
    ['В корзину',()=>trashGroup(l)]
   ]);
  const badge=document.createElement('span');
  badge.dataset.userRank='user:'+l.id;
  badge.title='Приоритет слоя';
  badge.textContent=ranks.get(badge.dataset.userRank)??'—';
  line.prepend(badge);
  line.draggable=true;line.ondragstart=e=>e.dataTransfer.setData('application/x-geoloom-layer',l.id);
  line.ondragover=e=>e.preventDefault();
  line.ondrop=e=>{e.preventDefault();reorderLayer(e.dataTransfer.getData('application/x-geoloom-layer'),book.layers.indexOf(l))};
  if(result){
   const b=control((Analysis.status(l)||'Результат')+' · Обновить',()=>Analysis.open(result.folderId,[],l.id));
   b.disabled=!!l.locked;box.append(b);continue
  }
  for(const f of book.folders.filter(f=>!f.deleted&&f.layerId===l.id)){
   const members=()=>source().filter(r=>r.folderId===f.id);
   row(f,l.id===book.activeLayer&&f.id===book.activeFolder,count.get(f.id),()=>select(l,f.id),()=>changeFolder(f,{hidden:!f.hidden}),[
    ['Построить поверхность',()=>Analysis.open(f.id,selection())],
    [f.labels?'Скрыть подписи':'Подписи измерений',()=>changeFolder(f,{labels:!f.labels})],
    ['Переименовать',()=>rename(f,name=>changeFolder(f,{name}))],
    ['Перенести выделенные сюда',checkedRows.size&&(()=>moveRows(selection(),f.id,l.id))],
    ['Экспорт',()=>exportRows(members())],['Удалить папку',()=>trashGroup(f,true)]
   ],true)
  }
  row({name:'Без папки'},l.id===book.activeLayer&&!book.activeFolder,count.get(l.id+'-none'),()=>select(l),null,[
   ['Перенести выделенные сюда',checkedRows.size&&(()=>moveRows(selection(),'',l.id))],
   ['Экспорт',()=>exportRows(source().filter(r=>!r.folderId))]
  ],true)
 }
}
