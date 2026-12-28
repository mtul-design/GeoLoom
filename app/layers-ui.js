// Layer panel and library UI for GeoLoom.
(() => {
 'use strict';
 const $ = (sel, root = document) => root.querySelector(sel);
 const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
 const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 const GROUP_ORDER = ['base','vector','basemaps','satellite','relief','earth','climate','weather','data','society','places','events'];
 const DEFAULT_PINNED = ['satellite','osm','osmOverlay','city','line','water','contours','opentopo','worldcover','night',...weatherLayerIds];
 const LEGACY = new Set(['osmOverlay','city','line','water','contours','worldcover','night',...weatherLayerIds]);
 const ICON = {
  pin: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z"/></svg>',
  starOutline: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z"/></svg>',
  chevronDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
 };
 // Short metadata for the 16 working layers that existed before the library.
 const BASE_META = {
  satellite: {
   title: 'Спутник', group: 'base', preview: 'satellite',
   desc: 'Космические снимки Sentinel-2: обзорная мозаика EOX Sentinel-2 cloudless 2016, 10 м.',
   details: 'Обзорная мозаика Sentinel-2 2016 года (CC BY 4.0). Тайлы z0–6 предустановлены в приложении, детали до z14 загружаются онлайн.',
   source: 'EOX · Copernicus Sentinel', url: 'https://cloudless.eox.at/'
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
   desc: 'Реки и озёра: синие линии и заливка водоёмов.',
   details: 'Реки и озёра можно включать раздельно в настройках слоя. На схеме при приближении используется OpenStreetMap.',
   source: 'Natural Earth · OpenStreetMap', url: 'https://www.naturalearthdata.com/'
  },
  contours: {
   title: 'Изолинии высот', group: 'vector', preview: 'contours',
   desc: 'Линии одинаковой высоты: чем ближе друг к другу, тем круче склон.',
   details: 'Толщина, плотность и цвет линий настраиваются. Шаг зависит от масштаба; расчёт по DEM Mapzen / Mapterhorn.',
   source: 'Mapzen Terrain Tiles · Mapterhorn', url: 'https://registry.opendata.aws/terrain-tiles/'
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

 const LAYERS = [];
 for (const id of ['satellite','osm','osmOverlay','city','line','water','contours','worldcover','night',...weatherLayerIds]) LAYERS.push({ id, ...BASE_META[id] });
 for (const [id, cfg] of Object.entries(OPEN_RASTERS)) LAYERS.push({ id, ...cfg });
 for (const [id, cfg] of Object.entries(OPEN_VECTORS)) LAYERS.push({ id, ...cfg });
 const LAYER_BY_ID = new Map(LAYERS.map((l) => [l.id, l]));
 const GROUPS = typeof OPEN_GROUPS !== 'undefined' ? OPEN_GROUPS : {};
 const CATS = [
  { id: 'all', label: 'Все слои', icon: 'all' },
  { id: 'active', label: 'Включённые', icon: 'eye' },
  { id: 'pinned', label: 'Избранное', icon: 'pin' },
  ...GROUP_ORDER.map((g) => ({ id: g, label: GROUPS[g]?.label || g, icon: g }))
 ];
 const ui = { ready: false, category: 'all', search: '', expanded: new Set(), quickSig: '', library: null };

 function ensurePinned() {
  if (!Array.isArray(preferences.pinned)) preferences.pinned = DEFAULT_PINNED.slice();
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
  applyLayers();
 }
 function setPinned(id, on) {
  if (!LAYER_BY_ID.has(id)) return;
  const list = preferences.pinned;
  const at = list.indexOf(id);
  if (on && at < 0) list.push(id);
  else if (!on && at >= 0) list.splice(at, 1);
  else return;
  saveLayerPreferences();
  if (typeof notify === 'function') {
   const title = LAYER_BY_ID.get(id).title;
   notify(on ? '«' + title + '» добавлен в избранное' : '«' + title + '» убран из избранного');
  }
 }
 function setOpacityFromUI(id, value) {
  if (!LAYER_BY_ID.has(id) || !OPEN_RASTERS[id]) return;
  const v = Math.max(10, Math.min(100, Number(value) || 80));
  (preferences.paperOpacity ??= {})[id] = v;
  if (typeof map !== 'undefined' && map.getLayer && map.getLayer(id)) map.setPaintProperty(id, 'raster-opacity', v / 100);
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
 function starButton(layer) {
  const pinned = isPinned(layer.id);
  return `<button type="button" class="lui-star" data-action="pin" aria-label="Избранное · ${esc(layer.title)}" aria-pressed="${pinned}" title="${pinned ? 'Убрать из избранного' : 'В избранное'}">${pinned ? ICON.pin : ICON.starOutline}</button>`;
 }
 function quickRowHTML(layer) {
  const on = isLayerOn(layer.id);
  const legendOn = layer.id === 'worldcover' && !document.getElementById('wcLegend')?.hidden;
  const legend = layer.id === 'worldcover'
   ? `<button class="lui-qrow-more legendBtn${legendOn ? ' on' : ''}" type="button" data-wc-legend title="Показать или скрыть легенду WorldCover" aria-label="Показать или скрыть легенду WorldCover" aria-pressed="${legendOn}">▦</button>`
   : '';
  return `<div class="lui-qrow ${on ? 'is-on' : ''}" data-layer="${layer.id}">
    <label><input type="checkbox" role="switch" class="lui-q-check" data-layer="${layer.id}" ${on ? 'checked' : ''}><span class="lui-qrow-name">${esc(layer.title)}</span></label>
    ${legend}${starButton(layer)}<button class="lui-qrow-more" type="button" data-quick-settings="${layer.id}" title="Настройки слоя «${esc(layer.title)}»" aria-label="Настройки слоя «${esc(layer.title)}»">⋯</button>
  </div>`;
 }
 function renderQuick() {
  const active = LAYERS.filter(l => !isBase(l.id) && isLayerOn(l.id));
  const favorites = LAYERS.filter(l => !isBase(l.id) && isPinned(l.id) && !isLayerOn(l.id));
  const sig = JSON.stringify([active.map(l => l.id), preferences.pinned]);
  if (sig === ui.quickSig) return;
  ui.quickSig = sig;
  const focused = document.activeElement || document.body;
  const row = focused.closest('.lui-qrow');
  const parent = row?.parentElement;
  const index = row ? $$('.lui-qrow',parent).indexOf(row) : -1;
  parkWeatherControls();
  $('#pinnedContent').innerHTML = `<h3 class="lui-sec-title">На карте · ${active.length}</h3>
   ${active.map(quickRowHTML).join('') || '<p>Нет дополнительных слоёв. Выберите слой в каталоге.</p>'}
   ${active.some(l => l.group === 'weather') ? '<div class="lui-weather-host"></div>' : ''}`;
  moveWeatherControls($('.lui-weather-host'));
  $('#layerFavorites summary').textContent = 'Избранное · выключено ' + favorites.length;
  $('#favoriteRows').innerHTML = favorites.map(quickRowHTML).join('') ||
   '<p>Здесь появятся выключенные слои со звездой из каталога.</p>';
  if (row) {
   const rows = $$('.lui-q-check', parent);
   const next = rows[index] || rows.at(-1);
   const target = focused.matches('.lui-star') ? next?.closest('.lui-qrow').querySelector('.lui-star') : next;
   (target || $('#moreLayersBtn')).focus({preventScroll:true});
  }
 }
 function syncLayersUI() {
  if (!ui.ready) return;
  ensurePinned();
  renderQuick();
  if (!ui.library.hidden) renderLibrary(true);
 }

 function buildLibrary() {
  const section = document.createElement('section');
  section.id = 'layerLibrary';
  section.hidden = true;
  section.setAttribute('aria-label','Каталог слоёв');
  section.innerHTML = `<div class="lui-search">
    <input id="luiLibSearch" type="search" placeholder="Поиск по названию или источнику" aria-label="Поиск слоёв">
    <select id="luiCats" aria-label="Категория">${CATS.map(c => `<option value="${c.id}">${esc(c.label)}</option>`).join('')}</select>
    <span id="luiResultCount" role="status"></span>
   </div>
   <div id="luiCards"></div>
   <div id="luiEmpty" hidden>Слои не найдены<button type="button" id="luiEmptyReset">Сбросить фильтры</button></div>`;
  $('#layers').append(section);
  const back = document.createElement('button');
  back.id = 'luiDone';
  back.type = 'button';
  back.hidden = true;
  back.textContent = '← Назад';
  $('#layers .panel-head').prepend(back);
  return section;
 }

 function categoryLayers(cat) {
  if (cat === 'all') return LAYERS;
  if (cat === 'active') return LAYERS.filter((l) => isLayerOn(l.id));
  if (cat === 'pinned') return LAYERS.filter((l) => isPinned(l.id));
  return LAYERS.filter((l) => l.group === cat);
 }
 function normalized(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim(); }
 function layerMatches(layer, q) {
  if (!q) return true;
  const hay = normalized([GROUPS[layer.group]?.label,layer.title, layer.desc, layer.details, layer.source].join(' '));
  return q.split(' ').filter(Boolean).every((word) => hay.includes(word) || (word.length > 5 && hay.includes(word.slice(0, -2))));
 }
 function cardHTML(layer) {

  const on = isLayerOn(layer.id);
  const expanded = ui.expanded.has(layer.id);
  const base = layer.group === 'base';
  const raster = !!OPEN_RASTERS[layer.id];
  const alpha = raster ? (typeof paperAlpha === 'function' ? paperAlpha(layer.id) : (layer.opacity ?? 80)) : 0;
  const more = expanded ? `
    <div class="lui-block"><span class="lui-more-label">О слое</span><p>${esc(layer.details)}</p></div>
    ${raster ? `<label class="lui-opacity"><span>Непрозрачность <output data-op-output="${layer.id}">${alpha}%</output></span><input type="range" min="10" max="100" step="5" value="${alpha}" data-opacity="${layer.id}" aria-label="Непрозрачность слоя «${esc(layer.title)}»"></label>` : ''}
    <div class="lui-more-row"><div class="lui-block"><span class="lui-more-label">Источник и лицензия</span><p>${esc(layer.source)} · <a href="${esc(layer.url)}" target="_blank" rel="noopener noreferrer">открыть источник ↗</a></p></div>${base ? '' : `<button class="lui-btn lui-small" type="button" data-action="settings" data-settings="${layer.id}">Настройки и легенда…</button>`}</div>` : '';
  return `<article class="lui-card ${on ? 'is-on' : ''}" data-id="${layer.id}">
    <div class="lui-main">
     <button type="button" class="lui-info" data-action="details" aria-expanded="${expanded}" aria-controls="lui-more-${layer.id}">
      <img src="data/layer-previews/${esc(layer.id)}.webp" alt="" width="44" height="40" decoding="async">
      <span>${esc(layer.title)}<small>${esc(GROUPS[layer.group]?.label || layer.group)}</small></span>${ICON.chevronDown}
     </button>
     ${starButton(layer)}
     <button type="button" class="lui-toggle" data-action="${base ? 'activate' : 'toggle'}" aria-label="${base ? 'Основная карта · ' : ''}${esc(layer.title)}" ${base ? `aria-pressed="${on}"` : `role="switch" aria-checked="${on}"`} title="${base ? 'Выбрать основную карту' : on ? 'Выключить' : 'Включить'}"><span></span></button>
    </div>
    <div class="lui-more" id="lui-more-${layer.id}" ${expanded ? '' : 'hidden'}>${more}</div>
   </article>`;
 }
 function renderLibrary(keepScroll = false) {
  const cards = $('#luiCards');
  const q = normalized(ui.search);
  const list = categoryLayers(ui.category).filter(l => layerMatches(l,q));
  const scroll = keepScroll ? cards.scrollTop : 0;
  const focused = document.activeElement || document.body;
  const id = focused.closest('.lui-card')?.dataset.id;
  const index = id ? $$('.lui-card',cards).findIndex(el => el.dataset.id === id) : -1;
  $('#luiResultCount').textContent = 'Найдено ' + list.length;
  $('#luiCats').value = ui.category;
  $('#luiEmpty').hidden = !!list.length;
  cards.hidden = !list.length;
  cards.innerHTML = list.map(cardHTML).join('');
  if (id) {
   const card = $(`[data-id="${id}"]`,cards) || cards.children[index] || cards.lastElementChild;
   const selector = focused.dataset.opacity ? '[data-opacity]' : `[data-action="${focused.dataset.action}"]`;
   (card?.querySelector(selector) || card?.querySelector('.lui-info') || $('#luiEmptyReset')).focus({preventScroll:true});
  }
  cards.scrollTop = scroll;
 }
 function showCatalog(open) {
  ui.library.hidden = !open;
  $('#luiDone').hidden = !open;
  $('#layersForm').hidden = open;
  $('#layers .panel-foot').hidden = open;
  const title = open ? 'Каталог слоёв' : 'Карта и слои';
  $('#layers .panel-head h2').textContent = title;
  $('#layers').setAttribute('aria-label',title);
 }
 function openLayerLibrary(category = 'all') {
  if ($('#layers').hidden) layersOpen(true);
  ui.category = CATS.some(c => c.id === category) ? category : 'all';
  ui.search = $('#luiLibSearch').value = '';
  ui.expanded.clear();
  showCatalog(true);
  renderLibrary();
  $('#luiLibSearch').focus();
 }
 function closeLayerLibrary(restore = true) {
  if (!ui.library || ui.library.hidden) return;
  showCatalog(false);
  if (restore) {
   $('#layersForm').scrollTop = 0;
   $('#moreLayersBtn').focus({preventScroll:true});
  }
 }
 function bindLibrary(dlg) {
  $('#luiDone').onclick = () => closeLayerLibrary();
  $('#luiCats').onchange = e => { ui.category = e.target.value; renderLibrary(); };
  $('#luiLibSearch').oninput = e => { ui.search = e.target.value; renderLibrary(); };
  $('#luiEmptyReset').onclick = () => openLayerLibrary();
  $('#layers').addEventListener('keydown', e => {
   if (e.key === 'Escape') {
    e.preventDefault();
    if (!dlg.hidden) closeLayerLibrary();
    else { layersOpen(false); $('#layersBtn').focus(); }
   } else if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.matches('input,textarea,select')) {
    e.preventDefault();
    if (dlg.hidden) openLayerLibrary();
    else $('#luiLibSearch').select();
   }
  });
  dlg.addEventListener('click', e => {
   const card = e.target.closest('.lui-card');
   if (!card) return;
   const id = card.dataset.id;
   switch (e.target.closest('[data-action]')?.dataset.action) {
    case 'pin': setPinned(id,!isPinned(id)); break;
    case 'toggle': setLayerOn(id,!isLayerOn(id)); break;
    case 'activate': setLayerOn(id,true); break;
    case 'settings': layerDetails(id); break;
    case 'details':
     if (ui.expanded.has(id)) ui.expanded.delete(id); else ui.expanded.add(id);
     renderLibrary(true);
     break;
   }
  });
  dlg.addEventListener('input', ({target}) => {
   const id = target.dataset.opacity;
   if (!id) return;
   $(`[data-op-output="${id}"]`,dlg).textContent = target.value + '%';
   setOpacityFromUI(id,target.value);
  });
  dlg.addEventListener('change', e => { if (e.target.dataset.opacity) applyLayers(); });
 }

 function bindQuick() {
  const panel = $('#layers');
  if (!panel) return;
  panel.addEventListener('change', (e) => {
   const t = e.target;
   if (t.matches('input.lui-q-check')) setLayerOn(t.dataset.layer, t.checked);
  });
  panel.addEventListener('click', (e) => {
   const star = e.target.closest('.lui-qrow .lui-star');
   if (star) {
    const id = star.closest('.lui-qrow').dataset.layer;
    setPinned(id,!isPinned(id));
    return;
   }
   const legend = e.target.closest('[data-wc-legend]');
   if (legend) { e.preventDefault(); if (typeof toggleWcLegend === 'function') toggleWcLegend(document.getElementById('wcLegend')?.hidden); return; }
   const settings = e.target.closest('[data-quick-settings]');
   if (settings) { e.preventDefault(); if (typeof layerDetails === 'function') layerDetails(settings.dataset.quickSettings); return; }
   if (e.target.closest('#moreLayersBtn')) { e.preventDefault(); openLayerLibrary(); }
  });
 }
 function init() {
  ensurePinned();
  ui.library = buildLibrary();
  bindLibrary(ui.library);
  bindQuick();
  ui.ready = true;
  renderQuick();
 }
 if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
 else init();
 window.syncLayersUI = syncLayersUI;
 window.openLayerLibrary = openLayerLibrary;
 window.closeLayerLibrary = closeLayerLibrary;
 window.LayersUI = { layers: LAYERS, openLibrary: openLayerLibrary, isPinned, isLayerOn, defaultPinned: DEFAULT_PINNED.slice() };
})();
