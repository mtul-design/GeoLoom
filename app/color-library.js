'use strict';
// Unified color and gradient library shared by profile charts, weather and analysis.
const ColorLibrary=(()=>{
 const STORE='geo.colorLibrary.v1';
 const HEX=/^#[0-9a-f]{6}$/i;
 const PALETTE_FALLBACK=['#a8390b','#df5b39','#efa822','#65a30d','#059669','#0891b2','#2563eb',
  '#7c3aed','#db2777','#704631','#64748b','#15281f','#f5e8bc','#ffffff'];
 const DEFAULT_GRADIENTS=[
  {id:'profile-height',name:'Профиль · Высота',builtin:true,stops:[{pos:0,color:'#1857c4'},{pos:.5,color:'#7c9be8'},{pos:1,color:'#ff9a6b'}]},
  {id:'profile-slope',name:'Профиль · Уклоны',builtin:true,stops:[{pos:0,color:'#64748b'},{pos:.45,color:'#f59e0b'},{pos:1,color:'#dc2626'}]},
  {id:'weather-temp',name:'Погода · Температура',builtin:true,stops:[[0,'#27156e'],[.14,'#2446c7'],[.28,'#2788e8'],[.40,'#57c8e8'],[.50,'#c8f0e4'],[.59,'#64c86a'],[.69,'#f4e35a'],[.79,'#ff9d2e'],[.89,'#e7482b'],[1,'#7a0d2d']].map(([pos,color])=>({pos,color}))},
  {id:'weather-wind',name:'Погода · Ветер',builtin:true,stops:[[0,'#23496b'],[.12,'#1f7a8c'],[.28,'#4fb8c9'],[.45,'#9fe0a0'],[.60,'#ffe066'],[.75,'#ff9f43'],[.88,'#ee4266'],[1,'#ffffff']].map(([pos,color])=>({pos,color}))},
  {id:'thermal',name:'Поверхность · Тепловая',builtin:true,stops:colorsToStops(['#2453ae','#36add2','#ffed99','#f68747','#ac2647'])},
  {id:'ocean',name:'Поверхность · Океан',builtin:true,stops:colorsToStops(['#e0f6ea','#64c7bf','#3387bb','#183674'])},
  {id:'forest',name:'Поверхность · Лес',builtin:true,stops:colorsToStops(['#472e70','#25648c','#299877','#9bcf54','#f4e058'])}
 ];
 function colorsToStops(colors){
  return colors.map((color,i)=>({pos:colors.length===1?0:Number((i/(colors.length-1)).toFixed(4)),color}))
 }
 function cloneStops(stops){return stops.map(s=>({pos:s.pos,color:s.color}))}
 function isColor(v){return typeof v==='string'&&HEX.test(v)}
 function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
 function hexRgb(hex){return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)]}
 function toHex(r,g,b){return '#'+[r,g,b].map(v=>Math.round(clamp(v,0,255)).toString(16).padStart(2,'0')).join('')}
 function defaultColors(){
  const list=(typeof PALETTE!=='undefined'&&Array.isArray(PALETTE)?PALETTE:PALETTE_FALLBACK);
  const colors=list.map((color,i)=>({id:'palette-'+i,color:color.toLowerCase(),builtin:true}));
  const seen=new Set(colors.map(c=>c.color));
  try{
   const recent=JSON.parse(localStorage.getItem('geo.objects.customColors')||'[]');
   if(Array.isArray(recent))for(const entry of recent.slice(0,10)){
    const c=String(entry?.color||'').toLowerCase();
    if(isColor(c)&&!seen.has(c)){seen.add(c);colors.push({id:'recent-'+colors.length,color:c,builtin:false})}
   }
  }catch{}
  return colors
 }
 function normalizedStops(stops){
  if(!Array.isArray(stops))return null;
  const out=[];
  for(const s of stops){
   if(!s||!isColor(s.color)||!Number.isFinite(Number(s.pos)))continue;
   out.push({pos:Number(clamp(Number(s.pos),0,1).toFixed(4)),color:String(s.color).toLowerCase()})
  }
  if(out.length<2)return null;
  out.sort((a,b)=>a.pos-b.pos);
  return out
 }
 function defaultState(){
  const colors=defaultColors(), mono=colors.find(c=>c.color==='#2563eb')||colors[0];
  return {
   version:1,
   gradients:DEFAULT_GRADIENTS.map(g=>({id:g.id,name:g.name,builtin:true,stops:cloneStops(g.stops)})),
   colors,
   assignments:{profileHeight:'profile-height',profileSlope:'profile-slope',profileMono:mono.id}
  }
 }
 function load(){
  const base=defaultState();
  try{
   const raw=JSON.parse(localStorage.getItem(STORE)||'null');
   if(!raw||raw.version!==1)return base;
   const gradients=[];
   const savedGradients=Array.isArray(raw.gradients)?raw.gradients:[];
   for(const def of DEFAULT_GRADIENTS){
    const saved=savedGradients.find(g=>g&&g.id===def.id);
    const stops=saved&&normalizedStops(saved.stops);
    gradients.push({id:def.id,name:saved&&typeof saved.name==='string'&&saved.name.trim()?saved.name.trim().slice(0,80):def.name,builtin:true,stops:stops||cloneStops(def.stops)})
   }
   for(const g of savedGradients){
    if(!g||typeof g.id!=='string'||gradients.some(x=>x.id===g.id))continue;
    const stops=normalizedStops(g.stops);
    if(!stops)continue;
    gradients.push({id:g.id,name:typeof g.name==='string'&&g.name.trim()?g.name.trim().slice(0,80):'Градиент',builtin:false,stops})
   }
   const colors=[];
   for(const def of base.colors)colors.push({...def});
   if(Array.isArray(raw.colors))for(const c of raw.colors){
    if(!c||typeof c.id!=='string'||!isColor(c.color)||colors.some(x=>x.id===c.id))continue;
    if(c.builtin)continue;
    colors.push({id:c.id,color:c.color.toLowerCase(),builtin:false})
   }
   const a=raw.assignments||{};
   const gradId=v=>gradients.some(g=>g.id===v);
   const colorId=v=>colors.some(c=>c.id===v);
   const assignments={
    profileHeight:gradId(a.profileHeight)?a.profileHeight:'profile-height',
    profileSlope:gradId(a.profileSlope)?a.profileSlope:'profile-slope',
    profileMono:colorId(a.profileMono)?a.profileMono:(colorId(base.assignments.profileMono)?base.assignments.profileMono:colors[0].id)
   };
   return {version:1,gradients,colors,assignments}
  }catch{return base}
 }
 let state=load();
 let dialog=null,selectedGradient=state.gradients[0]?.id||'profile-height',status='',pendingEmit=0;
 function persist(){try{localStorage.setItem(STORE,JSON.stringify(state))}catch{if(typeof notify==='function')notify('Не удалось сохранить библиотеку цветов')}}
 function syncAnalysis(){
  if(typeof IDW==='undefined'||!IDW.palettes)return;
  for(const [id,name] of [['thermal','Тепловая'],['ocean','Океан'],['forest','Лес']]){
   if(state.gradients.some(g=>g.id===id))IDW.palettes[id]=sampleColors(id,5)
  }
 }
 function emit(){persist();syncAnalysis();if(typeof document!=='undefined')document.dispatchEvent(new CustomEvent('colorlibrarychange',{bubbles:true}))}
 function scheduleEmit(){
  clearTimeout(pendingEmit);
  pendingEmit=setTimeout(()=>{pendingEmit=0;emit()},60)
 }
 function gradient(id){return state.gradients.find(g=>g.id===id)||null}
 function colorEntry(id){return state.colors.find(c=>c.id===id)||null}
 function stops(id){
  const g=gradient(id)||state.gradients[0];
  return g?cloneStops(g.stops):[{pos:0,color:'#1857c4'},{pos:1,color:'#ff9a6b'}]
 }
 function colorAt(stopsList,t){
  const arr=(stopsList||[]).slice().sort((a,b)=>a.pos-b.pos);
  if(!arr.length)return '#1857c4';
  const v=clamp(Number(t)||0,0,1);
  if(v<=arr[0].pos)return arr[0].color;
  if(v>=arr[arr.length-1].pos)return arr[arr.length-1].color;
  let k=0;while(k<arr.length-2&&v>arr[k+1].pos)k++;
  const a=arr[k],b=arr[k+1],f=clamp((v-a.pos)/((b.pos-a.pos)||1),0,1);
  const ca=hexRgb(a.color),cb=hexRgb(b.color);
  return toHex(ca[0]+(cb[0]-ca[0])*f,ca[1]+(cb[1]-ca[1])*f,ca[2]+(cb[2]-ca[2])*f)
 }
 function sampleColors(id,count=9){
  const arr=stops(id),n=Math.max(2,Math.min(64,Math.round(count)));
  const out=[];for(let i=0;i<n;i++)out.push(colorAt(arr,i/(n-1)));
  return out
 }
 function gradientCss(id,angle=90){
  const arr=stops(id).sort((a,b)=>a.pos-b.pos);
  return 'linear-gradient('+angle+'deg,'+arr.map(s=>s.color+' '+Math.round(s.pos*100)+'%').join(',')+')'
 }
 function assignments(){return {...state.assignments}}
 function setAssignment(key,value){
  if(!['profileHeight','profileSlope','profileMono'].includes(key))return false;
  if(key==='profileMono'){if(!colorEntry(value))return false}
  else if(!gradient(value))return false;
  state.assignments[key]=value;emit();return true
 }
 function usage(id){
  const labels=[],a=state.assignments;
  if(a.profileHeight===id)labels.push('Профиль · Высота');
  if(a.profileSlope===id)labels.push('Профиль · Уклоны');
  if(id==='weather-temp')labels.push('Погода · Температура');
  if(id==='weather-wind')labels.push('Погода · Ветер');
  if(id==='thermal')labels.push('Поверхность · Тепловая');
  if(id==='ocean')labels.push('Поверхность · Океан');
  if(id==='forest')labels.push('Поверхность · Лес');
  return labels
 }
 function colorUsage(id){
  return state.assignments.profileMono===id?['Профиль · Моно']:[]
 }
 function colorValue(id){
  if(isColor(id))return id.toLowerCase();
  return colorEntry(id)?.color||'#2563eb'
 }
 function createGradient(name,stopsList,selectIt=true){
  let baseId=selectedGradient;
  const id='g-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
  const src=normalizedStops(stopsList)||cloneStops(gradient(baseId)?.stops||stops('profile-height'));
  const g={id,name:(name||'Новый градиент').trim().slice(0,80)||'Новый градиент',builtin:false,stops:src};
  state.gradients.push(g);if(selectIt)selectedGradient=id;emit();if(dialog)render();return id
 }
 function duplicateGradient(id){
  const src=gradient(id);if(!src)return null;
  return createGradient(src.name+' (копия)',cloneStops(src.stops))
 }
 function updateGradient(id,patch){
  const g=gradient(id);if(!g)return false;
  if(patch.name!==undefined)g.name=String(patch.name).trim().slice(0,80)||'Градиент';
  if(patch.stops!==undefined){const s=normalizedStops(patch.stops);if(!s)return false;g.stops=s}
  scheduleEmit();return true
 }
 function resetGradient(id){
  const def=DEFAULT_GRADIENTS.find(g=>g.id===id),g=gradient(id);if(!def||!g)return false;
  g.name=def.name;g.stops=cloneStops(def.stops);emit();if(dialog)render();return true
 }
 function deleteGradient(id){
  const g=gradient(id);if(!g)return {ok:false,error:'Градиент не найден'};
  if(g.builtin)return {ok:false,error:'Встроенный градиент нельзя удалить — можно изменить или сделать копию'};
  const used=usage(id);if(used.length)return {ok:false,error:'Градиент используется: '+used.join(', ')};
  state.gradients=state.gradients.filter(x=>x.id!==id);
  if(selectedGradient===id)selectedGradient=state.gradients[0]?.id||'profile-height';
  emit();if(dialog)render();return {ok:true}
 }
 function createColor(value){
  const color=String(value||'').trim().toLowerCase();
  if(!isColor(color))return {ok:false,error:'Цвет должен быть в формате #RRGGBB'};
  const existing=state.colors.find(c=>c.color===color);
  if(existing)return {ok:true,id:existing.id,existing:true};
  const id='c-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6);
  state.colors.push({id,color,builtin:false});emit();if(dialog)render();return {ok:true,id}
 }
 function deleteColor(id){
  const c=colorEntry(id);if(!c)return {ok:false,error:'Цвет не найден'};
  if(c.builtin)return {ok:false,error:'Базовый цвет палитры нельзя удалить'};
  const used=colorUsage(id);if(used.length)return {ok:false,error:'Цвет используется: '+used.join(', ')};
  state.colors=state.colors.filter(x=>x.id!==id);
  if(state.assignments.profileMono===id)state.assignments.profileMono=state.colors[0].id;
  emit();if(dialog)render();return {ok:true}
 }

 // ---------- UI ----------
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
 function buildDialog(){
  const dlg=el('dialog','colorLibrary');
  dlg.id='colorLibrary';
  dlg.setAttribute('aria-labelledby','clTitle');
  const head=el('div','clHead');
  const titles=el('div','clTitles');
  titles.append(el('h2','','Цвета и градиенты'),el('small','','Градиенты профиля, погоды и поверхностей; здесь же — свои цвета и подсказки, где что применяется'));
  titles.firstChild.id='clTitle';
  const close=el('button','clClose','×');close.type='button';close.setAttribute('aria-label','Закрыть библиотеку');close.title='Закрыть';
  head.append(titles,close);
  const body=el('div','clBody');
  const side=el('div','clSide');
  const gTitle=el('div','clSideTitle', 'Градиенты');
  const newGrad=el('button','clMiniBtn','+ Новый');newGrad.type='button';newGrad.id='clNewGradient';
  gTitle.append(newGrad);
  const gList=el('div','clGradientList');gList.id='clGradientList';
  const gHint=el('div','clHint','Градиент — плавный переход цветов. Нажмите на строку, чтобы изменить его точки и цвета.');
  const cTitle=el('div','clSideTitle','Цвета');
  const cHint=el('div','clHint','Нажмите цвет, чтобы назначить его режиму «Моно». Свои цвета можно добавлять и удалять.');
  const cList=el('div','clColorList');cList.id='clColorList';
  const addForm=el('form','clAddColor');
  addForm.append(el('span','clFormLabel','Добавить свой цвет'));
  const colorInput=el('input');colorInput.type='color';colorInput.value='#2563eb';colorInput.id='clNewColor';colorInput.setAttribute('aria-label','Новый цвет');
  const hexInput=el('input','clHex');hexInput.id='clNewColorHex';hexInput.value='#2563eb';hexInput.maxLength=7;hexInput.spellcheck=false;hexInput.setAttribute('aria-label','HEX нового цвета');
  const addBtn=el('button','clMiniBtn','Добавить');addBtn.type='submit';
  addForm.append(colorInput,hexInput,addBtn);
  side.append(gTitle,gHint,gList,cTitle,cHint,cList,addForm);
  const main=el('main','clMain');
  const assign=el('section','clAssign');
  assign.append(el('h3','','Цвета графиков профиля'),el('div','clHint','Выберите градиент для режима «Высота», градиент раскраски для «Уклонов» и цвет для «Моно». Изменения сразу применяются к графику.'));
  const selects={};
  for(const [key,label] of [['profileHeight','Высота — градиент'],['profileSlope','Уклоны — раскраска'],['profileMono','Моно — цвет']]){
   const row=el('label','clAssignRow');
   row.append(el('span','',label));
   const select=el('select');select.id='clAssign'+key;select.dataset.assign=key;row.append(select);assign.append(row);selects[key]=select
  }
  const editor=el('section','clEditor');
  const edHead=el('div','clEditorHead');
  const nameInput=el('input','clName');nameInput.id='clGradName';nameInput.maxLength=80;nameInput.placeholder='Название градиента';nameInput.setAttribute('aria-label','Название градиента');
  const dupBtn=el('button','clBtn','Дублировать');dupBtn.type='button';dupBtn.id='clDuplicateGradient';dupBtn.title='Создать копию выбранного градиента для редактирования';
  const resetBtn=el('button','clBtn','Сбросить');resetBtn.type='button';resetBtn.id='clResetGradient';resetBtn.title='Вернуть встроенные цвета и название';
  const delBtn=el('button','clBtn danger','Удалить');delBtn.type='button';delBtn.id='clDeleteGradient';
  edHead.append(nameInput,dupBtn,resetBtn,delBtn);
  const preview=el('div','clPreview');preview.id='clPreview';
  const stopsBox=el('div','clStops');stopsBox.id='clStops';
  const addStop=el('button','clBtn clAddStop','+ Добавить точку градиента');addStop.type='button';addStop.id='clAddStop';addStop.title='Добавить новую точку на середине самого широкого участка';
  const usageBox=el('div','clUsage');
  usageBox.append(el('strong','','Где используется этот градиент'),el('div','clUsageList'),el('div','clUsageNote clHint'));
  editor.append(edHead,el('span','clFieldLabel','Предпросмотр градиента'),preview,el('span','clFieldLabel','Точки градиента'),el('div','clHint','Ползунок задаёт положение точки на шкале 0–100%, рядом — цвет и его HEX-код. Кнопка «×» удаляет точку, если их больше двух.'),stopsBox,addStop,usageBox);
  const statusEl=el('div','clStatus');statusEl.id='clStatus';statusEl.setAttribute('role','status');
  main.append(assign,editor,statusEl);
  body.append(side,main);dlg.append(head,body);document.body.append(dlg);
  let pendingName=false;
  close.onclick=()=>dlg.close();
  newGrad.onclick=()=>{status='';createGradient('Новый градиент '+state.gradients.length,cloneStops(gradient(selectedGradient)?.stops||stops('profile-height')))};
  dupBtn.onclick=()=>{status='';duplicateGradient(selectedGradient)};
  delBtn.onclick=()=>{const res=deleteGradient(selectedGradient);status=res.ok?'':res.error;if(dialog)render()};
  resetBtn.onclick=()=>{const def=DEFAULT_GRADIENTS.find(g=>g.id===selectedGradient);if(def){resetGradient(selectedGradient);status=''}};
  nameInput.oninput=()=>{const g=gradient(selectedGradient);if(!g)return;g.name=nameInput.value.trim().slice(0,80)||'Градиент';scheduleEmit();renderList()};
  nameInput.onchange=()=>{const g=gradient(selectedGradient);if(!g)return;g.name=nameInput.value.trim().slice(0,80)||'Градиент';nameInput.value=g.name;scheduleEmit();renderList()};
  addStop.onclick=()=>{
   const g=gradient(selectedGradient);if(!g)return;
   const arr=cloneStops(g.stops).sort((a,b)=>a.pos-b.pos);
   let best=0,bestGap=-1;for(let i=0;i<arr.length-1;i++){const gap=arr[i+1].pos-arr[i].pos;if(gap>bestGap){bestGap=gap;best=i}}
   const a=arr[best],b=arr[best+1],pos=Number(((a.pos+b.pos)/2).toFixed(4));
   g.stops.push({pos,color:colorAt(arr,pos)});g.stops=normalizedStops(g.stops)||g.stops;
   emit();render()
  };
  for(const key of Object.keys(selects)){
   selects[key].onchange=()=>{if(setAssignment(key,selects[key].value)){status='';renderList();renderUsage()}}
  }
  colorInput.oninput=()=>{hexInput.value=colorInput.value};
  hexInput.oninput=()=>{if(isColor(hexInput.value))colorInput.value=hexInput.value.toLowerCase()};
  addForm.onsubmit=e=>{
   e.preventDefault();const res=createColor(hexInput.value);
   if(!res.ok){status=res.error;renderStatus();return}
   status=res.existing?'Такой цвет уже есть в библиотеке':'';render()
  };
  gList.addEventListener('click',e=>{const b=e.target.closest('[data-grad-id]');if(b){selectedGradient=b.dataset.gradId;status='';render()}});
  cList.addEventListener('click',e=>{
   const del=e.target.closest('[data-color-del]');
   if(del){const res=deleteColor(del.dataset.colorDel);status=res.ok?'':res.error;render();return}
   const b=e.target.closest('[data-color-id]');if(b){if(setAssignment('profileMono',b.dataset.colorId)){status='';render()}}
  });
  return dlg
 }
 function renderStatus(){if(!dialog)return;const s=dialog.querySelector('#clStatus');if(s)s.textContent=status||''}
 function renderList(){
  if(!dialog)return;
  const gList=dialog.querySelector('#clGradientList');if(gList){
   gList.replaceChildren();
   const active=document.activeElement;
   for(const g of state.gradients){
    const b=el('button','clGradItem'+(g.id===selectedGradient?' on':''));
    b.type='button';b.dataset.gradId=g.id;
    const prev=el('i','clGradPreview');prev.style.background=gradientCss(g.id,90);
    const meta=el('span','clGradMeta');
    const name=el('strong','',g.name);
    const uses=usage(g.id);
    const sub=el('small','',g.builtin?'встроенный':'свой'+(uses.length?' · '+uses.length+' исп.':''));
    meta.append(name,sub);b.append(prev,meta);gList.append(b)
   }
   if(active&&active.id==='clGradName'){const n=dialog.querySelector('#clGradName');if(n)n.focus()}
  }
  const cList=dialog.querySelector('#clColorList');if(cList){
   cList.replaceChildren();
   for(const c of state.colors){
    const wrap=el('span','clColorItem'+(state.assignments.profileMono===c.id?' on':''));
    const b=el('button','clColorSwatch');b.type='button';b.dataset.colorId=c.id;b.style.background=c.color;
    const uses=colorUsage(c.id);b.title=c.color+(uses.length?' · используется: '+uses.join(', '):'');b.setAttribute('aria-label','Цвет '+c.color+(uses.length?', используется: '+uses.join(', '):''));
    wrap.append(b);
    if(!c.builtin){const del=el('button','clColorDel','×');del.type='button';del.dataset.colorDel=c.id;del.title='Удалить цвет';del.setAttribute('aria-label','Удалить цвет '+c.color);wrap.append(del)}
    cList.append(wrap)
   }
  }
  for(const key of ['profileHeight','profileSlope','profileMono']){
   const sel=dialog.querySelector('#clAssign'+key);if(!sel)continue;
   sel.replaceChildren();
   if(key==='profileMono'){
    for(const c of state.colors)sel.add(new Option(c.color+(c.builtin?'':' · свой'),c.id))
   }else{
    for(const g of state.gradients)sel.add(new Option(g.name,g.id))
   }
   sel.value=state.assignments[key]
  }
 }
 function renderUsage(){
  if(!dialog)return;
  const box=dialog.querySelector('.clUsageList');if(!box)return;
  box.replaceChildren();
  const g=gradient(selectedGradient),list=usage(selectedGradient);
  if(!list.length){box.append(el('span','clMuted','Нигде не используется'))}
  else for(const label of list)box.append(el('span','clBadge',label));
  const note=dialog.querySelector('.clUsageNote');
  if(note)note.textContent=!list.length
   ?(g?.builtin?'Нигде не используется. Встроенный градиент защищён от удаления; его можно изменить или сдублировать.':'Нигде не используется — этот градиент можно удалить.')
   :(g?.builtin?'Встроенный градиент защищён от удаления; его можно изменить или сдублировать.':'Чтобы удалить градиент, сначала выберите другой градиент в режимах профиля (или в погоде/поверхностях).')
 }
 function renderStops(){
  if(!dialog)return;
  const box=dialog.querySelector('#clStops');if(!box)return;
  box.replaceChildren();
  const g=gradient(selectedGradient);if(!g)return;
  const head=el('div','clStopsHead');
  for(const text of ['Ползунок','Поз.','Цвет','HEX',''])head.append(el('span','',text));
  box.append(head);
  const arr=cloneStops(g.stops).sort((a,b)=>a.pos-b.pos);
  const updateStops=()=>{g.stops=normalizedStops(arr);updatePreview();scheduleEmit();renderList()};
  arr.forEach((stop,index)=>{
   const row=el('div','clStopRow');
   const range=el('input');range.type='range';range.min='0';range.max='100';range.step='1';range.value=String(Math.round(stop.pos*100));range.setAttribute('aria-label','Позиция точки '+(index+1));
   const pos=el('span','clStopPos',Math.round(stop.pos*100)+'%');
   const color=el('input');color.type='color';color.value=stop.color;color.setAttribute('aria-label','Цвет точки '+(index+1));
   const hex=el('input','clHex');hex.value=stop.color;hex.maxLength=7;hex.spellcheck=false;hex.setAttribute('aria-label','HEX точки '+(index+1));
   const del=el('button','clStopDel','×');del.type='button';del.title='Удалить точку';del.setAttribute('aria-label','Удалить точку '+(index+1));
   del.disabled=arr.length<=2;
   range.oninput=()=>{stop.pos=Number((Number(range.value)/100).toFixed(4));pos.textContent=range.value+'%';updateStops()};
   range.onchange=()=>{arr.sort((a,b)=>a.pos-b.pos);emit();renderStops();renderPreview()};
   color.oninput=()=>{stop.color=color.value.toLowerCase();hex.value=stop.color;updateStops()};
   hex.oninput=()=>{if(isColor(hex.value)){stop.color=hex.value.toLowerCase();color.value=stop.color;updateStops()}};
   hex.onchange=()=>{if(!isColor(hex.value)){hex.value=stop.color}else{stop.color=hex.value.toLowerCase();color.value=stop.color;updateStops()}};
   del.onclick=()=>{if(arr.length<=2)return;arr.splice(index,1);g.stops=normalizedStops(arr);emit();renderStops();renderPreview();renderList();renderUsage()};
   row.append(range,pos,color,hex,del);box.append(row)
  })
 }
 function updatePreview(){
  if(!dialog)return;
  const p=dialog.querySelector('#clPreview');if(p)p.style.background=gradientCss(selectedGradient,90)
 }
 function renderPreview(){
  if(!dialog)return;
  updatePreview();renderStops();renderUsage()
 }
 function render(){
  if(!dialog)return;
  if(!gradient(selectedGradient))selectedGradient=state.gradients[0]?.id||'profile-height';
  const g=gradient(selectedGradient);
  renderList();
  const name=dialog.querySelector('#clGradName');if(name&&document.activeElement!==name)name.value=g?.name||'';
  const del=dialog.querySelector('#clDeleteGradient'),reset=dialog.querySelector('#clResetGradient');
  if(del){del.disabled=!!g?.builtin;del.title=g?.builtin?'Встроенный градиент защищён от удаления — создайте копию':'Удалить выбранный градиент'}
  if(reset)reset.hidden=!g?.builtin;
  renderPreview();renderStatus()
 }
 function open(focus){
  if(!dialog)dialog=buildDialog();
  if(!dialog.open)dialog.showModal();
  if(gradient(focus?.gradientId)){
   selectedGradient=focus.gradientId;render();
   dialog.querySelector('.clGradItem.on')?.scrollIntoView({block:'nearest'})
  }
  else if(focus==='profile'){selectedGradient=state.assignments.profileHeight;render();const t=dialog.querySelector('#clAssignprofileHeight');if(t)t.focus({preventScroll:true})}
  else render()
 }
 function bindSettings(){
  const b=document.getElementById('openColorLibrary');
  if(b&&!b.dataset.clBound){b.dataset.clBound='1';b.onclick=()=>open()}
 }
 if(typeof document!=='undefined'){
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindSettings);else bindSettings()
 }
 return {
  open,hasGradient:id=>!!gradient(id),stops,colorAt,sampleColors,gradientCss,colorValue,
  list:()=>state.gradients.map(g=>({...g,stops:cloneStops(g.stops)})),
  colors:()=>state.colors.map(c=>({...c})),assignments,setAssignment,usage,colorUsage,
  createGradient,duplicateGradient,updateGradient,resetGradient,deleteGradient,createColor,deleteColor,
  _syncAnalysis:syncAnalysis
 }
})();
