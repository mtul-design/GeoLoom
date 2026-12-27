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
test('snapping skips transparent, hidden and globe-occluded points and reuses projections',()=>{
 let projections=0;
 const run=project({map:{on(){},project(){projections++;return {x:100,y:100}},transform:{isLocationOccluded:p=>p[0]===3}},
  innerWidth:900,innerHeight:500,$:()=>({checked:true}),maplibregl:{LngLat:{convert:p=>p}}});
 const editor=src('editor');
 run('const snapEnabled=true,vertexMode=()=>false;'+editor.slice(editor.indexOf('let snapGrid='),editor.indexOf('function onDraftStart')));
 run("rows=[0,1,2,3].map(i=>({...item('pin',[[i,0]],String(i)),opacity:i===1?0:100,hidden:i===2}))");
 for(let i=0;i<5;i++)assert.equal(run('nearestSnap(null,{x:103,y:100}).label'),'0');
 assert.equal(projections,1);
 assert.equal(run('nearestSnap(null,{x:113,y:100})'),null)
});
test('native source links are allowed exactly and require user initiation',()=>{
 const host=fs.readFileSync(require.resolve('../desktop/Program.cs'),'utf8');
 const links=src('menus').match(/https:\/\/(?:opentopomap.org|carto.com|www.arcgis.com)\//g);
 assert.equal(links.length,4);
 for(const url of links)assert.ok(host.includes('"'+url+'"'));
 assert.match(host,/e\.IsUserInitiated && \(sources\.Contains\(e\.Uri\)/)
});
