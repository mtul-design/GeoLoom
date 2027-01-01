const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
test('rotating back and forth reuses a complete contour source',async()=>{
 const code=fs.readFileSync('app/contours.js','utf8');
 let writes=0,tiles;
 const source={setData(){writes++}};
 const ctx={map:{style:{_loaded:true},getSource:()=>source,fire(){}},demIndex:0,AbortController,
  contourActive:true,contourSerial:0,contourController:null,exportContourPlan:null,
  contourLastKey:'',contourLastCount:0,contourBlobUrl:'',perfInc(){},
  contourTiles:()=>({tiles,interval:20,step:2}),contourCacheGet:()=>({body:'',count:0})};
 vm.runInNewContext(code.slice(code.indexOf('async function updateContours'),code.indexOf('function scheduleContours')),ctx);
 for(const x of [1,2,1,2]){
  tiles=[[11,0,1],[11,x,1]];
  await ctx.updateContours();
 }
 assert.equal(writes,2);
});
