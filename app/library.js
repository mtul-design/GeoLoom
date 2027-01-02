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
 const ms=r.kind==='pin'?rowMeasurements(r):[];
 const measSig=ms.map(m=>m.typeId+':'+m.value).join('|');
 const key=measSig+'|'+(typeOf(r.typeId)?.name||'')+'|'+(options.units||'metric')+'|'+(options.notation||'decimal')+'|'+options.precision;
 const cached=rowCache.get(r);
 if(cached&&cached.key===key)return cached;
 const kind=kindLabel(r),m={key,kind,sub:'',search:'',extra:''};
 if(r.kind==='pin'){
  if(ms.length){
   const names=ms.map(m=>typeOf(m.typeId)?.name||'');
   m.extra=ms.map((m,i)=>m.value+' '+names[i]).join(' ')+' '+names.join(' ');
   m.sub=ms[0].value+' · '+names[0]+(ms.length>1?' · +'+(ms.length-1):'')+' · '+format(r.pts[0]);
  }else m.sub=format(r.pts[0]);
 }else if(isShape(r))m.sub=shapeSummary(r);
 else{
  const {total}=lineMetrics(r.pts);
  m.sub=kind+' · '+formatDistance(total)+' · '+r.pts.length+' т.';
 }
 m.sub=(r.folder?r.folder+' · ':'')+m.sub;
 m.search=[r.name,r.folder,r.note,kind,m.sub,format(r.pts[0]),m.extra].join(' ').toLowerCase();
 rowCache.set(r,m);
 return m
}
async function locate(r){
 if(!r||r.deleted)return;
 if(typeof logEvent==='function')logEvent('info','library','Переход к объекту',{id:r.id,kind:r.kind});
 const layer=layerOf(r.layerId),folder=r.folderId?folderOf(r.folderId):null;
 if(layer?.hidden||folder?.hidden){notify('Слой или папка скрыты — включите видимость в списке');return}
 if(r.hidden&&!await patch(r,{hidden:false}))return;
 if(!$('mine').checked){$('mine').checked=true;applyLayers()}
 if(editId&&editId!==r.id){
  if(writing||vertexDrag||GeoScene.dragging()){notify('Сначала завершите редактирование');return}
  resetEditor()
 }
 selected=r.id;syncEditUI();draw();renderLibrary();
 if(r.kind==='pin'||isShape(r))map.flyTo({center:r.pts[0],zoom:Math.max(map.getZoom(),isShape(r)?14:6),duration:700});
 else{
  const bounds=new maplibregl.LngLatBounds();let lng=r.pts[0][0];for(const pt of r.pts){lng+=((pt[0]-lng+540)%360+360)%360-180;bounds.extend([lng,pt[1]])}
  map.fitBounds(bounds,{padding:64,maxZoom:8,duration:800})
 }
}
function action(key,title,fn){
 const b=document.createElement('button');b.type='button';b.title=title;b.setAttribute('aria-label',title);b.append(icon(key));b.onclick=fn;return b
}

/* My objects drawer: tree, selection, filter, organizer */
let libView='list',libSelectionMode=false,libOrgNewLayer=false,libOrgNewFolder=null,libPopBusy=false;
const libCollapsed=new Set();
const libPopEl=document.createElement('div');
libPopEl.id='libPop';libPopEl.className='pop-menu';libPopEl.hidden=true;libPopEl.setAttribute('role','dialog');
document.body.append(libPopEl);
const libEsc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const libIconHtml=key=>{const el=icon(key);el.classList.add('ic');return el.outerHTML};
const libSourceLayers=()=>book.layers.filter(l=>!l.deleted&&!l.analysis);
const libFoldersOf=layerId=>book.folders.filter(f=>!f.deleted&&f.layerId===layerId);
const libFolderOfRow=r=>{const f=r.folderId?folderOf(r.folderId):null;return f&&!f.deleted&&f.layerId===r.layerId?f:null};
const libEffHidden=r=>!!(r.hidden||layerOf(r.layerId)?.hidden||(r.folderId&&folderOf(r.folderId)?.hidden));
const libPool=()=>rows.filter(r=>!!r.deleted===bin);
const libCountLayer=(id,pool=libPool())=>pool.filter(r=>r.layerId===id).length;
const libCountFolder=(id,pool=libPool())=>pool.filter(r=>r.folderId===id).length;
const libCountNoFolder=(layerId,pool=libPool())=>pool.filter(r=>r.layerId===layerId&&!libFolderOfRow(r)).length;
function libRowSub(r){
 const sub=rowMetrics(r).sub,prefix=(r.folder||'')+' · ';
 return r.folder&&sub.startsWith(prefix)?sub.slice(prefix.length):sub
}
function libTokenLabel(token){
 if(!token)return 'Все папки';
 if(token.startsWith('L:'))return layerOf(token.slice(2))?.name||'Все папки';
 if(token.startsWith('F:'))return folderOf(token.slice(2))?.name||'Все папки';
 if(token.startsWith('N:'))return 'Без папки';
 return 'Все папки';
}
function libTokenTitle(token){
 if(!token)return 'Фильтр по папкам: все объекты';
 if(token.startsWith('L:'))return 'Слой: '+(layerOf(token.slice(2))?.name||'');
 if(token.startsWith('N:'))return 'Слой: '+(layerOf(token.slice(2))?.name||'')+' / Без папки';
 if(token.startsWith('F:')){const f=folderOf(token.slice(2));return f?('Слой: '+(layerOf(f.layerId)?.name||'')+' / '+f.name):'Фильтр по папкам'}
 return 'Фильтр по папкам';
}
function libDestMatches(r){
 const v=$('group').value;if(!v)return true;
 if(v.startsWith('L:'))return r.layerId===v.slice(2);
 if(v.startsWith('F:'))return r.folderId===v.slice(2);
 if(v.startsWith('N:'))return r.layerId===v.slice(2)&&!libFolderOfRow(r);
 return true
}
function libSetGroup(token){$('group').value=token}
function syncGroupSelect(pool){
 const group=$('group'),old=group.value,tokens=[''];
 for(const l of libSourceLayers()){
  tokens.push('L:'+l.id);
  for(const f of libFoldersOf(l.id))tokens.push('F:'+f.id);
  tokens.push('N:'+l.id);
 }
 group.replaceChildren(...tokens.map(v=>new Option(libTokenLabel(v),v)));
 group.value=tokens.includes(old)?old:'';
 const label=libTokenLabel(group.value);
 $('folderFilterLabel').textContent=label;
 $('folderFilterBtn').title='Фильтр по папкам: '+label;
 $('folderFilterBtn').classList.toggle('on',!!group.value);
}
function libMatchesQuery(r,q){
 if(!q)return true;
 if(rowMetrics(r).search.includes(q))return true;
 return (layerOf(r.layerId)?.name||'').toLowerCase().includes(q)||(libFolderOfRow(r)?.name||'').toLowerCase().includes(q)
}

