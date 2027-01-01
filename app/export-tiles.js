'use strict';
// A single transient MapLibre raster below the existing overlays. No tile URL
// or source ID is accepted from a document, form field or saved preference.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ExportTiles = factory();
})(globalThis, function () {
  const LIMIT = 1024, ID = 'geoloom-export-detail';
  const bases = ['hdMid', 'overview', 'hdBase', 'satellite', 'hd'];
  function provider(requested = 0) {
    if (preferences.base === 'osm') return 'osm';
    if (preferences.base !== 'satellite') return null;
    return requested > providers.satellite.maxzoom || satelliteMode() === 'esri' || desiredSatellite() === 'hd' ? 'hd' : 'satellite';
  }
  function options(zoom, z) {
    return { tileSize: 512 * 2 ** Math.min(0, Math.floor(zoom) - z), maxzoom: z,
      minzoom: 0, roundZoom: true, calculateTileZoom: () => z };
  }
  function zoomForPixels(zoom, ratio, tileSize) {
    return Math.max(0, Math.ceil(zoom + Math.log2(512 * Math.max(1, ratio) / tileSize)));
  }
  function printZoom(zoom, canvas, page, tileSize = 256) {
    // A 256 px XYZ tile covers 512 CSS pixels at the same MapLibre zoom.
    const ratio = Math.max(page.w / canvas.clientWidth, page.h / canvas.clientHeight, 1);
    return zoomForPixels(zoom, ratio, tileSize);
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

  function boostBuffer(map, z, pixelRatio) {
    const c = map.getCanvas(), w = c.clientWidth, h = c.clientHeight;
    const native = c.width / w;
    const ratio = Math.min(8192 / Math.max(w, h), Math.sqrt(24000000 / (w * h)), pixelRatio ?? 2 ** (z - map.getZoom() - 1));
    if (!(ratio > native + .05) || !map._resizeCanvas || !map.painter?.resize) return () => {};
    // Same drawing-buffer path as navigation.js, without synthetic move events.
    const resize = r => { map._resizeCanvas(w, h, r); map.painter.resize(w, h, r); map.triggerRepaint(); };
    resize(ratio);
    return () => resize(native);
  }

  function visibleSources(map) {
    const seen = new Set(), result = [], zoom = map.getZoom();
    const style = map.getStyle();
    for (const layer of style?.layers || []) {
      const id = layer.source;
      if (!id || seen.has(id) || id === ID || layer.layout?.visibility === 'none' ||
          zoom < (layer.minzoom ?? 0) || zoom >= (layer.maxzoom ?? 25)) continue;
      const paint = layer.paint || {};
      if (layer.type === 'symbol' ? paint['text-opacity'] === 0 && paint['icon-opacity'] === 0 :
          paint[layer.type + '-opacity'] === 0) continue;
      const source = map.getSource(id);
      if (!source || !['raster','vector'].includes(source.type)) continue;
      seen.add(id);
      result.push({id,source,max:style.sources?.[id]?.maxzoom ?? source.maxzoom ?? 22});
    }
    return result;
  }

  function selection(map) {
    const visible = visibleSources(map);
    const satellite = preferences.base === 'satellite' && visible.some(s=>bases.includes(s.id));
    const layers = visible.filter(s=>!satellite || !bases.includes(s.id));
    const max = Math.max(satellite ? providers.hd.maxzoom : 0,...layers.map(s=>s.max));
    return {satellite,layers,max,count:layers.length+Number(satellite)};
  }

  function estimate(map, requested, max, include, printRatio = null) {
    const {satellite,layers} = selection(map);
    const base = satellite ? plan(map,requested,Math.min(max,providers.hd.maxzoom),include) : null;
    const levels = layers.map(({id,max:cap,source})=>{
      // Vector tiles carry zoom-dependent features and labels. Keep the map's
      // native selection and render those features at the output resolution.
      if (source.type === 'vector') {
        const tiles = map.coveringTiles({tileSize:source.tileSize, minzoom:source.minzoom,
          maxzoom:cap, roundZoom:source.roundZoom, terrain:map.terrain});
        return {id, z:tiles[0]?.canonical.z ?? Math.min(cap, Math.floor(map.getZoom())),
          total:0, native:true};
      }
      const target = printRatio === null ? requested : zoomForPixels(map.getZoom(), printRatio, source.tileSize);
      const level = plan(map,Math.max(Math.ceil(target),source.minzoom||0),cap);
      if (!level || level.z < (source.minzoom||0)) throw Error('Слишком большой охват');
      return {id,...level};
    });
    const rasterLevels = levels.filter(l => !l.native).map(l => l.z);
    const z = base || rasterLevels.length ? Math.max(base?.z ?? 0, ...rasterLevels) : requested;
    return {z,
      total:(base?.total??0)+levels.reduce((sum,l)=>sum+l.total,0),levels,base};
  }

  async function capture(map, requested, signal, progress, takeFrame, include = null, printRatio = null) {
    signal.throwIfAborted();
    const {satellite,layers,max} = selection(map);
    if (!layers.length && satellite) return captureSatellite(map,requested,signal,progress,takeFrame,include,printRatio);
    if (!layers.length) throw Error('Нет видимых тайловых слоёв');
    const {levels,total,z,base} = estimate(map,requested,max,include,printRatio);
    const undo = [], end = Date.now()+30000;
    let failed = false;
    const onError = e => { if (layers.some(l=>l.id===e.sourceId)) failed=true; };
    const info = {name:layers.length===1 && layers[0].id==='osm' && !satellite ?
      'OpenStreetMap' : 'Источников: '+(layers.length+Number(satellite)),z,requested,total,loaded:0,levels,baseZoom:base?.z};
    map.on('error',onError);
    try {
      layers.forEach(({source},i)=>{
        if (levels[i].native) return;
        const size=source.tileSize, old=source.calculateTileZoom, level=levels[i].z;
        undo.push(()=>{
          source.tileSize=size;
          if(old===undefined) delete source.calculateTileZoom;
          else source.calculateTileZoom=old;
        });
        source.tileSize=512*2**(Math.floor(map.getZoom())-level);
        source.calculateTileZoom=()=>level;
      });
      map._update(true);
      do {
        await new Promise(resolve=>setTimeout(resolve,80));
        signal.throwIfAborted();
        if (failed || Date.now()>end) throw Error('Не удалось загрузить видимые слои');
        info.loaded=levels.reduce((n,l)=>n+(map.isSourceLoaded(l.id)?l.total:0),0);
        progress(info);
      } while (map._sourcesDirty || layers.some(l=>!map.isSourceLoaded(l.id)));
      // Allow raster fade-in to complete before reading the frame.
      const fade=Math.max(0,...map.getStyle().layers.filter(l=>l.type==='raster' &&
        levels.some(s=>s.id===l.source)).map(l=>Number(l.paint?.['raster-fade-duration']??300)||0));
      if(fade) await new Promise(resolve=>setTimeout(resolve,Math.min(fade,1000)));
      signal.throwIfAborted();
      let frame;
      if(satellite){
        const loaded=info.loaded;
        frame=await captureSatellite(map,requested,signal,p=>{
          info.loaded=loaded+p.loaded;info.bytes=p.bytes;progress(info);
        },takeFrame,include,printRatio);
      }else{
        undo.push(boostBuffer(map,requested,printRatio));
        frame=await takeFrame();
      }
      signal.throwIfAborted();
      if(!frame || failed) throw Error('Не удалось получить кадр');
      frame.tiles={...info,loaded:total,width:frame.width,height:frame.height};
      return frame;
    } finally {
      map.off('error',onError);
      for(const restore of undo.reverse()) restore();
      map._update(true);
    }
  }

  async function captureSatellite(map, requested, signal, progress, takeFrame, include = null, printRatio = null) {
    const kind = provider(requested);
    if (!kind || map.getSource(ID) || map.getLayer(ID)) throw Error('Подложка недоступна');
    const config = providers[kind], view = plan(map, requested, config.maxzoom, include);
    if (!view) throw Error('Слишком большой охват');
    const { z } = view;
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
      restore = boostBuffer(map, z, printRatio);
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
  return { visibleSources, selection, estimate, provider, plan, capture, printZoom, frameFilter };
});
