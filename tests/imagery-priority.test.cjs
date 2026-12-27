'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

// Use real protocol handlers, LRU, queue and counters, with a stationary map
// and a controllable network. Camera coordinates below are already Mercator.
function scene(){
 const events={},starts=[],timers=new Map(),protocols={};
 let now=0,timerId=0;
 const map={
  on(event,fn){(events[event]??=[]).push(fn)},
  fire(event){for(const fn of events[event])fn()},
  getCenter:()=>({x:.5,y:.5}),getZoom:()=>10,isMoving:()=>false,getLayer:()=>null
 };
 const env={
  map,orbit:null,AbortController,atob,DOMException,Response,performance:{now:()=>now},
  maplibregl:{addProtocol(id,fn){protocols[id]=fn},MercatorCoordinate:{fromLngLat:p=>p}},
  setTimeout(fn,delay){timers.set(++timerId,{fn,due:now+delay});return timerId},
  clearTimeout(id){timers.delete(id)},requestAnimationFrame:fn=>env.setTimeout(fn,16),
  desktopBudget:false,validCacheLimit:x=>x,options:{cacheLimit:500},graphicsPreset:()=>({}),
  preferences:{satelliteMode:'esri'},baseNames:{},extraBaseMaps:['opentopo','esriTopo'],$:()=>({}),navigator:{},
  document:{readyState:'loading',addEventListener(){},hidden:false,getElementById(){},querySelector(){}},
  ResizeObserver:class {observe(){}},addEventListener(){},loadLibrary(){},mapReady:new Promise(()=>{})
 };
 env.window=env;
 const ctx=vm.createContext(env),run=script=>vm.runInContext(script,ctx);
 for(const name of ['logs.js','imagery.js'])run(fs.readFileSync(path.join(__dirname,'../app',name),'utf8'));
 env.fetch=(url,init)=>{
  starts.push({url,...init});
  return Promise.resolve(new Response(new Uint8Array(6000)))
 };
 function tick(ms){
  now+=ms;
  for(const [id,t] of timers)if(t.due<=now){timers.delete(id);t.fn()}
 }
 return {run,map,env,tick,starts,timers,protocols}
}

for(const target of ['center','orbit'])test('rerank across the antimeridian at the '+target,async()=>{
 const {run,map,env,tick,starts}=scene();
 run('activeTiles=24');
 const atCenter=env.readHD('10/512/512',new AbortController().signal,'auto');
 const across=env.readHD('10/1023/511',new AbortController().signal,'auto');
 map.getCenter=()=>({x:target==='center'?.0001:.4,y:.5});
 if(target==='orbit')env.orbit={ll:{x:.0001,y:.5}};
 map.fire('move');map.fire('render');tick(16);
 run('activeTiles=23;drainTiles()');
 assert.match(starts[0].url,/\/10\/511\/1023$/);
 await Promise.all([atCenter,across])
});

test('old visible requests survive continuous arrivals, stale speculation expires',async()=>{
 const {run,env,tick,starts,timers}=scene();
 run('activeTiles=26');
 const read=(key,p,role)=>env.readHD(key,new AbortController().signal,p,role);
 const old=read('11/1/1','auto');
 const stale=read('11/2/2','auto','forecast').catch(e=>e.name);
 const warm=read('11/3/3','low','warm').catch(e=>e.name);
 tick(1600);
 const fresh=read('11/1024/1024','auto');
 run('activeTiles=23;drainTiles()');
 assert.match(starts[0].url,/\/11\/1\/1$/);
 assert.deepEqual(await Promise.all([stale,warm]),['AbortError','AbortError']);
 await Promise.all([old,fresh]);
 assert.equal(starts.length,2);
 assert.equal(run('hdPending.size+tileQueue.length'),0);
 assert.equal(timers.size,0)
});

test('moveend wakes a waiting warm request after a slow frame',async()=>{
 const {run,map,env,tick,starts}=scene();
 map.isMoving=()=>true;
 run('frameMs=60');
 const warm=env.readHD('11/4/4',new AbortController().signal,'low','warm');
 assert.equal(starts.length,0);
 map.isMoving=()=>false;
 map.fire('moveend');map.fire('render');tick(16);
 assert.equal(starts.length,1);
 await warm
});

