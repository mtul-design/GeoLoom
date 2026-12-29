'use strict';
// Structured application event log: IndexedDB ring buffer, UI/network/map/error hooks.
const LOG_DB_NAME='geoloom-logs',LOG_DB_VERSION=1,LOG_STORE='events';
const LOG_MAX=20000,LOG_FALLBACK_MAX=2000,LOG_MAX_BYTES=8*1024*1024;
const LOG_STORAGE='geo.logs.v2',LOG_LEGACY_STORAGE='geo.logs.v1';
const LOG_LEVELS=['debug','info','warn','error'];
let logEntries=[],logPending=[],logBytes=0,logCutoffSeq=0;
let logSeq=Date.now()*1000;
const logSession=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
let logDBPromise=null,logFlushTimer=0,logFlushChain=Promise.resolve(),logGeneration=0;
let logFilters={level:'all',category:'all',query:''},logAuto=true;
let logInLog=false,logHostFlushed=false,logUiBound=false,logMapBound=false,logFetchBound=false;

// --- lightweight optimization counters (aggregate only, no per-tile logging) ----
function perfZero(){
 return {
  frames:{total:0,over50:0,p95:0,frameMs:16},
  queue:{enqueued:0,started:0,completed:0,failed:0,aborted:0,waitTotalMs:0,waitSamples:0,networkTotalMs:0,networkSamples:0,active:0,queued:0,maxActive:0,high:0,auto:0,low:0},
  cache:{reserveHits:0,reserveMisses:0,hdReserveHits:0,hdReserveMisses:0,demHits:0,demMisses:0,idbHits:0,idbMisses:0,reserveBytes:0,hdReserveBytes:0,reserveLimitBytes:0,hdReserveLimitBytes:0,reserveEvictions:0,hdReserveEvictions:0,demSampleBytes:0,demSampleLimitBytes:16*1024*1024},
  prefetch:{stored:0,consumed:0,forecastStored:0,forecastConsumed:0,aborted:0,passes:0,active:0},
  dem:{requests:0,hits:0,misses:0,aborted:0,decodeMs:0,decodeCount:0,active:0,queued:0,maxActive:0,high:0,auto:0,low:0},
  contours:{updates:0,applied:0,failed:0,aborted:0,cached:0,cacheHits:0,cacheMisses:0,cacheBytes:0,cacheLimitBytes:0},
  network:{rasterMs:0,demMs:0,samples:0,slow:false,speculativeAllowed:true,effectiveType:'',saveData:false}
 }
}
let perfStats=perfZero();
const perfFrameRing=new Float32Array(120);
let perfFrameCount=0,perfFrameHead=0;
function perfInc(group,key,n=1){const g=perfStats[group];if(g)g[key]=(Number(g[key])||0)+n}
function perfMax(group,key,value){const g=perfStats[group];if(g&&value>g[key])g[key]=value}
function perfFrame(dt){
 const f=perfStats.frames;f.total++;if(dt>50)f.over50++;
 perfFrameRing[perfFrameHead]=dt;perfFrameHead=(perfFrameHead+1)%perfFrameRing.length;
 if(perfFrameCount<perfFrameRing.length)perfFrameCount++
}
function perfP95(){
 if(!perfFrameCount)return 0;
 const a=Array.from(perfFrameRing.subarray(0,perfFrameCount)).sort((x,y)=>x-y);
 return Math.round(a[Math.min(a.length-1,Math.ceil(a.length*.95)-1)]*10)/10
}
function perfSnapshot(){
 perfStats.frames.p95=perfP95();
 perfStats.frames.frameMs=typeof frameMs==='number'?+frameMs.toFixed(1):16;
 perfStats.queue.active=typeof activeTiles==='number'?activeTiles:0;
 perfStats.queue.queued=typeof tileQueue!=='undefined'?tileQueue.length:0;
 const reserveMap=typeof reserve!=='undefined'?reserve:null,hdMap=typeof hdReserve!=='undefined'?hdReserve:null;
 let reserveUsed=0,hdUsed=0;
 if(typeof reserveBytes!=='number'&&reserveMap)for(const b of reserveMap.values())reserveUsed+=b?.byteLength||0;
 if(typeof hdReserveBytes!=='number'&&hdMap)for(const b of hdMap.values())hdUsed+=b?.byteLength||0;
 perfStats.cache.reserveBytes=typeof reserveBytes==='number'?reserveBytes:reserveUsed;
 perfStats.cache.hdReserveBytes=typeof hdReserveBytes==='number'?hdReserveBytes:hdUsed;
 const preset=typeof graphicsPreset==='function'?graphicsPreset():null;
 perfStats.cache.reserveLimitBytes=preset?.reserveBytes||0;
 perfStats.cache.hdReserveLimitBytes=preset?.hdReserveBytes||0;
 if(typeof nearbyTiles!=='undefined'){
  perfStats.cache.demSampleLimitBytes=nearbyTiles.demBytes();
  perfStats.cache.nearbyBytes=nearbyTiles.used()
 }
 perfStats.cache.demSampleBytes=typeof sampleBytes==='number'?sampleBytes:0;
 perfStats.prefetch.active=typeof warmController!=='undefined'&&warmController?1:0;
 perfStats.dem.active=typeof activeDemTiles==='number'?activeDemTiles:0;
 perfStats.dem.queued=typeof demQueue!=='undefined'?demQueue.length:0;
 perfStats.contours.cacheBytes=typeof contourCacheBytes==='number'?contourCacheBytes:0;
 perfStats.contours.cacheLimitBytes=typeof CONTOUR_CACHE_LIMIT==='number'?CONTOUR_CACHE_LIMIT:0;
 if(typeof networkSnapshot==='function')Object.assign(perfStats.network,networkSnapshot());
 return JSON.parse(JSON.stringify(perfStats))
}
function perfReset(){
 perfStats=perfZero();
 perfFrameCount=0;perfFrameHead=0;perfFrameRing.fill(0);
 if(typeof resetPrefetchState==='function')resetPrefetchState();
 return perfSnapshot()
}
window.__perfSnapshot=perfSnapshot;
window.__perfReset=perfReset;

