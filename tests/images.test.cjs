'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
function images(){
 const window={indexedDB:{open(){return window.pending={}}}};
 const document={getElementById:()=>null,createElement:()=>({
  getContext:()=>({drawImage(){}}),toDataURL:()=>'data:image/png;base64,QQ=='
 })};
 const ctx={window,document,setTimeout,clearTimeout,URL:{createObjectURL:()=>'',revokeObjectURL(){}},
  Image:class {set src(v){this.width=100;this.height=100;this.onload()}}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../app/image-overlay.js'),'utf8'),ctx);
 return window;
}
test('image add waits for database, abort keeps record, retry removes it',async()=>{
 const w=images(),api=w.ImageOverlay,items=new Map();
 let abort=true;
 const png=Buffer.alloc(24);
 png.write('89504e470d0a1a0a0000000d49484452',0,'hex');
 png.writeUInt32BE(100,16);png.writeUInt32BE(100,20);
 const added=api.addFile(new Blob([png],{type:'image/png'}));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(api.list().length,0);
 w.pending.result={transaction(){
  const tx={objectStore:()=>({
   getAll(){const query={result:[]};queueMicrotask(()=>query.onsuccess());return query},
   put(rec){items.set(rec.id,rec);queueMicrotask(()=>tx.oncomplete())},
   delete(id){if(abort)queueMicrotask(()=>tx.onabort());else{items.delete(id);queueMicrotask(()=>tx.oncomplete())}}
  })};return tx
 }};
 w.pending.onsuccess();
 const rec=await added;
 png.writeUInt32BE(1000000,16);
 assert.equal(await api.addFile(new Blob([png],{type:'image/png'})),null);
 assert.equal(await api.addFile(new Blob([png],{type:'image/jpeg'})),null);
 const before=api.list()[0].corners;
 assert.equal(await api.update(rec.id,{corners:[[0,0],[0,0],[0,0],[0,0]]}),null);
 assert.deepEqual(api.list()[0].corners,before);
 const quad=[[-1,1],[-0.5,1],[-0.5,0.5],[-1,0.5]];
 assert.ok(await api.update(rec.id,{corners:quad}));
 assert.equal(JSON.stringify(api.list()[0].corners),JSON.stringify(quad));
 assert.equal(api.coordinatesFor({center:[0,0],width:100,height:200,widthKm:10000}),null);
 assert.equal(api.coordinatesFor({center:[179,0],width:100,height:100,widthKm:1000}),null);
 const legacy=api.coordinatesFor({center:[0,80],width:100,height:200,widthKm:500});
 assert.ok(legacy&&legacy.length===4&&legacy.every(([x,y])=>Math.abs(x)<=180&&Math.abs(y)<=85.051129+1e-9));
 assert.ok(items.has(rec.id)); assert.equal(api.list().length,1);
 assert.equal(await api.remove(rec.id),false);
 assert.equal(api.list().length,1);assert.ok(items.has(rec.id));
 abort=false;assert.equal(await api.remove(rec.id),true);
 assert.equal(items.size,0);assert.equal(api.list().length,0);
});
