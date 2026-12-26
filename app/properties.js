'use strict';
function fillFolders(value){
 const layer=$('destLayer').value;
 $('folder').replaceChildren(new Option('Без папки',''),...book.folders.filter(f=>!f.deleted&&f.layerId===layer).map(f=>new Option(f.name,f.id)));
 $('folder').value=value||''
}
function editor(r){
 if(!r)return;
 const existing=rows.includes(r),pin=r.kind==='pin';
 if(existing&&layerOf(r.layerId).locked)return notify('Слой заблокирован. Снимите блокировку в «Моих слоях».');
 if(existing){selected=r.id;syncSelectionState()}
 editing=r;
 $('formError').textContent='';
 $('editTitle').textContent=kindLabel(r)+(existing?' · свойства':' · создание');
 $('destLayer').replaceChildren(...book.layers.filter(l=>!l.deleted&&!l.analysis).map(l=>new Option(l.name,l.id)));
 $('destLayer').value=r.layerId;fillFolders(r.folderId);
 $('name').value=r.name;$('note').value=r.note;$('favorite').checked=r.favorite;
 $('pinFields').hidden=!pin;$('again').hidden=!pin||existing;
 for(const id of ['remove','single','locate','editMap'])$(id).hidden=!existing;
 $('latitude').value=pin?r.pts[0]?.[1]??'':'';
 $('longitude').value=pin?r.pts[0]?.[0]??'':'';
 $('reading').value=r.value??'';$('measureType').value=typeOf(r.typeId)?.name||'';
 for(const el of $('form').querySelectorAll('[aria-invalid]'))el.removeAttribute('aria-invalid');
 if(!$('edit').open)$('edit').showModal();
 $(pin&&!r.pts.length?'latitude':'name').select();
 updateType();previewPoint()
}
$('destLayer').onchange=()=>fillFolders('');
$('exitEdit').onclick=()=>$('edit').close();
$('edit').onclose=()=>{editing=null;preview=null;draw()};
$('editMap').onclick=()=>{const r=editing;$('edit').close();startShapeEdit(r)};
$('remove').onclick=async()=>{if(await patch(editing,{deleted:true})){$('edit').close();notify('Перемещено в корзину')}};
$('locate').onclick=()=>{locate(editing);$('edit').close()};
function fieldError(id,message){
 $(id).setAttribute('aria-invalid','true');$(id).focus();throw Error(message)
}
function positionInput(){
 const coord=(id,limit)=>{
  let v;try{v=decimal($(id).value)}catch{}
  if(!(Math.abs(v)<=limit))fieldError(id,'Введите '+(id==='latitude'?'широту':'долготу')+' от −'+limit+' до '+limit);
  return v
 };
 return [coord('longitude',180),coord('latitude',90)]
}
function previewPoint(){
 if(editing?.kind!=='pin')return;
 try{
  const p=[decimal($('longitude').value),decimal($('latitude').value)];
  preview=valid(p)?{...editing,pts:[p]}:null;
  if(preview&&!map.getBounds().contains(p))map.jumpTo({center:p})
 }catch{preview=null}
 draw()
}
$('form').oninput=e=>{
 e.target.removeAttribute('aria-invalid');$('formError').textContent='';
 if(['latitude','longitude'].includes(e.target.id))previewPoint()
};
const typeInput=$('measureType'),choices=$('typeChoices');
function hideTypes(){choices.hidden=true;typeInput.setAttribute('aria-expanded','false');typeInput.removeAttribute('aria-activedescendant')}
function updateType(){
 const match=book.types.find(t=>typeKey(t.name)===typeKey(typeInput.value));
 $('measureIcon').textContent=match?.icon||'◉';$('typeSettings').disabled=!match;
 hideTypes();
 if(document.activeElement!==typeInput||typeInput.value.length)return;
 choices.replaceChildren(...[...book.types,null].map((t,i)=>{
  const b=control(t?t.icon+' '+t.name:'＋ Свой тип',()=>{
   typeInput.value=t?.name||'';typeInput.focus();updateType();hideTypes()
  });
  b.id=t?'typeOption'+i:'customType';b.setAttribute('role','option');b.tabIndex=-1;
  b.onmousedown=e=>e.preventDefault();return b
 }));
 choices.hidden=false;typeInput.setAttribute('aria-expanded','true')
}
typeInput.oninput=typeInput.onfocus=updateType;typeInput.onblur=hideTypes;
typeInput.onkeydown=e=>{
 if(choices.hidden)return;
 const opts=[...choices.children],i=opts.findIndex(b=>b.classList.contains('on'));
 if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hideTypes()}
 if(e.key==='Enter'&&i>=0){e.preventDefault();opts[i].click()}
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){
  e.preventDefault();opts[i]?.classList.remove('on');
  const b=opts[(i+(e.key==='ArrowDown'?1:-1)+opts.length)%opts.length];
  b.classList.add('on');typeInput.setAttribute('aria-activedescendant',b.id);b.scrollIntoView({block:'nearest'})
 }
};
$('typeSettings').onclick=async()=>{
 const t=book.types.find(t=>typeKey(t.name)===typeKey(typeInput.value));if(!t)return;
 const name=prompt('Название и единица типа во всех папках',t.name)?.trim();if(!name)return;
 const unit=s=>s.includes(',')?s.slice(s.lastIndexOf(',')+1).trim():'';
 if(unit(t.name)!==unit(name))return $('formError').textContent='Для другой единицы создайте новый тип измерения.';
 if(book.types.some(x=>x!==t&&typeKey(x.name)===typeKey(name)))return $('formError').textContent='Такой тип уже существует';
 const icon=prompt('Значок типа',t.icon)?.trim().slice(0,8);if(!icon)return;
 if(await changeBook({types:replaceRecord(book.types,t.id,{name,icon})})){typeInput.value=name;updateType()}
};
$('form').onsubmit=async e=>{
 e.preventDefault();if(!editing)return;
 try{
  const existing=rows.includes(editing),layerId=$('destLayer').value,folderId=$('folder').value;
  if(!canTarget(layerId,folderId,false))throw Error('Выберите видимый и разблокированный слой и папку');
  const r={...editing,layerId,folderId,folder:folderOf(folderId)?.name||'',name:$('name').value.trim(),note:$('note').value.trim(),favorite:$('favorite').checked};
  if(!r.name)fieldError('name','Укажите название');
  const types=book.types.slice();
  if(r.kind==='pin'){
   r.pts=[positionInput()];
   const value=$('reading').value.trim(),type=typeInput.value.trim();
   let data;
   try{data=measurement(value,type)}catch(err){fieldError(value&&!type?'measureType':'reading',err.message)}
   r.value=data.value;r.typeId=data.type?resolveType(types,data.type):undefined
  }
  validateObject(r);
  if(!await commit(existing?rows.map(x=>x.id===r.id?r:x):[r,...rows],false,false,{...book,types,activeLayer:layerId,activeFolder:folderId}))
   throw Error('Запись не выполнена. Проверьте хранилище.');
  preview=null;selected=r.id;
  const again=e.submitter===$('again');
  if(!existing){mode=again?'pin':'';route=[];resetList();$('objects').scrollTop=0;showObjects()}
  refresh();
  if(again)editor({...item('pin',[],nextName('pin')),typeId:r.typeId});
  else{$('edit').close();notify('Сохранено')}
 }catch(err){$('formError').textContent=err.message}
};
