'use strict';
const fs = require('node:fs'), vm = require('node:vm');
const assert = require('node:assert/strict'), test = require('node:test');
const src = fs.readFileSync(require.resolve('../app/map-export.js'), 'utf8');
function harness() {
  const text = [], events = {}, style = { layers: [], sources: {} };
  const ctx = new Proxy({ measureText: s => ({ width: s.length * 1.1 }), fillText: s => text.push(s),
    getImageData: () => ({ data: new Uint8Array(4096).fill(255) }),
    createRadialGradient: () => ({ addColorStop() {} }), createLinearGradient: () => ({ addColorStop() {} }) }, { get: (obj, key) => obj[key] ?? (() => {}) });
  const canvas = () => ({ width: 800, height: 600, getContext: () => ctx, toBlob: f => f({ ok: true }) });
  const map = { getZoom: () => 9, getCanvas: canvas, getCenter: () => ({ lng: 1, lat: 50 }), getBearing: () => 0,
    getLayer: () => ({}), getStyle: () => style, getSource: () => null, getTerrain: () => ({ source: 'dem' }),
    unproject: () => ({ distanceTo: () => 160 }), loaded: () => true, triggerRepaint() {},
    once: (e, fn) => events[e] = fn, off: e => delete events[e] };
  const dom = { dialog: { open: true, querySelectorAll: () => [] }, gridHint: {}, download: {}, refresh: {}, preview: canvas(), loading: {}, loadingText: {},
    status: { classList: { toggle() {} }, textContent: '' }, stage: { classList: { toggle() {} } }, meta: {}, resetLayout: {} };
  const env = { window: {}, ExportTiles: { selection: () => ({count:0,max:0,layers:[]}) }, GeoLoomProj: require('../app/export-projections.js'), domStub: dom, map, document: { createElement: canvas }, setTimeout, clearTimeout,
    layerCatalog: { opentopo: ['OpenTopoMap'] }, localStorage: { getItem: () => '{"attribution":false}' } };
  const api = vm.runInNewContext(src.slice(0, src.lastIndexOf('  buildDom();')) + `
  dom=domStub;
  return {state,applyStaffSheet,placeBox,pageDims,getFrame,measureTitle,sanitize,STYLES,snapAxis,zoneFor,formatGeoCoord,normLon,refreshView,exportBlob,activeSources,baseLegendModel,attributionText,layoutAttribution,centerScale,fileName};
  })()`, env);
  return { api, env, ctx, dom, style, map, events, text };
}
test('only active credits, no truncation, base fallback, layer legends, center scale', () => {
  const { api, env, style, ctx } = harness();
  const long = 'Source '.repeat(60) + 'Last';
  for (const [id, extra] of Object.entries({ opentopo: {}, off: { layout: { visibility: 'none' } }, faint: { paint: { 'raster-opacity': 0 } }, high: { minzoom: 10 }, low: { maxzoom: 9 } })) {
    style.layers.push({ id, source: id, type: 'raster', ...extra }); style.sources[id] = { attribution: id === 'opentopo' ? long : id };
  }
  style.sources.dem = { attribution: 'Relief' }; style.sources.unused = { attribution: 'Unused' };
  const active = api.activeSources();
  assert.deepEqual([...active.keys()], ['opentopo', 'dem']);
  const credits = api.attributionText(active);
  assert.equal(credits, long + ' · Relief');
  const layout = api.layoutAttribution(ctx, { x: 10, y: 10, w: 88, h: 150 }, credits);
  assert.ok(layout.lines.length > 4); assert.equal(layout.lines.join(' '), credits);
  assert.equal(api.baseLegendModel(active).rows[0].label, 'OpenTopoMap');
  env.window = { LayersUI: { layers: [{ id: 'u1', title: 'A' }], isLayerOn: () => true } };
  env.LayerLegends = { spec: id => id === 'u1' ? { type: 'classes', items: [{ color: '#af1122', label: 'A' }] } : null };
  const model = api.baseLegendModel(active);
  assert.equal(model.rows[0].color, '#af1122');
  assert.ok(model.sections.some(s => s.kind === 'row' && s.label === 'A'));
  assert.equal(api.centerScale(800, 600), 10);
  assert.equal(api.fileName({ format: 'A3', orientation: 'landscape' }), 'geoloom-map-A3-landscape.png');
});
test('new frame blocks previous export, missing canvas rejects download, credits cannot be disabled', async () => {
  const { api, dom } = harness();
  const pending = api.refreshView(false);
  assert.equal(dom.download.disabled, true);
  await assert.rejects(api.exportBlob(), /снимка/);
  void pending;
  assert.ok(!/mapExportAttribution|data-setting="attribution"/.test(src));
  assert.ok(!/data-mx-toggle="attribution"/.test(src));
  assert.ok(!/attribution\s*:\s*false/.test(src.slice(src.indexOf('const DEFAULT'), src.indexOf('const DEFAULT') + 1200)));
});

