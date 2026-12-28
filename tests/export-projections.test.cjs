'use strict';
const assert = require('assert');
const P = require('../prototypes/export-redesign/projections.js');

function close(a, b, eps, msg) { assert.ok(Math.abs(a - b) <= eps, `${msg || ''}: ${a} vs ${b}`); }
function roundTrip(id, lon, lat, params, eps = 1e-6) {
  const p = P.normalizeParams(id, params);
  const f = P.forward(id, lon, lat, p);
  const inv = P.inverse(id, f.x, f.y, p);
  let dLon = Math.abs(inv.lon - lon); if (dLon > 180) dLon = 360 - dLon;
  assert.ok(dLon <= eps, `${id} lon roundtrip ${lon} -> ${inv.lon}`);
  assert.ok(Math.abs(inv.lat - lat) <= eps, `${id} lat roundtrip ${lat} -> ${inv.lat}`);
}
for (const id of Object.keys(P.PROJECTIONS)) {
  roundTrip(id, 12.5, 42.5, { lon0: 12.5, lat0: 42.5, lat1: id === 'lcc' || id === 'albers' ? 38 : 42.5, lat2: 46, zone: 33 });
  if (id === 'mercator') {
    close(P.forward(id, 1, 0, { lon0: 0 }).x, 111319.49079327357, 1e-6, 'mercator x');
    close(P.forward(id, 0, 45, { lon0: 0 }).y, 5621521.486192066, 1e-5, 'mercator y');
    close(P.inverse(id, P.forward(id, 0, 45, { lon0: 0 }).x, P.forward(id, 0, 45, { lon0: 0 }).y, { lon0: 0 }).lat, 45, 1e-9, 'mercator inv');
  }
  if (id === 'equirect') {
    close(P.forward(id, 1, 0, { lon0: 0, lat0: 0, lat1: 0 }).x, 111319.49079327357, 1e-6, 'equirect x');
    close(P.forward(id, 0, 1, { lon0: 0, lat0: 0, lat1: 0 }).y, 111319.49079327357, 1e-6, 'equirect y');
  }
  if (id === 'utm') {
    const f = P.forward('utm', 15, 42.5, { zone: 33, system: 'utm' });
    close(f.x, 500000, 1e-4, 'utm CM easting');
    close(P.convergence('utm', 15, 42.5, { zone: 33, system: 'utm' }), 0, 1e-7, 'utm CM convergence');
    close(P.pointScale('utm', 15, 42.5, { zone: 33, system: 'utm' }), 0.9996, 2e-5, 'utm CM scale');
    const east = P.forward('utm', 18, 42.5, { zone: 33, system: 'utm' });
    assert.ok(east.x > 500000, 'east of CM increases easting');
    const gk = P.forward('utm', 15, 42.5, { zone: 3, system: 'gk' });
    close(gk.x, 3500000, 1e-4, 'GK easting on CM');
    close(P.pointScale('utm', 15, 42.5, { zone: 3, system: 'gk' }), 1, 2e-5, 'GK CM scale');
    roundTrip('utm', 12.5, 42.5, { zone: 3, system: 'gk' });
  }
  if (id === 'lcc' || id === 'albers') {
    const f = P.forward(id, 12.5, 42.5, { lon0: 12.5, lat0: 42.5, lat1: 38, lat2: 46 });
    close(f.x, 0, 1e-5, `${id} central x`);
  }
  if (id === 'stereo') {
    roundTrip('stereo', -120, 52, { lon0: 12.5, lat1: 70 });
  }
}
assert.strictEqual(P.zoneFor('utm', 12.5, 'utm'), 33);
assert.strictEqual(P.zoneFor('utm', 12.5, 'gk'), 3);
assert.strictEqual(P.formatCoord(12.5, 'dd', 'lon'), '12,50° в. д.');
assert.strictEqual(P.formatCoord(-45.5, 'dd', 'lat'), '45,50° ю. ш.');
assert.strictEqual(P.formatCoord(47.123, 'dms', null), '47°07′23″');
assert.strictEqual(P.formatCoord(47.123, 'ddm', null), '47°07,4′');
// finite edge handling
for (const id of Object.keys(P.PROJECTIONS)) {
  const a = P.forward(id, 0, 89.9, { zone: 33, lon0: 0, lat1: 38, lat2: 46 });
  assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y), `${id} finite at high latitude`);
}
console.log('projection tests OK');
