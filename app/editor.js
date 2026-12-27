'use strict';
const SHAPE_MODES={};
for(const kind of Object.keys(SHAPES))SHAPE_MODES[kind]=[kind,false];
for(const kind of Object.keys(BODIES))SHAPE_MODES[kind+'3d']=[kind,true];
const vertexMode=kind=>['line','path','polygon'].includes(kind);
const EDIT_TOOL_PATHS={
 vertices:'M5 18 10 7l5 7 4-6 M3.4 18a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 1 0-3.2 0 M8.4 7a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 1 0-3.2 0 M17.4 15a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 1 0-3.2 0',
 move:'M12 3v18M3 12h18M12 3 9 6m3-3 3 3M12 21l-3-3m3 3 3-3M3 12l3-3m-3 3 3 3M21 12l-3-3m3 3-3 3',
 rotate:'M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5',
 size:'M4 20 20 4M4 14v6h6M20 10V4h-6'
};
const PICK_CHECK_PATH='m2.5 6.5 2.3 2.3L9.5 3.5';
const AREA_UNITS=['m2','ha','km2','sotki','acre'];
let areaUnit='m2';
try{const saved=localStorage.getItem('geo.areaUnit');if(AREA_UNITS.includes(saved))areaUnit=saved}catch{}
let pickerKind='', moreOpen=false, confirmEl=null;
let snapEnabled=true;
try{const saved=localStorage.getItem('geo.snap');if(saved!==null)snapEnabled=saved!=='0'}catch{}
const snapIndicator=document.createElement('div');
snapIndicator.id='snapIndicator';snapIndicator.className='snapIndicator';snapIndicator.hidden=true;
snapIndicator.innerHTML='<i></i><b></b>';
map.getContainer().append(snapIndicator);
function hideSnapIndicator(){snapIndicator.hidden=true}
function showSnapIndicator(snap){
 if(!snap||!snap.pos){hideSnapIndicator();return}
 const p=map.project(snap.pos);
 snapIndicator.hidden=false;
 snapIndicator.className='snapIndicator'+(snap.kind==='vertex'?' vertex':'');
 snapIndicator.style.transform='translate('+p.x+'px,'+p.y+'px)';
 snapIndicator.querySelector('b').textContent=snap.label||''
}
// Screen buckets are valid for one camera and immutable project snapshot.
let snapGrid=null;
function resetSnapGrid(){snapGrid=null;hideSnapIndicator()}
map.on('move',resetSnapGrid);map.on('resize',resetSnapGrid);
map.on('sourcedata',e=>{if(map.terrain&&e.sourceId===map.getTerrain()?.source)resetSnapGrid()});
function snapBuckets(){
 if(snapGrid&&snapGrid.rows===rows&&snapGrid.book===book)return snapGrid.buckets;
 const buckets=new Map(),cell=24;
 for(const r of rows){
  if(!isVisible(r)||!rowVisiblePaint(r))continue;
  const pin=r.kind==='pin',vertices=vertexMode(r.kind);
  if(!pin&&!vertices&&(!isShape(r)||r.threeD))continue;
  if((r.kind==='path'||r.kind==='line')&&r.showPoints===false)continue;
  const label=r.name||(pin?'точка':kindLabel(r));
  for(let i=0;i<(vertices?r.pts.length:1);i++){
   const p=r.pts[i];
   if(!valid(p)||map.transform.isLocationOccluded(maplibregl.LngLat.convert(p)))continue;
   const q=map.project(p);
   if(q.x<0||q.y<0||q.x>innerWidth||q.y>innerHeight)continue;
   const key=Math.floor(q.x/cell)+','+Math.floor(q.y/cell);
   if(!buckets.has(key))buckets.set(key,[]);
   buckets.get(key).push({x:q.x,y:q.y,pos:p,rowId:r.id,index:i,label,kind:pin?'pin':'vertex'})
  }
 }
 snapGrid={rows,book,buckets};return buckets
}
function nearestSnap(pos,point,opts={}){
 if(!snapEnabled||!point||!$('mine').checked)return null;
 const radius=opts.radius??12,buckets=snapBuckets();
 let best=null,bestD=radius*radius;
 for(let x=Math.floor((point.x-radius)/24);x<=Math.floor((point.x+radius)/24);x++){
  for(let y=Math.floor((point.y-radius)/24);y<=Math.floor((point.y+radius)/24);y++){
   for(const q of buckets.get(x+','+y)||[]){
    if(q.rowId===opts.excludeRowId)continue;
    const d=(q.x-point.x)**2+(q.y-point.y)**2;
    if(d<=bestD){bestD=d;best=q}
   }
  }
 }
 return best?{...best,pos:best.pos.slice()}:null
}
function onDraftStart(point){
 if(!snapEnabled||!point||mode!=='polygon'||route.length<3||map.transform.isLocationOccluded(maplibregl.LngLat.convert(route[0])))return false;
 const p=map.project(route[0]);
 return Math.hypot(p.x-point.x,p.y-point.y)<=12
}
function syncSnapButton(){
 const btn=$('snapToggle');if(!btn)return;
 btn.setAttribute('aria-pressed',String(snapEnabled));
 btn.classList.toggle('on',snapEnabled);
 btn.title=snapEnabled?'Привязка к вершинам и точкам включена':'Привязка к вершинам и точкам выключена'
}

