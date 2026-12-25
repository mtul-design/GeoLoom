const weatherAdded=new Map();
let weatherWorker=null,weatherSeq=0,workerDisabled=false;
const weatherJobs=new Map(),sentFields=new Map();
function weatherCompute(job,fallback){
 if(workerDisabled||location.protocol==='file:'||!window.OffscreenCanvas)return fallback();
 if(!weatherWorker){
  try{weatherWorker=new Worker('weather-worker.js?v=1');if(typeof logEvent==='function')logEvent('debug','weather','Worker погоды запущен')}
  catch(error){workerDisabled=true;if(typeof logIssue==='function')logIssue('weather','Worker погоды недоступен: '+(error?.message||error),error||null,{});return fallback()}
  weatherWorker.onmessage=({data:{seq,value,error}})=>{
   const task=weatherJobs.get(seq);if(!task)return;
   weatherJobs.delete(seq);
   if(error)task.reject(Error(error));else task.resolve(value)
  };
  weatherWorker.onerror=()=>{
   workerDisabled=true;weatherWorker.terminate();weatherWorker=null;
   if(typeof logIssue==='function')logIssue('weather','Worker погоды завершился с ошибкой; расчёт в основном потоке',null,{pending:weatherJobs.size});
   for(const task of weatherJobs.values())task.resolve(Promise.resolve().then(task.fallback));
   weatherJobs.clear();sentFields.clear()
  }
 }
 if(job.tile){
  const field=activeWeather.get(job.id);
  if(sentFields.get(job.id)!==field.token){
   job.field=field;sentFields.set(job.id,field.token)
  }
 }
 return new Promise((resolve,reject)=>{
  const seq=++weatherSeq;
  weatherJobs.set(seq,{resolve,reject,fallback});
  try{weatherWorker.postMessage({...job,seq})}
  catch(e){weatherJobs.delete(seq);sentFields.delete(job.id);reject(e)}
 })
}

let weatherLayerToken=0;
maplibregl.addProtocol('ecmwf',async({url})=>{
 const m=url.match(/^ecmwf:\/\/([a-z0-9]+)\/(\d+)\/(\d+)\/(\d+)\/(\d+)$/);
 if(!m)throw Error('Некорректный адрес ECMWF');
 const [,id,token,z,x,y]=m,data=activeWeather.get(id);
 if(!data||String(data.token)!==token)return {data:WEATHER_BLANK.slice(0)};
 const blob=await weatherCompute({id,tile:[+z,+x,+y]},()=>renderWeatherTile(id,+z,+x,+y));
 if(String(activeWeather.get(id)?.token)!==token)return {data:WEATHER_BLANK.slice(0)};
 return {data:await blob.arrayBuffer()}
});

