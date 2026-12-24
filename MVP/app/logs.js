'use strict';
// Local error log for diagnosing failures reported by the map and scripts.
const LOG_STORAGE='geo.logs.v1',LOG_MAX=200;
let logEntries=[];
try{
 const saved=JSON.parse(localStorage.getItem(LOG_STORAGE)||'[]');
 if(Array.isArray(saved))logEntries=saved.filter(e=>e&&typeof e==='object'&&typeof e.message==='string').slice(-LOG_MAX)
}catch{}
function logsContext(extra){
 const ctx={};
 try{ctx.page=String(location.pathname||'').slice(0,160)}catch{}
 try{
  if(typeof map!=='undefined'&&map&&typeof map.getCenter==='function'){
   const c=map.getCenter();
   ctx.view={center:[+c.lng.toFixed(5),+c.lat.toFixed(5)],zoom:+map.getZoom().toFixed(2),pitch:+map.getPitch().toFixed(1),bearing:+map.getBearing().toFixed(1)};
   ctx.terrain=!!map.terrain;
  }
 }catch{}
 try{if(typeof preferences!=='undefined'&&preferences)ctx.prefs={base:preferences.base,terrain:!!preferences.terrain,contours:!!preferences.contours,space:preferences.space!==false,cloudMode:preferences.cloudMode,osmEnabled:!!preferences.osmEnabled,ggc250:!!preferences.ggc250,worldcover:!!preferences.worldcover};}catch{}
 try{if(typeof options!=='undefined'&&options)ctx.options={graphicsQuality:options.graphicsQuality,airQuality:options.airQuality,theme:document.documentElement.dataset.theme||'light'};}catch{}
 try{if(typeof contourActive!=='undefined')ctx.contours={active:!!contourActive,count:typeof contourLastCount==='number'?contourLastCount:undefined,key:typeof contourLastKey==='string'?contourLastKey.slice(0,180):undefined,blob:typeof contourBlobUrl==='string'?contourBlobUrl:undefined};}catch{}
 try{for(const k of Object.keys(extra||{}))if(extra[k]!==undefined)ctx[k]=extra[k]}catch{}
 return ctx
}
function logsSave(){
 let keep=logEntries.slice(-LOG_MAX);
 for(;;){
  try{localStorage.setItem(LOG_STORAGE,JSON.stringify(keep));logEntries=keep;return}catch{}
  if(keep.length<=2){logEntries=[];return}
  keep=keep.slice(Math.ceil(keep.length/2))
 }
}
const logRecent=new Map();
function logIssue(kind,message,error,extra){
 try{
  message=String(message??'Неизвестная ошибка').slice(0,800);
  const key=kind+'|'+message+'|'+(extra?.source||extra?.url||extra?.sourceId||'');
  const now=Date.now();
  if(logRecent.get(key)>now-5000)return;
  if(logRecent.size>40)logRecent.clear();
  logRecent.set(key,now);
  const entry={t:now,kind:String(kind||'error'),message};
  if(error&&typeof error==='object'){
   if(error.name)entry.name=String(error.name).slice(0,80);
   if(error.stack)entry.stack=String(error.stack).slice(0,2400);
  }
  entry.context=logsContext(extra);
  logEntries.push(entry);
  if(logEntries.length>LOG_MAX)logEntries=logEntries.slice(-LOG_MAX);
  logsSave();
  refreshLogsButton();
  if(document.getElementById('logsDialog')?.open)renderLogs()
 }catch{}
}
function logMapError(e){
 const err=e&&e.error||e,extra={};
 try{
  if(e){
   for(const k of ['sourceId','sourceDataType','dataType','layerId','coordinates'])if(e[k]!==undefined)extra[k]=e[k];
   if(e.tile){
    const c=e.tile.tileID?.canonical;
    extra.tile={source:e.tile.source||undefined,id:c?c.z+'/'+c.x+'/'+c.y:undefined,url:String(e.tile.request?.url||'').slice(0,300)}
   }
  }
  if(err&&typeof err==='object'){
   if(err.url)extra.url=String(err.url).slice(0,300);
   if(err.status!==undefined)extra.status=err.status;
   if(err.body?.type)extra.bodyType=err.body.type;
  }
 }catch{}
 logIssue('map',err?.message||String(err),err,extra)
}
function logsText(){
 if(!logEntries.length)return 'Журнал пуст.';
 const out=['GeoLoom · журнал ошибок · записей: '+logEntries.length];
 for(const e of logEntries.slice().reverse()){
  out.push('');
  out.push('['+new Date(e.t).toISOString()+'] '+e.kind+': '+e.message);
  if(e.name||e.stack){
   if(e.name)out.push('  '+e.name);
   if(e.stack)out.push('  '+e.stack.replace(/\n/g,'\n  '));
  }
  if(e.context)out.push('  context: '+JSON.stringify(e.context));
 }
 return out.join('\n')
}
function refreshLogsButton(){
 const el=document.getElementById('logsCount');
 if(el)el.textContent=logEntries.length?String(logEntries.length):'—'
}
function renderLogs(){
 const text=document.getElementById('logsText');
 if(text)text.value=logsText();
 const info=document.getElementById('logsInfo');
 if(info)info.textContent='Записей: '+logEntries.length+' · сохраняются на устройстве.';
 refreshLogsButton()
}
function openLogs(){
 const dlg=document.getElementById('logsDialog');
 if(!dlg)return;
 renderLogs();
 if(!dlg.open)dlg.showModal();
}
function clearLogs(){
 logEntries=[];logRecent.clear();logsSave();renderLogs()
}
window.addEventListener('error',e=>{
 const target=e.target;
 if(target&&target!==window){
  const src=target.currentSrc||target.src||target.href||'';
  logIssue('resource','Не удалось загрузить '+(target.tagName?target.tagName.toLowerCase():'ресурс')+': '+src,null,{url:String(src).slice(0,300)});
  return
 }
 logIssue('js',e.message||'Ошибка скрипта',e.error,{source:String(e.filename||'').slice(0,300),line:e.lineno||0,col:e.colno||0})
},true);
window.addEventListener('unhandledrejection',e=>{
 const r=e.reason;
 logIssue('promise',r?.message||String(r),r&&typeof r==='object'?r:null,{reasonType:typeof r})
});
window.addEventListener('webglcontextlost',e=>{
 const target=e.target;
 logIssue('webgl','Контекст WebGL потерян: '+(target?.id||'canvas'),null,{target:target?.id||''})
},true);
try{
 const wrapConsole=(method,kind)=>{
  const original=console[method].bind(console);
  console[method]=(...args)=>{
   try{
    const message=args.map(a=>a instanceof Error?a.message:typeof a==='string'?a:JSON.stringify(a)).join(' ').slice(0,800);
    logIssue(kind,message,args.find(a=>a instanceof Error),null)
   }catch{}
   original(...args)
  }
 };
 wrapConsole('error','console');
 wrapConsole('warn','warn')
}catch{}
window.addEventListener('load',()=>{
 const extra={};
 try{extra.scripts=[...document.scripts].map(s=>s.getAttribute('src')).filter(Boolean)}catch{}
 logIssue('app','Запуск приложения',null,extra)
},{once:true});
(function bindLogsUi(){
 const dlg=document.getElementById('logsDialog');
 if(dlg){
  document.getElementById('closeLogs')?.addEventListener('click',()=>dlg.close());
  document.getElementById('logsCopy')?.addEventListener('click',async()=>{
   const btn=document.getElementById('logsCopy'),old=btn.textContent;
   let ok=false;
   try{await navigator.clipboard.writeText(logsText());ok=true}catch{}
   if(!ok){
    const ta=document.getElementById('logsText');
    if(ta){ta.focus();ta.select();try{ok=document.execCommand('copy')}catch{}}
   }
   btn.textContent=ok?'Скопировано':'Не удалось';
   setTimeout(()=>{btn.textContent=old},1500)
  });
  document.getElementById('logsDownload')?.addEventListener('click',()=>{
   const url=URL.createObjectURL(new Blob([logsText()],{type:'text/plain;charset=utf-8'}));
   const a=document.createElement('a');
   a.href=url;a.download='geoloom-errors-'+new Date().toISOString().replace(/[:.]/g,'-')+'.txt';a.click();
   setTimeout(()=>URL.revokeObjectURL(url),2000)
  });
  document.getElementById('logsClear')?.addEventListener('click',()=>{if(confirm('Очистить журнал ошибок?'))clearLogs()});
 }
 document.getElementById('logsOpen')?.addEventListener('click',()=>{
  const opts=document.getElementById('options');
  if(opts?.open)opts.close();
  openLogs()
 });
 refreshLogsButton()
})();