test('western GK zones and precise labels at high zoom', () => {
  const { api } = harness();
  assert.equal(api.zoneFor(-3, 'gk'), 60);
  assert.equal(api.zoneFor(33, 'gk'), 6);
  assert.equal(api.normLon(181), -179);
  assert.notEqual(api.formatGeoCoord(35.001, 'dd', 'lon'), api.formatGeoCoord(35.002, 'dd', 'lon'));
});

test('frame and peer guides take priority over 5 mm dots', () => {
  const { api } = harness();
  const snap = (x, grid = true) => api.snapAxis(x, 20, 210, 12, 180, [[33, 40]], grid);
  for (const [raw, pos, guide] of [[11, 12, 12], [93, 92, 102], [171, 172, 192],
    [34, 33, 33], [42, 43, 53], [54, 53, 73], [65.8, 65, null]]) {
    assert.equal(snap(raw).v, pos);
    assert.equal(snap(raw).guide, guide);
  }
  assert.equal(snap(65.8, false).v, 65.8);
  assert.equal(snap(34, false).guide, 33);
});

test('export projections match PROJ controls and round-trip across hemispheres', () => {
  const {create, normLon} = require('../app/export-projections.js');
  // PROJ WGS84 controls for (14.5 E, 43 N) with a sheet centred at (13 E, 42 N).
  const controls = {
    mercator: [1614132.6165, 5311971.8469], equirect: [124089.7553, 111319.4908],
    lcc: [122025.2871, 111887.9518], albers: [122022.7285, 112415.6799],
    stereo: [140988.1310, -5384119.5013], utm: [459245.7872, 4760936.0732],
    gk: [3459229.4790, 4762841.2097]
  };
  for (const [mode, [x, y]] of Object.entries(controls)) {
    const make = (lng, lat) => mode === 'gk' ? create('utm', lng, lat, 'gk') : create(mode, lng, lat);
    const pt = make(13, 42).project(14.5, 43);
    assert.ok(Math.hypot(pt.x - x, pt.y - y) < .05, mode);
    for (const [lng, lat] of [[-68,-33], [179,62], [-3,0], [32,78]]) {
      const proj = make(lng, lat), f = proj.project(lng + 1.5, lat + 1);
      const g = proj.unproject(f.x, f.y);
      assert.ok(Math.abs(normLon(g.lon - lng - 1.5)) < 1e-6 && Math.abs(g.lat - lat - 1) < 1e-6, mode);
    }
  }
});

test('LOD respects coverage, requested zoom and provider cap', () => {
  const { plan } = require('../app/export-tiles.js');
  const map = { getZoom: () => 4, coveringTiles({ maxzoom: z }) {
    assert.ok(z <= 4);
    return Array(z === 4 ? 1025 : 1024).fill({ canonical: { z } });
  }};
  assert.deepEqual(plan(map, 19, 19), { z: 3, total: 1024 });
  assert.equal(plan(map, 2, 19).z, 2);
  assert.equal(plan(map, 19, 1).z, 1);
  assert.equal(plan({ ...map, coveringTiles: () => [] }, 19, 19), null);
});

test('print detail covers both page axes with 256px XYZ tiles', () => {
  const { printZoom } = require('../app/export-tiles.js');
  const view = { clientWidth: 1600, clientHeight: 900 };
  assert.equal(printZoom(14, view, {w: 3508, h: 2480}), 17);
  assert.equal(printZoom(14, view, {w: 2480, h: 3508}), 17);
  assert.equal(printZoom(14, view, {w: 800, h: 600}), 15);
});

