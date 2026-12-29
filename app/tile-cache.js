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
 function get(key){
  const row=entries.get(key);
  if(!row)return null;
  if(row.until<=Date.now()){drop(key);return null}
  row.used=Date.now();row.hits=Math.min(8,row.hits+1);
  perfInc('cache','nearbyHits');
  return row.buf.slice(0)
 }
 function keep(key,buf,until){
  if(!buf?.byteLength||buf.byteLength>4194304||!(until>Date.now()))return;
  drop(key);
  entries.set(key,{buf:buf.slice(0),until,used:Date.now(),hits:0});
  bytes+=buf.byteLength;
  if(bytes>limit()||entries.size>12000)trim(true)
 }
 function trim(pressure=false){
  const now=Date.now(),zoom=Math.round(map.getZoom()),rank=[];
  for(const [key,row] of entries){
   const [z,x,y]=key.split('/').slice(-3).map(Number);
   const dz=z-Math.min(zoom,key.startsWith('dem:')?12:19);
   const seconds=({'-3':180,'-2':300,'-1':600,0:900,1:300,2:120})[dz]??60;
   const distance=tileDistance(z,x,y);
   const life=seconds*1000*(1+row.hits*.15)/Math.max(1,distance/8);
   const score=(now-row.used)/Math.max(5000,life);
   if(row.until<=now||score>=1)drop(key);
   else if(pressure)rank.push([key,score])
  }
  if(pressure){
   rank.sort((a,b)=>b[1]-a[1]);
   for(const [key] of rank){
    if(bytes<=limit()*.9&&entries.size<=10800)break;
    drop(key)
   }
  }
 }
 // Warm only indexed tiles, never issue network requests from this pass.
 async function warm(){
  if(document.hidden||map.isMoving())return;
  trim();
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
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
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
 return {get,keep,demBytes,trim,drop,used:()=>bytes,clear(){clearTimeout(timer);entries.clear();bytes=0}}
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
