const test=require('node:test'),assert=require('node:assert/strict'),g=require('../app/geometry.js');
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' != '+y);
const polygon={kind:'polygon',pts:[[0,0],[.002,0],[.002,.001],[.001,.001],[.001,.002],[0,.002]]};
test('local translation and rotation share the tilted frame',()=>{
 const r={kind:'rectangle',width:10,depth:20,height:30,pts:[[0,0]],threeD:true};
 const tilted=g.rotateLocal(r,'X',90);
 near(g.moveLocal(tilted,'Y',10).base,tilted.base+10);
 const turned=g.rotateLocal(tilted,'Z',90);
 near(g.orient(turned,[1,0,0])[2],1);
 near(g.pivot(turned),g.pivot(r));
 const flat=g.moveLocal({...r,threeD:false,angle:90},'X',10);
 near(flat.pts[0][0],0);assert.ok(flat.pts[0][1]>0);
});
test('concave prism retains contour and local dimensions',()=>{
 const p={...polygon,threeD:true,height:30};
 for(const pts of [p.pts,p.pts.slice().reverse()]){
  const body={...p,pts};
  assert.equal(g.solid(body).length,12);
  assert.equal(g.triangles(g.profile(body),true).length,4);
  const turned=g.rotateLocal(body,'X',30);
  assert.deepEqual(turned.pts,pts);
  near(g.pivot(turned),15);
 }
 const rotated=g.rotate(polygon,'Z',37);
 g.center(rotated).forEach((v,i)=>near(v,g.center(polygon)[i]));
 const scaled=g.scale(rotated,120,70);
 g.bounds(scaled,true).forEach((v,i)=>near(v,[120,70][i]));
});
