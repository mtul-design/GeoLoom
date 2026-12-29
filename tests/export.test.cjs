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
  const env = { domStub: dom, map, document: { createElement: canvas }, setTimeout, clearTimeout,
    layerCatalog: { opentopo: ['OpenTopoMap'] }, localStorage: { getItem: () => '{"attribution":false}' } };
  const api = vm.runInNewContext(src.slice(0, src.lastIndexOf('  buildDom();')) + `
  dom=domStub;
  return {snapAxis,zoneFor,formatGeoCoord,normLon,refreshView,exportBlob,activeSources,baseLegendModel,attributionText,layoutAttribution,centerScale,fileName};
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
