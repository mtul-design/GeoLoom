// Run the generated MapLibre manager, tile, raster mix and RTT cache with no GPU or network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const src = fs.readFileSync(process.argv[2]==='-'?0:process.argv[2] || path.join(__dirname, '../app/vendor/maplibre-gl.js'), 'utf8');
const lib = {exports:{}};
// Only the frustum, final GL composite and WebGL objects are external to this fixture.
const probe = 'e.setNow=function(e)';
assert.equal(src.split(probe).length, 2);
new Function('module','exports',src.replace(probe,
    'e.test={Manager:ke,Tile:de,ID:t.a2,RTT:os,Terrain:ts,mix:Ar};Ie=x=>x.ideal;Ur=()=>{};'+probe))(lib,lib.exports);
const ml = lib.exports;
assert.equal(ml.getVersion(), '5.15.0');
const {Manager,Tile,ID,RTT,Terrain,mix} = ml.test;
const parent = new ID(2,0,2,1,1);
const children = parent.children(18);
const remote = new ID(2,0,2,3,3);

function scene(ms=200, id='hd') {
    const m = new Manager(id,{type:'raster',tileSize:256,tiles:['mock://tiles']},{});
    const layer = {id, source:id, type:'raster', isHidden:()=>false, paint:{get:()=>ms}};
    const style = {_layers:{[id]:layer}, _order:[id], tileManagers:{[id]:m}};
    const view = {zoom:2, tileSize:256, width:512, height:512, center:{lng:0}, populateCache(){}};
    m.map=m._source.map={style,painter:{saveTileTexture(){}}};
    m._sourceLoaded=m.used=true;
    const surface = Object.assign(Object.create(Terrain.prototype), {
        tileSize:256, _tiles:{}, _renderableTilesKeys:[parent.key,remote.key]
    });
    for(const key of [parent, remote]) surface._tiles[key.key] = new Tile(key,256);
    const terrain={tileManager:surface,qualityFactor:1};
    const noop=()=>{};
    const painter={style,transform:view,context:{bindFramebuffer:{set:noop},viewport:{set:noop},clear:noop},
        renderLayer:noop,_renderTileClippingMasks:noop};
    const rtt = new RTT(painter, terrain);
    rtt.pool._createObject = index=>({id:index,stamp:-1,fbo:{width:256,height:256}});
    function load(key) {
        if (m.getTile(key)) return m.getTile(key);
        const t=new Tile(key,256);
        t.state='loaded';
        t.texture={};
        t.uses=1;
        m._inViewTiles.setTile(key.key,t);
        return t;
    }
    function frame(time, wanted) {
        ml.setNow(time);
        if(wanted) {
            view.ideal=[...wanted,remote];
            view.ideal.forEach(load);
            m.update(view,terrain);
        }
        rtt.prepareForRender(style,2);
        rtt.renderLayer(layer,{});
        return [parent,remote].map(k=>surface._tiles[k.key].rtt[0].stamp);
    }
    const sample = key=>mix(m.getTile(key),m,ms,true);
    return {m,frame,load,sample};
}

test('incoming children bind the same parent with quadrant-specific canonical UVs',()=>{
    const s=scene();
    s.frame(1,[parent]);
    s.frame(10,children);
    assert.ok(s.m.hasTransition());
    s.frame(110);
    for(const key of children) {
        const a=s.sample(key);
        assert.equal(a.parentTile?.tileID.key,parent.key);
        assert.equal(a.parentScaleBy,0.5);
        assert.deepEqual(a.parentTopLeft,[key.canonical.x===2?0:0.5,key.canonical.y===2?0:0.5]);
        assert.equal(a.fadeValues.fadeMix.mix,0.5);
        assert.equal(a.fadeValues.fadeMix.opacity,1);
    }
    assert.equal(s.m.getVisibleCoordinates().length,5);
});

test('only affected RTT redraws, including final frame, then holds no extra tile',()=>{
    const s=scene(150);
    s.frame(1,[parent]);
    const start=s.frame(10,children), mid=s.frame(85), end=s.frame(160);
    assert.notEqual(start[0],mid[0]);
    assert.notEqual(mid[0],end[0]);
    assert.equal(start[1],mid[1]);
    assert.equal(start[1],end[1]);
    assert.deepEqual(s.frame(180),end);
    assert.equal(s.sample(children[0]).fadeValues.fadeMix.mix,0);
    assert.equal(s.m.getTile(parent),undefined);
    assert.equal(s.m.hasTransition(),false);
});

test('zoom out, reverse at quarter progress without a jump, and end on children',()=>{
    const s=scene(200,'satellite');
    s.frame(1,children);
    s.frame(10,[parent]);
    s.frame(60);
    assert.ok(s.m.getTile(children[0]));
    assert.equal(s.sample(children[0]).fadeValues.fadeMix.mix,0.25);
    s.frame(60,children);
    assert.equal(s.sample(children[0]).fadeValues.fadeMix.mix,0.25);
    s.frame(110);
    assert.equal(s.m.getTile(parent),undefined);
    assert.equal(s.m.hasTransition(),false);
});

