'use strict';
const fs=require('node:fs'),vm=require('node:vm');
const assert=require('node:assert/strict'),test=require('node:test');
const src=f=>fs.readFileSync(require.resolve('../app/'+f+'.js'),'utf8');
function project(extra={}){
 const ctx=vm.createContext({window:{addEventListener(){}},crypto:require('node:crypto'),Geo:require('../app/geometry.js'),...extra});
 vm.runInContext(src('project')+'\n'+src('features'),ctx);
 return s=>vm.runInContext(s,ctx)
}
test('default, stored legacy and explicit polygon alpha survive GeoJSON',()=>{
 const run=project();
 run("const poly=item('polygon',[[0,0],[1,0],[0,1]],'T')");
 assert.equal(run('rowFillAlpha(poly)'),.32);
 assert.equal(run('poly.strokeOpacity'),100);
 for(const fill of [0,32,50,100]){
  const row=run('parseImport(feature({...poly,fillOpacity:'+fill+',strokeOpacity:73}))[0]');
  assert.equal(row.fillOpacity,fill);assert.equal(row.strokeOpacity,73)
 }
 run('const old={...poly,opacity:65};delete old.fillOpacity;delete old.strokeOpacity;loadProject(JSON.stringify({version:3,book,rows:[old]}))');
 assert.equal(run('rows[0].fillOpacity'),65);assert.equal(run('rows[0].strokeOpacity'),65);
 assert.equal(run('parseImport(feature(old))[0].fillOpacity'),65);
 assert.throws(()=>run('parseImport(feature({...poly,fillOpacity:101}))'));
});
test('native source links are allowed exactly and require user initiation',()=>{
 const host=fs.readFileSync(require.resolve('../desktop/Program.cs'),'utf8');
 const openLinks=[...src('open-layers').matchAll(/url:'(https:\/\/[^']+)'/g)].map(match=>match[1]);
 const libraryLinks=[...src('layers-ui').matchAll(/url: '(https:\/\/[^']+)'/g)].map(match=>match[1]);
 assert.equal(openLinks.length,14);
 for(const url of new Set([...openLinks,...libraryLinks]))assert.ok(host.includes('"'+url+'"'),url);
 assert.match(host,/e\.IsUserInitiated && \(sources\.Contains\(e\.Uri\)/)
});
