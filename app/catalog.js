'use strict';
function changeBook(fields){return commit(rows,false,true,{...book,...fields})}
function replaceRecord(list,id,fields){return list.map(x=>x.id===id?{...x,...fields}:x)}
function changeLayer(id,fields){return changeBook({layers:replaceRecord(book.layers,id,fields)})}
function reorderLayer(id,index){
 const layers=book.layers.slice(),i=layers.findIndex(l=>l.id===id);
 if(i<0||index<0||index>=layers.length)return;
 layers.splice(index,0,...layers.splice(i,1));return changeBook({layers})
}
function newLayer(name){
 if(!name?.trim())return;
 const layer={id:uid(),name:name.trim()};
 return changeBook({layers:[layer,...book.layers],activeLayer:layer.id,activeFolder:''})
}
function newFolder(layerId,name){
 if(!name?.trim()||!canTarget(layerId,''))return;
 const f={id:uid(),layerId,name:name.trim()};
 if(book.folders.some(x=>x.layerId===layerId&&!x.deleted&&x.name===f.name))return notify('Такая папка уже есть в этом слое');
 return changeBook({folders:[...book.folders,f],activeLayer:layerId,activeFolder:f.id})
}
function changeFolder(f,fields){
 if(layerOf(f.layerId).locked)return notify('Слой заблокирован');
 if(fields.name&&book.folders.some(x=>x!==f&&x.layerId===f.layerId&&!x.deleted&&x.name===fields.name))return notify('Такая папка уже есть');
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
  if(folders.some(f=>!f.deleted&&f.layerId===layerId&&f.name===create)){notify('Выберите существующую папку');return false}
  folderId=uid();folders=[...folders,{id:folderId,name:create,layerId}]
 }
 const folder=create||folderOf(folderId)?.name||'';
 const ok=await commit(rows.map(r=>picked.has(r)?{...r,folder,folderId,layerId}:r),false,false,
  {...book,folders,activeLayer:layerId,activeFolder:folderId});
 if(ok){checkedRows.clear();refresh()}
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
 const create=actionList([['Пустой слой',()=>newLayer(prompt('Название слоя'))],['Импорт файла…',()=>Exchange.open()],['Таблица координат…',()=>Exchange.open(true)]]);
 create.options[0].textContent='+ Слой';create.id='addLayer';
 const title=document.createElement('div');title.className='catalogTitle';title.append('Мои слои',create);box.append(title);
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
 const batch=$('batch');batch.hidden=bin||!checkedRows.size;
 if(!batch.hidden){
  const move=document.createElement('select');move.setAttribute('aria-label','Перенести в папку');
  move.add(new Option('Перенести…',''));
  const destinations=[];
  for(const l of live.filter(l=>!l.analysis))for(const f of [null,...book.folders.filter(f=>f.layerId===l.id&&!f.deleted)]){
   destinations.push([f?.id||'',l.id]);move.add(new Option(l.name+' / '+(f?.name||'Без папки'),destinations.length))
  }
  move.onchange=()=>{if(move.value)moveRows(selection(),...destinations[Number(move.value)-1])};
  batch.replaceChildren(String(checkedRows.size),move,actionList([
   ['Собрать выделенные в папку',()=>{const name=prompt('Название новой папки в активном слое')?.trim();if(name)moveRows(selection(),'',book.activeLayer,name)}],
   ['Экспорт выделения',()=>exportRows(selection())],['Снять выделение',()=>{checkedRows.clear();refresh()}]
  ]))
 }
}
