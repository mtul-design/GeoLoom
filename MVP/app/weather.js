// ECMWF Open Data (IFS / AIFS) weather layers for GeoLoom.
// GRIB2 CCSDS/AEC decoder adapted from GeoLibre grib2-aec.ts (MIT, © 2026 Qiusheng Wu).
const ECMWF_BASE='https://data.ecmwf.int/forecasts';
const ECMWF_ATTRIBUTION='<a href="https://www.ecmwf.int/en/forecasts/datasets/open-data">ECMWF Open Data</a> · CC BY 4.0';
const WEATHER_TILE_SIZE=256;
const WEATHER_MODELS={
 ifs025:{name:'IFS 0.25°',dir:'ifs/0p25/oper',split:false,maxTileZoom:3},
 ifs01:{name:'IFS 0.1°',dir:'ifs/0p1/oper',split:true,maxTileZoom:4},
 aifs025:{name:'AIFS 0.25°',dir:'aifs-single/0p25/oper',split:false,maxTileZoom:3}
};
const WEATHER_LAYERS={
 temp2m:{kind:'temp',title:'Температура 2 м',unit:'°C',range:[-40,45],palette:'temp',contourStep:5,fields:[{param:'2t',levtype:'sfc',celsius:true}]},
 temp850:{kind:'temp',title:'Температура 850 гПа',unit:'°C',range:[-50,35],palette:'temp',contourStep:5,fields:[{param:'t',levtype:'pl',level:'850',celsius:true}]},
 temp500:{kind:'temp',title:'Температура 500 гПа',unit:'°C',range:[-55,10],palette:'temp',contourStep:5,fields:[{param:'t',levtype:'pl',level:'500',celsius:true}]},
 temp250:{kind:'temp',title:'Температура 250 гПа',unit:'°C',range:[-75,-15],palette:'temp',contourStep:5,fields:[{param:'t',levtype:'pl',level:'250',celsius:true}]},
 wind10m:{kind:'wind',title:'Ветер 10 м',unit:'м/с',range:[0,35],palette:'wind',contourStep:5,fields:[{param:'10u',levtype:'sfc'},{param:'10v',levtype:'sfc'}]},
 wind850:{kind:'wind',title:'Ветер 850 гПа',unit:'м/с',range:[0,65],palette:'wind',contourStep:10,fields:[{param:'u',levtype:'pl',level:'850'},{param:'v',levtype:'pl',level:'850'}]},
 wind250:{kind:'wind',title:'Ветер 250 гПа',unit:'м/с',range:[0,100],palette:'wind',contourStep:10,fields:[{param:'u',levtype:'pl',level:'250'},{param:'v',levtype:'pl',level:'250'}]}
};
const WEATHER_PALETTES={
 temp:[[0,'#27156e'],[.14,'#2446c7'],[.28,'#2788e8'],[.40,'#57c8e8'],[.50,'#c8f0e4'],[.59,'#64c86a'],[.69,'#f4e35a'],[.79,'#ff9d2e'],[.89,'#e7482b'],[1,'#7a0d2d']],
 wind:[[0,'#23496b'],[.12,'#1f7a8c'],[.28,'#4fb8c9'],[.45,'#9fe0a0'],[.60,'#ffe066'],[.75,'#ff9f43'],[.88,'#ee4266'],[1,'#ffffff']]
};
const WEATHER_BLANK=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0)).buffer;

