'use strict';
// Update check against GitHub Releases and installer handoff to the desktop host.
const UPDATE_REPO='mtul-design/GeoLoom';
const experimentalChannel=window.__geoLoomAppInfo?.channel==='desktop-vulkan';
const UPDATE_FALLBACK_VERSION='1.0.7';
let updateInfo=window.__geoLoomAppInfo||null;
let updateState={status:'idle',current:updateInfo?.version||UPDATE_FALLBACK_VERSION,latest:null,release:null,error:'',message:'',install:null};
let updateChecking=false;

function updateVersion(){return String(updateInfo?.version||updateInfo?.fullVersion?.split('+')[0]||UPDATE_FALLBACK_VERSION).replace(/^v/i,'')}
function updateFullVersion(){return updateInfo?.fullVersion||updateVersion()}
function compareVersions(a,b){
 const pa=String(a||'').replace(/^v/i,'').split('-')[0].split('.').map(n=>parseInt(n,10)||0);
 const pb=String(b||'').replace(/^v/i,'').split('-')[0].split('.').map(n=>parseInt(n,10)||0);
 for(let i=0;i<Math.max(pa.length,pb.length);i++){
  const d=(pa[i]||0)-(pb[i]||0);if(d)return d>0?1:-1
 }
 return 0
}
function updateSafeUrl(url){
 try{const u=new URL(url);return u.protocol==='https:'&&((u.hostname==='github.com'&&u.pathname.startsWith('/'+UPDATE_REPO+'/releases/'))||u.hostname==='api.github.com')}catch{return false}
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
  if(meta)meta.textContent+=' · экспериментальный канал · профиль '+updateInfo.profile;
  setStatus('Desktop Vulkan обновляется отдельной сборкой. Установщик стабильной версии не применяется.');
  if(panel)panel.hidden=true;
  const check=document.getElementById('updateCheck');
  if(check)check.hidden=true;
  return
 }
 const latest=updateState.latest;
 if(updateState.status==='checking'){
  setStatus('Проверка обновлений на GitHub…');
 }else if(updateState.status==='available'&&latest){
  setStatus('Доступна новая версия GeoLoom '+latest.version+' (установлена '+ver+')');
 }else if(updateState.status==='current'&&latest){
  const newer=compareVersions(ver,latest.version)>0;
  setStatus(newer?'Установлена '+ver+' · последний релиз на GitHub: '+latest.version:'Установлена последняя версия: '+ver);
 }else if(updateState.status==='error'){
  setStatus('Не удалось проверить обновления'+(updateState.error?': '+updateState.error:''),true);
 }else if(updateState.status==='installing'){
  setStatus(updateState.message||'Установка обновления…',false);
 }else if(updateState.status==='downloading'){
  setStatus(updateState.message||'Скачивание установщика…',false);
 }else if(updateState.status==='verifying'){
  setStatus(updateState.message||'Проверка контрольной суммы…',false);
 }else if(updateState.status==='ready'){
  setStatus(updateState.message||'Установщик готов',false);
 }else if(updateState.status==='idle'){
  setStatus('Проверка обновлений ещё не выполнялась.');
 }
 const showPanel=updateState.status==='available'&&latest;
 if(panel)panel.hidden=!showPanel;
 if(showPanel&&latest){
  if(title)title.textContent='GeoLoom '+latest.version;
  if(notes)notes.textContent=updateReleaseNotes(latest.notes);
  if(link){
   link.href=updateSafeUrl(latest.html_url)?latest.html_url:'https://github.com/'+UPDATE_REPO+'/releases';
   link.textContent='Открыть релиз на GitHub';
  }
  if(installBtn){
   const canAuto=updateInfo?.canInstall!==false&&!!(latest.installer&&latest.checksum);
   installBtn.hidden=!canAuto;
   installBtn.disabled=!canAuto||updateChecking||updateState.status!=='available';
   installBtn.textContent=latest.installer?'Скачать и установить':'Установщик не приложен'
  }
 }
 const checkBtn=document.getElementById('updateCheck');
 if(checkBtn){checkBtn.disabled=updateChecking;checkBtn.textContent=updateChecking?'Проверка…':'Проверить обновления'}
 if(typeof logEvent==='function'&&updateState.status!=='idle'){/* events are logged at transitions */}
}
function updateNotify(text,key){
 try{if(typeof notify==='function')notify(text,key||'update')}catch{}
}
async function checkForUpdates(manual=false){
 if(experimentalChannel||updateChecking)return updateState;
 updateChecking=true;updateState.status='checking';updateRender();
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
  const tag=String(rel.tag_name||rel.name||'').trim();
  const version=tag.replace(/^v/i,'');
  if(!version)throw Error('в ответе GitHub нет тега версии');
  const assets=Array.isArray(rel.assets)?rel.assets:[];
  const installer=assets.find(a=>a&&/^GeoLoom-Setup-.*\.exe$/i.test(String(a.name||''))&&updateSafeUrl(a.browser_download_url));
  const checksum=assets.find(a=>a&&a.name&&installer&&String(a.name)===String(installer.name).replace(/\.exe$/i,'.sha256')&&updateSafeUrl(a.browser_download_url));
  const latest={
   version,tag,html_url:updateSafeUrl(rel.html_url)?rel.html_url:'https://github.com/'+UPDATE_REPO+'/releases/tag/'+encodeURIComponent(tag),
   published_at:rel.published_at||'',notes:rel.body||'',
   installer:installer?{name:installer.name,url:installer.browser_download_url,size:installer.size||0}:null,
   checksum:checksum?{name:checksum.name,url:checksum.browser_download_url,size:checksum.size||0}:null
  };
  updateState.latest=latest;updateState.release=rel;updateState.error='';
  if(compareVersions(latest.version,updateVersion())>0){
   updateState.status='available';updateState.message='';
   if(typeof logEvent==='function')logEvent('info','update','Доступно обновление',{current:updateVersion(),latest:latest.version,installer:!!latest.installer,checksum:!!latest.checksum});
   if(manual)updateNotify('Доступна версия GeoLoom '+latest.version,'update')
   else updateNotify('Доступно обновление GeoLoom '+latest.version,'update')
  }else{
   updateState.status='current';updateState.message='';
   if(typeof logEvent==='function')logEvent('info','update','Обновления не требуются',{current:updateVersion(),latest:latest.version});
   if(manual)updateNotify('Установлена последняя версия GeoLoom '+updateVersion(),'update')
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
 if(updateInfo?.canInstall===false)return;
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
  updateState.status='downloading';updateState.message='Скачивание установщика…';updateRender();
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
 checkForUpdates(false);
}
if(typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initUpdate,{once:true});
 else initUpdate()
}
