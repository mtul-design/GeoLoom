'use strict';
// Coordinates, elevation, measurement value and type for pin objects inside the unified card.
let pinHeightSerial=0,pinHeightAbort=null;
function cancelPinHeight(){pinHeightSerial++;if(pinHeightAbort){pinHeightAbort.abort();pinHeightAbort=null}}
function pinCoords(r){return r.pts?.[0]||null}
function setPinHeightText(valueEl,value,loading=false){
 if(!valueEl||!valueEl.isConnected)return;
 valueEl.textContent=loading?'…':Number.isFinite(value)?Math.round(value).toLocaleString('ru-RU'):'—'
}
async function updatePinHeight(r){
 const valueEl=document.getElementById('pinElevationValue');
 if(!valueEl||!r||r.kind!=='pin')return;
 const serial=++pinHeightSerial;
 if(pinHeightAbort){pinHeightAbort.abort();pinHeightAbort=null}
 const p=r.pts?.[0];
 if(!valid(p)){setPinHeightText(valueEl,null);return}
 const show=value=>{if(serial===pinHeightSerial)setPinHeightText(valueEl,value)};
 let h=null;
 try{h=GeoScene.elevation(p)}catch{}
 if(Number.isFinite(h)){show(h);return}
 if(typeof cachedPointHeight==='function'){
  try{
   const got=cachedPointHeight(p);
   if(got.loc&&got.h!==null){show(got.h);return}
   if(got.loc&&typeof fetchPointHeight==='function'){
    setPinHeightText(valueEl,null,true);
    const controller=new AbortController();pinHeightAbort=controller;
    try{show(await fetchPointHeight(got.loc,controller.signal))}catch{if(serial===pinHeightSerial)show(null)}
    return
   }
  }catch{}
 }
 show(null)
}
function setPinCoordinateFields(pos){
 const lat=document.getElementById('latitude'),lon=document.getElementById('longitude');
 if(lat){lat.value=String(pos[1]);lat.removeAttribute('aria-invalid')}
 if(lon){lon.value=String(pos[0]);lon.removeAttribute('aria-invalid')}
}
let pinTypeInput=null;
function activeTypeInput(){
 if(pinTypeInput&&document.contains(pinTypeInput))return pinTypeInput;
 return document.querySelector('#editFields .measureTypeInput')||document.getElementById('measureType');
}
function hidePinTypes(){
 const choices=document.getElementById('typeChoices');
 if(choices)choices.hidden=true;
 for(const input of document.querySelectorAll('.measureTypeInput')){
  input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant')
 }
}
function pinChoices(){
 let choices=document.getElementById('typeChoices');
 if(!choices){
  choices=document.createElement('div');choices.id='typeChoices';choices.className='pinTypeChoices';
  choices.setAttribute('role','listbox');choices.hidden=true;document.body.append(choices)
 }
 return choices
}
function positionPinChoices(){
 const choices=document.getElementById('typeChoices'),input=activeTypeInput();
 if(!choices||choices.hidden||!input||!document.contains(input))return;
 const field=input.closest('.editMini')||input,r=field.getBoundingClientRect();
 choices.style.left=Math.max(8,Math.min(r.left,innerWidth-choices.offsetWidth-8))+'px';
 const h=choices.offsetHeight;
 let top=r.bottom+5;
 if(top+h>innerHeight-8)top=Math.max(8,r.top-h-5);
 choices.style.top=top+'px'
}
function pinTypeMatch(value){
 const key=typeKey(value);
 return key?book.types.find(t=>typeKey(t.name)===key):null
}
function updatePinType(input=activeTypeInput()){
 if(!input)return;
 pinTypeInput=input;
 const match=pinTypeMatch(input.value);
 const row=input.closest('.pinMeasureItem');
 const icon=row?.querySelector('.pinTypeIcon')||document.getElementById('measureIcon');if(icon)icon.textContent=match?.icon||'◉';
 const settings=row?.querySelector('.pinTypeSettings')||document.getElementById('typeSettings');if(settings)settings.disabled=!match;
 hidePinTypes();
 if(document.activeElement!==input||input.value.length)return;
 const choices=pinChoices();
 choices.replaceChildren(...[...book.types,null].map((t,i)=>{
  const b=control(t?t.icon+' '+t.name:'＋ Свой тип',()=>{});
  b.onclick=()=>{
   input.value=t?.name||'';input.focus();updatePinType(input);hidePinTypes();
   if(t&&rows.includes(activeObject()))commitPinMeasurements()
  };
  b.id=t?'typeOption'+i:'customType';b.setAttribute('role','option');b.tabIndex=-1;
  b.onmousedown=e=>e.preventDefault();return b
 }));
 choices.hidden=false;input.setAttribute('aria-expanded','true');
 positionPinChoices()
}
document.addEventListener('pointerdown',e=>{
 const choices=document.getElementById('typeChoices'),input=activeTypeInput();
 if(!choices||choices.hidden)return;
 if(!choices.contains(e.target)&&e.target!==input&&!e.target.closest?.('.measureTypeInput'))hidePinTypes()
},true);
window.addEventListener('resize',()=>{const c=document.getElementById('typeChoices');if(c&&!c.hidden)positionPinChoices()});
document.addEventListener('scroll',()=>{const c=document.getElementById('typeChoices');if(c&&!c.hidden)positionPinChoices()},true);