// --- ECMWF Open Data requests ---------------------------------------------------
const weatherRunCache=new Map(),weatherFieldCache=new Map(),weatherLayerCache=new Map(),weatherPending=new Map();
const weatherHistoryCache=new Map(),weatherHistoryPending=new Map(),weatherHistoryIndex=new Map();
let weatherEpoch=0,weatherController=null,weatherPrefKey='',weatherError='';
function pruneCache(cache,max){while(cache.size>max)cache.delete(cache.keys().next().value)}
function ensureWeatherPrefs(){
 let w=preferences.weather;
 if(!w||typeof w!=='object')w=preferences.weather={model:'ifs025',step:'6',run:'',layers:{}};
 if(!WEATHER_MODELS[w.model])w.model='ifs025';
 const step=Number(w.step);
 if(!Number.isInteger(step)||step<0||step>72||step%6!==0)w.step='6';
 w.step=String(w.step);
 if(typeof w.run!=='string'||!/^[0-9]{14}$/.test(w.run))w.run='';
 if(!w.layers||typeof w.layers!=='object')w.layers={};
 for(const id of weatherLayerIds)w.layers[id]=!!w.layers[id];
 const winds=weatherLayerIds.filter(id=>id.startsWith('wind')&&w.layers[id]);
 for(const id of winds.slice(1))w.layers[id]=false;
 return w
}
function candidateRuns(){
 const list=[],now=new Date(),nowMs=now.getTime();
 for(let back=0;back<4;back++){
  const day=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()-back));
  const date=String(day.getUTCFullYear())+String(day.getUTCMonth()+1).padStart(2,'0')+String(day.getUTCDate()).padStart(2,'0');
  for(const hour of [18,12,6,0]){
   const start=Date.UTC(day.getUTCFullYear(),day.getUTCMonth(),day.getUTCDate(),hour);
   if(start>nowMs)continue;
   const hh=String(hour).padStart(2,'0');
   list.push({date,hour:hh,stamp:date+hh+'0000'})
  }
 }
 return list
}
function weatherPaths(run,model,step,levtype){
 const suffix=model.split?'-'+levtype:'';
 const base=ECMWF_BASE+'/'+run.date+'/'+run.hour+'z/'+model.dir+'/'+run.stamp+'-'+step+'h-oper-fc'+suffix;
 return {index:base+'.index',grib:base+'.grib2'}
}
function runFromStamp(stamp){return {date:stamp.slice(0,8),hour:stamp.slice(8,10),stamp,indexes:new Map()}}
function latestHistoryStamp(key){const runs=weatherHistoryCache.get(key);return runs&&runs.length?runs[runs.length-1]:''}
async function probeWeatherHistory(modelKey,model){
 const found=[];
 await Promise.all(candidateRuns().slice(0,16).map(async candidate=>{
  try{
   const res=await fetch(weatherPaths(candidate,model,'0','sfc').index);
   if(!res.ok)return;
   const text=await res.text();if(!text.trim())return;
   weatherHistoryIndex.set(modelKey+'|0|'+candidate.stamp,text);found.push(candidate.stamp)
  }catch{}
 }));
 return found.sort()
}
const historyExpiry=new Map();
window.addEventListener('online',()=>{historyExpiry.clear();weatherRunCache.clear();syncWeather()});
setInterval(()=>{if(!document.hidden&&weatherLayerIds.some(id=>preferences.weather?.layers?.[id]))syncWeather()},300000);
function ensureWeatherHistory(w,epoch){
 const key=w.model;
 if(weatherHistoryPending.has(key)||Date.now()<(historyExpiry.get(key)||0))return;
 const model=WEATHER_MODELS[w.model],job=probeWeatherHistory(w.model,model);
 weatherHistoryPending.set(key,job);
 job.then(runs=>{
  weatherHistoryPending.delete(key);
   if(runs.length){weatherHistoryCache.set(key,runs);historyExpiry.set(key,Date.now()+900000);weatherRunCache.clear()}
  if(epoch!==weatherEpoch||ensureWeatherPrefs().model!==key)return;
  const ww=ensureWeatherPrefs();
  if(runs.length&&ww.run&&!runs.includes(ww.run)){ww.run='';weatherError='';syncWeather();return}
  updateTimeline()
 }).catch(()=>weatherHistoryPending.delete(key))
}
function resolveWeatherRun(modelKey,model,step,signal){
 const cacheKey=modelKey+'|'+step;
 if(!weatherRunCache.has(cacheKey)){
  const job=(async()=>{
   for(const candidate of candidateRuns()){
    const paths=weatherPaths(candidate,model,step,'sfc');
    try{
     const res=await fetch(paths.index,{signal});
     if(!res.ok)continue;
     const text=await res.text();
     if(!text.trim())continue;
     return {...candidate,indexes:new Map([['sfc',text]])}
    }catch(error){if(signal.aborted)throw error}
   }
   throw Error('нет доступного запуска ECMWF')
  })();
  weatherRunCache.set(cacheKey,job);
  job.catch(()=>weatherRunCache.delete(cacheKey))
 }
 return weatherRunCache.get(cacheKey)
}
async function fetchIndex(run,modelKey,model,step,levtype,signal){
 if(run.indexes.has(levtype))return run.indexes.get(levtype);
 const cachedKey=modelKey+'|'+step+'|'+run.stamp;
 if(levtype==='sfc'&&weatherHistoryIndex.has(cachedKey)){
  const text=weatherHistoryIndex.get(cachedKey);run.indexes.set(levtype,text);return text
 }
 const paths=weatherPaths(run,model,step,levtype);
 const res=await fetch(paths.index,{signal});
 if(!res.ok)throw Error('индекс ECMWF HTTP '+res.status);
 const text=await res.text();run.indexes.set(levtype,text);
 if(levtype==='sfc'&&step==='0')weatherHistoryIndex.set(cachedKey,text);
 return text
}
function findIndexRecord(text,spec,step){
 for(const line of text.split(/\r?\n/)){
  if(!line.trim())continue;
  let r;try{r=JSON.parse(line)}catch{continue}
  if(r.param===spec.param&&r.levtype===spec.levtype&&String(r.step)===String(step)&&(!spec.level||String(r.levelist)===String(spec.level)))return r
 }
 return null
}
const WEATHER_CACHE_TTL=10*60*1000;
let weatherDBPromise=null;
function weatherDB(){
 if(weatherDBPromise)return weatherDBPromise;
 weatherDBPromise=new Promise(resolve=>{
  try{
   const req=indexedDB.open('geoloom-weather',2);
   req.onupgradeneeded=()=>{const db=req.result;const store=db.objectStoreNames.contains('fields')?req.transaction.objectStore('fields'):db.createObjectStore('fields');
    if(!store.indexNames.contains('expires'))store.createIndex('expires','expires')};
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>resolve(null)
  }catch{resolve(null)}
 });
 return weatherDBPromise
}
function wreq(req){return new Promise((res,rej)=>{req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error)})}
async function weatherCacheGet(key){
 try{
  const db=await weatherDB();if(!db)return null;
  const rec=await wreq(db.transaction('fields').objectStore('fields').get(key));
  if(!rec||!rec.expires||rec.expires<=Date.now()){if(rec)weatherCacheDelete(key);return null}
  rec.expires=Date.now()+WEATHER_CACHE_TTL;weatherCacheRecord(key,rec);
  return {grid:rec.grid,values:rec.values instanceof Float32Array?rec.values:new Float32Array(rec.values)}
 }catch{return null}
}
async function weatherCacheRecord(key,rec){
 try{const db=await weatherDB();if(!db)return;await wreq(db.transaction('fields','readwrite').objectStore('fields').put(rec,key))}catch{}
}
function weatherCachePut(key,field){
 return weatherCacheRecord(key,{grid:field.grid,values:field.values,expires:Date.now()+WEATHER_CACHE_TTL})
}
async function weatherCacheDelete(key){
 try{const db=await weatherDB();if(!db)return;const tx=db.transaction('fields','readwrite');tx.objectStore('fields').delete(key)}catch{}
}
async function purgeWeatherCache(){
 try{
  const db=await weatherDB();if(!db)return;
  const store=db.transaction('fields','readwrite').objectStore('fields');
  const rq=store.index('expires').openKeyCursor(IDBKeyRange.upperBound(Date.now()));
  rq.onsuccess=()=>{const c=rq.result;if(!c)return;store.delete(c.primaryKey);c.continue()}
 }catch{}
}
weatherDB().then(purgeWeatherCache);
setInterval(purgeWeatherCache,60000);
async function fetchGribRange(url,offset,length,signal){
 const chunks=[];let got=0,lastError=null;
 for(let attempt=0;got<length&&attempt<6;attempt++){
  try{
   const start=offset+got;
   const res=await fetch(url,{headers:{Range:'bytes='+start+'-'+(offset+length-1)},cache:'no-store',signal});
   if(!res.ok)throw Error('ECMWF HTTP '+res.status);
   if(start>0&&res.status!==206)throw Error('ECMWF не поддержал Range');
   const range=res.headers.get('content-range');
   if(range&&!range.startsWith('bytes '+start+'-'))throw Error('ECMWF вернул не тот диапазон');
   const part=new Uint8Array(await res.arrayBuffer());
   if(!part.length)throw Error('пустой ответ ECMWF');
   if(got===0&&part.length>=length){
    if(part[0]!==0x47||part[1]!==0x52||part[2]!==0x49||part[3]!==0x42)throw Error('ECMWF вернул не тот диапазон');
    return part.subarray(0,length)
   }
   chunks.push(part);got+=part.length;lastError=null
  }catch(error){
   if(error?.name==='AbortError'||signal?.aborted)throw error;
   lastError=error
  }
 }
 if(got!==length)throw Error('неполный ответ ECMWF: '+got+' из '+length+' байт'+(lastError?' · '+lastError.message:''));
 const out=new Uint8Array(length);let pos=0;
 for(const part of chunks){out.set(part.subarray(0,Math.min(part.length,length-pos)),pos);pos+=part.length}
 return out
}
async function fetchWeatherField(run,modelKey,model,step,spec,signal){
 const cacheKey=[run.stamp,modelKey,step,spec.param,spec.levtype,spec.level||''].join('|');
 if(weatherFieldCache.has(cacheKey))return weatherFieldCache.get(cacheKey);
 const job=(async()=>{
  const cached=await weatherCacheGet(cacheKey);
  if(cached)return cached;
  const text=await fetchIndex(run,modelKey,model,step,spec.levtype,signal);
  const record=findIndexRecord(text,spec,step);
  if(!record)throw Error('поле '+spec.param+' не найдено в ECMWF');
  const paths=weatherPaths(run,model,step,spec.levtype);
  const bytes=await fetchGribRange(paths.grib,record._offset,record._length,signal);
  const field=await weatherCompute({bytes},()=>prepareField(decodeGrib2(bytes)));
  if(spec.celsius)for(let i=0;i<field.values.length;i++)field.values[i]-=273.15;
  weatherCachePut(cacheKey,field);
  return field
 })();
 weatherFieldCache.set(cacheKey,job);
 job.catch(()=>weatherFieldCache.delete(cacheKey));
 pruneCache(weatherFieldCache,6);
 return job
}
async function loadWeatherData(modelKey,model,step,id,signal,runStamp){
 const key=modelKey+'|'+step,cfg=WEATHER_LAYERS[id];
 const run=runStamp?runFromStamp(runStamp):await resolveWeatherRun(modelKey,model,step,signal);
 const fields=[];
 for(const spec of cfg.fields)fields.push(await fetchWeatherField(run,modelKey,model,step,spec,signal));
 if(cfg.kind==='temp')return {id,key,grid:fields[0].grid,values:fields[0].values,run}
 return {id,key,grid:fields[0].grid,u:fields[0],v:fields[1],run}
}
function formatShortStamp(stamp){
 const d=stamp.slice(0,8),h=stamp.slice(8,10);
 return d.slice(6,8)+'.'+d.slice(4,6)+' '+h+' UTC'
}
function formatRun(run,step){return formatShortStamp(run.stamp)+' · +'+step+' ч'}
function showWeatherLoading(){
 const n=weatherPending.size;
 notify(n>1?'Загрузка ECMWF Open Data… ('+n+')':'Загрузка ECMWF Open Data…','weather-load');
 const toast=$('toast'),item=Array.from(toast.children).find(el=>el.dataset.key==='weather-load');
 if(item)clearTimeout(item.timer)
}
function setWeatherStatus(text,error=false){
 const el=$('ecmwfStatus');if(!el)return;
 el.textContent=text;el.classList.toggle('error',error)
}
function refreshWeatherStatus(){
 const w=ensureWeatherPrefs();
 if(weatherPending.size){setWeatherStatus('Загрузка ECMWF Open Data…');return}
 if(weatherError&&!weatherAdded.size){setWeatherStatus('ECMWF: '+weatherError,true);return}
 const entry=[...weatherAdded.keys()].map(id=>activeWeather.get(id)).find(d=>d&&d.run);
 if(entry){setWeatherStatus('ECMWF · '+formatRun(entry.run,w.step));return}
 setWeatherStatus('Данные ECMWF Open Data · CC BY 4.0')
}
function removeWeatherLayer(id){
 const layer='ecmwf-'+id;
 if(map.getLayer(layer))map.removeLayer(layer);
 if(map.getSource(layer))map.removeSource(layer);
 weatherAdded.delete(id);sentFields.delete(id);weatherWorker?.postMessage({id})
}
function ensureWeatherLayer(id,data,key){
 const existing=weatherAdded.get(id);
 let layer='ecmwf-'+id;
 if(existing&&existing.key===key&&activeWeather.get(id)===data&&map.getLayer(layer)){map.moveLayer(layer);return}
 removeWeatherLayer(id);
 const cfg=WEATHER_LAYERS[id],model=WEATHER_MODELS[ensureWeatherPrefs().model],token=++weatherLayerToken;
 data.token=token;activeWeather.set(id,data);
 const source='ecmwf-'+id,layers=layer;
 try{
  map.addSource(source,{type:'raster',tiles:['ecmwf://'+id+'/'+token+'/{z}/{x}/{y}'],tileSize:WEATHER_TILE_SIZE,minzoom:0,maxzoom:model.maxTileZoom,attribution:ECMWF_ATTRIBUTION});
  map.addLayer({id:layers,type:'raster',source,paint:{'raster-opacity':cfg.kind==='temp'?.76:.72,'raster-fade-duration':0,'raster-resampling':'linear'}});
  map.moveLayer(layers);
  weatherAdded.set(id,{key});
  if(typeof logEvent==='function')logEvent('info','weather','Слой погоды добавлен',{id,key})
 }catch(error){
  if(map.getLayer(layers))map.removeLayer(layers);
  if(map.getSource(source))map.removeSource(source);
  activeWeather.delete(id);console.warn('ECMWF layer',error)
 }
}
function fillWeatherDetails(id){
 const cfg=WEATHER_LAYERS[id],el=$('weatherLegend');if(!cfg||!el)return;
 el.style.background='linear-gradient(90deg,'+WEATHER_PALETTES[cfg.palette].map(([t,c])=>c+' '+Math.round(t*100)+'%').join(',')+')';
 const w=ensureWeatherPrefs(),entry=[...weatherLayerCache.entries()].find(([k])=>k.startsWith(w.model+'|'+w.step+'|'))?.[1];
 const meta=entry?.run?'Запуск '+formatRun(entry.run,w.step)+'. ':'Данные загрузятся при включении слоя. ';
 $('weatherMeta').textContent='Шкала: '+cfg.range[0]+'…'+cfg.range[1]+' '+cfg.unit+'. '+meta+'Источник: ECMWF Open Data (IFS/AIFS), CC BY 4.0.'
}