test('frame filter follows oblique sheet edges and wraps at the date line', () => {
  const env = {maplibregl: {
    Point: class { constructor(x, y) { this.x = x; this.y = y; } },
    MercatorCoordinate: { fromLngLat: ([lng, lat]) => ({x: lng / 360 + .5, y: lat}) }
  }};
  vm.runInNewContext(fs.readFileSync(require.resolve('../app/export-tiles.js'), 'utf8'), env);
  const map = {getCanvas: () => ({clientWidth: 100, clientHeight: 100}), getCenter: () => ({lng: 180})};
  const frame = {x: 0, y: 0, w: 1, h: 1}, place = {dx: 0, dy: 0, dw: 1, dh: 1};
  const include = env.ExportTiles.frameFilter(map, frame, place, {
    geo: (u,v) => ({lon: 180 + (u - .5) * (1 + v) * 36, lat: .4 + v * .2})
  });
  assert.ok(include(6, 63, 26) && include(6, 0, 26));
  assert.ok(!include(6, 5, 26) && include(6, 5, 37));
  assert.ok(!include(6, 63, 40) && !include(6, 32, 32));
});

test('visible tile sources respect visibility, zoom, opacity and shared IDs', () => {
  const { visibleSources } = require('../app/export-tiles.js');
  const layers = ['a','b','c','d','e','f'].map(id=>({id,source:id,type:'raster'}));
  layers[1].layout={visibility:'none'};
  layers[2].paint={'raster-opacity':0};
  layers[3].minzoom=9;
  layers[4].source='a';
  layers[5].type='line';
  const map={getZoom:()=>8,getStyle:()=>({layers}),getSource:id=>({type:id==='f'?'vector':'raster',maxzoom:12})};
  assert.deepEqual(visibleSources(map).map(s=>s.id),['a','f']);
});

test('PNG detail uses the placed map and actual tile pixel size', () => {
  const { printZoom } = require('../app/export-tiles.js');
  const view = {clientWidth: 1400, clientHeight: 700};
  const placed = {w: 2800, h: 1400};
  assert.equal(printZoom(8, view, placed, 256), 10);
  assert.equal(printZoom(8, view, placed, 512), 9);
});

test('staff sheet uses editable clean style settings, places objects in margins and honours drag', () => {
  const { api, ctx } = harness();
  const s = api.state, style = api.STYLES.military;
  s.style = 'military';
  s.title = 'Васильков и окрестности '.repeat(5);
  s.orientation = 'landscape';
  s.camera = 'tilt';
  api.applyStaffSheet(s);
  assert.equal(s.camera, 'top');
  assert.equal(s.orientation, 'portrait');
  const restored = api.sanitize(s);
  for (const key of ['frame','grid','scales','objStyles','northCfg','scaleCfg']) assert.deepEqual(restored[key],s[key]);
  for (const key of ['title','legend','scale','frameKind','paper']) assert.equal(style[key],api.STYLES.clean[key]);
  for (const format of ['A5', 'A4', 'A3', 'Letter']) {
    s.format = format;
    const {w,h} = api.pageDims(), frame = api.getFrame(w,h);
    const box = (key,x,y) => api.placeBox(key,x*s.scales[key],y*s.scales[key],frame,w,h,style);
    const title = api.measureTitle(ctx,style,108);
    const head = box('title',title.cardW,title.cardH);
    assert.ok(head.y + head.h <= frame.y - 7);
    assert.ok(Math.abs(head.x + head.w / 2 - w / 2) <= .25);
    const north = box('north',64,42), scale = box('scale',62,20), legend = box('legend',55,72);
    for (const b of [north,scale,legend]) {
      assert.ok(b.y >= frame.y + frame.h + 7 && b.y + b.h <= h);
    }
    assert.ok(north.x + north.w < scale.x && scale.x + scale.w < legend.x);
    s.positions.legend = {x:.1,y:.3};
    const moved = box('legend',55,72);
    assert.equal(moved.h,legend.h);
    assert.equal(moved.x,w * .1);
    delete s.positions.legend;
  }
});
