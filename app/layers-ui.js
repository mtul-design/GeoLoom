// Layer panel and library UI for GeoLoom.
// The quick panel keeps the real "Мои слои" block and renders only pinned
// map layers; the library dialog exposes every working layer with search,
// categories, pinning and visibility switches.
(() => {
 'use strict';
 const $ = (sel, root = document) => root.querySelector(sel);
 const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
 const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const GROUP_ORDER = ['base','world3d','vector','basemaps','satellite','relief','earth','climate','weather','data','society','places','events'];
 const DEFAULT_PINNED = ['slope','satellite','osm','osmOverlay','city','line','water','contours','opentopo','worldcover','night',...weatherLayerIds];
 const LEGACY = new Set(['osmOverlay','city','line','water','contours','worldcover','night',...weatherLayerIds]);
 const ICON = {
  pin: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z"/></svg>',
  starOutline: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z"/></svg>',
  layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 3 7.5 12 12l9-4.5L12 3Z"/><path d="m3 12 9 4.5 9-4.5"/><path d="M12 16.5v3.7M10.2 18.3h3.6"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>',
  chevronDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.4"/><path d="m16 16 4.3 4.3"/></svg>',
  dots: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>',
  all: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12s3.5-6.2 9.5-6.2 9.5 6.2 9.5 6.2-3.5 6.2-9.5 6.2S2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.7"/></svg>',
  base: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z"/><path d="M9 3v15M15 6v15"/></svg>',
  vector: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 18 5-9 4 5 5-8"/><circle cx="5" cy="18" r="1.5" fill="currentColor" stroke="none"/><circle cx="10" cy="9" r="1.5" fill="currentColor" stroke="none"/><circle cx="14" cy="14" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="6" r="1.5" fill="currentColor" stroke="none"/></svg>',
  basemaps: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z"/><path d="M9 3v15M15 6v15"/></svg>',
  satellite: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="12" cy="12" r="3.2"/><path d="M7.2 5 8.5 3h7L16.8 5"/></svg>',
  relief: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 19 6.5-10 4 6 2.5-4L22 19H2Z"/><path d="m8.5 9 1.8 2.8L12 9.5"/></svg>',
  earth: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5c-3 3-3 14 0 17M3.5 12h17M5 7.2c4.3 1.8 9.7 1.8 14 0M5 16.8c4.3-1.8 9.7-1.8 14 0"/></svg>',
  climate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0Z"/><path d="M12 9v7.4"/></svg>',
  weather: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 18H7a4 4 0 0 1-.8-7.9A5.5 5.5 0 0 1 17 8.5a4.8 4.8 0 0 1 .5 9.5Z"/><path d="M9 21l1-2M13 21l1-2M17 21l1-2"/></svg>',
  data: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.8"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/></svg>',
  society: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.3"/><path d="M16.5 14.6c2.5.2 4.5 2.3 4.5 5.4"/></svg>',
  places: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  events: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h4l2.5-7 5 14L17 12h4"/></svg>'
 };
 // Short metadata for the 16 working layers that existed before the library.
 const BASE_META = {
  satellite: {
   title: 'Спутник', group: 'base', preview: 'satellite',
   desc: 'Снимки Esri World Imagery и мозаика EOX Sentinel-2 cloudless 2016.',
   details: 'Обзорная мозаика Sentinel-2 2016 года (CC BY 4.0). Тайлы z0–6 предустановлены в приложении, детали до z14 загружаются онлайн.',
   source: 'Esri World Imagery · EOX · Copernicus Sentinel', url: 'https://cloudless.eox.at/'
  },
  osm: {
   title: 'Улицы', group: 'base', preview: 'osm',
   desc: 'Подробная карта: дороги, здания, вода и подписи OpenStreetMap.',
   details: 'Векторная карта OpenStreetMap (Shortbread v1, ODbL 1.0). Тема, состав дорог, зданий и подписей настраиваются в параметрах слоя.',
   source: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright'
  },
  osmOverlay: {
   title: 'OpenStreetMap', group: 'vector', preview: 'vector',
   desc: 'Оверлей поверх спутниковой основы: дороги, железные дороги, здания и подписи OpenStreetMap.',
   details: 'Оранжевые линии — главные дороги, пунктир — железные дороги. При приближении видны здания и названия улиц.',
   source: 'OpenStreetMap · Shortbread v1', url: 'https://www.openstreetmap.org/copyright'
  },
  city: {
   title: 'Города и природа', group: 'vector', preview: 'cities',
   desc: 'Города, сёла, реки, озёра, горы, острова и другие природные объекты.',
   details: 'Подписи населённых пунктов и природных объектов; на схеме при приближении используются подписи OpenStreetMap.',
   source: 'GeoNames · OpenStreetMap', url: 'https://www.geonames.org/'
  },
  line: {
   title: 'Границы', group: 'vector', preview: 'borders',
   desc: 'Линии государственных границ. Положение на карте обобщено.',
   details: 'Обобщённые границы Natural Earth; на схеме дополняются данными OpenStreetMap.',
   source: 'Natural Earth', url: 'https://www.naturalearthdata.com/'
  },
  water: {
   title: 'Реки и озёра', group: 'vector', preview: 'water',
   desc: 'Подробные реки и озёра OpenStreetMap с подписями; на мелком масштабе — обзор Natural Earth.',
   details: 'Для рек выберите названия, полигоны или оба варианта. Узкие реки без полигонов показаны линиями. Подписи рек появляются при приближении. Озёра включаются отдельно.',
   source: 'OpenStreetMap · Shortbread v1 · Natural Earth', url: 'https://www.openstreetmap.org/copyright'
  },
  contours: {
   title: 'Изолинии высот', group: 'world3d', preview: 'contours',
   desc: 'Линии одинаковой высоты: чем ближе друг к другу, тем круче склон.',
   details: 'Основные линии через 100 м. Тонкие через 2–10 м на суше и под водой. При отдалении часть линий скрывается.',
   source: 'Mapzen · Mapterhorn · Copernicus DEM · EMODnet Bathymetry', url: 'https://registry.opendata.aws/terrain-tiles/'
  },
  worldcover: {
   title: 'ESA WorldCover · 2021', group: 'data', preview: 'landcover',
   desc: 'Земной покров · разрешение 10 м, 11 классов.',
   details: 'ESA WorldCover 2021 v200 (CC BY 4.0). Непрозрачность и легенда классов доступны в настройках слоя.',
   source: 'ESA WorldCover · Copernicus Sentinel', url: 'https://esa-worldcover.org/'
  },
  night: {
   title: 'Ночные огни · 2012', group: 'data', preview: 'night',
   desc: 'VIIRS City Lights 2012: чем светлее участок, тем ярче ночное освещение.',
   details: 'Архивный слой низкого разрешения (z0–8). Яркость огней регулируется отдельным ползунком.',
   source: 'NASA Earth Observatory · NOAA · NASA GIBS', url: 'https://earthdata.nasa.gov/'
  },
  temp2m: { title: 'Температура 2 м', preview: 'temp', desc: 'ECMWF Open Data · температура воздуха на высоте 2 м, °C.', details: 'Цветовая шкала от синего к красному; возле курсора показывается значение в точке.', source: 'ECMWF Open Data', url: 'https://www.ecmwf.int/en/forecasts/datasets/open-data' },
  temp850: { title: 'Температура 850 гПа', preview: 'temp', desc: 'ECMWF Open Data · температура на уровне 850 гПа (≈1,5 км), °C.', details: 'Температура на высоте около 1,5 км над уровнем моря.', source: 'ECMWF Open Data', url: 'https://www.ecmwf.int/en/forecasts/datasets/open-data' },
  temp500: { title: 'Температура 500 гПа', preview: 'temp', desc: 'ECMWF Open Data · температура на уровне 500 гПа (≈5,5 км), °C.', details: 'Температура на высоте около 5,5 км над уровнем моря.', source: 'ECMWF Open Data', url: 'https://www.ecmwf.int/en/forecasts/datasets/open-data' },
  temp250: { title: 'Температура 250 гПа', preview: 'temp', desc: 'ECMWF Open Data · температура на уровне 250 гПа (≈10,5 км), °C.', details: 'Температура на высоте около 10,5 км над уровнем моря.', source: 'ECMWF Open Data', url: 'https://www.ecmwf.int/en/forecasts/datasets/open-data' },
  wind10m: { title: 'Ветер 10 м', preview: 'wind', desc: 'ECMWF Open Data · скорость и направление ветра на высоте 10 м, м/с.', details: 'Цветом — скорость, стрелками и частицами — направление потока.', source: 'ECMWF Open Data', url: 'https://www.ecmwf.int/en/forecasts/datasets/open-data' },
  wind850: { title: 'Ветер 850 гПа', preview: 'wind', desc: 'ECMWF Open Data · ветер на уровне 850 гПа (≈1,5 км), м/с.', details: 'Цветом — скорость, стрелками — направление ветра.', source: 'ECMWF Open Data', url: 'https://www.ecmwf.int/en/forecasts/datasets/open-data' },
  wind250: { title: 'Ветер 250 гПа', preview: 'wind', desc: 'ECMWF Open Data · ветер на уровне 250 гПа (≈10,5 км), м/с.', details: 'Цветом — скорость, стрелками — направление ветра.', source: 'ECMWF Open Data', url: 'https://www.ecmwf.int/en/forecasts/datasets/open-data' }
 };
 for (const id of weatherLayerIds) BASE_META[id].group = 'weather';

 function layerLicense(layer){
  if(layer.custom)return layer.license;
  if(layer.group==='weather')return 'ECMWF · CC BY 4.0';
  return ({
   satellite:'EOX 2016 · CC BY 4.0. Для World Imagery действуют условия Esri и поставщиков снимков',
   osm:'© OpenStreetMap contributors · ODbL 1.0',osmOverlay:'© OpenStreetMap contributors · ODbL 1.0',
   city:'GeoNames · CC BY 4.0, OpenStreetMap · ODbL 1.0',line:'Natural Earth · общественное достояние',
   water:'OpenStreetMap · ODbL 1.0, Natural Earth · общественное достояние',
   contours:'Условия DEM зависят от региона. Глубины EMODnet Bathymetry Consortium, DTM 2024 · CC BY 4.0',
   worldcover:'© ESA WorldCover Consortium 2021 · CC BY 4.0',
   night:'Robert Simmon · NASA Earth Observatory / NOAA NGDC · GIBS',
   opentopo:'Оформление CC BY-SA 3.0 · © OpenStreetMap contributors (ODbL), SRTM и Sonny',
   gebco:'GEBCO Compilation Group · GEBCO_LATEST (2026 на дату проверки). Не для навигации',
   emodnet:'EMODnet Bathymetry Consortium · DTM 2024 · CC BY 4.0',
   'jrc-gsw':'Укажите EC JRC/Google · Global Surface Water',
   'nasa-gibs':'Укажите NASA EOSDIS GIBS и MODIS Terra · правила NASA Earthdata',
   'mapterhorn-imagery':'Составная мозаика · лицензии и атрибуция по регионам у Mapterhorn'
  })[layer.id] || (layer.attribution||'См. условия поставщика').replace(/<[^>]*>/g,'');
 }
 const LAYERS = [];
 for (const id of ['satellite','osm','osmOverlay','city','line','water','contours','worldcover','night',...weatherLayerIds]) LAYERS.push({ id, ...BASE_META[id] });
 for (const [id, cfg] of Object.entries(OPEN_RASTERS)) LAYERS.push({ id, ...cfg });
 for (const [id, cfg] of Object.entries(OPEN_VECTORS)) LAYERS.push({ id, ...cfg });
 LAYERS.push(...worldLayers,OpenMeteo.layer);
 const LAYER_BY_ID = new Map(LAYERS.map((l) => [l.id, l]));
 const GROUPS = {...OPEN_GROUPS,world3d:{label:'3D-мир',desc:'Объёмные слои карты'}};
 const LIB_THEMES = [
  { id: 'world3d', label: '3D-мир', icon: 'earth', groups: ['world3d'] },
  { id: 'maps', label: 'Карты и снимки', icon: 'base', groups: ['base', 'vector', 'basemaps', 'satellite'] },
  { id: 'nature', label: 'Рельеф и вода', icon: 'earth', groups: ['relief', 'earth'] },
  { id: 'climate-weather', label: 'Климат и погода', icon: 'weather', groups: ['climate', 'weather'] },
  { id: 'objects', label: 'Данные и объекты', icon: 'places', groups: ['data', 'society', 'places', 'events'] }
 ];
 const CATS = [
  { id: 'all', label: 'Все слои', icon: 'all' },
  { id: 'active', label: 'Включённые', icon: 'eye' },
  { id: 'pinned', label: 'Закреплённые', icon: 'pin' },
  ...LIB_THEMES,
  { id: 'custom', label: 'Мои слои', icon: 'layers' }
 ];
 const CAT_DESC = {
  world3d: 'Приблизьте район и наклоните карту. Здания и деревья требуют подключения к интернету.',
  all: 'Все доступные слои карты. Зелёная метка «Включён» и лёгкий зелёный фон карточки показывают слои, которые сейчас видны на карте; звезда закрепляет слой на панели.',
  active: 'Слои, которые сейчас включены и видны на карте. Переключатель в карточке выключает и снова включает слой.',
  pinned: 'Слои, закреплённые на панели «Карта и слои».',
  maps: 'Основные карты, векторные слои, подложки и спутниковые снимки.',
  nature: 'Рельеф, океан, поверхностные воды, геология и батиметрия озёр.',
  'climate-weather': 'Климатические классы и модельные поля погоды ECMWF Open Data.',
  objects: 'Земной покров и освещение, население, места и события.',
  custom: 'Слои, добавленные через «Свой слой».'
 };
 const ui = { ready: false, category: 'all', search: '', onlyActive: false, expanded: new Set(), openGroups: {}, openSub: {}, quickSig: '', library: null };

 function ensurePinned() {
  if (!Array.isArray(preferences.pinned)) preferences.pinned = DEFAULT_PINNED.slice();
  if (!preferences.slopeIntroduced) {
   preferences.pinned.push('slope');
   preferences.slopeIntroduced = true;
  }
  const seen = new Set();
  preferences.pinned = preferences.pinned.filter((id) => LAYER_BY_ID.has(id) && !seen.has(id) && seen.add(id));
 }
 function isPinned(id) { return preferences.pinned.includes(id); }
 function isBase(id) { return LAYER_BY_ID.get(id)?.group === 'base'; }
 function isLayerOn(id) {
  const layer = LAYER_BY_ID.get(id);
  if (!layer) return false;
  if (layer.group === 'base') return preferences.base === id;
  if (LEGACY.has(id)) { const input = document.getElementById(id); return !!(input && input.checked); }
  return !!preferences[id];
 }
 function layerKind(id) { return isBase(id) ? 'base' : LEGACY.has(id) ? 'dom' : 'pref'; }
 function setLayerOn(id, on) {
  const layer = LAYER_BY_ID.get(id);
  if (!layer) return;
  if (layer.group === 'base') {
   if (on) { preferences.base = id; applyLayers(); }
   return;
  }
  if (LEGACY.has(id)) {
   const input = document.getElementById(id);
   if (!input) return;
   input.checked = on;
   if (typeof input.onchange === 'function') input.onchange(); else applyLayers();
   return;
  }
  preferences[id] = on;
  if(on)window.CustomLayers?.activate(id);
  applyLayers();
 }
 function setPinned(id, on) {
  if (!LAYER_BY_ID.has(id)) return;
  const list = preferences.pinned;
  const at = list.indexOf(id);
  if (on && at < 0) list.push(id);
  else if (!on && at >= 0) list.splice(at, 1);
  else return;
  applyLayers();
  if (typeof notify === 'function') {
   const title = LAYER_BY_ID.get(id).title;
   notify(on ? '«' + title + '» закреплён на панели' : '«' + title + '» откреплён от панели');
  }
 }
 function editXYZ(id) {
  CustomLayers.open(id,(previous,layer)=>{
   if(previous){
    LAYERS.splice(LAYERS.findIndex(l=>l.id===previous),1);
    LAYER_BY_ID.delete(previous);
    defaults.splice(defaults.indexOf(previous),1);
   }
   if(layer){
    LAYERS.unshift(layer); LAYER_BY_ID.set(layer.id,layer); defaults.push(layer.id);
    ui.category='custom'; ui.search=''; ui.onlyActive=false; ui.expanded.add(layer.id);
   }
   ui.quickSig='';
   applyLayers(); syncLayersUI(); openLayerLibrary(ui.category);
  });
 }
 function openLayerDetails(id) {
  if(LAYER_BY_ID.get(id)?.custom)return editXYZ(id);
  if (ui.library && ui.library.open) ui.library.close();
  layerDetails(id);
 }
 function setOpacityFromUI(id, value) {
  if (!LAYER_BY_ID.has(id) || !OPEN_RASTERS[id]) return;
  const v = Math.max(10, Math.min(100, Number(value) || 80));
  (preferences.paperOpacity ??= {})[id] = v;
  if(window.CustomLayers?.vector(OPEN_RASTERS[id])&&preferences[id])return CustomLayers.render(id,true);
  if (typeof map !== 'undefined' && map.getLayer && map.getLayer(id)) map.setPaintProperty(id, 'raster-opacity', v / 100);
 }
 const defaults = ['night','worldcover',...Object.keys(OPEN_RASTERS),...weatherLayerIds,'openMeteo',
  'slope','contours','water','line','osmOverlay','city',...Object.keys(OPEN_VECTORS),'buildings3d','trees3d','places3d'];
 function stackLayers() {
  const layers = defaults.map(id => ({ ...LAYER_BY_ID.get(id), on: isLayerOn(id) }));
  const visible = new Set(rows.filter(isVisible).map(r => r.layerId));
  for (const l of book.layers.slice().reverse()) {
   if (l.deleted) continue;
   layers.push({ id: 'user:' + l.id, title: l.name, user: l,
    on: !l.hidden && (!!l.analysis || ($('#mine').checked && visible.has(l.id))) });
  }
  return LayerStack.ordered(layers, preferences.stackOrder);
 }
 function syncOrder() { LayerStack.sync(stackLayers()); }
 function changePriority(input) {
  const id = input.closest('.lui-qrow')?.dataset.layer;
  if (!id) return;
  const layers = stackLayers();
  const order = LayerStack.insert(layers, id, input.valueAsNumber);
  if (!order) {
   input.value = input.defaultValue;
   notify('Введите целое число от 2 до ' + input.max);
   return;
  }
  preferences.stackOrder = order;
  saveLayerPreferences();
 }
 function stepPriority(input, delta) {
  const current = input.valueAsNumber, next = current + delta;
  if (!Number.isInteger(current) || next < 2 || next > Number(input.max)) return;
  input.value = String(next);
  changePriority(input);
 }
 function activeNumbers(layers) {
  return { map: LayerStack.numbers(layers), total: layers.filter(l => l.on && !l.user).length };
 }
 function weatherControlsNode() { return document.getElementById('weatherQuickControls'); }
 function parkWeatherControls() {
  const node = weatherControlsNode();
  if (!node) return;
  node.hidden = true;
  const holder = $('#layerInputs') || $('#layers');
  if (holder && node.parentElement !== holder) holder.append(node);
 }
 function moveWeatherControls(host) {
  const node = weatherControlsNode();
  if (!node) return;
  if (host) { if (node.parentElement !== host) host.append(node); node.hidden = false; }
 }

 /* ---------- quick panel ---------- */
 function quickRowHTML(layer, number, max) {
  const on = isLayerOn(layer.id);
  const title = esc(layer.title);
  const id = esc(layer.id);
  const rank = number != null
   ? `<input type="number" class="stack-rank" aria-label="Приоритет · ${title}. Чем больше число, тем выше слой. Стрелки влево и вправо меняют номер" title="Стрелки ← → меняют номер слоя" value="${number}" min="2" max="${max}" step="1" inputmode="numeric">`
   : `<span class="stack-rank is-off" title="Слой выключен — включите его, чтобы задать приоритет" aria-hidden="true">—</span>`;
  return `<div class="lui-qrow ${on ? 'is-on' : ''}" data-layer="${id}">
    ${rank}
    <label title="${on ? 'Скрыть слой' : 'Показать слой'} «${title}»"><input type="checkbox" role="switch" class="lui-q-check" data-layer="${id}" ${on ? 'checked' : ''}><span class="lui-qrow-name">${title}</span></label>
    ${LayerLegends.button(layer)}
    ${id==='openMeteo'?'':`<button class="lui-qrow-more" type="button" data-quick-settings="${id}" title="Настройки слоя «${title}»" aria-label="Настройки слоя «${title}»">⋯</button>`}
  </div>${id==='openMeteo'?OpenMeteo.controls():''}`;
 }
 function renderMeteoRow(){
  const title=$('#myLayers .catalogTitle');
  if(!title)return;
  $('#myMeteo')?.remove();
  if(preferences.meteoRemoved)return;
  const host=document.createElement('div');
  host.id='myMeteo';
  const layers=stackLayers(),numbers=activeNumbers(layers);
  host.innerHTML=quickRowHTML(OpenMeteo.layer,numbers.map.get('openMeteo'),numbers.total+1);
  host.querySelector('.meteo-controls').hidden=!preferences.openMeteo;
  title.after(host);
 }
 function extraLayer(l){
  return l.id==='openMeteo'&&!preferences.meteoRemoved?isPinned(l.id):isPinned(l.id)||isLayerOn(l.id);
 }
 function groupLayers(group) {
  return LAYERS.filter(l => l.group === group && extraLayer(l));
 }
 function quickGroupHTML(group, layers, nums) {
  const onCount = layers.filter(l => isLayerOn(l.id)).length;
  const open = group in ui.openGroups ? !!ui.openGroups[group] : onCount > 0;
  const row = l => quickRowHTML(l, nums.map.get(l.id), nums.total + 1);
  let body = '';
  if (group === 'weather') {
   const temp = layers.filter(l => l.id.startsWith('temp'));
   const wind = layers.filter(l => l.id.startsWith('wind'));
   body += `<div class="lui-weather-host" data-weather-host></div>`;
   for (const [title, list, key] of [['Температура', temp, 'weather:temp'], ['Ветер', wind, 'weather:wind']]) {
    if (!list.length) continue;
    const subOn = list.filter(l => isLayerOn(l.id)).length;
    const subOpen = key in ui.openSub ? !!ui.openSub[key] : subOn > 0;
    body += `<details class="lui-qsub" data-qsub="${key}" ${subOpen ? 'open' : ''}><summary>${title}<span class="${subOn ? 'has-on' : ''}">${subOn}/${list.length}</span></summary><div class="lui-qsub-body">${list.map(row).join('')}</div></details>`;
   }
  } else body = layers.map(row).join('');
  return `<details class="lui-qgroup" data-qgroup="${group}" ${open ? 'open' : ''}>
    <summary><span class="lui-q-chev">${ICON.chevron}</span><span class="lui-qg-name">${esc(GROUPS[group].label)}</span><span class="lui-qg-dot ${onCount ? 'on' : ''}" title="${onCount ? 'Включено слоёв: ' + onCount : 'Все слои выключены'}"></span><span class="lui-qg-count ${onCount ? 'has-on' : ''}" title="Включено ${onCount} из ${layers.length} в группе">${onCount}/${layers.length}</span></summary>
    <div class="lui-qgroup-body">${body}</div>
  </details>`;
 }
 function renderQuick(layers = stackLayers()) {
  const host = $('#pinnedContent');
  if (!host) return;
  parkWeatherControls();
  const nums = activeNumbers(layers);
  for (const id of ['satellite', 'osm']) {
   const el = document.getElementById(id);
   if (el) { el.hidden = false; el.setAttribute('aria-haspopup', 'menu'); }
  }
  const extraGroups = GROUP_ORDER.filter((g) => g !== 'base' && LAYERS.some((l) => l.group === g && extraLayer(l)));
  let html = '';
  if (extraGroups.length) html = extraGroups.map((g) => quickGroupHTML(g, groupLayers(g), nums)).join('');
  else html = `<div class="lui-pinned-empty">Дополнительные слои не закреплены и не включены.<br><button class="lui-q-link" type="button" data-quick-open-cat="all">Открыть библиотеку слоёв</button></div>`;
  host.innerHTML = html;
  moveWeatherControls(host.querySelector('[data-weather-host]'));
  for (const details of $$('details', host)) details.addEventListener('toggle', () => {
   if (details.matches('[data-qgroup]')) ui.openGroups[details.dataset.qgroup] = details.open;
   if (details.matches('[data-qsub]')) ui.openSub[details.dataset.qsub] = details.open;
  });
  updateQuickMeta();
 }
 function enabledCount() { return LAYERS.filter((l) => isLayerOn(l.id)).length; }
 function updateQuickMeta() {
  const count = preferences.pinned.length;
  const total = LAYERS.length;
  const on = enabledCount();
  const sum = $('#pinnedSummary'); if (sum) sum.textContent = count + ' из ' + total;
  const enabled = $('#enabledSummary'); if (enabled) enabled.textContent = 'вкл. ' + on;
  const btn = $('#moreLayersBtn'); if (btn) btn.setAttribute('aria-label', 'Открыть библиотеку слоёв, закреплено ' + count + ' из ' + total + ', включено ' + on);
 }
 function updateQuickState() {
  const host = $('#pinnedContent');
  if (!host) return;
  for (const row of $$('.lui-qrow', host)) {
   const id = row.dataset.layer; const on = isLayerOn(id);
   row.classList.toggle('is-on', on);
   const input = $('input.lui-q-check', row); if (input) input.checked = on;
  }
  for (const group of $$('.lui-qgroup', host)) {
   const layers = $$('.lui-qrow', group).map((r) => r.dataset.layer);
   const onCount = layers.filter(isLayerOn).length;
   const dot = $('.lui-qg-dot', group);
   if (dot) { dot.classList.toggle('on', onCount > 0); dot.title = onCount ? 'Включено слоёв: ' + onCount : 'Все слои выключены'; }
   const count = $('.lui-qg-count', group);
   if (count) { count.textContent = onCount + '/' + layers.length; count.classList.toggle('has-on', onCount > 0); count.title = 'Включено ' + onCount + ' из ' + layers.length + ' в группе'; }
  }
  for (const sub of $$('details[data-qsub]', host)) {
   const rows = $$('.lui-qrow', sub).map((r) => r.dataset.layer);
   const onCount = rows.filter(isLayerOn).length;
   const count = $('summary span', sub);
   if (count) { count.textContent = onCount + '/' + rows.length; count.classList.toggle('has-on', onCount > 0); }
  }
  updateQuickMeta();
 }
 function quickSignature(layers) {
  const user = layers.filter(l => l.user).map(l => [l.id, l.title, l.on]);
  return JSON.stringify([preferences.meteoMetric,preferences.meteoMode,preferences.pinned, preferences.base, satelliteMode(), layers.map(l => [l.id, l.on, l.title]), user]);
 }
 function syncLayersUI() {
  if (!ui.ready) return;
  ensurePinned();
  const layers = stackLayers();
  LayerStack.sync(layers);
  const numbers = LayerStack.numbers(layers);
  for (const badge of $$('[data-user-rank]')) badge.textContent = numbers.get(badge.dataset.userRank) ?? '—';
  LayerLegends.refresh([...LAYERS, ...layers.filter(l => l.user)]);
  renderMeteoRow();
  const sig = quickSignature(layers);
  if (sig !== ui.quickSig) {
   const active = document.activeElement;
   const oldRow = active?.closest?.('.lui-qrow');
   const rowId = oldRow?.dataset.layer;
   const control = active?.matches?.('.stack-rank') ? '.stack-rank' : active?.matches?.('.lui-q-check') ? '.lui-q-check' : null;
   const openSummary = active?.closest?.('summary')?.closest?.('details');
   renderQuick(layers);
   ui.quickSig = sig;
   if (rowId && control) {
    const row = $$('.lui-qrow', $('#pinnedContent')).find(r => r.dataset.layer === rowId);
    const target = row?.querySelector(control);
    if (target) target.focus({ preventScroll: true });
    else {
     const group = LAYER_BY_ID.get(rowId)?.group;
     const summary = group && $(`details[data-qgroup="${group}"] > summary`, $('#pinnedContent'));
     (summary || $('#moreLayersBtn'))?.focus({ preventScroll: true });
    }
   } else if (openSummary) {
    const selector = openSummary.matches('[data-qgroup]') ? `details[data-qgroup="${openSummary.dataset.qgroup}"] > summary` : `details[data-qsub="${openSummary.dataset.qsub}"] > summary`;
    $(selector, $('#pinnedContent'))?.focus({ preventScroll: true });
   }
  } else updateQuickState();
  if (ui.library && ui.library.open) renderLibrary(true);
 }
 function choices(open) {
  const menu = $('#baseChoices');
  if (!menu) return;
  const panel = $('#layers'), list = $('#layerBaseList');
  menu.hidden = !open;
  const base = LAYER_BY_ID.get(preferences.base);
  for (const b of $$('[data-base]', menu)) b.setAttribute('aria-pressed', String(b.dataset.base === base?.id));
  const mode = satelliteMode();
  for (const b of $$('[data-mode]', menu)) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  const small = $('[data-base="satellite"] small', menu);
  if (small) small.textContent = mode === 'sentinel' ? 'Sentinel-2 · EOX 2016' : satelliteModeLabels[mode];
  for (const card of $$('#layerBaseList .lui-base-card')) card.setAttribute('aria-expanded', String(open));
  if (open && panel && list) {
   const pr = panel.getBoundingClientRect(), lr = list.getBoundingClientRect();
   const mh = menu.offsetHeight, gap = 6;
   let top = lr.bottom - pr.top + gap;
   if (top + mh > pr.height - 8) top = Math.max(8, lr.top - pr.top - mh - gap);
   menu.style.left = Math.max(8, lr.left - pr.left) + 'px';
   menu.style.width = Math.min(pr.width - 16, Math.max(lr.width, 250)) + 'px';
   menu.style.right = 'auto';
   menu.style.top = top + 'px';
   requestAnimationFrame(() => $('[data-base]', menu)?.focus({ preventScroll: true }));
  }
 }

 /* ---------- library ---------- */
 function buildLibrary() {
  const dlg = document.createElement('dialog');
  dlg.id = 'layerLibrary';
  dlg.className = 'lui-library';
  dlg.setAttribute('aria-labelledby', 'luiLibTitle');
  dlg.innerHTML = `<div class="lui-shell">
    <div class="lui-lib-head">
      <div class="lui-title-wrap">
        <div class="lui-mark" aria-hidden="true">${ICON.layers}</div>
        <div><h1 id="luiLibTitle">Библиотека слоёв</h1><p id="luiLibSubtitle"></p></div>
      </div>
      <button class="lui-lib-close" id="luiLibClose" type="button" title="Закрыть библиотеку" aria-label="Закрыть библиотеку">${ICON.close}</button>
    </div>
    <div class="lui-search-row">
      <label class="lui-search"><span class="sr-only">Поиск по слоям</span>${ICON.search}<input type="search" id="luiLibSearch" placeholder="Найти слой: геология, осадки, аэропорты…" autocomplete="off"><button class="lui-search-clear" id="luiClearSearch" type="button" title="Очистить поиск" aria-label="Очистить поиск" hidden>${ICON.close}</button><kbd class="lui-search-kbd" aria-hidden="true">/</kbd></label>
      <button type="button" class="lui-btn" id="luiAddXYZ">＋ Свой слой</button><label class="lui-filter-switch" title="Показать только включённые сейчас слои"><input type="checkbox" id="luiOnlyActive"><span class="lui-slider" aria-hidden="true"></span><span>Только включённые</span></label>
    </div>
    <div class="lui-body">
      <div class="lui-side" aria-label="Категории слоёв"><div class="lui-side-label">Категории</div><div class="lui-cats" id="luiCats" role="tablist" aria-orientation="vertical" aria-label="Категории слоёв"></div></div>
      <div class="lui-content" aria-label="Слои">
        <div class="lui-content-head"><div><h2 id="luiCatTitle">Все слои</h2><p id="luiCatDesc"></p></div><span class="lui-result-count" id="luiResultCount"></span></div>
        <div class="lui-cards" id="luiCards"></div>
        <div class="lui-empty" id="luiEmpty" hidden><strong>Ничего не найдено</strong><span>Попробуйте изменить запрос или сбросить фильтр «Только включённые».</span><button class="lui-btn" id="luiEmptyReset" type="button">Сбросить фильтры</button></div>
      </div>
    </div>
    <div class="lui-foot"><div class="lui-foot-info"><span class="lui-foot-dot" aria-hidden="true"></span><strong id="luiFootSummary"></strong><span class="lui-foot-sep" aria-hidden="true">·</span><span class="lui-foot-extra">изменения сразу видны на панели «Карта и слои»</span></div><button class="lui-btn lui-primary" id="luiDone" type="button">Готово</button></div>
  </div>`;
  document.body.append(dlg);
  return dlg;
 }
 function categoryLayers(cat) {
  if (cat === 'all') return LAYERS;
  if (cat === 'custom') return LAYERS.filter(l => l.custom && (l.id!=='openMeteo'||!preferences.meteoRemoved));
  if (cat === 'active') return LAYERS.filter((l) => isLayerOn(l.id));
  if (cat === 'pinned') return LAYERS.filter((l) => isPinned(l.id));
  const theme = LIB_THEMES.find((t) => t.id === cat);
  if (theme) return LAYERS.filter((l) => theme.groups.includes(l.group));
  return LAYERS.filter((l) => l.group === cat);
 }
 function normalized(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim(); }
 function layerMatches(layer, q) {
  if (!q) return true;
  const hay = normalized([layer.title, layer.desc, layer.details, layer.source].join(' '));
  return q.split(' ').filter(Boolean).every((word) => hay.includes(word) || (word.length > 5 && hay.includes(word.slice(0, -2))));
 }
 function renderCats() {
  const host = $('#luiCats');
  if (!host) return;
  host.innerHTML = CATS.map((c) => {
   const count = categoryLayers(c.id).length;
   const active = ui.category === c.id;
   return `<button class="lui-cat ${active ? 'active' : ''}" type="button" role="tab" aria-selected="${active}" data-cat="${c.id}"><span class="lui-cat-ic">${ICON[c.icon] || ICON.all}</span><span class="lui-cat-label">${esc(c.label)}</span><span class="lui-cat-count">${count}</span></button>`;
  }).join('');
 }
 function cardHTML(layer) {
  const pinned = isPinned(layer.id);
  const on = isLayerOn(layer.id);
  const expanded = ui.expanded.has(layer.id);
  const base = layer.group === 'base';
  const control = base
   ? `<button class="lui-base-action ${on ? 'is-active' : ''}" type="button" data-action="activate" ${on ? 'aria-current="true"' : ''} title="${on ? 'Сейчас это основная карта' : 'Сделать основной картой'}">${on ? '✓ Основная карта' : 'Сделать основной'}</button>`
   : `<button class="lui-vis-toggle" type="button" role="switch" aria-checked="${on}" data-action="toggle" title="${on ? 'Выключить слой' : 'Включить слой'}"><span class="lui-switch-ui" aria-hidden="true"></span><span>${on ? 'Включён' : 'Выключен'}</span></button>`;
  const raster = !!OPEN_RASTERS[layer.id]&&!window.CustomLayers?.terrain(layer);
  const alpha = raster ? (typeof paperAlpha === 'function' ? paperAlpha(layer.id) : (layer.opacity ?? 80)) : 0;
  const meteo=layer.id==='openMeteo';
  const more = `
    <div class="lui-block"><span class="lui-more-label">О слое</span><p>${esc(layer.details)}</p></div>
    ${raster ? `<label class="lui-opacity"><span>Непрозрачность <output data-op-output="${layer.id}">${alpha}%</output></span><input type="range" min="10" max="100" step="5" value="${alpha}" data-opacity="${layer.id}" aria-label="Непрозрачность слоя «${esc(layer.title)}»"></label>` : ''}
    <div class="lui-more-row"><div class="lui-block"><span class="lui-more-label">Источник и лицензия</span><p>${esc(layer.source)} · ${esc(layerLicense(layer))} · <a href="${esc(layer.url)}" target="_blank" rel="noopener noreferrer">открыть источник ↗</a></p></div>${meteo ? `<button class="lui-btn lui-small" type="button" data-action="membership">${preferences.meteoRemoved?'Добавить в «Мои слои»':'Убрать из «Моих слоёв»'}</button>` : base ? '' : `<button class="lui-btn lui-small" type="button" data-action="settings" data-settings="${layer.id}">Настройки и легенда…</button>`}</div>`;
  return `<article class="lui-card ${pinned ? 'is-pinned' : ''} ${on ? 'is-on' : 'is-off'} ${expanded ? 'is-expanded' : ''}" data-id="${layer.id}">
    <div class="lui-main">
      <div class="lui-card-copy">
        <div class="lui-badges"><span class="lui-badge">${esc(GROUPS[layer.group]?.label || layer.group)}</span><span class="lui-badge state ${on ? 'on' : 'off'}">${on ? 'Включён' : 'Выключен'}</span></div>
        <h3>${esc(layer.title)}</h3>
        <p class="lui-card-desc">${esc(layer.desc)}</p>
        <div class="lui-card-actions">
          <button class="lui-pin-toggle ${pinned ? 'active' : ''}" type="button" data-action="pin" aria-pressed="${pinned}" aria-label="${pinned ? `Открепить слой «${esc(layer.title)}»` : `Закрепить слой «${esc(layer.title)}»`}" title="${pinned ? 'Открепить от панели' : 'Закрепить на панели'}">${pinned ? ICON.pin : ICON.starOutline}</button>
          ${LayerLegends.button(layer)}
          ${control}
          <button class="lui-details-toggle" type="button" data-action="details" aria-expanded="${expanded}" aria-controls="lui-more-${layer.id}"><span>${expanded ? 'Свернуть' : 'Подробнее'}</span>${ICON.chevronDown}</button>
        </div>
      </div>
      <div class="lui-preview" aria-hidden="true"><img src="${esc(layer.custom ? layer.preview||'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E' : 'data/layer-previews/'+(layer.id==='slope'?'terrain':layer.id)+(layer.id==='usgs-quakes'?'.png':'.webp'))}" alt="" width="480" height="365" decoding="async" draggable="false"></div>
    </div>
    ${meteo?OpenMeteo.controls():''}
    <div class="lui-more" id="lui-more-${layer.id}" ${expanded ? '' : 'hidden'}>${more}</div>
  </article>`;
 }
 function renderLibrary(keepScroll = false) {
  const dlg = ui.library;
  if (!dlg) return;
  const cards = $('#luiCards', dlg);
  if (!cards) return;
  const q = normalized(ui.search);
  const list = categoryLayers(ui.category).filter((l) => (!ui.onlyActive || isLayerOn(l.id)) && layerMatches(l, q));
  const prevScroll = keepScroll ? cards.scrollTop : 0;
  const total = LAYERS.length, pinnedCount = preferences.pinned.length, onCount = enabledCount();
  $('#luiLibSubtitle', dlg).textContent = `${total} слоёв · включено ${onCount} · закреплено ${pinnedCount}`;
  $('#luiFootSummary', dlg).textContent = `Включено ${onCount} из ${total} · закреплено ${pinnedCount}`;
  const cat = CATS.find((c) => c.id === ui.category) || CATS[0];
  $('#luiCatTitle', dlg).textContent = cat.label;
  $('#luiCatDesc', dlg).textContent = CAT_DESC[cat.id] || '';
  $('#luiResultCount', dlg).textContent = `Показано ${list.length} из ${categoryLayers(ui.category).length}`;
  renderCats();
  cards.innerHTML = list.map(cardHTML).join('');
  const empty = $('#luiEmpty', dlg);
  empty.hidden = list.length > 0;
  cards.hidden = list.length === 0;
  if (!list.length) {
   const strong = $('strong', empty), text = $('span', empty);
   if (ui.category === 'active' && !q && !ui.onlyActive) {
    if (strong) strong.textContent = 'Нет включённых слоёв';
    if (text) text.textContent = 'Включите нужный слой переключателем в категории «Все слои» или в его группе.';
   } else {
    if (strong) strong.textContent = 'Ничего не найдено';
    if (text) text.textContent = 'Попробуйте изменить запрос или сбросить фильтр «Только включённые».';
   }
  }
  const search = $('#luiLibSearch', dlg), clear = $('#luiClearSearch', dlg);
  if (search && search.value !== ui.search && document.activeElement !== search) search.value = ui.search;
  if (clear) clear.hidden = !ui.search;
  const only = $('#luiOnlyActive', dlg); if (only) only.checked = ui.onlyActive;
  cards.scrollTop = prevScroll;
 }
 function openLayerLibrary(category) {
  ensurePinned();
  if (category && CATS.some((c) => c.id === category)) ui.category = category;
  const dlg = ui.library || (ui.library = buildLibrary());
  if (!dlg.open) {
   renderLibrary();
   dlg.showModal();
   requestAnimationFrame(() => { const s = $('#luiLibSearch', dlg); if (s) s.focus({ preventScroll: true }); });
  } else renderLibrary();
 }
 function closeLayerLibrary() { if (ui.library && ui.library.open) ui.library.close(); }

 /* ---------- events ---------- */
 function bindQuick() {
  const panel = $('#layers');
  if (!panel) return;
  panel.addEventListener('change', (e) => {
   if(e.target.dataset.meteo)return OpenMeteo.change(e.target);
   const t = e.target;
   if (t.matches('.stack-rank')) { changePriority(t); return; }
   if (t.matches('input.lui-q-check')) setLayerOn(t.dataset.layer, t.checked);
  });
  panel.addEventListener('keydown', (e) => {
   if (e.target.matches('.stack-rank') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault(); stepPriority(e.target, e.key === 'ArrowRight' ? 1 : -1); return;
   }
   if (e.key === 'Enter' && e.target.matches('.stack-rank')) { e.preventDefault(); changePriority(e.target); return; }
   if (e.key === 'Escape' && !$('#baseChoices')?.hidden) {
    e.preventDefault(); e.stopPropagation(); choices(false); document.getElementById(preferences.base)?.focus();
   }
  });
  panel.addEventListener('click', (e) => {
   const legend = e.target.closest('[data-key-legend]');
   if (legend) { e.preventDefault(); LayerLegends.toggle(legend.dataset.keyLegend); return; }
   const settings = e.target.closest('[data-quick-settings]');
   if (settings) { e.preventDefault(); if (typeof layerDetails === 'function') layerDetails(settings.dataset.quickSettings); return; }
   const base = e.target.closest('#baseChoices [data-base]');
   if (base) { e.preventDefault(); setLayerOn(base.dataset.base, true); choices(false); document.getElementById(base.dataset.base)?.focus(); return; }
   const mode = e.target.closest('#baseChoices [data-mode]');
   if (mode) { e.preventDefault(); setSatelliteMode(mode.dataset.mode); choices(false); $('#satellite')?.focus(); return; }
   const pin = e.target.closest('[data-quick-pin]');
   if (pin) { e.preventDefault(); setPinned(pin.dataset.quickPin, true); return; }
   const openCat = e.target.closest('[data-quick-open-cat]');
   if (openCat) { e.preventDefault(); openLayerLibrary(openCat.dataset.quickOpenCat); return; }
   if (e.target.closest('#moreLayersBtn')) { e.preventDefault(); choices(false); openLayerLibrary(); }
  });
  $('#layerBaseList')?.addEventListener('contextmenu', (e) => { e.preventDefault(); choices(true); });
  document.addEventListener('pointerdown', (e) => {
   if (!$('#baseChoices')?.hidden && !e.target.closest('#layerBaseList,#baseChoices')) choices(false);
  }, true);
 }
 function bindLibrary(dlg) {
  dlg.addEventListener('click', (e) => {
   if (e.target === dlg) { dlg.close(); return; }
   if (e.target.closest('#luiAddXYZ')) return editXYZ();
   if (e.target.closest('#luiLibClose') || e.target.closest('#luiDone')) { dlg.close(); return; }
   if (e.target.closest('#luiClearSearch')) { e.preventDefault(); ui.search = ''; renderLibrary(); const s = $('#luiLibSearch', dlg); if (s) { s.value = ''; s.focus(); } return; }
   const legend = e.target.closest('[data-key-legend]');
   if (legend) { e.preventDefault(); LayerLegends.toggle(legend.dataset.keyLegend); return; }
   const cat = e.target.closest('[data-cat]');
   if (cat) { ui.category = cat.dataset.cat; renderLibrary(); return; }
   const card = e.target.closest('.lui-card');
   if (!card) return;
   const id = card.dataset.id;
   const action = e.target.closest('[data-action]')?.dataset.action;
   if(action==='membership'&&id==='openMeteo'){
    preferences.meteoRemoved=!preferences.meteoRemoved;
    if(preferences.meteoRemoved){
     preferences.pinned=preferences.pinned.filter(key=>key!==id);
     setLayerOn(id,false);
    }else saveLayerPreferences();
    return;
   }
   if (action === 'pin') { setPinned(id, !isPinned(id)); return; }
   if (action === 'toggle') { setLayerOn(id, !isLayerOn(id)); return; }
   if (action === 'activate') { setLayerOn(id, true); return; }
   if (action === 'details') {
    const top = card.getBoundingClientRect().top;
    const row = Array.from(card.parentElement.children).filter(
     (item) => Math.abs(item.getBoundingClientRect().top - top) < 1
    );
    const closing = ui.expanded.has(id);
    for (const item of row) {
     if (closing) ui.expanded.delete(item.dataset.id);
     else ui.expanded.add(item.dataset.id);
    }
    renderLibrary(true);
    $(`.lui-card[data-id="${CSS.escape(id)}"] [data-action="details"]`, dlg)?.focus({ preventScroll: true });
    return;
   }
   if (action === 'settings') { openLayerDetails(id); return; }
   if (e.target.closest('#luiEmptyReset')) return;
  });
  dlg.addEventListener('click', (e) => { if (e.target.closest('#luiEmptyReset')) { ui.search = ''; ui.onlyActive = false; ui.category = 'all'; renderLibrary(); const s = $('#luiLibSearch', dlg); if (s) s.focus(); } });
  dlg.addEventListener('input', (e) => {
   const t = e.target;
   if (t.id === 'luiLibSearch') { ui.search = t.value; renderLibrary(); return; }
   if (t.dataset && t.dataset.opacity) {
    const id = t.dataset.opacity, val = Number(t.value);
    const out = $(`[data-op-output="${id}"]`, dlg); if (out) out.textContent = val + '%';
    setOpacityFromUI(id, val);
    if (typeof rasterCoverageChanged === 'function' && rasterCoverageChanged()) applyImagery();
   }
  });
  dlg.addEventListener('change', (e) => {
   if(e.target.dataset.meteo)return OpenMeteo.change(e.target);
   const t = e.target;
   if (t.id === 'luiOnlyActive') { ui.onlyActive = t.checked; renderLibrary(); return; }
   if (t.dataset && t.dataset.opacity) { setOpacityFromUI(t.dataset.opacity, t.value); applyLayers(); }
  });
  dlg.addEventListener('input', (e) => { if (e.target.id === 'luiLibSearch') { const clear = $('#luiClearSearch', dlg); if (clear) clear.hidden = !ui.search; } });
  dlg.addEventListener('close', () => { const btn = $('#moreLayersBtn'); if (btn && !document.body.inert) btn.focus({ preventScroll: true }); });
  dlg.addEventListener('keydown', (e) => {
   if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !/input|textarea|select/i.test(e.target.tagName)) {
    e.preventDefault(); const s = $('#luiLibSearch', dlg); if (s) { s.focus(); s.select(); }
   }
   if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.closest('[data-cat]')) {
    e.preventDefault();
    const cats = $$('[data-cat]', dlg), i = cats.indexOf(e.target.closest('[data-cat]'));
    const next = cats[(i + (e.key === 'ArrowDown' ? 1 : -1) + cats.length) % cats.length];
    if (next) { next.focus(); ui.category = next.dataset.cat; renderLibrary(); }
   }
  });
 }
 function init() {
  ensurePinned();
  ui.library = buildLibrary();
  bindLibrary(ui.library);
  bindQuick();
  ui.ready = true;
  map.on('style.load',OpenMeteo.sync);
  syncLayersUI();
 }
 if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
 else init();
 window.syncLayersUI = syncLayersUI;
 window.openLayerLibrary = openLayerLibrary;
 window.closeLayerLibrary = closeLayerLibrary;
 window.LayersUI = { renderMeteoRow, setLayerOn, setOpacityFromUI, syncOrder, stackLayers, layers: LAYERS, openLibrary: openLayerLibrary, isPinned, isLayerOn, defaultPinned: DEFAULT_PINNED.slice() };
})();
