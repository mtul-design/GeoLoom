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
 const added=api.addFile({name:'one.png',type:'image/png',size:10});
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
 assert.ok(items.has(rec.id)); assert.equal(api.list().length,1);
 assert.equal(await api.remove(rec.id),false);
 assert.equal(api.list().length,1);assert.ok(items.has(rec.id));
 abort=false;assert.equal(await api.remove(rec.id),true);
 assert.equal(items.size,0);assert.equal(api.list().length,0);
});
