const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../tools/shortbread-rivers.js'), 'utf8');
const classify = vm.runInNewContext(source + '\ngeoRiverBanks');

function layer(...rows) {
 return {extent:4096, length:rows.length, feature:i=>rows[i]};
}
function bank(y,height,way_area,kind='water') {
 return {properties:{kind,way_area},loadGeometry:()=>[[
  {x:50,y},{x:350,y},{x:350,y:y+height},{x:50,y:y+height},{x:50,y}
 ]]};
}
function axis(y,kind='river') {
 return {properties:{kind},loadGeometry:()=>[[{x:50,y},{x:350,y}]]};
}
test('Only generic water along a river is reclassified; lakes, reservoirs and canals stay separate',()=>{
 const banks=layer(bank(100,30,1),bank(200,30,2),bank(300,30,3,'reservoir'),
  bank(400,30,4),bank(500,200,5),bank(800,30,6),bank(900,30,7));
 const labels=layer({properties:{way_area:1,name:'River'}},{properties:{way_area:2,name:'Lake'}});
 classify({water_polygons:banks,water_polygons_labels:labels,
  water_lines:layer(axis(115),axis(215),axis(315),axis(415,'canal'),axis(600),axis(915)),
  water_lines_labels:layer({properties:{kind:'river',name:'River'}})});
 assert.deepEqual([...banks.geoRiverIndices],[0,6]);
 assert.deepEqual([...labels.geoRiverAreas],[1]);
});
