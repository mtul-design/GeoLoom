// Navigation for the pinned MapLibre 5.15.0 build.
const canvas=map.getCanvas(), menu=$('places'), pivot=$('pivot');
let orbit=null, target=null;
map.dragRotate.disable();
function xy(e){
 const r=canvas.getBoundingClientRect();
 return new maplibregl.Point(e.clientX-r.left,e.clientY-r.top);
}
function surface(p){
 if(!map.transform.isPointOnMapSurface(p))return null;
 const ll=map.unproject(p);
 return map.project(ll).dist(p)<2?ll:null;
}
function dot(p){
 pivot.hidden=!p;
 if(p){const r=canvas.getBoundingClientRect();pivot.style.left=(p.x+r.left)+'px';pivot.style.top=(p.y+r.top)+'px'}
}
function dismiss(){menu.hidden=true;if(!orbit)dot(null)}
function finish(){
 if(!orbit)return;
 const id=orbit.id;orbit=null;
 if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
 canvas.style.cursor=mode?'crosshair':'';dot(null)
}
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))dismiss()},true);
canvas.addEventListener('pointerdown',e=>{
 if(e.button!==1||orbit)return;
 e.preventDefault();map.stop();
 const p=xy(e),ll=surface(p);
 if(!ll)return;
 orbit={id:e.pointerId,p,ll,x:e.clientX,y:e.clientY};
 canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';dot(p)
});
canvas.addEventListener('pointermove',e=>{
 if(!orbit||e.pointerId!==orbit.id)return;
 if(!(e.buttons&4)){finish();return}
 const a=orbit,dx=e.clientX-a.x,dy=e.clientY-a.y;
 a.x=e.clientX;a.y=e.clientY;
 // Solve the center before applying the camera. Reject a step past the horizon.
 const t=map.transform.clone();
 t.setBearing(map.getBearing()+dx*.35*options.sensitivity);
 t.setPitch(Math.max(0,Math.min(map.getMaxPitch(),map.getPitch()-dy*.3*options.sensitivity*(options.invert?-1:1))));
 if(!t.isPointOnMapSurface(a.p))return;
 t.setLocationAtPoint(a.ll,a.p);
 const err=t.locationToScreenPoint(a.ll).dist(a.p);
 if(!Number.isFinite(err)||err>2)return;
 map.jumpTo({center:t.center,zoom:t.zoom,bearing:t.bearing,pitch:t.pitch});
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{if(orbit?.id===e.pointerId)finish()});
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
