'use strict';
/* GeoLoom export prototype — WGS84 projections and coordinate helpers.
   Pure module: works in the browser as window.GeoLoomProj and in Node for tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GeoLoomProj = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), E = Math.sqrt(E2);
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rad = d => d * D2R, deg = r => r * R2D;

  const PROJECTIONS = {
    mercator: {
      label: 'Web Mercator (EPSG:3857)', params: [],
      defaults: {}
    },
    equirect: {
      label: 'Равнопромежуточная', params: [{ key: 'lat1', label: 'Стандартная параллель, °', def: 42.5, min: -80, max: 80, step: 1 }],
      defaults: { lat1: 42.5, lon0: 12.5, lat0: 42.5 }
    },
    lcc: {
      label: 'Ламберт (LCC)', params: [
        { key: 'lat1', label: 'φ₁, °', def: 38, min: -80, max: 80, step: 0.5 },
        { key: 'lat2', label: 'φ₂, °', def: 46, min: -80, max: 80, step: 0.5 }
      ],
      defaults: { lon0: 12.5, lat0: 42.5, lat1: 38, lat2: 46 }
    },
    albers: {
      label: 'Альберс (равновеликая)', params: [
        { key: 'lat1', label: 'φ₁, °', def: 38, min: -80, max: 80, step: 0.5 },
        { key: 'lat2', label: 'φ₂, °', def: 46, min: -80, max: 80, step: 0.5 }
      ],
      defaults: { lon0: 12.5, lat0: 42.5, lat1: 38, lat2: 46 }
    },
    stereo: {
      label: 'Стереографическая (полярная)', params: [
        { key: 'lat1', label: 'Широта масштаба, °', def: 70, min: -89, max: 89, step: 1 }
      ],
      defaults: { lon0: 12.5, lat0: 42.5, lat1: 70 }
    },
    utm: {
      label: 'UTM / Гаусс–Крюгер', params: [
        { key: 'zone', label: 'Зона', def: 33, min: 1, max: 60, step: 1, int: true }
      ],
      defaults: { zone: 33, system: 'utm', lon0: 15, lat0: 0, lat1: 42.5, lat2: 46 }
    }
  };

  function clampLat(lat) { return clamp(Number(lat) || 0, -89.9999, 89.9999); }
  function normLon(lon) { let v = Number(lon) || 0; while (v > 180) v -= 360; while (v < -180) v += 360; return v; }

  function normalizeParams(id, params) {
    const meta = PROJECTIONS[id] || PROJECTIONS.mercator, def = meta.defaults || {}, p = params || {};
    if (p._norm) return p;
    const out = { _norm: true, lon0: Number.isFinite(Number(p.lon0)) ? Number(p.lon0) : (def.lon0 != null ? def.lon0 : 0), lat0: Number.isFinite(Number(p.lat0)) ? Number(p.lat0) : (def.lat0 != null ? def.lat0 : 0) };
    out.lat1 = Number.isFinite(Number(p.lat1)) ? Number(p.lat1) : (def.lat1 != null ? def.lat1 : 0);
    out.lat2 = Number.isFinite(Number(p.lat2)) ? Number(p.lat2) : (def.lat2 != null ? def.lat2 : 0);
    out.system = p.system === 'gk' ? 'gk' : 'utm';
    out.zone = clamp(Math.round(Number(p.zone) || def.zone || 33), 1, 60);
    if (id === 'utm') out.lon0 = out.system === 'gk' ? out.zone * 6 - 3 : out.zone * 6 - 183;
    if (id === 'stereo' && Math.abs(out.lat1) < 1) out.lat1 = 70;
    out.lat0 = clamp(out.lat0, -89.5, 89.5); out.lat1 = clamp(out.lat1, -89.5, 89.5); out.lat2 = clamp(out.lat2, -89.5, 89.5);
    return out;
  }
  function zoneFor(id, lon, system = 'utm') {
    lon = normLon(lon);
    if (id !== 'utm') return null;
    if (system === 'gk') return clamp(Math.round((lon + 3) / 6), 1, 60);
    return clamp(Math.floor((lon + 180) / 6) + 1, 1, 60);
  }

  function meridionalArc(phi) {
    const e4 = E2 * E2, e6 = e4 * E2;
    return A * ((1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi
      - (3 * E2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * phi)
      + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * phi)
      - (35 * e6 / 3072) * Math.sin(6 * phi));
  }
  function footpointLat(mu) {
    const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
    return mu + (3 * e1 / 2 - 27 * e1 * e1 * e1 / 32) * Math.sin(2 * mu)
      + (21 * e1 * e1 / 16 - 55 * e1 * e1 * e1 * e1 / 32) * Math.sin(4 * mu)
      + (151 * e1 * e1 * e1 / 96) * Math.sin(6 * mu)
      + (1097 * e1 * e1 * e1 * e1 / 512) * Math.sin(8 * mu);
  }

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
    const c = lccConstants(p), rho = A * c.Fn * Math.pow(c.t(rad(clampLat(lat))), c.n), th = c.n * rad(normLon(lon) - p.lon0);
    return { x: rho * Math.sin(th), y: c.rho0 - rho * Math.cos(th) };
  }
  function lccInverse(x, y, p) {
    const c = lccConstants(p), dy = c.rho0 - y, rho = Math.sign(c.n) * Math.hypot(x, dy);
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
    const c = albersConstants(p), q = qAlbers(rad(clampLat(lat)));
    const rho = A * Math.sqrt(Math.max(0, c.C - c.n * q)) / c.n, th = c.n * rad(normLon(lon) - p.lon0);
    return { x: rho * Math.sin(th), y: c.rho0 - rho * Math.cos(th) };
  }
  function albersInverse(x, y, p) {
    const c = albersConstants(p), dy = c.rho0 - y, rho = Math.hypot(x, dy), th = Math.atan2(x, dy);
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

  function utmConstants(p) {
    const gk = p.system === 'gk';
    return {
      k0: gk ? 1 : 0.9996,
      lon0: gk ? p.zone * 6 - 3 : p.zone * 6 - 183,
      east0: gk ? p.zone * 1e6 + 500000 : 500000,
      north0: 0, gk
    };
  }
  function tmForward(lon, lat, p) {
    const c = utmConstants(p), phi = rad(clampLat(lat)), lam = rad(normLon(lon));
    const sinp = Math.sin(phi), cosp = Math.cos(phi), tanp = Math.tan(phi);
    const N = A / Math.sqrt(1 - E2 * sinp * sinp), T = tanp * tanp, C = (E2 / (1 - E2)) * cosp * cosp;
    const Aa = rad(normLon(lon - c.lon0)) * cosp;
    const ep2 = E2 / (1 - E2);
    const M = meridionalArc(phi), M0 = 0;
    const x = c.k0 * N * (Aa + (1 - T + C) * Aa ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * Aa ** 5 / 120) + c.east0;
    const y = c.k0 * (M - M0 + N * tanp * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Aa ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * Aa ** 6 / 720)) + c.north0;
    return { x, y };
  }
  function tmInverse(x, y, p) {
    const c = utmConstants(p), ep2 = E2 / (1 - E2), e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
    const M = (y - c.north0) / c.k0, mu = M / (A * (1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 ** 3 / 256));
    const phi1 = footpointLat(mu), s1 = Math.sin(phi1), c1 = Math.cos(phi1);
    const C1 = ep2 * c1 * c1, T1 = Math.tan(phi1) ** 2, N1 = A / Math.sqrt(1 - E2 * s1 * s1), R1 = A * (1 - E2) / Math.pow(1 - E2 * s1 * s1, 1.5);
    const D = (x - c.east0) / (N1 * c.k0);
    const lat = phi1 - (N1 * Math.tan(phi1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
    const lon = rad(c.lon0) + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / c1;
    return { lon: normLon(deg(lon)), lat: clamp(deg(lat), -89.9999, 89.9999) };
  }

  function stereoConstants(p) {
    const south = p.lat1 < 0, absLat = Math.abs(p.lat1), phic = rad(clamp(absLat, 1, 89.5));
    const mc = Math.cos(phic) / Math.sqrt(1 - E2 * Math.sin(phic) ** 2);
    const tc = Math.tan(Math.PI / 4 - phic / 2) / Math.pow((1 - E * Math.sin(phic)) / (1 + E * Math.sin(phic)), E / 2);
    return { south, mc, tc };
  }
  function stereoForward(lon, lat, p) {
    const c = stereoConstants(p), absLat = Math.abs(clampLat(lat));
    const phi = rad(absLat), t = Math.tan(Math.PI / 4 - phi / 2) / Math.pow((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi)), E / 2);
    const rho = A * c.mc * t / c.tc, th = rad(normLon(lon) - p.lon0);
    return { x: rho * Math.sin(th), y: (c.south ? 1 : -1) * rho * Math.cos(th) };
  }
  function stereoInverse(x, y, p) {
    const c = stereoConstants(p), rho = Math.hypot(x, y);
    if (rho < 1e-9) return { lon: p.lon0, lat: c.south ? -89.9999 : 89.9999 };
    const th = Math.atan2(x, (c.south ? 1 : -1) * y);
    const t = rho * c.tc / (A * c.mc);
    let phi = Math.PI / 2 - 2 * Math.atan(t);
    for (let i = 0; i < 8; i++) phi = Math.PI / 2 - 2 * Math.atan(t * Math.pow((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi)), E / 2));
    const lat = clamp(deg(phi), 0, 89.9999) * (c.south ? -1 : 1);
    return { lon: normLon(p.lon0 + deg(th)), lat };
  }

  function forward(id, lon, lat, params) {
    const p = normalizeParams(id, params); lon = normLon(lon); lat = clampLat(lat);
    if (id === 'mercator') {
      const latC = clamp(lat, -85.05112878, 85.05112878), phi = rad(latC);
      return { x: A * rad(lon - p.lon0), y: A * Math.log(Math.tan(Math.PI / 4 + phi / 2)) };
    }
    if (id === 'equirect') {
      const sp = Math.cos(rad(clamp(p.lat1, -80, 80)));
      return { x: A * rad(lon - p.lon0) * sp, y: A * rad(lat - p.lat0) };
    }
    if (id === 'lcc') return lccForward(lon, lat, p);
    if (id === 'albers') return albersForward(lon, lat, p);
    if (id === 'stereo') return stereoForward(lon, lat, p);
    return tmForward(lon, lat, p);
  }
  function inverse(id, x, y, params) {
    const p = normalizeParams(id, params); x = Number(x) || 0; y = Number(y) || 0;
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
    return tmInverse(x, y, p);
  }

  function formatCoord(value, format = 'dd', axis = 'lon') {
    const v = Number(value) || 0, abs = Math.abs(v), f = ['dd', 'dms', 'ddm'].includes(format) ? format : 'dd';
    let core;
    if (f === 'dd') core = `${abs.toFixed(2).replace('.', ',')}°`;
    else if (f === 'dms') {
      let d = Math.floor(abs), mf = (abs - d) * 60, m = Math.floor(mf), s = Math.round((mf - m) * 60);
      if (s >= 60) { s = 0; m++; } if (m >= 60) { m = 0; d++; }
      core = `${d}°${String(m).padStart(2, '0')}′${String(s).padStart(2, '0')}″`;
    } else {
      let d = Math.floor(abs), mr = Math.round((abs - d) * 60 * 10) / 10;
      if (mr >= 60) { mr = 0; d++; }
      core = `${d}°${mr.toFixed(1).replace('.', ',').padStart(4, '0')}′`;
    }
    if (!axis) return core;
    const hemi = axis === 'lon' ? (v >= 0 ? 'в. д.' : 'з. д.') : (v >= 0 ? 'с. ш.' : 'ю. ш.');
    return `${core} ${hemi}`;
  }

  // Grid convergence: angle from true north to grid north, east positive, in degrees.
  function convergence(id, lon, lat, params) {
    const p = normalizeParams(id, params), eps = 1e-5;
    const a = forward(id, lon, lat, p), b = forward(id, lon, lat + eps, p);
    const dx = b.x - a.x, dy = b.y - a.y;
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < 1e-9) return 0;
    return -deg(Math.atan2(dx, dy));
  }
  function pointScale(id, lon, lat, params) {
    const p = normalizeParams(id, params), eps = 1e-4;
    const latR = rad(clampLat(lat)), s = Math.sin(latR), c = Math.cos(latR);
    const N = A / Math.sqrt(1 - E2 * s * s), M = A * (1 - E2) / Math.pow(1 - E2 * s * s, 1.5);
    const p0 = forward(id, lon, lat, p), pe = forward(id, lon + eps, lat, p), pn = forward(id, lon, lat + eps, p);
    const de = Math.hypot(pe.x - p0.x, pe.y - p0.y), dn = Math.hypot(pn.x - p0.x, pn.y - p0.y);
    const re = N * c * rad(eps), rn = M * rad(eps);
    const ke = re > 1e-12 ? de / re : 0, kn = rn > 1e-12 ? dn / rn : 0;
    return (ke + kn) / 2 || 1;
  }
  function distanceMeters(lon1, lat1, lon2, lat2) {
    const p1 = rad(clampLat(lat1)), p2 = rad(clampLat(lat2)), dl = rad(normLon(lon2 - lon1));
    const s1 = Math.sin(p1), c1 = Math.cos(p1), s2 = Math.sin(p2), c2 = Math.cos(p2);
    const N1 = A / Math.sqrt(1 - E2 * s1 * s1);
    const mx = c2 * Math.cos(dl) - s1 * s2, my = c2 * Math.sin(dl) * c1;
    return Math.hypot(mx, my) * N1 * 1.02; // local approximation sufficient for scale-bar prototype
  }

  return {
    PROJECTIONS, normalizeParams, zoneFor, forward, inverse, formatCoord, convergence, pointScale, distanceMeters,
    _internals: { qAlbers, meridionalArc, footpointLat, A, E2, E }
  };
});
