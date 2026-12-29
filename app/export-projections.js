'use strict';
/* GeoLoom export — WGS84 projections and coordinate helpers.
   Projection math works in the browser as window.GeoLoomProj and in Node for tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GeoLoomProj = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), E = Math.sqrt(E2);
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rad = d => d * D2R, deg = r => r * R2D;

  const normLon = lon => {
    const v = Number(lon) % 360;
    return v > 180 ? v - 360 : v < -180 ? v + 360 : v;
  };
  function zoneFor(lon, system = 'utm') { lon = normLon(lon); return system === 'gk' ? Math.floor(((lon + 360) % 360) / 6) + 1 : clamp(Math.floor((lon + 180) / 6) + 1, 1, 60); }
  function utmConstants(zone, system) {
    const gk = system === 'gk';
    return { k0: gk ? 1 : 0.9996, lon0: gk ? zone * 6 - 3 : zone * 6 - 183, east0: gk ? zone * 1e6 + 500000 : 500000, north0: 0 };
  }
  function meridionalArc(phi) {
    const e4 = E2 * E2, e6 = e4 * E2;
    return A * ((1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi - (3 * E2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * phi) + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * phi) - (35 * e6 / 3072) * Math.sin(6 * phi));
  }
  function tmForward(lon, lat, zone, system) {
    const c = utmConstants(zone, system), phi = (Number(lat) || 0) * D2R, sinp = Math.sin(phi), cosp = Math.cos(phi), tanp = Math.tan(phi);
    const N = A / Math.sqrt(1 - E2 * sinp * sinp), T = tanp * tanp, C = (E2 / (1 - E2)) * cosp * cosp, Aa = normLon(lon - c.lon0) * D2R * cosp, ep2 = E2 / (1 - E2), M = meridionalArc(phi);
    return {
      x: c.k0 * N * (Aa + (1 - T + C) * Aa ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * Aa ** 5 / 120) + c.east0,
      y: c.k0 * (M + N * tanp * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * Aa ** 6 / 720)) + c.north0
    };
  }
  function tmInverse(x, y, zone, system) {
    const c = utmConstants(zone, system), ep2 = E2 / (1 - E2), e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
    const M = (y - c.north0) / c.k0, mu = M / (A * (1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 ** 3 / 256));
    const phi1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
    const s1 = Math.sin(phi1), c1 = Math.cos(phi1), C1 = ep2 * c1 * c1, T1 = Math.tan(phi1) ** 2, N1 = A / Math.sqrt(1 - E2 * s1 * s1), R1 = A * (1 - E2) / Math.pow(1 - E2 * s1 * s1, 1.5), D = (x - c.east0) / (N1 * c.k0);
    const lat = phi1 - (N1 * Math.tan(phi1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
    const lon = c.lon0 * D2R + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / c1;
    return { lon: normLon(lon * R2D), lat: clamp(lat * R2D, -89.9999, 89.9999) };
  }
  const clampLat = v => clamp(v, -89.9999, 89.9999);
  const names = {
    native: 'Как на карте', mercator: 'Web Mercator (EPSG:3857)',
    equirect: 'Равнопромежуточная', lcc: 'Ламберт (LCC)',
    albers: 'Альберс (равновеликая)', stereo: 'Стереографическая (полярная)',
    utm: 'UTM / Гаусс–Крюгер'
  };

  function lccConstants(p) {
    const p1 = rad(p.lat1), p2 = rad(Math.abs(Math.abs(p.lat2) - Math.abs(p.lat1)) < 1e-8 ? p.lat2 + .01 : p.lat2);
    const e = E, m = phi => Math.cos(phi) / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
    const t = phi => Math.tan(Math.PI / 4 - phi / 2) / Math.pow((1 - e * Math.sin(phi)) / (1 + e * Math.sin(phi)), e / 2);
    const m1 = m(p1), m2 = m(p2), t1 = t(p1), t2 = t(p2);
    const n = Math.abs(p1 - p2) < 1e-10 ? Math.sin(p1) : Math.log(m1 / m2) / Math.log(t1 / t2);
    const Fn = m1 / (n * Math.pow(t1, n)), rho0 = A * Fn * Math.pow(t(rad(p.lat0)), n);
    return { n, Fn, rho0, t };
  }
  function lccForward(lon, lat, p) {
    const c = p.constants, rho = A * c.Fn * Math.pow(c.t(rad(clampLat(lat))), c.n), th = c.n * rad(normLon(lon - p.lon0));
    return { x: rho * Math.sin(th), y: c.rho0 - rho * Math.cos(th) };
  }
  function lccInverse(x, y, p) {
    const c = p.constants, dy = c.rho0 - y, rho = Math.sign(c.n) * Math.hypot(x, dy);
    if (!Number.isFinite(rho) || rho === 0) return { lon: p.lon0, lat: c.n > 0 ? 89.9999 : -89.9999 };
    const th = Math.atan2(Math.sign(c.n) * x, Math.sign(c.n) * dy);
    let t = Math.pow(rho / (A * c.Fn), 1 / c.n), phi = Math.PI / 2 - 2 * Math.atan(t);
    for (let i = 0; i < 8; i++) phi = Math.PI / 2 - 2 * Math.atan(t * Math.pow((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi)), E / 2));
    return { lon: normLon(p.lon0 + deg(th / c.n)), lat: clamp(deg(phi), -89.9999, 89.9999) };
  }

  function qAlbers(phi) {
    const s = Math.sin(phi), e = E;
    return (1 - E2) * (s / (1 - E2 * s * s) - (1 / (2 * e)) * Math.log((1 - e * s) / (1 + e * s)));
  }
  function albersConstants(p) {
    const p1 = rad(p.lat1), p2 = rad(Math.abs(Math.abs(p.lat2) - Math.abs(p.lat1)) < 1e-8 ? p.lat2 + .01 : p.lat2);
    const m = phi => Math.cos(phi) / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
    const m1 = m(p1), m2 = m(p2), q1 = qAlbers(p1), q2 = qAlbers(p2), q0 = qAlbers(rad(p.lat0));
    const n = Math.abs(p1 - p2) < 1e-10 ? Math.sin(p1) : (m1 * m1 - m2 * m2) / (q2 - q1);
    const C = m1 * m1 + n * q1, rho0 = A * Math.sqrt(Math.max(0, C - n * q0)) / n;
    return { n, C, rho0 };
  }
  function albersForward(lon, lat, p) {
    const c = p.constants, q = qAlbers(rad(clampLat(lat)));
    const rho = A * Math.sqrt(Math.max(0, c.C - c.n * q)) / c.n, th = c.n * rad(normLon(lon - p.lon0));
    return { x: rho * Math.sin(th), y: c.rho0 - rho * Math.cos(th) };
  }
  function albersInverse(x, y, p) {
    const c = p.constants, dy = c.rho0 - y, rho = Math.hypot(x, dy), th = Math.atan2(Math.sign(c.n) * x, Math.sign(c.n) * dy);
    const q = (c.C - (rho * c.n / A) ** 2) / c.n;
    let phi = Math.asin(clamp(q / 2, -0.999999, 0.999999));
    for (let i = 0; i < 10; i++) {
      const s = Math.sin(phi), cosp = Math.cos(phi), den = 1 - E2 * s * s;
      const qq = qAlbers(phi), dq = 2 * (1 - E2) * cosp / (den * den);
      if (Math.abs(dq) < 1e-14) break;
      phi -= (qq - q) / dq;
    }
    return { lon: normLon(p.lon0 + deg(th / c.n)), lat: clamp(deg(phi), -89.9999, 89.9999) };
  }

  function stereoConstants(p) {
    const south = p.lat1 < 0, absLat = Math.abs(p.lat1), phic = rad(clamp(absLat, 1, 89.5));
    const mc = Math.cos(phic) / Math.sqrt(1 - E2 * Math.sin(phic) ** 2);
    const tc = Math.tan(Math.PI / 4 - phic / 2) / Math.pow((1 - E * Math.sin(phic)) / (1 + E * Math.sin(phic)), E / 2);
    return { south, mc, tc };
  }
  function stereoForward(lon, lat, p) {
    const c = p.constants, absLat = (c.south ? -1 : 1) * clampLat(lat);
    const phi = rad(absLat), t = Math.tan(Math.PI / 4 - phi / 2) / Math.pow((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi)), E / 2);
    const rho = A * c.mc * t / c.tc, th = rad(normLon(lon - p.lon0));
    return { x: rho * Math.sin(th), y: (c.south ? 1 : -1) * rho * Math.cos(th) };
  }
  function stereoInverse(x, y, p) {
    const c = p.constants, rho = Math.hypot(x, y);
    if (rho < 1e-9) return { lon: p.lon0, lat: c.south ? -89.9999 : 89.9999 };
    const th = Math.atan2(x, (c.south ? 1 : -1) * y);
    const t = rho * c.tc / (A * c.mc);
    let phi = Math.PI / 2 - 2 * Math.atan(t);
    for (let i = 0; i < 8; i++) phi = Math.PI / 2 - 2 * Math.atan(t * Math.pow((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi)), E / 2));
    const lat = clampLat(deg(phi)) * (c.south ? -1 : 1);
    return { lon: normLon(p.lon0 + deg(th)), lat };
  }

  function forward(id, lon, lat, params) {
    const p = params; lon = normLon(lon); lat = clampLat(lat);
    if (id === 'mercator') {
      const latC = clamp(lat, -85.05112878, 85.05112878), phi = rad(latC);
      return { x: A * rad(normLon(lon - p.lon0)), y: A * Math.log(Math.tan(Math.PI / 4 + phi / 2)) };
    }
    if (id === 'equirect') {
      const sp = Math.cos(rad(clamp(p.lat1, -80, 80)));
      return { x: A * rad(normLon(lon - p.lon0)) * sp, y: A * rad(lat - p.lat0) };
    }
    if (id === 'lcc') return lccForward(lon, lat, p);
    if (id === 'albers') return albersForward(lon, lat, p);
    if (id === 'stereo') return stereoForward(lon, lat, p);
    return tmForward(lon, lat, p.zone, p.system);
  }
  function inverse(id, x, y, params) {
    const p = params; x = Number(x) || 0; y = Number(y) || 0;
    if (id === 'mercator') {
      const lon = p.lon0 + deg(x / A), phi = Math.atan(Math.sinh(y / A));
      return { lon: normLon(lon), lat: clamp(deg(phi), -85.05112878, 85.05112878) };
    }
    if (id === 'equirect') {
      const sp = Math.cos(rad(clamp(p.lat1, -80, 80)));
      return { lon: normLon(p.lon0 + deg(x / (A * sp))), lat: clamp(p.lat0 + deg(y / A), -89.9999, 89.9999) };
    }
    if (id === 'lcc') return lccInverse(x, y, p);
    if (id === 'albers') return albersInverse(x, y, p);
    if (id === 'stereo') return stereoInverse(x, y, p);
    return tmInverse(x, y, p.zone, p.system);
  }


  // Derive local parameters from this snapshot, not the previous sheet.
  function create(id, lon, lat, system = 'utm') {
    const sign = lat < 0 ? -1 : 1;
    const mid = sign * clamp(Math.abs(lat), 5, 80);
    const p = { lon0: lon, lat0: lat, lat1: mid - 4, lat2: mid + 4 };
    if (id === 'mercator') p.lon0 = 0;
    if (id === 'lcc') p.constants = lccConstants(p);
    if (id === 'albers') p.constants = albersConstants(p);
    if (id === 'equirect') p.lat1 = clamp(lat, -80, 80);
    if (id === 'stereo') {
      p.lat1 = sign * 70;
      p.constants = stereoConstants(p);
    }
    if (id === 'utm') {
      p.system = system;
      p.zone = zoneFor(lon, system);
      p.lon0 = utmConstants(p.zone, system).lon0;
    }
    // The zone and hemisphere are fixed across a sheet, including equator crossings.
    const northing = id === 'utm' && system === 'utm' && lat < 0 ? 10000000 : 0;
    const project = (lng, phi) => {
      const pt = forward(id, lng, phi, p);
      pt.y += northing;
      return pt;
    };
    const unproject = (x, y) => inverse(id, x, y - northing, p);
    return { project, unproject, params: p };
  }

  // Interpolate the inverse transform on a fine mesh. One cached raster per
  // snapshot serves both preview and PNG, independent of the sheet layout.
  function resample(source, locate) {
    const out = document.createElement('canvas');
    const w = out.width = source.width, h = out.height = source.height;
    const ctx = out.getContext('2d');
    const input = source.getContext('2d').getImageData(0, 0, w, h).data;
    const pixels = ctx.createImageData(w, h), dst = pixels.data;
    const step = 12;
    const row = y => Array.from({ length: Math.ceil(w / step) + 1 },
      (_, i) => locate(Math.min(w, i * step) / w, y / h));
    let top = row(0);
    for (let y = 0; y < h; y += step) {
      const bottom = row(Math.min(h, y + step)), height = Math.min(step, h - y);
      for (let x = 0; x < w; x += step) {
        const i = x / step, width = Math.min(step, w - x);
        const a = top[i], b = top[i + 1], c = bottom[i], d = bottom[i + 1];
        if (!a || !b || !c || !d) continue;
        for (let j = 0; j < height; j++) {
          const t = (j + .5) / height;
          const left = a.x + t * (c.x - a.x), upper = a.y + t * (c.y - a.y);
          const dx = (b.x + t * (d.x - b.x) - left) / width;
          const dy = (b.y + t * (d.y - b.y) - upper) / width;
          for (let k = 0; k < width; k++) {
            const sx = clamp(left + (k + .5) * dx - .5, 0, w - 1);
            const sy = clamp(upper + (k + .5) * dy - .5, 0, h - 1);
            const ix = Math.floor(sx), iy = Math.floor(sy), u = sx - ix, v = sy - iy;
            const l = 4 * (iy * w + ix), r = ix < w - 1 ? l + 4 : l;
            const down = iy < h - 1 ? w * 4 : 0, pos = 4 * ((y + j) * w + x + k);
            for (let n = 0; n < 4; n++) {
              dst[pos + n] = (1 - v) * ((1 - u) * input[l+n] + u * input[r+n])
                + v * ((1 - u) * input[l+down+n] + u * input[r+down+n]);
            }
          }
        }
      }
      top = bottom;
    }
    ctx.putImageData(pixels, 0, 0);
    return out;
  }

  function raster(snap, id, system, geometryOnly = false) {
    if (!snap || snap.camera !== 'top' || id === 'native' || !snap.transform) return null;
    const key = id + system;
    if (snap.projected?.key === key) return snap.projected;
    const [lon, lat] = snap.center;
    const { project, unproject, params } = create(id, lon, lat, system);
    const origin = project(lon, lat), east = project(lon + .0001, lat);
    // Keep XY continuous when a Mercator crop straddles the antimeridian.
    const localX = x => id === 'mercator' ? A * rad(normLon(deg((x - origin.x) / A))) : x - origin.x;
    const units = Math.hypot(localX(east.x), east.y - origin.y) / (.0001 * D2R * A * Math.cos(rad(lat)));
    let scale = units * snap.metersPerPixel;
    const { cssW, cssH, transform: tr, canvas } = snap;
    const geo = (u, v) => unproject(origin.x + (u - .5) * cssW * scale, origin.y - (v - .5) * cssH * scale);
    const locate = (u, v) => {
      const g = geo(u, v);
      if (!Number.isFinite(g.lon + g.lat) || (id === 'utm' && Math.abs(normLon(g.lon - params.lon0)) > 9)) return null;
      const check = project(g.lon, g.lat);
      if (Math.hypot(localX(check.x) - (u - .5) * cssW * scale,
          check.y - origin.y + (v - .5) * cssH * scale) > scale * .25) return null;
      const ll = new maplibregl.LngLat(g.lon, g.lat);
      if (tr.isLocationOccluded(ll)) return null;
      const p = tr.locationToScreenPoint(ll);
      if (!(p.x >= 0 && p.x <= cssW && p.y >= 0 && p.y <= cssH)) return null;
      return { x: p.x * canvas.width / cssW, y: p.y * canvas.height / cssH };
    };
    // Reduce coverage to stay inside the captured pixels, including the globe limb.
    const fits = () => {
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        if (!locate(t, 0) || !locate(t, 1) || !locate(0, t) || !locate(1, t)) return false;
      }
      return true;
    };
    if (!(scale > 0) || !Number.isFinite(scale)) return null;
    if (!fits()) {
      let low = 0, high = scale;
      for (let k = 0; k < 15; k++) {
        scale = (high + low) / 2;
        if (fits()) low = scale; else high = scale;
      }
      scale = low * .999;
      if (!(scale > 0)) return null;
    }
    const xy = (lng, phi) => {
      const pt = project(lng, phi);
      return { x: .5 + localX(pt.x) / scale / cssW, y: .5 - (pt.y - origin.y) / scale / cssH };
    };
    if (geometryOnly) return { geo, xy };
    const image = resample(canvas, locate);
    snap.projected = { key, image, geo, xy, params, metersPerPixel: scale / units };
    return snap.projected;
  }
  return { names, create, raster, normLon, zoneFor, utmConstants, tmForward, tmInverse };
});
