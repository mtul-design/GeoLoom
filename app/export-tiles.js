'use strict';
// A single transient MapLibre raster below the existing overlays. No tile URL
// or source ID is accepted from a document, form field or saved preference.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ExportTiles = factory();
})(globalThis, function () {
  const LIMIT = 1024, ID = 'geoloom-export-detail';
  const bases = ['overview', 'hdBase', 'satellite', 'hd'];
  function provider(requested = 0) {
    if (preferences.base === 'osm') return 'osm';
    if (preferences.base !== 'satellite') return null;
    return requested > providers.satellite.maxzoom || satelliteMode() === 'esri' || desiredSatellite() === 'hd' ? 'hd' : 'satellite';
  }
  function options(zoom, z) {
    return { tileSize: 512 * 2 ** Math.min(0, Math.floor(zoom) - z), maxzoom: z,
      minzoom: 0, roundZoom: true, calculateTileZoom: () => z };
  }
  function printZoom(zoom, canvas, page) {
    // A 256 px XYZ tile covers 512 CSS pixels at the same MapLibre zoom.
    const ratio = Math.max(page.w / canvas.clientWidth, page.h / canvas.clientHeight, 1);
    return Math.max(0, Math.ceil(zoom + 1 + Math.log2(ratio)));
  }
  // Convert the printed frame to a perimeter in XYZ coordinates. For each
  // tile row clip boundary segments to that strip, including partial tiles.
  function frameFilter(map, frame, place, projection) {
    const canvas = map.getCanvas(), origin = map.getCenter().lng / 360 + .5;
    const ring = [], steps = 64;
    let west = Infinity, east = -Infinity;
    for (let edge = 0; edge < 4; edge++) for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const u = (frame.x + [t,1,1-t,0][edge] * frame.w - place.dx) / place.dw;
      const v = (frame.y + [0,t,1,1-t][edge] * frame.h - place.dy) / place.dh;
      const point = new maplibregl.Point(u * canvas.clientWidth, v * canvas.clientHeight);
      if (!projection && !map.transform.isPointOnMapSurface(point)) return null;
      const ll = projection ? projection.geo(u,v) : map.unproject(point);
      if (!ll || Math.abs(ll.lat) > 84) return null;
      const m = maplibregl.MercatorCoordinate.fromLngLat([ll.lng ?? ll.lon, ll.lat]);
      const x = m.x + Math.round(origin - m.x);
      west = Math.min(west, x); east = Math.max(east, x);
      ring.push({x, y: m.y});
    }
    if (east - west > .45) return null;
    const rows = new Map();
    return (z, x, y) => {
      const n = 2 ** z, key = z + '/' + y;
      if (!rows.has(key)) {
        let left = Infinity, right = -Infinity;
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i+1) % ring.length];
          if (Math.min(a.y,b.y)*n > y+1 || Math.max(a.y,b.y)*n < y) continue;
          const at = row => a.x + (b.x-a.x) * Math.max(0, Math.min(1, (row/n-a.y)/(b.y-a.y)));
          const l = a.y === b.y ? a.x : at(y), r = a.y === b.y ? b.x : at(y+1);
          left = Math.min(left,l,r); right = Math.max(right,l,r);
        }
        rows.set(key, [left*n, right*n]);
      }
      const [l,r] = rows.get(key);
      return [x, x-n, x+n].some(a => a < r && a+1 > l);
    };
  }
  function plan(map, requested, max, include = null, limit = LIMIT) {
    const zoom = map.getZoom();
    // Walk upwards to avoid enumerating millions of tiles for a global view.
    let result = null;
    for (let z = 0; z <= Math.min(requested, max); z++) {
      const tiles = map.coveringTiles({ ...options(zoom, z), terrain: map.terrain });
      if (!tiles.length || tiles.length > (include ? 4096 : limit) || tiles.some(t => t.canonical.z !== z)) break;
      const total = include ? tiles.filter(({canonical: t}) => include(z, t.x, t.y)).length : tiles.length;
      if (!total || total > limit) break;
      result = { z, total };
    }
    return result;
  }

  async function load(kind, z, x, y, signal) {
    const key = [z, x, y].join('/');
    if (kind === 'satellite' && z <= OVERVIEW_MAX_ZOOM) {
      const response = await fetch('data/sentinel/' + key + '.jpg', { signal, cache: 'no-store' });
      if (!response.ok) throw Error('Нет локального тайла');
      return response.arrayBuffer();
    }
    return readTile(key, signal, 'auto', kind === 'satellite', 'export');
  }

  // The terrain renderer drapes satellite imagery into fixed-size textures.
  // Subdivide only its render grid, leaving the underlying DEM source alone.
  function refineTerrain(map, z) {
    const grid = map.terrain?.tileManager;
    if (!grid?.freeRtt || !map._update || !grid.tileSize) return () => {};
    const previous = grid.tileSize;
    const texture = previous * map.terrain.qualityFactor;
    if (!(texture > 0)) return () => {};
    const level = z - Math.log2(texture / 256);
    const size = Math.max(32, 512 * 2 ** (Math.floor(map.getZoom()) - level));
    if (size >= previous) return () => {};
    const apply = value => { grid.tileSize = value; grid.freeRtt(); map._update(); };
    apply(size);
    return () => apply(previous);
  }

  function boostBuffer(map, z) {
    const c = map.getCanvas(), w = c.clientWidth, h = c.clientHeight;
    const native = c.width / w;
    const ratio = Math.min(8192 / Math.max(w, h), Math.sqrt(24000000 / (w * h)), 2 ** (z - map.getZoom() - 1));
    if (!(ratio > native + .05) || !map._resizeCanvas || !map.painter?.resize) return () => {};
    // Same drawing-buffer path as navigation.js, without synthetic move events.
    const resize = r => { map._resizeCanvas(w, h, r); map.painter.resize(w, h, r); map.triggerRepaint(); };
    resize(ratio);
    return () => resize(native);
  }

  async function capture(map, requested, signal, progress, takeFrame, include = null) {
    const kind = provider(requested);
    if (!kind || map.getSource(ID) || map.getLayer(ID)) throw Error('Подложка недоступна');
    const config = kind === 'osm' ? {maxzoom:14} : providers[kind], view = plan(map, requested, config.maxzoom, include);
    if (!view) throw Error('Слишком большой охват');
    const { z } = view;
    if (kind === 'osm') {
      const source = map.getSource('osm');
      if (!source) throw Error('Слой улиц ещё не готов');
      const nativeSize=source.tileSize, old = source.calculateTileZoom, end = Date.now()+25000;
      const info = {name:'OpenStreetMap',z,requested,total:view.total,loaded:0};
      const restore = boostBuffer(map,z+1);
      let failed = false;
      const onError = e => { if (e.sourceId === 'osm') failed = true; };
      map.on('error',onError);
      try {
        progress(info);
        // Low-pitch views use tileSize directly, tilted views use calculateTileZoom.
        source.tileSize = 512 * 2 ** (Math.floor(map.getZoom()) - z);
        source.calculateTileZoom = () => z;
        map._update(true);
        do {
          signal.throwIfAborted();
          if (failed || Date.now()>end) throw Error('Не удалось загрузить улицы');
          await new Promise(resolve=>setTimeout(resolve,80));
        } while (!map.isSourceLoaded('osm') || map._sourcesDirty);
        signal.throwIfAborted();
        const frame = await takeFrame();
        if (!frame || failed) throw Error('Не удалось получить кадр улиц');
        info.loaded = info.total;
        frame.tiles = {...info,width:frame.width,height:frame.height};
        return frame;
      } finally {
        map.off('error',onError);
        source.tileSize=nativeSize;
        if (old === undefined) delete source.calculateTileZoom;
        else source.calculateTileZoom = old;
        restore();
        map._update(true);
      }
    }
    const name = kind === 'hd' ? 'Esri World Imagery' : 'EOX Sentinel-2';
    const layers = map.getStyle().layers;
    const index = layers.findLastIndex(layer => bases.includes(layer.id));
    if (index < 0) throw Error('Нет спутниковой подложки');
    const info = { name, z, requested, total: view.total, loaded: 0, failed: 0, bytes: 0 };
    progress(info);
    const jobs = new Map(), controller = new AbortController();
    const abort = () => controller.abort();
    signal.throwIfAborted();
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 120000);
    const protocol = 'geoloomdetail';
    let restore = () => {}, restoreTerrainGrid = () => {};
    try {
      maplibregl.addProtocol(protocol, async ({ url }) => {
        const match = /^geoloomdetail:\/\/(\d+)\/(\d+)\/(\d+)$/.exec(url);
        const x = Number(match?.[2]), y = Number(match?.[3]);
        if (match && include && !include(z, x, y)) return { data: BLANK_TILE.slice(0) };
        if (!match || +match[1] !== z || x >= 2 ** z || y >= 2 ** z || (!jobs.has(url) && jobs.size >= LIMIT)) {
          info.failed++; return { data: BLANK_TILE.slice(0) };
        }
        if (!jobs.has(url)) {
          const job = load(kind, z, x, y, controller.signal).then(data => {
            if (!data.byteLength || data.byteLength === BLANK_TILE.byteLength || data.byteLength > 4 * 1024 * 1024) throw Error('Некорректный тайл');
            info.bytes += data.byteLength;
            if (info.bytes > 64 * 1024 * 1024) {
              controller.abort(new RangeError('Лимит тайлов 64 МиБ'));
              throw controller.signal.reason;
            }
            info.loaded++;
            return data;
          }).catch(() => { info.failed++; return BLANK_TILE; }).finally(() => {
            if (!controller.signal.aborted) progress(info);
          });
          jobs.set(url, job);
          info.total = Math.max(info.total, jobs.size);
        }
        return { data: (await jobs.get(url)).slice(0) };
      });
      const opts = options(map.getZoom(), z);
      map.addSource(ID, { type: 'raster', tiles: [protocol + '://{z}/{x}/{y}'],
        tileSize: opts.tileSize, maxzoom: z, attribution: config.attribution });
      map.getSource(ID).calculateTileZoom = opts.calculateTileZoom;
      restoreTerrainGrid = refineTerrain(map, z);
      map.addLayer({ id: ID, source: ID, type: 'raster', paint: { 'raster-fade-duration': 0 } }, layers[index+1]?.id);
      await new Promise((resolve, reject) => {
        const finish = err => {
          map.off('render', check); map.off('error', error);
          controller.signal.removeEventListener('abort', cancel);
          if (err) reject(err); else resolve();
        };
        const cancel = () => finish(controller.signal.reason);
        const error = e => { if (e.sourceId === ID) finish(Error('Ошибка тайла')); };
        const check = () => {
          if (info.failed) return finish(Error('Загружены не все тайлы'));
          if (jobs.size && info.loaded === jobs.size && map.isSourceLoaded(ID)) finish();
        };
        controller.signal.addEventListener('abort', cancel, { once: true });
        map.on('error', error); map.on('render', check); map.triggerRepaint();
      });
      controller.signal.throwIfAborted();
      restore = boostBuffer(map, z);
      const frame = await takeFrame();
      if (!frame || info.failed || !map.isSourceLoaded(ID)) throw Error('Не удалось получить кадр');
      info.total = info.loaded;
      frame.tiles = { ...info, width: frame.width, height: frame.height };
      return frame;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      abort();
      try {
        if (map.getLayer(ID)) map.removeLayer(ID);
        if (map.getSource(ID)) map.removeSource(ID);
      } finally {
        maplibregl.removeProtocol(protocol);
        try { restoreTerrainGrid(); } finally { restore(); }
      }
    }
  }
  return { provider, plan, capture, printZoom, frameFilter };
});