function currentDraft(){
 if(!mode)return null;
 if(draftShape)return {...draftShape,layerId:book.activeLayer,folderId:book.activeFolder,folder:folderOf(book.activeFolder)?.name||'',
  name:draftName.trim()||draftShape.name||nextName(draftShape.kind,draftShape.threeD),note:draftNote,favorite:draftFavorite};
 const [kind,threeD]=SHAPE_MODES[mode]||[mode,false];
 return {id:'draft',kind,threeD,cube:mode==='square3d',pts:route,color:draftColor,opacity:100,...(kind==='polygon'?polygonDefaults:{}),...draftStyle,
  name:draftName.trim()||nextName(kind,threeD),note:draftNote,favorite:draftFavorite,
  layerId:book.activeLayer,folderId:book.activeFolder,folder:folderOf(book.activeFolder)?.name||''}
}
function activeObject(){return currentDraft()||rows.find(r=>r.id===editId)}
function nextName(kind,threeD=false){
 const prefix=kindLabel({kind,threeD,cube:kind==='square'&&threeD})+' ',used=new Set(rows.map(r=>r.name));
 let i=1;while(used.has(prefix+i))i++;return prefix+i
}
function showObjects(){if(!$('mine').checked){$('mine').checked=true;applyLayers()}}
function resetEditor(){
 preview=draftShape=editId=null;mode=sizeStage='';route=[];draftStyle={};nodeIndex=-1;editTool='vertices';
 draftName=draftNote='';draftFavorite=false;
 hideSnapIndicator();
 resetPinFields();
 closeEditorPopups();
}
function choose(next){
 if(writing)return false;
 if(next&&!canTarget(book.activeLayer,book.activeFolder))return false;
 if(next&&typeof Route!=='undefined'&&Route.active())Route.close();
 if(route.length||draftShape){
  if(next&&!confirm('Отменить текущее построение?'))return false;
  pushUndo()
 }
 resetEditor();mode=next;selected='';
 if(mode){showObjects();draftColor=nextColor();toggleLibrary(false);layersOpen(false);map.getCanvas().focus()}
 Palette.close();syncEditUI();draw();return true
}
function startShapeEdit(r){
 if(!r){notify('Выберите объект на карте или в списке');return false}
 if(!editable(r)){notify('Сначала покажите объект и разблокируйте слой');return false}
 if(!choose(''))return false;
 showObjects();editId=selected=r.id;editTool=vertexMode(r.kind)?'vertices':r.kind==='pin'?'':'move';
 layersOpen(false);refresh();return true
}
function stopShapeEdit(){resetEditor();refresh()}
function createPin(pos){
 if(mode!=='pin'&&!choose('pin'))return;
 if(!pos)return;
 route=[pos];syncEditUI();setPinCoordinateFields(pos);updatePinHeight(activeObject());draw()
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
    pushUndo();route=r.pts;draftStyle=Object.fromEntries(['color','opacity','fillOpacity','stroke','strokeOpacity','divisions','showPoints','baseMode','base','value','typeId'].filter(k=>r[k]!==undefined).map(k=>[k,r[k]]))
   }
   refresh();return true
  }
  validateObject(r);
  const old=rows.find(x=>x.id===r.id);
  if(!editTarget(old)||editId!==r.id)return false;
  if(areaRow(r)&&!GeoScene.ready(r))throw Error('Нет высот рельефа. Предварительный вид');
  return await patch(old,r)
 }catch(err){notify(err.message);return false}
 finally{syncEditUI();draw()}
}
async function completeDraft(r,catalog){
 if(writing||!r||!canTarget(r.layerId,r.folderId))return false;
 try{
  if(!r.name||!r.name.trim())r={...r,name:nextName(r.kind,r.threeD)};
  validateObject(r);
  if(areaRow(r)&&!GeoScene.ready(r))throw Error('Предварительный вид. Дождитесь высот рельефа')
 }catch(err){notify(err.message);return false}
 const keepDraftProfile=typeof Profile!=='undefined'&&r.id==='draft'&&Profile.active('editor','draft');
 const created={...item(r.kind,r.pts,r.name.trim()),...r,id:uid(),note:(r.note||'').trim(),favorite:!!r.favorite};
 if(!await commit([created,...rows],false,false,catalog||book))return false;
 resetEditor();selected=created.id;editId=created.id;
 editTool=vertexMode(created.kind)?'vertices':created.kind==='pin'?'':'move';
 refresh();
 if(keepDraftProfile&&typeof Profile!=='undefined'&&(created.kind==='line'||created.kind==='path')&&created.pts.length>=2){
  Profile.open('editor',String(created.id),{title:created.name||kindLabel(created),coords:created.pts,kind:created.kind})
 }
 return true
}
function addVertex(pos){
 if(!vertexMode(mode)&&!choose('path'))return;
 if(writing||!canTarget(book.activeLayer,book.activeFolder))return;
 if(route.length&&meters(route.at(-1),pos)<1e-6)return;
 const pts=[...route,pos];
 if(mode==='line'&&pts.length===2)return completeDraft({...currentDraft(),pts});
 pushUndo();route=pts;nodeIndex=pts.length-1;syncEditUI();draw()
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
 if(sizeStage==='radius'&&draftShape.threeD&&!draftShape.cube&&draftShape.kind!=='sphere'){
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
 return {...r,size:d,height:r.cube?d*Math.SQRT2:r.kind==='sphere'?d*2:r.height}
}
function measureText(r){
 if(vertexMode(r.kind)){
  const polygon=r.kind==='polygon'&&r.pts.length>2;
  return kindLabel(r)+' · '+r.pts.length+' т. · '+distance(polygon?[...r.pts,r.pts[0]]:r.pts)+(polygon?' · '+Math.round(Geo.area(r.pts)).toLocaleString('ru')+' м²':'')
 }
 return kindLabel(r)
}
function metricSummary(r){
 if(vertexMode(r.kind)){
  const closed=r.kind==='polygon'&&r.pts.length>2;
  return r.pts.length+' т. · '+distance(closed?[...r.pts,r.pts[0]]:r.pts)
 }
 if(isShape(r)){
  const size=r.kind==='rectangle'||r.kind==='ellipse'?fmtMeters(r.width)+' × '+fmtMeters(r.depth):
   r.kind==='square'?fmtMeters(r.size*Math.SQRT2):'R '+fmtMeters(r.size);
  return size+(r.threeD&&r.kind!=='sphere'?' · H '+fmtMeters(r.height):'')
 }
 if(r.kind==='pin'){
  const ms=rowMeasurements(r);
  if(!ms.length)return '';
  const t=typeOf(ms[0].typeId);
  return ms[0].value+' · '+(t?.name||'')+(ms.length>1?' · +'+(ms.length-1):'')
 }
 return ''
}
function areaSquareMeters(r){
 if(!r||!r.pts?.length)return 0;
 try{
  if(r.kind==='polygon')return r.pts.length>=3?Math.max(0,Geo.area(r.pts)):0;
  if(isShape(r)&&!r.threeD)return Math.max(0,Geo.area(Geo.ring(r)));
 }catch{}
 return 0
}
function areaPlural(n,one,few,many){
 const a=Math.abs(n);
 if(!Number.isInteger(a))return few;
 const n10=Math.floor(a)%10,n100=Math.floor(a)%100;
 if(n10===1&&n100!==11)return one;
 if(n10>=2&&n10<=4&&(n100<10||n100>=20))return few;
 return many
}
function formatArea(m2,unit=areaUnit){
 const fmt=(n,d)=>n.toLocaleString('ru-RU',{maximumFractionDigits:d});
 const digits=n=>n>=100?1:n>=1?2:n>=.01?4:6;
 if(unit==='ha'){const n=m2/10000;return fmt(n,digits(n))+' га'}
 if(unit==='km2'){const n=m2/1000000;return fmt(n,digits(n))+' км²'}
 if(unit==='sotki'){const n=m2/100;return fmt(n,digits(n))+' '+areaPlural(n,'сотка','сотки','соток')}
 if(unit==='acre'){const n=m2/4046.8564224;return fmt(n,digits(n))+' '+areaPlural(n,'акр','акра','акров')}
 return (m2>=100?Math.round(m2).toLocaleString('ru-RU'):fmt(m2,2))+' м²'
}
function renderArea(r){
 const btn=$('areaBtn'),m2=areaSquareMeters(r);
 if(!(m2>0)){btn.hidden=true;btn.textContent='';return}
 const text=formatArea(m2);
 btn.hidden=false;btn.textContent=text;
 btn.title='Площадь: '+text+'. Нажмите, чтобы сменить единицу';
 btn.setAttribute('aria-label',btn.title)
}
function cycleAreaUnit(){
 areaUnit=AREA_UNITS[(AREA_UNITS.indexOf(areaUnit)+1)%AREA_UNITS.length];
 try{localStorage.setItem('geo.areaUnit',areaUnit)}catch{}
 syncEditUI()
}

// ---------- Compact fields ----------
function svgPath(d,viewBox='0 0 24 24'){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox',viewBox);svg.setAttribute('aria-hidden','true');
 svg.innerHTML='<path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="'+d+'"/>';
 return svg
}
function compactField(tag,value,onCommit,opts={}){
 const label=document.createElement('label');label.className='editMini';
 const tagEl=document.createElement('span');tagEl.textContent=tag;
 if(opts.axis){tagEl.className='axis-'+opts.axis;label.classList.add('axis-mini')}
 const input=document.createElement('input');
 input.inputMode='decimal';input.autocomplete='off';
 const text=Number.isFinite(Number(value))?String(Number(Number(value).toPrecision(11))):String(value??'');
 input.value=text;
 if(opts.id)input.id=opts.id;
 const full=opts.title||(tag+(opts.unit?' '+opts.unit:''));
 input.title=full;input.setAttribute('aria-label',full);
 label.append(tagEl,input);
 if(opts.unit){const unit=document.createElement('span');unit.className='editMiniUnit';unit.textContent=opts.unit;label.append(unit)}
 input.onchange=()=>{
  try{
   const n=decimal(input.value);
   if(opts.positive&&n<=0)throw Error('Размер должен быть положительным');
   onCommit(n)
  }catch(e){input.value=text;notify(e.message)}
 };
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();input.blur()}};
 return label
}
function scaledPath(r,targetMeters){
 const total=lineMetrics(r.pts).total;
 if(!(total>0)||!(targetMeters>0))throw Error('Размер должен быть положительным');
 const factor=targetMeters/total,[lon0,lat0]=Geo.center(r),wrap=x=>((x+540)%360+360)%360-180;
 return {...r,pts:r.pts.map(([lon,lat])=>[wrap(lon0+wrap(lon-lon0)*factor),lat0+(lat-lat0)*factor])}
}
function editDimensions(r,box){
 if(r.kind==='line'||r.kind==='path'){
  const km=Number((lineMetrics(r.pts).total/1000).toFixed(3));
  box.append(compactField('Длина',km,n=>applyObject(scaledPath(r,n*1000)),{id:'dimДлина',unit:'км',positive:true,title:'Длина, км'}));
  return
 }
 if(r.kind==='polygon'){
  const [w,d]=Geo.bounds(r);
  box.append(
   compactField('X',w,n=>applyObject(Geo.scale(r,n,d)),{id:'dimX',unit:'м',positive:true,title:'Ширина X, м'}),
   compactField('Y',d,n=>applyObject(Geo.scale(r,w,n)),{id:'dimY',unit:'м',positive:true,title:'Глубина Y, м'})
  );return
 }
 if(r.kind==='pin')return;
 function dim(tag,k,value=r[k],factor=1,title=tag){
  const action=n=>{
   let next={...r,[k]:n*factor};
   if(r.lockRatio&&['width','depth'].includes(k)){
    const other=k==='width'?'depth':'width';next[other]=r[other]*next[k]/r[k]
   }
   if(r.cube)next.height=next.size*Math.SQRT2;
   if(r.kind==='sphere')next.height=next.size*2;
   if(r.threeD&&editId)next.base=(r.base??0)+Geo.pivot(r)-Geo.pivot(next);
   applyObject(next)
  };
  box.append(compactField(tag,value,action,{positive:true,id:'dim'+tag.split(' ')[0],unit:'м',title}))
 }
 if(['ellipse','rectangle'].includes(r.kind)){
  dim('Ширина','width',r.width,1,'Ширина X, м');dim('Глубина','depth',r.depth,1,'Глубина Y, м');
  const lock=control('',()=>applyObject({...r,lockRatio:!r.lockRatio}),'Сохранять пропорции');
  lock.className='editLock'+(r.lockRatio?' on':'');lock.append(icon('lock'));lock.setAttribute('aria-pressed',String(!!r.lockRatio));box.append(lock)
 }else if(r.kind==='square')dim('Сторона','size',r.size*Math.SQRT2,1/Math.SQRT2,'Сторона, м');
 else{
  dim('Радиус','size',r.size,1,'Радиус, м');
  if(r.kind==='circle'||r.kind==='sphere')dim('Диаметр','size',r.size*2,.5,'Диаметр, м');
  if(r.kind==='ngon')box.append(compactField('Стороны',r.sides,n=>applyObject({...r,sides:n}),{id:'dimСтороны',positive:true,title:'Число сторон'}))
 }
 if(r.threeD&&!r.cube&&r.kind!=='sphere')dim('Высота','height',r.height,1,'Высота тела, м')
}
function editHeight(r,box){
 const wrap=document.createElement('label');wrap.className='editMini editMiniSelect';
 const select=document.createElement('select');select.setAttribute('aria-label','Отсчёт высоты');select.title='Отсчёт высоты';
 select.add(new Option('Рельеф','terrain'));select.add(new Option('Море','sea'));select.value=r.baseMode||'terrain';
 select.onchange=()=>{
  const ground=GeoScene.elevation(Geo.center(r));
  if(ground===null){select.value=r.baseMode||'terrain';notify('Нет данных высоты для смены отсчёта');return}
  applyObject({...r,baseMode:select.value,base:(r.base||0)+(select.value==='sea'?ground:-ground)})
 };
 wrap.append(select);
 box.append(wrap,compactField(r.baseMode==='sea'?'Отметка':'Смещение',r.base||0,base=>applyObject({...r,base}),{id:'barBase',unit:'м',title:r.baseMode==='sea'?'Отметка, м':'Смещение, м'}))
}
function editRow(label,box){
 const row=document.createElement('div');row.className='editRow';
 const head=document.createElement('span');head.className='editRowLabel';head.textContent=label;
 box.className='editRowFields';
 row.append(head,box);return row
}

