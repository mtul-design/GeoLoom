// Elevation isolines over OpenStreetMap vector bases, derived from the shared DEM tiles.
const CONTOUR_MIN_ZOOM=6;
let contourActive=false,contourController=null,contourTimer=0,contourSerial=0,contourDensityMode='';
function contourPrefs(){return typeof preferences!=='undefined'&&preferences?preferences:{}}
function activeContourDensity(){
 const n=Number(contourPrefs().contourMeters);
 return Number.isInteger(n)&&n>=2&&n<=10?n:5
}
function activeContourWidth(){const n=Number(contourPrefs().contoursWidth);return Number.isFinite(n)&&n>=.1&&n<=4?n:1}
function activeContourColor(){
 const custom=contourPrefs().contoursColor;
 if(typeof validColor==='function'&&validColor(custom))return custom;
 return (document.documentElement.dataset.theme||'light')==='dark'?'#e0b070':'#8b5a2b'
}
function contourInterval(zoom){
 const meters=activeContourDensity();
 // At overview scales show the 100 m index contours alone. Thin lines
 // remain a subset of the chosen metre grid during zoom transitions.
 if(zoom<10)return 100;
 const minimum=zoom<12?50:zoom<14?20:zoom<15?10:meters;
 return Math.ceil(minimum/meters)*meters
}
function contourStep(zoom){
 return zoom<10?6:zoom<12?4:2
}
function contourEdge(e,a,b,c,d,level,x0,x1,y0,y1){
 let t;
 if(e===0){t=(level-a)/(b-a);return [x0+(x1-x0)*t,y0]}
 if(e===1){t=(level-b)/(c-b);return [x1,y0+(y1-y0)*t]}
 if(e===2){t=(level-d)/(c-d);return [x0+(x1-x0)*t,y1]}
 t=(level-a)/(d-a);return [x0,y0+(y1-y0)*t]
}
function contourEdgeId(e,i,j,nx){
 if(e===0)return (j*nx+i)<<1;
 if(e===1)return ((j*nx+i+1)<<1)|1;
 if(e===2)return ((j+1)*nx+i)<<1;
 return ((j*nx+i)<<1)|1
}
function contourChains(segs,level,major){
 const adj=new Map();
 for(let i=0;i<segs.length;i++)for(const e of [segs[i].a,segs[i].b]){
  const list=adj.get(e);
  if(list)list.push(i);else adj.set(e,[i])
 }
 const used=new Uint8Array(segs.length),features=[];
 const point=(s,e)=>s.a===e?s.pa:s.pb,other=(s,e)=>s.a===e?s.b:s.a;
 function walk(start){
  const coords=[];let edge=start;
  for(;;){
   const list=adj.get(edge);if(!list)break;
   let si=-1;
   for(const idx of list)if(!used[idx]){si=idx;break}
   if(si<0)break;
   used[si]=1;const s=segs[si];
   if(!coords.length)coords.push(point(s,edge));
   const next=other(s,edge);coords.push(point(s,next));edge=next
  }
  if(coords.length>1)features.push({type:'Feature',properties:{elevation:level,major},geometry:{type:'LineString',coordinates:coords}})
 }
 for(const [edge,list] of adj)if(list.length===1&&!used[list[0]])walk(edge);
 for(let i=0;i<segs.length;i++)if(!used[i])walk(segs[i].a);
 return features
}
// Marching squares over a regular grid: corners a=NW, b=NE, c=SE, d=SW.
function contourFeatures(h,nx,ny,xs,ys,interval){
 const levels=new Map();
 const table=[[],[[0,3]],[[0,1]],[[1,3]],[[1,2]],null,[[0,2]],[[2,3]],[[2,3]],[[0,2]],null,[[1,2]],[[1,3]],[[0,1]],[[0,3]],[]];
 for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){
  const k=j*nx+i,a=h[k],b=h[k+1],c=h[k+nx+1],d=h[k+nx];
  const mx=Math.max(a,b,c,d),mn=Math.min(a,b,c,d),center=(a+b+c+d)/4;
  if(!(mx>mn))continue;
  // Merge two signed progressions, emitting shared levels only once.
  let minor=Math.ceil(mn/interval)*interval,index=Math.ceil(mn/100)*100;
  while(Math.min(minor,index)<mx){
   const level=Math.min(minor,index)+0;
   if(minor===level)minor+=interval;
   if(index===level)index+=100;
   const mask=(a>level?1:0)|(b>level?2:0)|(c>level?4:0)|(d>level?8:0);
   let pairs=table[mask];
   if(mask===5)pairs=center>=level?[[0,1],[2,3]]:[[0,3],[1,2]];
   else if(mask===10)pairs=center>=level?[[0,3],[1,2]]:[[0,1],[2,3]];
   if(!pairs.length)continue;
   const x0=xs[i],x1=xs[i+1],y0=ys[j],y1=ys[j+1];
   let bucket=levels.get(level);
   if(!bucket)levels.set(level,bucket={major:level%100===0,segs:[]});
   for(const [e1,e2] of pairs){
    const p1=contourEdge(e1,a,b,c,d,level,x0,x1,y0,y1),p2=contourEdge(e2,a,b,c,d,level,x0,x1,y0,y1);
    if(!Number.isFinite(p1[0]+p1[1]+p2[0]+p2[1]))continue;
    if(Math.abs(p1[0]-p2[0])<1e-9&&Math.abs(p1[1]-p2[1])<1e-9)continue;
    const pa=[Math.round(p1[0]*1e6)/1e6,Math.round(p1[1]*1e6)/1e6],pb=[Math.round(p2[0]*1e6)/1e6,Math.round(p2[1]*1e6)/1e6];
    if(pa[0]===pb[0]&&pa[1]===pb[1])continue;
    bucket.segs.push({a:contourEdgeId(e1,i,j,nx),b:contourEdgeId(e2,i,j,nx),pa,pb})
   }
  }
 }
 const features=[];
 for(const [level,bucket] of levels)if(bucket.segs.length)features.push(...contourChains(bucket.segs,level,bucket.major));
 return features
}
const CONTOUR_SIMPLIFY=4e-5;
function contourSimplify(pts,tolerance){
 if(pts.length<=2)return pts;
 const sq=tolerance*tolerance,keep=new Uint8Array(pts.length),stack=[[0,pts.length-1]];
 keep[0]=keep[pts.length-1]=1;
 while(stack.length){
  const [a,b]=stack.pop(),ax=pts[a][0],ay=pts[a][1],dx=pts[b][0]-ax,dy=pts[b][1]-ay,len2=dx*dx+dy*dy;
  let maxD=0,idx=-1;
  for(let i=a+1;i<b;i++){
   const px=pts[i][0]-ax,py=pts[i][1]-ay,d=len2?(px*dy-py*dx)**2/len2:px*px+py*py;
   if(d>maxD){maxD=d;idx=i}
  }
  if(maxD>sq&&idx>0){keep[idx]=1;stack.push([a,idx],[idx,b])}
 }
 const out=[];
 for(let i=0;i<pts.length;i++)if(keep[i])out.push(pts[i]);
 return out
}
function contourTileOutput(features){
 const groups=new Map(),out=[];
 for(const f of features){
  const elevation=f.properties.elevation,major=f.properties.major,key=elevation+'|'+major;
  let g=groups.get(key);
  if(!g){g={type:'Feature',properties:{elevation,major},geometry:{type:'MultiLineString',coordinates:[]}};groups.set(key,g);out.push(g)}
  g.geometry.coordinates.push(contourSimplify(f.geometry.coordinates,CONTOUR_SIMPLIFY))
 }
 return out
}
function contourTileFromPixels(data,w,h,z,x,y,step,interval){
 const ix=[],iy=[];
 for(let i=0;i<w-1;i+=step)ix.push(i);
 ix.push(w-1);
 for(let j=0;j<h-1;j+=step)iy.push(j);
 iy.push(h-1);
 const nx=ix.length,ny=iy.length,heights=new Float32Array(nx*ny);
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
  const p=4*(iy[j]*w+ix[i]);
  heights[j*nx+i]=data[p]*256+data[p+1]+data[p+2]/256-32768
 }
 const n=2**z,xs=ix.map(i=>((x+i/(w-1))/n)*360-180),ys=iy.map(j=>{
  const g=(y+j/(h-1))/n;
  return Math.atan(Math.sinh(Math.PI*(1-2*g)))*180/Math.PI
 });
 return contourTileOutput(contourFeatures(heights,nx,ny,xs,ys,interval))
}
function contourTileJson(features){
 return {body:features.length?JSON.stringify(features).slice(1,-1):'',count:features.length}
}
function contourWorkerRun(data){
 const features=contourTileFromPixels(new Uint8ClampedArray(data.buffer),data.w,data.h,data.z,data.x,data.y,data.step,data.interval);
 const json=features.length?JSON.stringify(features):'[]';
 self.postMessage({id:data.id,body:json.slice(1,-1),count:features.length})
}
function tileContourFeatures(img,z,x,y,step,interval){
 return contourTileFromPixels(img.data,img.width,img.height,z,x,y,step,interval)
}
const CONTOUR_WORKERS=Math.max(1,Math.min(4,(navigator.hardwareConcurrency||2)-1));
const contourWorkers=[];
let contourWorkerUrl='',contourJobId=0;
function contourWorkerSource(){
 if(!contourWorkerUrl){
  const src=[contourEdge,contourEdgeId,contourChains,contourFeatures,contourSimplify,contourTileOutput,CONTOUR_SIMPLIFY,contourTileFromPixels,contourTileJson,contourWorkerRun]
   .map(fn=>typeof fn==='function'?fn.toString():'const CONTOUR_SIMPLIFY='+fn+';')
   .map(fn=>fn.toString()).join('\n')+'\nself.onmessage=e=>contourWorkerRun(e.data);';
  contourWorkerUrl=URL.createObjectURL(new Blob([src],{type:'text/javascript'}))
 }
 return contourWorkerUrl
}
function abortError(){const e=new Error('Aborted');e.name='AbortError';return e}
function runContourWorker(img,z,x,y,step,interval,signal){
 return new Promise((resolve,reject)=>{
  if(signal.aborted)return reject(abortError());
  let worker=null,busy=true;
  for(const w of contourWorkers)if(!w._busy){worker=w;busy=false;break}
  if(!worker&&contourWorkers.length<CONTOUR_WORKERS){
   try{worker=new Worker(contourWorkerSource());contourWorkers.push(worker);busy=false}
   catch{
    try{resolve(contourTileJson(tileContourFeatures(img,z,x,y,step,interval)))}catch(err){reject(err)}
    return
   }
  }
  if(busy){
   const onAbort=()=>reject(abortError());
   signal.addEventListener('abort',onAbort,{once:true});
   setTimeout(()=>{
    signal.removeEventListener('abort',onAbort);
    if(signal.aborted)return;
    runContourWorker(img,z,x,y,step,interval,signal).then(resolve,reject)
   },10);
   return
  }
  worker._busy=true;
  const id=++contourJobId;
  let settled=false;
  const finish=()=>{worker._busy=false;signal.removeEventListener('abort',onAbort)};
  const onAbort=()=>{
   if(settled)return;
   settled=true;
   signal.removeEventListener('abort',onAbort);
   try{worker.terminate()}catch{}
   const i=contourWorkers.indexOf(worker);if(i>=0)contourWorkers.splice(i,1);
   reject(abortError())
  };
  signal.addEventListener('abort',onAbort,{once:true});
  worker.onmessage=e=>{
   if(settled||e.data.id!==id)return;
   settled=true;finish();resolve({body:e.data.body,count:e.data.count})
  };
  worker.onerror=e=>{
   if(settled)return;
   settled=true;finish();
   try{worker.terminate()}catch{}
   const i=contourWorkers.indexOf(worker);if(i>=0)contourWorkers.splice(i,1);
   reject(e.error||Error('Contour worker failed'))
  };
  const buffer=img.data.slice().buffer;
  worker.postMessage({id,buffer,w:img.width,h:img.height,z,x,y,step,interval},[buffer])
 })
}
const CONTOUR_CACHE_LIMIT=24*1024*1024;
const contourCache=new Map();
let contourCacheBytes=0,contourLastKey='',contourLastCount=0,contourBlobUrl='';
// The GeoJSON worker fetches blob URLs asynchronously; keep replaced blobs alive briefly.
function retireContourBlob(url){
 if(url)setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function clearContourCache(){
 contourCache.clear();contourCacheBytes=0;contourLastKey='';contourLastCount=0;
 if(contourBlobUrl){retireContourBlob(contourBlobUrl);contourBlobUrl=''}
}
function contourCacheGet(key){
 const entry=contourCache.get(key);
 if(!entry){perfInc('contours','cacheMisses');return null}
 perfInc('contours','cacheHits');
 contourCache.delete(key);contourCache.set(key,entry);
 return entry
}
function contourCacheSet(key,entry){
 const old=contourCache.get(key);
 if(old){contourCache.delete(key);contourCacheBytes-=old.bytes}
 entry.bytes=entry.body.length+128;
 contourCache.set(key,entry);contourCacheBytes+=entry.bytes;
 while(contourCacheBytes>CONTOUR_CACHE_LIMIT&&contourCache.size>1){
  const [first,oldEntry]=contourCache.entries().next().value;
  contourCache.delete(first);contourCacheBytes-=oldEntry.bytes
 }
}
let exportContourPlan = null;
function contourTiles(){
 if(exportContourPlan)return exportContourPlan;
 const zoom=map.getZoom();
 if(zoom<CONTOUR_MIN_ZOOM)return null;
 const d=activeDem();
 if(zoom<(d.minzoom??0))return null;
 const demZ=Math.min(d.maxzoom,Math.max(d.minzoom??0,Math.min(12,Math.max(6,Math.floor(zoom)-1)))),n=2**demZ;
 if(map.getPitch()>18){
  const t=map.transform,w=innerWidth,h=innerHeight,counts=new Map();
  for(let j=0;j<=6;j++)for(let i=0;i<=6;i++){
   const p=new maplibregl.Point(w*i/6,h*j/6);
   if(!t.isPointOnMapSurface(p))continue;
   const ll=t.screenPointToLocation(p);
   if(!ll)continue;
   const m=maplibregl.MercatorCoordinate.fromLngLat(ll);
   if(m.y<0||m.y>=1)continue;
   const x=((Math.floor(m.x*n)%n)+n)%n,y=Math.floor(m.y*n),key=x+'/'+y;
   counts.set(key,(counts.get(key)||0)+1)
  }
  if(counts.size){
   const list=[...counts.entries()].sort((a,b)=>b[1]-a[1]);
   const strong=list.filter(([,cnt])=>cnt>=2);
   const chosen=(strong.length>=2?strong:list).slice(0,8);
   const tiles=chosen.map(([key])=>{const [x,y]=key.split('/').map(Number);return [demZ,x,y]});
   return {tiles,interval:contourInterval(zoom),step:contourStep(zoom)}
  }
 }
 const b=map.getBounds(),c=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
 const cx=Math.floor(c.x*n),cy=Math.floor(c.y*n),wrap=x=>((x%n)+n)%n;
 const latY=lat=>Math.floor((1-Math.asinh(Math.tan(Math.max(-85,Math.min(85,lat))*Math.PI/180))/Math.PI)/2*n);
 let x0=Math.floor((b.getWest()+180)/360*n),x1=Math.floor((b.getEast()+180)/360*n);
 if(!Number.isFinite(x0)||!Number.isFinite(x1)||x1<x0||x1-x0>4){x0=cx-1;x1=cx+1}
 else{x0=Math.max(x0,cx-2);x1=Math.min(x1,cx+2)}
 let y0=Math.max(0,latY(b.getNorth()),cy-2),y1=Math.min(n-1,latY(b.getSouth()),cy+2);
 if(!Number.isFinite(y0)||!Number.isFinite(y1)||y1<y0||y1-y0>4){y0=Math.max(0,cy-1);y1=Math.min(n-1,cy+1)}
 const tiles=[];
 for(let yy=y0;yy<=y1;yy++)for(let xx=x0;xx<=x1;xx++)tiles.push([demZ,wrap(xx),yy]);
 return {tiles,interval:contourInterval(zoom),step:contourStep(zoom)}
}
async function computeContourTile(img,z,x,y,step,interval,signal){
 try{
  const result=await runContourWorker(img,z,x,y,step,interval,signal);
  if(signal.aborted)throw abortError();
  return result
 }catch(e){
  if(e?.name==='AbortError'||signal.aborted)throw e;
  if(signal.aborted)throw abortError();
  if(typeof logIssue==='function')logIssue('contour','Ошибка worker изолиний, расчёт в основном потоке: '+(e?.message||e),e||null,{});
  return contourTileJson(tileContourFeatures(img,z,x,y,step,interval))
 }
}
async function updateContours(){
 if(!map.style?._loaded||!contourActive)return;
 perfInc('contours','updates');
 const serial=++contourSerial;
 contourController?.abort();const ctrl=new AbortController();contourController=ctrl;
 const source=map.getSource('contours');if(!source)return;
 const plan=contourTiles();
 if(!plan){
  if(serial===contourSerial){
   source.setData({type:'FeatureCollection',features:[]});
   contourLastKey='';contourLastCount=0;perfInc('contours','applied');
   map.fire('contoursupdated',{serial,cached:false,features:0})
  }
  return
 }
 const planKey=demSourceKey()+'|'+plan.interval+'|'+plan.step+'|'+plan.tiles.map(t=>t.join('/')).join(',');
 if(planKey===contourLastKey){
  perfInc('contours','cached');
  map.fire('contoursupdated',{serial,cached:true,features:contourLastCount});
  return
 }
 const results=await Promise.allSettled(plan.tiles.map(async([z,x,y])=>{
  const key=demSourceKey()+'/'+z+'/'+x+'/'+y+'/'+plan.step+'/'+plan.interval;
  const hit=contourCacheGet(key);
  if(hit)return hit;
  const img=await fetchDemTile(z,x,y,ctrl.signal);
  if(ctrl.signal.aborted)throw abortError();
  const entry=await computeContourTile(img,z,x,y,plan.step,plan.interval,ctrl.signal);
  contourCacheSet(key,entry);
  return entry
 }));
 if(ctrl.signal.aborted||serial!==contourSerial){
  perfInc('contours','aborted');
  if(serial===contourSerial)map.fire('contoursupdated',{serial,cached:false,features:contourLastCount,complete:false,applied:false});
  return
 }
 if(results.some(r=>r.status!=='fulfilled'||!r.value)){
  perfInc('contours','failed');
  map.fire('contoursupdated',{serial,cached:false,features:contourLastCount,complete:false,applied:false});
  if(typeof logEvent==='function')logEvent('debug','contours','Изолинии не обновлены: не все DEM-тайлы готовы',{tiles:plan.tiles.length,features:contourLastCount});
  return
 }
 const bodies=[];let count=0;
 for(const r of results)if(r.value.body){bodies.push(r.value.body);count+=r.value.count}
 const live=map.getSource('contours');
 if(live){
  if(count){
   const json='{"type":"FeatureCollection","features":['+bodies.join(',')+']}';
   if(contourBlobUrl)retireContourBlob(contourBlobUrl);
   contourBlobUrl=URL.createObjectURL(new Blob([json],{type:'application/geo+json'}));
   live.setData(contourBlobUrl)
  }else{
   if(contourBlobUrl){retireContourBlob(contourBlobUrl);contourBlobUrl=''}
   live.setData({type:'FeatureCollection',features:[]})
  }
  contourLastKey=planKey;contourLastCount=count;perfInc('contours','applied');
 }
 map.fire('contoursupdated',{serial,cached:false,features:count,complete:true,applied:true});
 if(typeof logEvent==='function')logEvent('debug','contours','Изолинии обновлены',{features:count,complete:true,tiles:plan.tiles.length,interval:plan.interval,step:plan.step})
}
function scheduleContours(delay=140){
 if(!map.style?._loaded||!contourActive)return;
 clearTimeout(contourTimer);
 contourTimer=setTimeout(updateContours,delay)
}
function contoursWanted(){
 return !!preferences.contours
}
function applyContourStyle(draft){
 if(!map.getLayer('contours'))return;
 const width=activeContourWidth();
 const color=draft?.color||activeContourColor(),alpha=(draft?.opacity??preferences.contourOpacity??100)/100;
 map.setPaintProperty('contours','line-color',color);
 map.setPaintProperty('contours','line-opacity',['case',['get','major'],.8*alpha,.45*alpha]);
 if(map.getLayer('contourLabels')){
  map.setPaintProperty('contourLabels','text-color',color);
  map.setPaintProperty('contourLabels','text-opacity',alpha)
 }
 map.setPaintProperty('contours','line-width',['interpolate',['linear'],['zoom'],
  7,['case',['get','major'],.8*width,.45*width],
  14,['case',['get','major'],1.7*width,width]])
}
function syncContours(){
 const on=contoursWanted();
 $('contours').checked=on;
 const want=contoursWanted();
 if((!want||!preferences.contourLabels)&&map.getLayer('contourLabels'))map.removeLayer('contourLabels');
 if(!want){
  contourActive=false;contourDensityMode='';clearTimeout(contourTimer);contourController?.abort();
  clearContourCache();
  if(map.getLayer('contours'))map.removeLayer('contours');
  if(map.getSource('contours'))map.removeSource('contours');
  return
 }
 const created=!map.getSource('contours');
 const density=activeContourDensity(),densityChanged=contourDensityMode!==density;
 contourDensityMode=density;
 contourActive=true;
 if(created){
  map.addSource('contours',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  contourLastKey='';contourLastCount=0
 }
 if(!map.getLayer('contours'))map.addLayer({
  id:'contours',type:'line',source:'contours',
  paint:{'line-color':'#8b5a2b','line-opacity':['case',['get','major'],.8,.45],
   'line-width':['interpolate',['linear'],['zoom'],7,['case',['get','major'],.8,.45],14,['case',['get','major'],1.7,1]]}
 },layerBefore('contours'));
 if(preferences.contourLabels&&!map.getLayer('contourLabels'))map.addLayer({
  id:'contourLabels',type:'symbol',source:'contours',filter:['==','major',true],
  layout:{'symbol-placement':'line','symbol-spacing':300,'text-field':['concat',['to-string',['get','elevation']],' м'],
   'text-font':['IBM Plex Sans Regular'],'text-size':12,'text-pitch-alignment':'viewport'},
  paint:{'text-halo-color':'rgba(255,255,255,.9)','text-halo-width':1.4}
 },layerBefore('contourLabels'));
 applyContourStyle();
 if(created||densityChanged)scheduleContours(0)
}
map.on('webglcontextlost',()=>{clearTimeout(contourTimer);contourController?.abort()});
map.on('moveend',()=>{if(contourActive)scheduleContours()});
$('contours').onchange=()=>{preferences.contours=$('contours').checked;applyLayers()};