/* Fixed popovers */
let libPopAnchor=null,libPopKey='',libPopCtx=null;
function libIsPopOpen(){return !libPopEl.hidden}
function libFocusPop(){
 if(libPopKey==='form')return;
 requestAnimationFrame(()=>{if(libPopEl.hidden)return;const t=libPopEl.querySelector('button:not(:disabled),input,select');t?.focus()});
}
function libOpenPop(anchor,key,ctx={}){
 if(libIsPopOpen()&&libPopAnchor===anchor&&libPopKey===key){libClosePop(true);return false}
 libPopAnchor=anchor;libPopKey=key;libPopCtx=ctx;
 anchor?.setAttribute?.('aria-expanded','true');
 libPopEl.className='pop-menu'+(ctx.wide?' wide':'');libPopEl.hidden=false;
 libRenderPop();libPositionPop();libFocusPop();return true
}
function libSetPop(key,ctx={}){
 libPopKey=key;libPopCtx=ctx;
 libPopAnchor?.setAttribute?.('aria-expanded',String(key==='layerToFolder'));
 libPopEl.className='pop-menu'+(ctx.wide?' wide':'');libRenderPop();libPositionPop();libFocusPop();
}
function libClosePop(restore=false){
 if(libPopEl.hidden)return;
 libPopEl.hidden=true;libPopEl.replaceChildren();
 const anchor=libPopAnchor;libPopAnchor=null;libPopKey='';libPopCtx=null;
 anchor?.setAttribute?.('aria-expanded','false');
 if(restore&&anchor&&document.contains(anchor))anchor.focus()
}
function libPositionPop(){
 if(libPopEl.hidden||!libPopAnchor||!document.contains(libPopAnchor))return;
 const r=libPopAnchor.getBoundingClientRect(),w=libPopEl.offsetWidth,h=libPopEl.offsetHeight;
 libPopEl.style.left=Math.min(Math.max(8,r.left),Math.max(8,innerWidth-w-8))+'px';
 let top=r.bottom+6;
 if(top+h>innerHeight-8)top=Math.max(8,r.top-h-6);
 libPopEl.style.top=top+'px'
}
function libRenderPop(){
 if(libPopEl.hidden)return;
 libPopEl.replaceChildren();
 switch(libPopKey){
  case 'filter':libBuildFilterPop();break;
  case 'layerMenu':libBuildLayerMenu(libPopCtx.layerId);break;
  case 'folderMenu':libBuildFolderMenu(libPopCtx.folderId);break;
  case 'pickLayer':libBuildPickLayerPop(libPopCtx.folderId);break;
  case 'layerToFolder':libBuildLayerToFolderPop(libPopCtx.layerId);break;
  case 'selDest':libBuildSelDestPop();break;
  case 'form':libBuildFormPop();break;
  case 'confirm':libBuildConfirmPop();break;
 }
}
function libPopTitle(text){
 const el=document.createElement('div');el.className='pop-title';el.textContent=text;libPopEl.append(el);return el
}
function libSep(){const s=document.createElement('div');s.className='pop-sep';libPopEl.append(s)}
function libPickItem(html,onClick,{cls='',on=false,disabled=false,title='',check=true}={}){
 const b=document.createElement('button');b.type='button';
 b.className='pick-item'+(on?' on':'')+(cls?' '+cls:'')+(check?'':' no-check');
 b.disabled=disabled;if(title)b.title=title;
 b.innerHTML=(check?`<span class="pick-check">${libIconHtml('check')}</span>`:'')+html;
 if(!disabled)b.onclick=e=>{e.stopPropagation();onClick?.(e)};
 return b
}
function libShowForm(title,opts){libSetPop('form',{...opts,title})}
function libShowConfirm(title,text,label,onConfirm){libSetPop('confirm',{title,text,label,onConfirm,wide:true})}
function libBuildFormPop(){
 const c=libPopCtx;
 libPopTitle(c.title||'');
 const form=document.createElement('form');form.className='pick-create';
 let html='';
 if(c.select)html+=`<select id="libPopSelect" aria-label="${libEsc(c.selectLabel||'Слой')}">${c.select.map(([id,name])=>`<option value="${libEsc(id)}">${libEsc(name)}</option>`).join('')}</select>`;
 html+=`<div class="pick-create-row"><input id="libPopInput" maxlength="100" autocomplete="off" placeholder="${libEsc(c.placeholder||'Название')}" aria-label="${libEsc(c.placeholder||'Название')}" value="${libEsc(c.value||'')}"><button type="submit">${libEsc(c.submit||'Создать')}</button></div>`;
 form.innerHTML=html;libPopEl.append(form);
 const input=form.querySelector('#libPopInput'),submitBtn=form.querySelector('button[type=submit]'),select=form.querySelector('#libPopSelect');
 if(c.select&&c.selected!=null)select.value=c.selected;
 form.onsubmit=async e=>{
  e.preventDefault();if(libPopBusy)return;libPopBusy=true;submitBtn.disabled=true;
  try{
   const res=await c.onSubmit(input.value.trim(),select?select.value:null);
   if(typeof res==='string'&&res){input.setAttribute('aria-invalid','true');notify(res);input.focus();input.select();return}
   if(res)libClosePop(true)
  }catch(error){notify(error?.message||'Не удалось сохранить')}
  finally{libPopBusy=false;if(document.contains(submitBtn))submitBtn.disabled=false}
 };
 input.oninput=()=>input.removeAttribute('aria-invalid');
 input.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();libClosePop(true)}};
 requestAnimationFrame(()=>{if(document.contains(input)){input.focus();if(c.value)input.select()}})
}
function libBuildConfirmPop(){
 const c=libPopCtx,box=document.createElement('div');box.className='pop-confirm';
 box.innerHTML=`<div class="ci">${libIconHtml('trash')}</div><strong>${libEsc(c.title||'Удалить?')}</strong><p>${libEsc(c.text||'')}</p><div class="confirm-actions"><button type="button" id="libPopCancel">Отмена</button><button type="button" class="delete" id="libPopConfirmBtn">${libEsc(c.label||'Удалить')}</button></div>`;
 libPopEl.append(box);
 box.querySelector('#libPopCancel').onclick=()=>libClosePop(true);
 box.querySelector('#libPopConfirmBtn').onclick=async()=>{const fn=c.onConfirm;libClosePop();if(libPopBusy)return;libPopBusy=true;try{await fn?.()}finally{libPopBusy=false}};
}

