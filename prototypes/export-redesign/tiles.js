'use strict';
/* GeoLoom export prototype — Web Mercator tile math and bounded tile loader.
   Only allowlisted public providers are supported; no arbitrary URLs. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GeoLoomTiles = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const PROVIDERS = {
    satellite: { label: 'EOX Sentinel-2 cloudless', maxZoom: 17, url: (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/${z}/${y}/${x}.jpg`, attribution: 'Sentinel-2 cloudless · EOX' },
    opentopo: { label: 'OpenTopoMap', maxZoom: 17, url: (z, x, y) => `https://a.tile.opentopomap.org/${z}/${x}/${y}.png`, attribution: 'OpenTopoMap (CC-BY-SA) · OSM' },
    osm: { label: 'OpenStreetMap', maxZoom: 19, url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, attribution: '© OpenStreetMap contributors' },
    esri: { label: 'Esri World Imagery', maxZoom: 19, url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`, attribution: 'Esri World Imagery' }
  };
  const MIN_ZOOM = 0, MAX_ZOOM = 19, MAX_MERC_LAT = 85.05112878;

  function tileToLon(x, z) { return x / 2 ** z * 360 - 180; }
  function tileToLat(y, z) {
    const n = Math.PI - 2 * Math.PI * y / 2 ** z;
    return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  }
  function lonLatToTileFloat(lon, lat, z) {
    z = clamp(Math.round(z), MIN_ZOOM, MAX_ZOOM);
    lon = ((Number(lon) || 0) + 540) % 360 - 180;
    lat = clamp(Number(lat) || 0, -MAX_MERC_LAT, MAX_MERC_LAT);
    const n = 2 ** z, x = (lon + 180) / 360 * n;
    const latR = lat * Math.PI / 180;
    const y = (1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2 * n;
    return { x, y, z };
  }
  function lonLatToTile(lon, lat, z) {
    const f = lonLatToTileFloat(lon, lat, z), n = 2 ** f.z;
    return { x: clamp(Math.floor(f.x), 0, n - 1), y: clamp(Math.floor(f.y), 0, n - 1) };
  }
  function tileBounds(z, x, y) {
    return { west: tileToLon(x, z), east: tileToLon(x + 1, z), north: tileToLat(y, z), south: tileToLat(y + 1, z) };
  }
  function rangeForBounds(bounds, z) {
    z = clamp(Math.round(z), MIN_ZOOM, MAX_ZOOM);
    const n = 2 ** z;
    let west = clamp(Number(bounds.west), -180, 180), east = clamp(Number(bounds.east), -180, 180);
    const south = clamp(Number(bounds.south), -MAX_MERC_LAT, MAX_MERC_LAT), north = clamp(Number(bounds.north), -MAX_MERC_LAT, MAX_MERC_LAT);
    if (![west, east, south, north].every(Number.isFinite) || west > east || south > north) return null;
    const x0 = clamp(Math.floor(lonLatToTileFloat(west, north, z).x), 0, n - 1);
    const x1 = clamp(Math.floor(lonLatToTileFloat(east - 1e-9, south, z).x), 0, n - 1);
    const y0 = clamp(Math.floor(lonLatToTileFloat(west, north, z).y), 0, n - 1);
    const y1 = clamp(Math.floor(lonLatToTileFloat(east - 1e-9, south, z).y), 0, n - 1);
    return { z, x0, x1, y0, y1, count: (x1 - x0 + 1) * (y1 - y0 + 1) };
  }
  const MAX_TILES = 120;
  function tileRangeForBounds(bounds, z, maxTiles = MAX_TILES) {
    const r = rangeForBounds(bounds, z);
    return r && r.count <= maxTiles ? r : null;
  }
  function fitZoomForBounds(bounds, targetZ, minZ, maxTiles = MAX_TILES) {
    for (let z = clamp(Math.round(targetZ), MIN_ZOOM, MAX_ZOOM); z >= Math.max(MIN_ZOOM, minZ || 0); z--) {
      if (tileRangeForBounds(bounds, z, maxTiles)) return z;
    }
    return null;
  }
  function tilesInRange(range) {
    const out = [];
    if (!range) return out;
    for (let y = range.y0; y <= range.y1; y++) for (let x = range.x0; x <= range.x1; x++) out.push({ z: range.z, x, y });
    return out;
  }
  function urlFor(provider, z, x, y) {
    const p = PROVIDERS[provider]; if (!p) throw new Error('Tile provider is not allowlisted');
    z = Math.round(Number(z)); x = Math.round(Number(x)); y = Math.round(Number(y));
    if (!Number.isFinite(z) || !Number.isFinite(x) || !Number.isFinite(y) || z < MIN_ZOOM || z > p.maxZoom) throw new Error('Invalid tile zoom');
    const n = 2 ** z; if (x < 0 || x >= n || y < 0 || y >= n) throw new Error('Tile coordinates out of range');
    return p.url(z, x, y);
  }
  function defaultLoadImage(url, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      if (typeof Image === 'undefined') { reject(new Error('Image is unavailable')); return; }
      const img = new Image(); let done = false;
      const timer = setTimeout(() => { if (done) return; done = true; img.src = ''; reject(new Error('Tile timeout')); }, timeoutMs);
      img.crossOrigin = 'anonymous';
      img.onload = () => { if (done) return; done = true; clearTimeout(timer); resolve(img); };
      img.onerror = () => { if (done) return; done = true; clearTimeout(timer); reject(new Error('Tile load failed')); };
      img.src = url;
    });
  }
  function createManager(opts = {}) {
    const maxConcurrent = Math.max(1, Number(opts.maxConcurrent) || 6), cacheSize = Math.max(1, Number(opts.cacheSize) || 180);
    const timeoutMs = Math.max(1000, Number(opts.timeoutMs) || 15000);
    const loadImage = opts.loadImage || (url => defaultLoadImage(url, timeoutMs));
    const cache = new Map(), errors = new Map(), inFlight = new Map(), queue = [];
    let active = 0, requested = 0, loaded = 0, failed = 0;
    function cacheGet(key) {
      if (!cache.has(key)) return null;
      const val = cache.get(key); cache.delete(key); cache.set(key, val); return val;
    }
    function cacheSet(key, val) {
      cache.delete(key); cache.set(key, val);
      while (cache.size > cacheSize) cache.delete(cache.keys().next().value);
    }
    function pump() {
      while (active < maxConcurrent && queue.length) {
        const item = queue.shift(); active++;
        Promise.resolve().then(() => loadImage(item.url, timeoutMs)).then(img => {
          cacheSet(item.key, img); loaded++; inFlight.delete(item.key); item.resolve(img);
        }, err => {
          const e = new Error(err && err.message ? err.message : 'Tile load failed'); errors.set(item.key, e); failed++; inFlight.delete(item.key); item.reject(e);
        }).then(() => { active--; pump(); });
      }
    }
    function load(provider, z, x, y) {
      let url; try { url = urlFor(provider, z, x, y); } catch (e) { return Promise.reject(e); }
      const key = `${provider}/${z}/${x}/${y}`;
      const hit = cacheGet(key); if (hit) return Promise.resolve(hit);
      if (errors.has(key)) return Promise.reject(errors.get(key));
      if (inFlight.has(key)) return inFlight.get(key);
      requested++;
      let resolveFn, rejectFn;
      const promise = new Promise((res, rej) => { resolveFn = res; rejectFn = rej; });
      inFlight.set(key, promise); queue.push({ key, url, resolve: resolveFn, reject: rejectFn }); pump();
      return promise;
    }
    function clear() { cache.clear(); errors.clear(); queue.length = 0; requested = loaded = failed = 0; }
    function cancelPending(reason = 'Tile request cancelled') {
      const dropped = queue.splice(0);
      for (const item of dropped) { inFlight.delete(item.key); item.reject(new Error(reason)); }
    }
    function stats() { return { cached: cache.size, active, queued: queue.length, inFlight: inFlight.size, requested, loaded, failed }; }
    return { load, clear, cancelPending, stats, get: (provider, z, x, y) => cacheGet(`${provider}/${z}/${x}/${y}`) };
  }
  return { PROVIDERS, MIN_ZOOM, MAX_ZOOM, MAX_MERC_LAT, lonLatToTileFloat, lonLatToTile, tileBounds, rangeForBounds, tileRangeForBounds, fitZoomForBounds, tilesInRange, urlFor, createManager };
});
