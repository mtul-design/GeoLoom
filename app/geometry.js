'use strict';
// Local metres: X east, Y north, Z up. Stored coordinates remain lon/lat.
const Geo=(()=>{
 const rad=Math.PI/180,R=6371008.8,m=R*rad;
 const identity=[0,0,0,1];
 const wrap=x=>Math.abs(x)<=180?x:((x+180)%360+360)%360-180;
 const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
 const free=r=>['polygon','path','line'].includes(r.kind);
 const positive=n=>{
  if(!(n>0&&Number.isFinite(n)))throw Error('Размер должен быть положительным числом');
  return n
 };
 function extent(pts){
  let l=Infinity,b=Infinity,r=-Infinity,t=-Infinity;
  for(const [x,y] of pts){l=Math.min(l,x);r=Math.max(r,x);b=Math.min(b,y);t=Math.max(t,y)}
  return [l,b,r,t]
 }
 function center(r){
  const pts=r.pts,[x,y]=pts[0];
  if(!free(r))return [x,y];
  const [l,b,u,t]=extent(pts.map(([lon,lat])=>[wrap(lon-x),lat]));
  let c=[wrap(x+(l+u)/2),(b+t)/2];
  // Recover the box in object coordinates so asymmetric outlines do not
  // orbit a different pivot after each turn. Longitude scale depends on latitude.
  if(r.angle)for(let i=0;i<4;i++){
   const {xy,ll}=plane(c);
   const [left,bottom,right,top]=extent(pts.map(p=>spin(xy(p),-r.angle)));
   const delta=spin([(left+right)/2,(bottom+top)/2],r.angle);
   if(Math.hypot(...delta)<1e-7)break;
   c=ll(delta)
  }
  return c
 }
 function plane(c){
  const [lon,lat]=c,mx=m*Math.cos(lat*rad);
  return {
   xy:([x,y])=>[wrap(x-lon)*mx,(y-lat)*m],
   ll:([x,y])=>{
    if(mx<1e-8&&x!==0)throw Error('Смещение по долготе на полюсе не определено');
    const p=[wrap(lon+x/mx),lat+y/m];
    if(!valid(p))throw Error('Координаты за пределами карты');
    return p
   }
  }
 }
 // Direct spherical offset preserves the radius of legacy shapes.
 function offset([lon,lat],[x,y]){
  const arc=Math.hypot(x,y)/R,a=Math.atan2(x,y),p=lat*rad;
  const h=Math.sin(p)*Math.cos(arc)+Math.cos(p)*Math.sin(arc)*Math.cos(a);
  const d=Math.atan2(Math.sin(a)*Math.sin(arc)*Math.cos(p),Math.cos(arc)-Math.sin(p)*h);
  return [wrap(lon+d/rad),Math.asin(Math.min(1,Math.max(-1,h)))/rad]
 }
 function spin([x,y],degrees){
  const a=degrees*rad,s=Math.sin(a),c=Math.cos(a);
  return [x*c-y*s,x*s+y*c]
 }
 function localContour(r){
  const {xy}=plane(center(r));
  return r.pts.map(p=>spin(xy(p),-(r.angle??0)))
 }
 function bounds(r,local=false){
  const pts=free(r)?(local?localContour(r):r.pts.map(plane(center(r)).xy)):footprint(r);
  const [l,b,u,t]=extent(pts);
  return [u-l,t-b]
 }
 function scale(r,width,depth){
  const [w,d]=bounds(r,true),sx=positive(width)/positive(w),sy=positive(depth)/positive(d);
  const {ll}=plane(center(r));
  return {...r,pts:localContour(r).map(([x,y])=>ll(spin([x*sx,y*sy],r.angle??0)))}
 }
 function moveLocal(r,axis,meters){
  const i=['X','Y','Z'].indexOf(axis);
  if(i<0||(!r.threeD&&i===2)||!Number.isFinite(meters))throw Error('Недопустимое смещение');
  const delta=orient(r,[0,1,2].map(j=>i===j?meters:0));
  const next=moveTo(r,plane(center(r)).ll(delta));
  if(r.threeD)next.base=(r.base??0)+delta[2];
  return next
 }
 function move(r,axis,meters){
  if(!Number.isFinite(meters))throw Error('Нужно конечное смещение в метрах');
  if(axis==='Z'&&r.threeD)return {...r,base:(r.base??0)+meters};
  if(axis!=='X'&&axis!=='Y')throw Error('Ось недоступна');
  const origin=center(r);
  const destination=plane(origin).ll(axis==='X'?[meters,0]:[0,meters]);
  return moveTo(r,destination)
 }
 function moveTo(r,destination){
  if(!valid(destination))throw Error('Координаты за пределами карты');
  if(!free(r))return {...r,pts:[destination]};
  const origin=center(r);
  // Rigid rotation from the old east/north/up frame into the new one.
  const from=frame(origin),to=frame(destination);
  const pts=r.pts.map(p=>{
   const v=cartesian(p),local=from.map(axis=>dot(axis,v));
   const [x,y,z]=[0,1,2].map(i=>local[0]*to[0][i]+local[1]*to[1][i]+local[2]*to[2][i]);
   return [Math.atan2(y,x)/rad,Math.atan2(z,Math.hypot(x,y))/rad]
  });
  return {...r,pts}
 }
 function cartesian([lon,lat]){
  const c=Math.cos(lat*rad);
  return [c*Math.cos(lon*rad),c*Math.sin(lon*rad),Math.sin(lat*rad)]
 }
 function frame(p){
  const a=p[0]*rad,east=[-Math.sin(a),Math.cos(a),0],up=cartesian(p);
  return [east,cross(up,east),up]
 }
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
 function unit(q){
  if(!Array.isArray(q)||q.length!==4||!q.every(Number.isFinite))throw Error('Неверная ориентация');
  const norm=Math.hypot(...q);
  if(!Number.isFinite(norm)||norm<1e-12)throw Error('Неверная ориентация');
  return q.map(v=>v/norm)
 }
 function orientation(r){
  if(r.threeD)return unit(r.q??identity);
  const half=(r.angle??0)*rad/2;
  return unit([0,0,Math.sin(half),Math.cos(half)])
 }
 function transform(q,v){
  const a=cross(q,v),b=cross(q,a);
  return v.map((n,i)=>n+2*(q[3]*a[i]+b[i]))
 }
 function orient(r,v){return transform(orientation(r),v)}
 function rotateLocal(r,axis,degrees){return rotate(r,axis,degrees,true)}
 function rotate(r,axis,degrees,local=false){
  if(!Number.isFinite(degrees))throw Error('Нужен конечный угол в градусах');
  const i=['X','Y','Z'].indexOf(axis);
  if(i<0||(!r.threeD&&i!==2)||r.kind==='pin')throw Error('Ось недоступна');
  if(degrees%360===0)return {...r};
  if(!r.threeD){
   const next={...r,angle:wrap((r.angle??0)+degrees)};
   if(free(r)){
    const {xy,ll}=plane(center(r)),a=degrees*rad,s=Math.sin(a),c=Math.cos(a);
    next.pts=r.pts.map(xy).map(([x,y])=>ll([x*c-y*s,x*s+y*c]))
   }
   return next
  }
  // Right multiplication composes the turn in the object's own frame.
  const q=orientation(r),half=degrees*rad/2,v=[0,0,0],w=Math.cos(half);
  v[i]=Math.sin(half);
  const product=(local?cross(q,v):cross(v,q)).map((n,j)=>n+v[j]*q[3]+q[j]*w);
  product.push(w*q[3]-v[i]*q[i]);
  return reorient(r,unit(product))
 }
 function reset(r){
  if(r.threeD)return reorient(r,identity.slice());
  return rotate(r,'Z',-(r.angle??0))
 }
 function reorient(r,q){
  const next={...r,q};
  next.base=pivot(r)-rise(next);
  return next
 }
 // Inverse spherical offset keeps existing four-corner image registrations intact.
 function imageProfile([lon,lat],corners,width,depth){
  const a=lat*rad;
  return corners.slice().reverse().map(([x,y])=>{
   const d=wrap(x-lon)*rad,b=y*rad;
   const east=Math.sin(d)*Math.cos(b),north=Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(d);
   const length=Math.hypot(east,north);
   const arc=Math.atan2(length,Math.sin(a)*Math.sin(b)+Math.cos(a)*Math.cos(b)*Math.cos(d));
   const k=R*arc/(length||1);
   return [east*k/width,north*k/depth]
  })
 }
 function profile(r){
  if(r.kind==='polygon'){
   const contour=localContour(r);
   return signedArea(contour)<0?contour.reverse():contour
  }
  if(r.imageId&&r.imageQuad?.length===4)return r.imageQuad.map(([x,y])=>[x*r.width,y*r.depth]);
  if(r.kind==='rectangle'||r.kind==='square'){
   const x=r.kind==='square'?positive(r.size)/Math.SQRT2:positive(r.width)/2;
   const y=r.kind==='square'?x:positive(r.depth)/2;
   return [[-x,-y],[x,-y],[x,y],[-x,y]]
  }
  const n=r.kind==='ngon'?r.sides:r.kind==='pentagon'?5:64;
  if(!Number.isInteger(n)||n<3||n>64)throw Error('Число сторон от 3 до 64');
  const rx=r.kind==='ellipse'?positive(r.width)/2:positive(r.size);
  const ry=r.kind==='ellipse'?positive(r.depth)/2:rx;
  return Array.from({length:n},(_,i)=>{
   const a=2*Math.PI*i/n+(n===5?Math.PI:0);
   return [rx*Math.cos(a),ry*Math.sin(a)]
  })
 }
 function rise(r){
  if(!r.threeD)return 0;
  if(r.kind==='sphere')return positive(r.size);
  const q=orientation(r),z=transform(q,[0,0,1])[2];
  const half=positive(r.height)*Math.abs(z)/2;
  // Cylinder's support is analytic, independent of the number of segments.
  if(r.kind==='circle')return half+positive(r.size)*Math.hypot(transform(q,[1,0,0])[2],transform(q,[0,1,0])[2]);
  return half-Math.min(...profile(r).map(([x,y])=>transform(q,[x,y,0])[2]))
 }
 function sphere(r){
  const radius=positive(r.size),lat=10,lon=20;
  const pts=[[0,0,radius]],faces=[];
  for(let i=1;i<lat;i++){
   const phi=-Math.PI/2+Math.PI*i/lat,ring=radius*Math.cos(phi),z=radius*Math.sin(phi);
   for(let j=0;j<lon;j++){
    const a=2*Math.PI*j/lon;
    pts.push([ring*Math.cos(a),ring*Math.sin(a),z])
   }
  }
  pts.push([0,0,-radius]);
  const south=pts.length-1,at=(i,j)=>1+(i-1)*lon+(j%lon);
  for(let j=0;j<lon;j++){
   faces.push([at(lat-1,j),at(lat-1,j+1),0],[at(1,j),south,at(1,j+1)]);
   for(let i=1;i<lat-1;i++){
    const a=at(i,j),b=at(i,j+1),c=at(i+1,j+1),d=at(i+1,j);
    faces.push([a,b,c],[a,c,d])
   }
  }
  return {pts,faces}
 }
 function pivot(r){return (r.base??0)+rise(r)}
 function solid(r){
  if(r.kind==='sphere')return sphere(r).pts;
  const q=orientation(r),base=profile(r),h=positive(r.height)/2;
  // Eliminate roundoff at quarter turns before projecting front and rear
  // vertices. Otherwise export can contain coincident neighbouring points.
  const [a,b,c]=[[1,0,0],[0,1,0],[0,0,1]].map(axis=>
   transform(q,axis).map(k=>Math.abs(k)<1e-14?0:k));
  return [-h,h].flatMap(z=>base.map(([x,y])=>a.map((k,i)=>x*k+y*b[i]+z*c[i])))
 }
 const turn=([x,y],[a,b],[c,d])=>(a-x)*(d-y)-(b-y)*(c-x);
 function hull(pts){
  pts.sort(([x,y],[a,b])=>x-a||y-b);
  function half(seq){
   const out=[];
   for(const p of seq){
    while(out.length>=2&&turn(out.at(-2),out.at(-1),p)<=0)out.pop();
    out.push(p)
   }
   out.pop();
   return out
  }
  return half(pts).concat(half(pts.reverse()))
 }
 function footprint(r){
  if(r.threeD)return hull(solid(r).map(([x,y])=>[x,y]));
  const q=orientation(r);
  return profile(r).map(([x,y])=>transform(q,[x,y,0]))
 }
 function ring(r){
  const pts=r.kind==='polygon'?r.pts.slice():footprint(r).map(p=>offset(r.pts[0],p));
  if(pts.length)pts.push(pts[0].slice());
  return pts
 }
 function signedArea(pts){
  let s=0;
  for(let i=2;i<pts.length;i++)s+=turn(pts[0],pts[i-1],pts[i]);
  return s/2
 }
 function area(pts){
  if(pts.length<3)return 0;
  // Signed solid angles of geodesic triangles. Work relative to the
  // anchor to avoid cancellation for metre-sized objects on the globe.
  const v=pts.map(cartesian);
  const sum=v.reduce((a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],[0,0,0]);
  const norm=Math.hypot(...sum);
  let o=norm>1e-10?sum.map(x=>x/norm):v[0];
  if(v.some(p=>dot(p,o)<-1+1e-10)){
   // Avoid an antipodal fan diagonal on very large rings.
   const candidates=[[1,0,0],[0,1,0],[0,0,1],cartesian([37,29])];
   const score=q=>v.reduce((m,p)=>Math.min(m,1+dot(q,p)),2);
   o=candidates.sort((a,b)=>score(b)-score(a))[0]
  }
  const rel=p=>[p[0]-o[0],p[1]-o[1],p[2]-o[2]];
  let angle=0;
  for(let i=0;i<v.length;i++){
   const a=v[i],b=v[(i+1)%v.length];
   angle+=2*Math.atan2(dot(o,cross(rel(a),rel(b))),1+dot(o,a)+dot(a,b)+dot(b,o))
  }
  const solid=Math.abs(angle)%(4*Math.PI);
  return Math.min(solid,4*Math.PI-solid)*R*R
 }
 function polygonPlane(pts){
  const winding=pts.reduce((s,p,i)=>s+wrap(pts[(i+1)%pts.length][0]-p[0]),0);
  if(Math.abs(winding)>180){
   const pole=pts.reduce((s,p)=>s+p[1],0)>=0?1:-1;
   return pts.map(([lon,lat])=>{
    const d=(90-pole*lat)*m;
    return [d*Math.sin(rad*lon),-pole*d*Math.cos(rad*lon)]
   })
  }
  return pts.map(plane(center({pts,kind:'polygon'})).xy)
 }
 function validatePolygon(pts){
  if(!Array.isArray(pts)||pts.length<3||!pts.every(valid))throw Error('Нужны хотя бы три разные вершины на карте');
  const shape=polygonPlane(pts);
  const n=shape.length,segments=shape.map((a,i)=>{
   const b=shape[(i+1)%n],c=shape[(i+2)%n];
   if(a[0]===b[0]&&a[1]===b[1])throw Error('Совпадающие вершины полигона');
   if(turn(a,b,c)===0&&(a[0]-b[0])*(c[0]-b[0])+(a[1]-b[1])*(c[1]-b[1])>0)throw Error('Рёбра перекрываются');
   return {i,a,b,min:Math.min(a[0],b[0]),max:Math.max(a[0],b[0]),low:Math.min(a[1],b[1]),high:Math.max(a[1],b[1])}
  }).sort((u,v)=>u.min-v.min);
  let budget=5000000;
  for(let i=0;i<n;i++){
   const u=segments[i];
   for(let j=i+1;j<n&&segments[j].min<=u.max;j++){
    if(--budget<0)throw Error('Слишком сложный контур. Уменьшите число вершин');
    const v=segments[j],d=Math.abs(u.i-v.i);
    if(d===1||d===n-1||u.high<v.low||v.high<u.low)continue;
    if(turn(u.a,u.b,v.a)*turn(u.a,u.b,v.b)<=0&&turn(v.a,v.b,u.a)*turn(v.a,v.b,u.b)<=0)
     throw Error('Самопересечение полигона')
   }
  }
  if(!Math.abs(signedArea(shape)))throw Error('Нулевая площадь полигона')
 }
 // Ear clipping for simple contours. Indices preserve each vertex's own DEM height.
 function triangles(pts,local=false){
  const p=local?pts:polygonPlane(pts);
  const ids=p.map((_,i)=>i),out=[];
  if(signedArea(p)<0)ids.reverse();
  let budget=5000000;
  while(ids.length>2){
   const n=ids.length;
   let cut=false;
   for(let i=0;i<n;i++){
    const a=ids[(i+n-1)%n],b=ids[i],c=ids[(i+1)%n];
    if(turn(p[a],p[b],p[c])<=0)continue;
    const inside=ids.some(j=>{
     if(--budget<0)throw Error('Слишком сложный контур. Уменьшите число вершин');
     return j!==a&&j!==b&&j!==c&&turn(p[a],p[b],p[j])>=0&&turn(p[b],p[c],p[j])>=0&&turn(p[c],p[a],p[j])>=0
    });
    if(inside)continue;
    out.push([a,b,c]);
    ids.splice(i,1);cut=true;break
   }
   if(!cut)throw Error('Проверьте контур полигона')
  }
  return out
 }
 return {plane,orientation,profile,moveLocal,rotateLocal,imageProfile,ring,rotate,move,moveTo,reset,scale,center,bounds,validatePolygon,area,orient,pivot,solid,sphere,cross,triangles};
})();
if(typeof module!=='undefined')module.exports=Geo;