function readPinCoords(mark){
 const latEl=document.getElementById('latitude'),lonEl=document.getElementById('longitude');
 const fail=(el,msg)=>{
  if(mark){el.setAttribute('aria-invalid','true');el.focus()}
  throw Error(msg)
 };
 let lat,lon;
 try{lat=decimal(latEl?.value)}catch{fail(latEl,'Введите широту от −90 до 90')}
 if(!(Math.abs(lat)<=90))fail(latEl,'Введите широту от −90 до 90');
 try{lon=decimal(lonEl?.value)}catch{fail(lonEl,'Введите долготу от −180 до 180')}
 if(!(Math.abs(lon)<=180))fail(lonEl,'Введите долготу от −180 до 180');
 return [lon,lat]
}
function readPinMeasurements(mark){
 const items=[...document.querySelectorAll('#editFields .pinMeasureItem')],out=[],seen=new Set();
 for(const item of items){
  const valEl=item.querySelector('.measureValueInput'),typeEl=item.querySelector('.measureTypeInput');
  const value=valEl?.value.trim()??'',type=typeEl?.value.trim()??'';
  if(!value&&!type)continue;
  let data;
  try{data=measurement(value,type)}catch(err){
   if(mark){const el=value&&!type?typeEl:valEl;el.setAttribute('aria-invalid','true');el.focus()}
   throw Error(err.message)
  }
  const key=typeKey(data.type);
  if(seen.has(key)){
   if(mark&&typeEl){typeEl.setAttribute('aria-invalid','true');typeEl.focus()}
   throw Error('Тип измерения уже указан: '+data.type)
  }
  seen.add(key);
  valEl?.removeAttribute('aria-invalid');typeEl?.removeAttribute('aria-invalid');
  out.push(data)
 }
 return out
}
function resolveMeasurements(types,list){
 return list.map(data=>({typeId:resolveType(types,data.type),value:data.value}))
}
async function commitPinCoords(){
 const r=activeObject();if(!r||r.kind!=='pin')return;
 if(!rows.includes(r)){
  if(mode!=='pin')return;
  let p;try{p=readPinCoords(true)}catch{return}
  route=[p];if(!map.getBounds().contains(p))map.jumpTo({center:p});
  syncEditUI();draw();updatePinHeight(activeObject());return
 }
 let p;try{p=readPinCoords(true)}catch(err){notify(err.message);return}
 if(meters(r.pts[0],p)<1e-9)return;
 if(!await applyObject({...r,pts:[p]}))setPinCoordinateFields(r.pts[0]);
 else updatePinHeight(activeObject())
}
async function commitPinMeasurements(){
 const r=activeObject();if(!r||r.kind!=='pin'||!rows.includes(r))return false;
 let data;try{data=readPinMeasurements(true)}catch(err){notify(err.message);return false}
 const types=book.types.slice();
 const next=setRowMeasurements(r,resolveMeasurements(types,data));
 const before=rowMeasurements(r),after=rowMeasurements(next);
 if(JSON.stringify(before)===JSON.stringify(after)){updatePinType();return true}
 const ok=await commit(rows.map(x=>x===r?next:x),false,true,{...book,types});
 updatePinType();return ok
}
async function editPinTypeSettings(input=activeTypeInput()){
 if(!input)return;
 const t=pinTypeMatch(input.value);if(!t)return;
 const name=prompt('Название и единица типа во всех папках',t.name)?.trim();if(!name)return;
 const unit=s=>s.includes(',')?s.slice(s.lastIndexOf(',')+1).trim():'';
 if(unit(t.name)!==unit(name))return notify('Для другой единицы создайте новый тип измерения.');
 if(book.types.some(x=>x!==t&&typeKey(x.name)===typeKey(name)))return notify('Такой тип уже существует');
 const icon=prompt('Значок типа',t.icon)?.trim().slice(0,8);if(!icon)return;
 if(await changeBook({types:replaceRecord(book.types,t.id,{name,icon})})){
  for(const el of document.querySelectorAll('.measureTypeInput')){
   if(pinTypeMatch(el.value)===t)el.value=name
  }
  updatePinType(input)
 }
}
async function finishPinDraft(){
 const r=activeObject();if(!r||r.kind!=='pin')return false;
 let p,data;
 try{p=readPinCoords(true);data=readPinMeasurements(true)}
 catch(err){notify(err.message);return false}
 const types=book.types.slice();
 const next=setRowMeasurements({...r,pts:[p]},resolveMeasurements(types,data));
 return completeDraft(next,data.length?{...book,types}:book)
}
function clearPinCoords(){
 cancelPinHeight();
 const bar=document.getElementById('pinCoordBar');
 if(bar){bar.hidden=true;bar.replaceChildren();delete bar.dataset.pinKey}
}
function resetPinFields(){
 pinTypeInput=null;
 hidePinTypes();
 clearPinCoords();
 const box=document.getElementById('editFields');
 if(box){delete box.dataset.pinKey;box.replaceChildren()}
}
function pinCoordText(lon,lat){
 const fmt=n=>String(Number(Number(n).toPrecision(11)));
 return fmt(lat)+', '+fmt(lon)
}
function parseClipboardCoords(raw){
 const s=String(raw??'').trim();
 const num='([+-]?(?:\\d+(?:[.,]\\d+)?|[.,]\\d+))';
 const m=s.match(new RegExp('^'+num+'\\s*[,;\\s]\\s*'+num+'$'));
 if(!m)return null;
 const lat=Number(m[1].replace(',','.')),lon=Number(m[2].replace(',','.'));
 if(!Number.isFinite(lat)||!Number.isFinite(lon))return null;
 let a=lat,b=lon;
 if(Math.abs(a)>90&&Math.abs(b)<=90)[a,b]=[b,a];
 return Math.abs(a)<=90&&Math.abs(b)<=180?[a,b]:null
}
async function copyPinCoords(){
 const r=activeObject();if(!r||r.kind!=='pin')return;
 let p;
 try{p=readPinCoords(false)}catch{
  p=r.pts?.[0];
  if(!p)return notify('Сначала укажите координаты')
 }
 const text=pinCoordText(p[0],p[1]);
 try{await navigator.clipboard.writeText(text);notify('Координаты скопированы: '+text)}
 catch{notify('Не удалось скопировать координаты')}
}
async function pastePinCoords(){
 const r=activeObject();if(!r||r.kind!=='pin')return;
 let text;
 try{text=await navigator.clipboard.readText()}
 catch{return notify('Не удалось прочитать буфер обмена')}
 const parsed=parseClipboardCoords(text);
 if(!parsed)return notify('В буфере нет координат. Ожидаются широта и долгота');
 const [lat,lon]=parsed,p=[lon,lat];
 const latEl=document.getElementById('latitude'),lonEl=document.getElementById('longitude');
 if(latEl){latEl.value=String(lat);latEl.removeAttribute('aria-invalid')}
 if(lonEl){lonEl.value=String(lon);lonEl.removeAttribute('aria-invalid')}
 if(!rows.includes(r)){
  if(mode!=='pin')return;
  route=[p];if(!map.getBounds().contains(p))map.jumpTo({center:p});
  syncEditUI();draw();updatePinHeight(activeObject())
 }else await commitPinCoords();
 notify('Координаты вставлены')
}
function pinField(tag,id,title,value){
 const label=document.createElement('label');label.className='editMini';
 const span=document.createElement('span');span.textContent=tag;
 const input=document.createElement('input');input.id=id;input.type='text';input.inputMode='decimal';input.autocomplete='off';
 input.title=title;input.setAttribute('aria-label',title);input.value=value??'';
 label.append(span,input);return {label,input}
}
function renderPinCoords(r){
 const bar=document.getElementById('pinCoordBar');if(!bar)return;
 if(bar.dataset.pinKey===r.id)return;
 bar.replaceChildren();bar.dataset.pinKey=r.id;bar.hidden=false;
 const pos=pinCoords(r);
 const lat=pinField('Широта','latitude','Широта, °',pos?String(pos[1]):'');
 const lon=pinField('Долгота','longitude','Долгота, °',pos?String(pos[0]):'');
 for(const f of [lat,lon]){
  f.input.oninput=()=>f.input.removeAttribute('aria-invalid');
  f.input.onchange=commitPinCoords
 }
 const paste=document.createElement('button');paste.type='button';paste.id='pinPaste';paste.className='pinCoordBtn';
 paste.title='Вставить координаты из буфера';paste.setAttribute('aria-label',paste.title);
 paste.append(svgPath('M9 3h6v3H9zM9 4.5H6V21h12V4.5h-3M12 10v7M9.5 14.5 12 17l2.5-2.5'));
 paste.onclick=pastePinCoords;
 const copy=document.createElement('button');copy.type='button';copy.id='pinCopy';copy.className='pinCoordBtn';
 copy.title='Копировать координаты';copy.setAttribute('aria-label',copy.title);
 copy.append(svgPath('M8 8h12v12H8zM4 16V4h12'));
 copy.onclick=copyPinCoords;
 const sep=document.createElement('span');sep.className='pinCoordSep';sep.setAttribute('aria-hidden','true');sep.textContent='·';
 bar.append(lat.label,sep,lon.label,paste,copy)
}
function updateMeasureRemoveButtons(list){
 const single=list.children.length<=1;
 for(const b of list.querySelectorAll('.pinMeasureRemove'))b.hidden=single
}
function appendPinMeasureItem(list,index,value='',typeName=''){
 const item=document.createElement('div');item.className='pinMeasureItem';
 const valLabel=document.createElement('label');valLabel.className='editMini pinValue';
 const valInput=document.createElement('input');
 valInput.type='text';valInput.inputMode='decimal';valInput.autocomplete='off';valInput.className='measureValueInput';
 if(index===0)valInput.id='reading';
 valInput.placeholder='Значение';valInput.title='Значение';valInput.setAttribute('aria-label','Значение');
 valInput.value=value??'';
 valLabel.append(valInput);

 const typeLabel=document.createElement('label');typeLabel.className='editMini pinTypeField';
 const iconSpan=document.createElement('span');
 iconSpan.className='pinTypeIcon';iconSpan.setAttribute('aria-hidden','true');if(index===0)iconSpan.id='measureIcon';
 const typeInput=document.createElement('input');
 typeInput.type='text';typeInput.maxLength=100;typeInput.autocomplete='off';typeInput.className='measureTypeInput';
 if(index===0)typeInput.id='measureType';
 typeInput.placeholder='Тип измерения';typeInput.title='Тип измерения';typeInput.setAttribute('aria-label','Тип измерения');
 typeInput.setAttribute('role','combobox');typeInput.setAttribute('aria-controls','typeChoices');typeInput.setAttribute('aria-autocomplete','none');typeInput.setAttribute('aria-expanded','false');
 typeInput.value=typeName||'';
 typeLabel.append(iconSpan,typeInput);
 const match=pinTypeMatch(typeInput.value);iconSpan.textContent=match?.icon||'◉';

 const settings=document.createElement('button');
 settings.type='button';settings.className='pinTypeSettings';
 if(index===0)settings.id='typeSettings';
 settings.title='Настроить типы…';settings.setAttribute('aria-label','Настроить типы…');
 settings.append(svgPath('M4 7h10M18 7h2M4 17h2M10 17h10M16 5a2 2 0 1 0 0 4 2 2 0 1 0 0-4M8 15a2 2 0 1 0 0 4 2 2 0 1 0 0-4'));
 settings.disabled=!match;settings.onclick=()=>editPinTypeSettings(typeInput);

 const remove=document.createElement('button');
 remove.type='button';remove.className='pinMeasureRemove';
 remove.title='Удалить измерение';remove.setAttribute('aria-label','Удалить измерение');
 remove.append(svgPath('M6 6l12 12M18 6 6 18'));
 remove.onclick=()=>{
  if(list.children.length>1){
   item.remove();
  }else{
   valInput.value='';typeInput.value='';valInput.removeAttribute('aria-invalid');typeInput.removeAttribute('aria-invalid');
   iconSpan.textContent='◉';settings.disabled=true
  }
  updateMeasureRemoveButtons(list);
  if(rows.includes(activeObject()))commitPinMeasurements()
 };

 valInput.oninput=()=>valInput.removeAttribute('aria-invalid');
 valInput.onchange=()=>{if(rows.includes(activeObject()))commitPinMeasurements()};
 typeInput.oninput=()=>{typeInput.removeAttribute('aria-invalid');updatePinType(typeInput)};
 typeInput.onfocus=()=>{pinTypeInput=typeInput;updatePinType(typeInput)};
 typeInput.onblur=hidePinTypes;
 typeInput.onchange=()=>{if(rows.includes(activeObject()))commitPinMeasurements()};
 typeInput.onkeydown=e=>{
  const choices=document.getElementById('typeChoices');
  if(!choices||choices.hidden)return;
  const opts=[...choices.children],i=opts.findIndex(b=>b.classList.contains('on'));
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hidePinTypes()}
  if(e.key==='Enter'&&i>=0){e.preventDefault();opts[i].click()}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault();opts[i]?.classList.remove('on');
   const b=opts[(i+(e.key==='ArrowDown'?1:-1)+opts.length)%opts.length];
   b.classList.add('on');typeInput.setAttribute('aria-activedescendant',b.id);b.scrollIntoView({block:'nearest'})
  }
 };
 item.append(valLabel,typeLabel,settings,remove);
 list.append(item);
 return {item,valInput,typeInput,iconSpan,settings,remove}
}
function renderPinFields(r,box){
 if(box.dataset.pinKey===r.id){renderPinCoords(r);return}
 box.replaceChildren();box.dataset.pinKey=r.id;hidePinTypes();
 renderPinCoords(r);

 const elevBox=document.createElement('div');elevBox.className='editRowFields';
 const elevField=document.createElement('div');elevField.className='editMini pinElevation';elevField.title='Высота над уровнем моря, м';
 const elevValue=document.createElement('span');elevValue.id='pinElevationValue';elevValue.textContent='…';
 elevValue.setAttribute('role','status');elevValue.setAttribute('aria-label','Высота над уровнем моря, м');
 const elevUnit=document.createElement('span');elevUnit.className='editMiniUnit';elevUnit.textContent='м';
 elevField.append(elevValue,elevUnit);elevBox.append(elevField);
 const elevRow=editRow('Высота',elevBox);elevRow.classList.add('pinRow');box.append(elevRow);

 const measBox=document.createElement('div');measBox.className='editRowFields pinMeasureFields';
 const list=document.createElement('div');list.className='pinMeasureList';
 const measurements=rowMeasurements(r);
 const shown=measurements.length?measurements:[{typeId:'',value:''}];
 for(const [index,m] of shown.entries()){
  const value=m.value??'';
  const typeName=m.typeId?typeOf(m.typeId)?.name||'':r.type||'';
  appendPinMeasureItem(list,index,value,typeName);
 }
 updateMeasureRemoveButtons(list);
 const add=document.createElement('button');
 add.type='button';add.id='pinAddMeasurement';add.className='pinAddMeasurement';add.textContent='+ Добавить измерение';
 add.onclick=()=>{
  const index=list.children.length;
  const row=appendPinMeasureItem(list,index,'','');
  updateMeasureRemoveButtons(list);
  row.valInput.focus()
 };
 measBox.append(list,add);
 const measRow=editRow('Измерение',measBox);measRow.classList.add('pinRow');
 box.append(measRow);
 updatePinHeight(r)
}