function logClamp(s,n){s=String(s??'');return s.length>n?s.slice(0,n-1)+'…':s}
// Apply the same boundary to new events and records from previous versions.
function logRedact(value){
 return String(value??'')
  .replace(/\bfile:\/\/[^\r\n]*/gi,'[файл]')
  .replace(/\b[a-z][\w+.-]*:\/\/[^\s"'<>]+/gi,raw=>{
   try{
    const u=new URL(raw);
    if(!/^https?:$/.test(u.protocol))return '[тайл]';
    const local=u.origin===location.origin&&/^\/[\w.-]+\.(js|css|html|png|ico)$/.test(u.pathname);
    return u.hostname+(local?u.pathname:'')
   }catch{return '[адрес]'}
  })
  .replace(/(?:[a-z]:[\\/]|\\\\|\/(?:Users|home|tmp)\/)[^\r\n]*/gi,'[путь]')
  .replace(/\b(?:bbox|token|key|password|authorization|access_token|api_key)\s*[:=]\s*[^\r\n]*/gi,'[скрыто]')
  .replace(/\b\d{1,2}\/\d+\/\d+\b/g,'[тайл]')
  .replace(/-?\d{1,3}\.\d{4,}\s*[,; ]\s*-?\d{1,3}\.\d{4,}/g,'[координаты]')
}
function logEntrySize(e){try{return JSON.stringify(e).length}catch{return 256}}
function logSafe(value,depth=0){
 if(value===undefined)return undefined;
 if(value===null||typeof value==='boolean')return value;
 if(typeof value==='number')return Number.isFinite(value)?value:String(value);
 if(typeof value==='string')return logClamp(logRedact(value),500);
 if(value instanceof Error)return {name:value.name,message:logClamp(logRedact(value.message),300),stack:logClamp(logRedact(value.stack),1200)};
 if(depth>2)return '[глубина]';
 if(Array.isArray(value))return value.slice(0,20).map(v=>logSafe(v,depth+1));
 if(typeof value==='object'){
  const out={};let count=0;
  for(const k of Object.keys(value)){
   if(count++>=25)break;
   if(logRedact(k)!==k)continue;
   if(/^(?:__proto__|constructor|prototype|path|file|fileName|appDir|exe|profile|bbox|coords?|coordinates|center|lng|lat|lon|token|secret|password|authorization|apiKey|access_token|key|contents?|notes?|raw|_truncated)$/i.test(k))continue;
   try{const v=logSafe(value[k],depth+1);if(v!==undefined)out[k]=v}catch{}
  }
  return out
 }
 return logClamp(String(value),200)
}
function logSafeData(data){
 if(data===undefined||data===null)return undefined;
 try{
  const safe=logSafe(data),text=JSON.stringify(safe);
  if(!text||text==='{}'||text==='[]'||text==='null')return undefined;
  if(text.length>4000)return {_truncated:logClamp(text,3900)};
  return safe
 }catch{return {_unserializable:true}}
}
function logsContext(){
 const ctx={};
 try{ctx.page=String(location.pathname||'').slice(0,160)}catch{}
 try{
  if(typeof map!=='undefined'&&map&&typeof map.getCenter==='function'){
   ctx.view={zoom:+map.getZoom().toFixed(2),pitch:+map.getPitch().toFixed(1),bearing:+map.getBearing().toFixed(1)};
   ctx.terrain=!!map.terrain;
   if(typeof cameraAltitude==='function'){const a=cameraAltitude();if(Number.isFinite(a))ctx.altitude=Math.round(a)}
  }
 }catch{}
 try{if(typeof preferences!=='undefined'&&preferences)ctx.prefs={base:preferences.base,terrain:!!preferences.terrain,contours:!!preferences.contours,space:preferences.space!==false,cloudMode:preferences.cloudMode,osmEnabled:!!preferences.osmEnabled,worldcover:!!preferences.worldcover,satelliteMode:preferences.satelliteMode};}catch{}
 try{if(typeof options!=='undefined'&&options)ctx.options={graphicsQuality:options.graphicsQuality,airQuality:options.airQuality,theme:document.documentElement.dataset.theme||'light'};}catch{}
 try{if(typeof contourActive!=='undefined')ctx.contours={active:!!contourActive,count:typeof contourLastCount==='number'?contourLastCount:undefined,key:typeof contourLastKey==='string'?contourLastKey.slice(0,180):undefined};}catch{}
 return ctx
}
function logTrim(){
 while(logEntries.length>LOG_MAX||(logBytes>LOG_MAX_BYTES&&logEntries.length>1)){
  const old=logEntries.shift();if(!old)break;
  logBytes-=logEntrySize(old);logCutoffSeq=Math.max(logCutoffSeq,old.seq||0)
 }
 if(logBytes<0)logBytes=0
}
function logAppend(entry){
 logEntries.push(entry);logBytes+=logEntrySize(entry);logTrim();
 logPending.push(entry);
 if(logPending.length>=50)logFlushNow();
 else if(!logFlushTimer)logFlushTimer=setTimeout(logFlushNow,200);
}
function logEvent(level,category,message,data,stack){
 if(logInLog)return null;
 let entry=null;
 try{
  logInLog=true;
  level=LOG_LEVELS.includes(level)?level:'info';
  entry={seq:Math.max(logSeq+1,Date.now()*1000),t:Date.now(),session:logSession,level,category:logClamp(category||'app',40),message:logClamp(logRedact(message),1000)};
  logSeq=entry.seq;
  const safe=logSafeData(data);if(safe!==undefined)entry.data=safe;
  if(stack)entry.stack=logClamp(logRedact(stack),2400);
  if(level==='warn'||level==='error'){const ctx=logsContext();if(Object.keys(ctx).length)entry.ctx=logSafeData(ctx)}
  logAppend(entry)
 }catch{}finally{logInLog=false}
 if(entry)logNotify(entry);
 return entry
}
function logIssue(kind,message,error,extra){
 const kindMap={
  js:['error','error'],promise:['error','error'],resource:['error','network'],map:['error','map'],
  tile:['warn','network'],storage:['error','storage'],import:['error','import'],data:['error','data'],
  terrain:['warn','terrain'],contour:['warn','contours'],app:['info','app'],console:['warn','console'],
  warn:['warn','console'],webgl:['error','sky']
 };
 const [level,category]=kindMap[kind]||[kind==='warn'?'warn':'error',String(kind||'error')];
 const data={...(extra&&typeof extra==='object'?extra:{})};
 if(error&&typeof error==='object'){
  if(error.name)data.errorName=String(error.name).slice(0,80);
  if(error.message)data.errorMessage=logClamp(error.message,300);
 }
 const stack=error&&typeof error==='object'&&error.stack?String(error.stack):undefined;
 return logEvent(level,category,String(message??'Неизвестная ошибка'),Object.keys(data).length?data:undefined,stack)
}
function logMapError(e){
 const err=e&&e.error||e,extra={};
 try{
  if(e){
   for(const k of ['sourceId','sourceDataType','dataType','layerId'])if(e[k]!==undefined)extra[k]=e[k];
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

// --- storage: IndexedDB ring buffer with localStorage fallback ------------------
function logOpenDB(){
 if(logDBPromise)return logDBPromise;
 logDBPromise=new Promise(resolve=>{
  try{
   const req=indexedDB.open(LOG_DB_NAME,LOG_DB_VERSION);
   req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(LOG_STORE))db.createObjectStore(LOG_STORE)};
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>resolve(null);
   req.onblocked=()=>resolve(null)
  }catch{resolve(null)}
 });
 return logDBPromise
}
function logWriteFallback(){
 try{localStorage.setItem(LOG_STORAGE,JSON.stringify(logEntries.slice(-LOG_FALLBACK_MAX)))}catch{}
}
const archiveEnabled=!!(window.__geoLoomAppInfo?.sessionArchive&&window.chrome?.webview);
function archiveMessage(type,entries){
 if(!archiveEnabled)return;
 if(!entries){window.chrome.webview.postMessage({type});return}
 // Limit each IPC message even when a flush contains many large stacks.
 for(let i=0;i<entries.length;i+=16)window.chrome.webview.postMessage({type,entries:entries.slice(i,i+16)})
}
window.__geoLoomFlushArchive=()=>{
 window.__geoLoomNetFlush?.();
 logEvent('info','app','Завершение сеанса');
 logFlushNow();
 archiveMessage('archiveFlushed')
};
function logFlushNow(){
 if(logFlushTimer){clearTimeout(logFlushTimer);logFlushTimer=0}
 if(!logPending.length)return logFlushChain;
 const batch=logPending.splice(0,logPending.length),cutoff=logCutoffSeq,gen=logGeneration;
 try{archiveMessage('logBatch',batch)}catch{/* IndexedDB remains available */}
 logFlushChain=logFlushChain.then(async()=>{
  if(gen!==logGeneration)return;
  const db=await logOpenDB();
  if(!db){logWriteFallback();return}
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(LOG_STORE,'readwrite'),store=tx.objectStore(LOG_STORE);
   for(const e of batch)store.put(e,e.seq);
   tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)
  });
  if(cutoff)await new Promise(resolve=>{
   try{
    const tx=db.transaction(LOG_STORE,'readwrite');
    tx.objectStore(LOG_STORE).delete(IDBKeyRange.upperBound(cutoff));
    tx.oncomplete=resolve;tx.onerror=resolve;tx.onabort=resolve
   }catch{resolve()}
  })
 }).catch(()=>{logWriteFallback()});
 return logFlushChain
}
function logMerge(rows){
 if(!Array.isArray(rows)||!rows.length)return;
 const seen=new Set(logEntries.map(e=>e.seq));
 for(const e of rows){
  if(!e||typeof e!=='object'||typeof e.message!=='string'||seen.has(e.seq))continue;
  if(!Number.isSafeInteger(e.seq)||!Number.isFinite(e.t)||!LOG_LEVELS.includes(e.level))continue;
  const restored={seq:e.seq,t:e.t,session:logRedact(e.session),level:e.level,category:logRedact(e.category),
   message:logRedact(e.message),data:logSafeData(e.data),ctx:logSafeData(e.ctx),stack:e.stack?logRedact(e.stack):undefined};
  if(restored.category==='ui'){restored.message='Действие интерфейса';delete restored.data}
  seen.add(e.seq);logEntries.push(restored);logBytes+=logEntrySize(restored);
  if((e.seq||0)>logSeq)logSeq=e.seq
 }
 logEntries.sort((a,b)=>(a.seq||0)-(b.seq||0));logTrim()
}
(function logInit(){
 try{
  const saved=JSON.parse(localStorage.getItem(LOG_STORAGE)||'[]');
  if(Array.isArray(saved))logMerge(saved)
 }catch{}
 try{
  const legacy=JSON.parse(localStorage.getItem(LOG_LEGACY_STORAGE)||'[]');
  if(Array.isArray(legacy)&&legacy.length){
   logMerge(legacy.filter(e=>e&&typeof e.message==='string').map((e,i)=>({
    seq:(Number(e.t)||Date.now())*1000+i,t:Number(e.t)||Date.now(),session:'legacy',level:String(e.kind)==='warn'?'warn':'error',
    category:'legacy·'+String(e.kind||'error').slice(0,30),message:logClamp(e.message,1000),
    data:e.context?logSafeData(e.context):undefined,stack:e.stack?logClamp(e.stack,2400):undefined,legacy:true
   })));
   try{localStorage.removeItem(LOG_LEGACY_STORAGE)}catch{}
  }
 }catch{}
 logOpenDB().then(db=>{
  if(!db)return null;
  return new Promise(resolve=>{
   try{
    const tx=db.transaction(LOG_STORE,'readonly'),req=tx.objectStore(LOG_STORE).openCursor(null,'prev'),rows=[];
    req.onsuccess=()=>{
     const c=req.result;
     if(!c||rows.length>=LOG_MAX){resolve(rows.reverse());return}
     rows.push(c.value);c.continue()
    };
    req.onerror=()=>resolve(rows.reverse())
   }catch{resolve([])}
  })
 }).then(rows=>{
  if(rows)logMerge(rows);
  if(logEntries.length){logCutoffSeq=Math.max(logCutoffSeq,logEntries[0].seq||0);logTrim()}
  refreshLogsButton();if(document.getElementById('logsDialog')?.open)renderLogs()
  if(logPending.length)logFlushNow()
 }).catch(()=>{})
})();