// --- Wind particle overlay -------------------------------------------------------
const windCanvas=$('wind'),windCtx=windCanvas.getContext('2d');
const WIND_RGB=(()=>{
 const stops=WEATHER_PALETTES.wind.map(([t,c])=>[t,hexRgb(c)]),lut=[];
 for(let i=0;i<256;i++){
  const t=i/255;let k=0;while(k<stops.length-2&&t>stops[k+1][0])k++;
  const [t0,c0]=stops[k],[t1,c1]=stops[k+1],f=Math.max(0,Math.min(1,(t-t0)/(t1-t0||1)));
  lut.push([Math.round(c0[0]+(c1[0]-c0[0])*f),Math.round(c0[1]+(c1[1]-c0[1])*f),Math.round(c0[2]+(c1[2]-c0[2])*f)])
 }
 return lut
})();
let windId=null,windData=null,windFrame=0,windLast=0,windParticles=[],windW=0,windH=0,windDpr=1;
function sizeWindCanvas(){
 windDpr=Math.min(devicePixelRatio||1,2);windW=innerWidth;windH=innerHeight;
 const w=Math.max(1,Math.round(windW*windDpr)),h=Math.max(1,Math.round(windH*windDpr));
 if(windCanvas.width!==w||windCanvas.height!==h){windCanvas.width=w;windCanvas.height=h}
}
function spawnWindParticle(p,initial=false){
 const w=windW,h=windH;
 for(let tries=0;tries<10;tries++){
  const x=Math.random()*w,y=Math.random()*h,point=new maplibregl.Point(x,y);
  if(!map.transform.isPointOnMapSurface(point))continue;
  const ll=map.unproject(point);
  if(!ll||!Number.isFinite(ll.lng)||!Number.isFinite(ll.lat))continue;
  p.lng=((ll.lng+540)%360)-180;p.lat=Math.max(-89.5,Math.min(89.5,ll.lat));
  p.x=x;p.y=y;p.age=initial?Math.random()*p.maxAge:0;p.maxAge=70+Math.random()*110;p.ok=true;return
 }
 p.ok=false
}
function resetWindParticles(){
 windParticles=[];
 sizeWindCanvas();windCtx.clearRect(0,0,windCanvas.width,windCanvas.height);
 const count=Math.max(220,Math.min(720,Math.round(windW*windH/2200)));
 for(let i=0;i<count;i++){const p={lng:0,lat:0,x:0,y:0,age:0,maxAge:70+Math.random()*110,ok:false};windParticles.push(p);spawnWindParticle(p,true)}
}
function startWind(id){
 if(windId===id&&windData===activeWeather.get(id)&&windFrame)return;
 stopWind();
 windId=id;windData=activeWeather.get(id);windCanvas.hidden=false;
 resetWindParticles();windLast=0;windFrame=requestAnimationFrame(windTick)
}
function stopWind(){
 if(windFrame)cancelAnimationFrame(windFrame);
 windFrame=0;windId=null;windData=null;windParticles=[];
 windCtx.clearRect(0,0,windCanvas.width,windCanvas.height);windCanvas.hidden=true
}
function drawWindArrows(ctx,w,h,data,cfg,max){
 const spacing=Math.max(66,Math.min(104,Math.round(Math.min(w,h)/7)));
 let row=0;
 for(let y=spacing*.55;y<h;y+=spacing,row++){
  for(let x=spacing*(row%2?.78:.45);x<w;x+=spacing){
   const point=new maplibregl.Point(x,y);
   if(!map.transform.isPointOnMapSurface(point))continue;
   const ll=map.unproject(point);if(!ll)continue;
   const lng=((ll.lng+540)%360)-180,lat=ll.lat;
   const u=sampleGrid(data.u,lng,lat),v=sampleGrid(data.v,lng,lat);
   if(!Number.isFinite(u)||!Number.isFinite(v))continue;
   const speed=Math.hypot(u,v);if(speed<.15)continue;
   const cos=Math.max(.15,Math.cos(lat*Math.PI/180));
   const tip=map.project([lng+u/speed*.04/cos,lat+v/speed*.04]);
   let dx=tip.x-x,dy=tip.y-y;const len=Math.hypot(dx,dy);if(len<.01)continue;
   dx/=len;dy/=len;
   const arrowLen=8+7*Math.min(1,speed/max),x1=x-dx*arrowLen*.5,y1=y-dy*arrowLen*.5,x2=x+dx*arrowLen*.5,y2=y+dy*arrowLen*.5;
   const color=WIND_RGB[Math.max(0,Math.min(255,Math.round(speed/max*255)))];
   ctx.strokeStyle=ctx.fillStyle='rgba('+color[0]+','+color[1]+','+color[2]+',0.88)';
   ctx.lineWidth=2;ctx.lineCap='round';
   ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
   const head=4.4;
   ctx.beginPath();
   ctx.moveTo(x2,y2);
   ctx.lineTo(x2-dx*head-dy*head*.55,y2-dy*head+dx*head*.55);
   ctx.lineTo(x2-dx*head+dy*head*.55,y2-dy*head-dx*head*.55);
   ctx.closePath();ctx.fill()
  }
 }
}
function windTick(now){
 if(!windId){windFrame=0;return}
 windFrame=requestAnimationFrame(windTick);
 const dt=Math.min(.05,Math.max(0,(now-(windLast||now))/1000));windLast=now;
 const mapCanvas=map.getCanvas();
 if(!windData||(typeof skyLook!=='undefined'&&skyLook)||mapCanvas.style.opacity==='0'||mapCanvas.style.transform){
  windCtx.clearRect(0,0,windCanvas.width,windCanvas.height);return
 }
 if(windW!==innerWidth||windH!==innerHeight){resetWindParticles();return}
 const ctx=windCtx,w=windW,h=windH,cfg=WEATHER_LAYERS[windId],max=cfg.range[1]||1;
 ctx.setTransform(windDpr,0,0,windDpr,0,0);
 ctx.globalCompositeOperation='destination-out';ctx.fillStyle='rgba(0,0,0,0.13)';ctx.fillRect(0,0,w,h);
 ctx.globalCompositeOperation='source-over';ctx.lineWidth=1.15;ctx.lineCap='round';
 drawWindArrows(ctx,w,h,windData,cfg,max);
 const k=7.5/Math.pow(2,map.getZoom());
 for(const p of windParticles){
  if(!p.ok){spawnWindParticle(p);continue}
  const u=sampleGrid(windData.u,p.lng,p.lat),v=sampleGrid(windData.v,p.lng,p.lat);
  if(!Number.isFinite(u)||!Number.isFinite(v)){spawnWindParticle(p);continue}
  const speed=Math.hypot(u,v),cos=Math.max(.15,Math.cos(p.lat*Math.PI/180));
  const from=map.project([p.lng,p.lat]);
  p.lng+=u*k*dt/cos;p.lat+=v*k*dt;
  if(p.lng>180)p.lng-=360;else if(p.lng<-180)p.lng+=360;
  if(p.lat>89)p.lat=89;else if(p.lat<-89)p.lat=-89;
  const to=map.project([p.lng,p.lat]),x=to.x,y=to.y;p.age+=dt*60;
  const visible=Number.isFinite(from.x)&&Number.isFinite(from.y)&&Number.isFinite(x)&&Number.isFinite(y)&&x>-40&&x<w+40&&y>-40&&y<h+40&&map.transform.isPointOnMapSurface(new maplibregl.Point(x,y));
  if(!visible||p.age>p.maxAge){spawnWindParticle(p);continue}
  const alpha=Math.min(1,p.age/14)*Math.min(1,(p.maxAge-p.age)/25)*.82;
  const color=WIND_RGB[Math.max(0,Math.min(255,Math.round(speed/max*255)))];
  ctx.strokeStyle='rgba('+color[0]+','+color[1]+','+color[2]+','+alpha.toFixed(3)+')';
  ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.lineTo(x,y);ctx.stroke();
  p.x=x;p.y=y
 }
}
function syncWindOverlay(){
 const w=ensureWeatherPrefs();
 const id=weatherLayerIds.find(id=>id.startsWith('wind')&&w.layers[id]);
 const data=id&&weatherAdded.has(id)?activeWeather.get(id):null;
 if(id&&data)startWind(id);else stopWind()
}
let timelineTimer=0;
let timelinePlaying=false,timelinePlayTimer=0,weatherKeepLoads=false;
function floor6h(ms){const d=new Date(ms);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),Math.floor(d.getUTCHours()/6)*6)}
function stampFromMs(ms){const d=new Date(ms);return String(d.getUTCFullYear())+String(d.getUTCMonth()+1).padStart(2,'0')+String(d.getUTCDate()).padStart(2,'0')+String(d.getUTCHours()).padStart(2,'0')+'0000'}
function parseStampMs(stamp){return Date.UTC(+stamp.slice(0,4),+stamp.slice(4,6)-1,+stamp.slice(6,8),+stamp.slice(8,10))}
function timelineFrames(w){
 const runs=weatherHistoryCache.get(w.model)||[];
 if(!runs.length)return [];
 const stamps=runs.map(stamp=>({stamp,time:parseStampMs(stamp)})).sort((a,b)=>a.time-b.time);
 const anchor=floor6h(Date.now()),frames=[];
 for(let k=-6;k<=6;k++){
  const T=anchor+k*6*3600000,stamp=stampFromMs(T),exact=stamps.find(r=>r.time===T);
  if(exact){frames.push({valid:T,stamp,run:exact.stamp,step:'0',now:k===0});continue}
  for(let i=stamps.length-1;i>=0;i--){
   const d=(T-stamps[i].time)/3600000;
   if(d>=0&&d<=72&&d%6===0){frames.push({valid:T,stamp,run:stamps[i].stamp,step:String(d),now:k===0});break}
  }
 }
 const run=w.run||latestHistoryStamp(w.model),valid=parseStampMs(run)+Number(w.step)*3600000;
 if(!frames.some(f=>f.run===run&&f.step===w.step)){
  const frame={run,valid,step:w.step,stamp:stampFromMs(valid),now:valid===anchor};
  const i=frames.findIndex(f=>f.valid===valid);
  if(i>=0)frames[i]=frame;else frames.push(frame);
  frames.sort((a,b)=>a.valid-b.valid)
 }
 return frames
}
function timelineFrameIndex(w,frames){
 if(!frames.length)return 0;
 const run=w.run||latestHistoryStamp(w.model);
 let idx=frames.findIndex(f=>f.run===run&&f.step===String(w.step));
 if(idx<0)idx=frames.findIndex(f=>f.now);
 if(idx<0){
  const target=parseStampMs(run||stampFromMs(Date.now()))+Number(w.step)*3600000;
  let best=0,bestD=Infinity;
  frames.forEach((f,i)=>{const d=Math.abs(f.valid-target);if(d<bestD){bestD=d;best=i}});idx=best
 }
 return idx
}
function timelineFrameLabel(frame,w){
 if(!frame)return weatherHistoryPending.has(w.model)?'Загрузка времени…':'Нет данных времени';
 return formatShortStamp(frame.stamp)+(Number(frame.step)?' · +'+frame.step+' ч':'')
}
function setTimelinePlayUI(){
 const btn=$('timelinePlay');if(!btn)return;
 btn.textContent=timelinePlaying?'⏸ 1 кадр/с':'▶ 1 кадр/с';
 btn.classList.toggle('on',timelinePlaying);
 btn.title=timelinePlaying?'Остановить анимацию · 1 кадр в секунду':'Анимация · 1 кадр в секунду';
 btn.setAttribute('aria-pressed',String(timelinePlaying))
}
function stopTimelinePlay(){
 if(!timelinePlaying)return;
 timelinePlaying=false;clearInterval(timelinePlayTimer);timelinePlayTimer=0;setTimelinePlayUI()
}
function selectTimelineFrame(frame){
 const w=ensureWeatherPrefs();if(!frame)return;
 if(w.run===frame.run&&w.step===frame.step)return;
 if(typeof logEvent==='function')logEvent('info','weather','Выбран кадр прогноза',{run:frame.run,step:frame.step,stamp:frame.stamp});
 weatherKeepLoads=true;w.run=frame.run;w.step=frame.step;weatherError='';applyLayers()
}
function stepTimelinePlay(){
 const w=ensureWeatherPrefs(),frames=timelineFrames(w);if(!frames.length)return;
 const next=(timelineFrameIndex(w,frames)+1)%frames.length;selectTimelineFrame(frames[next])
}
function updateTimeline(){
 const box=$('timeline');if(!box)return;
 const w=ensureWeatherPrefs();
 const active=weatherLayerIds.some(id=>w.layers[id]);
 if(!active){box.classList.add('off');box.setAttribute('aria-hidden','true');box.inert=true;stopTimelinePlay();return}
 box.classList.remove('off');box.setAttribute('aria-hidden','false');box.inert=false;
 const frames=timelineFrames(w),idx=timelineFrameIndex(w,frames),frame=frames[idx],slider=$('timelineSlider');
 slider.disabled=frames.length<=1;slider.min='0';slider.max=String(Math.max(0,frames.length-1));slider.value=String(frames.length?idx:0);
 $('timelineTitle').textContent='ECMWF Open Data · '+WEATHER_MODELS[w.model].name;
 $('timelineLabel').textContent=timelineFrameLabel(frame,w);
 $('timelineStart').textContent=frames.length?'Прошлое · '+formatShortStamp(frames[0].stamp):'Прошлое';
 $('timelineEnd').textContent=frames.length>1?'Будущее · '+formatShortStamp(frames[frames.length-1].stamp):'Будущее'
}