test('strict Sentinel blocks a late Esri request before it starts',async()=>{
 const {run,env,starts,protocols}=scene();
 run('activeTiles=24');
 const late=protocols.hd({url:'hd://11/4/4'},new AbortController()).catch(e=>e.name);
 env.preferences.satelliteMode='sentinel';
 run('activeTiles=0;drainTiles()');
 assert.equal(starts.length,0);
 assert.equal(await late,'AbortError');
 assert.equal(run('hdPending.size+tileQueue.length'),0)
});

for(const guard of ['hidden','saveData','2g'])test(guard+' blocks stale forecasts but keeps visible subscribers',async()=>{
 const {run,env,starts}=scene();
 run('activeTiles=26');
 const key='12/1/1',read=(k,p,role)=>env.readHD(k,new AbortController().signal,p,role);
 const forecast=read(key,'high','forecast').catch(e=>e.name);
 const other=read('12/1/2','auto','forecast').catch(e=>e.name);
 if(guard==='hidden')env.document.hidden=true;
 else env.navigator.connection={saveData:guard==='saveData',effectiveType:guard};
 run('activeTiles=0;drainTiles()');
 assert.equal(starts.length,0);
 const visible=read(key,'auto');
 assert.equal((await visible).byteLength,6000);
 assert.equal(starts.length,1);
 assert.deepEqual(await Promise.all([forecast,other]),['AbortError','AbortError'])
});

test('a synchronous network error releases the slot and the next request can recover',async()=>{
 const {run,env}=scene();
 const fetch=env.fetch;
 env.fetch=()=>{throw new Error('unavailable')};
 const read=()=>env.readHD('11/12/14',new AbortController().signal,'auto');
 await assert.rejects(read(),/unavailable/);
 assert.equal(run('activeTiles+hdPending.size'),0);
 env.fetch=fetch;
 assert.equal((await read()).byteLength,6000)
});

test('urgent arrivals cannot keep an aged visible tile out of all regular slots',async()=>{
 const {run,env,tick,starts}=scene();
 run('activeTiles=26');
 const old=env.readHD('11/1/1',new AbortController().signal,'auto');
 tick(1600);
 const fresh=env.readHD('11/1024/1024',new AbortController().signal,'high','forecast');
 // Filling every newly freed extra slot with high would keep activeTiles
 // above the regular limit forever under sustained high demand.
 run('activeTiles=25;drainTiles()');
 assert.equal(starts.length,0);
 run('activeTiles=24;drainTiles()');
 assert.equal(starts.length,0);
 run('activeTiles=23;drainTiles()');
 assert.match(starts[0].url,/\/11\/1\/1$/);
 assert.equal(starts[1].priority,'high');
 await Promise.all([old,fresh])
});

test('queue measures sharing, promotions and wait time across resets',async()=>{
 const {run,env,tick}=scene();
 run('activeTiles=26');
 const key='10/123/123',read=(p,role)=>env.readHD(key,new AbortController().signal,p,role);
 const warm=read('low','warm'),visible=read('auto');
 tick(140);
 run('activeTiles=0;drainTiles()');
 await Promise.all([warm,visible]);
 const q=env.__perfSnapshot().queue;
 assert.equal(q.waitP95Ms,140);
 assert.equal(q.shared,1);
 assert.equal(q.promoted,1);
 assert.equal(q.started,1);
 assert.equal(env.__perfReset().queue.waitP95Ms,0)
});

test('a cache exception settles every subscriber and releases pending state',async()=>{
 const {run,env}=scene();
 env.reservePut=()=>{throw Error('cache error')};
 const read=()=>env.readHD('11/12/14',new AbortController().signal,'auto');
 await Promise.all([assert.rejects(read(),/cache error/),assert.rejects(read(),/cache error/)]);
 assert.equal(run('activeTiles+hdPending.size'),0)
});
