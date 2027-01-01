const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('app/imagery.js','utf8');
const env={graphicsPreset:()=>({lodBias:0}),detailFactor:()=>1};
vm.runInNewContext(source.slice(source.indexOf('let ringMoving='),source.indexOf("map.on('movestart',()=>{ringMoving")),env);
test('50 km footprint keeps two finest levels across the date line',()=>{
 const tile={x:0,y:8192,z:14};
 const eye=lon=>[Math.sin(lon*Math.PI/180),0,Math.cos(lon*Math.PI/180)];
 for(const [lon,min] of [[179.99,14],[179.56,13],[179.53,7]]){
  assert.equal(env.nearCameraLevel(7,14,tile,eye(lon)),min);
 }
 assert.equal(env.nearCameraLevel(16,14,tile,eye(180)),16);
 assert.equal(env.nearCameraLevel(7,12,tile,eye(179.56)),11);
});
