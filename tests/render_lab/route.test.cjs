const test=require('node:test'), assert=require('node:assert/strict');
const route=require('../../tools/render_lab/route.js');
test('out and back follows time and preserves pitch',()=>{
 const start=route('pan',0,58),end=route('pan',1,58);
 assert.deepEqual(end,start);
 assert.equal(start.pitch,58);
 assert.equal(route('pan',.5,58).center[0],42.5);
 assert.equal(route('tilt',.5,60).pitch,0);
 assert.equal(route('zoom',.5,40).zoom,13);
 assert.equal(route('orbit',.5,75).bearing,90);
});

test('flight traces a continuous 47 km loop over the Caucasus',()=>{
 let km=0,prev=route('flight',0,58);
 for(let i=1;i<=360;i++){
  const p=route('flight',i/360,58);
  const step=Math.hypot((p.center[0]-prev.center[0])*80.95,(p.center[1]-prev.center[1])*111.32);
  assert.ok(step>.129&&step<.133);
  assert.ok(Math.abs(p.bearing-prev.bearing)<2);
  assert.ok(p.pitch>=52&&p.pitch<=64);
  km+=step;prev=p
 }
 assert.ok(km>47&&km<47.3);
 assert.deepEqual(prev.center,route('flight',0,58).center);
 assert.ok(route('flight',.25,58).zoom!==route('flight',.75,58).zoom)
});

test('northwest starts at Elbrus and flies 35 km with a shallow viewing angle',()=>{
 const a=route('northwest',0,58),b=route('northwest',1,58);
 assert.deepEqual(a.center,[42.439,43.355]);
 assert.ok(b.center[0]<42.14&&b.center[1]>43.57);
 assert.ok(Math.abs(Math.hypot((a.center[0]-b.center[0])*80.95,(a.center[1]-b.center[1])*111.32)-35)<.1);
 for(let i=0;i<=100;i++){
  const p=route('northwest',i/100,58);
  assert.ok(p.pitch>=81&&p.pitch<=85);
  assert.equal(p.bearing,-45)
 }
});