// --- GRIB2 / CCSDS AEC decoder -------------------------------------------------
class AecBits{
 constructor(bytes){this.bytes=bytes;this.position=0}
 read(count){
  let value=0,remaining=count;
  while(remaining>0){
   const byte=this.bytes[this.position>>>3];
   if(byte===undefined)throw Error('AEC: поток оборван');
   const offset=this.position&7,take=Math.min(8-offset,remaining);
   value=value*(1<<take)+((byte>>>(8-offset-take))&((1<<take)-1));
   this.position+=take;remaining-=take
  }
  return value
 }
 fs(){
  let count=0;
  for(;;){
   const byte=this.bytes[this.position>>>3];
   if(byte===undefined)throw Error('AEC: поток оборван');
   const offset=this.position&7;
   if(offset===0&&byte===0){count+=8;this.position+=8;continue}
   if((byte>>>(7-offset))&1){this.position++;return count}
   count++;this.position++
  }
 }
 align(){this.position=(this.position+7)&~7}
}
const AEC_SECOND_EXTENSION=(()=>{
 const beta=[],start=[];
 for(let b=0;b<13;b++)for(let j=0;j<=b;j++){beta.push(b);start.push(beta.length-j-1)}
 return {beta,start}
})();
function aecIdBits(bits,flags){
 if(bits>16)return 5;
 if(bits>8)return 4;
 if(flags&16&&bits<=4)return bits<=2?1:2;
 return 3
}
function aecUnmap(residual,previous,min,max){
 const theta=Math.min(previous-min,max-previous);
 if(residual<=2*theta)return residual&1?previous-(residual+1)/2:previous+residual/2;
 return theta===previous-min?previous+(residual-theta):previous-(residual-theta)
}
function decodeAecScaled(bytes,count,scaling,flags,blockSize,rsi){
 const {bits,reference,binaryScale,decimalScale}=scaling;
 if(bits<1||bits>32)throw Error('AEC: неподдерживаемая разрядность '+bits);
 if(![8,16,32,64].includes(blockSize)||rsi<1)throw Error('AEC: неподдерживаемый блок');
 const reader=new AecBits(bytes),out=new Float32Array(count);
 const signed=!!(flags&1),preprocess=!!(flags&8),padRsi=!!(flags&32);
 const idBits=aecIdBits(bits,flags),uncompressedId=(1<<idBits)-1;
 const half=2**(bits-1),min=signed?-half:0,max=signed?half-1:2**bits-1;
 const mult=2**binaryScale,div=10**decimalScale;
 const toSigned=v=>signed&&v>=half?v-2*half:v;
 let written=0,previous=0;
 const emit=(value,isReference)=>{
  if(written>=count)return;
  let sample;
  if(!preprocess)sample=toSigned(value);
  else if(isReference){previous=toSigned(value);sample=previous}
  else{previous=aecUnmap(value,previous,min,max);sample=previous}
  out[written++]=(reference+sample*mult)/div
 };
 while(written<count){
  let block=0;
  while(block<rsi&&written<count){
   const referenceBlock=preprocess&&block===0;
   const id=reader.read(idBits);
   if(id===0){
    const second=reader.read(1)===1;
    if(referenceBlock)emit(reader.read(bits),true);
    if(second){
     let index=referenceBlock?1:0;
     while(index<blockSize){
      const m=reader.fs();
      const pair=AEC_SECOND_EXTENSION.beta[m];
      if(pair===undefined)throw Error('AEC: неверный второй код');
      const d1=m-AEC_SECOND_EXTENSION.start[m];
      if((index&1)===0){emit(pair-d1,false);index++}
      emit(d1,false);index++
     }
    }else{
     let zeroBlocks=reader.fs()+1;
     if(zeroBlocks===5)zeroBlocks=Math.min(rsi-block,64-(block%64));
     else if(zeroBlocks>5)zeroBlocks--;
     const zeros=zeroBlocks*blockSize-(referenceBlock?1:0);
     for(let i=0;i<zeros;i++)emit(0,false);
     block+=zeroBlocks-1
    }
   }else if(id===uncompressedId){
    if(referenceBlock)emit(reader.read(bits),true);
    for(let index=referenceBlock?1:0;index<blockSize;index++)emit(reader.read(bits),false)
   }else{
    const k=id-1;
    if(referenceBlock)emit(reader.read(bits),true);
    const length=blockSize-(referenceBlock?1:0),high=new Array(length);
    for(let index=0;index<length;index++)high[index]=reader.fs();
    for(let index=0;index<length;index++)emit(high[index]*2**k+(k?reader.read(k):0),false)
   }
   block++
  }
  if(padRsi)reader.align()
 }
 return out
}
function signMagnitude(view,offset,bytes){
 let value=0;
 for(let i=0;i<bytes;i++)value=value*256+view.getUint8(offset+i);
 const sign=2**(bytes*8-1);
 return value>=sign?-(value-sign):value
}
function decodeGrib2(bytes){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(bytes.length<16||bytes[0]!==0x47||bytes[1]!==0x52||bytes[2]!==0x49||bytes[3]!==0x42)throw Error('GRIB: неверный заголовок');
 if(bytes[7]!==2)throw Error('GRIB: поддерживается только редакция 2');
 let offset=16,grid=null,start5=-1,encodedCount=0,packing=-1,bitmap=null;
 while(offset+5<=bytes.length){
  if(bytes[offset]===0x37&&bytes[offset+1]===0x37&&bytes[offset+2]===0x37&&bytes[offset+3]===0x37)break;
  const length=view.getUint32(offset),number=bytes[offset+4];
  if(length<5||offset+length>bytes.length)throw Error('GRIB: повреждённая секция');
  if(number===3){
   const template=view.getUint16(offset+12);
   if(template!==0)throw Error('GRIB: сетка 3.'+template+' не поддерживается');
   const basic=view.getUint32(offset+38),subdivisions=view.getUint32(offset+42);
   const unit=basic===0||basic===0xffffffff||subdivisions===0||subdivisions===0xffffffff?1e-6:basic/subdivisions;
   grid={
    ni:view.getUint32(offset+30),nj:view.getUint32(offset+34),
    lat1:signMagnitude(view,offset+46,4)*unit,lon1:signMagnitude(view,offset+50,4)*unit,
    lat2:signMagnitude(view,offset+55,4)*unit,lon2:signMagnitude(view,offset+59,4)*unit,
    di:view.getUint32(offset+63)*unit,dj:view.getUint32(offset+67)*unit,scan:bytes[offset+71]
   }
  }else if(number===5){
   start5=offset;encodedCount=view.getUint32(offset+5);packing=view.getUint16(offset+9)
  }else if(number===6){
   const indicator=bytes[offset+5];
   if(indicator===0)bitmap=bytes.subarray(offset+6,offset+length);
   else if(indicator!==255)throw Error('GRIB: неподдерживаемая битовая карта');
  }else if(number===7){
   if(!grid||start5<0)throw Error('GRIB: данные раньше сетки');
   const points=grid.ni*grid.nj;
   if(!(points>0&&points<=16000000)||encodedCount>points)throw Error('GRIB: неверный размер сетки');
   const data=bytes.subarray(offset+5,offset+length);
   const scaling={
    reference:view.getFloat32(start5+11),binaryScale:signMagnitude(view,start5+15,2),
    decimalScale:signMagnitude(view,start5+17,2),bits:bytes[start5+19]
   };
   let packed;
   if(packing===42)packed=decodeAecScaled(data,encodedCount,scaling,bytes[start5+21],bytes[start5+22],view.getUint16(start5+23));
   else if(packing===0){
    packed=new Float32Array(encodedCount);
    const cursor=new AecBits(data),bits=scaling.bits,more=2**scaling.binaryScale,div=10**scaling.decimalScale;
    for(let i=0;i<encodedCount;i++)packed[i]=(scaling.reference+(bits?cursor.read(bits):0)*more)/div
   }else throw Error('GRIB: упаковка 5.'+packing+' не поддерживается');
   if(bitmap){
    const out=new Float32Array(points);let next=0;
    for(let i=0;i<points;i++)out[i]=(bitmap[i>>>3]>>>(7-(i&7)))&1?packed[next++]??NaN:NaN;
    packed=out
   }
   if(packed.length!==points)throw Error('GRIB: число значений не совпадает с сеткой');
   return {grid,values:packed}
  }
  offset+=length
 }
 throw Error('GRIB: нет секции данных')
}

