'use strict';
const nodes=document.createElement('div');
nodes.className='geo-nodes';
map.getContainer().append(nodes);
function paintNodes(){
 const r=preview||activeObject();
 if(!r||(editId&&!isVisible(r))||editTool!=='vertices'||!vertexMode(r.kind)||!$('mine').checked||r.showPoints===false){
  nodes.replaceChildren();return
 }
 let count=0;
 function mark(p,index,insert){
  const pt=map.project(p);
  if(pt.x<0||pt.y<0||pt.x>innerWidth||pt.y>innerHeight||map.transform.isLocationOccluded(maplibregl.LngLat.convert(p)))return;
  let b=nodes.children[count++];
  if(!b){b=document.createElement('button');nodes.append(b)}
  b.className=insert?'insert':index===nodeIndex?'chosen':'';
  b.dataset.index=index;b.setAttribute('aria-label',(insert?'Вставить узел ':'Вершина ')+(index+1));
  b.style.transform='translate('+pt.x+'px,'+pt.y+'px) translate(-50%,-50%)'
 }
 const pts=r.pts;
 if(r.kind!=='line'&&pts.length>=2)for(let i=1;i<pts.length+Number(r.kind==='polygon'&&pts.length>=3);i++)
  mark(arcPoint(pts[i-1],pts[i%pts.length],.5),i,true);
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
 vertexDrag={id:e.pointerId,r,i,insert,start:xy(e)};
 nodeIndex=i;syncEditUI();
 if(e.isTrusted)nodes.setPointerCapture(e.pointerId);
 if(insert)nodes.onpointermove(e);
 paintNodes()
};
nodes.onpointermove=e=>{
 const h=vertexDrag;if(!h||h.id!==e.pointerId)return;
 const pt=xy(e),ll=surface(pt);
 if(!ll||(!h.insert&&pt.dist(h.start)<1)){previewObject(null);hideSnapIndicator();return}
 let pos=ll.wrap().toArray(),snap=null;
 if(snapEnabled){snap=nearestSnap(pos,pt,{excludeRowId:h.r.id});if(snap)pos=snap.pos}
 showSnapIndicator(snap);
 const pts=h.r.pts.slice();pts.splice(h.i,h.insert?0:1,pos);
 previewObject({...h.r,pts})
};
function cancelVertex(){
 const h=vertexDrag;if(!h)return;
 vertexDrag=null;
 hideSnapIndicator();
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
