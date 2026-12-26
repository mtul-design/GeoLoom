'use strict';
const SHAPE_MODES={};
for(const kind of Object.keys(SHAPES))SHAPE_MODES[kind]=[kind,false];
for(const kind of Object.keys(BODIES))SHAPE_MODES[kind+'3d']=[kind,true];
const vertexMode=kind=>['line','path','polygon'].includes(kind);

function currentDraft(){
 if(!mode)return null;
 if(draftShape)return {...draftShape,layerId:book.activeLayer,folderId:book.activeFolder,folder:folderOf(book.activeFolder)?.name||''};
 const [kind,threeD]=SHAPE_MODES[mode]||[mode,false];
 return {id:'draft',kind,threeD,cube:mode==='square3d',pts:route,color:draftColor,opacity:100,...draftStyle,
  layerId:book.activeLayer,folderId:book.activeFolder,folder:folderOf(book.activeFolder)?.name||''}
}
function activeObject(){return currentDraft()||rows.find(r=>r.id===editId)}
function nextName(kind,threeD=false){
 const prefix=kindLabel({kind,threeD,cube:kind==='square'&&threeD})+' ',used=new Set(rows.map(r=>r.name));
 let i=1;while(used.has(prefix+i))i++;return prefix+i
}
function showObjects(){if(!$('mine').checked){$('mine').checked=true;applyLayers()}}
function resetEditor(){
 preview=draftShape=editId=null;mode=sizeStage='';route=[];draftStyle={};nodeIndex=-1;editTool='vertices'
}
function choose(next){
 if(writing)return false;
 if(next&&!canTarget(book.activeLayer,book.activeFolder))return false;
 if(route.length||draftShape){
  if(next&&!confirm('Отменить текущее построение?'))return false;
  pushUndo()
 }
 resetEditor();mode=next;selected='';
 if(mode){showObjects();draftColor=nextColor();toggleLibrary(false);layersOpen(false);map.getCanvas().focus()}
 Palette.close();syncEditUI();draw();return true
}
function startShapeEdit(r){
 if(!r)return notify('Выберите объект на карте или в библиотеке');
 if(!editable(r))return notify('Сначала покажите объект и разблокируйте слой');
 if(!choose(''))return;
 showObjects();editId=selected=r.id;editTool=vertexMode(r.kind)?'vertices':'move';
 toggleLibrary(false);layersOpen(false);refresh()
}
function stopShapeEdit(){resetEditor();refresh()}
function createPin(pos){
 if(mode!=='pin'&&!choose('pin'))return;
 editor({...item('pin',pos?[pos]:[],nextName('pin')),...draftStyle})
}
function previewObject(r){
 preview=r;
 if(!r||areaRow(r))syncEditUI();
 draw()
}
async function applyObject(r){
 preview=null;
 try{
  if(r.id==='draft'){
   if(!mode)return false;
   if(draftShape){
    validateObject(r);pushUndo();draftShape=r;sizeStage='confirm'
   }else{
    pushUndo();route=r.pts;draftStyle=Object.fromEntries(['color','opacity','stroke','strokeOpacity','divisions','baseMode','base'].filter(k=>r[k]!==undefined).map(k=>[k,r[k]]))
   }
   refresh();return true
  }
  validateObject(r);
  const old=rows.find(x=>x.id===r.id);
  if(!editable(old)||editId!==r.id)return false;
  if(areaRow(r)&&!GeoScene.ready(r))throw Error('Нет высот рельефа. Предварительный вид');
  return await patch(old,r)
 }catch(err){notify(err.message);return false}
 finally{syncEditUI();draw()}
}
async function completeDraft(r){
 if(writing||!r||!canTarget(r.layerId,r.folderId))return false;
 try{
  validateObject(r);
  if(areaRow(r)&&!GeoScene.ready(r))throw Error('Предварительный вид. Дождитесь высот рельефа')
 }catch(err){notify(err.message);return false}
 const created={...item(r.kind,r.pts,nextName(r.kind,r.threeD)),...r,id:uid()};
 if(!await commit([created,...rows],false,false))return false;
 resetEditor();selected=created.id;editId=created.id;
 editTool=vertexMode(created.kind)?'vertices':'move';
 refresh();return true
}
function addVertex(pos){
 if(!vertexMode(mode)&&!choose('path'))return;
 if(writing||!canTarget(book.activeLayer,book.activeFolder))return;
 if(route.length&&meters(route.at(-1),pos)<1e-6)return;
 const pts=[...route,pos];
 if(mode==='line'&&pts.length===2)return completeDraft({...currentDraft(),pts});
 pushUndo();route=pts;syncEditUI();draw()
}
function stepShape(pos){
 if(!draftShape){
  const [kind,body]=SHAPE_MODES[mode];
  pushUndo();
  draftShape={...makeShape(kind,body,pos),...currentDraft(),pts:[pos]};
  if(draftShape.cube)draftShape.height=draftShape.size*Math.SQRT2;
  sizeStage='radius';editTool='size';syncEditUI();draw();return
 }
 const next=sizedAt(pos);
 if(sizeStage==='radius'&&draftShape.threeD&&!draftShape.cube){
  pushUndo();draftShape=next;sizeStage='height';preview=null;syncEditUI();draw()
 }else completeDraft(next)
}
function sizedAt(pos){
 const r=draftShape,d=meters(pos,r.pts[0]);
 if(sizeStage==='height')return {...r,height:d};
 if(sizeStage!=='radius')return r;
 if(['rectangle','ellipse'].includes(r.kind)){
  const [x,y]=r.pts[0];return {...r,width:2*meters([x,y],[pos[0],y]),depth:2*meters([x,y],[x,pos[1]])}
 }
 return {...r,size:d,height:r.cube?d*Math.SQRT2:r.height}
}
function measureText(r){
 if(vertexMode(r.kind)){
  const polygon=r.kind==='polygon'&&r.pts.length>2;
  return kindLabel(r)+' · '+r.pts.length+' т. · '+distance(polygon?[...r.pts,r.pts[0]]:r.pts)+(polygon?' · '+Math.round(Geo.area(r.pts)).toLocaleString('ru')+' м²':'')
 }
 return kindLabel(r)
}
function field(name,value,fn,opts={}){
 const label=document.createElement('label'),input=document.createElement('input');
 label.append(name,input);input.inputMode='decimal';input.value=Number(value.toPrecision(11));input.id=opts.id||'';
 input.onchange=()=>{
  try{const n=decimal(input.value);if(opts.positive&&n<=0)throw Error('Размер должен быть положительным');fn(n)}
  catch(e){input.value=value;notify(e.message)}
 };
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();input.blur()}};
 return label
}
function editDimensions(r,box){
 function dim(label,k,value=r[k],factor=1){
  const action=n=>{
   let next={...r,[k]:n*factor};
   if(r.lockRatio&&['width','depth'].includes(k)){
    const other=k==='width'?'depth':'width';next[other]=r[other]*next[k]/r[k]
   }
   if(r.cube)next.height=next.size*Math.SQRT2;
   if(r.threeD&&editId)next.base+=Geo.pivot(r)-Geo.pivot(next);
   applyObject(next)
  };
  box.append(field(label,value,action,{positive:true,id:'dim'+label.split(',')[0]}))
 }
 if(r.kind==='polygon'){
  const [w,d]=Geo.bounds(r);
  box.append(field('X, м',w,n=>applyObject(Geo.scale(r,n,d))),field('Y, м',d,n=>applyObject(Geo.scale(r,w,n))));return
 }
 if(['ellipse','rectangle'].includes(r.kind)){
  dim('Ширина X, м','width');dim('Глубина Y, м','depth');
  const lock=control('Пропорции',()=>applyObject({...r,lockRatio:!r.lockRatio}));lock.classList.toggle('on',!!r.lockRatio);box.append(lock)
 }else if(r.kind==='square')dim('Сторона, м','size',r.size*Math.SQRT2,1/Math.SQRT2);
 else{
  dim('Радиус, м','size');
  if(r.kind==='circle')dim('Диаметр, м','size',r.size*2,.5);
  if(r.kind==='ngon')dim('Стороны','sides')
 }
 if(r.threeD&&!r.cube)dim('Высота тела, м','height')
}
function editHeight(r,box){
 const select=document.createElement('select');select.setAttribute('aria-label','Отсчёт высоты');
 select.add(new Option('От рельефа','terrain'));select.add(new Option('От уровня моря','sea'));select.value=r.baseMode||'terrain';
 select.onchange=()=>{
  const ground=GeoScene.elevation(Geo.center(r));
  if(ground===null){select.value=r.baseMode||'terrain';notify('Нет данных высоты для смены отсчёта');return}
  applyObject({...r,baseMode:select.value,base:(r.base||0)+(select.value==='sea'?ground:-ground)})
 };
 box.append(select,field(r.baseMode==='sea'?'Отметка, м':'Смещение, м',r.base||0,base=>applyObject({...r,base}),{id:'barBase'}))
}
function editTransform(r,box){
 const turn=editTool==='rotate';
 const axes=r.threeD?['X','Y','Z']:turn?['Z']:['X','Y'];
 for(const axis of axes)box.append(field(axis+(turn?' °':' м'),0,n=>{
  if(n)applyObject(turn?Geo.rotate(r,axis,n):Geo.move(r,axis,n))
 },{id:'axis'+axis}));
 if(turn){
  box.append(control('Сбросить поворот',()=>applyObject(Geo.reset(r))));
  if(!r.threeD)box.append('Угол '+Number((r.angle||0).toFixed(3))+'°')
 }
}
function syncEditUI(){
 $('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length;
 const r=preview?.id===activeObject()?.id&&preview||activeObject();
 const bar=$('editorBar');bar.hidden=!r;
 for(const id of ['pin','ruler','shapes','shapeEdit'])$(id).classList.toggle('on',id==='shapeEdit'?!!editId:id==='shapes'?!!mode:mode===(id==='ruler'?'line':id));
 map.getCanvas().style.cursor=mode?'crosshair':'';
 if(!r)return;
 $('metric').textContent=measureText(r);
 const modes=$('editModes'),fields=$('editFields'),more=$('editMore');
 modes.replaceChildren();fields.replaceChildren();more.replaceChildren();
 const canEdit=!!editId||!!draftShape;
 for(const [key,text,ok] of [['vertices','Вершины',vertexMode(r.kind)],['move','Переместить',canEdit],['rotate','Повернуть',canEdit&&r.kind!=='pin'],['size','Размер',areaRow(r)&&canEdit]]){
  if(!ok)continue;
  const b=control(text,()=>{preview=null;editTool=key;nodeIndex=-1;if(draftShape)sizeStage='confirm';syncEditUI();draw()});
  b.dataset.tool=key;b.classList.toggle('on',editTool===key);modes.append(b)
 }
 const pin=mode==='pin';
 $('byCoords').hidden=!pin;$('finish').hidden=pin;
 $('finish').disabled=!!mode&&(vertexMode(mode)?route.length<(mode==='polygon'?3:2):!draftShape);
 $('barColor').firstElementChild.style.background=rowColor(r);
 if(canEdit){
  if(editTool==='size')editDimensions(r,fields);
  if(['move','rotate'].includes(editTool))editTransform(r,fields);
  if(areaRow(r))editHeight(r,fields)
 }
 if(r.kind==='path'||r.kind==='line')more.append(control(r.divisions===false?'Показать деления':'Скрыть деления',()=>applyObject({...r,divisions:r.divisions===false})));
 if(editId){
  more.append(control('Свойства',()=>editor(activeObject())),control('Экспорт',()=>exportRows([r])),
   control('В корзину',()=>patch(r,{deleted:true})));
  if(r.kind==='line')more.append(control('Преобразовать в путь',()=>applyObject({...r,kind:'path'})))
 }else more.append(control('Сменить назначение',()=>layersOpen(true)));
 const hints=[];
 if(mode){
  hints.push([layerOf(r.layerId)?.name,folderOf(r.folderId)?.name].filter(Boolean).join(' / '));
  hints.push(pin?'Укажите точку':mode==='line'?(route.length?'Выберите конец линии':'Выберите начало линии'):
   vertexMode(mode)?'Добавьте узел · Enter — завершить':!draftShape?'Укажите центр':sizeStage==='radius'?'Задайте размер':sizeStage==='height'?'Задайте высоту':'Подтвердите фигуру','Esc — отменить')
 }
 if(areaRow(r)&&canEdit){
  if(!GeoScene.ready(r))hints.push('Предварительно · нет данных высоты');
  else if((r.base??0)<(r.baseMode==='sea'?GeoScene.elevation(Geo.center(r))??0:0))hints.push('Возможно пересечение с рельефом')
 }
 $('editHint').textContent=hints.join(' · ')
}
function updateMetric(){syncEditUI();draw()}
$('byCoords').onclick=()=>createPin();
$('ruler').onclick=()=>choose('line');$('pin').onclick=()=>choose('pin');
$('finish').onclick=()=>mode?completeDraft(draftShape&&preview?.id==='draft'?preview:currentDraft()):stopShapeEdit();
$('undo').onclick=undoLast;$('redo').onclick=redoLast;
$('shapeEdit').onclick=()=>editId?stopShapeEdit():startShapeEdit(rows.find(r=>r.id===selected));
$('cancel').onclick=()=>choose('');
$('more').onclick=()=>{
 $('editMore').hidden=!$('editMore').hidden;$('more').setAttribute('aria-expanded',String(!$('editMore').hidden))
};
$('barColor').onclick=()=>Palette.color($('barColor'),activeObject());
map.on('mousemove',e=>{
 if(!draftShape||!['radius','height'].includes(sizeStage))return;
 const ll=surface(e.point);if(!ll)return;
 const r=sizedAt(ll.wrap().toArray());
 try{validateObject(r);previewObject(r)}catch{previewObject(null)}
});
map.on('click',e=>{
 if((e.originalEvent?.button??0)!==0||vertexDrag||writing)return;
 const ll=surface(e.point);if(!ll)return;
 const pos=ll.wrap().toArray();
 if(mode==='pin')createPin(pos);
 else if(vertexMode(mode))addVertex(pos);
 else if(SHAPE_MODES[mode])stepShape(pos);
 else{
  const layers=[...drawingLayers.values()].flat();
  const id=GeoScene.hit(e.point)||map.queryRenderedFeatures(e.point,{layers}).find(f=>!layerOf(f.properties.layerId)?.locked)?.properties.id;
  const r=rows.find(x=>x.id===id);
  if(editable(r))startShapeEdit(r)
 }
});
map.on('dblclick',e=>{if(mode==='path'){e.preventDefault();$('finish').click()}});
window.addEventListener('keydown',e=>{
 if(e.defaultPrevented||document.querySelector('dialog[open]')||e.target.isContentEditable||e.target.matches?.('input,textarea,select'))return;
 if(e.ctrlKey||e.metaKey){
  if(e.code==='KeyZ'||e.code==='KeyY'||['z','y','я','н'].includes(e.key.toLowerCase())){
   e.preventDefault();if(e.shiftKey||e.code==='KeyY'||['y','н'].includes(e.key.toLowerCase()))redoLast();else undoLast()
  }
  return
 }
 if(e.key==='Escape'){
  if(orbit||look)return;
  if(vertexDrag){cancelVertex();return}
  if(!$('shapeMenu').hidden){Palette.close();$('shapes').focus();return}
  if(!$('layers').hidden){layersOpen(false);return}
  if(mode||editId){choose('');return}
  if($('hits').childNodes.length){$('hits').replaceChildren();$('search').blur();return}
  if(!document.body.classList.contains('fold'))toggleLibrary(false)
 }
 if(e.key==='Delete'&&nodeIndex>=0)deleteNode(nodeIndex);
 if(e.key==='Enter'&&mode&&!e.target.matches?.('button'))$('finish').click()
});

// Keep the inspector reachable when the tool, viewport or UI scale changes.
(()=>{
 const panel=$('editorBar'),grip=$('editGrip');
 let drag=null;
 function place(x,y){
  if(panel.hidden)return;
  panel.style.left=Math.max(8,Math.min(x,innerWidth-panel.offsetWidth-8))+'px';
  panel.style.top=Math.max(8,Math.min(y,innerHeight-panel.offsetHeight-8))+'px'
 }
 function fit(){place(panel.offsetLeft,panel.offsetTop)}
 new ResizeObserver(fit).observe(panel);
 window.addEventListener('resize',fit);
 grip.onpointerdown=e=>{
  if(e.button||drag)return;
  e.preventDefault();
  drag={id:e.pointerId,x:panel.offsetLeft,y:panel.offsetTop,startX:e.clientX,startY:e.clientY};
  grip.setPointerCapture(e.pointerId)
 };
 grip.onpointermove=e=>{
  if(e.pointerId===drag?.id)place(drag.x+e.clientX-drag.startX,drag.y+e.clientY-drag.startY)
 };
 function stop(cancel){
  if(!drag)return;
  const {id,x,y}=drag;drag=null;
  if(cancel)place(x,y);
  if(grip.hasPointerCapture(id))grip.releasePointerCapture(id)
 }
 grip.onpointerup=e=>{if(e.pointerId===drag?.id)stop(false)};
 grip.onlostpointercapture=grip.onpointercancel=()=>stop(true);
 window.addEventListener('blur',()=>stop(true));
 window.addEventListener('keydown',e=>{
  if(drag&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();stop(true)}
 },true);
 grip.onkeydown=e=>{
  const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(!delta)return;
  e.preventDefault();e.stopPropagation();
  place(panel.offsetLeft+delta[0]*12,panel.offsetTop+delta[1]*12)
 }
})();
