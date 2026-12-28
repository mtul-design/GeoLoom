'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const geo=require('../app/geometry.js');
const near=(x,y,tol=1e-7)=>assert.ok(Math.abs(x-y)<tol,`${x} ≠ ${y}`);
const center=[37.618423,55.751244];
const rect={kind:'rectangle',pts:[center],width:80,depth:20};
const cylinder={kind:'circle',threeD:true,pts:[center],base:60,size:10,height:40};
const m=111195.080234;
const east=m*Math.cos(center[1]*Math.PI/180);

test('east and north are metric, angle is right-handed; no input mutation',()=>{
 const moved=geo.move(rect,'X',10);
 const row=geo.rotate(moved,'Z',30);
 near((geo.center(row)[0]-center[0])*east,10);
 assert.equal(geo.center(row)[1],center[1]);
 const outline=geo.ring(row);
 assert.deepEqual(outline[0],outline[4]);
 const dx=(outline[1][0]-outline[0][0])*east,dy=(outline[1][1]-outline[0][1])*m;
 near(Math.hypot(dx,dy),80,.001);
 near(Math.atan2(dy,dx)*180/Math.PI,30,.001);
 near(geo.area(outline),1600,.01);
 near((geo.move(rect,'Y',10).pts[0][1]-center[1])*m,10);
 assert.equal(rect.angle,undefined);
 assert.deepEqual(geo.reset(row).pts,moved.pts);
});

test('preserves legacy corner radius, pentagon and independent prism height',()=>{
 const square={...cylinder,kind:'square'};
 const [w,d]=geo.bounds(square);
 near(w,14.14213562,.001);near(d,w,.001);
 near(geo.pivot(square),80);
 near(geo.pivot({...square,cube:true,height:10*Math.SQRT2}),67.07106781);
 assert.equal(geo.ring({...square,kind:'pentagon'}).length,6);
 assert.equal(geo.ring({...square,kind:'ngon',sides:64}).length,65);
 near(geo.bounds({...rect,kind:'ellipse'})[0],80,.001);
});

test('laying cylinder on its side keeps pivot, moves lowest point and changes footprint',()=>{
 const horizontal=geo.rotate(cylinder,'X',90);
 near(geo.pivot(horizontal),80);
 near(horizontal.base,70);
 const [w,d]=geo.bounds(horizontal);
 near(w,20,.001);near(d,40,.001);
 near(geo.area(geo.ring(horizontal)),800,.01);
 near(geo.reset(horizontal).base,60);
 near(geo.move(horizontal,'Z',-7).base,63);
 near(geo.rotate(horizontal,'X',90).base,60);
 const [x,y,z]=geo.orient(horizontal,[0,0,1]);
 near(x,0);near(y,-1);near(z,0);
});

test('rotations compose on world axes and survive JSON with unit length',()=>{
 let row={...rect,threeD:true,height:30,base:-4};
 row=geo.rotate(geo.rotate(row,'Y',90),'Z',90);
 const [x,y,z]=geo.orient(JSON.parse(JSON.stringify(row)),[0,0,1]);
 near(x,0);near(y,1);near(z,0);
 for(let i=0;i<500;i++)row=geo.rotate(row,'XYZ'[i%3],.3);
 near(Math.hypot(...row.q),1,1e-14);
 near(geo.pivot(row),11);
 near(geo.reset(row).base,-4);
});

test('free vertices move/rotate as a group around bbox, scale preserves the center',()=>{
 const row={kind:'polygon',pts:[[-1,-1],[1,-1],[1,1],[-1,1]]};
 const small=geo.scale(row,30,60);
 assert.deepEqual(geo.center(small),[0,0]);
 near(geo.area(small.pts),1800);
 const turned=geo.rotate(small,'Z',90);
 near(geo.bounds(turned)[0],60);
 near(geo.bounds(turned)[1],30);
 assert.equal(geo.ring(turned).length,5);
 const path={kind:'path',pts:[[179.5,50],[-179.5,52],[179.8,53]]};
 assert.deepEqual(geo.center(path),[180,51.5]);
 const line=geo.move({kind:'line',pts:[[-1,0],[1,0]]},'X',100);
 near(geo.center(line)[0]*m,100);
});

test('polygon validation rejects bowties, touching, overlaps, degeneracy and invalid positions',()=>{
 for(const pts of [[],[[1,1],[2,2],[3,3]],[[0,0],[2,2],[0,2],[1,0]],
  [[0,0],[2,0],[2,2],[1,0],[0,2]],[[0,0],[2,0],[1,0],[2,2]],
  [[1,1],[1,2],[2,1],[1,1]],[[0,0],[0,1],[Infinity,0]]]){
  assert.throws(()=>geo.validatePolygon(pts));
 }
 geo.validatePolygon([[0,0],[1,0],[2,0],[2,2],[1,1],[0,2]]);
});

