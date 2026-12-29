'use strict';
// Only action names cross the bridge. The native host owns release selection and trust.
function updateAboutLabel(){
 return 'О GeoLoom '+(window.__geoLoomAppInfo?.version||'')+
  (document.querySelector('#prefsNav [data-section="aboutApp"].hasUpdate')?' · доступно обновление':'')
}
function initUpdate(){
 const get=id=>document.getElementById(id);
 if(!get('updateStatus'))return;
 const app=window.__geoLoomAppInfo||{},bridge=window.chrome?.webview;
 const channel=app.updateChannel||'Stable',lastKey='geo.update.lastSuccess.'+channel;
 const check=get('updateCheck'),status=get('updateStatus'),install=get('updateInstall');
 const panel=get('updatePanel'),link=get('updateReleaseLink');
 document.documentElement.dataset.appVersion=app.version||'';
 get('appVersion').textContent=app.version||'Web';
 get('appVersionMeta').textContent=[channel,app.build&&'Сборка '+app.build,
  app.revision?.slice(0,10),app.buildDate&&new Date(app.buildDate).toLocaleString('ru-RU'),app.backend].filter(Boolean).join(' · ');
 const send=action=>bridge.postMessage({type:'update',action});
 // First local map render, independent of the availability of remote tiles.
 if(bridge&&typeof map!=='undefined'&&typeof fail!=='undefined'){
  const started=()=>{if(!fail)send('started')};
  if(map.loaded())started();else map.once('render',started)
 }
 if(!bridge||!app.canInstall){
  check.disabled=true;
  status.textContent=app.host?'Проверка отключена для QA и сборок без доверенного ключа.':'Обновления доступны в настольной версии.';
  return
 }
 function button(label,handler,parent){
  const button=document.createElement('button');
  button.type='button';button.textContent=label;button.hidden=true;
  button.addEventListener('click',handler);parent.append(button);return button
 }
 const cancel=button('Отменить загрузку',()=>send('cancel'),install.parentElement);
 const later=button('Установить позже',()=>{
  later.hidden=true;status.textContent='Установка отложена до вашего подтверждения.'
 },install.parentElement);
 const back=button('Вернуться к предыдущей версии',()=>send('rollback'),panel.parentElement);
 const progress=document.createElement('progress');
 progress.hidden=true;progress.style.width='100%';progress.ariaLabel='Загрузка обновления';
 get('updateTitle').after(progress);
 let state='idle',last=0,checking=false;
 try{last=Number(localStorage.getItem(lastKey))||0}catch{}
 function renderLast(){
  get('updateLast').textContent=last?'Последняя успешная проверка · '+new Date(last).toLocaleString('ru-RU'):'Проверка ещё не выполнялась.'
 }
 const size=bytes=>(bytes/1048576).toLocaleString('ru-RU',{maximumFractionDigits:2})+' МБ';
 bridge.addEventListener('message',event=>{
  const data=event.data;
  if(data?.type!=='update')return;
  state=data.status;
  const r=data.latest,busy=['checking','downloading','verifying','installing'].includes(state);
  if(checking&&['available','current','ready'].includes(state)){
   last=Date.now();try{localStorage.setItem(lastKey,String(last))}catch{}renderLast()
  }
  if(state!=='checking')checking=false;
  check.disabled=busy;
  check.textContent=state==='checking'?'Проверка…':state==='error'?'Повторить проверку':'Проверить обновления';
  status.classList.toggle('error',state==='error');
  status.textContent=data.message;
  back.hidden=!data.canRollback;back.disabled=busy;
  document.querySelector('#prefsNav [data-section="aboutApp"]')?.classList.toggle('hasUpdate',!!r);
  panel.hidden=!r;
  if(!r)return;
  get('updateTitle').textContent='GeoLoom '+r.Version+' · сборка '+r.Build+' · '+size(r.Size);
  get('updateNotes').textContent=r.Notes||'Изменения не описаны.';
  link.href='https://github.com/mtul-design/GeoLoom/releases/tag/'+encodeURIComponent(r.Tag);
  progress.hidden=cancel.hidden=state!=='downloading';
  if(!progress.hidden){
   progress.max=r.Size;progress.value=data.received||0;
   status.textContent+=' '+Math.floor(100*progress.value/progress.max)+'% · '+size(data.speed||0)+'/с'
  }
  install.hidden=busy;
  install.textContent=state==='ready'?'Установить и перезапустить':state==='error'?'Повторить загрузку':'Скачать';
  later.hidden=state!=='ready';
  if(state==='available'&&typeof notify==='function')notify('Доступно обновление GeoLoom '+r.Version,'update')
 });
 function runCheck(){checking=true;send('check')}
 check.addEventListener('click',runCheck);
 install.addEventListener('click',()=>send(state==='ready'?'install':'download'));
 renderLast();
 const frequency=typeof options==='undefined'?'daily':options.updateFrequency;
 const age=Date.now()-last;
 if(frequency==='startup'||(frequency!=='manual'&&(age<0||age>=86400000)))runCheck();
 else send('resume')
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initUpdate,{once:true});
else initUpdate();
