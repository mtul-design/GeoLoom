const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');

test('invalid depth grids cannot replace valid land or the existing seabed', () => {
  const page = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../app/marine-worker.js'), 'utf8'), page);
  const parse = body => page.parseMarineGrid('GeneralBounds[(3, 53), (8, 56)]\nBand 0:\n'+body);
  for (const body of ['', '-42', '1 2\n3', '1 2\n3 missing', '1 2\n3 1e500']) {
    assert.throws(() => parse(body), /EMODnet/);
  }
  assert.ok(Number.isNaN(parse('1 2\n-1e-2 NaN').data[3]));
});

test('tilted globe mesh reuses eye height while checking fresh DEM bounds for every tile', () => {
  const eye = [0, 0, 1.01];
  const transform = {isGlobeRendering: true, currentTransform: {_cameraPosition: eye}, cameraToCenterDistance: 500};
  let reads = 0;
  const dom = {addEventListener() {}};
  const page = vm.createContext({
    map: {transform, on() {}, _elevateCameraIfInsideTerrain() {}},
    window: dom, document: dom, maplibregl: {addProtocol() {}}, devicePixelRatio: 1,
    cameraAltitude() { reads++; return (Math.hypot(...eye) - 1) * 6371008.8 }
  });
  vm.runInContext(fs.readFileSync(require.resolve('../app/terrain.js'), 'utf8'), page);
  const dem = {min: 0, max: 10};
  const terrain = {meshSize: 36, exaggeration: 1, tileManager: {getSourceTile: () => ({dem})}};
  const tile = {canonical: {x: 100, y: 1200, z: 12}};
  const grid = () => page.terrainGrid(terrain, tile);
  assert.equal(grid(), 18);
  dem.max = 3000;
  assert.equal(grid(), 36);
  assert.equal(reads, 1);
  dem.max = 10;
  eye[2] = 1.00001;
  assert.equal(grid(), 36);
  eye[0] = 0.2;
  assert.equal(grid(), 18);
  eye[0] = 0;
  eye[1] = 0.001;
  assert.equal(grid(), 36);
  delete transform.currentTransform._cameraPosition;
  eye[1] = 0.2;
  assert.equal(grid(), 18);
});
