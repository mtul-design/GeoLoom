'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const idw = require('../app/analysis-core.js');
const settings = {step:50,interval:5,palette:'thermal',mode:'both',labels:true,opacity:70};
const samples = [['a',-.01,0,10],['b',0,.01,20],['c',.01,0,30],['d',0,-.01,40]];
const pins = samples.map(([id,x,y,value])=>({id,pts:[[x,y]],name:id,kind:'pin',value,
 folderId:'f1',layerId:'l1',typeId:'temp',hidden:id==='c'}));
const rows = [...pins,
 {...pins[0],id:'e',folderId:'f2',value:999},
 {...pins[1],id:'f',typeId:'wet',value:90},
 {...pins[0],id:'g',deleted:true,value:88},
 {...pins[1],id:'h',typeId:null,value:null}];
const folder = {id:'f1',name:'Июль',layerId:'l1'};
const source = {folderId:'f1',layerId:'l1',typeId:'temp',points:samples};

test('П4. Только измерения указанной папки, скрытые входят, чужие и удалённые исключены',()=>{
 const group=idw.select(rows,folder,'temp',r=>!r.hidden);
 assert.deepEqual(group.points,samples);
 assert.equal(group.hidden,1);
 assert.equal(group.excluded,3);
 assert.throws(()=>idw.checkSelection([pins[1],rows[4]],folder),/папк/);
 assert.throws(()=>idw.checkSelection([pins[1],rows[5]],folder),/тип/);
 assert.throws(()=>idw.checkSelection([],null),/папк/);
 assert.equal(idw.checkSelection([pins[1],pins[3]],folder),'temp');
});

test('П4. IDW в центре и в каждом узле, с поправкой на широту',()=>{
 assert.ok(Math.abs(idw.valueAt(samples,0,0)-25)<.01);
 for(const [,lon,lat,v] of samples)assert.equal(idw.valueAt(samples,lon,lat),v);
 // At latitude 60° one degree east is half as far as one degree north.
 const north=[['e',.01,60,10],['w',-.01,60,10],['n',0,60.01,0],['s',0,59.99,0]];
 assert.ok(Math.abs(idw.valueAt(north,0,60)-8)<.001);
 assert.equal(idw.valueAt(samples,.009,.009),null);
});

test('П5. Три режима. Изолинии с шагом 5, связные пути и прозрачная граница',()=>{
 for(const mode of ['color','lines','both']){
  const progress=[];
  const result=idw.compute(samples,{...settings,mode},p=>progress.push(p));
  assert.equal(!!result.pixels,mode!=='lines');
  if(result.pixels){
   assert.equal(result.pixels[3],0);
   assert.equal(result.pixels[4*Math.floor(result.width*result.height/2)+3],255);
  }
  assert.equal(progress.at(-1),100);
  if(mode==='color'){assert.equal(result.lines.length,0);continue}
  assert.deepEqual([...new Set(result.lines.map(l=>l.level))],[15,20,25,30,35]);
  assert.ok(result.lines.some(l=>l.pts.length>10));
  for(const {pts} of result.lines)for(const [x,y] of pts)assert.ok(Math.abs(x)+Math.abs(y)<=.01000000001);
 }
});

test('П5. Отказ до запуска для плохих входов и чрезмерных вычислений',()=>{
 const plan=(points,options={})=>idw.plan(points,{...settings,...options});
 assert.throws(()=>plan(samples.slice(0,2)),/три/);
 assert.throws(()=>plan([samples[0],samples[2],['i',0,0,20]]),/прямой/);
 assert.throws(()=>plan([samples[0],samples[2],['i',179.999,0,20],['j',-179.999,1,21]]),/180/);
 assert.throws(()=>plan([...samples,['duplicate',-.01,0,22]]),/a.*duplicate/);
 assert.equal(plan([...samples,['duplicate',-.01,0,10]]).unique.length,4);
 assert.throws(()=>plan(samples,{step:0}),/шаг/i);
 assert.throws(()=>plan(samples,{interval:-1}),/шаг/i);
 assert.throws(()=>plan(samples,{step:.0001}),/увеличьте шаг/i);
 assert.throws(()=>plan(samples,{interval:.00001}),/увеличьте шаг/i);
 assert.match(plan(samples,{interval:100}).warning,/уменьшите шаг/i);
});

test('П5. Постоянное поле без изолиний сохраняет однотонную поверхность',()=>{
 const points=samples.map(p=>[...p.slice(0,3),0]);
 assert.match(idw.plan(points,settings).warning,/постоян/i);
 const result=idw.compute(points,{...settings,mode:'lines'});
 assert.equal(result.lines.length,0);
 const colors=new Set(new Uint32Array(result.pixels.buffer));
 assert.equal(colors.size,2);
 assert.ok(colors.has(0));
});

test('П5. Шаг не теряет уровни при малом разбросе относительно значения',()=>{
 const values=[1e15,1e15+1,1e15+2,1e15+3];
 const points=samples.map((p,i)=>[...p.slice(0,3),values[i]]);
 assert.deepEqual(idw.plan(points,{...settings,interval:1}).levels,[1e15+1,1e15+2]);
 const decimals=samples.map((p,i)=>[...p.slice(0,3),[.1,.2,.3,.4][i]]);
 assert.deepEqual(idw.plan(decimals,{...settings,interval:.1}).levels,[.2,.3]);
});

test('П5. Перенос, значение и состав требуют обновления, имя, цвет и порядок — нет',()=>{
 const status=(r,f=folder)=>idw.status(source,r,f);
 assert.equal(status(rows.map(p=>({...p,color:'#123456'})).reverse(),{...folder,name:'Декабрь'}),'');
 for(const changed of [{folderId:'f2'},{typeId:'wet'},{value:5},{pts:[[0,0]]},{deleted:true}]){
  assert.match(status([{...rows[0],...changed},...rows.slice(1)]),/пересчёт/);
 }
 assert.match(status(rows,null),/удалён/);
});
