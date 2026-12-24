// Navigation for the pinned MapLibre 5.15.0 build.
// Globe panning that can cross both poles instead of stopping at Mercator latitude.
const poleLimit=89.99999;
const poleConstrain=(c,z)=>{
 const lat=Math.max(-poleLimit,Math.min(poleLimit,c.lat));
 const minZ=map.getMinZoom()+Math.log2(Math.cos(lat*Math.PI/180));
 return {center:new maplibregl.LngLat(c.lng,lat),zoom:Math.max(minZ,Math.min(map.getMaxZoom(),z))}
};
map.transform.setConstrainOverride(poleConstrain);map.transform.constrainOverride=poleConstrain;
const globeHelper=map.cameraHelper,mercatorPan=globeHelper.handleMapControlsPan.bind(globeHelper);
// Rotate the globe so the point under the previous mouse position lands
// under the new one. Transport north with the center, including across poles.
function panSurface(t,from,to){
 const rad=Math.PI/180;
 function unit({lng,lat}){
  const c=Math.cos(lat*rad);
  return [c*Math.cos(lng*rad),c*Math.sin(lng*rad),Math.sin(lat*rad)]
 }
 const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
 const scalar=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 const a=unit(t.screenPointToLocation(to)),b=unit(t.screenPointToLocation(from));
 const axis=cross(a,b),den=1+scalar(a,b);
 if(!(den>1e-6))return false;
 // Rodrigues rotation in geographic coordinates, from destination to source.
 function rotate(v){
  const first=cross(axis,v),second=cross(axis,first);
  return v.map((x,i)=>x+first[i]+second[i]/den)
 }
 const center=unit(t.center),east=unit({lng:t.center.lng+90,lat:0});
 const [x,y,z]=rotate(center),north=rotate(cross(center,east));
 const lng=Math.atan2(y,x)/rad,lat=Math.atan2(z,Math.hypot(x,y))/rad;
 const nextEast=unit({lng:lng+90,lat:0});
 const turn=Math.atan2(scalar(north,nextEast),scalar(north,cross([x,y,z],nextEast)));
 const zoom=t.zoom+Math.log2(Math.max(Math.cos(poleLimit*rad),Math.hypot(x,y))/Math.cos(t.center.lat*rad));
 t.setBearing(t.bearing+turn/rad);
 t.setCenter(new maplibregl.LngLat(lng,lat));
 t.setZoom(zoom);
 return true
}
globeHelper.handleMapControlsPan=function(d,t,around){
 if(!d.panDelta||!globeHelper.useGlobeControls)return mercatorPan(d,t,around);
 const to=d.around||t.centerPoint.add(d.panDelta),from=to.sub(d.panDelta);
 if(!d.zoomDelta&&!d.bearingDelta&&!d.pitchDelta&&t.isPointOnMapSurface(from)&&
    t.isPointOnMapSurface(to)&&panSurface(t,from,to))return;
 // Sky and combined gestures have no fixed pair of surface points.
 const p=new maplibregl.Point(d.panDelta.x,d.panDelta.y).rotate(t.bearingInRadians);
 const deg=360*Math.cos(t.center.lat*Math.PI/180)/t.worldSize,east=-p.x*deg,north=p.y*deg;
 const lat=t.center.lat,lng=t.center.lng,phi=lng*Math.PI/180,lam=lat*Math.PI/180,sl=Math.sin(lam),cl=Math.cos(lam);
 const c=[cl*Math.cos(phi),cl*Math.sin(phi),sl];
 const e=[-Math.sin(phi),Math.cos(phi),0],n=[-sl*Math.cos(phi),-sl*Math.sin(phi),cl];
 const er=east*Math.PI/180,nr=north*Math.PI/180,ang=Math.hypot(er,nr);
 if(!ang)return;
 const dir=[(er*e[0]+nr*n[0])/ang,(er*e[1]+nr*n[1])/ang,(er*e[2]+nr*n[2])/ang];
 const c2=[c[0]*Math.cos(ang)+dir[0]*Math.sin(ang),c[1]*Math.cos(ang)+dir[1]*Math.sin(ang),c[2]*Math.cos(ang)+dir[2]*Math.sin(ang)];
 const nlat=Math.asin(Math.max(-1,Math.min(1,c2[2])))*180/Math.PI,nlng=Math.atan2(c2[1],c2[0])*180/Math.PI;
 const dl=((nlng-lng+540)%360)-180;
 // Transport the screen heading along the drag instead of flipping it
 // abruptly when the change in longitude exceeds 90 degrees.
 const turn=2*Math.atan2(Math.sin(dl*Math.PI/360)*Math.sin((lam+nlat*Math.PI/180)/2),
                         Math.cos(dl*Math.PI/360)*Math.cos((lam-nlat*Math.PI/180)/2));
 const zoom=t.zoom+Math.log2(Math.cos(Math.min(poleLimit,Math.abs(nlat))*Math.PI/180)/cl);
 t.setBearing(t.bearing+turn*180/Math.PI);
 t.setCenter(new maplibregl.LngLat(nlng,nlat));
 t.setZoom(zoom)
};
const canvas=map.getCanvas(), menu=$('places'), pivot=$('pivot');
let orbit=null, target=null;
map.dragRotate.disable();
let mapLocked=false;
const lockBtn=$('lock');
function setLocked(on){
 mapLocked=on;
 lockBtn.classList.toggle('on',on);
 lockBtn.setAttribute('aria-pressed',String(on));
 lockBtn.title=on?'Разблокировать перемещение карты':'Заблокировать перемещение карты';
 if(on){
  finish();map.stop();dismiss();
  map.dragPan.disable();map.scrollZoom.disable();map.touchZoomRotate.disable();
  map.boxZoom.disable();map.doubleClickZoom.disable();map.keyboard?.disable?.()
 }else{
  map.dragPan.enable();map.scrollZoom.enable();map.touchZoomRotate.enable();
  map.boxZoom.enable();map.doubleClickZoom.enable();map.keyboard?.enable?.()
 }
}
lockBtn.onclick=()=>setLocked(!mapLocked);
function xy(e){
 const r=canvas.getBoundingClientRect();
 return new maplibregl.Point(e.clientX-r.left,e.clientY-r.top);
}
function terrainHit(p){
 const t=map.transform;
 let ll=t.screenPointToLocation(p);
 if(!ll)return null;
 for(let i=0;i<6;i++){
  const h=map.queryTerrainElevation(ll)||0;
  if(!h)break;
  const fake={getElevationForLngLatZoom:()=>h,getElevationForLngLat:()=>h};
  const q=t.locationToScreenPoint(ll,fake);
  if(!q||!Number.isFinite(q.x)||!Number.isFinite(q.y))break;
  const dx=p.x-q.x,dy=p.y-q.y;
  if(Math.hypot(dx,dy)<.25)break;
  const base=t.locationToScreenPoint(ll);
  const next=t.screenPointToLocation(new maplibregl.Point(base.x+dx,base.y+dy));
  if(!next)break;
  ll=next
 }
 return ll
}
function surface(p){
 const t=map.transform;
 if(!t.isPointOnMapSurface(p))return null;
 if(map.terrain)return terrainHit(p);
 const ll=map.unproject(p);
 return ll&&map.project(ll).dist(p)<2?ll:null;
}
function dot(p){
 pivot.hidden=!p;
 if(p){const r=canvas.getBoundingClientRect();pivot.style.left=(p.x+r.left)+'px';pivot.style.top=(p.y+r.top)+'px'}
}
function dismiss(){menu.hidden=true;if(!orbit)dot(null)}
function finish(){
 if(!orbit)return;
 const id=orbit.id;orbit=null;
 if(document.pointerLockElement===canvas)document.exitPointerLock();
 if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
 canvas.style.cursor=mode?'crosshair':'';dot(null);refreshCursor()
}
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))dismiss()},true);
canvas.addEventListener('pointerdown',e=>{
 if(mapLocked||e.button!==1||orbit)return;
 e.preventDefault();map.stop();
 let p=xy(e),ll=surface(p);
 if(!ll){p=map.transform.centerPoint;ll=map.getCenter()}
 const h=map.terrain&&ll?map.queryTerrainElevation(ll):null;
 orbit={id:e.pointerId,p,ll,h:Number.isFinite(h)?h:null,x:e.clientX,y:e.clientY};
 canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';dot(p);
 if(e.isTrusted&&canvas.requestPointerLock){
  try{canvas.requestPointerLock()?.catch(()=>{})}catch{}
 }
});
canvas.addEventListener('pointermove',e=>{
 if(!orbit||e.pointerId!==orbit.id)return;
 if(!(e.buttons&4)){finish();return}
 const a=orbit,locked=document.pointerLockElement===canvas;
 const dx=locked?e.movementX:e.clientX-a.x,dy=locked?e.movementY:e.clientY-a.y;
 a.x=e.clientX;a.y=e.clientY;
 if(!dx&&!dy)return;
 const bearing=map.getBearing()+dx*.48*options.sensitivity;
 const pitch=Math.max(0,Math.min(map.getMaxPitch(),map.getPitch()-dy*.38*options.sensitivity*(options.invert?-1:1)));
 // Stop at the horizon instead of moving the grab point towards the center.
 function solve(angle){
  const t=map.transform.clone(),p=a.p;
  t.setBearing(bearing);t.setPitch(angle);
  if(!t.isPointOnMapSurface(p))return null;
  let solved=false;
  if(map.terrain&&Number.isFinite(a.h)){
   const fake={getElevationForLngLatZoom:()=>a.h,getElevationForLngLat:()=>a.h};
   for(let i=0;i<5;i++){
    const q=t.locationToScreenPoint(a.ll,fake);
    if(!q||!Number.isFinite(q.x)||!Number.isFinite(q.y))break;
    const ex=p.x-q.x,ey=p.y-q.y;
    if(Math.hypot(ex,ey)<.25){solved=true;break}
    const target=t.locationToScreenPoint(a.ll).add(new maplibregl.Point(ex,ey));
    if(!t.isPointOnMapSurface(target))break;
    t.setLocationAtPoint(a.ll,target)
   }
   if(!solved){const q=t.locationToScreenPoint(a.ll,fake);if(q&&q.dist(p)<1)solved=true}
  }
  if(!solved&&t.isPointOnMapSurface(p)){
   t.setLocationAtPoint(a.ll,p);
   // Refine against the actual elevation, not only the zero-height plane.
   for(let i=0;i<3;i++){
    const actual=t.locationToScreenPoint(a.ll,map.terrain);
    const err=actual.dist(p);
    if(!Number.isFinite(err)||err>canvas.clientHeight)break;
    if(err<.25){solved=true;break}
    const correction=t.locationToScreenPoint(a.ll).add(p.sub(actual));
    if(!t.isPointOnMapSurface(correction))break;
    t.setLocationAtPoint(a.ll,correction)
   }
  }
  return solved?t:null
 }
 let t=solve(pitch);
 if(!t){
  let low=map.getPitch(),high=pitch;
  t=solve(low);
  if(!t)return;
  for(let i=0;i<8;i++){
   const angle=(low+high)/2,candidate=solve(angle);
   if(candidate){low=angle;t=candidate}else high=angle
  }
 }
 map.jumpTo({center:t.center,zoom:t.zoom,bearing,pitch:t.pitch})
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{
 if(orbit?.id!==e.pointerId)return;
 if(event==='lostpointercapture'&&document.pointerLockElement===canvas)return;
 finish()
});
document.addEventListener('pointerlockchange',()=>{
 if(document.pointerLockElement===canvas){if(!orbit)document.exitPointerLock();else orbit.locked=true}
 else if(orbit?.locked)finish()
});
document.addEventListener('mouseup',e=>{if(e.button===1)finish()});
window.addEventListener('blur',()=>{finish();dismiss()});
window.addEventListener('resize',()=>{finish();dismiss()});
window.addEventListener('keydown',e=>{if(e.key==='Escape'){finish();dismiss()}});
canvas.addEventListener('auxclick',e=>e.preventDefault());
canvas.addEventListener('wheel',e=>{if(orbit){e.preventDefault();e.stopPropagation()}else dismiss()},{passive:false});
map.on('movestart',dismiss);
canvas.addEventListener('contextmenu',e=>{
 e.preventDefault();e.stopPropagation();
 if(orbit)return;
 map.stop();const p=xy(e),ll=surface(p);
 if(!ll){dismiss();return}
 target=ll.wrap().toArray();dot(p);
 $('placeCoords').textContent=format(target);
 menu.hidden=false;
 menu.style.left=Math.max(6,Math.min(innerWidth-menu.offsetWidth-8,e.clientX+12))+'px';
 menu.style.top=Math.max(6,Math.min(innerHeight-menu.offsetHeight-8,e.clientY+12))+'px';
});
$('places').onclick=async e=>{
 const action=e.target.closest('button')?.dataset.action;
 if(!action||!target)return;
 const pos=target.slice();dismiss();
 if(action==='pin')createPin(pos);
 if(action==='path')addVertex(pos);
 if(action==='center')map.easeTo({center:pos,duration:450});
 if(action==='zoom')map.easeTo({center:pos,zoom:Math.min(map.getZoom()+2,map.getMaxZoom()),duration:650});
 if(action==='copy'){
  const value=pos[1].toFixed(6)+', '+pos[0].toFixed(6);
  try{await navigator.clipboard.writeText(value);$('coords').textContent='Скопировано · '+value}
  catch{prompt('Координаты точки',value)}
 }
};