// --- UI and synchronisation -----------------------------------------------------
function syncWeather(){
 if(typeof map==='undefined'||!map.getStyle||!map.getStyle())return;
 const w=ensureWeatherPrefs(),key=w.model+'|'+w.step;
 if($('ecmwfModel'))$('ecmwfModel').value=w.model;
 if($('ecmwfStep'))$('ecmwfStep').value=w.step;
 for(const id of weatherLayerIds){const input=$(id);if(input)input.checked=!!w.layers[id]}
 if(key!==weatherPrefKey){
  if(typeof logEvent==='function')logEvent('info','weather','Параметры погоды изменены',{from:weatherPrefKey,to:key});
  weatherPrefKey=key;weatherEpoch++;
  if(!weatherKeepLoads){weatherController?.abort();weatherController=new AbortController();weatherRunCache.clear()}
  weatherKeepLoads=false;weatherPending.clear();weatherError=''
 }else weatherKeepLoads=false;
 const epoch=weatherEpoch,signal=weatherController.signal;
 const anyActive=weatherLayerIds.some(id=>w.layers[id]);
 if(anyActive)ensureWeatherHistory(w,epoch);
 const latestStamp=latestHistoryStamp(w.model),desiredStamp=w.run||latestStamp,desiredKey=desiredStamp?key+'|'+desiredStamp:'';
 for(const [id,added] of [...weatherAdded]){
  const stale=!w.layers[id]||(desiredKey?added.key!==desiredKey:!added.key.startsWith(key+'|'));
  if(stale){removeWeatherLayer(id);activeWeather.delete(id)}
 }
 for(const id of weatherLayerIds){
  if(!w.layers[id])continue;
  const added=weatherAdded.get(id);
  if(added&&(desiredKey?added.key===desiredKey:added.key.startsWith(key+'|'))){map.moveLayer('ecmwf-'+id);continue}
  if(desiredStamp){
   const cacheKey=desiredKey+'|'+id,cached=weatherLayerCache.get(cacheKey);
   if(cached){if(typeof logEvent==='function')logEvent('debug','weather','Слой погоды из кэша',{id,key:desiredKey});ensureWeatherLayer(id,cached,desiredKey);syncWindOverlay();continue}
  }
  const pendingKey=epoch+'|'+(w.run||'latest');
  if(weatherPending.get(id)===pendingKey)continue;
  weatherPending.set(id,pendingKey);weatherError='';showWeatherLoading();
  if(typeof logEvent==='function')logEvent('info','weather','Загрузка слоя погоды',{id,model:w.model,step:w.step,run:w.run||'latest'});
  const model=WEATHER_MODELS[w.model],step=w.step,runStamp=w.run||null;
  (async()=>{
   try{
    const data=await loadWeatherData(w.model,model,step,id,signal,runStamp);
    const stamp=data.run.stamp,dataKey=key+'|'+stamp,cacheKey=dataKey+'|'+id;
    weatherLayerCache.set(cacheKey,data);pruneCache(weatherLayerCache,6);
    if(typeof logEvent==='function')logEvent('info','weather','Данные погоды загружены',{id,model:w.model,step,run:stamp});
    if(epoch!==weatherEpoch||weatherPrefKey!==key||weatherPending.get(id)!==pendingKey||!ensureWeatherPrefs().layers[id])return;
    const ww=ensureWeatherPrefs(),want=ww.run||latestHistoryStamp(ww.model);
    if(want&&stamp!==want){
      if(ww.run)return;
      notify('Нет данных последнего запуска. Показан '+formatRun(data.run,step),'weather-time')
     }
    ensureWeatherLayer(id,data,dataKey);syncWindOverlay()
   }catch(error){
    if(error.name==='AbortError')return;
    console.warn('ECMWF',error);
    if(typeof logIssue==='function')logIssue('weather','Ошибка загрузки погоды ('+id+'): '+(error.message||error),error,{id,model:w.model,step:w.step});
    if(epoch===weatherEpoch){weatherError=error.message||String(error);notify('ECMWF Open Data · '+weatherError,'weather-load')}
   }finally{
    if(weatherPending.get(id)===pendingKey)weatherPending.delete(id);
    if(epoch===weatherEpoch){
     if(weatherPending.size)showWeatherLoading();
     else if(!ensureWeatherPrefs().layers[id]){if(typeof logEvent==='function')logEvent('info','weather','Загрузка погоды отменена',{id});notify('Загрузка отменена','weather-load')}
     else if(!weatherError&&weatherAdded.has(id)&&ensureWeatherPrefs().layers[id])notify('ECMWF Open Data · слой загружен','weather-load');
     refreshWeatherStatus();updateTimeline();updateWeatherTip()
    }
   }
  })()
 }
 syncWindOverlay();refreshWeatherStatus();updateTimeline();updateWeatherTip()
}
for(const id of weatherLayerIds){
 const input=$(id);if(!input)continue;
 input.onchange=()=>{
  const w=ensureWeatherPrefs();
  if(input.checked&&id.startsWith('wind'))for(const other of weatherLayerIds)if(other.startsWith('wind')&&other!==id)w.layers[other]=false;
  w.layers[id]=input.checked;weatherError='';applyLayers()
 }
}
for(const [id,prop] of [['ecmwfModel','model'],['ecmwfStep','step']]){
 const el=$(id);if(!el)continue;
 el.onchange=()=>{const w=ensureWeatherPrefs();w[prop]=el.value;w.run='';weatherError='';stopTimelinePlay();applyLayers()}
}
const timelineSlider=$('timelineSlider');
if(timelineSlider){
 const preview=()=>{
  const w=ensureWeatherPrefs(),frames=timelineFrames(w),frame=frames[Number(timelineSlider.value)];
  if(!frame)return null;
  $('timelineLabel').textContent=timelineFrameLabel(frame,w);return frame
 };
 timelineSlider.oninput=()=>{
  stopTimelinePlay();const frame=preview();if(!frame)return;
  clearTimeout(timelineTimer);timelineTimer=setTimeout(()=>selectTimelineFrame(frame),220)
 };
 timelineSlider.onchange=()=>{
  stopTimelinePlay();clearTimeout(timelineTimer);const frame=preview();if(frame)selectTimelineFrame(frame)
 };
}
const timelinePlay=$('timelinePlay');
if(timelinePlay){
 setTimelinePlayUI();
 timelinePlay.onclick=()=>{
  if(timelinePlaying){stopTimelinePlay();return}
  const frames=timelineFrames(ensureWeatherPrefs());if(!frames.length)return;
  timelinePlaying=true;setTimelinePlayUI();clearInterval(timelinePlayTimer);
  stepTimelinePlay();timelinePlayTimer=setInterval(stepTimelinePlay,1000)
 }
}
const weatherTip=$('weatherTip');
let weatherCursor=null,weatherTipFrame=0;
function windArrow(u,v){
 const glyphs=['↑','↗','→','↘','↓','↙','←','↖'];
 return glyphs[Math.round((((Math.atan2(u,v)*180/Math.PI)+360)%360)/45)%8]
}
function weatherRowsAt(lng,lat){
 const w=ensureWeatherPrefs(),rows=[];
 for(const id of weatherLayerIds){
  if(!w.layers[id]||!weatherAdded.has(id))continue;
  const data=activeWeather.get(id),cfg=WEATHER_LAYERS[id];if(!data)continue;
  if(cfg.kind==='temp'){
   const value=sampleGrid(data,lng,lat);if(!Number.isFinite(value))continue;
   rows.push([cfg.title,value.toFixed(1).replace('.',',')+' °C'])
  }else{
   const u=sampleGrid(data.u,lng,lat),v=sampleGrid(data.v,lng,lat);
   if(!Number.isFinite(u)||!Number.isFinite(v))continue;
   rows.push([cfg.title,Math.hypot(u,v).toFixed(1).replace('.',',')+' м/с '+windArrow(u,v)])
  }
 }
 return rows
}
function updateWeatherTip(){
 if(!weatherTip)return;
 if(!weatherCursor){weatherTip.hidden=true;return}
 const rows=weatherRowsAt(weatherCursor.lng,weatherCursor.lat);
 if(!rows.length){weatherTip.hidden=true;return}
 const fragment=document.createDocumentFragment(),head=document.createElement('strong');
 head.textContent=typeof format==='function'?format([weatherCursor.lng,weatherCursor.lat]):weatherCursor.lng.toFixed(4)+'°, '+weatherCursor.lat.toFixed(4)+'°';
 fragment.append(head);
 for(const [name,value] of rows){
  const row=document.createElement('div'),label=document.createElement('span'),val=document.createElement('span');
  row.className='tip-row';label.textContent=name;val.textContent=value;row.append(label,val);fragment.append(row)
 }
 weatherTip.replaceChildren(fragment);weatherTip.hidden=false;
 const rect=weatherTip.getBoundingClientRect();
 let x=weatherCursor.x+16,y=weatherCursor.y+16;
 if(x+rect.width>innerWidth-8)x=weatherCursor.x-rect.width-12;
 if(y+rect.height>innerHeight-8)y=weatherCursor.y-rect.height-12;
 weatherTip.style.left=Math.max(6,x)+'px';weatherTip.style.top=Math.max(6,y)+'px'
}
if(typeof map!=='undefined'&&map){
 map.on('mousemove',e=>{
  if(!map.transform.isPointOnMapSurface(e.point)){weatherCursor=null;if(weatherTip)weatherTip.hidden=true;return}
  const oe=e.originalEvent,rect=map.getCanvas().getBoundingClientRect();
  weatherCursor={lng:e.lngLat.lng,lat:e.lngLat.lat,x:oe?.clientX??e.point.x+rect.left,y:oe?.clientY??e.point.y+rect.top};
  if(weatherTipFrame)return;
  weatherTipFrame=requestAnimationFrame(()=>{weatherTipFrame=0;updateWeatherTip()})
 });
 map.on('mouseout',()=>{weatherCursor=null;if(weatherTip)weatherTip.hidden=true});
 map.on('movestart',()=>{if(weatherTip)weatherTip.hidden=true});
 map.on('resize',()=>{if(windId)resetWindParticles();
  if(weatherCursor)weatherCursor=null;if(weatherTip)weatherTip.hidden=true
 })
}
window.addEventListener('resize',()=>{if(windId)resetWindParticles();if(weatherTip){weatherTip.hidden=true;weatherCursor=null}});
