const fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync('app/atlas.js','utf8');
let ids=['sea','land','overview','lakes','rivers','cities','emodnet','editor-scene'];
const map={style:{},getLayer:id=>ids.includes(id),getLayersOrder:()=>ids.slice(),moveLayer(id,before){ids.splice(ids.indexOf(id),1);ids.splice(ids.indexOf(before),0,id)}};
const stack=Function('map',src.slice(src.indexOf('const LAYER_PRIORITY='),src.indexOf('function layerBefore'))+';return LayerStack')(map);
const layers=['water','line','city','emodnet'].map(id=>({id,on:id!=='line'}));
const order=stack.insert(layers,'emodnet',2);
assert.deepEqual(order,['emodnet','line','water','city']);
assert.equal(stack.insert(layers,'city',1),null);
assert.equal(stack.insert(layers,'city',5),null);
stack.sync(stack.ordered(layers,JSON.parse(JSON.stringify(order))));
assert.deepEqual(ids,['sea','land','overview','emodnet','lakes','rivers','cities','editor-scene']);
stack.sync(layers);
assert.equal(ids.at(-2),'emodnet');
const imagery=fs.readFileSync('app/imagery.js','utf8');
const prefs={worldcover:true,opentopo:true,stackOrder:['opentopo','worldcover']};
const topo={opaque:true,opacity:100};
const cover=Function('LayerStack','preferences','OPEN_RASTERS','paperLayers',
 imagery.slice(imagery.indexOf('function paperRasterAlpha'),imagery.indexOf('let lastRasterCoverKey'))+';return rasterCoverState')(stack,prefs,{opentopo:topo},['opentopo']);
assert.equal(cover().covered.has('worldcover'),false);
prefs.stackOrder.reverse();
assert.equal(cover().covered.has('worldcover'),true);
topo.opacity=60;
assert.equal(cover().covered.size,0);
const mixed=stack.ordered(['user:a','worldcover','user:b','opentopo'].map(id=>({id,on:true})),['user:b','opentopo']);
assert.deepEqual(mixed.map(l=>l.id),['opentopo','worldcover','user:b','user:a']);
assert.deepEqual([...stack.numbers(mixed).values()],[2,3,10000,10001]);
assert.equal(stack.insert(mixed,'worldcover',4),null);
assert.equal(stack.insert(mixed,'user:b',2),null);
assert.deepEqual(stack.insert(mixed,'user:b',10001),['opentopo','worldcover','user:a','user:b']);
ids=['land','image','worldcover','drawing','opentopo','editor-scene'];
stack.custom.set('drawing','user:b');
stack.custom.set('image','user:a');
stack.sync(mixed);
assert.deepEqual(ids,['land','opentopo','worldcover','drawing','image','editor-scene']);
const normalize=Function('map','LayerStack','layerPriority','isDrapeLayer','rawMoveLayer',
 'let drapeOrderBusy=false;'+src.slice(src.indexOf('function normalizeDrapeOrder'),src.indexOf('function scheduleDrapeOrder'))+';return normalizeDrapeOrder')(
 map,stack,id=>stack.priority(id)??(id==='land'?1:Infinity),
 id=>!['editor-scene','cities','drawing'].includes(id),
 id=>ids.push(...ids.splice(ids.indexOf(id),1)));
stack.sync([...mixed,{id:'city',on:true}]);
ids=['land','image','editor-scene','drawing','worldcover','cities','opentopo'];
normalize();
assert.deepEqual(ids,['land','opentopo','worldcover','cities','drawing','image','editor-scene']);
console.log('Layer stack OK');