/* Popover contents */
function libBuildFilterPop(){
 const pool=libPool();
 libPopTitle('Фильтр по папкам');
 libPopEl.append(libPickItem(`<span class="pick-name">Все объекты</span><span class="pick-count">${pool.length}</span>`,()=>{libSetGroup('');libClosePop();renderLibrary()},{on:!$('group').value}));
 libSep();
 for(const l of libSourceLayers()){
  libPopEl.append(libPickItem(`${libIconHtml('layers')}<span class="pick-name">${libEsc(l.name)}</span><span class="pick-count">${libCountLayer(l.id,pool)}</span>`,()=>{libSetGroup('L:'+l.id);libClosePop();renderLibrary()},{cls:'pick-layer',on:$('group').value==='L:'+l.id,title:'Все объекты слоя'}));
  for(const f of libFoldersOf(l.id))libPopEl.append(libPickItem(`<span class="pick-name">${libEsc(f.name)}</span><span class="pick-count">${libCountFolder(f.id,pool)}</span>`,()=>{libSetGroup('F:'+f.id);libClosePop();renderLibrary()},{cls:'pick-sub',on:$('group').value==='F:'+f.id,title:l.name+' / '+f.name}));
  libPopEl.append(libPickItem(`<span class="pick-name">Без папки</span><span class="pick-count">${libCountNoFolder(l.id,pool)}</span>`,()=>{libSetGroup('N:'+l.id);libClosePop();renderLibrary()},{cls:'pick-sub',on:$('group').value==='N:'+l.id,title:l.name+' / Без папки'}));
 }
 libSep();
 libPopEl.append(libPickItem(`${libIconHtml('layers')}<span class="pick-name">Слои и папки…</span>`,()=>{libClosePop();openOrganizer()},{check:false}));
}
function libBuildLayerMenu(layerId){
 const l=layerOf(layerId);if(!l||l.deleted){libClosePop();return}
 libPopTitle(l.name);
 const otherTargets=libSourceLayers().filter(x=>x!==l&&!x.locked&&!x.hidden);
 pop: {
  libPopEl.append(libPickItem(`${libIconHtml('plus')}<span class="pick-name">Новая папка…</span>`,()=>{
   libShowForm('Новая папка · '+l.name,{placeholder:'Название папки',submit:'Создать',onSubmit:async value=>{
    const res=await libCreateFolderInLayer(l.id,value);if(typeof res==='string')return res;
    libCollapsed.delete('layer:'+l.id);libOrgNewLayer=false;libOrgNewFolder=null;notify(`Папка «${value}» создана`);renderLibrary();return true
   }});
  },{cls:'pick-new',check:false,disabled:!!(l.locked||l.analysis||l.hidden),title:l.locked?'Слой заблокирован':l.analysis?'Слой анализа':l.hidden?'Сначала покажите слой':''}));
  libPopEl.append(libPickItem(`${libIconHtml('edit')}<span class="pick-name">Переименовать…</span>`,()=>{
   libShowForm('Переименовать слой',{value:l.name,placeholder:'Название слоя',submit:'Сохранить',onSubmit:async value=>{
    const err=await libRenameLayer(l,value);if(err!==true)return err;notify('Слой переименован');return true
   }});
  },{check:false,disabled:!!l.locked,title:l.locked?'Слой заблокирован':''}));
  libPopEl.append(libPickItem(`${libIconHtml(l.hidden?'eye':'hidden')}<span class="pick-name">${l.hidden?'Показать слой':'Скрыть слой'}</span>`,()=>libToggleLayerHidden(l),{check:false}));
  libPopEl.append(libPickItem(`${libIconHtml(l.locked?'unlock':'lock')}<span class="pick-name">${l.locked?'Разблокировать слой':'Заблокировать слой'}</span>`,()=>libToggleLayerLocked(l),{check:false}));
  const live=book.layers.filter(x=>!x.deleted),i=live.indexOf(l);
  libPopEl.append(libPickItem('<span class="pick-name">Выше</span>',()=>libMoveLayerBy(l,-1),{check:false,disabled:i<=0}));
  libPopEl.append(libPickItem('<span class="pick-name">Ниже</span>',()=>libMoveLayerBy(l,1),{check:false,disabled:i<0||i>=live.length-1}));
  if(!l.analysis){
   const why=l.locked?'Слой заблокирован':otherTargets.length?'':'Нужен ещё один доступный слой';
   libPopEl.append(libPickItem(`${libIconHtml('folder')}<span class="pick-name">Превратить в папку…</span>`,()=>libSetPop('layerToFolder',{layerId:l.id}),{check:false,disabled:!!why,title:why}));
  }
  libSep();
  const n=rows.filter(r=>!r.deleted&&r.layerId===l.id).length,fCount=book.folders.filter(f=>!f.deleted&&f.layerId===l.id).length;
  libPopEl.append(libPickItem(`${libIconHtml('trash')}<span class="pick-name">Удалить слой…</span>`,()=>{
   libShowConfirm(`Удалить слой «${l.name}»?`,n?`Объекты слоя (${n}) и его папки (${fCount}) переместятся в корзину.`:'Слой будет перемещён в корзину.', 'Удалить слой',async()=>{
    const ok=await trashLayer(l);
    if(ok&&libView==='organizer')renderLibrary();
   });
  },{cls:'danger',check:false,disabled:!!l.locked,title:l.locked?'Сначала снимите замок':''}));
 }
}
function libBuildFolderMenu(folderId){
 const f=folderOf(folderId);if(!f||f.deleted){libClosePop();return}
 const l=layerOf(f.layerId),locked=!!l?.locked;
 libPopTitle((l?.name||'')+' / '+f.name);
 libPopEl.append(libPickItem(`${libIconHtml('edit')}<span class="pick-name">Переименовать…</span>`,()=>{
  libShowForm('Переименовать папку',{value:f.name,placeholder:'Название папки',submit:'Сохранить',onSubmit:async value=>{
   const err=await libRenameFolder(f,value);if(err!==true)return err;notify('Папка переименована');return true
  }});
 },{check:false,disabled:locked,title:locked?'Слой заблокирован':''}));
 const others=libSourceLayers().filter(x=>x!==l);
 libPopEl.append(libPickItem(`${libIconHtml('layers')}<span class="pick-name">Переместить в слой…</span>`,()=>libSetPop('pickLayer',{folderId:f.id}),{check:false,disabled:!!(locked||!others.length),title:locked?'Слой заблокирован':!others.length?'Других слоёв нет':''}));
 libPopEl.append(libPickItem(`${libIconHtml('layers')}<span class="pick-name">Превратить в слой</span>`,async()=>{
  const target=f;libClosePop();await convertFolderToLayer(target.id)
 },{check:false,disabled:locked,title:locked?'Слой заблокирован':(liveLayerName(f.name)?'Слой с таким названием уже есть — переименуйте папку':'')}));
 libPopEl.append(libPickItem(`${libIconHtml(f.hidden?'eye':'hidden')}<span class="pick-name">${f.hidden?'Показать папку':'Скрыть папку'}</span>`,()=>libToggleFolderHidden(f),{check:false}));
 libSep();
 const n=rows.filter(r=>!r.deleted&&r.folderId===f.id).length;
 libPopEl.append(libPickItem(`${libIconHtml('trash')}<span class="pick-name">Удалить папку…</span>`,()=>{
  libShowConfirm(`Удалить папку «${f.name}»?`,n?`Объекты папки (${n}) останутся в слое «${l?.name||''}» без папки.`:'Папка пуста и будет удалена.','Удалить папку',async()=>{await detachFolder(f.id);if(libView==='organizer')renderLibrary()});
 },{cls:'danger',check:false,disabled:locked,title:locked?'Сначала снимите замок':''}));
}
function libBuildPickLayerPop(folderId){
 const f=folderOf(folderId);if(!f||f.deleted){libClosePop();return}
 libPopTitle('Перенести «'+f.name+'» в слой');
 const others=libSourceLayers().filter(l=>l.id!==f.layerId);
 if(!others.length)libPopEl.append(libPickItem('<span class="pick-name">Других слоёв нет</span>',null,{disabled:true,check:false}));
 for(const l of others){
  const disabled=!!(l.locked||l.hidden);
  libPopEl.append(libPickItem(`${libIconHtml('layers')}<span class="pick-name">${libEsc(l.name)}</span>${l.locked||l.hidden?`<span class="pick-count">${libIconHtml(l.locked?'lock':'hidden')}</span>`:''}`,async()=>{
   const ok=await moveFolderToLayer(f.id,l.id);if(ok)libClosePop()
  },{check:false,disabled,title:disabled?(l.locked?'Слой заблокирован':'Слой скрыт'):'Перенести в «'+l.name+'»'}));
 }
 libSep();
 libPopEl.append(libPickItem(`${libIconHtml('left')}<span class="pick-name">Назад</span>`,()=>libSetPop('folderMenu',{folderId}),{check:false}));
}
function libBuildLayerToFolderPop(layerId){
 const src=layerOf(layerId);if(!src||src.deleted){libClosePop();return}
 libPopTitle('Слой «'+src.name+'» → папка в слое');
 let targets=libSourceLayers().filter(l=>l!==src);
 const origin=targets.find(l=>l.id===src.fromFolderLayer);
 if(origin)targets=[origin,...targets.filter(l=>l!==origin)];
 if(!targets.length)libPopEl.append(libPickItem('<span class="pick-name">Других слоёв нет</span>',null,{disabled:true,check:false}));
 for(const l of targets){
  const isOrigin=l.id===src.fromFolderLayer,disabled=!!(l.locked||l.hidden);
  const note=disabled?`<span class="pick-count">${libIconHtml(l.locked?'lock':'hidden')}</span>`:(isOrigin?'<span class="pick-count">исходный</span>':'');
  libPopEl.append(libPickItem(`${libIconHtml('folder')}<span class="pick-name">${libEsc(l.name)}</span>${note}`,async()=>{
   const ok=await convertLayerToFolder(src.id,l.id);if(ok)libClosePop()
  },{check:false,disabled,title:disabled?(l.locked?'Слой заблокирован':'Слой скрыт'):'Превратить в папку слоя «'+l.name+'»'}));
 }
 libSep();
 libPopEl.append(libPickItem(`${libIconHtml('left')}<span class="pick-name">Назад</span>`,()=>libSetPop('layerMenu',{layerId:src.id}),{check:false}));
}
function libAccessibleTargets(){return libSourceLayers().filter(l=>!l.locked&&!l.hidden)}
function libBuildSelDestPop(){
 libPopTitle('Переместить в папку');
 const targets=libAccessibleTargets();
 if(!targets.length)libPopEl.append(libPickItem('<span class="pick-name">Нет доступных слоёв</span>',null,{disabled:true,check:false}));
 for(const l of targets){
  const sub=document.createElement('div');sub.className='pop-title';sub.style.paddingTop='7px';sub.textContent=l.name;libPopEl.append(sub);
  for(const f of libFoldersOf(l.id).filter(f=>!f.hidden))libPopEl.append(libPickItem(`${libIconHtml('folder')}<span class="pick-name">${libEsc(f.name)}</span>`,()=>libMoveSelection(l.id,f.id),{check:false}));
  libPopEl.append(libPickItem(`${libIconHtml('folder')}<span class="pick-name">Без папки</span>`,()=>libMoveSelection(l.id,''),{check:false}));
 }
 libSep();
 libPopEl.append(libPickItem(`${libIconHtml('plus')}<span class="pick-name">Новая папка…</span>`,()=>{
  if(!targets.length)return;
  libShowForm('Новая папка и перенос',{placeholder:'Название папки',submit:'Создать',select:targets.map(l=>[l.id,l.name]),selectLabel:'Слой',selected:targets[0].id,onSubmit:async(value,layerId)=>{
   const created=await libCreateFolderInLayer(layerId,value,true);if(typeof created==='string')return created;
   const picked=selection();selectionModeSet(false);
   const ok=await moveRows(picked,created.id,layerId);
   if(ok)notify(`Создана папка «${value}» · перенесено: ${picked.length}`);else notify('Папка создана, но перенести объекты не удалось');
   return true
  }});
 },{cls:'pick-new',check:false}));
}

