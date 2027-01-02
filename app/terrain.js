const demProviders=[
 {name:'Mapzen',tileSize:256,maxzoom:12,url:'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',attribution:'<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen Terrain Tiles и поставщики</a>'},
 {name:'Mapterhorn',tileSize:512,maxzoom:12,url:'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',attribution:'<a href="https://mapterhorn.com/attribution">Mapterhorn DEM и поставщики</a>'},
 {name:'Copernicus GLO-30',tileSize:256,maxzoom:12,url:'https://api.imagery.hotosm.org/raster/collections/cop-dem-glo-30/tiles/WebMercatorQuad/{z}/{x}/{y}.png?assets=data&algorithm=terrarium',attribution:'<a href="https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM">Рельеф © Copernicus DEM GLO-30 (DLR/Airbus, ESA)</a>'}
];
let demIndex=0,terrainActive=false,demReady=false,demFailed=false,lightActive=false;
function terrainStartZoom(){return 6-Math.log2(2.25*Number(options.terrainRange))}
let minTerrainZoom=terrainStartZoom();
let customDem=null,customRevision=0;
function activeDem(){return customDem||demProviders[demIndex]}
function selectCustomDem(record){
 if((customDem?.id??null)===(record?.id??null))return;
 clearTimeout(terrainErrorTimer);clearTimeout(terrainRetryTimer);terrainRetryTimer=0;
 if(terrainActive){
  removeSunlight();map.terrain?.geoVisibility?.clear();map.setTerrain(null);
  if(map.getSource('heightmap'))map.removeSource('heightmap');
 }
 cursorRequest?.abort();cancelAllDemPending();
 customDem=record?{...record,name:record.title}:null;
 customRevision++;demSampleRevision++;terrainActive=false;demReady=false;demFailed=false;
 updateTerrain();
}
function terrainRGBToTerrarium(bytes){
 for(let i=0;i<bytes.length;i+=4){
  const rgb=bytes[i]*65536+bytes[i+1]*256+bytes[i+2];
  const code=Math.min(16777215,Math.round((22768+rgb/10)*256));
  bytes[i]=code>>16;bytes[i+1]=(code>>8)&255;bytes[i+2]=code&255;
 }
}
function terrainAttribution(){
 if(customDem)return customDem.attribution;
 return activeDem().attribution+' · <a href="https://emodnet.ec.europa.eu/en/bathymetry">EMODnet Bathymetry Consortium · DTM 2024</a> · CC BY 4.0'
}
// The cursor, terrain and camera share signed Terrarium heights.
const demSamples=new Map(),demPending=new Map(),demQueue=[];
const DEM_MAX_ACTIVE=4,DEM_PRIORITY_RANK={high:0,auto:1,low:2};
let demSampleRevision=0,sampleBytes=0,cursorRequest,activeDemTiles=0,demJobSeq=0;
function demSourceKey(){return customDem?'custom'+customRevision:demIndex}
function demKey(z,x,y){return [demSourceKey(),z,x,y].join('/')}
function terrainPriority(z,x,y){
 const c=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()),n=2**z;
 const dx=Math.abs(c.x*n-x-.5),dy=Math.abs(c.y*n-y-.5);
 const distance=Math.max(Math.min(dx,n-dx),dy);
 if(distance<=1.5)return 'high';
 if(distance>4||terrainBehindRidge(z,x,y))return 'low';
 return 'auto'
}
// A coarse, software Hi-Z for scheduling only. Rasterize the loaded globe
// at low resolution instead of reading back the GPU depth buffer. Estimates
// can delay a download but never remove geometry or cancel a request.
let terrainDepth=null,depthTimer=0;
function depthPoint(m,x,y){
 const lon=x*360-180,lat=marineLat(y),a=lon*Math.PI/180,b=lat*Math.PI/180;
 const height=map.terrain.getElevationForLngLatZoom(new maplibregl.LngLat(lon,lat),map.transform.tileZoom);
 const r=1+height/6371008.8,c=r*Math.cos(b);
 const X=c*Math.sin(a),Y=r*Math.sin(b),Z=c*Math.cos(a);
 const component=i=>m[i]*X+m[4+i]*Y+m[8+i]*Z+m[12+i];
 const w=component(3);
 return w>8?[32*(1+component(0)/w),32*(1+component(1)/w),w]:null
}
function depthTriangle(buffer,a,b,c){
 if(!a||!b||!c)return;
 const [x,y]=a,dx=b[0]-x,dy=b[1]-y,ex=c[0]-x,ey=c[1]-y,det=dx*ey-dy*ex;
 if(Math.abs(det)<.001)return;
 const left=Math.max(0,Math.floor(Math.min(x,b[0],c[0]))),right=Math.min(64,Math.max(x,b[0],c[0]));
 const top=Math.max(0,Math.floor(Math.min(y,b[1],c[1]))),bottom=Math.min(64,Math.max(y,b[1],c[1]));
 for(let j=top;j<bottom;j++)for(let i=left;i<right;i++){
  const u=((i+.5-x)*ey-(j+.5-y)*ex)/det,v=((j+.5-y)*dx-(i+.5-x)*dy)/det;
  if(u>=0&&v>=0&&u+v<=1){
   const depth=1/((1-u-v)/a[2]+u/b[2]+v/c[2]);
   buffer[j*64+i]=Math.min(buffer[j*64+i],depth)
  }
 }
}
function terrainDepthPyramid(){
 const m=map.transform.currentTransform?._globeViewProjMatrixNoCorrection;
 if(!m||!map.terrain)return null;
 const buffer=new Float32Array(4096).fill(Infinity),levels=[buffer];
 for(const {tileID} of map.terrain.tileManager.getRenderableTiles().slice(0,64)){
  if(!map.terrain.tileManager.getSourceTile(tileID,true)?.dem)continue;
  const {z,x,y}=tileID.canonical,n=2**z,points=[];
  for(let j=0;j<=4;j++)for(let i=0;i<=4;i++){
   const k=points.length;
   points.push(depthPoint(m,(x+i/4)/n,(y+j/4)/n));
   if(!i||!j)continue;
   depthTriangle(buffer,points[k-6],points[k-5],points[k]);
   depthTriangle(buffer,points[k-6],points[k],points[k-1])
  }
 }
 for(let w=32;w>=1;w>>=1){
  const prev=levels.at(-1),next=new Float32Array(w*w);
  for(let j=0;j<w;j++)for(let i=0;i<w;i++){
   const k=j*4*w+i*2;
   next[j*w+i]=Math.max(prev[k],prev[k+1],prev[k+2*w],prev[k+2*w+1])
  }
  levels.push(next)
 }
 return levels
}
function terrainBehindRidge(z,x,y){
 const m=map.transform.currentTransform?._globeViewProjMatrixNoCorrection;
 if(!terrainDepth||!m||!map.terrain)return false;
 const n=2**z,p=depthPoint(m,(x+.5)/n,(y+.5)/n);
 if(!p||p[0]<0||p[1]<0||p[0]>=64||p[1]>=64)return false;
 const scale=Math.min(6,Math.max(0,Math.floor(Math.log2(64*map.transform.worldSize/(n*map.transform.width)))));
 const depth=terrainDepth[scale][(p[1]>>scale)*(64>>scale)+(p[0]>>scale)];
 return depth*1.05<p[2]
}
map.on('move',()=>{terrainDepth=null});
map.on('terrain',()=>{terrainDepth=null});
map.on('sourcedata',e=>{
 if(e.sourceId!=='heightmap'||depthTimer||map.getPitch()<35)return;
 depthTimer=setTimeout(()=>{
  depthTimer=0;
  if(map.isMoving()||map.getPitch()<35||!map.terrain)return;
  terrainDepth=terrainDepthPyramid();
  for(const job of demQueue){
   if(job.priority!=='auto'||!terrainBehindRidge(job.z,job.x,job.y))continue;
   perfInc('dem','auto',-1);job.priority='low';perfInc('dem','low')
  }
 },250)
});
function demPriority(p){return p==='high'||p==='low'?p:'auto'}
function demRank(p){return DEM_PRIORITY_RANK[demPriority(p)]}
function bestDemQueueIndex(){
 let best=0,bestRank=demRank(demQueue[0].priority);
 for(let i=1;i<demQueue.length;i++){
  const r=demRank(demQueue[i].priority);
  if(r<bestRank||(r===bestRank&&demQueue[i].seq<demQueue[best].seq)){best=i;bestRank=r}
 }
 return best
}
function cancelDemJob(job){
 if(!job.queued)return;
 job.queued=false;
 const i=demQueue.indexOf(job);
 if(i>=0){demQueue.splice(i,1);perfInc('dem',job.priority,-1)}
 job.cancelQueued?.()
}
function drainDem(){
 while(activeDemTiles<DEM_MAX_ACTIVE&&demQueue.length){
  const i=bestDemQueueIndex(),job=demQueue[i];
  if(demRank(job.priority)>1&&activeDemTiles>=2)return;
  demQueue.splice(i,1);perfInc('dem',job.priority,-1);job.queued=false;
  job.start()
 }
}
function cancelAllDemPending(){
 for(const job of [...demPending.values()]){
  if(job.queued)cancelDemJob(job);
  if(!job.controller.signal.aborted)job.controller.abort()
 }
}
function queueDemFetch(job,url){
 return new Promise((resolve,reject)=>{
  const signal=job.controller.signal;
  if(signal.aborted){reject(signal.reason||new DOMException('Aborted','AbortError'));return}
  job.cancelQueued=()=>reject(signal.reason||new DOMException('Aborted','AbortError'));
  job.start=()=>{
   job.started=true;activeDemTiles++;perfInc('dem','requests');perfMax('dem','maxActive',activeDemTiles);
   const started=performance.now();
   (job.provider?CustomLayers.requestData(job.provider,url,signal):fetch(url,{signal,priority:job.priority})).then(res=>{
    if(!res.ok)throw Error('DEM HTTP '+res.status);
    job.until=tileExpiry(res,90);
    // Mapzen's static AWS tiles often provide only Last-Modified. Use a
    // conservative heuristic lifetime, never overriding explicit directives.
    if(!job.until&&res.status===200&&url.startsWith('https://s3.amazonaws.com/elevation-tiles-prod/')&&
       !res.headers.has('cache-control')&&!res.headers.has('expires')){
     const age=Date.now()-Date.parse(res.headers.get('last-modified'));
     if(age>0)job.until=Date.now()+Math.min(86400000,age*.1)
    }
    job.reusable=!!job.until||!res.headers.get('cache-control');
    return res.blob()
   }).then(blob=>{
    perfInc('dem','fetchCount');perfInc('dem','fetchMs',performance.now()-started);
    if(typeof recordNetworkSample==='function')recordNetworkSample('dem',performance.now()-started);
    resolve(blob)
   },reject).finally(()=>{activeDemTiles--;drainDem()})
  };
  job.queued=true;demQueue.push(job);perfInc('dem',job.priority);drainDem()
 })
}
// Mapzen has false peaks in Icy Bay. Blend the local Copernicus GLO-90
// grid at its perimeter, preserving measured depths below the waterline.
let icyBayGrid;
async function correctIcyBay(img,z,x,y){
 const n=2**z;
 if(z<7||x/n>=39/360||(+x+1)/n<=38/360)return;
 const latitude=row=>Math.atan(Math.sinh(Math.PI*(1-2*row/n)))*180/Math.PI;
 if(latitude(+y)<59.8||latitude(+y+1)>60.3)return;
 icyBayGrid??=fetch('data/icy-bay.bin').then(async res=>{
  const buf=await res.arrayBuffer();
  if(!res.ok||buf.byteLength!==800*601*2)throw Error('Icy Bay grid');
  return new Int16Array(buf)
 }).catch(()=>null);
 const grid=await icyBayGrid;
 if(!grid)return;
 const {data:d,width:w,height:h}=img;
 for(let j=0;j<h;j++){
  const v=(60.3-latitude(+y+(j+.5)/h))*1200,b=Math.floor(v),fy=v-b;
  if(b<0||b>=600)continue;
  for(let i=0;i<w;i++){
   const u=(((+x+(i+.5)/w)/n)*360-38)*800,a=Math.floor(u),fx=u-a;
   if(a<0||a>=799)continue;
   const k=b*800+a,o=(j*w+i)*4;
   const top=grid[k]*(1-fx)+grid[k+1]*fx,bot=grid[k+800]*(1-fx)+grid[k+801]*fx;
   const ref=Math.max(0,top*(1-fy)+bot*fy);
   const raw=d[o]*256+d[o+1]+d[o+2]/256-32768;
   if(ref===0&&raw<0)continue;
   const blend=Math.min(1,u/20,(799-u)/20,v/30,(600-v)/30);
   const value=Math.round((32768+raw+(ref-raw)*blend)*256);
   d[o]=value>>16;d[o+1]=(value>>8)&255;d[o+2]=value&255
  }
 }
}
function trimDemSamples(){
 while(sampleBytes>nearbyTiles.demBytes()&&demSamples.size){
  const first=demSamples.keys().next().value;
  sampleBytes-=demSamples.get(first).data.byteLength;demSamples.delete(first)
 }
}
// WCS returns signed mean depth in metres. Its grid is geographic, north
// first, and the server snaps requested corners to its native pixel grid.
function marineLat(y){return Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI}
function marineRequest(z,x,y){
 const n=2**z;
 const w=Math.max(-70.5,x/n*360-180),e=Math.min(43,(x+1)/n*360-180);
 const b=Math.max(11,marineLat((y+1)/n)),t=marineLat(y/n);
 if(e-w<.001||t-b<.001)return null;
 const size=d=>Math.max(2,Math.min(256,Math.ceil(d*960)));
 return 'https://ows.emodnet-bathymetry.eu/wcs?service=WCS&version=2.0.1&request=GetCoverage&coverageId=emodnet__mean'+
  '&subset=Long('+w.toFixed(7)+','+e.toFixed(7)+')&subset=Lat('+b.toFixed(7)+','+t.toFixed(7)+')'+
  '&scaleSize=i('+size(e-w)+'),j('+size(t-b)+')&format=text/plain'
}
function parseMarineGrid(text){
 const parts=text.split(/Band 0:\s*/);
 const bounds=parts[0].match(/GeneralBounds\[\(([-.\deE+]+),\s*([-.\deE+]+)\),\s*\(([-.\deE+]+),\s*([-.\deE+]+)\)\]/);
 if(!bounds||parts.length!==2)throw Error('EMODnet WCS');
 const [w,b,e,t]=bounds.slice(1).map(Number);
 const rows=parts[1].trim().split(/\r?\n/),h=rows.length;
 const width=rows[0].trim().split(/\s+/).length;
 if(h>260||width>260||!(w<e&&b<t&&w>=-71&&e<=44&&b>=10&&t<=90))throw Error('EMODnet bounds');
 const data=new Float32Array(h*width);
 for(let j=0;j<h;j++){
  const row=rows[j].trim().split(/\s+/);
  if(row.length!==width)throw Error('EMODnet row');
  for(let i=0;i<width;i++)data[j*width+i]=Number(row[i])
 }
 return {w,b,e,t,width,h,data}
}
function mergeMarine(img,z,x,y,grid){
 const {w,b,e,t,width,h,data}=grid,n=2**z,d=img.data;
 let changed=0;
 for(let j=0;j<img.height;j++){
  const lat=marineLat((y+(j+.5)/img.height)/n);
  if(lat<b-.00053||lat>t+.00053)continue;
  const v=Math.max(0,Math.min(h-1,(t-lat)*h/(t-b)-.5)),r=Math.floor(v),fy=v-r;
  for(let i=0;i<img.width;i++){
   const k=4*(j*img.width+i);
   if(d[k]>128||d[k]===128&&(d[k+1]||d[k+2]))continue;
   const lon=(x+(i+.5)/img.width)/n*360-180;
   if(lon<w-.00053||lon>e+.00053)continue;
   const u=Math.max(0,Math.min(width-1,(lon-w)*width/(e-w)-.5)),c=Math.floor(u),fx=u-c;
   const a=r*width+c,l=Math.min(r+1,h-1)*width+c,dx=Number(c+1<width);
   const north=data[a]*(1-fx)+data[a+dx]*fx,south=data[l]*(1-fx)+data[l+dx]*fx;
   let depth=north*(1-fy)+south*fy;
   if(!Number.isFinite(depth))depth=data[Math.round(v)*width+Math.round(u)];
   if(!(depth<0&&depth>=-11500))continue;
   const code=Math.round((32768+depth)*256);
   d[k]=code>>16;d[k+1]=(code>>8)&255;d[k+2]=code&255;changed++
  }
 }
 return changed
}
const marineQueue=[];
let marineActive=0;
function drainMarine(){
 while(marineActive<4&&marineQueue.length){
  const task=marineQueue.shift();
  if(task.signal.aborted){task.resolve(false);continue}
  marineActive++;
  task.run().then(task.resolve,()=>task.resolve(false)).finally(()=>{marineActive--;drainMarine()})
 }
}
function marineDepth(img,z,x,y,job){
 const url=marineRequest(z,x,y);
 if(!url)return true;
 const d=img.data;
 let k=0;
 while(k<d.length&&(d[k]>128||d[k]===128&&(d[k+1]||d[k+2])))k+=4;
 if(k===d.length)return true;
 const signal=job.controller.signal;
 return new Promise(resolve=>{
  marineQueue.push({signal,resolve,job,async run(){
   const res=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(6000)]),priority:job.priority,credentials:'omit'});
   if(!res.ok||Number(res.headers.get('content-length'))>2000000)return false;
   const reader=res.body.getReader(),decoder=new TextDecoder();
   let text='',bytes=0;
   for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    if((bytes+=value.length)>2000000){await reader.cancel();return false}
    text+=decoder.decode(value,{stream:true})
   }
   const grid=parseMarineGrid(text+decoder.decode());
   img.marineSamples=mergeMarine(img,z,x,y,grid);
   return true
  }});
  marineQueue.sort((a,b)=>demRank(a.job.priority)-demRank(b.job.priority));drainMarine()
 })
}
async function fetchDemTile(z,x,y,signal,priority='auto'){
 if(customDem&&(+z<customDem.minzoom||+z>customDem.maxzoom))throw Error('Масштаб вне диапазона источника высот.');
 const key=demKey(z,x,y);
 const cached=demSamples.get(key);
 if(cached&&bufferExpiry.get(cached)<=Date.now()){
  demSamples.delete(key);sampleBytes-=cached.data.byteLength
 }else if(cached){demSamples.delete(key);demSamples.set(key,cached);perfInc('dem','hits');perfInc('cache','demHits');perfInc('cache','localBytes',cached.data.byteLength);return cached}
 if(signal.aborted)throw signal.reason||new DOMException('Aborted','AbortError');
 perfInc('dem','misses');perfInc('cache','demMisses');
 const p=demPriority(priority);
 let job=demPending.get(key);
 if(!job){
  const provider=customDem;
  const url=provider?CustomLayers.address(provider,+z,+x,+y):activeDem().url.replace('{z}',z).replace('{x}',x).replace('{y}',y);
  job={provider,z:+z,x:+x,y:+y,controller:new AbortController(),users:0,priority:p,seq:++demJobSeq,queued:false,started:false};
  job.data=(async()=>{
   const diskKey='dem:'+key,epoch=cacheEpoch;
   const stored=provider?null:await cacheGet(diskKey);
   job.controller.signal.throwIfAborted();
   let blob=stored?new Blob([stored]):await queueDemFetch(job,url);
   job.controller.signal.throwIfAborted();
   const decodeStart=performance.now();
   let bmp;
   try{bmp=await createImageBitmap(blob)}catch(error){
    if(!stored)throw error;
    expireTile(diskKey);
    blob=await queueDemFetch(job,url);
    bmp=await createImageBitmap(blob)
   }
   if(job.controller.signal.aborted){bmp.close();job.controller.signal.throwIfAborted()}
   const cv=new OffscreenCanvas(bmp.width,bmp.height),ctx=cv.getContext('2d',{willReadFrequently:true});
   ctx.drawImage(bmp,0,0);bmp.close();
   const img=ctx.getImageData(0,0,cv.width,cv.height);
   if(provider?.format==='mapbox')terrainRGBToTerrarium(img.data);
   if(!provider)await correctIcyBay(img,z,x,y);
   perfStats.dem.decodeMs+=performance.now()-decodeStart;perfInc('dem','decodeCount');
   const marineOK=!!provider||await marineDepth(img,+z,+x,+y,job);
   job.controller.signal.throwIfAborted();
   if(!marineOK)img.marineFallback=true;
   if(epoch!==cacheEpoch||job.reusable===false)return img;
   const until=job.until||bufferExpiry.get(stored)||cacheIndex.get(diskKey)?.until;
   if(until||!marineOK)bufferExpiry.set(img,marineOK?until:Date.now()+60000);
   if(!provider&&job.until)blob.arrayBuffer().then(buf=>{
    if(epoch===cacheEpoch)cachePut(diskKey,buf,job.until)
   }).catch(()=>{});
   demSamples.set(key,img);demSampleRevision++;sampleBytes+=img.data.byteLength;
   trimDemSamples();
   return img
  })().finally(()=>{
   if(job.queued)cancelDemJob(job);
   if(demPending.get(key)===job)demPending.delete(key)
  });
  demPending.set(key,job)
 }
 job.users++;
 if(demRank(p)<demRank(job.priority)){
  const old=job.priority;job.priority=p;
  if(job.queued){perfInc('dem',old,-1);perfInc('dem',p);drainDem()}
 }
 let released=false;
 const release=()=>{
  if(released)return;released=true;
  if(!--job.users&&demPending.get(key)===job){
   demPending.delete(key);perfInc('dem','aborted');cancelDemJob(job);job.controller.abort()
  }
 };
 signal.addEventListener('abort',release,{once:true});
 const abortReason=()=>signal.reason||new DOMException('Aborted','AbortError');
 try{
  return await new Promise((resolve,reject)=>{
   let settled=false;
   const onAbort=()=>{
    if(settled)return;settled=true;
    reject(abortReason())
   };
   signal.addEventListener('abort',onAbort,{once:true});
   job.data.then(value=>{
    if(settled)return;settled=true;
    signal.removeEventListener('abort',onAbort);resolve(value)
   },err=>{
    if(settled)return;settled=true;
    signal.removeEventListener('abort',onAbort);reject(err)
   });
   if(signal.aborted)onAbort()
  })
 }finally{
  signal.removeEventListener('abort',release);
  if(!signal.aborted)release()
 }

}
function demPointLocation(p){
 const pos=maplibregl.MercatorCoordinate.fromLngLat(p);
 if(pos.y<0||pos.y>=1)return null;
 const preferred=Math.min(8,Math.max(4,Math.floor(map.getZoom())));
 const z=customDem?Math.max(customDem.minzoom,Math.min(customDem.maxzoom,preferred)):preferred;
 const x=level=>Math.floor(pos.x*2**level)%2**level,y=level=>Math.floor(pos.y*2**level);
 return {pos,z,x:x(z),y:y(z),at:level=>[x(level),y(level)]}
}
function demSampleHeight(img,level,pos){
 const size=2**level*img.width;
 const i=4*((Math.floor(pos.y*size)%img.height)*img.width+Math.floor(pos.x*size)%img.width);
 const d=img.data;
 return d[i]*256+d[i+1]+d[i+2]/256-32768
}
function cachedPointHeight(p){
 const loc=demPointLocation(p);
 if(!loc)return {loc:null,h:null};
 for(let level=activeDem().maxzoom;level>=loc.z;level--){
  const [x,y]=loc.at(level),img=demSamples.get(demKey(level,x,y));
  if(img)return {loc,h:demSampleHeight(img,level,loc.pos)}
 }
 return {loc,h:null}
}
async function fetchPointHeight(loc,signal){
 const img=await fetchDemTile(loc.z,loc.x,loc.y,signal,'high');
 return demSampleHeight(img,loc.z,loc.pos)
}
function sampleCursorHeight(p,serial){
 const {loc,h}=cachedPointHeight(p);
 if(!loc)return false;
 const show=value=>{
  if(serial!==cursorSerial)return;
  $('elevation').textContent='высота '+Math.round(value).toLocaleString('ru-RU')+' м'
 };
 if(h!==null){show(h);return true}
 cursorTimer=setTimeout(async()=>{
  if(serial!==cursorSerial)return;
  cursorRequest?.abort();cursorRequest=new AbortController();
  try{show(await fetchPointHeight(loc,cursorRequest.signal))}catch{}
 },180);
 return false
}
maplibregl.addProtocol('dem',async({url},controller)=>{
 const m=url.match(/^dem:\/\/(\d+)\/(\d+)\/(\d+)$/);
 if(!m)throw Error('Некорректный DEM-тайл');
 const raw=await fetchDemTile(m[1],m[2],m[3],controller.signal,terrainPriority(+m[1],+m[2],+m[3]));
 controller.signal.throwIfAborted();
 const cv=new OffscreenCanvas(raw.width,raw.height);
 cv.getContext('2d').putImageData(raw,0,0);
 return {data:cv.transferToImageBitmap()}
});
function removeSunlight(){
 if(map.getLayer('sunlight'))map.removeLayer('sunlight');
 lightActive=false
}
let terrainErrorTimer=0,terrainRetryTimer=0,terrainRetryStep=0;
function handleTerrainError(e){
 if(e.sourceId!=='heightmap')return false;
 if(!map.style?._loaded||e.error?.name==='AbortError'||!terrainActive||demFailed)return true;
 demFailed=true;
 if(!customDem&&demIndex+1<demProviders.length){
  if(typeof logIssue==='function')logIssue('terrain','DEM '+activeDem().name+': '+(e.error?.message||'ошибка загрузки тайлов'),e.error||null,{sourceId:'heightmap',provider:activeDem().name,demIndex,next:demProviders[demIndex+1].name});
  terrainErrorTimer=setTimeout(()=>switchDem(),0);
  return true
 }
 terrainErrorTimer=setTimeout(()=>{
  if(!terrainActive||!map.style?._loaded)return;
  clearTimeout(terrainRetryTimer);
  removeSunlight();
  map.terrain?.geoVisibility?.clear();map.setTerrain(null);
  if(map.getSource('heightmap'))map.removeSource('heightmap');
  terrainActive=false;demReady=false;
  const delay=[5000,15000,30000][Math.min(terrainRetryStep++,2)];
  const message='DEM · Тайлы высот недоступны. Автоматический повтор через '+delay/1000+' с.';
  setSceneStatus('terrain',message);
  if(typeof logIssue==='function')logIssue('terrain',message,e.error||null,{sourceId:'heightmap',provider:activeDem().name,demIndex,retry:delay/1000});
  notify(message,'dem');
  terrainRetryTimer=setTimeout(()=>{
   terrainRetryTimer=0;
   if(!preferences.terrain)return;
   demIndex=0;demFailed=false;
   updateTerrain()
  },delay)
 },0);
 return true
}
function addTerrainSource(){
 const d=activeDem();
 map.addSource('heightmap',{type:'raster-dem',encoding:'terrarium',minzoom:d.minzoom??0,tileSize:d.tileSize,maxzoom:d.maxzoom,tiles:['dem://{z}/{x}/{y}'],attribution:terrainAttribution()});
 configureTerrain()
}
function restoreTerrain(){
 if(terrainActive){
  demReady=false;demFailed=false;
  configureTerrain()
 }
 lightActive=!!map.getLayer('sunlight');
 setTerrainLightVisible(true)
}
function makeRttSelector(){
 let previous=new Set();
 return (renderer,layers)=>{
  const source=layers.includes('hd')?'hd':layers.includes('satellite')?'satellite':null;
  const total=renderer._renderableTiles.length;
  if(!source&&renderer._renderableLayerIds.some(id=>id==='hd'||id==='satellite'))return;
  if(!source||map.getZoom()<11||total>32||options.graphicsQuality==='low'){
   previous.clear();return
  }
  if(activeTiles>2&&!previous.size)return;
  const coords=renderer._coordsAscending[source];
  const candidates=[];
  for(const {tileID} of renderer._renderableTiles){
   const {z}=tileID.canonical;
   const images=coords?.[tileID.key];
   if(!images?.some(id=>id.canonical.z>=z+2))continue;
   const {span,area}=screenFootprint(tileID.canonical);
   if(span<512||!area)continue;
   const pressure=images.some(id=>id.canonical.z>=z+3)?2:1;
   // Long projected edges near the eye must not dominate screen area.
   const score=area*pressure*Math.min(1.5,span/512)*(previous.has(tileID.key)?1.15:1);
   candidates.push({key:tileID.key,score})
  }
  candidates.sort((a,b)=>b.score-a.score);
  // Avoid pushing a previously cacheable view over the batch boundary.
  const count=3;
  // During a gesture reuse resident slots. Grow by at most one per frame
  // as imagery arrives, then finish the selection on the last loaded frame.
  const moving=map.isMoving()&&graphicsPreset().ringMotion;
  const allowance=moving?0:activeTiles>0?1:count;
  let additions=0;
  const chosen=new Set();
  for(const candidate of candidates){
   if(chosen.size===count)break;
   if(!previous.has(candidate.key)&&++additions>allowance)continue;
   chosen.add(candidate.key)
  }
  previous=chosen;
  return previous
 }
}
function configureTerrain(){
 // The pinned MapLibre patch reads this before constructing the RTT pool.
 map.getSource('heightmap').geoLoomRttSize=terrainTextureSize();
 map.getSource('heightmap').calculateTileZoom=(zoom,distance,height,centerDistance)=>{
  return detailLod(zoom,distance,height,centerDistance)
 };
 // MapLibre sets elevation to the first DEM sample (usually zero on
 // startup) even with centerClampedToGround disabled.
 const reference=map.transform.elevation;
 map.setTerrain({source:'heightmap',exaggeration:customDem?.heightScale??1});
 map.transform.setElevation(reference);
 // Limit the terrain grid subdivisions per edge according to graphics quality.
 const terrain=map.terrain;
 terrain.geoSelectRtt=makeRttSelector();
 terrain.meshSize=graphicsPreset().terrainMesh;
 terrain.geoGrid=id=>terrainGrid(terrain,id);
 terrain.geoVisibility=terrainVisibility(terrain)
}
// Query the existing depth pass. Never wait for GPU results. Reuse a
// negative result only for the same view, ordered occluders and DEMs.
function terrainVisibility(terrain){
 const painter=terrain.painter,gl=painter.context.gl;
 if(!gl.createQuery||gl.getContextAttributes()?.antialias)return null;
 const target=gl.ANY_SAMPLES_PASSED_CONSERVATIVE;
 let batch=null;
 const stats={tested:0,skipped:0};
 function clear(){
  if(!batch)return;
  for(const q of batch.queries.values())gl.deleteQuery(q);
  batch=null
 }
 function signature(tiles){
  const tr=painter.transform;
  if(map.terrain!==terrain||map.isMoving()||devicePixelRatio!==1||tr.pitch<35||
     tiles.length<2||tiles.length>160||gl.isContextLost())return null;
  const {lng,lat}=tr.center;
  return [lng,lat,tr.zoom,tr.pitch,tr.bearing,tr.roll,tr.elevation,tr.minElevationForCurrentTile,tr.fov,tr.centerOffset.x,tr.centerOffset.y,
   painter.width,painter.height,terrain.meshSize,terrain.exaggeration,terrain._geoLoomBvRev,
   demSampleRevision,...tiles.map(tile=>tile.tileID.key)].join('/')
 }
 return {stats,clear,
  probe(tiles){
   const key=signature(tiles);
   if(key&&key===batch?.key)return null;
   clear();
   if(!key||gl.getQuery(target,gl.CURRENT_QUERY))return null;
   batch={key,queries:new Map(),hidden:new Set()};
   let active=false;
   return {
    begin(id){
     const q=gl.createQuery();
     if(!q)return;
     batch.queries.set(id,q);gl.beginQuery(target,q);active=true;stats.tested++
    },
    end(){if(active){gl.endQuery(target);active=false}}
   }
  },
  hidden(tiles){
   if(!batch)return null;
   if(signature(tiles)!==batch.key){clear();return null}
   for(const [id,q] of batch.queries){
    if(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))break;
    if(gl.getQueryParameter(q,gl.QUERY_RESULT)===false)batch.hidden.add(id);
    gl.deleteQuery(q);batch.queries.delete(id)
   }
   stats.skipped+=batch.hidden.size;
   return batch.hidden
  }
 }
}
// Bound projected height error by the entire DEM range plus globe sagitta.
// Never simplify missing data, polar caps, or the user's export mesh.
function terrainGrid(terrain,id){
 const full=terrain.meshSize,{x,y,z}=id.canonical,n=2**z;
 if(full>48||z<5||y===0||y===n-1)return full;
 const dem=terrain.tileManager.getSourceTile(id,true)?.dem;
 if(!dem||!Number.isFinite(dem.max-dem.min))return full;
 const tr=map.transform,R=6371008.8;
 const width=2*Math.PI*R/n/Math.cosh(Math.PI*(1-2*(y+(y<n/2?1:0))/n));
 const size=Math.max(8,Math.ceil(full/2));
 const span=(dem.max-dem.min)*terrain.exaggeration+width*width/(4*R*size*size);
 const distance=cameraAltitude()-dem.max*terrain.exaggeration;
 return distance>0&&span*tr.cameraToCenterDistance*devicePixelRatio<.65*distance?size:full
}
function switchDem(){
 if(customDem||!map.style?._loaded||demIndex+1>=demProviders.length||!terrainActive)return;
 cancelAllDemPending();
 const from=activeDem().name;
 demIndex++;demReady=false;demFailed=false;
 if(typeof logEvent==='function')logEvent('warn','terrain','Переключение DEM: '+from+' → '+activeDem().name,{from,to:activeDem().name,demIndex});
 if(typeof clearContourCache==='function')clearContourCache();
 removeSunlight();
 map.terrain?.geoVisibility?.clear();map.setTerrain(null);
 if(map.getSource('heightmap'))map.removeSource('heightmap');
 addTerrainSource();syncTerrainLight();
 if(preferences.slope)syncSlope();
 setSceneStatus('terrain','Загрузка высот · '+activeDem().name+'…')
}
function setTerrainLightVisible(on){
 if(!map.style||!map.getLayer('sunlight'))return;
 const v=on?'visible':'none';
 if(map.getLayoutProperty('sunlight','visibility')!==v)map.setLayoutProperty('sunlight','visibility',v)
}
function syncTerrainLight(){
 const land=preferences.space!==false,shade=bottomShade();
 const lit=terrainActive&&(land||shade>0);
 lightActive=lit;
 if(!lit){removeSunlight();return}
 // The sunlight shader uses the accent alpha as the seabed strength.
 // Changing the paint also invalidates MapLibre's draped tile textures.
 const paint={
  'hillshade-shadow-color':land?'rgba(12,26,36,0.34)':'rgba(0,0,0,0)',
  'hillshade-highlight-color':land?'rgba(255,242,214,0.12)':'rgba(0,0,0,0)',
  'hillshade-accent-color':'rgba(0,0,0,'+shade/100+')'
 };
 if(!map.getLayer('sunlight')){
  map.addLayer({id:'sunlight',type:'hillshade',source:'heightmap',paint:{
   ...paint,'hillshade-exaggeration':.24,
   'hillshade-illumination-anchor':'viewport','hillshade-illumination-direction':315
  }},layerBefore('sunlight'))
 }else for(const [key,value] of Object.entries(paint)){
  if(map.getPaintProperty('sunlight',key)!==value)map.setPaintProperty('sunlight',key,value)
 }
 setTerrainLightVisible(true)
}
// Hillshade stays visible while tilting so relief detail does not disappear
// during a gesture.
map.on('webglcontextlost',()=>{
 clearTimeout(terrainErrorTimer);
 clearTimeout(terrainRetryTimer);terrainRetryTimer=0;
 cancelPanMotion();cursorRequest?.abort()
});
function updateTerrain(){
 if(diving&&(!preferences.terrain||map.getZoom()<minTerrainZoom))setDive(false);
 if(!map.style?._loaded)return;
 const active=!!preferences.terrain&&map.getZoom()>=minTerrainZoom;
 if(active!==terrainActive){
  cancelPanMotion();manualHeight=null;terrainActive=active;demReady=false;demFailed=false;
  if(active){
   clearTimeout(terrainRetryTimer);terrainRetryTimer=0;
   addTerrainSource()
  }else{
   clearTimeout(terrainRetryTimer);terrainRetryTimer=0;
   removeSunlight();
   map.terrain?.geoVisibility?.clear();map.setTerrain(null);
   map.transform.setElevation(0);
   if(map.getSource('heightmap'))map.removeSource('heightmap');
  }
 }
 if(!preferences.terrain){clearTimeout(terrainRetryTimer);terrainRetryTimer=0;terrainRetryStep=0}
 syncTerrainLight();
 setSceneStatus('terrain',!preferences.terrain?'':!active?'Загрузка DEM доступна при приближении':demReady?terrainCaption():'Загрузка высот…');
}
function terrainCaption(){
 let result='Рельеф · '+activeDem().name;
 const loc=demPointLocation(map.getCenter());
 if(!loc)return result;
 for(let z=activeDem().maxzoom;z>=4;z--){
  const [x,y]=loc.at(z),img=demSamples.get(demKey(z,x,y));
  if(!img)continue;
  if(img.marineFallback)return result+' · EMODnet недоступен, резервная модель';
  if(img.marineSamples)return result+' + EMODnet Bathymetry';
  break
 }
 return result
}
map.on('moveend',()=>{if(terrainActive&&demReady)setSceneStatus('terrain',terrainCaption())});
function syncTerrain(){
 const enabled=!!preferences.terrain;
 for(const el of document.querySelectorAll('[data-scene="terrain"]'))el.checked=enabled;
 setSceneStatus('terrain',undefined,!enabled);
 updateTerrain()
}
function toggleTerrain(enabled){
 if(typeof logEvent==='function')logEvent('info','terrain','3D-рельеф '+(enabled?'включён':'выключен'),{enabled});
 preferences.terrain=enabled;applyLayers();
 if(enabled){
  const z=map.getZoom();
  map.easeTo({pitch:Math.max(58,map.getPitch()),zoom:z<minTerrainZoom?8.5:z,duration:700})
 }else map.easeTo({pitch:0,duration:450})
}
map.on('zoomend',()=>{if(map.style?._loaded&&map.getLayer('land'))updateTerrain()});
map.on('sourcedata',e=>{
 if(e.sourceId==='heightmap'&&e.tile&&terrainActive){
  demFailed=false;terrainRetryStep=0;
  setSceneStatus('terrain',terrainCaption());
  if(!demReady){
   demReady=true;
   if(typeof logEvent==='function')logEvent('info','terrain','DEM готов: '+activeDem().name,{provider:activeDem().name,demIndex})
  }
 }
});
window.addEventListener('online',()=>{
 if(preferences.terrain&&!terrainActive){
  clearTimeout(terrainRetryTimer);terrainRetryTimer=0;
  demIndex=0;demFailed=false;
  updateTerrain()
 }
});
// MapLibre 5.15 estimates collisions in Mercator even for the globe. Its
// pitch/zoom correction runs before transformCameraUpdate and moves the eye.
const nativeCollision=map._elevateCameraIfInsideTerrain.bind(map);
map._elevateCameraIfInsideTerrain=t=>terrainActive?{}:nativeCollision(t);
const cameraMargin=70,diveMargin=5;
// Circumscribe the clearance disk. The outer probes extend slightly beyond
// 70 m so the chord midway between neighbours still touches a vertical wall.
const clearanceRays=Array.from({length:16},(_,i)=>{
 const a=i*Math.PI/8,r=cameraMargin/Math.cos(Math.PI/16);
 return [Math.sin(a)*r,Math.cos(a)*r]
});
let manualHeight=null,panElevation=null,panSettle=null;
const flight={last:null,time:0,speed:0,ground:null};
function cancelPanMotion(){
 panElevation=null;panSettle=null;flight.speed=0;flight.last=null
}
function eyePoint(tr){
 const [x,y,z]=tr.cameraPosition;
 return new maplibregl.LngLat(Math.atan2(x,z)*180/Math.PI,Math.atan2(y,Math.hypot(x,z))*180/Math.PI)
}
function nearbyPoint(ll,e,n){
 const a=n*180/(Math.PI*orbitEarthRadius);
 return new maplibregl.LngLat(ll.lng+e*180/(Math.PI*orbitEarthRadius*Math.max(.00001,Math.cos(ll.lat*Math.PI/180))),
  Math.max(-90,Math.min(90,ll.lat+a))).wrap()
}
// Only reuse samples at the same eye coordinates and DEM level. A new
// source tile can alter the sides of the footprint without changing its centre.
let footprint=null;
map.on('sourcedata',e=>{if(e.sourceId==='heightmap')footprint=null});
map.on('terrain',()=>{footprint=null});
function cameraFloor(tr,previous=null,dt=0){
 const ll=eyePoint(tr),height=(Math.hypot(...tr.cameraPosition)-1)*orbitEarthRadius;
 const sample=p=>terrainActive&&map.terrain?GeoScene.elevation(p.toArray()):0;
 const ground=sample(ll);
 const clearanceRadius=diving&&ground<0?diveMargin:cameraMargin;
 let safe=(ground??flight.ground??0)+clearanceRadius;
 // Test the footprint of the clearance sphere, including steep lateral faces.
 if(map.terrain&&height<12000){
  const last=footprint;
  if(last&&last.terrain===map.terrain&&last.zoom===map.transform.tileZoom&&last.ground===ground&&
     ground!==null&&Math.abs(ll.lat-last.lat)<1e-10&&Math.abs(ll.lng-last.lng)<1e-10){
   safe=last.safe
  }else{
   for(const [x,y] of clearanceRays){
    const e=x*clearanceRadius/cameraMargin,n=y*clearanceRadius/cameraMargin;
    const far=sample(nearbyPoint(ll,e,n));
    const mid=sample(nearbyPoint(ll,e/2,n/2));
    // Support of a ball against the sampled slope. A 45 degree plane
    // requires 70*sqrt(2) vertical clearance, not just 70 metres.
    if(far!==null){
     safe=Math.max(safe,far);
     if(ground!==null&&far>ground)safe=Math.max(safe,ground+Math.hypot(clearanceRadius,far-ground))
    }
    if(mid!==null)safe=Math.max(safe,mid+clearanceRadius*Math.sqrt(.75))
   }
   footprint={terrain:map.terrain,zoom:map.transform.tileZoom,lat:ll.lat,lng:ll.lng,ground,safe}
  }
 }
 safe=Math.max(safe,GeoScene.obstacleHeight(ll,clearanceRadius));
 let ahead=safe;
 if(previous&&dt>0&&map.terrain){
  const k=Math.PI*orbitEarthRadius/180;
  const e=((ll.lng-previous.lng+540)%360-180)*k*Math.cos(ll.lat*Math.PI/180),n=(ll.lat-previous.lat)*k;
  const d=Math.hypot(e,n);
  if(d>.01&&d<2000){
   const f=Math.min(450/d,.65/dt);
   for(const part of [.25,.5,1]){
    const p=nearbyPoint(ll,e*f*part,n*f*part),h=sample(p);
    if(h!==null)ahead=Math.max(ahead,h+clearanceRadius,GeoScene.obstacleHeight(p,clearanceRadius))
   }
  }
 }
 return {ll,height,safe,ahead,ground,clearance:tr.elevation+safe-height}
}
// Changing only the target elevation translates along the target normal.
// Rotate the target back by the angular error so the eye rises radially.
function verticalPose(t,height){
 const R=orbitEarthRadius,rad=Math.PI/180,r=R+height;
 const distance=2*Math.PI*R*Math.cos(t.center.lat*rad)*t.cameraToCenterDistance/t.worldSize;
 const side=distance*Math.sin(t.pitchInRadians),vertical=distance*Math.cos(t.pitchInRadians);
 const current=R*Math.hypot(...t.cameraPosition);
 const angle=Math.asin(side/r)-Math.asin(side/current);
 const a=t.center.lat*rad,b=t.bearingInRadians;
 const lat=Math.asin(Math.max(-1,Math.min(1,Math.sin(a)*Math.cos(angle)+Math.cos(a)*Math.sin(angle)*Math.cos(b))));
 const dl=Math.atan2(Math.sin(b)*Math.sin(angle)*Math.cos(a),Math.cos(angle)-Math.sin(a)*Math.sin(lat));
 const center=new maplibregl.LngLat(t.center.lng+dl/rad,lat/rad).wrap();
 const turn=2*Math.atan2(Math.sin(dl/2)*Math.sin((a+lat)/2),Math.cos(dl/2)*Math.cos((a-lat)/2));
 return {center,bearing:t.bearing+turn/rad,zoom:t.zoom+Math.log2(Math.cos(lat)/Math.cos(a)),
  elevation:Math.sqrt(r*r-side*side)-R-vertical}
}
let diving=false,surfacing=false;
function setDive(on){
 surfacing=diving&&!on&&cameraAltitude()<0;
 diving=on;footprint=null;manualHeight=null;cancelPanMotion();
 for(const button of document.querySelectorAll('[data-dive]')){
  button.textContent=on?'Всплыть':'Погрузиться';
  button.setAttribute('aria-pressed',String(on))
 }
 map.triggerRepaint()
}
document.addEventListener('click',e=>{
 if(e.target.closest?.('[data-scene-action="reset"]')&&diving)setDive(false);
 if(!e.target.closest?.('[data-dive]'))return;
 if(diving){setDive(false);return}
 const bottom=terrainActive?GeoScene.elevation(map.getCenter().toArray()):null;
 if(bottom===null||bottom>=-diveMargin){
  notify('Включите 3D-рельеф и наведите центр карты на участок глубже 5 м с загруженными высотами');return
 }
 setDive(true);
 // Keep local views at the chosen zoom. From an overview, approach
 // gradually until the remaining descent fits within the camera controller.
 const t=map.transform;
 const targetDistance=Math.max(900,Math.abs(bottom));
 const z=Math.log2(2*Math.PI*orbitEarthRadius*Math.cos(t.center.lat*Math.PI/180)*
  t.cameraToCenterDistance/(t.worldSize/2**t.zoom*targetDistance));
 const zoom=Math.min(map.getMaxZoom(),Math.max(t.zoom,z));
 if(zoom>t.zoom||t.pitch>0)map.easeTo({pitch:0,zoom,duration:Math.min(6000,600+700*(zoom-t.zoom))})
});
function diveTarget(floor){
 if(!diving||floor.ground===null||floor.ground>=0)return 0;
 // Enter even shallow water when the maximum zoom still leaves the eye above it.
 const offset=floor.height-map.transform.elevation;
 return Math.min(floor.ground,floor.ground/2-offset)
}
function globeElevation(t){
 const floor=cameraFloor(t);
 return Math.max(manualHeight??diveTarget(floor),floor.clearance)
}
map.on('dragstart',()=>{
 cancelPanMotion();panElevation=dragFrame?.elevation??map.transform.elevation;
});
map.on('moveend',()=>{if(!map.dragPan?.isActive?.())panElevation=null});
window.addEventListener('blur',cancelPanMotion);
// Check the eye's path, not just its destination. One wheel frame can
// traverse both sides of a ridge, especially with a buried orbit target.
function blockedWheelPath(from,to){
 if(Math.min(from.height,to.height)>12000)return false;
 const d=from.ll.distanceTo(to.ll);
 const steps=Math.min(96,Math.ceil(d/40));
 const dl=((to.ll.lng-from.ll.lng+540)%360)-180;
 for(let i=1;i<steps;i++){
  const u=i/steps;
  const p=new maplibregl.LngLat(from.ll.lng+dl*u,from.ll.lat+(to.ll.lat-from.ll.lat)*u).wrap();
  const ground=GeoScene.elevation(p.toArray());
  const h=from.height+(to.height-from.height)*u;
  if(ground===null){
   if(to.height<from.height&&h<(from.ground??flight.ground??0)+2*cameraMargin)return true;
   continue
  }
  const margin=diving&&ground<0?diveMargin:cameraMargin;
  if(h<ground+margin-.01)return true
 }
 return false
}
map.transformCameraUpdate=t=>{
 if(look||orbit&&!orbit.plane)return {elevation:t.elevation};
 if(!terrainActive&&!GeoScene.hasObstacles()){
  const retry=preferences.terrain&&demFailed&&t.zoom>=minTerrainZoom;
  return {elevation:retry?map.transform.elevation:orbit?manualHeight??t.elevation:0}
 }
 const floor=cameraFloor(t);
 if(map.terrain&&map.scrollZoom.isZooming()){
  const current=map.transform,from=cameraFloor(current);
  const missing=floor.ground===null&&floor.height<from.height&&floor.height<from.safe+cameraMargin;
  if(missing||blockedWheelPath(from,floor)){
   return {center:current.center,zoom:current.zoom,bearing:current.bearing,pitch:current.pitch,elevation:current.elevation}
  }
 }
 // Keep the lift between pointer samples while dragging over a ridge.
 const reference=panElevation===null?t.elevation:Math.max(panElevation,map.transform.elevation);
 const required=Math.max(floor.safe,floor.height+reference-t.elevation);
 return floor.height<required?verticalPose(t,required):{}
};
// An off-centre orbit can leave the reference sphere far above or below
// the mesh. Re-express the same eye and view ray against the ground sphere.
// The perpendicular distance from Earth's centre to the ray is invariant.
function restoreGroundRange(t,floor){
 if(!map.terrain||diving||surfacing||t.pitch>nativeLookLimit||!t.isGlobeRendering||
    look||skyLook||orbit||panElevation!==null||map.isMoving()||floor.ground===null)return;
 const ground=floor.ground,range=floor.height-ground;
 if(range<=0||Math.abs(t.elevation-ground)<range*(t.pitch===0?.25:.75))return;
 const sin=(orbitEarthRadius+t.elevation)*Math.sin(t.pitchInRadians)/(orbitEarthRadius+ground);
 if(sin>Math.sin(nativeLookLimit*Math.PI/180))return;
 const angle=Math.asin(sin)*180/Math.PI;
 const pose=applyLook({...lookFrame(t),angle,elevation:ground,turn:0},true);
 if(!pose||Math.abs(pose.zoom-t.zoom)<1e-6)return;
 manualHeight=pose.elevation;
 map.jumpTo(pose);
 return true
}
map.on('render',()=>{
 if(!terrainActive&&!GeoScene.hasObstacles())return;
 const t=map.transform,now=performance.now(),dt=Math.max(.001,Math.min(.08,(now-flight.time)/1000));
 const floor=cameraFloor(t,flight.last,dt);
 flight.last=floor.ll;flight.time=now;
 if(floor.ground!==null)flight.ground=floor.ground;
 if(floor.height>=floor.safe-.001&&restoreGroundRange(t,floor))return;
 const locked=look||skyLook||orbit;
 // Orbit elevation describes the target, not a desired eye altitude.
 // Never drift back down to a stale target after the user stops moving.
 if(surfacing&&floor.height>=cameraMargin-.01)surfacing=false;
 const target=surfacing?cameraMargin:diving?floor.height+diveTarget(floor)-t.elevation:floor.height;
 const desired=locked||floor.ground===null?floor.height:Math.max(floor.ahead,target);
 let h=floor.height;
 if(!locked&&Math.abs(desired-h)>.01){
  // Damped vertical response with bounded acceleration and terminal speed.
  const goal=Math.sign(desired-h)*Math.min(120,Math.sqrt(400*Math.abs(desired-h)),4*Math.abs(desired-h));
  flight.speed+=Math.max(-300*dt,Math.min(300*dt,goal-flight.speed));
  // Limit visible settling after a slow frame. Collision clearance below
  // remains immediate, even when it requires a larger lift.
  const step=flight.speed*Math.min(dt,1/25);
  h+=Math.sign(step)===Math.sign(desired-h)?Math.sign(step)*Math.min(Math.abs(step),Math.abs(desired-h)):0;
  panSettle=true;map.triggerRepaint()
 }else{flight.speed=0;panSettle=null}
 h=Math.max(h,floor.safe);
 if(Math.abs(h-floor.height)<.00001)return;
 const pose=verticalPose(t,h);
 t.setCenter(pose.center);t.setBearing(pose.bearing);t.setZoom(pose.zoom);t.setElevation(pose.elevation);
 if(look){
  look.radius=orbitEarthRadius+h;
  if(look.preview)look.preview={...look.preview,...pose}
 }
 if(skyLook)skyLook.radius=orbitEarthRadius+h;
 if(locked)manualHeight=t.elevation;
 map.triggerRepaint()
});
