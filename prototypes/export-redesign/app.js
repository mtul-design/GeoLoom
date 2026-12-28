'use strict';
/* GeoLoom · прототип нового окна экспорта карты.
   Standalone-страница: не подключена к приложению, данные легенд и картинки — демонстрационные. */
(() => {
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

  function legendModel(demo) {
    if (demo === 'emodnet') return { sections: [{ kind: 'scale', caption: 'Глубина, м', stops: EMODNET_STOPS, ticks: EMODNET_TICKS }] };
    if (demo === 'temp2m') return {
      sections: [{ kind: 'scale', caption: 'Температура, °C', stops: WEATHER_TEMP_STOPS, ticks: [{ at: 0, label: '−40' }, { at: .235, label: '−20' }, { at: .47, label: '0' }, { at: .706, label: '20' }, { at: .941, label: '40' }] }]
    };
    if (demo === 'opentopo') return {
      sections: [
        { kind: 'symbol', shape: 'fill', color: '#8efd67', label: 'Лес' },
        { kind: 'symbol', shape: 'fill', color: '#84c5f4', label: 'Вода' },
        { kind: 'symbol', shape: 'line', color: '#a77d52', label: 'Горизонтали', width: 1.1 },
        { kind: 'symbol', shape: 'line', color: '#fdb548', label: 'Магистрали', width: 2.3 },
        { kind: 'symbol', shape: 'dash', color: '#5d5d5d', label: 'Тропы' }
      ]
    };
    return {
      sections: [
        { kind: 'row', label: 'Спутник · Sentinel-2', stops: [[0, '#2c6b4f'], [.45, '#b6a174'], [1, '#2c5f8f']] },
        { kind: 'scale', caption: 'Высоты, м', stops: [[0, '#3e7a4f'], [.35, '#a89c6e'], [.68, '#d8c7a2'], [1, '#f5f2e8']], ticks: [{ at: 0, label: '0' }, { at: .33, label: '1000' }, { at: .67, label: '2000' }, { at: 1, label: '3000' }] }
      ]
    };
  }

  // ---------------------------------------------------------------------------
  // Состояние
  // ---------------------------------------------------------------------------
  function defaultState() {
    return {
      style: 'atlas', demoLayer: 'satellite', format: 'A4', orientation: 'landscape', dpi: 300, margin: 12,
      title: 'Италия · Тирренское море', subtitle: 'Спутник Sentinel-2 · рельеф и глубины', author: 'GeoLoom · 29.12.2026',
      paper: null, legendRadius: STYLES.atlas.legend.radius,
      show: { frame: true, legend: true, scale: true, north: true, grid: false },
      camera: 'top', file: 'PNG', map: { x: 0, y: 0, scale: 1 }, positions: {}, view: 'style'
    };
  }
  let state = defaultState();
  let selected = null, guides = null, dragging = null, layout = null, view = null;
  let captureToken = 0, captureTimer = 0, toastTimer = 0, thumbsTimer = 0, renderRaf = 0, downloadBusy = false;
  const images = {};

  // ---------------------------------------------------------------------------
  // DOM refs
  // ---------------------------------------------------------------------------
  const dialog = $('#exportDialog'), closedPane = $('#closedPane'), stage = $('#previewStage'), canvas = $('#previewCanvas');
  const ctx = canvas.getContext('2d');
  const styleGrid = $('#styleGrid'), styleName = $('#styleName'), styleDesc = $('#styleDesc');
  const paperColor = $('#paperColor'), paperHex = $('#paperHex'), paperReset = $('#paperReset'), legendRadius = $('#legendRadius'), radiusOut = $('#radiusOut');
  const formatSel = $('#formatSel'), dpiSel = $('#dpiSel'), marginRange = $('#marginRange'), marginOut = $('#marginOut');
  const shiftX = $('#shiftX'), shiftY = $('#shiftY'), mapScale = $('#mapScale'), shiftXOut = $('#shiftXOut'), shiftYOut = $('#shiftYOut'), mapScaleOut = $('#mapScaleOut'), posSummary = $('#posSummary');
  const titleInput = $('#titleInput'), subtitleInput = $('#subtitleInput'), authorInput = $('#authorInput');
  const headMeta = $('#headMeta'), resetLayoutBtn = $('#resetLayoutBtn'), loadingOverlay = $('#loadingOverlay'), loadingText = $('#loadingText');
  const downloadBtn = $('#downloadBtn'), toast = $('#toast'), themeBtn = $('#themeBtn');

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
  function getFrame(W, H, st = state) {
    const m = clamp(Number(st.margin) || 12, 3, Math.min(W, H) / 3);
    return { x: m, y: m, w: W - 2 * m, h: H - 2 * m };
  }
  function placeDefault(code, w, h, F, W, H, bottomPad = 5.2) {
    const pad = 5.2;
    const x = code.includes('l') ? F.x + pad : code.includes('r') ? F.x + F.w - pad - w : F.x + (F.w - w) / 2;
    const y = code[0] === 't' ? F.y + pad : code[0] === 'b' ? F.y + F.h - bottomPad - h : F.y + (F.h - h) / 2;
    return { x, y, w, h };
  }
  function clampAxis(pos, size, total, margin) {
    const safe = total - 2 * margin;
    if (size >= safe) return clamp(pos, 0, Math.max(0, total - size));
    return clamp(pos, margin, total - margin - size);
  }
  function placeBox(key, w, h, F, W, H, st, stateRef) {
    const bottomPad = (key === 'legend' || key === 'scale') ? 9.8 : 5.2;
    const def = placeDefault(st.pos[key], w, h, F, W, H, bottomPad);
    const p = stateRef.positions && stateRef.positions[key];
    if (!p) return def;
    const x = clampAxis(p.x * W, w, W, stateRef.margin);
    const y = clampAxis(p.y * H, h, H, stateRef.margin);
    return { x, y, w, h };
  }
  function mapMetrics(st, W, H, stateRef) {
    const F = getFrame(W, H, st), img = images[stateRef.demoLayer];
    const iw = (img && img.naturalWidth) || 480, ih = (img && img.naturalHeight) || 365;
    const base = Math.max(F.w / iw, F.h / ih) * stateRef.map.scale;
    const dw = iw * base, dh = ih * base, slackX = dw - F.w, slackY = dh - F.h;
    return {
      img, iw, ih, F, dw, dh, slackX, slackY,
      dx: F.x + (F.w - dw) / 2 + (stateRef.map.x / 100) * (slackX / 2),
      dy: F.y + (F.h - dh) / 2 + (stateRef.map.y / 100) * (slackY / 2)
    };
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

  function drawMap(c, W, H, st, stateRef, mini = false) {
    const F = getFrame(W, H, stateRef);
    const img = images[stateRef.demoLayer];
    const radius = st.mapRadius * (mini ? .55 : 1);
    c.save(); roundRectPath(c, F.x, F.y, F.w, F.h, radius); c.clip();
    c.fillStyle = '#10252c'; c.fillRect(F.x, F.y, F.w, F.h);
    if (img && img.complete && img.naturalWidth) {
      const base = Math.max(F.w / img.naturalWidth, F.h / img.naturalHeight) * (mini ? 1 : stateRef.map.scale);
      const dw = img.naturalWidth * base, dh = img.naturalHeight * base;
      const dx = F.x + (F.w - dw) / 2 + (mini ? 0 : (stateRef.map.x / 100) * (Math.max(0, dw - F.w) / 2));
      const dy = F.y + (F.h - dh) / 2 + (mini ? 0 : (stateRef.map.y / 100) * (Math.max(0, dh - F.h) / 2));
      c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
      if (st.filter && st.filter !== 'none') c.filter = st.filter;
      c.drawImage(img, dx, dy, dw, dh);
      c.filter = 'none';
    } else {
      const g = c.createLinearGradient(F.x, F.y, F.x + F.w, F.y + F.h);
      g.addColorStop(0, '#1b3d44'); g.addColorStop(1, '#0f2630'); c.fillStyle = g; c.fillRect(F.x, F.y, F.w, F.h);
      c.fillStyle = 'rgba(255,255,255,.6)'; c.font = fontStr(500, 4, SANS); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('Пример карты загружается…', F.x + F.w / 2, F.y + F.h / 2);
    }
    if (st.overlay) { c.fillStyle = st.overlay; c.fillRect(F.x, F.y, F.w, F.h); }
    if (st.gridAlpha > 0) {
      c.strokeStyle = st.gridColor; c.lineWidth = .22;
      for (let i = 1; i < 6; i++) { const x = F.x + F.w * i / 6; c.beginPath(); c.moveTo(x, F.y); c.lineTo(x, F.y + F.h); c.stroke(); }
      for (let j = 1; j < 4; j++) { const y = F.y + F.h * j / 4; c.beginPath(); c.moveTo(F.x, y); c.lineTo(F.x + F.w, y); c.stroke(); }
    }
    if (st.frameKind === 'engraving') {
      const vg = c.createRadialGradient(F.x + F.w * .5, F.y + F.h * .46, Math.min(F.w, F.h) * .3, F.x + F.w * .5, F.y + F.h * .5, Math.max(F.w, F.h) * .64);
      vg.addColorStop(0, 'rgba(72,51,34,0)'); vg.addColorStop(1, 'rgba(72,51,34,.24)'); c.fillStyle = vg; c.fillRect(F.x, F.y, F.w, F.h);
    } else if (st.frameKind === 'dark') {
      const vg = c.createRadialGradient(F.x + F.w * .5, F.y + F.h * .45, Math.min(F.w, F.h) * .3, F.x + F.w * .5, F.y + F.h * .5, Math.max(F.w, F.h) * .65);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.38)'); c.fillStyle = vg; c.fillRect(F.x, F.y, F.w, F.h);
    }
    c.restore();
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

  // ---------- Заголовок ----------
  function measureTitle(c, st, stateRef, maxW) {
    const t = stateRef.title.trim(), sub = stateRef.subtitle.trim(), author = stateRef.author.trim();
    if (!t && !sub && !author) return null;
    const cfg = st.title, padX = cfg.padX, padY = cfg.padY;
    const innerMax = Math.max(16, maxW - 2 * padX);
    let titleLines = [], subLines = [], authorLines = [], titleFont = '', subFont = '', authorFont = '';
    const widths = {};
    function prep(text, font, upper, maxLines) {
      if (!text) return [];
      c.font = font; widths[font] = widths[font] || {};
      return wrapLines(c, upper ? text.toUpperCase() : text, innerMax, maxLines);
    }
    if (t) { titleFont = fontStr(cfg.weight, cfg.size, cfg.font); titleLines = prep(t, titleFont, cfg.upper, 2); }
    if (sub) { subFont = fontStr(cfg.subWeight, cfg.subSize, cfg.subFont, cfg.subItalic); subLines = prep(sub, subFont, cfg.subUpper, 2); }
    if (author) { authorFont = fontStr(500, cfg.authorSize, MONO); authorLines = prep(author, authorFont, false, 2); }
    const lines = [];
    for (const [list, font] of [[titleLines, titleFont], [subLines, subFont], [authorLines, authorFont]]) {
      if (!list.length || !font) continue;
      c.font = font; for (const line of list) lines.push(c.measureText(line).width);
    }
    const naturalW = lines.length ? Math.max(...lines) : 0;
    const maxCardW = Math.max(24, Math.min(maxW, cfg.maxW));
    const cardW = clamp(naturalW + 2 * padX, Math.min(cfg.minW, maxCardW), maxCardW);
    const titleLH = cfg.size * 1.12, subLH = cfg.subSize * 1.24, authorLH = cfg.authorSize * 1.32;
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

  function drawTitle(c, box, info, st) {
    if (!box || !info) return;
    const cfg = st.title, r = Math.min(cfg.radius || 0, box.w / 2, box.h / 2);
    drawPanel(c, box.x, box.y, box.w, box.h, { fill: cfg.bg, border: cfg.border, bw: cfg.bw, radius: r });
    if (cfg.accent === 'double') {
      c.save(); c.strokeStyle = cfg.accentColor || cfg.border; c.lineWidth = .16;
      roundRectPath(c, box.x + 1.15, box.y + 1.15, Math.max(0, box.w - 2.3), Math.max(0, box.h - 2.3), Math.max(0, r - 1.15)); c.stroke(); c.restore();
    }
    if (cfg.accent === 'bar') {
      c.fillStyle = cfg.accentColor || st.accent;
      roundRectPath(c, box.x + 1.5, box.y + cfg.padY - .2, cfg.accentW, box.h - 2 * cfg.padY + .4, Math.min(.5, cfg.accentW / 2)); c.fill();
    } else if (cfg.accent === 'top') {
      c.fillStyle = cfg.accentColor || st.accent;
      roundRectPath(c, box.x + 1.3, box.y + 1.15, box.w - 2.6, cfg.accentW, Math.min(.4, cfg.accentW / 2)); c.fill();
    } else if (cfg.accent === 'banner') {
      c.fillStyle = cfg.accentColor || st.ink;
      c.fillRect(box.x + 1.5, box.y + 1.2, box.w - 3.0, cfg.accentW);
      c.fillRect(box.x + 1.5, box.y + box.h - 1.2 - cfg.accentW, box.w - 3.0, cfg.accentW);
      c.fillStyle = st.accent; c.fillRect(box.x + 1.5, box.y + 1.2 + cfg.accentW + .28, box.w - 3.0, .16);
    }
    const centered = cfg.layout === 'center';
    const tx = centered ? box.x + box.w / 2 : box.x + cfg.padX;
    c.save(); c.textAlign = centered ? 'center' : 'left'; c.textBaseline = 'top';
    if (info.titleFont) {
      c.font = info.titleFont; c.fillStyle = st.ink;
      let y = box.y + info.titleTop;
      for (const line of info.titleLines) { c.fillText(fitText(c, line, box.w - 2 * cfg.padX), tx, y); y += info.titleLH; }
    }
    if (info.ruleY != null) {
      const rx1 = box.x + cfg.padX, rx2 = box.x + box.w - cfg.padX;
      c.strokeStyle = cfg.accentColor || st.accent; c.lineWidth = .3; c.beginPath(); c.moveTo(rx1, box.y + info.ruleY); c.lineTo(rx2, box.y + info.ruleY); c.stroke();
      c.strokeStyle = hexToRgba(st.ink, .5); c.lineWidth = .14; c.beginPath(); c.moveTo(rx1, box.y + info.ruleY + .65); c.lineTo(rx2, box.y + info.ruleY + .65); c.stroke();
    }
    if (info.subTop != null) {
      c.font = info.subFont; c.fillStyle = st.ink;
      let y = box.y + info.subTop;
      for (const line of info.subLines) { c.fillText(fitText(c, line, box.w - 2 * cfg.padX), tx, y); y += info.subLH; }
    }
    if (info.metaRuleY != null) {
      c.strokeStyle = hexToRgba(st.ink, .5); c.lineWidth = .2; c.beginPath(); c.moveTo(box.x + cfg.padX, box.y + info.metaRuleY); c.lineTo(box.x + box.w - cfg.padX, box.y + info.metaRuleY); c.stroke();
    }
    if (info.authorTop != null) {
      c.font = info.authorFont; c.fillStyle = st.muted;
      let y = box.y + info.authorTop;
      for (const line of info.authorLines) { c.fillText(fitText(c, line, box.w - 2 * cfg.padX), tx, y); y += info.authorLH; }
    }
    c.restore();
  }

  // ---------- Легенда ----------
  const LEGEND_BASE_W = 62, LEGEND_PAD_X = 4.4, LEGEND_PAD_Y = 3.4;
  function buildLegendPlan(st, model) {
    const L = st.legend, titleH = L.titleS * 1.15;
    let cy = LEGEND_PAD_Y + titleH + 1.6;
    const items = [];
    for (let i = 0; i < model.sections.length; i++) {
      const sec = model.sections[i], item = { ...sec, y: cy };
      if (sec.kind === 'row') { items.push(item); cy += 4.6; if (i < model.sections.length - 1 && model.sections[i + 1].kind !== 'symbol') cy += 1.2; }
      else if (sec.kind === 'symbol') { items.push(item); cy += 4.1; }
      else if (sec.kind === 'scale') { items.push(item); cy += 2.9 + .6 + 3.0 + 4.1; if (i < model.sections.length - 1) cy += 1.4; }
    }
    return { W: LEGEND_BASE_W, H: cy + LEGEND_PAD_Y, items, titleH };
  }
  function drawLegend(c, box, plan, st, stateRef) {
    if (!box || !plan) return;
    const L = st.legend, radius = clamp(Number(stateRef.legendRadius) || 0, 0, Math.min(box.w, box.h) / 2), k = box.w / LEGEND_BASE_W;
    c.save();
    roundRectPath(c, box.x, box.y, box.w, box.h, radius); c.fillStyle = L.bg; c.fill(); c.clip();
    c.translate(box.x, box.y); c.scale(k, k);
    if (L.accent === 'top') { c.fillStyle = L.accentColor || st.accent; c.fillRect(1.3, 1.15, LEGEND_BASE_W - 2.6, L.accentW); }
    else if (L.accent === 'bar') { c.fillStyle = L.accentColor || st.accent; c.fillRect(1.3, 1.5, L.accentW, plan.H - 3.0); }
    c.textBaseline = 'top'; c.textAlign = 'left';
    c.font = fontStr(L.titleW, L.titleS, L.titleFont); c.fillStyle = st.ink;
    c.fillText(fitText(c, L.titleUpper ? 'ЛЕГЕНДА' : 'Легенда', LEGEND_BASE_W - 2 * LEGEND_PAD_X), LEGEND_PAD_X, LEGEND_PAD_Y);
    if (L.accent === 'double') {
      c.strokeStyle = L.accentColor || L.border; c.lineWidth = .28;
      c.beginPath(); c.moveTo(LEGEND_PAD_X, LEGEND_PAD_Y + plan.titleH + .8); c.lineTo(LEGEND_BASE_W - LEGEND_PAD_X, LEGEND_PAD_Y + plan.titleH + .8); c.stroke();
      c.strokeStyle = hexToRgba(st.ink, .35); c.lineWidth = .12;
      c.beginPath(); c.moveTo(LEGEND_PAD_X, LEGEND_PAD_Y + plan.titleH + 1.15); c.lineTo(LEGEND_BASE_W - LEGEND_PAD_X, LEGEND_PAD_Y + plan.titleH + 1.15); c.stroke();
    }
    const innerW = LEGEND_BASE_W - 2 * LEGEND_PAD_X;
    for (const item of plan.items) {
      if (item.kind === 'row') {
        const sx = LEGEND_PAD_X, sy = item.y + .35, sw = 5.6, sh = 3.6;
        if (item.stops) { gradientBar(c, sx, sy, sw, sh, item.stops, .6); c.strokeStyle = hexToRgba(st.ink, .28); c.lineWidth = .2; roundRectPath(c, sx, sy, sw, sh, .6); c.stroke(); }
        else { c.fillStyle = item.color || st.accent; c.fillRect(sx, sy, sw, sh); }
        c.font = fontStr(L.bodyW, L.bodyS, L.bodyFont); c.fillStyle = st.ink; c.textBaseline = 'middle';
        c.fillText(fitText(c, item.label, innerW - 7.2), sx + 7.0, sy + sh / 2 + .1);
        c.textBaseline = 'top';
      } else if (item.kind === 'symbol') {
        const cy2 = item.y + 2.15, lx = LEGEND_PAD_X, ex = LEGEND_PAD_X + 7.0;
        if (item.shape === 'fill') {
          c.fillStyle = item.color; roundRectPath(c, lx + .4, cy2 - 1.65, 6.2, 3.3, .6); c.fill();
          c.strokeStyle = hexToRgba(st.ink, .22); c.lineWidth = .18; c.stroke();
        } else {
          c.strokeStyle = item.color; c.lineWidth = item.width || 1.5; c.lineCap = 'round';
          if (item.shape === 'dash') { c.setLineDash([1.4, 1.0]); c.beginPath(); c.moveTo(lx, cy2); c.lineTo(ex, cy2); c.stroke(); c.setLineDash([]); }
          else { c.beginPath(); c.moveTo(lx, cy2); c.lineTo(ex, cy2); c.stroke(); }
          c.lineCap = 'butt';
        }
        c.font = fontStr(L.bodyW, L.bodyS, L.bodyFont); c.fillStyle = st.ink; c.textBaseline = 'middle';
        c.fillText(fitText(c, item.label, innerW - 9.0), ex + 2.0, cy2 + .1); c.textBaseline = 'top';
      } else if (item.kind === 'scale') {
        c.font = fontStr(600, L.bodyS + .05, L.bodyFont); c.fillStyle = st.ink; c.textBaseline = 'top';
        c.fillText(fitText(c, item.caption, innerW), LEGEND_PAD_X, item.y);
        const by = item.y + 3.5, bh = 3.0;
        gradientBar(c, LEGEND_PAD_X, by, innerW, bh, item.stops, .9);
        c.strokeStyle = hexToRgba(st.ink, .24); c.lineWidth = .2; roundRectPath(c, LEGEND_PAD_X, by, innerW, bh, .9); c.stroke();
        c.font = fontStr(500, L.tickS, L.tickFont); c.fillStyle = st.muted; c.strokeStyle = hexToRgba(st.ink, .35); c.lineWidth = .18;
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
    if (L.accent === 'double') {
      c.save(); c.strokeStyle = hexToRgba(L.accentColor || L.border, .7); c.lineWidth = .16;
      roundRectPath(c, box.x + 1.1, box.y + 1.1, Math.max(0, box.w - 2.2), Math.max(0, box.h - 2.2), Math.max(0, radius - 1.1)); c.stroke(); c.restore();
    }
    c.save(); c.strokeStyle = L.border; c.lineWidth = L.bw; roundRectPath(c, box.x, box.y, box.w, box.h, radius); c.stroke(); c.restore();
  }

  // ---------- Север ----------
  function drawNorth(c, box, st) {
    if (!box) return;
    const kind = st.frameKind, cx = box.x + box.w / 2, cy = box.y + 12.1, r = 6.35;
    const ink = st.ink, accent = st.accent, accent2 = st.accent2 || st.accent;
    const circle = (fill, stroke, lw) => { c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); } };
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
      c.beginPath(); c.arc(cx, cy, .95, 0, Math.PI * 2); c.fillStyle = st.paper; c.fill(); c.strokeStyle = colA; c.lineWidth = .16; c.stroke();
    };
    let nColor = ink, nFont = fontStr(700, 2.55, SANS);
    c.save();
    if (kind === 'hair') { circle('rgba(255,255,255,.92)', 'rgba(23,33,43,.25)', .25); arrow(ink, accent); }
    else if (kind === 'atlas') { circle('rgba(247,242,231,.92)', ink, .32); c.save(); c.beginPath(); c.arc(cx, cy, r - 1.15, 0, Math.PI * 2); c.strokeStyle = hexToRgba(ink, .45); c.lineWidth = .16; c.stroke(); c.restore(); star(4.6, ink, accent); nFont = fontStr(700, 2.7, SERIF); }
    else if (kind === 'military') { circle('rgba(246,241,223,.94)', ink, .36); c.strokeStyle = ink; c.lineWidth = .24; c.beginPath(); for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { c.moveTo(cx + dx * (r - .3), cy + dy * (r - .3)); c.lineTo(cx + dx * (r + 1.25), cy + dy * (r + 1.25)); } c.stroke(); arrow(ink, accent); nFont = fontStr(700, 2.65, COND); }
    else if (kind === 'swiss') { circle('rgba(250,250,246,.94)', accent, .32); arrow(ink, accent, 4.5, 2.1, 1.55); c.strokeStyle = accent; c.lineWidth = .22; c.beginPath(); c.moveTo(cx - 2.6, cy + 3.5); c.lineTo(cx + 2.6, cy + 3.5); c.stroke(); nFont = fontStr(700, 2.45, SANS); nColor = accent; }
    else if (kind === 'marine') { circle('rgba(244,250,251,.92)', accent, .34); c.save(); c.beginPath(); c.arc(cx, cy, r - 1.15, 0, Math.PI * 2); c.strokeStyle = accent2; c.lineWidth = .2; c.stroke(); c.restore(); star(4.7, accent, accent2); nFont = fontStr(700, 2.7, SERIF); nColor = accent; }
    else if (kind === 'engineering') { circle('rgba(255,255,255,.95)', ink, .3); c.strokeStyle = hexToRgba(ink, .35); c.lineWidth = .17; c.beginPath(); c.moveTo(cx - r, cy); c.lineTo(cx + r, cy); c.moveTo(cx, cy - r); c.lineTo(cx, cy + r); c.stroke(); arrow(ink, '#8a8a8a', 4.3, 2.0, 1.5); nFont = fontStr(600, 2.35, MONO); }
    else if (kind === 'science') { circle('rgba(255,255,255,.94)', accent, .3); arrow(accent, accent2, 4.45, 2.05, 1.6); nFont = fontStr(700, 2.4, SANS); nColor = accent; }
    else if (kind === 'engraving') { circle('rgba(239,224,193,.92)', ink, .32); c.save(); c.beginPath(); c.arc(cx, cy, r - 1.1, 0, Math.PI * 2); c.strokeStyle = hexToRgba(ink, .5); c.lineWidth = .16; c.stroke(); c.restore(); star(4.55, ink, accent); nFont = fontStr(700, 2.7, SERIF); }
    else if (kind === 'dark') { circle('rgba(31,38,43,.94)', hexToRgba(ink, .38), .3); arrow(accent, ink, 4.5, 2.1, 1.65); nFont = fontStr(700, 2.45, SANS); }
    else if (kind === 'poster') { circle(accent, ink, .48); arrow('#fff8ec', ink, 4.35, 2.05, 1.75); nFont = fontStr(800, 2.65, SANS); }
    c.font = nFont; c.textAlign = 'center'; c.textBaseline = 'top'; c.fillStyle = nColor;
    c.fillText('N', cx, box.y + 1.35);
    c.restore();
  }

  // ---------- Масштабная линейка ----------
  function drawScale(c, box, st) {
    if (!box) return;
    const k = box.w / 54;
    c.save(); c.translate(box.x, box.y); c.scale(k, k);
    const S = st.scale;
    drawPanel(c, 0, 0, 54, 12, { fill: S.bg, border: S.border, bw: S.bw, radius: S.radius });
    const bx = 4.5, by = 4.25, bw = 45, bh = 2.65, seg = bw / 3;
    for (let i = 0; i < 3; i++) { c.fillStyle = i % 2 === 0 ? S.on : S.off; c.fillRect(bx + i * seg, by, seg, bh); }
    c.strokeStyle = S.border || hexToRgba(S.text, .55); c.lineWidth = .22; c.strokeRect(bx, by, bw, bh);
    c.font = fontStr(S.weight, 2.05, S.font); c.fillStyle = S.text; c.textBaseline = 'top';
    const labels = ['0', '10', '20', '30 км'];
    for (let i = 0; i < labels.length; i++) {
      const x = bx + i * seg;
      c.textAlign = i === 0 ? 'left' : i === labels.length - 1 ? 'right' : 'center';
      c.fillText(labels[i], x, by + bh + 1.35);
    }
    c.restore();
  }

  // ---------- Атрибуция ----------
  function drawAttribution(c, F, st, stateRef, paper) {
    const text = (DEMO[stateRef.demoLayer] || DEMO.satellite).attrib;
    const font = fontStr(500, 1.9, SANS);
    c.save(); c.font = font;
    const tw = Math.min(c.measureText(text).width, F.w - 11.0), h = 3.55, w = tw + 4.4;
    const x = F.x + 3.1, y = F.y + F.h - h - 2.8;
    const bg = st.dark ? 'rgba(12,17,21,.74)' : hexToRgba(paper, .84);
    const border = st.dark ? 'rgba(255,255,255,.16)' : hexToRgba(st.ink, .14);
    const radius = st.frameKind === 'engineering' || st.frameKind === 'poster' || st.frameKind === 'military' ? .2 : 1.0;
    drawPanel(c, x, y, w, h, { fill: bg, border, bw: .18, radius });
    c.fillStyle = st.dark ? st.ink : st.ink; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(fitText(c, text, tw), x + 2.2, y + h / 2 + .05);
    c.restore();
  }

  // ---------- Сетка привязки ----------
  function drawSnapGrid(c, W, H) {
    c.save(); c.fillStyle = 'rgba(112,168,255,.58)';
    for (let y = 0; y <= H + .01; y += 5) for (let x = 0; x <= W + .01; x += 5) { c.beginPath(); c.arc(x, y, .23, 0, Math.PI * 2); c.fill(); }
    c.restore();
  }

  // ---------- Полная отрисовка страницы ----------
  function drawPage(c, W, H, stateRef, opts = {}) {
    const st = STYLES[stateRef.style] || STYLES.atlas;
    const paper = stateRef.paper || st.paper;
    const F = getFrame(W, H, stateRef);
    c.save();
    c.fillStyle = paper; c.fillRect(0, 0, W, H);
    drawPaperDecor(c, W, H, st, paper);
    drawMap(c, W, H, st, stateRef, !!opts.mini);
    if (!opts.mini && stateRef.show.frame) drawFrame(c, st, F, W, H);
    if (!opts.mini && stateRef.show.grid) drawSnapGrid(c, W, H);
    const model = legendModel(stateRef.demoLayer);
    const legendWidth = clamp(W * .23, 44, 62);
    const legendPlan = buildLegendPlan(st, model);
    const legendH = legendPlan.H * (legendWidth / LEGEND_BASE_W);
    const titleMaxW = Math.min(st.title.maxW, Math.max(60, F.w - 12));
    const titleInfo = measureTitle(c, st, stateRef, titleMaxW);
    const lay = { st, paper, F, map: null, legendPlan, objects: {} };
    const legendBox = placeBox('legend', legendWidth, legendH, F, W, H, st, stateRef);
    const northBox = placeBox('north', 18, 21, F, W, H, st, stateRef);
    const scaleBox = placeBox('scale', 54, 12, F, W, H, st, stateRef);
    let titleBox = null;
    if (titleInfo) {
      titleBox = placeBox('title', titleInfo.cardW, titleInfo.cardH, F, W, H, st, stateRef);
      lay.titleInfo = titleInfo;
    }
    lay.objects = { title: titleBox, legend: stateRef.show.legend ? legendBox : null, north: stateRef.show.north ? northBox : null, scale: stateRef.show.scale ? scaleBox : null };
    lay.F = F;
    if (lay.objects.legend) drawLegend(c, lay.objects.legend, legendPlan, st, stateRef);
    if (lay.objects.scale) drawScale(c, lay.objects.scale, st);
    if (lay.objects.north) drawNorth(c, lay.objects.north, st);
    if (lay.objects.title) drawTitle(c, lay.objects.title, titleInfo, st);
    if (!opts.mini) drawAttribution(c, F, st, stateRef, paper);
    lay.objects.title = lay.objects.title || null;
    lay.objects.legend = lay.objects.legend || null; lay.objects.north = lay.objects.north || null; lay.objects.scale = lay.objects.scale || null;
    lay.title = lay.objects.title; lay.legend = lay.objects.legend; lay.north = lay.objects.north; lay.scale = lay.objects.scale;
    c.restore();
    return lay;
  }

  function drawSelection(c, box, key, st) {
    const names = { title: 'заголовок', legend: 'легенда', north: 'север', scale: 'масштаб' };
    c.save();
    c.strokeStyle = '#7fb8ff'; c.lineWidth = .32; c.setLineDash([1.6, 1.2]);
    roundRectPath(c, box.x - 1.0, box.y - 1.0, box.w + 2.0, box.h + 2.0, 2.0); c.stroke();
    c.setLineDash([]);
    const tag = names[key] || key, f = fontStr(600, 2.25, SANS);
    c.font = f; const tw = c.measureText(tag).width + 2.4, th = 4.2;
    const tx = clamp(box.x - 1.0, 1.2, Math.max(1.2, (view ? view.w : 297) - tw - 1.2));
    let ty = box.y - th - 2.2; if (ty < 1.2) ty = box.y + 1.6;
    c.fillStyle = 'rgba(22,40,61,.94)'; roundRectPath(c, tx, ty, tw, th, 1.3); c.fill();
    c.strokeStyle = hexToRgba('#7fb8ff', .55); c.lineWidth = .22; c.stroke();
    c.fillStyle = '#eaf4ff'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(tag, tx + 1.2, ty + th / 2 + .1);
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
      if (st.filter && st.filter !== 'none') c.filter = st.filter;
      c.drawImage(img, F.x + (F.w - dw) / 2, F.y + (F.h - dh) / 2, dw, dh); c.filter = 'none';
    }
    if (st.overlay) { c.fillStyle = st.overlay; c.fillRect(F.x, F.y, F.w, F.h); }
    if (st.gridAlpha > 0) {
      c.strokeStyle = st.gridColor; c.lineWidth = .22;
      for (let i = 1; i < 4; i++) { const x = F.x + F.w * i / 4; c.beginPath(); c.moveTo(x, F.y); c.lineTo(x, F.y + F.h); c.stroke(); }
      for (let j = 1; j < 3; j++) { const y = F.y + F.h * j / 3; c.beginPath(); c.moveTo(F.x, y); c.lineTo(F.x + F.w, y); c.stroke(); }
    }
    if (st.frameKind === 'engraving' || st.frameKind === 'dark') {
      const vg = c.createRadialGradient(F.x + F.w * .5, F.y + F.h * .45, 28, F.x + F.w * .5, F.y + F.h * .5, 85);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, st.frameKind === 'engraving' ? 'rgba(72,51,34,.3)' : 'rgba(0,0,0,.4)');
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
    const model = legendModel(stateRef.demoLayer);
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

    // Миниатюрная строка атрибуции.
    c.fillStyle = st.dark ? 'rgba(12,17,21,.7)' : hexToRgba(paper, .82);
    roundRectPath(c, F.x + 2.0, F.y + F.h - 4.4, 30, 2.7, .6); c.fill();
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
  function render() {
    if (!dialog || dialog.hidden) return;
    const stageRect = stage.getBoundingClientRect();
    if (stageRect.width < 80 || stageRect.height < 80) return;
    const dims = pageDims(), aspect = dims.w / dims.h;
    const availW = Math.max(80, stageRect.width - 20), availH = Math.max(80, stageRect.height - 20);
    let cssW = availW, cssH = cssW / aspect;
    if (cssH > availH) { cssH = availH; cssW = cssH * aspect; }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.style.width = `${cssW.toFixed(2)}px`; canvas.style.height = `${cssH.toFixed(2)}px`;
    const bw = Math.max(1, Math.round(cssW * dpr)), bh = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, bw, bh);
    ctx.setTransform(bw / dims.w, 0, 0, bh / dims.h, 0, 0);
    const lay = drawPage(ctx, dims.w, dims.h, state);
    layout = lay; view = dims;
    const st = STYLES[state.style];
    if (selected && lay[selected]) drawSelection(ctx, lay[selected], selected, st);
    if (guides) drawGuides(ctx, guides, dims.w, dims.h);
    resetLayoutBtn.hidden = Object.keys(state.positions).length === 0;
    updateMeta(); syncMapSummary();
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
  function inBox(p, b, tol = 0) { return !!b && p.x >= b.x - tol && p.x <= b.x + b.w + tol && p.y >= b.y - tol && p.y <= b.y + b.h + tol; }
  function hitObject(p) {
    if (!layout) return null;
    for (const key of ['title', 'north', 'scale', 'legend']) {
      const b = layout[key];
      if (b && inBox(p, b, 1.1)) return key;
    }
    return null;
  }
  function updateCursor(p) {
    if (dragging) { canvas.style.cursor = 'grabbing'; return; }
    if (!layout) { canvas.style.cursor = 'default'; return; }
    canvas.style.cursor = hitObject(p) ? 'grab' : inside(p, layout.F) ? 'grab' : 'default';
  }

  // ---------- Перетаскивание и привязка ----------
  function snapAxis(raw, size, guideList, gridOn) {
    let best = null;
    for (const c of guideList) { const d = Math.abs(raw - c.pos); if (d <= 2.2 && (!best || d < best.d)) best = { pos: c.pos, guide: c.guide, d }; }
    if (best) return best;
    if (gridOn) return { pos: Math.round(raw / 5) * 5, guide: null };
    return { pos: raw, guide: null };
  }
  function guideCandidates(pageW, pageH, F, w, h, margin) {
    return {
      x: [
        { pos: F.x, guide: F.x }, { pos: F.x + F.w - w, guide: F.x + F.w }, { pos: F.x + (F.w - w) / 2, guide: F.x + F.w / 2 },
        { pos: pageW / 2 - w / 2, guide: pageW / 2 }, { pos: margin, guide: margin }, { pos: pageW - margin - w, guide: pageW - margin }
      ],
      y: [
        { pos: F.y, guide: F.y }, { pos: F.y + F.h - h, guide: F.y + F.h }, { pos: F.y + (F.h - h) / 2, guide: F.y + F.h / 2 },
        { pos: pageH / 2 - h / 2, guide: pageH / 2 }, { pos: margin, guide: margin }, { pos: pageH - margin - h, guide: pageH - margin }
      ]
    };
  }

  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !layout) return;
    const p = toMm(e), key = hitObject(p);
    if (key) {
      selected = key; guides = null;
      dragging = { type: 'object', key, start: p, box: { ...layout[key] }, moved: false };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      e.preventDefault(); render(); updateCursor(p);
    } else if (inside(p, layout.F)) {
      selected = null; guides = null;
      dragging = { type: 'map', start: p, orig: { ...state.map }, moved: false };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      e.preventDefault(); render(); updateCursor(p);
    } else {
      selected = null; guides = null; dragging = null; render();
    }
  });
  canvas.addEventListener('pointermove', e => {
    const p = toMm(e);
    if (!dragging) { updateCursor(p); return; }
    if (!layout || !view) return;
    if (dragging.type === 'object') {
      const b = dragging.box, key = dragging.key;
      let rawX = b.x + (p.x - dragging.start.x), rawY = b.y + (p.y - dragging.start.y), newX = rawX, newY = rawY, nextGuides = null;
      if (!e.altKey) {
        const gc = guideCandidates(view.w, view.h, layout.F, b.w, b.h, state.margin);
        const sx = snapAxis(rawX, b.w, gc.x, state.show.grid), sy = snapAxis(rawY, b.h, gc.y, state.show.grid);
        newX = sx.pos; newY = sy.pos;
        const v = [], h = [];
        if (sx.guide != null) v.push(sx.guide);
        if (sy.guide != null) h.push(sy.guide);
        if (v.length || h.length) nextGuides = { v, h };
      }
      newX = clampAxis(newX, b.w, view.w, state.margin); newY = clampAxis(newY, b.h, view.h, state.margin);
      state.positions[key] = { x: newX / view.w, y: newY / view.h };
      guides = nextGuides; dragging.moved = true; render();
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
    dragging = null; guides = null;
    try { if (e && canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    render();
    if (e) updateCursor(toMm(e));
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => { if (!dragging) canvas.style.cursor = 'default'; });
  canvas.addEventListener('wheel', e => {
    if (!layout || !view) return;
    const p = toMm(e); if (!inside(p, layout.F)) return;
    e.preventDefault();
    const m = mapMetrics(STYLES[state.style], view.w, view.h, state);
    const cur = state.map.scale;
    const next = clamp(Math.round((cur * Math.exp(-e.deltaY * .0014)) * 20) / 20, 1, 3);
    if (Math.abs(next - cur) < .001) return;
    const F = m.F, base = Math.max(F.w / m.iw, F.h / m.ih), dw = m.iw * base * next, dh = m.ih * base * next;
    const u = (p.x - m.dx) / m.dw, v = (p.y - m.dy) / m.dh;
    const dx = p.x - u * dw, dy = p.y - v * dh, slackX = dw - F.w, slackY = dh - F.h;
    state.map.scale = next;
    state.map.x = slackX > .2 ? Math.round(clamp((dx - (F.x + (F.w - dw) / 2)) / (slackX / 2) * 100, -100, 100) * 10) / 10 : 0;
    state.map.y = slackY > .2 ? Math.round(clamp((dy - (F.y + (F.h - dh) / 2)) / (slackY / 2) * 100, -100, 100) * 10) / 10 : 0;
    syncMapControls(); render();
  }, { passive: false });
  canvas.addEventListener('dblclick', e => {
    if (!layout || !view) return;
    const p = toMm(e), key = hitObject(p);
    if (key) {
      if (state.positions[key]) {
        delete state.positions[key]; selected = key; guides = null; render(); showToast('Объект возвращён на место стиля');
      } else { selected = key; render(); }
    } else if (inside(p, layout.F)) {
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
  function syncStyleUI() {
    const st = STYLES[state.style];
    $$('.style-tile', styleGrid).forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.style === state.style)));
    styleName.textContent = st.label; styleDesc.textContent = st.desc;
    paperColor.value = state.paper || st.paper; paperHex.textContent = (state.paper || st.paper).toUpperCase(); paperReset.hidden = !state.paper;
    legendRadius.value = String(state.legendRadius); radiusOut.textContent = fmtRadius(state.legendRadius);
  }
  function fmtRadius(v) { return `${String(Math.round(v * 10) / 10).replace('.', ',')} мм`; }
  function syncMapControls() {
    shiftX.value = String(state.map.x); shiftY.value = String(state.map.y); mapScale.value = String(state.map.scale);
    syncMapSummary();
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
    marginRange.value = String(state.margin); marginOut.textContent = `${state.margin} мм`;
    syncMapControls();
  }
  function syncTextUI() { titleInput.value = state.title; subtitleInput.value = state.subtitle; authorInput.value = state.author; }
  function syncChips() { $$('.mx-chips [data-toggle]').forEach(btn => btn.setAttribute('aria-pressed', String(!!state.show[btn.dataset.toggle]))); }
  function syncSegs() {
    $$('#cameraSeg button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.camera === state.camera)));
    $$('#fileSeg button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.file === state.file)));
    $$('#demoSeg button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.demo === state.demoLayer)));
    downloadBtn.textContent = `Скачать ${state.file}`;
  }
  function syncControls() {
    syncTabs(); syncStyleUI(); syncSheetUI(); syncTextUI(); syncChips(); syncSegs();
    updateMeta();
    resetLayoutBtn.hidden = Object.keys(state.positions).length === 0;
  }

  function selectStyle(id) {
    if (!STYLES[id] || id === state.style) { state.view = 'style'; syncTabs(); return; }
    state.style = id; state.paper = null; state.legendRadius = STYLES[id].legend.radius;
    state.positions = {}; selected = null; guides = null; dragging = null;
    syncStyleUI(); renderThumbs(); render();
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
    state = defaultState(); selected = null; guides = null; dragging = null;
    dialog.hidden = false; closedPane.hidden = true;
    syncControls(); renderThumbs(); render();
  }
  function closeDialog() {
    if (dialog.hidden) return;
    dialog.hidden = true; closedPane.hidden = false; selected = null; guides = null; dragging = null;
  }
  function openDialog() {
    dialog.hidden = false; closedPane.hidden = true;
    requestAnimationFrame(() => { render(); renderThumbs(); });
  }
  function updateThemeBtn() {
    themeBtn.textContent = document.documentElement.dataset.theme === 'light' ? 'Тёмная тема' : 'Светлая тема';
  }
  function queueThumbs() { clearTimeout(thumbsTimer); thumbsTimer = setTimeout(() => renderThumbs(), 180); }

  function bindEvents() {
    // Вкладки
    $$('.mx-tabs button[data-tab]').forEach(btn => btn.addEventListener('click', () => { state.view = btn.dataset.tab; syncTabs(); }));
    $('.mx-tabs').addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const order = ['style', 'sheet', 'text'], i = order.indexOf(state.view);
      state.view = order[(i + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
      syncTabs(); const active = $(`.mx-tabs button[data-tab="${state.view}"]`); if (active) active.focus(); e.preventDefault();
    });

    // Стиль
    paperColor.addEventListener('input', () => {
      const hex = paperColor.value.toUpperCase(); if (hex === STYLES[state.style].paper.toUpperCase() && !state.paper) return;
      state.paper = paperColor.value; paperHex.textContent = hex; paperReset.hidden = false; render();
    });
    paperReset.addEventListener('click', () => { state.paper = null; paperColor.value = STYLES[state.style].paper; paperHex.textContent = STYLES[state.style].paper.toUpperCase(); paperReset.hidden = true; render(); });
    legendRadius.addEventListener('input', () => { state.legendRadius = Number(legendRadius.value); radiusOut.textContent = fmtRadius(state.legendRadius); render(); });

    // Лист
    formatSel.addEventListener('change', () => { state.format = formatSel.value; render(); });
    dpiSel.addEventListener('change', () => { state.dpi = Number(dpiSel.value) || 300; render(); });
    $$('#orientSeg button').forEach(btn => btn.addEventListener('click', () => {
      if (state.orientation === btn.dataset.orient) return;
      state.orientation = btn.dataset.orient; syncSheetUI(); render();
    }));
    marginRange.addEventListener('input', () => { state.margin = Number(marginRange.value) || 12; marginOut.textContent = `${state.margin} мм`; render(); });
    shiftX.addEventListener('input', () => { state.map.x = Number(shiftX.value) || 0; syncMapSummary(); render(); });
    shiftY.addEventListener('input', () => { state.map.y = Number(shiftY.value) || 0; syncMapSummary(); render(); });
    mapScale.addEventListener('input', () => { state.map.scale = Number(mapScale.value) || 1; syncMapSummary(); render(); });
    $('#resetMapBtn').addEventListener('click', () => { state.map = { x: 0, y: 0, scale: 1 }; syncMapControls(); render(); });
    resetLayoutBtn.addEventListener('click', () => { state.positions = {}; selected = null; guides = null; dragging = null; render(); showToast('Объекты возвращены на места стиля'); });

    // Подписи
    titleInput.addEventListener('input', () => { state.title = titleInput.value; render(); queueThumbs(); });
    subtitleInput.addEventListener('input', () => { state.subtitle = subtitleInput.value; render(); queueThumbs(); });
    authorInput.addEventListener('input', () => { state.author = authorInput.value; render(); queueThumbs(); });

    // Чипы объектов
    $$('.mx-chips [data-toggle]').forEach(btn => btn.addEventListener('click', () => {
      const key = btn.dataset.toggle;
      state.show[key] = !state.show[key];
      if (key === 'legend' && !state.show.legend && selected === 'legend') selected = null;
      if (key === 'north' && !state.show.north && selected === 'north') selected = null;
      if (key === 'scale' && !state.show.scale && selected === 'scale') selected = null;
      syncChips(); render();
    }));

    // Камера / обновить
    $('#cameraSeg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-camera]'); if (!btn || state.camera === btn.dataset.camera) return;
      state.camera = btn.dataset.camera; syncSegs();
      flashCapture('Захват вида…', () => showToast(state.camera === 'tilt' ? 'Вид с ракурса обновлён' : 'Вид сверху обновлён'));
    });
    $('#refreshBtn').addEventListener('click', () => flashCapture('Захват вида…', () => showToast('Вид обновлён')));

    // Пример карты
    $('#demoSeg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-demo]'); if (!btn || state.demoLayer === btn.dataset.demo) return;
      state.demoLayer = btn.dataset.demo; syncSegs(); renderThumbs(); render();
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
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !dialog.hidden) { closeDialog(); e.preventDefault(); } });

    // Верхняя панель прототипа
    themeBtn.addEventListener('click', () => {
      document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; updateThemeBtn();
    });
    $('#resetAllBtn').addEventListener('click', () => { resetDialog(); showToast('Прототип сброшен'); });

    window.addEventListener('resize', scheduleRender);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(scheduleRender).observe(stage);
  }

  // ---------------------------------------------------------------------------
  // Загрузка изображений и запуск
  // ---------------------------------------------------------------------------
  function preload() {
    return Promise.all(Object.entries(DEMO).map(([id, d]) => new Promise(resolve => {
      const img = new Image();
      img.onload = () => { images[id] = img; resolve(); };
      img.onerror = () => { images[id] = img; resolve(); };
      img.src = d.img;
    })));
  }

  window.__exportProto = {
    getState: () => JSON.parse(JSON.stringify(state)),
    getLayout: () => layout ? { F: layout.F, legend: layout.legend, title: layout.title, north: layout.north, scale: layout.scale } : null,
    getSelected: () => selected
  };

  preload().then(() => {
    setStyleInitialControls();
    bindEvents();
    syncControls();
    updateThemeBtn();
    renderThumbs();
    render();
  });
})();