/* Async layer/folder operations used by the drawer */
function selectionModeSet(value){
 libSelectionMode=!!value;
 if(!libSelectionMode)checkedRows.clear();
}
async function libCreateLayer(name){
 const n=String(name??'').trim();
 if(!n)return 'Введите название слоя';
 if(liveLayerName(n))return 'Слой с таким названием уже есть';
 const ok=await newLayer(n);return ok||'Не удалось создать слой'
}
async function libCreateFolderInLayer(layerId,name,returnId=false){
 const l=layerOf(layerId);if(!l||l.deleted||l.analysis)return 'Слой не найден';
 if(l.locked)return 'Слой заблокирован — сначала снимите замок';
 if(l.hidden)return 'Слой скрыт — сначала покажите его';
 const n=String(name??'').trim();if(!n)return 'Введите название папки';
 if(liveFolderName(layerId,n))return 'Такая папка уже есть в этом слое';
 const ok=await newFolder(layerId,n);
 if(!ok)return 'Не удалось создать папку';
 return returnId?{id:book.activeFolder}:true
}
async function libRenameLayer(l,name){
 const n=String(name??'').trim();if(!n)return 'Введите название слоя';
 if(liveLayerName(n,l))return 'Слой с таким названием уже есть';
 const ok=await changeLayer(l.id,{name:n});return ok||'Не удалось переименовать слой'
}
async function libRenameFolder(f,name){
 const n=String(name??'').trim();if(!n)return 'Введите название папки';
 if(liveFolderName(f.layerId,n,f))return 'Такая папка уже есть в этом слое';
 const ok=await changeFolder(f,{name:n});return ok||'Не удалось переименовать папку'
}
async function libToggleLayerHidden(l){
 const hide=!l.hidden;if(libIsPopOpen())libClosePop();const ok=await changeLayer(l.id,{hidden:hide});
 if(ok)notify(hide?`Слой «${l.name}» скрыт на карте`:`Слой «${l.name}» показан на карте`);
}
async function libToggleLayerLocked(l){
 const lock=!l.locked;if(libIsPopOpen())libClosePop();const ok=await changeLayer(l.id,{locked:lock});
 if(ok)notify(lock?`Слой «${l.name}» заблокирован`:`Слой «${l.name}» разблокирован`);
}
async function libToggleFolderHidden(f){
 const hide=!f.hidden;if(libIsPopOpen())libClosePop();const ok=await changeFolder(f,{hidden:hide});
 if(ok)notify(hide?`Папка «${f.name}» скрыта на карте`:`Папка «${f.name}» показана на карте`);
}
async function libMoveLayerBy(l,delta){
 const live=book.layers.filter(x=>!x.deleted),i=live.indexOf(l),j=i+delta;
 if(i<0||j<0||j>=live.length)return;
 if(libIsPopOpen())libClosePop();
 const ok=await reorderLayer(l.id,book.layers.indexOf(live[j]));
 if(ok)notify('Порядок слоёв изменён');
}
async function libReorderLayerBefore(id,beforeId){
 const from=book.layers.findIndex(l=>l.id===id),to=book.layers.findIndex(l=>l.id===beforeId);
 if(from<0||to<0||from===to)return;
 const layers=book.layers.slice(),[l]=layers.splice(from,1),at=layers.findIndex(x=>x.id===beforeId);
 layers.splice(at<0?layers.length:at,0,l);
 if(await changeBook({layers}))notify('Порядок слоёв изменён');
}
function libOpenDest(token){
 libSetGroup(token);libView='list';libOrgNewLayer=false;libOrgNewFolder=null;libClosePop();renderLibrary();renderUserLayers();
}
async function libMoveSelection(layerId,folderId){
 const picked=selection();if(!picked.length)return;
 libClosePop();selectionModeSet(false);
 const ok=await moveRows(picked,folderId,layerId);
 if(ok)notify(`Перемещено: ${picked.length} → ${layerOf(layerId)?.name||''} / ${folderId?(folderOf(folderId)?.name||''):'Без папки'}`);
 renderLibrary()
}
async function libDropObjects(ids,layerId,folderId){
 const picked=ids.map(id=>rows.find(r=>r.id===id)).filter(r=>r&&!r.deleted);
 if(!picked.length)return;
 const layer=layerOf(layerId);
 if(!layer||layer.deleted||layer.analysis||layer.locked||layer.hidden){notify('Слой или папка недоступны');return}
 if(picked.some(r=>layerOf(r.layerId)?.locked)){notify('Среди выбранных есть заблокированные объекты');return}
 if(picked.every(r=>r.layerId===layerId&&(r.folderId||'')===(folderId||'')))return;
 selectionModeSet(false);
 const ok=await moveRows(picked,folderId,layerId);
 if(ok)notify(`Перемещено: ${picked.length} → ${layer.name} / ${folderId?(folderOf(folderId)?.name||''):'Без папки'}`);
 renderLibrary()
}

/* Drag and drop */
let libDrag=null;
function libStartDrag(e,type,id,extra={}){
 libDrag={type,id,...extra};
 try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(id))}catch{}
 const src=e.target.closest?.('.object,.org-folder,.org-layer');
 if(src)setTimeout(()=>src.classList.add('dragging'),0)
}
function libEndDrag(){
 libDrag=null;
 document.querySelectorAll('.dragging,.drop-over').forEach(x=>x.classList.remove('dragging','drop-over'))
}
function libMakeDrop(el,types,onDrop){
 el.addEventListener('dragover',e=>{
  if(!libDrag||!types.includes(libDrag.type))return;
  e.preventDefault();e.stopPropagation();
  if(e.dataTransfer)e.dataTransfer.dropEffect='move';
  el.classList.add('drop-over')
 });
 el.addEventListener('dragleave',e=>{if(!el.contains(e.relatedTarget))el.classList.remove('drop-over')});
 el.addEventListener('drop',e=>{
  if(!libDrag||!types.includes(libDrag.type))return;
  e.preventDefault();e.stopPropagation();
  const payload=libDrag;el.classList.remove('drop-over');libEndDrag();onDrop(payload)
 })
}
document.addEventListener('dragend',libEndDrag);

