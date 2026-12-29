'use strict';
// Update check against GitHub Releases and installer handoff to the desktop host.
const UPDATE_REPO='mtul-design/GeoLoom';
const experimentalChannel=window.__geoLoomAppInfo?.channel==='desktop-vulkan';
const UPDATE_LAST='geo.update.lastSuccess';
function lastCheck(){try{return Number(localStorage.getItem(UPDATE_LAST))||0}catch{return 0}}
function installBusy(){return ['downloading','verifying','installing'].includes(updateState.status)}
const UPDATE_FALLBACK_VERSION='1.0.8-rc.2';
let updateInfo=window.__geoLoomAppInfo||null;
let updateState={status:'idle',current:updateInfo?.version||UPDATE_FALLBACK_VERSION,latest:null,release:null,error:'',message:'',install:null};
let updateChecking=false;

function updateVersion(){return String(updateInfo?.version||updateInfo?.fullVersion?.split('+')[0]||UPDATE_FALLBACK_VERSION).replace(/^v/i,'')}
function updateFullVersion(){return updateInfo?.fullVersion||updateVersion()}
function compareVersions(a,b){
 const parse=v=>String(v).replace(/^v/i,'').split('+')[0].split(/-(.*)/);
 const [x,xpre]=parse(a),[y,ypre]=parse(b);
 for(const [left,right,pre] of [[x,y,false],[xpre,ypre,true]]){
  if(left===right)continue;
  if(left===undefined||right===undefined)return left===undefined?1:-1;
  const l=left.split('.'),r=right.split('.');
  for(let i=0;i<Math.max(l.length,r.length);i++){
   if(l[i]===r[i])continue;
   if(i>=l.length||i>=r.length)return i>=l.length?-1:1;
   const ln=/^\d+$/.test(l[i]),rn=/^\d+$/.test(r[i]);
   if(pre&&ln!==rn)return ln?-1:1;
   if(ln&&rn){if(+l[i]!==+r[i])return +l[i]>+r[i]?1:-1}
   else return l[i]>r[i]?1:-1
  }
 }
 return 0
}
function updateAboutLabel(){
 const cur=updateVersion();
 if(updateState.status==='available'&&updateState.latest)return 'О GeoLoom '+cur+' · доступно '+updateState.latest.version;
 return 'О GeoLoom '+cur
}
function updateReleaseNotes(text){
 const s=String(text||'').trim();
 if(!s)return 'Описание релиза не указано.';
 return s.length>1600?s.slice(0,1590)+'…':s
}
function updateRender(){
 const ver=updateVersion();
 const verEl=document.getElementById('appVersion');if(verEl)verEl.textContent=ver;
 const meta=document.getElementById('appVersionMeta');
 if(meta)meta.textContent='Сборка '+updateFullVersion()+(updateInfo?.host?' · настольное приложение':'');
 const st=document.getElementById('updateStatus'),panel=document.getElementById('updatePanel'),installBtn=document.getElementById('updateInstall'),link=document.getElementById('updateReleaseLink'),title=document.getElementById('updateTitle'),notes=document.getElementById('updateNotes');
 if(!st)return;
 const setStatus=(text,isError)=>{st.textContent=text;st.classList.toggle('error',!!isError)};
 if(experimentalChannel){
  if(meta)meta.textContent+=' · '+updateInfo.profile;
  setStatus('Для экспериментальной версии используется отдельный канал.');
  document.getElementById('updateCheck').hidden=true;
  return
 }
 const last=document.getElementById('updateLast');
 if(last)last.textContent=lastCheck()?'Последняя успешная проверка · '+new Date(lastCheck()).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'}):'';
 if(meta&&updateInfo?.host)meta.textContent='Сборка '+ver+(updateInfo.revision?'+'+updateInfo.revision.slice(0,8):'')+(updateInfo.backend?' · '+updateInfo.backend:'');
 const latest=updateState.latest;
 document.querySelector('#prefsNav [data-section="aboutApp"]')?.classList.toggle('hasUpdate',updateState.status==='available');
 if(updateState.status==='checking'){
  setStatus('Проверка обновлений на GitHub…');
 }else if(updateState.status==='available'&&latest){
  setStatus('Доступна новая версия GeoLoom '+latest.version+' (установлена '+ver+')');
 }else if(updateState.status==='current'&&latest){
  const newer=compareVersions(ver,latest.version)>0;
  setStatus(newer?'Установлена '+ver+' · последний релиз на GitHub: '+latest.version:'Установлена последняя версия: '+ver);
 }else if(updateState.status==='error'){
  setStatus((updateState.install?'Не удалось установить обновление':'Не удалось проверить обновления')+(updateState.error?': '+updateState.error:''),true);
 }else if(updateState.status==='installing'){
  setStatus(updateState.message||'Установка обновления…',false);
 }else if(updateState.status==='downloading'){
  setStatus(updateState.message||'Скачивание установщика…',false);
 }else if(updateState.status==='verifying'){
  setStatus(updateState.message||'Проверка контрольной суммы…',false);
 }else if(updateState.status==='ready'){
  setStatus(updateState.message||'Установщик готов',false);
 }else if(updateState.status==='idle'){
  setStatus(lastCheck()?'Проверить наличие новой версии можно вручную.':'Проверка обновлений ещё не выполнялась.');
 }
 const showPanel=(updateState.status==='available'||updateState.status==='error')&&latest&&compareVersions(latest.version,ver)>0;
 if(panel)panel.hidden=!showPanel;
 if(showPanel&&latest){
  if(title)title.textContent='GeoLoom '+latest.version;
  if(notes)notes.textContent=updateReleaseNotes(latest.notes)+(!latest.installer||!latest.checksum?'\nДля установки не хватает файла выпуска или контрольной суммы. Откройте страницу выпуска.':'');
  if(link){
   link.href=latest.html_url;
   link.textContent='Открыть релиз на GitHub';
  }
  if(installBtn){
   const canAuto=updateInfo?.canInstall===true&&!!(latest.installer&&latest.checksum);
   installBtn.hidden=!canAuto;
   installBtn.disabled=!canAuto||updateChecking||updateState.status!=='available';
   installBtn.textContent=latest.installer?'Скачать и установить':'Установщик не приложен'
  }
 }
 const checkBtn=document.getElementById('updateCheck');
 if(checkBtn){checkBtn.disabled=updateChecking||installBusy();checkBtn.textContent=updateChecking?'Проверка…':'Проверить обновления'}

}
function updateNotify(text,key){
 try{if(typeof notify==='function')notify(text,key||'update')}catch{}
}
function parseRelease(rel){
  const tag=String(rel.tag_name||rel.name||'').trim();
  const version=tag.replace(/^v/i,'');
  if(!/^v?\d+\.\d+\.\d+$/.test(tag)||rel.draft||rel.prerelease)throw Error('ожидался стабильный выпуск GeoLoom');
  const assets=Array.isArray(rel.assets)?rel.assets:[];
  const releases='https://github.com/'+UPDATE_REPO+'/releases/';
  const asset=ext=>{
   const name='GeoLoom-Setup-'+version+'.'+ext;
   return assets.find(a=>a?.name===name&&a.browser_download_url===releases+'download/'+tag+'/'+name)
  };
  const installer=asset('exe'),checksum=asset('sha256');
  return {
   version,tag,html_url:releases+'tag/'+tag,
   published_at:rel.published_at||'',notes:rel.body||'',
   installer:installer?{name:installer.name,url:installer.browser_download_url,size:installer.size||0}:null,
   checksum:checksum?{name:checksum.name,url:checksum.browser_download_url,size:checksum.size||0}:null
  };
}
async function checkForUpdates(manual=false){
 if(experimentalChannel||updateChecking||installBusy())return updateState;
 updateState.install=null;updateState.latest=null;updateChecking=true;updateState.status='checking';updateRender();
 if(typeof logEvent==='function')logEvent('debug','update','Проверка обновлений GitHub',{current:updateVersion(),manual});
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
 try{
  const res=await fetch('https://api.github.com/repos/'+UPDATE_REPO+'/releases/latest',{
   cache:'no-store',signal:ctrl.signal,
   headers:{Accept:'application/vnd.github+json'}
  });
  if(res.status===404){throw Error('релизы ещё не опубликованы')}
  if(res.status===403||res.status===429){throw Error('лимит запросов GitHub API исчерпан, попробуйте позже')}
  if(!res.ok)throw Error('GitHub API HTTP '+res.status);
  const rel=await res.json();
  const latest=parseRelease(rel);
  try{
   const assets=[latest.installer,latest.checksum].filter(Boolean).map(a=>({name:a.name,browser_download_url:a.url,size:a.size}));
   localStorage.setItem('geo.update.release',JSON.stringify({tag_name:latest.tag,body:updateReleaseNotes(latest.notes),assets}));
   localStorage.setItem(UPDATE_LAST,String(Date.now()))
  }catch{}
  updateState.latest=latest;updateState.release=rel;updateState.error='';
  if(compareVersions(latest.version,updateVersion())>0){
   updateState.status='available';updateState.message='';
   if(typeof logEvent==='function')logEvent('info','update','Доступно обновление',{current:updateVersion(),latest:latest.version,installer:!!latest.installer,checksum:!!latest.checksum});
   if(manual)updateNotify('Доступна версия GeoLoom '+latest.version,'update')
   else updateNotify('Доступно обновление GeoLoom '+latest.version,'update')
  }else{
   updateState.status='current';updateState.message='';
   if(typeof logEvent==='function')logEvent('info','update','Обновления не требуются',{current:updateVersion(),latest:latest.version});
   if(manual)updateNotify('Новых версий нет','update')
  }
 }catch(error){
  const msg=error?.name==='AbortError'?'истекло время ожидания GitHub API':(error?.message||String(error));
  updateState.status='error';updateState.error=msg;
  if(typeof logEvent==='function')logEvent('warn','update','Ошибка проверки обновлений: '+msg,{manual,errorName:error?.name||''});
  if(manual)updateNotify('Не удалось проверить обновления: '+msg,'update')
 }finally{
  clearTimeout(timer);updateChecking=false;updateRender()
 }
 return updateState
}
function updateInstall(){
 if(updateInfo?.canInstall!==true)return;
 const latest=updateState.latest;
 if(!latest||updateState.status!=='available')return;
 if(!latest.installer||!latest.checksum){
  updateNotify('В релизе нет установщика или .sha256 — откройте страницу релиза','update');
  if(typeof logEvent==='function')logEvent('warn','update','Автоустановка недоступна: нет установщика или контрольной суммы',{version:latest.version});
  return
 }
 const payload={type:'updateInstall',version:latest.version,installerUrl:latest.installer.url,checksumUrl:latest.checksum.url,releaseUrl:latest.html_url};
 if(typeof logEvent==='function')logEvent('info','update','Запрошена установка обновления',payload);
 if(window.chrome?.webview?.postMessage){
  updateState.install=latest.version;updateState.status='downloading';updateState.message='Скачивание установщика…';updateRender();
  try{window.chrome.webview.postMessage(payload)}catch(error){
   updateState.status='error';updateState.error=error?.message||String(error);updateRender();
   if(typeof logIssue==='function')logIssue('update','Не удалось передать запрос установки: '+(error?.message||error),error,payload);updateRender()
  }
 }else{
  updateNotify('Установка из приложения доступна только в настольной версии; откройте релиз на GitHub','update');
  try{window.open(latest.html_url,'_blank','noopener')}catch{}
 }
}
window.__geoLoomUpdateState=function(state){
 try{
  if(!state||typeof state!=='object')return;
  const st=String(state.state||state.status||'');
  updateState.status=st==='status'?updateState.status:st;
  updateState.message=String(state.message||'');
  if(st==='error'){updateState.error=String(state.message||'Ошибка установки');updateState.status='error';if(typeof logIssue==='function')logIssue('update',updateState.error,null,{stage:'install'})}
  else if(st==='available'||st==='current'){}
  if(typeof logEvent==='function'&&st&&st!=='idle')logEvent(st==='error'?'error':'info','update','Обновление: '+st+(updateState.message?' · '+updateState.message:''),{state:st});
  updateRender()
 }catch{}
};
function initUpdate(){
 if(!document.getElementById('updateStatus'))return;
 const ver=updateVersion();
 document.documentElement.dataset.appVersion=ver;
 const btn=document.getElementById('updateCheck');
 if(btn)btn.addEventListener('click',()=>checkForUpdates(true));
 const install=document.getElementById('updateInstall');
 if(install)install.addEventListener('click',updateInstall);
 updateRender();
 if(typeof logEvent==='function')logEvent('info','update','Версия приложения '+updateFullVersion(),{version:ver,host:!!updateInfo?.host});
 const frequency=typeof options==='undefined'?'daily':options.updateFrequency;
 const age=Date.now()-lastCheck();
 if(experimentalChannel)return;
 if(frequency!=='startup'&&age>=0&&age<86400000){
  try{
   const cached=parseRelease(JSON.parse(localStorage.getItem('geo.update.release')));
   updateState.latest=cached;
   updateState.status=compareVersions(cached.version,ver)>0?'available':'current';
   updateRender();
   return
  }catch{/* A missing or invalid cache requires a fresh check. */}
 }
 if(frequency!=='manual')checkForUpdates(false);
}
if(typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initUpdate,{once:true});
 else initUpdate()
}
