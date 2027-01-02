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
// Do not feed rendered terrain lifts back into the next input ray.
let dragFrame=null;
function resetDragFrame(){dragFrame=null}
map.getCanvas().addEventListener('pointerdown',e=>{
 resetDragFrame();
 if(e.button===0&&!e.ctrlKey&&!e.shiftKey&&map.terrain&&!mapLocked)dragFrame=map.transform.clone()
},true);
for(const event of ['pointercancel','wheel','blur','resize','keydown'])window.addEventListener(event,resetDragFrame,true);
map.on('moveend',()=>{if(!map.dragPan.isActive())resetDragFrame()});
globeHelper.handleMapControlsPan=function(d,t,around){
 if(dragFrame&&d.panDelta&&globeHelper.useGlobeControls&&!d.zoomDelta&&!d.bearingDelta&&!d.pitchDelta){
  advancePan(d,dragFrame,around);
  t.setCenter(dragFrame.center);t.setZoom(dragFrame.zoom);t.setBearing(dragFrame.bearing);
  t.setElevation(dragFrame.elevation);
  return
 }
 return advancePan(d,t,around)
};
function advancePan(d,t,around){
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
const canvas=map.getCanvas(), mapContainer=map.getContainer(), menu=$('places'), pivot=$('pivot');
let orbit=null,look=null,target=null,placeHeightSerial=0,placeHeightAbort=null;
map.dragRotate.disable();map.boxZoom.disable();
let mapLocked=false;
const lockBtn=$('lock');
function setLocked(on){
 mapLocked=on;
 lockBtn.classList.toggle('on',on);
 lockBtn.setAttribute('aria-pressed',String(on));
 lockBtn.title=on?'Разблокировать перемещение карты':'Заблокировать перемещение карты';
 if(on){
  finish();finishLook();stopTurn();clearSkyLook();map.stop();dismiss();
  map.dragPan.disable();map.scrollZoom.disable();map.touchZoomRotate.disable();
  map.boxZoom.disable();map.doubleClickZoom.disable();map.keyboard?.disable?.()
 }else{
  map.dragPan.enable();map.scrollZoom.enable();map.touchZoomRotate.enable();
  map.doubleClickZoom.enable();map.keyboard?.enable?.()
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
 for(let i=0;i<10;i++){
  const h=map.queryTerrainElevation(ll)||0;
  if(!h)break;
  const fake={getElevationForLngLatZoom:()=>h,getElevationForLngLat:()=>h};
  const q=t.locationToScreenPoint(ll,fake);
  if(!q||!Number.isFinite(q.x)||!Number.isFinite(q.y))break;
  const dx=p.x-q.x,dy=p.y-q.y;
  if(Math.hypot(dx,dy)<.001)break;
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
function dismiss(){menu.hidden=true;cancelPlaceHeight();if(!orbit)dot(null)}
function placeHeightText(h){return 'высота '+(Number.isFinite(h)?Math.round(h).toLocaleString('ru-RU')+' м':'—')}
function cancelPlaceHeight(){
 placeHeightSerial++;
 if(placeHeightAbort){placeHeightAbort.abort();placeHeightAbort=null}
}
async function showPlaceHeight(p,serial){
 const box=$('placeHeight');
 if(!box)return;
 let h=map.terrain?map.queryTerrainElevation(p):null,pending=null;
 if(!(h>0)&&typeof cachedPointHeight==='function'){
  const got=cachedPointHeight(p);
  if(got.loc&&got.h!==null)h=got.h;
  else if(got.loc)pending=got.loc
 }
 if(serial!==placeHeightSerial)return;
 box.textContent=placeHeightText(h);
 if(!pending)return;
 placeHeightAbort?.abort();placeHeightAbort=new AbortController();
 const signal=placeHeightAbort.signal;
 try{
  const value=await fetchPointHeight(pending,signal);
  if(serial===placeHeightSerial&&!signal.aborted)box.textContent=placeHeightText(value)
 }catch{}
}
// Keep the native drawing buffer during terrain gestures: resizing the WebGL
// canvas on movestart/moveend stalls the compositor and blurs the preview.
// Updating the transform directly avoids moveend and zoomend for each pointer sample.
function previewLook(camera){
 const t=map.transform;
 if(!look.preview){
  stopWarmup();setTerrainLightVisible(false)
 }
 look.preview=camera;
 t.setCenter(camera.center);t.setZoom(camera.zoom);t.setBearing(camera.bearing);
 t.setPitch(camera.pitch);t.setElevation(camera.elevation);
 map._update(true);
 $('north').firstChild.style.transform='rotate('+(-camera.bearing)+'deg)'
}
function finishLook(){
 if(!look)return;
 flushCameraInput();
 const state=look,pose=lookPose(state.angle);
 if(!pose.native&&state.turn!==state.toTurn){stopTurn();state.turn=state.toTurn;applyLook(state)}
 if(terrainActive)manualHeight=state.preview?.elevation??map.transform.elevation;
 if(state.preview){
  map.jumpTo(state.preview)
 }
 if(pose.native)resetLookSky();
 else publishSkyLook(state,pose);
 look=null;
 map.triggerRepaint();
 if(document.pointerLockElement===mapContainer)document.exitPointerLock();
 try{mapContainer.releasePointerCapture(state.id)}catch{}
 if(!orbit){canvas.style.cursor=mode?'crosshair':'';mapContainer.style.cursor=''}
}
// MapLibre's getCameraLngLat uses Mercator even in globe mode. Keep the
// actual eye and a tangent frame in globe coordinates (Y points north).
function lookFrame(t){
 const eye=Array.from(t.cameraPosition),radius=Math.hypot(...eye);
 const up=eye.map(v=>v/radius);
 const rad=Math.PI/180,l=t.center.lng*rad,a=t.center.lat*rad,b=t.bearing*rad;
 const east=[Math.cos(l),0,-Math.sin(l)];
 const north=[-Math.sin(l)*Math.sin(a),Math.cos(a),-Math.cos(l)*Math.sin(a)];
 const right=east.map((v,i)=>v*Math.cos(b)-north[i]*Math.sin(b));
 const [x,y,z]=up,[u,v,w]=right;
 return {up,right,forward:[y*w-z*v,z*u-x*w,x*v-y*u],radius:radius*orbitEarthRadius,
  elevation:t.elevation,yaw:0,pitch:t.pitch}
}
// Angle 0..360: native down to the horizon at maxPitch, virtual sky
// up to the zenith at 180°, then mirrored behind it back to the horizon.
const nativeLookLimit=85;
let turnFrame=null,skyLook=null;
function stopTurn(){cancelAnimationFrame(turnFrame);turnFrame=null}
function lookPose(angle){
 const a=Math.max(0,Math.min(360,angle)),max=nativeLookLimit;
 if(a<=max)return {native:true,pitch:a,elevation:a-90};
 if(a<180)return {native:false,pitch:max,elevation:a-90};
 if(a<=360-max)return {native:false,pitch:max,elevation:270-a};
 return {native:true,pitch:360-a,elevation:270-a};
}
function lookVecDot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}
function lookVecCross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
// MapLibre's globe pitch is relative to the horizon, not a fixed elevation
// from the eye. Capture its actual rays so the virtual sky starts exactly at
// the native pitch limit at every altitude.
function nativeSkyCamera(t=map.transform){
 const w=t?.width||innerWidth,h=t?.height||innerHeight;
 if(!map.style?._loaded||!t||typeof t.getRayDirectionFromPixel!=='function'||map.getProjection?.()?.type==='mercator')return null;
 const cy=h/2+lookOffset;
 const F=t.getRayDirectionFromPixel(new maplibregl.Point(w/2,cy));
 const Rr=t.getRayDirectionFromPixel(new maplibregl.Point(w,cy));
 const Ut=t.getRayDirectionFromPixel(new maplibregl.Point(w/2,lookOffset));
 if(!F||!Rr||!Ut)return null;
 const df=lookVecDot(Rr,F),du=lookVecDot(Ut,F);
 if(!df||!du)return null;
 return {F,R:[Rr[0]/df-F[0],Rr[1]/df-F[1],Rr[2]/df-F[2]],U:[Ut[0]/du-F[0],Ut[1]/du-F[1],Ut[2]/du-F[2]]}
}
function lookSkyOrientation(){
 if(!skyLook)return null;
 const t=map.transform,max=nativeLookLimit,base=max-90;
 const f=Math.max(0,Math.min(1,(skyLook.viewEl-base)/(90-base)));
 const cam=nativeSkyCamera(t);
 if(!cam)return null;
 const eye=Array.from(t.cameraPosition),len=Math.hypot(...eye);
 if(!(len>0))return null;
 const up=eye.map(v=>v/len);
 const fl=Math.hypot(...cam.F),rl=Math.hypot(...cam.R),ul=Math.hypot(...cam.U);
 if(!(fl>0&&rl>0&&ul>0))return null;
 const F0=cam.F.map(v=>v/fl),R0=cam.R.map(v=>v/rl),U0=cam.U.map(v=>v/ul);
 const theta=Math.acos(Math.max(-1,Math.min(1,lookVecDot(F0,up))));
 let axis=lookVecCross(F0,up);
 const al=Math.hypot(...axis);
 axis=al>1e-7?axis.map(v=>v/al):R0;
 return {F0,R0,U0,axis,theta:al>1e-7?theta:0,f,rl,ul}
}
function lookSkyBasis(){
 const o=lookSkyOrientation();
 if(!o)return null;
 const angle=o.theta*o.f,c=Math.cos(angle),s=Math.sin(angle);
 const rotate=v=>v.map((x,i)=>x*c+lookVecCross(o.axis,v)[i]*s+o.axis[i]*lookVecDot(o.axis,v)*(1-c));
 return {F:rotate(o.F0),R:rotate(o.R0).map(v=>v*o.rl),U:rotate(o.U0).map(v=>v*o.ul)}
}
// Shift the optical centre inside the projection so ridges above the old
// viewport remain in the terrain depth pass. Only excess sky needs a DOM band.
let lookOffset=0,lookPadding=null;
function setLookOffset(y){
 const t=map.transform;
 if(y===lookOffset)return;
 if(!lookPadding)lookPadding={...t.padding};
 t.setPadding({...lookPadding,top:lookPadding.top+2*y});
 lookOffset=y;
 if(!y)lookPadding=null;
 map._update(true)
}
function lookShiftPx(){
 const h=map.transform.height||innerHeight||1,half=map.transform.fovInRadians/2,o=lookSkyOrientation();
 const tilt=o?o.theta*o.f:0;
 if(tilt>=Math.PI/2)return null;
 const d=h*Math.tan(tilt)/(2*Math.tan(half));
 return d>=1.5*h?null:d
}
function lookSkyBand(){
 const d=lookShiftPx();
 return d===null?null:d-lookOffset<.01?0:d-lookOffset
}
function styleLookCanvas(){
 const d=lookShiftPx();
 setLookOffset(d===null?0:Math.min(d,map.transform.height*.499));
 if(d===null){canvas.style.transform='translateY(100%)';canvas.style.opacity='0';return}
 const rest=d-lookOffset;
 canvas.style.transform=rest?'translateY('+rest+'px)':'';canvas.style.opacity=''
}
function resetLookCanvas(){
 setLookOffset(0);
 canvas.style.transform='';canvas.style.opacity=''
}
function publishSkyLook(state,pose){
 skyLook={up:state.up,right:state.right,forward:state.forward,radius:state.radius,
  elevation:state.elevation,viewEl:pose.elevation,yaw:state.yaw,turn:state.turn,angle:state.angle};
 styleLookCanvas();
 if(typeof queueSky==='function')queueSky();
 window.dispatchEvent(new Event('atmosphere-refresh'))
}
function resetLookSky(){
 if(!skyLook&&!canvas.style.transform&&!canvas.style.opacity)return;
 skyLook=null;resetLookCanvas();
 if(typeof queueSky==='function')queueSky();
 window.dispatchEvent(new Event('atmosphere-refresh'))
}
function clearSkyLook(){
 if(!skyLook||look)return;
 skyLook=null;resetLookCanvas();
 if(typeof queueSky==='function')queueSky();
 window.dispatchEvent(new Event('atmosphere-refresh'))
}
function lookRotation(state=look){
 stopTurn();
 const progress=Math.min(1,(performance.now()-state.turnStart)/300);
 state.turn=state.fromTurn+(state.toTurn-state.fromTurn)*progress*progress*(3-2*progress);
 if(progress<1)turnFrame=requestAnimationFrame(()=>lookRotation(state));
 applyLook(state)
}
function applyLook(state,solveOnly=false){
 const {up,right,forward,radius}=state,rad=Math.PI/180,pose=lookPose(state.angle);
 const yaw=state.yaw+state.turn;
 const c=Math.cos(yaw*rad),s=Math.sin(yaw*rad);
 const dir=forward.map((v,i)=>v*c+right[i]*s);
 const t=map.transform,scale=2*Math.PI*orbitEarthRadius*t.cameraToCenterDistance/t.tileSize;
 let elevation=state.elevation,pitch=pose.pitch;
 for(let i=0;i<12;i++){
  // The target lies on the reference sphere. Solve the eye-to-target
  // distance without subtracting nearly equal radii at street level.
  const base=orbitEarthRadius+elevation,vertical=base*Math.cos(pitch*rad);
  const gap=(radius-base)*(radius+base);
  if(gap<=0){
   // Starting Ctrl+drag from below a pivot: choose a reference sphere
   // along the native view ray without moving the eye.
   const length=scale*Math.cos(t.center.lat*rad)/2**t.zoom;
   elevation=Math.sqrt(radius*radius-(length*Math.sin(pitch*rad))**2)-length*Math.cos(pitch*rad)-orbitEarthRadius;
   continue
  }
  const length=gap/(Math.sqrt(vertical*vertical+gap)+vertical);
  const sin=length*Math.sin(pitch*rad)/radius,cos=Math.sqrt(1-sin*sin);
  const [x,y,z]=up.map((v,j)=>v*cos+dir[j]*sin);
  const h=Math.hypot(x,z),lat=Math.atan2(y,h)/rad,lng=Math.atan2(x,z)/rad;
  const pixels=scale*Math.max(h,Math.cos(poleLimit*rad));
  const zoom=Math.log2(pixels/length);
  // Keep the eye fixed at the zoom limits.
  const bounded=Math.max(pixels/2**map.getMaxZoom(),Math.min(scale/2**map.getMinZoom(),length));
  if(Math.abs(bounded-length)>.00001){
   if(solveOnly)return;
   const angle=Math.acos(Math.max(-1,Math.min(1,(gap/bounded-bounded)/(2*base))))/rad;
   if((terrainActive&&length<bounded)||angle>nativeLookLimit+1e-6){
    // At max zoom a small latitude change can require more than 85°.
    // Over terrain also allow pitching back down by adjusting the
    // reference sphere to the available range along the requested ray.
    const side=bounded*Math.sin(pitch*rad);
    elevation=Math.sqrt(radius*radius-side*side)-bounded*Math.cos(pitch*rad)-orbitEarthRadius;
    continue
   }
   pitch=Math.min(nativeLookLimit,angle);continue
  }
  const [dx,dy,dz]=dir.map((v,j)=>v*cos-up[j]*sin);
  const bearing=Math.atan2(dx*z-dz*x,dy*h*h-y*(dx*x+dz*z))/rad;
  const center=new maplibregl.LngLat(lng,lat);
  // The target may be a mountainside. Re-solving the eye height from that
  // moving target can oscillate until the whole input frame is discarded.
  const camera={center,zoom,bearing,pitch:pose.native?pitch:nativeLookLimit,elevation};
  if(solveOnly)return camera;
  if(state===look&&terrainActive&&(look.preview||pitch>=78)&&zoom>=12)previewLook(camera);
  else{
   if(state.preview){
    state.preview=null
   }
   map.jumpTo(camera)
  }
  if(pose.native){
   resetLookSky();return
  }
  publishSkyLook(state,pose);
  return
 }
}
function finish(){
 if(!orbit)return;
 flushCameraInput();
 const id=orbit.id;orbit=null;
 map.triggerRepaint();
 if(document.pointerLockElement===canvas)document.exitPointerLock();
 if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
 canvas.style.cursor=mode?'crosshair':'';dot(null);refreshCursor()
}
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))dismiss()},true);
// MapLibre's globe camera uses Earth radii and Y north. The distance
// along the view axis is constant when orbiting a fixed screen point.
const orbitEarthRadius=6371008.8;
function orbitDepth(t,ll,h,p){
 const rad=Math.PI/180,r=orbitEarthRadius+h,c=r*Math.cos(ll.lat*rad);
 const [x,y,z]=t.cameraPosition;
 const distance=Math.hypot(x*orbitEarthRadius-c*Math.sin(ll.lng*rad),
  y*orbitEarthRadius-r*Math.sin(ll.lat*rad),z*orbitEarthRadius-c*Math.cos(ll.lng*rad));
 return distance/Math.hypot(1,p.dist(t.centerPoint)/t.cameraToCenterDistance)
}
// Ctrl+LMB turns the camera in place from its current position.
mapContainer.addEventListener('pointerdown',e=>{
 if(mapLocked||orbit||look||!e.ctrlKey||e.button!==0)return;
 e.preventDefault();e.stopPropagation();map.stop();
 const base=skyLook?{up:skyLook.up,right:skyLook.right,forward:skyLook.forward,radius:skyLook.radius,
  elevation:skyLook.elevation,yaw:skyLook.yaw,turn:skyLook.turn,angle:skyLook.angle}:null;
 const t=map.transform,frame=base||{...lookFrame(t),angle:t.pitch,turn:0};
 look={id:e.pointerId,x:e.clientX,y:e.clientY,locked:false,turnStart:-300,...frame,
  fromTurn:frame.turn,toTurn:frame.turn};
 try{mapContainer.setPointerCapture(e.pointerId)}catch{}
 if(e.isTrusted&&mapContainer.requestPointerLock){
  try{mapContainer.requestPointerLock()?.catch(()=>{})}catch{}
 }
 canvas.style.cursor='grabbing';mapContainer.style.cursor='grabbing';dismiss();dot(null)
},true);
mapContainer.addEventListener('mousedown',e=>{
 if(e.ctrlKey&&e.button===0){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation()}
},true);
// Pick the visible DEM mesh, not a second intersection behind a ridge.
// Reconstruct the pivot on the actual cursor ray to remove texel quantization.
function orbitAnchor(t,p){
 const ll=map.terrain?map.terrain.pointCoordinate(p)?.toLngLat():surface(p);
 if(ll){
  const h=map.queryTerrainElevation(ll)||0;
  const depth=orbitDepth(t,ll,h,p);
  if(Number.isFinite(depth)&&depth>0){
   const ray=t.getRayDirectionFromPixel(p),r=depth*Math.hypot(1,p.dist(t.centerPoint)/t.cameraToCenterDistance);
   const [x,y,z]=Array.from(t.cameraPosition,(v,i)=>v*orbitEarthRadius+ray[i]*r);
   return {p,ll:new maplibregl.LngLat(Math.atan2(x,z)*180/Math.PI,Math.atan2(y,Math.hypot(x,z))*180/Math.PI),
    h:Math.hypot(x,y,z)-orbitEarthRadius,depth}
  }
 }
 // A miss over the horizon has no physical pivot. The transform centre
 // can be kilometres above or below the mesh after a previous orbit.
 return null
}
mapContainer.addEventListener('pointerdown',e=>{
 const plane=e.button===0&&e.shiftKey&&!e.ctrlKey;
 if(mapLocked||(!plane&&e.button!==1)||orbit||look||e.target!==canvas)return;
 e.preventDefault();e.stopPropagation();map.stop();cancelPanMotion();
 const t=map.transform;
 const length=2*Math.PI*orbitEarthRadius*Math.cos(t.center.lat*Math.PI/180)*t.cameraToCenterDistance/t.worldSize;
 const anchor=plane?{p:t.centerPoint,ll:t.center,h:t.elevation,depth:length}:orbitAnchor(t,xy(e));
 if(!anchor)return;
 orbit={...anchor,initialDepth:anchor.depth,plane,length,id:e.pointerId,dx:0,dy:0,x:e.clientX,y:e.clientY};
 canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';dot(plane?null:anchor.p);
 if(!plane&&e.isTrusted&&canvas.requestPointerLock){
  try{canvas.requestPointerLock()?.catch(()=>{})}catch{}
 }
},true);
canvas.addEventListener('click',e=>{
 if(e.shiftKey&&e.button===0){e.preventDefault();e.stopImmediatePropagation()}
},true);
// Apply the latest absolute look or accumulated relative orbit once per frame.
let cameraFrame=null;
function queueCameraInput(){
 if(cameraFrame===null)cameraFrame=requestAnimationFrame(applyCameraInput)
}
function flushCameraInput(){
 if(cameraFrame===null)return;
 cancelAnimationFrame(cameraFrame);
 applyCameraInput()
}
function applyCameraInput(){
 cameraFrame=null;
 if(look)lookRotation();
 else if(orbit){
  const {dx,dy}=orbit;
  orbit.dx=orbit.dy=0;
  if(dx||dy)rotateOrbit(orbit,dx,dy)
 }
}
mapContainer.addEventListener('pointermove',e=>{
 if(!look||e.pointerId!==look.id)return;
 if(!(e.buttons&1)){finishLook();return}
 const locked=document.pointerLockElement===mapContainer;
 const dx=locked?e.movementX:e.clientX-look.x,dy=locked?e.movementY:e.clientY-look.y;
 look.x=e.clientX;look.y=e.clientY;
 look.yaw-=dx*.38*options.sensitivity;
 look.angle=Math.max(0,Math.min(360,look.angle+dy*.38*options.sensitivity*(options.invert?-1:1)));
 const target=look.angle>=180?180:0;
 if(target!==look.toTurn){
  look.fromTurn=look.turn;look.toTurn=target;look.turnStart=performance.now()
 }
 queueCameraInput()
});
canvas.addEventListener('pointermove',e=>{
 if(!orbit||e.pointerId!==orbit.id)return;
 if(!(e.buttons&(orbit.plane?1:4))){finish();return}
 const a=orbit,locked=document.pointerLockElement===canvas;
 const dx=locked?e.movementX:e.clientX-a.x,dy=locked?e.movementY:e.clientY-a.y;
 a.x=e.clientX;a.y=e.clientY;
 if(!dx&&!dy)return;
 a.dx+=dx;a.dy+=dy;
 queueCameraInput()
});
// Express the fixed pivot in the camera frame. Its depth and the eye-to-centre
// distance are independent, including when the view crosses the horizon.
function rotateOrbit(a,dx,dy){
 const t=map.transform,rad=Math.PI/180,R=orbitEarthRadius,f=t.cameraToCenterDistance;
 const db=a.plane?0:dx*.48*options.sensitivity;
 const limit=map.terrain?179.9:nativeLookLimit;
 const dp=a.plane?0:Math.max(0,Math.min(limit,t.pitch-dy*.38*options.sensitivity*(options.invert?-1:1)))-t.pitch;
 const scale=2*Math.PI*R*f/t.tileSize;
 const trial=t.clone();
 trial.setMaxPitch(179.9);
 function solve(fraction,tilt=dp,depth=a.depth){
  const pitch=t.pitch+fraction*tilt,bearing=t.bearing+fraction*db,b=bearing*rad;
  const sin=Math.sin(pitch*rad),cos=Math.cos(pitch*rad);
  const p=a.plane?new maplibregl.Point(a.p.x+dx*fraction,a.p.y+dy*fraction):a.p;
  const right=(p.x-t.centerPoint.x)*depth/f,up=(t.centerPoint.y-p.y)*depth/f;
  const radius=R+a.h;
  let length=a.length;
  for(let i=0;i<5;i++){
   const offset=length-depth,forward=up*cos-offset*sin;
   const east=right*Math.cos(b)+forward*Math.sin(b),north=forward*Math.cos(b)-right*Math.sin(b);
   const vertical=Math.sqrt(radius*radius-east*east-north*north);
   const dl=Math.asin(east/(radius*Math.cos(a.ll.lat*rad)));
   const lat=Math.atan2(Math.sin(a.ll.lat*rad),Math.cos(a.ll.lat*rad)*Math.cos(dl))-Math.atan2(north,vertical);
   if(!Number.isFinite(lat)||Math.abs(lat)>=poleLimit*rad)return null;
   const pixels=scale*Math.cos(lat),bounded=Math.max(a.length,pixels/2**map.getMaxZoom());
   if(Math.abs(length-bounded)>.001){length=bounded;continue}
   const elevation=vertical-R-offset*cos-up*sin;
   const center=new maplibregl.LngLat(a.ll.lng-dl/rad,lat/rad).wrap();
   const zoom=Math.log2(pixels/length);
   trial.setCenter(center);trial.setZoom(zoom);trial.setBearing(bearing);trial.setPitch(pitch);trial.setElevation(elevation);
   if(!a.plane&&(map.terrain||GeoScene.hasObstacles())&&elevation<cameraFloor(trial).clearance-.001)return null;
   return {center,zoom,bearing,pitch,elevation}
  }
 }
 let next=solve(1),fraction=1;
 // At the clearance limit a diagonal drag may still orbit sideways. Follow
 // the slope by changing pitch only as much as the horizontal step requires.
 if(!next&&db){
  const down=-Math.min(t.pitch,Math.abs(db)+Math.max(0,-dp));
  let low=down,high=dp;
  next=solve(1,low);
  if(next)for(let i=0;i<9;i++){
   const mid=(low+high)/2,candidate=solve(1,mid);
   if(candidate){low=mid;next=candidate}else high=mid
  }
  // An overhanging ridge can block both angles at the current radius.
  // Slide a short distance along the same ray, keeping the cursor fixed.
  if(!next){
   const shift=Math.min(40,a.depth*Math.min(.03,Math.abs(db)*rad));
   for(let step=1;step>=1/32&&!next;step/=2){
    for(const delta of [-shift,shift]){
     if(Math.abs(a.depth+delta-a.initialDepth)>a.initialDepth*.12)continue;
     next=solve(step,dp,a.depth+delta);
     if(!next)continue;
     let blocked=0,free=delta;
     for(let i=0;i<8;i++){
      const mid=(blocked+free)/2,candidate=solve(step,dp,a.depth+mid);
      if(candidate){free=mid;next=candidate}else blocked=mid
     }
     a.depth+=free;
     break
    }
   }
  }
 }
 if(!next){
  let low=0,high=1;
  for(let i=0;i<10;i++){
   const mid=(low+high)/2,candidate=solve(mid);
   if(candidate){low=mid;next=candidate}else high=mid
  }
  fraction=low
 }
 if(!next)return;
 if(a.plane)a.p=new maplibregl.Point(a.p.x+dx*fraction,a.p.y+dy*fraction);
 if(next.pitch>nativeLookLimit&&map.getMaxPitch()===nativeLookLimit)map.setMaxPitch(179.9);
 manualHeight=next.elevation;
 map.jumpTo(next);
 if(next.pitch<=nativeLookLimit&&map.getMaxPitch()>nativeLookLimit)map.setMaxPitch(nativeLookLimit)
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])mapContainer.addEventListener(event,e=>{
 if(event==='lostpointercapture'&&document.pointerLockElement===mapContainer)return;
 if(look?.id===e.pointerId)finishLook()
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{
 if(event==='lostpointercapture'&&document.pointerLockElement===canvas)return;
 if(orbit?.id!==e.pointerId)return;
 finish()
});
document.addEventListener('pointerlockchange',()=>{
 const el=document.pointerLockElement;
 if(el===mapContainer){if(!look)document.exitPointerLock();else look.locked=true}
 else if(el===canvas){if(!orbit)document.exitPointerLock();else orbit.locked=true}
 else {if(orbit?.locked)finish();if(look?.locked)finishLook()}
});
document.addEventListener('pointerdown',e=>{
 if(!skyLook||look)return;
 if(!(e.ctrlKey&&e.button===0&&mapContainer.contains(e.target)))clearSkyLook()
},true);
document.addEventListener('mouseup',e=>{if(e.button===1||e.button===0&&orbit?.plane)finish();if(e.button===0)finishLook()});
for(const event of ['pointerdown','wheel','keydown','blur','resize'])window.addEventListener(event,stopTurn,true);
window.addEventListener('wheel',()=>{if(skyLook&&!look)clearSkyLook()},true);
window.addEventListener('blur',()=>{finish();finishLook();dismiss()});
window.addEventListener('resize',()=>{finish();finishLook();dismiss();if(skyLook)styleLookCanvas()});
window.addEventListener('keydown',e=>{if(e.key==='Escape'){if(orbit||look)e.stopImmediatePropagation();finish();finishLook();clearSkyLook();dismiss()}});
canvas.addEventListener('auxclick',e=>e.preventDefault());
// Slow only inward motion. The reference is terrain, never editor objects.
// During a DEM refresh use the last valid terrain clearance instead of
// restarting at full speed when the GPU picking buffer has no sample.
function approachRate(gap){return .4+.6*gap/(gap+2000)}
function terrainWheelLimit(p,hit=map.terrain.pointCoordinate(p)){
 const tr=map.transform;
 const ll=hit?.toLngLat();
 const h=ll&&GeoScene.elevation(ll.toArray());
 let range;
 if(Number.isFinite(h)){
  range=orbitDepth(tr,ll,h,p)*Math.hypot(1,p.dist(tr.centerPoint)/tr.cameraToCenterDistance)
 }
 const floor=cameraFloor(tr);
 const margin=diving&&floor.ground<0?diveMargin:cameraMargin;
 const vertical=Math.max(0,floor.height-floor.safe);
 // Only the downward component consumes clearance. Near the horizon the
 // eye can travel forward even when it cannot descend any further.
 const down=Math.max(0,Math.cos(tr.pitchInRadians));
 const length=2*Math.PI*orbitEarthRadius*Math.cos(tr.center.lat*Math.PI/180)*tr.cameraToCenterDistance/tr.worldSize;
 const available=down>1e-6?vertical/down:Infinity;
 if(!Number.isFinite(range)||range<=0)range=Math.min(length,available)+margin;
 const gap=Math.min(Math.max(0,range-margin),available);
 // Bound the entire pending wheel move to a fraction of the available
 // clearance. A rate reduction alone can still accumulate across events.
 // A zoom increment scales the full eye-to-pivot length, even when
 // the picked terrain is much closer than a buried rotation pivot.
 const step=Math.min(.25,.25*gap/Math.max(range,length));
 const braking=Math.max(10,Math.min(650,Number(options.zoomBraking)||Number(defaultOptions.zoomBraking)));
 const exponent=Math.max(1.2,Math.min(1.4,Number(options.zoomExponent)||Number(defaultOptions.zoomExponent)));
 const factor=Math.pow(gap/(gap+braking),exponent);
 // Gradually reduce inward speed over the last few kilometres.
 const approach=approachRate(gap);
 return {factor:factor*approach,outward:factor,advance:-Math.log2(1-step*approach)}
}
// MapLibre 5.15 retargets a wheel animation at each notch. Carry its
// velocity across notches and ease to rest within the original time window.
const nativeWheelEase=map.scrollZoom._smoothOutEasing;
let wheelMotion=null;
map.scrollZoom._smoothOutEasing=function(duration){
 if(!map.terrain){wheelMotion=null;return nativeWheelEase.call(this,duration)}
 const start=this._lastWheelEventTime,delta=this._targetZoom-this._startZoom;
 let slope=0;
 if(wheelMotion&&delta){
  const prev=wheelMotion,u=(start-prev.start)/prev.duration;
  if(u>=0&&u<1){
   const velocity=(1-u)*(6*u+prev.slope*(1-3*u))*prev.delta/prev.duration;
   slope=Math.min(2,Math.max(0,velocity*duration/delta))
  }
 }
 wheelMotion={start,delta,duration,slope};
 return u=>u*u*(3-2*u)+slope*u*(1-u)*(1-u)
};
canvas.addEventListener('wheel',e=>{
 if(orbit||look){e.preventDefault();e.stopPropagation();return}
 if(mapLocked)return;
 dismiss();cancelPanMotion();
 const inward=e.deltaY<0;
 const p=xy(e),t=map.transform;
 const hit=map.terrain?.pointCoordinate(p);
 // A missing pick can also mean the DEM is refreshing. Only reject a
 // sky ray, preserving horizontal flight and outward wheel recovery.
 if(inward&&map.terrain&&!hit&&t.isGlobeRendering){
  const ray=t.getRayDirectionFromPixel(p),eye=t.cameraPosition;
  const down=-ray.reduce((sum,v,i)=>sum+v*eye[i],0);
  const horizontal=t.pitch===90&&p.dist(t.centerPoint)<1;
  if(!horizontal&&(down<=0||down*down<Math.hypot(...eye)**2-1)){
   e.preventDefault();e.stopImmediatePropagation();return
  }
 }
 const limit=map.terrain?terrainWheelLimit(p,hit):null;
 // Keep enough outward motion to leave the collision boundary.
 const factor=limit?(inward?limit.factor:Math.max(.18,limit.outward)):
  inward?approachRate(Math.max(0,cameraAltitude())):1;
 const rate=factor*Math.max(.5,Math.min(4,Number(options.zoomSpeed)||Number(defaultOptions.zoomSpeed)));
 // Bound outstanding zoom as well as the new delta during a wheel burst.
 map.scrollZoom.geoMaxAdvance=inward&&limit?limit.advance:Infinity;
 map.scrollZoom.setWheelZoomRate(rate/450);
 map.scrollZoom.setZoomRate(rate/100)
},{passive:false,capture:true});
map.on('movestart',()=>{dismiss();if(skyLook&&!look)clearSkyLook()});
canvas.addEventListener('contextmenu',e=>{
 e.preventDefault();e.stopPropagation();
 if(skyLook&&!look)clearSkyLook();
 if(orbit||look||e.ctrlKey)return;
 map.stop();const p=xy(e),ll=surface(p);
 if(!ll){dismiss();return}
 const point=ll.wrap();
 target=point.toArray();dot(p);
 $('placeCoords').textContent=format(target);
 cancelPlaceHeight();
 showPlaceHeight(point,placeHeightSerial);
 menu.hidden=false;
 menu.style.left=Math.max(6,Math.min(innerWidth-menu.offsetWidth-8,e.clientX+12))+'px';
 menu.style.top=Math.max(6,Math.min(innerHeight-menu.offsetHeight-8,e.clientY+12))+'px';
});
$('places').onclick=async e=>{
 const action=e.target.closest('button')?.dataset.action;
 if(!action||!target)return;
 const pos=target.slice();dismiss();
 if(action==='route'){if(typeof Route!=='undefined')Route.addPoint(pos);return}
 if(action==='pin')createPin(pos);
 if(action==='path')addVertex(pos);
 if(action==='center')map.easeTo({center:pos,duration:450});
 if(action==='zoom')map.easeTo({center:pos,zoom:Math.min(map.getZoom()+2,map.getMaxZoom()),duration:650});
 if(action==='copy'){
  const value=pos[1].toFixed(6)+', '+pos[0].toFixed(6);
  try{await navigator.clipboard.writeText(value);$('coords').textContent='Скопировано: '+value}
  catch{prompt('Скопируйте координаты',value)}
 }
};

// Shared by atmosphere, stars and water, including early map renders.
function skyCamera(){
 const virtual=typeof lookSkyBasis==='function'?lookSkyBasis():null;
 return virtual||nativeSkyCamera();
}