// --- formatting and UI ---------------------------------------------------------
function logsFiltered(){
 const q=logFilters.query.trim().toLowerCase();
 return logEntries.filter(e=>{
  if(logFilters.level!=='all'&&e.level!==logFilters.level)return false;
  if(logFilters.category!=='all'&&e.category!==logFilters.category)return false;
  if(q){
   let hay='';
   try{hay=(e.message+' '+e.category+' '+(e.data?JSON.stringify(e.data):'')).toLowerCase()}catch{hay=String(e.message).toLowerCase()}
   if(!hay.includes(q))return false
  }
  return true
 })
}
function logsCounts(list=logEntries){
 let warn=0,errors=0;
 for(const e of list){if(e.level==='warn')warn++;else if(e.level==='error')errors++}
 return {total:list.length,warn,errors}
}
function logsText(list){
 list=list||logsFiltered();
 if(!list.length)return 'Журнал пуст.';
 const out=['GeoLoom · журнал событий · показано '+list.length+' из '+logEntries.length];
 for(const e of list.slice().reverse()){
  out.push('');
  out.push('['+new Date(e.t).toISOString()+'] '+String(e.level).toUpperCase()+' '+e.category+': '+e.message);
  if(e.data!==undefined)try{out.push('  data: '+JSON.stringify(e.data))}catch{}
  if(e.stack)out.push('  '+String(e.stack).replace(/\n/g,'\n  '));
  if(e.ctx)try{out.push('  context: '+JSON.stringify(e.ctx))}catch{}
 }
 return out.join('\n')
}
function logsJsonl(list){
 list=list||logsFiltered();
 return list.map(e=>{try{return JSON.stringify(e)}catch{return JSON.stringify({t:e.t,level:e.level,category:e.category,message:e.message})}}).join('\n')+'\n'
}
function refreshLogsCounts(){
 const el=document.getElementById('logsCount');
 if(!el)return;
 const c=logsCounts();
 el.textContent=c.total?String(c.total):'—';
 el.title=c.total?('всего '+c.total+', предупреждений '+c.warn+', ошибок '+c.errors):'журнал пуст'
}
function renderLogs(){
 if(logInLog)return;
 try{
  logInLog=true;
  const catSel=document.getElementById('logsCategory');
  if(catSel){
   const current=logFilters.category,cats=[...new Set(logEntries.map(e=>e.category))].sort();
   const opts=['<option value="all">Все категории</option>',...cats.map(c=>'<option value="'+c.replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]))+'">'+c.replace(/</g,'&lt;')+'</option>')].join('');
   if(catSel.dataset.cats!==opts){catSel.innerHTML=opts;catSel.dataset.cats=opts}
   catSel.value=cats.includes(current)?current:'all';if(!cats.includes(current))logFilters.category='all'
  }
  const list=logsFiltered(),text=document.getElementById('logsText'),c=logsCounts(),w=logsCounts(list);
  if(text){
   const scroll=text.scrollTop;
   text.value=logsText(list.slice(-250));
   text.scrollTop=scroll
  }
  const info=document.getElementById('logsInfo');
  if(info)info.textContent='Последние '+Math.min(250,list.length)+' из '+list.length+' · экспорт по фильтру'+' · предупреждений '+w.warn+' · ошибок '+w.errors+' · всего в журнале: '+c.total;
  refreshLogsCounts()
 }catch{}finally{logInLog=false}
}
let logRefreshTimer;
function logNotify(){
 if(logRefreshTimer)return;
 logRefreshTimer=setTimeout(()=>{
  logRefreshTimer=0;
  refreshLogsCounts();
  if(document.getElementById('logsDialog')?.open&&logAuto&&!logInLog)renderLogs()
 },200)
}
function refreshLogsButton(){refreshLogsCounts()}
function openLogs(){
 const dlg=document.getElementById('logsDialog');
 if(!dlg)return;
 renderLogs();
 if(!dlg.open)dlg.showModal()
}
function clearLogs(){
 if(archiveEnabled)archiveMessage('clearLogArchive');
 logGeneration++;
 logEntries=[];logPending=[];logBytes=0;logCutoffSeq=logSeq;
 if(logFlushTimer){clearTimeout(logFlushTimer);logFlushTimer=0}
 try{localStorage.removeItem(LOG_STORAGE);localStorage.removeItem(LOG_LEGACY_STORAGE)}catch{}
 renderLogs();refreshLogsCounts();
 const clearDb=logFlushChain.catch(()=>{}).then(()=>logOpenDB()).then(db=>{
  if(!db)return;
  return new Promise(resolve=>{
   try{
    const tx=db.transaction(LOG_STORE,'readwrite');tx.objectStore(LOG_STORE).clear();
    tx.oncomplete=resolve;tx.onerror=resolve;tx.onabort=resolve
   }catch{resolve()}
  })
 }).catch(()=>{});
 logFlushChain=clearDb;
 return clearDb
}

