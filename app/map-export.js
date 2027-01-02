'use strict';
// Paper map export: live MapLibre capture + compact composition studio + real PNG export.
(() => {
  const DPI_PRESETS = [72, 96, 120, 150, 200, 240, 300, 360, 450, 600];
  function validDpi(value, fallback = 300) {
    const n = Number(value);
    return Number.isInteger(n) && n >= 72 && n <= 600 ? n : fallback;
  }
  const PAPER = { A3: [297, 420], A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4] };
  const STORE_KEY = 'geo.mapExport';
  const MAX_TEXT = 120;
  const FRAME_INSET_LIMIT = 8;
  const frameInset = value => num(value, 0, -FRAME_INSET_LIMIT, FRAME_INSET_LIMIT);
  const ORIENT_LABEL = { portrait: 'Книжная', landscape: 'Альбомная' };
  const SANS = "'IBM Plex Sans','Segoe UI',sans-serif";
  const MONO = "'IBM Plex Mono',Consolas,monospace";
  const SERIF = "Georgia,'Times New Roman',serif";
  const COND = "'Arial Narrow','Roboto Condensed',Impact,sans-serif";
  const OBJ_KEYS = ['title', 'legend', 'scale', 'north', 'watermark'];
  const OBJ_LABELS = { title: 'Название', legend: 'Легенда', scale: 'Масштаб', north: 'Север', watermark: 'Логотип GeoLoom' };
  const LEGACY_STYLES = { modern: 'clean', vintage: 'engraving', relief: 'swiss', classic: 'atlas', block3d: 'dark', decorative: 'poster', soviet: 'military' };

  // 10 стилей композиции; тени у карточек не рисуются.
  const STYLES = {
    clean: {
      label: 'Чистый', desc: 'Белый лист, графит и один синий акцент.',
      paper: '#ffffff', ink: '#17212b', muted: '#66727d', accent: '#2f6fb0', accent2: '#2f6fb0', dark: false,
      mapRadius: 1.6, frameKind: 'hair', frameColor: 'rgba(23,33,43,.42)',
      title: { layout: 'left', font: SANS, weight: 700, size: 7.2, upper: false, subFont: SANS, subWeight: 500, subSize: 2.95, subItalic: false, subUpper: false, authorSize: 2.1, bg: 'rgba(255,255,255,.94)', border: 'rgba(23,33,43,.16)', bw: .22, radius: 1.8, padX: 4.2, padY: 3.1, minW: 88, maxW: 150, accent: 'bar', accentW: 1.1, accentColor: '#2f6fb0' },
      legend: { bg: 'rgba(255,255,255,.94)', border: 'rgba(23,33,43,.16)', bw: .22, radius: 1.8, titleFont: SANS, titleW: 700, titleS: 3.7, titleUpper: false, bodyFont: SANS, bodyW: 500, bodyS: 2.35, tickFont: MONO, tickS: 2.0, accent: 'top', accentW: .55, accentColor: '#2f6fb0' },
      scale: { bg: 'rgba(255,255,255,.88)', border: 'rgba(23,33,43,.18)', bw: .2, radius: 1.2, font: MONO, weight: 500, text: '#17212b', on: '#17212b', off: '#ffffff' },
      pos: { title: 'tl', legend: 'br', north: 'tr', scale: 'bl' }
    },
    atlas: {
      label: 'Атлас', desc: 'Слоновая кость, тёмно-синие чернила и двойная рамка.',
      paper: '#f7f2e7', ink: '#1d2d44', muted: '#5f6a76', accent: '#9e3d2f', accent2: '#9e3d2f', dark: false,
      mapRadius: 0, frameKind: 'atlas',
      title: { layout: 'center', font: SERIF, weight: 700, size: 6.9, upper: false, subFont: SERIF, subWeight: 400, subSize: 3.0, subItalic: true, subUpper: false, authorSize: 2.0, bg: 'rgba(247,242,231,.95)', border: 'rgba(29,45,68,.58)', bw: .3, radius: .3, padX: 5.2, padY: 3.4, minW: 100, maxW: 162, accent: 'double', accentW: .28, accentColor: '#1d2d44' },
      legend: { bg: 'rgba(247,242,231,.95)', border: 'rgba(29,45,68,.58)', bw: .28, radius: .3, titleFont: SERIF, titleW: 700, titleS: 3.8, titleUpper: false, bodyFont: SERIF, bodyW: 500, bodyS: 2.35, tickFont: MONO, tickS: 1.95, accent: 'double', accentW: .22, accentColor: '#1d2d44' },
      scale: { bg: 'rgba(247,242,231,.92)', border: 'rgba(29,45,68,.5)', bw: .22, radius: .3, font: MONO, weight: 500, text: '#1d2d44', on: '#1d2d44', off: '#f7f2e7' },
      pos: { title: 'tc', legend: 'bl', north: 'tr', scale: 'bc' }
    },
    military: { label: 'Генштаб', desc: 'Книжный лист · Гаусс–Крюгер · километровая сетка' },
    swiss: {
      label: 'Швейцарская', desc: 'Светлый лист и коричневые горизонтали для гор и походов.',
      paper: '#fafaf6', ink: '#26332c', muted: '#67726b', accent: '#9f7856', accent2: '#526a80', dark: false,
      mapRadius: 1.2, frameKind: 'swiss',
      title: { layout: 'left', font: SANS, weight: 600, size: 6.8, upper: false, subFont: SANS, subWeight: 500, subSize: 2.95, subItalic: false, subUpper: false, authorSize: 2.05, bg: 'rgba(250,250,246,.95)', border: 'rgba(38,51,44,.16)', bw: .22, radius: 1.0, padX: 4.2, padY: 3.0, minW: 88, maxW: 150, accent: 'top', accentW: .55, accentColor: '#9f7856' },
      legend: { bg: 'rgba(251,251,247,.96)', border: 'rgba(38,51,44,.22)', bw: .22, radius: 1.4, titleFont: SANS, titleW: 600, titleS: 3.6, titleUpper: false, bodyFont: SANS, bodyW: 500, bodyS: 2.3, tickFont: MONO, tickS: 1.95, accent: 'top', accentW: .5, accentColor: '#9f7856' },
      scale: { bg: 'rgba(250,250,246,.86)', border: 'rgba(38,51,44,.22)', bw: .2, radius: 1.0, font: SANS, weight: 500, text: '#26332c', on: '#9f7856', off: '#fafaf6' },
      pos: { title: 'tl', legend: 'bl', north: 'tr', scale: 'br' }
    },
    marine: {
      label: 'Морской атлас', desc: 'Холодные синие тона, двойная рамка и роза ветров.',
      paper: '#f2f7f8', ink: '#12354a', muted: '#4f6c7e', accent: '#2864a5', accent2: '#61badb', dark: false,
      mapRadius: 0, frameKind: 'marine',
      title: { layout: 'center', font: SERIF, weight: 700, size: 7.2, upper: false, subFont: SERIF, subWeight: 400, subSize: 3.0, subItalic: true, subUpper: false, authorSize: 2.05, bg: 'rgba(244,250,251,.95)', border: 'rgba(40,100,165,.58)', bw: .32, radius: .6, padX: 5.0, padY: 3.4, minW: 100, maxW: 162, accent: 'double', accentW: .28, accentColor: '#2864a5' },
      legend: { bg: 'rgba(244,250,251,.95)', border: 'rgba(40,100,165,.58)', bw: .28, radius: .8, titleFont: SERIF, titleW: 700, titleS: 3.9, titleUpper: false, bodyFont: SANS, bodyW: 500, bodyS: 2.35, tickFont: MONO, tickS: 1.95, accent: 'top', accentW: .6, accentColor: '#2864a5' },
      scale: { bg: 'rgba(244,250,251,.9)', border: 'rgba(40,100,165,.5)', bw: .22, radius: .5, font: MONO, weight: 500, text: '#12354a', on: '#2864a5', off: '#e8f4f7' },
      pos: { title: 'tc', legend: 'br', north: 'tr', scale: 'bl' }
    },
    engineering: {
      label: 'Инженерный', desc: 'Чёрно-белый чертёж, сетка и основная надпись.',
      paper: '#ffffff', ink: '#151515', muted: '#606060', accent: '#b33a27', accent2: '#b33a27', dark: false,
      mapRadius: 0, frameKind: 'engineering',
      title: { layout: 'table', font: SANS, weight: 700, size: 6.0, upper: true, subFont: SANS, subWeight: 500, subSize: 2.7, subItalic: false, subUpper: false, authorSize: 2.05, bg: '#ffffff', border: '#151515', bw: .45, radius: 0, padX: 4.2, padY: 2.8, minW: 98, maxW: 150, accent: 'table', accentW: .5, accentColor: '#151515' },
      legend: { bg: '#ffffff', border: '#151515', bw: .35, radius: 0, titleFont: SANS, titleW: 700, titleS: 3.7, titleUpper: true, bodyFont: SANS, bodyW: 500, bodyS: 2.3, tickFont: MONO, tickS: 2.0, accent: 'top', accentW: .65, accentColor: '#151515' },
      scale: { bg: '#ffffff', border: '#151515', bw: .28, radius: 0, font: MONO, weight: 500, text: '#151515', on: '#151515', off: '#ffffff' },
      pos: { title: 'br', legend: 'bl', north: 'tr', scale: 'bc' }
    },
    science: {
      label: 'Научная', desc: 'Светлое поле, бирюзовый акцент и тёплая шкала измерений.',
      paper: '#f7f8f5', ink: '#192b37', muted: '#5f6d70', accent: '#167e87', accent2: '#dd713a', dark: false,
      mapRadius: 1.0, frameKind: 'science',
      title: { layout: 'left', font: SANS, weight: 600, size: 6.8, upper: false, subFont: SANS, subWeight: 500, subSize: 2.95, subItalic: false, subUpper: false, authorSize: 2.05, bg: 'rgba(250,251,248,.95)', border: 'rgba(25,43,55,.14)', bw: .22, radius: 1.4, padX: 4.2, padY: 3.0, minW: 88, maxW: 150, accent: 'top', accentW: .6, accentColor: '#167e87' },
      legend: { bg: 'rgba(255,255,255,.95)', border: 'rgba(25,43,55,.18)', bw: .22, radius: 1.6, titleFont: SANS, titleW: 600, titleS: 3.6, titleUpper: false, bodyFont: SANS, bodyW: 500, bodyS: 2.3, tickFont: MONO, tickS: 1.95, accent: 'bar', accentW: 1.1, accentColor: '#167e87' },
      scale: { bg: 'rgba(255,255,255,.9)', border: 'rgba(25,43,55,.18)', bw: .2, radius: 1.2, font: MONO, weight: 500, text: '#192b37', on: '#167e87', off: '#ffffff' },
      pos: { title: 'tl', legend: 'bl', north: 'tr', scale: 'br' }
    },
    engraving: {
      label: 'Гравюра', desc: 'Пергамент, сепия и тонкие орнаменты.',
      paper: '#ead9b4', ink: '#483322', muted: '#6e553b', accent: '#923f2c', accent2: '#87623d', dark: false,
      mapRadius: 0, frameKind: 'engraving',
      title: { layout: 'center', font: SERIF, weight: 700, size: 6.7, upper: false, subFont: SERIF, subWeight: 400, subSize: 3.0, subItalic: true, subUpper: false, authorSize: 2.0, bg: 'rgba(239,224,193,.95)', border: 'rgba(72,51,34,.75)', bw: .35, radius: .4, padX: 5.2, padY: 3.5, minW: 100, maxW: 162, accent: 'double', accentW: .25, accentColor: '#483322' },
      legend: { bg: 'rgba(239,224,193,.95)', border: 'rgba(72,51,34,.75)', bw: .3, radius: .4, titleFont: SERIF, titleW: 700, titleS: 3.9, titleUpper: false, bodyFont: SERIF, bodyW: 500, bodyS: 2.35, tickFont: MONO, tickS: 1.95, accent: 'double', accentW: .2, accentColor: '#483322' },
      scale: { bg: 'rgba(239,224,193,.92)', border: 'rgba(72,51,34,.7)', bw: .22, radius: .3, font: MONO, weight: 500, text: '#483322', on: '#483322', off: '#ead9b4' },
      pos: { title: 'tc', legend: 'br', north: 'tr', scale: 'bl' }
    },
    dark: {
      label: 'Тёмный атлас', desc: 'Графит, холодный свет и янтарный акцент для спутников.',
      paper: '#171b1f', ink: '#eef1f2', muted: '#9ba8af', accent: '#f0a24a', accent2: '#f0a24a', dark: true,
      mapRadius: 1.2, frameKind: 'dark',
      title: { layout: 'left', font: SANS, weight: 800, size: 7.2, upper: true, subFont: SANS, subWeight: 500, subSize: 2.95, subItalic: false, subUpper: false, authorSize: 2.05, bg: 'rgba(31,38,43,.95)', border: 'rgba(238,241,242,.25)', bw: .24, radius: 1.4, padX: 4.4, padY: 3.2, minW: 92, maxW: 150, accent: 'bar', accentW: 1.2, accentColor: '#f0a24a' },
      legend: { bg: 'rgba(31,38,43,.95)', border: 'rgba(238,241,242,.26)', bw: .24, radius: 1.4, titleFont: SANS, titleW: 700, titleS: 3.6, titleUpper: true, bodyFont: SANS, bodyW: 500, bodyS: 2.3, tickFont: MONO, tickS: 1.95, accent: 'top', accentW: .55, accentColor: '#f0a24a' },
      scale: { bg: 'rgba(31,38,43,.92)', border: 'rgba(238,241,242,.28)', bw: .2, radius: 1.0, font: MONO, weight: 500, text: '#eef1f2', on: '#f0a24a', off: '#283238' },
      pos: { title: 'tl', legend: 'br', north: 'tr', scale: 'bl' }
    },
    poster: {
      label: 'Плакат', desc: 'Крупная типографика, коралловые акценты и геометрия.',
      paper: '#f7efe1', ink: '#163f46', muted: '#5d6a6c', accent: '#ee6c4d', accent2: '#1f7a83', dark: false,
      mapRadius: 0, frameKind: 'poster',
      title: { layout: 'left', font: SANS, weight: 800, size: 7.5, upper: true, subFont: SANS, subWeight: 600, subSize: 3.1, subItalic: false, subUpper: false, authorSize: 2.2, bg: 'rgba(249,242,230,.97)', border: '#163f46', bw: .55, radius: 0, padX: 4.4, padY: 3.4, minW: 98, maxW: 156, accent: 'bar', accentW: 2.2, accentColor: '#ee6c4d' },
      legend: { bg: 'rgba(249,242,230,.97)', border: '#163f46', bw: .5, radius: 0, titleFont: SANS, titleW: 800, titleS: 3.9, titleUpper: true, bodyFont: SANS, bodyW: 600, bodyS: 2.35, tickFont: MONO, tickS: 2.0, accent: 'bar', accentW: 1.6, accentColor: '#ee6c4d' },
      scale: { bg: 'rgba(249,242,230,.96)', border: '#163f46', bw: .4, radius: 0, font: MONO, weight: 600, text: '#163f46', on: '#163f46', off: '#f7efe1' },
      pos: { title: 'tl', legend: 'bl', north: 'tr', scale: 'br' }
    }
  };
  // The preset uses the same renderer as a manually configured clean sheet.
  STYLES.military = { ...STYLES.clean, ...STYLES.military };
  for (const [id, st] of Object.entries(STYLES)) st.id = id;

  // ---------- helpers ----------
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const pick = (v, list, def) => list.includes(v) ? v : def;
  const bool = (v, def) => typeof v === 'boolean' ? v : def;
  const round1 = v => Math.round(v * 10) / 10;
  const round2 = v => Math.round(v * 100) / 100;
  function num(v, def, a, b, round = true) {
    const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
    if (!Number.isFinite(n)) return def;
    const c = clamp(n, a, b);
    return round ? Math.round(c * 10) / 10 : c;
  }
  function num2(v, def, a, b) { const n = Number(v); return Number.isFinite(n) ? round2(clamp(n, a, b)) : def; }
  const gridLayoutDefaults = {stepLon: 30, stepLat: 30, rotation: -90};
  const gridPaint = {
    lineColor: '#ffffff', lineWidth: .34, opacity: 28, outline: false,
    textColor: '#000000', haloColor: '#081218', haloWidth: 0, customText: true
  };
  function normHex(v) {
    const s = String(v == null ? '' : v).trim();
    if (!s.startsWith('#')) return null;
    if (/^#[0-9a-f]{3}$/i.test(s)) return '#' + s.slice(1).split('').map(c => c + c).join('').toLowerCase();
    return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : null;
  }
  function hexToRgba(hex, a) {
    const h = normHex(hex);
    if (!h) return `rgba(136,136,136,${a})`;
    const n = parseInt(h.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function cleanText(v) {
    if (typeof v !== 'string') return '';
    let s = v.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
    while (s.length > MAX_TEXT && s.endsWith('…')) s = s.slice(0, -1);
    return s.slice(0, MAX_TEXT);
  }
  function fontStr(weight, size, family, italic = false) { return `${italic ? 'italic ' : ''}${weight} ${size}px ${family}`; }
  function fontChoice(name, fallback) { return name === 'sans' ? SANS : name === 'serif' ? SERIF : name === 'mono' ? MONO : name === 'cond' ? COND : fallback; }
  function roundRectPath(c, x, y, w, h, r = 0) {
    const rr = Math.max(0, Math.min(Number(r) || 0, Math.abs(w) / 2, Math.abs(h) / 2));
    c.beginPath();
    if (typeof c.roundRect === 'function') { c.roundRect(x, y, w, h, rr); return; }
    c.moveTo(x + rr, y); c.lineTo(x + w - rr, y); c.quadraticCurveTo(x + w, y, x + w, y + rr);
    c.lineTo(x + w, y + h - rr); c.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    c.lineTo(x + rr, y + h); c.quadraticCurveTo(x, y + h, x, y + h - rr);
    c.lineTo(x, y + rr); c.quadraticCurveTo(x, y, x + rr, y); c.closePath();
  }
  function fitText(c, text, maxW) {
    let s = String(text == null ? '' : text);
    if (c.measureText(s).width <= maxW) return s;
    while (s.length > 1 && c.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s.replace(/[\s,;·]+$/, '') + '…';
  }
  function wrapLines(c, text, maxW, maxLines = 0) {
    const lines = [], limit = Math.max(6, maxW);
    for (const para of String(text == null ? '' : text).replace(/\r/g, '').split('\n')) {
      const words = para.trim().split(/\s+/).filter(Boolean);
      if (!words.length) { if (lines.length && lines[lines.length - 1] !== '') lines.push(''); continue; }
      let line = '';
      for (const word of words) {
        const chunks = [];
        if (c.measureText(word).width > limit) {
          let chunk = '';
          for (const ch of word) {
            if (chunk && c.measureText(chunk + ch).width > limit) { chunks.push(chunk); chunk = ch; } else chunk += ch;
          }
          if (chunk) chunks.push(chunk);
        } else chunks.push(word);
        for (const part of chunks) {
          const test = line ? line + ' ' + part : part;
          if (!line || c.measureText(test).width <= limit) line = test; else { lines.push(line); line = part; }
        }
      }
      if (line) lines.push(line);
    }
    if (maxLines && lines.length > maxLines) {
      const kept = lines.slice(0, maxLines);
      let last = kept[maxLines - 1];
      while (last.length > 1 && c.measureText(last + '…').width > limit) last = last.slice(0, -1);
      kept[maxLines - 1] = last.replace(/[\s,;·]+$/, '') + '…';
      return kept;
    }
    return lines;
  }
  function drawPanel(c, x, y, w, h, opt) {
    roundRectPath(c, x, y, w, h, opt.radius || 0);
    if (opt.fill) { c.fillStyle = opt.fill; c.fill(); }
    if (opt.border && opt.bw > 0) { c.strokeStyle = opt.border; c.lineWidth = opt.bw; roundRectPath(c, x, y, w, h, opt.radius || 0); c.stroke(); }
  }
  function gradientBar(c, x, y, w, h, stops, radius = 0) {
    const g = c.createLinearGradient(x, y, x + w, y);
    for (const [pos, color] of stops || []) g.addColorStop(clamp(Number(pos) || 0, 0, 1), color);
    c.save(); roundRectPath(c, x, y, w, h, radius); c.fillStyle = g; c.fill(); c.restore();
  }

  // ---------- state ----------
  function defaultObjStyles() {
    return {
      title: { locked: false, fill: true, border: true, accent: true, font: 'auto', weight: 'auto', italic: false, upper: null, align: 'auto', fontScale: 100, ink: '', accentColor: '', showSub: true, showAuthor: true },
      legend: { locked: false, fill: true, border: true, accent: true, font: 'auto', fontScale: 100, titleScale: 100, density: 'normal', ink: '', accentColor: '' },
      scale: { locked: false, fill: true, border: true, font: 'auto', fontScale: 100, segments: 3, barStyle: 'segmented', labels: true, ticks: true, ink: '', accentColor: '' },
      north: { locked: false, variant: 'auto', ring: true, letter: true, ink: '' },
      watermark: { locked: false, fill: true, border: true, logoScale: 100, ink: '' }
    };
  }
  const DEFAULT_Z = ['legend', 'scale', 'north', 'title', 'watermark'];
  function defaultState() {
    const st = STYLES.clean;
    return {
      style: 'clean', camera: 'top', tileZoom: null, projection: 'native', projectionSystem: 'utm', format: 'A4', orientation: 'portrait', dpi: 300,
      placeNames: true, title: '', subtitle: '', author: '', paper: null, mapTint: 0,
      margins: { t: 12, r: 12, b: 12, l: 12 },
      overflow: false, overflowOffset: 10, map: { x: 0, y: 0, scale: 1 },
      show: { frame: true, title: true, legend: true, scale: true, north: true, grid: false, mag: false, meridians: false, coordGrid: true },
      frame: { lines: 1, minute: false, subdivisions: true, corners: false, labels: 'top-left', neighbors: false, nomenclature: '', width: .5, color: '', inset: 0, gap: 1.5 },
      grid: { ...gridPaint, ...gridLayoutDefaults, mode: 'geo', stepMeters: 50, style: 'solid', format: 'dd', labels: 'top-left' },
      coordFont: 3.2, coordFontFamily: 'auto', coordWeight: 600, coordPlace: 'inside', coordOffsetX: 0, coordOffsetY: 0,
      scaleCfg: { numeric: true, named: false, linear: true, transverse: false, units: ['km'], manualDenom: 0 },
      northCfg: { trueN: true, magnetic: true, gridN: false, diagram: false },
      radii: { legend: st.legend.radius, title: st.title.radius, scale: st.scale.radius, watermark: 1.6 },
      scales: { title: 1, legend: 1, north: 1, scale: 1, watermark: 1 },
      objStyles: defaultObjStyles(), zOrder: DEFAULT_Z.slice(),
      legendOrder: [], legendHidden: [], legendTitle: true,
      positions: {}, view: 'style'
    };
  }
  function defaultRadius(key, styleId) {
    const st = STYLES[styleId] || STYLES.clean;
    return key === 'legend' ? st.legend.radius : key === 'title' ? st.title.radius : key === 'scale' ? st.scale.radius : 1.6;
  }
  function sanitizeObjStyle(key, raw) {
    const d = defaultObjStyles()[key], s = isObj(raw) ? raw : {};
    const out = { ...d };
    out.locked = bool(s.locked, d.locked);
    if (key === 'title') {
      out.fill = bool(s.fill, d.fill); out.border = bool(s.border, d.border); out.accent = bool(s.accent, d.accent);
      out.font = pick(s.font, ['auto', 'sans', 'serif', 'mono', 'cond'], d.font);
      out.weight = pick(s.weight, ['auto', 'regular', 'bold'], d.weight);
      out.align = pick(s.align, ['auto', 'left', 'center', 'right'], d.align);
      out.italic = bool(s.italic, d.italic); out.upper = typeof s.upper === 'boolean' ? s.upper : null;
      out.fontScale = num(s.fontScale, d.fontScale, 70, 160); out.ink = normHex(s.ink) || '';
      out.accentColor = normHex(s.accentColor) || ''; out.showSub = bool(s.showSub, d.showSub); out.showAuthor = bool(s.showAuthor, d.showAuthor);
    } else if (key === 'legend') {
      out.fill = bool(s.fill, d.fill); out.border = bool(s.border, d.border); out.accent = bool(s.accent, d.accent);
      out.font = pick(s.font, ['auto', 'sans', 'serif', 'mono', 'cond'], d.font);
      out.fontScale = num(s.fontScale, d.fontScale, 65, 160); out.titleScale = num(s.titleScale, d.titleScale, 65, 150);
      out.density = pick(s.density, ['compact', 'normal', 'spacious'], d.density);
      out.ink = normHex(s.ink) || ''; out.accentColor = normHex(s.accentColor) || '';
    } else if (key === 'scale') {
      out.fill = bool(s.fill, d.fill); out.border = bool(s.border, d.border);
      out.font = pick(s.font, ['auto', 'sans', 'serif', 'mono', 'cond'], d.font);
      out.fontScale = num(s.fontScale, d.fontScale, 70, 160);
      out.segments = clamp(Math.round(num(s.segments, d.segments, 2, 8, false)), 2, 8);
      out.barStyle = pick(s.barStyle, ['segmented', 'solid', 'gradient'], d.barStyle);
      out.labels = bool(s.labels, d.labels); out.ticks = bool(s.ticks, d.ticks);
      out.ink = normHex(s.ink) || ''; out.accentColor = normHex(s.accentColor) || '';
    } else if (key === 'north') {
      out.variant = pick(s.variant, ['auto', 'arrow', 'rose', 'minimal', 'triad'], d.variant);
      out.ring = bool(s.ring, d.ring); out.letter = bool(s.letter, d.letter); out.ink = normHex(s.ink) || '';
    } else if (key === 'watermark') {
      out.fill = bool(s.fill, d.fill); out.border = bool(s.border, d.border);
      out.logoScale = num(s.logoScale, d.logoScale, 70, 140); out.ink = normHex(s.ink) || '';
    }
    return out;
  }
  function sanitize(raw) {
    const def = defaultState(), src = isObj(raw) ? raw : {};
    const get = k => hasOwn(src, k) ? src[k] : undefined;
    const styleRaw = get('style');
    const style = STYLES[styleRaw] ? styleRaw : (LEGACY_STYLES[styleRaw] || def.style);
    const st = STYLES[style];
    const paper = normHex(get('paper'));
    const out = {
      tileZoom: Number.isInteger(get('tileZoom')) ? clamp(get('tileZoom'), 0, 24) : null,
      projection: pick(get('projection'), Object.keys(GeoLoomProj.names), 'native'),
      projectionSystem: pick(get('projectionSystem'), ['utm', 'gk'], 'utm'),
      style, camera: pick(get('camera'), ['top', 'tilt'], def.camera),
      format: pick(get('format'), Object.keys(PAPER), def.format),
      orientation: pick(get('orientation'), ['portrait', 'landscape'], def.orientation),
      dpi: validDpi(get('dpi')),
      placeNames: bool(get('placeNames'), true),
      title: cleanText(get('title')), subtitle: cleanText(get('subtitle')), author: cleanText(get('author')),
      paper, mapTint: num(get('mapTint'), 0, 0, 100),
      overflow: bool(get('overflow'), false), overflowOffset: num(get('overflowOffset'), 10, 0, 25)
    };
    const ms = isObj(get('margins')) ? get('margins') : null;
    out.margins = ms ? {
      t: num(ms.t, 12, 0, 100, false), r: num(ms.r, 12, 0, 100, false), b: num(ms.b, 12, 0, 100, false), l: num(ms.l, 12, 0, 100, false)
    } : (Number.isFinite(Number(get('margin'))) && get('margin') != null ? (() => { const v = num(get('margin'), 12, 0, 100, false); return { t: v, r: v, b: v, l: v }; })() : { ...def.margins });
    const mp = isObj(get('map')) ? get('map') : null;
    out.map = mp ? { x: num(mp.x, 0, -100, 100, false), y: num(mp.y, 0, -100, 100, false), scale: num2(mp.scale, 1, 1, 3) }
      : { x: num(get('mapShiftX'), 0, -100, 100, false), y: num(get('mapShiftY'), 0, -100, 100, false), scale: num2(get('mapScale'), 1, 1, 3) };
    const sh = isObj(get('show')) ? get('show') : null;
    out.show = sh ? {
      frame: bool(sh.frame, true), title: bool(sh.title, true), legend: bool(sh.legend, true), scale: bool(sh.scale, true),
      north: bool(sh.north, true), grid: bool(sh.grid, false), mag: bool(sh.mag, false), meridians: bool(sh.meridians, false), coordGrid: bool(sh.coordGrid, true)
    } : {
      frame: bool(get('border'), true), title: true, legend: bool(get('legend'), true), scale: bool(get('scale'), true), north: bool(get('north'), true), grid: false, mag: false, meridians: false, coordGrid: true
    };
    const fr = isObj(get('frame')) ? get('frame') : {};
    out.frame = {
      lines: clamp(Math.round(num(fr.lines, 1, 1, 3, false)), 1, 3), minute: bool(fr.minute, false),
      subdivisions: bool(fr.subdivisions, true), corners: bool(fr.corners, false),
      labels: fr.labels === 'all' ? 'all' : 'top-left', neighbors: bool(fr.neighbors, false),
      nomenclature: cleanText(fr.nomenclature || '').slice(0, 24),
      width: num(fr.width, .5, .2, 2), color: normHex(fr.color) || '', inset: frameInset(fr.inset), gap: num(fr.gap, 1.5, .8, 5)
    };
    const gr = isObj(get('grid')) ? get('grid') : {};
    out.grid = {
      lineColor: normHex(gr.lineColor) || gridPaint.lineColor,
      lineWidth: num(gr.lineWidth, .34, .05, 2, false), opacity: num(gr.opacity, gridPaint.opacity, 0, 100),
      outline: bool(gr.outline, gridPaint.outline), customText: bool(gr.customText, gridPaint.customText),
      textColor: normHex(gr.textColor) || gridPaint.textColor,
      haloColor: normHex(gr.haloColor) || gridPaint.haloColor,
      haloWidth: num(gr.haloWidth, 0, 0, 2, false),
      mode: pick(gr.mode, ['geo', 'rect', 'utm', 'gk'], 'geo'), stepLon: num(gr.stepLon, def.grid.stepLon, 0, 30), stepLat: num(gr.stepLat, def.grid.stepLat, 0, 30),
      stepMeters: clamp(Math.round(num(gr.stepMeters, 50, 1, 500, false)), 1, 500),
      style: pick(gr.style, ['solid', 'dashed', 'cross'], 'solid'), format: pick(gr.format, ['dd', 'dms', 'ddm'], 'dd'),
      rotation: clamp(Math.round(num(gr.rotation, def.grid.rotation, -90, 90, false) / 5) * 5, -90, 90), labels: gr.labels === 'all' ? 'all' : 'top-left'
    };
    out.coordFont = num(get('coordFont'), 3.2, 1.2, 5);
    out.coordFontFamily = pick(get('coordFontFamily'), ['auto', 'sans', 'serif', 'mono', 'cond'], 'auto');
    out.coordWeight = pick(Number(get('coordWeight')), [400, 600, 700], 600);
    out.coordPlace = get('coordPlace') === 'frame' ? 'frame' : 'inside';
    out.coordOffsetX = num(get('coordOffsetX'), 0, -40, 40); out.coordOffsetY = num(get('coordOffsetY'), 0, -40, 40);
    const sc = isObj(get('scaleCfg')) ? get('scaleCfg') : {};
    const units = Array.isArray(sc.units) ? ['m', 'km', 'ft', 'mi', 'nmi'].filter(u => sc.units.includes(u)) : ['km'];
    const linear = bool(sc.linear, true);
    out.scaleCfg = {
      numeric: bool(sc.numeric, true), named: bool(sc.named, false), linear, transverse: bool(sc.transverse, false),
      units: linear && !units.length ? ['km'] : units,
      manualDenom: clamp(Math.round(num(sc.manualDenom, 0, 0, 80000000, false)), 0, 80000000)
    };
    const nc = isObj(get('northCfg')) ? get('northCfg') : {};
    out.northCfg = { trueN: bool(nc.trueN, true), magnetic: bool(nc.magnetic, true), gridN: bool(nc.gridN, false), diagram: bool(nc.diagram, false) };
    out.radii = {}; out.scales = {};
    const rr = isObj(get('radii')) ? get('radii') : {}, ss = isObj(get('scales')) ? get('scales') : {};
    for (const k of ['legend', 'title', 'scale', 'watermark']) out.radii[k] = num(rr[k], defaultRadius(k, style), 0, 8);
    for (const k of OBJ_KEYS) out.scales[k] = num2(ss[k], 1, .55, 2.4);
    const os = isObj(get('objStyles')) ? get('objStyles') : {};
    out.objStyles = {};
    for (const k of OBJ_KEYS) out.objStyles[k] = sanitizeObjStyle(k, os[k]);
    const zr = Array.isArray(get('zOrder')) ? get('zOrder').filter(k => OBJ_KEYS.includes(k)) : [];
    out.zOrder = [...new Set([...zr, ...DEFAULT_Z])];
    const cleanIds = arr => Array.isArray(arr) ? [...new Set(arr.filter(v => typeof v === 'string' && v.length <= 96 && /^[A-Za-z0-9_.:-]+$/.test(v)))].slice(0, 300) : [];
    out.legendOrder = cleanIds(get('legendOrder')); out.legendHidden = cleanIds(get('legendHidden'));
    out.legendTitle = bool(get('legendTitle'), true);
    const pos = isObj(get('positions')) ? get('positions') : {};
    out.positions = {};
    for (const k of OBJ_KEYS) {
      const p = pos[k];
      if (isObj(p) && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))) out.positions[k] = { x: clamp(Number(p.x), 0, 1), y: clamp(Number(p.y), 0, 1) };
    }
    out.view = pick(get('view'), ['style', 'sheet', 'map', 'text', 'object'], 'style');
    if (style === 'military' && isObj(src.previousSheet)) {
      out.previousSheet = sheetFields(sanitize({ ...sheetFields(src.previousSheet), style: 'clean' }));
    }
    return out;
  }
  function loadState() {
    try { const raw = localStorage.getItem(STORE_KEY); return raw ? sanitize(JSON.parse(raw)) : defaultState(); } catch { return defaultState(); }
  }
  // Only restore fields owned by the sheet. Text, map crop, DPI and layer data stay live.
  function sheetFields(s) {
    const { camera, projection, projectionSystem, orientation, margins, overflow, show, frame,
      grid, coordFont, coordFontFamily, coordWeight, coordPlace, coordOffsetX, coordOffsetY, scaleCfg, northCfg } = s;
    return { camera, projection, projectionSystem, orientation, margins, overflow, show, frame,
      grid, coordFont, coordFontFamily, coordWeight, coordPlace, coordOffsetX, coordOffsetY, scaleCfg, northCfg };
  }
  function applyStaffSheet(s) {
    const d = defaultState();
    Object.assign(s, sheetFields(d), {
      projection: 'utm', projectionSystem: 'gk', margins: { t: 30, b: 49, l: 10, r: 10 },
      coordFont: 2.2, coordFontFamily: 'cond', coordPlace: 'frame',
      frame: { ...d.frame, nomenclature: s.frame.nomenclature, lines: 2, minute: true,
        corners: true, labels: 'all', inset: 0, gap: 1.3, width: .4, color: '#191918' },
      grid: { ...d.grid, mode: 'gk', stepMeters: 1, format: 'ddm', labels: 'all',
        lineColor: '#191918', lineWidth: .14, opacity: 76, haloColor: '#ffffff', haloWidth: .25 },
      scaleCfg: { ...d.scaleCfg, named: true },
      northCfg: { ...d.northCfg, diagram: true, gridN: true }
    });
    for (const key of ['title', 'legend', 'scale', 'watermark']) {
      Object.assign(s.objStyles[key], { fill: false, border: false });
    }
    for (const key of ['title', 'legend', 'scale']) {
      Object.assign(s.objStyles[key], { font: 'cond', ink: '#191918' });
    }
    Object.assign(s.objStyles.title, { accent: false, align: 'center', upper: true, weight: 'bold', fontScale: 80 });
    Object.assign(s.objStyles.legend, { accent: false, density: 'compact' });
    s.objStyles.north.ring = false;
    s.objStyles.scale.segments = 5;
    s.scales = staffScales();
  }
  function staffScales() {
    return { title: .65, legend: .55, north: .6, scale: 1, watermark: .55 };
  }
  let state = loadState();
  function saveState() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch {} }
  function objCfg(key) {
    if (!isObj(state.objStyles[key])) state.objStyles[key] = defaultObjStyles()[key];
    return state.objStyles[key];
  }
  function effectivePaper(st = state, styleId = st.style) { return st.paper || STYLES[styleId].paper; }
  function publicState() {
    const paper = effectivePaper();
    return JSON.parse(JSON.stringify({
      ...state, paper,
      margin: state.margins.t, border: state.show.frame, legend: state.show.legend, scale: state.show.scale, north: state.show.north,
      mapShiftX: state.map.x, mapShiftY: state.map.y, mapScale: state.map.scale
    }));
  }

  let snapshot = null, dom = null, viewSeq = 0, captureTail = Promise.resolve(), cancelCapture = null, exportBusy = false;
  let lastComposition = { labels: [], topo: null, legend: null, grid: false, gridLabel: 'Координатная сетка', elevation: null };
  let lastLegendModel = null, lastLegendAll = [], layout = null, viewDims = null, selected = null, hoverKey = null, dragging = null, guides = null;
  let renderCtx = null, renderDeclination = 0, renderConvergence = 0, colorPop = null, pickerTarget = 'paper', pickerOwner = null, pickerAnchor = null, pickerOriginal = null, pickerDraft = { h: 0, s: 0, v: 1, hex: '#ffffff' }, pickerExpanded = false, svDragging = false;
  const $ = sel => dom && dom.dialog.querySelector(sel);
  const $$ = sel => dom ? Array.from(dom.dialog.querySelectorAll(sel)) : [];

  // ---------- capture metadata ----------
  function attributionText(active) {
    const parts = [], seen = new Set();
    const add = html => {
      let s = String(html == null ? '' : html).replace(/<[^>]*>/g, ' ');
      s = s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|copy|reg|middot|mdash|ndash);/gi, (m, e) => {
        const k = e.toLowerCase();
        if (k === 'amp') return '&'; if (k === 'lt') return '<'; if (k === 'gt') return '>'; if (k === 'quot') return '"'; if (k === 'apos') return "'";
        if (k === 'nbsp') return ' '; if (k === 'copy') return '©'; if (k === 'reg') return '®'; if (k === 'middot') return '·'; if (k === 'mdash') return '—'; if (k === 'ndash') return '–';
        const code = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
        try { return String.fromCodePoint(code); } catch { return ''; }
      });
      s = s.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!s) return; const key = s.toLowerCase(); if (seen.has(key)) return; seen.add(key); parts.push(s);
    };
    for (const [id, credit] of active) {
      add(credit);
      if (id === 'contours' && typeof terrainAttribution === 'function') add(terrainAttribution());
      if (['hd','hdBase','hdMid'].includes(id) && typeof esriCreditText === 'function') add(esriCreditText());
      if (id === 'route' && typeof Route !== 'undefined') add(Route.attribution && Route.attribution());
    }
    if(typeof sceneCredits==='function')sceneCredits().forEach(add);
    // Static images cannot retain the map's clickable licence links.
    const labels = parts.join(' ');
    if (/OpenStreetMap/i.test(labels)) add('https://www.openstreetmap.org/copyright');
    if (/Mapterhorn/i.test(labels)) add('https://mapterhorn.com/attribution');
    if (/Mapzen/i.test(labels)) add('https://github.com/tilezen/joerd/blob/master/docs/attribution.md');
    if (/CC BY 4\.0/i.test(labels)) add('https://creativecommons.org/licenses/by/4.0/');
    if (/CC BY-SA 3\.0/i.test(labels)) add('https://creativecommons.org/licenses/by-sa/3.0/');
    return parts.join(' · ');
  }
  function activeSources() {
    const style = map.getStyle(), zoom = map.getZoom(), sources = new Map();
    const add = id => {
      if (!id || sources.has(id)) return;
      const src = style.sources[id];
      if (src) sources.set(id, src.attribution || map.getSource(id)?.attribution || '');
    };
    for (const layer of style.layers || []) {
      if (!layer.source || layer.layout?.visibility === 'none' || zoom < (layer.minzoom ?? 0) || zoom >= (layer.maxzoom ?? Infinity)) continue;
      const props = layer.type === 'symbol' ? ['text-opacity', 'icon-opacity'] : [layer.type + '-opacity'];
      const live = map.getLayer(layer.id);
      if (props.every(key => {
        const opacity = layer.paint?.[key];
        if (typeof opacity === 'number') return opacity === 0;
        return Array.isArray(opacity) && live?.paint?.get?.(key) === 0;
      })) continue;
      add(layer.source);
    }
    add(map.getTerrain?.()?.source);
    return sources;
  }
  function waitMapIdle(ms) {
    try { if (typeof map === 'undefined' || !map || typeof map.loaded !== 'function' || map.loaded()) return Promise.resolve(); } catch { return Promise.resolve(); }
    return new Promise(resolve => {
      let done = false; const finish = () => { if (done) return; done = true; clearTimeout(timer); try { map.off('idle', finish); } catch {} resolve(); };
      const timer = setTimeout(finish, ms); try { map.once('idle', finish); } catch { finish(); }
    });
  }
  function blankRatio(canvas) {
    const t = document.createElement('canvas'); t.width = 32; t.height = 32;
    const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data; let blank = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 8) blank++;
    return blank / 1024;
  }
  function mapCamera() { const c = map.getCenter(); return { center: [c.lng, c.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }; }
  // The export camera has its own terrain source and never writes scene preferences.
  function exportSurface(camera) {
    const previous = map.getTerrain?.(), previousMesh = map.terrain?.meshSize;
    const id = 'geoloom-export-dem';
    if (!map.setTerrain || (!previous && camera === 'top')) return () => {};
    const restore = () => {
      if (map.getTerrain()?.source === id) map.setTerrain(null);
      if (map.getSource(id)) map.removeSource(id);
      if (previous && map.getSource(previous.source)) {
        map.setTerrain(previous);
        map.terrain.meshSize = previousMesh;
        if(typeof terrainGrid==='function'&&typeof terrainVisibility==='function'){
          const terrain=map.terrain;
          terrain.geoGrid=id=>terrainGrid(terrain,id);
          terrain.geoVisibility=terrainVisibility(terrain)
        }
      } else map.transform.setElevation(0);
    };
    try {
      if (previous) { map.terrain?.geoVisibility?.clear(); map.setTerrain(null); map.transform.setElevation(0); }
      if (camera === 'tilt') {
        const dem = activeDem();
        map.addSource(id, { type: 'raster-dem', tileSize: dem.tileSize, encoding: 'terrarium',
          maxzoom: dem.maxzoom, tiles: ['dem://{z}/{x}/{y}'], attribution: typeof terrainAttribution==='function'?terrainAttribution():dem.attribution });
        map.setTerrain({ source: id, exaggeration: 1 });
      }
      return restore;
    } catch (error) { restore(); throw error; }
  }
  // Share the normal Shortbread source when available. Export can also
  // request place names independently of the roads/buildings overlay.
  function exportNames(enabled) {
    if (!map.getLayer('cities') || !map.getLayoutProperty) return () => {};
    const id = 'geoloom-export-places';
    const original = new Map();
    const visible = (layer, show) => {
      const old = map.getLayoutProperty(layer, 'visibility');
      if ((old !== 'none') === show) return;
      original.set(layer, old);
      map.setLayoutProperty(layer, 'visibility', show ? 'visible' : 'none');
    };
    const restore = () => {
      if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(id)) map.removeSource(id);
      for (const [layer, old] of original) if (map.getLayer(layer)) map.setLayoutProperty(layer, 'visibility', old ?? 'visible');
    };
    try {
      visible('cities', enabled);
      const cities = osmLayers.filter(l => l.group === 'city' && map.getLayer(l.id));
      for (const l of cities) visible(l.id, enabled);
      if (enabled && !cities.length && map.getZoom() >= 7) {
        const source = map.getSource('osm') ? 'osm' : id;
        if (source === id) map.addSource(id, osmVectorSource());
        map.addLayer({ id, source, type: 'symbol', 'source-layer': 'place_labels',
          layout: { 'text-field': ['coalesce', ['get','name:ru'], ['get','name']],
            'text-font': ['Arial Regular'], 'text-size': 13, 'text-padding': 6 },
          paint: { 'text-color': '#ffffff', 'text-halo-color': '#142434', 'text-halo-width': 1.6 }
        }, 'cities');
      }
      return restore;
    } catch (error) { restore(); throw error; }
  }

  async function applyHeightDetail(z, include) {
    const dem = activeDem();
    const level = ExportTiles.plan(map, z, dem.maxzoom, null, 32)?.z ?? 0;
    if (map.terrain) {
      // The DEM source manager is separate from the draped texture grid.
      const manager = map.terrain.tileManager.tileManager;
      manager.tileSize = 512 * 2 ** (Math.floor(map.getZoom()) - level);
      map.terrain.meshSize = z >= 14 ? 128 : z >= 10 ? 64 : 32;
      map._update();
    }
    if (contourActive && map.getZoom() >= CONTOUR_MIN_ZOOM) {
      const tiles = map.coveringTiles({tileSize: 512, minzoom: 0, maxzoom: level,
        calculateTileZoom: () => level, terrain: map.terrain})
        .map(t => t.canonical).filter(t => !include || include(t.z, t.x, t.y))
        .map(t => [t.z, t.x, t.y]);
      exportContourPlan = {tiles, interval: contourInterval(map.getZoom()), step: contourStep(z)};
      clearTimeout(contourTimer);
      await updateContours();
    }
    await waitMapIdle(3500);
    return level;
  }
  function centerScale(w, h) {
    try { const dx = Math.min(8, w / 10), left = map.unproject([w / 2 - dx, h / 2]), right = map.unproject([w / 2 + dx, h / 2]); const v = left.distanceTo(right) / (2 * dx); return Number.isFinite(v) && v > 0 ? v : null; } catch { return null; }
  }
  function captureMap(meta = {}) {
    return new Promise(resolve => {
      if (cancelCapture) cancelCapture();
      let mc = null;
      try { if (typeof map === 'undefined' || !map || typeof map.getCanvas !== 'function') return resolve(null); mc = map.getCanvas(); } catch { return resolve(null); }
      if (!mc || !mc.width || !mc.height) return resolve(null);
      let done = false, timer = 0;
      const finish = () => {
        if (done) return; done = true; clearTimeout(timer);
        if (cancelCapture === cancel) cancelCapture = null;
        try { map.off('render', finish); } catch {}
        try {
          const c = document.createElement('canvas'); c.width = mc.width; c.height = mc.height; c.getContext('2d').drawImage(mc, 0, 0);
          const empty = blankRatio(c);
          if (empty === 1) return resolve(null);
          const center = map.getCenter(), cssW = mc.clientWidth || mc.width, cssH = mc.clientHeight || mc.height;
          const active = activeSources(), credits = attributionText(active), legend = baseLegendModel(active);
          const rawPitch = typeof map.getPitch === 'function' ? map.getPitch() : 0, camera = meta.camera === 'tilt' ? 'tilt' : 'top';
          resolve({
            // Freeze the projection before restoring the user's camera.
            transform: map.transform?.clone?.(), canvas: c, empty, width: mc.width, height: mc.height, credits, legend, metersPerPixel: centerScale(cssW, cssH),
            cssW, cssH, dpr: mc.width / cssW, center: [center.lng, center.lat], zoom: map.getZoom(),
            pitch: camera === 'top' ? 0 : (Number.isFinite(rawPitch) ? rawPitch : 0), bearing: 0, camera, reliefActive: !!meta.reliefActive, northUp: true
          });
        } catch { resolve(null); }
      };
      const cancel = () => { if (done) return; done = true; clearTimeout(timer); try { map.off('render', finish); } catch {} if (cancelCapture === cancel) cancelCapture = null; resolve(null); };
      cancelCapture = cancel;
      try { map.once('render', finish); timer = setTimeout(cancel, 900); map.triggerRepaint(); } catch { cancel(); }
    });
  }
  let tilesEnabled = false, tileController = null, tileTimer = 0;
  function stopTiles() {
    clearTimeout(tileTimer); tileTimer = 0;
    tileController?.abort(); tileController = null;
  }
  let tileLimit = null, printLevel = 0;
  function tileUI(info, error = '', selectedSources = null) {
    if (!dom?.tileBadge) return;
    const sources = selectedSources || ExportTiles.selection(map);
    const available = sources.count > 0 && tileLimit != null;
    const max = sources.max;
    const z = Math.min(max, state.tileZoom ?? printLevel);
    const input = $('#mapExportLOD');
    input.max = max; input.value = z; input.disabled = !available;
    $('#mapExportTilesOn').checked = tilesEnabled;
    $('#mapExportTilesOn').disabled = !available;
    $('#mapExportLODOut').textContent = available && z > tileLimit ? 'z' + z + ' → z' + tileLimit : 'z' + z;
    $('#mapExportTileStop').hidden = !tileController;
    if (!error) $('#mapExportTileConfirm').hidden = true;
    const meter = $('#mapExportTileProgress');
    meter.max = info?.total || 1; meter.value = info && !info.total ? 1 : info?.loaded || 0;
    const name = sources.layers.length ? 'Тайловых источников: ' + sources.count : ExportTiles.provider(z) === 'hd' ? 'Esri World Imagery' : 'EOX Sentinel-2';
    const label = info ? `${info.name} · z${info.z} · ${info.total ? (info.levels ? "≈ " : "") + info.loaded + "/" + info.total : "Векторная карта"}` : 'Локальный снимок';
    dom.tileBadge.textContent = label;
    $('#mapExportDetailView').hidden = !snapshot?.tiles;
    $('#mapExportPrintLOD').disabled = !available;
    const levels = info?.levels?.map(l => (l.native ? 'Вектор' : 'Растр') + ' z' + l.z) || [];
    if (info?.baseZoom != null) levels.unshift('Спутник z' + info.baseZoom);
    const detail = levels.length ? ' · ' + [...new Set(levels)].join(', ') : '';
    const volume = info?.bytes ? ' · ' + (info.bytes / 1048576).toFixed(1) + ' МиБ' : '';
    const size = info?.width ? ' · ' + info.width + ' × ' + info.height + ' px' : '';
    $('#mapExportTileStatus').textContent = error || (!sources.count ? 'Нет видимых тайловых слоёв.'
      : !available ? 'Не удалось определить доступные уровни тайлов.'
      : info ? label + detail + size + volume + (info.cropped ? ' · по рамке' : '') + (info.heights != null ? ' · высоты z' + info.heights : '') + (info.z < info.requested ? ' · выбран z' + info.requested + ', сохранён весь кадр' : '')
      : `${name} · для всего кадра до z${tileLimit}. ${sources.layers.length ? 'Растр по источникам. Вектор и подписи в масштабе карты.' : 'Выше z14 используется Esri.'}`);
    if (info && !error) dom.loadingText.textContent = label;
    return available && tilesEnabled ? z : null;
  }
  function drawDetail(point) {
    if (!snapshot?.tiles || !renderCtx?.place) return;
    const { F, place, projected } = renderCtx;
    const image = projected?.image || snapshot.canvas;
    const x = point?.x ?? F.x + F.w / 2, y = point?.y ?? F.y + F.h / 2;
    if (x < F.x || y < F.y || x > F.x + F.w || y > F.y + F.h) return;
    const c = $('#mapExportDetail'), ctx = c.getContext('2d');
    const left = Math.round((x - place.dx) / place.dw * image.width - c.width / 2);
    const top = Math.round((y - place.dy) / place.dh * image.height - c.height / 2);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(image, left, top, c.width, c.height, 0, 0, c.width, c.height);
  }
  function footprintKey() {
    return JSON.stringify([state.format, state.orientation, state.dpi, state.margins, state.map, state.projection, state.projectionSystem]);
  }
  let plannedFootprint = '';
  function queueTiles() {
    stopTiles();
    viewSeq++; snapshot = null;
    dom.download.disabled = true;
    tileUI(); saveState();
    tileTimer = setTimeout(() => refreshView(false), 280);
  }
  async function refreshView(waitShort, approvedCount = 0) {
    buildDom();
    stopTiles();
    const token = ++viewSeq;
    snapshot = null; lastLegendModel = null;
    dom.download.disabled = true;
    if (dom) { syncStatus('Захват вида…', true); if (dom.loading) dom.loading.hidden = false; if (dom.loadingText) dom.loadingText.textContent = 'Захват вида…'; if (dom.refresh) dom.refresh.disabled = true; }
    render();
    if (cancelCapture) cancelCapture();
    const camera = state.camera === 'tilt' ? 'tilt' : 'top', reliefActive = camera === 'tilt';
    const prevCapture = captureTail; let releaseCapture = () => {};
    captureTail = new Promise(resolve => { releaseCapture = resolve; });
    let original = null, moved = false, tileError = '', restoreSurface = () => {}, restoreNames = () => {};
    try {
      await prevCapture; if (token !== viewSeq) return;
      if (typeof map !== 'undefined' && map && typeof map.jumpTo === 'function') {
        try {
          original = mapCamera();
          restoreSurface = exportSurface(camera);
          restoreNames = exportNames(state.placeNames);
          const targetPitch = camera === 'top' ? 0 : (original.pitch >= 15 ? Math.min(original.pitch, 55) : 40);
          if (Math.abs(original.bearing) > 1e-6 || Math.abs(original.pitch - targetPitch) > 1e-6) { map.jumpTo({ center: original.center, zoom: original.zoom, pitch: targetPitch, bearing: 0 }); moved = true; }
        } catch {
          tileError = 'Не удалось настроить вид карты. Повторите захват.';
          return;
        }
      }
      if (moved) await waitMapIdle(900);
      if (token !== viewSeq) return;
      if (waitShort) await waitMapIdle(500);
      if (token !== viewSeq) return;
      const take = async () => {
        if (state.placeNames && typeof loadNaturalEarth === 'function') {
          await Promise.race([loadNaturalEarth('cities').catch(() => null), new Promise(r => setTimeout(r, 2000))]);
          await waitMapIdle(2500);
        }
        if (token !== viewSeq) return null;
        return captureMap({ camera, reliefActive });
      };
      // Measure once with the capture camera, before restoring pitch and bearing.
      const sources = ExportTiles.selection(map);
      tileLimit = null;
      const footprint = footprintKey();
      let include = null, printRatio = null;
      if (sources.count && map.getCanvas()?.clientWidth && map.getCanvas()?.clientHeight) {
        const max = sources.max;
        try {
          const {w,h} = pageDims(), frame = getFrame(w,h), canvas = map.getCanvas();
          const cssW = canvas.clientWidth, cssH = canvas.clientHeight;
          const source = {cssW, cssH, camera, center: mapCamera().center, transform: map.transform,
            canvas, metersPerPixel: centerScale(cssW, cssH)};
          const placement = computePlacement(frame, source);
          const pixels = {w:placement.dw * state.dpi / 25.4, h:placement.dh * state.dpi / 25.4};
          printLevel = Math.min(max, ExportTiles.printZoom(map.getZoom(), canvas, pixels));
          if (state.tileZoom == null) printRatio = pixels.w / cssW;
          if (sources.satellite && map.getZoom() >= 2) {
            const projected = GeoLoomProj.raster(source, state.projection, state.projectionSystem, true);
            include = ExportTiles.frameFilter(map, frame, placement, projected);
          }
          tileLimit = ExportTiles.plan(map, max, max, include)?.z ?? null;
        }
        catch { /* Ordinary capture remains available without tile coverage. */ }
      }
      const z = tileUI();
      let snap;
      let estimate = null;
      try { if (z != null) estimate = ExportTiles.estimate(map, z, tileLimit, include, printRatio); }
      catch { tilesEnabled = false; tileError = "Слишком большой охват видимых слоёв. Приблизьте карту."; }
      if (estimate && estimate.total > Math.max(128, approvedCount)) {
        const button = $('#mapExportTileConfirm');
        plannedFootprint = footprint;
        button.hidden = false;
        button.dataset.count = String(estimate.total);
        button.textContent = 'Загрузить · ' + estimate.total + ' шт. · z' + estimate.z;
        tilesEnabled = false;
        tileError = (include ? 'Спутник по рамке листа. ' : 'Весь вид карты. ') + 'Учтены растровые источники. Векторные слои сохраняют масштаб карты. Высоты и изолинии загружаются отдельно. Около ' + Math.ceil(estimate.total * 40 / 1024) +
          ' МиБ при 40 КиБ на тайл. Спутник до 64 МиБ. Показан обычный снимок.';
      } else if (estimate) {
        const job = tileController = new AbortController();
        try {
          $('#mapExportTileStop').hidden = false;
          const heights = map.terrain || (contourActive && map.getZoom() >= CONTOUR_MIN_ZOOM)
            ? await applyHeightDetail(estimate.z, include) : null;
          if (token !== viewSeq) return;
          snap = await ExportTiles.capture(map, z, job.signal, info => {
            if (token === viewSeq) tileUI(info, '', sources);
          }, take, include, printRatio);
          snap.tiles.heights = heights;
          snap.tiles.cropped = !!include;
          if (include || printRatio !== null) plannedFootprint = footprint;
        } catch (err) {
          if (token !== viewSeq) return;
          tilesEnabled = false;
          tileError = err instanceof RangeError ? 'Превышен лимит 64 МиБ. Выберите меньший уровень.' :
            job.signal.aborted ? 'Загрузка остановлена. Показан обычный снимок.' : 'Не удалось загрузить все тайлы. Используется обычный снимок. Включите загрузку для повтора.';
        } finally {
          if (tileController === job) tileController = null;
        }
      }
      if (!snap) snap = await take();
      if (token !== viewSeq) return;
      if ((include || printRatio !== null) && z != null && footprint !== footprintKey()) {
        tilesEnabled = true; queueTiles(); return;
      }
      if (snap) snapshot = { ...snap, token };
    } finally {
      try { restoreNames(); } catch (err) { console.warn('Не удалось восстановить подписи', err); }
      try { restoreSurface(); } catch (err) { console.warn('Не удалось восстановить рельеф', err); }
      if (typeof exportContourPlan !== 'undefined' && exportContourPlan) {
        exportContourPlan = null; scheduleContours(0);
      }
      if (moved && original && typeof map !== 'undefined' && map) { try { map.jumpTo({ center: original.center, zoom: original.zoom, pitch: original.pitch, bearing: original.bearing }); } catch {} }
      releaseCapture();
      if (token === viewSeq && dom) {
        if (dom.loading) dom.loading.hidden = true; syncStatus(snapshot ? 'Готово' : 'Снимок недоступен', false); if (dom.refresh) dom.refresh.disabled = false;
        if (dom.download) dom.download.disabled = exportBusy || !snapshot;
        tileUI(snapshot?.tiles, tileError);
        if (tileError) syncStatus(snapshot ? 'Обычный снимок' : 'Снимок недоступен', false);
        refreshStyleTiles();
        render(); syncObjectUI(); saveState();
      }
    }
  }
  function syncStatus(text, busy) { if (!dom || !dom.status) return; dom.status.textContent = text; dom.status.classList.toggle('is-busy', !!busy); }

  // ---------- WMM2025: магнитное склонение по центру карты ----------
  const WMM_COF = {"gnm":[0,-29351.8,-1410.8,-2556.6,2951.1,1649.3,1361,-2404.1,1243.8,453.6,895,799.5,55.7,-281.1,12.1,-233.2,368.9,187.2,-138.7,-142,20.9,64.4,63.8,76.9,-115.7,-40.9,14.9,-60.7,79.5,-77,-8.8,59.3,15.8,2.5,-11.1,14.2,23.2,10.8,-17.5,2,-21.7,16.9,15,-16.8,.9,4.6,7.8,3,-.2,-2.5,-13.1,2.4,8.6,-8.7,-12.9,-1.3,-6.4,.2,2,-1,-.6,-.9,1.5,.9,-2.7,-3.9,2.9,-1.5,-2.5,2.4,-.6,-.1,-.6,-.1,1.1,-1,-.2,2.6,-2,-.2,.3,1.2,-1.3,.6,.6,.5,-.1,-.4,-.2,-1.3,-.7],"hnm":[0,0,4545.4,0,-3133.6,-815.1,0,-56.6,237.5,-549.5,0,278.6,-133.9,212,-375.6,0,45.4,220.2,-122.9,43,106.1,0,-18.4,16.8,48.8,-59.8,10.9,72.7,0,-48.9,-14.4,-1,23.4,-7.4,-25.1,-2.3,0,7.1,-12.6,11.4,-9.7,12.7,.7,-5.2,3.9,0,-24.8,12.2,8.3,-3.3,-5.2,7.2,-.6,.8,10,0,3.3,0,2.4,5.3,-9.1,.4,-4.2,-3.8,.9,-9.1,0,0,2.9,-.6,.2,.5,-.3,-1.2,-1.7,-2.9,-1.8,-2.3,0,-1.3,.7,1,-1.4,0,.6,-.1,.8,.1,-1,.1,.2],"gtnm":[0,12,9.7,-11.6,-5.2,-8,-1.3,-4.2,.4,-15.6,-1.6,-2.4,-6,5.6,-7,.6,1.4,0,.6,2.2,.9,-.2,-.4,.9,1.2,-.9,.3,.9,0,-.1,-.1,.5,-.1,-.8,-.8,.8,-.1,.2,0,.5,-.1,.3,.2,0,.2,0,-.1,.1,.3,-.3,0,.3,-.1,.1,-.1,.1,0,.1,.1,0,-.3,0,-.1,-.1,0,0,0,0,0,0,0,-.1,0,0,-.1,-.1,-.1,-.1,0,0,0,0,0,0,.1,0,0,0,-.1,0,-.1],"htnm":[0,0,-21.5,0,-27.7,-12.1,0,4,-.3,-4.1,0,-1.1,4.1,1.6,-4.4,0,-.5,2.2,.4,1.7,1.9,0,.3,-1.6,-.4,.9,.7,.9,0,.6,.5,-.8,0,-1,.6,-.2,0,-.2,.5,-.4,.4,-.5,-.6,.3,.2,0,-.3,.3,-.3,.3,.2,-.1,-.2,.4,.1,0,0,0,-.2,.1,-.1,.1,0,-.1,.2,0,0,0,.1,0,.1,0,0,.1,0,0,0,0,0,0,0,-.1,.1,0,0,0,0,0,0,0,0,-.1]};
  function wmmDecimalYear(date) {
    const start = Date.UTC(date.getFullYear(), 0, 1), end = Date.UTC(date.getFullYear() + 1, 0, 1);
    return date.getFullYear() + (date.getTime() - start) / (end - start);
  }
  const GEO_DATE = new Date();
  const GEO_YEAR = clamp(wmmDecimalYear(GEO_DATE), 2025, 2030);
  const GEO_DATE_LABEL = `${String(GEO_DATE.getDate()).padStart(2, '0')}.${String(GEO_DATE.getMonth() + 1).padStart(2, '0')}.${GEO_DATE.getFullYear()}`;
  function wmmDeclination(latDeg, lonDeg, altKm = 0, year = GEO_YEAR) {
    const D2R = Math.PI / 180, N = 12;
    const lat = clamp(latDeg, -89.9999, 89.9999);
    const phi = lat * D2R, lambda = lonDeg * D2R;
    const a = 6378.137, e2 = 0.0066943799901413165, ref = 6371.2;
    const sp = Math.sin(phi), cp = Math.cos(phi);
    const rc = a / Math.sqrt(1 - e2 * sp * sp);
    const px = (rc + altKm) * cp, pz = (rc * (1 - e2) + altKm) * sp;
    const r = Math.sqrt(px * px + pz * pz), phiG = Math.asin(pz / r);
    const ct = Math.sin(phiG), st = Math.cos(phiG);
    const pnm = [], dpnm = [], snorm = [];
    for (let n = 0; n <= N; n++) { pnm.push(new Float64Array(N + 1)); dpnm.push(new Float64Array(N + 1)); snorm.push(new Float64Array(N + 1)); }
    pnm[0][0] = 1;
    for (let n = 1; n <= N; n++) {
      for (let m = 0; m <= n; m++) {
        if (n === m) { pnm[n][m] = st * pnm[n - 1][m - 1]; dpnm[n][m] = st * dpnm[n - 1][m - 1] + ct * pnm[n - 1][m - 1]; }
        else if (n === 1 && m === 0) { pnm[1][0] = ct * pnm[0][0]; dpnm[1][0] = ct * dpnm[0][0] - st * pnm[0][0]; }
        else {
          const k = n === 1 ? 0 : ((n - 1) * (n - 1) - m * m) / ((2 * n - 1) * (2 * n - 3));
          const prev2 = n >= 2 ? pnm[n - 2][m] : 0, dprev2 = n >= 2 ? dpnm[n - 2][m] : 0;
          pnm[n][m] = ct * pnm[n - 1][m] - k * prev2;
          dpnm[n][m] = ct * dpnm[n - 1][m] - st * pnm[n - 1][m] - k * dprev2;
        }
      }
    }
    snorm[0][0] = 1;
    for (let n = 1; n <= N; n++) {
      snorm[n][0] = snorm[n - 1][0] * (2 * n - 1) / n;
      for (let m = 1; m <= n; m++) { const delta = m === 1 ? 2 : 1; snorm[n][m] = snorm[n][m - 1] * Math.sqrt((n - m + 1) * delta / (n + m)); }
    }
    const dt = clamp(year, 2025, 2030) - 2025.0;
    let north = 0, east = 0, down = 0;
    const ratio = ref / r, { gnm, hnm, gtnm, htnm } = WMM_COF;
    for (let n = 1; n <= N; n++) {
      for (let m = 0; m <= n; m++) {
        const idx = n * (n + 1) / 2 + m;
        const g = gnm[idx] + dt * gtnm[idx], h = hnm[idx] + dt * htnm[idx];
        const rn = Math.pow(ratio, n + 2);
        const cosM = Math.cos(m * lambda), sinM = Math.sin(m * lambda);
        const pn = pnm[n][m] * snorm[n][m], dpn = dpnm[n][m] * snorm[n][m];
        const term = g * cosM + h * sinM;
        north += rn * term * dpn;
        east += rn * m * (g * sinM - h * cosM) * pn / st;
        down -= rn * (n + 1) * term * pn;
      }
    }
    const psi = phi - phiG;
    return clamp(Math.atan2(east, north * Math.cos(psi) + down * Math.sin(psi)) / D2R, -30, 30);
  }

  // ---------- projections for grid overlays (WGS84 UTM / GK / Mercator helpers) ----------
  const { normLon, zoneFor, utmConstants, tmForward, tmInverse } = GeoLoomProj;
  const WGS_A = 6378137, D2R = Math.PI / 180, R2D = 180 / Math.PI;
  function formatGeoCoord(v, format, axis) {
    const val = Number(v) || 0, abs = Math.abs(val), f = ['dd', 'dms', 'ddm'].includes(format) ? format : 'dd';
    let core;
    if (f === 'dd') core = `${abs.toFixed(6).replace(/(\.\d*?\d)0+$/, '$1').replace('.', ',')}°`;
    else if (f === 'dms') {
      let d = Math.floor(abs), mf = (abs - d) * 60, m = Math.floor(mf), s = Math.round((mf - m) * 60);
      if (s >= 60) { s = 0; m++; } if (m >= 60) { m = 0; d++; }
      core = `${d}°${String(m).padStart(2, '0')}′${String(s).padStart(2, '0')}″`;
    } else {
      let d = Math.floor(abs), mr = Math.round((abs - d) * 60 * 10) / 10;
      if (mr >= 60) { mr = 0; d++; }
      core = `${d}°${mr.toFixed(1).replace('.', ',')}′`;
    }
    if (!axis) return core;
    const hemi = axis === 'lon' ? (val >= 0 ? 'в. д.' : 'з. д.') : (val >= 0 ? 'с. ш.' : 'ю. ш.');
    return `${core} ${hemi}`;
  }
  const SCALE_UNITS = {
    m: { label: 'м', suffix: 'м', meters: 1 }, km: { label: 'км', suffix: 'км', meters: 1000 }, ft: { label: 'фут', suffix: 'фут', meters: 0.3048 },
    mi: { label: 'мили', suffix: 'ми', meters: 1609.344 }, nmi: { label: 'мор. мили', suffix: 'мор. ми', meters: 1852 }
  };
  const SCALE_UNIT_ORDER = ['m', 'km', 'ft', 'mi', 'nmi'];
  const ELEV_RAMP = ['#2f7d3b', '#8fc05a', '#efd36b', '#c88b4a', '#7b4a2a', '#f4f1e8'];

  // ---------- legend model: only visible layers, data from LayerLegends.spec ----------
  const FALLBACK_COVER = [
    ['#006400','Деревья'],['#ffbb22','Кустарники'],['#ffff4c','Травы'],['#f096ff','Посевы'],['#fa0000','Застройка'],
    ['#b4b4b4','Открытый грунт'],['#f0f0f0','Снег и лёд'],['#0064c8','Вода'],['#0096a0','Болота'],['#00cf75','Мангры'],['#fae6a0','Мхи и лишайники']
  ];
  function basemapTitle(active) {
    for (const id of ['opentopo', 'esriTopo']) if (active.has(id)) return ((typeof window !== 'undefined' && window.LayersUI && window.LayersUI.layers) || []).find(l => l.id === id)?.title || 'OpenTopoMap';
    if (active.has('hd') || active.has('hdBase')) return 'Esri World Imagery';
    if (active.has('satellite') || active.has('overview')) return 'Спутник · Sentinel-2';
    if (active.has('osm')) return 'OpenStreetMap';
    return 'Карта GeoLoom';
  }
  function normStops(stops) {
    return (Array.isArray(stops) ? stops : []).map(s => Array.isArray(s) ? [clamp(Number(s[0]) || 0, 0, 1), normHex(s[1]) || '#888888'] : [clamp(Number(s.pos) || 0, 0, 1), normHex(s.color) || '#888888']).filter(s => s[1]);
  }
  function normTickList(ticks) {
    return (Array.isArray(ticks) ? ticks : []).map(t => Array.isArray(t) ? { at: clamp(Number(t[1]) || 0, 0, 1), label: String(t[0] ?? '') } : { at: clamp(Number(t.at) || 0, 0, 1), label: String(t.label ?? '') }).filter(t => t.label);
  }
  function baseLegendModel(active) {
    const sections = [], rows = [];
    let added = 0;
    const add = sec => { sections.push(sec); added++; };
    const activeLayers = (typeof window !== 'undefined' && window.LayersUI && Array.isArray(window.LayersUI.layers)) ? window.LayersUI.layers.filter(l => {
      try { return window.LayersUI.isLayerOn(l.id); } catch { return false; }
    }) : [];
    const pushHeading = (id, label) => { if (label) add({ kind: 'heading', id: 'layer:' + id, label: cleanText(String(label)) || id }); };
    if (activeLayers.length && typeof LayerLegends !== 'undefined' && typeof LayerLegends.spec === 'function') {
      for (const layer of activeLayers) {
        let spec = null;
        try { spec = LayerLegends.spec(layer.id); } catch { spec = null; }
        if (!spec || !spec.type) continue;
        const lid = layer.id, ltitle = cleanText(layer.title || layer.id) || layer.id;
        if (spec.type === 'note') {
          const text = cleanText(spec.text || '');
          if (!text) continue;
          pushHeading(lid, ltitle);
          add({ kind: 'note', id: lid + ':note', text, label: ltitle });
        } else if (spec.type === 'symbols') {
          const items = Array.isArray(spec.items) ? spec.items : [];
          if (!items.length) continue;
          pushHeading(lid, ltitle);
          items.forEach((it, i) => {
            const sw = isObj(it.swatch) ? it.swatch : {};
            const shape = ['fill', 'line', 'dash', 'dot', 'star', 'text'].includes(sw.shape) ? sw.shape : 'fill';
            const row = { kind: 'symbol', id: lid + ':s' + i, shape, color: normHex(sw.color) || '#888888', width: clamp(Number(sw.width) || 1.2, .5, 6), size: clamp(Number(sw.size) || 6, 3, 18), ring: normHex(sw.ring) || '', label: cleanText(it.label || '') || 'Обозначение' };
            add(row); rows.push({ color: row.color, label: row.label, layerId: lid });
          });
        } else if (spec.type === 'scale') {
          const stops = normStops(spec.stops), colors = Array.isArray(spec.colors) ? spec.colors.map(normHex).filter(Boolean) : [];
          const ticks = normTickList(spec.ticks);
          if (!stops.length && !colors.length) continue;
          pushHeading(lid, ltitle);
          const sec = { kind: 'scale', id: lid + ':scale', caption: cleanText(spec.caption || '') || ltitle, steps: !!spec.stepped, stops, colors, ticks };
          add(sec); rows.push({ color: colors[0] || stops[0]?.[1] || '#888888', label: sec.caption, layerId: lid });
        } else if (spec.type === 'classes') {
          const groups = Array.isArray(spec.groups) && spec.groups.length ? spec.groups : [{ title: '', items: Array.isArray(spec.items) ? spec.items : [] }];
          const total = groups.reduce((n, g) => n + (Array.isArray(g.items) ? g.items.length : 0), 0);
          if (!total && !spec.sheet) continue;
          pushHeading(lid, ltitle);
          if(spec.sheet){
            LegendEditor.imageFor(spec.sheet.src);
            add({kind:'image',id:lid+':pdf',label:ltitle,sheet:spec.sheet});
          }
          let idx = 0;
          groups.forEach((g, gi) => {
            if (g.title) add({ kind: 'subhead', id: lid + ':g' + gi, label: cleanText(String(g.title)) });
            for (const item of (Array.isArray(g.items) ? g.items : [])) {
              const color = normHex(item.color) || '#888888';
              const label = cleanText((item.code ? item.code + ' · ' : '') + String(item.label || ''));
              if (!label) continue;
              add({ kind: 'row', id: lid + ':c' + idx, color, label, layerId: lid });
              rows.push({ color, label, layerId: lid });
              idx++;
            }
          });
        }
      }
    }
    if (!added) {
      if (active.has('worldcover')) {
        const classes = typeof coverClasses !== 'undefined' ? coverClasses : FALLBACK_COVER;
        classes.forEach(([color, label], i) => {
          const row = { kind: 'row', id: 'worldcover:c' + i, color: normHex(color) || '#888888', label: cleanText(label) || 'Класс', layerId: 'worldcover' };
          add(row); rows.push({ color: row.color, label: row.label, layerId: 'worldcover' });
        });
      } else {
        rows.push({ color: '#1857c4', label: basemapTitle(active) });
        add({ kind: 'row', id: 'basemap:row', color: '#1857c4', label: rows[0].label });
      }
    }
    return { title: 'Легенда', subtitle: '', sections, rows };
  }
  const OBJ_NAMES = { title: 'название', legend: 'легенда', north: 'север', scale: 'масштаб', watermark: 'логотип' };

  // ---------- page geometry / object placement ----------
  function pageDims(st = state) {
    const [a, b] = PAPER[st.format] || PAPER.A4;
    return st.orientation === 'landscape' ? { w: b, h: a } : { w: a, h: b };
  }
  function pxDims(st = state) {
    const { w, h } = pageDims(st), f = st.dpi / 25.4;
    return { w: Math.max(1, Math.round(w * f)), h: Math.max(1, Math.round(h * f)) };
  }
  function clampMarginsForPage() {
    const { w, h } = pageDims(), m = state.margins, maxX = w * .72, maxY = h * .72;
    if (m.l + m.r > maxX) { const k = maxX / (m.l + m.r || 1); m.l = Math.floor(m.l * k); m.r = Math.floor(m.r * k); }
    if (m.t + m.b > maxY) { const k = maxY / (m.t + m.b || 1); m.t = Math.floor(m.t * k); m.b = Math.floor(m.b * k); }
  }
  function getFrame(W, H) {
    const m = state.margins;
    let t = clamp(Number(m.t) || 0, 0, H), b = clamp(Number(m.b) || 0, 0, H), l = clamp(Number(m.l) || 0, 0, W), r = clamp(Number(m.r) || 0, 0, W);
    if (l + r > W * .72) { const q = W * .72 / (l + r || 1); l *= q; r *= q; }
    if (t + b > H * .72) { const q = H * .72 / (t + b || 1); t *= q; b *= q; }
    return { x: l, y: t, w: Math.max(8, W - l - r), h: Math.max(8, H - t - b) };
  }
  function clampAxis(pos, size, total) { return clamp(pos, 0, Math.max(0, total - size)); }
  function placeDefault(code, w, h, F, W, H, overflow = false, overflowOff = 0) {
    const pad = 5.2;
    let x = code.includes('l') ? F.x + pad : code.includes('r') ? F.x + F.w - pad - w : F.x + (F.w - w) / 2;
    let y = code[0] === 't' ? F.y + pad : code[0] === 'b' ? F.y + F.h - pad - h : F.y + (F.h - h) / 2;
    if (overflow) {
      const off = overflowOff;
      if (code.includes('l')) x = Math.max(2.2, F.x - off * .72); else if (code.includes('r')) x = Math.min(W - 2.2 - w, F.x + F.w - w + off * .72);
      if (code[0] === 't') y = Math.max(2.2, F.y - off * .58); else if (code[0] === 'b') y = Math.min(H - 2.2 - h, F.y + F.h - h + off * .58);
    }
    return { x, y: y, w, h };
  }
  function placeBox(key, w, h, F, W, H, st) {
    const code = (st.pos && st.pos[key]) || { title: 'tl', legend: 'bl', north: 'tr', scale: 'br', watermark: 'br' }[key] || 'tl';
    const p = state.positions && state.positions[key];
    if (p) return { x: clampAxis(p.x * W, w, W), y: clampAxis(p.y * H, h, H), w, h };
    // Default anchors only. The regular X/Y inputs and drag positions always win.
    if (st.id === 'military') {
      const col = key === 'north' ? .15 : key === 'legend' ? .85 : .5;
      const bottom = H - state.margins.b + 7;
      const y = key === 'title' ? (F.y - 7 - h) / 2 : key === 'watermark' ? H - h - 3 :
        key === 'legend' ? bottom : bottom + 3;
      const mm = (v, size, limit) => clampAxis(Math.round(v * 2) / 2, size, limit);
      return { x: mm(W * col - w / 2, w, W), y: mm(y, h, H), w, h };
    }
    // водяной знак по умолчанию стоит в правом нижнем углу карты
    if (key === 'watermark') return { x: clampAxis(F.x + F.w - w - 4, w, W), y: clampAxis(F.y + F.h - h - 4, h, H), w, h };
    const def = placeDefault(code, w, h, F, W, H, state.overflow, state.overflowOffset);
    return { x: clampAxis(def.x, w, W), y: clampAxis(def.y, h, H), w, h };
  }

  // ---------- map placement / page<->geo (captured MapLibre transform, north-up snapshot) ----------
  function mercNorm(lat) { const s = Math.sin(clamp(lat, -85.051129, 85.051129) * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); }
  function mercLat(ny) { return Math.atan(Math.sinh(Math.PI * (1 - 2 * clamp(ny, 0, 1)))) * 180 / Math.PI; }
  function mercX(lon) { return WGS_A * (Number(lon) || 0) * D2R; }
  function mercY(lat) { const p = clamp(Number(lat) || 0, -85.051129, 85.051129) * D2R; return WGS_A * Math.log(Math.tan(Math.PI / 4 + p / 2)); }
  function mercLonFromX(x) { return normLon(x / WGS_A * R2D); }
  function mercLatFromY(y) { return (2 * Math.atan(Math.exp(y / WGS_A)) - Math.PI / 2) * R2D; }
  function computePlacement(F, snap) {
    const scale = clamp(Number(state.map.scale) || 1, 1, 3);
    const iw = snap && snap.cssW > 0 ? snap.cssW : 1, ih = snap && snap.cssH > 0 ? snap.cssH : 1;
    const base = Math.max(F.w / iw, F.h / ih), dw = iw * base * scale, dh = ih * base * scale;
    const dx = F.x + (F.w - dw) / 2 + (Number(state.map.x) || 0) / 100 * Math.max(0, dw - F.w) / 2;
    const dy = F.y + (F.h - dh) / 2 + (Number(state.map.y) || 0) / 100 * Math.max(0, dh - F.h) / 2;
    return { dx, dy, dw, dh };
  }
  function niceDenom(raw) {
    if (!(raw > 0) || !Number.isFinite(raw)) return 10000;
    const p = Math.pow(10, Math.floor(Math.log10(raw)) - 1);
    return clamp(Math.round(raw / p) * p, 500, 80000000);
  }
  function setupRenderContext(ctx, W, H, F, st, snap) {
    const place = computePlacement(F, snap);
    const cssW = snap?.cssW > 0 ? snap.cssW : 1, cssH = snap?.cssH > 0 ? snap.cssH : 1;
    const world = snap ? 512 * Math.pow(2, snap.zoom) : 1;
    const center = snap?.center || [0, 0], m0 = mercNorm(center[1]);
    const tr = snap?.transform;
    const projected = GeoLoomProj.raster(snap, state.projection, state.projectionSystem);
    const pageToGeo = (x, y) => {
      if (!snap) return { lon: 0, lat: 0 };
      if (projected) return { ...projected.geo((x - place.dx) / place.dw, (y - place.dy) / place.dh), surface: true };
      const sx = (x - place.dx) / place.dw * cssW, sy = (y - place.dy) / place.dh * cssH;
      if (tr) {
        const pt = new maplibregl.Point(sx, sy);
        const ll = tr.screenPointToLocation(pt);
        return { lon: ll.lng, lat: ll.lat, surface: tr.isPointOnMapSurface(pt) };
      }
      return { surface: true, lon: normLon(center[0] + (sx - cssW / 2) / world * 360), lat: mercLat(m0 + (sy - cssH / 2) / world) };
    };
    const geoToPage = (lon, lat) => {
      if (!snap) return { x: F.x, y: F.y };
      if (projected) {
        const pt = projected.xy(lon, lat);
        return { x: place.dx + pt.x * place.dw, y: place.dy + pt.y * place.dh };
      }
      if (tr) {
        const ll = new maplibregl.LngLat(normLon(lon), clamp(lat, -90, 90));
        if (tr.isLocationOccluded(ll)) return { x: NaN, y: NaN };
        const pt = tr.locationToScreenPoint(ll);
        return { x: place.dx + pt.x / cssW * place.dw, y: place.dy + pt.y / cssH * place.dh };
      }
      let dl = normLon(lon) - center[0]; while (dl > 180) dl -= 360; while (dl < -180) dl += 360;
      const sx = dl / 360 * world + cssW / 2, sy = (mercNorm(lat) - m0) * world + cssH / 2;
      return { x: place.dx + sx / cssW * place.dw, y: place.dy + sy / cssH * place.dh };
    };
    const crop = {
      mapX0: (F.x - place.dx) / place.dw * cssW, mapX1: (F.x + F.w - place.dx) / place.dw * cssW,
      mapY0: (F.y - place.dy) / place.dh * cssH, mapY1: (F.y + F.h - place.dy) / place.dh * cssH,
      visibleWidthCss: Math.max(1, (F.w / place.dw) * cssW)
    };
    const topoAvailable = !!snap && snap.camera === 'top';
    let rawDenom = 0;
    if (snap && snap.metersPerPixel > 0) rawDenom = (snap.metersPerPixel * crop.visibleWidthCss / F.w) * 1000;
    let northAngle = 0;
    if (projected) {
      const x = F.x + F.w / 2, y = F.y + F.h / 2;
      const g = pageToGeo(x, y), north = geoToPage(g.lon, g.lat + .00001);
      northAngle = Math.atan2(north.x - x, y - north.y);
      const left = pageToGeo(x - .5, y), right = pageToGeo(x + .5, y);
      rawDenom = new maplibregl.LngLat(left.lon, left.lat).distanceTo(new maplibregl.LngLat(right.lon, right.lat)) * 1000;
    }
    const manual = state.scaleCfg.manualDenom > 0, autoDenom = niceDenom(rawDenom);
    const denomInfo = { denom: manual ? state.scaleCfg.manualDenom : autoDenom, manual };
    renderCtx = { ctx, W, H, F, st, snap, projected, northAngle, place, pageToGeo, geoToPage, crop, topoAvailable, denomInfo, autoDenom, world, cssW, cssH, labels: [] };
    if (topoAvailable) {
      const c = pageToGeo(F.x + F.w / 2, F.y + F.h / 2);
      renderDeclination = wmmDeclination(c.lat, c.lon, 0, GEO_YEAR);
    } else renderDeclination = 0;
    renderConvergence = 0;
    if (topoAvailable && ['utm', 'gk'].includes(state.grid.mode)) {
      const mid = pageToGeo(F.x + F.w / 2, F.y + F.h / 2);
      const { lon0 } = utmConstants(zoneFor(mid.lon, state.grid.mode), state.grid.mode);
      renderConvergence = Math.atan(Math.tan(normLon(mid.lon - lon0) * D2R) * Math.sin(mid.lat * D2R)) * R2D;
    }
    if (projected) renderConvergence = -northAngle * R2D;
    return renderCtx;
  }
  function pageToGeo(x, y) { return renderCtx ? renderCtx.pageToGeo(x, y) : { lon: 0, lat: 0 }; }
  function geoToPage(lon, lat) { return renderCtx ? renderCtx.geoToPage(lon, lat) : { x: 0, y: 0 }; }
  function mapGeoBounds() {
    const { F, snap } = renderCtx;
    const origin = snap.center[0];
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
    for (let j = 0; j <= 12; j++) for (let i = 0; i <= 12; i++) {
      const p = pageToGeo(F.x + F.w * i / 12, F.y + F.h * j / 12);
      if (!p.surface) continue;
      const lon = origin + normLon(p.lon - origin);
      west = Math.min(west, lon); east = Math.max(east, lon);
      south = Math.min(south, p.lat); north = Math.max(north, p.lat);
    }
    return { west, east, south, north };
  }
  function mapFilterFor(st) {
    const t = clamp((state.mapTint || 0) / 100, 0, 1); if (t <= 0) return 'none';
    switch (st.frameKind) {
      case 'atlas': return `saturate(${1 - .1 * t}) sepia(${.08 * t}) contrast(${1 + .02 * t})`;
      case 'swiss': return `saturate(${1 - .14 * t}) contrast(${1 + .03 * t}) brightness(${1 + .02 * t})`;
      case 'marine': return `saturate(${1 + .05 * t}) contrast(${1 + .02 * t})`;
      case 'engineering': return `grayscale(${t}) contrast(${1 + .05 * t}) brightness(${1 + .12 * t})`;
      case 'science': return `saturate(${1 - .05 * t}) contrast(${1 + .02 * t}) brightness(${1 + .01 * t})`;
      case 'engraving': return `sepia(${.42 * t}) saturate(${1 - .22 * t}) contrast(${1 - .02 * t}) brightness(${1 - .04 * t})`;
      case 'dark': return `saturate(${1 - .08 * t}) brightness(${1 - .14 * t}) contrast(${1 + .04 * t})`;
      case 'poster': return `saturate(${1 + .08 * t}) contrast(${1 + .03 * t})`;
      default: return `saturate(${1 - .03 * t}) contrast(${1 + .02 * t})`;
    }
  }

  // ---------- coordinate grids (geographic + rectangular / UTM / GK overlays on the captured map) ----------
  function niceGeoStep(span, target = 5) {
    const raw = Math.max(1e-6, span / Math.max(1, target)), pow = 10 ** Math.floor(Math.log10(raw));
    const mult = [1, 2, 2.5, 5, 10].find(m => m * pow >= raw - 1e-12) || 10;
    return mult * pow;
  }
  function edgeIntersections(points, F) {
    const out = { top: [], bottom: [], left: [], right: [] }, eps = 1e-7;
    const add = (arr, pt) => { if (!arr.some(q => Math.hypot(q.x - pt.x, q.y - pt.y) < .35)) arr.push(pt); };
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (![a.x, a.y, b.x, b.y].every(Number.isFinite) || Math.abs(a.x) > 1e5 || Math.abs(a.y) > 1e5) continue;
      for (const [side, c, horizontal] of [['top', F.y, true], ['bottom', F.y + F.h, true], ['left', F.x, false], ['right', F.x + F.w, false]]) {
        if (horizontal) {
          if ((a.y - c) === 0 && (b.y - c) === 0) continue;
          if ((a.y - c) * (b.y - c) <= 0 && Math.abs(b.y - a.y) > eps) {
            const t = (c - a.y) / (b.y - a.y), x = a.x + (b.x - a.x) * t;
            if (t >= -1e-9 && t <= 1 + 1e-9 && x >= F.x - .05 && x <= F.x + F.w + .05) add(out[side], { x, y: c });
          }
        } else {
          if ((a.x - c) === 0 && (b.x - c) === 0) continue;
          if ((a.x - c) * (b.x - c) <= 0 && Math.abs(b.x - a.x) > eps) {
            const t = (c - a.x) / (b.x - a.x), y = a.y + (b.y - a.y) * t;
            if (t >= -1e-9 && t <= 1 + 1e-9 && y >= F.y - .05 && y <= F.y + F.h + .05) add(out[side], { x: c, y });
          }
        }
      }
    }
    return out;
  }
  function computeGeoGrid(stepLonOverride, stepLatOverride) {
    if (!renderCtx || !renderCtx.topoAvailable) return { bounds: null, meridians: [], parallels: [], lonStep: 1, latStep: 1 };
    const F = renderCtx.F, bounds = mapGeoBounds();
    const lonSpan = Math.max(.000001, bounds.east - bounds.west), latSpan = Math.max(.000001, bounds.north - bounds.south);
    const lonStep = stepLonOverride > 0 ? stepLonOverride : niceGeoStep(lonSpan, 5);
    const latStep = stepLatOverride > 0 ? stepLatOverride : niceGeoStep(latSpan, 4);
    const latPad = latSpan * .28, lonPad = lonSpan * .28;
    const latA = clamp(bounds.south - latPad, -85, 85), latB = clamp(bounds.north + latPad, -85, 85);
    const lonA = bounds.west - lonPad, lonB = bounds.east + lonPad;
    const meridians = [], parallels = [];
    const safe = p => Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) < 1e5 && Math.abs(p.y) < 1e5;
    if (!Number.isFinite(bounds.west)) return { bounds, lonStep: 30, latStep: 20, meridians, parallels };
    const firstLon = Math.ceil((bounds.west - 1e-7) / lonStep) * lonStep;
    for (let k = 0; k < 200; k++) {
      const lon = firstLon + k * lonStep; if (lon > bounds.east + 1e-7) break;
      const pts = [];
      for (let i = 0; i <= 36; i++) { const lat = latA + (latB - latA) * i / 36; const p = geoToPage(lon, lat); if (safe(p)) pts.push(p); }
      if (pts.length > 1) meridians.push({ value: lon, points: pts, edges: edgeIntersections(pts, F) });
    }
    const firstLat = Math.ceil((bounds.south - 1e-7) / latStep) * latStep;
    for (let k = 0; k < 200; k++) {
      const lat = firstLat + k * latStep; if (lat > bounds.north + 1e-7) break;
      const pts = [];
      for (let i = 0; i <= 44; i++) { const lon = lonA + (lonB - lonA) * i / 44; const p = geoToPage(lon, lat); if (safe(p)) pts.push(p); }
      if (pts.length > 1) parallels.push({ value: lat, points: pts, edges: edgeIntersections(pts, F) });
    }
    return { bounds, lonStep, latStep, meridians, parallels };
  }
  function formatKm(v) { return (v / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 3 }); }
  function pageToMerc(x, y) { const g = pageToGeo(x, y); return { x: mercX(g.lon), y: mercY(g.lat) }; }
  function mercToPage(x, y) { return geoToPage(mercLonFromX(x), mercLatFromY(y)); }
  function visibleMeterStep(step, minX, maxX, minY, maxY) {
    const span = Math.min(maxX - minX, maxY - minY);
    if (span > 0 && step > span) step = Math.max(1, niceGeoStep(span, 4));
    while ((maxX - minX + maxY - minY) / step > 70) step *= 2;
    return step;
  }
  function computeProjectedGrid(mode, stepMeters) {
    const F = renderCtx.F, stepM0 = clamp(Number(stepMeters) || 50, 1, 500) * 1000;
    const safe = p => Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) < 1e5 && Math.abs(p.y) < 1e5;
    const meridians = [], parallels = [];
    let step = stepM0, pParams = null, zone = null, sys = null;
    if (mode === 'rect') {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) {
        const p = pageToMerc(F.x + F.w * i / 8, F.y + F.h * j / 8);
        if (Number.isFinite(p.x) && Number.isFinite(p.y)) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
      }
      if (!Number.isFinite(minX)) return { mode, meridians, parallels };
      step = visibleMeterStep(step, minX, maxX, minY, maxY);
      const xPad = (maxX - minX) * .05, yPad = (maxY - minY) * .05;
      for (let k = 0; k < 90; k++) {
        const v = Math.ceil((minX - 1e-6) / step) * step + k * step; if (v > maxX + 1e-6) break;
        const pts = [mercToPage(v, maxY + yPad), mercToPage(v, (maxY + minY) / 2), mercToPage(v, minY - yPad)].filter(safe);
        if (pts.length > 1) meridians.push({ value: v, label: formatKm(mercX(0) + v), points: pts, edges: edgeIntersections(pts, F) });
      }
      for (let k = 0; k < 90; k++) {
        const v = Math.ceil((minY - 1e-6) / step) * step + k * step; if (v > maxY + 1e-6) break;
        const pts = [mercToPage(minX - xPad, v), mercToPage((minX + maxX) / 2, v), mercToPage(maxX + xPad, v)].filter(safe);
        if (pts.length > 1) parallels.push({ value: v, label: formatKm(Math.abs(v)), points: pts, edges: edgeIntersections(pts, F) });
      }
      return { mode, step, meridians, parallels };
    }
    sys = mode === 'gk' ? 'gk' : 'utm';
    const mid = pageToGeo(F.x + F.w / 2, F.y + F.h / 2);
    zone = zoneFor(mid.lon, sys);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let j = 0; j <= 12; j++) for (let i = 0; i <= 12; i++) {
      const g = pageToGeo(F.x + F.w * i / 12, F.y + F.h * j / 12), pr = tmForward(g.lon, g.lat, zone, sys);
      if (Number.isFinite(pr.x) && Number.isFinite(pr.y)) { minX = Math.min(minX, pr.x); maxX = Math.max(maxX, pr.x); minY = Math.min(minY, pr.y); maxY = Math.max(maxY, pr.y); }
    }
    if (!Number.isFinite(minX)) return { mode, sys, zone, meridians, parallels };
    step = visibleMeterStep(step, minX, maxX, minY, maxY);
    const xPad = (maxX - minX) * .05, yPad = (maxY - minY) * .05;
    const projectPoint = (e, n) => { const g = tmInverse(e, n, zone, sys); return geoToPage(g.lon, g.lat); };
    for (let k = 0; k < 90; k++) {
      const e = Math.ceil((minX - 1e-6) / step) * step + k * step; if (e > maxX + 1e-6) break;
      const pts = []; for (let i = 0; i <= 20; i++) { const p = projectPoint(e, minY - yPad + (maxY - minY + 2 * yPad) * i / 20); if (safe(p)) pts.push(p); }
      if (pts.length > 1) meridians.push({ value: e, label: formatKm(e), points: pts, edges: edgeIntersections(pts, F) });
    }
    for (let k = 0; k < 90; k++) {
      const n = Math.ceil((minY - 1e-6) / step) * step + k * step; if (n > maxY + 1e-6) break;
      const pts = []; for (let i = 0; i <= 20; i++) { const p = projectPoint(minX - xPad + (maxX - minX + 2 * xPad) * i / 20, n); if (safe(p)) pts.push(p); }
      if (pts.length > 1) parallels.push({ value: n, label: formatKm(n), points: pts, edges: edgeIntersections(pts, F) });
    }
    return { mode, sys, zone, step, meridians, parallels };
  }
  // Trace the horizontal field in both directions from each seed.
  function drawMagneticMeridians(c, F, st) {
    c.save();
    roundRectPath(c, F.x, F.y, F.w, F.h, st.mapRadius); c.clip();
    const step = Math.min(F.w, F.h) / 42;
    const direction = (x, y) => {
      const g = pageToGeo(x, y);
      if (!g.surface || Math.abs(g.lat) > 89) return null;
      const d = wmmDeclination(g.lat, g.lon, 0, GEO_YEAR) * D2R;
      const next = geoToPage(g.lon + .0001 * Math.sin(d) / Math.cos(g.lat * D2R), g.lat + .0001 * Math.cos(d));
      const len = Math.hypot(next.x - x, next.y - y);
      if (!Number.isFinite(len) || len < 1e-10) return null;
      return [(next.x - x) / len, (next.y - y) / len];
    };
    c.beginPath();
    for (let i = 1; i <= 5; i++) {
      const x0 = F.x + F.w * i / 6, y0 = F.y + F.h / 2;
      for (const sign of [-1, 1]) {
        let x = x0, y = y0;
        c.moveTo(x, y);
        for (let n = 0; n < 100; n++) {
          const v = direction(x, y);
          if (!v) break;
          if (!n && sign > 0) {
            for (const side of [-1, 1]) {
              c.moveTo(x - 3 * v[0] + side * v[1], y - 3 * v[1] - side * v[0]);
              c.lineTo(x, y);
            }
          }
          x += sign * step * v[0]; y += sign * step * v[1];
          c.lineTo(x, y);
          if (x < F.x || x > F.x + F.w || y < F.y || y > F.y + F.h) break;
        }
      }
    }
    c.strokeStyle = 'rgba(25,12,16,.8)'; c.lineWidth = .95; c.stroke();
    c.strokeStyle = '#ff927c'; c.lineWidth = .48; c.stroke();
    c.restore();
  }

  function chainIsogonSegments(segments) {
    if (!segments.length) return [];
    const key = p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`, byPoint = new Map();
    segments.forEach((seg, idx) => seg.forEach(p => {
      const k = key(p); if (!byPoint.has(k)) byPoint.set(k, []); byPoint.get(k).push(idx);
    }));
    const used = new Set(), chains = [];
    for (let start = 0; start < segments.length; start++) {
      if (used.has(start)) continue;
      used.add(start);
      const chain = [segments[start][0], segments[start][1]];
      const extend = (atEnd) => {
        while (true) {
          const tip = atEnd ? chain[chain.length - 1] : chain[0], adj = byPoint.get(key(tip)) || [];
          const next = adj.find(i => !used.has(i)); if (next == null) break;
          used.add(next);
          const s = segments[next];
          if (key(s[0]) === key(tip)) { if (atEnd) chain.push(s[1]); else chain.unshift(s[1]); }
          else { if (atEnd) chain.push(s[0]); else chain.unshift(s[0]); }
        }
      };
      extend(true); extend(false); chains.push(chain);
    }
    return chains;
  }
  function drawMagneticIsogons(c, F, st, stateRef) {
    if (!stateRef.show.mag) return;
    const cols = 22, rows = 18, xs = [], ys = [], vals = [];
    for (let i = 0; i <= cols; i++) xs.push(F.x + F.w * i / cols);
    for (let j = 0; j <= rows; j++) ys.push(F.y + F.h * j / rows);
    let min = Infinity, max = -Infinity;
    for (let j = 0; j <= rows; j++) {
      const row = [];
      for (let i = 0; i <= cols; i++) {
        const geo = pageToGeo(xs[i], ys[j]);
        if (!geo.surface) { row.push(NaN); continue; }
        const d = wmmDeclination(geo.lat, geo.lon, 0, GEO_YEAR);
        row.push(d); if (d < min) min = d; if (d > max) max = d;
      }
      vals.push(row);
    }
    const span = max - min;
    if (!Number.isFinite(span)) return;
    const levelStep = Math.max(.00001, niceGeoStep(span, 6));
    const col = '#ffd07a', halo = 'rgba(8,16,22,.66)';
    c.save();
    roundRectPath(c, F.x, F.y, F.w, F.h, st.mapRadius); c.clip();
    const labelSpots = [];
    for (let level = Math.ceil((min - 1e-9) / levelStep) * levelStep; level <= max + 1e-9; level += levelStep) {
      const segs = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const a = vals[j][i], b = vals[j][i + 1], cc = vals[j + 1][i + 1], d = vals[j + 1][i];
        if (![a, b, cc, d].every(Number.isFinite)) continue;
        const pts = [];
        if ((a < level) !== (b < level)) pts.push([xs[i] + (level - a) / (b - a) * (xs[i + 1] - xs[i]), ys[j]]);
        if ((b < level) !== (cc < level)) pts.push([xs[i + 1], ys[j] + (level - b) / (cc - b) * (ys[j + 1] - ys[j])]);
        if ((cc < level) !== (d < level)) pts.push([xs[i + 1] - (level - cc) / (d - cc) * (xs[i + 1] - xs[i]), ys[j + 1]]);
        if ((d < level) !== (a < level)) pts.push([xs[i], ys[j + 1] - (level - d) / (a - d) * (ys[j + 1] - ys[j])]);
        if (pts.length === 2) segs.push([pts[0], pts[1]]);
        else if (pts.length === 4) { segs.push([pts[0], pts[1]]); segs.push([pts[2], pts[3]]); }
      }
      const chains = chainIsogonSegments(segs);
      const drawChains = () => {
        c.beginPath();
        for (const ch of chains) { c.moveTo(ch[0][0], ch[0][1]); for (let k = 1; k < ch.length; k++) c.lineTo(ch[k][0], ch[k][1]); }
      };
      c.lineCap = 'round'; c.setLineDash([]);
      drawChains(); c.strokeStyle = halo; c.lineWidth = .86; c.stroke();
      c.setLineDash([1.9, 1.05]);
      drawChains(); c.strokeStyle = col; c.lineWidth = .38; c.stroke();
      // Одна подпись на изогону — в самой длинной ветви, подальше от краёв.
      const best = chains.slice().sort((a, b) => b.length - a.length)[0];
      if (best && best.length > 5) {
        for (const t of [.28, .5, .72, .15, .85]) {
          const p = best[Math.floor(t * (best.length - 1))];
          if (p[0] < F.x + 16 || p[0] > F.x + F.w - 16 || p[1] < F.y + 14 || p[1] > F.y + F.h - 14) continue;
          if (labelSpots.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 26)) continue;
          labelSpots.push(p);
          const txt = `${level >= 0 ? '+' : '−'}${Math.abs(level).toFixed(Math.max(1, Math.ceil(-Math.log10(levelStep)))).replace('.', ',')}°`;
          c.setLineDash([]); c.textAlign = 'left'; c.textBaseline = 'middle'; c.lineJoin = 'round';
          c.font = fontStr(700, Math.max(2.1, (stateRef.coordFont || 3.2) * 1.02), MONO);
          c.lineWidth = 1.1; c.strokeStyle = halo; c.strokeText(txt, p[0] + 1.3, p[1] - 1.3);
          c.fillStyle = col; c.fillText(txt, p[0] + 1.3, p[1] - 1.3);
          break;
        }
      }
    }
    c.restore();
  }

  function drawCoordLabels(c, F, st) {
    const ctxR = renderCtx; if (!ctxR || !ctxR.topoAvailable) return null;
    const fs = clamp(Number(state.coordFont) || 3.2, 1.2, 5);
    const mono = st.frameKind === 'engineering';
    const family = state.coordFontFamily !== 'auto' ? fontChoice(state.coordFontFamily, mono ? MONO : SANS) : SANS;
    const weight = Number(state.coordWeight) || 600, place = state.coordPlace === 'frame' ? 'frame' : 'inside';
    const offX = clamp(Number(state.coordOffsetX) || 0, -40, 40), offY = clamp(Number(state.coordOffsetY) || 0, -40, 40);
    const gcfg = state.grid, fmt = gcfg.format, gmode = gcfg.mode;
    let grid = gmode === 'geo' ? computeGeoGrid(Number(gcfg.stepLon) || 0, Number(gcfg.stepLat) || 0) : computeProjectedGrid(gmode, gcfg.stepMeters);
    if (gmode === 'geo') {
      const autoLon = gcfg.stepLon && !grid.meridians.length;
      const autoLat = gcfg.stepLat && !grid.parallels.length;
      if (autoLon || autoLat) {
        grid = computeGeoGrid(autoLon ? 0 : gcfg.stepLon, autoLat ? 0 : gcfg.stepLat);
        renderCtx.gridHint = `Автошаг для этого вида (долгота × широта): ${+grid.lonStep.toPrecision(6)}° × ${+grid.latStep.toPrecision(6)}°.`;
      }
    } else if (grid.step && grid.step !== gcfg.stepMeters * 1000) {
      renderCtx.gridHint = `Шаг для этого вида: ${grid.step / 1000} км.`;
    }
    const labelFor = (line, axis) => line.label != null ? line.label : formatGeoCoord(axis === 'lon' ? normLon(line.value) : line.value, fmt, axis);
    const page = pageDims();
    const gridLines = [], labels = [];
    c.save(); c.font = fontStr(weight, fs, family); c.textBaseline = 'middle'; c.lineJoin = 'round';
    if (state.show.coordGrid) {
      const alpha = gcfg.opacity / 100, gcol = hexToRgba(gcfg.lineColor, alpha);
      const strokeGrid = () => {
        if (gcfg.outline) {
          c.strokeStyle = hexToRgba('#06141e', alpha * .79); c.lineWidth = gcfg.lineWidth + .4; c.stroke();
        }
        c.strokeStyle = gcol; c.lineWidth = gcfg.lineWidth; c.stroke();
      };
      c.save(); roundRectPath(c, F.x, F.y, F.w, F.h, st.mapRadius); c.clip();
      if (gcfg.style !== 'cross') {
        c.setLineDash(gcfg.style === 'dashed' ? [1.6, 1.1] : []);
        for (const line of [...grid.meridians, ...grid.parallels]) { c.beginPath(); line.points.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); strokeGrid(); }
        c.setLineDash([]);
      } else {
        for (const m of grid.meridians) for (const p of grid.parallels) {
          let pt;
          if (gmode === 'geo') pt = geoToPage(m.value, p.value);
          else if (gmode === 'rect') pt = mercToPage(m.value, p.value);
          else { const g = tmInverse(m.value, p.value, grid.zone, grid.sys); pt = geoToPage(g.lon, g.lat); }
          if (!Number.isFinite(pt.x) || pt.x < F.x || pt.x > F.x + F.w || pt.y < F.y || pt.y > F.y + F.h) continue;
          c.beginPath(); c.moveTo(pt.x - 1.15, pt.y); c.lineTo(pt.x + 1.15, pt.y); c.moveTo(pt.x, pt.y - 1.15); c.lineTo(pt.x, pt.y + 1.15); strokeGrid();
        }
      }
      c.restore();
    }
    const put = (text, x, y, align, angle = 0) => {
      const outside = x < F.x || x > F.x + F.w || y < F.y || y > F.y + F.h;
      c.save(); if (angle) { c.translate(x, y); c.rotate(angle * Math.PI / 180); } else c.translate(x, y);
      c.textAlign = align; c.lineWidth = Math.max(.55, fs * .34); c.lineJoin = 'round';
      c.strokeStyle = outside ? hexToRgba(effectivePaper(), .9) : 'rgba(8,18,24,.72)';
      if (gcfg.customText) {
        c.strokeStyle = gcfg.haloColor;
        if (gcfg.haloWidth > 0) { c.lineWidth = gcfg.haloWidth * 2; c.strokeText(text, 0, 0); }
        c.fillStyle = gcfg.textColor;
      } else {
        c.strokeText(text, 0, 0); c.fillStyle = outside ? st.ink : '#ffffff';
      } c.fillText(text, 0, 0); c.restore();
      labels.push(text);
    };
    const lonPad = fs * 4.6, latPad = fs * 3.0, lonLabels = [], latLabels = [];
    const allSides = state.frame.labels === 'all' || gcfg.labels === 'all';
    const rotation = clamp(Number(gcfg.rotation) || 0, -90, 90);
    const lonAngle = Math.abs(rotation) > 45 ? 0 : rotation;
    const labelPlace = (txt, edgeX, edgeY, axis, side, angle) => {
      const tw = c.measureText(txt).width, th = fs * 1.08, r = angle * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
      const align = axis === 'lon' ? 'center' : (place === 'frame' ? (side === 'left' ? 'right' : 'left') : (side === 'left' ? 'left' : 'right'));
      const lx0 = align === 'center' ? -tw / 2 : align === 'right' ? -tw : 0, lx1 = align === 'center' ? tw / 2 : align === 'right' ? 0 : tw;
      const ly0 = -th / 2, ly1 = th / 2;
      const corners = [[lx0, ly0], [lx1, ly0], [lx1, ly1], [lx0, ly1]].map(([x, y]) => ({ x: x * cos - y * sin, y: x * sin + y * cos }));
      const minX = Math.min(...corners.map(p => p.x)), maxX = Math.max(...corners.map(p => p.x));
      const minY = Math.min(...corners.map(p => p.y)), maxY = Math.max(...corners.map(p => p.y));
      const outward = state.show.frame && place === 'frame' ? Math.max(0, -frameInset(state.frame.inset)) : 0;
      const gap = 1.8 + outward; let ax, ay;
      if (axis === 'lon') {
        ax = edgeX - (minX + maxX) / 2;
        if (place === 'frame') ay = side === 'top' ? F.y - gap - maxY : F.y + F.h + gap - minY; else ay = side === 'top' ? F.y + gap - minY : F.y + F.h - gap - maxY;
      } else {
        ay = edgeY - (minY + maxY) / 2;
        if (place === 'frame') ax = side === 'left' ? F.x - gap - maxX : F.x + F.w + gap - minX; else ax = side === 'left' ? F.x + gap - minX : F.x + F.w - gap - maxX;
      }
      ax += offX; ay += offY;
      const loX = 1.5 - minX, hiX = page.w - 1.5 - maxX, loY = 1.5 - minY, hiY = page.h - 1.5 - maxY;
      ax = hiX >= loX ? clamp(ax, loX, hiX) : (loX + hiX) / 2; ay = hiY >= loY ? clamp(ay, loY, hiY) : (loY + hiY) / 2;
      return { x: ax, y: ay, align };
    };
    const addLonLabel = (line, pt, isTop) => {
      if (!pt || pt.x < F.x + lonPad || pt.x > F.x + F.w - lonPad) return;
      const txt = labelFor(line, 'lon'), pos = labelPlace(txt, pt.x, pt.y, 'lon', isTop ? 'top' : 'bottom', lonAngle);
      lonLabels.push([txt, pos.x, pos.y, pos.align, lonAngle]);
    };
    const addLatLabel = (line, edge, isLeft) => {
      if (!edge || edge.y < F.y + latPad || edge.y > F.y + F.h - latPad) return;
      const txt = labelFor(line, 'lat'), pos = labelPlace(txt, edge.x, edge.y, 'lat', isLeft ? 'left' : 'right', rotation);
      latLabels.push([txt, pos.x, pos.y, pos.align, rotation]);
    };
    // A globe can fit entirely inside the frame. Label the visible arc itself.
    const arcLabel = (line, axis, list) => {
      const pts = line.points.filter(p => p.x > F.x + lonPad && p.x < F.x + F.w - lonPad &&
        p.y > F.y + latPad && p.y < F.y + F.h - latPad);
      if (pts.length < 3) return;
      const p = pts[Math.floor(pts.length * .25)];
      if ([...lonLabels, ...latLabels].some(([, x, y]) => Math.abs(x - p.x) < fs * 6 && Math.abs(y - p.y) < fs * 2)) return;
      list.push([labelFor(line, axis), p.x, p.y, 'center', axis === 'lon' ? lonAngle : rotation]);
    };
    for (const m of grid.meridians) {
      if (!m.edges.top.length && !m.edges.bottom.length) arcLabel(m, 'lon', lonLabels);
      if (m.edges.top[0]) addLonLabel(m, m.edges.top[0], true); else if (!allSides && m.edges.bottom[0]) addLonLabel(m, m.edges.bottom[0], false);
      if (allSides && m.edges.bottom[0]) addLonLabel(m, m.edges.bottom[0], false);
    }
    for (const p of grid.parallels) {
      if (!p.edges.left.length && !p.edges.right.length) arcLabel(p, 'lat', latLabels);
      if (p.edges.left[0]) addLatLabel(p, p.edges.left[0], true); else if (!allSides && p.edges.right[0]) addLatLabel(p, p.edges.right[0], false);
      if (allSides && p.edges.right[0]) addLatLabel(p, p.edges.right[0], false);
    }
    for (const [txt, x, y, align, angle] of lonLabels) put(txt, x, y, align, angle);
    for (const [txt, x, y, align, angle] of latLabels) put(txt, x, y, align, angle);
    c.restore();
    renderCtx.labels = [...new Set(labels)];
    return grid;
  }

  // ---------- elevation / topo model ----------
  function sampleElevations(snap, crop) {
    try {
      if (typeof GeoScene === 'undefined' || !GeoScene || typeof GeoScene.elevation !== 'function') return [];
      if (!snap || !crop || !snap.center || !Number.isFinite(snap.zoom)) return [];
      const values = [], F = renderCtx.F;
      for (const fy of [.12, .38, .64, .9]) for (const fx of [.12, .5, .88]) {
        if (values.length >= 12) break;
        try {
          const { lon: lng, lat, surface } = pageToGeo(F.x + fx * F.w, F.y + fy * F.h);
          if (!surface) continue;
          if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
          const h = GeoScene.elevation([normLon(lng), clamp(lat, -85, 85)]);
          if (typeof h === 'number' && Number.isFinite(h) && h > -500 && h < 9000) values.push(h);
        } catch {}
      }
      return values;
    } catch { return []; }
  }
  function buildElevationModel(samples) {
    let min = 0, max = 3000, ticks = [0, 1000, 2000, 3000];
    if (Array.isArray(samples) && samples.length >= 3) {
      const lo = Math.min(...samples), hi = Math.max(...samples);
      if (hi - lo >= 50) {
        const step = (hi - lo) > 4000 ? 500 : (hi - lo) > 1000 ? 200 : 100;
        min = Math.max(0, Math.floor(lo / step) * step); max = Math.ceil(hi / step) * step; if (max <= min) max = min + step;
        ticks = Array.from({ length: 4 }, (_, i) => min + Math.round((max - min) * i / 3 / 10) * 10);
        ticks[0] = min; ticks[3] = max; ticks = ticks.filter((v, i, a) => i === 0 || v > a[i - 1]);
      }
    }
    return { title: 'Высоты', unit: 'м', ramp: ELEV_RAMP.slice(), min, max, ticks, gridLabel: 'Координатная сетка' };
  }
  function topoModel(snap) {
    if (!snap || snap.camera !== 'top' || snap.reliefActive) return null;
    const elevation = buildElevationModel(sampleElevations(snap, renderCtx?.crop));
    return { grid: true, title: elevation.title, gridLabel: elevation.gridLabel, elevation };
  }
  const fmtElev = v => { const r = Math.round(v); return (r < 0 ? '−' : '') + String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); };

  // ---------- legend model + rendering ----------
  function sectionLabel(sec) { return sec.caption || sec.label || sec.id; }
  function legendFor(baseSections, topo) {
    const all = (Array.isArray(baseSections) ? baseSections : []).map(s => ({ ...s }));
    if (renderCtx.labels.length) all.push({ kind: 'row', id: 'topo:grid', color: '#6b8f71', label: 'Координатная сетка' });
    if (renderCtx.topoAvailable && state.show.meridians) all.push({ kind: 'row', id: 'topo:meridians', color: '#ff927c', label: 'Магнитные меридианы' });
    if (renderCtx.topoAvailable && state.show.mag) all.push({ kind: 'row', id: 'topo:mag', color: '#ffd07a', label: 'Изогоны WMM2025' });
    if (topo) {
      const el = topo.elevation, n = Math.max(1, el.ticks.length - 1);
      all.push({ kind: 'scale', id: 'topo:elevation', caption: el.title + ', ' + el.unit, stops: el.ramp.map((c, i) => [i / Math.max(1, el.ramp.length - 1), c]), ticks: el.ticks.map((v, i) => ({ at: i / n, label: fmtElev(v) })) });
    }
    const byId = new Map(all.map(s => [s.id, s]));
    const ordered = [];
    for (const id of state.legendOrder || []) if (byId.has(id) && !ordered.some(s => s.id === id)) { ordered.push(byId.get(id)); byId.delete(id); }
    all.forEach(s => { if (byId.has(s.id)) { ordered.push(s); byId.delete(s.id); } });
    const hidden = new Set(state.legendHidden || []);
    const visible = ordered.filter(s => !hidden.has(s.id));
    const rows = visible.filter(s => s.kind === 'row' || s.kind === 'symbol').map(s => ({ color: s.color || '#888888', label: s.label || sectionLabel(s) }));
    const entries = visible.map(s => s.id === 'topo:elevation'
      ? { kind: 'elevation', label: topo.elevation.title, elevation: topo.elevation }
      : ({ kind: s.kind === 'row' || s.kind === 'symbol' ? 'swatch' : s.kind, label: sectionLabel(s), color: s.color }));
    return {
      title: 'Легенда', subtitle: '', rows, entries, sections: visible, all: ordered,
      topoActive: !!topo, grid: renderCtx.labels.length > 0, gridLabel: topo ? topo.gridLabel : 'Координатная сетка',
      elevation: topo ? { ...topo.elevation, ramp: [...topo.elevation.ramp], ticks: [...topo.elevation.ticks] } : null,
      labels: renderCtx ? renderCtx.labels.slice() : []
    };
  }
  function legendDimensions(pageWidth, frameHeight, aspect) {
    const initial = clamp(pageWidth * .23,44,62);
    const fitted = initial * Math.min(1,frameHeight * .68 / Math.max(1,initial * aspect));
    const scale = Math.min(state.scales.legend || 1,Math.max(.35,frameHeight * .95 / Math.max(1,fitted * aspect)));
    return {w:fitted * scale,h:fitted * scale * aspect};
  }
  function buildLegendPlan(st, model, showTitle) {
    const c = renderCtx.ctx, L = st.legend, O = objCfg('legend'), bs = clamp((Number(O.fontScale) || 100) / 100, .65, 1.6), ts = clamp((Number(O.titleScale) || 100) / 100, .65, 1.5);
    const dens = O.density === 'compact' ? .82 : O.density === 'spacious' ? 1.24 : 1, unit = (bs * .55 + .45) * dens;
    const artwork=window.LegendEditor?.forMap(model.sections,showTitle);
    if(artwork){
      const W=62,H=W*artwork.height/LegendEditor.width;
      return { W,H,artwork };
    }
    const W = 62, padX = 4.4, padY = 3.4, innerW = W - padX * 2, titleFont = fontChoice(O.font, L.titleFont), bodyFont = fontChoice(O.font, L.bodyFont), tickFont = fontChoice(O.font, L.tickFont);
    const titleH = showTitle ? L.titleS * ts * 1.15 : 0;
    let cy = padY + (showTitle ? titleH + 1.0 : 0);
    const items = [], base = L.bodyS * bs, lineH = base * 1.28;
    for (let i = 0; i < model.sections.length; i++) {
      const s = model.sections[i], prev = model.sections[i - 1];
      if(s.kind==='image'){
        const w=Math.min(innerW,75*s.sheet.w/s.sheet.h),h=w*s.sheet.h/s.sheet.w;
        items.push({...s,y:cy,w,h});cy+=h+1.5;
      } else if (s.kind === 'heading') {
        if (prev) cy += 1.4 * unit;
        c.font = fontStr(700, base * .94, titleFont);
        items.push({ ...s, y: cy, font: fontStr(700, base * .94, titleFont) });
        cy += 4.1 * unit;
      } else if (s.kind === 'subhead') {
        c.font = fontStr(700, base * .86, bodyFont);
        items.push({ ...s, y: cy, font: fontStr(700, base * .86, bodyFont) });
        cy += 3.5 * unit;
      } else if (s.kind === 'row') {
        c.font = fontStr(L.bodyW, base, bodyFont);
        const lines = wrapLines(c, s.label || '', innerW - 7.6, 2);
        const h = Math.max(4.35 * unit, lines.length * lineH + 1.05 * unit);
        items.push({ ...s, y: cy, lines, h, font: fontStr(L.bodyW, base, bodyFont), lineH });
        cy += h;
      } else if (s.kind === 'symbol') {
        c.font = fontStr(L.bodyW, base, bodyFont);
        const lines = wrapLines(c, s.label || '', innerW - 9.2, 2);
        const h = Math.max(4.15 * unit, lines.length * lineH + 1.05 * unit);
        items.push({ ...s, y: cy, lines, h, font: fontStr(L.bodyW, base, bodyFont), lineH });
        cy += h;
      } else if (s.kind === 'scale') {
        const tickH = L.tickS * bs * 1.25;
        const h = (2.9 + .75 + 2.7 + .75) * unit + tickH + 0.8;
        items.push({ ...s, y: cy, h, tickH, font: fontStr(600, base * .96, bodyFont), tickFont: fontStr(500, L.tickS * bs, tickFont) });
        cy += h;
      } else if (s.kind === 'note') {
        const f = fontStr(500, base * .93, bodyFont);
        c.font = f; const lines = wrapLines(c, s.text || '', innerW, 5);
        const h = lines.length * base * 1.3 + 0.7 * unit;
        items.push({ ...s, y: cy, lines, h, font: f, lineH: base * 1.3 });
        cy += h;
      }
    }
    return { W, H: cy + padY, padX, padY, innerW, items, titleH, showTitle, bs, ts, dens, unit, lineH, titleFont, bodyFont, tickFont, base };
  }
  function drawLegend(c, box, plan, st) {
    if (!box || !plan) return;
    if(plan.artwork){
      c.save();
      c.translate(box.x,box.y);
      c.scale(box.w/LegendEditor.width,box.h/plan.artwork.height);
      c.fillStyle='#fff';c.fillRect(0,0,LegendEditor.width,plan.artwork.height);
      LegendEditor.draw(c,plan.artwork.items);
      c.restore();
      return;
    }
    const L = st.legend, O = objCfg('legend'), baseRadius = state.radii.legend != null ? state.radii.legend : L.radius;
    const radius = clamp(Number(baseRadius) || 0, 0, Math.min(box.w, box.h) / 2), k = box.w / plan.W;
    const ink = O.ink || st.ink, accent = O.accentColor || st.accent, accentLine = O.accentColor || L.accentColor || L.border;
    const accentOn = O.accent !== false, fillOn = O.fill !== false, borderOn = O.border !== false, unit = plan.unit;
    c.save(); roundRectPath(c, box.x, box.y, box.w, box.h, radius); if (fillOn) { c.fillStyle = L.bg; c.fill(); } c.clip();
    c.translate(box.x, box.y); c.scale(k, k);
    if (accentOn && L.accent === 'top') { c.fillStyle = accent; c.fillRect(1.3, 1.15, plan.W - 2.6, L.accentW); }
    else if (accentOn && L.accent === 'bar') { c.fillStyle = accent; c.fillRect(1.3, 1.5, L.accentW, plan.H - 3.0); }
    c.textBaseline = 'top'; c.textAlign = 'left';
    if (plan.showTitle) {
      c.font = fontStr(L.titleW, L.titleS * plan.ts, plan.titleFont); c.fillStyle = ink;
      c.fillText(fitText(c, L.titleUpper ? 'ЛЕГЕНДА' : 'Легенда', plan.W - 2 * plan.padX), plan.padX, plan.padY);
      if (accentOn && L.accent === 'double') {
        c.strokeStyle = accentLine; c.lineWidth = .28; c.beginPath(); c.moveTo(plan.padX, plan.padY + plan.titleH + .55); c.lineTo(plan.W - plan.padX, plan.padY + plan.titleH + .55); c.stroke();
      }
    }
    for (const item of plan.items) {
      if(item.kind==='image'){
        const image=LegendEditor.imageFor(item.sheet.src);
        if(image.complete&&image.naturalWidth)c.drawImage(image,plan.padX,item.y,item.w,item.h);
      } else if (item.kind === 'heading') {
        c.font = item.font; c.fillStyle = ink; c.textBaseline = 'top'; c.textAlign = 'left';
        c.fillText(fitText(c, item.label || '', plan.innerW), plan.padX, item.y + .4 * unit);
      } else if (item.kind === 'subhead') {
        c.font = item.font; c.fillStyle = hexToRgba(ink, .76); c.textBaseline = 'top'; c.textAlign = 'left';
        c.fillText(fitText(c, item.label || '', plan.innerW), plan.padX, item.y + .3 * unit);
      } else if (item.kind === 'row') {
        const sx = plan.padX, sy = item.y + .55 * unit, sw = 5.4, sh = 3.35;
        c.fillStyle = item.color || accent; roundRectPath(c, sx, sy, sw, sh, .45); c.fill();
        c.strokeStyle = hexToRgba(ink, .26); c.lineWidth = .16; roundRectPath(c, sx, sy, sw, sh, .45); c.stroke();
        c.font = item.font; c.fillStyle = ink; c.textBaseline = 'top'; c.textAlign = 'left';
        let ty = item.y + .35 * unit;
        for (const line of item.lines) { c.fillText(line, sx + sw + 2.2, ty); ty += item.lineH; }
      } else if (item.kind === 'symbol') {
        const cy2 = item.y + .55 * unit + 1.65, lx = plan.padX, ex = plan.padX + 6.4;
        if (item.shape === 'fill') {
          c.fillStyle = item.color; roundRectPath(c, lx + .2, cy2 - 1.6, 5.8, 3.2, .45); c.fill();
          c.strokeStyle = hexToRgba(ink, .22); c.lineWidth = .16; roundRectPath(c, lx + .2, cy2 - 1.6, 5.8, 3.2, .45); c.stroke();
        } else if(item.shape==='star'){
          const radius=clamp(item.size*.23,1.1,3);
          c.beginPath();for(let i=0;i<10;i++){const a=i*Math.PI/5-Math.PI/2,r=i%2?radius*.45:radius;c.lineTo(lx+3+r*Math.cos(a),cy2+r*Math.sin(a))}
          c.closePath();c.fillStyle=item.color;c.fill();
        } else if (item.shape === 'dot') {
          const rr = clamp((item.size || 6) * .26, 1.1, 3.1);
          c.fillStyle = item.ring || hexToRgba(ink, .5); c.beginPath(); c.arc(lx + 3.0, cy2, rr + .7, 0, Math.PI * 2); c.fill();
          c.fillStyle = item.color; c.beginPath(); c.arc(lx + 3.0, cy2, rr, 0, Math.PI * 2); c.fill();
        } else if (item.shape === 'text') {
          c.font = fontStr(700, plan.base * 1.05, plan.bodyFont); c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Aa', lx + 3, cy2 + .1);
          c.textAlign = 'left'; c.textBaseline = 'top';
        } else {
          c.strokeStyle = item.color; c.lineWidth = clamp((item.width || 1.2) * .65, .45, 2.2); c.lineCap = 'round';
          if (item.shape === 'dash') { c.setLineDash([1.4, 1.0]); c.beginPath(); c.moveTo(lx, cy2); c.lineTo(ex, cy2); c.stroke(); c.setLineDash([]); }
          else { c.beginPath(); c.moveTo(lx, cy2); c.lineTo(ex, cy2); c.stroke(); }
          c.lineCap = 'butt';
        }
        c.font = item.font; c.fillStyle = ink; c.textBaseline = 'top'; c.textAlign = 'left';
        let ty = item.y + .35 * unit;
        for (const line of item.lines) { c.fillText(line, plan.padX + 8.6, ty); ty += item.lineH; }
      } else if (item.kind === 'scale') {
        c.font = item.font; c.fillStyle = ink; c.textBaseline = 'top'; c.textAlign = 'left';
        c.fillText(fitText(c, item.caption || '', plan.innerW), plan.padX, item.y + .1 * unit);
        const by = item.y + (2.9 + .55) * unit, bh = 2.7 * unit;
        if (item.steps && item.colors && item.colors.length) {
          const sw = plan.innerW / item.colors.length;
          for (let i = 0; i < item.colors.length; i++) { c.fillStyle = item.colors[i]; c.fillRect(plan.padX + i * sw, by, sw + .02, bh); }
        } else {
          gradientBar(c, plan.padX, by, plan.innerW, bh, item.stops, .75);
        }
        c.strokeStyle = hexToRgba(ink, .28); c.lineWidth = .18; roundRectPath(c, plan.padX, by, plan.innerW, bh, .75); c.stroke();
        c.font = item.tickFont; c.fillStyle = hexToRgba(ink, .82); c.strokeStyle = hexToRgba(ink, .48); c.lineWidth = .18;
        const seenTickX = [];
        for (const tick of item.ticks || []) {
          const at = clamp(tick.at, 0, 1), tx = plan.padX + plan.innerW * at;
          if (seenTickX.some(v => Math.abs(v - tx) < 5.5) && at > .02 && at < .98) continue;
          seenTickX.push(tx);
          c.beginPath(); c.moveTo(tx, by + bh); c.lineTo(tx, by + bh + .85); c.stroke();
          c.textAlign = at < .03 ? 'left' : at > .97 ? 'right' : 'center'; c.textBaseline = 'top';
          c.fillText(tick.label, tx, by + bh + 1.15);
        }
        c.textAlign = 'left'; c.textBaseline = 'top';
      } else if (item.kind === 'note') {
        c.font = item.font; c.fillStyle = hexToRgba(ink, .86); c.textAlign = 'left'; c.textBaseline = 'top';
        let ty = item.y + .15 * unit;
        for (const line of item.lines) { c.fillText(line, plan.padX, ty); ty += item.lineH; }
      }
    }
    c.restore();
    if (accentOn && L.accent === 'double' && borderOn) {
      c.save(); c.strokeStyle = hexToRgba(accentLine, .7); c.lineWidth = .16;
      roundRectPath(c, box.x + 1.05, box.y + 1.05, Math.max(0, box.w - 2.1), Math.max(0, box.h - 2.1), Math.max(0, radius - 1.0)); c.stroke(); c.restore();
    }
    if (borderOn) { c.save(); c.strokeStyle = L.border; c.lineWidth = L.bw; roundRectPath(c, box.x, box.y, box.w, box.h, radius); c.stroke(); c.restore(); }
  }
  // ---------- mandatory full-width attribution footer ----------
  function layoutAttribution(c, F, text, st = STYLES.clean) {
    if (!text) return null;
    const family = st.legend.bodyFont || SANS, padX = 3.2, padY = 2, w = F.w;
    let size = 1.85, lines, lineH, h;
    do {
      c.font = fontStr(500, size, family); lines = wrapLines(c, text, w - padX * 2); lineH = size * 1.3; h = lines.length * lineH + padY * 2;
      if (h < F.h * .26) break; size *= .9;
    } while (size > .1);
    return { lines, w, h, x: F.x, y: F.y + F.h - h, padX, padY, lineH, size, family };
  }
  function drawAttribution(c, A) {
    c.save();
    c.font = fontStr(500, A.size, A.family);
    c.textAlign = 'left'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.lineWidth = A.size * .4; c.strokeStyle = 'rgba(0,0,0,.84)'; c.fillStyle = '#fff';
    let y = A.y + A.padY + A.lineH / 2;
    for (const line of A.lines) {
      c.strokeText(line, A.x + A.padX, y);
      c.fillText(line, A.x + A.padX, y);
      y += A.lineH;
    }
    c.restore();
  }

  // ---------- paper decor, base frame, coordinate frame ----------
  function drawPaperDecor(c, W, H, st, paper) {
    c.save();
    const kind = st.frameKind;
    if (kind === 'atlas') {
      const g = c.createRadialGradient(W * .5, H * .44, Math.min(W, H) * .12, W * .5, H * .5, Math.max(W, H) * .72);
      g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(.65, 'rgba(255,255,255,.05)'); g.addColorStop(1, 'rgba(108,84,44,.12)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    } else if (kind === 'swiss') {
      c.strokeStyle = 'rgba(159,120,86,.25)'; c.lineWidth = .28;
      for (let k = 0; k < 4; k++) {
        c.beginPath(); c.ellipse(W * .06, H * .94, 22 + k * 7, 14 + k * 5, -.35, Math.PI, Math.PI * 1.72); c.stroke();
        c.beginPath(); c.ellipse(W * .94, H * .06, 20 + k * 6, 13 + k * 4, -.35, Math.PI * .02, Math.PI * .72); c.stroke();
      }
    } else if (kind === 'marine') {
      const g = c.createRadialGradient(W * .5, H * .45, Math.min(W, H) * .15, W * .5, H * .5, Math.max(W, H) * .75);
      g.addColorStop(0, 'rgba(255,255,255,.3)'); g.addColorStop(1, 'rgba(54,129,173,.13)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(97,186,219,.26)'; c.lineWidth = .26;
      for (let k = 0; k < 3; k++) {
        c.beginPath(); for (let x = 0; x <= W; x += 4) { const y = 4 + k * 2.2 + Math.sin(x * .055 + k * 1.4) * 1.6; if (!x) c.moveTo(x, y); else c.lineTo(x, y); } c.stroke();
      }
    } else if (kind === 'science') {
      const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, 'rgba(22,126,135,.07)'); g.addColorStop(.55, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(221,113,58,.06)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    } else if (kind === 'engraving') {
      let seed = 137; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      c.strokeStyle = 'rgba(72,51,34,.045)'; c.lineWidth = .16;
      for (let i = 0; i < 120; i++) { const x = rnd() * W, y = rnd() * H, len = 1.5 + rnd() * 5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + len, y + (rnd() - .5) * .8); c.stroke(); }
      const g = c.createRadialGradient(W * .5, H * .45, Math.min(W, H) * .16, W * .5, H * .5, Math.max(W, H) * .72);
      g.addColorStop(0, 'rgba(255,246,218,.08)'); g.addColorStop(.7, 'rgba(92,64,32,.04)'); g.addColorStop(1, 'rgba(66,42,18,.28)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      const m = Math.min(W, H) * .035, o = m * .55;
      c.strokeStyle = 'rgba(72,51,34,.55)'; c.lineWidth = .28;
      for (const [x, y, sx, sy] of [[o, o, 1, 1], [W - o, o, -1, 1], [o, H - o, 1, -1], [W - o, H - o, -1, -1]]) {
        c.beginPath(); c.moveTo(x + sx * 2.2, y + sy * 8); c.lineTo(x + sx * 2.2, y + sy * 2.2); c.lineTo(x + sx * 8, y + sy * 2.2); c.stroke();
        c.beginPath(); c.arc(x + sx * 5.6, y + sy * 5.6, .8, 0, Math.PI * 2); c.stroke();
      }
    } else if (kind === 'dark') {
      const g = c.createRadialGradient(W * .5, H * .4, Math.min(W, H) * .08, W * .5, H * .5, Math.max(W, H) * .76);
      g.addColorStop(0, 'rgba(255,255,255,.07)'); g.addColorStop(.62, 'rgba(0,0,0,.04)'); g.addColorStop(1, 'rgba(0,0,0,.38)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(255,255,255,.032)'; c.lineWidth = .18;
      for (let x = -H; x < W + H; x += 8) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + H * 1.1, H); c.stroke(); }
    } else if (kind === 'poster') {
      c.fillStyle = st.accent; c.beginPath(); c.arc(W + 8, -8, Math.min(W, H) * .36, 0, Math.PI * 2); c.fill();
      c.fillStyle = st.accent2; c.beginPath(); c.arc(-10, H + 10, Math.min(W, H) * .28, 0, Math.PI * 2); c.fill();
    } else {
      const g = c.createRadialGradient(W * .5, H * .42, Math.min(W, H) * .15, W * .5, H * .5, Math.max(W, H) * .72);
      g.addColorStop(0, st.dark ? 'rgba(255,255,255,.05)' : 'rgba(255,255,255,.18)'); g.addColorStop(1, st.dark ? 'rgba(0,0,0,.22)' : 'rgba(70,52,20,.06)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
    c.restore();
  }
  function drawFrame(c, st, F, W, H) {
    const ink = st.ink, accent = st.accent;
    c.save(); c.lineJoin = 'miter'; c.lineCap = 'butt';
    const rect = (x, y, w, h, color, lw, dash) => { c.strokeStyle = color; c.lineWidth = lw; if (dash) c.setLineDash(dash); else c.setLineDash([]); c.strokeRect(x, y, w, h); c.setLineDash([]); };
    const ticks = (inset, step, len, color, lw) => {
      c.strokeStyle = color; c.lineWidth = lw; c.beginPath();
      for (let x = F.x + step; x < F.x + F.w - 1; x += step) { c.moveTo(x, F.y + inset); c.lineTo(x, F.y + inset + len); c.moveTo(x, F.y + F.h - inset); c.lineTo(x, F.y + F.h - inset - len); }
      for (let y = F.y + step; y < F.y + F.h - 1; y += step) { c.moveTo(F.x + inset, y); c.lineTo(F.x + inset + len, y); c.moveTo(F.x + F.w - inset, y); c.lineTo(F.x + F.w - inset - len, y); }
      c.stroke();
    };
    if (st.frameKind === 'atlas') {
      rect(F.x, F.y, F.w, F.h, ink, .5); c.strokeStyle = ink; c.lineWidth = .22; c.strokeRect(F.x + 1.65, F.y + 1.65, F.w - 3.3, F.h - 3.3);
      ticks(.35, 18, 1.25, ink, .18);
      for (const [x, y] of [[F.x, F.y], [F.x + F.w, F.y], [F.x, F.y + F.h], [F.x + F.w, F.y + F.h]]) { c.fillStyle = ink; c.fillRect(x - .65, y - .65, 1.3, 1.3); }
    } else if (st.frameKind === 'swiss') {
      rect(F.x, F.y, F.w, F.h, hexToRgba(ink, .8), .32); c.strokeStyle = st.accent; c.lineWidth = .22; c.beginPath();
      for (let x = F.x + 27; x < F.x + F.w - 1; x += 27) { c.moveTo(x, F.y); c.lineTo(x, F.y + 1); }
      for (let y = F.y + 27; y < F.y + F.h - 1; y += 27) { c.moveTo(F.x, y); c.lineTo(F.x + 1, y); }
      c.stroke();
    } else if (st.frameKind === 'marine') {
      rect(F.x, F.y, F.w, F.h, accent, .46); c.strokeStyle = accent; c.lineWidth = .22; c.strokeRect(F.x + 1.5, F.y + 1.5, F.w - 3, F.h - 3);
      ticks(.35, 15, 1.15, accent, .2);
      for (const [x, y] of [[F.x, F.y], [F.x + F.w, F.y], [F.x, F.y + F.h], [F.x + F.w, F.y + F.h]]) { c.fillStyle = accent; c.fillRect(x - .6, y - .6, 1.2, 1.2); }
    } else if (st.frameKind === 'engineering') {
      rect(F.x, F.y, F.w, F.h, ink, .7); c.strokeStyle = ink; c.lineWidth = .2; c.strokeRect(F.x + 1.15, F.y + 1.15, F.w - 2.3, F.h - 2.3);
      ticks(1.15, 14, 1.25, ink, .18); c.strokeStyle = ink; c.lineWidth = .22; c.beginPath();
      for (const [cx, cy, sx, sy] of [[F.x, F.y, 1, 1], [F.x + F.w, F.y, -1, 1], [F.x, F.y + F.h, 1, -1], [F.x + F.w, F.y + F.h, -1, -1]]) { c.moveTo(cx + sx * 2.7, cy + sy * 4.2); c.lineTo(cx + sx * 2.7, cy + sy * 2.7); c.lineTo(cx + sx * 4.2, cy + sy * 2.7); }
      c.stroke();
    } else if (st.frameKind === 'science') {
      rect(F.x, F.y, F.w, F.h, hexToRgba(ink, .6), .32); c.strokeStyle = accent; c.lineWidth = .7; c.lineCap = 'square'; c.beginPath();
      const L = 6.5;
      for (const [x, y, sx, sy] of [[F.x, F.y, 1, 1], [F.x + F.w, F.y, -1, 1], [F.x, F.y + F.h, 1, -1], [F.x + F.w, F.y + F.h, -1, -1]]) { c.moveTo(x + sx * L, y); c.lineTo(x, y); c.lineTo(x, y + sy * L); }
      c.stroke();
    } else if (st.frameKind === 'engraving') {
      rect(F.x, F.y, F.w, F.h, ink, .55); c.strokeStyle = ink; c.lineWidth = .22; c.strokeRect(F.x + 1.8, F.y + 1.8, F.w - 3.6, F.h - 3.6);
      c.setLineDash([1.6, 1.1]); c.lineWidth = .14; c.strokeStyle = hexToRgba(ink, .65); c.strokeRect(F.x + 2.4, F.y + 2.4, F.w - 4.8, F.h - 4.8); c.setLineDash([]);
      for (const [x, y] of [[F.x + 1.8, F.y + 1.8], [F.x + F.w - 1.8, F.y + 1.8], [F.x + 1.8, F.y + F.h - 1.8], [F.x + F.w - 1.8, F.y + F.h - 1.8]]) { c.fillStyle = ink; c.fillRect(x - .65, y - .65, 1.3, 1.3); }
    } else if (st.frameKind === 'dark') {
      rect(F.x, F.y, F.w, F.h, ink, .38); c.strokeStyle = hexToRgba(ink, .5); c.lineWidth = .18; c.strokeRect(F.x + 1.6, F.y + 1.6, F.w - 3.2, F.h - 3.2);
      c.strokeStyle = accent; c.lineWidth = .9; c.lineCap = 'square'; c.beginPath(); const L = 7;
      for (const [x, y, sx, sy] of [[F.x + 2.6, F.y + 2.6, 1, 1], [F.x + F.w - 2.6, F.y + 2.6, -1, 1], [F.x + 2.6, F.y + F.h - 2.6, 1, -1], [F.x + F.w - 2.6, F.y + F.h - 2.6, -1, -1]]) { c.moveTo(x + sx * L, y); c.lineTo(x, y); c.lineTo(x, y + sy * L); }
      c.stroke();
    } else if (st.frameKind === 'poster') {
      rect(F.x, F.y, F.w, F.h, ink, .85); c.fillStyle = accent; c.fillRect(F.x - 3.2, F.y - 3.2, 7.2, 7.2); c.fillStyle = st.accent2; c.fillRect(F.x + F.w - 4, F.y + F.h - 4, 7.2, 7.2);
    } else {
      rect(F.x, F.y, F.w, F.h, st.frameColor || hexToRgba(ink, .4), .34);
    }
    c.restore();
  }
  function neighborNomenclature(code, dn, de) {
    const parts = String(code || '').split('-'); if (!parts.length) return '';
    const last = parts.length - 1;
    if (de) { const n = Number(parts[last]); if (Number.isFinite(n)) parts[last] = String(Math.max(1, n + de)); }
    if (dn && parts.length >= 3) { const idx = last - 1, n = Number(parts[idx]); if (Number.isFinite(n)) parts[idx] = String(n + dn); }
    return parts.join('-');
  }
  function haloLabel(c, text, x, y, align, fs, st, paper, weight = 600, family = SANS) {
    c.save(); c.font = fontStr(weight, fs, family); c.textAlign = align; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.lineWidth = Math.max(.6, fs * .32); c.strokeStyle = hexToRgba(paper, .88); c.strokeText(text, x, y);
    c.fillStyle = st.ink; c.fillText(text, x, y); c.restore();
  }
  function drawCoordinateFrame(c, st, F, W, H) {
    const cfg = state.frame, paper = effectivePaper();
    const lines = clamp(Math.round(Number(cfg.lines) || 1), 1, 3), inset = frameInset(cfg.inset);
    const gap = clamp(Number(cfg.gap) || 1.5, .8, 8), lw = clamp(Number(cfg.width) || .5, .2, 4);
    const color = cfg.color || st.ink, inner = { x: F.x + inset, y: F.y + inset, w: F.w - inset * 2, h: F.h - inset * 2 };
    if (inner.w < 4 || inner.h < 4) return;
    c.save();
    for (let i = 0; i < lines; i++) {
      const off = i * gap, bw = i === 0 ? lw : Math.max(.16, lw * .62);
      c.strokeStyle = color; c.lineWidth = bw; c.setLineDash([]);
      if (i === 0 && cfg.minute) {
        const band = clamp(lw + .75, 1.1, 2.2), seg = clamp(inner.w / 36, 2.2, 4.2);
        c.strokeRect(inner.x, inner.y, inner.w, inner.h); c.fillStyle = color; c.lineWidth = .16;
        const countX = Math.max(2, Math.round(inner.w / seg)), countY = Math.max(2, Math.round(inner.h / seg)), segX = inner.w / countX, segY = inner.h / countY;
        for (let k = 0; k < countX; k++) if (k % 2 === 0) { c.fillRect(inner.x + k * segX, inner.y, segX, band); c.fillRect(inner.x + k * segX, inner.y + inner.h - band, segX, band); }
        for (let k = 0; k < countY; k++) if (k % 2 === 1) { c.fillRect(inner.x, inner.y + k * segY, band, segY); c.fillRect(inner.x + inner.w - band, inner.y + k * segY, band, segY); }
        c.strokeRect(inner.x, inner.y, inner.w, inner.h);
      } else c.strokeRect(inner.x + off, inner.y + off, inner.w - off * 2, inner.h - off * 2);
    }
    if (renderCtx.topoAvailable) {
      const grid = computeGeoGrid(0, 0), halfGrid = computeGeoGrid(grid.lonStep / 2, grid.latStep / 2);
      const tickLen = clamp(1.0 + lw * .6, 1.0, 2.4); c.strokeStyle = color; c.lineWidth = Math.max(.18, lw * .55);
      for (const m of grid.meridians) for (const side of ['top', 'bottom']) for (const pt of m.edges[side]) {
        const dir = side === 'top' ? 1 : -1; c.beginPath(); c.moveTo(pt.x, inner.y + (side === 'top' ? 0 : inner.h)); c.lineTo(pt.x, inner.y + (side === 'top' ? 0 : inner.h) + dir * tickLen); c.stroke();
      }
      for (const p of grid.parallels) for (const side of ['left', 'right']) for (const pt of p.edges[side]) {
        const dir = side === 'left' ? 1 : -1; c.beginPath(); c.moveTo(inner.x + (side === 'left' ? 0 : inner.w), pt.y); c.lineTo(inner.x + (side === 'left' ? 0 : inner.w) + dir * tickLen, pt.y); c.stroke();
      }
      if (cfg.subdivisions) {
        c.lineWidth = Math.max(.13, lw * .38); c.strokeStyle = hexToRgba(color, .75);
        for (const m of halfGrid.meridians) for (const side of ['top', 'bottom']) for (const pt of m.edges[side]) {
          const dir = side === 'top' ? 1 : -1; c.beginPath(); c.moveTo(pt.x, inner.y + (side === 'top' ? 0 : inner.h)); c.lineTo(pt.x, inner.y + (side === 'top' ? 0 : inner.h) + dir * tickLen * .56); c.stroke();
        }
        for (const p of halfGrid.parallels) for (const side of ['left', 'right']) for (const pt of p.edges[side]) {
          const dir = side === 'left' ? 1 : -1; c.beginPath(); c.moveTo(inner.x + (side === 'left' ? 0 : inner.w), pt.y); c.lineTo(inner.x + (side === 'left' ? 0 : inner.w) + dir * tickLen * .56, pt.y); c.stroke();
        }
      }
    }
    c.restore();
    if (!renderCtx.topoAvailable) return;
    const fmt = state.grid.format, fontSize = clamp(Number(state.coordFont) || 3.2, 1.2, 5), frameFont = clamp(fontSize * .78, 1.25, 2.7);
    if (cfg.corners) {
      const corners = [[F.x, F.y, 'left', 'top'], [F.x + F.w, F.y, 'right', 'top'], [F.x, F.y + F.h, 'left', 'bottom'], [F.x + F.w, F.y + F.h, 'right', 'bottom']];
      for (const [x, y, ha, va] of corners) {
        const g = pageToGeo(x, y), latTxt = formatGeoCoord(g.lat, fmt, 'lat'), lonTxt = formatGeoCoord(g.lon, fmt, 'lon');
        const margin = 2.2 + inset, lineH = frameFont * 1.15, tx = ha === 'left' ? F.x + margin : F.x + F.w - margin;
        const ty1 = va === 'top' ? F.y + margin + frameFont * .5 : F.y + F.h - margin - lineH * 1.5;
        haloLabel(c, latTxt, tx, ty1, ha, frameFont, st, paper, 600, SANS); haloLabel(c, lonTxt, tx, ty1 + lineH, ha, frameFont, st, paper, 600, SANS);
      }
    }
    const nom = String(cfg.nomenclature || '').trim();
    if (nom) {
      const nomFs = clamp(frameFont * 1.18, 1.5, 3.1), above = inner.y > 4.4;
      const topY = above ? inner.y - 2.5 : inner.y + nomFs * .8 + 1.5, tx = clamp(F.x + F.w / 2, 18, W - 18);
      haloLabel(c, nom, tx, clamp(topY, 2.3, H - 2.3), 'center', nomFs, st, paper, 700, MONO);
      if (cfg.neighbors) {
        const nFs = clamp(frameFont * .9, 1.15, 2.4);
        const glass = (txt, x, y, align, rot = 0) => { c.save(); c.translate(clamp(x, 6, W - 6), clamp(y, 2.8, H - 2.8)); c.rotate(rot * Math.PI / 180); haloLabel(c, txt, 0, 0, align, nFs, st, paper, 500, MONO); c.restore(); };
        if (above && inner.y > 7.2) glass(neighborNomenclature(nom, 1, 0), tx, inner.y - nomFs - 3.7, 'center');
        const belowSpace = H - (F.y + F.h); glass(neighborNomenclature(nom, -1, 0), tx, belowSpace > 4.6 ? F.y + F.h + 2.2 : F.y + F.h - 2.2, 'center');
        const leftSpace = F.x, rightSpace = W - (F.x + F.w);
        glass(neighborNomenclature(nom, 0, -1), leftSpace > 4.6 ? F.x - 2.2 : F.x + 2.2, F.y + F.h / 2, 'center', -90);
        glass(neighborNomenclature(nom, 0, 1), rightSpace > 4.6 ? F.x + F.w + 2.2 : F.x + F.w - 2.2, F.y + F.h / 2, 'center', 90);
      }
    }
  }

  // ---------- title block ----------
  function measureTitle(c, st, maxW) {
    const O = objCfg('title'), t = state.title.trim(), sub = O.showSub === false ? '' : state.subtitle.trim(), author = O.showAuthor === false ? '' : state.author.trim();
    if (!t && !sub && !author) return null;
    const cfg = st.title, padX = cfg.padX, padY = cfg.padY, fontScale = clamp((Number(O.fontScale) || 100) / 100, .7, 1.6);
    const family = fontChoice(O.font, cfg.font), weight = O.weight === 'regular' ? 500 : O.weight === 'bold' ? Math.max(700, cfg.weight) : cfg.weight;
    const upper = O.upper == null ? cfg.upper : !!O.upper, innerMax = Math.max(16, maxW - 2 * padX);
    let titleLines = [], subLines = [], authorLines = [], titleFont = '', subFont = '', authorFont = '';
    const prep = (text, font, up, maxLines) => { if (!text) return []; c.font = font; return wrapLines(c, up ? text.toUpperCase() : text, innerMax, maxLines); };
    if (t) { titleFont = fontStr(weight, cfg.size * fontScale, family, !!O.italic); titleLines = prep(t, titleFont, upper, 2); }
    if (sub) { subFont = fontStr(cfg.subWeight, cfg.subSize * fontScale, family, cfg.subItalic); subLines = prep(sub, subFont, cfg.subUpper, 2); }
    if (author) { authorFont = fontStr(500, cfg.authorSize * fontScale, MONO); authorLines = prep(author, authorFont, false, 2); }
    const widths = [];
    for (const [list, font] of [[titleLines, titleFont], [subLines, subFont], [authorLines, authorFont]]) { if (!list.length || !font) continue; c.font = font; for (const line of list) widths.push(c.measureText(line).width); }
    const naturalW = widths.length ? Math.max(...widths) : 0, maxCardW = Math.max(24, Math.min(maxW, cfg.maxW));
    const cardW = clamp(naturalW + 2 * padX, Math.min(cfg.minW, maxCardW), maxCardW);
    const titleLH = cfg.size * fontScale * 1.12, subLH = cfg.subSize * fontScale * 1.24, authorLH = cfg.authorSize * fontScale * 1.32;
    let cy = padY, ruleY = null, metaRuleY = null, subTop = null, authorTop = null;
    const hasTitle = titleLines.length > 0, hasSub = subLines.length > 0, hasAuthor = authorLines.length > 0, titleTop = cy;
    if (hasTitle) cy += titleLines.length * titleLH;
    if (hasTitle && hasSub) { const gap = cfg.accent === 'double' ? 2.35 : 1.05; ruleY = cy + gap * .48; cy += gap; }
    else if (hasTitle && (hasAuthor || cfg.accent === 'double')) { const gap = cfg.accent === 'double' ? 1.7 : .9; if (cfg.accent === 'double') ruleY = cy + gap * .5; cy += gap; }
    if (hasSub) { subTop = cy; cy += subLines.length * subLH; }
    if (hasAuthor) { if (hasTitle || hasSub) { const gap = cfg.layout === 'table' ? 2.15 : .95; if (cfg.layout === 'table') metaRuleY = cy + gap * .48; cy += gap; } authorTop = cy; cy += authorLines.length * authorLH; }
    return { titleLines, subLines, authorLines, titleFont, subFont, authorFont, titleLH, subLH, authorLH, titleTop, subTop, authorTop, ruleY, metaRuleY, cardW, cardH: cy + padY, naturalW };
  }
  function drawTitle(c, box, info, st) {
    if (!box || !info) return;
    const O = objCfg('title'), cfg = st.title, s = box.w / info.cardW, w = info.cardW, h = info.cardH;
    const r = clamp(state.radii.title != null ? state.radii.title : cfg.radius, 0, Math.min(box.w, box.h) / 2);
    const fill = O.fill === false ? null : cfg.bg, border = O.border === false ? null : cfg.border, accentOn = O.accent !== false, ink = O.ink || st.ink, accent = O.accentColor || st.accent, accentLine = O.accentColor || cfg.accentColor || cfg.border;
    drawPanel(c, box.x, box.y, box.w, box.h, { fill, border, bw: cfg.bw, radius: r });
    c.save(); c.translate(box.x, box.y); c.scale(s, s);
    if (accentOn && cfg.accent === 'double') { c.save(); c.strokeStyle = accentLine; c.lineWidth = .16; roundRectPath(c, 1.15, 1.15, Math.max(0, w - 2.3), Math.max(0, h - 2.3), Math.max(0, (cfg.radius || 0) - .8)); c.stroke(); c.restore(); }
    if (accentOn && cfg.accent === 'bar') { c.fillStyle = accent; roundRectPath(c, 1.5, cfg.padY - .2, cfg.accentW, h - 2 * cfg.padY + .4, Math.min(.5, cfg.accentW / 2)); c.fill(); }
    else if (accentOn && cfg.accent === 'top') { c.fillStyle = accent; roundRectPath(c, 1.3, 1.15, w - 2.6, cfg.accentW, Math.min(.4, cfg.accentW / 2)); c.fill(); }
    else if (accentOn && cfg.accent === 'banner') { c.fillStyle = accentLine; c.fillRect(1.5, 1.2, w - 3, cfg.accentW); c.fillRect(1.5, h - 1.2 - cfg.accentW, w - 3, cfg.accentW); c.fillStyle = accent; c.fillRect(1.5, 1.2 + cfg.accentW + .28, w - 3, .16); }
    else if (accentOn && cfg.accent === 'table') { c.strokeStyle = ink; c.lineWidth = .22; c.strokeRect(1.2, 1.2, Math.max(0, w - 2.4), Math.max(0, h - 2.4)); }
    const align = O.align && O.align !== 'auto' ? O.align : (cfg.layout === 'center' ? 'center' : cfg.layout === 'right' ? 'right' : 'left');
    const tx = align === 'center' ? w / 2 : align === 'right' ? w - cfg.padX : cfg.padX, limit = w - 2 * cfg.padX;
    c.textAlign = align; c.textBaseline = 'top';
    if (info.titleFont) { c.font = info.titleFont; c.fillStyle = ink; let y = info.titleTop; for (const line of info.titleLines) { c.fillText(fitText(c, line, limit), tx, y); y += info.titleLH; } }
    if (info.ruleY != null) {
      const rx1 = cfg.padX, rx2 = w - cfg.padX; c.strokeStyle = accent; c.lineWidth = .3; c.beginPath(); c.moveTo(rx1, info.ruleY); c.lineTo(rx2, info.ruleY); c.stroke();
      c.strokeStyle = hexToRgba(ink, .5); c.lineWidth = .14; c.beginPath(); c.moveTo(rx1, info.ruleY + .65); c.lineTo(rx2, info.ruleY + .65); c.stroke();
    }
    if (info.subTop != null) { c.font = info.subFont; c.fillStyle = ink; let y = info.subTop; for (const line of info.subLines) { c.fillText(fitText(c, line, limit), tx, y); y += info.subLH; } }
    if (info.metaRuleY != null) { c.strokeStyle = hexToRgba(ink, .5); c.lineWidth = .2; c.beginPath(); c.moveTo(cfg.padX, info.metaRuleY); c.lineTo(w - cfg.padX, info.metaRuleY); c.stroke(); }
    if (info.authorTop != null) { c.font = info.authorFont; c.fillStyle = O.ink ? hexToRgba(O.ink, .78) : hexToRgba(st.ink, .78); let y = info.authorTop; for (const line of info.authorLines) { c.fillText(fitText(c, line, limit), tx, y); y += info.authorLH; } }
    c.restore();
  }

  // ---------- north / orientation object ----------
  function northBoxBase() {
    const variant = objCfg('north').variant || 'auto';
    return state.northCfg.diagram || variant === 'triad' ? { w: 64, h: 42 } : { w: 18, h: 21 };
  }
  function drawNorth(c, box, st) {
    if (!box) return;
    const O = objCfg('north'), ncfg = state.northCfg || {}, variant = O.variant || 'auto', diagram = !!ncfg.diagram || variant === 'triad';
    const dec = Number(renderDeclination) || 0, conv = clamp(Number(renderConvergence) || 0, -30, 30);
    const ink = O.ink || st.ink, accent = st.accent, accent2 = st.accent2 || st.accent, paper = effectivePaper();
    const showTrue = ncfg.trueN !== false, showMag = ncfg.magnetic !== false || state.show.mag, showGrid = !!ncfg.gridN;
    const degTxt = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}°`;
    if (diagram) {
      const k = box.w / 64; c.save(); c.translate(box.x, box.y); c.scale(k, k);
      const ox = 15.5, oy = 19.5, R = 13.2;
      if (O.ring !== false) { c.beginPath(); c.arc(ox, oy, R + 3, 0, Math.PI * 2); c.fillStyle = hexToRgba(paper, .88); c.fill(); c.strokeStyle = hexToRgba(ink, .3); c.lineWidth = .3; c.stroke(); }
      const ray = (ang, col, dash, lw) => {
        const rad = ang * Math.PI / 180, ex = ox + Math.sin(rad) * R, ey = oy - Math.cos(rad) * R;
        c.save(); c.strokeStyle = col; c.fillStyle = col; c.lineWidth = lw; c.setLineDash(dash); c.lineCap = 'round'; c.beginPath(); c.moveTo(ox, oy); c.lineTo(ex, ey); c.stroke(); c.setLineDash([]);
        const dx = Math.sin(rad), dy = -Math.cos(rad), px = -dy * 1.0, py = dx * 1.0;
        c.beginPath(); c.moveTo(ex + dx * 1.45, ey + dy * 1.45); c.lineTo(ex - dx * .55 + px, ey - dy * .55 + py); c.lineTo(ex - dx * .55 - px, ey - dy * .55 - py); c.closePath(); c.fill(); c.restore();
      };
      if (showTrue) ray(0, ink, [], .65); if (showMag) ray(dec, '#b45309', [1.35, .85], .56); if (showGrid) ray(conv, '#2563a6', [1.05, .7], .56);
      if (showTrue && showMag && Math.abs(dec) > .2) { c.save(); c.strokeStyle = '#b45309'; c.lineWidth = .3; c.beginPath(); c.arc(ox, oy, 6.7, -Math.PI / 2, -Math.PI / 2 + dec * Math.PI / 180, dec < 0); c.stroke(); c.restore(); }
      c.beginPath(); c.arc(ox, oy, 1.25, 0, Math.PI * 2); c.fillStyle = ink; c.fill();
      const rows = [];
      if (showTrue) rows.push([ink, [], 'Истинный N']); if (showMag) rows.push(['#b45309', [1.2, .8], `Магн. N ${degTxt(dec)}`]); if (showGrid) rows.push(['#2563a6', [.9, .6], `Сеточ. N ${degTxt(conv)}`]);
      rows.forEach((row, i) => {
        const y = 8.6 + i * 6.5; c.save(); c.strokeStyle = row[0]; c.lineWidth = .65; c.setLineDash(row[1]); c.lineCap = 'round'; c.beginPath(); c.moveTo(35, y); c.lineTo(41.8, y); c.stroke(); c.setLineDash([]); c.restore();
        c.font = fontStr(600, 2.35, MONO); c.fillStyle = ink; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(row[2], 43.4, y + .1);
      });
      c.font = fontStr(500, 2.15, MONO); c.fillStyle = hexToRgba(ink, .86); c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(`δ ${degTxt(dec)} · γ ${degTxt(conv)}`, 2.4, 36.6);
      c.restore(); return;
    }
    const k = box.w / 18; c.save(); c.translate(box.x, box.y); c.scale(k, k);
    const kind = st.frameKind, cx = 9, cy = 12.1, r = 6.35, ring = O.ring !== false;
    const circle = (fill, stroke, lw) => { if (!ring) return; c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); } };
    const arrow = (left, right, tip = 4.55, tail = 2.15, half = 1.75) => {
      c.beginPath(); c.moveTo(cx, cy - tip); c.lineTo(cx - half, cy + tail); c.lineTo(cx, cy + .55); c.closePath(); c.fillStyle = left; c.fill();
      c.beginPath(); c.moveTo(cx, cy - tip); c.lineTo(cx + half, cy + tail); c.lineTo(cx, cy + .55); c.closePath(); c.fillStyle = right; c.fill();
    };
    const star = (R, colA, colB) => {
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, outer = i % 2 === 0 ? R : R * .7, half = i % 2 === 0 ? .3 : .33, mid = R * .25;
        const tx = cx + Math.sin(a) * outer, ty = cy - Math.cos(a) * outer, lx = cx + Math.sin(a - half) * mid, ly = cy - Math.cos(a - half) * mid, rx = cx + Math.sin(a + half) * mid, ry = cy - Math.cos(a + half) * mid;
        c.beginPath(); c.moveTo(cx, cy); c.lineTo(tx, ty); c.lineTo(lx, ly); c.closePath(); c.fillStyle = i % 2 === 0 ? colA : colB; c.fill();
        c.beginPath(); c.moveTo(cx, cy); c.lineTo(tx, ty); c.lineTo(rx, ry); c.closePath(); c.fillStyle = i % 2 === 0 ? colA : colB; c.fill();
      }
      c.beginPath(); c.arc(cx, cy, .95, 0, Math.PI * 2); c.fillStyle = paper; c.fill(); c.strokeStyle = colA; c.lineWidth = .16; c.stroke();
    };
    let nColor = ink, nFont = fontStr(700, 2.55, SANS);
    if (showTrue) {
      if (variant !== 'auto') {
        if (variant === 'rose') { circle('rgba(247,242,231,.92)', ink, .32); star(4.65, ink, accent); nFont = fontStr(700, 2.7, SERIF); }
        else if (variant === 'minimal') { arrow(ink, accent, 5.25, 2.7, 1.9); nFont = fontStr(700, 2.55, SANS); }
        else { circle('rgba(247,242,231,.92)', ink, .32); arrow(ink, accent, 4.55, 2.15, 1.75); }
      } else if (kind === 'atlas') { circle('rgba(247,242,231,.92)', ink, .32); c.save(); c.beginPath(); c.arc(cx, cy, r - 1.15, 0, Math.PI * 2); c.strokeStyle = hexToRgba(ink, .45); c.lineWidth = .16; c.stroke(); c.restore(); star(4.6, ink, accent); nFont = fontStr(700, 2.7, SERIF); }
      else if (kind === 'swiss') { circle('rgba(250,250,246,.94)', accent, .32); arrow(ink, accent, 4.5, 2.1, 1.55); c.strokeStyle = accent; c.lineWidth = .22; c.beginPath(); c.moveTo(cx - 2.6, cy + 3.5); c.lineTo(cx + 2.6, cy + 3.5); c.stroke(); nFont = fontStr(700, 2.45, SANS); nColor = accent; }
      else if (kind === 'marine') { circle('rgba(244,250,251,.92)', accent, .34); c.save(); c.beginPath(); c.arc(cx, cy, r - 1.15, 0, Math.PI * 2); c.strokeStyle = accent2; c.lineWidth = .2; c.stroke(); c.restore(); star(4.7, accent, accent2); nFont = fontStr(700, 2.7, SERIF); nColor = accent; }
      else if (kind === 'engineering') { circle('rgba(255,255,255,.95)', ink, .3); c.strokeStyle = hexToRgba(ink, .35); c.lineWidth = .17; c.beginPath(); c.moveTo(cx - r, cy); c.lineTo(cx + r, cy); c.moveTo(cx, cy - r); c.lineTo(cx, cy + r); c.stroke(); arrow(ink, '#8a8a8a', 4.3, 2.0, 1.5); nFont = fontStr(600, 2.35, MONO); }
      else if (kind === 'science') { circle('rgba(255,255,255,.94)', accent, .3); arrow(accent, accent2, 4.45, 2.05, 1.6); nFont = fontStr(700, 2.4, SANS); nColor = accent; }
      else if (kind === 'engraving') { circle('rgba(239,224,193,.92)', ink, .32); c.save(); c.beginPath(); c.arc(cx, cy, r - 1.1, 0, Math.PI * 2); c.strokeStyle = hexToRgba(ink, .5); c.lineWidth = .16; c.stroke(); c.restore(); star(4.55, ink, accent); nFont = fontStr(700, 2.7, SERIF); }
      else if (kind === 'dark') { circle('rgba(31,38,43,.94)', hexToRgba(ink, .38), .3); arrow(accent, ink, 4.5, 2.1, 1.65); nFont = fontStr(700, 2.45, SANS); }
      else if (kind === 'poster') { circle(accent, ink, .48); arrow('#fff8ec', ink, 4.35, 2.05, 1.75); nFont = fontStr(800, 2.65, SANS); }
      else { circle('rgba(255,255,255,.92)', hexToRgba(ink, .28), .28); arrow(ink, accent, 4.55, 2.15, 1.75); nFont = fontStr(700, 2.55, SANS); }
    } else if (ring) circle('rgba(247,242,231,.92)', hexToRgba(ink, .4), .3);
    if (O.ink) nColor = O.ink;
    const needle = (ang, col, halo, len, dashed) => {
      const rad = ang * Math.PI / 180, dir = [Math.sin(rad), -Math.cos(rad)], ex = cx + dir[0] * len, ey = cy + dir[1] * len;
      c.save(); c.lineCap = 'round';
      for (const pass of [{ color: halo, w: .72, dash: [] }, { color: col, w: .34, dash: dashed ? [1.05, .72] : [] }]) {
        c.strokeStyle = pass.color; c.fillStyle = pass.color; c.lineWidth = pass.w; c.setLineDash(pass.dash); c.beginPath(); c.moveTo(cx, cy); c.lineTo(ex, ey); c.stroke();
        const bx = ex - dir[0] * 1.1, by = ey - dir[1] * 1.1, px = -dir[1] * .68, py = dir[0] * .68;
        c.beginPath(); c.moveTo(ex, ey); c.lineTo(bx + px, by + py); c.lineTo(bx - px, by - py); c.closePath(); c.fill();
      }
      c.setLineDash([]); c.restore();
    };
    const len = variant === 'minimal' ? 3.9 : r - .85;
    if (showMag) needle(dec, '#ffd07a', 'rgba(8,16,22,.72)', len, true);
    if (showGrid) needle(conv, '#7fb8ff', 'rgba(8,16,22,.72)', len * .92, true);
    if (O.letter !== false) { c.font = nFont; c.textAlign = 'center'; c.textBaseline = 'top'; c.fillStyle = nColor; c.fillText(showTrue ? 'N' : 'Nм', cx, 1.35); }
    c.restore();
  }

  // ---------- scale object ----------
  const SCALE_BASE_W = 62;
  const formatDenom = d => String(Math.round(d)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  function fmtGroundDistance(m) { if (m >= 1000) { const km = m / 1000; return `${Math.abs(km - Math.round(km)) < 1e-6 ? Math.round(km) : Math.round(km * 100) / 100} км`.replace('.', ','); } return `${Math.round(m * 10) / 10}`.replace('.', ',') + ' м'; }
  function activeScaleUnits() { const units = state.scaleCfg && Array.isArray(state.scaleCfg.units) ? state.scaleCfg.units : ['km']; return SCALE_UNIT_ORDER.filter(u => units.includes(u)); }
  function scaleHeightFor() {
    const sc = state.scaleCfg, units = activeScaleUnits(); let h = 2.0;
    if (sc.numeric !== false) h += 5.5; if (sc.named) h += 4.3; if (sc.linear !== false) h += Math.max(1, units.length) * 6.4; if (sc.transverse) h += 14.2;
    return Math.max(11.5, h + 1.4);
  }
  function drawScale(c, box, st) {
    if (!box) return;
    const O = objCfg('scale'), S = st.scale, sc = state.scaleCfg, k = box.w / SCALE_BASE_W, localW = SCALE_BASE_W, localH = box.h / k;
    const pageRadius = state.radii.scale != null ? state.radii.scale : S.radius, localRadius = clamp(Number(pageRadius) || 0, 0, Math.min(box.w, box.h) / 2) / k;
    const ink = O.ink || S.text, accent = O.accentColor || S.on, off = S.off, fill = O.fill === false ? null : S.bg, border = O.border === false ? null : S.border;
    const font = fontChoice(O.font, S.font), fs = clamp((Number(O.fontScale) || 100) / 100, .7, 1.6), denomInfo = renderCtx.denomInfo, denom = denomInfo.denom;
    const padX = 4.2, innerW = localW - padX * 2;
    c.save(); c.translate(box.x, box.y); c.scale(k, k);
    drawPanel(c, 0, 0, localW, localH, { fill, border, bw: S.bw, radius: localRadius });
    let y = 3.1; c.fillStyle = ink; c.textBaseline = 'top'; c.textAlign = 'left';
    if (sc.numeric !== false) {
      c.font = fontStr(700, 3.1 * fs, font); c.fillStyle = ink; c.fillText(`1 : ${formatDenom(denom)}`, padX, y);
      c.font = fontStr(400, 1.6 * fs, font); c.fillStyle = O.ink ? hexToRgba(O.ink, .74) : S.text; c.fillText(denomInfo.manual ? 'масштаб задан вручную' : 'масштаб по центру карты', padX, y + 3.3 * fs); y += 5.5;
    }
    if (sc.named) { c.font = fontStr(500, 2.45 * fs, font); c.fillStyle = ink; c.fillText(`в 1 см — ${fmtGroundDistance(denom / 100)}`, padX, y); y += 4.3; }
    const n = clamp(Math.round(Number(O.segments) || 3), 2, 8), style = O.barStyle || 'segmented', units = activeScaleUnits();
    if (sc.linear !== false && units.length) {
      for (const unitKey of units) {
        const U = SCALE_UNITS[unitKey] || SCALE_UNITS.km, maxUnits = (innerW * denom / 1000) / U.meters;
        let pow = 10 ** Math.floor(Math.log10(Math.max(1e-6, maxUnits))), pickV = 1;
        for (const m of [5, 2, 1]) if (m * pow <= maxUnits + 1e-9) { pickV = m; break; }
        if (pickV * pow > maxUnits) pow /= 10;
        const niceUnits = pickV * pow, bw = clamp(niceUnits * U.meters * 1000 / denom, 10, innerW), bx = padX, by = y + 1.1, bh = 2.15;
        if (style === 'gradient') gradientBar(c, bx, by, bw, bh, [[0, accent], [1, off]], .25);
        else if (style === 'solid') { c.fillStyle = accent; c.fillRect(bx, by, bw, bh); }
        else { const seg = bw / n; for (let i = 0; i < n; i++) { c.fillStyle = i % 2 === 0 ? accent : off; c.fillRect(bx + i * seg, by, seg, bh); } }
        c.strokeStyle = border || hexToRgba(ink, .45); c.lineWidth = .22; c.strokeRect(bx, by, bw, bh);
        if (O.ticks !== false) { c.strokeStyle = O.ink ? hexToRgba(O.ink, .55) : S.text; c.lineWidth = .2; c.beginPath(); for (let i = 0; i <= n; i++) { const x = bx + i * bw / n; c.moveTo(x, by + bh); c.lineTo(x, by + bh + .85); } c.stroke(); }
        if (O.labels !== false) {
          c.font = fontStr(S.weight, 1.95 * fs, font); c.fillStyle = ink; c.textBaseline = 'top';
          for (let i = 0; i <= n; i++) {
            const x = bx + i * bw / n, unitsVal = niceUnits * i / n;
            let text = unitsVal >= 1000 ? String(Math.round(unitsVal)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : String(Math.round(unitsVal * 100) / 100).replace('.', ',');
            if (i === n) text += ` ${U.suffix}`; c.textAlign = i === 0 ? 'left' : i === n ? 'right' : 'center'; c.fillText(text, x, by + bh + 1.15);
          }
        }
        y += 6.4;
      }
    }
    if (sc.transverse) {
      c.font = fontStr(500, 1.85 * fs, font); c.fillStyle = O.ink ? hexToRgba(O.ink, .8) : S.text; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText('Поперечный масштаб', padX, y);
      const bx = padX, by = y + 2.5, bw = innerW, bh = 8.6, blocks = 5, majorW = bw / blocks, minorW = majorW / 10;
      c.strokeStyle = border || hexToRgba(ink, .5); c.lineWidth = .22; c.strokeRect(bx, by, bw, bh); c.beginPath();
      for (let r = 0; r <= 10; r++) { const yy = by + bh - r * bh / 10; c.moveTo(bx, yy); c.lineTo(bx + majorW, yy); }
      for (let i = 0; i <= 10; i++) { const x = bx + i * minorW; c.moveTo(x, by); c.lineTo(x, by + bh); }
      for (let i = 0; i < 10; i++) { c.moveTo(bx + i * minorW, by + bh); c.lineTo(bx + (i + 1) * minorW, by); }
      for (let m = 1; m < blocks; m++) { const x = bx + majorW * m; c.moveTo(x, by); c.lineTo(x, by + bh); } c.stroke();
      c.fillStyle = accent; c.globalAlpha = .12; c.fillRect(bx, by, majorW, bh); c.globalAlpha = 1;
      c.font = fontStr(500, 1.65 * fs, font); c.fillStyle = ink; c.textBaseline = 'top'; c.textAlign = 'left'; c.fillText('0,1', bx, by + bh + 1.0);
      c.textAlign = 'center'; c.fillText('0', bx + majorW, by + bh + 1.0);
      for (let m = 1; m < blocks; m++) c.fillText(String(m), bx + majorW * m, by + bh + 1.0);
      c.textAlign = 'right'; c.fillText(String(blocks - 1), bx + bw, by + bh + 1.0); y += 14.2;
    }
    c.restore();
  }

  // ---------- GeoLoom watermark ----------
  const brandLogo = document.createElement('img');
  brandLogo.alt = 'GeoLoom';
  brandLogo.onload = () => { if (dom?.dialog?.open) render(); };
  brandLogo.src = 'brand/geoloom.png';
  function drawWatermark(c, box, st) {
    if (!box) return;
    const O = objCfg('watermark'), k = box.w / 34, paper = effectivePaper(), radius = clamp(state.radii.watermark != null ? state.radii.watermark : 1.6, 0, Math.min(box.w, box.h) / 2);
    const bg = O.fill === false ? null : hexToRgba(paper, .86), border = O.border === false ? null : (st.dark ? hexToRgba(st.ink, .26) : hexToRgba(st.ink, .14)), ink = O.ink || st.ink;
    c.save(); drawPanel(c, box.x, box.y, box.w, box.h, { fill: bg, border, bw: .18, radius });
    c.translate(box.x, box.y); c.scale(k, k);
    const ls = clamp((Number(O.logoScale) || 100) / 100, .7, 1.4), s = 5.8 * ls, lx = 1.4, ly = (8.4 - s) / 2;
    if (brandLogo.naturalWidth) {
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      c.drawImage(brandLogo, lx, ly, s, s);
    }
    const wx = lx + s + .95; c.font = fontStr(600, 4.05, SANS); c.fillStyle = ink; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(fitText(c, 'GeoLoom', 34 - wx - .8), wx, 4.28);
    c.restore();
  }

  // ---------- map drawing + composition ----------
  function drawMap(c, W, H, st) {
    const F = renderCtx.F, place = renderCtx.place, snap = renderCtx.snap;
    c.save(); roundRectPath(c, F.x, F.y, F.w, F.h, st.mapRadius); c.clip();
    c.fillStyle = st.dark ? '#0c1115' : '#10252c'; c.fillRect(F.x, F.y, F.w, F.h);
    if (snap && snap.canvas) {
      const filter = mapFilterFor(st);
      if (filter !== 'none') c.filter = filter;
      c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
      c.drawImage(renderCtx.projected?.image || snap.canvas, place.dx, place.dy, place.dw, place.dh);
      c.filter = 'none';
      const tint = clamp((state.mapTint || 0) / 100, 0, 1);
      if (tint > .01 && st.dark) {
        const g = c.createRadialGradient(F.x + F.w * .5, F.y + F.h * .45, Math.min(F.w, F.h) * .3, F.x + F.w * .5, F.y + F.h * .5, Math.max(F.w, F.h) * .65);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${(.38 * tint).toFixed(3)})`); c.fillStyle = g; c.fillRect(F.x, F.y, F.w, F.h);
      }
    } else {
      c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = .5;
      for (let x = F.x - F.h; x < F.x + F.w; x += 9) { c.beginPath(); c.moveTo(x, F.y + F.h); c.lineTo(x + F.h, F.y); c.stroke(); }
      c.fillStyle = hexToRgba(effectivePaper(), .86); c.font = fontStr(600, 4.2, SANS); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(snapshot === null && viewSeq > 0 ? 'Захват вида…' : 'Снимок карты появится после захвата', F.x + F.w / 2, F.y + F.h / 2);
      c.textAlign = 'left'; c.textBaseline = 'top';
    }
    c.restore();
  }
  function drawPage(c, W, H, opts = {}) {
    const st = { ...STYLES[state.style] }, base = STYLES[state.style], paper = effectivePaper();
    const snap = hasOwn(opts, 'snap') ? opts.snap : snapshot;
    c.save();
    c.fillStyle = paper; c.fillRect(0, 0, W, H);
    drawPaperDecor(c, W, H, st, paper);
    const F = getFrame(W, H);
    const cornerPad = state.show.frame && state.frame.corners ? Math.min(F.w / 4, 12 * state.coordFont) : 0;
    const creditFrame = { ...F, x: F.x + cornerPad, w: F.w - 2 * cornerPad };
    const attrLay = layoutAttribution(c, creditFrame, snap ? snap.credits : '', st);
    // Keep default objects clear of credits without changing the map crop.
    const objectFrame = attrLay ? { ...F, h: F.h - attrLay.h } : F;
    setupRenderContext(c, W, H, F, st, snap);
    drawMap(c, W, H, st);
    const topo = renderCtx.topoAvailable && !snap.reliefActive ? topoModel(snap) : null;
    if (state.show.coordGrid && renderCtx.topoAvailable) drawCoordLabels(c, F, st);
    else renderCtx.labels = [];
    if (renderCtx.topoAvailable && state.show.meridians) drawMagneticMeridians(c, F, st);
    if (renderCtx.topoAvailable && state.show.mag) drawMagneticIsogons(c, F, st, state);
    if (state.show.frame) {
      drawFrame(c, st, F, W, H);
      if (renderCtx.topoAvailable) drawCoordinateFrame(c, st, F, W, H);
    }
    const legendModel = legendFor(snap && snap.legend ? snap.legend.sections : [], topo);
    const legendPlan = buildLegendPlan(st, legendModel, state.legendTitle !== false); renderCtx.legendPlan = legendPlan;
    const legendSize = legendDimensions(W,F.h,legendPlan.H / 62);
    const baseLw = Math.min(clamp(W * .23,44,62), F.h * .68 * 62 / legendPlan.H);
    const baseLh = legendPlan.H * baseLw / 62;
    const legendBox = placeBox('legend', legendSize.w, legendSize.h, objectFrame, W, H, st);
    const nsDim = northBoxBase(), ns = state.scales.north || 1;
    const effNs = Math.min(ns, Math.max(.35, (F.h * .95) / Math.max(1, nsDim.h)));
    const northBox = placeBox('north', nsDim.w * effNs, nsDim.h * effNs, objectFrame, W, H, st);
    const scBaseH = scaleHeightFor(), ss = state.scales.scale || 1, effSs = Math.min(ss, Math.max(.35, (F.h * .95) / Math.max(1, scBaseH)));
    const scaleBox = placeBox('scale', SCALE_BASE_W * effSs, scBaseH * effSs, objectFrame, W, H, st);
    const titleMaxW = Math.min(st.title.maxW, Math.max(60, F.w - 12));
    const titleInfo = measureTitle(c, st, titleMaxW), ts = state.scales.title || 1;
    const effTs = titleInfo ? Math.min(ts, Math.max(.35, (F.h * .5) / Math.max(1, titleInfo.cardH))) : ts;
    const titleBox = titleInfo ? placeBox('title', titleInfo.cardW * effTs, titleInfo.cardH * effTs, objectFrame, W, H, st) : null;
    const ws = state.scales.watermark || 1, wmBox = placeBox('watermark', 34 * ws, 8.4 * ws, objectFrame, W, H, st);
    // Leave room for the logo without moving manually placed objects.
    if (!state.positions.legend && !state.positions.watermark &&
        legendBox.x + legendBox.w > wmBox.x && legendBox.x < wmBox.x + wmBox.w &&
        legendBox.y + legendBox.h > wmBox.y && legendBox.y < wmBox.y + wmBox.h) {
      legendBox.y = clampAxis(wmBox.y - legendBox.h - 2, legendBox.h, H);
    }
    const objects = {
      title: state.show.title === false ? null : titleBox,
      legend: state.show.legend === false ? null : legendBox,
      north: state.show.north === false ? null : northBox,
      scale: state.show.scale === false ? null : scaleBox,
      watermark: wmBox
    };
    const lay = { st: base, paper, F, baseF: F, attrLay, mapRect: F, legendPlan, legendModel, titleInfo, objects, base: {
      title: titleInfo ? { w: titleInfo.cardW, h: titleInfo.cardH } : null,
      legend: { w: baseLw, h: baseLh }, north: { w: nsDim.w, h: nsDim.h }, scale: { w: SCALE_BASE_W, h: scBaseH }, watermark: { w: 34, h: 8.4 }
    } };
    lay.title = objects.title; lay.legend = objects.legend; lay.north = objects.north; lay.scale = objects.scale; lay.watermark = objects.watermark;
    const zOrder = Array.isArray(state.zOrder) && state.zOrder.length ? state.zOrder : DEFAULT_Z;
    for (const key of zOrder) {
      const box = objects[key]; if (!box) continue;
      if (key === 'legend') drawLegend(c, box, legendPlan, st);
      else if (key === 'scale') drawScale(c, box, st);
      else if (key === 'north') {
        c.save();
        if (renderCtx.northAngle && !state.northCfg.diagram && objCfg('north').variant !== 'triad') {
          const x = box.x + box.w / 2, y = box.y + box.h / 2;
          c.translate(x, y); c.rotate(renderCtx.northAngle); c.translate(-x, -y);
        }
        drawNorth(c, box, st); c.restore();
      }
      else if (key === 'title') drawTitle(c, box, titleInfo, st);
      else if (key === 'watermark') drawWatermark(c, box, st);
    }
    if (attrLay) drawAttribution(c, attrLay);
    c.restore();
    legendModel.labels = renderCtx.labels.slice();
    lastComposition = {
      labels: renderCtx.labels.slice(), topo: topo ? { ...topo, labels: renderCtx.labels.slice(), active: true } : null,
      legend: legendModel, grid: renderCtx.labels.length > 0, gridLabel: topo ? topo.gridLabel : 'Координатная сетка', elevation: topo ? topo.elevation : null
    };
    lastLegendModel = legendModel; lastLegendAll = legendModel.all;
    if (opts.preview) { layout = lay; viewDims = { w: W, h: H }; }
    return lay;
  }
  function drawSelection(c, box, active) {
    if (!box) return;
    const m = 1.1;
    c.save(); c.strokeStyle = active ? '#5aa7ff' : 'rgba(255,255,255,.72)'; c.lineWidth = active ? .55 : .4; c.setLineDash(active ? [] : [1.4, 1.0]);
    roundRectPath(c, box.x - m, box.y - m, box.w + 2 * m, box.h + 2 * m, 1.2); c.stroke(); c.setLineDash([]);
    if (active) {
      c.fillStyle = '#5aa7ff'; c.strokeStyle = '#ffffff'; c.lineWidth = .35;
      for (const [x, y] of [[box.x - m, box.y - m], [box.x + box.w + m, box.y - m], [box.x - m, box.y + box.h + m], [box.x + box.w + m, box.y + box.h + m]]) {
        c.beginPath(); c.arc(x, y, 1.25, 0, Math.PI * 2); c.fill(); c.stroke();
      }
    }
    c.restore();
  }
  const SNAP_MM = 5;
  function drawSnapGrid(c, W, H) {
    c.save();
    c.fillStyle = 'rgba(112,168,255,.72)';
    c.beginPath();
    for (let y = 0; y <= H; y += SNAP_MM) for (let x = 0; x <= W; x += SNAP_MM) {
      c.moveTo(x + .28, y);
      c.arc(x, y, .28, 0, 2 * Math.PI);
    }
    c.fill(); c.restore();
  }
  function drawGuides(c, g, W, H) {
    if (!g) return; c.save(); c.strokeStyle = '#5aa7ff'; c.lineWidth = .3; c.setLineDash([1.6, 1.0]);
    if (Number.isFinite(g.x)) { c.beginPath(); c.moveTo(g.x, 0); c.lineTo(g.x, H); c.stroke(); }
    if (Number.isFinite(g.y)) { c.beginPath(); c.moveTo(0, g.y); c.lineTo(W, g.y); c.stroke(); }
    c.restore();
  }

  // ---------- dialog template ----------
  const svgIcon = { frame: '<rect x="4" y="4" width="16" height="16" rx="1"/><rect x="7.5" y="7.5" width="9" height="9" rx=".5" opacity=".55"/>', title: '<path d="M5 7h14M12 7v12M8.5 19h7"/>', legend: '<rect x="4" y="5" width="5" height="5" rx=".7"/><path d="M12 6.5h8M12 9h6"/><rect x="4" y="14" width="5" height="5" rx=".7"/><path d="M12 15.5h8M12 18h5"/>', scale: '<path d="M3 9.5h18v5H3zM7 9.5v3M11 9.5v2M15 9.5v3M19 9.5v2"/>', north: '<path d="M12 3l3.8 18-3.8-3-3.8 3L12 3Z"/><path d="M12 3v15" opacity=".45"/>', grid: '<path d="M4 9h16M4 15h16M9 4v16M15 4v16"/>', watermark: '<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M8 12h8M8 15h5"/><circle cx="16.5" cy="9.5" r="1.2"/>' };
  const iconSvg = (name, vb = '0 0 24 24') => `<svg viewBox="${vb}" aria-hidden="true">${svgIcon[name] || ''}</svg>`;
  const mapColors = {
    frameColor: 'Цвет рамки', lineColor: 'Цвет линии', textColor: 'Текст', haloColor: 'Ореол'
  };
  function colorButton(key) {
    const id = key === 'frameColor' ? 'mapExportFrameColor' : 'mx-' + key;
    return `<button type="button" class="color-trigger" id="${id}" data-map-color="${key}" aria-haspopup="dialog" aria-expanded="false">
      <span class="color-chip"></span><span class="color-meta"><small>${mapColors[key]}</small><b></b></span>
      <span class="color-caret" aria-hidden="true">▾</span></button>`;
  }
  function syncMapColor(key) {
    const btn = $(`[data-map-color="${key}"]`);
    const value = pickerTargetInitialHex(key);
    btn.querySelector('.color-chip').style.background = value;
    btn.querySelector('b').textContent = key === 'frameColor' && !state.frame.color ? 'По стилю' : value.toUpperCase();
  }
  const TEMPLATE = `
<dialog id="mapExportDialog" aria-labelledby="mapExportHeading">
  <div class="mx-head">
    <div class="mx-head-text"><h2 id="mapExportHeading">Экспорт карты</h2><span class="mx-meta" id="mapExportMeta"></span></div>
    <span class="mx-status" id="mapExportStatus" role="status">Готово</span>
    <button type="button" class="mx-icon-btn" id="mapExportClose" aria-label="Закрыть" title="Закрыть">×</button>
  </div>
  <div class="mx-body">
    <section class="mx-preview" aria-label="Предпросмотр карты">
      <div class="mx-toolbar">
        <div class="mx-toolbar-left">
          <div class="seg seg-small" id="mapExportCameraSeg" role="group" aria-label="Вид камеры" title="Экспорт всегда ориентирован на север">
            <button type="button" data-mx-camera="top" aria-pressed="true">2D</button>
            <button type="button" data-mx-camera="tilt" aria-pressed="false">3D-рельеф</button>
          </div>
          <span class="mx-north-pill" id="mapExportNorthNote">Север сверху</span>
        </div>
        <div class="mx-toolbar-right">
          <button type="button" class="mx-tool-btn" id="mapExportLegendEditor">Редактор легенды</button>
          <button type="button" class="mx-tool-btn" id="mapExportResetLayout" title="Вернуть объекты на места стиля" hidden>↺ Сбросить положение</button>
          <button type="button" class="mx-tool-btn" id="mapExportRefresh">↻ Обновить вид</button>
        </div>
      </div>
      <div class="mx-stage" id="mapExportStage">
        <span class="mx-tile-badge" id="mapExportTileBadge">Локальный снимок</span>
        <div class="mx-zoom" role="group" aria-label="Масштаб листа в редакторе">
          <button type="button" id="mapExportZoomIn" aria-label="Приблизить лист" title="Приблизить лист">+</button>
          <button type="button" id="mapExportZoomFit" aria-label="Вписать лист" title="Вписать лист">100%</button>
          <button type="button" id="mapExportZoomOut" aria-label="Отдалить лист" title="Отдалить лист" disabled>−</button>
        </div>
        <canvas id="mapExportPreview" width="0" height="0" role="img" aria-label="Предпросмотр листа карты. Перетаскивайте объекты; привязка к сетке и краям."></canvas>
        <div class="mx-loading" id="mapExportLoading" hidden><span class="mx-loading-pill"><i class="mx-spinner" aria-hidden="true"></i><span id="mapExportLoadingText">Захват вида…</span></span></div>
      </div>
      <div class="mx-under">
        <div class="mx-chips" role="group" aria-label="Объекты и направляющие на листе">
          <button type="button" class="chip icon-chip" data-mx-toggle="frame" aria-pressed="true" title="Рамка: показать или скрыть" aria-label="Рамка">${iconSvg('frame')}</button>
          <button type="button" class="chip icon-chip" data-mx-toggle="title" aria-pressed="true" title="Название и подписи: показать или скрыть" aria-label="Название и подписи">${iconSvg('title')}</button>
          <button type="button" class="chip icon-chip" data-mx-toggle="legend" aria-pressed="true" title="Легенда: показать или скрыть" aria-label="Легенда">${iconSvg('legend')}</button>
          <button type="button" class="chip icon-chip" data-mx-toggle="scale" aria-pressed="true" title="Масштаб: показать или скрыть" aria-label="Масштаб">${iconSvg('scale')}</button>
          <button type="button" class="chip icon-chip" data-mx-toggle="north" aria-pressed="true" title="Север: показать или скрыть" aria-label="Север">${iconSvg('north')}</button>
          <span class="chip-sep" aria-hidden="true"></span>
            <button type="button" class="chip icon-chip" data-mx-toggle="mag" aria-pressed="false" title="Магнитная сетка WMM2025: изогоны и стрелка" aria-label="Магнитная сетка"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v8a5 5 0 0 0 10 0V4h-3.5v8a1.5 1.5 0 0 1-3 0V4H7Z"/><path d="M7 8h3.5M13.5 8H17" opacity=".55"/></svg></button>
          <button type="button" class="chip icon-chip" data-mx-toggle="grid" aria-pressed="false" title="Сетка 5 мм: показать и включить привязку" aria-label="Сетка 5 мм">${iconSvg('grid')}</button>
        </div>
        <span class="mx-hint">Края и центры · Alt — без привязки</span>
      </div>
    </section>

    <div class="mx-side" role="complementary" aria-label="Настройки экспорта">
      <div class="mx-tabs" id="mapExportTabs" role="tablist" aria-label="Настройки экспорта">
        <button type="button" role="tab" id="mapExportTabStyle" data-mx-tab="style" aria-selected="true" aria-controls="mapExportPanelStyle">Стиль</button>
        <button type="button" role="tab" id="mapExportTabSheet" data-mx-tab="sheet" aria-selected="false" aria-controls="mapExportPanelSheet" tabindex="-1">Лист</button>
        <button type="button" role="tab" id="mapExportTabMap" data-mx-tab="map" aria-selected="false" aria-controls="mapExportPanelMap" tabindex="-1">Карта</button>
        <button type="button" role="tab" id="mapExportTabText" data-mx-tab="text" aria-selected="false" aria-controls="mapExportPanelText" tabindex="-1">Подписи</button>
        <button type="button" role="tab" id="mapExportTabObject" data-mx-tab="object" aria-selected="false" aria-controls="mapExportPanelObject" tabindex="-1">Объект</button>
      </div>

      <div class="mx-panel" id="mapExportPanelStyle" role="tabpanel" aria-labelledby="mapExportTabStyle" data-mx-panel="style">
        <div class="style-grid" id="mapExportStyleGrid" role="group" aria-label="Стиль оформления"></div>
        <div class="paper-block">
          <button type="button" class="color-trigger" id="mapExportPaperPick" aria-haspopup="dialog" aria-expanded="false" title="Выбрать цвет бумаги">
            <span class="color-chip" id="mapExportPaperChip"></span>
            <span class="color-meta"><small>Бумага</small><b id="mapExportPaperHex">#FFFFFF</b></span>
            <span class="color-caret" aria-hidden="true">▾</span>
          </button>
          <button type="button" class="link-btn" id="mapExportPaperReset" hidden>Сброс к цвету стиля</button>
        </div>
        <div class="mx-field">
          <label class="field-head" for="mapExportTint"><span>Тонирование карты</span><output id="mapExportTintOut">0%</output></label>
          <input type="range" id="mapExportTint" min="0" max="100" step="5" value="0">
          <p class="hint">0% — цвета снимка как есть; ползунок применяет тонировку стиля.</p>
        </div>
        <p class="hint">Нажмите на объект на листе или вкладку «Объект», чтобы настроить его.</p>
      </div>

      <div class="mx-panel" id="mapExportPanelSheet" role="tabpanel" aria-labelledby="mapExportTabSheet" data-mx-panel="sheet" hidden>
        <div class="grid-3">
          <div class="mx-field"><label for="mapExportFormat">Формат</label>
            <select id="mapExportFormat"><option value="A3">A3 · 297×420</option><option value="A4">A4 · 210×297</option><option value="A5">A5 · 148×210</option><option value="Letter">Letter · 216×279</option></select>
          </div>
          <div class="mx-field"><label for="mapExportDpi">DPI</label>
            <select id="mapExportDpi">${DPI_PRESETS.map(n => `<option value="${n}">${n}</option>`).join('')}<option value="custom">Свой</option></select>
          </div>
          <div class="mx-field"><label for="mapExportOrientation">Ориентация</label>
            <select id="mapExportOrientation"><option value="portrait">Книжная</option><option value="landscape">Альбомная</option></select>
          </div>
        </div>
        <div class="mx-field" id="mapExportDpiWrap" hidden>
          <label for="mapExportCustomDpi">Свой DPI · целое число от 72 до 600</label>
          <input type="number" id="mapExportCustomDpi" min="72" max="600" step="1">
        </div>
        <div class="mx-field">
          <span class="field-head"><span>Поля карты, мм</span><span class="hint-inline">с любой стороны</span></span>
          <div class="margins-grid">
            <label>Сверху<input type="number" id="mapExportMarginTop" min="0" max="100" step="1" value="12" aria-label="Поле сверху, мм"></label>
            <label>Справа<input type="number" id="mapExportMarginRight" min="0" max="100" step="1" value="12" aria-label="Поле справа, мм"></label>
            <label>Снизу<input type="number" id="mapExportMarginBottom" min="0" max="100" step="1" value="12" aria-label="Поле снизу, мм"></label>
            <label>Слева<input type="number" id="mapExportMarginLeft" min="0" max="100" step="1" value="12" aria-label="Поле слева, мм"></label>
          </div>
        </div>
        <details class="mx-fold" id="mapExportFrameFold">
          <summary><span>Координатная рамка</span><span class="fold-meta" id="mapExportFrameSummary">1 линия</span></summary>
          <div class="fold-body">
            <div class="grid-2">
              <div class="mx-field"><label for="mapExportFrameLines">Линии рамки</label>
                <select id="mapExportFrameLines"><option value="1">Одинарная</option><option value="2">Двойная</option><option value="3">Тройная</option></select>
              </div>
              ${colorButton('frameColor')}
            </div>
            <div class="obj-toggles">
              <label class="mx-check"><input type="checkbox" id="mapExportFrameMinute"><span>Минутная ч/б (Генштаб)</span></label>
              <label class="mx-check"><input type="checkbox" id="mapExportFrameSubdiv" checked><span>Промежуточные деления</span></label>
              <label class="mx-check"><input type="checkbox" id="mapExportFrameCorners"><span>Угловые координаты</span></label>
              <label class="mx-check"><input type="checkbox" id="mapExportFrameLabelsAll"><span>Подписи со всех 4 сторон</span></label>
              <label class="mx-check"><input type="checkbox" id="mapExportFrameNeighbors"><span>Соседние листы</span></label>
            </div>
            <div class="mx-field"><label for="mapExportFrameNomenclature">Номенклатура листа</label><input type="text" id="mapExportFrameNomenclature" maxlength="24" autocomplete="off" placeholder="N-37-144"></div>
            <div class="grid-2">
              <div class="mx-field"><label class="field-head" for="mapExportFrameWidth"><span>Толщина линии</span><output id="mapExportFrameWidthOut">0,5 мм</output></label><input type="range" id="mapExportFrameWidth" min="0.2" max="2" step="0.1" value="0.5"></div>
              <div class="mx-field"><label class="field-head" for="mapExportFrameInset" title="Минус — на поля листа, плюс — внутрь карты"><span>Отступ рамки</span><output id="mapExportFrameInsetOut">0 мм</output></label><input type="range" id="mapExportFrameInset" title="Минус — наружу, плюс — внутрь" min="-${FRAME_INSET_LIMIT}" max="${FRAME_INSET_LIMIT}" step="0.5" value="0"></div>
            </div>
            <div class="mx-field"><label class="field-head" for="mapExportFrameGap"><span>Зазор между линиями</span><output id="mapExportFrameGapOut">1,5 мм</output></label><input type="range" id="mapExportFrameGap" min="0.8" max="5" step="0.1" value="1.5"></div>
          </div>
        </details>
        <details class="mx-fold" id="mapExportPositionFold">
          <summary><span>Положение карты</span><span class="fold-meta" id="mapExportPosSummary">100% · по центру</span></summary>
          <div class="fold-body">
            <div class="mx-field"><label class="field-head" for="mapExportShiftX"><span>Сдвиг по горизонтали</span><output id="mapExportShiftXOut">0%</output></label><input type="range" id="mapExportShiftX" min="-100" max="100" step="1" value="0"></div>
            <div class="mx-field"><label class="field-head" for="mapExportShiftY"><span>Сдвиг по вертикали</span><output id="mapExportShiftYOut">0%</output></label><input type="range" id="mapExportShiftY" min="-100" max="100" step="1" value="0"></div>
            <div class="mx-field"><label class="field-head" for="mapExportMapScale"><span>Масштаб карты</span><output id="mapExportMapScaleOut">100%</output></label><input type="range" id="mapExportMapScale" min="1" max="3" step="0.05" value="1"></div>
            <button type="button" class="link-btn" id="mapExportResetMap">Вернуть карту по центру</button>
            <div class="obj-toggles">
              <label class="mx-check"><input type="checkbox" id="mapExportOverflow"><span>Декоративный выход объектов за рамку</span></label>
            </div>
            <div class="mx-field"><label class="field-head" for="mapExportOverflowOffset"><span>Выход за рамку, мм</span><output id="mapExportOverflowOffsetOut">10 мм</output></label><input type="range" id="mapExportOverflowOffset" min="0" max="25" step="1" value="10"></div>
          </div>
        </details>
      </div>

      <div class="mx-panel" id="mapExportPanelMap" role="tabpanel" aria-labelledby="mapExportTabMap" data-mx-panel="map" hidden>
        <div class="seg seg-wide" role="group" aria-label="Настройки карты">
          <button type="button" id="mapExportProjectionTab" aria-controls="mapExportProjectionPane" aria-pressed="true">Проекция</button>
          <button type="button" id="mapExportTilesTab" aria-controls="mapExportTilesPane" aria-pressed="false">Тайлы</button>
          <button type="button" id="mapExportGridTab" aria-controls="mapExportGridPane" aria-pressed="false">Сетка</button>
        </div>
        <div id="mapExportProjectionPane" class="mx-map-pane">
          <div class="mx-field"><label for="mapExportProjection">Картографическая проекция</label>
            <select id="mapExportProjection">${Object.entries(GeoLoomProj.names).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select>
          </div>
          <div class="mx-field" id="mapExportSystemWrap" hidden><label for="mapExportSystem">Система координат</label>
            <select id="mapExportSystem"><option value="utm">UTM</option><option value="gk">Гаусс–Крюгер</option></select>
          </div>
          <p class="hint" id="mapExportProjectionHint" role="status"></p>
          <p class="hint">Проекция применяется к снимку вместе с подписями карты. Охват подбирается по доступной области снимка.</p>
        </div>
        <div id="mapExportTilesPane" class="mx-map-pane" hidden>
          <label class="mx-check"><input id="mapExportTilesOn" type="checkbox"><span>Загружать реальные тайлы</span></label>
          <div class="mx-field">
            <label class="field-head" for="mapExportLOD"><span>Детализация (LOD)</span><output id="mapExportLODOut">Авто</output></label>
            <input id="mapExportLOD" type="range" min="0" max="19" step="1">
          </div>
          <button type="button" id="mapExportPrintLOD">Подобрать для PNG</button>
          <button type="button" id="mapExportTileConfirm" hidden>Подтвердить загрузку</button>
          <button type="button" id="mapExportTileStop" hidden>Остановить загрузку</button>
          <progress id="mapExportTileProgress" value="0" max="1" aria-label="Загрузка тайлов"></progress>
          <p id="mapExportTileStatus" class="hint" role="status"></p>
          <div id="mapExportDetailView" hidden>
            <p class="hint">Фрагмент снимка 1:1 · наведите курсор на карту</p>
            <canvas id="mapExportDetail" width="216" height="132" aria-label="Детали загруженной карты"></canvas>
          </div>
          <p class="hint">«Подобрать для PNG» учитывает размер карты на листе и DPI. Векторные объекты и подписи сохраняют масштаб карты. Границы карты сохраняются. Свыше 128 тайлов — только после подтверждения. До 1 024 тайлов на растровый источник. Для спутника лимит 64 МиБ. Слои используют свой предел детализации. Для «Улиц» доступны векторные тайлы до z14. Для спутника выше z14 используется Esri.</p>
        </div>
        <div id="mapExportGridPane" class="mx-map-pane" hidden>
        <p class="hint">Пунктирные изогоны соединяют точки с одинаковым магнитным склонением.</p>
        <label class="mx-check"><input type="checkbox" id="mapExportMapGrid"><span>Сетка и координаты</span></label>
        <label class="mx-check"><input type="checkbox" id="mapExportMag"><span>Изогоны WMM2025</span></label>
        <label class="mx-check"><input type="checkbox" id="mapExportMagMeridians"><span>Магнитные меридианы</span></label>
        <p class="hint" id="mapExportGridHint" role="status"></p>
        <div class="grid-2">
          <div class="mx-field"><label for="mapExportGridMode">Тип сетки</label>
            <select id="mapExportGridMode"><option value="geo">Географическая градусная</option><option value="rect">Прямоугольная километровая</option><option value="utm">UTM</option><option value="gk">Гаусса–Крюгера</option></select>
          </div>
          <div class="mx-field"><label for="mapExportGridStyle">Линии</label>
            <select id="mapExportGridStyle"><option value="solid">Сплошные</option><option value="dashed">Пунктир</option><option value="cross">Перекрестия</option></select>
          </div>
        </div>
        <div class="grid-2">
          <div class="mx-field"><label for="mapExportGridFormat">Формат координат</label>
            <select id="mapExportGridFormat"><option value="dd">DD · 42,5°</option><option value="dms">DMS · 42°30′00″</option><option value="ddm">DDM · 42°30,0′</option></select>
          </div>
          <div class="mx-field"><label for="mapExportGridLabelPos">Подписи сетки</label>
            <select id="mapExportGridLabelPos"><option value="top-left">Сверху и слева</option><option value="all">Со всех 4 сторон</option></select>
          </div>
        </div>
        <div class="grid-2" id="mapExportGridGeostepRow">
          <div class="mx-field"><label for="mapExportGridStepLon">Шаг по долготе, °</label><input type="number" id="mapExportGridStepLon" min="0" max="30" step="0.1" value="0" title="0 — автоматический шаг"></div>
          <div class="mx-field"><label for="mapExportGridStepLat">Шаг по широте, °</label><input type="number" id="mapExportGridStepLat" min="0" max="30" step="0.1" value="0" title="0 — автоматический шаг"></div>
        </div>
        <div class="mx-field" id="mapExportGridMeterStepWrap" hidden><label for="mapExportGridStepMeters">Шаг сетки, км</label><input type="number" id="mapExportGridStepMeters" min="1" max="500" step="1" value="50"></div>
        <div class="mx-field"><label class="field-head" for="mapExportGridRotation"><span>Поворот подписей</span><output id="mapExportGridRotationOut">0°</output></label><input type="range" id="mapExportGridRotation" min="-90" max="90" step="5" value="0"></div>
        <p class="hint">До 45° — все подписи, больше — только боковые. Шаг 0 — авто.</p>
        <fieldset class="mx-grid-paint"><legend>Стиль линий</legend>
          <div class="grid-2">
            ${colorButton('lineColor')}
            <div class="mx-field"><label for="mx-lineWidth">Толщина, мм</label><input type="number" id="mx-lineWidth" min="0.05" max="2" step="0.01"></div>
          </div>
          <label class="field-head" for="mx-opacity">Непрозрачность<output id="mx-opacityOut"></output></label>
          <input type="range" id="mx-opacity" min="0" max="100">
          <label class="mx-check"><input type="checkbox" id="mx-outline">Тёмная обводка</label>
        </fieldset>
        <fieldset class="mx-grid-paint"><legend>Стиль подписей</legend>
          <label class="mx-check"><input type="checkbox" id="mx-customText">Свои цвета вместо автоматических</label>
          <div class="grid-2">
            ${colorButton('textColor')}
            ${colorButton('haloColor')}
          </div>
          <label class="field-head" for="mx-haloWidth">Ширина ореола<output id="mx-haloWidthOut"></output></label>
          <input type="range" id="mx-haloWidth" min="0" max="2" step="0.05">
        </fieldset>
        <button type="button" id="mx-resetPaint">Сбросить оформление сетки</button>
        </div>
      </div>

      <div class="mx-panel" id="mapExportPanelText" role="tabpanel" aria-labelledby="mapExportTabText" data-mx-panel="text" hidden>
        <label class="mx-check"><input id="mapExportPlaceNames" type="checkbox" checked><span>Города и географические названия</span></label>
        <p class="hint">GeoNames и OpenStreetMap. Набор названий зависит от масштаба и покрытия.</p>
        <div class="mx-field"><label for="mapExportTitle">Заголовок</label><input type="text" id="mapExportTitle" maxlength="120" autocomplete="off" placeholder="Например: Окрестности озера"></div>
        <div class="mx-field"><label for="mapExportSubtitle">Подзаголовок</label><input type="text" id="mapExportSubtitle" maxlength="120" autocomplete="off" placeholder="Краткое описание или район"></div>
        <div class="mx-field"><label for="mapExportAuthor">Автор и дата</label><input type="text" id="mapExportAuthor" maxlength="120" autocomplete="off" placeholder="Имя · дата"></div>
        <details class="mx-fold" id="mapExportCoordTextFold">
          <summary><span>Координатные подписи</span><span class="fold-meta">шрифт · вынос</span></summary>
          <div class="fold-body">
            <label class="mx-check"><input type="checkbox" id="mapExportCoordGridToggle" checked><span>Подписи и сетка координат</span></label>
            <div class="mx-field"><label class="field-head" for="mapExportCoordFont"><span>Размер подписей</span><output id="mapExportCoordFontOut">3,2 мм</output></label><input type="range" id="mapExportCoordFont" min="1.2" max="5" step="0.1" value="3.2"></div>
            <div class="grid-2">
              <div class="mx-field"><label for="mapExportCoordFontFamily">Шрифт</label>
                <select id="mapExportCoordFontFamily"><option value="auto">Как в стиле</option><option value="sans">Без засечек</option><option value="serif">С засечками</option><option value="mono">Моноширинный</option><option value="cond">Узкий</option></select>
              </div>
              <div class="mx-field"><label for="mapExportCoordWeight">Насыщенность</label>
                <select id="mapExportCoordWeight"><option value="400">Обычная</option><option value="600">Полужирная</option><option value="700">Жирная</option></select>
              </div>
            </div>
            <div class="mx-field"><span>Положение подписей</span>
              <div class="seg seg-wide" id="mapExportCoordPlaceSeg" role="group" aria-label="Положение подписей координат">
                <button type="button" data-mx-coord-place="inside" aria-pressed="true">Внутри карты</button>
                <button type="button" data-mx-coord-place="frame" aria-pressed="false">На рамке</button>
              </div>
            </div>
            <div class="grid-2">
              <div class="mx-field"><label class="field-head" for="mapExportCoordOffsetX"><span>Сдвиг X</span><output id="mapExportCoordOffsetXOut">0 мм</output></label><input type="range" id="mapExportCoordOffsetX" min="-40" max="40" step="0.5" value="0"></div>
              <div class="mx-field"><label class="field-head" for="mapExportCoordOffsetY"><span>Сдвиг Y</span><output id="mapExportCoordOffsetYOut">0 мм</output></label><input type="range" id="mapExportCoordOffsetY" min="-40" max="40" step="0.5" value="0"></div>
            </div>
            <p class="hint">«На рамке» выносит широту и долготу в поля; X/Y сдвигают подписи произвольно.</p>
          </div>
        </details>
      </div>

      <div class="mx-panel" id="mapExportPanelObject" role="tabpanel" aria-labelledby="mapExportTabObject" data-mx-panel="object" hidden>
        <div id="mapExportObjectEmpty" class="object-empty"><strong>Настройки объекта</strong><span>Выберите объект на листе или кнопкой ниже.</span></div>
        <div class="object-pick" id="mapExportObjectPick" role="group" aria-label="Объекты на листе">
          <button type="button" data-mx-select="title" aria-label="Название" title="Название">${iconSvg('title')}</button>
          <button type="button" data-mx-select="legend" aria-label="Легенда" title="Легенда">${iconSvg('legend')}</button>
          <button type="button" data-mx-select="scale" aria-label="Масштаб" title="Масштаб">${iconSvg('scale')}</button>
          <button type="button" data-mx-select="north" aria-label="Север" title="Север">${iconSvg('north')}</button>
          <button type="button" data-mx-select="watermark" aria-label="Логотип" title="Логотип">${iconSvg('watermark')}</button>
        </div>
        <div id="mapExportObjectProps" hidden>
          <div class="obj-head"><strong id="mapExportObjName"></strong><span id="mapExportObjMeta"></span><button type="button" class="link-btn" id="mapExportObjReset">Сбросить</button></div>
          <div class="obj-quick">
            <label class="mx-check"><input type="checkbox" id="mapExportObjVisible" checked><span>Виден</span></label>
            <label class="mx-check"><input type="checkbox" id="mapExportObjLock"><span>Закрепить</span></label>
            <div class="obj-zbtns"><button type="button" class="mini-btn" id="mapExportObjBack" title="Опустить объект ниже">↓ слой</button><button type="button" class="mini-btn" id="mapExportObjFront" title="Поднять объект выше">↑ слой</button></div>
          </div>
          <div class="obj-align-grid" role="group" aria-label="Выровнять объект по рамке карты">
            <button type="button" data-mx-align="left" title="По левому краю рамки" aria-label="По левому краю">⇤</button>
            <button type="button" data-mx-align="hcenter" title="По центру рамки" aria-label="По центру">↔</button>
            <button type="button" data-mx-align="right" title="По правому краю рамки" aria-label="По правому краю">⇥</button>
            <button type="button" data-mx-align="top" title="По верхнему краю рамки" aria-label="По верхнему краю">⤒</button>
            <button type="button" data-mx-align="vcenter" title="По середине рамки" aria-label="По середине">↕</button>
            <button type="button" data-mx-align="bottom" title="По нижнему краю рамки" aria-label="По нижнему краю">⤓</button>
          </div>
          <div class="mx-field" id="mapExportObjRadiusWrap"><label class="field-head" for="mapExportObjRadius"><span>Скругление углов</span><output id="mapExportObjRadiusOut">0,3 мм</output></label><input type="range" id="mapExportObjRadius" min="0" max="8" step="0.1" value="0.3"></div>
          <div class="mx-field"><label class="field-head" for="mapExportObjScale"><span>Размер объекта</span><output id="mapExportObjScaleOut">100%</output></label><input type="range" id="mapExportObjScale" min="55" max="240" step="5" value="100"></div>
          <div class="mx-field"><span class="field-head"><span>Положение X / Y, мм</span></span><div class="xy-row"><input type="number" id="mapExportObjX" min="0" step="0.5" aria-label="X, мм" title="X, мм"><input type="number" id="mapExportObjY" min="0" step="0.5" aria-label="Y, мм" title="Y, мм"></div></div>
          <details class="mx-subfold" id="mapExportObjAppearanceFold">
            <summary><span>Оформление</span><span class="fold-meta">цвет · шрифт</span></summary>
            <div class="fold-body">
              <div class="obj-toggles">
                <label class="mx-check" id="mapExportObjFillWrap"><input type="checkbox" id="mapExportObjFill" checked><span>Подложка</span></label>
                <label class="mx-check" id="mapExportObjBorderWrap"><input type="checkbox" id="mapExportObjBorder" checked><span>Рамка</span></label>
                <label class="mx-check" id="mapExportObjAccentWrap"><input type="checkbox" id="mapExportObjAccent" checked><span>Акцент</span></label>
              </div>
              <div class="mx-field" id="mapExportObjInkWrap"><span class="field-head"><span>Цвет текста / знака</span></span><div class="mini-swatches" id="mapExportObjInkRow" role="group" aria-label="Цвет текста или знака"></div></div>
              <div class="mx-field" id="mapExportObjAccentColorWrap"><span class="field-head"><span>Цвет акцента</span></span><div class="mini-swatches" id="mapExportObjAccentRow" role="group" aria-label="Цвет акцента"></div></div>
              <div class="mx-field" id="mapExportObjFontWrap"><span class="field-head"><span>Шрифт и кегль</span><span class="hint-inline">внутри блока</span></span>
                <div class="grid-2">
                  <select id="mapExportObjFontFamily" aria-label="Семейство шрифта"><option value="auto">Как в стиле</option><option value="sans">Без засечек</option><option value="serif">С засечками</option><option value="mono">Моноширинный</option><option value="cond">Узкий</option></select>
                  <input type="range" id="mapExportObjFontScale" min="70" max="160" step="5" value="100" aria-label="Размер текста внутри объекта" title="Размер текста внутри объекта">
                </div>
                <span class="hint-inline" id="mapExportObjFontScaleOut">Кегль 100%</span>
              </div>
            </div>
          </details>
          <details class="mx-subfold" id="mapExportObjContentFold">
            <summary><span>Содержимое и параметры</span><span class="fold-meta">для выбранного объекта</span></summary>
            <div class="fold-body">
              <div class="obj-specific" data-mx-obj-only="title">
                <div class="obj-subhead">Заголовок</div>
                <div class="grid-2">
                  <div class="mx-field"><label for="mapExportObjTitleWeight">Насыщенность</label><select id="mapExportObjTitleWeight"><option value="auto">Как в стиле</option><option value="regular">Обычная</option><option value="bold">Жирная</option></select></div>
                  <div class="mx-field"><label for="mapExportObjTitleAlign">Выравнивание</label><select id="mapExportObjTitleAlign"><option value="auto">Как в стиле</option><option value="left">Слева</option><option value="center">По центру</option><option value="right">Справа</option></select></div>
                </div>
                <div class="obj-toggles">
                  <label class="mx-check"><input type="checkbox" id="mapExportObjTitleItalic"><span>Курсив</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportObjTitleUpper"><span>Заглавные</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportObjTitleSub" checked><span>Подзаголовок</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportObjTitleAuthor" checked><span>Автор и дата</span></label>
                </div>
              </div>
              <div class="obj-specific" data-mx-obj-only="legend" hidden>
                <div class="obj-subhead">Легенда</div>
                <div class="grid-2">
                  <div class="mx-field"><label for="mapExportObjLegendDensity">Плотность</label><select id="mapExportObjLegendDensity"><option value="compact">Компактно</option><option value="normal">Обычная</option><option value="spacious">Просторно</option></select></div>
                  <div class="mx-field"><label class="field-head" for="mapExportObjLegendTitleScale"><span>Заголовок</span><output id="mapExportObjLegendTitleScaleOut">100%</output></label><input type="range" id="mapExportObjLegendTitleScale" min="70" max="150" step="5" value="100"></div>
                </div>
                <div id="mapExportLegendItemsWrap"><div class="obj-subhead">Элементы легенды</div><div id="mapExportLegendItemsList" class="legend-order"></div>
                  <label class="mx-check"><input type="checkbox" id="mapExportLegendTitleToggle" checked><span>Заголовок «Легенда»</span></label>
                </div>
              </div>
              <div class="obj-specific" data-mx-obj-only="scale" hidden>
                <div class="obj-subhead">Масштаб</div>
                <div class="obj-toggles">
                  <label class="mx-check"><input type="checkbox" id="mapExportObjScaleNumeric" checked><span>Численный 1:N</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportObjScaleNamed"><span>Именованный</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportObjScaleLinear" checked><span>Линейный</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportObjScaleTransverse"><span>Поперечный</span></label>
                </div>
                <div class="mx-field"><label class="field-head" for="mapExportScaleManualDenom"><span>Свой знаменатель 1:N</span><span class="hint-inline">0 — авто</span></label><input type="number" id="mapExportScaleManualDenom" min="0" max="80000000" step="1000" value="0"><span class="hint-inline" id="mapExportScaleAutoInfo">Авто по геометрии карты</span></div>
                <div class="obj-subhead">Шкалы единиц одновременно</div>
                <div class="obj-toggles">
                  <label class="mx-check"><input type="checkbox" id="mapExportScaleUnitM"><span>Метры</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportScaleUnitKm" checked><span>Километры</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportScaleUnitFt"><span>Футы</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportScaleUnitMi"><span>Мили</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportScaleUnitNmi"><span>Морские мили</span></label>
                </div>
                <div class="grid-2">
                  <div class="mx-field"><label for="mapExportObjScaleStyle">Стиль шкалы</label><select id="mapExportObjScaleStyle"><option value="segmented">Контрастные секции</option><option value="solid">Сплошная</option><option value="gradient">Градиент</option></select></div>
                  <div class="mx-field"><label class="field-head" for="mapExportObjScaleSegments"><span>Секций</span><output id="mapExportObjScaleSegmentsOut">3</output></label><input type="range" id="mapExportObjScaleSegments" min="2" max="8" step="1" value="3"></div>
                </div>
                <div class="obj-toggles">
                  <label class="mx-check"><input type="checkbox" id="mapExportObjScaleLabels" checked><span>Подписи</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportObjScaleTicks" checked><span>Деления</span></label>
                </div>
              </div>
              <div class="obj-specific" data-mx-obj-only="north" hidden>
                <div class="obj-subhead">Ориентирование и север</div>
                <div class="mx-field"><label for="mapExportObjNorthVariant">Форма указателя</label>
                  <select id="mapExportObjNorthVariant"><option value="auto">Как в стиле</option><option value="arrow">Стрелка севера</option><option value="rose">Роза ветров</option><option value="minimal">Только стрелка без круга</option><option value="triad">Схема трёх северов</option></select>
                </div>
                <div class="obj-toggles">
                  <label class="mx-check"><input type="checkbox" id="mapExportObjNorthTrue" checked><span>Истинный</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportObjNorthMag"><span>Магнитная сетка</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportObjNorthMagnetic" checked><span>Магнитный</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportObjNorthGrid"><span>Сеточный</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportObjNorthDiagram"><span>Схема направлений</span></label>
                </div>
                <div class="obj-toggles">
                  <label class="mx-check"><input type="checkbox" id="mapExportObjNorthRing" checked><span>Окружность</span></label>
                  <label class="mx-check"><input type="checkbox" id="mapExportObjNorthLetter" checked><span>Буква N</span></label>
                </div>
                <div class="mag-readout"><span>Склонение (WMM2025)</span><strong id="mapExportMagValue">+0,0° В</strong></div>
                <div class="mag-readout"><span>Сходимость меридианов</span><strong id="mapExportConvValue">+0,0°</strong></div>
                <p class="hint" id="mapExportMagNote">WMM2025 · рассчитывается по координатам и дате.</p>
              </div>
              <div class="obj-specific" data-mx-obj-only="watermark" hidden>
                <div class="obj-subhead">Логотип GeoLoom</div>
                <div class="mx-field"><label class="field-head" for="mapExportObjWatermarkLogo"><span>Размер знака</span><output id="mapExportObjWatermarkLogoOut">100%</output></label><input type="range" id="mapExportObjWatermarkLogo" min="70" max="140" step="5" value="100"></div>
                <p class="hint">Фирменный знак GeoLoom; атрибуция источников обязательна на каждом листе.</p>
              </div>
            </div>
          </details>
        </div>
      </div>
    </div>
  </div>

  <div class="color-pop" id="mapExportColorPop" role="dialog" aria-label="Выбор цвета" hidden>
    <div class="cp-title" id="mapExportColorTitle">Цвет</div>
    <div class="color-swatches" id="mapExportColorSwatches" role="group" aria-label="Образцы"></div>
    <div class="cp-code">
      <button type="button" class="cp-more" id="mapExportColorMore" aria-expanded="false">Свой цвет <span class="cp-chev" aria-hidden="true">⌄</span></button>
      <div class="cp-preview-row"><span class="cp-preview" id="mapExportColorPreview" aria-hidden="true"></span><input type="text" id="mapExportColorHex" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Код HEX"></div>
    </div>
    <div class="cp-hsv" id="mapExportColorHsv" hidden>
      <div class="cp-sv" id="mapExportColorSv" tabindex="0" role="group" aria-label="Насыщенность и яркость"><span class="cp-sv-thumb" id="mapExportColorSvThumb"></span></div>
      <input type="range" id="mapExportColorHue" class="cp-hue" min="0" max="359" step="1" aria-label="Оттенок">
    </div>
    <div class="cp-actions">
      <div class="cp-actions-left"><button type="button" class="cp-auto" id="mapExportColorAuto" hidden>Как в стиле</button><button type="button" class="cp-cancel" id="mapExportColorCancel">Отмена</button></div>
      <button type="button" class="cp-apply" id="mapExportColorApply">Применить</button>
    </div>
  </div>

  <div class="mx-foot">
    <div class="foot-note" tabindex="0">
      <span class="info-i" aria-hidden="true">i</span>
      <span id="mapExportNotice">Только видимые слои · личного использования · атрибуция обязательна</span>
      <div class="foot-pop" role="tooltip">Сохраняется композиция текущего вида для личного использования. В экспорт и его легенду попадают только видимые слои. Атрибуция источников обязательна; исходные тайлы не выгружаются.</div>
    </div>
    <div class="foot-actions">
      <button type="button" class="ghost-btn" id="mapExportCancel">Отмена</button>
      <button type="button" class="primary-btn" id="mapExportDownload" disabled>Скачать PNG</button>
    </div>
  </div>
</dialog>`;
  function buildDom() {
    if (dom) return dom;
    const holder = document.createElement('div');
    holder.innerHTML = TEMPLATE;
    const dialog = holder.firstElementChild;
    document.body.append(dialog);
    const q = sel => dialog.querySelector(sel);
    dom = {
      dialog, tileBadge: q('#mapExportTileBadge'), projectionHint: q('#mapExportProjectionHint'), gridHint: q('#mapExportGridHint'), preview: q('#mapExportPreview'), stage: q('#mapExportStage'), loading: q('#mapExportLoading'), loadingText: q('#mapExportLoadingText'),
      status: q('#mapExportStatus'), meta: q('#mapExportMeta'), refresh: q('#mapExportRefresh'), download: q('#mapExportDownload'), cancel: q('#mapExportCancel'),
      close: q('#mapExportClose'), resetLayout: q('#mapExportResetLayout'), colorPop: q('#mapExportColorPop')
    };
    colorPop = dom.colorPop;
    dialog.addEventListener('cancel', e => { if (!colorPop.hidden) { e.preventDefault(); closeColorPicker(false); } });
    dialog.addEventListener('close', onDialogClose);
    dialog.addEventListener('toggle', event => {
      const fold = event.target;
      if (!fold.matches('details[open]') || !fold.offsetHeight) return;
      const panel = fold.closest('.mx-panel');
      if (!panel) return;
      const scroller = getComputedStyle(panel).overflowY === 'visible' ? panel.closest('.mx-body') : panel;
      const bounds = scroller.getBoundingClientRect(), box = fold.getBoundingClientRect();
      const top = box.top - bounds.top - 8;
      scroller.scrollTop += Math.min(top, Math.max(0, box.bottom - bounds.bottom + 8));
    }, true);
    dialog.addEventListener('click', e => { if (e.target !== dialog) return; const r = dialog.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close(); });
    initStyleTiles(); initColorPicker(); bindEvents(); syncControls(); updateMeta(); render();
    return dom;
  }

  // ---------- preview rendering ----------
  function updateMeta() {
    if (!dom) return;
    const p = pxDims();
    dom.meta.textContent = `${state.format} · ${ORIENT_LABEL[state.orientation]} · ${state.dpi} dpi · ${p.w} × ${p.h} px`;
  }
  function render() {
    if (!dom || !dom.dialog.open) return;
    if (plannedFootprint && plannedFootprint !== footprintKey() && snapshot) {
      plannedFootprint = '';
      if ((snapshot?.tiles && (snapshot.tiles.cropped || state.tileZoom == null)) || !$('#mapExportTileConfirm').hidden) {
        tilesEnabled = true; queueTiles(); return;
      }
    }
    const dims = pageDims(), ratio = dims.w / dims.h;
    // Redraw from the captured raster instead of magnifying the fit preview.
    const long = snapshot?.tiles ? Math.round(1500 * sheetZoom) : 1500;
    let cw, ch; if (ratio >= 1) { cw = long; ch = Math.max(1, Math.round(long / ratio)); } else { ch = long; cw = Math.max(1, Math.round(long * ratio)); }
    const c = dom.preview;
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    const ctx = c.getContext('2d'); if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cw, ch);
    ctx.setTransform(cw / dims.w, 0, 0, ch / dims.h, 0, 0);
    const lay = drawPage(ctx, dims.w, dims.h, { preview: true });
    drawDetail();
    if (state.show.grid) drawSnapGrid(ctx, dims.w, dims.h);
    if (dom.projectionHint) {
      const p = renderCtx.projected?.params;
      const fmt = v => +v.toFixed(3) + '°';
      dom.projectionHint.textContent = state.camera !== 'top' ? 'Для смены проекции выберите «2D». Сейчас используется исходный вид.'
        : state.projection === 'native' ? 'Сохранена проекция текущего вида MapLibre.'
        : !snapshot ? 'Ожидание снимка…'
        : !p ? 'Проекция недоступна для этого центра. Показан исходный вид.'
        : p.zone ? `Зона ${p.zone} · осевой меридиан ${fmt(normLon(p.lon0))}`
        : ['albers', 'lcc'].includes(state.projection) ? `Стандартные параллели ${fmt(p.lat1)} и ${fmt(p.lat2)}`
        : state.projection === 'mercator' ? 'Широты до ±85,05°.' : `Стандартная параллель ${fmt(p.lat1)}`;
    }
    dom.gridHint.textContent = !snapshot ? '' : snapshot.camera !== 'top'
      ? 'Для сеток и подписей выберите «2D».'
      : [renderCtx.gridHint, state.show.coordGrid && !renderCtx.labels.length && 'Нет подписей в кадре. Уменьшите шаг сетки.',
        snapshot.reliefActive && 'Линии рассчитаны без поправки на высоту рельефа.'].filter(Boolean).join(' ');
    const z = Array.isArray(state.zOrder) && state.zOrder.length ? state.zOrder : DEFAULT_Z;
    for (const key of [...z].reverse()) {
      const b = lay.objects[key]; if (!b) continue;
      if (key === selected) drawSelection(ctx, b, true);
      else if (key === hoverKey && !dragging) drawSelection(ctx, b, false);
    }
    if (guides) drawGuides(ctx, guides, dims.w, dims.h);
    const defaults = state.style === 'military' ? staffScales() : null;
    const moved = Object.keys(state.positions).length > 0 || OBJ_KEYS.some(k => state.scales[k] !== (defaults?.[k] ?? 1));
    if (dom.resetLayout) dom.resetLayout.hidden = !moved;
    updateMeta();
  }
  function scheduleRender() { requestAnimationFrame(() => render()); }

  // ---------- style thumbnails ----------
  function paintStyleThumb(cv, st, sid) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, pad = Math.round(W * .065), mw = W - pad * 2, mh = H - pad * 2;
    g.clearRect(0, 0, W, H); g.fillStyle = st.paper; g.fillRect(0, 0, W, H);
    if (sid === 'poster') { g.fillStyle = hexToRgba(st.accent, .82); g.beginPath(); g.arc(W, 0, H * .42, 0, Math.PI * 2); g.fill(); g.fillStyle = hexToRgba(st.accent2, .82); g.beginPath(); g.arc(0, H, H * .32, 0, Math.PI * 2); g.fill(); }
    g.save(); g.beginPath(); g.rect(pad, pad, mw, mh); g.clip();
    g.fillStyle = '#10252c'; g.fillRect(pad, pad, mw, mh);
    const img = GeoLoomProj.raster(snapshot, state.projection, state.projectionSystem)?.image || snapshot?.canvas;
    if (img && img.width && img.height) {
      const k = Math.max(mw / img.width, mh / img.height);
      g.filter = mapFilterFor(st);
      g.drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k);
      g.filter = 'none';
    }
    if (st.frameKind === 'engineering') { g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 1; for (let x = pad; x <= pad + mw; x += mw / 4) { g.beginPath(); g.moveTo(x, pad); g.lineTo(x, pad + mh); g.stroke(); } for (let y = pad; y <= pad + mh; y += mh / 4) { g.beginPath(); g.moveTo(pad, y); g.lineTo(pad + mw, y); g.stroke(); } }
    g.restore();
    g.strokeStyle = st.frameKind === 'marine' ? st.accent : st.ink; g.lineWidth = Math.max(1.5, W * .009); g.strokeRect(pad, pad, mw, mh);
    if (st.frameKind === 'atlas' || st.frameKind === 'marine' || st.frameKind === 'engraving') { g.lineWidth = 1; g.strokeRect(pad + 4, pad + 4, mw - 8, mh - 8); }
    g.save(); g.fillStyle = st.title.bg; const tw = mw * (st.title.layout === 'center' ? .62 : .55), th = mh * .18, tx = st.title.layout === 'center' ? pad + (mw - tw) / 2 : pad + 6, ty = pad + 7;
    g.fillRect(tx, ty, tw, th); g.fillStyle = st.accent; if (st.title.accent === 'bar') g.fillRect(tx + 2, ty + 2, 2.5, th - 4); else if (st.title.accent === 'top') g.fillRect(tx + 2, ty + 2, tw - 4, 2.2); else { g.fillRect(tx + 2, ty + 2, tw - 4, 1.2); g.fillRect(tx + 2, ty + th - 3.2, tw - 4, 1.2); }
    g.fillStyle = st.ink; g.fillRect(tx + 8, ty + th * .28, tw * .55, 3.2); g.fillStyle = hexToRgba(st.ink, .7); g.fillRect(tx + 8, ty + th * .6, tw * .38, 2); g.restore();
    g.save(); const lgW = mw * .36, lgH = mh * .3, lgX = pad + mw - lgW - 6, lgY = pad + mh - lgH - 6; g.fillStyle = st.legend.bg; g.fillRect(lgX, lgY, lgW, lgH); g.strokeStyle = st.legend.border; g.lineWidth = 1; g.strokeRect(lgX, lgY, lgW, lgH); g.fillStyle = st.accent; g.fillRect(lgX + 3, lgY + 3, lgW - 6, 1.8);
    for (let i = 0; i < 3; i++) { g.fillStyle = [st.accent, '#82a66e', '#c9a154'][i]; g.fillRect(lgX + 4, lgY + 9 + i * 5.5, 4, 3); g.fillStyle = hexToRgba(st.ink, .72); g.fillRect(lgX + 11, lgY + 10 + i * 5.5, lgW * .55, 1.7); } g.restore();
    g.save(); g.fillStyle = hexToRgba(st.legend.bg, .92); g.beginPath(); g.arc(pad + mw - 12, pad + 13, 6.2, 0, Math.PI * 2); g.fill(); g.strokeStyle = st.ink; g.lineWidth = 1; g.stroke(); g.fillStyle = st.accent; g.beginPath(); g.moveTo(pad + mw - 12, pad + 8.5); g.lineTo(pad + mw - 9.5, pad + 15); g.lineTo(pad + mw - 12, pad + 13.3); g.closePath(); g.fill(); g.restore();
  }
  function refreshStyleTiles() {
    for (const btn of $$('#mapExportStyleGrid .style-tile')) {
      const id = btn.dataset.mxStyle;
      paintStyleThumb(btn.querySelector('canvas'), STYLES[id], id);
    }
  }
  function initStyleTiles() {
    const grid = $('#mapExportStyleGrid'); if (!grid) return;
    grid.replaceChildren();
    for (const id of Object.keys(STYLES)) {
      const st = STYLES[id], btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'style-tile'; btn.dataset.mxStyle = id; btn.setAttribute('aria-pressed', 'false'); btn.title = st.label + ' — ' + st.desc;
      const cv = document.createElement('canvas'); cv.width = 280; cv.height = 198; cv.setAttribute('aria-hidden', 'true'); paintStyleThumb(cv, st, id);
      const span = document.createElement('span'); span.className = 'style-name'; span.textContent = st.label;
      btn.append(cv, span); btn.addEventListener('click', () => selectStyle(id)); grid.append(btn);
    }
  }
  function selectStyle(id) {
    if (!STYLES[id] || (id === state.style && id !== 'military')) return;
    const camera = state.camera;
    if (id === 'military') state.previousSheet ??= sheetFields(state);
    else if (state.previousSheet) {
      const code = state.frame.nomenclature;
      Object.assign(state, state.previousSheet);
      state.frame.nomenclature = code;
      delete state.previousSheet;
    }
    hideColorPickerSilent(); state.style = id; state.paper = null; state.mapTint = 0;
    const st = STYLES[id];
    state.radii = { legend: st.legend.radius, title: st.title.radius, scale: st.scale.radius, watermark: 1.6 };
    state.scales = { title: 1, legend: 1, north: 1, scale: 1, watermark: 1 };
    state.objStyles = defaultObjStyles(); state.zOrder = DEFAULT_Z.slice(); state.positions = {};
    state.legendOrder = []; state.legendHidden = []; state.legendTitle = true;
    if (id === 'military') applyStaffSheet(state);
    selected = null; hoverKey = null; guides = null; dragging = null;
    clampMarginsForPage();
    syncControls(); render(); syncObjectUI(); saveState();
    if (camera !== state.camera) refreshView(true);
  }

  // ---------- tabs / UI sync ----------
  function syncTabs() {
    $$('#mapExportTabs button[data-mx-tab]').forEach(btn => {
      const on = btn.dataset.mxTab === state.view; btn.setAttribute('aria-selected', String(on)); btn.tabIndex = on ? 0 : -1;
    });
    $$('.mx-panel[data-mx-panel]').forEach(panel => { panel.hidden = panel.dataset.mxPanel !== state.view; });
  }
  const COLOR_PRESETS = ['#a8390b', '#df5b39', '#efa822', '#65a30d', '#059669', '#0891b2', '#2563eb', '#7c3aed', '#db2777', '#704631', '#64748b', '#15281f', '#f5e8bc', '#ffffff'];
  const OBJ_COLOR_PRESETS = ['', '#14232c', '#ffffff', '#b84a1e', '#1d6f8b', '#d7a239'];
  const fmtRadius = v => `${String(Math.round(v * 10) / 10).replace('.', ',')} мм`;
  const fmtOne = v => String(Math.round(v * 10) / 10).replace('.', ',');
  function hexToRgb(hex) { const norm = normHex(hex); if (!norm) return null; const n = parseInt(norm.slice(1), 16); return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }; }
  function rgbToHex(r, g, b) { return '#' + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join(''); }
  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255; const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min; let h = 0;
    if (d) { if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
    return { h, s: max ? d / max : 0, v: max };
  }
  function hsvToRgb(h, s, v) {
    h = ((h % 360) + 360) % 360; const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c; let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
  }
  function syncPaperUI() {
    const cur = normHex(effectivePaper()) || '#ffffff', chip = $('#mapExportPaperChip');
    if (chip) chip.style.background = cur; const ph = $('#mapExportPaperHex'); if (ph) ph.textContent = cur.toUpperCase();
    const pr = $('#mapExportPaperReset'); if (pr) pr.hidden = !state.paper;
  }
  function syncStyleUI() {
    $$('#mapExportStyleGrid .style-tile').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.mxStyle === state.style)));
    refreshStyleTiles(); syncPaperUI(); const tint = $('#mapExportTint'); if (tint) { tint.value = String(state.mapTint); $('#mapExportTintOut').textContent = `${state.mapTint}%`; }
  }
  function syncMapSummary() {
    const sx = $('#mapExportShiftX'), sy = $('#mapExportShiftY'), ms = $('#mapExportMapScale'); if (!sx) return;
    sx.value = String(state.map.x); sy.value = String(state.map.y); ms.value = String(state.map.scale);
    $('#mapExportShiftXOut').textContent = `${Math.round(state.map.x)}%`; $('#mapExportShiftYOut').textContent = `${Math.round(state.map.y)}%`; $('#mapExportMapScaleOut').textContent = `${Math.round(state.map.scale * 100)}%`;
    const centered = Math.abs(state.map.x) < .05 && Math.abs(state.map.y) < .05;
    $('#mapExportPosSummary').textContent = `${Math.round(state.map.scale * 100)}% · ${centered ? 'по центру' : 'со сдвигом'}`;
    $('#mapExportOverflow').checked = !!state.overflow; $('#mapExportOverflowOffset').value = String(state.overflowOffset); $('#mapExportOverflowOffsetOut').textContent = `${Math.round(state.overflowOffset)} мм`;
  }
  function syncSheetUI() {
    const f = $('#mapExportFormat'), d = $('#mapExportDpi'), o = $('#mapExportOrientation'); if (!f) return;
    f.value = state.format; d.value = DPI_PRESETS.includes(state.dpi) ? String(state.dpi) : 'custom';
    $('#mapExportDpiWrap').hidden = d.value !== 'custom';
    $('#mapExportCustomDpi').value = state.dpi; o.value = state.orientation;
    $('#mapExportMarginTop').value = String(Math.round(state.margins.t)); $('#mapExportMarginRight').value = String(Math.round(state.margins.r)); $('#mapExportMarginBottom').value = String(Math.round(state.margins.b)); $('#mapExportMarginLeft').value = String(Math.round(state.margins.l));
    syncMapSummary(); syncFrameUI();
  }
  function syncFrameUI() {
    const f = state.frame, ln = clamp(Math.round(Number(f.lines) || 1), 1, 3); if (!$('#mapExportFrameLines')) return;
    $('#mapExportFrameLines').value = String(ln); syncMapColor('frameColor');
    $('#mapExportFrameMinute').checked = !!f.minute; $('#mapExportFrameSubdiv').checked = f.subdivisions !== false; $('#mapExportFrameCorners').checked = !!f.corners;
    $('#mapExportFrameLabelsAll').checked = f.labels === 'all'; $('#mapExportFrameNeighbors').checked = !!f.neighbors; $('#mapExportFrameNomenclature').value = f.nomenclature || '';
    $('#mapExportFrameWidth').value = String(f.width); $('#mapExportFrameWidthOut').textContent = `${fmtOne(f.width)} мм`;
    $('#mapExportFrameInset').value = String(f.inset); $('#mapExportFrameInsetOut').textContent = `${fmtOne(f.inset)} мм`;
    $('#mapExportFrameGap').value = String(f.gap); $('#mapExportFrameGapOut').textContent = `${fmtOne(f.gap)} мм`;
    $('#mapExportFrameSummary').textContent = `${ln === 1 ? '1 линия' : ln === 2 ? '2 линии' : '3 линии'}${f.minute ? ' · минутная' : ''}`;
  }
  function syncProjectionUI() {
    $('#mapExportProjection').value = state.projection;
    $('#mapExportSystem').value = state.projectionSystem;
    $('#mapExportSystemWrap').hidden = state.projection !== 'utm';
    $('#mapExportProjection').disabled = $('#mapExportSystem').disabled = state.camera !== 'top';
  }
  function syncGridPaint() {
    for (const key of Object.keys(gridPaint)) {
      if (mapColors[key]) { syncMapColor(key); continue; }
      const input = $('#mx-' + key);
      if (input.type === 'checkbox') input.checked = state.grid[key];
      else input.value = state.grid[key];
    }
    $('#mx-opacityOut').textContent = state.grid.opacity + '%';
    $('#mx-haloWidthOut').textContent = state.grid.haloWidth.toLocaleString('ru-RU') + ' мм';
  }
  function syncGridUI() {
    syncGridPaint();
    const g = state.grid; if (!$('#mapExportGridMode')) return;
    $('#mapExportGridMode').value = g.mode; $('#mapExportGridStyle').value = g.style; $('#mapExportGridFormat').value = g.format; $('#mapExportGridLabelPos').value = g.labels;
    $('#mapExportGridStepLon').value = String(g.stepLon); $('#mapExportGridStepLat').value = String(g.stepLat); $('#mapExportGridStepMeters').value = String(g.stepMeters);
    $('#mapExportGridGeostepRow').hidden = g.mode !== 'geo'; $('#mapExportGridMeterStepWrap').hidden = g.mode === 'geo';
    $('#mapExportGridRotation').value = String(g.rotation); $('#mapExportGridRotationOut').textContent = `${Math.round(g.rotation)}°`;
  }
  function syncTextUI() {
    if (!$('#mapExportTitle')) return;
    $('#mapExportPlaceNames').checked = state.placeNames;
    $('#mapExportTitle').value = state.title; $('#mapExportSubtitle').value = state.subtitle; $('#mapExportAuthor').value = state.author;
    $('#mapExportCoordGridToggle').checked = state.show.coordGrid !== false;
    $('#mapExportCoordFont').value = String(state.coordFont); $('#mapExportCoordFontOut').textContent = `${fmtOne(state.coordFont)} мм`;
    $('#mapExportCoordFontFamily').value = state.coordFontFamily; $('#mapExportCoordWeight').value = String(state.coordWeight);
    $$('#mapExportCoordPlaceSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mxCoordPlace === state.coordPlace)));
    $('#mapExportCoordOffsetX').value = String(state.coordOffsetX); $('#mapExportCoordOffsetXOut').textContent = `${fmtOne(state.coordOffsetX)} мм`;
    $('#mapExportCoordOffsetY').value = String(state.coordOffsetY); $('#mapExportCoordOffsetYOut').textContent = `${fmtOne(state.coordOffsetY)} мм`;
  }
  function syncChips() {
    for (const id of ['#mapExportObjNorthMag', '#mapExportMag']) $(id).checked = !!state.show.mag;
    $('#mapExportMagMeridians').checked = !!state.show.meridians;
    $('#mapExportMapGrid').checked = $('#mapExportCoordGridToggle').checked = state.show.coordGrid;
    $$('.mx-chips [data-mx-toggle]').forEach(btn => btn.setAttribute('aria-pressed', String(!!state.show[btn.dataset.mxToggle]))); }
  function syncSegs() { $$('#mapExportCameraSeg button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.mxCamera === state.camera))); }
  function syncControls() {
    if (!dom) return;
    syncTabs(); syncStyleUI(); syncSheetUI(); syncProjectionUI(); syncGridUI(); syncTextUI(); syncChips(); syncSegs(); updateMeta();
    if (layout) syncObjectUI();
  }

  // ---------- color picker ----------
  function initColorPicker() {
    const sw = $('#mapExportColorSwatches'); if (!sw) return;
    sw.replaceChildren();
    for (const hex of COLOR_PRESETS) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'color-swatch'; b.dataset.color = hex; b.style.background = hex;
      b.title = hex.toUpperCase(); b.setAttribute('aria-label', 'Цвет ' + hex.toUpperCase());
      b.addEventListener('click', () => { setPickerDraftFromColor(hex); applyPickerPreview(); });
      sw.append(b);
    }
    for (const [rowSel, attr] of [['#mapExportObjInkRow', 'ink'], ['#mapExportObjAccentRow', 'accent']]) {
      const row = $(rowSel); if (!row) continue; row.replaceChildren();
      for (const val of OBJ_COLOR_PRESETS) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'mini-swatch' + (val ? '' : ' is-auto');
        b.dataset.val = val; b.title = val ? val.toUpperCase() : 'Авто, как в стиле'; b.setAttribute('aria-label', val ? `Цвет ${val.toUpperCase()}` : 'Авто, как в стиле');
        if (val) b.style.background = val; else b.textContent = 'А';
        b.addEventListener('click', () => {
          if (!selected) return;
          if (!colorPop.hidden) hideColorPickerSilent();
          const cfg = objCfg(selected);
          if (attr === 'ink') cfg.ink = val; else if (selected !== 'north' && selected !== 'watermark') cfg.accentColor = val;
          render(); syncObjectUI(); saveState();
        });
        row.append(b);
      }
      const more = document.createElement('button'); more.type = 'button'; more.className = 'obj-color-more'; more.dataset.custom = attr;
      more.title = 'Выбрать свой цвет'; more.setAttribute('aria-label', 'Выбрать свой цвет'); more.setAttribute('aria-haspopup', 'dialog'); more.setAttribute('aria-expanded', 'false');
      const wheel = document.createElement('span'); wheel.className = 'obj-color-wheel'; wheel.setAttribute('aria-hidden', 'true'); more.append(wheel);
      more.addEventListener('click', e => { e.stopPropagation(); openColorPicker(attr, more); });
      row.append(more);
    }
  }
  function pickerTargetValue(target = pickerTarget, owner = pickerOwner) {
    if (target === 'frameColor') return state.frame.color;
    if (mapColors[target]) return state.grid[target];
    if (target === 'paper') return state.paper || '';
    if (!owner) return '';
    const cfg = objCfg(owner); return target === 'ink' ? (cfg.ink || '') : (cfg.accentColor || '');
  }
  function pickerTargetInitialHex(target = pickerTarget, owner = pickerOwner) {
    const cur = normHex(pickerTargetValue(target, owner)); if (cur) return cur;
    const st = STYLES[state.style];
    if (target === 'frameColor' || target === 'ink') return normHex(st.ink) || '#14232c'; if (target === 'accent') return normHex(st.accent) || '#1d6f8b';
    return normHex(effectivePaper()) || '#ffffff';
  }
  function paintPicker() {
    if (!dom) return; const hex = pickerDraft.hex, inp = $('#mapExportColorHex');
    $('#mapExportColorPreview').style.background = hex;
    if (document.activeElement !== inp) inp.value = hex.toUpperCase();
    inp.classList.remove('is-invalid');
    $$('.color-swatch', $('#mapExportColorSwatches')).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.color === hex)));
    const sv = $('#mapExportColorSv'), th = $('#mapExportColorSvThumb');
    sv.style.background = `hsl(${Math.round(pickerDraft.h)},100%,50%)`; th.style.left = `${pickerDraft.s * 100}%`; th.style.top = `${(1 - pickerDraft.v) * 100}%`;
    $('#mapExportColorHue').value = String(Math.round(pickerDraft.h));
  }
  function setPickerDraftFromColor(hex) { const rgb = hexToRgb(hex); if (!rgb) return false; const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b); pickerDraft = { h: hsv.h, s: hsv.s, v: hsv.v, hex: rgbToHex(rgb.r, rgb.g, rgb.b) }; paintPicker(); return true; }
  function setPickerDraftFromHsv(h, s, v) { pickerDraft.h = ((h % 360) + 360) % 360; pickerDraft.s = clamp(s, 0, 1); pickerDraft.v = clamp(v, 0, 1); const rgb = hsvToRgb(pickerDraft.h, pickerDraft.s, pickerDraft.v); pickerDraft.hex = rgbToHex(rgb.r, rgb.g, rgb.b); paintPicker(); }
  function setPickerTargetValue(target, owner, raw) {
    const norm = normHex(raw); if (!norm) return;
    if (mapColors[target]) {
      if (target === 'frameColor') state.frame.color = norm;
      else {
        state.grid[target] = norm;
        if (target !== 'lineColor') state.grid.customText = true;
        $('#mx-customText').checked = state.grid.customText;
      }
      syncMapColor(target); return;
    }
    if (target === 'paper') { const def = normHex(STYLES[state.style].paper); state.paper = norm === def ? null : norm; syncPaperUI(); }
    else if (owner) { const cfg = objCfg(owner); if (target === 'ink') cfg.ink = norm; else if (target === 'accent') cfg.accentColor = norm; }
  }
  function applyPickerPreview() { if (legendPicker) return; const norm = normHex(pickerDraft.hex); if (!norm) return; setPickerTargetValue(pickerTarget, pickerOwner, norm); render(); if (pickerOwner) syncObjectUI(); }
  function positionColorPop() {
    if (!colorPop || colorPop.hidden) return; const anchor = pickerAnchor || $('#mapExportPaperPick'); if (!anchor) return;
    const host = colorPop.offsetParent;
    if (!host) return;
    const bounds = host.getBoundingClientRect();
    const r = anchor.getBoundingClientRect(), gap = 10, inset = 8;
    const x = bounds.left + host.clientLeft, y = bounds.top + host.clientTop;
    const maxLeft = host.clientWidth - colorPop.offsetWidth - inset;
    const maxTop = host.clientHeight - colorPop.offsetHeight - inset;
    const beside = r.left - x - colorPop.offsetWidth - gap;
    const left = clamp(beside >= inset ? beside : r.right - x + gap, inset, Math.max(inset, maxLeft));
    const top = clamp(r.top - y, inset, Math.max(inset, maxTop));
    colorPop.style.left = `${Math.round(left)}px`; colorPop.style.top = `${Math.round(top)}px`;
  }
  let legendPicker = null;
  function pickLegendColor(anchor, color, apply) {
    if (!colorPop.hidden) closeColorPicker(false);
    const panel = document.createElement('dialog');
    panel.className = 'legend-color-picker';
    const parent = colorPop.parentNode;
    dom.dialog.append(panel);
    panel.append(colorPop);
    legendPicker = {panel, parent, apply};
    panel.oncancel = e => { e.preventDefault(); closeColorPicker(false); };
    panel.onpointerdown = e => { if(e.target === panel) closeColorPicker(false); };
    panel.showModal();
    pickerTarget = 'legend';
    pickerOwner = null;
    pickerAnchor = anchor;
    $('#mapExportColorHsv').hidden = false;
    pickerExpanded = true;
    $('#mapExportColorMore').setAttribute('aria-expanded','true');
    $('#mapExportColorAuto').hidden = true;
    $('#mapExportColorTitle').textContent = 'Цвет легенды';
    setPickerDraftFromColor(normHex(color) || '#000000');
    colorPop.hidden = false;
    positionColorPop();
  }
  function openColorPicker(target = 'paper', anchor = null) {
    if (!colorPop) return; if (!colorPop.hidden) closeColorPicker(false);
    pickerTarget = target; pickerAnchor = anchor || $('#mapExportPaperPick'); pickerOwner = target === 'ink' || target === 'accent' ? selected : null;
    pickerOriginal = mapColors[target] ? {color: pickerTargetValue(target), customText: state.grid.customText}
      : target === 'paper' ? state.paper : pickerTargetValue(target, pickerOwner);
    const cur = pickerTargetInitialHex(target, pickerOwner);
    pickerExpanded = target === 'paper' ? !COLOR_PRESETS.includes(cur) : true;
    $('#mapExportColorMore').setAttribute('aria-expanded', String(pickerExpanded)); $('#mapExportColorHsv').hidden = !pickerExpanded;
    $('#mapExportColorAuto').hidden = target === 'paper';
    $('#mapExportColorAuto').textContent = mapColors[target] && target !== 'frameColor' ? 'Сбросить цвет' : 'Как в стиле';
    $('#mapExportColorTitle').textContent = mapColors[target] || (target === 'paper' ? 'Цвет бумаги' : target === 'ink' ? 'Цвет текста / знака' : 'Цвет акцента');
    setPickerDraftFromColor(cur); colorPop.hidden = false; if (pickerAnchor && pickerAnchor.setAttribute) pickerAnchor.setAttribute('aria-expanded', 'true'); positionColorPop();
  }
  function hideColorPickerSilent() {
    if (!colorPop) return; colorPop.hidden = true;
    if (pickerAnchor && pickerAnchor.setAttribute) pickerAnchor.setAttribute('aria-expanded', 'false');
    const pp = $('#mapExportPaperPick'); if (pp) pp.setAttribute('aria-expanded', 'false');
    pickerOriginal = null; pickerOwner = null; pickerTarget = 'paper'; pickerAnchor = null; if (svDragging) svDragging = false;
  }
  function closeColorPicker(commit) {
    if (!colorPop || colorPop.hidden) return;
    const target = pickerTarget, owner = pickerOwner, anchor = pickerAnchor || $('#mapExportPaperPick'), orig = pickerOriginal, draft = normHex(pickerDraft.hex);
    colorPop.hidden = true; if (anchor && anchor.setAttribute) anchor.setAttribute('aria-expanded', 'false'); const pp = $('#mapExportPaperPick'); if (pp) pp.setAttribute('aria-expanded', 'false');
    if (legendPicker) {
      const {panel, parent, apply} = legendPicker;
      legendPicker = null;
      parent.append(colorPop);
      panel.close();
      panel.remove();
      pickerTarget = 'paper';
      pickerAnchor = null;
      if (commit && draft) apply(draft);
      anchor.focus();
      return;
    }
    if (commit) { setPickerTargetValue(target, owner, draft); saveState(); }
    else if (mapColors[target]) {
      if (target === 'frameColor') state.frame.color = orig.color;
      else { state.grid[target] = orig.color; state.grid.customText = orig.customText; syncGridPaint(); }
      syncMapColor(target);
    }
    else if (target === 'paper') { state.paper = orig; syncPaperUI(); }
    else if (owner) { const cfg = objCfg(owner); if (target === 'ink') cfg.ink = orig || ''; else cfg.accentColor = orig || ''; }
    pickerOriginal = null; pickerOwner = null; pickerTarget = 'paper'; pickerAnchor = null;
    if (target === 'paper') syncPaperUI(); render(); syncObjectUI();
    if (document.activeElement && colorPop.contains(document.activeElement) && anchor && anchor.focus) anchor.focus();
  }
  function applyPickerAuto() {
    if (mapColors[pickerTarget]) {
      const key = pickerTarget, anchor = pickerAnchor;
      if (key === 'frameColor') state.frame.color = '';
      else setPickerTargetValue(key, null, gridPaint[key]);
      syncMapColor(key); hideColorPickerSilent(); saveState(); render(); anchor.focus(); return;
    }
    if (pickerTarget === 'paper' || !pickerOwner) return; const target = pickerTarget, owner = pickerOwner, anchor = pickerAnchor, cfg = objCfg(owner);
    if (target === 'ink') cfg.ink = ''; else cfg.accentColor = ''; hideColorPickerSilent(); saveState(); render(); syncObjectUI();
    if (anchor && anchor.focus) anchor.focus();
  }

  // ---------- object panel ----------
  function applyObjectScale(key, desired) {
    const base = layout && layout.base && layout.base[key], box = layout && layout.objects[key];
    if (!base || !box || !viewDims) { state.scales[key] = clamp(desired, .55, 2.4); return; }
    const ns = Math.round(clamp(desired, .55, 2.4) * 100) / 100, nw = base.w * ns, nh = base.h * ns;
    const nx = clamp(Math.min(box.x, Math.max(0, viewDims.w - nw)), 0, Math.max(0, viewDims.w - nw));
    const ny = clamp(Math.min(box.y, Math.max(0, viewDims.h - nh)), 0, Math.max(0, viewDims.h - nh));
    state.scales[key] = ns; state.positions[key] = { x: nx / viewDims.w, y: ny / viewDims.h };
  }
  function commitObjectXY() {
    if (!selected || !layout || !layout.objects[selected] || !viewDims) return;
    const b = layout.objects[selected];
    let x = parseFloat(String($('#mapExportObjX').value).replace(',', '.')), y = parseFloat(String($('#mapExportObjY').value).replace(',', '.'));
    if (!Number.isFinite(x)) x = b.x; if (!Number.isFinite(y)) y = b.y;
    x = clampAxis(x, b.w, viewDims.w); y = clampAxis(y, b.h, viewDims.h);
    state.positions[selected] = { x: x / viewDims.w, y: y / viewDims.h }; saveState(); render(); syncObjectUI();
  }
  function renderLegendOrder(all) {
    const list = $('#mapExportLegendItemsList'); if (!list) return;
    const hidden = new Set(state.legendHidden || []), frag = document.createDocumentFragment();
    all.forEach((sec, i) => {
      const row = document.createElement('div'); row.className = 'legend-order-row' + (hidden.has(sec.id) ? ' is-hidden' : '');
      const label = document.createElement('span'); label.className = 'legend-order-label'; label.textContent = sectionLabel(sec); label.title = sectionLabel(sec);
      const mk = (action, text, title, disabled) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'legend-order-btn'; b.dataset.mxLegendAction = action; b.dataset.id = sec.id; b.textContent = text; b.title = title; b.setAttribute('aria-label', title); b.disabled = !!disabled; return b; };
      row.append(label, mk('up', '↑', 'Поднять элемент выше', i === 0), mk('down', '↓', 'Опустить элемент ниже', i === all.length - 1), mk('toggle', hidden.has(sec.id) ? '○' : '◉', hidden.has(sec.id) ? 'Показать элемент' : 'Скрыть элемент', false));
      frag.append(row);
    });
    list.replaceChildren(frag);
  }
  function syncSwatchRow(row, value) { if (!row) return; $$('.mini-swatch', row).forEach(b => b.setAttribute('aria-pressed', String((b.dataset.val || '') === (value || '')))); }
  function syncObjectUI() {
    if (!dom || !dom.dialog || typeof dom.dialog.querySelector !== 'function') return;
    const avail = {}; for (const k of OBJ_KEYS) avail[k] = !!(layout && layout.objects && layout.objects[k]);
    $$('#mapExportObjectPick [data-mx-select]').forEach(btn => { const k = btn.dataset.mxSelect; btn.disabled = !avail[k]; btn.setAttribute('aria-pressed', String(selected === k)); });
    if (selected && !avail[selected]) selected = null;
    if (!selected) { if (!colorPop.hidden && pickerOwner) hideColorPickerSilent(); $('#mapExportObjectEmpty').hidden = false; $('#mapExportObjectProps').hidden = true; return; }
    const key = selected, b = layout.objects[key], cfg = objCfg(key);
    if (!colorPop.hidden && pickerOwner && pickerOwner !== key) hideColorPickerSilent();
    $('#mapExportObjectEmpty').hidden = true; $('#mapExportObjectProps').hidden = false; $('#mapExportObjName').textContent = OBJ_LABELS[key] || key;
    $('#mapExportObjMeta').textContent = `${fmtOne(b.w)} × ${fmtOne(b.h)} мм`;
    $$('.obj-specific').forEach(el => { el.hidden = el.dataset.mxObjOnly !== key; });
    const hasPanel = key === 'title' || key === 'legend' || key === 'scale' || key === 'watermark', hasAccent = key === 'title' || key === 'legend' || key === 'scale', hasFont = key === 'title' || key === 'legend' || key === 'scale';
    $('#mapExportObjRadiusWrap').hidden = key === 'north'; $('#mapExportObjFillWrap').hidden = !hasPanel; $('#mapExportObjBorderWrap').hidden = !hasPanel;
    $('#mapExportObjAccentWrap').hidden = key !== 'title' && key !== 'legend'; $('#mapExportObjInkWrap').hidden = false; $('#mapExportObjAccentColorWrap').hidden = !hasAccent; $('#mapExportObjFontWrap').hidden = !hasFont;
    $('#mapExportObjVisible').checked = key === 'watermark' ? true : state.show[key] !== false; $('#mapExportObjVisible').disabled = key === 'watermark';
    $('#mapExportObjLock').checked = !!cfg.locked;
    const z = state.zOrder || DEFAULT_Z, zi = z.indexOf(key); $('#mapExportObjBack').disabled = zi <= 0; $('#mapExportObjFront').disabled = zi < 0 || zi >= z.length - 1;
    $('#mapExportObjFill').checked = cfg.fill !== false; $('#mapExportObjBorder').checked = cfg.border !== false; $('#mapExportObjAccent').checked = cfg.accent !== false;
    syncSwatchRow($('#mapExportObjInkRow'), cfg.ink); syncSwatchRow($('#mapExportObjAccentRow'), cfg.accentColor);
    $$('.obj-color-more').forEach(btn => { const t = btn.dataset.custom, active = !!(t === 'ink' ? cfg.ink : (hasAccent && cfg.accentColor)); btn.classList.toggle('is-custom', active); btn.setAttribute('aria-expanded', String(!colorPop.hidden && pickerTarget === t && pickerOwner === key)); });
    $('#mapExportObjFontFamily').value = cfg.font || 'auto'; $('#mapExportObjFontScale').value = String(cfg.fontScale || 100); $('#mapExportObjFontScaleOut').textContent = `Кегль ${cfg.fontScale || 100}%`;
    if (key === 'title') {
      const tc = STYLES[state.style].title; $('#mapExportObjTitleWeight').value = cfg.weight || 'auto'; $('#mapExportObjTitleAlign').value = cfg.align || 'auto';
      $('#mapExportObjTitleItalic').checked = !!cfg.italic; $('#mapExportObjTitleUpper').checked = cfg.upper == null ? !!tc.upper : !!cfg.upper;
      $('#mapExportObjTitleSub').checked = cfg.showSub !== false; $('#mapExportObjTitleAuthor').checked = cfg.showAuthor !== false;
    } else if (key === 'legend') {
      $('#mapExportObjLegendDensity').value = cfg.density || 'normal'; $('#mapExportObjLegendTitleScale').value = String(cfg.titleScale || 100); $('#mapExportObjLegendTitleScaleOut').textContent = `${cfg.titleScale || 100}%`;
      $('#mapExportLegendTitleToggle').checked = state.legendTitle !== false; renderLegendOrder(lastLegendAll || []);
    } else if (key === 'scale') {
      const sc = state.scaleCfg; $('#mapExportObjScaleNumeric').checked = sc.numeric !== false; $('#mapExportObjScaleNamed').checked = !!sc.named; $('#mapExportObjScaleLinear').checked = sc.linear !== false; $('#mapExportObjScaleTransverse').checked = !!sc.transverse;
      $('#mapExportScaleManualDenom').value = String(sc.manualDenom || 0);
      const auto = renderCtx && renderCtx.autoDenom ? renderCtx.autoDenom : 10000; $('#mapExportScaleAutoInfo').textContent = `Авто: 1 : ${formatDenom(auto)}`;
      const units = activeScaleUnits(); $('#mapExportScaleUnitM').checked = units.includes('m'); $('#mapExportScaleUnitKm').checked = units.includes('km'); $('#mapExportScaleUnitFt').checked = units.includes('ft'); $('#mapExportScaleUnitMi').checked = units.includes('mi'); $('#mapExportScaleUnitNmi').checked = units.includes('nmi');
      $('#mapExportObjScaleStyle').value = cfg.barStyle || 'segmented'; $('#mapExportObjScaleSegments').value = String(clamp(Math.round(Number(cfg.segments) || 3), 2, 8)); $('#mapExportObjScaleSegmentsOut').textContent = $('#mapExportObjScaleSegments').value;
      $('#mapExportObjScaleLabels').checked = cfg.labels !== false; $('#mapExportObjScaleTicks').checked = cfg.ticks !== false;
    } else if (key === 'north') {
      const nc = state.northCfg; $('#mapExportObjNorthVariant').value = cfg.variant || 'auto'; $('#mapExportObjNorthRing').checked = cfg.ring !== false; $('#mapExportObjNorthLetter').checked = cfg.letter !== false;
      $('#mapExportObjNorthTrue').checked = nc.trueN !== false; $('#mapExportObjNorthMagnetic').checked = nc.magnetic !== false; $('#mapExportObjNorthGrid').checked = !!nc.gridN; $('#mapExportObjNorthDiagram').checked = !!nc.diagram;
      const dec = renderDeclination || 0, conv = renderConvergence || 0;
      $('#mapExportMagValue').textContent = `${dec >= 0 ? '+' : '−'}${fmtOne(Math.abs(dec))}° ${dec >= 0 ? 'В' : 'З'}`; $('#mapExportConvValue').textContent = `${conv >= 0 ? '+' : '−'}${fmtOne(Math.abs(conv))}°`;
      $('#mapExportMagNote').textContent = `WMM2025 · ${GEO_DATE_LABEL} · по центру рамки; сближение меридианов для выбранной сетки.`;
    } else if (key === 'watermark') {
      $('#mapExportObjWatermarkLogo').value = String(cfg.logoScale || 100); $('#mapExportObjWatermarkLogoOut').textContent = `${cfg.logoScale || 100}%`;
    }
    if (key !== 'north') { const r = state.radii[key] != null ? state.radii[key] : defaultRadius(key, state.style); $('#mapExportObjRadius').value = String(r); $('#mapExportObjRadiusOut').textContent = fmtRadius(r); }
    const sc = state.scales[key] || 1; $('#mapExportObjScale').value = String(Math.round(sc * 100)); $('#mapExportObjScaleOut').textContent = `${Math.round(sc * 100)}%`;
    $('#mapExportObjX').max = String(Math.max(0, Math.round((viewDims.w - b.w) * 10) / 10)); $('#mapExportObjY').max = String(Math.max(0, Math.round((viewDims.h - b.h) * 10) / 10));
    $('#mapExportObjX').value = String(round1(b.x)); $('#mapExportObjY').value = String(round1(b.y));
  }

  // ---------- pointer interaction: select / drag / snap ----------
  function toMm(evt) { const r = dom.preview.getBoundingClientRect(), dims = pageDims(); return { x: (evt.clientX - r.left) / Math.max(1, r.width) * dims.w, y: (evt.clientY - r.top) / Math.max(1, r.height) * dims.h }; }
  function hitOrder() { const z = Array.isArray(state.zOrder) && state.zOrder.length ? state.zOrder : DEFAULT_Z; return [...z].reverse(); }
  function hitObject(p) {
    if (!layout || !layout.objects) return null;
    for (const key of hitOrder()) { const b = layout.objects[key]; if (!b) continue; if (p.x >= b.x - 1.3 && p.x <= b.x + b.w + 1.3 && p.y >= b.y - 1.3 && p.y <= b.y + b.h + 1.3) return key; }
    return null;
  }
  function snapAxis(raw, size, total, start, span, others, gridOn) {
    let v = gridOn ? Math.round(raw / SNAP_MM) * SNAP_MM : raw;
    let guide = null, distance = Infinity;
    function consider(pos, line) {
      const d = Math.abs(pos - raw);
      if (pos >= 0 && pos + size <= total && d <= 2.2 && d < distance) {
        v = pos; guide = line; distance = d;
      }
    }
    function align(origin, length) {
      consider(origin, origin);
      consider(origin + (length - size) / 2, origin + length / 2);
      consider(origin + length - size, origin + length);
    }
    align(start, span);
    align(0, total);
    for (const [origin, length] of others) align(origin, length);
    return { v: clampAxis(v, size, total), guide };
  }
  function beginDrag(key, p) {
    const b = layout && layout.objects[key]; if (!b || objCfg(key).locked) { dragging = null; return; }
    dragging = { key, start: p, orig: { x: b.x, y: b.y, w: b.w, h: b.h } };
    try { dom.preview.setPointerCapture(dom._pointerId || 1); } catch {}
  }
  // Editor-only transform. The PNG and the scale printed on the sheet stay unchanged.
  let sheetZoom = 1, panX = 0, panY = 0, panning = null;
  function fitPan() {
    const canvas = dom.preview;
    const dx = Math.max(0, (canvas.offsetWidth * sheetZoom - dom.stage.clientWidth + 16) / 2);
    const dy = Math.max(0, (canvas.offsetHeight * sheetZoom - dom.stage.clientHeight + 16) / 2);
    panX = clamp(panX, -dx, dx); panY = clamp(panY, -dy, dy);
    canvas.style.transform = sheetZoom === 1 ? '' : `translate(${panX}px,${panY}px) scale(${sheetZoom})`;
  }
  function zoomSheet(z, evt) {
    const r = dom.stage.getBoundingClientRect(), k = clamp(z, 1, 3) / sheetZoom;
    const x = evt ? evt.clientX - r.left - r.width / 2 : 0;
    const y = evt ? evt.clientY - r.top - r.height / 2 : 0;
    panX = x + (panX - x) * k; panY = y + (panY - y) * k;
    sheetZoom = clamp(z, 1, 3);
    if (sheetZoom === 1) { panX = panY = 0; panning = null; }
    $('#mapExportZoomIn').disabled = sheetZoom >= 3;
    $('#mapExportZoomOut').disabled = sheetZoom <= 1;
    $('#mapExportZoomFit').textContent = Math.round(sheetZoom * 100) + '%';
    if (snapshot?.tiles && k !== 1) render();
    fitPan();
  }
  function bindPointer() {
    $('#mapExportZoomIn').onclick = () => zoomSheet(sheetZoom + .25);
    $('#mapExportZoomOut').onclick = () => zoomSheet(sheetZoom - .25);
    $('#mapExportZoomFit').onclick = () => zoomSheet(1);
    dom.stage.addEventListener('wheel', e => {
      if (e.ctrlKey || !e.deltaY || dragging) return;
      e.preventDefault();
      zoomSheet(sheetZoom - Math.sign(e.deltaY) * .25, e);
    }, { passive: false });
    new ResizeObserver(() => { if (sheetZoom > 1) fitPan(); }).observe(dom.preview);
    const canvas = dom.preview;
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const p = toMm(e), key = hitObject(p);
      if (!key && sheetZoom > 1) {
        panning = { id: e.pointerId, x: e.clientX - panX, y: e.clientY - panY };
        canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; e.preventDefault(); return;
      }
      selected = key; hoverKey = null; guides = null;
      if (key) {
        dragging = { key, start: p, orig: { ...layout.objects[key] }, pointerId: e.pointerId };
        if (objCfg(key).locked) dragging = null;
        if (dragging) { try { canvas.setPointerCapture(e.pointerId); } catch {} }
        dom._pointerId = e.pointerId;
      }
      syncObjectUI(); render(); e.preventDefault();
    });
    canvas.addEventListener('pointermove', e => {
      if (panning?.id === e.pointerId) {
        panX = e.clientX - panning.x; panY = e.clientY - panning.y; fitPan(); return;
      }
      const p = toMm(e);
      if (snapshot?.tiles && !$('#mapExportTilesPane').hidden) drawDetail(p);
      if (dragging) {
        const d = dragging, F = layout.F, W = viewDims.w, H = viewDims.h, b = d.orig;
        let nx = clampAxis(b.x + (p.x - d.start.x), b.w, W), ny = clampAxis(b.y + (p.y - d.start.y), b.h, H);
        if (!e.altKey) {
          const others = OBJ_KEYS.filter(k => k !== d.key && layout.objects[k]).map(k => layout.objects[k]);
          const sx = snapAxis(nx, b.w, W, F.x, F.w, others.map(o => [o.x, o.w]), state.show.grid);
          const sy = snapAxis(ny, b.h, H, F.y, F.h, others.map(o => [o.y, o.h]), state.show.grid);
          nx = sx.v; ny = sy.v; guides = { x: sx.guide, y: sy.guide };
        } else guides = null;
        state.positions[d.key] = { x: nx / W, y: ny / H };
        $('#mapExportObjX').value = String(round1(nx)); $('#mapExportObjY').value = String(round1(ny));
        render(); return;
      }
      const key = hitObject(p);
      if (key !== hoverKey) { hoverKey = key; render(); }
      canvas.style.cursor = key ? (objCfg(key).locked ? 'default' : 'grab') : sheetZoom > 1 ? 'grab' : 'default';
    });
    const endDrag = e => {
      if (panning?.id === e.pointerId) { panning = null; canvas.style.cursor = 'grab'; return; }
      if (!dragging) return;
      dragging = null; guides = null; saveState();
      try { if (e && canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch {}
      render(); syncObjectUI();
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', () => { if (!dragging && hoverKey) { hoverKey = null; render(); } });
  }

  // ---------- events ----------
  function bindEvents() {
    const on = (sel, ev, fn) => { const el = $(sel); if (el) el.addEventListener(ev, fn); };
    const commit = (syncObj = true) => { saveState(); render(); if (syncObj) syncObjectUI(); };
    const tabs = $('#mapExportTabs');
    tabs.addEventListener('click', e => {
      const btn = e.target.closest('button[data-mx-tab]'); if (!btn) return;
      state.view = btn.dataset.mxTab; syncTabs(); if (state.view === 'object') syncObjectUI(); saveState();
    });
    tabs.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const order = ['style', 'sheet', 'map', 'text', 'object'], i = order.indexOf(state.view);
      state.view = order[(i + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length]; syncTabs(); if (state.view === 'object') syncObjectUI(); saveState();
      const active = $(`#mapExportTabs button[data-mx-tab="${state.view}"]`); if (active) active.focus(); e.preventDefault();
    });

    // стиль, бумага, тонирование
    on('#mapExportPaperPick', 'click', () => { if (!colorPop.hidden && pickerTarget === 'paper') closeColorPicker(false); else openColorPicker('paper', $('#mapExportPaperPick')); });
    on('#mapExportPaperReset', 'click', () => { hideColorPickerSilent(); state.paper = null; syncStyleUI(); commit(); });
    on('#mapExportTint', 'input', () => { state.mapTint = clamp(Number($('#mapExportTint').value) || 0, 0, 100); $('#mapExportTintOut').textContent = `${state.mapTint}%`; refreshStyleTiles(); render(); saveState(); });
    on('#mapExportColorMore', 'click', () => { pickerExpanded = !pickerExpanded; $('#mapExportColorHsv').hidden = !pickerExpanded; $('#mapExportColorMore').setAttribute('aria-expanded', String(pickerExpanded)); paintPicker(); positionColorPop(); });
    on('#mapExportColorCancel', 'click', () => closeColorPicker(false));
    on('#mapExportColorApply', 'click', () => closeColorPicker(true));
    on('#mapExportColorAuto', 'click', applyPickerAuto);
    on('#mapExportColorHex', 'input', () => { const norm = normHex($('#mapExportColorHex').value); if (norm) { setPickerDraftFromColor(norm); applyPickerPreview(); } else $('#mapExportColorHex').classList.add('is-invalid'); });
    on('#mapExportColorHex', 'keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); const norm = normHex($('#mapExportColorHex').value); if (norm) { setPickerDraftFromColor(norm); applyPickerPreview(); closeColorPicker(true); } else $('#mapExportColorHex').classList.add('is-invalid'); });
    const sv = $('#mapExportColorSv'), svFrom = e => { const r = sv.getBoundingClientRect(); setPickerDraftFromHsv(pickerDraft.h, clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1), clamp(1 - (e.clientY - r.top) / Math.max(1, r.height), 0, 1)); applyPickerPreview(); };
    sv.addEventListener('pointerdown', e => { if (e.button !== 0) return; svDragging = true; try { sv.setPointerCapture(e.pointerId); } catch {} svFrom(e); e.preventDefault(); });
    sv.addEventListener('pointermove', e => { if (svDragging) { svFrom(e); e.preventDefault(); } });
    const endSv = e => { if (!svDragging) return; svDragging = false; try { if (e && sv.hasPointerCapture(e.pointerId)) sv.releasePointerCapture(e.pointerId); } catch {} };
    sv.addEventListener('pointerup', endSv); sv.addEventListener('pointercancel', endSv);
    on('#mapExportColorHue', 'input', () => { setPickerDraftFromHsv(Number($('#mapExportColorHue').value) || 0, pickerDraft.s, pickerDraft.v); applyPickerPreview(); });
    document.addEventListener('pointerdown', e => {
      if (!colorPop || colorPop.hidden) return;
      if (!e.target.closest('#mapExportColorPop') && !e.target.closest('.color-trigger') && !e.target.closest('.obj-color-more')) closeColorPicker(false);
    });

    // камера / обновить / сброс
    $('#mapExportCameraSeg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-mx-camera]'); if (!btn || state.camera === btn.dataset.mxCamera) return;
      state.camera = btn.dataset.mxCamera; syncProjectionUI(); saveState(); syncSegs(); refreshView(true);
    });
    on('#mapExportRefresh', 'click', () => refreshView(true));
    on('#mapExportResetLayout', 'click', () => { state.positions = {}; state.scales = state.style === 'military' ? staffScales() : defaultState().scales; selected = null; hoverKey = null; guides = null; dragging = null; saveState(); render(); syncObjectUI(); });
    $$('.mx-chips [data-mx-toggle]').forEach(btn => btn.addEventListener('click', () => {
      const key = btn.dataset.mxToggle; state.show[key] = !state.show[key];
      if (!state.show[key] && ['title', 'legend', 'north', 'scale'].includes(key) && selected === key) selected = null;
      saveState(); syncChips(); render(); syncObjectUI();
    }));

    // лист и положение карты
    on('#mapExportFormat', 'change', () => { state.format = pick($('#mapExportFormat').value, Object.keys(PAPER), 'A4'); clampMarginsForPage(); saveState(); syncSheetUI(); render(); syncObjectUI(); });
    on('#mapExportOrientation', 'change', () => { state.orientation = pick($('#mapExportOrientation').value, ['portrait', 'landscape'], 'portrait'); clampMarginsForPage(); saveState(); syncSheetUI(); render(); syncObjectUI(); });
    on('#mapExportDpi', 'change', () => {
      const value = $('#mapExportDpi').value, input = $('#mapExportCustomDpi');
      $('#mapExportDpiWrap').hidden = value !== 'custom';
      if (value === 'custom') { input.value = state.dpi; input.focus(); input.select(); return; }
      state.dpi = validDpi(value); saveState(); updateMeta();
    });
    on('#mapExportCustomDpi', 'input', () => {
      const input = $('#mapExportCustomDpi');
      if (!input.value || !input.validity.valid) return;
      state.dpi = validDpi(input.value, state.dpi); saveState(); updateMeta();
    });
    on('#mapExportCustomDpi', 'change', () => { $('#mapExportCustomDpi').value = state.dpi; });
    for (const [side, sel] of [['t', '#mapExportMarginTop'], ['r', '#mapExportMarginRight'], ['b', '#mapExportMarginBottom'], ['l', '#mapExportMarginLeft']]) {
      on(sel, 'change', () => {
        const input = $(sel), dims = pageDims(), horizontal = side === 'l' || side === 'r', opp = side === 'l' ? state.margins.r : side === 'r' ? state.margins.l : side === 't' ? state.margins.b : state.margins.t;
        const allowed = Math.max(0, Math.min(100, Math.floor((horizontal ? dims.w : dims.h) * .72 - opp)));
        const v = clamp(Math.round(Number(input.value) || 0), 0, allowed); state.margins[side] = v; input.value = String(v); saveState(); render(); syncObjectUI();
      });
    }
    on('#mapExportShiftX', 'input', () => { state.map.x = clamp(Number($('#mapExportShiftX').value) || 0, -100, 100); syncMapSummary(); render(); saveState(); });
    on('#mapExportShiftY', 'input', () => { state.map.y = clamp(Number($('#mapExportShiftY').value) || 0, -100, 100); syncMapSummary(); render(); saveState(); });
    on('#mapExportMapScale', 'input', () => { state.map.scale = num2($('#mapExportMapScale').value, 1, 1, 3); syncMapSummary(); render(); saveState(); });
    on('#mapExportResetMap', 'click', () => { state.map = { x: 0, y: 0, scale: 1 }; saveState(); syncMapSummary(); render(); });
    on('#mapExportOverflow', 'change', () => { state.overflow = $('#mapExportOverflow').checked; saveState(); syncMapSummary(); render(); });
    on('#mapExportOverflowOffset', 'input', () => { state.overflowOffset = clamp(Number($('#mapExportOverflowOffset').value) || 0, 0, 25); $('#mapExportOverflowOffsetOut').textContent = `${Math.round(state.overflowOffset)} мм`; saveState(); render(); });

    // рамка
    on('#mapExportFrameLines', 'change', () => { state.frame.lines = clamp(Math.round(Number($('#mapExportFrameLines').value) || 1), 1, 3); saveState(); syncFrameUI(); render(); });
    for (const btn of $$('[data-map-color]')) btn.addEventListener('click', () => {
      if (!colorPop.hidden && pickerAnchor === btn) closeColorPicker(false);
      else openColorPicker(btn.dataset.mapColor, btn);
    });
    on('#mapExportFrameMinute', 'change', () => { state.frame.minute = $('#mapExportFrameMinute').checked; saveState(); syncFrameUI(); render(); });
    on('#mapExportFrameSubdiv', 'change', () => { state.frame.subdivisions = $('#mapExportFrameSubdiv').checked; saveState(); render(); });
    on('#mapExportFrameCorners', 'change', () => { state.frame.corners = $('#mapExportFrameCorners').checked; saveState(); render(); });
    on('#mapExportFrameLabelsAll', 'change', () => { state.frame.labels = $('#mapExportFrameLabelsAll').checked ? 'all' : 'top-left'; if (state.style === 'military') { state.grid.labels = state.frame.labels; syncGridUI(); } saveState(); render(); });
    on('#mapExportFrameNeighbors', 'change', () => { state.frame.neighbors = $('#mapExportFrameNeighbors').checked; saveState(); render(); });
    on('#mapExportFrameNomenclature', 'input', () => { state.frame.nomenclature = $('#mapExportFrameNomenclature').value.slice(0, 24); saveState(); render(); });
    on('#mapExportFrameWidth', 'input', () => { state.frame.width = clamp(Number($('#mapExportFrameWidth').value) || .5, .2, 2); $('#mapExportFrameWidthOut').textContent = `${fmtOne(state.frame.width)} мм`; render(); saveState(); });
    on('#mapExportFrameInset', 'input', () => { state.frame.inset = frameInset($('#mapExportFrameInset').value); $('#mapExportFrameInsetOut').textContent = `${fmtOne(state.frame.inset)} мм`; render(); saveState(); });
    on('#mapExportFrameGap', 'input', () => { state.frame.gap = clamp(Number($('#mapExportFrameGap').value) || 1.5, .8, 5); $('#mapExportFrameGapOut').textContent = `${fmtOne(state.frame.gap)} мм`; render(); saveState(); });

    // сетка
    for (const name of ['Projection', 'Tiles', 'Grid']) {
      on('#mapExport' + name + 'Tab', 'click', () => {
        for (const pane of ['Projection', 'Tiles', 'Grid']) {
          $('#mapExport' + pane + 'Tab').setAttribute('aria-pressed', String(pane === name));
          $('#mapExport' + pane + 'Pane').hidden = pane !== name;
        }
      });
    }
    for (const [id, key] of [['#mapExportProjection', 'projection'], ['#mapExportSystem', 'projectionSystem']]) {
      on(id, 'change', () => {
        state[key] = $(id).value;
        syncProjectionUI(); commit(); refreshStyleTiles();
      });
    }
    on('#mapExportGridMode', 'change', () => { state.grid.mode = pick($('#mapExportGridMode').value, ['geo', 'rect', 'utm', 'gk'], 'geo'); saveState(); syncGridUI(); render(); });
    for (const key of Object.keys(gridPaint)) {
      if (mapColors[key]) continue;
      const id = '#mx-' + key, input = $(id);
      on(id, input.type === 'number' ? 'change' : 'input', () => {
        if (input.type === 'checkbox') state.grid[key] = input.checked;
        else state.grid[key] = num(input.value, gridPaint[key], +input.min, +input.max, false);
        if (key === 'haloWidth') state.grid.customText = true;
        syncGridPaint(); saveState(); render();
      });
    }
    on('#mx-resetPaint', 'click', () => {
      Object.assign(state.grid, gridPaint, gridLayoutDefaults); syncGridUI(); saveState(); render();
    });
    on('#mapExportGridStyle', 'change', () => { state.grid.style = pick($('#mapExportGridStyle').value, ['solid', 'dashed', 'cross'], 'solid'); saveState(); render(); });
    on('#mapExportGridFormat', 'change', () => { state.grid.format = pick($('#mapExportGridFormat').value, ['dd', 'dms', 'ddm'], 'dd'); saveState(); render(); });
    on('#mapExportGridLabelPos', 'change', () => { state.grid.labels = $('#mapExportGridLabelPos').value === 'all' ? 'all' : 'top-left'; if (state.style === 'military') { state.frame.labels = state.grid.labels; syncFrameUI(); } saveState(); render(); });
    on('#mapExportGridStepLon', 'change', () => { state.grid.stepLon = clamp(Number($('#mapExportGridStepLon').value) || 0, 0, 30); $('#mapExportGridStepLon').value = String(state.grid.stepLon); saveState(); render(); });
    on('#mapExportGridStepLat', 'change', () => { state.grid.stepLat = clamp(Number($('#mapExportGridStepLat').value) || 0, 0, 30); $('#mapExportGridStepLat').value = String(state.grid.stepLat); saveState(); render(); });
    on('#mapExportGridStepMeters', 'change', () => { state.grid.stepMeters = clamp(Math.round(Number($('#mapExportGridStepMeters').value) || 50), 1, 500); $('#mapExportGridStepMeters').value = String(state.grid.stepMeters); saveState(); render(); });
    on('#mapExportGridRotation', 'input', () => { state.grid.rotation = clamp(Number($('#mapExportGridRotation').value) || 0, -90, 90); $('#mapExportGridRotationOut').textContent = `${Math.round(state.grid.rotation)}°`; render(); saveState(); });

    // подписи и координаты
    on('#mapExportPlaceNames', 'change', () => {
      state.placeNames = $('#mapExportPlaceNames').checked; saveState(); refreshView(true);
    });
    for (const [key, sel] of [['title', '#mapExportTitle'], ['subtitle', '#mapExportSubtitle'], ['author', '#mapExportAuthor']]) on(sel, 'input', () => { state[key] = $(sel).value.slice(0, MAX_TEXT); saveState(); render(); if (selected === 'title') syncObjectUI(); });
    for (const [id, key] of [['#mapExportCoordGridToggle', 'coordGrid'], ['#mapExportMapGrid', 'coordGrid'],
      ['#mapExportMagMeridians', 'meridians'], ['#mapExportMag', 'mag'], ['#mapExportObjNorthMag', 'mag']]) {
      on(id, 'change', () => { state.show[key] = $(id).checked; syncChips(); saveState(); render(); });
    }

    on('#mapExportCoordFont', 'input', () => { state.coordFont = clamp(Number($('#mapExportCoordFont').value) || 2.1, 1.2, 5); $('#mapExportCoordFontOut').textContent = `${fmtOne(state.coordFont)} мм`; render(); saveState(); });
    on('#mapExportCoordFontFamily', 'change', () => { state.coordFontFamily = pick($('#mapExportCoordFontFamily').value, ['auto', 'sans', 'serif', 'mono', 'cond'], 'auto'); saveState(); render(); });
    on('#mapExportCoordWeight', 'change', () => { state.coordWeight = pick(Number($('#mapExportCoordWeight').value), [400, 600, 700], 600); saveState(); render(); });
    on('#mapExportCoordPlaceSeg', 'click', e => { const btn = e.target.closest('button[data-mx-coord-place]'); if (!btn) return; state.coordPlace = btn.dataset.mxCoordPlace === 'frame' ? 'frame' : 'inside'; saveState(); syncTextUI(); render(); });
    on('#mapExportCoordOffsetX', 'input', () => { state.coordOffsetX = clamp(Number($('#mapExportCoordOffsetX').value) || 0, -40, 40); $('#mapExportCoordOffsetXOut').textContent = `${fmtOne(state.coordOffsetX)} мм`; render(); saveState(); });
    on('#mapExportCoordOffsetY', 'input', () => { state.coordOffsetY = clamp(Number($('#mapExportCoordOffsetY').value) || 0, -40, 40); $('#mapExportCoordOffsetYOut').textContent = `${fmtOne(state.coordOffsetY)} мм`; render(); saveState(); });

    // объект
    on('#mapExportObjectPick', 'click', e => { const btn = e.target.closest('button[data-mx-select]'); if (!btn || btn.disabled) return; selected = btn.dataset.mxSelect; hoverKey = null; guides = null; syncObjectUI(); render(); });
    on('#mapExportObjRadius', 'input', () => { if (!selected || selected === 'north') return; state.radii[selected] = Number($('#mapExportObjRadius').value) || 0; $('#mapExportObjRadiusOut').textContent = fmtRadius(state.radii[selected]); render(); saveState(); });
    on('#mapExportObjScale', 'input', () => { if (!selected) return; applyObjectScale(selected, (Number($('#mapExportObjScale').value) || 100) / 100); const pct = Math.round(state.scales[selected] * 100); $('#mapExportObjScale').value = String(pct); $('#mapExportObjScaleOut').textContent = `${pct}%`; render(); });
    on('#mapExportObjScale', 'change', () => saveState());
    on('#mapExportObjX', 'change', commitObjectXY); on('#mapExportObjY', 'change', commitObjectXY);
    on('#mapExportObjReset', 'click', () => {
      if (!selected) return; const key = selected; delete state.positions[key]; state.scales[key] = 1; state.objStyles[key] = defaultObjStyles()[key]; if (key !== 'north') state.radii[key] = defaultRadius(key, state.style);
      if (key === 'legend') { state.legendOrder = []; state.legendHidden = []; state.legendTitle = true; }
      if (key === 'scale') state.scaleCfg = { numeric: true, named: false, linear: true, transverse: false, units: ['km'], manualDenom: 0 };
      if (key === 'north') state.northCfg = { trueN: true, magnetic: true, gridN: false, diagram: false };
      if (state.style === 'military') {
        const preset = defaultState();
        applyStaffSheet(preset);
        state.objStyles[key] = preset.objStyles[key];
        state.scales[key] = preset.scales[key];
        if (key === 'scale') state.scaleCfg = preset.scaleCfg;
        if (key === 'north') state.northCfg = preset.northCfg;
      }
      guides = null; dragging = null; hoverKey = null; saveState(); render(); syncObjectUI();
    });
    on('#mapExportObjVisible', 'change', () => { if (!selected || selected === 'watermark') return; state.show[selected] = $('#mapExportObjVisible').checked; saveState(); syncChips(); render(); syncObjectUI(); });
    on('#mapExportObjLock', 'change', () => { if (selected) { objCfg(selected).locked = $('#mapExportObjLock').checked; saveState(); render(); } });
    const moveLayer = front => { if (!selected) return; const z = [...(state.zOrder || DEFAULT_Z)], i = z.indexOf(selected); if (i < 0) return; z.splice(i, 1); if (front) z.push(selected); else z.unshift(selected); state.zOrder = z; saveState(); render(); syncObjectUI(); };
    on('#mapExportObjFront', 'click', () => moveLayer(true)); on('#mapExportObjBack', 'click', () => moveLayer(false));
    $$('.obj-align-grid [data-mx-align]').forEach(btn => btn.addEventListener('click', () => {
      if (!selected || !layout || !layout.objects[selected] || !layout.F || !viewDims) return;
      const b = layout.objects[selected], F = layout.F, a = btn.dataset.mxAlign; let x = b.x, y = b.y;
      if (a === 'left') x = F.x; else if (a === 'hcenter') x = F.x + (F.w - b.w) / 2; else if (a === 'right') x = F.x + F.w - b.w;
      else if (a === 'top') y = F.y; else if (a === 'vcenter') y = F.y + (F.h - b.h) / 2; else if (a === 'bottom') y = F.y + F.h - b.h;
      x = clampAxis(x, b.w, viewDims.w); y = clampAxis(y, b.h, viewDims.h); state.positions[selected] = { x: x / viewDims.w, y: y / viewDims.h }; saveState(); render(); syncObjectUI();
    }));
    on('#mapExportObjFill', 'change', () => { if (selected) { objCfg(selected).fill = $('#mapExportObjFill').checked; saveState(); render(); } });
    on('#mapExportObjBorder', 'change', () => { if (selected) { objCfg(selected).border = $('#mapExportObjBorder').checked; saveState(); render(); } });
    on('#mapExportObjAccent', 'change', () => { if (selected) { objCfg(selected).accent = $('#mapExportObjAccent').checked; saveState(); render(); } });
    on('#mapExportObjFontFamily', 'change', () => { if (!selected) return; objCfg(selected).font = $('#mapExportObjFontFamily').value; saveState(); render(); syncObjectUI(); });
    on('#mapExportObjFontScale', 'input', () => { if (!selected) return; const v = clamp(Number($('#mapExportObjFontScale').value) || 100, 70, 160); objCfg(selected).fontScale = v; $('#mapExportObjFontScaleOut').textContent = `Кегль ${v}%`; render(); saveState(); syncObjectUI(); });
    for (const [prop, sel] of [['weight', '#mapExportObjTitleWeight'], ['align', '#mapExportObjTitleAlign'], ['italic', '#mapExportObjTitleItalic'], ['upper', '#mapExportObjTitleUpper'], ['showSub', '#mapExportObjTitleSub'], ['showAuthor', '#mapExportObjTitleAuthor']]) {
      on(sel, 'change', () => { if (selected !== 'title') return; const cfg = objCfg('title'), el = $(sel); cfg[prop] = el.type === 'checkbox' ? el.checked : el.value; saveState(); render(); syncObjectUI(); });
    }
    on('#mapExportObjLegendDensity', 'change', () => { if (selected !== 'legend') return; objCfg('legend').density = $('#mapExportObjLegendDensity').value; saveState(); render(); syncObjectUI(); });
    on('#mapExportObjLegendTitleScale', 'input', () => { if (selected !== 'legend') return; const v = clamp(Number($('#mapExportObjLegendTitleScale').value) || 100, 70, 150); objCfg('legend').titleScale = v; $('#mapExportObjLegendTitleScaleOut').textContent = `${v}%`; render(); saveState(); syncObjectUI(); });
    on('#mapExportLegendEditor', 'click', () => LegendEditor.open(render,currentLegendModel().sections,state.legendTitle!==false,snapshot?.canvas, {
      pickColor:pickLegendColor,
      frameWidth(height) {
        const {w,h}=pageDims(), frame=getFrame(w,h);
        return legendDimensions(w,frame.h,height / LegendEditor.width).w;
      }
    }));
    LegendEditor.onImageReady(() => { if(dom.dialog.open)render(); });
    on('#mapExportLegendTitleToggle', 'change', () => { state.legendTitle = $('#mapExportLegendTitleToggle').checked; saveState(); render(); });
    on('#mapExportLegendItemsList', 'click', e => {
      const btn = e.target.closest('button[data-mx-legend-action]'); if (!btn) return;
      const action = btn.dataset.mxLegendAction, id = btn.dataset.id, all = lastLegendAll || [], hidden = new Set(state.legendHidden || []);
      if (action === 'toggle') { if (hidden.has(id)) hidden.delete(id); else hidden.add(id); state.legendHidden = [...hidden]; }
      else {
        const ids = all.map(s => s.id), i = ids.indexOf(id), j = action === 'up' ? i - 1 : i + 1; if (i < 0 || j < 0 || j >= ids.length) return;
        [ids[i], ids[j]] = [ids[j], ids[i]]; state.legendOrder = ids;
      }
      saveState(); render(); syncObjectUI();
    });
    const renderScaleSettings = () => { if (!activeScaleUnits().length && state.scaleCfg.linear !== false) { state.scaleCfg.units = ['km']; } saveState(); render(); syncObjectUI(); };
    on('#mapExportObjScaleNumeric', 'change', () => { state.scaleCfg.numeric = $('#mapExportObjScaleNumeric').checked; renderScaleSettings(); });
    on('#mapExportObjScaleNamed', 'change', () => { state.scaleCfg.named = $('#mapExportObjScaleNamed').checked; renderScaleSettings(); });
    on('#mapExportObjScaleLinear', 'change', () => { state.scaleCfg.linear = $('#mapExportObjScaleLinear').checked; renderScaleSettings(); });
    on('#mapExportObjScaleTransverse', 'change', () => { state.scaleCfg.transverse = $('#mapExportObjScaleTransverse').checked; renderScaleSettings(); });
    on('#mapExportScaleManualDenom', 'change', () => { state.scaleCfg.manualDenom = clamp(Math.round(Number($('#mapExportScaleManualDenom').value) || 0), 0, 80000000); renderScaleSettings(); });
    for (const [unit, sel] of [['m', '#mapExportScaleUnitM'], ['km', '#mapExportScaleUnitKm'], ['ft', '#mapExportScaleUnitFt'], ['mi', '#mapExportScaleUnitMi'], ['nmi', '#mapExportScaleUnitNmi']]) {
      on(sel, 'change', () => { const set = new Set(activeScaleUnits()); if ($(sel).checked) set.add(unit); else set.delete(unit); state.scaleCfg.units = SCALE_UNIT_ORDER.filter(u => set.has(u)); renderScaleSettings(); });
    }
    on('#mapExportObjScaleStyle', 'change', () => { if (selected !== 'scale') return; objCfg('scale').barStyle = $('#mapExportObjScaleStyle').value; saveState(); render(); });
    on('#mapExportObjScaleSegments', 'input', () => { if (selected !== 'scale') return; const v = clamp(Math.round(Number($('#mapExportObjScaleSegments').value) || 3), 2, 8); objCfg('scale').segments = v; $('#mapExportObjScaleSegmentsOut').textContent = String(v); render(); saveState(); });
    on('#mapExportObjScaleLabels', 'change', () => { if (selected !== 'scale') return; objCfg('scale').labels = $('#mapExportObjScaleLabels').checked; saveState(); render(); });
    on('#mapExportObjScaleTicks', 'change', () => { if (selected !== 'scale') return; objCfg('scale').ticks = $('#mapExportObjScaleTicks').checked; saveState(); render(); });
    on('#mapExportObjNorthVariant', 'change', () => { if (selected !== 'north') return; objCfg('north').variant = $('#mapExportObjNorthVariant').value; saveState(); render(); syncObjectUI(); });
    on('#mapExportObjNorthRing', 'change', () => { if (selected !== 'north') return; objCfg('north').ring = $('#mapExportObjNorthRing').checked; saveState(); render(); });
    on('#mapExportObjNorthLetter', 'change', () => { if (selected !== 'north') return; objCfg('north').letter = $('#mapExportObjNorthLetter').checked; saveState(); render(); });
    on('#mapExportObjNorthTrue', 'change', () => { state.northCfg.trueN = $('#mapExportObjNorthTrue').checked; saveState(); render(); });
    on('#mapExportObjNorthMagnetic', 'change', () => { state.northCfg.magnetic = $('#mapExportObjNorthMagnetic').checked; saveState(); render(); });
    on('#mapExportObjNorthGrid', 'change', () => { state.northCfg.gridN = $('#mapExportObjNorthGrid').checked; saveState(); render(); });
    on('#mapExportObjNorthDiagram', 'change', () => { state.northCfg.diagram = $('#mapExportObjNorthDiagram').checked; saveState(); render(); syncObjectUI(); });
    on('#mapExportObjWatermarkLogo', 'input', () => { if (selected !== 'watermark') return; const v = clamp(Number($('#mapExportObjWatermarkLogo').value) || 100, 70, 140); objCfg('watermark').logoScale = v; $('#mapExportObjWatermarkLogoOut').textContent = `${v}%`; render(); saveState(); });

    // закрытие / скачивание
    dom.close.addEventListener('click', () => close());
    dom.cancel.addEventListener('click', () => close());
    on('#mapExportTilesOn', 'change', () => {
      tilesEnabled = $('#mapExportTilesOn').checked; queueTiles();
    });
    on('#mapExportTileConfirm', 'click', () => {
      const button = $('#mapExportTileConfirm');
      button.hidden = true; tilesEnabled = true;
      refreshView(false, Number(button.dataset.count));
    });
    on('#mapExportTileStop', 'click', () => tileController?.abort());
    on('#mapExportPrintLOD', 'click', () => {
      state.tileZoom = null; tilesEnabled = true; queueTiles();
    });
    on('#mapExportLOD', 'input', () => {
      state.tileZoom = Number($('#mapExportLOD').value);
      tilesEnabled = true; queueTiles();
    });
    dom.download.addEventListener('click', () => downloadPng());
    window.addEventListener('resize', () => { positionColorPop(); });
    bindPointer();
  }

  // ---------- export / dialog lifecycle ----------
  function onDialogClose() {
    if (dom && dom.dialog.open) return;
    stopTiles(); tilesEnabled = false; plannedFootprint = '';
    viewSeq++; snapshot = null; selected = null; hoverKey = null; dragging = null; guides = null; layout = null; viewDims = null; renderCtx = null;
    lastComposition = { labels: [], topo: null, legend: null, grid: false, gridLabel: 'Координатная сетка', elevation: null }; lastLegendModel = null; lastLegendAll = [];
    if (cancelCapture) { cancelCapture(); cancelCapture = null; }
    if (!dom) return;
    closeColorPicker(false); dom.loading.hidden = true; dom.refresh.disabled = false; dom.download.disabled = true;
    zoomSheet(1);
    dom.preview.width = 0; dom.preview.height = 0;
    if (!exportBusy) syncStatus('Готово', false);
  }
  // Canvas encoders may write 96 dpi. Replace pHYs before IDAT without
  // copying the compressed image data into a second large buffer.
  async function pngDensity(blob, dpi) {
    const chunk = new Uint8Array(21), view = new DataView(chunk.buffer);
    view.setUint32(0, 9);
    view.setUint32(4, 0x70485973); // pHYs
    const ppm = Math.round(dpi / .0254);
    view.setUint32(8, ppm); view.setUint32(12, ppm); chunk[16] = 1;
    let crc = 0xffffffff;
    for (const byte of chunk.subarray(4, 17)) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    view.setUint32(17, ~crc);
    let offset = 33; // PNG signature and IHDR
    while (offset + 12 <= blob.size) {
      const header = new DataView(await blob.slice(offset, offset + 8).arrayBuffer());
      const type = header.getUint32(4);
      if (type === 0x70485973 || type === 0x49444154) {
        const end = type === 0x70485973 ? offset + header.getUint32(0) + 12 : offset;
        return new Blob([blob.slice(0, offset), chunk, blob.slice(end)], { type: 'image/png' });
      }
      offset += header.getUint32(0) + 12;
    }
    throw new Error('Некорректный PNG');
  }
  async function exportBlob() {
    if (brandLogo.decode && !brandLogo.naturalWidth) await brandLogo.decode();
    const frame = snapshot, dpi = state.dpi;
    if (!frame || frame.token !== viewSeq) throw new Error('Дождитесь снимка карты или обновите вид');
    const dims = pageDims(), p = pxDims(), canvas = document.createElement('canvas');
    canvas.width = p.w; canvas.height = p.h;
    const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas 2D недоступен');
    ctx.setTransform(p.w / dims.w, 0, 0, p.h / dims.h, 0, 0);
    drawPage(ctx, dims.w, dims.h, { preview: false, snap: frame });
    return await new Promise((resolve, reject) => {
      try {
        canvas.toBlob(blob => { if (frame.token !== viewSeq) reject(new Error('Вид изменился')); else if (blob) resolve(pngDensity(blob, dpi)); else reject(new Error('Не удалось сформировать PNG')); }, 'image/png');
      } catch (err) { reject(err); }
    });
  }
  function fileName(cfg = state) {
    const fmt = pick(cfg.format, Object.keys(PAPER), 'A4').replace(/[^A-Za-z0-9_-]/g, '') || 'A4';
    const orientation = cfg.orientation === 'landscape' ? 'landscape' : 'portrait';
    return ('geoloom-map-' + fmt + '-' + orientation + '.png').replace(/[^A-Za-z0-9_.-]/g, '');
  }
  async function downloadPng() {
    if (exportBusy || !snapshot || !dom) return;
    const token = viewSeq;
    exportBusy = true; dom.download.disabled = true; syncStatus('Рендер PNG…', true);
    try {
      const name = fileName();
      const blob = await exportBlob(); if (token !== viewSeq) return;
      const url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = name; a.style.display = 'none'; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      syncStatus('PNG передан для сохранения', false);
    } catch (err) {
      if (token !== viewSeq) return; syncStatus('Ошибка экспорта', false);
      try { if (typeof notify === 'function') notify('Не удалось сохранить PNG: ' + (err && err.message ? err.message : 'ошибка')); } catch {}
    } finally {
      exportBusy = false;
      if (dom) { dom.download.disabled = !snapshot || viewSeq !== token; if (!dom.dialog.open) syncStatus('Готово', false); }
      render();
    }
  }
  function snapshotInfo() {
    if (!snapshot) return { width: 0, height: 0, ready: false, blankRatio: 1, bearing: 0, northUp: true, camera: null, pitch: null, reliefActive: false, center: null };
    return {
      tiles: snapshot.tiles ? { ...snapshot.tiles } : null, width: snapshot.canvas.width, height: snapshot.canvas.height, ready: true, blankRatio: snapshot.empty, credits: snapshot.credits, metersPerPixel: snapshot.metersPerPixel,
      cssWidth: snapshot.cssW, cssHeight: snapshot.cssH, dpr: snapshot.dpr, zoom: snapshot.zoom, center: snapshot.center ? [...snapshot.center] : null,
      bearing: 0, pitch: snapshot.pitch || 0, camera: snapshot.camera || 'top', reliefActive: !!snapshot.reliefActive, northUp: true
    };
  }
  function currentLegendModel() {
    if (lastLegendModel) return JSON.parse(JSON.stringify(lastLegendModel));
    return { title: 'Легенда', subtitle: '', rows: [], entries: [], sections: [], all: [], topoActive: false, grid: false, gridLabel: 'Координатная сетка', elevation: null, labels: [] };
  }
  function labels() { return lastComposition.labels.slice(); }
  function info() { return { settings: publicState(), snapshot: snapshotInfo(), legend: currentLegendModel(), labels: labels() }; }
  function renderPreview() { if (dom) { syncControls(); render(); } }
  function open() {
    const d = buildDom();
    if (!d.dialog.open) {
      try { if (typeof d.dialog.showModal === 'function') d.dialog.showModal(); else d.dialog.setAttribute('open', ''); }
      catch { d.dialog.setAttribute('open', ''); }
    }
    syncControls(); render();
    return refreshView(true);
  }
  function close() {
    if (!dom || !dom.dialog) return;
    if (dom.dialog.open) {
      stopTiles(); snapshot = null; viewSeq++; dom.download.disabled = true;
      try { dom.dialog.close(); } catch { dom.dialog.removeAttribute('open'); onDialogClose(); }
    }
  }

  buildDom();
  // Current rendered composition only. Keep the same active-source credits as the print dialog.
  async function viewPng(signal) {
    if (dom?.dialog.open || exportBusy || cancelCapture || signal.aborted) throw Error();
    await waitMapIdle(1000);
    if (dom?.dialog.open || cancelCapture || signal.aborted) throw Error();
    const mc = map.getCanvas();
    if (mc.width * mc.height > 24000000 || mc.width < 120) throw Error();
    const shot = await captureMap({ camera: 'tilt' });
    if (!shot || signal.aborted) throw Error();
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    const font = Math.max(12, Math.round(12 * shot.dpr)), lineHeight = font + 5;
    const setFont = () => { ctx.font = font + 'px sans-serif'; };
    setFont();
    const lines = [''];
    for (const word of ('GeoLoom · ' + shot.credits).split(' ')) {
      const next = (lines.at(-1) + ' ' + word).trim();
      if (ctx.measureText(next).width > shot.width - 16) lines.push(word);
      else lines[lines.length - 1] = next;
    }
    const height = shot.height + lines.length * lineHeight + 10;
    if (height * shot.width > 24000000) throw Error();
    canvas.width = shot.width; canvas.height = height;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, height);
    ctx.drawImage(shot.canvas, 0, 0);
    setFont(); ctx.fillStyle = '#111';
    lines.forEach((s, i) => ctx.fillText(s, 8, shot.height + (i + 1) * lineHeight, shot.width - 16));
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob || signal.aborted || blob.size > 23000000) throw Error();
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    return { dataUrl, credits: shot.credits };
  }

  window.MapExport = { viewPng, open, close, state: () => publicState(), renderPreview, exportBlob: () => exportBlob(), snapshotInfo, legendModel: currentLegendModel, labels, info };
})();