test('bad dimensions, directions and quaternion rejected',()=>{
 for(const size of [0,-1,Infinity,NaN])assert.throws(()=>geo.ring({...cylinder,size}));
 assert.throws(()=>geo.ring({...cylinder,q:[0,0,0,0]}));
 assert.throws(()=>geo.rotate(rect,'X',90));
 assert.throws(()=>geo.move(rect,'Y',NaN));
 assert.throws(()=>geo.ring({...cylinder,kind:'ngon',sides:65}));
});

test('raised concave polygon has no fill over its notch in either winding',()=>{
 const pts=[[0,0],[1,0],[2,0],[2,2],[1,1],[0,2]];
 for(const ring of [pts,pts.slice().reverse()]){
  let total=0;
  for(const tri of geo.triangles(ring)){
   const [[a,b],[c,d],[e,f]]=tri.map(i=>ring[i]);
   total+=Math.abs((c-a)*(f-b)-(d-b)*(e-a))/2;
  }
  near(total,3);
 }
});

test('spherical polygon area matches exact formula and survives moves across latitudes',()=>{
 const sq=[[0,0],[1,0],[1,1],[0,1]];
 const exact=geo.area(sq);
 // Top edge follows a great circle, not a parallel.
 const angle=Math.PI/180;
 const expected=2*Math.atan(Math.tan(angle/2)*Math.sin(angle))*6371008.8**2;
 near(exact,expected,Math.abs(expected)*1e-5);
 const poly={kind:'polygon',pts:[[30,10],[30.01,10],[30.01,10.008],[30.004,10.006],[30,10.003]]};
 const before=geo.area(poly.pts),w0=geo.bounds(poly)[0],d0=geo.bounds(poly)[1];
 const moved=geo.move(poly,'Y',4000000);
 const lat=geo.center(moved)[1];
 assert.ok(lat>45&&lat<50,`lat ${lat}`);
 near(geo.area(moved.pts)/before,1,2e-3);
 near(geo.bounds(moved)[0]/w0,1,.02);
 near(geo.bounds(moved)[1]/d0,1,.02);
 // Antimeridian polygon keeps the same area as an identical nearby box.
 const anti=geo.area([[179.99,-10],[-179.99,-10],[-179.99,-10.01],[179.99,-10.01]]);
 const nearby=geo.area([[0,-10],[0.02,-10],[0.02,-10.01],[0,-10.01]]);
 near(anti/nearby,1,2e-3);
});

test('upside-down and sideways bodies have valid projected GIS outlines',()=>{
 for(const axis of ['X','Y','Z'])for(const angle of [90,180,270]){
  for(const body of [cylinder,{...rect,threeD:true,height:40,base:0}]){
   const pts=geo.ring(geo.rotate(body,axis,angle)).slice(0,-1);
   geo.validatePolygon(pts);
   if(body.kind==='rectangle'||axis!=='Z'&&angle!==180)assert.equal(pts.length,4)
  }
 }
});

test('polar caps, winding, antimeridian and exact spherical octant',()=>{
 const north=[[0,80],[120,81],[-120,81]];
 const a=geo.area(north);
 assert.ok(a>1e12&&a<4e12);
 for(const pts of [north,north.map(([x,y])=>[x,-y]),north.slice().reverse(),north.concat([north[0]])])
  near(geo.area(pts)/a,1,1e-12);
 geo.validatePolygon([[0,80],[120,80],[-120,80]]);
 near(geo.area([[0,0],[90,0],[0,90]])/(Math.PI/2*6371008.8**2),1,1e-12);
 const ring=[[179,0],[-179,2],[178,4],[-179,6],[176,7],[176,0]];
 near(geo.area(ring)/geo.area(ring.map(([x,y])=>[x<0?x+180:x-180,y])),1,1e-12);
});
test('rigid transfer preserves all pairwise distances and area of an asymmetric polygon',()=>{
 const r={kind:'polygon',pts:[[0,50],[2,50],[.8,51],[0,52]]};
 const chord=([x,y],[a,b])=>Math.sin((y-b)*Math.PI/360)**2+
  Math.cos(y*Math.PI/180)*Math.cos(b*Math.PI/180)*Math.sin((x-a)*Math.PI/360)**2;
 for(const [axis,d] of [['Y',3000000],['X',12500000]]){
  const moved=geo.move(r,axis,d);
  geo.validatePolygon(moved.pts);
  near(geo.area(moved.pts)/geo.area(r.pts),1,1e-11);
  r.pts.forEach((p,i)=>r.pts.forEach((q,j)=>near(chord(p,q),chord(moved.pts[i],moved.pts[j]),1e-15)));
 }
});
