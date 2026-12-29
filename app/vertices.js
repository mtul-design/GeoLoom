'use strict';
const nodes=document.createElement('div');
nodes.className='geo-nodes';
map.getContainer().append(nodes);
let nodeKey,midpointPath,midpointKind,midpoints;
function clearNodes(){
 if(nodes.firstChild)nodes.replaceChildren();
 nodeKey=midpointPath=midpoints=null
}
function paintNodes(){
 if(editTool!=='vertices'||(!mode&&!editId&&!preview)||!$('mine').checked)return clearNodes();
 // History snapshots and preview edits replace their arrays. Avoid even constructing
 // a draft (including its unique name) on each render of a stationary path.
 const key=[mode,route,draftStyle,draftShape,editId,preview,rows,book,nodeIndex,innerWidth,innerHeight,GeoScene.projectionRevision()];
 if(nodeKey&&key.every((v,i)=>v===nodeKey[i]))return;
 const r=preview||activeObject();
 if(!r||r.threeD||(editId&&!isVisible(r))||!vertexMode(r.kind)||r.showPoints===false)return clearNodes();
 nodeKey=key;
 const flat=GeoScene.vertexPlane(r);
 let count=0;
 function mark(p,index,insert){
  const pt=flat?flat.screen(p):map.project(p);
  if(pt.x<0||pt.y<0||pt.x>innerWidth||pt.y>innerHeight||map.transform.isLocationOccluded(maplibregl.LngLat.convert(p)))return;
  let b=nodes.children[count++];
  if(!b){b=document.createElement('button');nodes.append(b)}
  const cls=insert?'insert':index===nodeIndex?'chosen':'';
  if(b.className!==cls)b.className=cls;
  if(b.dataset.index!==String(index))b.dataset.index=index;
  const label=(insert?'Вставить узел ':'Вершина ')+(index+1);
  if(b.getAttribute('aria-label')!==label)b.setAttribute('aria-label',label);
  // CSSOM rounds coordinates on readback. Keep the precise inputs on the button.
  if(b.nodeX!==pt.x||b.nodeY!==pt.y){
   b.nodeX=pt.x;b.nodeY=pt.y;
   b.style.transform='translate('+pt.x+'px,'+pt.y+'px) translate(-50%,-50%)'
  }
 }
 const pts=r.pts;
 if(midpointPath!==pts||midpointKind!==r.kind){
  midpointPath=pts;midpointKind=r.kind;midpoints=[];
  if(r.kind!=='line'&&pts.length>=2)for(let i=1;i<pts.length+Number(r.kind==='polygon'&&pts.length>=3);i++)
   midpoints.push(arcPoint(pts[i-1],pts[i%pts.length],.5))
 }
 midpoints.forEach((p,i)=>mark(p,i+1,true));
 pts.forEach((p,i)=>mark(p,i,false));
 while(nodes.children.length>count)nodes.lastChild.remove()
}
function deleteNode(i){
 const r=activeObject();
 if(!r||writing||vertexDrag||editTool!=='vertices'||!vertexMode(r.kind)||!r.pts[i])return;
 if(editId&&r.pts.length<=(r.kind==='polygon'?3:2)){
  if(confirm('Достигнут минимум вершин. Переместить объект в корзину?'))patch(r,{deleted:true});
  return
 }
 nodeIndex=-1;applyObject({...r,pts:r.pts.filter((_,k)=>k!==i)})
}
nodes.oncontextmenu=e=>{
 e.preventDefault();e.stopPropagation();
 if(e.target.matches('button:not(.insert)'))deleteNode(+e.target.dataset.index)
};
nodes.onpointerdown=e=>{
 e.stopPropagation();
 if(e.button||vertexDrag||writing)return;
 e.preventDefault();
 const i=+e.target.dataset.index,r=activeObject(),insert=e.target.matches('.insert');
 vertexDrag={flat:GeoScene.vertexPlane(r),id:e.pointerId,r,i,insert,start:xy(e)};
 nodeIndex=i;syncEditUI();
 if(e.isTrusted)nodes.setPointerCapture(e.pointerId);
 if(insert)nodes.onpointermove(e);
 paintNodes()
};
nodes.onpointermove=e=>{
 const h=vertexDrag;if(!h||h.id!==e.pointerId)return;
 const pt=xy(e),pos=h.flat?h.flat.position(pt):surface(pt)?.wrap().toArray();
 if(!pos||(!h.insert&&pt.dist(h.start)<1)){previewObject(null);return}
 const pts=h.r.pts.slice();pts.splice(h.i,h.insert?0:1,pos);
 previewObject({...h.r,pts})
};
function cancelVertex(){
 const h=vertexDrag;if(!h)return;
 vertexDrag=null;
 if(nodes.hasPointerCapture(h.id))nodes.releasePointerCapture(h.id);
 previewObject(null);syncEditUI()
}
nodes.onpointerup=e=>{
 if(vertexDrag?.id!==e.pointerId)return;
 const next=preview,h=vertexDrag;
 cancelVertex();
 if(next)applyObject(next);
 else if(mode==='polygon'&&!h.i&&route.length>=3)completeDraft(currentDraft())
};
nodes.onpointercancel=nodes.onlostpointercapture=cancelVertex;
window.addEventListener('blur',cancelVertex);
for(const type of ['mousedown','click','dblclick'])nodes.addEventListener(type,e=>e.stopPropagation());
