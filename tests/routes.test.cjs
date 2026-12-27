'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../app/route.js'),'utf8');
function routes(){
 const calls=[];
 const map={getZoom:()=>11,fitBounds:b=>map.bounds=b};
 const ctx={map,innerWidth:1280,document:{createElement:()=>({setAttribute(){}})},$:()=>({}),setTimeout,clearTimeout,AbortController,
  fetch:async url=>{
   calls.push(url);
   return {ok:calls.length!==1,json:async()=>({code:'Ok',routes:[{
    geometry:{type:'LineString',coordinates:[[40,50],[40.01,50]]},distance:900,duration:60,legs:[]}]})}
  }};
 // Run the real requests and cache with only the DOM rendering stubbed.
 const api=vm.runInNewContext(source.slice(0,source.indexOf(' function setupMap()'))+`
  drawRoute=updateStatus=clearRouteLine=()=>{};
  return {state,cacheRoute,routeCache,fetchRoute,applyRoute,buildRouteLabels,fitRoute,overlaps};
 })(); Route`,{...ctx,notify(){}});
 return {...api,map,calls}
}
test('fallback not cached, Apply retries, total uses provider distance',async()=>{
 const r=routes();
 Object.assign(r.state,{open:true,points:[[40,50],[40.01,50]]});
 await r.fetchRoute(0,false);
 assert.equal(r.state.route.fallback,true);assert.equal(r.routeCache.size,0);
 r.applyRoute();
 await new Promise(resolve=>setTimeout(resolve,25));
 assert.equal(r.state.route.fallback,false);assert.equal(r.calls.length,3);
 assert.match(r.buildRouteLabels()[0].text,/900 м/);
 r.applyRoute();assert.equal(r.calls.length,3);
 r.cacheRoute('direct',{direct:true});assert.equal(r.routeCache.has('direct'),false);
});
test('route bounds, screen collisions and cache budget',()=>{
 const r=routes();
 r.state.route={geometry:{coordinates:[[179.9,1],[-179.9,2]]}};r.fitRoute();
 assert.ok(Math.abs(r.map.bounds[1][0]-r.map.bounds[0][0]-.2)<1e-8);
 const box={x:0,y:0,w:100,h:20};
 assert.ok(r.overlaps(box,{...box,x:90}));assert.ok(!r.overlaps(box,{...box,y:32}));
 for(let i=0;i<42;i++)r.cacheRoute(i,{coordinates:[1]});
 assert.equal(r.routeCache.size,40);
 for(let i=0;i<3;i++)r.cacheRoute('long'+i,{coordinates:{length:180000}});
 assert.equal(r.routeCache.size,2);
});