// --- Grid sampling, colouring and raster tiles ---------------------------------
function weatherGridInfo(grid){
 if(grid.scan&0x30)throw Error('GRIB: режим сканирования не поддерживается');
 return {...grid,
  rowStep:grid.lat2>grid.lat1?grid.dj:-grid.dj,
  lonStep:grid.scan&0x80?-grid.di:grid.di
 }
}
function prepareField(decoded){
 const grid=weatherGridInfo(decoded.grid);
 grid.lon1=((grid.lon1+540)%360)-180;
 return {grid,values:decoded.values}
}
function sampleGrid(field,lng,lat){
 const {grid,values:values}=field,{ni,nj,lat1,rowStep,lon1,lonStep}=grid;
 let fy=(lat-lat1)/rowStep;
 let y0,y1,ty;
 if(fy<=0){y0=y1=0;ty=0}
 else if(fy>=nj-1){y0=y1=nj-1;ty=0}
 else{y0=Math.floor(fy);y1=y0+1;ty=fy-y0}
 let fx=(((lng-lon1)%360)+360)%360/(lonStep||grid.di);
 fx=((fx%ni)+ni)%ni;
 const x0=Math.floor(fx),tx=fx-x0,xa=x0%ni,xb=(xa+1)%ni;
 const a=values[y0*ni+xa],b=values[y0*ni+xb],c=values[y1*ni+xa],d=values[y1*ni+xb];
 return (a*(1-tx)+b*tx)*(1-ty)+(c*(1-tx)+d*tx)*ty
}
function hexRgb(hex){return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)]}
function weatherLut(cfg){
 const stops=WEATHER_PALETTES[cfg.palette].map(([t,c])=>[t,hexRgb(c)]);
 const lut=new Uint8ClampedArray(256*4);
 for(let i=0;i<256;i++){
  const t=i/255;
  let k=0;while(k<stops.length-2&&t>stops[k+1][0])k++;
  const [t0,c0]=stops[k],[t1,c1]=stops[k+1],f=Math.max(0,Math.min(1,(t-t0)/(t1-t0||1)));
  lut[i*4]=Math.round(c0[0]+(c1[0]-c0[0])*f);
  lut[i*4+1]=Math.round(c0[1]+(c1[1]-c0[1])*f);
  lut[i*4+2]=Math.round(c0[2]+(c1[2]-c0[2])*f);
  lut[i*4+3]=cfg.kind==='wind'?Math.round(90+150*Math.min(1,t*4)):255
 }
 return lut
}
const WEATHER_LUTS={};
for(const id of weatherLayerIds)WEATHER_LUTS[id]=weatherLut(WEATHER_LAYERS[id]);
function makeCanvas(width,height){
 if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(width,height);
 const c=document.createElement('canvas');c.width=width;c.height=height;return c
}
function canvasBlob(canvas){
 if(canvas.convertToBlob)return canvas.convertToBlob({type:'image/png'});
 return new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
}
async function renderWeatherTile(id,z,x,y){
 const data=activeWeather.get(id),cfg=WEATHER_LAYERS[id];
 const canvas=makeCanvas(WEATHER_TILE_SIZE,WEATHER_TILE_SIZE),ctx=canvas.getContext('2d');
 if(!data||!cfg)return canvasBlob(canvas);
 const image=ctx.createImageData(WEATHER_TILE_SIZE,WEATHER_TILE_SIZE),px=image.data,lut=WEATHER_LUTS[id];
 const n=2**z,min=cfg.range[0],max=cfg.range[1],span=max-min||1,kind=cfg.kind;
 const denom=WEATHER_TILE_SIZE*n;
 for(let py=0;py<WEATHER_TILE_SIZE;py++){
  const ny=(y+(py+.5)/WEATHER_TILE_SIZE)/n;
  const lat=Math.atan(Math.sinh(Math.PI*(1-2*ny)))*180/Math.PI;
  for(let pxi=0;pxi<WEATHER_TILE_SIZE;pxi++){
   const lng=((x+(pxi+.5)/WEATHER_TILE_SIZE)/n)*360-180;
   let value;
   if(kind==='temp')value=sampleGrid(data, lng,lat);
   else{
    const u=sampleGrid(data.u,lng,lat),v=sampleGrid(data.v,lng,lat);
    value=Math.hypot(u,v)
   }
   if(!Number.isFinite(value))continue;
   const t=Math.max(0,Math.min(1,(value-min)/span)),idx=Math.round(t*255)*4,o=(py*WEATHER_TILE_SIZE+pxi)*4;
   px[o]=lut[idx];px[o+1]=lut[idx+1];px[o+2]=lut[idx+2];px[o+3]=lut[idx+3]
  }
 }
 ctx.putImageData(image,0,0);
 return canvasBlob(canvas)
}
const activeWeather=new Map(),weatherAdded=new Map();
let weatherLayerToken=0;
maplibregl.addProtocol('ecmwf',async({url})=>{
 const m=url.match(/^ecmwf:\/\/([a-z0-9]+)\/(\d+)\/(\d+)\/(\d+)\/(\d+)$/);
 if(!m)throw Error('Некорректный адрес ECMWF');
 const [,id,token,z,x,y]=m,data=activeWeather.get(id);
 if(!data||String(data.token)!==token)return {data:WEATHER_BLANK.slice(0)};
 const blob=await renderWeatherTile(id,+z,+x,+y);
 return {data:await blob.arrayBuffer()}
});