/* Selection bar */
function renderBatch(){
 const batch=$('batch');
 if(bin||libView!=='list'){batch.hidden=true;return}
 const n=checkedRows.size;
 if(!libSelectionMode&&!n){batch.hidden=true;return}
 batch.hidden=false;
 const dis=n?'':'disabled';
 batch.innerHTML=`<strong>Выбрано ${n}</strong><span class="spacer"></span><button type="button" id="batchFolder" ${dis} title="Переместить в папку">${libIconHtml('folder')} В папку</button><button type="button" id="batchHide" ${dis}>Скрыть</button><button type="button" id="batchExport" ${dis}>Экспорт</button><button type="button" class="danger" id="batchTrash" ${dis}>В корзину</button><button type="button" id="batchClear">Снять</button>`;
 $('batchClear').onclick=()=>{selectionModeSet(false);renderLibrary();renderUserLayers()};
 if(!n)return;
 $('batchExport').onclick=()=>exportRows(selection());
 $('batchHide').onclick=async()=>{
  const picked=selection();if(!picked.length)return;
  if(picked.some(r=>layerOf(r.layerId)?.locked)){notify('Среди выбранных есть заблокированные объекты');return}
  const ok=await commit(rows.map(r=>checkedRows.has(r.id)&&!r.deleted?{...r,hidden:true}:r));
  if(!ok)return;
  selectionModeSet(false);refresh();notify('Скрыто объектов: '+picked.length)
 };
 $('batchTrash').onclick=async()=>{
  const picked=selection();if(!picked.length)return;
  if(picked.some(r=>layerOf(r.layerId)?.locked)){notify('Среди выбранных есть заблокированные объекты');return}
  const message=picked.length===1?'Переместить объект «'+picked[0].name+'» в корзину?':'Переместить в корзину выбранные объекты ('+picked.length+')?';
  if(!confirm(message+'\nОбъекты можно вернуть из корзины.'))return;
  const ids=new Set(picked.map(r=>r.id));
  const ok=await commit(rows.map(r=>ids.has(r.id)?{...r,deleted:true}:r));
  if(!ok)return;
  selectionModeSet(false);refresh();notify('Перемещено в корзину: '+picked.length)
 };
 $('batchFolder').onclick=e=>{e.stopPropagation();libOpenPop($('batchFolder'),'selDest')}
}

