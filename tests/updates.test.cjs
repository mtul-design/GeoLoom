const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function page(extra={}) {
 const source=fs.readFileSync(require.resolve('../app/update.js'),'utf8');
 const controls={}, commands=[], listeners={}, storage=new Map();
 function element() {
  const events={};
  return {classList:{toggle(){}},addEventListener:(name,fn)=>events[name]=fn,
   click:()=>events.click(),append(){},after(){},before(){},parentElement:{append(){}},style:{}};
 }
 const doc={documentElement:{dataset:{}},getElementById:id=>controls[id]??=element(),
  createElement:()=>element(),querySelector:()=>null,readyState:'complete'};
 const bridge={postMessage:msg=>commands.push(msg),addEventListener:(name,fn)=>listeners[name]=fn};
 const info={version:'1.0.8',host:true,build:23,revision:'abc12345',updateChannel:'Development',canInstall:true,...extra};
 vm.runInNewContext(source,{window:{__geoLoomAppInfo:info,chrome:{webview:bridge}},document:doc,
  options:{updateFrequency:'manual'},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
 return {controls,commands,send:(status,latest)=>listeners.message({data:{type:'update',status,latest,message:status}})};
}
test('manual checks, authenticated host metadata and explicit install',()=>{
 const {controls:c,commands,send}=page();
 assert.match(c.appVersionMeta.textContent,/Development/);
 assert.match(c.appVersionMeta.textContent,/abc12345/);
 assert.equal(commands.at(-1).action,'resume');
 c.updateCheck.click();
 assert.equal(commands.at(-1).action,'check');
 const r={Version:'1.0.8',Build:24,Notes:'<img onerror=alert()>',Size:1234,Tag:'v1.0.8-development.24'};
 send('available',r);
 assert.match(c.updateTitle.textContent,/24/);
 assert.equal(c.updateNotes.textContent,r.Notes);
 c.updateInstall.click();
 assert.equal(commands.at(-1).action,'download');
 send('ready',r);
 assert.equal(commands.at(-1).action,'download');
 c.updateInstall.click();
 assert.equal(commands.at(-1).action,'install');
 assert.deepEqual(Object.keys(commands.at(-1)).sort(),['action','type']);
});
test('unsigned builds cannot install',()=>{
 const {controls:c,commands}=page({canInstall:false});
 assert.ok(c.updateCheck.disabled);
 assert.equal(commands.length,0);
});
