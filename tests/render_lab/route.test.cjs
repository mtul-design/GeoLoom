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