/* Rows and grouped tree */
function libRowEl(r){
 const locked=!!layerOf(r.layerId)?.locked,hid=libEffHidden(r);
 const card=document.createElement('div');card.dataset.id=r.id;
 card.className='object'+(selected===r.id?' selected':'')+(hid?' muted':'')+(editId===r.id?' editing':'')+(locked?' is-locked':'');
 card.draggable=!bin&&!locked;
 if(card.draggable)card.ondragstart=e=>{if(e.target.closest('button,input')){e.preventDefault();return}const ids=checkedRows.has(r.id)&&checkedRows.size?[...checkedRows]:[r.id];libStartDrag(e,'obj',r.id,{ids})};
 const main=document.createElement('button');main.type='button';main.className='main';
 main.title=bin?'Восстановить':r.name;main.setAttribute('aria-label',(bin?'Восстановить ':'Перейти к ')+r.name);
 main.onclick=e=>{
  if(bin){restore(r);return}
  if(libSelectionMode||e.ctrlKey||e.metaKey||e.shiftKey){
   if(!libSelectionMode){libSelectionMode=true;renderLibrary()}
   if(checkedRows.has(r.id))checkedRows.delete(r.id);else checkedRows.add(r.id);
   renderLibrary();renderUserLayers();return
  }
  locate(r)
 };
 main.ondblclick=e=>{
  if(bin)return;
  if(locked){notify('Слой заблокирован — сначала снимите замок');return}
  startShapeEdit(r)
 };
 const image=r.imageId&&window.ImageOverlay?.thumbnail(r.imageId);
 if(image){
  const thumb=document.createElement('img');thumb.src=image;thumb.alt='';thumb.className='image-thumb';thumb.draggable=false;
  main.append(thumb)
 }
 const info=document.createElement('span');info.className='object-info';
 const title=document.createElement('strong');title.textContent=r.name;
 if(r.favorite){const mark=document.createElement('span');mark.className='object-fav';mark.append(icon('star'));title.append(mark)}
 const sub=document.createElement('small');sub.textContent=libRowSub(r);
 info.append(title,sub);main.append(info);
 if(!bin&&(libSelectionMode||checkedRows.size)){
  const check=document.createElement('input');check.type='checkbox';check.className='object-check';check.checked=checkedRows.has(r.id);
  check.setAttribute('aria-label','Выделить '+r.name);
  check.onclick=e=>e.stopPropagation();
  check.onchange=()=>{check.checked?checkedRows.add(r.id):checkedRows.delete(r.id);if(check.checked)libSelectionMode=true;renderBatch();renderUserLayers()};
  card.append(check)
 }
 card.append(main);
 if(bin){
  const restoreBtn=action('restore','Восстановить',()=>restore(r));restoreBtn.className='row-action';
  const delBtn=action('trash','Удалить навсегда',async()=>{
   if(layerOf(r.layerId)?.locked)return notify('Слой заблокирован');
   if(confirm('Удалить «'+r.name+'» навсегда?'))await commit(rows.filter(x=>x.id!==r.id))
  });delBtn.className='row-action danger';
  card.append(restoreBtn,delBtn)
 }else{
  const eyeBtn=action(hid?'hidden':'eye',hid?'Показать на карте':'Скрыть с карты',async()=>{
   const layerHidden=!!layerOf(r.layerId)?.hidden,folderHidden=!!(r.folderId&&folderOf(r.folderId)?.hidden);
   if(layerHidden||folderHidden){notify('Слой или папка скрыты — включите видимость в заголовке');return}
   if(r.hidden&&!$('mine').checked){$('mine').checked=true;applyLayers()}
   await patch(r,{hidden:!r.hidden})
  });eyeBtn.className='row-action'+(hid?' off':'');eyeBtn.setAttribute('aria-pressed',String(!hid));
  const editBtn=action('edit','Редактировать объект',()=>startShapeEdit(r));editBtn.className='row-action edit';
  card.append(eyeBtn,editBtn)
 }
 return card
}
function libToggleCollapsed(key){
 if(libCollapsed.has(key))libCollapsed.delete(key);else libCollapsed.add(key)
}
function libAppendTree(frag,list){
 const layers=book.layers.filter(l=>!l.deleted);
 for(const l of layers){
  const lItems=list.filter(r=>r.layerId===l.id);if(!lItems.length)continue;
  const lk='layer:'+l.id,col=libCollapsed.has(lk);
  const group=document.createElement('section');
  group.className='layer-group'+(col?' collapsed':'')+(l.hidden?' is-hidden':'')+(l.locked?' is-locked':'');
  group.dataset.layerId=l.id;
  const head=document.createElement('div');head.className='layer-head';
  const toggle=document.createElement('button');toggle.type='button';toggle.className='layer-toggle';toggle.setAttribute('aria-expanded',String(!col));toggle.title=(col?'Развернуть':'Свернуть')+' слой «'+l.name+'»';
  toggle.innerHTML=`<span class="caret">${libIconHtml('chevron')}</span>${libIconHtml('layers')}<span class="layer-name">${libEsc(l.name)}</span><span class="head-count">${lItems.length}</span>`;
  toggle.onclick=()=>{libToggleCollapsed(lk);renderLibrary()};
  const actions=document.createElement('div');actions.className='layer-actions';
  const eye=document.createElement('button');eye.type='button';eye.className='head-btn'+(l.hidden?' off':'');eye.title=l.hidden?'Показать слой на карте':'Скрыть слой с карты';eye.setAttribute('aria-label',eye.title);eye.setAttribute('aria-pressed',String(!l.hidden));eye.append(icon(l.hidden?'hidden':'eye'));eye.onclick=e=>{e.stopPropagation();libToggleLayerHidden(l)};
  const more=document.createElement('button');more.type='button';more.className='head-btn';more.title='Действия со слоем';more.setAttribute('aria-label','Действия со слоем «'+l.name+'»');more.append(icon('dots'));more.onclick=e=>{e.stopPropagation();libOpenPop(more,'layerMenu',{layerId:l.id})};
  actions.append(eye,more);head.append(toggle,actions);
  libMakeDrop(head,['obj','folder'],p=>{if(p.type==='obj')libDropObjects(p.ids,l.id,'');else moveFolderToLayer(p.id,l.id)});
  group.append(head);
  const body=document.createElement('div');body.className='layer-body';
  const addFolderSection=(f,fItems)=>{
   const key='folder:'+(f?f.id:'none:'+l.id),fcol=libCollapsed.has(key);
   const sec=document.createElement('div');sec.className='folder'+(f?'':' no-folder')+(fcol?' collapsed':'')+(f?.hidden?' is-hidden':'');
   const fh=document.createElement('div');fh.className='folder-head';
   const ft=document.createElement('button');ft.type='button';ft.className='folder-toggle';ft.setAttribute('aria-expanded',String(!fcol));ft.title=(fcol?'Развернуть':'Свернуть')+' папку';
   ft.innerHTML=`<span class="caret">${libIconHtml('chevron')}</span>${libIconHtml('folder')}<span class="folder-name">${libEsc(f?f.name:'Без папки')}</span><span class="head-count">${fItems.length}</span>`;
   ft.onclick=()=>{libToggleCollapsed(key);renderLibrary()};
   fh.append(ft);
   const fa=document.createElement('div');fa.className='folder-actions';
   if(f){
    const fe=document.createElement('button');fe.type='button';fe.className='head-btn'+(f.hidden?' off':'');fe.title=f.hidden?'Показать папку на карте':'Скрыть папку с карты';fe.setAttribute('aria-label',fe.title);fe.setAttribute('aria-pressed',String(!f.hidden));fe.append(icon(f.hidden?'hidden':'eye'));fe.onclick=e=>{e.stopPropagation();libToggleFolderHidden(f)};
    const fm=document.createElement('button');fm.type='button';fm.className='head-btn';fm.title='Действия с папкой';fm.setAttribute('aria-label','Действия с папкой «'+f.name+'»');fm.append(icon('dots'));fm.onclick=e=>{e.stopPropagation();libOpenPop(fm,'folderMenu',{folderId:f.id})};
    fa.append(fe,fm);
    if(!l.locked&&!l.hidden){fh.draggable=true;fh.ondragstart=e=>libStartDrag(e,'folder',f.id)}
   }
   fh.append(fa);
   libMakeDrop(fh,['obj'],p=>libDropObjects(p.ids,l.id,f?f.id:''));
   const fi=document.createElement('div');fi.className='folder-items';
   for(const o of fItems)fi.append(libRowEl(o));
   sec.append(fh,fi);body.append(sec)
  };
  for(const f of libFoldersOf(l.id)){
   const fItems=lItems.filter(r=>r.folderId===f.id);
   if(fItems.length)addFolderSection(f,fItems)
  }
  const nf=lItems.filter(r=>!libFolderOfRow(r));
  if(nf.length)addFolderSection(null,nf);
  group.append(body);frag.append(group)
 }
}
function renderLibrary(){
 if(libView==='organizer'){$('listView').hidden=true;$('organizerView').hidden=false;renderOrganizer();return}
 $('listView').hidden=false;$('organizerView').hidden=true;
 const box=$('objects'),q=$('query').value.toLowerCase().trim(),pool=libPool();
 syncGroupSelect(pool);
 const counts={all:pool.length,pin:pool.filter(r=>r.kind==='pin').length,path:pool.filter(r=>r.kind!=='pin').length,star:pool.filter(r=>r.favorite).length};
 for(const [key,value] of Object.entries(counts)){const el=document.querySelector(`[data-count="${key}"]`);if(el)el.textContent=value}
 for(const b of $('objectTypeTabs').children){const on=b.dataset.filter===filter;b.classList.toggle('on',on);b.setAttribute('aria-selected',String(on))}
 const list=pool.filter(r=>(filter==='all'||(filter==='star'?r.favorite:filter==='pin'?r.kind==='pin':r.kind!=='pin'))&&libDestMatches(r)&&libMatchesQuery(r,q));
 list.sort((a,b)=>alpha?a.name.localeCompare(b.name,'ru',{numeric:true}):b.time-a.time);
 $('amount').textContent=list.length;$('trash').classList.toggle('on',bin);
 $('trash').replaceChildren(icon(bin?'undo':'trash'),document.createTextNode(bin?'В библиотеку':'Корзина · '+rows.filter(r=>r.deleted).length));
 $('libHeading').textContent=bin?'Корзина':'Мои объекты';
 $('library').classList.toggle('is-bin',bin);
 $('library').classList.remove('is-organizer');
 $('clearQuery').hidden=!$('query').value;
 $('orderLabel').textContent=alpha?'А → Я':'Новые';
 const clearButton=$('clearTrash');
 if(clearButton){
  const hasTrash=rows.some(r=>r.deleted)||book.layers.some(l=>l.deleted)||book.folders.some(f=>f.deleted);
  clearButton.hidden=!bin;clearButton.disabled=!hasTrash;
 }
 $('objectType').value=filter;
 const selectBtn=$('selectModeBtn');
 if(selectBtn){selectBtn.hidden=bin;selectBtn.classList.toggle('on',libSelectionMode);const lab=$('selectModeLabel');if(lab)lab.textContent=libSelectionMode?'Готово':'Выбрать'}
 renderBatch();
 const frag=document.createDocumentFragment();
 if(!list.length){
  const state=document.createElement('div');state.className='empty';
  const iconSpan=document.createElement('span');iconSpan.className='empty-ico';iconSpan.append(icon(bin?'trash':'search'));
  const head=document.createElement('strong'),desc=document.createElement('p');
  head.textContent=pool.length?'Ничего не найдено':bin?'Корзина пуста':'Сохраните первое место';
  desc.textContent=pool.length?'Измените запрос или сбросьте фильтры.':bin?'Удалённые объекты можно восстановить здесь.':'Поставьте метку на карте или нарисуйте линию, путь либо фигуру.';
  state.append(iconSpan,head,desc);
  if(pool.length||!bin){
   const b=document.createElement('button');b.type='button';b.textContent=pool.length?'Сбросить фильтры':'+ Добавить метку';b.onclick=()=>pool.length?resetList(bin):choose('pin');state.append(b);
   if(!pool.length&&!bin){const imp=document.createElement('button');imp.type='button';imp.textContent='Импортировать файл';imp.onclick=()=>Exchange.open();state.append(imp)}
  }
  frag.append(state)
 }else if(bin){
  for(const r of list)frag.append(libRowEl(r))
 }else{
  libAppendTree(frag,list)
 }
 box.replaceChildren(frag)
}
function resetList(deleted=false){
 bin=deleted;libView='list';libOrgNewLayer=false;libOrgNewFolder=null;selectionModeSet(false);
 filter='all';$('query').value='';$('clearQuery').hidden=true;$('group').value='';
 libClosePop();renderUserLayers();renderLibrary()
}
const importBtn=$('importBtn');
if(importBtn)importBtn.onclick=()=>Exchange.open();
async function clearTrash(){
 const trashed=rows.some(r=>r.deleted),groups=book.layers.some(l=>l.deleted)||book.folders.some(f=>f.deleted);
 if(!trashed&&!groups)return notify('Корзина уже пуста');
 if(!confirm('Очистить корзину? Удалённые объекты и группы будут удалены навсегда.'))return;
 const deletedLayers=new Set(book.layers.filter(l=>l.deleted).map(l=>l.id));
 const layers=book.layers.filter(l=>!l.deleted);
 const folders=book.folders.filter(f=>!f.deleted&&!deletedLayers.has(f.layerId));
 let activeLayer=book.activeLayer,activeFolder=book.activeFolder;
 if(!layers.some(l=>l.id===activeLayer&&!l.analysis)){const next=layers.find(l=>!l.analysis);activeLayer=next?next.id:'home';activeFolder=''}
 if(activeFolder&&!folders.some(f=>f.id===activeFolder))activeFolder='';
 const ok=await commit(rows.filter(r=>!r.deleted),false,true,{...book,layers,folders,activeLayer,activeFolder});
 if(ok){checkedRows.clear();renderUserLayers();notify('Корзина очищена')}
 return ok
}
async function restore(r){
 if(!r)return;
 if(r.trashedBy)return restoreGroup(r.trashedBy);
 const l=layerOf(r.layerId),f=r.folderId?folderOf(r.folderId):null;
 if(!l||l.deleted||f?.deleted)return notify('Сначала восстановите слой и папку');
 if(await patch(r,{deleted:false}))notify('Восстановлено: '+r.name)
}

