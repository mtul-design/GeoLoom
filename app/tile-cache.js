// Compressed bytes only. MapLibre owns the visible textures and transferable copies.
const nearbyTiles=(()=>{
 const entries=new Map(),MiB=1048576;
 let bytes=0,timer;
 const budget=()=>[64,128,256,512].includes(+options.tileRam)?+options.tileRam:256;
 const demBytes=()=>budget()/4*MiB;
 const limit=()=>budget()*MiB-demBytes();
 function drop(key){
  const old=entries.get(key);
  if(old){bytes-=old.buf.byteLength;entries.delete(key)}
 }
 function lifetime(z,dem){
  if(dem)return 3600000;
  if(z<=6)return Infinity;
  return 60000*(z<=10?10:z<=12?15:z<=14?20:z===15?30:z===16?40:z===17?45:60)
 }
 function get(key){
  const row=entries.get(key);
  if(!row)return null;
  if(row.until<=Date.now()||Date.now()-row.used>=row.life){drop(key);return null}
  row.used=Date.now();row.hits=Math.min(8,row.hits+1);
  perfInc('cache','nearbyHits');perfInc('cache','localBytes',row.buf.byteLength);
  const copy=row.buf.slice(0);
  bufferExpiry.set(copy,row.until);
  return copy
 }
 function keep(key,buf,until){
  if(!buf?.byteLength||buf.byteLength>4194304||!(until>Date.now()))return;
  drop(key);
  const dem=key.startsWith('dem:');
  const [z,x,y]=key.replace(/^(hd|osm):/,'').split('/').slice(-3).map(Number);
  if(![z,x,y].every(Number.isFinite))return;
  entries.set(key,{buf,until,used:Date.now(),hits:0,z,x,y,dem,life:lifetime(z,dem)});
  bytes+=buf.byteLength;
  if(bytes>limit()||entries.size>12000)trim(true)
 }
 function trim(pressure=false){
  const now=Date.now(),rank=[];
  const point=pressure?maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()):null;
  const zoom=Math.round(map.getZoom());
  for(const [key,row] of entries){
   const age=now-row.used;
   if(row.until<=now||age>=row.life){drop(key);continue}
   if(!pressure)continue;
   const n=2**row.z,dx=Math.abs((point.x-Math.floor(point.x))*n-row.x-.5);
   const distance=Math.hypot(Math.min(dx,n-dx),point.y*n-row.y-.5);
   const dz=Math.abs(row.z-Math.min(zoom,row.dem?12:19));
   const score=(1+age/60000)*(1+Math.min(distance,64)/8)*(1+dz*.15)/
    ((1+row.hits*.25)*(row.dem?3:1));
   rank.push([key,score])
  }
  if(pressure){
   rank.sort((a,b)=>b[1]-a[1]);
   for(const [key] of rank){
    if(bytes<=limit()*.95&&entries.size<=11400)break;
    drop(key)
   }
  }
 }
 // Warm only indexed tiles, never issue network requests from this pass.
 async function warm(){
  if(document.hidden||map.isMoving()||frameMs>45)return;
  const epoch=cacheEpoch,point=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
  const sources=[];
  if(terrainActive)sources.push(['dem:'+demIndex+'/',activeDem().maxzoom]);
  const id=desiredSatellite();
  if(id==='hd'||id==='satellite')sources.push([id==='hd'?'hd:':'',providers[id].maxzoom]);
  let reads=0;
  for(const [prefix,max] of sources){
   const level=Math.min(max,Math.round(map.getZoom()));
   for(const z of [level,level-1,level+1]){
    if(z<0||z>max)continue;
    const n=2**z;
    const dx=Math.sign(cameraMotion.dirX),dy=Math.sign(cameraMotion.dirY);
    const offsets=[[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    const weight=([x,y])=>x*dx+y*dy-x*x-y*y;
    for(const [i,j] of offsets.sort((a,b)=>weight(b)-weight(a))){
     const key=prefix+[z,(Math.floor(point.x*n)+i+n)%n,Math.floor(point.y*n)+j].join('/');
     if(entries.has(key)||!cacheIndex.has(key))continue;
     if(epoch!==cacheEpoch||map.isMoving()||reads++>=12)return;
     await cacheGet(key)
    }
   }
  }
 }
 map.on('moveend',()=>{clearTimeout(timer);timer=setTimeout(warm,350)});
 setInterval(()=>trim(),30000);
 return {get,keep,has:key=>entries.has(key),demBytes,trim,drop,used:()=>bytes,clear(){clearTimeout(timer);entries.clear();bytes=0}}
})();

// Respect server freshness. Unknown policies stay with the native HTTP cache.
function tileExpiry(response,days){
 const headers=response.headers,cc=headers.get('cache-control')||'';
 if(/no-store|no-cache|private/i.test(cc)||response.status!==200)return 0;
 const age=Number(headers.get('age')||0),date=Date.parse(headers.get('date'));
 const max=cc.match(/(?:^|,)\s*max-age\s*=\s*(\d+)/i);
 const now=Date.now(),start=Math.min(now-age*1000,Number.isFinite(date)?date:now);
 const end=max?start+Number(max[1])*1000:Date.parse(headers.get('expires'));
 return Number.isFinite(end)&&end>now?Math.min(end,now+days*86400000):0
}

// Only the last camera's tile addresses survive here. The bytes stay in the
// normal quota-managed stores, so eviction and HTTP freshness still apply.
function lastViewCache(){
 const name='geo.visibleTiles.v1',pending=new Map();
 const signature=()=>[preferences.base,preferences.base==='satellite'?satelliteMode():'',
  !!preferences.terrain,options.graphicsQuality];
 let last='',timer;
 function save(){
  if(!map.style?._loaded||options.startup!=='last'||!cacheIndex.size)return;
  try{
   const keys=new Set(),managers=map.style.tileManagers;
   function add(prefix,id){
    if(id)keys.add(prefix+[id.z,id.x,id.y].join('/'))
   }
   function collect(id,prefix){
    const manager=managers[id];
    if(!manager?.used)return;
    for(const k of manager.getRenderableIds())add(prefix,manager.getTileByID(k)?.tileID.canonical)
   }
   if(preferences.terrain&&map.terrain){
    const tm=map.terrain.tileManager;
    for(const t of tm.getRenderableTiles())
     add('dem:'+demIndex+'/',tm.getSourceTile(t.tileID,true)?.tileID.canonical);
    collect('heightmap','dem:'+demIndex+'/')
   }
   if(preferences.base==='osm')collect('osm','osm:');
   if(preferences.base==='satellite'){
    for(const id of ['hdBase','hdMid','hd'])collect(id,'hd:');
    collect('satellite','')
   }
   if(!keys.size)return;
   const view=[...map.getCenter().wrap().toArray(),map.getZoom(),map.getPitch(),map.getBearing()];
   const value=JSON.stringify({view,mode:signature(),keys:[...keys].slice(0,1536)});
   if(value!==last){localStorage.setItem(name,value);last=value}
  }catch{}
 }
 function clear(){
  clearTimeout(timer);pending.clear();last='';
  try{localStorage.removeItem(name)}catch{}
 }
 function restore(){
  if(options.startup!=='last')return;
  try{
   const data=JSON.parse(localStorage.getItem(name)),c=JSON.parse(localStorage.geoView);
   if(!data||!c||JSON.stringify(data.mode)!==JSON.stringify(signature()))return;
   const view=[...c.center,c.zoom,c.pitch,c.bearing];
   if(!view.every((v,i)=>Number.isFinite(v)&&Math.abs(v-data.view[i])<1e-6))return;
   const keys=data.keys.slice(0,1536).filter(k=>/^(?:hd:|osm:|dem:\d+\/)?\d+\/\d+\/\d+$/.test(k));
   const epoch=cacheEpoch;
   let remaining=Math.min(32*1048576,nearbyTiles.demBytes());
   // Queue small transactions before the full disk index has been scanned.
   // Demand reads join their own batch and never wait for the other batches.
   for(let i=0;i<keys.length;i+=32){
    const batch=keys.slice(i,i+32);
    const ready=tileDB().then(async db=>{
     if(!db||epoch!==cacheEpoch)return;
     const tx=db.transaction(['index','tiles']),idx=tx.objectStore('index'),tiles=tx.objectStore('tiles');
     await Promise.all(batch.map(async k=>{
      const row=await idbReq(idx.get(k));
      if(!(row?.until>Date.now())||!(row.size>0&&row.size<=remaining))return;
      remaining-=row.size;
      const buf=await idbReq(tiles.get(k));
      if(epoch!==cacheEpoch||!(buf instanceof ArrayBuffer)||buf.byteLength!==row.size)return;
      nearbyTiles.keep(k,buf,row.until);
      perfInc('cache','restoredTiles')
     }))
    }).catch(()=>{}).finally(()=>{for(const k of batch)pending.delete(k)});
    for(const k of batch)pending.set(k,ready)
   }
  }catch{}
 }
 map.on('idle',()=>{clearTimeout(timer);timer=setTimeout(save,150)});
 window.addEventListener('pagehide',save);
 restore();
 return {pending,clear}
}