// ---------- Header, metadata, pickers ----------
function metaFor(r){
 if(!r)return null;
 if(editId||draftShape||mode==='pin')return r;
 if(mode&&vertexMode(mode))return r;
 return null
}
function closePicker(restore=false){
 if(!pickerKind)return;
 const kind=pickerKind,btn=kind==='folder'?$('editFolderBtn'):$('editLayerBtn'),menu=kind==='folder'?$('editFolderMenu'):$('editLayerMenu');
 pickerKind='';menu.hidden=true;btn.setAttribute('aria-expanded','false');
 if(restore)btn.focus()
}
function closeMore(restore=false){
 if(!moreOpen)return;
 moreOpen=false;$('editMore').hidden=true;$('more').setAttribute('aria-expanded','false');
 if(restore)$('more').focus()
}
function getConfirm(){
 if(confirmEl)return confirmEl;
 confirmEl=document.createElement('div');confirmEl.id='editConfirm';confirmEl.className='editConfirm';confirmEl.hidden=true;
 confirmEl.setAttribute('role','alertdialog');confirmEl.setAttribute('aria-labelledby','editConfirmTitle');
 const ic=document.createElement('div');ic.className='editConfirmIcon';ic.append(icon('trash'));
 const strong=document.createElement('strong');strong.id='editConfirmTitle';strong.textContent='Удалить объект?';
 const p=document.createElement('p');p.id='editConfirmText';
 const actions=document.createElement('div');actions.className='editConfirmActions';
 const cancel=document.createElement('button');cancel.type='button';cancel.className='editConfirmCancel';cancel.textContent='Отмена';cancel.onclick=()=>closeConfirm(true);
 const del=document.createElement('button');del.type='button';del.className='editConfirmDelete';del.textContent='Удалить';del.onclick=deleteActive;
 actions.append(cancel,del);confirmEl.append(ic,strong,p,actions);$('editorBar').append(confirmEl);
 return confirmEl
}
function closeConfirm(restore=true){
 if(!confirmEl||confirmEl.hidden)return;
 confirmEl.hidden=true;$('editorBar').classList.remove('is-confirming');$('editDelete').setAttribute('aria-expanded','false');
 if(restore)$('editDelete').focus()
}
function closeEditorPopups(restore=false){
 closePicker(false);closeMore(false);closeConfirm(false)
}
async function deleteActive(){
 const r=activeObject();if(!r||!editId){closeConfirm(false);return}
 closeConfirm(false);
 if(!await waitWritable())return;
 const current=rows.find(x=>x.id===r.id);if(!current)return;
 if(await patch(current,{deleted:true}))notify('Перемещено в корзину')
}
function deleteSelectionFromKeyboard(){
 if(confirmEl&&!confirmEl.hidden)return;
 const active=preview||activeObject();
 if(nodeIndex>=0&&editTool==='vertices'&&vertexMode(active?.kind||'')){deleteNode(nodeIndex);return}
 const checked=[...checkedRows].map(id=>rows.find(r=>r.id===id)).filter(r=>r&&!r.deleted);
 if(!editId&&checked.length){
  if(writing){notify('Дождитесь сохранения');return}
  if(checked.some(r=>layerOf(r.layerId)?.locked)){notify('Среди выбранных есть заблокированные объекты');return}
  closeEditorPopups();
  const message=checked.length===1?'Переместить объект «'+checked[0].name+'» в корзину?':'Переместить в корзину выбранные объекты ('+checked.length+')?';
  if(!confirm(message+'\nОбъекты можно вернуть из корзины.'))return;
  const ids=new Set(checked.map(r=>r.id));
  commit(rows.map(r=>ids.has(r.id)?{...r,deleted:true}:r)).then(ok=>{if(ok)notify('Перемещено в корзину: '+checked.length)});
  return
 }
 const target=editId?rows.find(r=>r.id===editId):rows.find(r=>r.id===selected);
 if(!target||!editable(target))return;
 if(!editId)startShapeEdit(target);
 openConfirm()
}
function openConfirm(){
 const r=activeObject();if(!r||!editId)return;
 closePicker(false);closeMore(false);
 const el=getConfirm();el.querySelector('#editConfirmText').textContent='Объект «'+r.name+'» будет перемещён в корзину. Его можно вернуть.';
 el.hidden=false;$('editorBar').classList.add('is-confirming');$('editDelete').setAttribute('aria-expanded','true');
 requestAnimationFrame(()=>el.querySelector('.editConfirmCancel')?.focus())
}
function pickButton(kind){return kind==='folder'?$('editFolderBtn'):$('editLayerBtn')}
function pickMenu(kind){return kind==='folder'?$('editFolderMenu'):$('editLayerMenu')}
function positionPickMenu(){
 if(!pickerKind)return;
 const btn=pickButton(pickerKind),menu=pickMenu(pickerKind);
 if(menu.hidden)return;
 const r=btn.getBoundingClientRect(),mw=menu.offsetWidth,mh=menu.offsetHeight;
 menu.style.left=Math.min(Math.max(8,r.left),Math.max(8,innerWidth-mw-8))+'px';
 let top=r.bottom+7;
 if(top+mh>innerHeight-8)top=Math.max(8,r.top-mh-7);
 menu.style.top=top+'px'
}
async function waitWritable(){
 let attempts=0;
 while(writing&&attempts++<200)await new Promise(resolve=>setTimeout(resolve,25));
 if(writing){notify('Дождитесь сохранения');return false}
 return true
}
function buildPickMenu(kind,r,menu){
 menu.replaceChildren();
 const group=document.createElement('div');group.setAttribute('role','group');
 const options=kind==='layer'
  ?book.layers.filter(l=>!l.deleted&&!l.analysis&&!l.hidden&&!l.locked).map(l=>({id:l.id,name:l.name,checked:l.id===r.layerId}))
  :[{id:'',name:'Без папки',checked:!r.folderId},...book.folders.filter(f=>f.layerId===r.layerId&&!f.deleted&&!f.hidden).map(f=>({id:f.id,name:f.name,checked:f.id===r.folderId}))];
 for(const opt of options){
  const b=document.createElement('button');b.type='button';b.className='editPickOption';b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',String(opt.checked));
  const check=document.createElement('span');check.className='editPickCheck';check.setAttribute('aria-hidden','true');check.append(svgPath(PICK_CHECK_PATH,'0 0 12 12'));
  const name=document.createElement('span');name.className='editPickName';name.textContent=opt.name;
  b.append(check,name);
  b.onclick=()=>{closePicker(false);assignPlacement(kind,r,kind==='folder'?r.layerId:opt.id,kind==='folder'?opt.id:'')};
  group.append(b)
 }
 menu.append(group);
 const sep=document.createElement('div');sep.className='editMenuSep';sep.setAttribute('role','separator');menu.append(sep);
 const newBtn=document.createElement('button');newBtn.type='button';newBtn.className='editMenuItem editPickNew';newBtn.setAttribute('role','menuitem');
 newBtn.append(icon('plus'),document.createTextNode(kind==='folder'?'Новая папка…':'Новый слой…'));menu.append(newBtn);
 const form=document.createElement('div');form.className='editPickCreate';form.hidden=true;
 const input=document.createElement('input');input.type='text';input.maxLength=64;input.autocomplete='off';input.placeholder=kind==='folder'?'Название папки':'Название слоя';input.setAttribute('aria-label',input.placeholder);
 const create=document.createElement('button');create.type='button';create.textContent='Создать';form.append(input,create);menu.append(form);
 newBtn.onclick=()=>{newBtn.hidden=true;form.hidden=false;input.value='';input.removeAttribute('aria-invalid');input.focus();positionPickMenu()};
 input.oninput=()=>input.removeAttribute('aria-invalid');
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();createPickerEntry(kind,input)}};
 create.onclick=()=>createPickerEntry(kind,input)
}
function openPicker(kind){
 const r=activeObject();if(!r||!metaFor(r))return;
 if(pickerKind)closePicker(false);closeMore(false);closeConfirm(false);
 const menu=pickMenu(kind),btn=pickButton(kind);buildPickMenu(kind,r,menu);
 pickerKind=kind;menu.hidden=false;btn.setAttribute('aria-expanded','true');positionPickMenu();
 requestAnimationFrame(()=>{positionPickMenu();const current=menu.querySelector('[aria-checked=true]')||menu.querySelector('.editPickOption');current?.focus()})
}
function togglePicker(kind){if(pickerKind===kind)closePicker(true);else openPicker(kind)}
async function assignPlacement(kind,r,layerId,folderId){
 if(!await waitWritable())return false;
 if(!canTarget(layerId,folderId,false)){notify('Слой или папка недоступны');return false}
 const layer=layerOf(layerId),folder=folderOf(folderId),isDraft=r.id==='draft'||!editId;
 if(isDraft){
  if(layerId===book.activeLayer&&(folderId||'')===(book.activeFolder||'')){closePicker(true);return true}
  closePicker(false);
  const ok=await changeBook({activeLayer:layerId,activeFolder:folderId||''});
  if(ok)pickButton(kind).focus();
  return ok
 }
 if(r.layerId===layerId&&(r.folderId||'')===(folderId||'')){closePicker(true);return true}
 closePicker(false);
 const updated={...r,layerId,folderId:folderId||'',folder:folder?.name||''};
 const ok=await commit(rows.map(x=>x.id===r.id?updated:x),false,true,{...book,activeLayer:layerId,activeFolder:folderId||''});
 if(ok){pickButton(kind).focus();notify('Назначение изменено')}
 return ok
}
async function createPickerEntry(kind,input){
 const name=input.value.trim();
 if(!name){input.setAttribute('aria-invalid','true');input.focus();notify(kind==='folder'?'Введите название папки':'Введите название слоя');return}
 const r=activeObject();if(!r||!metaFor(r))return;
 if(!await waitWritable())return;
 if(r.id!=='draft'&&editId&&layerOf(r.layerId)?.locked)return notify('Слой заблокирован. Снимите блокировку в «Моих слоях».');
 if(kind==='layer'){
  if(book.layers.some(l=>!l.deleted&&l.name.trim().toLowerCase()===name.toLowerCase()))return notify('Слой с таким названием уже есть');
  const layer={id:uid(),name};
  closePicker(false);
  let ok;
  if(r.id!=='draft'&&editId){
   const updated={...r,layerId:layer.id,folderId:'',folder:''};
   ok=await commit(rows.map(x=>x.id===r.id?updated:x),false,true,{...book,layers:[layer,...book.layers],activeLayer:layer.id,activeFolder:''})
  }else ok=await changeBook({layers:[layer,...book.layers],activeLayer:layer.id,activeFolder:''});
  if(ok){notify('Слой создан');$('editLayerBtn').focus()}
  return
 }
 const layerId=r.layerId,layer=layerOf(layerId);
 if(!layer||layer.deleted||layer.locked||layer.analysis)return notify('Сначала выберите доступный слой');
 if(book.folders.some(f=>!f.deleted&&f.layerId===layerId&&f.name.trim().toLowerCase()===name.toLowerCase()))return notify('Такая папка уже есть в этом слое');
 const folder={id:uid(),layerId,name};
 closePicker(false);
 let ok;
 if(r.id!=='draft'&&editId){
  const updated={...r,folderId:folder.id,folder:name};
  ok=await commit(rows.map(x=>x.id===r.id?updated:x),false,true,{...book,folders:[...book.folders,folder],activeLayer:layerId,activeFolder:folder.id})
 }else{
  if(!canTarget(layerId,'',false))return notify('Слой недоступен');
  ok=await changeBook({folders:[...book.folders,folder],activeLayer:layerId,activeFolder:folder.id})
 }
 if(ok){notify('Папка создана');$('editFolderBtn').focus()}
}
function moreItem(label,iconKey,fn,opts={}){
 const b=document.createElement('button');b.type='button';b.className='editMenuItem'+(opts.danger?' danger':'');b.setAttribute('role',opts.check!=null?'menuitemcheckbox':'menuitem');
 if(opts.check!=null)b.setAttribute('aria-checked',String(opts.check));
 if(opts.check!=null){const c=document.createElement('span');c.className='editMenuCheck';c.setAttribute('aria-hidden','true');c.append(svgPath(PICK_CHECK_PATH,'0 0 12 12'));b.append(c)}
 else if(iconKey)b.append(icon(iconKey));
 b.append(document.createTextNode(label));b.onclick=fn;return b
}
function renderMoreMenu(r){
 const menu=$('editMore');menu.replaceChildren();
 const add=(label,iconKey,fn,opts)=>menu.append(moreItem(label,iconKey,()=>{closeMore(false);fn()},opts));
 if(r.kind==='line'||r.kind==='path')add('Показывать деления',null,()=>applyObject({...r,divisions:r.divisions===false}),{check:r.divisions!==false});
 if(r.kind==='line'||r.kind==='path')add('Показывать точки',null,()=>applyObject({...r,showPoints:r.showPoints===false}),{check:r.showPoints!==false});
 if(editId){
  if(r.kind==='line')add('Преобразовать в путь','shapes',()=>applyObject({...r,kind:'path'}));
  add('Экспорт','save',()=>exportRows([r]));
  const sep=document.createElement('div');sep.className='editMenuSep';sep.setAttribute('role','separator');menu.append(sep);
  add('В корзину','trash',()=>openConfirm(),{danger:true})
 }
 const has=menu.childElementCount>0;
 $('more').hidden=!has;if(!has)closeMore(false);
}
function openMore(){
 if($('more').hidden)return;
 closePicker(false);closeConfirm(false);
 moreOpen=true;$('editMore').hidden=false;$('more').setAttribute('aria-expanded','true');
 requestAnimationFrame(()=>$('editMore').querySelector('.editMenuItem')?.focus())
}
function setMeta(r){
 const meta=$('editMeta'),m=metaFor(r);
 if(!m){meta.hidden=true;closePicker(false);return}
 meta.hidden=false;
 const nameEl=$('editName'),noteEl=$('editNote');
 if(document.activeElement!==nameEl)nameEl.value=m.name||'';
 if(document.activeElement!==noteEl)noteEl.value=m.note||'';
 nameEl.removeAttribute('aria-invalid');
 $('editFavorite').setAttribute('aria-pressed',String(!!m.favorite));
 $('editFavorite').title=m.favorite?'Убрать из избранного':'Добавить в избранное';
 $('editFavorite').setAttribute('aria-label',$('editFavorite').title);
 const layer=layerOf(m.layerId),folder=folderOf(m.folderId);
 $('editFolderBtn').title='Папка: '+(folder?.name||'Без папки');
 $('editFolderBtn').setAttribute('aria-label',$('editFolderBtn').title+'. Открыть список папок');
 $('editLayerBtn').title='Слой: '+(layer?.name||'—');
 $('editLayerBtn').setAttribute('aria-label',$('editLayerBtn').title+'. Открыть список слоёв');
}
function renderTools(r,canEdit){
 const box=$('editModes');box.replaceChildren();
 if(editId&&r.hidden){box.hidden=true;return}
 const tools=[];
 if(vertexMode(r.kind))tools.push(['vertices','Вершины']);
 if(canEdit)tools.push(['move','Переместить']);
 if(canEdit&&r.kind!=='pin')tools.push(['rotate','Повернуть']);
 if(canEdit&&areaRow(r))tools.push(['size','Размер']);
 if(tools.length<2){box.hidden=true;return}
 box.hidden=false;
 for(const [key,label] of tools){
  const b=control('',()=>{preview=null;editTool=key;nodeIndex=-1;if(draftShape)sizeStage='confirm';closeEditorPopups();syncEditUI();draw()},label);
  b.dataset.tool=key;b.innerHTML='';b.append(svgPath(EDIT_TOOL_PATHS[key]));
  b.classList.toggle('on',editTool===key);b.setAttribute('aria-pressed',String(editTool===key));
  box.append(b)
 }
}
function renderVertexCoords(r,box){
 if(!vertexMode(r.kind)||!r.pts.length)return;
 const idx=nodeIndex>=0&&nodeIndex<r.pts.length?nodeIndex:r.pts.length-1;
 let row=box.querySelector('#vertexCoordRow');
 if(!row){
  row=document.createElement('div');row.id='vertexCoordRow';row.className='editRow vertexCoordRow';
  const label=document.createElement('span');label.className='editRowLabel';label.id='vertexCoordLabel';
  const fields=document.createElement('div');fields.className='editRowFields vertexCoordFields';
  const mk=(id,title,tag)=>{const l=document.createElement('label');l.className='editMini';const s=document.createElement('span');s.textContent=tag;const i=document.createElement('input');i.id=id;i.type='text';i.inputMode='decimal';i.autocomplete='off';i.title=title;i.setAttribute('aria-label',title);l.append(s,i);return {l,i}};
  const lat=mk('vertexLat','Широта вершины, °','Ш'),lon=mk('vertexLon','Долгота вершины, °','Д');
  const prev=document.createElement('button');prev.type='button';prev.id='vertexPrev';prev.className='vertexStep';prev.title='Предыдущая вершина';prev.setAttribute('aria-label',prev.title);prev.textContent='‹';
  const next=document.createElement('button');next.type='button';next.id='vertexNext';next.className='vertexStep';next.title='Следующая вершина';next.setAttribute('aria-label',next.title);next.textContent='›';
  fields.append(lat.l,lon.l,prev,next);
  row.append(label,fields);box.append(row);
  for(const input of [lat.i,lon.i]){
   input.oninput=()=>{input.removeAttribute('aria-invalid');input.removeAttribute('aria-description')};
   input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();input.blur()}};
   input.onchange=()=>commitVertexCoords(lat.i,lon.i)
  }
  prev.onclick=()=>stepVertex(-1);next.onclick=()=>stepVertex(1)
 }
 row.dataset.index=String(idx);
 row.querySelector('#vertexCoordLabel').textContent='Вершина '+(idx+1)+' из '+r.pts.length;
 const lat=row.querySelector('#vertexLat'),lon=row.querySelector('#vertexLon'),pt=r.pts[idx];
 if(document.activeElement!==lat)lat.value=String(Number(pt[1].toPrecision(10)));
 if(document.activeElement!==lon)lon.value=String(Number(pt[0].toPrecision(10)));
 row.querySelector('#vertexPrev').disabled=idx<=0;
 row.querySelector('#vertexNext').disabled=idx>=r.pts.length-1
}
function stepVertex(delta){
 const r=activeObject();if(!r||!vertexMode(r.kind)||!r.pts.length)return;
 const cur=nodeIndex>=0&&nodeIndex<r.pts.length?nodeIndex:r.pts.length-1;
 nodeIndex=Math.max(0,Math.min(r.pts.length-1,cur+delta));
 preview=null;closeEditorPopups();paintNodes();syncEditUI();draw()
}
async function commitVertexCoords(latEl,lonEl){
 const live=activeObject(),row=$('vertexCoordRow');
 if(!live||!row||!vertexMode(live.kind))return;
 const idx=Number(row.dataset.index);
 if(!(idx>=0&&idx<live.pts.length))return;
 const restore=()=>{
  latEl.value=String(Number(live.pts[idx][1].toPrecision(10)));
  lonEl.value=String(Number(live.pts[idx][0].toPrecision(10)));
  for(const field of [latEl,lonEl]){field.removeAttribute('aria-invalid');field.removeAttribute('aria-description')}
 };
 let lat,lon,field=latEl;
 try{
  lat=decimal(latEl.value);
  if(Math.abs(lat)>90)throw Error('Широта должна быть от −90 до 90');
  field=lonEl;lon=decimal(lonEl.value);
  if(Math.abs(lon)>180)throw Error('Долгота должна быть от −180 до 180')
 }catch(err){
  restore();
  field.setAttribute('aria-invalid','true');field.setAttribute('aria-description',err.message);
  queueMicrotask(()=>{if(field.isConnected){field.focus();field.select()}});
  notify(err.message);return
 }
 const p=[lon,lat];
 if(!await waitWritable()){restore();return}
 if(!row.isConnected){return}
 const cur=activeObject();
 if(!cur||cur.id!==live.id||cur.pts!==live.pts||!vertexMode(cur.kind)||!(idx<cur.pts.length))return;
 if(meters(cur.pts[idx],p)<1e-9)return;
 const pts=cur.pts.map((q,i)=>i===idx?p:q);
 try{if(cur.kind==='polygon'&&pts.length>=3)Geo.validatePolygon(pts)}catch(err){notify(err.message);restore();return}
 await applyObject({...cur,pts})
}
function renderFields(r,canEdit,vertexOnly=false){
 const box=$('editFields');
 if(!canEdit&&!vertexOnly){box.replaceChildren();delete box.dataset.pinKey;clearPinCoords();return}
 if(r.kind==='pin'){if(!canEdit){box.replaceChildren();delete box.dataset.pinKey;clearPinCoords();return}renderPinFields(r,box);return}
 clearPinCoords();
 delete box.dataset.pinKey;box.replaceChildren();
 if(canEdit){
  const sizeBox=document.createElement('div');editDimensions(r,sizeBox);
  if(sizeBox.childElementCount)box.append(editRow('Размер',sizeBox));
  if(areaRow(r)){
   const hBox=document.createElement('div');editHeight(r,hBox);
   if(hBox.childElementCount)box.append(editRow('Высота',hBox))
  }
 }
 if(vertexMode(r.kind)&&editTool==='vertices')renderVertexCoords(r,box)
}
function syncProfileRow(){
 if(typeof Profile==='undefined')return;
 const live=activeObject(),r=preview?.id===live?.id&&preview||live;
 const row=$('editProfileRow'),toggle=$('editProfileToggle');
 if(!row||!toggle)return;
 const canEdit=!!editId||!!draftShape||mode==='pin'||r?.id==='draft';
 const canProfile=!!r&&canEdit&&(r.kind==='line'||r.kind==='path')&&Array.isArray(r.pts)&&r.pts.length>=2;
 row.hidden=!canProfile;
 if(!canProfile){
  toggle.checked=false;
  if(Profile.active('editor'))Profile.hide('editor');
  return
 }
 const key=String(r.id),on=Profile.active('editor',key);
 if(Profile.active('editor')&&!on)Profile.hide('editor');
 toggle.checked=Profile.active('editor',key);
 if(toggle.checked)Profile.update('editor',key,{title:r.name||kindLabel(r),coords:r.pts,kind:r.kind});
}
function syncEditUI(){
 $('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length;
 const live=activeObject(),r=preview?.id===live?.id&&preview||live,bar=$('editorBar');
 bar.hidden=!r;
 for(const id of ['pin','ruler','shapes','shapeEdit'])$(id).classList.toggle('on',id==='shapeEdit'?!!editId:id==='shapes'?!!mode:mode===(id==='ruler'?'line':id));
 map.getCanvas().style.cursor=mode?'crosshair':'';
 if(!r){
  if(typeof Profile!=='undefined'&&Profile.active('editor'))Profile.hide('editor');
  $('editProfileRow').hidden=true;$('editProfileToggle').checked=false;
  syncSnapButton();
  const selectedRow=rows.find(x=>x.id===selected);
  $('moveShape').disabled=!selectedRow||!editable(selectedRow);
  $('moveShape').classList.remove('on');$('moveShape').setAttribute('aria-pressed','false');
  closeEditorPopups();return
 }
 $('editKind').textContent=kindLabel(r);
 $('metric').textContent=metricSummary(r);
 renderArea(r);
 const pin=mode==='pin',canEdit=!!editId||!!draftShape||pin,hasExisting=!!editId;
 bar.classList.toggle('is-pin',r.kind==='pin'&&canEdit);
 const visBtn=$('editVisibility'),hiddenObject=!!r.hidden&&hasExisting;
 visBtn.hidden=!hasExisting;$('editDelete').hidden=!hasExisting;
 if(visBtn.dataset.hidden!==String(hiddenObject)){visBtn.dataset.hidden=String(hiddenObject);visBtn.replaceChildren(icon(hiddenObject?'hidden':'eye'))}
 visBtn.title=hiddenObject?'Показать объект на карте':'Скрыть объект с карты';visBtn.setAttribute('aria-label',visBtn.title);
 bar.classList.toggle('is-object-hidden',hiddenObject);
 setMeta(r);
 const fields=$('editFields');
 const hints=[];
 if(mode){
  hints.push(pin?'Укажите точку':mode==='line'?(route.length?'Выберите конец линии':'Выберите начало линии'):
   vertexMode(mode)?(mode==='polygon'?'Добавьте узлы · Enter или первая вершина — завершить':'Добавьте узлы · Enter — завершить'):!draftShape?'Укажите центр':sizeStage==='radius'?'Задайте размер':sizeStage==='height'?'Задайте высоту':'Подтвердите фигуру','Esc — отменить')
 }
 if(areaRow(r)&&canEdit){
  if(!GeoScene.ready(r))hints.push('Предварительно · нет данных высоты');
  else if((r.base??0)<(r.baseMode==='sea'?GeoScene.elevation(Geo.center(r))??0:0))hints.push('Возможно пересечение с рельефом')
 }
 $('editHint').textContent=hints.join(' · ');
 renderTools(r,canEdit);
 if(canEdit)renderFields(r,canEdit);
 else if(!!mode&&vertexMode(mode))renderFields(r,false,true);
 else{fields.replaceChildren();delete fields.dataset.pinKey;clearPinCoords()}
 syncSnapButton();
 const moveRow=editId?rows.find(x=>x.id===editId):rows.find(x=>x.id===selected);
 const moveOn=!!editId&&editTool==='move';
 $('moveShape').disabled=!moveRow||!editable(moveRow)||!!mode;
 $('moveShape').classList.toggle('on',moveOn);$('moveShape').setAttribute('aria-pressed',String(moveOn));
 syncProfileRow();
 renderMoreMenu(r);
 $('finish').hidden=false;
 $('finish').disabled=!!mode&&!pin&&(vertexMode(mode)?route.length<(mode==='polygon'?3:2):!draftShape);
 $('barColor').firstElementChild.style.background=rowColor(r)
}
function updateMetric(){syncEditUI();draw()}

// ---------- Editor events ----------
$('ruler').onclick=()=>choose('line');$('pin').onclick=()=>choose('pin');
$('editProfileToggle').onchange=()=>{
 const r=activeObject(),toggle=$('editProfileToggle');
 if(!r||typeof Profile==='undefined'){toggle.checked=false;return}
 if(toggle.checked){
  if((r.kind==='line'||r.kind==='path')&&Array.isArray(r.pts)&&r.pts.length>=2){
   if(!Profile.open('editor',String(r.id),{title:r.name||kindLabel(r),coords:r.pts,kind:r.kind}))toggle.checked=false
  }else toggle.checked=false
 }else Profile.hide('editor')
};
document.addEventListener('profilechange',()=>{if(typeof Profile!=='undefined')syncProfileRow()});
$('finish').onclick=()=>{closeEditorPopups();if(mode==='pin'){finishPinDraft();return}mode?completeDraft(draftShape&&preview?.id==='draft'?preview:currentDraft()):stopShapeEdit()};
$('undo').onclick=undoLast;$('redo').onclick=redoLast;
$('shapeEdit').onclick=()=>editId?stopShapeEdit():startShapeEdit(rows.find(r=>r.id===selected));
$('moveShape').onclick=()=>{
 if(mode){notify('Сначала завершите построение');return}
 const r=editId?rows.find(x=>x.id===editId):rows.find(x=>x.id===selected);
 if(!r){notify('Выберите объект на карте или в списке');return}
 if(!editable(r)){notify('Сначала покажите объект и разблокируйте слой');return}
 if(!editId&&!startShapeEdit(r))return;
 preview=null;nodeIndex=-1;editTool='move';closeEditorPopups();syncEditUI();draw()
};
$('snapToggle').onclick=()=>{
 snapEnabled=!snapEnabled;
 try{localStorage.setItem('geo.snap',snapEnabled?'1':'0')}catch{}
 hideSnapIndicator();syncSnapButton();
 notify(snapEnabled?'Привязка к вершинам включена':'Привязка к вершинам выключена')
};
$('cancel').onclick=()=>{closeEditorPopups();choose('')};
$('more').onclick=()=>moreOpen?closeMore(true):openMore();
$('areaBtn').onclick=cycleAreaUnit;
$('barColor').onclick=()=>{closeEditorPopups();Palette.color($('barColor'),activeObject())};
$('editFolderBtn').onclick=()=>togglePicker('folder');
$('editLayerBtn').onclick=()=>togglePicker('layer');
$('editVisibility').onclick=async()=>{
 const r=activeObject();if(!r||!editId)return;
 if(!await waitWritable())return;
 const current=rows.find(x=>x.id===r.id);if(!current)return;
 const next=!current.hidden;
 if(await patch(current,{hidden:next}))notify(next?'Объект скрыт':'Объект показан на карте')
};
$('editDelete').onclick=()=>{if(confirmEl&&!confirmEl.hidden)closeConfirm(true);else openConfirm()};
$('editFavorite').onclick=async()=>{
 const r=activeObject();if(!r)return;
 if(r.id==='draft'){draftFavorite=!draftFavorite;syncEditUI();return}
 if(!await waitWritable())return;
 const current=activeObject();if(!current||current.id==='draft')return;
 const next=!current.favorite;
 if(await patch(current,{favorite:next}))notify(next?'Добавлено в избранное':'Убрано из избранного')
};
$('editName').oninput=()=>{
 $('editName').removeAttribute('aria-invalid');
 if(activeObject()?.id==='draft')draftName=$('editName').value
};
$('editName').onchange=async()=>{
 const el=$('editName'),r=activeObject();if(!r)return;
 const value=el.value.trim();
 if(!value){
  el.value=r.id==='draft'?(draftName.trim()||nextName(r.kind,r.threeD)):(r.name||'');
  if(r.id==='draft'){draftName='';return}
  el.setAttribute('aria-invalid','true');notify('Укажите название');return
 }
 if(r.id==='draft'){draftName=value;el.value=value;return}
 if(value===r.name){el.value=value;return}
 if(!await waitWritable()){el.value=r.name;return}
 const current=rows.find(x=>x.id===r.id);if(!current)return;
 const ok=await patch(current,{name:value});if(!ok)el.value=current.name
};
$('editNote').oninput=()=>{if(activeObject()?.id==='draft')draftNote=$('editNote').value};
$('editNote').onchange=async()=>{
 const el=$('editNote'),r=activeObject();if(!r)return;
 const value=el.value.trim();
 if(r.id==='draft'){draftNote=el.value;return}
 if(value===(r.note||''))return;
 if(!await waitWritable()){el.value=r.note||'';return}
 const current=rows.find(x=>x.id===r.id);if(!current)return;
 const ok=await patch(current,{note:value});if(!ok)el.value=current.note||''
};
async function commitNameOnKey(e){
 if(e.key==='Enter'){e.preventDefault();e.target.blur()}
}
$('editName').onkeydown=commitNameOnKey;

document.addEventListener('pointerdown',e=>{
 if(pickerKind){
  const btn=pickButton(pickerKind),menu=pickMenu(pickerKind);
  if(!menu.contains(e.target)&&!btn.contains(e.target))closePicker(false)
 }
 if(moreOpen&&!$('editMore').contains(e.target)&&!$('more').contains(e.target))closeMore(false);
 if(confirmEl&&!confirmEl.hidden&&!confirmEl.contains(e.target)&&!$('editDelete').contains(e.target))closeConfirm(false)
},true);
$('editMore').addEventListener('keydown',e=>{
 const items=[...$('editMore').querySelectorAll('.editMenuItem')],i=items.indexOf(document.activeElement);
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){
  e.preventDefault();const step=e.key==='ArrowDown'?1:-1;items[(i+step+items.length)%items.length]?.focus()
 }else if(e.key==='Home'){e.preventDefault();items[0]?.focus()}
 else if(e.key==='End'){e.preventDefault();items[items.length-1]?.focus()}
 else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeMore(true)}
});
map.on('mousemove',e=>{
 if(draftShape&&['radius','height'].includes(sizeStage)){
  const ll=surface(e.point);if(!ll)return;
  const r=sizedAt(ll.wrap().toArray());
  try{validateObject(r);previewObject(r)}catch{previewObject(null)}
  return
 }
 if(vertexDrag)return;
 if(mode&&vertexMode(mode)&&snapEnabled){
  if(onDraftStart(e.point)){showSnapIndicator({pos:route[0],kind:'start',label:'Замкнуть полигон'});return}
  const ll=surface(e.point);if(!ll){hideSnapIndicator();return}
  const pos=ll.wrap().toArray();
  if(route.length&&meters(route.at(-1),pos)<1e-6){hideSnapIndicator();return}
  showSnapIndicator(nearestSnap(pos,e.point))
 }else hideSnapIndicator()
});
map.on('mouseout',hideSnapIndicator);
map.on('click',e=>{
 if((e.originalEvent?.button??0)!==0||vertexDrag||writing||(typeof Route!=='undefined'&&Route.active()))return;
 const ll=surface(e.point);if(!ll)return;
 let pos=ll.wrap().toArray();
 if(mode==='pin')createPin(pos);
 else if(vertexMode(mode)){
  if(onDraftStart(e.point)){hideSnapIndicator();completeDraft(currentDraft());return}
  const snap=nearestSnap(pos,e.point);if(snap)pos=snap.pos;
  addVertex(pos)
 }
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
 if(e.key==='Escape'&&!document.querySelector('dialog:modal')){
  if(confirmEl&&!confirmEl.hidden){e.preventDefault();closeConfirm();return}
  if(moreOpen){e.preventDefault();closeMore(true);return}
  if(pickerKind){e.preventDefault();closePicker(true);return}
 }
 if(e.defaultPrevented||e.target.closest?.('#layerDetails')||document.querySelector('dialog:modal')||e.target.isContentEditable||e.target.matches?.('input,textarea,select'))return;
 if(e.ctrlKey||e.metaKey){
  if(e.code==='KeyZ'||e.code==='KeyY'||['z','y','я','н'].includes(e.key.toLowerCase())){
   e.preventDefault();
   const redo=e.shiftKey||e.code==='KeyY'||['y','н'].includes(e.key.toLowerCase());
   if(typeof Route!=='undefined'&&Route.active()){if(redo)Route.redo();else Route.undo();return}
   if(redo)redoLast();else undoLast()
  }
  return
 }
 if(e.key==='Escape'){
  if(orbit||look)return;
  if(vertexDrag){cancelVertex();return}
  if(typeof Route!=='undefined'&&Route.active()){e.preventDefault();Route.close();return}
  if(!$('shapeMenu').hidden){Palette.close();$('shapes').focus();return}
  if(!$('layers').hidden){layersOpen(false);return}
  if(mode||editId){closeEditorPopups();choose('');return}
  if($('hits').childNodes.length){$('hits').replaceChildren();$('search').blur();return}
  if(!document.body.classList.contains('fold'))toggleLibrary(false)
 }
 if(e.key==='Delete'){e.preventDefault();deleteSelectionFromKeyboard();return}
 if(e.key==='Enter'&&mode&&!e.target.matches?.('button'))$('finish').click()
});

