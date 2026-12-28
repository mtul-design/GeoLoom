'use strict';
/* GeoLoom · прототип нового окна экспорта карты.
   Standalone-страница: не подключена к приложению, данные легенд и картинки — демонстрационные. */
(() => {
  const Proj = window.GeoLoomProj, TileLib = window.GeoLoomTiles;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const SANS = '"IBM Plex Sans", "Segoe UI", sans-serif';
  const MONO = '"IBM Plex Mono", Consolas, monospace';
  const SERIF = 'Georgia, "Times New Roman", serif';
  const COND = '"Arial Narrow", "Roboto Condensed", sans-serif';

  const FORMATS = { A3: [297, 420], A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4] };
  const ORIENT_LABEL = { portrait: 'Книжная', landscape: 'Альбомная' };

  // ---------------------------------------------------------------------------
  // Стили: бумага, шрифты, рамка, титульный блок и легенда. Тени не рисуются.
  // ---------------------------------------------------------------------------
  const STYLE_ORDER = ['clean', 'atlas', 'military', 'swiss', 'marine', 'engineering', 'science', 'engraving', 'dark', 'poster'];
  const STYLES = {
    clean: {
      label: 'Чистый', desc: 'Белый лист, графит и один синий акцент — для отчётов и презентаций.',
      paper: '#ffffff', ink: '#17212b', muted: '#66727d', accent: '#2f6fb0', dark: false,
      display: SANS, body: SANS, mono: MONO, filter: 'saturate(.97) contrast(1.02)', overlay: null,
      mapRadius: 1.6, gridAlpha: .16, gridColor: 'rgba(255,255,255,.22)', frameKind: 'hair', frameColor: 'rgba(23,33,43,.42)',
      title: { layout: 'left', font: SANS, weight: 700, size: 7.2, upper: false, subFont: SANS, subWeight: 500, subSize: 2.95, subItalic: false, subUpper: false, authorSize: 2.1, bg: 'rgba(255,255,255,.94)', border: 'rgba(23,33,43,.16)', bw: .22, radius: 1.8, padX: 4.2, padY: 3.1, minW: 88, maxW: 150, accent: 'bar', accentW: 1.1, accentColor: '#2f6fb0' },
      legend: { bg: 'rgba(255,255,255,.94)', border: 'rgba(23,33,43,.16)', bw: .22, radius: 1.8, titleFont: SANS, titleW: 700, titleS: 3.7, titleUpper: false, bodyFont: SANS, bodyW: 500, bodyS: 2.35, tickFont: MONO, tickS: 2.0, accent: 'top', accentW: .55, accentColor: '#2f6fb0' },
      scale: { bg: 'rgba(255,255,255,.88)', border: 'rgba(23,33,43,.18)', bw: .2, radius: 1.2, font: MONO, weight: 500, text: '#17212b', on: '#17212b', off: '#ffffff' },
      pos: { title: 'tl', legend: 'br', north: 'tr', scale: 'bl' }
    },
    atlas: {
      label: 'Атлас', desc: 'Слоновая кость, тёмно-синие чернила и двойная рамка с делениями — академическая классика.',
      paper: '#f7f2e7', ink: '#1d2d44', muted: '#5f6a76', accent: '#9e3d2f', dark: false,
      display: SERIF, body: SERIF, mono: MONO, filter: 'saturate(.9) sepia(.08) contrast(1.02)', overlay: null,
      mapRadius: 0, gridAlpha: .25, gridColor: 'rgba(255,255,255,.24)', frameKind: 'atlas',
      title: { layout: 'center', font: SERIF, weight: 700, size: 6.9, upper: false, subFont: SERIF, subWeight: 400, subSize: 3.0, subItalic: true, subUpper: false, authorSize: 2.0, bg: 'rgba(247,242,231,.95)', border: 'rgba(29,45,68,.58)', bw: .3, radius: .3, padX: 5.2, padY: 3.4, minW: 100, maxW: 162, accent: 'double', accentW: .28, accentColor: '#1d2d44' },
      legend: { bg: 'rgba(247,242,231,.95)', border: 'rgba(29,45,68,.58)', bw: .28, radius: .3, titleFont: SERIF, titleW: 700, titleS: 3.8, titleUpper: false, bodyFont: SERIF, bodyW: 500, bodyS: 2.35, tickFont: MONO, tickS: 1.95, accent: 'double', accentW: .22, accentColor: '#1d2d44' },
      scale: { bg: 'rgba(247,242,231,.92)', border: 'rgba(29,45,68,.5)', bw: .22, radius: .3, font: MONO, weight: 500, text: '#1d2d44', on: '#1d2d44', off: '#f7f2e7' },
      pos: { title: 'tc', legend: 'bl', north: 'tr', scale: 'bc' }
    },
    military: {
      label: 'Генштаб', desc: 'Песочная бумага, плотная рамка с делениями и сжатый гротеск — топографическая классика.',
      paper: '#f3eed8', ink: '#292720', muted: '#5f5a4c', accent: '#b8792e', dark: false,
      display: COND, body: COND, mono: MONO, filter: 'saturate(.7) sepia(.16) contrast(1.02) brightness(.98)', overlay: null,
      mapRadius: 0, gridAlpha: .2, gridColor: 'rgba(255,255,255,.22)', frameKind: 'military',
      title: { layout: 'left', font: COND, weight: 700, size: 7.8, upper: true, subFont: COND, subWeight: 700, subSize: 2.95, subItalic: false, subUpper: true, authorSize: 2.05, bg: 'rgba(246,241,223,.95)', border: 'rgba(41,39,32,.7)', bw: .35, radius: 0, padX: 4.4, padY: 3.0, minW: 98, maxW: 156, accent: 'banner', accentW: .65, accentColor: '#292720' },
      legend: { bg: 'rgba(246,241,223,.95)', border: 'rgba(41,39,32,.65)', bw: .3, radius: 0, titleFont: COND, titleW: 700, titleS: 3.9, titleUpper: true, bodyFont: COND, bodyW: 700, bodyS: 2.35, tickFont: MONO, tickS: 1.95, accent: 'top', accentW: .65, accentColor: '#292720' },
      scale: { bg: 'rgba(246,241,223,.9)', border: 'rgba(41,39,32,.65)', bw: .24, radius: 0, font: MONO, weight: 500, text: '#292720', on: '#292720', off: '#f3eed8' },
      pos: { title: 'tl', legend: 'br', north: 'tr', scale: 'bl' }
    },
    swiss: {
      label: 'Швейцарская топография', desc: 'Светлый лист, коричневые горизонтали и холодная тень — для гор и походов.',
      paper: '#fafaf6', ink: '#26332c', muted: '#67726b', accent: '#9f7856', accent2: '#526a80', dark: false,
      display: SANS, body: SANS, mono: MONO, filter: 'saturate(.86) contrast(1.03) brightness(1.02)', overlay: null,
      mapRadius: 1.2, gridAlpha: .14, gridColor: 'rgba(255,255,255,.22)', frameKind: 'swiss',
      title: { layout: 'left', font: SANS, weight: 600, size: 6.8, upper: false, subFont: SANS, subWeight: 500, subSize: 2.95, subItalic: false, subUpper: false, authorSize: 2.05, bg: 'rgba(250,250,246,.95)', border: 'rgba(38,51,44,.16)', bw: .22, radius: 1.0, padX: 4.2, padY: 3.0, minW: 88, maxW: 150, accent: 'top', accentW: .55, accentColor: '#9f7856' },
      legend: { bg: 'rgba(251,251,247,.96)', border: 'rgba(38,51,44,.22)', bw: .22, radius: 1.4, titleFont: SANS, titleW: 600, titleS: 3.6, titleUpper: false, bodyFont: SANS, bodyW: 500, bodyS: 2.3, tickFont: MONO, tickS: 1.95, accent: 'top', accentW: .5, accentColor: '#9f7856' },
      scale: { bg: 'rgba(250,250,246,.86)', border: 'rgba(38,51,44,.22)', bw: .2, radius: 1.0, font: SANS, weight: 500, text: '#26332c', on: '#9f7856', off: '#fafaf6' },
      pos: { title: 'tl', legend: 'bl', north: 'tr', scale: 'br' }
    },
    marine: {
      label: 'Морской атлас', desc: 'Холодные синие тона, двойная рамка и роза ветров — для моря, флота и глубин.',
      paper: '#f2f7f8', ink: '#12354a', muted: '#4f6c7e', accent: '#2864a5', accent2: '#61badb', dark: false,
      display: SERIF, body: SANS, mono: MONO, filter: 'none', overlay: null,
      mapRadius: 0, gridAlpha: .2, gridColor: 'rgba(255,255,255,.24)', frameKind: 'marine',
      title: { layout: 'center', font: SERIF, weight: 700, size: 7.2, upper: false, subFont: SERIF, subWeight: 400, subSize: 3.0, subItalic: true, subUpper: false, authorSize: 2.05, bg: 'rgba(244,250,251,.95)', border: 'rgba(40,100,165,.58)', bw: .32, radius: .6, padX: 5.0, padY: 3.4, minW: 100, maxW: 162, accent: 'double', accentW: .28, accentColor: '#2864a5' },
      legend: { bg: 'rgba(244,250,251,.95)', border: 'rgba(40,100,165,.58)', bw: .28, radius: .8, titleFont: SERIF, titleW: 700, titleS: 3.9, titleUpper: false, bodyFont: SANS, bodyW: 500, bodyS: 2.35, tickFont: MONO, tickS: 1.95, accent: 'top', accentW: .6, accentColor: '#2864a5' },
      scale: { bg: 'rgba(244,250,251,.9)', border: 'rgba(40,100,165,.5)', bw: .22, radius: .5, font: MONO, weight: 500, text: '#12354a', on: '#2864a5', off: '#e8f4f7' },
      pos: { title: 'tc', legend: 'br', north: 'tr', scale: 'bl' }
    },
    engineering: {
      label: 'Инженерный план', desc: 'Чёрно-белый чертёж, сетка и основная надпись — для отчётов и согласований.',
      paper: '#ffffff', ink: '#151515', muted: '#606060', accent: '#b33a27', dark: false,
      display: SANS, body: SANS, mono: MONO, filter: 'grayscale(1) contrast(1.05) brightness(1.12)', overlay: null,
      mapRadius: 0, gridAlpha: .32, gridColor: 'rgba(20,20,20,.28)', frameKind: 'engineering',
      title: { layout: 'table', font: SANS, weight: 700, size: 6.0, upper: true, subFont: SANS, subWeight: 500, subSize: 2.7, subItalic: false, subUpper: false, authorSize: 2.05, bg: '#ffffff', border: '#151515', bw: .45, radius: 0, padX: 4.2, padY: 2.8, minW: 98, maxW: 150, accent: 'table', accentW: .5, accentColor: '#151515' },
      legend: { bg: '#ffffff', border: '#151515', bw: .35, radius: 0, titleFont: SANS, titleW: 700, titleS: 3.7, titleUpper: true, bodyFont: SANS, bodyW: 500, bodyS: 2.3, tickFont: MONO, tickS: 2.0, accent: 'top', accentW: .65, accentColor: '#151515' },
      scale: { bg: '#ffffff', border: '#151515', bw: .28, radius: 0, font: MONO, weight: 500, text: '#151515', on: '#151515', off: '#ffffff' },
      pos: { title: 'br', legend: 'bl', north: 'tr', scale: 'bc' }
    },
    science: {
      label: 'Научная карта', desc: 'Светлое поле, бирюзовый акцент и тёплая шкала — для измерений и расчётных поверхностей.',
      paper: '#f7f8f5', ink: '#192b37', muted: '#5f6d70', accent: '#167e87', accent2: '#dd713a', dark: false,
      display: SANS, body: SANS, mono: MONO, filter: 'saturate(.95) contrast(1.02) brightness(1.01)', overlay: null,
      mapRadius: 1.0, gridAlpha: .15, gridColor: 'rgba(255,255,255,.22)', frameKind: 'science',
      title: { layout: 'left', font: SANS, weight: 600, size: 6.8, upper: false, subFont: SANS, subWeight: 500, subSize: 2.95, subItalic: false, subUpper: false, authorSize: 2.05, bg: 'rgba(250,251,248,.95)', border: 'rgba(25,43,55,.14)', bw: .22, radius: 1.4, padX: 4.2, padY: 3.0, minW: 88, maxW: 150, accent: 'top', accentW: .6, accentColor: '#167e87' },
      legend: { bg: 'rgba(255,255,255,.95)', border: 'rgba(25,43,55,.18)', bw: .22, radius: 1.6, titleFont: SANS, titleW: 600, titleS: 3.6, titleUpper: false, bodyFont: SANS, bodyW: 500, bodyS: 2.3, tickFont: MONO, tickS: 1.95, accent: 'bar', accentW: 1.1, accentColor: '#167e87' },
      scale: { bg: 'rgba(255,255,255,.9)', border: 'rgba(25,43,55,.18)', bw: .2, radius: 1.2, font: MONO, weight: 500, text: '#192b37', on: '#167e87', off: '#ffffff' },
      pos: { title: 'tl', legend: 'bl', north: 'tr', scale: 'br' }
    },
    engraving: {
      label: 'Гравюра', desc: 'Пергамент, сепия и тонкие орнаменты — для исторических и подарочных карт.',
      paper: '#ead9b4', ink: '#483322', muted: '#6e553b', accent: '#923f2c', accent2: '#87623d', dark: false,
      display: SERIF, body: SERIF, mono: MONO, filter: 'sepia(.42) saturate(.78) contrast(.98) brightness(.96)', overlay: null,
      mapRadius: 0, gridAlpha: .18, gridColor: 'rgba(255,246,222,.22)', frameKind: 'engraving',
      title: { layout: 'center', font: SERIF, weight: 700, size: 6.7, upper: false, subFont: SERIF, subWeight: 400, subSize: 3.0, subItalic: true, subUpper: false, authorSize: 2.0, bg: 'rgba(239,224,193,.95)', border: 'rgba(72,51,34,.75)', bw: .35, radius: .4, padX: 5.2, padY: 3.5, minW: 100, maxW: 162, accent: 'double', accentW: .25, accentColor: '#483322' },
      legend: { bg: 'rgba(239,224,193,.95)', border: 'rgba(72,51,34,.75)', bw: .3, radius: .4, titleFont: SERIF, titleW: 700, titleS: 3.9, titleUpper: false, bodyFont: SERIF, bodyW: 500, bodyS: 2.35, tickFont: MONO, tickS: 1.95, accent: 'double', accentW: .2, accentColor: '#483322' },
      scale: { bg: 'rgba(239,224,193,.92)', border: 'rgba(72,51,34,.7)', bw: .22, radius: .3, font: MONO, weight: 500, text: '#483322', on: '#483322', off: '#ead9b4' },
      pos: { title: 'tc', legend: 'br', north: 'tr', scale: 'bl' }
    },
    dark: {
      label: 'Тёмный атлас', desc: 'Графит, холодный свет и янтарный акцент — для спутников, ночных огней и экранов.',
      paper: '#171b1f', ink: '#eef1f2', muted: '#9ba8af', accent: '#f0a24a', dark: true,
      display: SANS, body: SANS, mono: MONO, filter: 'saturate(.92) brightness(.86) contrast(1.04)', overlay: 'rgba(10,15,20,.16)',
      mapRadius: 1.2, gridAlpha: .2, gridColor: 'rgba(255,255,255,.2)', frameKind: 'dark',
      title: { layout: 'left', font: SANS, weight: 800, size: 7.2, upper: true, subFont: SANS, subWeight: 500, subSize: 2.95, subItalic: false, subUpper: false, authorSize: 2.05, bg: 'rgba(31,38,43,.95)', border: 'rgba(238,241,242,.25)', bw: .24, radius: 1.4, padX: 4.4, padY: 3.2, minW: 92, maxW: 150, accent: 'bar', accentW: 1.2, accentColor: '#f0a24a' },
      legend: { bg: 'rgba(31,38,43,.95)', border: 'rgba(238,241,242,.26)', bw: .24, radius: 1.4, titleFont: SANS, titleW: 700, titleS: 3.6, titleUpper: true, bodyFont: SANS, bodyW: 500, bodyS: 2.3, tickFont: MONO, tickS: 1.95, accent: 'top', accentW: .55, accentColor: '#f0a24a' },
      scale: { bg: 'rgba(31,38,43,.92)', border: 'rgba(238,241,242,.28)', bw: .2, radius: 1.0, font: MONO, weight: 500, text: '#eef1f2', on: '#eef1f2', off: '#283238' },
      pos: { title: 'tl', legend: 'br', north: 'tr', scale: 'bl' }
    },
    poster: {
      label: 'Плакат', desc: 'Крупная типографика, коралловые акценты и геометрия — для стены и соцсетей.',
      paper: '#f7efe1', ink: '#163f46', muted: '#5d6a6c', accent: '#ee6c4d', accent2: '#1f7a83', dark: false,
      display: SANS, body: SANS, mono: MONO, filter: 'saturate(1.08) contrast(1.03)', overlay: null,
      mapRadius: 0, gridAlpha: .14, gridColor: 'rgba(255,255,255,.22)', frameKind: 'poster',
      title: { layout: 'left', font: SANS, weight: 800, size: 7.5, upper: true, subFont: SANS, subWeight: 600, subSize: 3.1, subItalic: false, subUpper: false, authorSize: 2.2, bg: 'rgba(249,242,230,.97)', border: '#163f46', bw: .55, radius: 0, padX: 4.4, padY: 3.4, minW: 98, maxW: 156, accent: 'bar', accentW: 2.2, accentColor: '#ee6c4d' },
      legend: { bg: 'rgba(249,242,230,.97)', border: '#163f46', bw: .5, radius: 0, titleFont: SANS, titleW: 800, titleS: 3.9, titleUpper: true, bodyFont: SANS, bodyW: 600, bodyS: 2.35, tickFont: MONO, tickS: 2.0, accent: 'bar', accentW: 1.6, accentColor: '#ee6c4d' },
      scale: { bg: 'rgba(249,242,230,.96)', border: '#163f46', bw: .4, radius: 0, font: MONO, weight: 600, text: '#163f46', on: '#163f46', off: '#f7efe1' },
      pos: { title: 'tl', legend: 'bl', north: 'tr', scale: 'br' }
    }
  };
  for (const [id, st] of Object.entries(STYLES)) st.id = id;

  // ---------------------------------------------------------------------------
  // Демонстрационные слои: одна и та же карта Италии в разных источниках.
  // ---------------------------------------------------------------------------
  const DEMO = {
    satellite: { title: 'Спутник · Sentinel-2', img: '../../app/data/layer-previews/satellite.webp', attrib: 'GeoLoom · © EOX Sentinel-2 (CC BY 4.0) · Natural Earth' },
    emodnet: { title: 'EMODnet Bathymetry', img: '../../app/data/layer-previews/emodnet.webp', attrib: 'GeoLoom · © EMODnet Bathymetry · © OpenStreetMap contributors' },
    opentopo: { title: 'OpenTopoMap', img: '../../app/data/layer-previews/opentopo.webp', attrib: 'GeoLoom · © OpenTopoMap (CC BY-SA) · © OpenStreetMap contributors' },
    temp2m: { title: 'Температура 2 м', img: '../../app/data/layer-previews/temp2m.webp', attrib: 'GeoLoom · ECMWF Open Data (CC BY 4.0)' }
  };
  const WEATHER_TEMP_STOPS = [[0, '#27156e'], [.14, '#2446c7'], [.28, '#2788e8'], [.4, '#57c8e8'], [.5, '#c8f0e4'], [.59, '#64c86a'], [.69, '#f4e35a'], [.79, '#ff9d2e'], [.89, '#e7482b'], [1, '#7a0d2d']];
  const EMODNET_STOPS = [[0, '#fe5960'], [.125, '#f92e10'], [.25, '#faf308'], [.375, '#c9fb00'], [.5, '#71e044'], [.625, '#00e7d6'], [.75, '#0023f6'], [.875, '#000051'], [1, '#00003e']];
  const EMODNET_TICKS = [{ at: 0, label: '0' }, { at: .125, label: '10' }, { at: .25, label: '50' }, { at: .375, label: '150' }, { at: .5, label: '450' }, { at: .625, label: '1000' }, { at: .75, label: '2000' }, { at: .875, label: '3500' }, { at: 1, label: '6000' }];

  function baseLegendModel(demo) {
    if (demo === 'emodnet') return { sections: [{ id: 'depth', kind: 'scale', caption: 'Глубина, м', stops: EMODNET_STOPS, ticks: EMODNET_TICKS }] };
    if (demo === 'temp2m') return {
      sections: [{ id: 'temp', kind: 'scale', caption: 'Температура, °C', stops: WEATHER_TEMP_STOPS, ticks: [{ at: 0, label: '−40' }, { at: .235, label: '−20' }, { at: .47, label: '0' }, { at: .706, label: '20' }, { at: .941, label: '40' }] }]
    };
    if (demo === 'opentopo') return {
      sections: [
        { id: 'forest', kind: 'symbol', shape: 'fill', color: '#8efd67', label: 'Лес' },
        { id: 'water', kind: 'symbol', shape: 'fill', color: '#84c5f4', label: 'Вода' },
        { id: 'contours', kind: 'symbol', shape: 'line', color: '#a77d52', label: 'Горизонтали', width: 1.1 },
        { id: 'roads', kind: 'symbol', shape: 'line', color: '#fdb548', label: 'Магистрали', width: 2.3 },
        { id: 'trails', kind: 'symbol', shape: 'dash', color: '#5d5d5d', label: 'Тропы' }
      ]
    };
    return {
      sections: [
        { id: 's2', kind: 'row', label: 'Спутник · Sentinel-2', stops: [[0, '#2c6b4f'], [.45, '#b6a174'], [1, '#2c5f8f']] },
        { id: 'elev', kind: 'scale', caption: 'Высоты, м', stops: [[0, '#3e7a4f'], [.35, '#a89c6e'], [.68, '#d8c7a2'], [1, '#f5f2e8']], ticks: [{ at: 0, label: '0' }, { at: .33, label: '1000' }, { at: .67, label: '2000' }, { at: 1, label: '3000' }] },
        { id: 'route', kind: 'symbol', shape: 'line', color: '#e9a44c', label: 'Избранный маршрут', width: 1.8 }
      ]
    };
  }
  function sectionLabel(sec) { return sec.caption || sec.label || sec.id; }
  function getLegendModel(stateRef) {
    const base = baseLegendModel(stateRef.demoLayer);
    const byId = new Map(base.sections.map(s => [s.id, s]));
    const ordered = [];
    for (const id of Array.isArray(stateRef.legendOrder) ? stateRef.legendOrder : []) {
      if (byId.has(id) && !ordered.some(s => s.id === id)) { ordered.push(byId.get(id)); byId.delete(id); }
    }
    for (const s of base.sections) if (byId.has(s.id)) ordered.push(s);
    const hidden = new Set(stateRef.legendHidden || []);
    return { sections: ordered.filter(s => !hidden.has(s.id)), all: ordered };
  }
  function legendModelForThumb(demo) { return baseLegendModel(demo); }

  // Цветокоррекция карты: стиль не тонирует карту, пока пользователь не двинул ползунок.
  function mapFilterFor(st, stateRef) {
    const t = clamp((stateRef.mapTint || 0) / 100, 0, 1);
    if (t <= 0) return 'none';
    switch (st.id) {
      case 'atlas': return `saturate(${1 - .1 * t}) sepia(${.08 * t}) contrast(${1 + .02 * t})`;
      case 'military': return `saturate(${1 - .3 * t}) sepia(${.16 * t}) contrast(${1 + .02 * t}) brightness(${1 - .02 * t})`;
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
  function mapOverlayFor(st, stateRef) {
    const t = clamp((stateRef.mapTint || 0) / 100, 0, 1);
    if (t <= 0) return null;
    if (st.id === 'dark') return `rgba(10,15,20,${(.16 * t).toFixed(3)})`;
    return null;
  }

  // ---------------------------------------------------------------------------
  // WMM2025 (NOAA/NCEI): реальное магнитное склонение для координат листа.
  // ---------------------------------------------------------------------------
  const WMM_COF = {"gnm": [0.0, -29351.8, -1410.8, -2556.6, 2951.1, 1649.3, 1361.0, -2404.1, 1243.8, 453.6, 895.0, 799.5, 55.7, -281.1, 12.1, -233.2, 368.9, 187.2, -138.7, -142.0, 20.9, 64.4, 63.8, 76.9, -115.7, -40.9, 14.9, -60.7, 79.5, -77.0, -8.8, 59.3, 15.8, 2.5, -11.1, 14.2, 23.2, 10.8, -17.5, 2.0, -21.7, 16.9, 15.0, -16.8, 0.9, 4.6, 7.8, 3.0, -0.2, -2.5, -13.1, 2.4, 8.6, -8.7, -12.9, -1.3, -6.4, 0.2, 2.0, -1.0, -0.6, -0.9, 1.5, 0.9, -2.7, -3.9, 2.9, -1.5, -2.5, 2.4, -0.6, -0.1, -0.6, -0.1, 1.1, -1.0, -0.2, 2.6, -2.0, -0.2, 0.3, 1.2, -1.3, 0.6, 0.6, 0.5, -0.1, -0.4, -0.2, -1.3, -0.7], "hnm": [0.0, 0.0, 4545.4, 0.0, -3133.6, -815.1, 0.0, -56.6, 237.5, -549.5, 0.0, 278.6, -133.9, 212.0, -375.6, 0.0, 45.4, 220.2, -122.9, 43.0, 106.1, 0.0, -18.4, 16.8, 48.8, -59.8, 10.9, 72.7, 0.0, -48.9, -14.4, -1.0, 23.4, -7.4, -25.1, -2.3, 0.0, 7.1, -12.6, 11.4, -9.7, 12.7, 0.7, -5.2, 3.9, 0.0, -24.8, 12.2, 8.3, -3.3, -5.2, 7.2, -0.6, 0.8, 10.0, 0.0, 3.3, 0.0, 2.4, 5.3, -9.1, 0.4, -4.2, -3.8, 0.9, -9.1, 0.0, 0.0, 2.9, -0.6, 0.2, 0.5, -0.3, -1.2, -1.7, -2.9, -1.8, -2.3, 0.0, -1.3, 0.7, 1.0, -1.4, 0.0, 0.6, -0.1, 0.8, 0.1, -1.0, 0.1, 0.2], "gtnm": [0.0, 12.0, 9.7, -11.6, -5.2, -8.0, -1.3, -4.2, 0.4, -15.6, -1.6, -2.4, -6.0, 5.6, -7.0, 0.6, 1.4, 0.0, 0.6, 2.2, 0.9, -0.2, -0.4, 0.9, 1.2, -0.9, 0.3, 0.9, 0.0, -0.1, -0.1, 0.5, -0.1, -0.8, -0.8, 0.8, -0.1, 0.2, 0.0, 0.5, -0.1, 0.3, 0.2, 0.0, 0.2, 0.0, -0.1, 0.1, 0.3, -0.3, 0.0, 0.3, -0.1, 0.1, -0.1, 0.1, 0.0, 0.1, 0.1, 0.0, -0.3, 0.0, -0.1, -0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -0.1, 0.0, 0.0, -0.1, -0.1, -0.1, -0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.1, 0.0, 0.0, 0.0, -0.1, 0.0, -0.1], "htnm": [0.0, 0.0, -21.5, 0.0, -27.7, -12.1, 0.0, 4.0, -0.3, -4.1, 0.0, -1.1, 4.1, 1.6, -4.4, 0.0, -0.5, 2.2, 0.4, 1.7, 1.9, 0.0, 0.3, -1.6, -0.4, 0.9, 0.7, 0.9, 0.0, 0.6, 0.5, -0.8, 0.0, -1.0, 0.6, -0.2, 0.0, -0.2, 0.5, -0.4, 0.4, -0.5, -0.6, 0.3, 0.2, 0.0, -0.3, 0.3, -0.3, 0.3, 0.2, -0.1, -0.2, 0.4, 0.1, 0.0, 0.0, 0.0, -0.2, 0.1, -0.1, 0.1, 0.0, -0.1, 0.2, 0.0, 0.0, 0.0, 0.1, 0.0, 0.1, 0.0, 0.0, 0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -0.1, 0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, -0.1]};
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
    return Math.atan2(east, north * Math.cos(psi) + down * Math.sin(psi)) / D2R;
  }
  function mapCenterDeclination(stateRef, F) {
    const geo = pageToGeo(stateRef, F, F.x + F.w / 2, F.y + F.h / 2);
    return wmmDeclination(geo.lat, geo.lon, 0, GEO_YEAR);
  }

  // ---------------------------------------------------------------------------
  // Состояние
  // ---------------------------------------------------------------------------
  function defaultObjStyles() {
    return {
      title: { opacity: 100, rotate: 0, locked: false, fill: true, border: true, accent: true, font: 'auto', weight: 'auto', italic: false, upper: null, align: 'auto', fontScale: 100, ink: '', accentColor: '', showSub: true, showAuthor: true },
      legend: { opacity: 100, rotate: 0, locked: false, fill: true, border: true, accent: true, font: 'auto', fontScale: 100, titleScale: 100, density: 'normal', ink: '', accentColor: '' },
      scale: { opacity: 100, rotate: 0, locked: false, fill: true, border: true, font: 'auto', fontScale: 100, segments: 3, units: 'km', labels: true, ticks: true, barStyle: 'segmented', ink: '', accentColor: '' },
      north: { opacity: 100, rotate: 0, locked: false, variant: 'auto', ring: true, letter: true, ink: '' },
      watermark: { opacity: 100, rotate: 0, locked: false, fill: true, border: true, logoScale: 100, ink: '' }
    };
  }
  function defaultZOrder() { return ['legend', 'scale', 'north', 'title', 'watermark']; }
  function fontChoice(name, fallback) { return name === 'sans' ? SANS : name === 'serif' ? SERIF : name === 'mono' ? MONO : name === 'cond' ? COND : fallback; }
  function objCfg(key) {
    if (!state.objStyles) state.objStyles = defaultObjStyles();
    if (!state.objStyles[key]) state.objStyles[key] = defaultObjStyles()[key];
    return state.objStyles[key];
  }
  function defaultState() {
    return {
      style: 'atlas', demoLayer: 'satellite', format: 'A4', orientation: 'landscape', dpi: 300, margins: { t: 12, r: 12, b: 12, l: 12 },
      title: 'Италия · Тирренское море', subtitle: 'Спутник Sentinel-2 · рельеф и глубины', author: 'GeoLoom · 29.12.2026',
      paper: null, mapTint: 0,
      projection: { id: 'mercator', params: { lon0: 12.5, lat0: 42.5, lat1: 42.5, lat2: 46, zone: 33, system: 'utm' } },
      tiles: { enabled: true, lod: 8, maxTiles: 120 },
      radii: { legend: STYLES.atlas.legend.radius, title: STYLES.atlas.title.radius, scale: STYLES.atlas.scale.radius, watermark: 1.6 },
      scales: { title: 1, legend: 1, north: 1, scale: 1, watermark: 1 },
      objStyles: defaultObjStyles(), zOrder: defaultZOrder(),
      show: { frame: true, title: true, legend: true, scale: true, north: true, grid: false, coordGrid: true, mag: false },
      coordFont: 2.1, coordFontFamily: 'auto', coordWeight: 600, coordPlace: 'inside', coordOffsetX: 0, coordOffsetY: 0, tool: null, crop: { l: 0, r: 0, t: 0, b: 0 },
      grid: { mode: 'geo', stepLon: 0, stepLat: 0, stepMeters: 50, style: 'solid', format: 'dd', rotation: 0, labels: 'top-left' },
      frame: { lines: 1, minute: false, corners: false, subdivisions: true, labels: 'top-left', nomenclature: 'N-33-144', neighbors: false, width: 0.5, color: '', inset: 0, gap: 1.5 },
      scaleCfg: { numeric: true, named: false, linear: true, transverse: false, units: ['km'], manualDenom: 0 },
      northCfg: { variant: 'auto', trueN: true, magnetic: true, gridN: false, diagram: false },
      legendOrder: [], legendHidden: [], legendTitle: true,
      camera: 'top', file: 'PNG', map: { x: 0, y: 0, scale: 1 }, positions: {}, view: 'style',
      stage: { zoom: 1, cx: .5, cy: .5 }
    };
  }
  let state = defaultState();
  let selected = null, hoverKey = null, guides = null, dragging = null, layout = null, view = null, renderDeclination = 0, renderConvergence = 0, mapSubView = 'projection';
  let captureToken = 0, captureTimer = 0, toastTimer = 0, thumbsTimer = 0, renderRaf = 0, downloadBusy = false;
  const images = {};
  let logoImg = null;
  const tileManager = TileLib.createManager({ maxConcurrent: 6, cacheSize: 240, timeoutMs: 15000 });
  let tilePlan = null, tilePlanKey = '', tilePlanToken = 0, tileVersion = 0, tileRefreshTimer = 0, tileRequestTimer = 0;
  const localSourceCache = new Map();
  let mapRasterCache = { key: '', canvas: null };
  let mosaicCache = { key: '', canvas: null, data: null, plan: null };

  // ---------------------------------------------------------------------------
  // DOM refs
  // ---------------------------------------------------------------------------
  const dialog = $('#exportDialog'), closedPane = $('#closedPane'), stage = $('#previewStage'), canvas = $('#previewCanvas');
  const ctx = canvas.getContext('2d');
  const styleGrid = $('#styleGrid');
  const paperPick = $('#paperPick'), paperChip = $('#paperChip'), paperHex = $('#paperHex'), paperReset = $('#paperReset');
  const colorPop = $('#colorPop'), colorSwatches = $('#colorSwatches'), paperHexInput = $('#paperHexInput');
  const cpMore = $('#cpMore'), cpPreview = $('#cpPreview'), cpHsv = $('#cpHsv'), cpSv = $('#cpSv'), cpSvThumb = $('#cpSvThumb'), cpHue = $('#cpHue'), cpCancel = $('#cpCancel'), cpApply = $('#cpApply'), cpAuto = $('#cpAuto'), cpTitle = $('#cpTitle');
  const mapTintRange = $('#mapTintRange'), mapTintOut = $('#mapTintOut');
  const formatSel = $('#formatSel'), dpiSel = $('#dpiSel'), marginTop = $('#marginTop'), marginRight = $('#marginRight'), marginBottom = $('#marginBottom'), marginLeft = $('#marginLeft');
  const shiftX = $('#shiftX'), shiftY = $('#shiftY'), mapScale = $('#mapScale'), shiftXOut = $('#shiftXOut'), shiftYOut = $('#shiftYOut'), mapScaleOut = $('#mapScaleOut'), posSummary = $('#posSummary');
  const titleInput = $('#titleInput'), subtitleInput = $('#subtitleInput'), authorInput = $('#authorInput');
  const coordGridToggle = $('#coordGridToggle'), coordFontRange = $('#coordFontRange'), coordFontOut = $('#coordFontOut');
  const coordFontFamilySel = $('#coordFontFamily'), coordWeightSel = $('#coordWeight'), coordPlaceSeg = $('#coordPlaceSeg');
  const coordOffsetX = $('#coordOffsetX'), coordOffsetY = $('#coordOffsetY'), coordOffsetXOut = $('#coordOffsetXOut'), coordOffsetYOut = $('#coordOffsetYOut');
  const objectEmpty = $('#objectEmpty'), objectPick = $('#objectPick'), objectProps = $('#objectProps'), objName = $('#objName'), objMeta = $('#objMeta'), objReset = $('#objReset');
  const objRadiusWrap = $('#objRadiusWrap'), objRadius = $('#objRadius'), objRadiusOut = $('#objRadiusOut'), objScaleRange = $('#objScaleRange'), objScaleOut = $('#objScaleOut');
  const objX = $('#objX'), objY = $('#objY'), legendItemsWrap = $('#legendItemsWrap'), legendItemsList = $('#legendItemsList'), legendTitleToggle = $('#legendTitleToggle');
  const objVisible = $('#objVisible'), objLock = $('#objLock'), objFront = $('#objFront'), objBack = $('#objBack');
  const objFillWrap = $('#objFillWrap'), objBorderWrap = $('#objBorderWrap'), objAccentWrap = $('#objAccentWrap');
  const objFill = $('#objFill'), objBorder = $('#objBorder'), objAccent = $('#objAccent');
  const objInkWrap = $('#objInkWrap'), objInkRow = $('#objInkRow'), objAccentColorWrap = $('#objAccentColorWrap'), objAccentRow = $('#objAccentRow');
  const objFontWrap = $('#objFontWrap'), objFontFamily = $('#objFontFamily'), objFontScale = $('#objFontScale'), objFontScaleOut = $('#objFontScaleOut');
  const objTitleWeight = $('#objTitleWeight'), objTitleAlign = $('#objTitleAlign'), objTitleItalic = $('#objTitleItalic'), objTitleUpper = $('#objTitleUpper'), objTitleSub = $('#objTitleSub'), objTitleAuthor = $('#objTitleAuthor');
  const objLegendDensity = $('#objLegendDensity'), objLegendTitleScale = $('#objLegendTitleScale'), objLegendTitleScaleOut = $('#objLegendTitleScaleOut');
  const scaleNumeric = $('#scaleNumeric'), scaleNamed = $('#scaleNamed'), scaleLinear = $('#scaleLinear'), scaleTransverse = $('#scaleTransverse'), scaleManualDenom = $('#scaleManualDenom'), scaleAutoInfo = $('#scaleAutoInfo');
  const scaleUnitM = $('#scaleUnitM'), scaleUnitKm = $('#scaleUnitKm'), scaleUnitFt = $('#scaleUnitFt'), scaleUnitMi = $('#scaleUnitMi'), scaleUnitNmi = $('#scaleUnitNmi');
  const objScaleStyle = $('#objScaleStyle'), objScaleSegments = $('#objScaleSegments'), objScaleSegmentsOut = $('#objScaleSegmentsOut'), objScaleLabels = $('#objScaleLabels'), objScaleTicks = $('#objScaleTicks');
  const objNorthVariant = $('#objNorthVariant'), objNorthTrue = $('#objNorthTrue'), objNorthMagnetic = $('#objNorthMagnetic'), objNorthGrid = $('#objNorthGrid'), objNorthDiagram = $('#objNorthDiagram');
  const objNorthRing = $('#objNorthRing'), objNorthLetter = $('#objNorthLetter'), objNorthMag = $('#objNorthMag'), magValue = $('#magValue'), convValue = $('#convValue'), magNote = $('#magNote');
  const objWatermarkLogo = $('#objWatermarkLogo'), objWatermarkLogoOut = $('#objWatermarkLogoOut');
  const objSpecifics = $$('.obj-specific');
  const objAlignBtns = $$('.obj-align-grid button[data-align]');
  const headMeta = $('#headMeta'), resetLayoutBtn = $('#resetLayoutBtn'), resetCropBtn = $('#resetCropBtn'), underHint = $('#underHint');
  const demoSel = $('#demoSel'), mapSubTabs = $('#mapSubTabs');
  const loadingOverlay = $('#loadingOverlay'), loadingText = $('#loadingText'), downloadBtn = $('#downloadBtn'), toast = $('#toast'), themeBtn = $('#themeBtn');
  const zoomInBtn = $('#zoomInBtn'), zoomOutBtn = $('#zoomOutBtn'), mapBadge = $('#mapBadge');
  const projSel = $('#projSel'), projUtmRow = $('#projUtmRow'), projSystem = $('#projSystem'), projZone = $('#projZone'), projAutoZone = $('#projAutoZone');
  const projLonRow = $('#projLonRow'), projLon0 = $('#projLon0'), projLat0Wrap = $('#projLat0Wrap'), projLat0 = $('#projLat0');
  const projLat1Wrap = $('#projLat1Wrap'), projLat1 = $('#projLat1'), projLat2Wrap = $('#projLat2Wrap'), projLat2 = $('#projLat2'), projNote = $('#projNote');
  const tilesEnabled = $('#tilesEnabled'), lodRange = $('#lodRange'), lodOut = $('#lodOut'), tileStatus = $('#tileStatus'), tileProgressFill = $('#tileProgressFill'), tileSourceNote = $('#tileSourceNote');
  const frameLines = $('#frameLines'), frameColor = $('#frameColor'), frameMinute = $('#frameMinute'), frameSubdiv = $('#frameSubdiv'), frameCorners = $('#frameCorners'), frameLabelsAll = $('#frameLabelsAll'), frameNeighbors = $('#frameNeighbors'), frameNomenclature = $('#frameNomenclature'), frameWidth = $('#frameWidth'), frameWidthOut = $('#frameWidthOut'), frameInset = $('#frameInset'), frameInsetOut = $('#frameInsetOut'), frameGap = $('#frameGap'), frameGapOut = $('#frameGapOut'), frameSummary = $('#frameSummary');
  const gridMode = $('#gridMode'), gridStyle = $('#gridStyle'), gridFormat = $('#gridFormat'), gridLabelPos = $('#gridLabelPos'), gridGeostepRow = $('#gridGeostepRow'), gridStepLon = $('#gridStepLon'), gridStepLat = $('#gridStepLat'), gridMeterStepWrap = $('#gridMeterStepWrap'), gridStepMeters = $('#gridStepMeters'), gridRotation = $('#gridRotation'), gridRotationOut = $('#gridRotationOut');

  // ---------------------------------------------------------------------------
  // Canvas helpers
  // ---------------------------------------------------------------------------
  function hexToRgba(hex, a) {
    const s = String(hex || '').trim();
    if (/^rgba?\(/i.test(s)) return s;
    let h = s.replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    if (h.length !== 6 || !/^[0-9a-f]+$/i.test(h)) return `rgba(136,136,136,${a})`;
    const n = parseInt(h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function fontStr(weight, size, family, italic = false) { return `${italic ? 'italic ' : ''}${weight} ${size}px ${family}`; }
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
    const lines = [];
    const limit = Math.max(4, maxW);
    for (const para of String(text == null ? '' : text).replace(/\r/g, '').split('\n')) {
      const words = para.trim().split(/\s+/).filter(Boolean);
      if (!words.length) { if (lines.length && lines[lines.length - 1] !== '') lines.push(''); continue; }
      let line = '';
      for (const word of words) {
        const test = line ? line + ' ' + word : word;
        if (!line || c.measureText(test).width <= limit) line = test;
        else { lines.push(line); line = word; }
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

  // ---------------------------------------------------------------------------
  // Геометрия страницы
  // ---------------------------------------------------------------------------
  function pageDims(st = state) {
    const [a, b] = FORMATS[st.format] || FORMATS.A4;
    return st.orientation === 'landscape' ? { w: b, h: a } : { w: a, h: b };
  }
  function pxDims(st = state) {
    const { w, h } = pageDims(st), f = st.dpi / 25.4;
    return { w: Math.round(w * f), h: Math.round(h * f) };
  }
  function clampMarginsForPage() {
    const { w, h } = pageDims(), m = state.margins || (state.margins = { t: 12, r: 12, b: 12, l: 12 });
    const maxX = w * .72, maxY = h * .72;
    if (m.l + m.r > maxX) { const k = maxX / (m.l + m.r || 1); m.l = Math.floor(m.l * k); m.r = Math.floor(m.r * k); }
    if (m.t + m.b > maxY) { const k = maxY / (m.t + m.b || 1); m.t = Math.floor(m.t * k); m.b = Math.floor(m.b * k); }
  }
  function getFrame(W, H, st = state) {
    const m = st.margins || { t: 12, r: 12, b: 12, l: 12 };
    let t = clamp(Number(m.t) || 0, 0, Math.max(0, H)), b = clamp(Number(m.b) || 0, 0, Math.max(0, H));
    let l = clamp(Number(m.l) || 0, 0, Math.max(0, W)), r = clamp(Number(m.r) || 0, 0, Math.max(0, W));
    if (l + r > W * .72) { const q = W * .72 / (l + r || 1); l *= q; r *= q; }
    if (t + b > H * .72) { const q = H * .72 / (t + b || 1); t *= q; b *= q; }
    return { x: l, y: t, w: Math.max(8, W - l - r), h: Math.max(8, H - t - b) };
  }
  function placeDefault(code, w, h, F, W, H, bottomPad = 5.2) {
    const pad = 5.2;
    const x = code.includes('l') ? F.x + pad : code.includes('r') ? F.x + F.w - pad - w : F.x + (F.w - w) / 2;
    const y = code[0] === 't' ? F.y + pad : code[0] === 'b' ? F.y + F.h - bottomPad - h : F.y + (F.h - h) / 2;
    return { x, y, w, h };
  }
  // Объекты можно выносить на поля и за пределы рамки карты: ограничение только краем листа.
  function clampAxis(pos, size, total) {
    return clamp(pos, 0, Math.max(0, total - size));
  }
  function placeBox(key, w, h, F, W, H, st, stateRef) {
    const bottomPad = (key === 'legend' || key === 'scale') ? 9.8 : 5.2;
    const def = placeDefault(st.pos[key], w, h, F, W, H, bottomPad);
    const p = stateRef.positions && stateRef.positions[key];
    if (!p) return def;
    const x = clampAxis(p.x * W, w, W);
    const y = clampAxis(p.y * H, h, H);
    return { x, y, w, h };
  }
  function cropRectOf(F, crop) {
    const c = crop || {};
    const l = clamp(Number(c.l) || 0, 0, .8) * F.w, r = clamp(Number(c.r) || 0, 0, .8) * F.w;
    const t = clamp(Number(c.t) || 0, 0, .8) * F.h, b = clamp(Number(c.b) || 0, 0, .8) * F.h;
    return { x: F.x + l, y: F.y + t, w: Math.max(8, F.w - l - r), h: Math.max(8, F.h - t - b) };
  }
  function hasCrop(crop) { return ['l', 'r', 't', 'b'].some(k => (Number(crop && crop[k]) || 0) > .001); }
  // Нож выбирает фрагмент, но не двигает рамку: выбранная область заполняет её целиком, без пустых вырезов.
  function baseFitPlacement(F, iw, ih) {
    const base = Math.max(F.w / iw, F.h / ih), dw = iw * base, dh = ih * base;
    return { dx: F.x + (F.w - dw) / 2, dy: F.y + (F.h - dh) / 2, dw, dh };
  }
  function croppedFitPlacement(F, stateRef, iw, ih) {
    const p = baseFitPlacement(F, iw, ih);
    if (!hasCrop(stateRef.crop)) return p;
    const R = cropRectOf(F, stateRef.crop), s = Math.max(F.w / R.w, F.h / R.h);
    return {
      dx: F.x + (F.w - R.w * s) / 2 + (p.dx - R.x) * s,
      dy: F.y + (F.h - R.h * s) / 2 + (p.dy - R.y) * s,
      dw: p.dw * s, dh: p.dh * s
    };
  }
  function finalMapPlacement(F, stateRef, iw, ih, opts = {}) {
    const preview = opts.preview || stateRef.tool === 'knife';
    const p = preview ? baseFitPlacement(F, iw, ih) : croppedFitPlacement(F, stateRef, iw, ih);
    if (preview) return p;
    const scale = clamp(Number(stateRef.map && stateRef.map.scale) || 1, 1, 3);
    const dw = p.dw * scale, dh = p.dh * scale;
    const dx = F.x + (F.w - dw) / 2 + ((stateRef.map && stateRef.map.x) || 0) / 100 * Math.max(0, dw - F.w) / 2;
    const dy = F.y + (F.h - dh) / 2 + ((stateRef.map && stateRef.map.y) || 0) / 100 * Math.max(0, dh - F.h) / 2;
    return { dx, dy, dw, dh };
  }
  const DEMO_GEO = { west: 5, east: 20, north: 46.5, south: 38.5, lon0: 5, lon1: 20, lat0: 46.5, lat1: 38.5 };
  const TILE_PROVIDER_BY_LAYER = { satellite: 'satellite', opentopo: 'opentopo', osm: 'osm' };
  const projBBoxCache = new Map();
  function demoProjBBox(id, params) {
    const key = `${id}|${params.lon0}|${params.lat0}|${params.lat1}|${params.lat2}|${params.zone}|${params.system}`;
    if (projBBoxCache.has(key)) return projBBoxCache.get(key);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, ok = true;
    for (let j = 0; j <= 24; j++) for (let i = 0; i <= 36; i++) {
      const lon = DEMO_GEO.west + (DEMO_GEO.east - DEMO_GEO.west) * i / 36;
      const lat = DEMO_GEO.north - (DEMO_GEO.north - DEMO_GEO.south) * j / 24;
      const p = Proj.forward(id, lon, lat, params);
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) { ok = false; continue; }
      if (Math.abs(p.x) > 1e12 || Math.abs(p.y) > 1e12) { ok = false; continue; }
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    if (!ok || !Number.isFinite(minX) || maxX - minX < 1 || maxY - minY < 1) {
      // Fallback to Mercator bounds if a projection parameter combination degenerates.
      minX = Infinity; maxX = -Infinity; minY = Infinity; maxY = -Infinity;
      for (let j = 0; j <= 12; j++) for (let i = 0; i <= 18; i++) {
        const lon = DEMO_GEO.west + (DEMO_GEO.east - DEMO_GEO.west) * i / 18;
        const lat = DEMO_GEO.north - (DEMO_GEO.north - DEMO_GEO.south) * j / 12;
        const p = Proj.forward('mercator', lon, lat, { lon0: 12.5 });
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      }
    }
    const bbox = { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
    projBBoxCache.set(key, bbox); return bbox;
  }
  function baseExtentPlacement(F, bw, bh) {
    const base = Math.max(F.w / bw, F.h / bh), dw = bw * base, dh = bh * base;
    return { dx: F.x + (F.w - dw) / 2, dy: F.y + (F.h - dh) / 2, dw, dh };
  }
  function croppedExtentPlacement(F, stateRef, p) {
    if (!hasCrop(stateRef.crop)) return p;
    const R = cropRectOf(F, stateRef.crop), s = Math.max(F.w / R.w, F.h / R.h);
    return {
      dx: F.x + (F.w - R.w * s) / 2 + (p.dx - R.x) * s,
      dy: F.y + (F.h - R.h * s) / 2 + (p.dy - R.y) * s,
      dw: p.dw * s, dh: p.dh * s
    };
  }
  function projectionContext(stateRef, F) {
    const raw = stateRef.projection || { id: 'mercator', params: {} };
    const id = Proj.PROJECTIONS[raw.id] ? raw.id : 'mercator';
    const params = Proj.normalizeParams(id, raw.params || {});
    const bbox = demoProjBBox(id, params);
    const preview = stateRef.tool === 'knife';
    let p = baseExtentPlacement(F, bbox.w, bbox.h);
    if (!preview) {
      p = croppedExtentPlacement(F, stateRef, p);
      const scale = clamp(Number(stateRef.map && stateRef.map.scale) || 1, 1, 3);
      const dw = p.dw * scale, dh = p.dh * scale;
      const dx = F.x + (F.w - dw) / 2 + ((stateRef.map && stateRef.map.x) || 0) / 100 * Math.max(0, dw - F.w) / 2;
      const dy = F.y + (F.h - dh) / 2 + ((stateRef.map && stateRef.map.y) || 0) / 100 * Math.max(0, dh - F.h) / 2;
      p = { dx, dy, dw, dh };
    }
    return { id, params, bbox, place: p, preview };
  }
  function mapPlacementFor(stateRef, F) { return projectionContext(stateRef, F).place; }
  function pageToGeo(stateRef, F, x, y) {
    const ctx = projectionContext(stateRef, F), p = ctx.place;
    const u = (x - p.dx) / p.dw, v = (y - p.dy) / p.dh;
    const px = ctx.bbox.minX + u * ctx.bbox.w, py = ctx.bbox.maxY - v * ctx.bbox.h;
    const g = Proj.inverse(ctx.id, px, py, ctx.params);
    return { lon: g.lon, lat: g.lat, u, v };
  }
  function geoToPage(stateRef, F, lon, lat) {
    const ctx = projectionContext(stateRef, F), p = ctx.place;
    const pr = Proj.forward(ctx.id, lon, lat, ctx.params);
    return {
      x: p.dx + (pr.x - ctx.bbox.minX) / ctx.bbox.w * p.dw,
      y: p.dy + (ctx.bbox.maxY - pr.y) / ctx.bbox.h * p.dh
    };
  }
  function mapGeoBounds(stateRef, F) {
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
    const n = 8;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const g = pageToGeo(stateRef, F, F.x + F.w * i / n, F.y + F.h * j / n);
      if (!Number.isFinite(g.lon) || !Number.isFinite(g.lat)) continue;
      west = Math.min(west, g.lon); east = Math.max(east, g.lon);
      south = Math.min(south, g.lat); north = Math.max(north, g.lat);
    }
    if (!Number.isFinite(west)) { west = DEMO_GEO.west; east = DEMO_GEO.east; south = DEMO_GEO.south; north = DEMO_GEO.north; }
    west = clamp(west, -179.999, 179.999); east = clamp(east, -179.999, 179.999);
    south = clamp(south, -84.9, 84.9); north = clamp(north, -84.9, 84.9);
    if (west > east) { const t = west; west = east; east = t; }
    if (south > north) { const t = south; south = north; north = t; }
    return { west, east, south, north };
  }

  // ---------------------------------------------------------------------------
  // Тайлы, LOD и репроекция карты
  // ---------------------------------------------------------------------------
  function localSourceFor(layer) {
    if (localSourceCache.has(layer)) return localSourceCache.get(layer);
    const img = images[layer]; if (!img || !img.naturalWidth) return null;
    const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
    const data = cx.getImageData(0, 0, cv.width, cv.height);
    const src = { img, w: cv.width, h: cv.height, data: data.data }; localSourceCache.set(layer, src); return src;
  }
  function sampleRGBA(src, fx, fy, out) {
    const w = src.width || src.w, h = src.height || src.h, data = src.data;
    const x = clamp(fx - .5, 0, w - 1), y = clamp(fy - .5, 0, h - 1);
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
    const tx = x - x0, ty = y - y0, i00 = (y0 * w + x0) * 4, i10 = (y0 * w + x1) * 4, i01 = (y1 * w + x0) * 4, i11 = (y1 * w + x1) * 4;
    const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
    for (let k = 0; k < 4; k++) out[k] = data[i00 + k] * w00 + data[i10 + k] * w10 + data[i01 + k] * w01 + data[i11 + k] * w11;
  }
  function tilePlanForView(stateRef, F) {
    const provider = TILE_PROVIDER_BY_LAYER[stateRef.demoLayer] || null;
    if (!provider) return { provider: null, reason: 'local', targetZ: stateRef.tiles.lod };
    if (stateRef.tiles && stateRef.tiles.enabled === false) return { provider: null, reason: 'disabled', targetZ: stateRef.tiles.lod };
    const meta = TileLib.PROVIDERS[provider];
    if (!meta) return { provider: null, reason: 'local', targetZ: stateRef.tiles.lod };
    const rawBounds = mapGeoBounds(stateRef, F);
    const padX = Math.max(.05, (rawBounds.east - rawBounds.west) * .06), padY = Math.max(.05, (rawBounds.north - rawBounds.south) * .06);
    const bounds = { west: clamp(rawBounds.west - padX, -180, 180), east: clamp(rawBounds.east + padX, -180, 180), south: clamp(rawBounds.south - padY, -85, 85), north: clamp(rawBounds.north + padY, -85, 85) };
    const targetZ = clamp(Math.round(Number(stateRef.tiles.lod) || 12), 6, Math.min(17, meta.maxZoom));
    const maxTiles = clamp(Number(stateRef.tiles.maxTiles) || 120, 4, 120);
    const z = TileLib.fitZoomForBounds(bounds, targetZ, 5, maxTiles);
    if (z == null) return { provider, providerMeta: meta, targetZ, z: null, error: 'Лимит тайлов не позволяет загрузить вид', key: `${provider}|none`, tiles: [] };
    const range = TileLib.tileRangeForBounds(bounds, z, maxTiles);
    const tiles = TileLib.tilesInRange(range);
    return {
      provider, providerMeta: meta, targetZ, z, range, tiles, bounds,
      key: `${provider}|${z}|${range.x0}-${range.x1}|${range.y0}-${range.y1}`,
      capped: z < targetZ, maxTiles
    };
  }
  function updateTileStatus(plan, loaded = 0, failed = 0, total = 0, phase = 'done') {
    if (!tileStatus) return;
    if (!plan || !plan.provider) {
      const local = !TILE_PROVIDER_BY_LAYER[state.demoLayer];
      tileStatus.textContent = local
        ? 'Этот слой — локальный демо-растр: реальные тайлы для него не загружаются.'
        : 'Реальные тайлы выключены — используется локальный снимок.';
      tileProgressFill.style.width = '0%';
      tileSourceNote.textContent = local ? 'Источник: локальный снимок GeoLoom.' : 'Включите загрузку тайлов, чтобы менять детализацию.';
      mapBadge.hidden = false; mapBadge.textContent = 'Локальный снимок';
      return;
    }
    const meta = plan.providerMeta;
    if (plan.error || plan.z == null) {
      tileStatus.textContent = plan.error || 'Не удалось подобрать зум тайлов.';
      tileSourceNote.textContent = meta ? `Источник: ${meta.label}` : ''; mapBadge.hidden = false; mapBadge.textContent = 'Офлайн-снимок'; return;
    }
    const pct = total ? Math.round(loaded / total * 100) : 0;
    tileProgressFill.style.width = `${pct}%`;
    const capNote = plan.capped ? ` · цель z${plan.targetZ} ограничена до z${plan.z} (лимит ${plan.maxTiles} тайлов)` : '';
    tileStatus.textContent = `${phase === 'done' ? 'Загружено' : 'Загрузка'}: ${loaded} / ${total} тайлов · z${plan.z}${failed ? ` · ошибок ${failed}` : ''}${capNote}`;
    tileSourceNote.textContent = `Источник: ${meta.label} · ${meta.attribution}`;
    mapBadge.hidden = false;
    if (total && failed >= total) mapBadge.textContent = `Офлайн-снимок · ${meta.label} недоступен`;
    else if (phase === 'done') mapBadge.textContent = `${meta.label} · z${plan.z} · ${loaded}/${total}`;
    else mapBadge.textContent = `Тайлы ${meta.label} · z${plan.z} · ${loaded}/${total}`;
  }
  function queueTileRefresh() {
    clearTimeout(tileRefreshTimer);
    tileRefreshTimer = setTimeout(() => {
      tileVersion++; if (mosaicCache) mosaicCache.key = '';
      mapRasterCache.key = ''; scheduleRender();
    }, 110);
  }
  function invalidateTilePlan() {
    tilePlanToken++; tilePlanKey = ''; tilePlan = null; mapRasterCache.key = ''; mosaicCache.key = '';
    if (typeof tileManager !== 'undefined' && tileManager && tileManager.cancelPending) tileManager.cancelPending();
  }
  function ensureTilePlan(plan) {
    if (!plan) { tilePlan = null; tilePlanKey = ''; return; }
    if (plan.key === tilePlanKey) return;
    tilePlan = plan; tilePlanKey = plan.key || '';
    mapRasterCache.key = ''; mosaicCache.key = '';
    if (!plan.provider || plan.z == null) { updateTileStatus(plan); return; }
    const token = ++tilePlanToken, tiles = plan.tiles, total = tiles.length;
    let loaded = 0, failed = 0;
    updateTileStatus(plan, 0, 0, total, 'loading');
    for (const t of tiles) {
      tileManager.load(plan.provider, t.z, t.x, t.y).then(() => {
        if (token !== tilePlanToken) return;
        loaded++; updateTileStatus(plan, loaded, failed, total, loaded + failed >= total ? 'done' : 'loading'); queueTileRefresh();
      }, () => {
        if (token !== tilePlanToken) return;
        failed++; updateTileStatus(plan, loaded, failed, total, loaded + failed >= total ? 'done' : 'loading'); queueTileRefresh();
      });
    }
  }
  function queueTilesForView() {
    clearTimeout(tileRequestTimer);
    tileRequestTimer = setTimeout(() => {
      if (!layout || !view) return;
      ensureTilePlan(tilePlanForView(state, layout.F));
    }, 170);
  }
  function mosaicForPlan(plan) {
    if (!plan || !plan.provider || !plan.range) return null;
    const key = `${plan.key}|v${tileVersion}`;
    if (mosaicCache.key === key && mosaicCache.data) return mosaicCache.data;
    let any = false;
    const tiles = plan.tiles;
    const tilesCached = tiles.map(t => { const img = tileManager.get(plan.provider, t.z, t.x, t.y); if (img) any = true; return { t, img }; });
    if (!any) return null;
    const w = (plan.range.x1 - plan.range.x0 + 1) * 256, h = (plan.range.y1 - plan.range.y0 + 1) * 256;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    for (const { t, img } of tilesCached) {
      if (!img) continue;
      try { cx.drawImage(img, (t.x - plan.range.x0) * 256, (t.y - plan.range.y0) * 256, 256, 256); } catch { /* ignore broken image */ }
    }
    const data = cx.getImageData(0, 0, w, h);
    const mosaic = { z: plan.z, x0: plan.range.x0, y0: plan.range.y0, width: w, height: h, data: data.data };
    mosaicCache = { key, data: mosaic };
    return mosaic;
  }
  function buildMapRaster(stateRef, F) {
    const ctx = projectionContext(stateRef, F), p = ctx.place;
    const low = dragging && dragging.type === 'map';
    const width = low ? 300 : 900, height = Math.max(32, Math.round(width * F.h / F.w));
    const cv = document.createElement('canvas'); cv.width = width; cv.height = height;
    const octx = cv.getContext('2d'), out = octx.createImageData(width, height), arr = out.data;
    const local = localSourceFor(stateRef.demoLayer);
    const activePlan = tilePlan && tilePlan.provider ? tilePlanForView(stateRef, F) : null;
    const planNow = activePlan && activePlan.key === tilePlan.key ? activePlan : null;
    const mosaic = planNow ? mosaicForPlan(planNow) : null;
    const rgb = [0, 0, 0, 0];
    const { id, params, bbox } = ctx, dx = p.dx, dy = p.dy, dw = p.dw, dh = p.dh;
    for (let iy = 0; iy < height; iy++) {
      const pageY = F.y + (iy + .5) / height * F.h, v = (pageY - dy) / dh;
      for (let ix = 0; ix < width; ix++) {
        const pageX = F.x + (ix + .5) / width * F.w, u = (pageX - dx) / dw;
        const px = bbox.minX + u * bbox.w, py = bbox.maxY - v * bbox.h;
        const g = Proj.inverse(id, px, py, params);
        let r = 16, gg = 37, b = 44;
        if (local && g.lon >= DEMO_GEO.west - 1e-6 && g.lon <= DEMO_GEO.east + 1e-6 && g.lat >= DEMO_GEO.south - 1e-6 && g.lat <= DEMO_GEO.north + 1e-6) {
          const fx = (g.lon - DEMO_GEO.west) / (DEMO_GEO.east - DEMO_GEO.west) * local.w;
          const fy = (DEMO_GEO.north - g.lat) / (DEMO_GEO.north - DEMO_GEO.south) * local.h;
          sampleRGBA(local, fx, fy, rgb);
          if (rgb[3] > 4) { r = rgb[0]; gg = rgb[1]; b = rgb[2]; }
        }
        if (mosaic && Number.isFinite(g.lon) && Number.isFinite(g.lat)) {
          const tf = TileLib.lonLatToTileFloat(g.lon, g.lat, mosaic.z);
          const mx = (tf.x - mosaic.x0) * 256, my = (tf.y - mosaic.y0) * 256;
          if (mx >= 0 && my >= 0 && mx < mosaic.width && my < mosaic.height) {
            sampleRGBA(mosaic, mx, my, rgb);
            if (rgb[3] > 8) { r = rgb[0]; gg = rgb[1]; b = rgb[2]; }
          }
        }
        const k = (iy * width + ix) * 4; arr[k] = r; arr[k + 1] = gg; arr[k + 2] = b; arr[k + 3] = 255;
      }
    }
    octx.putImageData(out, 0, 0);
    return cv;
  }
  function rasterCacheKey(stateRef, F) {
    const ctx = projectionContext(stateRef, F), p = ctx.place, low = dragging && dragging.type === 'map';
    return [stateRef.demoLayer, ctx.id, ctx.params.lon0, ctx.params.lat0, ctx.params.lat1, ctx.params.lat2, ctx.params.zone, ctx.params.system,
      p.dx.toFixed(3), p.dy.toFixed(3), p.dw.toFixed(3), p.dh.toFixed(3), F.x, F.y, F.w, F.h,
      stateRef.tiles && stateRef.tiles.enabled !== false ? 1 : 0, tilePlan ? tilePlan.key : '', tileVersion, low ? 'lo' : 'hi'].join('|');
  }

  function defaultWatermarkBox(w, h, W, H, F, margins) {
    const m = margins || { t: 12, r: 12, b: 12, l: 12 };
    const mb = clamp(Number(m.b) || 0, 0, H * .72), mr = clamp(Number(m.r) || 0, 0, W * .72);
    let x = F.x + F.w - w, y = H - mb + (mb - h) / 2;
    if (mb - h < 2) { x = F.x + F.w - w - 2; y = F.y + F.h - h - 2; }
    if (mr > W * .4) x = F.x + F.w - w;
    return { x: clamp(x, 0, Math.max(0, W - w)), y: clamp(y, 0, Math.max(0, H - h)), w, h };
  }
  function objectBaseDims() {
    return { title: { w: 1, h: 1 }, legend: { w: 1, h: 1 }, north: { w: 18, h: 21 }, scale: { w: 62, h: 16 }, watermark: { w: 34, h: 8.4 } };
  }
  function mapMetrics(st, W, H, stateRef) {
    const F = getFrame(W, H, stateRef), ctx = projectionContext(stateRef, F), p = ctx.place;
    return { F, dw: p.dw, dh: p.dh, slackX: p.dw - F.w, slackY: p.dh - F.h, dx: p.dx, dy: p.dy, ctx };
  }

  // ---------------------------------------------------------------------------
  // Отрисовка страницы
  // ---------------------------------------------------------------------------
  function drawPaperDecor(c, W, H, st, paper) {
    c.save();
    if (st.id === 'atlas' || st.frameKind === 'atlas') {
      const g = c.createRadialGradient(W * .5, H * .44, Math.min(W, H) * .12, W * .5, H * .5, Math.max(W, H) * .72);
      g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(.65, 'rgba(255,255,255,.05)'); g.addColorStop(1, 'rgba(108,84,44,.12)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    } else if (st.frameKind === 'military') {
      const g = c.createRadialGradient(W * .5, H * .45, Math.min(W, H) * .1, W * .5, H * .5, Math.max(W, H) * .72);
      g.addColorStop(0, 'rgba(255,252,232,.25)'); g.addColorStop(1, 'rgba(81,63,33,.14)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(41,39,32,.035)'; c.lineWidth = .16;
      for (let i = 0; i < 16; i++) { const y = (i + .5) / 16 * H; c.beginPath(); c.moveTo(0, y + Math.sin(i * 5.1) * 1.2); c.lineTo(W, y + Math.cos(i * 3.3) * 1.2); c.stroke(); }
    } else if (st.frameKind === 'swiss') {
      c.strokeStyle = 'rgba(159,120,86,.25)'; c.lineWidth = .28;
      for (let k = 0; k < 4; k++) {
        c.beginPath(); c.ellipse(W * .06, H * .94, 22 + k * 7, 14 + k * 5, -.35, Math.PI * 1.0, Math.PI * 1.72); c.stroke();
        c.beginPath(); c.ellipse(W * .94, H * .06, 20 + k * 6, 13 + k * 4, -.35, Math.PI * .02, Math.PI * .72); c.stroke();
      }
    } else if (st.frameKind === 'marine') {
      const g = c.createRadialGradient(W * .5, H * .45, Math.min(W, H) * .15, W * .5, H * .5, Math.max(W, H) * .75);
      g.addColorStop(0, 'rgba(255,255,255,.3)'); g.addColorStop(1, 'rgba(54,129,173,.13)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(97,186,219,.26)'; c.lineWidth = .26;
      for (let k = 0; k < 3; k++) {
        c.beginPath();
        for (let x = 0; x <= W; x += 4) { const y = 4 + k * 2.2 + Math.sin(x * .055 + k * 1.4) * 1.6; if (!x) c.moveTo(x, y); else c.lineTo(x, y); }
        c.stroke();
      }
    } else if (st.frameKind === 'science') {
      const g = c.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, 'rgba(22,126,135,.07)'); g.addColorStop(.55, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(221,113,58,.06)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    } else if (st.frameKind === 'engraving') {
      let seed = 137;
      const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      c.strokeStyle = 'rgba(72,51,34,.045)'; c.lineWidth = .16;
      for (let i = 0; i < 120; i++) { const x = rnd() * W, y = rnd() * H, len = 1.5 + rnd() * 5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + len, y + (rnd() - .5) * .8); c.stroke(); }
      const g = c.createRadialGradient(W * .5, H * .45, Math.min(W, H) * .16, W * .5, H * .5, Math.max(W, H) * .72);
      g.addColorStop(0, 'rgba(255,246,218,.08)'); g.addColorStop(.7, 'rgba(92,64,32,.04)'); g.addColorStop(1, 'rgba(66,42,18,.28)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      const m = Math.min(W, H) * .035, o = m * .55;
      c.strokeStyle = 'rgba(72,51,34,.55)'; c.lineWidth = .28;
      for (const [x, y, sx, sy] of [[o, o, 1, 1], [W - o, o, -1, 1], [o, H - o, 1, -1], [W - o, H - o, -1, -1]]) {
        c.beginPath(); c.moveTo(x + sx * 2.2, y + sy * 8); c.lineTo(x + sx * 2.2, y + sy * 2.2); c.lineTo(x + sx * 8, y + sy * 2.2); c.stroke();
        c.beginPath(); c.moveTo(x + sx * 3.4, y + sy * 5.8); c.lineTo(x + sx * 3.4, y + sy * 3.4); c.lineTo(x + sx * 5.8, y + sy * 3.4); c.stroke();
        c.beginPath(); c.arc(x + sx * 5.6, y + sy * 5.6, .8, 0, Math.PI * 2); c.stroke();
      }
    } else if (st.frameKind === 'dark') {
      const g = c.createRadialGradient(W * .5, H * .4, Math.min(W, H) * .08, W * .5, H * .5, Math.max(W, H) * .76);
      g.addColorStop(0, 'rgba(255,255,255,.07)'); g.addColorStop(.62, 'rgba(0,0,0,.04)'); g.addColorStop(1, 'rgba(0,0,0,.38)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      c.strokeStyle = 'rgba(255,255,255,.032)'; c.lineWidth = .18;
      for (let x = -H; x < W + H; x += 8) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + H * 1.1, H); c.stroke(); }
    } else if (st.frameKind === 'poster') {
      c.fillStyle = st.accent; c.beginPath(); c.arc(W + 8, -8, Math.min(W, H) * .36, 0, Math.PI * 2); c.fill();
      c.fillStyle = st.accent2; c.beginPath(); c.arc(-10, H + 10, Math.min(W, H) * .28, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }

  function formatCoord(v, ns) {
    const abs = Math.round(Math.abs(v) * 10) / 10;
    return `${String(abs).replace('.', ',')}° ${v >= 0 ? ns[0] : ns[1]}`;
  }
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
  function computeGeoGrid(stateRef, F, stepLonOverride, stepLatOverride) {
    const bounds = mapGeoBounds(stateRef, F);
    const lonSpan = Math.max(.05, bounds.east - bounds.west), latSpan = Math.max(.05, bounds.north - bounds.south);
    const lonStep = stepLonOverride > 0 ? stepLonOverride : niceGeoStep(lonSpan, 5);
    const latStep = stepLatOverride > 0 ? stepLatOverride : niceGeoStep(latSpan, 4);
    const latPad = latSpan * .28, lonPad = lonSpan * .28;
    const latA = clamp(bounds.south - latPad, -85, 85), latB = clamp(bounds.north + latPad, -85, 85);
    const lonA = Math.max(-179.5, bounds.west - lonPad), lonB = Math.min(179.5, bounds.east + lonPad);
    const meridians = [], parallels = [];
    const safe = p => Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) < 1e5 && Math.abs(p.y) < 1e5;
    const firstLon = Math.ceil((bounds.west - 1e-7) / lonStep) * lonStep;
    for (let k = 0; k < 400; k++) {
      const lon = firstLon + k * lonStep; if (lon > bounds.east + 1e-7) break;
      const pts = [];
      for (let i = 0; i <= 36; i++) { const lat = latA + (latB - latA) * i / 36; const p = geoToPage(stateRef, F, lon, lat); if (safe(p)) pts.push(p); }
      if (pts.length > 1) meridians.push({ value: lon, points: pts, edges: edgeIntersections(pts, F) });
    }
    const firstLat = Math.ceil((bounds.south - 1e-7) / latStep) * latStep;
    for (let k = 0; k < 400; k++) {
      const lat = firstLat + k * latStep; if (lat > bounds.north + 1e-7) break;
      const pts = [];
      for (let i = 0; i <= 44; i++) { const lon = lonA + (lonB - lonA) * i / 44; const p = geoToPage(stateRef, F, lon, lat); if (safe(p)) pts.push(p); }
      if (pts.length > 1) parallels.push({ value: lat, points: pts, edges: edgeIntersections(pts, F) });
    }
    return { bounds, lonStep, latStep, meridians, parallels };
  }
  function pageToProjected(stateRef, F, x, y) {
    const ctx = projectionContext(stateRef, F), p = ctx.place;
    const u = (x - p.dx) / p.dw, v = (y - p.dy) / p.dh;
    return { x: ctx.bbox.minX + u * ctx.bbox.w, y: ctx.bbox.maxY - v * ctx.bbox.h };
  }
  function projectedToPage(stateRef, F, px, py) {
    const ctx = projectionContext(stateRef, F), p = ctx.place;
    return { x: p.dx + (px - ctx.bbox.minX) / ctx.bbox.w * p.dw, y: p.dy + (ctx.bbox.maxY - py) / ctx.bbox.h * p.dh };
  }
  function formatKm(v) { return String(Math.round(v / 1000)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function computeProjectedGrid(stateRef, F, mode, stepMeters) {
    const stepM = clamp(Number(stepMeters) || 50, 1, 500) * 1000, safe = p => Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) < 1e5 && Math.abs(p.y) < 1e5;
    if (mode === 'rect') {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) {
        const p = pageToProjected(stateRef, F, F.x + F.w * i / 8, F.y + F.h * j / 8);
        if (Number.isFinite(p.x) && Number.isFinite(p.y)) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
      }
      if (!Number.isFinite(minX)) return { mode, meridians: [], parallels: [] };
      let step = stepM, count = () => (maxX - minX) / step + (maxY - minY) / step;
      while (count() > 90) step *= 2;
      const xPad = (maxX - minX) * .08, yPad = (maxY - minY) * .08;
      const meridians = [], parallels = [];
      for (let k = 0; k < 120; k++) {
        const v = Math.ceil((minX - 1e-6) / step) * step + k * step; if (v > maxX + 1e-6) break;
        const pts = [projectedToPage(stateRef, F, v, maxY + yPad), projectedToPage(stateRef, F, v, (maxY + minY) / 2), projectedToPage(stateRef, F, v, minY - yPad)].filter(safe);
        if (pts.length > 1) meridians.push({ value: v, label: formatKm(v), points: pts, edges: edgeIntersections(pts, F) });
      }
      for (let k = 0; k < 120; k++) {
        const v = Math.ceil((minY - 1e-6) / step) * step + k * step; if (v > maxY + 1e-6) break;
        const pts = [projectedToPage(stateRef, F, minX - xPad, v), projectedToPage(stateRef, F, (minX + maxX) / 2, v), projectedToPage(stateRef, F, maxX + xPad, v)].filter(safe);
        if (pts.length > 1) parallels.push({ value: v, label: formatKm(v), points: pts, edges: edgeIntersections(pts, F) });
      }
      return { mode, step, meridians, parallels, eastingLabel: 'X, км', northingLabel: 'Y, км' };
    }
    const sys = mode === 'gk' ? 'gk' : 'utm';
    let zone = Proj.zoneFor('utm', 12.5, sys);
    if (stateRef.projection && stateRef.projection.id === 'utm' && (stateRef.projection.params.system || 'utm') === sys) zone = stateRef.projection.params.zone;
    const pParams = Proj.normalizeParams('utm', { zone, system: sys, lat0: 0, lon0: 0, lat1: 42.5, lat2: 46 });
    let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
    const bounds = mapGeoBounds(stateRef, F);
    for (let j = 0; j <= 12; j++) for (let i = 0; i <= 12; i++) {
      const lon = bounds.west + (bounds.east - bounds.west) * i / 12, lat = bounds.south + (bounds.north - bounds.south) * j / 12;
      const pr = Proj.forward('utm', lon, lat, pParams);
      if (Number.isFinite(pr.x) && Number.isFinite(pr.y)) { minE = Math.min(minE, pr.x); maxE = Math.max(maxE, pr.x); minN = Math.min(minN, pr.y); maxN = Math.max(maxN, pr.y); }
    }
    if (!Number.isFinite(minE)) return { mode, meridians: [], parallels: [] };
    let step = stepM, count = () => (maxE - minE) / step + (maxN - minN) / step;
    while (count() > 80) step *= 2;
    const ePad = (maxE - minE) * .08, nPad = (maxN - minN) * .08;
    const meridians = [], parallels = [];
    const projectPoint = (e, n) => { const g = Proj.inverse('utm', e, n, pParams); return geoToPage(stateRef, F, g.lon, g.lat); };
    for (let k = 0; k < 120; k++) {
      const e = Math.ceil((minE - 1e-6) / step) * step + k * step; if (e > maxE + 1e-6) break;
      const pts = []; for (let i = 0; i <= 28; i++) { const p = projectPoint(e, minN - nPad + (maxN - minN + 2 * nPad) * i / 28); if (safe(p)) pts.push(p); }
      if (pts.length > 1) meridians.push({ value: e, label: formatKm(e), points: pts, edges: edgeIntersections(pts, F) });
    }
    for (let k = 0; k < 120; k++) {
      const n = Math.ceil((minN - 1e-6) / step) * step + k * step; if (n > maxN + 1e-6) break;
      const pts = []; for (let i = 0; i <= 28; i++) { const p = projectPoint(minE - ePad + (maxE - minE + 2 * ePad) * i / 28, n); if (safe(p)) pts.push(p); }
      if (pts.length > 1) parallels.push({ value: n, label: formatKm(n), points: pts, edges: edgeIntersections(pts, F) });
    }
    return { mode, sys, zone, pParams, step, meridians, parallels };
  }
  function drawCoordLabels(c, F, st, stateRef) {
    const fs = clamp(Number(stateRef.coordFont) || 2.1, 1.2, 3.6);
    const mono = st.frameKind === 'engineering' || st.frameKind === 'military';
    const family = stateRef.coordFontFamily && stateRef.coordFontFamily !== 'auto' ? fontChoice(stateRef.coordFontFamily, mono ? MONO : SANS) : (mono ? MONO : SANS);
    const weight = Number(stateRef.coordWeight) || 600;
    const place = stateRef.coordPlace === 'frame' ? 'frame' : 'inside';
    const offX = clamp(Number(stateRef.coordOffsetX) || 0, -40, 40), offY = clamp(Number(stateRef.coordOffsetY) || 0, -40, 40);
    const gcfg = stateRef.grid || {};
    const fmt = ['dd', 'dms', 'ddm'].includes(gcfg.format) ? gcfg.format : 'dd';
    const gstyle = ['solid', 'dashed', 'cross'].includes(gcfg.style) ? gcfg.style : 'solid';
    const gmode = ['geo', 'rect', 'utm', 'gk'].includes(gcfg.mode) ? gcfg.mode : 'geo';
    const grid = gmode === 'geo'
      ? computeGeoGrid(stateRef, F, Number(gcfg.stepLon) > 0 ? Number(gcfg.stepLon) : 0, Number(gcfg.stepLat) > 0 ? Number(gcfg.stepLat) : 0)
      : computeProjectedGrid(stateRef, F, gmode, gcfg.stepMeters);
    const labelFor = (line, axis) => line.label != null ? line.label : Proj.formatCoord(line.value, fmt, axis);
    const page = pageDims(stateRef);
    c.save();
    c.font = fontStr(weight, fs, family); c.textBaseline = 'middle'; c.lineJoin = 'round';
    const put = (text, x, y, align, angle = 0) => {
      const outside = x < F.x || x > F.x + F.w || y < F.y || y > F.y + F.h;
      if (angle) {
        c.save(); c.translate(x, y); c.rotate(angle * Math.PI / 180);
        c.textAlign = align; c.lineWidth = Math.max(.55, fs * .34);
        c.strokeStyle = outside ? hexToRgba(stateRef.paper || st.paper, .88) : 'rgba(8,18,24,.72)';
        c.strokeText(text, 0, 0); c.fillStyle = outside ? st.ink : '#ffffff'; c.fillText(text, 0, 0); c.restore(); return;
      }
      c.save(); c.textAlign = align; c.lineWidth = Math.max(.55, fs * .34);
      c.strokeStyle = outside ? hexToRgba(stateRef.paper || st.paper, .88) : 'rgba(8,18,24,.72)';
      c.strokeText(text, x, y); c.fillStyle = outside ? st.ink : '#ffffff'; c.fillText(text, x, y); c.restore();
    };
    // Сетка рисуется только внутри карты, подписи можно выносить на поля и рамку.
    c.save(); roundRectPath(c, F.x, F.y, F.w, F.h, st.mapRadius); c.clip();
    c.strokeStyle = st.gridColor; c.lineWidth = .22;
    if (gstyle !== 'cross') {
      c.setLineDash(gstyle === 'dashed' ? [1.6, 1.1] : []);
      for (const line of [...grid.meridians, ...grid.parallels]) {
        c.beginPath(); line.points.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.stroke();
      }
      c.setLineDash([]);
    } else {
      for (const m of grid.meridians) for (const p of grid.parallels) {
        let pt;
        if (gmode === 'geo') pt = geoToPage(stateRef, F, m.value, p.value);
        else if (gmode === 'rect') pt = projectedToPage(stateRef, F, m.value, p.value);
        else { const g = Proj.inverse('utm', m.value, p.value, grid.pParams); pt = geoToPage(stateRef, F, g.lon, g.lat); }
        if (!Number.isFinite(pt.x) || pt.x < F.x || pt.x > F.x + F.w || pt.y < F.y || pt.y > F.y + F.h) continue;
        c.beginPath(); c.moveTo(pt.x - 1.15, pt.y); c.lineTo(pt.x + 1.15, pt.y); c.moveTo(pt.x, pt.y - 1.15); c.lineTo(pt.x, pt.y + 1.15); c.stroke();
      }
    }
    c.restore();
    const lonPad = fs * 4.6, latPad = fs * 3.0;
    const lonLabels = [], latLabels = [];
    const allSides = (stateRef.frame && stateRef.frame.labels === 'all') || gcfg.labels === 'all';
    const rotation = clamp(Number(gcfg.rotation) || 0, -90, 90);
    // При повороте больше 45° вращаем только боковые (широтные) подписи, верхние и нижние оставляем горизонтальными.
    const lonAngle = Math.abs(rotation) > 45 ? 0 : rotation;
    // Позиция подписи считается по повёрнутому bounding box, поэтому боковые подписи на рамке не залезают на карту.
    const labelPlace = (txt, edgeX, edgeY, axis, side, angle) => {
      const tw = c.measureText(txt).width, th = fs * 1.08, r = angle * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
      const align = axis === 'lon' ? 'center' : (place === 'frame' ? (side === 'left' ? 'right' : 'left') : (side === 'left' ? 'left' : 'right'));
      const lx0 = align === 'center' ? -tw / 2 : align === 'right' ? -tw : 0;
      const lx1 = align === 'center' ? tw / 2 : align === 'right' ? 0 : tw;
      const ly0 = -th / 2, ly1 = th / 2;
      const corners = [[lx0, ly0], [lx1, ly0], [lx1, ly1], [lx0, ly1]].map(([x, y]) => ({ x: x * cos - y * sin, y: x * sin + y * cos }));
      const minX = Math.min(...corners.map(p => p.x)), maxX = Math.max(...corners.map(p => p.x));
      const minY = Math.min(...corners.map(p => p.y)), maxY = Math.max(...corners.map(p => p.y));
      const gap = 1.8;
      let ax, ay;
      if (axis === 'lon') {
        ax = edgeX - (minX + maxX) / 2;
        if (place === 'frame') ay = side === 'top' ? F.y - gap - maxY : F.y + F.h + gap - minY;
        else ay = side === 'top' ? F.y + gap - minY : F.y + F.h - gap - maxY;
      } else {
        ay = edgeY - (minY + maxY) / 2;
        if (place === 'frame') ax = side === 'left' ? F.x - gap - maxX : F.x + F.w + gap - minX;
        else ax = side === 'left' ? F.x + gap - minX : F.x + F.w - gap - maxX;
      }
      ax += offX; ay += offY;
      const loX = 1.5 - minX, hiX = page.w - 1.5 - maxX, loY = 1.5 - minY, hiY = page.h - 1.5 - maxY;
      ax = hiX >= loX ? clamp(ax, loX, hiX) : (loX + hiX) / 2;
      ay = hiY >= loY ? clamp(ay, loY, hiY) : (loY + hiY) / 2;
      return { x: ax, y: ay, align };
    };
    const addLonLabel = (line, pt, isTop) => {
      if (!pt || pt.x < F.x + lonPad || pt.x > F.x + F.w - lonPad) return;
      const txt = labelFor(line, 'lon');
      const pos = labelPlace(txt, pt.x, pt.y, 'lon', isTop ? 'top' : 'bottom', lonAngle);
      lonLabels.push([txt, pos.x, pos.y, pos.align, lonAngle]);
    };
    const addLatLabel = (line, edge, isLeft) => {
      if (!edge || edge.y < F.y + latPad || edge.y > F.y + F.h - latPad) return;
      const txt = labelFor(line, 'lat');
      const pos = labelPlace(txt, edge.x, edge.y, 'lat', isLeft ? 'left' : 'right', rotation);
      latLabels.push([txt, pos.x, pos.y, pos.align, rotation]);
    };
    for (const m of grid.meridians) {
      if (m.edges.top[0]) addLonLabel(m, m.edges.top[0], true);
      else if (!allSides && m.edges.bottom[0]) addLonLabel(m, m.edges.bottom[0], false);
      if (allSides && m.edges.bottom[0]) addLonLabel(m, m.edges.bottom[0], false);
    }
    for (const p of grid.parallels) {
      if (p.edges.left[0]) addLatLabel(p, p.edges.left[0], true);
      else if (!allSides && p.edges.right[0]) addLatLabel(p, p.edges.right[0], false);
      if (allSides && p.edges.right[0]) addLatLabel(p, p.edges.right[0], false);
    }
    for (const [txt, x, y, align, angle] of lonLabels) put(txt, x, y, align, angle);
    for (const [txt, x, y, align, angle] of latLabels) put(txt, x, y, align, angle);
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
    const cols = 12, rows = 8, xs = [], ys = [], vals = [];
    for (let i = 0; i <= cols; i++) xs.push(F.x + F.w * i / cols);
    for (let j = 0; j <= rows; j++) ys.push(F.y + F.h * j / rows);
    let min = Infinity, max = -Infinity;
    for (let j = 0; j <= rows; j++) {
      const row = [];
      for (let i = 0; i <= cols; i++) {
        const geo = pageToGeo(stateRef, F, xs[i], ys[j]);
        const d = wmmDeclination(geo.lat, geo.lon, 0, GEO_YEAR);
        row.push(d); if (d < min) min = d; if (d > max) max = d;
      }
      vals.push(row);
    }
    const span = max - min;
    const levelStep = span > 10 ? 2 : span > 4 ? 1 : span > 1.2 ? .5 : .25;
    const col = '#ffd07a', halo = 'rgba(8,16,22,.66)';
    c.save();
    roundRectPath(c, F.x, F.y, F.w, F.h, st.mapRadius); c.clip();
    const labelSpots = [];
    for (let level = Math.ceil((min - .001) / levelStep) * levelStep; level <= max + .001; level += levelStep) {
      const segs = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const a = vals[j][i], b = vals[j][i + 1], cc = vals[j + 1][i + 1], d = vals[j + 1][i];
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
          const txt = `${level >= 0 ? '+' : '−'}${Math.abs(level).toFixed(1).replace('.', ',')}°`;
          c.setLineDash([]); c.textAlign = 'left'; c.textBaseline = 'middle'; c.lineJoin = 'round';
          c.font = fontStr(700, Math.max(2.1, (stateRef.coordFont || 2.1) * 1.02), MONO);
          c.lineWidth = 1.1; c.strokeStyle = halo; c.strokeText(txt, p[0] + 1.3, p[1] - 1.3);
          c.fillStyle = col; c.fillText(txt, p[0] + 1.3, p[1] - 1.3);
          break;
        }
      }
    }
    c.restore();
  }

  function drawMap(c, W, H, st, stateRef) {
    const F = getFrame(W, H, stateRef);
    const radius = st.mapRadius;
    const tint = clamp((stateRef.mapTint || 0) / 100, 0, 1);
    c.save(); roundRectPath(c, F.x, F.y, F.w, F.h, radius); c.clip();
    c.fillStyle = '#10252c'; c.fillRect(F.x, F.y, F.w, F.h);
    const key = rasterCacheKey(stateRef, F);
    let raster = mapRasterCache.key === key ? mapRasterCache.canvas : null;
    if (!raster) { raster = buildMapRaster(stateRef, F); mapRasterCache = { key, canvas: raster }; }
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    const filter = mapFilterFor(st, stateRef);
    if (filter !== 'none') c.filter = filter;
    c.drawImage(raster, F.x, F.y, F.w, F.h);
    c.filter = 'none';
    const overlay = mapOverlayFor(st, stateRef);
    if (overlay) { c.fillStyle = overlay; c.fillRect(F.x, F.y, F.w, F.h); }
    if (stateRef.show.mag) drawMagneticIsogons(c, F, st, stateRef);
    if (tint > .01 && st.frameKind === 'engraving') {
      const vg = c.createRadialGradient(F.x + F.w * .5, F.y + F.h * .46, Math.min(F.w, F.h) * .3, F.x + F.w * .5, F.y + F.h * .5, Math.max(F.w, F.h) * .64);
      vg.addColorStop(0, 'rgba(72,51,34,0)'); vg.addColorStop(1, `rgba(72,51,34,${(.24 * tint).toFixed(3)})`); c.fillStyle = vg; c.fillRect(F.x, F.y, F.w, F.h);
    } else if (tint > .01 && st.frameKind === 'dark') {
      const vg = c.createRadialGradient(F.x + F.w * .5, F.y + F.h * .45, Math.min(F.w, F.h) * .3, F.x + F.w * .5, F.y + F.h * .5, Math.max(F.w, F.h) * .65);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${(.38 * tint).toFixed(3)})`); c.fillStyle = vg; c.fillRect(F.x, F.y, F.w, F.h);
    }
    c.restore();
    // Подписи координат рисуем после снятия клипа карты: их можно выносить на поля и рамку.
    if (stateRef.show.coordGrid && st.gridAlpha > 0) drawCoordLabels(c, F, st, stateRef);
  }

  function drawFrame(c, st, F, W, H) {
    const ink = st.ink, accent = st.accent;
    c.save(); c.lineJoin = 'miter'; c.lineCap = 'butt';
    const rect = (x, y, w, h, color, lw, dash) => { c.strokeStyle = color; c.lineWidth = lw; if (dash) c.setLineDash(dash); else c.setLineDash([]); c.strokeRect(x, y, w, h); c.setLineDash([]); };
    const ticks = (inset, step, len, color, lw) => {
      c.strokeStyle = color; c.lineWidth = lw; c.beginPath();
      for (let x = F.x + step; x < F.x + F.w - 1; x += step) {
        c.moveTo(x, F.y + inset); c.lineTo(x, F.y + inset + len);
        c.moveTo(x, F.y + F.h - inset); c.lineTo(x, F.y + F.h - inset - len);
      }
      for (let y = F.y + step; y < F.y + F.h - 1; y += step) {
        c.moveTo(F.x + inset, y); c.lineTo(F.x + inset + len, y);
        c.moveTo(F.x + F.w - inset, y); c.lineTo(F.x + F.w - inset - len, y);
      }
      c.stroke();
    };
    if (st.frameKind === 'hair') {
      rect(F.x, F.y, F.w, F.h, st.frameColor || hexToRgba(ink, .4), .34);
    } else if (st.frameKind === 'atlas') {
      rect(F.x, F.y, F.w, F.h, ink, .5);
      c.strokeStyle = ink; c.lineWidth = .22;
      c.strokeRect(F.x + 1.65, F.y + 1.65, F.w - 3.3, F.h - 3.3);
      ticks(.35, 18, 1.25, ink, .18);
      for (const [x, y] of [[F.x, F.y], [F.x + F.w, F.y], [F.x, F.y + F.h], [F.x + F.w, F.y + F.h]]) { c.fillStyle = ink; c.fillRect(x - .65, y - .65, 1.3, 1.3); }
    } else if (st.frameKind === 'military') {
      rect(F.x, F.y, F.w, F.h, ink, .7);
      c.strokeStyle = ink; c.lineWidth = .2;
      c.strokeRect(F.x + 1.45, F.y + 1.45, F.w - 2.9, F.h - 2.9);
      ticks(.35, 12, 1.05, ink, .2);
      ticks(1.45, 24, 1.5, ink, .16);
    } else if (st.frameKind === 'swiss') {
      rect(F.x, F.y, F.w, F.h, hexToRgba(ink, .8), .32);
      c.strokeStyle = st.accent; c.lineWidth = .22; c.beginPath();
      for (let x = F.x + 27; x < F.x + F.w - 1; x += 27) { c.moveTo(x, F.y); c.lineTo(x, F.y + 1.0); }
      for (let y = F.y + 27; y < F.y + F.h - 1; y += 27) { c.moveTo(F.x, y); c.lineTo(F.x + 1.0, y); }
      c.stroke();
    } else if (st.frameKind === 'marine') {
      rect(F.x, F.y, F.w, F.h, accent, .46);
      c.strokeStyle = accent; c.lineWidth = .22;
      c.strokeRect(F.x + 1.5, F.y + 1.5, F.w - 3, F.h - 3);
      ticks(.35, 15, 1.15, accent, .2);
      for (const [x, y] of [[F.x, F.y], [F.x + F.w, F.y], [F.x, F.y + F.h], [F.x + F.w, F.y + F.h]]) { c.fillStyle = accent; c.fillRect(x - .6, y - .6, 1.2, 1.2); }
    } else if (st.frameKind === 'engineering') {
      rect(F.x, F.y, F.w, F.h, ink, .7);
      c.strokeStyle = ink; c.lineWidth = .2; c.strokeRect(F.x + 1.15, F.y + 1.15, F.w - 2.3, F.h - 2.3);
      ticks(1.15, 14, 1.25, ink, .18);
      c.strokeStyle = ink; c.lineWidth = .22; c.beginPath();
      for (const [cx, cy, sx, sy] of [[F.x, F.y, 1, 1], [F.x + F.w, F.y, -1, 1], [F.x, F.y + F.h, 1, -1], [F.x + F.w, F.y + F.h, -1, -1]]) {
        c.moveTo(cx + sx * 2.7, cy + sy * 4.2); c.lineTo(cx + sx * 2.7, cy + sy * 2.7); c.lineTo(cx + sx * 4.2, cy + sy * 2.7);
      }
      c.stroke();
    } else if (st.frameKind === 'science') {
      rect(F.x, F.y, F.w, F.h, hexToRgba(ink, .6), .32);
      c.strokeStyle = accent; c.lineWidth = .7; c.lineCap = 'square'; c.beginPath();
      const L = 6.5;
      for (const [x, y, sx, sy] of [[F.x, F.y, 1, 1], [F.x + F.w, F.y, -1, 1], [F.x, F.y + F.h, 1, -1], [F.x + F.w, F.y + F.h, -1, -1]]) {
        c.moveTo(x + sx * L, y); c.lineTo(x, y); c.lineTo(x, y + sy * L);
      }
      c.stroke();
    } else if (st.frameKind === 'engraving') {
      rect(F.x, F.y, F.w, F.h, ink, .55);
      c.strokeStyle = ink; c.lineWidth = .22; c.strokeRect(F.x + 1.8, F.y + 1.8, F.w - 3.6, F.h - 3.6);
      c.setLineDash([1.6, 1.1]); c.lineWidth = .14; c.strokeStyle = hexToRgba(ink, .65); c.strokeRect(F.x + 2.4, F.y + 2.4, F.w - 4.8, F.h - 4.8); c.setLineDash([]);
      for (const [x, y] of [[F.x + 1.8, F.y + 1.8], [F.x + F.w - 1.8, F.y + 1.8], [F.x + 1.8, F.y + F.h - 1.8], [F.x + F.w - 1.8, F.y + F.h - 1.8]]) { c.fillStyle = ink; c.fillRect(x - .65, y - .65, 1.3, 1.3); }
    } else if (st.frameKind === 'dark') {
      rect(F.x, F.y, F.w, F.h, ink, .38);
      c.strokeStyle = hexToRgba(ink, .5); c.lineWidth = .18; c.strokeRect(F.x + 1.6, F.y + 1.6, F.w - 3.2, F.h - 3.2);
      c.strokeStyle = accent; c.lineWidth = .9; c.lineCap = 'square'; const L = 7;
      c.beginPath();
      for (const [x, y, sx, sy] of [[F.x + 2.6, F.y + 2.6, 1, 1], [F.x + F.w - 2.6, F.y + 2.6, -1, 1], [F.x + 2.6, F.y + F.h - 2.6, 1, -1], [F.x + F.w - 2.6, F.y + F.h - 2.6, -1, -1]]) {
        c.moveTo(x + sx * L, y); c.lineTo(x, y); c.lineTo(x, y + sy * L);
      }
      c.stroke();
    } else if (st.frameKind === 'poster') {
      rect(F.x, F.y, F.w, F.h, ink, .85);
      c.fillStyle = accent; c.fillRect(F.x - 3.2, F.y - 3.2, 7.2, 7.2);
      c.fillStyle = st.accent2; c.fillRect(F.x + F.w - 4, F.y + F.h - 4, 7.2, 7.2);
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
  function drawCoordinateFrame(c, st, F, W, H, stateRef) {
    const cfg = stateRef.frame || {}, paper = stateRef.paper || st.paper;
    const lines = clamp(Math.round(Number(cfg.lines) || 1), 1, 3), inset = clamp(Number(cfg.inset) || 0, 0, 30);
    const gap = clamp(Number(cfg.gap) || 1.5, .8, 8), lw = clamp(Number(cfg.width) || .5, .2, 4);
    const color = cfg.color || st.ink, inner = { x: F.x + inset, y: F.y + inset, w: F.w - inset * 2, h: F.h - inset * 2 };
    if (inner.w < 4 || inner.h < 4) return;
    c.save();
    // Основные линии координатной рамки (одна, две или три).
    for (let i = 0; i < lines; i++) {
      const off = i * gap, bw = i === 0 ? lw : Math.max(.16, lw * .62);
      c.strokeStyle = color; c.lineWidth = bw; c.setLineDash([]);
      if (i === 0 && cfg.minute) {
        const band = clamp(lw + .75, 1.1, 2.2), seg = clamp(inner.w / 36, 2.2, 4.2);
        c.strokeRect(inner.x, inner.y, inner.w, inner.h);
        c.fillStyle = color; c.strokeStyle = color; c.lineWidth = .16;
        const countX = Math.max(2, Math.round(inner.w / seg)), countY = Math.max(2, Math.round(inner.h / seg));
        const segX = inner.w / countX, segY = inner.h / countY;
        for (let k = 0; k < countX; k++) {
          if (k % 2 === 0) { c.fillRect(inner.x + k * segX, inner.y, segX, band); c.fillRect(inner.x + k * segX, inner.y + inner.h - band, segX, band); }
        }
        for (let k = 0; k < countY; k++) {
          if (k % 2 === 1) { c.fillRect(inner.x, inner.y + k * segY, band, segY); c.fillRect(inner.x + inner.w - band, inner.y + k * segY, band, segY); }
        }
        c.strokeRect(inner.x, inner.y, inner.w, inner.h);
      } else {
        c.strokeRect(inner.x + off, inner.y + off, inner.w - off * 2, inner.h - off * 2);
      }
    }
    // Деления привязаны к географической сетке: основные и промежуточные.
    const grid = computeGeoGrid(stateRef, F, 0, 0);
    const halfGrid = computeGeoGrid(stateRef, F, grid.lonStep / 2, grid.latStep / 2);
    const tickLen = clamp(1.0 + lw * .6, 1.0, 2.4);
    c.strokeStyle = color; c.lineWidth = Math.max(.18, lw * .55);
    for (const m of grid.meridians) {
      for (const side of ['top', 'bottom']) for (const pt of m.edges[side]) {
        const dir = side === 'top' ? 1 : -1;
        c.beginPath(); c.moveTo(pt.x, inner.y + (side === 'top' ? 0 : inner.h)); c.lineTo(pt.x, inner.y + (side === 'top' ? 0 : inner.h) + dir * tickLen); c.stroke();
      }
    }
    for (const p of grid.parallels) {
      for (const side of ['left', 'right']) for (const pt of p.edges[side]) {
        const dir = side === 'left' ? 1 : -1;
        c.beginPath(); c.moveTo(inner.x + (side === 'left' ? 0 : inner.w), pt.y); c.lineTo(inner.x + (side === 'left' ? 0 : inner.w) + dir * tickLen, pt.y); c.stroke();
      }
    }
    if (cfg.subdivisions) {
      c.lineWidth = Math.max(.13, lw * .38); c.strokeStyle = hexToRgba(color, .75);
      for (const m of halfGrid.meridians) {
        for (const side of ['top', 'bottom']) for (const pt of m.edges[side]) {
          const dir = side === 'top' ? 1 : -1;
          c.beginPath(); c.moveTo(pt.x, inner.y + (side === 'top' ? 0 : inner.h)); c.lineTo(pt.x, inner.y + (side === 'top' ? 0 : inner.h) + dir * tickLen * .56); c.stroke();
        }
      }
      for (const p of halfGrid.parallels) {
        for (const side of ['left', 'right']) for (const pt of p.edges[side]) {
          const dir = side === 'left' ? 1 : -1;
          c.beginPath(); c.moveTo(inner.x + (side === 'left' ? 0 : inner.w), pt.y); c.lineTo(inner.x + (side === 'left' ? 0 : inner.w) + dir * tickLen * .56, pt.y); c.stroke();
        }
      }
    }
    c.restore();
    const fmt = (stateRef.grid && stateRef.grid.format) || 'dd';
    const fontSize = clamp(Number(stateRef.coordFont) || 2.1, 1.2, 3.6);
    const frameFont = clamp(fontSize * .78, 1.25, 2.7);
    // Угловые координаты на всех четырёх углах.
    if (cfg.corners) {
      const corners = [
        [F.x, F.y, 'left', 'top'], [F.x + F.w, F.y, 'right', 'top'],
        [F.x, F.y + F.h, 'left', 'bottom'], [F.x + F.w, F.y + F.h, 'right', 'bottom']
      ];
      for (const [x, y, ha, va] of corners) {
        const g = pageToGeo(stateRef, F, x, y);
        const latTxt = Proj.formatCoord(g.lat, fmt, 'lat'), lonTxt = Proj.formatCoord(g.lon, fmt, 'lon');
        const margin = 2.2 + inset, lineH = frameFont * 1.15;
        const tx = ha === 'left' ? F.x + margin : F.x + F.w - margin;
        const ty1 = va === 'top' ? F.y + margin + frameFont * .5 : F.y + F.h - margin - lineH * 1.5;
        haloLabel(c, latTxt, tx, ty1, ha, frameFont, st, paper, 600, SANS);
        haloLabel(c, lonTxt, tx, ty1 + lineH, ha, frameFont, st, paper, 600, SANS);
      }
    }
    // Номенклатура листа и подписи соседних листов.
    const nom = String(cfg.nomenclature || '').trim();
    if (nom) {
      const nomFs = clamp(frameFont * 1.18, 1.5, 3.1);
      const above = inner.y > 4.4;
      const topY = above ? inner.y - 2.5 : inner.y + nomFs * .8 + 1.5;
      const tx = clamp(F.x + F.w / 2, 18, W - 18);
      haloLabel(c, nom, tx, clamp(topY, 2.3, H - 2.3), 'center', nomFs, st, paper, 700, MONO);
      if (cfg.neighbors) {
        const nFs = clamp(frameFont * .9, 1.15, 2.4);
        const glass = (txt, x, y, align, rot = 0) => {
          c.save(); c.translate(clamp(x, 6, W - 6), clamp(y, 2.8, H - 2.8)); c.rotate(rot * Math.PI / 180);
          haloLabel(c, txt, 0, 0, align, nFs, st, paper, 500, MONO); c.restore();
        };
        if (above && inner.y > 7.2) glass(neighborNomenclature(nom, 1, 0), tx, inner.y - nomFs - 3.7, 'center');
        const belowSpace = H - (F.y + F.h);
        glass(neighborNomenclature(nom, -1, 0), tx, belowSpace > 4.6 ? F.y + F.h + 2.2 : F.y + F.h - 2.2, 'center');
        const leftSpace = F.x, rightSpace = W - (F.x + F.w);
        glass(neighborNomenclature(nom, 0, -1), leftSpace > 4.6 ? F.x - 2.2 : F.x + 2.2, F.y + F.h / 2, 'center', -90);
        glass(neighborNomenclature(nom, 0, 1), rightSpace > 4.6 ? F.x + F.w + 2.2 : F.x + F.w - 2.2, F.y + F.h / 2, 'center', 90);
      }
    }
    if (frameSummary) frameSummary.textContent = `${lines === 1 ? '1 линия' : lines === 2 ? '2 линии' : '3 линии'}${cfg.minute ? ' · минутная' : ''}`;
  }

  // ---------- Заголовок ----------
  function measureTitle(c, st, stateRef, maxW) {
    const O = stateRef.objStyles && stateRef.objStyles.title ? stateRef.objStyles.title : {};
    const t = stateRef.title.trim(), sub = O.showSub === false ? '' : stateRef.subtitle.trim(), author = O.showAuthor === false ? '' : stateRef.author.trim();
    if (!t && !sub && !author) return null;
    const cfg = st.title, padX = cfg.padX, padY = cfg.padY;
    const fontScale = clamp((Number(O.fontScale) || 100) / 100, .7, 1.6);
    const family = fontChoice(O.font, cfg.font);
    const weight = O.weight === 'regular' ? 500 : O.weight === 'bold' ? Math.max(700, cfg.weight) : cfg.weight;
    const upper = O.upper == null ? cfg.upper : !!O.upper;
    const innerMax = Math.max(16, maxW - 2 * padX);
    let titleLines = [], subLines = [], authorLines = [], titleFont = '', subFont = '', authorFont = '';
    const widths = {};
    function prep(text, font, upperCase, maxLines) {
      if (!text) return [];
      c.font = font; widths[font] = widths[font] || {};
      return wrapLines(c, upperCase ? text.toUpperCase() : text, innerMax, maxLines);
    }
    if (t) { titleFont = fontStr(weight, cfg.size * fontScale, family, !!O.italic); titleLines = prep(t, titleFont, upper, 2); }
    if (sub) { subFont = fontStr(cfg.subWeight, cfg.subSize * fontScale, family, cfg.subItalic); subLines = prep(sub, subFont, cfg.subUpper, 2); }
    if (author) { authorFont = fontStr(500, cfg.authorSize * fontScale, MONO); authorLines = prep(author, authorFont, false, 2); }
    const lines = [];
    for (const [list, font] of [[titleLines, titleFont], [subLines, subFont], [authorLines, authorFont]]) {
      if (!list.length || !font) continue;
      c.font = font; for (const line of list) lines.push(c.measureText(line).width);
    }
    const naturalW = lines.length ? Math.max(...lines) : 0;
    const maxCardW = Math.max(24, Math.min(maxW, cfg.maxW));
    const cardW = clamp(naturalW + 2 * padX, Math.min(cfg.minW, maxCardW), maxCardW);
    const titleLH = cfg.size * fontScale * 1.12, subLH = cfg.subSize * fontScale * 1.24, authorLH = cfg.authorSize * fontScale * 1.32;
    let cy = padY, ruleY = null, metaRuleY = null, subTop = null, authorTop = null;
    const hasTitle = titleLines.length > 0, hasSub = subLines.length > 0, hasAuthor = authorLines.length > 0;
    const titleTop = cy;
    if (hasTitle) cy += titleLines.length * titleLH;
    if (hasTitle && hasSub) { const gap = cfg.accent === 'double' ? 2.35 : 1.05; ruleY = cy + gap * .48; cy += gap; }
    else if (hasTitle && (hasAuthor || cfg.accent === 'double')) { const gap = cfg.accent === 'double' ? 1.7 : .9; if (cfg.accent === 'double') ruleY = cy + gap * .5; cy += gap; }
    if (hasSub) { subTop = cy; cy += subLines.length * subLH; }
    if (hasAuthor) {
      if (hasTitle || hasSub) { const gap = cfg.layout === 'table' ? 2.15 : .95; if (cfg.layout === 'table') metaRuleY = cy + gap * .48; cy += gap; }
      authorTop = cy; cy += authorLines.length * authorLH;
    }
    const cardH = cy + padY;
    return { titleLines, subLines, authorLines, titleFont, subFont, authorFont, titleLH, subLH, authorLH, titleTop, subTop, authorTop, ruleY, metaRuleY, cardW, cardH, naturalW };
  }

  function drawTitle(c, box, info, st, stateRef) {
    if (!box || !info) return;
    const O = objCfg('title'), cfg = st.title, s = box.w / info.cardW, w = info.cardW, h = info.cardH;
    const r = clamp(stateRef && stateRef.radii ? stateRef.radii.title : cfg.radius, 0, Math.min(box.w, box.h) / 2);
    const fill = O.fill === false ? null : cfg.bg, border = O.border === false ? null : cfg.border;
    const accentOn = O.accent !== false, ink = O.ink || st.ink;
    const accent = O.accentColor || st.accent, accentLine = O.accentColor || cfg.accentColor || cfg.border;
    drawPanel(c, box.x, box.y, box.w, box.h, { fill, border, bw: cfg.bw, radius: r });
    c.save(); c.translate(box.x, box.y); c.scale(s, s);
    if (accentOn && cfg.accent === 'double') {
      c.save(); c.strokeStyle = accentLine; c.lineWidth = .16;
      roundRectPath(c, 1.15, 1.15, Math.max(0, w - 2.3), Math.max(0, h - 2.3), Math.max(0, (cfg.radius || 0) - .8)); c.stroke(); c.restore();
    }
    if (accentOn && cfg.accent === 'bar') {
      c.fillStyle = accent;
      roundRectPath(c, 1.5, cfg.padY - .2, cfg.accentW, h - 2 * cfg.padY + .4, Math.min(.5, cfg.accentW / 2)); c.fill();
    } else if (accentOn && cfg.accent === 'top') {
      c.fillStyle = accent;
      roundRectPath(c, 1.3, 1.15, w - 2.6, cfg.accentW, Math.min(.4, cfg.accentW / 2)); c.fill();
    } else if (accentOn && cfg.accent === 'banner') {
      c.fillStyle = accentLine;
      c.fillRect(1.5, 1.2, w - 3.0, cfg.accentW);
      c.fillRect(1.5, h - 1.2 - cfg.accentW, w - 3.0, cfg.accentW);
      c.fillStyle = accent; c.fillRect(1.5, 1.2 + cfg.accentW + .28, w - 3.0, .16);
    }
    const align = O.align && O.align !== 'auto' ? O.align : (cfg.layout === 'center' ? 'center' : cfg.layout === 'right' ? 'right' : 'left');
    const tx = align === 'center' ? w / 2 : align === 'right' ? w - cfg.padX : cfg.padX;
    const limit = w - 2 * cfg.padX;
    c.textAlign = align; c.textBaseline = 'top';
    if (info.titleFont) {
      c.font = info.titleFont; c.fillStyle = ink;
      let y = info.titleTop;
      for (const line of info.titleLines) { c.fillText(fitText(c, line, limit), tx, y); y += info.titleLH; }
    }
    if (info.ruleY != null) {
      const rx1 = cfg.padX, rx2 = w - cfg.padX;
      c.strokeStyle = accent; c.lineWidth = .3; c.beginPath(); c.moveTo(rx1, info.ruleY); c.lineTo(rx2, info.ruleY); c.stroke();
      c.strokeStyle = hexToRgba(ink, .5); c.lineWidth = .14; c.beginPath(); c.moveTo(rx1, info.ruleY + .65); c.lineTo(rx2, info.ruleY + .65); c.stroke();
    }
    if (info.subTop != null) {
      c.font = info.subFont; c.fillStyle = ink;
      let y = info.subTop;
      for (const line of info.subLines) { c.fillText(fitText(c, line, limit), tx, y); y += info.subLH; }
    }
    if (info.metaRuleY != null) {
      c.strokeStyle = hexToRgba(ink, .5); c.lineWidth = .2; c.beginPath(); c.moveTo(cfg.padX, info.metaRuleY); c.lineTo(w - cfg.padX, info.metaRuleY); c.stroke();
    }
    if (info.authorTop != null) {
      c.font = info.authorFont; c.fillStyle = O.ink ? hexToRgba(O.ink, .78) : st.muted;
      let y = info.authorTop;
      for (const line of info.authorLines) { c.fillText(fitText(c, line, limit), tx, y); y += info.authorLH; }
    }
    c.restore();
  }

  // ---------- Легенда ----------
  const LEGEND_BASE_W = 62, LEGEND_PAD_X = 4.4, LEGEND_PAD_Y = 3.4;
  function buildLegendPlan(st, model, showTitle = true, stateRef) {
    const L = st.legend, O = stateRef && stateRef.objStyles && stateRef.objStyles.legend ? stateRef.objStyles.legend : {};
    const bs = clamp((Number(O.fontScale) || 100) / 100, .65, 1.6);
    const ts = clamp((Number(O.titleScale) || 100) / 100, .65, 1.5);
    const dens = O.density === 'compact' ? .82 : O.density === 'spacious' ? 1.24 : 1;
    const unit = (bs * .55 + .45) * dens;
    const titleH = showTitle ? L.titleS * ts * 1.15 : 0;
    let cy = LEGEND_PAD_Y + (showTitle ? titleH + 1.6 * unit : 0);
    const items = [];
    for (let i = 0; i < model.sections.length; i++) {
      const sec = model.sections[i], item = { ...sec, y: cy };
      if (sec.kind === 'row') { items.push(item); cy += 4.6 * unit; if (i < model.sections.length - 1 && model.sections[i + 1].kind !== 'symbol') cy += 1.2 * unit; }
      else if (sec.kind === 'symbol') { items.push(item); cy += 4.1 * unit; }
      else if (sec.kind === 'scale') { items.push(item); cy += (2.9 + .6 + 3.0 + 4.1) * unit; if (i < model.sections.length - 1) cy += 1.4 * unit; }
    }
    return { W: LEGEND_BASE_W, H: cy + LEGEND_PAD_Y, items, titleH, showTitle, bs, ts, dens, unit };
  }
  function drawLegend(c, box, plan, st, stateRef) {
    if (!box || !plan) return;
    const L = st.legend, O = objCfg('legend');
    const baseRadius = stateRef && stateRef.radii ? stateRef.radii.legend : L.radius;
    const radius = clamp(Number(baseRadius) || 0, 0, Math.min(box.w, box.h) / 2), k = box.w / LEGEND_BASE_W;
    const titleFont = fontChoice(O.font, L.titleFont), bodyFont = fontChoice(O.font, L.bodyFont), tickFont = fontChoice(O.font, L.tickFont);
    const ink = O.ink || st.ink, accent = O.accentColor || st.accent, accentLine = O.accentColor || L.accentColor || L.border;
    const accentOn = O.accent !== false, fillOn = O.fill !== false, borderOn = O.border !== false;
    const bs = plan.bs || 1, ts = plan.ts || 1, unit = plan.unit || 1;
    c.save();
    roundRectPath(c, box.x, box.y, box.w, box.h, radius); if (fillOn) { c.fillStyle = L.bg; c.fill(); } c.clip();
    c.translate(box.x, box.y); c.scale(k, k);
    if (accentOn && L.accent === 'top') { c.fillStyle = accent; c.fillRect(1.3, 1.15, LEGEND_BASE_W - 2.6, L.accentW); }
    else if (accentOn && L.accent === 'bar') { c.fillStyle = accent; c.fillRect(1.3, 1.5, L.accentW, plan.H - 3.0); }
    c.textBaseline = 'top'; c.textAlign = 'left';
    if (plan.showTitle) {
      c.font = fontStr(L.titleW, L.titleS * ts, titleFont); c.fillStyle = ink;
      c.fillText(fitText(c, L.titleUpper ? 'ЛЕГЕНДА' : 'Легенда', LEGEND_BASE_W - 2 * LEGEND_PAD_X), LEGEND_PAD_X, LEGEND_PAD_Y);
      if (accentOn && L.accent === 'double') {
        c.strokeStyle = accentLine; c.lineWidth = .28;
        c.beginPath(); c.moveTo(LEGEND_PAD_X, LEGEND_PAD_Y + plan.titleH + .8); c.lineTo(LEGEND_BASE_W - LEGEND_PAD_X, LEGEND_PAD_Y + plan.titleH + .8); c.stroke();
        c.strokeStyle = hexToRgba(ink, .35); c.lineWidth = .12;
        c.beginPath(); c.moveTo(LEGEND_PAD_X, LEGEND_PAD_Y + plan.titleH + 1.15); c.lineTo(LEGEND_BASE_W - LEGEND_PAD_X, LEGEND_PAD_Y + plan.titleH + 1.15); c.stroke();
      }
    }
    const innerW = LEGEND_BASE_W - 2 * LEGEND_PAD_X;
    for (const item of plan.items) {
      if (item.kind === 'row') {
        const sx = LEGEND_PAD_X, sy = item.y + .35 * unit, sw = 5.6, sh = 3.6;
        if (item.stops) { gradientBar(c, sx, sy, sw, sh, item.stops, .6); c.strokeStyle = hexToRgba(ink, .28); c.lineWidth = .2; roundRectPath(c, sx, sy, sw, sh, .6); c.stroke(); }
        else { c.fillStyle = item.color || accent; c.fillRect(sx, sy, sw, sh); }
        c.font = fontStr(L.bodyW, L.bodyS * bs, bodyFont); c.fillStyle = ink; c.textBaseline = 'middle';
        c.fillText(fitText(c, item.label, innerW - 7.2), sx + 7.0, sy + sh / 2 + .1);
        c.textBaseline = 'top';
      } else if (item.kind === 'symbol') {
        const cy2 = item.y + 2.15 * unit, lx = LEGEND_PAD_X, ex = LEGEND_PAD_X + 7.0;
        if (item.shape === 'fill') {
          c.fillStyle = item.color; roundRectPath(c, lx + .4, cy2 - 1.65, 6.2, 3.3, .6); c.fill();
          c.strokeStyle = hexToRgba(ink, .22); c.lineWidth = .18; c.stroke();
        } else {
          c.strokeStyle = item.color; c.lineWidth = item.width || 1.5; c.lineCap = 'round';
          if (item.shape === 'dash') { c.setLineDash([1.4, 1.0]); c.beginPath(); c.moveTo(lx, cy2); c.lineTo(ex, cy2); c.stroke(); c.setLineDash([]); }
          else { c.beginPath(); c.moveTo(lx, cy2); c.lineTo(ex, cy2); c.stroke(); }
          c.lineCap = 'butt';
        }
        c.font = fontStr(L.bodyW, L.bodyS * bs, bodyFont); c.fillStyle = ink; c.textBaseline = 'middle';
        c.fillText(fitText(c, item.label, innerW - 9.0), ex + 2.0, cy2 + .1); c.textBaseline = 'top';
      } else if (item.kind === 'scale') {
        c.font = fontStr(600, (L.bodyS + .05) * bs, bodyFont); c.fillStyle = ink; c.textBaseline = 'top';
        c.fillText(fitText(c, item.caption, innerW), LEGEND_PAD_X, item.y);
        const by = item.y + 3.5 * unit, bh = 3.0;
        gradientBar(c, LEGEND_PAD_X, by, innerW, bh, item.stops, .9);
        c.strokeStyle = hexToRgba(ink, .24); c.lineWidth = .2; roundRectPath(c, LEGEND_PAD_X, by, innerW, bh, .9); c.stroke();
        c.font = fontStr(500, L.tickS * bs, tickFont); c.fillStyle = O.ink ? hexToRgba(O.ink, .78) : st.muted; c.strokeStyle = hexToRgba(ink, .35); c.lineWidth = .18;
        for (const tick of item.ticks || []) {
          const tx = LEGEND_PAD_X + innerW * clamp(tick.at, 0, 1);
          c.beginPath(); c.moveTo(tx, by + bh); c.lineTo(tx, by + bh + .95); c.stroke();
          const align = tick.at < .03 ? 'left' : tick.at > .97 ? 'right' : 'center';
          c.textAlign = align; c.textBaseline = 'top'; c.fillText(tick.label, tx, by + bh + 1.35);
        }
        c.textAlign = 'left'; c.textBaseline = 'top';
      }
    }
    c.restore();
    if (accentOn && L.accent === 'double' && borderOn) {
      c.save(); c.strokeStyle = hexToRgba(accentLine, .7); c.lineWidth = .16;
      roundRectPath(c, box.x + 1.1, box.y + 1.1, Math.max(0, box.w - 2.2), Math.max(0, box.h - 2.2), Math.max(0, radius - 1.1)); c.stroke(); c.restore();
    }
    if (borderOn) { c.save(); c.strokeStyle = L.border; c.lineWidth = L.bw; roundRectPath(c, box.x, box.y, box.w, box.h, radius); c.stroke(); c.restore(); }
  }

  // ---------- Север ----------
  function northBoxBase(stateRef) {
    const variant = stateRef && stateRef.objStyles && stateRef.objStyles.north ? stateRef.objStyles.north.variant : 'auto';
    const diagram = !!(stateRef && stateRef.northCfg && stateRef.northCfg.diagram) || variant === 'triad';
    return diagram ? { w: 64, h: 42 } : { w: 18, h: 21 };
  }
  function drawNorth(c, box, st, stateRef) {
    if (!box) return;
    const O = objCfg('north'), ncfg = stateRef.northCfg || {};
    const variant = O.variant || 'auto', diagram = !!ncfg.diagram || variant === 'triad';
    const dec = clamp(Number(renderDeclination) || 0, -30, 30), conv = clamp(Number(renderConvergence) || 0, -30, 30);
    const ink = O.ink || st.ink, accent = st.accent, accent2 = st.accent2 || st.accent, paper = stateRef.paper || st.paper;
    const showTrue = ncfg.trueN !== false, showMag = ncfg.magnetic !== false || !!(stateRef.show && stateRef.show.mag), showGrid = !!ncfg.gridN;
    const degTxt = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}°`;
    if (diagram) {
      const k = box.w / 64;
      c.save(); c.translate(box.x, box.y); c.scale(k, k);
      const ox = 15.5, oy = 19.5, R = 13.2;
      if (O.ring !== false) {
        c.beginPath(); c.arc(ox, oy, R + 3.0, 0, Math.PI * 2); c.fillStyle = hexToRgba(paper, .88); c.fill();
        c.strokeStyle = hexToRgba(ink, .3); c.lineWidth = .3; c.stroke();
      }
      const ray = (ang, col, dash, lw) => {
        const rad = ang * Math.PI / 180, ex = ox + Math.sin(rad) * R, ey = oy - Math.cos(rad) * R;
        c.save(); c.strokeStyle = col; c.fillStyle = col; c.lineWidth = lw; c.setLineDash(dash); c.lineCap = 'round';
        c.beginPath(); c.moveTo(ox, oy); c.lineTo(ex, ey); c.stroke(); c.setLineDash([]);
        const dx = Math.sin(rad), dy = -Math.cos(rad), px = -dy * 1.0, py = dx * 1.0;
        c.beginPath(); c.moveTo(ex + dx * 1.45, ey + dy * 1.45); c.lineTo(ex - dx * .55 + px, ey - dy * .55 + py); c.lineTo(ex - dx * .55 - px, ey - dy * .55 - py); c.closePath(); c.fill();
        c.restore();
      };
      if (showTrue) ray(0, ink, [], .65);
      if (showMag) ray(dec, '#b45309', [1.35, .85], .56);
      if (showGrid) ray(conv, '#2563a6', [1.05, .7], .56);
      if (showTrue && showMag && Math.abs(dec) > .2) {
        c.save(); c.strokeStyle = '#b45309'; c.lineWidth = .3; c.beginPath(); c.arc(ox, oy, 6.7, -Math.PI / 2, -Math.PI / 2 + dec * Math.PI / 180, dec < 0); c.stroke(); c.restore();
      }
      c.beginPath(); c.arc(ox, oy, 1.25, 0, Math.PI * 2); c.fillStyle = ink; c.fill();
      const rows = [];
      if (showTrue) rows.push([ink, [], 'Истинный N']);
      if (showMag) rows.push(['#b45309', [1.2, .8], `Магн. N ${degTxt(dec)}`]);
      if (showGrid) rows.push(['#2563a6', [.9, .6], `Сеточ. N ${degTxt(conv)}`]);
      rows.forEach((row, i) => {
        const y = 8.6 + i * 6.5;
        c.save(); c.strokeStyle = row[0]; c.lineWidth = .65; c.setLineDash(row[1]); c.lineCap = 'round';
        c.beginPath(); c.moveTo(35.0, y); c.lineTo(41.8, y); c.stroke(); c.setLineDash([]); c.restore();
        c.font = fontStr(600, 2.35, MONO); c.fillStyle = ink; c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText(row[2], 43.4, y + .1);
      });
      c.font = fontStr(500, 2.15, MONO); c.fillStyle = hexToRgba(ink, .86); c.textAlign = 'left'; c.textBaseline = 'top';
      c.fillText(`δ ${degTxt(dec)} · γ ${degTxt(conv)}`, 2.4, 36.6);
      c.restore(); return;
    }
    const k = box.w / 18;
    c.save(); c.translate(box.x, box.y); c.scale(k, k);
    const kind = st.frameKind, cx = 9, cy = 12.1, r = 6.35;
    const ring = O.ring !== false;
    const circle = (fill, stroke, lw) => {
      if (!ring) return;
      c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2);
      if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
    };
    const arrow = (left, right, tip = 4.55, tail = 2.15, half = 1.75) => {
      c.beginPath(); c.moveTo(cx, cy - tip); c.lineTo(cx - half, cy + tail); c.lineTo(cx, cy + .55); c.closePath(); c.fillStyle = left; c.fill();
      c.beginPath(); c.moveTo(cx, cy - tip); c.lineTo(cx + half, cy + tail); c.lineTo(cx, cy + .55); c.closePath(); c.fillStyle = right; c.fill();
    };
    const star = (R, colA, colB) => {
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, outer = i % 2 === 0 ? R : R * .7, half = i % 2 === 0 ? .3 : .33, mid = R * .25;
        const tx = cx + Math.sin(a) * outer, ty = cy - Math.cos(a) * outer;
        const lx = cx + Math.sin(a - half) * mid, ly = cy - Math.cos(a - half) * mid;
        const rx = cx + Math.sin(a + half) * mid, ry = cy - Math.cos(a + half) * mid;
        c.beginPath(); c.moveTo(cx, cy); c.lineTo(tx, ty); c.lineTo(lx, ly); c.closePath(); c.fillStyle = i % 2 === 0 ? colA : colB; c.fill();
        c.beginPath(); c.moveTo(cx, cy); c.lineTo(tx, ty); c.lineTo(rx, ry); c.closePath(); c.fillStyle = i % 2 === 0 ? colA : colB; c.fill();
      }
      c.beginPath(); c.arc(cx, cy, .95, 0, Math.PI * 2); c.fillStyle = paper; c.fill(); c.strokeStyle = colA; c.lineWidth = .16; c.stroke();
    };
    let nColor = ink, nFont = fontStr(700, 2.55, SANS);
    if (showTrue) {
      if (variant !== 'auto') {
        if (variant === 'rose') {
          circle('rgba(247,242,231,.92)', ink, .32);
          star(4.65, ink, accent); nFont = fontStr(700, 2.7, SERIF);
        } else if (variant === 'minimal') {
          arrow(ink, accent, 5.25, 2.7, 1.9); nFont = fontStr(700, 2.55, SANS);
        } else {
          circle('rgba(247,242,231,.92)', ink, .32);
          arrow(ink, accent, 4.55, 2.15, 1.75);
        }
      } else if (kind === 'hair') { circle('rgba(255,255,255,.92)', 'rgba(23,33,43,.25)', .25); arrow(ink, accent); }
      else if (kind === 'atlas') { circle('rgba(247,242,231,.92)', ink, .32); c.save(); c.beginPath(); c.arc(cx, cy, r - 1.15, 0, Math.PI * 2); c.strokeStyle = hexToRgba(ink, .45); c.lineWidth = .16; c.stroke(); c.restore(); star(4.6, ink, accent); nFont = fontStr(700, 2.7, SERIF); }
      else if (kind === 'military') { circle('rgba(246,241,223,.94)', ink, .36); c.strokeStyle = ink; c.lineWidth = .24; c.beginPath(); for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { c.moveTo(cx + dx * (r - .3), cy + dy * (r - .3)); c.lineTo(cx + dx * (r + 1.25), cy + dy * (r + 1.25)); } c.stroke(); arrow(ink, accent); nFont = fontStr(700, 2.65, COND); }
      else if (kind === 'swiss') { circle('rgba(250,250,246,.94)', accent, .32); arrow(ink, accent, 4.5, 2.1, 1.55); c.strokeStyle = accent; c.lineWidth = .22; c.beginPath(); c.moveTo(cx - 2.6, cy + 3.5); c.lineTo(cx + 2.6, cy + 3.5); c.stroke(); nFont = fontStr(700, 2.45, SANS); nColor = accent; }
      else if (kind === 'marine') { circle('rgba(244,250,251,.92)', accent, .34); c.save(); c.beginPath(); c.arc(cx, cy, r - 1.15, 0, Math.PI * 2); c.strokeStyle = accent2; c.lineWidth = .2; c.stroke(); c.restore(); star(4.7, accent, accent2); nFont = fontStr(700, 2.7, SERIF); nColor = accent; }
      else if (kind === 'engineering') { circle('rgba(255,255,255,.95)', ink, .3); c.strokeStyle = hexToRgba(ink, .35); c.lineWidth = .17; c.beginPath(); c.moveTo(cx - r, cy); c.lineTo(cx + r, cy); c.moveTo(cx, cy - r); c.lineTo(cx, cy + r); c.stroke(); arrow(ink, '#8a8a8a', 4.3, 2.0, 1.5); nFont = fontStr(600, 2.35, MONO); }
      else if (kind === 'science') { circle('rgba(255,255,255,.94)', accent, .3); arrow(accent, accent2, 4.45, 2.05, 1.6); nFont = fontStr(700, 2.4, SANS); nColor = accent; }
      else if (kind === 'engraving') { circle('rgba(239,224,193,.92)', ink, .32); c.save(); c.beginPath(); c.arc(cx, cy, r - 1.1, 0, Math.PI * 2); c.strokeStyle = hexToRgba(ink, .5); c.lineWidth = .16; c.stroke(); c.restore(); star(4.55, ink, accent); nFont = fontStr(700, 2.7, SERIF); }
      else if (kind === 'dark') { circle('rgba(31,38,43,.94)', hexToRgba(ink, .38), .3); arrow(accent, ink, 4.5, 2.1, 1.65); nFont = fontStr(700, 2.45, SANS); }
      else if (kind === 'poster') { circle(accent, ink, .48); arrow('#fff8ec', ink, 4.35, 2.05, 1.75); nFont = fontStr(800, 2.65, SANS); }
    } else if (ring) { circle('rgba(247,242,231,.92)', hexToRgba(ink, .4), .3); }
    if (O.ink) nColor = O.ink;
    const needle = (ang, col, halo, len, dashed) => {
      const rad = ang * Math.PI / 180, dir = [Math.sin(rad), -Math.cos(rad)];
      const ex = cx + dir[0] * len, ey = cy + dir[1] * len;
      c.save(); c.lineCap = 'round';
      for (const pass of [{ color: halo, w: .72, dash: [] }, { color: col, w: .34, dash: dashed ? [1.05, .72] : [] }]) {
        c.strokeStyle = pass.color; c.fillStyle = pass.color; c.lineWidth = pass.w; c.setLineDash(pass.dash);
        c.beginPath(); c.moveTo(cx, cy); c.lineTo(ex, ey); c.stroke();
        const bx = ex - dir[0] * 1.1, by = ey - dir[1] * 1.1, px = -dir[1] * .68, py = dir[0] * .68;
        c.beginPath(); c.moveTo(ex, ey); c.lineTo(bx + px, by + py); c.lineTo(bx - px, by - py); c.closePath(); c.fill();
      }
      c.setLineDash([]); c.restore();
    };
    const len = variant === 'minimal' ? 3.9 : r - .85;
    if (showMag) needle(dec, '#ffd07a', 'rgba(8,16,22,.72)', len, true);
    if (showGrid) needle(conv, '#7fb8ff', 'rgba(8,16,22,.72)', len * .92, true);
    if (O.letter !== false) {
      c.font = nFont; c.textAlign = 'center'; c.textBaseline = 'top'; c.fillStyle = nColor;
      c.fillText(showTrue ? 'N' : 'Nм', cx, 1.35);
    }
    c.restore();
  }

  // ---------- Масштаб ----------
  const SCALE_BASE_W = 62;
  const SCALE_UNITS = {
    m: { label: 'м', suffix: 'м', meters: 1 },
    km: { label: 'км', suffix: 'км', meters: 1000 },
    ft: { label: 'фут', suffix: 'фут', meters: 0.3048 },
    mi: { label: 'мили', suffix: 'ми', meters: 1609.344 },
    nmi: { label: 'мор. мили', suffix: 'мор. ми', meters: 1852 }
  };
  const SCALE_UNIT_ORDER = ['m', 'km', 'ft', 'mi', 'nmi'];
  function haversineMeters(lon1, lat1, lon2, lat2) {
    const R = 6371008.8, p1 = lat1 * Math.PI / 180, p2 = lat2 * Math.PI / 180, dp = (lat2 - lat1) * Math.PI / 180, dl = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  function mapScaleDenominator(stateRef, F) {
    const sc = stateRef.scaleCfg || {};
    if (Number(sc.manualDenom) > 0) return { denom: Number(sc.manualDenom), manual: true };
    const center = pageToGeo(stateRef, F, F.x + F.w / 2, F.y + F.h / 2);
    const delta = Math.max(1, F.w * .12);
    const p1 = pageToGeo(stateRef, F, F.x + F.w / 2 - delta, F.y + F.h / 2);
    const p2 = pageToGeo(stateRef, F, F.x + F.w / 2 + delta, F.y + F.h / 2);
    let ground = haversineMeters(p1.lon, p1.lat, p2.lon, p2.lat);
    if (!Number.isFinite(ground) || ground < 1) {
      const q1 = pageToGeo(stateRef, F, F.x + F.w / 2, F.y + F.h / 2 - delta);
      const q2 = pageToGeo(stateRef, F, F.x + F.w / 2, F.y + F.h / 2 + delta);
      ground = haversineMeters(q1.lon, q1.lat, q2.lon, q2.lat);
    }
    const raw = Number.isFinite(ground) && ground > 0 ? ground / (delta * 2 / 1000) : fallback;
    const p = 10 ** Math.max(1, Math.floor(Math.log10(Math.max(1000, raw))) - 1);
    const nice = Math.max(1000, Math.round(raw / p) * p);
    return { denom: clamp(nice, 2000, 80000000), manual: false };
  }
  function formatDenom(d) { return String(Math.round(d)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function fmtGroundDistance(m) {
    if (m >= 1000) { const km = m / 1000; return `${Math.abs(km - Math.round(km)) < 1e-6 ? Math.round(km) : Math.round(km * 100) / 100} км`.replace('.', ','); }
    return `${Math.round(m * 10) / 10}`.replace('.', ',') + ' м';
  }
  function activeScaleUnits(stateRef) {
    const units = (stateRef.scaleCfg && Array.isArray(stateRef.scaleCfg.units)) ? stateRef.scaleCfg.units : ['km'];
    return SCALE_UNIT_ORDER.filter(u => units.includes(u));
  }
  function scaleHeightFor(stateRef) {
    const sc = stateRef.scaleCfg || {}, units = activeScaleUnits(stateRef);
    let h = 2.0;
    if (sc.numeric !== false) h += 5.5;
    if (sc.named) h += 4.3;
    if (sc.linear !== false) h += Math.max(1, units.length) * 6.4;
    if (sc.transverse) h += 14.2;
    return Math.max(11.5, h + 1.4);
  }
  function drawScale(c, box, st, stateRef) {
    if (!box) return;
    const O = objCfg('scale'), S = st.scale, sc = stateRef.scaleCfg || {};
    const k = box.w / SCALE_BASE_W, localW = SCALE_BASE_W, localH = box.h / k;
    const pageRadius = stateRef && stateRef.radii ? stateRef.radii.scale : S.radius;
    const localRadius = clamp(Number(pageRadius) || 0, 0, Math.min(box.w, box.h) / 2) / k;
    const ink = O.ink || S.text, accent = O.accentColor || S.on, off = S.off;
    const fill = O.fill === false ? null : S.bg, border = O.border === false ? null : S.border;
    const font = fontChoice(O.font, S.font), fs = clamp((Number(O.fontScale) || 100) / 100, .7, 1.6);
    const dims = pageDims(stateRef), F = getFrame(dims.w, dims.h, stateRef);
    const denomInfo = mapScaleDenominator(stateRef, F), denom = denomInfo.denom;
    const padX = 4.2, innerW = localW - padX * 2;
    c.save(); c.translate(box.x, box.y); c.scale(k, k);
    drawPanel(c, 0, 0, localW, localH, { fill, border, bw: S.bw, radius: localRadius });
    let y = 3.4;
    c.fillStyle = ink; c.textBaseline = 'top'; c.textAlign = 'left';
    if (sc.numeric !== false) {
      c.font = fontStr(700, 3.1 * fs, font); c.fillStyle = ink; c.textBaseline = 'top'; c.textAlign = 'left';
      c.fillText(`1 : ${formatDenom(denom)}`, padX, y);
      c.font = fontStr(400, 1.6 * fs, font); c.fillStyle = O.ink ? hexToRgba(O.ink, .74) : S.text;
      c.fillText(denomInfo.manual ? 'масштаб задан вручную' : 'масштаб по центру карты', padX, y + 3.3 * fs);
      y += 5.5;
    }
    if (sc.named) {
      c.font = fontStr(500, 2.45 * fs, font); c.fillStyle = ink; c.textBaseline = 'top'; c.textAlign = 'left';
      c.fillText(`в 1 см — ${fmtGroundDistance(denom / 100)}`, padX, y);
      y += 4.3;
    }
    const n = clamp(Math.round(Number(O.segments) || 3), 2, 8), style = O.barStyle || 'segmented';
    const units = activeScaleUnits(stateRef);
    if (sc.linear !== false && units.length) {
      for (const unitKey of units) {
        const U = SCALE_UNITS[unitKey] || SCALE_UNITS.km;
        const maxUnits = (innerW * denom / 1000) / U.meters;
        let pow = 10 ** Math.floor(Math.log10(Math.max(1e-6, maxUnits)));
        let pick = 1;
        for (const m of [5, 2, 1]) if (m * pow <= maxUnits + 1e-9) { pick = m; break; }
        if (pick * pow > maxUnits) pow /= 10;
        const niceUnits = pick * pow;
        const bw = clamp(niceUnits * U.meters * 1000 / denom, 10, innerW), bx = padX, by = y + 1.3, bh = 2.15;
        if (style === 'gradient') gradientBar(c, bx, by, bw, bh, [[0, accent], [1, off]], .25);
        else if (style === 'solid') { c.fillStyle = accent; c.fillRect(bx, by, bw, bh); }
        else {
          const seg = bw / n;
          for (let i = 0; i < n; i++) { c.fillStyle = i % 2 === 0 ? accent : off; c.fillRect(bx + i * seg, by, seg, bh); }
        }
        c.strokeStyle = border || hexToRgba(ink, .45); c.lineWidth = .22; c.strokeRect(bx, by, bw, bh);
        if (O.ticks !== false) {
          c.strokeStyle = O.ink ? hexToRgba(O.ink, .55) : S.text; c.lineWidth = .2; c.beginPath();
          for (let i = 0; i <= n; i++) { const x = bx + i * bw / n; c.moveTo(x, by + bh); c.lineTo(x, by + bh + .85); }
          c.stroke();
        }
        if (O.labels !== false) {
          c.font = fontStr(S.weight, 1.95 * fs, font); c.fillStyle = ink; c.textBaseline = 'top';
          for (let i = 0; i <= n; i++) {
            const x = bx + i * bw / n, unitsVal = niceUnits * i / n;
            let text = unitsVal >= 1000 ? String(Math.round(unitsVal)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : String(Math.round(unitsVal * 100) / 100).replace('.', ',');
            if (i === n) text += ` ${U.suffix}`;
            c.textAlign = i === 0 ? 'left' : i === n ? 'right' : 'center';
            c.fillText(text, x, by + bh + 1.25);
          }
        }
        y += 6.4;
      }
    }
    if (sc.transverse) {
      c.font = fontStr(500, 1.85 * fs, font); c.fillStyle = O.ink ? hexToRgba(O.ink, .8) : S.text; c.textAlign = 'left'; c.textBaseline = 'top';
      c.fillText('Поперечный масштаб', padX, y);
      const bx = padX, by = y + 2.7, bw = innerW, bh = 8.6, major = 5, blocks = major;
      const majorW = bw / blocks, minorW = majorW / 10;
      c.strokeStyle = border || hexToRgba(ink, .5); c.lineWidth = .22;
      c.strokeRect(bx, by, bw, bh);
      c.beginPath();
      for (let r = 0; r <= 10; r++) { const yy = by + bh - r * bh / 10; c.moveTo(bx, yy); c.lineTo(bx + majorW, yy); }
      for (let i = 0; i <= 10; i++) { const x = bx + i * minorW; c.moveTo(x, by); c.lineTo(x, by + bh); }
      for (let i = 0; i < 10; i++) { c.moveTo(bx + i * minorW, by + bh); c.lineTo(bx + (i + 1) * minorW, by); }
      for (let m = 1; m < blocks; m++) { const x = bx + majorW * m; c.moveTo(x, by); c.lineTo(x, by + bh); }
      c.stroke();
      c.fillStyle = accent; c.globalAlpha = .12; c.fillRect(bx, by, majorW, bh); c.globalAlpha = 1;
      c.font = fontStr(500, 1.65 * fs, font); c.fillStyle = ink; c.textBaseline = 'top'; c.textAlign = 'left';
      c.fillText('0,1', bx, by + bh + 1.0);
      c.textAlign = 'center'; c.fillText('0', bx + majorW, by + bh + 1.0);
      for (let m = 1; m < blocks; m++) c.fillText(String(m), bx + majorW * m, by + bh + 1.0);
      c.textAlign = 'right'; c.fillText(String(blocks - 1), bx + bw, by + bh + 1.0);
      y += 14.2;
    }
    c.restore();
  }

  // ---------- Водяной знак GeoLoom ----------
  function drawWatermark(c, box, st, stateRef) {
    if (!box) return;
    const O = objCfg('watermark'), k = box.w / 34, paper = stateRef.paper || st.paper;
    const radius = clamp(stateRef.radii && stateRef.radii.watermark != null ? stateRef.radii.watermark : 1.6, 0, Math.min(box.w, box.h) / 2);
    const bg = O.fill === false ? null : hexToRgba(paper, .86);
    const border = O.border === false ? null : (st.dark ? hexToRgba(st.ink, .26) : hexToRgba(st.ink, .14));
    const ink = O.ink || st.ink;
    c.save();
    drawPanel(c, box.x, box.y, box.w, box.h, { fill: bg, border, bw: .18, radius });
    c.translate(box.x, box.y); c.scale(k, k);
    const ls = clamp((Number(O.logoScale) || 100) / 100, .7, 1.4), s = 5.8 * ls, lx = 1.4, ly = (8.4 - s) / 2;
    if (logoImg && logoImg.complete && logoImg.naturalWidth) {
      c.save(); roundRectPath(c, lx, ly, s, s, Math.min(1.28, s * .22)); c.clip();
      c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(logoImg, lx, ly, s, s); c.restore();
    } else {
      drawPanel(c, lx, ly, s, s, { fill: '#0d1a13', border: hexToRgba(ink, .4), bw: .18, radius: 1.28 });
      c.fillStyle = '#e8efe6'; c.font = fontStr(700, Math.min(3.4, s * .6), SANS); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('G', lx + s / 2, ly + s / 2 + .15);
    }
    const wx = lx + s + .95;
    c.font = fontStr(600, 4.05, SANS); c.fillStyle = ink; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(fitText(c, 'GeoLoom', 34 - wx - .8), wx, 4.28);
    c.restore();
  }

  // ---------- Атрибуция: только текст внизу карты, без подложки ----------
  const lumCanvas = document.createElement('canvas'); lumCanvas.width = 24; lumCanvas.height = 8;
  const lumCtx = lumCanvas.getContext('2d', { willReadFrequently: true });
  // Оценка фона под атрибуцией по самому снимку: без чтения пикселей основного canvas.
  function autoAttributionWhite(stateRef, mapRect, W, H) {
    const src = localSourceFor(stateRef.demoLayer);
    if (!src) return null;
    try {
      const x0 = mapRect.x + 3.4, x1 = Math.min(mapRect.x + mapRect.w - 3.4, x0 + Math.min(mapRect.w - 6.8, 130));
      const y0 = mapRect.y + mapRect.h - 4.5, y1 = mapRect.y + mapRect.h - 1.9;
      const rgb = [0, 0, 0, 0]; let sum = 0, n = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 14; i++) {
        const g = pageToGeo(stateRef, getFrame(W, H, stateRef), x0 + (x1 - x0) * i / 13, y0 + (y1 - y0) * j / 3);
        const fx = (g.lon - DEMO_GEO.west) / (DEMO_GEO.east - DEMO_GEO.west) * src.w;
        const fy = (DEMO_GEO.north - g.lat) / (DEMO_GEO.north - DEMO_GEO.south) * src.h;
        if (fx < 0 || fy < 0 || fx >= src.w || fy >= src.h) continue;
        sampleRGBA(src, fx, fy, rgb);
        if (rgb[3] < 10) continue;
        sum += (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255; n++;
      }
      return n > 0 ? sum / n > .56 : null;
    } catch { return null; }
  }
  function drawAttribution(c, mapRect, st, stateRef, W, H) {
    const text = (DEMO[stateRef.demoLayer] || DEMO.satellite).attrib;
    const fs = 1.85;
    const x = mapRect.x + 3.2, y = mapRect.y + mapRect.h - 2.35;
    c.save(); c.font = fontStr(500, fs, SANS); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    const label = fitText(c, text, mapRect.w - 6.4);
    const lightBg = autoAttributionWhite(stateRef, mapRect, W, H);
    const useWhite = lightBg == null ? (st.dark || stateRef.demoLayer === 'satellite' || stateRef.demoLayer === 'emodnet') : !lightBg;
    c.lineJoin = 'round'; c.lineWidth = Math.max(.32, fs * .24);
    c.strokeStyle = useWhite ? 'rgba(0,0,0,.42)' : 'rgba(255,255,255,.38)';
    c.strokeText(label, x, y);
    c.fillStyle = useWhite ? '#ffffff' : '#12191d';
    c.fillText(label, x, y);
    c.restore();
  }

  // ---------- Сетка привязки ----------
  function drawSnapGrid(c, W, H) {
    c.save(); c.fillStyle = 'rgba(112,168,255,.58)';
    for (let y = 0; y <= H + .01; y += 5) for (let x = 0; x <= W + .01; x += 5) { c.beginPath(); c.arc(x, y, .23, 0, Math.PI * 2); c.fill(); }
    c.restore();
  }

  function withObjTransform(c, box, key, fn) { fn(); }
  // ---------- Полная отрисовка страницы ----------
  function drawPage(c, W, H, stateRef, opts = {}) {
    const st = STYLES[stateRef.style] || STYLES.atlas;
    const paper = stateRef.paper || st.paper;
    const F = getFrame(W, H, stateRef);
    const mapRect = F;
    renderDeclination = mapCenterDeclination(stateRef, F);
    const projRaw = stateRef.projection || { id: 'mercator', params: {} }, projId = Proj.PROJECTIONS[projRaw.id] ? projRaw.id : 'mercator', projP = Proj.normalizeParams(projId, projRaw.params || {});
    const centerGeo = pageToGeo(stateRef, F, F.x + F.w / 2, F.y + F.h / 2);
    renderConvergence = Proj.convergence(projId, centerGeo.lon, centerGeo.lat, projP);
    c.save();
    c.fillStyle = paper; c.fillRect(0, 0, W, H);
    drawPaperDecor(c, W, H, st, paper);
    drawMap(c, W, H, st, stateRef);
    if (stateRef.show.frame) { drawFrame(c, st, F, W, H); drawCoordinateFrame(c, st, F, W, H, stateRef); }
    if (!opts.mini && hasCrop(stateRef.crop) && stateRef.tool !== 'knife') {
      c.save(); c.strokeStyle = hexToRgba(st.ink, .3); c.lineWidth = .28; c.strokeRect(mapRect.x, mapRect.y, mapRect.w, mapRect.h); c.restore();
    }
    if (!opts.mini && stateRef.show.grid) drawSnapGrid(c, W, H);

    const model = getLegendModel(stateRef);
    const legendPlan = buildLegendPlan(st, model, stateRef.legendTitle !== false, stateRef);
    const baseLegendW = clamp(W * .23, 44, 62), baseLegendH = legendPlan.H * (baseLegendW / LEGEND_BASE_W);
    const ls = stateRef.scales.legend || 1, ns = stateRef.scales.north || 1, ss = stateRef.scales.scale || 1, ts = stateRef.scales.title || 1, ws = stateRef.scales.watermark || 1;
    const legendBox = placeBox('legend', baseLegendW * ls, baseLegendH * ls, F, W, H, st, stateRef);
    const nsDim = northBoxBase(stateRef);
    const northBox = placeBox('north', nsDim.w * ns, nsDim.h * ns, F, W, H, st, stateRef);
    const scaleBox = placeBox('scale', SCALE_BASE_W * ss, scaleHeightFor(stateRef) * ss, F, W, H, st, stateRef);
    const titleMaxW = Math.min(st.title.maxW, Math.max(60, F.w - 12));
    const titleInfo = measureTitle(c, st, stateRef, titleMaxW);
    let titleBox = null;
    if (titleInfo) titleBox = placeBox('title', titleInfo.cardW * ts, titleInfo.cardH * ts, F, W, H, st, stateRef);
    const wmBase = { w: 34, h: 8.4 };
    let wmBox = defaultWatermarkBox(wmBase.w * ws, wmBase.h * ws, W, H, F, stateRef.margins);
    const wmPos = stateRef.positions && stateRef.positions.watermark;
    if (wmPos) {
      const w = wmBase.w * ws, h = wmBase.h * ws;
      wmBox = { x: clampAxis(wmPos.x * W, w, W), y: clampAxis(wmPos.y * H, h, H), w, h };
    }
    const objects = {
      title: stateRef.show.title !== false ? titleBox : null,
      legend: stateRef.show.legend ? legendBox : null,
      north: stateRef.show.north ? northBox : null,
      scale: stateRef.show.scale ? scaleBox : null,
      watermark: wmBox
    };
    const lay = {
      st, paper, F, mapRect, cropRect: cropRectOf(F, stateRef.crop), legendPlan, titleInfo, objects,
      base: {
        title: titleInfo ? { w: titleInfo.cardW, h: titleInfo.cardH } : null,
        legend: { w: baseLegendW, h: baseLegendH }, north: { w: nsDim.w, h: nsDim.h },
        scale: { w: SCALE_BASE_W, h: scaleHeightFor(stateRef) }, watermark: { w: wmBase.w, h: wmBase.h }
      }
    };
    lay.title = objects.title; lay.legend = objects.legend; lay.north = objects.north; lay.scale = objects.scale; lay.watermark = objects.watermark;
    const zOrder = Array.isArray(stateRef.zOrder) && stateRef.zOrder.length ? stateRef.zOrder : defaultZOrder();
    for (const key of zOrder) {
      const box = objects[key]; if (!box) continue;
      withObjTransform(c, box, key, () => {
        if (key === 'legend') drawLegend(c, box, legendPlan, st, stateRef);
        else if (key === 'scale') drawScale(c, box, st, stateRef);
        else if (key === 'north') drawNorth(c, box, st, stateRef);
        else if (key === 'title') drawTitle(c, box, titleInfo, st, stateRef);
        else if (key === 'watermark') drawWatermark(c, box, st, stateRef);
      });
    }
    if (!opts.mini) drawAttribution(c, mapRect, st, stateRef, W, H);
    c.restore();
    return lay;
  }

  const OBJ_NAMES = { title: 'название', legend: 'легенда', north: 'север', scale: 'масштаб', watermark: 'логотип' };
  function objAngle(key) { return (Number(objCfg(key).rotate) || 0) * Math.PI / 180; }
  function withRotated(c, box, angle, fn) {
    if (!angle) { fn(); return; }
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    c.save(); c.translate(cx, cy); c.rotate(angle); c.translate(-cx, -cy); fn(); c.restore();
  }
  function drawSelection(c, box, key, angle = 0) {
    c.save();
    c.strokeStyle = '#7fb8ff'; c.lineWidth = .32; c.setLineDash([1.6, 1.2]);
    withRotated(c, box, angle, () => {
      roundRectPath(c, box.x - 1.0, box.y - 1.0, box.w + 2.0, box.h + 2.0, 2.0); c.stroke();
    });
    c.setLineDash([]);
    const tag = OBJ_NAMES[key] || key, f = fontStr(600, 2.25, SANS);
    c.font = f; const tw = c.measureText(tag).width + 2.4, th = 4.2;
    const tx = clamp(box.x - 1.0, 1.2, Math.max(1.2, (view ? view.w : 297) - tw - 1.2));
    let ty = box.y - th - 2.2; if (ty < 1.2) ty = box.y + 1.6;
    c.fillStyle = 'rgba(22,40,61,.94)'; roundRectPath(c, tx, ty, tw, th, 1.3); c.fill();
    c.strokeStyle = hexToRgba('#7fb8ff', .55); c.lineWidth = .22; c.stroke();
    c.fillStyle = '#eaf4ff'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(tag, tx + 1.2, ty + th / 2 + .1);
    c.restore();
  }
  function handleCenter(box, angle = 0) {
    const px = box.x + box.w, py = box.y;
    if (!angle) return { x: px, y: py };
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2, dx = px - cx, dy = py - cy;
    return { x: cx + dx * Math.cos(angle) - dy * Math.sin(angle), y: cy + dx * Math.sin(angle) + dy * Math.cos(angle) };
  }
  function drawResizeHandle(c, box, active = true, angle = 0) {
    const hc = handleCenter(box, angle), r = 3.0;
    c.save();
    if (angle) { const cx = box.x + box.w / 2, cy = box.y + box.h / 2; c.translate(cx, cy); c.rotate(angle); c.translate(-cx, -cy); }
    c.beginPath(); c.arc(hc.x, hc.y, r, 0, Math.PI * 2); c.fillStyle = active ? '#7fb8ff' : 'rgba(127,184,255,.85)'; c.fill();
    c.strokeStyle = 'rgba(10,22,35,.8)'; c.lineWidth = .34; c.stroke();
    c.strokeStyle = '#11243a'; c.lineWidth = .38; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(hc.x - 1.25, hc.y + 1.25); c.lineTo(hc.x + 1.25, hc.y - 1.25); c.stroke();
    c.beginPath(); c.moveTo(hc.x + .1, hc.y - 1.25); c.lineTo(hc.x + 1.25, hc.y - 1.25); c.lineTo(hc.x + 1.25, hc.y - .1); c.stroke();
    c.beginPath(); c.moveTo(hc.x - .1, hc.y + 1.25); c.lineTo(hc.x - 1.25, hc.y + 1.25); c.lineTo(hc.x - 1.25, hc.y + .1); c.stroke();
    c.restore();
  }
  function drawKnifeOverlay(c, lay, stateRef) {
    const F = lay.F, r = lay.mapRect;
    c.save();
    const hatch = (x, y, w, h) => {
      if (w <= .05 || h <= .05) return;
      c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
      c.fillStyle = 'rgba(10,22,28,.2)'; c.fillRect(x, y, w, h);
      c.strokeStyle = 'rgba(127,184,255,.38)'; c.lineWidth = .26;
      for (let k = -h; k < w + h; k += 4) { c.beginPath(); c.moveTo(x + k, y + h); c.lineTo(x + k + h, y); c.stroke(); }
      c.restore();
    };
    hatch(F.x, F.y, F.w, r.y - F.y); hatch(F.x, r.y + r.h, F.w, F.y + F.h - (r.y + r.h));
    hatch(F.x, r.y, r.x - F.x, r.h); hatch(r.x + r.w, r.y, F.x + F.w - (r.x + r.w), r.h);
    c.strokeStyle = '#7fb8ff'; c.lineWidth = .4; c.setLineDash([2.2, 1.4]); c.strokeRect(r.x, r.y, r.w, r.h); c.setLineDash([]);
    const pill = (cx, cy, vertical) => {
      const w = vertical ? 4.4 : 16, h = vertical ? 16 : 4.4;
      roundRectPath(c, cx - w / 2, cy - h / 2, w, h, 1.6); c.fillStyle = '#203a58'; c.fill();
      c.strokeStyle = '#7fb8ff'; c.lineWidth = .3; c.stroke();
      c.strokeStyle = '#e8f2ff'; c.lineWidth = .28; c.lineCap = 'round'; c.beginPath();
      if (vertical) { for (let i = -1; i <= 1; i++) { c.moveTo(cx - 1.15, cy + i); c.lineTo(cx + 1.15, cy + i); } }
      else { for (let i = -1; i <= 1; i++) { c.moveTo(cx + i, cy - 1.15); c.lineTo(cx + i, cy + 1.15); } }
      c.stroke();
    };
    pill(r.x, r.y + r.h / 2, true); pill(r.x + r.w, r.y + r.h / 2, true);
    pill(r.x + r.w / 2, r.y, false); pill(r.x + r.w / 2, r.y + r.h, false);
    c.restore();
  }
  function drawGuides(c, g, W, H) {
    if (!g) return;
    c.save(); c.strokeStyle = 'rgba(127,184,255,.95)'; c.lineWidth = .28; c.setLineDash([1.7, 1.1]);
    for (const x of g.v || []) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
    for (const y of g.h || []) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    c.restore();
  }

  // ---------------------------------------------------------------------------
  // Миниатюры стилей
  // ---------------------------------------------------------------------------
  function drawThumb(canvasEl, st, stateRef) {
    const TW = 140, TH = 99, dpr = 2;
    canvasEl.width = TW * dpr; canvasEl.height = TH * dpr;
    const c = canvasEl.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const paper = st.paper;
    c.fillStyle = paper; c.fillRect(0, 0, TW, TH);
    drawPaperDecor(c, TW, TH, st, paper);
    const F = { x: 8.5, y: 8.5, w: TW - 17, h: TH - 17 };
    c.save(); roundRectPath(c, F.x, F.y, F.w, F.h, st.mapRadius * .55); c.clip();
    c.fillStyle = '#10252c'; c.fillRect(F.x, F.y, F.w, F.h);
    const img = images[stateRef.demoLayer];
    if (img && img.complete && img.naturalWidth) {
      const base = Math.max(F.w / img.naturalWidth, F.h / img.naturalHeight), dw = img.naturalWidth * base, dh = img.naturalHeight * base;
      const filter = mapFilterFor(st, stateRef);
      if (filter !== 'none') c.filter = filter;
      c.drawImage(img, F.x + (F.w - dw) / 2, F.y + (F.h - dh) / 2, dw, dh); c.filter = 'none';
    }
    const overlay = mapOverlayFor(st, stateRef);
    if (overlay) { c.fillStyle = overlay; c.fillRect(F.x, F.y, F.w, F.h); }
    if (stateRef.show.coordGrid !== false && st.gridAlpha > 0) {
      c.strokeStyle = st.gridColor; c.lineWidth = .22;
      for (let i = 1; i < 4; i++) { const x = F.x + F.w * i / 4; c.beginPath(); c.moveTo(x, F.y); c.lineTo(x, F.y + F.h); c.stroke(); }
      for (let j = 1; j < 3; j++) { const y = F.y + F.h * j / 3; c.beginPath(); c.moveTo(F.x, y); c.lineTo(F.x + F.w, y); c.stroke(); }
    }
    const tint = clamp((stateRef.mapTint || 0) / 100, 0, 1);
    if (tint > .01 && (st.frameKind === 'engraving' || st.frameKind === 'dark')) {
      const vg = c.createRadialGradient(F.x + F.w * .5, F.y + F.h * .45, 28, F.x + F.w * .5, F.y + F.h * .5, 85);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, st.frameKind === 'engraving' ? `rgba(72,51,34,${(.3 * tint).toFixed(3)})` : `rgba(0,0,0,${(.4 * tint).toFixed(3)})`);
      c.fillStyle = vg; c.fillRect(F.x, F.y, F.w, F.h);
    }
    c.restore();
    drawFrame(c, st, F, TW, TH);
    const k = TW / 297;

    // Миниатюрный заголовок: те же формы карточки и акцента, без текста.
    if (stateRef.title || stateRef.subtitle || stateRef.author) {
      const tc = st.title, tw = Math.min(56, Math.max(31, tc.minW * k * .86)), th = tc.layout === 'table' ? 15.5 : 14;
      const tb = placeDefault(st.pos.title, tw, th, F, TW, TH);
      const rr = Math.min(tc.radius || 0, 2.4);
      drawPanel(c, tb.x, tb.y, tw, th, { fill: tc.bg, border: tc.border, bw: Math.min(.9, tc.bw * .9), radius: rr });
      c.save(); roundRectPath(c, tb.x, tb.y, tw, th, rr); c.clip();
      if (tc.accent === 'double') { c.strokeStyle = tc.accentColor || tc.border; c.lineWidth = .35; c.strokeRect(tb.x + 2.1, tb.y + 2.1, tw - 4.2, th - 4.2); }
      else if (tc.accent === 'bar') { c.fillStyle = tc.accentColor || st.accent; c.fillRect(tb.x + 2.2, tb.y + 2.4, Math.max(1.5, tc.accentW * 1.1), th - 4.8); }
      else if (tc.accent === 'top') { c.fillStyle = tc.accentColor || st.accent; c.fillRect(tb.x + 2.5, tb.y + 2.2, tw - 5, Math.max(1, tc.accentW * 1.2)); }
      else if (tc.accent === 'banner') { c.fillStyle = tc.accentColor || st.ink; c.fillRect(tb.x + 2.4, tb.y + 2.0, tw - 4.8, 1.5); c.fillRect(tb.x + 2.4, tb.y + th - 3.5, tw - 4.8, 1.5); c.fillStyle = st.accent; c.fillRect(tb.x + 2.4, tb.y + 3.8, tw - 4.8, .5); }
      const center = tc.layout === 'center';
      const titleX = center ? tb.x + tw / 2 : tb.x + 7.5, subX = titleX;
      const titleW = Math.min(tw - (center ? 14 : 12), Math.max(18, tw * .56));
      c.fillStyle = st.ink;
      if (center) c.fillRect(titleX - titleW / 2, tb.y + 4.3, titleW, 2.35);
      else c.fillRect(titleX, tb.y + 4.0, titleW, 2.35);
      if (tc.accent === 'double') { c.fillStyle = tc.accentColor || st.accent; c.fillRect(titleX - (center ? titleW * .5 : 0), tb.y + 7.45, titleW, .35); }
      c.fillStyle = hexToRgba(st.ink, .62);
      if (center) c.fillRect(titleX - titleW * .33, tb.y + 9.1, titleW * .66, 1.05);
      else c.fillRect(titleX, tb.y + 7.9, titleW * .68, 1.05);
      if (tc.layout === 'table') { c.strokeStyle = hexToRgba(st.ink, .5); c.lineWidth = .35; c.beginPath(); c.moveTo(tb.x + 4.6, tb.y + th - 3.9); c.lineTo(tb.x + tw - 4.6, tb.y + th - 3.9); c.stroke(); }
      c.fillStyle = hexToRgba(st.ink, .42);
      const metaW = titleW * .45, metaY = tb.y + th - 2.9;
      if (center) c.fillRect(titleX - metaW / 2, metaY, metaW, .8); else c.fillRect(titleX, metaY, metaW, .8);
      c.restore();
    }

    // Миниатюрная легенда: карточка, акцент и образцы текущего демо-слоя.
    const model = getLegendModel(stateRef);
    const lw = 27, lh = model.sections.some(s => s.kind === 'scale') && model.sections.length > 1 ? 19 : (model.sections.length >= 4 ? 19 : 14.5);
    const lb = placeDefault(st.pos.legend, lw, lh, F, TW, TH);
    const lc = st.legend, lr = Math.min(Math.max(0, lc.radius), 2.4);
    drawPanel(c, lb.x, lb.y, lw, lh, { fill: lc.bg, border: lc.border, bw: Math.min(.9, lc.bw * .95), radius: lr });
    c.save(); roundRectPath(c, lb.x, lb.y, lw, lh, lr); c.clip();
    if (lc.accent === 'top') { c.fillStyle = lc.accentColor || st.accent; c.fillRect(lb.x + 1.8, lb.y + 1.7, lw - 3.6, 1.25); }
    else if (lc.accent === 'bar') { c.fillStyle = lc.accentColor || st.accent; c.fillRect(lb.x + 1.7, lb.y + 2.2, 2.2, lh - 4.4); }
    else if (lc.accent === 'double') { c.strokeStyle = lc.accentColor || lc.border; c.lineWidth = .35; c.strokeRect(lb.x + 2.0, lb.y + 2.0, lw - 4, lh - 4); }
    c.fillStyle = st.ink; c.fillRect(lb.x + 5.4, lb.y + 4.1, Math.min(11, lw * .42), 1.55);
    let ly = lb.y + 7.4;
    for (const sec of model.sections.slice(0, 3)) {
      if (ly > lb.y + lh - 4.3) break;
      if (sec.kind === 'row') { gradientBar(c, lb.x + 5.4, ly, 4.2, 2.8, sec.stops || [[0, sec.color], [1, sec.color]], .45); c.fillStyle = hexToRgba(st.ink, .55); c.fillRect(lb.x + 11.0, ly + .9, 10.5, .9); ly += 4.4; }
      else if (sec.kind === 'symbol') { c.fillStyle = sec.color; if (sec.shape === 'fill') roundRectPath(c, lb.x + 5.6, ly + .2, 5.2, 2.7, .45); else roundRectPath(c, lb.x + 5.6, ly + 1.1, 5.2, Math.max(1, (sec.width || 1.5) * .8), .4); c.fill(); c.fillStyle = hexToRgba(st.ink, .55); c.fillRect(lb.x + 12.2, ly + 1.0, 9.4, .9); ly += 3.6; }
      else if (sec.kind === 'scale') { c.fillStyle = hexToRgba(st.ink, .55); c.fillRect(lb.x + 5.4, ly, 9.2, .85); ly += 2.0; const bh = 2.6; gradientBar(c, lb.x + 5.4, ly, lw - 10.8, bh, sec.stops, .55); c.strokeStyle = hexToRgba(st.ink, .28); c.lineWidth = .25; roundRectPath(c, lb.x + 5.4, ly, lw - 10.8, bh, .55); c.stroke(); c.strokeStyle = hexToRgba(st.ink, .42); c.lineWidth = .3; for (let t = 0; t < 4; t++) { const tx = lb.x + 5.4 + t * (lw - 10.8) / 3; c.beginPath(); c.moveTo(tx, ly + bh + 1.0); c.lineTo(tx, ly + bh + 2.1); c.stroke(); } ly += 4.2; }
    }
    c.restore();

    // Миниатюрная роза/стрелка севера.
    const nb = placeDefault(st.pos.north, 13, 15, F, TW, TH);
    const ncx = nb.x + nb.w / 2, ncy = nb.y + 9.1, nr = 4.25;
    const nf = st.frameKind === 'poster' ? st.accent : st.frameKind === 'dark' ? 'rgba(31,38,43,.94)' : st.frameKind === 'atlas' || st.frameKind === 'engraving' || st.frameKind === 'military' ? st.paper : 'rgba(255,255,255,.9)';
    const ns = st.frameKind === 'poster' ? st.ink : ['atlas', 'military', 'engraving', 'engineering', 'dark'].includes(st.frameKind) ? st.ink : st.accent;
    c.beginPath(); c.arc(ncx, ncy, nr, 0, Math.PI * 2); c.fillStyle = nf; c.fill(); c.strokeStyle = ns; c.lineWidth = .65; c.stroke();
    if (['atlas', 'marine', 'engraving'].includes(st.frameKind)) {
      const n2 = st.accent2 || st.accent;
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, len = i % 2 === 0 ? 3.2 : 2.2; const tx = ncx + Math.sin(a) * len, ty = ncy - Math.cos(a) * len; const px = ncx + Math.sin(a + .38) * 1.2, py = ncy - Math.cos(a + .38) * 1.2; c.beginPath(); c.moveTo(ncx, ncy); c.lineTo(tx, ty); c.lineTo(px, py); c.closePath(); c.fillStyle = i % 2 === 0 ? (st.dark ? st.accent : st.ink) : (st.dark ? st.ink : n2); c.fill(); }
    } else {
      const al = st.frameKind === 'poster' ? '#fff8ec' : st.frameKind === 'dark' ? st.accent : st.ink;
      const ar = st.frameKind === 'poster' ? st.ink : st.frameKind === 'dark' ? st.ink : st.accent;
      c.beginPath(); c.moveTo(ncx, ncy - 3.1); c.lineTo(ncx - 1.2, ncy + 1.5); c.lineTo(ncx, ncy + .3); c.closePath(); c.fillStyle = al; c.fill();
      c.beginPath(); c.moveTo(ncx, ncy - 3.1); c.lineTo(ncx + 1.2, ncy + 1.5); c.lineTo(ncx, ncy + .3); c.closePath(); c.fillStyle = ar; c.fill();
    }
    c.font = fontStr(700, 4.2, st.frameKind === 'atlas' || st.frameKind === 'marine' || st.frameKind === 'engraving' ? SERIF : SANS); c.textAlign = 'center'; c.textBaseline = 'top';
    c.fillStyle = st.frameKind === 'poster' ? st.ink : st.frameKind === 'dark' ? st.ink : ['marine', 'science', 'swiss'].includes(st.frameKind) ? st.accent : st.ink;
    c.fillText('N', ncx, nb.y + .4);

    // Миниатюрная масштабная линейка.
    const sb = placeDefault(st.pos.scale, 26, 6.8, F, TW, TH), S = st.scale;
    drawPanel(c, sb.x, sb.y, sb.w, sb.h, { fill: S.bg, border: S.border, bw: Math.min(.7, S.bw * 1.1), radius: Math.min(1.2, S.radius) });
    const sx = sb.x + 2.9, sy = sb.y + 2.1, sw = sb.w - 5.8, sh = 2.0, seg = sw / 3;
    for (let i = 0; i < 3; i++) { c.fillStyle = i % 2 === 0 ? S.on : S.off; c.fillRect(sx + i * seg, sy, seg, sh); }
    c.strokeStyle = hexToRgba(S.text, .5); c.lineWidth = .3; c.strokeRect(sx, sy, sw, sh);
    c.fillStyle = hexToRgba(S.text, .65); for (let i = 0; i < 4; i++) c.fillRect(sx + i * seg - .35, sy + sh + .8, .7, 1.0);

    // Миниатюрная атрибуция — строка без подложки; миниатюрный логотип GeoLoom в поле справа.
    c.fillStyle = (st.dark || stateRef.demoLayer === 'satellite' || stateRef.demoLayer === 'emodnet') ? 'rgba(255,255,255,.82)' : 'rgba(18,25,29,.82)';
    c.fillRect(F.x + 2.0, F.y + F.h - 3.6, 24, .75);
    const ww = 23, wh = 5.8, wx = F.x + F.w - ww, wy = Math.min(TH - wh - .3, F.y + F.h + 1.0);
    drawPanel(c, wx, wy, ww, wh, { fill: hexToRgba(paper, .88), border: hexToRgba(st.ink, .16), bw: .22, radius: 1.2 });
    if (logoImg && logoImg.complete && logoImg.naturalWidth) { c.save(); roundRectPath(c, wx + 1.1, wy + 1.0, 3.8, 3.8, .85); c.clip(); c.drawImage(logoImg, wx + 1.1, wy + 1.0, 3.8, 3.8); c.restore(); }
    else { c.fillStyle = st.ink; c.fillRect(wx + 1.2, wy + 1.1, 3.6, 3.6); }
    c.fillStyle = st.ink; c.fillRect(wx + 5.9, wy + 2.1, 11.5, 2.1);
  }

  function renderThumbs() {
    $$('.style-tile', styleGrid).forEach(btn => {
      const cv = $('canvas', btn);
      if (cv) drawThumb(cv, STYLES[btn.dataset.style], state);
    });
  }

  // ---------------------------------------------------------------------------
  // Основной предпросмотр и выбор объектов
  // ---------------------------------------------------------------------------
  function drawResizeHud(c, box, scale) {
    const txt = `${Math.round(scale * 100)}%`;
    const maxW = view ? view.w : 297, maxH = view ? view.h : 210;
    c.save(); c.font = fontStr(600, 2.45, SANS);
    const w = c.measureText(txt).width + 3.2, h = 5.0;
    const x = clamp(box.x + box.w - w, 1.2, Math.max(1.2, maxW - w - 1.2));
    let y = box.y + box.h + 2.0; if (y > maxH - h - 1.2) y = Math.max(1.2, box.y - h - 2.0);
    roundRectPath(c, x, y, w, h, 1.4); c.fillStyle = 'rgba(22,40,61,.95)'; c.fill();
    c.strokeStyle = 'rgba(127,184,255,.65)'; c.lineWidth = .25; c.stroke();
    c.fillStyle = '#eaf4ff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, x + w / 2, y + h / 2 + .1);
    c.restore();
  }
  function stageBaseSize(W, H) {
    const dims = pageDims(), aspect = dims.w / dims.h;
    const availW = Math.max(80, W - 20), availH = Math.max(80, H - 20);
    let w = availW, h = w / aspect;
    if (h > availH) { h = availH; w = h * aspect; }
    return { w, h };
  }
  function clampStageCenter() {
    const W = stage.clientWidth, H = stage.clientHeight; if (W < 80 || H < 80) return;
    const base = stageBaseSize(W, H), s = state.stage, cw = base.w * s.zoom, ch = base.h * s.zoom;
    if (cw <= W + .01) s.cx = .5; else { const m = W / (2 * cw); s.cx = clamp(s.cx, m, 1 - m); }
    if (ch <= H + .01) s.cy = .5; else { const m = H / (2 * ch); s.cy = clamp(s.cy, m, 1 - m); }
  }
  function positionPreviewCanvas() {
    const W = stage.clientWidth, H = stage.clientHeight; if (W < 80 || H < 80) return;
    const base = stageBaseSize(W, H), s = state.stage, cw = base.w * s.zoom, ch = base.h * s.zoom;
    canvas.style.left = `${(W / 2 - s.cx * cw).toFixed(2)}px`;
    canvas.style.top = `${(H / 2 - s.cy * ch).toFixed(2)}px`;
  }
  function zoomStageAt(clientX, clientY, factor) {
    if (!state.stage) state.stage = { zoom: 1, cx: .5, cy: .5 };
    const cur = state.stage.zoom, next = clamp(Math.round(cur * factor * 20) / 20, 1, 3);
    if (Math.abs(next - cur) < .001) return false;
    const sr = stage.getBoundingClientRect(), cr = canvas.getBoundingClientRect();
    if (cr.width < 20 || cr.height < 20) return false;
    const W = stage.clientWidth, H = stage.clientHeight;
    const lx = clientX - (sr.left + stage.clientLeft), ly = clientY - (sr.top + stage.clientTop);
    const fx = clamp((clientX - cr.left) / cr.width, 0, 1), fy = clamp((clientY - cr.top) / cr.height, 0, 1);
    const baseW = cr.width / cur, baseH = cr.height / cur, nw = baseW * next, nh = baseH * next;
    state.stage.zoom = next;
    state.stage.cx = (W / 2 - (lx - fx * nw)) / nw;
    state.stage.cy = (H / 2 - (ly - fy * nh)) / nh;
    clampStageCenter(); render(); return true;
  }
  function zoomStageStep(dir) {
    const sr = stage.getBoundingClientRect();
    zoomStageAt(sr.left + sr.width / 2, sr.top + sr.height / 2, dir > 0 ? 1.25 : .8);
  }
  function render() {
    if (!dialog || dialog.hidden) return;
    const W = stage.clientWidth, H = stage.clientHeight;
    if (W < 80 || H < 80) return;
    const dims = pageDims(), base = stageBaseSize(W, H);
    if (!state.stage) state.stage = { zoom: 1, cx: .5, cy: .5 };
    clampStageCenter();
    const zoom = state.stage.zoom, cssW = base.w * zoom, cssH = base.h * zoom;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.style.width = `${cssW.toFixed(2)}px`; canvas.style.height = `${cssH.toFixed(2)}px`;
    positionPreviewCanvas();
    const bw = Math.max(1, Math.round(cssW * dpr)), bh = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, bw, bh);
    ctx.setTransform(bw / dims.w, 0, 0, bh / dims.h, 0, 0);
    const lay = drawPage(ctx, dims.w, dims.h, state);
    layout = lay; view = dims;
    if (state.tool === 'knife') drawKnifeOverlay(ctx, lay, state);
    const keys = [];
    if (selected && lay[selected]) keys.push(selected);
    if (hoverKey && lay[hoverKey] && hoverKey !== selected) keys.push(hoverKey);
    for (const key of keys) {
      const b = lay[key]; if (!b) continue;
      const angle = objAngle(key);
      if (key === selected) drawSelection(ctx, b, key, angle);
      drawResizeHandle(ctx, b, key === selected, angle);
    }
    if (dragging && dragging.type === 'resize' && lay[dragging.key]) drawResizeHud(ctx, lay[dragging.key], state.scales[dragging.key] || 1);
    if (guides) drawGuides(ctx, guides, dims.w, dims.h);
    resetLayoutBtn.hidden = Object.keys(state.positions).length === 0;
    resetCropBtn.hidden = !hasCrop(state.crop);
    syncUnderHint();
    syncZoomButtons();
    updateMeta(); syncMapSummary();
    queueTilesForView();
  }
  function scheduleRender() {
    if (renderRaf) return;
    renderRaf = requestAnimationFrame(() => { renderRaf = 0; render(); });
  }
  function updateMeta() {
    const p = pxDims();
    headMeta.textContent = `${state.format} · ${ORIENT_LABEL[state.orientation]} · ${state.dpi} dpi · ${p.w} × ${p.h} px`;
  }
  function toMm(evt) {
    const r = canvas.getBoundingClientRect(), dims = pageDims();
    return { x: (evt.clientX - r.left) / r.width * dims.w, y: (evt.clientY - r.top) / r.height * dims.h };
  }
  function inside(p, F) { return !!F && p.x >= F.x && p.x <= F.x + F.w && p.y >= F.y && p.y <= F.y + F.h; }
  function hitOrder() {
    const z = Array.isArray(state.zOrder) && state.zOrder.length ? state.zOrder : defaultZOrder();
    return [...z].reverse();
  }
  function inRotatedBox(p, b, tol = 0, angle = 0) {
    if (!b) return false;
    if (!angle) return p.x >= b.x - tol && p.x <= b.x + b.w + tol && p.y >= b.y - tol && p.y <= b.y + b.h + tol;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = p.x - cx, dy = p.y - cy;
    const lx = dx * Math.cos(-angle) - dy * Math.sin(-angle) + cx, ly = dx * Math.sin(-angle) + dy * Math.cos(-angle) + cy;
    return lx >= b.x - tol && lx <= b.x + b.w + tol && ly >= b.y - tol && ly <= b.y + b.h + tol;
  }
  function hitObject(p) {
    if (!layout) return null;
    for (const key of hitOrder()) {
      const b = layout[key];
      if (b && inRotatedBox(p, b, 1.1, objAngle(key))) return key;
    }
    return null;
  }
  function handleHit(p) {
    if (!layout) return null;
    for (const key of hitOrder()) {
      const b = layout[key]; if (!b) continue;
      const hc = handleCenter(b, objAngle(key));
      if (Math.hypot(p.x - hc.x, p.y - hc.y) <= 4.2) return key;
    }
    return null;
  }
  function hitCropEdge(p) {
    if (!layout) return null;
    const r = cropRectOf(layout.F, state.crop), tol = 3.4;
    const inY = p.y >= r.y - 3 && p.y <= r.y + r.h + 3, inX = p.x >= r.x - 3 && p.x <= r.x + r.w + 3;
    const hits = [];
    if (inY) { if (Math.abs(p.x - r.x) <= tol) hits.push(['l', Math.abs(p.x - r.x)]); if (Math.abs(p.x - (r.x + r.w)) <= tol) hits.push(['r', Math.abs(p.x - (r.x + r.w))]); }
    if (inX) { if (Math.abs(p.y - r.y) <= tol) hits.push(['t', Math.abs(p.y - r.y)]); if (Math.abs(p.y - (r.y + r.h)) <= tol) hits.push(['b', Math.abs(p.y - (r.y + r.h))]); }
    hits.sort((a, b) => a[1] - b[1]);
    return hits.length ? hits[0][0] : null;
  }
  function updateHoverAt(p) {
    if (dragging) { canvas.style.cursor = dragging.type === 'map' || dragging.type === 'object' ? 'grabbing' : dragging.type === 'resize' ? 'nwse-resize' : (dragging.side === 'l' || dragging.side === 'r' ? 'col-resize' : 'row-resize'); return; }
    if (!layout) { canvas.style.cursor = 'default'; return; }
    let next = null, cursor = 'default';
    if (state.tool === 'knife') {
      const side = hitCropEdge(p);
      if (side) cursor = side === 'l' || side === 'r' ? 'col-resize' : 'row-resize';
    } else {
      const hk = handleHit(p);
      if (hk && !objCfg(hk).locked) { next = hk; cursor = 'nwse-resize'; }
      else {
        const ok = hitObject(p);
        if (ok) { next = ok; cursor = objCfg(ok).locked ? 'default' : 'grab'; }
        else if (inside(p, layout.mapRect)) cursor = 'grab';
      }
    }
    canvas.style.cursor = cursor;
    if (next !== hoverKey) { hoverKey = next; render(); }
  }

  // ---------- Перетаскивание и привязка ----------
  function snapAxis(raw, size, guideList, gridOn) {
    let best = null;
    for (const c of guideList) { const d = Math.abs(raw - c.pos); if (d <= 2.2 && (!best || d < best.d)) best = { pos: c.pos, guide: c.guide, d }; }
    if (best) return best;
    if (gridOn) return { pos: Math.round(raw / 5) * 5, guide: null };
    return { pos: raw, guide: null };
  }
  function guideCandidates(pageW, pageH, F, w, h, excludeKey) {
    const mg = state.margins || { t: 12, r: 12, b: 12, l: 12 };
    const x = [
      { pos: F.x, guide: F.x }, { pos: F.x + F.w - w, guide: F.x + F.w }, { pos: F.x + (F.w - w) / 2, guide: F.x + F.w / 2 },
      { pos: pageW / 2 - w / 2, guide: pageW / 2 }, { pos: 0, guide: 0 }, { pos: pageW - w, guide: pageW },
      { pos: mg.l, guide: mg.l }, { pos: pageW - mg.r - w, guide: pageW - mg.r }
    ];
    const y = [
      { pos: F.y, guide: F.y }, { pos: F.y + F.h - h, guide: F.y + F.h }, { pos: F.y + (F.h - h) / 2, guide: F.y + F.h / 2 },
      { pos: pageH / 2 - h / 2, guide: pageH / 2 }, { pos: 0, guide: 0 }, { pos: pageH - h, guide: pageH },
      { pos: mg.t, guide: mg.t }, { pos: pageH - mg.b - h, guide: pageH - mg.b }
    ];
    if (layout) {
      for (const key of [...defaultZOrder()].reverse()) {
        if (key === excludeKey) continue;
        const b = layout[key]; if (!b) continue;
        x.push({ pos: b.x, guide: b.x }, { pos: b.x + b.w - w, guide: b.x + b.w }, { pos: b.x + b.w / 2 - w / 2, guide: b.x + b.w / 2 });
        y.push({ pos: b.y, guide: b.y }, { pos: b.y + b.h - h, guide: b.y + b.h }, { pos: b.y + b.h / 2 - h / 2, guide: b.y + b.h / 2 });
      }
    }
    return { x, y };
  }

  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !layout || !view) return;
    const p = toMm(e);
    if (state.tool === 'knife') {
      const side = hitCropEdge(p);
      if (side) {
        dragging = { type: 'crop', side, start: p, moved: false };
        try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        e.preventDefault(); updateHoverAt(p);
      }
      return;
    }
    const hk = handleHit(p);
    if (hk && layout[hk]) {
      const b = layout[hk], base = layout.base[hk];
      selected = hk; hoverKey = hk; guides = null;
      if (state.view !== 'object') { state.view = 'object'; syncTabs(); }
      syncObjectUI();
      if (objCfg(hk).locked) { dragging = null; render(); updateHoverAt(p); return; }
      if (!state.positions[hk]) state.positions[hk] = { x: b.x / view.w, y: b.y / view.h };
      dragging = { type: 'resize', key: hk, start: p, box: { ...b }, baseW: base.w, baseH: base.h, origScale: state.scales[hk] || 1, moved: false };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      e.preventDefault(); render(); updateHoverAt(p); return;
    }
    const key = hitObject(p);
    if (key) {
      selected = key; hoverKey = key; guides = null;
      if (state.view !== 'object') { state.view = 'object'; syncTabs(); }
      syncObjectUI();
      if (objCfg(key).locked) { dragging = null; render(); updateHoverAt(p); return; }
      dragging = { type: 'object', key, start: p, box: { ...layout[key] }, moved: false };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      e.preventDefault(); render(); updateHoverAt(p); return;
    }
    if (inside(p, layout.mapRect)) {
      selected = null; guides = null;
      dragging = { type: 'map', start: p, orig: { ...state.map }, moved: false };
      syncObjectUI();
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      e.preventDefault(); render(); updateHoverAt(p); return;
    }
    selected = null; guides = null; dragging = null; hoverKey = null;
    syncObjectUI(); render(); updateHoverAt(p);
  });
  canvas.addEventListener('pointermove', e => {
    const p = toMm(e);
    if (!dragging) { updateHoverAt(p); return; }
    if (!layout || !view) return;
    if (dragging.type === 'object') {
      const b = dragging.box, key = dragging.key;
      let rawX = b.x + (p.x - dragging.start.x), rawY = b.y + (p.y - dragging.start.y), newX = rawX, newY = rawY, nextGuides = null;
      if (!e.altKey) {
        const gc = guideCandidates(view.w, view.h, layout.F, b.w, b.h, key);
        const sx = snapAxis(rawX, b.w, gc.x, state.show.grid), sy = snapAxis(rawY, b.h, gc.y, state.show.grid);
        newX = sx.pos; newY = sy.pos;
        const v = [], h = [];
        if (sx.guide != null) v.push(sx.guide);
        if (sy.guide != null) h.push(sy.guide);
        if (v.length || h.length) nextGuides = { v, h };
      }
      newX = clampAxis(newX, b.w, view.w); newY = clampAxis(newY, b.h, view.h);
      state.positions[key] = { x: newX / view.w, y: newY / view.h };
      guides = nextGuides; dragging.moved = true; render();
    } else if (dragging.type === 'resize') {
      const b = dragging.box, key = dragging.key;
      const startDist = Math.hypot(b.w, b.h) || 1, curDist = Math.hypot(p.x - b.x, p.y - b.y);
      let ns = dragging.origScale * (curDist / startDist);
      ns = clamp(ns, .55, 2.4);
      ns = Math.min(ns, Math.max(.55, Math.min((view.w - b.x) / dragging.baseW, (view.h - b.y) / dragging.baseH)));
      if (!e.altKey) ns = Math.round(ns * 100) / 100;
      state.scales[key] = Math.round(ns * 100) / 100;
      dragging.moved = true; render();
    } else if (dragging.type === 'crop') {
      const F = layout.F, side = dragging.side, c = state.crop;
      if (side === 'l') c.l = clamp((p.x - F.x) / F.w, 0, Math.max(0, .82 - c.r));
      else if (side === 'r') c.r = clamp((F.x + F.w - p.x) / F.w, 0, Math.max(0, .82 - c.l));
      else if (side === 't') c.t = clamp((p.y - F.y) / F.h, 0, Math.max(0, .82 - c.b));
      else if (side === 'b') c.b = clamp((F.y + F.h - p.y) / F.h, 0, Math.max(0, .82 - c.t));
      dragging.moved = true; render();
    } else if (dragging.type === 'map') {
      const m = mapMetrics(STYLES[state.style], view.w, view.h, state);
      const dx = p.x - dragging.start.x, dy = p.y - dragging.start.y;
      let nx = dragging.orig.x, ny = dragging.orig.y;
      if (m.slackX > .35) nx = clamp(dragging.orig.x + dx / (m.slackX / 2) * 100, -100, 100);
      if (m.slackY > .35) ny = clamp(dragging.orig.y + dy / (m.slackY / 2) * 100, -100, 100);
      state.map.x = Math.round(nx * 10) / 10; state.map.y = Math.round(ny * 10) / 10;
      dragging.moved = true; syncMapControls(); render();
    }
  });
  function endDrag(e) {
    if (!dragging) return;
    const d = dragging;
    dragging = null; guides = null;
    try { if (e && canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (d.type === 'resize') {
      syncObjectUI();
    } else if (d.type === 'object') {
      syncObjectUI();
    } else if (d.type === 'crop') {
      syncObjectUI();
    }
    render();
    if (e) updateHoverAt(toMm(e));
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => {
    if (dragging) return;
    if (hoverKey !== null) { hoverKey = null; render(); }
    canvas.style.cursor = 'default';
  });
  let viewPanning = null, spaceDown = false;
  function isFormTarget(t) { return !!(t && t.closest && t.closest('input,textarea,select,button,a,[contenteditable="true"]')); }
  document.addEventListener('keydown', e => {
    if (e.code === 'Space' && !dialog.hidden && !isFormTarget(e.target)) { spaceDown = true; e.preventDefault(); }
  });
  document.addEventListener('keyup', e => { if (e.code === 'Space') spaceDown = false; });
  window.addEventListener('blur', () => { spaceDown = false; });
  stage.addEventListener('pointerdown', e => {
    if (!(e.button === 1 || (e.button === 0 && spaceDown))) return;
    e.preventDefault(); e.stopPropagation();
    if (!state.stage || state.stage.zoom <= 1.001) return;
    viewPanning = { sx: e.clientX, sy: e.clientY, cx: state.stage.cx, cy: state.stage.cy };
    canvas.style.cursor = 'grabbing';
  }, true);
  function moveViewPan(e) {
    if (!viewPanning) return;
    const cr = canvas.getBoundingClientRect();
    state.stage.cx = viewPanning.cx - (e.clientX - viewPanning.sx) / cr.width;
    state.stage.cy = viewPanning.cy - (e.clientY - viewPanning.sy) / cr.height;
    clampStageCenter(); positionPreviewCanvas();
  }
  function endViewPan(e) {
    if (!viewPanning) return;
    viewPanning = null; canvas.style.cursor = '';
    if (e && e.clientX != null) {
      const r = canvas.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) updateHoverAt(toMm(e));
    }
  }
  window.addEventListener('pointermove', moveViewPan);
  window.addEventListener('pointerup', endViewPan);
  window.addEventListener('pointercancel', endViewPan);
  stage.addEventListener('wheel', e => {
    if (dialog.hidden) return;
    e.preventDefault();
    zoomStageAt(e.clientX, e.clientY, Math.exp(-e.deltaY * .0014));
  }, { passive: false });
  canvas.addEventListener('dblclick', e => {
    if (!layout || !view) return;
    const p = toMm(e);
    if (state.tool === 'knife') {
      const side = hitCropEdge(p);
      if (side) { state.crop[side] = 0; render(); syncObjectUI(); showToast('Кадрирование края сброшено'); }
      return;
    }
    const hk = handleHit(p);
    if (hk && layout[hk]) {
      const b = layout[hk];
      if (!state.positions[hk]) state.positions[hk] = { x: b.x / view.w, y: b.y / view.h };
      state.scales[hk] = 1; selected = hk;
      if (state.view !== 'object') { state.view = 'object'; syncTabs(); }
      syncObjectUI(); render(); showToast('Размер: 100%');
      return;
    }
    const key = hitObject(p);
    if (key) {
      if (state.positions[key]) {
        delete state.positions[key]; selected = key; guides = null; syncObjectUI(); render(); showToast('Объект возвращён на место стиля');
      } else {
        selected = key; if (state.view !== 'object') { state.view = 'object'; syncTabs(); }
        syncObjectUI(); render();
      }
    } else if (inside(p, layout.mapRect)) {
      state.map = { x: 0, y: 0, scale: 1 }; syncMapControls(); render(); showToast('Карта выровнена по центру');
    }
  });

  // ---------------------------------------------------------------------------
  // Синхронизация контролов и действий
  // ---------------------------------------------------------------------------
  function showToast(msg, ms = 2500) {
    toast.textContent = msg; toast.classList.add('is-on'); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-on'), ms);
  }
  function syncTabs() {
    $$('.mx-tabs button[data-tab]').forEach(btn => {
      const on = btn.dataset.tab === state.view;
      btn.setAttribute('aria-selected', String(on)); btn.tabIndex = on ? 0 : -1;
    });
    $$('.mx-panel[data-panel]').forEach(panel => { panel.hidden = panel.dataset.panel !== state.view; });
  }
  const COLOR_PRESETS = ['#a8390b', '#df5b39', '#efa822', '#65a30d', '#059669', '#0891b2', '#2563eb', '#7c3aed', '#db2777', '#704631', '#64748b', '#15281f', '#f5e8bc', '#ffffff'];
  const OBJ_LABELS = { title: 'Название', legend: 'Легенда', scale: 'Масштаб', north: 'Север', watermark: 'Логотип GeoLoom' };
  let pickerOriginal = null, pickerDraft = { h: 0, s: 0, v: 1, hex: '#ffffff' }, pickerExpanded = false, svDragging = false;
  let pickerTarget = 'paper', pickerAnchor = null, pickerOwner = null;

  function fmtRadius(v) { return `${String(Math.round(v * 10) / 10).replace('.', ',')} мм`; }
  function fmtOne(v) { return String(Math.round(v * 10) / 10).replace('.', ','); }
  function defaultRadius(key) {
    const st = STYLES[state.style];
    return key === 'legend' ? st.legend.radius : key === 'title' ? st.title.radius : key === 'scale' ? st.scale.radius : 1.6;
  }
  function normalizeHex(v) {
    let s = String(v || '').trim();
    if (!s.startsWith('#')) s = '#' + s;
    if (/^#[0-9a-f]{3}$/i.test(s)) s = '#' + s.slice(1).split('').map(c => c + c).join('');
    return /^#[0-9a-f]{6}$/i.test(s) ? s.toLowerCase() : null;
  }
  function hexToRgb(hex) {
    const norm = normalizeHex(hex); if (!norm) return null;
    const n = parseInt(norm.slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  }
  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60; if (h < 0) h += 360;
    }
    return { h, s: max ? d / max : 0, v: max };
  }
  function hsvToRgb(h, s, v) {
    h = ((h % 360) + 360) % 360;
    const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
  }
  function buildColorSwatches() {
    colorSwatches.replaceChildren();
    for (const hex of COLOR_PRESETS) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'color-swatch'; b.dataset.color = hex; b.style.background = hex;
      b.title = hex.toUpperCase(); b.setAttribute('aria-label', 'Цвет ' + hex.toUpperCase());
      b.addEventListener('click', () => { setPickerDraftFromColor(hex); applyPickerPreview(); });
      colorSwatches.append(b);
    }
  }
  function syncPaperUI() {
    const cur = normalizeHex(state.paper || STYLES[state.style].paper) || '#ffffff';
    paperChip.style.background = cur; paperHex.textContent = cur.toUpperCase(); paperReset.hidden = !state.paper;
  }
  function paintPicker() {
    const hex = pickerDraft.hex;
    cpPreview.style.background = hex;
    if (document.activeElement !== paperHexInput) paperHexInput.value = hex.toUpperCase();
    paperHexInput.classList.remove('is-invalid');
    $$('.color-swatch', colorSwatches).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.color === hex)));
    cpSv.style.background = `hsl(${Math.round(pickerDraft.h)},100%,50%)`;
    cpSvThumb.style.left = `${pickerDraft.s * 100}%`; cpSvThumb.style.top = `${(1 - pickerDraft.v) * 100}%`;
    cpHue.value = String(Math.round(pickerDraft.h));
  }
  function setPickerDraftFromColor(hex) {
    const rgb = hexToRgb(hex); if (!rgb) return false;
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    pickerDraft = { h: hsv.h, s: hsv.s, v: hsv.v, hex: rgbToHex(rgb.r, rgb.g, rgb.b) };
    paintPicker(); return true;
  }
  function setPickerDraftFromHsv(h, s, v) {
    pickerDraft.h = ((h % 360) + 360) % 360; pickerDraft.s = clamp(s, 0, 1); pickerDraft.v = clamp(v, 0, 1);
    const rgb = hsvToRgb(pickerDraft.h, pickerDraft.s, pickerDraft.v);
    pickerDraft.hex = rgbToHex(rgb.r, rgb.g, rgb.b); paintPicker();
  }
  function pickerTargetValue(target = pickerTarget, owner = pickerOwner) {
    if (target === 'paper') return state.paper || '';
    if (!owner) return '';
    const cfg = objCfg(owner);
    return target === 'ink' ? (cfg.ink || '') : (cfg.accentColor || '');
  }
  function pickerTargetInitialHex(target = pickerTarget, owner = pickerOwner) {
    const cur = normalizeHex(pickerTargetValue(target, owner));
    if (cur) return cur;
    const st = STYLES[state.style];
    if (target === 'ink') return normalizeHex(st.ink) || '#14232c';
    if (target === 'accent') return normalizeHex(st.accent) || '#1d6f8b';
    return normalizeHex(state.paper || st.paper) || '#ffffff';
  }
  function setPickerTargetValue(target, owner, raw) {
    const norm = normalizeHex(raw); if (!norm) return;
    if (target === 'paper') {
      const def = normalizeHex(STYLES[state.style].paper);
      state.paper = norm === def ? null : norm; syncPaperUI();
    } else if (owner) {
      const cfg = objCfg(owner);
      if (target === 'ink') cfg.ink = norm; else if (target === 'accent') cfg.accentColor = norm;
    }
  }
  function applyPickerPreview() {
    const norm = normalizeHex(pickerDraft.hex); if (!norm) return;
    setPickerTargetValue(pickerTarget, pickerOwner, norm);
    if (pickerTarget === 'paper') queueThumbs();
    render(); if (pickerTarget !== 'paper') syncObjectUI();
  }
  function positionColorPop() {
    if (colorPop.hidden) return;
    const anchor = pickerAnchor || paperPick;
    const r = anchor.getBoundingClientRect();
    const w = colorPop.offsetWidth || 322, h = colorPop.offsetHeight || 360, gap = 10;
    let left = r.left - w - gap;
    if (left < 8) left = r.right + gap;
    left = clamp(left, 8, Math.max(8, window.innerWidth - w - 8));
    let top = r.top;
    if (top + h > window.innerHeight - 8) top = window.innerHeight - h - 8;
    top = Math.max(8, top);
    colorPop.style.left = `${Math.round(left)}px`; colorPop.style.top = `${Math.round(top)}px`;
  }
  function openColorPicker(target = 'paper', anchor = paperPick) {
    if (!colorPop.hidden) hideColorPickerSilent();
    pickerTarget = target; pickerAnchor = anchor || paperPick; pickerOwner = target === 'paper' ? null : selected;
    pickerOriginal = target === 'paper' ? state.paper : pickerTargetValue(target, pickerOwner);
    const cur = pickerTargetInitialHex(target, pickerOwner);
    pickerExpanded = target === 'paper' ? !COLOR_PRESETS.includes(cur) : true;
    cpMore.setAttribute('aria-expanded', String(pickerExpanded)); cpHsv.hidden = !pickerExpanded;
    cpAuto.hidden = target === 'paper';
    cpTitle.textContent = target === 'paper' ? 'Цвет бумаги' : target === 'ink' ? 'Цвет текста / знака' : 'Цвет акцента';
    setPickerDraftFromColor(cur);
    colorPop.hidden = false;
    if (pickerAnchor && pickerAnchor.setAttribute) pickerAnchor.setAttribute('aria-expanded', 'true');
    positionColorPop();
  }
  function hideColorPickerSilent() {
    colorPop.hidden = true;
    if (pickerAnchor && pickerAnchor.setAttribute) pickerAnchor.setAttribute('aria-expanded', 'false');
    paperPick.setAttribute('aria-expanded', 'false');
    pickerOriginal = null; pickerOwner = null; pickerTarget = 'paper'; pickerAnchor = null;
    if (svDragging) svDragging = false;
  }
  function closeColorPicker(commit) {
    if (colorPop.hidden) return;
    const target = pickerTarget, owner = pickerOwner, anchor = pickerAnchor || paperPick, orig = pickerOriginal, draft = normalizeHex(pickerDraft.hex);
    colorPop.hidden = true;
    if (anchor && anchor.setAttribute) anchor.setAttribute('aria-expanded', 'false');
    if (anchor !== paperPick) paperPick.setAttribute('aria-expanded', 'false');
    if (commit) setPickerTargetValue(target, owner, draft);
    else if (target === 'paper') { state.paper = orig; syncPaperUI(); }
    else if (owner) { const cfg = objCfg(owner); if (target === 'ink') cfg.ink = orig || ''; else cfg.accentColor = orig || ''; }
    pickerOriginal = null; pickerOwner = null; pickerTarget = 'paper'; pickerAnchor = null;
    if (target === 'paper') { syncPaperUI(); queueThumbs(); }
    render();
    if (target !== 'paper') syncObjectUI();
    if (document.activeElement && colorPop.contains(document.activeElement) && anchor && anchor.focus) anchor.focus();
  }
  function applyPickerAuto() {
    if (pickerTarget === 'paper' || !pickerOwner) return;
    const target = pickerTarget, owner = pickerOwner, anchor = pickerAnchor;
    const cfg = objCfg(owner);
    if (target === 'ink') cfg.ink = ''; else cfg.accentColor = '';
    hideColorPickerSilent();
    render(); syncObjectUI();
    showToast('Цвет как в стиле');
    if (anchor && anchor.focus) anchor.focus();
  }
  function syncStyleUI() {
    const st = STYLES[state.style];
    $$('.style-tile', styleGrid).forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.style === state.style)));
    syncPaperUI();
    mapTintRange.value = String(state.mapTint); mapTintOut.textContent = `${state.mapTint}%`;
  }
  function syncZoomButtons() {
    if (!zoomInBtn || !zoomOutBtn) return;
    const z = state.stage ? state.stage.zoom : 1;
    zoomInBtn.disabled = z >= 2.999;
    zoomOutBtn.disabled = z <= 1.001;
    zoomInBtn.title = `Приблизить лист (${Math.round(z * 100)}%)`;
  }
  function syncMapControls() {
    shiftX.value = String(state.map.x); shiftY.value = String(state.map.y); mapScale.value = String(state.map.scale);
    syncMapSummary(); syncZoomButtons();
  }
  function syncMapSummary() {
    shiftXOut.textContent = `${Math.round(state.map.x)}%`; shiftYOut.textContent = `${Math.round(state.map.y)}%`;
    mapScaleOut.textContent = `${Math.round(state.map.scale * 100)}%`;
    const centered = Math.abs(state.map.x) < .05 && Math.abs(state.map.y) < .05;
    posSummary.textContent = `${Math.round(state.map.scale * 100)}% · ${centered ? 'по центру' : 'со сдвигом'}`;
  }
  function syncSheetUI() {
    formatSel.value = state.format; dpiSel.value = String(state.dpi);
    $$('#orientSeg button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.orient === state.orientation)));
    marginTop.value = String(state.margins.t); marginRight.value = String(state.margins.r); marginBottom.value = String(state.margins.b); marginLeft.value = String(state.margins.l);
    syncMapControls();
  }
  function syncFrameUI() {
    const f = state.frame || {};
    frameLines.value = String(clamp(Math.round(Number(f.lines) || 1), 1, 3));
    frameColor.value = f.color || '';
    frameMinute.checked = !!f.minute; frameSubdiv.checked = f.subdivisions !== false;
    frameCorners.checked = !!f.corners; frameLabelsAll.checked = f.labels === 'all'; frameNeighbors.checked = !!f.neighbors;
    frameNomenclature.value = f.nomenclature || '';
    const w = Number(f.width) || .5, inset = Number(f.inset) || 0, gap = Number(f.gap) || 1.5;
    frameWidth.value = String(w); frameWidthOut.textContent = `${fmtOne(w)} мм`;
    frameInset.value = String(inset); frameInsetOut.textContent = `${fmtOne(inset)} мм`;
    frameGap.value = String(gap); frameGapOut.textContent = `${fmtOne(gap)} мм`;
    frameSummary.textContent = `${Math.round(Number(f.lines) || 1) === 1 ? '1 линия' : `${Math.round(Number(f.lines) || 1)} линии`}${f.minute ? ' · минутная' : ''}`;
  }
  function syncGridUI() {
    const g = state.grid || {};
    gridMode.value = ['geo', 'rect', 'utm', 'gk'].includes(g.mode) ? g.mode : 'geo';
    gridStyle.value = ['solid', 'dashed', 'cross'].includes(g.style) ? g.style : 'solid';
    gridFormat.value = ['dd', 'dms', 'ddm'].includes(g.format) ? g.format : 'dd';
    gridLabelPos.value = g.labels === 'all' ? 'all' : 'top-left';
    gridStepLon.value = String(Number(g.stepLon) || 0); gridStepLat.value = String(Number(g.stepLat) || 0);
    gridStepMeters.value = String(clamp(Math.round(Number(g.stepMeters) || 50), 1, 500));
    gridGeostepRow.hidden = gridMode.value !== 'geo'; gridMeterStepWrap.hidden = gridMode.value === 'geo';
    gridRotation.value = String(clamp(Number(g.rotation) || 0, -90, 90)); gridRotationOut.textContent = `${Math.round(Number(g.rotation) || 0)}°`;
  }
  function syncProjectionUI() {
    const raw = state.projection || { id: 'mercator', params: {} };
    const id = Proj.PROJECTIONS[raw.id] ? raw.id : 'mercator';
    const p = Proj.normalizeParams(id, raw.params || {});
    projSel.value = id;
    const isUtm = id === 'utm', isConic = id === 'lcc' || id === 'albers';
    projUtmRow.hidden = !isUtm;
    projLonRow.hidden = isUtm;
    projLat0Wrap.hidden = id === 'mercator' || id === 'stereo';
    projLat1Wrap.hidden = id === 'mercator' || isUtm;
    projLat2Wrap.hidden = !isConic;
    projSystem.value = p.system; projZone.value = String(p.zone);
    projLon0.value = String(Math.round(p.lon0 * 10) / 10); projLat0.value = String(Math.round(p.lat0 * 10) / 10);
    projLat1.value = String(Math.round(p.lat1 * 10) / 10); projLat2.value = String(Math.round(p.lat2 * 10) / 10);
    const conv = Proj.convergence(id, 12.5, 42.5, p);
    const sign = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2).replace('.', ',')}°`;
    projNote.textContent = isUtm
      ? `${p.system === 'gk' ? 'Гаусс–Крюгер' : 'UTM'}: зона ${p.zone}, центр. меридиан ${p.lon0}° · сходимость в центре ${sign(conv)}.`
      : `Центральный меридиан ${p.lon0}° · сходимость в центре ${sign(conv)}.`;
    lodRange.value = String(state.tiles.lod); lodOut.textContent = `z${state.tiles.lod}`;
    tilesEnabled.checked = state.tiles.enabled !== false;
  }
  function selectProjection(id) {
    if (!Proj.PROJECTIONS[id]) return;
    const cur = state.projection.params || {}, def = Proj.PROJECTIONS[id].defaults || {};
    let params = {
      lon0: def.lon0 != null ? def.lon0 : 12.5,
      lat0: def.lat0 != null ? def.lat0 : 42.5,
      lat1: def.lat1 != null ? def.lat1 : (id === 'equirect' ? 42.5 : cur.lat1),
      lat2: def.lat2 != null ? def.lat2 : cur.lat2,
      zone: Number(cur.zone) || 33,
      system: cur.system === 'gk' ? 'gk' : 'utm'
    };
    if (id === 'utm') params.zone = Proj.zoneFor('utm', 12.5, params.system);
    const norm = Proj.normalizeParams(id, params);
    state.projection = { id, params: { lon0: norm.lon0, lat0: norm.lat0, lat1: norm.lat1, lat2: norm.lat2, zone: norm.zone, system: norm.system } };
    invalidateTilePlan();
    syncProjectionUI(); render(); syncObjectUI(); queueTilesForView();
  }
  function setProjectionParam(key, value) {
    if (!state.projection) return;
    const id = state.projection.id, raw = { ...(state.projection.params || {}) };
    if (key === 'system') { raw.system = value === 'gk' ? 'gk' : 'utm'; raw.zone = Proj.zoneFor('utm', 12.5, raw.system); }
    else if (key === 'zone') raw.zone = clamp(Math.round(Number(value) || 1), 1, 60);
    else if (key === 'lon0') raw.lon0 = clamp(Number(value) || 0, -180, 180);
    else if (key === 'lat0') raw.lat0 = clamp(Number(value) || 0, -80, 80);
    else if (key === 'lat1') raw.lat1 = clamp(Number(value) || 0, -89, 89);
    else if (key === 'lat2') raw.lat2 = clamp(Number(value) || 0, -80, 80);
    const norm = Proj.normalizeParams(id, raw);
    state.projection.params = { lon0: norm.lon0, lat0: norm.lat0, lat1: norm.lat1, lat2: norm.lat2, zone: norm.zone, system: norm.system };
    invalidateTilePlan();
    syncProjectionUI(); render(); syncObjectUI(); queueTilesForView();
  }
  function syncTextUI() {
    titleInput.value = state.title; subtitleInput.value = state.subtitle; authorInput.value = state.author;
    coordGridToggle.checked = state.show.coordGrid !== false;
    coordFontRange.value = String(state.coordFont); coordFontOut.textContent = `${fmtOne(state.coordFont)} мм`;
    coordFontFamilySel.value = state.coordFontFamily || 'auto';
    coordWeightSel.value = String(state.coordWeight || 600);
    $$('#coordPlaceSeg button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.coordPlace === (state.coordPlace || 'inside'))));
    coordOffsetX.value = String(state.coordOffsetX || 0); coordOffsetXOut.textContent = `${fmtOne(state.coordOffsetX || 0)} мм`;
    coordOffsetY.value = String(state.coordOffsetY || 0); coordOffsetYOut.textContent = `${fmtOne(state.coordOffsetY || 0)} мм`;
  }
  function syncUnderHint() {
    if (!underHint) return;
    underHint.textContent = 'Колесо — масштаб · Space — сдвиг · Alt — без привязки';
  }
  function syncMapSubUI() {
    if (!mapSubTabs) return;
    $$('#mapSubTabs button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.mapSub === mapSubView)));
    $$('.map-subpanel').forEach(panel => { panel.hidden = panel.dataset.mapSubpanel !== mapSubView; });
  }
  function syncChips() {
    $$('.mx-chips [data-toggle]').forEach(btn => btn.setAttribute('aria-pressed', String(!!state.show[btn.dataset.toggle])));
    resetCropBtn.hidden = !hasCrop(state.crop);
    syncZoomButtons();
    syncUnderHint();
  }
  function syncSegs() {
    $$('#cameraSeg button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.camera === state.camera)));
    $$('#fileSeg button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.file === state.file)));
    demoSel.value = state.demoLayer;
    downloadBtn.textContent = `Скачать ${state.file}`;
  }
  function applyObjectScale(key, desired, boxOverride) {
    const base = layout && layout.base && layout.base[key], box = boxOverride || (layout && layout[key]);
    if (!base || !box || !view) { state.scales[key] = clamp(desired, .55, 2.4); return; }
    const ns = Math.round(clamp(desired, .55, 2.4) * 100) / 100;
    const nw = base.w * ns, nh = base.h * ns;
    // Если объект у края листа, при увеличении пододвигаем его внутрь, а не обрезаем масштаб.
    const nx = clamp(Math.min(box.x, Math.max(0, view.w - nw)), 0, Math.max(0, view.w - nw));
    const ny = clamp(Math.min(box.y, Math.max(0, view.h - nh)), 0, Math.max(0, view.h - nh));
    state.scales[key] = ns;
    state.positions[key] = { x: nx / view.w, y: ny / view.h };
  }
  function renderLegendOrder(all) {
    const hidden = new Set(state.legendHidden || []);
    const frag = document.createDocumentFragment();
    all.forEach((sec, i) => {
      const row = document.createElement('div'); row.className = 'legend-order-row' + (hidden.has(sec.id) ? ' is-hidden' : '');
      const label = document.createElement('span'); label.className = 'legend-order-label'; label.textContent = sectionLabel(sec); label.title = sectionLabel(sec);
      const mk = (action, text, title, disabled) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'legend-order-btn';
        b.dataset.action = action; b.dataset.id = sec.id; b.textContent = text; b.title = title; b.setAttribute('aria-label', title); b.disabled = !!disabled; return b;
      };
      row.append(label,
        mk('up', '↑', 'Поднять элемент выше', i === 0),
        mk('down', '↓', 'Опустить элемент ниже', i === all.length - 1),
        mk('toggle', hidden.has(sec.id) ? '○' : '◉', hidden.has(sec.id) ? 'Показать элемент' : 'Скрыть элемент', false));
      frag.append(row);
    });
    legendItemsList.replaceChildren(frag);
  }
  const OBJ_COLOR_PRESETS = ['', '#14232c', '#ffffff', '#b84a1e', '#1d6f8b', '#d7a239'];
  function buildObjSwatches() {
    for (const [row, attr] of [[objInkRow, 'ink'], [objAccentRow, 'accent']]) {
      if (!row) continue;
      row.replaceChildren();
      for (const val of OBJ_COLOR_PRESETS) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'mini-swatch' + (val ? '' : ' is-auto');
        b.dataset.val = val; b.title = val ? val.toUpperCase() : 'Авто, как в стиле';
        b.setAttribute('aria-label', val ? `Цвет ${val.toUpperCase()}` : 'Авто, как в стиле');
        if (val) b.style.background = val; else b.textContent = 'А';
        b.addEventListener('click', () => {
          if (!selected) return;
          if (!colorPop.hidden) hideColorPickerSilent();
          const cfg = objCfg(selected);
          if (attr === 'ink') cfg.ink = val; else if (selected !== 'north' && selected !== 'watermark') cfg.accentColor = val;
          render(); queueThumbs(); syncObjectUI();
        });
        row.append(b);
      }
      const more = document.createElement('button');
      more.type = 'button'; more.className = 'obj-color-more'; more.dataset.custom = attr;
      more.title = 'Выбрать свой цвет'; more.setAttribute('aria-label', 'Выбрать свой цвет');
      more.setAttribute('aria-haspopup', 'dialog'); more.setAttribute('aria-expanded', 'false');
      const wheel = document.createElement('span'); wheel.className = 'obj-color-wheel'; wheel.setAttribute('aria-hidden', 'true');
      more.append(wheel);
      more.addEventListener('click', e => { e.stopPropagation(); openColorPicker(attr, more); });
      row.append(more);
    }
  }
  function syncSwatchRow(row, value) {
    if (!row) return;
    $$('.mini-swatch', row).forEach(b => b.setAttribute('aria-pressed', String((b.dataset.val || '') === (value || ''))));
  }
  function syncObjectUI() {
    if (!layout || !view) return;
    const avail = { title: !!layout.title, legend: !!layout.legend, scale: !!layout.scale, north: !!layout.north, watermark: !!layout.watermark };
    $$('#objectPick [data-select]').forEach(btn => {
      const k = btn.dataset.select; btn.disabled = !avail[k]; btn.setAttribute('aria-pressed', String(selected === k));
    });
    if (selected && !avail[selected]) selected = null;
    if (!selected) {
      if (!colorPop.hidden && pickerTarget !== 'paper') hideColorPickerSilent();
      objectEmpty.hidden = false; objectProps.hidden = true; return;
    }
    const key = selected, b = layout[key], cfg = objCfg(key);
    if (!colorPop.hidden && pickerTarget !== 'paper' && pickerOwner !== key) hideColorPickerSilent();
    objectEmpty.hidden = true; objectProps.hidden = false;
    objName.textContent = OBJ_LABELS[key] || key;
    objMeta.textContent = `${fmtOne(b.w)} × ${fmtOne(b.h)} мм`;
    objSpecifics.forEach(el => { el.hidden = el.dataset.objOnly !== key; });
    const hasPanel = key === 'title' || key === 'legend' || key === 'scale' || key === 'watermark';
    const hasAccent = key === 'title' || key === 'legend' || key === 'scale';
    const hasFont = key === 'title' || key === 'legend' || key === 'scale';
    objRadiusWrap.hidden = key === 'north';
    objFillWrap.hidden = !hasPanel;
    objBorderWrap.hidden = !hasPanel;
    objAccentWrap.hidden = key !== 'title' && key !== 'legend';
    objInkWrap.hidden = false;
    objAccentColorWrap.hidden = !hasAccent;
    objFontWrap.hidden = !hasFont;
    objVisible.checked = key === 'watermark' ? true : state.show[key] !== false;
    objVisible.disabled = key === 'watermark';
    objLock.checked = !!cfg.locked;
    const z = state.zOrder || defaultZOrder(), zi = z.indexOf(key);
    objBack.disabled = zi <= 0; objFront.disabled = zi < 0 || zi >= z.length - 1;
    objFill.checked = cfg.fill !== false; objBorder.checked = cfg.border !== false; objAccent.checked = cfg.accent !== false;
    syncSwatchRow(objInkRow, cfg.ink); syncSwatchRow(objAccentRow, cfg.accentColor);
    $$('.obj-color-more').forEach(btn => {
      const t = btn.dataset.custom, active = !!(t === 'ink' ? cfg.ink : (hasAccent && cfg.accentColor));
      btn.classList.toggle('is-custom', active);
      btn.setAttribute('aria-expanded', String(!colorPop.hidden && pickerTarget === t && pickerOwner === key));
    });
    objFontFamily.value = cfg.font || 'auto';
    objFontScale.value = String(cfg.fontScale || 100); objFontScaleOut.textContent = `Кегль ${cfg.fontScale || 100}%`;
    if (key === 'title') {
      const tc = STYLES[state.style].title;
      objTitleWeight.value = cfg.weight || 'auto'; objTitleAlign.value = cfg.align || 'auto';
      objTitleItalic.checked = !!cfg.italic;
      objTitleUpper.checked = cfg.upper == null ? !!tc.upper : !!cfg.upper;
      objTitleSub.checked = cfg.showSub !== false; objTitleAuthor.checked = cfg.showAuthor !== false;
    } else if (key === 'legend') {
      objLegendDensity.value = cfg.density || 'normal';
      objLegendTitleScale.value = String(cfg.titleScale || 100); objLegendTitleScaleOut.textContent = `${cfg.titleScale || 100}%`;
      legendTitleToggle.checked = state.legendTitle !== false;
      renderLegendOrder(getLegendModel(state).all);
    } else if (key === 'scale') {
      const sc = state.scaleCfg || {};
      scaleNumeric.checked = sc.numeric !== false; scaleNamed.checked = !!sc.named;
      scaleLinear.checked = sc.linear !== false; scaleTransverse.checked = !!sc.transverse;
      scaleManualDenom.value = String(clamp(Math.round(Number(sc.manualDenom) || 0), 0, 80000000));
      const dims = pageDims(state), F0 = getFrame(dims.w, dims.h, state), info = mapScaleDenominator({ ...state, scaleCfg: { ...sc, manualDenom: 0 } }, F0);
      scaleAutoInfo.textContent = `Авто: 1 : ${formatDenom(info.denom)}`;
      const activeU = activeScaleUnits(state);
      scaleUnitM.checked = activeU.includes('m'); scaleUnitKm.checked = activeU.includes('km'); scaleUnitFt.checked = activeU.includes('ft');
      scaleUnitMi.checked = activeU.includes('mi'); scaleUnitNmi.checked = activeU.includes('nmi');
      objScaleStyle.value = cfg.barStyle || 'segmented';
      objScaleSegments.value = String(clamp(Math.round(Number(cfg.segments) || 3), 2, 8)); objScaleSegmentsOut.textContent = objScaleSegments.value;
      objScaleLabels.checked = cfg.labels !== false; objScaleTicks.checked = cfg.ticks !== false;
    } else if (key === 'north') {
      const nc = state.northCfg || {};
      objNorthVariant.value = cfg.variant || 'auto'; objNorthRing.checked = cfg.ring !== false; objNorthLetter.checked = cfg.letter !== false;
      objNorthTrue.checked = nc.trueN !== false; objNorthMagnetic.checked = nc.magnetic !== false;
      objNorthGrid.checked = !!nc.gridN; objNorthDiagram.checked = !!nc.diagram;
      objNorthMag.checked = !!state.show.mag;
      const dec = mapCenterDeclination(state, layout.F);
      magValue.textContent = `${dec >= 0 ? '+' : '−'}${fmtOne(Math.abs(dec))}° ${dec >= 0 ? 'В' : 'З'}`;
      const conv = Proj.convergence(state.projection.id, 12.5, 42.5, Proj.normalizeParams(state.projection.id, state.projection.params || {}));
      convValue.textContent = `${conv >= 0 ? '+' : '−'}${fmtOne(Math.abs(conv))}°`;
      magNote.textContent = `WMM2025 · ${GEO_DATE_LABEL} · по центру рамки; сходимость по проекции.`;
    } else if (key === 'watermark') {
      objWatermarkLogo.value = String(cfg.logoScale || 100); objWatermarkLogoOut.textContent = `${cfg.logoScale || 100}%`;
    }
    if (key !== 'north') {
      const r = state.radii[key] != null ? state.radii[key] : defaultRadius(key);
      objRadius.value = String(r); objRadiusOut.textContent = fmtRadius(r);
    }
    const sc = state.scales[key] || 1;
    objScaleRange.value = String(Math.round(sc * 100)); objScaleOut.textContent = `${Math.round(sc * 100)}%`;
    objX.max = String(Math.max(0, Math.round((view.w - b.w) * 10) / 10)); objY.max = String(Math.max(0, Math.round((view.h - b.h) * 10) / 10));
    objX.value = String(Math.round(b.x * 10) / 10); objY.value = String(Math.round(b.y * 10) / 10);
  }
  function syncControls() {
    syncTabs(); syncStyleUI(); syncSheetUI(); syncFrameUI(); syncProjectionUI(); syncGridUI(); syncMapSubUI(); syncTextUI(); syncChips(); syncSegs();
    updateMeta();
    resetLayoutBtn.hidden = Object.keys(state.positions).length === 0;
    resetCropBtn.hidden = !hasCrop(state.crop);
    if (layout) syncObjectUI();
  }

  function selectStyle(id) {
    if (!STYLES[id] || id === state.style) return;
    state.style = id; state.paper = null; state.mapTint = 0;
    state.radii = { legend: STYLES[id].legend.radius, title: STYLES[id].title.radius, scale: STYLES[id].scale.radius, watermark: 1.6 };
    state.scales = { title: 1, legend: 1, north: 1, scale: 1, watermark: 1 };
    state.objStyles = defaultObjStyles(); state.zOrder = defaultZOrder();
    state.positions = {}; selected = null; hoverKey = null; guides = null; dragging = null;
    hideColorPickerSilent();
    syncControls(); renderThumbs(); render(); syncObjectUI();
  }
  function setStyleInitialControls() {
    styleGrid.replaceChildren();
    for (const id of STYLE_ORDER) {
      const st = STYLES[id], btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'style-tile'; btn.dataset.style = id; btn.setAttribute('aria-pressed', 'false'); btn.title = st.label + ' — ' + st.desc;
      const cv = document.createElement('canvas'); cv.width = 280; cv.height = 198; cv.setAttribute('aria-hidden', 'true');
      const span = document.createElement('span'); span.className = 'style-name'; span.textContent = st.label;
      btn.append(cv, span);
      btn.addEventListener('click', () => selectStyle(id));
      styleGrid.append(btn);
    }
  }

  function flashCapture(msg, done) {
    const token = ++captureToken; loadingText.textContent = msg; loadingOverlay.hidden = false; clearTimeout(captureTimer);
    captureTimer = setTimeout(() => {
      if (token !== captureToken) return;
      loadingOverlay.hidden = true;
      if (done) done();
      render();
    }, 480);
  }

  function resetDialog() {
    state = defaultState(); selected = null; hoverKey = null; guides = null; dragging = null;
    invalidateTilePlan();
    hideColorPickerSilent(); dialog.hidden = false; closedPane.hidden = true;
    syncControls(); renderThumbs(); render(); syncObjectUI();
  }
  function closeDialog() {
    if (dialog.hidden) return;
    hideColorPickerSilent(); dialog.hidden = true; closedPane.hidden = false;
    selected = null; hoverKey = null; guides = null; dragging = null;
  }
  function openDialog() {
    dialog.hidden = false; closedPane.hidden = true;
    requestAnimationFrame(() => { render(); renderThumbs(); syncObjectUI(); });
  }
  function updateThemeBtn() {
    themeBtn.textContent = document.documentElement.dataset.theme === 'light' ? 'Тёмная тема' : 'Светлая тема';
  }
  function queueThumbs() { clearTimeout(thumbsTimer); thumbsTimer = setTimeout(() => renderThumbs(), 180); }
  function commitObjectXY() {
    if (!selected || !layout || !layout[selected] || !view) return;
    const b = layout[selected];
    let x = parseFloat(String(objX.value).replace(',', '.')), y = parseFloat(String(objY.value).replace(',', '.'));
    if (!Number.isFinite(x)) x = b.x; if (!Number.isFinite(y)) y = b.y;
    x = clampAxis(x, b.w, view.w); y = clampAxis(y, b.h, view.h);
    state.positions[selected] = { x: x / view.w, y: y / view.h };
    render(); syncObjectUI();
  }

  function bindEvents() {
    // Вкладки
    $$('.mx-tabs button[data-tab]').forEach(btn => btn.addEventListener('click', () => {
      state.view = btn.dataset.tab; syncTabs(); if (state.view === 'object') syncObjectUI();
    }));
    $('.mx-tabs').addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const order = ['style', 'sheet', 'map', 'text', 'object'], i = order.indexOf(state.view);
      state.view = order[(i + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
      syncTabs(); if (state.view === 'object') syncObjectUI();
      const active = $(`.mx-tabs button[data-tab="${state.view}"]`); if (active) active.focus(); e.preventDefault();
    });

    // Стиль, цвет бумаги и знакомый компонент выбора цвета GeoLoom
    paperPick.addEventListener('click', () => {
      if (!colorPop.hidden && pickerTarget === 'paper') closeColorPicker(false); else openColorPicker('paper', paperPick);
    });
    paperReset.addEventListener('click', () => { hideColorPickerSilent(); state.paper = null; syncPaperUI(); render(); queueThumbs(); });
    cpMore.addEventListener('click', () => {
      pickerExpanded = !pickerExpanded; cpHsv.hidden = !pickerExpanded; cpMore.setAttribute('aria-expanded', String(pickerExpanded)); paintPicker(); positionColorPop();
    });
    cpCancel.addEventListener('click', () => closeColorPicker(false));
    cpApply.addEventListener('click', () => closeColorPicker(true));
    cpAuto.addEventListener('click', applyPickerAuto);
    paperHexInput.addEventListener('input', () => {
      const norm = normalizeHex(paperHexInput.value);
      if (norm) { setPickerDraftFromColor(norm); applyPickerPreview(); }
      else paperHexInput.classList.add('is-invalid');
    });
    paperHexInput.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault(); const norm = normalizeHex(paperHexInput.value);
      if (norm) { setPickerDraftFromColor(norm); applyPickerPreview(); closeColorPicker(true); }
      else { paperHexInput.classList.add('is-invalid'); showToast('Введите HEX-код, например #F7F2E7'); }
    });
    function setSvFromPointer(e) {
      const r = cpSv.getBoundingClientRect();
      const s = clamp((e.clientX - r.left) / r.width, 0, 1), v = clamp(1 - (e.clientY - r.top) / r.height, 0, 1);
      setPickerDraftFromHsv(pickerDraft.h, s, v); applyPickerPreview();
    }
    cpSv.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      svDragging = true; try { cpSv.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      setSvFromPointer(e); e.preventDefault();
    });
    cpSv.addEventListener('pointermove', e => { if (!svDragging) return; setSvFromPointer(e); e.preventDefault(); });
    function endSv(e) {
      if (!svDragging) return; svDragging = false;
      try { if (e && cpSv.hasPointerCapture(e.pointerId)) cpSv.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    cpSv.addEventListener('pointerup', endSv);
    cpSv.addEventListener('pointercancel', endSv);
    cpHue.addEventListener('input', () => { setPickerDraftFromHsv(Number(cpHue.value) || 0, pickerDraft.s, pickerDraft.v); applyPickerPreview(); });
    document.addEventListener('click', e => {
      if (!colorPop.hidden && !e.target.closest('#colorPop') && !e.target.closest('.paper-block') && !e.target.closest('.obj-color-more')) closeColorPicker(false);
    });
    mapTintRange.addEventListener('input', () => { state.mapTint = Number(mapTintRange.value) || 0; mapTintOut.textContent = `${state.mapTint}%`; render(); queueThumbs(); });

    // Карта: проекция, LOD и тайлы
    projSel.addEventListener('change', () => selectProjection(projSel.value));
    projSystem.addEventListener('change', () => setProjectionParam('system', projSystem.value));
    projZone.addEventListener('change', () => setProjectionParam('zone', projZone.value));
    projAutoZone.addEventListener('click', () => {
      const sys = (state.projection.params && state.projection.params.system) || 'utm';
      setProjectionParam('zone', Proj.zoneFor('utm', 12.5, sys));
    });
    projLon0.addEventListener('change', () => setProjectionParam('lon0', projLon0.value));
    projLat0.addEventListener('change', () => setProjectionParam('lat0', projLat0.value));
    projLat1.addEventListener('change', () => setProjectionParam('lat1', projLat1.value));
    projLat2.addEventListener('change', () => setProjectionParam('lat2', projLat2.value));
    tilesEnabled.addEventListener('change', () => {
      state.tiles.enabled = tilesEnabled.checked; invalidateTilePlan();
      if (state.tiles.enabled) tileManager.clear(); else tileManager.cancelPending && tileManager.cancelPending();
      updateTileStatus(tilePlanForView(state, getFrame(pageDims().w, pageDims().h, state)));
      scheduleRender(); if (state.tiles.enabled) queueTilesForView();
    });
    lodRange.addEventListener('input', () => {
      state.tiles.lod = clamp(Math.round(Number(lodRange.value) || 12), 6, 17);
      lodOut.textContent = `z${state.tiles.lod}`; invalidateTilePlan();
      queueTilesForView(); render();
    });
    gridMode.addEventListener('change', () => { state.grid.mode = gridMode.value; syncGridUI(); render(); });
    gridStyle.addEventListener('change', () => { state.grid.style = gridStyle.value; render(); });
    gridFormat.addEventListener('change', () => { state.grid.format = gridFormat.value; render(); });
    gridLabelPos.addEventListener('change', () => { state.grid.labels = gridLabelPos.value === 'all' ? 'all' : 'top-left'; render(); });
    gridStepLon.addEventListener('change', () => { state.grid.stepLon = clamp(Number(gridStepLon.value) || 0, 0, 30); gridStepLon.value = String(state.grid.stepLon); render(); });
    gridStepLat.addEventListener('change', () => { state.grid.stepLat = clamp(Number(gridStepLat.value) || 0, 0, 30); gridStepLat.value = String(state.grid.stepLat); render(); });
    gridStepMeters.addEventListener('change', () => {
      state.grid.stepMeters = clamp(Math.round(Number(gridStepMeters.value) || 50), 1, 500); gridStepMeters.value = String(state.grid.stepMeters); render();
    });
    gridRotation.addEventListener('input', () => {
      state.grid.rotation = clamp(Number(gridRotation.value) || 0, -90, 90); gridRotationOut.textContent = `${Math.round(state.grid.rotation)}°`; render();
    });

    // Координатная рамка
    frameLines.addEventListener('change', () => { state.frame.lines = clamp(Math.round(Number(frameLines.value) || 1), 1, 3); syncFrameUI(); render(); });
    frameColor.addEventListener('change', () => { state.frame.color = frameColor.value || ''; syncFrameUI(); render(); });
    frameMinute.addEventListener('change', () => { state.frame.minute = frameMinute.checked; syncFrameUI(); render(); });
    frameSubdiv.addEventListener('change', () => { state.frame.subdivisions = frameSubdiv.checked; render(); });
    frameCorners.addEventListener('change', () => { state.frame.corners = frameCorners.checked; render(); });
    frameLabelsAll.addEventListener('change', () => { state.frame.labels = frameLabelsAll.checked ? 'all' : 'top-left'; render(); });
    frameNeighbors.addEventListener('change', () => { state.frame.neighbors = frameNeighbors.checked; render(); });
    frameNomenclature.addEventListener('input', () => { state.frame.nomenclature = frameNomenclature.value; render(); });
    frameWidth.addEventListener('input', () => {
      state.frame.width = clamp(Number(frameWidth.value) || .5, .2, 2); frameWidthOut.textContent = `${fmtOne(state.frame.width)} мм`; render();
    });
    frameInset.addEventListener('input', () => {
      state.frame.inset = clamp(Number(frameInset.value) || 0, 0, 8); frameInsetOut.textContent = `${fmtOne(state.frame.inset)} мм`; render();
    });
    frameGap.addEventListener('input', () => {
      state.frame.gap = clamp(Number(frameGap.value) || 1.5, .8, 5); frameGapOut.textContent = `${fmtOne(state.frame.gap)} мм`; render();
    });

    // Лист
    formatSel.addEventListener('change', () => { state.format = formatSel.value; clampMarginsForPage(); syncSheetUI(); render(); syncObjectUI(); });
    dpiSel.addEventListener('change', () => { state.dpi = Number(dpiSel.value) || 300; updateMeta(); });
    $$('#orientSeg button').forEach(btn => btn.addEventListener('click', () => {
      if (state.orientation === btn.dataset.orient) return;
      state.orientation = btn.dataset.orient; clampMarginsForPage(); syncSheetUI(); render(); syncObjectUI();
    }));
    [['t', marginTop], ['r', marginRight], ['b', marginBottom], ['l', marginLeft]].forEach(([side, input]) => input.addEventListener('change', () => {
      const dims = pageDims(), horizontal = side === 'l' || side === 'r';
      const opp = side === 'l' ? state.margins.r : side === 'r' ? state.margins.l : side === 't' ? state.margins.b : state.margins.t;
      const allowed = Math.max(0, Math.min(100, Math.floor((horizontal ? dims.w : dims.h) * .72 - opp)));
      const v = clamp(Math.round(Number(input.value) || 0), 0, allowed);
      state.margins[side] = v; input.value = String(v); render(); syncObjectUI();
    }));
    shiftX.addEventListener('input', () => { state.map.x = Number(shiftX.value) || 0; syncMapSummary(); render(); });
    shiftY.addEventListener('input', () => { state.map.y = Number(shiftY.value) || 0; syncMapSummary(); render(); });
    mapScale.addEventListener('input', () => { state.map.scale = Number(mapScale.value) || 1; syncMapControls(); render(); });
    zoomInBtn.addEventListener('click', () => zoomStageStep(1));
    zoomOutBtn.addEventListener('click', () => zoomStageStep(-1));
    $('#resetMapBtn').addEventListener('click', () => { state.map = { x: 0, y: 0, scale: 1 }; syncMapControls(); render(); });
    resetLayoutBtn.addEventListener('click', () => {
      state.positions = {}; selected = null; hoverKey = null; guides = null; dragging = null;
      render(); syncObjectUI(); showToast('Объекты возвращены на места стиля');
    });

    // Подписи и координатная сетка
    titleInput.addEventListener('input', () => { state.title = titleInput.value; render(); queueThumbs(); if (selected === 'title') syncObjectUI(); });
    subtitleInput.addEventListener('input', () => { state.subtitle = subtitleInput.value; render(); queueThumbs(); if (selected === 'title') syncObjectUI(); });
    authorInput.addEventListener('input', () => { state.author = authorInput.value; render(); queueThumbs(); if (selected === 'title') syncObjectUI(); });
    coordGridToggle.addEventListener('change', () => { state.show.coordGrid = coordGridToggle.checked; render(); });
    coordFontRange.addEventListener('input', () => { state.coordFont = Number(coordFontRange.value) || 2.1; coordFontOut.textContent = `${fmtOne(state.coordFont)} мм`; render(); });
    coordFontFamilySel.addEventListener('change', () => { state.coordFontFamily = coordFontFamilySel.value; render(); });
    coordWeightSel.addEventListener('change', () => { state.coordWeight = Number(coordWeightSel.value) || 600; render(); });
    coordPlaceSeg.addEventListener('click', e => {
      const btn = e.target.closest('button[data-coord-place]'); if (!btn) return;
      state.coordPlace = btn.dataset.coordPlace; syncTextUI(); render();
    });
    coordOffsetX.addEventListener('input', () => {
      state.coordOffsetX = clamp(Number(coordOffsetX.value) || 0, -40, 40);
      coordOffsetXOut.textContent = `${fmtOne(state.coordOffsetX)} мм`; render();
    });
    coordOffsetY.addEventListener('input', () => {
      state.coordOffsetY = clamp(Number(coordOffsetY.value) || 0, -40, 40);
      coordOffsetYOut.textContent = `${fmtOne(state.coordOffsetY)} мм`; render();
    });

    // Чипы объектов на листе
    $$('.mx-chips [data-toggle]').forEach(btn => btn.addEventListener('click', () => {
      const key = btn.dataset.toggle;
      state.show[key] = !state.show[key];
      if (!state.show[key] && (key === 'title' || key === 'legend' || key === 'north' || key === 'scale') && selected === key) selected = null;
      syncChips(); render(); syncObjectUI();
    }));
    resetCropBtn.addEventListener('click', () => {
      state.crop = { l: 0, r: 0, t: 0, b: 0 }; render(); syncChips(); syncObjectUI(); showToast('Кадрирование карты сброшено');
    });

    // Настройки выбранного объекта
    objectPick.addEventListener('click', e => {
      const btn = e.target.closest('button[data-select]'); if (!btn || btn.disabled) return;
      selected = btn.dataset.select; hoverKey = null; guides = null; syncObjectUI(); render();
    });
    objRadius.addEventListener('input', () => {
      if (!selected || selected === 'north') return;
      state.radii[selected] = Number(objRadius.value) || 0; objRadiusOut.textContent = fmtRadius(state.radii[selected]); render();
    });
    objScaleRange.addEventListener('input', () => {
      if (!selected) return;
      applyObjectScale(selected, (Number(objScaleRange.value) || 100) / 100);
      const pct = Math.round(state.scales[selected] * 100); objScaleRange.value = String(pct); objScaleOut.textContent = `${pct}%`;
      render();
    });
    objX.addEventListener('change', commitObjectXY); objY.addEventListener('change', commitObjectXY);
    objVisible.addEventListener('change', () => {
      if (!selected || selected === 'watermark') return;
      state.show[selected] = objVisible.checked;
      syncChips(); render(); syncObjectUI();
    });
    objLock.addEventListener('change', () => { if (selected) { objCfg(selected).locked = objLock.checked; render(); } });
    const moveLayer = front => {
      if (!selected) return;
      const z = [...(state.zOrder || defaultZOrder())], i = z.indexOf(selected);
      if (i < 0) return;
      z.splice(i, 1); if (front) z.push(selected); else z.unshift(selected);
      state.zOrder = z; render(); syncObjectUI();
    };
    objFront.addEventListener('click', () => moveLayer(true));
    objBack.addEventListener('click', () => moveLayer(false));
    objAlignBtns.forEach(btn => btn.addEventListener('click', () => {
      if (!selected || !layout[selected] || !layout.F || !view) return;
      const b = layout[selected], F = layout.F;
      let x = b.x, y = b.y, a = btn.dataset.align;
      if (a === 'left') x = F.x; else if (a === 'hcenter') x = F.x + (F.w - b.w) / 2; else if (a === 'right') x = F.x + F.w - b.w;
      else if (a === 'top') y = F.y; else if (a === 'vcenter') y = F.y + (F.h - b.h) / 2; else if (a === 'bottom') y = F.y + F.h - b.h;
      x = clampAxis(x, b.w, view.w); y = clampAxis(y, b.h, view.h);
      state.positions[selected] = { x: x / view.w, y: y / view.h };
      render(); syncObjectUI();
    }));
    objFill.addEventListener('change', () => { if (selected) { objCfg(selected).fill = objFill.checked; render(); } });
    objBorder.addEventListener('change', () => { if (selected) { objCfg(selected).border = objBorder.checked; render(); } });
    objAccent.addEventListener('change', () => { if (selected) { objCfg(selected).accent = objAccent.checked; render(); } });
    objFontFamily.addEventListener('change', () => { if (!selected) return; objCfg(selected).font = objFontFamily.value; render(); syncObjectUI(); });
    objFontScale.addEventListener('input', () => {
      if (!selected) return;
      const v = clamp(Number(objFontScale.value) || 100, 70, 160);
      objCfg(selected).fontScale = v; objFontScaleOut.textContent = `Кегль ${v}%`; render(); syncObjectUI();
    });
    [['weight', objTitleWeight, 'change'], ['align', objTitleAlign, 'change'], ['italic', objTitleItalic, 'change'], ['upper', objTitleUpper, 'change'], ['showSub', objTitleSub, 'change'], ['showAuthor', objTitleAuthor, 'change']].forEach(([prop, input, ev]) => input.addEventListener(ev, () => {
      if (selected !== 'title') return;
      const cfg = objCfg('title');
      cfg[prop] = input.type === 'checkbox' ? input.checked : input.value;
      render(); syncObjectUI();
    }));
    objLegendDensity.addEventListener('change', () => { if (selected !== 'legend') return; objCfg('legend').density = objLegendDensity.value; render(); syncObjectUI(); });
    objLegendTitleScale.addEventListener('input', () => {
      if (selected !== 'legend') return;
      const v = clamp(Number(objLegendTitleScale.value) || 100, 70, 150);
      objCfg('legend').titleScale = v; objLegendTitleScaleOut.textContent = `${v}%`; render(); syncObjectUI();
    });
    const renderScaleSettings = () => {
      const sc = state.scaleCfg;
      if (!activeScaleUnits(state).length && sc.linear !== false) { scaleUnitKm.checked = true; }
      if (sc.linear !== false && !activeScaleUnits(state).length) sc.units = ['km'];
      render(); syncObjectUI();
    };
    scaleNumeric.addEventListener('change', () => { state.scaleCfg.numeric = scaleNumeric.checked; renderScaleSettings(); });
    scaleNamed.addEventListener('change', () => { state.scaleCfg.named = scaleNamed.checked; renderScaleSettings(); });
    scaleLinear.addEventListener('change', () => { state.scaleCfg.linear = scaleLinear.checked; renderScaleSettings(); });
    scaleTransverse.addEventListener('change', () => { state.scaleCfg.transverse = scaleTransverse.checked; renderScaleSettings(); });
    scaleManualDenom.addEventListener('change', () => {
      state.scaleCfg.manualDenom = clamp(Math.round(Number(scaleManualDenom.value) || 0), 0, 80000000); renderScaleSettings();
    });
    [[scaleUnitM, 'm'], [scaleUnitKm, 'km'], [scaleUnitFt, 'ft'], [scaleUnitMi, 'mi'], [scaleUnitNmi, 'nmi']].forEach(([input, key]) => input.addEventListener('change', () => {
      const set = new Set(activeScaleUnits(state));
      if (input.checked) set.add(key); else set.delete(key);
      state.scaleCfg.units = SCALE_UNIT_ORDER.filter(u => set.has(u));
      renderScaleSettings();
    }));
    objScaleStyle.addEventListener('change', () => { if (selected !== 'scale') return; objCfg('scale').barStyle = objScaleStyle.value; render(); });
    objScaleSegments.addEventListener('input', () => {
      if (selected !== 'scale') return;
      const v = clamp(Math.round(Number(objScaleSegments.value) || 3), 2, 8);
      objCfg('scale').segments = v; objScaleSegmentsOut.textContent = String(v); render();
    });
    objScaleLabels.addEventListener('change', () => { if (selected !== 'scale') return; objCfg('scale').labels = objScaleLabels.checked; render(); });
    objScaleTicks.addEventListener('change', () => { if (selected !== 'scale') return; objCfg('scale').ticks = objScaleTicks.checked; render(); });
    objNorthVariant.addEventListener('change', () => { if (selected !== 'north') return; objCfg('north').variant = objNorthVariant.value; render(); syncObjectUI(); });
    objNorthRing.addEventListener('change', () => { if (selected !== 'north') return; objCfg('north').ring = objNorthRing.checked; render(); });
    objNorthLetter.addEventListener('change', () => { if (selected !== 'north') return; objCfg('north').letter = objNorthLetter.checked; render(); });
    objNorthTrue.addEventListener('change', () => { state.northCfg.trueN = objNorthTrue.checked; render(); });
    objNorthMagnetic.addEventListener('change', () => { state.northCfg.magnetic = objNorthMagnetic.checked; render(); });
    objNorthGrid.addEventListener('change', () => { state.northCfg.gridN = objNorthGrid.checked; render(); });
    objNorthDiagram.addEventListener('change', () => { state.northCfg.diagram = objNorthDiagram.checked; render(); syncObjectUI(); });
    objNorthMag.addEventListener('change', () => {
      state.show.mag = objNorthMag.checked; syncChips(); render(); syncObjectUI();
    });
    objWatermarkLogo.addEventListener('input', () => {
      if (selected !== 'watermark') return;
      const v = clamp(Number(objWatermarkLogo.value) || 100, 70, 140);
      objCfg('watermark').logoScale = v; objWatermarkLogoOut.textContent = `${v}%`; render();
    });
    objReset.addEventListener('click', () => {
      if (!selected) return;
      const key = selected;
      delete state.positions[key]; state.scales[key] = 1;
      state.objStyles[key] = defaultObjStyles()[key];
      if (key !== 'north') state.radii[key] = defaultRadius(key);
      if (key === 'legend') { state.legendOrder = []; state.legendHidden = []; state.legendTitle = true; }
      if (key === 'scale') state.scaleCfg = { numeric: true, named: false, linear: true, transverse: false, units: ['km'], manualDenom: 0 };
      if (key === 'north') state.northCfg = { variant: 'auto', trueN: true, magnetic: true, gridN: false, diagram: false };
      guides = null; dragging = null; hoverKey = null; render(); syncObjectUI(); showToast('Объект сброшен');
    });
    legendTitleToggle.addEventListener('change', () => { state.legendTitle = legendTitleToggle.checked; render(); });
    legendItemsList.addEventListener('click', e => {
      const btn = e.target.closest('button[data-action]'); if (!btn) return;
      const action = btn.dataset.action, id = btn.dataset.id, all = getLegendModel(state).all;
      const hidden = new Set(state.legendHidden || []);
      if (action === 'toggle') { if (hidden.has(id)) hidden.delete(id); else hidden.add(id); state.legendHidden = [...hidden]; }
      else {
        const ids = all.map(s => s.id), i = ids.indexOf(id), j = action === 'up' ? i - 1 : i + 1;
        if (i < 0 || j < 0 || j >= ids.length) return;
        [ids[i], ids[j]] = [ids[j], ids[i]]; state.legendOrder = ids;
      }
      render(); syncObjectUI();
    });

    // Камера / обновить
    $('#cameraSeg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-camera]'); if (!btn || state.camera === btn.dataset.camera) return;
      state.camera = btn.dataset.camera; syncSegs();
      flashCapture('Захват вида…', () => showToast(state.camera === 'tilt' ? 'Вид с ракурса обновлён' : 'Вид сверху обновлён'));
    });
    $('#refreshBtn').addEventListener('click', () => flashCapture('Захват вида…', () => showToast('Вид обновлён')));

    // Пример карты
    demoSel.addEventListener('change', () => {
      if (state.demoLayer === demoSel.value) return;
      state.demoLayer = demoSel.value; state.legendOrder = []; state.legendHidden = [];
      invalidateTilePlan();
      syncSegs(); syncProjectionUI(); renderThumbs(); render(); syncObjectUI(); queueTilesForView();
    });
    mapSubTabs.addEventListener('click', e => {
      const btn = e.target.closest('button[data-map-sub]'); if (!btn) return;
      mapSubView = btn.dataset.mapSub; syncMapSubUI();
    });

    // Формат файла и скачивание
    $('#fileSeg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-file]'); if (!btn) return;
      state.file = btn.dataset.file; syncSegs();
    });
    downloadBtn.addEventListener('click', () => {
      if (downloadBusy) return;
      downloadBusy = true; const file = state.file, dims = pxDims(), fmt = state.format, orient = ORIENT_LABEL[state.orientation].toLowerCase(), dpi = state.dpi;
      downloadBtn.disabled = true; downloadBtn.textContent = `Рендер ${file}…`;
      setTimeout(() => {
        downloadBtn.disabled = false; downloadBtn.textContent = `Скачать ${file}`; downloadBusy = false;
        if (dialog.hidden) return;
        const detail = file === 'PDF' ? `${fmt}, ${orient} · ${dpi} dpi` : `${fmt}, ${orient} · ${dims.w} × ${dims.h} px`;
        showToast(`${file} · ${detail} — прототип не сохраняет файл`, 3400);
      }, 480);
    });

    // Закрытие / открытие
    $('#closeBtn').addEventListener('click', closeDialog);
    $('#cancelBtn').addEventListener('click', closeDialog);
    $('#reopenBtn').addEventListener('click', openDialog);
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (!colorPop.hidden) { closeColorPicker(false); e.preventDefault(); return; }
      if (!dialog.hidden) { closeDialog(); e.preventDefault(); }
    });

    // Верхняя панель прототипа
    themeBtn.addEventListener('click', () => {
      document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; updateThemeBtn();
    });
    $('#resetAllBtn').addEventListener('click', () => { resetDialog(); showToast('Прототип сброшен'); });

    window.addEventListener('resize', scheduleRender);
    window.addEventListener('resize', positionColorPop);
    $$('.mx-panel').forEach(panel => panel.addEventListener('scroll', positionColorPop));
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(scheduleRender).observe(stage);
  }

  // ---------------------------------------------------------------------------
  // Загрузка изображений и запуск
  // ---------------------------------------------------------------------------
  function preload() {
    const imgs = Promise.all(Object.entries(DEMO).map(([id, d]) => new Promise(resolve => {
      const img = new Image();
      img.onload = () => { images[id] = img; resolve(); };
      img.onerror = () => { images[id] = img; resolve(); };
      img.src = d.img;
    })));
    const logo = new Promise(resolve => {
      const img = new Image();
      img.onload = () => { logoImg = img; resolve(); };
      img.onerror = () => { logoImg = null; resolve(); };
      img.src = '../../brand/128.png';
    });
    return Promise.all([imgs, logo]);
  }

  window.__exportProto = {
    getState: () => JSON.parse(JSON.stringify(state)),
    getLayout: () => layout ? {
      F: layout.F, mapRect: layout.mapRect, cropRect: layout.cropRect, base: layout.base, legendPlan: layout.legendPlan,
      legend: layout.legend, title: layout.title, north: layout.north, scale: layout.scale, watermark: layout.watermark
    } : null,
    getSelected: () => selected,
    getHover: () => hoverKey,
    magDeclination: (lat, lon, year) => wmmDeclination(lat, lon, 0, year),
    magCenter: () => layout ? mapCenterDeclination(state, layout.F) : null,
    geoDate: () => ({ year: GEO_YEAR, label: GEO_DATE_LABEL }),
    pageToGeo: (x, y) => layout ? pageToGeo(state, layout.F, x, y) : null,
    geoToPage: (lon, lat) => layout ? geoToPage(state, layout.F, lon, lat) : null,
    getMapDebug: () => ({
      tilePlanKey, tileVersion, rasterKey: mapRasterCache.key, hasRaster: !!(mapRasterCache.canvas && mapRasterCache.canvas.width),
      mosaicKey: mosaicCache.key, tiles: tileManager.stats(),
      projection: state.projection, tileStatus: tileStatus ? tileStatus.textContent : ''
    })
  };

  preload().then(() => {
    buildColorSwatches();
    buildObjSwatches();
    setStyleInitialControls();
    bindEvents();
    syncControls();
    updateThemeBtn();
    renderThumbs();
    render();
    syncObjectUI();
  });
})();
