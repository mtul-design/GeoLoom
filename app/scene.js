'use strict';
const GeoScene=(()=>{
 const axes=['X','Y','Z'],units=[[1,0,0],[0,1,0],[0,0,1]];
 const sub=(a,b)=>a.map((n,i)=>n-b[i]);
 const dot=(a,b)=>a.reduce((s,n,i)=>s+n*b[i],0);
 const det=([x,y],[a,b])=>x*b-y*a;
 const norm=v=>Math.hypot(...v);
 const times=(v,t)=>v.map(x=>x*t);
 const meshCache=new WeakMap();
 let items=[],active=null,tool='',hits=[],svg,drag,renderer;

 // previewLook and stepPanSettle can change the camera without a move event.
 // Compare all 16 doubles, never the projected vertices or the mutable matrix reference.
 const matrix=new Float64Array(16);
 let revision=0,width,height,tileZoom,exaggeration;
 function projectionRevision(){
  const tr=map.transform,m=tr.modelViewProjectionMatrix;
  let changed=width!==tr.width||height!==tr.height||
   tileZoom!==tr.tileZoom||exaggeration!==map.terrain?.exaggeration;
  for(let i=0;!changed&&i<16;i++)changed=matrix[i]!==m[i];
  if(changed){
   width=tr.width;height=tr.height;
   tileZoom=tr.tileZoom;exaggeration=map.terrain?.exaggeration;
   matrix.set(m);revision++
  }
  return revision
 }

 // queryTerrainElevation reports 0 both at sea level and for missing data.
 // Use the exact tile, interpolator and zoom used by MapLibre's project().
 function elevation(p){
  if(Math.abs(p[1])>85.051129)return null;
  const ll=maplibregl.LngLat.convert(p),terrain=map.terrain;
  if(terrain){
   const z=map.transform.tileZoom;
   const {tileID}=terrain._getOverscaledTileIDFromLngLatZoom(ll,z);
   if(!terrain.tileManager.getSourceTile(tileID,true)?.dem)return null;
   const value=terrain.getElevationForLngLatZoom(ll,z);
   return Number.isFinite(value)?value:null
  }
  if(typeof demSamples==='undefined')return null;
  const pos=maplibregl.MercatorCoordinate.fromLngLat(ll);
  for(let z=activeDem().maxzoom;z>=Math.min(8,Math.max(4,Math.floor(map.getZoom())));z--){
   const n=2**z,x=pos.x*n,y=pos.y*n;
   const img=demSamples.get(demKey(z,Math.floor(x)%n,Math.floor(y)));
   if(!img)continue;
   const i=4*(Math.floor((y%1)*img.height)*img.width+Math.floor((x%1)*img.width));
   const d=img.data;
   return Math.max(0,d[i]*256+d[i+1]+d[i+2]/256-32768)
  }
  return null
 }
 function raised(r){
  return r.threeD||r.followTerrain===false||(!['pin','line','path'].includes(r.kind)&&(r.baseMode==='sea'||r.base))
 }
 function levelPlane(r){
  return r.followTerrain===false||r.kind==='polygon'&&r.threeD
 }
 function ready(r){
  if(r.baseMode==='sea'||!raised(r)||(!map.terrain&&levelPlane(r)))return true;
  return r.threeD||r.followTerrain===false?elevation(Geo.center(r))!==null:Geo.ring(r).every(p=>elevation(p)!==null)
 }
 function ground(r,p){
  if(r.baseMode==='sea'||(!raised(r)||levelPlane(r))&&!map.terrain)return 0;
  return elevation(p)
 }
 // MapLibre's vertical-perspective globe maps the unit sphere to clip space.
 // Apply the camera in double precision before uploading float positions.
 function frame(ll,height){
  const lon=ll[0]*Math.PI/180,lat=ll[1]*Math.PI/180;
  const up=[Math.sin(lon)*Math.cos(lat),Math.sin(lat),Math.cos(lon)*Math.cos(lat)];
  const east=[Math.cos(lon),0,-Math.sin(lon)],north=Geo.cross(up,east);
  const tr=map.transform,m=tr.modelViewProjectionMatrix;
  const mul=([x,y,z],w)=>[0,1,3].map(i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]*w);
  const r=6371008.8,o=mul(times(up,1+height/r),1);
  const a=mul(times(east,1/r),0),b=mul(times(north,1/r),0),c=mul(times(up,1/r),0);
  return ([x,y,z]=[0,0,0])=>{
   const [u,v,w]=o.map((n,i)=>n+x*a[i]+y*b[i]+z*c[i]);
   // Match projectTileFor3D in the bundled globe shader for the shared depth buffer.
   return {clip:[u,v,w-16,w],screen:[(1+u/w)*tr.width/2,(1-v/w)*tr.height/2],depth:1-16/w}
  }
 }
 // Use the same tangent plane for the outline, vertex markers and picking.
 function vertexPlane(r){
  if(r.kind!=='polygon'||r.followTerrain!==false||r.threeD||!r.pts.length)return null;
  const c=Geo.center(r),coord=Geo.plane(c),project=frame(c,(ground(r,c)??0)+(r.base??0));
  const o=project().clip,dx=sub(project(units[0]).clip,o),dy=sub(project(units[1]).clip,o);
  return {
   screen(p){
    const [x,y]=project([...coord.xy(p),0]).screen;
    return {x,y}
   },
   position(p){
    const tr=map.transform,u=2*p.x/tr.width-1,v=1-2*p.y/tr.height;
    const eq=a=>[a[0]-u*a[3],a[1]-v*a[3]],a=eq(dx),b=eq(dy),d=times(eq(o),-1);
    const den=det(a,b);
    if(Math.abs(den)<1e-10)return null;
    const x=det(d,b)/den,y=det(a,d)/den;
    if(o[3]+x*dx[3]+y*dy[3]<=0)return null;
    try{return coord.ll([x,y])}catch{return null}
   }
  }
 }
 function lighting(normal){
  return .75+.28*dot(normal,[-.5,.4,.75])/(norm(normal)||1)
 }
 function mesh(r){
  if(meshCache.has(r))return meshCache.get(r);
  if(r.threeD&&r.kind==='sphere'){
   const {pts,faces}=Geo.sphere(r),result={pts,faces,edges:[],vertexLight:pts.map(lighting)};
   meshCache.set(r,result);
   return result
  }
  const faces=[],edges=[],pts=r.threeD?Geo.solid(r):r.followTerrain===false?Geo.profile(r).map(([x,y])=>Geo.orient(r,[x,y,0])):Geo.ring(r).slice(0,-1);
  const n=r.threeD?pts.length/2:pts.length;
  for(let i=0;i<n;i++){
   const j=(i+1)%n;
   edges.push([i,j]);
   if(r.threeD){
    edges.push([i+n,j+n]);
    if(r.kind!=='circle')edges.push([i,i+n]);
    faces.push([i,j,j+n],[i,j+n,i+n]);
    if(r.kind!=='polygon'&&i>0&&j!==0)faces.push([0,j,i],[n,i+n,j+n])
   }
  }
  if(r.threeD&&r.kind==='polygon'){
   for(const [a,b,c] of Geo.triangles(Geo.profile(r),true))faces.push([c,b,a],[a+n,b+n,c+n])
  }
  if(!r.threeD)faces.push(...Geo.triangles(pts,r.followTerrain===false));
  const faceLight=r.threeD?faces.map(([a,b,c])=>lighting(Geo.cross(sub(pts[b],pts[a]),sub(pts[c],pts[a])))):null;
  const result={pts,faces,edges,faceLight};
  meshCache.set(r,result);
  return result
 }
 function project(r){
  const center=Geo.center(r),ll=maplibregl.LngLat.convert(center);
  if(map.transform.isLocationOccluded(ll))return null;
  const base=ground(r,center);
  if(base===null&&(r.threeD||r.followTerrain===false))return null;
  const toClip=frame(center,(base??0)+Geo.pivot(r)),o=toClip();
  if(o.clip[3]<=0)return null;
  const geometry=mesh(r),{pts}=geometry;
  let vertices;
  if(r.threeD||r.followTerrain===false)vertices=pts.map(toClip);
  else{
   vertices=[];
   for(const p of pts){
    const z=ground(r,p);
    if(z===null)return null;
    vertices.push(frame(p,z+(r.base??0))())
   }
  }
  return {r,geometry,vertices,w:o.clip[3]}
 }
 function color(hex,opacity){
  const c=parseInt(hex.slice(1),16),a=opacity/100;
  return [(c>>16)/255,(c>>8&255)/255,(c&255)/255,a]
 }
 function emit(body,data,pick){
  const {r,vertices:v,geometry:{faces,edges,vertexLight,faceLight}}=body;
  const fill=color(r.color??'#a8390b',rowFillAlpha(r)*100);
  const stroke=color(r.stroke??r.color??'#a8390b',r.strokeOpacity??r.opacity??100);
  const visible=edges.length&&stroke[3]?new Set():null;
  function vertex(point,light){
   const xyzw=point.clip;
   data.push(xyzw[0],xyzw[1],xyzw[2],xyzw[3],light*fill[0],light*fill[1],light*fill[2],fill[3])
  }
  for(let i=0;i<faces.length;i++){
   const [a,b,c]=faces[i],p=v[a],q=v[b],s=v[c];
   if(r.threeD){
    const u=p.screen,w=q.screen,t=s.screen;
    if((w[0]-u[0])*(t[1]-u[1])-(w[1]-u[1])*(t[0]-u[0])>=0)continue
   }
   if(visible){visible.add(a);visible.add(b);visible.add(c)}
   if(fill[3]===0)continue;
   const light=faceLight?.[i]??1;
   vertex(p,vertexLight?.[a]??light);
   vertex(q,vertexLight?.[b]??light);
   vertex(s,vertexLight?.[c]??light);
   if(!r.locked)pick.push({p,q,s,id:r.id})
  }
  if(visible)for(const [a,b] of edges){
   if(!visible.has(a)||!visible.has(b))continue;
   const p=v[a],q=v[b],d=sub(q.screen,p.screen),len=norm(d);
   if(len<.1)continue;
   const nx=-d[1]/len*2/map.transform.width,ny=-d[0]/len*2/map.transform.height;
   for(const [pt,sign] of [[p,-1],[p,1],[q,1],[q,1],[q,-1],[p,-1]]){
    const [x,y,z,w]=pt.clip;
    data.push(x+sign*nx*w,y+sign*ny*w,z-.000004*w,w,...stroke)
   }
   if(!r.locked)pick.push({p,q,id:r.id})
  }
 }
 function hit(point){
  const mouse=Array.isArray(point)?point:[point.x,point.y];
  let closest=Infinity,id=null;
  for(const h of hits){
   const {p,q,s}=h,a=sub(q.screen,p.screen),d=sub(mouse,p.screen);
   let z;
   if(!s){
    const t=Math.max(0,Math.min(1,dot(a,d)/dot(a,a)));
    if(norm(sub(d,times(a,t)))>3)continue;
    z=p.depth*(1-t)+q.depth*t
   }else{
    const b=sub(s.screen,p.screen),den=det(a,b);
    if(!den)continue;
    const u=det(d,b)/den,v=det(a,d)/den;
    if(u<0||v<0||u+v>1)continue;
    z=p.depth*(1-u-v)+q.depth*u+s.depth*v
   }
   if(z<=closest&&z>=-1&&z<=1){closest=z;id=h.id}
  }
  if(id&&map.terrain){
   // The vendor shader packs normalized bytes (255); depthAtPoint divides by 256.
   const depth=map.terrain.depthAtPoint({x:mouse[0],y:mouse[1]})*256/255;
   if(depth>0&&closest>depth+.0002)return null
  }
  return id
 }
 function createRenderer(gl){
  const program=gl.createProgram();
  function attach(type,source){
   const shader=gl.createShader(type);
   gl.shaderSource(shader,'#version 300 es\n'+source);
   gl.compileShader(shader);gl.attachShader(program,shader);gl.deleteShader(shader)
  }
  attach(gl.VERTEX_SHADER,`
   layout(location=0) in vec4 position;
   layout(location=1) in vec4 color;
   out vec4 rgba;
   void main(){gl_Position=position;rgba=vec4(color.rgb*color.a,color.a);}`);
  attach(gl.FRAGMENT_SHADER,`
   precision highp float;
   in vec4 rgba;
   out vec4 result;
   void main(){result=rgba;}`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Не удалось подготовить 3D-сцену');
  const vao=gl.createVertexArray(),buffer=gl.createBuffer();
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  for(const i of [0,1]){
   gl.enableVertexAttribArray(i);
   gl.vertexAttribPointer(i,4,gl.FLOAT,false,32,i*16)
  }
  gl.bindVertexArray(null);
  return {
   upload(data){
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.DYNAMIC_DRAW)
   },
   draw(count){
    gl.useProgram(program);gl.bindVertexArray(vao);
    gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES,0,count);
    gl.bindVertexArray(null)
   },
   dispose(){gl.deleteBuffer(buffer);gl.deleteVertexArray(vao);gl.deleteProgram(program)}
  }
 }
 let uploaded=-1,vertexCount=0,grounded=false,sampleRevision,provider;
 let handleView=-1,handleAxis;
 function prepare(gl){
  const bodies=items.map(r=>{
   // Dragging a node can transiently cross an edge before validation on release.
   if(r.kind==='polygon'&&r===active&&r===preview){
    try{Geo.validatePolygon(r.pts)}catch{return null}
   }
   return project(r)
  }).filter(Boolean).sort((a,b)=>b.w-a.w);
  const data=[],pick=[];
  for(const body of bodies)emit(body,data,pick);
  if(data.length){
   renderer??=createRenderer(gl);
   renderer.upload(data)
  }
  // The pick list must describe exactly the geometry in the last draw.
  hits=pick;vertexCount=data.length/8
 }
 function render(gl){
  const view=items.length||(active&&tool!=='vertices')?projectionRevision():0;
  // With terrain disabled, raised objects can still use the local sample cache.
  if(grounded&&!map.terrain&&typeof demSampleRevision!=='undefined'&&
     (sampleRevision!==demSampleRevision||provider!==demIndex)){
   sampleRevision=demSampleRevision;provider=demIndex;
   uploaded=handleView=-1
  }
  if(items.length&&uploaded!==view){
   prepare(gl);uploaded=view
  }else if(!items.length&&vertexCount){
   hits=[];vertexCount=0
  }
  // MapLibre clears the shared framebuffer even on an unchanged view.
  if(vertexCount)renderer.draw(vertexCount);
  if(handleView!==view||handleAxis!==drag?.axis){
   paintHandles();handleView=view;handleAxis=drag?.axis
  }
 }
 function update(rows,r,t){
  if(!svg)return;
  if(active!==r||tool!==t)handleView=-1;
  active=r;tool=t;
  const next=rows.filter(v=>v.id!==r?.id&&drawable(v));
  if(r&&drawable(r)&&(r.kind!=='polygon'||r.pts.length>=3))next.push(r);
  // Editor snapshots are immutable. Compare identity and order only on edits.
  if(next.length!==items.length||next.some((v,i)=>v!==items[i])){
   items=next;uploaded=-1;grounded=items.some(v=>v.baseMode!=='sea')
  }
  map.triggerRepaint()
 }
 function drawable(v){
  return raised(v)&&!v.hidden&&!v.deleted&&rowVisiblePaint(v)
 }
 function resetRenderer(){
  renderer=null;hits=[];vertexCount=0;uploaded=handleView=-1;revision++
 }
 function setup(){
  if(!svg){
   setupHandles();
   map.on('terrain',()=>revision++);
   map.on('sourcedata',e=>{if(e.sourceId==='heightmap'&&e.tile)revision++});
   map.on('webglcontextlost',resetRenderer)
  }
  if(!map.getLayer('editor-scene'))map.addLayer({id:'editor-scene',type:'custom',renderingMode:'3d',render,
   onRemove(){renderer?.dispose();resetRenderer()}})
 }
 // The SVG lives over the map, but only its handles receive pointer events.
 let layoutKey='',handles=[],tooltip;
 function element(parent,name,attrs){
  const el=document.createElementNS('http://www.w3.org/2000/svg',name);
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
  parent.append(el);
  return el
 }
 function glyph(g,d){
  for(const cls of ['halo','line','pick'])element(g,'path',{d,class:cls})
 }
 function badge(g,[x,y],axis){
  element(g,'circle',{cx:x,cy:y,r:10,class:'badge'});
  element(g,'text',{x,y,dy:4,'text-anchor':'middle'}).textContent=axis
 }
 function dimension(r,i){
  if(i===2)return r.height/2;
  if(r.kind==='polygon')return Geo.bounds(r,true)[i]/2;
  if(r.kind==='square')return r.size/Math.SQRT2;
  if(['rectangle','ellipse'].includes(r.kind))return (i?r.depth:r.width)/2;
  return r.size
 }
 function paintHandles(){
  const r=active;
  const visible=r&&!r.locked&&!r.hidden&&!r.deleted&&r.pts?.length&&['move','rotate','size'].includes(tool);
  if(!visible){svg.style.display='none';return}
  const center=Geo.center(r);
  if(map.transform.isLocationOccluded(maplibregl.LngLat.convert(center))){svg.style.display='none';return}
  const groundHeight=ground(r,center);
  const project=frame(center,(groundHeight??0)+Geo.pivot(r)),o=project();
  if(o.clip[3]<=0){svg.style.display='none';return}
  svg.style.display='';
  const size=tool==='size',turn=tool==='rotate';
  const directions=units.map(v=>sub(project(Geo.orient(r,v)).screen,o.screen));
  const scale=Math.max(...directions.map(norm));
  if(!scale)return;
  const dimensions=size?[dimension(r,0),dimension(r,1),r.threeD?dimension(r,2):0]:[];
  const [x,y]=o.screen;
  const key=JSON.stringify([x,y,directions,tool,r.kind,r.threeD,r.cube,dimensions,drag?.axis]);
  if(layoutKey===key)return;
  layoutKey=key;handles=[];svg.replaceChildren();
  const root=element(svg,'g',{transform:'translate('+x+','+y+')'});
  const strokes=element(root,'g',{}),labels=element(root,'g',{});
  const indices=r.threeD?[0,1,2]:turn?[2]:[0,1];
  if(size&&r.kind==='sphere')indices.splice(1);
  else if(size&&['circle','pentagon','ngon','square'].includes(r.kind)){
   indices.splice(1,1);
   if(r.cube)indices.pop()
  }
  for(const i of indices){
   const axis=axes[i],id='geo-axis-'+axis;
   const g=element(labels,'g',{'data-axis':axis,class:drag?.axis===axis?'grabbed':''});
   const group=element(strokes,'g',{id,'data-stroke':axis,class:drag?.axis===axis?'grabbed':''});
   const handle={i,axis,origin:o.screen,g,group};
   if(turn){
    // Positive rotation takes Y to Z for X, Z to X for Y, X to Y for Z.
    const radius=68;
    const u=times(directions[(i+1)%3],radius/scale),v=times(directions[(i+2)%3],radius/scale);
    const sample=a=>[0,1].map(j=>u[j]*Math.cos(a)+v[j]*Math.sin(a));
    const pts=Array.from({length:96},(_,k)=>sample(k*Math.PI/48));
    glyph(group,'M'+pts.join(' L')+' Z');
    let best=-Infinity,label;
    for(let k=0;k<pts.length;k++){
     const point=pts[k];
     const spacing=Math.min(60,...handles.map(h=>norm(sub(point,h.label))));
     const score=spacing+norm(point)*.55+12*Math.sin(k*Math.PI/24);
     if(score>best){best=score;label=point}
    }
    badge(g,label,axis);
    Object.assign(handle,{u,v,label})
   }else{
    const length=norm(directions[i]),edge=length<scale*.05;
    const dir=edge?[.707,-.707]:times(directions[i],1/length);
    const crowded=handles.some(h=>dot(dir,h.dir)>.96);
    const len=(size?Math.max(58,dimensions[i]*length):75)+(crowded?32:0);
    const end=times(dir,len),label=times(dir,len+17);
    glyph(group,'M0,0 L'+end);
    const angle=Math.atan2(dir[1],dir[0])*180/Math.PI;
    element(group,'path',{class:'tip',d:size?'M-8,0L0,-8L8,0L0,8Z':'M-14,-7L4,0L-14,7Z',
     transform:'translate('+end+') rotate('+angle+')'});
    badge(g,label,axis);
    Object.assign(handle,{dir,scale:edge?scale:length,label})
   }
   handles.push(handle)
  }
  element(root,'circle',{cx:0,cy:0,r:4,class:'pivot'})
 }
 function resize(r,i,amount){
  const old=dimension(r,i),value=old+amount;
  if(!(value>0))throw Error('Размер должен быть положительным');
  let next={...r};
  if(i===2)next.height=2*value;
  else if(r.kind==='polygon'){
   const dims=Geo.bounds(r,true);
   dims[i]=value*2;
   next=Geo.scale(r,...dims)
  }else if(['rectangle','ellipse'].includes(r.kind)){
   if(r.lockRatio){next.width*=value/old;next.depth*=value/old}
   else next[i?'depth':'width']=2*value
  }else{
   next.size=r.kind==='square'?value*Math.SQRT2:value;
   if(r.cube||r.kind==='sphere')next.height=2*value
  }
  if(r.threeD)next.base=(r.base??0)+Geo.pivot(r)-Geo.pivot(next);
  return next
 }
 function point(e){
  const rect=svg.getBoundingClientRect();
  return [e.clientX-rect.left,e.clientY-rect.top]
 }
 function angleAt(h,p){
  const d=sub(p,h.origin),den=det(h.u,h.v);
  if(Math.abs(den)<150)return null;
  return Math.atan2(det(h.u,d)/den,det(d,h.v)/den)
 }
 function angleChange(h,p){
  const a=angleAt(h,p);
  if(a===null){
   // Edge-on rings have no unique projected angle. A tangent drag still works.
   const d=norm(h.u)>norm(h.v)?h.u:h.v;
   return det(d,sub(p,h.start))/norm(d)*(dot(d,sub(h.start,h.origin))<0?-1:1)
  }
  const step=a-h.angle;
  h.angle=a;
  h.total+=Math.atan2(Math.sin(step),Math.cos(step));
  return h.total*180/Math.PI
 }
 function handleOf(e){
  const group=e.target.closest('[data-axis],[data-stroke]');
  return handles.find(h=>h.group===group||h.g===group)
 }
 function begin(e){
  const h=handleOf(e);
  if(!h||drag||e.button!==0||!active)return;
  e.preventDefault();e.stopPropagation();
  const start=point(e);
  drag={...h,start,id:e.pointerId,r:active,tool,total:0,angle:h.u?angleAt(h,start):0};
  svg.setPointerCapture(e.pointerId);
  svg.classList.add('dragging');
  map.triggerRepaint()
 }
 function motion(e){
  if(!drag){
   const current=handleOf(e);
   for(const h of handles)for(const g of [h.g,h.group])g.classList.toggle('hover',current===h);
   return
  }
  if(e.pointerId!==drag.id)return;
  e.preventDefault();e.stopPropagation();
  const h=drag,p=point(e),delta=sub(p,h.start),turn=h.tool==='rotate';
  let value=turn?angleChange(h,p):dot(delta,h.dir)/h.scale;
  if(turn&&e.shiftKey)value=Math.round(value/15)*15;
  try{
   h.error=null;
   if(norm(delta)<1||Math.abs(turn?value%360:value)<1e-8)h.next=null;
   else if(turn)h.next=Geo.rotateLocal(h.r,h.axis,value);
   else if(h.tool==='move')h.next=Geo.moveLocal(h.r,h.axis,value);
   else h.next=resize(h.r,h.i,value);
   if(h.next&&typeof validateObject==='function')validateObject(h.next);
   tooltip.textContent=h.axis+' '+(value>=0?'+':'')+value.toLocaleString('ru-RU',{maximumFractionDigits:2})+(turn?'°':' м')
  }catch(error){h.next=null;h.error=error.message;tooltip.textContent=h.error}
  tooltip.hidden=false;
  tooltip.style.left=Math.max(4,Math.min(innerWidth-tooltip.offsetWidth-4,e.clientX+18))+'px';
  tooltip.style.top=Math.max(4,e.clientY-38)+'px';
  previewObject(h.next)
 }
 async function finish(commit){
  const h=drag;
  if(!h)return;
  drag=null;
  if(svg.hasPointerCapture(h.id))svg.releasePointerCapture(h.id);
  svg.classList.remove('dragging');tooltip.hidden=true;
  if(commit&&h.error)notify(h.error);
  if(commit&&h.next){
   try{if(await applyObject(h.next))return}catch(error){notify(error.message)}
  }
  previewObject(null)
 }
 function setupHandles(){
  svg=element(map.getContainer(),'svg',{class:'geo-gizmo','aria-hidden':'true'});
  tooltip=document.createElement('div');tooltip.className='geo-readout';tooltip.hidden=true;
  map.getContainer().append(tooltip);
  svg.addEventListener('pointerdown',begin);
  svg.addEventListener('pointermove',motion);
  svg.addEventListener('pointerleave',()=>{
   for(const h of handles)for(const g of [h.g,h.group])g.classList.remove('hover')
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(type,e=>{
   if(e.pointerId===drag?.id){e.stopPropagation();finish(type==='pointerup')}
  });
  for(const type of ['mousedown','click','dblclick'])svg.addEventListener(type,e=>e.stopPropagation());
  window.addEventListener('blur',()=>finish(false));
  window.addEventListener('keydown',e=>{
   if(!drag||e.key!=='Escape')return;
   e.preventDefault();e.stopImmediatePropagation();finish(false)
  },true)
 }
 return {vertexPlane,setup,update,hit,elevation,ready,projectionRevision,dragging:()=>!!drag};
})();