// Icons and static actions
(()=>{
 const addIcon=(id,key)=>$(id).append(icon(key));
 addIcon('editVisibility','eye');$('editVisibility').dataset.hidden='false';addIcon('editDelete','trash');addIcon('editFavorite','star');
 addIcon('editFolderBtn','folder');addIcon('editLayerBtn','layers');
 document.body.append($('editFolderMenu'),$('editLayerMenu'));
 $('more').replaceChildren(document.createTextNode('Ещё'),svgPath('m6 9 6 6 6-6'))
})();

// Keep the inspector reachable when the tool, viewport or UI scale changes.
(()=>{
 const panel=$('editorBar'),grip=$('editGrip');
 let drag=null,moved=false;
 function place(x,y){
  if(panel.hidden)return;
  panel.style.left=Math.max(8,Math.min(x,innerWidth-panel.offsetWidth-8))+'px';
  panel.style.top=Math.max(8,Math.min(y,innerHeight-panel.offsetHeight-8))+'px'
 }
 function home(){
  if(panel.hidden)return;
  const open=!document.body.classList.contains('fold');
  const off=open&&$('library')?$('library').offsetWidth:0;
  place(off+12,94)
 }
 function fit(){
  if(panel.hidden)return;
  if(!moved){home();return}
  place(panel.offsetLeft,panel.offsetTop)
 }
 new ResizeObserver(fit).observe(panel);
 window.addEventListener('resize',()=>{fit();positionPickMenu()});
 window.addEventListener('librarychange',fit);
 grip.onpointerdown=e=>{
  if(e.button||drag)return;
  e.preventDefault();moved=true;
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
  e.preventDefault();e.stopPropagation();moved=true;
  place(panel.offsetLeft+delta[0]*12,panel.offsetTop+delta[1]*12)
 }
})();