// --- ECMWF Open Data requests ---------------------------------------------------
const weatherRunCache=new Map(),weatherFieldCache=new Map(),weatherLayerCache=new Map(),weatherPending=new Map();
const weatherHistoryCache=new Map(),weatherHistoryPending=new Map(),weatherHistoryIndex=new Map();
let weatherEpoch=0,weatherController=null,weatherPrefKey='',weatherError='';
function pruneCache(cache,max){while(cache.size>max)cache.delete(cache.keys().next().value)}
function ensureWeatherPrefs(){
 let w=preferences.weather;
 if(!w||typeof w!=='object')w=preferences.weather={model:'ifs025',step:'24',run:'',layers:{}};
 if(!WEATHER_MODELS[w.model])w.model='ifs025';
 const step=Number(w.step);
 if(!Number.isInteger(step)||step<0||step>72||step%6!==0)w.step='24';
 w.step=String(w.step);
 if(typeof w.run!=='string'||!/^[0-9]{14}$/.test(w.run))w.run='';
 if(typeof w.contours!=='boolean')w.contours=true;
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
function ensureWeatherHistory(w,epoch){
 const key=w.model;
 if(weatherHistoryCache.has(key)||weatherHistoryPending.has(key))return;
 const model=WEATHER_MODELS[w.model],job=probeWeatherHistory(w.model,model);
 weatherHistoryPending.set(key,job);
 job.then(runs=>{
  weatherHistoryPending.delete(key);weatherHistoryCache.set(key,runs);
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
   const req=indexedDB.open('geoloom-weather',1);
   req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains('fields'))db.createObjectStore('fields')};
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
  const rq=db.transaction('fields','readwrite').objectStore('fields').openCursor();
  rq.onsuccess=()=>{const c=rq.result;if(!c)return;const rec=c.value;if(!rec||!rec.expires||rec.expires<=Date.now())c.delete();c.continue()}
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
  const field=prepareField(decodeGrib2(bytes));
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
 removeWeatherContours(id);
 const layer='ecmwf-'+id;
 if(map.getLayer(layer))map.removeLayer(layer);
 if(map.getSource(layer))map.removeSource(layer);
 weatherAdded.delete(id)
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
  weatherAdded.set(id,{key})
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

// --- Weather contour lines -------------------------------------------------------
const weatherContourCache=new Map(),weatherContours=new Map();
function joinContourSegments(segments){
 const key=(x,y)=>Math.round(x*1e5)+','+Math.round(y*1e5),adj=new Map();
 const push=(k,e)=>{const list=adj.get(k);if(list)list.push(e);else adj.set(k,[e])};
 segments.forEach(([x1,y1,x2,y2],index)=>{
  const k1=key(x1,y1),k2=key(x2,y2);
  if(k1===k2)return;
  push(k1,[k2,x1,y1,x2,y2,index]);push(k2,[k1,x2,y2,x1,y1,index])
 });
 const used=new Uint8Array(segments.length),lines=[];
 for(const edges of adj.values())for(const first of edges){
  if(used[first[5]])continue;
  used[first[5]]=1;
  const line=[[first[1],first[2]],[first[3],first[4]]];let current=first;
  for(;;){
   const nextEdges=adj.get(current[0]);let next=null;
   if(nextEdges)for(const edge of nextEdges)if(!used[edge[5]]){next=edge;break}
   if(!next)break;
   used[next[5]]=1;line.push([next[3],next[4]]);current=next
  }
  lines.push(line)
 }
 return lines
}
function buildWeatherContours(id,data,cfg){
 const nc=360,nr=181,rows=[];let min=Infinity,max=-Infinity;
 for(let r=0;r<nr;r++){
  const lat=90-r,row=new Float32Array(nc+1);
  for(let c=0;c<=nc;c++){
   const lng=-180+c;
   let value;
   if(cfg.kind==='temp')value=sampleGrid(data,lng,lat);
   else{
    const u=sampleGrid(data.u,lng,lat),v=sampleGrid(data.v,lng,lat);
    value=Math.hypot(u,v)
   }
   row[c]=Number.isFinite(value)?value:NaN;
   if(c<nc&&Number.isFinite(value)){if(value<min)min=value;if(value>max)max=value}
  }
  rows.push(row)
 }
 if(!Number.isFinite(min)||!(max-min>1e-6))return {type:'FeatureCollection',features:[]};
 const step=cfg.contourStep||5,features=[];
 for(let level=Math.ceil(min/step)*step;level<max;level+=step){
  const segments=[];
  for(let r=0;r<nr-1;r++){
   const row0=rows[r],row1=rows[r+1];
   for(let c=0;c<nc;c++){
    const tl=row0[c],tr=row0[c+1],br=row1[c+1],bl=row1[c];
    if(!Number.isFinite(tl)||!Number.isFinite(tr)||!Number.isFinite(br)||!Number.isFinite(bl))continue;
    const idx=(tl>=level?1:0)|(tr>=level?2:0)|(br>=level?4:0)|(bl>=level?8:0);
    if(idx===0||idx===15)continue;
    const top=()=>[c+(level-tl)/(tr-tl),r],right=()=>[c+1,r+(level-tr)/(br-tr)];
    const bottom=()=>[c+(level-bl)/(br-bl),r+1],left=()=>[c,r+(level-tl)/(bl-tl)];
    const add=(a,b)=>{const p=a(),q=b();segments.push([p[0],p[1],q[0],q[1]])};
    const center=(tl+tr+br+bl)/4;
    switch(idx){
     case 1:case 14:add(left,top);break;
     case 2:case 13:add(top,right);break;
     case 3:case 12:add(left,right);break;
     case 4:case 11:add(right,bottom);break;
     case 6:case 9:add(top,bottom);break;
     case 7:case 8:add(left,bottom);break;
     case 5:
      if(center>=level){add(top,right);add(bottom,left)}else{add(left,top);add(right,bottom)}
      break;
     case 10:
      if(center>=level){add(left,top);add(right,bottom)}else{add(top,right);add(bottom,left)}
      break;
    }
   }
  }
  for(const line of joinContourSegments(segments)){
   if(line.length<2)continue;
   features.push({type:'Feature',properties:{level},geometry:{type:'LineString',coordinates:line.map(([x,y])=>[
    Math.max(-180,Math.min(180,-180+x)),Math.max(-85,Math.min(85,90-y))
   ])}})
  }
 }
 return {type:'FeatureCollection',features}
}
function removeWeatherContours(id){
 for(const layer of ['ecmwf-contours-'+id,'ecmwf-contours-'+id+'-halo'])if(map.getLayer(layer))map.removeLayer(layer);
 if(map.getSource('ecmwf-contours-'+id))map.removeSource('ecmwf-contours-'+id);
 weatherContours.delete(id)
}
function addWeatherContours(id,data,dataKey){
 const source='ecmwf-contours-'+id,main=source,halo=source+'-halo',cacheKey=dataKey+'|'+id;
 if(weatherContours.get(id)===cacheKey&&map.getLayer(main)){map.moveLayer(halo);map.moveLayer(main);return}
 removeWeatherContours(id);
 let geojson=weatherContourCache.get(cacheKey);
 if(!geojson){
  geojson=buildWeatherContours(id,data,WEATHER_LAYERS[id]);
  weatherContourCache.set(cacheKey,geojson);pruneCache(weatherContourCache,10)
 }
 map.addSource(source,{type:'geojson',data:geojson});
 map.addLayer({id:halo,type:'line',source,layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'rgba(8,18,28,0.55)','line-width':3.2,'line-opacity':0.55}});
 map.addLayer({id:main,type:'line',source,layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#ffffff','line-width':1.25,'line-opacity':0.9}});
 weatherContours.set(id,cacheKey)
}
function syncWeatherContours(w){
 for(const id of weatherLayerIds){
  const data=activeWeather.get(id),added=weatherAdded.get(id);
  if(w.contours&&w.layers[id]&&data&&added)addWeatherContours(id,data,added.key);
  else removeWeatherContours(id)
 }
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
 if($('ecmwfContours'))$('ecmwfContours').checked=!!w.contours;
 for(const id of weatherLayerIds){const input=$(id);if(input)input.checked=!!w.layers[id]}
 if(key!==weatherPrefKey){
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
   if(cached){ensureWeatherLayer(id,cached,desiredKey);syncWeatherContours(w);syncWindOverlay();continue}
  }
  const pendingKey=w.run||'latest';
  if(weatherPending.get(id)===pendingKey)continue;
  weatherPending.set(id,pendingKey);weatherError='';showWeatherLoading();
  const model=WEATHER_MODELS[w.model],step=w.step,runStamp=desiredStamp||null;
  (async()=>{
   try{
    const data=await loadWeatherData(w.model,model,step,id,signal,runStamp);
    const stamp=data.run.stamp,dataKey=key+'|'+stamp,cacheKey=dataKey+'|'+id;
    weatherLayerCache.set(cacheKey,data);pruneCache(weatherLayerCache,6);
    if(epoch!==weatherEpoch||weatherPrefKey!==key||!ensureWeatherPrefs().layers[id])return;
    const ww=ensureWeatherPrefs(),want=ww.run||latestHistoryStamp(ww.model);
    if(want&&stamp!==want)return;
    ensureWeatherLayer(id,data,dataKey);syncWeatherContours(ww);syncWindOverlay()
   }catch(error){
    if(error.name==='AbortError')return;
    console.warn('ECMWF',error);
    if(epoch===weatherEpoch){weatherError=error.message||String(error);notify('ECMWF Open Data · '+weatherError,'weather-load')}
   }finally{
    if(weatherPending.get(id)===pendingKey)weatherPending.delete(id);
    if(epoch===weatherEpoch){
     if(weatherPending.size)showWeatherLoading();
     else if(!weatherError)notify('ECMWF Open Data · слой загружен','weather-load');
     refreshWeatherStatus();updateTimeline();updateWeatherTip()
    }
   }
  })()
 }
 syncWeatherContours(w);syncWindOverlay();refreshWeatherStatus();updateTimeline();updateWeatherTip()
}
for(const id of weatherLayerIds){
 const input=$(id);if(!input)continue;
 input.onchange=()=>{
  const w=ensureWeatherPrefs();
  if(input.checked&&id.startsWith('wind'))for(const other of weatherLayerIds)if(other.startsWith('wind')&&other!==id)w.layers[other]=false;
  w.layers[id]=input.checked;weatherError='';applyLayers()
 }
}
const contourInput=$('ecmwfContours');
if(contourInput)contourInput.onchange=()=>{const w=ensureWeatherPrefs();w.contours=contourInput.checked;weatherError='';applyLayers()};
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