// --- global capture: errors, console, network, UI, map --------------------------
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
 const ignoredWarnings=new Set([
  'calculateFogMatrix is not supported on globe projection.',
  'cannot calculate elevation if elevation maxzoom > source.maxzoom'
 ]);
 const wrapConsole=(method,level)=>{
  const original=console[method].bind(console);
  console[method]=(...args)=>{
   try{
    const err=args.find(a=>a instanceof Error);
    const message=args.map(a=>a instanceof Error?a.message:typeof a==='string'?a:(()=>{try{return JSON.stringify(a)}catch{return String(a)}})()).join(' ');
    if(level==='warn'&&ignoredWarnings.has(message)){try{original(...args)}catch{};return}
    logEvent(level,'console',message,{method},err?.stack)
   }catch{}
   try{original(...args)}catch{}
  }
 };
 for(const m of ['log','info','debug'])wrapConsole(m,'info');
 wrapConsole('warn','warn');wrapConsole('error','error')
}catch{}

let perfNetwork={started:0,ok:0,failed:0,aborted:0},perfPending=0;
function logBindFetch(){
 if(logFetchBound||typeof window.fetch!=='function')return;
 logFetchBound=true;
 const origFetch=window.fetch;
 const net={buckets:new Map(),timer:0};
 const netFlush=()=>{
  net.timer=0;
  if(!net.buckets.size)return;
  const groups=[];let requests=0,ok=0,failed=0,aborted=0,bytes=0,ms=0;
  for(const [key,v] of net.buckets){
   groups.push({key,requests:v.requests,ok:v.ok,failed:v.failed,aborted:v.aborted,bytes:v.bytes,ms:v.ms});
   requests+=v.requests;ok+=v.ok;failed+=v.failed;aborted+=v.aborted;bytes+=v.bytes;ms+=v.ms
  }
  net.buckets.clear();
  logEvent('debug','network','Сеть: '+requests+' запросов, ошибок '+failed+', отмен '+aborted,{windowSec:10,requests,ok,failed,aborted,bytes,ms,groups})
 };
 window.__geoLoomNetFlush=netFlush;
 const netAdd=(url,field,bytes,ms)=>{
  perfPending--;perfNetwork[field]++;
  let key='other';
  try{
   const u=new URL(url,location.href);
   if(!/^https?:$/.test(u.protocol))return;
   let kind='other';
   if(u.hostname==='127.0.0.1'||u.hostname==='localhost')kind='local';
   else if(/eox\.at$/.test(u.hostname))kind='sentinel';
   else if(/arcgisonline\.com$/.test(u.hostname))kind='esri';
   else if(/openstreetmap\.org$/.test(u.hostname))kind='osm';
   else if(/ecmwf\.int$/.test(u.hostname))kind='weather';
   else if(/mapterhorn|terrarium|hotosm|copernicus|cop-dem/.test(u.hostname+u.pathname))kind='dem';
   else if(/earthdata|nasa\.gov|wikimedia|wikimapia/.test(u.hostname))kind='imagery';
   key=u.hostname+'|'+kind
  }catch{return}
  let b=net.buckets.get(key);
  if(!b){b={requests:0,ok:0,failed:0,aborted:0,bytes:0,ms:0};net.buckets.set(key,b)}
  b.requests++;b[field]++;b.bytes+=Number(bytes)||0;b.ms+=Number(ms)||0;
  if(!net.timer)net.timer=setTimeout(netFlush,10000)
 };
 window.fetch=function(input,init){
  const url=typeof input==='string'?input:String(input?.url||'');
  const method=(init&&init.method)||(input&&input.method)||'GET';
  const started=performance.now();
  perfPending++;perfNetwork.started++;
  let promise;
  try{promise=origFetch.apply(this,arguments)}catch(err){
   netAdd(url,'failed',0,0);
   logEvent('error','network','Сетевой запрос не запущен: '+method+' '+logClamp(url,300),{url:logClamp(url,300),method,errorName:err?.name||'',message:logClamp(err?.message||err,300)});
   throw err
  }
  return promise.then(res=>{
   const ms=Math.round(performance.now()-started);let bytes=0;
   try{bytes=Number(res.headers.get('content-length'))||0}catch{}
   // Partial layers (Macrostrat, Global Surface Water) signal empty areas with 404;
   // open-layers.js turns those responses into a transparent tile, so keep them out of warnings.
   const blank404=res.status===404&&(/^https:\/\/tiles\.macrostrat\.org\/carto\/\d+\/\d+\/\d+\.png$/.test(url)||/^https:\/\/storage\.googleapis\.com\/global-surface-water\/tiles2021\/occurrence\/\d+\/\d+\/\d+\.png$/.test(url));
   netAdd(url,res.ok||blank404?'ok':'failed',bytes,ms);
   if(!res.ok&&!blank404)logEvent(res.status>=500?'error':'warn','network','HTTP '+res.status+' '+method+' '+logClamp(url,300),{url:logClamp(url,300),method,status:res.status,ms});
   return res
  },err=>{
   const ms=Math.round(performance.now()-started),aborted=err?.name==='AbortError';
   netAdd(url,aborted?'aborted':'failed',0,ms);
   // Expected cancellations are already counted per provider by netAdd.
   if(!aborted)logEvent('error','network','Сетевая ошибка: '+method+' '+logClamp(url,300),{url:logClamp(url,300),method,errorName:err?.name||'',message:logClamp(err?.message||err,300),ms});
   throw err
  })
 };
 window.addEventListener('pagehide',netFlush)
}
logBindFetch();

