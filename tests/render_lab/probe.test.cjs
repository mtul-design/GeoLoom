const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const {EventEmitter,once}=require('node:events');
const probe=fs.readFileSync(require.resolve('../../tools/render_lab/probe.js'),'utf8');

test('probe brackets both clocks, waits for idle queues and freezes counters before settling',async()=>{
 const bus=new EventEmitter(),gl={getExtension:()=>null,drawArrays(){}};
 let now=0,tick,load,result,moved=false;
 const map={
  getCanvas:()=>({getContext:()=>gl}),getSource(){},getPitch(){},getZoom(){},
  style:{tileManagers:{}},areTilesLoaded:()=>!moved,
  on:bus.on.bind(bus),off:bus.off.bind(bus),
  once:(name,fn)=>fn?bus.once(name,fn):once(bus,name),
  triggerRepaint(){queueMicrotask(()=>{now+=16;tick(now);bus.emit('render')})},
  easeTo(){
   moved=true;now+=120;tick(now);gl.drawArrays();bus.emit('move');bus.emit('moveend')
  }
 };
 const context={
  chrome:{webview:{postMessage:r=>result=r}},window:{addEventListener:(_,fn)=>load=fn},
  cfg:{trace:true,cold:true},localStorage:{},labRoute:()=>({}),atlasReady:true,map,
  document:{hasFocus:()=>true},options:{},__perfSnapshot:()=>({}),labDiagnostics:()=>()=>({}),
  performance:{now:()=>now},structuredClone,requestAnimationFrame:fn=>tick=fn,
  PerformanceObserver:class{observe(){} disconnect(){} takeRecords(){return [{duration:67}]}},
  activeTiles:1,activeDemTiles:0,tileQueue:[],demPending:new Map(),
  setTimeout(resolve,ms){
   now+=ms;
   if(now>=500)context.activeTiles=0;
   if(moved){gl.drawArrays();bus.emit('move')}
   resolve()
  }
 };
 vm.runInNewContext(probe,context);
 await load();
 assert.ok(result&&!result.error,result?.error);
 assert.equal(result.warm.initial.ms,800);
 assert.equal(result.settled,false);
 assert.equal(result.settleMs,10000);
 for(const clock of [result.times,result.raf]){
  assert.ok(clock[0]<=result.start);
  assert.ok(clock.at(-1)>=result.end);
 }
 assert.equal(result.events.move,2);
 assert.equal(result.glStats.drawArrays,2);
 assert.equal(result.long[0],67);
});
