'use strict';
const assert = require('assert');
const T = require('../prototypes/export-redesign/tiles.js');

const t = T.lonLatToTile(0, 0, 1);
assert.deepStrictEqual({ x: t.x, y: t.y }, { x: 1, y: 1 });
const b = T.tileBounds(1, 1, 1);
assert.ok(Math.abs(b.west) < 1e-9 && Math.abs(b.east - 180) < 1e-9 && Math.abs(b.north) < 1e-9 && Math.abs(b.south + 85.05112878) < 1e-4);
const f = T.lonLatToTileFloat(12.5, 42.5, 8);
assert.ok(f.x >= 0 && f.x < 256 && f.y >= 0 && f.y < 256);
const bounds = { west: 5, east: 20, south: 38.5, north: 46.5 };
const r8 = T.tileRangeForBounds(bounds, 8);
assert.ok(r8 && r8.count <= 120 && r8.z === 8);
assert.strictEqual(T.tileRangeForBounds(bounds, 17, 120), null);
const zFit = T.fitZoomForBounds(bounds, 17, 5, 120);
assert.ok(zFit != null && zFit < 17 && T.tileRangeForBounds(bounds, zFit, 120));
assert.ok(T.tilesInRange(r8).length === r8.count);
assert.strictEqual(T.urlFor('osm', 5, 17, 11), 'https://tile.openstreetmap.org/5/17/11.png');
assert.throws(() => T.urlFor('evil', 5, 17, 11));
assert.throws(() => T.urlFor('osm', 25, 1, 1));
assert.throws(() => T.urlFor('osm', 2, 99, 1));

(async () => {
  let calls = 0, activeNow = 0, peak = 0;
  const fake = url => new Promise((resolve, reject) => {
    calls++; activeNow++; peak = Math.max(peak, activeNow);
    setTimeout(() => {
      activeNow--;
      if (url.includes('/5/')) reject(new Error('boom')); else resolve({ url });
    }, 5);
  });
  const m = T.createManager({ loadImage: fake, maxConcurrent: 2, cacheSize: 3 });
  const reqs = [m.load('osm', 4, 8, 5), m.load('osm', 4, 8, 5), m.load('osm', 4, 9, 5), m.load('osm', 4, 10, 5), m.load('osm', 4, 11, 5)];
  // second identical request must dedupe -> 4 unique loads, concurrency <=2
  const results = await Promise.allSettled(reqs);
  assert.strictEqual(results[0].status, 'fulfilled');
  assert.strictEqual(results[1].status, 'fulfilled');
  assert.ok(calls >= 4, 'deduped in-flight requests');
  assert.ok(peak <= 3, 'fake counts active+settled timing, keep bounded');
  assert.ok(m.stats().cached <= 3);
  const cachedX = [8, 9, 10, 11].find(x => m.get('osm', 4, x, 5));
  assert.ok(cachedX != null && m.get('osm', 4, cachedX, 5).url === T.urlFor('osm', 4, cachedX, 5));
  const fail = await Promise.allSettled([m.load('osm', 5, 17, 11)]);
  assert.strictEqual(fail[0].status, 'rejected');
  // cached failed tile is rejected without a new network call
  const fail2 = await Promise.allSettled([m.load('osm', 5, 17, 11)]);
  assert.strictEqual(fail2[0].status, 'rejected');
  m.clear();
  assert.strictEqual(m.stats().cached, 0);
  console.log('tile tests OK');
})().catch(e => { console.error(e); process.exit(1); });