function logElMeta(el){
 try{
  if(!(el instanceof Element))return null;
  const ctrl=el.closest('button,a,input,select,textarea,label,[role="button"],[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"],[data-action],.layer-option,.object,.maplibregl-ctrl-attrib a');
  if(!ctrl)return null;
  const info={tag:ctrl.tagName.toLowerCase()};
  if(ctrl.id)info.id=ctrl.id;
  for(const a of ['type','role','data-action','data-satellite-mode','data-scene'])if(ctrl.hasAttribute(a))info[a]=logClamp(ctrl.getAttribute(a),60);
  return info
 }catch{return null}
}
function logElValue(el){
 try{
  const type=(el.getAttribute('type')||'').toLowerCase();
  if(type==='checkbox'||type==='radio')return el.checked;
  if(el.tagName==='SELECT'&&el.id==='fontSize')return {value:logClamp(el.value,8)};
  if(el.id==='fontSize')return logClamp(el.value,8);
  return '[скрыто]'
 }catch{return ''}
}
function logBindUi(){
 if(logUiBound||typeof document==='undefined')return;
 logUiBound=true;
 let inputTimer=0,inputPending=null;
 const insideLogs=e=>e.target instanceof Element&&!!e.target.closest('#logsDialog,[data-private],#library,#search,#hits,#places,#file,input[type=file]');
 document.addEventListener('click',e=>{
  if(insideLogs(e))return;
  const info=logElMeta(e.target);if(!info)return;
  logEvent('info','ui','Клик: '+(info.label||info.id||info.tag),{target:info,button:e.button,ctrl:e.ctrlKey,shift:e.shiftKey,alt:e.altKey});
 },true);
 document.addEventListener('contextmenu',e=>{
  if(insideLogs(e))return;
  const info=logElMeta(e.target);
  logEvent('info','ui','Контекстное меню'+(info?': '+(info.label||info.id||info.tag):''),{target:info||undefined,x:e.clientX,y:e.clientY});
 },true);
 document.addEventListener('change',e=>{
  if(insideLogs(e))return;
  const el=e.target;if(!(el instanceof Element)||!el.matches('input,select,textarea'))return;
  if(inputTimer){clearTimeout(inputTimer);inputTimer=0;inputPending=null}
  const info=logElMeta(el),value=logElValue(el);
  const changed=typeof value==='object'&&value!==null?JSON.stringify(value):String(value);
  logEvent('info','ui','Изменение '+(info?.label||info?.id||info?.tag||'поля')+': '+logClamp(changed,120),{target:info,value});
 },true);
 document.addEventListener('input',e=>{
  if(insideLogs(e))return;
  const el=e.target;if(!(el instanceof Element)||!el.matches('input,select,textarea'))return;
  const type=(el.getAttribute('type')||'').toLowerCase();
  if(['checkbox','radio','file','button','submit'].includes(type))return;
  inputPending={info:logElMeta(el),value:logElValue(el)};
  if(inputTimer)clearTimeout(inputTimer);
  inputTimer=setTimeout(()=>{
   inputTimer=0;if(!inputPending)return;
   const {info,value}=inputPending;inputPending=null;
   logEvent('debug','ui','Ввод '+(info?.label||info?.id||info?.tag||'поля')+': '+logClamp(typeof value==='string'?value:JSON.stringify(value),120),{target:info,value})
  },450)
 },true);
 document.addEventListener('keydown',e=>{
  if(insideLogs(e))return;
  const special=e.ctrlKey||e.metaKey||e.altKey||['Enter','Escape','Tab','Delete','Backspace','Home','End'].includes(e.key)||/^F\d+$/.test(e.key);
  if(!special)return;
  if(e.key==='Shift'||e.key==='Control'||e.key==='Alt'||e.key==='Meta')return;
  const combo=[e.ctrlKey&&'Ctrl',e.metaKey&&'Meta',e.altKey&&'Alt',e.shiftKey&&'Shift',e.key].filter(Boolean).join('+');
  const info=logElMeta(e.target);
  logEvent('debug','ui','Клавиша: '+combo,{key:e.key,code:e.code,target:info||undefined});
 },true);
 document.addEventListener('submit',e=>{
  if(insideLogs(e))return;
  const id=e.target?.id||'';
  logEvent('info','ui','Отправка формы'+(id?': '+id:''),{form:id||undefined});
 },true);
 document.addEventListener('toggle',e=>{
  const el=e.target;
  if(el instanceof HTMLDialogElement)logEvent('info','ui','Диалог '+(el.id||'без id')+' '+(el.open?'открыт':'закрыт'),{dialog:el.id||undefined,open:el.open});
 },true);
 window.addEventListener('online',()=>logEvent('info','app','Сеть доступна'));
 window.addEventListener('offline',()=>logEvent('warn','app','Сеть недоступна'));
 document.addEventListener('visibilitychange',()=>logEvent('info','app','Видимость окна: '+(document.hidden?'скрыто':'видно')));
 window.addEventListener('pagehide',()=>{
  try{logEvent('info','app','Закрытие страницы')}catch{}
  try{logFlushNow()}catch{}
 });
 window.addEventListener('load',()=>{
  const extra={};try{extra.scripts=[...document.scripts].map(s=>s.getAttribute('src')).filter(Boolean).map(s=>s.split('?')[0])}catch{}
  try{extra.version=window.chrome?.webview?'webview2':'browser';extra.title=document.title;extra.ua=navigator.userAgent.slice(0,160)}catch{}
  logEvent('info','app','Запуск приложения',extra)
 },{once:true});
}
function logView(){
 const v={};
 try{v.zoom=+map.getZoom().toFixed(2);v.pitch=+map.getPitch().toFixed(1);v.bearing=+map.getBearing().toFixed(1);v.terrain=!!map.terrain}catch{}
 try{if(typeof cameraAltitude==='function'){const a=cameraAltitude();if(Number.isFinite(a))v.altitude=Math.round(a)}}catch{}
 return v
}
function logMapPerformance(){
 let started=performance.now(),last=null,stopped=null,frames=0,moving=0,gaps=[];
 let settled=[],interrupted=0,tasks=0,longestTask=0,observer;
 // MapLibre destroys the style and its tile managers on context loss.
 let contextLost=false,idleReported=false;
 const canSample=()=>!contextLost&&!!map.style?.tileManagers;
 map.on('webglcontextlost',()=>{
  contextLost=true;
  last=stopped=null;
  reset(performance.now())
 });
 map.on('webglcontextrestored',()=>{
  contextLost=false;
  reset(performance.now())
 });
 const inMotion=()=>map.isMoving()||!!(typeof look!=='undefined'&&look);
 try{
  if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
   observer=new PerformanceObserver(list=>{
    for(const entry of list.getEntries()){
     tasks++;longestTask=Math.max(longestTask,entry.duration)
    }
   });
   observer.observe({type:'longtask'})
  }
 }catch{}
 map.on('movestart',()=>{
  if(stopped!==null)interrupted++;
  stopped=null
 });
 map.on('moveend',()=>{stopped=performance.now()});
 map.on('render',()=>{
  if(document.hidden||!canSample())return;
  frames++;
  const now=performance.now();
  if(inMotion()){
   moving++;
   if(last!==null)gaps.push(now-last);
   last=now
  }else last=null;
  if(stopped!==null&&map.areTilesLoaded()){
   settled.push(Math.round(now-stopped));stopped=null
  }
 });
 function reset(now){
  started=now;frames=moving=interrupted=tasks=longestTask=0;gaps=[];settled=[];
  perfNetwork={started:0,ok:0,failed:0,aborted:0}
 }
 document.addEventListener('visibilitychange',()=>{
  reset(performance.now());last=stopped=null
 });
 const timer=setInterval(()=>{
  if(document.hidden||!canSample())return;
  const now=performance.now(),ms=now-started;
  if(ms<500)return;
  const quiet=!frames&&!tasks&&!perfPending&&!perfNetwork.started&&!stopped&&!inMotion();
  if(quiet&&idleReported){reset(now);return}
  idleReported=quiet;
  gaps.sort((a,b)=>a-b);
  const loaded=map.areTilesLoaded(),sources={};
  for(const id of ['satellite','hd','heightmap','overview','draw']){
   const manager=map.style?.tileManagers?.[id];
   if(!manager)continue;
   sources[id]={visible:manager.getRenderableIds().length,loaded:map.isSourceLoaded(id)}
  }
  const fps=+(frames*1000/ms).toFixed(1),lag=Math.max(0,Math.round(ms-1000));
  if(typeof showDetailStats==="function")showDetailStats(fps,loaded);
  const phase=moving||inMotion()?'движение':!loaded?'загрузка':frames?'отрисовка':'покой';
  const p95=gaps.length?Math.round(gaps[Math.ceil(gaps.length*.95)-1]):null;
  const canvas=map.getCanvas();
  const data={fps,phase,intervalMs:Math.round(ms),timerDelayMs:lag,frames,movingFrames:moving,
   p95Ms:p95,maxMs:gaps.length?Math.round(gaps.at(-1)):null,over100ms:gaps.filter(v=>v>100).length,
   longTasks:observer?tasks:null,longestTaskMs:observer?Math.round(longestTask):null,
   loaded,sources,settledCount:settled.length,slowestSettleMs:settled.length?Math.max(...settled):null,
   waitingMs:stopped===null?null:Math.round(now-stopped),interrupted,
   network:{...perfNetwork,pending:perfPending},jsHeapMiB:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null,
   canvas:canvas?canvas.width+'x'+canvas.height:null,view:logView(),
   quality:typeof options==='undefined'?null:options.graphicsQuality};
  reset(now);
  logEvent('debug','performance',fps+' FPS · '+phase+' · тайлы '+(loaded?'готовы':'загружаются')+
   (p95===null?'':' · p95 '+p95+' мс')+(lag>100?' · задержка '+lag+' мс':''),data)
 },1000);
 map.on('remove',()=>{clearInterval(timer);observer?.disconnect()})
}
function logBindMap(){
 if(logMapBound||typeof map==='undefined'||!map)return;
 logMapBound=true;
 logMapPerformance();
 map.on('load',()=>logEvent('info','map','Карта загружена',{view:logView()}));
 map.on('idle',()=>logEvent('debug','map','Карта простаивает',{view:logView()}));
 map.on('movestart',e=>logEvent('debug','map','Движение карты начато',{input:e?.originalEvent?.type||e?.type||''}));
 map.on('moveend',()=>logEvent('info','map','Движение карты завершено',{view:logView()}));
 map.on('zoomend',()=>logEvent('debug','map','Масштаб изменён',{zoom:+(map.getZoom?.()||0).toFixed(3)}));
 map.on('rotateend',()=>logEvent('debug','map','Поворот завершён',{bearing:+(map.getBearing?.()||0).toFixed(2)}));
 map.on('pitchend',()=>logEvent('debug','map','Наклон завершён',{pitch:+(map.getPitch?.()||0).toFixed(2)}));
 map.on('click',e=>{try{logEvent('info','map','Клик по карте',{point:[Math.round(e.point.x),Math.round(e.point.y)]})}catch{}});
}
function logBindMapWhenReady(){
 if(typeof mapReady!=='undefined'&&mapReady&&typeof mapReady.then==='function')mapReady.then(logBindMap).catch(()=>{});
 else logBindMap()
}
function logBindHost(){
 if(logHostFlushed)return;logHostFlushed=true;
 try{
  const q=window.__geoLoomHostQueue;
  if(Array.isArray(q)&&q.length){
   const items=q.splice(0);
   for(const it of items){
    if(Array.isArray(it))logEvent(it[0]||'info','host',it[1]||'',it[2]);
    else if(it&&typeof it==='object')logEvent(it.level||'info','host',it.message||'',it.data)
   }
  }
  window.__geoLoomHostLog=function(level,message,data){try{logEvent(level||'info','host',String(message||''),data||undefined)}catch{}};
  if(typeof window.__geoLoomHostLogReady==='function')try{window.__geoLoomHostLogReady()}catch{}
 }catch{}
}
logBindHost();
logBindUi();
if(typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',logBindMapWhenReady,{once:true});
 else logBindMapWhenReady()
}
(function bindLogsUi(){
 const bind=()=>{
  const dlg=document.getElementById('logsDialog');if(!dlg)return;
  document.getElementById('closeLogs')?.addEventListener('click',()=>dlg.close());
  document.getElementById('logsLevel')?.addEventListener('change',e=>{logFilters.level=e.target.value;renderLogs()});
  document.getElementById('logsCategory')?.addEventListener('change',e=>{logFilters.category=e.target.value;renderLogs()});
  let searchTimer=0;
  document.getElementById('logsSearch')?.addEventListener('input',e=>{
   clearTimeout(searchTimer);searchTimer=setTimeout(()=>{logFilters.query=e.target.value||'';renderLogs()},180)
  });
  document.getElementById('logsAuto')?.addEventListener('change',e=>{logAuto=!!e.target.checked;if(logAuto)renderLogs()});
  document.getElementById('logsCopy')?.addEventListener('click',async()=>{
   const btn=document.getElementById('logsCopy'),old=btn.textContent;let ok=false;
   try{await navigator.clipboard.writeText(logsText());ok=true}catch{}
   if(!ok){const ta=document.getElementById('logsText');if(ta){ta.focus();ta.select();try{ok=document.execCommand('copy')}catch{}}}
   btn.textContent=ok?'Скопировано':'Не удалось';setTimeout(()=>{btn.textContent=old},1500)
  });
  const download=(name,text,type)=>{
   const url=URL.createObjectURL(new Blob([text],{type:type||'text/plain;charset=utf-8'}));
   const stamp=new Date().toISOString().replace(/[:.]/g,'-');
   const a=document.createElement('a');a.href=url;a.download=name+'-'+stamp+(name.endsWith('jsonl')?'.jsonl':'.txt');a.click();
   setTimeout(()=>URL.revokeObjectURL(url),2000)
  };
  document.getElementById('logsDownload')?.addEventListener('click',()=>download('geoloom-events',logsText()));
  document.getElementById('logsDownloadJson')?.addEventListener('click',()=>download('geoloom-events-jsonl',logsJsonl(),'application/x-ndjson;charset=utf-8'));
  const folder=document.getElementById('logsFolder');
  if(folder&&archiveEnabled){
   folder.hidden=false;
   folder.addEventListener('click',()=>archiveMessage('openLogArchive'))
  }
  document.getElementById('logsClear')?.addEventListener('click',()=>{
   if(confirm(archiveEnabled?'Очистить журнал событий и удалить файлы пяти последних сеансов?':'Очистить журнал событий?'))clearLogs()
  });
  document.getElementById('logsOpen')?.addEventListener('click',()=>{const opts=document.getElementById('options');if(opts?.open)opts.close();openLogs()});
  refreshLogsCounts()
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});else bind()
})();
