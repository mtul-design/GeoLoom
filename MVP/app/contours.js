// Elevation isolines over OpenStreetMap vector bases, derived from the shared DEM tiles.
const CONTOUR_MIN_ZOOM=6;
let contourActive=false,contourController=null,contourTimer=0,contourSerial=0;
function contourInterval(zoom){
 return zoom<8?200:zoom<11?100:zoom<13?50:zoom<15?25:10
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
  const mx=Math.max(a,b,c,d);if(mx<interval)continue;
  const mn=Math.min(a,b,c,d),center=(a+b+c+d)/4;
  let level=Math.max(interval,Math.ceil(mn/interval)*interval);
  if(level===0)level=interval;
  for(;level<=mx;level+=interval){
   const mask=(a>level?1:0)|(b>level?2:0)|(c>level?4:0)|(d>level?8:0);
   let pairs=table[mask];
   if(mask===5)pairs=center>=level?[[0,1],[2,3]]:[[0,3],[1,2]];
   else if(mask===10)pairs=center>=level?[[0,3],[1,2]]:[[0,1],[2,3]];
   if(!pairs.length)continue;
   const x0=xs[i],x1=xs[i+1],y0=ys[j],y1=ys[j+1];
   let bucket=levels.get(level);
   if(!bucket)levels.set(level,bucket={major:level%(interval*5)===0,segs:[]});
   for(const [e1,e2] of pairs){
    const p1=contourEdge(e1,a,b,c,d,level,x0,x1,y0,y1),p2=contourEdge(e2,a,b,c,d,level,x0,x1,y0,y1);
    if(!Number.isFinite(p1[0]+p1[1]+p2[0]+p2[1]))continue;
    if(Math.abs(p1[0]-p2[0])<1e-9&&Math.abs(p1[1]-p2[1])<1e-9)continue;
    const pa=[+p1[0].toFixed(6),+p1[1].toFixed(6)],pb=[+p2[0].toFixed(6),+p2[1].toFixed(6)];
    if(pa[0]===pb[0]&&pa[1]===pb[1])continue;
    bucket.segs.push({a:contourEdgeId(e1,i,j,nx),b:contourEdgeId(e2,i,j,nx),pa,pb})
   }
  }
 }
 const features=[];
 for(const [level,bucket] of levels)if(bucket.segs.length)features.push(...contourChains(bucket.segs,level,bucket.major));
 return features
}
function tileContourFeatures(img,z,x,y,step,interval){
 const {width:w,height:h,data}=img,ix=[],iy=[];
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
 return contourFeatures(heights,nx,ny,xs,ys,interval)
}
function contourTiles(){
 const zoom=map.getZoom();
 if(zoom<CONTOUR_MIN_ZOOM)return null;
 const demZ=Math.min(12,Math.max(6,Math.floor(zoom)-1)),n=2**demZ;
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
async function updateContours(){
 if(!contourActive)return;
 const serial=++contourSerial;
 contourController?.abort();const ctrl=new AbortController();contourController=ctrl;
 const source=map.getSource('contours');if(!source)return;
 const plan=contourTiles();
 if(!plan){
  if(serial===contourSerial)source.setData({type:'FeatureCollection',features:[]});
  return
 }
 const results=await Promise.allSettled(plan.tiles.map(async([z,x,y])=>{
  const img=await fetchDemTile(z,x,y,ctrl.signal);
  if(ctrl.signal.aborted)return [];
  return tileContourFeatures(img,z,x,y,plan.step,plan.interval)
 }));
 if(ctrl.signal.aborted||serial!==contourSerial)return;
 const features=[];
 for(const r of results)if(r.status==='fulfilled'&&r.value)features.push(...r.value);
 const live=map.getSource('contours');
 if(live)live.setData({type:'FeatureCollection',features})
}
function scheduleContours(delay=140){
 if(!contourActive)return;
 clearTimeout(contourTimer);
 contourTimer=setTimeout(updateContours,delay)
}
function contoursWanted(){
 return preferences.contours!==false&&['osm','osmDark','hybrid'].includes(preferences.base)
}
function syncContours(){
 const on=preferences.contours!==false;
 $('contours').checked=on;$('quick-contours').setAttribute('aria-pressed',String(on));
 const want=contoursWanted();
 if(!want){
  contourActive=false;clearTimeout(contourTimer);contourController?.abort();
  if(map.getLayer('contours'))map.removeLayer('contours');
  if(map.getSource('contours'))map.removeSource('contours');
  return
 }
 const created=!map.getSource('contours');
 contourActive=true;
 if(created)map.addSource('contours',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
 if(!map.getLayer('contours'))map.addLayer({
  id:'contours',type:'line',source:'contours',
  paint:{'line-color':'#8b5a2b','line-opacity':['case',['get','major'],.8,.45],
   'line-width':['interpolate',['linear'],['zoom'],7,['case',['get','major'],.8,.45],14,['case',['get','major'],1.7,1]]}
 },map.getLayer('lakes')?'lakes':undefined);
 const dark=(document.documentElement.dataset.theme||'light')==='dark';
 map.setPaintProperty('contours','line-color',dark?'#e0b070':'#8b5a2b');
 if(created)scheduleContours(0)
}
map.on('moveend',()=>{if(contourActive)scheduleContours()});
$('contours').onchange=()=>{preferences.contours=$('contours').checked;applyLayers()};
$('quick-contours').onclick=()=>{preferences.contours=preferences.contours===false;applyLayers()};