test('outgoing children stop drawing when the parent replaces them',()=>{
    const s=scene(100);
    s.frame(1,children);
    s.frame(10,[parent]);
    s.frame(60);
    assert.equal(s.m.getVisibleCoordinates().length,6);
    s.frame(110);
    assert.equal(s.m.getVisibleCoordinates().length,2);
    assert.equal(s.m.hasTransition(),false);
});

test('overscaling does not shrink the parent texture',()=>{
    const s=scene(300);
    const overscaled = new ID(3,0,2,1,1);
    s.frame(1,[parent]);
    s.frame(10,[overscaled]);
    s.frame(160);
    const v=s.sample(overscaled);
    assert.equal(v.fadeValues.fadeMix.mix,0.5);
    assert.equal(v.parentScaleBy,1);
    assert.deepEqual(v.parentTopLeft,[0,0]);
});

test('do not animate a single image, missing texture, disabled layer or unrelated source',()=>{
    for(const [ms,id,missing] of [[0,'hd'],[150,'hdBase'],[150,'hd',true]]) {
        const s=scene(ms,id);
        s.frame(1,[parent]);
        assert.equal(s.m.hasTransition(),false);
        if(missing) s.m.getTile(parent).texture=null;
        s.frame(10,children);
        assert.equal(s.m.hasTransition(),false);
        assert.equal(s.m.getTile(parent),undefined);
        assert.equal(s.sample(children[0]).fadeValues.fadeMix.mix,0);
    }
});

test('leaving the viewport drops transition references immediately',()=>{
    const s=scene();
    s.frame(1,[parent]);
    s.frame(10,children);
    assert.ok(s.m.hasTransition());
    s.frame(20,[]);
    assert.equal(s.m.getVisibleCoordinates().length,1);
    assert.equal(s.m.hasTransition(),false);
    assert.equal(s.m.getTile(parent),undefined);
});

test('a late fourth quadrant can still sample the parent after the first three finish',()=>{
    const s=scene();
    s.frame(1,[parent]);
    const lag=s.load(children[3]);
    lag.state='loading';
    lag.texture=null;
    s.frame(10,children);
    assert.ok(s.m.hasTransition());
    s.frame(210,children);
    assert.equal(s.m.hasTransition(),false);
    assert.ok(s.m.getTile(parent));
    lag.state='loaded';
    lag.texture={};
    s.frame(250,children);
    s.frame(350,children);
    assert.equal(s.sample(children[3]).fadeValues.fadeMix.mix,0.5);
    for(const child of children.slice(0,3)) assert.equal(s.sample(child).fadeValues.fadeMix.mix,0);
    s.frame(450,children);
    assert.equal(s.m.hasTransition(),false);
    assert.equal(s.m.getTile(parent),undefined);
});

test('continuous source updates do not restart either direction or outlive the 300ms cap',()=>{
    const s=scene(900);
    s.frame(1,[parent]);
    for(const time of [10,110,160,210,310,340]) {
        s.frame(time,children);
        if(time===160) assert.equal(s.sample(children[0]).fadeValues.fadeMix.mix,0.5);
    }
    assert.equal(s.m.getTile(parent),undefined);
    assert.equal(s.m.hasTransition(),false);
    for(const time of [400,410,470,550,600,700]) {
        s.frame(time,[parent]);
        if(time===550) assert.equal(s.sample(children[0]).fadeValues.fadeMix.mix,0.5);
    }
    for(const child of children) assert.equal(s.m.getTile(child),undefined);
    assert.equal(s.m.hasTransition(),false);
});

test('when the last raster tile leaves a terrain tile, discard that cached stack',()=>{
    const s=scene();
    const first=s.frame(1,[parent]);
    const gone=s.frame(10,[]);
    assert.notEqual(first[0],gone[0]);
    assert.equal(first[1],gone[1]);
    assert.deepEqual(s.frame(20,[]),gone);
});

test('stopping a transition with layer duration zero redraws the final image and releases the parent',()=>{
    const s=scene();
    s.frame(1,[parent]);
    const first=s.frame(10,children);
    s.m.map.style._layers.hd.paint.get=()=>0;
    const stopped=s.frame(20,children);
    assert.notEqual(first[0],stopped[0]);
    assert.equal(s.m.hasTransition(),false);
    assert.equal(s.m.getTile(parent),undefined);
    assert.deepEqual(stopped,s.frame(40));
});

test('clearing the manager cancels a fade and leaves no running transition',()=>{
    const s=scene();
    s.frame(1,[parent]);
    s.frame(10,children);
    assert.ok(s.m.hasTransition());
    s.m.clearTiles();
    assert.equal(s.m.hasTransition(),false);
    assert.equal(s.m.getIds().length,0);
});