/* Organizer: "Слои и папки" */
function openOrganizer(){
 libView='organizer';selectionModeSet(false);libOrgNewLayer=false;libOrgNewFolder=null;libClosePop();
 renderLibrary();renderUserLayers();
 requestAnimationFrame(()=>$('orgBack')?.focus())
}
function closeOrganizer(){
 libView='list';libOrgNewLayer=false;libOrgNewFolder=null;libClosePop();renderLibrary();
 requestAnimationFrame(()=>$('manageBtn')?.focus())
}
function libInlineCreate(placeholder,onSubmit,onCancel){
 const row=document.createElement('div');row.className='org-new-row';
 const input=document.createElement('input');input.maxLength=100;input.autocomplete='off';input.placeholder=placeholder;input.setAttribute('aria-label',placeholder);
 const create=document.createElement('button');create.type='button';create.className='create-btn';create.textContent='Создать';
 const cancel=document.createElement('button');cancel.type='button';cancel.className='icon-btn cancel-btn';cancel.title='Отмена';cancel.setAttribute('aria-label','Отмена');cancel.append(icon('cross'));
 row.append(input,create,cancel);
 let busy=false;
 const submit=async()=>{
  if(busy)return;busy=true;create.disabled=true;
  try{const err=await onSubmit(input.value.trim());if(typeof err==='string'&&err){input.setAttribute('aria-invalid','true');notify(err);input.focus();input.select()}}
  catch(error){notify(error?.message||'Не удалось сохранить')}
  finally{busy=false;if(document.contains(create))create.disabled=false}
 };
 create.onclick=submit;
 cancel.onclick=()=>onCancel?.();
 input.oninput=()=>input.removeAttribute('aria-invalid');
 input.onkeydown=e=>{
  if(e.key==='Enter'){e.preventDefault();submit()}
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onCancel?.()}
 };
 requestAnimationFrame(()=>{if(document.contains(input))input.focus()});
 return row
}
function renderOrganizer(){
 $('listView').hidden=true;$('organizerView').hidden=false;
 const list=$('orgList');if(!list)return;list.replaceChildren();
 if(libOrgNewLayer)list.append(libInlineCreate('Название слоя',async value=>{
  const err=await libCreateLayer(value);if(typeof err==='string')return err;
  libOrgNewLayer=false;notify('Слой создан');renderLibrary();return true
 },()=>{libOrgNewLayer=false;renderOrganizer()}));
 for(const l of book.layers.filter(l=>!l.deleted)){
  const card=document.createElement('section');card.className='org-layer';card.dataset.layerId=l.id;
  const head=document.createElement('div');head.className='org-layer-head';
  const grip=document.createElement('button');grip.type='button';grip.className='org-grip';grip.title='Перетащите, чтобы изменить порядок слоёв';grip.setAttribute('aria-label','Перетащить слой «'+l.name+'»');grip.append(icon('grip'));
  if(!l.analysis){grip.draggable=true;grip.ondragstart=e=>libStartDrag(e,'layer',l.id)}else grip.disabled=true;
  const name=document.createElement('button');name.type='button';name.className='org-layer-name';name.title=l.analysis?'Слой анализа доступен в «Карте и слоях»':'Открыть объекты слоя «'+l.name+'» в списке';
  const nameSpan=document.createElement('span');nameSpan.className='org-name';nameSpan.textContent=l.name;
  const sub=document.createElement('span');sub.className='org-sub';sub.textContent=l.analysis?'анализ':String(libCountLayer(l.id));
  name.append(nameSpan,sub);
  name.onclick=()=>{if(l.analysis){layersOpen(true);return}libOpenDest('L:'+l.id)};
  const eye=document.createElement('button');eye.type='button';eye.className='head-btn'+(l.hidden?' off':'');eye.title=l.hidden?'Показать слой на карте':'Скрыть слой с карты';eye.setAttribute('aria-label',eye.title);eye.setAttribute('aria-pressed',String(!l.hidden));eye.append(icon(l.hidden?'hidden':'eye'));eye.onclick=()=>libToggleLayerHidden(l);
  const lock=document.createElement('button');lock.type='button';lock.className='head-btn'+(l.locked?' locked':'');lock.title=l.locked?'Разблокировать слой':'Заблокировать слой';lock.setAttribute('aria-label',lock.title);lock.setAttribute('aria-pressed',String(l.locked));lock.append(icon(l.locked?'lock':'unlock'));lock.onclick=()=>libToggleLayerLocked(l);
  const more=document.createElement('button');more.type='button';more.className='head-btn';more.title='Действия со слоем';more.setAttribute('aria-label','Действия со слоем «'+l.name+'»');more.append(icon('dots'));more.onclick=e=>{e.stopPropagation();libOpenPop(more,'layerMenu',{layerId:l.id})};
  head.append(grip,name,eye,lock,more);card.append(head);
  if(!l.analysis){
   const folders=document.createElement('div');folders.className='org-folders';
   for(const f of libFoldersOf(l.id)){
    const row=document.createElement('div');row.className='org-folder'+(l.locked?' is-locked':'');row.dataset.folderId=f.id;
    if(!l.locked){row.draggable=true;row.ondragstart=e=>{if(e.target.closest('button')){e.preventDefault();return}libStartDrag(e,'folder',f.id)}}
    const fgrip=document.createElement('span');fgrip.className='org-grip';fgrip.setAttribute('aria-hidden','true');fgrip.append(icon('grip'));
    const fname=document.createElement('button');fname.type='button';fname.className='org-folder-name';fname.title='Открыть объекты папки «'+f.name+'» в списке';fname.append(icon('folder'));const fspan=document.createElement('span');fspan.textContent=f.name;fname.append(fspan);
    fname.onclick=()=>libOpenDest('F:'+f.id);
    const fcount=document.createElement('span');fcount.className='head-count';fcount.textContent=String(libCountFolder(f.id));
    const feye=document.createElement('button');feye.type='button';feye.className='head-btn'+(f.hidden?' off':'');feye.title=f.hidden?'Показать папку на карте':'Скрыть папку с карты';feye.setAttribute('aria-label',feye.title);feye.setAttribute('aria-pressed',String(!f.hidden));feye.append(icon(f.hidden?'hidden':'eye'));feye.onclick=()=>libToggleFolderHidden(f);
    const fmore=document.createElement('button');fmore.type='button';fmore.className='head-btn';fmore.title='Действия с папкой';fmore.setAttribute('aria-label','Действия с папкой «'+f.name+'»');fmore.append(icon('dots'));fmore.onclick=e=>{e.stopPropagation();libOpenPop(fmore,'folderMenu',{folderId:f.id})};
    row.append(fgrip,fname,fcount,feye,fmore);folders.append(row)
   }
   if(libOrgNewFolder===l.id)folders.append(libInlineCreate('Название папки',async value=>{
    const err=await libCreateFolderInLayer(l.id,value);if(typeof err==='string')return err;
    libOrgNewFolder=null;libCollapsed.delete('layer:'+l.id);notify('Папка создана');renderLibrary();return true
   },()=>{libOrgNewFolder=null;renderOrganizer()}));
   const add=document.createElement('button');add.type='button';add.className='org-add-folder';add.append(icon('plus'),document.createTextNode(' Папка'));
   const addBlocked=!!(l.locked||l.hidden);add.disabled=addBlocked;add.title=l.locked?'Слой заблокирован':l.hidden?'Сначала покажите слой':'Создать папку в слое «'+l.name+'»';
   add.onclick=()=>{if(addBlocked){notify(l.locked?'Слой заблокирован — сначала снимите замок':'Слой скрыт — сначала покажите его');return}libOrgNewFolder=l.id;libOrgNewLayer=false;renderOrganizer()};
   const nf=document.createElement('div');nf.className='org-nofolder';nf.textContent='Без папки · '+libCountNoFolder(l.id);
   folders.append(add,nf);card.append(folders);
   libMakeDrop(card,['folder','layer'],p=>{if(p.type==='folder')moveFolderToLayer(p.id,l.id);else if(p.type==='layer'&&p.id!==l.id)libReorderLayerBefore(p.id,l.id)})
  }
  list.append(card)
 }
}
let queryTimer=0;
$('query').oninput=()=>{
 $('clearQuery').hidden=!$('query').value;
 clearTimeout(queryTimer);queryTimer=setTimeout(renderLibrary,120)
};
$('clearQuery').onclick=()=>{$('query').value='';$('clearQuery').hidden=true;$('query').focus();renderLibrary()};
$('group').onchange=()=>renderLibrary();
$('folderFilterBtn').onclick=e=>{e.stopPropagation();libOpenPop($('folderFilterBtn'),'filter')};
$('order').onclick=()=>{alpha=!alpha;renderLibrary()};
$('trash').onclick=()=>resetList(!bin);
if($('clearTrash'))$('clearTrash').onclick=clearTrash;
$('objectType').onchange=()=>{filter=$('objectType').value;renderLibrary()};
$('objectTypeTabs').onclick=e=>{const b=e.target.closest('button[data-filter]');if(!b)return;filter=b.dataset.filter;$('objectType').value=filter;renderLibrary()};
if($('selectModeBtn'))$('selectModeBtn').onclick=()=>{selectionModeSet(!libSelectionMode);renderLibrary();renderUserLayers()};
if($('manageBtn'))$('manageBtn').onclick=openOrganizer;
if($('orgBack'))$('orgBack').onclick=closeOrganizer;
if($('orgDone'))$('orgDone').onclick=closeOrganizer;
if($('orgAddLayer'))$('orgAddLayer').onclick=()=>{libOrgNewLayer=true;libOrgNewFolder=null;renderOrganizer()};
document.addEventListener('pointerdown',e=>{
 if(libIsPopOpen()&&!libPopEl.contains(e.target)&&!(libPopAnchor&&libPopAnchor.contains(e.target)))libClosePop();
},true);
window.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return;
 if(e.target?.closest?.('.org-new-row'))return;
 if(libIsPopOpen()){e.preventDefault();e.stopImmediatePropagation();libClosePop(true);return}
 if(libView==='organizer'){e.preventDefault();e.stopImmediatePropagation();closeOrganizer();return}
},true);
const toggles={city:['cities'],line:['borders']};
const defaultScene={terrain:true,space:true,cloudMode:'local',oceanSurface:false,oceanOpacity:55,bottomShade:65};
function defaultLayerSettings(){
 return {...defaultScene,base:'satellite',satelliteMode:'esri',modeVersion:2,osmEnabled:true,contours:true,
  city:true,line:true,water:true,mine:true,fontSize:'12',
  pinned:['satellite','osm','osmOverlay','city','line','water','contours','opentopo','worldcover','night',
   'temp2m','temp850','temp500','temp250','wind10m','wind850','wind250'],
  weather:{model:'ifs025',step:'6',run:'',layers:{temp2m:false,temp850:false,temp500:false,temp250:false,wind10m:false,wind850:false,wind250:false}}}
}
let preferences=defaultLayerSettings();
try{
 const stored=JSON.parse(localStorage.getItem(layerKey));
 if(stored&&typeof stored==='object'&&!Array.isArray(stored))preferences=stored
}catch{}
if(!['sentinel','esri','both'].includes(preferences.satelliteMode))preferences.satelliteMode='sentinel';
preferences.modeVersion=2;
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
$('riverMode').onchange=()=>{
 preferences.riverMode=$('riverMode').value;
 applyLayers()
};
function bottomShade(){
 const value=preferences.bottomShade;
 return Number.isFinite(value)?Math.min(100,Math.max(0,value)):65
}
function syncBottomShade(){
 for(const el of document.querySelectorAll('[data-bottom-shade]')){
  el.value=bottomShade();el.nextElementSibling.textContent=el.value+'%';
  el.disabled=!preferences.terrain
 }
}
document.addEventListener('input',e=>{
 if(!e.target.matches('[data-bottom-shade]'))return;
 preferences.bottomShade=e.target.valueAsNumber;
 syncBottomShade();syncTerrainLight()
});
document.addEventListener('change',e=>{
 if(e.target.matches('[data-bottom-shade]'))saveLayerPreferences()
});
function syncOceanOpacity(){
 const value=Number.isFinite(preferences.oceanOpacity)?Math.max(0,Math.min(100,preferences.oceanOpacity)):55;
 for(const el of document.querySelectorAll('[data-ocean-opacity]')){
  el.value=value;el.disabled=preferences.oceanSurface===false;
  el.nextElementSibling.textContent=value+'%'
 }
 return value
}
document.addEventListener('input',e=>{
 if(!e.target.matches('[data-ocean-opacity]'))return;
 preferences.oceanOpacity=e.target.valueAsNumber;
 syncOceanOpacity();map.triggerRepaint()
});
document.addEventListener('change',e=>{
 if(e.target.matches('[data-ocean-opacity]'))saveLayerPreferences()
});
function applyLayers(){
 syncBottomShade();syncOceanOpacity();
 $('riverMode').value=['labels','geometry'].includes(preferences.riverMode)?preferences.riverMode:'both';
 if($('water').checked&&preferences.showRivers===false&&preferences.showLakes===false)
  preferences.showRivers=preferences.showLakes=true;
 for(const id of ['showRivers','showLakes'])$(id).checked=preferences[id]!==false;
 $('riverMode').disabled=!$('showRivers').checked;
 for(const el of document.querySelectorAll('[data-scene="ocean"]'))el.checked=preferences.oceanSurface!==false;
 preferences.fontSize=$('fontSize').value;

 for(const id of [...Object.keys(toggles),'water','mine'])preferences[id]=$(id).checked;
 if(map.style?._loaded&&map.getLayer('land')){
  const size=Number(preferences.fontSize);
  if(map.getLayoutProperty('cities','text-size')!==size)map.setLayoutProperty('cities','text-size',size);
  syncSpace();
  for(const [id,names] of Object.entries(toggles))show(names,preferences[id]);
  show(['rivers'],preferences.water&&$('showRivers').checked&&preferences.riverMode!=='labels');
  show(['lakes'],preferences.water&&$('showLakes').checked);
  applyImagery();draw();
  if(typeof syncWeather==='function')syncWeather()
 }
 saveLayerPreferences();
}
function saveLayerPreferences(){
 if(typeof rasterCoverageChanged==='function' && rasterCoverageChanged())applyImagery();
 if(typeof syncLayersUI==='function')syncLayersUI();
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
 $('dock').classList.toggle('layers-open',open);
 if(!open)window.closeLayerLibrary?.(false);
 if(open&&typeof syncLayersUI==='function')syncLayersUI()
}
$('layersBtn').onclick=()=>layersOpen($('layers').hidden);$('hideLayers').onclick=()=>layersOpen(false);
document.addEventListener('pointerdown',e=>{
 if(!$('dock').contains(e.target)&&!e.target.closest?.('#layerDetails,.floatingLegend,#layerLibrary'))layersOpen(false);
 if(!$('search').parentElement.contains(e.target))$('hits').replaceChildren()
});
